// The sample packages in packages/exchange/samples are what an importer is built and tested against. They are made
// here, and this test fails if the exporter would now write them differently. To write them again after a deliberate
// change: WRITE_SAMPLES=1 npx vitest run packages/exchange
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  ASSET_KINDS,
  createCanvas,
  createLayer,
  type Canvas,
  type Group,
  type Rectangle,
  type Region,
} from "@kinda-sketchy/document";
import { IDENTITY } from "@kinda-sketchy/geometry";
import indexSchema from "../schema/exports-v1.json";
import schema from "../schema/export-v2.json";
import {
  buildIndex,
  checkIndex,
  checkManifest,
  decodePng,
  indexText,
  planExport,
  planFolder,
  runExport,
  type ExportManifest,
  type FolderCanvas,
} from "./index";
import { fakeJob } from "./testing";

const SAMPLES = new URL("../samples/", import.meta.url);
const PROJECT = { id: "sample-project", name: "Samples" };

const rect = (id: string, x: number, y: number, width: number, height: number, fill: string): Rectangle => ({
  type: "rect",
  id,
  transform: [1, 0, 0, 1, x, y],
  opacity: 1,
  visible: true,
  locked: false,
  width,
  height,
  radius: 0,
  fill,
  stroke: null,
  strokeWidth: 0,
});
const group = (id: string, children: Rectangle[]): Group => ({
  type: "group",
  id,
  transform: IDENTITY,
  opacity: 1,
  visible: true,
  locked: false,
  children,
});
const region = (id: string, name: string, x: number, y: number, size: number, more: Partial<Region> = {}): Region => ({
  id,
  name,
  tags: [],
  x,
  y,
  width: size,
  height: size,
  trim: true,
  include: true,
  ...more,
});

/** Loose images: a portrait, an untagged image, a background and an empty frame, each its own PNG. */
function loose(): Canvas {
  return {
    ...createCanvas(128, 32),
    id: "sample-loose",
    background: null,
    layers: [
      {
        ...createLayer("Art"),
        id: "art",
        objects: [
          rect("face", 6, 4, 20, 24, "#e0a070"),
          rect("crate", 40, 16, 16, 14, "#a06030"),
          rect("sky", 64, 0, 32, 32, "#70a0e0"),
        ],
      },
    ],
    regions: [
      region("face", "Face", 0, 0, 32, { tags: ["hero", "portrait"] }),
      region("crate", "Crate", 32, 0, 32, { pivot: { x: 16, y: 30 } }),
      region("sky", "Sky", 64, 0, 32, { tags: ["background"], trim: false }),
      region("blank", "Blank", 96, 0, 32),
    ],
  };
}

/** Sprites: a four frame walk with a held frame, and a prop, packed into one atlas picture. */
function atlas(): Canvas {
  const colours = ["#c04040", "#40c040", "#4040c0", "#c0c040"];
  const frames = colours.map((fill, i) => group(`walk-${i + 1}`, [rect(`body-${i + 1}`, 4 + i * 2, 6, 14, 20, fill)]));
  return {
    ...createCanvas(32, 32),
    id: "sample-atlas",
    background: null,
    layers: [{ ...createLayer("Hero"), id: "hero", objects: [...frames, rect("coin", 10, 10, 8, 8, "#e0c020")] }],
    regions: [
      ...frames.map((f, i) => region(f.id, `Walk ${i + 1}`, 0, 0, 32, { scope: [f.id], pivot: { x: 16, y: 28 } })),
      region("coin", "Coin", 0, 0, 32, { tags: ["prop"], scope: ["coin"] }),
    ],
    sequences: [
      {
        id: "walk",
        name: "Walk",
        fps: 8,
        loop: true,
        frames: frames.map((f, i) => ({ id: `f${i + 1}`, region: f.id, ...(i === 1 ? { hold: 2 } : {}) })),
      },
    ],
    export: { profile: "sprites" },
  };
}

const SAMPLE_CANVASES: Record<string, { name: string; canvas: Canvas }> = {
  loose: { name: "Portraits", canvas: loose() },
  atlas: { name: "Hero", canvas: atlas() },
};

async function exported(name: string, canvas: Canvas) {
  const job = fakeJob();
  const result = (await runExport(planExport({ project: PROJECT, canvasName: name, canvas }), job))!;
  return new Map([...job.files, ["export.json", new TextEncoder().encode(result.text)]]);
}

