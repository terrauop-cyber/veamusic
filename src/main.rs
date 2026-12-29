#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
//! VeaMusic: our own UI in one WebView2, the official YouTube Music page in a second,
//! hidden one that does the actual playback. Rust owns the window, passes messages
//! between the two and follows Vealo's theme.
mod engine;
mod hotkeys;
mod instance;
mod loader;
mod mixer;
mod vealo;

use serde_json::{json, Value};
use std::{
    borrow::Cow,
    path::PathBuf,
    sync::{Arc, Mutex},
};
use tao::{
    dpi::{LogicalPosition, LogicalSize, PhysicalPosition, PhysicalSize},
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy, EventLoopWindowTarget},
    platform::windows::{EventLoopBuilderExtWindows, IconExtWindows, WindowBuilderExtWindows, WindowExtWindows},
    window::{Icon, ResizeDirection, Window, WindowBuilder},
};
use tray_icon::{
    menu::{Menu, MenuEvent, MenuItem, PredefinedMenuItem},
    MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent,
};
use wry::{
    http::{Request, Response},
    MemoryUsageLevel, NewWindowResponse, PageLoadEvent, PermissionKind, PermissionResponse, Rect, WebContext, WebView, WebViewBuilder, WebViewBuilderExtWindows,
    WebViewExtWindows,
};

const HOME: &str = "https://music.youtube.com/";
const LOGIN: &str = "https://accounts.google.com/ServiceLogin?ltmpl=music&service=youtube&passive=true\
&continue=https%3A%2F%2Fwww.youtube.com%2Fsignin%3Faction_handle_signin%3Dtrue%26app%3Ddesktop\
%26next%3Dhttps%253A%252F%252Fmusic.youtube.com%252F";
/// wry's defaults plus: play without a click, and keep no spare renderer process around.
/// All views share one browser process, so they must all pass the same arguments.
const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,\
SpareRendererForSitePerProcess --autoplay-policy=no-user-gesture-required";
/// Drawing on the graphics card costs a process of 80-150 MB. This UI is flat and mostly
/// still, so the processor draws it unless the user asks for smoother animation.
fn gpu_flag() -> PathBuf {
    loader::data_dir().join("use-gpu")
}
fn browser_args() -> &'static str {
    static ARGS: std::sync::OnceLock<String> = std::sync::OnceLock::new();
    ARGS.get_or_init(|| {
        let gpu = if gpu_flag().exists() { "" } else { " --disable-gpu" };
        format!("{BROWSER_ARGS}{gpu}")
    })
}
const PLAYER_HOST: &str = "music.youtube.com";
/// Height of the UI's title bar, which stays visible above the official page.
const TITLEBAR: f64 = 44.0;

enum Msg {
    Ui(Value),
    Player(Value),
    Theme(vealo::Theme),
    Engine(Option<engine::Wallpaper>),
    Hotkey(usize),
    Mini(Value),
    /// A tray menu item, or "show" for a click and for a second start.
    Tray(String),
}

fn full(window: &Window) -> Rect {
    let s = window.inner_size().to_logical::<f64>(window.scale_factor());
    Rect {
        position: LogicalPosition::new(0.0, 0.0).into(),
        size: LogicalSize::new(s.width, s.height).into(),
    }
}

fn below_titlebar(window: &Window) -> Rect {
    let s = window.inner_size().to_logical::<f64>(window.scale_factor());
    Rect {
        position: LogicalPosition::new(0.0, TITLEBAR).into(),
        size: LogicalSize::new(s.width, (s.height - TITLEBAR).max(1.0)).into(),
    }
}

/// Where the official page is. Chromium refuses to load media in a page that has never been
/// visible, so a fresh page waits outside the window ("Parked") until its first playback;
/// after that it can be hidden for real and stops costing any rendering.
#[derive(Clone, Copy, PartialEq)]
enum Page {
    Parked,
    Hidden,
    Shown,
}

