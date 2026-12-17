// Colour maths for themes: parse and mix #rrggbb colours, and measure WCAG
// contrast. Pure functions, so themes can be built and checked in tests.

type Rgb = [number, number, number];

const HEX = /^#?([0-9a-f]{6})$/i;

/** Parse "#rrggbb" (or "rrggbb"); throws on anything else. */
export function parseHex(hex: string): Rgb {
  const m = HEX.exec(hex.trim());
  if (!m) throw new Error(`Not a #rrggbb colour: ${hex}`);
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function toHex([r, g, b]: Rgb): string {
  const ch = (v: number) =>
    Math.round(Math.min(255, Math.max(0, v)))
      .toString(16)
      .padStart(2, "0");
  return `#${ch(r)}${ch(g)}${ch(b)}`;
}

/** Mix `a` toward `b` by `t` (0 = a, 1 = b), in sRGB like CSS color-mix. */
export function mix(a: string, b: string, t: number): string {
  const x = parseHex(a);
  const y = parseHex(b);
  const channel = (i: 0 | 1 | 2) => x[i] + (y[i] - x[i]) * t;
  return toHex([channel(0), channel(1), channel(2)]);
}

export const shade = (c: string, t: number) => mix(c, "#000000", t);
export const tint = (c: string, t: number) => mix(c, "#ffffff", t);

export function luminance(c: string): number {
  const linear = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = parseHex(c);
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** WCAG contrast ratio, 1 to 21. */
export function contrast(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/**
 * Move `fg` toward each of `toward` in turn, in small steps, until it reaches
 * `min` contrast against every colour in `on`. Returns `fg` unchanged when it
 * already passes, and the target itself if nothing short of it does.
 */
export function ensureContrast(fg: string, on: string[], toward: string[], min = 4.5): string {
  const ok = (c: string) => on.every((bg) => contrast(c, bg) >= min);
  if (ok(fg)) return fg;
  let best = fg;
  for (const target of toward) {
    for (let t = 0.05; t <= 1.0001; t += 0.05) {
      const c = mix(best, target, t);
      if (ok(c)) return c;
    }
    best = target;
  }
  return best;
}

/** The colour from `candidates` that reads best on `bg`: the first to reach `min`, else the strongest. */
export function pickInk(bg: string, candidates: string[], min = 4.5): string {
  const first = candidates.find((c) => contrast(c, bg) >= min);
  if (first) return first;
  return [...candidates].sort((a, b) => contrast(b, bg) - contrast(a, bg))[0]!;
}
