// Exports a canvas's regions as PNG files, through the one renderer call that leaves references out.
import type { Canvas } from "@kinda-sketchy/document";
import { planExport, runExport, safeName, type ExportPlan } from "@kinda-sketchy/exchange";
import { createRenderer } from "@kinda-sketchy/render";
import type { CanvasKit } from "canvaskit-wasm";
import type { ExportStorage } from "../project/storage";

export interface ExportOutcome {
  /** Assets written, and the pictures they are in. */
  written: number;
  pictures: number;
  /** Layer images left out because they came out empty. */
  skipped: number;
}

/** The folder a canvas exports into, named after the canvas. */
export const exportName = (canvasName: string) => safeName(canvasName);

/** Lets the screen update between images. */
const breathe = () => new Promise<void>((done) => setTimeout(done, 0));

/**
 * Writes every image of the plan, then swaps the new folder in. Returns null if stopped, leaving the old folder as it
 * was. Throws with a message for the user if anything fails, after throwing away what was written.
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
  const plan: ExportPlan = planExport({ project, ...(group ? { group } : {}), canvasName, canvas });
  const surface = kit.MakeSurface(1, 1);
  if (!surface) throw "Could not start drawing the export.";
  const renderer = createRenderer(kit, surface);
  await storage.beginExport(exportName(canvasName));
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
      progress: options.progress,
      stopped: options.stopped,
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
  } finally {
    renderer.dispose();
    surface.delete();
  }
}
