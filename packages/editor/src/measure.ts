// The numbers shown beside what is being drawn or dragged. The tools say what to show and where, in canvas
// pixels; the interface places the labels. Everything here is in the canvas's own pixels, the app's only unit.
import type { Matrix, Point, Rect } from "@kinda-sketchy/geometry";
import { apply } from "@kinda-sketchy/geometry";

/** A number shown beside the work, placed at a point on the canvas. */
export interface Measure {
  readonly at: Point;
  readonly text: string;
}

/** A length in canvas pixels: whole numbers once it is past 10, where a tenth no longer tells anyone anything. */
export const lengthText = (v: number) => {
  const n = Math.abs(v) < 10 ? Math.round(v * 10) / 10 : Math.round(v);
  return `${n === 0 ? 0 : n}`;
};

/** An angle in whole degrees, from -180 to 180. */
export const angleText = (degrees: number) => {
  const turned = Math.round(((degrees % 360) + 540) % 360) - 180;
  return `${turned === -180 ? 180 : turned}\u00b0`;
};

/** The size of a box, beside its bottom right corner. */
export const sizeMeasure = (box: Rect): Measure => ({
  at: { x: box.x + box.width, y: box.y + box.height },
  text: `${lengthText(box.width)} \u00d7 ${lengthText(box.height)}`,
});

/** The length and angle of a line, at its middle. */
export const lineMeasure = (from: Point, to: Point): Measure => ({
  at: { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 },
  text: `${lengthText(Math.hypot(to.x - from.x, to.y - from.y))} at ${angleText(
    (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI,
  )}`,
});

/** How far something has been moved, beside where it now is. */
export const moveMeasure = (at: Point, dx: number, dy: number): Measure => ({
  at,
  text: `${lengthText(dx)}, ${lengthText(dy)}`,
});

/** A box's new size, with what it is as a share of the old, beside its bottom right corner. */
export function scaleMeasure(box: Rect, matrix: Matrix, was: Rect): Measure {
  const corner = apply(matrix, { x: box.x + box.width, y: box.y + box.height });
  const across = was.width ? Math.round((box.width / was.width) * 100) : 100;
  const down = was.height ? Math.round((box.height / was.height) * 100) : 100;
  return {
    at: corner,
    text: `${lengthText(box.width)} \u00d7 ${lengthText(box.height)} (${across}%, ${down}%)`,
  };
}

/** How far something has been turned, beside the point it turns about. */
export const turnMeasure = (at: Point, degrees: number): Measure => ({ at, text: angleText(degrees) });
