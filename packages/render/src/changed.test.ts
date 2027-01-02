// Drawing only what changed has to give the same picture as drawing everything.
import {
  createCanvas,
  createLayer,
  deleteObjects,
  moveObjects,
  reorderObject,
  type Canvas,
  type Edit,
  type KnownObject,
  type PathShape,
  type SceneObject,
  type Stroke,
} from "@kinda-sketchy/document";
import { pathShape, random, shape, stroke } from "@kinda-sketchy/document/testing";
import { IDENTITY, type Matrix } from "@kinda-sketchy/geometry";
import type { CanvasKit, Surface } from "canvaskit-wasm";
import { beforeAll, describe, expect, it } from "vitest";
import { changedArea, paintedBounds } from "./changed";
import { createRenderer, type Frame } from "./renderer";
import { difference, loadCanvasKit, pixelsOf } from "./testing";

let ck: CanvasKit;
beforeAll(async () => void (ck = await loadCanvasKit()));

const LOOK = { pasteboard: "#202020", edge: "#000000", checker: { size: 8, light: "#ffffff", dark: "#cccccc" } };
const VIEW: Matrix = [0.73, 0, 0, 0.73, 6.4, 3.2];

function object(seed: number): KnownObject {
  const r = random(seed);
  const id = `o${seed}`;
  const kinds = [() => shape(seed, id), () => pathShape(seed, id), () => ({ ...stroke(seed, 4), id })];
  const made = kinds[seed % 3]!() as KnownObject;
  const place: Matrix = [0.5, 0.1, -0.1, 0.5, r() * 200, r() * 140];
  // Strokes are placed by their points, so bring them back to the canvas.
  if (made.type !== "stroke") return { ...made, visible: true, transform: place };
  const [x, y] = [made.nodes[0]!.x, made.nodes[0]!.y];
  return { ...made, transform: [1, 0, 0, 1, r() * 200 - x, r() * 140 - y] };
}

const sceneOf = (background: string | null): Canvas => ({
  ...createCanvas(220, 160),
  background,
  layers: [0, 1, 2].map((l) => ({
    ...createLayer(`Layer ${l}`),
    ...(l === 1 ? { opacity: 0.6, blend: "multiply" as const } : {}),
    objects: Array.from({ length: 9 }, (_, i): SceneObject => {
      const o = object(l * 100 + i + 1);
      if (i < 8) return o;
      const group = {
        id: `g${l}`,
        transform: [0.8, 0, 0, 0.8, 9, 5] as Matrix,
        opacity: 0.7,
        visible: true,
        locked: false,
      };
      return { type: "group", ...group, children: [o, object(l * 100 + 50)] };
    }),
  })),
});

/** A made-up edit, of every kind that changes what is drawn. */
function edited(c: Canvas, seed: number): Canvas {
  const r = random(seed * 977);
  const layer = Math.floor(r() * 3);
  const list = c.layers[layer]!.objects;
  const at = Math.floor(r() * list.length);
  const o = list[at] as KnownObject | undefined;
  const put = (objects: readonly SceneObject[]): Canvas => ({
    ...c,
    layers: c.layers.map((l, i) => (i === layer ? { ...l, objects } : l)),
  });
  const swap = (next: Partial<KnownObject>) =>
    put(list.map((x, i) => (i === at ? ({ ...x, ...next } as SceneObject) : x)));
  if (!o) return put([object(seed + 1000)]);
  switch (seed % 6) {
    case 0:
      return put([...list, object(seed + 1000)]);
    case 1:
      return put(list.filter((_, i) => i !== at));
    case 2:
      return swap({ visible: !o.visible });
    case 3:
      return put([...list.filter((_, i) => i !== at), o]);
    case 4:
      return swap({ opacity: 0.4 });
    default:
      return swap({ transform: [o.transform[0], o.transform[1], o.transform[2], o.transform[3], r() * 90, r() * 60] });
  }
}

const pixels = (surface: Surface) => {
  const image = surface.makeImageSnapshot();
  const px = pixelsOf(ck, image);
  image.delete();
  return px;
};

describe.each([
  ["on a colour", "#ffffff"],
  ["on a see-through canvas", null],
])("drawing what changed %s", (_, background) => {
  it("matches drawing everything, edit after edit", () => {
    const [a, b] = [ck.MakeSurface(180, 130)!, ck.MakeSurface(180, 130)!];
    const kept = createRenderer(ck, a);
    let canvas = sceneOf(background);
    const frame = (c: Canvas): Frame => ({ canvas: c, view: VIEW, look: LOOK, marks: [] });
    expect(kept.draw(frame(canvas))).toBeGreaterThan(0);
    for (let seed = 1; seed <= 48; seed++) {
      canvas = edited(canvas, seed);
      expect(kept.draw(frame(canvas)), "only a part was drawn").toBe(0);
      const fresh = createRenderer(ck, b);
      fresh.draw(frame(canvas));
      // Soft edges come out up to 35 levels apart when drawn inside a smaller area. Nothing may differ by more.
      expect(difference(pixels(a), pixels(b), 40), `after edit ${seed}`).toBe(0);
      fresh.dispose();
    }
    kept.dispose();
    [a, b].forEach((s) => s.delete());
  });
});

