// What the canvas screens share: editing state, canvas preferences and panel sizes.
import type { CanvasKit } from "canvaskit-wasm";
import type { StoreApi } from "zustand/vanilla";
import type { Workspace } from "../project/workspace";
import { createEditing, type Editing } from "./editing";
import { createLayout, type LayoutStore } from "./layout";
import { createCanvasPreferences, type CanvasPreferences } from "./preferences";

export interface CanvasParts {
  editing: Editing;
  preferences: StoreApi<CanvasPreferences>;
  layout: LayoutStore;
  /** Starts CanvasKit. Tests pass one that never finishes. */
  loadKit: () => Promise<CanvasKit>;
}

export const createCanvasParts = (workspace: Workspace, loadKit: () => Promise<CanvasKit>): CanvasParts => ({
  loadKit,
  editing: createEditing(workspace),
  preferences: createCanvasPreferences(),
  layout: createLayout(),
});
