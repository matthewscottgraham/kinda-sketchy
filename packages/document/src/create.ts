import { newId } from "./ids";
import type { Canvas, DocumentState, Layer, Palette } from "./types";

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
  layers: [createLayer("Layer 1")],
});

export const createProject = (name: string): DocumentState => ({
  project: { id: newId(), name, colorSpace: "srgb", canvases: [], palettes: [] },
  canvases: {},
});

export const SHAPE_NAMES = { rect: "Rectangle", ellipse: "Ellipse", polygon: "Polygon", line: "Line" } as const;

/** What each type of object is called in lists and menus. */
export const OBJECT_NAMES = {
  ...SHAPE_NAMES,
  path: "Path",
  group: "Group",
  stroke: "Stroke",
  reference: "Reference",
} as const;

export const createPalette = (name: string): Palette => ({
  id: newId(),
  name,
  groups: [{ id: newId(), name: "Colours", swatches: [] }],
});
