import type {
  Ellipse,
  Gradient,
  Group,
  KnownObject,
  PathShape,
  Rectangle,
  Reference,
  TextBox,
} from "@kinda-sketchy/document";
import { describe, expect, it } from "vitest";
import { readSvg } from "./read";

const page = (body: string, attributes = `viewBox="0 0 100 50"`) =>
  `<svg xmlns="http://www.w3.org/2000/svg" ${attributes}>${body}</svg>`;

const only = (body: string, attributes?: string) => {
  const read = readSvg(page(body, attributes));
  expect(read.objects).toHaveLength(1);
  return read.objects[0]!;
};

const lost = (body: string) => readSvg(page(body)).losses.map((l) => l.what);

describe("the page", () => {
  it("takes its size from the viewBox, and moves the drawing to the corner", () => {
    const read = readSvg(page(`<rect x="0" y="0" width="4" height="4"/>`, `viewBox="10 20 300 200"`));
    expect([read.width, read.height]).toEqual([300, 200]);
    expect(read.objects[0]!.transform).toEqual([1, 0, 0, 1, -10, -20]);
  });

  it("falls back to width and height, in any unit", () => {
    expect(readSvg(page("", `width="2in" height="1in"`))).toMatchObject({ width: 192, height: 96 });
  });

  it("says so when the file gives no size it can use", () => {
    const read = readSvg(page("", `width="100%" height="100%"`));
    expect([read.width, read.height]).toEqual([300, 150]);
    expect(read.losses[0]?.what).toMatch(/page size/);
  });

  it("refuses something that is not an SVG file", () => {
    expect(() => readSvg("<html><body/></html>")).toThrow(/not <svg>/);
  });
});

describe("shapes", () => {
  it("reads a rectangle, with its place in the transform", () => {
    const rect = only(`<rect x="5" y="6" width="20" height="10" rx="3" fill="#ff0000"/>`) as Rectangle;
    expect(rect).toMatchObject({ type: "rect", width: 20, height: 10, radius: 3, fill: "#ff0000" });
    expect(rect.transform).toEqual([1, 0, 0, 1, 5, 6]);
  });

  it("reads a circle and an ellipse as boxes about their centre", () => {
    const circle = only(`<circle cx="10" cy="10" r="4"/>`) as Ellipse;
    expect(circle).toMatchObject({ type: "ellipse", width: 8, height: 8 });
    expect(circle.transform).toEqual([1, 0, 0, 1, 6, 6]);
    expect(only(`<ellipse cx="0" cy="0" rx="3" ry="9"/>`)).toMatchObject({ width: 6, height: 18 });
  });

  it("reads a line and keeps its colour", () => {
    expect(only(`<line x1="1" y1="2" x2="3" y2="4" stroke="blue" stroke-width="2"/>`)).toMatchObject({
      type: "line",
      x1: 1,
      y2: 4,
      stroke: "#0000ff",
      strokeWidth: 2,
    });
  });

  it("reads a polygon as a closed outline and a polyline as an open one", () => {
    expect(only(`<polygon points="0,0 10,0 10,10"/>`)).toMatchObject({ type: "path", closed: true });
    const open = only(`<polyline points="0 0 10 0 10 10"/>`) as PathShape;
    expect(open.closed).toBe(false);
    expect(open.nodes.map((n) => [n.x, n.y])).toEqual([
      [0, 0],
      [10, 0],
      [10, 10],
    ]);
  });

  it("reads a path, with curves as handles on its nodes", () => {
    const path = only(`<path d="M 0 0 C 5 0 10 5 10 10 Z"/>`) as PathShape;
    expect(path.closed).toBe(true);
    expect(path.nodes).toHaveLength(2);
    expect(path.nodes[0]).toMatchObject({ x: 0, y: 0, outX: 5, outY: 0 });
    expect(path.nodes[1]).toMatchObject({ x: 10, y: 10, inX: 0, inY: -5 });
  });

  it("makes holes of the closed outlines inside a path", () => {
    const letter = only(`<path d="M 0 0 L 20 0 L 20 20 L 0 20 Z M 5 5 L 5 15 L 15 15 L 15 5 Z"/>`) as PathShape;
    expect(letter.holes).toHaveLength(1);
    expect(letter.holes[0]).toHaveLength(4);
  });

  it("turns a hole the other way when the file fills by the even-odd rule", () => {
    const same = `M 0 0 L 20 0 L 20 20 L 0 20 Z M 5 5 L 15 5 L 15 15 L 5 15 Z`;
    const nonZero = only(`<path d="${same}"/>`) as PathShape;
    const evenOdd = only(`<path d="${same}" fill-rule="evenodd"/>`) as PathShape;
    expect(nonZero.holes[0]!.map((n) => [n.x, n.y])).toEqual([
      [5, 5],
      [15, 5],
      [15, 15],
      [5, 15],
    ]);
    expect(evenOdd.holes[0]!.map((n) => [n.x, n.y])).toEqual([
      [5, 15],
      [15, 15],
      [15, 5],
      [5, 5],
    ]);
  });

  it("keeps several open outlines of one path together in a group", () => {
    const group = only(`<path d="M 0 0 L 5 5 M 10 10 L 15 15"/>`) as Group;
    expect(group.type).toBe("group");
    expect(group.children.map((c) => c.type)).toEqual(["path", "path"]);
  });

  it("leaves out a shape with no size", () => {
    expect(readSvg(page(`<rect width="0" height="10"/><circle r="0"/>`)).objects).toEqual([]);
  });
});

