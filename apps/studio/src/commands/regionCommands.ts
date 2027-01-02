// Commands for regions, the named parts of a canvas that export as images.
import {
  addRegion,
  boundsOf,
  createRegion,
  deleteRegions,
  findObject,
  type Canvas,
  type Id,
} from "@kinda-sketchy/document";
import { nextName, parentsOf } from "@kinda-sketchy/editor";
import { EMPTY, isEmpty, union, type Rect } from "@kinda-sketchy/geometry";
import type { StoreApi } from "zustand/vanilla";
import type { Editing } from "../canvas/editing";
import { pickedSheet } from "../canvas/sheets";
import type { CanvasPreferences } from "../canvas/preferences";
import type { Workspace } from "../project/workspace";
import type { View } from "../view";
import { createCanvasFocus } from "./canvasFocus";
import type { Command } from "./commands";

/** The box around the selected objects on the canvas. */
export function selectionBounds(canvas: Canvas, ids: readonly Id[]): Rect {
  let box = EMPTY;
  for (const [id, parent] of parentsOf(canvas, ids)) {
    const found = findObject(canvas, id);
    if (found) box = union(box, boundsOf(found.object, parent));
  }
  return box;
}

export function regionCommands(
  workspace: Workspace,
  view: StoreApi<View>,
  editing: Editing,
  preferences: StoreApi<CanvasPreferences>,
): Command[] {
  const { focused, editableFocus, selected, edit } = createCanvasFocus(workspace, view, editing);
  const pickedRegion = () => {
    const f = editableFocus();
    const id = editing.current().region;
    return f && id && f.canvas.regions.some((r) => r.id === id) ? { f, id } : null;
  };
  /** A sheet can only be sliced from the one reference picture the user has picked. */
  const sheet = () => {
    const f = selected();
    return f && pickedSheet(f.canvas, f.selection);
  };
  return [
    {
      id: "region.slice-sheet",
      title: "Slice Sheet\u2026",
      group: "Canvas",
      isEnabled: () => !!sheet(),
      run: () => view.setState({ dialog: "slice-sheet" }),
    },
    {
      id: "region.from-selection",
      title: "Region from Selection",
      group: "Canvas",
      isEnabled: () => {
        const f = selected();
        return !!f && !isEmpty(selectionBounds(f.canvas, f.selection));
      },
      run: () => {
        const f = selected()!;
        const only = f.selection.length === 1 ? findObject(f.canvas, f.selection[0]!)?.object : undefined;
        const name = only?.type === "group" && only.name ? only.name : nextName(f.canvas);
        const region = createRegion(name, selectionBounds(f.canvas, f.selection));
        edit(addRegion(region));
        editing.selectRegion(region.id);
        // The region tool shows the new region and lets it be adjusted straight away.
        editing.setTool("region");
      },
    },
    {
      id: "region.delete",
      title: "Delete Region",
      group: "Canvas",
      isEnabled: () => pickedRegion() !== null,
      run: () => {
        const { id } = pickedRegion()!;
        edit(deleteRegions([id]));
        editing.selectRegion(null);
      },
    },
    {
      id: "view.regions",
      title: "Show Regions",
      group: "View",
      isChecked: () => preferences.getState().regions,
      run: () => preferences.setState((s) => ({ regions: !s.regions })),
    },
    {
      id: "canvas.export",
      title: "Export Images…",
      group: "Canvas",
      shortcut: "Mod+E",
      isEnabled: () => !!focused(),
      run: () => view.setState({ dialog: "export" }),
    },
  ];
}
