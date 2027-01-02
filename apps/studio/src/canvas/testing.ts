// Stand-ins for the drawing engine and the fonts, for tests that need neither a screen nor a font file.
import type { CanvasKit } from "canvaskit-wasm";
import type { FontFamilyFiles } from "../project/storage";

/** The size the renderer measures a font at, which it divides its answers by. */
const MEASURE = 2048;

/** A drawing engine with only the parts measuring a font needs. Every letter is half an em wide. */
export function fakeKit(): CanvasKit {
  class Font {
    getMetrics() {
      // The engine counts upwards from the baseline, so the ascent is negative, as a real one is.
      return { ascent: -0.8 * MEASURE, descent: 0.2 * MEASURE, leading: 0 };
    }
    getGlyphIDs(text: string) {
      return Uint16Array.from([...text].map((c) => c.codePointAt(0) ?? 0));
    }
    getGlyphWidths(glyphs: ArrayLike<number>) {
      return Float32Array.from(Array.from(glyphs, () => 0.5 * MEASURE));
    }
    setHinting() {}
    setLinearMetrics() {}
    setSubpixel() {}
    delete() {}
  }
  return {
    Font,
    FontHinting: { None: 0 },
    Typeface: { MakeTypefaceFromData: () => ({ delete: () => {} }) },
  } as unknown as CanvasKit;
}

/** Two families with a few styles each, as `list_fonts` would give them. */
export const FAMILIES: FontFamilyFiles[] = [
  {
    family: "Helvetica",
    styles: [
      { weight: 400, italic: false, style: "Regular", file: "/fonts/Helvetica.ttc", index: 0 },
      { weight: 400, italic: true, style: "Oblique", file: "/fonts/Helvetica.ttc", index: 2 },
      { weight: 700, italic: false, style: "Bold", file: "/fonts/Helvetica.ttc", index: 1 },
    ],
  },
  {
    family: "Georgia",
    styles: [{ weight: 400, italic: false, style: "Regular", file: "/fonts/Georgia.ttf", index: 0 }],
  },
];

/** Storage that hands over the families above and a byte for each file. */
export const fakeFontStorage = () => ({
  listFonts: async () => FAMILIES.map((f) => ({ ...f, styles: f.styles.map((s) => ({ ...s })) })),
  readFont: async () => new Uint8Array([0]),
  glyphOutlines: async (_file: string, _index: number, glyphs: number[]) =>
    // A square an em across for every glyph, which is enough to tell an outline from nothing.
    glyphs.map(() => "M0 0L1 0L1 -1L0 -1Z"),
});
