import {
  addGuide,
  addObject,
  findObject,
  type Group,
  type KnownObject,
  type PathShape,
  type Rectangle,
} from "@kinda-sketchy/document";
import { apply, rotationAround, type Matrix } from "@kinda-sketchy/geometry";
import { describe, expect, it } from "vitest";
import {
  alignEdit,
  arrangeEdit,
  arrangement,
  distributeEdit,
  createTool,
  deletePoints,
  flipChange,
  placedOf,
  scaleChange,
  selectionFrame,
  snapBox,
  snapPoint,
  snapTargets,
  toScreen,
  transformEdit,
  handlePoint,
} from "./index";
import { at, setup } from "./testing";

const base = { opacity: 1, visible: true, locked: false } as const;
const rect = (id: string, transform: Matrix, extra: Partial<Rectangle> = {}): Rectangle => ({
  type: "rect",
  id,
  ...base,
  transform,
  width: 20,
  height: 10,
  radius: 0,
  fill: "#ff0000",
  stroke: null,
  strokeWidth: 1,
  ...extra,
});
const group = (id: string, transform: Matrix, children: KnownObject[]): Group => ({
  type: "group",
  id,
  ...base,
  transform,
  children,
});
const close = (a: Matrix, b: Matrix) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 6));

/** Where an object's corner is on the canvas. */
const cornerOf = (ctx: ReturnType<typeof setup>["ctx"], id: string, x: number, y: number) =>
  apply(findObject(ctx.canvas(), id)!.matrix, { x, y });

