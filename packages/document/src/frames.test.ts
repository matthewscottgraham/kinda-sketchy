import { describe, expect, it } from "vitest";
import { addObject, addRegion, deleteRegions } from "./edits";
import { createCanvas, createRegion } from "./create";
import {
  deleteFrame,
  duplicateFrame,
  frameAt,
  frameGroup,
  frameMs,
  regionGrid,
  regionRows,
  regionSheet,
  hiddenByFrame,
  hideItems,
  moveFrame,
  newFrame,
  newSequence,
  newSequenceFromRegions,
  nudgeHold,
  renameSequence,
  sequenceKind,
  setHold,
  sheetColumns,
} from "./frames";
import { applyEdit, startHistory, undoStep, type Edit, type History } from "./history";
import { canvasFrom, canvasTo } from "./files/shapes";
import { IDENTITY, type Canvas, type Group, type Rectangle, type Sequence } from "./types";

const box = (id: string, x = 0): Rectangle => ({
  type: "rect",
  id,
  transform: [1, 0, 0, 1, x, 0],
  opacity: 1,
  visible: true,
  locked: false,
  width: 10,
  height: 10,
  fill: "#000000",
  stroke: null,
  strokeWidth: 1,
  radius: 0,
});

function start() {
  let h: History<Canvas> = startHistory(createCanvas(400, 200));
  const edit = (e: Edit<Canvas>) => (h = applyEdit(h, e, h.past.length + 1));
  const layer = () => h.value.layers[0]!;
  return { edit, layer, get: () => h.value, undo: () => (h = undoStep(h)) };
}
const seq = (c: Canvas) => c.sequences[0]!;
const regionName = (c: Canvas, i: number) => c.regions.find((r) => r.id === seq(c).frames[i]!.region)!.name;

