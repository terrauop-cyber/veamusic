//! Shows VeaMusic, not "WebView2", in the Windows volume mixer. The sound comes from a WebView2
//! process, so its audio session carries that program's name until somebody renames it.
use std::{
    collections::HashSet,
    sync::mpsc::{channel, Sender},
    time::Duration,
};
use windows::{
    core::{Interface, Result, HSTRING, PWSTR},
    Win32::{
        Foundation::CloseHandle,
        Media::Audio::{
            eRender, IAudioSessionControl2, IAudioSessionManager2, IMMDeviceEnumerator,
            MMDeviceEnumerator, DEVICE_STATE_ACTIVE,
        },
        System::{
            Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_ALL, COINIT_MULTITHREADED},
            Diagnostics::ToolHelp::{
                CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
                TH32CS_SNAPPROCESS,
            },
        },
    },
};

const NAME: &str = "VeaMusic";

/// This process and everything it started, WebView2's helpers included.
fn family() -> Result<HashSet<u32>> {
    let mut pairs = Vec::new();
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)?;
        let mut p = PROCESSENTRY32W { dwSize: size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        let mut more = Process32FirstW(snapshot, &mut p).is_ok();
        while more {
            pairs.push((p.th32ProcessID, p.th32ParentProcessID));
            more = Process32NextW(snapshot, &mut p).is_ok();
        }
        let _ = CloseHandle(snapshot);
    }
    let mut ours = HashSet::from([std::process::id()]);
    while let Some(&(child, _)) = pairs.iter().find(|(c, parent)| ours.contains(parent) && !ours.contains(c)) {
        ours.insert(child);
    }
    Ok(ours)
}

/// Our audio sessions on every output device.
fn sessions() -> Result<Vec<IAudioSessionControl2>> {
    let (ours, mut found) = (family()?, Vec::new());
    unsafe {
        let devices: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let devices = devices.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)?;
        for d in 0..devices.GetCount()? {
            let manager = devices.Item(d).and_then(|d| d.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None));
            let Ok(list) = manager.and_then(|m| m.GetSessionEnumerator()) else { continue };
            for s in 0..list.GetCount()? {
                let Ok(session) = list.GetSession(s).and_then(|s| s.cast::<IAudioSessionControl2>()) else { continue };
                if session.GetProcessId().is_ok_and(|id| ours.contains(&id)) {
                    found.push(session);
                }
            }
        }
    }
    Ok(found)
}

/// True once there was a session to name.
fn rename(icon: &HSTRING) -> Result<bool> {
    let sessions = sessions()?;
    for session in &sessions {
        unsafe {
            let now: PWSTR = session.GetDisplayName()?;
            let same = now.to_string().is_ok_and(|n| n == NAME);
            CoTaskMemFree(Some(now.0 as *const _));
            if !same {
                session.SetDisplayName(&HSTRING::from(NAME), std::ptr::null())?;
                session.SetIconPath(icon, std::ptr::null())?;
            }
        }
    }
    Ok(!sessions.is_empty())
}

/// Send to the returned channel whenever playback starts or the track changes: only then can a
/// new session appear, so nothing has to run in between.
pub fn start() -> Sender<()> {
    let (tell, told) = channel();
    std::thread::spawn(move || {
        let _ = unsafe { CoInitializeEx(None, COINIT_MULTITHREADED) };
        let exe = std::env::current_exe().unwrap_or_default();
        let icon = HSTRING::from(format!("{},-1", exe.display())); // the icon build.rs embeds as id 1
        while told.recv().is_ok() {
            // The session shows up a moment after the player says it is playing.
            for _ in 0..8 {
                if rename(&icon).unwrap_or(false) {
                    break;
                }
                std::thread::sleep(Duration::from_millis(600));
            }
            while told.try_recv().is_ok() {}
        }
    });
    tell
}
