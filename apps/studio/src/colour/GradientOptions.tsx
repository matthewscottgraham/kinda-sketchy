// The gradient tool's options: linear or radial, and the colours along it. Changes also apply to the selected shapes
// that have a gradient, keeping where their gradients run.
import { changeObject, findObject, newId, type Canvas, type Edit, type GradientStop } from "@kinda-sketchy/document";
import { gradientOf, type GradientChoice } from "@kinda-sketchy/editor";
import { mixColours } from "@kinda-sketchy/geometry";
import { Segmented, TrashIcon } from "@kinda-sketchy/ui";
import { useRef, useState, type PointerEvent } from "react";
import { useStore } from "zustand";
import type { Editing } from "../canvas/editing";
import type { OpenProject } from "../project/workspace";
import { ColourField } from "./ColourPicker";

/** The colour a gradient has at a place, for a stop added there. */
function colourAt(stops: readonly GradientStop[], at: number): string {
  const after = stops.findIndex((s) => s.at >= at);
  if (after <= 0) return stops[Math.max(after, 0)]!.colour;
  const [a, b] = [stops[after - 1]!, stops[after]!];
  return mixColours(a.colour, b.colour, b.at === a.at ? 0 : (at - a.at) / (b.at - a.at));
}

export const gradientCss = (stops: readonly GradientStop[]) =>
  `linear-gradient(to right, ${stops.map((s) => `${s.colour} ${s.at * 100}%`).join(", ")})`;

export function GradientOptions({ project, editing }: { project: OpenProject; editing: Editing }) {
  const choice = useStore(editing.store, (s) => s.gradient);
  const [picked, setPicked] = useState(0);
  const gesture = useRef(newId());
  const fresh = () => (gesture.current = newId());
  const stop = choice.stops[Math.min(picked, choice.stops.length - 1)]!;

  const change = (next: Partial<GradientChoice>, label: string) => {
    editing.setGradient(next);
    const pane = editing.current();
    const canvas = pane.canvas ? project.state.canvases[pane.canvas] : undefined;
    if (!canvas || project.readOnly !== null) return;
    const withGradient = pane.selection.filter((id) => gradientOf(findObject(canvas, id)?.object));
    if (!withGradient.length) return;
    const edits = withGradient.map((id) =>
      changeObject(label, id, (o) => {
        const fill = (o as { fill: { kind: string; stops: GradientStop[] } }).fill;
        if (next.kind) fill.kind = next.kind;
        if (next.stops) fill.stops = [...next.stops];
      }),
    );
    const together: Edit<Canvas> = { label, change: (c) => edits.forEach((e) => e.change(c)) };
    project.doc.editCanvas(canvas.id, together, `gradient-${gesture.current}`);
  };
  const setStops = (stops: GradientStop[], label: string) =>
    change({ stops: [...stops].sort((a, b) => a.at - b.at) }, label);

  /** Drags a stop along the strip, or adds one where the strip is pressed. */
  const press = (e: PointerEvent<HTMLDivElement>) => {
    const strip = e.currentTarget;
    const place = (x: number) => {
      const r = strip.getBoundingClientRect();
      return Math.max(0, Math.min(1, (x - r.left) / r.width));
    };
    const at = place(e.clientX);
    const near = choice.stops.findIndex((s) => Math.abs(s.at - at) * strip.clientWidth <= 6);
    fresh();
    let stops = [...choice.stops];
    let index = near;
    if (index < 0) {
      stops = [...stops, { at, colour: colourAt(stops, at) }].sort((a, b) => a.at - b.at);
      index = stops.findIndex((s) => s.at === at);
      setStops(stops, "Add Gradient Stop");
    }
    setPicked(index);
    strip.setPointerCapture(e.pointerId);
    const moving = stops[index]!;
    const move = (ev: globalThis.PointerEvent) => {
      const others = stops.filter((s) => s !== moving);
      const moved = { ...moving, at: place(ev.clientX) };
      const next = [...others, moved].sort((a, b) => a.at - b.at);
      setPicked(next.indexOf(moved));
      setStops(next, "Move Gradient Stop");
    };
    const up = () => {
      strip.removeEventListener("pointermove", move);
      strip.removeEventListener("pointerup", up);
      fresh();
    };
    strip.addEventListener("pointermove", move);
    strip.addEventListener("pointerup", up);
  };

  return (
    <>
      <Segmented
        label="Gradient kind"
        value={choice.kind}
        options={[
          { value: "linear", label: "Linear" },
          { value: "radial", label: "Radial" },
        ]}
        onChange={(kind) => change({ kind }, "Change Gradient")}
      />
      <div
        className="gradient-strip"
        role="group"
        aria-label="Gradient colours. Press to add a stop, drag a stop to move it."
        onPointerDown={press}
      >
        <span style={{ background: gradientCss(choice.stops) }} />
        {choice.stops.map((s, i) => (
          <span
            key={i}
            className={`gradient-stop${i === picked ? " on" : ""}`}
            style={{ left: `${s.at * 100}%`, background: s.colour }}
          />
        ))}
      </div>
      <span className="swatch-field">
        Stop
        <ColourField
          label="Stop colour"
          value={stop.colour}
          onOpen={fresh}
          onDone={fresh}
          onChange={(colour) =>
            setStops(
              choice.stops.map((s, i) => (i === Math.min(picked, choice.stops.length - 1) ? { ...s, colour } : s)),
              "Change Gradient Colour",
            )
          }
        />
        <button
          type="button"
          className="icon-only ghost small danger-hover"
          aria-label="Delete Stop"
          title="Delete Stop"
          disabled={choice.stops.length <= 2}
          onClick={() => {
            fresh();
            setStops(
              choice.stops.filter((_, i) => i !== picked),
              "Delete Gradient Stop",
            );
            setPicked(0);
          }}
        >
          <TrashIcon />
        </button>
      </span>
    </>
  );
}
