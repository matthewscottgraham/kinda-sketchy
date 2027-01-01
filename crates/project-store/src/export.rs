//! Replaces a folder of exported images as one step. New images are written to a hidden folder beside it, then the
//! two folders swap names. After any interruption the folder holds the old export or the new one, never a mix, and a
//! failed export leaves the old one as it was. A folder the app is not allowed to delete is moved aside instead, so
//! it cannot stop a later export.
//!
//! The folder belongs to the app only while everything in it is listed in its `export.json`. A folder holding anything
//! else is never replaced, so an export cannot delete files someone put there.
use std::io::{Error, Result};

use crate::Fs;

/// The list of pictures in an export folder.
pub const MANIFEST: &str = "export.json";
const LONGEST: usize = 120;

/// A name for an export folder or file that every system accepts and that stays inside the folder it is in.
pub fn is_export_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= LONGEST
        && !name.starts_with(['.', ' '])
        && !name.ends_with(['.', ' '])
        && !name.contains(['/', '\\', ':', '*', '?', '"', '<', '>', '|'])
        && !name.contains(char::is_control)
}

/// An image name the app may write into an export.
pub fn is_export_file(name: &str) -> bool {
    is_export_name(name) && name.to_ascii_lowercase().ends_with(".png")
}

#[derive(Debug)]
pub enum ExportError {
    /// The folder holds files the app did not write. They are listed, at most a few.
    Foreign(Vec<String>),
    Io(Error),
}

impl From<Error> for ExportError {
    fn from(e: Error) -> Self {
        ExportError::Io(e)
    }
}

/// The files an export folder's list names, or None if it has no list the app can read. Version 2 lists its
/// pictures under "textures"; version 1 listed each image under "images".
fn listed<F: Fs>(fs: &F, dir: &str) -> Result<Option<Vec<String>>> {
    let Some(data) = fs.read(&format!("{dir}/{MANIFEST}"))? else { return Ok(None) };
    let Ok(json) = serde_json::from_slice::<serde_json::Value>(&data) else { return Ok(None) };
    let list = json.get("textures").or_else(|| json.get("images"));
    let Some(images) = list.and_then(|i| i.as_array()) else { return Ok(None) };
    let files = images.iter().filter_map(|i| i.get("file")?.as_str()).filter(|f| is_export_file(f));
    Ok(Some(files.map(|f| format!("{dir}/{f}")).collect()))
}

/// Files in a folder that its list does not name.
fn unlisted<F: Fs>(fs: &F, dir: &str) -> Result<Vec<String>> {
    let all = fs.list(dir)?;
    let Some(known) = listed(fs, dir)? else {
        return Ok(all.into_iter().map(|p| p[dir.len() + 1..].to_string()).collect());
    };
    let manifest = format!("{dir}/{MANIFEST}");
    Ok(all.into_iter().filter(|p| *p != manifest && !known.contains(p)).map(|p| p[dir.len() + 1..].into()).collect())
}

/// Deletes a folder and the files in it, which the app wrote.
fn remove_all<F: Fs>(fs: &mut F, dir: &str) -> Result<()> {
    for file in fs.list(dir)? {
        fs.remove(&file)?;
    }
    fs.remove_empty_dir(dir)
}

/// Deletes an old export: the files its list names and the list itself. Anything else stays, and so does the folder.
/// The list goes last, once the images are gone for certain, so a power cut cannot leave images without their list.
fn remove_export<F: Fs>(fs: &mut F, dir: &str) -> Result<()> {
    for file in listed(fs, dir)?.unwrap_or_default() {
        if fs.read(&file)?.is_some() {
            fs.remove(&file)?;
        }
    }
    fs.sync_dir(dir)?;
    let manifest = format!("{dir}/{MANIFEST}");
    if fs.read(&manifest)?.is_some() {
        fs.remove(&manifest)?;
    }
    // A folder someone left inside keeps it. It is hidden, and the next export tries again.
    if fs.list(dir)?.is_empty() {
        let _ = fs.remove_empty_dir(dir);
    }
    Ok(())
}

