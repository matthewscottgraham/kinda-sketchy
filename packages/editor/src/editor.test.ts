import {
  createCanvas,
  type Canvas,
  type Ellipse,
  type KnownObject,
  type Line,
  type Rectangle,
} from "@kinda-sketchy/document";
import { describe, expect, it } from "vitest";
import {
  createTool,
  handTool,
  dragBox,
  fitView,
  hitTest,
  objectsIn,
  guideAt,
  overlayMarks,
  snapAngle,
  stepZoom,
  toCanvas,
  toScreen,
  zoomAt,
  type View,
} from "./index";
import { at, setup } from "./testing";

const base = { opacity: 1, visible: true, locked: false } as const;
const rect = (id: string, x: number, y: number, extra: Partial<Rectangle> = {}): Rectangle => ({
  type: "rect",
  id,
  ...base,
  transform: [1, 0, 0, 1, x, y],
  width: 20,
  height: 20,
  radius: 0,
  fill: "#ff0000",
  stroke: null,
  strokeWidth: 1,
  ...extra,
});

function canvasOf(...objects: KnownObject[]): Canvas {
  const c = createCanvas(200, 200);
  return { ...c, layers: [{ ...c.layers[0]!, objects }] };
}

describe("views", () => {
  it("keep the point under the pointer still while zooming", () => {
    const v: View = { x: 10, y: 20, zoom: 1 };
    const at = { x: 120, y: 80 };
    const z = zoomAt(v, at, 3);
    expect(toCanvas(z, at)).toEqual(toCanvas(v, at));
    const back = toScreen(z, toCanvas(z, { x: 5, y: 7 }));
    expect(back.x).toBeCloseTo(5);
    expect(back.y).toBeCloseTo(7);
  });

  it("fit the canvas in the pane, never above 100%", () => {
    expect(fitView({ width: 100, height: 100 }, { width: 1000, height: 800 }).zoom).toBe(1);
    const big = fitView({ width: 4000, height: 1000 }, { width: 1064, height: 800 });
    expect(big.zoom).toBeCloseTo(0.25);
    expect(toScreen(big, { x: 2000, y: 500 })).toEqual({ x: 532, y: 400 });
  });

  it("step through set zoom levels", () => {
    expect(stepZoom(1, 1)).toBe(1.5);
    expect(stepZoom(1, -1)).toBeCloseTo(2 / 3);
    expect(stepZoom(0.7, 1)).toBe(1);
    expect(stepZoom(64, 1)).toBe(64);
  });
});

describe("hit testing", () => {
  it("finds the topmost filled shape, and reaches thin lines and outlines", () => {
    const line: Line = {
      type: "line",
      id: "l",
      ...base,
      transform: [1, 0, 0, 1, 0, 100],
      x1: 0,
      y1: 0,
      x2: 100,
      y2: 0,
      stroke: "#000000",
      strokeWidth: 1,
    };
    const ring: Ellipse = {
      type: "ellipse",
      id: "e",
      ...base,
      transform: [1, 0, 0, 1, 100, 0],
      width: 50,
      height: 50,
      fill: null,
      stroke: "#000000",
      strokeWidth: 2,
    };
    const c = canvasOf(rect("a", 0, 0), rect("b", 10, 10), line, ring);
    expect(hitTest(c, { x: 15, y: 15 }, 0)).toBe("b");
    expect(hitTest(c, { x: 5, y: 5 }, 0)).toBe("a");
    expect(hitTest(c, { x: 50, y: 103 }, 0)).toBeNull();
    expect(hitTest(c, { x: 50, y: 103 }, 4)).toBe("l");
    expect(hitTest(c, { x: 125, y: 25 }, 4)).toBeNull();
    expect(hitTest(c, { x: 100, y: 25 }, 1)).toBe("e");
  });

  it("follows turned and scaled shapes, and picks a group as a whole", () => {
    const turned = rect("t", 0, 0, { transform: [0, 2, -2, 0, 100, 100] });
    const group: KnownObject = {
      type: "group",
      id: "g",
      ...base,
      transform: [1, 0, 0, 1, 0, 150],
      children: [rect("in", 0, 0)],
    };
    const c = canvasOf(turned, group);
    expect(hitTest(c, { x: 80, y: 120 }, 0)).toBe("t");
    expect(hitTest(c, { x: 120, y: 120 }, 0)).toBeNull();
    expect(hitTest(c, { x: 5, y: 155 }, 0)).toBe("g");
  });

  it("skips hidden and locked things", () => {
    expect(hitTest(canvasOf(rect("a", 0, 0, { locked: true })), { x: 5, y: 5 }, 0)).toBeNull();
    expect(hitTest(canvasOf(rect("a", 0, 0, { visible: false })), { x: 5, y: 5 }, 0)).toBeNull();
    const c = canvasOf(rect("a", 0, 0));
    expect(hitTest({ ...c, layers: [{ ...c.layers[0]!, locked: true }] }, { x: 5, y: 5 }, 0)).toBeNull();
    expect(objectsIn(canvasOf(rect("a", 0, 0), rect("b", 100, 100)), { x: 0, y: 0, width: 50, height: 50 })).toEqual([
      "a",
    ]);
  });
});

