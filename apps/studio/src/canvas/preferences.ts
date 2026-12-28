// How the canvas looks around and behind the artwork. These belong to the app, not to a project.
import { createStore } from "zustand/vanilla";
import { loadRemembered, saveRemembered } from "../shell/remembered";

export interface CanvasPreferences {
  checker: { size: number; light: string; dark: string };
  /** The grid is drawn only while shown. See {@link GridPreferences}. */
  grid: GridPreferences;
  /** Snapping to points, edges, centres, guides and the grid. */
  snap: boolean;
  /** Whether a canvas's straight guides are drawn. The symmetry is always drawn. */
  guides: boolean;
  /** Whether a canvas's perspective is drawn. */
  perspective: boolean;
  /** Stops the guides, the vanishing points and the symmetry centre being picked up by accident. */
  guidesLocked: boolean;
  /** Region outlines are drawn with every tool, not only the region tool. */
  regions: boolean;
  /** The timeline is open along the bottom of the canvas area, rather than folded away. */
  timeline: boolean;
}

/** How the grid is drawn and used. The same in every project, as the grid belongs to the app. */
export interface GridPreferences {
  show: boolean;
  /** The cell size in canvas pixels. */
  size: number;
  /** How many parts each cell is split into. One draws no inner lines. */
  subdivisions: number;
  /** Whether a drag is pulled onto the grid, on top of the snapping switch. */
  snap: boolean;
  /** From see-through to solid. */
  opacity: number;
  /** `#rrggbb`. */
  colour: string;
  /** Stops the spacing, subdivisions, colour and opacity being changed by accident. */
  locked: boolean;
}

const USUAL: CanvasPreferences = {
  checker: { size: 8, light: "#ffffff", dark: "#d6d6d6" },
  grid: { show: false, size: 16, subdivisions: 1, snap: true, opacity: 0.35, colour: "#808080", locked: false },
  snap: true,
  guides: true,
  perspective: true,
  guidesLocked: false,
  regions: false,
  timeline: true,
};
const KEY = "canvas";

const isHex = (v: unknown) => typeof v === "string" && /^#[0-9a-f]{6}$/.test(v);
const validChecker = (c: CanvasPreferences["checker"] | undefined) =>
  !!c && Number.isInteger(c.size) && c.size >= 2 && c.size <= 64 && isHex(c.light) && isHex(c.dark);
const validGrid = (g: Partial<GridPreferences> | undefined) =>
  !!g && typeof g.show === "boolean" && typeof g.size === "number" && g.size >= GRID_MIN && g.size <= GRID_MAX;
const isShare = (v: unknown) => typeof v === "number" && v >= 0 && v <= 1;
const isParts = (v: unknown) =>
  Number.isInteger(v) && (v as number) >= GRID_PARTS_MIN && (v as number) <= GRID_PARTS_MAX;
const valid = (v: unknown): v is Partial<CanvasPreferences> =>
  typeof v === "object" && v !== null && validChecker((v as CanvasPreferences).checker);

export const CHECKER_SIZES = [4, 8, 16, 32] as const;
export const GRID_MIN = 1;
export const GRID_MAX = 1000;
export const GRID_PARTS_MIN = 1;
export const GRID_PARTS_MAX = 16;

/** A saved grid, field by field, so one saved before subdivisions or colours keeps its spacing. */
function grid(saved: Partial<GridPreferences> | undefined): GridPreferences {
  if (!validGrid(saved)) return USUAL.grid;
  const g = saved as GridPreferences;
  return {
    show: g.show,
    size: g.size,
    subdivisions: isParts(g.subdivisions) ? g.subdivisions : USUAL.grid.subdivisions,
    snap: typeof g.snap === "boolean" ? g.snap : USUAL.grid.snap,
    opacity: isShare(g.opacity) ? g.opacity : USUAL.grid.opacity,
    colour: isHex(g.colour) ? g.colour : USUAL.grid.colour,
    locked: typeof g.locked === "boolean" ? g.locked : USUAL.grid.locked,
  };
}

/** Settings saved by an older version keep what they have and take the usual value for the rest. */
function load(): CanvasPreferences {
  const saved = loadRemembered<Partial<CanvasPreferences>>(KEY, USUAL, valid);
  return {
    checker: saved.checker ?? USUAL.checker,
    grid: grid(saved.grid),
    snap: typeof saved.snap === "boolean" ? saved.snap : USUAL.snap,
    perspective: typeof saved.perspective === "boolean" ? saved.perspective : USUAL.perspective,
    guides: typeof saved.guides === "boolean" ? saved.guides : USUAL.guides,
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
