import { describe, expect, it } from "vitest";
import {
  colourDistance,
  nearestColour,
  formatColour,
  hslToRgb,
  hsvToRgb,
  isColour,
  mixColours,
  parseColour,
  readHex,
  rgbToHsl,
  rgbToHsv,
} from "./colour";

describe("colours", () => {
  it("keep the short form for solid colours", () => {
    expect(formatColour({ r: 255, g: 128, b: 0, a: 1 })).toBe("#ff8000");
    expect(formatColour({ r: 255, g: 128, b: 0, a: 0.5 })).toBe("#ff800080");
    expect(parseColour("#ff800080")).toEqual({ r: 255, g: 128, b: 0, a: 128 / 255 });
    expect(isColour("#ff8000")).toBe(true);
    expect(isColour("#ff8000ff")).toBe(true);
    expect(isColour("#FF8000")).toBe(false);
    expect(isColour("red")).toBe(false);
  });

  it("read what people type", () => {
    expect(readHex("ABC")).toBe("#aabbcc");
    expect(readHex("#abcd")).toBe("#aabbccdd");
    expect(readHex(" #12345678 ")).toBe("#12345678");
    expect(readHex("#123456ff")).toBe("#123456");
    expect(readHex("#12")).toBeNull();
    expect(readHex("#ggg")).toBeNull();
  });

  it("go to HSL and HSV and back", () => {
    for (const c of ["#000000", "#ffffff", "#ff0000", "#3b3438", "#c77b58", "#12ab9f", "#808080"]) {
      const rgb = parseColour(c);
      expect(formatColour(hslToRgb(rgbToHsl(rgb)))).toBe(c);
      expect(formatColour(hsvToRgb(rgbToHsv(rgb)))).toBe(c);
    }
    expect(rgbToHsl(parseColour("#ff0000"))).toEqual({ h: 0, s: 100, l: 50 });
    expect(rgbToHsv(parseColour("#00ff00"))).toEqual({ h: 120, s: 1, v: 1 });
  });

  it("mix with alpha taken into account", () => {
    expect(mixColours("#ff0000", "#0000ff", 0.5)).toBe("#800080");
    // A see-through end does not pull the colour towards black.
    expect(mixColours("#ff0000", "#0000ff00", 0.5)).toBe("#ff000080");
  });
});

describe("how different two colours look", () => {
  it("is nothing for the same colour, and grows as they part", () => {
    expect(colourDistance("#ff0000", "#ff0000")).toBe(0);
    expect(colourDistance("#ff0000", "#fe0000")).toBeLessThan(colourDistance("#ff0000", "#00ff00"));
  });

  it("tells a dark blue from a dark green, where plain numbers do not", () => {
    // In RGB these two are the same distance from the blue. By eye, and in Oklab, the blue is far nearer.
    const navy = "#000080";
    const green = "#008000";
    expect(colourDistance("#0000a0", navy)).toBeLessThan(colourDistance("#0000a0", green));
  });

  it("finds the nearest swatch, and nothing in an empty palette", () => {
    expect(nearestColour("#ee1100", ["#00ff00", "#ff0000", "#0000ff"])).toBe("#ff0000");
    expect(nearestColour("#ee1100", [])).toBeNull();
  });
});
