// Cuts a sheet of artwork into regions, one per cell, so somebody else's sheet can be traced and exported.
import type { Canvas } from "@kinda-sketchy/document";
import { Dialog } from "@kinda-sketchy/ui";
import { useState } from "react";
import type { OpenProject } from "../project/workspace";
import type { Editing } from "./editing";
import { cellSize, DEFAULT_GRID, fits, pickedSheet, sliceSheet, type SheetGrid } from "./sheets";

interface Props {
  project: OpenProject;
  canvas: Canvas;
  editing: Editing;
  onClose: () => void;
}

/** A whole number of pixels, or null for anything else typed in. */
const whole = (text: string, least: number) => {
  const n = Number(text);
  return Number.isInteger(n) && n >= least ? n : null;
};

export function SliceSheetDialog({ project, canvas, editing, onClose }: Props) {
  const sheet = pickedSheet(canvas, editing.current().selection);
  const [typed, setTyped] = useState({
    columns: String(DEFAULT_GRID.columns),
    rows: String(DEFAULT_GRID.rows),
    margin: String(DEFAULT_GRID.margin),
    spacing: String(DEFAULT_GRID.spacing),
  });
  const read = {
    columns: whole(typed.columns, 1),
    rows: whole(typed.rows, 1),
    margin: whole(typed.margin, 0),
    spacing: whole(typed.spacing, 0),
  };
  const grid: SheetGrid | null =
    read.columns !== null && read.rows !== null && read.margin !== null && read.spacing !== null
      ? (read as SheetGrid)
      : null;
  const room = sheet && grid ? fits(sheet.picture, grid) : false;
  const cell = sheet && grid ? cellSize(sheet.picture, grid) : null;

  const slice = () => {
    if (!sheet || !grid || !room) return;
    onClose();
    const { edit, ids } = sliceSheet(canvas, sheet, grid);
    project.doc.editCanvas(canvas.id, edit);
    // The region tool shows the new regions and lets them be adjusted straight away.
    if (ids[0]) editing.selectRegion(ids[0]);
    editing.setTool("region");
  };

  const field = (label: string, key: keyof typeof typed) => (
    <label>
      {label}
      <input
        type="text"
        inputMode="numeric"
        data-autofocus={key === "columns" ? "" : undefined}
        aria-invalid={read[key] === null}
        value={typed[key]}
        onChange={(e) => setTyped({ ...typed, [key]: e.target.value })}
      />
    </label>
  );

  return (
    <Dialog
      title="Slice Sheet"
      onClose={onClose}
      buttons={
        <>
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!room || project.readOnly !== null} onClick={slice}>
            Slice
          </button>
        </>
      }
    >
      {sheet === null ? (
        <p>Select one reference picture to slice.</p>
      ) : (
        <>
          <form className="form" onSubmit={(e) => (e.preventDefault(), slice())}>
            {field("Columns", "columns")}
            {field("Rows", "rows")}
            {field("Margin", "margin")}
            {field("Spacing", "spacing")}
          </form>
          <p>
            {room && grid && cell
              ? `${grid.columns * grid.rows} regions from “${sheet.name}”, each ${Math.round(cell.width)} by ${Math.round(cell.height)} pixels of the picture.`
              : "That grid leaves no room for cells."}
          </p>
        </>
      )}
    </Dialog>
  );
}
