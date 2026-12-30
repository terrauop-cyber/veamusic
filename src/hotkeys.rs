//! System-wide shortcuts (they work while the window is minimised or a game is in front)
//! and the clipboard, which a page cannot write to unless it has focus.
use std::ffi::c_void;

const WM_HOTKEY: u32 = 0x0312;
const MOD_NOREPEAT: u32 = 0x4000;

#[repr(C)]
struct Message {
    window: *mut c_void,
    message: u32,
    wparam: usize,
}

#[link(name = "user32")]
extern "system" {
    fn RegisterHotKey(window: *mut c_void, id: i32, modifiers: u32, key: u32) -> i32;
    fn UnregisterHotKey(window: *mut c_void, id: i32) -> i32;
    fn GetForegroundWindow() -> *mut c_void;
    fn GetAsyncKeyState(key: i32) -> i16;
    fn GetSystemMetrics(index: i32) -> i32;
    fn GetCursorPos(point: *mut [i32; 2]) -> i32;
    fn ReleaseCapture() -> i32;
    fn PostMessageW(window: *mut c_void, message: u32, wparam: usize, lparam: isize) -> i32;
    fn OpenClipboard(window: *mut c_void) -> i32;
    fn CloseClipboard() -> i32;
    fn EmptyClipboard() -> i32;
    fn SetClipboardData(format: u32, data: *mut c_void) -> *mut c_void;
}
#[link(name = "kernel32")]
extern "system" {
    fn GlobalAlloc(flags: u32, size: usize) -> *mut c_void;
    fn GlobalLock(memory: *mut c_void) -> *mut c_void;
    fn GlobalUnlock(memory: *mut c_void) -> i32;
    fn GlobalFree(memory: *mut c_void) -> *mut c_void;
}

/// "Ctrl+Alt+KeyN" (modifiers plus a browser `KeyboardEvent.code`) to (modifiers, virtual key).
fn parse(combo: &str) -> Option<(u32, u32)> {
    let mut parts: Vec<&str> = combo.split('+').collect();
    let code = parts.pop()?;
    let mut modifiers = 0;
    for p in parts {
        modifiers |= match p {
            "Alt" => 1,
            "Ctrl" => 2,
            "Shift" => 4,
            _ => return None,
        };
    }
    let one = |s: &str| (s.len() == 1).then(|| s.as_bytes()[0]);
    let digit = |s: &str| one(s).filter(u8::is_ascii_digit).map(|b| (b - b'0') as u32);
    let key = if let Some(c) = code.strip_prefix("Key") {
        one(c).filter(u8::is_ascii_uppercase)? as u32
    } else if let Some(c) = code.strip_prefix("Digit") {
        0x30 + digit(c)?
    } else if let Some(c) = code.strip_prefix("Numpad").and_then(digit) {
        0x60 + c
    } else if let Some(n) = code.strip_prefix('F').and_then(|n| n.parse::<u32>().ok()) {
        (1..=24).contains(&n).then_some(0x6F + n)?
    } else {
        match code {
            "Space" => 0x20,
            "PageUp" => 0x21,
            "PageDown" => 0x22,
            "End" => 0x23,
            "Home" => 0x24,
            "ArrowLeft" => 0x25,
            "ArrowUp" => 0x26,
            "ArrowRight" => 0x27,
            "ArrowDown" => 0x28,
            "Insert" => 0x2D,
            "Delete" => 0x2E,
            "Semicolon" => 0xBA,
            "Equal" => 0xBB,
            "Comma" => 0xBC,
            "Minus" => 0xBD,
            "Period" => 0xBE,
            "Slash" => 0xBF,
            "Backquote" => 0xC0,
            "BracketLeft" => 0xDB,
            "Backslash" => 0xDC,
            "BracketRight" => 0xDD,
            "Quote" => 0xDE,
            _ => return None,
        }
    };
    Some((modifiers, key))
}

/// Registered shortcuts; the position in the list is the id Windows reports back.
#[derive(Default)]
pub struct Hotkeys {
    actions: Vec<String>,
}

