// The tools, and the style new shapes are drawn with. Changing the style also changes the selected shapes.
import { newId } from "@kinda-sketchy/document";
import type { Style } from "@kinda-sketchy/editor";
import {
  BrushIcon,
  EllipseIcon,
  EraserIcon,
  EyedropperIcon,
  FillIcon,
  GradientIcon,
  WidthIcon,
  HandIcon,
  LassoIcon,
  LineIcon,
  NudgeIcon,
  PointIcon,
  PolygonIcon,
  RectangleIcon,
  RegionIcon,
  SelectIcon,
  SplitIcon,
} from "@kinda-sketchy/ui";
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useStore } from "zustand";
import { TOOL_LIST } from "../commands/canvasCommands";
import { fullTitle, type Commands } from "../commands/commands";
import { shortcutLabel } from "../commands/shortcuts";
import type { OpenProject } from "../project/workspace";
import { IS_MAC } from "../shell/platform";
import { ColourField } from "../colour/ColourPicker";
import { GradientOptions } from "../colour/GradientOptions";
import { ArrangeFields } from "./ArrangeFields";
import { applyStyle } from "./style";
import { BrushOptions, EraserOptions, NudgeOptions } from "./BrushOptions";
import type { Brushes } from "./brushes";
import type { Editing } from "./editing";

const ICONS: Record<string, ReactNode> = {
  select: <SelectIcon />,
  point: <PointIcon />,
  lasso: <LassoIcon />,
  brush: <BrushIcon />,
  eraser: <EraserIcon />,
  width: <WidthIcon />,
  nudge: <NudgeIcon />,
  eyedropper: <EyedropperIcon />,
  gradient: <GradientIcon />,
  fill: <FillIcon />,
  region: <RegionIcon />,
  rect: <RectangleIcon />,
  ellipse: <EllipseIcon />,
  polygon: <PolygonIcon />,
  line: <LineIcon />,
  hand: <HandIcon />,
};

type Field = keyof Style;

/** Arrow keys move between the tools, so Tab passes them in one step. */
function moveFocus(e: KeyboardEvent<HTMLDivElement>) {
  const buttons = [...e.currentTarget.querySelectorAll("button")];
  const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
  const to = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: -1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  buttons.at(to % buttons.length)?.focus();
}

export function ToolBar({
  project,
  editing,
  brushes,
  commands,
}: {
  project: OpenProject;
  editing: Editing;
  brushes: Brushes;
  commands: Commands;
}) {
  const tool = useStore(editing.store, (s) => s.tool);
  const style = useStore(editing.store, (s) => s.style);
  const fillGap = useStore(editing.store, (s) => s.fillGap);
  const split = useStore(editing.store, (s) => s.panes.length > 1);
  // Changes made while one control has focus, such as dragging through colours, are one undo step.
  const gesture = useRef(newId());
  const fresh = () => (gesture.current = newId());

  const set = <F extends Field>(field: F, value: Style[F]) =>
    applyStyle(project, editing, field, value, gesture.current);

  const control = { onFocus: fresh, onBlur: fresh };
  // Turning fill or outline back on brings back the colour it had.
  const [lastFill, setLastFill] = useState(style.fill ?? "#c77b58");
  const [lastStroke, setLastStroke] = useState(style.stroke ?? "#4b3d44");

  // Kept as an element rather than a component, so the inputs keep focus while dragging through colours.
  const shapeOptions = (
    <>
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
    </>
  );

  return (
    <div className="tool-bar">
      <div className="segmented tools" role="toolbar" aria-label="Tools" onKeyDown={moveFocus}>
        {TOOL_LIST.map(({ id, shortcut }) => {
          const command = commands.get(`tool.${id}`);
          return (
            <button
              key={id}
              type="button"
              className={`icon-only${tool === id ? " on" : ""}`}
              aria-pressed={tool === id}
              tabIndex={tool === id ? 0 : -1}
              aria-label={fullTitle(command)}
              title={`${command.title} (${shortcutLabel(shortcut, IS_MAC)})`}
              onClick={() => commands.run(`tool.${id}`)}
            >
              {ICONS[id]}
            </button>
          );
        })}
      </div>
      <div className="tool-options" role="group" aria-label="Tool options">
        {tool === "brush" ? (
          <BrushOptions brushes={brushes} />
        ) : tool === "eraser" ? (
          <EraserOptions brushes={brushes} />
        ) : tool === "nudge" ? (
          <NudgeOptions brushes={brushes} />
        ) : tool === "fill" ? (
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
            <span className="tool-hint">Click inside line art or a shape. Alt-click picks up a colour.</span>
          </>
        ) : tool === "gradient" ? (
          <GradientOptions project={project} editing={editing} />
        ) : tool === "eyedropper" ? (
          <span className="tool-hint">
            Click to pick up a colour for fills and brushes. Shift-click picks it for outlines.
          </span>
        ) : tool === "region" ? (
          <>
            <span className="tool-hint">Drag out a region, then drag its edges or its pivot.</span>
            <button type="button" className="small" onClick={() => commands.run("canvas.export")}>
              Export…
            </button>
          </>
        ) : tool === "width" ? (
          <span className="tool-hint">Drag away from a stroke to widen it there, towards it to narrow it.</span>
        ) : (
          shapeOptions
        )}
      </div>
      <ArrangeFields project={project} editing={editing} />
      <button
        type="button"
        className={`icon-only ghost${split ? " on" : ""}`}
        aria-pressed={split}
        aria-label="Split View"
        title={`Split View (${shortcutLabel("Mod+\\", IS_MAC)})`}
        onClick={() => commands.run("view.split")}
      >
        <SplitIcon />
      </button>
    </div>
  );
}
