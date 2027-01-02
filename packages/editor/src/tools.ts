// What happens when the pointer goes down, moves and comes up on a canvas. Each tool is one object,
// so a new tool never changes the others.
import {
  addAbove,
  ADD_LABELS,
  addObject,
  addObjects,
  boundsOf,
  deleteGuides,
  guideAlong,
  guideAngle,
  moveGuide,
  turnGuide,
  moveHorizon,
  movePerspectivePoint,
  moveSymmetry,
  moveObjects,
  newId,
  SHAPE_NAMES,
  withNewIds,
  findObject,
  type Canvas,
  type Edit,
  type Id,
  type Placement,
  type KnownObject,
  type Line,
  type Paint,
  type Shape,
  type TextBox,
} from "@kinda-sketchy/document";
import {
  between,
  contains,
  EMPTY,
  invert,
  apply,
  translation,
  union,
  type Matrix,
  type Point,
  type Rect,
} from "@kinda-sketchy/geometry";
import { brushTool, type BrushChoice } from "./brush";
import { eraserTool, type EraserChoice } from "./eraser";
import { nudgeTool, type NudgeChoice } from "./nudge";
import { opacityTool } from "./opacity";
import { widthTool } from "./width";
import { eyedropperTool } from "./eyedropper";
import { gradientTool, type GradientChoice } from "./gradient";
import { fillTool } from "./fill";
import { regionTool } from "./regions";
import { textTool, type TextChoice, type Typing } from "./text";
import type { FillResult, InkLine } from "@kinda-sketchy/fill";
import { guideAt, hitTest, objectsIn, objectsInLasso, parentsOf } from "./hit";
import { lineMeasure, moveMeasure, scaleMeasure, sizeMeasure, turnMeasure, type Measure } from "./measure";
import { perspectiveAt, snapToVanishing, type PerspectiveGrip } from "./perspective";
import { symmetryAt, symmetryPreview, withSymmetry } from "./symmetry";
import { pointTool } from "./points";
import {
  SNAP_REACH,
  snapBox,
  snapPoint,
  snapTargets,
  type SnapLine,
  type SnapSettings,
  type SnapTargets,
} from "./snap";
import {
  frameHit,
  handleDirection,
  placedOf,
  rotateChange,
  scaleChange,
  selectionFrame,
  transformEdit,
  type Frame,
  type HandleId,
  type Placed,
  frameCentre,
} from "./transform";
import { panBy, toCanvas, type View } from "./view";
import type { TextLayout } from "@kinda-sketchy/text";

export interface Pointer {
  /** In screen pixels, relative to the pane. */
  readonly screen: Point;
  readonly shift: boolean;
  readonly alt: boolean;
  /** Cmd on macOS, Ctrl elsewhere. Held, it stops snapping. */
  readonly mod: boolean;
  /** 2 for the second click of a double click. */
  readonly clicks: number;
  /** 0 to 1. A mouse or trackpad reports 0.5 while pressed. */
  readonly pressure: number;
  /** A pen or stylus, so pressure is real. */
  readonly pen: boolean;
  /** When it happened, in milliseconds. */
  readonly time: number;
  /** Readings that arrived since the last move, oldest first, for tools that want every one. */
  readonly between?: readonly Pointer[];
}

/** The style new shapes are drawn with. */
export interface Style extends Omit<Paint, "fill"> {
  /** New shapes start with a plain colour. The gradient tool gives them a gradient afterwards. */
  readonly fill: string | null;
  readonly sides: number;
}

