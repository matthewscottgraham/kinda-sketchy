import { deleteCanvas, deleteGroup, placeCanvas, setCanvasGroup } from "@kinda-sketchy/document";
import type { StoreApi } from "zustand/vanilla";
import type { Workspace } from "../project/workspace";
import { undoTyping } from "../shell/textEditing";
import type { DialogId, View } from "../view";
import type { Command } from "./commands";
import { createGuards } from "./guards";

export function projectCommands(workspace: Workspace, view: StoreApi<View>): Command[] {
  const openDialog = (dialog: DialogId) => view.setState({ dialog });

  const { free, project, editable } = createGuards(workspace, view);
  /** The open canvas, and where it sits among the canvases of its own group, which is how the list shows it. */
  const canvas = () => {
    const open = editable();
    if (!open?.canvas) return null;
    const { groups, canvases } = open.state.project;
    const entry = canvases.find((c) => c.id === open.canvas);
    if (!entry) return null;
    const group = groups.some((g) => g.id === entry.group) ? entry.group : undefined;
    const siblings = canvases.filter((c) => (groups.some((g) => g.id === c.group) ? c.group : undefined) === group);
    return {
      doc: open.doc,
      id: entry.id,
      group,
      siblings,
      at: siblings.indexOf(entry),
      last: siblings.length - 1,
    };
  };
  /** The group the open canvas is in, for the commands that work on a whole group. */
  const inGroup = () => {
    const c = canvas();
    return c?.group ? { ...c, group: c.group } : null;
  };
  /** Up puts it before the canvas above; down puts it before the one two below, or last in the group. */
  const move = (by: 1 | -1) => {
    const c = canvas()!;
    const before = by === -1 ? c.siblings[c.at - 1] : c.siblings[c.at + 2];
    c.doc.editProject(placeCanvas(c.id, before?.id ?? null, c.group));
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
      id: "project.clean-up-references",
      title: "Clean Up References…",
      isEnabled: () => !!editable(),
      run: () => void workspace.cleanUpReferences(),
    },
    {
      id: "project.export",
      title: "Export All Canvases…",
      group: "File",
      isEnabled: () => (project()?.state.project.canvases.length ?? 0) > 0,
      run: () => openDialog("export-project"),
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
      id: "canvas.new-group",
      title: "New Group…",
      isEnabled: () => !!canvas(),
      run: () => openDialog("new-group"),
    },
    {
      id: "canvas.rename-group",
      title: "Rename Group…",
      isEnabled: () => !!inGroup(),
      run: () => openDialog("rename-group"),
    },
    {
      id: "canvas.ungroup",
      title: "Remove from Group",
      isEnabled: () => !!inGroup(),
      run: () => {
        const c = inGroup()!;
        c.doc.editProject(setCanvasGroup(c.id, undefined));
      },
    },
    {
      id: "canvas.delete-group",
      title: "Delete Group",
      // The canvases of the group stay; they are left in no group.
      isEnabled: () => !!inGroup(),
      run: () => {
        const c = inGroup()!;
        c.doc.editProject(deleteGroup(c.group));
      },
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
