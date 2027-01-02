// What the current tool is set to. Only the fields that tool uses are shown, so the panel says what the tool
// will do rather than listing everything. Changing the style also changes the selection, as one undo step.
import { findObject, newId } from "@kinda-sketchy/document";
import type { Style, ToolId } from "@kinda-sketchy/editor";
import { useRef, useState } from "react";
import { useStore } from "zustand";
import type { Commands } from "../commands/commands";
import type { OpenProject } from "../project/workspace";
import { ColourField } from "../colour/ColourPicker";
import { GradientOptions } from "../colour/GradientOptions";
import { applyStyle } from "./style";
import { BrushOptions, EraserOptions, NudgeOptions } from "./BrushOptions";
import type { Brushes } from "./brushes";
import type { Editing } from "./editing";
import type { FontLibrary } from "./fonts";
import { TextOptions } from "./TextOptions";

type Field = keyof Style;

/** The tools that draw a shape, and which parts of the style each of them uses. A line has its own fields. */
const DRAWS: Partial<Record<ToolId, { fill: boolean; sides: boolean }>> = {
  rect: { fill: true, sides: false },
  ellipse: { fill: true, sides: false },
  polygon: { fill: true, sides: true },
};

/** The tools that change what is already there, rather than drawing something new. */
const PICKS: readonly ToolId[] = ["select", "point", "lasso"];

