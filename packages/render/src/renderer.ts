// Draws a canvas with CanvasKit. Everything CanvasKit makes is owned here and freed here.
import {
  boundsOf,
  outlineOf,
  type Canvas,
  type KnownObject,
  type Layer,
  type SceneObject,
  type Stroke,
} from "@kinda-sketchy/document";
import {
  invert,
  multiply,
  transformRect,
  intersects,
  type Matrix,
  type Path,
  type Rect,
} from "@kinda-sketchy/geometry";
import { pencilStamps, STAMP_PIXELS, stampTexture, strokeOutline } from "@kinda-sketchy/brushes";
import type * as CK from "canvaskit-wasm";
import { toCkPath } from "./merge";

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
  marks: readonly Mark[];
}

/** `quick` may stretch the last picture instead of drawing it again, for smooth panning and zooming. */
export type Quality = "full" | "quick";

export interface Renderer {
  /** Returns how long drawing the artwork took, in milliseconds, or 0 if the last picture was reused. */
  draw(frame: Frame, quality?: Quality): number;
  /** The screen surface changed size. */
  resize(surface: CK.Surface): void;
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

export function createRenderer(ck: CK.CanvasKit, surface: CK.Surface): Renderer {
  let screen = surface;
  let content: CK.Surface | null = null;
  let picture: { image: CK.Image; canvas: Canvas; view: Matrix; look: Look; preview: Frame["preview"] } | null = null;
  const paths = new Map<SceneObject, CK.Path>();
  const strokes = new Map<SceneObject, Drawing>();
  const used = new Set<SceneObject>();
  const paints = new Map<string, CK.Paint>();
  const checkers = new Map<string, CK.Shader>();
  const scratch = new ck.Paint();
  scratch.setAntiAlias(true);

  let stamps: CK.Image | null = null;

  const contentSurface = () => (content ??= screen.makeSurface(screen.imageInfo()));

  const toCk = (path: Path) => toCkPath(ck, path);

  function pathOf(o: SceneObject): CK.Path | null {
    used.add(o);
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
    return {
      draw(c, opacity) {
        p.setColor(color);
        p.setAlphaf(alpha * opacity);
        c.drawPath(path, p);
      },
      free() {
        path.delete();
        p.delete();
      },
    };
  }

  function strokeOf(o: Stroke): Drawing {
    used.add(o);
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

  /** The paints an object is drawn with, in order. */
  function paintsOf(o: Exclude<KnownObject, Stroke>): CK.Paint[] {
    switch (o.type) {
      case "line":
        return [paint(o.stroke, "stroke", o.strokeWidth, true)];
      case "group":
        return [];
      default:
        return [
          ...(o.fill === null ? [] : [paint(o.fill, "fill")]),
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

  function drawObject(c: CK.Canvas, o: SceneObject, parent: Matrix, visible: Rect) {
    if (o.type === "unknown" || !o.visible) return;
    if (!intersects(boundsOf(o, parent), visible)) return;
    const matrix = multiply(parent, o.transform);
    c.save();
    c.concat(ck3x3(o.transform));
    if (o.type === "group")
      withOpacity(c, o.opacity, () => o.children.forEach((child) => drawObject(c, child, matrix, visible)));
    else if (o.type === "stroke") strokeOf(o).draw(c, o.opacity);
    else {
      const path = pathOf(o);
      const list = paintsOf(o);
      if (path && list.length === 1 && o.opacity < 1) {
        // One paint can carry the opacity itself, which is cheaper than a layer.
        const p = list[0]!.copy();
        p.setAlphaf(p.getColor()[3]! * o.opacity);
        c.drawPath(path, p);
        p.delete();
      } else if (path) withOpacity(c, o.opacity, () => list.forEach((p) => c.drawPath(path, p)));
    }
    c.restore();
  }

  function drawLayer(c: CK.Canvas, layer: Layer, visible: Rect) {
    if (!layer.visible) return;
    withOpacity(c, layer.opacity, () => layer.objects.forEach((o) => drawObject(c, o, [1, 0, 0, 1, 0, 0], visible)));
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

  function drawContent(frame: Frame) {
    const target = contentSurface();
    const c = target.getCanvas();
    const { canvas, view, look } = frame;
    const back = invert(view);
    const info = target.imageInfo();
    const area = { x: 0, y: 0, width: canvas.width, height: canvas.height };
    // The part of the canvas on screen, in canvas pixels.
    const visible = back ? transformRect(back, { x: 0, y: 0, width: info.width, height: info.height }) : area;

    c.clear(ck.parseColorString(look.pasteboard));
    c.save();
    c.concat(ck3x3(view));
    const rect = ck.XYWHRect(0, 0, canvas.width, canvas.height);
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
    canvas.layers.forEach((layer) => drawLayer(c, layer, visible));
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

    // Outlines of objects that are gone are freed, so memory follows the drawing.
    for (const [o, path] of paths)
      if (!used.has(o)) {
        path.delete();
        paths.delete(o);
      }
    for (const [o, drawn] of strokes)
      if (!used.has(o)) {
        drawn.free();
        strokes.delete(o);
      }
    used.clear();
    picture?.image.delete();
    picture = { image: target.makeImageSnapshot(), canvas, view, look, preview: frame.preview };
  }

  function drawLive(c: CK.Canvas, frame: Frame) {
    const { object, matrix } = frame.live!;
    if (object.type !== "stroke") return;
    c.save();
    c.concat(ck3x3(multiply(frame.view, matrix)));
    const drawn = makeStroke(object);
    drawn.draw(c, object.opacity);
    drawn.free();
    c.restore();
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
      const same = p && p.canvas === frame.canvas && p.preview === frame.preview && sameLook(p.look, frame.look);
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
        drawContent(frame);
        c.drawImage(picture!.image, 0, 0, null);
        spent = performance.now() - start;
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
    get held() {
      return paths.size + strokes.size;
    },
    dispose() {
      for (const path of paths.values()) path.delete();
      paths.clear();
      for (const drawn of strokes.values()) drawn.free();
      strokes.clear();
      stamps?.delete();
      for (const p of paints.values()) p.delete();
      for (const s of checkers.values()) s.delete();
      scratch.delete();
      picture?.image.delete();
      content?.delete();
    },
  };
}