/// Puts things right after an export that stopped part way, in the folder holding the export `name`. The old export
/// comes back unless the new one had already taken its place. Does nothing if nothing was left.
pub fn tidy_export<F: Fs>(fs: &mut F, name: &str) -> Result<()> {
    if !is_export_name(name) {
        return Ok(());
    }
    let (new, old) = (format!(".{name}.export"), format!(".{name}.old"));
    let stuck = format!(".{name}.stuck");
    if !fs.has_dir(&new) && !fs.has_dir(&old) && !fs.has_dir(&stuck) {
        return Ok(());
    }
    if fs.has_dir(&new) {
        if !fs.has_dir(name) && fs.has_dir(&old) {
            fs.rename_dir(&old, name)?;
            fs.sync_dir("")?;
        }
        remove_all(fs, &new)?;
    }
    if fs.has_dir(&old) {
        if fs.has_dir(name) {
            // Only tidying: the export in place is the good one, and the leftover is hidden junk beside it. A
            // folder we may not write, or one held open, must not stop the export that is starting now.
            if remove_export(fs, &old).is_err() && !fs.has_dir(&stuck) {
                // It stays, so it is moved out of the name the swap needs. A folder the app may not delete would
                // otherwise sit in that name and wedge every later export shut.
                let _ = fs.rename_dir(&old, &stuck);
            }
        } else {
            // The leftover is the only copy of the export, so bringing it back has to work.
            fs.rename_dir(&old, name)?;
        }
    }
    // Never a copy of anything: junk the app could not delete, tried again each export. It goes once whatever held
    // it lets go.
    if fs.has_dir(&stuck) {
        let _ = remove_export(fs, &stuck);
    }
    fs.sync_dir("")
}

/// The packages in a folder of exports: the folders at depth 1 or 2 that hold a list of their own. Paths are
/// relative to `dir`, with forward slashes.
fn packages<F: Fs>(fs: &F, dir: &str) -> Result<Vec<String>> {
    let mut found: Vec<String> = Vec::new();
    for path in fs.list(dir)? {
        let rel = &path[dir.len() + 1..];
        let Some(parent) = rel.strip_suffix(&format!("/{MANIFEST}")) else { continue };
        if parent.matches('/').count() <= 1 {
            found.push(parent.to_string());
        }
    }
    found.sort();
    Ok(found)
}

/// The index as it is written, before it takes the place of the old one.
fn staging() -> String {
    format!(".{MANIFEST}.new")
}

/// Everything in a folder of packages that the app did not write: loose files other than the index, folders that
/// hold no package, and files inside a package that its own list does not name.
pub fn unlisted_in_folder<F: Fs>(fs: &F, dir: &str) -> Result<Vec<String>> {
    let here = packages(fs, dir)?;
    let mut foreign = Vec::new();
    for package in &here {
        for file in unlisted(fs, &format!("{dir}/{package}"))? {
            foreign.push(format!("{package}/{file}"));
        }
    }
    for path in fs.list(dir)? {
        let rel = path[dir.len() + 1..].to_string();
        if rel == MANIFEST || rel == staging() || here.iter().any(|p| rel.starts_with(&format!("{p}/"))) {
            continue;
        }
        foreign.push(rel);
    }
    foreign.sort();
    foreign.dedup();
    Ok(foreign)
}

/// Checks that a folder holds nothing but packages and their index, and makes it if it is not there.
pub fn begin_folder<F: Fs>(fs: &mut F, dir: &str) -> std::result::Result<(), ExportError> {
    if !dir.split('/').all(is_export_name) {
        return Err(ExportError::Io(Error::other(format!("\"{dir}\" cannot be a folder name."))));
    }
    if fs.has_dir(dir) {
        // An index that was being written when the last export stopped is ours to clear away.
        let left = format!("{dir}/{}", staging());
        if fs.read(&left)?.is_some() {
            fs.remove(&left)?;
        }
        let mut foreign = unlisted_in_folder(fs, dir)?;
        if !foreign.is_empty() {
            foreign.truncate(5);
            return Err(ExportError::Foreign(foreign));
        }
    } else {
        for (i, _) in dir.match_indices('/').chain(std::iter::once((dir.len(), ""))) {
            let part = &dir[..i];
            if !fs.has_dir(part) {
                fs.make_dir(part)?;
            }
        }
        fs.sync_dir("")?;
    }
    Ok(())
}

