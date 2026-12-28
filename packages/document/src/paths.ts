// Outlines made of points: turning shapes into them, and changing their points.
import { splitCubic, type Path, type Point } from "@kinda-sketchy/geometry";
import { newId } from "./ids";
import { outlineOf } from "./outline";
import type { KnownObject, PathNode, PathShape, SceneObject } from "./types";

const node = (p: Point): PathNode => ({ x: p.x, y: p.y, inX: 0, inY: 0, outX: 0, outY: 0 });
const same = (a: Point, b: Point) => Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9;

/** The points of the first part of an outline. Later parts are dropped: shapes only ever have one. */
export function nodesOf(path: Path): { nodes: PathNode[]; closed: boolean } {
  const nodes: PathNode[] = [];
  let closed = false;
  for (const s of path) {
    if (s.kind === "move") {
      if (nodes.length) break;
      nodes.push(node(s.to));
    } else if (s.kind === "close") {
      closed = true;
      break;
    } else if (nodes.length) {
      const last = nodes.at(-1)!;
      if (s.kind === "line") nodes.push(node(s.to));
      else {
        nodes[nodes.length - 1] = { ...last, outX: s.c1.x - last.x, outY: s.c1.y - last.y };
        nodes.push({ ...node(s.to), inX: s.c2.x - s.to.x, inY: s.c2.y - s.to.y });
      }
    }
  }
  // A closed outline often ends where it began. That end is the first point again.
  if (closed && nodes.length > 1 && same(nodes[0]!, nodes.at(-1)!)) {
    const end = nodes.pop()!;
    nodes[0] = { ...nodes[0]!, inX: end.inX, inY: end.inY };
  }
  return { nodes, closed };
}

const curved = (a: PathNode, b: PathNode) => a.outX || a.outY || b.inX || b.inY;

/** The outline of a list of points. */
export function pathOfNodes(nodes: readonly PathNode[], closed: boolean): Path {
  const [first] = nodes;
  if (!first) return [];
  const path: Path[number][] = [{ kind: "move", to: first }];
  const join = (a: PathNode, b: PathNode) =>
    path.push(
      curved(a, b)
        ? { kind: "cubic", c1: { x: a.x + a.outX, y: a.y + a.outY }, c2: { x: b.x + b.inX, y: b.y + b.inY }, to: b }
        : { kind: "line", to: b },
    );
  for (let i = 1; i < nodes.length; i++) join(nodes[i - 1]!, nodes[i]!);
  if (closed && nodes.length > 1) {
    join(nodes.at(-1)!, first);
    path.push({ kind: "close" });
  }
  return path;
}

/** Objects whose points can be edited. */
export type Editable = Exclude<KnownObject, { type: "group" | "stroke" | "reference" }>;
export const isEditable = (o: SceneObject): o is Editable =>
  o.type !== "group" && o.type !== "stroke" && o.type !== "reference" && o.type !== "unknown";

/** The same object as an outline of points, looking exactly as it did. */
export function toPathShape(o: Editable): PathShape {
  if (o.type === "path") return o;
  const { nodes, closed } = nodesOf(outlineOf(o) ?? []);
  const { id, name, transform, opacity, visible, locked, extra } = o;
  const base = { id, ...(name === undefined ? {} : { name }), transform, opacity, visible, locked };
  const paint =
    o.type === "line"
      ? { fill: null, stroke: o.stroke, strokeWidth: o.strokeWidth }
      : { fill: o.fill, stroke: o.stroke, strokeWidth: o.strokeWidth };
  return { type: "path", ...base, ...paint, nodes, closed, holes: [], ...(extra ? { extra } : {}) };
}

/**
 * A copy with new IDs throughout, so it can sit beside the original. The copy is the same type as the original,
 * and stands on its own: it is not one of the symmetry copies the original belonged to.
 */
export function withNewIds<T extends SceneObject>(o: T): T {
  const copy: Record<string, unknown> = { ...o, id: newId() };
  delete copy.mirror;
  if (o.type === "group") copy.children = o.children.map(withNewIds);
  return copy as unknown as T;
}

