// A folder of packages: one export for a whole project, with an index at the top naming each package below it.
// Each package is an ordinary version 2 export that can still be read on its own. See
// docs/decisions/0008-groups-and-project-export.md.
import type { Canvas, Id } from "@kinda-sketchy/document";
import { safeName, uniqueNames } from "./names";
import { planExport, type ExportPlan } from "./plan";

export const FOLDER_FORMAT = "kinda-sketchy-exports";
export const FOLDER_VERSION = 1;

/** A name and an ID, as the index gives a project, a group and a canvas. */
export interface Named {
  readonly id: string;
  readonly name: string;
}

/** One package, and where it is under the folder. */
export interface IndexPackage {
  /** Folders from the top of the export, such as "Wren/Portraits". Always forward slashes. */
  readonly path: string;
  readonly group?: Named;
  readonly canvas: Named;
}

export interface ExportIndex {
  readonly format: typeof FOLDER_FORMAT;
  readonly version: typeof FOLDER_VERSION;
  readonly project: Named;
  /** When the export was written, as an ISO time in UTC. */
  readonly exported: string;
  readonly packages: readonly IndexPackage[];
}

/** A canvas to export, as the project lists it. */
export interface FolderCanvas {
  readonly canvas: Canvas;
  readonly name: string;
  /** The group it is in, or nothing when it is in none. */
  readonly group?: { readonly id: Id; readonly name: string };
}

export interface FolderInput {
  project: { id: Id; name: string };
  /** In the order the canvas list shows them. */
  canvases: readonly FolderCanvas[];
}

export interface PlannedPackage {
  readonly path: string;
  readonly group?: Named;
  readonly canvas: Named;
  readonly plan: ExportPlan;
}

export interface FolderPlan {
  readonly project: Named;
  readonly packages: readonly PlannedPackage[];
  /** Things the user should know, gathered from every canvas, each said once. */
  readonly notes: readonly string[];
}

/**
 * Where each canvas writes its package, and what each package holds. Group folders are named after their group and
 * canvas folders after their canvas, each made different from its neighbours, so no two packages share a path.
 */
export function planFolder({ project, canvases }: FolderInput): FolderPlan {
  // Group folders sit beside the ungrouped canvases, so one list of names settles both.
  const groups = [...new Map(canvases.flatMap((c) => (c.group ? [[c.group.id, c.group] as const] : []))).values()];
  const top = uniqueNames([
    ...groups.map((g) => safeName(g.name)),
    ...canvases.filter((c) => !c.group).map((c) => safeName(c.name)),
  ]);
  const folderOf = new Map(groups.map((g, i) => [g.id, top[i]!]));
  const looseName = new Map(
    canvases.filter((c) => !c.group).map((c, i) => [c.canvas.id, top[groups.length + i]!] as const),
  );
  /** Canvases of one group, named apart from each other. */
  const inGroup = new Map<Id, Map<Id, string>>();
  for (const group of groups) {
    const mine = canvases.filter((c) => c.group?.id === group.id);
    const names = uniqueNames(mine.map((c) => safeName(c.name)));
    inGroup.set(group.id, new Map(mine.map((c, i) => [c.canvas.id, names[i]!])));
  }

  const notes: string[] = [];
  const packages = canvases.map((entry): PlannedPackage => {
    const { canvas, name, group } = entry;
    const plan = planExport({
      project,
      ...(group ? { group: { id: group.id, name: group.name } } : {}),
      canvasName: name,
      canvas,
    });
    for (const note of plan.notes) if (!notes.includes(note)) notes.push(note);
    const folder = group
      ? `${folderOf.get(group.id)!}/${inGroup.get(group.id)!.get(canvas.id)!}`
      : looseName.get(canvas.id)!;
    return {
      path: folder,
      ...(group ? { group: { id: group.id, name: group.name } } : {}),
      canvas: { id: canvas.id, name },
      plan,
    };
  });
  return { project, packages, notes };
}

