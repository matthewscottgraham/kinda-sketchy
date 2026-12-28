// The lines drawn to work against: the grid, the straight guides and the perspective, each folding away on its
// own. None of them is exported. The grid belongs to the app; the guides and the perspective belong to the canvas.
import {
  changePerspective,
  deleteGuides,
  RAYS_MAX,
  RAYS_MIN,
  setPerspective,
  setRays,
  setVanishingColour,
  type Canvas,
  type Edit,
} from "@kinda-sketchy/document";
import { createPerspective, vanishingColour } from "@kinda-sketchy/editor";
import { Slider, TrashIcon } from "@kinda-sketchy/ui";
import type { StoreApi } from "zustand/vanilla";
import { useStore } from "zustand";
import type { OpenProject } from "../project/workspace";
import type { PanelDocksStore } from "./docksStore";
import type { Editing } from "./editing";
import { Fold } from "./Fold";
import {
  GRID_MAX,
  GRID_MIN,
  GRID_PARTS_MAX,
  GRID_PARTS_MIN,
  type CanvasPreferences,
  type GridPreferences,
} from "./preferences";

interface Props {
  project: OpenProject;
  editing: Editing;
  preferences: StoreApi<CanvasPreferences>;
  docks: PanelDocksStore;
}

const KINDS: readonly { kind: 1 | 2 | 3; label: string; note: string }[] = [
  { kind: 1, label: "One point", note: "Looking straight at a wall, with depth running to one point." },
  { kind: 2, label: "Two points", note: "Looking at a corner, with each wall running to its own point." },
  { kind: 3, label: "Three points", note: "Looking up or down as well, so uprights lean towards a third point." },
];

/** A share of one as a whole number of per cent, which is how the sliders show it. */
const perCent = (share: number) => Math.round(share * 100);

export function GuidesPanel({ project, editing, preferences, docks }: Props) {
  const pane = useStore(editing.store, (s) => s.pane);
  const prefs = useStore(preferences);
  const canvas = pane?.canvas ? project.state.canvases[pane.canvas] : undefined;
  const readOnly = project.readOnly !== null;
  if (!canvas) return null;
  const edit = (e: Edit<Canvas>) => !readOnly && project.doc.editCanvas(canvas.id, e);
  const perspective = canvas.perspective;
  const grid = prefs.grid;
  const setGrid = (change: Partial<GridPreferences>) =>
    preferences.setState((s) => ({ grid: { ...s.grid, ...change } }));

  return (
    <div className="guides-panel">
      <Fold id="guides/grid" title="Grid" docks={docks}>
        <label className="swatch-field">
          <input type="checkbox" checked={grid.show} onChange={(e) => setGrid({ show: e.target.checked })} />
          Show grid
        </label>
        <label className="text-field">
          Spacing
          <input
            type="number"
            min={GRID_MIN}
            max={GRID_MAX}
            value={grid.size}
            disabled={grid.locked}
            onChange={(e) => {
              const size = Number(e.target.value);
              if (size >= GRID_MIN && size <= GRID_MAX) setGrid({ size });
            }}
          />
        </label>
        <label className="text-field">
          Subdivisions
          <input
            type="number"
            min={GRID_PARTS_MIN}
            max={GRID_PARTS_MAX}
            value={grid.subdivisions}
            disabled={grid.locked}
            onChange={(e) => {
              const parts = Number(e.target.value);
              if (parts >= GRID_PARTS_MIN && parts <= GRID_PARTS_MAX) setGrid({ subdivisions: parts });
            }}
          />
        </label>
        <Slider
          label="Opacity"
          min={0}
          max={100}
          step={1}
          value={perCent(grid.opacity)}
          disabled={grid.locked}
          onChange={(v) => setGrid({ opacity: v / 100 })}
        />
        <label className="swatch-field">
          Colour
          <input
            type="color"
            value={grid.colour}
            disabled={grid.locked}
            onChange={(e) => setGrid({ colour: e.target.value })}
          />
        </label>
        <label className="swatch-field">
          <input type="checkbox" checked={grid.snap} onChange={(e) => setGrid({ snap: e.target.checked })} />
          Snap to the grid
        </label>
        <label className="swatch-field">
          <input type="checkbox" checked={grid.locked} onChange={(e) => setGrid({ locked: e.target.checked })} />
          Lock grid
        </label>
        <label className="swatch-field">
          <input
            type="checkbox"
            checked={prefs.snap}
            onChange={(e) => preferences.setState({ snap: e.target.checked })}
          />
          Snapping
        </label>
      </Fold>

      <Fold id="guides/guides" title="Straight guides" docks={docks}>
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
      </Fold>

      <Fold id="guides/perspective" title="Perspective" docks={docks}>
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
              disabled={readOnly || perspective.locked}
              onChange={(rays) => edit(setRays(Math.round(rays)))}
            />
            <Slider
              label="Opacity"
              min={0}
              max={100}
              step={1}
              value={perCent(perspective.opacity)}
              disabled={readOnly || perspective.locked}
              onChange={(v) => edit(changePerspective("Perspective Opacity", (p) => void (p.opacity = v / 100)))}
            />
            <div className="point-colours">
              {perspective.points.map((v, i) => (
                <label key={v.id} className="swatch-field">
                  Point {i + 1}
                  <input
                    type="color"
                    value={vanishingColour(perspective, v) ?? "#808080"}
                    disabled={readOnly || perspective.locked}
                    onChange={(e) => edit(setVanishingColour(v.id, e.target.value))}
                  />
                </label>
              ))}
            </div>
            <label className="swatch-field">
              <input
                type="checkbox"
                checked={perspective.snap}
                disabled={readOnly}
                onChange={(e) =>
                  edit(changePerspective("Perspective Snapping", (p) => void (p.snap = e.target.checked)))
                }
              />
              Snap to the receding lines
            </label>
            <label className="swatch-field">
              <input
                type="checkbox"
                checked={perspective.locked}
                disabled={readOnly}
                onChange={(e) => edit(changePerspective("Lock Perspective", (p) => void (p.locked = e.target.checked)))}
              />
              Lock perspective
            </label>
          </>
        )}
      </Fold>
    </div>
  );
}
