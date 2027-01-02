import { createCanvas, type Canvas, type TextBox } from "@kinda-sketchy/document";
import { layoutText } from "@kinda-sketchy/text";
import type { CanvasKit, Typeface } from "canvaskit-wasm";
import { beforeAll, describe, expect, it } from "vitest";
import { renderFont } from "./fonts";
import { createRenderer, type Look } from "./renderer";
import { loadCanvasKit, pixelsOf, systemTypeface } from "./testing";

const LOOK: Look = { pasteboard: "#202020", edge: "#000000", checker: { size: 8, light: "#ffffff", dark: "#cccccc" } };

let ck: CanvasKit;
let typeface: Typeface | null;
beforeAll(async () => {
  ck = await loadCanvasKit();
  typeface = systemTypeface(ck);
});

const words = (extra: Partial<TextBox> = {}): TextBox => ({
  type: "text",
  id: "t1",
  transform: [1, 0, 0, 1, 10, 10],
  opacity: 1,
  visible: true,
  locked: false,
  text: "Hi",
  font: { family: "Whatever", weight: 400, italic: false },
  size: 30,
  lineHeight: 1,
  letterSpacing: 0,
  align: "left",
  width: 100,
  height: 40,
  fill: "#000000",
  stroke: null,
  strokeWidth: 1,
  ...extra,
});

function canvasOf(text: TextBox): Canvas {
  const c = createCanvas(120, 80);
  return { ...c, layers: [{ ...c.layers[0]!, objects: [text] }] };
}

/** Draws on a white canvas and counts the pixels the text darkened. */
function inked(text: TextBox, font = true): { dark: number; at: (x: number, y: number) => number } {
  if (!typeface) throw new Error("no font to draw with");
  const surface = ck.MakeSurface(120, 80)!;
  const measured = renderFont(ck, typeface);
  const renderer = createRenderer(ck, surface, { font: font ? () => measured : undefined });
  renderer.draw({
    canvas: { ...canvasOf(text), background: "#ffffff" },
    view: [1, 0, 0, 1, 0, 0],
    look: LOOK,
    marks: [],
  });
  const image = surface.makeImageSnapshot();
  const pixels = pixelsOf(ck, image);
  image.delete();
  renderer.dispose();
  measured.free();
  surface.delete();
  const at = (x: number, y: number) => pixels[(y * 120 + x) * 4] ?? 255;
  // Only inside the canvas: the edge drawn around it is dark itself.
  let dark = 0;
  for (let x = 2; x < 118; x += 1) for (let y = 2; y < 78; y += 1) if (at(x, y) < 128) dark += 1;
  return { dark, at };
}

describe.runIf(process.env.KS_NO_FONTS !== "1")("drawing text", () => {
  it("has a font to draw with", () => {
    expect(typeface, "no font file could be read on this computer").toBeTruthy();
  });

  it("puts ink on the canvas", () => {
    expect(inked(words()).dark).toBeGreaterThan(20);
  });

  it("draws nothing without a font", () => {
    expect(inked(words(), false).dark).toBe(0);
  });

  it("draws nothing for an empty box", () => {
    expect(inked(words({ text: "" })).dark).toBe(0);
  });

  it("draws more ink for more words", () => {
    const one = inked(words({ text: "Hi" })).dark;
    const many = inked(words({ text: "Hi there" })).dark;
    expect(many).toBeGreaterThan(one);
  });

  it("follows the box's own place on the canvas", () => {
    const left = inked(words({ transform: [1, 0, 0, 1, 2, 10] }));
    const right = inked(words({ transform: [1, 0, 0, 1, 60, 10] }));
    expect(left.dark).toBeGreaterThan(20);
    expect(right.dark).toBeGreaterThan(20);
    // The same words, moved across: the left half of the canvas is inked in one and not the other.
    const inkedLeft = (out: { at: (x: number, y: number) => number }) => {
      for (let x = 2; x < 40; x += 1) for (let y = 2; y < 78; y += 1) if (out.at(x, y) < 128) return true;
      return false;
    };
    expect(inkedLeft(left)).toBe(true);
    expect(inkedLeft(right)).toBe(false);
  });

  it("measures a real typeface the way layout wants it", () => {
    if (!typeface) throw new Error("no font to draw with");
    const measured = renderFont(ck, typeface);
    const vertical = measured.face.vertical();
    expect(vertical.ascent).toBeGreaterThan(0);
    expect(vertical.descent).toBeGreaterThan(0);
    expect(vertical.ascent + vertical.descent).toBeLessThan(3);
    const layout = layoutText(measured.face, "Hi", { ...words(), width: 0 });
    expect(layout.lines).toHaveLength(1);
    expect(layout.width).toBeGreaterThan(0);
    expect(layout.lines[0]?.cells).toHaveLength(2);
    measured.free();
  });

  it("measures letters as fractions of the size, not whole pixels", () => {
    if (!typeface) throw new Error("no font to draw with");
    const measured = renderFont(ck, typeface);
    const advances = measured.face.advances(measured.face.glyphs("illmmw"));
    // Whole numbers here would mean the engine rounded every letter to a pixel at the size it was measured at.
    expect(advances.every((a) => a > 0 && a < 2)).toBe(true);
    expect(advances.some((a) => a !== Math.round(a))).toBe(true);
    // A narrow letter is narrower than a wide one in every font worth the name.
    expect(advances[0]!).toBeLessThan(advances[3]!);
    measured.free();
  });
});