describe("frames drawn in place", () => {
  function walk() {
    const t = start();
    t.edit(addObject(t.layer().id, box("a")));
    const { edit } = newSequence("Walk", { x: 0, y: 0, width: 40, height: 60 }, ["a"]);
    t.edit(edit);
    return t;
  }

  it("groups the selection into the first frame, with the pivot at the bottom centre", () => {
    const t = walk();
    const c = t.get();
    const region = c.regions[0]!;
    expect(region).toMatchObject({ name: "Walk 1", pivot: { x: 20, y: 60 }, width: 40, height: 60 });
    const group = c.layers[0]!.objects[0] as Group;
    expect(group).toMatchObject({ type: "group", name: "Walk 1" });
    expect(group.children.map((o) => o.id)).toEqual(["a"]);
    expect(region.scope).toEqual([group.id]);
    expect(sequenceKind(c, seq(c))).toBe("place");
    expect(frameGroup(c, region, c.layers[0]!.id)).toBe(group);
  });

  it("duplicates a frame as an independent copy, in one undo step", () => {
    const t = walk();
    const before = t.get();
    const { edit } = duplicateFrame(before, seq(before).id, seq(before).frames[0]!.id);
    t.edit(edit);
    const c = t.get();
    expect(seq(c).frames).toHaveLength(2);
    const [first, second] = c.layers[0]!.objects as Group[];
    expect(second!.name).toBe("Walk 2");
    expect(second!.id).not.toBe(first!.id);
    expect(second!.children[0]!.id).not.toBe("a");
    expect(c.regions[1]).toMatchObject({
      name: "Walk 2",
      scope: [second!.id],
      x: 0,
      width: 40,
      pivot: { x: 20, y: 60 },
    });
    // Each frame hides the other's artwork, and nothing else.
    expect([...hiddenByFrame(c, seq(c), seq(c).frames[0]!.id)]).toEqual([second!.id]);
    t.undo();
    expect(t.get()).toEqual(before);
  });

  it("puts new artwork into the shown frame's group, making it in the same step", () => {
    const t = walk();
    const c = t.get();
    const { edit, frame } = newFrame(c, seq(c).id);
    t.edit(edit);
    const region = t.get().regions.find((r) => r.id === seq(t.get()).frames[1]!.region)!;
    expect(frame).toBe(seq(t.get()).frames[1]!.id);
    expect(region.scope).toEqual([]);
    t.edit(addObject({ id: t.layer().id, frame: { region: region.id, group: "g2", name: region.name } }, box("b")));
    const after = t.get();
    expect((after.layers[0]!.objects.at(-1) as Group).children.map((o) => o.id)).toEqual(["b"]);
    expect(after.regions.find((r) => r.id === region.id)!.scope).toEqual(["g2"]);
    // A second object joins the same group.
    t.edit(addObject({ id: t.layer().id, frame: { region: region.id, group: "g2", name: region.name } }, box("c")));
    expect((t.get().layers[0]!.objects.at(-1) as Group).children).toHaveLength(2);
    t.undo();
    t.undo();
    expect(t.get().regions.find((r) => r.id === region.id)!.scope).toEqual([]);
  });

  it("deletes a frame with its own artwork, and renumbers the rest", () => {
    const t = walk();
    let c = t.get();
    t.edit(duplicateFrame(c, seq(c).id, seq(c).frames[0]!.id).edit);
    c = t.get();
    t.edit(duplicateFrame(c, seq(c).id, seq(c).frames[1]!.id).edit);
    c = t.get();
    expect(c.layers[0]!.objects).toHaveLength(3);
    t.edit(deleteFrame(seq(c).id, seq(c).frames[0]!.id));
    c = t.get();
    expect(seq(c).frames).toHaveLength(2);
    expect(c.regions.map((r) => r.name)).toEqual(["Walk 1", "Walk 2"]);
    expect(c.layers[0]!.objects.map((o) => (o as Group).name)).toEqual(["Walk 1", "Walk 2"]);
    expect(JSON.stringify(c)).not.toContain('"a"');
  });

  it("keeps names changed by hand when frames move, and follows a renamed sequence", () => {
    const t = walk();
    let c = t.get();
    t.edit(newFrame(c, seq(c).id).edit);
    c = t.get();
    t.edit(newFrame(c, seq(c).id).edit);
    c = t.get();
    t.edit({
      label: "Rename",
      change: (d) => void (d.regions.find((r) => r.id === seq(c).frames[2]!.region)!.name = "Jump"),
    });
    t.edit(moveFrame(seq(c).id, seq(c).frames[2]!.id, 0));
    c = t.get();
    expect([0, 1, 2].map((i) => regionName(c, i))).toEqual(["Jump", "Walk 2", "Walk 3"]);
    // The regions list follows the frames.
    expect(c.regions.map((r) => r.name)).toEqual(["Jump", "Walk 2", "Walk 3"]);
    t.edit(renameSequence(seq(c).id, "Run"));
    c = t.get();
    expect([0, 1, 2].map((i) => regionName(c, i))).toEqual(["Jump", "Run 2", "Run 3"]);
    expect((c.layers[0]!.objects[0] as Group).name).toBe("Run 2");
  });
});

