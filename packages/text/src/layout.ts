/**
 * Laying text out, one glyph after another.
 *
 * Everything here works from measurements a font hands over, so the same layout serves the renderer,
 * the caret, hit testing and the exporters. Measurements are fractions of the font size, which lets one
 * face be measured once and used at any size.
 *
 * Glyphs are laid out in the order they are written, with no shaping. Latin, Greek and Cyrillic are
 * served. Joining and right-to-left scripts are not, and nor are ligatures.
 */

/** How far a line reaches above and below the baseline, and the gap to the next, in fractions of the size. */
export interface FontVertical {
  readonly ascent: number;
  readonly descent: number;
  readonly gap: number;
}

/** What layout needs of a font. The app fills this in from the drawing engine, tests from a table. */
export interface FontFace {
  /** One glyph id for each code point of the text. */
  glyphs(text: string): readonly number[];
  /** How far the pen moves for each glyph, in fractions of the font size. */
  advances(glyphs: readonly number[]): readonly number[];
  vertical(): FontVertical;
}

export type TextAlign = "left" | "centre" | "right";

export interface TextStyle {
  readonly size: number;
  /** A multiple of the font's own line. 1 is the font's. */
  readonly lineHeight: number;
  /** Added after every glyph, in canvas pixels. */
  readonly letterSpacing: number;
  readonly align: TextAlign;
  /** The box the text wraps in. Nothing wraps when it is zero or less. */
  readonly width: number;
}

export const DEFAULT_STYLE: TextStyle = {
  size: 24,
  lineHeight: 1,
  letterSpacing: 0,
  align: "left",
  width: 0,
};

/** One code point, placed. `at` and `length` index the text as JavaScript counts it. */
export interface Cell {
  readonly at: number;
  readonly length: number;
  readonly glyph: number;
  /** The left edge of the glyph's advance, in the box's own space. */
  readonly x: number;
  readonly advance: number;
}

export interface Line {
  readonly at: number;
  /** One past the last code point of the line, not counting the newline that ended it. */
  readonly end: number;
  readonly cells: readonly Cell[];
  readonly left: number;
  readonly width: number;
  readonly baseline: number;
  /** A line that ends because the text wrapped, rather than at a newline or the end. */
  readonly wrapped: boolean;
}

export interface TextLayout {
  readonly lines: readonly Line[];
  /** The widest line. */
  readonly width: number;
  readonly height: number;
  /** The step from one baseline to the next. */
  readonly step: number;
  readonly vertical: FontVertical;
  readonly style: TextStyle;
  readonly text: string;
}

/** The code point at `at`, and how many places it takes. */
export function codePointAt(text: string, at: number): { readonly text: string; readonly length: number } | null {
  if (at < 0 || at >= text.length) return null;
  const point = text.codePointAt(at);
  if (point === undefined) return null;
  const written = String.fromCodePoint(point);
  return { text: written, length: written.length };
}

/** Every code point of the text, in order. */
export function codePoints(text: string): readonly { readonly text: string; readonly at: number }[] {
  const out: { text: string; at: number }[] = [];
  for (let at = 0; at < text.length;) {
    const point = codePointAt(text, at);
    if (!point) break;
    out.push({ text: point.text, at });
    at += point.length;
  }
  return out;
}

interface Measured {
  readonly at: number;
  readonly length: number;
  readonly glyph: number;
  readonly advance: number;
  readonly space: boolean;
}

const SPACE = /^[ \t\u00a0\u2000-\u200a\u3000]$/;

/** Measures one paragraph, code point by code point. */
function measure(face: FontFace, style: TextStyle, text: string, from: number): readonly Measured[] {
  const points = codePoints(text);
  const glyphs = face.glyphs(text);
  const advances = face.advances(glyphs);
  const out: Measured[] = [];
  for (const [index, point] of points.entries()) {
    const advance = advances[index] ?? 0;
    out.push({
      at: from + point.at,
      length: point.text.length,
      glyph: glyphs[index] ?? 0,
      advance: advance * style.size + style.letterSpacing,
      space: SPACE.test(point.text),
    });
  }
  return out;
}

/** Where a line may break: after a run of spaces, and nowhere else unless one word fills the box. */
function breakLines(run: readonly Measured[], width: number): readonly (readonly Measured[])[] {
  if (width <= 0) return [run];
  const lines: (readonly Measured[])[] = [];
  let line: Measured[] = [];
  let taken = 0;
  let breakAt = -1;
  let breakWidth = 0;
  for (const cell of run) {
    const wasSpace = line[line.length - 1]?.space === true;
    if (wasSpace && !cell.space) {
      breakAt = line.length;
      breakWidth = taken;
    }
    if (!cell.space && taken + cell.advance > width && line.length > 0) {
      if (breakAt > 0) {
        lines.push(line.slice(0, breakAt));
        line = line.slice(breakAt);
        taken -= breakWidth;
      } else {
        lines.push(line);
        line = [];
        taken = 0;
      }
      breakAt = -1;
      breakWidth = 0;
    }
    line.push(cell);
    taken += cell.advance;
  }
  lines.push(line);
  return lines;
}

/** Trailing spaces hang outside the box, as every text engine lets them. */
function lineWidth(cells: readonly Measured[]): number {
  let end = cells.length;
  while (end > 0 && cells[end - 1]?.space === true) end -= 1;
  let width = 0;
  for (let i = 0; i < end; i += 1) width += cells[i]?.advance ?? 0;
  return width;
}

/** Lays text out in a box. */
export function layoutText(face: FontFace, text: string, style: TextStyle): TextLayout {
  const vertical = face.vertical();
  const own = (vertical.ascent + vertical.descent + vertical.gap) * style.size;
  const step = own * style.lineHeight;
  const paragraphs = text.split("\n");
  const runs: { cells: readonly Measured[]; wrapped: boolean; at: number; end: number }[] = [];
  let from = 0;
  for (const paragraph of paragraphs) {
    const broken = breakLines(measure(face, style, paragraph, from), style.width);
    for (const [index, cells] of broken.entries()) {
      const first = cells[0];
      const last = cells[cells.length - 1];
      const at = first ? first.at : from;
      runs.push({
        cells,
        wrapped: index < broken.length - 1,
        at,
        end: last ? last.at + last.length : at,
      });
    }
    from += paragraph.length + 1;
  }

  const widest = runs.reduce((most, run) => Math.max(most, lineWidth(run.cells)), 0);
  const box = style.width > 0 ? style.width : widest;
  const lines: Line[] = runs.map((run, index) => {
    const width = lineWidth(run.cells);
    const left = style.align === "left" ? 0 : style.align === "centre" ? (box - width) / 2 : box - width;
    const cells: Cell[] = [];
    let x = left;
    for (const cell of run.cells) {
      cells.push({ at: cell.at, length: cell.length, glyph: cell.glyph, x, advance: cell.advance });
      x += cell.advance;
    }
    return {
      at: run.at,
      end: run.end,
      cells,
      left,
      width,
      baseline: vertical.ascent * style.size + index * step,
      wrapped: run.wrapped,
    };
  });

  return { lines, width: widest, height: Math.max(step * lines.length, own), step, vertical, style, text };
}

/** Where the glyphs go, for the renderer: one glyph id and one point each. */
export function placedGlyphs(layout: TextLayout): {
  readonly glyphs: readonly number[];
  readonly points: readonly number[];
} {
  const glyphs: number[] = [];
  const points: number[] = [];
  for (const line of layout.lines) {
    for (const cell of line.cells) {
      glyphs.push(cell.glyph);
      points.push(cell.x, line.baseline);
    }
  }
  return { glyphs, points };
}
