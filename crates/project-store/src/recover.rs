//! Finishes or clears away a save that was interrupted.
use std::io::{Error, Result};

use crate::journal::{Entry, JOURNAL, decode};
use crate::{CANVASES, Fs, SAVE_DIR, fingerprint, parent};

/// What to do when an interrupted save cannot simply be finished, because the files have changed since.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Interrupted {
    Ask,
    Finish,
    Discard,
}

#[derive(Debug, PartialEq)]
pub enum Recovery {
    Nothing,
    Finished(Vec<Entry>),
    /// These files are neither what they were before the save nor what it was writing. Nothing was touched.
    Blocked(Vec<String>),
    /// The journal cannot be read. Nothing was touched.
    Damaged,
}

pub fn content(fs: &dyn Fs, path: &str) -> Result<Option<u64>> {
    Ok(fs.read(path)?.map(|d| fingerprint(&d)))
}

pub fn make_dirs(fs: &mut dyn Fs, path: &str) -> Result<()> {
    if path.is_empty() || fs.has_dir(path) {
        return Ok(());
    }
    make_dirs(fs, parent(path))?;
    fs.make_dir(path)?;
    fs.sync_dir(parent(path))
}

/// Moves a save's files into place. Safe to repeat from the start if it is interrupted.
pub fn apply(fs: &mut dyn Fs, entries: &[Entry]) -> Result<()> {
    for e in entries {
        match e.new {
            Some(new) if content(fs, &e.target)? != Some(new) => {
                // The journal promises this copy is whole. Check anyway rather than damage the target.
                if content(fs, &e.temp)? != Some(new) {
                    return Err(Error::other(format!("the saved copy of {} is missing", e.target)));
                }
                make_dirs(fs, parent(&e.target))?;
                fs.rename(&e.temp, &e.target)?;
            }
            None if fs.read(&e.target)?.is_some() => fs.remove(&e.target)?,
            _ => {}
        }
    }
    let mut dirs: Vec<&str> = entries.iter().map(|e| parent(&e.target)).collect();
    dirs.sort_unstable();
    dirs.dedup();
    for dir in &dirs {
        if fs.has_dir(dir) {
            fs.sync_dir(dir)?;
        }
    }
    // If this is lost, the next open repeats the same steps harmlessly.
    fs.remove(JOURNAL)?;
    // Tidying only. A folder that stays behind does no harm.
    for e in entries.iter().filter(|e| e.new.is_none()) {
        let mut dir = parent(&e.target);
        while !dir.is_empty() && dir != CANVASES && fs.remove_empty_dir(dir).is_ok() {
            dir = parent(dir);
        }
    }
    Ok(())
}

/// Run when a project opens, and before each save.
pub fn recover(fs: &mut dyn Fs, how: Interrupted) -> Result<Recovery> {
    let mut result = Recovery::Nothing;
    if let Some(data) = fs.read(JOURNAL)? {
        let Some(entries) = decode(&data) else { return Ok(Recovery::Damaged) };
        if how == Interrupted::Discard {
            fs.remove(JOURNAL)?;
        } else {
            let mut blocked = vec![];
            for e in &entries {
                let now = content(fs, &e.target)?;
                if now != e.old && now != e.new {
                    blocked.push(e.target.clone());
                }
            }
            if !blocked.is_empty() && how == Interrupted::Ask {
                return Ok(Recovery::Blocked(blocked));
            }
            apply(fs, &entries)?;
            result = Recovery::Finished(entries);
        }
    }
    clear_temps(fs)?;
    Ok(result)
}

pub fn clear_temps(fs: &mut dyn Fs) -> Result<()> {
    let left = fs.list(SAVE_DIR)?;
    if !left.is_empty() {
        // The journal must be gone for good before the copies it points to are.
        fs.sync_dir(SAVE_DIR)?;
    }
    left.iter().try_for_each(|path| fs.remove(path))
}
