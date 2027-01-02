import { describe, expect, it } from "vitest";
import {
  createCanvas,
  createLayer,
  createRegion,
  regionRows,
  type Canvas,
  type Group,
  type KnownObject,
  type Rectangle,
} from "@kinda-sketchy/document";
import { IDENTITY } from "@kinda-sketchy/geometry";
import {
  buildAtlas,
  buildIndex,
  checkIndex,
  checkManifest,
  crop,
  decodePng,
  encodePng,
  fillPattern,
  manifestText,
  pack,
  paintedBox,
  indexText,
  planExport,
  planFolder,
  resolveExport,
  runExport,
  safeName,
  scopeCanvas,
  settingsFor,
  uniqueNames,
  type ExportIndex,
  type ExportManifest,
  type FolderCanvas,
} from "./index";
import { fakeJob } from "./testing";

const square = (id: string, x: number, y: number): Rectangle => ({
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
  strokeWidth: 0,
});

describe("PNG", () => {
  const pixels = (w: number, h: number, seed: number) =>
    Uint8Array.from({ length: w * h * 4 }, (_, i) => (i * 7919 + seed * 31) % 251);

  it("reads back the same pixels", async () => {
    for (const [w, h] of [
      [1, 1],
      [3, 7],
      [64, 33],
    ] as const) {
      const rgba = pixels(w, h, w + h);
      const back = await decodePng(await encodePng(w, h, rgba));
      expect([back.width, back.height]).toEqual([w, h]);
      expect(back.pixels).toEqual(rgba);
    }
  });

  it("gives the same bytes every time, marked as sRGB", async () => {
    const rgba = pixels(20, 20, 1);
    const a = await encodePng(20, 20, rgba);
    const b = await encodePng(20, 20, rgba);
    expect(a).toEqual(b);
    expect(Array.from(a.subarray(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const text = String.fromCharCode(...a);
    expect(text.indexOf("sRGB")).toBeGreaterThan(text.indexOf("IHDR"));
    expect(text.indexOf("sRGB")).toBeLessThan(text.indexOf("IDAT"));
  });

  it("refuses pixels of the wrong size", async () => {
    await expect(encodePng(2, 2, new Uint8Array(4))).rejects.toThrow("do not match");
  });
});

describe("trimming", () => {
  it("finds the painted box and cuts it out", () => {
    const rgba = new Uint8Array(5 * 4 * 4);
    rgba[(1 * 5 + 2) * 4 + 3] = 255;
    rgba[(2 * 5 + 3) * 4 + 3] = 1;
    const box = paintedBox(5, 4, rgba);
    expect(box).toEqual({ x: 2, y: 1, width: 2, height: 2 });
    const cut = crop(5, rgba, box!);
    expect(cut.length).toBe(16);
    expect(cut[3]).toBe(255);
    expect(cut[15]).toBe(1);
  });

  it("finds nothing in an empty image", () => expect(paintedBox(3, 3, new Uint8Array(36))).toBeNull());
});

describe("names", () => {
  it("makes odd names safe on every system", () => {
    expect(safeName("Walk / 1")).toBe("Walk - 1");
    expect(safeName('a:b*c?"d<e>f|g\\h')).toBe("a-b-c--d-e-f-g-h");
    expect(safeName("  ..hidden.  ")).toBe("hidden");
    expect(safeName("CON")).toBe("CON_");
    expect(safeName("lpt1.png")).toBe("lpt1.png_");
    expect(safeName("")).toBe("image");
    expect(safeName("---")).toBe("image");
    expect(safeName("tab\there")).toBe("tab here");
    expect(safeName("Cafe\u0301")).toBe("Café");
    expect(safeName("x".repeat(300))).toHaveLength(100);
  });

  it("tells apart names that differ only in case", () => {
    expect(uniqueNames(["Hero", "hero", "HERO", "Hero-2", "other"])).toEqual([
      "Hero",
      "hero-2",
      "HERO-3",
      "Hero-2-2",
      "other",
    ]);
  });

  it("leaves the names a row layout gives alone, so the files are the ones expected", () => {
    const { regions } = regionRows(
      [
        { name: "Walk Front", count: 2 },
        { name: "Neutral", count: 1 },
        { name: "Prop 1", count: 1 },
      ],
      64,
      64,
    );
    const names = regions.map((r) => r.name);
    expect(names.map(safeName)).toEqual(names);
    expect(uniqueNames(names.map(safeName))).toEqual(names);
  });

  it("fills in a pattern and keeps unknown words", () => {
    const values = { canvas: "Hero", region: "walk", layer: "ink", tag: "", scale: "2", index: "3" };
    expect(fillPattern("{canvas}-{region}@{scale}x {index} {size}", values)).toBe("Hero-walk@2x 3 {size}");
  });
});

function sample(): Canvas {
  const arm: Group = {
    type: "group",
    id: "arm",
    name: "Arm",
    transform: IDENTITY,
    opacity: 1,
    visible: false,
    locked: false,
    children: [square("hand", 20, 20), { ...square("hidden", 0, 0), visible: false }],
  };
  return {
    ...createCanvas(100, 80),
    layers: [
      { ...createLayer("Back"), id: "back", objects: [square("sky", 0, 0)] },
      { ...createLayer("Body"), id: "body", objects: [arm, square("head", 50, 10)] },
      { ...createLayer("Off"), id: "off", visible: false, objects: [square("ghost", 5, 5)] },
    ],
  };
}

describe("scope", () => {
  it("draws only what is named, even when hidden, and no background", () => {
    const scoped = scopeCanvas(sample(), ["arm", "missing"]);
    expect(scoped.background).toBeNull();
    expect(scoped.layers.map((l) => l.id)).toEqual(["body"]);
    const arm = scoped.layers[0]!.objects[0] as Group;
    expect(arm.visible).toBe(true);
    expect((arm.children as KnownObject[]).map((o) => [o.id, o.visible])).toEqual([
      ["hand", true],
      ["hidden", false],
    ]);
  });

  it("keeps the groups a named object is in", () => {
    const scoped = scopeCanvas(sample(), ["hand"]);
    const arm = scoped.layers[0]!.objects[0] as Group;
    expect(arm.id).toBe("arm");
    expect(arm.children.map((o) => o.id)).toEqual(["hand"]);
  });
});

const PROJECT = { id: "p1", name: "Forest" };
const plan = (canvasName: string, canvas: Canvas) => planExport({ project: PROJECT, canvasName, canvas });

describe("profiles", () => {
  it("fill in what a canvas leaves out, and keep only what differs", () => {
    expect(resolveExport({ profile: "sprites", scale: 2 })).toMatchObject({ atlas: true, scale: 2, padding: 2 });
    expect(resolveExport({ profile: "from the future" })).toMatchObject({ profile: "images", atlas: false });
    const sprites = resolveExport({ profile: "sprites" });
    expect(settingsFor({ ...sprites, scale: 1, padding: 4 })).toEqual({ profile: "sprites", padding: 4 });
    // A setting changed on one profile is kept when choosing another.
    expect(resolveExport({ profile: "images", padding: 4 }).padding).toBe(4);
  });
});

describe("planning", () => {
  it("exports the whole canvas when no region is included, with the canvas's ID", () => {
    const c = {
      ...sample(),
      regions: [{ ...createRegion("Skipped", { x: 0, y: 0, width: 5, height: 5 }), include: false }],
    };
    expect(plan("Hero", c).assets.map((a) => [a.id, a.file, a.regionId, a.box])).toEqual([
      [c.id, "Hero.png", null, { x: 0, y: 0, width: 100, height: 80 }],
    ]);
  });

  it("names images by pattern and makes them different", () => {
    const region = (name: string) => createRegion(name, { x: 0, y: 0, width: 10, height: 10 });
    const c: Canvas = {
      ...sample(),
      regions: [region("Walk/1"), region("walk-1"), region("Idle")],
      export: { profile: "images", scale: 2, pattern: "{canvas} {region}" },
    };
    expect(plan("Hero", c).assets.map((a) => a.file)).toEqual([
      "Hero Walk-1.png",
      "Hero walk-1-2.png",
      "Hero Idle.png",
    ]);
  });

  it("makes one asset for each visible layer, from the top, with IDs that stay the same", () => {
    const region = createRegion("Hero", { x: 0, y: 0, width: 10, height: 10 });
    const c: Canvas = { ...sample(), regions: [region], export: { profile: "images", byLayer: true } };
    expect(plan("C", c).assets.map((a) => [a.id, a.file, a.layer, a.draw.layers.length, a.draw.background])).toEqual([
      [`${region.id}/body`, "Hero-Body.png", "Body", 1, null],
      [`${region.id}/back`, "Hero-Back.png", "Back", 1, null],
    ]);
  });

  it("takes kinds from tags, then sequences, and leaves out kinds not chosen", () => {
    const [face, walk, tree, sky] = ["Face", "Walk", "Tree", "Sky"].map((n) =>
      createRegion(n, { x: 0, y: 0, width: 5, height: 5 }),
    );
    const c: Canvas = {
      ...sample(),
      regions: [{ ...face!, tags: ["hero", "portrait"] }, walk!, { ...tree!, tags: ["prop"] }, sky!],
      sequences: [{ id: "s", name: "Walk", fps: 12, loop: true, frames: [{ id: "f", region: walk!.id }] }],
    };
    expect(plan("C", c).assets.map((a) => a.kind)).toEqual(["portrait", "sprite", "prop", "image"]);
    const some = plan("C", { ...c, export: { profile: "images", kinds: ["sprite", "prop"] } });
    expect(some.assets.map((a) => a.name)).toEqual(["Walk", "Tree"]);
    expect(some.notes).toContain("2 regions are left out by the kinds chosen.");
  });

  it("takes a region's own kind first, then a tag, then the canvas's default", () => {
    const [face, walk, tree, sky] = ["Face", "Walk", "Tree", "Sky"].map((n) =>
      createRegion(n, { x: 0, y: 0, width: 5, height: 5 }),
    );
    const c: Canvas = {
      ...sample(),
      // "Face" is a portrait by its own field, whatever its tag says.
      regions: [{ ...face!, kind: "portrait", tags: ["prop"] }, { ...walk!, tags: ["prop"] }, tree!, sky!],
      sequences: [{ id: "s", name: "Walk", fps: 12, loop: true, frames: [{ id: "f", region: sky!.id }] }],
      export: { profile: "images", defaultKind: "background" },
    };
    // The default reaches the regions with no kind and no tag, and a sequence no longer makes its frames sprites.
    expect(plan("C", c).assets.map((a) => a.kind)).toEqual(["portrait", "prop", "background", "background"]);
  });

  it("names the group the canvas is in, and leaves the field out when it is in none", () => {
    const c: Canvas = { ...sample(), regions: [createRegion("Hero", { x: 0, y: 0, width: 5, height: 5 })] };
    expect(plan("C", c).group).toBeUndefined();
    const grouped = planExport({ project: PROJECT, group: { id: "g1", name: "Wren" }, canvasName: "C", canvas: c });
    expect(grouped.group).toEqual({ id: "g1", name: "Wren" });
  });

  it("notes regions that are too large or draw nothing", () => {
    const c: Canvas = {
      ...sample(),
      regions: [
        createRegion("Huge", { x: 0, y: 0, width: 9000, height: 9000 }),
        { ...createRegion("Lost", { x: 0, y: 0, width: 5, height: 5 }), scope: ["deleted"] },
      ],
      export: { profile: "images", scale: 2 },
    };
    const p = plan("C", c);
    expect(p.assets.map((a) => a.file)).toEqual(["Lost.png"]);
    expect(p.notes).toEqual([
      '"Huge" would be 18000 by 18000 pixels, which is too large to export.',
      '"Lost" draws nothing: its layers and groups are gone.',
    ]);
  });

  it("names atlas pictures after the canvas, never as an asset's own file", () => {
    const c: Canvas = { ...sample(), regions: [createRegion("Hero-1", { x: 0, y: 0, width: 5, height: 5 })] };
    expect([1, 2].map(plan("Hero", c).pictureName)).toEqual(["Hero-1_.png", "Hero-2.png"]);
  });

  it("carries a place set by hand through to the asset", () => {
    const region = { ...createRegion("Pinned", { x: 0, y: 0, width: 10, height: 10 }), place: { page: 1, x: 8, y: 8 } };
    const c: Canvas = { ...sample(), regions: [region], export: { profile: "sprites" } };
    const made = plan("Hero", c);
    expect(made.assets[0]!.place).toEqual({ page: 1, x: 8, y: 8 });
    expect(made.notes).toEqual([]);
  });

  it("drops a place that does not fit the picture, and says so", () => {
    const region = {
      ...createRegion("Pinned", { x: 0, y: 0, width: 10, height: 10 }),
      place: { page: 1, x: 4090, y: 0 },
    };
    const c: Canvas = { ...sample(), regions: [region], export: { profile: "sprites", maxSize: 4096 } };
    const made = plan("Hero", c);
    expect(made.assets[0]!.place).toBeUndefined();
    expect(made.notes).toEqual([
      `"Pinned" has a place that does not fit a 4096 by 4096 picture, so it was packed with the rest.`,
    ]);
  });

  it("drops the second of two places that land on each other", () => {
    const one = { ...createRegion("One", { x: 0, y: 0, width: 10, height: 10 }), place: { page: 1, x: 10, y: 10 } };
    const two = { ...createRegion("Two", { x: 0, y: 0, width: 10, height: 10 }), place: { page: 1, x: 15, y: 15 } };
    const away = { ...createRegion("Away", { x: 0, y: 0, width: 10, height: 10 }), place: { page: 2, x: 15, y: 15 } };
    const c: Canvas = { ...sample(), regions: [one, two, away], export: { profile: "sprites" } };
    const made = plan("Hero", c);
    expect(made.assets.map((a) => a.place)).toEqual([{ page: 1, x: 10, y: 10 }, undefined, { page: 2, x: 15, y: 15 }]);
    expect(made.notes).toEqual([`"Two" has a place that lands on "One", so it was packed with the rest.`]);
  });

  it("says when places cannot be used at all", () => {
    const region = { ...createRegion("Pinned", { x: 0, y: 0, width: 10, height: 10 }), place: { page: 1, x: 0, y: 0 } };
    const loose: Canvas = { ...sample(), regions: [region], export: { profile: "images" } };
    expect(plan("Hero", loose).notes).toEqual([
      "Places set by hand are only used when the images are packed into one picture.",
    ]);
    const layers: Canvas = { ...sample(), regions: [region], export: { profile: "sprites", byLayer: true } };
    expect(plan("Hero", layers).notes).toEqual([
      "Places set by hand are not used when each layer is exported on its own.",
    ]);
  });
});

describe("packing", () => {
  const boxes = Array.from({ length: 40 }, (_, i) => ({
    id: `b${i}`,
    width: 8 + ((i * 37) % 50),
    height: 8 + ((i * 53) % 70),
  }));
  const rects = (result: ReturnType<typeof pack>) => boxes.map((b) => ({ ...b, ...result.places.get(b.id)! }));

  it("never overlaps, keeps inside the page, and gives the same answer whatever the order", () => {
    const one = pack(boxes, 256);
    const all = rects(one);
    for (const [i, a] of all.entries()) {
      expect(a.x + a.width).toBeLessThanOrEqual(256);
      expect(a.y + a.height).toBeLessThanOrEqual(256);
      for (const b of all.slice(i + 1))
        if (a.page === b.page)
          expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(
            true,
          );
    }
    const two = pack([...boxes].reverse(), 256);
    expect(rects(two)).toEqual(all);
    expect(two.pages).toEqual(one.pages);
  });

  it("starts a new page when one is full, and gives a box too large a page of its own", () => {
    const result = pack([...boxes, { id: "huge", width: 300, height: 20 }], 128);
    expect(result.pages.length).toBeGreaterThan(2);
    const huge = result.places.get("huge")!;
    expect(result.pages[huge.page]).toEqual({ width: 300, height: 20 });
  });
});

describe("atlas", () => {
  const solid = (id: string, width: number, height: number, colour: number[]) => ({
    id,
    width,
    height,
    pixels: Uint8Array.from({ length: width * height * 4 }, (_, i) => colour[i % 4]!),
  });

  it("copies each image's edge outward and leaves padding see-through", () => {
    const red = solid("red", 4, 4, [255, 0, 0, 255]);
    const blue = solid("blue", 4, 4, [0, 0, 255, 255]);
    const atlas = buildAtlas([red, blue], { maxSize: 64, padding: 2, extrude: 1, powerOfTwo: false });
    expect(atlas.pages).toHaveLength(1);
    const page = atlas.pages[0]!;
    // Two cells of 4 + 2 + 2 side by side, less the last padding.
    expect([page.width, page.height]).toEqual([14, 6]);
    const at = (x: number, y: number) => [
      ...page.pixels.subarray((y * page.width + x) * 4, (y * page.width + x) * 4 + 4),
    ];
    const r = atlas.places.get("red")!;
    const b = atlas.places.get("blue")!;
    expect([r.x, r.y, b.x, b.y].sort()).toEqual([1, 1, 1, 9].sort());
    const left = r.x < b.x ? r : b;
    const colour = left === r ? [255, 0, 0, 255] : [0, 0, 255, 255];
    expect(at(left.x - 1, left.y - 1)).toEqual(colour);
    expect(at(left.x + 4, left.y + 2)).toEqual(colour);
    expect(at(left.x + 5, left.y + 2)).toEqual([0, 0, 0, 0]);
    expect(at(left.x + 6, left.y + 2)).toEqual([0, 0, 0, 0]);
  });

  it("rounds pages up to a power of two when asked", () => {
    const atlas = buildAtlas([solid("a", 5, 3, [1, 2, 3, 4])], {
      maxSize: 64,
      padding: 0,
      extrude: 0,
      powerOfTwo: true,
    });
    expect([atlas.pages[0]!.width, atlas.pages[0]!.height]).toEqual([8, 4]);
  });
});

const run = (canvasName: string, canvas: Canvas, job = fakeJob()) => runExport(plan(canvasName, canvas), job);

describe("running", () => {
  it("records trim offsets and a pivot from the untrimmed frame", async () => {
    const region = {
      ...createRegion("Head", { x: 40, y: 0, width: 40, height: 40 }),
      trim: true,
      pivot: { x: 15, y: 20 },
      scope: ["body"],
    };
    const c: Canvas = { ...sample(), regions: [region], export: { profile: "images", scale: 2 } };
    const job = fakeJob();
    const { manifest } = (await run("C", c, job))!;
    expect(manifest.assets).toEqual([
      expect.objectContaining({
        id: region.id,
        texture: "Head.png",
        rect: [0, 0, 20, 20],
        size: [80, 80],
        offset: [20, 20],
        pivot: [30, 40],
      }),
    ]);
    const png = await decodePng(job.files.get("Head.png")!);
    expect([png.width, png.height]).toEqual([20, 20]);
  });

  it("keeps an empty frame as one see-through pixel, and leaves out empty layers", async () => {
    const empty = { ...createRegion("Blank", { x: 90, y: 70, width: 10, height: 10 }), trim: true };
    const flat = { ...sample(), regions: [empty] };
    const one = (await run("C", flat))!;
    expect(one.manifest.assets).toEqual([
      expect.objectContaining({ texture: "Blank.png", rect: [0, 0, 1, 1], empty: true }),
    ]);
    const layered: Canvas = {
      ...flat,
      regions: [createRegion("Sky", { x: 0, y: 0, width: 10, height: 10 })],
      export: { profile: "images", byLayer: true },
    };
    const two = (await run("C", layered))!;
    expect(two.manifest.assets.map((a) => [a.texture, a.layer])).toEqual([["Sky-Back.png", "Back"]]);
    expect(two.skipped).toEqual(["Sky-Body.png"]);
  });

  it("puts a pinned region where it was told, and packs the rest around it", async () => {
    const pinned = {
      ...createRegion("Pinned", { x: 0, y: 0, width: 10, height: 10 }),
      place: { page: 1, x: 40, y: 24 },
    };
    const other = createRegion("Other", { x: 0, y: 0, width: 10, height: 10 });
    const c: Canvas = { ...sample(), regions: [pinned, other], export: { profile: "sprites" } };
    const job = fakeJob();
    const { manifest } = (await run("C", c, job))!;
    const asset = (name: string) => manifest.assets.find((a) => a.name === name)!;
    expect(asset("Pinned").rect).toEqual([40, 24, 10, 10]);
    expect(asset("Pinned").texture).toBe("C-1.png");
    // The other image is on the same picture, and not on top of the pinned one.
    expect(asset("Other").texture).toBe("C-1.png");
    const [x, y, w, h] = asset("Other").rect;
    expect(x! + w! <= 40 || 50 <= x! || y! + h! <= 24 || 34 <= y!).toBe(true);
    expect(checkManifest(manifest)).toEqual([]);
  });

  it("stops between images when asked", async () => {
    const c = {
      ...sample(),
      regions: [1, 2, 3].map((n) => createRegion(`R${n}`, { x: 0, y: 0, width: 5, height: 5 })),
    };
    const job = fakeJob();
    let seen = 0;
    const result = await runExport(plan("C", c), { ...job, progress: () => void seen++, stopped: () => seen >= 2 });
    expect(result).toBeNull();
    expect(job.files.size).toBe(2);
  });

  it("packs into atlas pictures that hold each asset's own pixels where the manifest says", async () => {
    const regions = [
      { ...createRegion("Head", { x: 45, y: 5, width: 20, height: 20 }), trim: true, scope: ["head"] },
      { ...createRegion("Hand", { x: 15, y: 15, width: 20, height: 20 }), trim: true, scope: ["hand"] },
    ];
    const c: Canvas = { ...sample(), regions, export: { profile: "sprites" } };
    const job = fakeJob();
    const { manifest } = (await run("Hero", c, job))!;
    expect(manifest.textures.map((t) => t.file)).toEqual(["Hero-1.png"]);
    expect([...job.files.keys()]).toEqual(["Hero-1.png"]);
    const page = await decodePng(job.files.get("Hero-1.png")!);
    for (const a of manifest.assets) {
      expect(a.rect.slice(2)).toEqual([10, 10]);
      const [x, y] = a.rect;
      const i = ((y + 5) * page.width + x + 5) * 4;
      expect([...page.pixels.subarray(i, i + 4)]).toEqual([255, 0, 0, 255]);
    }
    expect(checkManifest(manifest)).toEqual([]);
  });

  it("writes the group above the canvas, and nothing when there is none", async () => {
    const c = { ...sample(), regions: [createRegion("A", { x: 0, y: 0, width: 5, height: 5 })] };
    const grouped = (await runExport(
      planExport({ project: PROJECT, group: { id: "g1", name: "Wren" }, canvasName: "Hero", canvas: c }),
      fakeJob(),
    ))!;
    expect(grouped.manifest.group).toEqual({ id: "g1", name: "Wren" });
    const lines = grouped.text.split("\n").map((l) => l.trim());
    const line = (key: string) => lines.findIndex((l) => l.startsWith(`"${key}":`));
    expect(line("group")).toBe(line("project") + 1);
    expect(line("canvas")).toBe(line("group") + 1);
    expect(checkManifest(JSON.parse(grouped.text))).toEqual([]);
    expect((await run("Hero", c))!.text).not.toContain('"group"');
  });

  it("writes a manifest that reads as JSON with one asset to a line", async () => {
    const c = { ...sample(), regions: [createRegion("A", { x: 0, y: 0, width: 5, height: 5 })] };
    const result = (await run('Hero "1"', c))!;
    const json = JSON.parse(result.text);
    expect(json).toMatchObject({
      format: "kinda-sketchy-export",
      version: 2,
      project: PROJECT,
      canvas: { id: c.id, name: 'Hero "1"' },
      scale: 1,
      profile: "images",
      sequences: [],
    });
    expect(result.text.split("\n").filter((l) => l.includes('"kind"'))).toHaveLength(1);
    expect(result.text.endsWith("}\n")).toBe(true);
    expect(json).toEqual(JSON.parse(manifestText(result.manifest)));
  });

  it("lists sequences with each frame's assets and timing", async () => {
    const [a, b, off] = ["Walk 1", "Walk 2", "Walk 3"].map((n, i) =>
      createRegion(n, { x: i * 10, y: 0, width: 10, height: 10 }),
    );
    const c: Canvas = {
      ...sample(),
      regions: [a!, b!, { ...off!, include: false }],
      sequences: [
        {
          id: "s",
          name: "Walk",
          fps: 12,
          loop: true,
          frames: [
            { id: "1", region: a!.id },
            { id: "2", region: b!.id, hold: 2 },
            { id: "3", region: a!.id },
            { id: "4", region: off!.id },
          ],
        },
      ],
    };
    const p = plan("Hero", c);
    expect(p.notes.some((n) => n.includes('"Walk" has frames whose regions are not exported'))).toBe(true);
    const { manifest } = (await runExport(p, fakeJob()))!;
    expect(manifest.sequences).toEqual([
      {
        id: "s",
        name: "Walk",
        fps: 12,
        loop: true,
        frames: [
          { assets: [a!.id], hold: 1, durationMs: 83.333 },
          { assets: [b!.id], hold: 2, durationMs: 166.667 },
          { assets: [a!.id], hold: 1, durationMs: 83.333 },
          { assets: [], hold: 1, durationMs: 83.333 },
        ],
      },
    ]);
    expect(manifest.assets.map((x) => x.kind)).toEqual(["sprite", "sprite"]);
  });
});

describe("checking a manifest", () => {
  const good = (): ExportManifest => ({
    format: "kinda-sketchy-export",
    version: 2,
    project: PROJECT,
    canvas: { id: "c1", name: "Hero" },
    scale: 1,
    profile: "sprites",
    textures: [{ file: "Hero-1.png", width: 32, height: 16 }],
    assets: [
      {
        id: "a",
        name: "A",
        kind: "sprite",
        tags: [],
        texture: "Hero-1.png",
        rect: [0, 0, 10, 10],
        size: [12, 12],
        offset: [1, 2],
      },
      {
        id: "b",
        name: "B",
        kind: "prop",
        tags: ["prop"],
        texture: "Hero-1.png",
        rect: [12, 0, 10, 16],
        size: [10, 16],
        offset: [0, 0],
        pivot: [5, 16],
      },
    ],
    sequences: [
      { id: "s", name: "Walk", fps: 12, loop: true, frames: [{ assets: ["a"], hold: 2, durationMs: 166.667 }] },
    ],
  });
  const files = new Map([["Hero-1.png", { width: 32, height: 16 }]]);

  it("passes a good one, with its files", () => expect(checkManifest(good(), files)).toEqual([]));

  it("takes a group, and refuses one with no name", () => {
    expect(checkManifest({ ...good(), group: { id: "g1", name: "Wren" } }, files)).toEqual([]);
    expect(checkManifest({ ...good(), group: { id: "g1" } }, files)).toEqual(['"group" needs an "id" and a "name".']);
  });

  it("finds overlaps, parts outside the texture, unknown assets and missing or extra files", () => {
    const m = good();
    const bad = {
      ...m,
      assets: [
        m.assets[0]!,
        { ...m.assets[1]!, rect: [5, 0, 10, 16] },
        { ...m.assets[1]!, id: "c", rect: [30, 0, 4, 4] },
        { ...m.assets[1]!, id: "d", kind: "monster", offset: [3, 0] },
      ],
      sequences: [{ ...m.sequences[0]!, frames: [{ assets: ["nope"], hold: 0, durationMs: 1 }] }],
    };
    const problems = checkManifest(bad, new Map([["Other.png", { width: 1, height: 1 }]]));
    expect(problems).toEqual(
      expect.arrayContaining([
        '"a" and "b" overlap in "Hero-1.png".',
        'Asset "c" reaches outside its texture.',
        'Asset "d" has a "kind" this version does not know.',
        'Asset "d" is larger than its untrimmed "size".',
        'Frame 1 of sequence "walk" needs "assets", a whole "hold" of at least 1 and a "durationMs" above 0.',
        '"Hero-1.png" is listed but not in the folder.',
        '"Other.png" is in the folder but not listed.',
      ]),
    );
  });

  it("refuses versions it does not know, and file names with folders", () => {
    expect(checkManifest({ ...good(), version: 3 })).toEqual(['"version" is not 2.']);
    const sneaky = { ...good(), textures: [{ file: "../Hero-1.png", width: 32, height: 16 }] };
    expect(checkManifest(sneaky)[0]).toBe("Texture 1 needs a PNG file name and a whole width and height.");
  });
});

describe("a folder of packages", () => {
  const canvas = (id: string, region: string): Canvas => ({
    ...sample(),
    id,
    regions: [createRegion(region, { x: 0, y: 0, width: 5, height: 5 })],
  });
  const wren = { id: "g1", name: "Wren" };
  const path = { id: "g2", name: "Forest Path" };
  const entries: FolderCanvas[] = [
    { canvas: canvas("c1", "Face"), name: "Portraits", group: wren },
    { canvas: canvas("c2", "Step"), name: "Walk", group: wren },
    { canvas: canvas("c3", "Trees"), name: "Background", group: path },
    { canvas: canvas("c4", "Coin"), name: "Icons" },
  ];
  const folder = (canvases: FolderCanvas[] = entries) => planFolder({ project: PROJECT, canvases });

  it("puts each canvas under its group, and the ungrouped beside them", () => {
    expect(folder().packages.map((p) => p.path)).toEqual([
      "Wren/Portraits",
      "Wren/Walk",
      "Forest Path/Background",
      "Icons",
    ]);
    expect(folder().packages.map((p) => p.plan.group?.name)).toEqual(["Wren", "Wren", "Forest Path", undefined]);
  });

  it("makes every folder name different, however the canvases and groups are named", () => {
    const same: FolderCanvas[] = [
      { canvas: canvas("c1", "A"), name: "Hero", group: wren },
      { canvas: canvas("c2", "B"), name: "Hero", group: wren },
      // A canvas in no group named after a group, and a name a file system would refuse.
      { canvas: canvas("c3", "C"), name: "Wren" },
      { canvas: canvas("c4", "D"), name: "A/B:C" },
    ];
    expect(folder(same).packages.map((p) => p.path)).toEqual(["Wren/Hero", "Wren/Hero-2", "Wren-2", "A-B-C"]);
  });

  it("gathers each canvas's notes once", () => {
    const big: Canvas = {
      ...sample(),
      regions: [createRegion("Huge", { x: 0, y: 0, width: 20000, height: 20000 })],
    };
    const notes = folder([
      { canvas: big, name: "One" },
      { canvas: big, name: "Two" },
    ]).notes;
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain("too large to export");
  });

  it("writes an index of what was exported, one package to a line", () => {
    const plan = folder();
    const index = buildIndex(PROJECT, plan.packages, "2026-12-27T10:04:00Z");
    const text = indexText(index);
    expect(text.split("\n").filter((l) => l.includes('"path"'))).toHaveLength(4);
    expect(JSON.parse(text)).toEqual(index);
    expect(
      checkIndex(
        JSON.parse(text),
        plan.packages.map((p) => p.path),
      ),
    ).toEqual([]);
  });

  it("finds an index that does not match the folder", () => {
    const good = buildIndex(PROJECT, folder().packages, "2026-12-27T10:04:00Z");
    expect(checkIndex(good, ["Wren/Portraits", "Wren/Walk", "Forest Path/Background"])).toEqual([
      'The folder "icons" is missing.',
    ]);
    expect(checkIndex(good, [...good.packages.map((p) => p.path), "Sketches"])).toEqual([
      'The folder "sketches" is not in the index.',
    ]);
  });

  it("refuses an index that is wrong in itself", () => {
    const good = buildIndex(PROJECT, folder().packages, "2026-12-27T10:04:00Z");
    expect(checkIndex({ ...good, version: 2 })).toEqual(['"version" is not 1.']);
    expect(checkIndex({ ...good, exported: "last Tuesday" })).toEqual(['"exported" is not a time in UTC.']);
    const bad: ExportIndex = {
      ...good,
      packages: [
        { path: "../outside", canvas: { id: "c1", name: "Out" } },
        { path: "Wren/Portraits", canvas: { id: "c2", name: "A" } },
        { path: "Wren/Portraits", canvas: { id: "c3", name: "B" } },
        { path: "Wren", canvas: { id: "c2", name: "C" } },
      ],
    };
    expect(checkIndex(bad)).toEqual(
      expect.arrayContaining([
        'Package "../outside" needs a "path" of folder names inside the export.',
        'Package "Wren/Portraits" is listed twice.',
        'Package "Wren" names a canvas that is listed twice.',
        'Package "wren/portraits" is inside "wren".',
      ]),
    );
  });
});
