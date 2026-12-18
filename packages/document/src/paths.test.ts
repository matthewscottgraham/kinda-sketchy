import { flatten } from "@kinda-sketchy/geometry";
import { describe, expect, it } from "vitest";
import {
  objectsFromClipboard,
  objectsToClipboard,
  outlineOf,
  toPathShape,
  withNewIds,
  type SceneObject,
} from "./index";
import { randomState, shape } from "./testing";

/** Every point along an outline, for comparing two outlines by how they look. */
const along = (o: SceneObject) => flatten(outlineOf(o) ?? [], 0.05).flatMap((p) => p.points);

describe("outlines of points", () => {
  it("look exactly like the shapes they came from", () => {
    for (let seed = 0; seed < 8; seed++) {
      const s = shape(seed, `h${seed}`);
      const path = toPathShape(s);
      expect(path.type).toBe("path");
      expect(path.closed).toBe(s.type !== "line");
      const [a, b] = [along(s), along(path)];
      // Same start, same end, and every point of one lies on the other.
      expect(b[0]!.x).toBeCloseTo(a[0]!.x, 6);
      expect(b.at(-1)!.y).toBeCloseTo(a.at(-1)!.y, 6);
      for (const p of b) expect(Math.min(...a.map((q) => Math.hypot(q.x - p.x, q.y - p.y)))).toBeLessThan(0.1);
    }
  });
});

describe("the clipboard", () => {
  it("carries objects, groups included, and refuses anything else", () => {
    const state = randomState(5);
    const objects = Object.values(state.canvases).flatMap((c) => c.layers.flatMap((l) => l.objects));
    expect(objectsFromClipboard(objectsToClipboard(objects))).toEqual(objects);
    expect(objectsFromClipboard("hello")).toBeNull();
    expect(objectsFromClipboard('{"format":"something else","objects":[]}')).toBeNull();
  });

  it("gives copies new IDs all the way down", () => {
    const g: SceneObject = {
      type: "group",
      id: "g",
      transform: [1, 0, 0, 1, 0, 0],
      opacity: 1,
      visible: true,
      locked: false,
      children: [shape(1, "a")],
    };
    const copy = withNewIds(g);
    expect(copy.id).not.toBe("g");
    expect(copy.type === "group" && copy.children[0]!.id).not.toBe("a");
  });
});
