//! Read-only link to "Vealo - Clean Desktop": watches its config.json and turns
//! the active look into a small theme for the UI. Nothing here writes to Vealo.
use serde::Serialize;
use serde_json::Value;
use std::{
    fs,
    path::{Path, PathBuf},
    time::{Duration, SystemTime, UNIX_EPOCH},
};

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Theme {
    pub name: String,
    pub style: String,
    pub accent: String,
    pub bg: String,
    pub effect: String,
    pub effect_color: String,
    pub effect_speed: f64,
    /// Changes when the wallpaper does, so the UI can bust its image cache. 0 = no wallpaper.
    pub wall: u64,
    #[serde(skip)]
    pub wall_path: Option<PathBuf>,
}

fn roaming() -> Option<PathBuf> {
    std::env::var_os("APPDATA").map(PathBuf::from)
}

/// Vealo stores resolved colours as 0xAARRGGBB numbers.
fn argb(v: &Value) -> Option<String> {
    v.as_u64().map(|n| format!("#{:06X}", n & 0xFF_FFFF))
}

fn hex(v: &Value) -> Option<String> {
    let s = v.as_str()?;
    let ok = s.len() == 7 && s.starts_with('#') && s[1..].bytes().all(|b| b.is_ascii_hexdigit());
    ok.then(|| s.to_ascii_uppercase())
}

pub fn parse(json: &str) -> Option<Theme> {
    let c: Value = serde_json::from_str(json.trim_start_matches('\u{feff}')).ok()?;
    let text = |k: &str| c[k].as_str().unwrap_or_default().to_string();

    // FxAccent/FxBody are the colours actually in use, whatever theme is selected;
    // CustomAccent/CustomBg only describe the "Custom" theme.
    let accent = argb(&c["FxAccent"]).or_else(|| hex(&c["CustomAccent"]))?;
    let bg = argb(&c["FxBody"])
        .or_else(|| hex(&c["CustomBg"]))
        .unwrap_or_else(|| "#141014".into());

    let effect = text("FxEffect");
    let effect_color = match (c["FxColorMode"].as_str(), effect.as_str()) {
        (Some("custom"), "rain") => argb(&c["FxColorRain"]),
        (Some("custom"), "snow") => argb(&c["FxColorSnow"]),
        (Some("custom"), "leaves") => argb(&c["FxColorLeaves"]),
        (Some("custom"), "sparks") => argb(&c["FxColorSparks"]),
        _ => None,
    }
    .unwrap_or_else(|| accent.clone());

    let wall_path = c["WallLastFiles"][0]
        .as_str()
        .or_else(|| c["WallApplied"].as_str().and_then(|s| s.strip_prefix("art:")))
        .map(PathBuf::from);

    Some(Theme {
        name: text("Theme"),
        style: text("Style"),
        accent,
        bg,
        effect,
        effect_color,
        effect_speed: c["FxSpeed"].as_f64().unwrap_or(1.0).clamp(0.1, 3.0),
        wall: 0,
        wall_path,
    })
}

pub fn modified(p: &Path) -> Option<u64> {
    let t = fs::metadata(p).ok()?.modified().ok()?;
    Some(t.duration_since(UNIX_EPOCH).ok()?.as_millis() as u64)
}

pub fn image_type(p: &Path) -> Option<&'static str> {
    match p.extension()?.to_str()?.to_ascii_lowercase().as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "webp" => Some("image/webp"),
        "bmp" => Some("image/bmp"),
        "gif" => Some("image/gif"),
        _ => None,
    }
}

fn load(config: &Path) -> Option<Theme> {
    let mut theme = parse(&fs::read_to_string(config).ok()?)?;
    let usable = theme
        .wall_path
        .take()
        .filter(|p| image_type(p).is_some() && p.is_file())
        // Wallpaper set outside Vealo: Windows keeps the current one here (always a JPEG).
        .or_else(|| Some(roaming()?.join(r"Microsoft\Windows\Themes\TranscodedWallpaper")))
        .filter(|p| p.is_file());
    theme.wall = usable.as_deref().and_then(modified).unwrap_or(0);
    theme.wall_path = usable;
    Some(theme)
}

/// Calls `on_change` with the current theme and again after every real change.
pub fn watch(on_change: impl Fn(Theme) + Send + 'static) {
    std::thread::spawn(move || {
        let Some(config) = roaming().map(|r| r.join(r"Vealo\config.json")) else {
            return;
        };
        let mut seen: Option<SystemTime> = None;
        let mut last: Option<Theme> = None;
        loop {
            let stamp = fs::metadata(&config).and_then(|m| m.modified()).ok();
            if stamp.is_some() && stamp != seen {
                // A half-written file fails to parse: leave `seen` alone and retry next tick.
                if let Some(theme) = load(&config) {
                    seen = stamp;
                    if last.as_ref() != Some(&theme) {
                        last = Some(theme.clone());
                        on_change(theme);
                    }
                }
            }
            std::thread::sleep(Duration::from_millis(700));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = r##"{"Theme":"Wallpaper","Style":"glass","CustomBg":"#141014",
        "CustomAccent":"#324560","FxAccent":4282605716,"FxBody":4279703581,"FxEffect":"snow",
        "FxColorMode":"custom","FxColorSnow":4294111989,"FxSpeed":0.59,
        "WallApplied":"art:C:\\a\\b.jpg","WallLastFiles":["C:\\w\\fit.png"]}"##;

    #[test]
    fn uses_resolved_colours() {
        let t = parse(SAMPLE).unwrap();
        assert_eq!((t.accent.as_str(), t.bg.as_str()), ("#436094", "#17181D"));
        assert_eq!((t.style.as_str(), t.effect.as_str()), ("glass", "snow"));
        assert_eq!(t.effect_color, "#F2F2F5");
        assert_eq!(t.wall_path.unwrap(), PathBuf::from(r"C:\w\fit.png"));
    }

    #[test]
    fn falls_back_to_custom_colours() {
        let t = parse(r##"{"CustomAccent":"#2230b4","CustomBg":"nonsense"}"##).unwrap();
        assert_eq!((t.accent.as_str(), t.bg.as_str()), ("#2230B4", "#141014"));
        assert!(t.wall_path.is_none());
    }

    #[test]
    fn rejects_half_written_file() {
        assert!(parse(&SAMPLE[..SAMPLE.len() / 2]).is_none());
        assert!(parse("").is_none());
    }

    #[test]
    fn only_images_are_served() {
        assert!(image_type(Path::new("a.PNG")).is_some());
        assert!(image_type(Path::new("a.json")).is_none());
    }
}
