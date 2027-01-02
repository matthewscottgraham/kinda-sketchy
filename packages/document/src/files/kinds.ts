// How each type of object becomes JSON and back. A new type of object is a new entry here, and nothing else changes.
import { isId } from "../ids";
import type {
  BrushSettings,
  Extra,
  Id,
  Mirror,
  Fill,
  Gradient,
  Group,
  KnownObject,
  Paint,
  PathNode,
  SceneObject,
  StrokeNode,
  TextAlign,
  TextFont,
} from "../types";
import { IDENTITY } from "../types";
import {
  compositingFrom,
  compositingTo,
  effectsFrom,
  effectsTo,
  exact,
  extraOf,
  field,
  fine,
  is,
  px,
  ShapeError,
  type Json,
} from "./values";

type Base = Pick<
  KnownObject,
  | "id"
  | "name"
  | "mirror"
  | "transform"
  | "opacity"
  | "visible"
  | "locked"
  | "blend"
  | "clip"
  | "mask"
  | "effects"
  | "extra"
>;

interface Kind<T extends KnownObject> {
  /** Fields of its own, in the order they are written. */
  fields: readonly string[];
  write(o: T): Json;
  read(json: Json, base: Base): T;
}

const BASE = [
  "id",
  "type",
  "in",
  "name",
  "mirror",
  "transform",
  "opacity",
  "visible",
  "locked",
  "blend",
  "clip",
  "mask",
  "effects",
];

/** A copy made by symmetry is written as the set it belongs to and its place in it. */
const mirrorTo = (m: Mirror | undefined) => (m ? [m.set, m.at] : undefined);
const isMirror = (v: unknown): v is [Id, number] =>
  is.list(v) && v.length === 2 && isId(v[0]) && is.number(v[1]) && Number.isInteger(v[1]) && v[1] >= 0;

const PAINT = ["fill", "stroke", "strokeWidth"];
/** A gradient is written as its kind, two points and a list of [place, colour] stops. */
const fillTo = (f: Fill) =>
  typeof f === "string"
    ? f
    : {
        kind: f.kind,
        from: [px(f.from.x), px(f.from.y)],
        to: [px(f.to.x), px(f.to.y)],
        stops: f.stops.map((s) => [fine(s.at), s.colour]),
      };
/** Names the app gives pictures it copies in: nothing that could reach outside the references folder. */
export const isReferenceFile = (v: unknown): v is string =>
  typeof v === "string" && v.length <= 120 && /^[a-z0-9][a-z0-9.-]*\.(png|jpg)$/.test(v) && !v.includes("..");
const isPoint = (v: unknown): v is [number, number] => is.list(v) && v.length === 2 && v.every(is.number);
const isStop = (v: unknown): v is [number, string] => is.list(v) && v.length === 2 && is.share(v[0]) && is.color(v[1]);
function fillFrom(v: unknown): Fill {
  if (is.color(v)) return v;
  if (!is.record(v)) throw new ShapeError('"fill" is not valid');
  const [fx, fy] = field(v, "from", isPoint);
  const [tx, ty] = field(v, "to", isPoint);
  const stops = field(v, "stops", is.list);
  if (stops.length < 2 || !stops.every(isStop)) throw new ShapeError('"fill" has gradient stops that are not valid');
  return {
    kind: field(v, "kind", (k): k is Gradient["kind"] => k === "linear" || k === "radial"),
    from: { x: fx, y: fy },
    to: { x: tx, y: ty },
    stops: stops.map(([at, colour]) => ({ at, colour })).sort((a, b) => a.at - b.at),
  };
}

const TEXT = ["text", "font", "size", "lineHeight", "letterSpacing", "align", "width", "height", ...PAINT];
/** A font is written as its family, weight and whether it slants. */
const isFont = (v: unknown): v is [string, number, (boolean | null)?] =>
  is.list(v) &&
  v.length >= 2 &&
  v.length <= 3 &&
  is.text(v[0]) &&
  is.number(v[1]) &&
  // A file written before this was tightened up holds null in place of the slant.
  (v[2] === undefined || v[2] === null || is.flag(v[2]));
const fontFrom = ([family, weight, italic]: [string, number, (boolean | null)?]): TextFont => ({
  family,
  weight: Math.min(1000, Math.max(100, Math.round(weight))),
  italic: italic === true,
});
const isAlign = (v: unknown): v is TextAlign => v === "left" || v === "centre" || v === "right";

const paintTo = (p: Paint): Json => ({
  fill: p.fill === null ? undefined : fillTo(p.fill),
  stroke: p.stroke ?? undefined,
  strokeWidth: p.strokeWidth === 1 ? undefined : fine(p.strokeWidth),
});
/** A missing fill or stroke means none. */
const paintFrom = (json: Json): Paint => ({
  fill: json.fill === undefined ? null : fillFrom(json.fill),
  stroke: json.stroke === undefined ? null : field(json, "stroke", is.color),
  strokeWidth: field(json, "strokeWidth", is.size, 1),
});
const box = (json: Json) => ({ width: field(json, "width", is.size), height: field(json, "height", is.size) });

