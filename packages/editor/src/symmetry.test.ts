import {
  boundsOf,
  changeObject,
  createCanvas,
  deleteObjects,
  moveObjects,
  moveSymmetry,
  replaceObject,
  setSymmetry,
  symmetryMatrices,
  toPathShape,
  type Editable,
  type KnownObject,
  type Stroke,
  type Symmetry,
} from "@kinda-sketchy/document";
import { apply, multiply, translation, IDENTITY } from "@kinda-sketchy/geometry";
import { describe, expect, it } from "vitest";
import { createSymmetry, symmetryAt, symmetryCount, symmetryLines, symmetryPreview, withSymmetry } from "./symmetry";
import { createTool } from "./tools";
import { at as pointerAt, setup } from "./testing";

const canvas = { width: 400, height: 300 };
const at = (s: Symmetry, p: { x: number; y: number }, i: number) => apply(symmetryMatrices(s)[i]!, p);

describe("the copies symmetry makes", () => {
  it("mirrors left to right about the centre", () => {
    const s = createSymmetry("vertical", canvas);
    expect(symmetryCount(s)).toBe(2);
    expect(at(s, { x: 150, y: 80 }, 0)).toEqual({ x: 250, y: 80 });
  });

  it("mirrors top to bottom about the centre", () => {
    const s = createSymmetry("horizontal", canvas);
    expect(at(s, { x: 150, y: 80 }, 0)).toEqual({ x: 150, y: 220 });
  });

  it("makes three copies for a quadrant, one in each of the other corners", () => {
    const s = createSymmetry("quadrant", canvas);
    expect(symmetryCount(s)).toBe(4);
    const p = { x: 150, y: 80 };
    expect([at(s, p, 0), at(s, p, 1), at(s, p, 2)]).toEqual([
      { x: 250, y: 80 },
      { x: 150, y: 220 },
      { x: 250, y: 220 },
    ]);
  });

  it("turns evenly all the way round for radial", () => {
    const s = { ...createSymmetry("radial", canvas), ways: 4 };
    expect(symmetryCount(s)).toBe(4);
    const turned = at(s, { x: 300, y: 150 }, 0);
    expect(turned.x).toBeCloseTo(200, 6);
    expect(turned.y).toBeCloseTo(250, 6);
  });

  it("counts one without symmetry", () => {
    expect(symmetryCount(null)).toBe(1);
  });
});

const stroke = (): Stroke => ({
  type: "stroke",
  id: "s1",
  transform: translation(150, 80),
  opacity: 1,
  visible: true,
  locked: false,
  color: "#000000",
  brush: { id: "ink", kind: "ink", size: 8, pressure: 0.5, taper: 0.5, opacity: 1 },
  seed: 1,
  start: 0,
  blunt: [false, false],
  nodes: [
    { x: 0, y: 0, inX: 0, inY: 0, outX: 0, outY: 0, pressure: 1, width: 1 },
    { x: 20, y: 10, inX: 0, inY: 0, outX: 0, outY: 0, pressure: 1, width: 1 },
  ],
});

describe("an object with symmetry", () => {
  it("keeps the original first and gives each copy its own id", () => {
    const s = createSymmetry("quadrant", canvas);
    const all = withSymmetry(stroke(), s);
    expect(all).toHaveLength(4);
    expect(all[0]!.id).toBe("s1");
    expect(new Set(all.map((o) => o.id)).size).toBe(4);
    // The artwork itself is untouched: only the transform differs.
    const first = all[0]!;
    expect(first.type).toBe("stroke");
    expect(all.every((o) => o.type === "stroke" && first.type === "stroke" && o.nodes === first.nodes)).toBe(true);
  });

  it("is left alone when the canvas has none", () => {
    const one = stroke();
    expect(withSymmetry(one, null)).toEqual([one]);
  });

  it("previews as one group, which is never part of the document", () => {
    const s = createSymmetry("vertical", canvas);
    const preview = symmetryPreview(stroke(), s);
    expect(preview.object.type).toBe("group");
    expect(preview.object.type === "group" && preview.object.children).toHaveLength(2);
    expect(symmetryPreview(stroke(), null).object.type).toBe("stroke");
  });
});

describe("the lines on screen", () => {
  const view = { x: 0, y: 0, zoom: 1 };
  const size = { width: 400, height: 300 };

  it("draws one line for a mirror and two for a quadrant", () => {
    expect(symmetryLines(createSymmetry("vertical", canvas), view, size)).toHaveLength(1);
    expect(symmetryLines(createSymmetry("quadrant", canvas), view, size)).toHaveLength(2);
  });

  it("draws one line for each way round, which is half as many as the copies", () => {
    const s = { ...createSymmetry("radial", canvas), ways: 8 };
    expect(symmetryLines(s, view, size)).toHaveLength(8);
  });
});

describe("taking hold of the centre", () => {
  it("finds it near the pointer and nowhere else", () => {
    const c = { ...createCanvas(400, 300), symmetry: createSymmetry("vertical", canvas) };
    expect(symmetryAt(c, { x: 201, y: 149 }, 4)).toBe(true);
    expect(symmetryAt(c, { x: 50, y: 50 }, 4)).toBe(false);
    expect(symmetryAt({ ...c, symmetry: null }, { x: 200, y: 150 }, 4)).toBe(false);
  });
});

