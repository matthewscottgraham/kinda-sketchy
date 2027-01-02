// Blend mode, opacity and clipping for the selected objects, or for the current layer when nothing is selected.
import {
  BLEND_MODES,
  changeLayer,
  changeObject,
  findObject,
  newId,
  type BlendMode,
  type Canvas,
  type Compositing,
  type Edit,
  type MaskKind,
  MASK_KINDS,
} from "@kinda-sketchy/document";
import { useRef } from "react";
import type { OpenProject } from "../project/workspace";

export const BLEND_NAMES: Record<BlendMode, string> = {
  normal: "Normal",
  multiply: "Multiply",
  screen: "Screen",
  overlay: "Overlay",
  darken: "Darken",
  lighten: "Lighten",
  add: "Add",
  difference: "Difference",
};

/** What each mask does to whatever is clipped to it. The base itself is not drawn. */
export const MASK_NAMES: Record<MaskKind, string> = {
  alpha: "Mask: where it has paint",
  luminance: "Mask: where it is light",
  "alpha-out": "Mask: where it has none",
  "luminance-out": "Mask: where it is dark",
};

type Look = Compositing & { opacity: number };

/** The value all of them share, or undefined when they differ. */
function shared<T>(list: readonly Look[], read: (l: Look) => T): T | undefined {
  const first = read(list[0]!);
  return list.every((l) => read(l) === first) ? first : undefined;
}

export function AppearanceFields({
  project,
  canvas,
  selection,
  layerId,
}: {
  project: OpenProject;
  canvas: Canvas;
  selection: readonly string[];
  layerId: string | null;
}) {
  const gesture = useRef(newId());
  const fresh = () => (gesture.current = newId());
  const objects = selection.flatMap((id) => {
    const o = findObject(canvas, id)?.object;
    return o ? [o] : [];
  });
  const layer = canvas.layers.find((l) => l.id === layerId);
  const targets: readonly Look[] = objects.length ? objects : layer ? [layer] : [];
  if (!targets.length) return null;
  const readOnly = project.readOnly !== null;
  const what = objects.length ? (objects.length === 1 ? "Object" : `${objects.length} Objects`) : "Layer";

  const apply = (
    label: string,
    set: (t: { blend?: BlendMode; clip?: boolean; mask?: MaskKind; opacity: number }) => void,
    g?: string,
  ) => {
    const edits: Edit<Canvas>[] = objects.length
      ? objects.map((o) => changeObject(label, o.id, set))
      : [changeLayer(label, layer!.id, set)];
    project.doc.editCanvas(canvas.id, { label, change: (c) => edits.forEach((e) => e.change(c)) }, g);
  };

  const blend = shared(targets, (t) => t.blend ?? "normal");
  const opacity = shared(targets, (t) => t.opacity);
  const clip = shared(targets, (t) => !!t.clip);
  const mask = shared(targets, (t) => t.mask ?? "");

  return (
    <fieldset className="appearance-fields" disabled={readOnly} aria-label={`${what} appearance`}>
      <span className="appearance-what">{what}</span>
      <select
        aria-label="Blend mode"
        title="Blend Mode"
        value={blend ?? ""}
        onChange={(e) =>
          apply("Change Blend Mode", (t) => {
            const mode = e.target.value as BlendMode;
            if (mode === "normal") delete t.blend;
            else t.blend = mode;
          })
        }
      >
        {blend === undefined && <option value="">Mixed</option>}
        {BLEND_MODES.map((m) => (
          <option key={m} value={m}>
            {BLEND_NAMES[m]}
          </option>
        ))}
      </select>
      <label className="number-field compact" title="Opacity">
        <input
          type="number"
          aria-label="Opacity"
          min={0}
          max={100}
          step={1}
          value={opacity === undefined ? "" : Math.round(opacity * 100)}
          placeholder="Mixed"
          onFocus={fresh}
          onBlur={fresh}
          onChange={(e) => {
            const v = e.target.valueAsNumber;
            if (!Number.isFinite(v)) return;
            const share = Math.max(0, Math.min(100, v)) / 100;
            apply("Change Opacity", (t) => void (t.opacity = share), `opacity-${gesture.current}`);
          }}
        />
        <span>%</span>
      </label>
      <label
        className="appearance-clip"
        title={`Show only where the ${objects.length ? "object" : "layer"} below has paint`}
      >
        <input
          type="checkbox"
          checked={clip === true}
          ref={(el) => {
            if (el) el.indeterminate = clip === undefined;
          }}
          onChange={(e) =>
            apply(e.target.checked ? "Clip to Below" : "Stop Clipping", (t) => {
              if (e.target.checked) t.clip = true;
              else delete t.clip;
            })
          }
        />
        Clip
      </label>
      <select
        aria-label="Mask"
        title="Mask what is clipped to this, instead of drawing it"
        value={mask ?? ""}
        onChange={(e) =>
          apply(e.target.value ? "Use as Mask" : "Stop Masking", (t) => {
            const kind = e.target.value as MaskKind | "";
            if (kind) t.mask = kind;
            else delete t.mask;
          })
        }
      >
        <option value="">No mask</option>
        {MASK_KINDS.map((m) => (
          <option key={m} value={m}>
            {MASK_NAMES[m]}
          </option>
        ))}
      </select>
    </fieldset>
  );
}
