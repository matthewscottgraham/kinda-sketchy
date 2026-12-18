// The temporary picture a fill is worked out on. Each cell is free, ink, or a made-up join between line ends.

/** A point on a line, with the line's full width there. */
export interface InkPoint {
  x: number;
  y: number;
  w: number;
}

/** A line as the fill sees it: points along its middle, in drawing units. */
export interface InkLine {
  points: readonly InkPoint[];
}

export const FREE = 0;
export const INK = 1;
export const JOIN = 2;

/** Drawing units to cells: `scale` cells per unit, with the cell grid starting at (`left`, `top`). */
export interface Grid {
  width: number;
  height: number;
  scale: number;
  left: number;
  top: number;
}

/** Marks every cell inside a round-ended band from one point to another, whose radius changes along it. */
export function capsule(
  mark: (cell: number) => void,
  width: number,
  height: number,
  [x0, y0, r0]: readonly [number, number, number],
  [x1, y1, r1]: readonly [number, number, number],
) {
  const reach = Math.max(r0, r1);
  const left = Math.max(0, Math.floor(Math.min(x0, x1) - reach));
  const right = Math.min(width - 1, Math.ceil(Math.max(x0, x1) + reach));
  const top = Math.max(0, Math.floor(Math.min(y0, y1) - reach));
  const bottom = Math.min(height - 1, Math.ceil(Math.max(y0, y1) + reach));
  const dx = x1 - x0;
  const dy = y1 - y0;
  const length = dx * dx + dy * dy || 1e-9;
  for (let y = top; y <= bottom; y++)
    for (let x = left; x <= right; x++) {
      const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / length));
      const r = r0 + (r1 - r0) * t;
      const ex = x - x0 - dx * t;
      const ey = y - y0 - dy * t;
      if (ex * ex + ey * ey <= r * r) mark(y * width + x);
    }
}

/**
 * Draws the lines into cells. `wall` holds the ink at full width. `core` holds a thin line down the middle of each,
 * which a fill may grow up to but not past. `widest` is the widest half width in cells.
 */
export function rasterise(lines: readonly InkLine[], grid: Grid) {
  const { width, height, scale, left, top } = grid;
  const wall = new Uint8Array(width * height);
  const core = new Uint8Array(width * height);
  let widest = 1;
  const cell = (p: InkPoint, r: number) => [(p.x - left) * scale, (p.y - top) * scale, r] as const;
  const half = (p: InkPoint) => Math.max(0.75, (p.w * scale) / 2);
  for (const line of lines) {
    const pts = line.points;
    for (let i = 0; i < Math.max(1, pts.length - 1); i++) {
      const p = pts[i]!;
      const q = pts[i + 1] ?? p;
      widest = Math.max(widest, half(p), half(q));
      capsule((k) => (wall[k] = INK), width, height, cell(p, half(p)), cell(q, half(q)));
      capsule((k) => (core[k] = 1), width, height, cell(p, 0.6), cell(q, 0.6));
    }
  }
  return { wall, core, widest };
}
