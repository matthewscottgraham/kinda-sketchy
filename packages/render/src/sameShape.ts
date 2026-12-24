// Moving or renaming an object makes a new object with the same points. What is slow to build depends only on the
// points and a few settings, so every version of an object that looks the same shares one, found through its points.
import type { PathShape, SceneObject, Stroke } from "@kinda-sketchy/document";

type Pointed = Stroke | PathShape;

const samePoints = (a: Pointed, b: Pointed) =>
  a.type === "stroke" && b.type === "stroke"
    ? a.brush === b.brush &&
      a.color === b.color &&
      a.seed === b.seed &&
      a.start === b.start &&
      a.blunt[0] === b.blunt[0] &&
      a.blunt[1] === b.blunt[1]
    : a.type === "path" && b.type === "path" && a.closed === b.closed && a.holes === b.holes;

/** Looks tried one after another, such as while picking a colour, are not worth keeping past this many. */
const MOST = 8;
const known = new WeakMap<object, Pointed[]>();

/** One object that stands for all with the same shape. For simple shapes, the object itself. */
export function shapeKey(o: SceneObject): SceneObject {
  if (o.type !== "stroke" && o.type !== "path") return o;
  const list = known.get(o.nodes);
  if (!list) {
    known.set(o.nodes, [o]);
    return o;
  }
  const same = list.find((k) => k === o || samePoints(k, o));
  if (same) return same;
  list.push(o);
  if (list.length > MOST) list.shift();
  return o;
}
