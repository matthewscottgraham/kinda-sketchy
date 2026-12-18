// The point tool: picking and dragging the points and handles of one object's outline.
// A shape becomes an outline of points the first time one of its points is changed.
import {
  deleteObjects,
  findObject,
  isEditable,
  moveHandle,
  newId,
  replaceObject,
  splitAt,
  toggleSmooth,
  toPathShape,
  type Canvas,
  type Edit,
  type Id,
  type PathNode,
  type PathShape,
} from "@kinda-sketchy/document";
import {
  apply,
  between,
  contains,
  cubicAt,
  invert,
  multiply,
  type Matrix,
  type Point,
  type Rect,
} from "@kinda-sketchy/geometry";
import { hitLeaf } from "./hit";
import { SNAP_REACH, snapPoint, snapTargets, type SnapLine, type SnapTargets } from "./snap";
import { far, intoObject, REACH, snapsNow, type Tool, type ToolContext } from "./tools";
import { toCanvas, viewMatrix } from "./view";

/** How close, in screen pixels, the pointer must be to a point or handle to pick it. */
const POINT_REACH = 6;

/** The object whose points are shown: the only one selected, if it has points. */
export function pointTarget(canvas: Canvas, selection: readonly Id[]): { path: PathShape; matrix: Matrix } | null {
  if (selection.length !== 1) return null;
  const found = findObject(canvas, selection[0]!);
  if (!found || !isEditable(found.object) || !invert(found.matrix)) return null;
  return { path: toPathShape(found.object), matrix: found.matrix };
}

const handleOf = (n: PathNode, side: "in" | "out"): Point =>
  side === "in" ? { x: n.x + n.inX, y: n.y + n.inY } : { x: n.x + n.outX, y: n.y + n.outY };
const hasHandle = (n: PathNode, side: "in" | "out") => (side === "in" ? n.inX || n.inY : n.outX || n.outY);

const edited = (path: PathShape, nodes: readonly PathNode[]): Edit<Canvas> =>
  replaceObject("Edit Points", { ...path, nodes });

/** The segment nearest a screen point, and how far along it, for adding a point there. */
function nearestSegment(path: PathShape, screen: Matrix, p: Point): { index: number; t: number; d: number } | null {
  const { nodes, closed } = path;
  const count = closed ? nodes.length : nodes.length - 1;
  let best: { index: number; t: number; d: number } | null = null;
  for (let i = 0; i < count; i++) {
    const a = nodes[i]!;
    const b = nodes[(i + 1) % nodes.length]!;
    for (let k = 0; k <= 32; k++) {
      const t = k / 32;
      const q = apply(screen, cubicAt(a, handleOf(a, "out"), handleOf(b, "in"), b, t));
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (!best || d < best.d) best = { index: i, t, d };
    }
  }
  return best;
}

