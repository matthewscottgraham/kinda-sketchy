// Blur, shadow, glow, outline and colour adjustments on the selected objects, or on the current layer when
// nothing is selected. Effects are part of the object, so they are saved with it and undone with it.
import {
  changeLayer,
  changeObject,
  EFFECT_KINDS,
  EFFECT_RADIUS_MAX,
  findObject,
  newId,
  type Canvas,
  type Edit,
  type Effect,
  type EffectKind,
  type Layer,
} from "@kinda-sketchy/document";
import { TrashIcon } from "@kinda-sketchy/ui";
import { useRef, useState } from "react";
import { useStore } from "zustand";
import type { OpenProject } from "../project/workspace";
import type { Editing } from "./editing";

interface Props {
  project: OpenProject;
  editing: Editing;
}

/** What each kind is called, and what it does, for the button that adds one. */
export const EFFECT_NOTES: Record<EffectKind, { label: string; note: string }> = {
  blur: { label: "Blur", note: "Softens it." },
  shadow: { label: "Shadow", note: "A copy behind, moved and softened." },
  glow: { label: "Glow", note: "A light around the edge, or inside it." },
  outline: { label: "Outline", note: "A band of colour around the edge." },
  adjust: { label: "Adjust Colour", note: "Brightness, contrast, saturation, hue and a tint." },
};

/** A new effect of a kind, with settings that show plainly on a drawing of any size. */
export function newEffect(kind: EffectKind): Effect {
  const id = newId();
  switch (kind) {
    case "blur":
      return { kind, id, on: true, radius: 8 };
    case "shadow":
      return { kind, id, on: true, x: 6, y: 6, radius: 6, spread: 0, colour: "#00000080" };
    case "glow":
      return { kind, id, on: true, radius: 10, colour: "#ffd480", inside: false };
    case "outline":
      return { kind, id, on: true, width: 4, colour: "#000000" };
    default:
      return { kind, id, on: true, brightness: 0, contrast: 0, saturation: 0, hue: 0 };
  }
}

/** A number the user types, kept inside what the field allows. */
const held = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function NumberField({
  label,
  value,
  min,
  max,
  step = 1,
  suffix,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange: (value: number, gesture: string) => void;
}) {
  const gesture = useRef(newId());
  const fresh = () => (gesture.current = newId());
  return (
    <label className="number-field compact" title={label}>
      <span className="field-name">{label}</span>
      <input
        type="number"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onFocus={fresh}
        onBlur={fresh}
        onChange={(e) => {
          const v = e.target.valueAsNumber;
          if (Number.isFinite(v)) onChange(held(v, min, max), gesture.current);
        }}
      />
      {suffix && <span>{suffix}</span>}
    </label>
  );
}

function ColourField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="colour-field" title={label}>
      <span className="field-name">{label}</span>
      <input type="color" aria-label={label} value={value.slice(0, 7)} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/** The fields one effect needs, by kind. */
