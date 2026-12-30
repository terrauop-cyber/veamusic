//! Finds the songs of an installed osu!, read-only. osu!(lazer) keeps every file under the hash
//! of its contents, and what is what stands in a Realm database; the older osu! has a folder
//! per beatmap with .osu text files.
use serde::Serialize;
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
};

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Song {
    /// What the page asks for; paths never leave this side.
    pub id: String,
    pub title: String,
    pub artist: String,
    /// The same in Latin letters, for searching.
    pub latin: String,
    pub seconds: u32,
    pub picture: bool,
    #[serde(skip)]
    pub audio: PathBuf,
    #[serde(skip)]
    pub art: Option<PathBuf>,
}

/// The folder osu! is in: the chosen one, or the usual places.
pub fn songs(chosen: Option<&Path>) -> Vec<Song> {
    let env = |name: &str| std::env::var_os(name).map(PathBuf::from);
    let mut places: Vec<PathBuf> = chosen.map(Path::to_path_buf).into_iter().collect();
    if places.is_empty() {
        places.extend(env("APPDATA").map(|p| p.join("osu")));
        places.extend(env("LOCALAPPDATA").map(|p| p.join("osu!")));
    }
    let mut all = Vec::new();
    for place in places {
        // lazer can be told to keep its data elsewhere.
        let moved = fs::read_to_string(place.join("storage.ini")).ok().and_then(|t| {
            t.lines().find_map(|l| Some(l.split_once('=')?).filter(|(k, _)| k.trim() == "FullPath").map(|(_, v)| PathBuf::from(v.trim())))
        });
        let place = moved.filter(|p| p.is_dir()).unwrap_or(place);
        if place.join("client.realm").is_file() {
            all.extend(fs::read(place.join("client.realm")).ok().and_then(|b| lazer(&b, &place.join("files"))).unwrap_or_default());
        }
        let folder = if place.join("Songs").is_dir() { place.join("Songs") } else { place };
        all.extend(stable(&folder));
    }
    // Every difficulty of a map names the same file.
    let mut seen = HashSet::new();
    all.retain(|s| seen.insert(s.audio.clone()));
    all.sort_by_cached_key(|s| (s.artist.to_lowercase(), s.title.to_lowercase()));
    all
}

/* ---------- osu!(lazer): the few parts of the Realm file format that are needed ---------- */

/// Realm stores everything as arrays: an 8-byte header, then numbers of one width.
#[derive(Clone, Copy)]
struct Array<'a> {
    file: &'a [u8],
    at: usize,
    len: usize,
    width: usize, // bits, but bytes in arrays of short strings
    inner: bool,
    refs: bool,
    context: bool,
}