describe("structure", () => {
  it("keeps groups, ids and names, and folds transforms in", () => {
    const group = only(
      `<g id="outer" transform="translate(10 0)" inkscape:label="Arm"><rect width="4" height="4" transform="scale(2)"/></g>`,
    ) as Group;
    expect(group).toMatchObject({ type: "group", name: "Arm", extra: { svgId: "outer" } });
    expect(group.transform).toEqual([1, 0, 0, 1, 10, 0]);
    expect((group.children[0] as Rectangle).transform).toEqual([2, 0, 0, 2, 0, 0]);
  });

  it("hides what the file hides rather than dropping it", () => {
    expect((only(`<rect width="4" height="4" display="none"/>`) as Rectangle).visible).toBe(false);
    expect((only(`<rect width="4" height="4" style="visibility: hidden"/>`) as Rectangle).visible).toBe(false);
  });

  it("keeps a blend mode it has, and counts one it does not", () => {
    expect((only(`<rect width="4" height="4" style="mix-blend-mode: multiply"/>`) as Rectangle).blend).toBe("multiply");
    expect(lost(`<rect width="4" height="4" style="mix-blend-mode: hue"/>`)).toContain('the blend mode "hue"');
  });

  it("settles paint through the stylesheet", () => {
    const read = readSvg(
      page(`<style>.a { fill: #00ff00 }</style><rect class="a" width="4" height="4" fill="#ff0000"/>`),
    );
    expect(read.objects[0]).toMatchObject({ fill: "#00ff00" });
  });

  it("fills black when the file says nothing, as SVG does", () => {
    expect(only(`<rect width="4" height="4"/>`)).toMatchObject({ fill: "#000000", stroke: null, strokeWidth: 1 });
  });
});

