// What a file loses on the way in or out, gathered as it happens so the report can be shown before anything changes.
/** One thing that did not survive, and where it was. */
export interface Loss {
  readonly what: string;
  readonly count: number;
  /** The first few `id` attributes it happened on, for anyone hunting it down in the file. */
  readonly ids: readonly string[];
}

const IDS_KEPT = 5;

/** Gathers losses as they happen, counting each kind once and keeping the first few places it came up. */
export class Losses {
  private readonly found = new Map<string, { count: number; ids: string[] }>();

  add(what: string, id?: string) {
    const row = this.found.get(what) ?? { count: 0, ids: [] };
    row.count++;
    if (id && row.ids.length < IDS_KEPT) row.ids.push(id);
    this.found.set(what, row);
  }

  list(): Loss[] {
    return [...this.found].map(([what, row]) => ({ what, count: row.count, ids: row.ids }));
  }
}