/** What a tool can see and change. The app supplies it, so tools never touch the app's state directly. */
export interface ToolContext {
  canvas(): Canvas;
  view(): View;
  setView(view: View): void;
  /** The pane's size in screen pixels. */
  paneSize(): { width: number; height: number };
  selection(): readonly Id[];
  select(ids: readonly Id[]): void;
  /** Points picked on the object whose points are being edited, by their place in its list. */
  points(): readonly number[];
  selectPoints(indexes: readonly number[]): void;
  /** The picked region, which the region tool and the regions panel share. */
  region(): Id | null;
  selectRegion(id: Id | null): void;
  /** Edits with the same gesture become one undo step. */
  edit(edit: Edit<Canvas>, gesture?: string): void;
  /** The layer new objects go into, or a reason they cannot. */
  /** Where new artwork goes: a layer, or the shown frame's group in it. */
  targetLayer(): Placement | { problem: string };
  style(): Style;
  brush(): BrushChoice;
  eraser(): EraserChoice;
  nudge(): NudgeChoice;
  gradient(): GradientChoice;
  snapping(): SnapSettings;
  /** Whether the canvas's perspective is shown, and whether every guide's handles are locked. */
  guides(): { perspective: boolean; locked: boolean };
  /** Shown to the user, such as why nothing was drawn. */
  tell(message: string): void;
  /** Takes away what a tool last told the user, once it no longer applies. Leaves other messages alone. */
  untell(): void;
  /** The colour of the artwork at a point on the canvas, or null where nothing is drawn. */
  colourAt(at: Point): string | null;
  /** The widest gap between line ends the fill tool closes, in canvas pixels. */
  fillGap(): number;
  /** Works out a fill. The app may do it away from the main thread, as a big one can take a moment. */
  runFill(lines: readonly InkLine[], at: Point, gap: number): Promise<FillResult>;
  /** Makes a colour picked up from the artwork the one to draw with. */
  pickColour(colour: string, use: "fill" | "outline"): void;
  /** What new text boxes are made with. */
  textStyle(): TextChoice;
  /** The box being typed into, or null. */
  typing(): Typing | null;
  /** Starts or stops typing into a box. */
  setTyping(typing: Typing | null): void;
  /** An object of the canvas by id, wherever it is. */
  findObject(id: Id): KnownObject | null;
  /**
   * A text box laid out with the font it asks for, or null while the font loads. The app has the fonts, so it
   * lays the text out; everything that needs to know where a letter sits asks through here.
   */
  layoutText(o: TextBox): TextLayout | null;
}

/** Drawn over the canvas while a tool is busy. Everything is in canvas pixels. */
export interface ToolOverlay {
  preview?: { object: KnownObject; matrix: Matrix } | null;
  /** Drawn over the artwork every frame, for strokes in progress. */
  live?: { object: KnownObject; matrix: Matrix } | null;
  box?: Rect | null;
  /** A box in screen pixels, for tools that pick by what is seen. */
  screenBox?: Rect | null;
  lasso?: readonly Point[] | null;
  snaps?: readonly SnapLine[];
  /** Show the selection's scale and turn handles. */
  handles?: boolean;
  /** Show the points of the selected object. */
  points?: boolean;
  /** Points on a curve that can be picked, such as the points of a stroke whose width is being changed. */
  dots?: readonly { at: Point; picked: boolean }[] | null;
  /** A circle showing the size of a brush or eraser, centred on the pointer. */
  ring?: { at: Point; radius: number } | null;
  /** Gaps the fill tool would have joined, shown when it found an area open. In canvas pixels. */
  joins?: readonly (readonly [Point, Point])[];
  /** Show the ends of the selected object's gradient. */
  gradient?: boolean;
  /** The colour the eyedropper would pick up here. */
  sample?: { at: Point; colour: string | null } | null;
  /** Show every region, with the picked one's handles and pivot. */
  regions?: boolean;
  /** Numbers to show beside the work, in canvas pixels. Empty while nothing is being drawn or dragged. */
  measures?: readonly Measure[];
}

/** What the pointer would do if pressed here, shown by its shape. */
export type Cursor =
  | "move"
  | "rotate"
  | "resize-0"
  | "resize-45"
  | "resize-90"
  | "resize-135"
  | "guide-x"
  | "guide-y"
  | "vanishing"
  | "point"
  | "add-point";

export interface Tool {
  readonly id: ToolId;
  down(ctx: ToolContext, p: Pointer): void;
  move(ctx: ToolContext, p: Pointer): void;
  up(ctx: ToolContext, p: Pointer): void;
  /** Escape, or the pointer was taken away. Leaves things as they were before the drag. */
  cancel(ctx: ToolContext): void;
  overlay(): ToolOverlay;
  /** The cursor while the pointer moves without a button held. Null for the tool's usual one. */
  hover?(ctx: ToolContext, p: Pointer): Cursor | null;
  /** The pointer left the pane. */
  leave?(): void;
}

export type ToolId =
  | "select"
  | "lasso"
  | "point"
  | "brush"
  | "eraser"
  | "nudge"
  | "width"
  | "opacity"
  | "eyedropper"
  | "gradient"
  | "fill"
  | "region"
  | "text"
  | Shape["type"];

