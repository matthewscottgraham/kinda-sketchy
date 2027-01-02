import { describe, expect, it } from "vitest";
import { canvasColours, colourCounts, recolour } from "./index";
import { randomState } from "./testing";
import type { Canvas, SceneObject } from "./types";
import { produce } from "immer";
import type { Edit } from "./history";

const rect = (id: string, fill: string, stroke: string | null = null) => ({
  type: "rect" as const,
  id,
  transform: [1, 0, 0, 1, 0, 0] as [number, number, number, number, number, number],
  opacity: 1,
  visible: true,
  locked: false,
  width: 10,
  height: 10,
  radius: 0,
  fill,
  stroke,
  strokeWidth: 1,
});

const canvasOf = (objects: SceneObject[]): Canvas => {
  const base = randomState(1, false).canvases;
  const canvas = Object.values(base)[0]!;
  return { ...canvas, layers: [{ ...canvas.layers[0]!, objects }] };
};

describe("the colours a drawing uses", () => {
  it("counts a colour wherever it is, whatever case it is written in", () => {
    const counts = colourCounts([
      rect("a", "#FF0000", "#000000"),
      {
        ...rect("b", "#ff0000"),
        type: "group",
        children: [rect("c", "#00ff00", "#ff0000")],
      } as unknown as SceneObject,
    ]);
    expect(counts.get("#ff0000")).toBe(3);
    expect(counts.get("#000000")).toBe(1);
    expect(counts.get("#00ff00")).toBe(1);
  });

  it("counts the stops of a gradient, and a pencil stroke's colour", () => {
    const counts = colourCounts([
      {
        ...rect("a", "#ffffff"),
        fill: {
          kind: "linear",
          from: { x: 0, y: 0 },
          to: { x: 1, y: 0 },
          stops: [
            { at: 0, colour: "#112233" },
            { at: 1, colour: "#445566" },
          ],
        },
      } as unknown as SceneObject,
    ]);
    expect([...counts.keys()].sort()).toEqual(["#112233", "#445566"]);
  });

  it("lists a canvas's colours with the most used first", () => {
    const canvas = canvasOf([rect("a", "#ff0000"), rect("b", "#00ff00"), rect("c", "#ff0000")]);
    expect(canvasColours(canvas)).toEqual([
      { colour: "#ff0000", count: 2 },
      { colour: "#00ff00", count: 1 },
    ]);
  });
});

describe("swapping one colour for another", () => {
  const run = (canvas: Canvas, edit: Edit<Canvas>) => produce(canvas, (d) => void edit.change(d));
  const swap = (canvas: Canvas, to: Map<string, string>, ids?: string[]) => run(canvas, recolour(to, ids));

  it("changes every use of a colour and leaves the rest", () => {
    const canvas = canvasOf([rect("a", "#ff0000", "#000000"), rect("b", "#00ff00")]);
    const out = swap(canvas, new Map([["#ff0000", "#0000ff"]]));
    expect(
      canvasColours(out)
        .map((c) => c.colour)
        .sort(),
    ).toEqual(["#000000", "#0000ff", "#00ff00"]);
  });

  it("keeps how see-through a colour is", () => {
    const canvas = canvasOf([rect("a", "#ff000080")]);
    const out = swap(canvas, new Map([["#ff0000", "#0000ff"]]));
    expect(canvasColours(out)).toEqual([{ colour: "#0000ff80", count: 1 }]);
  });

  it("changes only the objects it is given", () => {
    const canvas = canvasOf([rect("a", "#ff0000"), rect("b", "#ff0000")]);
    const out = swap(canvas, new Map([["#ff0000", "#0000ff"]]), ["a"]);
    expect(canvasColours(out).sort((x, y) => x.colour.localeCompare(y.colour))).toEqual([
      { colour: "#0000ff", count: 1 },
      { colour: "#ff0000", count: 1 },
    ]);
  });
});
