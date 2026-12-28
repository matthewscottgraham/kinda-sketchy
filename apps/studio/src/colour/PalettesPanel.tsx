// The project's palettes. Click a swatch to draw with it, Shift-click to use it for outlines, double-click to change
// or delete it. Palettes are part of the project, so changes to them undo like changes to the canvas list.
import {
  addPalette,
  changePalette,
  createPalette,
  deletePalette,
  newId,
  type Edit,
  type Id,
  type Project,
  type Swatch,
} from "@kinda-sketchy/document";
import { PlusIcon, Popover, TrashIcon } from "@kinda-sketchy/ui";
import { useRef, useState } from "react";
import { useStore } from "zustand";
import type { Brushes } from "../canvas/brushes";
import type { Editing } from "../canvas/editing";
import { chooseColour } from "../canvas/style";
import { NameDialog } from "../project/NameDialog";
import type { OpenProject } from "../project/workspace";
import { Chip, ColourPicker } from "./ColourPicker";
import type { RecentColours } from "./recent";

interface Props {
  project: OpenProject;
  editing: Editing;
  brushes: Brushes;
  colours: RecentColours;
}

/** Where a swatch is: which palette, which group and its place in the group. */
interface Place {
  palette: Id;
  group: Id;
  index: number;
}

/** The next free name like "Palette 2". */
const nextName = (base: string, taken: readonly string[]) => {
  let n = taken.length + 1;
  while (taken.includes(`${base} ${n}`)) n++;
  return `${base} ${n}`;
};

/** Makes a palette and opens it. Lives in the panel's header. */
export function NewPaletteButton({ project, editing }: { project: OpenProject; editing: Editing }) {
  const palettes = project.state.project.palettes;
  return (
    <button
      type="button"
      className="icon-only ghost"
      aria-label="New Palette"
      title="New Palette"
      disabled={project.readOnly !== null}
      onClick={() => {
        const made = createPalette(
          nextName(
            "Palette",
            palettes.map((p) => p.name),
          ),
        );
        project.doc.editProject(addPalette(made));
        editing.setPalette(made.id);
      }}
    >
      <PlusIcon />
    </button>
  );
}

