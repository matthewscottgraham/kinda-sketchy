// The marks drawn over the artwork while editing, in screen pixels. Never exported.
import {
  findObject,
  guideLine,
  localBounds,
  pathOfNodes,
  type Canvas,
  type Id,
  type Region,
  type TextBox,
} from "@kinda-sketchy/document";
import { caretLine, hasSelection, selected, type Caret, type TextLayout } from "@kinda-sketchy/text";
import {
  apply,
  ellipsePath,
  type Line,
  isEmpty,
  multiply,
  rectPath,
  transformPath,
  type Matrix,
  type Path,
  type Point,
  type Rect,
  type Segment,
} from "@kinda-sketchy/geometry";
import { gradientEnds } from "./gradient";
import { perspectiveLines, vanishingAt, vanishingColour } from "./perspective";
import { symmetryLines } from "./symmetry";
import { pivotPoint, regionHandlePoint, regionHandles } from "./regions";
import { pointTarget } from "./points";
import type { ToolOverlay } from "./tools";
import { HANDLE_SIZE, handlePoint, selectionFrame, visibleHandles } from "./transform";
import { toCanvas, viewMatrix, type View } from "./view";

/** Plain data the renderer draws as it is. */
export interface OverlayMark {
  path: Path;
  fill?: string;
  stroke?: string;
  width?: number;
  dash?: readonly [number, number];
}

export interface OverlayColours {
  selection: string;
  box: string;
  boxFill: string;
  /** Inside handles and points that are not picked. */
  handleFill: string;
  snap: string;
  /** The circle showing a brush or eraser's size. */
  ring: string;
  /** Region outlines. */
  region: string;
  /** The eye line, and any vanishing point with no colour of its own. */
  perspective: string;
  /** The mirror or turn new artwork is copied about. */
  symmetry: string;
}

/** How the straight guides are drawn. */
export interface GuideLook {
  colour: string;
  opacity: number;
}

/** How a grid is drawn: its cells in canvas pixels, how finely each is split, and in what colour. */
export interface GridLook {
  size: number;
  /** How many parts each cell is split into. One draws no inner lines. */
  subdivisions: number;
  /** `#rrggbb`. */
  colour: string;
  /** From see-through to solid. */
  opacity: number;
}

export interface OverlayInput {
  canvas: Canvas;
  view: View;
  /** The pane's size in screen pixels. */
  size: { width: number; height: number };
  selection: readonly Id[];
  points: readonly number[];
  tool: ToolOverlay;
  colours: OverlayColours;
  /** How the grid is drawn, or null when it is hidden. */
  grid: GridLook | null;
  /** The picked region. */
  region: Id | null;
  /** Show regions even when the tool does not ask to. */
  showRegions: boolean;
  /** How the straight guides are drawn, or null when they are hidden. */
  guides: GuideLook | null;
  perspective: boolean;
  /** Whether every guide's handles are locked. */
  guidesLocked: boolean;
  /** The text box being typed into, laid out, or null when nothing is. */
  typing?: TypingOverlay | null;
}

/** What is needed to draw the caret and the selection of the box being typed into. */
export interface TypingOverlay {
  readonly object: TextBox;
  /** From the box's own space to the canvas. */
  readonly matrix: Matrix;
  readonly layout: TextLayout;
  readonly caret: Caret;
}

const boxPath = (r: Rect): Path => transformPath([1, 0, 0, 1, r.x, r.y], rectPath(r.width, r.height));
const square = (p: Point, size: number): Path =>
  boxPath({ x: Math.round(p.x) - size / 2 + 0.5, y: Math.round(p.y) - size / 2 + 0.5, width: size, height: size });
const dot = (p: Point, r: number): Path => transformPath([1, 0, 0, 1, p.x - r, p.y - r], ellipsePath(r * 2, r * 2));

/**
 * A line on the canvas, as far of it as the pane shows. The line is taken into screen pixels first and then cut
 * to the pane's edges, so a guide at any angle is drawn from edge to edge however far it is zoomed.
 */
