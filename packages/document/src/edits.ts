// The changes that can be made to a project and to a canvas.
import type { Draft } from "immer";
import type { Edit } from "./history";
import { multiply, translation, type Matrix } from "@kinda-sketchy/geometry";
import { SHAPE_NAMES } from "./create";
import type {
  Canvas,
  CanvasEntry,
  ExportSettings,
  Group,
  Guide,
  Id,
  KnownObject,
  Layer,
  Palette,
  Project,
  Region,
  SceneObject,
} from "./types";

const find = <T extends { id: Id }>(list: T[], id: Id): T => {
  const item = list.find((x) => x.id === id);
  if (!item) throw new Error(`Nothing here has the ID ${id}`);
  return item;
};
const cutOut = <T extends { id: Id }>(list: T[], id: Id) => list.splice(list.indexOf(find(list, id)), 1)[0]!;

export const renameProject = (name: string): Edit<Project> => ({
  label: "Rename Project",
  change: (p) => void (p.name = name),
});
export const listCanvas = (entry: CanvasEntry): Edit<Project> => ({
  label: "Add Canvas",
  change: (p) => void p.canvases.push(entry as Draft<CanvasEntry>),
});
export const renameCanvas = (id: Id, name: string): Edit<Project> => ({
  label: "Rename Canvas",
  change: (p) => void (find(p.canvases, id).name = name),
});
export const moveCanvas = (id: Id, to: number): Edit<Project> => ({
  label: "Move Canvas",
  change: (p) => {
    const from = p.canvases.findIndex((c) => c.id === id);
    if (from !== to) p.canvases.splice(to, 0, cutOut(p.canvases, id));
  },
});
export const deleteCanvas = (id: Id): Edit<Project> => ({
  label: "Delete Canvas",
  change: (p) => void cutOut(p.canvases, id),
});

/** Adds a layer at a place in the list, or on top. */
export const addLayer = (layer: Layer, at?: number): Edit<Canvas> => ({
  label: "Add Layer",
  change: (c) => void c.layers.splice(at ?? c.layers.length, 0, layer as Draft<Layer>),
});
const ADD_LABELS: Partial<Record<SceneObject["type"], string>> = {
  stroke: "Draw Stroke",
  ...Object.fromEntries(Object.entries(SHAPE_NAMES).map(([type, name]) => [type, `Draw ${name}`])),
};

export const addObject = (layerId: Id, object: SceneObject): Edit<Canvas> => ({
  label: ADD_LABELS[object.type] ?? "Add Object",
  change: (c) => void find(c.layers, layerId).objects.push(object as Draft<SceneObject>),
});

type DraftList = Draft<SceneObject>[];

/** The list an object is in, wherever it is in the canvas. */
function home(c: Draft<Canvas>, id: Id): { list: DraftList; index: number } {
  const search = (list: DraftList): { list: DraftList; index: number } | null => {
    for (const [index, o] of list.entries()) {
      if (o.id === id) return { list, index };
      if (o.type === "group") {
        const found = search(o.children as DraftList);
        if (found) return found;
      }
    }
    return null;
  };
  for (const layer of c.layers) {
    const found = search(layer.objects as DraftList);
    if (found) return found;
  }
  throw new Error(`Nothing here has the ID ${id}`);
}
const objectAt = (c: Draft<Canvas>, id: Id) => {
  const { list, index } = home(c, id);
  return list[index]!;
};
const known = (o: Draft<SceneObject>) => {
  if (o.type === "unknown") throw new Error("Objects from a newer version cannot be changed");
  return o as Draft<KnownObject>;
};

/** Changes one object's own fields. Edits in a row with the same gesture become one undo step. */
export const changeObject = (label: string, id: Id, change: (o: Draft<KnownObject>) => void): Edit<Canvas> => ({
  label,
  change: (c) => change(known(objectAt(c, id))),
});

