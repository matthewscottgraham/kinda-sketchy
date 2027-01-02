import { invoke } from "@tauri-apps/api/core";
import type { ProjectStorage } from "./storage";

/** Local time, in a form that sorts and is safe in a folder name. */
function now(): string {
  const d = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  const date = [d.getFullYear(), two(d.getMonth() + 1), two(d.getDate())].join("-");
  return `${date} ${[d.getHours(), d.getMinutes(), d.getSeconds()].map(two).join(".")}`;
}

export const tauriStorage: ProjectStorage = {
  create: (name) => invoke("new_project", { name }),
  pick: () => invoke("pick_project"),
  open: (path, answer) => invoke("open_project", { path, answer, started: now() }),
  close: () => invoke("close_project"),
  save: (changes) => invoke("save_project", { changes }),
  outsideChanges: () => invoke("outside_changes"),
  readAgain: (keepCopy) => invoke("read_project_again", { keepCopy, started: now() }),
  recent: () => invoke("recent_projects"),
  forget: (path) => invoke("forget_recent", { path }),
  showBackups: () => invoke("show_backups"),
  importReferences: () => invoke("import_references"),
  importDrawing: () => invoke("import_drawing"),
  exportDrawing: (name, text) => invoke("export_drawing", { name, text }),
  importPalette: () => invoke("import_palette"),
  exportPalette: (name, text) => invoke("export_palette", { name, text }),
  readReference: async (file) => new Uint8Array(await invoke<ArrayBuffer>("read_reference", { file })),
  listFonts: () => invoke("list_fonts"),
  readFont: async (file, index) => new Uint8Array(await invoke<ArrayBuffer>("read_font", { file, index })),
  glyphOutlines: (file, index, glyphs) => invoke("glyph_outlines", { file, index, glyphs }),
  unusedReferences: (keep) => invoke("unused_references", { keep }),
  removeReferences: (files, keep) => invoke("remove_references", { files, keep }),
  exportFolder: (name) => invoke("export_folder", { name }),
  chooseExportFolder: () => invoke("choose_export_folder"),
  beginExport: (name, into) => invoke("begin_export", { name, into }),
  writeExportFile: (file, png) => invoke("write_export_file", withName(file, png)),
  finishExport: (manifest) => invoke("finish_export", { manifest }),
  cancelExport: () => invoke("cancel_export"),
  showExport: (name, into) => invoke("show_export", { name, into }),
  beginExportFolder: (name) => invoke("begin_export_folder", { name }),
  finishExportFolder: (name, index, keep) => invoke("finish_export_folder", { name, index, keep }),
};

/** Raw bytes travel without being turned into text: the name's length as 4 bytes, the name, then the data. */
function withName(name: string, data: Uint8Array): Uint8Array {
  const text = new TextEncoder().encode(name);
  const out = new Uint8Array(4 + text.length + data.length);
  new DataView(out.buffer).setUint32(0, text.length);
  out.set(text, 4);
  out.set(data, 4 + text.length);
  return out;
}
