// Whether new objects can go into the layer chosen for them, and why not.
import type { Id, Placement } from "@kinda-sketchy/document";
import type { OpenProject } from "../project/workspace";
import type { Editing, ShownFrame } from "./editing";
import { framePlace } from "./frames";

/** Why a new shape cannot go where it would go. */
export function layerProblem(
  project: OpenProject,
  editing: Editing,
  canvas: Id,
  frame: ShownFrame | null = editing.current().frame,
): Placement | { problem: string } {
  if (project.readOnly !== null) return { problem: "This project is read-only." };
  const c = project.state.canvases[canvas];
  const id = c && editing.layerOf(c);
  const layer = c?.layers.find((l) => l.id === id);
  if (!layer) return { problem: "Add a layer to draw on." };
  if (!layer.visible) return { problem: `${layer.name} is hidden. Show it to draw on it.` };
  if (layer.locked) return { problem: `${layer.name} is locked. Unlock it to draw on it.` };
  // While a frame drawn in place is shown, new artwork goes into that frame.
  const place = framePlace(c!, frame, layer.id);
  return place ? { id: layer.id, frame: place } : { id: layer.id };
}