/** Moves objects by a distance on the canvas. `parents` turns canvas distances into each object's own. */
export const moveObjects = (moves: readonly { id: Id; parent: Matrix }[], dx: number, dy: number): Edit<Canvas> => ({
  label: "Move",
  change: (c) => {
    for (const { id, parent } of moves) {
      const o = known(objectAt(c, id));
      // A distance in the parent's space: undo the parent's scale and rotation, not its position.
      const [a, b, cc, d] = parent;
      const det = a * d - b * cc || 1;
      const local = translation((d * dx - cc * dy) / det, (a * dy - b * dx) / det);
      o.transform = multiply(local, o.transform as Matrix) as Draft<Matrix>;
    }
  },
});

/** Gives objects new transforms, such as after scaling or turning them. */
export const setTransforms = (label: string, changes: readonly { id: Id; transform: Matrix }[]): Edit<Canvas> => ({
  label,
  change: (c) => {
    for (const { id, transform } of changes) known(objectAt(c, id)).transform = transform as Draft<Matrix>;
  },
});

/** Puts a different object in an object's place, such as a shape turned into points. */
export const replaceObject = (label: string, object: KnownObject): Edit<Canvas> => ({
  label,
  change: (c) => {
    const { list, index } = home(c, object.id);
    list[index] = object as Draft<SceneObject>;
  },
});

/** Puts any number of objects where one was, such as the pieces of a cut stroke. None deletes it. */
export const replaceWith = (label: string, id: Id, pieces: readonly SceneObject[]): Edit<Canvas> => ({
  label,
  change: (c) => {
    const { list, index } = home(c, id);
    list.splice(index, 1, ...(pieces as Draft<SceneObject>[]));
  },
});

/** Puts each copy just above the object it was copied from. */
export const addAbove = (label: string, copies: readonly { above: Id; object: SceneObject }[]): Edit<Canvas> => ({
  label,
  change: (c) => {
    for (const { above, object } of copies) {
      const { list, index } = home(c, above);
      list.splice(index + 1, 0, object as Draft<SceneObject>);
    }
  },
});

/** Adds objects on top of a layer. */
export const addObjects = (label: string, layerId: Id, objects: readonly SceneObject[]): Edit<Canvas> => ({
  label,
  change: (c) => void find(c.layers, layerId).objects.push(...(objects as Draft<SceneObject>[])),
});

export const deleteObjects = (ids: readonly Id[]): Edit<Canvas> => ({
  label: "Delete",
  change: (c) => {
    for (const id of ids) {
      const { list, index } = home(c, id);
      list.splice(index, 1);
    }
  },
});

/** Moves an object up or down among the objects beside it. Later objects are drawn on top. */
export const reorderObject = (id: Id, where: "forward" | "backward" | "front" | "back"): Edit<Canvas> => ({
  label: { forward: "Bring Forward", backward: "Send Backward", front: "Bring to Front", back: "Send to Back" }[where],
  change: (c) => {
    const { list, index } = home(c, id);
    const to = { forward: index + 1, backward: index - 1, front: list.length - 1, back: 0 }[where];
    if (to < 0 || to >= list.length || to === index) return;
    list.splice(to, 0, list.splice(index, 1)[0]!);
  },
});

/** Puts objects that sit side by side into a new group, where the topmost of them was. */
export const groupObjects = (ids: readonly Id[], group: Omit<Group, "children">): Edit<Canvas> => ({
  label: "Group",
  change: (c) => {
    const places = ids.map((id) => home(c, id));
    const list = places[0]!.list;
    if (places.some((p) => p.list !== list)) throw new Error("Only objects in the same group or layer can be grouped");
    const indexes = places.map((p) => p.index).sort((a, b) => a - b);
    const children = indexes.map((i) => list[i]!);
    const top = indexes.at(-1)!;
    for (const i of [...indexes].reverse()) list.splice(i, 1);
    // The top one's place, less the ones removed from below it.
    list.splice(top - (indexes.length - 1), 0, { ...group, children } as Draft<Group>);
  },
});

