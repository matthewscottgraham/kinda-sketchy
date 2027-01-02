import { describe, expect, it } from "vitest";
import { DEFAULT_STYLE, layoutText, placedGlyphs, type TextStyle } from "./layout";
import { fakeFace } from "./testing";

const face = fakeFace();
const style = (over: Partial<TextStyle> = {}): TextStyle => ({ ...DEFAULT_STYLE, size: 10, ...over });
const words = (text: string, over: Partial<TextStyle> = {}) => layoutText(face, text, style(over));

describe("laying out", () => {
  it("puts one cell on the line for each code point", () => {
    const out = words("abc");
    expect(out.lines).toHaveLength(1);
    expect(out.lines[0]?.cells.map((c) => c.x)).toEqual([0, 5, 10]);
    expect(out.width).toBe(15);
  });

  it("measures each glyph on its own", () => {
    expect(words("im").width).toBe(2.5 + 10);
  });

  it("keeps a code point written as two places together", () => {
    const out = words("a\u{1f600}b");
    expect(out.lines[0]?.cells.map((c) => [c.at, c.length])).toEqual([
      [0, 1],
      [1, 2],
      [3, 1],
    ]);
  });

  it("adds letter spacing after every glyph", () => {
    expect(words("ab", { letterSpacing: 2 }).width).toBe(14);
  });

  it("takes the height from the font and the line height", () => {
    const out = words("a\nb", { lineHeight: 1.5 });
    expect(out.step).toBe(15);
    expect(out.height).toBe(30);
    expect(out.lines.map((line) => line.baseline)).toEqual([8, 23]);
  });

  it("breaks at newlines, counting the places they take", () => {
    const out = words("ab\ncd");
    expect(out.lines.map((line) => [line.at, line.end])).toEqual([
      [0, 2],
      [3, 5],
    ]);
    expect(out.lines.every((line) => !line.wrapped)).toBe(true);
  });

  it("leaves an empty line between two newlines", () => {
    expect(words("a\n\nb").lines).toHaveLength(3);
  });
});

describe("wrapping", () => {
  it("wraps at a space when the next word does not fit", () => {
    const out = words("aa bb cc", { width: 30 });
    expect(out.lines.map((line) => out.text.slice(line.at, line.end))).toEqual(["aa bb ", "cc"]);
    expect(out.lines[0]?.wrapped).toBe(true);
  });

  it("hangs a trailing space outside the box", () => {
    const out = words("aa bb cc", { width: 30 });
    expect(out.lines[0]?.cells).toHaveLength(6);
    expect(out.lines[0]?.width).toBe(25);
  });

  it("breaks a word that fills the box on its own", () => {
    const out = words("aaaaaa", { width: 20 });
    expect(out.lines.map((line) => out.text.slice(line.at, line.end))).toEqual(["aaaa", "aa"]);
  });

  it("does not wrap when the box has no width", () => {
    expect(words("aa bb cc").lines).toHaveLength(1);
  });
});

describe("alignment", () => {
  it("leaves a left line at the edge", () => {
    expect(words("ab", { width: 40 }).lines[0]?.left).toBe(0);
  });

  it("centres a line in the box", () => {
    expect(words("ab", { width: 40, align: "centre" }).lines[0]?.left).toBe(15);
  });

  it("puts a right line against the far edge", () => {
    expect(words("ab", { width: 40, align: "right" }).lines[0]?.left).toBe(30);
  });

  it("aligns against the widest line when the box has no width", () => {
    const out = words("aa\na", { align: "right" });
    expect(out.lines.map((line) => line.left)).toEqual([0, 5]);
  });
});

describe("placed glyphs", () => {
  it("hands the renderer a glyph and a point each", () => {
    const out = placedGlyphs(words("ab\nc"));
    expect(out.glyphs).toEqual(["a", "b", "c"].map((c) => c.codePointAt(0)));
    expect(out.points).toEqual([0, 8, 5, 8, 0, 18]);
  });
});
