import { describe, expect, it } from "vitest";
import { readPalette, writePalette } from "./palettes";
import type { Palette } from "../types";

const flat = (p: Palette) => p.groups.flatMap((g) => g.swatches);

describe("reading a palette file", () => {
  it("reads a GIMP palette, with its name and the names of its colours", () => {
    const palette = readPalette(
      "skin",
      "GIMP Palette\nName: Skin\nColumns: 4\n# made by hand\n255   0   0\tHot red\n  0 128 255\n",
    );
    expect(palette.name).toBe("Skin");
    expect(flat(palette)).toEqual([{ colour: "#ff0000", name: "Hot red" }, { colour: "#0080ff" }]);
  });

  it("reads one colour per line, with or without a hash, and skips comments", () => {
    const palette = readPalette("Flats", "; a comment\n#FF0000\n00ff00\n\n0000ffcc\nnot a colour\n");
    expect(flat(palette).map((s) => s.colour)).toEqual(["#ff0000", "#00ff00", "#0000ffcc"]);
    // Without a name inside it, the file's own name is used.
    expect(palette.name).toBe("Flats");
  });

  it("reads this app's own file, keeping the groups", () => {
    const made: Palette = {
      id: "p",
      name: "Forest",
      groups: [
        { id: "g1", name: "Leaves", swatches: [{ colour: "#2e7d32", name: "Deep" }] },
        { id: "g2", name: "Bark", swatches: [{ colour: "#5d4037" }] },
      ],
    };
    const back = readPalette("whatever", writePalette(made, "json"));
    expect(back.name).toBe("Forest");
    expect(back.groups.map((g) => g.name)).toEqual(["Leaves", "Bark"]);
    expect(flat(back)).toEqual([{ colour: "#2e7d32", name: "Deep" }, { colour: "#5d4037" }]);
    // The ids are this project's own, not the file's.
    expect(back.id).not.toBe("p");
  });

  it("says what is wrong instead of giving back an empty palette", () => {
    expect(() => readPalette("x", "{ not json")).toThrow(/JSON/);
    expect(() => readPalette("x", '{"kind":"something else"}')).toThrow(/palette/);
    expect(() => readPalette("x", "nothing here\n")).toThrow(/No colours/);
  });
});

describe("writing a palette file", () => {
  const palette: Palette = {
    id: "p",
    name: "Two",
    groups: [
      { id: "g1", name: "A", swatches: [{ colour: "#ff0000", name: "Red" }] },
      { id: "g2", name: "B", swatches: [{ colour: "#0080ff" }] },
    ],
  };

  it("writes a GIMP palette other apps read", () => {
    const text = writePalette(palette, "gpl");
    expect(text.split("\n").slice(0, 2)).toEqual(["GIMP Palette", "Name: Two"]);
    expect(text).toContain("255   0   0\tRed");
    expect(flat(readPalette("Two", text)).map((s) => s.colour)).toEqual(["#ff0000", "#0080ff"]);
  });

  it("writes one colour per line for hex, losing the groups", () => {
    expect(writePalette(palette, "hex")).toBe("ff0000\n0080ff\n");
  });
});
