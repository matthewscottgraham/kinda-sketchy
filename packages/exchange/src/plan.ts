// Works out which assets an export writes and what each one draws, before anything is drawn.
import {
  ASSET_KINDS,
  frameMs,
  holdOf,
  type AssetKind,
  type AtlasPlace,
  type Canvas,
  type Id,
  type Region,
  type RegionPoint,
} from "@kinda-sketchy/document";
import { fillPattern, safeName, uniqueNames } from "./names";
import { resolveExport, type ResolvedExport } from "./profiles";
import { layerCanvas, scopeCanvas } from "./scope";
import type { Box } from "./trim";

/** The list of files in an export folder, and what the app checks before replacing one. */
export const MANIFEST = "export.json";

/** The largest image an export writes, so one mistyped scale cannot use all the memory. */
export const MAX_SIDE = 16384;
export const MAX_PIXELS = 64 * 1024 * 1024;

export interface PlannedAsset {
  /** The same between exports, so an app importing again updates the asset in place. */
  readonly id: string;
  readonly name: string;
  readonly kind: AssetKind;
  readonly tags: readonly string[];
  /** Its own file when not packed. Ends in .png, and differs from every other file in the export, ignoring case. */
  readonly file: string;
  /** Null when there are no regions to export and the whole canvas is one image. */
  readonly regionId: Id | null;
  readonly layerId?: Id;
  readonly layer?: string;
  /** What to draw. */
  readonly draw: Canvas;
  /** The part of the canvas, in canvas pixels. */
  readonly box: Box;
  /** Where its own pixels go in a packed picture, when the region has a place set by hand that can be used. */
  readonly place?: AtlasPlace;
  readonly trim: boolean;
  /** From the region's top left, in canvas pixels. */
  readonly pivot?: RegionPoint;
  /** One layer's image that comes out empty is left out. A region's own image is kept, as an empty frame. */
  readonly skipEmpty: boolean;
}

/** A sequence as the export lists it, for an app to play the assets back with the same timing. */
export interface PlannedSequence {
  readonly id: Id;
  readonly name: string;
  readonly fps: number;
  readonly loop: boolean;
  readonly frames: readonly { readonly regionId: Id; readonly hold: number; readonly durationMs: number }[];
}

export interface ExportPlan {
  readonly project: { readonly id: Id; readonly name: string };
  readonly group?: { readonly id: Id; readonly name: string };
  readonly canvas: { readonly id: Id; readonly name: string };
  readonly settings: ResolvedExport;
  readonly assets: readonly PlannedAsset[];
  readonly sequences: readonly PlannedSequence[];
  /** The name of atlas picture `n`, counting from 1. Never one an asset's own file would have. */
  readonly pictureName: (n: number) => string;
  /** Things the user should know before exporting, such as a region whose layers were deleted. */
  readonly notes: readonly string[];
}

/** The size an image comes out at. */
export const imageSize = (box: Box, scale: number) => ({
  width: Math.max(1, Math.round(box.width * scale)),
  height: Math.max(1, Math.round(box.height * scale)),
});

/**
 * The region's own kind, then a tag named after a kind, then the canvas's default. With none of those, a region in a
 * sequence is a sprite and any other is an image.
 */
export function kindOf(region: Region, inSequence: boolean, fallback: AssetKind | null = null): AssetKind {
  return (
    region.kind ?? ASSET_KINDS.find((k) => region.tags.includes(k)) ?? fallback ?? (inSequence ? "sprite" : "image")
  );
}

export interface PlanInput {
  project: { id: Id; name: string };
  /** The group the canvas is in, for an app that files what it imports by subject. Left out when it is in none. */
  group?: { id: Id; name: string };
  canvasName: string;
  canvas: Canvas;
}

const grown = (box: { x: number; y: number; width: number; height: number }, by: number) => ({
  x: box.x - by,
  y: box.y - by,
  width: box.width + 2 * by,
  height: box.height + 2 * by,
});

const clashes = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * The places set by hand that the packer can use. One that reaches outside the picture, or lands on another, is
 * dropped with a note, so an export always comes out whole rather than stopping at a number somebody mistyped.
 */
