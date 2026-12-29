//! rustc calls `dlltool -d <def> -D <dll> -l <lib> -m <machine> ...`.
//! This writes the same import library without needing an assembler.
use implib::{Flavor, ImportLibrary, MachineType};
use std::{
    collections::hash_map::DefaultHasher,
    env, fs,
    hash::{Hash, Hasher},
    io::Cursor,
    process::exit,
};

fn main() {
    if let Err(e) = run() {
        eprintln!("dlltool: {e}");
        exit(1);
    }
}

fn run() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = env::args().skip(1).collect();
    let value = |flag: &str| {
        args.iter()
            .position(|a| a == flag)
            .and_then(|i| args.get(i + 1))
            .ok_or_else(|| format!("missing {flag}"))
    };
    let machine = match value("-m")?.as_str() {
        "i386:x86-64" => MachineType::AMD64,
        other => return Err(format!("unsupported machine {other}").into()),
    };
    let (dll, out) = (value("-D")?, value("-l")?);
    let mut def = fs::read_to_string(value("-d")?)?;
    if !def.trim_start().to_ascii_uppercase().starts_with("LIBRARY") {
        def = format!("LIBRARY \"{}\"\n{def}", dll);
    }
    let lib = ImportLibrary::new(&def, machine, Flavor::Gnu)?;
    let mut bytes = Cursor::new(Vec::new());
    lib.write_to(&mut bytes)?;
    let mut bytes = bytes.into_inner();
    make_unique(&mut bytes, &dll.replace('.', "_"), out);
    fs::write(out, bytes)?;
    Ok(())
}

/// implib names its helper symbols and archive members after the DLL alone. Several crates
/// import the same DLL, and ld sorts import tables by member name, so equal names would
/// interleave them into a corrupt table. Swap in a same-length tag unique to this library.
fn make_unique(bytes: &mut [u8], name: &str, seed: &str) {
    let mut hasher = DefaultHasher::new();
    seed.hash(&mut hasher);
    let mut h = hasher.finish();
    let tag: Vec<u8> = (0..name.len())
        .map(|i| {
            let c = b'a' + (h % 26) as u8;
            h = (h / 26) ^ h.rotate_left(17).wrapping_mul(i as u64 + 0x9E37_79B9);
            c
        })
        .collect();
    let mut i = 0;
    while i + tag.len() <= bytes.len() {
        if &bytes[i..i + tag.len()] == name.as_bytes() {
            bytes[i..i + tag.len()].copy_from_slice(&tag);
            i += tag.len();
        } else {
            i += 1;
        }
    }
}