impl<'a> Array<'a> {
    fn open(file: &'a [u8], at: u64) -> Option<Self> {
        let at = usize::try_from(at).ok().filter(|a| a % 8 == 0 && *a >= 24)?;
        let h = file.get(at..at.checked_add(8)?)?;
        let len = (h[5] as usize) << 16 | (h[6] as usize) << 8 | h[7] as usize;
        Some(Self {
            file, at, len,
            width: (1usize << (h[4] & 7)) >> 1,
            inner: h[4] & 0x80 != 0, refs: h[4] & 0x40 != 0, context: h[4] & 0x20 != 0,
        })
    }
    fn bytes(&self, from: usize, count: usize) -> Option<&'a [u8]> {
        let start = self.at.checked_add(8)?.checked_add(from)?;
        self.file.get(start..start.checked_add(count)?)
    }
    fn get(&self, i: usize) -> Option<u64> {
        if i >= self.len {
            return None;
        }
        Some(match self.width {
            0 => 0,
            w @ (1 | 2 | 4) => {
                let byte = self.bytes(i * w / 8, 1)?[0];
                (byte >> (i * w % 8) & ((1u8 << w) - 1)) as u64
            }
            w => self.bytes(i * w / 8, w / 8)?.iter().rev().fold(0, |v, b| v << 8 | *b as u64),
        })
    }
    fn child(&self, i: usize) -> Option<Self> {
        Self::open(self.file, self.get(i)?)
    }
    fn short_text(&self, i: usize) -> Option<String> {
        if i >= self.len || self.width == 0 {
            return None;
        }
        let cell = self.bytes(i * self.width, self.width)?;
        let unused = *cell.last()? as usize;
        let text = cell.get(..(self.width - 1).checked_sub(unused)?)?;
        Some(String::from_utf8_lossy(text).into_owned())
    }
    /// A string column comes in three layouts, by the length of its longest text.
    fn text(&self, i: usize) -> Option<String> {
        let clean = |b: &[u8]| String::from_utf8_lossy(b.strip_suffix(&[0]).unwrap_or(b)).into_owned();
        if !self.refs {
            self.short_text(i)
        } else if !self.context {
            let (ends, blob) = (self.child(0)?, self.child(1)?);
            let from = if i == 0 { 0 } else { ends.get(i - 1)? as usize };
            let to = ends.get(i)? as usize;
            Some(clean(blob.bytes(from, to.checked_sub(from)?)?))
        } else {
            let blob = self.child(i)?;
            Some(clean(blob.bytes(0, blob.len)?))
        }
    }
}

struct Table<'a> {
    columns: HashMap<String, usize>, // name -> place in a cluster
    clusters: Vec<(u64, Array<'a>)>, // first key, rows
}

impl<'a> Table<'a> {
    fn open(table: Array<'a>) -> Option<Self> {
        let spec = table.child(0)?;
        let (names, keys) = (spec.child(1)?, spec.child(5)?);
        let columns = (0..names.len).filter_map(|i| Some((names.short_text(i)?, (keys.get(i)? & 0xFFFF) as usize + 1))).collect();
        let mut clusters = Vec::new();
        Self::walk(table.child(2)?, 0, &mut clusters, 0)?;
        Some(Self { columns, clusters })
    }
    fn walk(node: Array<'a>, first: u64, out: &mut Vec<(u64, Array<'a>)>, depth: u8) -> Option<()> {
        if !node.inner {
            out.push((first, node));
            return Some(());
        }
        if depth > 8 {
            return None;
        }
        // An inner node: first keys, depth, size, children. An odd number is not a place in the
        // file but a value: evenly spaced children.
        let keys = node.get(0)?;
        for i in 3..node.len {
            let n = i as u64 - 3;
            let start = if keys & 1 == 1 || keys == 0 { n << (8 * (node.get(1)? >> 1)) } else { Array::open(node.file, keys)?.get(n as usize)? };
            Self::walk(node.child(i)?, first + start, out, depth + 1)?;
        }
        Some(())
    }
    /// Calls `each` with every row's key, its cluster and its place there.
    fn rows(&self, mut each: impl FnMut(u64, &Array<'a>, usize)) {
        for (first, cluster) in &self.clusters {
            let Some(keys) = cluster.get(0) else { continue };
            // Either just the number of rows, or a list of keys when some were deleted.
            let list = if keys & 1 == 1 { None } else { Array::open(cluster.file, keys) };
            let count = list.map_or((keys >> 1) as usize, |l| l.len).min(1 << 16);
            for i in 0..count {
                let key = list.map_or(Some(i as u64), |l| l.get(i));
                if let Some(key) = key {
                    each(first + key, cluster, i);
                }
            }
        }
    }
    fn column(&self, name: &str) -> Option<usize> {
        self.columns.get(name).copied()
    }
}

/// The numbers in a list, whose longer form is a tree.
fn list(node: Array, out: &mut Vec<u64>, depth: u8) {
    if node.inner && depth < 6 {
        (1..node.len.saturating_sub(1)).filter_map(|i| node.child(i)).for_each(|c| list(c, out, depth + 1));
    } else if !node.inner {
        out.extend((0..node.len).filter_map(|i| node.get(i)));
    }
}

