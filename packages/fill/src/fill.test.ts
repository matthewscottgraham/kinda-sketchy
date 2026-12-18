import { describe, expect, it } from "vitest";
import { bucketFill } from "./bucket";
import { randomArea, sampleAreas, score, twoRooms } from "./testing";

describe("bucket fill", () => {
  it("fills 19 of the 20 sample areas from S3", () => {
    const results = sampleAreas().map((c) => score(c));
    const failed = results.filter((r) => !r.ok).map((r) => r.name);
    // The tiny area can spill slightly at its gap, as decision 0003 records.
    expect(failed).toEqual(["Tiny area"]);
  }, 30_000);

  it("fills most generated shapes, and keeps rooms that share a wall apart", () => {
    const counts = { plain: [0, 0], detail: [0, 0], rooms: [0, 0] } as Record<string, [number, number]>;
    for (let seed = 1000; seed < 1045; seed++)
      for (const c of [randomArea(seed), ...(seed % 3 ? [] : [twoRooms(seed)])]) {
        const tally = counts[c.kind!]!;
        tally[1]++;
        if (score(c).ok) tally[0]++;
      }
    const share = ([ok, all]: [number, number]) => ok / all;
    expect(share(counts.plain!)).toBeGreaterThan(0.9);
    expect(share(counts.detail!)).toBeGreaterThan(0.85);
    expect(share(counts.rooms!)).toBe(1);
  }, 60_000);

  it("says when the area is open or the click is on a line", () => {
    const [circle, , , wide] = sampleAreas();
    expect(bucketFill(wide!.lines, wide!.click, { gap: 12 })).toMatchObject({ error: "open" });
    expect(bucketFill(circle!.lines, { x: 210, y: 120 })).toMatchObject({ error: "line" });
    expect(bucketFill([], { x: 0, y: 0 })).toMatchObject({ error: "open" });
  });
});
