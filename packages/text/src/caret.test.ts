import { describe, expect, it } from "vitest";
import { caretLine, indexAt, moveCaret, wordAround } from "./caret";
import { DEFAULT_STYLE, layoutText, type TextStyle } from "./layout";
import { fakeFace } from "./testing";

const face = fakeFace();
const words = (text: string, over: Partial<TextStyle> = {}) =>
  layoutText(face, text, { ...DEFAULT_STYLE, size: 10, ...over });

describe("the caret", () => {
  it("sits at the left edge of an empty box", () => {
    expect(caretLine(words(""), 0)).toEqual({ x: 0, top: 0, bottom: 10 });
  });

  it("sits before the glyph at its index", () => {
    expect(caretLine(words("abc"), 2).x).toBe(10);
  });

  it("sits past the last glyph at the end", () => {
    expect(caretLine(words("abc"), 3).x).toBe(15);
  });

  it("reaches from the ascent to the descent of its own line", () => {
    const out = caretLine(words("a\nb"), 2);
    expect([out.top, out.bottom]).toEqual([10, 20]);
  });

  it("shows at the start of the line below at a wrap", () => {
    const out = words("aa bb cc", { width: 30 });
    expect(caretLine(out, 6).x).toBe(0);
  });
});

describe("hit testing", () => {
  it("takes the nearest gap between glyphs", () => {
    const out = words("abc");
    expect(indexAt(out, { x: 0, y: 5 })).toBe(0);
    expect(indexAt(out, { x: 4, y: 5 })).toBe(1);
    expect(indexAt(out, { x: 99, y: 5 })).toBe(3);
  });

  it("picks the line the point is on", () => {
    const out = words("ab\ncd");
    expect(indexAt(out, { x: 0, y: 15 })).toBe(3);
  });

  it("clamps above the first line and below the last", () => {
    const out = words("ab\ncd");
    expect(indexAt(out, { x: 99, y: -50 })).toBe(2);
    expect(indexAt(out, { x: 0, y: 500 })).toBe(3);
  });

  it("does not land past the end of a wrapped line", () => {
    const out = words("aa bb cc", { width: 30 });
    expect(indexAt(out, { x: 999, y: 5 })).toBe(6);
  });
});

describe("moving", () => {
  const out = words("ab cd\nef");

  it("steps one code point at a time", () => {
    expect(moveCaret(out, 1, "left")).toBe(0);
    expect(moveCaret(out, 1, "right")).toBe(2);
  });

  it("stays inside the text at either end", () => {
    expect(moveCaret(out, 0, "left")).toBe(0);
    expect(moveCaret(out, out.text.length, "right")).toBe(out.text.length);
  });

  it("steps over a code point written as two places", () => {
    const pair = words("a\u{1f600}b");
    expect(moveCaret(pair, 1, "right")).toBe(3);
    expect(moveCaret(pair, 3, "left")).toBe(1);
  });

  it("takes a word at a time", () => {
    expect(moveCaret(out, 0, "word-right")).toBe(2);
    expect(moveCaret(out, 2, "word-right")).toBe(5);
    expect(moveCaret(out, 5, "word-left")).toBe(3);
  });

  it("goes to the ends of its own line", () => {
    expect(moveCaret(out, 7, "line-start")).toBe(6);
    expect(moveCaret(out, 7, "line-end")).toBe(8);
    expect(moveCaret(out, 7, "start")).toBe(0);
    expect(moveCaret(out, 7, "end")).toBe(8);
  });

  it("keeps its place across when going up and down", () => {
    const grid = words("abcd\nefgh");
    expect(moveCaret(grid, 2, "down")).toBe(7);
    expect(moveCaret(grid, 7, "up")).toBe(2);
  });

  it("lands at the end of a shorter line below", () => {
    expect(moveCaret(out, 5, "down")).toBe(8);
  });

  it("goes to the start or the end when there is no line to go to", () => {
    expect(moveCaret(out, 3, "up")).toBe(0);
    expect(moveCaret(out, 7, "down")).toBe(8);
  });
});

describe("the word around a point", () => {
  it("takes letters and numbers", () => {
    expect(wordAround("one two3", 5)).toEqual({ from: 4, to: 8 });
  });

  it("takes the run of spaces when the point is not in a word", () => {
    expect(wordAround("one   two", 4)).toEqual({ from: 3, to: 6 });
  });

  it("takes the word before the point at its far end", () => {
    expect(wordAround("one two", 3)).toEqual({ from: 0, to: 3 });
  });

  it("stops at a newline", () => {
    expect(wordAround("a\n\nb", 2)).toEqual({ from: 2, to: 2 });
  });
});
