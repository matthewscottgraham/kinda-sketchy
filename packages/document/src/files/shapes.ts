// How a project, its canvases and layers become JSON and back. Objects are in kinds.ts.
// Fields are always written in the order listed here, and anything left at its usual value is left out.
import { isId } from "../ids";
import { guideAngle } from "../types";
import {
  ASSET_KINDS,
  DEFAULT_EXPORT,
  DEFAULT_FPS,
  DEFAULT_PERSPECTIVE_OPACITY,
  DEFAULT_RAYS,
  DEFAULT_WAYS,
  RAYS_MAX,
  RAYS_MIN,
  SYMMETRY_KINDS,
  WAYS_MAX,
  WAYS_MIN,
  type AssetKind,
  type Canvas,
  type CanvasEntry,
  type CanvasGroup,
  type ExportSettings,
  type Guide,
  type Id,
  type Layer,
  type Palette,
  type PaletteGroup,
  type Perspective,
  type Symmetry,
  type SymmetryKind,
  type Project,
  type Region,
  type Sequence,
  type SequenceFrame,
  type Swatch,
} from "../types";
import {
  compositingFrom,
  compositingTo,
  effectsFrom,
  effectsTo,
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

const LAYER = ["id", "name", "visible", "locked", "opacity", "blend", "clip", "mask", "effects"];
const layerTo = (l: Layer): Json => ({
  id: l.id,
  name: l.name,
  visible: l.visible ? undefined : false,
  locked: l.locked || undefined,
  opacity: l.opacity === 1 ? undefined : fine(l.opacity),
  ...compositingTo(l),
  ...effectsTo(l.effects),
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
    ...effectsFrom(json),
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
    ...(json.angle === undefined ? {} : { angle: guideAngle(field(json, "angle", is.number)) }),
  };
};

const PERSPECTIVE = ["horizon", "points", "rays", "opacity", "snap", "locked"];
/**
 * A point is [id, x] on the horizon, or [id, x, y] away from it. A colour follows as a fourth item, with
 * `null` standing in for the height of a point still on the horizon.
 */
const vanishingTo = (v: Perspective["points"][number]) => {
  const place = v.y === undefined ? [v.id, px(v.x)] : [v.id, px(v.x), px(v.y)];
  return v.colour === undefined ? place : [v.id, px(v.x), v.y === undefined ? null : px(v.y), v.colour];
};
const isRays = (v: unknown): v is number =>
  Number.isInteger(v) && (v as number) >= RAYS_MIN && (v as number) <= RAYS_MAX;
const perspectiveTo = (p: Perspective | null): Json | undefined =>
  p === null
    ? undefined
    : {
        horizon: px(p.horizon),
        points: p.points.map(vanishingTo),
        rays: p.rays,
        opacity: p.opacity === DEFAULT_PERSPECTIVE_OPACITY ? undefined : fine(p.opacity),
        snap: p.snap ? undefined : false,
        locked: p.locked || undefined,
        ...p.extra,
      };
const vanishingFrom = (row: unknown): Perspective["points"][number] => {
  const wrong = () => new ShapeError('"perspective" has a point that is not valid');
  if (!is.list(row) || row.length < 2 || row.length > 4 || !isId(row[0])) throw wrong();
  const [id, x, y, colour] = row as [string, unknown, unknown, unknown];
  if (!is.number(x)) throw wrong();
  if (y !== undefined && y !== null && !is.number(y)) throw wrong();
  if (colour !== undefined && !is.color(colour)) throw wrong();
  return {
    id,
    x,
    ...(y === undefined || y === null ? {} : { y }),
    ...(colour === undefined ? {} : { colour }),
  };
};
const perspectiveFrom = (json: unknown): Perspective | null => {
  if (json === undefined || json === null) return null;
  if (!isRecord(json)) throw new ShapeError('"perspective" is not valid');
  const points = field(json, "points", is.list);
  if (!points.length || points.length > 3) throw new ShapeError('"perspective" needs one to three points');
  return {
    horizon: field(json, "horizon", is.number),
    points: points.map(vanishingFrom),
    rays: field(json, "rays", isRays, DEFAULT_RAYS),
    opacity: field(json, "opacity", is.share, DEFAULT_PERSPECTIVE_OPACITY),
    snap: field(json, "snap", is.flag, true),
    locked: field(json, "locked", is.flag, false),
    ...extraOf(json, PERSPECTIVE),
  };
};

const SYMMETRY = ["kind", "x", "y", "ways"];
const isSymmetryKind = (v: unknown): v is SymmetryKind => SYMMETRY_KINDS.includes(v as SymmetryKind);
const isWays = (v: unknown): v is number =>
  Number.isInteger(v) && (v as number) >= WAYS_MIN && (v as number) <= WAYS_MAX;
const symmetryTo = (s: Symmetry | null): Json | undefined =>
  s === null
    ? undefined
    : { kind: s.kind, x: px(s.x), y: px(s.y), ways: s.kind === "radial" ? s.ways : undefined, ...s.extra };
const symmetryFrom = (json: unknown): Symmetry | null => {
  if (json === undefined || json === null) return null;
  if (!isRecord(json)) throw new ShapeError('"symmetry" is not valid');
  return {
    kind: field(json, "kind", isSymmetryKind),
    x: field(json, "x", is.number),
    y: field(json, "y", is.number),
    ways: field(json, "ways", isWays, DEFAULT_WAYS),
    ...extraOf(json, SYMMETRY),
  };
};

const REGION = [
  "id",
  "name",
  "x",
  "y",
  "width",
  "height",
  "pivot",
  "tags",
  "kind",
  "scope",
  "trim",
  "include",
  "place",
];
const regionTo = (r: Region): Json => ({
  id: r.id,
  name: r.name,
  x: r.x,
  y: r.y,
  width: r.width,
  height: r.height,
  pivot: r.pivot ? [px(r.pivot.x), px(r.pivot.y)] : undefined,
  tags: r.tags.length ? r.tags : undefined,
  kind: r.kind,
  scope: r.scope,
  trim: r.trim || undefined,
  include: r.include ? undefined : false,
  place: r.place ? [r.place.page, r.place.x, r.place.y] : undefined,
  ...r.extra,
});
const isAssetKind = (v: unknown): v is AssetKind => ASSET_KINDS.includes(v as AssetKind);
const whole = (v: unknown): v is number => Number.isInteger(v);
const wholeSize = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0;
const pair = (v: unknown): v is [number, number] => is.list(v) && v.length === 2 && v.every(is.number);
const triple = (v: unknown): v is [number, number, number] => is.list(v) && v.length === 3 && v.every(whole);
const texts = (v: unknown): v is string[] => is.list(v) && v.every(is.text);
const regionFrom = (json: unknown): Region => {
  if (!isRecord(json)) throw new ShapeError('"regions" is not valid');
  const pivot = json.pivot === undefined ? undefined : field(json, "pivot", pair);
  const place = json.place === undefined ? undefined : field(json, "place", triple);
  return {
    id: field(json, "id", isId),
    name: field(json, "name", is.text),
    tags: field(json, "tags", texts, []),
    ...(json.kind === undefined ? {} : { kind: field(json, "kind", isAssetKind) }),
    x: field(json, "x", whole),
    y: field(json, "y", whole),
    width: field(json, "width", wholeSize),
    height: field(json, "height", wholeSize),
    ...(pivot ? { pivot: { x: pivot[0], y: pivot[1] } } : {}),
    ...(json.scope === undefined ? {} : { scope: field(json, "scope", (v): v is Id[] => is.list(v) && v.every(isId)) }),
    trim: field(json, "trim", is.flag, false),
    include: field(json, "include", is.flag, true),
    ...(place ? { place: { page: place[0], x: place[1], y: place[2] } } : {}),
    ...extraOf(json, REGION),
  };
};

const FRAME = ["id", "region", "hold"];
const frameTo = (f: SequenceFrame): Json => ({
  id: f.id,
  region: f.region,
  hold: f.hold === undefined || f.hold === 1 ? undefined : f.hold,
  ...f.extra,
});
const frameFrom = (json: unknown): SequenceFrame => {
  if (!isRecord(json)) throw new ShapeError('"frames" is not valid');
  const hold = field(json, "hold", wholeSize, 1);
  return {
    id: field(json, "id", isId),
    region: field(json, "region", isId),
    ...(hold === 1 ? {} : { hold }),
    ...extraOf(json, FRAME),
  };
};
const SEQUENCE = ["id", "name", "fps", "loop", "frames"];
const sequenceTo = (s: Sequence): Json => ({
  id: s.id,
  name: s.name,
  fps: fine(s.fps),
  loop: s.loop ? undefined : false,
  frames: s.frames.map(frameTo),
  ...s.extra,
});
const sequenceFrom = (json: unknown): Sequence => {
  if (!isRecord(json)) throw new ShapeError('"sequences" is not valid');
  return {
    id: field(json, "id", isId),
    name: field(json, "name", is.text),
    fps: field(json, "fps", is.size, DEFAULT_FPS),
    loop: field(json, "loop", is.flag, true),
    frames: field(json, "frames", is.list, []).map(frameFrom),
    ...extraOf(json, SEQUENCE),
  };
};

const EXPORT = [
  "profile",
  "scale",
  "pattern",
  "byLayer",
  "atlas",
  "maxSize",
  "padding",
  "extrude",
  "powerOfTwo",
  "kinds",
  "defaultKind",
];
const exportTo = (e: ExportSettings): Json | undefined => {
  const json = {
    profile: e.profile === DEFAULT_EXPORT.profile ? undefined : e.profile,
    scale: e.scale === undefined ? undefined : fine(e.scale),
    pattern: e.pattern,
    byLayer: e.byLayer,
    atlas: e.atlas,
    maxSize: e.maxSize,
    padding: e.padding,
    extrude: e.extrude,
    powerOfTwo: e.powerOfTwo,
    kinds: e.kinds,
    defaultKind: e.defaultKind,
    ...e.extra,
  };
  return Object.values(json).some((v) => v !== undefined) ? json : undefined;
};
const kinds = (v: unknown): v is AssetKind[] => is.list(v) && v.every((k) => ASSET_KINDS.includes(k as AssetKind));
const wholeOrZero = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
/** Only settings present are kept, so the rest follow the profile. */
const optional = <T>(json: Record<string, unknown>, key: string, check: (v: unknown) => v is T) =>
  json[key] === undefined ? {} : { [key]: field(json, key, check) };
const exportFrom = (json: unknown): ExportSettings => {
  if (json === undefined) return DEFAULT_EXPORT;
  if (!isRecord(json)) throw new ShapeError('"export" is not valid');
  return {
    profile: field(json, "profile", is.text, DEFAULT_EXPORT.profile),
    ...optional(json, "scale", is.size),
    ...optional(json, "pattern", is.text),
    ...optional(json, "byLayer", is.flag),
    ...optional(json, "atlas", is.flag),
    ...optional(json, "maxSize", wholeSize),
    ...optional(json, "padding", wholeOrZero),
    ...optional(json, "extrude", wholeOrZero),
    ...optional(json, "powerOfTwo", is.flag),
    ...optional(json, "kinds", kinds),
    ...optional(json, "defaultKind", isAssetKind),
    ...extraOf(json, EXPORT),
  };
};

export const canvasTo = (c: Canvas): Json => ({
  id: c.id,
  width: px(c.width),
  height: px(c.height),
  background: c.background,
  layers: c.layers.map(layerTo),
  guides: c.guides.length
    ? c.guides.map((g) => ({ id: g.id, axis: g.axis, at: px(g.at), ...(g.angle ? { angle: g.angle } : {}) }))
    : undefined,
  perspective: perspectiveTo(c.perspective),
  symmetry: symmetryTo(c.symmetry),
  regions: c.regions.length ? c.regions.map(regionTo) : undefined,
  sequences: c.sequences.length ? c.sequences.map(sequenceTo) : undefined,
  export: exportTo(c.export),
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
  perspective: perspectiveFrom(json.perspective),
  symmetry: symmetryFrom(json.symmetry),
  regions: field(json, "regions", is.list, []).map(regionFrom),
  sequences: field(json, "sequences", is.list, []).map(sequenceFrom),
  export: exportFrom(json.export),
  ...extraOf(json, [
    "id",
    "width",
    "height",
    "background",
    "layers",
    "guides",
    "perspective",
    "symmetry",
    "regions",
    "sequences",
    "export",
  ]),
});

export const projectTo = (p: Project, version: number): Json => ({
  version,
  id: p.id,
  name: p.name,
  colorSpace: p.colorSpace,
  groups: p.groups.length ? p.groups.map((g) => ({ id: g.id, name: g.name, ...g.extra })) : undefined,
  canvases: p.canvases.map((c) => ({ id: c.id, name: c.name, group: c.group, ...c.extra })),
  palettes: p.palettes.length ? p.palettes.map((x) => x.id) : undefined,
  ...p.extra,
});
/** A project with its palettes still to read. They are in files of their own, in the order of `palettes`. */
export const projectFrom = (json: Json): Project & { paletteIds: readonly Id[] } => ({
  id: field(json, "id", isId),
  name: field(json, "name", is.text),
  colorSpace: field(json, "colorSpace", (v): v is "srgb" => v === "srgb"),
  groups: field(json, "groups", is.list, []).map((g): CanvasGroup => {
    if (!isRecord(g)) throw new ShapeError('"groups" is not valid');
    return { id: field(g, "id", isId), name: field(g, "name", is.text), ...extraOf(g, ["id", "name"]) };
  }),
  canvases: field(json, "canvases", is.list).map((c): CanvasEntry => {
    if (!isRecord(c)) throw new ShapeError('"canvases" is not valid');
    return {
      id: field(c, "id", isId),
      name: field(c, "name", is.text),
      ...(c.group === undefined ? {} : { group: field(c, "group", isId) }),
      ...extraOf(c, ["id", "name", "group"]),
    };
  }),
  palettes: [],
  paletteIds: field(json, "palettes", (v): v is Id[] => Array.isArray(v) && v.every(isId), []),
  ...extraOf(json, ["version", "id", "name", "colorSpace", "groups", "canvases", "palettes"]),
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
