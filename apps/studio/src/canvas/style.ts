// Changing the style new shapes are drawn with. The selected objects change with it, as one undo step per gesture.
import { changeObject, type Canvas, type Edit, type KnownObject } from "@kinda-sketchy/document";
import type { Style, TextChoice } from "@kinda-sketchy/editor";
import type { OpenProject } from "../project/workspace";
import type { Brushes } from "./brushes";
import type { Editing } from "./editing";

type Field = keyof Style;

const LABELS: Record<Field, string> = {
  fill: "Change Fill",
  stroke: "Change Outline",
  strokeWidth: "Change Outline Width",
  sides: "Change Sides",
};

/**
 * Sets a part of the style on an object that has it. Lines always have an outline and never
 * a fill. A stroke's colour counts as its fill.
 */
function setOn(o: KnownObject, field: Field, value: Style[Field]): void {
  const target = o as unknown as Record<string, unknown>;
  if (o.type === "stroke") {
    if (field === "fill" && typeof value === "string") target.color = value;
  } else if (field === "sides") {
    if (o.type === "polygon") target.sides = value;
  } else if (o.type === "line") {
    if (field === "strokeWidth" || (field === "stroke" && value !== null)) target[field] = value;
  } else if (o.type === "rect" || o.type === "ellipse" || o.type === "polygon" || o.type === "path")
    target[field] = value;
}

export function applyStyle<F extends Field>(
  project: OpenProject,
  editing: Editing,
  field: F,
  value: Style[F],
  gesture: string,
) {
  editing.setStyle({ [field]: value });
  const pane = editing.current();
  const canvas = pane.canvas && project.state.canvases[pane.canvas];
  if (!canvas || project.readOnly !== null || !pane.selection.length) return;
  const edits = pane.selection.map((id) =>
    changeObject(LABELS[field], id, (o) => setOn(o as KnownObject, field, value)),
  );
  const together: Edit<Canvas> = { label: LABELS[field], change: (c) => edits.forEach((e) => e.change(c)) };
  project.doc.editCanvas(canvas.id, together, `${field}-${gesture}`);
}

const TEXT_LABELS: Record<keyof TextChoice, string> = {
  font: "Change Font",
  size: "Change Text Size",
  lineHeight: "Change Line Height",
  letterSpacing: "Change Letter Spacing",
  align: "Change Alignment",
};

/** Sets part of the style new text is made with. Selected text boxes change with it, as one undo step per gesture. */
export function applyTextStyle(project: OpenProject, editing: Editing, change: Partial<TextChoice>, gesture: string) {
  editing.setText(change);
  const field = Object.keys(change)[0] as keyof TextChoice | undefined;
  const pane = editing.current();
  const canvas = pane.canvas && project.state.canvases[pane.canvas];
  if (!field || !canvas || project.readOnly !== null || !pane.selection.length) return;
  const label = TEXT_LABELS[field];
  const edits = pane.selection.map((id) =>
    changeObject(label, id, (o) => {
      if (o.type === "text") Object.assign(o, change);
    }),
  );
  const together: Edit<Canvas> = { label, change: (c) => edits.forEach((e) => e.change(c)) };
  project.doc.editCanvas(canvas.id, together, `text-${field}-${gesture}`);
}

/**
 * A colour chosen from a palette: the fill and the brush colour, or with `outline`, the outline. The selected objects
 * take it too.
 */
export function chooseColour(
  project: OpenProject,
  editing: Editing,
  brushes: Brushes,
  colour: string,
  use: "fill" | "outline",
  gesture: string,
) {
  if (use === "outline") return applyStyle(project, editing, "stroke", colour, gesture);
  brushes.setColor(colour);
  applyStyle(project, editing, "fill", colour, gesture);
}
