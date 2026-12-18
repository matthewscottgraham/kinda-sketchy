// What happens when the pointer goes down, moves and comes up on a canvas. Each tool is one object,
// so a new tool never changes the others.
import {
  addObject,
  moveObjects,
  newId,
  type Canvas,
  type Edit,
  type Id,
  type KnownObject,
  type Line,
  type Paint,
  type Shape,
} from "@kinda-sketchy/document";
import { between, translation, type Matrix, type Point, type Rect } from "@kinda-sketchy/geometry";
import { hitTest, objectsIn, parentsOf } from "./hit";
import { panBy, toCanvas, type View } from "./view";

export interface Pointer {
  /** In screen pixels, relative to the pane. */
  readonly screen: Point;
  readonly shift: boolean;
  readonly alt: boolean;
}

/** The style new shapes are drawn with. */
export interface Style extends Paint {
  readonly sides: number;
}

/** What a tool can see and change. The app supplies it, so tools never touch the app's state directly. */
export interface ToolContext {
  canvas(): Canvas;
  view(): View;
  setView(view: View): void;
  selection(): readonly Id[];
  select(ids: readonly Id[]): void;
  /** Edits with the same gesture become one undo step. */
  edit(edit: Edit<Canvas>, gesture?: string): void;
  /** The layer new objects go into, or a reason they cannot. */
  targetLayer(): { id: Id } | { problem: string };
  style(): Style;
  /** Shown to the user, such as why nothing was drawn. */
  tell(message: string): void;
}

/** Drawn over the canvas while a tool is busy. Paths are in canvas pixels. */
export interface ToolOverlay {
  preview?: { object: KnownObject; matrix: Matrix } | null;
  box?: Rect | null;
}

export interface Tool {
  readonly id: ToolId;
  down(ctx: ToolContext, p: Pointer): void;
  move(ctx: ToolContext, p: Pointer): void;
  up(ctx: ToolContext, p: Pointer): void;
  /** Escape, or the pointer was taken away. Leaves things as they were before the drag. */
  cancel(ctx: ToolContext): void;
  overlay(): ToolOverlay;
}

export type ToolId = "select" | "hand" | Shape["type"];

/** Clicks within this many screen pixels of a thin line still hit it. */
const REACH = 4;
/** A drag shorter than this, in screen pixels, is a click. */
const CLICK = 3;

const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) > CLICK;

export function selectTool(): Tool {
  type Drag =
    | { kind: "move"; start: Point; last: Point; gesture: string; moved: boolean }
    | { kind: "box"; start: Point; now: Point; additive: boolean; before: readonly Id[] };
  let drag: Drag | null = null;

  return {
    id: "select",
    down(ctx, p) {
      const view = ctx.view();
      const at = toCanvas(view, p.screen);
      const hit = hitTest(ctx.canvas(), at, REACH / view.zoom);
      const selected = ctx.selection();
      if (hit) {
        if (p.shift) {
          ctx.select(selected.includes(hit) ? selected.filter((id) => id !== hit) : [...selected, hit]);
          drag = null;
          return;
        }
        if (!selected.includes(hit)) ctx.select([hit]);
        drag = { kind: "move", start: p.screen, last: at, gesture: `move-${newId()}`, moved: false };
      } else {
        if (!p.shift) ctx.select([]);
        drag = { kind: "box", start: at, now: at, additive: p.shift, before: p.shift ? selected : [] };
      }
    },
    move(ctx, p) {
      if (!drag) return;
      const at = toCanvas(ctx.view(), p.screen);
      if (drag.kind === "move") {
        if (!drag.moved && !far(drag.start, p.screen)) return;
        drag.moved = true;
        const parents = parentsOf(ctx.canvas(), ctx.selection());
        const moves = [...parents].map(([id, parent]) => ({ id, parent }));
        if (moves.length) ctx.edit(moveObjects(moves, at.x - drag.last.x, at.y - drag.last.y), drag.gesture);
        drag.last = at;
      } else {
        drag.now = at;
        const { before } = drag;
        const inside = objectsIn(ctx.canvas(), between(drag.start, at));
        ctx.select([...before, ...inside.filter((id) => !before.includes(id))]);
      }
    },
    up() {
      drag = null;
    },
    cancel(ctx) {
      if (drag?.kind === "box") ctx.select(drag.before);
      drag = null;
    },
    overlay: () => ({ box: drag?.kind === "box" ? between(drag.start, drag.now) : null }),
  };
}