/** Clicks within this many screen pixels of a thin line still hit it. */
export const REACH = 4;
/** A drag shorter than this, in screen pixels, is a click. */
export const CLICK = 3;

export const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) > CLICK;

/** Snapping is on unless turned off or held off. */
export const snapsNow = (ctx: ToolContext, p: Pointer) => ctx.snapping().enabled && !p.mod;

/** The selection's box on the canvas. */
function selectionBox(canvas: Canvas, ids: readonly Id[]): Rect {
  let box = EMPTY;
  for (const [id, parent] of parentsOf(canvas, ids)) {
    const found = findObject(canvas, id);
    if (found) box = union(box, boundsOf(found.object, parent));
  }
  return box;
}

/** Whether a screen point is off the pane, which removes a guide dragged there. */
const offPane = (ctx: ToolContext, p: Point) => {
  const { width, height } = ctx.paneSize();
  return p.x < 0 || p.y < 0 || p.x > width || p.y > height;
};

export function selectTool(): Tool {
  type Drag =
    | {
        kind: "move";
        start: Point;
        origin: Point;
        applied: Point;
        gesture: string;
        moved: boolean;
        copy: boolean;
        box: Rect;
        targets: SnapTargets | null;
        snaps: SnapLine[];
      }
    | { kind: "box"; start: Point; now: Point; before: readonly Id[] }
    | {
        kind: "scale";
        handle: HandleId;
        frame: Frame;
        placed: Placed[];
        gesture: string;
        targets: SnapTargets;
        snaps: SnapLine[];
      }
    | { kind: "rotate"; frame: Frame; placed: Placed[]; start: Point; gesture: string; turned: number }
    | {
        kind: "guide";
        id: Id;
        axis: "x" | "y";
        /** Held from the press: turning the guide instead of moving it, about where it crosses the edge. */
        turning: boolean;
        at: number;
        gesture: string;
        targets: SnapTargets;
        snaps: SnapLine[];
      }
    | { kind: "perspective"; grip: PerspectiveGrip; gesture: string }
    | { kind: "symmetry"; gesture: string };
  let drag: Drag | null = null;

  const frameOf = (ctx: ToolContext) => (ctx.selection().length ? selectionFrame(ctx.canvas(), ctx.selection()) : null);

  /** What the drag in hand says about itself: how far it has gone, its new size, or how far it has turned. */
  function dragMeasures(): Measure[] {
    if (!drag) return [];
    switch (drag.kind) {
      case "move":
        return drag.moved
          ? [
              moveMeasure(
                { x: drag.origin.x + drag.applied.x, y: drag.origin.y + drag.applied.y },
                drag.applied.x,
                drag.applied.y,
              ),
            ]
          : [];
      case "scale": {
        const now = currentFrame?.();
        return now ? [scaleMeasure(now.box, now.matrix, drag.frame.box)] : [];
      }
      case "rotate":
        return [turnMeasure(frameCentre(drag.frame), drag.turned)];
      default:
        return [];
    }
  }
  /** The selection's frame as it is now, set while a scale is in hand so the measurement follows it. */
  let currentFrame: (() => Frame | null) | null = null;

  function startMove(ctx: ToolContext, p: Pointer, at: Point, copy: boolean) {
    drag = {
      kind: "move",
      start: p.screen,
      origin: at,
      applied: { x: 0, y: 0 },
      gesture: `move-${newId()}`,
      moved: false,
      copy,
      box: selectionBox(ctx.canvas(), ctx.selection()),
      targets: null,
      snaps: [],
    };
  }

  return {
    id: "select",
    down(ctx, p) {
      const view = ctx.view();
      const at = toCanvas(view, p.screen);
      const canvas = ctx.canvas();
      const selected = ctx.selection();
      const frame = frameOf(ctx);
      const part = frame && frameHit(frame, view, p.screen);
      if (frame && part) {
        const placed = placedOf(canvas, selected);
        const gesture = `${part.kind}-${newId()}`;
        drag =
          part.kind === "scale"
            ? {
                kind: "scale",
                handle: part.handle,
                frame,
                placed,
                gesture,
                targets: snapTargets(canvas, new Set(selected), ctx.snapping()),
                snaps: [],
              }
            : { kind: "rotate", frame, placed, start: at, gesture, turned: 0 };
        return;
      }
      const hit = hitTest(canvas, at, REACH / view.zoom);
      const shown = ctx.guides();
      const grip = !hit && shown.perspective && !shown.locked ? perspectiveAt(canvas, at, REACH / view.zoom) : null;
      if (grip) {
        drag = { kind: "perspective", grip, gesture: `perspective-${newId()}` };
        return;
      }
      if (!hit && !shown.locked && symmetryAt(canvas, at, REACH / view.zoom)) {
        drag = { kind: "symmetry", gesture: `symmetry-${newId()}` };
        return;
      }
      const guide = !hit && !shown.locked && guideAt(canvas, at, REACH / view.zoom);
      if (guide) {
        drag = {
          kind: "guide",
          id: guide.id,
          axis: guide.axis,
          turning: p.alt,
          at: guide.at,
          gesture: `guide-${newId()}`,
          targets: snapTargets(canvas, new Set(), ctx.snapping()),
          snaps: [],
        };
        return;
      }
      if (hit) {
        if (p.shift) {
          ctx.select(selected.includes(hit) ? selected.filter((id) => id !== hit) : [...selected, hit]);
          drag = null;
          return;
        }
        if (!selected.includes(hit)) ctx.select([hit]);
        return startMove(ctx, p, at, p.alt);
      }
      // A press inside the box around several objects moves them all, even between them.
      if (!p.shift && selected.length > 1 && contains(selectionBox(canvas, selected), at))
        return startMove(ctx, p, at, p.alt);
      if (!p.shift) ctx.select([]);
      drag = { kind: "box", start: at, now: at, before: p.shift ? selected : [] };
    },
    move(ctx, p) {
      if (!drag) return;
      const view = ctx.view();
      const at = toCanvas(view, p.screen);
      const reach = SNAP_REACH / view.zoom;
      const snap = snapsNow(ctx, p);
      switch (drag.kind) {
        case "move": {
          if (!drag.moved && !far(drag.start, p.screen)) return;
          if (!drag.moved) {
            drag.moved = true;
            if (drag.copy) {
              // Alt and drag leaves the originals where they were and moves copies, all in one undo step.
              const canvas = ctx.canvas();
              const copies = ctx.selection().flatMap((id) => {
                const found = findObject(canvas, id);
                return found ? [{ above: id, object: withNewIds(found.object) }] : [];
              });
              ctx.edit(addAbove("Duplicate", copies), drag.gesture);
              ctx.select(copies.map((c) => c.object.id));
            }
            drag.targets = snapTargets(ctx.canvas(), new Set(ctx.selection()), ctx.snapping());
          }
          let [dx, dy] = [at.x - drag.origin.x, at.y - drag.origin.y];
          // Shift keeps the move straight across or straight down.
          if (p.shift) [dx, dy] = Math.abs(dx) > Math.abs(dy) ? [dx, 0] : [0, dy];
          drag.snaps = [];
          if (snap && drag.targets) {
            const moved = { ...drag.box, x: drag.box.x + dx, y: drag.box.y + dy };
            const s = snapBox(moved, drag.targets, reach);
            dx += p.shift && !dx ? 0 : s.dx;
            dy += p.shift && !dy ? 0 : s.dy;
            drag.snaps = s.lines;
          }
          const parents = parentsOf(ctx.canvas(), ctx.selection());
          const moves = [...parents].map(([id, parent]) => ({ id, parent }));
          if (moves.length) ctx.edit(moveObjects(moves, dx - drag.applied.x, dy - drag.applied.y), drag.gesture);
          drag.applied = { x: dx, y: dy };
          return;
        }
        case "box": {
          drag.now = at;
          const { before } = drag;
          const inside = objectsIn(ctx.canvas(), between(drag.start, at));
          ctx.select([...new Set([...before, ...inside])]);
          return;
        }
        case "scale": {
          const s = snap ? snapPoint(at, drag.targets, reach) : { point: at, lines: [] };
          drag.snaps = s.lines;
          const change = scaleChange(drag.frame, drag.handle, s.point, p.shift, p.alt);
          ctx.edit(transformEdit("Scale", drag.placed, change), drag.gesture);
          currentFrame = () => frameOf(ctx);
          return;
        }
        case "rotate": {
          const change = rotateChange(drag.frame, drag.start, at, p.shift);
          // The turn so far, taken from the change itself, so it is the angle actually applied.
          drag.turned = (Math.atan2(change[1], change[0]) * 180) / Math.PI;
          ctx.edit(transformEdit("Rotate", drag.placed, change), drag.gesture);
          return;
        }
        case "symmetry": {
          const whole = p.mod ? at : { x: Math.round(at.x), y: Math.round(at.y) };
          ctx.edit(moveSymmetry(whole.x, whole.y), drag.gesture);
          return;
        }
        case "perspective": {
          const whole = p.mod ? at : { x: Math.round(at.x), y: Math.round(at.y) };
          ctx.edit(
            drag.grip.kind === "horizon" ? moveHorizon(whole.y) : movePerspectivePoint(drag.grip.id, whole.x, whole.y),
            drag.gesture,
          );
          return;
        }
        case "guide": {
          if (offPane(ctx, p.screen)) return;
          drag.snaps = [];
          if (drag.turning) {
            // Turned about where it crosses the edge it is measured from, so its own number never moves.
            const along = drag.axis === "x" ? { dx: at.x - drag.at, dy: at.y } : { dx: at.x, dy: at.y - drag.at };
            const { angle } = guideAlong(along.dx, along.dy);
            ctx.edit(turnGuide(drag.id, p.shift ? guideAngle(Math.round(angle / 15) * 15) : angle), drag.gesture);
            return;
          }
          let value = drag.axis === "x" ? at.x : at.y;
          if (snap) {
            const s = snapPoint({ x: at.x, y: at.y }, { ...drag.targets, points: [] }, reach);
            value = drag.axis === "x" ? s.point.x : s.point.y;
          }
          ctx.edit(moveGuide(drag.id, value), drag.gesture);
          return;
        }
      }
    },
    up(ctx, p) {
      if (drag?.kind === "guide" && offPane(ctx, p.screen)) ctx.edit(deleteGuides([drag.id]), drag.gesture);
      drag = null;
    },
    cancel(ctx) {
      if (drag?.kind === "box") ctx.select(drag.before);
      drag = null;
    },
    overlay: () => ({
      box: drag?.kind === "box" ? between(drag.start, drag.now) : null,
      snaps: drag && "snaps" in drag ? drag.snaps : [],
      handles: drag?.kind !== "box",
      measures: dragMeasures(),
    }),
    hover(ctx, p) {
      const view = ctx.view();
      const frame = frameOf(ctx);
      const part = frame && frameHit(frame, view, p.screen);
      if (frame && part)
        return part.kind === "rotate" ? "rotate" : `resize-${handleDirection(frame, view, part.handle)}`;
      const at = toCanvas(view, p.screen);
      const canvas = ctx.canvas();
      if (hitTest(canvas, at, REACH / view.zoom)) return null;
      const shown = ctx.guides();
      if (shown.perspective && !shown.locked && perspectiveAt(canvas, at, REACH / view.zoom)) return "vanishing";
      if (!shown.locked && symmetryAt(canvas, at, REACH / view.zoom)) return "vanishing";
      const guide = shown.locked ? null : guideAt(canvas, at, REACH / view.zoom);
      return guide ? (guide.axis === "x" ? "guide-x" : "guide-y") : null;
    },
  };
}

