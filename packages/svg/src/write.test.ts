import {
  createCanvas,
  type Canvas,
  type Gradient,
  type Group,
  type KnownObject,
  type Layer,
  type PathShape,
  type Rectangle,
  type SceneObject,
  type Stroke,
  type TextBox,
} from "@kinda-sketchy/document";
import { describe, expect, it } from "vitest";
import { readSvg } from "./read";
import { TEXT_AS_LETTERS, writeSvg } from "./write";

const base = {
  transform: [1, 0, 0, 1, 0, 0] as const,
  opacity: 1,
  visible: true,
  locked: false,
};

const rect = (over: Partial<Rectangle> = {}): Rectangle => ({
  type: "rect",
  id: "a1",
  ...base,
  fill: "#ff0000",
  stroke: null,
  strokeWidth: 1,
  width: 20,
  height: 10,
  radius: 0,
  ...over,
});

const stroke = (kind: "ink" | "pencil" = "ink"): Stroke => ({
  type: "stroke",
  id: "s1",
  ...base,
  color: "#112233",
  brush: { id: kind, kind, size: 6, pressure: 1, taper: 0.5, opacity: 1 },
  seed: 1,
  start: 0,
  blunt: [false, false],
  nodes: [
    { x: 0, y: 0, inX: 0, inY: 0, outX: 0, outY: 0, pressure: 1, width: 1 },
    { x: 30, y: 10, inX: 0, inY: 0, outX: 0, outY: 0, pressure: 1, width: 1 },
  ],
});

const canvasOf = (objects: SceneObject[], over: Partial<Layer> = {}, background: string | null = null): Canvas => {
  const canvas = createCanvas(100, 50);
  return {
    ...canvas,
    background,
    layers: [{ ...canvas.layers[0]!, name: "Ink", objects, ...over }],
  };
};

const write = (objects: SceneObject[], over?: Partial<Layer>, background?: string | null) =>
  writeSvg(canvasOf(objects, over, background));

describe("the file as a whole", () => {
  it("writes the canvas size, the layers and the background", () => {
    const { text } = write([rect()], {}, "#ffffff");
    expect(text).toContain(`viewBox="0 0 100 50"`);
    expect(text).toContain(`width="100" height="50"`);
    expect(text).toContain(`inkscape:groupmode="layer" inkscape:label="Ink"`);
    // The background is the first thing drawn.
    expect(text.indexOf(`fill="#ffffff"`)).toBeLessThan(text.indexOf("Ink"));
  });

  it("leaves out a background the canvas does not have, and layers with nothing on them", () => {
    const { text } = write([]);
    expect(text).not.toContain("<rect");
    expect(text).not.toContain("<g ");
  });

  it("escapes what a name puts in the file", () => {
    const { text } = write([rect({ name: `Tom & "Jerry" <1>` })]);
    expect(text).toContain(`inkscape:label="Tom &amp; &quot;Jerry&quot; &lt;1&gt;"`);
  });

  it("starts an id that begins with a digit with a letter, as XML needs", () => {
    expect(write([rect({ id: "7abc" })]).text).toContain(`id="o7abc"`);
  });
});

describe("shapes", () => {
  it("keeps each kind of shape, so one read back is what it was", () => {
    const { text } = write([
      rect({ id: "r", radius: 3 }),
      { ...rect({ id: "e" }), type: "ellipse" } as KnownObject,
      { type: "line", id: "l", ...base, x1: 0, y1: 0, x2: 10, y2: 5, stroke: "#000000", strokeWidth: 2 },
    ]);
    expect(text).toContain(`<rect id="r"`);
    expect(text).toContain(`rx="3"`);
    expect(text).toContain(`<ellipse id="e" fill="#ff0000" cx="10" cy="5" rx="10" ry="5"/>`);
    expect(text).toContain(`<line id="l"`);
  });

  it("writes a polygon and an outline as paths", () => {
    const { text } = write([
      {
        type: "polygon",
        id: "p",
        ...base,
        fill: "#000000",
        stroke: null,
        strokeWidth: 1,
        width: 10,
        height: 10,
        sides: 3,
      },
    ]);
    expect(text).toContain(`<path id="p"`);
    expect(text).toMatch(/d="M[^"]+Z"/);
  });

  it("writes a transform only where there is one", () => {
    expect(write([rect()]).text).not.toContain("transform=");
    expect(write([rect({ transform: [2, 0, 0, 2, 5, 6] })]).text).toContain(`transform="matrix(2,0,0,2,5,6)"`);
  });

  it("splits a colour's alpha out, as SVG keeps them apart", () => {
    const { text } = write([rect({ fill: "#ff000080", stroke: "#00ff00", strokeWidth: 4 })]);
    expect(text).toContain(`fill="#ff0000" fill-opacity="0.502"`);
    expect(text).toContain(`stroke="#00ff00" stroke-width="4"`);
  });

  it("says none rather than leaving a fill out, since SVG fills black by default", () => {
    expect(write([rect({ fill: null })]).text).toContain(`fill="none"`);
  });

  it("keeps opacity, blend and being hidden", () => {
    const { text } = write([rect({ opacity: 0.5, blend: "multiply", visible: false })]);
    expect(text).toContain(`opacity="0.5"`);
    expect(text).toContain(`style="mix-blend-mode: multiply"`);
    expect(text).toContain(`display="none"`);
  });

  it("counts the Add blend mode, which has another name in SVG", () => {
    const { text, losses } = write([rect({ blend: "add" })]);
    expect(text).toContain("plus-lighter");
    expect(losses.map((l) => l.what)).toEqual(["the Add blend mode, which some apps do not know as plus-lighter"]);
  });
});

