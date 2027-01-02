import { describe, expect, it } from "vitest";
import {
  caretAt,
  clampCaret,
  deleteBack,
  deleteForward,
  hasSelection,
  insertText,
  selectAll,
  selected,
  selectedText,
} from "./edit";

describe("the selection", () => {
  it("is empty while the caret and its anchor agree", () => {
    expect(hasSelection(caretAt(2))).toBe(false);
  });

  it("reads the same whichever way it was dragged", () => {
    expect(selected({ at: 1, anchor: 4 })).toEqual({ from: 1, to: 4 });
    expect(selected({ at: 4, anchor: 1 })).toEqual({ from: 1, to: 4 });
  });

  it("hands over the text it covers", () => {
    expect(selectedText("abcd", { at: 3, anchor: 1 })).toBe("bc");
  });

  it("takes everything", () => {
    expect(selectAll("abc")).toEqual({ at: 3, anchor: 0 });
  });
});

describe("typing", () => {
  it("puts text in at the caret", () => {
    expect(insertText("ad", caretAt(1), "bc")).toEqual({ text: "abcd", caret: caretAt(3) });
  });

  it("replaces the selection", () => {
    expect(insertText("abcd", { at: 3, anchor: 1 }, "x")).toEqual({ text: "axd", caret: caretAt(2) });
  });

  it("takes a newline as it comes", () => {
    expect(insertText("ab", caretAt(2), "\n").text).toBe("ab\n");
  });
});

describe("deleting", () => {
  it("takes the code point before the caret", () => {
    expect(deleteBack("abc", caretAt(2))).toEqual({ text: "ac", caret: caretAt(1) });
  });

  it("takes a code point written as two places whole", () => {
    expect(deleteBack("a\u{1f600}", caretAt(3))).toEqual({ text: "a", caret: caretAt(1) });
    expect(deleteForward("\u{1f600}b", caretAt(0))).toEqual({ text: "b", caret: caretAt(0) });
  });

  it("does nothing at either end", () => {
    expect(deleteBack("ab", caretAt(0)).text).toBe("ab");
    expect(deleteForward("ab", caretAt(2)).text).toBe("ab");
  });

  it("takes the selection when there is one", () => {
    expect(deleteBack("abcd", { at: 1, anchor: 3 })).toEqual({ text: "ad", caret: caretAt(1) });
    expect(deleteForward("abcd", { at: 1, anchor: 3 })).toEqual({ text: "ad", caret: caretAt(1) });
  });
});

describe("a caret in text that changed", () => {
  it("is held inside it", () => {
    expect(clampCaret("ab", { at: 9, anchor: -1 })).toEqual({ at: 2, anchor: 0 });
  });
});
