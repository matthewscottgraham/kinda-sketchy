// Outlines made of straight lines and cubic curves, with everything needed to draw and hit test them.
import { apply, type Matrix, type Point } from "./matrix";
import { around, type Rect } from "./rect";

export type Segment =
  | { readonly kind: "move"; readonly to: Point }
  | { readonly kind: "line"; readonly to: Point }
  | { readonly kind: "cubic"; readonly c1: Point; readonly c2: Point; readonly to: Point }
  | { readonly kind: "close" };

export type Path = readonly Segment[];

/** Bezier handles at this fraction of the radius make the closest quarter circle. */
const KAPPA = 0.5522847498;

export const rectPath = (w: number, h: number, radius = 0): Path => {
  const r = Math.max(0, Math.min(radius, Math.abs(w) / 2, Math.abs(h) / 2));
  if (!r)
    return [
      { kind: "move", to: { x: 0, y: 0 } },
      { kind: "line", to: { x: w, y: 0 } },
      { kind: "line", to: { x: w, y: h } },
      { kind: "line", to: { x: 0, y: h } },
      { kind: "close" },
    ];
  const k = r * (1 - KAPPA);
  const p = (x: number, y: number) => ({ x, y });
  return [
    { kind: "move", to: p(r, 0) },
    { kind: "line", to: p(w - r, 0) },
    { kind: "cubic", c1: p(w - k, 0), c2: p(w, k), to: p(w, r) },
    { kind: "line", to: p(w, h - r) },
    { kind: "cubic", c1: p(w, h - k), c2: p(w - k, h), to: p(w - r, h) },
    { kind: "line", to: p(r, h) },
    { kind: "cubic", c1: p(k, h), c2: p(0, h - k), to: p(0, h - r) },
    { kind: "line", to: p(0, r) },
    { kind: "cubic", c1: p(0, k), c2: p(k, 0), to: p(r, 0) },
    { kind: "close" },
  ];
};

/** The ellipse that fills a w by h box at the origin. */
export function ellipsePath(w: number, h: number): Path {
  const [rx, ry, kx, ky] = [w / 2, h / 2, (w / 2) * KAPPA, (h / 2) * KAPPA];
  const p = (x: number, y: number) => ({ x: x + rx, y: y + ry });
  return [
    { kind: "move", to: p(rx, 0) },
    { kind: "cubic", c1: p(rx, ky), c2: p(kx, ry), to: p(0, ry) },
    { kind: "cubic", c1: p(-kx, ry), c2: p(-rx, ky), to: p(-rx, 0) },
    { kind: "cubic", c1: p(-rx, -ky), c2: p(-kx, -ry), to: p(0, -ry) },
    { kind: "cubic", c1: p(kx, -ry), c2: p(rx, -ky), to: p(rx, 0) },
    { kind: "close" },
  ];
}

/** A regular polygon with one point at the top, stretched to fill a w by h box at the origin. */
export function polygonPath(w: number, h: number, sides: number): Path {
  const n = Math.max(3, Math.round(sides));
  const corners = Array.from({ length: n }, (_, i) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return { x: Math.cos(angle), y: Math.sin(angle) };
  });
  const box = around(corners);
  const fit = (p: Point) => ({ x: ((p.x - box.x) / box.width) * w, y: ((p.y - box.y) / box.height) * h });
  return [...corners.map((p, i): Segment => ({ kind: i ? "line" : "move", to: fit(p) })), { kind: "close" }];
}

export const linePath = (a: Point, b: Point): Path => [
  { kind: "move", to: a },
  { kind: "line", to: b },
];

export function transformPath(m: Matrix, path: Path): Path {
  return path.map((s) => {
    switch (s.kind) {
      case "close":
        return s;
      case "cubic":
        return { kind: s.kind, c1: apply(m, s.c1), c2: apply(m, s.c2), to: apply(m, s.to) };
      default:
        return { kind: s.kind, to: apply(m, s.to) };
    }
  });
}

