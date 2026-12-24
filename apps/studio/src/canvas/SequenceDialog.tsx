// Chooses which regions become frames when some of them have tags, such as only those tagged "walk" on a sheet.
import type { Canvas } from "@kinda-sketchy/document";
import { Dialog } from "@kinda-sketchy/ui";
import { useState } from "react";
import type { StoreApi } from "zustand/vanilla";
import type { OpenProject } from "../project/workspace";
import type { Editing } from "./editing";
import type { CanvasPreferences } from "./preferences";
import { tagCounts } from "./regionGroups";
import { sequenceRegions, startSequence } from "./sequences";

const SHOWN = 8;
const frames = (n: number) => `${n} ${n === 1 ? "frame" : "frames"}`;

export function SequenceDialog({
  project,
  canvas,
  editing,
  preferences,
  onClose,
}: {
  project: OpenProject;
  canvas: Canvas;
  editing: Editing;
  preferences: StoreApi<CanvasPreferences>;
  onClose: () => void;
}) {
  /** Null for every region. */
  const [tag, setTag] = useState<string | null>(null);
  const all = sequenceRegions(canvas);
  const tags = tagCounts(all);
  const chosen = tag === null ? all : all.filter((r) => r.tags.includes(tag));
  const make = () => {
    onClose();
    startSequence(
      { project, editing, preferences },
      canvas,
      chosen.map((r) => r.id),
    );
  };
  return (
    <Dialog
      title="New Sequence from Regions"
      onClose={onClose}
      buttons={
        <>
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={chosen.length === 0} onClick={make}>
            Create
          </button>
        </>
      }
    >
      <form className="form" onSubmit={(e) => (e.preventDefault(), chosen.length > 0 && make())}>
        <label>
          Regions
          <select
            data-autofocus
            // Every tag gets a number, so no tag can be mistaken for "all".
            value={tag === null ? "all" : tags.findIndex((t) => t.tag === tag)}
            onChange={(e) => setTag(e.target.value === "all" ? null : tags[Number(e.target.value)]!.tag)}
          >
            <option value="all">All ({frames(all.length)})</option>
            {tags.map((t, i) => (
              <option key={t.tag} value={i}>
                Tagged “{t.tag}” ({frames(t.count)})
              </option>
            ))}
          </select>
        </label>
      </form>
      <ul className="file-list">
        {chosen.slice(0, SHOWN).map((r) => (
          <li key={r.id}>{r.name || "Region"}</li>
        ))}
        {chosen.length > SHOWN && <li>and {chosen.length - SHOWN} more</li>}
      </ul>
    </Dialog>
  );
}
