// The line through the middle of a stroke as closely spaced points, each with the width drawn there.
import type { Stroke, StrokeNode } from "@kinda-sketchy/document";
import { cubicAt, type Point } from "@kinda-sketchy/geometry";

export interface CentrePoint {
  readonly x: number;
  readonly y: number;
  /** Distance from the start of the stroke. */
  readonly d: number;
  /** Pressure after easing between nodes, 0 to 1. */
  readonly p: number;
  /** How solid the line is here after easing between nodes, 0 to 1. */
  readonly alpha: number;
  /** The full width of the line here, in canvas pixels. */
  readonly width: number;
  /** Where it is on the curve: the piece between nodes `seg` and `seg + 1`, and how far along that piece. */
  readonly seg: number;
  readonly t: number;
}

/** The thinnest a tapered end gets, as a share of its width. */
const TIP = 0.1;

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

/**
 * Eases a value between nodes with a curve through its neighbours, so width changes smoothly through each
 * node instead of peaking there. Slopes are limited so the curve never overshoots its two ends.
 */
function ease(values: readonly number[], i: number, t: number): number {
  const [a, b] = [values[i]!, values[i + 1]!];
  const before = values[i - 1] ?? a;
  const after = values[i + 2] ?? b;
  const slope = (lo: number, mid: number, hi: number) => ((mid - lo) * (hi - mid) <= 0 ? 0 : (hi - lo) / 2);
  const [m0, m1] = [slope(before, a, b), slope(a, b, after)];
  const [t2, t3] = [t * t, t * t * t];
  const v = (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * b + (t3 - t2) * m1;
  return clamp(v, Math.min(a, b), Math.max(a, b));
}

const handles = (a: StrokeNode, b: StrokeNode): [Point, Point, Point, Point] => [
  a,
  { x: a.x + a.outX, y: a.y + a.outY },
  { x: b.x + b.inX, y: b.y + b.inY },
  b,
];

/** Points along the stroke about `step` canvas pixels apart, before widths are worked out. */
function along(nodes: readonly StrokeNode[], step: number) {
  const pressure = nodes.map((n) => n.pressure);
  const factor = nodes.map((n) => n.width);
  const alpha = nodes.map((n) => n.opacity ?? 1);
  const out: { x: number; y: number; d: number; p: number; w: number; a: number; seg: number; t: number }[] = [];
  const first = nodes[0];
  if (!first) return out;
  out.push({ x: first.x, y: first.y, d: 0, p: first.pressure, w: first.width, a: alpha[0]!, seg: 0, t: 0 });
  for (let i = 0; i < nodes.length - 1; i++) {
    const c = handles(nodes[i]!, nodes[i + 1]!);
    const rough =
      Math.hypot(c[1].x - c[0].x, c[1].y - c[0].y) +
      Math.hypot(c[2].x - c[1].x, c[2].y - c[1].y) +
      Math.hypot(c[3].x - c[2].x, c[3].y - c[2].y);
    const n = Math.max(1, Math.min(400, Math.ceil(rough / step)));
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const at = cubicAt(c[0], c[1], c[2], c[3], t);
      const last = out.at(-1)!;
      out.push({
        ...at,
        d: last.d + Math.hypot(at.x - last.x, at.y - last.y),
        p: ease(pressure, i, t),
        w: ease(factor, i, t),
        a: ease(alpha, i, t),
        seg: i,
        t,
      });
    }
  }
  return out;
}

/** How much of the width is left at a distance from the nearer end, for the brush's taper. */
function taperAt(stroke: Stroke, length: number, d: number): number {
  const reach = stroke.brush.taper * Math.min(length / 3, stroke.brush.size * 6);
  if (reach <= 0) return 1;
  const [fromStart, fromEnd] = [stroke.blunt[0] ? Infinity : d, stroke.blunt[1] ? Infinity : length - d];
  const x = Math.min(fromStart, fromEnd) / reach;
  return x >= 1 ? 1 : TIP + (1 - TIP) * Math.sin((clamp(x) * Math.PI) / 2);
}

/** The width of the line for a pressure and a hand-set width factor, before any taper. */
export const widthFor = (stroke: Stroke, pressure: number, factor: number) =>
  stroke.brush.size * factor * (1 - stroke.brush.pressure + stroke.brush.pressure * clamp(pressure));

/** The stroke's middle line, in its own space, with the width at each point. */
export function centreline(stroke: Stroke, step = 1): CentrePoint[] {
  const points = along(stroke.nodes, step);
  const length = points.at(-1)?.d ?? 0;
  return points.map((q) => ({
    x: q.x,
    y: q.y,
    d: q.d,
    p: q.p,
    alpha: Math.max(0, Math.min(1, q.a)),
    seg: q.seg,
    t: q.t,
    width: Math.max(0.01, widthFor(stroke, q.p, q.w) * taperAt(stroke, length, q.d)),
  }));
}

/** Points exactly `step` apart, measured from where the original stroke began, for stamping texture. */
export function evenlyAlong(line: readonly CentrePoint[], step: number, start: number) {
  const out: (Omit<CentrePoint, "seg" | "t"> & { index: number; dx: number; dy: number })[] = [];
  if (line.length < 2) return out;
  let index = Math.ceil(start / step - 1e-6);
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const span = b.d - a.d;
    if (span <= 0) continue;
    for (let at = index * step - start; at <= b.d; at = ++index * step - start) {
      if (at < a.d) continue;
      const t = (at - a.d) / span;
      const mix = (u: number, v: number) => u + (v - u) * t;
      out.push({
        x: mix(a.x, b.x),
        y: mix(a.y, b.y),
        d: at,
        p: mix(a.p, b.p),
        alpha: mix(a.alpha, b.alpha),
        width: mix(a.width, b.width),
        index,
        dx: (b.x - a.x) / span,
        dy: (b.y - a.y) / span,
      });
    }
  }
  return out;
}
