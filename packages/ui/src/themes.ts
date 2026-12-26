// The colour themes: the Lost Century palette in a dark and a light variant, as in Crusty Loops.
// A variant names nine roles. buildTokens() derives every other token from them and moves
// text colours just far enough to stay readable.
import { ensureContrast, luminance, mix, pickInk, shade, tint } from "./color";

export type ThemeMode = "dark" | "light";

export interface ThemeSpec {
  bg: string; // behind everything
  panel: string; // bars and side panels
  raised: string; // buttons
  text: string;
  muted: string; // secondary text
  accent: string; // anything active or focused
  warn: string;
  danger: string; // destructive actions and errors
  ok: string;
}

export type Tokens = Record<string, string>;

/** Lost Century, credited on lospec.com to SurrealEmber. */
const PALETTE = [
  "#d1b187", "#c77b58", "#ae5d40", "#79444a", "#4b3d44", "#ba9158", "#927441", "#4d4539",
  "#77743b", "#b3a555", "#d2c9a5", "#8caba1", "#4b726e", "#574852", "#847875", "#ab9b8e",
]; // prettier-ignore

/** Parchment pulled toward warm grey, so light surfaces are close to neutral. */
const PAPER = mix("#d2c9a5", "#ab9b8e", 0.45);

const SPECS: Record<ThemeMode, ThemeSpec> = {
  dark: {
    bg: shade("#4b3d44", 0.45),
    panel: shade("#4b3d44", 0.3),
    raised: shade("#574852", 0.15),
    text: "#d2c9a5",
    muted: "#ab9b8e",
    accent: "#c77b58",
    warn: "#d1b187",
    danger: "#ae5d40",
    ok: "#b3a555",
  },
  light: {
    bg: tint(PAPER, 0.82),
    panel: tint(PAPER, 0.66),
    raised: tint(PAPER, 0.92),
    text: "#4b3d44",
    muted: "#574852",
    accent: "#ae5d40",
    warn: "#ba9158",
    danger: "#79444a",
    ok: "#77743b",
  },
};

export function buildTokens(spec: ThemeSpec, mode: ThemeMode): Tokens {
  const dark = mode === "dark";
  const { bg, panel, raised, accent, danger, ok, warn } = spec;
  const extreme = dark ? "#ffffff" : "#000000";
  const byLight = [...PALETTE].sort((a, b) => luminance(a) - luminance(b));
  const inks = [byLight[0]!, byLight.at(-1)!, "#000000", "#ffffff"];

  const popover = dark ? mix(panel, spec.text, 0.035) : raised;
  // Panel headers stand apart from their bodies, so it is plain where each panel starts.
  const panelHead = mix(panel, spec.text, 0.1);
  const surfaces = [bg, panel, raised, popover, panelHead];
  const text = ensureContrast(spec.text, surfaces, [extreme], 7);
  const muted = ensureContrast(spec.muted, surfaces, [text, extreme]);
  const washed = [panel, raised, popover].map((c) => mix(c, accent, 0.16));

  return {
    "color-scheme": mode,
    bg,
    panel,
    "panel-head": panelHead,
    raised,
    hover: mix(raised, text, 0.08),
    line: mix(panel, text, 0.14),
    "line-soft": mix(panel, text, 0.04),
    text,
    muted,
    strong: dark ? mix(text, "#ffffff", 0.5) : text,
    accent,
    "accent-ink": pickInk(accent, inks),
    "accent-text": ensureContrast(accent, [...surfaces, ...washed], [text, extreme]),
    "accent-soft": `color-mix(in srgb, ${accent} 16%, transparent)`,
    danger,
    "danger-ink": pickInk(danger, inks),
    "danger-text": ensureContrast(danger, surfaces, [text, extreme]),
    ok,
    warn,
    popover,
    scrim: dark ? shade(bg, 0.5) : byLight[0]!,
    thumb: dark ? text : raised,
    "thumb-hover": dark ? "#ffffff" : mix(raised, text, 0.1),
    "slider-fill": mix(muted, text, 0.5),
  };
}

export const THEMES: Record<ThemeMode, Tokens> = {
  dark: buildTokens(SPECS.dark, "dark"),
  light: buildTokens(SPECS.light, "light"),
};
