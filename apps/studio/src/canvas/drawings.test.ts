import { createCanvas, type Canvas, type KnownObject } from "@kinda-sketchy/document";
import { produce } from "immer";
import { describe, expect, it } from "vitest";
import { placeDrawing } from "./drawings";

const rect = (id: string): KnownObject => ({
  type: "rect",
  id,
  transform: [1, 0, 0, 1, 10, 20],
  opacity: 1,
  visible: true,
  locked: false,
  fill: "#000000",
  stroke: null,
  strokeWidth: 1,
  width: 4,
  height: 4,
  radius: 0,
});

const apply = (canvas: Canvas, edit: ReturnType<typeof placeDrawing>["edit"]) =>
  produce(canvas, (c) => void edit.change(c));

describe("placing an imported drawing", () => {
  it("puts it on a layer of its own on top, named after the file", () => {
    const canvas = createCanvas(1000, 500);
    const { edit, ids, layer } = placeDrawing(canvas, "Hero", { width: 100, height: 50, objects: [rect("a")] });
    const after = apply(canvas, edit);
    expect(after.layers.map((l) => l.name)).toEqual([canvas.layers[0]!.name, "Hero"]);
    expect(after.layers[1]!.id).toBe(layer);
    const [placed] = after.layers[1]!.objects;
    expect(placed!.id).toBe(ids[0]);
    // Its own size, centred: the drawing's corner lands at (450, 225) and the shape sits 10 and 20 into it.
    expect(placed!.type === "rect" && placed!.transform).toEqual([1, 0, 0, 1, 460, 245]);
  });

  it("shrinks a drawing larger than the canvas to fit", () => {
    const canvas = createCanvas(1000, 500);
    const after = apply(canvas, placeDrawing(canvas, "Big", { width: 2000, height: 500, objects: [rect("a")] }).edit);
    const [placed] = after.layers[1]!.objects;
    expect(placed!.type === "rect" && placed!.transform).toEqual([0.45, 0, 0, 0.45, 54.5, 146.5]);
  });

  it("calls it Import SVG in the undo list", () => {
    expect(placeDrawing(createCanvas(10, 10), "A", { width: 1, height: 1, objects: [] }).edit.label).toBe("Import SVG");
  });
});