describe("gradients", () => {
  const gradient: Gradient = {
    kind: "linear",
    from: { x: 0, y: 0 },
    to: { x: 20, y: 0 },
    stops: [
      { at: 0, colour: "#ff0000" },
      { at: 1, colour: "#0000ff80" },
    ],
  };

  it("writes one in the shape's own space and points the fill at it", () => {
    const { text } = write([rect({ fill: gradient })]);
    expect(text).toContain(
      `<linearGradient id="gradient1" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="20" y2="0">`,
    );
    expect(text).toContain(`<stop offset="1" stop-color="#0000ff" stop-opacity="0.502"/>`);
    expect(text).toContain(`fill="url(#gradient1)"`);
  });

  it("writes a radial one as a centre and a radius", () => {
    const { text } = write([rect({ fill: { ...gradient, kind: "radial", to: { x: 3, y: 4 } } })]);
    expect(text).toContain(`<radialGradient id="gradient1" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="5">`);
  });
});

describe("groups and clipping", () => {
  const group = (children: SceneObject[], over: Partial<Group> = {}): Group => ({
    type: "group",
    id: "g1",
    ...base,
    children,
    ...over,
  });

  it("writes a group, and leaves out an empty one", () => {
    expect(write([group([rect()])]).text).toContain(`<g id="g1">`);
    expect(write([group([])]).text).not.toContain("g1");
  });

  it("clips through the shape below, in the space the two share", () => {
    const { text } = write([rect({ id: "under", transform: [1, 0, 0, 1, 5, 5] }), rect({ id: "over", clip: true })]);
    expect(text).toContain(`<clipPath id="clip1" clipPathUnits="userSpaceOnUse">`);
    expect(text).toContain(`transform="matrix(1,0,0,1,5,5)"`);
    expect(text).toContain(`<g clip-path="url(#clip1)">`);
  });

  it("draws a clipped object as usual with nothing below it", () => {
    const { text } = write([rect({ clip: true })]);
    expect(text).not.toContain("clipPath");
  });
});

describe("strokes", () => {
  it("writes an ink stroke as the shape of its line", () => {
    const { text, losses } = write([stroke()]);
    expect(text).toContain(`<path id="s1"`);
    expect(text).toContain(`fill="#112233"`);
    expect(losses).toEqual([]);
  });

  it("leaves a pencil stroke out and counts it", () => {
    const { text, losses } = write([stroke("pencil")]);
    expect(text).not.toContain("s1");
    expect(losses).toEqual([{ what: "a pencil stroke, whose grain an outline cannot hold", count: 1, ids: ["s1"] }]);
  });

  it("outlines a pencil stroke when asked, and says the grain went", () => {
    const { text, losses } = writeSvg(canvasOf([stroke("pencil")]), { outlineTextured: true });
    expect(text).toContain(`<path id="s1"`);
    expect(losses[0]!.what).toMatch(/grain of a pencil stroke/);
  });
});

describe("what cannot go out", () => {
  it("leaves references out, as every other export does", () => {
    const { text, losses } = write([{ type: "reference", id: "ref", ...base, file: "cat.png", width: 10, height: 10 }]);
    expect(text).not.toContain("cat.png");
    expect(losses[0]).toMatchObject({ what: "a reference picture, which exports leave out", count: 1 });
  });

  it("counts an object from a newer version of the app", () => {
    const { losses } = write([{ type: "unknown", id: "u", originalType: "mesh", extra: {} }]);
    expect(losses[0]!.what).toBe("an object from a newer version of this app (mesh)");
  });
});

