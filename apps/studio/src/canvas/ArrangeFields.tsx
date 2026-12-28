// Position, size and angle of the selection, typed in or dragged. Each change made here is one undo step, and
// a whole drag counts as one.
import { arrangeEdit, arrangement } from "@kinda-sketchy/editor";
import { useState } from "react";
import { useStore } from "zustand";
import type { OpenProject } from "../project/workspace";
import { numberDragOf } from "../shell/numberDrag";
import type { Editing } from "./editing";

type Key = "x" | "y" | "width" | "height" | "angle";

const LABELS: Record<Key, { short: string; long: string }> = {
  x: { short: "X", long: "Position across" },
  y: { short: "Y", long: "Position down" },
  width: { short: "W", long: "Width" },
  height: { short: "H", long: "Height" },
  angle: { short: "°", long: "Angle" },
};

const shown = (v: number) => String(Math.round(v * 100) / 100);

/**
 * A number that changes the selection when Return is pressed or the field is left, so a half-typed number is
 * never used. Escape puts it back. Dragging it changes the selection as it goes: there is no half-typed number
 * to guard against, and watching the shape move is the point of dragging.
 */
function NumberBox({
  name,
  value,
  onCommit,
}: {
  name: Key;
  value: number | null;
  onCommit: (v: number, gesture?: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const take = (text: string, gesture?: string) => {
    const v = Number(text);
    if (value !== null && text.trim() !== "" && Number.isFinite(v) && shown(v) !== shown(value)) onCommit(v, gesture);
  };
  const commit = () => {
    if (draft === null) return;
    setDraft(null);
    take(draft);
  };
  return (
    <label className="number-field compact" title={LABELS[name].long}>
      <span aria-hidden>{LABELS[name].short}</span>
      <input
        type="text"
        inputMode="decimal"
        aria-label={LABELS[name].long}
        // Several objects have no single angle.
        disabled={value === null}
        value={draft ?? (value === null ? "" : shown(value))}
        onChange={(e) => {
          const drag = numberDragOf(e.target);
          if (drag) take(e.target.value, drag);
          else setDraft(e.target.value);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") {
            e.stopPropagation();
            setDraft(null);
          }
        }}
      />
    </label>
  );
}

/** The selection's place and size. With nothing selected there is nothing to arrange, so it says so instead. */
export function ArrangeFields({ project, editing }: { project: OpenProject; editing: Editing }) {
  const pane = useStore(editing.store, (s) => s.pane);
  const canvas = pane?.canvas ? project.state.canvases[pane.canvas] : undefined;
  const now = canvas && pane?.selection.length ? arrangement(canvas, pane.selection) : null;
  if (!now) return null;
  const set = (key: Key, value: number, gesture?: string) => {
    const edit = canvas && pane && arrangeEdit(canvas, pane.selection, { [key]: value });
    // One drag of a field is one undo step, however many values it passed through on the way.
    if (canvas && edit) project.doc.editCanvas(canvas.id, edit, gesture && `${key}-${gesture}`);
  };
  const values: [Key, number | null][] = [
    ["x", now.box.x],
    ["y", now.box.y],
    ["width", now.width],
    ["height", now.height],
    ["angle", now.angle],
  ];
  return (
    <fieldset className="arrange-fields" disabled={project.readOnly !== null} aria-label="Position and size">
      {values.map(([key, value]) => (
        <NumberBox key={key} name={key} value={value} onCommit={(v, gesture) => set(key, v, gesture)} />
      ))}
    </fieldset>
  );
}
