// Frames and sequences: what a frame shows, when it shows, and the edits the timeline makes.
import type { Draft } from "immer";
import type { Edit } from "./history";
import { createRegion } from "./create";
import { objectHome } from "./edits";
import { newId } from "./ids";
import { withNewIds } from "./paths";
import {
  DEFAULT_FPS,
  IDENTITY,
  type Canvas,
  type Group,
  type Id,
  type Region,
  type SceneObject,
  type Sequence,
} from "./types";

type Box = { x: number; y: number; width: number; height: number };

/**
 * "place" when every frame is drawn in the same spot, each region drawing only its frame's own groups.
 * "sheet" when frames sit side by side, each region drawing whatever is in its box.
 */
export type SequenceKind = "place" | "sheet";

export const sequenceKind = (c: Canvas, s: Sequence): SequenceKind =>
  s.frames.some((f) => regionOf(c, f.region)?.scope) ? "place" : "sheet";

export const regionOf = (c: Canvas, id: Id | undefined): Region | undefined => c.regions.find((r) => r.id === id);

export const frameName = (sequence: string, n: number) => `${sequence} ${n}`;

/** The frame's own group at the top of a layer, if it has one there. */
export function frameGroup(c: Canvas, region: Region, layerId: Id): Group | undefined {
  const layer = c.layers.find((l) => l.id === layerId);
  return layer?.objects.find((o): o is Group => o.type === "group" && !!region.scope?.includes(o.id));
}

/** What belongs to other frames of a sequence and not to this one. The canvas hides it while this frame is shown. */
export function hiddenByFrame(c: Canvas, s: Sequence, frameId: Id): Set<Id> {
  const own = new Set(regionOf(c, s.frames.find((f) => f.id === frameId)?.region)?.scope ?? []);
  const hidden = new Set<Id>();
  for (const f of s.frames) for (const id of regionOf(c, f.region)?.scope ?? []) if (!own.has(id)) hidden.add(id);
  return hidden;
}

/** The canvas with some layers and objects hidden, for showing only. Parts that do not change are kept as they are. */
export function hideItems(c: Canvas, hidden: ReadonlySet<Id>): Canvas {
  if (!hidden.size) return c;
  const list = (objects: readonly SceneObject[]): readonly SceneObject[] => {
    let changed = false;
    const out = objects.map((o): SceneObject => {
      if (hidden.has(o.id) && o.type !== "unknown" && o.visible) {
        changed = true;
        return { ...o, visible: false };
      }
      if (o.type !== "group") return o;
      const children = list(o.children);
      if (children === o.children) return o;
      changed = true;
      return { ...o, children };
    });
    return changed ? out : objects;
  };
  return {
    ...c,
    layers: c.layers.map((l) => {
      if (hidden.has(l.id) && l.visible) return { ...l, visible: false };
      const objects = list(l.objects);
      return objects === l.objects ? l : { ...l, objects };
    }),
  };
}

// Timing.

export const holdOf = (f: { hold?: number }) => f.hold ?? 1;

/** Frames at the sequence's rate, counting holds. */
export const sequenceLength = (s: Sequence) => s.frames.reduce((n, f) => n + holdOf(f), 0);

/** How long a frame shows, in milliseconds. */
export const frameMs = (s: Sequence, f: { hold?: number }) => (holdOf(f) * 1000) / s.fps;

/** The index of the frame showing a number of seconds after the sequence starts. */
export function frameAt(s: Sequence, seconds: number): number {
  const length = sequenceLength(s);
  if (!length) return -1;
  let tick = Math.floor(seconds * s.fps + 1e-9);
  tick = s.loop ? ((tick % length) + length) % length : Math.min(Math.max(tick, 0), length - 1);
  for (const [i, f] of s.frames.entries()) {
    tick -= holdOf(f);
    if (tick < 0) return i;
  }
  return s.frames.length - 1;
}

// Edits.

