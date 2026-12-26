import { createCanvas, frameSheet, renameCanvas, renameProject } from "@kinda-sketchy/document";
import type { DialogId } from "../view";
import { NameDialog } from "./NameDialog";
import { NewCanvasDialog } from "./NewCanvasDialog";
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
export function ProjectDialogs({ dialog, project: { doc, state, canvas }, workspace, editing, onClose }: Props) {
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
      onCreate={(canvasName, width, height, opaque, frames) => {
        // More than one frame lays the canvas out as a sheet: a region for each, and one sequence over them all.
        const sheet = frames > 1 ? frameSheet("Animation", frames, width, height) : null;
        const blank = createCanvas(sheet?.width ?? width, sheet?.height ?? height);
        const made = {
          ...blank,
          background: opaque ? "#ffffff" : null,
          ...(sheet ? { regions: sheet.regions, sequences: [sheet.sequence] } : {}),
        };
        doc.addCanvas(made, canvasName);
        workspace.selectCanvas(made.id);
        // A canvas made with frames opens on its sequence, so the timeline is ready to animate.
        if (sheet?.sequence.frames[0])
          editing.showFrame(editing.store.getState().focused, {
            sequence: sheet.sequence.id,
            frame: sheet.sequence.frames[0].id,
          });
      }}
      onClose={onClose}
    />
  );
}
