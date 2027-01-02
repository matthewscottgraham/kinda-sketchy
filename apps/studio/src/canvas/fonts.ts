// The fonts this computer has: the list to pick from, and the measured faces the canvas draws with.
import type { TextFont } from "@kinda-sketchy/document";
import { renderFont, type RenderFont } from "@kinda-sketchy/render";
import type { CanvasKit } from "canvaskit-wasm";
import type { FontFamilyFiles, FontStyleFile } from "../project/storage";

/** Tried in turn when a drawing asks for a family this computer has not got. */
const STAND_INS = ["Helvetica", "Helvetica Neue", "Arial", "Liberation Sans", "DejaVu Sans", "Segoe UI", "Verdana"];

/** What a text box asks for, written the way a key can be made of it. */
const keyOf = (font: TextFont) => `${font.family.toLowerCase()}/${font.weight}/${font.italic ? "i" : "r"}`;

export interface FontLibrary {
  /** Every family installed. Empty until the list has been read, which starts on the first call. */
  families(): readonly FontFamilyFiles[];
  /** The face a text box is drawn with: the font asked for, the nearest stand-in, or null while it loads. */
  get(font: TextFont): RenderFont | null;
  /** Where the font a text box is drawn with is read from, for the glyph outlines. Null while the list loads. */
  source(font: TextFont): { file: string; index: number } | null;
  /** The families drawings have asked for that this computer has not got, in the order they were asked for. */
  missing(): readonly string[];
  /** Calls back when a font or the list finishes loading. Returns a function that stops it. */
  onLoad(listener: () => void): () => void;
  /** Lets go of every typeface. The app keeps one library, so this is for tests. */
  dispose(): void;
}

/** The style of a family nearest what was asked for: the slant first, then the closest weight. */
export function nearestStyle(styles: readonly FontStyleFile[], want: TextFont): FontStyleFile | null {
  if (!styles.length) return null;
  const wanted = styles.filter((s) => s.italic === want.italic);
  const from = wanted.length ? wanted : styles;
  return from.reduce((best, s) => (Math.abs(s.weight - want.weight) < Math.abs(best.weight - want.weight) ? s : best));
}

export function createFontLibrary(
  storage: {
    listFonts(): Promise<FontFamilyFiles[]>;
    readFont(file: string, index: number): Promise<Uint8Array>;
  },
  loadKit: () => Promise<CanvasKit>,
): FontLibrary {
  let families: readonly FontFamilyFiles[] = [];
  let listing: Promise<void> | null = null;
  const loaded = new Map<string, RenderFont | null>();
  const loading = new Map<string, Promise<void>>();
  const absent = new Set<string>();
  /** Kept as one array, since whoever watches it compares what it gives back. */
  let absentList: readonly string[] = [];
  const listeners = new Set<() => void>();
  const told = () => listeners.forEach((l) => l());

  const list = () => {
    listing ??= storage
      .listFonts()
      .then((found) => {
        families = found;
      })
      .catch(() => {
        families = [];
      })
      .then(told);
    return listing;
  };

  /** The family a font is drawn in: the one asked for, or the first stand-in this computer has. */
  const familyFor = (font: TextFont): FontFamilyFiles | null => {
    const wanted = font.family.toLowerCase();
    const found = families.find((f) => f.family.toLowerCase() === wanted);
    if (found) return found;
    if (font.family.trim() !== "" && !absent.has(font.family)) {
      absent.add(font.family);
      absentList = [...absent];
    }
    for (const name of STAND_INS) {
      const stand = families.find((f) => f.family.toLowerCase() === name.toLowerCase());
      if (stand) return stand;
    }
    return families[0] ?? null;
  };

  const load = (key: string, font: TextFont) => {
    let pending = loading.get(key);
    if (!pending) {
      pending = list()
        .then(async () => {
          const family = familyFor(font);
          const style = family && nearestStyle(family.styles, font);
          if (!style) return null;
          const [kit, data] = await Promise.all([loadKit(), storage.readFont(style.file, style.index)]);
          const typeface = kit.Typeface.MakeTypefaceFromData(data.buffer as ArrayBuffer);
          return typeface ? renderFont(kit, typeface) : null;
        })
        .catch(() => null)
        .then((made) => {
          loaded.set(key, made);
          told();
        });
      loading.set(key, pending);
    }
    return pending;
  };

  return {
    families() {
      if (!listing) void list();
      return families;
    },
    get(font) {
      const key = keyOf(font);
      if (loaded.has(key)) return loaded.get(key)!;
      void load(key, font);
      return null;
    },
    source(font) {
      if (!listing) void list();
      const family = familyFor(font);
      const style = family && nearestStyle(family.styles, font);
      return style ? { file: style.file, index: style.index } : null;
    },
    missing: () => absentList,
    onLoad(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      for (const made of loaded.values()) {
        made?.free();
        made?.typeface.delete();
      }
      loaded.clear();
      loading.clear();
    },
  };
}