export function ToolOptionsPanel({
  project,
  editing,
  brushes,
  fonts,
  commands,
}: {
  project: OpenProject;
  editing: Editing;
  brushes: Brushes;
  fonts: FontLibrary;
  commands: Commands;
}) {
  const tool = useStore(editing.store, (s) => s.tool);
  const style = useStore(editing.store, (s) => s.style);
  const fillGap = useStore(editing.store, (s) => s.fillGap);
  const pane = useStore(editing.store, (s) => s.pane);
  // Changes made while one control has focus, such as dragging through colours, are one undo step.
  const gesture = useRef(newId());
  const fresh = () => (gesture.current = newId());

  const set = <F extends Field>(field: F, value: Style[F]) =>
    applyStyle(project, editing, field, value, gesture.current);

  const control = { onFocus: fresh, onBlur: fresh };
  // Turning fill or outline back on brings back the colour it had.
  const [lastFill, setLastFill] = useState(style.fill ?? "#c77b58");
  const [lastStroke, setLastStroke] = useState(style.stroke ?? "#4b3d44");

  const canvas = pane?.canvas ? project.state.canvases[pane.canvas] : undefined;
  const selection = pane?.selection ?? [];
  /** What the selection is made of, so a field only shows when something in it can take it. */
  const picked = canvas ? selection.map((id) => findObject(canvas, id)?.object.type) : [];

  /** Which of the style fields this tool needs now. A picking tool follows the selection instead. */
  const needs = (): { fill: boolean; stroke: boolean; sides: boolean } | null => {
    const draws = DRAWS[tool];
    if (draws) return { fill: draws.fill, stroke: true, sides: draws.sides };
    if (!PICKS.includes(tool) || !picked.length) return null;
    return {
      fill: picked.some((t) => t !== "line"),
      stroke: picked.some((t) => t !== "stroke"),
      sides: picked.includes("polygon"),
    };
  };

  const fillField = (
    <span className="swatch-field">
      <label className="check-field">
        <input
          type="checkbox"
          checked={style.fill !== null}
          onChange={(e) => set("fill", e.target.checked ? lastFill : null)}
        />
        Fill
      </label>
      <ColourField
        label="Fill colour"
        value={style.fill ?? lastFill}
        onOpen={fresh}
        onDone={fresh}
        onChange={(c) => {
          setLastFill(c);
          set("fill", c);
        }}
      />
    </span>
  );

  const strokeField = (
    <span className="swatch-field">
      <label className="check-field">
        <input
          type="checkbox"
          checked={style.stroke !== null}
          onChange={(e) => set("stroke", e.target.checked ? lastStroke : null)}
        />
        Outline
      </label>
      <ColourField
        label="Outline colour"
        value={style.stroke ?? lastStroke}
        onOpen={fresh}
        onDone={fresh}
        onChange={(c) => {
          setLastStroke(c);
          set("stroke", c);
        }}
      />
    </span>
  );

  const widthField = (
    <label className="number-field">
      Width
      <input
        type="number"
        min={0.25}
        max={500}
        step={0.25}
        value={style.strokeWidth}
        {...control}
        onChange={(e) => e.target.valueAsNumber > 0 && set("strokeWidth", e.target.valueAsNumber)}
      />
    </label>
  );

  const sidesField = (
    <label className="number-field">
      Sides
      <input
        type="number"
        min={3}
        max={100}
        step={1}
        value={style.sides}
        {...control}
        onChange={(e) => {
          const n = Math.round(e.target.valueAsNumber);
          if (n >= 3 && n <= 100) set("sides", n);
        }}
      />
    </label>
  );

  /** The shape style, with only the fields this tool uses. Width follows the outline, which is what it sets. */
  const shapeOptions = (shown: { fill: boolean; stroke: boolean; sides: boolean }) => (
    <>
      {shown.fill && fillField}
      {shown.stroke && strokeField}
      {shown.stroke && style.stroke !== null && widthField}
      {shown.sides && sidesField}
    </>
  );

  /** Making the picked points sharp or curved. Greyed out until the Edit Points tool has some picked. */
  const pointShape = (
    <div className="field-row">
      <button
        type="button"
        className="small"
        disabled={commands.get("point.corner").isEnabled?.() === false}
        onClick={() => commands.run("point.corner")}
      >
        Corner
      </button>
      <button
        type="button"
        className="small"
        disabled={commands.get("point.curve").isEnabled?.() === false}
        onClick={() => commands.run("point.curve")}
      >
        Curve
      </button>
    </div>
  );

  const body = () => {
    if (tool === "brush") return <BrushOptions brushes={brushes} />;
    if (tool === "eraser") return <EraserOptions brushes={brushes} />;
    if (tool === "nudge") return <NudgeOptions brushes={brushes} />;
    if (tool === "gradient") return <GradientOptions project={project} editing={editing} />;
    if (tool === "fill")
      return (
        <>
          <span className="swatch-field">
            Colour
            <ColourField
              label="Fill colour"
              value={style.fill ?? lastFill}
              onChange={(c) => {
                setLastFill(c);
                editing.setStyle({ fill: c });
              }}
            />
          </span>
          <label className="number-field" title="The widest gap between line ends that is closed">
            Gap
            <input
              type="number"
              min={1}
              max={200}
              step={1}
              value={fillGap}
              onChange={(e) => {
                const v = e.target.valueAsNumber;
                if (v >= 1 && v <= 200) editing.setFillGap(v);
              }}
            />
          </label>
        </>
      );
    if (tool === "text") return <TextOptions project={project} editing={editing} fonts={fonts} />;
    if (tool === "eyedropper") return null;
    if (tool === "region")
      return (
        <button type="button" className="small" onClick={() => commands.run("canvas.export")}>
          Export…
        </button>
      );
    if (tool === "width") return null;
    // A line is a stroke and nothing else, so it has a colour outright rather than an outline to turn on.
    if (tool === "line")
      return (
        <>
          <span className="swatch-field">
            Colour
            <ColourField
              label="Line colour"
              value={style.stroke ?? style.fill ?? lastStroke}
              onOpen={fresh}
              onDone={fresh}
              onChange={(c) => {
                setLastStroke(c);
                set("stroke", c);
              }}
            />
          </span>
          {widthField}
        </>
      );
    const shown = needs();
    // The Edit Points tool sets the picked points' shape as well as the object's own fill and outline.
    if (tool === "point")
      return (
        <>
          {pointShape}
          {shown && shapeOptions(shown)}
        </>
      );
    return shown ? shapeOptions(shown) : null;
  };

  return (
    <div className="tool-options" role="group" aria-label="Tool options">
      {body()}
    </div>
  );
}
