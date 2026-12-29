//! Lets VeaMusic ship as a single file. The GNU toolchain can only link Microsoft's
//! WebView2Loader.dll dynamically, which would require it next to the exe. We define the
//! functions wry needs ourselves, so the linker never adds that import; the DLL travels
//! inside the exe and is unpacked to the data folder on first use.
use std::{
    ffi::{c_char, c_void, OsStr},
    fs, io,
    os::windows::ffi::OsStrExt,
    path::PathBuf,
    sync::OnceLock,
};

static DLL: &[u8] = include_bytes!("../assets/WebView2Loader.dll");
const E_FAIL: i32 = 0x8000_4005_u32 as i32;

#[link(name = "kernel32")]
extern "system" {
    fn LoadLibraryW(path: *const u16) -> *mut c_void;
    fn GetProcAddress(module: *mut c_void, name: *const c_char) -> *mut c_void;
}
#[link(name = "user32")]
extern "system" {
    fn MessageBoxW(owner: *mut c_void, text: *const u16, title: *const u16, kind: u32) -> i32;
}

fn wide(s: &OsStr) -> Vec<u16> {
    s.encode_wide().chain([0]).collect()
}

pub fn data_dir() -> PathBuf {
    std::env::var_os("VEAMUSIC_DATA")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("LOCALAPPDATA").map(|d| PathBuf::from(d).join("VeaMusic")))
        .unwrap_or_else(|| std::env::temp_dir().join("VeaMusic"))
}

fn unpack() -> io::Result<PathBuf> {
    let dir = data_dir();
    let path = dir.join("WebView2Loader.dll");
    // Compare contents, so a damaged or replaced file is never loaded.
    if fs::read(&path).map_or(true, |b| b != DLL) {
        fs::create_dir_all(&dir)?;
        let part = dir.join(format!("WebView2Loader.{}.tmp", std::process::id()));
        fs::write(&part, DLL)?;
        fs::rename(&part, &path)?;
    }
    Ok(path)
}

fn function(name: &std::ffi::CStr) -> Option<*mut c_void> {
    static MODULE: OnceLock<usize> = OnceLock::new();
    let module = *MODULE.get_or_init(|| {
        unpack().map_or(0, |p| unsafe { LoadLibraryW(wide(p.as_os_str()).as_ptr()) as usize })
    });
    if module == 0 {
        return None;
    }
    let f = unsafe { GetProcAddress(module as *mut c_void, name.as_ptr()) };
    (!f.is_null()).then_some(f)
}

#[no_mangle]
unsafe extern "system" fn CreateCoreWebView2EnvironmentWithOptions(
    browser: *const u16,
    data: *const u16,
    options: *mut c_void,
    handler: *mut c_void,
) -> i32 {
    type F = unsafe extern "system" fn(*const u16, *const u16, *mut c_void, *mut c_void) -> i32;
    match function(c"CreateCoreWebView2EnvironmentWithOptions") {
        Some(f) => std::mem::transmute::<*mut c_void, F>(f)(browser, data, options, handler),
        None => E_FAIL,
    }
}

#[no_mangle]
unsafe extern "system" fn GetAvailableCoreWebView2BrowserVersionString(
    browser: *const u16,
    version: *mut *mut u16,
) -> i32 {
    type F = unsafe extern "system" fn(*const u16, *mut *mut u16) -> i32;
    match function(c"GetAvailableCoreWebView2BrowserVersionString") {
        Some(f) => std::mem::transmute::<*mut c_void, F>(f)(browser, version),
        None => E_FAIL,
    }
}

/// There is no console to print to, so a failed start has to say why.
pub fn show_error(text: &str) {
    let (text, title) = (wide(OsStr::new(text)), wide(OsStr::new("VeaMusic")));
    unsafe { MessageBoxW(std::ptr::null_mut(), text.as_ptr(), title.as_ptr(), 0x10) };
}
