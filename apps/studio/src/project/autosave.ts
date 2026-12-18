// Saves a document a moment after it changes. One save runs at a time.
import {
  changedFiles,
  replaceFrom,
  writeProject,
  type DocumentState,
  type FileChange,
  type SketchDocument,
  type WrittenProject,
} from "@kinda-sketchy/document";

export type SaveState =
  | { kind: "saved" }
  | { kind: "unsaved" }
  | { kind: "saving" }
  | { kind: "failed"; message: string }
  /** Something else changed these files. Nothing is saved until the user has chosen a version. */
  | { kind: "conflict"; files: string[] };

export interface Autosave {
  readonly state: SaveState;
  readonly hasUnsaved: boolean;
  /** Saves now. True once everything is saved. */
  flush(): Promise<boolean>;
  /** Stops saving until `replaceWith` is called, because something else changed these files. */
  conflict(files: string[]): void;
  /** Saves this document over what is in the folder. */
  replaceWith(disk: ReadonlyMap<string, string>): Promise<boolean>;
  stop(): void;
}

interface Options {
  doc: SketchDocument;
  /** What is on the disk now. */
  saved: WrittenProject;
  save: (changes: FileChange[]) => Promise<string[]>;
  onState: (state: SaveState) => void;
}

/** Counted from the first unsaved change, so drawing without a pause still saves. */
const DELAY = 1500;
const RETRY = 5000;

export function createAutosave({ doc, saved, save, onState }: Options): Autosave {
  let savedDocument: DocumentState | null = doc.state;
  let state: SaveState = { kind: "saved" };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | null = null;
  let stopped = false;

  const dirty = () => doc.state !== savedDocument;
  const paused = () => stopped || state.kind === "conflict";
  const show = (next: SaveState) => {
    state = next;
    if (!stopped) onState(next);
  };
  const schedule = (delay: number) => {
    if (timer === undefined && !paused()) timer = setTimeout(pass, delay);
  };

  /** Saves the document as it is at this moment. */
  function pass(): Promise<void> {
    clearTimeout(timer);
    timer = undefined;
    running ??= saveOnce().finally(() => {
      running = null;
      if (dirty()) schedule(state.kind === "failed" ? RETRY : DELAY);
    });
    return running;
  }
  async function saveOnce() {
    if (!dirty() || paused()) return;
    const saving = doc.state;
    try {
      const written = writeProject(saving, saved.layout);
      const changes = changedFiles(saved.files, written.files);
      if (changes.length) {
        show({ kind: "saving" });
        const files = await save(changes);
        if (files.length) return show({ kind: "conflict", files });
      }
      saved = written;
      savedDocument = saving;
      show({ kind: dirty() ? "unsaved" : "saved" });
    } catch (error) {
      show({ kind: "failed", message: error instanceof Error ? error.message : String(error) });
    }
  }

  const unsubscribe = doc.subscribe(() => {
    if (state.kind === "saved") show({ kind: "unsaved" });
    if (!running) schedule(DELAY);
  });

  const autosave: Autosave = {
    get state() {
      return state;
    },
    get hasUnsaved() {
      return dirty();
    },
    async flush() {
      await running;
      do await pass();
      while (dirty() && (state.kind === "unsaved" || state.kind === "saving"));
      return !dirty() && state.kind === "saved";
    },
    conflict(files) {
      clearTimeout(timer);
      timer = undefined;
      show({ kind: "conflict", files });
    },
    replaceWith(disk) {
      saved = replaceFrom(disk, saved.layout);
      savedDocument = null;
      show({ kind: "unsaved" });
      return autosave.flush();
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      unsubscribe();
    },
  };
  return autosave;
}