fn lazer(file: &[u8], files: &Path) -> Option<Vec<Song>> {
    if file.get(..24)?[16..20] != *b"T-DB" {
        return None;
    }
    // Two versions of the database lie side by side; a bit says which one is current.
    let which = 8 * (file[23] & 1) as usize;
    let top = Array::open(file, u64::from_le_bytes(file.get(which..which + 8)?.try_into().ok()?))?;
    let (names, tables) = (top.child(0)?, top.child(1)?);
    let table = |name: &str| (0..names.len).find(|i| names.short_text(*i).as_deref() == Some(name)).and_then(|i| Table::open(tables.child(i)?));

    let mut hashes = HashMap::new();
    let t = table("class_File")?;
    let hash = t.column("Hash")?;
    t.rows(|key, c, i| { c.child(hash).and_then(|a| a.text(i)).map(|h| hashes.insert(key, h)); });

    // A link is stored one higher, so that 0 can mean none.
    let link = |c: &Array, column: usize, i: usize| c.child(column)?.get(i)?.checked_sub(1);
    let mut usages = HashMap::new();
    let t = table("class_RealmNamedFileUsage")?;
    let (target, name) = (t.column("File")?, t.column("Filename")?);
    t.rows(|key, c, i| {
        if let (Some(h), Some(n)) = (link(c, target, i).and_then(|k| hashes.get(&k)), c.child(name).and_then(|a| a.text(i))) {
            usages.insert(key, (n.to_lowercase(), h.clone()));
        }
    });

    let mut sets: HashMap<u64, HashMap<String, String>> = HashMap::new();
    let t = table("class_BeatmapSet")?;
    let (members, deleted) = (t.column("Files")?, t.column("DeletePending")?);
    t.rows(|key, c, i| {
        if c.child(deleted).and_then(|a| a.get(i)) == Some(1) {
            return;
        }
        let mut keys = Vec::new();
        if let Some(l) = c.child(members).and_then(|a| a.child(i)) {
            list(l, &mut keys, 0);
        }
        sets.insert(key, keys.iter().filter_map(|k| usages.get(k).cloned()).collect());
    });

    let mut about = HashMap::new();
    let t = table("class_BeatmapMetadata")?;
    let columns = ["Title", "TitleUnicode", "Artist", "ArtistUnicode", "AudioFile", "BackgroundFile"].map(|n| t.column(n));
    t.rows(|key, c, i| { about.insert(key, columns.map(|n| n.and_then(|n| c.child(n)?.text(i)).unwrap_or_default())); });

    let mut songs = Vec::new();
    let t = table("class_Beatmap")?;
    let (meta, set, length) = (t.column("Metadata")?, t.column("BeatmapSet")?, t.column("Length")?);
    t.rows(|_, c, i| {
        let made = (|| {
            let [title, title2, artist, artist2, audio, art] = about.get(&link(c, meta, i)?)?;
            let files_of = sets.get(&link(c, set, i)?)?;
            let path = |name: &str| {
                let h = files_of.get(&name.to_lowercase())?;
                let ok = h.len() == 64 && h.bytes().all(|b| b.is_ascii_hexdigit());
                ok.then(|| files.join(&h[..1]).join(&h[..2]).join(h)).filter(|p| p.is_file())
            };
            let ms = c.child(length).and_then(|a| a.bytes(i * 8, 8)).map_or(0.0, |b| f64::from_le_bytes(b.try_into().unwrap()));
            song([title, title2, artist, artist2], path(audio)?, path(art), (ms / 1000.0).clamp(0.0, 1e6) as u32)
        })();
        songs.extend(made);
    });
    Some(songs)
}

