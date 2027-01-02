// Draws and trims each asset of a plan, writes them as loose images or packed into atlas pictures, then checks the
// manifest against what was written before handing it back.
import type { Canvas } from "@kinda-sketchy/document";
import { buildAtlas } from "./atlas";
import {
  checkManifest,
  FORMAT,
  manifestText,
  VERSION,
  type ExportManifest,
  type ManifestAsset,
  type ManifestTexture,
} from "./manifest";
import { imageSize, type ExportPlan, type PlannedAsset } from "./plan";
import { encodePng } from "./png";
import { crop, paintedBox, type Box } from "./trim";

export interface ExportJob {
  /** The pixels of a box of the canvas at a scale, unpremultiplied RGBA, at the size `imageSize` gives. */
  render(draw: Canvas, box: Box, scale: number): Uint8Array | Promise<Uint8Array>;
  write(file: string, bytes: Uint8Array): Promise<void>;
  progress?(done: number, total: number): void;
  /** Checked between images. */
  stopped?(): boolean;
}

export interface ExportResult {
  readonly manifest: ExportManifest;
  /** The text of export.json. */
  readonly text: string;
  /** Layer images left out because nothing was drawn in them. */
  readonly skipped: readonly string[];
}

/** An asset drawn and trimmed, before it is written. */
interface Drawn {
  asset: PlannedAsset;
  /** The untrimmed frame, in image pixels. */
  size: { width: number; height: number };
  /** The part kept, inside the frame. */
  kept: Box;
  pixels: Uint8Array;
  empty: boolean;
}

const round = (v: number) => Math.round(v * 100) / 100 || 0;

async function drawOne(asset: PlannedAsset, scale: number, job: ExportJob): Promise<Drawn | null> {
  const size = imageSize(asset.box, scale);
  const pixels = await job.render(asset.draw, asset.box, scale);
  const painted = paintedBox(size.width, size.height, pixels);
  if (!painted && asset.skipEmpty) return null;
  // An empty frame keeps its place as one see-through pixel.
  if (!painted)
    return { asset, size, kept: { x: 0, y: 0, width: 1, height: 1 }, pixels: new Uint8Array(4), empty: true };
  const kept = asset.trim ? painted : { x: 0, y: 0, width: size.width, height: size.height };
  const same = kept.width === size.width && kept.height === size.height;
  return { asset, size, kept, pixels: same ? pixels : crop(size.width, pixels, kept), empty: false };
}

function assetEntry(d: Drawn, scale: number, texture: string, x: number, y: number): ManifestAsset {
  const { asset } = d;
  return {
    id: asset.id,
    name: asset.name,
    kind: asset.kind,
    tags: asset.tags,
    ...(asset.layer !== undefined ? { layer: asset.layer } : {}),
    texture,
    rect: [x, y, d.kept.width, d.kept.height],
    size: [d.size.width, d.size.height],
    offset: [d.kept.x, d.kept.y],
    ...(asset.pivot ? { pivot: [round(asset.pivot.x * scale), round(asset.pivot.y * scale)] as const } : {}),
    ...(d.empty ? { empty: true as const } : {}),
  };
}

/** Runs a plan. Returns null if it was stopped, in which case the caller throws away what was written. */
export async function runExport(plan: ExportPlan, job: ExportJob): Promise<ExportResult | null> {
  const { settings } = plan;
  const total = plan.assets.length + (settings.atlas ? 1 : 0);
  const drawn: Drawn[] = [];
  const skipped: string[] = [];
  const textures: ManifestTexture[] = [];
  const assets: ManifestAsset[] = [];
  const written = new Map<string, { width: number; height: number }>();
  const write = async (file: string, width: number, height: number, pixels: Uint8Array) => {
    await job.write(file, await encodePng(width, height, pixels));
    textures.push({ file, width, height });
    written.set(file, { width, height });
  };

  for (const [i, asset] of plan.assets.entries()) {
    if (job.stopped?.()) return null;
    job.progress?.(i, total);
    const d = await drawOne(asset, settings.scale, job);
    if (!d) {
      skipped.push(asset.file);
      continue;
    }
    if (settings.atlas) drawn.push(d);
    else {
      // Loose images are written as they are drawn, so only one is held at a time.
      await write(asset.file, d.kept.width, d.kept.height, d.pixels);
      assets.push(assetEntry(d, settings.scale, asset.file, 0, 0));
    }
  }

  if (settings.atlas && drawn.length) {
    if (job.stopped?.()) return null;
    job.progress?.(plan.assets.length, total);
    const atlas = buildAtlas(
      drawn.map((d) => ({
        id: d.asset.id,
        width: d.kept.width,
        height: d.kept.height,
        pixels: d.pixels,
        // Pages are counted from 1 where the user sets them, as the picture names are, and from 0 by the packer.
        ...(d.asset.place ? { at: { ...d.asset.place, page: d.asset.place.page - 1 } } : {}),
      })),
      settings,
    );
    for (const [n, page] of atlas.pages.entries()) {
      if (job.stopped?.()) return null;
      await write(plan.pictureName(n + 1), page.width, page.height, page.pixels);
    }
    for (const d of drawn) {
      const spot = atlas.places.get(d.asset.id)!;
      assets.push(assetEntry(d, settings.scale, plan.pictureName(spot.page + 1), spot.x, spot.y));
    }
  }
  if (job.stopped?.()) return null;
  job.progress?.(total, total);

  // A frame names its region's assets, so frames that show the same region share them.
  const byRegion = (regionId: string) =>
    assets.filter((a) => plan.assets.find((p) => p.id === a.id)?.regionId === regionId).map((a) => a.id);
  const manifest: ExportManifest = {
    format: FORMAT,
    version: VERSION,
    project: plan.project,
    ...(plan.group ? { group: plan.group } : {}),
    canvas: plan.canvas,
    scale: settings.scale,
    profile: settings.profile,
    textures,
    assets,
    sequences: plan.sequences.map((s) => ({
      id: s.id,
      name: s.name,
      fps: s.fps,
      loop: s.loop,
      frames: s.frames.map((f) => ({ assets: byRegion(f.regionId), hold: f.hold, durationMs: f.durationMs })),
    })),
  };
  const problems = checkManifest(manifest, written);
  if (problems.length) throw new Error(`The export did not pass its own check, so it was not kept: ${problems[0]}`);
  return { manifest, text: manifestText(manifest), skipped };
}