function acrossPane(line: Line, screen: Matrix, size: { width: number; height: number }): Segment[] {
  const from = apply(screen, line.at);
  const to = apply(screen, { x: line.at.x + line.dx, y: line.at.y + line.dy });
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const length = Math.hypot(dx, dy);
  if (!length) return [];
  // How far along the line each edge of the pane is, keeping the nearest way in and the furthest way out.
  let [start, end] = [-Infinity, Infinity];
  for (const [d, at, low, high] of [
    [dx / length, from.x, 0, size.width],
    [dy / length, from.y, 0, size.height],
  ] as const) {
    if (Math.abs(d) < 1e-9) {
      if (at < low || at > high) return [];
      continue;
    }
    const a = (low - at) / d;
    const b = (high - at) / d;
    start = Math.max(start, Math.min(a, b));
    end = Math.min(end, Math.max(a, b));
  }
  if (!(start < end)) return [];
  const point = (along: number) => ({
    x: from.x + (dx / length) * along,
    y: from.y + (dy / length) * along,
  });
  return [
    { kind: "move", to: point(start) },
    { kind: "line", to: point(end) },
  ];
}

/** Lines right across the pane, at the given screen positions. */
function lines(axis: "x" | "y", at: readonly number[], size: { width: number; height: number }): Path {
  return at.flatMap((v): Segment[] => {
    const c = Math.round(v) + 0.5;
    return axis === "x"
      ? [
          { kind: "move", to: { x: c, y: 0 } },
          { kind: "line", to: { x: c, y: size.height } },
        ]
      : [
          { kind: "move", to: { x: 0, y: c } },
          { kind: "line", to: { x: size.width, y: c } },
        ];
  });
}

/** With more selected than this, only the box around them all is drawn. Thousands of outlines say no more. */
const MOST_OUTLINES = 500;

/** Grid lines are never closer than this on screen. Wider steps are used when zoomed out. */
const GRID_GAP = 8;

/** How much fainter an inner subdivision line is drawn than the line around a whole cell. */
const SUBDIVISION_FADE = 0.45;

/** A colour with an opacity folded into it, as the renderer is given colours as text. */
const fade = (colour: string, opacity: number): string =>
  `${colour.slice(0, 7)}${Math.round(Math.max(0, Math.min(1, opacity)) * 255)
    .toString(16)
    .padStart(2, "0")}`;

/** Every line of one step of the grid across the pane, or nothing when they would be too close together. */
function gridStep(input: OverlayInput, step: number, colour: string): OverlayMark[] {
  const { view, size } = input;
  if (step * view.zoom < GRID_GAP) return [];
  const from = toCanvas(view, { x: 0, y: 0 });
  const to = toCanvas(view, { x: size.width, y: size.height });
  const across: number[] = [];
  const down: number[] = [];
  for (let x = Math.ceil(from.x / step) * step; x <= to.x; x += step) across.push((x - view.x) * view.zoom);
  for (let y = Math.ceil(from.y / step) * step; y <= to.y; y += step) down.push((y - view.y) * view.zoom);
  return [{ path: [...lines("x", across, size), ...lines("y", down, size)], stroke: colour, width: 1 }];
}

/**
 * The grid: the lines around each cell, with the subdivisions inside them drawn fainter and underneath.
 * Zoomed out, the cells double until they are far enough apart to read, and the subdivisions drop out first.
 */
function gridMarks(input: OverlayInput): OverlayMark[] {
  const grid = input.grid;
  if (!grid) return [];
  let step = grid.size;
  while (step * input.view.zoom < GRID_GAP) step *= 2;
  const parts = Math.max(1, Math.round(grid.subdivisions));
  const inner = parts > 1 ? gridStep(input, step / parts, fade(grid.colour, grid.opacity * SUBDIVISION_FADE)) : [];
  return [...inner, ...gridStep(input, step, fade(grid.colour, grid.opacity))];
}

