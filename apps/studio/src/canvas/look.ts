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
    overlay: {
      selection: accent,
      box: accent,
      boxFill: `${accent.slice(0, 7)}22`,
      handleFill: "#ffffff",
      // Guides and snap lines need to stand out from both the artwork and the selection.
      guide: "#2bb5c9",
      snap: "#e0457b",
      grid: "#8080803a",
      ring: "#000000b3",
      region: "#9b6cf0",
      perspective: "#4a9b6e80",
      symmetry: "#d98a2bcc",
    },
  };
}
