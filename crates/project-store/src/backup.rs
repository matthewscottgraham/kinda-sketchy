//! Copies of a project as it was at the start of a session.
use std::fs;
use std::io::Result;
use std::path::{Path, PathBuf};

use crate::{Files, fingerprint};

/// Holds a fingerprint of the whole project, so an unchanged one is not copied again.
const PRINT: &str = ".fingerprint";

/// Copies a project into `dir` under `name`, unless the newest copy is the same. Keeps the newest `keep` copies.
/// Names must sort by age.
pub fn back_up(files: &Files, dir: &Path, name: &str, keep: usize) -> Result<()> {
    let mut all = String::new();
    for (path, text) in files {
        all += &format!("{path} {:016x}\n", fingerprint(text.as_bytes()));
    }
    let print = format!("{:016x}", fingerprint(all.as_bytes()));

    fs::create_dir_all(dir)?;
    let mut copies = copies_in(dir)?;
    if copies.last().and_then(|c| fs::read_to_string(c.join(PRINT)).ok()).is_some_and(|p| p == print) {
        return Ok(());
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
    fs::write(partial.join(PRINT), print)?;
    let target = (1..)
        .map(|n| dir.join(if n == 1 { name.to_string() } else { format!("{name} ({n})") }))
        .find(|p| !p.exists())
        .expect("some number is free");
    fs::rename(&partial, &target)?;

    copies.push(target);
    copies.sort();
    let extra = copies.len().saturating_sub(keep);
    copies[..extra].iter().try_for_each(fs::remove_dir_all)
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
            back_up(&version(n), &dir, &format!("day {n}"), 3).unwrap();
            back_up(&version(n), &dir, &format!("day {n} again"), 3).unwrap();
        }
        let names: Vec<_> = copies_in(&dir).unwrap().iter().map(|p| p.file_name().unwrap().to_owned()).collect();
        assert_eq!(names, ["day 2", "day 3", "day 4"]);
        assert_eq!(fs::read_to_string(dir.join("day 3/canvases/a/canvas.json")).unwrap(), "version 3");
        assert!(dir.join("something else").exists());
        back_up(&version(9), &dir, "day 4", 3).unwrap();
        assert!(dir.join("day 4 (2)").exists());
        fs::remove_dir_all(&dir).unwrap();
    }
}
