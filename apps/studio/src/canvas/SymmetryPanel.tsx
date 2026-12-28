// The mirror or turn new artwork is copied about. A canvas has one or none, and having one means it is in use.
// Symmetry belongs to the canvas, so it is saved with the drawing and undone through its history.
import {
  setSymmetry,
  SYMMETRY_KINDS,
  WAYS_MAX,
  WAYS_MIN,
  type Canvas,
  type Edit,
  type SymmetryKind,
} from "@kinda-sketchy/document";
import { createSymmetry } from "@kinda-sketchy/editor";
import { Slider, TrashIcon } from "@kinda-sketchy/ui";
import { useStore } from "zustand";
import type { OpenProject } from "../project/workspace";
import type { Editing } from "./editing";

interface Props {
  project: OpenProject;
  editing: Editing;
}

const SYMMETRY_NOTES: Record<SymmetryKind, { label: string; note: string }> = {
  vertical: { label: "Vertical", note: "Mirrored left to right, about a line down the canvas." },
  horizontal: { label: "Horizontal", note: "Mirrored top to bottom, about a line across the canvas." },
  quadrant: { label: "Quadrant", note: "Mirrored both ways at once, making four of everything." },
  radial: { label: "Radial", note: "Turned evenly all the way round, for wheels and flowers." },
};

export function SymmetryPanel({ project, editing }: Props) {
  const pane = useStore(editing.store, (s) => s.panes[s.focused]);
  const canvas = pane?.canvas ? project.state.canvases[pane.canvas] : undefined;
  const readOnly = project.readOnly !== null;
  if (!canvas) return null;
  const edit = (e: Edit<Canvas>) => !readOnly && project.doc.editCanvas(canvas.id, e);
  const symmetry = canvas.symmetry;

  return (
    <div className="guides-panel">
      <section>
        <div className="kind-choices small">
          {SYMMETRY_KINDS.map((kind) => (
            <button
              key={kind}
              type="button"
              className={`kind${symmetry?.kind === kind ? " on" : ""}`}
              aria-pressed={symmetry?.kind === kind}
              disabled={readOnly}
              title={SYMMETRY_NOTES[kind].note}
              onClick={() =>
                edit(
                  setSymmetry(symmetry?.kind === kind ? null : { ...createSymmetry(kind, canvas), ...symmetry, kind }),
                )
              }
            >
              <strong>{SYMMETRY_NOTES[kind].label}</strong>
            </button>
          ))}
        </div>
        {symmetry && (
          <>
            {symmetry.kind === "radial" && (
              <Slider
                label="Ways round"
                min={WAYS_MIN}
                max={WAYS_MAX}
                step={1}
                value={symmetry.ways}
                disabled={readOnly}
                onChange={(ways) => edit(setSymmetry({ ...symmetry, ways: Math.round(ways) }))}
              />
            )}
            <p className="hint">
              Centre: {Math.round(symmetry.x)}, {Math.round(symmetry.y)}
            </p>
            <button type="button" className="ghost small" disabled={readOnly} onClick={() => edit(setSymmetry(null))}>
              <TrashIcon /> Clear symmetry
            </button>
          </>
        )}
      </section>
    </div>
  );
}
