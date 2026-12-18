// Commands for what is on the canvas: tools, zoom, the selection and split view.
import {
  deleteObjects,
  findObject,
  groupObjects,
  newId,
  reorderObject,
  ungroup,
  type Canvas,
  type Edit,
  type Id,
} from "@kinda-sketchy/document";
import { actualSize, fitView, stepZoom, zoomAt, type ToolId, type View as PaneView } from "@kinda-sketchy/editor";
import { IDENTITY } from "@kinda-sketchy/geometry";
import type { StoreApi } from "zustand/vanilla";
import type { Editing } from "../canvas/editing";
import type { Workspace } from "../project/workspace";
import { IS_MAC } from "../shell/platform";
import { isTyping } from "../shell/textEditing";
import type { View } from "../view";
import type { Command } from "./commands";
import { createGuards } from "./guards";

const TOOLS: { id: ToolId; title: string; shortcut: string }[] = [
  { id: "select", title: "Select", shortcut: "V" },
  { id: "rect", title: "Rectangle", shortcut: "R" },
  { id: "ellipse", title: "Ellipse", shortcut: "E" },
  { id: "polygon", title: "Polygon", shortcut: "P" },
  { id: "line", title: "Line", shortcut: "L" },
  { id: "hand", title: "Hand", shortcut: "H" },
];
export const TOOL_LIST = TOOLS;

/** Several edits as one undo step. */
type Size = { width: number; height: number };

const together = (label: string, edits: Edit<Canvas>[]): Edit<Canvas> => ({
  label,
  change: (c) => edits.forEach((e) => e.change(c)),
});

export function canvasCommands(workspace: Workspace, view: StoreApi<View>, editing: Editing): Command[] {
  const { free, project, editable } = createGuards(workspace, view);

  /** The canvas in the focused pane, and what is selected there. */
  const focused = () => {
    const open = project();
    const pane = editing.current();
    const canvas = open && pane.canvas ? open.state.canvases[pane.canvas] : undefined;
    return open && canvas ? { open, canvas, selection: pane.selection, index: editing.store.getState().focused } : null;
  };
  const editableFocus = () => (editable() ? focused() : null);
  const selected = () => {
    const f = editableFocus();
    return f && f.selection.length ? f : null;
  };
  const edit = (e: Edit<Canvas>) => {
    const f = editableFocus()!;
    f.open.doc.editCanvas(f.canvas.id, e);
  };

  /** Where the selected objects sit, if they all sit in the same list. */
  const siblings = () => {
    const f = selected();
    if (!f) return null;
    const found = f.selection.map((id) => findObject(f.canvas, id)).filter((x) => x !== null);
    const home = (x: (typeof found)[number]) => `${x.layer.id}/${x.groups.at(-1)?.id ?? ""}`;
    return found.length && found.every((x) => home(x) === home(found[0]!)) ? { f, found } : null;
  };

  const zoom = (title: string, shortcut: string, next: (v: PaneView, size: Size, c: Canvas) => PaneView): Command => ({
    id: `view.${title.toLowerCase().replaceAll(" ", "-")}`,
    title,
    group: "View",
    shortcut,
    isEnabled: () => !!focused(),
    run: () => {
      const f = focused()!;
      const size = editing.sizes.get(f.index);
      const current = editing.current().views[f.canvas.id];
      if (!size || !current) return;
      editing.setView(f.index, f.canvas.id, next(current, size, f.canvas));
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
      id: "view.split",
      title: "Split View",
      group: "View",
      shortcut: "Mod+\\",
      isEnabled: () => !!project(),
      isChecked: () => editing.store.getState().panes.length > 1,
      run: () => editing.toggleSplit(),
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
        editing.select(f.index, ids);
      },
    },
    {
      id: "edit.deselect",
      title: "Deselect",
      shortcut: "Escape",
      isEnabled: () => !!focused()?.selection.length,
      run: () => editing.select(focused()!.index, []),
    },
    {
      id: "edit.delete",
      title: "Delete",
      shortcut: IS_MAC ? "Backspace" : "Delete",
      isEnabled: () => !!selected(),
      run: () => {
        const f = selected()!;
        edit(deleteObjects(f.selection));
        editing.select(f.index, []);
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
        editing.select(f.index, [id]);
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
        editing.select(f.index, [...kept, ...children]);
      },
    },
    reorder("forward", "Bring Forward", "Mod+]"),
    reorder("backward", "Send Backward", "Mod+["),
    reorder("front", "Bring to Front", "Mod+Shift+]"),
    reorder("back", "Send to Back", "Mod+Shift+["),
    {
      id: "canvas.settings",
      title: "Canvas Settings",
      group: "Canvas",
      isEnabled: () => !!focused(),
      run: () => view.setState({ dialog: "canvas-settings" }),
    },
  ];
}
