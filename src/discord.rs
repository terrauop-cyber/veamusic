//! Hands a music bot's command to Discord: opens the chosen channel in the user's own Discord
//! and pastes the text into the message box. If the user wants it, Enter is pressed too: one
//! message for one press of a button, and only once the right channel is known to be open.
use std::{ffi::c_void, thread::sleep, sync::Mutex, time::{Duration, Instant}};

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
    fn EnumWindows(each: unsafe extern "system" fn(*mut c_void, isize) -> i32, value: isize) -> i32;
    fn IsWindowVisible(window: *mut c_void) -> i32;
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

/// The title of this window, if it belongs to Discord.
fn title_of(window: *mut c_void) -> Option<String> {
    const QUERY_LIMITED: u32 = 0x1000;
    // Tests must never reach the real Discord of whoever runs them.
    const PROGRAM: &str = if cfg!(test) { "discord-probe" } else { "discord" };
    // SAFETY: every buffer is passed with its own length, the handle is closed once.
    unsafe {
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
        if !ok || !path.rsplit('\\').next()?.starts_with(PROGRAM) {
            return None;
        }
        let mut text = [0u16; 300];
        let n = GetWindowTextW(window, text.as_mut_ptr(), 300).max(0) as usize;
        Some(plain(&String::from_utf16_lossy(&text[..n])))
    }
}

/// Without the unread marks in front, which come and go: "(3) ", "• ".
fn plain(title: &str) -> String {
    let t = title.trim_start_matches(['•', ' ']);
    let t = t.strip_prefix('(').and_then(|r| r.split_once(") ")).filter(|(n, _)| n.bytes().all(|b| b.is_ascii_digit())).map_or(t, |(_, r)| r);
    t.trim().to_string()
}

/// While Discord is still starting, its window has no name of a channel.
fn loading(title: &str) -> bool {
    matches!(title, "" | "Discord" | "Discord Updater")
}

/// Whether Discord already runs and shows something.
fn running() -> bool {
    unsafe extern "system" fn each(window: *mut c_void, found: isize) -> i32 {
        if IsWindowVisible(window) != 0 && title_of(window).is_some_and(|t| !loading(&t)) {
            *(found as *mut bool) = true;
            return 0;
        }
        1
    }
    let mut found = false;
    unsafe { EnumWindows(each, &mut found as *mut bool as isize) };
    found
}

/// Waits until Discord is in front and has shown one fitting title for a while.
fn settle(fits: impl Fn(&str) -> bool, calm: u64, limit: u64) -> Option<String> {
    let end = Instant::now() + Duration::from_millis(limit);
    let (mut last, mut since) = (None, Instant::now());
    while Instant::now() < end {
        sleep(Duration::from_millis(50));
        let now = title_of(unsafe { GetForegroundWindow() }).filter(|t| fits(t));
        // A key of the shortcut that is still held would change what the pressed keys mean.
        let held = [0x10, 0x11, 0x12, 0x5B, 0x5C].iter().any(|k| unsafe { GetAsyncKeyState(*k) } < 0);
        if now.is_none() || held || now != last {
            (last, since) = (now, Instant::now());
        } else if since.elapsed() > Duration::from_millis(calm) {
            return last;
        }
    }
    None
}

/// Presses the keys together, with Ctrl if asked.
fn press(ctrl: bool, key: u16) -> bool {
    const KEYBOARD: u32 = 1;
    const UP: u32 = 2;
    let one = |key, flags| Input { kind: KEYBOARD, align: 0, key, scan: 0, flags, time: 0, extra: 0, rest: [0; 2] };
    let all = [one(0x11, 0), one(key, 0), one(key, UP), one(0x11, UP)];
    let keys = if ctrl { &all[..] } else { &all[1..3] };
    unsafe { SendInput(keys.len() as u32, keys.as_ptr(), std::mem::size_of::<Input>() as i32) == keys.len() as u32 }
}

/// What the wanted channel's window is called: (address, title). Learned once per start.
pub type Known = Mutex<Option<(String, String)>>;

/// Opens the channel and pastes the clipboard there, and sends it when `send` is set and the
/// channel is certain. Says how far it got: "sent", "pasted", "copied" or "noapp".
pub fn deliver(address: &str, send: bool, known: &Known, open: impl Fn(&str) -> bool) -> &'static str {
    let go = |to: &str| {
        // Windows lets only the program in front pass that place on.
        unsafe { AllowSetForegroundWindow(u32::MAX) };
        open(to)
    };
    let ready = |t: &str| !loading(t);
    let was_running = running();
    if send && was_running {
        let name = known.lock().unwrap().clone().filter(|(a, _)| a == address).map(|(_, name)| name);
        if let Some(name) = name {
            if !go(address) {
                return "noapp";
            }
            if settle(|t| t == name, 400, 3000).is_some() {
                return finish(&name);
            }
        }
        // Discord does not say which channel is open. So go to the friends page first: the
        // title that then follows the channel's address must be the channel's.
        if !go("discord://-/channels/@me") {
            return "noapp";
        }
        let Some(home) = settle(|_| true, 700, 5000) else { return "copied" };
        go(address);
        if let Some(name) = settle(|t| ready(t) && t != home, 800, 6000) {
            *known.lock().unwrap() = Some((address.into(), name.clone()));
            return finish(&name);
        }
    } else if !go(address) {
        return "noapp";
    }
    // Not certain, or not wanted: the user looks and presses Enter.
    if settle(ready, 800, 12000).is_some() && press(true, b'V' as u16) { "pasted" } else { "copied" }
}

fn finish(name: &str) -> &'static str {
    // Replaces what was left in the box, or it would be sent along.
    if !press(true, b'A' as u16) || !press(true, b'V' as u16) {
        return "copied";
    }
    // Looked at again, in case the user has gone elsewhere in this moment.
    if settle(|t| t == name, 250, 1500).is_some() && press(false, 0x0D) { "sent" } else { "pasted" }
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

    #[test]
    fn unread_marks_do_not_matter() {
        assert_eq!(plain("(12) Discord | #music | x"), "Discord | #music | x");
        assert_eq!(plain("• Discord | #music"), "Discord | #music");
        assert_eq!(plain("(new) #music"), "(new) #music");
    }

    /// By hand: needs a stand-in window of a program called discord-probe, which reads the
    /// address from the file OPEN and changes its title. SEND, TIMES: what to do.
    #[test]
    #[ignore]
    fn hands_over_to_a_stand_in() {
        let var = |n: &str| std::env::var(n).unwrap();
        let known = Known::default();
        for n in 0..var("TIMES").parse::<u32>().unwrap() {
            assert!(crate::hotkeys::copy(&format!("m!play {n}")));
            let t = Instant::now();
            let how = deliver("discord://-/channels/1/2", var("SEND") == "1", &known, |a| std::fs::write(var("OPEN"), a).is_ok());
            sleep(Duration::from_millis(700));
            println!("{how} in {} ms", t.elapsed().as_millis());
        }
    }
}
