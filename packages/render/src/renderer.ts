// Draws a canvas with CanvasKit. Everything CanvasKit makes is owned here and freed here.
import {
  anyEffect,
  outlineOf,
  type BlendMode,
  type Effect,
  type Canvas,
  type Gradient,
  type KnownObject,
  type Layer,
  type MaskKind,
  type Reference,
  type SceneObject,
  type Stroke,
  type TextBox,
  type TextFont,
} from "@kinda-sketchy/document";
import {
  invert,
  multiply,
  transformRect,
  intersects,
  isEmpty,
  EMPTY,
  type Matrix,
  formatColour,
  type Path,
  type Point,
  type Rect,
} from "@kinda-sketchy/geometry";
import { pencilStamps, STAMP_PIXELS, stampTexture, strokeAlphaRamp, strokeOutline } from "@kinda-sketchy/brushes";
import { layoutText, placedGlyphs } from "@kinda-sketchy/text";
import { effectFilter } from "./effects";
import { evenly, type RenderFont } from "./fonts";
import type * as CK from "canvaskit-wasm";
import { changedArea, effectMargin, paintedBounds } from "./changed";
import { toCkPath } from "./merge";
import { shapeKey } from "./sameShape";

/** Something drawn over the artwork in screen pixels, such as a selection outline. Never part of an export. */
export interface Mark {
  path: Path;
  fill?: string;
  stroke?: string;
  width?: number;
  /** Lengths of dash and gap. */
  dash?: readonly [number, number];
}

export interface Look {
  /** Around the canvas. */
  pasteboard: string;
  /** Edge of the canvas. */
  edge: string;
  /** Shown where the canvas is see-through. Size is in screen pixels. */
  checker: { size: number; light: string; dark: string };
}

export interface Frame {
  canvas: Canvas;
  /** From canvas pixels to screen pixels. */
  view: Matrix;
  look: Look;
  /** A shape being drawn, shown on top until it is added. */
  preview?: { object: KnownObject; matrix: Matrix } | null;
  /**
   * A stroke being drawn. It changes every frame, so it is drawn over the kept picture of the artwork
   * instead of being part of it. `matrix` takes it to canvas pixels.
   */
  live?: { object: KnownObject; matrix: Matrix } | null;
  /** Other frames, faded and tinted under the artwork. Compared by identity, so keep the same list while it holds. */
  onion?: readonly OnionSkin[];
  marks: readonly Mark[];
}

/** A neighbouring frame shown faintly while drawing, so the next pose can be drawn over the last. */
export interface OnionSkin {
  /** What the frame draws. */
  canvas: Canvas;
  /** The frame's box on that canvas. Nothing outside it is shown. */
  clip: Rect;
  /** Moves the frame so its pivot lines up with the current frame's. */
  offset: Point;
  /** "#rrggbb", mixed into the frame's colours. */
  tint: string;
  /** 0 to 1. */
  opacity: number;
}

/** `quick` may stretch the last picture instead of drawing it again, for smooth panning and zooming. */
export type Quality = "full" | "quick";

export interface Renderer {
  /** Returns how long drawing all the artwork took, in milliseconds, or 0 if any of the last picture was reused. */
  draw(frame: Frame, quality?: Quality): number;
  /** The screen surface changed size. */
  resize(surface: CK.Surface): void;
  /** The colour of the artwork at a point on the canvas, as solid "#rrggbb", or null where nothing is drawn. */
  colourAt(canvas: Canvas, at: Point): string | null;
  /**
   * The canvas as it is exported: `scale` pixels for each canvas pixel, as unpremultiplied RGBA rows. References are
   * always left out. Every export goes through here. Null if the image is too large to make.
   */
  exportPixels(canvas: Canvas, options?: ExportOptions): { width: number; height: number; pixels: Uint8Array } | null;
  /** Something the drawing depends on changed outside the canvas, such as a reference picture loading. */
  refresh(): void;
  /** How many outlines are held, for leak tests. */
  readonly held: number;
  dispose(): void;
}

/** Something kept ready to draw, freed when its object is gone. */
interface Drawing {
  draw(c: CK.Canvas, opacity: number): void;
  free(): void;
}

const ck3x3 = ([a, b, c, d, e, f]: Matrix) => [a, c, e, b, d, f, 0, 0, 1];

export interface ExportOptions {
  /** Image pixels for each canvas pixel. 1 if missing. */
  scale?: number;
  /** The part of the canvas, in canvas pixels. The whole canvas if missing. */
  box?: Rect;
  /** Large images are drawn in squares of this many pixels, so no single drawing surface gets too big. */
  tile?: number;
}

const TILE = 4096;

export interface RendererOptions {
  /** The picture for a reference file, or null while it loads or if it is missing. */
  picture?: (file: string) => CK.Image | null;
  /** The font a text box asks for, or the nearest the computer has. Null leaves the text undrawn. */
  font?: (font: TextFont) => RenderFont | null;
}

