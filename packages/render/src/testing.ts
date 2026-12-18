// Draws frames without a screen, for tests and for checking pictures by eye.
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
