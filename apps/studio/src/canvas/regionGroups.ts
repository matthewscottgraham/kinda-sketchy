// The regions list as the panel shows it: a sequence's frames sit together, where the first of them is in the list.
import type { Canvas, Region, Sequence } from "@kinda-sketchy/document";

export type RegionRow =
  { kind: "region"; region: Region } | { kind: "sequence"; sequence: Sequence; regions: readonly Region[] };

/** A region that two sequences show is listed once, under the first of them. */
export function groupRegions(canvas: Pick<Canvas, "regions" | "sequences">): RegionRow[] {
  const owner = new Map<string, Sequence>();
  for (const s of canvas.sequences) for (const f of s.frames) if (!owner.has(f.region)) owner.set(f.region, s);
  const done = new Set<string>();
  return canvas.regions.flatMap((region): RegionRow[] => {
    const sequence = owner.get(region.id);
    if (!sequence) return [{ kind: "region", region }];
    if (done.has(sequence.id)) return [];
    done.add(sequence.id);
    return [{ kind: "sequence", sequence, regions: canvas.regions.filter((r) => owner.get(r.id) === sequence) }];
  });
}

/** Tags on these regions with how many have each, in the order they first appear. */
export function tagCounts(regions: readonly Region[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const r of regions) for (const tag of new Set(r.tags)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts].map(([tag, count]) => ({ tag, count }));
}
