// Reading an SVG file into objects this app can draw. What cannot come across is counted rather than guessed at,
// and the count is what the loss report shows. Decision 0010 has the whole list.
import {
  type BlendMode,
  BLEND_MODES,
  type Fill,
  type Gradient,
  type GradientStop,
  type Group,
  type Id,
  type KnownObject,
  newId,
  type PathNode,
  type PathShape,
  type TextAlign,
  readEffectsJson,
  type Effect,
} from "@kinda-sketchy/document";
import { IDENTITY, type Matrix, multiply, type Path, type Point } from "@kinda-sketchy/geometry";
import { parseD } from "./d";
import { propertiesOf, readColour, readLength, readStylesheet, readTransform, type Stylesheet } from "./style";
import { Losses, type Loss } from "./losses";
import { parseXml, type XmlElement } from "./xml";

export type { Loss };

export interface SvgRead {
  readonly width: number;
  readonly height: number;
  /** Top to bottom as the file draws them, for one layer named after the file. */
  readonly objects: readonly KnownObject[];
  readonly losses: readonly Loss[];
}

/** Elements that hold settings rather than drawing, and are no loss when they are passed over. */
/** How a weight is written in CSS, where it is not a number. Lighter and bolder need the parent, which is not read. */
const WEIGHTS: Readonly<Record<string, number>> = { normal: 400, bold: 700, lighter: 300, bolder: 700 };
const ANCHORS: Readonly<Record<string, TextAlign>> = { start: "left", middle: "centre", end: "right" };

const QUIET = new Set(["defs", "style", "title", "desc", "metadata", "namedview", "linearGradient", "radialGradient"]);

const NOT_DRAWN: Readonly<Record<string, string>> = {
  textPath: "text on a path",
  use: "a copy of another shape (use)",
  symbol: "a symbol",
  clipPath: "clipping",
  mask: "a mask",
  filter: "a filter",
  pattern: "a pattern fill",
  marker: "an arrow head or other marker",
  switch: "a switch between alternatives",
  foreignObject: "something from outside SVG",
  script: "a script",
  animate: "an animation",
  animateMotion: "an animation",
  animateTransform: "an animation",
  set: "an animation",
};

const numberOf = (text: string | undefined, fallback = 0) => readLength(text) ?? fallback;

/** Where a shape sits, taken off its own measurements and put into its transform, as this app's objects work. */
const placed = (own: Matrix, x: number, y: number): Matrix => multiply(own, [1, 0, 0, 1, x, y]);

const signedArea = (nodes: readonly PathNode[]) =>
  nodes.reduce((sum, p, i) => {
    const q = nodes[(i + 1) % nodes.length]!;
    return sum + (p.x * q.y - q.x * p.y);
  }, 0) / 2;

const reversed = (nodes: readonly PathNode[]): PathNode[] =>
  [...nodes].reverse().map((n) => ({ ...n, inX: n.outX, inY: n.outY, outX: n.inX, outY: n.inY }));

/** A node still being built, before it is handed over as the document's read-only kind. */
type Loose = { -readonly [K in keyof PathNode]: PathNode[K] };

/** A geometry path cut into its subpaths, each as nodes with handles, which is how the document holds an outline. */
export function subpathsOf(path: Path): { nodes: Loose[]; closed: boolean }[] {
  const out: { nodes: Loose[]; closed: boolean }[] = [];
  let current: { nodes: Loose[]; closed: boolean } | null = null;
  const node = (p: Point): Loose => ({ x: p.x, y: p.y, inX: 0, inY: 0, outX: 0, outY: 0 });
  for (const segment of path) {
    if (segment.kind === "move") {
      current = { nodes: [node(segment.to)], closed: false };
      out.push(current);
      continue;
    }
    if (!current) continue;
    if (segment.kind === "close") {
      current.closed = true;
      continue;
    }
    const last = current.nodes.at(-1)!;
    if (segment.kind === "cubic") {
      last.outX = segment.c1.x - last.x;
      last.outY = segment.c1.y - last.y;
      const next = node(segment.to);
      next.inX = segment.c2.x - next.x;
      next.inY = segment.c2.y - next.y;
      current.nodes.push(next);
    } else current.nodes.push(node(segment.to));
  }
  // A closed subpath whose last node lands back on the first has one node too many.
  for (const sub of out) {
    const [first] = sub.nodes;
    const last = sub.nodes.at(-1);
    if (sub.closed && first && last && sub.nodes.length > 1 && last.x === first.x && last.y === first.y) {
      first.inX = last.inX;
      first.inY = last.inY;
      sub.nodes.pop();
    }
  }
  return out.filter((sub) => sub.nodes.length > 1);
}

