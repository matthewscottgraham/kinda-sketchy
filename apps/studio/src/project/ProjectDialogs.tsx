import { createCanvas, regionSheet, renameCanvas, renameProject } from "@kinda-sketchy/document";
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
      onCreate={({ name: canvasName, width, height, opaque, regions, kind }) => {
        // More than one region lays the canvas out as a sheet of named regions, each exporting as its own image.
        const sheet = regions > 1 ? regionSheet(regions, width, height) : null;
        const blank = createCanvas(sheet?.width ?? width, sheet?.height ?? height);
        const made = {
          ...blank,
          background: opaque ? "#ffffff" : null,
          ...(sheet ? { regions: sheet.regions } : {}),
          // What the canvas is for becomes the kind its regions export as, so an export says so without more work.
          ...(kind ? { export: { ...blank.export, defaultKind: kind } } : {}),
        };
        doc.addCanvas(made, canvasName);
        workspace.selectCanvas(made.id);
        // A canvas made with regions opens on the first of them, so the regions list reads from the top.
        if (sheet?.regions[0]) editing.selectRegion(editing.store.getState().focused, sheet.regions[0].id);
      }}
      onClose={onClose}
    />
  );
}
