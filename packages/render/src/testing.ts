// Draws frames without a screen, for tests and for checking pictures by eye.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import CanvasKitInit, { type CanvasKit } from "canvaskit-wasm";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

let loading: Promise<CanvasKit> | null = null;

/** CanvasKit with its wasm file read from disk. */
export function loadCanvasKit(): Promise<CanvasKit> {
  const folder = dirname(createRequire(import.meta.url).resolve("canvaskit-wasm/bin/canvaskit.wasm"));
  return (loading ??= CanvasKitInit({ locateFile: (file) => join(folder, file) }));
}

/** Red, green, blue and alpha, 0 to 255, for every pixel. */
export function pixelsOf(ck: CanvasKit, image: import("canvaskit-wasm").Image): Uint8Array {
  const info = {
    width: image.width(),
    height: image.height(),
    colorType: ck.ColorType.RGBA_8888,
    alphaType: ck.AlphaType.Unpremul,
    colorSpace: ck.ColorSpace.SRGB,
  };
  return image.readPixels(0, 0, info) as Uint8Array;
}

/**
 * The share of pixels that differ by more than `tolerance` in any channel.
 * Antialiasing can differ a little between machines, so a few edge pixels are allowed to.
 */
export function difference(a: Uint8Array, b: Uint8Array, tolerance = 24): number {
  if (a.length !== b.length) return 1;
  let off = 0;
  for (let i = 0; i < a.length; i += 4)
    for (let c = 0; c < 4; c++)
      if (Math.abs(a[i + c]! - b[i + c]!) > tolerance) {
        off++;
        break;
      }
  return off / (a.length / 4);
}

/**
 * A typeface from a font file on this computer, for tests that need real glyphs. The drawing engine carries no
 * font of its own in the build we ship, so there is nothing else to draw with. Null where no font can be read,
 * such as in a bare container; the tests that need one say so and stand down.
 */
export function systemTypeface(ck: CanvasKit): import("canvaskit-wasm").Typeface | null {
  const folders = [
    "/System/Library/Fonts/Supplemental",
    "/System/Library/Fonts",
    "/Library/Fonts",
    "/usr/share/fonts/truetype/dejavu",
    "/usr/share/fonts/truetype",
    "/usr/share/fonts",
    "C:/Windows/Fonts",
  ];
  for (const folder of folders) {
    if (!existsSync(folder)) continue;
    const names = readdirSync(folder)
      .filter((name) => /\.(ttf|otf)$/i.test(name))
      .sort();
    for (const name of names) {
      const path = join(folder, name);
      try {
        if (statSync(path).size > 16 * 1024 * 1024) continue;
        const made = ck.Typeface.MakeTypefaceFromData(readFileSync(path).buffer as ArrayBuffer);
        if (made) return made;
      } catch {
        continue;
      }
    }
  }
  return null;
}
