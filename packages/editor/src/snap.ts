// Pulling what is being dragged onto nearby points, edges, centres, guides and the grid.
// The places to snap to are collected once when a drag starts, sorted, and searched while it moves.
import { boundsOf, guideLine, outlineOf, type Canvas, type Id, type SceneObject } from "@kinda-sketchy/document";
import {
  apply,
  IDENTITY,
  isEmpty,
  linesCross,
  multiply,
  nearestOnLine,
  type Line,
  type Matrix,
  type Point,
  type Rect,
} from "@kinda-sketchy/geometry";

export interface SnapSettings {
  /** Off while the snapping key is held, or when turned off in the View menu. */
  readonly enabled: boolean;
  /** Grid spacing in canvas pixels, or null when the grid is hidden or not snapped to. */
  readonly grid: number | null;
  /** Whether a drag is pulled onto the canvas's straight guides. */
  readonly guides: boolean;
}

export interface SnapTargets {
  /** Sorted lines across (x) and down (y). */
  readonly xs: Float64Array;
  readonly ys: Float64Array;
  readonly points: readonly Point[];
  /** Guides that lean. Empty in a canvas with none, which is what keeps them off the usual path. */
  readonly lines: readonly Line[];
  readonly grid: number | null;
}

/** A line the drag snapped to, shown while it holds. A guide that leans is given as the line itself. */
export type SnapLine = { readonly axis: "x" | "y"; readonly at: number } | { readonly line: Line };

/** Bigger outlines than this are skipped for point snapping, to keep drags quick in large drawings. */
const MAX_POINTS = 20_000;

/** The corners and ends of an outline, on the canvas. */
function cornersOf(o: SceneObject, parent: Matrix, into: Point[]) {
  if (o.type === "unknown" || !o.visible || into.length > MAX_POINTS) return;
  const matrix = multiply(parent, o.transform);
  if (o.type === "group") return o.children.forEach((c) => cornersOf(c, matrix, into));
  if (o.type === "stroke") return;
  for (const s of outlineOf(o) ?? []) if (s.kind !== "close") into.push(apply(matrix, s.to));
}

/**
 * Everything to snap to in a canvas, leaving out the objects being dragged.
 * Includes the canvas's edges and centre, guides, each object's box edges and centre, and its corners.
 */
export function snapTargets(
  canvas: Canvas,
  leaveOut: ReadonlySet<Id>,
  snap: Pick<SnapSettings, "grid" | "guides">,
  extra: Point[] = [],
): SnapTargets {
  const xs = [0, canvas.width / 2, canvas.width];
  const ys = [0, canvas.height / 2, canvas.height];
  const points: Point[] = [...extra];
  const lines: Line[] = [];
  if (snap.guides)
    for (const g of canvas.guides) {
      if (g.angle) lines.push(guideLine(g));
      else (g.axis === "x" ? xs : ys).push(g.at);
    }
  // Where two guides that lean cross, and where one crosses a straight guide or an edge, is worth snapping to.
  // Worked out once, here, and only for crossings that fall inside the canvas.
  if (lines.length) {
    const straight: Line[] = [
      ...xs.map((x): Line => ({ at: { x, y: 0 }, dx: 0, dy: 1 })),
      ...ys.map((y): Line => ({ at: { x: 0, y }, dx: 1, dy: 0 })),
    ];
    for (let i = 0; i < lines.length; i++)
      for (const other of [...lines.slice(i + 1), ...straight]) {
        const cross = linesCross(lines[i]!, other);
        if (cross && cross.x >= 0 && cross.y >= 0 && cross.x <= canvas.width && cross.y <= canvas.height)
          points.push(cross);
      }
  }
  for (const layer of canvas.layers) {
    if (!layer.visible) continue;
    for (const o of layer.objects) {
      if (o.type === "unknown" || !o.visible || leaveOut.has(o.id)) continue;
      const b = boundsOf(o);
      if (isEmpty(b)) continue;
      xs.push(b.x, b.x + b.width / 2, b.x + b.width);
      ys.push(b.y, b.y + b.height / 2, b.y + b.height);
      cornersOf(o, IDENTITY, points);
    }
  }
  return { xs: Float64Array.from(xs).sort(), ys: Float64Array.from(ys).sort(), points, lines, grid: snap.grid };
}

