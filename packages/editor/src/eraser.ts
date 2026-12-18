// The eraser. It either removes whole objects it touches, or cuts away just the parts of strokes under it.
// It works on the layer new strokes go into, so other layers are safe.
import { eraseStroke } from "@kinda-sketchy/brushes";
import {
  deleteObjects,
  newId,
  replaceWith,
  type Canvas,
  type Edit,
  type Id,
  type Stroke,
} from "@kinda-sketchy/document";
import { invert, type Point } from "@kinda-sketchy/geometry";
import { objectsTouched } from "./hit";
import type { Pointer, Tool, ToolContext } from "./tools";
import { toCanvas } from "./view";

export type EraserMode = "object" | "cut";

export interface EraserChoice {
  readonly mode: EraserMode;
  /** Across the eraser, in canvas pixels. */
  readonly size: number;
}

/** The edit for one move of the eraser, or null when it touched nothing. */
export function eraseEdit(canvas: Canvas, layerId: Id, a: Point, b: Point, choice: EraserChoice): Edit<Canvas> | null {
  const layer = canvas.layers.find((l) => l.id === layerId);
  if (!layer) return null;
  const radius = choice.size / 2;
  if (choice.mode === "object") {
    const ids = objectsTouched(layer, a, b, radius);
    return ids.length ? { ...deleteObjects(ids), label: "Erase" } : null;
  }
  const changes: { id: Id; pieces: Stroke[] }[] = [];
  for (const o of layer.objects) {
    if (o.type !== "stroke" || !o.visible || o.locked) continue;
    const back = invert(o.transform);
    if (!back) continue;
    const pieces = eraseStroke(o, back, { a, b, radius });
    if (pieces) changes.push({ id: o.id, pieces });
  }
  if (!changes.length) return null;
  return {
    label: "Erase",
    change: (c) => changes.forEach(({ id, pieces }) => replaceWith("Erase", id, pieces).change(c)),
  };
}

export function eraserTool(): Tool {
  let last: Point | null = null;
  let layer: Id | null = null;
  let gesture = "";
  let ring: Point | null = null;
  let size = 0;

  function sweep(ctx: ToolContext, p: Pointer) {
    const now = toCanvas(ctx.view(), p.screen);
    ring = now;
    if (!last || !layer) return;
    const choice = ctx.eraser();
    size = choice.size;
    const edit = eraseEdit(ctx.canvas(), layer, last, now, choice);
    if (edit) {
      ctx.edit(edit, gesture);
      // Erased objects can no longer be selected.
      const left = new Set(ctx.canvas().layers.flatMap((l) => l.objects.map((o) => o.id)));
      const kept = ctx.selection().filter((id) => left.has(id));
      if (kept.length !== ctx.selection().length) ctx.select(kept);
    }
    last = now;
  }

  const stop = () => {
    last = null;
    layer = null;
  };

  return {
    id: "eraser",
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
    // What was erased stays erased: Undo brings it back.
    cancel: stop,
    hover(ctx, p) {
      ring = toCanvas(ctx.view(), p.screen);
      size = ctx.eraser().size;
      return null;
    },
    leave: () => void (ring = null),
    overlay: () => ({ ring: ring && { at: ring, radius: size / 2 } }),
  };
}
