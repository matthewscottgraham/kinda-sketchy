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

/** An SVG file read as text, to be turned into objects. */
export interface ImportedDrawing {
  /** The file's name without its ending, which the layer it arrives on is named after. */
  name: string;
  text: string;
}

/** A picture copied into the project's references folder. */
export interface ImportedReference {
  /** Its name in the references folder. */
  file: string;
  /** What it was called before, for showing. */
  name: string;
}

/**
 * Writes a canvas's exported images into a folder of its own, named for the canvas, inside the project's export
 * folder. The images go beside it first and replace the old folder in one step when the export finishes.
 *
 * A whole project exports into one folder of those folders, named for the project, with an index at the top. Each
 * canvas folder is written exactly as it is on its own, `into` saying which folders it sits in.
 */
export interface ExportStorage {
  /** Where the canvas folder `name` is, for showing. Also puts right anything an interrupted export left. */
  exportFolder(name: string): Promise<string>;
  /** Asks for another export folder for the open project. Null if the user cancels. */
  chooseExportFolder(): Promise<string | null>;
  beginExport(name: string, into?: readonly string[]): Promise<void>;
  writeExportFile(file: string, png: Uint8Array): Promise<void>;
  /** Writes the list of images and puts the new folder in place. */
  finishExport(manifest: string): Promise<void>;
  /** Throws away an export under way. The old folder is untouched. */
  cancelExport(): Promise<void>;
  /** Opens the canvas folder in Finder or Explorer. */
  showExport(name: string, into?: readonly string[]): Promise<void>;
  /**
   * Checks the folder a whole project exports into and makes it, returning where it is. Throws if it holds anything
   * but packages the app wrote.
   */
  beginExportFolder(name: string): Promise<string>;
  /** Writes the index and takes away the packages it does not name. `keep` is each package's path in the folder. */
  finishExportFolder(name: string, index: string, keep: readonly string[]): Promise<void>;
}

/** One style of a family: where to read it, and what it is. */
export interface FontStyleFile {
  /** 100 to 900. */
  weight: number;
  italic: boolean;
  /** What the font calls this style, such as "Condensed Bold". */
  style: string;
  file: string;
  /** Which font of a collection file. */
  index: number;
}

export interface FontFamilyFiles {
  family: string;
  styles: FontStyleFile[];
}

export interface ProjectStorage extends ExportStorage {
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
  /** Asks for an SVG file and reads it. Null if the user cancels. Nothing is copied into the project. */
  importDrawing(): Promise<ImportedDrawing | null>;
  /** Asks where to put an SVG file and writes it. Gives back where it went, or null if the user cancels. */
  exportDrawing(name: string, text: string): Promise<string | null>;
  /** Asks for a palette file and reads it. Null if the user cancels. */
  importPalette(): Promise<ImportedDrawing | null>;
  /** Asks where to put a palette file and writes it. `name` carries the ending the format wants. */
  exportPalette(name: string, text: string): Promise<string | null>;
  readReference(file: string): Promise<Uint8Array>;
  /** The font families on this computer, with the styles of each. */
  listFonts(): Promise<FontFamilyFiles[]>;
  /** One font's bytes. A font of a collection file comes out on its own. */
  readFont(file: string, index: number): Promise<Uint8Array>;
  /** The outline of each glyph, as SVG path data in fractions of an em, with y down as the canvas has it. */
  glyphOutlines(file: string, index: number, glyphs: number[]): Promise<string[]>;
  /** Pictures the app copied in that no saved canvas uses. Those in `keep` are never listed. */
  unusedReferences(keep: string[]): Promise<{ file: string; bytes: number }[]>;
  /** Moves unused pictures out of the project to beside its backups. Returns how many moved. */
  removeReferences(files: string[], keep: string[]): Promise<number>;
}
