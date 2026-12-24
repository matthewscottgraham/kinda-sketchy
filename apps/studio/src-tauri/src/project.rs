//! What the interface can ask about projects. It can only reach folders the user picked or opened before.
use std::collections::HashSet;
use std::fs::{self, File, TryLockError};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use project_store::{Change, Disk, Files, Interrupted, Outcome, Recovery, Session, back_up, fingerprint, recover};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::recent::Recent;
use crate::references;

/// How many earlier versions of each project to keep.
const BACKUPS: usize = 10;

type Reply<T> = Result<T, String>;

pub(crate) struct Open {
    session: Session<Disk>,
    pub(crate) root: PathBuf,
    /// Set when the project must not be written to.
    pub(crate) read_only: bool,
    /// Stops a second copy of the app from opening the same project. Freed when this is dropped.
    _lock: File,
}

#[derive(Default)]
pub struct Projects {
    open: Mutex<Option<Open>>,
    picked: Mutex<HashSet<PathBuf>>,
}

impl Projects {
    fn open(&self) -> MutexGuard<'_, Option<Open>> {
        self.open.lock().unwrap_or_else(|e| e.into_inner())
    }
    pub(crate) fn with<T>(&self, act: impl FnOnce(&mut Open) -> Reply<T>) -> Reply<T> {
        act(self.open().as_mut().ok_or("No project is open.")?)
    }
    fn pick(&self, path: &Path) {
        self.picked.lock().unwrap_or_else(|e| e.into_inner()).insert(path.into());
    }
    fn was_picked(&self, path: &Path) -> bool {
        self.picked.lock().unwrap_or_else(|e| e.into_inner()).contains(path)
    }
}

#[derive(Serialize)]
#[serde(tag = "status", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Opened {
    Opened {
        files: Files,
        /// Why the project can only be looked at.
        read_only: Option<&'static str>,
        /// Something that went wrong without stopping the project from opening.
        warning: Option<String>,
    },
    /// A save was cut off, and these files have changed since. Open again with an answer.
    Interrupted { files: Vec<String> },
}

#[derive(Deserialize)]
pub struct FileChange {
    path: String,
    text: Option<String>,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Answer {
    Ask,
    Finish,
    Discard,
}
impl From<Answer> for Interrupted {
    fn from(answer: Answer) -> Self {
        match answer {
            Answer::Ask => Interrupted::Ask,
            Answer::Finish => Interrupted::Finish,
            Answer::Discard => Interrupted::Discard,
        }
    }
}

#[derive(Serialize)]
pub struct RecentProject {
    path: PathBuf,
    name: String,
    folder: String,
}

fn name_of(path: &Path) -> String {
    path.file_name().unwrap_or(path.as_os_str()).to_string_lossy().into_owned()
}
fn recent(app: &AppHandle) -> Reply<Recent> {
    Ok(Recent::new(&app.path().app_config_dir().map_err(|e| e.to_string())?))
}
fn backups(app: &AppHandle) -> Reply<PathBuf> {
    Ok(app.path().app_data_dir().map_err(|e| e.to_string())?.join("Backups"))
}
/// Where one project's backups go. The number keeps apart two projects with the same name.
pub(crate) fn backups_of(app: &AppHandle, root: &Path) -> Reply<PathBuf> {
    let number = fingerprint(root.as_os_str().as_encoded_bytes()) as u32;
    Ok(backups(app)?.join(format!("{} {number:08x}", name_of(root))))
}

/// Keeps a copy of the project. Returns the pictures that could not be copied with it.
fn keep_copy_of(app: &AppHandle, root: &Path, files: &Files, started: &str) -> Reply<Vec<String>> {
    let (dir, name) = (backups_of(app, root)?, backup_name(started)?);
    back_up(files, &references::pictures(root), &dir, &name, BACKUPS).map_err(|e| e.to_string())
}

fn lock(app: &AppHandle, root: &Path) -> Reply<File> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("Locks");
    let file = fs::create_dir_all(&dir)
        .and_then(|()| File::create(dir.join(format!("{:016x}", fingerprint(root.as_os_str().as_encoded_bytes())))))
        .map_err(|e| format!("Could not check whether the project is already open. {e}"))?;
    match file.try_lock() {
        Ok(()) => Ok(file),
        Err(TryLockError::WouldBlock) => Err("This project is already open in another copy of Kinda Sketchy.".into()),
        Err(TryLockError::Error(e)) => Err(format!("Could not check whether the project is already open. {e}")),
    }
}