function pointMarks(input: OverlayInput): OverlayMark[] {
  const { canvas, view, selection, points, colours } = input;
  const target = pointTarget(canvas, selection);
  if (!target) return [];
  const screen = multiply(viewMatrix(view), target.matrix);
  const { nodes, closed } = target.path;
  const marks: OverlayMark[] = [];
  marks.push({ path: transformPath(screen, pathOfNodes(nodes, closed)), stroke: colours.selection, width: 1 });
  const picked = new Set(points);
  for (const index of picked) {
    const n = nodes[index];
    if (!n) continue;
    const at = apply(screen, n);
    for (const [hx, hy] of [
      [n.inX, n.inY],
      [n.outX, n.outY],
    ] as const) {
      if (!hx && !hy) continue;
      const h = apply(screen, { x: n.x + hx, y: n.y + hy });
      marks.push({
        path: [
          { kind: "move", to: at },
          { kind: "line", to: h },
        ],
        stroke: colours.selection,
        width: 1,
      });
      marks.push({ path: dot(h, 3.5), fill: colours.handleFill, stroke: colours.selection, width: 1 });
    }
  }
  nodes.forEach((n, i) =>
    marks.push({
      path: square(apply(screen, n), 7),
      fill: picked.has(i) ? colours.selection : colours.handleFill,
      stroke: colours.selection,
      width: 1,
    }),
  );
  return marks;
}

/** The eye line right across the pane, the lines receding to each vanishing point, and a handle on each. */
function perspectiveMarks({ canvas, view, size, colours, ...shown }: OverlayInput): OverlayMark[] {
  const perspective = canvas.perspective;
  if (!perspective || !shown.perspective) return [];
  const colourOf = (v: (typeof perspective.points)[number]) =>
    fade(vanishingColour(perspective, v) ?? colours.perspective, perspective.opacity);
  const drawn = perspectiveLines(perspective, view, size);
  // One mark per vanishing point, so each point's lines carry its own colour.
  const marks: OverlayMark[] = perspective.points.map((v) => ({
    path: drawn
      .filter((l) => l.point === v.id)
      .flatMap((l): Segment[] => [
        { kind: "move", to: l.from },
        { kind: "line", to: l.to },
      ]),
    stroke: colourOf(v),
    width: 1,
  }));
  marks.push({
    path: lines("y", [(perspective.horizon - view.y) * view.zoom], size),
    stroke: fade(colours.perspective, perspective.opacity),
    width: 1,
    dash: [8, 4],
  });
  if (shown.guidesLocked || perspective.locked) return marks;
  for (const v of perspective.points) {
    const at = apply(viewMatrix(view), vanishingAt(perspective, v));
    marks.push(
      { path: dot(at, 6), fill: colours.handleFill, stroke: colourOf(v), width: 1 },
      { path: dot(at, 2), fill: colourOf(v) },
    );
  }
  return marks;
}

/** Where new artwork is mirrored or turned, with a handle on the centre unless the guides are locked. */
function symmetryMarks({ canvas, view, size, colours, guidesLocked }: OverlayInput): OverlayMark[] {
  const symmetry = canvas.symmetry;
  if (!symmetry) return [];
  const path = symmetryLines(symmetry, view, size).flatMap((l): Segment[] => [
    { kind: "move", to: l.from },
    { kind: "line", to: l.to },
  ]);
  const marks: OverlayMark[] = [{ path, stroke: colours.symmetry, width: 1, dash: [5, 4] }];
  if (guidesLocked) return marks;
  const at = apply(viewMatrix(view), { x: symmetry.x, y: symmetry.y });
  marks.push(
    { path: dot(at, 6), fill: colours.handleFill, stroke: colours.symmetry, width: 1 },
    { path: dot(at, 2), fill: colours.symmetry },
  );
  return marks;
}

/** The regions whose names and outlines are drawn: those in the export, and the picked one whether or not it is. */
export function shownRegions(canvas: Canvas, picked: Id | null): readonly Region[] {
  return canvas.regions.filter((r) => r.include || r.id === picked);
}

