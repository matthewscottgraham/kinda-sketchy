// How a project, its canvases and layers become JSON and back. Objects are in kinds.ts.
// Fields are always written in the order listed here, and anything left at its usual value is left out.
import { isId } from "../ids";
import type { Canvas, CanvasEntry, Guide, Id, Layer, Palette, PaletteGroup, Project, Swatch } from "../types";
import {
  compositingFrom,
  compositingTo,
  extraOf,
  field,
  fine,
  is,
  isRecord,
  px,
  ShapeError,
  type Json,
} from "./values";

export { objectFrom, objectTo } from "./kinds";
export { isRecord, ShapeError, type Json } from "./values";

const LAYER = ["id", "name", "visible", "locked", "opacity", "blend", "clip"];
const layerTo = (l: Layer): Json => ({
  id: l.id,
  name: l.name,
  visible: l.visible ? undefined : false,
  locked: l.locked || undefined,
  opacity: l.opacity === 1 ? undefined : fine(l.opacity),
  ...compositingTo(l),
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
    ...compositingFrom(json),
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
  palettes: p.palettes.length ? p.palettes.map((x) => x.id) : undefined,
  ...p.extra,
});
/** A project with its palettes still to read. They are in files of their own, in the order of `palettes`. */
export const projectFrom = (json: Json): Project & { paletteIds: readonly Id[] } => ({
  id: field(json, "id", isId),
  name: field(json, "name", is.text),
  colorSpace: field(json, "colorSpace", (v): v is "srgb" => v === "srgb"),
  canvases: field(json, "canvases", is.list).map((c): CanvasEntry => {
    if (!isRecord(c)) throw new ShapeError('"canvases" is not valid');
    return { id: field(c, "id", isId), name: field(c, "name", is.text), ...extraOf(c, ["id", "name"]) };
  }),
  palettes: [],
  paletteIds: field(json, "palettes", (v): v is Id[] => Array.isArray(v) && v.every(isId), []),
  ...extraOf(json, ["version", "id", "name", "colorSpace", "canvases", "palettes"]),
});

const swatchTo = (s: Swatch) => (s.name === undefined ? [s.colour] : [s.colour, s.name]);
function swatchFrom(row: unknown): Swatch {
  if (!Array.isArray(row) || !is.color(row[0]) || row.length > 2 || (row.length === 2 && !is.text(row[1])))
    throw new ShapeError('"swatches" is not valid');
  return row.length === 2 ? { colour: row[0], name: row[1] as string } : { colour: row[0] };
}

/** Each group is one line, with its swatches as [colour] or [colour, name]. */
export const paletteTo = (p: Palette): Json => ({
  id: p.id,
  name: p.name,
  groups: p.groups.map((g) => ({ id: g.id, name: g.name, swatches: g.swatches.map(swatchTo) })),
  ...p.extra,
});
export const paletteFrom = (json: Json): Palette => ({
  id: field(json, "id", isId),
  name: field(json, "name", is.text),
  groups: field(json, "groups", is.list).map((g): PaletteGroup => {
    if (!isRecord(g)) throw new ShapeError('"groups" is not valid');
    return {
      id: field(g, "id", isId),
      name: field(g, "name", is.text),
      swatches: field(g, "swatches", is.list).map(swatchFrom),
    };
  }),
  ...extraOf(json, ["id", "name", "groups"]),
});
