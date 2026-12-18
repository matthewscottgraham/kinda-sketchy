// Objects on the clipboard, written the same way as in a layer file so pasted objects are checked like opened ones.
import type { SceneObject } from "../types";
import { objectFrom, objectTo } from "./kinds";
import { isRecord, is, ShapeError, type Json } from "./values";

/** Marks text on the clipboard as objects from this app. */
const FORMAT = "kinda-sketchy/objects";

const nest = (o: SceneObject): Json => ({
  ...objectTo(o),
  ...(o.type === "group" ? { children: o.children.map(nest) } : {}),
});

function unnest(json: unknown): SceneObject {
  if (!isRecord(json)) throw new ShapeError("An object is not valid");
  const { children, ...own } = json;
  const o = objectFrom(own);
  if (o.type !== "group") return o;
  if (!is.list(children)) throw new ShapeError('"children" is not valid');
  return { ...o, children: children.map(unnest) };
}

export const objectsToClipboard = (objects: readonly SceneObject[]): string =>
  JSON.stringify({ format: FORMAT, version: 1, objects: objects.map(nest) });

/** The objects in clipboard text, or null when the text is not from this app or cannot be read. */
export function objectsFromClipboard(text: string): SceneObject[] | null {
  try {
    const json: unknown = JSON.parse(text);
    if (!isRecord(json) || json.format !== FORMAT || !is.list(json.objects)) return null;
    return json.objects.map(unnest);
  } catch {
    return null;
  }
}