function EffectFields({
  effect,
  change,
}: {
  effect: Effect;
  change: (set: (e: Effect) => void, label: string, gesture?: string) => void;
}) {
  const number = (
    label: string,
    read: () => number,
    write: (e: Effect, v: number) => void,
    min: number,
    max: number,
  ) => (
    <NumberField
      label={label}
      value={read()}
      min={min}
      max={max}
      onChange={(v, gesture) => change((e) => write(e, v), `Change ${label}`, gesture)}
    />
  );
  switch (effect.kind) {
    case "blur":
      return number(
        "Radius",
        () => effect.radius,
        (e, v) => void ((e as { radius: number }).radius = v),
        0,
        EFFECT_RADIUS_MAX,
      );
    case "shadow":
      return (
        <>
          {number(
            "Across",
            () => effect.x,
            (e, v) => void ((e as { x: number }).x = v),
            -EFFECT_RADIUS_MAX,
            EFFECT_RADIUS_MAX,
          )}
          {number(
            "Down",
            () => effect.y,
            (e, v) => void ((e as { y: number }).y = v),
            -EFFECT_RADIUS_MAX,
            EFFECT_RADIUS_MAX,
          )}
          {number(
            "Radius",
            () => effect.radius,
            (e, v) => void ((e as { radius: number }).radius = v),
            0,
            EFFECT_RADIUS_MAX,
          )}
          {number(
            "Spread",
            () => effect.spread,
            (e, v) => void ((e as { spread: number }).spread = v),
            0,
            EFFECT_RADIUS_MAX,
          )}
          <ColourField
            label="Colour"
            value={effect.colour}
            onChange={(v) => change((e) => void ((e as { colour: string }).colour = v), "Change Shadow Colour")}
          />
        </>
      );
    case "glow":
      return (
        <>
          {number(
            "Radius",
            () => effect.radius,
            (e, v) => void ((e as { radius: number }).radius = v),
            0,
            EFFECT_RADIUS_MAX,
          )}
          <ColourField
            label="Colour"
            value={effect.colour}
            onChange={(v) => change((e) => void ((e as { colour: string }).colour = v), "Change Glow Colour")}
          />
          <label className="effect-inside" title="Draw the glow inside the edge instead of around it">
            <input
              type="checkbox"
              checked={effect.inside}
              onChange={(ev) =>
                change((e) => void ((e as { inside: boolean }).inside = ev.target.checked), "Change Glow")
              }
            />
            Inside
          </label>
        </>
      );
    case "outline":
      return (
        <>
          {number(
            "Width",
            () => effect.width,
            (e, v) => void ((e as { width: number }).width = v),
            0,
            EFFECT_RADIUS_MAX,
          )}
          <ColourField
            label="Colour"
            value={effect.colour}
            onChange={(v) => change((e) => void ((e as { colour: string }).colour = v), "Change Outline Colour")}
          />
        </>
      );
    default:
      return (
        <>
          {number(
            "Brightness",
            () => Math.round(effect.brightness * 100),
            (e, v) => void ((e as { brightness: number }).brightness = v / 100),
            -100,
            100,
          )}
          {number(
            "Contrast",
            () => Math.round(effect.contrast * 100),
            (e, v) => void ((e as { contrast: number }).contrast = v / 100),
            -100,
            100,
          )}
          {number(
            "Saturation",
            () => Math.round(effect.saturation * 100),
            (e, v) => void ((e as { saturation: number }).saturation = v / 100),
            -100,
            100,
          )}
          {number(
            "Hue",
            () => effect.hue,
            (e, v) => void ((e as { hue: number }).hue = v),
            -180,
            180,
          )}
          <ColourField
            label="Tint"
            value={effect.tint?.colour ?? "#ffffff"}
            onChange={(v) =>
              change(
                (e) =>
                  void ((e as { tint?: { colour: string; amount: number } }).tint = {
                    colour: v,
                    amount: effect.tint?.amount ?? 0.5,
                  }),
                "Change Tint",
              )
            }
          />
          {number(
            "Tint amount",
            () => Math.round((effect.tint?.amount ?? 0) * 100),
            (e, v) => {
              const tint = e as { tint?: { colour: string; amount: number } };
              tint.tint = { colour: effect.tint?.colour ?? "#ffffff", amount: v / 100 };
            },
            0,
            100,
          )}
        </>
      );
  }
}