fn song([title, title2, artist, artist2]: [&str; 4], audio: PathBuf, art: Option<PathBuf>, seconds: u32) -> Option<Song> {
    use std::hash::{DefaultHasher, Hash, Hasher};
    let mut h = DefaultHasher::new();
    audio.hash(&mut h);
    let or = |a: &str, b: &str| if a.trim().is_empty() { b.trim().to_string() } else { a.trim().to_string() };
    let title_shown = or(title2, title);
    (!title_shown.is_empty()).then(|| Song {
        id: format!("{:016x}", h.finish()),
        title: title_shown, artist: or(artist2, artist), latin: format!("{artist} {title}").to_lowercase(),
        seconds, picture: art.is_some(), audio, art,
    })
}

/* ---------- the older osu! ---------- */

fn stable(folder: &Path) -> Vec<Song> {
    let entries = |p: &Path| fs::read_dir(p).into_iter().flatten().flatten().map(|e| e.path()).collect::<Vec<_>>();
    let mut songs = Vec::new();
    for map in entries(folder).into_iter().filter(|p| p.is_dir()) {
        // Difficulties of one map nearly always share the song; reading one of them is enough.
        let text = entries(&map).into_iter().find(|p| p.extension().is_some_and(|e| e.eq_ignore_ascii_case("osu"))).and_then(|p| fs::read(p).ok());
        songs.extend(text.and_then(|t| beatmap(&String::from_utf8_lossy(&t), &map)));
    }
    songs
}

fn beatmap(text: &str, folder: &Path) -> Option<Song> {
    let value = |key: &str| text.lines().find_map(|l| l.strip_prefix(key)?.trim_start().strip_prefix(':')).unwrap_or_default().trim();
    // Only names inside the map's own folder count.
    let inside = |name: &str| {
        let ok = !name.is_empty() && Path::new(name).components().all(|c| matches!(c, std::path::Component::Normal(_)));
        ok.then(|| folder.join(name)).filter(|p| p.is_file())
    };
    let art = text.lines().skip_while(|l| l.trim() != "[Events]").skip(1).take_while(|l| !l.starts_with('['))
        .find_map(|l| l.strip_prefix("0,0,\"")?.split('"').next()).and_then(inside);
    let last = text.lines().skip_while(|l| l.trim() != "[HitObjects]").filter_map(|l| l.split(',').nth(2)?.parse::<f64>().ok()).last();
    let names = [value("Title"), value("TitleUnicode"), value("Artist"), value("ArtistUnicode")];
    song(names, inside(value("AudioFilename"))?, art, (last.unwrap_or(0.0) / 1000.0) as u32)
}

/// The folder the user picked, kept in a file of its own so that the page never names paths.
fn chosen_file() -> PathBuf {
    crate::loader::data_dir().join("osu-folder")
}
pub fn chosen() -> Option<PathBuf> {
    fs::read_to_string(chosen_file()).ok().map(PathBuf::from)
}
pub fn set_chosen(folder: Option<&Path>) {
    let _ = match folder {
        Some(f) => fs::write(chosen_file(), f.to_string_lossy().as_bytes()),
        None => fs::remove_file(chosen_file()),
    };
}

/// Windows' own folder window. Blocks, so it gets a thread to itself.
pub fn choose(owner: isize) -> Option<PathBuf> {
    use windows::Win32::{
        Foundation::HWND,
        System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED},
        UI::Shell::{FileOpenDialog, IFileOpenDialog, FOS_FORCEFILESYSTEM, FOS_PICKFOLDERS, SIGDN_FILESYSPATH},
    };
    // SAFETY: plain COM calls on this thread; the returned text is freed once, after copying.
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let dialog: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER).ok()?;
        dialog.SetOptions(dialog.GetOptions().ok()? | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM).ok()?;
        dialog.Show(Some(HWND(owner as *mut _))).ok()?;
        let name = dialog.GetResult().ok()?.GetDisplayName(SIGDN_FILESYSPATH).ok()?;
        let folder = name.to_string().ok().map(PathBuf::from);
        CoTaskMemFree(Some(name.0 as *const _));
        folder
    }
}

