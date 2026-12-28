// When commands may run. Shared by every group of commands, so they all agree.
import type { StoreApi } from "zustand/vanilla";
import type { OpenProject, Workspace } from "../project/workspace";
import type { DialogId, View } from "../view";

/** Cards you work in rather than answer: the commands they offer are the point of them, so they run. */
const WORKING: readonly DialogId[] = ["commands", "canvases"];

export interface Guards {
  /** False while something on screen is waiting for an answer. The cards you work in do not count. */
  free(): boolean;
  /** The open project, while free. */
  project(): OpenProject | null;
  /** The open project, while free and not read-only. */
  editable(): OpenProject | null;
}

export function createGuards(workspace: Workspace, view: StoreApi<View>): Guards {
  const free = () => {
    const { dialog } = view.getState();
    return !workspace.store.getState().busy && (dialog === null || WORKING.includes(dialog));
  };
  const project = () => (free() ? workspace.store.getState().project : null);
  const editable = () => {
    const open = project();
    return open && open.readOnly === null ? open : null;
  };
  return { free, project, editable };
}
