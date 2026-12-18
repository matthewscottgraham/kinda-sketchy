import type { Stroke, StrokeNode } from "@kinda-sketchy/document";
import { cubicAt, type Point } from "@kinda-sketchy/geometry";
import { describe, expect, it } from "vitest";
import {
  centreline,
  eraseStroke,
  insertNode,
  pencilStamps,
  PRESETS,
  ringsToOutlines,
  simplifyStroke,
  smoothStroke,
  stampTexture,
  strokeOutline,
} from "./index";

const node = (x: number, y: number, extra: Partial<StrokeNode> = {}): StrokeNode => ({
  x,
  y,
  inX: -20,
  inY: 0,
  outX: 20,
  outY: 0,
  pressure: 1,
  width: 1,
  ...extra,
});

function stroke(extra: Partial<Stroke> = {}, kind: "ink" | "pencil" = "ink"): Stroke {
  return {
    type: "stroke",
    id: "s",
    transform: [1, 0, 0, 1, 0, 0],
    opacity: 1,
    visible: true,
    locked: false,
    color: "#000000",
    brush: { id: kind, kind, size: 10, pressure: 0.5, taper: 0, opacity: 1 },
    seed: 42,
    start: 0,
    blunt: [false, false],
    nodes: [node(0, 0), node(100, 40), node(200, 0), node(300, 40)],
    ...extra,
  };
}

/** Points along a stroke's curve, for checking a shape did not change. */
function curvePoints(nodes: readonly StrokeNode[], steps = 40): Point[] {
  return nodes.slice(1).flatMap((b, i) => {
    const a = nodes[i]!;
    return Array.from({ length: steps + 1 }, (_, k) =>
      cubicAt(a, { x: a.x + a.outX, y: a.y + a.outY }, { x: b.x + b.inX, y: b.y + b.inY }, b, k / steps),
    );
  });
}
const nearest = (p: Point, list: readonly Point[]) => Math.min(...list.map((q) => Math.hypot(q.x - p.x, q.y - p.y)));

describe("widths", () => {
  it("follow pressure by the brush's amount", () => {
    const light = stroke({ nodes: [node(0, 0, { pressure: 0 }), node(100, 0, { pressure: 0 })] });
    expect(centreline(light)[10]!.width).toBeCloseTo(5);
    const firm = stroke({ nodes: [node(0, 0), node(100, 0)] });
    expect(centreline(firm)[10]!.width).toBeCloseTo(10);
  });

  it("narrow at tapered ends, except where the stroke was cut", () => {
    const tapered = stroke({ brush: { ...stroke().brush, taper: 1 } });
    const line = centreline(tapered);
    expect(line[0]!.width).toBeLessThan(2);
    expect(line.at(-1)!.width).toBeLessThan(2);
    const cut = centreline({ ...tapered, blunt: [true, false] });
    expect(cut[0]!.width).toBeCloseTo(10);
    expect(cut.at(-1)!.width).toBeLessThan(2);
  });

  it("change smoothly through a point set wider by hand", () => {
    const s = stroke({ nodes: [node(0, 0), node(100, 0, { width: 3 }), node(200, 0)] });
    const widths = centreline(s).map((q) => q.width);
    expect(Math.max(...widths)).toBeCloseTo(30);
    // No jumps between neighbouring points.
    widths.slice(1).forEach((w, i) => expect(Math.abs(w - widths[i]!)).toBeLessThan(1));
  });
});

describe("outlines", () => {
  it("draw a tap as a round dot", () => {
    const dot = strokeOutline(stroke({ nodes: [node(5, 5)] }));
    expect(dot.length).toBeGreaterThan(8);
  });

  it("come from every preset", () => {
    for (const p of PRESETS) expect(strokeOutline({ ...stroke(), brush: p.settings }).length).toBeGreaterThan(0);
  });
});

describe("pencil marks", () => {
  it("are the same every time", () => {
    expect(pencilStamps(stroke({}, "pencil"))).toEqual(pencilStamps(stroke({}, "pencil")));
  });

  it("stay put when the stroke is cut", () => {
    const whole = stroke({}, "pencil");
    const pieces = eraseStroke(whole, [1, 0, 0, 1, 0, 0], { a: { x: 150, y: -50 }, b: { x: 150, y: 80 }, radius: 10 })!;
    expect(pieces).toHaveLength(2);
    const before = pencilStamps(whole);
    // Marks on the far piece match marks of the whole stroke, apart from those near the cut.
    const after = pencilStamps(pieces[1]!).slice(5, -5);
    for (const m of after) {
      const twin = before.find((b) => Math.abs(b.x - m.x) < 0.05 && Math.abs(b.y - m.y) < 0.05);
      expect(twin?.angle).toBeCloseTo(m.angle);
    }
  });

  it("have a texture of four shapes", () => {
    expect(stampTexture().length).toBe(64 * 4 * 64 * 4);
  });
});