const findSequence = (c: Draft<Canvas>, id: Id) => {
  const s = c.sequences.find((x) => x.id === id);
  if (!s) throw new Error(`No sequence has the ID ${id}`);
  return s;
};
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Names each frame's region, and its groups, after the sequence and the frame's place in it: "Walk 1", "Walk 2".
 * Names changed by hand are kept.
 */
function renumber(c: Draft<Canvas>, s: Draft<Sequence>, before = s.name) {
  const numbered = new RegExp(`^${escape(before)} \\d+$`);
  const seen = new Set<Id>();
  for (const f of s.frames) {
    if (seen.has(f.region)) continue;
    seen.add(f.region);
    const region = c.regions.find((r) => r.id === f.region);
    if (!region || !numbered.test(region.name)) continue;
    const name = frameName(s.name, seen.size);
    for (const id of region.scope ?? []) {
      const found = tryHomeAt(c, id);
      const o = found?.list[found.index];
      if (o && o.type !== "unknown" && numbered.test(o.name ?? "")) o.name = name;
    }
    region.name = name;
  }
}
/** Where an object is, or undefined for a layer's ID or one that is gone. */
const tryHomeAt = (c: Draft<Canvas>, id: Id) => {
  try {
    return objectHome(c, id);
  } catch {
    return undefined;
  }
};

/** "Animation", or "Animation 2" and so on when that is taken, so its frames read "Animation 1", "Animation 2". */
export function nextSequenceName(c: Canvas, base = "Animation"): string {
  const used = new Set(c.sequences.map((s) => s.name));
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) if (!used.has(`${base} ${n}`)) return `${base} ${n}`;
}

/**
 * Starts a sequence of frames drawn in place. The first frame takes the box, with its pivot at the bottom centre.
 * Objects given are grouped into it, one group for each list they are in.
 */
export function newSequence(
  name: string,
  box: Box,
  objects: readonly Id[] = [],
): { edit: Edit<Canvas>; sequence: Sequence } {
  const base = createRegion(frameName(name, 1), box);
  const region: Region = { ...base, pivot: { x: Math.round(base.width / 2), y: base.height }, scope: [] };
  const sequence: Sequence = {
    id: newId(),
    name,
    fps: DEFAULT_FPS,
    loop: true,
    frames: [{ id: newId(), region: region.id }],
  };
  const edit: Edit<Canvas> = {
    label: "New Sequence",
    change: (c) => {
      const lists = new Map<Draft<SceneObject>[], number[]>();
      for (const id of objects) {
        const { list, index } = objectHome(c, id);
        lists.set(list, [...(lists.get(list) ?? []), index]);
      }
      const scope: Id[] = [];
      for (const [list, indexes] of lists) {
        indexes.sort((a, b) => a - b);
        const children = indexes.map((i) => list[i]!);
        const top = indexes.at(-1)!;
        for (const i of [...indexes].reverse()) list.splice(i, 1);
        const group = { ...emptyGroup(region.name), children } as Draft<Group>;
        list.splice(top - (indexes.length - 1), 0, group);
        scope.push(group.id);
      }
      c.regions.push({ ...region, scope } as Draft<Region>);
      c.sequences.push(sequence as Draft<Sequence>);
    },
  };
  return { edit, sequence };
}

const emptyGroup = (name: string): Group => ({
  type: "group",
  id: newId(),
  name,
  transform: IDENTITY,
  opacity: 1,
  visible: true,
  locked: false,
  children: [],
});

/**
 * How many frames fit across a sheet of `count` frames of this size. A grid with no empty cells is preferred
 * when the count divides more than one way; otherwise an empty cell or two is better than a long strip.
 * Of the grids left, the one closest to square wins, and the wider of two that are as close as each other.
 */
export function sheetColumns(count: number, width: number, height: number): number {
  const n = Math.max(1, Math.round(count));
  const exact = Array.from({ length: n }, (_, i) => i + 1).filter((cols) => n % cols === 0);
  const choices = exact.length > 2 ? exact : Array.from({ length: n }, (_, i) => i + 1);
  let best = choices[0]!;
  let bestOff = Infinity;
  for (const cols of choices) {
    const rows = Math.ceil(n / cols);
    const off = Math.abs(Math.log((cols * width) / (rows * height)));
    // A later column count wins a tie, so a sheet comes out wide rather than tall.
    if (off <= bestOff + 1e-9) [best, bestOff] = [cols, off];
  }
  return best;
}

