// Made-up projects for tests and for the sample script. The same seed always gives the same project.
import {
  BLEND_MODES,
  MASK_KINDS,
  DEFAULT_EXPORT,
  DEFAULT_FPS,
  IDENTITY,
  type Canvas,
  type DocumentState,
  type Effect,
  type Fill,
  type Layer,
  type Palette,
  type PathShape,
  type Region,
  type Sequence,
  type Reference,
  type SceneObject,
  type Shape,
  type Stroke,
  type TextBox,
  guideAngle,
} from "./types";

export function random(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const round = (v: number, places = 2) => Number(v.toFixed(places)) || 0;
const hex = (r: () => number) =>
  `#${Math.floor(r() * 0xffffff)
    .toString(16)
    .padStart(6, "0")}`;

/** Mostly plain colours, sometimes a gradient with two to four stops. */
function fillOf(r: () => number): Fill {
  if (r() < 0.75) return hex(r);
  const point = () => ({ x: round(r() * 100), y: round(r() * 100) });
  const count = 2 + Math.floor(r() * 3);
  return {
    kind: r() < 0.5 ? "linear" : "radial",
    from: point(),
    to: point(),
    stops: Array.from({ length: count }, (_, i) => ({ at: round(i / (count - 1), 3), colour: hex(r) })),
  };
}

/** One shape of each type in turn, with every optional field sometimes set. */
export function shape(seed: number, id: string): Shape {
  const r = random(seed);
  const base = {
    id,
    transform: [1, 0, 0, 1, round(r() * 1800), round(r() * 1000)] as const,
    opacity: r() < 0.7 ? 1 : round(r()),
    visible: r() < 0.9,
    locked: r() < 0.1,
  };
  const paint = {
    fill: r() < 0.8 ? fillOf(r) : null,
    stroke: r() < 0.5 ? hex(r) : null,
    strokeWidth: round(1 + r() * 8),
  };
  const [width, height] = [round(10 + r() * 300), round(10 + r() * 300)];
  switch (seed % 4) {
    case 0:
      return { type: "rect", ...base, ...paint, width, height, radius: r() < 0.5 ? 0 : round(r() * 20) };
    case 1:
      return { type: "ellipse", ...base, ...paint, width, height };
    case 2:
      return { type: "polygon", ...base, ...paint, width, height, sides: 3 + Math.floor(r() * 6) };
    default:
      return {
        type: "line",
        ...base,
        x1: 0,
        y1: 0,
        x2: width,
        y2: round(r() * 100),
        stroke: hex(r),
        strokeWidth: round(1 + r() * 8),
      };
  }
}

/**
 * One of every kind of effect, so a round trip covers them all. `seed` picks which. The sizes are small on
 * purpose: these canvases are drawn in tests, and a wide blur over a whole canvas costs seconds.
 */
export function effectsFor(seed: number, id: string): Effect[] {
  const r = random(seed);
  const on = r() < 0.85;
  switch (seed % 5) {
    case 0:
      return [{ kind: "blur", id, on, radius: round(r() * 12) }];
    case 1:
      return [
        {
          kind: "shadow",
          id,
          on,
          x: round((r() - 0.5) * 20),
          y: round((r() - 0.5) * 20),
          radius: round(r() * 8),
          spread: r() < 0.5 ? 0 : round(r() * 4),
          colour: hex(r),
        },
      ];
    case 2:
      return [{ kind: "glow", id, on, radius: round(r() * 10), colour: hex(r), inside: r() < 0.5 }];
    case 3:
      return [{ kind: "outline", id, on, width: round(1 + r() * 4), colour: hex(r) }];
    default:
      return [
        {
          kind: "adjust",
          id,
          on,
          brightness: round(r() - 0.5),
          contrast: round(r() - 0.5),
          saturation: round(r() - 0.5),
          hue: Math.round((r() - 0.5) * 360),
          ...(r() < 0.5 ? { tint: { colour: hex(r), amount: round(r()) } } : {}),
        },
      ];
  }
}

/** A box of words, upright or slanted, with every alignment in turn. */
export function textBox(seed: number, id: string): TextBox {
  const r = random(seed);
  const aligns = ["left", "centre", "right"] as const;
  return {
    type: "text",
    id,
    transform: [1, 0, 0, 1, round(r() * 1800), round(r() * 1000)],
    opacity: r() < 0.8 ? 1 : round(r()),
    visible: true,
    locked: false,
    text: ["Hamburgefonstiv", "Two\nlines", "one word"][seed % 3]!,
    font: {
      family: ["Helvetica", "Georgia", "Menlo"][seed % 3]!,
      weight: 100 * (1 + Math.floor(r() * 9)),
      italic: r() < 0.5,
    },
    size: round(8 + r() * 60),
    lineHeight: r() < 0.5 ? 1 : round(1 + r()),
    letterSpacing: r() < 0.5 ? 0 : round(r() * 4),
    align: aligns[seed % 3]!,
    width: round(40 + r() * 400),
    height: round(20 + r() * 200),
    fill: r() < 0.8 ? fillOf(r) : null,
    stroke: r() < 0.3 ? hex(r) : null,
    strokeWidth: round(1 + r() * 8),
  };
}

/** An outline of points, open or closed, with some curved and some sharp. */
export function pathShape(seed: number, id: string): PathShape {
  const r = random(seed);
  const span = (by: number) => round((r() - 0.5) * by);
  return {
    type: "path",
    id,
    transform: [1, 0, 0, 1, round(r() * 1800), round(r() * 1000)],
    opacity: 1,
    visible: true,
    locked: false,
    fill: r() < 0.6 ? fillOf(r) : null,
    stroke: r() < 0.6 ? hex(r) : null,
    strokeWidth: round(1 + r() * 6),
    closed: r() < 0.6,
    nodes: Array.from({ length: 2 + Math.floor(r() * 5) }, () => {
      const curve = r() < 0.5;
      const [outX, outY] = curve ? [span(40), span(40)] : [0, 0];
      return { x: span(300), y: span(300), inX: -outX || 0, inY: -outY || 0, outX, outY };
    }),
    holes:
      r() < 0.3
        ? [
            [
              { x: 10, y: 10, inX: 0, inY: 0, outX: 0, outY: 0 },
              { x: 10, y: 30, inX: 0, inY: 0, outX: 0, outY: 0 },
              { x: 30, y: 30, inX: 0, inY: 0, outX: 0, outY: 0 },
            ],
          ]
        : [],
  };
}

export function stroke(seed: number, nodeCount = 20): Stroke {
  const r = random(seed);
  const span = (by: number) => round((r() - 0.5) * by);
  let [x, y] = [r() * 1900, r() * 1000];
  return {
    type: "stroke",
    id: `s${seed.toString(36)}`,
    transform: r() < 0.8 ? IDENTITY : [1, 0, 0, 1, span(100), span(100)],
    opacity: r() < 0.5 ? 1 : round(r()),
    visible: true,
    locked: false,
    color: hex(r),
    brush: {
      id: ["ink", "pencil", "colour"][seed % 3]!,
      kind: (["ink", "pencil", "colour"] as const)[seed % 3]!,
      size: round(1 + r() * 20),
      pressure: round(r()),
      taper: round(r()),
      opacity: r() < 0.5 ? 1 : round(r()),
    },
    seed,
    start: r() < 0.7 ? 0 : round(r() * 100),
    blunt: [r() < 0.2, r() < 0.2],
    nodes: Array.from({ length: nodeCount }, () => {
      [x, y] = [x + span(60), y + span(60)];
      const [outX, outY] = [span(30), span(30)];
      return {
        x: round(x),
        y: round(y),
        inX: -outX || 0,
        inY: -outY || 0,
        outX,
        outY,
        pressure: round(r(), 3),
        width: 1,
      };
    }),
  };
}

/** A reference picture placed somewhere on the canvas, sometimes scaled down and faded. */
export function reference(seed: number, id: string): Reference {
  const r = random(seed);
  const scale = round(0.25 + r() * 0.75);
  return {
    type: "reference",
    id,
    transform: [scale, 0, 0, scale, round(r() * 800), round(r() * 400)],
    opacity: r() < 0.5 ? 1 : round(0.3 + r() * 0.5),
    visible: true,
    locked: r() < 0.5,
    file: `sketch-${seed % 97}--${(seed * 7919).toString(16).padStart(16, "0").slice(-16)}.${r() < 0.5 ? "png" : "jpg"}`,
    width: 200 + Math.floor(r() * 1800),
    height: 200 + Math.floor(r() * 1800),
  };
}

/**
 * Canvases, layers and nested groups of every shape the format allows. `text` is left out for the saved sample of
 * version 1, which was written before text boxes and must still read back byte for byte. `effects`, which covers
 * masks too, is asked for by the file tests: it is off by default because drawing a filter costs seconds on a
 * machine with no graphics card, which is what the drawing tests run on.
 */
export function randomState(seed: number, text = true, effects = false): DocumentState {
  const r = random(seed);
  let count = 0;
  const id = (kind: string) => `${kind}${seed.toString(36)}x${(count++).toString(36)}`;
  // Now and then a blend mode, or clipped to what is below.
  // Masks and effects draw from a stream of their own, and number their own ids, so adding them left every other
  // random choice, and every other id, exactly as it was.
  const e = random(seed * 7919 + 13);
  let effectCount = 0;
  const effectId = () => `e${seed.toString(36)}x${(effectCount++).toString(36)}`;
  const compositing = () => ({
    ...(r() < 0.15 ? { blend: BLEND_MODES[1 + Math.floor(r() * (BLEND_MODES.length - 1))]! } : {}),
    ...(r() < 0.1 ? { clip: true } : {}),
    ...(effects && e() < 0.1 ? { mask: MASK_KINDS[Math.floor(e() * MASK_KINDS.length)]! } : {}),
    ...(effects && e() < 0.15 ? { effects: effectsFor(seed * 100 + effectCount, effectId()) } : {}),
  });
  const objects = (depth: number): SceneObject[] =>
    Array.from({ length: 1 + Math.floor(r() * 4) }, (): SceneObject => ({
      ...(depth < 3 && r() < 0.3
        ? {
            type: "group",
            id: id("g"),
            name: "Arm",
            transform: IDENTITY,
            opacity: 0.5,
            visible: true,
            locked: r() < 0.2,
            children: r() < 0.2 ? [] : objects(depth + 1),
          }
        : r() < 0.4
          ? { ...stroke(seed * 1000 + count, 3), id: id("s") }
          : r() < 0.2
            ? pathShape(seed * 1000 + count, id("p"))
            : count % 11 === 5
              ? reference(seed * 1000 + count, id("r"))
              : text && count % 7 === 3
                ? textBox(seed * 1000 + count, id("t"))
                : shape(seed * 1000 + count, id("h"))),
      ...compositing(),
    }));
  const layer = (i: number): Layer => ({
    ...compositing(),
    id: id("l"),
    name: `Layer ${i + 1}`,
    visible: r() < 0.8,
    locked: r() < 0.2,
    opacity: 1,
    objects: objects(0),
  });
  // Sequences point at the canvas's own regions, sometimes at one region twice.
  const sequences = (regions: readonly Region[]): Sequence[] =>
    regions.length && r() < 0.9
      ? [
          {
            id: id("q"),
            name: "Walk",
            fps: r() < 0.5 ? DEFAULT_FPS : 24,
            loop: r() < 0.7,
            frames: [...regions, regions[0]!].map((n) => ({
              id: id("f"),
              region: n.id,
              ...(r() < 0.3 ? { hold: 2 } : {}),
            })),
          },
        ]
      : [];
  const canvases = Array.from({ length: 1 + Math.floor(r() * 3) }, (): Canvas => ({
    id: id("c"),
    width: 1920,
    height: 1080,
    background: r() < 0.7 ? "#ffffff" : r() < 0.5 ? null : hex(r),
    layers: Array.from({ length: 1 + Math.floor(r() * 3) }, (_, i) => layer(i)),
    guides:
      r() < 0.5
        ? []
        : [
            {
              id: id("u"),
              axis: r() < 0.5 ? "x" : "y",
              at: round(r() * 1000),
              // Half of them lean, so a turned guide goes through the file tests as often as a straight one.
              // Drawn from a stream of its own, so every other choice and id is where it was before angles.
              ...(e() < 0.5 ? { angle: guideAngle(e() * 178 - 89) } : {}),
            },
          ],
    // Left out of the generated projects on purpose: the saved sample of version 1 has none, and adding
    // one here would shift every id after it. Perspective has round-trip tests of its own in files.test.ts.
    perspective: null,
    symmetry: null,
    regions: Array.from({ length: Math.floor(r() * 3) }, (_, i): Region => {
      const x = Math.floor(r() * 1000);
      const y = Math.floor(r() * 600);
      return {
        id: id("n"),
        name: r() < 0.2 ? `Walk / ${i + 1}` : `Region ${i + 1}`,
        tags: r() < 0.5 ? [] : ["portrait", "hero"].slice(0, 1 + Math.floor(r() * 2)),
        x,
        y,
        width: 1 + Math.floor(r() * 400),
        height: 1 + Math.floor(r() * 400),
        ...(r() < 0.5 ? { pivot: { x: round(r() * 200), y: round(r() * 200) } } : {}),
        ...(r() < 0.3 ? { scope: [id("l")] } : {}),
        trim: r() < 0.5,
        include: r() < 0.8,
      };
    }),
    sequences: [],
    // The same draws as before profiles, so the saved sample of version 1 still matches.
    export:
      r() < 0.5
        ? DEFAULT_EXPORT
        : { profile: "images", scale: 2, pattern: "{canvas}-{region}", ...(r() < 0.5 ? { byLayer: true } : {}) },
  }));
  // Some swatches are see-through, and some have names.
  const swatch = () => {
    const colour =
      r() < 0.3
        ? `${hex(r)}${Math.floor(r() * 254)
            .toString(16)
            .padStart(2, "0")}`
        : hex(r);
    return r() < 0.5 ? { colour } : { colour, name: `Swatch ${Math.floor(r() * 100)}` };
  };
  const palettes = Array.from({ length: Math.floor(r() * 3) }, (_, i): Palette => ({
    id: id("t"),
    name: `Palette ${i + 1}`,
    groups: Array.from({ length: 1 + Math.floor(r() * 3) }, (_, g) => ({
      id: id("g"),
      name: `Group ${g + 1}`,
      swatches: Array.from({ length: Math.floor(r() * 6) }, swatch),
    })),
  }));
  for (const [i, c] of canvases.entries()) canvases[i] = { ...c, sequences: sequences(c.regions) };
  return {
    project: {
      id: id("p"),
      name: `Project ${seed}`,
      colorSpace: "srgb",
      // Groups are left out for the same reason as perspective: the saved sample of version 1 has none. They have
      // round-trip tests of their own in files.test.ts.
      groups: [],
      canvases: canvases.map((c, i) => ({ id: c.id, name: `Canvas ${i + 1}` })),
      palettes,
    },
    canvases: Object.fromEntries(canvases.map((c) => [c.id, c])),
  };
}
