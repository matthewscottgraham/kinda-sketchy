// Turning the filled cells into outlines: follow the edges between filled and empty cells, then smooth and thin.

type Pair = [number, number];

/** Closed outlines around the filled cells, in cell units. Holes come out turning the other way. */
export function traceCells(fill: Uint8Array, width: number, height: number): Pair[][] {
  const filled = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && fill[y * width + x];
  const corner = (x: number, y: number) => y * (width + 1) + x;
  const next = new Map<number, number[]>();
  const edge = (a: number, b: number) => {
    const list = next.get(a);
    if (list) list.push(b);
    else next.set(a, [b]);
  };
  // Each filled cell adds the sides it shares with empty cells, going clockwise.
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if (!fill[y * width + x]) continue;
      if (!filled(x, y - 1)) edge(corner(x, y), corner(x + 1, y));
      if (!filled(x + 1, y)) edge(corner(x + 1, y), corner(x + 1, y + 1));
      if (!filled(x, y + 1)) edge(corner(x + 1, y + 1), corner(x, y + 1));
      if (!filled(x - 1, y)) edge(corner(x, y + 1), corner(x, y));
    }
  const rings: Pair[][] = [];
  for (const [start] of next) {
    while (next.get(start)?.length) {
      const ring: Pair[] = [];
      let at = start;
      let heading = 0;
      do {
        const list = next.get(at);
        if (!list?.length) break;
        // Where two outlines touch at a corner, turn rather than cross, so each comes out on its own.
        let pick = 0;
        if (list.length > 1 && heading)
          pick = Math.max(
            0,
            list.findIndex((b) => b - at !== heading),
          );
        const to = list.splice(pick, 1)[0]!;
        heading = to - at;
        ring.push([(at % (width + 1)) - 0.5, ((at / (width + 1)) | 0) - 0.5]);
        at = to;
      } while (at !== start);
      if (ring.length > 8) rings.push(ring);
    }
  }
  return rings;
}

/** Rounds off the stair steps of cell edges. */
export function smoothRing(ring: readonly Pair[]): Pair[] {
  let points = ring as Pair[];
  for (let pass = 0; pass < 2; pass++)
    points = points.map((q, i) => {
      const a = points[(i + points.length - 1) % points.length]!;
      const b = points[(i + 1) % points.length]!;
      return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4];
    });
  return points;
}

/** Drops points that sit within `tolerance` of the line between their neighbours (Ramer, Douglas and Peucker). */
export function thin(points: readonly Pair[], tolerance: number): Pair[] {
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: Pair[] = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [x, y] = points[a]!;
    const dx = points[b]![0] - x;
    const dy = points[b]![1] - y;
    const length = Math.hypot(dx, dy);
    let most = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = points[i]!;
      const d = length ? Math.abs((px - x) * dy - (py - y) * dx) / length : Math.hypot(px - x, py - y);
      if (d > most) [most, at] = [d, i];
    }
    if (most > tolerance) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}
