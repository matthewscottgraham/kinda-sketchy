// Colours for the space around the canvas, taken from the theme so they follow light and dark.
import type { OverlayColours } from "@kinda-sketchy/editor";
import type { Look } from "@kinda-sketchy/render";
import type { CanvasPreferences } from "./preferences";

const token = (name: string, fallback: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

export function lookOf(preferences: CanvasPreferences): { look: Look; overlay: OverlayColours } {
  const accent = token("--accent", "#c77b58");
  return {
    look: { pasteboard: token("--bg", "#202020"), edge: token("--line", "#000000"), checker: preferences.checker },
    overlay: { selection: accent, box: accent, boxFill: `${accent.slice(0, 7)}22` },
  };
}
