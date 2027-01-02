import { newId } from "./ids";
import type { Line } from "@kinda-sketchy/geometry";
import {
  DEFAULT_EXPORT,
  guideAngle,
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
 * each turned by its angle clockwise on screen, the way Rotate turns an object.
 */
export function guideLine(guide: Guide): Line {
  const radians = ((guide.angle ?? 0) * Math.PI) / 180;
  const [c, s] = [Math.cos(radians), Math.sin(radians)];
  return guide.axis === "x"
    ? { at: { x: guide.at, y: 0 }, dx: -s, dy: c }
    : { at: { x: 0, y: guide.at }, dx: c, dy: s };
}

/** Where a guide turned by `angle` and passing through `p` crosses the edge it is measured from. */
export const guideCrossing = (axis: "x" | "y", p: { x: number; y: number }, angle: number) => {
  const lean = Math.tan((angle * Math.PI) / 180);
  return axis === "x" ? p.x + lean * p.y : p.y - lean * p.x;
};

/** The angle a guide needs to run along a direction on the canvas, and which axis it is measured from. */
export function guideAlong(dx: number, dy: number): { axis: "x" | "y"; angle: number } {
  const down = Math.abs(dy) >= Math.abs(dx);
  // Pointing the direction down the canvas, or to the right, so a line and its reverse give the same guide.
  const back = down ? dy < 0 : dx < 0;
  const [x, y] = back ? [-dx, -dy] : [dx, dy];
  const radians = down ? Math.atan2(-x, y) : Math.atan2(y, x);
  return { axis: down ? "x" : "y", angle: guideAngle((radians * 180) / Math.PI) };
}