/** The value in a sorted list closest to `v`. */
function nearest(list: Float64Array, v: number): number | null {
  if (!list.length) return null;
  let [lo, hi] = [0, list.length - 1];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid]! < v) lo = mid + 1;
    else hi = mid;
  }
  const after = list[lo]!;
  const before = lo > 0 ? list[lo - 1]! : after;
  return Math.abs(before - v) <= Math.abs(after - v) ? before : after;
}

/**
 * The smallest shift that lines up any of `values` with a place on this axis, within `reach`.
 * Guides, edges and centres come first. The grid is only used when none of them is near, as its
 * lines are close together and would otherwise always win.
 */
function shiftFor(lines: Float64Array, grid: number | null, values: readonly number[], reach: number) {
  let best: { by: number; at: number; line: boolean } | null = null;
  const consider = (v: number, at: number | null, line: boolean) => {
    if (at === null || Math.abs(at - v) > reach) return;
    if (!best || Math.abs(at - v) < Math.abs(best.by)) best = { by: at - v, at, line };
  };
  for (const v of values) consider(v, nearest(lines, v), true);
  if (!best && grid) for (const v of values) consider(v, Math.round(v / grid) * grid, false);
  return best as { by: number; at: number; line: boolean } | null;
}

/** Moves a box so an edge or its centre lines up with something nearby. `reach` is in canvas pixels. */
export function snapBox(box: Rect, targets: SnapTargets, reach: number): { dx: number; dy: number; lines: SnapLine[] } {
  const sx = shiftFor(targets.xs, targets.grid, [box.x, box.x + box.width / 2, box.x + box.width], reach);
  const sy = shiftFor(targets.ys, targets.grid, [box.y, box.y + box.height / 2, box.y + box.height], reach);
  const lines: SnapLine[] = [];
  if (sx?.line) lines.push({ axis: "x", at: sx.at });
  if (sy?.line) lines.push({ axis: "y", at: sy.at });
  return { dx: sx?.by ?? 0, dy: sy?.by ?? 0, lines };
}

/**
 * Pulls a point onto a nearby point, or else onto lines on each axis, or else onto a guide that leans.
 * A guide that leans comes last of the lines because it is the newest and the least expected, and before
 * the grid for the same reason the straight ones are.
 */
export function snapPoint(p: Point, targets: SnapTargets, reach: number): { point: Point; lines: SnapLine[] } {
  let best: Point | null = null;
  let bestD = reach;
  for (const q of targets.points) {
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d <= bestD) [best, bestD] = [q, d];
  }
  if (best) return { point: best, lines: [] };
  const straight = snapBox({ x: p.x, y: p.y, width: 0, height: 0 }, targets, reach);
  if (straight.lines.length) return { point: { x: p.x + straight.dx, y: p.y + straight.dy }, lines: straight.lines };
  const leaning = nearestLine(targets.lines, p, reach);
  if (leaning) return { point: leaning.point, lines: [{ line: leaning.line }] };
  return { point: { x: p.x + straight.dx, y: p.y + straight.dy }, lines: [] };
}

/** The guide that leans nearest a point, within reach, and where on it the point lands. */
function nearestLine(lines: readonly Line[], p: Point, reach: number) {
  let best: { line: Line; point: Point; d: number } | null = null;
  for (const line of lines) {
    const point = nearestOnLine(line, p);
    const d = Math.hypot(point.x - p.x, point.y - p.y);
    if (d <= reach && (!best || d < best.d)) best = { line, point, d };
  }
  return best;
}

/** Snapping reach in screen pixels. */
export const SNAP_REACH = 6;
