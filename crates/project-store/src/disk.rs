//! The real disk.
use std::fs::{self, File, OpenOptions};
use std::io::{ErrorKind, Result, Write};
use std::path::{Path, PathBuf};

use crate::{Fs, Stamp};

pub struct Disk {
    root: PathBuf,
}

impl Disk {
    pub fn new(root: impl Into<PathBuf>) -> Self {
        Disk { root: root.into() }
    }
}

fn missing_is_none<T>(result: Result<T>) -> Result<Option<T>> {
    match result {
        Ok(value) => Ok(Some(value)),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e),
    }
}

fn walk(dir: &Path, prefix: &str, out: &mut Vec<String>) -> Result<()> {
    for entry in missing_is_none(fs::read_dir(dir))?.into_iter().flatten() {
        let entry = entry?;
        let path = format!("{prefix}/{}", entry.file_name().to_string_lossy());
        let kind = entry.file_type()?;
        // Links are skipped, so a project cannot lead outside its own folder.
        if kind.is_dir() {
            walk(&entry.path(), &path, out)?;
        } else if kind.is_file() {
            out.push(path);
        }
    }
    Ok(())
}

#[cfg(unix)]
fn flush(file: &File) -> Result<()> {
    use std::os::fd::AsRawFd;
    // On a Mac this waits for the drive itself. Network drives do not support that, so use the ordinary flush there.
    file.sync_all().or_else(|_| {
        // SAFETY: the file is open for as long as the call runs.
        if unsafe { libc::fsync(file.as_raw_fd()) } == 0 { Ok(()) } else { Err(std::io::Error::last_os_error()) }
    })
}
#[cfg(not(unix))]
fn flush(file: &File) -> Result<()> {
    file.sync_all()
}

/// On Windows, a virus scanner can hold a new file for a moment.
fn patiently(mut action: impl FnMut() -> Result<()>) -> Result<()> {
    let tries = if cfg!(windows) { 10 } else { 1 };
    for wait in 1..tries {
        match action() {
            Err(e) if e.kind() == ErrorKind::PermissionDenied => {
                std::thread::sleep(std::time::Duration::from_millis(wait * 10));
            }
            done => return done,
        }
    }
    action()
}

impl Fs for Disk {
    fn read(&self, path: &str) -> Result<Option<Vec<u8>>> {
        missing_is_none(fs::read(self.root.join(path)))
    }
    fn stamp(&self, path: &str) -> Result<Option<Stamp>> {
        Ok(missing_is_none(fs::metadata(self.root.join(path)))?.map(|m| Stamp(m.len(), m.modified().ok())))
    }
    fn list(&self, dir: &str) -> Result<Vec<String>> {
        let mut out = vec![];
        walk(&self.root.join(dir), dir, &mut out)?;
        Ok(out)
    }
    fn has_dir(&self, path: &str) -> bool {
        self.root.join(path).is_dir()
    }
    fn write(&mut self, path: &str, data: &[u8]) -> Result<()> {
        File::create(self.root.join(path))?.write_all(data)
    }
    fn sync(&mut self, path: &str) -> Result<()> {
        // Windows only flushes a file that is open for writing.
        flush(&OpenOptions::new().write(true).open(self.root.join(path))?)
    }
    fn sync_dir(&mut self, path: &str) -> Result<()> {
        // Windows has no way to flush a folder. NTFS keeps its own journal of names.
        if cfg!(windows) { Ok(()) } else { flush(&File::open(self.root.join(path))?) }
    }
    fn rename(&mut self, from: &str, to: &str) -> Result<()> {
        patiently(|| fs::rename(self.root.join(from), self.root.join(to)))
    }
    fn rename_dir(&mut self, from: &str, to: &str) -> Result<()> {
        if self.root.join(to).exists() {
            return Err(std::io::Error::new(ErrorKind::AlreadyExists, format!("{to} is already there")));
        }
        patiently(|| fs::rename(self.root.join(from), self.root.join(to)))
    }
    fn remove(&mut self, path: &str) -> Result<()> {
        patiently(|| fs::remove_file(self.root.join(path)))
    }
    fn make_dir(&mut self, path: &str) -> Result<()> {
        fs::create_dir(self.root.join(path))
    }
    fn remove_empty_dir(&mut self, path: &str) -> Result<()> {
        fs::remove_dir(self.root.join(path))
    }
}