/** Every shown region's outline, and the picked one's handles and pivot when the region tool is in use. */
function regionMarks({ canvas, view, region, colours }: OverlayInput, editing: boolean): OverlayMark[] {
  const screen = viewMatrix(view);
  const marks: OverlayMark[] = [];
  const crisp = (r: Rect): Path => {
    const a = apply(screen, { x: r.x, y: r.y });
    const b = apply(screen, { x: r.x + r.width, y: r.y + r.height });
    const [x, y] = [Math.round(a.x) + 0.5, Math.round(a.y) + 0.5];
    return boxPath({ x, y, width: Math.round(b.x) - Math.round(a.x), height: Math.round(b.y) - Math.round(a.y) });
  };
  // A region left out of the export is left off the canvas as well, so only what will be exported is outlined.
  for (const r of shownRegions(canvas, region)) {
    if (r.id === region) continue;
    marks.push({ path: crisp(r), stroke: colours.region, width: 1, dash: [6, 3] });
  }
  const picked = canvas.regions.find((r) => r.id === region);
  if (!picked) return marks;
  marks.push({ path: crisp(picked), stroke: colours.handleFill, width: 3 });
  marks.push({ path: crisp(picked), stroke: colours.selection, width: 1 });
  if (!editing) return marks;
  for (const h of regionHandles())
    marks.push({
      path: square(apply(screen, regionHandlePoint(picked, h)), HANDLE_SIZE),
      fill: colours.handleFill,
      stroke: colours.selection,
      width: 1,
    });
  const pivot = pivotPoint(picked);
  if (pivot) {
    const at = apply(screen, pivot);
    const cross: Path = [
      { kind: "move", to: { x: at.x - 9, y: at.y } },
      { kind: "line", to: { x: at.x + 9, y: at.y } },
      { kind: "move", to: { x: at.x, y: at.y - 9 } },
      { kind: "line", to: { x: at.x, y: at.y + 9 } },
    ];
    marks.push(
      { path: cross, stroke: colours.handleFill, width: 3 },
      { path: cross, stroke: colours.selection, width: 1 },
      { path: dot(at, 4), fill: colours.handleFill, stroke: colours.selection, width: 1 },
    );
  }
  return marks;
}

/** The caret, and the lines of what is selected, in the box being typed into. */
function typingMarks(input: OverlayInput): OverlayMark[] {
  const typing = input.typing;
  if (!typing) return [];
  const toScreen = multiply(viewMatrix(input.view), typing.matrix);
  const { layout, caret } = typing;
  const marks: OverlayMark[] = [];
  if (hasSelection(caret)) {
    const { from, to } = selected(caret);
    for (const line of layout.lines) {
      const cells = line.cells.filter((c) => c.at + c.length > from && c.at < to);
      const first = cells[0];
      const last = cells[cells.length - 1];
      if (!first || !last) continue;
      const box = {
        x: first.x,
        y: line.baseline - layout.vertical.ascent * layout.style.size,
        width: last.x + last.advance - first.x,
        height: (layout.vertical.ascent + layout.vertical.descent) * layout.style.size,
      };
      marks.push({ path: transformPath(toScreen, boxPath(box)), fill: fade(input.colours.selection, 0.3) });
    }
  }
  const at = caretLine(layout, caret.at);
  marks.push({
    path: transformPath(toScreen, [
      { kind: "move", to: { x: at.x, y: at.top } },
      { kind: "line", to: { x: at.x, y: at.bottom } },
    ]),
    stroke: input.colours.selection,
    width: 2,
  });
  // The box itself, so an empty one can still be seen while it is typed into.
  marks.push({
    path: transformPath(toScreen, boxPath({ x: 0, y: 0, width: typing.object.width, height: typing.object.height })),
    stroke: fade(input.colours.selection, 0.5),
    width: 1,
    dash: [4, 3],
  });
  return marks;
}

