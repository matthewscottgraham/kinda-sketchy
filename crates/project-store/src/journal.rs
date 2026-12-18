//! The list of moves that makes up a save. Once it is on the disk, the save will complete.
use crate::{SAVE_DIR, fingerprint, is_project_file};

pub const JOURNAL: &str = ".save/journal";
pub const NEW_JOURNAL: &str = ".save/journal.new";

/// One file to replace, or to delete when there is no new version.
#[derive(Clone, Debug, PartialEq)]
pub struct Entry {
    pub old: Option<u64>,
    pub new: Option<u64>,
    pub temp: String,
    pub target: String,
}

pub fn temp_path(index: usize) -> String {
    format!("{SAVE_DIR}/{index}")
}

pub fn encode(entries: &[Entry]) -> Vec<u8> {
    let print = |v: Option<u64>| v.map_or("-".into(), |v| format!("{v:016x}"));
    let mut text = String::from("save 1\n");
    for e in entries {
        text += &format!("{}\t{}\t{}\t{}\n", print(e.old), print(e.new), e.temp, e.target);
    }
    text += &format!("end {:016x}\n", fingerprint(text.as_bytes()));
    text.into_bytes()
}

/// Nothing when the journal is damaged, or names a file outside the project.
pub fn decode(data: &[u8]) -> Option<Vec<Entry>> {
    let text = std::str::from_utf8(data).ok()?;
    let (body, end) = text.split_at(text.rfind("end ")?);
    if end != format!("end {:016x}\n", fingerprint(body.as_bytes())) {
        return None;
    }
    let print = |v: &str| if v == "-" { Some(None) } else { u64::from_str_radix(v, 16).ok().map(Some) };
    let mut lines = body.lines();
    if lines.next()? != "save 1" {
        return None;
    }
    lines
        .map(|line| {
            let [old, new, temp, target] = line.split('\t').collect::<Vec<_>>().try_into().ok()?;
            let index: usize = temp.strip_prefix(".save/")?.parse().ok()?;
            let entry = Entry { old: print(old)?, new: print(new)?, temp: temp_path(index), target: target.into() };
            is_project_file(target).then_some(entry)
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(target: &str) -> Entry {
        Entry { old: None, new: Some(7), temp: temp_path(0), target: target.into() }
    }

    #[test]
    fn reads_back_and_notices_damage() {
        let entries = vec![entry("project.json"), Entry { new: None, old: Some(1), ..entry("canvases/a/canvas.json") }];
        let good = encode(&entries);
        assert_eq!(decode(&good), Some(entries));
        for i in 0..good.len() {
            assert_eq!(decode(&good[..i]), None);
            let mut bad = good.clone();
            bad[i] ^= 1;
            assert_eq!(decode(&bad), None, "byte {i}");
        }
    }

    #[test]
    fn refuses_files_outside_the_project() {
        assert_eq!(decode(&encode(&[entry("../elsewhere.json")])), None);
        assert_eq!(decode(&encode(&[Entry { temp: "/etc/hosts".into(), ..entry("project.json") }])), None);
    }
}
