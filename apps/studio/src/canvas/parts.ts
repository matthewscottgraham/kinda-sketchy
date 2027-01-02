// What the canvas screens share: editing state, brushes, canvas preferences, panel sizes and where panels sit.
import type { CanvasKit } from "canvaskit-wasm";
import type { StoreApi } from "zustand/vanilla";
import { createRecentColours, type RecentColours } from "../colour/recent";
import type { Workspace } from "../project/workspace";
import { createBrushes, type Brushes } from "./brushes";
import { createPanelDocks, type PanelDocksStore } from "./docksStore";
import { createEditing, type Editing } from "./editing";
import { createLayout, type LayoutStore } from "./layout";
import { createFontLibrary, type FontLibrary } from "./fonts";
import { createReferencePictures, type ReferencePictures } from "./references";
import { createCanvasPreferences, type CanvasPreferences } from "./preferences";

export interface CanvasParts {
  editing: Editing;
  brushes: Brushes;
  preferences: StoreApi<CanvasPreferences>;
  layout: LayoutStore;
  /** Where each panel sits, on this computer. */
  docks: PanelDocksStore;
  colours: RecentColours;
  pictures: ReferencePictures;
  /** The fonts this computer has, and the faces the canvas draws text with. */
  fonts: FontLibrary;
  /** Starts CanvasKit. Tests pass one that never finishes. */
  loadKit: () => Promise<CanvasKit>;
}

export const createCanvasParts = (workspace: Workspace, loadKit: () => Promise<CanvasKit>): CanvasParts => ({
  loadKit,
  editing: createEditing(workspace),
  brushes: createBrushes(),
  preferences: createCanvasPreferences(),
  layout: createLayout(),
  docks: createPanelDocks(),
  colours: createRecentColours(),
  pictures: createReferencePictures((file) => workspace.readReference(file), loadKit),
  fonts: createFontLibrary(workspace.fonts, loadKit),
});
