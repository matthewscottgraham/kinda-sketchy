import { createCanvas, type Canvas } from "@kinda-sketchy/document";
import { produce } from "immer";
import { describe, expect, it } from "vitest";
import { createMemoryStorage } from "../project/memoryStorage";
import { placeReferences, REFERENCE_LAYER } from "./references";

const apply = (canvas: Canvas, edit: ReturnType<typeof placeReferences>["edit"]) =>
  produce(canvas, (c) => void edit.change(c));

describe("placing references", () => {
  it("puts them in a references layer at the bottom, shrunk to fit and centred", () => {
    const canvas = createCanvas(1000, 500);
    const { edit, ids } = placeReferences(canvas, [{ file: "a--1.png", name: "a", width: 2000, height: 500 }]);
    const after = apply(canvas, edit);
    expect(after.layers.map((l) => l.name)).toEqual([REFERENCE_LAYER, canvas.layers[0]!.name]);
    const [placed] = after.layers[0]!.objects;
    expect(placed).toMatchObject({ type: "reference", id: ids[0], file: "a--1.png", width: 2000, height: 500 });
    // 90% of the canvas width, in the middle.
    expect(placed!.type === "reference" && placed!.transform).toEqual([0.45, 0, 0, 0.45, 50, 137.5]);
  });

  it("keeps small pictures at their own size and reuses the layer", () => {
    const first = apply(
      createCanvas(1000, 500),
      placeReferences(createCanvas(1000, 500), [{ file: "a--1.png", name: "a", width: 100, height: 100 }]).edit,
    );
    const second = apply(
      first,
      placeReferences(first, [{ file: "b--2.jpg", name: "b", width: 100, height: 100 }]).edit,
    );
    expect(second.layers).toHaveLength(2);
    expect(second.layers[0]!.objects.map((o) => o.type === "reference" && o.transform[0])).toEqual([1, 1]);
  });
});

describe("importing references into a project in memory", () => {
  it("names pictures from their contents and refuses other files", async () => {
    const storage = createMemoryStorage();
    await storage.create("Test");
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    storage.queued.push({ name: "Walk Cycle (v2).png", data: png }, { name: "copy.png", data: png });
    const [a, b] = await storage.importReferences();
    expect(a!.file).toMatch(/^walk-cycle-v2--[0-9a-f]{16}\.png$/);
    expect(a!.name).toBe("Walk Cycle (v2)");
    expect(b!.file.split("--")[1]).toBe(a!.file.split("--")[1]);
    expect(await storage.readReference(a!.file)).toEqual(png);
    storage.queued.push({ name: "notes.txt", data: new Uint8Array([104, 105]) });
    await expect(storage.importReferences()).rejects.toMatch(/not a PNG or JPEG/);
  });
});