/** The index for the packages that were written, in the order they were planned. */
export const buildIndex = (project: Named, packages: readonly IndexPackage[], exported: string): ExportIndex => ({
  format: FOLDER_FORMAT,
  version: FOLDER_VERSION,
  project,
  exported,
  packages: packages.map((p) => ({ path: p.path, ...(p.group ? { group: p.group } : {}), canvas: p.canvas })),
});

/** One package to a line, so a change to one package changes one line. */
export function indexText(index: ExportIndex): string {
  const packages = index.packages.length
    ? `[\n${index.packages.map((p) => `    ${JSON.stringify(p)}`).join(",\n")}\n  ]`
    : "[]";
  const lines = [
    `"format": ${JSON.stringify(index.format)}`,
    `"version": ${index.version}`,
    `"project": ${JSON.stringify(index.project)}`,
    `"exported": ${JSON.stringify(index.exported)}`,
    `"packages": ${packages}`,
  ];
  return `{\n${lines.map((l) => `  ${l}`).join(",\n")}\n}\n`;
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string";
const named = (v: unknown): v is Named => isObject(v) && isText(v.id) && !!v.id && isText(v.name);
/** A time as an export writes it: ISO 8601 in UTC, to the second or finer. */
const isTime = (v: unknown) => isText(v) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(v);

/**
 * A path of folder names under the export folder. No drive, no leading or trailing slash, and nothing that could
 * climb out of the folder or mean something else on another system.
 */
export const isPackagePath = (v: unknown): v is string =>
  isText(v) &&
  v.length > 0 &&
  v.length <= 240 &&
  !v.startsWith("/") &&
  !v.endsWith("/") &&
  !v.includes("//") &&
  !v.includes("\\") &&
  !v.includes(":") &&
  !/[\u0000-\u001f]/.test(v) &&
  v.split("/").every((part) => part !== "." && part !== ".." && part === part.trim() && !part.endsWith("."));

/**
 * Everything wrong with an index, as sentences for people, or nothing. With `found`, the packages the folder holds,
 * it also checks that every package named is there and that nothing else is.
 */
export function checkIndex(json: unknown, found?: Iterable<string>): string[] {
  const problems: string[] = [];
  const say = (text: string) => void (problems.length < 50 && problems.push(text));
  if (!isObject(json)) return ["The index is not a JSON object."];
  if (json.format !== FOLDER_FORMAT) say(`"format" is not "${FOLDER_FORMAT}".`);
  if (json.version !== FOLDER_VERSION) return [...problems, `"version" is not ${FOLDER_VERSION}.`];
  if (!named(json.project)) say(`"project" needs an "id" and a "name".`);
  if (!isTime(json.exported)) say(`"exported" is not a time in UTC.`);

  const paths = new Set<string>();
  const canvases = new Set<string>();
  if (!Array.isArray(json.packages)) {
    say(`"packages" is not a list.`);
    return problems;
  }
  for (const [i, p] of json.packages.entries()) {
    const label = isObject(p) && isText(p.path) && p.path ? `Package "${p.path}"` : `Package ${i + 1}`;
    if (!isObject(p) || !isPackagePath(p.path)) {
      say(`${label} needs a "path" of folder names inside the export.`);
      continue;
    }
    const lower = p.path.toLowerCase();
    if (paths.has(lower)) say(`${label} is listed twice.`);
    paths.add(lower);
    if (!named(p.canvas)) say(`${label} needs a "canvas" with an "id" and a "name".`);
    else if (canvases.has(p.canvas.id)) say(`${label} names a canvas that is listed twice.`);
    else canvases.add(p.canvas.id);
    if (p.group !== undefined && !named(p.group)) say(`${label} has a "group" without an "id" and a "name".`);
  }
  // No package may sit inside another, or a reader walking the folder would find the same images twice.
  for (const path of paths)
    for (const other of paths)
      if (path !== other && path.startsWith(`${other}/`)) say(`Package "${path}" is inside "${other}".`);

  if (found) {
    const there = new Set([...found].map((p) => p.toLowerCase()));
    for (const path of paths) if (!there.has(path)) say(`The folder "${path}" is missing.`);
    for (const path of there) if (!paths.has(path)) say(`The folder "${path}" is not in the index.`);
  }
  return problems;
}
