import { describe, expect, it } from "vitest";
import { guideAlong, guideCrossing, guideLine } from "./create";
import { guideAngle } from "./types";

describe("a guide as a line", () => {
  it("runs straight down or straight across without an angle", () => {
    expect(guideLine({ id: "u", axis: "x", at: 40 })).toEqual({ at: { x: 40, y: 0 }, dx: -0, dy: 1 });
    expect(guideLine({ id: "u", axis: "y", at: 40 })).toEqual({ at: { x: 0, y: 40 }, dx: 1, dy: 0 });
  });

  it("turns clockwise on screen, as Rotate does", () => {
    const down = guideLine({ id: "u", axis: "x", at: 0, angle: -45 });
    expect(down.dx).toBeCloseTo(Math.SQRT1_2, 9);
    expect(down.dy).toBeCloseTo(Math.SQRT1_2, 9);
    const across = guideLine({ id: "u", axis: "y", at: 0, angle: 45 });
    expect(across.dx).toBeCloseTo(Math.SQRT1_2, 9);
    expect(across.dy).toBeCloseTo(Math.SQRT1_2, 9);
  });

  it("is kept inside a quarter turn, where one axis would become the other", () => {
    expect(guideAngle(130)).toBe(89);
    expect(guideAngle(-130)).toBe(-89);
    expect(guideAngle(20.4)).toBe(20);
    expect(guideAngle(-0.2)).toBe(0);
  });
});

describe("a guide along a direction", () => {
  it("measures a steep direction down the canvas and a shallow one across it", () => {
    expect(guideAlong(1, 3)).toEqual({ axis: "x", angle: -18 });
    expect(guideAlong(3, 1)).toEqual({ axis: "y", angle: 18 });
  });

  it("gives the same guide for a direction and its reverse", () => {
    expect(guideAlong(-1, -3)).toEqual(guideAlong(1, 3));
    expect(guideAlong(-3, 1)).toEqual(guideAlong(3, -1));
  });

  it("crosses the edge where the line it describes does", () => {
    const at = guideCrossing("x", { x: 100, y: 100 }, -45);
    // Leaning down to the right from the crossing, so at 100 down it has gone 100 across.
    expect(at).toBeCloseTo(0, 9);
    const line = guideLine({ id: "u", axis: "x", at, angle: -45 });
    expect(line.at.x + line.dx * Math.SQRT2 * 100).toBeCloseTo(100, 6);
  });
});
