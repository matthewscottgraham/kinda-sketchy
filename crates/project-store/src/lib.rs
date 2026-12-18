//! Saves a project's files as one step. After any interruption, opening the project gives the old files or the new
//! ones, never a mix. See docs/decisions/0005-project-saving.md.

mod backup;
mod disk;
mod journal;
mod recover;
mod session;
#[cfg(test)]
mod sim;
#[cfg(test)]
mod sim_tests;

use std::io::Result;
use std::time::SystemTime;

pub use backup::back_up;
pub use disk::Disk;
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
    fn remove(&mut self, path: &str) -> Result<()>;
    fn make_dir(&mut self, path: &str) -> Result<()>;
    /// Fails if the folder holds anything.
    fn remove_empty_dir(&mut self, path: &str) -> Result<()>;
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
