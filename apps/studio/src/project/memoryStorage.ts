// Projects that last until the page closes, for tests and for running the interface in a browser.
import type { ImportedReference, OpenResult, ProjectLocation, ProjectStorage } from "./storage";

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
  let open: { files: Files; known: Files } | null = null;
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
    queued: [],
    async create(name) {
      let path = `/${name}`;
      for (let n = 2; this.disk.has(path); n++) path = `/${name} ${n}`;
      const files: Files = new Map();
      this.disk.set(path, files);
      open = { files, known: new Map() };
      return locate(path);
    },
    async pick() {
      return [...this.disk.keys()].at(-1) ?? null;
    },
    async open(path, answer): Promise<OpenResult> {
      const files = this.disk.get(path);
      if (!files) throw `The folder "${path}" is missing. It may have been moved or renamed.`;
      if (this.interrupted && answer === "ask") return { status: "interrupted", files: this.interrupted };
      open = { files, known: new Map(files) };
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
    async readReference(file) {
      const data = this.pictures.get(file);
      if (!data) throw `Could not read the reference "${file}".`;
      return data;
    },
  };
}
