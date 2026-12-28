import { addGroup, newId, renameCanvas, renameGroup, renameProject, setCanvasGroup } from "@kinda-sketchy/document";
import type { DialogId } from "../view";
import { NameDialog } from "./NameDialog";
import { CreateCanvasDialog } from "./CreateCanvasDialog";
import type { Editing } from "../canvas/editing";
import type { OpenProject, Workspace } from "./workspace";

interface Props {
  dialog: DialogId | null;
  project: OpenProject;
  workspace: Workspace;
  editing: Editing;
  onClose: () => void;
}

/** The dialogs that change the open project. */
export function ProjectDialogs({ dialog, project, workspace, editing, onClose }: Props) {
  const { doc, state, canvas } = project;
  const { name, canvases, groups } = state.project;
  /** The group of the open canvas, for the commands that work on it from the menu bar. */
  const group = groups.find((g) => g.id === canvases.find((c) => c.id === canvas)?.group) ?? null;
  if (dialog === "rename-project")
    return (
      <NameDialog
        title="Rename Project"
        name={name}
        onSave={(n) => doc.editProject(renameProject(n))}
        onClose={onClose}
      />
    );
  if (dialog === "rename-canvas") {
    const entry = canvases.find((c) => c.id === canvas);
    if (!entry) return null;
    return (
      <NameDialog
        title="Rename Canvas"
        name={entry.name}
        onSave={(n) => doc.editProject(renameCanvas(entry.id, n))}
        onClose={onClose}
      />
    );
  }
  if (dialog === "new-group") {
    if (!canvas) return null;
    return (
      <NameDialog
        title="New Group"
        action="Create"
        name={`Group ${groups.length + 1}`}
        onSave={(n) => {
          const made = { id: newId(), name: n };
          // One step, so undo takes back the group and the canvas moving into it together.
          doc.editProject({
            label: "Add Group",
            change: (p) => {
              addGroup(made).change(p);
              setCanvasGroup(canvas, made.id).change(p);
            },
          });
        }}
        onClose={onClose}
      />
    );
  }
  if (dialog === "rename-group") {
    if (!group) return null;
    return (
      <NameDialog
        title="Rename Group"
        name={group.name}
        onSave={(n) => doc.editProject(renameGroup(group.id, n))}
        onClose={onClose}
      />
    );
  }
  if (dialog !== "new-canvas") return null;
  return <CreateCanvasDialog project={project} workspace={workspace} editing={editing} onClose={onClose} />;
}
