// Projects that last until the page closes, for tests and for running the interface in a browser.
import type { OpenResult, ProjectLocation, ProjectStorage } from "./storage";

type Files = Map<string, string>;

export interface MemoryStorage extends ProjectStorage {
  /** The folders, to look at or to change behind the app's back. */
  disk: Map<string, Files>;
  /** Makes saving fail with this message until it is cleared. */
  failWith: string | null;
  /** What opening reports before it is given an answer. */
  interrupted: string[] | null;
  saves: number;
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
  };
}
