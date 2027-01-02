/** Where the caret sits, and what a click or an arrow key does to it. */

import { codePointAt, type Line, type TextLayout } from "./layout";

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** The caret as a line drawn in the box's own space. */
export interface CaretLine {
  readonly x: number;
  readonly top: number;
  readonly bottom: number;
}

export type Motion =
  "left" | "right" | "up" | "down" | "word-left" | "word-right" | "line-start" | "line-end" | "start" | "end";

/** The line a caret index belongs to. A wrap boundary belongs to the line below, where the caret shows. */
export function lineOf(layout: TextLayout, at: number): number {
  let found = 0;
  for (const [index, line] of layout.lines.entries()) {
    if (line.at <= at) found = index;
  }
  return found;
}

/** The x of a caret index within its line. */
function caretX(line: Line, at: number): number {
  if (at <= line.at) return line.left;
  for (const cell of line.cells) {
    if (at <= cell.at) return cell.x;
    if (at < cell.at + cell.length) return cell.x;
  }
  const last = line.cells[line.cells.length - 1];
  return last ? last.x + last.advance : line.left;
}

export function caretLine(layout: TextLayout, at: number): CaretLine {
  const index = lineOf(layout, at);
  const line = layout.lines[index];
  if (!line) return { x: 0, top: 0, bottom: layout.step };
  const { ascent, descent } = layout.vertical;
  const size = layout.style.size;
  return {
    x: caretX(line, at),
    top: line.baseline - ascent * size,
    bottom: line.baseline + descent * size,
  };
}

/** The caret index nearest a point in the box's own space. */
export function indexAt(layout: TextLayout, point: Point): number {
  if (layout.lines.length === 0) return 0;
  let index = 0;
  for (const [at, line] of layout.lines.entries()) {
    if (point.y >= line.baseline - layout.vertical.ascent * layout.style.size) index = at;
  }
  const line = layout.lines[index];
  if (!line) return 0;
  let best = line.at;
  let distance = Math.abs(point.x - line.left);
  const test = (x: number, where: number) => {
    const away = Math.abs(point.x - x);
    if (away < distance) {
      distance = away;
      best = where;
    }
  };
  for (const cell of line.cells) {
    test(cell.x, cell.at);
    test(cell.x + cell.advance, cell.at + cell.length);
  }
  // A wrapped line's last boundary belongs to the line below, where a click there would land anyway.
  return line.wrapped ? Math.min(best, line.end) : best;
}

const WORD = /[\p{L}\p{N}_]/u;

const isWord = (text: string, at: number) => {
  const point = codePointAt(text, at);
  return point ? WORD.test(point.text) : false;
};

/** The word around an index, as a double click takes it. A click outside a word takes the run of spaces. */
export function wordAround(text: string, at: number): { readonly from: number; readonly to: number } {
  const here = Math.max(0, Math.min(at, text.length));
  const word = isWord(text, here) || (here > 0 && isWord(text, here - 1));
  const wanted = (where: number) => (word ? isWord(text, where) : !isWord(text, where) && text[where] !== "\n");
  let from = here;
  while (from > 0 && wanted(from - 1)) from -= 1;
  let to = here;
  while (to < text.length && wanted(to)) {
    const point = codePointAt(text, to);
    to += point ? point.length : 1;
  }
  return { from, to };
}

const before = (text: string, at: number) => {
  if (at <= 0) return 0;
  const two = at >= 2 ? codePointAt(text, at - 2) : null;
  return two && two.length === 2 ? at - 2 : at - 1;
};

const after = (text: string, at: number) => {
  const point = codePointAt(text, at);
  return point ? at + point.length : Math.min(text.length, at + 1);
};

function wordLeft(text: string, at: number): number {
  let where = at;
  while (where > 0 && !isWord(text, before(text, where))) where = before(text, where);
  while (where > 0 && isWord(text, before(text, where))) where = before(text, where);
  return where;
}

function wordRight(text: string, at: number): number {
  let where = at;
  while (where < text.length && !isWord(text, where)) where = after(text, where);
  while (where < text.length && isWord(text, where)) where = after(text, where);
  return where;
}

/** The caret index a motion lands on. `wanted` is the x it is trying to keep while moving up and down. */
export function moveCaret(layout: TextLayout, at: number, motion: Motion, wanted?: number): number {
  const text = layout.text;
  const index = lineOf(layout, at);
  const line = layout.lines[index];
  switch (motion) {
    case "left":
      return before(text, at);
    case "right":
      return after(text, at);
    case "word-left":
      return wordLeft(text, at);
    case "word-right":
      return wordRight(text, at);
    case "line-start":
      return line ? line.at : 0;
    case "line-end":
      return line ? line.end : text.length;
    case "start":
      return 0;
    case "end":
      return text.length;
    case "up":
    case "down": {
      const next = layout.lines[index + (motion === "up" ? -1 : 1)];
      if (!next) return motion === "up" ? 0 : text.length;
      const x = wanted ?? caretLine(layout, at).x;
      return indexAt(layout, { x, y: next.baseline });
    }
  }
}
