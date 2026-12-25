import { createCanvas, renameCanvas, renameProject } from "@kinda-sketchy/document";
import type { DialogId } from "../view";
import { NameDialog } from "./NameDialog";
import { NewCanvasDialog } from "./NewCanvasDialog";
import type { OpenProject, Workspace } from "./workspace";

interface Props {
  dialog: DialogId | null;
  project: OpenProject;
  workspace: Workspace;
  onClose: () => void;
}

/** The dialogs that change the open project. */
export function ProjectDialogs({ dialog, project: { doc, state, canvas }, workspace, onClose }: Props) {
  const { name, canvases } = state.project;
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
  if (dialog !== "new-canvas") return null;
  const taken = new Set(canvases.map((c) => c.name));
  let number = canvases.length + 1;
  while (taken.has(`Canvas ${number}`)) number++;
  return (
    <NewCanvasDialog
      suggestedName={`Canvas ${number}`}
      onCreate={(canvasName, width, height, opaque) => {
        const made = { ...createCanvas(width, height), background: opaque ? "#ffffff" : null };
        doc.addCanvas(made, canvasName);
        workspace.selectCanvas(made.id);
      }}
      onClose={onClose}
    />
  );
}
