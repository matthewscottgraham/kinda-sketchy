//! Reference images: pictures copied into the project's `references` folder to draw over. A file never changes once it
//! is copied in, and its name comes from its contents, so it is written straight into place rather than through a save.
use std::collections::HashSet;
use std::fs::{self, File};
use std::path::{Path, PathBuf};

use project_store::{Disk, Files, Pictures, Session, fingerprint};
use serde::Serialize;
use tauri::ipc::Response;
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;

use crate::project::{Projects, backups_of};

type Reply<T> = Result<T, String>;

const FOLDER: &str = "references";
/// Where unused pictures are moved, beside the project's backups.
const REMOVED: &str = "Removed References";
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

/// A name `copy_in` made, ending in 16 digits from the picture's contents. Other pictures in the folder are the user's.
fn is_ours(file: &str) -> bool {
    let digits = file.rsplit_once('.').and_then(|(stem, _)| stem.rsplit_once("--")).map_or("", |(_, d)| d);
    is_reference_file(file) && digits.len() == 16 && digits.chars().all(|c| c.is_ascii_hexdigit())
}

/// The pictures in a project's references folder, by path in the project. Links are skipped.
pub(crate) fn pictures(root: &Path) -> Pictures {
    let entries = fs::read_dir(root.join(FOLDER)).into_iter().flatten().flatten();
    entries
        .filter(|e| e.file_type().is_ok_and(|t| t.is_file()))
        .filter_map(|e| Some((e.file_name().into_string().ok()?, e.path())))
        .filter(|(file, _)| is_reference_file(file))
        .map(|(file, path)| (format!("{FOLDER}/{file}"), path))
        .collect()
}

#[derive(Serialize)]
pub struct Unused {
    file: String,
    bytes: u64,
}

/// Pictures the app copied in that no saved file names and `keep` does not list.
fn unused(root: &Path, files: &Files, keep: &HashSet<String>) -> Vec<Unused> {
    let names = pictures(root).into_values().filter_map(|p| {
        let file = p.file_name()?.to_str()?.to_string();
        let bytes = fs::metadata(&p).ok()?.len();
        Some(Unused { file, bytes })
    });
    names
        .filter(|u| is_ours(&u.file) && !keep.contains(&u.file) && !files.values().any(|t| t.contains(&u.file)))
        .collect()
}

/// Moves a picture, even to another drive. The original goes only once the copy is whole.
fn move_out(from: &Path, dir: &Path, file: &str) -> std::io::Result<()> {
    fs::create_dir_all(dir)?;
    let to = dir.join(file);
    if fs::rename(from, &to).is_ok() {
        return Ok(());
    }
    let part = dir.join(format!(".{file}.part"));
    fs::copy(from, &part)?;
    fs::OpenOptions::new().write(true).open(&part)?.sync_all()?;
    fs::rename(&part, &to)?;
    fs::remove_file(from)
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

/// The pictures nothing uses. `keep` names those the interface may still need, such as for undo.
#[tauri::command(async)]
pub fn unused_references(projects: State<Projects>, keep: HashSet<String>) -> Reply<Vec<Unused>> {
    let root = folder_of(&projects, true)?.parent().map(Path::to_path_buf).unwrap_or_default();
    // Read from the disk rather than from memory, so files another program changed count too.
    let (_, files) = Session::open(Disk::new(&root)).map_err(|e| e.to_string())?;
    Ok(unused(&root, &files, &keep))
}

/// Moves unused pictures beside the project's backups. Checks again first, and leaves any that are now used.
#[tauri::command(async)]
pub fn remove_references(
    app: AppHandle,
    projects: State<Projects>,
    files: HashSet<String>,
    keep: HashSet<String>,
) -> Reply<usize> {
    let root = folder_of(&projects, true)?.parent().map(Path::to_path_buf).unwrap_or_default();
    let to = backups_of(&app, &root)?.join(REMOVED);
    let mut moved = 0;
    for u in unused_references(projects, keep)?.iter().filter(|u| files.contains(&u.file)) {
        move_out(&root.join(FOLDER).join(&u.file), &to, &u.file)
            .map_err(|e| format!("Could not move \"{}\". {e}", u.file))?;
        moved += 1;
    }
    Ok(moved)
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;
    use std::fs;

    use project_store::Files;

    use super::{FOLDER, is_ours, is_reference_file, kind, move_out, pictures, slug, unused};

    #[test]
    fn only_unused_pictures_the_app_made_are_moved() {
        let root = std::env::temp_dir().join(format!("kinda-sketchy-unused-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let dir = root.join(FOLDER);
        fs::create_dir_all(&dir).unwrap();
        let name = |stem: &str| format!("{stem}--00ff00ff00ff00ff.png");
        for file in [name("used"), name("undo"), name("old"), "mine.png".into(), "notes.txt".into()] {
            fs::write(dir.join(file), "x").unwrap();
        }
        assert!(is_ours(&name("old")) && !is_ours("mine.png") && !is_ours("a--b.png"));
        // Every picture is backed up, including the user's own.
        assert_eq!(pictures(&root).len(), 4);
        let files =
            Files::from([("canvases/a/layers/b.jsonl".to_string(), format!("{{\"file\":\"{}\"}}", name("used")))]);
        let left = unused(&root, &files, &HashSet::from([name("undo")]));
        assert_eq!(left.iter().map(|u| u.file.clone()).collect::<Vec<_>>(), [name("old")]);

        let out = root.join("out");
        move_out(&dir.join(name("old")), &out, &name("old")).unwrap();
        assert!(out.join(name("old")).exists() && !dir.join(name("old")).exists());
        fs::remove_dir_all(&root).unwrap();
    }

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
