import { describe, expect, it } from "vitest";
import { contrast, mix } from "./color";
import { THEMES } from "./themes";

describe.each(Object.entries(THEMES))("%s theme", (_, t) => {
  const surfaces = ["bg", "panel", "panel-head", "raised", "popover"] as const;
  const ratio = (fg: string, bg: string) => contrast(t[fg]!, bg);

  it.each(["text", "muted", "accent-text", "danger-text"])("%s is readable on every surface", (fg) => {
    for (const bg of surfaces) expect(ratio(fg, t[bg]!), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
  });

  it("text is readable on filled buttons and on switched-on controls", () => {
    expect(ratio("accent-ink", t.accent!)).toBeGreaterThanOrEqual(4.5);
    expect(ratio("danger-ink", t.danger!)).toBeGreaterThanOrEqual(4.5);
    for (const bg of ["raised", "popover"])
      expect(ratio("accent-text", mix(t[bg]!, t.accent!, 0.16))).toBeGreaterThanOrEqual(4.5);
  });

  it("the focus ring stands out from every surface", () => {
    for (const bg of surfaces) expect(ratio("accent", t[bg]!), bg).toBeGreaterThanOrEqual(3);
  });
});

it("both themes define the same tokens", () => {
  expect(Object.keys(THEMES.light)).toEqual(Object.keys(THEMES.dark));
});