describe("transforms", () => {
  it("scale objects inside turned and stretched groups exactly as they look", () => {
    const { ctx, doc, id } = setup();
    const layer = ctx.canvas().layers[0]!.id;
    // A rectangle two groups deep: the outer one turned a quarter, the inner one stretched.
    const inner = group("inner", [2, 0, 0, 0.5, 5, 5], [rect("r", [1, 0, 0, 1, 10, 10])]);
    doc.editCanvas(id, addObject(layer, group("outer", rotationAround(Math.PI / 2, { x: 100, y: 100 }), [inner])));
    const frame = selectionFrame(ctx.canvas(), ["r"])!;
    // Pulling the far corner out to double the size, keeping the near corner still.
    const nearCorner = cornerOf(ctx, "r", 0, 0);
    const far = apply(frame.matrix, handlePoint(frame, "se"));
    const target = { x: 2 * far.x - nearCorner.x, y: 2 * far.y - nearCorner.y };
    doc.editCanvas(
      id,
      transformEdit("Scale", placedOf(ctx.canvas(), ["r"]), scaleChange(frame, "se", target, false, false)),
    );
    const after = cornerOf(ctx, "r", 0, 0);
    expect(after.x).toBeCloseTo(nearCorner.x, 6);
    expect(after.y).toBeCloseTo(nearCorner.y, 6);
    const end = cornerOf(ctx, "r", 20, 10);
    expect(end.x).toBeCloseTo(target.x, 6);
    expect(end.y).toBeCloseTo(target.y, 6);
  });

  it("flip twice back to where they began", () => {
    const { ctx, doc, id } = setup();
    const layer = ctx.canvas().layers[0]!.id;
    doc.editCanvas(id, addObject(layer, group("g", [0.8, 0.6, -0.6, 0.8, 30, 40], [rect("r", [1, 0, 0, 1, 3, 4])])));
    const start = findObject(ctx.canvas(), "r")!.object.transform;
    for (let i = 0; i < 2; i++) {
      const frame = selectionFrame(ctx.canvas(), ["r"])!;
      doc.editCanvas(id, transformEdit("Flip", placedOf(ctx.canvas(), ["r"]), flipChange(frame, "x")));
    }
    close(findObject(ctx.canvas(), "r")!.object.transform, start);
  });

  it("drag a handle, turn and flip by pulling past the far side, each in one undo step", () => {
    const { ctx, doc, id } = setup();
    const layer = ctx.canvas().layers[0]!.id;
    doc.editCanvas(id, addObject(layer, rect("r", [1, 0, 0, 1, 50, 50], { height: 20 })));
    ctx.select(["r"]);
    const select = createTool("select");
    const view = ctx.view();
    const handle = toScreen(view, { x: 70, y: 70 });
    select.down(ctx, at(handle.x, handle.y));
    for (let k = 1; k <= 10; k++) select.move(ctx, at(handle.x + k * 4, handle.y + k * 2));
    select.up(ctx, at(handle.x + 40, handle.y + 20));
    // At zoom 2 that is 20 by 10 canvas pixels more, on a 20 by 20 box.
    expect(findObject(ctx.canvas(), "r")!.object.transform).toEqual([2, 0, 0, 1.5, 50, 50]);
    expect(doc.undoLabel(id)).toBe("Scale");
    doc.undo(id);
    expect(findObject(ctx.canvas(), "r")!.object.transform).toEqual([1, 0, 0, 1, 50, 50]);

    // Pulling the right edge to the left of the left edge flips it.
    const edge = toScreen(view, { x: 70, y: 60 });
    select.down(ctx, at(edge.x, edge.y));
    select.move(ctx, at(edge.x - 80, edge.y));
    select.up(ctx, at(edge.x - 80, edge.y));
    expect(findObject(ctx.canvas(), "r")!.object.transform[0]).toBeCloseTo(-1);
    doc.undo(id);

    // Just outside a corner turns it.
    const corner = toScreen(view, { x: 70, y: 70 });
    select.down(ctx, at(corner.x + 10, corner.y + 10));
    select.move(ctx, at(corner.x - 40, corner.y + 60));
    select.up(ctx, at(corner.x - 40, corner.y + 60));
    expect(doc.undoLabel(id)).toBe("Rotate");
  });

  it("copy with Alt and drag in one undo step", () => {
    const { ctx, doc, id, objects } = setup();
    const layer = ctx.canvas().layers[0]!.id;
    doc.editCanvas(id, addObject(layer, rect("r", [1, 0, 0, 1, 50, 50])));
    const select = createTool("select");
    select.down(ctx, at(110, 110, { alt: true }));
    select.move(ctx, at(130, 110, { alt: true }));
    select.move(ctx, at(150, 110, { alt: true }));
    select.up(ctx, at(150, 110));
    expect(objects()).toHaveLength(2);
    expect(objects()[0]!.transform).toEqual([1, 0, 0, 1, 50, 50]);
    expect(objects()[1]!.transform).toEqual([1, 0, 0, 1, 70, 50]);
    expect(ctx.selection()).toEqual([objects()[1]!.id]);
    expect(doc.undoLabel(id)).toBe("Duplicate");
    doc.undo(id);
    expect(objects()).toHaveLength(1);
  });

  it("select with a lasso", () => {
    const { ctx, doc, id } = setup();
    const layer = ctx.canvas().layers[0]!.id;
    doc.editCanvas(id, addObject(layer, rect("a", [1, 0, 0, 1, 10, 10])));
    doc.editCanvas(id, addObject(layer, rect("b", [1, 0, 0, 1, 100, 100])));
    const lasso = createTool("lasso");
    lasso.down(ctx, at(0, 0));
    for (const [x, y] of [
      [60, 0],
      [60, 60],
      [0, 60],
    ] as const)
      lasso.move(ctx, at(x, y));
    lasso.up(ctx, at(0, 60));
    expect(ctx.selection()).toEqual(["a"]);
  });
});

