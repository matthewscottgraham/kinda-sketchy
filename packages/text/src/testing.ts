/** A font made of fixed measurements, so layout can be tested without a font file. */

import { codePoints, type FontFace } from "./layout";

/** Half an em for everything but `i`, a quarter, and `m`, a whole one. */
const WIDTHS: Record<string, number> = { i: 0.25, l: 0.25, m: 1, w: 1 };

export const fakeFace = (vertical = { ascent: 0.8, descent: 0.2, gap: 0 }): FontFace => ({
  glyphs: (text) => codePoints(text).map((point) => point.text.codePointAt(0) ?? 0),
  advances: (glyphs) => glyphs.map((glyph) => WIDTHS[String.fromCodePoint(glyph)] ?? 0.5),
  vertical: () => vertical,
});