/** A whole project exported at once: a package in a group, and one in none, under an index. */
const WREN = { id: "sample-group", name: "Wren" };
const SAMPLE_FOLDER: readonly FolderCanvas[] = [
  { canvas: loose(), name: "Portraits", group: WREN },
  { canvas: atlas(), name: "Hero", group: WREN },
  { canvas: icons(), name: "Icons" },
];
/** A third canvas, in no group, so the index covers both. */
function icons(): Canvas {
  return {
    ...createCanvas(32, 16),
    id: "sample-icons",
    background: null,
    layers: [{ ...createLayer("Art"), id: "art", objects: [rect("coin", 4, 4, 8, 8, "#e0c020")] }],
    regions: [region("coin", "Coin", 0, 0, 16, { tags: ["ui"] }), region("empty", "Empty", 16, 0, 16)],
    export: { profile: "images", defaultKind: "prop" },
  };
}

/** Every file of a folder export, by its path under the folder. */
async function exportedFolder() {
  const plan = planFolder({ project: PROJECT, canvases: SAMPLE_FOLDER });
  const files = new Map<string, Uint8Array>();
  for (const p of plan.packages) {
    const job = fakeJob();
    const result = (await runExport(p.plan, job))!;
    for (const [file, bytes] of job.files) files.set(`${p.path}/${file}`, bytes);
    files.set(`${p.path}/export.json`, new TextEncoder().encode(result.text));
  }
  const index = buildIndex(PROJECT, plan.packages, "2026-12-27T10:04:00Z");
  files.set("export.json", new TextEncoder().encode(indexText(index)));
  return files;
}

/** Every file in a sample folder, by its path under that folder, so a folder of packages reads as one map. */
function read(folder: string) {
  const dir = new URL(`${folder}/`, SAMPLES);
  // parentPath is a path of the system, so it is compared as one. A URL's pathname is not: on
  // Windows it carries a leading slash and forward slashes, which took a character off every name.
  const inside = fileURLToPath(dir);
  return new Map(
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => {
        const under = relative(inside, e.parentPath).split(sep).join("/");
        const path = under ? `${under}/${e.name}` : e.name;
        return [path, readFileSync(new URL(`${folder}/${path}`, SAMPLES))] as const;
      }),
  );
}

describe("the sample packages", () => {
  for (const [folder, { name, canvas }] of Object.entries(SAMPLE_CANVASES)) {
    it(`"${folder}" is what the exporter writes, and passes the checks`, async () => {
      const files = await exported(name, canvas);
      if (process.env.WRITE_SAMPLES) {
        const dir = new URL(`${folder}/`, SAMPLES);
        rmSync(dir, { recursive: true, force: true });
        mkdirSync(dir, { recursive: true });
        for (const [file, bytes] of files) writeFileSync(new URL(file, dir), bytes);
      }
      const saved = read(folder);
      expect([...saved.keys()].sort()).toEqual([...files.keys()].sort());
      for (const [file, bytes] of files) expect(new Uint8Array(saved.get(file)!), file).toEqual(bytes);

      const manifest = JSON.parse(new TextDecoder().decode(saved.get("export.json"))) as ExportManifest;
      const sizes = new Map<string, { width: number; height: number }>();
      for (const [file, bytes] of saved)
        if (file.endsWith(".png")) {
          const png = await decodePng(new Uint8Array(bytes));
          sizes.set(file, { width: png.width, height: png.height });
        }
      expect(checkManifest(manifest, sizes)).toEqual([]);
    });
  }

  it('"project" is a folder of packages with an index, and passes the checks', async () => {
    const files = await exportedFolder();
    if (process.env.WRITE_SAMPLES) {
      const dir = new URL("project/", SAMPLES);
      rmSync(dir, { recursive: true, force: true });
      for (const [file, bytes] of files) {
        const at = new URL(`project/${file}`, SAMPLES);
        mkdirSync(new URL(".", at), { recursive: true });
        writeFileSync(at, bytes);
      }
    }
    const saved = read("project");
    expect([...saved.keys()].sort()).toEqual([...files.keys()].sort());
    for (const [file, bytes] of files) expect(new Uint8Array(saved.get(file)!), file).toEqual(bytes);

    const index = JSON.parse(new TextDecoder().decode(saved.get("export.json")!));
    const packages = [...saved.keys()].flatMap((f) =>
      f.endsWith("/export.json") ? [f.slice(0, -"/export.json".length)] : [],
    );
    expect(checkIndex(index, packages)).toEqual([]);
    // Every package in it is an ordinary export that stands on its own.
    for (const path of packages) {
      const manifest = JSON.parse(new TextDecoder().decode(saved.get(`${path}/export.json`)!)) as ExportManifest;
      const sizes = new Map<string, { width: number; height: number }>();
      for (const [file, bytes] of saved)
        if (file.startsWith(`${path}/`) && file.endsWith(".png")) {
          const png = await decodePng(new Uint8Array(bytes));
          sizes.set(file.slice(path.length + 1), { width: png.width, height: png.height });
        }
      expect(checkManifest(manifest, sizes), path).toEqual([]);
    }
    // The group is named in the index and in the packages it holds, so either way in says where they belong.
    expect(index.packages.map((p: { path: string }) => p.path)).toEqual(["Wren/Portraits", "Wren/Hero", "Icons"]);
    const inWren = JSON.parse(new TextDecoder().decode(saved.get("Wren/Hero/export.json")!)) as ExportManifest;
    expect(inWren.group).toEqual(WREN);
    expect(JSON.parse(new TextDecoder().decode(saved.get("Icons/export.json")!)).group).toBeUndefined();
  });

  it("cover loose images, an atlas, every kind, held frames, pivots and untrimmed regions", async () => {
    const all = await Promise.all(
      Object.values(SAMPLE_CANVASES).map(async ({ name, canvas }) => {
        const text = new TextDecoder().decode((await exported(name, canvas)).get("export.json"));
        return JSON.parse(text) as ExportManifest;
      }),
    );
    expect(all.map((m) => m.profile)).toEqual(["images", "sprites"]);
    const assets = all.flatMap((m) => m.assets);
    expect(new Set(assets.map((a) => a.kind))).toEqual(new Set(ASSET_KINDS));
    expect(assets.some((a) => a.pivot)).toBe(true);
    expect(all[1]!.sequences[0]!.frames.some((f) => f.hold > 1)).toBe(true);
    expect(assets.some((a) => a.empty)).toBe(true);
  });

  it("keep the feet still through trimmed frames", async () => {
    // Drawn at a character's position, each frame's pixels go at offset - pivot. The feet are the body's bottom edge,
    // which is at the same height in every frame of the walk however each frame was trimmed.
    const { name, canvas } = SAMPLE_CANVASES.atlas!;
    const m = JSON.parse(new TextDecoder().decode((await exported(name, canvas)).get("export.json"))) as ExportManifest;
    const walk = m.sequences[0]!.frames.map((f) => m.assets.find((a) => a.id === f.assets[0])!);
    const feet = walk.map((a) => a.offset[1] + a.rect[3] - a.pivot![1]);
    expect(new Set(feet)).toEqual(new Set([26 - 28]));
    // And the body steps forward by the 2 pixels it moves in the drawing.
    expect(walk.map((a) => a.offset[0] - a.pivot![0])).toEqual([-12, -10, -8, -6]);
  });
});

