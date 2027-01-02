// Reading the values SVG writes: transform lists, colours, lengths, and the cascade of presentation attributes,
// style attributes and the one kind of stylesheet the drawing apps produce.
import { formatColour, IDENTITY, type Matrix, multiply, withAlpha } from "@kinda-sketchy/geometry";
import { local, type XmlElement } from "./xml";

const NUMBER = /[+-]?(?:\d*\.\d+|\d+\.?)(?:[eE][+-]?\d+)?/g;

const numbers = (text: string): number[] => (text.match(NUMBER) ?? []).map(Number);

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * A transform list, read left to right, which is the order they are applied in. A function written with the wrong
 * number of values is skipped, as a browser skips it.
 */
export function readTransform(text: string): Matrix {
  let out: Matrix = IDENTITY;
  for (const [, name, body] of text.matchAll(/([a-zA-Z]+)\s*\(([^)]*)\)/g)) {
    const v = numbers(body ?? "");
    const step = transformStep(name ?? "", v);
    if (step) out = multiply(out, step);
  }
  return out;
}

function transformStep(name: string, v: number[]): Matrix | null {
  const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = v;
  switch (name) {
    case "matrix":
      return v.length === 6 ? [a, b, c, d, e, f] : null;
    case "translate":
      return v.length === 1 || v.length === 2 ? [1, 0, 0, 1, a, v.length === 2 ? b : 0] : null;
    case "scale":
      return v.length === 1 || v.length === 2 ? [a, 0, 0, v.length === 2 ? b : a, 0, 0] : null;
    case "rotate": {
      if (v.length !== 1 && v.length !== 3) return null;
      const cos = Math.cos(radians(a));
      const sin = Math.sin(radians(a));
      const turn: Matrix = [cos, sin, -sin, cos, 0, 0];
      if (v.length === 1) return turn;
      // About a point: move it to the origin, turn, and put it back.
      return multiply(multiply([1, 0, 0, 1, b, c], turn), [1, 0, 0, 1, -b, -c]);
    }
    case "skewX":
      return v.length === 1 ? [1, 0, Math.tan(radians(a)), 1, 0, 0] : null;
    case "skewY":
      return v.length === 1 ? [1, Math.tan(radians(a)), 0, 1, 0, 0] : null;
    default:
      return null;
  }
}

/** Pixels to the inch, which is what CSS means by an inch and what every drawing app writes with. */
const DPI = 96;

const UNITS: Readonly<Record<string, number>> = {
  px: 1,
  pt: DPI / 72,
  pc: DPI / 6,
  mm: DPI / 25.4,
  cm: DPI / 2.54,
  in: DPI,
  q: DPI / 101.6,
};

/**
 * A length in pixels. A percentage is measured against `whole` where one is given, and is otherwise not a length
 * this app can use, so it comes back null along with anything unreadable.
 */
export function readLength(text: string | undefined, whole?: number): number | null {
  if (!text) return null;
  const m = /^\s*([+-]?(?:\d*\.\d+|\d+\.?)(?:[eE][+-]?\d+)?)\s*([a-zA-Z%]*)\s*$/.exec(text);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = (m[2] ?? "").toLowerCase();
  if (!unit) return n;
  if (unit === "%") return whole === undefined ? null : (n / 100) * whole;
  const factor = UNITS[unit];
  return factor === undefined ? null : n * factor;
}

