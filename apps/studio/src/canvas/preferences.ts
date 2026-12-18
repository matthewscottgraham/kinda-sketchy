// How the canvas looks around and behind the artwork. These belong to the app, not to a project.
import { createStore } from "zustand/vanilla";
import { loadRemembered, saveRemembered } from "../shell/remembered";

export interface CanvasPreferences {
  checker: { size: number; light: string; dark: string };
}

const USUAL: CanvasPreferences = { checker: { size: 8, light: "#ffffff", dark: "#d6d6d6" } };
const KEY = "canvas";

const isHex = (v: unknown) => typeof v === "string" && /^#[0-9a-f]{6}$/.test(v);
const valid = (v: unknown): v is CanvasPreferences => {
  const c = (v as CanvasPreferences | null)?.checker;
  return !!c && Number.isInteger(c.size) && c.size >= 2 && c.size <= 64 && isHex(c.light) && isHex(c.dark);
};

export const CHECKER_SIZES = [4, 8, 16, 32] as const;

export function createCanvasPreferences() {
  const store = createStore<CanvasPreferences>(() => loadRemembered(KEY, USUAL, valid));
  store.subscribe((s) => saveRemembered(KEY, s));
  return store;
}