/**
 * A canvas laid out as a sheet: `count` regions of the given size side by side, each named and ready to export.
 * The regions abut, so what is drawn inside a box is exactly what it exports. Nothing animates until a sequence
 * is made from them.
 */
export function regionSheet(
  count: number,
  width: number,
  height: number,
  base = "Region",
): { width: number; height: number; regions: Region[] } {
  const n = Math.max(1, Math.round(count));
  return regionGrid(
    Array.from({ length: n }, (_, i) => `${base} ${i + 1}`),
    width,
    height,
  );
}

/**
 * The same grid, for boxes that have names of their own rather than a number each: a portrait per emotion, say.
 * The names are laid out in order, left to right and then down, and an empty list still makes one box, since a
 * canvas of no size is no use.
 */
export function regionGrid(
  names: readonly string[],
  width: number,
  height: number,
): { width: number; height: number; regions: Region[] } {
  const wanted = names.length ? names : ["Region 1"];
  const columns = sheetColumns(wanted.length, width, height);
  const rows = Math.ceil(wanted.length / columns);
  const regions = wanted.map((name, i) =>
    createRegion(name, {
      x: (i % columns) * width,
      y: Math.floor(i / columns) * height,
      width,
      height,
    }),
  );
  return { width: columns * width, height: rows * height, regions };
}

/** A row of a sheet: a name, and how many boxes of it there are. */
export interface SheetRow {
  readonly name: string;
  /** None leaves the row out, so a character with nothing to stand still for has no idle rows. */
  readonly count: number;
}

/** A row of the laid-out sheet: the name it was asked for, and the regions it got, in order. */
export interface LaidRow {
  readonly name: string;
  readonly regions: readonly Region[];
}

/** The rows that will be laid out: those asked for a box or more, with whole counts. */
const wantedRows = (rows: readonly SheetRow[]): { name: string; count: number }[] =>
  rows.map((row) => ({ name: row.name, count: Math.max(0, Math.round(row.count)) })).filter((row) => row.count > 0);

/**
 * The canvas `regionRows` needs for these rows, without laying them out: the longest row sets the width and the
 * rows that stay set the height. For a dialog that has to say how big a canvas would be before making it.
 */
export function rowsSize(rows: readonly SheetRow[], width: number, height: number): { width: number; height: number } {
  const wanted = wantedRows(rows);
  const longest = wanted.reduce((most, row) => Math.max(most, row.count), 0);
  return { width: Math.max(1, longest * width), height: Math.max(1, wanted.length * height) };
}

/**
 * A canvas laid out as rows of boxes, one row per name: a character's walk and idle, a view to a row, each row as
 * long as it needs to be. A short row leaves the rest of its line empty rather than wrapping into the next, so a
 * row reads as one thing to animate. Rows asked for no boxes are left out, line and all.
 *
 * A row of one is named for the row, since a lone box has nothing to be the first of; a longer row numbers its
 * boxes from 1. The regions abut within a row, as `regionSheet` makes them abut in a grid.
 */
export function regionRows(
  rows: readonly SheetRow[],
  width: number,
  height: number,
): { width: number; height: number; rows: LaidRow[]; regions: Region[] } {
  const wanted = wantedRows(rows);
  const laid = wanted.map((row, line) => ({
    name: row.name,
    regions: Array.from({ length: row.count }, (_, i) =>
      createRegion(row.count === 1 ? row.name : `${row.name} ${i + 1}`, {
        x: i * width,
        y: line * height,
        width,
        height,
      }),
    ),
  }));
  return {
    ...rowsSize(wanted, width, height),
    rows: laid,
    regions: laid.flatMap((row) => row.regions),
  };
}

