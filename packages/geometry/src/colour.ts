// Colours as the project stores them: "#rrggbb", or "#rrggbbaa" when see-through. Values here are 0 to 255 for red,
// green and blue, 0 to 1 for alpha, 0 to 360 for hue and 0 to 100 for saturation and lightness.

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface Hsl {
  h: number;
  s: number;
  l: number;
}

const HEX = /^#([0-9a-f]{6})([0-9a-f]{2})?$/;

export const isColour = (v: unknown): v is string => typeof v === "string" && HEX.test(v);

/** Black for anything that is not a colour, so drawing never fails on a bad value. */
export function parseColour(text: string): Rgba {
  const m = HEX.exec(text);
  if (!m) return { r: 0, g: 0, b: 0, a: 1 };
  const n = parseInt(m[1]!, 16);
  return { r: n >> 16, g: (n >> 8) & 255, b: n & 255, a: m[2] ? parseInt(m[2], 16) / 255 : 1 };
}

const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
const two = (v: number) => byte(v).toString(16).padStart(2, "0");

/** Solid colours keep the short form, so files only change when a colour does. */
export function formatColour({ r, g, b, a }: Rgba): string {
  const alpha = byte(a * 255);
  return `#${two(r)}${two(g)}${two(b)}${alpha === 255 ? "" : two(alpha)}`;
}

/** The same colour, solid. */
export const solid = (text: string) => text.slice(0, 7);

export const alphaOf = (text: string) => parseColour(text).a;

export const withAlpha = (text: string, a: number) => formatColour({ ...parseColour(text), a });

/**
 * Reads what someone types: "#abc", "abc", "#aabbcc", "#aabbccdd", with or without the hash, in either case.
 * Null if it is not a colour.
 */
export function readHex(typed: string): string | null {
  let t = typed.trim().toLowerCase().replace(/^#/, "");
  if (/^[0-9a-f]{3,4}$/.test(t)) t = [...t].map((c) => c + c).join("");
  if (!/^[0-9a-f]{6}([0-9a-f]{2})?$/.test(t)) return null;
  return formatColour(parseColour(`#${t}`));
}

export function rgbToHsl({ r, g, b }: Rgba): Hsl {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l: l * 100 };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === R ? ((G - B) / d + 6) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return { h: h * 60, s: s * 100, l: l * 100 };
}

export function hslToRgb({ h, s, l }: Hsl, a = 1): Rgba {
  const S = Math.max(0, Math.min(100, s)) / 100;
  const L = Math.max(0, Math.min(100, l)) / 100;
  const k = (n: number) => (n + (((h % 360) + 360) % 360) / 30) % 12;
  const f = (n: number) => L - S * Math.min(L, 1 - L) * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return { r: f(0) * 255, g: f(8) * 255, b: f(4) * 255, a };
}

/** Hue, saturation and brightness, the square in a colour picker: 0 to 360, then 0 to 1 and 0 to 1. */
export interface Hsv {
  h: number;
  s: number;
  v: number;
}

export function rgbToHsv({ r, g, b }: Rgba): Hsv {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const d = max - Math.min(R, G, B);
  const h = d === 0 ? 0 : max === R ? ((G - B) / d + 6) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return { h: h * 60, s: max === 0 ? 0 : d / max, v: max };
}

export function hsvToRgb({ h, s, v }: Hsv, a = 1): Rgba {
  const f = (n: number) => {
    const k = (n + (((h % 360) + 360) % 360) / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return { r: f(5) * 255, g: f(3) * 255, b: f(1) * 255, a };
}

/** A colour part way from one to another, mixed as the screen would show it with alpha taken into account. */
export function mixColours(from: string, to: string, t: number): string {
  const a = parseColour(from);
  const b = parseColour(to);
  const alpha = a.a + (b.a - a.a) * t;
  const part = (x: number, y: number) => (alpha === 0 ? 0 : (x * a.a + (y * b.a - x * a.a) * t) / alpha);
  return formatColour({ r: part(a.r, b.r), g: part(a.g, b.g), b: part(a.b, b.b), a: alpha });
}

/**
 * Oklab: a way of writing a colour where the distance between two of them matches how different they look.
 * RGB distance does not: it puts a dark blue next to a dark green. Used for finding the nearest swatch.
 * From Björn Ottosson's Oklab, which he put in the public domain.
 */
export interface Oklab {
  readonly l: number;
  readonly a: number;
  readonly b: number;
}

/** Undoes the sRGB transfer curve, giving light as it adds up. */
const straight = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

export function rgbToOklab({ r, g, b }: Rgba): Oklab {
  const R = straight(r / 255);
  const G = straight(g / 255);
  const B = straight(b / 255);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return {
    l: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

export const oklabOf = (colour: string) => rgbToOklab(parseColour(colour));

/** How different two colours look, by eye. Zero is the same colour. */
export function colourDistance(a: string, b: string): number {
  const x = oklabOf(a);
  const y = oklabOf(b);
  return Math.hypot(x.l - y.l, x.a - y.a, x.b - y.b);
}

/** The colour in `swatches` that looks most like `colour`, or null when there are none. */
export function nearestColour(colour: string, swatches: readonly string[]): string | null {
  let best: string | null = null;
  let closest = Infinity;
  for (const s of swatches) {
    const d = colourDistance(colour, s);
    if (d < closest) {
      closest = d;
      best = s;
    }
  }
  return best;
}
