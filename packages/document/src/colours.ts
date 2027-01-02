// Every colour a drawing uses, and swapping one colour for another wherever it is used. Fill, outline, gradient
// stops, pencil stroke colour and text colour all count; an effect's own colour belongs to the effect, not the art.
import type { Canvas, Fill, KnownObject, Layer, SceneObject } from "./types";

/** A colour as it is written in the file, lower case, so "#FF0000" and "#ff0000" are one colour. */
export const sameColour = (colour: string) => colour.toLowerCase();

/** Every colour on an object, in the order they are drawn. Children are not included. */
function coloursOf(o: KnownObject): string[] {
  const out: string[] = [];
  if (o.type === "stroke") out.push(o.color);
  const paint = o as { fill?: Fill | null; stroke?: string | null };
  const fill = paint.fill;
  if (typeof fill === "string") out.push(fill);
  else if (fill) for (const s of fill.stops) out.push(s.colour);
  if (typeof paint.stroke === "string") out.push(paint.stroke);
  return out;
}

/** How many times each colour is used, over a list of objects and everything inside them. */
export function colourCounts(objects: readonly SceneObject[]): Map<string, number> {
  const counts = new Map<string, number>();
  const walk = (list: readonly SceneObject[]) => {
    for (const o of list) {
      if (o.type === "unknown") continue;
      for (const c of coloursOf(o)) counts.set(sameColour(c), (counts.get(sameColour(c)) ?? 0) + 1);
      if (o.type === "group") walk(o.children);
    }
  };
  walk(objects);
  return counts;
}

/** Every colour in a whole canvas, with its count, most used first. */
export function canvasColours(canvas: Canvas): { colour: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const layer of canvas.layers)
    for (const [colour, n] of colourCounts(layer.objects)) counts.set(colour, (counts.get(colour) ?? 0) + n);
  return [...counts].map(([colour, count]) => ({ colour, count })).sort((a, b) => b.count - a.count);
}

/**
 * Swaps colours on an object in place, on a draft. `to` is read by the lower case colour, and a colour it does
 * not name is left as it is. Alpha written into a colour is kept: only the first six digits are matched.
 */
export function recolourObject(o: KnownObject, to: ReadonlyMap<string, string>) {
  const swap = (colour: string) => {
    const made = to.get(sameColour(colour.slice(0, 7)));
    return made ? made + colour.slice(7) : colour;
  };
  if (o.type === "stroke") (o as { color: string }).color = swap(o.color);
  const paint = o as { fill?: Fill | null; stroke?: string | null };
  if (typeof paint.fill === "string") paint.fill = swap(paint.fill);
  else if (paint.fill) for (const s of paint.fill.stops as unknown as { colour: string }[]) s.colour = swap(s.colour);
  if (typeof paint.stroke === "string") paint.stroke = swap(paint.stroke);
  if (o.type === "group") for (const child of o.children) if (child.type !== "unknown") recolourObject(child, to);
}

/** Swaps colours through a whole layer. */
export const recolourLayer = (layer: Layer, to: ReadonlyMap<string, string>) => {
  for (const o of layer.objects) if (o.type !== "unknown") recolourObject(o, to);
};
