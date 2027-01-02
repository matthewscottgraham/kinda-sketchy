//! Drawings and palettes brought in from other apps. An SVG or palette file is read as text and turned into
//! objects or swatches by the interface, so nothing of it is copied into the project and there is no file to keep
//! track of afterwards.
use std::fs;

use serde::Serialize;
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

type Reply<T> = Result<T, String>;

/// Bigger files than this are refused. A drawing this large is far past what the canvas can hold anyway.
const MOST_BYTES: u64 = 64 * 1024 * 1024;

#[derive(Serialize)]
pub struct Drawing {
    /// The file's name without its ending, which the imported layer is named after.
    name: String,
    text: String,
}

/// Asks for an SVG file and hands back its text. Null when the user closes the picker.
#[tauri::command(async)]
pub fn import_drawing(app: AppHandle) -> Reply<Option<Drawing>> {
    let picked = app.dialog().file().set_title("Import SVG").add_filter("Drawings", &["svg"]).blocking_pick_file();
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| e.to_string())?;
    let name = path.file_stem().unwrap_or_default().to_string_lossy().into_owned();

    let size = fs::metadata(&path).map_err(|e| format!("Could not read \"{name}\". {e}"))?.len();
    if size > MOST_BYTES {
        return Err(format!("\"{name}\" is larger than 64 MB, so it was not read."));
    }
    // A file written on another system may not be valid UTF-8; say so rather than handing over broken text.
    let text = fs::read(&path).map_err(|e| format!("Could not read \"{name}\". {e}"))?;
    let text = String::from_utf8(text).map_err(|_| format!("\"{name}\" is not text this app can read."))?;
    Ok(Some(Drawing { name, text }))
}

/// Asks for a palette file and hands back its text. Null when the user closes the picker.
#[tauri::command(async)]
pub fn import_palette(app: AppHandle) -> Reply<Option<Drawing>> {
    let picked = app
        .dialog()
        .file()
        .set_title("Import Palette")
        .add_filter("Palettes", &["gpl", "hex", "json", "txt"])
        .blocking_pick_file();
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| e.to_string())?;
    let name = path.file_stem().unwrap_or_default().to_string_lossy().into_owned();

    let size = fs::metadata(&path).map_err(|e| format!("Could not read \"{name}\". {e}"))?.len();
    if size > MOST_BYTES {
        return Err(format!("\"{name}\" is larger than 64 MB, so it was not read."));
    }
    let text = fs::read(&path).map_err(|e| format!("Could not read \"{name}\". {e}"))?;
    let text = String::from_utf8(text).map_err(|_| format!("\"{name}\" is not text this app can read."))?;
    Ok(Some(Drawing { name, text }))
}

/// Asks where to put a palette file and writes it. The ending the user picks decides the format, so the
/// interface is told the path back. Null when the user closes the picker.
#[tauri::command(async)]
pub fn export_palette(app: AppHandle, name: String, text: String) -> Reply<Option<String>> {
    let picked = app
        .dialog()
        .file()
        .set_title("Export Palette")
        .set_file_name(name)
        .add_filter("Palettes", &["gpl", "hex", "json"])
        .blocking_save_file();
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| e.to_string())?;
    fs::write(&path, text).map_err(|e| format!("Could not write \"{}\". {e}", path.display()))?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

/// Asks where to put an SVG file and writes it. Null when the user closes the picker.
#[tauri::command(async)]
pub fn export_drawing(app: AppHandle, name: String, text: String) -> Reply<Option<String>> {
    let picked = app
        .dialog()
        .file()
        .set_title("Export SVG")
        .set_file_name(format!("{name}.svg"))
        .add_filter("Drawings", &["svg"])
        .blocking_save_file();
    let Some(file) = picked else { return Ok(None) };
    let path = file.into_path().map_err(|e| e.to_string())?;
    fs::write(&path, text).map_err(|e| format!("Could not write \"{}\". {e}", path.display()))?;
    Ok(Some(path.to_string_lossy().into_owned()))
}
