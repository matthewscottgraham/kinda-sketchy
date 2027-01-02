/** Typing into a string, with a caret and a selection. */

import { codePointAt } from "./layout";

export interface Caret {
  /** Where the caret is. */
  readonly at: number;
  /** Where the selection started. The same as `at` when nothing is selected. */
  readonly anchor: number;
}

export interface Edited {
  readonly text: string;
  readonly caret: Caret;
}

export const caretAt = (at: number): Caret => ({ at, anchor: at });

export const hasSelection = (caret: Caret) => caret.at !== caret.anchor;

export function selected(caret: Caret): { readonly from: number; readonly to: number } {
  return caret.at < caret.anchor ? { from: caret.at, to: caret.anchor } : { from: caret.anchor, to: caret.at };
}

export const selectedText = (text: string, caret: Caret) => {
  const { from, to } = selected(caret);
  return text.slice(from, to);
};

/** Puts text in, replacing the selection. Newlines come in as they are. */
export function insertText(text: string, caret: Caret, added: string): Edited {
  const { from, to } = selected(caret);
  return { text: text.slice(0, from) + added + text.slice(to), caret: caretAt(from + added.length) };
}

/** Backspace. Takes the selection if there is one, otherwise the code point before the caret. */
export function deleteBack(text: string, caret: Caret): Edited {
  const { from, to } = selected(caret);
  if (from !== to) return { text: text.slice(0, from) + text.slice(to), caret: caretAt(from) };
  if (from === 0) return { text, caret };
  let start = from - 1;
  const two = codePointAt(text, from - 2);
  if (two && from - 2 + two.length === from) start = from - 2;
  return { text: text.slice(0, start) + text.slice(from), caret: caretAt(start) };
}

/** Delete, or forward delete. */
export function deleteForward(text: string, caret: Caret): Edited {
  const { from, to } = selected(caret);
  if (from !== to) return { text: text.slice(0, from) + text.slice(to), caret: caretAt(from) };
  const point = codePointAt(text, from);
  if (!point) return { text, caret };
  return { text: text.slice(0, from) + text.slice(from + point.length), caret: caretAt(from) };
}

export const selectAll = (text: string): Caret => ({ at: text.length, anchor: 0 });

/** Keeps a caret inside text that changed under it. */
export function clampCaret(text: string, caret: Caret): Caret {
  const hold = (at: number) => Math.max(0, Math.min(at, text.length));
  return { at: hold(caret.at), anchor: hold(caret.anchor) };
}
