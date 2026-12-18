// Where each file goes. A name like giuseppe-walk--k3f9x2ab has a part for people and an ID the app trusts.

export const PROJECT_FILE = "project.json";
export const CANVAS_FILE = "canvas.json";

const MAX_NAME = 40;

/** A name that is safe in a file name on every system. */
export function slug(name: string): string {
  const plain = name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  return (
    plain
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, MAX_NAME)
      .replace(/^-+|-+$/g, "") || "untitled"
  );
}

export const stemOf = (name: string, id: string) => `${slug(name)}--${id}`;
export const canvasPath = (canvas: string) => `canvases/${canvas}/${CANVAS_FILE}`;
export const layerPath = (canvas: string, layer: string) => `canvases/${canvas}/layers/${layer}.jsonl`;

export const palettePath = (palette: string) => `palettes/${palette}.json`;

/** The palette a path names. */
export function parsePalettePath(path: string): { stem: string; id: string } | null {
  const stem = /^palettes\/([^/]+)\.json$/.exec(path)?.[1];
  const id = stem && idOf(stem);
  return id ? { stem, id } : null;
}

const idOf = (stem: string) => /--([a-z0-9]+)$/.exec(stem)?.[1];

/** The canvas folder a path is in, when it names that canvas or one of its layers. */
export function parsePath(path: string): { canvas: string; canvasId: string; layer?: string; layerId?: string } | null {
  const [, canvas, rest] = /^canvases\/([^/]+)\/(.+)$/.exec(path) ?? [];
  const canvasId = canvas && idOf(canvas);
  if (!canvasId || !rest) return null;
  if (rest === CANVAS_FILE) return { canvas, canvasId };
  const layer = /^layers\/([^/]+)\.jsonl$/.exec(rest)?.[1];
  const layerId = layer && idOf(layer);
  return layerId ? { canvas, canvasId, layer, layerId } : null;
}
