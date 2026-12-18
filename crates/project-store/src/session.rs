//! An open project: what its files held when last read or saved, and how to save over them.
use std::collections::BTreeMap;
use std::io::{Error, ErrorKind, Result};

use crate::journal::{Entry, JOURNAL, NEW_JOURNAL, encode, temp_path};
use crate::recover::{apply, clear_temps, content, make_dirs};
use crate::{
    CANVASES, Fs, Interrupted, PALETTES, PROJECT_FILE, Recovery, SAVE_DIR, Stamp, fingerprint, is_project_file, parent,
    recover,
};

/// Path to text.
pub type Files = BTreeMap<String, String>;

/// A file to write, or to delete when there is no text.
pub struct Change {
    pub path: String,
    pub text: Option<String>,
}

#[derive(Debug, PartialEq)]
pub enum Outcome {
    Saved,
    /// Something else changed these files, so nothing was written.
    Conflict(Vec<String>),
}

struct Known {
    content: u64,
    stamp: Option<Stamp>,
}

pub struct Session<F: Fs> {
    fs: F,
    known: BTreeMap<String, Known>,
}

impl<F: Fs> Session<F> {
    /// A project folder with nothing in it yet.
    pub fn empty(fs: F) -> Self {
        Session { fs, known: BTreeMap::new() }
    }

    /// Reads every project file. Run `recover` first.
    pub fn open(fs: F) -> Result<(Self, Files)> {
        let mut session = Session::empty(fs);
        let files = session.read_again()?;
        Ok((session, files))
    }

    pub fn fs(&self) -> &F {
        &self.fs
    }

    #[cfg(test)]
    pub fn fs_mut(&mut self) -> &mut F {
        &mut self.fs
    }
    #[cfg(test)]
    pub fn into_fs(self) -> F {
        self.fs
    }

    fn paths(&self) -> Result<Vec<String>> {
        let mut paths = self.fs.list(CANVASES)?;
        paths.extend(self.fs.list(PALETTES)?);
        paths.push(PROJECT_FILE.into());
        paths.retain(|p| is_project_file(p));
        Ok(paths)
    }

    /// Takes whatever is in the folder now as the new starting point.
    pub fn read_again(&mut self) -> Result<Files> {
        let mut files = Files::new();
        let mut known = BTreeMap::new();
        for path in self.paths()? {
            // Taken first, so a change while reading shows up as a change later.
            let stamp = self.fs.stamp(&path)?;
            let Some(data) = self.fs.read(&path)? else { continue };
            known.insert(path.clone(), Known { content: fingerprint(&data), stamp });
            let text = String::from_utf8(data)
                .map_err(|_| Error::new(ErrorKind::InvalidData, format!("{path} is not a text file")))?;
            files.insert(path, text);
        }
        self.known = known;
        Ok(files)
    }

    /// Files changed by something else since they were last read or saved, such as by a Git branch switch.
    pub fn outside_changes(&mut self) -> Result<Vec<String>> {
        let mut changed = vec![];
        let paths = self.paths()?;
        for path in &paths {
            let stamp = self.fs.stamp(path)?;
            match self.known.get_mut(path) {
                Some(known) if stamp.is_some() && known.stamp == stamp => {}
                Some(known) if content(&self.fs, path)? == Some(known.content) => known.stamp = stamp,
                None if stamp.is_none() => {}
                _ => changed.push(path.clone()),
            }
        }
        changed.extend(self.known.keys().filter(|p| !paths.contains(p)).cloned());
        Ok(changed)
    }

    pub fn save(&mut self, changes: &[Change]) -> Result<Outcome> {
        if let Some(bad) = changes.iter().find(|c| !is_project_file(&c.path)) {
            return Err(Error::new(ErrorKind::InvalidInput, format!("{} is not a project file", bad.path)));
        }
        // An earlier save may have failed part way, such as on a full disk.
        match recover(&mut self.fs, Interrupted::Ask)? {
            Recovery::Nothing => {}
            Recovery::Finished(entries) => self.note(&entries)?,
            Recovery::Blocked(files) => return Ok(Outcome::Conflict(files)),
            Recovery::Damaged => return Err(Error::other(format!("{JOURNAL} is damaged"))),
        }
        let outside = self.outside_changes()?;
        if !outside.is_empty() {
            return Ok(Outcome::Conflict(outside));
        }

        let entries = self.stage(changes)?;
        if entries.is_empty() {
            return Ok(Outcome::Saved);
        }
        let mut late = vec![];
        for e in &entries {
            if content(&self.fs, &e.target)? != e.old {
                late.push(e.target.clone());
            }
        }
        if !late.is_empty() {
            clear_temps(&mut self.fs)?;
            return Ok(Outcome::Conflict(late));
        }

        self.fs.write(NEW_JOURNAL, &encode(&entries))?;
        self.fs.sync(NEW_JOURNAL)?;
        // The new files' names must be on the disk before the journal that points to them.
        self.fs.sync_dir(SAVE_DIR)?;
        self.fs.rename(NEW_JOURNAL, JOURNAL)?;
        self.fs.sync_dir(SAVE_DIR)?;
        // From here the save will complete, now or on the next open.
        apply(&mut self.fs, &entries)?;
        self.note(&entries)?;
        Ok(Outcome::Saved)
    }

    /// Writes the new files where they cannot be mistaken for the project, and says where each one goes.
    fn stage(&mut self, changes: &[Change]) -> Result<Vec<Entry>> {
        let mut entries = vec![];
        for change in changes {
            let old = self.known.get(&change.path).map(|k| k.content);
            let new = change.text.as_ref().map(|t| fingerprint(t.as_bytes()));
            if old == new {
                continue;
            }
            make_dirs(&mut self.fs, SAVE_DIR)?;
            let temp = temp_path(entries.len());
            if let Some(text) = &change.text {
                self.fs.write(&temp, text.as_bytes())?;
                self.fs.sync(&temp)?;
                make_dirs(&mut self.fs, parent(&change.path))?;
            }
            entries.push(Entry { old, new, temp, target: change.path.clone() });
        }
        Ok(entries)
    }

    fn note(&mut self, entries: &[Entry]) -> Result<()> {
        for e in entries {
            match e.new {
                Some(content) => {
                    let stamp = self.fs.stamp(&e.target)?;
                    self.known.insert(e.target.clone(), Known { content, stamp });
                }
                None => drop(self.known.remove(&e.target)),
            }
        }
        Ok(())
    }
}
