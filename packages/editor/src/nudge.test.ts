import { addObject, type Stroke } from "@kinda-sketchy/document";
import { translation } from "@kinda-sketchy/geometry";
import { describe, expect, it } from "vitest";
import { falloff } from "./nudge";
import { createTool } from "./tools";
import { at, setup } from "./testing";

const stroke = (extra: Partial<Stroke> = {}): Stroke => ({
  type: "stroke",
  id: "s1",
  transform: translation(50, 50),
  opacity: 1,
  visible: true,
  locked: false,
  color: "#000000",
  brush: { id: "ink", kind: "ink", size: 8, pressure: 0.5, taper: 0.5, opacity: 1 },
  seed: 1,
  start: 0,
  blunt: [false, false],
  nodes: [
    { x: 0, y: 0, inX: 0, inY: 0, outX: 4, outY: 0, pressure: 1, width: 1 },
    { x: 40, y: 0, inX: -4, inY: 0, outX: 0, outY: 0, pressure: 1, width: 1 },
  ],
  ...extra,
});

/** A nudge brush, a stroke to push, and a drag across the stroke's first point. The view is at twice size. */
function drag(extra: Partial<Stroke> = {}) {
  const ready = setup();
  ready.ctx.edit(addObject(ready.ctx.canvas().layers[0]!.id, stroke(extra)));
  const tool = createTool("nudge");
  tool.down(ready.ctx, at(100, 100));
  tool.move(ready.ctx, at(100, 120));
  tool.up(ready.ctx, at(100, 120));
  const object = ready.objects()[0]!;
  return { ...ready, nodes: object.type === "stroke" ? object.nodes : [] };
}

describe("how far a point follows the nudge brush", () => {
  it("follows it fully in the middle and not at all at the edge", () => {
    expect(falloff(0, 10)).toBe(1);
    expect(falloff(10, 10)).toBe(0);
    expect(falloff(14, 10)).toBe(0);
  });

  it("fades away between the two", () => {
    expect(falloff(5, 10)).toBeCloseTo(0.5625, 6);
    expect(falloff(5, 10)).toBeLessThan(falloff(2, 10));
  });

  it("moves nothing when the ring has no size", () => {
    expect(falloff(0, 0)).toBe(0);
  });
});

describe("dragging the nudge brush", () => {
  it("pushes points under it and leaves the far end where it was", () => {
    const { nodes } = drag();
    // Ten canvas pixels down, as the view is at twice size.
    expect(nodes[0]).toMatchObject({ x: 0, y: 10 });
    expect(nodes.at(-1)).toMatchObject({ x: 40, y: 0 });
  });

  it("adds points under the ring, as a line fitted to two has nothing to bend", () => {
    const { nodes } = drag();
    expect(nodes.length).toBeGreaterThan(2);
    // The added points fade out across the ring, so the line bends rather than kinking.
    const pushed = nodes.map((n) => n.y);
    expect(pushed.every((y, i) => i === 0 || y <= pushed[i - 1]!)).toBe(true);
    expect(pushed.filter((y) => y > 0 && y < 10).length).toBeGreaterThan(0);
  });

  it("carries a point's handles with it, so the curve eases out", () => {
    const { nodes } = drag();
    // The handle is nearer the edge of the ring than its point, so it follows less far.
    expect(nodes[0]!.outY).toBeLessThan(0);
    expect(nodes.at(-1)!.inY).toBe(0);
  });

  it("carries a line along with it over a long drag", () => {
    const ready = setup();
    ready.ctx.edit(addObject(ready.ctx.canvas().layers[0]!.id, stroke()));
    const tool = createTool("nudge");
    tool.down(ready.ctx, at(100, 100));
    // Many small moves, as a real drag arrives in.
    for (let i = 1; i <= 40; i++) tool.move(ready.ctx, at(100, 100 + i * 3));
    tool.up(ready.ctx, at(100, 220));
    const object = ready.objects()[0]!;
    const first = object.type === "stroke" ? object.nodes[0]! : null;
    // The drag is 60 canvas pixels and the brush is 20 across, so only carrying the line takes it this far.
    expect(first!.y).toBeCloseTo(60, 6);
  });

  it("is one undo step, however many moves it took", () => {
    const { doc, id, objects } = drag();
    expect(doc.undoLabel(id)).toBe("Nudge Lines");
    doc.undo(id);
    const back = objects()[0]!;
    expect(back.type === "stroke" && back.nodes[0]).toMatchObject({ x: 0, y: 0 });
  });

  it("leaves locked and hidden strokes alone", () => {
    expect(drag({ locked: true }).nodes[0]).toMatchObject({ x: 0, y: 0 });
    expect(drag({ visible: false }).nodes[0]).toMatchObject({ x: 0, y: 0 });
  });

  it("shows a ring the size of the brush while the pointer moves over the canvas", () => {
    const { ctx } = setup();
    const tool = createTool("nudge");
    tool.hover?.(ctx, at(100, 100));
    expect(tool.overlay().ring).toEqual({ at: { x: 50, y: 50 }, radius: 10 });
    tool.leave?.();
    expect(tool.overlay().ring).toBe(null);
  });
});
