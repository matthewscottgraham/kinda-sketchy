// Measuring a typeface for layout. The drawing engine is the only thing in the app that can read a font, so the
// measurements text layout works from are taken here and handed over as fractions of the size asked for.
import type { FontFace } from "@kinda-sketchy/text";
import type * as CK from "canvaskit-wasm";

/** A font ready to draw with: the measurements layout needs, and the face the drawing engine draws. */
export interface RenderFont {
  readonly face: FontFace;
  readonly typeface: CK.Typeface;
  /** Gives up what was made for measuring. The typeface itself belongs to whoever made it. */
  free(): void;
}

/**
 * Measured at this size and divided down, rather than at size 1: the engine rounds an advance to whole pixels
 * unless it is told not to, and at size 1 every letter would come back one pixel wide or none.
 */
const MEASURE = 2048;

/** Settings that give the same shapes and widths whatever size the text is drawn at. */
export function evenly(ck: CK.CanvasKit, font: CK.Font) {
  font.setHinting(ck.FontHinting.None);
  font.setLinearMetrics(true);
  font.setSubpixel(true);
  return font;
}

/** Measures a typeface. The caller keeps the result for as long as it keeps the typeface. */
export function renderFont(ck: CK.CanvasKit, typeface: CK.Typeface): RenderFont {
  const unit = evenly(ck, new ck.Font(typeface, MEASURE));
  const metrics = unit.getMetrics();
  // The engine counts upwards from the baseline, so the ascent comes back as a negative number.
  const vertical = {
    ascent: Math.abs(metrics.ascent) / MEASURE,
    descent: Math.abs(metrics.descent) / MEASURE,
    gap: Math.abs(metrics.leading ?? 0) / MEASURE,
  };
  const face: FontFace = {
    glyphs: (text) => Array.from(unit.getGlyphIDs(text, [...text].length)),
    advances: (glyphs) => Array.from(unit.getGlyphWidths(Uint16Array.from(glyphs)), (w) => w / MEASURE),
    vertical: () => vertical,
  };
  return { face, typeface, free: () => unit.delete() };
}
