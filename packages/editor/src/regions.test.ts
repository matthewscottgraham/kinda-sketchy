import { addRegion, changeRegion, createRegion } from "@kinda-sketchy/document";
import { describe, expect, it } from "vitest";
import { shownRegions } from "./overlay";
import { at, setup } from "./testing";
import { createTool } from "./tools";
import { regionAt } from "./regions";

/** Drags with a tool between screen points. The test view is zoomed to 2, so screen pixels are half canvas pixels. */
function drag(tool: ReturnType<typeof createTool>, ctx: ReturnType<typeof setup>["ctx"], from: number[], to: number[]) {
  tool.down(ctx, at(from[0]!, from[1]!));
  tool.move(ctx, at((from[0]! + to[0]!) / 2, (from[1]! + to[1]!) / 2));
  tool.move(ctx, at(to[0]!, to[1]!));
  tool.up(ctx, at(to[0]!, to[1]!));
}

describe("the region tool", () => {
  it("makes a region in whole pixels and picks it", () => {
    const { ctx } = setup();
    drag(createTool("region"), ctx, [21, 41], [221, 141]);
    const [r] = ctx.canvas().regions;
    expect(r).toMatchObject({ name: "Region 1", x: 11, y: 21, width: 100, height: 50, trim: false, include: true });
    expect(ctx.region()).toBe(r!.id);
  });

  it("moves, resizes and sets the pivot of the picked region, each in one undo step", () => {
    const { ctx, doc, id } = setup();
    const region = createRegion("Hero", { x: 10, y: 10, width: 50, height: 40 });
    doc.editCanvas(id, addRegion(region));
    const tool = createTool("region");
    drag(tool, ctx, [60, 60], [80, 100]);
    expect(ctx.canvas().regions[0]).toMatchObject({ x: 20, y: 30, width: 50, height: 40 });
    expect(ctx.region()).toBe(region.id);
    // The bottom right handle is at canvas (70, 70), screen (140, 140).
    drag(tool, ctx, [140, 140], [161, 181]);
    expect(ctx.canvas().regions[0]).toMatchObject({ x: 20, y: 30, width: 61, height: 61 });
    doc.undo(id);
    expect(ctx.canvas().regions[0]).toMatchObject({ x: 20, y: 30, width: 50, height: 40 });
    doc.editCanvas(id, {
      label: "Pivot",
      change: (c) => void (c.regions[0]!.pivot = { x: 25, y: 40 }),
    });
    // The pivot is at canvas (45, 70), screen (90, 140), on the bottom edge. Just inside the box takes it.
    drag(tool, ctx, [90, 138], [100, 150]);
    expect(ctx.canvas().regions[0]!.pivot).toEqual({ x: 30, y: 46 });
  });

  it("takes the pivot just inside the box and the edge handle just outside, where they meet", () => {
    const { ctx, doc, id } = setup();
    const region = { ...createRegion("Hero", { x: 10, y: 10, width: 50, height: 40 }), pivot: { x: 25, y: 40 } };
    doc.editCanvas(id, addRegion(region));
    ctx.selectRegion(region.id);
    const tool = createTool("region");
    // Both sit at canvas (35, 50), screen (70, 100).
    drag(tool, ctx, [70, 96], [80, 90]);
    expect(ctx.canvas().regions[0]).toMatchObject({ height: 40, pivot: { x: 30, y: 37 } });
    doc.editCanvas(id, { label: "Back", change: (c) => void (c.regions[0]!.pivot = { x: 25, y: 40 }) });
    drag(tool, ctx, [70, 104], [70, 124]);
    expect(ctx.canvas().regions[0]).toMatchObject({ height: 50, pivot: { x: 25, y: 40 } });
    // Moving the top edge up keeps the pivot in the same place on the canvas.
    drag(tool, ctx, [70, 16], [70, 6]);
    expect(ctx.canvas().regions[0]).toMatchObject({ y: 5, height: 55, pivot: { x: 25, y: 45 } });
  });

  it("never makes a region narrower than a pixel, and a click on nothing unpicks", () => {
    const { ctx, doc, id } = setup();
    const region = createRegion("Hero", { x: 10, y: 10, width: 50, height: 40 });
    doc.editCanvas(id, addRegion(region));
    ctx.selectRegion(region.id);
    const tool = createTool("region");
    // Drag the left edge (canvas 10, 30, so screen 20, 60) far past the right one.
    drag(tool, ctx, [20, 60], [400, 60]);
    expect(ctx.canvas().regions[0]).toMatchObject({ x: 59, width: 1 });
    drag(tool, ctx, [600, 500], [600, 500]);
    expect(ctx.region()).toBeNull();
    expect(ctx.canvas().regions).toHaveLength(1);
  });

  it("puts a region back when the drag is cancelled", () => {
    const { ctx, doc, id } = setup();
    doc.editCanvas(id, addRegion(createRegion("Hero", { x: 10, y: 10, width: 50, height: 40 })));
    const tool = createTool("region");
    tool.down(ctx, at(60, 60));
    tool.move(ctx, at(120, 160));
    expect(ctx.canvas().regions[0]!.x).toBe(40);
    tool.cancel(ctx);
    expect(ctx.canvas().regions[0]).toMatchObject({ x: 10, y: 10 });
  });

  it("leaves a region switched out of the export off the canvas, unless it is the picked one", () => {
    const { ctx, doc, id } = setup();
    const shown = createRegion("Shown", { x: 0, y: 0, width: 40, height: 40 });
    const hidden = createRegion("Hidden", { x: 50, y: 0, width: 40, height: 40 });
    doc.editCanvas(id, addRegion(shown));
    doc.editCanvas(id, addRegion(hidden));
    doc.editCanvas(
      id,
      changeRegion("Leave Out", hidden.id, (r) => void (r.include = false)),
    );
    expect(shownRegions(ctx.canvas(), null).map((r) => r.name)).toEqual(["Shown"]);
    expect(shownRegions(ctx.canvas(), hidden.id).map((r) => r.name)).toEqual(["Shown", "Hidden"]);
  });

  it("picks the smallest region under the pointer unless the picked one is there", () => {
    const { ctx, doc, id } = setup();
    const big = createRegion("Sheet", { x: 0, y: 0, width: 300, height: 300 });
    const small = createRegion("Frame", { x: 10, y: 10, width: 20, height: 20 });
    doc.editCanvas(id, addRegion(big));
    doc.editCanvas(id, addRegion(small));
    expect(regionAt(ctx.canvas(), { x: 15, y: 15 }, null)?.id).toBe(small.id);
    expect(regionAt(ctx.canvas(), { x: 15, y: 15 }, big.id)?.id).toBe(big.id);
    expect(regionAt(ctx.canvas(), { x: 150, y: 15 }, null)?.id).toBe(big.id);
  });
});
