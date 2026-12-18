// Gives a shape a gradient fill. Drag across a shape to set where the gradient runs, or click it to run the gradient
// across its width. The shape becomes the selection, and the ends of its gradient can then be dragged.
import {
  changeObject,
  findObject,
  localBounds,
  newId,
  type Canvas,
  type Gradient,
  type GradientStop,
  type Id,
  type KnownObject,
} from "@kinda-sketchy/document";
import { apply, invert, type Point } from "@kinda-sketchy/geometry";
import { hitLeaf } from "./hit";
import { far, REACH, type Tool, type ToolContext } from "./tools";
import { toCanvas, toScreen } from "./view";

/** The kind of gradient and its colours, as the gradient tool's options hold them. */
export interface GradientChoice {
  kind: Gradient["kind"];
  stops: readonly GradientStop[];
}

/** How close, in screen pixels, the pointer must be to grab the end of a gradient. */
const GRAB = 8;

const fillable = (o: KnownObject) =>
  o.type === "rect" || o.type === "ellipse" || o.type === "polygon" || (o.type === "path" && o.closed);

/** The gradient fill of an object, if it has one. */
export function gradientOf(o: KnownObject | undefined): Gradient | null {
  return o && "fill" in o && o.fill !== null && typeof o.fill !== "string" ? o.fill : null;
}

/** Where the ends of an object's gradient are on the canvas. */
export function gradientEnds(canvas: Canvas, id: Id): { from: Point; to: Point } | null {
  const found = findObject(canvas, id);
  const g = gradientOf(found?.object);
  if (!found || !g) return null;
  return { from: apply(found.matrix, g.from), to: apply(found.matrix, g.to) };
}

export function gradientTool(): Tool {
  let drag: { id: Id; end: "from" | "to" | "both"; start: Point; gesture: string } | null = null;

  const set = (ctx: ToolContext, id: Id, gradient: Gradient, gesture: string) => {
    ctx.edit(
      changeObject("Change Gradient", id, (o) => void ((o as { fill: Gradient }).fill = gradient)),
      gesture,
    );
    if (ctx.selection().length !== 1 || ctx.selection()[0] !== id) ctx.select([id]);
  };

  /** The end of the shown gradient under a screen point. */
  function endAt(ctx: ToolContext, screen: Point): "from" | "to" | null {
    const id = shownId(ctx);
    const ends = id && gradientEnds(ctx.canvas(), id);
    if (!ends) return null;
    const near = (p: Point) => Math.hypot(p.x - screen.x, p.y - screen.y) <= GRAB;
    if (near(toScreen(ctx.view(), ends.to))) return "to";
    if (near(toScreen(ctx.view(), ends.from))) return "from";
    return null;
  }

  /** The selected object, when it is the only one and has a gradient. */
  function shownId(ctx: ToolContext): Id | null {
    const [only, ...rest] = ctx.selection();
    return only && !rest.length && gradientOf(findObject(ctx.canvas(), only)?.object) ? only : null;
  }

  return {
    id: "gradient",
    hover: (ctx, p) => (endAt(ctx, p.screen) ? "point" : null),
    down(ctx, p) {
      const end = endAt(ctx, p.screen);
      const at = toCanvas(ctx.view(), p.screen);
      if (end) {
        drag = { id: shownId(ctx)!, end, start: at, gesture: newId() };
        return;
      }
      const canvas = ctx.canvas();
      const id = hitLeaf(canvas, at, REACH / ctx.view().zoom);
      const found = id ? findObject(canvas, id) : null;
      if (!found || !fillable(found.object)) {
        drag = null;
        return ctx.tell("Drag across a filled shape to give it a gradient.");
      }
      drag = { id: found.object.id, end: "both", start: at, gesture: newId() };
    },
    move(ctx, p) {
      if (!drag) return;
      const found = findObject(ctx.canvas(), drag.id);
      const back = found && invert(found.matrix);
      if (!found || !back) return;
      const now = apply(back, toCanvas(ctx.view(), p.screen));
      if (drag.end !== "both") {
        const g = gradientOf(found.object);
        if (g) set(ctx, drag.id, { ...g, [drag.end]: now }, drag.gesture);
        return;
      }
      if (!far(toScreen(ctx.view(), drag.start), p.screen)) return;
      const { kind, stops } = ctx.gradient();
      set(ctx, drag.id, { kind, stops, from: apply(back, drag.start), to: now }, drag.gesture);
    },
    up(ctx, p) {
      if (!drag) return;
      const moved = far(toScreen(ctx.view(), drag.start), p.screen);
      if (drag.end === "both" && !moved) {
        // A click runs the gradient across the shape, or out from its middle for a radial one.
        const found = findObject(ctx.canvas(), drag.id);
        if (found) {
          const box = localBounds(found.object);
          const { kind, stops } = ctx.gradient();
          const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
          const gradient: Gradient =
            kind === "radial"
              ? { kind, stops, from: middle, to: { x: box.x + box.width, y: middle.y } }
              : { kind, stops, from: { x: box.x, y: middle.y }, to: { x: box.x + box.width, y: middle.y } };
          set(ctx, drag.id, gradient, drag.gesture);
        }
      } else this.move(ctx, p);
      drag = null;
    },
    cancel() {
      drag = null;
    },
    overlay: () => ({ gradient: true }),
  };
}
