// The format's version, and how to bring older projects up to it.
import type { ProjectFiles } from "./changes";

export const FORMAT_VERSION = 1;

/** Turns the files of one version into those of the next. Keep each one for good, with a sample in fixtures/. */
export type Migration = (files: ProjectFiles) => ProjectFiles;

/** Keyed by the version it starts from. */
const MIGRATIONS: Readonly<Record<number, Migration>> = {};

export function migrate(files: ProjectFiles, from: number, steps = MIGRATIONS, to = FORMAT_VERSION): ProjectFiles {
  let current = files;
  for (let version = from; version < to; version++) {
    const step = steps[version];
    if (!step) throw new Error(`Projects from version ${version} can no longer be opened`);
    current = step(current);
  }
  return current;
}