interface Paint {
  readonly fill: Fill | null;
  readonly stroke: string | null;
  readonly strokeWidth: number;
}

interface Common {
  readonly id: Id;
  readonly name?: string;
  readonly transform: Matrix;
  readonly opacity: number;
  readonly visible: boolean;
  readonly locked: boolean;
  readonly extra?: { readonly svgId: string };
  readonly blend?: BlendMode;
  readonly effects?: readonly Effect[];
}

export class SvgReader {
  private readonly losses = new Losses();
  private readonly sheet: Stylesheet;
  private readonly gradients = new Map<string, XmlElement>();

  constructor(private readonly root: XmlElement) {
    this.sheet = readStylesheet(root);
    for (const element of this.all(root))
      if (element.local === "linearGradient" || element.local === "radialGradient") {
        const id = element.attributes.id;
        if (id) this.gradients.set(id, element);
      }
    for (const selector of this.sheet.skipped) this.losses.add(`a stylesheet rule for "${selector}"`);
  }

  private *all(element: XmlElement): Generator<XmlElement> {
    yield element;
    for (const child of element.children) yield* this.all(child);
  }

  read(): SvgRead {
    const { width, height, shift } = this.page();
    const objects = this.children(this.root, shift);
    return { width, height, objects, losses: this.losses.list() };
  }

  /** The canvas size, and the move that puts the file's own origin at its top left corner. */
  private page() {
    const box = (this.root.attributes.viewBox ?? "")
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (box.length === 4 && box.every((n) => Number.isFinite(n)) && box[2]! > 0 && box[3]! > 0) {
      if (this.root.attributes.preserveAspectRatio)
        this.losses.add("the way the drawing is fitted to the page (preserveAspectRatio)");
      return { width: box[2]!, height: box[3]!, shift: [1, 0, 0, 1, -box[0]!, -box[1]!] as Matrix };
    }
    const width = readLength(this.root.attributes.width);
    const height = readLength(this.root.attributes.height);
    if (width === null || height === null) this.losses.add("the page size, which the file does not give in pixels");
    // The size SVG falls back to when a file says nothing useful.
    return { width: width ?? 300, height: height ?? 150, shift: IDENTITY };
  }

  private children(parent: XmlElement, outer: Matrix): KnownObject[] {
    const out: KnownObject[] = [];
    for (const child of parent.children) out.push(...this.element(child, outer));
    return out;
  }

  private element(element: XmlElement, outer: Matrix): KnownObject[] {
    const name = element.local;
    if (QUIET.has(name)) return [];
    const lost = NOT_DRAWN[name];
    if (lost) {
      this.losses.add(lost, element.attributes.id);
      return [];
    }
    const properties = propertiesOf(element, this.sheet);
    const common = this.common(element, properties, outer);
    switch (name) {
      case "g":
      case "a":
      case "svg":
        return [this.group(element, common)];
      case "rect":
        return this.rect(element, properties, common);
      case "circle":
      case "ellipse":
        return this.ellipse(element, properties, common);
      case "line":
        return this.line(element, properties, common);
      case "polyline":
      case "polygon":
        return this.polyline(element, properties, common, name === "polygon");
      case "path":
        return this.path(element, properties, common);
      case "image":
        return this.image(element, common);
      case "text":
        return this.text(element, properties, common);
      default:
        this.losses.add(`an element this app does not know, <${element.name}>`, element.attributes.id);
        return [];
    }
  }

