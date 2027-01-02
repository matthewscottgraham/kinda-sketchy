// Cutting a sheet of artwork into regions. A sheet somebody sent you comes in as a reference picture; slicing it
// gives one region per cell, so the frames can be traced, exported and turned into a sequence.
import {
  addRegion,
  createRegion,
  findObject,
  type Canvas,
  type Edit,
  type Id,
  type Reference,
} from "@kinda-sketchy/document";
import { apply, type Matrix, type Rect } from "@kinda-sketchy/geometry";

/** A sheet to slice: the one reference picture selected on the canvas, with where it sits. */
export function pickedSheet(
  canvas: Canvas,
  selection: readonly Id[],
): { picture: Reference; name: string; matrix: Matrix } | null {
  if (selection.length !== 1) return null;
  const found = findObject(canvas, selection[0]!);
  if (found?.object.type !== "reference") return null;
  return { picture: found.object, name: found.object.name ?? "Sheet", matrix: found.matrix };
}

/** How a sheet is laid out, in the picture's own pixels, the way sheets are usually written down. */
export interface SheetGrid {
  readonly columns: number;
  readonly rows: number;
  /** Empty space around the whole sheet. */
  readonly margin: number;
  /** Empty space between one cell and the next. */
  readonly spacing: number;
}

export const DEFAULT_GRID: SheetGrid = { columns: 4, rows: 4, margin: 0, spacing: 0 };

/** One cell's size, in the picture's own pixels. It can come out at nothing when the spacing eats the sheet. */
export function cellSize(picture: { width: number; height: number }, grid: SheetGrid) {
  const across = picture.width - 2 * grid.margin - (grid.columns - 1) * grid.spacing;
  const down = picture.height - 2 * grid.margin - (grid.rows - 1) * grid.spacing;
  return { width: across / Math.max(1, grid.columns), height: down / Math.max(1, grid.rows) };
}

/** Whether a grid cuts the picture into cells with any room in them. */
export const fits = (picture: { width: number; height: number }, grid: SheetGrid) => {
  const { width, height } = cellSize(picture, grid);
  return grid.columns >= 1 && grid.rows >= 1 && width >= 1 && height >= 1;
};

/**
 * Every cell of the grid, on the canvas. The picture's own pixels are put through its transform, so a sheet that
 * has been moved or resized still slices where it is shown. A turned sheet gives the box around each cell, since
 * a region is always square to the canvas.
 */
export function sheetCells(picture: { width: number; height: number }, grid: SheetGrid, matrix: Matrix): Rect[] {
  const cell = cellSize(picture, grid);
  const out: Rect[] = [];
  for (let row = 0; row < grid.rows; row++)
    for (let column = 0; column < grid.columns; column++) {
      const x = grid.margin + column * (cell.width + grid.spacing);
      const y = grid.margin + row * (cell.height + grid.spacing);
      const corners = [
        apply(matrix, { x, y }),
        apply(matrix, { x: x + cell.width, y }),
        apply(matrix, { x: x + cell.width, y: y + cell.height }),
        apply(matrix, { x, y: y + cell.height }),
      ];
      const xs = corners.map((p) => p.x);
      const ys = corners.map((p) => p.y);
      const left = Math.min(...xs);
      const top = Math.min(...ys);
      out.push({ x: left, y: top, width: Math.max(...xs) - left, height: Math.max(...ys) - top });
    }
  return out;
}

/** Names the cells after the sheet, numbered across then down, without treading on a region already named. */
function cellNames(canvas: Canvas, sheet: string, count: number): string[] {
  const taken = new Set(canvas.regions.map((r) => r.name));
  const out: string[] = [];
  for (let i = 1; out.length < count; i++) {
    const name = `${sheet} ${i}`;
    if (!taken.has(name)) {
      taken.add(name);
      out.push(name);
    }
  }
  return out;
}

/** Cuts a sheet into regions, one per cell, as one undo step. */
export function sliceSheet(
  canvas: Canvas,
  sheet: { picture: Reference; name: string; matrix: Matrix },
  grid: SheetGrid,
): { edit: Edit<Canvas>; ids: Id[] } {
  const cells = sheetCells(sheet.picture, grid, sheet.matrix);
  const names = cellNames(canvas, sheet.name, cells.length);
  const regions = cells.map((box, i) => createRegion(names[i]!, box));
  return {
    edit: {
      label: "Slice Sheet",
      change: (c) => regions.forEach((r) => addRegion(r).change(c)),
    },
    ids: regions.map((r) => r.id),
  };
}