/** Selects everything a drawn loop touches. Shift adds to the selection. */
export function lassoTool(): Tool {
  let drag: { points: Point[]; before: readonly Id[] } | null = null;
  return {
    id: "lasso",
    down(ctx, p) {
      const at = toCanvas(ctx.view(), p.screen);
      drag = { points: [at], before: p.shift ? ctx.selection() : [] };
      if (!p.shift) ctx.select([]);
    },
    move(ctx, p) {
      if (!drag) return;
      const at = toCanvas(ctx.view(), p.screen);
      const last = drag.points.at(-1)!;
      // Points closer together than two screen pixels add nothing.
      if (Math.hypot(at.x - last.x, at.y - last.y) * ctx.view().zoom < 2) return;
      drag.points.push(at);
    },
    up(ctx) {
      if (!drag) return;
      const { before } = drag;
      const inside = objectsInLasso(ctx.canvas(), drag.points);
      ctx.select([...new Set([...before, ...inside])]);
      drag = null;
    },
    cancel(ctx) {
      if (drag) ctx.select(drag.before);
      drag = null;
    },
    overlay: () => ({ lasso: drag?.points ?? null, handles: !drag }),
  };
}

/**
 * Panning by dragging. It is not a tool to pick: the pane runs it while Space or the middle button is held,
 * whatever tool is in hand, so it stands outside {@link ToolId}.
 */