describe("gradients", () => {
  const withGradient = (gradient: string, on = `<rect width="100" height="50" fill="url(#g)"/>`) =>
    readSvg(page(`<defs>${gradient}</defs>${on}`));

  it("reads a linear gradient over the shape's box", () => {
    const read = withGradient(
      `<linearGradient id="g"><stop offset="0" stop-color="#ff0000"/><stop offset="1" stop-color="#0000ff"/></linearGradient>`,
    );
    expect(read.objects[0]).toMatchObject({
      fill: {
        kind: "linear",
        from: { x: 0, y: 0 },
        to: { x: 100, y: 0 },
        stops: [
          { at: 0, colour: "#ff0000" },
          { at: 1, colour: "#0000ff" },
        ],
      } satisfies Gradient,
    });
  });

  it("follows href to another gradient for its stops", () => {
    const read = withGradient(
      `<linearGradient id="stops"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#000000"/></linearGradient>` +
        `<linearGradient id="g" xlink:href="#stops" x1="0" y1="0" x2="0" y2="1"/>`,
    );
    const fill = (read.objects[0] as Rectangle).fill as Gradient;
    expect(fill.stops).toHaveLength(2);
    expect(fill.to).toEqual({ x: 0, y: 50 });
  });

  it("reads one measured in user space", () => {
    const read = withGradient(
      `<linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="50" y2="0">` +
        `<stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#000000"/></linearGradient>`,
    );
    expect((read.objects[0] as Rectangle).fill).toMatchObject({ to: { x: 50, y: 0 } });
  });

  it("folds stop-opacity into the colour, and counts what it cannot keep", () => {
    const read = withGradient(
      `<radialGradient id="g" fx="0.2" spreadMethod="repeat"><stop offset="0" stop-color="#ffffff" stop-opacity="0.5"/>` +
        `<stop offset="100%" stop-color="#000000"/></radialGradient>`,
    );
    const fill = (read.objects[0] as Rectangle).fill as Gradient;
    expect(fill.kind).toBe("radial");
    expect(fill.stops[0]!.colour).toBe("#ffffff80");
    expect(fill.stops[1]!.at).toBe(1);
    expect(read.losses.map((l) => l.what)).toEqual(
      expect.arrayContaining(["a gradient that repeats", "a radial gradient lit from off centre"]),
    );
  });

  it("says so when a fill points at nothing", () => {
    expect(lost(`<rect width="4" height="4" fill="url(#missing)"/>`)).toContain(
      "a fill pointing at something that is not a gradient",
    );
  });
});

describe("text", () => {
  it("reads words, their font and their size", () => {
    const box = only(
      `<text id="t" x="10" y="40" font-family="Georgia, serif" font-size="20" font-weight="bold" font-style="italic" fill="#112233">Hello</text>`,
    ) as TextBox;
    expect(box).toMatchObject({
      type: "text",
      text: "Hello",
      font: { family: "Georgia", weight: 700, italic: true },
      size: 20,
      align: "left",
      fill: "#112233",
    });
    // The baseline in the file becomes the top of the box, an ascent above it.
    expect(box.transform).toEqual([1, 0, 0, 1, 10, 24]);
  });

  it("takes each placed tspan as a line of its own", () => {
    const box = only(
      `<text x="0" y="10" font-size="10"><tspan x="0" y="10">one</tspan><tspan x="0" dy="12">two</tspan></text>`,
    ) as TextBox;
    expect(box.text).toBe("one\ntwo");
  });

  it("keeps a tspan without a place of its own in the same line", () => {
    const box = only(`<text x="0" y="10" font-size="10">a <tspan fill="#ff0000">b</tspan></text>`) as TextBox;
    expect(box.text).toBe("a b");
  });

  it("reads the anchor as the alignment, and places the box by it", () => {
    const middle = only(`<text x="100" y="10" font-size="10" text-anchor="middle">hi</text>`) as TextBox;
    expect(middle.align).toBe("centre");
    expect(middle.transform[4]).toBe(100 - middle.width / 2);
    const end = only(`<text x="100" y="10" font-size="10" text-anchor="end">hi</text>`) as TextBox;
    expect(end.align).toBe("right");
    expect(end.transform[4]).toBe(100 - end.width);
  });

  it("leaves a box wide enough that its words do not wrap", () => {
    const box = only(`<text x="0" y="10" font-size="10">a longer line of words</text>`) as TextBox;
    expect(box.width).toBeGreaterThan("a longer line of words".length * 7);
  });

  it("counts text on a path and text placed letter by letter", () => {
    expect(lost(`<text x="0" y="0" rotate="10 20">hi</text>`)).toContain("text turned letter by letter");
    expect(lost(`<textPath href="#p">hi</textPath>`)).toContain("text on a path");
  });

  it("leaves out a text element with nothing in it", () => {
    expect(readSvg(page(`<text x="0" y="0"> </text>`)).objects).toEqual([]);
  });
});