/** Starts a sequence of frames laid out as a sheet, one frame for each region given, in order. */
export function newSequenceFromRegions(
  name: string,
  regions: readonly Id[],
): { edit: Edit<Canvas>; sequence: Sequence } {
  const sequence: Sequence = {
    id: newId(),
    name,
    fps: DEFAULT_FPS,
    loop: true,
    frames: regions.map((region) => ({ id: newId(), region })),
  };
  return {
    edit: { label: "New Sequence", change: (c) => void c.sequences.push(sequence as Draft<Sequence>) },
    sequence,
  };
}

/**
 * Adds an empty frame after another, or at the end. In place, it takes the same box and pivot. On a sheet, it gets a
 * region of the same size beside the last frame's.
 */
export function newFrame(c: Canvas, sequenceId: Id, after?: Id): { edit: Edit<Canvas>; frame: Id } {
  const s = c.sequences.find((x) => x.id === sequenceId)!;
  const kind = sequenceKind(c, s);
  const at = after ? s.frames.findIndex((f) => f.id === after) : s.frames.length - 1;
  const from = regionOf(c, s.frames[at]?.region);
  const last = regionOf(c, s.frames.at(-1)?.region);
  const box = !from
    ? { x: 0, y: 0, width: c.width, height: c.height }
    : kind === "place"
      ? from
      : { x: last!.x + last!.width, y: last!.y, width: from.width, height: from.height };
  const region: Region = {
    ...createRegion(frameName(s.name, 0), box),
    ...(from?.pivot ? { pivot: from.pivot } : {}),
    ...(from ? { tags: from.tags } : {}),
    ...(kind === "place" ? { scope: [] } : {}),
  };
  const frame = newId();
  const edit: Edit<Canvas> = {
    label: "New Frame",
    change: (d) => {
      const seq = findSequence(d, sequenceId);
      const place = d.regions.findIndex((r) => r.id === (kind === "place" ? from : last)?.id);
      d.regions.splice(place < 0 ? d.regions.length : place + 1, 0, region as Draft<Region>);
      seq.frames.splice(at + 1, 0, { id: frame, region: region.id });
      renumber(d, seq);
    },
  };
  return { edit, frame };
}

/**
 * Copies a frame to just after it. In place, its groups are copied with new IDs directly above the originals, so the
 * copy can change without changing the original. On a sheet, the copy shows the same region again, as a hold.
 */
export function duplicateFrame(c: Canvas, sequenceId: Id, frameId: Id): { edit: Edit<Canvas>; frame: Id } {
  const s = c.sequences.find((x) => x.id === sequenceId)!;
  const at = s.frames.findIndex((f) => f.id === frameId);
  const original = s.frames[at]!;
  const region = regionOf(c, original.region);
  const frame = newId();
  const copy = region?.scope ? { ...region, id: newId(), name: frameName(s.name, 0) } : undefined;
  const edit: Edit<Canvas> = {
    label: "Duplicate Frame",
    change: (d) => {
      const seq = findSequence(d, sequenceId);
      if (copy && region) {
        const scope: Id[] = [];
        for (const id of region.scope ?? []) {
          const found = tryHomeAt(d, id);
          if (!found) {
            scope.push(id);
            continue;
          }
          const object = withNewIds(found.list[found.index] as SceneObject);
          found.list.splice(found.index + 1, 0, object as Draft<SceneObject>);
          scope.push(object.id);
        }
        const place = d.regions.findIndex((r) => r.id === region.id);
        d.regions.splice(place + 1, 0, { ...copy, scope } as Draft<Region>);
      }
      seq.frames.splice(at + 1, 0, {
        ...(original.hold ? { hold: original.hold } : {}),
        id: frame,
        region: copy?.id ?? original.region,
      });
      renumber(d, seq);
    },
  };
  return { edit, frame };
}
/**
 * Takes a frame out of its sequence. Its region goes too when nothing else shows it, and so does its own artwork when
 * no other region draws it. Artwork on a sheet is never deleted, as the frame never owned it.
 */
