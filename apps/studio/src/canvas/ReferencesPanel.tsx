// The reference pictures on the canvas on screen. They draw like any object but never export. Here they can be
// imported, picked, hidden, locked, faded and removed without hunting through the layers.
import {
  changeObject,
  deleteObjects,
  newId,
  type Canvas,
  type Edit,
  type Reference,
  type SceneObject,
} from "@kinda-sketchy/document";
import { EyeIcon, EyeOffIcon, LockIcon, TrashIcon, UnlockIcon } from "@kinda-sketchy/ui";
import { useRef } from "react";
import { useStore } from "zustand";
import type { OpenProject } from "../project/workspace";
import type { Editing } from "./editing";

interface Props {
  project: OpenProject;
  editing: Editing;
  onImport: () => void;
}

function referencesIn(list: readonly SceneObject[]): Reference[] {
  return list.flatMap((o) => (o.type === "reference" ? [o] : o.type === "group" ? referencesIn(o.children) : []));
}

export function ReferencesPanel({ project, editing, onImport }: Props) {
  const pane = useStore(editing.store, (s) => s.panes[s.focused]);
  const focused = useStore(editing.store, (s) => s.focused);
  const gesture = useRef(newId());
  const canvas = pane?.canvas ? project.state.canvases[pane.canvas] : undefined;
  const readOnly = project.readOnly !== null;
  const list = canvas ? [...canvas.layers].reverse().flatMap((l) => referencesIn([...l.objects].reverse())) : [];
  const edit = (e: Edit<Canvas>, g?: string) => canvas && !readOnly && project.doc.editCanvas(canvas.id, e, g);
  /** The settings every reference has, which the rows change. */
  type Settings = { visible: boolean; locked: boolean; opacity: number };
  const change = (label: string, id: string, fn: (r: Settings) => void, g?: string) =>
    edit(changeObject(label, id, fn), g);

  return (
    <div className="references">
      <p className="references-note">Pictures to draw over. They show on the canvas and are never part of an export.</p>
      <button type="button" disabled={readOnly || !canvas} onClick={onImport}>
        Import Reference…
      </button>
      {list.length > 0 && (
        <ul className="reference-list">
          {list.map((r) => {
            const selected = pane?.selection.includes(r.id);
            return (
              <li key={r.id} className={selected ? "selected" : undefined}>
                <button
                  type="button"
                  className="ghost small reference-name"
                  title="Select"
                  aria-pressed={!!selected}
                  disabled={r.locked || !r.visible}
                  onClick={() => editing.select(focused, [r.id])}
                >
                  {r.name ?? "Reference"}
                </button>
                <button
                  type="button"
                  className="icon-only ghost small"
                  aria-label={r.visible ? `Hide ${r.name ?? "Reference"}` : `Show ${r.name ?? "Reference"}`}
                  aria-pressed={!r.visible}
                  disabled={readOnly}
                  onClick={() => change(r.visible ? "Hide" : "Show", r.id, (o) => void (o.visible = !o.visible))}
                >
                  {r.visible ? <EyeIcon /> : <EyeOffIcon />}
                </button>
                <button
                  type="button"
                  className="icon-only ghost small"
                  aria-label={r.locked ? `Unlock ${r.name ?? "Reference"}` : `Lock ${r.name ?? "Reference"}`}
                  aria-pressed={r.locked}
                  disabled={readOnly}
                  onClick={() => change(r.locked ? "Unlock" : "Lock", r.id, (o) => void (o.locked = !o.locked))}
                >
                  {r.locked ? <LockIcon /> : <UnlockIcon />}
                </button>
                <button
                  type="button"
                  className="icon-only ghost small"
                  aria-label={`Delete ${r.name ?? "Reference"}`}
                  disabled={readOnly}
                  onClick={() => edit(deleteObjects([r.id]))}
                >
                  <TrashIcon />
                </button>
                <label className="reference-opacity">
                  <span>Opacity</span>
                  <input
                    type="range"
                    min={5}
                    max={100}
                    step={5}
                    value={Math.round(r.opacity * 100)}
                    disabled={readOnly}
                    onPointerDown={() => (gesture.current = newId())}
                    onKeyDown={() => (gesture.current = newId())}
                    onChange={(e) =>
                      change("Opacity", r.id, (o) => void (o.opacity = e.target.valueAsNumber / 100), gesture.current)
                    }
                  />
                  <output>{Math.round(r.opacity * 100)}%</output>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
