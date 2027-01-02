import { createCanvas, createRegion, type Canvas } from "@kinda-sketchy/document";
import { produce } from "immer";
import { describe, expect, it } from "vitest";
import { isEnabled } from "../commands/commands";
import { testApp } from "../commands/testing";
import { cellSize, fits, pickedSheet, sheetCells, sliceSheet, type SheetGrid } from "./sheets";

const IDENTITY = [1, 0, 0, 1, 0, 0] as const;

const sheet = {
  type: "reference" as const,
  id: "ref",
  name: "Walk",
  transform: [1, 0, 0, 1, 0, 0] as [number, number, number, number, number, number],
  opacity: 1,
  visible: true,
  locked: false,
  file: "walk.png",
  width: 400,
  height: 200,
};

const grid = (over: Partial<SheetGrid> = {}): SheetGrid => ({ columns: 4, rows: 2, margin: 0, spacing: 0, ...over });

const apply = (canvas: Canvas, edit: ReturnType<typeof sliceSheet>["edit"]) =>
  produce(canvas, (c) => void edit.change(c));

describe("working out the cells", () => {
  it("divides the picture into even cells", () => {
    expect(cellSize(sheet, grid())).toEqual({ width: 100, height: 100 });
    expect(sheetCells(sheet, grid(), IDENTITY)).toHaveLength(8);
    expect(sheetCells(sheet, grid(), IDENTITY)[5]).toEqual({ x: 100, y: 100, width: 100, height: 100 });
  });

  it("takes the margin off the outside and the spacing out of the middle", () => {
    // 400 across, less 10 at each side and three gaps of 4 between four cells: 368 over four.
    expect(cellSize(sheet, grid({ margin: 10, spacing: 4 }))).toEqual({ width: 92, height: 88 });
    const [first, second] = sheetCells(sheet, grid({ margin: 10, spacing: 4 }), IDENTITY);
    expect(first).toMatchObject({ x: 10, y: 10, width: 92 });
    expect(second!.x).toBe(106);
  });

  it("follows the sheet's own place and size on the canvas", () => {
    const cells = sheetCells(sheet, grid(), [0.5, 0, 0, 0.5, 20, 30]);
    expect(cells[0]).toEqual({ x: 20, y: 30, width: 50, height: 50 });
    expect(cells[7]).toEqual({ x: 170, y: 80, width: 50, height: 50 });
  });

  it("boxes a turned sheet, since a region is always square to the canvas", () => {
    // A quarter turn: the first cell sits to the left of where it was, and keeps its size.
    const cells = sheetCells(sheet, { columns: 2, rows: 1, margin: 0, spacing: 0 }, [0, 1, -1, 0, 0, 0]);
    expect(cells[0]).toEqual({ x: -200, y: 0, width: 200, height: 200 });
  });

  it("says when a grid leaves no room", () => {
    expect(fits(sheet, grid())).toBe(true);
    expect(fits(sheet, grid({ margin: 200 }))).toBe(false);
    expect(fits(sheet, grid({ columns: 500 }))).toBe(false);
    expect(fits(sheet, grid({ columns: 0 }))).toBe(false);
  });
});

describe("slicing", () => {
  it("makes one region per cell, named after the sheet and numbered across then down", () => {
    const canvas = createCanvas(400, 200);
    const { edit, ids } = sliceSheet(canvas, { picture: sheet, name: "Walk", matrix: IDENTITY }, grid());
    const after = apply(canvas, edit);
    expect(after.regions).toHaveLength(8);
    expect(after.regions.map((r) => r.name)).toEqual([
      "Walk 1",
      "Walk 2",
      "Walk 3",
      "Walk 4",
      "Walk 5",
      "Walk 6",
      "Walk 7",
      "Walk 8",
    ]);
    expect(after.regions[4]).toMatchObject({ x: 0, y: 100, width: 100, height: 100, include: true });
    expect(ids).toEqual(after.regions.map((r) => r.id));
  });

  it("leaves a region already named where it is", () => {
    const canvas = {
      ...createCanvas(400, 200),
      regions: [createRegion("Walk 2", { x: 0, y: 0, width: 4, height: 4 })],
    };
    const after = apply(canvas, sliceSheet(canvas, { picture: sheet, name: "Walk", matrix: IDENTITY }, grid()).edit);
    expect(after.regions.map((r) => r.name)).toEqual([
      "Walk 2",
      "Walk 1",
      "Walk 3",
      "Walk 4",
      "Walk 5",
      "Walk 6",
      "Walk 7",
      "Walk 8",
      "Walk 9",
    ]);
  });

  it("rounds a cell out to whole pixels, as regions are whole pixels", () => {
    const canvas = createCanvas(400, 200);
    const odd = { columns: 3, rows: 1, margin: 0, spacing: 0 };
    const after = apply(canvas, sliceSheet(canvas, { picture: sheet, name: "Odd", matrix: IDENTITY }, odd).edit);
    expect(after.regions.map((r) => [r.x, r.width])).toEqual([
      [0, 134],
      [133, 134],
      [266, 134],
    ]);
  });

  it("is one step in the undo list", () => {
    const canvas = createCanvas(400, 200);
    expect(sliceSheet(canvas, { picture: sheet, name: "Walk", matrix: IDENTITY }, grid()).edit.label).toBe(
      "Slice Sheet",
    );
  });
});

describe("the Slice Sheet command", () => {
  /** A project with one sheet and one shape on its canvas. */
  const ready = async () => {
    const app = testApp();
    await app.workspace.newProject();
    const project = () => app.workspace.store.getState().project!;
    const id = project().canvas!;
    project().doc.editCanvas(id, {
      label: "Add",
      change: (c) => {
        c.layers[0]!.objects.push(
          { ...sheet, transform: [1, 0, 0, 1, 0, 0] },
          {
            type: "rect",
            id: "box",
            transform: [1, 0, 0, 1, 0, 0],
            opacity: 1,
            visible: true,
            locked: false,
            fill: "#000000",
            stroke: null,
            strokeWidth: 1,
            width: 4,
            height: 4,
            radius: 0,
          },
        );
      },
    });
    return { ...app, project, canvasNow: () => project().state.canvases[id]! };
  };
  const command = (app: Awaited<ReturnType<typeof ready>>) => app.commands.get("region.slice-sheet");

  it("is on for one selected sheet and off for anything else", async () => {
    const app = await ready();
    expect(isEnabled(command(app))).toBe(false);
    app.canvas.editing.select(["box"]);
    expect(isEnabled(command(app))).toBe(false);
    app.canvas.editing.select(["ref", "box"]);
    expect(isEnabled(command(app))).toBe(false);
    app.canvas.editing.select(["ref"]);
    expect(isEnabled(command(app))).toBe(true);
  });

  it("opens the dialog rather than slicing on a guess", async () => {
    const app = await ready();
    app.canvas.editing.select(["ref"]);
    app.commands.run("region.slice-sheet");
    expect(app.view.getState().dialog).toBe("slice-sheet");
    expect(app.canvasNow().regions).toEqual([]);
  });

  it("finds the sheet the user picked, with where it sits on the canvas", async () => {
    const app = await ready();
    expect(pickedSheet(app.canvasNow(), ["ref"])).toMatchObject({ name: "Walk", picture: { file: "walk.png" } });
    expect(pickedSheet(app.canvasNow(), ["box"])).toBeNull();
    expect(pickedSheet(app.canvasNow(), [])).toBeNull();
  });
});
