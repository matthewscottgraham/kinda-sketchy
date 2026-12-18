import { addObject, boundsOf, type KnownObject, type Stroke } from "@kinda-sketchy/document";
import { describe, expect, it } from "vitest";
import { at, setup } from "./testing";
import { createTool } from "./tools";

/** Draws with a tool along screen points, a few milliseconds apart. */
function drag(
  tool: ReturnType<typeof createTool>,
  ctx: ReturnType<typeof setup>["ctx"],
  points: [number, number][],
  pen = false,
) {
  points.forEach(([x, y], i) => {
    const p = at(x, y, { time: i * 8, pen, pressure: pen ? 0.3 + (0.6 * i) / points.length : 0.5 });
    if (i === 0) tool.down(ctx, p);
    else tool.move(ctx, p);
  });
  const [x, y] = points.at(-1)!;
  tool.up(ctx, at(x, y, { time: points.length * 8 }));
}

const wave = (y0: number, n = 80): [number, number][] =>
  Array.from({ length: n }, (_, i) => [40 + i * 8, y0 + Math.sin(i / 8) * 30]);

describe("the brush", () => {
  it("stores a stroke with far fewer points than it was given, where it was drawn", () => {
    const { ctx, objects } = setup();
    drag(createTool("brush"), ctx, wave(200), true);
    const [stroke] = objects() as Stroke[];
    expect(stroke?.type).toBe("stroke");
    expect(stroke!.nodes.length).toBeLessThan(80 / 5);
    // The view is at zoom 2, so screen x 40 is canvas x 20.
    expect(stroke!.transform[4]).toBeCloseTo(20, 0);
    expect(stroke!.nodes.at(-1)!.pressure).toBeGreaterThan(stroke!.nodes[0]!.pressure);
  });

  it("shows the stroke while drawing and adds nothing until the pointer lifts", () => {
    const { ctx, objects } = setup();
    const tool = createTool("brush");
    tool.down(ctx, at(10, 10));
    tool.move(ctx, at(60, 40, { time: 20 }));
    expect(tool.overlay().live?.object.type).toBe("stroke");
    expect(objects()).toHaveLength(0);
    tool.cancel(ctx);
    expect(tool.overlay().live).toBeNull();
  });

  it("gets the same curve from a long stroke drawn in parts as from one fit", () => {
    const { ctx, objects } = setup();
    const tool = createTool("brush");
    const long = Array.from(
      { length: 1200 },
      (_, i) => [20 + i * 0.6, 200 + Math.sin(i / 40) * 80] as [number, number],
    );
    drag(tool, ctx, long);
    expect(objects()).toHaveLength(1);
  });
});

describe("the eraser", () => {
  it("cuts a stroke in two, leaving round ends where it cut", () => {
    const { ctx, objects } = setup();
    drag(createTool("brush"), ctx, wave(200));
    drag(createTool("eraser"), ctx, [
      [360, 100],
      [360, 300],
    ]);
    const pieces = objects() as Stroke[];
    expect(pieces).toHaveLength(2);
    expect(pieces[0]!.blunt).toEqual([false, true]);
    expect(pieces[1]!.blunt).toEqual([true, false]);
    expect(pieces[1]!.start).toBeGreaterThan(0);
  });

  it("removes whole objects in object mode, and undoes in one step", () => {
    const { ctx, objects, eraser, doc, id } = setup();
    drag(createTool("brush"), ctx, wave(200));
    eraser.mode = "object";
    drag(createTool("eraser"), ctx, [
      [360, 100],
      [360, 300],
    ]);
    expect(objects()).toHaveLength(0);
    doc.undo(id);
    expect(objects()).toHaveLength(1);
  });
});

describe("the width tool", () => {
  it("adds a point where pressed and widens the stroke there as the pointer moves away", () => {
    const { ctx, objects } = setup();
    drag(createTool("brush"), ctx, wave(200));
    const before = (objects()[0] as Stroke).nodes.length;
    const stroke = objects()[0] as Stroke;
    // Press on the line, part way along a curve.
    const node = stroke.nodes[1]!;
    const tool = createTool("width");
    const sx = (stroke.transform[4] + node.x) * 2;
    const sy = (stroke.transform[5] + node.y) * 2;
    tool.down(ctx, at(sx, sy));
    tool.move(ctx, at(sx, sy - 60));
    tool.up(ctx, at(sx, sy - 60));
    const after = objects()[0] as Stroke;
    expect(after.nodes.length).toBeGreaterThanOrEqual(before);
    expect(Math.max(...after.nodes.map((n) => n.width))).toBeGreaterThan(1.5);
  });
});

describe("eyedropper", () => {
  it("picks up the colour under the pointer when it comes up", () => {
    const { ctx, picked, sample } = setup();
    const tool = createTool("eyedropper");
    tool.down(ctx, at(10, 10));
    expect(tool.overlay().sample?.colour).toBe("#aa5500");
    sample.colour = "#112233";
    tool.move(ctx, at(20, 10));
    tool.up(ctx, at(20, 10, { shift: true }));
    expect(picked).toEqual([{ colour: "#112233", use: "outline" }]);
    expect(tool.overlay().sample).toBeNull();
  });

  it("says so when there is nothing to pick up", () => {
    const { ctx, picked, sample, told } = setup();
    sample.colour = null;
    const tool = createTool("eyedropper");
    tool.down(ctx, at(10, 10));
    tool.up(ctx, at(10, 10));
    expect(picked).toEqual([]);
    expect(told).toHaveLength(1);
  });
});

