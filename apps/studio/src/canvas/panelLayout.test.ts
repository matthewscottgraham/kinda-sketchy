import { describe, expect, it } from "vitest";
import { dropIndex, isDocks, isUntouched, movePanel, resolveDocks, type Docks, type PanelSpec } from "./panelLayout";

const declared: PanelSpec[] = [
  { id: "canvases", title: "Canvases", home: "left" },
  { id: "layers", title: "Layers", home: "right" },
  { id: "regions", title: "Regions", home: "right" },
  { id: "timeline", title: "Timeline", home: "bottom" },
];

describe("where the panels sit", () => {
  it("puts every panel at home when nothing was stored", () => {
    expect(resolveDocks(null, declared)).toEqual({
      left: ["canvases"],
      right: ["layers", "regions"],
      bottom: ["timeline"],
    });
  });

  it("keeps a stored arrangement, in its own order", () => {
    const stored: Docks = { left: ["layers", "canvases"], right: [], bottom: ["regions", "timeline"] };
    expect(resolveDocks(stored, declared)).toEqual(stored);
  });

  it("drops a panel the screen no longer has", () => {
    const stored: Docks = { left: ["canvases", "lore"], right: ["layers", "regions"], bottom: ["timeline"] };
    expect(resolveDocks(stored, declared).left).toEqual(["canvases"]);
  });

  it("adds a panel nobody placed to the end of its home dock, keeping the rest", () => {
    const stored: Docks = { left: ["canvases"], right: ["regions"], bottom: [] };
    // "layers" and "timeline" are new to this arrangement.
    expect(resolveDocks(stored, declared)).toEqual({
      left: ["canvases"],
      right: ["regions", "layers"],
      bottom: ["timeline"],
    });
  });

  it("never lists one panel twice, however it was stored", () => {
    const stored: Docks = { left: ["layers"], right: ["layers"], bottom: ["layers"] };
    const out = resolveDocks(stored, declared);
    expect([...out.left, ...out.right, ...out.bottom].filter((id) => id === "layers")).toEqual(["layers"]);
  });
});

describe("moving a panel", () => {
  const home = resolveDocks(null, declared);

  it("takes it out of the dock it was in and puts it where it was dropped", () => {
    const moved = movePanel(home, "regions", "left", 0);
    expect(moved.left).toEqual(["regions", "canvases"]);
    expect(moved.right).toEqual(["layers"]);
  });

  it("reorders within one dock", () => {
    expect(movePanel(home, "regions", "right", 0).right).toEqual(["regions", "layers"]);
  });

  it("holds an index inside the dock", () => {
    expect(movePanel(home, "canvases", "bottom", 99).bottom).toEqual(["timeline", "canvases"]);
    expect(movePanel(home, "canvases", "bottom", -5).bottom).toEqual(["canvases", "timeline"]);
  });
});

describe("whether there is anything to forget", () => {
  it("says no while every panel is still at home", () => {
    expect(isUntouched(resolveDocks(null, declared), declared)).toBe(true);
  });

  it("says yes once one has been moved", () => {
    expect(isUntouched(movePanel(resolveDocks(null, declared), "regions", "left", 0), declared)).toBe(false);
  });
});

describe("the gap a panel drops into", () => {
  const edges = [
    { start: 0, end: 100 },
    { start: 100, end: 200 },
    { start: 200, end: 260 },
  ];

  it("is before a panel while the pointer is in its first half", () => {
    expect(dropIndex(edges, 10)).toBe(0);
    expect(dropIndex(edges, 120)).toBe(1);
  });

  it("is after a panel once the pointer is past its middle", () => {
    expect(dropIndex(edges, 60)).toBe(1);
    expect(dropIndex(edges, 255)).toBe(3);
  });

  it("is the start of an empty dock", () => {
    expect(dropIndex([], 40)).toBe(0);
  });
});

describe("reading what was stored", () => {
  it("takes a set of three lists and nothing else", () => {
    expect(isDocks({ left: [], right: [], bottom: [] })).toBe(true);
    expect(isDocks({ left: ["a"], right: ["b"], bottom: [] })).toBe(true);
    expect(isDocks({ left: [], right: [] })).toBe(false);
    expect(isDocks({ left: [1], right: [], bottom: [] })).toBe(false);
    expect(isDocks(null)).toBe(false);
    expect(isDocks("left")).toBe(false);
  });
});
