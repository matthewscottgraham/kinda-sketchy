// Each shown region's name, written over the canvas beside its box. Text, so it stays sharp and reads at any zoom,
// and never part of an export.
import type { Canvas, Id } from "@kinda-sketchy/document";
import { shownRegions, type View } from "@kinda-sketchy/editor";

interface Props {
  canvas: Canvas;
  view: View;
  /** The pane's size in screen pixels. */
  size: { width: number; height: number };
  /** The picked region, whose name is marked out from the rest. */
  picked: Id | null;
}

/** Narrower than this on screen and the name would be wider than the region it belongs to, so it is left off. */
const LEAST_WIDE = 28;
/** How tall a name is, so one whose box starts above the view is held at the top of the pane rather than lost. */
const NAME_HEIGHT = 18;

export function RegionNames({ canvas, view, size, picked }: Props) {
  const names = shownRegions(canvas, picked).flatMap((r) => {
    const x = (r.x - view.x) * view.zoom;
    const y = (r.y - view.y) * view.zoom;
    const [w, h] = [r.width * view.zoom, r.height * view.zoom];
    if (w < LEAST_WIDE) return [];
    // Only the regions with some of their box in the pane.
    if (x + w < 0 || y + h < 0 || x > size.width || y > size.height) return [];
    return [
      <span
        key={r.id}
        className={`region-name-mark${r.id === picked ? " picked" : ""}`}
        style={{ left: Math.round(x), top: Math.round(Math.max(0, y - NAME_HEIGHT)), maxWidth: Math.round(w) }}
      >
        {r.name || "Region"}
      </span>,
    ];
  });
  if (!names.length) return null;
  // Read out by the canvas's own label instead, so a screen reader is not given the names twice.
  return (
    <div className="region-names" aria-hidden>
      {names}
    </div>
  );
}