describe("snapping", () => {
  it("lines up edges and centres, and the grid", () => {
    const { ctx, doc, id } = setup();
    const layer = ctx.canvas().layers[0]!.id;
    doc.editCanvas(id, addObject(layer, rect("a", [1, 0, 0, 1, 100, 100])));
    const targets = snapTargets(ctx.canvas(), new Set(), { grid: null, guides: true });
    // A box whose left edge is 2 pixels short of the rectangle's right edge (120).
    const s = snapBox({ x: 118, y: 300 - 52, width: 10, height: 50 }, targets, 4);
    expect(s.dx).toBe(2);
    expect(s.lines).toContainEqual({ axis: "x", at: 120 });
    // Its bottom lines up with the canvas's bottom edge.
    expect(s.dy).toBe(2);
    const grid = snapTargets(ctx.canvas(), new Set(["a"]), { grid: 25, guides: true });
    expect(snapPoint({ x: 52, y: 74 }, grid, 4).point).toEqual({ x: 50, y: 75 });
    // Corners of other objects win over lines.
    expect(snapPoint({ x: 101, y: 109 }, targets, 4).point).toEqual({ x: 100, y: 110 });
  });

  it("is held off with the snapping key", () => {
    const { ctx, doc, id, snap } = setup();
    snap.enabled = true;
    const layer = ctx.canvas().layers[0]!.id;
    doc.editCanvas(id, addObject(layer, rect("a", [1, 0, 0, 1, 100, 100])));
    doc.editCanvas(id, addObject(layer, rect("b", [1, 0, 0, 1, 10, 10])));
    const select = createTool("select");
    // Dragging b so its left edge lands 1 pixel from a's left edge.
    select.down(ctx, at(30, 30));
    select.move(ctx, at(30 + 2 * 89, 30));
    expect(findObject(ctx.canvas(), "b")!.object.transform[4]).toBe(100);
    select.move(ctx, at(30 + 2 * 89, 30, { mod: true }));
    expect(findObject(ctx.canvas(), "b")!.object.transform[4]).toBe(99);
    select.up(ctx, at(0, 0));
  });
});

describe("the point tool", () => {
  it("turns a shape into points on the first drag, in one undo step", () => {
    const { ctx, doc, id, objects } = setup();
    const layer = ctx.canvas().layers[0]!.id;
    doc.editCanvas(id, addObject(layer, group("g", [2, 0, 0, 2, 0, 0], [rect("r", [1, 0, 0, 1, 10, 10])])));
    const tool = createTool("point");
    // Zoom 2 and a group scaled 2: the rectangle's corner (0,0) is at screen (40, 40).
    tool.down(ctx, at(45, 45));
    tool.up(ctx, at(45, 45));
    expect(ctx.selection()).toEqual(["r"]);
    tool.down(ctx, at(40, 40));
    tool.move(ctx, at(30, 40));
    tool.move(ctx, at(20, 40));
    tool.up(ctx, at(20, 40));
    const path = findObject(ctx.canvas(), "r")!.object as PathShape;
    expect(path.type).toBe("path");
    expect(path.closed).toBe(true);
    expect(path.nodes[0]).toMatchObject({ x: -5, y: 0 });
    expect(path.nodes).toHaveLength(4);
    expect(doc.undoLabel(id)).toBe("Edit Points");
    doc.undo(id);
    expect(findObject(ctx.canvas(), "r")!.object.type).toBe("rect");
    expect(objects()).toHaveLength(1);
  });

  it("adds a point with a double click and removes points", () => {
    const { ctx, doc, id } = setup();
    const layer = ctx.canvas().layers[0]!.id;
    doc.editCanvas(id, addObject(layer, rect("r", [1, 0, 0, 1, 10, 10])));
    ctx.select(["r"]);
    const tool = createTool("point");
    // The middle of the top edge, (20, 10) on the canvas, (40, 20) on screen.
    tool.down(ctx, at(40, 20, { clicks: 2 }));
    tool.up(ctx, at(40, 20));
    const path = findObject(ctx.canvas(), "r")!.object as PathShape;
    expect(path.nodes).toHaveLength(5);
    expect(path.nodes[1]).toMatchObject({ x: 10, y: 0 });
    expect(ctx.points()).toEqual([1]);
    doc.editCanvas(id, deletePoints(ctx.canvas(), "r", [0, 1, 2])!);
    expect((findObject(ctx.canvas(), "r")!.object as PathShape).nodes).toHaveLength(2);
    doc.editCanvas(id, deletePoints(ctx.canvas(), "r", [0])!);
    expect(findObject(ctx.canvas(), "r")).toBeNull();
  });

  it("keeps a smooth point smooth while its handle moves", () => {
    const { ctx, doc, id } = setup();
    const layer = ctx.canvas().layers[0]!.id;
    const curve: PathShape = {
      type: "path",
      id: "p",
      holes: [],
      ...base,
      transform: [1, 0, 0, 1, 0, 0],
      fill: null,
      stroke: "#000000",
      strokeWidth: 1,
      closed: false,
      nodes: [
        { x: 0, y: 0, inX: 0, inY: 0, outX: 0, outY: 0 },
        { x: 50, y: 50, inX: -10, inY: 0, outX: 20, outY: 0 },
        { x: 100, y: 0, inX: 0, inY: 0, outX: 0, outY: 0 },
      ],
    };
    doc.editCanvas(id, addObject(layer, curve));
    ctx.select(["p"]);
    ctx.selectPoints([1]);
    const tool = createTool("point");
    // The out handle is at (70, 50), (140, 100) on screen. Pull it straight down.
    tool.down(ctx, at(140, 100));
    tool.move(ctx, at(100, 140));
    tool.up(ctx, at(100, 140));
    const n = (findObject(ctx.canvas(), "p")!.object as PathShape).nodes[1]!;
    expect([n.outX, n.outY]).toEqual([0, 20]);
    expect(n.inX).toBeCloseTo(0);
    expect(n.inY).toBeCloseTo(-10);
  });
});

