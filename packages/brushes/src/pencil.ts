// The soft pencil from prototype S2: small flecked marks stamped along the stroke. Where each mark goes, how it
// turns and which of the four shapes it uses come from the stroke's seed and the distance from where it began,
// so a redraw, a move or a cut never changes the grain.
import type { Stroke } from "@kinda-sketchy/document";
import { centreline, evenlyAlong } from "./centreline";

export interface Stamp {
  x: number;
  y: number;
  /** Turn in radians. */
  angle: number;
  /** Width of the mark, in canvas pixels. */
  size: number;
  /** Which of the four mark shapes, 0 to 3. */
  shape: number;
  /** 0 to 1. */
  alpha: number;
}

/** A small, fast random number source. The same seed always gives the same numbers (mulberry32). */
export function random(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const at = (seed: number, i: number) => random(Math.imul(seed, 73856093) ^ Math.imul(i, 19349663));

/** How far apart the marks are. */
export const stampStep = (stroke: Stroke) => Math.max(0.5, stroke.brush.size * 0.09);

export function pencilStamps(stroke: Stroke): Stamp[] {
  const step = stampStep(stroke);
  const line = centreline(stroke, Math.min(1, step));
  const spread = stroke.brush.size * 0.22;
  const one = (q: { x: number; y: number; p: number; width: number; alpha: number }, index: number): Stamp => {
    const h = at(stroke.seed, index);
    return {
      shape: Math.floor(h() * 4),
      angle: h() * Math.PI * 2,
      size: q.width * (0.75 + 0.5 * h()),
      x: q.x + (h() - 0.5) * spread,
      y: q.y + (h() - 0.5) * spread,
      alpha: (0.06 + 0.5 * q.p * q.p) * stroke.brush.opacity * q.alpha,
    };
  };
  if (line.length === 1 || (line.at(-1)?.d ?? 0) < step) {
    // A dot: a few marks on the spot, so a tap leaves something visible.
    const q = line[0];
    return q ? [0, 1, 2, 3].map((i) => one(q, i)) : [];
  }
  return evenlyAlong(line, step, stroke.start).map((q) => one(q, q.index));
}

/** Pixel size of one mark shape in the texture. */
export const STAMP_PIXELS = 64;

let made: Uint8Array | null = null;

/**
 * The four mark shapes side by side, as premultiplied white with alpha, `STAMP_PIXELS * 4` wide.
 * Each is a soft round mark with flecks of paper grain missing.
 */
export function stampTexture(): Uint8Array {
  if (made) return made;
  // Paper grain: noise at several sizes, then spread evenly over the full range.
  const N = 256;
  const r = random(11);
  const v = new Float32Array(N * N);
  for (const [cell, amp] of [
    [1, 0.35],
    [2, 0.8],
    [4, 0.6],
    [16, 0.16],
    [64, 0.1],
  ] as const) {
    const m = N / cell;
    const g = Float32Array.from({ length: m * m }, () => r());
    const G = (p: number, q: number) => g[(q % m) * m + (p % m)]!;
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const [u, w] = [x / cell, y / cell];
        const [i, j] = [Math.floor(u), Math.floor(w)];
        let [a, b] = [u - i, w - j];
        a = a * a * (3 - 2 * a);
        b = b * b * (3 - 2 * b);
        v[y * N + x]! +=
          amp * ((G(i, j) * (1 - a) + G(i + 1, j) * a) * (1 - b) + (G(i, j + 1) * (1 - a) + G(i + 1, j + 1) * a) * b);
      }
  }
  const order = Array.from(v.keys()).sort((a, b) => v[a]! - v[b]!);
  const grain = new Float32Array(N * N);
  order.forEach((i, k) => (grain[i] = k / (N * N - 1)));

  const D = STAMP_PIXELS;
  const px = new Uint8Array(D * D * 4 * 4);
  for (let k = 0; k < 4; k++)
    for (let y = 0; y < D; y++)
      for (let x = 0; x < D; x++) {
        const l = Math.hypot(x - (D - 1) / 2, y - (D - 1) / 2) / ((D - 1) / 2);
        const soft = Math.max(0, Math.min(1, (1 - l) * 2.6));
        const g = grain[((y + k * 97) % N) * N + ((x + k * 61) % N)]!;
        const a = Math.round(255 * soft * Math.max(0, Math.min(1, (g - 0.42) * 3.2)));
        px.fill(a, (y * D * 4 + k * D + x) * 4, (y * D * 4 + k * D + x) * 4 + 4);
      }
  return (made = px);
}