/** The CSS colour keywords. Drawing apps mostly write hex, but hand-written and older files lean on these. */
const NAMED: Readonly<Record<string, string>> = {
  aliceblue: "#f0f8ff",
  antiquewhite: "#faebd7",
  aqua: "#00ffff",
  aquamarine: "#7fffd4",
  azure: "#f0ffff",
  beige: "#f5f5dc",
  bisque: "#ffe4c4",
  black: "#000000",
  blanchedalmond: "#ffebcd",
  blue: "#0000ff",
  blueviolet: "#8a2be2",
  brown: "#a52a2a",
  burlywood: "#deb887",
  cadetblue: "#5f9ea0",
  chartreuse: "#7fff00",
  chocolate: "#d2691e",
  coral: "#ff7f50",
  cornflowerblue: "#6495ed",
  cornsilk: "#fff8dc",
  crimson: "#dc143c",
  cyan: "#00ffff",
  darkblue: "#00008b",
  darkcyan: "#008b8b",
  darkgoldenrod: "#b8860b",
  darkgray: "#a9a9a9",
  darkgreen: "#006400",
  darkgrey: "#a9a9a9",
  darkkhaki: "#bdb76b",
  darkmagenta: "#8b008b",
  darkolivegreen: "#556b2f",
  darkorange: "#ff8c00",
  darkorchid: "#9932cc",
  darkred: "#8b0000",
  darksalmon: "#e9967a",
  darkseagreen: "#8fbc8f",
  darkslateblue: "#483d8b",
  darkslategray: "#2f4f4f",
  darkslategrey: "#2f4f4f",
  darkturquoise: "#00ced1",
  darkviolet: "#9400d3",
  deeppink: "#ff1493",
  deepskyblue: "#00bfff",
  dimgray: "#696969",
  dimgrey: "#696969",
  dodgerblue: "#1e90ff",
  firebrick: "#b22222",
  floralwhite: "#fffaf0",
  forestgreen: "#228b22",
  fuchsia: "#ff00ff",
  gainsboro: "#dcdcdc",
  ghostwhite: "#f8f8ff",
  gold: "#ffd700",
  goldenrod: "#daa520",
  gray: "#808080",
  green: "#008000",
  greenyellow: "#adff2f",
  grey: "#808080",
  honeydew: "#f0fff0",
  hotpink: "#ff69b4",
  indianred: "#cd5c5c",
  indigo: "#4b0082",
  ivory: "#fffff0",
  khaki: "#f0e68c",
  lavender: "#e6e6fa",
  lavenderblush: "#fff0f5",
  lawngreen: "#7cfc00",
  lemonchiffon: "#fffacd",
  lightblue: "#add8e6",
  lightcoral: "#f08080",
  lightcyan: "#e0ffff",
  lightgoldenrodyellow: "#fafad2",
  lightgray: "#d3d3d3",
  lightgreen: "#90ee90",
  lightgrey: "#d3d3d3",
  lightpink: "#ffb6c1",
  lightsalmon: "#ffa07a",
  lightseagreen: "#20b2aa",
  lightskyblue: "#87cefa",
  lightslategray: "#778899",
  lightslategrey: "#778899",
  lightsteelblue: "#b0c4de",
  lightyellow: "#ffffe0",
  lime: "#00ff00",
  limegreen: "#32cd32",
  linen: "#faf0e6",
  magenta: "#ff00ff",
  maroon: "#800000",
  mediumaquamarine: "#66cdaa",
  mediumblue: "#0000cd",
  mediumorchid: "#ba55d3",
  mediumpurple: "#9370db",
  mediumseagreen: "#3cb371",
  mediumslateblue: "#7b68ee",
  mediumspringgreen: "#00fa9a",
  mediumturquoise: "#48d1cc",
  mediumvioletred: "#c71585",
  midnightblue: "#191970",
  mintcream: "#f5fffa",
  mistyrose: "#ffe4e1",
  moccasin: "#ffe4b5",
  navajowhite: "#ffdead",
  navy: "#000080",
  oldlace: "#fdf5e6",
  olive: "#808000",
  olivedrab: "#6b8e23",
  orange: "#ffa500",
  orangered: "#ff4500",
  orchid: "#da70d6",
  palegoldenrod: "#eee8aa",
  palegreen: "#98fb98",
  paleturquoise: "#afeeee",
  palevioletred: "#db7093",
  papayawhip: "#ffefd5",
  peachpuff: "#ffdab9",
  peru: "#cd853f",
  pink: "#ffc0cb",
  plum: "#dda0dd",
  powderblue: "#b0e0e6",
  purple: "#800080",
  rebeccapurple: "#663399",
  red: "#ff0000",
  rosybrown: "#bc8f8f",
  royalblue: "#4169e1",
  saddlebrown: "#8b4513",
  salmon: "#fa8072",
  sandybrown: "#f4a460",
  seagreen: "#2e8b57",
  seashell: "#fff5ee",
  sienna: "#a0522d",
  silver: "#c0c0c0",
  skyblue: "#87ceeb",
  slateblue: "#6a5acd",
  slategray: "#708090",
  slategrey: "#708090",
  snow: "#fffafa",
  springgreen: "#00ff7f",
  steelblue: "#4682b4",
  tan: "#d2b48c",
  teal: "#008080",
  thistle: "#d8bfd8",
  tomato: "#ff6347",
  turquoise: "#40e0d0",
  violet: "#ee82ee",
  wheat: "#f5deb3",
  white: "#ffffff",
  whitesmoke: "#f5f5f5",
  yellow: "#ffff00",
  yellowgreen: "#9acd32",
};

const byte = (text: string) =>
  Math.round(
    Math.max(0, Math.min(255, text.trim().endsWith("%") ? (Number.parseFloat(text) / 100) * 255 : Number(text))),
  );

const unit = (text: string | undefined, fallback = 1) => {
  if (text === undefined) return fallback;
  const n = text.trim().endsWith("%") ? Number.parseFloat(text) / 100 : Number(text);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
};

