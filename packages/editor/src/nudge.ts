// The nudge brush. Dragging it pushes nearby lines along with the pointer, hardest in the middle of the ring and
// fading to nothing at its edge, so lines bend instead of jumping. Lines with no points under the ring are given
// some, as a line fitted to two points has nothing to bend. It works on the layer new strokes go into, so other
// layers are safe. Shapes bend as strokes do: one becomes an outline of points the first time it is pushed, the
// same as editing its points by hand.
import { insertNode } from "@kinda-sketchy/brushes";
import {
  isEditable,
  newId,
  replaceObject,
  splitAt,
  toPathShape,
  type Canvas,
  type Edit,
  type Id,
  type PathNode,
  type PathShape,
  type SceneObject,
  type Stroke,
  type StrokeNode,
} from "@kinda-sketchy/document";
import { apply, cubicAt, IDENTITY, invert, multiply, type Matrix, type Point } from "@kinda-sketchy/geometry";
import type { Pointer, Tool, ToolContext } from "./tools";
import { toCanvas } from "./view";

export interface NudgeChoice {
  /** Across the ring, in canvas pixels. */
  readonly size: number;
  /** How far a point in the middle of the ring follows the pointer, from 0 to 1. */
  readonly strength: number;
}

/** How much a point `d` from the middle of a ring of radius `r` follows it: 1 in the middle, 0 at the edge. */
export function falloff(d: number, r: number): number {
  if (r <= 0 || d >= r) return 0;
  const left = 1 - (d / r) ** 2;
  return left * left;
}

