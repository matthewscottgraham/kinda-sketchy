import { describe, expect, it } from "vitest";
import {
  createCanvas,
  createLayer,
  createRegion,
  type Canvas,
  type Group,
  type KnownObject,
  type Rectangle,
} from "@kinda-sketchy/document";
import { IDENTITY } from "@kinda-sketchy/geometry";
import {
  crop,
  decodePng,
  encodePng,
  fillPattern,
  paintedBox,
  planExport,
  runExport,
  safeName,
  scopeCanvas,
  uniqueNames,
  type Box,
  type ExportJob,
} from "./index";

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

describe("planning", () => {
  it("exports the whole canvas when no region is included", () => {
    const c = {
      ...sample(),
      regions: [{ ...createRegion("Skipped", { x: 0, y: 0, width: 5, height: 5 }), include: false }],
    };
    const plan = planExport("Hero", c);
    expect(plan.images.map((i) => [i.file, i.regionId, i.box])).toEqual([
      ["Hero.png", null, { x: 0, y: 0, width: 100, height: 80 }],
    ]);
  });

  it("names images by pattern and makes them different", () => {
    const region = (name: string) => createRegion(name, { x: 0, y: 0, width: 10, height: 10 });
    const c: Canvas = {
      ...sample(),
      regions: [region("Walk/1"), region("walk-1"), region("Idle")],
      export: { scale: 2, pattern: "{canvas} {region}", byLayer: false },
    };
    expect(planExport("Hero", c).images.map((i) => i.file)).toEqual([
      "Hero Walk-1.png",
      "Hero walk-1-2.png",
      "Hero Idle.png",
    ]);
  });

  it("makes one image for each visible layer, from the top", () => {
    const c: Canvas = {
      ...sample(),
      regions: [createRegion("Hero", { x: 0, y: 0, width: 10, height: 10 })],
      export: { scale: 1, pattern: "{region}", byLayer: true },
    };
    const plan = planExport("C", c);
    expect(plan.images.map((i) => [i.file, i.layer, i.draw.layers.length, i.draw.background])).toEqual([
      ["Hero-Body.png", "Body", 1, null],
      ["Hero-Back.png", "Back", 1, null],
    ]);
  });

  it("notes regions that are too large or draw nothing", () => {
    const c: Canvas = {
      ...sample(),
      regions: [
        createRegion("Huge", { x: 0, y: 0, width: 9000, height: 9000 }),
        { ...createRegion("Lost", { x: 0, y: 0, width: 5, height: 5 }), scope: ["deleted"] },
      ],
      export: { scale: 2, pattern: "{region}", byLayer: false },
    };
    const plan = planExport("C", c);
    expect(plan.images.map((i) => i.file)).toEqual(["Lost.png"]);
    expect(plan.notes).toEqual([
      '"Huge" would be 18000 by 18000 pixels, which is too large to export.',
      '"Lost" draws nothing: its layers and groups are gone.',
    ]);
  });
});

/** Paints each square object of the drawn canvas as solid pixels, as a stand-in for the renderer. */
function fakeJob(): ExportJob & { files: Map<string, Uint8Array> } {
  const files = new Map<string, Uint8Array>();
  return {
    files,
    render(draw: Canvas, box: Box, scale: number) {
      const w = Math.round(box.width * scale);
      const h = Math.round(box.height * scale);
      const out = new Uint8Array(w * h * 4);
      const paint = (o: Rectangle) => {
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const cx = box.x + (x + 0.5) / scale - o.transform[4];
            const cy = box.y + (y + 0.5) / scale - o.transform[5];
            if (cx >= 0 && cy >= 0 && cx < o.width && cy < o.height) out.set([255, 0, 0, 255], (y * w + x) * 4);
          }
      };
      const walk = (list: readonly KnownObject[]): void =>
        list.forEach((o) => {
          if (!o.visible) return;
          if (o.type === "group") walk(o.children as KnownObject[]);
          else if (o.type === "rect") paint(o);
        });
      draw.layers.forEach((l) => l.visible && walk(l.objects as KnownObject[]));
      return out;
    },
    async write(file, bytes) {
      files.set(file, bytes);
    },
  };
}

