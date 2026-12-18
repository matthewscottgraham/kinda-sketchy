// Turns a project's files back into a project. It reads as much as it can and lists what it could not.
import type { Canvas, DocumentState, Group, Id, Layer, Palette, SceneObject } from "../types";
import type { ProjectFiles } from "./changes";
import { FORMAT_VERSION, migrate } from "./migrate";
import { canvasPath, layerPath, palettePath, parsePalettePath, parsePath, PROJECT_FILE } from "./paths";
import { canvasFrom, isRecord, objectFrom, paletteFrom, projectFrom, ShapeError, type Json } from "./shapes";
import { writeProject, type Layout, type WrittenProject } from "./write";

export interface Problem {
  file: string;
  line?: number;
  message: string;
}

export interface ReadProject {
  state: DocumentState;
  /** What the files on disk stand for. Comparing with this says what a save has to change. */
  saved: WrittenProject;
  /** Not empty means something could not be read. Saving would lose it, so the project must be read-only. */
  problems: Problem[];
  /** Made by a newer version of the app, so it must be read-only. */
  newer: boolean;
}

const CONFLICT = /^(<{7}|={7}|>{7})( |$)/m;

function parse(text: string): Json {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ShapeError(CONFLICT.test(text) ? "has a Git merge conflict to resolve" : "is not valid JSON");
  }
  if (!isRecord(json)) throw new ShapeError("is not valid");
  return json;
}

/** Puts objects back into their groups. A group's line always comes before the lines inside it. */
function readObjects(text: string, report: (line: number, message: string) => void, ids: Set<Id>): SceneObject[] {
  const top: SceneObject[] = [];
  const groups = new Map<Id, SceneObject[]>();
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    try {
      const json = parse(line);
      const object = objectFrom(json);
      if (ids.has(object.id)) throw new ShapeError(`repeats the ID ${object.id}`);
      const list = json.in === undefined ? top : groups.get(json.in as Id);
      if (!list) throw new ShapeError("is in a group that is not here");
      ids.add(object.id);
      if (object.type === "group") {
        const children: SceneObject[] = [];
        groups.set(object.id, children);
        list.push({ ...object, children } satisfies Group);
      } else list.push(object);
    } catch (error) {
      if (!(error instanceof ShapeError)) throw error;
      report(i + 1, error.message);
    }
  });
  return top;
}

/** The folder or file name in use for each ID. Two for one ID usually means a bad merge. */
function findStems(files: ProjectFiles, report: (file: string, message: string) => void) {
  const stems = new Map<Id, string>();
  for (const path of files.keys()) {
    const p = parsePath(path);
    const palette = parsePalettePath(path);
    const pairs = p
      ? [[p.canvasId, p.canvas] as const, ...(p.layerId ? [[p.layerId, p.layer!] as const] : [])]
      : palette
        ? [[palette.id, palette.stem] as const]
        : [];
    for (const [id, stem] of pairs) {
      const known = stems.get(id);
      if (known === undefined) stems.set(id, stem);
      else if (known !== stem) report(path, `has the same ID as ${known}`);
    }
  }
  return stems;
}

/**
 * What to compare with so that the next save replaces the folder's version with this project.
 * Files that are not a canvas or a layer are left alone.
 */
export function replaceFrom(disk: ProjectFiles, layout: Layout): WrittenProject {
  const stems = findStems(disk, () => {});
  return {
    files: new Map([...disk].filter(([path]) => path === PROJECT_FILE || parsePath(path) || parsePalettePath(path))),
    layout: new Map([...layout].map(([id, entry]) => [id, { ...entry, stem: stems.get(id) ?? entry.stem }])),
  };
}

/** Throws with a message for the user when there is no project to show at all. */
export function readProject(disk: ProjectFiles): ReadProject {
  const root = disk.get(PROJECT_FILE);
  if (root === undefined) throw new Error("This folder is not a Kinda Sketchy project. It has no project.json.");
  const explain = <T>(file: string, read: () => T): T => {
    try {
      return read();
    } catch (error) {
      throw error instanceof ShapeError ? new Error(`${file}: ${error.message}`) : error;
    }
  };

  const version = explain(PROJECT_FILE, () => parse(root)).version;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1)
    throw new Error(`${PROJECT_FILE}: "version" is missing or not valid`);
  const newer = version > FORMAT_VERSION;
  const files = newer ? disk : migrate(disk, version);
  const { paletteIds, ...project } = explain(PROJECT_FILE, () => projectFrom(parse(files.get(PROJECT_FILE)!)));

  const problems: Problem[] = [];
  const stems = findStems(files, (file, message) => problems.push({ file, message }));
  const layout = new Map<Id, { name: string; stem: string }>();
  const canvases: Record<Id, Canvas> = {};
  const seen = new Set<Id>();

  const readCanvas = (id: Id, name: string): Canvas | null => {
    const folder = stems.get(id);
    const file = folder ? canvasPath(folder) : `canvases/${name}`;
    const fail = (message: string) => (problems.push({ file, message }), null);
    const text = folder && files.get(file);
    if (!text) return fail("is listed in the project but missing");
    if (seen.has(id)) return fail("is listed twice");
    seen.add(id);
    try {
      const canvas = canvasFrom(parse(text));
      if (canvas.id !== id) return fail("has an ID that does not match its folder");
      layout.set(id, { name, stem: folder });
      const ids = new Set<Id>();
      const layers = canvas.layers.map((layer): Layer => {
        const stem = stems.get(layer.id);
        const path = layerPath(folder, stem ?? layer.id);
        const objects = stem && files.get(path);
        if (seen.has(layer.id)) problems.push({ file, message: `repeats the layer ${layer.name}` });
        seen.add(layer.id);
        if (stem === undefined || objects === undefined) {
          problems.push({ file: path, message: "is a layer file that is missing" });
          return layer;
        }
        layout.set(layer.id, { name: layer.name, stem });
        return {
          ...layer,
          objects: readObjects(objects, (line, message) => problems.push({ file: path, line, message }), ids),
        };
      });
      return { ...canvas, layers };
    } catch (error) {
      if (error instanceof ShapeError) return fail(error.message);
      throw error;
    }
  };

  const listed = project.canvases.filter(({ id, name }) => {
    const canvas = readCanvas(id, name);
    if (canvas) canvases[id] = canvas;
    return canvas;
  });
  const palettes = paletteIds.flatMap((id): Palette[] => {
    const stem = stems.get(id);
    const file = stem ? palettePath(stem) : `palettes/${id}`;
    const text = stem && files.get(file);
    if (!text) return (problems.push({ file, message: "is listed in the project but missing" }), []);
    if (seen.has(id)) return (problems.push({ file, message: "is listed twice" }), []);
    seen.add(id);
    try {
      const palette = paletteFrom(parse(text));
      if (palette.id !== id) return (problems.push({ file, message: "has an ID that does not match its name" }), []);
      layout.set(id, { name: palette.name, stem });
      return [palette];
    } catch (error) {
      if (error instanceof ShapeError) return (problems.push({ file, message: error.message }), []);
      throw error;
    }
  });
  const state = { project: { ...project, canvases: listed, palettes }, canvases };
  const written = writeProject(state, layout);
  // After a migration every file counts as it was, so that the next save writes the new form of each.
  return { state, saved: files === disk ? written : { ...written, files: disk }, problems, newer };
}
