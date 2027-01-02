import { createCanvas, type Canvas } from "@kinda-sketchy/document";
import { describe, expect, it } from "vitest";
import { selectionMeasure } from "./measures";

const canvas = (): Canvas => {
  const base = createCanvas(400, 400);
  return {
    ...base,
    layers: [
      {
        ...base.layers[0]!,
        objects: [
          {
            type: "rect",
            id: "r1",
            transform: [1, 0, 0, 1, 20, 30],
            opacity: 1,
            visible: true,
            locked: false,
            width: 60,
            height: 40,
            radius: 0,
            fill: "#000000",
            stroke: null,
            strokeWidth: 0,
          },
        ],
      },
    ],
  };
};

describe("the selection's size", () => {
  it("is shown at the far corner of what is selected", () => {
    const [measure] = selectionMeasure(canvas(), ["r1"]);
    expect(measure?.text).toBe("60 × 40");
    expect(measure?.at.x).toBeCloseTo(80, 6);
    expect(measure?.at.y).toBeCloseTo(70, 6);
  });

  it("is nothing at all when nothing is selected", () => {
    expect(selectionMeasure(canvas(), [])).toEqual([]);
  });
});
