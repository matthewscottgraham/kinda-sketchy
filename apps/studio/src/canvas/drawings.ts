// Drawings read from other apps, put onto the canvas. Reading the file itself is the svg package's work.
import { addLayer, createLayer, type Canvas, type Edit, type KnownObject } from "@kinda-sketchy/document";
import { multiply, type Matrix } from "@kinda-sketchy/geometry";

/** How much of the canvas a drawing larger than it is shrunk to fill. */
const FITTED = 0.9;

/**
 * Puts an imported drawing on a layer of its own, on top, and says which objects arrived so they can be selected.
 * A drawing larger than the canvas is shrunk to fit; anything smaller arrives at its own size. Either way it is
 * centred, so it is on screen whatever size the file was drawn at.
 */
export function placeDrawing(
  canvas: Canvas,
  name: string,
  drawing: { width: number; height: number; objects: readonly KnownObject[] },
): { edit: Edit<Canvas>; ids: string[]; layer: string } {
  const layer = createLayer(name);
  const scale = Math.min(1, (canvas.width * FITTED) / drawing.width, (canvas.height * FITTED) / drawing.height);
  const place: Matrix = [
    scale,
    0,
    0,
    scale,
    (canvas.width - drawing.width * scale) / 2,
    (canvas.height - drawing.height * scale) / 2,
  ];
  const objects = drawing.objects.map((o) => ({ ...o, transform: multiply(place, o.transform) }));
  const edit: Edit<Canvas> = {
    label: "Import SVG",
    change: (c) => {
      addLayer(layer).change(c);
      c.layers.find((l) => l.id === layer.id)!.objects.push(...(objects as (typeof c.layers)[number]["objects"]));
    },
  };
  return { edit, ids: objects.map((o) => o.id), layer: layer.id };
}
