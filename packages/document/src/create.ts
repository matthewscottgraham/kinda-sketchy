import { newId } from "./ids";
import type { Line } from "@kinda-sketchy/geometry";
import {
  DEFAULT_EXPORT,
  type Canvas,
  type DocumentState,
  type Guide,
  type Layer,
  type Palette,
  type Region,
} from "./types";

export const createLayer = (name: string): Layer => ({
  id: newId(),
  name,
  visible: true,
  locked: false,
  opacity: 1,
  objects: [],
});

export const createCanvas = (width: number, height: number): Canvas => ({
  id: newId(),
  width,
  height,
  background: "#ffffff",
  guides: [],
  perspective: null,
  symmetry: null,
  regions: [],
  sequences: [],
  export: DEFAULT_EXPORT,
  layers: [createLayer("Layer 1")],
});

/** A region around a box, rounded out to whole pixels. */
export function createRegion(name: string, box: { x: number; y: number; width: number; height: number }): Region {
  const x = Math.floor(box.x);
  const y = Math.floor(box.y);
  return {
    id: newId(),
    name,
    tags: [],
    x,
    y,
    width: Math.max(1, Math.ceil(box.x + box.width) - x),
    height: Math.max(1, Math.ceil(box.y + box.height) - y),
    trim: false,
    include: true,
  };
}

export const createProject = (name: string): DocumentState => ({
  project: { id: newId(), name, colorSpace: "srgb", groups: [], canvases: [], palettes: [] },
  canvases: {},
});

export const SHAPE_NAMES = { rect: "Rectangle", ellipse: "Ellipse", polygon: "Polygon", line: "Line" } as const;

/** What each type of object is called in lists and menus. */
export const OBJECT_NAMES = {
  ...SHAPE_NAMES,
  path: "Path",
  text: "Text",
  group: "Group",
  stroke: "Stroke",
  reference: "Reference",
} as const;

export const createPalette = (name: string): Palette => ({
  id: newId(),
  name,
  groups: [{ id: newId(), name: "Colours", swatches: [] }],
});

/**
 * A guide as a line on the canvas. An "x" guide runs down through (at, 0), a "y" guide across through (0, at),
 * each leaning by its angle, clockwise on screen.
 */
export function guideLine(guide: Guide): Line {
  const radians = ((guide.angle ?? 0) * Math.PI) / 180;
  const [c, s] = [Math.cos(radians), Math.sin(radians)];
  return guide.axis === "x"
    ? { at: { x: guide.at, y: 0 }, dx: s, dy: c }
    : { at: { x: 0, y: guide.at }, dx: c, dy: -s };
}
