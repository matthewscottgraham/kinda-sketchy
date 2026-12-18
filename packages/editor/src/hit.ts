// Finding what is under the pointer or inside a dragged box.
import {
  boundsOf,
  lineWidthOf,
  outlineOf,
  type Canvas,
  type Id,
  type KnownObject,
  type SceneObject,
} from "@kinda-sketchy/document";
import {
  apply,
  distanceToPath,
  insidePath,
  intersects,
  invert,
  multiply,
  scaleOf,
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
  const filled = (o.type === "rect" || o.type === "ellipse" || o.type === "polygon") && o.fill !== null;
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
