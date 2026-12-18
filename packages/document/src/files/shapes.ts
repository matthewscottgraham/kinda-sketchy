// How a project, its canvases and layers become JSON and back. Objects are in kinds.ts.
// Fields are always written in the order listed here, and anything left at its usual value is left out.
import { isId } from "../ids";
import type { Canvas, CanvasEntry, Guide, Layer, Project } from "../types";
import { extraOf, field, fine, is, isRecord, px, ShapeError, type Json } from "./values";

export { objectFrom, objectTo } from "./kinds";
export { isRecord, ShapeError, type Json } from "./values";

const LAYER = ["id", "name", "visible", "locked", "opacity"];
const layerTo = (l: Layer): Json => ({
  id: l.id,
  name: l.name,
  visible: l.visible ? undefined : false,
  locked: l.locked || undefined,
  opacity: l.opacity === 1 ? undefined : fine(l.opacity),
  ...l.extra,
});
const layerFrom = (json: unknown): Layer => {
  if (!isRecord(json)) throw new ShapeError('"layers" is not valid');
  return {
    id: field(json, "id", isId),
    name: field(json, "name", is.text),
    visible: field(json, "visible", is.flag, true),
    locked: field(json, "locked", is.flag, false),
    opacity: field(json, "opacity", is.share, 1),
    objects: [],
    ...extraOf(json, LAYER),
  };
};

const guideFrom = (json: unknown): Guide => {
  if (!isRecord(json)) throw new ShapeError('"guides" is not valid');
  return {
    id: field(json, "id", isId),
    axis: field(json, "axis", (v): v is "x" | "y" => v === "x" || v === "y"),
    at: field(json, "at", is.number),
  };
};

export const canvasTo = (c: Canvas): Json => ({
  id: c.id,
  width: px(c.width),
  height: px(c.height),
  background: c.background,
  layers: c.layers.map(layerTo),
  guides: c.guides.length ? c.guides.map((g) => ({ id: g.id, axis: g.axis, at: px(g.at) })) : undefined,
  ...c.extra,
});
/** A canvas whose layers are still empty. Their objects are in files of their own. */
export const canvasFrom = (json: Json): Canvas => ({
  id: field(json, "id", isId),
  width: field(json, "width", is.size),
  height: field(json, "height", is.size),
  background: json.background === null ? null : field(json, "background", is.color, "#ffffff"),
  layers: field(json, "layers", is.list).map(layerFrom),
  guides: field(json, "guides", is.list, []).map(guideFrom),
  ...extraOf(json, ["id", "width", "height", "background", "layers", "guides"]),
});

export const projectTo = (p: Project, version: number): Json => ({
  version,
  id: p.id,
  name: p.name,
  colorSpace: p.colorSpace,
  canvases: p.canvases.map((c) => ({ id: c.id, name: c.name, ...c.extra })),
  ...p.extra,
});
export const projectFrom = (json: Json): Project => ({
  id: field(json, "id", isId),
  name: field(json, "name", is.text),
  colorSpace: field(json, "colorSpace", (v): v is "srgb" => v === "srgb"),
  canvases: field(json, "canvases", is.list).map((c): CanvasEntry => {
    if (!isRecord(c)) throw new ShapeError('"canvases" is not valid');
    return { id: field(c, "id", isId), name: field(c, "name", is.text), ...extraOf(c, ["id", "name"]) };
  }),
  ...extraOf(json, ["version", "id", "name", "colorSpace", "canvases"]),
});
