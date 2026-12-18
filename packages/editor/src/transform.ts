// Scaling, turning and flipping the selection. Every change is worked out on the canvas, then carried into
// each object's own space, so objects inside turned or stretched groups follow the pointer exactly.
import {
  boundsOf,
  findObject,
  localBounds,
  setTransforms,
  type Canvas,
  type Edit,
  type Id,
} from "@kinda-sketchy/document";
import {
  apply,
  EMPTY,
  IDENTITY,
  invert,
  isEmpty,
  multiply,
  rotationAround,
  scalingAround,
  union,
  within,
  type Matrix,
  type Point,
  type Rect,
} from "@kinda-sketchy/geometry";
import { parentsOf } from "./hit";
import { viewMatrix, type View } from "./view";

/** The box drawn around the selection: `box` in its own space, and `matrix` from there to the canvas. */
export interface Frame {
  readonly matrix: Matrix;
  readonly box: Rect;
}

/** One object turns with its frame. Several share a box that lines up with the canvas. */
export function selectionFrame(canvas: Canvas, ids: readonly Id[]): Frame | null {
  if (ids.length === 1) {
    const found = findObject(canvas, ids[0]!);
    const box = found ? localBounds(found.object) : EMPTY;
    return found && !isEmpty(box) && invert(found.matrix) ? { matrix: found.matrix, box } : null;
  }
  const parents = parentsOf(canvas, ids);
  let box = EMPTY;
  for (const [id, parent] of parents) {
    const found = findObject(canvas, id);
    if (found) box = union(box, boundsOf(found.object, parent));
  }
  return isEmpty(box) ? null : { matrix: IDENTITY, box };
}

export type HandleId = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
export const HANDLES: readonly HandleId[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

/** Where a handle sits on a box, as fractions across and down. */
const PLACE: Record<HandleId, readonly [number, number]> = {
  nw: [0, 0],
  n: [0.5, 0],
  ne: [1, 0],
  e: [1, 0.5],
  se: [1, 1],
  s: [0.5, 1],
  sw: [0, 1],
  w: [0, 0.5],
};
const at = (box: Rect, [u, v]: readonly [number, number]): Point => ({
  x: box.x + box.width * u,
  y: box.y + box.height * v,
});
export const handlePoint = (frame: Frame, handle: HandleId) => at(frame.box, PLACE[handle]);
export const frameCentre = (frame: Frame) => apply(frame.matrix, at(frame.box, [0.5, 0.5]));

/** Handle size and reach, in screen pixels. */
export const HANDLE_SIZE = 8;
const HANDLE_REACH = 6;
const ROTATE_REACH = 20;
/** Below this size on screen, only the corner handles are shown, so they stay apart. */
const SMALL = 24;

/** The handles worth showing at this zoom. */
export function visibleHandles(frame: Frame, view: View): HandleId[] {
  const screen = multiply(viewMatrix(view), frame.matrix);
  const corner = (h: HandleId) => apply(screen, handlePoint(frame, h));
  const [nw, ne, sw] = [corner("nw"), corner("ne"), corner("sw")];
  const wide = Math.hypot(ne.x - nw.x, ne.y - nw.y) >= SMALL;
  const tall = Math.hypot(sw.x - nw.x, sw.y - nw.y) >= SMALL;
  return HANDLES.filter((h) => (h === "n" || h === "s" ? wide : h === "e" || h === "w" ? tall : true));
}

export type FramePart = { kind: "scale"; handle: HandleId } | { kind: "rotate"; handle: HandleId };

/** Which handle, if any, is under a screen point. Just outside a corner turns the selection. */
export function frameHit(frame: Frame, view: View, p: Point): FramePart | null {
  const screen = multiply(viewMatrix(view), frame.matrix);
  let best: { part: FramePart; d: number } | null = null;
  for (const handle of visibleHandles(frame, view)) {
    const q = apply(screen, handlePoint(frame, handle));
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d <= HANDLE_REACH && (!best || d < best.d)) best = { part: { kind: "scale", handle }, d };
  }
  if (best) return best.part;
  const back = invert(screen);
  const local = back && apply(back, p);
  const inside = local && local.x >= frame.box.x && local.x <= frame.box.x + frame.box.width;
  const insideY = local && local.y >= frame.box.y && local.y <= frame.box.y + frame.box.height;
  if (inside && insideY) return null;
  for (const handle of ["nw", "ne", "se", "sw"] as const) {
    const q = apply(screen, handlePoint(frame, handle));
    if (Math.hypot(q.x - p.x, q.y - p.y) <= ROTATE_REACH) return { kind: "rotate", handle };
  }
  return null;
}