/// What kind of file this is, by its first bytes: lazer's have no extension.
pub fn kind(b: &[u8]) -> Option<&'static str> {
    Some(match b {
        [b'I', b'D', b'3', ..] | [0xFF, 0xE0..=0xFF, ..] => "audio/mpeg",
        [b'O', b'g', b'g', b'S', ..] => "audio/ogg",
        [b'f', b'L', b'a', b'C', ..] => "audio/flac",
        [b'R', b'I', b'F', b'F', _, _, _, _, b'W', b'A', b'V', b'E', ..] => "audio/wav",
        [_, _, _, _, b'f', b't', b'y', b'p', ..] => "audio/mp4",
        [0xFF, 0xD8, 0xFF, ..] => "image/jpeg",
        [0x89, b'P', b'N', b'G', ..] => "image/png",
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_an_old_beatmap_and_stays_in_its_folder() {
        let dir = std::env::temp_dir().join(format!("veamusic-osu-{}", std::process::id()));
        let map = dir.join("Songs").join("1 A - B");
        fs::create_dir_all(&map).unwrap();
        fs::write(dir.join("secret.mp3"), "x").unwrap();
        fs::write(map.join("audio.mp3"), "x").unwrap();
        fs::write(map.join("bg.jpg"), "x").unwrap();
        let text = "osu file format v14\r\n\r\n[General]\r\nAudioFilename: audio.mp3\r\n[Metadata]\r\nTitle:Song\r\nTitleUnicode:歌\r\nArtist:Singer\r\nArtistUnicode:\r\n[Events]\r\n//Background\r\n0,0,\"bg.jpg\",0,0\r\n[HitObjects]\r\n1,2,900,1,0\r\n1,2,65500,1,0\r\n";
        fs::write(map.join("x.osu"), text).unwrap();
        let found = songs(Some(&dir));
        let s = &found[0];
        assert_eq!((found.len(), s.title.as_str(), s.artist.as_str(), s.latin.as_str(), s.seconds, s.picture), (1, "歌", "Singer", "singer song", 65, true));
        assert!(beatmap(&text.replace("audio.mp3", r"..\..\secret.mp3"), &map).is_none());
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn broken_database_is_harmless() {
        assert!(lazer(b"", Path::new("x")).is_none());
        let mut b = vec![0xFFu8; 400];
        b[16..20].copy_from_slice(b"T-DB");
        for n in 0..=255u8 {
            b[..8].copy_from_slice(&(24u64 + n as u64).to_le_bytes());
            b[23] = n;
            let _ = lazer(&b, Path::new("x"));
        }
    }

    #[test]
    fn tells_sound_from_pictures() {
        assert_eq!(kind(&[0xFF, 0xD8, 0xFF, 0]), Some("image/jpeg"));
        assert_eq!(kind(&[0xFF, 0xFB, 0x90, 0]), Some("audio/mpeg"));
        assert_eq!(kind(b"osu file format"), None);
    }

    /// Run by hand on a PC with osu!: `cargo test --release -- --ignored --nocapture`.
    #[test]
    #[ignore]
    fn this_pc() {
        let t = std::time::Instant::now();
        let all = songs(None);
        println!("{} songs in {} ms, {} with a picture", all.len(), t.elapsed().as_millis(), all.iter().filter(|s| s.picture).count());
        let bad = all.iter().filter(|s| !fs::read(&s.audio).ok().and_then(|b| kind(&b)).is_some_and(|k| k.starts_with("audio"))).count();
        println!("not sound: {bad}");
        all.iter().step_by((all.len() / 12).max(1)).for_each(|s| println!("{} - {} [{}:{:02}]", s.artist, s.title, s.seconds / 60, s.seconds % 60));
    }
}
