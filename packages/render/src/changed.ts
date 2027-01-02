// Which part of the canvas an edit changed, so only that part is drawn again. Everything drawn here affects only the
// pixels it covers, so an area is right as long as it holds the old and the new place of everything that changed.
import {
  boundsOf,
  effectsReach,
  lineWidthOf,
  type Canvas,
  type Layer,
  type SceneObject,
} from "@kinda-sketchy/document";
import { EMPTY, grow, IDENTITY, multiply, union, type Matrix, type Rect } from "@kinda-sketchy/geometry";

/** At least as much as a matrix stretches any distance. */
const stretch = ([a, b, c, d]: Matrix) => Math.hypot(a, b, c, d);

/** Sharp corners stick out of an outline by up to this many line widths, past the half its bounds allow for. */
const MITRE = 1.5;
/** Pencil marks land beside the line and vary in size, so they reach past its width by this share of it. */
const PENCIL = 0.3;

const reaches = new WeakMap<SceneObject, number>();
/** How far an object can paint outside its bounds, before its transform. */
function reachOf(o: SceneObject): number {
  let reach = reaches.get(o);
  if (reach !== undefined) return reach;
  reach = 0;
  if (o.type === "group") for (const c of o.children) reach = Math.max(reach, c.type === "unknown" ? 0 : paintReach(c));
  else if (o.type === "stroke") reach = o.brush.kind === "pencil" ? lineWidthOf(o) * PENCIL : 0;
  else if (o.type === "polygon" || o.type === "path") reach = lineWidthOf(o) * MITRE;
  // Letters hang below the last line and a long text runs past the bottom of its box, so a text box is allowed
  // a line's worth all round rather than having the words measured here, where there is no font to measure with.
  else if (o.type === "text") reach = o.size * 2 + lineWidthOf(o) * MITRE;
  // Effects are drawn inside the object's own transform, so their reach is in the same units as the rest.
  reach += effectsReach(o.type === "unknown" ? undefined : o.effects);
  reaches.set(o, reach);
  return reach;
}
const paintReach = (o: Exclude<SceneObject, { type: "unknown" }>) => reachOf(o) * stretch(o.transform);

/** Everywhere an object can put paint, on the canvas. A little more than its bounds for some. */
export function paintedBounds(o: SceneObject, parent: Matrix = IDENTITY): Rect {
  const bounds = boundsOf(o, parent);
  const reach = o.type === "unknown" ? 0 : reachOf(o);
  return reach && o.type !== "unknown" ? grow(bounds, reach * stretch(multiply(parent, o.transform))) : bounds;
}

/**
 * The furthest any effect in the canvas paints outside what it is on, in canvas pixels. An export has to draw
 * this much past its box and cut it off afterwards, or a blur at the edge would be missing what feeds it.
 */
export function effectMargin(canvas: Canvas): number {
  let most = 0;
  const walk = (list: readonly SceneObject[], parent: Matrix) => {
    for (const o of list) {
      if (o.type === "unknown") continue;
      const matrix = multiply(parent, o.transform);
      most = Math.max(most, effectsReach(o.effects) * stretch(matrix));
      if (o.type === "group") walk(o.children, matrix);
    }
  };
  for (const layer of canvas.layers) {
    most = Math.max(most, effectsReach(layer.effects));
    walk(layer.objects, IDENTITY);
  }
  return most;
}

const clips = (list: readonly SceneObject[]) => list.some((o) => o.type !== "unknown" && (o.clip || o.mask));

/**
 * The area between two versions of a list, or null when it cannot be told apart from the whole canvas. A layer
 * with effects is not worked out object by object: the effect gathers the whole layer, so any change inside it
 * can show anywhere the layer reaches.
 */
function listChange(before: readonly SceneObject[], after: readonly SceneObject[]): Rect | null {
  // What a clipped object shows depends on which object is below it, so a change can show anywhere it reaches.
  if (clips(before) || clips(after)) return null;
  let area = EMPTY;
  const add = (o: SceneObject) => (area = union(area, paintedBounds(o)));
  if (before.length === after.length) {
    before.forEach((o, i) => {
      if (o === after[i]) return;
      add(o);
      add(after[i]!);
    });
    return area;
  }
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let [a, b] = [before.length, after.length];
  while (a > start && b > start && before[a - 1] === after[b - 1]) [a, b] = [a - 1, b - 1];
  before.slice(start, a).forEach(add);
  after.slice(start, b).forEach(add);
  return area;
}

const sameSettings = (a: Layer, b: Layer) =>
  a.id === b.id &&
  a.visible === b.visible &&
  a.opacity === b.opacity &&
  a.blend === b.blend &&
  !!a.clip === !!b.clip &&
  a.mask === b.mask &&
  a.effects === b.effects;

/** The area that differs between two versions of a canvas, in canvas pixels, or null for all of it. */
export function changedArea(before: Canvas, after: Canvas): Rect | null {
  if (
    before.width !== after.width ||
    before.height !== after.height ||
    before.background !== after.background ||
    before.layers.length !== after.layers.length
  )
    return null;
  let area = EMPTY;
  for (const [i, was] of before.layers.entries()) {
    const now = after.layers[i]!;
    if (was === now) continue;
    if (!sameSettings(was, now)) return null;
    if (was.objects === now.objects) continue;
    if (now.effects?.length) return null;
    const part = listChange(was.objects, now.objects);
    if (!part) return null;
    area = union(area, part);
  }
  return area;
}
