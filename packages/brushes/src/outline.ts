// The filled shape of an inked or coloured stroke: both sides of the middle line, with round ends.
import type { Stroke } from "@kinda-sketchy/document";
import type { Path, Point, Segment } from "@kinda-sketchy/geometry";
import { centreline, type CentrePoint } from "./centreline";

/** Bends sharper than this get a round join, so the outside of the bend has no notch. */
const JOIN_TURN = 0.4;

const area = (points: readonly Point[]) =>
  points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length]!;
    return sum + p.x * q.y - q.x * p.y;
  }, 0) / 2;

/** A circle as points, turning the same way as `sign`. */
function circle(c: Point, r: number, sign: number): Point[] {
  const n = Math.max(8, Math.min(48, Math.ceil(r * 1.5)));
  return Array.from({ length: n }, (_, i) => {
    const a = ((sign >= 0 ? i : -i) / n) * Math.PI * 2;
    return { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r };
  });
}

/** Half a circle from `from` round to the opposite side of `c`, bulging towards `dir`. */
function cap(c: Point, r: number, from: Point, dir: Point): Point[] {
  const start = Math.atan2(from.y - c.y, from.x - c.x);
  // Go round whichever way passes through the direction the cap faces.
  const facing = Math.atan2(dir.y, dir.x);
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  const turn = wrap(facing - start) >= 0 ? 1 : -1;
  const n = Math.max(4, Math.min(24, Math.ceil(r)));
  return Array.from({ length: n - 1 }, (_, i) => {
    const a = start + (turn * Math.PI * (i + 1)) / n;
    return { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r };
  });
}

const polygon = (points: readonly Point[]): Segment[] =>
  points.length
    ? [
        { kind: "move", to: points[0]! },
        ...points.slice(1).map((to): Segment => ({ kind: "line", to })),
        { kind: "close" },
      ]
    : [];

/**
 * The outline as polygons to fill with the non-zero rule. Overlaps where the stroke crosses itself or turns
 * sharply are left in: they fill solid. Convert to Outline merges them into one clean shape.
 */
export function outlineFromLine(line: readonly CentrePoint[]): Path {
  if (!line.length) return [];
  const first = line[0]!;
  if (line.length === 1 || line.every((q) => Math.hypot(q.x - first.x, q.y - first.y) < 1e-6))
    return polygon(circle(first, Math.max(...line.map((q) => q.width)) / 2, 1));

  const n = line.length;
  const dirs = line.map((_, i) => {
    const a = line[Math.max(0, i - 1)]!;
    const b = line[Math.min(n - 1, i + 1)]!;
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
  });
  const left: Point[] = [];
  const right: Point[] = [];
  line.forEach((q, i) => {
    const { x, y } = dirs[i]!;
    const r = q.width / 2;
    left.push({ x: q.x - y * r, y: q.y + x * r });
    right.push({ x: q.x + y * r, y: q.y - x * r });
  });
  const last = line[n - 1]!;
  const back = dirs[0]!;
  const body = [
    ...left,
    ...cap(last, last.width / 2, left[n - 1]!, dirs[n - 1]!),
    ...right.reverse(),
    ...cap(first, first.width / 2, right.at(-1)!, { x: -back.x, y: -back.y }),
  ];
  const sign = Math.sign(area(body)) || 1;
  const joins: Segment[] = [];
  for (let i = 1; i < n - 1; i++) {
    const [a, b, c] = [line[i - 1]!, line[i]!, line[i + 1]!];
    const turn = Math.abs(
      Math.atan2(
        (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x),
        (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y),
      ),
    );
    if (turn > JOIN_TURN) joins.push(...polygon(circle(b, b.width / 2, sign)));
  }
  return [...polygon(body), ...joins];
}

/** The outline of an ink or colour stroke, in its own space. */
export const strokeOutline = (stroke: Stroke): Path => outlineFromLine(centreline(stroke, outlineStep(stroke)));

/** A disc covering the line at one place, as solid there as the stroke is. */
export interface AlphaDisc {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly alpha: number;
}

/**
 * Discs along the middle line for fading a solid stroke, or null where the stroke is as solid as its brush
 * all the way along and nothing needs fading. Together they cover the body and both caps, so taking the
 * strongest of any that overlap leaves no seam where they meet.
 */
export function strokeAlphaRamp(stroke: Stroke): AlphaDisc[] | null {
  if (stroke.nodes.every((n) => (n.opacity ?? 1) >= 1)) return null;
  return centreline(stroke, outlineStep(stroke)).map((q) => ({
    x: q.x,
    y: q.y,
    // A whisker over half the width, so neighbouring discs meet rather than leaving a hairline between them.
    r: q.width / 2 + 0.5,
    alpha: q.alpha,
  }));
}

/** Closer points for thin strokes keep curves smooth; wide strokes would only waste them. */
export const outlineStep = (stroke: Stroke) => Math.max(0.5, Math.min(4, stroke.brush.size / 6));
