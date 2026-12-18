// The areas the fill was chosen on in S3, for tests: 20 drawn to known answers, and generated shapes. Each has the
// true outline, the lines as someone might ink it, and where to click.
import { bucketFill, type FillOptions } from "./bucket";
import { rasterise, type InkLine, type InkPoint } from "./grid";

type P = { x: number; y: number };
const P = (x: number, y: number): P => ({ x, y });

export interface Case {
  name: string;
  truth: P[];
  lines: InkLine[];
  click: P;
  hole?: P[];
  /** For generated shapes: a room next to another, or with loose detail inside. */
  kind?: "plain" | "detail" | "rooms";
}

function random(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TAU = 6.28318;
const ellipse = (cx: number, cy: number, rx: number, ry: number, n = 90) =>
  Array.from({ length: n }, (_, i) => P(cx + rx * Math.cos((i / n) * TAU), cy + ry * Math.sin((i / n) * TAU)));
const poly = (...v: number[]) => Array.from({ length: v.length / 2 }, (_, i) => P(v[i * 2]!, v[i * 2 + 1]!));

/** Points every 4 units along an outline. */
function dense(points: readonly P[], closed = true): P[] {
  const out: P[] = [];
  const n = closed ? points.length : points.length - 1;
  for (let i = 0; i < n; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    const k = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4));
    for (let j = 0; j < k; j++) out.push(P(a.x + ((b.x - a.x) * j) / k, a.y + ((b.y - a.y) * j) / k));
  }
  if (!closed) out.push(points.at(-1)!);
  return out;
}

/** A line of width `w`, tapering at the ends unless `taper` is 0. */
const ink = (points: readonly P[], w = 4, taper = 1): InkLine => ({
  points: points.map((p, i): InkPoint => ({
    ...p,
    w: taper ? Math.max(0.8, w * Math.min(1, 0.2 + Math.min(i, points.length - 1 - i) / 6)) : w,
  })),
});

/** An outline cut into lines with gaps, each [where it starts as a share of the outline, how wide in units]. */
function gaps(shape: readonly P[], list: [number, number][], w: number, taper = 1): InkLine[] {
  const d = dense(shape);
  const n = d.length;
  const length = d.reduce((s, p, i) => s + Math.hypot(p.x - d[(i + 1) % n]!.x, p.y - d[(i + 1) % n]!.y), 0);
  const unit = length / n;
  const cuts = list
    .map(([f, g]) => [Math.round(f * n), Math.round((g + (taper === 0 ? w : 1)) / unit)] as const)
    .sort((a, b) => a[0] - b[0]);
  return cuts.map(([start, g], i) => {
    const end = cuts[(i + 1) % cuts.length]![0] + (i === cuts.length - 1 ? n : 0);
    const out: P[] = [];
    for (let k = start + g; k <= end; k++) out.push(d[k % n]!);
    return ink(out, w, taper);
  });
}
const segment = (a: P, b: P, w = 4) => ink(dense([a, b], false), w);
const closedLine = (shape: readonly P[], w = 4) => {
  const d = dense(shape);
  return ink([...d, d[0]!], w, 0);
};

