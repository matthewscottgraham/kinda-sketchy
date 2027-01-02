// Commands for what is on the canvas: tools, zoom, the selection and where the panels sit.
import {
  deleteObjects,
  deleteRegions,
  findObject,
  groupObjects,
  newId,
  reorderObject,
  ungroup,
  type Canvas,
  type Id,
} from "@kinda-sketchy/document";
import {
  actualSize,
  deletePoints,
  fitView,
  stepZoom,
  zoomAt,
  type ToolId,
  type View as PaneView,
} from "@kinda-sketchy/editor";
import { IDENTITY } from "@kinda-sketchy/geometry";
import type { StoreApi } from "zustand/vanilla";
import type { PanelDocksStore } from "../canvas/docksStore";
import type { Editing } from "../canvas/editing";
import type { Workspace } from "../project/workspace";
import { IS_MAC } from "../shell/platform";
import { isTyping } from "../shell/textEditing";
import type { View } from "../view";
import type { Command } from "./commands";
import { createCanvasFocus } from "./canvasFocus";

/**
 * The tools, in the order they stand in the palette, gathered into groups of like work: picking what is there,
 * drawing freehand, reworking what has been drawn, laying down shapes, colour, and marking out what exports.
 * A gap is drawn between groups.
 */
const TOOL_GROUPS: { id: ToolId; title: string; shortcut: string }[][] = [
  [
    { id: "select", title: "Select", shortcut: "V" },
    { id: "point", title: "Edit Points", shortcut: "A" },
    { id: "lasso", title: "Lasso", shortcut: "Q" },
  ],
  [
    { id: "brush", title: "Brush", shortcut: "B" },
    { id: "eraser", title: "Eraser", shortcut: "E" },
  ],
  [
    { id: "width", title: "Width", shortcut: "W" },
    { id: "opacity", title: "Opacity", shortcut: "Y" },
    { id: "nudge", title: "Nudge", shortcut: "N" },
  ],
  [
    { id: "rect", title: "Rectangle", shortcut: "R" },
    { id: "ellipse", title: "Ellipse", shortcut: "O" },
    { id: "polygon", title: "Polygon", shortcut: "P" },
    { id: "line", title: "Line", shortcut: "L" },
  ],
  [
    { id: "fill", title: "Fill", shortcut: "K" },
    { id: "gradient", title: "Gradient", shortcut: "G" },
    { id: "eyedropper", title: "Eyedropper", shortcut: "I" },
  ],
  [{ id: "text", title: "Text", shortcut: "T" }],
  [{ id: "region", title: "Region", shortcut: "C" }],
];
const TOOLS = TOOL_GROUPS.flat();
export { TOOL_GROUPS };
export const TOOL_LIST = TOOLS;

type Size = { width: number; height: number };

