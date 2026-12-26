// The lines drawn to work against: the grid, the straight guides and the perspective. None of them is exported.
// The grid, snapping and the lock belong to the app; the perspective belongs to the canvas.
import {
  deleteGuides,
  RAYS_MAX,
  RAYS_MIN,
  setPerspective,
  setRays,
  type Canvas,
  type Edit,
} from "@kinda-sketchy/document";
import { createPerspective, onHorizon, vanishingAt } from "@kinda-sketchy/editor";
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
    </div>
  );
}
