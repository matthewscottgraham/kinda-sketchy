// Copies made by symmetry, and keeping them in step. The copies are real, separate objects, as they always were,
// and each carries a mark saying which set it belongs to and which mirror made it. While the canvas still has the
// symmetry they were made with, an edit to one of them is made to the others as well, mirrored.
//
// The marks come off as soon as the symmetry moves or goes (setSymmetry and moveSymmetry in edits.ts), so a copy
// only ever follows a mirror that is shown on the canvas.
import { current, isDraft, type Draft } from "immer";
import {
  IDENTITY,
  invert,
  multiply,
  rotationAround,
  scalingAround,
  type Matrix,
  type Point,
} from "@kinda-sketchy/geometry";
import { objectHome } from "./edits";
import { withNewIds } from "./paths";
import type { Edit } from "./history";
import type { Canvas, Id, KnownObject, SceneObject, Symmetry } from "./types";

const centreOf = (s: Symmetry): Point => ({ x: s.x, y: s.y });

/**
 * The transforms the copies take, on the canvas, not counting the one that was drawn. A mirror flips about the
 * centre, a quadrant does both and the diagonal between them, and radial turns evenly all the way round.
 */
export function symmetryMatrices(s: Symmetry): Matrix[] {
  const at = centreOf(s);
  switch (s.kind) {
    case "vertical":
      return [scalingAround(-1, 1, at)];
    case "horizontal":
      return [scalingAround(1, -1, at)];
    case "quadrant":
      return [scalingAround(-1, 1, at), scalingAround(1, -1, at), scalingAround(-1, -1, at)];
    case "radial": {
      const ways = Math.max(2, Math.round(s.ways));
      return Array.from({ length: ways - 1 }, (_, i) => rotationAround((Math.PI * 2 * (i + 1)) / ways, at));
    }
  }
}

/** Every place in a set, the one that was drawn first, so a copy's place in this list is its `at`. */
export const mirrorPlaces = (s: Symmetry): Matrix[] => [IDENTITY, ...symmetryMatrices(s)];

/** Takes the mark off everything, so the copies are ordinary objects from now on. */
export function clearMirrors(c: Draft<Canvas>): void {
  const strip = (list: Draft<SceneObject>[]) => {
    for (const o of list) {
      if (o.type === "unknown") continue;
      if (o.mirror) delete o.mirror;
      if (o.type === "group") strip(o.children as Draft<SceneObject>[]);
    }
  };
  for (const layer of c.layers) strip(layer.objects as Draft<SceneObject>[]);
}

interface Member {
  object: KnownObject;
  at: number;
}

/** Every marked object, by the set it belongs to. */
function setsIn(c: Canvas): Map<Id, Member[]> {
  const sets = new Map<Id, Member[]>();
  const look = (list: readonly SceneObject[]) => {
    for (const o of list) {
      if (o.type === "unknown") continue;
      if (o.mirror) sets.set(o.mirror.set, [...(sets.get(o.mirror.set) ?? []), { object: o, at: o.mirror.at }]);
      if (o.type === "group") look(o.children);
    }
  };
  for (const layer of c.layers) look(layer.objects);
  return sets;
}

/**
 * The object as a copy of another: the same artwork, keeping its own name and whether it is hidden or locked,
 * which are about working rather than about the artwork. An object that has become another type, as a shape does
 * when its points are edited, is followed there. Null for anything a newer version of the app wrote, which this
 * one must not rewrite.
 */
function copyOnto(source: SceneObject, target: SceneObject): KnownObject | null {
  if (source.type === "unknown" || target.type === "unknown") return null;
  let children: SceneObject[] | undefined;
  if (source.type === "group") {
    const beside = target.type === "group" && target.children.length === source.children.length ? target : null;
    // Children keep their own ids where the two still match up, and are copied afresh where they do not.
    children = source.children.map((child, i) => (beside && copyOnto(child, beside.children[i]!)) ?? withNewIds(child));
  }
  const copy: Record<string, unknown> = { ...source, id: target.id, visible: target.visible, locked: target.locked };
  delete copy.name;
  delete copy.mirror;
  if (target.name !== undefined) copy.name = target.name;
  if (target.mirror !== undefined) copy.mirror = target.mirror;
  if (children) copy.children = children;
  return copy as unknown as KnownObject;
}

/** Where an object is now, or undefined when it has gone. */
function placeOf(c: Draft<Canvas>, id: Id) {
  try {
    return objectHome(c, id);
  } catch {
    return undefined;
  }
}

/** A set as it stands after an edit: where each copy is now, and what it looks like. */
interface Standing extends Member {
  list: Draft<SceneObject>[];
  index: number;
  now: SceneObject;
}

function standing(c: Draft<Canvas>, members: Member[]): Standing[] | null {
  const out: Standing[] = [];
  for (const member of members) {
    const place = placeOf(c, member.object.id);
    if (!place) return null;
    // An object put there whole by the edit is no longer a draft, and is a change by that very fact.
    const object = place.list[place.index]!;
    out.push({ ...member, ...place, now: (isDraft(object) ? current(object) : object) as SceneObject });
  }
  return out;
}

/**
 * Makes the edit, then makes it to the other copies of anything it changed. One edit that changes several copies
 * of the same artwork, such as moving them all at once, is left alone: it already says what each should be.
 */
export function withMirroring(before: Canvas, edit: Edit<Canvas>): Edit<Canvas> {
  return {
    label: edit.label,
    change: (c) => {
      const sets = setsIn(before);
      edit.change(c);
      const symmetry = c.symmetry as Symmetry | null;
      if (!symmetry || !sets.size) return;
      const places = mirrorPlaces(symmetry);
      for (const members of sets.values()) {
        // A set only follows along while it is whole: one copy in each place, and every place still a mirror.
        const slots = new Set(members.map((m) => m.at));
        if (slots.size !== members.length || members.some((m) => m.at < 0 || m.at >= places.length)) continue;
        const all = standing(c, members);
        const changed = all?.filter((m) => m.now !== m.object);
        if (!all || changed?.length !== 1) continue;
        const source = changed[0]!;
        const back = invert(places[source.at]!);
        if (!back || source.now.type === "unknown") continue;
        const shape = source.now;
        for (const target of all) {
          if (target === source) continue;
          const copy = copyOnto(shape, target.now);
          if (!copy) continue;
          const to = multiply(multiply(places[target.at]!, back), shape.transform);
          target.list[target.index] = { ...copy, transform: to } as Draft<SceneObject>;
        }
      }
    },
  };
}
