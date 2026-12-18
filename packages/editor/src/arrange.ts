// Lining objects up, spacing them out and setting their size by number. Each returns one edit, so each is one undo step.
import { boundsOf, findObject, moveObjects, type Canvas, type Edit, type Id } from "@kinda-sketchy/document";
import {
  angleOf,
  EMPTY,
  invert,
  isEmpty,
  multiply,
  rotationAround,
  scalingAround,
  union,
  type Rect,
} from "@kinda-sketchy/geometry";
import { parentsOf } from "./hit";
import { frameCentre, placedOf, selectionFrame, transformEdit } from "./transform";

export type Alignment = "left" | "centre" | "right" | "top" | "middle" | "bottom";

interface Item {
  id: Id;
  parent: readonly [number, number, number, number, number, number];
  box: Rect;
}

function itemsOf(canvas: Canvas, ids: readonly Id[]): Item[] {
  return [...parentsOf(canvas, ids)].flatMap(([id, parent]) => {
    const found = findObject(canvas, id);
    const box = found ? boundsOf(found.object, parent) : EMPTY;
    return found && !isEmpty(box) ? [{ id, parent, box }] : [];
  });
}

/** Several moves, each by its own distance, as one step. */
function movesEdit(label: string, moves: { item: Item; dx: number; dy: number }[]): Edit<Canvas> {
  const edits = moves
    .filter((m) => m.dx || m.dy)
    .map((m) => moveObjects([{ id: m.item.id, parent: m.item.parent }], m.dx, m.dy));
  return { label, change: (c) => edits.forEach((e) => e.change(c)) };
}

const LABELS: Record<Alignment, string> = {
  left: "Align Left",
  centre: "Align Centres",
  right: "Align Right",
  top: "Align Top",
  middle: "Align Middles",
  bottom: "Align Bottom",
};

/** Lines objects up with the box around them all, or with the canvas when there is only one. */
export function alignEdit(canvas: Canvas, ids: readonly Id[], how: Alignment): Edit<Canvas> | null {
  const items = itemsOf(canvas, ids);
  if (!items.length) return null;
  const to =
    items.length === 1
      ? { x: 0, y: 0, width: canvas.width, height: canvas.height }
      : items.reduce((r, i) => union(r, i.box), EMPTY);
  return movesEdit(
    LABELS[how],
    items.map((item) => {
      const b = item.box;
      switch (how) {
        case "left":
          return { item, dx: to.x - b.x, dy: 0 };
        case "centre":
          return { item, dx: to.x + to.width / 2 - (b.x + b.width / 2), dy: 0 };
        case "right":
          return { item, dx: to.x + to.width - (b.x + b.width), dy: 0 };
        case "top":
          return { item, dx: 0, dy: to.y - b.y };
        case "middle":
          return { item, dx: 0, dy: to.y + to.height / 2 - (b.y + b.height / 2) };
        case "bottom":
          return { item, dx: 0, dy: to.y + to.height - (b.y + b.height) };
      }
    }),
  );
}

/** Spaces three or more objects so the gaps between them are the same, keeping the outermost ones still. */
export function distributeEdit(canvas: Canvas, ids: readonly Id[], axis: "x" | "y"): Edit<Canvas> | null {
  const items = itemsOf(canvas, ids);
  if (items.length < 3) return null;
  const [start, size] = axis === "x" ? (["x", "width"] as const) : (["y", "height"] as const);
  const sorted = [...items].sort((a, b) => a.box[start] - b.box[start]);
  const first = sorted[0]!.box;
  const last = sorted.at(-1)!.box;
  const used = sorted.reduce((sum, i) => sum + i.box[size], 0);
  const gap = (last[start] + last[size] - first[start] - used) / (sorted.length - 1);
  let next = first[start];
  const moves = sorted.map((item) => {
    const by = next - item.box[start];
    next += item.box[size] + gap;
    return { item, dx: axis === "x" ? by : 0, dy: axis === "y" ? by : 0 };
  });
  return movesEdit(axis === "x" ? "Distribute Across" : "Distribute Down", moves);
}

/** Moves objects by a distance on the canvas. */
export function nudgeEdit(canvas: Canvas, ids: readonly Id[], dx: number, dy: number): Edit<Canvas> | null {
  const items = itemsOf(canvas, ids);
  return items.length
    ? movesEdit(
        "Nudge",
        items.map((item) => ({ item, dx, dy })),
      )
    : null;
}

export interface Arrangement {
  /** The box around the selection on the canvas. Its corner is the position shown. */
  box: Rect;
  /** The size shown. For one object, its own size however it is turned. */
  width: number;
  height: number;
  /** In degrees, for one object. */
  angle: number | null;
}

export function arrangement(canvas: Canvas, ids: readonly Id[]): Arrangement | null {
  const items = itemsOf(canvas, ids);
  if (!items.length) return null;
  const box = items.reduce((r, i) => union(r, i.box), EMPTY);
  const frame = ids.length === 1 ? selectionFrame(canvas, ids) : null;
  if (!frame) return { box, width: box.width, height: box.height, angle: null };
  const [a, b, c, d] = frame.matrix;
  return {
    box,
    width: frame.box.width * Math.hypot(a, b),
    height: frame.box.height * Math.hypot(c, d),
    angle: (angleOf(frame.matrix) * 180) / Math.PI,
  };
}

/** Sets the position, size or angle of the selection from numbers typed in. */
export function arrangeEdit(
  canvas: Canvas,
  ids: readonly Id[],
  change: { x?: number; y?: number; width?: number; height?: number; angle?: number },
): Edit<Canvas> | null {
  const now = arrangement(canvas, ids);
  if (!now) return null;
  const { box } = now;
  if (change.x !== undefined || change.y !== undefined)
    return nudgeEdit(canvas, ids, (change.x ?? box.x) - box.x, (change.y ?? box.y) - box.y);
  const placed = placedOf(canvas, ids);
  if (change.width !== undefined || change.height !== undefined) {
    const sx = change.width !== undefined && now.width ? change.width / now.width : 1;
    const sy = change.height !== undefined && now.height ? change.height / now.height : 1;
    if (!(sx > 0 && sy > 0)) return null;
    const frame = ids.length === 1 ? selectionFrame(canvas, ids) : null;
    const back = frame && invert(frame.matrix);
    // One object stretches along its own sides, from its own corner, so a turned object is never skewed.
    const stretch =
      frame && back
        ? multiply(frame.matrix, multiply(scalingAround(sx, sy, { x: frame.box.x, y: frame.box.y }), back))
        : scalingAround(sx, sy, { x: box.x, y: box.y });
    return transformEdit("Resize", placed, stretch);
  }
  if (change.angle !== undefined && now.angle !== null) {
    const frame = selectionFrame(canvas, ids);
    if (!frame) return null;
    const by = ((change.angle - now.angle) * Math.PI) / 180;
    return transformEdit("Rotate", placed, rotationAround(by, frameCentre(frame)));
  }
  return null;
}

/** Turns the selection a quarter around its centre. */
export function quarterTurnEdit(canvas: Canvas, ids: readonly Id[], clockwise: boolean): Edit<Canvas> | null {
  const frame = selectionFrame(canvas, ids);
  if (!frame) return null;
  const label = clockwise ? "Rotate Clockwise" : "Rotate Anticlockwise";
  return transformEdit(
    label,
    placedOf(canvas, ids),
    rotationAround((clockwise ? 1 : -1) * (Math.PI / 2), frameCentre(frame)),
  );
}