/** Whether a point's two handles point in opposite directions, so the curve passes through smoothly. */
export function isSmooth(n: PathNode): boolean {
  const [a, b] = [Math.hypot(n.inX, n.inY), Math.hypot(n.outX, n.outY)];
  if (!a || !b) return false;
  return Math.abs((n.inX * n.outX + n.inY * n.outY) / (a * b) + 1) < 1e-3;
}

/**
 * Moves one handle of a point. A smooth point keeps its other handle in line, at its own length,
 * unless `free` is set.
 */
export function moveHandle(n: PathNode, side: "in" | "out", to: Point, free: boolean): PathNode {
  const [dx, dy] = [to.x - n.x, to.y - n.y];
  const keep = !free && isSmooth(n);
  const other = side === "in" ? Math.hypot(n.outX, n.outY) : Math.hypot(n.inX, n.inY);
  const length = Math.hypot(dx, dy);
  const mirror = keep && length ? { x: (-dx / length) * other, y: (-dy / length) * other } : null;
  if (side === "in") return { ...n, inX: dx, inY: dy, ...(mirror && { outX: mirror.x, outY: mirror.y }) };
  return { ...n, outX: dx, outY: dy, ...(mirror && { inX: mirror.x, inY: mirror.y }) };
}

/** Pulls a point's handles in, so the line meets it in a sharp corner. */
export function asCorner(nodes: readonly PathNode[], indexes: readonly number[]): PathNode[] {
  const picked = new Set(indexes);
  return nodes.map((n, i) => (picked.has(i) ? { ...n, inX: 0, inY: 0, outX: 0, outY: 0 } : n));
}

/** Lays a point's handles along the line between its neighbours, so the line curves through it. */
export function asCurve(nodes: readonly PathNode[], indexes: readonly number[], closed: boolean): PathNode[] {
  const picked = new Set(indexes);
  const at = (i: number) =>
    nodes[closed ? (i + nodes.length) % nodes.length : Math.max(0, Math.min(nodes.length - 1, i))]!;
  return nodes.map((n, index) => {
    if (!picked.has(index)) return n;
    const [before, after] = [at(index - 1), at(index + 1)];
    const [dx, dy] = [after.x - before.x, after.y - before.y];
    const length = Math.hypot(dx, dy) || 1;
    const reach = (p: Point) => Math.hypot(p.x - n.x, p.y - n.y) / 3;
    const [ux, uy] = [dx / length, dy / length];
    return {
      ...n,
      inX: -ux * reach(before),
      inY: -uy * reach(before),
      outX: ux * reach(after),
      outY: uy * reach(after),
    };
  });
}

/** A sharp corner becomes smooth, with handles along the line between its neighbours; a smooth point becomes sharp. */
export function toggleSmooth(nodes: readonly PathNode[], index: number, closed: boolean): PathNode[] {
  const n = nodes[index]!;
  const sharp = !(n.inX || n.inY || n.outX || n.outY);
  return sharp ? asCurve(nodes, [index], closed) : asCorner(nodes, [index]);
}

/** Adds a point on the segment that starts at `index`, a fraction `t` along it, without changing the curve. */
export function splitAt(nodes: readonly PathNode[], index: number, t: number): PathNode[] {
  const a = nodes[index]!;
  const b = nodes[(index + 1) % nodes.length]!;
  const list = [...nodes];
  if (!curved(a, b)) {
    const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    list.splice(index + 1, 0, node(p));
    return list;
  }
  const c1 = { x: a.x + a.outX, y: a.y + a.outY };
  const c2 = { x: b.x + b.inX, y: b.y + b.inY };
  const { first, at, second } = splitCubic(a, c1, c2, b, t);
  list[index] = { ...a, outX: first.c1.x - a.x, outY: first.c1.y - a.y };
  const bIndex = (index + 1) % nodes.length;
  list[bIndex] = { ...b, inX: second.c2.x - b.x, inY: second.c2.y - b.y };
  list.splice(index + 1, 0, {
    x: at.x,
    y: at.y,
    inX: first.c2.x - at.x,
    inY: first.c2.y - at.y,
    outX: second.c1.x - at.x,
    outY: second.c1.y - at.y,
  });
  return list;
}
