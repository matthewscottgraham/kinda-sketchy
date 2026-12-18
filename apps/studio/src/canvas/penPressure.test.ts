// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { listenForPen, nativePenPressure } from "./penPressure";

describe("pen pressure from the native side", () => {
  it("is used while fresh, then forgotten", () => {
    listenForPen();
    window.kindaSketchyPen!(0.7);
    const now = performance.now();
    expect(nativePenPressure(now)).toBeCloseTo(0.7);
    expect(nativePenPressure(now + 500)).toBeNull();
  });

  it("ignores readings that are not numbers, and keeps them between 0 and 1", () => {
    listenForPen();
    window.kindaSketchyPen!(1.5);
    expect(nativePenPressure()).toBe(1);
    window.kindaSketchyPen!(Number.NaN);
    expect(nativePenPressure()).toBe(1);
  });
});
