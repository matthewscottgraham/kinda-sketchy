// Made-up projects for tests and for the sample script. The same seed always gives the same project.
import { IDENTITY, type DocumentState, type Layer, type SceneObject, type Stroke } from "./types";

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

export function stroke(seed: number, nodeCount = 20): Stroke {
  const r = random(seed);
  const span = (by: number) => round((r() - 0.5) * by);
  let [x, y] = [r() * 1900, r() * 1000];
  return {
    type: "stroke",
    id: `s${seed.toString(36)}`,
    transform: r() < 0.8 ? IDENTITY : [1, 0, 0, 1, span(100), span(100)],
    opacity: r() < 0.5 ? 1 : round(r()),
    color: `#${Math.floor(r() * 0xffffff)
      .toString(16)
      .padStart(6, "0")}`,
    brush: { id: "sketch", size: round(1 + r() * 20) },
    seed,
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
            children: r() < 0.2 ? [] : objects(depth + 1),
          }
        : { ...stroke(seed * 1000 + count, 3), id: id("s") },
    );
  const layer = (i: number): Layer => ({
    id: id("l"),
    name: `Layer ${i + 1}`,
    visible: r() < 0.8,
    locked: r() < 0.2,
    opacity: 1,
    objects: objects(0),
  });
  const canvases = Array.from({ length: 1 + Math.floor(r() * 3) }, () => ({
    id: id("c"),
    width: 1920,
    height: 1080,
    layers: Array.from({ length: 1 + Math.floor(r() * 3) }, (_, i) => layer(i)),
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
