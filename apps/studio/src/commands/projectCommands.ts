import { deleteCanvas, moveCanvas } from "@kinda-sketchy/document";
import type { StoreApi } from "zustand/vanilla";
import type { Workspace } from "../project/workspace";
import { undoTyping } from "../shell/textEditing";
import type { DialogId, View } from "../view";
import type { Command } from "./commands";

export function projectCommands(workspace: Workspace, view: StoreApi<View>): Command[] {
  const { store } = workspace;
  const openDialog = (dialog: DialogId) => view.setState({ dialog });

  /** False while something on screen is waiting for an answer. The command list itself does not count. */
  const free = () => {
    const { dialog } = view.getState();
    return !store.getState().busy && (dialog === null || dialog === "commands");
  };
  const project = () => (free() ? store.getState().project : null);
  const editable = () => {
    const open = project();
    return open && open.readOnly === null ? open : null;
  };
  /** The open canvas and where it is in the list. */
  const canvas = () => {
    const open = editable();
    const at = open?.state.project.canvases.findIndex((c) => c.id === open.canvas) ?? -1;
    return open && at >= 0
      ? { doc: open.doc, id: open.canvas!, at, last: open.state.project.canvases.length - 1 }
      : null;
  };
  const move = (by: 1 | -1) => {
    const c = canvas()!;
    c.doc.editProject(moveCanvas(c.id, c.at + by));
  };

  /** While typing, undo belongs to the text box. */
  const history = (id: "undo" | "redo", title: string, shortcut: string): Command => {
    const step = () => {
      const open = editable();
      return open && open.doc[`${id}Label`](open.canvas);
    };
    return {
      id: `edit.${id}`,
      title,
      shortcut,
      label: () => [title, undoTyping.active() ? null : step()].filter(Boolean).join(" "),
      isEnabled: () => undoTyping.active() || step() !== null,
      run: () => {
        if (undoTyping.active()) return undoTyping.run(id);
        const open = editable()!;
        open.doc[id](open.canvas);
      },
    };
  };

  return [
    {
      id: "project.new",
      title: "New Project",
      shortcut: "Mod+N",
      isEnabled: free,
      run: () => void workspace.newProject(),
    },
    {
      id: "project.open",
      title: "Open Project",
      shortcut: "Mod+O",
      isEnabled: free,
      run: () => void workspace.pickProject(),
    },
    {
      id: "project.save",
      title: "Save Now",
      shortcut: "Mod+S",
      isEnabled: () => !!editable(),
      run: () => void workspace.saveNow(),
    },
    {
      id: "project.rename",
      title: "Rename Project",
      isEnabled: () => !!editable(),
      run: () => openDialog("rename-project"),
    },
    {
      id: "project.backups",
      title: "Show Backups",
      isEnabled: () => !!project(),
      run: () => void workspace.showBackups(),
    },
    {
      id: "project.close",
      title: "Close Project",
      shortcut: "Mod+Shift+W",
      isEnabled: () => !!project(),
      run: () => void workspace.closeProject(),
    },
    history("undo", "Undo", "Mod+Z"),
    history("redo", "Redo", "Mod+Shift+Z"),
    {
      id: "canvas.new",
      title: "New Canvas",
      shortcut: "Mod+Shift+N",
      isEnabled: () => !!editable(),
      run: () => openDialog("new-canvas"),
    },
    {
      id: "canvas.rename",
      title: "Rename Canvas",
      isEnabled: () => !!canvas(),
      run: () => openDialog("rename-canvas"),
    },
    { id: "canvas.up", title: "Move Canvas Up", isEnabled: () => (canvas()?.at ?? 0) > 0, run: () => move(-1) },
    {
      id: "canvas.down",
      title: "Move Canvas Down",
      isEnabled: () => {
        const c = canvas();
        return !!c && c.at < c.last;
      },
      run: () => move(1),
    },
    {
      id: "canvas.delete",
      title: "Delete Canvas",
      isEnabled: () => !!canvas(),
      run: () => {
        const c = canvas()!;
        c.doc.editProject(deleteCanvas(c.id));
      },
    },
  ];
}
