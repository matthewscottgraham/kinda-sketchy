// export.json version 2: the asset package's manifest, how it is written, and the checks every export passes before
// it is written. schema/export-v2.json describes the same format for readers in other languages.
// See docs/decisions/0007-asset-package.md.
import { ASSET_KINDS, type AssetKind } from "@kinda-sketchy/document";
import { MANIFEST } from "./plan";

export const FORMAT = "kinda-sketchy-export";
export const VERSION = 2;

/** `[x, y, width, height]` in whole image pixels, from the top left. */
export type PixelRect = readonly [number, number, number, number];

export interface ManifestTexture {
  readonly file: string;
  readonly width: number;
  readonly height: number;
}

export interface ManifestAsset {
  readonly id: string;
  readonly name: string;
  readonly kind: AssetKind;
  readonly tags: readonly string[];
  readonly layer?: string;
  readonly texture: string;
  readonly rect: PixelRect;
  /** The frame before trimming. */
  readonly size: readonly [number, number];
  /** Where `rect`'s pixels sit in the untrimmed frame. */
  readonly offset: readonly [number, number];
  /** From the untrimmed frame's top left. */
  readonly pivot?: readonly [number, number];
  readonly empty?: true;
}

export interface ManifestFrame {
  /** The assets the frame shows: one, or one for each layer. None when its region is not exported. */
  readonly assets: readonly string[];
  readonly hold: number;
  readonly durationMs: number;
}

export interface ManifestSequence {
  readonly id: string;
  readonly name: string;
  readonly fps: number;
  readonly loop: boolean;
  readonly frames: readonly ManifestFrame[];
}

export interface ExportManifest {
  readonly format: typeof FORMAT;
  readonly version: typeof VERSION;
  readonly project: { readonly id: string; readonly name: string };
  /** The group of canvases this one is in, such as a character or a place. Left out when it is in none. */
  readonly group?: { readonly id: string; readonly name: string };
  readonly canvas: { readonly id: string; readonly name: string };
  readonly scale: number;
  readonly profile: string;
  readonly textures: readonly ManifestTexture[];
  readonly assets: readonly ManifestAsset[];
  readonly sequences: readonly ManifestSequence[];
}

/** One texture, asset or sequence to a line, so a change to one of them changes one line. */
export function manifestText(m: ExportManifest): string {
  const list = (items: readonly unknown[]) =>
    items.length ? `[\n${items.map((i) => `    ${JSON.stringify(i)}`).join(",\n")}\n  ]` : "[]";
  const lines = [
    `"format": ${JSON.stringify(m.format)}`,
    `"version": ${m.version}`,
    `"project": ${JSON.stringify(m.project)}`,
    ...(m.group ? [`"group": ${JSON.stringify(m.group)}`] : []),
    `"canvas": ${JSON.stringify(m.canvas)}`,
    `"scale": ${m.scale}`,
    `"profile": ${JSON.stringify(m.profile)}`,
    `"textures": ${list(m.textures)}`,
    `"assets": ${list(m.assets)}`,
    `"sequences": ${list(m.sequences)}`,
  ];
  return `{\n${lines.map((l) => `  ${l}`).join(",\n")}\n}\n`;
}

// Checks.

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string";
const isWhole = (v: unknown, least = 0): v is number => Number.isInteger(v) && (v as number) >= least;
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isList = Array.isArray;
const wholeList = (v: unknown, length: number, least: number[]) =>
  isList(v) && v.length === length && v.every((n, i) => isWhole(n, least[i]));
/** A plain file name, with no folders, ending in .png. */
export const isPictureName = (v: unknown): v is string =>
  isText(v) && /^[^/\\]+\.png$/i.test(v) && !v.startsWith(".") && v !== MANIFEST;

const overlap = (a: PixelRect, b: PixelRect) =>
  a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

/**
 * Everything wrong with a manifest, as sentences for people, or nothing. With `files`, the pictures in the folder and
 * their sizes, it also checks that every picture named is there at that size and that nothing else is.
 */
