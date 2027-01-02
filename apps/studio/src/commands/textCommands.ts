// Commands for text boxes: turning them into outlines.
import { findObject, replaceWith, type Canvas, type Edit, type TextBox } from "@kinda-sketchy/document";
import type { StoreApi } from "zustand/vanilla";
import type { Editing } from "../canvas/editing";
import type { FontLibrary } from "../canvas/fonts";
import { textOutlines } from "../canvas/outlines";
import type { Workspace } from "../project/workspace";
import type { View } from "../view";
import { createCanvasFocus } from "./canvasFocus";
import type { Command } from "./commands";

export function textCommands(
  workspace: Workspace,
  view: StoreApi<View>,
  editing: Editing,
  fonts: FontLibrary,
): Command[] {
  const { selected, edit, together } = createCanvasFocus(workspace, view, editing);

  /** The selected text boxes, or null when none is selected. */
  const boxes = () => {
    const f = selected();
    if (!f) return null;
    const found = f.selection
      .map((id) => findObject(f.canvas, id)?.object)
      .filter((o): o is TextBox => o?.type === "text");
    return found.length ? { f, found } : null;
  };

  return [
    {
      id: "text.outline",
      title: "Convert to Outlines",
      group: "Text",
      isEnabled: () => !!boxes(),
      run: () => {
        const picked = boxes();
        if (!picked) return;
        void (async () => {
          const groups = await Promise.all(
            picked.found.map((o) => textOutlines(fonts, workspace.fonts.glyphOutlines, o)),
          );
          const made = groups.filter((g) => g !== null);
          if (!made.length) {
            workspace.store.setState({ error: "That text has no outlines to make. Its font may still be loading." });
            return;
          }
          const edits: Edit<Canvas>[] = made.map((group) => replaceWith("Convert to Outlines", group.id, [group]));
          edit(together("Convert to Outlines", edits));
          editing.setTyping(null);
          editing.select(made.map((g) => g.id));
        })();
      },
    },
  ];
}
