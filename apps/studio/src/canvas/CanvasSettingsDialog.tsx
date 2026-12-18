// The canvas background, which is part of the project, and the checkerboard, which belongs to the app.
import { setBackground, type Canvas } from "@kinda-sketchy/document";
import { Dialog, Segmented } from "@kinda-sketchy/ui";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";
import type { OpenProject } from "../project/workspace";
import { CHECKER_SIZES, GRID_MAX, GRID_MIN, type CanvasPreferences } from "./preferences";

interface Props {
  project: OpenProject;
  canvas: Canvas;
  preferences: StoreApi<CanvasPreferences>;
  onClose: () => void;
}

export function CanvasSettingsDialog({ project, canvas, preferences, onClose }: Props) {
  const { checker, grid } = useStore(preferences);
  const readOnly = project.readOnly !== null;
  const background = canvas.background;
  const set = (value: string | null) =>
    project.doc.editCanvas(canvas.id, setBackground(value), value === null ? undefined : `background-${canvas.id}`);
  const setChecker = (change: Partial<CanvasPreferences["checker"]>) =>
    preferences.setState({ checker: { ...checker, ...change } });

  return (
    <Dialog
      title="Canvas Settings"
      onClose={onClose}
      buttons={
        <button onClick={onClose} data-autofocus>
          Done
        </button>
      }
    >
      <div className="form">
        <fieldset className="plain-fieldset" disabled={readOnly}>
          <legend>Background</legend>
          <Segmented
            label="Background"
            value={background === null ? "none" : "colour"}
            options={[
              { value: "colour", label: "Colour" },
              { value: "none", label: "See-through" },
            ]}
            onChange={(v) => set(v === "none" ? null : "#ffffff")}
          />
          {background !== null && (
            <label className="swatch-field">
              Colour
              <input type="color" value={background} onChange={(e) => set(e.target.value)} />
            </label>
          )}
          <p className="hint">Saved with this canvas.</p>
        </fieldset>
        <fieldset className="plain-fieldset">
          <legend>Checkerboard</legend>
          <Segmented
            label="Square size"
            value={String(checker.size)}
            options={CHECKER_SIZES.map((s) => ({ value: String(s), label: `${s} px` }))}
            onChange={(v) => setChecker({ size: Number(v) })}
          />
          <div className="pair">
            <label className="swatch-field">
              Light
              <input type="color" value={checker.light} onChange={(e) => setChecker({ light: e.target.value })} />
            </label>
            <label className="swatch-field">
              Dark
              <input type="color" value={checker.dark} onChange={(e) => setChecker({ dark: e.target.value })} />
            </label>
          </div>
          <p className="hint">Shown behind see-through areas in every project.</p>
        </fieldset>
        <fieldset className="plain-fieldset">
          <legend>Grid</legend>
          <label className="swatch-field">
            <input
              type="checkbox"
              checked={grid.show}
              onChange={(e) => preferences.setState({ grid: { ...grid, show: e.target.checked } })}
            />
            Show grid
          </label>
          <label className="number-field">
            Spacing
            <input
              type="number"
              min={GRID_MIN}
              max={GRID_MAX}
              step={1}
              value={grid.size}
              onChange={(e) => {
                const v = e.target.valueAsNumber;
                if (v >= GRID_MIN && v <= GRID_MAX) preferences.setState({ grid: { ...grid, size: v } });
              }}
            />
            px
          </label>
          <p className="hint">Things snap to the grid while it is shown. The same in every project.</p>
        </fieldset>
      </div>
    </Dialog>
  );
}
