//! "Download" opens the track on ytgogo.com in the default browser; the user finishes there.
use std::ffi::{c_void, OsStr};
use std::os::windows::ffi::OsStrExt;

/// The page for one track, or None if this is not a video id. Nothing else reaches the shell.
pub fn url(id: &str) -> Option<String> {
    let ok = id.len() == 11 && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_');
    ok.then(|| format!("https://www.ytgogo.com/?url=https%3A%2F%2Fmusic.youtube.com%2Fwatch%3Fv%3D{id}"))
}

pub fn open(url: &str) -> bool {
    #[link(name = "shell32", kind = "raw-dylib")]
    extern "system" {
        fn ShellExecuteW(owner: *mut c_void, verb: *const u16, file: *const u16, args: *const u16, dir: *const u16, show: i32) -> isize;
    }
    let wide = |s: &str| OsStr::new(s).encode_wide().chain([0]).collect::<Vec<u16>>();
    let null = std::ptr::null::<u16>();
    // Values above 32 mean success.
    unsafe { ShellExecuteW(std::ptr::null_mut(), wide("open").as_ptr(), wide(url).as_ptr(), null, null, 1) > 32 }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_only_video_ids() {
        assert!(url("TwXfCAtctEs").unwrap().ends_with("watch%3Fv%3DTwXfCAtctEs"));
        assert!(url("").is_none());
        assert!(url("abc&calc.exe").is_none());
        assert!(url("TwXfCAtctEsX").is_none());
    }
}
