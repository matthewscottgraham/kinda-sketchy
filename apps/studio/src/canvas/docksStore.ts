// Where the panels sit on this computer, kept between runs. A screen is left untouched until its first drag,
// and is then written whole. Where the panels sit belongs to whoever is using the app, not to the project.
import { createStore } from "zustand/vanilla";
import { loadRemembered, saveRemembered } from "../shell/remembered";
import { isDocks, type Docks } from "./panelLayout";

const KEY = "panel-docks";
const FOLDS = "panel-folds";

/** Null means the screen has never been arranged, so every panel is still at home. */
const load = () => loadRemembered<Docks | null>(KEY, null, (v): v is Docks | null => v === null || isDocks(v));

/** Which panels have been folded away or opened by hand. One left out follows what its screen says. */
type Folds = Readonly<Record<string, boolean>>;
const isFolds = (v: unknown): v is Folds =>
  typeof v === "object" && v !== null && Object.values(v).every((b) => typeof b === "boolean");
const loadFolds = () => loadRemembered<Folds>(FOLDS, {}, isFolds);

export function createPanelDocks() {
  const store = createStore<{ docks: Docks | null; folds: Folds }>(() => ({ docks: load(), folds: loadFolds() }));
  return {
    store,
    /** Opens a panel or folds it away, and keeps that from now on. */
    fold(id: string, open: boolean) {
      const folds = { ...store.getState().folds, [id]: open };
      store.setState({ folds });
      saveRemembered(FOLDS, folds);
    },
    /** Keeps where the panels sit from now on. */
    set(docks: Docks) {
      store.setState({ docks });
      saveRemembered(KEY, docks);
    },
    /** Forgets the arrangement, so every panel goes back to the dock its screen gives it. */
    reset() {
      store.setState({ docks: null });
      saveRemembered(KEY, null);
    },
  };
}

export type PanelDocksStore = ReturnType<typeof createPanelDocks>;
