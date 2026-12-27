import { apply, multiply, type Matrix } from "@kinda-sketchy/geometry";
import { expect, it } from "vitest";
import {
  addObject,
  boundsOf,
  deleteGroup,
  moveGroup,
  placeCanvas,
  renameGroup,
  setCanvasGroup,
  createCanvas,
  deleteObjects,
  findObject,
  groupObjects,
  moveObject,
  moveObjects,
  reorderObject,
  resizeCanvas,
  ungroup,
  type Canvas,
  type Group,
  type Project,
  type Rectangle,
} from "./index";
import { applyEdit, redoStep, startHistory, undoStep, type Edit } from "./history";

const rect = (id: string, x = 0, y = 0): Rectangle => ({
  type: "rect",
  id,
  transform: [1, 0, 0, 1, x, y],
  opacity: 1,
  visible: true,
  locked: false,
  width: 10,
  height: 10,
  radius: 0,
  fill: "#ff0000",
  stroke: null,
  strokeWidth: 1,
});
const GROUP = { type: "group", visible: true, locked: false, opacity: 1 } as const;

function canvasWith(...ids: string[]) {
  let canvas: Canvas = createCanvas(100, 100);
  const run = (edit: Edit<Canvas>) => (canvas = applyEdit(startHistory(canvas), edit, 1).value);
  ids.forEach((id, i) => run(addObject(canvas.layers[0]!.id, rect(id, i * 20))));
  const order = () => canvas.layers[0]!.objects.map((o) => o.id);
  return { run, order, get: () => canvas };
}

it("resizes the canvas and leaves the artwork where it is", () => {
  const { run, get } = canvasWith("a", "b");
  run(resizeCanvas(640, 480));
  expect(get()).toMatchObject({ width: 640, height: 480 });
  expect(findObject(get(), "b")!.object.transform).toEqual([1, 0, 0, 1, 20, 0]);
});

it("names each drawing step after its shape", () => {
  expect(addObject("l", rect("a")).label).toBe("Draw Rectangle");
});

it("moves objects by the same distance on screen, whatever groups they are in", () => {
  const { run, get } = canvasWith("a", "b");
  const turned: Matrix = [0, 2, -2, 0, 50, 50];
  run(groupObjects(["b"], { ...GROUP, id: "g", transform: turned }));
  const before = [findObject(get(), "a")!, findObject(get(), "b")!];
  run(
    moveObjects(
      before.map((f) => ({ id: f.object.id, parent: multiply(f.matrix, invertOwn(f)) })),
      7,
      -3,
    ),
  );
  for (const f of before) {
    const now = findObject(get(), f.object.id)!;
    const [was, is] = [apply(f.matrix, { x: 1, y: 1 }), apply(now.matrix, { x: 1, y: 1 })];
    expect(is.x - was.x).toBeCloseTo(7);
    expect(is.y - was.y).toBeCloseTo(-3);
  }
});

/** The parent's transform: the object's full matrix without its own. */
function invertOwn(f: NonNullable<ReturnType<typeof findObject>>): Matrix {
  const [a, b, c, d, e, g] = f.object.transform;
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * g - d * e) / det, (b * e - a * g) / det];
}

it("groups where the top object was, and ungroups without moving anything", () => {
  const { run, order, get } = canvasWith("a", "b", "c", "d");
  run(groupObjects(["b", "d"], { ...GROUP, id: "g", transform: [2, 0, 0, 2, 5, 5] }));
  expect(order()).toEqual(["a", "c", "g"]);
  const before = boundsOf(findObject(get(), "d")!.object, findObject(get(), "g")!.matrix);
  run(ungroup("g"));
  expect(order()).toEqual(["a", "c", "b", "d"]);
  expect(boundsOf(findObject(get(), "d")!.object)).toEqual(before);
});

it("reorders within the same list and deletes from anywhere", () => {
  const { run, order } = canvasWith("a", "b", "c");
  run(reorderObject("a", "front"));
  expect(order()).toEqual(["b", "c", "a"]);
  run(reorderObject("a", "forward"));
  expect(order()).toEqual(["b", "c", "a"]);
  run(reorderObject("c", "back"));
  expect(order()).toEqual(["c", "b", "a"]);
  run(groupObjects(["b"], { ...GROUP, id: "g", transform: [1, 0, 0, 1, 0, 0] }));
  run(deleteObjects(["b"]));
  expect(order()).toEqual(["c", "g", "a"]);
});

it("moves an object to a place in its own list, and nowhere else", () => {
  const { run, order, get } = canvasWith("a", "b", "c", "d");
  run(moveObject("d", 1));
  expect(order()).toEqual(["a", "d", "b", "c"]);
  run(moveObject("a", 3));
  expect(order()).toEqual(["d", "b", "c", "a"]);
  // A place outside the list leaves the order alone.
  run(moveObject("a", 4));
  run(moveObject("a", -1));
  expect(order()).toEqual(["d", "b", "c", "a"]);
  // Inside a group, the places are the group's own.
  run(groupObjects(["b", "c"], { ...GROUP, id: "g", transform: [1, 0, 0, 1, 0, 0] }));
  run(moveObject("c", 0));
  expect(order()).toEqual(["d", "g", "a"]);
  expect((findObject(get(), "g")!.object as Group).children.map((o) => o.id)).toEqual(["c", "b"]);
});

