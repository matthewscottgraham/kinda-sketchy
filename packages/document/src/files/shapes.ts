// How each part of a project becomes JSON and back. Fields are always written in the order listed here,
// and anything left at its usual value is left out.
import { isId } from "../ids";
import {
  IDENTITY,
  type BrushSettings,
  type Canvas,
  type CanvasEntry,
  type Extra,
  type Group,
  type Layer,
  type Matrix,
  type Project,
  type SceneObject,
  type Stroke,
  type StrokeNode,
} from "../types";

export type Json = Record<string, unknown>;

/** A value is missing or is not what it should be. The message is shown to the user. */
export class ShapeError extends Error {}

export const isRecord = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

function field<T>(json: Json, name: string, is: (v: unknown) => v is T, usual?: T): T {
  const value = json[name];
  if (value === undefined && usual !== undefined) return usual;
  if (!is(value)) throw new ShapeError(value === undefined ? `"${name}" is missing` : `"${name}" is not valid`);
  return value;
}
const text = (v: unknown): v is string => typeof v === "string";
const flag = (v: unknown): v is boolean => typeof v === "boolean";
const number = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const size = (v: unknown): v is number => number(v) && v > 0;
const share = (v: unknown): v is number => number(v) && v >= 0 && v <= 1;
const record = (v: unknown): v is Json => isRecord(v);
const list = (v: unknown): v is unknown[] => Array.isArray(v);
const matrix = (v: unknown): v is Matrix => list(v) && v.length === 6 && v.every(number);
const color = (v: unknown): v is string => text(v) && /^#[0-9a-f]{6}$/.test(v);

const rounder = (places: number) => {
  const scale = 10 ** places;
  return (v: number) => Math.round(v * scale) / scale || 0; // never -0
};
const px = rounder(2);
const fine = rounder(3);
const exact = rounder(6);

/** The fields not in `known`, or nothing. */
function extraOf(json: Json, known: readonly string[]): { extra?: Extra } {
  const names = Object.keys(json).filter((k) => !known.includes(k));
  return names.length ? { extra: Object.fromEntries(names.sort().map((k) => [k, json[k]])) } : {};
}

const BASE = ["id", "type", "in", "name", "transform", "opacity"];
const baseFrom = (json: Json, known: string[]) => ({
  id: field(json, "id", isId),
  ...(json.name === undefined ? {} : { name: field(json, "name", text) }),
  transform: field(json, "transform", matrix, IDENTITY),
  opacity: field(json, "opacity", share, 1),
  ...extraOf(json, [...BASE, ...known]),
});
const baseTo = (o: Group | Stroke, parent?: string): Json => ({
  id: o.id,
  type: o.type,
  in: parent,
  name: o.name,
  transform: o.transform.every((v, i) => v === IDENTITY[i]) ? undefined : o.transform.map(exact),
  opacity: o.opacity === 1 ? undefined : fine(o.opacity),
});

/** Nodes are the bulk of a file, so each is a plain row of numbers in this order. */
const NODE = ["x", "y", "inX", "inY", "outX", "outY", "pressure", "width"] as const;
const nodeTo = (n: StrokeNode) => NODE.map((k, i) => (i < 6 ? px(n[k]) : fine(n[k])));
function nodeFrom(row: unknown): StrokeNode {
  if (!list(row) || row.length !== NODE.length || !row.every(number)) throw new ShapeError('"nodes" is not valid');
  const [x, y, inX, inY, outX, outY, pressure, width] = row as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  return { x, y, inX, inY, outX, outY, pressure, width };
}

const brushFrom = (json: Json): BrushSettings => ({
  id: field(json, "id", text),
  size: field(json, "size", size),
  ...extraOf(json, ["id", "size"]),
});

/** One object, without its children. `in` says which group it belongs to. */
export function objectTo(o: SceneObject, parent?: string): Json {
  switch (o.type) {
    case "unknown":
      return { id: o.id, type: o.originalType, in: parent, ...o.extra };
    case "group":
      return { ...baseTo(o, parent), ...o.extra };
    case "stroke":
      return {
        ...baseTo(o, parent),
        color: o.color,
        brush: { id: o.brush.id, size: fine(o.brush.size), ...o.brush.extra },
        seed: o.seed,
        nodes: o.nodes.map(nodeTo),
        ...o.extra,
      };
  }
}

export function objectFrom(json: Json): SceneObject {
  const type = field(json, "type", text);
  switch (type) {
    case "group":
      return { type, ...baseFrom(json, []), children: [] };
    case "stroke":
      return {
        type,
        ...baseFrom(json, ["color", "brush", "seed", "nodes"]),
        color: field(json, "color", color),
        brush: brushFrom(field(json, "brush", record)),
        seed: field(json, "seed", number),
        nodes: field(json, "nodes", list).map(nodeFrom),
      };
    default:
      return {
        type: "unknown",
        id: field(json, "id", isId),
        originalType: type,
        extra: extraOf(json, ["id", "type", "in"]).extra ?? {},
      };
  }
}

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
    name: field(json, "name", text),
    visible: field(json, "visible", flag, true),
    locked: field(json, "locked", flag, false),
    opacity: field(json, "opacity", share, 1),
    objects: [],
    ...extraOf(json, LAYER),
  };
};

export const canvasTo = (c: Canvas): Json => ({
  id: c.id,
  width: px(c.width),
  height: px(c.height),
  layers: c.layers.map(layerTo),
  ...c.extra,
});
/** A canvas whose layers are still empty. Their objects are in files of their own. */
export const canvasFrom = (json: Json): Canvas => ({
  id: field(json, "id", isId),
  width: field(json, "width", size),
  height: field(json, "height", size),
  layers: field(json, "layers", list).map(layerFrom),
  ...extraOf(json, ["id", "width", "height", "layers"]),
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
  name: field(json, "name", text),
  colorSpace: field(json, "colorSpace", (v): v is "srgb" => v === "srgb"),
  canvases: field(json, "canvases", list).map((c): CanvasEntry => {
    if (!isRecord(c)) throw new ShapeError('"canvases" is not valid');
    return { id: field(c, "id", isId), name: field(c, "name", text), ...extraOf(c, ["id", "name"]) };
  }),
  ...extraOf(json, ["version", "id", "name", "colorSpace", "canvases"]),
});