export function checkManifest(json: unknown, files?: ReadonlyMap<string, { width: number; height: number }>): string[] {
  const problems: string[] = [];
  const say = (text: string) => void (problems.length < 50 && problems.push(text));
  if (!isObject(json)) return ["The manifest is not a JSON object."];
  if (json.format !== FORMAT) say(`"format" is not "${FORMAT}".`);
  if (json.version !== VERSION) return [...problems, `"version" is not ${VERSION}.`];
  for (const key of ["project", "canvas"])
    if (!isObject(json[key]) || !isText((json[key] as Json).id) || !isText((json[key] as Json).name))
      say(`"${key}" needs an "id" and a "name".`);
  if (json.group !== undefined && (!isObject(json.group) || !isText(json.group.id) || !isText(json.group.name)))
    say(`"group" needs an "id" and a "name".`);
  if (!isNumber(json.scale) || json.scale <= 0) say(`"scale" is not a number above 0.`);
  if (!isText(json.profile)) say(`"profile" is not text.`);

  const textures = new Map<string, { width: number; height: number }>();
  const lower = new Set<string>();
  if (!isList(json.textures)) say(`"textures" is not a list.`);
  for (const [i, t] of (isList(json.textures) ? json.textures : []).entries()) {
    if (!isObject(t) || !isPictureName(t.file) || !isWhole(t.width, 1) || !isWhole(t.height, 1)) {
      say(`Texture ${i + 1} needs a PNG file name and a whole width and height.`);
      continue;
    }
    if (lower.has(t.file.toLowerCase())) say(`"${t.file}" is listed twice.`);
    lower.add(t.file.toLowerCase());
    textures.set(t.file, { width: t.width as number, height: t.height as number });
  }

  const ids = new Set<string>();
  const byTexture = new Map<string, { id: string; rect: PixelRect }[]>();
  if (!isList(json.assets)) say(`"assets" is not a list.`);
  for (const [i, a] of (isList(json.assets) ? json.assets : []).entries()) {
    const label = isObject(a) && isText(a.id) && a.id ? `Asset "${a.id}"` : `Asset ${i + 1}`;
    if (!isObject(a) || !isText(a.id) || !a.id) {
      say(`${label} needs an "id".`);
      continue;
    }
    if (ids.has(a.id)) say(`${label} is listed twice.`);
    ids.add(a.id);
    if (!isText(a.name)) say(`${label} needs a "name".`);
    if (!ASSET_KINDS.includes(a.kind as AssetKind)) say(`${label} has a "kind" this version does not know.`);
    if (!isList(a.tags) || !a.tags.every(isText)) say(`${label} needs a list of "tags".`);
    if (a.layer !== undefined && !isText(a.layer)) say(`${label} has a "layer" that is not text.`);
    if (a.empty !== undefined && a.empty !== true) say(`${label} has an "empty" that is not true.`);
    if (a.pivot !== undefined && !(isList(a.pivot) && a.pivot.length === 2 && a.pivot.every(isNumber)))
      say(`${label} has a "pivot" that is not two numbers.`);
    const texture = isText(a.texture) ? textures.get(a.texture) : undefined;
    if (!texture) say(`${label} is in a texture that is not listed.`);
    if (!wholeList(a.rect, 4, [0, 0, 1, 1])) {
      say(`${label} needs a "rect" of four whole numbers with a size of at least 1.`);
      continue;
    }
    const rect = a.rect as unknown as PixelRect;
    if (texture && (rect[0] + rect[2] > texture.width || rect[1] + rect[3] > texture.height))
      say(`${label} reaches outside its texture.`);
    if (!wholeList(a.size, 2, [1, 1]) || !wholeList(a.offset, 2, [0, 0])) {
      say(`${label} needs a whole "size" and "offset".`);
    } else {
      const [w, h] = a.size as number[];
      const [x, y] = a.offset as number[];
      if (x! + rect[2] > w! || y! + rect[3] > h!) say(`${label} is larger than its untrimmed "size".`);
    }
    if (texture)
      byTexture.set(a.texture as string, [...(byTexture.get(a.texture as string) ?? []), { id: a.id, rect }]);
  }
  for (const [file, list] of byTexture) {
    // Sorted by left edge, so only neighbours across need comparing.
    const sorted = [...list].sort((p, q) => p.rect[0] - q.rect[0]);
    for (let i = 0; i < sorted.length; i++)
      for (let j = i + 1; j < sorted.length && sorted[j]!.rect[0] < sorted[i]!.rect[0] + sorted[i]!.rect[2]; j++)
        if (overlap(sorted[i]!.rect, sorted[j]!.rect))
          say(`"${sorted[i]!.id}" and "${sorted[j]!.id}" overlap in "${file}".`);
  }

  if (!isList(json.sequences)) say(`"sequences" is not a list.`);
  for (const [i, s] of (isList(json.sequences) ? json.sequences : []).entries()) {
    const label = isObject(s) && isText(s.name) ? `Sequence "${s.name}"` : `Sequence ${i + 1}`;
    if (!isObject(s) || !isText(s.id) || !isText(s.name)) {
      say(`${label} needs an "id" and a "name".`);
      continue;
    }
    if (!isNumber(s.fps) || s.fps <= 0) say(`${label} needs an "fps" above 0.`);
    if (typeof s.loop !== "boolean") say(`${label} needs "loop" to be true or false.`);
    if (!isList(s.frames)) {
      say(`${label} needs a list of "frames".`);
      continue;
    }
    for (const [n, f] of s.frames.entries()) {
      const at = `Frame ${n + 1} of ${label.toLowerCase()}`;
      if (!isObject(f) || !isList(f.assets) || !isWhole(f.hold, 1) || !isNumber(f.durationMs) || f.durationMs <= 0) {
        say(`${at} needs "assets", a whole "hold" of at least 1 and a "durationMs" above 0.`);
        continue;
      }
      for (const id of f.assets) if (!isText(id) || !ids.has(id)) say(`${at} names an asset that is not listed.`);
    }
  }

  if (files) {
    for (const [file, size] of textures) {
      const found = files.get(file);
      if (!found) say(`"${file}" is listed but not in the folder.`);
      else if (found.width !== size.width || found.height !== size.height)
        say(`"${file}" is ${found.width} by ${found.height}, not ${size.width} by ${size.height} as listed.`);
    }
    for (const file of files.keys()) if (!textures.has(file)) say(`"${file}" is in the folder but not listed.`);
  }
  return problems;
}