it("refuses to group objects from different places", () => {
  const { run } = canvasWith("a", "b");
  run(groupObjects(["b"], { ...GROUP, id: "g", transform: [1, 0, 0, 1, 0, 0] }));
  expect(() => run(groupObjects(["a", "b"], { ...GROUP, id: "h", transform: [1, 0, 0, 1, 0, 0] }))).toThrow(
    "same group",
  );
});

it("deletes many objects at once, in and out of groups, keeping the order of the rest", () => {
  const { run, order, get } = canvasWith("a", "b", "c", "d", "e");
  run(groupObjects(["b", "c"], { ...GROUP, id: "g", transform: [1, 0, 0, 1, 0, 0] }));
  run(deleteObjects(["e", "b", "a"]));
  expect(order()).toEqual(["g", "d"]);
  expect(findObject(get(), "b")).toBeNull();
  expect(findObject(get(), "c")!.groups.map((g) => g.id)).toEqual(["g"]);
  expect(() => run(deleteObjects(["d", "gone"]))).toThrow("gone");
  expect(order()).toEqual(["g", "d"]);
});

it("finds objects where an earlier part of the same edit left them", () => {
  const { run, order } = canvasWith("a", "b", "c");
  const steps = [reorderObject("a", "front"), reorderObject("b", "front"), deleteObjects(["c"])];
  run({ label: "Together", change: (c) => steps.forEach((s) => s.change(c)) });
  expect(order()).toEqual(["a", "b"]);
});

it("keeps a long drag as small as one move, and undoes it to where it began", () => {
  const { get } = canvasWith("a", "b");
  const place = { id: "a", parent: [1, 0, 0, 1, 0, 0] as Matrix };
  let h = startHistory(get());
  for (let i = 0; i < 50; i++) h = applyEdit(h, moveObjects([place], 1, 2), i, "drag");
  expect(h.past).toHaveLength(1);
  const small = applyEdit(startHistory(get()), moveObjects([place], 1, 2), 1).past[0]!;
  expect(h.past[0]!.patches).toHaveLength(small.patches.length);
  expect(findObject(h.value, "a")!.matrix.slice(4)).toEqual([50, 100]);
  const undone = undoStep(h);
  expect(undone.value).toEqual(get());
  expect(redoStep(undone).value).toEqual(h.value);
  // Moving something else in the same gesture still keeps both.
  const both = applyEdit(h, moveObjects([{ ...place, id: "b" }], 1, 1), 51, "drag");
  expect(undoStep(both).value).toEqual(get());
});

/** A project listing canvases A to D, with the groups given. */
const projectWith = (groups: { id: string; name: string }[], of: Record<string, string> = {}) => {
  let project: Project = {
    id: "p1",
    name: "Forest",
    colorSpace: "srgb",
    groups,
    canvases: ["A", "B", "C", "D"].map((name) => ({
      id: name.toLowerCase(),
      name,
      ...(of[name] ? { group: of[name] } : {}),
    })),
    palettes: [],
  };
  return {
    run: (edit: Edit<Project>) => void (project = applyEdit(startHistory(project), edit, 1).value),
    rows: () => project.canvases.map((c) => `${c.name}${c.group ? `:${c.group}` : ""}`),
    groups: () => project.groups.map((g) => g.name),
  };
};

it("moves a canvas into a group, beside the ones already in it", () => {
  const p = projectWith([{ id: "g1", name: "Wren" }], { B: "g1" });
  p.run(setCanvasGroup("d", "g1"));
  expect(p.rows()).toEqual(["A", "B:g1", "D:g1", "C"]);
  // Already there: nothing moves.
  p.run(setCanvasGroup("d", "g1"));
  expect(p.rows()).toEqual(["A", "B:g1", "D:g1", "C"]);
  p.run(setCanvasGroup("b", undefined));
  expect(p.rows()).toEqual(["A", "D:g1", "C", "B"]);
});

it("places a canvas before another, taking that one's group", () => {
  const p = projectWith([{ id: "g1", name: "Wren" }], { C: "g1", D: "g1" });
  p.run(placeCanvas("a", "d", "g1"));
  expect(p.rows()).toEqual(["B", "C:g1", "A:g1", "D:g1"]);
  // Null puts it last in the group.
  p.run(placeCanvas("c", null, "g1"));
  expect(p.rows()).toEqual(["B", "A:g1", "D:g1", "C:g1"]);
});

it("keeps the canvases of a group that is deleted, in no group", () => {
  const p = projectWith(
    [
      { id: "g1", name: "Wren" },
      { id: "g2", name: "Forest Path" },
    ],
    { A: "g1", B: "g2", C: "g1" },
  );
  p.run(moveGroup("g2", 0));
  expect(p.groups()).toEqual(["Forest Path", "Wren"]);
  p.run(renameGroup("g1", "Wren the Hunter"));
  expect(p.groups()).toEqual(["Forest Path", "Wren the Hunter"]);
  p.run(deleteGroup("g1"));
  expect(p.groups()).toEqual(["Forest Path"]);
  expect(p.rows()).toEqual(["A", "B:g2", "C", "D"]);
});