/** Steps along each curve, enough that the error stays under `tolerance`. */
function cubicSteps(a: Point, c1: Point, c2: Point, b: Point, tolerance: number) {
  const d =
    Math.hypot(c1.x - a.x, c1.y - a.y) + Math.hypot(c2.x - c1.x, c2.y - c1.y) + Math.hypot(b.x - c2.x, b.y - c2.y);
  return Math.min(64, Math.max(2, Math.ceil(Math.sqrt(d / tolerance))));
}

/** Each part of the outline as a list of points. A closed part ends where it began. */
export function flatten(path: Path, tolerance = 0.25): { points: Point[]; closed: boolean }[] {
  const parts: { points: Point[]; closed: boolean }[] = [];
  let current: { points: Point[]; closed: boolean } | null = null;
  for (const s of path) {
    if (s.kind === "move") {
      current = { points: [s.to], closed: false };
      parts.push(current);
      continue;
    }
    if (!current) continue;
    const last = current.points.at(-1)!;
    if (s.kind === "line") current.points.push(s.to);
    else if (s.kind === "cubic") {
      const n = cubicSteps(last, s.c1, s.c2, s.to, tolerance);
      for (let i = 1; i <= n; i++) {
        current.points.push(cubicAt(last, s.c1, s.c2, s.to, i / n));
      }
    } else {
      current.closed = true;
      current.points.push(current.points[0]!);
    }
  }
  return parts;
}

/** Bounds of the outline itself, without any line width. */
export const pathBounds = (path: Path): Rect => around(flatten(path).flatMap((p) => p.points));

/** Inside by the non-zero rule, which is how filled shapes are drawn. Open parts count as closed. */
export function insidePath(path: Path, p: Point): boolean {
  let winding = 0;
  for (const { points } of flatten(path)) {
    const ring = points[0] === points.at(-1) ? points : [...points, points[0]!];
    for (let i = 1; i < ring.length; i++) {
      const [a, b] = [ring[i - 1]!, ring[i]!];
      const cross = (b.x - a.x) * (p.y - a.y) - (p.x - a.x) * (b.y - a.y);
      if (a.y <= p.y && b.y > p.y && cross > 0) winding++;
      else if (a.y > p.y && b.y <= p.y && cross < 0) winding--;
    }
  }
  return winding !== 0;
}

function distanceToSegment(p: Point, a: Point, b: Point) {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** How far a point is from the outline. */
export function distanceToPath(path: Path, p: Point): number {
  let best = Infinity;
  for (const { points } of flatten(path))
    for (let i = 1; i < points.length; i++) best = Math.min(best, distanceToSegment(p, points[i - 1]!, points[i]!));
  return best;
}

/** The point a fraction `t` of the way along a cubic curve. */
export function cubicAt(a: Point, c1: Point, c2: Point, b: Point, t: number): Point {
  const u = 1 - t;
  const [w0, w1, w2, w3] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return { x: w0 * a.x + w1 * c1.x + w2 * c2.x + w3 * b.x, y: w0 * a.y + w1 * c1.y + w2 * c2.y + w3 * b.y };
}

/** Cuts a cubic curve in two at `t`, giving the handles either side of the new point and the new ends' handles. */
export function splitCubic(a: Point, c1: Point, c2: Point, b: Point, t: number) {
  const mix = (p: Point, q: Point) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
  const [ab, bc, cd] = [mix(a, c1), mix(c1, c2), mix(c2, b)];
  const [abc, bcd] = [mix(ab, bc), mix(bc, cd)];
  return { first: { c1: ab, c2: abc }, at: mix(abc, bcd), second: { c1: bcd, c2: cd } };
}

/** Whether a point is inside a shape drawn as a list of points, such as a lasso. */
export function insidePolygon(points: readonly Point[], p: Point): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [a, b] = [points[i]!, points[j]!];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
