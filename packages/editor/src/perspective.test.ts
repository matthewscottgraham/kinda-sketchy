import {
  createCanvas,
  createDocument,
  createProject,
  movePerspectivePoint,
  setPerspective,
} from "@kinda-sketchy/document";
import { describe, expect, it } from "vitest";
import {
  createPerspective,
  onHorizon,
  perspectiveAt,
  perspectiveLines,
  snapToVanishing,
  vanishingAt,
} from "./perspective";

const canvas = { width: 1000, height: 600 };
const degrees = (from: { x: number; y: number }, to: { x: number; y: number }) =>
  (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;

describe("a new perspective", () => {
  it("puts one point in the middle of the eye line", () => {
    const p = createPerspective(1, canvas);
    expect(p.points).toHaveLength(1);
    expect(p.horizon).toBe(300);
    expect(vanishingAt(p, p.points[0]!)).toEqual({ x: 500, y: 300 });
  });

  it("puts two points well outside the canvas, both on the eye line", () => {
    const p = createPerspective(2, canvas);
    expect(p.points.map((v) => v.x)).toEqual([-250, 1250]);
    expect(p.points.every(onHorizon)).toBe(true);
  });

  it("adds a third point below the canvas, off the eye line", () => {
    const p = createPerspective(3, canvas);
    expect(p.points).toHaveLength(3);
    expect(onHorizon(p.points[2]!)).toBe(false);
    expect(vanishingAt(p, p.points[2]!).y).toBeGreaterThan(canvas.height);
  });
});

describe("moving a vanishing point", () => {
  const open = () => {
    const doc = createDocument(createProject("P"));
    const c = createCanvas(canvas.width, canvas.height);
    doc.addCanvas(c, "C");
    doc.editCanvas(c.id, setPerspective(createPerspective(2, canvas)));
    return { doc, id: c.id, now: () => doc.state.canvases[c.id]!.perspective! };
  };

  it("takes the eye line with it, so the other point on it follows", () => {
    const { doc, id, now } = open();
    const [left, right] = now().points;
    doc.editCanvas(id, movePerspectivePoint(left!.id, -100, 420));
    expect(now().horizon).toBe(420);
    expect(vanishingAt(now(), now().points[0]!)).toEqual({ x: -100, y: 420 });
    expect(vanishingAt(now(), now().points[1]!)).toEqual({ x: right!.x, y: 420 });
  });

  it("leaves the eye line alone for a point of its own, such as a third one", () => {
    const { doc, id, now } = open();
    doc.editCanvas(id, setPerspective(createPerspective(3, canvas)));
    const zenith = now().points[2]!;
    doc.editCanvas(id, movePerspectivePoint(zenith.id, 500, 90));
    expect(now().horizon).toBe(300);
    expect(vanishingAt(now(), now().points[2]!)).toEqual({ x: 500, y: 90 });
  });
});

describe("taking hold of a perspective", () => {
  const c = { ...createCanvas(canvas.width, canvas.height), perspective: createPerspective(2, canvas) };

  it("finds a vanishing point near the pointer", () => {
    const grip = perspectiveAt(c, { x: -248, y: 302 }, 4);
    expect(grip).toEqual({ kind: "point", id: c.perspective!.points[0]!.id });
  });

  it("finds the eye line away from any point", () => {
    expect(perspectiveAt(c, { x: 500, y: 301 }, 4)).toEqual({ kind: "horizon" });
  });

  it("finds nothing well away from both", () => {
    expect(perspectiveAt(c, { x: 500, y: 100 }, 4)).toBeNull();
    expect(perspectiveAt({ ...c, perspective: null }, { x: 500, y: 300 }, 4)).toBeNull();
  });
});

describe("drawing along a receding line", () => {
  const p = createPerspective(2, canvas);
  const left = vanishingAt(p, p.points[0]!);

  it("pulls a line that is already close onto the one through its start", () => {
    const start = { x: 400, y: 200 };
    const straight = degrees(left, start);
    const length = 300;
    const near = {
      x: start.x + Math.cos(((straight + 4) * Math.PI) / 180) * length,
      y: start.y + Math.sin(((straight + 4) * Math.PI) / 180) * length,
    };
    const { point, vanishing } = snapToVanishing(p, start, near);
    expect(vanishing).toBe(p.points[0]!.id);
    expect(degrees(start, point)).toBeCloseTo(straight, 6);
    // It keeps the length the pointer gave it.
    expect(Math.hypot(point.x - start.x, point.y - start.y)).toBeCloseTo(length, 6);
  });

  it("works the other way along the same line", () => {
    const start = { x: 400, y: 200 };
    const away = degrees(left, start) + 180;
    const near = {
      x: start.x + Math.cos(((away - 3) * Math.PI) / 180) * 200,
      y: start.y + Math.sin(((away - 3) * Math.PI) / 180) * 200,
    };
    expect(snapToVanishing(p, start, near).vanishing).toBe(p.points[0]!.id);
  });

  it("leaves a line that is not close to any of them alone", () => {
    const start = { x: 400, y: 200 };
    const end = { x: 400, y: 500 };
    expect(snapToVanishing(p, start, end)).toEqual({ point: end, vanishing: null });
    expect(snapToVanishing(null, start, end)).toEqual({ point: end, vanishing: null });
  });
});

describe("the lines drawn on screen", () => {
  it("draws one for each ray of each point, long enough to cross the pane", () => {
    const p = createPerspective(2, canvas);
    const size = { width: 800, height: 600 };
    const lines = perspectiveLines(p, { x: 0, y: 0, zoom: 1 }, size);
    expect(lines).toHaveLength(p.rays * 2);
    for (const l of lines) expect(Math.hypot(l.to.x - l.from.x, l.to.y - l.from.y)).toBeGreaterThan(size.width);
  });
});
