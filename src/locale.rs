//! Where this PC is, for choosing the interface language. Read from Windows: no network.

#[link(name = "kernel32", kind = "raw-dylib")]
unsafe extern "system" {
    fn GetUserDefaultGeoName(name: *mut u16, length: i32) -> i32;
    fn GetUserDefaultLocaleName(name: *mut u16, length: i32) -> i32;
    fn GetUserPreferredUILanguages(flags: u32, count: *mut u32, buffer: *mut u16, length: *mut u32) -> i32;
}

/// The text before each zero of a double-zero ended list.
fn texts(buffer: &[u16]) -> impl Iterator<Item = String> + '_ {
    buffer.split(|&c| c == 0).take_while(|s| !s.is_empty()).map(String::from_utf16_lossy)
}

/// A script that tells the page the country and the languages Windows is set to.
pub fn script() -> String {
    let mut geo = [0u16; 16];
    let mut regional = [0u16; 85];
    let mut shown = [0u16; 512];
    let (mut count, mut length) = (0u32, shown.len() as u32);
    const BY_NAME: u32 = 0x8;
    // SAFETY: every buffer is passed with its own length; a failed call leaves zeros.
    unsafe {
        GetUserDefaultGeoName(geo.as_mut_ptr(), geo.len() as i32);
        GetUserDefaultLocaleName(regional.as_mut_ptr(), regional.len() as i32);
        GetUserPreferredUILanguages(BY_NAME, &mut count, shown.as_mut_ptr(), &mut length);
    }
    let languages: Vec<String> = texts(&shown).chain(texts(&regional)).collect();
    let geo = texts(&geo).next().unwrap_or_default();
    format!("window.VEA_LOCALE={};", serde_json::json!({ "geo": geo, "langs": languages }))
}

#[cfg(test)]
mod tests {
    #[test]
    fn windows_tells_where_it_is() {
        let script = super::script();
        assert!(script.starts_with("window.VEA_LOCALE={") && script.contains("\"langs\":[\""), "{script}");
    }
}