export function canvasCommands(
  workspace: Workspace,
  view: StoreApi<View>,
  editing: Editing,
  docks: PanelDocksStore,
): Command[] {
  const { free, focused, editableFocus, selected, together, edit, siblings, pickedPoints } = createCanvasFocus(
    workspace,
    view,
    editing,
  );

  /** The picked region, when the region tool is in use. */
  const regionToDelete = () => {
    const f = editableFocus();
    const id = editing.current().region;
    return f && id && editing.store.getState().tool === "region" && f.canvas.regions.some((r) => r.id === id)
      ? { id }
      : null;
  };

  const zoom = (title: string, shortcut: string, next: (v: PaneView, size: Size, c: Canvas) => PaneView): Command => ({
    id: `view.${title.toLowerCase().replaceAll(" ", "-")}`,
    title,
    group: "View",
    shortcut,
    isEnabled: () => !!focused(),
    run: () => {
      const f = focused()!;
      const size = editing.size;
      const current = editing.current().views[f.canvas.id];
      if (!size || !current) return;
      editing.setView(f.canvas.id, next(current, size, f.canvas));
    },
  });
  const centre = (size: Size) => ({ x: size.width / 2, y: size.height / 2 });

  const reorder = (where: "forward" | "backward" | "front" | "back", title: string, shortcut: string): Command => ({
    id: `object.${where}`,
    title,
    group: "Object",
    shortcut,
    isEnabled: () => !!siblings(),
    run: () => {
      const { found } = siblings()!;
      // Moving up starts from the top, so objects side by side keep their order.
      const ids = found.map((x) => x.object.id);
      const ordered = where === "forward" || where === "front" ? ids.reverse() : ids;
      const steps = ordered.map((id) => reorderObject(id, where));
      edit(together(steps[0]!.label, steps));
    },
  });

  return [
    ...TOOLS.map(({ id, title, shortcut }): Command => ({
      id: `tool.${id}`,
      title,
      group: "Tool",
      shortcut,
      isEnabled: free,
      isChecked: () => editing.store.getState().tool === id,
      run: () => editing.setTool(id),
    })),
    zoom("Zoom In", "Mod+=", (v, s) => zoomAt(v, centre(s), stepZoom(v.zoom, 1))),
    zoom("Zoom Out", "Mod+-", (v, s) => zoomAt(v, centre(s), stepZoom(v.zoom, -1))),
    zoom("Fit Canvas", "Mod+0", (_v, s, c) => fitView(c, s)),
    zoom("Actual Size", "Mod+1", (v, s) => actualSize(v, s)),
    {
      id: "view.reset-panels",
      title: "Reset Panel Layout",
      group: "View",
      // Nothing to forget until a panel has been dragged somewhere.
      isEnabled: () => !!docks.store.getState().docks,
      run: () => docks.reset(),
    },
    {
      id: "edit.select-all",
      title: "Select All",
      shortcut: "Mod+A",
      isEnabled: () => isTyping() || !!focused(),
      run: () => {
        // Inside a text field it selects the text, as everywhere else.
        if (isTyping()) return void document.execCommand("selectAll");
        const f = focused()!;
        const ids = f.canvas.layers
          .filter((l) => l.visible && !l.locked)
          .flatMap((l) => l.objects.filter((o) => o.type !== "unknown" && o.visible && !o.locked).map((o) => o.id));
        editing.select(ids);
      },
    },
    {
      id: "edit.deselect",
      title: "Deselect",
      shortcut: "Escape",
      isEnabled: () => !!focused()?.selection.length,
      run: () => editing.select([]),
    },
    {
      id: "edit.delete",
      title: "Delete",
      shortcut: IS_MAC ? "Backspace" : "Delete",
      isEnabled: () => !!selected() || !!regionToDelete(),
      run: () => {
        // With the region tool, Delete removes the picked region.
        const r = regionToDelete();
        if (r) {
          edit(deleteRegions([r.id]));
          return editing.selectRegion(null);
        }
        // With the point tool and points picked, Delete removes those points.
        const p = pickedPoints();
        const pointEdit = p && deletePoints(p.canvas, p.selection[0]!, p.points);
        if (p && pointEdit) {
          edit(pointEdit);
          return editing.selectPoints([]);
        }
        const f = selected()!;
        edit(deleteObjects(f.selection));
        editing.select([]);
      },
    },
    {
      id: "object.group",
      title: "Group",
      group: "Object",
      shortcut: "Mod+G",
      isEnabled: () => !!siblings(),
      run: () => {
        const { f } = siblings()!;
        const id: Id = newId();
        edit(
          groupObjects(f.selection, {
            type: "group",
            id,
            transform: IDENTITY,
            opacity: 1,
            visible: true,
            locked: false,
          }),
        );
        editing.select([id]);
      },
    },
    {
      id: "object.ungroup",
      title: "Ungroup",
      group: "Object",
      shortcut: "Mod+Shift+G",
      isEnabled: () =>
        !!selected()?.selection.some((id) => findObject(selected()!.canvas, id)?.object.type === "group"),
      run: () => {
        const f = selected()!;
        const groups = f.selection.map((id) => findObject(f.canvas, id)?.object).filter((o) => o?.type === "group");
        const children = groups.flatMap((g) => (g?.type === "group" ? g.children.map((c) => c.id) : []));
        const kept = f.selection.filter((id) => !groups.some((g) => g?.id === id));
        edit(
          together(
            "Ungroup",
            groups.map((g) => ungroup(g!.id)),
          ),
        );
        editing.select([...kept, ...children]);
      },
    },
    reorder("forward", "Bring Forward", "Mod+]"),
    reorder("backward", "Send Backward", "Mod+["),
    reorder("front", "Bring to Front", "Mod+Shift+]"),
    reorder("back", "Send to Back", "Mod+Shift+["),
    {
      id: "canvas.remap-colours",
      title: "Remap Colours\u2026",
      group: "Canvas",
      isEnabled: () => !!focused(),
      run: () => view.setState({ dialog: "remap-colours" }),
    },
    {
      id: "canvas.settings",
      title: "Canvas Settings",
      group: "Canvas",
      isEnabled: () => !!focused(),
      run: () => view.setState({ dialog: "canvas-settings" }),
    },
  ];
}