describe("arranging", () => {
  it("aligns to the box around the selection, or to the canvas for one object", () => {
    const { ctx, doc, id } = setup();
    const layer = ctx.canvas().layers[0]!.id;
    doc.editCanvas(id, addObject(layer, rect("a", [1, 0, 0, 1, 10, 10])));
    doc.editCanvas(id, addObject(layer, group("g", [1, 0, 0, 1, 50, 0], [rect("b", [1, 0, 0, 1, 40, 70])])));
    doc.editCanvas(id, alignEdit(ctx.canvas(), ["a", "b"], "right")!);
    // b ends at 110 on the canvas, so a moves to end there too.
    expect(findObject(ctx.canvas(), "a")!.object.transform[4]).toBe(90);
    doc.editCanvas(id, alignEdit(ctx.canvas(), ["b"], "bottom")!);
    expect(apply(findObject(ctx.canvas(), "b")!.matrix, { x: 0, y: 10 }).y).toBe(300);
  });

  it("spaces objects evenly", () => {
    const { ctx, doc, id } = setup();
    const layer = ctx.canvas().layers[0]!.id;
    for (const [name, x] of [
      ["a", 0],
      ["b", 25],
      ["c", 100],
    ] as const)
      doc.editCanvas(id, addObject(layer, rect(name, [1, 0, 0, 1, x, 0])));
    doc.editCanvas(id, distributeEdit(ctx.canvas(), ["c", "a", "b"], "x")!);
    expect(findObject(ctx.canvas(), "b")!.object.transform[4]).toBe(50);
  });

  it("sets a turned object's own size without skewing it", () => {
    const { ctx, doc, id } = setup();
    const layer = ctx.canvas().layers[0]!.id;
    doc.editCanvas(id, addObject(layer, rect("r", rotationAround(Math.PI / 6, { x: 0, y: 0 }))));
    expect(arrangement(ctx.canvas(), ["r"])!.width).toBeCloseTo(20);
    expect(arrangement(ctx.canvas(), ["r"])!.angle).toBeCloseTo(30);
    doc.editCanvas(id, arrangeEdit(ctx.canvas(), ["r"], { width: 50 })!);
    const after = arrangement(ctx.canvas(), ["r"])!;
    expect(after.width).toBeCloseTo(50);
    expect(after.height).toBeCloseTo(10);
    expect(after.angle).toBeCloseTo(30);
    doc.editCanvas(id, arrangeEdit(ctx.canvas(), ["r"], { angle: 90 })!);
    expect(arrangement(ctx.canvas(), ["r"])!.angle).toBeCloseTo(90);
  });
});

describe("snapping priority", () => {
  it("prefers a nearby guide to a nearer grid line", () => {
    const { ctx, doc, id } = setup();
    doc.editCanvas(id, addGuide({ id: "u", axis: "x", at: 103 }));
    const targets = snapTargets(ctx.canvas(), new Set(), { grid: 4, guides: true });
    expect(snapPoint({ x: 101, y: 51 }, targets, 3).point).toEqual({ x: 103, y: 52 });
  });
});
