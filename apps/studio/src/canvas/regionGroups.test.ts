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

it("counts the regions with each tag", () => {
  expect(tagCounts([region("a", ["hero", "walk"]), region("b", ["walk", "walk"]), region("c")])).toEqual([
    { tag: "hero", count: 1 },
    { tag: "walk", count: 2 },
  ]);
});
