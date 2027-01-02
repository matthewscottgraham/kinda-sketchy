// Writing a canvas out as SVG. What cannot be said in SVG is counted, the same way reading one counts what is lost.
import { strokeOutline } from "@kinda-sketchy/brushes";
import {
  type BlendMode,
  type Canvas,
  type Fill,
  type Gradient,
  type KnownObject,
  type Layer,
  type SceneObject,
  type TextBox,
  outlineOf,
} from "@kinda-sketchy/document";
import { alphaOf, isIdentity, type Matrix, multiply, type Path, solid } from "@kinda-sketchy/geometry";
import { pathToD } from "./d";
import { Losses, type Loss } from "./losses";

export interface SvgWrite {
  readonly text: string;
  readonly losses: readonly Loss[];
}

export interface WriteOptions {
  /**
   * Writes pencil strokes as the shape of their line. Off, they are left out and counted: a pencil stroke is grain
   * stamped along a line, and an outline of it is a lie in the shape of a vector.
   */
  readonly outlineTextured?: boolean;
  /** How many decimal places numbers are written to. */
  readonly places?: number;
}

/** What SVG calls this app's blend modes. The ones it has no word for are counted as they are written. */
const BLEND: Readonly<Record<BlendMode, string>> = {
  normal: "normal",
  multiply: "multiply",
  screen: "screen",
  overlay: "overlay",
  darken: "darken",
  lighten: "lighten",
  add: "plus-lighter",
  difference: "difference",
};

/** What a pencil stroke left out of an export is called, so the app can offer to outline it instead. */
export const PENCIL_LEFT_OUT = "a pencil stroke, whose grain an outline cannot hold";

/**
 * What text written as letters is called, so the app can offer to write it as outlines instead. SVG has no text box
 * that wraps, and a reader without the font draws it in another, so the shape of the words is not guaranteed.
 */
export const TEXT_AS_LETTERS = "text, written as letters for a reader that has the font";

/** The ascent taken when writing text, matching what the reader takes. Four fifths of the size suits text fonts. */
const ASCENT = 0.8;

