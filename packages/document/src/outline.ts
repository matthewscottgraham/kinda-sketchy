// Where each object is and what shape it has, in the canvas's own pixels.
import {
  ellipsePath,
  EMPTY,
  grow,
  IDENTITY,
  linePath,
  multiply,
  pathBounds,
  polygonPath,
  rectPath,
  transformRect,
  union,
  type Matrix,
  type Path,
  type Rect,
} from "@kinda-sketchy/geometry";
import { pathOfNodes } from "./paths";
import type { Canvas, Id, KnownObject, Layer, SceneObject, Stroke } from "./types";

/** The line through the middle of a stroke. Its width comes with brushes. */
function strokePath(s: Stroke): Path {
  const [first, ...rest] = s.nodes;
  if (!first) return [];
  let last = first;
  return [
    { kind: "move", to: first },
    ...rest.map((n) => {
      const segment = {
        kind: "cubic" as const,
        c1: { x: last.x + last.outX, y: last.y + last.outY },
        c2: { x: n.x + n.inX, y: n.y + n.inY },
        to: n,
      };
      last = n;
      return segment;
    }),
  ];
}

/** The object's outline before its transform. Groups and unknown objects have none. */
export function outlineOf(o: SceneObject): Path | null {
  switch (o.type) {
    case "rect":
      return rectPath(o.width, o.height, o.radius);
    case "ellipse":
      return ellipsePath(o.width, o.height);
    case "polygon":
      return polygonPath(o.width, o.height, o.sides);
    case "line":
      return linePath({ x: o.x1, y: o.y1 }, { x: o.x2, y: o.y2 });
    case "path":
      return [...pathOfNodes(o.nodes, o.closed), ...o.holes.flatMap((h) => pathOfNodes(h, true))];
    case "stroke":
      return strokePath(o);
    case "reference":
      return rectPath(o.width, o.height, 0);
    default:
      return null;
  }
}

/** The width of the line drawn along the outline, before the transform. */
export function lineWidthOf(o: SceneObject): number {
  switch (o.type) {
    case "stroke":
      return o.brush.size * Math.max(1, ...o.nodes.map((n) => n.width));
    case "line":
      return o.strokeWidth;
    case "rect":
    case "ellipse":
    case "polygon":
    case "path":
      return o.stroke === null ? 0 : o.strokeWidth;
    default:
      return 0;
  }
}

// Objects never change once made, so their bounds can be kept for as long as they exist.
const ownBounds = new WeakMap<SceneObject, Rect>();

/** Bounds before the object's transform, including its line and its children. */
export function localBounds(o: SceneObject): Rect {
  let known = ownBounds.get(o);
  if (known) return known;
  if (o.type === "group") known = o.children.reduce((r, child) => union(r, boundsOf(child)), EMPTY);
  else {
    const path = outlineOf(o);
    known = path ? grow(pathBounds(path), lineWidthOf(o) / 2) : EMPTY;
  }
  ownBounds.set(o, known);
  return known;
}

/** Bounds on the canvas, given the transforms of the groups it is in. */
export const boundsOf = (o: SceneObject, parent: Matrix = IDENTITY): Rect =>
  o.type === "unknown" ? EMPTY : transformRect(multiply(parent, o.transform), localBounds(o));

/** Where an object sits in a canvas. */
export interface Found {
  object: KnownObject;
  layer: Layer;
  /** Groups it is inside, outermost first. */
  groups: readonly KnownObject[];
  /** From the object's own space to the canvas. */
  matrix: Matrix;
}

export function findObject(canvas: Canvas, id: Id): Found | null {
  const search = (list: readonly SceneObject[], layer: Layer, groups: KnownObject[], parent: Matrix): Found | null => {
    for (const o of list) {
      if (o.type === "unknown") continue;
      const matrix = multiply(parent, o.transform);
      if (o.id === id) return { object: o, layer, groups, matrix };
      if (o.type === "group") {
        const found = search(o.children, layer, [...groups, o], matrix);
        if (found) return found;
      }
    }
    return null;
  };
  for (const layer of canvas.layers) {
    const found = search(layer.objects, layer, [], IDENTITY);
    if (found) return found;
  }
  return null;
}
