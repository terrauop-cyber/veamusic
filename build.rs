//! Puts assets/icon.ico into the exe. The usual route needs windres, which the bundled GNU
//! toolchain lacks, so this writes the resource section as a small COFF object itself.
use std::{env, fs, path::Path};

fn main() {
    println!("cargo:rerun-if-changed=assets/icon.ico");
    println!("cargo:rerun-if-changed=build.rs");
    let ico = fs::read("assets/icon.ico").expect("assets/icon.ico");
    let out = Path::new(&env::var("OUT_DIR").unwrap()).join("icon.o");
    fs::write(&out, object(&resources(&ico))).unwrap();
    println!("cargo:rustc-link-arg-bins={}", out.display());
}

type Resource = (u32, u32, Vec<u8>); // type, id, data

fn resources(ico: &[u8]) -> Vec<Resource> {
    const ICON: u32 = 3;
    const GROUP_ICON: u32 = 14;
    let u32_at = |i: usize| u32::from_le_bytes(ico[i..i + 4].try_into().unwrap()) as usize;
    let count = u16::from_le_bytes([ico[4], ico[5]]) as usize;
    let mut group = ico[..6].to_vec();
    let mut all = Vec::new();
    for n in 0..count {
        let entry = 6 + 16 * n;
        let (size, at) = (u32_at(entry + 8), u32_at(entry + 12));
        group.extend(&ico[entry..entry + 12]);
        group.extend((n as u16 + 1).to_le_bytes());
        all.push((ICON, n as u32 + 1, ico[at..at + size].to_vec()));
    }
    all.push((GROUP_ICON, 1, group));
    all
}

/// Type -> id -> language directories, then data entries, then the data.
fn object(res: &[Resource]) -> Vec<u8> {
    let mut types: Vec<u32> = res.iter().map(|r| r.0).collect();
    types.dedup();
    let dir = |entries: usize| 16 + 8 * entries;
    let ids_at = dir(types.len());
    let langs_at = ids_at + types.iter().map(|t| dir(res.iter().filter(|r| r.0 == *t).count())).sum::<usize>();
    let entries_at = langs_at + res.len() * dir(1);
    let data_at = entries_at + res.len() * 16;

    let mut s: Vec<u8> = Vec::new();
    let table = |s: &mut Vec<u8>, entries: &[(u32, u32)]| {
        s.extend([0u8; 12]);
        s.extend(0u16.to_le_bytes());
        s.extend((entries.len() as u16).to_le_bytes());
        for (id, offset) in entries {
            s.extend(id.to_le_bytes());
            s.extend(offset.to_le_bytes());
        }
    };
    const SUBDIR: u32 = 0x8000_0000;
    let mut at = ids_at;
    let mut list = Vec::new();
    for t in &types {
        list.push((*t, at as u32 | SUBDIR));
        at += dir(res.iter().filter(|r| r.0 == *t).count());
    }
    table(&mut s, &list);
    for t in &types {
        let ids: Vec<_> = res.iter().enumerate().filter(|(_, r)| r.0 == *t)
            .map(|(n, r)| (r.1, (langs_at + n * dir(1)) as u32 | SUBDIR)).collect();
        table(&mut s, &ids);
    }
    for n in 0..res.len() {
        table(&mut s, &[(1033, (entries_at + n * 16) as u32)]);
    }
    let mut relocations = Vec::new();
    let mut offset = data_at;
    for (_, _, data) in res {
        relocations.push(s.len() as u32); // the linker turns this offset into an address
        s.extend((offset as u32).to_le_bytes());
        s.extend((data.len() as u32).to_le_bytes());
        s.extend([0u8; 8]);
        offset += data.len().next_multiple_of(8);
    }
    for (_, _, data) in res {
        s.extend(data);
        s.resize(s.len().next_multiple_of(8), 0);
    }

    let raw_at = 20 + 40;
    let relocations_at = raw_at + s.len();
    let symbols_at = relocations_at + 10 * relocations.len();
    let mut o = Vec::new();
    o.extend(0x8664u16.to_le_bytes());
    o.extend(1u16.to_le_bytes());
    for v in [0u32, symbols_at as u32, 1, 0] {
        o.extend(v.to_le_bytes());
    }
    o.extend(b".rsrc\0\0\0");
    for v in [0u32, 0, s.len() as u32, raw_at as u32, relocations_at as u32, 0] {
        o.extend(v.to_le_bytes());
    }
    o.extend((relocations.len() as u16).to_le_bytes());
    o.extend(0u16.to_le_bytes());
    o.extend(0x4000_0040u32.to_le_bytes());
    o.extend(&s);
    for r in relocations {
        o.extend(r.to_le_bytes());
        o.extend(0u32.to_le_bytes());
        o.extend(3u16.to_le_bytes()); // IMAGE_REL_AMD64_ADDR32NB
    }
    o.extend(b".rsrc\0\0\0");
    o.extend(0u32.to_le_bytes());
    o.extend(1i16.to_le_bytes());
    o.extend(0u16.to_le_bytes());
    o.extend([3u8, 0]);
    o.extend(4u32.to_le_bytes());
    o
}