describe("the schema", () => {
  type Props = Record<
    string,
    { enum?: unknown[]; const?: unknown; properties?: Props; items?: { properties?: Props } }
  >;
  const props = schema.properties as unknown as Props;
  const itemProps = (key: string) => props[key]!.items as { required: string[]; properties: Props };

  it("describes every field of an index", async () => {
    const text = new TextDecoder().decode((await exportedFolder()).get("export.json")!);
    const index = JSON.parse(text) as Record<string, unknown>;
    expect(indexSchema.required.sort()).toEqual(Object.keys(index).sort());
    expect(indexSchema.properties.format.const).toBe(index.format);
    expect(indexSchema.properties.version.const).toBe(index.version);
    const item = indexSchema.properties.packages.items;
    for (const entry of index.packages as Record<string, unknown>[]) {
      expect(Object.keys(item.properties)).toEqual(expect.arrayContaining(Object.keys(entry)));
      expect(Object.keys(entry)).toEqual(expect.arrayContaining(item.required));
    }
  });

  it("matches the format the exporter writes", async () => {
    const { name, canvas } = SAMPLE_CANVASES.atlas!;
    const manifest = JSON.parse(new TextDecoder().decode((await exported(name, canvas)).get("export.json")));
    expect(schema.required.sort()).toEqual(Object.keys(manifest).sort());
    expect(props.format!.const).toBe(manifest.format);
    expect(props.version!.const).toBe(manifest.version);
    expect(itemProps("assets").properties.kind!.enum).toEqual([...ASSET_KINDS]);
    // Every field the exporter writes is described, and every field the schema needs is written.
    const all = Object.values(SAMPLE_CANVASES).map(async (s) =>
      JSON.parse(new TextDecoder().decode((await exported(s.name, s.canvas)).get("export.json"))),
    );
    for (const m of await Promise.all(all))
      for (const key of ["textures", "assets", "sequences"] as const)
        for (const entry of m[key]) {
          const { required, properties } = itemProps(key);
          expect(Object.keys(properties)).toEqual(expect.arrayContaining(Object.keys(entry)));
          expect(Object.keys(entry)).toEqual(expect.arrayContaining(required));
        }
  });
});
