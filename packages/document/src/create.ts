import { newId } from "./ids";
import type { Canvas, DocumentState, Layer } from "./types";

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
  layers: [createLayer("Layer 1")],
});

export const createProject = (name: string): DocumentState => ({
  project: { id: newId(), name, colorSpace: "srgb", canvases: [] },
  canvases: {},
});

export const SHAPE_NAMES = { rect: "Rectangle", ellipse: "Ellipse", polygon: "Polygon", line: "Line" } as const;
