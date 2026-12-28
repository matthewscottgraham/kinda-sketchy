// Position, size and angle of the selection, typed in. Each change made here is one undo step.
import { arrangeEdit, arrangement } from "@kinda-sketchy/editor";
import { useState } from "react";
import { useStore } from "zustand";
import type { OpenProject } from "../project/workspace";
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

/** A number that changes the selection only when Return is pressed or the field is left. Escape puts it back. */
function NumberBox({ name, value, onCommit }: { name: Key; value: number | null; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const v = Number(draft);
    setDraft(null);
    if (value !== null && draft.trim() !== "" && Number.isFinite(v) && shown(v) !== shown(value)) onCommit(v);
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
        onChange={(e) => setDraft(e.target.value)}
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
  if (!now) return <span className="tool-hint">Select something to place and size it by hand.</span>;
  const set = (key: Key, value: number) => {
    const edit = canvas && pane && arrangeEdit(canvas, pane.selection, { [key]: value });
    if (canvas && edit) project.doc.editCanvas(canvas.id, edit);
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
        <NumberBox key={key} name={key} value={value} onCommit={(v) => set(key, v)} />
      ))}
    </fieldset>
  );
}
