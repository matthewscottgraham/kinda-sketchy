// A document with one canvas and a tool context over it like the app's, for tests.
import { createCanvas, createDocument, createProject, type KnownObject } from "@kinda-sketchy/document";
import { PRESETS } from "@kinda-sketchy/brushes";
import type { Pointer, ToolContext } from "./tools";
import type { View } from "./view";

export /** A document with one canvas, and a tool context over it like the app's. */
function setup() {
  const doc = createDocument(createProject("Test"));
  const canvas = createCanvas(400, 300);
  doc.addCanvas(canvas, "One");
  let selection: readonly string[] = [];
  let points: readonly number[] = [];
  let view: View = { x: 0, y: 0, zoom: 2 };
  const told: string[] = [];
  const eraser = { mode: "cut" as "cut" | "object", size: 10 };
  const snap = { enabled: false, grid: null as number | null };
  const ctx: ToolContext = {
    canvas: () => doc.state.canvases[canvas.id]!,
    view: () => view,
    setView: (v) => (view = v),
    selection: () => selection,
    select: (ids) => (selection = ids),
    paneSize: () => ({ width: 800, height: 600 }),
    points: () => points,
    selectPoints: (ids) => (points = ids),
    snapping: () => snap,
    edit: (edit, gesture) => doc.editCanvas(canvas.id, edit, gesture),
    targetLayer: () => ({ id: doc.state.canvases[canvas.id]!.layers[0]!.id }),
    style: () => ({ fill: "#336699", stroke: null, strokeWidth: 2, sides: 6 }),
    brush: () => ({ settings: PRESETS[0]!.settings, color: "#222222", smoothing: 0.4 }),
    eraser: () => eraser,
    tell: (m) => told.push(m),
  };
  const objects = () => ctx.canvas().layers[0]!.objects as KnownObject[];
  return { doc, ctx, objects, told, snap, eraser, id: canvas.id, view: () => view };
}

export const at = (x: number, y: number, keys: Partial<Pointer> = {}): Pointer => ({
  screen: { x, y },
  shift: false,
  alt: false,
  mod: false,
  clicks: 1,
  pressure: 0.5,
  pen: false,
  time: 0,
  ...keys,
});