function placesToKeep(regions: readonly Region[], settings: ResolvedExport, notes: string[]): Map<Id, AtlasPlace> {
  const kept = new Map<Id, AtlasPlace>();
  const wanted = regions.filter((r) => r.place);
  if (!wanted.length) return kept;
  if (!settings.atlas) {
    notes.push("Places set by hand are only used when the images are packed into one picture.");
    return kept;
  }
  if (settings.byLayer) {
    notes.push("Places set by hand are not used when each layer is exported on its own.");
    return kept;
  }
  const { maxSize, extrude, scale } = settings;
  const taken: { name: string; page: number; box: Box }[] = [];
  for (const region of wanted) {
    const place = region.place!;
    const size = imageSize(region, scale);
    // The copied edge is written outside the image's own pixels, so it has to fit on the picture too.
    const box = grown({ x: place.x, y: place.y, width: size.width, height: size.height }, extrude);
    if (
      !Number.isInteger(place.page) ||
      place.page < 1 ||
      box.x < 0 ||
      box.y < 0 ||
      box.x + box.width > maxSize ||
      box.y + box.height > maxSize
    ) {
      notes.push(
        `"${region.name}" has a place that does not fit a ${maxSize} by ${maxSize} picture, so it was packed with the rest.`,
      );
      continue;
    }
    const clash = taken.find((t) => t.page === place.page && clashes(t.box, box));
    if (clash) {
      notes.push(`"${region.name}" has a place that lands on "${clash.name}", so it was packed with the rest.`);
      continue;
    }
    taken.push({ name: region.name, page: place.page, box });
    kept.set(region.id, place);
  }
  return kept;
}

export function planExport({ project, group, canvasName, canvas }: PlanInput): ExportPlan {
  const settings = resolveExport(canvas.export);
  const { scale, pattern, byLayer } = settings;
  const notes: string[] = [];
  const inSequence = new Set(canvas.sequences.flatMap((s) => s.frames.map((f) => f.region)));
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
  const places = placesToKeep(regions, settings, notes);
  const drafts: (Omit<PlannedAsset, "file"> & { fileName: string })[] = [];
  let left = 0;
  regions.forEach((region, index) => {
    const kind = kindOf(region, inSequence.has(region.id), settings.defaultKind);
    if (!settings.kinds.includes(kind)) return void left++;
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
      id: region.id || canvas.id,
      name: region.name,
      kind,
      regionId: region.id || null,
      tags: region.tags,
      box: { x: region.x, y: region.y, width: region.width, height: region.height },
      trim: region.trim,
      ...(region.pivot ? { pivot: region.pivot } : {}),
      ...(places.has(region.id) ? { place: places.get(region.id)! } : {}),
    };
    if (!byLayer) {
      drafts.push({ ...common, draw, skipEmpty: false, fileName: fillPattern(pattern, values) });
      return;
    }
    // Layers are listed from the top, as the layers panel shows them.
    for (const layer of [...draw.layers].reverse()) {
      if (!layer.visible) continue;
      const named = pattern.includes("{layer}") ? pattern : `${pattern}-{layer}`;
      drafts.push({
        ...common,
        id: `${common.id}/${layer.id}`,
        name: `${region.name} ${layer.name}`,
        layerId: layer.id,
        layer: layer.name,
        draw: layerCanvas(draw, layer),
        skipEmpty: true,
        fileName: fillPattern(named, { ...values, layer: layer.name }),
      });
    }
  });
  if (left) notes.push(`${left === 1 ? "One region is" : `${left} regions are`} left out by the kinds chosen.`);
  const files = uniqueNames(drafts.map((d) => safeName(d.fileName))).map((n) => `${n}.png`);
  const assets = drafts.map((d, i): PlannedAsset => {
    const { fileName, ...rest } = d;
    void fileName;
    return { ...rest, file: files[i]! };
  });
  const taken = new Set(files.map((f) => f.toLowerCase()));
  const base = safeName(canvasName);
  const pictureName = (n: number) => {
    let name = `${base}-${n}`;
    while (taken.has(`${name}.png`.toLowerCase())) name = `${name}_`;
    return `${name}.png`;
  };
  const exported = new Set(assets.map((a) => a.regionId));
  const sequences = canvas.sequences.map((s): PlannedSequence => {
    if (s.frames.some((f) => !exported.has(f.region)))
      notes.push(`"${s.name}" has frames whose regions are not exported. They are listed without images.`);
    return {
      id: s.id,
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
  return {
    project,
    ...(group ? { group } : {}),
    canvas: { id: canvas.id, name: canvasName },
    settings,
    assets,
    sequences,
    pictureName,
    notes,
  };
}
