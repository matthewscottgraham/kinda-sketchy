/** Path, relative to the project folder, to what the file holds. */
export type ProjectFiles = ReadonlyMap<string, string>;

/** A file to write, or to delete when the text is null. */
export interface FileChange {
  path: string;
  text: string | null;
}

export function changedFiles(before: ProjectFiles, after: ProjectFiles): FileChange[] {
  const written = [...after]
    .filter(([path, text]) => before.get(path) !== text)
    .map(([path, text]) => ({ path, text }));
  const deleted = [...before.keys()].filter((path) => !after.has(path)).map((path) => ({ path, text: null }));
  return [...written, ...deleted];
}
