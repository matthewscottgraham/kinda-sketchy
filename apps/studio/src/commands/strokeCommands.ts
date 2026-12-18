// Commands for strokes that are already drawn, and for the brush and eraser size.
import { ringsToOutlines, simplifyStroke, smoothStroke, strokeOutline } from "@kinda-sketchy/brushes";
import {
  findObject,
  newId,
  replaceObject,
  replaceWith,
  type Canvas,
  type Edit,
  type PathShape,
  type Stroke,
} from "@kinda-sketchy/document";
import { mergeOutline } from "@kinda-sketchy/render";
import type { CanvasKit } from "canvaskit-wasm";
import type { StoreApi } from "zustand/vanilla";
import type { Brushes } from "../canvas/brushes";
import type { Editing } from "../canvas/editing";
import type { Workspace } from "../project/workspace";
import type { View } from "../view";
import { createCanvasFocus } from "./canvasFocus";
import type { Command } from "./commands";

/** Each press of the size keys changes the size by this much. */
const SIZE_STEP = 1.25;

/** A stroke turned into filled outlines that look the same. Loops leave holes. */
export function strokeToOutlines(kit: CanvasKit, stroke: Stroke): PathShape[] {
  const outlines = ringsToOutlines(mergeOutline(kit, strokeOutline(stroke)));
  return outlines.map(({ nodes, holes }, i) => ({
    type: "path",
    id: i ? newId() : stroke.id,
    ...(stroke.name ? { name: stroke.name } : {}),
    transform: stroke.transform,
    opacity: stroke.opacity * stroke.brush.opacity,
    visible: stroke.visible,
    locked: stroke.locked,
    fill: stroke.color,
    stroke: null,
    strokeWidth: 1,
    closed: true,
    nodes,
    holes,
  }));
}

export function strokeCommands(
  workspace: Workspace,
  view: StoreApi<View>,
  editing: Editing,
  brushes: Brushes,
  loadKit: () => Promise<CanvasKit>,
): Command[] {
  const { selected, edit } = createCanvasFocus(workspace, view, editing);

  /** The selected strokes, and the canvas they are on. */
  const strokes = () => {
    const f = selected();
    if (!f) return null;
    const list = f.selection
      .map((id) => findObject(f.canvas, id)?.object)
      .filter((o): o is Stroke => o?.type === "stroke");
    return list.length ? { f, list } : null;
  };

  const change = (id: string, title: string, fn: (s: Stroke) => Stroke): Command => ({
    id,
    title,
    group: "Stroke",
    isEnabled: () => !!strokes(),
    run: () => {
      const found = strokes()!;
      const edits = found.list.map((s) => replaceObject(title, fn(s)));
      edit({ label: title, change: (c) => edits.forEach((e) => e.change(c)) });
    },
  });

  const resize = (larger: boolean): Command => ({
    id: `brush.${larger ? "larger" : "smaller"}`,
    title: larger ? "Larger Brush" : "Smaller Brush",
    group: "Tools",
    shortcut: larger ? "]" : "[",
    repeats: true,
    isEnabled: () => ["brush", "eraser"].includes(editing.store.getState().tool),
    run: () => {
      const by = larger ? SIZE_STEP : 1 / SIZE_STEP;
      if (editing.store.getState().tool === "eraser")
        brushes.setEraser({ size: brushes.store.getState().eraser.size * by });
      else brushes.setSize(brushes.size() * by);
    },
  });

  return [
    change("stroke.smooth", "Smooth Strokes", smoothStroke),
    change("stroke.simplify", "Simplify Strokes", simplifyStroke),
    {
      id: "stroke.outline",
      title: "Convert to Outline",
      group: "Stroke",
      isEnabled: () => !!strokes(),
      run: () => {
        const found = strokes()!;
        void loadKit().then((kit) => {
          const edits: Edit<Canvas>[] = found.list.map((s) =>
            replaceWith("Convert to Outline", s.id, strokeToOutlines(kit, s)),
          );
          edit({ label: "Convert to Outline", change: (c) => edits.forEach((e) => e.change(c)) });
        });
      },
    },
    resize(false),
    resize(true),
  ];
}
