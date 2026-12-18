// Changing how wide a stroke is at one place. Pressing on a stroke picks the nearest point, adding one there if
// none is close, without changing the shape. Dragging away from that point widens the stroke, towards it narrows.
import { centreline, insertNode } from "@kinda-sketchy/brushes";
import { findObject, replaceObject, newId, type Stroke } from "@kinda-sketchy/document";
import { apply, invert, type Matrix, type Point } from "@kinda-sketchy/geometry";
import { hitLeaf } from "./hit";
import { REACH, type Pointer, type Tool, type ToolContext } from "./tools";
import { toCanvas, toScreen } from "./view";

/** A press this close to a point, in screen pixels, uses it instead of adding one. */
const NODE_REACH = 8;
/** Dragging this many screen pixels further away makes the stroke about 2.7 times as wide there. */
const DRAG_SCALE = 40;
const MIN_WIDTH = 0.05;
const MAX_WIDTH = 8;

function strokeUnder(ctx: ToolContext, p: Pointer): { stroke: Stroke; matrix: Matrix } | null {
  const canvas = ctx.canvas();
  const view = ctx.view();
  const id = hitLeaf(canvas, toCanvas(view, p.screen), REACH / view.zoom);
  const found = id ? findObject(canvas, id) : null;
  return found?.object.type === "stroke" ? { stroke: found.object, matrix: found.matrix } : null;
}

export function widthTool(): Tool {
  let target: { stroke: Stroke; matrix: Matrix } | null = null;
  let drag: { index: number; from: number; distance: number; gesture: string } | null = null;

  const nodeOnScreen = (ctx: ToolContext, i: number) =>
    toScreen(ctx.view(), apply(target!.matrix, target!.stroke.nodes[i]!));

  return {
    id: "width",
    down(ctx, p) {
      target = strokeUnder(ctx, p);
      if (!target) return;
      const back = invert(target.matrix);
      if (!back) return;
      let { stroke } = target;
      const near = stroke.nodes.findIndex((_, i) => {
        const q = nodeOnScreen(ctx, i);
        return Math.hypot(q.x - p.screen.x, q.y - p.screen.y) <= NODE_REACH;
      });
      let index = near;
      const gesture = newId();
      if (index < 0) {
        const local = apply(back, toCanvas(ctx.view(), p.screen));
        const line = centreline(stroke, 0.5);
        const best = line.reduce((a, q) =>
          Math.hypot(q.x - local.x, q.y - local.y) < Math.hypot(a.x - local.x, a.y - local.y) ? q : a,
        );
        if (best.seg >= stroke.nodes.length - 1 || best.t <= 0 || best.t >= 1)
          index = Math.min(best.seg + Math.round(best.t), stroke.nodes.length - 1);
        else {
          const added = insertNode(stroke.nodes, best.seg, best.t);
          stroke = { ...stroke, nodes: added.nodes };
          index = added.index;
          ctx.edit(replaceObject("Change Width", stroke), gesture);
          target = { ...target, stroke };
        }
      }
      const at = nodeOnScreen(ctx, index);
      drag = {
        index,
        from: stroke.nodes[index]!.width,
        distance: Math.hypot(at.x - p.screen.x, at.y - p.screen.y),
        gesture,
      };
    },
    move(ctx, p) {
      if (!target || !drag) return;
      const at = nodeOnScreen(ctx, drag.index);
      const distance = Math.hypot(at.x - p.screen.x, at.y - p.screen.y);
      const width = Math.min(
        MAX_WIDTH,
        Math.max(MIN_WIDTH, drag.from * Math.exp((distance - drag.distance) / DRAG_SCALE)),
      );
      const nodes = target.stroke.nodes.map((n, i) =>
        i === drag!.index ? { ...n, width: Math.round(width * 100) / 100 } : n,
      );
      target = { ...target, stroke: { ...target.stroke, nodes } };
      ctx.edit(replaceObject("Change Width", target.stroke), drag.gesture);
    },
    up() {
      drag = null;
    },
    cancel() {
      drag = null;
    },
    hover(ctx, p) {
      if (!drag) target = strokeUnder(ctx, p);
      return null;
    },
    leave: () => void (drag || (target = null)),
    overlay: () => ({
      dots: target
        ? target.stroke.nodes.map((n, i) => ({ at: apply(target!.matrix, n) as Point, picked: i === drag?.index }))
        : null,
    }),
  };
}
