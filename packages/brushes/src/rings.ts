// Turning the merged outline of a stroke, as closed rings of points, into curved outlines with holes.
import type { PathNode } from "@kinda-sketchy/document";
import { fitStroke, insidePolygon, type Point } from "@kinda-sketchy/geometry";

const area = (ring: readonly Point[]) =>
  ring.reduce((sum, p, i) => {
    const q = ring[(i + 1) % ring.length]!;
    return sum + p.x * q.y - q.x * p.y;
  }, 0) / 2;

/** A closed ring of points as a few curves. */
function curved(ring: readonly Point[], tolerance: number): PathNode[] {
  const closed = [...ring, ring[0]!];
  const fitted = fitStroke(
    closed.map((p, i) => ({ ...p, p: 1, t: i })),
    { tolerance },
  );
  if (fitted.length < 3) return ring.map((p) => ({ x: p.x, y: p.y, inX: 0, inY: 0, outX: 0, outY: 0 }));
  // The last point is the first one again: its handle in belongs to the first point.
  const last = fitted.pop()!;
  const nodes: PathNode[] = fitted.map((n) => ({ x: n.x, y: n.y, inX: n.inX, inY: n.inY, outX: n.outX, outY: n.outY }));
  nodes[0] = { ...nodes[0]!, inX: last.inX, inY: last.inY };
  return nodes;
}

const reversed = (nodes: readonly PathNode[]): PathNode[] =>
  [...nodes].reverse().map((n) => ({ ...n, inX: n.outX, inY: n.outY, outX: n.inX, outY: n.inY }));

/**
 * Sorts rings into outlines and the holes inside them. A ring inside an odd number of others is a hole.
 * Outlines turn one way and holes the other, so they fill correctly by the non-zero rule.
 */
export function ringsToOutlines(rings: readonly (readonly Point[])[], tolerance = 0.3) {
  const usable = rings.filter((r) => r.length >= 3 && Math.abs(area(r)) > 0.01);
  const depth = usable.map((r, i) => usable.filter((o, j) => j !== i && insidePolygon(o, r[0]!)).length);
  const outlines: { nodes: PathNode[]; holes: PathNode[][] }[] = [];
  const owner = new Map<number, number>();
  usable.forEach((r, i) => {
    if (depth[i]! % 2) return;
    owner.set(i, outlines.length);
    const nodes = curved(r, tolerance);
    outlines.push({ nodes: area(r) > 0 ? nodes : reversed(nodes), holes: [] });
  });
  usable.forEach((r, i) => {
    if (!(depth[i]! % 2)) return;
    // The hole belongs to the closest outline around it: the one nested one level out.
    const around = usable.findIndex((o, j) => depth[j] === depth[i]! - 1 && insidePolygon(o, r[0]!));
    const target = owner.get(around);
    if (target === undefined) return;
    const nodes = curved(r, tolerance);
    outlines[target]!.holes.push(area(r) < 0 ? nodes : reversed(nodes));
  });
  return outlines;
}