export function EffectsPanel({ project, editing }: Props) {
  const pane = useStore(editing.store, (s) => s.pane);
  const [adding, setAdding] = useState(false);
  const canvas = pane?.canvas ? project.state.canvases[pane.canvas] : undefined;
  if (!canvas || !pane) return null;
  const selection: readonly string[] = pane.selection;
  const readOnly = project.readOnly !== null;
  const objects = selection.flatMap((id: string) => {
    const o = findObject(canvas, id)?.object;
    return o ? [o] : [];
  });
  const layer = canvas.layers.find((l) => l.id === editing.layerOf(canvas));
  const onLayer = objects.length === 0;
  const targets: readonly { effects?: readonly Effect[] }[] = onLayer ? (layer ? [layer] : []) : objects;
  if (!targets.length) return null;
  const what = onLayer ? "layer" : objects.length === 1 ? "object" : `${objects.length} objects`;

  /** Every target's effects at once, since they are edited together. `shown` is the first one's, as the list. */
  const shown: readonly Effect[] = targets[0]!.effects ?? [];
  const same = targets.every((t: { effects?: readonly Effect[] }) => (t.effects ?? []).length === shown.length);

  const apply = (label: string, set: (t: { effects?: Effect[] }) => void, gesture?: string) => {
    if (readOnly) return;
    const edits: Edit<Canvas>[] = onLayer
      ? [changeLayer(label, layer!.id, set as (l: Layer) => void)]
      : objects.map((o: { id: string }) => changeObject(label, o.id, set as (o: { effects?: Effect[] }) => void));
    project.doc.editCanvas(canvas.id, { label, change: (c) => edits.forEach((e) => e.change(c)) }, gesture);
  };

  const add = (kind: EffectKind) => {
    const made = newEffect(kind);
    setAdding(false);
    apply(`Add ${EFFECT_NOTES[kind].label}`, (t) => {
      t.effects = [...(t.effects ?? []), { ...made, id: newId() }];
    });
  };

  const atIndex = (index: number, label: string, set: (e: Effect) => void, gesture?: string) =>
    apply(
      label,
      (t) => {
        const e = t.effects?.[index];
        if (e) set(e);
      },
      gesture,
    );

  const move = (index: number, by: number) =>
    apply("Reorder Effects", (t) => {
      const list = t.effects;
      const to = index + by;
      if (!list || to < 0 || to >= list.length) return;
      const [moved] = list.splice(index, 1);
      list.splice(to, 0, moved!);
    });

  return (
    <div className="effects-panel">
      {!same && <p className="hint">These objects have different effects. Changes go to all of them.</p>}
      {shown.length === 0 && <p className="hint">No effects on this {what}.</p>}
      <ol className="effect-list">
        {shown.map((effect, index) => (
          <li key={effect.id} className={`effect${effect.on ? "" : " off"}`}>
            <div className="effect-head">
              <label title={effect.on ? "Turn this effect off" : "Turn this effect on"}>
                <input
                  type="checkbox"
                  aria-label={`${EFFECT_NOTES[effect.kind].label} on`}
                  checked={effect.on}
                  disabled={readOnly}
                  onChange={(ev) =>
                    atIndex(index, ev.target.checked ? "Turn Effect On" : "Turn Effect Off", (e) => {
                      (e as { on: boolean }).on = ev.target.checked;
                    })
                  }
                />
                <strong>{EFFECT_NOTES[effect.kind].label}</strong>
              </label>
              <span className="effect-buttons">
                <button
                  type="button"
                  className="ghost small"
                  aria-label={`Move ${EFFECT_NOTES[effect.kind].label} up`}
                  disabled={readOnly || index === 0}
                  onClick={() => move(index, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="ghost small"
                  aria-label={`Move ${EFFECT_NOTES[effect.kind].label} down`}
                  disabled={readOnly || index === shown.length - 1}
                  onClick={() => move(index, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="ghost small"
                  aria-label={`Delete ${EFFECT_NOTES[effect.kind].label}`}
                  disabled={readOnly}
                  onClick={() =>
                    apply("Delete Effect", (t) => {
                      t.effects?.splice(index, 1);
                      if (!t.effects?.length) delete t.effects;
                    })
                  }
                >
                  <TrashIcon />
                </button>
              </span>
            </div>
            <div className="effect-fields">
              <EffectFields effect={effect} change={(set, label, gesture) => atIndex(index, label, set, gesture)} />
            </div>
          </li>
        ))}
      </ol>
      {adding ? (
        <div className="kind-choices small">
          {EFFECT_KINDS.map((kind) => (
            <button
              key={kind}
              type="button"
              className="kind"
              disabled={readOnly}
              title={EFFECT_NOTES[kind].note}
              onClick={() => add(kind)}
            >
              <strong>{EFFECT_NOTES[kind].label}</strong>
            </button>
          ))}
        </div>
      ) : (
        <button type="button" className="ghost small" disabled={readOnly} onClick={() => setAdding(true)}>
          Add an effect
        </button>
      )}
    </div>
  );
}