describe("drawing shapes", () => {
  it("make squares with Shift and grow from the centre with Alt", () => {
    expect(dragBox({ x: 10, y: 10 }, { x: 30, y: 15 }, true, false)).toEqual({ x: 10, y: 10, width: 20, height: 20 });
    expect(dragBox({ x: 10, y: 10 }, { x: 0, y: 30 }, false, false)).toEqual({ x: 0, y: 10, width: 10, height: 20 });
    expect(dragBox({ x: 10, y: 10 }, { x: 15, y: 13 }, false, true)).toEqual({ x: 5, y: 7, width: 10, height: 6 });
    const p = snapAngle({ x: 0, y: 0 }, { x: 10, y: 1 });
    expect(p.y).toBeCloseTo(0);
  });
});

describe("tools", () => {
  it("draw a shape in one undo step and select it", () => {
    const { doc, ctx, objects, id } = setup();
    const tool = createTool("polygon");
    tool.down(ctx, at(20, 20));
    tool.move(ctx, at(60, 40));
    expect(tool.overlay().preview?.object.type).toBe("polygon");
    expect(objects()).toHaveLength(0);
    tool.up(ctx, at(60, 40));
    expect(objects()).toMatchObject([
      { type: "polygon", width: 20, height: 10, sides: 6, transform: [1, 0, 0, 1, 10, 10] },
    ]);
    expect(ctx.selection()).toEqual([objects()[0]!.id]);
    expect(doc.undoLabel(id)).toBe("Draw Polygon");
    tool.down(ctx, at(100, 100));
    tool.up(ctx, at(101, 101));
    expect(objects()).toHaveLength(1);
  });

  it("move the selection in one undo step, and select with a box", () => {
    const { doc, ctx, objects, id } = setup();
    const draw = createTool("rect");
    draw.down(ctx, at(0, 0));
    draw.up(ctx, at(40, 40));
    const select = createTool("select");
    select.down(ctx, at(10, 10));
    for (let x = 12; x <= 30; x += 2) select.move(ctx, at(x, 10));
    select.up(ctx, at(30, 10));
    expect(objects()[0]!.transform).toEqual([1, 0, 0, 1, 10, 0]);
    doc.undo(id);
    expect(objects()[0]!.transform).toEqual([1, 0, 0, 1, 0, 0]);
    select.down(ctx, at(200, 200));
    expect(ctx.selection()).toEqual([]);
    select.move(ctx, at(5, 5));
    expect(ctx.selection()).toEqual([objects()[0]!.id]);
    expect(select.overlay().box).toBeTruthy();
    select.cancel(ctx);
    expect(ctx.selection()).toEqual([]);
  });

  it("pan by dragging, as holding Space does", () => {
    const { ctx, view } = setup();
    const hand = handTool();
    hand.down(ctx, at(100, 100));
    hand.move(ctx, at(80, 90));
    expect(view()).toEqual({ x: 10, y: 5, zoom: 2 });
  });

  it("refuse to draw where the layer cannot take it", () => {
    const { ctx, objects, told } = setup();
    const tool = createTool("ellipse");
    const locked = { ...ctx, targetLayer: () => ({ problem: "This layer is locked." }) };
    tool.down(locked, at(0, 0));
    tool.up(locked, at(50, 50));
    expect(objects()).toHaveLength(0);
    expect(told).toEqual(["This layer is locked."]);
  });

  it("outline the selection on screen", () => {
    const c = canvasOf(rect("a", 10, 10));
    const marks = overlayMarks({
      canvas: c,
      view: { x: 0, y: 0, zoom: 2 },
      size: { width: 400, height: 400 },
      selection: ["a"],
      points: [],
      tool: { box: null },
      colours: {
        selection: "#00f",
        box: "#00f",
        boxFill: "#00f",
        handleFill: "#fff",
        snap: "#f0f",
        ring: "#000",
        region: "#0f0",
        perspective: "#0a0",
        symmetry: "#fa0",
      },
      grid: null,
      perspective: false,
      guides: { colour: "#2bb5c9", opacity: 1 },
      guidesLocked: false,
      region: null,
      showRegions: false,
    });
    expect(marks).toHaveLength(1);
    expect(marks[0]!.path[0]).toEqual({ kind: "move", to: { x: 20, y: 20 } });
  });

  /** The marks for a canvas holding these guides, drawn in a 400 by 400 pane at double size. */
  const guideMarks = (guides: Canvas["guides"]) =>
    overlayMarks({
      canvas: { ...canvasOf(rect("a", 10, 10)), guides },
      view: { x: 0, y: 0, zoom: 2 },
      size: { width: 400, height: 400 },
      selection: [],
      points: [],
      tool: { box: null },
      colours: {
        selection: "#00f",
        box: "#00f",
        boxFill: "#00f",
        handleFill: "#fff",
        snap: "#f0f",
        ring: "#000",
        region: "#0f0",
        perspective: "#0a0",
        symmetry: "#fa0",
      },
      grid: null,
      perspective: false,
      guides: { colour: "#2bb5c9", opacity: 1 },
      guidesLocked: false,
      region: null,
      showRegions: false,
    });

  it("draw a straight guide right down the pane", () => {
    const marks = guideMarks([{ id: "u1", axis: "x", at: 50 }]);
    expect(marks[0]!.path).toEqual([
      { kind: "move", to: { x: 100.5, y: 0 } },
      { kind: "line", to: { x: 100.5, y: 400 } },
    ]);
  });

  it("draw a turned guide from edge to edge, leaning the way it is turned", () => {
    // Clockwise from straight down, so a positive angle leans a guide that runs down towards the left.
    const [mark] = guideMarks([{ id: "u1", axis: "x", at: 50, angle: -45 }]);
    const [from, to] = mark!.path as unknown as [{ to: { x: number; y: number } }, { to: { x: number; y: number } }];
    // It passes through (50, 0) on the canvas, which is (100, 0) on screen, and leans at 45 degrees.
    expect(from.to.x).toBeCloseTo(100, 6);
    expect(from.to.y).toBeCloseTo(0, 6);
    expect(to.to.y - from.to.y).toBeCloseTo(to.to.x - from.to.x, 6);
    expect(to.to.y).toBeCloseTo(300, 6);
  });

  it("leave out a turned guide the pane does not show", () => {
    expect(guideMarks([{ id: "u1", axis: "x", at: 5000, angle: 10 }])).toEqual([]);
  });
});