describe("drawing a shape with symmetry on", () => {
  it("adds the copies in the same undo step, and selects them all", () => {
    const { doc, ctx, objects, id } = setup();
    ctx.edit(setSymmetry(createSymmetry("vertical", { width: 400, height: 300 })));
    const tool = createTool("rect");
    tool.down(ctx, pointerAt(20, 20));
    tool.move(ctx, pointerAt(80, 60));
    tool.up(ctx, pointerAt(80, 60));
    expect(objects()).toHaveLength(2);
    expect(ctx.selection()).toHaveLength(2);
    expect(doc.undoLabel(id)).toBe("Draw Rectangle");
    doc.undo(id);
    // One step takes both away.
    expect(objects()).toHaveLength(0);
  });

  it("mirrors a stroke drawn with the brush, as separate strokes", () => {
    const { ctx, objects } = setup();
    ctx.edit(setSymmetry(createSymmetry("quadrant", { width: 400, height: 300 })));
    const tool = createTool("brush");
    tool.down(ctx, pointerAt(40, 40, { time: 0 }));
    tool.move(ctx, pointerAt(60, 50, { time: 16 }));
    expect(tool.overlay().live?.object.type).toBe("group");
    tool.up(ctx, pointerAt(80, 60, { time: 32 }));
    expect(objects()).toHaveLength(4);
    expect(objects().every((o) => o.type === "stroke")).toBe(true);
  });
});

describe("editing one copy of a set", () => {
  const vertical = createSymmetry("vertical", { width: 400, height: 300 });
  /** A rectangle and its mirror image, drawn with the vertical symmetry on. */
  const drawn = () => {
    const parts = setup();
    parts.ctx.edit(setSymmetry(vertical));
    const tool = createTool("rect");
    tool.down(parts.ctx, pointerAt(20, 20));
    tool.move(parts.ctx, pointerAt(80, 60));
    tool.up(parts.ctx, pointerAt(80, 60));
    return parts;
  };
  const pair = (objects: () => KnownObject[]) => [objects()[0]!, objects()[1]!] as const;
  const mirrors = (objects: () => KnownObject[]) => {
    const [a, b] = pair(objects);
    expect(b.transform).toEqual(multiply(symmetryMatrices(vertical)[0]!, a.transform));
  };

  it("moves the other copy the other way", () => {
    const { ctx, objects } = drawn();
    const [a, b] = pair(objects);
    const was = boundsOf(b, IDENTITY);
    ctx.edit(moveObjects([{ id: a.id, parent: IDENTITY }], 12, 5));
    mirrors(objects);
    const now = boundsOf(objects()[1]!, IDENTITY);
    expect(now.x - was.x).toBeCloseTo(-12);
    expect(now.y - was.y).toBeCloseTo(5);
  });

  it("makes the same change to the artwork itself", () => {
    const { ctx, objects } = drawn();
    const [a] = pair(objects);
    ctx.edit(changeObject("Colour", a.id, (o) => void ("fill" in o && (o.fill = "#00ff00"))));
    const [, b] = pair(objects);
    expect(b.type === "rect" && b.fill).toBe("#00ff00");
  });

  it("undoes as one step", () => {
    const { ctx, objects, doc, id } = drawn();
    const [a] = pair(objects);
    ctx.edit(moveObjects([{ id: a.id, parent: IDENTITY }], 12, 5));
    const was = boundsOf(objects()[1]!, IDENTITY);
    doc.undo(id);
    expect(boundsOf(objects()[1]!, IDENTITY).x - was.x).toBeCloseTo(12);
  });

  it("leaves each copy its own name and whether it is hidden", () => {
    const { ctx, objects } = drawn();
    const [a, b] = pair(objects);
    ctx.edit(changeObject("Rename", b.id, (o) => void (o.name = "Left")));
    ctx.edit(changeObject("Hide", b.id, (o) => void (o.visible = false)));
    ctx.edit(moveObjects([{ id: a.id, parent: IDENTITY }], 12, 5));
    const after = objects()[1]!;
    expect([after.name, after.visible, objects()[0]!.visible]).toEqual(["Left", false, true]);
  });

  it("stops following once the symmetry has moved", () => {
    const { ctx, objects } = drawn();
    ctx.edit(moveSymmetry(120, 90));
    const [a] = pair(objects);
    const was = boundsOf(objects()[1]!, IDENTITY);
    ctx.edit(moveObjects([{ id: a.id, parent: IDENTITY }], 12, 5));
    expect(boundsOf(objects()[1]!, IDENTITY)).toEqual(was);
  });

  it("leaves a set alone when the whole of it is edited at once", () => {
    const { ctx, objects } = drawn();
    const [a, b] = pair(objects);
    const was = boundsOf(b, IDENTITY);
    ctx.edit(
      moveObjects(
        [a, b].map((o) => ({ id: o.id, parent: IDENTITY })),
        12,
        5,
      ),
    );
    expect(boundsOf(objects()[1]!, IDENTITY).x - was.x).toBeCloseTo(12);
  });

  it("follows a copy that has become an outline", () => {
    const { ctx, objects } = drawn();
    const [a] = pair(objects);
    const outline = toPathShape(a as Editable);
    ctx.edit(replaceObject("Edit Points", { ...outline, nodes: outline.nodes.slice(0, 3) }));
    const [first, second] = pair(objects);
    expect([first.type, second.type]).toEqual(["path", "path"]);
    expect(second.type === "path" && second.nodes).toHaveLength(3);
    mirrors(objects);
  });

  it("carries on with what is left after one copy is deleted", () => {
    const { ctx, objects } = drawn();
    const [a, b] = pair(objects);
    ctx.edit(deleteObjects([b.id]));
    ctx.edit(moveObjects([{ id: a.id, parent: IDENTITY }], 12, 5));
    expect(objects()).toHaveLength(1);
  });
});
