// Made-up projects for tests and for the sample script. The same seed always gives the same project.
import {
  IDENTITY,
  type Canvas,
  type DocumentState,
  type Layer,
  type PathShape,
  type SceneObject,
  type Shape,
  type Stroke,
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
  const paint = { fill: r() < 0.8 ? hex(r) : null, stroke: r() < 0.5 ? hex(r) : null, strokeWidth: round(1 + r() * 8) };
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
    fill: r() < 0.6 ? hex(r) : null,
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

/** Canvases, layers and nested groups of every shape the format allows. */
export function randomState(seed: number): DocumentState {
  const r = random(seed);
  let count = 0;
  const id = (kind: string) => `${kind}${seed.toString(36)}x${(count++).toString(36)}`;
  const objects = (depth: number): SceneObject[] =>
    Array.from({ length: 1 + Math.floor(r() * 4) }, () =>
      depth < 3 && r() < 0.3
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
            : shape(seed * 1000 + count, id("h")),
    );
  const layer = (i: number): Layer => ({
    id: id("l"),
    name: `Layer ${i + 1}`,
    visible: r() < 0.8,
    locked: r() < 0.2,
    opacity: 1,
    objects: objects(0),
  });
  const canvases = Array.from({ length: 1 + Math.floor(r() * 3) }, (): Canvas => ({
    id: id("c"),
    width: 1920,
    height: 1080,
    background: r() < 0.7 ? "#ffffff" : r() < 0.5 ? null : hex(r),
    layers: Array.from({ length: 1 + Math.floor(r() * 3) }, (_, i) => layer(i)),
    guides: r() < 0.5 ? [] : [{ id: id("u"), axis: r() < 0.5 ? "x" : "y", at: round(r() * 1000) }],
  }));
  return {
    project: {
      id: id("p"),
      name: `Project ${seed}`,
      colorSpace: "srgb",
      canvases: canvases.map((c, i) => ({ id: c.id, name: `Canvas ${i + 1}` })),
    },
    canvases: Object.fromEntries(canvases.map((c) => [c.id, c])),
  };
}
