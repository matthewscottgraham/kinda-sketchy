// How the canvas looks around and behind the artwork. These belong to the app, not to a project.
import { createStore } from "zustand/vanilla";
import { loadRemembered, saveRemembered } from "../shell/remembered";

export interface CanvasPreferences {
  checker: { size: number; light: string; dark: string };
  /** The grid is drawn and snapped to only while shown. Its size is in canvas pixels. */
  grid: { show: boolean; size: number };
  /** Snapping to points, edges, centres, guides and the grid. */
  snap: boolean;
  /** Whether a canvas's perspective is drawn. The guides and the symmetry are always drawn. */
  perspective: boolean;
  /** Stops the guides, the vanishing points and the symmetry centre being picked up by accident. */
  guidesLocked: boolean;
  /** Region outlines are drawn with every tool, not only the region tool. */
  regions: boolean;
  /** The timeline is open along the bottom of the canvas area, rather than folded away. */
  timeline: boolean;
}

const USUAL: CanvasPreferences = {
  checker: { size: 8, light: "#ffffff", dark: "#d6d6d6" },
  grid: { show: false, size: 16 },
  snap: true,
  perspective: true,
  guidesLocked: false,
  regions: false,
  timeline: true,
};
const KEY = "canvas";

const isHex = (v: unknown) => typeof v === "string" && /^#[0-9a-f]{6}$/.test(v);
const validChecker = (c: CanvasPreferences["checker"] | undefined) =>
  !!c && Number.isInteger(c.size) && c.size >= 2 && c.size <= 64 && isHex(c.light) && isHex(c.dark);
const validGrid = (g: CanvasPreferences["grid"] | undefined) =>
  !!g && typeof g.show === "boolean" && typeof g.size === "number" && g.size >= GRID_MIN && g.size <= GRID_MAX;
const valid = (v: unknown): v is Partial<CanvasPreferences> =>
  typeof v === "object" && v !== null && validChecker((v as CanvasPreferences).checker);

export const CHECKER_SIZES = [4, 8, 16, 32] as const;
export const GRID_MIN = 1;
export const GRID_MAX = 1000;

/** Settings saved by an older version keep what they have and take the usual value for the rest. */
function load(): CanvasPreferences {
  const saved = loadRemembered<Partial<CanvasPreferences>>(KEY, USUAL, valid);
  return {
    checker: saved.checker ?? USUAL.checker,
    grid: validGrid(saved.grid) ? saved.grid! : USUAL.grid,
    snap: typeof saved.snap === "boolean" ? saved.snap : USUAL.snap,
    perspective: typeof saved.perspective === "boolean" ? saved.perspective : USUAL.perspective,
    guidesLocked: typeof saved.guidesLocked === "boolean" ? saved.guidesLocked : USUAL.guidesLocked,
    regions: typeof saved.regions === "boolean" ? saved.regions : USUAL.regions,
    timeline: typeof saved.timeline === "boolean" ? saved.timeline : USUAL.timeline,
  };
}

export function createCanvasPreferences() {
  const store = createStore<CanvasPreferences>(load);
  store.subscribe((s) => saveRemembered(KEY, s));
  return store;
}