describe("running", () => {
  it("records trim offsets and the pivot from the trimmed image", async () => {
    const region = {
      ...createRegion("Head", { x: 40, y: 0, width: 40, height: 40 }),
      trim: true,
      pivot: { x: 15, y: 20 },
      scope: ["body"],
    };
    const c: Canvas = { ...sample(), regions: [region], export: { scale: 2, pattern: "{region}", byLayer: false } };
    const job = fakeJob();
    const result = (await runExport(planExport("C", c), job))!;
    expect(result.images).toEqual([
      expect.objectContaining({
        file: "Head.png",
        width: 20,
        height: 20,
        x: 20,
        y: 20,
        regionWidth: 80,
        regionHeight: 80,
        pivot: [10, 20],
      }),
    ]);
    const png = await decodePng(job.files.get("Head.png")!);
    expect([png.width, png.height]).toEqual([20, 20]);
  });

  it("keeps an empty frame as one see-through pixel, and leaves out empty layers", async () => {
    const empty = { ...createRegion("Blank", { x: 90, y: 70, width: 10, height: 10 }), trim: true };
    const flat = { ...sample(), regions: [empty] };
    const job = fakeJob();
    const one = (await runExport(planExport("C", flat), job))!;
    expect(one.images).toEqual([expect.objectContaining({ file: "Blank.png", width: 1, height: 1, empty: true })]);
    const layered = {
      ...flat,
      regions: [createRegion("Sky", { x: 0, y: 0, width: 10, height: 10 })],
      export: { scale: 1, pattern: "{region}", byLayer: true },
    };
    const two = (await runExport(planExport("C", layered), fakeJob()))!;
    expect(two.images.map((i) => i.file)).toEqual(["Sky-Back.png"]);
    expect(two.skipped).toEqual(["Sky-Body.png"]);
  });

  it("stops between images when asked", async () => {
    const c = {
      ...sample(),
      regions: [1, 2, 3].map((n) => createRegion(`R${n}`, { x: 0, y: 0, width: 5, height: 5 })),
    };
    const job = fakeJob();
    let seen = 0;
    const result = await runExport(planExport("C", c), {
      ...job,
      progress: () => void seen++,
      stopped: () => seen >= 2,
    });
    expect(result).toBeNull();
    expect(job.files.size).toBe(2);
  });

  it("writes a manifest that reads as JSON with one image to a line", async () => {
    const c = { ...sample(), regions: [createRegion("A", { x: 0, y: 0, width: 5, height: 5 })] };
    const result = (await runExport(planExport('Hero "1"', c), fakeJob()))!;
    const json = JSON.parse(result.manifest);
    expect(json).toMatchObject({ format: "kinda-sketchy-export", version: 1, canvas: 'Hero "1"', scale: 1 });
    expect(json.images).toHaveLength(1);
    expect(result.manifest.split("\n").filter((l) => l.includes('"file"'))).toHaveLength(1);
    expect(result.manifest.endsWith("}\n")).toBe(true);
    expect(json.sequences).toBeUndefined();
  });

  it("lists sequences with each frame's images and timing, one sequence to a line", async () => {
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
    const plan = planExport("Hero", c);
    expect(plan.notes.some((n) => n.includes('"Walk" has frames whose regions are not exported'))).toBe(true);
    const result = (await runExport(plan, fakeJob()))!;
    const json = JSON.parse(result.manifest);
    expect(json.sequences).toEqual([
      {
        name: "Walk",
        fps: 12,
        loop: true,
        frames: [
          { images: ["Walk 1.png"], hold: 1, durationMs: 83.333 },
          { images: ["Walk 2.png"], hold: 2, durationMs: 166.667 },
          { images: ["Walk 1.png"], hold: 1, durationMs: 83.333 },
          { images: [], hold: 1, durationMs: 83.333 },
        ],
      },
    ]);
    expect(result.manifest.split("\n").filter((l) => l.includes('"fps"'))).toHaveLength(1);
  });
});