const hsl = (h: number, s: number, l: number) => {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((((h / 60) % 2) + 2) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = (
    [
      [c, x, 0],
      [x, c, 0],
      [0, c, x],
      [0, x, c],
      [x, 0, c],
      [c, 0, x],
    ] as const
  )[Math.floor((((h % 360) + 360) % 360) / 60)]!;
  return { r: Math.round((r + m) * 255), g: Math.round((g + m) * 255), b: Math.round((b + m) * 255) };
};

export interface ColourRead {
  /** `#rrggbb`, or `#rrggbbaa` where it is see-through. Null means no paint at all. */
  readonly colour: string | null;
  /** Set where this is a `url(#name)` pointing at a gradient or anything else in the file. */
  readonly reference?: string;
  /** Set where the value was readable XML but is not a colour this app has, such as `currentColor`. */
  readonly unknown?: string;
}

/** Reads a `fill` or `stroke`. `opacity` is the matching `fill-opacity` or `stroke-opacity`, folded into the alpha. */
export function readColour(text: string | undefined, opacity = 1): ColourRead {
  const value = text?.trim();
  if (!value || value === "none" || value === "transparent") return { colour: null };
  const url = /^url\(\s*["']?#([^)"']+)["']?\s*\)/.exec(value);
  if (url) return { colour: null, reference: url[1] };

  const a = Math.max(0, Math.min(1, opacity));
  const done = (r: number, g: number, b: number, alpha = 1) => ({ colour: formatColour({ r, g, b, a: alpha * a }) });

  const named = NAMED[value.toLowerCase()];
  if (named) return { colour: a === 1 ? named : withAlpha(named, a) };

  if (value.startsWith("#")) {
    const hex = value.slice(1);
    const short = hex.length === 3 || hex.length === 4;
    if (!/^[0-9a-fA-F]+$/.test(hex) || !(short || hex.length === 6 || hex.length === 8))
      return { unknown: value, colour: null };
    const part = (i: number) => parseInt(short ? hex[i]!.repeat(2) : hex.slice(i * 2, i * 2 + 2), 16);
    const alpha = hex.length === 4 || hex.length === 8 ? part(3) / 255 : 1;
    return done(part(0), part(1), part(2), alpha);
  }

  const call = /^(rgba?|hsla?)\s*\(([^)]*)\)$/i.exec(value);
  if (call) {
    const parts = call[2]!.split(/[\s,/]+/).filter(Boolean);
    if (call[1]!.toLowerCase().startsWith("rgb") && parts.length >= 3)
      return done(byte(parts[0]!), byte(parts[1]!), byte(parts[2]!), unit(parts[3]));
    if (parts.length >= 3) {
      const { r, g, b } = hsl(Number.parseFloat(parts[0]!), unit(parts[1]), unit(parts[2]));
      return done(r, g, b, unit(parts[3]));
    }
  }
  return { unknown: value, colour: null };
}

/** A stylesheet boiled down to what the drawing apps write: rules by class and by id. */
export interface Stylesheet {
  readonly byClass: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly byId: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** Selectors that were not a plain class or id, counted so the loss report can say so. */
  readonly skipped: readonly string[];
}

const declarations = (body: string): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const part of body.split(";")) {
    const colon = part.indexOf(":");
    if (colon < 0) continue;
    const name = part.slice(0, colon).trim();
    if (name) out[name] = part.slice(colon + 1).trim();
  }
  return out;
};

/** Reads the `style` elements of a file. Comments are dropped; anything but `.class` and `#id` is counted. */
export function readStylesheet(root: XmlElement): Stylesheet {
  const byClass: Record<string, Record<string, string>> = {};
  const byId: Record<string, Record<string, string>> = {};
  const skipped: string[] = [];
  const sheets: string[] = [];
  const gather = (e: XmlElement) => {
    if (e.local === "style") sheets.push(e.text);
    for (const child of e.children) gather(child);
  };
  gather(root);

  for (const sheet of sheets)
    for (const [, selectors, body] of sheet.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const found = declarations(body ?? "");
      for (const selector of (selectors ?? "").split(",").map((s) => s.trim())) {
        if (!selector) continue;
        const into = /^\.[A-Za-z_][-\w]*$/.test(selector)
          ? (byClass[selector.slice(1)] ??= {})
          : /^#[A-Za-z_][-\w]*$/.test(selector)
            ? (byId[selector.slice(1)] ??= {})
            : null;
        if (into) Object.assign(into, found);
        else skipped.push(selector);
      }
    }
  return { byClass, byId, skipped };
}

/** The presentation attributes this app reads. Anything else on an element is not paint and is left alone. */
export const PAINT_PROPERTIES = [
  "fill",
  "fill-opacity",
  "fill-rule",
  "stroke",
  "stroke-opacity",
  "stroke-width",
  "stroke-dasharray",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-miterlimit",
  "opacity",
  "display",
  "visibility",
  "mix-blend-mode",
  "filter",
  "mask",
  "color",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "letter-spacing",
  "text-anchor",
] as const;

/**
 * What an element's properties come to, in the order a browser settles them: the presentation attributes first,
 * then a matching id or class rule, then its own `style` attribute.
 */
export function propertiesOf(element: XmlElement, sheet: Stylesheet): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(element.attributes))
    if ((PAINT_PROPERTIES as readonly string[]).includes(local(name))) out[local(name)] = value;
  for (const name of (element.attributes.class ?? "").split(/\s+/).filter(Boolean))
    Object.assign(out, sheet.byClass[name]);
  const id = element.attributes.id;
  if (id && sheet.byId[id]) Object.assign(out, sheet.byId[id]);
  Object.assign(out, declarations(element.attributes.style ?? ""));
  return out;
}
