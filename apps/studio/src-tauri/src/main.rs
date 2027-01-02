// No console window on Windows in release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod drawings;
mod exports;
mod fonts;
mod pen;
mod project;
mod recent;
mod references;
mod updates;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(project::Projects::default())
        .manage(updates::Pending::default())
        .manage(exports::Exports::default())
        .setup(|app| {
            pen::install(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            project::new_project,
            project::pick_project,
            project::open_project,
            project::close_project,
            project::save_project,
            project::outside_changes,
            project::read_project_again,
            project::recent_projects,
            project::forget_recent,
            project::show_backups,
            drawings::import_drawing,
            drawings::export_drawing,
            drawings::import_palette,
            drawings::export_palette,
            fonts::list_fonts,
            fonts::read_font,
            fonts::glyph_outlines,
            references::import_references,
            references::read_reference,
            references::unused_references,
            references::remove_references,
            exports::export_folder,
            exports::choose_export_folder,
            exports::begin_export,
            exports::begin_export_folder,
            exports::finish_export_folder,
            exports::write_export_file,
            exports::finish_export,
            exports::cancel_export,
            exports::show_export,
            updates::update_support,
            updates::check_update,
            updates::install_update,
        ])
        .run(tauri::generate_context!())
        .expect("the app could not start");
}
