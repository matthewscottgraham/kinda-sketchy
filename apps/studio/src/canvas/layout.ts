// Panel sizes, kept between runs of the app.
import { createStore } from "zustand/vanilla";
import { loadRemembered, saveRemembered } from "../shell/remembered";

export interface Layout {
  canvases: number;
  layers: number;
  /** The share of the stage the first pane takes in split view. */
  split: number;
}

const USUAL: Layout = { canvases: 200, layers: 260, split: 0.5 };
const KEY = "layout";
export const LIMITS = { canvases: [140, 400], layers: [180, 480], split: [0.15, 0.85] } as const;

const within = (v: unknown, [lo, hi]: readonly [number, number]) => typeof v === "number" && v >= lo && v <= hi;
const valid = (v: unknown): v is Layout => {
  const l = v as Layout | null;
  return !!l && within(l.canvases, LIMITS.canvases) && within(l.layers, LIMITS.layers) && within(l.split, LIMITS.split);
};

export function createLayout() {
  const store = createStore<Layout>(() => loadRemembered(KEY, USUAL, valid));
  return { store, keep: () => saveRemembered(KEY, store.getState()) };
}
export type LayoutStore = ReturnType<typeof createLayout>;
