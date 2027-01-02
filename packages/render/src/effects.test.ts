import { createCanvas, type Canvas, type Effect, type Rectangle, type SceneObject } from "@kinda-sketchy/document";
import type { CanvasKit } from "canvaskit-wasm";
import { beforeAll, describe, expect, it } from "vitest";
import { effectMargin } from "./changed";
import { createRenderer } from "./renderer";
import { loadCanvasKit } from "./testing";

let ck: CanvasKit;
beforeAll(async () => (ck = await loadCanvasKit()));

const SIDE = 200;

const square = (effects?: Effect[], over: Partial<Rectangle> = {}): Rectangle => ({
  type: "rect",
  id: "r1",
  transform: [1, 0, 0, 1, 70, 70],
  opacity: 1,
  visible: true,
  locked: false,
  width: 60,
  height: 60,
  radius: 0,
  fill: "#cc2200",
  stroke: null,
  strokeWidth: 1,
  ...(effects ? { effects } : {}),
  ...over,
});

const canvasOf = (objects: SceneObject[], layer: Partial<Canvas["layers"][number]> = {}): Canvas => {
  const canvas = createCanvas(SIDE, SIDE);
  return { ...canvas, background: "#ffffff", layers: [{ ...canvas.layers[0]!, ...layer, objects }] };
};

/** The canvas drawn out at a scale, through the path an export takes. */
function drawn(canvas: Canvas, scale = 1) {
  const r = createRenderer(ck, ck.MakeSurface(8, 8)!);
  const out = r.exportPixels(canvas, { scale })!;
  r.dispose();
  return out;
}

const at = (out: { width: number; pixels: Uint8Array }, x: number, y: number) => {
  const i = (y * out.width + x) * 4;
  return [out.pixels[i]!, out.pixels[i + 1]!, out.pixels[i + 2]!, out.pixels[i + 3]!];
};

/** How far a colour is from another, counting every channel. */
const apart = (a: number[], b: number[]) => a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i]!)), 0);

/**
 * Drawn at `scale`, then shrunk back by averaging each block of pixels, so it can be held against the same
 * drawing at 1. Softening and filtering never line up exactly, so the comparison allows a few levels.
 */
function shrunk(canvas: Canvas, scale: number) {
  const big = drawn(canvas, scale);
  const out = new Uint8Array(SIDE * SIDE * 4);
  for (let y = 0; y < SIDE; y++)
    for (let x = 0; x < SIDE; x++)
      for (let c = 0; c < 4; c++) {
        let sum = 0;
        for (let dy = 0; dy < scale; dy++)
          for (let dx = 0; dx < scale; dx++)
            sum += big.pixels[((y * scale + dy) * big.width + x * scale + dx) * 4 + c]!;
        out[(y * SIDE + x) * 4 + c] = Math.round(sum / (scale * scale));
      }
  return { width: SIDE, pixels: out };
}

/** The worst a pixel differs between two pictures of the same size. */
function worst(a: { width: number; pixels: Uint8Array }, b: { width: number; pixels: Uint8Array }) {
  let most = 0;
  for (let i = 0; i < a.pixels.length; i++) most = Math.max(most, Math.abs(a.pixels[i]! - b.pixels[i]!));
  return most;
}

const blur: Effect = { kind: "blur", id: "e1", on: true, radius: 12 };
const shadow: Effect = { kind: "shadow", id: "e2", on: true, x: 14, y: 14, radius: 6, spread: 0, colour: "#000000" };
const glow: Effect = { kind: "glow", id: "e3", on: true, radius: 12, colour: "#00ff00", inside: false };
const inside: Effect = { kind: "glow", id: "e4", on: true, radius: 10, colour: "#0000ff", inside: true };
const outline: Effect = { kind: "outline", id: "e5", on: true, width: 6, colour: "#0000ff" };
const adjust: Effect = {
  kind: "adjust",
  id: "e6",
  on: true,
  brightness: 0,
  contrast: 0,
  saturation: -1,
  hue: 0,
};

