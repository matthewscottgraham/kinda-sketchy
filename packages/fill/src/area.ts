// Finding the area to fill on the grid: flood from the click, take in small pockets closed off mainly by joins, and
// grow under the ink to the middle of the line.
import { JOIN } from "./grid";

/** Cells reachable from `at` through cells that pass `open`. `edge` says whether it reached the grid's border. */
export function flood(open: (cell: number) => boolean, width: number, height: number, at: number) {
  const marked = new Uint8Array(width * height);
  if (!open(at)) return { marked, edge: false, count: 0 };
  const stack = new Int32Array(width * height);
  let size = 0;
  let count = 0;
  let edge = false;
  stack[size++] = at;
  marked[at] = 1;
  const visit = (k: number) => {
    if (!marked[k] && open(k)) {
      marked[k] = 1;
      stack[size++] = k;
    }
  };
  while (size) {
    const i = stack[--size]!;
    const x = i % width;
    const y = (i / width) | 0;
    count++;
    if (!x || !y || x === width - 1 || y === height - 1) edge = true;
    if (x) visit(i - 1);
    if (x < width - 1) visit(i + 1);
    if (y) visit(i - width);
    if (y < height - 1) visit(i + width);
  }
  return { marked, edge, count };
}

/**
 * Adds pockets next to the fill that are closed off mostly by joins rather than ink, such as the spaces between loose
 * detail strokes. A pocket must have at least `share` of its border made of joins and be smaller than `most` of the
 * fill. Rooms walled by ink stay separate.
 */
export function takeInPockets(
  fill: Uint8Array,
  wall: Uint8Array,
  width: number,
  height: number,
  { share, most }: { share: number; most: number },
) {
  const R = 3;
  const seen = new Uint8Array(fill);
  const sides = [-1, 1, -width, width];
  let filled = fill.reduce((n, v) => n + v, 0);
  const inside = (i: number) => {
    const x = i % width;
    const y = (i / width) | 0;
    return x >= R && y >= R && x < width - R && y < height - R;
  };
  for (let again = true; again;) {
    again = false;
    for (let i = 0; i < fill.length; i++) {
      if (wall[i] !== JOIN || !inside(i)) continue;
      // A join next to the fill, with unvisited open space near it on the other side.
      let touches = false;
      let other = -1;
      for (let b = -R; b <= R; b++)
        for (let a = -R; a <= R; a++) {
          const k = i + b * width + a;
          if (fill[k] && !wall[k]) touches = true;
          else if (!wall[k] && !seen[k]) other = k;
        }
      if (!touches || other < 0) continue;
      const pocket = flood((k) => !wall[k], width, height, other);
      let joins = 0;
      let border = 0;
      for (let k = 0; k < fill.length; k++) {
        if (!pocket.marked[k]) continue;
        seen[k] = 1;
        for (const d of sides) {
          const w = wall[k + d];
          if (!w) continue;
          border++;
          if (w === JOIN) joins++;
        }
      }
      if (pocket.edge || joins / border < share || pocket.count > filled * most) continue;
      for (let k = 0; k < fill.length; k++) if (pocket.marked[k]) fill[k] = 1;
      filled += pocket.count;
      again = true;
    }
  }
  // Joins with the fill all around them are filled too, so no thin line shows where they were.
  for (let i = 0; i < fill.length; i++) {
    if (wall[i] !== JOIN || !inside(i)) continue;
    let hit = 0;
    let out = 0;
    for (let b = -R; b <= R; b++)
      for (let a = -R; a <= R; a++) {
        const k = i + b * width + a;
        if (!wall[k]) {
          if (fill[k]) hit++;
          else out++;
        }
      }
    if (hit && !out) fill[i] = 1;
  }
}

/** Grows the fill under the ink as far as the middle of the line, so no pale edge shows between fill and line. */
export function tuckUnderInk(
  fill: Uint8Array,
  wall: Uint8Array,
  core: Uint8Array,
  width: number,
  height: number,
  steps: number,
) {
  let front: number[] = [];
  for (let i = 0; i < fill.length; i++) if (fill[i]) front.push(i);
  for (let s = 0; s < steps && front.length; s++) {
    const next: number[] = [];
    for (const i of front) {
      if (core[i]) continue;
      const x = i % width;
      const y = (i / width) | 0;
      for (const [d, ok] of [
        [-1, x > 0],
        [1, x < width - 1],
        [-width, y > 0],
        [width, y < height - 1],
      ] as const) {
        const k = i + d;
        // Joins are thin, so the fill only crosses a little way into them.
        if (ok && !fill[k] && (wall[k] === JOIN ? s < 3 : wall[k])) {
          fill[k] = 1;
          next.push(k);
        }
      }
    }
    front = next;
  }
}
