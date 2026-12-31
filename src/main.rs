#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
//! VeaMusic: our own UI in one WebView2, the official YouTube Music page in a second,
//! hidden one that does the actual playback. Rust owns the window, passes messages
//! between the two and follows Vealo's theme.
mod cover;
mod discord;
mod download;
mod locale;
mod engine;
mod hotkeys;
mod instance;
mod loader;
mod mixer;
mod osu;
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
    monitor::MonitorHandle,
    platform::windows::{EventLoopBuilderExtWindows, IconExtWindows, WindowBuilderExtWindows, WindowExtWindows},
    window::{Icon, Window, WindowBuilder},
};
use tray_icon::{
    menu::{CheckMenuItem, ContextMenu, Menu, MenuEvent, MenuItem, PredefinedMenuItem},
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
/// The mini player's round, see-through corners need the graphics card: drawn by the processor
/// they come out jagged. It therefore gets a browser process of its own, while it is open.
fn mini_args() -> &'static str {
    BROWSER_ARGS
}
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
/// What runs inside the YouTube Music page. Wrapped, so that nothing of it becomes global there.
const BRIDGE: &str = concat!("(()=>{", include_str!("../ui/sound.js"), include_str!("../ui/bridge.js"), "})()");
const SPOTIFY: &str = "https://open.spotify.com/";
const SPOTIFY_HOST: &str = "open.spotify.com";
const PLAYER_HOST: &str = "music.youtube.com";
/// Where new versions are published.
const RELEASES: &str = "https://github.com/terrauop-cyber/veamusic/releases/latest";
/// Height of the UI's title bar, which stays visible above the official page.
const TITLEBAR: f64 = 44.0;

