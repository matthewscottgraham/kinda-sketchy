// 2D affine transforms, as [a, b, c, d, e, f] in the order SVG and Canvas use.

export type Matrix = readonly [number, number, number, number, number, number];
export interface Point {
  readonly x: number;
  readonly y: number;
}

export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

export const isIdentity = (m: Matrix) => m.every((v, i) => v === IDENTITY[i]);

/** `outer` applied after `inner`. */
export function multiply(outer: Matrix, inner: Matrix): Matrix {
  const [a, b, c, d, e, f] = outer;
  const [A, B, C, D, E, F] = inner;
  return [a * A + c * B, b * A + d * B, a * C + c * D, b * C + d * D, a * E + c * F + e, b * E + d * F + f];
}

/** Null when the transform squashes everything flat and cannot be undone. */
export function invert([a, b, c, d, e, f]: Matrix): Matrix | null {
  const det = a * d - b * c;
  if (!det || !Number.isFinite(det)) return null;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

export const apply = ([a, b, c, d, e, f]: Matrix, { x, y }: Point): Point => ({
  x: a * x + c * y + e,
  y: b * x + d * y + f,
});

export const translation = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y];
export const scaling = (s: number): Matrix => [s, 0, 0, s, 0, 0];

/** How much a transform stretches lengths, on average. Used to keep line widths and tolerances right. */
export const scaleOf = ([a, b, c, d]: Matrix) => Math.sqrt(Math.abs(a * d - b * c));

/** Turns by `angle` radians, clockwise on screen, around a point. */
export function rotationAround(angle: number, at: Point): Matrix {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return [cos, sin, -sin, cos, at.x - cos * at.x + sin * at.y, at.y - sin * at.x - cos * at.y];
}

/** Stretches by different amounts across and down, keeping a point where it is. A negative amount flips. */
export const scalingAround = (sx: number, sy: number, at: Point): Matrix => [
  sx,
  0,
  0,
  sy,
  at.x - sx * at.x,
  at.y - sy * at.y,
];

/** How far a transform turns, in radians. */
export const angleOf = ([a, b]: Matrix) => Math.atan2(b, a);

/**
 * The change `change`, made in another space, as seen in this one: `space` goes from this one to that one.
 * Used to turn an edit made on the canvas into the same edit inside a group.
 */
export function within(space: Matrix, change: Matrix): Matrix | null {
  const back = invert(space);
  return back && multiply(back, multiply(change, space));
}
