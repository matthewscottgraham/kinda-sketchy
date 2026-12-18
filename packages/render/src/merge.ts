// Merges overlapping outlines into one shape with no overlaps, and returns its edges as rings of points.
import type { Path, Point } from "@kinda-sketchy/geometry";
import type * as CK from "canvaskit-wasm";

export function toCkPath(ck: CK.CanvasKit, path: Path): CK.Path {
  const builder = new ck.PathBuilder();
  for (const s of path) {
    if (s.kind === "move") builder.moveTo(s.to.x, s.to.y);
    else if (s.kind === "line") builder.lineTo(s.to.x, s.to.y);
    else if (s.kind === "cubic") builder.cubicTo(s.c1.x, s.c1.y, s.c2.x, s.c2.y, s.to.x, s.to.y);
    else builder.close();
  }
  return builder.detachAndDelete();
}

/** How many straight pieces stand in for one curve in the result. */
const CURVE_STEPS = 8;

/** The area covered by `path` by the non-zero rule, as closed rings of points. */
export function mergeOutline(ck: CK.CanvasKit, path: Path): Point[][] {
  const source = toCkPath(ck, path);
  const empty = new ck.PathBuilder().detachAndDelete();
  const merged = ck.Path.MakeFromOp(source, empty, ck.PathOp.Union);
  source.delete();
  empty.delete();
  if (!merged) return [];
  const cmds = merged.toCmds();
  merged.delete();
  const rings: Point[][] = [];
  let ring: Point[] = [];
  let at: Point = { x: 0, y: 0 };
  const curve = (count: number, i: number, weight = 1) => {
    // Quadratic, conic and cubic pieces, sampled.
    const pts = [at];
    for (let k = 0; k < count; k++) pts.push({ x: cmds[i + k * 2]!, y: cmds[i + k * 2 + 1]! });
    for (let s = 1; s <= CURVE_STEPS; s++) {
      const t = s / CURVE_STEPS;
      const u = 1 - t;
      if (pts.length === 3) {
        const w = [u * u, 2 * u * t * weight, t * t];
        const sum = w[0]! + w[1]! + w[2]!;
        ring.push({
          x: (w[0]! * pts[0]!.x + w[1]! * pts[1]!.x + w[2]! * pts[2]!.x) / sum,
          y: (w[0]! * pts[0]!.y + w[1]! * pts[1]!.y + w[2]! * pts[2]!.y) / sum,
        });
      } else {
        const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
        ring.push({
          x: w.reduce((sum, v, k) => sum + v * pts[k]!.x, 0),
          y: w.reduce((sum, v, k) => sum + v * pts[k]!.y, 0),
        });
      }
    }
    at = pts.at(-1)!;
  };
  const finish = () => {
    if (ring.length > 2) rings.push(ring);
    ring = [];
  };
  for (let i = 0; i < cmds.length;) {
    const verb = cmds[i++]!;
    if (verb === ck.MOVE_VERB) {
      finish();
      at = { x: cmds[i++]!, y: cmds[i++]! };
      ring.push(at);
    } else if (verb === ck.LINE_VERB) {
      at = { x: cmds[i++]!, y: cmds[i++]! };
      ring.push(at);
    } else if (verb === ck.QUAD_VERB) {
      curve(2, i);
      i += 4;
    } else if (verb === ck.CONIC_VERB) {
      curve(2, i, cmds[i + 4]);
      i += 5;
    } else if (verb === ck.CUBIC_VERB) {
      curve(3, i);
      i += 6;
    } else finish();
  }
  finish();
  return rings;
}