export function handTool(): Tool {
  let last: Point | null = null;
  return {
    id: "hand",
    down(_ctx, p) {
      last = p.screen;
    },
    move(ctx, p) {
      if (!last) return;
      ctx.setView(panBy(ctx.view(), p.screen.x - last.x, p.screen.y - last.y));
      last = p.screen;
    },
    up() {
      last = null;
    },
    cancel() {
      last = null;
    },
    overlay: () => ({}),
  };
}

/**
 * The box a drag makes. Shift makes it square, Alt grows it from the starting point.
 * Returns the top left and the size, in canvas pixels.
 */
export function dragBox(start: Point, now: Point, square: boolean, fromCentre: boolean): Rect {
  let [w, h] = [now.x - start.x, now.y - start.y];
  if (square) {
    const side = Math.max(Math.abs(w), Math.abs(h));
    [w, h] = [Math.sign(w || 1) * side, Math.sign(h || 1) * side];
  }
  if (fromCentre)
    return { x: start.x - Math.abs(w), y: start.y - Math.abs(h), width: Math.abs(w) * 2, height: Math.abs(h) * 2 };
  return {
    x: Math.min(start.x, start.x + w),
    y: Math.min(start.y, start.y + h),
    width: Math.abs(w),
    height: Math.abs(h),
  };
}

/** Shift keeps a line to steps of 45 degrees. */
export function snapAngle(start: Point, now: Point): Point {
  const [dx, dy] = [now.x - start.x, now.y - start.y];
  const step = Math.PI / 4;
  const angle = Math.round(Math.atan2(dy, dx) / step) * step;
  const length = Math.hypot(dx, dy);
  return { x: start.x + Math.cos(angle) * length, y: start.y + Math.sin(angle) * length };
}

/** Draws one type of shape by dragging out its box, or its two ends for a line. */
export function shapeTool(type: Shape["type"]): Tool {
  let start: Point | null = null;
  let made: Shape | null = null;

  function build(ctx: ToolContext, p: Pointer): Shape | null {
    if (!start) return null;
    const at = toCanvas(ctx.view(), p.screen);
    const style = ctx.style();
    const base = { id: made?.id ?? newId(), opacity: 1, visible: true, locked: false };
    if (type === "line") {
      const end = p.shift ? snapAngle(start, at) : at;
      const from = p.alt ? { x: 2 * start.x - end.x, y: 2 * start.y - end.y } : start;
      const line: Line = {
        type,
        ...base,
        transform: translation(from.x, from.y),
        x1: 0,
        y1: 0,
        x2: end.x - from.x,
        y2: end.y - from.y,
        stroke: style.stroke ?? style.fill ?? "#000000",
        strokeWidth: style.strokeWidth,
      };
      return line;
    }
    const box = dragBox(start, at, p.shift, p.alt);
    const paint = { fill: style.fill, stroke: style.stroke, strokeWidth: style.strokeWidth };
    const common = { ...base, ...paint, transform: translation(box.x, box.y), width: box.width, height: box.height };
    if (type === "rect") return { type, ...common, radius: 0 };
    if (type === "ellipse") return { type, ...common };
    return { type, ...common, sides: style.sides };
  }

  return {
    id: type,
    down(ctx, p) {
      const target = ctx.targetLayer();
      if ("problem" in target) {
        ctx.tell(target.problem);
        return;
      }
      start = toCanvas(ctx.view(), p.screen);
      made = null;
    },
    move(ctx, p) {
      if (start) made = build(ctx, p);
    },
    up(ctx, p) {
      if (!start) return;
      const shape = build(ctx, p);
      const target = ctx.targetLayer();
      // A click without a drag draws nothing, rather than a shape too small to see or select.
      const size = !shape
        ? 0
        : shape.type === "line"
          ? Math.hypot(shape.x2, shape.y2)
          : Math.max(shape.width, shape.height);
      if (shape && "id" in target && size * ctx.view().zoom > CLICK) {
        ctx.edit(addObject(target.id, shape));
        ctx.select([shape.id]);
      }
      start = null;
      made = null;
    },
    cancel() {
      start = null;
      made = null;
    },
    overlay: () => ({ preview: made ? { object: made, matrix: made.transform } : null }),
  };
}

export function createTool(id: ToolId): Tool {
  if (id === "select") return selectTool();
  if (id === "hand") return handTool();
  return shapeTool(id);
}
