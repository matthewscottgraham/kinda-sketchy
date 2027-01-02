// Finding what is under the pointer or inside a dragged box.
import {
  boundsOf,
  guideLine,
  lineWidthOf,
  outlineOf,
  type Canvas,
  type Id,
  type KnownObject,
  type Layer,
  type SceneObject,
} from "@kinda-sketchy/document";
import {
  apply,
  distanceToLine,
  distanceToPath,
  flatten,
  insidePath,
  insidePolygon,
  intersects,
  invert,
  multiply,
  scaleOf,
  transformPath,
  IDENTITY,
  type Matrix,
  type Point,
  type Rect,
} from "@kinda-sketchy/geometry";

/** Whether the point (in the object's own space) touches what is drawn. `slack` is extra reach, in the same space. */
function touches(o: KnownObject, p: Point, slack: number): boolean {
  if (o.type === "group") return o.children.some((c) => c.type !== "unknown" && c.visible && touchesIn(c, p, slack));
  const path = outlineOf(o);
  if (!path) return false;
  const filled = ("fill" in o && o.fill !== null) || o.type === "reference";
  if (filled && insidePath(path, p)) return true;
  return distanceToPath(path, p) <= lineWidthOf(o) / 2 + slack;
}

/** As `touches`, for a point in the parent's space. */
function touchesIn(o: KnownObject, p: Point, slack: number): boolean {
  const back = invert(o.transform);
  return back ? touches(o, apply(back, p), slack / scaleOf(o.transform)) : false;
}

const selectable = (o: SceneObject): o is KnownObject => o.type !== "unknown" && o.visible && !o.locked;

/**
 * The topmost object under a canvas point, as a whole: a click on part of a group picks the group.
 * `slack` is in canvas pixels, so thin lines can still be clicked at any zoom.
 */
export function hitTest(canvas: Canvas, p: Point, slack: number): Id | null {
  for (const layer of [...canvas.layers].reverse()) {
    if (!layer.visible || layer.locked) continue;
    for (const o of [...layer.objects].reverse()) if (selectable(o) && touchesIn(o, p, slack)) return o.id;
  }
  return null;
}

/** Objects directly in a layer that a circle touches anywhere along a line, bottom to top. */
export function objectsTouched(layer: Layer, a: Point, b: Point, radius: number): Id[] {
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / Math.max(0.5, radius / 2)));
  const along = Array.from({ length: steps + 1 }, (_, i) => ({
    x: a.x + ((b.x - a.x) * i) / steps,
    y: a.y + ((b.y - a.y) * i) / steps,
  }));
  return layer.objects.filter((o) => selectable(o) && along.some((p) => touchesIn(o, p, radius))).map((o) => o.id);
}

/** Objects whose bounds meet a box on the canvas, bottom to top. */
export function objectsIn(canvas: Canvas, box: Rect): Id[] {
  return canvas.layers
    .filter((l) => l.visible && !l.locked)
    .flatMap((l) => l.objects.filter((o) => selectable(o) && intersects(boundsOf(o), box)).map((o) => o.id));
}

/** The matrix from an object's parent to the canvas, for each id that can still be found. */
export function parentsOf(canvas: Canvas, ids: readonly Id[]): Map<Id, Matrix> {
  const wanted = new Set(ids);
  const found = new Map<Id, Matrix>();
  const walk = (list: readonly SceneObject[], parent: Matrix) => {
    for (const o of list) {
      if (o.type === "unknown") continue;
      if (wanted.has(o.id)) found.set(o.id, parent);
      if (o.type === "group") walk(o.children, multiply(parent, o.transform));
    }
  };
  canvas.layers.forEach((l) => walk(l.objects, IDENTITY));
  return found;
}

/** The topmost single object under a point, looking inside groups. Used to edit one object's points. */
export function hitLeaf(canvas: Canvas, p: Point, slack: number): Id | null {
  const search = (list: readonly SceneObject[], q: Point, reach: number): Id | null => {
    for (const o of [...list].reverse()) {
      if (!selectable(o)) continue;
      const back = invert(o.transform);
      if (!back) continue;
      const local = apply(back, q);
      const r = reach / scaleOf(o.transform);
      if (o.type === "group") {
        const found = search(o.children, local, r);
        if (found) return found;
      } else if (touches(o, local, r)) return o.id;
    }
    return null;
  };
  for (const layer of [...canvas.layers].reverse()) {
    if (!layer.visible || layer.locked) continue;
    const found = search(layer.objects, p, slack);
    if (found) return found;
  }
  return null;
}

/** Whether any part of an object's outline is inside a lasso on the canvas. */
function inLasso(o: SceneObject, parent: Matrix, lasso: readonly Point[]): boolean {
  if (!selectable(o)) return false;
  const matrix = multiply(parent, o.transform);
  if (o.type === "group") return o.children.some((c) => inLasso(c, matrix, lasso));
  const path = outlineOf(o);
  if (!path) return false;
  return flatten(transformPath(matrix, path), 2).some((part) => part.points.some((q) => insidePolygon(lasso, q)));
}

/** Objects with any part inside a lasso, bottom to top. */
export function objectsInLasso(canvas: Canvas, lasso: readonly Point[]): Id[] {
  if (lasso.length < 3) return [];
  return canvas.layers
    .filter((l) => l.visible && !l.locked)
    .flatMap((l) => l.objects.filter((o) => inLasso(o, IDENTITY, lasso)).map((o) => o.id));
}

/** A guide within `slack` canvas pixels of a point, whichever way it leans. */
export function guideAt(canvas: Canvas, p: Point, slack: number): Canvas["guides"][number] | null {
  let best: { guide: Canvas["guides"][number]; d: number } | null = null;
  for (const guide of canvas.guides) {
    const d = guide.angle ? distanceToLine(guideLine(guide), p) : Math.abs((guide.axis === "x" ? p.x : p.y) - guide.at);
    if (d <= slack && (!best || d < best.d)) best = { guide, d };
  }
  return best?.guide ?? null;
}
