// Swaps the colours a drawing uses: one at a time, or all at once onto the nearest swatch of a palette.
// Nothing changes until it is accepted, so the before and after can be compared first.
import { canvasColours, colourCounts, findObject, recolour, type Canvas } from "@kinda-sketchy/document";
import { nearestColour } from "@kinda-sketchy/geometry";
import { Dialog } from "@kinda-sketchy/ui";
import { useState } from "react";
import type { OpenProject } from "../project/workspace";
import type { Editing } from "../canvas/editing";

interface Props {
  project: OpenProject;
  canvas: Canvas;
  editing: Editing;
  onClose: () => void;
}

export function RemapColoursDialog({ project, canvas, editing, onClose }: Props) {
  const selection = editing.current().selection;
  const objects = selection.flatMap((id) => {
    const found = findObject(canvas, id)?.object;
    return found ? [found] : [];
  });
  const used = objects.length
    ? [...colourCounts(objects)].map(([colour, count]) => ({ colour, count })).sort((a, b) => b.count - a.count)
    : canvasColours(canvas);
  const [to, setTo] = useState<Record<string, string>>({});
  const palettes = project.state.project.palettes;
  const [palette, setPalette] = useState(palettes[0]?.id ?? "");

  const changes = used.filter((u) => to[u.colour] && to[u.colour] !== u.colour);
  const where = objects.length
    ? objects.length === 1
      ? "the selected object"
      : `${objects.length} selected objects`
    : "this canvas";

  const mapToPalette = () => {
    const swatches = (palettes.find((p) => p.id === palette)?.groups ?? []).flatMap((g) =>
      g.swatches.map((s) => s.colour.toLowerCase()),
    );
    if (!swatches.length) return;
    const made: Record<string, string> = {};
    for (const u of used) {
      const near = nearestColour(u.colour, swatches);
      if (near) made[u.colour] = near;
    }
    setTo(made);
  };

  const accept = () => {
    if (changes.length)
      project.doc.editCanvas(
        canvas.id,
        recolour(new Map(changes.map((c) => [c.colour, to[c.colour]!])), objects.length ? selection : undefined),
      );
    onClose();
  };

  return (
    <Dialog
      title="Remap Colours"
      onClose={onClose}
      buttons={
        <>
          <button type="button" className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" disabled={!changes.length || project.readOnly !== null} onClick={accept}>
            Change {changes.length} {changes.length === 1 ? "Colour" : "Colours"}
          </button>
        </>
      }
    >
      <p className="hint">Every colour in {where}, most used first. Nothing changes until this is accepted.</p>
      {palettes.length > 0 && (
        <div className="remap-palette">
          <label>
            Palette
            <select aria-label="Palette" value={palette} onChange={(e) => setPalette(e.target.value)}>
              {palettes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <button type="button" className="ghost small" onClick={mapToPalette}>
            Map to Palette
          </button>
          <button type="button" className="ghost small" disabled={!changes.length} onClick={() => setTo({})}>
            Clear
          </button>
        </div>
      )}
      {used.length === 0 && <p className="hint">No colours here yet.</p>}
      <ul className="remap-list">
        {used.map((u) => (
          <li key={u.colour} className="remap-row">
            <span className="swatch" style={{ background: u.colour }} />
            <code>{u.colour}</code>
            <span className="remap-count">
              {u.count} {u.count === 1 ? "use" : "uses"}
            </span>
            <span aria-hidden="true">→</span>
            <input
              type="color"
              aria-label={`New colour for ${u.colour}`}
              value={(to[u.colour] ?? u.colour).slice(0, 7)}
              onChange={(e) => setTo({ ...to, [u.colour]: e.target.value })}
            />
            {to[u.colour] && to[u.colour] !== u.colour && (
              <button
                type="button"
                className="ghost small"
                aria-label={`Keep ${u.colour}`}
                onClick={() => {
                  const rest = { ...to };
                  delete rest[u.colour];
                  setTo(rest);
                }}
              >
                Keep
              </button>
            )}
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