/// Asks where a new project should go, and makes its folder. The interface then saves the first files into it.
#[tauri::command(async)]
pub fn new_project(app: AppHandle, projects: State<Projects>, name: String) -> Reply<Option<RecentProject>> {
    let picked = app.dialog().file().set_title("New Project").set_file_name(name).blocking_save_file();
    let Some(path) = picked else { return Ok(None) };
    let path = path.into_path().map_err(|e| e.to_string())?;
    // The dialog offers to replace a folder that exists. Never do that to one with something in it.
    if path.exists() && !fs::read_dir(&path).is_ok_and(|mut d| d.next().is_none()) {
        return Err(format!("\"{}\" already exists and is not empty. Choose another name.", name_of(&path)));
    }
    let failed = |e: std::io::Error| format!("Could not make the project folder. {e}");
    fs::create_dir_all(&path).map_err(failed)?;
    let root = path.canonicalize().map_err(failed)?;
    let lock = lock(&app, &root)?;
    fs::write(root.join(".gitignore"), "# Files that Kinda Sketchy is part way through saving.\n.save/\n")
        .map_err(failed)?;
    let session = Session::empty(Disk::new(&root));
    *projects.open() = Some(Open { session, root: root.clone(), read_only: false, _lock: lock });
    // Being missing from the recent list is no reason to fail.
    let _ = recent(&app)?.add(&root);
    Ok(Some(describe(root)))
}

#[tauri::command(async)]
pub fn pick_project(app: AppHandle, projects: State<Projects>) -> Reply<Option<PathBuf>> {
    let Some(path) = app.dialog().file().set_title("Open Project").blocking_pick_folder() else { return Ok(None) };
    let path = path.into_path().and_then(|p| Ok(p.canonicalize()?)).map_err(|e| e.to_string())?;
    projects.pick(&path);
    Ok(Some(path))
}

#[tauri::command(async)]
pub fn open_project(
    app: AppHandle,
    projects: State<Projects>,
    path: PathBuf,
    started: String,
    answer: Answer,
) -> Reply<Opened> {
    let recent = recent(&app)?;
    if !projects.was_picked(&path) && !recent.list().contains(&path) {
        return Err("Choose the project with Open Project first.".into());
    }
    if !path.is_dir() {
        return Err(format!("The folder \"{}\" is missing. It may have been moved or renamed.", path.display()));
    }
    let mut open = projects.open();
    // Let go of the last project first, so the same one can be opened again.
    *open = None;
    let lock = lock(&app, &path)?;
    let failed = |e| format!("Could not open the project. {e}");
    let is_backup = path.starts_with(backups(&app)?);
    let mut disk = Disk::new(&path);
    if matches!(answer, Answer::Finish) {
        // This is about to replace files something else changed, so keep those first.
        let (_, files) = Session::open(Disk::new(&path)).map_err(failed)?;
        keep_copy_of(&app, &path, &files, &started).map_err(|e| format!("Could not open the project. {e}"))?;
    }
    let recovery = if is_backup { Recovery::Nothing } else { recover(&mut disk, answer.into()).map_err(failed)? };
    let read_only = match recovery {
        Recovery::Blocked(files) => return Ok(Opened::Interrupted { files }),
        Recovery::Damaged => Some("A save was interrupted and its record (.save/journal) is damaged."),
        _ if is_backup => Some("This is a backup. Copy its folder somewhere else to work on it."),
        _ => None,
    };
    let (session, files) = Session::open(disk).map_err(failed)?;
    if !files.contains_key("project.json") {
        return Err("This folder is not a Kinda Sketchy project. It has no project.json.".into());
    }
    let mut warning = None;
    if !is_backup {
        warning = match keep_copy_of(&app, &path, &files, &started) {
            Ok(missed) if missed.is_empty() => None,
            Ok(missed) => {
                Some(format!("The backup is missing pictures that could not be read: {}.", missed.join(", ")))
            }
            Err(e) => Some(format!("Could not make a backup. {e}")),
        };
        let _ = recent.add(&path);
    }
    *open = Some(Open { session, root: path, read_only: read_only.is_some(), _lock: lock });
    Ok(Opened::Opened { files, read_only, warning })
}

