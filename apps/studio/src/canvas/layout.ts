// Panel sizes, kept between runs of the app. A dock keeps its own size whatever is in it, because a size
// belongs to the dock rather than to the panel that happens to be sitting there.
import { createStore } from "zustand/vanilla";
import { loadRemembered, saveRemembered } from "../shell/remembered";

export interface Layout {
  left: number;
  right: number;
  /** The height of the strip along the foot of the work. */
  bottom: number;
  /** The share of the work the first pane takes in split view. */
  split: number;
}

const USUAL: Layout = { left: 200, right: 260, bottom: 200, split: 0.5 };
const KEY = "layout";
export const LIMITS = { left: [140, 400], right: [180, 480], bottom: [120, 600], split: [0.15, 0.85] } as const;

const within = (v: unknown, [lo, hi]: readonly [number, number]) => typeof v === "number" && v >= lo && v <= hi;
const valid = (v: unknown): v is Layout => {
  const l = v as Layout | null;
  return (
    !!l &&
    within(l.left, LIMITS.left) &&
    within(l.right, LIMITS.right) &&
    within(l.bottom, LIMITS.bottom) &&
    within(l.split, LIMITS.split)
  );
};

/** What an older version of the app stored: the canvas list and the layers panel, before there were docks. */
interface OldLayout {
  canvases?: unknown;
  layers?: unknown;
  split?: unknown;
}

/** Sizes stored before the docks keep what they can: the two column widths and the split. */
function load(): Layout {
  const saved = loadRemembered<Layout | OldLayout>(
    KEY,
    USUAL,
    (v): v is Layout | OldLayout => typeof v === "object" && v !== null,
  );
  if (valid(saved)) return saved;
  const old = saved as OldLayout;
  return {
    left: within(old.canvases, LIMITS.left) ? (old.canvases as number) : USUAL.left,
    right: within(old.layers, LIMITS.right) ? (old.layers as number) : USUAL.right,
    bottom: USUAL.bottom,
    split: within(old.split, LIMITS.split) ? (old.split as number) : USUAL.split,
  };
}

export function createLayout() {
  const store = createStore<Layout>(load);
  return { store, keep: () => saveRemembered(KEY, store.getState()) };
}
export type LayoutStore = ReturnType<typeof createLayout>;
