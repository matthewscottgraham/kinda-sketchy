// The canvas a command acts on: the one in the focused pane, with what is selected there.
import { findObject, type Canvas, type Edit } from "@kinda-sketchy/document";
import type { StoreApi } from "zustand/vanilla";
import type { Editing } from "../canvas/editing";
import type { Workspace } from "../project/workspace";
import type { View } from "../view";
import { shownCanvas } from "../canvas/frames";
import { createGuards } from "./guards";

export function createCanvasFocus(workspace: Workspace, view: StoreApi<View>, editing: Editing) {
  const guards = createGuards(workspace, view);
  const { project, editable } = guards;

  /**
   * The canvas in the focused pane as it is shown, and what is selected there. Other frames of the sequence open in
   * the timeline are hidden, so commands act on what the user can see.
   */
  const focused = () => {
    const open = project();
    const pane = editing.current();
    const whole = open && pane.canvas ? open.state.canvases[pane.canvas] : undefined;
    const canvas = whole && shownCanvas(whole, pane.frame);
    return open && canvas
      ? { open, canvas, selection: pane.selection, points: pane.points, index: editing.store.getState().focused }
      : null;
  };
  const editableFocus = () => (editable() ? focused() : null);
  const selected = () => {
    const f = editableFocus();
    return f && f.selection.length ? f : null;
  };
  /** Several changes as one undo step. */
  const together = (label: string, edits: Edit<Canvas>[]): Edit<Canvas> => ({
    label,
    change: (c) => edits.forEach((e) => e.change(c)),
  });
  const edit = (e: Edit<Canvas>, gesture?: string) => {
    const f = editableFocus()!;
    f.open.doc.editCanvas(f.canvas.id, e, gesture);
  };
  /** Where the selected objects sit, if they all sit in the same list. */
  const siblings = () => {
    const f = selected();
    if (!f) return null;
    const found = f.selection.map((id) => findObject(f.canvas, id)).filter((x) => x !== null);
    const home = (x: (typeof found)[number]) => `${x.layer.id}/${x.groups.at(-1)?.id ?? ""}`;
    return found.length && found.every((x) => home(x) === home(found[0]!)) ? { f, found } : null;
  };
  /** Points picked with the point tool, when that is what the user is working on. */
  const pickedPoints = () => {
    const f = selected();
    return f && editing.store.getState().tool === "point" && f.selection.length === 1 && f.points.length ? f : null;
  };

  return { ...guards, focused, editableFocus, selected, together, edit, siblings, pickedPoints };
}

export type CanvasFocus = ReturnType<typeof createCanvasFocus>;
