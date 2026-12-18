// Erasing part of a stroke. The eraser is a circle dragged from one point to another; whatever ink it covers is
// removed and the rest is kept as new strokes, cut exactly on the curve so their shape does not change.
import { newId, type Stroke, type StrokeNode } from "@kinda-sketchy/document";
import { apply, cubicAt, splitCubic, type Matrix, type Point } from "@kinda-sketchy/geometry";
import { centreline, type CentrePoint } from "./centreline";

/** A circle moved in a straight line from `a` to `b`, in canvas pixels. */
export interface Sweep {
  readonly a: Point;
  readonly b: Point;
  readonly radius: number;
}

function distanceToSegment(p: Point, a: Point, b: Point) {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** A place on the stroke: the piece between two nodes plus how far along it, as one number. */
type Place = number;

function pointAt(nodes: readonly StrokeNode[], u: Place): Point {
  const i = Math.min(nodes.length - 2, Math.floor(u));
  const [a, b] = [nodes[i]!, nodes[i + 1]!];
  return cubicAt(a, { x: a.x + a.outX, y: a.y + a.outY }, { x: b.x + b.inX, y: b.y + b.inY }, b, u - i);
}

/** Part of one piece of curve, from t0 to t1, as two nodes with the right handles. */
export function part(a: StrokeNode, b: StrokeNode, t0: number, t1: number): [StrokeNode, StrokeNode] {
  let [p0, c1, c2, p3] = [
    a as Point,
    { x: a.x + a.outX, y: a.y + a.outY },
    { x: b.x + b.inX, y: b.y + b.inY },
    b as Point,
  ];
  if (t0 > 0) {
    const s = splitCubic(p0, c1, c2, p3, t0);
    [p0, c1, c2] = [s.at, s.second.c1, s.second.c2];
  }
  if (t1 < 1) {
    const s = splitCubic(p0, c1, c2, p3, (t1 - t0) / (1 - t0));
    [c1, c2, p3] = [s.first.c1, s.first.c2, s.at];
  }
  const values = (t: number) => ({ pressure: lerp(a.pressure, b.pressure, t), width: lerp(a.width, b.width, t) });
  return [
    { x: p0.x, y: p0.y, inX: 0, inY: 0, outX: c1.x - p0.x, outY: c1.y - p0.y, ...values(t0) },
    { x: p3.x, y: p3.y, inX: c2.x - p3.x, inY: c2.y - p3.y, outX: 0, outY: 0, ...values(t1) },
  ];
}

/** The nodes for the stretch of the stroke between two places. */
export function between(nodes: readonly StrokeNode[], from: Place, to: Place): StrokeNode[] {
  const last = nodes.length - 2;
  const split = (u: Place): [number, number] => (u >= last + 1 ? [last, 1] : [Math.floor(u), u - Math.floor(u)]);
  const [i0, t0] = split(from);
  const [i1, t1] = split(to);
  if (i0 === i1) return part(nodes[i0]!, nodes[i0 + 1]!, t0, t1);
  const [start, second] = part(nodes[i0]!, nodes[i0 + 1]!, t0, 1);
  const [penultimate, end] = part(nodes[i1]!, nodes[i1 + 1]!, 0, t1);
  const middle = nodes.slice(i0 + 2, i1 + 1).map((n) => ({ ...n }));
  const joinIn = { ...nodes[i0 + 1]!, inX: second.inX, inY: second.inY };
  const out = [start, joinIn, ...middle];
  // The node where the last part starts keeps its own handle in and takes the cut handle out.
  out[out.length - 1] = { ...out.at(-1)!, outX: penultimate.outX, outY: penultimate.outY };
  return [...out, end];
}

/**
 * What is left of a stroke after the eraser passes. `toLocal` takes canvas pixels into the stroke's own space.
 * Returns null when the eraser missed it, and an empty list when nothing is left.
 */
export function eraseStroke(stroke: Stroke, toLocal: Matrix, sweep: Sweep): Stroke[] | null {
  const [a, b] = [apply(toLocal, sweep.a), apply(toLocal, sweep.b)];
  const scale = Math.sqrt(Math.abs(toLocal[0] * toLocal[3] - toLocal[1] * toLocal[2])) || 1;
  const r = sweep.radius * scale;
  const nodes = stroke.nodes;
  const widest = stroke.brush.size * Math.max(1, ...nodes.map((n) => n.width));

  // Most strokes are nowhere near: check the box around the nodes and their handles first.
  const xs = nodes.flatMap((n) => [n.x, n.x + n.inX, n.x + n.outX]);
  const ys = nodes.flatMap((n) => [n.y, n.y + n.inY, n.y + n.outY]);
  const reach = r + widest / 2;
  if (
    Math.min(...xs) - reach > Math.max(a.x, b.x) ||
    Math.max(...xs) + reach < Math.min(a.x, b.x) ||
    Math.min(...ys) - reach > Math.max(a.y, b.y) ||
    Math.max(...ys) + reach < Math.min(a.y, b.y)
  )
    return null;

  const covered = (q: Point, width: number) => distanceToSegment(q, a, b) <= r + width / 2;
  if (nodes.length < 2) return nodes[0] && covered(nodes[0], widest) ? [] : null;

  const line: readonly CentrePoint[] = centreline(stroke, Math.max(0.25, Math.min(2, r / 4)));
  const hit = line.map((q) => covered(q, q.width));
  if (!hit.includes(true)) return null;
  if (!hit.includes(false)) return [];

  const place = (q: CentrePoint): Place => q.seg + q.t;
  /** The exact place between a kept point and an erased one where the eraser's edge crosses the curve. */
  const edge = (kept: CentrePoint, gone: CentrePoint) => {
    let [lo, hi] = [place(kept), place(gone)];
    let [dLo, dHi] = [kept.d, gone.d];
    for (let k = 0; k < 8; k++) {
      const mid = (lo + hi) / 2;
      const width = lerp(kept.width, gone.width, 0.5);
      const dMid = (dLo + dHi) / 2;
      if (covered(pointAt(nodes, mid), width)) [hi, dHi] = [mid, dMid];
      else [lo, dLo] = [mid, dMid];
    }
    return { u: lo, d: dLo };
  };

  const pieces: Stroke[] = [];
  for (let i = 0; i < line.length; i++) {
    if (hit[i]) continue;
    let j = i;
    while (j + 1 < line.length && !hit[j + 1]) j++;
    const from = i > 0 ? edge(line[i]!, line[i - 1]!) : { u: 0, d: 0 };
    const to = j < line.length - 1 ? edge(line[j]!, line[j + 1]!) : { u: nodes.length - 1, d: line.at(-1)!.d };
    // Slivers too short to see are dropped.
    if (to.d - from.d >= 0.5)
      pieces.push({
        ...stroke,
        id: pieces.length ? newId() : stroke.id,
        nodes: between(nodes, from.u, to.u),
        start: stroke.start + from.d,
        blunt: [i > 0 || stroke.blunt[0], j < line.length - 1 || stroke.blunt[1]],
      });
    i = j;
  }
  return pieces;
}