/**
 * Nodes are the bulk of a stroke, so each is a plain row of numbers in this order. A ninth number is the
 * opacity, left off where the point is as solid as the brush, which is nearly always.
 */
const NODE = ["x", "y", "inX", "inY", "outX", "outY", "pressure", "width"] as const;
const nodeTo = (n: StrokeNode) => {
  const row = NODE.map((k, i) => (i < 6 ? px(n[k]) : fine(n[k])));
  return n.opacity === undefined || n.opacity >= 1 ? row : [...row, fine(n.opacity)];
};
function nodeFrom(row: unknown): StrokeNode {
  const faint = is.list(row) && row.length === NODE.length + 1;
  if (!is.list(row) || (row.length !== NODE.length && !faint) || !row.every(is.number))
    throw new ShapeError('"nodes" is not valid');
  const [x, y, inX, inY, outX, outY, pressure, width, opacity] = row as number[];
  const node = { x: x!, y: y!, inX: inX!, inY: inY!, outX: outX!, outY: outY!, pressure: pressure!, width: width! };
  if (!faint) return node;
  if (!(opacity! >= 0 && opacity! <= 1)) throw new ShapeError('"nodes" is not valid');
  return { ...node, opacity: opacity! };
}
/** Outline points are written the same way, without pressure and width. */
const POINT = ["x", "y", "inX", "inY", "outX", "outY"] as const;
const pointTo = (n: PathNode) => POINT.map((k) => px(n[k]));
function pointFrom(row: unknown): PathNode {
  if (!is.list(row) || row.length !== POINT.length || !row.every(is.number))
    throw new ShapeError('"nodes" is not valid');
  const [x, y, inX, inY, outX, outY] = row as number[];
  return { x: x!, y: y!, inX: inX!, inY: inY!, outX: outX!, outY: outY! };
}

const isBlunt = (v: unknown): v is [boolean, boolean] =>
  Array.isArray(v) && v.length === 2 && v.every((b) => typeof b === "boolean");
const BRUSH = ["id", "kind", "size", "pressure", "taper", "opacity"];
const isKind = (v: unknown): v is BrushSettings["kind"] => v === "ink" || v === "pencil" || v === "colour";
const brushTo = (b: BrushSettings): Json => ({
  id: b.id,
  kind: b.kind,
  size: fine(b.size),
  pressure: fine(b.pressure),
  taper: fine(b.taper),
  opacity: b.opacity === 1 ? undefined : fine(b.opacity),
  ...b.extra,
});
const brushFrom = (json: Json): BrushSettings => ({
  id: field(json, "id", is.text),
  kind: field(json, "kind", isKind),
  size: field(json, "size", is.size),
  pressure: field(json, "pressure", is.share),
  taper: field(json, "taper", is.share),
  opacity: field(json, "opacity", is.share, 1),
  ...extraOf(json, BRUSH),
});

type Kinds = { [K in KnownObject["type"]]: Kind<Extract<KnownObject, { type: K }>> };