describe("erasing", () => {
  const none = [1, 0, 0, 1, 0, 0] as const;

  it("leaves a stroke it misses alone", () => {
    expect(eraseStroke(stroke(), [...none], { a: { x: 0, y: 500 }, b: { x: 300, y: 500 }, radius: 10 })).toBeNull();
  });

  it("removes a stroke it covers completely", () => {
    expect(eraseStroke(stroke(), [...none], { a: { x: 0, y: 20 }, b: { x: 300, y: 20 }, radius: 200 })).toEqual([]);
  });

  it("cuts a stroke in two without changing the shape of what is left", () => {
    const whole = stroke();
    const pieces = eraseStroke(whole, [...none], { a: { x: 150, y: -50 }, b: { x: 150, y: 80 }, radius: 10 })!;
    expect(pieces).toHaveLength(2);
    expect(pieces[0]!.id).toBe("s");
    expect(pieces[1]!.id).not.toBe("s");
    const original = curvePoints(whole.nodes, 1000);
    for (const piece of pieces)
      for (const p of curvePoints(piece.nodes)) expect(nearest(p, original)).toBeLessThan(0.15);
    expect(pieces[0]!.blunt).toEqual([false, true]);
    expect(pieces[1]!.blunt).toEqual([true, false]);
    expect(pieces[1]!.start).toBeGreaterThan(150);
  });

  it("trims an end, keeping it blunt", () => {
    const pieces = eraseStroke(stroke(), [...none], { a: { x: 300, y: 0 }, b: { x: 300, y: 60 }, radius: 20 })!;
    expect(pieces).toHaveLength(1);
    expect(pieces[0]!.blunt).toEqual([false, true]);
    expect(pieces[0]!.nodes.at(-1)!.x).toBeLessThan(290);
  });

  it("works in the stroke's own space when it has been moved and scaled", () => {
    const moved = stroke({ transform: [2, 0, 0, 2, 100, 100] });
    // The canvas point (400, 140) is the stroke's own (150, 20).
    const back = [0.5, 0, 0, 0.5, -50, -50] as [number, number, number, number, number, number];
    const pieces = eraseStroke(moved, back, { a: { x: 400, y: 0 }, b: { x: 400, y: 300 }, radius: 10 })!;
    expect(pieces).toHaveLength(2);
  });

  it("removes a dot it touches", () => {
    expect(
      eraseStroke(stroke({ nodes: [node(5, 5)] }), [...none], { a: { x: 5, y: 5 }, b: { x: 5, y: 5 }, radius: 2 }),
    ).toEqual([]);
  });
});

describe("changing drawn strokes", () => {
  it("adds a point without changing the shape", () => {
    const whole = stroke();
    const { nodes, index } = insertNode(whole.nodes, 1, 0.3);
    expect(nodes).toHaveLength(5);
    expect(index).toBe(2);
    const original = curvePoints(whole.nodes, 1000);
    for (const p of curvePoints(nodes)) expect(nearest(p, original)).toBeLessThan(0.15);
  });

  it("simplifies to fewer points and smooths without moving the ends", () => {
    const wobbly = stroke({
      nodes: Array.from({ length: 40 }, (_, i) => ({ ...node(i * 10, (i % 2) * 3), inX: 0, outX: 0 })),
    });
    expect(simplifyStroke(wobbly).nodes.length).toBeLessThan(40);
    const smooth = smoothStroke(wobbly);
    expect(smooth.nodes[0]!.x).toBeCloseTo(0, 0);
    expect(smooth.nodes.at(-1)!.x).toBeCloseTo(390, 0);
  });

  it("keeps widths set by hand when fitting again", () => {
    const wide = stroke({
      nodes: Array.from({ length: 20 }, (_, i) => ({ ...node(i * 10, 0), inX: 0, outX: 0, width: i < 10 ? 1 : 2 })),
    });
    const refitted = smoothStroke(wide);
    expect(refitted.nodes[0]!.width).toBeCloseTo(1);
    expect(refitted.nodes.at(-1)!.width).toBeCloseTo(2);
  });
});

describe("rings to outlines", () => {
  const square = (x: number, y: number, size: number, clockwise: boolean): Point[] => {
    const ring = [
      { x, y },
      { x: x + size, y },
      { x: x + size, y: y + size },
      { x, y: y + size },
    ];
    return clockwise ? ring : ring.reverse();
  };

  it("puts a ring inside another in it as a hole, turning the other way", () => {
    const outlines = ringsToOutlines([square(0, 0, 100, false), square(30, 30, 40, false)]);
    expect(outlines).toHaveLength(1);
    expect(outlines[0]!.holes).toHaveLength(1);
    const area = (ring: readonly Point[]) =>
      ring.reduce((sum, p, i) => sum + p.x * ring[(i + 1) % ring.length]!.y - ring[(i + 1) % ring.length]!.x * p.y, 0);
    expect(Math.sign(area(outlines[0]!.nodes))).toBe(-Math.sign(area(outlines[0]!.holes[0]!)));
  });

  it("keeps separate rings as separate outlines", () => {
    expect(ringsToOutlines([square(0, 0, 10, true), square(50, 0, 10, true)])).toHaveLength(2);
  });
});
