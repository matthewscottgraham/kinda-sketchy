// The canvas size and background, which are part of the project, and the checkerboard, which belongs to the app.
import { resizeCanvas, setBackground, type Canvas } from "@kinda-sketchy/document";
import { Dialog, Segmented } from "@kinda-sketchy/ui";
import { useState } from "react";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";
import type { OpenProject } from "../project/workspace";
import { MAX_CANVAS } from "../project/NewCanvasDialog";
import {
  CHECKER_SIZES,
  GRID_MAX,
  GRID_MIN,
  GRID_PARTS_MAX,
  GRID_PARTS_MIN,
  type CanvasPreferences,
} from "./preferences";

interface Props {
  project: OpenProject;
  canvas: Canvas;
  preferences: StoreApi<CanvasPreferences>;
  onClose: () => void;
}

/** A whole number of pixels a canvas can be, or null for anything else typed in. */
const size = (text: string) => {
  const n = Number(text);
  return Number.isInteger(n) && n >= 1 && n <= MAX_CANVAS ? n : null;
};

export function CanvasSettingsDialog({ project, canvas, preferences, onClose }: Props) {
  const { checker, grid } = useStore(preferences);
  const readOnly = project.readOnly !== null;
  const background = canvas.background;
  // Held as text while it is typed, so a half-typed number is not read as a size.
  const [width, setWidth] = useState(String(canvas.width));
  const [height, setHeight] = useState(String(canvas.height));
  const [w, h] = [size(width), size(height)];
  /** Resizing as it is typed is one undo step, named for this canvas so it never joins another's. */
  const resize = (next: { width?: number; height?: number }) =>
    project.doc.editCanvas(
      canvas.id,
      resizeCanvas(next.width ?? canvas.width, next.height ?? canvas.height),
      `size-${canvas.id}`,
    );
  const sizeField = (
    label: string,
    value: string,
    set: (v: string) => void,
    valid: number | null,
    axis: "width" | "height",
  ) => (
    <label>
      {label}
      <input
        type="text"
        inputMode="numeric"
        aria-invalid={valid === null}
        value={value}
        onChange={(e) => {
          set(e.target.value);
          const n = size(e.target.value);
          if (n !== null) resize({ [axis]: n });
        }}
      />
    </label>
  );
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
          <legend>Size</legend>
          <div className="pair">
            {sizeField("Width", width, setWidth, w, "width")}
            {sizeField("Height", height, setHeight, h, "height")}
          </div>
          {w === null || h === null ? (
            <p role="alert">Width and height are whole numbers from 1 to {MAX_CANVAS.toLocaleString()} pixels.</p>
          ) : (
            <p className="hint">
              In pixels. Artwork, guides and regions keep where they are, so a smaller canvas cuts off what falls
              outside it rather than moving anything.
            </p>
          )}
        </fieldset>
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
          <label className="number-field">
            Subdivisions
            <input
              type="number"
              min={GRID_PARTS_MIN}
              max={GRID_PARTS_MAX}
              step={1}
              value={grid.subdivisions}
              onChange={(e) => {
                const v = e.target.valueAsNumber;
                if (v >= GRID_PARTS_MIN && v <= GRID_PARTS_MAX)
                  preferences.setState({ grid: { ...grid, subdivisions: v } });
              }}
            />
          </label>
          <p className="hint">
            The Guides panel sets its colour, how plainly it is drawn, and whether things snap to it. The same in every
            project.
          </p>
        </fieldset>
      </div>
    </Dialog>
  );
}
