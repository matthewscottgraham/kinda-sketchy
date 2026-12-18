// The regions of the canvas on screen: the named parts that export as images. Here they can be picked, renamed,
// placed exactly, given a pivot, tags and a scope, and switched in or out of the export.
import {
  changeRegion,
  deleteRegions,
  newId,
  type Canvas,
  type Edit,
  type Id,
  type Region,
  type SceneObject,
} from "@kinda-sketchy/document";
import { Segmented, TrashIcon } from "@kinda-sketchy/ui";
import { useRef } from "react";
import { useStore } from "zustand";
import type { Commands } from "../commands/commands";
import type { OpenProject } from "../project/workspace";
import type { Editing } from "./editing";

/** A region as an edit may change it. */
type RegionDraft = Parameters<Parameters<typeof changeRegion>[2]>[0];

interface Props {
  project: OpenProject;
  editing: Editing;
  commands: Commands;
}

/** A text box that changes the document once, when it loses focus or Enter is pressed. */
function CommitField({
  label,
  value,
  disabled,
  onCommit,
}: {
  label: string;
  value: string;
  disabled: boolean;
  onCommit: (v: string) => void;
}) {
  return (
    <label className="text-field">
      {label}
      <input
        key={value}
        type="text"
        defaultValue={value}
        disabled={disabled}
        onBlur={(e) => e.target.value !== value && onCommit(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
    </label>
  );
}

/** Layers and the groups directly in them, which a region's scope can name. */
function scopeChoices(canvas: Canvas): { id: Id; name: string; depth: number }[] {
  const groups = (list: readonly SceneObject[]) =>
    [...list].reverse().flatMap((o) => (o.type === "group" ? [{ id: o.id, name: o.name || "Group", depth: 1 }] : []));
  return [...canvas.layers].reverse().flatMap((l) => [{ id: l.id, name: l.name, depth: 0 }, ...groups(l.objects)]);
}

export function RegionsPanel({ project, editing, commands }: Props) {
  const pane = useStore(editing.store, (s) => s.panes[s.focused]);
  const focused = useStore(editing.store, (s) => s.focused);
  const gesture = useRef(newId());
  const fresh = () => (gesture.current = newId());
  const canvas = pane?.canvas ? project.state.canvases[pane.canvas] : undefined;
  const readOnly = project.readOnly !== null;
  if (!canvas) return null;
  const picked = canvas.regions.find((r) => r.id === pane?.region) ?? null;
  const edit = (e: Edit<Canvas>, g?: string) => !readOnly && project.doc.editCanvas(canvas.id, e, g);
  const change = (label: string, id: Id, fn: (r: RegionDraft) => void, g?: string) =>
    edit(changeRegion(label, id, fn), g);
  const pick = (id: Id) => {
    editing.selectRegion(focused, id);
    editing.setTool("region");
  };
  const whole = (v: number, least: number) => Number.isFinite(v) && Math.round(v) >= least;

  const number = (r: Region, field: "x" | "y" | "width" | "height", label: string) => (
    <label className="number-field">
      {label}
      <input
        type="number"
        step={1}
        min={field === "width" || field === "height" ? 1 : undefined}
        value={r[field]}
        disabled={readOnly}
        onFocus={fresh}
        onChange={(e) => {
          const v = e.target.valueAsNumber;
          if (whole(v, field === "width" || field === "height" ? 1 : -1e6))
            change("Move Region", r.id, (d) => void (d[field] = Math.round(v)), gesture.current);
        }}
      />
    </label>
  );

  const pivotNumber = (r: Region, axis: "x" | "y") => (
    <label className="number-field">
      {axis.toUpperCase()}
      <input
        type="number"
        step={1}
        value={r.pivot?.[axis] ?? 0}
        disabled={readOnly}
        onFocus={fresh}
        onChange={(e) => {
          const v = e.target.valueAsNumber;
          if (Number.isFinite(v))
            change("Move Pivot", r.id, (d) => void (d.pivot = { ...d.pivot!, [axis]: Math.round(v) }), gesture.current);
        }}
      />
    </label>
  );

  return (
    <div className="regions">
      <p className="references-note">Named parts of the canvas. Each exports as an image.</p>
      <div className="region-actions">
        <button
          type="button"
          disabled={!commands.get("region.from-selection").isEnabled?.()}
          onClick={() => commands.run("region.from-selection")}
        >
          From Selection
        </button>
        <button type="button" onClick={() => commands.run("canvas.export")}>
          Export…
        </button>
      </div>
      {canvas.regions.length === 0 ? (
        <p className="hint">
          Use the region tool to drag out a region, or select artwork and choose From Selection. With no regions, the
          whole canvas exports as one image.
        </p>
      ) : (
        <ul className="region-list">
          {canvas.regions.map((r) => (
            <li key={r.id} className={r.id === picked?.id ? "selected" : undefined}>
              <input
                type="checkbox"
                aria-label={`Export ${r.name}`}
                title="Include in the export"
                checked={r.include}
                disabled={readOnly}
                onChange={() =>
                  change(
                    r.include ? "Leave Out of Export" : "Include in Export",
                    r.id,
                    (d) => void (d.include = !d.include),
                  )
                }
              />
              <button type="button" className="ghost small region-name" onClick={() => pick(r.id)}>
                {r.name || "Region"}
              </button>
              <span className="region-size">
                {r.width}×{r.height}
              </span>
              <button
                type="button"
                className="icon-only ghost small"
                aria-label={`Delete ${r.name}`}
                disabled={readOnly}
                onClick={() => {
                  edit(deleteRegions([r.id]));
                  if (r.id === picked?.id) editing.selectRegion(focused, null);
                }}
              >
                <TrashIcon />
              </button>
            </li>
          ))}
        </ul>
      )}
      {picked && (
        <fieldset className="region-details plain-fieldset" disabled={readOnly} aria-label={`${picked.name} settings`}>
          <CommitField
            label="Name"
            value={picked.name}
            disabled={readOnly}
            onCommit={(v) => change("Rename Region", picked.id, (d) => void (d.name = v.trim() || d.name))}
          />
          <div className="pair">
            {number(picked, "x", "X")}
            {number(picked, "y", "Y")}
          </div>
          <div className="pair">
            {number(picked, "width", "W")}
            {number(picked, "height", "H")}
          </div>
          <div className="pair">
            <label className="swatch-field">
              <input
                type="checkbox"
                checked={!!picked.pivot}
                onChange={(e) =>
                  change(
                    e.target.checked ? "Add Pivot" : "Remove Pivot",
                    picked.id,
                    (d) =>
                      void (e.target.checked
                        ? (d.pivot = { x: Math.round(d.width / 2), y: d.height })
                        : delete d.pivot),
                  )
                }
              />
              Pivot
            </label>
            {picked.pivot && (
              <>
                {pivotNumber(picked, "x")}
                {pivotNumber(picked, "y")}
              </>
            )}
          </div>
          <CommitField
            label="Tags"
            value={picked.tags.join(", ")}
            disabled={readOnly}
            onCommit={(v) =>
              change(
                "Change Tags",
                picked.id,
                (d) =>
                  void (d.tags = [
                    ...new Set(
                      v
                        .split(",")
                        .map((t) => t.trim())
                        .filter(Boolean),
                    ),
                  ]),
              )
            }
          />
          <label className="swatch-field" title="Cut away see-through edges. Where the image sat is kept in the list.">
            <input
              type="checkbox"
              checked={picked.trim}
              onChange={() => change("Trim", picked.id, (d) => void (d.trim = !d.trim))}
            />
            Trim see-through edges
          </label>
          <Segmented
            label="Draws"
            value={picked.scope ? "chosen" : "all"}
            options={[
              { value: "all", label: "Everything" },
              { value: "chosen", label: "Chosen Layers" },
            ]}
            onChange={(v) =>
              change("Change Region Layers", picked.id, (d) => void (v === "all" ? delete d.scope : (d.scope = [])))
            }
          />
          {picked.scope && (
            <ul className="scope-list">
              {scopeChoices(canvas).map((c) => (
                <li key={c.id} style={{ paddingLeft: c.depth * 14 }}>
                  <label className="swatch-field">
                    <input
                      type="checkbox"
                      checked={picked.scope!.includes(c.id)}
                      onChange={(e) =>
                        change(
                          "Change Region Layers",
                          picked.id,
                          (d) =>
                            void (d.scope = e.target.checked
                              ? [...(d.scope ?? []), c.id]
                              : (d.scope ?? []).filter((id) => id !== c.id)),
                        )
                      }
                    />
                    {c.name}
                  </label>
                </li>
              ))}
            </ul>
          )}
          <p className="hint">
            {picked.scope
              ? "Draws only what is ticked, even if hidden, and no background."
              : "Draws everything visible in the box."}
          </p>
        </fieldset>
      )}
    </div>
  );
}
