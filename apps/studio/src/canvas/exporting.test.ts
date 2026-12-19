import { createCanvas, createLayer, createRegion, type Canvas, type Rectangle } from "@kinda-sketchy/document";
import { decodePng } from "@kinda-sketchy/exchange";
import { loadCanvasKit } from "@kinda-sketchy/render/testing";
import type { CanvasKit } from "canvaskit-wasm";
import { beforeAll, describe, expect, it } from "vitest";
import { createMemoryStorage } from "../project/memoryStorage";
import { exportCanvas } from "./exporting";

let kit: CanvasKit;
beforeAll(async () => {
  kit = await loadCanvasKit();
});

const square = (id: string, x: number, fill: string): Rectangle => ({
  type: "rect",
  id,
  transform: [1, 0, 0, 1, x, 10],
  opacity: 1,
  visible: true,
  locked: false,
  width: 20,
  height: 20,
  radius: 0,
  fill,
  stroke: null,
  strokeWidth: 1,
});

function hero(): Canvas {
  return {
    ...createCanvas(100, 50),
    background: null,
    layers: [{ ...createLayer("Body"), objects: [square("a", 10, "#ff0000"), square("b", 60, "#0000ff")] }],
    regions: [
      { ...createRegion("Left", { x: 0, y: 0, width: 50, height: 50 }), trim: true, pivot: { x: 20, y: 30 } },
      createRegion("Right", { x: 50, y: 0, width: 50, height: 50 }),
    ],
  };
}

async function setup() {
  const storage = createMemoryStorage();
  await storage.create("Game");
  const run = (canvas = hero(), stopped = () => false) =>
    exportCanvas({
      kit,
      storage,
      project: { id: "p1", name: "Game" },
      canvasName: "Hero / Walk",
      canvas,
      progress: () => {},
      stopped,
    });
  return { storage, run, folder: () => storage.exported.get("/Game/exports/Hero - Walk") };
}

describe("exporting a canvas", () => {
  it("writes each region as a PNG with a list of where each image sits", async () => {
    const { run, folder } = await setup();
    expect(await run()).toEqual({ written: 2, pictures: 2, skipped: 0 });
    const files = folder()!;
    expect([...files.keys()].sort()).toEqual(["Left.png", "Right.png", "export.json"]);
    const left = await decodePng(files.get("Left.png")!);
    expect([left.width, left.height]).toEqual([20, 20]);
    expect([...left.pixels.slice(0, 4)]).toEqual([255, 0, 0, 255]);
    const right = await decodePng(files.get("Right.png")!);
    expect([right.width, right.height]).toEqual([50, 50]);
    const list = JSON.parse(new TextDecoder().decode(files.get("export.json")));
    expect(list.assets[0]).toMatchObject({
      texture: "Left.png",
      rect: [0, 0, 20, 20],
      size: [50, 50],
      offset: [10, 10],
      pivot: [20, 30],
    });
  });

  it("packs regions into one atlas picture with the Sprites profile", async () => {
    const { run, folder } = await setup();
    expect(await run({ ...hero(), export: { profile: "sprites" } })).toEqual({ written: 2, pictures: 1, skipped: 0 });
    const files = folder()!;
    expect([...files.keys()].sort()).toEqual(["Hero - Walk-1.png", "export.json"]);
    const list = JSON.parse(new TextDecoder().decode(files.get("export.json")));
    expect(list).toMatchObject({ version: 2, profile: "sprites", textures: [{ file: "Hero - Walk-1.png" }] });
    const page = await decodePng(files.get("Hero - Walk-1.png")!);
    const left = list.assets.find((a: { name: string }) => a.name === "Left");
    const at = (left.rect[1] * page.width + left.rect[0]) * 4;
    expect([...page.pixels.slice(at, at + 4)]).toEqual([255, 0, 0, 255]);
  });

  it("writes the same bytes when exported again", async () => {
    const { run, folder } = await setup();
    const canvas = hero();
    await run(canvas);
    const first = new Map(folder());
    await run(canvas);
    expect(folder()).toEqual(first);
  });

  it("leaves the last export as it was when writing fails or is stopped", async () => {
    const { storage, run, folder } = await setup();
    await run();
    const before = new Map(folder());
    const changed: Canvas = { ...hero(), regions: [createRegion("Other", { x: 0, y: 0, width: 10, height: 10 })] };
    storage.failExportWith = "The disk is full.";
    await expect(run(changed)).rejects.toBe("The disk is full.");
    expect(folder()).toEqual(before);
    storage.failExportWith = null;
    expect(await run(changed, () => true)).toBeNull();
    expect(folder()).toEqual(before);
  });

  it("never exports references", async () => {
    const { run, folder } = await setup();
    const canvas = hero();
    const withPicture: Canvas = {
      ...canvas,
      layers: [
        {
          ...createLayer("Refs"),
          objects: [
            {
              type: "reference",
              id: "r",
              file: "x--0.png",
              width: 100,
              height: 50,
              transform: [1, 0, 0, 1, 0, 0],
              opacity: 1,
              visible: true,
              locked: false,
            },
          ],
        },
        ...canvas.layers,
      ],
    };
    await run(canvas);
    const without = new Map(folder());
    await run(withPicture);
    expect(folder()).toEqual(without);
  });
});
