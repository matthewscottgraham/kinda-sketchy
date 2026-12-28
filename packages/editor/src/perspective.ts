// Where a perspective's lines run, what the pointer is over, and how a drawn line is pulled onto a receding line.
// Geometry only: nothing here knows about tools, the renderer or the app.
import {
  DEFAULT_PERSPECTIVE_OPACITY,
  DEFAULT_RAYS,
  newId,
  VANISHING_COLOURS,
  type Canvas,
  type Id,
  type Perspective,
  type VanishingPoint,
} from "@kinda-sketchy/document";
import type { Point } from "@kinda-sketchy/geometry";
import { toScreen, type View } from "./view";

/** Where a vanishing point sits on the canvas. One on the horizon takes its height from it. */
export const vanishingAt = (p: Perspective, v: VanishingPoint): Point => ({ x: v.x, y: v.y ?? p.horizon });

/** A point is on the horizon while it has no height of its own. */
export const onHorizon = (v: VanishingPoint) => v.y === undefined;

/**
 * A perspective to start from, laid out for the canvas: one, two or three vanishing points with the eye line
 * across the middle. Two sit inside the canvas but well apart, and a third sits below it, as a worm's eye view.
 */
export function createPerspective(kind: 1 | 2 | 3, canvas: { width: number; height: number }): Perspective {
  const horizon = Math.round(canvas.height / 2);
  const [left, right] = [Math.round(canvas.width * -0.25), Math.round(canvas.width * 1.25)];
  const points: VanishingPoint[] =
    kind === 1
      ? [{ id: newId(), x: Math.round(canvas.width / 2) }]
      : [
          { id: newId(), x: left },
          { id: newId(), x: right },
        ];
  if (kind === 3) points.push({ id: newId(), x: Math.round(canvas.width / 2), y: Math.round(canvas.height * 2) });
  return {
    horizon,
    points: points.map((v, i) => ({ ...v, colour: VANISHING_COLOURS[i] })),
    rays: DEFAULT_RAYS,
    opacity: DEFAULT_PERSPECTIVE_OPACITY,
    snap: true,
    locked: false,
  };
}

/** The colour one vanishing point's lines are drawn in: its own, or the usual one for its place. */
export const vanishingColour = (perspective: Perspective, v: VanishingPoint): string | undefined =>
  v.colour ?? VANISHING_COLOURS[perspective.points.indexOf(v)];

/** One receding line, with the vanishing point it runs to, so each point's lines can be drawn in its colour. */
export interface PerspectiveLine {
  from: Point;
  to: Point;
  point: Id;
}

/** The ends of the lines a perspective draws, in screen pixels, long enough to cross the pane. */
export function perspectiveLines(
  perspective: Perspective,
  view: View,
  size: { width: number; height: number },
): PerspectiveLine[] {
  const lines: PerspectiveLine[] = [];
  const centre = { x: size.width / 2, y: size.height / 2 };
  const count = Math.max(1, Math.round(perspective.rays));
  for (const v of perspective.points) {
    const at = toScreen(view, vanishingAt(perspective, v));
    // Long enough to leave the pane from wherever the point sits, even far off screen.
    const reach = Math.hypot(size.width, size.height) + Math.hypot(at.x - centre.x, at.y - centre.y);
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * i) / count;
      const [dx, dy] = [Math.cos(angle) * reach, Math.sin(angle) * reach];
      lines.push({ from: { x: at.x - dx, y: at.y - dy }, to: { x: at.x + dx, y: at.y + dy }, point: v.id });
    }
  }
  return lines;
}

/** What a press would take hold of: a vanishing point, or the eye line. `reach` is in canvas pixels. */
export type PerspectiveGrip = { kind: "point"; id: Id } | { kind: "horizon" };

export function perspectiveAt(canvas: Canvas, p: Point, reach: number): PerspectiveGrip | null {
  const perspective = canvas.perspective;
  if (!perspective || perspective.locked) return null;
  // A point is picked up before the eye line, as they sit on top of each other.
  let best: { grip: PerspectiveGrip; d: number } | null = null;
  for (const v of perspective.points) {
    const at = vanishingAt(perspective, v);
    const d = Math.hypot(at.x - p.x, at.y - p.y);
    if (d <= reach * 2 && (!best || d < best.d)) best = { grip: { kind: "point", id: v.id }, d };
  }
  if (best) return best.grip;
  return Math.abs(p.y - perspective.horizon) <= reach ? { kind: "horizon" } : null;
}

/** How close, in degrees, a drawn line has to be to a receding line before it is pulled onto it. */
export const RAY_REACH = 7;

/**
 * Pulls the far end of a line onto the line running from a vanishing point through its start, when it is
 * already close to one. Returns the end unchanged when no vanishing point is near enough.
 */
export function snapToVanishing(
  perspective: Perspective | null,
  start: Point,
  end: Point,
  reachDegrees = RAY_REACH,
): { point: Point; vanishing: Id | null } {
  if (!perspective || !perspective.snap) return { point: end, vanishing: null };
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  if (!length) return { point: end, vanishing: null };
  const drawn = Math.atan2(end.y - start.y, end.x - start.x);
  const limit = (reachDegrees * Math.PI) / 180;
  let best: { angle: number; off: number; id: Id } | null = null;
  for (const v of perspective.points) {
    const at = vanishingAt(perspective, v);
    if (at.x === start.x && at.y === start.y) continue;
    const towards = Math.atan2(start.y - at.y, start.x - at.x);
    // Either way along the line through the vanishing point counts.
    for (const angle of [towards, towards + Math.PI]) {
      let off = Math.abs(((drawn - angle + Math.PI) % (Math.PI * 2)) - Math.PI);
      off = Math.min(off, Math.PI * 2 - off);
      if (off <= limit && (!best || off < best.off)) best = { angle, off, id: v.id };
    }
  }
  if (!best) return { point: end, vanishing: null };
  return {
    point: { x: start.x + Math.cos(best.angle) * length, y: start.y + Math.sin(best.angle) * length },
    vanishing: best.id,
  };
}