describe("the changed area", () => {
  const run = (c: Canvas, edit: Edit<Canvas>): Canvas => {
    const copy = structuredClone(c);
    edit.change(copy as never);
    return copy;
  };
  const scene = sceneOf("#ffffff");

  it("is nothing for a change that does not show", () => {
    const now = { ...scene, layers: scene.layers.map((l) => ({ ...l, name: "New" })), guides: [] };
    expect(changedArea(scene, now)!.width).toBe(-Infinity);
  });

  it("covers where a shadow falls, not just the shape it comes from", () => {
    /** The scene with a shadow on its first object, or without one. Each is its own copy, since reach is cached. */
    const copy = (shadow: boolean) => {
      const made = structuredClone(scene) as unknown as {
        layers: { objects: ({ effects?: unknown; id: string } & Record<string, unknown>)[] }[];
      };
      if (shadow)
        made.layers[0]!.objects[0]!.effects = [
          { kind: "shadow", id: "e1", on: true, x: 30, y: 0, radius: 0, spread: 0, colour: "#000000" },
        ];
      return made as unknown as Canvas;
    };
    const area = (shadow: boolean) => {
      const before = copy(shadow);
      return changedArea(before, run(before, nudge(before.layers[0]!.objects[0]!.id)))!;
    };
    const plain = area(false);
    const withShadow = area(true);
    // The shadow reaches 30 pixels from the shape, in the shape's own space, so the area grows all round it.
    expect(withShadow.height).toBeGreaterThan(plain.height + 10);
    expect(withShadow.y).toBeLessThan(plain.y);
  });

  /** Moves an object a little, which is the smallest change that has an area. */
  const nudge = (id: string) => moveObjects([{ id, parent: IDENTITY }], 1, 1);

  it("is everything when layers or clipping are involved", () => {
    expect(changedArea(scene, { ...scene, width: 10 })).toBeNull();
    expect(changedArea(scene, { ...scene, layers: scene.layers.map((l) => ({ ...l, opacity: 0.1 })) })).toBeNull();
    const clipped = structuredClone(scene) as unknown as { layers: { objects: { clip?: boolean; id: string }[] }[] };
    clipped.layers[0]!.objects[2]!.clip = true;
    const before = clipped as unknown as Canvas;
    expect(changedArea(before, run(before, deleteObjects([before.layers[0]!.objects[0]!.id])))).toBeNull();
    expect(changedArea(before, run(before, reorderObject(before.layers[0]!.objects[0]!.id, "front")))).toBeNull();
  });
});

it("keeps what was built for objects that go off screen", () => {
  const surface = ck.MakeSurface(180, 130)!;
  const renderer = createRenderer(ck, surface);
  const canvas = sceneOf("#ffffff");
  const frame: Frame = { canvas, view: VIEW, look: LOOK, marks: [] };
  renderer.draw(frame);
  const held = renderer.held;
  renderer.draw({ ...frame, view: [40, 0, 0, 40, 0, 0] });
  expect(renderer.held).toBe(held);
  renderer.dispose();
  surface.delete();
});

describe("painted bounds", () => {
  // Drawn alone on nothing, at one pixel to a pixel, with room around it.
  function strays(o: KnownObject): number {
    const surface = ck.MakeSurface(400, 400)!;
    const renderer = createRenderer(ck, surface);
    const clear = { size: 400, light: "#ffffff", dark: "#ffffff" };
    const canvas = { ...createCanvas(400, 400), layers: [{ ...createLayer("Layer"), objects: [o] }] };
    renderer.draw({ canvas, view: [1, 0, 0, 1, 0, 0], look: { ...LOOK, edge: "#ffffff", checker: clear }, marks: [] });
    const px = pixels(surface);
    renderer.dispose();
    surface.delete();
    const b = paintedBounds(o);
    let [inside, outside] = [0, 0];
    for (let i = 0; i < px.length; i += 4) {
      if (px[i]! + px[i + 1]! + px[i + 2]! > 757) continue;
      const [x, y] = [(i / 4) % 400, Math.floor(i / 1600)];
      if (x < b.x - 2 || y < b.y - 2 || x > b.x + b.width + 1 || y > b.y + b.height + 1) outside++;
      else inside++;
    }
    expect(inside, "it drew something").toBeGreaterThan(0);
    return outside;
  }
  const common = { opacity: 1, visible: true, locked: false } as const;

  it("hold every mark of a wide pencil, turned and stretched", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = stroke(seed * 3 + 1, 2);
      // A straight line has the tightest bounds.
      const flat = { y: 0, inX: 0, inY: 0, outX: 0, outY: 0, pressure: 1, width: 1 };
      const nodes = [-90, 90].map((x) => ({ ...flat, x }));
      const brush = { ...s.brush, kind: "pencil" as const, size: 50, pressure: 0, taper: 0, opacity: 1 };
      const transform: Matrix = seed % 2 ? [1, 0, 0, 1, 200, 200] : [0, 1.5, -1.5, 0, 200, 200];
      const o: Stroke = { ...s, ...common, color: "#000000", brush, nodes, transform };
      expect(strays(o), `pencil ${seed}`).toBe(0);
    }
  });

  it("hold the sharp corners of a thick outline", () => {
    const node = (x: number, y: number) => ({ x, y, inX: 0, inY: 0, outX: 0, outY: 0 });
    for (const reach of [30, 60, 100, 160]) {
      const spike: PathShape = {
        ...(pathShape(1, "spike") as PathShape),
        ...common,
        transform: [1, 0, 0, 1, 200, 200],
        nodes: [node(-20, 0), node(0, -reach), node(20, 0)] as unknown as PathShape["nodes"],
        holes: [],
        closed: true,
        fill: null,
        stroke: "#000000",
        strokeWidth: 20,
      };
      expect(strays(spike), `spike ${reach}`).toBe(0);
    }
  });
});
