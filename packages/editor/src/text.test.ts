import type { TextBox } from "@kinda-sketchy/document";
import { describe, expect, it } from "vitest";
import { textTool, typeKey, typeText, typedSelection, type KeyPress } from "./text";
import { at, setup } from "./testing";

const press = (key: string, keys: Partial<KeyPress> = {}): KeyPress => ({
  key,
  shift: false,
  mod: false,
  alt: false,
  ...keys,
});

/** Draws a box with the tool and types the text into it. */
function typed(text = "") {
  const kit = setup();
  const tool = textTool();
  tool.down(kit.ctx, at(20, 20));
  tool.move(kit.ctx, at(120, 60));
  tool.up(kit.ctx, at(120, 60));
  for (const letter of text) typeKey(kit.ctx, press(letter === "\n" ? "Enter" : letter));
  const box = () => kit.objects().find((o) => o.type === "text") as TextBox | undefined;
  return { ...kit, tool, box, words: () => box()?.text ?? null };
}

describe("drawing a box", () => {
  it("adds an empty box and starts typing into it", () => {
    const out = typed();
    const box = out.box();
    expect(box).toBeTruthy();
    expect(box?.text).toBe("");
    expect(out.typing()?.id).toBe(box?.id);
    expect(out.ctx.selection()).toEqual([box?.id]);
  });

  it("takes its place and size from the drag", () => {
    const box = typed().box();
    // The canvas is at twice the zoom, so the drag covers 50 by 20 canvas pixels.
    expect(box?.transform).toEqual([1, 0, 0, 1, 10, 10]);
    expect([box?.width, box?.height]).toEqual([50, 20]);
  });

  it("takes the style new text is set to", () => {
    const box = typed().box();
    expect(box?.font).toEqual({ family: "Test", weight: 400, italic: false });
    expect(box?.size).toBe(10);
    expect(box?.align).toBe("left");
  });

  it("gives a click a box a line high and wide enough to type in", () => {
    const kit = setup();
    const tool = textTool();
    tool.down(kit.ctx, at(20, 20));
    tool.up(kit.ctx, at(21, 20));
    const box = kit.objects().find((o) => o.type === "text") as TextBox | undefined;
    expect(box?.width).toBe(200);
    expect(box?.height).toBe(10);
  });
});

describe("typing", () => {
  it("puts letters in at the caret", () => {
    const out = typed("abc");
    expect(out.words()).toBe("abc");
    expect(out.typing()?.caret).toEqual({ at: 3, anchor: 3 });
  });

  it("keeps one run of letters in one undo step", () => {
    const out = typed("abc");
    out.doc.undo(out.id);
    expect(out.words()).toBe("");
  });

  it("starts a new undo step after the caret moves", () => {
    const out = typed("ab");
    typeKey(out.ctx, press("ArrowLeft"));
    typeKey(out.ctx, press("x"));
    expect(out.words()).toBe("axb");
    out.doc.undo(out.id);
    expect(out.words()).toBe("ab");
  });

  it("takes Enter as a new line", () => {
    expect(typed("a\nb").words()).toBe("a\nb");
  });

  it("deletes backwards and forwards", () => {
    const out = typed("abc");
    typeKey(out.ctx, press("Backspace"));
    expect(out.words()).toBe("ab");
    typeKey(out.ctx, press("ArrowLeft"));
    typeKey(out.ctx, press("Delete"));
    expect(out.words()).toBe("a");
  });

  it("selects with shift and replaces what is selected", () => {
    const out = typed("abc");
    typeKey(out.ctx, press("ArrowLeft", { shift: true }));
    typeKey(out.ctx, press("ArrowLeft", { shift: true }));
    expect(out.typing()?.caret).toEqual({ at: 1, anchor: 3 });
    expect(typedSelection(out.ctx)).toBe("bc");
    typeKey(out.ctx, press("x"));
    expect(out.words()).toBe("ax");
  });

  it("takes everything with the select all key", () => {
    const out = typed("abc");
    typeKey(out.ctx, press("a", { mod: true }));
    expect(typedSelection(out.ctx)).toBe("abc");
  });

  it("puts a plain arrow at the end of the selection", () => {
    const out = typed("abc");
    typeKey(out.ctx, press("a", { mod: true }));
    typeKey(out.ctx, press("ArrowLeft"));
    expect(out.typing()?.caret).toEqual({ at: 0, anchor: 0 });
  });

  it("pastes text in at the caret", () => {
    const out = typed("ab");
    typeKey(out.ctx, press("ArrowLeft"));
    expect(typeText(out.ctx, "xy")).toBe(true);
    expect(out.words()).toBe("axyb");
  });

  it("leaves shortcuts alone", () => {
    const out = typed("a");
    expect(typeKey(out.ctx, press("s", { mod: true }))).toBe(false);
    expect(typeKey(out.ctx, press("F2"))).toBe(false);
    expect(out.words()).toBe("a");
  });

  it("stops at Escape", () => {
    const out = typed("a");
    expect(typeKey(out.ctx, press("Escape"))).toBe(true);
    expect(out.typing()).toBe(null);
    expect(typeKey(out.ctx, press("b"))).toBe(false);
    expect(out.words()).toBe("a");
  });
});

describe("the pointer in a box being typed into", () => {
  it("puts the caret where it is clicked", () => {
    const out = typed("abcd");
    // Half a letter in at twice the zoom: the caret lands between the first and second letters.
    out.tool.down(out.ctx, at(20 + 2 * 5, 24));
    expect(out.typing()?.caret).toEqual({ at: 1, anchor: 1 });
  });

  it("selects by dragging across the words", () => {
    const out = typed("abcd");
    out.tool.down(out.ctx, at(20, 24));
    out.tool.move(out.ctx, at(20 + 2 * 15, 24));
    out.tool.up(out.ctx, at(20 + 2 * 15, 24));
    expect(typedSelection(out.ctx)).toBe("abc");
  });

  it("starts another box when the press lands outside", () => {
    const out = typed("abcd");
    out.tool.down(out.ctx, at(300, 200));
    out.tool.move(out.ctx, at(360, 240));
    out.tool.up(out.ctx, at(360, 240));
    expect(out.objects().filter((o) => o.type === "text")).toHaveLength(2);
    expect(out.typing()?.id).not.toBe(out.box()?.id);
  });
});