const escapeXml = (text: string) =>
  text.replace(/[<>&"']/g, (c) => `&${{ "<": "lt", ">": "gt", "&": "amp", '"': "quot", "'": "apos" }[c]};`);

/** The id an imported object came in with, so a file that goes out and back keeps the names it was written with. */
const svgIdOf = (o: { extra?: Record<string, unknown> }) =>
  typeof o.extra?.svgId === "string" ? o.extra.svgId : undefined;

/** An XML name cannot begin with a digit, and this app's own ids sometimes do. */
const asId = (id: string) => (/^[A-Za-z_]/.test(id) ? id : `o${id}`);

export class SvgWriter {
  private readonly losses = new Losses();
  private readonly defs: string[] = [];
  private readonly places: number;
  private gradients = 0;
  private clips = 0;

  constructor(
    private readonly canvas: Canvas,
    private readonly options: WriteOptions = {},
  ) {
    this.places = options.places ?? 3;
  }

  write(): SvgWrite {
    const body = this.canvas.layers.filter((l) => l.objects.length).map((l) => this.layer(l));
    const background = this.canvas.background
      ? [
          `  <rect width="${this.canvas.width}" height="${this.canvas.height}" ${this.paintAttributes({ fill: this.canvas.background, stroke: null, strokeWidth: 0 })}/>`,
        ]
      : [];
    const defs = this.defs.length ? [`  <defs>\n${this.defs.join("\n")}\n  </defs>`] : [];
    const text = [
      `<?xml version="1.0" encoding="UTF-8"?>`,
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"`,
      `     width="${this.canvas.width}" height="${this.canvas.height}"`,
      `     viewBox="0 0 ${this.canvas.width} ${this.canvas.height}">`,
      ...defs,
      ...background,
      ...body,
      `</svg>`,
      ``,
    ].join("\n");
    return { text, losses: this.losses.list() };
  }

  private n(value: number) {
    return Number(value.toFixed(this.places)).toString();
  }

  /** A layer becomes a group Inkscape and this app both read back as a layer. */
  private layer(layer: Layer): string {
    const attributes = [
      `id="${asId(layer.id)}"`,
      `inkscape:groupmode="layer"`,
      `inkscape:label="${escapeXml(layer.name)}"`,
      ...this.compositing(layer, layer.opacity),
    ];
    const children = layer.objects.map((o, i) => this.object(o, layer.objects, i, 2)).filter(Boolean);
    return `  <g ${attributes.join(" ")}>\n${children.join("\n")}\n  </g>`;
  }

  /** opacity, blend mode and visibility, which objects and layers both have. */
  private compositing(of: { blend?: BlendMode; visible?: boolean }, opacity: number): string[] {
    const out: string[] = [];
    if (opacity !== 1) out.push(`opacity="${this.n(opacity)}"`);
    const blend = of.blend && of.blend !== "normal" ? BLEND[of.blend] : null;
    if (blend) {
      if (blend === "plus-lighter") this.losses.add("the Add blend mode, which some apps do not know as plus-lighter");
      out.push(`style="mix-blend-mode: ${blend}"`);
    }
    if (of.visible === false) out.push(`display="none"`);
    return out;
  }

  private object(o: SceneObject, siblings: readonly SceneObject[], at: number, depth: number): string {
    const pad = "  ".repeat(depth);
    const element = this.element(o, depth);
    if (!element || o.type === "unknown" || !o.clip) return element;
    const below = this.clipTarget(siblings, at);
    if (!below) return element;
    const clip = this.clipPath(below);
    if (!clip) return element;
    // The clip goes on a group around the object, so the shape below can be written in the space they share.
    return `${pad}<g clip-path="url(#${clip})">\n${element}\n${pad}</g>`;
  }

  /** What a clipped object is shown through: the nearest object below it that is not itself clipped. */
  private clipTarget(siblings: readonly SceneObject[], at: number): SceneObject | null {
    for (let i = at - 1; i >= 0; i--) {
      const candidate = siblings[i]!;
      if (candidate.type !== "unknown" && !candidate.clip) return candidate;
    }
    return null;
  }

  /** A clipPath holding an object's shape, in the space it and the clipped object share. */
  private clipPath(below: SceneObject): string | null {
    if (below.type === "unknown") return null;
    const shapes = this.shapesOf(below, below.transform);
    if (!shapes.length) return null;
    const id = `clip${++this.clips}`;
    const inside = shapes
      .map(({ path, matrix }) => `      <path d="${pathToD(path, this.places)}"${this.transform(matrix)}/>`)
      .join("\n");
    this.defs.push(`    <clipPath id="${id}" clipPathUnits="userSpaceOnUse">\n${inside}\n    </clipPath>`);
    return id;
  }

  /** Every shape inside an object, with where each sits, for clipping. A group gives one for each child. */
  private shapesOf(o: KnownObject, matrix: Matrix): { path: Path; matrix: Matrix }[] {
    if (o.type === "group")
      return o.children.flatMap((c) => (c.type === "unknown" ? [] : this.shapesOf(c, multiply(matrix, c.transform))));
    const path = o.type === "stroke" ? strokeOutline(o) : outlineOf(o);
    return path && path.length ? [{ path, matrix }] : [];
  }

  private transform(matrix: Matrix) {
    return isIdentity(matrix) ? "" : ` transform="matrix(${matrix.map((v) => this.n(v)).join(",")})"`;
  }

  /** The object itself, without its clipping. Empty when SVG has no way to say it. */
  private element(o: SceneObject, depth: number): string {
    const pad = "  ".repeat(depth);
    if (o.type === "unknown") {
      this.losses.add(`an object from a newer version of this app (${o.originalType})`, o.id);
      return "";
    }
    if (o.type === "reference") {
      this.losses.add("a reference picture, which exports leave out", svgIdOf(o) ?? o.id);
      return "";
    }
    const common = [this.idOf(o), ...this.compositing(o, o.opacity)].join(" ");
    if (o.type === "group") {
      if (!o.children.length) return "";
      const children = o.children.map((c, i) => this.object(c, o.children, i, depth + 1)).filter(Boolean);
      if (!children.length) return "";
      return `${pad}<g ${common}${this.transform(o.transform)}>\n${children.join("\n")}\n${pad}</g>`;
    }
    if (o.type === "stroke") {
      const textured = o.brush.kind === "pencil";
      if (textured && !this.options.outlineTextured) {
        this.losses.add(PENCIL_LEFT_OUT, o.id);
        return "";
      }
      if (textured) this.losses.add("the grain of a pencil stroke, written as the shape of its line", o.id);
      const paint = { fill: o.color, stroke: null, strokeWidth: 0 };
      const d = pathToD(strokeOutline(o), this.places);
      if (!d) return "";
      return `${pad}<path ${common}${this.transform(o.transform)} ${this.paintAttributes(paint)} fill-rule="nonzero" d="${d}"/>`;
    }
    if (o.type === "text") return this.text(o, common, pad);
    const paint = this.paintAttributes(o);
    const shape = this.shape(o);
    if (!shape) return "";
    return `${pad}<${shape.name} ${common}${this.transform(o.transform)} ${paint}${shape.own}/>`;
  }

  /** Words, as one `tspan` per line of the text. Where the lines wrap in the box cannot be written. */
  private text(o: TextBox, common: string, pad: string): string {
    if (o.text === "") return "";
    this.losses.add(TEXT_AS_LETTERS, svgIdOf(o) ?? o.id);
    const step = o.size * o.lineHeight;
    const x = o.align === "centre" ? o.width / 2 : o.align === "right" ? o.width : 0;
    const anchor = o.align === "centre" ? "middle" : o.align === "right" ? "end" : "start";
    const font = [
      `font-family="${escapeXml(o.font.family)}"`,
      `font-size="${this.n(o.size)}"`,
      ...(o.font.weight === 400 ? [] : [`font-weight="${Math.round(o.font.weight)}"`]),
      ...(o.font.italic ? [`font-style="italic"`] : []),
      ...(o.letterSpacing ? [`letter-spacing="${this.n(o.letterSpacing)}"`] : []),
      ...(anchor === "start" ? [] : [`text-anchor="${anchor}"`]),
    ].join(" ");
    const lines = o.text.split("\n").map((line, at) => {
      const y = o.size * ASCENT + at * step;
      return `${pad}  <tspan x="${this.n(x)}" y="${this.n(y)}">${escapeXml(line)}</tspan>`;
    });
    const paint = this.paintAttributes(o);
    const open = `${pad}<text ${common}${this.transform(o.transform)} ${paint} ${font}>`;
    return `${open}\n${lines.join("\n")}\n${pad}</text>`;
  }

  /** A shape keeps its own kind where SVG has one, so a rectangle read back is still a rectangle. */
  private shape(o: KnownObject): { name: string; own: string } | null {
    switch (o.type) {
      case "rect":
        return {
          name: "rect",
          own:
            ` width="${this.n(o.width)}" height="${this.n(o.height)}"` + (o.radius ? ` rx="${this.n(o.radius)}"` : ""),
        };
      case "ellipse":
        return {
          name: "ellipse",
          own: ` cx="${this.n(o.width / 2)}" cy="${this.n(o.height / 2)}" rx="${this.n(o.width / 2)}" ry="${this.n(o.height / 2)}"`,
        };
      case "line":
        return {
          name: "line",
          own: ` x1="${this.n(o.x1)}" y1="${this.n(o.y1)}" x2="${this.n(o.x2)}" y2="${this.n(o.y2)}"`,
        };
      default: {
        const path = outlineOf(o);
        const d = path && pathToD(path, this.places);
        return d ? { name: "path", own: ` d="${d}"` } : null;
      }
    }
  }

  private idOf(o: KnownObject) {
    const id = `id="${escapeXml(asId(svgIdOf(o) ?? o.id))}"`;
    return o.name ? `${id} inkscape:label="${escapeXml(o.name)}"` : id;
  }

  /** fill, stroke and their opacities. A gradient goes into defs and is pointed at. */
  private paintAttributes(paint: { fill?: Fill | null; stroke?: string | null; strokeWidth?: number }): string {
    const out: string[] = [];
    const fill = paint.fill ?? null;
    if (fill === null) out.push(`fill="none"`);
    else if (typeof fill === "string") out.push(...this.colour("fill", fill));
    else out.push(`fill="url(#${this.gradient(fill)})"`);
    if (paint.stroke) {
      out.push(...this.colour("stroke", paint.stroke));
      out.push(`stroke-width="${this.n(paint.strokeWidth ?? 1)}"`);
    }
    return out.join(" ");
  }

  /** A colour with its alpha, which SVG keeps apart from the colour itself. */
  private colour(property: string, colour: string): string[] {
    const alpha = alphaOf(colour);
    return [`${property}="${solid(colour)}"`, ...(alpha < 1 ? [`${property}-opacity="${this.n(alpha)}"`] : [])];
  }

  /** A gradient in the shape's own space, which is what userSpaceOnUse means inside the shape's own transform. */
  private gradient(gradient: Gradient): string {
    const id = `gradient${++this.gradients}`;
    const stops = gradient.stops
      .map(
        (s) =>
          `      <stop offset="${this.n(s.at)}" stop-color="${solid(s.colour)}"` +
          (alphaOf(s.colour) < 1 ? ` stop-opacity="${this.n(alphaOf(s.colour))}"` : "") +
          `/>`,
      )
      .join("\n");
    const { from, to } = gradient;
    const where =
      gradient.kind === "linear"
        ? `x1="${this.n(from.x)}" y1="${this.n(from.y)}" x2="${this.n(to.x)}" y2="${this.n(to.y)}"`
        : `cx="${this.n(from.x)}" cy="${this.n(from.y)}" r="${this.n(Math.hypot(to.x - from.x, to.y - from.y))}"`;
    const name = gradient.kind === "linear" ? "linearGradient" : "radialGradient";
    this.defs.push(`    <${name} id="${id}" gradientUnits="userSpaceOnUse" ${where}>\n${stops}\n    </${name}>`);
    return id;
  }
}

/** Writes a canvas as SVG text, and says what could not come across. */
export function writeSvg(canvas: Canvas, options?: WriteOptions): SvgWrite {
  return new SvgWriter(canvas, options).write();
}
