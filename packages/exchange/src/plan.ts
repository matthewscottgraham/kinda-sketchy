// Works out which images an export writes and what each one draws, before anything is drawn.
import { frameMs, holdOf, type Canvas, type Id, type Region, type RegionPoint } from "@kinda-sketchy/document";
import { fillPattern, safeName, uniqueNames } from "./names";
import { layerCanvas, scopeCanvas } from "./scope";
import type { Box } from "./trim";

/** The list of files in an export folder, and what the app checks before replacing one. */
export const MANIFEST = "export.json";

/** The largest image an export writes, so one mistyped scale cannot use all the memory. */
export const MAX_SIDE = 16384;
export const MAX_PIXELS = 64 * 1024 * 1024;

export interface PlannedImage {
  /** Ends in .png, and differs from every other file in the export, ignoring case. */
  readonly file: string;
  /** Null when there are no regions to export and the whole canvas is one image. */
  readonly regionId: Id | null;
  readonly region: string;
  readonly layerId?: Id;
  readonly layer?: string;
  readonly tags: readonly string[];
  /** What to draw. */
  readonly draw: Canvas;
  /** The part of the canvas, in canvas pixels. */
  readonly box: Box;
  readonly trim: boolean;
  readonly pivot?: RegionPoint;
  /** One layer's image that comes out empty is left out. A region's own image is kept, as an empty frame. */
  readonly skipEmpty: boolean;
}

/** A sequence as the export lists it, for an app to play the images back with the same timing. */
export interface PlannedSequence {
  readonly name: string;
  readonly fps: number;
  readonly loop: boolean;
  readonly frames: readonly { readonly regionId: Id; readonly hold: number; readonly durationMs: number }[];
}

export interface ExportPlan {
  readonly canvas: string;
  readonly scale: number;
  readonly images: readonly PlannedImage[];
  readonly sequences: readonly PlannedSequence[];
  /** Things the user should know before exporting, such as a region whose layers were deleted. */
  readonly notes: readonly string[];
}

/** The size an image comes out at. */
export const imageSize = (box: Box, scale: number) => ({
  width: Math.max(1, Math.round(box.width * scale)),
  height: Math.max(1, Math.round(box.height * scale)),
});

export function planExport(canvasName: string, canvas: Canvas): ExportPlan {
  const { scale, pattern, byLayer } = canvas.export;
  const notes: string[] = [];
  const included = canvas.regions.filter((r) => r.include);
  const regions: Region[] = included.length
    ? included
    : [
        {
          id: "",
          name: canvasName,
          tags: [],
          x: 0,
          y: 0,
          width: Math.ceil(canvas.width),
          height: Math.ceil(canvas.height),
          trim: false,
          include: true,
        },
      ];
  const drafts: (Omit<PlannedImage, "file"> & { name: string })[] = [];
  regions.forEach((region, index) => {
    const { width, height } = imageSize(region, scale);
    if (width > MAX_SIDE || height > MAX_SIDE || width * height > MAX_PIXELS) {
      notes.push(`"${region.name}" would be ${width} by ${height} pixels, which is too large to export.`);
      return;
    }
    const draw = region.scope ? scopeCanvas(canvas, region.scope) : canvas;
    if (region.scope && !draw.layers.length)
      notes.push(`"${region.name}" draws nothing: its layers and groups are gone.`);
    const values = {
      canvas: canvasName,
      region: region.name,
      layer: "",
      tag: region.tags[0] ?? "",
      scale: String(scale),
      index: String(index + 1),
    };
    const common = {
      regionId: region.id || null,
      region: region.name,
      tags: region.tags,
      box: { x: region.x, y: region.y, width: region.width, height: region.height },
      trim: region.trim,
      ...(region.pivot ? { pivot: region.pivot } : {}),
    };
    if (!byLayer) {
      drafts.push({ ...common, draw, skipEmpty: false, name: fillPattern(pattern, values) });
      return;
    }
    // Layers are listed from the top, as the layers panel shows them.
    for (const layer of [...draw.layers].reverse()) {
      if (!layer.visible) continue;
      const named = pattern.includes("{layer}") ? pattern : `${pattern}-{layer}`;
      drafts.push({
        ...common,
        layerId: layer.id,
        layer: layer.name,
        draw: layerCanvas(draw, layer),
        skipEmpty: true,
        name: fillPattern(named, { ...values, layer: layer.name }),
      });
    }
  });
  const files = uniqueNames(drafts.map((d) => safeName(d.name))).map((n) => `${n}.png`);
  const images = drafts.map((d, i): PlannedImage => {
    const { name, ...rest } = d;
    void name;
    return { ...rest, file: files[i]! };
  });
  const exported = new Set(images.map((i) => i.regionId));
  const sequences = canvas.sequences.map((s): PlannedSequence => {
    if (s.frames.some((f) => !exported.has(f.region)))
      notes.push(`"${s.name}" has frames whose regions are not exported. They are listed without images.`);
    return {
      name: s.name,
      fps: s.fps,
      loop: s.loop,
      frames: s.frames.map((f) => ({
        regionId: f.region,
        hold: holdOf(f),
        durationMs: Math.round(frameMs(s, f) * 1000) / 1000,
      })),
    };
  });
  return { canvas: canvasName, scale, images, sequences, notes };
}
