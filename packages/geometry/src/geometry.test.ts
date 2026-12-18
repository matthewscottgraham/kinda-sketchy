import { describe, expect, it } from "vitest";
import {
  apply,
  distanceToPath,
  ellipsePath,
  insidePath,
  invert,
  linePath,
  multiply,
  pathBounds,
  polygonPath,
  rectPath,
  transformRect,
  translation,
  type Matrix,
} from "./index";

const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

describe("matrices", () => {
  it("undo each other and combine in order", () => {
    const m: Matrix = [2, 0.5, -0.3, 1.5, 10, -4];
    const back = multiply(invert(m)!, m);
    back.forEach((v, i) => close(v, [1, 0, 0, 1, 0, 0][i]!));
    const p = apply(multiply(translation(5, 0), [2, 0, 0, 2, 0, 0]), { x: 1, y: 1 });
    expect(p).toEqual({ x: 7, y: 2 });
    expect(invert([0, 0, 0, 0, 1, 1])).toBeNull();
  });

  it("put a box around a turned rectangle", () => {
    const quarter: Matrix = [0, 1, -1, 0, 0, 0];
    const r = transformRect(quarter, { x: 0, y: 0, width: 10, height: 4 });
    expect(r).toEqual({ x: -4, y: 0, width: 4, height: 10 });
  });
});

describe("outlines", () => {
  it("have the bounds of their box", () => {
    expect(pathBounds(rectPath(30, 20, 5))).toEqual({ x: 0, y: 0, width: 30, height: 20 });
    const e = pathBounds(ellipsePath(30, 20));
    [e.x, e.y, e.width, e.height].forEach((v, i) => expect(v).toBeCloseTo([0, 0, 30, 20][i]!, 1));
    const p = pathBounds(polygonPath(30, 20, 5));
    [p.x, p.y, p.width, p.height].forEach((v, i) => close(v, [0, 0, 30, 20][i]!));
  });

  it("know what is inside, by the corners and curves", () => {
    const e = ellipsePath(100, 50);
    expect(insidePath(e, { x: 50, y: 25 })).toBe(true);
    expect(insidePath(e, { x: 3, y: 3 })).toBe(false);
    const r = rectPath(100, 100, 40);
    expect(insidePath(r, { x: 2, y: 2 })).toBe(false);
    expect(insidePath(r, { x: 50, y: 2 })).toBe(true);
    const triangle = polygonPath(100, 100, 3);
    expect(insidePath(triangle, { x: 50, y: 60 })).toBe(true);
    expect(insidePath(triangle, { x: 5, y: 5 })).toBe(false);
  });

  it("measure the distance to a line", () => {
    const l = linePath({ x: 0, y: 0 }, { x: 10, y: 0 });
    close(distanceToPath(l, { x: 5, y: 3 }), 3);
    close(distanceToPath(l, { x: 13, y: 4 }), 5);
    expect(insidePath(l, { x: 5, y: 0.1 })).toBe(false);
  });
});
