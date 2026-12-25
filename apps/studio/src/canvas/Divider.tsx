// A bar between two panels that can be dragged to resize them, or moved with the arrow keys.
import { useRef } from "react";

interface Props {
  label: string;
  /** The size being changed, in pixels. */
  value: number;
  min: number;
  max: number;
  /** 1 when dragging right makes the size bigger, -1 when it makes it smaller. */
  direction: 1 | -1;
  /** Runs up past the tool bar, for the panel beside it. */
  tall?: boolean;
  onChange: (value: number) => void;
  /** Called once the drag ends, to keep the size. */
  onDone: () => void;
}

export function Divider({ label, value, min, max, direction, tall, onChange, onDone }: Props) {
  const start = useRef<{ x: number; value: number } | null>(null);
  const clamp = (v: number) => Math.round(Math.min(max, Math.max(min, v)));
  return (
    <div
      className={`divider${tall ? " tall" : ""}`}
      role="separator"
      aria-label={label}
      aria-orientation="vertical"
      aria-valuenow={Math.round(value)}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, value };
      }}
      onPointerMove={(e) => {
        if (start.current) onChange(clamp(start.current.value + (e.clientX - start.current.x) * direction));
      }}
      onPointerUp={() => {
        start.current = null;
        onDone();
      }}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 40 : 10;
        const by = e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0;
        if (!by) return;
        e.preventDefault();
        onChange(clamp(value + by * direction));
        onDone();
      }}
    />
  );
}