export function createRenderer(ck: CK.CanvasKit, surface: CK.Surface, options: RendererOptions = {}): Renderer {
  /** Set while exporting, when references are left out. */
  let exporting = false;
  let screen = surface;
  let content: CK.Surface | null = null;
  let picture: {
    image: CK.Image;
    canvas: Canvas;
    view: Matrix;
    look: Look;
    preview: Frame["preview"];
    onion: Frame["onion"];
  } | null = null;
  const paths = new Map<SceneObject, CK.Path>();
  const strokes = new Map<SceneObject, Drawing>();
  const gradients = new Map<Gradient, CK.Paint>();
  const paints = new Map<string, CK.Paint>();
  /** One paint with its image filter for each list of effects in use, kept while that list is in the canvas. */
  const effects = new Map<readonly Effect[], CK.Paint | null>();
  const checkers = new Map<string, CK.Shader>();
  const scratch = new ck.Paint();
  scratch.setAntiAlias(true);

  let stamps: CK.Image | null = null;
  /** One pixel, for reading colours. */
  let probe: CK.Surface | null = null;

  const contentSurface = () => (content ??= screen.makeSurface(screen.imageInfo()));

  const toCk = (path: Path) => toCkPath(ck, path);

  function pathOf(object: SceneObject): CK.Path | null {
    const o = shapeKey(object);
    let made = paths.get(o);
    if (!made) {
      const outline = outlineOf(o);
      if (!outline) return null;
      made = toCk(outline);
      paths.set(o, made);
    }
    return made;
  }

  /** The four pencil mark shapes, made the first time a pencil stroke is drawn. */
  function stampImage(): CK.Image {
    if (stamps) return stamps;
    const info = {
      width: STAMP_PIXELS * 4,
      height: STAMP_PIXELS,
      colorType: ck.ColorType.RGBA_8888,
      alphaType: ck.AlphaType.Premul,
      colorSpace: ck.ColorSpace.SRGB,
    };
    const raw = ck.MakeImage(info, stampTexture(), STAMP_PIXELS * 16)!;
    stamps = raw.makeCopyWithDefaultMipmaps();
    raw.delete();
    return stamps;
  }

  /** Builds what is needed to draw a stroke. The caller frees it. */
  function makeStroke(o: Stroke): Drawing {
    const color = ck.parseColorString(o.color);
    const p = new ck.Paint();
    p.setAntiAlias(true);
    if (o.brush.kind === "pencil") {
      const list = pencilStamps(o);
      const src = new Float32Array(list.length * 4);
      const xf = new Float32Array(list.length * 4);
      const colors = new Uint32Array(list.length);
      const D = STAMP_PIXELS;
      list.forEach((m, i) => {
        const scale = m.size / D;
        const [cos, sin] = [Math.cos(m.angle) * scale, Math.sin(m.angle) * scale];
        src.set([m.shape * D, 0, (m.shape + 1) * D, D], i * 4);
        // Turn and scale around the middle of the mark.
        xf.set([cos, sin, m.x - (cos * D) / 2 + (sin * D) / 2, m.y - (sin * D) / 2 - (cos * D) / 2], i * 4);
        colors[i] = ((Math.round(Math.min(1, m.alpha) * 255) << 24) | 0xffffff) >>> 0;
      });
      const tint = ck.ColorFilter.MakeMatrix([
        0,
        0,
        0,
        0,
        color[0]!,
        0,
        0,
        0,
        0,
        color[1]!,
        0,
        0,
        0,
        0,
        color[2]!,
        0,
        0,
        0,
        1,
        0,
      ]);
      p.setColorFilter(tint);
      tint.delete();
      const image = stampImage();
      const sampling = { filter: ck.FilterMode.Linear, mipmap: ck.MipmapMode.Linear };
      return {
        draw(c, opacity) {
          withOpacity(c, opacity, () => c.drawAtlas(image, src, xf, p, ck.BlendMode.Modulate, colors, sampling));
        },
        free: () => p.delete(),
      };
    }
    const path = toCk(strokeOutline(o));
    const alpha = color[3]! * o.brush.opacity;
    // Where the stroke fades along its length it is laid down solid and then masked, rather than drawn in
    // pieces: overlapping see-through pieces would darken where they meet.
    const ramp = strokeAlphaRamp(o);
    const fade = ramp && new ck.Paint();
    const disc = ramp && new ck.Paint();
    if (fade && disc) {
      fade.setBlendMode(ck.BlendMode.DstIn);
      disc.setAntiAlias(true);
      disc.setColor(ck.WHITE);
      // The strongest of any discs that overlap wins, so where they meet is as solid as either alone.
      disc.setBlendMode(ck.BlendMode.Lighten);
    }
    return {
      draw(c, opacity) {
        p.setColor(color);
        p.setAlphaf(alpha * opacity);
        if (!ramp || !fade || !disc) return void c.drawPath(path, p);
        c.saveLayer();
        c.drawPath(path, p);
        c.saveLayer(fade);
        for (const d of ramp) {
          disc.setAlphaf(d.alpha);
          c.drawCircle(d.x, d.y, d.r, disc);
        }
        c.restore();
        c.restore();
      },
      free() {
        path.delete();
        p.delete();
        fade?.delete();
        disc?.delete();
      },
    };
  }

  function strokeOf(stroke: Stroke): Drawing {
    const o = shapeKey(stroke) as Stroke;
    let made = strokes.get(o);
    if (!made) strokes.set(o, (made = makeStroke(o)));
    return made;
  }

  /** A paint for a colour and style. Kept, as the same few are used over and over. */
  function paint(color: string, style: "fill" | "stroke", width = 1, round = false): CK.Paint {
    const key = `${color} ${style} ${width} ${round}`;
    let p = paints.get(key);
    if (!p) {
      p = new ck.Paint();
      p.setAntiAlias(true);
      p.setColor(ck.parseColorString(color));
      if (style === "stroke") {
        p.setStyle(ck.PaintStyle.Stroke);
        p.setStrokeWidth(width);
        if (round) {
          p.setStrokeCap(ck.StrokeCap.Round);
          p.setStrokeJoin(ck.StrokeJoin.Round);
        }
      }
      paints.set(key, p);
    }
    return p;
  }

  /** A paint for a gradient fill. Kept for as long as the fill, as gradients change while they are dragged. */
  function gradientPaint(g: Gradient): CK.Paint {
    let p = gradients.get(g);
    if (!p) {
      p = new ck.Paint();
      p.setAntiAlias(true);
      const colours = g.stops.map((s) => ck.parseColorString(s.colour));
      const places = g.stops.map((s) => s.at);
      const reach = Math.hypot(g.to.x - g.from.x, g.to.y - g.from.y);
      const shader =
        g.kind === "radial"
          ? ck.Shader.MakeRadialGradient(
              [g.from.x, g.from.y],
              Math.max(reach, 0.01),
              colours,
              places,
              ck.TileMode.Clamp,
            )
          : ck.Shader.MakeLinearGradient([g.from.x, g.from.y], [g.to.x, g.to.y], colours, places, ck.TileMode.Clamp);
      p.setShader(shader);
      shader.delete();
      gradients.set(g, p);
    }
    return p;
  }

  /** The paints an object is drawn with, in order. */
  function paintsOf(o: Exclude<KnownObject, Stroke | Reference>): CK.Paint[] {
    switch (o.type) {
      case "line":
        return [paint(o.stroke, "stroke", o.strokeWidth, true)];
      case "group":
        return [];
      default:
        return [
          ...(o.fill === null ? [] : [typeof o.fill === "string" ? paint(o.fill, "fill") : gradientPaint(o.fill)]),
          ...(o.stroke === null ? [] : [paint(o.stroke, "stroke", o.strokeWidth)]),
        ];
    }
  }

  /** Draws through a see-through layer when needed, so overlapping parts do not show through each other. */
  function withOpacity(c: CK.Canvas, opacity: number, draw: () => void) {
    if (opacity >= 1) return draw();
    scratch.setAlphaf(opacity);
    c.saveLayer(scratch);
    draw();
    c.restore();
  }

  /** The paint that carries a list of effects, made once and kept. Null when the list changes nothing. */
  function effectPaint(list: readonly Effect[]): CK.Paint | null {
    if (effects.has(list)) return effects.get(list)!;
    const filter = effectFilter(ck, list);
    let made: CK.Paint | null = null;
    if (filter) {
      made = new ck.Paint();
      made.setImageFilter(filter);
      filter.delete();
    }
    effects.set(list, made);
    return made;
  }

  /**
   * Draws into a layer the effects are applied to as it is put down, with the opacity on the same layer. An
   * object with no effects takes the cheaper path through `withOpacity`.
   */
  function withEffects(c: CK.Canvas, list: readonly Effect[] | undefined, opacity: number, draw: () => void) {
    const p = list && anyEffect(list) ? effectPaint(list) : null;
    if (!p) return withOpacity(c, opacity, draw);
    p.setAlphaf(opacity);
    c.saveLayer(p);
    draw();
    c.restore();
  }

  const BLENDS: Record<BlendMode, CK.EmbindEnumEntity> = {
    normal: ck.BlendMode.SrcOver,
    multiply: ck.BlendMode.Multiply,
    screen: ck.BlendMode.Screen,
    overlay: ck.BlendMode.Overlay,
    darken: ck.BlendMode.Darken,
    lighten: ck.BlendMode.Lighten,
    add: ck.BlendMode.Plus,
    difference: ck.BlendMode.Difference,
  };
  const blendPaints = new Map<CK.EmbindEnumEntity, CK.Paint>();
  /** A paint for a layer that is put down with a blend mode when it is restored. */
  function blendPaint(mode: CK.EmbindEnumEntity): CK.Paint {
    let p = blendPaints.get(mode);
    if (!p) {
      p = new ck.Paint();
      p.setBlendMode(mode);
      blendPaints.set(mode, p);
    }
    return p;
  }
  /**
   * A paint that cuts what has been drawn down to the mask drawn through it: by where the mask has paint, by how
   * light it is, or by the opposite of either.
   */
  const maskPaints = new Map<MaskKind, CK.Paint>();
  function maskPaint(kind: MaskKind): CK.Paint {
    let p = maskPaints.get(kind);
    if (!p) {
      p = new ck.Paint();
      p.setBlendMode(kind.endsWith("-out") ? ck.BlendMode.DstOut : ck.BlendMode.DstIn);
      if (kind.startsWith("luminance")) {
        // Lightness becomes cover: a white part of the mask shows everything, a black part nothing.
        const filter = ck.ColorFilter.MakeMatrix(
          Float32Array.from([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.2126, 0.7152, 0.0722, 0, 0]),
        );
        p.setColorFilter(filter);
        filter.delete();
      }
      maskPaints.set(kind, p);
    }
    return p;
  }

  /** Draws into a layer that is put down with a blend mode, when the mode is not normal. */
  function withBlend(c: CK.Canvas, mode: BlendMode | undefined, draw: () => void) {
    if (!mode || mode === "normal") return draw();
    c.saveLayer(blendPaint(BLENDS[mode]));
    draw();
    c.restore();
  }

  /**
   * Draws a list bottom first. Something marked `clip` shows only where the nearest unclipped item below it has paint.
   * The base and what is clipped to it are mixed together first, then put down with the base's blend mode. Each
   * clipped item mixes into that with its own mode. Hiding the base hides what is clipped to it.
   */
  function drawStack<T>(
    c: CK.Canvas,
    items: readonly T[],
    look: (item: T) => { shown: boolean; blend?: BlendMode; clip?: boolean; mask?: MaskKind },
    draw: (item: T) => void,
  ) {
    for (let i = 0; i < items.length; i++) {
      const base = items[i]!;
      let end = i + 1;
      while (end < items.length && look(items[end]!).clip) end++;
      const clipped = items.slice(i + 1, end).filter((k) => look(k).shown);
      i = end - 1;
      const { shown, blend, mask } = look(base);
      if (!shown) continue;
      withBlend(c, blend, () => {
        // A mask with nothing clipped to it has nothing to mask, so it is drawn like anything else.
        if (!clipped.length) return draw(base);
        // Kept apart from what is below, so the base's own mode applies to the whole group at once.
        if (!blend || blend === "normal") c.saveLayer();
        if (!mask) draw(base);
        for (const k of clipped) {
          c.saveLayer(blendPaint(BLENDS[look(k).blend ?? "normal"]));
          draw(k);
          c.saveLayer(mask ? maskPaint(mask) : blendPaint(ck.BlendMode.DstIn));
          draw(base);
          c.restore();
          c.restore();
        }
        if (!blend || blend === "normal") c.restore();
      });
    }
  }

  const objectLook = (o: SceneObject) =>
    o.type === "unknown" ? { shown: false } : { shown: o.visible, blend: o.blend, clip: o.clip, mask: o.mask };
  /** References are taken out of an export entirely, so nothing below or clipped to one changes because of it. */
  const withoutReferences = (list: readonly SceneObject[]) =>
    exporting ? list.filter((o) => o.type !== "reference") : list;

  /** A reference picture, scaled to its box. A box with a cross stands in while it loads or if it is missing. */
  function drawReference(c: CK.Canvas, o: Reference) {
    const image = options.picture?.(o.file);
    const box = ck.XYWHRect(0, 0, o.width, o.height);
    if (!image) {
      const missing = paint("#8888884d", "fill");
      const edge = paint("#888888", "stroke", 0);
      c.drawRect(box, missing);
      c.drawRect(box, edge);
      c.drawLine(0, 0, o.width, o.height, edge);
      c.drawLine(o.width, 0, 0, o.height, edge);
      return;
    }
    scratch.setAlphaf(o.opacity);
    c.drawImageRectOptions(
      image,
      ck.XYWHRect(0, 0, image.width(), image.height()),
      box,
      ck.FilterMode.Linear,
      ck.MipmapMode.Linear,
      scratch,
    );
    scratch.setAlphaf(1);
  }
  /** Fonts at the size they are drawn, kept between frames. Freed with the renderer. */
  const fonts = new Map<string, CK.Font>();
  function fontAt(typeface: CK.Typeface, size: number): CK.Font {
    // A typeface is kept by the app for as long as the project is open, so its place in the list names it.
    const key = `${typefaceKey(typeface)}@${size}`;
    let found = fonts.get(key);
    if (!found) {
      // Drawn under the same settings it was measured under, so the letters land where layout put them.
      found = evenly(ck, new ck.Font(typeface, size));
      fonts.set(key, found);
    }
    return found;
  }
  const typefaceKeys = new WeakMap<CK.Typeface, string>();
  let typefaces = 0;
  function typefaceKey(typeface: CK.Typeface): string {
    let key = typefaceKeys.get(typeface);
    if (!key) {
      typefaces += 1;
      key = String(typefaces);
      typefaceKeys.set(typeface, key);
    }
    return key;
  }

  /** Words in a box, glyph by glyph at the places the layout worked out. */
  function drawText(c: CK.Canvas, o: TextBox, opacity: number) {
    const loaded = options.font?.(o.font);
    if (!loaded || o.text === "") return;
    const layout = layoutText(loaded.face, o.text, {
      size: o.size,
      lineHeight: o.lineHeight,
      letterSpacing: o.letterSpacing,
      align: o.align,
      width: o.width,
    });
    const { glyphs, points } = placedGlyphs(layout);
    if (!glyphs.length) return;
    const font = fontAt(loaded.typeface, o.size);
    const ids = new Uint16Array(glyphs);
    const places = new Float32Array(points);
    const list = paintsOf(o);
    withOpacity(c, opacity, () => {
      for (const p of list) c.drawGlyphs(ids, places, 0, 0, font, p);
    });
  }

  const layerLook = (l: Layer) => ({ shown: l.visible, blend: l.blend, clip: l.clip, mask: l.mask });

  function drawObjects(c: CK.Canvas, list: readonly SceneObject[], parent: Matrix, visible: Rect) {
    drawStack(c, withoutReferences(list), objectLook, (o) => drawObject(c, o, parent, visible));
  }

  /** One object, without its blend mode, which the list it is in applies. */
  function drawObject(c: CK.Canvas, o: SceneObject, parent: Matrix, visible: Rect) {
    if (o.type === "unknown" || !o.visible) return;
    if (!intersects(paintedBounds(o, parent), visible)) return;
    const matrix = multiply(parent, o.transform);
    c.save();
    c.concat(ck3x3(o.transform));
    // Effects are applied inside the object's own transform, as its outline width is, so they follow it.
    const painted = anyEffect(o.effects);
    const opacity = painted ? 1 : o.opacity;
    const body = () => {
      if (o.type === "group") withOpacity(c, opacity, () => drawObjects(c, o.children, matrix, visible));
      else if (o.type === "stroke") strokeOf(o).draw(c, opacity);
      else if (o.type === "reference") drawReference(c, o);
      else if (o.type === "text") drawText(c, o, opacity);
      else {
        const path = pathOf(o);
        const list = paintsOf(o);
        if (path && list.length === 1 && opacity < 1) {
          // One paint can carry the opacity itself, which is cheaper than a layer.
          const p = list[0]!.copy();
          p.setAlphaf(p.getColor()[3]! * opacity);
          c.drawPath(path, p);
          p.delete();
        } else if (path) withOpacity(c, opacity, () => list.forEach((p) => c.drawPath(path, p)));
      }
    };
    if (painted) withEffects(c, o.effects, o.opacity, body);
    else body();
    c.restore();
  }

  function drawLayers(c: CK.Canvas, layers: readonly Layer[], visible: Rect) {
    drawStack(c, layers, layerLook, (layer) =>
      withEffects(c, layer.effects, layer.opacity, () => drawObjects(c, layer.objects, [1, 0, 0, 1, 0, 0], visible)),
    );
  }

  /**
   * The reference pictures alone, bottom first. A reference is there to work against, so the part of one
   * hanging off the canvas is drawn on the pasteboard rather than cut off at the edge. The caller clips this
   * to outside the canvas; inside it the references are drawn again by `drawLayers`, in their own order among
   * the artwork. Blend modes and clipping are left to that pass, as there is nothing out here to mix with.
   */
  function drawReferences(c: CK.Canvas, layers: readonly Layer[], visible: Rect) {
    const walk = (list: readonly SceneObject[], parent: Matrix) => {
      for (const o of list) {
        if (o.type === "unknown" || !o.visible) continue;
        if (o.type === "reference") drawObject(c, o, parent, visible);
        else if (o.type === "group") {
          c.save();
          c.concat(ck3x3(o.transform));
          withOpacity(c, o.opacity, () => walk(o.children, multiply(parent, o.transform)));
          c.restore();
        }
      }
    };
    for (const layer of layers) {
      if (!layer.visible) continue;
      withOpacity(c, layer.opacity, () => walk(layer.objects, [1, 0, 0, 1, 0, 0]));
    }
  }

  function checker({ size, light, dark }: Look["checker"]): CK.Shader {
    const key = `${size} ${light} ${dark}`;
    let shader = checkers.get(key);
    if (!shader) {
      const [l, d] = [light, dark]
        .map((c) => ck.parseColorString(c))
        .map((c) => [...c.slice(0, 3)].map((v) => Math.round(v * 255)));
      const pixels = new Uint8Array([...l!, 255, ...d!, 255, ...d!, 255, ...l!, 255]);
      const info = {
        width: 2,
        height: 2,
        colorType: ck.ColorType.RGBA_8888,
        alphaType: ck.AlphaType.Unpremul,
        colorSpace: ck.ColorSpace.SRGB,
      };
      const tile = ck.MakeImage(info, pixels, 8)!;
      shader = tile.makeShaderOptions(
        ck.TileMode.Repeat,
        ck.TileMode.Repeat,
        ck.FilterMode.Nearest,
        ck.MipmapMode.None,
        [size, 0, 0, 0, size, 0, 0, 0, 1],
      );
      tile.delete();
      checkers.set(key, shader);
    }
    return shader;
  }

  /** Colours are pulled most of the way to the tint, keeping enough of their own to tell lines from fills. */
  function drawOnion(c: CK.Canvas, skin: OnionSkin, visible: Rect) {
    const [r, g, b] = ck.parseColorString(skin.tint);
    const keep = 0.35;
    // prettier-ignore
    const tint = ck.ColorFilter.MakeMatrix([
      keep, 0, 0, 0, (1 - keep) * r!,
      0, keep, 0, 0, (1 - keep) * g!,
      0, 0, keep, 0, (1 - keep) * b!,
      0, 0, 0, skin.opacity, 0,
    ]);
    const layer = new ck.Paint();
    layer.setColorFilter(tint);
    c.save();
    c.translate(skin.offset.x, skin.offset.y);
    c.clipRect(ck.XYWHRect(skin.clip.x, skin.clip.y, skin.clip.width, skin.clip.height), ck.ClipOp.Intersect, true);
    c.saveLayer(layer);
    const area = { ...visible, x: visible.x - skin.offset.x, y: visible.y - skin.offset.y };
    drawLayers(c, skin.canvas.layers, area);
    c.restore();
    c.restore();
    layer.delete();
    tint.delete();
  }

  /**
   * Frees what was built for objects that are gone. Objects that are only off screen keep theirs, so zooming back out
   * does not build them all again.
   */
  function freeUnused({ canvas, preview, onion = [] }: Frame) {
    const live = new Set<object>();
    const liveEffects = new Set<readonly Effect[]>();
    const visit = (o: SceneObject) => {
      if (o.type !== "unknown" && o.effects) liveEffects.add(o.effects);
      if (o.type === "group") return o.children.forEach(visit);
      live.add(shapeKey(o));
      if ("fill" in o && typeof o.fill === "object" && o.fill) live.add(o.fill);
    };
    for (const c of [canvas, ...onion.map((s) => s.canvas)])
      for (const l of c.layers) {
        if (l.effects) liveEffects.add(l.effects);
        l.objects.forEach(visit);
      }
    if (preview) visit(preview.object);
    const sweep = <K extends object, V>(kept: Map<K, V>, free: (v: V) => void) => {
      for (const [key, made] of kept)
        if (!live.has(key)) {
          free(made);
          kept.delete(key);
        }
    };
    for (const [list, p] of effects)
      if (!liveEffects.has(list)) {
        p?.delete();
        effects.delete(list);
      }
    sweep(paths, (p) => p.delete());
    sweep(strokes, (s) => s.free());
    sweep(gradients, (p) => p.delete());
  }

  /** The part of the kept picture that is out of date, in whole screen pixels. Null when all of it is. */
  function staleArea(frame: Frame): Rect | null {
    const p = picture;
    if (!p || p.preview || frame.preview || p.onion?.length || frame.onion?.length) return null;
    // An effect gathers what is around it, so a strip redrawn on its own would lose what lies outside the strip.
    if (effectMargin(frame.canvas) > 0) return null;
    if (!sameLook(p.look, frame.look) || p.view.some((v, i) => v !== frame.view[i])) return null;
    const area = changedArea(p.canvas, frame.canvas);
    if (!area) return null;
    if (isEmpty(area)) return EMPTY;
    // Edges are softened over a pixel, and rounded out so the area starts and ends between pixels.
    const { x, y, width, height } = transformRect(frame.view, area);
    const [left, top] = [Math.floor(x) - 2, Math.floor(y) - 2];
    return { x: left, y: top, width: Math.ceil(x + width) + 2 - left, height: Math.ceil(y + height) + 2 - top };
  }

  /** Draws the artwork and keeps it as a picture. With an area, the rest of the last picture is left as it was. */
  function drawContent(frame: Frame, stale: Rect | null) {
    // Let go of first, so drawing on the surface does not copy it.
    const last = picture;
    picture?.image.delete();
    picture = null;
    const target = contentSurface();
    const c = target.getCanvas();
    const { canvas, view, look } = frame;
    const back = invert(view);
    const info = target.imageInfo();
    const area = { x: 0, y: 0, width: canvas.width, height: canvas.height };
    // The part of the canvas on screen, in canvas pixels.
    const visible = back ? transformRect(back, stale ?? { x: 0, y: 0, width: info.width, height: info.height }) : area;
    if (last?.canvas !== canvas || last.preview !== frame.preview || last.onion !== frame.onion) freeUnused(frame);

    c.save();
    if (stale) c.clipRect(ck.XYWHRect(stale.x, stale.y, stale.width, stale.height), ck.ClipOp.Intersect, false);
    c.clear(ck.parseColorString(look.pasteboard));
    const rect = ck.XYWHRect(0, 0, canvas.width, canvas.height);
    // References hang over the edge onto the pasteboard, so there is something to line the artwork up against.
    c.save();
    c.concat(ck3x3(view));
    c.clipRect(rect, ck.ClipOp.Difference, true);
    drawReferences(c, canvas.layers, visible);
    c.restore();
    c.save();
    c.concat(ck3x3(view));
    c.clipRect(rect, ck.ClipOp.Intersect, true);
    if (canvas.background === null) {
      // The squares stay the same size on screen at every zoom.
      c.save();
      if (back) c.concat(ck3x3(back));
      scratch.setAlphaf(1);
      scratch.setShader(checker(look.checker));
      c.drawPaint(scratch);
      scratch.setShader(null);
      c.restore();
    } else c.drawColor(ck.parseColorString(canvas.background));
    // On a see-through canvas the artwork is mixed on its own, so blend modes never mix with the squares behind.
    if (canvas.background === null) c.saveLayer();
    for (const skin of frame.onion ?? []) drawOnion(c, skin, visible);
    drawLayers(c, canvas.layers, visible);
    if (canvas.background === null) c.restore();
    if (frame.preview) {
      const [a, b, cc, d, e, f] = frame.preview.matrix;
      const parent = multiply(frame.preview.matrix, invert(frame.preview.object.transform) ?? [a, b, cc, d, e, f]);
      c.save();
      c.concat(ck3x3(parent));
      drawObject(c, frame.preview.object, parent, visible);
      c.restore();
    }
    c.restore();
    c.save();
    c.concat(ck3x3(view));
    const edge = paint(look.edge, "stroke", 0);
    c.drawRect(rect, edge);
    c.restore();
    c.restore();
    picture = { image: target.makeImageSnapshot(), canvas, view, look, preview: frame.preview, onion: frame.onion };
  }

  function drawLive(c: CK.Canvas, frame: Frame) {
    const { object, matrix } = frame.live!;
    // One stroke, or a group of them: the stroke being drawn and the copies symmetry would make of it.
    const strokes =
      object.type === "group"
        ? object.children.flatMap((o) =>
            o.type === "stroke" ? [{ stroke: o, at: multiply(matrix, o.transform) }] : [],
          )
        : object.type === "stroke"
          ? [{ stroke: object, at: matrix }]
          : [];
    for (const { stroke, at } of strokes) {
      c.save();
      c.concat(ck3x3(multiply(frame.view, at)));
      const drawn = makeStroke(stroke);
      drawn.draw(c, stroke.opacity);
      drawn.free();
      c.restore();
    }
  }

  function drawMarks(c: CK.Canvas, marks: readonly Mark[]) {
    for (const mark of marks) {
      const path = toCk(mark.path);
      if (mark.fill) c.drawPath(path, paint(mark.fill, "fill"));
      if (mark.stroke) {
        const p = paint(mark.stroke, "stroke", mark.width ?? 1);
        if (mark.dash) {
          const dashed = p.copy();
          const effect = ck.PathEffect.MakeDash([...mark.dash]);
          dashed.setPathEffect(effect);
          c.drawPath(path, dashed);
          effect.delete();
          dashed.delete();
        } else c.drawPath(path, p);
      }
      path.delete();
    }
  }

  const sameLook = (a: Look, b: Look) => JSON.stringify(a) === JSON.stringify(b);

  return {
    draw(frame, quality = "full") {
      const start = performance.now();
      const p = picture;
      const same =
        p &&
        p.canvas === frame.canvas &&
        p.preview === frame.preview &&
        p.onion === frame.onion &&
        sameLook(p.look, frame.look);
      const sameView = same && p.view.every((v, i) => v === frame.view[i]);
      let spent = 0;
      const c = screen.getCanvas();
      if (same && (sameView || quality === "quick")) {
        // Stretch the last picture from where it was drawn to where it is now.
        const move = multiply(frame.view, invert(p.view) ?? [1, 0, 0, 1, 0, 0]);
        c.clear(ck.parseColorString(frame.look.pasteboard));
        c.save();
        c.concat(ck3x3(move));
        c.drawImageOptions(p.image, 0, 0, ck.FilterMode.Linear, ck.MipmapMode.None, null);
        c.restore();
      } else {
        const stale = staleArea(frame);
        if (stale && isEmpty(stale)) picture!.canvas = frame.canvas;
        else drawContent(frame, stale);
        c.drawImage(picture!.image, 0, 0, null);
        // A part says nothing about how slow all of it would be, which is what panning needs to know.
        if (!stale) spent = performance.now() - start;
      }
      if (frame.live) drawLive(c, frame);
      drawMarks(c, frame.marks);
      screen.flush();
      return spent;
    },
    resize(next) {
      screen = next;
      content?.delete();
      content = null;
      picture?.image.delete();
      picture = null;
    },
    colourAt(canvas, at) {
      if (at.x < 0 || at.y < 0 || at.x >= canvas.width || at.y >= canvas.height) return null;
      probe ??= ck.MakeSurface(1, 1);
      if (!probe) return null;
      const c = probe.getCanvas();
      c.clear(ck.TRANSPARENT);
      c.save();
      // The middle of the one pixel sits on the point.
      c.translate(0.5 - at.x, 0.5 - at.y);
      if (canvas.background !== null) c.drawColor(ck.parseColorString(canvas.background));
      const spot = { x: at.x - 1, y: at.y - 1, width: 2, height: 2 };
      drawLayers(c, canvas.layers, spot);
      c.restore();
      const px = c.readPixels(0, 0, {
        width: 1,
        height: 1,
        colorType: ck.ColorType.RGBA_8888,
        alphaType: ck.AlphaType.Unpremul,
        colorSpace: ck.ColorSpace.SRGB,
      }) as Uint8Array | null;
      if (!px || px[3] === 0) return null;
      return formatColour({ r: px[0]!, g: px[1]!, b: px[2]!, a: 1 });
    },
    exportPixels(canvas, { scale = 1, box, tile = TILE } = {}) {
      const area = box ?? { x: 0, y: 0, width: canvas.width, height: canvas.height };
      const width = Math.max(1, Math.round(area.width * scale));
      const height = Math.max(1, Math.round(area.height * scale));
      const side = Math.min(tile, Math.max(width, height));
      // Drawn with this much extra all round and cut off afterwards, so an effect at the edge has what feeds it.
      const margin = Math.ceil(effectMargin(canvas) * scale);
      const target = ck.MakeSurface(Math.min(side, width) + margin * 2, Math.min(side, height) + margin * 2);
      let pixels: Uint8Array | null;
      try {
        pixels = new Uint8Array(width * height * 4);
      } catch {
        pixels = null;
      }
      if (!target || !pixels) {
        target?.delete();
        return null;
      }
      const c = target.getCanvas();
      exporting = true;
      try {
        for (let ty = 0; ty < height; ty += side) {
          for (let tx = 0; tx < width; tx += side) {
            const tw = Math.min(side, width - tx);
            const th = Math.min(side, height - ty);
            c.save();
            c.clear(ck.TRANSPARENT);
            c.translate(margin - tx, margin - ty);
            c.scale(scale, scale);
            c.translate(-area.x, -area.y);
            if (canvas.background !== null) c.drawColor(ck.parseColorString(canvas.background));
            // Grown by the margin as well, so an object just outside still feeds the effect that reaches in.
            const over = 1 + margin / scale;
            const visible = {
              x: area.x + tx / scale - over,
              y: area.y + ty / scale - over,
              width: tw / scale + over * 2,
              height: th / scale + over * 2,
            };
            drawLayers(c, canvas.layers, visible);
            c.restore();
            const part = c.readPixels(margin, margin, {
              width: tw,
              height: th,
              colorType: ck.ColorType.RGBA_8888,
              alphaType: ck.AlphaType.Unpremul,
              colorSpace: ck.ColorSpace.SRGB,
            }) as Uint8Array | null;
            if (!part) return null;
            for (let y = 0; y < th; y++)
              pixels.set(part.subarray(y * tw * 4, (y + 1) * tw * 4), ((ty + y) * width + tx) * 4);
          }
        }
      } finally {
        exporting = false;
        target.delete();
      }
      return { width, height, pixels };
    },
    refresh() {
      picture?.image.delete();
      picture = null;
    },
    get held() {
      return paths.size + strokes.size + gradients.size;
    },
    dispose() {
      for (const path of paths.values()) path.delete();
      paths.clear();
      for (const drawn of strokes.values()) drawn.free();
      strokes.clear();
      for (const p of gradients.values()) p.delete();
      gradients.clear();
      stamps?.delete();
      for (const p of paints.values()) p.delete();
      for (const s of checkers.values()) s.delete();
      for (const p of blendPaints.values()) p.delete();
      for (const p of maskPaints.values()) p.delete();
      for (const p of effects.values()) p?.delete();
      effects.clear();
      for (const f of fonts.values()) f.delete();
      scratch.delete();
      probe?.delete();
      picture?.image.delete();
      content?.delete();
    },
  };
}
