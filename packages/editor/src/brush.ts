// Drawing with a brush. Pointer samples are smoothed and fitted to a few curve points while the pointer moves,
// so what is stored is what was shown. Fitting happens in screen pixels, so the result is as smooth at any zoom.
import {
  ADD_LABELS,
  addObjects,
  newId,
  type BrushSettings,
  type Stroke,
  type StrokeNode,
} from "@kinda-sketchy/document";
import { fitStroke, smoothLine, translation, type FitNode, type Sample } from "@kinda-sketchy/geometry";
import { symmetryPreview, withSymmetry } from "./symmetry";
import type { Pointer, Tool, ToolContext } from "./tools";
import { toCanvas, type View } from "./view";

/** What the next stroke is drawn with. */
export interface BrushChoice {
  readonly settings: BrushSettings;
  readonly color: string;
  /** How much the line is smoothed while drawing, from 0 to 1. */
  readonly smoothing: number;
}

/** How far the stored curve may stray from the smoothed line, in screen pixels. */
const TOLERANCE = 0.4;
/** Once this many samples have arrived since the last fixed part, the older ones are fitted for good. */
const FIX_AFTER = 400;
/** The newest samples stay loose, as smoothing still changes them. */
const KEEP_LOOSE = 120;

/**
 * Without a pen, speed sets the pressure: a quick flick draws thinner, like ink. Speed is in screen pixels a
 * millisecond, and the result eases in over a few samples so the width does not flicker.
 */
export function speedPressure(previous: number, speed: number, dt: number): number {
  const target = 0.3 + 0.7 * Math.exp(-speed / 1.4);
  const k = 1 - Math.exp(-Math.max(1, dt) / 40);
  return previous + (target - previous) * k;
}

const node = (view: View, n: FitNode): StrokeNode => {
  const at = toCanvas(view, n);
  const z = view.zoom;
  return {
    x: at.x,
    y: at.y,
    inX: n.inX / z,
    inY: n.inY / z,
    outX: n.outX / z,
    outY: n.outY / z,
    pressure: n.pressure,
    width: 1,
  };
};

export function brushTool(): Tool {
  let samples: Sample[] = [];
  /** Curve points for samples up to `fixedAt`, which never change again. */
  let fixed: FitNode[] = [];
  let fixedAt = 0;
  let view: View | null = null;
  let choice: BrushChoice | null = null;
  let id = "";
  let seed = 0;
  let live: Stroke | null = null;
  /** The canvas's symmetry when the stroke began, so changing it mid-stroke cannot split one drag. */
  let symmetry: ReturnType<ToolContext["canvas"]>["symmetry"] = null;
  let pressure = 0.85;
  let ring: { at: { x: number; y: number }; radius: number } | null = null;

  function add(p: Pointer) {
    const last = samples.at(-1);
    const t = p.time;
    let pen = p.pressure;
    if (!p.pen) {
      if (last) {
        const dt = Math.max(1, t - last.t);
        pressure = speedPressure(pressure, Math.hypot(p.screen.x - last.x, p.screen.y - last.y) / dt, dt);
      }
      pen = pressure;
    }
    if (last && last.t === t && last.x === p.screen.x && last.y === p.screen.y) return;
    samples.push({ x: p.screen.x, y: p.screen.y, p: Math.max(0, Math.min(1, pen)), t });
  }

  /** Smooths and fits samples from `from` onwards, with some earlier ones for smoothing to look back at. */
  function fitFrom(from: number, to: number): FitNode[] {
    const amount = choice?.smoothing ?? 0;
    const startTime = samples[from]!.t - 150;
    let lead = from;
    while (lead > 0 && samples[lead - 1]!.t >= startTime) lead--;
    const smooth = smoothLine(samples.slice(lead, to), amount).slice(from - lead);
    return fitStroke(smooth, { tolerance: TOLERANCE });
  }

  function build(final: boolean): Stroke | null {
    if (!view || !choice || !samples.length) return null;
    let nodes: FitNode[];
    if (final) nodes = fitFrom(0, samples.length);
    else {
      // Long strokes fit their older part once and keep it, so each frame only refits the end.
      if (samples.length - fixedAt > FIX_AFTER) {
        const until = samples.length - KEEP_LOOSE;
        const part = fitFrom(fixedAt, until + 1);
        fixed = fixed.length
          ? [...fixed.slice(0, -1), { ...fixed.at(-1)!, outX: part[0]!.outX, outY: part[0]!.outY }, ...part.slice(1)]
          : part;
        fixedAt = until;
      }
      const tail = fitFrom(fixedAt, samples.length);
      nodes = fixed.length
        ? [
            ...fixed.slice(0, -1),
            { ...fixed.at(-1)!, outX: tail[0]?.outX ?? 0, outY: tail[0]?.outY ?? 0 },
            ...tail.slice(1),
          ]
        : tail;
    }
    const placed = nodes.map((n) => node(view!, n));
    const origin = placed[0]!;
    return {
      type: "stroke",
      id,
      opacity: 1,
      visible: true,
      locked: false,
      transform: translation(origin.x, origin.y),
      color: choice.color,
      brush: choice.settings,
      seed,
      start: 0,
      blunt: [false, false],
      nodes: placed.map((n) => ({ ...n, x: n.x - origin.x, y: n.y - origin.y })),
    };
  }

  const reset = () => {
    samples = [];
    fixed = [];
    fixedAt = 0;
    view = null;
    choice = null;
    live = null;
    symmetry = null;
  };

  function feed(p: Pointer) {
    for (const q of p.between ?? []) add(q);
    add(p);
  }

  return {
    id: "brush",
    down(ctx: ToolContext, p) {
      const target = ctx.targetLayer();
      if ("problem" in target) {
        ctx.tell(target.problem);
        return;
      }
      reset();
      ring = null;
      view = ctx.view();
      choice = ctx.brush();
      symmetry = ctx.canvas().symmetry;
      id = newId();
      seed = Math.floor(Math.random() * 2 ** 31);
      pressure = 0.85;
      add(p);
      live = build(false);
    },
    move(_ctx, p) {
      if (!view) return;
      feed(p);
      live = build(false);
    },
    up(ctx, p) {
      if (!view) return;
      feed(p);
      const stroke = build(true);
      const target = ctx.targetLayer();
      if (stroke && "id" in target) {
        const all = withSymmetry(stroke, symmetry);
        ctx.edit(addObjects(ADD_LABELS.stroke!, target, all));
      }
      reset();
    },
    cancel: reset,
    hover(ctx, p) {
      ring = { at: toCanvas(ctx.view(), p.screen), radius: ctx.brush().settings.size / 2 };
      return null;
    },
    leave: () => void (ring = null),
    overlay: () => ({ live: live ? symmetryPreview(live, symmetry) : null, ring }),
  };
}
