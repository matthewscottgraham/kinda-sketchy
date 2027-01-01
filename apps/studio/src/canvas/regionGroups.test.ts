import { createRegion, type Region, type Sequence } from "@kinda-sketchy/document";
import { expect, it } from "vitest";
import { groupRegions, tagCounts } from "./regionGroups";

const region = (id: string, tags: string[] = []): Region => ({
  ...createRegion(id, { x: 0, y: 0, width: 1, height: 1 }),
  id,
  tags,
});
const sequence = (id: string, regions: string[]): Sequence => ({
  id,
  name: id,
  fps: 12,
  loop: true,
  frames: regions.map((r, i) => ({ id: `${id}${i}`, region: r })),
});

it("lists each region once, with a sequence's frames together", () => {
  const rows = groupRegions({
    regions: ["a", "b", "c", "d", "e"].map((id) => region(id)),
    sequences: [sequence("walk", ["d", "b", "b"]), sequence("run", ["b", "e"])],
  });
  expect(rows.map((r) => (r.kind === "region" ? r.region.id : [r.sequence.id, ...r.regions.map((x) => x.id)]))).toEqual(
    ["a", ["walk", "b", "d"], "c", ["run", "e"]],
  );
});

it("groups a held frame with the one it repeats, so a sequence can hold more frames than regions", () => {
  // Duplicating a frame on a sheet shows the same region again. The panel lists a region once, and the export
  // writes it once, while the sequence plays it twice.
  const walk = sequence("walk", ["a", "b", "b"]);
  const rows = groupRegions({ regions: ["a", "b"].map((id) => region(id)), sequences: [walk] });
  expect(rows).toHaveLength(1);
  expect(rows[0]!.kind === "sequence" && rows[0]!.regions.map((r) => r.id)).toEqual(["a", "b"]);
  expect(walk.frames).toHaveLength(3);
});

it("counts the regions with each tag", () => {
  expect(tagCounts([region("a", ["hero", "walk"]), region("b", ["walk", "walk"]), region("c")])).toEqual([
    { tag: "hero", count: 1 },
    { tag: "walk", count: 2 },
  ]);
});
