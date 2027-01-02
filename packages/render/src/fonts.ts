// Measuring a typeface for layout. The drawing engine is the only thing in the app that can read a font, so the
// measurements text layout works from are taken here, at size 1, which makes them fractions of any size asked for.
import type { FontFace } from "@kinda-sketchy/text";
import type * as CK from "canvaskit-wasm";

/** A font ready to draw with: the measurements layout needs, and the face the drawing engine draws. */
export interface RenderFont {
  readonly face: FontFace;
  readonly typeface: CK.Typeface;
  /** Gives up what was made for measuring. The typeface itself belongs to whoever made it. */
  free(): void;
}

/** Measures a typeface. The caller keeps the result for as long as it keeps the typeface. */
export function renderFont(ck: CK.CanvasKit, typeface: CK.Typeface): RenderFont {
  const unit = new ck.Font(typeface, 1);
  const metrics = unit.getMetrics();
  // The engine counts upwards from the baseline, so the ascent comes back as a negative number.
  const vertical = {
    ascent: Math.abs(metrics.ascent),
    descent: Math.abs(metrics.descent),
    gap: Math.abs(metrics.leading ?? 0),
  };
  const face: FontFace = {
    glyphs: (text) => Array.from(unit.getGlyphIDs(text, [...text].length)),
    advances: (glyphs) => Array.from(unit.getGlyphWidths(Uint16Array.from(glyphs))),
    vertical: () => vertical,
  };
  return { face, typeface, free: () => unit.delete() };
}
