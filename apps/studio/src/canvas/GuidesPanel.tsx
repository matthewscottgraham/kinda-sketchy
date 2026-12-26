// The lines drawn to work against: the grid, the straight guides, the perspective and the symmetry.
// None of them is exported. The grid, snapping and the lock belong to the app; the rest belong to the canvas.
import {
  deleteGuides,
  RAYS_MAX,
  RAYS_MIN,
  setPerspective,
  setRays,
  setSymmetry,
  SYMMETRY_KINDS,
  WAYS_MAX,
  WAYS_MIN,
  type Canvas,
  type Edit,
  type SymmetryKind,
} from "@kinda-sketchy/document";
import { createPerspective, createSymmetry, onHorizon, symmetryCount, vanishingAt } from "@kinda-sketchy/editor";
import { Slider, TrashIcon } from "@kinda-sketchy/ui";
import type { StoreApi } from "zustand/vanilla";
import { useStore } from "zustand";
import type { OpenProject } from "../project/workspace";
import type { Editing } from "./editing";
import { GRID_MAX, GRID_MIN, type CanvasPreferences } from "./preferences";

interface Props {
  project: OpenProject;
  editing: Editing;
  preferences: StoreApi<CanvasPreferences>;
}

const SYMMETRY_NOTES: Record<SymmetryKind, { label: string; note: string }> = {
  vertical: { label: "Vertical", note: "Mirrored left to right, about a line down the canvas." },
  horizontal: { label: "Horizontal", note: "Mirrored top to bottom, about a line across the canvas." },
  quadrant: { label: "Quadrant", note: "Mirrored both ways at once, making four of everything." },
  radial: { label: "Radial", note: "Turned evenly all the way round, for wheels and flowers." },
};

const KINDS: readonly { kind: 1 | 2 | 3; label: string; note: string }[] = [
  { kind: 1, label: "One point", note: "Looking straight at a wall, with depth running to one point." },
  { kind: 2, label: "Two points", note: "Looking at a corner, with each wall running to its own point." },
  { kind: 3, label: "Three points", note: "Looking up or down as well, so uprights lean towards a third point." },
];

export function GuidesPanel({ project, editing, preferences }: Props) {
  const pane = useStore(editing.store, (s) => s.panes[s.focused]);
  const prefs = useStore(preferences);
  const canvas = pane?.canvas ? project.state.canvases[pane.canvas] : undefined;
  const readOnly = project.readOnly !== null;
  if (!canvas) return null;
  const edit = (e: Edit<Canvas>) => !readOnly && project.doc.editCanvas(canvas.id, e);
  const perspective = canvas.perspective;
  const symmetry = canvas.symmetry;

  return (
    <div className="guides-panel">
      <section>
        <h3>Grid</h3>
        <label className="swatch-field">
          <input
            type="checkbox"
            checked={prefs.grid.show}
            onChange={(e) => preferences.setState((s) => ({ grid: { ...s.grid, show: e.target.checked } }))}
          />
          Show grid
        </label>
        <label className="text-field">
          Spacing
          <input
            type="number"
            min={GRID_MIN}
            max={GRID_MAX}
            value={prefs.grid.size}
            onChange={(e) => {
              const size = Number(e.target.value);
              if (size >= GRID_MIN && size <= GRID_MAX) preferences.setState((s) => ({ grid: { ...s.grid, size } }));
            }}
          />
        </label>
        <label className="swatch-field">
          <input
            type="checkbox"
            checked={prefs.snap}
            onChange={(e) => preferences.setState({ snap: e.target.checked })}
          />
          Snapping
        </label>
      </section>

      <section>
        <h3>Straight guides</h3>
        <label className="swatch-field">
          <input
            type="checkbox"
            checked={prefs.guidesLocked}
            onChange={(e) => preferences.setState({ guidesLocked: e.target.checked })}
          />
          Lock every guide
        </label>
        {canvas.guides.length === 0 ? (
          <p className="hint">None yet. Add one from the View menu, then drag it where you want it.</p>
        ) : (
          <>
            <p className="hint">
              {canvas.guides.filter((g) => g.axis === "x").length} down,{" "}
              {canvas.guides.filter((g) => g.axis === "y").length} across. Drag one off the pane to remove it.
            </p>
            <button
              type="button"
              className="ghost small"
              disabled={readOnly}
              onClick={() => edit(deleteGuides(canvas.guides.map((g) => g.id)))}
            >
              <TrashIcon /> Clear guides
            </button>
          </>
        )}
      </section>

      <section>
        <h3>Perspective</h3>
        <div className="kind-choices small">
          {KINDS.map((k) => (
            <button
              key={k.kind}
              type="button"
              className="kind"
              disabled={readOnly}
              title={k.note}
              onClick={() => {
                preferences.setState({ perspective: true });
                edit(setPerspective(createPerspective(k.kind, canvas)));
              }}
            >
              <strong>{k.label}</strong>
            </button>
          ))}
        </div>
        {!perspective ? (
          <p className="hint">Pick one to lay vanishing points over the canvas. They are never exported.</p>
        ) : (
          <>
            <label className="swatch-field">
              <input
                type="checkbox"
                checked={prefs.perspective}
                onChange={(e) => preferences.setState({ perspective: e.target.checked })}
              />
              Show perspective
            </label>
            <Slider
              label="Lines"
              min={RAYS_MIN}
              max={RAYS_MAX}
              step={1}
              value={perspective.rays}
              disabled={readOnly}
              onChange={(rays) => edit(setRays(Math.round(rays)))}
            />
            <ul className="vanishing-points">
              {perspective.points.map((v, i) => {
                const at = vanishingAt(perspective, v);
                return (
                  <li key={v.id}>
                    Point {i + 1}: {Math.round(at.x)}, {Math.round(at.y)}
                    {onHorizon(v) && " (on the eye line)"}
                  </li>
                );
              })}
              <li>Eye line: {Math.round(perspective.horizon)} down</li>
            </ul>
            <button
              type="button"
              className="ghost small"
              disabled={readOnly}
              onClick={() => edit(setPerspective(null))}
            >
              <TrashIcon /> Clear perspective
            </button>
          </>
        )}
      </section>

      <section>
        <h3>Symmetry</h3>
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
        {!symmetry ? (
          <p className="hint">
            With symmetry on, each stroke and shape arrives as separate copies, so they can be edited apart afterwards.
          </p>
        ) : (
          <>
            <p className="hint">
              Each stroke and shape arrives as {symmetryCount(symmetry)} separate copies. Drag the centre with the
              Select tool to move it.
            </p>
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
