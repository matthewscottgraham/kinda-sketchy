import type { TextFont } from "@kinda-sketchy/document";
import { describe, expect, it } from "vitest";
import { createFontLibrary, nearestStyle, type FontLibrary } from "./fonts";
import { FAMILIES, fakeFontStorage, fakeKit } from "./testing";

const asked = (over: Partial<TextFont> = {}): TextFont => ({
  family: "Helvetica",
  weight: 400,
  italic: false,
  ...over,
});

/** Waits for a font to finish loading, which takes a few turns: the list first, then the file. */
async function waitFor(library: FontLibrary, font: TextFont) {
  for (let tries = 0; tries < 20; tries += 1) {
    const found = library.get(font);
    if (found) return found;
    await new Promise((done) => setTimeout(done, 0));
  }
  throw new Error("the font never loaded");
}

/** The library with the fake fonts, with one font already loaded. */
async function ready() {
  const library = createFontLibrary(fakeFontStorage(), async () => fakeKit());
  await waitFor(library, asked());
  return library;
}

describe("choosing a style", () => {
  const styles = FAMILIES[0]!.styles;

  it("keeps the slant and takes the nearest weight", () => {
    expect(nearestStyle(styles, asked({ weight: 500 }))?.style).toBe("Regular");
    expect(nearestStyle(styles, asked({ weight: 900 }))?.style).toBe("Bold");
    expect(nearestStyle(styles, asked({ italic: true }))?.style).toBe("Oblique");
  });

  it("takes a weight of another slant when there is none of its own", () => {
    expect(nearestStyle(FAMILIES[1]!.styles, asked({ italic: true }))?.style).toBe("Regular");
  });

  it("has nothing to offer from an empty family", () => {
    expect(nearestStyle([], asked())).toBeNull();
  });
});

describe("the font library", () => {
  it("lists the families on this computer", async () => {
    const library = await ready();
    expect(library.families().map((f) => f.family)).toEqual(["Helvetica", "Georgia"]);
  });

  it("measures the font a box asks for", async () => {
    const library = await ready();
    const font = library.get(asked())!;
    expect(font).toBeTruthy();
    expect(font.face.vertical()).toEqual({ ascent: 0.8, descent: 0.2, gap: 0 });
    expect(font.face.advances(font.face.glyphs("ab"))).toEqual([0.5, 0.5]);
  });

  it("says where the font was read from, for the outlines", async () => {
    const library = await ready();
    expect(library.source(asked({ weight: 700 }))).toEqual({ file: "/fonts/Helvetica.ttc", index: 1 });
  });

  it("stands a font in for one this computer has not got, and says which is missing", async () => {
    const library = await ready();
    expect(library.missing()).toEqual([]);
    expect(library.get(asked({ family: "Comic Sans MS" }))).toBeNull();
    expect(await waitFor(library, asked({ family: "Comic Sans MS" }))).toBeTruthy();
    expect(library.missing()).toEqual(["Comic Sans MS"]);
    // The same array comes back each time, so whatever watches it is not told of a change that did not happen.
    expect(library.missing()).toBe(library.missing());
  });

  it("asks for each font once", async () => {
    const storage = fakeFontStorage();
    let reads = 0;
    const counted = {
      ...storage,
      readFont: async () => {
        reads += 1;
        return new Uint8Array([0]);
      },
    };
    const library = createFontLibrary(counted, async () => fakeKit());
    library.get(asked());
    library.get(asked());
    await waitFor(library, asked());
    library.get(asked());
    expect(reads).toBe(1);
  });
});
