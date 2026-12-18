// Where a pane is looking: the canvas point at the pane's top left, and how many screen pixels one canvas pixel takes.
import { invert, type Matrix, type Point } from "@kinda-sketchy/geometry";

export interface View {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

export const MIN_ZOOM = 0.02;
export const MAX_ZOOM = 64;
/** The steps Zoom In and Zoom Out move between. */
const STEPS = [0.02, 0.05, 0.1, 0.25, 1 / 3, 0.5, 2 / 3, 1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64];

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/** From canvas pixels to screen pixels. */
export const viewMatrix = (v: View): Matrix => [v.zoom, 0, 0, v.zoom, -v.x * v.zoom, -v.y * v.zoom];

export const toCanvas = (v: View, p: Point): Point => ({ x: p.x / v.zoom + v.x, y: p.y / v.zoom + v.y });
export const toScreen = (v: View, p: Point): Point => ({ x: (p.x - v.x) * v.zoom, y: (p.y - v.y) * v.zoom });

/** Zooms so the canvas point under `at` (screen) stays under it. */
export function zoomAt(v: View, at: Point, zoom: number): View {
  const z = clampZoom(zoom);
  const anchor = toCanvas(v, at);
  return { zoom: z, x: anchor.x - at.x / z, y: anchor.y - at.y / z };
}

export const panBy = (v: View, dx: number, dy: number): View => ({ ...v, x: v.x - dx / v.zoom, y: v.y - dy / v.zoom });

/** The next step in or out from the current zoom. */
export function stepZoom(zoom: number, direction: 1 | -1): number {
  const next = direction > 0 ? STEPS.find((s) => s > zoom * 1.001) : [...STEPS].reverse().find((s) => s < zoom / 1.001);
  return next ?? zoom;
}

/** Shows the whole canvas, centred, with a margin, never above 100%. */
export function fitView(canvas: { width: number; height: number }, pane: { width: number; height: number }): View {
  const margin = 32;
  const zoom = clampZoom(
    Math.min(1, (pane.width - margin * 2) / canvas.width, (pane.height - margin * 2) / canvas.height) || 1,
  );
  return { zoom, x: canvas.width / 2 - pane.width / 2 / zoom, y: canvas.height / 2 - pane.height / 2 / zoom };
}

/** 100% around the pane's centre. */
export const actualSize = (v: View, pane: { width: number; height: number }) =>
  zoomAt(v, { x: pane.width / 2, y: pane.height / 2 }, 1);

/** For checks that the matrix and the helpers agree. */
export const screenToCanvasMatrix = (v: View) => invert(viewMatrix(v))!;