fn place(player: &WebView, window: &Window, page: Page) {
    let mut bounds = below_titlebar(window);
    if page != Page::Shown {
        bounds.position = LogicalPosition::new(-20000.0, 0.0).into();
    }
    let _ = player.set_bounds(bounds);
    let _ = player.set_visible(page != Page::Hidden);
    let shown = page == Page::Shown;
    save_memory(player, !shown);
    post(player, &json!({"cmd": "shown", "on": shown}));
}

/// WebView2's own switch for views nobody is looking at: it drops caches, scripts keep running.
fn save_memory(view: &WebView, on: bool) {
    let _ = view.set_memory_usage_level(if on { MemoryUsageLevel::Low } else { MemoryUsageLevel::Normal });
}

/// Hands a message to a page. serde_json output is a valid JS expression, so nothing
/// coming from the remote page can break out of the call.
fn post(view: &WebView, msg: &Value) {
    let _ = view.evaluate_script(&format!("window.__vea&&window.__vea({msg})"));
}

/// Pictures the UI may load: the desktop wallpaper and Wallpaper Engine's preview.
#[derive(Default)]
struct Pictures {
    wall: Option<PathBuf>,
    engine: Option<PathBuf>,
}

fn asset(path: &str, pictures: &Mutex<Pictures>) -> Response<Cow<'static, [u8]>> {
    let (kind, body): (&str, Cow<'static, [u8]>) = match path {
        "/" => ("text/html; charset=utf-8", include_bytes!("../ui/index.html").into()),
        "/app.css" => ("text/css; charset=utf-8", include_bytes!("../ui/app.css").into()),
        "/app.js" => ("text/javascript; charset=utf-8", include_bytes!("../ui/app.js").into()),
        "/mini" => ("text/html; charset=utf-8", include_bytes!("../ui/mini.html").into()),
        "/mini.css" => ("text/css; charset=utf-8", include_bytes!("../ui/mini.css").into()),
        "/mini.js" => ("text/javascript; charset=utf-8", include_bytes!("../ui/mini.js").into()),
        "/icon.png" => ("image/png", include_bytes!("../ui/icon.png").into()),
        "/wall" | "/engine" => {
            let file = {
                let p = pictures.lock().unwrap();
                if path == "/wall" { p.wall.clone() } else { p.engine.clone() }
            };
            match file.and_then(|p| Some((vealo::image_type(&p), std::fs::read(&p).ok()?))) {
                Some((kind, bytes)) => (kind.unwrap_or("image/jpeg"), bytes.into()),
                None => return not_found(),
            }
        }
        _ => return not_found(),
    };
    Response::builder().header("Content-Type", kind).body(body).unwrap()
}

fn not_found() -> Response<Cow<'static, [u8]>> {
    Response::builder().status(404).body(Cow::Borrowed(&b""[..])).unwrap()
}

/// The icon build.rs embeds, in the size that fits this scale factor.
fn icon(size: f64) -> Option<Icon> {
    Icon::from_resource(1, Some(PhysicalSize::new(size as u32, size as u32))).ok()
}

/// Window behaviour chosen in the settings; the UI stores it and sends it over.
#[derive(serde::Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct Options {
    close_to_tray: bool,
    min_to_tray: bool,
    mini_enabled: bool,
    mini_in_tray: bool,
    mini_on_top: bool,
    mini_x: Option<i32>,
    mini_y: Option<i32>,
}

/// The small floating player. It exists only while visible, so it costs nothing otherwise.
struct Mini {
    view: WebView, // dropped before its window
    window: Window,
}

const MINI: LogicalSize<f64> = LogicalSize { width: 384.0, height: 124.0 };

#[link(name = "user32")]
extern "system" {
    fn ShowWindow(window: isize, command: i32) -> i32;
}
fn dwm_set(window: &Window, attribute: u32, value: u32) -> bool {
    #[link(name = "dwmapi", kind = "raw-dylib")]
    extern "system" {
        fn DwmSetWindowAttribute(window: isize, attribute: u32, value: *const u32, size: u32) -> i32;
    }
    // Older Windows does not know these attributes and simply ignores them.
    unsafe { DwmSetWindowAttribute(window.hwnd(), attribute, &value, 4) == 0 }
}

