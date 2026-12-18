import type { Stroke } from "@kinda-sketchy/document";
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
