// What a region draws: the whole canvas, or only the layers and groups it names.
import type { Canvas, Id, Layer, SceneObject } from "@kinda-sketchy/document";

/**
 * The canvas with only the named layers, groups and objects, and the groups they sit in. Named items are drawn even
 * when hidden, so frames can be hidden while you work; what is hidden inside them stays hidden. The background is
 * left out. Names that no longer exist are passed over.
 */
export function scopeCanvas(canvas: Canvas, ids: readonly Id[]): Canvas {
  const wanted = new Set(ids);
  const keep = (list: readonly SceneObject[]): SceneObject[] =>
    list.flatMap((o): SceneObject[] => {
      if (wanted.has(o.id)) return [{ ...o, visible: true } as SceneObject];
      if (o.type !== "group") return [];
      const children = keep(o.children);
      return children.length ? [{ ...o, visible: true, children }] : [];
    });
  const layers = canvas.layers.flatMap((l): Layer[] => {
    if (wanted.has(l.id)) return [{ ...l, visible: true }];
    const objects = keep(l.objects);
    return objects.length ? [{ ...l, visible: true, objects }] : [];
  });
  return { ...canvas, background: null, layers };
}

/** Whether anything a scope names is still in the canvas. */
export function scopeFinds(canvas: Canvas, ids: readonly Id[]): boolean {
  return scopeCanvas(canvas, ids).layers.length > 0;
}

/** One layer of a canvas, on its own and without the background. */
export const layerCanvas = (canvas: Canvas, layer: Layer): Canvas => ({ ...canvas, background: null, layers: [layer] });
