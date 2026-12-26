// The brush the next stroke is drawn with: preset, colour, size and smoothing.
// Also the options of the eraser and the nudge brush.
import { BRUSH_SIZE_MAX, BRUSH_SIZE_MIN } from "@kinda-sketchy/brushes";
import { Segmented, StarIcon } from "@kinda-sketchy/ui";
import { useStore } from "zustand";
import { ColourField } from "../colour/ColourPicker";
import { NUDGE_STRENGTH_MIN, orderedPresets, type Brushes } from "./brushes";

export function BrushOptions({ brushes }: { brushes: Brushes }) {
  const state = useStore(brushes.store);
  const size = state.sizes[state.preset] ?? brushes.size();
  const { favourites, rest } = orderedPresets(state.favourites);
  const favourite = state.favourites.includes(state.preset);
  const option = (p: (typeof rest)[number]) => (
    <option key={p.settings.id} value={p.settings.id}>
      {p.name}
    </option>
  );
  return (
    <>
      <div className="brush-preset">
        <select aria-label="Brush" value={state.preset} onChange={(e) => brushes.setPreset(e.target.value)}>
          {favourites.length ? (
            <>
              <optgroup label="Favourites">{favourites.map(option)}</optgroup>
              <optgroup label="All Brushes">{rest.map(option)}</optgroup>
            </>
          ) : (
            rest.map(option)
          )}
        </select>
        <button
          type="button"
          className={`icon-only ghost${favourite ? " on" : ""}`}
          aria-pressed={favourite}
          aria-label="Favourite"
          title={favourite ? "Remove from Favourites" : "Add to Favourites"}
          onClick={() => brushes.toggleFavourite(state.preset)}
        >
          <StarIcon filled={favourite} />
        </button>
      </div>
      <span className="swatch-field">
        Colour
        <ColourField label="Brush colour" value={state.color} onChange={(c) => brushes.setColor(c)} />
      </span>
      <label className="number-field">
        Size
        <input
          type="number"
          min={BRUSH_SIZE_MIN}
          max={BRUSH_SIZE_MAX}
          step={0.5}
          value={Math.round(size * 10) / 10}
          onChange={(e) => e.target.valueAsNumber > 0 && brushes.setSize(e.target.valueAsNumber)}
        />
      </label>
      <label className="number-field" title="Smoothing">
        Smooth
        <input
          type="range"
          className="compact-range"
          min={0}
          max={1}
          step={0.05}
          value={state.smoothing}
          onChange={(e) => brushes.setSmoothing(e.target.valueAsNumber)}
          style={{ "--filled": `${state.smoothing * 100}%` } as React.CSSProperties}
        />
      </label>
    </>
  );
}

export function EraserOptions({ brushes }: { brushes: Brushes }) {
  const { mode, size } = useStore(brushes.store, (s) => s.eraser);
  return (
    <>
      <Segmented
        label="Erase"
        value={mode}
        options={[
          { value: "cut", label: "Parts of Strokes" },
          { value: "object", label: "Whole Objects" },
        ]}
        onChange={(m) => brushes.setEraser({ mode: m })}
      />
      <label className="number-field">
        Size
        <input
          type="number"
          min={BRUSH_SIZE_MIN}
          max={BRUSH_SIZE_MAX}
          step={1}
          value={Math.round(size * 10) / 10}
          onChange={(e) => e.target.valueAsNumber > 0 && brushes.setEraser({ size: e.target.valueAsNumber })}
        />
      </label>
    </>
  );
}

export function NudgeOptions({ brushes }: { brushes: Brushes }) {
  const { size, strength } = useStore(brushes.store, (s) => s.nudge);
  return (
    <>
      <label className="number-field">
        Size
        <input
          type="number"
          min={BRUSH_SIZE_MIN}
          max={BRUSH_SIZE_MAX}
          step={1}
          value={Math.round(size * 10) / 10}
          onChange={(e) => e.target.valueAsNumber > 0 && brushes.setNudge({ size: e.target.valueAsNumber })}
        />
      </label>
      <label className="number-field" title="How far the lines follow the pointer">
        Push
        <input
          type="range"
          className="compact-range"
          min={NUDGE_STRENGTH_MIN}
          max={1}
          step={0.05}
          value={strength}
          onChange={(e) => brushes.setNudge({ strength: e.target.valueAsNumber })}
          style={{ "--filled": `${strength * 100}%` } as React.CSSProperties}
        />
      </label>
      <span className="tool-hint">Drag across lines to push them about.</span>
    </>
  );
}