/// Writes the index of a folder of packages, then takes away the packages it does not name and any group folder
/// left empty. The index is written last of all, so the folder is never left naming packages that are not there.
pub fn finish_folder<F: Fs>(fs: &mut F, dir: &str, index: &[u8], keep: &[String]) -> Result<()> {
    let here = packages(fs, dir)?;
    for package in &here {
        if keep.iter().any(|k| k.eq_ignore_ascii_case(package)) {
            continue;
        }
        let path = format!("{dir}/{package}");
        // A package we may not delete is left where it is. Every package the index names is already in place, so
        // refusing to write the index would only leave it describing an older export, and leave it that way for
        // good. The folder that stays is still the app's, and the next export takes it away.
        let _ = remove_export(fs, &path);
        let _ = fs.remove_empty_dir(&path);
    }
    // A group folder whose canvases have all gone goes too.
    for group in here.iter().filter_map(|p| p.split_once('/').map(|(g, _)| g.to_string())) {
        let _ = fs.remove_empty_dir(&format!("{dir}/{group}"));
    }
    let list = format!("{dir}/{MANIFEST}");
    let new = format!("{dir}/{}", staging());
    fs.write(&new, index)?;
    fs.sync(&new)?;
    fs.rename(&new, &list)?;
    fs.sync_dir(dir)
}

pub struct ExportWriter<F: Fs> {
    fs: F,
    name: String,
    new: String,
    old: String,
}

impl<F: Fs> ExportWriter<F> {
    /// Finishes tidying after an export that was cut off, checks that the folder `name` holds only an earlier export,
    /// and starts writing a new one beside it. `fs` is rooted at the folder that holds `name`.
    pub fn begin(fs: F, name: &str) -> std::result::Result<Self, ExportError> {
        if !is_export_name(name) {
            return Err(ExportError::Io(Error::other(format!("\"{name}\" cannot be a folder name."))));
        }
        let (new, old) = (format!(".{name}.export"), format!(".{name}.old"));
        let mut writer = ExportWriter { fs, name: name.into(), new, old };
        tidy_export(&mut writer.fs, name)?;
        if writer.fs.has_dir(name) {
            let mut foreign = unlisted(&writer.fs, name)?;
            if !foreign.is_empty() {
                foreign.truncate(5);
                return Err(ExportError::Foreign(foreign));
            }
        }
        writer.fs.make_dir(&writer.new)?;
        writer.fs.sync_dir("")?;
        Ok(writer)
    }

    pub fn write(&mut self, file: &str, data: &[u8]) -> Result<()> {
        if !is_export_file(file) {
            return Err(Error::other(format!("\"{file}\" cannot be an image name.")));
        }
        let path = format!("{}/{file}", self.new);
        self.fs.write(&path, data)?;
        self.fs.sync(&path)
    }

    /// Writes the list and swaps the new export in. Returns the disk, for tests.
    pub fn finish(mut self, manifest: &[u8]) -> Result<F> {
        let fs = &mut self.fs;
        let list = format!("{}/{MANIFEST}", self.new);
        fs.write(&list, manifest)?;
        fs.sync(&list)?;
        fs.sync_dir(&self.new)?;
        if fs.has_dir(&self.name) {
            fs.rename_dir(&self.name, &self.old)?;
            fs.sync_dir("")?;
        }
        fs.rename_dir(&self.new, &self.name)?;
        fs.sync_dir("")?;
        // The new export is in place. Clearing away the old one can wait for the next export if it fails.
        if fs.has_dir(&self.old) && remove_export(fs, &self.old).is_ok() {
            let _ = fs.sync_dir("");
        }
        Ok(self.fs)
    }

    /// Throws away the new export. The old one is untouched.
    pub fn cancel(mut self) -> Result<F> {
        remove_all(&mut self.fs, &self.new)?;
        self.fs.sync_dir("")?;
        Ok(self.fs)
    }
}