describe("frames laid out as a sheet", () => {
  function sheet() {
    const t = start();
    const regions = [0, 1].map((i) => createRegion(`Pose ${i}`, { x: i * 50, y: 10, width: 50, height: 40 }));
    for (const r of regions) t.edit(addRegion(r));
    t.edit(newSequenceFromRegions("Idle", [regions[0]!.id, regions[1]!.id]).edit);
    return t;
  }

  it("duplicates as a hold of the same region, and adds new frames beside the last", () => {
    const t = sheet();
    let c = t.get();
    expect(sequenceKind(c, seq(c))).toBe("sheet");
    t.edit(duplicateFrame(c, seq(c).id, seq(c).frames[0]!.id).edit);
    c = t.get();
    expect(seq(c).frames.map((f) => f.region)).toEqual([c.regions[0]!.id, c.regions[0]!.id, c.regions[1]!.id]);
    expect(c.regions).toHaveLength(2);
    t.edit(newFrame(c, seq(c).id).edit);
    c = t.get();
    expect(c.regions[2]).toMatchObject({ x: 100, y: 10, width: 50, height: 40 });
    expect(c.regions[2]!.scope).toBeUndefined();
  });

  it("keeps a region another frame shows, and drops frames of a deleted region", () => {
    const t = sheet();
    let c = t.get();
    t.edit(duplicateFrame(c, seq(c).id, seq(c).frames[0]!.id).edit);
    c = t.get();
    t.edit(deleteFrame(seq(c).id, seq(c).frames[0]!.id));
    c = t.get();
    expect(c.regions).toHaveLength(2);
    t.edit(deleteRegions([c.regions[0]!.id]));
    expect(seq(t.get()).frames.map((f) => f.region)).toEqual([c.regions[1]!.id]);
  });

  it("shares one region between two sequences", () => {
    const t = sheet();
    const c = t.get();
    t.edit(newSequenceFromRegions("Blink", [c.regions[1]!.id]).edit);
    t.edit(deleteFrame(seq(t.get()).id, seq(t.get()).frames[1]!.id));
    expect(t.get().regions).toHaveLength(2);
  });
});

describe("timing", () => {
  const walk: Sequence = {
    id: "s",
    name: "Walk",
    fps: 12,
    loop: true,
    frames: [
      { id: "1", region: "r" },
      { id: "2", region: "r", hold: 2 },
      { id: "3", region: "r" },
    ],
  };

  it("shows each frame for its hold, looping or stopping on the last", () => {
    const at = (s: Sequence, n: number) => frameAt(s, n / 12);
    expect([0, 1, 2, 3, 4, 5].map((n) => at(walk, n))).toEqual([0, 1, 1, 2, 0, 1]);
    expect([3, 4, 40].map((n) => at({ ...walk, loop: false }, n))).toEqual([2, 2, 2]);
    expect(frameMs(walk, walk.frames[1]!)).toBeCloseTo(166.667, 2);
    expect(frameAt({ ...walk, frames: [] }, 1)).toBe(-1);
  });

  it("changes a hold in whole frames, never below one", () => {
    const t = start();
    t.edit(newSequence("Walk", { x: 0, y: 0, width: 10, height: 10 }).edit);
    const s = seq(t.get());
    t.edit(setHold(s.id, s.frames[0]!.id, 2.6));
    expect(seq(t.get()).frames[0]!.hold).toBe(3);
    t.edit(setHold(s.id, s.frames[0]!.id, 0));
    expect(seq(t.get()).frames[0]!.hold).toBeUndefined();
  });

  it("adds up nudges, reading the hold as each one runs", () => {
    // A nudge reads the length in the document, not the one the panel last drew, so presses that land between
    // redraws still add up. Three in a row from one hold have to land on four, not two.
    const t = start();
    t.edit(newSequence("Walk", { x: 0, y: 0, width: 10, height: 10 }).edit);
    const s = seq(t.get());
    for (let i = 0; i < 3; i++) t.edit(nudgeHold(s.id, s.frames[0]!.id, 1));
    expect(seq(t.get()).frames[0]!.hold).toBe(4);
    for (let i = 0; i < 5; i++) t.edit(nudgeHold(s.id, s.frames[0]!.id, -1));
    expect(seq(t.get()).frames[0]!.hold).toBeUndefined();
  });
});

it("hides items for showing only, keeping parts that do not change", () => {
  const c: Canvas = {
    ...createCanvas(10, 10),
    layers: [
      { id: "L", name: "L", visible: true, locked: false, opacity: 1, objects: [box("a"), box("b")] },
      { id: "M", name: "M", visible: true, locked: false, opacity: 1, objects: [box("c")] },
    ],
  };
  const shown = hideItems(c, new Set(["b"]));
  expect(shown.layers[0]!.objects.map((o) => (o as Rectangle).visible)).toEqual([true, false]);
  expect(shown.layers[0]!.objects[0]).toBe(c.layers[0]!.objects[0]);
  expect(shown.layers[1]).toBe(c.layers[1]);
  expect(hideItems(c, new Set())).toBe(c);
  expect(c.layers[0]!.objects[1]).toMatchObject({ visible: true, transform: [1, 0, 0, 1, 0, 0] });
  expect(IDENTITY).toEqual([1, 0, 0, 1, 0, 0]);
});

