// The New Canvas dialog, wired up to make the canvas. The menu bar opens it for the project; the canvas panel
// opens it for a group, and then the canvas is made in that group.
import {
  createCanvas,
  newSequenceFromRegions,
  regionGrid,
  regionRows,
  type Id,
  type Region,
  type Sequence,
} from "@kinda-sketchy/document";
import type { Editing } from "../canvas/editing";
import { NewCanvasDialog, type NewCanvasLayout } from "./NewCanvasDialog";
import type { OpenProject, Workspace } from "./workspace";

interface Props {
  project: OpenProject;
  workspace: Workspace;
  editing: Editing;
  /** The group the new canvas goes into. Left out, it is listed in no group. */
  group?: Id;
  onClose: () => void;
}

/**
 * The canvas a layout makes: its size, its regions and, where the layout says, a sequence over each row. The rows
 * are what a character's views and states come out as, so each one animates without anything else being done.
 */
function laidOut(
  layout: NewCanvasLayout,
  width: number,
  height: number,
): { width: number; height: number; regions: Region[]; sequences: Sequence[] } {
  if (layout.shape === "grid") return { ...regionGrid(layout.names, width, height), sequences: [] };
  const sheet = regionRows(layout.rows, width, height);
  const sequences = layout.sequences
    ? sheet.rows.map(
        (row) =>
          newSequenceFromRegions(
            row.name,
            row.regions.map((r) => r.id),
          ).sequence,
      )
    : [];
  return { width: sheet.width, height: sheet.height, regions: sheet.regions, sequences };
}

export function CreateCanvasDialog({ project: { doc, state }, workspace, editing, group, onClose }: Props) {
  const { canvases } = state.project;
  const taken = new Set(canvases.map((c) => c.name));
  let number = canvases.length + 1;
  while (taken.has(`Canvas ${number}`)) number++;
  return (
    <NewCanvasDialog
      suggestedName={`Canvas ${number}`}
      onCreate={({ name: canvasName, width, height, opaque, kind, layout }) => {
        const sheet = laidOut(layout, width, height);
        const blank = createCanvas(sheet.width, sheet.height);
        const made = {
          ...blank,
          background: opaque ? "#ffffff" : null,
          regions: sheet.regions,
          sequences: sheet.sequences,
          // What the canvas is for becomes the kind its regions export as, so an export says so without more work.
          ...(kind ? { export: { ...blank.export, defaultKind: kind } } : {}),
        };
        doc.addCanvas(made, canvasName, group);
        workspace.selectCanvas(made.id);
        // The canvas opens on its first region, so the regions list reads from the top.
        if (sheet.regions[0]) editing.selectRegion(editing.store.getState().focused, sheet.regions[0].id);
      }}
      onClose={onClose}
    />
  );
}
