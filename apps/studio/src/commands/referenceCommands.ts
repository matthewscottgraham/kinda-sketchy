import type { StoreApi } from "zustand/vanilla";
import type { Editing } from "../canvas/editing";
import { placeReferences, type ReferencePictures } from "../canvas/references";
import type { Workspace } from "../project/workspace";
import type { View } from "../view";
import { createCanvasFocus } from "./canvasFocus";
import type { Command } from "./commands";

/** Asks for pictures, copies them into the project and places them on the focused canvas, selected. */
export function importReferences(
  workspace: Workspace,
  view: StoreApi<View>,
  editing: Editing,
  pictures: ReferencePictures,
) {
  const { editableFocus, edit } = createCanvasFocus(workspace, view, editing);
  return async () => {
    const before = editableFocus();
    if (!before) return;
    const imported = await workspace.importReferences();
    if (!imported.length) return;
    try {
      const sized = await Promise.all(imported.map(async (p) => ({ ...p, ...(await pictures.size(p.file)) })));
      const f = editableFocus();
      // The user may have closed the project or changed canvas while the pictures loaded.
      if (!f || f.canvas.id !== before.canvas.id) return;
      const { edit: place, ids } = placeReferences(f.canvas, sized);
      edit(place);
      editing.select(f.index, ids);
    } catch (error) {
      workspace.store.setState({ error: error instanceof Error ? error.message : String(error) });
    }
  };
}

export function referenceCommands(
  workspace: Workspace,
  view: StoreApi<View>,
  editing: Editing,
  pictures: ReferencePictures,
): Command[] {
  const { editableFocus } = createCanvasFocus(workspace, view, editing);
  const run = importReferences(workspace, view, editing, pictures);
  return [
    {
      id: "canvas.import-reference",
      title: "Import Reference…",
      group: "Canvas",
      isEnabled: () => editableFocus() !== null,
      run: () => void run(),
    },
  ];
}
