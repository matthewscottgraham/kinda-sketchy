//! Saves a project's files as one step. After any interruption, opening the project gives the old files or the new
//! ones, never a mix. See docs/decisions/0005-project-saving.md.

mod backup;
mod disk;
mod export;
#[cfg(test)]
mod export_tests;
mod journal;
mod recover;
mod session;
#[cfg(test)]
mod sim;
#[cfg(test)]
mod sim_tests;

use std::io::Result;
use std::time::SystemTime;

pub use backup::{Pictures, back_up};
pub use disk::Disk;
pub use export::{
    ExportError, ExportWriter, MANIFEST, begin_folder, finish_folder, is_export_file, is_export_name, tidy_export,
    unlisted_in_folder,
};
pub use recover::{Interrupted, Recovery, recover};
pub use session::{Change, Files, Outcome, Session};

/// Size and date. While these stay the same, a file is taken to be unchanged without reading it.
#[derive(Clone, Debug, PartialEq)]
pub struct Stamp(pub u64, pub Option<SystemTime>);

/// The few file operations a save needs. Paths are relative to the project and use forward slashes.
pub trait Fs {
    fn read(&self, path: &str) -> Result<Option<Vec<u8>>>;
    fn stamp(&self, path: &str) -> Result<Option<Stamp>>;
    /// Every file below a folder, or nothing if the folder is missing.
    fn list(&self, dir: &str) -> Result<Vec<String>>;
    fn has_dir(&self, path: &str) -> bool;
    fn write(&mut self, path: &str, data: &[u8]) -> Result<()>;
    /// Waits until a file's contents are safely on the disk.
    fn sync(&mut self, path: &str) -> Result<()>;
    /// Waits until the names in a folder are safely on the disk.
    fn sync_dir(&mut self, path: &str) -> Result<()>;
    fn rename(&mut self, from: &str, to: &str) -> Result<()>;
    /// Moves a folder and everything in it. Fails if `to` exists.
    fn rename_dir(&mut self, from: &str, to: &str) -> Result<()>;
    fn remove(&mut self, path: &str) -> Result<()>;
    fn make_dir(&mut self, path: &str) -> Result<()>;
    /// Fails if the folder holds anything.
    fn remove_empty_dir(&mut self, path: &str) -> Result<()>;
}

/// Lets a caller keep its disk while something borrows it, as tests do to look at it after a failure.
impl<T: Fs> Fs for &mut T {
    fn read(&self, path: &str) -> Result<Option<Vec<u8>>> {
        (**self).read(path)
    }
    fn stamp(&self, path: &str) -> Result<Option<Stamp>> {
        (**self).stamp(path)
    }
    fn list(&self, dir: &str) -> Result<Vec<String>> {
        (**self).list(dir)
    }
    fn has_dir(&self, path: &str) -> bool {
        (**self).has_dir(path)
    }
    fn write(&mut self, path: &str, data: &[u8]) -> Result<()> {
        (**self).write(path, data)
    }
    fn sync(&mut self, path: &str) -> Result<()> {
        (**self).sync(path)
    }
    fn sync_dir(&mut self, path: &str) -> Result<()> {
        (**self).sync_dir(path)
    }
    fn rename(&mut self, from: &str, to: &str) -> Result<()> {
        (**self).rename(from, to)
    }
    fn rename_dir(&mut self, from: &str, to: &str) -> Result<()> {
        (**self).rename_dir(from, to)
    }
    fn remove(&mut self, path: &str) -> Result<()> {
        (**self).remove(path)
    }
    fn make_dir(&mut self, path: &str) -> Result<()> {
        (**self).make_dir(path)
    }
    fn remove_empty_dir(&mut self, path: &str) -> Result<()> {
        (**self).remove_empty_dir(path)
    }
}

pub(crate) const PROJECT_FILE: &str = "project.json";
pub(crate) const CANVASES: &str = "canvases";
pub(crate) const PALETTES: &str = "palettes";
/// Where new files wait until a save moves them into place.
pub(crate) const SAVE_DIR: &str = ".save";

/// Whether a path is one the app saves. Anything else in the folder is left alone. Journals and the interface both
/// name paths, so this is also what keeps a save inside the project.
pub fn is_project_file(path: &str) -> bool {
    let plain = |part: &str| !part.is_empty() && !part.starts_with('.') && !part.contains(['\\', ':']);
    path == PROJECT_FILE
        || path.strip_prefix(CANVASES).and_then(|p| p.strip_prefix('/')).is_some_and(|rest| {
            rest.split('/').all(plain)
                && (rest.ends_with(".json") || rest.ends_with(".jsonl"))
                && !rest.contains(char::is_control)
        })
        || path.strip_prefix(PALETTES).and_then(|p| p.strip_prefix('/')).is_some_and(|rest| {
            plain(rest) && !rest.contains('/') && rest.ends_with(".json") && !rest.contains(char::is_control)
        })
}

pub(crate) fn parent(path: &str) -> &str {
    path.rfind('/').map_or("", |i| &path[..i])
}

/// FNV-1a. It notices changes and damage. It is no defence against someone making a match on purpose.
pub fn fingerprint(data: &[u8]) -> u64 {
    data.iter().fold(0xcbf2_9ce4_8422_2325, |h, b| (h ^ u64::from(*b)).wrapping_mul(0x0000_0100_0000_01b3))
}

#[cfg(test)]
mod tests {
    use super::is_project_file;

    #[test]
    fn only_project_files_count() {
        for path in
            ["project.json", "canvases/a--b/canvas.json", "canvases/a--b/layers/ink--c.jsonl", "palettes/skin--d.json"]
        {
            assert!(is_project_file(path), "{path}");
        }
        for path in [
            "",
            "README.md",
            "/project.json",
            "canvases/../../x.json",
            "canvases//x.json",
            "canvases/.hidden/x.json",
            "canvases/a\\..\\x.json",
            "canvases/C:/x.json",
            "canvases/a\tb.json",
            "canvases/notes.txt",
            "canvasesx/a.json",
            "palettes/a/b.json",
            "palettes/.x.json",
            "palettes/notes.txt",
            "palettes/../x.json",
        ] {
            assert!(!is_project_file(path), "{path}");
        }
    }
}
