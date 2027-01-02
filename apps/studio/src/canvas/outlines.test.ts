import { createCanvas, type Canvas, type Group, type PathShape, type TextBox } from "@kinda-sketchy/document";
import { describe, expect, it } from "vitest";
import { createFontLibrary, type FontLibrary } from "./fonts";
import { canvasWithOutlinedText, textBoxesIn, textOutlines } from "./outlines";
import { fakeFontStorage, fakeKit } from "./testing";

const words = (over: Partial<TextBox> = {}): TextBox => ({
  type: "text",
  id: "w1",
  transform: [1, 0, 0, 1, 5, 9],
  opacity: 0.5,
  visible: true,
  locked: false,
  text: "ab",
  font: { family: "Helvetica", weight: 400, italic: false },
  size: 20,
  lineHeight: 1,
  letterSpacing: 0,
  align: "left",
  width: 100,
  height: 20,
  fill: "#112233",
  stroke: "#000000",
  strokeWidth: 2,
  ...over,
});

/** A library with a loaded font, since nothing can be outlined until one is there. */
async function library(): Promise<FontLibrary> {
  const made = createFontLibrary(fakeFontStorage(), async () => fakeKit());
  for (let tries = 0; tries < 20 && !made.get(words().font); tries += 1)
    await new Promise((done) => setTimeout(done, 0));
  return made;
}

const outlines = fakeFontStorage().glyphOutlines;

describe("text as outlines", () => {
  it("makes one path for each letter, in its place", async () => {
    const group = (await textOutlines(await library(), outlines, words()))!;
    expect(group.type).toBe("group");
    expect(group.children).toHaveLength(2);
    const [first, second] = group.children as PathShape[];
    // Each letter is half an em wide, at a size of 20, and sits on the baseline an ascent down.
    expect(first!.transform).toEqual([20, 0, 0, 20, 0, 16]);
    expect(second!.transform).toEqual([20, 0, 0, 20, 10, 16]);
    expect(first!.nodes).toHaveLength(4);
    expect(first!.closed).toBe(true);
  });

  it("keeps the group where the box was, with its paint", async () => {
    const group = (await textOutlines(await library(), outlines, words()))!;
    expect(group.id).toBe("w1");
    expect(group.transform).toEqual([1, 0, 0, 1, 5, 9]);
    expect(group.opacity).toBe(0.5);
    const first = group.children[0] as PathShape;
    expect(first.fill).toBe("#112233");
    // The outline is drawn in the glyph's own space, which the size stretches, so the width comes down with it.
    expect(first.strokeWidth).toBe(2 / 20);
  });

  it("names the group after the first line of the words", async () => {
    const group = (await textOutlines(await library(), outlines, words({ text: "one\ntwo" })))!;
    expect(group.name).toBe("one");
  });

  it("leaves out letters with no outline, such as a space", async () => {
    const none = async () => ["", ""];
    const group = (await textOutlines(await library(), none, words()))!;
    expect(group.children).toEqual([]);
  });

  it("waits for the font rather than making the wrong shapes", async () => {
    const never = createFontLibrary(fakeFontStorage(), () => new Promise(() => {}));
    expect(await textOutlines(never, outlines, words())).toBeNull();
  });
});

const canvasWith = (objects: (TextBox | Group)[]): Canvas => {
  const canvas = createCanvas(100, 50);
  return { ...canvas, layers: [{ ...canvas.layers[0]!, objects }] };
};

describe("a canvas for an export", () => {
  const inGroup: Group = {
    type: "group",
    id: "g1",
    transform: [1, 0, 0, 1, 0, 0],
    opacity: 1,
    visible: true,
    locked: false,
    children: [words({ id: "w2" })],
  };

  it("finds the text boxes wherever they are", () => {
    expect(textBoxesIn(canvasWith([words(), inGroup])).map((o) => o.id)).toEqual(["w1", "w2"]);
  });

  it("puts outlines in place of every box, leaving the rest alone", async () => {
    const out = await canvasWithOutlinedText(await library(), outlines, canvasWith([words(), inGroup]));
    expect(out.outlined).toBe(2);
    expect(out.left).toBe(0);
    const objects = out.canvas.layers[0]!.objects;
    expect(objects[0]!.type).toBe("group");
    const group = objects[1] as Group;
    expect(group.id).toBe("g1");
    expect(group.children[0]!.type).toBe("group");
    // The canvas it was given is not touched.
    expect(textBoxesIn(canvasWith([words(), inGroup]))).toHaveLength(2);
  });

  it("leaves a box alone when its font has not loaded", async () => {
    const never = createFontLibrary(fakeFontStorage(), () => new Promise(() => {}));
    const out = await canvasWithOutlinedText(never, outlines, canvasWith([words()]));
    expect([out.outlined, out.left]).toEqual([0, 1]);
    expect(out.canvas.layers[0]!.objects[0]!.type).toBe("text");
  });

  it("hands back the canvas as it is when there is no text", async () => {
    const canvas = canvasWith([inGroup.children[0]!.type === "text" ? inGroup : inGroup]);
    const plain = { ...canvas, layers: [{ ...canvas.layers[0]!, objects: [] }] };
    const out = await canvasWithOutlinedText(await library(), outlines, plain);
    expect(out.canvas).toBe(plain);
  });
});
