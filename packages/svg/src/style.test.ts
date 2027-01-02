import { apply, IDENTITY } from "@kinda-sketchy/geometry";
import { describe, expect, it } from "vitest";
import { propertiesOf, readColour, readLength, readStylesheet, readTransform } from "./style";
import { parseXml } from "./xml";

describe("transforms", () => {
  const at = (text: string, x: number, y: number) => apply(readTransform(text), { x, y });

  it("reads each function", () => {
    expect(readTransform("matrix(1,2,3,4,5,6)")).toEqual([1, 2, 3, 4, 5, 6]);
    expect(at("translate(10 5)", 1, 1)).toEqual({ x: 11, y: 6 });
    expect(at("translate(10)", 1, 1)).toEqual({ x: 11, y: 1 });
    expect(at("scale(2)", 3, 4)).toEqual({ x: 6, y: 8 });
    expect(at("scale(2 -1)", 3, 4)).toEqual({ x: 6, y: -4 });
    const turned = at("rotate(90)", 1, 0);
    expect(turned.x).toBeCloseTo(0);
    expect(turned.y).toBeCloseTo(1);
    expect(at("skewX(45)", 0, 2).x).toBeCloseTo(2);
    expect(at("skewY(45)", 2, 0).y).toBeCloseTo(2);
  });

  it("turns about a point, leaving that point where it was", () => {
    const fixed = at("rotate(37 5 5)", 5, 5);
    expect(fixed.x).toBeCloseTo(5);
    expect(fixed.y).toBeCloseTo(5);
  });

  it("applies a list left to right", () => {
    // Translate then scale moves by 10 and then doubles; the other order doubles the move as well.
    expect(at("translate(10 0) scale(2)", 1, 0)).toEqual({ x: 12, y: 0 });
    expect(at("scale(2) translate(10 0)", 1, 0)).toEqual({ x: 22, y: 0 });
  });

  it("skips what it cannot use and keeps the rest", () => {
    expect(readTransform("")).toEqual(IDENTITY);
    expect(readTransform("matrix(1 2 3)")).toEqual(IDENTITY);
    expect(at("wobble(3) translate(4 0)", 0, 0)).toEqual({ x: 4, y: 0 });
  });
});

describe("lengths", () => {
  it("reads pixels and the physical units, at 96 to the inch", () => {
    expect(readLength("12")).toBe(12);
    expect(readLength("12px")).toBe(12);
    expect(readLength("1in")).toBe(96);
    expect(readLength("72pt")).toBe(96);
    expect(readLength("25.4mm")).toBeCloseTo(96);
    expect(readLength("2.54cm")).toBeCloseTo(96);
  });

  it("measures a percentage against the whole, and gives up without one", () => {
    expect(readLength("50%", 400)).toBe(200);
    expect(readLength("50%")).toBeNull();
    expect(readLength("wide")).toBeNull();
    expect(readLength(undefined)).toBeNull();
    expect(readLength("10em")).toBeNull();
  });
});

describe("colours", () => {
  it("reads the spellings files use", () => {
    expect(readColour("#ff0000").colour).toBe("#ff0000");
    expect(readColour("#f00").colour).toBe("#ff0000");
    expect(readColour("#ff000080").colour).toBe("#ff000080");
    expect(readColour("rgb(255, 0, 0)").colour).toBe("#ff0000");
    expect(readColour("rgb(100%, 0%, 0%)").colour).toBe("#ff0000");
    expect(readColour("rgba(255 0 0 / 0.5)").colour).toBe("#ff000080");
    expect(readColour("hsl(120, 100%, 50%)").colour).toBe("#00ff00");
    expect(readColour("RebeccaPurple").colour).toBe("#663399");
  });

  it("folds fill-opacity into the alpha", () => {
    expect(readColour("#ff0000", 0.5).colour).toBe("#ff000080");
    expect(readColour("red", 0.5).colour).toBe("#ff000080");
    expect(readColour("#ff000080", 0.5).colour).toBe("#ff000040");
  });

  it("has no colour for none, and says what it points at for a url", () => {
    expect(readColour("none")).toEqual({ colour: null });
    expect(readColour(undefined)).toEqual({ colour: null });
    expect(readColour("url(#fade)")).toEqual({ colour: null, reference: "fade" });
    expect(readColour(`url("#fade")`).reference).toBe("fade");
  });

  it("hands back anything else as unknown rather than guessing", () => {
    expect(readColour("currentColor")).toEqual({ unknown: "currentColor", colour: null });
    // Four digits is the short form with an alpha, so the one that cannot be read is an odd length.
    expect(readColour("#ff00").colour).toBe("#ffff0000");
    expect(readColour("#12345")).toMatchObject({ unknown: "#12345" });
    expect(readColour("#12345z")).toMatchObject({ unknown: "#12345z" });
  });
});

describe("the cascade", () => {
  const file = `<svg>
    <style>.red { fill: #ff0000; stroke: #000000 } #one { fill: #00ff00 } g > .red { fill: #0000ff }</style>
    <rect class="red" id="one" fill="#cccccc" style="stroke-width: 4"/>
    <rect class="red" stroke="#111111"/>
  </svg>`;
  const root = parseXml(file);
  const sheet = readStylesheet(root);

  it("reads class and id rules and counts the selectors it cannot use", () => {
    expect(sheet.byClass.red).toEqual({ fill: "#ff0000", stroke: "#000000" });
    expect(sheet.byId.one).toEqual({ fill: "#00ff00" });
    expect(sheet.skipped).toEqual(["g > .red"]);
  });

  it("settles properties in the order a browser does", () => {
    // The attribute loses to the class, the class loses to the id, and the style attribute wins over all of them.
    expect(propertiesOf(root.children[1]!, sheet)).toEqual({
      fill: "#00ff00",
      stroke: "#000000",
      "stroke-width": "4",
    });
    expect(propertiesOf(root.children[2]!, sheet)).toEqual({ fill: "#ff0000", stroke: "#000000" });
  });

  it("reads a stylesheet written as CDATA, with comments in it", () => {
    const styled = parseXml(`<svg><style><![CDATA[ /* by Illustrator */ .cls-1 { fill: #123456; } ]]></style></svg>`);
    expect(readStylesheet(styled).byClass["cls-1"]).toEqual({ fill: "#123456" });
  });
});