export function handTool(): Tool {
  let last: Point | null = null;
  return {
    id: "select",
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

/** Draws one type of shape by dragging out its box, or its two ends for a line. Both ends snap. */
export function shapeTool(type: Shape["type"]): Tool {
  let start: Point | null = null;
  let made: Shape | null = null;
  /** The canvas's symmetry when the drag began, so changing it mid-drag cannot split one gesture. */
  let symmetry: Canvas["symmetry"] = null;
  let targets: SnapTargets | null = null;
  let snaps: SnapLine[] = [];

  /** The pointer on the canvas, pulled onto something nearby. */
  function place(ctx: ToolContext, p: Pointer): Point {
    const view = ctx.view();
    const at = toCanvas(view, p.screen);
    if (!snapsNow(ctx, p)) {
      snaps = [];
      return at;
    }
    targets ??= snapTargets(ctx.canvas(), new Set(), ctx.snapping());
    const s = snapPoint(at, targets, SNAP_REACH / view.zoom);
    snaps = s.lines;
    return s.point;
  }

  function build(ctx: ToolContext, p: Pointer): Shape | null {
    if (!start) return null;
    const at = place(ctx, p);
    const style = ctx.style();
    const base = { id: made?.id ?? newId(), opacity: 1, visible: true, locked: false };
    if (type === "line") {
      // Shift holds a line to 45 degree steps. Otherwise it follows a receding line it is already near.
      const end = p.shift
        ? snapAngle(start, at)
        : snapsNow(ctx, p)
          ? snapToVanishing(ctx.canvas().perspective, start, at).point
          : at;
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

  const reset = () => {
    start = null;
    made = null;
    symmetry = null;
    targets = null;
    snaps = [];
  };

  return {
    id: type,
    down(ctx, p) {
      const target = ctx.targetLayer();
      if ("problem" in target) {
        ctx.tell(target.problem);
        return;
      }
      targets = null;
      symmetry = ctx.canvas().symmetry;
      start = place(ctx, p);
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
        const all = withSymmetry(shape, ctx.canvas().symmetry);
        if (all.length > 1) ctx.edit(addObjects(ADD_LABELS[type] ?? `Draw ${SHAPE_NAMES[type]}`, target, all));
        else ctx.edit(addObject(target, shape));
        ctx.select(all.map((o) => o.id));
      }
      reset();
    },
    cancel: reset,
    overlay: () => ({
      preview: made ? symmetryPreview(made, symmetry) : null,
      snaps,
      measures: made ? [shapeMeasure(made)] : [],
    }),
  };
}

/** What a shape being drawn says about itself: a line its length and angle, anything else its size. */
function shapeMeasure(shape: Shape): Measure {
  const [x, y] = [shape.transform[4], shape.transform[5]];
  if (shape.type === "line")
    return lineMeasure({ x: x + shape.x1, y: y + shape.y1 }, { x: x + shape.x2, y: y + shape.y2 });
  return sizeMeasure({ x, y, width: shape.width, height: shape.height });
}

export function createTool(id: ToolId): Tool {
  if (id === "select") return selectTool();
  if (id === "lasso") return lassoTool();
  if (id === "point") return pointTool();
  if (id === "brush") return brushTool();
  if (id === "eraser") return eraserTool();
  if (id === "nudge") return nudgeTool();
  if (id === "width") return widthTool();
  if (id === "opacity") return opacityTool();
  if (id === "eyedropper") return eyedropperTool();
  if (id === "gradient") return gradientTool();
  if (id === "fill") return fillTool();
  if (id === "region") return regionTool();
  if (id === "text") return textTool();
  return shapeTool(id);
}

/** From a canvas distance to the same distance inside an object. */
export function intoObject(matrix: Matrix, dx: number, dy: number): Point {
  const back = invert([matrix[0], matrix[1], matrix[2], matrix[3], 0, 0]);
  return back ? apply(back, { x: dx, y: dy }) : { x: 0, y: 0 };
}