export const deleteFrame = (sequenceId: Id, frameId: Id): Edit<Canvas> => ({
  label: "Delete Frame",
  change: (c) => {
    const seq = findSequence(c, sequenceId);
    const frame = seq.frames.find((f) => f.id === frameId);
    if (!frame) return;
    seq.frames.splice(seq.frames.indexOf(frame), 1);
    const used = c.sequences.some((s) => s.frames.some((f) => f.region === frame.region));
    const region = c.regions.find((r) => r.id === frame.region);
    if (used || !region) return renumber(c, seq);
    c.regions.splice(c.regions.indexOf(region), 1);
    const kept = new Set(c.regions.flatMap((r) => r.scope ?? []));
    for (const id of region.scope ?? []) {
      if (kept.has(id)) continue;
      const found = tryHomeAt(c, id);
      if (found) found.list.splice(found.index, 1);
    }
    renumber(c, seq);
  },
});

export const moveFrame = (sequenceId: Id, frameId: Id, to: number): Edit<Canvas> => ({
  label: "Move Frame",
  change: (c) => {
    const seq = findSequence(c, sequenceId);
    const from = seq.frames.findIndex((f) => f.id === frameId);
    if (from < 0 || to < 0 || to >= seq.frames.length || to === from) return;
    seq.frames.splice(to, 0, seq.frames.splice(from, 1)[0]!);
    reorderRegions(c, seq);
    renumber(c, seq);
  },
});

/**
 * Puts the regions only this sequence shows in frame order, in the places they already take in the list, so the
 * regions list and the export read in the same order as the timeline.
 */
function reorderRegions(c: Draft<Canvas>, s: Draft<Sequence>) {
  const elsewhere = new Set(c.sequences.filter((q) => q.id !== s.id).flatMap((q) => q.frames.map((f) => f.region)));
  const order = [...new Set(s.frames.map((f) => f.region))].filter((id) => !elsewhere.has(id));
  const slots = c.regions.flatMap((r, i) => (order.includes(r.id) ? [i] : []));
  const regions = order.flatMap((id) => c.regions.filter((r) => r.id === id));
  slots.forEach((slot, i) => (c.regions[slot] = regions[i]!));
}

const changeHold = (sequenceId: Id, frameId: Id, to: (hold: number) => number): Edit<Canvas> => ({
  label: "Change Frame Length",
  change: (c) => {
    const frame = findSequence(c, sequenceId).frames.find((f) => f.id === frameId);
    if (!frame) return;
    const n = Math.max(1, Math.round(to(frame.hold ?? 1)));
    if (n === 1) delete frame.hold;
    else frame.hold = n;
  },
});

/** How many frames one frame shows for. Edits in a row with the same gesture become one undo step. */
export const setHold = (sequenceId: Id, frameId: Id, hold: number): Edit<Canvas> =>
  changeHold(sequenceId, frameId, () => hold);

/**
 * Makes a frame longer or shorter by `by`, reading its length as the edit runs, so presses that land between
 * redraws still add up rather than all starting from the length the panel last drew.
 */
export const nudgeHold = (sequenceId: Id, frameId: Id, by: number): Edit<Canvas> =>
  changeHold(sequenceId, frameId, (was) => was + by);

export const changeSequence = (label: string, id: Id, change: (s: Draft<Sequence>) => void): Edit<Canvas> => ({
  label,
  change: (c) => change(findSequence(c, id)),
});

/** Renames a sequence, and the frames still named after it. */
export const renameSequence = (id: Id, name: string): Edit<Canvas> => ({
  label: "Rename Sequence",
  change: (c) => {
    const seq = findSequence(c, id);
    const before = seq.name;
    seq.name = name;
    renumber(c, seq, before);
  },
});

/** Removes a sequence. Its regions and artwork stay, so nothing drawn is lost. */
export const deleteSequence = (id: Id): Edit<Canvas> => ({
  label: "Delete Sequence",
  change: (c) => {
    c.sequences = c.sequences.filter((s) => s.id !== id);
  },
});
