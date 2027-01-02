// Checking and rounding the values in a file.
import { isColour } from "@kinda-sketchy/geometry";
import {
  BLEND_MODES,
  EFFECT_KINDS,
  MASK_KINDS,
  type Adjust,
  type BlendMode,
  type Effect,
  type EffectKind,
  type Extra,
  type MaskKind,
  type Matrix,
} from "../types";
import { isId } from "../ids";

export type Json = Record<string, unknown>;

/** A value is missing or is not what it should be. The message is shown to the user. */
export class ShapeError extends Error {}

export const isRecord = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

const number = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const list = (v: unknown): v is unknown[] => Array.isArray(v);
export const is = {
  text: (v: unknown): v is string => typeof v === "string",
  flag: (v: unknown): v is boolean => typeof v === "boolean",
  number,
  positive: (v: unknown): v is number => number(v) && v >= 0,
  size: (v: unknown): v is number => number(v) && v > 0,
  share: (v: unknown): v is number => number(v) && v >= 0 && v <= 1,
  record: isRecord,
  list,
  matrix: (v: unknown): v is Matrix => list(v) && v.length === 6 && v.every(number),
  color: isColour,
  blend: (v: unknown): v is BlendMode => BLEND_MODES.includes(v as BlendMode),
  mask: (v: unknown): v is MaskKind => MASK_KINDS.includes(v as MaskKind),
  /** -1 to 1, as the adjustment fields are. */
  amount: (v: unknown): v is number => number(v) && v >= -1 && v <= 1,
  degrees: (v: unknown): v is number => number(v) && v >= -180 && v <= 180,
};

export function field<T>(json: Json, name: string, check: (v: unknown) => v is T, usual?: T): T {
  const value = json[name];
  if (value === undefined && usual !== undefined) return usual;
  if (!check(value)) throw new ShapeError(value === undefined ? `"${name}" is missing` : `"${name}" is not valid`);
  return value;
}

const rounder = (places: number) => {
  const scale = 10 ** places;
  return (v: number) => Math.round(v * scale) / scale || 0; // never -0
};
export const px = rounder(2);
export const fine = rounder(3);
export const exact = rounder(6);

/** The fields not in `known`, or nothing. */
export function extraOf(json: Json, known: readonly string[]): { extra?: Extra } {
  const names = Object.keys(json).filter((k) => !known.includes(k));
  return names.length ? { extra: Object.fromEntries(names.sort().map((k) => [k, json[k]])) } : {};
}

/** Blend and clip, left out of the file when an object or layer is drawn normally. */
export const compositingTo = (c: { blend?: BlendMode; clip?: boolean; mask?: MaskKind }): Json => ({
  blend: c.blend && c.blend !== "normal" ? c.blend : undefined,
  clip: c.clip || undefined,
  mask: c.mask,
});
export const compositingFrom = (json: Json): { blend?: BlendMode; clip?: boolean; mask?: MaskKind } => ({
  ...(json.blend === undefined ? {} : { blend: field(json, "blend", is.blend) }),
  ...(json.clip === undefined ? {} : { clip: field(json, "clip", is.flag) }),
  ...(json.mask === undefined ? {} : { mask: field(json, "mask", is.mask) }),
});

/** Fields of an effect that every kind has. Anything else belongs to its kind alone. */
const EFFECT_BASE = ["id", "kind", "off"];
const EFFECT_FIELDS: Record<EffectKind, readonly string[]> = {
  blur: ["radius"],
  shadow: ["x", "y", "radius", "spread", "colour"],
  glow: ["radius", "colour", "inside"],
  outline: ["width", "colour"],
  adjust: ["brightness", "contrast", "saturation", "hue", "tint"],
};

/** An effect is written with its kind and only what that kind uses. An effect that is on says nothing about it. */
const effectTo = (e: Effect): Json => {
  const common = { id: e.id, kind: e.kind, off: e.on ? undefined : true };
  switch (e.kind) {
    case "blur":
      return { ...common, radius: px(e.radius), ...e.extra };
    case "shadow":
      return {
        ...common,
        x: px(e.x),
        y: px(e.y),
        radius: px(e.radius),
        spread: e.spread === 0 ? undefined : px(e.spread),
        colour: e.colour,
        ...e.extra,
      };
    case "glow":
      return { ...common, radius: px(e.radius), colour: e.colour, inside: e.inside || undefined, ...e.extra };
    case "outline":
      return { ...common, width: px(e.width), colour: e.colour, ...e.extra };
    default:
      return {
        ...common,
        brightness: e.brightness || undefined,
        contrast: e.contrast || undefined,
        saturation: e.saturation || undefined,
        hue: e.hue || undefined,
        tint: e.tint ? [e.tint.colour, fine(e.tint.amount)] : undefined,
        ...e.extra,
      };
  }
};

const isTint = (v: unknown): v is [string, number] => list(v) && v.length === 2 && is.color(v[0]) && is.share(v[1]);

const effectFrom = (json: unknown): Effect => {
  if (!isRecord(json)) throw new ShapeError('"effects" is not valid');
  const kind = field(json, "kind", (v): v is EffectKind => EFFECT_KINDS.includes(v as EffectKind));
  const common = {
    id: field(json, "id", isId),
    on: !field(json, "off", is.flag, false),
    ...extraOf(json, [...EFFECT_BASE, ...EFFECT_FIELDS[kind]]),
  };
  switch (kind) {
    case "blur":
      return { kind, ...common, radius: field(json, "radius", is.positive) };
    case "shadow":
      return {
        kind,
        ...common,
        x: field(json, "x", is.number),
        y: field(json, "y", is.number),
        radius: field(json, "radius", is.positive),
        spread: field(json, "spread", is.positive, 0),
        colour: field(json, "colour", is.color),
      };
    case "glow":
      return {
        kind,
        ...common,
        radius: field(json, "radius", is.positive),
        colour: field(json, "colour", is.color),
        inside: field(json, "inside", is.flag, false),
      };
    case "outline":
      return {
        kind,
        ...common,
        width: field(json, "width", is.positive),
        colour: field(json, "colour", is.color),
      };
    default: {
      const tint = json.tint === undefined ? undefined : field(json, "tint", isTint);
      const adjust: Adjust = {
        kind,
        ...common,
        brightness: field(json, "brightness", is.amount, 0),
        contrast: field(json, "contrast", is.amount, 0),
        saturation: field(json, "saturation", is.amount, 0),
        hue: field(json, "hue", is.degrees, 0),
        ...(tint ? { tint: { colour: tint[0], amount: tint[1] } } : {}),
      };
      return adjust;
    }
  }
};

/** Effects are left out of the file when there are none, so everything written before them reads back unchanged. */
export const effectsTo = (list: readonly Effect[] | undefined): Json => ({
  effects: list?.length ? list.map(effectTo) : undefined,
});
export const effectsFrom = (json: Json): { effects?: readonly Effect[] } => {
  if (json.effects === undefined) return {};
  const list = field(json, "effects", is.list).map(effectFrom);
  return list.length ? { effects: list } : {};
};
