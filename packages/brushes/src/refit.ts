// Changing a stroke that is already drawn: smoothing it, simplifying it, and adding a point to change its width.
import type { Stroke, StrokeNode } from "@kinda-sketchy/document";
import { fitStroke, smoothLine, type Sample } from "@kinda-sketchy/geometry";
import { centreline } from "./centreline";
import { part } from "./cut";

/** Distance along the stroke stands in for time, at about the speed people draw. */
const MS_PER_PIXEL = 2;

/**
 * Fits the stroke again from its own line. `smoothing` from 0 to 1 evens out wobbles; a larger `tolerance`, in
 * canvas pixels, keeps fewer points. Widths set by hand stay where they were along the stroke.
 */
export function refit(stroke: Stroke, smoothing: number, tolerance: number): Stroke {
  if (stroke.nodes.length < 3) return stroke;
  const line = centreline(stroke, 0.5);
  const samples: Sample[] = line.map((q) => ({ x: q.x, y: q.y, p: q.p, t: q.d * MS_PER_PIXEL }));
  const fitted = fitStroke(smoothLine(samples, smoothing), { tolerance });
  const factor = (seg: number, t: number) => {
    const [a, b] = [stroke.nodes[seg]!, stroke.nodes[Math.min(stroke.nodes.length - 1, seg + 1)]!];
    return a.width + (b.width - a.width) * t;
  };
  let k = 0;
  const nodes: StrokeNode[] = fitted.map((n) => {
    // The fitted points come in order along the line, so the nearest sample is found by walking forward.
    let best = Infinity;
    for (let j = k; j < line.length; j++) {
      const d = Math.hypot(line[j]!.x - n.x, line[j]!.y - n.y);
      if (d > best + 4) break;
      if (d < best) [best, k] = [d, j];
    }
    const q = line[k]!;
    return { ...n, width: Math.round(factor(q.seg, q.t) * 100) / 100 };
  });
  return { ...stroke, nodes };
}

export const smoothStroke = (stroke: Stroke) => refit(stroke, 0.6, 0.4);
export const simplifyStroke = (stroke: Stroke) => refit(stroke, 0, Math.max(1, stroke.brush.size / 4));

/** Adds a point part way along the piece after node `seg`, without changing the shape. Returns its index. */
export function insertNode(
  nodes: readonly StrokeNode[],
  seg: number,
  t: number,
): { nodes: StrokeNode[]; index: number } {
  const [a, b] = [nodes[seg]!, nodes[seg + 1]!];
  const [start, mid] = part(a, b, 0, t);
  const [after, end] = part(a, b, t, 1);
  const added: StrokeNode = { ...mid, outX: after.outX, outY: after.outY };
  return {
    nodes: [
      ...nodes.slice(0, seg),
      { ...a, outX: start.outX, outY: start.outY },
      added,
      { ...b, inX: end.inX, inY: end.inY },
      ...nodes.slice(seg + 2),
    ],
    index: seg + 1,
  };
}