/// Lets Windows 11 round the corners and draw the shadow. A see-through window with corners
/// drawn by the page looked similar but took a second longer to open without the GPU.
fn round_corners(window: &Window) {
    const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
    const DWMWCP_ROUND: u32 = 2;
    dwm_set(window, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND);
}

/// Windows 11 outlines the active window in the accent colour; the mini player needs none.
fn no_outline(window: &Window) {
    const DWMWA_BORDER_COLOR: u32 = 34;
    const DWMWA_COLOR_NONE: u32 = 0xFFFF_FFFE;
    if !dwm_set(window, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE) {
        log("mini player: this Windows cannot hide the outline");
    }
}

fn open_mini(
    target: &EventLoopWindowTarget<Msg>,
    context: &mut WebContext,
    proxy: EventLoopProxy<Msg>,
    files: Arc<Mutex<Pictures>>,
    options: &Options,
) -> Option<Mini> {
    let window = WindowBuilder::new()
        .with_title("VeaMusic мини")
        .with_inner_size(MINI)
        .with_resizable(false)
        .with_decorations(false)
        // No frame at all: on a window that cannot be resized it shows as a white border.
        .with_undecorated_shadow(false)
        .with_always_on_top(options.mini_on_top)
        .with_skip_taskbar(true)
        .with_focused(false)
        .with_window_icon(icon(32.0))
        .with_visible(false)
        .build(target)
        .ok()?;
    round_corners(&window);
    no_outline(&window);
    let size = window.outer_size();
    let saved = options.mini_x.zip(options.mini_y).filter(|(x, y)| {
        // The monitor it was left on may be gone.
        target.available_monitors().any(|m| {
            let (p, s) = (m.position(), m.size());
            (p.x..p.x + s.width as i32 - 60).contains(&(x + 30))
                && (p.y..p.y + s.height as i32 - 40).contains(&(y + 20))
        })
    });
    let place = saved.or_else(|| {
        let m = target.primary_monitor().or_else(|| target.available_monitors().next())?;
        let gap = |v: f64| (v * m.scale_factor()) as i32;
        Some((
            m.position().x + m.size().width as i32 - size.width as i32 - gap(18.0),
            m.position().y + m.size().height as i32 - size.height as i32 - gap(66.0),
        ))
    });
    if let Some((x, y)) = place {
        window.set_outer_position(PhysicalPosition::new(x, y));
    }
    let view = WebViewBuilder::new_with_web_context(context)
        .with_custom_protocol("vea".into(), move |_, req| asset(req.uri().path(), &files))
        .with_url("vea://localhost/mini")
        .with_bounds(full(&window))
        .with_background_color((20, 21, 26, 255))
        .with_focused(false)
        .with_additional_browser_args(browser_args())
        .with_navigation_handler(own_page)
        .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
        .with_ipc_handler(move |req: Request<String>| {
            if let Ok(v) = serde_json::from_str(req.body()) {
                let _ = proxy.send_event(Msg::Mini(v));
            }
        })
        .build_as_child(&window)
        .ok()?;
    window.set_visible(true);
    // tao leaves an unfocused window hidden; show it without taking the focus.
    const SW_SHOWNOACTIVATE: i32 = 4;
    unsafe { ShowWindow(window.hwnd(), SW_SHOWNOACTIVATE) };
    Some(Mini { view, window })
}

fn own_page(url: String) -> bool {
    url.starts_with("vea://localhost") || url.starts_with("http://vea.localhost")
}