/** The 20 areas from S3, with the true area each should fill. */
export function sampleAreas(): Case[] {
  const circle = ellipse(120, 120, 90, 85);
  const star = Array.from({ length: 10 }, (_, i) => {
    const a = i * 0.62832 - 1.5708;
    const r = i % 2 ? 42 : 100;
    return P(120 + r * Math.cos(a), 120 + r * Math.sin(a));
  });
  const square = poly(40, 40, 200, 40, 200, 200, 40, 200);
  const hourglass = poly(40, 40, 200, 40, 130, 120, 200, 200, 40, 200, 110, 120);
  const leaf: P[] = [];
  for (let i = 0; i <= 40; i++) leaf.push(P(20 + 200 * (i / 40), 120 - 60 * Math.sin(Math.PI * (i / 40))));
  for (let i = 39; i > 0; i--) leaf.push(P(20 + 200 * (i / 40), 120 + 60 * Math.sin(Math.PI * (i / 40))));
  const finger = poly(112, 40, 122, 34, 132, 40, 132, 200, 112, 200);
  const body = poly(
    60,
    60,
    180,
    60,
    180,
    120,
    128,
    130,
    128,
    150,
    200,
    160,
    200,
    210,
    40,
    210,
    40,
    160,
    112,
    150,
    112,
    130,
    60,
    120,
  );
  const r = random(4);
  const wobbly = ellipse(120, 120, 88, 80, 40).map((p) => P(p.x + (r() - 0.5) * 14, p.y + (r() - 0.5) * 14));
  const tiny = ellipse(120, 120, 8, 7, 30);
  const hole = ellipse(120, 120, 40, 38, 60);
  const bubble = [...ellipse(120, 90, 90, 60, 60).slice(17), ...ellipse(120, 90, 90, 60, 60).slice(0, 13), P(112, 205)];
  const sides = (list: number[][]) => list.map(([a, b, c, d]) => segment(P(a!, b!), P(c!, d!)));
  const make = (name: string, truth: P[], lines: InkLine[], x: number, y: number, holeOf?: P[]): Case => ({
    name,
    truth,
    lines,
    click: P(x, y),
    ...(holeOf ? { hole: holeOf } : {}),
  });
  return [
    make("Closed circle", circle, [closedLine(circle)], 120, 120),
    make("One small gap", circle, gaps(circle, [[0.1, 6]], 4), 120, 120),
    make(
      "Three gaps",
      circle,
      gaps(
        circle,
        [
          [0.1, 10],
          [0.45, 14],
          [0.8, 8],
        ],
        4,
      ),
      120,
      120,
    ),
    make("Wide gap", circle, gaps(circle, [[0.2, 20]], 4), 120, 120),
    make(
      "Open corners",
      square,
      sides([
        [52, 40, 188, 40],
        [200, 50, 200, 190],
        [190, 200, 50, 200],
        [40, 190, 40, 52],
      ]),
      120,
      120,
    ),
    make(
      "Overshot corners",
      square,
      sides([
        [25, 40, 215, 40],
        [200, 25, 200, 215],
        [215, 200, 25, 200],
        [40, 215, 40, 25],
      ]),
      120,
      120,
    ),
    make(
      "Sharp star",
      star,
      gaps(
        star,
        [
          [0.05, 8],
          [0.55, 8],
        ],
        3,
      ),
      120,
      120,
    ),
    make("Leaf, open tip", leaf, [ink(leaf.slice(1, 40), 4), ink(leaf.slice(42), 4)], 120, 120),
    make(
      "Narrow neck, gap",
      hourglass,
      gaps(
        hourglass,
        [
          [0.07, 10],
          [0.6, 10],
        ],
        4,
      ),
      120,
      60,
    ),
    make(
      "Body with neck",
      body,
      gaps(
        body,
        [
          [0.03, 8],
          [0.7, 12],
        ],
        3,
      ),
      120,
      90,
    ),
    make("Ring with a hole", circle, [closedLine(circle), closedLine(hole)], 48, 120, hole),
    make("Tiny area", tiny, gaps(tiny, [[0.1, 3]], 1.5), 120, 120),
    make("Thin finger", finger, gaps(finger, [[0.2, 7]], 2), 122, 120),
    make("Hairline", circle, gaps(circle, [[0.3, 8]], 1), 120, 120),
    make("Heavy brush", circle, gaps(circle, [[0.3, 10]], 18), 120, 120),
    make(
      "Loose strokes inside",
      circle,
      [
        ...gaps(circle, [[0.3, 10]], 4),
        segment(P(80, 90), P(110, 150)),
        segment(P(140, 80), P(150, 140)),
        segment(P(100, 170), P(150, 165)),
      ],
      120,
      110,
    ),
    make(
      "Nearly touching detail",
      circle,
      [...gaps(circle, [[0.6, 8]], 4), segment(P(120, 50), P(122, 110)), segment(P(45, 120), P(90, 125))],
      150,
      150,
    ),
    make(
      "Shared wall",
      poly(120, 40, 200, 40, 200, 200, 120, 200),
      [closedLine(square), segment(P(120, 50), P(120, 192))],
      160,
      120,
    ),
    make(
      "Wobbly, four gaps",
      wobbly,
      gaps(
        wobbly,
        [
          [0.05, 12],
          [0.3, 9],
          [0.52, 15],
          [0.8, 11],
        ],
        5,
      ),
      120,
      120,
    ),
    make(
      "Speech bubble",
      bubble,
      gaps(
        bubble,
        [
          [0.2, 12],
          [0.82, 10],
        ],
        4,
      ),
      120,
      90,
    ),
  ];
}

const insideAny = (rings: readonly (readonly P[])[], x: number, y: number) => {
  let c = false;
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[i]!;
      const b = r[j]!;
      if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c;
    }
  return c;
};

