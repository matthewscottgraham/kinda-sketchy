// Pulling what is being dragged onto nearby points, edges, centres, guides and the grid.
// The places to snap to are collected once when a drag starts, sorted, and searched while it moves.
import { boundsOf, outlineOf, type Canvas, type Id, type SceneObject } from "@kinda-sketchy/document";
import { apply, IDENTITY, isEmpty, multiply, type Matrix, type Point, type Rect } from "@kinda-sketchy/geometry";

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
  readonly grid: number | null;
}

/** A line the drag snapped to, shown while it holds. */
export interface SnapLine {
  readonly axis: "x" | "y";
  readonly at: number;
}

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
  if (snap.guides) for (const g of canvas.guides) (g.axis === "x" ? xs : ys).push(g.at);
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
  return { xs: Float64Array.from(xs).sort(), ys: Float64Array.from(ys).sort(), points, grid: snap.grid };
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

/** Pulls a point onto a nearby point, or else onto lines on each axis. */
export function snapPoint(p: Point, targets: SnapTargets, reach: number): { point: Point; lines: SnapLine[] } {
  let best: Point | null = null;
  let bestD = reach;
  for (const q of targets.points) {
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d <= bestD) [best, bestD] = [q, d];
  }
  if (best) return { point: best, lines: [] };
  const { dx, dy, lines } = snapBox({ x: p.x, y: p.y, width: 0, height: 0 }, targets, reach);
  return { point: { x: p.x + dx, y: p.y + dy }, lines };
}

/** Snapping reach in screen pixels. */
export const SNAP_REACH = 6;