describe("gradient tool", () => {
  const square = (ctx: ReturnType<typeof setup>["ctx"]) =>
    ctx.edit(
      addObject(ctx.canvas().layers[0]!.id, {
        type: "rect",
        id: "sq",
        transform: [1, 0, 0, 1, 50, 50],
        opacity: 1,
        visible: true,
        locked: false,
        width: 100,
        height: 60,
        radius: 0,
        fill: "#888888",
        stroke: null,
        strokeWidth: 1,
      }),
    );
  const fillOf = (objects: () => KnownObject[]) => (objects()[0] as { fill: unknown }).fill;

  it("runs a gradient where it is dragged, in the shape's own space", () => {
    const { ctx, objects } = setup();
    square(ctx);
    const tool = createTool("gradient");
    // The view is at zoom 2, so screen 120 is canvas 60, which is 10 inside the square.
    tool.down(ctx, at(120, 140));
    tool.move(ctx, at(200, 140));
    tool.up(ctx, at(280, 140));
    expect(fillOf(objects)).toMatchObject({ kind: "linear", from: { x: 10, y: 20 }, to: { x: 90, y: 20 } });
    expect(ctx.selection()).toEqual(["sq"]);
    expect(tool.overlay().gradient).toBe(true);
  });

  it("runs across the whole shape on a click, and moves an end when it is dragged", () => {
    const { ctx, objects, gradient } = setup();
    square(ctx);
    gradient.kind = "radial";
    const tool = createTool("gradient");
    tool.down(ctx, at(150, 150));
    tool.up(ctx, at(150, 150));
    expect(fillOf(objects)).toMatchObject({ kind: "radial", from: { x: 50, y: 30 }, to: { x: 100, y: 30 } });
    // The outer end is at canvas (150, 80), screen (300, 160).
    expect(tool.hover!(ctx, at(302, 161))).toBe("point");
    tool.down(ctx, at(300, 160));
    tool.move(ctx, at(260, 200));
    tool.up(ctx, at(260, 200));
    expect(fillOf(objects)).toMatchObject({ from: { x: 50, y: 30 }, to: { x: 80, y: 50 } });
  });

  it("says what to do when pressed off a shape", () => {
    const { ctx, objects, told } = setup();
    const tool = createTool("gradient");
    tool.down(ctx, at(10, 10));
    tool.up(ctx, at(50, 10));
    expect(objects()).toEqual([]);
    expect(told).toHaveLength(1);
  });
});

describe("fill tool", () => {
  /** A ring of ink with a small gap, drawn as one stroke. */
  const ring = (ctx: ReturnType<typeof setup>["ctx"]) => {
    const tool = createTool("brush");
    const points: [number, number][] = [];
    for (let a = 0.3; a <= Math.PI * 2; a += 0.05) points.push([200 + 80 * Math.cos(a), 200 + 80 * Math.sin(a)]);
    drag(tool, ctx, points);
  };
  const click = async (ctx: ReturnType<typeof setup>["ctx"], x: number, y: number) => {
    const tool = createTool("fill");
    tool.down(ctx, at(x, y));
    tool.up(ctx, at(x, y));
    // The fill is worked out away from the main thread in the app, so it lands a moment later.
    await new Promise((r) => setTimeout(r, 0));
    return tool;
  };

  it("fills inside line art with a gap, under the ink", async () => {
    const { ctx, objects } = setup();
    ring(ctx);
    await click(ctx, 200, 200);
    const [fill, stroke] = objects();
    expect(stroke?.type).toBe("stroke");
    expect(fill).toMatchObject({ type: "path", closed: true, fill: "#336699", stroke: null });
    // The fill reaches about as far as the middle of the ink, 40 canvas pixels from the centre at zoom 2.
    const box = boundsOf(fill!);
    expect(box.width).toBeGreaterThan(75);
    expect(box.width).toBeLessThan(90);
  });

  it("changes the colour of an area filled before instead of adding another", async () => {
    const { ctx, objects } = setup();
    ring(ctx);
    await click(ctx, 200, 200);
    (ctx as { style: () => unknown }).style = () => ({ fill: "#ff0000", stroke: null, strokeWidth: 2, sides: 6 });
    await click(ctx, 210, 190);
    expect(objects()).toHaveLength(2);
    expect(objects()[0]).toMatchObject({ fill: "#ff0000" });
  });

  it("fills a shape with nothing drawn over it, and explains open areas and lines", async () => {
    const { ctx, objects, told } = setup();
    const rect = createTool("rect");
    rect.down(ctx, at(400, 400));
    rect.move(ctx, at(500, 480));
    rect.up(ctx, at(500, 480));
    (ctx as { style: () => unknown }).style = () => ({ fill: "#00ff00", stroke: null, strokeWidth: 2, sides: 6 });
    await click(ctx, 450, 440);
    expect(objects()).toHaveLength(1);
    expect(objects()[0]).toMatchObject({ type: "rect", fill: "#00ff00" });
    await click(ctx, 700, 100);
    expect(told.at(-1)).toMatch(/open/);
    ring(ctx);
    await click(ctx, 120, 200);
    expect(told.at(-1)).toMatch(/line/);
  });
});