describe("drawing effects", () => {
  it("leaves a plain object exactly as it was", () => {
    expect(worst(drawn(canvasOf([square()])), drawn(canvasOf([square([])])))).toBe(0);
    expect(worst(drawn(canvasOf([square()])), drawn(canvasOf([square([{ ...blur, on: false }])])))).toBe(0);
  });

  it("softens an edge with a blur, and paints outside the shape", () => {
    const plain = drawn(canvasOf([square()]));
    const soft = drawn(canvasOf([square([blur])]));
    // Just outside the shape: white before, tinted after.
    expect(apart(at(plain, 64, 100), [255, 255, 255, 255])).toBeLessThan(3);
    expect(apart(at(soft, 64, 100), [255, 255, 255, 255])).toBeGreaterThan(20);
    // The middle stays the fill colour, which a blur of this width does not reach.
    expect(apart(at(soft, 100, 100), [204, 34, 0, 255])).toBeLessThan(3);
  });

  it("casts a shadow where the shape is not", () => {
    const out = drawn(canvasOf([square([shadow])]));
    // Down and to the right of the shape, where only the shadow falls.
    expect(at(out, 140, 140)[0]).toBeLessThan(200);
    // Up and to the left, nothing has changed.
    expect(apart(at(out, 50, 50), [255, 255, 255, 255])).toBeLessThan(3);
  });

  it("puts a glow around the shape and an inside glow within it", () => {
    const out = drawn(canvasOf([square([glow])]));
    const [r, g, b] = at(out, 64, 100);
    expect(g!).toBeGreaterThan(r!);
    expect(g!).toBeGreaterThan(b!);
    const inner = drawn(canvasOf([square([inside])]));
    // Blue appears just inside the edge, and the middle keeps the fill.
    expect(at(inner, 72, 100)[2]!).toBeGreaterThan(40);
    expect(apart(at(inner, 100, 100), [204, 34, 0, 255])).toBeLessThan(3);
  });

  it("draws a band of colour around the edge for an outline", () => {
    const out = drawn(canvasOf([square([outline])]));
    expect(apart(at(out, 66, 100), [0, 0, 255, 255])).toBeLessThan(6);
    expect(apart(at(out, 100, 100), [204, 34, 0, 255])).toBeLessThan(3);
    // Past the width of the band, the canvas is as it was.
    expect(apart(at(out, 60, 100), [255, 255, 255, 255])).toBeLessThan(3);
  });

  it("takes the colour out of the shape for an adjustment, and leaves the rest alone", () => {
    const out = drawn(canvasOf([square([adjust])]));
    const [r, g, b] = at(out, 100, 100);
    expect(Math.abs(r! - g!)).toBeLessThan(3);
    expect(Math.abs(g! - b!)).toBeLessThan(3);
    expect(apart(at(out, 20, 20), [255, 255, 255, 255])).toBeLessThan(3);
  });

  it("applies the effects in the order they are listed", () => {
    const outlineThenBlur = drawn(canvasOf([square([outline, blur])]));
    const blurThenOutline = drawn(canvasOf([square([blur, outline])]));
    expect(worst(outlineThenBlur, blurThenOutline)).toBeGreaterThan(20);
    // The one blurred last has a soft edge where the band was.
    expect(apart(at(outlineThenBlur, 62, 100), [255, 255, 255, 255])).toBeGreaterThan(10);
  });

  it("works on a layer as well as on an object", () => {
    const onObject = drawn(canvasOf([square([adjust])]));
    const onLayer = drawn(canvasOf([square()], { effects: [adjust] }));
    // The layer's effect covers the background too, so only the shape is compared.
    expect(apart(at(onObject, 100, 100), at(onLayer, 100, 100))).toBeLessThan(3);
    const [r, g] = at(onLayer, 100, 100);
    expect(Math.abs(r! - g!)).toBeLessThan(3);
  });

  it("follows the object's own transform", () => {
    const twice = canvasOf([square([blur], { transform: [2, 0, 0, 2, 20, 20], width: 30, height: 30 })]);
    const once = canvasOf([square([blur], { transform: [1, 0, 0, 1, 20, 20] })]);
    // The same shape at twice the size has twice the softness, so the two drawings differ.
    expect(worst(drawn(twice), drawn(once))).toBeGreaterThan(20);
  });
});

