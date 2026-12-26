import { randomState, shape } from "@kinda-sketchy/document/testing";
import { createCanvas, type Canvas, type KnownObject, type Layer, type Rectangle } from "@kinda-sketchy/document";
import { rectPath, scaling, type Matrix } from "@kinda-sketchy/geometry";
import type { CanvasKit } from "canvaskit-wasm";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { eraseStroke, ringsToOutlines, strokeOutline } from "@kinda-sketchy/brushes";
import type { BrushKind, Group, PathShape, Reference, SceneObject, Stroke, StrokeNode } from "@kinda-sketchy/document";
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

  it("shows onion skins tinted and faded under the artwork, moved and cut to their frame", () => {
    // A red frame at (0, 0) shown where the current frame is, 60 pixels to the right, under a black square.
    const frameArt = canvasOf([rect("a", 0, 0)]);
    const current = canvasOf([rect("b", 60, 0, { width: 10, height: 10, fill: "#000000" })]);
    const onion = [
      {
        canvas: frameArt,
        clip: { x: 0, y: 0, width: 20, height: 30 },
        offset: { x: 60, y: 0 },
        tint: "#0000ff",
        opacity: 0.5,
      },
    ];
    const { at } = draw({ canvas: current, onion });
    const [r, g, b] = at(10 + 75, 10 + 20);
    // Mostly blue, a little red, faded over the white canvas.
    expect([r, g, b].map((v) => Math.round(v! / 8))).toEqual([22, 16, 26]);
    // The artwork stays on top, and nothing outside the frame's box shows.
    expect(at(10 + 65, 10 + 5)).toEqual([0, 0, 0, 255]);
    expect(at(10 + 85, 10 + 20)).toEqual([255, 255, 255, 255]);
    expect(at(10 + 20, 10 + 20)).toEqual([255, 255, 255, 255]);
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

describe("reading colours", () => {
  it("gives the artwork's colour without the checks behind see-through parts", () => {
    const surface = ck.MakeSurface(20, 20)!;
    const renderer = createRenderer(ck, surface);
    const canvas = canvasOf([rect("a", 10, 10), rect("b", 30, 10, { fill: "#0000ff80" })], { background: null });
    expect(renderer.colourAt(canvas, { x: 20, y: 20 })).toBe("#ff0000");
    // Half see-through blue over red mixes; over nothing it reads as the blue alone.
    expect(renderer.colourAt(canvas, { x: 45, y: 20 })).toBe("#7f0080");
    expect(renderer.colourAt(canvas, { x: 60, y: 20 })).toBe("#0000ff");
    expect(renderer.colourAt(canvas, { x: 100, y: 70 })).toBeNull();
    expect(renderer.colourAt({ ...canvas, background: "#ffffff" }, { x: 100, y: 70 })).toBe("#ffffff");
    expect(renderer.colourAt(canvas, { x: -5, y: 20 })).toBeNull();
    renderer.dispose();
    surface.delete();
  });
});

describe("blend modes and clipping", () => {
  const near = (got: number[], want: number[]) => got.forEach((v, i) => expect(Math.abs(v - want[i]!)).toBeLessThan(3));

  it("mix an object with what is under it", () => {
    const under = rect("a", 0, 0, { width: 100, height: 60, fill: "#808080" });
    const modes = { multiply: [128, 0, 0, 255], screen: [255, 128, 128, 255], difference: [127, 128, 128, 255] };
    for (const [blend, want] of Object.entries(modes)) {
      const top = rect("b", 0, 0, { fill: "#ff0000", blend: blend as Rectangle["blend"] });
      near(draw({ canvas: canvasOf([under, top]) }).at(20, 20), want);
    }
  });

  it("never mixes with the squares behind a see-through canvas", () => {
    const top = rect("b", 0, 0, { fill: "#ff0000", blend: "multiply" });
    const plain = draw({ canvas: canvasOf([{ ...top, blend: undefined }], { background: null }) });
    const mixed = draw({ canvas: canvasOf([top], { background: null }) });
    for (const [x, y] of [
      [12, 12],
      [20, 12],
      [12, 20],
      [30, 30],
    ])
      expect(mixed.at(x!, y!)).toEqual(plain.at(x!, y!));
  });

  it("show a clipped object only where the one below it has paint", () => {
    const base = rect("a", 0, 0, { width: 40, height: 30, fill: "#00ff00" });
    const clipped = rect("b", 20, 0, { width: 60, height: 30, fill: "#0000ff", clip: true });
    const { at } = draw({ canvas: canvasOf([base, clipped]) });
    expect(at(15, 20)).toEqual([0, 255, 0, 255]);
    expect(at(40, 20)).toEqual([0, 0, 255, 255]);
    // Past the base, the white background shows.
    expect(at(70, 20)).toEqual([255, 255, 255, 255]);
    // A hidden base hides what is clipped to it.
    expect(draw({ canvas: canvasOf([{ ...base, visible: false }, clipped]) }).at(40, 20)).toEqual([255, 255, 255, 255]);
    // With nothing below, it is drawn as usual.
    expect(draw({ canvas: canvasOf([clipped]) }).at(70, 20)).toEqual([0, 0, 255, 255]);
  });

  it("clip a layer to the layer below", () => {
    const c = createCanvas(120, 80);
    const layer = c.layers[0]!;
    const canvas: Canvas = {
      ...c,
      layers: [
        { ...layer, objects: [rect("a", 0, 0, { fill: "#00ff00" })] },
        { ...layer, id: "l2", clip: true, blend: "multiply", objects: [rect("b", 20, 0, { fill: "#ff00ff" })] },
      ],
    };
    const { at } = draw({ canvas });
    expect(at(15, 20)).toEqual([0, 255, 0, 255]);
    expect(at(40, 20)).toEqual([0, 0, 0, 255]);
    expect(at(60, 20)).toEqual([255, 255, 255, 255]);
  });

  it("look right side by side", () => {
    const objects: KnownObject[] = [];
    (["normal", "multiply", "screen", "overlay", "darken", "lighten", "add", "difference"] as const).forEach(
      (blend, i) => {
        const x = (i % 4) * 30;
        const y = Math.floor(i / 4) * 40;
        objects.push(
          rect(`u${i}`, x, y, { width: 26, height: 36, fill: "#3b6fb6" }),
          rect(`t${i}`, x + 6, y + 6, { width: 20, height: 24, fill: "#e0a040c0", blend }),
        );
      },
    );
    matchesPicture("blend-modes", draw({ canvas: canvasOf(objects) }));
  });
});

describe("gradients", () => {
  it("run between their two points in the shape's own space", () => {
    const stops = [
      { at: 0, colour: "#ff0000" },
      { at: 1, colour: "#0000ff" },
    ];
    const linear = rect("a", 20, 10, {
      width: 80,
      height: 40,
      fill: { kind: "linear", from: { x: 0, y: 0 }, to: { x: 80, y: 0 }, stops },
    });
    const { at } = draw({ canvas: canvasOf([linear]) });
    const near = (got: number[], want: number[]) =>
      got.forEach((v, i) => expect(Math.abs(v - want[i]!)).toBeLessThanOrEqual(10));
    near(at(31, 30), [255, 0, 0, 255]);
    near(at(109, 30), [0, 0, 255, 255]);
    const middle = at(70, 30);
    expect(middle[0]).toBeGreaterThan(100);
    expect(middle[2]).toBeGreaterThan(100);

    const radial = {
      ...linear,
      fill: { kind: "radial" as const, from: { x: 40, y: 20 }, to: { x: 60, y: 20 }, stops },
    };
    const r = draw({ canvas: canvasOf([radial]) });
    near(r.at(70, 40), [255, 0, 0, 255]);
    near(r.at(31, 21), [0, 0, 255, 255]);
  });
});

describe("references", () => {
  /** A bright magenta picture, a colour nothing else in these tests uses. */
  const MAGENTA = [255, 0, 255, 255];
  let picture: import("canvaskit-wasm").Image;
  beforeAll(() => {
    const pixels = new Uint8Array(8 * 8 * 4);
    for (let i = 0; i < pixels.length; i += 4) pixels.set(MAGENTA, i);
    picture = ck.MakeImage(
      {
        width: 8,
        height: 8,
        colorType: ck.ColorType.RGBA_8888,
        alphaType: ck.AlphaType.Unpremul,
        colorSpace: ck.ColorSpace.SRGB,
      },
      pixels,
      32,
    )!;
  });

  const ref = (id: string, extra: Partial<Reference> = {}): Reference => ({
    type: "reference",
    id,
    ...base,
    transform: [1, 0, 0, 1, 10, 10],
    file: "sketch--0000000000000001.png",
    width: 80,
    height: 50,
    ...extra,
  });
  const strip = (list: readonly SceneObject[]): SceneObject[] =>
    list
      .filter((o) => o.type !== "reference")
      .map((o) => (o.type === "group" ? { ...o, children: strip(o.children) } : o));
  const renderer = () => createRenderer(ck, ck.MakeSurface(10, 10)!, { picture: () => picture });

  /** Every place a reference can sit, alone and next to the things it could change. */
  function arrangements(): [string, Canvas][] {
    const two = (objects: SceneObject[], layer: Partial<Layer> = {}) => canvasOf(objects as KnownObject[], {}, layer);
    const group = (children: SceneObject[], extra: Partial<Group> = {}): Group => ({
      type: "group",
      id: "g",
      ...base,
      transform: [1, 0, 0, 1, 5, 5],
      children,
      ...extra,
    });
    const layered = (bottom: SceneObject[], top: SceneObject[], topLayer: Partial<Layer> = {}): Canvas => {
      const c = { ...createCanvas(120, 80), background: null };
      const layer = c.layers[0]!;
      return {
        ...c,
        layers: [
          { ...layer, objects: bottom },
          { ...layer, id: "top", objects: top, ...topLayer },
        ],
      };
    };
    return [
      ["alone", two([ref("r")])],
      ["on top", two([rect("a", 20, 20), ref("r")])],
      ["at the bottom", two([ref("r"), rect("a", 20, 20)])],
      ["between", two([rect("a", 0, 0), ref("r"), rect("b", 40, 30, { fill: "#00ff00" })])],
      ["faded", two([ref("r", { opacity: 0.4 }), rect("a", 20, 20)])],
      ["scaled past the edge", two([ref("r", { transform: [3, 0, 0, 3, -20, -20] })])],
      ["with a blend mode", two([rect("a", 20, 20), ref("r", { blend: "multiply" })])],
      ["as the base of a clip", two([ref("r"), rect("a", 20, 20, { clip: true })])],
      ["clipped to a shape", two([rect("a", 20, 20), ref("r", { clip: true })])],
      ["in a group", two([group([rect("a", 0, 0), ref("r")])])],
      ["in a faded group", two([group([ref("r"), rect("a", 0, 0)], { opacity: 0.5 })])],
      ["in a nested group", two([group([group([ref("r")], { id: "h" }), rect("a", 30, 30)])])],
      ["hidden", two([ref("r", { visible: false }), rect("a", 20, 20)])],
      ["locked", two([ref("r", { locked: true })])],
      ["in a layer of its own", layered([rect("a", 10, 10)], [ref("r")])],
      ["in a layer with a blend mode", layered([rect("a", 10, 10)], [ref("r")], { blend: "screen" })],
      ["in a clipped layer", layered([rect("a", 10, 10)], [ref("r"), rect("b", 30, 30)], { clip: true })],
      ["in a hidden layer", layered([rect("a", 10, 10)], [ref("r")], { visible: false })],
      ["on a see-through canvas", { ...two([ref("r"), rect("a", 20, 20)]), background: null }],
    ];
  }

  it("show on the canvas", () => {
    const r = renderer();
    expect(r.colourAt(canvasOf([ref("r") as KnownObject]), { x: 30, y: 30 })).toBe("#ff00ff");
    r.dispose();
  });

  it("never appear in an export, wherever they are", () => {
    const r = renderer();
    for (const [name, canvas] of arrangements()) {
      const exported = r.exportPixels(canvas, { scale: 2 })!;
      const without = r.exportPixels(
        { ...canvas, layers: canvas.layers.map((l) => ({ ...l, objects: strip(l.objects) })) },
        { scale: 2 },
      )!;
      expect([name, exported.width, exported.height]).toEqual([name, 240, 160]);
      expect([name, difference(exported.pixels, without.pixels, 0)]).toEqual([name, 0]);
      for (let i = 0; i < exported.pixels.length; i += 4) {
        const [red, green, blue] = exported.pixels.slice(i, i + 3);
        if (red! > 200 && green! < 60 && blue! > 200) throw new Error(`A reference shows in the export "${name}"`);
      }
    }
    r.dispose();
  });

  it("draw a box with a cross while the picture loads", () => {
    const r = createRenderer(ck, ck.MakeSurface(10, 10)!);
    expect(r.colourAt(canvasOf([ref("r") as KnownObject]), { x: 30, y: 30 })).not.toBe("#ff00ff");
    r.dispose();
  });
});

describe("exports", () => {
  const renderer = () => createRenderer(ck, ck.MakeSurface(10, 10)!);
  const cropOf = (whole: { width: number; pixels: Uint8Array }, x: number, y: number, w: number, h: number) => {
    const out = new Uint8Array(w * h * 4);
    for (let row = 0; row < h; row++)
      out.set(
        whole.pixels.subarray(((y + row) * whole.width + x) * 4, ((y + row) * whole.width + x + w) * 4),
        row * w * 4,
      );
    return out;
  };

  it("draw a region the same as that part of a larger export", () => {
    const r = renderer();
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      for (const canvas of Object.values(randomState(seed).canvases)) {
        for (const scale of [1, 2]) {
          const around = r.exportPixels(canvas, { scale, box: { x: 200, y: 100, width: 700, height: 500 } })!;
          const part = r.exportPixels(canvas, { scale, box: { x: 300, y: 200, width: 397, height: 251 } })!;
          expect([part.width, part.height]).toEqual([397 * scale, 251 * scale]);
          const expected = cropOf(around, 100 * scale, 100 * scale, 397 * scale, 251 * scale);
          expect([seed, scale, difference(part.pixels, expected, 2)]).toEqual([seed, scale, 0]);
        }
      }
    }
    r.dispose();
    // Twenty four exports of random artwork: comfortable here, close to the usual five seconds on a CI machine.
  }, 30_000);

  // Skia may smooth an edge a little differently when a shape crosses the edge of the surface, so the seams between
  // tiles can differ by a few levels in a few pixels. Only images larger than one tile are drawn in tiles.
  it("draw in tiles with at most slight differences along the seams", () => {
    const r = renderer();
    for (const seed of [1, 5]) {
      for (const canvas of Object.values(randomState(seed).canvases)) {
        const box = { x: 300, y: 200, width: 397, height: 251 };
        const whole = r.exportPixels(canvas, { box })!;
        const tiled = r.exportPixels(canvas, { box, tile: 97 })!;
        expect(difference(tiled.pixels, whole.pixels, 24)).toBeLessThan(0.001);
      }
    }
    r.dispose();
  });

  it("give the same pixels every time", () => {
    const r = renderer();
    const canvas = Object.values(randomState(7).canvases)[0]!;
    const a = r.exportPixels(canvas, { scale: 1.5, tile: 300 })!;
    const b = r.exportPixels(canvas, { scale: 1.5, tile: 300 })!;
    expect(a.pixels).toEqual(b.pixels);
    r.dispose();
  }, 30_000);

  it("keep the colour of soft edges against see-through, without a dark fringe", () => {
    const r = renderer();
    const canvas = canvasOf([rect("a", 10, 10, { opacity: 0.5 })], { background: null });
    const { pixels, width } = r.exportPixels(canvas)!;
    const at = (x: number, y: number) => [...pixels.slice((y * width + x) * 4, (y * width + x) * 4 + 4)];
    const [red, green, blue, alpha] = at(30, 25);
    expect([red, green, blue]).toEqual([255, 0, 0]);
    expect(Math.abs(alpha! - 128)).toBeLessThanOrEqual(1);
    expect(at(5, 5)[3]).toBe(0);
    r.dispose();
  });
});