/** Puts a group's objects back where the group was, keeping where they are on the canvas. */
export const ungroup = (id: Id): Edit<Canvas> => ({
  label: "Ungroup",
  change: (c) => {
    const { list, index } = home(c, id);
    const g = list[index]!;
    if (g.type !== "group") return;
    const children = (g.children as DraftList).map((child) => {
      if (child.type === "unknown") return child;
      child.transform = multiply(g.transform as Matrix, child.transform as Matrix) as Draft<Matrix>;
      child.opacity *= g.opacity;
      return child;
    });
    list.splice(index, 1, ...children);
  },
});

export const changeLayer = (label: string, id: Id, change: (l: Draft<Layer>) => void): Edit<Canvas> => ({
  label,
  change: (c) => change(find(c.layers, id)),
});

export const deleteLayer = (id: Id): Edit<Canvas> => ({
  label: "Delete Layer",
  change: (c) => void cutOut(c.layers, id),
});

export const moveLayer = (id: Id, to: number): Edit<Canvas> => ({
  label: "Move Layer",
  change: (c) => {
    if (to >= 0 && to < c.layers.length) c.layers.splice(to, 0, cutOut(c.layers, id));
  },
});

export const setBackground = (background: string | null): Edit<Canvas> => ({
  label: "Change Background",
  change: (c) => void (c.background = background),
});

export const addGuide = (guide: Guide): Edit<Canvas> => ({
  label: "Add Guide",
  change: (c) => void c.guides.push(guide),
});

export const moveGuide = (id: Id, at: number): Edit<Canvas> => ({
  label: "Move Guide",
  change: (c) => void (find(c.guides, id).at = at),
});

export const deleteGuides = (ids: readonly Id[]): Edit<Canvas> => ({
  label: ids.length === 1 ? "Delete Guide" : "Delete Guides",
  change: (c) => {
    c.guides = c.guides.filter((g) => !ids.includes(g.id));
  },
});

export const addRegion = (region: Region, at?: number): Edit<Canvas> => ({
  label: "Add Region",
  change: (c) => void c.regions.splice(at ?? c.regions.length, 0, region as Draft<Region>),
});

/** Any change to one region: its box, name, pivot, scope or switches. */
export const changeRegion = (label: string, id: Id, change: (r: Draft<Region>) => void): Edit<Canvas> => ({
  label,
  change: (c) => change(find(c.regions, id)),
});

export const deleteRegions = (ids: readonly Id[]): Edit<Canvas> => ({
  label: ids.length === 1 ? "Delete Region" : "Delete Regions",
  change: (c) => {
    c.regions = c.regions.filter((r) => !ids.includes(r.id));
  },
});

export const moveRegion = (id: Id, to: number): Edit<Canvas> => ({
  label: "Move Region",
  change: (c) => {
    if (to >= 0 && to < c.regions.length) c.regions.splice(to, 0, cutOut(c.regions, id));
  },
});

export const setExportSettings = (settings: ExportSettings): Edit<Canvas> => ({
  label: "Change Export Settings",
  change: (c) => void (c.export = settings),
});

export const addPalette = (palette: Palette, at?: number): Edit<Project> => ({
  label: "Add Palette",
  change: (p) => void p.palettes.splice(at ?? p.palettes.length, 0, palette as Draft<Palette>),
});

export const deletePalette = (id: Id): Edit<Project> => ({
  label: "Delete Palette",
  change: (p) => void (p.palettes = p.palettes.filter((x) => x.id !== id)),
});

/** Any change to one palette: its name, groups or swatches. */
export const changePalette = (label: string, id: Id, change: (p: Draft<Palette>) => void): Edit<Project> => ({
  label,
  change: (p) => {
    const palette = p.palettes.find((x) => x.id === id);
    if (palette) change(palette);
  },
});
