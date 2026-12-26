// A bar between two panels that can be dragged to resize them, or moved with the arrow keys.
import { useRef } from "react";

interface Props {
  label: string;
  /** The size being changed, in pixels. */
  value: number;
  min: number;
  max: number;
  /** 1 when dragging right, or down, makes the size bigger, -1 when it makes it smaller. */
  direction: 1 | -1;
  /** "x" for a bar between columns, "y" for one between rows. */
  axis?: "x" | "y";
  /** Runs up past the tool bar, for the panel beside it. */
  tall?: boolean;
  onChange: (value: number) => void;
  /** Called once the drag ends, to keep the size. */
  onDone: () => void;
}

export function Divider({ label, value, min, max, direction, axis = "x", tall, onChange, onDone }: Props) {
  const start = useRef<{ at: number; value: number } | null>(null);
  const clamp = (v: number) => Math.round(Math.min(max, Math.max(min, v)));
  const along = (e: { clientX: number; clientY: number }) => (axis === "x" ? e.clientX : e.clientY);
  const keys = axis === "x" ? (["ArrowRight", "ArrowLeft"] as const) : (["ArrowDown", "ArrowUp"] as const);
  return (
    <div
      className={`divider${axis === "y" ? " across" : ""}${tall ? " tall" : ""}`}
      role="separator"
      aria-label={label}
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      aria-valuenow={Math.round(value)}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { at: along(e), value };
      }}
      onPointerMove={(e) => {
        if (start.current) onChange(clamp(start.current.value + (along(e) - start.current.at) * direction));
      }}
      onPointerUp={() => {
        start.current = null;
        onDone();
      }}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 40 : 10;
        const by = e.key === keys[0] ? step : e.key === keys[1] ? -step : 0;
        if (!by) return;
        e.preventDefault();
        onChange(clamp(value + by * direction));
        onDone();
      }}
    />
  );
}
