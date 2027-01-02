// A document with one canvas and a tool context over it like the app's, for tests.
import {
  createCanvas,
  createDocument,
  createProject,
  findObject,
  type KnownObject,
  type TextBox,
} from "@kinda-sketchy/document";
import { layoutText } from "@kinda-sketchy/text";
import { fakeFace } from "@kinda-sketchy/text/testing";
import { PRESETS } from "@kinda-sketchy/brushes";
import { bucketFill } from "@kinda-sketchy/fill";
import type { GradientChoice } from "./gradient";
import type { Typing } from "./text";
import type { Pointer, ToolContext } from "./tools";
import type { View } from "./view";

export /** A document with one canvas, and a tool context over it like the app's. */
function setup() {
  const doc = createDocument(createProject("Test"));
  const canvas = createCanvas(400, 300);
  doc.addCanvas(canvas, "One");
  let selection: readonly string[] = [];
  let points: readonly number[] = [];
  let region: string | null = null;
  let view: View = { x: 0, y: 0, zoom: 2 };
  const told: string[] = [];
  const eraser = { mode: "cut" as "cut" | "object", size: 10 };
  const nudge = { size: 20, strength: 1 };
  const gradient: GradientChoice = {
    kind: "linear",
    stops: [
      { at: 0, colour: "#ff0000" },
      { at: 1, colour: "#0000ff" },
    ],
  };
  const snap = { enabled: false, grid: null as number | null, guides: true };
  const guides = { perspective: true, locked: false };
  /** What the eyedropper finds anywhere on the canvas, and what it picked. */
  const sample = { colour: "#aa5500" as string | null };
  const picked: { colour: string; use: "fill" | "outline" }[] = [];
  let typing: Typing | null = null;
  const text = {
    font: { family: "Test", weight: 400, italic: false },
    size: 10,
    lineHeight: 1,
    letterSpacing: 0,
    align: "left" as const,
  };
  /** Letters of fixed widths, so a test can say where the caret should be. */
  const face = fakeFace();
  const ctx: ToolContext = {
    canvas: () => doc.state.canvases[canvas.id]!,
    view: () => view,
    setView: (v) => (view = v),
    selection: () => selection,
    select: (ids) => (selection = ids),
    paneSize: () => ({ width: 800, height: 600 }),
    points: () => points,
    selectPoints: (ids) => (points = ids),
    region: () => region,
    selectRegion: (id) => (region = id),
    snapping: () => snap,
    guides: () => guides,
    edit: (edit, gesture) => doc.editCanvas(canvas.id, edit, gesture),
    targetLayer: () => ({ id: doc.state.canvases[canvas.id]!.layers[0]!.id }),
    style: () => ({ fill: "#336699", stroke: null, strokeWidth: 2, sides: 6 }),
    brush: () => ({ settings: PRESETS[0]!.settings, color: "#222222", smoothing: 0.4 }),
    eraser: () => eraser,
    nudge: () => nudge,
    gradient: () => gradient,
    tell: (m) => told.push(m),
    untell: () => void told.push(""),
    colourAt: () => sample.colour,
    fillGap: () => 24,
    runFill: async (lines, click, gap) => bucketFill(lines, click, { gap }),
    pickColour: (colour, use) => picked.push({ colour, use }),
    textStyle: () => text,
    typing: () => typing,
    setTyping: (next) => (typing = next),
    findObject: (id) => findObject(ctx.canvas(), id)?.object ?? null,
    layoutText: (o: TextBox) =>
      layoutText(face, o.text, {
        size: o.size,
        lineHeight: o.lineHeight,
        letterSpacing: o.letterSpacing,
        align: o.align,
        width: o.width,
      }),
  };
  const objects = () => ctx.canvas().layers[0]!.objects as KnownObject[];
  return {
    doc,
    ctx,
    objects,
    told,
    snap,
    eraser,
    nudge,
    sample,
    picked,
    gradient,
    id: canvas.id,
    view: () => view,
    typing: () => typing,
  };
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