enum Msg {
    Ui(Value),
    Player(Value),
    Theme(vealo::Theme),
    Engine(Option<engine::Wallpaper>),
    Hotkey(usize),
    Mini(Value),
    /// Songs of osu! and the folder the user chose; None when a search begins.
    Osu(Option<(Vec<osu::Song>, String)>),
    /// What Spotify's page reports.
    Spotify(Value),
    /// How handing a command to Discord went.
    Discord(&'static str),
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

/// Files the UI may load: the desktop wallpaper, Wallpaper Engine's preview, osu!'s songs.
#[derive(Default)]
struct Pictures {
    wall: Option<PathBuf>,
    engine: Option<PathBuf>,
    /// By id: the song and its picture.
    osu: std::collections::HashMap<String, (PathBuf, Option<PathBuf>)>,
}

fn asset(path: &str, pictures: &Mutex<Pictures>) -> Response<Cow<'static, [u8]>> {
    let (kind, body): (&str, Cow<'static, [u8]>) = match path {
        "/" => ("text/html; charset=utf-8", include_bytes!("../ui/index.html").into()),
        "/app.css" => ("text/css; charset=utf-8", include_bytes!("../ui/app.css").into()),
        "/i18n.js" => ("text/javascript; charset=utf-8", include_bytes!("../ui/i18n.js").into()),
        "/extras.js" => ("text/javascript; charset=utf-8", include_bytes!("../ui/extras.js").into()),
        "/sound.js" => ("text/javascript; charset=utf-8", include_bytes!("../ui/sound.js").into()),
        "/discord.js" => ("text/javascript; charset=utf-8", include_bytes!("../ui/discord.js").into()),
        "/spotify.js" => ("text/javascript; charset=utf-8", include_bytes!("../ui/spotify.js").into()),
        "/osu.js" => ("text/javascript; charset=utf-8", include_bytes!("../ui/osu.js").into()),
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
        _ => {
            let Some((what, id)) = path.strip_prefix("/osu/").and_then(|p| p.split_once('/')) else { return not_found() };
            let found = pictures.lock().unwrap().osu.get(id).cloned();
            let file = found.and_then(|(audio, art)| if what == "audio" { Some(audio) } else { art });
            let Some(bytes) = file.and_then(|f| std::fs::read(f).ok()) else { return not_found() };
            match (what, osu::kind(&bytes)) {
                ("audio", Some(k)) if k.starts_with("audio") => (k, bytes.into()),
                // Some old mp3 files begin with rubbish; the player finds the sound anyway.
                ("audio", None) => ("audio/mpeg", bytes.into()),
                ("art", Some(k)) if k.starts_with("image") => (k, bytes.into()),
                _ => return not_found(),
            }
        }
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
    /// "s", "m" or "l"; anything else means medium.
    mini_size: String,
    /// The interface language, chosen by the page.
    lang: String,
    /// Its words for the menus that Windows draws.
    labels: std::collections::HashMap<String, String>,
}

impl Options {
    fn label<'a>(&'a self, id: &str, otherwise: &'a str) -> &'a str {
        self.labels.get(id).map_or(otherwise, String::as_str)
    }
}

/// The small floating player. It exists only while visible, so it costs nothing otherwise.
struct Mini {
    view: WebView, // dropped before its window
    window: Window,
}

/// Buttons only, the usual card, or the card with volume and queue.
fn mini_size(name: &str) -> LogicalSize<f64> {
    let (width, height) = match name {
        "s" => (220.0, 48.0),
        "l" => (456.0, 714.0),
        _ => (384.0, 124.0),
    };
    LogicalSize { width, height }
}

/// The size on this monitor: the large one gives way to a low screen.
fn mini_on(name: &str, monitor: Option<&MonitorHandle>) -> PhysicalSize<u32> {
    let mut size = mini_size(name);
    let scale = monitor.map_or(1.0, |m| m.scale_factor());
    if let Some(m) = monitor {
        size.height = size.height.min(m.size().height as f64 / scale - 80.0);
    }
    size.to_physical(scale)
}

fn inside(at: i32, length: u32, start: i32, room: u32) -> i32 {
    at.min(start + room as i32 - length as i32).max(start)
}

/// Right click on the mini player. A system menu, because the smallest size has no room
/// for one inside the page. Choices arrive as tray messages.
fn mini_menu(mini: &Mini, options: &Options) {
    let menu = Menu::new();
    let _ = menu.append(&CheckMenuItem::with_id("ontop", options.label("ontop", "Поверх всех окон"), true, options.mini_on_top, None));
    let _ = menu.append(&PredefinedMenuItem::separator());
    let _ = menu.append(&MenuItem::with_id("mini", options.label("unmini", "Убрать мини-плеер"), true, None));
    // SAFETY: the handle belongs to the mini window, which outlives this call.
    unsafe { menu.show_context_menu_for_hwnd(mini.window.hwnd(), None) };
}

/// Keeps the corner nearest to the screen's edge where it is, and the window on the screen.
fn resize_mini(mini: &Mini, name: &str) {
    let monitor = mini.window.current_monitor();
    let new = mini_on(name, monitor.as_ref());
    let old = mini.window.outer_size();
    let at = mini.window.outer_position().ok();
    mini.window.set_inner_size(new);
    if let (Some(m), Some(p)) = (monitor, at) {
        let (start, room) = (m.position(), m.size());
        let far = |at: i32, len: u32, start: i32, room: u32| at + len as i32 / 2 > start + room as i32 / 2;
        let x = if far(p.x, old.width, start.x, room.width) { p.x + old.width as i32 - new.width as i32 } else { p.x };
        let y = if far(p.y, old.height, start.y, room.height) { p.y + old.height as i32 - new.height as i32 } else { p.y };
        mini.window.set_outer_position(PhysicalPosition::new(
            inside(x, new.width, start.x, room.width),
            inside(y, new.height, start.y, room.height),
        ));
    }
}

/// Opens the current track's download page, unless it is an ad or nothing plays.
fn download_current(state: &Value, ui: &WebView) {
    let page = download::url(state["id"].as_str().unwrap_or_default()).filter(|_| state["ad"] != true);
    if !page.is_some_and(|url| download::open(&url)) {
        post(ui, &json!({"type": "nodownload"}));
    }
}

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

/// The mini player draws its own corners; Windows must not round or outline them again.
fn square_corners(window: &Window) {
    const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
    const DWMWCP_DONOTROUND: u32 = 1;
    dwm_set(window, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DONOTROUND);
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
        .with_inner_size(mini_size(&options.mini_size))
        .with_resizable(false)
        .with_decorations(false)
        // No frame at all: on a window that cannot be resized it shows as a white border.
        .with_undecorated_shadow(false)
        .with_always_on_top(options.mini_on_top)
        .with_skip_taskbar(true)
        .with_focused(false)
        .with_window_icon(icon(32.0))
        // See-through, so the page can draw its own, larger corners.
        .with_transparent(true)
        .with_visible(false)
        .build(target)
        .ok()?;
    square_corners(&window);
    no_outline(&window);
    let saved = options.mini_x.zip(options.mini_y).filter(|(x, y)| {
        // The monitor it was left on may be gone.
        target.available_monitors().any(|m| {
            let (p, s) = (m.position(), m.size());
            (p.x..p.x + s.width as i32 - 60).contains(&(x + 30))
                && (p.y..p.y + s.height as i32 - 40).contains(&(y + 20))
        })
    });
    let primary = target.primary_monitor().or_else(|| target.available_monitors().next());
    let size = mini_on(&options.mini_size, primary.as_ref());
    window.set_inner_size(size);
    let place = saved.or_else(|| {
        let m = primary?;
        let gap = |v: f64| (v * m.scale_factor()) as i32;
        Some((
            m.position().x + m.size().width as i32 - size.width as i32 - gap(18.0),
            m.position().y + m.size().height as i32 - size.height as i32 - gap(66.0),
        ))
    });
    if let Some((x, y)) = place {
        window.set_outer_position(PhysicalPosition::new(x, y));
        // A large card left near an edge must not hang off the screen.
        if let Some(m) = window.current_monitor() {
            window.set_outer_position(PhysicalPosition::new(
                inside(x, size.width, m.position().x, m.size().width),
                inside(y, size.height, m.position().y, m.size().height),
            ));
        }
    }
    let view = WebViewBuilder::new_with_web_context(context)
        .with_custom_protocol("vea".into(), move |_, req| asset(req.uri().path(), &files))
        .with_url(format!("vea://localhost/mini?lang={}", options.lang))
        .with_bounds(full(&window))
        .with_transparent(true)
        .with_focused(false)
        .with_additional_browser_args(mini_args())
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

/// The icon, and its entries: to name in the chosen language, and to grey out the mini player's.
fn tray(proxy: EventLoopProxy<Msg>, scale: f64) -> Option<(TrayIcon, Vec<(&'static str, MenuItem)>)> {
    let mut items = Vec::new();
    let menu = Menu::new();
    let mini = MenuItem::with_id("mini", "Мини-плеер", true, None);
    let entries = [
        ("show", "Открыть VeaMusic"), ("", ""), ("play", "Пауза или играть"), ("next", "Следующий трек"),
        ("prev", "Предыдущий трек"), ("", ""), ("mini", "Мини-плеер"), ("", ""), ("quit", "Выйти"),
    ];
    for (id, text) in entries {
        if id.is_empty() {
            let _ = menu.append(&PredefinedMenuItem::separator());
            continue;
        }
        let item = if id == "mini" { mini.clone() } else { MenuItem::with_id(id, text, true, None) };
        let _ = menu.append(&item);
        items.push((id, item));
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
    Some((icon, items))
}

/// What plays now, from whichever player it is: remembered, and shown in the mini player.
fn follow(v: Value, mini: &Option<Mini>, mixer: &std::sync::mpsc::Sender<()>, state: &mut Value, queue: &mut Value) {
    let known = match v["type"].as_str() {
        Some("state") => {
            if v["playing"] == true && (state["playing"] != true || state["id"] != v["id"]) {
                let _ = mixer.send(());
            }
            state
        }
        Some("queue") => queue,
        _ => return,
    };
    if let Some(m) = mini {
        post(&m.view, &v);
    }
    *known = v;
}

/// Spotify's own web player, made only once somebody opens it: it costs a process of its own.
fn open_spotify(window: &Window, context: &mut WebContext, bounds: Rect, proxy: EventLoopProxy<Msg>) -> wry::Result<WebView> {
    WebViewBuilder::new_with_web_context(context)
        .with_url(SPOTIFY)
        .with_permission_handler(|kind| match kind {
            PermissionKind::Microphone | PermissionKind::Camera => PermissionResponse::Deny,
            _ => PermissionResponse::Default,
        })
        .with_bounds(bounds)
        .with_background_color((18, 18, 18, 255))
        .with_additional_browser_args(browser_args())
        .with_initialization_script_for_main_only(include_str!("../ui/spotify-bridge.js"), true)
        .with_navigation_handler(|url| url.starts_with("https://") || url == "about:blank")
        .with_new_window_req_handler(|_, _| NewWindowResponse::Deny)
        .with_ipc_handler(move |req: Request<String>| {
            // Sign-in pages load in this view too; only the player may talk to the app.
            if req.uri().host() != Some(SPOTIFY_HOST) {
                return;
            }
            if let Ok(v) = serde_json::from_str(req.body()) {
                let _ = proxy.send_event(Msg::Spotify(v));
            }
        })
        .build_as_child(window)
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

/// Windows' hit code of the edge or corner being pulled.
fn direction(s: &str) -> Option<usize> {
    Some(match s {
        "w" => 10,
        "e" => 11,
        "n" => 12,
        "nw" => 13,
        "ne" => 14,
        "s" => 15,
        "sw" => 16,
        "se" => 17,
        _ => return None,
    })
}

fn main() {
    if !instance::claim(&loader::data_dir()) {
        return;
    }
    if let Err(e) = run() {
        loader::show_error(&format!(
            "Не удалось запустить WebView2.\nПроверь, что установлен Microsoft Edge WebView2 Runtime.\n\n\
             WebView2 did not start. Check that Microsoft Edge WebView2 Runtime is installed.\n\n{e}"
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
    // One data folder can serve only one set of browser arguments.
    let mut mini_context = WebContext::new(Some(loader::data_dir().join("mini")));
    let pictures = Arc::new(Mutex::new(Pictures::default()));

    let (proxy, files) = (events.create_proxy(), pictures.clone());
    let ui = WebViewBuilder::new_with_web_context(&mut context)
        .with_custom_protocol("vea".into(), move |_, req| asset(req.uri().path(), &files))
        .with_url("vea://localhost/")
        .with_initialization_script(locale::script())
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
        .with_initialization_script_for_main_only(BRIDGE, true)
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
    let (tray, tray_items) = tray(events.create_proxy(), window.scale_factor()).unzip();
    let mut options = Options::default();
    let mut mini: Option<Mini> = None;
    let mut mini_pinned = false; // opened by hand, so it stays when the main window returns
    let mut state = Value::Null;
    let mut queue = Value::Null;
    let mut look = Value::Null;
    let mut local = false; // the UI itself plays a song of osu!, YouTube Music is paused
    let osu_proxy = events.create_proxy();
    let discord_proxy = events.create_proxy();
    let spotify_proxy = events.create_proxy();
    let mut spotify: Option<WebView> = None;
    let known = Arc::new(discord::Known::default());
    let handing = Arc::new(std::sync::atomic::AtomicBool::new(false));
    let choosing = Arc::new(std::sync::atomic::AtomicBool::new(false));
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
                "ontop" => {
                    options.mini_on_top = !options.mini_on_top;
                    if let Some(m) = &mini {
                        m.window.set_always_on_top(options.mini_on_top);
                    }
                    // The UI keeps the settings, so it has to remember this one too.
                    post(ui, &json!({"type": "miniontop", "on": options.mini_on_top}));
                }
                action => post(ui, &json!({"type": "hotkey", "action": action})),
            },
            Event::UserEvent(Msg::Mini(v)) => match v["op"].as_str().unwrap_or_default() {
                "ready" => {
                    if let Some(m) = &mini {
                        post(&m.view, &look);
                        post(&m.view, &state);
                        post(&m.view, &queue);
                        if local {
                            post(ui, &json!({"type": "position"}));
                        }
                    }
                }
                "do" => post(ui, &json!({"type": "hotkey", "action": v["action"]})),
                "drag" => {
                    if let Some(m) = &mini {
                        hotkeys::drag(m.window.hwnd(), hotkeys::CAPTION);
                    }
                }
                "seek" => post(ui, &json!({"type": "seek", "to": v["to"]})),
                "show" => act = Some(Act::Show),
                "size" => {
                    if let Some(size @ ("s" | "m" | "l")) = v["size"].as_str() {
                        options.mini_size = size.into();
                        if let Some(m) = &mini {
                            resize_mini(m, size);
                        }
                        post(ui, &json!({"type": "minisize", "size": size}));
                    }
                }
                "volume" => post(ui, &json!({"type": "volume", "to": v["to"]})),
                "jump" => post(ui, &json!({"type": "jump", "index": v["index"]})),
                "download" => download_current(&state, ui),
                "menu" => {
                    if let Some(m) = &mini {
                        mini_menu(m, &options);
                    }
                }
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
                if !local {
                    follow(v, &mini, &mixer, &mut state, &mut queue);
                }
            }
            Event::UserEvent(Msg::Spotify(v)) => {
                // A last word from a page that has just been closed counts for nothing.
                if spotify.is_some() {
                    post(ui, &json!({"type": "spotify", "state": v}));
                }
            }
            Event::UserEvent(Msg::Discord(how)) => post(ui, &json!({"type": "discord", "how": how})),
            Event::UserEvent(Msg::Osu(found)) => {
                let Some((songs, folder)) = found else {
                    post(ui, &json!({"type": "osu", "busy": true}));
                    return;
                };
                post(ui, &json!({"type": "osu", "songs": songs, "folder": folder}));
                pictures.lock().unwrap().osu = songs.into_iter().map(|s| (s.id, (s.audio, s.art))).collect();
            }
            Event::UserEvent(Msg::Ui(v)) => match v["op"].as_str().unwrap_or_default() {
                "ready" => {
                    post(ui, &json!({"type": "engine", "wallpaper": wallpaper}));
                    post(ui, &theme_msg(&theme));
                    let engine = wry::webview_version().unwrap_or_else(|e| e.to_string());
                    post(ui, &json!({"type": "about", "version": env!("CARGO_PKG_VERSION"), "webview": engine,
                        "gpu": !browser_args().contains("--disable-gpu")}));
                    post(player, &json!({"cmd": "hello"}));
                    // The page may have been reloaded in another language: it has forgotten this.
                    post(ui, &json!({"type": "mini", "open": mini.is_some()}));
                }
                "player" => post(player, &v["msg"]),
                "local" => {
                    let what = [&v["state"], &v["queue"]].into_iter().find(|w| w.is_object());
                    local = what.is_some();
                    if let Some(what) = what {
                        follow(what.clone(), &mini, &mixer, &mut state, &mut queue);
                    }
                }
                "osu" => {
                    let how = v["do"].as_str().unwrap_or_default().to_string();
                    if how == "off" {
                        pictures.lock().unwrap().osu.clear();
                        return;
                    }
                    let (proxy, choosing, owner) = (osu_proxy.clone(), choosing.clone(), window.hwnd());
                    std::thread::spawn(move || {
                        use std::sync::atomic::Ordering::SeqCst;
                        if how == "choose" {
                            if choosing.swap(true, SeqCst) {
                                return;
                            }
                            let folder = osu::choose(owner);
                            choosing.store(false, SeqCst);
                            let Some(folder) = folder else { return };
                            osu::set_chosen(Some(&folder));
                        } else if how == "reset" {
                            osu::set_chosen(None);
                        }
                        let _ = proxy.send_event(Msg::Osu(None));
                        let folder = osu::chosen();
                        let songs = osu::songs(folder.as_deref());
                        let _ = proxy.send_event(Msg::Osu(Some((songs, folder.map_or(String::new(), |f| f.display().to_string())))));
                    });
                }
                "spotify" => {
                    let n = |k: &str| v[k].as_f64().unwrap_or(0.0);
                    // Out of sight. Very tall while it works, because the page only fills in as much
                    // of a list as fits: 1200 by 12000 for the page, but drawn at a quarter of that
                    // size, which saves most of the memory. Small while it rests.
                    let aside = |height: f64| Rect {
                        position: LogicalPosition::new(-20000.0, 0.0).into(),
                        size: LogicalSize::new(300.0, height).into(),
                    };
                    let (bounds, visible, zoom) = match v["do"].as_str().unwrap_or_default() {
                        "show" => (
                            Rect {
                                position: LogicalPosition::new(n("x"), n("y")).into(),
                                size: LogicalSize::new(n("w").max(1.0), n("h").max(1.0)).into(),
                            },
                            true,
                            // It does not fit into less than this and would hide its sign-in.
                            (n("w") / 860.0).clamp(0.5, 1.0),
                        ),
                        "wake" => (aside(3000.0), true, 0.25),
                        "sleep" => (aside(200.0), false, 0.25),
                        "cmd" => {
                            if let Some(view) = &spotify {
                                post(view, &v["msg"]);
                            }
                            return;
                        }
                        "off" => {
                            spotify = None;
                            return;
                        }
                        _ => return,
                    };
                    if spotify.is_none() && visible {
                        match open_spotify(&window, &mut context, bounds, spotify_proxy.clone()) {
                            Ok(view) => spotify = Some(view),
                            Err(e) => log(&format!("spotify: {e}")),
                        }
                    }
                    if let Some(view) = &spotify {
                        let _ = view.set_bounds(bounds);
                        let _ = view.zoom(zoom);
                        let _ = view.set_visible(visible);
                        save_memory(view, !visible);
                    }
                    if v["focus"] == true {
                        let _ = ui.focus();
                    }
                }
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
                    hotkeys::drag(window.hwnd(), hotkeys::CAPTION);
                }
                "resize" => {
                    if let Some(d) = v["dir"].as_str().and_then(direction) {
                        hotkeys::drag(window.hwnd(), d);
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
                "discord" => {
                    use std::sync::atomic::Ordering::SeqCst;
                    let Some(address) = discord::address(v["link"].as_str().unwrap_or_default()) else {
                        post(ui, &json!({"type": "discord", "how": "link"}));
                        return;
                    };
                    // One at a time: a second press must not paste the same thing twice.
                    if handing.swap(true, SeqCst) {
                        return;
                    }
                    if !hotkeys::copy(&discord::line(v["text"].as_str().unwrap_or_default())) {
                        handing.store(false, SeqCst);
                        post(ui, &json!({"type": "discord", "how": "failed"}));
                        return;
                    }
                    let (proxy, handing, known) = (discord_proxy.clone(), handing.clone(), known.clone());
                    let send = v["send"] == true;
                    std::thread::spawn(move || {
                        let how = discord::deliver(&address, send, &known, download::open);
                        // Discord may still be reading the clipboard: the next command must wait.
                        std::thread::sleep(std::time::Duration::from_millis(700));
                        handing.store(false, SeqCst);
                        let _ = proxy.send_event(Msg::Discord(how));
                    });
                }
                "download" => download_current(&state, ui),
                "cover" => {
                    let name = v["name"].as_str().unwrap_or_default();
                    let ok = cover::save(name, v["data"].as_str().unwrap_or_default());
                    post(ui, &json!({"type": "cover", "ok": ok.is_some()}));
                }
                // A fixed address: the page cannot ask to open anything else.
                "releases" => {
                    download::open(RELEASES);
                }
                "options" => {
                    let size = options.mini_size.clone();
                    let lang = options.lang.clone();
                    options = serde_json::from_value(v["options"].clone()).unwrap_or_default();
                    for (id, item) in tray_items.iter().flatten() {
                        if let Some(text) = options.labels.get(*id) {
                            item.set_text(text);
                        }
                        if *id == "mini" {
                            item.set_enabled(options.mini_enabled);
                        }
                    }
                    if let Some(m) = &mini {
                        m.window.set_always_on_top(options.mini_on_top);
                        if lang != options.lang {
                            let _ = m.view.load_url(&format!("vea://localhost/mini?lang={}", options.lang));
                        }
                        if size != options.mini_size {
                            resize_mini(m, &options.mini_size);
                        }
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
                spotify = None;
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
                    mini = open_mini(target, &mut mini_context, mini_proxy.clone(), pictures.clone(), &options);
                }
            }
            Some(Act::Mini) => {
                mini_pinned = options.mini_enabled && mini.is_none();
                mini = if mini_pinned {
                    open_mini(target, &mut mini_context, mini_proxy.clone(), pictures.clone(), &options)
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
