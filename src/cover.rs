//! Saves the playing track's cover into the Downloads folder.
use std::{fs, io::Write, path::PathBuf};

/// The picture arrives from the page as base64 of a JPEG; nothing else is written.
pub fn save(name: &str, data: &str) -> Option<PathBuf> {
    let bytes = decode(data).filter(|b| b.starts_with(&[0xFF, 0xD8, 0xFF]))?;
    let dir = PathBuf::from(std::env::var_os("USERPROFILE")?).join("Downloads");
    fs::create_dir_all(&dir).ok()?;
    let name = file_name(name);
    // An existing file is never written over.
    for n in 1..1000 {
        let path = dir.join(if n == 1 { format!("{name}.jpg") } else { format!("{name} ({n}).jpg") });
        match fs::OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => return file.write_all(&bytes).ok().map(|_| path),
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(_) => return None,
        }
    }
    None
}

/// A track title as a file name Windows accepts, and never a path.
fn file_name(title: &str) -> String {
    let clean: String = title
        .chars()
        .map(|c| if c.is_control() || r#"<>:"/\|?*"#.contains(c) { ' ' } else { c })
        .collect();
    let clean: String = clean.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(120).collect();
    let clean = clean.trim_matches(['.', ' ']);
    let reserved = ["CON", "PRN", "AUX", "NUL"].iter().any(|r| clean.eq_ignore_ascii_case(r))
        || (clean.len() == 4 && clean.is_char_boundary(3) && ["COM", "LPT"].iter().any(|r| clean[..3].eq_ignore_ascii_case(r)));
    if clean.is_empty() || reserved { "VeaMusic cover".into() } else { clean.into() }
}

fn decode(text: &str) -> Option<Vec<u8>> {
    let (mut out, mut bits, mut have) = (Vec::with_capacity(text.len() / 4 * 3), 0u32, 0);
    for c in text.bytes().take_while(|&c| c != b'=') {
        let value = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return None,
        };
        bits = (bits << 6) | u32::from(value);
        have += 6;
        if have >= 8 {
            have -= 8;
            out.push((bits >> have) as u8);
        }
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_base64() {
        assert_eq!(decode("/9j/4A==").unwrap(), [0xFF, 0xD8, 0xFF, 0xE0]);
        assert!(decode("no spaces!").is_none());
    }

    #[test]
    fn title_cannot_leave_the_folder() {
        assert_eq!(file_name(r"..\..\evil/name?"), "evil name");
        assert_eq!(file_name("nul"), "VeaMusic cover");
        assert_eq!(file_name("  "), "VeaMusic cover");
        assert_eq!(file_name("Кино - Группа крови"), "Кино - Группа крови");
    }
}
