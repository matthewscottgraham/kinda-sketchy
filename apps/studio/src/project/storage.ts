// Where projects are kept. The app talks to this and never to Tauri, so it can be tested without a disk.
import type { FileChange } from "@kinda-sketchy/document";

export interface ProjectLocation {
  path: string;
  name: string;
  /** The folder the project is in, to tell apart two with the same name. */
  folder: string;
}

export type OpenResult =
  | { status: "opened"; files: Record<string, string>; readOnly: string | null; warning: string | null }
  /** A save was cut off, and these files have changed since. Open again with "finish" or "discard". */
  | { status: "interrupted"; files: string[] };

/** A picture copied into the project's references folder. */
export interface ImportedReference {
  /** Its name in the references folder. */
  file: string;
  /** What it was called before, for showing. */
  name: string;
}

export interface ProjectStorage {
  /** Asks where to put a new project and makes its folder. Null if the user cancels. */
  create(name: string): Promise<ProjectLocation | null>;
  /** Asks which project to open. Null if the user cancels. */
  pick(): Promise<string | null>;
  open(path: string, answer: "ask" | "finish" | "discard"): Promise<OpenResult>;
  close(): Promise<void>;
  /** Saves all the changes or none. Returns the files something else changed, and if there are any, saves nothing. */
  save(changes: FileChange[]): Promise<string[]>;
  outsideChanges(): Promise<string[]>;
  /** Accepts whatever is in the folder now, backing it up first if asked. */
  readAgain(keepCopy: boolean): Promise<Record<string, string>>;
  recent(): Promise<ProjectLocation[]>;
  forget(path: string): Promise<void>;
  showBackups(): Promise<void>;
  /** Asks for PNG or JPEG pictures and copies them into the open project. Empty if the user cancels. */
  importReferences(): Promise<ImportedReference[]>;
  readReference(file: string): Promise<Uint8Array>;
}
