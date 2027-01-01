//! Exported images. Each canvas exports into a folder of its own inside the project's export folder, which is
//! `exports` in the project unless the user chose another. The folder is replaced as one step (see project-store).
//!
//! A whole project exports into one folder of packages: a folder named after the project, holding a canvas folder
//! for each canvas, under a folder for its group where it is in one, and an index naming them all.
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use project_store::{Disk, ExportError, ExportWriter, begin_folder, finish_folder, is_export_name, tidy_export};
use tauri::ipc::{InvokeBody, Request};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::project::Projects;

type Reply<T> = Result<T, String>;

const DEFAULT: &str = "exports";
/// The most projects whose chosen folder is remembered.
const KEEP: usize = 50;

#[derive(Default)]
pub struct Exports {
    active: Mutex<Option<ExportWriter<Disk>>>,
}

impl Exports {
    fn active(&self) -> MutexGuard<'_, Option<ExportWriter<Disk>>> {
        self.active.lock().unwrap_or_else(|e| e.into_inner())
    }
}

/// The export folder chosen for each project, kept with the app's settings rather than in the project, as it is a
/// place on this computer.
fn choices_file(app: &AppHandle) -> Reply<PathBuf> {
    Ok(app.path().app_config_dir().map_err(|e| e.to_string())?.join("export-folders.json"))
}

fn choices(app: &AppHandle) -> Vec<(PathBuf, PathBuf)> {
    let read =
        || -> Option<Vec<(PathBuf, PathBuf)>> { serde_json::from_slice(&fs::read(choices_file(app).ok()?).ok()?).ok() };
    read().unwrap_or_default()
}

fn remember(app: &AppHandle, root: &Path, folder: &Path) -> Reply<()> {
    let mut all = choices(app);
    all.retain(|(r, _)| r != root);
    all.insert(0, (root.into(), folder.into()));
    all.truncate(KEEP);
    let file = choices_file(app)?;
    let write = || {
        fs::create_dir_all(file.parent().expect("the list is in a folder"))?;
        let new = file.with_extension("new");
        fs::write(&new, serde_json::to_vec_pretty(&all)?)?;
        fs::rename(new, &file)
    };
    write().map_err(|e| format!("Could not remember the export folder. {e}"))
}

/// The export folder of the open project, and whether it is the usual one inside the project.
fn folder(app: &AppHandle, projects: &State<Projects>) -> Reply<(PathBuf, bool)> {
    let root = projects.with(|open| Ok(open.root.clone()))?;
    let chosen = BTreeMap::from_iter(choices(app)).remove(&root);
    Ok(match chosen {
        Some(folder) => (folder, false),
        None => (root.join(DEFAULT), true),
    })
}

fn check_name(name: &str) -> Reply<()> {
    if is_export_name(name) { Ok(()) } else { Err(format!("\"{name}\" cannot be a folder name.")) }
}

/// The folders a package sits in, under the export folder. Each part is checked, so nothing can leave the folder.
fn check_path(into: &[String]) -> Reply<PathBuf> {
    let mut path = PathBuf::new();
    for part in into {
        check_name(part)?;
        path.push(part);
    }
    Ok(path)
}

fn foreign_message(dir: &Path, files: &[String]) -> String {
    format!(
        "{} holds files Kinda Sketchy did not make, such as \"{}\". Move them, or choose another export folder.",
        dir.display(),
        files.join("\", \""),
    )
}

/// Where a canvas exports to, for showing. Puts right anything an export that was cut off left there.
#[tauri::command(async)]
pub fn export_folder(app: AppHandle, projects: State<Projects>, name: String) -> Reply<String> {
    check_name(&name)?;
    let (dir, _) = folder(&app, &projects)?;
    if dir.is_dir() {
        tidy_export(&mut Disk::new(&dir), &name).map_err(|e| format!("Could not tidy the last export. {e}"))?;
    }
    Ok(dir.join(name).to_string_lossy().into_owned())
}

