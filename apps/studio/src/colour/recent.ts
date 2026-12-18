// Colours used lately, newest first. They belong to this computer, not to a project.
import { isColour } from "@kinda-sketchy/geometry";
import { createStore, type StoreApi } from "zustand/vanilla";
import { loadRemembered, saveRemembered } from "../shell/remembered";

export const RECENT_COUNT = 16;
const KEY = "recent-colours";

export interface RecentColours {
  store: StoreApi<readonly string[]>;
  /** Moves a colour to the front, or adds it there. */
  remember(colour: string): void;
}

const valid = (v: unknown): v is string[] => Array.isArray(v) && v.every(isColour);

export function createRecentColours(): RecentColours {
  const store = createStore<readonly string[]>(() => loadRemembered<string[]>(KEY, [], valid).slice(0, RECENT_COUNT));
  store.subscribe((list) => saveRemembered(KEY, list));
  return {
    store,
    remember(colour) {
      if (!isColour(colour)) return;
      const list = store.getState();
      if (list[0] === colour) return;
      store.setState([colour, ...list.filter((c) => c !== colour)].slice(0, RECENT_COUNT), true);
    },
  };
}
