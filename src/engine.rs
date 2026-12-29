//! Read-only link to Wallpaper Engine: which wallpaper is selected, its preview picture
//! and its scheme colour. Nothing here writes to Wallpaper Engine.
use serde::Serialize;
use serde_json::Value;
use std::{
    ffi::{c_void, OsStr, OsString},
    fs,
    os::windows::ffi::{OsStrExt, OsStringExt},
    path::{Path, PathBuf},
    time::Duration,
};

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Wallpaper {
    pub title: String,
    /// The author's scheme colour, when the wallpaper defines one.
    pub scheme: Option<String>,
    /// Changes with the picture, so the UI can bust its image cache.
    pub version: u64,
    #[serde(skip)]
    pub preview: PathBuf,
}

/// The wallpaper file of the first monitor, from Wallpaper Engine's config.json.
fn selected(config: &str) -> Option<PathBuf> {
    let c: Value = serde_json::from_str(config.trim_start_matches('\u{feff}')).ok()?;
    c.as_object()?.values().find_map(|user| {
        let monitors = user["general"]["wallpaperconfig"]["selectedwallpapers"].as_object()?;
        monitors.values().find_map(|m| {
            let file = m["file"].as_str()?;
            (!file.is_empty()).then(|| PathBuf::from(file))
        })
    })
}

/// "0.2 0.4 1" as stored in project.json.
fn scheme(value: &Value) -> Option<String> {
    let parts: Vec<f64> = value.as_str()?.split_whitespace().filter_map(|p| p.parse().ok()).collect();
    let [r, g, b] = parts[..] else { return None };
    let c = [r, g, b].map(|v| (v.clamp(0.0, 1.0) * 255.0).round() as u8);
    let spread = c.iter().max()? - c.iter().min()?;
    // Black, white and grey are what authors leave when they never picked a colour.
    (spread > 24).then(|| format!("#{:02X}{:02X}{:02X}", c[0], c[1], c[2]))
}

fn read(file: &Path) -> Option<Wallpaper> {
    let dir = file.parent()?;
    let text = fs::read_to_string(dir.join("project.json")).ok()?;
    let p: Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()?;
    // Only a plain file name: project.json comes from the Workshop.
    let name = Path::new(p["preview"].as_str()?).file_name()?.to_owned();
    let preview = dir.join(name);
    crate::vealo::image_type(&preview)?;
    Some(Wallpaper {
        title: p["title"].as_str().unwrap_or("Wallpaper Engine").to_string(),
        scheme: scheme(&p["general"]["properties"]["schemecolor"]["value"]),
        version: crate::vealo::modified(&preview)?,
        preview,
    })
}

#[link(name = "advapi32")]
extern "system" {
    fn RegGetValueW(
        key: *mut c_void, sub: *const u16, value: *const u16, flags: u32,
        kind: *mut u32, data: *mut c_void, size: *mut u32,
    ) -> i32;
}

fn user_registry(key: &str, value: &str) -> Option<PathBuf> {
    const HKEY_CURRENT_USER: usize = 0xFFFF_FFFF_8000_0001;
    const RRF_RT_REG_SZ: u32 = 2;
    let wide = |s: &str| OsStr::new(s).encode_wide().chain([0]).collect::<Vec<u16>>();
    let mut buf = [0u16; 1024];
    let mut size = std::mem::size_of_val(&buf) as u32;
    let status = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER as *mut c_void, wide(key).as_ptr(), wide(value).as_ptr(),
            RRF_RT_REG_SZ, std::ptr::null_mut(), buf.as_mut_ptr().cast(), &mut size,
        )
    };
    let len = buf.iter().position(|&c| c == 0)?;
    (status == 0 && len > 0).then(|| PathBuf::from(OsString::from_wide(&buf[..len])))
}

/// Library folders listed in Steam's libraryfolders.vdf.
fn libraries(vdf: &str) -> Vec<PathBuf> {
    vdf.lines()
        .filter_map(|l| l.trim().strip_prefix("\"path\""))
        .map(|l| PathBuf::from(l.trim().trim_matches('"').replace("\\\\", "\\")))
        .collect()
}

fn find_config() -> Option<PathBuf> {
    if let Some(dir) = std::env::var_os("VEAMUSIC_ENGINE") {
        return Some(PathBuf::from(dir).join("config.json"));
    }
    let own = user_registry(r"Software\WallpaperEngine", "installPath")
        .and_then(|exe| Some(exe.parent()?.to_path_buf()));
    let steam = user_registry(r"Software\Valve\Steam", "SteamPath");
    let vdf = steam.as_ref().and_then(|s| fs::read_to_string(s.join(r"steamapps\libraryfolders.vdf")).ok());
    let in_library = |l: PathBuf| l.join(r"steamapps\common\wallpaper_engine");
    own.into_iter()
        .chain(steam.into_iter().map(in_library))
        .chain(libraries(&vdf.unwrap_or_default()).into_iter().map(in_library))
        .map(|d| d.join("config.json"))
        .find(|c| c.is_file())
}

/// Reports the selected wallpaper now and after every change; None when there is none.
pub fn watch(on_change: impl Fn(Option<Wallpaper>) + Send + 'static) {
    std::thread::spawn(move || {
        let mut last = None;
        let mut config = None;
        for tick in 0u32.. {
            // Wallpaper Engine may be installed while we run: look again every half minute.
            if config.is_none() && tick % 20 == 0 {
                config = find_config();
            }
            if let Some(text) = config.as_ref().and_then(|c| fs::read_to_string(c).ok()) {
                // Empty or half-written: keep what we have until the next tick.
                if serde_json::from_str::<Value>(text.trim_start_matches('\u{feff}')).is_ok() {
                    let now = selected(&text).and_then(|f| read(&f));
                    if now != last {
                        last = now.clone();
                        on_change(now);
                    }
                }
            }
            std::thread::sleep(Duration::from_millis(1500));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn finds_selected_wallpaper() {
        let c = r#"{"me":{"general":{"wallpaperconfig":{"selectedwallpapers":
            {"Monitor0":{"file":"C:/w/1/scene.pkg"}}}},"version":1},"?other":1}"#;
        assert_eq!(selected(c), Some(PathBuf::from("C:/w/1/scene.pkg")));
        assert_eq!(selected("{}"), None);
        assert_eq!(selected("{"), None);
    }

    #[test]
    fn scheme_ignores_missing_colours() {
        assert_eq!(scheme(&json!("0.2 0.4 1")).as_deref(), Some("#3366FF"));
        assert_eq!(scheme(&json!("0 0 0")), None);
        assert_eq!(scheme(&json!("red")), None);
        assert_eq!(scheme(&Value::Null), None);
    }

    #[test]
    fn reads_steam_libraries() {
        let v = "\"0\"\n{\n\t\"path\"\t\t\"D:\\\\Games\\\\Steam\"\n}";
        assert_eq!(libraries(v), [PathBuf::from(r"D:\Games\Steam")]);
    }
}