/// The icon, and its mini player entry to grey out when that is switched off.
fn tray(proxy: EventLoopProxy<Msg>, scale: f64) -> Option<(TrayIcon, MenuItem)> {
    let menu = Menu::new();
    let mini = MenuItem::with_id("mini", "Мини-плеер", true, None);
    let entries = [
        ("show", "Открыть VeaMusic"), ("", ""), ("play", "Пауза или играть"), ("next", "Следующий трек"),
        ("prev", "Предыдущий трек"), ("", ""), ("mini", "Мини-плеер"), ("", ""), ("quit", "Выйти"),
    ];
    for (id, text) in entries {
        let _ = if id.is_empty() {
            menu.append(&PredefinedMenuItem::separator())
        } else if id == "mini" {
            menu.append(&mini)
        } else {
            menu.append(&MenuItem::with_id(id, text, true, None))
        };
    }
    let clicks = proxy.clone();
    MenuEvent::set_event_handler(Some(Arc::new(move |e: MenuEvent| {
        let _ = proxy.send_event(Msg::Tray(e.id.as_ref().to_string()));
    })));
    TrayIconEvent::set_event_handler(Some(move |e| {
        if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
            let _ = clicks.send_event(Msg::Tray("show".into()));
        }
    }));
    let size = (16.0 * scale) as u32;
    let icon = TrayIconBuilder::new()
        .with_menu(Box::new(menu))
        .with_menu_on_left_click(false)
        .with_tooltip("VeaMusic")
        .with_icon(tray_icon::Icon::from_resource(1, Some((size, size))).ok()?)
        .build()
        .ok()?;
    Some((icon, mini))
}

/// Keeps the reasons YouTube gave for refusing something, for finding bugs later.
fn log(text: &str) {
    use std::io::Write;
    let path = loader::data_dir().join("errors.log");
    let small = std::fs::metadata(&path).map_or(true, |m| m.len() < 100_000);
    let file = std::fs::OpenOptions::new().create(true).write(true).append(small).truncate(!small).open(path);
    if let Ok(mut f) = file {
        let _ = writeln!(f, "{text}");
    }
}

fn direction(s: &str) -> Option<ResizeDirection> {
    use ResizeDirection::*;
    Some(match s {
        "n" => North,
        "s" => South,
        "e" => East,
        "w" => West,
        "ne" => NorthEast,
        "nw" => NorthWest,
        "se" => SouthEast,
        "sw" => SouthWest,
        _ => return None,
    })
}

fn main() {
    if !instance::claim(&loader::data_dir()) {
        return;
    }
    if let Err(e) = run() {
        loader::show_error(&format!(
            "Не удалось запустить WebView2.\nПроверь, что установлен Microsoft Edge WebView2 Runtime.\n\n{e}"
        ));
        std::process::exit(1);
    }
}