/** A random closed shape with gaps, sometimes with loose strokes inside. The click is the spot furthest from ink. */
export function randomArea(seed: number): Case {
  const r = random(seed);
  const n = 3 + ((r() * 9) | 0);
  const corners = r() < 0.5;
  const squash = 0.55 + r() * 0.45;
  let base: P[] = [];
  for (let i = 0; i < n; i++) {
    const a = ((i + (r() - 0.5) * 0.5) / n) * TAU;
    const R = 55 + r() * 45;
    base.push(P(120 + R * Math.cos(a), 120 + R * squash * Math.sin(a)));
  }
  // Rounded shapes by cutting corners three times.
  if (!corners)
    for (let k = 0; k < 3; k++)
      base = base.flatMap((p, i) => {
        const q = base[(i + 1) % base.length]!;
        return [
          P(p.x * 0.75 + q.x * 0.25, p.y * 0.75 + q.y * 0.25),
          P(p.x * 0.25 + q.x * 0.75, p.y * 0.25 + q.y * 0.75),
        ];
      });
  const w = 1 + r() * 7;
  const count = 1 + ((r() * 5) | 0);
  const lines = gaps(
    base,
    Array.from({ length: count }, (_, i) => [(i + 0.2 + r() * 0.5) / count, 2 + r() * 16] as [number, number]),
    w,
    r() < 0.8 ? 1 : 0,
  );
  const inner = (r() * 4) | 0;
  for (let i = 0; i < inner; i++) {
    const [x, y, a, l] = [85 + r() * 70, 90 + r() * 60, r() * 6.28, 10 + r() * 30];
    lines.push(ink(dense([P(x, y), P(x + l * Math.cos(a), y + l * Math.sin(a))], false), 1 + r() * 3));
  }
  let best: [number, number, number] | null = null;
  for (let y = 30; y < 215; y += 6)
    for (let x = 20; x < 225; x += 6) {
      if (!insideAny([base], x, y)) continue;
      let d = Infinity;
      for (const l of lines) for (const p of l.points) d = Math.min(d, Math.hypot(p.x - x, p.y - y) - p.w / 2);
      if (!best || d > best[0]) best = [d, x, y];
    }
  return { name: `#${seed}`, truth: base, lines, click: P(best![1], best![2]), kind: inner ? "detail" : "plain" };
}

/** Two rooms sharing an inked wall with a gap. Filling one must not fill the other. */
export function twoRooms(seed: number): Case {
  const r = random(seed);
  const [x0, x1, y0, y1] = [20 + r() * 30, 170 + r() * 50, 30 + r() * 30, 150 + r() * 60];
  const middle = x0 + (x1 - x0) * (0.25 + r() * 0.5);
  const w = 1 + r() * 5;
  const g = 4 + r() * 14;
  const at = y0 + (y1 - y0 - g) * (0.15 + r() * 0.7);
  const left = r() < 0.5;
  const box = [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)];
  const lines = [
    ...gaps(box, [[0.02 + r() * 0.2, 3 + r() * 10]], w),
    ink(dense([P(middle, y0 + 1), P(middle, at)], false), w),
    ink(dense([P(middle, at + g), P(middle, y1 - 1)], false), w),
  ];
  const [a, b] = left ? [x0, middle] : [middle, x1];
  return {
    name: `#room${seed}`,
    truth: [P(a, y0), P(b, y0), P(b, y1), P(a, y1)],
    lines,
    click: P((a + b) / 2, (y0 + y1) / 2),
    kind: "rooms",
  };
}

/**
 * How well a fill matches the true area, ignoring cells under ink. `bare` is the thickest unfilled patch in drawing
 * units, which is what an eye notices, and `leak` is the share of the area spilled outside, in percent.
 */
export function score(c: Case, options: FillOptions = {}) {
  const result = bucketFill(c.lines, c.click, options);
  if ("error" in result) return { name: c.name, fail: result.error, ok: false };
  const S = 3;
  const W = 240 * S;
  const H = 240 * S;
  const { wall } = rasterise(c.lines, { width: W, height: H, scale: S, left: 0, top: 0 });
  const truths = c.hole ? [c.truth, c.hole] : [c.truth];
  let area = 0;
  let leak = 0;
  let missing = 0;
  let miss = new Uint8Array(W * H);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      const t = insideAny(truths, i / S, j / S);
      const f = insideAny(result.rings, i / S, j / S);
      if (t) area++;
      if (wall[k]) continue;
      if (t && !f) {
        miss[k] = 1;
        missing++;
      }
      if (f && !t) leak++;
    }
  // Peel the unfilled cells a layer at a time to find how thick the thickest patch is.
  let thick = 0;
  while (missing) {
    thick++;
    const next = new Uint8Array(W * H);
    missing = 0;
    for (let j = 1; j < H - 1; j++)
      for (let i = 1; i < W - 1; i++) {
        const k = j * W + i;
        if (miss[k] && miss[k - 1] && miss[k + 1] && miss[k - W] && miss[k + W]) {
          next[k] = 1;
          missing++;
        }
      }
    miss = next;
  }
  const bare = (2 * thick) / S;
  const spilled = (100 * leak) / area;
  return { name: c.name, bare, leak: spilled, ok: bare <= 1.5 && spilled <= 1.5 };
}