/** The direction a handle pulls on screen, for its cursor: 0 across, 45, 90 down, 135. */
export function handleDirection(frame: Frame, view: View, handle: HandleId): 0 | 45 | 90 | 135 {
  const screen = multiply(viewMatrix(view), frame.matrix);
  const c = apply(screen, at(frame.box, [0.5, 0.5]));
  const q = apply(screen, handlePoint(frame, handle));
  const degrees = ((Math.atan2(q.y - c.y, q.x - c.x) * 180) / Math.PI + 360) % 180;
  return ([0, 45, 90, 135] as const)[Math.round(degrees / 45) % 4]!;
}

const OPPOSITE: Record<HandleId, HandleId> = { nw: "se", n: "s", ne: "sw", e: "w", se: "nw", s: "n", sw: "ne", w: "e" };

/** Keeps a scale from reaching zero, which would squash the object flat for good. */
const notZero = (s: number) => (Math.abs(s) < 1e-3 ? (s < 0 ? -1e-3 : 1e-3) : s);

/**
 * The change on the canvas from pulling a handle to `now` (canvas pixels).
 * Shift keeps the proportions, Alt scales around the centre. Pulling past the far side flips.
 */
export function scaleChange(
  frame: Frame,
  handle: HandleId,
  now: Point,
  keepShape: boolean,
  fromCentre: boolean,
): Matrix {
  const back = invert(frame.matrix)!;
  const p = apply(back, now);
  const h = handlePoint(frame, handle);
  const anchor = fromCentre ? at(frame.box, [0.5, 0.5]) : handlePoint(frame, OPPOSITE[handle]);
  const [u, v] = PLACE[handle];
  const across = u !== 0.5;
  const down = v !== 0.5;
  let sx = across && h.x !== anchor.x ? (p.x - anchor.x) / (h.x - anchor.x) : 1;
  let sy = down && h.y !== anchor.y ? (p.y - anchor.y) / (h.y - anchor.y) : 1;
  if (keepShape) {
    const s = !across ? Math.abs(sy) : !down ? Math.abs(sx) : Math.max(Math.abs(sx), Math.abs(sy));
    sx = across ? Math.sign(sx || 1) * s : s;
    sy = down ? Math.sign(sy || 1) * s : s;
  }
  const local = scalingAround(notZero(sx), notZero(sy), anchor);
  return multiply(frame.matrix, multiply(local, back));
}

/** The change on the canvas from turning around the frame's centre, from `start` to `now`. Shift turns in 15 degree steps. */
export function rotateChange(frame: Frame, start: Point, now: Point, steps: boolean): Matrix {
  const c = frameCentre(frame);
  let angle = Math.atan2(now.y - c.y, now.x - c.x) - Math.atan2(start.y - c.y, start.x - c.x);
  if (steps) angle = Math.round(angle / (Math.PI / 12)) * (Math.PI / 12);
  return rotationAround(angle, c);
}

/** What each object's transform was when a change began, and the space it sits in. */
export interface Placed {
  readonly id: Id;
  readonly parent: Matrix;
  readonly transform: Matrix;
}

export function placedOf(canvas: Canvas, ids: readonly Id[]): Placed[] {
  return [...parentsOf(canvas, ids)].flatMap(([id, parent]) => {
    const found = findObject(canvas, id);
    return found ? [{ id, parent, transform: found.object.transform }] : [];
  });
}

/** Applies one change on the canvas to every object, each from where it began. */
export function transformEdit(label: string, placed: readonly Placed[], change: Matrix): Edit<Canvas> {
  const changes = placed.flatMap(({ id, parent, transform }) => {
    const local = within(parent, change);
    return local ? [{ id, transform: multiply(local, transform) }] : [];
  });
  return setTransforms(label, changes);
}

/** Flips the selection around its centre. */
export const flipChange = (frame: Frame, axis: "x" | "y"): Matrix =>
  scalingAround(axis === "x" ? -1 : 1, axis === "y" ? -1 : 1, frameCentre(frame));
