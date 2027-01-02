import { describe, expect, it } from "vitest";
import {
  adjustMatrix,
  anyEffect,
  composeColours,
  effectReach,
  effectsReach,
  IDENTITY_COLOURS,
  type ColourMatrix,
} from "./effects";
import type { Adjust, Effect } from "./types";

const adjust = (over: Partial<Adjust> = {}): Adjust => ({
  kind: "adjust",
  id: "a",
  on: true,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  hue: 0,
  ...over,
});

/** What a colour comes out as, 0 to 1 each, with the matrix applied. */
const through = (m: ColourMatrix, [r, g, b, a]: [number, number, number, number]) =>
  [0, 1, 2, 3].map(
    (row) => m[row * 5]! * r + m[row * 5 + 1]! * g + m[row * 5 + 2]! * b + m[row * 5 + 3]! * a + m[row * 5 + 4]!,
  );

const close = (got: number[], want: number[]) => got.forEach((v, i) => expect(v).toBeCloseTo(want[i]!, 3));

describe("the adjustment matrix", () => {
  it("changes nothing when every field is 0", () => {
    expect(adjustMatrix(adjust())).toEqual(IDENTITY_COLOURS);
  });

  it("lifts every colour by the same amount for brightness", () => {
    const m = adjustMatrix(adjust({ brightness: 0.25 }));
    close(through(m, [0.2, 0.4, 0.6, 1]), [0.45, 0.65, 0.85, 1]);
  });

  it("pushes colours away from the middle for contrast, and leaves the middle alone", () => {
    const m = adjustMatrix(adjust({ contrast: 0.5 }));
    close(through(m, [0.5, 0.5, 0.5, 1]), [0.5, 0.5, 0.5, 1]);
    close(through(m, [0.8, 0.2, 0.5, 1]), [0.95, 0.05, 0.5, 1]);
    // All the way down, everything lands on the middle grey.
    close(through(adjustMatrix(adjust({ contrast: -1 })), [0.9, 0.1, 0.3, 1]), [0.5, 0.5, 0.5, 1]);
  });

  it("takes the colour out at -1 saturation, leaving its lightness", () => {
    const grey = through(adjustMatrix(adjust({ saturation: -1 })), [1, 0, 0, 1]);
    close(grey.slice(0, 3), [0.2126, 0.2126, 0.2126]);
    expect(grey[3]).toBeCloseTo(1, 5);
  });

  it("leaves grey where it is when the hue turns", () => {
    close(through(adjustMatrix(adjust({ hue: 120 })), [0.5, 0.5, 0.5, 1]), [0.5, 0.5, 0.5, 1]);
  });

  it("turns red towards green and back again", () => {
    const [r, g] = through(adjustMatrix(adjust({ hue: 120 })), [1, 0, 0, 1]);
    expect(g).toBeGreaterThan(r!);
    // A full turn brings it home.
    close(
      through(adjustMatrix(adjust({ hue: 180 })), [1, 0, 0, 1]).slice(0, 3),
      through(adjustMatrix(adjust({ hue: -180 })), [1, 0, 0, 1]).slice(0, 3),
    );
  });

  it("mixes a tint over the colour, and all of it at 1", () => {
    const half = adjustMatrix(adjust({ tint: { colour: "#0000ff", amount: 0.5 } }));
    close(through(half, [1, 0, 0, 1]), [0.5, 0, 0.5, 1]);
    close(through(adjustMatrix(adjust({ tint: { colour: "#00ff00", amount: 1 } })), [1, 0.3, 0.2, 1]), [0, 1, 0, 1]);
  });

  it("leaves alpha alone whatever is asked of it", () => {
    const m = adjustMatrix(adjust({ brightness: 0.4, contrast: 0.3, saturation: -0.8, hue: 90 }));
    expect(through(m, [0.3, 0.6, 0.9, 0.5])[3]).toBeCloseTo(0.5, 5);
  });

  it("applies one matrix after the other in order", () => {
    const m = composeColours(adjustMatrix(adjust({ brightness: 0.1 })), adjustMatrix(adjust({ brightness: 0.2 })));
    close(through(m, [0.1, 0.1, 0.1, 1]), [0.4, 0.4, 0.4, 1]);
  });
});

describe("how far an effect reaches", () => {
  const blur: Effect = { kind: "blur", id: "b", on: true, radius: 10 };

  it("is three sigmas for a blur, where a Gaussian stops showing", () => {
    expect(effectReach(blur)).toBe(15);
  });

  it("counts a shadow's distance, its spread and its softness", () => {
    expect(
      effectReach({ kind: "shadow", id: "s", on: true, x: 3, y: 4, radius: 10, spread: 2, colour: "#000000" }),
    ).toBe(22);
  });

  it("is nothing for an inside glow or an adjustment", () => {
    expect(effectReach({ kind: "glow", id: "g", on: true, radius: 30, colour: "#ffffff", inside: true })).toBe(0);
    expect(effectReach(adjust())).toBe(0);
  });

  it("is the width of an outline", () => {
    expect(effectReach({ kind: "outline", id: "o", on: true, width: 6, colour: "#000000" })).toBe(6);
  });

  it("is nothing while the effect is off", () => {
    expect(effectReach({ ...blur, on: false })).toBe(0);
    expect(anyEffect([{ ...blur, on: false }])).toBe(false);
    expect(anyEffect([{ ...blur, on: false }, blur])).toBe(true);
  });

  it("adds up across a list, since each takes what the one before it made", () => {
    expect(effectsReach([blur, { kind: "outline", id: "o", on: true, width: 5, colour: "#000000" }])).toBe(20);
    expect(effectsReach(undefined)).toBe(0);
  });
});