/** How far `p` is from the piece of line between `a` and `b`. */
function toSegment(p: Point, a: Point, b: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0;
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

/** A line that can be bent: a stroke, or a shape seen as the outline of points it would become. */
type Bendable = { object: Stroke | PathShape; matrix: Matrix };

/** Everything that can be bent, however deeply it is grouped, with where it sits on the canvas. */
function bendablesIn(objects: readonly SceneObject[], parent: Matrix): Bendable[] {
  const found: Bendable[] = [];
  for (const o of objects) {
    if (o.type === "unknown" || o.type === "reference") continue;
    if (!o.visible || o.locked) continue;
    const matrix = multiply(parent, o.transform);
    if (o.type === "group") found.push(...bendablesIn(o.children, matrix));
    else if (o.type === "stroke") found.push({ object: o, matrix });
    // A shape becomes an outline of points the first time it is pushed, as editing its points by hand does.
    else if (isEditable(o)) found.push({ object: toPathShape(o), matrix });
  }
  return found;
}

/** Points this far apart, as a share of the ring's radius, are close enough to bend smoothly. */
const SPACING = 0.25;
/** However long the drag, a stroke stops gaining points here, so it cannot become unwieldy. */
const MOST_POINTS = 2000;
/** Places along a piece of line that are looked at to tell whether it runs through the ring. */
const LOOKS = 6;

const tip = (n: PathNode, side: "in" | "out"): Point =>
  side === "in" ? { x: n.x + n.inX, y: n.y + n.inY } : { x: n.x + n.outX, y: n.y + n.outY };

/** Whether the piece of line between two points comes within `radius` of the drag. */
function pieceNear(from: PathNode, to: PathNode, matrix: Matrix, a: Point, b: Point, radius: number): boolean {
  for (let k = 0; k <= LOOKS; k++) {
    const at = cubicAt(from, tip(from, "out"), tip(to, "in"), to, k / LOOKS);
    if (toSegment(apply(matrix, at), a, b) < radius) return true;
  }
  return false;
}

/**
 * Splits the pieces of line running through the ring until they are short enough to bend, without changing the
 * shape. A stroke fitted to two points has nothing under the ring to push, so it would otherwise not move.
 */
function withPoints<T extends PathNode>(
  nodes: readonly T[],
  matrix: Matrix,
  a: Point,
  b: Point,
  radius: number,
  split: (nodes: readonly T[], index: number, t: number) => readonly T[],
): readonly T[] {
  const apart = Math.max(1, radius * SPACING);
  let now = nodes;
  for (let i = 0; i < now.length - 1 && now.length < MOST_POINTS;) {
    const [from, to] = [apply(matrix, now[i]!), apply(matrix, now[i + 1]!)];
    if (Math.hypot(to.x - from.x, to.y - from.y) > apart && pieceNear(now[i]!, now[i + 1]!, matrix, a, b, radius))
      now = split(now, i, 0.5);
    else i++;
  }
  return now;
}

/** The edit for one move of the nudge brush, or null where it moved nothing. */
export function nudgeStrokes(
  canvas: Canvas,
  layerId: Id,
  a: Point,
  b: Point,
  choice: NudgeChoice,
): Edit<Canvas> | null {
  const layer = canvas.layers.find((l) => l.id === layerId);
  if (!layer) return null;
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  if (!dx && !dy) return null;
  const radius = choice.size / 2;
  const strength = Math.min(1, Math.max(0, choice.strength));
  // A long jump between two moves is walked in short steps, so a quick drag bends a line as a slow one does.
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / Math.max(1, radius / 2)));
  const moved: (Stroke | PathShape)[] = [];
  for (const { object, matrix } of bendablesIn(layer.objects, IDENTITY)) {
    // Turning a canvas distance into one inside the object leaves out the move, so only the scale and turn count.
    const back = invert([matrix[0], matrix[1], matrix[2], matrix[3], 0, 0]);
    if (!back) continue;
    // A stroke's points carry a width and a pressure the splitter must keep; an outline's do not.
    const split =
      object.type === "stroke"
        ? (list: readonly StrokeNode[], i: number, t: number) => insertNode(list, i, t).nodes
        : (list: readonly PathNode[], i: number, t: number) => splitAt(list, i, t);
    let nodes: readonly PathNode[] = object.nodes;
    let touched = false;
    for (let step = 0; step < steps; step++) {
      const from = { x: a.x + (dx * step) / steps, y: a.y + (dy * step) / steps };
      const to = { x: a.x + (dx * (step + 1)) / steps, y: a.y + (dy * (step + 1)) / steps };
      /** How far a point follows this step of the pointer, from where it is now. */
      const push = (at: Point): Point => {
        const weight = falloff(toSegment(apply(matrix, at), from, to), radius) * strength;
        if (!weight) return { x: 0, y: 0 };
        touched = true;
        return apply(back, { x: (dx * weight) / steps, y: (dy * weight) / steps });
      };
      // Each point and each of its handles follows by its own share, so the curve eases out rather than kinking.
      nodes = withPoints(nodes, matrix, from, to, radius, split as never).map((n) => {
        const at = push(n);
        const into = push(tip(n, "in"));
        const out = push(tip(n, "out"));
        return {
          ...n,
          x: n.x + at.x,
          y: n.y + at.y,
          inX: n.inX + into.x - at.x,
          inY: n.inY + into.y - at.y,
          outX: n.outX + out.x - at.x,
          outY: n.outY + out.y - at.y,
        };
      });
    }
    if (!touched) continue;
    moved.push({ ...object, nodes } as Stroke | PathShape);
  }
  if (!moved.length) return null;
  return { label: "Nudge Lines", change: (c) => moved.forEach((o) => replaceObject("Nudge Lines", o).change(c)) };
}

export function nudgeTool(): Tool {
  let last: Point | null = null;
  let layer: Id | null = null;
  let gesture = "";
  let ring: Point | null = null;
  let size = 0;

  function sweep(ctx: ToolContext, p: Pointer) {
    const now = toCanvas(ctx.view(), p.screen);
    ring = now;
    if (!last || !layer) return;
    const choice = ctx.nudge();
    size = choice.size;
    const edit = nudgeStrokes(ctx.canvas(), layer, last, now, choice);
    if (edit) ctx.edit(edit, gesture);
    last = now;
  }

  const stop = () => {
    last = null;
    layer = null;
  };

  return {
    id: "nudge",
    down(ctx, p) {
      const target = ctx.targetLayer();
      if ("problem" in target) {
        ctx.tell(target.problem);
        return;
      }
      layer = target.id;
      gesture = newId();
      last = toCanvas(ctx.view(), p.screen);
      sweep(ctx, p);
    },
    move(ctx, p) {
      for (const q of p.between ?? []) sweep(ctx, q);
      sweep(ctx, p);
    },
    up: (ctx, p) => {
      sweep(ctx, p);
      stop();
    },
    // What has been pushed stays pushed: Undo puts it back.
    cancel: stop,
    hover(ctx, p) {
      ring = toCanvas(ctx.view(), p.screen);
      size = ctx.nudge().size;
      return null;
    },
    leave: () => void (ring = null),
    overlay: () => ({ ring: ring && { at: ring, radius: size / 2 } }),
  };
}
