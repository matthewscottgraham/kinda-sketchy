// From pointer samples to a few curve points: smoothing that does not trail the pointer, then curve fitting.
// The fitting follows the well-known least-squares method (Schneider, 1990), written from the maths.
// Both were tried in prototype S4: 6.5 times fewer points than the input on real strokes.
import type { Point } from "./matrix";

/** One pointer reading. `p` is pressure from 0 to 1, `t` the time in milliseconds. */
export interface Sample {
  readonly x: number;
  readonly y: number;
  readonly p: number;
  readonly t: number;
}

/** A fitted point. Handles are offsets from the point. */
export interface FitNode {
  x: number;
  y: number;
  inX: number;
  inY: number;
  outX: number;
  outY: number;
  pressure: number;
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const unit = (x: number, y: number): Point => {
  const l = Math.hypot(x, y) || 1;
  return { x: x / l, y: y / l };
};
const DEG = 180 / Math.PI;

/** A bend sharper than this, with fairly straight line either side, is a corner and is never smoothed away. */
const CORNER = 55;
/** How far either side of a point, in canvas pixels, decides whether it is a corner. */
const CORNER_REACH = 7;

/**
 * Smooths a line without making it trail or shrinking loops. Each sample is replaced by a small curve
 * fitted to its neighbours before and after it in time. `amount` runs from 0 to 1.
 * Only the last moments of a stroke still in progress can change as more samples arrive.
 */
export function smoothLine(raw: readonly Sample[], amount: number): Sample[] {
  const n = raw.length;
  const sigma = amount * 45;
  const out = raw.map((q) => ({ ...q }));
  if (n < 4 || !sigma) return out;

  const turn = new Float32Array(n);
  for (let i = 1; i < n - 1; i++) {
    let [a, b] = [i, i];
    while (a > 0 && dist(raw[a]!, raw[i]!) < CORNER_REACH) a--;
    while (b < n - 1 && dist(raw[b]!, raw[i]!) < CORNER_REACH) b++;
    if (dist(raw[a]!, raw[i]!) < CORNER_REACH * 0.7 || dist(raw[b]!, raw[i]!) < CORNER_REACH * 0.7) continue;
    const u = unit(raw[i]!.x - raw[a]!.x, raw[i]!.y - raw[a]!.y);
    const v = unit(raw[b]!.x - raw[i]!.x, raw[b]!.y - raw[i]!.y);
    turn[i] = Math.acos(Math.max(-1, Math.min(1, u.x * v.x + u.y * v.y))) * DEG;
    if (turn[i]! <= CORNER) continue;
    // A bend is only a corner if the line is fairly straight on both sides of it.
    const far = (j: number, step: number) => {
      let k = j;
      while (k + step >= 0 && k + step < n && dist(raw[k]!, raw[j]!) < CORNER_REACH * 1.6) k += step;
      return k;
    };
    const [a2, b2] = [far(a, -1), far(b, 1)];
    const s = unit(raw[a]!.x - raw[a2]!.x, raw[a]!.y - raw[a2]!.y);
    const e = unit(raw[b2]!.x - raw[b]!.x, raw[b2]!.y - raw[b]!.y);
    if (s.x * u.x + s.y * u.y < 0.87 || e.x * v.x + e.y * v.y < 0.87) turn[i] = 0;
  }

  const cuts = [0];
  for (let i = 1; i < n - 1; i++) {
    if (turn[i]! <= CORNER) continue;
    let best = true;
    for (let j = Math.max(1, i - 8); j <= Math.min(n - 2, i + 8); j++)
      if (dist(raw[j]!, raw[i]!) < CORNER_REACH * 2 && (turn[j]! > turn[i]! || (turn[j] === turn[i] && j < i)))
        best = false;
    if (best) cuts.push(i);
  }
  cuts.push(n - 1);

  // A weighted least-squares parabola through the neighbours, in time, between corners.
  for (let c = 0; c < cuts.length - 1; c++) {
    const [lo, hi] = [cuts[c]!, cuts[c + 1]!];
    for (let i = lo + 1; i < hi; i++) {
      let [s0, s1, s2, s3, s4] = [0, 0, 0, 0, 0];
      const r = [
        [0, 0, 0],
        [0, 0, 0],
      ] as [number, number, number][];
      for (const step of [-1, 1])
        for (let j = step < 0 ? i : i + 1; j >= lo && j <= hi; j += step) {
          const t = (raw[j]!.t - raw[i]!.t) / sigma;
          if (Math.abs(t) > 2.5) break;
          const w = Math.exp((-t * t) / 2);
          const t2 = t * t;
          s0 += w;
          s1 += w * t;
          s2 += w * t2;
          s3 += w * t2 * t;
          s4 += w * t2 * t2;
          const d = [raw[j]!.x - raw[i]!.x, raw[j]!.y - raw[i]!.y];
          for (const k of [0, 1]) {
            r[k]![0] += w * d[k]!;
            r[k]![1] += w * d[k]! * t;
            r[k]![2] += w * d[k]! * t2;
          }
        }
      const det = s0 * (s2 * s4 - s3 * s3) - s1 * (s1 * s4 - s2 * s3) + s2 * (s1 * s3 - s2 * s2);
      if (Math.abs(det) < 1e-6) continue;
      const at = (q: [number, number, number]) =>
        (q[0] * (s2 * s4 - s3 * s3) - s1 * (q[1] * s4 - q[2] * s3) + s2 * (q[1] * s3 - q[2] * s2)) / det;
      out[i] = { ...out[i]!, x: raw[i]!.x + at(r[0]!), y: raw[i]!.y + at(r[1]!) };
    }
  }

  // Pressure is smoothed over a short window, so a shaky hand does not make the width flicker.
  for (let i = 0; i < n; i++) {
    let [sum, weight] = [0, 0];
    for (let j = i; j >= 0 && raw[i]!.t - raw[j]!.t < 30; j--) {
      const k = Math.exp(-(((raw[i]!.t - raw[j]!.t) / 12) ** 2) / 2);
      sum += raw[j]!.p * k;
      weight += k;
    }
    for (let j = i + 1; j < n && raw[j]!.t - raw[i]!.t < 30; j++) {
      const k = Math.exp(-(((raw[j]!.t - raw[i]!.t) / 12) ** 2) / 2);
      sum += raw[j]!.p * k;
      weight += k;
    }
    out[i] = { ...out[i]!, p: sum / weight };
  }
  return out;
}

type Cubic = [Point, Point, Point, Point];

const bezier = (c: Cubic, t: number): Point => {
  const u = 1 - t;
  const [a, b, d, e] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return { x: a * c[0].x + b * c[1].x + d * c[2].x + e * c[3].x, y: a * c[0].y + b * c[1].y + d * c[2].y + e * c[3].y };
};

/** The direction at sample `i`, from the samples within `reach` on one side, or both when `side` is 0. */
function tangent(q: readonly Sample[], i: number, side: number, lo: number, hi: number, reach: number): Point {
  let [a, b] = [i, i];
  if (side >= 0) while (b < hi && dist(q[b]!, q[i]!) < reach) b++;
  if (side <= 0) while (a > lo && dist(q[a]!, q[i]!) < reach) a--;
  return side < 0 ? unit(q[a]!.x - q[i]!.x, q[a]!.y - q[i]!.y) : unit(q[b]!.x - q[a]!.x, q[b]!.y - q[a]!.y);
}

/** The cubic through samples a to b with the given end directions that fits best, by least squares. */
function solve(q: readonly Sample[], a: number, b: number, u: number[], t1: Point, t2: Point): Cubic {
  let [c00, c01, c11, x0, x1] = [0, 0, 0, 0, 0];
  const [P, Q] = [q[a]!, q[b]!];
  for (let i = a; i <= b; i++) {
    const t = u[i - a]!;
    const v = 1 - t;
    const [b1, b2] = [3 * v * v * t, 3 * v * t * t];
    const [b0, b3] = [v * v * v + b1, t * t * t + b2];
    const [ax, ay, bx, by] = [t1.x * b1, t1.y * b1, t2.x * b2, t2.y * b2];
    const [rx, ry] = [q[i]!.x - P.x * b0 - Q.x * b3, q[i]!.y - P.y * b0 - Q.y * b3];
    c00 += ax * ax + ay * ay;
    c01 += ax * bx + ay * by;
    c11 += bx * bx + by * by;
    x0 += ax * rx + ay * ry;
    x1 += bx * rx + by * ry;
  }
  const det = c00 * c11 - c01 * c01;
  const span = dist(P, Q);
  let [l, r] = [0, 0];
  if (Math.abs(det) > 1e-9) [l, r] = [(x0 * c11 - x1 * c01) / det, (c00 * x1 - c01 * x0) / det];
  let arc = 0;
  for (let i = a; i < b; i++) arc += dist(q[i]!, q[i + 1]!);
  // Handles that are tiny, backwards or far too long mean the fit failed. A third of the length is a safe guess.
  if (!(l > span * 0.01 && r > span * 0.01 && l < arc * 1.5 && r < arc * 1.5)) l = r = arc / 3;
  return [P, { x: P.x + t1.x * l, y: P.y + t1.y * l }, { x: Q.x + t2.x * r, y: Q.y + t2.y * r }, Q];
}

/** One Newton step that moves `t` to the point on the curve closest to `p`. */
function newton(c: Cubic, p: Point, t: number): number {
  const at = bezier(c, t);
  const d = (i: number) => ({ x: 3 * (c[i + 1]!.x - c[i]!.x), y: 3 * (c[i + 1]!.y - c[i]!.y) });
  const [a, b, e] = [d(0), d(1), d(2)];
  const u = 1 - t;
  const [x, y] = [u * u * a.x + 2 * u * t * b.x + t * t * e.x, u * u * a.y + 2 * u * t * b.y + t * t * e.y];
  const [X, Y] = [2 * (u * (b.x - a.x) + t * (e.x - b.x)), 2 * (u * (b.y - a.y) + t * (e.y - b.y))];
  const [dx, dy] = [at.x - p.x, at.y - p.y];
  const den = x * x + y * y + dx * X + dy * Y;
  return Math.abs(den) < 1e-9 ? t : Math.max(0, Math.min(1, t - (dx * x + dy * y) / den));
}

export interface FitOptions {
  /** How far the curve may stray from the samples, in canvas pixels. */
  tolerance?: number;
  /** How far the pressure may stray, from 0 to 1. */
  pressureTolerance?: number;
}

/** The fewest curve points that follow the samples within the tolerance. Sharp corners stay sharp. */
export function fitStroke(input: readonly Sample[], options: FitOptions = {}): FitNode[] {
  const tol = options.tolerance ?? 0.4;
  const ptol = options.pressureTolerance ?? 0.05;
  // Samples on top of each other add nothing but can break the maths.
  const q: Sample[] = [];
  for (const s of input) {
    const last = q.at(-1);
    if (!last || dist(s, last) > 0.05) q.push(s);
    else q[q.length - 1] = { ...last, p: Math.max(last.p, s.p) };
  }
  const node = (s: Sample): FitNode => ({ x: s.x, y: s.y, inX: 0, inY: 0, outX: 0, outY: 0, pressure: s.p });
  if (q.length < 2) return q.map(node);

  const n = q.length;
  const reach = Math.max(4, tol * 8);
  const turn = q.map((_, i) => {
    if (!i || i === n - 1) return 0;
    const a = tangent(q, i, -1, 0, n - 1, reach);
    const b = tangent(q, i, 1, 0, n - 1, reach);
    return 180 - Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y))) * DEG;
  });
  // Real corners: the sharpest sample wherever the direction turns a lot over a short distance.
  const cuts = [0];
  for (let i = 1; i < n - 1; i++) {
    if (turn[i]! < 60) continue;
    let best = true;
    for (let j = i - 1; j >= 0 && dist(q[j]!, q[i]!) < reach; j--) if (turn[j]! >= turn[i]!) best = false;
    for (let j = i + 1; j < n && dist(q[j]!, q[i]!) < reach; j++) if (turn[j]! > turn[i]!) best = false;
    if (best && dist(q[i]!, q[cuts.at(-1)!]!) > tol) cuts.push(i);
  }
  cuts.push(n - 1);

  const pieces: { c: Cubic; a: number; b: number }[] = [];
  const fitPart = (a: number, b: number, t1: Point, t2: Point, lo: number, hi: number) => {
    let u = [0];
    for (let i = a + 1; i <= b; i++) u.push(u.at(-1)! + dist(q[i]!, q[i - 1]!));
    const length = u.at(-1)! || 1;
    u = u.map((v) => v / length);
    let c: Cubic = solve(q, a, b, u, t1, t2);
    let worst = 0;
    let at = (a + b) >> 1;
    for (let k = 0; k < 6; k++) {
      c = solve(q, a, b, u, t1, t2);
      worst = 0;
      at = (a + b) >> 1;
      for (let i = a + 1; i < b; i++) {
        const z = dist(bezier(c, u[i - a]!), q[i]!);
        if (z > worst) [worst, at] = [z, i];
      }
      if (worst <= tol || worst > tol * 6) break;
      u = u.map((t, i) => newton(c, q[a + i]!, t));
    }
    // Pressure changes in a straight line along each piece, so a piece is split where it strays too far.
    let [pworst, pat] = [0, at];
    for (let i = a + 1; i < b; i++) {
      const z = Math.abs(q[a]!.p + (q[b]!.p - q[a]!.p) * u[i - a]! - q[i]!.p);
      if (z > pworst) [pworst, pat] = [z, i];
    }
    if (b - a < 2 || (worst <= tol && pworst <= ptol)) return void pieces.push({ c, a, b });
    const m = Math.max(a + 1, Math.min(b - 1, worst > tol ? at : pat));
    const t = tangent(q, m, 0, lo, hi, reach);
    fitPart(a, m, t1, { x: -t.x, y: -t.y }, lo, hi);
    fitPart(m, b, t, t2, lo, hi);
  };
  for (let k = 0; k < cuts.length - 1; k++) {
    const [a, b] = [cuts[k]!, cuts[k + 1]!];
    fitPart(a, b, tangent(q, a, 1, a, b, reach / 2), tangent(q, b, -1, a, b, reach / 2), a, b);
  }

  const out: FitNode[] = [];
  for (const { c, a, b } of pieces) {
    const [P, C, D, Q] = c;
    if (!out.length) out.push(node(q[a]!));
    const last = out.at(-1)!;
    last.outX = C.x - P.x;
    last.outY = C.y - P.y;
    out.push({ ...node(q[b]!), inX: D.x - Q.x, inY: D.y - Q.y });
  }
  const round = (v: number) => Math.round(v * 100) / 100 || 0;
  for (const o of out) for (const k of Object.keys(o) as (keyof FitNode)[]) o[k] = round(o[k]);
  return out;
}
