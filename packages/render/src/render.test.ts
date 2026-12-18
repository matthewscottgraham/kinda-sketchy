import { shape } from "@kinda-sketchy/document/testing";
import { createCanvas, type Canvas, type KnownObject, type Layer, type Rectangle } from "@kinda-sketchy/document";
import { rectPath, scaling, type Matrix } from "@kinda-sketchy/geometry";
import type { CanvasKit } from "canvaskit-wasm";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createRenderer, type Frame, type Look } from "./index";
import { difference, loadCanvasKit, pixelsOf } from "./testing";

const LOOK: Look = { pasteboard: "#202020", edge: "#000000", checker: { size: 8, light: "#ffffff", dark: "#cccccc" } };
const PICTURES = join(import.meta.dirname, "../test-images");
/** Set KS_UPDATE_IMAGES=1 to save new reference pictures after a change that is meant to look different. */
const UPDATE = process.env.KS_UPDATE_IMAGES === "1";

let ck: CanvasKit;
beforeAll(async () => {
  ck = await loadCanvasKit();
});

const base = { opacity: 1, visible: true, locked: false } as const;
const rect = (id: string, x: number, y: number, extra: Partial<Rectangle> = {}): Rectangle => ({
  type: "rect",
  id,
  ...base,
  transform: [1, 0, 0, 1, x, y],
  width: 40,
  height: 30,
  radius: 0,
  fill: "#ff0000",
  stroke: null,
  strokeWidth: 1,
  ...extra,
});

function canvasOf(objects: KnownObject[], extra: Partial<Canvas> = {}, layer: Partial<Layer> = {}): Canvas {
  const c = createCanvas(120, 80);
  return { ...c, ...extra, layers: [{ ...c.layers[0]!, objects, ...layer }] };
}

function draw(frame: Partial<Frame> & { canvas: Canvas }, size = [140, 100] as const) {
  const surface = ck.MakeSurface(size[0], size[1])!;
  const renderer = createRenderer(ck, surface);
  const view: Matrix = [1, 0, 0, 1, 10, 10];
  renderer.draw({ view, look: LOOK, marks: [], ...frame });
  const image = surface.makeImageSnapshot();
  const pixels = pixelsOf(ck, image);
  const png = image.encodeToBytes()!;
  image.delete();
  renderer.dispose();
  surface.delete();
  const at = (x: number, y: number) => [...pixels.slice((y * size[0] + x) * 4, (y * size[0] + x) * 4 + 4)];
  return { pixels, png, at };
}

/** Compares a picture with the one saved for this name, saving it if there is none yet. */
function matchesPicture(name: string, result: { pixels: Uint8Array; png: Uint8Array }) {
  const file = join(PICTURES, `${name}.png`);
  if (UPDATE || !existsSync(file)) {
    mkdirSync(PICTURES, { recursive: true });
    writeFileSync(file, result.png);
    return;
  }
  const saved = ck.MakeImageFromEncoded(readFileSync(file))!;
  const share = difference(result.pixels, pixelsOf(ck, saved));
  saved.delete();
  expect(share, `${name}.png differs`).toBeLessThan(0.002);
}

describe("pictures", () => {
  it("draw every shape type with fills, outlines and opacity", () => {
    const objects = Array.from({ length: 8 }, (_, i) => {
      const s = shape(i, `s${i}`);
      return {
        ...s,
        visible: true,
        transform: [0.25, 0, 0, 0.25, (i % 4) * 28 + 4, Math.floor(i / 4) * 38 + 4] as Matrix,
      };
    });
    matchesPicture("shapes", draw({ canvas: canvasOf(objects) }));
  });

  it("show a checkerboard where the canvas is see-through", () => {
    const result = draw({ canvas: canvasOf([rect("a", 40, 25)], { background: null }) });
    matchesPicture("see-through", result);
    expect(result.at(12, 12)).not.toEqual(result.at(20, 12));
  });

  it("draw nested groups and marks over the artwork", () => {
    const inner = rect("b", 0, 0, { fill: "#00aa00", opacity: 0.5 });
    const group: KnownObject = { type: "group", id: "g", ...base, transform: [1, 0, 0, 1, 50, 20], children: [inner] };
    const marks = [{ path: rectPath(60, 40), stroke: "#0088ff", width: 1, dash: [4, 2] as const }];
    matchesPicture("groups-and-marks", draw({ canvas: canvasOf([rect("a", 30, 10), group]), marks }));
  });
});

describe("drawing", () => {
  it("leaves out hidden objects and hidden layers", () => {
    expect(draw({ canvas: canvasOf([rect("a", 0, 0, { visible: false })]) }).at(20, 20)).toEqual([255, 255, 255, 255]);
    expect(draw({ canvas: canvasOf([rect("a", 0, 0)], {}, { visible: false }) }).at(20, 20)).toEqual([
      255, 255, 255, 255,
    ]);
    expect(draw({ canvas: canvasOf([rect("a", 0, 0)]) }).at(20, 20)).toEqual([255, 0, 0, 255]);
  });

  it("blends a see-through group as one, so its overlaps do not show", () => {
    const children = [rect("a", 0, 0, { fill: "#000000" }), rect("b", 20, 0, { fill: "#000000" })];
    const group: KnownObject = {
      type: "group",
      id: "g",
      ...base,
      opacity: 0.5,
      transform: [1, 0, 0, 1, 0, 0],
      children,
    };
    const { at } = draw({ canvas: canvasOf([group]) });
    expect(at(10 + 10, 20)).toEqual(at(10 + 30, 20));
  });

  it("clips the artwork to the canvas", () => {
    const { at } = draw({ canvas: canvasOf([rect("a", 100, 60)]) });
    expect(at(135, 80)).toEqual([0x20, 0x20, 0x20, 255]);
  });

  it("follows the view, and stretches the last picture when asked to be quick", () => {
    const surface = ck.MakeSurface(140, 100)!;
    const renderer = createRenderer(ck, surface);
    const frame: Frame = { canvas: canvasOf([rect("a", 0, 0)]), view: [1, 0, 0, 1, 10, 10], look: LOOK, marks: [] };
    expect(renderer.draw(frame)).toBeGreaterThan(0);
    expect(renderer.draw({ ...frame, view: scaling(2) }, "quick")).toBe(0);
    const image = surface.makeImageSnapshot();
    const px = pixelsOf(ck, image);
    image.delete();
    expect([...px.slice((40 * 140 + 50) * 4, (40 * 140 + 50) * 4 + 4)]).toEqual([255, 0, 0, 255]);
    expect(renderer.draw({ ...frame, view: scaling(2) })).toBeGreaterThan(0);
    renderer.dispose();
    surface.delete();
  });

  it("frees the outlines of objects that are gone", () => {
    const surface = ck.MakeSurface(140, 100)!;
    const renderer = createRenderer(ck, surface);
    const frame: Frame = {
      canvas: canvasOf([rect("a", 0, 0), rect("b", 50, 0)]),
      view: [1, 0, 0, 1, 0, 0],
      look: LOOK,
      marks: [],
    };
    renderer.draw(frame);
    expect(renderer.held).toBe(2);
    renderer.draw({ ...frame, canvas: canvasOf([rect("c", 0, 0)]) });
    expect(renderer.held).toBe(1);
    renderer.dispose();
    surface.delete();
  });
});