it("reads and writes sequences, leaving defaults out and keeping unknown fields", () => {
  const c: Canvas = {
    ...createCanvas(10, 10),
    sequences: [
      {
        id: "s1",
        name: "Walk",
        fps: 12,
        loop: false,
        frames: [
          { id: "f1", region: "r1", hold: 2, extra: { ease: 1 } },
          { id: "f2", region: "r1" },
        ],
        extra: { track: "a" },
      },
    ],
  };
  const json = canvasTo(c) as { sequences: unknown[] };
  expect(json.sequences[0]).toEqual({
    id: "s1",
    name: "Walk",
    fps: 12,
    loop: false,
    frames: [
      { id: "f1", region: "r1", hold: 2, ease: 1 },
      { id: "f2", region: "r1" },
    ],
    track: "a",
  });
  expect(canvasFrom(JSON.parse(JSON.stringify(json))).sequences).toEqual(c.sequences);
  expect(() =>
    canvasFrom({ ...json, sequences: [{ id: "s1", name: "W", frames: [{ id: "f1", region: "r1", hold: 1.5 }] }] }),
  ).toThrow();
  expect((canvasTo(createCanvas(10, 10)) as { sequences?: unknown }).sequences).toBeUndefined();
});

describe("a canvas laid out as a sheet of frames", () => {
  it("lays square frames out with no empty cells, wider than tall", () => {
    expect(sheetColumns(8, 512, 512)).toBe(4);
    expect(sheetColumns(12, 512, 512)).toBe(4);
    expect(sheetColumns(4, 512, 512)).toBe(2);
    expect(sheetColumns(1, 512, 512)).toBe(1);
  });

  it("allows an empty cell or two when the count will not divide, rather than a long strip", () => {
    expect(sheetColumns(7, 512, 512)).toBe(3);
    expect(sheetColumns(5, 512, 512)).toBe(3);
  });

  it("takes the shape of the frame into account", () => {
    // Tall frames fit more across before the sheet stops being square.
    expect(sheetColumns(8, 256, 1024)).toBe(8);
    expect(sheetColumns(8, 1024, 256)).toBe(2);
  });

  it("gives every region of the sheet a name and a box of its own, abutting", () => {
    const sheet = regionSheet(6, 400, 300);
    // Two across and three down is closer to square than three across and two down, for boxes this shape.
    expect([sheet.width, sheet.height]).toEqual([800, 900]);
    expect(sheet.regions.map((r) => [r.x, r.y])).toEqual([
      [0, 0],
      [400, 0],
      [0, 300],
      [400, 300],
      [0, 600],
      [400, 600],
    ]);
    expect(sheet.regions.map((r) => r.name)).toEqual([
      "Region 1",
      "Region 2",
      "Region 3",
      "Region 4",
      "Region 5",
      "Region 6",
    ]);
    // No scope, so each region draws whatever is in its box, which is what a sheet means.
    expect(sheet.regions.every((r) => r.scope === undefined && r.include)).toBe(true);
  });

  it("makes no sequence, so a sheet of regions does not animate until one is made from them", () => {
    const sheet = regionSheet(4, 100, 100);
    const canvas = { ...createCanvas(sheet.width, sheet.height), regions: sheet.regions };
    expect(canvas.sequences).toEqual([]);
    const { sequence } = newSequenceFromRegions(
      "Walk",
      sheet.regions.map((r) => r.id),
    );
    expect(sequenceKind({ ...canvas, sequences: [sequence] }, sequence)).toBe("sheet");
  });
});

