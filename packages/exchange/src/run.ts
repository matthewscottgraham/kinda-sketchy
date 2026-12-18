// Draws, trims and writes each image of a plan, then the list of what was written.
import type { Canvas, Id } from "@kinda-sketchy/document";
import { imageSize, type ExportPlan, type PlannedImage } from "./plan";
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

/** One written image, as the manifest lists it. Sizes and places are in image pixels. */
export interface ExportedImage {
  readonly file: string;
  readonly region: string;
  readonly regionId: Id | null;
  readonly layer?: string;
  readonly layerId?: Id;
  readonly tags: readonly string[];
  readonly width: number;
  readonly height: number;
  /** Where the image sits in the region's full box, after trimming. */
  readonly x: number;
  readonly y: number;
  readonly regionWidth: number;
  readonly regionHeight: number;
  /** The region's pivot, measured from this image's own top left. */
  readonly pivot?: readonly [number, number];
  /** Nothing was drawn here. The file is one see-through pixel. */
  readonly empty?: true;
}

export interface ExportResult {
  readonly images: readonly ExportedImage[];
  /** Images left out because nothing was drawn in them. */
  readonly skipped: readonly string[];
  /** The text of export.json. */
  readonly manifest: string;
}

const round = (v: number) => Math.round(v * 100) / 100 || 0;

async function exportOne(image: PlannedImage, scale: number, job: ExportJob): Promise<ExportedImage | null> {
  const { width, height } = imageSize(image.box, scale);
  const pixels = await job.render(image.draw, image.box, scale);
  const painted = paintedBox(width, height, pixels);
  if (!painted && image.skipEmpty) return null;
  const box = !painted ? { x: 0, y: 0, width: 1, height: 1 } : image.trim ? painted : { x: 0, y: 0, width, height };
  const kept = box.width === width && box.height === height ? pixels : crop(width, pixels, box);
  await job.write(image.file, await encodePng(box.width, box.height, painted ? kept : new Uint8Array(4)));
  return {
    file: image.file,
    region: image.region,
    regionId: image.regionId,
    ...(image.layerId ? { layer: image.layer, layerId: image.layerId } : {}),
    tags: image.tags,
    width: box.width,
    height: box.height,
    x: box.x,
    y: box.y,
    regionWidth: width,
    regionHeight: height,
    ...(image.pivot ? { pivot: [round(image.pivot.x * scale - box.x), round(image.pivot.y * scale - box.y)] } : {}),
    ...(painted ? {} : { empty: true as const }),
  };
}

/** The manifest, one image to a line so that a change to one image changes one line. */
export function manifestText(plan: ExportPlan, images: readonly ExportedImage[]): string {
  const rows = images.map((i) => `    ${JSON.stringify(i)}`).join(",\n");
  const lines = [
    `"format": "kinda-sketchy-export"`,
    `"version": 1`,
    `"canvas": ${JSON.stringify(plan.canvas)}`,
    `"scale": ${plan.scale}`,
    `"images": ${rows ? `[\n${rows}\n  ]` : "[]"}`,
  ];
  // Each frame names its region's images, so frames that show the same region share them.
  const files = (regionId: Id) => images.filter((i) => i.regionId === regionId).map((i) => i.file);
  const sequences = plan.sequences.map((s) =>
    JSON.stringify({
      name: s.name,
      fps: s.fps,
      loop: s.loop,
      frames: s.frames.map((f) => ({ images: files(f.regionId), hold: f.hold, durationMs: f.durationMs })),
    }),
  );
  if (sequences.length) lines.push(`"sequences": [\n${sequences.map((s) => `    ${s}`).join(",\n")}\n  ]`);
  return `{\n${lines.map((l) => `  ${l}`).join(",\n")}\n}\n`;
}

/** Runs a plan. Returns null if it was stopped, in which case the caller throws away what was written. */
export async function runExport(plan: ExportPlan, job: ExportJob): Promise<ExportResult | null> {
  const images: ExportedImage[] = [];
  const skipped: string[] = [];
  for (const [i, image] of plan.images.entries()) {
    if (job.stopped?.()) return null;
    job.progress?.(i, plan.images.length);
    const done = await exportOne(image, plan.scale, job);
    if (done) images.push(done);
    else skipped.push(image.file);
  }
  if (job.stopped?.()) return null;
  job.progress?.(plan.images.length, plan.images.length);
  return { images, skipped, manifest: manifestText(plan, images) };
}
