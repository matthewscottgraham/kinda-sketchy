// The maths an effect needs, kept away from the drawing engine so the renderer and the SVG writer work from one
// answer. Nothing here draws: it gives a colour matrix and how far an effect paints outside its shape.
import { parseColour } from "@kinda-sketchy/geometry";
import { newId } from "./ids";
import { EFFECT_KINDS, type Adjust, type Effect, type EffectKind } from "./types";

/**
 * A colour matrix as both the drawing engine and SVG want it: four rows of five, each row red, green, blue,
 * alpha and a number added on, with colours counted from 0 to 1.
 */
export type ColourMatrix = readonly number[];

// prettier-ignore
export const IDENTITY_COLOURS: ColourMatrix = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];

/** How much of each primary the eye takes as lightness. The numbers sRGB uses. */
const LUMA = [0.2126, 0.7152, 0.0722] as const;

/** `after` applied to what `before` made. */
export function composeColours(after: ColourMatrix, before: ColourMatrix): ColourMatrix {
  const out: number[] = [];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 5; col++) {
      let sum = col === 4 ? after[row * 5 + 4]! : 0;
      for (let k = 0; k < 4; k++) sum += after[row * 5 + k]! * before[k * 5 + col]!;
      out.push(sum);
    }
  }
  return out;
}

/** Multiplies each primary and adds to it, leaving alpha alone. */
// prettier-ignore
const onColours = (scale: number, add: number): ColourMatrix => [
  scale, 0, 0, 0, add,
  0, scale, 0, 0, add,
  0, 0, scale, 0, add,
  0, 0, 0, 1, 0,
];

const brightnessMatrix = (by: number): ColourMatrix => onColours(1, by);

/** Stretched about the middle grey, so a lighter and a darker pixel move apart rather than both getting lighter. */
const contrastMatrix = (by: number): ColourMatrix => {
  const scale = 1 + by;
  return onColours(scale, 0.5 * (1 - scale));
};

// prettier-ignore
const saturationMatrix = (by: number): ColourMatrix => {
  const s = 1 + by;
  const [r, g, b] = LUMA;
  const keep = (of: number) => of * (1 - s);
  return [
    keep(r) + s, keep(g), keep(b), 0, 0,
    keep(r), keep(g) + s, keep(b), 0, 0,
    keep(r), keep(g), keep(b) + s, 0, 0,
    0, 0, 0, 1, 0,
  ];
};

/**
 * Turns the colours about the grey axis: the rotation SVG's hueRotate uses, written out. Each entry is the
 * lightness of that primary, plus a part that turns with the cosine and a part with the sine.
 */
// prettier-ignore
const hueMatrix = (degrees: number): ColourMatrix => {
  const turn = (degrees * Math.PI) / 180;
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const [r, g, b] = LUMA;
  return [
    r + c * (1 - r) + s * -r,     g + c * -g + s * -g,      b + c * -b + s * (1 - b), 0, 0,
    r + c * -r + s * 0.143,       g + c * (1 - g) + s * 0.14, b + c * -b + s * -0.283, 0, 0,
    r + c * -r + s * -(1 - r),    g + c * -g + s * g,       b + c * (1 - b) + s * b,  0, 0,
    0,                            0,                        0,                        1, 0,
  ];
};

/** Mixes a colour over what is there: none of it at 0, all of it at 1. */
// prettier-ignore
const tintMatrix = (colour: string, amount: number): ColourMatrix => {
  const { r, g, b } = parseColour(colour);
  const keep = 1 - amount;
  return [
    keep, 0, 0, 0, (r / 255) * amount,
    0, keep, 0, 0, (g / 255) * amount,
    0, 0, keep, 0, (b / 255) * amount,
    0, 0, 0, 1, 0,
  ];
};

/** One matrix for an adjustment, applied in the order the fields are shown. */
export function adjustMatrix(a: Adjust): ColourMatrix {
  let m = IDENTITY_COLOURS;
  const then = (next: ColourMatrix) => (m = composeColours(next, m));
  if (a.brightness) then(brightnessMatrix(a.brightness));
  if (a.contrast) then(contrastMatrix(a.contrast));
  if (a.saturation) then(saturationMatrix(a.saturation));
  if (a.hue) then(hueMatrix(a.hue));
  if (a.tint && a.tint.amount) then(tintMatrix(a.tint.colour, a.tint.amount));
  return m;
}

/** Where a Gaussian stops showing, as a multiple of the radius. */
const SPREAD = 1.5;

/** How far one effect paints outside what it is on, in the same pixels the effect is measured in. */
export function effectReach(e: Effect): number {
  if (!e.on) return 0;
  switch (e.kind) {
    case "blur":
      return e.radius * SPREAD;
    case "shadow":
      return Math.hypot(e.x, e.y) + e.spread + e.radius * SPREAD;
    case "glow":
      return e.inside ? 0 : e.radius * SPREAD;
    case "outline":
      return e.width;
    default:
      return 0;
  }
}

/** How far a list of effects paints outside what it is on. Each takes what the one before it made, so they add up. */
export const effectsReach = (list: readonly Effect[] | undefined) =>
  (list ?? []).reduce((all, e) => all + effectReach(e), 0);

/** Whether anything in the list would change the picture. */
export const anyEffect = (list: readonly Effect[] | undefined) => (list ?? []).some((e) => e.on);

/** Every setting an effect of each kind must have, so one read from outside can be checked. */
const NEEDED: Record<EffectKind, readonly string[]> = {
  blur: ["radius"],
  shadow: ["x", "y", "radius", "spread", "colour"],
  glow: ["radius", "colour", "inside"],
  outline: ["width", "colour"],
  adjust: ["brightness", "contrast", "saturation", "hue"],
};

/**
 * Effects written as JSON, as an SVG this app wrote carries them. Null when the text is not a list of effects
 * this app knows, so a file from elsewhere is passed over rather than half read.
 */
export function readEffectsJson(text: string): Effect[] | null {
  let read: unknown;
  try {
    read = JSON.parse(text);
  } catch {
    return null;
  }
  if (!Array.isArray(read)) return null;
  const out: Effect[] = [];
  for (const one of read as Record<string, unknown>[]) {
    const kind = one?.kind as EffectKind;
    if (!kind || !(EFFECT_KINDS as readonly string[]).includes(kind)) return null;
    for (const field of NEEDED[kind]) {
      const value = one[field];
      const wanted = field === "colour" ? "string" : field === "inside" ? "boolean" : "number";
      if (typeof value !== wanted) return null;
    }
    out.push({ ...one, id: typeof one.id === "string" ? one.id : newId(), on: one.on !== false } as Effect);
  }
  return out;
}
