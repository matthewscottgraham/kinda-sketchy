// Finding objects by ID without walking the whole canvas each time. Lists never change once made, so where everything
// in one is can be kept for as long as the list exists. An edit makes a new list only for the layer it changes.
import type { Id, KnownObject, SceneObject } from "./types";

export interface Spot {
  readonly object: SceneObject;
  /** Groups it is inside, outermost first. */
  readonly groups: readonly KnownObject[];
  /** Its place in the list, or in each group's list on the way to it. */
  readonly path: readonly number[];
}

const known = new WeakMap<readonly SceneObject[], ReadonlyMap<Id, Spot>>();

/** Where every object in a finished list is, looking inside groups. Not for a list being edited. */
export function spotsIn(objects: readonly SceneObject[]): ReadonlyMap<Id, Spot> {
  let spots = known.get(objects);
  if (spots) return spots;
  const made = new Map<Id, Spot>();
  const walk = (list: readonly SceneObject[], groups: readonly KnownObject[], above: readonly number[]) =>
    list.forEach((object, i) => {
      const path = [...above, i];
      if (!made.has(object.id)) made.set(object.id, { object, groups, path });
      if (object.type === "group") walk(object.children, [...groups, object], path);
    });
  walk(objects, [], []);
  known.set(objects, (spots = made));
  return spots;
}
