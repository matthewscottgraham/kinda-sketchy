// The changes that can be made to a project and to a canvas.
import { isDraft, original, type Draft } from "immer";
import type { Edit } from "./history";
import { IDENTITY, multiply, translation, type Matrix } from "@kinda-sketchy/geometry";
import { recolourLayer, recolourObject } from "./colours";
import { SHAPE_NAMES } from "./create";
import { spotsIn } from "./lookup";
import { clearMirrors } from "./mirror";
import type {
  Canvas,
  CanvasEntry,
  CanvasGroup,
  ExportSettings,
  Group,
  Guide,
  Id,
  KnownObject,
  Layer,
  Palette,
  Perspective,
  Project,
  Region,
  SceneObject,
  Symmetry,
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

/** Where a group's canvases end, so one moved into it lands beside the rest. */
const endOfGroup = (list: CanvasEntry[], group: Id | undefined) => {
  const last = list.map((c) => c.group).lastIndexOf(group);
  return last < 0 ? list.length : last + 1;
};

export const addGroup = (group: CanvasGroup, at?: number): Edit<Project> => ({
  label: "Add Group",
  change: (p) => void p.groups.splice(at ?? p.groups.length, 0, group as Draft<CanvasGroup>),
});
export const renameGroup = (id: Id, name: string): Edit<Project> => ({
  label: "Rename Group",
  change: (p) => void (find(p.groups, id).name = name),
});
export const moveGroup = (id: Id, to: number): Edit<Project> => ({
  label: "Move Group",
  change: (p) => {
    const from = p.groups.findIndex((g) => g.id === id);
    if (from !== to) p.groups.splice(to, 0, cutOut(p.groups, id));
  },
});
/** The group goes. Its canvases stay, in no group, in the order they were in. */
export const deleteGroup = (id: Id): Edit<Project> => ({
  label: "Delete Group",
  change: (p) => {
    cutOut(p.groups, id);
    for (const c of p.canvases) if (c.group === id) delete c.group;
  },
});
/**
 * Puts a canvas in a group, or in none, and at a place in it: before the canvas `before`, or last in the group when
 * that is null. The list stays in the order the canvas list shows, so one place covers both.
 */
const place = (p: Draft<Project>, id: Id, before: Id | null, group: Id | undefined) => {
  const entry = find(p.canvases, id);
  if (group === undefined) delete entry.group;
  else entry.group = group;
  const moved = cutOut(p.canvases, id);
  const at = before === null ? endOfGroup(p.canvases, group) : p.canvases.findIndex((c) => c.id === before);
  p.canvases.splice(at < 0 ? p.canvases.length : at, 0, moved);
};

export const placeCanvas = (id: Id, before: Id | null, group: Id | undefined): Edit<Project> => ({
  label: "Move Canvas",
  change: (p) => place(p, id, before, group),
});
/** Moves a canvas into a group, or out of every group, and sets it beside that group's other canvases. */
export const setCanvasGroup = (id: Id, group: Id | undefined): Edit<Project> => ({
  label: group === undefined ? "Remove from Group" : "Move Canvas to Group",
  change: (p) => {
    if (find(p.canvases, id).group !== group) place(p, id, null, group);
  },
});

/** Adds a layer at a place in the list, or on top. */
export const addLayer = (layer: Layer, at?: number): Edit<Canvas> => ({
  label: "Add Layer",
  change: (c) => void c.layers.splice(at ?? c.layers.length, 0, layer as Draft<Layer>),
});
/** What adding each type of object is called in the undo list. The same wording however many copies arrive. */
export const ADD_LABELS: Partial<Record<SceneObject["type"], string>> = {
  stroke: "Draw Stroke",
  ...Object.fromEntries(Object.entries(SHAPE_NAMES).map(([type, name]) => [type, `Draw ${name}`])),
};

/** A frame's own group in a layer, which new artwork goes into while that frame is shown. */
export interface FramePlace {
  readonly region: Id;
  /** The frame's group in the layer, or the ID for one made when the first object goes in. */
  readonly group: Id;
  readonly name: string;
}
/** Where new artwork goes: on top of a layer, or into the frame being drawn. */
export interface Placement {
  readonly id: Id;
  readonly frame?: FramePlace;
}

/** The list new objects go into, making the frame's group, and adding it to the frame, if it is not there yet. */
export function placeList(c: Draft<Canvas>, place: Id | Placement): DraftList {
  const { id, frame } = typeof place === "string" ? { id: place, frame: undefined } : place;
  const layer = find(c.layers, id);
  if (!frame) return layer.objects as DraftList;
  const found = layer.objects.find((o) => o.id === frame.group);
  if (found?.type === "group") return found.children as DraftList;
  const group: Group = {
    type: "group",
    id: frame.group,
    name: frame.name,
    transform: IDENTITY,
    opacity: 1,
    visible: true,
    locked: false,
    children: [],
  };
  layer.objects.push(group as Draft<Group>);
  const region = c.regions.find((r) => r.id === frame.region);
  if (region) region.scope = [...(region.scope ?? []), group.id];
  return (layer.objects.at(-1) as Draft<Group>).children as DraftList;
}

export const addObject = (place: Id | Placement, object: SceneObject): Edit<Canvas> => ({
  label: ADD_LABELS[object.type] ?? "Add Object",
  change: (c) => void placeList(c, place).push(object as Draft<SceneObject>),
});

type DraftList = Draft<SceneObject>[];

/** Where an object was before the edit began, if it is still there. Most edits touch each object once. */
function homeBefore(c: Draft<Canvas>, id: Id): { list: DraftList; index: number } | null {
  const before = isDraft(c) ? (original(c) as Canvas | undefined) : undefined;
  for (const [i, layer] of (before?.layers ?? []).entries()) {
    const path = spotsIn(layer.objects).get(id)?.path;
    if (!path) continue;
    let list = c.layers[i]?.objects as DraftList | undefined;
    for (const at of path.slice(0, -1)) {
      const group: Draft<SceneObject> | undefined = list?.[at];
      list = group?.type === "group" ? (group.children as DraftList) : undefined;
    }
    const index = path.at(-1)!;
    return list?.[index]?.id === id ? { list, index } : null;
  }
  return null;
}

/** The list an object is in, wherever it is in the canvas. */
function home(c: Draft<Canvas>, id: Id): { list: DraftList; index: number } {
  const quick = homeBefore(c, id);
  if (quick) return quick;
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
/** The list an object is in, and where, inside an edit. */
export const objectHome = home;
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
export const addObjects = (label: string, place: Id | Placement, objects: readonly SceneObject[]): Edit<Canvas> => ({
  label,
  change: (c) => void placeList(c, place).push(...(objects as Draft<SceneObject>[])),
});

/** Swaps colours through a canvas, or through the objects named. One step in the history. */
export const recolour = (to: ReadonlyMap<string, string>, ids?: readonly Id[]): Edit<Canvas> => ({
  label: "Remap Colours",
  change: (c) => {
    if (!ids) {
      for (const layer of c.layers) recolourLayer(layer as Layer, to);
      return;
    }
    for (const id of ids) recolourObject(known(objectAt(c, id)), to);
  },
});

export const deleteObjects = (ids: readonly Id[]): Edit<Canvas> => ({
  label: "Delete",
  change: (c) => {
    // All found first, then each list is closed up once, however many objects leave it.
    const lists = new Map<DraftList, Set<number>>();
    for (const id of ids) {
      const { list, index } = home(c, id);
      lists.set(list, (lists.get(list) ?? new Set()).add(index));
    }
    for (const [list, gone] of lists) {
      let to = [...gone].reduce((a, b) => Math.min(a, b));
      for (let from = to; from < list.length; from++) if (!gone.has(from)) list[to++] = list[from]!;
      list.length = to;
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

/**
 * Puts an object at a place among the objects beside it, for dragging a row in the layers panel.
 * The place is counted in its own list, bottom first, as the document holds it.
 */
export const moveObject = (id: Id, to: number): Edit<Canvas> => ({
  label: "Move Object",
  change: (c) => {
    const { list, index } = home(c, id);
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

/** The canvas's size in pixels. Artwork, guides and regions keep the places they have, so nothing moves under it. */
export const resizeCanvas = (width: number, height: number): Edit<Canvas> => ({
  label: "Resize Canvas",
  change: (c) => void ((c.width = width), (c.height = height)),
});

export const addGuide = (guide: Guide): Edit<Canvas> => ({
  label: "Add Guide",
  change: (c) => void c.guides.push(guide),
});

export const moveGuide = (id: Id, at: number): Edit<Canvas> => ({
  label: "Move Guide",
  change: (c) => void (find(c.guides, id).at = at),
});

/** Leans a guide, keeping where it crosses the edge it is measured from. */
export const turnGuide = (id: Id, angle: number): Edit<Canvas> => ({
  label: "Turn Guide",
  change: (c) => {
    const guide = find(c.guides, id);
    if (angle) guide.angle = angle;
    else delete guide.angle;
  },
});

export const deleteGuides = (ids: readonly Id[]): Edit<Canvas> => ({
  label: ids.length === 1 ? "Delete Guide" : "Delete Guides",
  change: (c) => {
    c.guides = c.guides.filter((g) => !ids.includes(g.id));
  },
});

/** Gives the canvas a perspective, replaces the one it has, or takes it away. */
export const setPerspective = (perspective: Perspective | null): Edit<Canvas> => ({
  label: perspective ? "Perspective" : "Clear Perspective",
  change: (c) => void (c.perspective = perspective as Draft<Perspective> | null),
});

/**
 * Moves one vanishing point. A point sitting on the horizon stays on it and carries the horizon with it,
 * so the other points on the horizon follow.
 */
export const movePerspectivePoint = (id: Id, x: number, y: number): Edit<Canvas> => ({
  label: "Move Vanishing Point",
  change: (c) => {
    const p = c.perspective;
    if (!p) return;
    const point = p.points.find((v) => v.id === id);
    if (!point) return;
    point.x = x;
    if (point.y === undefined) p.horizon = y;
    else point.y = y;
  },
});

export const moveHorizon = (at: number): Edit<Canvas> => ({
  label: "Move Horizon",
  change: (c) => void (c.perspective && (c.perspective.horizon = at)),
});

/** Gives the canvas symmetry, changes it, or takes it away. Copies made with the old one stop following it. */
export const setSymmetry = (symmetry: Symmetry | null): Edit<Canvas> => ({
  label: symmetry ? "Symmetry" : "Clear Symmetry",
  change: (c) => {
    c.symmetry = symmetry as Draft<Symmetry> | null;
    clearMirrors(c);
  },
});

export const moveSymmetry = (x: number, y: number): Edit<Canvas> => ({
  label: "Move Symmetry",
  change: (c) => {
    if (!c.symmetry) return;
    c.symmetry.x = x;
    c.symmetry.y = y;
    clearMirrors(c);
  },
});

export const setRays = (rays: number): Edit<Canvas> => ({
  label: "Perspective Lines",
  change: (c) => void (c.perspective && (c.perspective.rays = rays)),
});

/** Any change to how a perspective is drawn and used: its opacity, its snapping or its lock. */
export const changePerspective = (label: string, change: (p: Draft<Perspective>) => void): Edit<Canvas> => ({
  label,
  change: (c) => void (c.perspective && change(c.perspective)),
});

/** The colour one vanishing point's lines are drawn in. */
export const setVanishingColour = (id: Id, colour: string): Edit<Canvas> => ({
  label: "Vanishing Point Colour",
  change: (c) => {
    const point = c.perspective?.points.find((v) => v.id === id);
    if (point) point.colour = colour;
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
    // A frame cannot show a region that is gone.
    for (const s of c.sequences) s.frames = s.frames.filter((f) => !ids.includes(f.region));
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
  change: (c) => void (c.export = settings as Draft<ExportSettings>),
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
