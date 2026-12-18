// What the canvas screens share: editing state, brushes, canvas preferences and panel sizes.
import type { CanvasKit } from "canvaskit-wasm";
import type { StoreApi } from "zustand/vanilla";
import { createRecentColours, type RecentColours } from "../colour/recent";
import type { Workspace } from "../project/workspace";
import { createBrushes, type Brushes } from "./brushes";
import { createEditing, type Editing } from "./editing";
import { createLayout, type LayoutStore } from "./layout";
import { createReferencePictures, type ReferencePictures } from "./references";
import { createCanvasPreferences, type CanvasPreferences } from "./preferences";

export interface CanvasParts {
  editing: Editing;
  brushes: Brushes;
  preferences: StoreApi<CanvasPreferences>;
  layout: LayoutStore;
  colours: RecentColours;
  pictures: ReferencePictures;
  /** Starts CanvasKit. Tests pass one that never finishes. */
  loadKit: () => Promise<CanvasKit>;
}

export const createCanvasParts = (workspace: Workspace, loadKit: () => Promise<CanvasKit>): CanvasParts => ({
  loadKit,
  editing: createEditing(workspace),
  brushes: createBrushes(),
  preferences: createCanvasPreferences(),
  layout: createLayout(),
  colours: createRecentColours(),
  pictures: createReferencePictures((file) => workspace.readReference(file), loadKit),
});
