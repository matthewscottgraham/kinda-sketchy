import { createCanvas, type Canvas, type Guide } from "@kinda-sketchy/document";
import { describe, expect, it } from "vitest";
import { snapPoint, snapTargets } from "./snap";

const canvasOf = (guides: Guide[]): Canvas => ({ ...createCanvas(400, 400), guides });
const targets = (guides: Guide[]) => snapTargets(canvasOf(guides), new Set(), { grid: null, guides: true });

describe("snapping to a guide that leans", () => {
  // Through (0, 0) leaning down to the right, so every point with x equal to y sits on it.
  const slant: Guide = { id: "u1", axis: "x", at: 0, angle: -45 };

  it("pulls a point onto the line, whatever the line's crossing is", () => {
    const { point, lines } = snapPoint({ x: 100, y: 104 }, targets([slant]), 6);
    expect(point.x).toBeCloseTo(102, 6);
    expect(point.y).toBeCloseTo(102, 6);
    expect(lines).toHaveLength(1);
  });

  it("leaves a point that is too far away alone", () => {
    const { point, lines } = snapPoint({ x: 100, y: 140 }, targets([slant]), 6);
    expect(point).toEqual({ x: 100, y: 140 });
    expect(lines).toEqual([]);
  });

  it("takes a straight guide over one that leans when both are near", () => {
    // Near the straight guide at 101 and near the slant, and far from where the two cross, which is at (101, 101).
    const straight: Guide = { id: "u2", axis: "x", at: 101 };
    const { point } = snapPoint({ x: 298, y: 300 }, targets([slant, straight]), 6);
    // On the slant, which runs where x equals y, so the two move towards each other.
    expect(point.x).toBeCloseTo(299, 6);
    expect(point.y).toBeCloseTo(299, 6);
    const near = snapPoint({ x: 103, y: 340 }, targets([slant, straight]), 6);
    expect(near.point.x).toBe(101);
    expect(near.point.y).toBe(340);
  });

  it("snaps to where two guides cross, which beats either line", () => {
    const other: Guide = { id: "u2", axis: "y", at: 200 };
    const { point, lines } = snapPoint({ x: 203, y: 202 }, targets([slant, other]), 6);
    // The slant meets the guide across at (200, 200), and a point beats a line.
    expect(point.x).toBeCloseTo(200, 6);
    expect(point.y).toBeCloseTo(200, 6);
    expect(lines).toEqual([]);
  });

  it("leaves the canvas with no leaning guides exactly as it was", () => {
    const plain = targets([{ id: "u1", axis: "x", at: 50 }]);
    expect(plain.lines).toEqual([]);
    expect(plain.points).toEqual([]);
    expect(snapPoint({ x: 52, y: 10 }, plain, 6).point).toEqual({ x: 50, y: 10 });
  });

  it("keeps a crossing only when it falls on the canvas", () => {
    // This slant crosses the edges far outside a 400 by 400 canvas.
    const far: Guide = { id: "u3", axis: "x", at: -5000, angle: -1 };
    expect(targets([far]).points).toEqual([]);
  });
});
