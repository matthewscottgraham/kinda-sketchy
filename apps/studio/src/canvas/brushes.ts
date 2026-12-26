// The brush the next stroke is drawn with. Kept between runs of the app, not in the project.
import { isColour } from "@kinda-sketchy/geometry";
import { BRUSH_SIZE_MAX, BRUSH_SIZE_MIN, PRESETS, presetById } from "@kinda-sketchy/brushes";
import type { BrushChoice, EraserChoice, EraserMode, NudgeChoice } from "@kinda-sketchy/editor";
import { createStore } from "zustand/vanilla";
import { loadRemembered, saveRemembered } from "../shell/remembered";

export interface BrushState {
  /** The preset in use. */
  preset: string;
  /** Each preset remembers the size it was last used at. */
  sizes: Record<string, number>;
  color: string;
  /** 0 to 1. */
  smoothing: number;
  /** Presets marked as favourites, listed first. */
  favourites: string[];
  eraser: EraserChoice;
  nudge: NudgeChoice;
}

const USUAL: BrushState = {
  preset: "ink",
  sizes: {},
  color: "#3b3438",
  smoothing: 0.4,
  favourites: [],
  eraser: { mode: "cut", size: 20 },
  nudge: { size: 120, strength: 1 },
};
const KEY = "brushes";
/** A nudge brush weaker than this would move nothing worth seeing. */
export const NUDGE_STRENGTH_MIN = 0.05;

const validStrength = (v: unknown) => typeof v === "number" && v >= NUDGE_STRENGTH_MIN && v <= 1;

const validSize = (v: unknown) => typeof v === "number" && v >= BRUSH_SIZE_MIN && v <= BRUSH_SIZE_MAX;

/** Settings saved by an older version keep what still makes sense. */
function load(): BrushState {
  const saved = loadRemembered<Partial<BrushState>>(
    KEY,
    USUAL,
    (v): v is Partial<BrushState> => typeof v === "object" && v !== null,
  );
  const known = (id: unknown): id is string => typeof id === "string" && !!presetById(id);
  return {
    preset: known(saved.preset) ? saved.preset : USUAL.preset,
    sizes: Object.fromEntries(
      Object.entries(typeof saved.sizes === "object" && saved.sizes ? saved.sizes : {}).filter(
        ([id, size]) => known(id) && validSize(size),
      ),
    ),
    color: isColour(saved.color) ? saved.color! : USUAL.color,
    smoothing:
      typeof saved.smoothing === "number" && saved.smoothing >= 0 && saved.smoothing <= 1
        ? saved.smoothing
        : USUAL.smoothing,
    favourites: Array.isArray(saved.favourites) ? saved.favourites.filter(known) : [],
    eraser:
      saved.eraser && (saved.eraser.mode === "cut" || saved.eraser.mode === "object") && validSize(saved.eraser.size)
        ? saved.eraser
        : USUAL.eraser,
    nudge:
      saved.nudge && validSize(saved.nudge.size) && validStrength(saved.nudge.strength) ? saved.nudge : USUAL.nudge,
  };
}

export function createBrushes() {
  const store = createStore<BrushState>(load);
  store.subscribe((s) => saveRemembered(KEY, s));
  const change = (fn: (s: BrushState) => Partial<BrushState>) => store.setState((s) => fn(s));
  return {
    store,
    choice(): BrushChoice {
      const s = store.getState();
      const preset = presetById(s.preset) ?? PRESETS[0]!;
      const size = s.sizes[preset.settings.id] ?? preset.settings.size;
      return { settings: { ...preset.settings, size }, color: s.color, smoothing: s.smoothing };
    },
    size(): number {
      const s = store.getState();
      return s.sizes[s.preset] ?? presetById(s.preset)?.settings.size ?? 1;
    },
    eraser: (): EraserChoice => store.getState().eraser,
    setEraser: (to: Partial<{ mode: EraserMode; size: number }>) =>
      change((s) => {
        const next = { ...s.eraser, ...to };
        return { eraser: { ...next, size: Math.min(BRUSH_SIZE_MAX, Math.max(BRUSH_SIZE_MIN, next.size)) } };
      }),
    nudge: (): NudgeChoice => store.getState().nudge,
    setNudge: (to: Partial<NudgeChoice>) =>
      change((s) => {
        const next = { ...s.nudge, ...to };
        return {
          nudge: {
            size: Math.min(BRUSH_SIZE_MAX, Math.max(BRUSH_SIZE_MIN, next.size)),
            strength: Math.min(1, Math.max(NUDGE_STRENGTH_MIN, next.strength)),
          },
        };
      }),
    setPreset: (preset: string) => presetById(preset) && store.setState({ preset }),
    setSize: (size: number) =>
      change((s) => ({ sizes: { ...s.sizes, [s.preset]: Math.min(BRUSH_SIZE_MAX, Math.max(BRUSH_SIZE_MIN, size)) } })),
    setColor: (color: string) => store.setState({ color }),
    setSmoothing: (smoothing: number) => store.setState({ smoothing: Math.min(1, Math.max(0, smoothing)) }),
    toggleFavourite: (id: string) =>
      change((s) => ({
        favourites: s.favourites.includes(id) ? s.favourites.filter((f) => f !== id) : [...s.favourites, id],
      })),
  };
}

export type Brushes = ReturnType<typeof createBrushes>;

/** Presets with favourites first, each group in the usual order. */
export function orderedPresets(favourites: readonly string[]) {
  const fav = PRESETS.filter((p) => favourites.includes(p.settings.id));
  return { favourites: fav, rest: PRESETS.filter((p) => !favourites.includes(p.settings.id)) };
}
