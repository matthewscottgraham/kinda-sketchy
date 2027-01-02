// The selection's own size, shown while nothing is being dragged. The tools report the rest themselves.
import type { Canvas } from "@kinda-sketchy/document";
import { selectionFrame, sizeMeasure, type Measure } from "@kinda-sketchy/editor";
import { apply } from "@kinda-sketchy/geometry";

/** How big what is selected is, beside its far corner. Nothing when nothing is selected. */
export function selectionMeasure(canvas: Canvas, selection: readonly string[]): Measure[] {
  if (!selection.length) return [];
  const frame = selectionFrame(canvas, selection);
  if (!frame) return [];
  const { box, matrix } = frame;
  const measure = sizeMeasure(box);
  // The box is in the selection's own space, so its corner is put back on the canvas.
  return [{ ...measure, at: apply(matrix, measure.at) }];
}