describe("picking up a guide", () => {
  const canvas = (guides: Canvas["guides"]) => ({ ...canvasOf(rect("a", 10, 10)), guides });

  it("finds a straight guide near the pointer, and nothing far from it", () => {
    const c = canvas([{ id: "u1", axis: "x", at: 50 }]);
    expect(guideAt(c, { x: 52, y: 400 }, 5)?.id).toBe("u1");
    expect(guideAt(c, { x: 70, y: 400 }, 5)).toBeNull();
  });

  it("finds a turned guide by how far the pointer is from the line, not from its crossing", () => {
    const c = canvas([{ id: "u1", axis: "x", at: 0, angle: -45 }]);
    // The line runs through (0, 0) at 45 degrees, so (100, 100) sits on it though its crossing is far away.
    expect(guideAt(c, { x: 100, y: 100 }, 5)?.id).toBe("u1");
    expect(guideAt(c, { x: 100, y: 130 }, 5)).toBeNull();
  });

  it("takes the nearest of several", () => {
    const c = canvas([
      { id: "u1", axis: "x", at: 50 },
      { id: "u2", axis: "x", at: 60 },
    ]);
    expect(guideAt(c, { x: 58, y: 0 }, 9)?.id).toBe("u2");
  });
});

describe("numbers reported while working", () => {
  it("show a box's size while it is drawn, and nothing before the drag starts", () => {
    const { ctx } = setup();
    const tool = createTool("rect");
    tool.down(ctx, at(20, 20));
    expect(tool.overlay().measures).toEqual([]);
    tool.move(ctx, at(60, 40));
    expect(tool.overlay().measures).toEqual([{ at: { x: 30, y: 20 }, text: "20 × 10" }]);
  });

  it("show a line's length and angle while it is drawn", () => {
    const { ctx } = setup();
    const tool = createTool("line");
    tool.down(ctx, at(0, 0));
    tool.move(ctx, at(60, 80));
    expect(tool.overlay().measures?.[0]?.text).toBe("50 at 53°");
  });

  it("show how far the selection has moved, and stop once the drag ends", () => {
    const { ctx } = setup();
    const draw = createTool("rect");
    draw.down(ctx, at(0, 0));
    draw.up(ctx, at(40, 40));
    const select = createTool("select");
    select.down(ctx, at(10, 10));
    expect(select.overlay().measures).toEqual([]);
    select.move(ctx, at(30, 20));
    expect(select.overlay().measures?.[0]?.text).toBe("10, 5");
    select.up(ctx, at(30, 20));
    expect(select.overlay().measures).toEqual([]);
  });
});
