// Cut, Copy and Paste for objects on the canvas. They answer the web view's own clipboard events, so the
// system's Edit menu items keep working in text fields and also work on the canvas.
import {
  addObjects,
  deleteObjects,
  findObject,
  objectsFromClipboard,
  objectsToClipboard,
  withNewIds,
  type SceneObject,
} from "@kinda-sketchy/document";
import { parentsOf } from "@kinda-sketchy/editor";
import { multiply } from "@kinda-sketchy/geometry";
import type { StoreApi } from "zustand/vanilla";
import { createCanvasFocus } from "../commands/canvasFocus";
import type { Workspace } from "../project/workspace";
import { isTyping } from "../shell/textEditing";
import type { View } from "../view";
import type { Editing } from "./editing";
import { layerProblem } from "./layerProblem";

/** The selected objects as they look on the canvas, in drawing order, ready to stand on their own. */
function copied(focus: ReturnType<typeof createCanvasFocus>): SceneObject[] {
  const f = focus.focused();
  if (!f) return [];
  return [...parentsOf(f.canvas, f.selection)].flatMap(([id, parent]) => {
    const found = findObject(f.canvas, id);
    if (!found) return [];
    // An object copied out of groups takes their placement and see-through with it.
    const opacity = found.groups.reduce((o, g) => o * g.opacity, found.object.opacity);
    return [{ ...found.object, transform: multiply(parent, found.object.transform), opacity }];
  });
}

export function installClipboard(workspace: Workspace, view: StoreApi<View>, editing: Editing) {
  const focus = createCanvasFocus(workspace, view, editing);
  const canCopy = () => !isTyping() && !!focus.focused()?.selection.length;
  const canCut = () => !isTyping() && !!focus.selected();
  const canPaste = () => !isTyping() && !!focus.editableFocus();

  // Cancelling these tells the web view the menu items can be used even though no text is selected.
  const enable = (name: string, can: () => boolean) =>
    document.addEventListener(name, (e) => {
      if (can()) e.preventDefault();
    });
  enable("beforecopy", canCopy);
  enable("beforecut", canCut);
  enable("beforepaste", canPaste);

  const write = (e: ClipboardEvent) => {
    e.preventDefault();
    e.clipboardData?.setData("text/plain", objectsToClipboard(copied(focus)));
  };
  document.addEventListener("copy", (e) => {
    if (canCopy()) write(e);
  });
  document.addEventListener("cut", (e) => {
    if (!canCut()) return;
    write(e);
    const f = focus.selected()!;
    focus.edit({ ...deleteObjects(f.selection), label: "Cut" });
    editing.select(f.index, []);
  });
  document.addEventListener("paste", (e) => {
    if (!canPaste()) return;
    const objects = objectsFromClipboard(e.clipboardData?.getData("text/plain") ?? "");
    if (!objects) return;
    e.preventDefault();
    const f = focus.editableFocus()!;
    const target = layerProblem(f.open, editing, f.canvas.id);
    if ("problem" in target) return workspace.store.setState({ error: target.problem });
    // New IDs each time, so pasting twice gives two separate copies.
    const fresh = objects.map(withNewIds);
    focus.edit(addObjects("Paste", target.id, fresh));
    editing.select(
      f.index,
      fresh.map((o) => o.id),
    );
  });
}