export function PalettesPanel({ project, editing, brushes, colours }: Props) {
  const palettes = project.state.project.palettes;
  const tool = useStore(editing.store, (s) => s.tool);
  const fill = useStore(editing.store, (s) => s.style.fill);
  const brushColour = useStore(brushes.store, (s) => s.color);
  const chosen = useStore(editing.store, (s) => s.palette);
  const [renaming, setRenaming] = useState<{ title: string; name: string; save: (n: string) => void } | null>(null);
  const [editingSwatch, setEditingSwatch] = useState<{ place: Place; anchor: HTMLElement } | null>(null);
  const gesture = useRef(newId());
  const palette = palettes.find((p) => p.id === chosen) ?? palettes[0];
  const readOnly = project.readOnly !== null;
  const edit = (e: Edit<Project>, g?: string) => !readOnly && project.doc.editProject(e, g);
  /** What a new swatch takes: the colour the current tool draws with. */
  const current = tool === "brush" ? brushColour : (fill ?? brushColour);

  const change = (label: string, fn: Parameters<typeof changePalette>[2], g?: string) =>
    palette && edit(changePalette(label, palette.id, fn), g);

  const swatchAt = (place: Place): Swatch | undefined =>
    palettes.find((p) => p.id === place.palette)?.groups.find((g) => g.id === place.group)?.swatches[place.index];

  const renameGroup = ({ id, name }: { id: Id; name: string }) =>
    !readOnly &&
    setRenaming({
      title: "Rename Group",
      name,
      save: (next) =>
        change("Rename Group", (p) => {
          const g = p.groups.find((x) => x.id === id);
          if (g) g.name = next;
        }),
    });

  if (!palette) return <p className="hint">None.</p>;

  return (
    <div className="palettes">
      <div className="palette-bar">
        <select aria-label="Palette" value={palette.id} onChange={(e) => editing.setPalette(e.target.value)}>
          {palettes.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="ghost small"
          disabled={readOnly}
          onClick={() =>
            setRenaming({
              title: "Rename Palette",
              name: palette.name,
              save: (name) => change("Rename Palette", (p) => void (p.name = name)),
            })
          }
        >
          Rename
        </button>
        <button
          type="button"
          className="icon-only ghost small danger-hover"
          aria-label="Delete Palette"
          title="Delete Palette"
          disabled={readOnly}
          onClick={() => {
            edit(deletePalette(palette.id));
            editing.setPalette(null);
          }}
        >
          <TrashIcon />
        </button>
      </div>
      <div className="palette-groups">
        {palette.groups.map((group) => (
          <section key={group.id} className="palette-group" aria-label={group.name}>
            <header>
              <button
                type="button"
                className="row"
                title="Double-click or press F2 to rename"
                onDoubleClick={() => renameGroup(group)}
                onKeyDown={(e) => e.key === "F2" && renameGroup(group)}
              >
                {group.name}
              </button>
              <button
                type="button"
                className="icon-only ghost small danger-hover faint"
                aria-label={`Delete ${group.name}`}
                title="Delete Group"
                disabled={readOnly}
                onClick={() =>
                  change("Delete Group", (p) => void (p.groups = p.groups.filter((g) => g.id !== group.id)))
                }
              >
                <TrashIcon />
              </button>
            </header>
            <div className="palette-swatches">
              {group.swatches.map((s, index) => {
                const place = { palette: palette.id, group: group.id, index };
                return (
                  <button
                    key={index}
                    type="button"
                    className="colour-swatch"
                    title={`${s.name ? `${s.name} ` : ""}${s.colour}\nShift-click for outlines. Double-click or press F2 to change.`}
                    aria-label={s.name ?? s.colour}
                    onClick={(e) => {
                      if (e.detail > 1) return;
                      const g = newId();
                      chooseColour(project, editing, brushes, s.colour, e.shiftKey ? "outline" : "fill", g);
                      colours.remember(s.colour);
                    }}
                    onDoubleClick={(e) => !readOnly && setEditingSwatch({ place, anchor: e.currentTarget })}
                    onKeyDown={(e) =>
                      e.key === "F2" && !readOnly && setEditingSwatch({ place, anchor: e.currentTarget })
                    }
                  >
                    <Chip colour={s.colour} size={20} />
                  </button>
                );
              })}
              <button
                type="button"
                className="icon-only ghost small add-swatch"
                aria-label={`Add the current colour to ${group.name}`}
                title="Add the Current Colour"
                disabled={readOnly}
                onClick={() =>
                  change(
                    "Add Swatch",
                    (p) => void p.groups.find((g) => g.id === group.id)?.swatches.push({ colour: current }),
                  )
                }
              >
                <PlusIcon />
              </button>
            </div>
          </section>
        ))}
        <button
          type="button"
          className="ghost small add-group"
          disabled={readOnly}
          onClick={() =>
            change(
              "Add Group",
              (p) =>
                void p.groups.push({
                  id: newId(),
                  name: nextName(
                    "Group",
                    p.groups.map((g) => g.name),
                  ),
                  swatches: [],
                }),
            )
          }
        >
          Add Group
        </button>
      </div>
      {editingSwatch && swatchAt(editingSwatch.place) && (
        <SwatchEditor
          anchor={editingSwatch.anchor}
          swatch={swatchAt(editingSwatch.place)!}
          onClose={() => {
            setEditingSwatch(null);
            gesture.current = newId();
          }}
          onChange={(next) => {
            const { group, index } = editingSwatch.place;
            change(
              "Change Swatch",
              (p) => {
                const list = p.groups.find((g) => g.id === group)?.swatches;
                if (list?.[index]) list[index] = next;
              },
              `swatch-${gesture.current}`,
            );
          }}
          onDelete={() => {
            const { group, index } = editingSwatch.place;
            change("Delete Swatch", (p) => void p.groups.find((g) => g.id === group)?.swatches.splice(index, 1));
            setEditingSwatch(null);
          }}
        />
      )}
      {renaming && (
        <NameDialog
          title={renaming.title}
          name={renaming.name}
          onSave={renaming.save}
          onClose={() => setRenaming(null)}
        />
      )}
    </div>
  );
}

function SwatchEditor({
  anchor,
  swatch,
  onChange,
  onDelete,
  onClose,
}: {
  anchor: HTMLElement;
  swatch: Swatch;
  onChange: (s: Swatch) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const named = (name: string): Swatch =>
    name.trim() ? { colour: swatch.colour, name: name.trim() } : { colour: swatch.colour };
  return (
    <Popover anchor={anchor} onClose={onClose}>
      <ColourPicker
        value={swatch.colour}
        onChange={(colour) => onChange(swatch.name ? { colour, name: swatch.name } : { colour })}
      />
      <div className="swatch-editor">
        <input
          aria-label="Swatch name"
          placeholder="Name"
          defaultValue={swatch.name ?? ""}
          onBlur={(e) => onChange(named(e.target.value))}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
        <button type="button" className="ghost small danger-hover" onClick={onDelete}>
          Delete
        </button>
      </div>
    </Popover>
  );
}
