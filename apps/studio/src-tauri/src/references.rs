//! Reference images: pictures copied into the project's `references` folder to draw over. A file never changes once it
//! is copied in, and its name comes from its contents, so it is written straight into place rather than through a save.
use std::fs::{self, File};
use std::path::{Path, PathBuf};

use project_store::fingerprint;
use serde::Serialize;
use tauri::ipc::Response;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

use crate::project::Projects;

type Reply<T> = Result<T, String>;

const FOLDER: &str = "references";
/// Bigger pictures than this are refused, so one stray file cannot fill the project.
const MOST_BYTES: u64 = 64 * 1024 * 1024;

#[derive(Serialize)]
pub struct Imported {
    /// Its name in the references folder.
    file: String,
    /// What it was called, for showing in the app.
    name: String,
}

/// The kind of picture, from the first bytes of the file.
fn kind(data: &[u8]) -> Option<&'static str> {
    if data.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("png")
    } else if data.starts_with(&[0xff, 0xd8, 0xff]) {
        Some("jpg")
    } else {
        None
    }
}

/// A name the app made: safe on every system and inside the references folder.
fn is_reference_file(file: &str) -> bool {
    !file.is_empty()
        && file.len() <= 120
        && !file.starts_with('.')
        && file.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || "-.".contains(c))
        && (file.ends_with(".png") || file.ends_with(".jpg"))
}

fn slug(name: &str) -> String {
    let mut out = String::new();
    for c in name.chars().flat_map(char::to_lowercase) {
        if c.is_ascii_alphanumeric() {
            out.push(c);
        } else if !out.ends_with('-') {
            out.push('-');
        }
    }
    let out: String = out.trim_matches('-').chars().take(40).collect();
    let out = out.trim_end_matches('-');
    if out.is_empty() { "image".into() } else { out.into() }
}

fn folder_of(projects: &State<Projects>, writing: bool) -> Reply<PathBuf> {
    projects.with(|open| {
        if writing && open.read_only {
            return Err("This project is read-only.".into());
        }
        Ok(open.root.join(FOLDER))
    })
}

/// Copies one picture in under a name made from its contents, so importing the same picture twice keeps one copy.
fn copy_in(dir: &Path, from: &Path) -> Reply<Imported> {
    let shown = from.file_name().unwrap_or(from.as_os_str()).to_string_lossy().into_owned();
    let failed = |e: std::io::Error| format!("Could not import \"{shown}\". {e}");
    if fs::metadata(from).map_err(failed)?.len() > MOST_BYTES {
        return Err(format!("\"{shown}\" is larger than 64 MB."));
    }
    let data = fs::read(from).map_err(failed)?;
    let Some(ext) = kind(&data) else { return Err(format!("\"{shown}\" is not a PNG or JPEG picture.")) };
    let name = from.file_stem().unwrap_or(from.as_os_str()).to_string_lossy().into_owned();
    let file = format!("{}--{:016x}.{ext}", slug(&name), fingerprint(&data));
    let target = dir.join(&file);
    if !target.exists() {
        fs::create_dir_all(dir).map_err(failed)?;
        let part = dir.join(format!(".{file}.part"));
        fs::write(&part, &data).and_then(|()| File::open(&part)?.sync_all()).map_err(failed)?;
        fs::rename(&part, &target).map_err(failed)?;
    }
    Ok(Imported { file, name })
}

/// Asks for PNG or JPEG pictures and copies them into the project.
#[tauri::command(async)]
pub fn import_references(app: AppHandle, projects: State<Projects>) -> Reply<Vec<Imported>> {
    let dir = folder_of(&projects, true)?;
    let picked = app
        .dialog()
        .file()
        .set_title("Import References")
        .add_filter("Pictures", &["png", "jpg", "jpeg"])
        .blocking_pick_files();
    let Some(paths) = picked else { return Ok(vec![]) };
    paths.into_iter().map(|p| copy_in(&dir, &p.into_path().map_err(|e| e.to_string())?)).collect()
}

#[tauri::command(async)]
pub fn read_reference(projects: State<Projects>, file: String) -> Reply<Response> {
    if !is_reference_file(&file) {
        return Err(format!("Not a reference picture: {file}"));
    }
    let path = folder_of(&projects, false)?.join(&file);
    fs::read(path).map(Response::new).map_err(|e| format!("Could not read the reference \"{file}\". {e}"))
}

#[cfg(test)]
mod tests {
    use super::{is_reference_file, kind, slug};

    #[test]
    fn names_are_safe() {
        assert_eq!(slug("Giuseppe Walk (final).PNG"), "giuseppe-walk-final-png");
        assert_eq!(slug("???"), "image");
        assert!(is_reference_file("walk--00ff00ff00ff00ff.png"));
        for bad in ["", "../x.png", "a/b.png", ".x.png", "x.gif", "X.png", "x.png.part"] {
            assert!(!is_reference_file(bad), "{bad}");
        }
    }

    #[test]
    fn only_pictures_are_taken() {
        assert_eq!(kind(b"\x89PNG\r\n\x1a\nrest"), Some("png"));
        assert_eq!(kind(&[0xff, 0xd8, 0xff, 0xe0]), Some("jpg"));
        assert_eq!(kind(b"GIF89a"), None);
    }
}
