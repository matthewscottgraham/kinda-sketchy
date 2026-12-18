// Reference pictures: loading them for drawing, and placing new ones on the canvas.
import { addLayer, createLayer, newId, type Canvas, type Edit, type Reference } from "@kinda-sketchy/document";
import type { CanvasKit, Image } from "canvaskit-wasm";

export interface ReferencePictures {
  /** The picture for a file, or null while it loads or if it could not be read. Starts loading it if needed. */
  get(file: string): Image | null;
  /** Calls back when a picture finishes loading. Returns a function that stops it. */
  onLoad(listener: () => void): () => void;
  /** The size of a picture in pixels, loading it first. */
  size(file: string): Promise<{ width: number; height: number }>;
}

/** Files are named from their contents, so a picture loaded once stays right for as long as the app runs. */
export function createReferencePictures(
  read: (file: string) => Promise<Uint8Array>,
  loadKit: () => Promise<CanvasKit>,
): ReferencePictures {
  const loaded = new Map<string, Image | null>();
  const loading = new Map<string, Promise<Image | null>>();
  const listeners = new Set<() => void>();

  const load = (file: string) => {
    let pending = loading.get(file);
    if (!pending) {
      pending = Promise.all([loadKit(), read(file)])
        .then(([kit, data]) => kit.MakeImageFromEncoded(data))
        .catch(() => null)
        .then((image) => {
          loaded.set(file, image);
          listeners.forEach((l) => l());
          return image;
        });
      loading.set(file, pending);
    }
    return pending;
  };

  return {
    get(file) {
      if (loaded.has(file)) return loaded.get(file)!;
      void load(file);
      return null;
    },
    onLoad(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async size(file) {
      const image = await load(file);
      if (!image) throw new Error("That picture could not be read. It may be damaged.");
      return { width: image.width(), height: image.height() };
    },
  };
}

/** New references go in a layer of this name at the bottom, made if there is none. */
export const REFERENCE_LAYER = "References";

/**
 * Pictures placed in the middle of the canvas, shrunk to fit inside it, in the references layer. Returns the edit and
 * the new objects' IDs, so they can be selected.
 */
export function placeReferences(
  canvas: Canvas,
  pictures: readonly { file: string; name: string; width: number; height: number }[],
): { edit: Edit<Canvas>; ids: string[] } {
  const existing = canvas.layers.find((l) => l.name === REFERENCE_LAYER && !l.locked);
  const layer = existing ?? createLayer(REFERENCE_LAYER);
  const objects: Reference[] = pictures.map((p, i) => {
    const scale = Math.min(1, (canvas.width * 0.9) / p.width, (canvas.height * 0.9) / p.height);
    // A little apart, so pictures imported together do not hide each other exactly.
    const step = i * 24;
    return {
      type: "reference",
      id: newId(),
      name: p.name,
      transform: [
        scale,
        0,
        0,
        scale,
        (canvas.width - p.width * scale) / 2 + step,
        (canvas.height - p.height * scale) / 2 + step,
      ],
      opacity: 1,
      visible: true,
      locked: false,
      file: p.file,
      width: p.width,
      height: p.height,
    };
  });
  const edit: Edit<Canvas> = {
    label: pictures.length === 1 ? "Import Reference" : "Import References",
    change: (c) => {
      if (!existing) addLayer(layer, 0).change(c);
      c.layers.find((l) => l.id === layer.id)!.objects.push(...(objects as (typeof c.layers)[number]["objects"]));
    },
  };
  return { edit, ids: objects.map((o) => o.id) };
}
