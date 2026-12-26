// Where each panel sits. A screen says what its panels are and where each starts; this says where they are now,
// after any dragging. Pure: nothing here knows about React, storage or the panels' contents.

/** The three places a panel can sit. The bottom one is a strip across the work alone, never under a column. */
export type DockId = "left" | "right" | "bottom";
export const DOCKS: readonly DockId[] = ["left", "right", "bottom"];

/** What a screen says about one panel. `home` is where it sits until it is dragged somewhere else. */
export interface PanelSpec {
  id: string;
  title: string;
  home: DockId;
  /** Takes the room left over in its dock, rather than standing at its content's height. */
  fill?: boolean;
  /** Starts folded away, until it is opened by hand. */
  startFolded?: boolean;
}

/** The panel ids in each dock, in the order they are drawn. */
export type Docks = Readonly<Record<DockId, readonly string[]>>;

export const EMPTY_DOCKS: Docks = { left: [], right: [], bottom: [] };

const isIds = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === "string");

/** Whether a stored value is a set of docks. Anything else falls back to every panel at home. */
export const isDocks = (v: unknown): v is Docks =>
  typeof v === "object" && v !== null && DOCKS.every((d) => isIds((v as Record<string, unknown>)[d]));

/**
 * Where the panels sit, given what was stored and what the screen declares now. Stored ids keep their order,
 * one the screen no longer declares is dropped, and one nobody placed is added to the end of its home dock,
 * so a panel added to the app later shows up without the arrangement being thrown away.
 */
export function resolveDocks(stored: Docks | null, declared: readonly PanelSpec[]): Docks {
  const known = new Map(declared.map((p) => [p.id, p]));
  const placed = new Set<string>();
  const out: Record<DockId, string[]> = { left: [], right: [], bottom: [] };
  for (const dock of DOCKS)
    for (const id of stored?.[dock] ?? []) {
      if (!known.has(id) || placed.has(id)) continue;
      placed.add(id);
      out[dock].push(id);
    }
  for (const p of declared) if (!placed.has(p.id)) out[p.home].push(p.id);
  return out;
}

/** The same docks with one panel taken out of wherever it was and put into `dock` at `index`. */
export function movePanel(docks: Docks, id: string, dock: DockId, index: number): Docks {
  const out: Record<DockId, string[]> = { left: [...docks.left], right: [...docks.right], bottom: [...docks.bottom] };
  for (const d of DOCKS) {
    const at = out[d].indexOf(id);
    if (at >= 0) out[d].splice(at, 1);
  }
  out[dock].splice(Math.max(0, Math.min(out[dock].length, index)), 0, id);
  return out;
}

/** Whether the panels sit where the screen says they should, so there is nothing to forget. */
export const isUntouched = (docks: Docks, declared: readonly PanelSpec[]) => {
  const home = resolveDocks(null, declared);
  return DOCKS.every((d) => docks[d].length === home[d].length && docks[d].every((id, i) => id === home[d][i]));
};

/**
 * The gap a panel would drop into, counted from the panels already in the dock. Each is given as the edge it
 * starts at and the edge it ends at, along the dock, and `at` is where the pointer is along the same line.
 */
export function dropIndex(edges: readonly { start: number; end: number }[], at: number): number {
  for (const [i, { start, end }] of edges.entries()) if (at < (start + end) / 2) return i;
  return edges.length;
}

/** What a panel drag carries, so a panel never lands on a list of rows and a row never lands in a dock. */
export const PANEL_MIME = "application/x-kinda-sketchy-panel";

/** How wide or tall an empty dock becomes while a panel is being dragged, so there is somewhere to drop it. */
export const EMPTY_DOCK = 44;