fn run() -> wry::Result<()> {
    // The hook has to exist before the loop does, so it gets its sender afterwards.
    let hotkey_proxy = Arc::new(Mutex::new(None::<EventLoopProxy<Msg>>));
    let hook = hotkey_proxy.clone();
    let events = EventLoopBuilder::<Msg>::with_user_event()
        .with_msg_hook(move |message| {
            let event = match unsafe { hotkeys::signal(message) } {
                Some(hotkeys::Signal::Hotkey(id)) => Msg::Hotkey(id),
                Some(hotkeys::Signal::Show) => Msg::Tray("show".into()),
                None => return false,
            };
            if let Some(proxy) = &*hook.lock().unwrap() {
                let _ = proxy.send_event(event);
            }
            true
        })
        .build();
    *hotkey_proxy.lock().unwrap() = Some(events.create_proxy());
    let window = WindowBuilder::new()
        .with_title("VeaMusic")
        .with_inner_size(LogicalSize::new(1240.0, 780.0))
        .with_min_inner_size(LogicalSize::new(760.0, 520.0))
        .with_decorations(false)
        .with_undecorated_shadow(true)
        .with_window_icon(icon(32.0))
        .build(&events)
        .expect("cannot create window");

    round_corners(&window);

    let mut context = WebContext::new(Some(loader::data_dir()));
    let pictures = Arc::new(Mutex::new(Pictures::default()));

    let (proxy, files) = (events.create_proxy(), pictures.clone());
    let ui = WebViewBuilder::new_with_web_context(&mut context)
        .with_custom_protocol("vea".into(), move |_, req| asset(req.uri().path(), &files))
        .with_url("vea://localhost/")
        // Singing along: our own page asks only after the user presses the button.
        .with_permission_handler(|kind| match kind {
            PermissionKind::Microphone => PermissionResponse::Allow,
            _ => PermissionResponse::Deny,
        })
        .with_bounds(full(&window))
        .with_background_color((20, 21, 26, 255))
        .with_additional_browser_args(browser_args())
        .with_navigation_handler(own_page)
        .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
        .with_ipc_handler(move |req: Request<String>| {
            if let Ok(v) = serde_json::from_str(req.body()) {
                let _ = proxy.send_event(Msg::Ui(v));
            }
        })
        .build_as_child(&window)?;

    let (proxy, visits) = (events.create_proxy(), events.create_proxy());
    let player = WebViewBuilder::new_with_web_context(&mut context)
        .with_url(HOME)
        .with_permission_handler(|kind| match kind {
            PermissionKind::Microphone | PermissionKind::Camera => PermissionResponse::Deny,
            _ => PermissionResponse::Default,
        })
        .with_bounds(Rect {
            position: LogicalPosition::new(-20000.0, 0.0).into(),
            ..below_titlebar(&window)
        })
        .with_focused(false)
        .with_additional_browser_args(browser_args())
        .with_initialization_script_for_main_only(include_str!("../ui/bridge.js"), true)
        .with_navigation_handler(|url| url.starts_with("https://") || url == "about:blank")
        .with_on_page_load_handler(move |event, url| {
            // Host and path only: the query of a sign-in page can hold the address.
            let place = url.split(['?', '#']).next().unwrap_or_default().to_string();
            let done = matches!(event, PageLoadEvent::Finished);
            let _ = visits.send_event(Msg::Player(json!({"type": "visit", "url": place, "done": done})));
        })
        .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
        .with_ipc_handler(move |req: Request<String>| {
            // Sign-in pages load in this view too; only YouTube Music may talk to the app.
            if req.uri().host() != Some(PLAYER_HOST) {
                return;
            }
            if let Ok(v) = serde_json::from_str(req.body()) {
                let _ = proxy.send_event(Msg::Player(v));
            }
        })
        .build_as_child(&window)?;

    let proxy = events.create_proxy();
    vealo::watch(move |t| {
        let _ = proxy.send_event(Msg::Theme(t));
    });

    let proxy = events.create_proxy();
    engine::watch(move |w| {
        let _ = proxy.send_event(Msg::Engine(w));
    });

    let mut wallpaper: Option<engine::Wallpaper> = None;
    let mut theme: Option<vealo::Theme> = None;
    let mut views = Some((ui, player));
    let mut page = Page::Parked;
    let mut played = false;
    let mut keys = hotkeys::Hotkeys::default();

    let mini_proxy = events.create_proxy();
    let (tray, tray_mini) = tray(events.create_proxy(), window.scale_factor()).unzip();
    let mut options = Options::default();
    let mut mini: Option<Mini> = None;
    let mut mini_pinned = false; // opened by hand, so it stays when the main window returns
    let mut state = Value::Null;
    let mut look = Value::Null;
    let mixer = mixer::start();

    enum Act {
        Show,
        Hide,
        Mini,
        Quit,
    }

    events.run(move |event, target, flow| {
        *flow = ControlFlow::Wait;
        let mut act = None;
        let Some((ui, player)) = &views else { return };
        let theme_msg = |t: &Option<vealo::Theme>| json!({"type": "vealo", "theme": t});

        match event {
            Event::WindowEvent { event, window_id, .. } if window_id != window.id() => {
                if let Some(m) = mini.as_ref().filter(|m| m.window.id() == window_id) {
                    match event {
                        WindowEvent::CloseRequested => act = Some(Act::Mini),
                        WindowEvent::Moved(p) => {
                            (options.mini_x, options.mini_y) = (Some(p.x), Some(p.y));
                            post(ui, &json!({"type": "minipos", "x": p.x, "y": p.y}));
                        }
                        WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } => {
                            let _ = m.view.set_bounds(full(&m.window));
                        }
                        _ => {}
                    }
                }
            }
            Event::WindowEvent { event, .. } => match event {
                WindowEvent::CloseRequested => {
                    act = Some(if options.close_to_tray && tray.is_some() { Act::Hide } else { Act::Quit });
                }
                WindowEvent::Resized(_) | WindowEvent::ScaleFactorChanged { .. } => {
                    if !window.is_minimized() {
                        let _ = ui.set_bounds(full(&window));
                        place(player, &window, page);
                        post(ui, &json!({"type": "window", "maximized": window.is_maximized()}));
                    }
                }
                WindowEvent::Focused(on) => post(ui, &json!({"type": "focus", "on": on})),
                _ => {}
            },
            Event::UserEvent(Msg::Theme(t)) => {
                pictures.lock().unwrap().wall = t.wall_path.clone();
                theme = Some(t);
                post(ui, &theme_msg(&theme));
            }
            Event::UserEvent(Msg::Hotkey(id)) => match keys.action(id) {
                Some("window") => {
                    // Not window.is_focused(): the keyboard focus sits in the WebView2 child.
                    if hotkeys::is_foreground(window.hwnd()) {
                        if options.min_to_tray && tray.is_some() {
                            act = Some(Act::Hide);
                        } else {
                            window.set_minimized(true);
                        }
                    } else {
                        act = Some(Act::Show);
                    }
                }
                Some("mini") => act = Some(Act::Mini),
                Some(action) => post(ui, &json!({"type": "hotkey", "action": action})),
                None => {}
            },
            Event::UserEvent(Msg::Tray(id)) => match id.as_str() {
                "show" => act = Some(Act::Show),
                "mini" => act = Some(Act::Mini),
                "quit" => act = Some(Act::Quit),
                action => post(ui, &json!({"type": "hotkey", "action": action})),
            },
            Event::UserEvent(Msg::Mini(v)) => match v["op"].as_str().unwrap_or_default() {
                "ready" => {
                    if let Some(m) = &mini {
                        post(&m.view, &look);
                        post(&m.view, &state);
                    }
                }
                "do" => post(ui, &json!({"type": "hotkey", "action": v["action"]})),
                "drag" => {
                    if let Some(m) = &mini {
                        let _ = m.window.drag_window();
                    }
                }
                "seek" => post(ui, &json!({"type": "seek", "to": v["to"]})),
                "show" => act = Some(Act::Show),
                "close" => act = mini.is_some().then_some(Act::Mini),
                _ => {}
            },
            Event::UserEvent(Msg::Engine(w)) => {
                pictures.lock().unwrap().engine = w.as_ref().map(|w| w.preview.clone());
                wallpaper = w;
                post(ui, &json!({"type": "engine", "wallpaper": wallpaper}));
            }
            Event::UserEvent(Msg::Player(v)) => {
                match v["type"].as_str() {
                    // A new document (first start, sign-in) has to be woken up again.
                    Some("ready") if v["fresh"] == true => {
                        played = false;
                        if page == Page::Hidden {
                            page = Page::Parked;
                            place(player, &window, page);
                        }
                    }
                    Some("state") if !played && v["playing"] == true => {
                        played = true;
                        if page == Page::Parked {
                            page = Page::Hidden;
                            place(player, &window, page);
                        }
                    }
                    _ => {}
                }
                post(ui, &v);
                if v["type"] == "state" {
                    let started = v["playing"] == true && (state["playing"] != true || state["id"] != v["id"]);
                    if started {
                        let _ = mixer.send(());
                    }
                    if let Some(m) = &mini {
                        post(&m.view, &v);
                    }
                    state = v;
                }
            }
            Event::UserEvent(Msg::Ui(v)) => match v["op"].as_str().unwrap_or_default() {
                "ready" => {
                    post(ui, &json!({"type": "engine", "wallpaper": wallpaper}));
                    post(ui, &theme_msg(&theme));
                    let engine = wry::webview_version().unwrap_or_else(|e| e.to_string());
                    post(ui, &json!({"type": "about", "version": env!("CARGO_PKG_VERSION"), "webview": engine,
                        "gpu": !browser_args().contains("--disable-gpu")}));
                    post(player, &json!({"cmd": "hello"}));
                }
                "player" => post(player, &v["msg"]),
                "site" => {
                    let show = v["show"].as_bool().unwrap_or(false);
                    page = match (show, played) {
                        (true, _) => Page::Shown,
                        (false, true) => Page::Hidden,
                        (false, false) => Page::Parked,
                    };
                    place(player, &window, page);
                    let _ = if show { player.focus() } else { ui.focus() };
                }
                "login" => {
                    let _ = player.load_url(LOGIN);
                }
                "reload" => {
                    let _ = player.load_url(HOME);
                }
                "drag" => {
                    let _ = window.drag_window();
                }
                "resize" => {
                    if let Some(d) = v["dir"].as_str().and_then(direction) {
                        let _ = window.drag_resize_window(d);
                    }
                }
                "keys" => {
                    let list: Vec<(String, String)> =
                        serde_json::from_value(v["keys"].clone()).unwrap_or_default();
                    let failed = keys.set(&list);
                    post(ui, &json!({"type": "keys", "failed": failed}));
                }
                "copy" => {
                    let ok = hotkeys::copy(v["text"].as_str().unwrap_or_default());
                    post(ui, &json!({"type": "copied", "ok": ok}));
                }
                "options" => {
                    options = serde_json::from_value(v["options"].clone()).unwrap_or_default();
                    if let Some(item) = &tray_mini {
                        item.set_enabled(options.mini_enabled);
                    }
                    if let Some(m) = &mini {
                        m.window.set_always_on_top(options.mini_on_top);
                        if !options.mini_enabled {
                            act = Some(Act::Mini);
                        }
                    }
                }
                "look" => {
                    look = json!({"type": "look", "vars": v["vars"]});
                    if let Some(m) = &mini {
                        post(&m.view, &look);
                    }
                }
                "gpu" => {
                    let _ = if v["on"] == true {
                        std::fs::write(gpu_flag(), "")
                    } else {
                        std::fs::remove_file(gpu_flag())
                    };
                }
                "log" => log(v["text"].as_str().unwrap_or_default()),
                "mini" => act = Some(Act::Mini),
                "min" if options.min_to_tray && tray.is_some() => act = Some(Act::Hide),
                "min" => window.set_minimized(true),
                "max" => window.set_maximized(!window.is_maximized()),
                "title" => {
                    let t = v["text"].as_str().unwrap_or_default();
                    let t = if t.is_empty() { "VeaMusic" } else { t };
                    window.set_title(t);
                    if let Some(tray) = &tray {
                        // Windows cuts tray hints at 127 characters.
                        let _ = tray.set_tooltip(Some(t.chars().take(120).collect::<String>()));
                    }
                }
                "close" if options.close_to_tray && tray.is_some() => act = Some(Act::Hide),
                "close" | "quit" => act = Some(Act::Quit),
                _ => {}
            },
            _ => {}
        }

        let had_mini = mini.is_some();
        match act {
            None => return,
            Some(Act::Quit) => {
                mini = None;
                views = None;
                *flow = ControlFlow::Exit;
                return;
            }
            Some(Act::Show) => {
                if let Some((ui, _)) = &views {
                    let _ = ui.set_visible(true);
                    save_memory(ui, false);
                }
                window.set_visible(true);
                window.set_minimized(false);
                window.set_focus();
                if !mini_pinned {
                    mini = None;
                }
            }
            Some(Act::Hide) => {
                window.set_visible(false);
                if let Some((ui, _)) = &views {
                    post(ui, &json!({"type": "hidden"}));
                    let _ = ui.set_visible(false);
                    save_memory(ui, true);
                }
                if options.mini_enabled && options.mini_in_tray && mini.is_none() {
                    mini = open_mini(target, &mut context, mini_proxy.clone(), pictures.clone(), &options);
                }
            }
            Some(Act::Mini) => {
                mini_pinned = options.mini_enabled && mini.is_none();
                mini = if mini_pinned {
                    open_mini(target, &mut context, mini_proxy.clone(), pictures.clone(), &options)
                } else {
                    None
                };
            }
        }
        if had_mini != mini.is_some() {
            post(ui, &json!({"type": "mini", "open": mini.is_some()}));
        }
    });
}
