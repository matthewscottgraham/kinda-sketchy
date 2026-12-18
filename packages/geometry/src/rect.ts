import { apply, type Matrix, type Point } from "./matrix";

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export const EMPTY: Rect = { x: Infinity, y: Infinity, width: -Infinity, height: -Infinity };

export const isEmpty = (r: Rect) => !(r.width >= 0 && r.height >= 0);

/** The smallest rectangle around all the points. */
export function around(points: Iterable<Point>): Rect {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y } of points) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return x0 > x1 ? EMPTY : { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export function union(a: Rect, b: Rect): Rect {
  if (isEmpty(a)) return b;
  if (isEmpty(b)) return a;
  return around([
    { x: a.x, y: a.y },
    { x: a.x + a.width, y: a.y + a.height },
    { x: b.x, y: b.y },
    { x: b.x + b.width, y: b.y + b.height },
  ]);
}

export const intersects = (a: Rect, b: Rect) =>
  !isEmpty(a) &&
  !isEmpty(b) &&
  a.x <= b.x + b.width &&
  b.x <= a.x + a.width &&
  a.y <= b.y + b.height &&
  b.y <= a.y + a.height;

export const contains = (r: Rect, p: Point) =>
  p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;

export const grow = (r: Rect, by: number): Rect =>
  isEmpty(r) ? r : { x: r.x - by, y: r.y - by, width: r.width + 2 * by, height: r.height + 2 * by };

/** The rectangle around a transformed rectangle. */
export function transformRect(m: Matrix, r: Rect): Rect {
  if (isEmpty(r)) return r;
  const corners = [
    { x: r.x, y: r.y },
    { x: r.x + r.width, y: r.y },
    { x: r.x, y: r.y + r.height },
    { x: r.x + r.width, y: r.y + r.height },
  ];
  return around(corners.map((p) => apply(m, p)));
}

/** Two corners in any order, as a rectangle. */
export const between = (a: Point, b: Point): Rect => around([a, b]);
