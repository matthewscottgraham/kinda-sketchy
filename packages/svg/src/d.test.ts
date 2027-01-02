import { ellipsePath, flatten, type Path, type Point } from "@kinda-sketchy/geometry";
import { describe, expect, it } from "vitest";
import { arcToCubics, parseD, pathToD } from "./d";

/** The points a path passes through, which is what two spellings of the same outline have to agree on. */
const points = (path: Path) => flatten(path, 0.01).flatMap((p) => p.points);

const close = (a: readonly Point[], b: readonly Point[]) => {
  expect(a).toHaveLength(b.length);
  a.forEach((p, i) => {
    expect(p.x).toBeCloseTo(b[i]!.x, 2);
    expect(p.y).toBeCloseTo(b[i]!.y, 2);
  });
};

describe("writing", () => {
  it("writes moves, lines, cubics and closes, with short numbers", () => {
    const path: Path = [
      { kind: "move", to: { x: 0, y: 0 } },
      { kind: "line", to: { x: 10.5, y: -0.0001 } },
      { kind: "cubic", c1: { x: 1, y: 2 }, c2: { x: 3, y: 4 }, to: { x: 5, y: 6 } },
      { kind: "close" },
    ];
    expect(pathToD(path)).toBe("M 0 0 L 10.5 0 C 1 2 3 4 5 6 Z");
  });

  it("goes out and comes back as the same path", () => {
    // Writing rounds to a thousandth of a pixel, so the curve that comes back is the same one to well within a pixel.
    const path = ellipsePath(80, 40);
    const back = parseD(pathToD(path));
    expect(back.map((s) => s.kind)).toEqual(path.map((s) => s.kind));
    close(points(back), points(path));
  });
});

describe("reading", () => {
  it("takes relative commands, and a repeated moveto as lines", () => {
    // "m" then two more pairs: the second and third pairs are lines, not moves.
    expect(parseD("m 10 10 5 0 0 5")).toEqual([
      { kind: "move", to: { x: 10, y: 10 } },
      { kind: "line", to: { x: 15, y: 10 } },
      { kind: "line", to: { x: 15, y: 15 } },
    ]);
  });

  it("takes H and V, and closes back to where the subpath began", () => {
    expect(parseD("M 2 2 H 8 V 8 Z L 4 4")).toEqual([
      { kind: "move", to: { x: 2, y: 2 } },
      { kind: "line", to: { x: 8, y: 2 } },
      { kind: "line", to: { x: 8, y: 8 } },
      { kind: "close" },
      { kind: "line", to: { x: 4, y: 4 } },
    ]);
  });

  it("reads numbers however they are written", () => {
    // No separator before a minus sign, a leading full stop, and an exponent.
    expect(parseD("M0 0L-.5.5 1e1 2E0")).toEqual([
      { kind: "move", to: { x: 0, y: 0 } },
      { kind: "line", to: { x: -0.5, y: 0.5 } },
      { kind: "line", to: { x: 10, y: 2 } },
    ]);
  });

  it("turns a quadratic into the cubic that draws the same line", () => {
    const [, curve] = parseD("M 0 0 Q 10 0 10 10");
    const same: Path = [
      { kind: "move", to: { x: 0, y: 0 } },
      { kind: "cubic", c1: { x: 20 / 3, y: 0 }, c2: { x: 10, y: 10 / 3 }, to: { x: 10, y: 10 } },
    ];
    expect(curve?.kind).toBe("cubic");
    close(points([{ kind: "move", to: { x: 0, y: 0 } }, curve!]), points(same));
  });

  it("carries the control point over for S and T", () => {
    const smooth = parseD("M 0 0 C 0 5 5 10 10 10 S 20 5 20 0");
    expect(smooth[2]).toMatchObject({ c1: { x: 15, y: 10 } });
    const quadratics = parseD("M 0 0 Q 5 10 10 0 T 20 0");
    // The second T mirrors (5,10) about (10,0), giving (15,-10), and that becomes cubic control points.
    expect(quadratics[2]).toMatchObject({ c1: { x: 10 + (2 / 3) * 5, y: (2 / 3) * -10 } });
  });

  it("draws an arc that stays on the ellipse it names", () => {
    // Two half turns make a whole ellipse 80 by 40, centred on (40, 20). Every point has to sit on it.
    const arc = parseD("M 40 0 A 40 20 0 0 1 40 40 A 40 20 0 0 1 40 0 Z");
    for (const p of points(arc)) {
      const on = ((p.x - 40) / 40) ** 2 + ((p.y - 20) / 20) ** 2;
      expect(on).toBeCloseTo(1, 2);
    }
  });

  it("reads arc flags that are run together with what follows", () => {
    // "a1 1 0 011 1" is radii 1 1, rotation 0, flags 0 and 1, then the point 1 1.
    const run = parseD("M 0 0 a1 1 0 011 1");
    const spaced = parseD("M 0 0 a 1 1 0 0 1 1 1");
    expect(run).toEqual(spaced);
  });

  it("draws an arc with no radius, or to where it started, as a line", () => {
    expect(parseD("M 0 0 A 0 10 0 0 1 10 10").at(-1)).toEqual({ kind: "line", to: { x: 10, y: 10 } });
    expect(
      arcToCubics({ x: 5, y: 5 }, { x: 5, y: 5 }, { rx: 10, ry: 10, rotation: 0, large: false, sweep: true }),
    ).toEqual([{ kind: "line", to: { x: 5, y: 5 } }]);
  });

  it("grows radii too small to reach, so the arc still arrives", () => {
    // Radii of 1 cannot span 20 pixels, so they are scaled up until they can and the end point is met exactly.
    const path = parseD("M 0 0 A 1 1 0 0 1 20 0");
    const last = path.at(-1)!;
    expect(last.kind === "cubic" && last.to).toEqual({ x: 20, y: 0 });
  });

  it("stops at a command it does not know, as a browser does", () => {
    expect(parseD("M 0 0 L 5 5 X 9 9")).toEqual([
      { kind: "move", to: { x: 0, y: 0 } },
      { kind: "line", to: { x: 5, y: 5 } },
    ]);
  });

  it("refuses a path that starts with a number", () => {
    expect(() => parseD("10 10 L 20 20")).toThrow();
  });
});
