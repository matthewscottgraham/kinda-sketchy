import { describe, expect, it } from "vitest";
import { angleText, lengthText, lineMeasure, scaleMeasure, sizeMeasure } from "./measure";

describe("numbers shown while working", () => {
  it("rounds a length to a tenth under ten, and to a pixel above it", () => {
    expect(lengthText(4.26)).toBe("4.3");
    expect(lengthText(9.99)).toBe("10");
    expect(lengthText(41.4)).toBe("41");
    expect(lengthText(-0.04)).toBe("0");
  });

  it("keeps an angle in whole degrees, from -180 to 180", () => {
    expect(angleText(30.4)).toBe("30°");
    expect(angleText(-90)).toBe("-90°");
    expect(angleText(370)).toBe("10°");
    expect(angleText(180)).toBe("180°");
    expect(angleText(-180)).toBe("180°");
  });

  it("puts a box's size at its far corner", () => {
    expect(sizeMeasure({ x: 10, y: 20, width: 30, height: 40 })).toEqual({ at: { x: 40, y: 60 }, text: "30 × 40" });
  });

  it("gives a line its length and angle, at its middle", () => {
    expect(lineMeasure({ x: 0, y: 0 }, { x: 30, y: 40 })).toEqual({ at: { x: 15, y: 20 }, text: "50 at 53°" });
  });

  it("gives a scaled box its new size and what it is of the old", () => {
    const measure = scaleMeasure({ x: 0, y: 0, width: 150, height: 50 }, [1, 0, 0, 1, 0, 0], {
      x: 0,
      y: 0,
      width: 100,
      height: 100,
    });
    expect(measure.text).toBe("150 × 50 (150%, 50%)");
  });
});
