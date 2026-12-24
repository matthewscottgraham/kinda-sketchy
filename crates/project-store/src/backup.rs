//! Copies of a project as it was at the start of a session.
use std::collections::BTreeMap;
use std::fs;
use std::io::Result;
use std::path::{Path, PathBuf};

use crate::{Files, fingerprint};

/// Holds a fingerprint of the whole project, so an unchanged one is not copied again.
const PRINT: &str = ".fingerprint";

/// Pictures to copy with a project: where each goes in the copy, and the file it comes from. A picture never changes
/// once it has a name, so its name and size are enough to tell it apart.
pub type Pictures = BTreeMap<String, PathBuf>;

/// Copies a project into `dir` under `name`, unless the newest copy is the same. Keeps the newest `keep` copies.
/// Names must sort by age. Returns the pictures that could not be copied, as one bad picture must not cost the rest.
pub fn back_up(files: &Files, pictures: &Pictures, dir: &Path, name: &str, keep: usize) -> Result<Vec<String>> {
    let mut all = String::new();
    for (path, text) in files {
        all += &format!("{path} {:016x}\n", fingerprint(text.as_bytes()));
    }
    for (path, from) in pictures {
        all += &format!("{path} {}\n", size(from).unwrap_or(0));
    }
    let print = format!("{:016x}", fingerprint(all.as_bytes()));

    fs::create_dir_all(dir)?;
    let mut copies = copies_in(dir)?;
    if copies.last().and_then(|c| fs::read_to_string(c.join(PRINT)).ok()).is_some_and(|p| p == print) {
        return Ok(vec![]);
    }
    // Built under another name, so a copy that was cut short is never taken for a whole one.
    let partial = dir.join(".partial");
    if partial.exists() {
        fs::remove_dir_all(&partial)?;
    }
    for (path, text) in files {
        let to = partial.join(path);
        fs::create_dir_all(to.parent().unwrap_or(&partial))?;
        fs::write(to, text)?;
    }
    let mut missed = vec![];
    for (path, from) in pictures {
        let to = partial.join(path);
        fs::create_dir_all(to.parent().unwrap_or(&partial))?;
        // Copies share a picture's space on the disk where they can. Each still works alone if the others are deleted.
        let shared = copies.last().map(|c| c.join(path)).filter(|p| size(p).is_some() && size(p) == size(from));
        if shared.is_some_and(|p| fs::hard_link(p, &to).is_ok()) {
            continue;
        }
        if fs::copy(from, &to).is_err() {
            let _ = fs::remove_file(&to);
            missed.push(path.clone());
        }
    }
    fs::write(partial.join(PRINT), print)?;
    let target = (1..)
        .map(|n| dir.join(if n == 1 { name.to_string() } else { format!("{name} ({n})") }))
        .find(|p| !p.exists())
        .expect("some number is free");
    fs::rename(&partial, &target)?;

    copies.push(target);
    copies.sort();
    let extra = copies.len().saturating_sub(keep);
    copies[..extra].iter().try_for_each(fs::remove_dir_all)?;
    Ok(missed)
}

fn size(path: &Path) -> Option<u64> {
    fs::metadata(path).ok().map(|m| m.len())
}

/// Oldest first. Only folders made by `back_up` count, so nothing else is ever deleted.
fn copies_in(dir: &Path) -> Result<Vec<PathBuf>> {
    let mut copies: Vec<_> = fs::read_dir(dir)?.filter_map(|e| Some(e.ok()?.path())).collect();
    copies.retain(|p| p.join(PRINT).is_file() && !p.ends_with(".partial"));
    copies.sort();
    Ok(copies)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn copies_each_version_once_and_keeps_the_newest() {
        let dir = std::env::temp_dir().join(format!("kinda-sketchy-backup-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("something else")).unwrap();
        let version = |n: usize| Files::from([("canvases/a/canvas.json".to_string(), format!("version {n}"))]);
        for n in 0..5 {
            back_up(&version(n), &Pictures::new(), &dir, &format!("day {n}"), 3).unwrap();
            back_up(&version(n), &Pictures::new(), &dir, &format!("day {n} again"), 3).unwrap();
        }
        let names: Vec<_> = copies_in(&dir).unwrap().iter().map(|p| p.file_name().unwrap().to_owned()).collect();
        assert_eq!(names, ["day 2", "day 3", "day 4"]);
        assert_eq!(fs::read_to_string(dir.join("day 3/canvases/a/canvas.json")).unwrap(), "version 3");
        assert!(dir.join("something else").exists());
        back_up(&version(9), &Pictures::new(), &dir, "day 4", 3).unwrap();
        assert!(dir.join("day 4 (2)").exists());
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn copies_pictures_and_each_copy_stands_alone() {
        let root = std::env::temp_dir().join(format!("kinda-sketchy-backup-pictures-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();
        let (dir, picture) = (root.join("backups"), root.join("a.png"));
        fs::write(&picture, "a picture").unwrap();
        let version = |n: usize| Files::from([("project.json".to_string(), format!("version {n}"))]);
        let none = Pictures::new();
        let one = Pictures::from([("references/a.png".to_string(), picture.clone())]);
        let saved = |day: &str| fs::read_to_string(dir.join(day).join("references/a.png")).ok();

        // A copy made before pictures were kept is made again with them.
        back_up(&version(0), &none, &dir, "day 0", 2).unwrap();
        assert_eq!(back_up(&version(0), &one, &dir, "day 1", 2).unwrap(), Vec::<String>::new());
        assert_eq!(saved("day 1").unwrap(), "a picture");
        back_up(&version(0), &one, &dir, "day 1 again", 2).unwrap();
        assert!(!dir.join("day 1 again").exists());

        // The oldest copies go, and the project's own picture goes, and the newest copy still has it.
        back_up(&version(1), &one, &dir, "day 2", 2).unwrap();
        back_up(&version(2), &one, &dir, "day 3", 1).unwrap();
        fs::remove_file(&picture).unwrap();
        assert!(!dir.join("day 2").exists());
        assert_eq!(saved("day 3").unwrap(), "a picture");

        // A picture that cannot be read is named, and the rest is still copied.
        assert_eq!(back_up(&version(3), &one, &dir, "day 4", 2).unwrap(), ["references/a.png"]);
        assert_eq!(fs::read_to_string(dir.join("day 4/project.json")).unwrap(), "version 3");
        assert_eq!(saved("day 4"), None);
        fs::remove_dir_all(&root).unwrap();
    }
}