export function overlayMarks(input: OverlayInput): OverlayMark[] {
  const { canvas, view, size, selection, tool, colours } = input;
  const screen = viewMatrix(view);
  const marks: OverlayMark[] = [...gridMarks(input), ...perspectiveMarks(input), ...symmetryMarks(input)];
  if (input.guides) {
    const stroke = fade(input.guides.colour, input.guides.opacity);
    for (const axis of ["x", "y"] as const) {
      const at = canvas.guides
        .filter((g) => g.axis === axis && !g.angle)
        .map((g) => (g.at - (axis === "x" ? view.x : view.y)) * view.zoom);
      if (at.length) marks.push({ path: lines(axis, at, size), stroke, width: 1 });
    }
    const turned = canvas.guides.filter((g) => g.angle).flatMap((g) => acrossPane(guideLine(g), screen, size));
    if (turned.length) marks.push({ path: turned, stroke, width: 1 });
  }
  if (tool.regions || input.showRegions) marks.push(...regionMarks(input, !!tool.regions));
  marks.push(...typingMarks(input));
  if (tool.points) marks.push(...pointMarks(input));
  else {
    const many = selection.length > MOST_OUTLINES;
    for (const id of many ? [] : selection) {
      const found = findObject(canvas, id);
      if (!found) continue;
      const local = localBounds(found.object);
      if (isEmpty(local)) continue;
      // The object's own box, turned and stretched with it, so a rotated shape gets a rotated outline.
      marks.push({
        path: transformPath(multiply(screen, found.matrix), boxPath(local)),
        stroke: colours.selection,
        width: 1,
      });
    }
    const frame = (tool.handles || many) && selection.length ? selectionFrame(canvas, selection) : null;
    if (frame) {
      const toScreen = multiply(screen, frame.matrix);
      if (selection.length > 1)
        marks.push({ path: transformPath(toScreen, boxPath(frame.box)), stroke: colours.selection, width: 1 });
      for (const h of tool.handles ? visibleHandles(frame, view) : [])
        marks.push({
          path: square(apply(toScreen, handlePoint(frame, h)), HANDLE_SIZE),
          fill: colours.handleFill,
          stroke: colours.selection,
          width: 1,
        });
    }
  }
  for (const s of tool.snaps ?? [])
    marks.push({
      path:
        "axis" in s
          ? lines(s.axis, [(s.at - (s.axis === "x" ? view.x : view.y)) * view.zoom], size)
          : acrossPane(s.line, screen, size),
      stroke: colours.snap,
      width: 1,
    });
  const dashed = (path: Path): OverlayMark => ({
    path,
    fill: colours.boxFill,
    stroke: colours.box,
    width: 1,
    dash: [4, 3],
  });
  if (tool.box) marks.push(dashed(transformPath(screen, boxPath(tool.box))));
  if (tool.screenBox) marks.push(dashed(boxPath(tool.screenBox)));
  if (tool.lasso && tool.lasso.length > 1) {
    const [first, ...rest] = tool.lasso.map((p) => apply(screen, p));
    marks.push(
      dashed([{ kind: "move", to: first! }, ...rest.map((to): Segment => ({ kind: "line", to })), { kind: "close" }]),
    );
  }
  for (const d of tool.dots ?? []) {
    const at = dot(apply(screen, d.at), d.picked ? 4 : 3);
    marks.push({
      path: at,
      fill: d.picked ? colours.selection : colours.handleFill,
      stroke: colours.selection,
      width: 1,
    });
  }
  if (tool.ring) {
    // A light ring under a thin dark one, so it shows on any colour.
    const r = Math.max(2, tool.ring.radius * view.zoom);
    const circle = dot(apply(screen, tool.ring.at), r);
    marks.push(
      { path: circle, stroke: colours.handleFill, width: 3 },
      { path: circle, stroke: colours.ring, width: 1 },
    );
  }
  if (tool.joins?.length) {
    const path: Segment[] = tool.joins.flatMap(([a, b]) => [
      { kind: "move" as const, to: apply(screen, a) },
      { kind: "line" as const, to: apply(screen, b) },
    ]);
    marks.push({ path, stroke: colours.handleFill, width: 4 }, { path, stroke: colours.snap, width: 2 });
  }
  if (tool.gradient && selection.length === 1) {
    const ends = gradientEnds(canvas, selection[0]!);
    if (ends) {
      const [a, b] = [apply(screen, ends.from), apply(screen, ends.to)];
      const line: Path = [
        { kind: "move", to: a },
        { kind: "line", to: b },
      ];
      marks.push(
        { path: line, stroke: colours.handleFill, width: 3 },
        { path: line, stroke: colours.selection, width: 1 },
        { path: dot(a, 4.5), fill: colours.handleFill, stroke: colours.selection, width: 1 },
        { path: dot(b, 4.5), fill: colours.selection, stroke: colours.handleFill, width: 1 },
      );
    }
  }
  if (tool.sample) {
    // A disc of the colour above the pointer, clear of the finger or pen.
    const at = apply(screen, tool.sample.at);
    const disc = dot({ x: at.x, y: at.y - 34 }, 16);
    marks.push(
      ...(tool.sample.colour ? [{ path: disc, fill: tool.sample.colour }] : []),
      { path: disc, stroke: colours.handleFill, width: 3 },
      { path: disc, stroke: colours.ring, width: 1 },
    );
  }
  return marks;
}