/// Asks for another export folder for the open project. Null if the user cancels.
#[tauri::command(async)]
pub fn choose_export_folder(app: AppHandle, projects: State<Projects>) -> Reply<Option<String>> {
    let root = projects.with(|open| Ok(open.root.clone()))?;
    let Some(path) = app.dialog().file().set_title("Export Folder").blocking_pick_folder() else { return Ok(None) };
    let path = path.into_path().and_then(|p| Ok(p.canonicalize()?)).map_err(|e| e.to_string())?;
    remember(&app, &root, &path)?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

/// Starts writing a canvas's images beside its export folder, which is `into` folders down when a whole project is
/// being exported. An export already under way is thrown away.
#[tauri::command(async)]
pub fn begin_export(
    app: AppHandle,
    projects: State<Projects>,
    exports: State<Exports>,
    name: String,
    into: Option<Vec<String>>,
) -> Reply<()> {
    check_name(&name)?;
    let inside = check_path(&into.unwrap_or_default())?;
    if let Some(old) = exports.active().take() {
        let _ = old.cancel();
    }
    let (root, usual) = folder(&app, &projects)?;
    if usual {
        fs::create_dir_all(&root).map_err(|e| format!("Could not make the export folder. {e}"))?;
    } else if !root.is_dir() {
        return Err(format!("The export folder {} is missing. Choose another.", root.display()));
    }
    let dir = root.join(&inside);
    if !dir.is_dir() {
        fs::create_dir_all(&dir).map_err(|e| format!("Could not make the export folder. {e}"))?;
    }
    let writer = ExportWriter::begin(Disk::new(&dir), &name).map_err(|e| match e {
        ExportError::Foreign(files) => foreign_message(&dir.join(&name), &files),
        ExportError::Io(e) => format!("Could not start the export into {}. {e}", dir.join(&name).display()),
    })?;
    *exports.active() = Some(writer);
    Ok(())
}

/// Checks the folder a whole project exports into, and makes it. Returns where it is, for showing.
#[tauri::command(async)]
pub fn begin_export_folder(app: AppHandle, projects: State<Projects>, name: String) -> Reply<String> {
    check_name(&name)?;
    let (root, usual) = folder(&app, &projects)?;
    if usual {
        fs::create_dir_all(&root).map_err(|e| format!("Could not make the export folder. {e}"))?;
    } else if !root.is_dir() {
        return Err(format!("The export folder {} is missing. Choose another.", root.display()));
    }
    begin_folder(&mut Disk::new(&root), &name).map_err(|e| match e {
        ExportError::Foreign(files) => foreign_message(&root.join(&name), &files),
        ExportError::Io(e) => format!("Could not start the export into {}. {e}", root.join(&name).display()),
    })?;
    Ok(root.join(name).to_string_lossy().into_owned())
}

/// Writes the index of a folder of packages and takes away the packages it does not name.
#[tauri::command(async)]
pub fn finish_export_folder(
    app: AppHandle,
    projects: State<Projects>,
    name: String,
    index: String,
    keep: Vec<String>,
) -> Reply<()> {
    check_name(&name)?;
    for path in &keep {
        check_path(&path.split('/').map(str::to_string).collect::<Vec<_>>())?;
    }
    let (root, _) = folder(&app, &projects)?;
    finish_folder(&mut Disk::new(&root), &name, index.as_bytes(), &keep)
        .map_err(|e| format!("Could not finish the export. {e}"))
}

/// One image: the length of its name as 4 bytes, the name, then the PNG.
#[tauri::command(async)]
pub fn write_export_file(exports: State<Exports>, request: Request<'_>) -> Reply<()> {
    let InvokeBody::Raw(body) = request.body() else { return Err("An image must be sent as bytes.".into()) };
    let (length, rest) = body.split_at_checked(4).ok_or("The image is cut short.")?;
    let length = u32::from_be_bytes(length.try_into().expect("four bytes")) as usize;
    let (name, data) = rest.split_at_checked(length).ok_or("The image is cut short.")?;
    let name = std::str::from_utf8(name).map_err(|_| "The image name is not text.")?;
    let mut active = exports.active();
    let writer = active.as_mut().ok_or("No export is under way.")?;
    writer.write(name, data).map_err(|e| format!("Could not write \"{name}\". {e}"))
}

/// Writes the list of images and puts the new export in place of the old one.
#[tauri::command(async)]
pub fn finish_export(exports: State<Exports>, manifest: String) -> Reply<()> {
    let writer = exports.active().take().ok_or("No export is under way.")?;
    writer.finish(manifest.as_bytes()).map(drop).map_err(|e| format!("Could not finish the export. {e}"))
}

#[tauri::command(async)]
pub fn cancel_export(exports: State<Exports>) -> Reply<()> {
    match exports.active().take() {
        Some(writer) => writer.cancel().map(drop).map_err(|e| format!("Could not clear away the export. {e}")),
        None => Ok(()),
    }
}

/// Opens a canvas's export folder in Finder or Explorer.
#[tauri::command(async)]
pub fn show_export(app: AppHandle, projects: State<Projects>, name: String, into: Option<Vec<String>>) -> Reply<()> {
    check_name(&name)?;
    let inside = check_path(&into.unwrap_or_default())?;
    let (dir, _) = folder(&app, &projects)?;
    let dir = dir.join(inside).join(name);
    if !dir.is_dir() {
        return Err("This canvas has not been exported yet.".into());
    }
    let program = if cfg!(target_os = "macos") { "open" } else { "explorer" };
    std::process::Command::new(program).arg(dir).spawn().map(drop).map_err(|e| e.to_string())
}