export function pointTool(): Tool {
  type Drag =
    | {
        kind: "points";
        path: PathShape;
        matrix: Matrix;
        picked: readonly number[];
        grabbed: number;
        origin: Point;
        start: Point;
        moved: boolean;
        gesture: string;
        targets: SnapTargets;
        snaps: SnapLine[];
      }
    | {
        kind: "handle";
        path: PathShape;
        matrix: Matrix;
        index: number;
        side: "in" | "out";
        gesture: string;
        targets: SnapTargets;
        snaps: SnapLine[];
      }
    | { kind: "box"; start: Point; now: Point; before: readonly number[] };
  let drag: Drag | null = null;

  /** What is under the pointer on the object being edited. */
  function under(ctx: ToolContext, p: Point) {
    const target = pointTarget(ctx.canvas(), ctx.selection());
    if (!target) return null;
    const screen = multiply(viewMatrix(ctx.view()), target.matrix);
    const near = (q: Point) => {
      const s = apply(screen, q);
      return Math.hypot(s.x - p.x, s.y - p.y) <= POINT_REACH;
    };
    for (const index of ctx.points()) {
      const n = target.path.nodes[index];
      if (!n) continue;
      for (const side of ["in", "out"] as const)
        if (hasHandle(n, side) && near(handleOf(n, side))) return { target, screen, handle: { index, side } };
    }
    const node = target.path.nodes.findIndex((n) => near(n));
    return { target, screen, node: node < 0 ? null : node };
  }

  function targetsFor(ctx: ToolContext, path: PathShape, matrix: Matrix, leaveOut: readonly number[]) {
    const own = path.nodes.filter((_, i) => !leaveOut.includes(i)).map((n) => apply(matrix, n));
    return snapTargets(ctx.canvas(), new Set([path.id]), ctx.snapping().grid, own);
  }

  return {
    id: "point",
    down(ctx, p) {
      const view = ctx.view();
      const at = toCanvas(view, p.screen);
      const found = under(ctx, p.screen);
      if (found && "handle" in found && found.handle) {
        const { index, side } = found.handle;
        const { path, matrix } = found.target;
        drag = {
          kind: "handle",
          path,
          matrix,
          index,
          side,
          gesture: `points-${newId()}`,
          targets: targetsFor(ctx, path, matrix, []),
          snaps: [],
        };
        return;
      }
      if (found && "node" in found && found.node !== null) {
        const index = found.node;
        const { path, matrix } = found.target;
        if (p.clicks === 2) {
          ctx.edit(edited(path, toggleSmooth(path.nodes, index, path.closed)));
          ctx.selectPoints([index]);
          drag = null;
          return;
        }
        const picked = ctx.points();
        if (p.shift) {
          ctx.selectPoints(picked.includes(index) ? picked.filter((i) => i !== index) : [...picked, index]);
          drag = null;
          return;
        }
        const now = picked.includes(index) ? picked : [index];
        ctx.selectPoints(now);
        drag = {
          kind: "points",
          path,
          matrix,
          picked: now,
          grabbed: index,
          origin: at,
          start: p.screen,
          moved: false,
          gesture: `points-${newId()}`,
          targets: targetsFor(ctx, path, matrix, now),
          snaps: [],
        };
        return;
      }
      if (found && p.clicks === 2) {
        const segment = nearestSegment(found.target.path, found.screen, p.screen);
        if (segment && segment.d <= REACH + 2) {
          const { path } = found.target;
          ctx.edit(edited(path, splitAt(path.nodes, segment.index, segment.t)));
          ctx.selectPoints([segment.index + 1]);
          drag = null;
          return;
        }
      }
      const leaf = hitLeaf(ctx.canvas(), at, REACH / view.zoom);
      const current = ctx.selection();
      if (leaf && !(current.length === 1 && current[0] === leaf)) {
        ctx.select([leaf]);
        ctx.selectPoints([]);
        drag = null;
        return;
      }
      if (!found && !leaf) {
        ctx.select([]);
        drag = null;
        return;
      }
      drag = { kind: "box", start: p.screen, now: p.screen, before: p.shift ? ctx.points() : [] };
      if (!p.shift) ctx.selectPoints([]);
    },
    move(ctx, p) {
      if (!drag) return;
      const view = ctx.view();
      const at = toCanvas(view, p.screen);
      const reach = SNAP_REACH / view.zoom;
      if (drag.kind === "box") {
        drag.now = p.screen;
        const target = pointTarget(ctx.canvas(), ctx.selection());
        if (!target) return;
        const screen = multiply(viewMatrix(view), target.matrix);
        const box: Rect = between(drag.start, drag.now);
        const inside = target.path.nodes.flatMap((n, i) => (contains(box, apply(screen, n)) ? [i] : []));
        const { before } = drag;
        ctx.selectPoints([...before, ...inside.filter((i) => !before.includes(i))]);
        return;
      }
      if (drag.kind === "handle") {
        const s = snapsNow(ctx, p) ? snapPoint(at, drag.targets, reach) : { point: at, lines: [] };
        drag.snaps = s.lines;
        const back = invert(drag.matrix)!;
        const nodes = [...drag.path.nodes];
        nodes[drag.index] = moveHandle(nodes[drag.index]!, drag.side, apply(back, s.point), p.alt);
        ctx.edit(edited(drag.path, nodes), drag.gesture);
        return;
      }
      if (!drag.moved && !far(drag.start, p.screen)) return;
      drag.moved = true;
      let [dx, dy] = [at.x - drag.origin.x, at.y - drag.origin.y];
      if (p.shift) [dx, dy] = Math.abs(dx) > Math.abs(dy) ? [dx, 0] : [0, dy];
      drag.snaps = [];
      if (snapsNow(ctx, p)) {
        // The point that was grabbed lands on what is near it, and the others keep their places around it.
        const grabbed = apply(drag.matrix, drag.path.nodes[drag.grabbed]!);
        const s = snapPoint({ x: grabbed.x + dx, y: grabbed.y + dy }, drag.targets, reach);
        [dx, dy] = [s.point.x - grabbed.x, s.point.y - grabbed.y];
        drag.snaps = s.lines;
      }
      const local = intoObject(drag.matrix, dx, dy);
      const picked = new Set(drag.picked);
      const nodes = drag.path.nodes.map((n, i) => (picked.has(i) ? { ...n, x: n.x + local.x, y: n.y + local.y } : n));
      ctx.edit(edited(drag.path, nodes), drag.gesture);
    },
    up() {
      drag = null;
    },
    cancel(ctx) {
      if (drag?.kind === "box") ctx.selectPoints(drag.before);
      drag = null;
    },
    overlay() {
      if (!drag) return { points: true };
      if (drag.kind === "box") return { points: true, screenBox: between(drag.start, drag.now) };
      return { points: true, snaps: drag.snaps };
    },
    hover(ctx, p) {
      const found = under(ctx, p.screen);
      if (!found) return null;
      if (("handle" in found && found.handle) || ("node" in found && found.node !== null)) return "point";
      return null;
    },
  };
}

/** Removes points from an outline. An outline left with fewer than two points is removed. */
export function deletePoints(canvas: Canvas, id: Id, indexes: readonly number[]): Edit<Canvas> | null {
  const target = pointTarget(canvas, [id]);
  if (!target || !indexes.length) return null;
  const nodes = target.path.nodes.filter((_, i) => !indexes.includes(i));
  if (nodes.length < 2) return deleteObjects([id]);
  return replaceObject("Delete Points", { ...target.path, nodes, closed: target.path.closed && nodes.length > 2 });
}

/** Moves points by a distance on the canvas, such as with the arrow keys. */
export function nudgePoints(
  canvas: Canvas,
  id: Id,
  indexes: readonly number[],
  dx: number,
  dy: number,
): Edit<Canvas> | null {
  const target = pointTarget(canvas, [id]);
  if (!target || !indexes.length) return null;
  const local = intoObject(target.matrix, dx, dy);
  const nodes = target.path.nodes.map((n, i) =>
    indexes.includes(i) ? { ...n, x: n.x + local.x, y: n.y + local.y } : n,
  );
  return replaceObject("Move Points", { ...target.path, nodes });
}
