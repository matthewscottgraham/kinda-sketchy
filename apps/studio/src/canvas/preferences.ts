// How the canvas looks around and behind the artwork. These belong to the app, not to a project.
import { createStore } from "zustand/vanilla";
import { loadRemembered, saveRemembered } from "../shell/remembered";

export interface CanvasPreferences {
  checker: { size: number; light: string; dark: string };
  /** The grid is drawn only while shown. See {@link GridPreferences}. */
  grid: GridPreferences;
  /** Snapping to points, edges, centres, guides and the grid. */
  snap: boolean;
  /** How the straight guides are drawn and used. The symmetry is always drawn. */
  guides: GuidePreferences;
  /** Whether a canvas's perspective is drawn. */
  perspective: boolean;
  /** Numbers shown beside the work while it is drawn, moved, scaled or turned. */
  measure: boolean;
  /** The selection's size, shown while nothing is being dragged. The only one always on screen. */
  measureSelection: boolean;
  /** Stops the guides, the vanishing points and the symmetry centre being picked up by accident. */
  guidesLocked: boolean;
  /** Region outlines are drawn with every tool, not only the region tool. */
  regions: boolean;
  /** The timeline is open along the bottom of the canvas area, rather than folded away. */
  timeline: boolean;
}

/** How the straight guides are drawn and used. The lines themselves belong to the canvas. */
export interface GuidePreferences {
  show: boolean;
  /** Whether a drag is pulled onto a guide, on top of the snapping switch. */
  snap: boolean;
  /** From see-through to solid. */
  opacity: number;
  /** `#rrggbb`. */
  colour: string;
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
  grid: { show: false, size: 64, subdivisions: 8, snap: true, opacity: 0.35, colour: "#808080", locked: false },
  snap: true,
  guides: { show: true, snap: true, opacity: 1, colour: "#2bb5c9" },
  perspective: true,
  measure: true,
  measureSelection: false,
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

/** A saved set of guide settings, field by field, so one saved before the colour keeps the rest. */
function guides(saved: Partial<GuidePreferences> | undefined): GuidePreferences {
  if (typeof saved !== "object" || saved === null) return USUAL.guides;
  return {
    show: typeof saved.show === "boolean" ? saved.show : USUAL.guides.show,
    snap: typeof saved.snap === "boolean" ? saved.snap : USUAL.guides.snap,
    opacity: isShare(saved.opacity) ? (saved.opacity as number) : USUAL.guides.opacity,
    colour: isHex(saved.colour) ? (saved.colour as string) : USUAL.guides.colour,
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
    measure: typeof saved.measure === "boolean" ? saved.measure : USUAL.measure,
    measureSelection: typeof saved.measureSelection === "boolean" ? saved.measureSelection : USUAL.measureSelection,
    guides: guides(saved.guides),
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
