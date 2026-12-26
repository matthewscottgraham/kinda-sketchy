//! App updates: look for a newer release, then download, verify and install it and restart.
//! The endpoint and the public key every update must be signed with are in tauri.conf.json.
//! A build made without a signing key has no updater, which `update_support` reports so the
//! app can grey the menu item out rather than failing when it is used.

use serde::Serialize;
use tauri::AppHandle;
use tauri::ipc::Channel;
use tauri_plugin_updater::UpdaterExt;

/// Release notes longer than this are cut short for the notice.
const MAX_NOTES: usize = 4000;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub version: String,
    pub current_version: String,
    pub notes: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum Progress {
    /// Bytes downloaded so far, of `total` when the server says.
    Downloading { downloaded: u64, total: Option<u64> },
    /// Downloaded and checked against the public key; installing, then restarting.
    Installing,
}

/// The update the last check found, kept for install_update.
#[derive(Default)]
pub struct Pending(std::sync::Mutex<Option<tauri_plugin_updater::Update>>);

fn cut(notes: String) -> String {
    match notes.char_indices().nth(MAX_NOTES) {
        Some((i, _)) => format!("{}…", &notes[..i]),
        None => notes,
    }
}

/// Whether this build can update itself: false when it was built without an update key. The key is
/// only read when an update is installed, so an empty one is looked for here rather than waiting
/// for a check that could only ever fail.
#[tauri::command]
pub fn update_support(app: AppHandle) -> bool {
    let key = app
        .config()
        .plugins
        .0
        .get("updater")
        .and_then(|c| c.get("pubkey"))
        .and_then(|k| k.as_str())
        .unwrap_or_default();
    !key.trim().is_empty() && app.updater().is_ok()
}

/// Look for a newer version. None when this one is the latest.
#[tauri::command]
pub async fn check_update(app: AppHandle, pending: tauri::State<'_, Pending>) -> Result<Option<UpdateInfo>, String> {
    let update = app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())?;
    let info = update.as_ref().map(|u| UpdateInfo {
        version: u.version.clone(),
        current_version: u.current_version.clone(),
        notes: u.body.clone().filter(|b| !b.trim().is_empty()).map(cut),
    });
    *pending.0.lock().map_err(|e| e.to_string())? = update;
    Ok(info)
}

/// Download and install the update the last check found, then restart. The download is checked
/// against the public key before anything is replaced. The app has saved and closed its project by
/// now. Only returns on failure; on Windows the installer closes the app itself.
#[tauri::command]
pub async fn install_update(
    app: AppHandle,
    pending: tauri::State<'_, Pending>,
    progress: Channel<Progress>,
) -> Result<(), String> {
    let update =
        pending.0.lock().map_err(|e| e.to_string())?.take().ok_or("No update to install. Look for updates again.")?;
    let mut downloaded: u64 = 0;
    let bytes = update
        .download(
            |chunk, total| {
                downloaded = downloaded.saturating_add(chunk as u64);
                let _ = progress.send(Progress::Downloading { downloaded, total });
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())?;
    let _ = progress.send(Progress::Installing);
    update.install(bytes).map_err(|e| e.to_string())?;
    app.restart()
}