describe("what does not come across", () => {
  it("counts each kind once, with the ids it happened on", () => {
    const read = readSvg(page(`<mask id="a"/><mask id="b"/><use id="c" href="#a"/>`));
    expect(read.objects).toEqual([]);
    expect(read.losses).toEqual([
      { what: "a mask", count: 2, ids: ["a", "b"] },
      { what: "a copy of another shape (use)", count: 1, ids: ["c"] },
    ]);
  });

  it("counts dashes, caps and joins, which this app has no room for", () => {
    expect(lost(`<path d="M0 0 L 5 5" stroke="#000000" stroke-dasharray="4 2" stroke-linecap="round"/>`)).toEqual([
      "a dashed line",
      "the shape of a line's ends",
    ]);
  });

  it("brings a picture in as a reference and says that exports leave it out", () => {
    const image = only(`<image href="cat.png" x="1" y="2" width="30" height="20"/>`) as Reference;
    expect(image).toMatchObject({ type: "reference", file: "cat.png", width: 30, height: 20 });
    expect(image.transform).toEqual([1, 0, 0, 1, 1, 2]);
  });

  it("passes over settings elements without calling them a loss", () => {
    const read = readSvg(page(`<title>Hero</title><desc>Drawn today</desc><metadata/><defs/>`));
    expect(read.objects).toEqual([]);
    expect(read.losses).toEqual([]);
  });

  it("counts an element it has never heard of", () => {
    expect(lost(`<wobble id="w"/>`)).toContain("an element this app does not know, <wobble>");
  });
});

describe("a file from a drawing app", () => {
  // The shape Illustrator writes: a stylesheet of classes, ids on everything, groups nested two deep.
  const illustrator = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <defs><style><![CDATA[ .cls-1 { fill: #2d6ca2; } .cls-2 { fill: url(#fade); } ]]></style>
      <linearGradient id="fade" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#2d6ca2" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <g id="Layer_1" data-name="Layer 1"><g id="body">
      <path id="back" class="cls-1" d="M8 8 h48 v48 h-48 Z"/>
      <circle id="light" class="cls-2" cx="32" cy="32" r="16"/>
    </g></g>
  </svg>`;

  it("keeps its groups, ids and gradients", () => {
    const read = readSvg(illustrator);
    expect([read.width, read.height]).toEqual([64, 64]);
    const outer = read.objects[0] as Group;
    const inner = outer.children[0] as Group;
    expect([outer.extra?.svgId, inner.extra?.svgId]).toEqual(["Layer_1", "body"]);
    const [back, light] = inner.children as [PathShape, Ellipse];
    expect(back).toMatchObject({ fill: "#2d6ca2", extra: { svgId: "back" } });
    expect(light.fill).toMatchObject({ kind: "linear", stops: [{ colour: "#ffffff" }, { colour: "#2d6ca200" }] });
    expect(read.losses).toEqual([]);
  });

  it("gives every object an id of this app's own", () => {
    const ids = new Set<string>();
    const collect = (objects: readonly KnownObject[]) => {
      for (const o of objects) {
        ids.add(o.id);
        if (o.type === "group") collect(o.children as readonly KnownObject[]);
      }
    };
    collect(readSvg(illustrator).objects);
    expect(ids.size).toBe(4);
  });
});

describe("effects", () => {
  it("reads back the effects this app writes beside its filter", () => {
    const effects = [{ kind: "blur", id: "e1", on: true, radius: 8 }];
    const read = readSvg(
      page(`<rect width="4" height="4" filter="url(#fx1)" data-ks-effects='${JSON.stringify(effects)}'/>`),
    );
    expect(read.objects[0]).toMatchObject({ effects: [{ kind: "blur", radius: 8, on: true }] });
    expect(read.losses).toEqual([]);
  });

  it("counts another app's filter as lost, since there is no reading one back", () => {
    const read = readSvg(page(`<rect id="a" width="4" height="4" filter="url(#whatever)"/>`));
    expect(read.losses.map((l) => l.what)).toEqual(["a filter"]);
    expect(read.objects[0]).not.toHaveProperty("effects");
  });

  it("passes over effects it does not understand rather than half reading them", () => {
    const read = readSvg(page(`<rect width="4" height="4" data-ks-effects='[{"kind":"warp"}]'/>`));
    expect(read.objects[0]).not.toHaveProperty("effects");
  });
});
