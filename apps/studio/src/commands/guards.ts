// When commands may run. Shared by every group of commands, so they all agree.
import type { StoreApi } from "zustand/vanilla";
import type { OpenProject, Workspace } from "../project/workspace";
import type { View } from "../view";

export interface Guards {
  /** False while something on screen is waiting for an answer. The command list itself does not count. */
  free(): boolean;
  /** The open project, while free. */
  project(): OpenProject | null;
  /** The open project, while free and not read-only. */
  editable(): OpenProject | null;
}

export function createGuards(workspace: Workspace, view: StoreApi<View>): Guards {
  const free = () => {
    const { dialog } = view.getState();
    return !workspace.store.getState().busy && (dialog === null || dialog === "commands");
  };
  const project = () => (free() ? workspace.store.getState().project : null);
  const editable = () => {
    const open = project();
    return open && open.readOnly === null ? open : null;
  };
  return { free, project, editable };
}
