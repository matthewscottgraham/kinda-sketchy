// Bucket fill for loose vector lines. Works on a temporary picture of the lines near the click, then traces the area
// back into outlines. See docs/decisions/0003-bucket-fill.md.
import { flood, takeInPockets, tuckUnderInk } from "./area";
import { capsule, JOIN, rasterise, type Grid, type InkLine, type InkPoint } from "./grid";
import { lineEndJoins, type Join } from "./joins";
import { smoothRing, thin, traceCells } from "./trace";

export interface FillOptions {
  /** The widest gap between lines that is closed, in drawing units. */
  gap?: number;
  /** Cells per drawing unit. Chosen from the line widths when left out. */
  scale?: number;
}

export type FillResult =
  /** Closed outlines in drawing units. Holes turn the other way to the outlines around them. */
  | { rings: { x: number; y: number }[][]; joins: Join[] }
  /** `open`: the area reaches past the lines. `line`: the click is on a line. */
  | { error: "open" | "line"; joins: Join[] };

/** Pockets need this share of their border to be joins to be taken in. */
const POCKET_SHARE = 0.12;
/** Pockets bigger than this share of the fill stay separate. */
const POCKET_MOST = 0.6;
/** The largest grid side, so a fill over a huge area stays quick. */
const MOST_CELLS = 4096;
/** Points along each line are at most this far apart, so a line end can see the middle of a long straight line. */
const SPACING = 4;

/** Adds points along long straight runs. */
function dense(line: InkLine): InkLine {
  const out: InkPoint[] = [];
  line.points.forEach((p, i) => {
    const q = line.points[i + 1];
    out.push(p);
    if (!q) return;
    const steps = Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / SPACING);
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, w: p.w + (q.w - p.w) * t });
    }
  });
  return { points: out };
}

type Box = [number, number, number, number];

/** Looks near the click first, and widens only if the fill reaches the edge of where it looked. */
export function bucketFill(input: readonly InkLine[], click: { x: number; y: number }, options: FillOptions = {}) {
  const gap = options.gap ?? 24;
  const lines = input.filter((l) => l.points.length).map(dense);
  const boxes: Box[] = lines.map((l) => {
    const box: Box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of l.points) {
      box[0] = Math.min(box[0], p.x - p.w);
      box[1] = Math.min(box[1], p.y - p.w);
      box[2] = Math.max(box[2], p.x + p.w);
      box[3] = Math.max(box[3], p.y + p.w);
    }
    return box;
  });
  for (let half = Math.max(200, gap * 6); ; half *= 2.5) {
    const view: Box = [click.x - half, click.y - half, click.x + half, click.y + half];
    const near = lines.filter((_, i) => {
      const b = boxes[i]!;
      return b[0] < view[2] + gap && b[2] > view[0] - gap && b[1] < view[3] + gap && b[3] > view[1] - gap;
    });
    const everything = boxes.every((b) => b[0] >= view[0] && b[1] >= view[1] && b[2] <= view[2] && b[3] <= view[3]);
    const result = fillWithin(near, click, view, gap, options.scale);
    if (everything || !("error" in result) || result.error !== "open") return result;
  }
}

function fillWithin(
  lines: readonly InkLine[],
  click: { x: number; y: number },
  view: Box,
  gap: number,
  chosenScale?: number,
): FillResult {
  if (!lines.length) return { error: "open", joins: [] };
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  let thinnest = Infinity;
  for (const l of lines)
    for (const p of l.points) {
      left = Math.min(left, p.x - p.w);
      top = Math.min(top, p.y - p.w);
      right = Math.max(right, p.x + p.w);
      bottom = Math.max(bottom, p.y + p.w);
      thinnest = Math.min(thinnest, Math.max(1, p.w));
    }
  const pad = gap + 4;
  left = Math.max(left - pad, view[0]);
  top = Math.max(top - pad, view[1]);
  right = Math.min(right + pad, view[2]);
  bottom = Math.min(bottom + pad, view[3]);
  if (click.x < left || click.y < top || click.x > right || click.y > bottom) return { error: "open", joins: [] };

  // Thin lines need finer cells, so a hairline still makes a wall.
  const scale = Math.min(
    chosenScale ?? Math.max(1, Math.min(2, 2 / thinnest)),
    MOST_CELLS / Math.max(right - left, bottom - top),
  );
  const grid: Grid = {
    width: Math.ceil((right - left) * scale) + 1,
    height: Math.ceil((bottom - top) * scale) + 1,
    scale,
    left,
    top,
  };
  const { width, height } = grid;
  const { wall, core, widest } = rasterise(lines, grid);
  const joins = lineEndJoins(lines, gap);
  const cell = (p: { x: number; y: number }) => [(p.x - left) * scale, (p.y - top) * scale, 0.8] as const;
  for (const [p, q] of joins) capsule((k) => void (wall[k] ||= JOIN), width, height, cell(p), cell(q));

  let at = Math.round((click.y - top) * scale) * width + Math.round((click.x - left) * scale);
  // A click right on a join means the area beside it.
  if (wall[at] === JOIN)
    for (const step of [-3, 3, -3 * width, 3 * width])
      if (!wall[at + step]) {
        at += step;
        break;
      }
  if (wall[at]) return { error: "line", joins };

  const area = flood((i) => !wall[i], width, height, at);
  if (area.edge) return { error: "open", joins };
  if (joins.length) takeInPockets(area.marked, wall, width, height, { share: POCKET_SHARE, most: POCKET_MOST });
  tuckUnderInk(area.marked, wall, core, width, height, Math.ceil(widest) + 2);
  const rings = traceCells(area.marked, width, height)
    .map((ring) => thin(smoothRing(ring), 0.45).map(([x, y]) => ({ x: x / scale + left, y: y / scale + top })))
    .filter((ring) => ring.length > 3);
  return { rings, joins };
}
