// Projects that last until the page closes, for tests and for running the interface in a browser.
import type {
  FontStyleFile,
  ImportedDrawing,
  ImportedReference,
  OpenResult,
  ProjectLocation,
  ProjectStorage,
} from "./storage";

type Files = Map<string, string>;

export interface MemoryStorage extends ProjectStorage {
  /** The folders, to look at or to change behind the app's back. */
  disk: Map<string, Files>;
  /** Makes saving fail with this message until it is cleared. */
  failWith: string | null;
  /** What opening reports before it is given an answer. */
  interrupted: string[] | null;
  saves: number;
  /** Reference pictures, by file name. */
  pictures: Map<string, Uint8Array>;
  /** Pictures the next import takes instead of asking. In a browser with none queued, it asks with a file picker. */
  queued: { name: string; data: Uint8Array }[];
  /** The SVG file the next drawing import takes instead of asking. */
  queuedDrawing: ImportedDrawing | null;
  /** Drawings written out, by the name they were offered under. */
  exportedDrawings: Map<string, string>;
  /** Makes the next drawing export act as though the user closed the picker. */
  cancelDrawingExport: boolean;
  /** The palette file the next palette import takes instead of asking. */
  queuedPalette: ImportedDrawing | null;
  /** Palettes written out, by the file name they were offered under. */
  exportedPalettes: Map<string, string>;
  /** Makes the next palette export act as though the user closed the picker. */
  cancelPaletteExport: boolean;
  /** The fonts the app is told this computer has, with the bytes of each style's file. */
  fonts: Map<string, { styles: FontStyleFile[]; data?: Uint8Array }>;
  /** Export folders by path, each a map of file names to their bytes. */
  exported: Map<string, Map<string, Uint8Array>>;
  /** Makes writing an exported image fail with this message until it is cleared. */
  failExportWith: string | null;
}

/** Asks for pictures with the browser's own file picker. */
function pickInBrowser(): Promise<{ name: string; data: Uint8Array }[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg";
    input.multiple = true;
    input.onchange = async () =>
      resolve(
        await Promise.all(
          [...(input.files ?? [])].map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })),
        ),
      );
    input.oncancel = () => resolve([]);
    input.click();
  });
}

/** A name made from the picture's contents, as the app names them on disk. */
function referenceName(name: string, data: Uint8Array): ImportedReference | null {
  const ext = data[0] === 0x89 && data[1] === 0x50 ? "png" : data[0] === 0xff && data[1] === 0xd8 ? "jpg" : null;
  if (!ext) return null;
  let hash = 0x811c9dc5;
  for (const b of data) hash = Math.imul(hash ^ b, 0x01000193) >>> 0;
  const stem = name.replace(/\.[^.]*$/, "");
  const slug =
    stem
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40)
      .replace(/-$/, "") || "image";
  return { file: `${slug}--${hash.toString(16).padStart(16, "0")}.${ext}`, name: stem };
}

const same = (a: Files, b: Files) => a.size === b.size && [...a].every(([path, text]) => b.get(path) === text);

