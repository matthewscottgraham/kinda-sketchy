// The tools, and the style new shapes are drawn with. Changing the style also changes the selected shapes.
import { changeObject, newId, type Canvas, type Edit, type KnownObject } from "@kinda-sketchy/document";
import type { Style } from "@kinda-sketchy/editor";
import {
  BrushIcon,
  EllipseIcon,
  EraserIcon,
  WidthIcon,
  HandIcon,
  LassoIcon,
  LineIcon,
  PointIcon,
  PolygonIcon,
  RectangleIcon,
  SelectIcon,
  SplitIcon,
} from "@kinda-sketchy/ui";
import { useRef, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { TOOL_LIST } from "../commands/canvasCommands";
import { fullTitle, type Commands } from "../commands/commands";
import { shortcutLabel } from "../commands/shortcuts";
import type { OpenProject } from "../project/workspace";
import { IS_MAC } from "../shell/platform";
import { ArrangeFields } from "./ArrangeFields";
import { BrushOptions, EraserOptions } from "./BrushOptions";
import type { Brushes } from "./brushes";
import type { Editing } from "./editing";

const ICONS: Record<string, ReactNode> = {
  select: <SelectIcon />,
  point: <PointIcon />,
  lasso: <LassoIcon />,
  brush: <BrushIcon />,
  eraser: <EraserIcon />,
  width: <WidthIcon />,
  rect: <RectangleIcon />,
  ellipse: <EllipseIcon />,
  polygon: <PolygonIcon />,
  line: <LineIcon />,
  hand: <HandIcon />,
};

type Field = keyof Style;

/** Whether a shape has this part of the style. Lines always have an outline and never a fill. */
function takes(o: KnownObject, field: Field, value: Style[Field]): boolean {
  if (field === "sides") return o.type === "polygon";
  if (o.type === "line") return field === "strokeWidth" || (field === "stroke" && value !== null);
  return o.type === "rect" || o.type === "ellipse" || o.type === "polygon" || o.type === "path";
}

const LABELS: Record<Field, string> = {
  fill: "Change Fill",
  stroke: "Change Outline",
  strokeWidth: "Change Outline Width",
  sides: "Change Sides",
};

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
  const split = useStore(editing.store, (s) => s.panes.length > 1);
  // Changes made while one control has focus, such as dragging through colours, are one undo step.
  const gesture = useRef(newId());
  const fresh = () => (gesture.current = newId());

  const set = <F extends Field>(field: F, value: Style[F]) => {
    editing.setStyle({ [field]: value });
    const pane = editing.current();
    const canvas = pane.canvas && project.state.canvases[pane.canvas];
    if (!canvas || project.readOnly !== null || !pane.selection.length) return;
    const edits = pane.selection.map((id) =>
      changeObject(LABELS[field], id, (o) => {
        if (takes(o as KnownObject, field, value)) (o as unknown as Record<string, unknown>)[field] = value;
      }),
    );
    const together: Edit<Canvas> = { label: LABELS[field], change: (c) => edits.forEach((e) => e.change(c)) };
    project.doc.editCanvas(canvas.id, together, `${field}-${gesture.current}`);
  };

  const control = { onFocus: fresh, onBlur: fresh };
  // Turning fill or outline back on brings back the colour it had.
  const [lastFill, setLastFill] = useState(style.fill ?? "#c77b58");
  const [lastStroke, setLastStroke] = useState(style.stroke ?? "#4b3d44");

  // Kept as an element rather than a component, so the inputs keep focus while dragging through colours.
  const shapeOptions = (
    <>
      <label className="swatch-field">
        <input
          type="checkbox"
          checked={style.fill !== null}
          onChange={(e) => set("fill", e.target.checked ? lastFill : null)}
        />
        Fill
        <input
          type="color"
          aria-label="Fill colour"
          value={style.fill ?? lastFill}
          {...control}
          onChange={(e) => {
            setLastFill(e.target.value);
            set("fill", e.target.value);
          }}
        />
      </label>
      <label className="swatch-field">
        <input
          type="checkbox"
          checked={style.stroke !== null}
          onChange={(e) => set("stroke", e.target.checked ? lastStroke : null)}
        />
        Outline
        <input
          type="color"
          aria-label="Outline colour"
          value={style.stroke ?? lastStroke}
          {...control}
          onChange={(e) => {
            setLastStroke(e.target.value);
            set("stroke", e.target.value);
          }}
        />
      </label>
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
    <div className="tool-bar" role="toolbar" aria-label="Tools">
      <div className="segmented tools">
        {TOOL_LIST.map(({ id, shortcut }) => {
          const command = commands.get(`tool.${id}`);
          return (
            <button
              key={id}
              type="button"
              className={`icon-only${tool === id ? " on" : ""}`}
              aria-pressed={tool === id}
              aria-label={fullTitle(command)}
              title={`${command.title} (${shortcutLabel(shortcut, IS_MAC)})`}
              onClick={() => commands.run(`tool.${id}`)}
            >
              {ICONS[id]}
            </button>
          );
        })}
      </div>
      <div className="tool-options">
        {tool === "brush" ? (
          <BrushOptions brushes={brushes} />
        ) : tool === "eraser" ? (
          <EraserOptions brushes={brushes} />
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