const words = (over: Partial<TextBox> = {}): TextBox => ({
  type: "text",
  id: "w1",
  ...base,
  text: "Hello",
  font: { family: "Georgia", weight: 400, italic: false },
  size: 20,
  lineHeight: 1.2,
  letterSpacing: 0,
  align: "left",
  width: 80,
  height: 24,
  fill: "#112233",
  stroke: null,
  strokeWidth: 1,
  ...over,
});

describe("text", () => {
  it("writes the words, the font and the colour", () => {
    const { text } = write([words()]);
    expect(text).toContain(`font-family="Georgia"`);
    expect(text).toContain(`font-size="20"`);
    expect(text).toContain(`fill="#112233"`);
    expect(text).toContain(`<tspan x="0" y="16">Hello</tspan>`);
  });

  it("writes the weight and the slant only when they are not the usual ones", () => {
    expect(write([words()]).text).not.toContain("font-weight");
    const bold = write([words({ font: { family: "Georgia", weight: 700, italic: true } })]).text;
    expect(bold).toContain(`font-weight="700"`);
    expect(bold).toContain(`font-style="italic"`);
  });

  it("writes one tspan for each line", () => {
    const { text } = write([words({ text: "one\ntwo" })]);
    expect(text).toContain(`y="16">one<`);
    expect(text).toContain(`y="40">two<`);
  });

  it("writes the alignment as the anchor, at the matching place in the box", () => {
    expect(write([words({ align: "centre" })]).text).toContain(`text-anchor="middle"`);
    expect(write([words({ align: "centre" })]).text).toContain(`<tspan x="40"`);
    expect(write([words({ align: "right" })]).text).toContain(`<tspan x="80"`);
  });

  it("says text was written as letters, so the app can offer outlines instead", () => {
    expect(write([words()]).losses.map((l) => l.what)).toEqual([TEXT_AS_LETTERS]);
  });

  it("writes nothing for an empty box", () => {
    const { text } = write([words({ text: "" })]);
    expect(text).not.toContain("<text");
  });

  it("escapes what it writes", () => {
    expect(write([words({ text: "a < b & c" })]).text).toContain("a &lt; b &amp; c");
  });
});

describe("a round trip", () => {
  it("brings text back with its words, font, size and alignment", () => {
    const canvas = canvasOf([words({ text: "one\ntwo", align: "centre", transform: [1, 0, 0, 1, 10, 5] })]);
    const { text } = writeSvg(canvas);
    const read = readSvg(text);
    const back = read.objects[0] as Group;
    const box = back.children[0] as TextBox;
    expect(box).toMatchObject({
      type: "text",
      text: "one\ntwo",
      font: { family: "Georgia", weight: 400, italic: false },
      size: 20,
      align: "centre",
      fill: "#112233",
    });
    // The box is measured again on the way in, so it lands where the words do, not where the old box was.
    expect(box.transform[5]).toBe(5);
  });

  it("brings back the shapes, names, ids, colours and gradients that went out", () => {
    const canvas = canvasOf([
      rect({
        id: "box",
        name: "Box",
        fill: "#2d6ca2",
        stroke: "#000000",
        strokeWidth: 2,
        transform: [1, 0, 0, 1, 8, 4],
      }),
      {
        type: "group",
        id: "arm",
        ...base,
        transform: [1, 0, 0, 1, 20, 0],
        children: [
          { ...rect({ id: "inner" }), type: "ellipse" } as KnownObject,
          rect({
            id: "fade",
            fill: {
              kind: "linear",
              from: { x: 0, y: 0 },
              to: { x: 20, y: 10 },
              stops: [
                { at: 0, colour: "#ffffff" },
                { at: 1, colour: "#00000000" },
              ],
            },
          }),
        ],
      },
    ]);
    const { text, losses } = writeSvg(canvas);
    expect(losses).toEqual([]);
    const back = readSvg(text);
    expect([back.width, back.height]).toEqual([100, 50]);
    expect(back.losses).toEqual([]);
    const [layer] = back.objects as [Group];
    expect(layer.name).toBe("Ink");
    const [box, arm] = layer.children as [Rectangle, Group];
    expect(box).toMatchObject({
      type: "rect",
      name: "Box",
      extra: { svgId: "box" },
      fill: "#2d6ca2",
      stroke: "#000000",
      strokeWidth: 2,
      width: 20,
      height: 10,
    });
    expect(box.transform).toEqual([1, 0, 0, 1, 8, 4]);
    expect(arm.transform).toEqual([1, 0, 0, 1, 20, 0]);
    const [inner, fade] = arm.children as [KnownObject, Rectangle];
    expect(inner.type).toBe("ellipse");
    expect(fade.fill).toMatchObject({
      kind: "linear",
      from: { x: 0, y: 0 },
      to: { x: 20, y: 10 },
      stops: [{ colour: "#ffffff" }, { colour: "#00000000" }],
    });
  });

  it("keeps a path's curves and holes through a trip out and back", () => {
    const nodes = [
      { x: 0, y: 0, inX: 0, inY: 0, outX: 5, outY: 0 },
      { x: 20, y: 20, inX: 0, inY: -5, outX: 0, outY: 0 },
      { x: 0, y: 20, inX: 0, inY: 0, outX: 0, outY: 0 },
    ];
    const holes = [
      [
        { x: 5, y: 10, inX: 0, inY: 0, outX: 0, outY: 0 },
        { x: 10, y: 15, inX: 0, inY: 0, outX: 0, outY: 0 },
        { x: 5, y: 15, inX: 0, inY: 0, outX: 0, outY: 0 },
      ],
    ];
    const shape: PathShape = {
      type: "path",
      id: "p",
      ...base,
      fill: "#000000",
      stroke: null,
      strokeWidth: 1,
      nodes,
      closed: true,
      holes,
    };
    const back = readSvg(writeSvg(canvasOf([shape])).text);
    const path = (back.objects[0] as Group).children[0] as PathShape;
    expect(path.closed).toBe(true);
    expect(path.nodes.map((n) => [n.x, n.y, n.outX, n.inY])).toEqual(nodes.map((n) => [n.x, n.y, n.outX, n.inY]));
    expect(path.holes[0]!.map((n) => [n.x, n.y])).toEqual(holes[0]!.map((n) => [n.x, n.y]));
  });
});