const KINDS: Kinds = {
  group: {
    fields: [],
    write: () => ({}),
    read: (_, base): Group => ({ type: "group", ...base, children: [] }),
  },
  stroke: {
    fields: ["color", "brush", "seed", "start", "blunt", "nodes"],
    write: (o) => ({
      color: o.color,
      brush: brushTo(o.brush),
      seed: o.seed,
      start: o.start ? px(o.start) : undefined,
      blunt: o.blunt[0] || o.blunt[1] ? o.blunt : undefined,
      nodes: o.nodes.map(nodeTo),
    }),
    read: (json, base) => ({
      type: "stroke",
      ...base,
      color: field(json, "color", is.color),
      brush: brushFrom(field(json, "brush", is.record)),
      seed: field(json, "seed", is.number),
      start: field(json, "start", is.positive, 0),
      blunt: field(json, "blunt", isBlunt, [false, false] as const),
      nodes: field(json, "nodes", is.list).map(nodeFrom),
    }),
  },
  rect: {
    fields: ["width", "height", "radius", ...PAINT],
    write: (o) => ({
      width: px(o.width),
      height: px(o.height),
      radius: o.radius ? px(o.radius) : undefined,
      ...paintTo(o),
    }),
    read: (json, base) => ({
      type: "rect",
      ...base,
      ...box(json),
      radius: field(json, "radius", is.positive, 0),
      ...paintFrom(json),
    }),
  },
  ellipse: {
    fields: ["width", "height", ...PAINT],
    write: (o) => ({ width: px(o.width), height: px(o.height), ...paintTo(o) }),
    read: (json, base) => ({ type: "ellipse", ...base, ...box(json), ...paintFrom(json) }),
  },
  polygon: {
    fields: ["width", "height", "sides", ...PAINT],
    write: (o) => ({ width: px(o.width), height: px(o.height), sides: o.sides, ...paintTo(o) }),
    read: (json, base) => ({
      type: "polygon",
      ...base,
      ...box(json),
      sides: field(
        json,
        "sides",
        (v): v is number => Number.isInteger(v) && (v as number) >= 3 && (v as number) <= 100,
      ),
      ...paintFrom(json),
    }),
  },
  path: {
    fields: ["closed", "nodes", "holes", ...PAINT],
    write: (o) => ({
      closed: o.closed || undefined,
      nodes: o.nodes.map(pointTo),
      holes: o.holes.length ? o.holes.map((h) => h.map(pointTo)) : undefined,
      ...paintTo(o),
    }),
    read: (json, base) => ({
      type: "path",
      ...base,
      closed: field(json, "closed", is.flag, false),
      nodes: field(json, "nodes", is.list).map(pointFrom),
      holes: field(json, "holes", is.list, []).map((h) => {
        if (!Array.isArray(h)) throw new ShapeError('"holes" is not valid');
        return h.map(pointFrom);
      }),
      ...paintFrom(json),
    }),
  },
  text: {
    fields: TEXT,
    write: (o) => ({
      text: o.text,
      // An upright font leaves the slant out: a list cannot hold a hole, so undefined would be written as null.
      font: o.font.italic ? [o.font.family, o.font.weight, true] : [o.font.family, o.font.weight],
      size: fine(o.size),
      lineHeight: o.lineHeight === 1 ? undefined : fine(o.lineHeight),
      letterSpacing: o.letterSpacing === 0 ? undefined : fine(o.letterSpacing),
      align: o.align === "left" ? undefined : o.align,
      width: px(o.width),
      height: px(o.height),
      ...paintTo(o),
    }),
    read: (json, base) => ({
      type: "text",
      ...base,
      text: field(json, "text", is.text),
      font: fontFrom(field(json, "font", isFont)),
      size: field(json, "size", is.size),
      lineHeight: field(json, "lineHeight", is.size, 1),
      letterSpacing: field(json, "letterSpacing", is.number, 0),
      align: field(json, "align", isAlign, "left"),
      ...box(json),
      ...paintFrom(json),
    }),
  },
  reference: {
    fields: ["file", "width", "height"],
    write: (o) => ({ file: o.file, width: o.width, height: o.height }),
    read: (json, base) => ({ type: "reference", ...base, file: field(json, "file", isReferenceFile), ...box(json) }),
  },
  line: {
    fields: ["x1", "y1", "x2", "y2", "stroke", "strokeWidth"],
    write: (o) => ({
      x1: px(o.x1),
      y1: px(o.y1),
      x2: px(o.x2),
      y2: px(o.y2),
      stroke: o.stroke,
      strokeWidth: fine(o.strokeWidth),
    }),
    read: (json, base) => ({
      type: "line",
      ...base,
      x1: field(json, "x1", is.number),
      y1: field(json, "y1", is.number),
      x2: field(json, "x2", is.number),
      y2: field(json, "y2", is.number),
      stroke: field(json, "stroke", is.color),
      strokeWidth: field(json, "strokeWidth", is.size),
    }),
  },
};

const kindOf = (type: string): Kind<KnownObject> | undefined =>
  Object.hasOwn(KINDS, type) ? (KINDS[type as KnownObject["type"]] as Kind<KnownObject>) : undefined;

/** One object, without its children. `in` says which group it belongs to. */
export function objectTo(o: SceneObject, parent?: string): Json {
  if (o.type === "unknown") return { id: o.id, type: o.originalType, in: parent, ...o.extra };
  return {
    id: o.id,
    type: o.type,
    in: parent,
    name: o.name,
    mirror: mirrorTo(o.mirror),
    transform: o.transform.every((v, i) => v === IDENTITY[i]) ? undefined : o.transform.map(exact),
    opacity: o.opacity === 1 ? undefined : fine(o.opacity),
    visible: o.visible ? undefined : false,
    locked: o.locked || undefined,
    ...compositingTo(o),
    ...effectsTo(o.effects),
    ...kindOf(o.type)!.write(o),
    ...o.extra,
  };
}

const mirrorFrom = ([set, at]: [Id, number]): Mirror => ({ set, at });

export function objectFrom(json: Json): SceneObject {
  const type = field(json, "type", is.text);
  const kind = kindOf(type);
  if (!kind) {
    const extra: Extra = extraOf(json, ["id", "type", "in"]).extra ?? {};
    return { type: "unknown", id: field(json, "id", isId), originalType: type, extra };
  }
  const base: Base = {
    id: field(json, "id", isId),
    ...(json.name === undefined ? {} : { name: field(json, "name", is.text) }),
    ...(json.mirror === undefined ? {} : { mirror: mirrorFrom(field(json, "mirror", isMirror)) }),
    transform: field(json, "transform", is.matrix, IDENTITY),
    opacity: field(json, "opacity", is.share, 1),
    visible: field(json, "visible", is.flag, true),
    locked: field(json, "locked", is.flag, false),
    ...compositingFrom(json),
    ...effectsFrom(json),
    ...extraOf(json, [...BASE, ...kind.fields]),
  };
  return kind.read(json, base);
}