  /**
   * The lines of a text element. A `tspan` with a place of its own starts a new line, which is how every drawing
   * app writes more than one line; one without stays in the line it is in.
   */
  private textLines(element: XmlElement): string[] {
    const lines: string[] = [""];
    const add = (text: string) => (lines[lines.length - 1] += text);
    /** Set once anything has been written, so the first placed tspan does not leave an empty line above it. */
    let started = false;
    const walk = (parent: XmlElement) => {
      if (parent.text) {
        add(parent.text);
        started ||= parent.text.trim() !== "";
      }
      for (const child of parent.children) {
        if (child.local === "tspan") {
          const own = child.attributes.x !== undefined || child.attributes.dy !== undefined;
          if (own && started) lines.push("");
          if (child.attributes.dx !== undefined) this.losses.add("text moved letter by letter", element.attributes.id);
          walk(child);
          started = true;
        } else if (child.local === "textPath") {
          this.losses.add("text on a path", element.attributes.id);
        } else if (child.text) {
          add(child.text);
          started ||= child.text.trim() !== "";
        }
      }
    };
    walk(element);
    return lines.map((line) => line.replace(/\s+/g, " ").trim()).filter((line, at, all) => line || at < all.length - 1);
  }

  /**
   * Words in a box. SVG draws text from its baseline along one line, and this app holds it in a box that wraps,
   * so the box is worked out from the font size: wide enough for the longest line not to wrap, and placed so the
   * first baseline lands where the file puts it. The ascent is taken as four fifths of the size, which is near
   * enough for every text font; the exact figure needs the font itself, which is not here.
   */
  private text(element: XmlElement, properties: Record<string, string>, common: Common): KnownObject[] {
    const lines = this.textLines(element);
    const text = lines.join("\n");
    if (text.trim() === "") return [];
    const id = common.extra?.svgId;
    const size = readLength(properties["font-size"]) ?? 16;
    const family = (properties["font-family"] ?? "Helvetica")
      .split(",")[0]!
      .trim()
      .replace(/^["']|["']$/g, "");
    const weight = WEIGHTS[properties["font-weight"] ?? "normal"] ?? Number(properties["font-weight"]) ?? 400;
    const slant = properties["font-style"] ?? "normal";
    const align = ANCHORS[properties["text-anchor"] ?? "start"] ?? "left";
    const letterSpacing = readLength(properties["letter-spacing"]) ?? 0;
    const lineHeight = 1.2;
    // Room for the longest line at a generous width per letter, so what came in on one line stays on one line.
    const longest = Math.max(...lines.map((line) => line.length));
    const width = longest * (size * 0.75 + letterSpacing) + size;
    const height = lines.length * size * lineHeight;
    // Most files put the place on the first tspan rather than on the text element, so both are looked at.
    const placedSpan = element.children.find((c) => c.local === "tspan" && c.attributes.x !== undefined);
    const from = { ...placedSpan?.attributes, ...element.attributes };
    const x = numberOf(from.x) - (align === "centre" ? width / 2 : align === "right" ? width : 0);
    const y = numberOf(from.y) - size * 0.8;
    if (element.attributes.rotate !== undefined) this.losses.add("text turned letter by letter", id);
    if (element.attributes.textLength !== undefined) this.losses.add("text stretched to a length", id);
    return [
      {
        type: "text",
        ...common,
        transform: placed(common.transform, x, y),
        ...this.paint(properties, common, { width, height }),
        text,
        font: { family, weight: Math.min(1000, Math.max(100, weight)), italic: slant !== "normal" },
        size,
        lineHeight,
        letterSpacing,
        align,
        width,
        height,
      },
    ];
  }

  private common(element: XmlElement, properties: Record<string, string>, outer: Matrix): Common {
    const id = element.attributes.id;
    const label = element.attributes["inkscape:label"];
    const effects = this.effectsOf(element, properties, id);
    const blend = properties["mix-blend-mode"];
    if (blend && blend !== "normal" && !(BLEND_MODES as readonly string[]).includes(blend))
      this.losses.add(`the blend mode "${blend}"`, id);
    for (const [property, what] of [
      ["stroke-dasharray", "a dashed line"],
      ["stroke-linecap", "the shape of a line's ends"],
      ["stroke-linejoin", "the shape of a line's corners"],
      ["stroke-miterlimit", "the shape of a line's corners"],
    ] as const)
      if (properties[property] && properties[property] !== "none") this.losses.add(what, id);

    return {
      id: newId(),
      ...(label ? { name: label } : {}),
      transform: multiply(outer, readTransform(element.attributes.transform ?? "")),
      opacity: Math.max(0, Math.min(1, Number(properties.opacity ?? 1) || (properties.opacity ? 0 : 1))),
      visible: properties.display !== "none" && properties.visibility !== "hidden",
      locked: false,
      ...(id ? { extra: { svgId: id } } : {}),
      ...(blend && blend !== "normal" && (BLEND_MODES as readonly string[]).includes(blend)
        ? { blend: blend as BlendMode }
        : {}),
      ...(effects ? { effects } : {}),
    };
  }

  /**
   * The effects this app wrote beside its filter. Another app's filter is counted as lost instead: there is no
   * reading a filter back into the handful of effects this app has.
   */
  private effectsOf(element: XmlElement, properties: Record<string, string>, id: string | undefined) {
    const written = element.attributes["data-ks-effects"];
    if (written) {
      const read = readEffectsJson(written);
      if (read) return read;
    }
    if (properties.filter && properties.filter !== "none") this.losses.add("a filter", id);
    return undefined;
  }

  private group(element: XmlElement, common: Common): Group {
    if (element.local === "svg" && element.attributes.viewBox)
      this.losses.add("a nested page's clipping", element.attributes.id);
    return { type: "group", ...common, transform: common.transform, children: this.children(element, IDENTITY) };
  }

  /** Paint, with a gradient worked out in the shape's own space where the fill points at one. */
  private paint(properties: Record<string, string>, common: Common, box: { width: number; height: number }): Paint {
    const id = common.extra?.svgId;
    const fill = readColour(properties.fill ?? "#000000", Number(properties["fill-opacity"] ?? 1));
    const stroke = readColour(properties.stroke, Number(properties["stroke-opacity"] ?? 1));
    if (fill.unknown) this.losses.add(`the fill "${fill.unknown}"`, id);
    if (stroke.unknown) this.losses.add(`the line colour "${stroke.unknown}"`, id);
    if (stroke.reference) this.losses.add("a gradient on a line, which this app paints flat", id);
    return {
      fill: fill.reference ? this.gradient(fill.reference, box, id) : fill.colour,
      stroke: stroke.colour,
      strokeWidth: numberOf(properties["stroke-width"], 1),
    };
  }

  /** A gradient from the file, in the shape's own space, which is where this app keeps one. */
  private gradient(reference: string, box: { width: number; height: number }, on?: string): Fill | null {
    const seen = new Set<string>();
    let element: XmlElement | undefined = this.gradients.get(reference);
    if (!element) {
      this.losses.add("a fill pointing at something that is not a gradient", on);
      return null;
    }
    // Gradients share their stops and settings through href, which is how every drawing app writes them.
    const chain: XmlElement[] = [];
    while (element && !seen.has(element.attributes.id ?? "")) {
      seen.add(element.attributes.id ?? "");
      chain.push(element);
      const href: string | undefined = element.attributes["xlink:href"] ?? element.attributes.href;
      element = href?.startsWith("#") ? this.gradients.get(href.slice(1)) : undefined;
    }
    const attribute = (name: string) => chain.find((e) => e.attributes[name] !== undefined)?.attributes[name];
    const stopsFrom = chain.find((e) => e.children.some((c) => c.local === "stop"));
    const kind = chain[0]!.local === "radialGradient" ? "radial" : "linear";

    const stops: GradientStop[] = (stopsFrom?.children ?? [])
      .filter((c) => c.local === "stop")
      .map((c) => {
        const properties = propertiesOf(c, this.sheet);
        const offset = c.attributes.offset ?? "0";
        const at = offset.trim().endsWith("%") ? Number.parseFloat(offset) / 100 : Number(offset);
        const colour = readColour(
          properties["stop-color"] ?? c.attributes["stop-color"] ?? "#000000",
          Number(properties["stop-opacity"] ?? c.attributes["stop-opacity"] ?? 1),
        );
        return { at: Math.max(0, Math.min(1, Number.isFinite(at) ? at : 0)), colour: colour.colour ?? "#00000000" };
      });
    if (stops.length < 2) {
      this.losses.add("a gradient with fewer than two stops", on);
      return stops[0]?.colour ?? null;
    }

    const spread = attribute("spreadMethod");
    if (spread && spread !== "pad")
      this.losses.add(`a gradient that ${spread === "repeat" ? "repeats" : "reflects"}`, on);
    const userSpace = attribute("gradientUnits") === "userSpaceOnUse";
    const shift = readTransform(attribute("gradientTransform") ?? "");
    const toOwn = (p: Point): Point => {
      const moved = { x: shift[0] * p.x + shift[2] * p.y + shift[4], y: shift[1] * p.x + shift[3] * p.y + shift[5] };
      return userSpace ? moved : { x: moved.x * box.width, y: moved.y * box.height };
    };

    if (kind === "linear") {
      const from = toOwn({
        x: this.fraction(attribute("x1"), 0, userSpace, box.width),
        y: this.fraction(attribute("y1"), 0, userSpace, box.height),
      });
      const to = toOwn({
        x: this.fraction(attribute("x2"), 1, userSpace, box.width),
        y: this.fraction(attribute("y2"), 0, userSpace, box.height),
      });
      return { kind, from, to, stops } satisfies Gradient;
    }
    if (attribute("fx") !== undefined || attribute("fy") !== undefined)
      this.losses.add("a radial gradient lit from off centre", on);
    const centre = toOwn({
      x: this.fraction(attribute("cx"), 0.5, userSpace, box.width),
      y: this.fraction(attribute("cy"), 0.5, userSpace, box.height),
    });
    const radius = this.fraction(attribute("r"), 0.5, userSpace, Math.max(box.width, box.height));
    const edge = toOwn({
      x: this.fraction(attribute("cx"), 0.5, userSpace, box.width) + radius,
      y: this.fraction(attribute("cy"), 0.5, userSpace, box.height),
    });
    return { kind, from: centre, to: edge, stops } satisfies Gradient;
  }

  /** A gradient's coordinate: a fraction of the shape's box by default, or a length in user space. */
  private fraction(text: string | undefined, fallback: number, userSpace: boolean, whole: number): number {
    if (text === undefined) return userSpace ? fallback * whole : fallback;
    const percent = text.trim().endsWith("%");
    const n = Number.parseFloat(text);
    if (!Number.isFinite(n)) return userSpace ? fallback * whole : fallback;
    return percent ? (userSpace ? (n / 100) * whole : n / 100) : n;
  }

  private rect(element: XmlElement, properties: Record<string, string>, common: Common): KnownObject[] {
    const width = numberOf(element.attributes.width);
    const height = numberOf(element.attributes.height);
    if (width <= 0 || height <= 0) return [];
    const rx = element.attributes.rx === undefined ? null : numberOf(element.attributes.rx);
    const ry = element.attributes.ry === undefined ? null : numberOf(element.attributes.ry);
    if (rx !== null && ry !== null && rx !== ry)
      this.losses.add("corners rounded differently across and down", common.extra?.svgId);
    const radius = Math.min(rx ?? ry ?? 0, Math.min(width, height) / 2);
    const transform = placed(common.transform, numberOf(element.attributes.x), numberOf(element.attributes.y));
    return [
      {
        type: "rect",
        ...common,
        transform,
        ...this.paint(properties, common, { width, height }),
        width,
        height,
        radius,
      },
    ];
  }

  private ellipse(element: XmlElement, properties: Record<string, string>, common: Common): KnownObject[] {
    const round = element.local === "circle";
    const rx = round ? numberOf(element.attributes.r) : numberOf(element.attributes.rx);
    const ry = round ? rx : numberOf(element.attributes.ry);
    if (rx <= 0 || ry <= 0) return [];
    const [width, height] = [rx * 2, ry * 2];
    const transform = placed(
      common.transform,
      numberOf(element.attributes.cx) - rx,
      numberOf(element.attributes.cy) - ry,
    );
    return [
      { type: "ellipse", ...common, transform, ...this.paint(properties, common, { width, height }), width, height },
    ];
  }

  private line(element: XmlElement, properties: Record<string, string>, common: Common): KnownObject[] {
    const paint = this.paint({ ...properties, fill: "none" }, common, { width: 1, height: 1 });
    return [
      {
        type: "line",
        ...common,
        x1: numberOf(element.attributes.x1),
        y1: numberOf(element.attributes.y1),
        x2: numberOf(element.attributes.x2),
        y2: numberOf(element.attributes.y2),
        stroke: paint.stroke ?? "#000000",
        strokeWidth: paint.strokeWidth,
      },
    ];
  }

  private polyline(
    element: XmlElement,
    properties: Record<string, string>,
    common: Common,
    closed: boolean,
  ): KnownObject[] {
    const numbers = (element.attributes.points ?? "").match(/[+-]?(?:\d*\.\d+|\d+\.?)(?:[eE][+-]?\d+)?/g) ?? [];
    const nodes: Loose[] = [];
    for (let i = 0; i + 1 < numbers.length; i += 2)
      nodes.push({ x: Number(numbers[i]), y: Number(numbers[i + 1]), inX: 0, inY: 0, outX: 0, outY: 0 });
    if (nodes.length < 2) return [];
    return [this.outline(nodes, [], closed, properties, common)];
  }

  private path(element: XmlElement, properties: Record<string, string>, common: Common): KnownObject[] {
    let subpaths: { nodes: Loose[]; closed: boolean }[];
    try {
      subpaths = subpathsOf(parseD(element.attributes.d ?? ""));
    } catch {
      this.losses.add("a path this app could not read", common.extra?.svgId);
      return [];
    }
    if (!subpaths.length) return [];
    const [first, ...rest] = subpaths as [{ nodes: Loose[]; closed: boolean }, ...typeof subpaths];
    if (rest.length && rest.every((sub) => sub.closed) && first.closed) {
      const evenOdd = (properties["fill-rule"] ?? "").trim() === "evenodd";
      const outlineWay = Math.sign(signedArea(first.nodes));
      const holes = rest.map((sub) =>
        evenOdd && Math.sign(signedArea(sub.nodes)) === outlineWay ? reversed(sub.nodes) : sub.nodes,
      );
      return [this.outline(first.nodes, holes, true, properties, common)];
    }
    const parts = subpaths.map((sub) => this.outline(sub.nodes, [], sub.closed, properties, common));
    if (parts.length === 1) return parts;
    // Several open outlines in one path cannot be one object here, so they travel together as a group.
    return [{ type: "group", ...common, children: parts.map((p) => ({ ...p, transform: IDENTITY })) }];
  }

  private outline(
    nodes: readonly PathNode[],
    holes: readonly (readonly PathNode[])[],
    closed: boolean,
    properties: Record<string, string>,
    common: Common,
  ): PathShape {
    const xs = nodes.map((n) => n.x);
    const ys = nodes.map((n) => n.y);
    const box = { width: Math.max(...xs) - Math.min(...xs) || 1, height: Math.max(...ys) - Math.min(...ys) || 1 };
    return { type: "path", ...common, ...this.paint(properties, common, box), nodes: [...nodes], closed, holes };
  }

  /**
   * A picture becomes a reference, which the canvas draws and every export leaves out. `file` holds the address as
   * the file wrote it until the app copies the picture into the project's references folder.
   */
  private image(element: XmlElement, common: Common): KnownObject[] {
    const href = element.attributes["xlink:href"] ?? element.attributes.href;
    if (!href) return [];
    this.losses.add("a picture, which comes in as a reference and so is left out of exports", common.extra?.svgId);
    const width = numberOf(element.attributes.width);
    const height = numberOf(element.attributes.height);
    const transform = placed(common.transform, numberOf(element.attributes.x), numberOf(element.attributes.y));
    return [{ type: "reference", ...common, transform, file: href, width, height }];
  }
}

/** Reads an SVG file. Throws only when the text is not XML with an `svg` element in it. */
export function readSvg(text: string): SvgRead {
  const root = parseXml(text);
  if (root.local !== "svg") throw new Error(`This file starts with <${root.name}>, not <svg>.`);
  return new SvgReader(root).read();
}