describe("effects and masks", () => {
  const blur = { kind: "blur" as const, id: "e1", on: true, radius: 10 };

  it("writes a blur as a filter, and says again what the effect was", () => {
    const { text } = write([rect({ effects: [blur] })]);
    expect(text).toContain(`<filter id="fx1"`);
    expect(text).toContain(`<feGaussianBlur in="SourceGraphic" stdDeviation="5"`);
    expect(text).toContain(`filter="url(#fx1)"`);
    expect(text).toContain(`data-ks-effects=`);
  });

  it("leaves out an effect that is off, and writes nothing when they all are", () => {
    const { text } = write([rect({ effects: [{ ...blur, on: false }] })]);
    expect(text).not.toContain("filter");
  });

  it("writes a shadow, an outline and an adjustment in the order they are listed", () => {
    const { text } = write([
      rect({
        effects: [
          { kind: "outline", id: "a", on: true, width: 3, colour: "#0000ff" },
          { kind: "adjust", id: "b", on: true, brightness: 0, contrast: 0, saturation: -1, hue: 0 },
        ],
      }),
    ]);
    const morphology = text.indexOf("feMorphology");
    const colour = text.indexOf("feColorMatrix");
    expect(morphology).toBeGreaterThan(-1);
    expect(colour).toBeGreaterThan(morphology);
    expect(text).toContain(`flood-color="#0000ff"`);
  });

  it("shows what is clipped to a mask through an SVG mask, and does not draw the mask itself", () => {
    const { text } = write([
      rect({ id: "base", mask: "luminance", fill: "#ffffff" }),
      rect({ id: "over", clip: true }),
    ]);
    expect(text).toContain(`<mask id="mask1" maskUnits="userSpaceOnUse" style="mask-type: luminance">`);
    expect(text).toContain(`<g mask="url(#mask1)">`);
    // The base is drawn once, inside the mask, and not again in the picture.
    expect(text.match(/id="base"/g)).toHaveLength(1);
  });

  it("says so when a mask shows where it has no paint, which SVG cannot", () => {
    const { losses } = write([rect({ id: "base", mask: "alpha-out" }), rect({ id: "over", clip: true })]);
    expect(losses.map((l) => l.what)).toContain("a mask that shows where it has none, which SVG cannot say");
  });
});

describe("effects out and back", () => {
  it("comes back as it went, through a file this app wrote", () => {
    const effects = [
      { kind: "shadow" as const, id: "e1", on: true, x: 4, y: 6, radius: 8, spread: 2, colour: "#00000080" },
      { kind: "adjust" as const, id: "e2", on: false, brightness: 0.2, contrast: 0, saturation: 0, hue: 30 },
    ];
    const { text } = write([rect({ effects })]);
    // The layer comes back as a group, with the object inside it.
    const back = readSvg(text);
    const group = back.objects[0] as unknown as { children: { effects?: unknown }[] };
    expect(group.children[0]).toMatchObject({ effects });
  });
});
