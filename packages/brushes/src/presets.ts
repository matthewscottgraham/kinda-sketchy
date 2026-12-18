// The brushes that come with the app. A stroke keeps a copy of its settings, so these can change without
// changing old drawings.
import type { BrushSettings } from "@kinda-sketchy/document";

export interface BrushPreset {
  readonly name: string;
  readonly settings: BrushSettings;
}

export const PRESETS: readonly BrushPreset[] = [
  { name: "Ink", settings: { id: "ink", kind: "ink", size: 6, pressure: 0.85, taper: 0.5, opacity: 1 } },
  { name: "Fine Liner", settings: { id: "fine-liner", kind: "ink", size: 3, pressure: 0.2, taper: 0, opacity: 1 } },
  { name: "Brush Pen", settings: { id: "brush-pen", kind: "ink", size: 14, pressure: 0.95, taper: 1, opacity: 1 } },
  { name: "Sketch", settings: { id: "sketch", kind: "pencil", size: 5, pressure: 0.5, taper: 0, opacity: 0.9 } },
  {
    name: "Soft Shading",
    settings: { id: "shading", kind: "pencil", size: 18, pressure: 0.5, taper: 0, opacity: 0.6 },
  },
  { name: "Marker", settings: { id: "marker", kind: "colour", size: 16, pressure: 0.3, taper: 0, opacity: 0.7 } },
  { name: "Flat Colour", settings: { id: "flat", kind: "colour", size: 24, pressure: 0, taper: 0, opacity: 1 } },
];

export const presetById = (id: string) => PRESETS.find((p) => p.settings.id === id);

/** Sizes the brush size control steps through, in canvas pixels. */
export const BRUSH_SIZE_MIN = 0.5;
export const BRUSH_SIZE_MAX = 200;
