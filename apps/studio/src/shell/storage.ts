import type { AppearanceStorage } from "@kinda-sketchy/ui";

const KEY = "kinda-sketchy.appearance";

/** Storage can be unavailable. The choice then lasts until the app closes. */
export const appearanceStorage: AppearanceStorage = {
  load() {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  save(value) {
    try {
      localStorage.setItem(KEY, value);
    } catch {
      // Nothing more to do.
    }
  },
};
