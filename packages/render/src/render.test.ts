import { shape } from "@kinda-sketchy/document/testing";
import { createCanvas, type Canvas, type KnownObject, type Layer, type Rectangle } from "@kinda-sketchy/document";
import { rectPath, scaling, type Matrix } from "@kinda-sketchy/geometry";
import type { CanvasKit } from "canvaskit-wasm";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { eraseStroke, ringsToOutlines, strokeOutline } from "@kinda-sketchy/brushes";
import type { BrushKind, PathShape, Stroke, StrokeNode } from "@kinda-sketchy/document";
import { createRenderer, mergeOutline, type Frame, type Look } from "./index";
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

const wavy = (y: number, extra: Partial<StrokeNode> = {}): StrokeNode[] =>
  Array.from({ length: 5 }, (_, i) => ({
    x: 8 + i * 25,
    y: y + (i % 2 ? -6 : 6),
    inX: -8,
    inY: 0,
    outX: 8,
    outY: 0,
    pressure: 0.3 + i * 0.15,
    width: 1,
    ...extra,
  }));

function brushStroke(id: string, kind: BrushKind, y: number, extra: Partial<Stroke> = {}): Stroke {
  return {
    type: "stroke",
    id,
    ...base,
    transform: [1, 0, 0, 1, 0, 0],
    color: "#203040",
    brush: {
      id: kind,
      kind,
      size: kind === "colour" ? 10 : 6,
      pressure: 0.8,
      taper: kind === "ink" ? 1 : 0,
      opacity: kind === "colour" ? 0.6 : 1,
    },
    seed: 7,
    start: 0,
    blunt: [false, false],
    nodes: wavy(y),
    ...extra,
  };
}

describe("brushes", () => {
  it("draw ink, pencil, colour and an outline with a hole", () => {
    const ring: PathShape = {
      type: "path",
      id: "o",
      ...base,
      transform: [1, 0, 0, 1, 100, 50],
      fill: "#aa3300",
      stroke: null,
      strokeWidth: 1,
      closed: true,
      nodes: [
        { x: 0, y: 0, inX: 0, inY: 0, outX: 0, outY: 0 },
        { x: 20, y: 0, inX: 0, inY: 0, outX: 0, outY: 0 },
        { x: 20, y: 20, inX: 0, inY: 0, outX: 0, outY: 0 },
        { x: 0, y: 20, inX: 0, inY: 0, outX: 0, outY: 0 },
      ],
      holes: [
        [
          { x: 5, y: 5, inX: 0, inY: 0, outX: 0, outY: 0 },
          { x: 5, y: 15, inX: 0, inY: 0, outX: 0, outY: 0 },
          { x: 15, y: 15, inX: 0, inY: 0, outX: 0, outY: 0 },
          { x: 15, y: 5, inX: 0, inY: 0, outX: 0, outY: 0 },
        ],
      ],
    };
    const objects = [
      brushStroke("ink", "ink", 12),
      brushStroke("pencil", "pencil", 32),
      brushStroke("colour", "colour", 55),
      ring,
    ];
    matchesPicture("brushes", draw({ canvas: canvasOf(objects) }));
    // The middle of the ring is empty, and its edge is filled.
    const alone = draw({ canvas: canvasOf([ring]) });
    expect(alone.at(120, 70)).toEqual([255, 255, 255, 255]);
    expect(alone.at(112, 62)).not.toEqual([255, 255, 255, 255]);
  });

  it("draw a pencil stroke the same every time", () => {
    const canvas = canvasOf([brushStroke("p", "pencil", 40)]);
    expect(difference(draw({ canvas }).pixels, draw({ canvas }).pixels, 0)).toBe(0);
  });

  it("keep a pencil stroke's grain where it was after a cut", () => {
    const whole = brushStroke("p", "pencil", 40, { nodes: wavy(40, { pressure: 0.8 }) });
    const pieces = eraseStroke(whole, [1, 0, 0, 1, 0, 0], { a: { x: 60, y: 0 }, b: { x: 60, y: 80 }, radius: 4 })!;
    const before = draw({ canvas: canvasOf([whole]) });
    const after = draw({ canvas: canvasOf(pieces) });
    // Away from the cut, nothing changed.
    const outside = (pixels: Uint8Array) =>
      pixels.filter((_, i) => {
        const x = (i >> 2) % 140;
        return x < 55 || x > 85;
      });
    expect(difference(outside(before.pixels), outside(after.pixels))).toBeLessThan(0.002);
  });

  it("merge a looped stroke into one outline with a hole", () => {
    const loop: Stroke = brushStroke("l", "ink", 0, {
      brush: { id: "ink", kind: "ink", size: 6, pressure: 0, taper: 0, opacity: 1 },
      nodes: [
        { x: 0, y: 0, inX: 0, inY: 0, outX: 40, outY: 0, pressure: 1, width: 1 },
        { x: 40, y: 40, inX: 0, inY: -20, outX: 0, outY: 20, pressure: 1, width: 1 },
        { x: 0, y: 60, inX: 20, inY: 0, outX: -20, outY: 0, pressure: 1, width: 1 },
        { x: 10, y: -10, inX: -10, inY: 20, outX: 0, outY: 0, pressure: 1, width: 1 },
      ],
    });
    const outlines = ringsToOutlines(mergeOutline(ck, strokeOutline(loop)));
    expect(outlines).toHaveLength(1);
    expect(outlines[0]!.holes.length).toBeGreaterThanOrEqual(1);
  });

  it("redraw 1,000 pencil strokes in reasonable time", () => {
    const strokes = Array.from({ length: 1000 }, (_, i) =>
      brushStroke(`p${i}`, "pencil", 0, { seed: i, transform: [0.5, 0, 0, 0.5, (i % 20) * 6, Math.floor(i / 20) * 2] }),
    );
    const surface = ck.MakeSurface(140, 100)!;
    const renderer = createRenderer(ck, surface);
    const frame: Frame = { canvas: canvasOf(strokes), view: [1, 0, 0, 1, 0, 0], look: LOOK, marks: [] };
    const first = renderer.draw(frame);
    // Drawn again with a new view, from the prepared strokes. Software drawing in tests is far slower than the app.
    const again = renderer.draw({ ...frame, view: [1, 0, 0, 1, 1, 0] });
    renderer.dispose();
    surface.delete();
    expect(first).toBeLessThan(5000);
    expect(again).toBeLessThan(first);
  });
});
