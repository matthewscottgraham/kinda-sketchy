// Whether new objects can go into the layer chosen for them, and why not.
import type { Id } from "@kinda-sketchy/document";
import type { OpenProject } from "../project/workspace";
import type { Editing } from "./editing";

/** Why a new shape cannot go where it would go. */
export function layerProblem(project: OpenProject, editing: Editing, canvas: Id): { id: Id } | { problem: string } {
  if (project.readOnly !== null) return { problem: "This project is read-only." };
  const c = project.state.canvases[canvas];
  const id = c && editing.layerOf(c);
  const layer = c?.layers.find((l) => l.id === id);
  if (!layer) return { problem: "Add a layer to draw on." };
  if (!layer.visible) return { problem: `${layer.name} is hidden. Show it to draw on it.` };
  if (layer.locked) return { problem: `${layer.name} is locked. Unlock it to draw on it.` };
  return { id: layer.id };
}
