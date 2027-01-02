// What is open on screen. None of this is part of a project.
import { createStore } from "zustand/vanilla";

export type DialogId =
  | "help"
  | "shortcuts"
  | "commands"
  | "acknowledgements"
  | "new-canvas"
  | "rename-canvas"
  | "new-group"
  | "rename-group"
  | "rename-project"
  | "canvas-settings"
  | "export"
  | "export-project"
  | "sequence-from-regions"
  | "slice-sheet"
  | "remap-colours";

export interface View {
  dialog: DialogId | null;
  /**
   * Whether the canvases card is up. It is kept apart from `dialog` on purpose: renaming or grouping from
   * inside it opens a dialog of its own, and the card stays behind that rather than giving way to it.
   */
  canvases: boolean;
  /** False in a browser, and if the system menu bar could not be made. The app then shows its own menu button. */
  nativeMenu: boolean;
}

export const createView = () => createStore<View>(() => ({ dialog: null, canvases: false, nativeMenu: false }));
