// Exports a canvas's regions as PNG files, through the one renderer call that leaves references out, and exports a
// whole project as a folder of those exports with an index at the top.
import type { Canvas } from "@kinda-sketchy/document";
import {
  buildIndex,
  indexText,
  planExport,
  planFolder,
  runExport,
  safeName,
  type ExportPlan,
  type FolderCanvas,
  type IndexPackage,
  type PlannedPackage,
} from "@kinda-sketchy/exchange";
import { createRenderer, type Renderer } from "@kinda-sketchy/render";
import type { CanvasKit } from "canvaskit-wasm";
import type { ExportStorage } from "../project/storage";

export interface ExportOutcome {
  /** Assets written, and the pictures they are in. */
  written: number;
  pictures: number;
  /** Layer images left out because they came out empty. */
  skipped: number;
}

export interface FolderOutcome extends ExportOutcome {
  /** Canvases written as packages. */
  packages: number;
  /** Canvases left out because they had nothing to export. */
  left: readonly string[];
}

/** The folder a canvas exports into, named after the canvas. The whole project exports into one named after it. */
export const exportName = (name: string) => safeName(name);

/** Lets the screen update between images. */
const breathe = () => new Promise<void>((done) => setTimeout(done, 0));

/** Draws with one renderer and throws it away afterwards, however the work ends. */
async function withRenderer<T>(kit: CanvasKit, work: (renderer: Renderer) => Promise<T>): Promise<T> {
  const surface = kit.MakeSurface(1, 1);
  if (!surface) throw "Could not start drawing the export.";
  const renderer = createRenderer(kit, surface);
  try {
    return await work(renderer);
  } finally {
    renderer.dispose();
    surface.delete();
  }
}

interface RunOptions {
  storage: ExportStorage;
  renderer: Renderer;
  plan: ExportPlan;
  /** The folder to write, which a folder export has already made different from its neighbours. */
  name: string;
  /** The folders the package sits in, under the export folder. Empty for a canvas exported on its own. */
  into?: readonly string[];
  progress(done: number): void;
  stopped(): boolean;
}

/**
 * Writes every image of one plan and swaps its folder in. Null if it was stopped, leaving the old folder as it was.
 * Anything that fails throws, after throwing away what had been written.
 */
async function runOne({
  storage,
  renderer,
  plan,
  name,
  into,
  progress,
  stopped,
}: RunOptions): Promise<ExportOutcome | null> {
  await storage.beginExport(name, into);
  try {
    const result = await runExport(plan, {
      render(draw, box, scale) {
        const drawn = renderer.exportPixels(draw, { box, scale });
        if (!drawn) throw `Could not draw "${box.width} by ${box.height}" at ${scale} times. It may be too large.`;
        return drawn.pixels;
      },
      write: async (file, png) => {
        await storage.writeExportFile(file, png);
        await breathe();
      },
      progress: (done) => progress(done),
      stopped,
    });
    if (!result) {
      await storage.cancelExport();
      return null;
    }
    await storage.finishExport(result.text);
    return {
      written: result.manifest.assets.length,
      pictures: result.manifest.textures.length,
      skipped: result.skipped.length,
    };
  } catch (error) {
    await storage.cancelExport().catch(() => {});
    throw error;
  }
}

/**
 * Writes every image of the canvas, then swaps the new folder in. Returns null if stopped, leaving the old folder as
 * it was. Throws with a message for the user if anything fails, after throwing away what was written.
 */
export async function exportCanvas(options: {
  kit: CanvasKit;
  storage: ExportStorage;
  project: { id: string; name: string };
  group?: { id: string; name: string };
  canvasName: string;
  canvas: Canvas;
  progress(done: number, total: number): void;
  stopped(): boolean;
}): Promise<ExportOutcome | null> {
  const { kit, storage, canvas, canvasName, project, group } = options;
  const plan = planExport({ project, ...(group ? { group } : {}), canvasName, canvas });
  return withRenderer(kit, (renderer) =>
    runOne({
      storage,
      renderer,
      plan,
      name: exportName(canvasName),
      progress: (done) => options.progress(done, plan.assets.length),
      stopped: options.stopped,
    }),
  );
}

/**
 * Writes every canvas of the project into one folder: a package for each, under a folder for its group where it is
 * in one, and an index naming them all. Each package is replaced as one step of its own, so a canvas that fails
 * leaves its own folder as it was and the others stand. Returns null if stopped before anything was written.
 */
export async function exportProject(options: {
  kit: CanvasKit;
  storage: ExportStorage;
  project: { id: string; name: string };
  canvases: readonly FolderCanvas[];
  /** The time written into the index. */
  now: string;
  progress(done: number, total: number): void;
  stopped(): boolean;
}): Promise<FolderOutcome | null> {
  const { kit, storage, project, canvases, now } = options;
  const folder = exportName(project.name);
  const plan = planFolder({ project, canvases });
  const total = plan.packages.reduce((n, p) => n + p.plan.assets.length, 0);
  // Checks the folder is the app's own, and makes it, before a single image is drawn.
  await storage.beginExportFolder(folder);
  const outcome: FolderOutcome = { packages: 0, written: 0, pictures: 0, skipped: 0, left: [] };
  const left: string[] = [];
  const written: IndexPackage[] = [];
  let done = 0;

  const stopped = await withRenderer(kit, async (renderer) => {
    for (const entry of plan.packages) {
      // A canvas with nothing to export is left out rather than written as an empty folder.
      if (entry.plan.assets.length === 0) {
        left.push(entry.canvas.name);
        continue;
      }
      const parts = entry.path.split("/");
      const result = await runOne({
        storage,
        renderer,
        plan: entry.plan,
        name: parts.at(-1)!,
        into: [folder, ...parts.slice(0, -1)],
        progress: (n) => options.progress(done + n, total),
        stopped: options.stopped,
      });
      if (!result) return true;
      done += entry.plan.assets.length;
      outcome.packages++;
      outcome.written += result.written;
      outcome.pictures += result.pictures;
      outcome.skipped += result.skipped;
      written.push(asPackage(entry));
    }
    return false;
  });
  if (stopped) return null;

  const index = buildIndex(project, written, now);
  await storage.finishExportFolder(
    folder,
    indexText(index),
    written.map((p) => p.path),
  );
  return { ...outcome, left };
}

const asPackage = ({ path, group, canvas }: PlannedPackage): IndexPackage => ({
  path,
  ...(group ? { group } : {}),
  canvas,
});