describe("effects at any scale", () => {
  const cases: [string, Effect][] = [
    ["blur", blur],
    ["shadow", shadow],
    ["glow", glow],
    ["inside glow", inside],
    ["outline", outline],
    ["adjustment", adjust],
  ];

  // The milestone is accepted on this: an effect measured in screen pixels anywhere would show up here at once.
  it.each(cases)(
    "draw %s the same at 1, 2 and 4 times",
    (_name, effect) => {
      const canvas = canvasOf([square([effect])]);
      const one = drawn(canvas);
      expect(worst(one, shrunk(canvas, 2))).toBeLessThan(16);
      expect(worst(one, shrunk(canvas, 4))).toBeLessThan(16);
      // Widening and softening a canvas four times over costs seconds without a graphics card, which tests run on.
    },
    30_000,
  );

  it("exports a part of the canvas the same as the whole of it", () => {
    const canvas = canvasOf([square([shadow, blur])]);
    const r = createRenderer(ck, ck.MakeSurface(8, 8)!);
    const whole = r.exportPixels(canvas)!;
    const part = r.exportPixels(canvas, { box: { x: 60, y: 60, width: 80, height: 80 } })!;
    r.dispose();
    for (let y = 0; y < 80; y++)
      for (let x = 0; x < 80; x++) expect(apart(at(part, x, y), at(whole, 60 + x, 60 + y))).toBeLessThan(3);
  });
});

describe("how far a canvas reaches", () => {
  // The margin is allowed to be generous: drawing a little more than is needed costs time, drawing less is wrong.
  it("is nothing without effects, and at least the furthest of them with", () => {
    expect(effectMargin(canvasOf([square()]))).toBe(0);
    const one = effectMargin(canvasOf([square([blur])]));
    expect(one).toBeGreaterThanOrEqual(18);
    expect(one).toBeLessThan(30);
    // Stretched by the object's transform, as the effect is drawn inside it.
    expect(effectMargin(canvasOf([square([blur], { transform: [3, 0, 0, 3, 0, 0] })]))).toBeCloseTo(one * 3, 5);
    expect(effectMargin(canvasOf([square()], { effects: [outline] }))).toBe(6);
  });
});

describe("masks", () => {
  /** A square of the mask's own, over the left half of the red square, with the red square clipped to it. */
  const masked = (kind: Canvas["layers"][number]["mask"], colour = "#ffffff") =>
    canvasOf([
      {
        ...square(),
        id: "m1",
        fill: colour,
        transform: [1, 0, 0, 1, 40, 70],
        width: 60,
        height: 60,
        ...(kind ? { mask: kind } : {}),
      },
      { ...square(), clip: true },
    ]);

  const RED = [204, 34, 0, 255];
  const WHITE = [255, 255, 255, 255];

  it("shows what is clipped to it where it has paint, and is not drawn itself", () => {
    const out = drawn(masked("alpha"));
    // Where the two squares overlap, the red shows through.
    expect(apart(at(out, 90, 100), RED)).toBeLessThan(3);
    // Where only the mask is, nothing is drawn: a clipping base would have shown white here.
    expect(apart(at(out, 50, 100), WHITE)).toBeLessThan(3);
    // Where only the red square is, the mask has cut it away.
    expect(apart(at(out, 120, 100), WHITE)).toBeLessThan(3);
  });

  it("is drawn as usual when nothing is clipped to it", () => {
    const canvas = canvasOf([{ ...square(), fill: "#00aa00", mask: "alpha" }]);
    expect(apart(at(drawn(canvas), 100, 100), [0, 170, 0, 255])).toBeLessThan(3);
  });

  it("shows the other part for the inverted kinds", () => {
    const out = drawn(masked("alpha-out"));
    expect(apart(at(out, 90, 100), WHITE)).toBeLessThan(3);
    expect(apart(at(out, 120, 100), RED)).toBeLessThan(3);
  });

  it("goes by how light the mask is for a luminance mask", () => {
    const light = drawn(masked("luminance", "#ffffff"));
    expect(apart(at(light, 90, 100), RED)).toBeLessThan(3);
    // Black hides what is clipped to it, where white showed it.
    const dark = drawn(masked("luminance", "#000000"));
    expect(apart(at(dark, 90, 100), WHITE)).toBeLessThan(3);
    // Inverted, black shows it.
    const out = drawn(masked("luminance-out", "#000000"));
    expect(apart(at(out, 90, 100), RED)).toBeLessThan(3);
  });

  it("masks a layer the same way", () => {
    const canvas = createCanvas(SIDE, SIDE);
    const base = canvas.layers[0]!;
    const out = drawn({
      ...canvas,
      background: "#ffffff",
      layers: [
        { ...base, id: "l1", mask: "alpha", objects: [{ ...square(), id: "m1", transform: [1, 0, 0, 1, 40, 70] }] },
        { ...base, id: "l2", clip: true, objects: [square()] },
      ],
    });
    expect(apart(at(out, 90, 100), RED)).toBeLessThan(3);
    expect(apart(at(out, 120, 100), WHITE)).toBeLessThan(3);
    expect(apart(at(out, 50, 100), WHITE)).toBeLessThan(3);
  });
});
