import type { CSSProperties } from "react";

interface Props {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}

export function Slider({ label, value, min = 0, max = 100, step = 1, disabled, onChange }: Props) {
  const filled = { "--filled": `${((value - min) / (max - min)) * 100}%` } as CSSProperties;
  return (
    <label className="field">
      {label}
      <input
        type="range"
        style={filled}
        {...{ value, min, max, step, disabled }}
        onChange={(e) => onChange(e.target.valueAsNumber)}
      />
      <output>{value}</output>
    </label>
  );
}
