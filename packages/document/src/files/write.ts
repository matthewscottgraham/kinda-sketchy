// Turns a project into its files. The same project always gives the same bytes.
import type { Canvas, DocumentState, Id, Layer, SceneObject } from "../types";
import type { ProjectFiles } from "./changes";
import { FORMAT_VERSION } from "./migrate";
import { canvasPath, layerPath, palettePath, PROJECT_FILE, stemOf } from "./paths";
import { canvasTo, objectTo, paletteTo, projectTo, type Json } from "./shapes";

/**
 * The file name in use for each canvas and layer. It stays until the canvas or layer is renamed here,
 * so a folder someone renamed by hand is left as they named it.
 */
export type Layout = ReadonlyMap<Id, { name: string; stem: string }>;

export interface WrittenProject {
  files: ProjectFiles;
  layout: Layout;
}

/** Each field on its own line, and each item of a list on its own line, so changes are easy to read in Git. */
function format(json: Json): string {
  const lines = Object.entries(json)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => {
      const body =
        Array.isArray(value) && value.length
          ? `[\n${value.map((item) => `    ${JSON.stringify(item)}`).join(",\n")}\n  ]`
          : JSON.stringify(value);
      return `  ${JSON.stringify(name)}: ${body}`;
    });
  return `{\n${lines.join(",\n")}\n}\n`;
}

// Documents are never altered in place, so text made for an object stays right for as long as the object exists.
const lineCache = new WeakMap<SceneObject, { parent?: Id; line: string }>();
const layerCache = new WeakMap<Layer["objects"], string>();
const canvasCache = new WeakMap<Canvas, string>();

function objectLine(o: SceneObject, parent?: Id): string {
  const cached = lineCache.get(o);
  if (cached && cached.parent === parent) return cached.line;
  const line = `${JSON.stringify(objectTo(o, parent))}\n`;
  lineCache.set(o, { parent, line });
  return line;
}
const objectLines = (objects: readonly SceneObject[], parent?: Id): string =>
  objects.map((o) => objectLine(o, parent) + (o.type === "group" ? objectLines(o.children, o.id) : "")).join("");

function cached<K extends object>(cache: WeakMap<K, string>, key: K, make: () => string): string {
  const known = cache.get(key);
  if (known !== undefined) return known;
  const made = make();
  cache.set(key, made);
  return made;
}

export function writeProject({ project, canvases }: DocumentState, before: Layout = new Map()): WrittenProject {
  const files = new Map<string, string>();
  const layout = new Map<Id, { name: string; stem: string }>();
  const stem = (id: Id, name: string) => {
    const known = before.get(id);
    const fresh = stemOf(name, id);
    // Some disks treat Ink and ink as one name, so a change of case alone is not a new name.
    const same = known && (known.name === name || known.stem.toLowerCase() === fresh);
    const entry = { name, stem: same ? known.stem : fresh };
    layout.set(id, entry);
    return entry.stem;
  };

  files.set(PROJECT_FILE, format(projectTo(project, FORMAT_VERSION)));
  for (const palette of project.palettes)
    files.set(palettePath(stem(palette.id, palette.name)), format(paletteTo(palette)));
  for (const { id, name } of project.canvases) {
    const canvas = canvases[id];
    if (!canvas) throw new Error(`The project lists a canvas it does not have: ${name}`);
    const folder = stem(id, name);
    files.set(
      canvasPath(folder),
      cached(canvasCache, canvas, () => format(canvasTo(canvas))),
    );
    for (const layer of canvas.layers)
      files.set(
        layerPath(folder, stem(layer.id, layer.name)),
        cached(layerCache, layer.objects, () => objectLines(layer.objects)),
      );
  }
  return { files, layout };
}