impl Hotkeys {
    /// Replaces all shortcuts and returns the actions whose keys are taken by another program.
    /// Must run on the event loop's thread: that is where Windows delivers the presses.
    pub fn set(&mut self, keys: &[(String, String)]) -> Vec<String> {
        for id in 0..self.actions.len() {
            unsafe { UnregisterHotKey(std::ptr::null_mut(), id as i32) };
        }
        self.actions = keys.iter().map(|(action, _)| action.clone()).collect();
        let mut failed = Vec::new();
        for (id, (action, combo)) in keys.iter().enumerate() {
            // Holding the key should keep changing the volume, but not keep toggling pause.
            let repeat = action.starts_with("vol") || action.starts_with("seek");
            let ok = parse(combo).is_some_and(|(modifiers, key)| {
                let modifiers = modifiers | if repeat { 0 } else { MOD_NOREPEAT };
                unsafe { RegisterHotKey(std::ptr::null_mut(), id as i32, modifiers, key) != 0 }
            });
            if !ok {
                failed.push(action.clone());
            }
        }
        failed
    }

    pub fn action(&self, id: usize) -> Option<&str> {
        self.actions.get(id).map(String::as_str)
    }
}

pub enum Signal {
    Hotkey(usize),
    Show,
}

/// What this window message (`*const MSG`) means to us, if anything.
///
/// # Safety
/// `message` must point to a valid Win32 MSG, which is what tao's message hook passes.
pub unsafe fn signal(message: *const c_void) -> Option<Signal> {
    let m = &*(message as *const Message);
    match m.message {
        WM_HOTKEY => Some(Signal::Hotkey(m.wparam)),
        other => crate::instance::asked(other, m.wparam).then_some(Signal::Show),
    }
}

pub fn is_foreground(window: isize) -> bool {
    unsafe { GetForegroundWindow() as isize == window }
}

/// Lets Windows move (`CAPTION`) or resize (any other hit code) a window that has no frame.
///
/// Not tao's `drag_window`: it remembers that a drag began until Windows reports its end. A
/// request that arrives after the button is already up begins none, and from then on tao
/// ignored every other one, so the window could no longer be moved.
pub fn drag(window: isize, hit: usize) {
    const WM_NCLBUTTONDOWN: u32 = 0x00A1;
    const SM_SWAPBUTTON: i32 = 23;
    unsafe {
        // The left button, which is the right one for a left-handed mouse.
        let key = if GetSystemMetrics(SM_SWAPBUTTON) != 0 { 2 } else { 1 };
        if GetAsyncKeyState(key) >= 0 {
            return;
        }
        let mut at = [0i32; 2];
        GetCursorPos(&mut at);
        ReleaseCapture();
        let lparam = (at[0] as u16 as u32 | (at[1] as u16 as u32) << 16) as i32 as isize;
        PostMessageW(window as *mut c_void, WM_NCLBUTTONDOWN, hit, lparam);
    }
}

pub const CAPTION: usize = 2;

pub fn copy(text: &str) -> bool {
    const CF_UNICODETEXT: u32 = 13;
    const GMEM_MOVEABLE: u32 = 2;
    let data: Vec<u16> = text.encode_utf16().chain([0]).collect();
    unsafe {
        // Another program may be holding the clipboard for a moment.
        if !(0..10).any(|n| {
            if n > 0 {
                std::thread::sleep(std::time::Duration::from_millis(10));
            }
            OpenClipboard(std::ptr::null_mut()) != 0
        }) {
            return false;
        }
        let memory = GlobalAlloc(GMEM_MOVEABLE, data.len() * 2);
        let target = if memory.is_null() { memory } else { GlobalLock(memory) };
        let mut ok = false;
        if !target.is_null() {
            std::ptr::copy_nonoverlapping(data.as_ptr(), target.cast(), data.len());
            GlobalUnlock(memory);
            EmptyClipboard();
            ok = !SetClipboardData(CF_UNICODETEXT, memory).is_null();
        }
        if !ok && !memory.is_null() {
            GlobalFree(memory);
        }
        CloseClipboard();
        ok
    }
}

#[cfg(test)]
mod tests {
    use super::parse;

    #[test]
    fn parses_combinations() {
        assert_eq!(parse("Ctrl+Alt+Space"), Some((3, 0x20)));
        assert_eq!(parse("Shift+KeyN"), Some((4, 0x4E)));
        assert_eq!(parse("F9"), Some((0, 0x78)));
        assert_eq!(parse("Alt+Digit0"), Some((1, 0x30)));
        assert_eq!(parse("Ctrl+Numpad5"), Some((2, 0x65)));
    }

    #[test]
    fn rejects_nonsense() {
        for bad in ["", "Ctrl", "Ctrl+", "Hyper+KeyA", "Ctrl+Keya", "F25", "F0", "KeyAB", "Digitx"] {
            assert_eq!(parse(bad), None, "{bad}");
        }
    }
}
