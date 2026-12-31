//! Hands a music bot's command to Discord: opens the chosen channel in the user's own Discord
//! and pastes the text into the message box. It never presses Enter: sending stays with the
//! user, because Discord forbids programs that write messages from an ordinary account.
use std::{ffi::c_void, thread::sleep, time::{Duration, Instant}};

#[repr(C)]
struct Input {
    kind: u32,
    align: u32,
    // KEYBDINPUT inside a union as large as MOUSEINPUT.
    key: u16,
    scan: u16,
    flags: u32,
    time: u32,
    extra: usize,
    rest: [u32; 2],
}

#[link(name = "user32")]
extern "system" {
    fn GetForegroundWindow() -> *mut c_void;
    fn AllowSetForegroundWindow(process: u32) -> i32;
    fn GetWindowThreadProcessId(window: *mut c_void, process: *mut u32) -> u32;
    fn GetWindowTextW(window: *mut c_void, text: *mut u16, length: i32) -> i32;
    fn GetAsyncKeyState(key: i32) -> i16;
    fn SendInput(count: u32, inputs: *const Input, size: i32) -> u32;
}
#[link(name = "kernel32")]
extern "system" {
    fn OpenProcess(access: u32, inherit: i32, process: u32) -> *mut c_void;
    fn QueryFullProcessImageNameW(process: *mut c_void, flags: u32, name: *mut u16, length: *mut u32) -> i32;
    fn CloseHandle(handle: *mut c_void) -> i32;
}

/// "https://discord.com/channels/1/2" as copied in Discord, to the address its app opens.
/// Nothing but numbers from the link gets through.
pub fn address(link: &str) -> Option<String> {
    let rest = link.trim().strip_prefix("https://")?;
    let (host, path) = rest.split_once("/channels/")?;
    if !["discord.com", "ptb.discord.com", "canary.discord.com", "discordapp.com"].contains(&host) {
        return None;
    }
    let id = |s: &&str| (15..=21).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_digit());
    let mut parts = path.split(['/', '?', '#']);
    let server = parts.next().filter(|s| *s == "@me" || id(s))?;
    let channel = parts.next().filter(id)?;
    Some(format!("discord://-/channels/{server}/{channel}"))
}

/// One line of ordinary text: a line break could act as Enter somewhere.
pub fn line(text: &str) -> String {
    text.chars().map(|c| if c.is_control() { ' ' } else { c }).take(400).collect::<String>().trim().to_string()
}

/// Windows lets only the program in front pass that place on, so this comes before opening.
pub fn let_forward() {
    unsafe { AllowSetForegroundWindow(u32::MAX) };
}

/// The title of the window in front, if it belongs to Discord.
fn title() -> Option<String> {
    const QUERY_LIMITED: u32 = 0x1000;
    // SAFETY: every buffer is passed with its own length, the handle is closed once.
    unsafe {
        let window = GetForegroundWindow();
        let mut process = 0;
        GetWindowThreadProcessId(window, &mut process);
        let handle = OpenProcess(QUERY_LIMITED, 0, process);
        if handle.is_null() {
            return None;
        }
        let (mut name, mut length) = ([0u16; 600], 600u32);
        let ok = QueryFullProcessImageNameW(handle, 0, name.as_mut_ptr(), &mut length) != 0;
        CloseHandle(handle);
        let path = String::from_utf16_lossy(&name[..length as usize]).to_lowercase();
        if !ok || !path.rsplit('\\').next()?.starts_with("discord") {
            return None;
        }
        let mut text = [0u16; 300];
        let n = GetWindowTextW(window, text.as_mut_ptr(), 300).max(0) as usize;
        Some(String::from_utf16_lossy(&text[..n]))
    }
}

fn paste() -> bool {
    const KEYBOARD: u32 = 1;
    const UP: u32 = 2;
    let press = |key, flags| Input { kind: KEYBOARD, align: 0, key, scan: 0, flags, time: 0, extra: 0, rest: [0; 2] };
    let keys = [press(0x11, 0), press(0x56, 0), press(0x56, UP), press(0x11, UP)];
    unsafe { SendInput(4, keys.as_ptr(), std::mem::size_of::<Input>() as i32) == 4 }
}

/// Waits until Discord is in front with the channel loaded, then pastes the clipboard.
/// False if that did not happen in time; the text is still in the clipboard then.
pub fn deliver() -> bool {
    let end = Instant::now() + Duration::from_secs(12);
    let (mut last, mut since) = (String::new(), Instant::now());
    while Instant::now() < end {
        sleep(Duration::from_millis(60));
        // While Discord is still starting its window is called just "Discord".
        let now = title().filter(|t| !matches!(t.trim(), "" | "Discord" | "Discord Updater")).unwrap_or_default();
        // A key of the shortcut that is still held would turn Ctrl+V into something else.
        let held = [0x10, 0x11, 0x12, 0x5B, 0x5C].iter().any(|k| unsafe { GetAsyncKeyState(*k) } < 0);
        if now != last || now.is_empty() || held {
            (last, since) = (now, Instant::now());
        } else if since.elapsed() > Duration::from_millis(800) {
            return paste();
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opens_only_channels() {
        assert_eq!(address(" https://discord.com/channels/123456789012345678/987654321098765432 ").unwrap(), "discord://-/channels/123456789012345678/987654321098765432");
        assert!(address("https://ptb.discord.com/channels/@me/987654321098765432").is_some());
        for bad in ["", "https://discord.com/channels/1/2", "https://evil.com/channels/123456789012345678/987654321098765432",
            "https://discord.com/channels/123456789012345678", "https://discord.com/channels/123456789012345678/98765432109876543x",
            "http://discord.com/channels/123456789012345678/987654321098765432"] {
            assert!(address(bad).is_none(), "{bad}");
        }
    }

    #[test]
    fn text_is_one_line() {
        assert_eq!(line("m!play a\r\nb\t"), "m!play a  b");
        assert_eq!(std::mem::size_of::<Input>(), 40);
    }

    /// By hand, with a window of a program called discord-something in front.
    #[test]
    #[ignore]
    fn pastes_into_the_window_in_front() {
        assert!(crate::hotkeys::copy("m!play test"));
        assert!(deliver());
    }
}
