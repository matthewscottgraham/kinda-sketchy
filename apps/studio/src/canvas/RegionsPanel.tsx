// The regions of the canvas on screen: the named parts that export as images. Here they can be picked, renamed,
// placed exactly, given a pivot, tags and a scope, and switched in or out of the export.
import {
  ASSET_KINDS,
  changeRegion,
  deleteRegions,
  newId,
  type AssetKind,
  type Canvas,
  type Edit,
  type Id,
  type Region,
  type SceneObject,
} from "@kinda-sketchy/document";
import { kindOf, resolveExport } from "@kinda-sketchy/exchange";
import { Segmented, TrashIcon } from "@kinda-sketchy/ui";
import { KIND_LABELS } from "./assetKinds";
import { useRef, useState } from "react";
import { useStore } from "zustand";
import type { Commands } from "../commands/commands";
import type { OpenProject } from "../project/workspace";
import type { Editing } from "./editing";
import { groupRegions } from "./regionGroups";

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
  const pane = useStore(editing.store, (s) => s.pane);
  const gesture = useRef(newId());
  /** Sequences whose frames are listed. */
  const [unfolded, setUnfolded] = useState<ReadonlySet<Id>>(new Set());
  const fresh = () => (gesture.current = newId());
  const canvas = pane?.canvas ? project.state.canvases[pane.canvas] : undefined;
  const readOnly = project.readOnly !== null;
  if (!canvas) return null;
  const picked = canvas.regions.find((r) => r.id === pane?.region) ?? null;
  const inSequence = (id: Id) => canvas.sequences.some((s) => s.frames.some((f) => f.region === id));
  /** What a region of no kind of its own would export as. */
  const automatic = (r: Region) =>
    kindOf({ ...r, kind: undefined }, inSequence(r.id), resolveExport(canvas.export).defaultKind);
  const edit = (e: Edit<Canvas>, g?: string) => !readOnly && project.doc.editCanvas(canvas.id, e, g);
  const change = (label: string, id: Id, fn: (r: RegionDraft) => void, g?: string) =>
    edit(changeRegion(label, id, fn), g);
  const pick = (id: Id) => {
    editing.selectRegion(id);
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

  const placeNumber = (r: Region, field: "page" | "x" | "y", label: string) => (
    <label className="number-field">
      {label}
      <input
        type="number"
        step={1}
        min={field === "page" ? 1 : 0}
        value={r.place?.[field] ?? 0}
        disabled={readOnly}
        onFocus={fresh}
        onChange={(e) => {
          const v = e.target.valueAsNumber;
          if (whole(v, field === "page" ? 1 : 0))
            change(
              "Move in Picture",
              r.id,
              (d) => void (d.place = { ...d.place!, [field]: Math.round(v) }),
              gesture.current,
            );
        }}
      />
    </label>
  );

  const row = (r: Region) => (
    <li key={r.id} className={`region-row${r.id === picked?.id ? " selected" : ""}`}>
      <input
        type="checkbox"
        aria-label={`Export ${r.name}`}
        title="Include in the export"
        checked={r.include}
        disabled={readOnly}
        onChange={() =>
          change(r.include ? "Leave Out of Export" : "Include in Export", r.id, (d) => void (d.include = !d.include))
        }
      />
      <button
        type="button"
        className="ghost small region-name"
        aria-pressed={r.id === picked?.id}
        onClick={() => pick(r.id)}
      >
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
          if (r.id === picked?.id) editing.selectRegion(null);
        }}
      >
        <TrashIcon />
      </button>
    </li>
  );
  /** Folding a sequence away also lets go of a frame picked in it, so its settings are not left without a row. */
  const fold = (id: Id, regions: readonly Region[], shown: boolean) => {
    setUnfolded((was) => new Set(shown ? [...was].filter((x) => x !== id) : [...was, id]));
    if (shown && regions.some((r) => r.id === picked?.id)) editing.selectRegion(null);
  };
  const includeAll = (regions: readonly Region[], include: boolean) => {
    const label = include ? "Include in Export" : "Leave Out of Export";
    const edits = regions.map((r) => changeRegion(label, r.id, (d) => void (d.include = include)));
    edit({ label, change: (c) => edits.forEach((e) => e.change(c)) });
  };

  return (
    <div className="regions">
      <div className="region-actions">
        <button type="button" onClick={() => commands.run("canvas.export")}>
          Export…
        </button>
      </div>
      {canvas.regions.length === 0 ? (
        <p className="hint">None.</p>
      ) : (
        <ul className="region-list">
          {groupRegions(canvas).map((g) => {
            if (g.kind === "region") return row(g.region);
            const { sequence, regions } = g;
            const shown = unfolded.has(sequence.id) || regions.some((r) => r.id === picked?.id);
            const included = regions.filter((r) => r.include).length;
            return (
              <li key={sequence.id} className="region-group">
                <div className="region-row">
                  <input
                    type="checkbox"
                    aria-label={`Export every region of ${sequence.name}`}
                    title="Include every region in the export"
                    checked={included === regions.length}
                    ref={(el) => {
                      if (el) el.indeterminate = included > 0 && included < regions.length;
                    }}
                    disabled={readOnly}
                    onChange={() => includeAll(regions, included < regions.length)}
                  />
                  <button
                    type="button"
                    className="ghost small region-name"
                    aria-expanded={shown}
                    onClick={() => fold(sequence.id, regions, shown)}
                  >
                    <span aria-hidden>{shown ? "▾" : "▸"}</span> {sequence.name}
                  </button>
                  <span className="region-size">
                    {/* Regions, not frames: two frames of a sheet can show the same region, and the rows below
                        are one to a region, which is also one image in the export. */}
                    {regions.length} {regions.length === 1 ? "region" : "regions"}
                  </span>
                </div>
                {shown && <ul className="region-list">{regions.map(row)}</ul>}
              </li>
            );
          })}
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
          <label className="select-field">
            Kind
            <select
              value={picked.kind ?? ""}
              disabled={readOnly}
              onChange={(e) => {
                const kind = e.target.value as AssetKind | "";
                change("Change Kind", picked.id, (d) => void (kind === "" ? delete d.kind : (d.kind = kind)));
              }}
            >
              <option value="">Automatic ({KIND_LABELS[automatic(picked)].toLowerCase()})</option>
              {ASSET_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
          <p className="hint">What the region is for, so an app importing the export knows where it belongs.</p>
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
          <div className="pair">
            <label className="swatch-field">
              <input
                type="checkbox"
                checked={!!picked.place}
                disabled={readOnly}
                onChange={(e) =>
                  change(
                    e.target.checked ? "Set Place in Picture" : "Let the Packer Choose",
                    picked.id,
                    (d) => void (e.target.checked ? (d.place = { page: 1, x: 0, y: 0 }) : delete d.place),
                  )
                }
              />
              Place
            </label>
            {picked.place && (
              <>
                {placeNumber(picked, "page", "Pic")}
                {placeNumber(picked, "x", "X")}
                {placeNumber(picked, "y", "Y")}
              </>
            )}
          </div>
          {picked.place && (
            <p className="hint">
              Where this image goes in a packed picture, in that picture's own pixels. The packer lays everything else
              out around it. A place that will not fit, or that lands on another, is dropped with a note when you
              export.
            </p>
          )}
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
