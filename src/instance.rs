//! One VeaMusic per data folder: starting it again brings back the window that may be
//! sitting in the tray instead of opening a second player.
use std::{
    collections::hash_map::DefaultHasher,
    ffi::{c_void, OsStr},
    hash::{Hash, Hasher},
    os::windows::ffi::OsStrExt,
    path::Path,
    sync::OnceLock,
};

#[link(name = "kernel32")]
extern "system" {
    fn CreateMutexW(security: *const c_void, owner: i32, name: *const u16) -> *mut c_void;
    fn GetLastError() -> u32;
}
#[link(name = "user32")]
extern "system" {
    fn RegisterWindowMessageW(name: *const u16) -> u32;
    fn PostMessageW(window: *mut c_void, message: u32, wparam: usize, lparam: isize) -> i32;
    fn AllowSetForegroundWindow(process: u32) -> i32;
}

static ID: OnceLock<(u32, usize)> = OnceLock::new();

fn wide(s: &str) -> Vec<u16> {
    OsStr::new(s).encode_wide().chain([0]).collect()
}

/// False if another copy already runs; that copy has then been asked to show itself.
pub fn claim(data: &Path) -> bool {
    const ERROR_ALREADY_EXISTS: u32 = 183;
    const HWND_BROADCAST: usize = 0xFFFF;
    let mut h = DefaultHasher::new();
    data.hash(&mut h);
    let id = h.finish() as usize;
    unsafe {
        let message = RegisterWindowMessageW(wide("VeaMusic.Show").as_ptr());
        let _ = ID.set((message, id));
        // Never closed on purpose: Windows releases it when the process ends.
        CreateMutexW(std::ptr::null(), 0, wide(&format!("Local\\VeaMusic-{id:x}")).as_ptr());
        if GetLastError() != ERROR_ALREADY_EXISTS {
            return true;
        }
        AllowSetForegroundWindow(u32::MAX);
        PostMessageW(HWND_BROADCAST as *mut c_void, message, id, 0);
    }
    false
}

/// Whether this window message is another copy asking us to come forward.
pub fn asked(message: u32, wparam: usize) -> bool {
    ID.get() == Some(&(message, wparam))
}
