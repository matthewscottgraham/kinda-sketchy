// The changes that can be made to a project and to a canvas.
import type { Draft } from "immer";
import type { Edit } from "./history";
import type { Canvas, CanvasEntry, Id, Layer, Project, SceneObject } from "./types";

const find = <T extends { id: Id }>(list: T[], id: Id): T => {
  const item = list.find((x) => x.id === id);
  if (!item) throw new Error(`Nothing here has the ID ${id}`);
  return item;
};
const cutOut = <T extends { id: Id }>(list: T[], id: Id) => list.splice(list.indexOf(find(list, id)), 1)[0]!;

export const renameProject = (name: string): Edit<Project> => ({
  label: "Rename Project",
  change: (p) => void (p.name = name),
});
export const listCanvas = (entry: CanvasEntry): Edit<Project> => ({
  label: "Add Canvas",
  change: (p) => void p.canvases.push(entry as Draft<CanvasEntry>),
});
export const renameCanvas = (id: Id, name: string): Edit<Project> => ({
  label: "Rename Canvas",
  change: (p) => void (find(p.canvases, id).name = name),
});
export const moveCanvas = (id: Id, to: number): Edit<Project> => ({
  label: "Move Canvas",
  change: (p) => {
    const from = p.canvases.findIndex((c) => c.id === id);
    if (from !== to) p.canvases.splice(to, 0, cutOut(p.canvases, id));
  },
});
export const deleteCanvas = (id: Id): Edit<Project> => ({
  label: "Delete Canvas",
  change: (p) => void cutOut(p.canvases, id),
});

export const addLayer = (layer: Layer): Edit<Canvas> => ({
  label: "Add Layer",
  change: (c) => void c.layers.push(layer as Draft<Layer>),
});
export const addObject = (layerId: Id, object: SceneObject): Edit<Canvas> => ({
  label: object.type === "stroke" ? "Draw Stroke" : "Add Object",
  change: (c) => void find(c.layers, layerId).objects.push(object as Draft<SceneObject>),
});
