import { apply, multiply, type Matrix } from "@kinda-sketchy/geometry";
import { expect, it } from "vitest";
import {
  addObject,
  boundsOf,
  createCanvas,
  deleteObjects,
  findObject,
  groupObjects,
  moveObjects,
  reorderObject,
  ungroup,
  type Canvas,
  type Rectangle,
} from "./index";
import { applyEdit, startHistory, type Edit } from "./history";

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

it("refuses to group objects from different places", () => {
  const { run } = canvasWith("a", "b");
  run(groupObjects(["b"], { ...GROUP, id: "g", transform: [1, 0, 0, 1, 0, 0] }));
  expect(() => run(groupObjects(["a", "b"], { ...GROUP, id: "h", transform: [1, 0, 0, 1, 0, 0] }))).toThrow(
    "same group",
  );
});
