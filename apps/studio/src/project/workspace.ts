// The open project, and everything that can happen to it as a whole: made, opened, saved, closed.
import {
  createCanvas,
  createDocument,
  createProject,
  readProject,
  writeProject,
  type DocumentState,
  type Id,
  type Problem,
  type SketchDocument,
  type WrittenProject,
} from "@kinda-sketchy/document";
import { createStore, type StoreApi } from "zustand/vanilla";
import { createAutosave, type Autosave, type SaveState } from "./autosave";
import type {
  ExportStorage,
  FontFamilyFiles,
  ImportedDrawing,
  ImportedReference,
  ProjectLocation,
  ProjectStorage,
} from "./storage";

/** Something only the user can decide. Closing the dialog chooses `cancel`. */
export interface Question {
  title: string;
  text: string;
  files?: string[];
  choices: { label: string; answer: string; primary?: boolean; danger?: boolean }[];
  cancel: string;
}

export interface OpenProject {
  path: string;
  doc: SketchDocument;
  /** The document as it is now. Here so that the screen updates when it changes. */
  state: DocumentState;
  /** The canvas on screen, or null when the project has none. */
  canvas: Id | null;
  /** The groups folded away in the canvas list. Not part of the project: a group opens again with it. */
  folded: readonly Id[];
  save: SaveState;
  /** Why the project can only be looked at. */
  readOnly: string | null;
  problems: Problem[];
}

export interface WorkspaceState {
  project: OpenProject | null;
  recent: ProjectLocation[];
  question: Question | null;
  /** Something that went wrong, until the user dismisses it. */
  error: string | null;
  /** A dialog is open or a project is being read, so nothing else should start. */
  busy: boolean;
}

export interface Workspace {
  store: StoreApi<WorkspaceState>;
  newProject(): Promise<void>;
  pickProject(): Promise<void>;
  openProject(path: string): Promise<void>;
  /** Saves and closes. False if the user chose to stay. */
  closeProject(): Promise<boolean>;
  saveNow(): Promise<void>;
  checkOutside(): Promise<void>;
  /** Asks again which version to keep, after "Decide Later". */
  resolveConflict(): Promise<void>;
  forget(path: string): Promise<void>;
  showBackups(): Promise<void>;
  /** Copies pictures into the open project. Reports problems itself and returns what was copied. */
  importReferences(): Promise<ImportedReference[]>;
  /** Reads an SVG file the user picks. Reports problems itself, and gives null if they cancel or it cannot be read. */
  importDrawing(): Promise<ImportedDrawing | null>;
  /** Writes an SVG file where the user picks. Reports problems itself, and gives where it went, or null. */
  exportDrawing(name: string, text: string): Promise<string | null>;
  importPalette(): Promise<ImportedDrawing | null>;
  exportPalette(name: string, text: string): Promise<string | null>;
  /** Puts a question to the user and waits for their answer. The answer is `cancel` if they close the dialog. */
  ask(question: Question): Promise<string>;
  readReference(file: string): Promise<Uint8Array>;
  /** The fonts on this computer, and their files. */
  fonts: {
    listFonts(): Promise<FontFamilyFiles[]>;
    readFont(file: string, index: number): Promise<Uint8Array>;
    glyphOutlines(file: string, index: number, glyphs: number[]): Promise<string[]>;
  };
  /** Offers to move pictures nothing uses out of the project. */
  cleanUpReferences(): Promise<void>;
  /** Writing exported images. These do not touch the project's own files, so they run alongside saving. */
  exports: ExportStorage;
  selectCanvas(id: Id): void;
  /** Folds a canvas group away in the list, or opens it again. */
  foldGroup(id: Id, folded: boolean): void;
  answer(answer: string): void;
  dismissError(): void;
}

const FIRST_CANVAS = { name: "Canvas 1", width: 1920, height: 1080 };

const megabytes = (bytes: number) => `${Math.max(0.1, bytes / 1e6).toFixed(1)} MB`;

