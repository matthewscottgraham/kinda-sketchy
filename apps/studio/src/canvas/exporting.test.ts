import { createCanvas, createLayer, createRegion, type Canvas, type Rectangle } from "@kinda-sketchy/document";
import { checkIndex, decodePng } from "@kinda-sketchy/exchange";
import { loadCanvasKit } from "@kinda-sketchy/render/testing";
import type { CanvasKit } from "canvaskit-wasm";
import { beforeAll, describe, expect, it } from "vitest";
import { createMemoryStorage } from "../project/memoryStorage";
import { exportCanvas, exportProject } from "./exporting";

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

describe("exporting a whole project", () => {
  const empty = (): Canvas => ({ ...createCanvas(20, 20), background: null, layers: [createLayer("Empty")] });

  async function project(stopped = () => false) {
    const storage = createMemoryStorage();
    await storage.create("Game");
    const canvases = [
      { canvas: hero(), name: "Portraits", group: { id: "g1", name: "Wren" } },
      { canvas: hero(), name: "Walk", group: { id: "g1", name: "Wren" } },
      { canvas: hero(), name: "Icons" },
      // Nothing drawn and no regions still exports the canvas itself; one with no assets at all is left out.
      { canvas: { ...empty(), regions: [], export: { profile: "images", kinds: [] } }, name: "Notes" },
    ];
    const outcome = await exportProject({
      kit,
      storage,
      project: { id: "p1", name: "Game" },
      canvases,
      now: "2026-12-27T10:04:00Z",
      progress: () => {},
      stopped,
    });
    const folder = "/Game/exports/Game";
    return { storage, outcome, at: (path: string) => storage.exported.get(path ? `${folder}/${path}` : folder) };
  }

  it("writes a package for each canvas, under its group, with an index naming them", async () => {
    const { outcome, at } = await project();
    expect(outcome).toMatchObject({ packages: 3, written: 6, left: ["Notes"] });
    expect([...at("Wren/Portraits")!.keys()].sort()).toEqual(["Left.png", "Right.png", "export.json"]);
    expect(at("Wren/Walk")).toBeTruthy();
    expect(at("Icons")).toBeTruthy();
    expect(at("Notes")).toBeUndefined();
    const index = JSON.parse(new TextDecoder().decode(at("")!.get("export.json")!));
    expect(checkIndex(index, ["Wren/Portraits", "Wren/Walk", "Icons"])).toEqual([]);
    expect(index.packages.map((p: { path: string }) => p.path)).toEqual(["Wren/Portraits", "Wren/Walk", "Icons"]);
    // Each package says which group it came from, so it also stands on its own.
    const manifest = JSON.parse(new TextDecoder().decode(at("Wren/Walk")!.get("export.json")!));
    expect(manifest.group).toEqual({ id: "g1", name: "Wren" });
  });

  it("takes away a package the index no longer names", async () => {
    const { storage, at } = await project();
    expect(at("Icons")).toBeTruthy();
    await exportProject({
      kit,
      storage,
      project: { id: "p1", name: "Game" },
      canvases: [{ canvas: hero(), name: "Portraits", group: { id: "g1", name: "Wren" } }],
      now: "2026-12-27T10:05:00Z",
      progress: () => {},
      stopped: () => false,
    });
    expect(storage.exported.get("/Game/exports/Game/Icons")).toBeUndefined();
    expect(storage.exported.get("/Game/exports/Game/Wren/Portraits")).toBeTruthy();
  });

  it("writes no index when it is stopped, so the folder still names what is there", async () => {
    const { outcome, at } = await project(() => true);
    expect(outcome).toBeNull();
    expect(at("")).toBeUndefined();
  });
});