describe("a canvas laid out as a grid of named boxes", () => {
  it("lays the names out in order, as square as the count allows", () => {
    const sheet = regionGrid(["Neutral", "Happy", "Sad", "Angry"], 768, 1024);
    // Tall boxes two across come out closer to square than four across or one.
    expect([sheet.width, sheet.height]).toEqual([1536, 2048]);
    expect(sheet.regions.map((r) => [r.name, r.x, r.y])).toEqual([
      ["Neutral", 0, 0],
      ["Happy", 768, 0],
      ["Sad", 0, 1024],
      ["Angry", 768, 1024],
    ]);
  });

  it("stands at one box with no names at all, rather than a canvas of no size", () => {
    const sheet = regionGrid([], 512, 512);
    expect([sheet.width, sheet.height]).toEqual([512, 512]);
    expect(sheet.regions.map((r) => r.name)).toEqual(["Region 1"]);
  });
});

describe("a canvas laid out as rows", () => {
  it("gives each row a line of its own, as long as that row needs", () => {
    const sheet = regionRows(
      [
        { name: "Walk Front", count: 4 },
        { name: "Idle Front", count: 2 },
      ],
      512,
      512,
    );
    // The longest row sets the width, so the short one leaves the rest of its line empty.
    expect([sheet.width, sheet.height]).toEqual([2048, 1024]);
    expect(sheet.regions.map((r) => [r.x, r.y])).toEqual([
      [0, 0],
      [512, 0],
      [1024, 0],
      [1536, 0],
      [0, 512],
      [512, 512],
    ]);
    expect(sheet.regions.map((r) => r.name)).toEqual([
      "Walk Front 1",
      "Walk Front 2",
      "Walk Front 3",
      "Walk Front 4",
      "Idle Front 1",
      "Idle Front 2",
    ]);
    // No scope, so each region draws whatever is in its box, as a sheet means.
    expect(sheet.regions.every((r) => r.scope === undefined && r.include)).toBe(true);
  });

  it("names a row of one for the row, since a lone box is the first of nothing", () => {
    const sheet = regionRows(
      [
        { name: "Neutral", count: 1 },
        { name: "Happy", count: 1 },
      ],
      768,
      1024,
    );
    expect([sheet.width, sheet.height]).toEqual([768, 2048]);
    expect(sheet.regions.map((r) => r.name)).toEqual(["Neutral", "Happy"]);
  });

  it("leaves out a row asked for nothing, line and all", () => {
    const sheet = regionRows(
      [
        { name: "Walk Left", count: 2 },
        { name: "Idle Left", count: 0 },
        { name: "Walk Right", count: 2 },
      ],
      100,
      100,
    );
    expect(sheet.rows.map((r) => r.name)).toEqual(["Walk Left", "Walk Right"]);
    expect([sheet.width, sheet.height]).toEqual([200, 200]);
    // The rows that stay close up, rather than leaving a blank line where the idle was.
    expect(sheet.regions.map((r) => r.y)).toEqual([0, 0, 100, 100]);
  });

  it("keeps the rows beside their regions, so a sequence can be made of each", () => {
    const sheet = regionRows(
      [
        { name: "Walk Front", count: 3 },
        { name: "Walk Back", count: 3 },
      ],
      64,
      64,
    );
    const canvas = { ...createCanvas(sheet.width, sheet.height), regions: sheet.regions };
    const sequences = sheet.rows.map(
      (row) =>
        newSequenceFromRegions(
          row.name,
          row.regions.map((r) => r.id),
        ).sequence,
    );
    expect(sequences.map((s) => s.name)).toEqual(["Walk Front", "Walk Back"]);
    expect(sequences.every((s) => sequenceKind({ ...canvas, sequences }, s) === "sheet")).toBe(true);
    expect(sequences.flatMap((s) => s.frames.map((f) => f.region))).toEqual(sheet.regions.map((r) => r.id));
  });

  it("stands at one box with no rows at all, rather than a canvas of no size", () => {
    const sheet = regionRows([], 512, 512);
    expect([sheet.width, sheet.height, sheet.regions.length]).toEqual([1, 1, 0]);
  });
});