const say = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Keeps the same canvas on screen if it is still there, or else the one now in its place. */
function stillOpen(canvas: Id | null, before: DocumentState | null, now: DocumentState): Id | null {
  const list = now.project.canvases;
  if (list.some((c) => c.id === canvas)) return canvas;
  const was = before?.project.canvases.findIndex((c) => c.id === canvas) ?? -1;
  return (list[Math.max(was, 0)] ?? list.at(-1))?.id ?? null;
}

export function createWorkspace(storage: ProjectStorage): Workspace {
  const store = createStore<WorkspaceState>(() => ({
    project: null,
    recent: [],
    question: null,
    error: null,
    busy: false,
  }));
  let autosave: Autosave | null = null;
  let detach = () => {};
  let reply: (answer: string) => void = () => {};
  /** Why the files themselves cannot be written, whatever is in them. */
  let locked: string | null = null;

  const current = () => store.getState().project;
  const change = (part: Partial<OpenProject>) =>
    store.setState(({ project }) => ({ project: project && { ...project, ...part } }));
  const fail = (error: unknown) => store.setState({ error: say(error) });

  const ask = (question: Question) =>
    new Promise<string>((resolve) => {
      reply = resolve;
      store.setState({ question });
    });

  const loadRecent = async () => {
    try {
      store.setState({ recent: await storage.recent() });
    } catch (error) {
      fail(error);
    }
  };

  /** Runs one action at a time and shows what goes wrong. */
  const alone = async (action: () => Promise<void>) => {
    if (store.getState().busy) return;
    store.setState({ busy: true, error: null });
    try {
      await action();
    } catch (error) {
      fail(error);
    } finally {
      store.setState({ busy: false });
    }
  };

  const letGo = () => {
    autosave?.stop();
    detach();
    autosave = null;
    detach = () => {};
  };

  const onSave = (save: SaveState) => {
    change({ save });
    if (save.kind === "conflict") void resolveConflict();
  };

  /** Puts a project on screen and starts saving it. */
  const show = (
    path: string,
    state: DocumentState,
    saved: WrittenProject,
    readOnly: string | null,
    problems: Problem[],
  ) => {
    const before = current();
    letGo();
    const doc = createDocument(state, readOnly !== null);
    const canvas = stillOpen(before?.path === path ? before.canvas : null, before?.state ?? null, state);
    store.setState({ project: { path, doc, state, canvas, folded: [], readOnly, problems, save: { kind: "saved" } } });
    if (readOnly === null) autosave = createAutosave({ doc, saved, save: (c) => storage.save(c), onState: onSave });
    detach = doc.subscribe(() => {
      const { canvas, state } = current()!;
      change({ state: doc.state, canvas: stillOpen(canvas, state, doc.state) });
    });
  };

  const showFiles = (path: string, files: Record<string, string>) => {
    const read = readProject(new Map(Object.entries(files)));
    const why =
      locked ??
      (read.newer ? "It was made with a newer version of Kinda Sketchy." : null) ??
      (read.problems.length ? "Parts of it could not be read, and saving would lose them." : null);
    show(path, read.state, read.saved, why, read.problems);
  };

  /** Saves the open project. False if that failed and the user chose to stay. */
  const settle = async (): Promise<boolean> => {
    if (autosave && !(await autosave.flush())) {
      const { state } = autosave;
      const why =
        state.kind === "conflict"
          ? "Another program changed the project's files."
          : state.kind === "failed"
            ? state.message
            : "";
      const answer = await ask({
        title: "Your latest changes are not saved",
        text: why,
        choices: [
          { label: "Close Without Saving", answer: "close", danger: true },
          { label: "Keep Open", answer: "stay", primary: true },
        ],
        cancel: "stay",
      });
      if (answer === "stay") return false;
    }
    return true;
  };

  const closeCurrent = async (): Promise<boolean> => {
    if (!(await settle())) return false;
    letGo();
    store.setState({ project: null });
    await storage.close();
    return true;
  };

  const openPath = async (path: string) => {
    if (!(await closeCurrent())) return;
    let result = await storage.open(path, "ask");
    if (result.status === "interrupted") {
      const answer = await ask({
        title: "The last save was interrupted",
        text: "These files have changed since, so the save was not finished. Finishing it replaces them, and keeps a backup. Opening the project as it is now drops the interrupted save.",
        files: result.files,
        choices: [
          { label: "Cancel", answer: "cancel" },
          { label: "Open as It Is Now", answer: "discard" },
          { label: "Finish the Save", answer: "finish", primary: true },
        ],
        cancel: "cancel",
      });
      if (answer !== "finish" && answer !== "discard") return;
      result = await storage.open(path, answer);
    }
    if (result.status !== "opened") throw new Error("The project could not be opened.");
    try {
      locked = result.readOnly;
      showFiles(path, result.files);
    } catch (error) {
      await storage.close();
      throw error;
    }
    if (result.warning) fail(result.warning);
  };

  const resolve = async (files: string[]) => {
    const project = current();
    if (!project) return;
    const unsaved = autosave?.hasUnsaved ?? false;
    if (autosave) autosave.conflict(files);
    else change({ save: { kind: "conflict", files } });
    const answer = await ask({
      title: "The project changed outside Kinda Sketchy",
      text: autosave
        ? `Another program changed these files. Switching branch in Git does this. The folder's version replaces what is on screen${unsaved ? ", including changes not saved yet" : ""}, and clears undo. Keeping this version saves over the folder, after backing it up.`
        : "Another program changed these files.",
      files,
      choices: [
        { label: "Decide Later", answer: "later" },
        ...(autosave ? [{ label: "Keep This Version", answer: "keep" }] : []),
        { label: "Use the Folder's Version", answer: "folder", primary: true },
      ],
      cancel: "later",
    });
    if (answer === "keep" && autosave) {
      const disk = await storage.readAgain(true);
      await autosave.replaceWith(new Map(Object.entries(disk)));
    } else if (answer === "folder") {
      showFiles(project.path, await storage.readAgain(false));
    }
  };

  const resolveConflict = () =>
    alone(async () => {
      const save = current()?.save;
      if (save?.kind !== "conflict") return;
      const now = await storage.outsideChanges();
      await resolve(now.length ? now : save.files);
    });

  void loadRecent();

  return {
    store,
    newProject: () =>
      alone(async () => {
        if (!(await settle())) return;
        const made = await storage.create("Untitled Project");
        if (!made) return;
        // From here the storage has moved on to the new folder.
        letGo();
        store.setState({ project: null });
        locked = null;
        const empty = createProject(made.name);
        const { name, width, height } = FIRST_CANVAS;
        const canvas = createCanvas(width, height);
        const project = { ...empty.project, canvases: [{ id: canvas.id, name }] };
        const first = { project, canvases: { [canvas.id]: canvas } };
        // Saved before it is shown, so that a project on screen is always one on the disk too.
        const written = writeProject(first);
        await storage.save([...written.files].map(([path, text]) => ({ path, text })));
        show(made.path, first, written, null, []);
        await loadRecent();
      }),
    pickProject: () =>
      alone(async () => {
        const path = await storage.pick();
        if (path) await openPath(path);
        await loadRecent();
      }),
    openProject: (path) =>
      alone(async () => {
        await openPath(path);
        await loadRecent();
      }),
    async closeProject() {
      let closed = false;
      await alone(async () => {
        closed = await closeCurrent();
      });
      return closed;
    },
    async saveNow() {
      await autosave?.flush();
    },
    async checkOutside() {
      const project = current();
      if (!project || store.getState().busy || project.save.kind === "conflict") return;
      try {
        // Not marked as busy: this runs each time the user comes back, and must not get in the way of what they do next.
        const files = await storage.outsideChanges();
        if (files.length && current()?.path === project.path) await alone(() => resolve(files));
      } catch (error) {
        if (current()?.path === project.path) fail(error);
      }
    },
    resolveConflict,
    forget: (path) =>
      alone(async () => {
        await storage.forget(path);
        await loadRecent();
      }),
    showBackups: () => alone(() => storage.showBackups()),
    async importReferences() {
      let made: ImportedReference[] = [];
      await alone(async () => {
        made = await storage.importReferences();
      });
      return made;
    },
    async importDrawing() {
      let read: ImportedDrawing | null = null;
      await alone(async () => {
        read = await storage.importDrawing();
      });
      return read;
    },
    async exportDrawing(name, text) {
      let where: string | null = null;
      await alone(async () => {
        where = await storage.exportDrawing(name, text);
      });
      return where;
    },
    async importPalette() {
      let read: ImportedDrawing | null = null;
      await alone(async () => {
        read = await storage.importPalette();
      });
      return read;
    },
    async exportPalette(name, text) {
      let where: string | null = null;
      await alone(async () => {
        where = await storage.exportPalette(name, text);
      });
      return where;
    },
    ask,
    readReference: (file) => storage.readReference(file),
    fonts: {
      listFonts: () => storage.listFonts(),
      readFont: (file, index) => storage.readFont(file, index),
      glyphOutlines: (file, index, glyphs) => storage.glyphOutlines(file, index, glyphs),
    },
    cleanUpReferences: () =>
      alone(async () => {
        const project = current();
        if (!project || !autosave) return;
        // What is on the disk decides what is unused, so it must be up to date.
        if (!(await autosave.flush())) throw new Error("Your latest changes are not saved, so nothing was moved.");
        const keep = [...project.doc.referenceFiles()];
        const unused = await storage.unusedReferences(keep);
        const later =
          "Pictures you removed since opening the project stay until it is next opened, so undo can bring them back.";
        if (!unused.length) {
          await ask({
            title: "No unused reference pictures",
            text: later,
            choices: [{ label: "OK", answer: "ok", primary: true }],
            cancel: "ok",
          });
          return;
        }
        const size = megabytes(unused.reduce((sum, u) => sum + u.bytes, 0));
        const many = unused.length === 1 ? "1 unused picture" : `${unused.length} unused pictures`;
        const answer = await ask({
          title: `Move ${many} out of the project?`,
          text: `No canvas uses them. They take up ${size}. They move to the Removed References folder beside this project's backups, and nothing is deleted. ${later}`,
          files: unused.map((u) => u.file),
          choices: [
            { label: "Cancel", answer: "cancel" },
            { label: "Move Pictures", answer: "move", primary: true },
          ],
          cancel: "cancel",
        });
        if (answer === "move")
          await storage.removeReferences(
            unused.map((u) => u.file),
            keep,
          );
      }),
    exports: {
      exportFolder: (name) => storage.exportFolder(name),
      chooseExportFolder: async () => {
        let chosen: string | null = null;
        await alone(async () => {
          chosen = await storage.chooseExportFolder();
        });
        return chosen;
      },
      beginExport: (name, into) => storage.beginExport(name, into),
      writeExportFile: (file, png) => storage.writeExportFile(file, png),
      finishExport: (manifest) => storage.finishExport(manifest),
      cancelExport: () => storage.cancelExport(),
      showExport: (name, into) => storage.showExport(name, into),
      beginExportFolder: (name) => storage.beginExportFolder(name),
      finishExportFolder: (name, index, keep) => storage.finishExportFolder(name, index, keep),
    },
    selectCanvas: (id) => change({ canvas: id }),
    foldGroup: (id, folded) => {
      const open = current();
      if (!open) return;
      change({ folded: folded ? [...open.folded.filter((g) => g !== id), id] : open.folded.filter((g) => g !== id) });
    },
    answer(answer) {
      store.setState({ question: null });
      reply(answer);
    },
    dismissError: () => store.setState({ error: null }),
  };
}