export function createMemoryStorage(): MemoryStorage {
  let open: { files: Files; known: Files; path: string } | null = null;
  let exporting: { folder: string; files: Map<string, Uint8Array> } | null = null;
  const current = () => {
    if (!open) throw "No project is open.";
    return open;
  };
  const locate = (path: string): ProjectLocation => ({ path, name: path.slice(1), folder: "This page" });

  return {
    disk: new Map(),
    failWith: null,
    interrupted: null,
    saves: 0,
    pictures: new Map(),
    fonts: new Map(),
    queued: [],
    queuedDrawing: null,
    exportedDrawings: new Map(),
    cancelDrawingExport: false,
    queuedPalette: null,
    exportedPalettes: new Map(),
    cancelPaletteExport: false,
    exported: new Map(),
    failExportWith: null,
    async create(name) {
      let path = `/${name}`;
      for (let n = 2; this.disk.has(path); n++) path = `/${name} ${n}`;
      const files: Files = new Map();
      this.disk.set(path, files);
      open = { files, known: new Map(), path };
      return locate(path);
    },
    async pick() {
      return [...this.disk.keys()].at(-1) ?? null;
    },
    async open(path, answer): Promise<OpenResult> {
      const files = this.disk.get(path);
      if (!files) throw `The folder "${path}" is missing. It may have been moved or renamed.`;
      if (this.interrupted && answer === "ask") return { status: "interrupted", files: this.interrupted };
      open = { files, known: new Map(files), path };
      return { status: "opened", files: Object.fromEntries(files), readOnly: null, warning: null };
    },
    async close() {
      open = null;
    },
    async save(changes) {
      const project = current();
      if (this.failWith) throw this.failWith;
      const outside = await this.outsideChanges();
      if (outside.length) return outside;
      for (const { path, text } of changes) {
        if (text === null) project.files.delete(path);
        else project.files.set(path, text);
      }
      project.known = new Map(project.files);
      this.saves++;
      return [];
    },
    async outsideChanges() {
      const { files, known } = current();
      if (same(files, known)) return [];
      return [...new Set([...files.keys(), ...known.keys()])].filter((p) => files.get(p) !== known.get(p));
    },
    async readAgain() {
      const project = current();
      project.known = new Map(project.files);
      return Object.fromEntries(project.files);
    },
    async recent() {
      return [...this.disk.keys()].reverse().map(locate);
    },
    async forget() {},
    async showBackups() {},
    async importReferences() {
      current();
      const picked = this.queued.length
        ? this.queued.splice(0)
        : typeof document === "undefined"
          ? []
          : await pickInBrowser();
      return picked.flatMap(({ name, data }) => {
        const made = referenceName(name, data);
        if (!made) throw `"${name}" is not a PNG or JPEG picture.`;
        this.pictures.set(made.file, data);
        return [made];
      });
    },
    async importDrawing() {
      current();
      const drawing = this.queuedDrawing;
      this.queuedDrawing = null;
      return drawing;
    },
    async exportDrawing(name, text) {
      current();
      if (this.cancelDrawingExport) return null;
      this.exportedDrawings.set(name, text);
      return `/${name}.svg`;
    },
    async importPalette() {
      current();
      const palette = this.queuedPalette;
      this.queuedPalette = null;
      return palette;
    },
    async exportPalette(name, text) {
      current();
      if (this.cancelPaletteExport) return null;
      this.exportedPalettes.set(name, text);
      return `/${name}`;
    },
    async unusedReferences(keep) {
      const texts = [...current().files.values()];
      return [...this.pictures]
        .filter(([file]) => !keep.includes(file) && !texts.some((t) => t.includes(file)))
        .map(([file, data]) => ({ file, bytes: data.length }));
    },
    async removeReferences(files, keep) {
      const gone = (await this.unusedReferences(keep)).filter((u) => files.includes(u.file));
      gone.forEach((u) => this.pictures.delete(u.file));
      return gone.length;
    },
    async exportFolder(name) {
      return `${current().path}/exports/${name}`;
    },
    async chooseExportFolder() {
      return null;
    },
    async beginExport(name, into = []) {
      const folder = [await this.exportFolder(""), ...into, name].join("/").replace(/\/+/g, "/");
      const old = this.exported.get(folder);
      if (old) {
        const listed = new Set<string>(
          old.has("export.json") ? listedFiles(JSON.parse(new TextDecoder().decode(old.get("export.json")))) : [],
        );
        const foreign = [...old.keys()].filter((f) => f !== "export.json" && !listed.has(f));
        if (foreign.length) throw `${folder} holds files Kinda Sketchy did not make, such as "${foreign[0]}".`;
      }
      exporting = { folder, files: new Map() };
    },
    async writeExportFile(file, png) {
      if (!exporting) throw "No export is under way.";
      if (this.failExportWith) throw this.failExportWith;
      exporting.files.set(file, png);
    },
    async finishExport(manifest) {
      if (!exporting) throw "No export is under way.";
      exporting.files.set("export.json", new TextEncoder().encode(manifest));
      this.exported.set(exporting.folder, exporting.files);
      exporting = null;
    },
    async cancelExport() {
      exporting = null;
    },
    async showExport() {},
    async beginExportFolder(name) {
      // Nothing but the app can write here in memory, so there is nothing to refuse.
      return this.exportFolder(name);
    },
    async finishExportFolder(name, index, keep) {
      const folder = await this.exportFolder(name);
      const kept = new Set(keep.map((k) => `${folder}/${k}`));
      for (const path of [...this.exported.keys()])
        if (path.startsWith(`${folder}/`) && !kept.has(path)) this.exported.delete(path);
      this.exported.set(folder, new Map([["export.json", new TextEncoder().encode(index)]]));
    },
    async listFonts() {
      return [...this.fonts].map(([family, { styles }]) => ({ family, styles }));
    },
    async readFont(file) {
      for (const { styles, data } of this.fonts.values())
        // Tests that only need a font to exist leave its bytes out, so one byte stands in for the file.
        if (styles.some((s) => s.file === file)) return data ?? new Uint8Array([0]);
      throw `Could not read the font "${file}".`;
    },
    async glyphOutlines(_file, _index, glyphs) {
      // A square the size of an em for every glyph, which is enough to tell an outline from nothing.
      return glyphs.map(() => "M0 0L1 0L1 -1L0 -1Z");
    },
    async readReference(file) {
      const data = this.pictures.get(file);
      if (!data) throw `Could not read the reference "${file}".`;
      return data;
    },
  };
}

/** The pictures an export list names: "textures" in version 2, "images" in version 1. */
function listedFiles(json: { textures?: { file: string }[]; images?: { file: string }[] }): string[] {
  return (json.textures ?? json.images ?? []).map((i) => i.file);
}