/// The interface gives the time, as it knows the user's time zone.
fn backup_name(time: &str) -> Reply<String> {
    let plain = !time.is_empty() && time.chars().all(|c| c.is_ascii_digit() || "-. ".contains(c));
    if plain && !time.starts_with('.') { Ok(time.into()) } else { Err(format!("Not a time: {time}")) }
}

#[tauri::command(async)]
pub fn close_project(projects: State<Projects>) {
    *projects.open() = None;
}

/// Returns the files something else changed. If there are any, nothing was saved.
#[tauri::command(async)]
pub fn save_project(projects: State<Projects>, changes: Vec<FileChange>) -> Reply<Vec<String>> {
    projects.with(|open| {
        if open.read_only {
            return Err("This project is read-only.".into());
        }
        if !open.root.is_dir() {
            return Err("The project folder is missing. It may have been moved, or its drive removed.".into());
        }
        let changes: Vec<_> = changes.into_iter().map(|c| Change { path: c.path, text: c.text }).collect();
        match open.session.save(&changes) {
            Ok(Outcome::Saved) => Ok(vec![]),
            Ok(Outcome::Conflict(files)) => Ok(files),
            Err(e) => Err(e.to_string()),
        }
    })
}

#[tauri::command(async)]
pub fn outside_changes(projects: State<Projects>) -> Reply<Vec<String>> {
    projects.with(|open| open.session.outside_changes().map_err(|e| e.to_string()))
}

/// Takes what is in the folder now as the new starting point. `keep_copy` backs it up first, because the interface is
/// about to save over it.
#[tauri::command(async)]
pub fn read_project_again(app: AppHandle, projects: State<Projects>, started: String, keep_copy: bool) -> Reply<Files> {
    projects.with(|open| {
        let mut disk = Disk::new(&open.root);
        // The user has chosen what to do, so a save that was cut off no longer matters.
        recover(&mut disk, Interrupted::Discard).map_err(|e| e.to_string())?;
        let files = open.session.read_again().map_err(|e| e.to_string())?;
        if keep_copy {
            keep_copy_of(&app, &open.root, &files, &started)
                .map_err(|e| format!("Could not back up the version in the folder, so nothing was changed. {e}"))?;
        }
        Ok(files)
    })
}

fn describe(path: PathBuf) -> RecentProject {
    let folder = path.parent().unwrap_or(&path).display().to_string();
    RecentProject { name: name_of(&path), folder, path }
}

#[tauri::command(async)]
pub fn recent_projects(app: AppHandle) -> Reply<Vec<RecentProject>> {
    Ok(recent(&app)?.list().into_iter().map(describe).collect())
}

#[tauri::command(async)]
pub fn forget_recent(app: AppHandle, path: PathBuf) -> Reply<()> {
    recent(&app)?.forget(&path)
}

/// Shows the open project's backups in Finder or File Explorer.
#[tauri::command(async)]
pub fn show_backups(app: AppHandle, projects: State<Projects>) -> Reply<()> {
    let dir = projects.with(|open| backups_of(&app, &open.root))?;
    if !dir.is_dir() {
        return Err("There are no backups of this project yet. One is made each time you open it.".into());
    }
    let program = if cfg!(target_os = "macos") { "open" } else { "explorer" };
    std::process::Command::new(program).arg(dir).spawn().map(drop).map_err(|e| e.to_string())
}
