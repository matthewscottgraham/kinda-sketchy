// What new text is made with: the font, its size and how it sits in the box. Selected text boxes change with it.
import { newId } from "@kinda-sketchy/document";
import { Segmented } from "@kinda-sketchy/ui";
import { useRef, useSyncExternalStore } from "react";
import { useStore } from "zustand";
import type { OpenProject } from "../project/workspace";
import type { Editing } from "./editing";
import type { FontLibrary } from "./fonts";
import { applyTextStyle } from "./style";

/** How a style of a family is offered, so one list covers the weight and the slant. */
const styleKey = (weight: number, italic: boolean) => `${weight}/${italic ? "i" : "r"}`;

export function TextOptions({
  project,
  editing,
  fonts,
}: {
  project: OpenProject;
  editing: Editing;
  fonts: FontLibrary;
}) {
  const text = useStore(editing.store, (s) => s.text);
  // The list arrives after the fonts have been read, so the panel follows it.
  const families = useSyncExternalStore(fonts.onLoad, fonts.families);
  const gesture = useRef(newId());
  const fresh = () => (gesture.current = newId());
  const set = (change: Parameters<typeof applyTextStyle>[2]) =>
    applyTextStyle(project, editing, change, gesture.current);
  const control = { onFocus: fresh, onBlur: fresh };

  const family = families.find((f) => f.family.toLowerCase() === text.font.family.toLowerCase());
  const styles = family?.styles ?? [];
  return (
    <>
      <label className="select-field">
        Font
        <select
          value={family?.family ?? text.font.family}
          onChange={(e) => {
            fresh();
            const picked = families.find((f) => f.family === e.target.value);
            const style = picked?.styles.find((s) => !s.italic && s.weight === 400) ?? picked?.styles[0];
            set({ font: { family: e.target.value, weight: style?.weight ?? 400, italic: style?.italic ?? false } });
          }}
        >
          {!family && <option value={text.font.family}>{text.font.family} (not installed)</option>}
          {families.map((f) => (
            <option key={f.family} value={f.family}>
              {f.family}
            </option>
          ))}
        </select>
      </label>
      {styles.length > 1 && (
        <label className="select-field">
          Style
          <select
            value={styleKey(text.font.weight, text.font.italic)}
            onChange={(e) => {
              fresh();
              const picked = styles.find((s) => styleKey(s.weight, s.italic) === e.target.value);
              if (picked) set({ font: { ...text.font, weight: picked.weight, italic: picked.italic } });
            }}
          >
            {styles.map((s) => (
              <option key={`${s.file}/${s.index}`} value={styleKey(s.weight, s.italic)}>
                {s.style}
              </option>
            ))}
          </select>
        </label>
      )}
      <NumberField
        label="Size"
        value={text.size}
        min={1}
        max={2000}
        step={1}
        control={control}
        onChange={(size) => set({ size })}
      />
      <NumberField
        label="Line"
        value={text.lineHeight}
        min={0.5}
        max={5}
        step={0.05}
        control={control}
        onChange={(lineHeight) => set({ lineHeight })}
      />
      <NumberField
        label="Spacing"
        value={text.letterSpacing}
        min={-50}
        max={200}
        step={0.5}
        control={control}
        onChange={(letterSpacing) => set({ letterSpacing })}
      />
      <Segmented
        label="Alignment"
        value={text.align}
        options={[
          { value: "left", label: "Left" },
          { value: "centre", label: "Centre" },
          { value: "right", label: "Right" },
        ]}
        onChange={(align) => {
          fresh();
          set({ align });
        }}
      />
    </>
  );
}

/** One number in the panel, held between its limits. */
function NumberField({
  label,
  value,
  min,
  max,
  step,
  control,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  control: { onFocus: () => void; onBlur: () => void };
  onChange: (value: number) => void;
}) {
  return (
    <label className="number-field">
      {label}
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        {...control}
        onChange={(e) => {
          const v = e.target.valueAsNumber;
          if (v >= min && v <= max) onChange(v);
        }}
      />
    </label>
  );
}
