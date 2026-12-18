// Small pictures of a sequence's frames for the timeline, drawn as they export and lined up by their pivots.
import type { Canvas, Id, Region, Sequence } from "@kinda-sketchy/document";
import { regionOf } from "@kinda-sketchy/document";
import { scopeCanvas } from "@kinda-sketchy/exchange";
import type { Renderer } from "@kinda-sketchy/render";

export interface FramePicture {
  image: ImageData;
  /** Where it sits in the preview, in picture pixels. */
  x: number;
  y: number;
}

export interface SequencePictures {
  /** The preview's size in picture pixels. Every frame fits, with all their pivots on one spot. */
  width: number;
  height: number;
  /** By region, so frames that show the same region share a picture. */
  frames: ReadonlyMap<Id, FramePicture>;
}

const pivotOf = (r: Region) => r.pivot ?? { x: 0, y: 0 };

/** The area around the pivots that every frame fits in, in canvas pixels measured from the pivot. */
export function sharedBox(regions: readonly Region[]) {
  const left = Math.min(...regions.map((r) => -pivotOf(r).x));
  const top = Math.min(...regions.map((r) => -pivotOf(r).y));
  const right = Math.max(...regions.map((r) => r.width - pivotOf(r).x));
  const bottom = Math.max(...regions.map((r) => r.height - pivotOf(r).y));
  return { left, top, width: right - left, height: bottom - top };
}

/** Draws each region a sequence shows, at one scale so they line up, no larger than `side` pixels across. */
export function drawSequencePictures(
  renderer: Renderer,
  canvas: Canvas,
  sequence: Sequence,
  side: number,
): SequencePictures {
  const regions = [...new Set(sequence.frames.map((f) => f.region))]
    .map((id) => regionOf(canvas, id))
    .filter((r) => r !== undefined);
  if (!regions.length) return { width: 0, height: 0, frames: new Map() };
  const box = sharedBox(regions);
  const scale = Math.min(1, side / Math.max(box.width, box.height));
  const frames = new Map<Id, FramePicture>();
  for (const r of regions) {
    const draw = r.scope ? scopeCanvas(canvas, r.scope) : canvas;
    const drawn = renderer.exportPixels(draw, { box: r, scale });
    if (!drawn) continue;
    const pixels = new Uint8ClampedArray(drawn.pixels);
    frames.set(r.id, {
      image: new ImageData(pixels, drawn.width, drawn.height),
      x: Math.round((-pivotOf(r).x - box.left) * scale),
      y: Math.round((-pivotOf(r).y - box.top) * scale),
    });
  }
  return { width: Math.ceil(box.width * scale), height: Math.ceil(box.height * scale), frames };
}
