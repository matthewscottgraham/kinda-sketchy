// The fill tool. A click inside line art fills the area the lines close off, joining small gaps between line ends,
// and adds the area as a shape under the lines. A click inside a shape with nothing drawn over it fills the shape,
// and a click on an area filled before changes its colour. See docs/decisions/0003-bucket-fill.md.
import { centreline, ringsToOutlines } from "@kinda-sketchy/brushes";
import {
  changeObject,
  lineWidthOf,
  newId,
  outlineOf,
  type Canvas,
  type Edit,
  type Id,
  type KnownObject,
  type PathShape,
  type SceneObject,
} from "@kinda-sketchy/document";
import type { FillResult, InkLine, Join } from "@kinda-sketchy/fill";
import {
  apply,
  flatten,
  insidePath,
  invert,
  multiply,
  scaleOf,
  transformPath,
  translation,
  IDENTITY,
  type Matrix,
  type Point,
  type Rect,
} from "@kinda-sketchy/geometry";
import { far, type Tool, type ToolContext } from "./tools";
import { toCanvas } from "./view";

/** Something drawn, in the order it is drawn, with where it is on the canvas. */
interface Drawn {
  object: KnownObject;
  matrix: Matrix;
  layer: Id;
  /** Higher is drawn later, on top. */
  order: number;
}

function drawnObjects(canvas: Canvas): Drawn[] {
  const out: Drawn[] = [];
  const walk = (list: readonly SceneObject[], parent: Matrix, layer: Id) => {
    for (const o of list) {
      // References are pictures to draw over, never part of the line art.
      if (o.type === "unknown" || o.type === "reference" || !o.visible) continue;
      const matrix = multiply(parent, o.transform);
      if (o.type === "group") walk(o.children, matrix, layer);
      else out.push({ object: o, matrix, layer, order: out.length });
    }
  };
  // Locked layers count: line art is often locked while it is coloured.
  for (const layer of canvas.layers) if (layer.visible) walk(layer.objects, IDENTITY, layer.id);
  return out;
}

const closedShape = (o: KnownObject) =>
  o.type === "rect" || o.type === "ellipse" || o.type === "polygon" || (o.type === "path" && o.closed);

/** The lines an object adds to line art: strokes, lines and outlines. Shapes with only a fill add none. */
function inkOf({ object: o, matrix }: Drawn): InkLine[] {
  const scale = scaleOf(matrix);
  if (o.type === "stroke") {
    const points = centreline(o, 2).map((q) => ({ ...apply(matrix, q), w: q.width * scale }));
    return points.length ? [{ points }] : [];
  }
  if (o.type === "group" || ("stroke" in o && o.stroke === null)) return [];
  const path = outlineOf(o);
  if (!path) return [];
  const w = lineWidthOf(o) * scale;
  return flatten(transformPath(matrix, path), 0.5).map((part) => ({
    points: (part.closed ? [...part.points, part.points[0]!] : part.points).map((p) => ({ ...p, w })),
  }));
}

const boundsOfRings = (rings: readonly (readonly Point[])[]): Rect => {
  const xs = rings.flat().map((p) => p.x);
  const ys = rings.flat().map((p) => p.y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
};

/** How much two boxes overlap, from 0 to 1. */
function overlap(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  const shared = w * h;
  return shared / (a.width * a.height + b.width * b.height - shared);
}

/** An area filled before matches a new one this closely, so the click changes its colour instead of adding one. */
const SAME_AREA = 0.85;

function shapeBounds(d: Drawn): Rect {
  const path = outlineOf(d.object);
  return path
    ? boundsOfRings(flatten(transformPath(d.matrix, path), 1).map((p) => p.points))
    : { x: 0, y: 0, width: 0, height: 0 };
}

export function fillTool(): Tool {
  let start: Point | null = null;
  /** Joins shown after a fill found the area open, so the open spot is easy to find. */
  let joins: readonly Join[] = [];

  const recolour = (ctx: ToolContext, id: Id, colour: string) =>
    ctx.edit(changeObject("Fill", id, (o) => void ((o as { fill: string }).fill = colour)));

  async function fillAt(ctx: ToolContext, at: Point) {
    const canvas = ctx.canvas();
    const colour = ctx.style().fill ?? ctx.brush().color;
    const drawn = drawnObjects(canvas);
    const shape = [...drawn].reverse().find((d) => {
      if (!closedShape(d.object)) return false;
      const back = invert(d.matrix);
      const path = outlineOf(d.object);
      return !!back && !!path && insidePath(path, apply(back, at));
    });
    // Only lines over the shape can close off a part of it.
    const lines = drawn.filter((d) => !shape || d.order > shape.order).flatMap(inkOf);
    const result: FillResult = await ctx.runFill(lines, at, ctx.fillGap());
    ctx.untell();
    joins = "error" in result && result.error === "open" ? result.joins : [];
    if ("error" in result) {
      if (result.error === "line") return ctx.tell("That is on a line. Click inside an area to fill it.");
      if (shape) return recolour(ctx, shape.object.id, colour);
      return ctx.tell(
        "This area is open, so there is nothing to fill. Close the gap shown, or make the gap size larger.",
      );
    }
    const area = boundsOfRings(result.rings);
    const fillOnly = shape && "stroke" in shape.object && shape.object.stroke === null;
    if (shape && fillOnly && overlap(area, shapeBounds(shape)) > SAME_AREA)
      return recolour(ctx, shape.object.id, colour);

    const target = ctx.targetLayer();
    if ("problem" in target) return ctx.tell(target.problem);
    const offset = { x: area.x, y: area.y };
    const fills: PathShape[] = ringsToOutlines(
      result.rings.map((r) => r.map((p) => ({ x: p.x - offset.x, y: p.y - offset.y }))),
      0.5,
    ).map(({ nodes, holes }) => ({
      type: "path",
      id: newId(),
      transform: translation(offset.x, offset.y),
      opacity: 1,
      visible: true,
      locked: false,
      fill: colour,
      stroke: null,
      strokeWidth: 1,
      closed: true,
      nodes,
      holes,
    }));
    if (!fills.length) return;
    // Under the lowest line in the layer, so the fill sits under the ink and over anything behind it.
    const edit: Edit<Canvas> = {
      label: "Fill",
      change: (c) => {
        const layer = c.layers.find((l) => l.id === target.id);
        if (!layer) return;
        const lowest = layer.objects.findIndex((o) => o.type === "stroke" || o.type === "line");
        layer.objects.splice(lowest < 0 ? layer.objects.length : lowest, 0, ...(fills as typeof layer.objects));
      },
    };
    ctx.edit(edit);
  }

  return {
    id: "fill",
    down(_, p) {
      start = p.screen;
      joins = [];
    },
    move() {},
    up(ctx, p) {
      if (!start || far(start, p.screen)) return void (start = null);
      start = null;
      void fillAt(ctx, toCanvas(ctx.view(), p.screen));
    },
    cancel() {
      start = null;
    },
    overlay: () => ({ joins }),
  };
}
