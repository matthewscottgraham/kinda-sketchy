// The layers of the canvas in the focused pane, top first, with the objects in each.
import {
  addLayer,
  changeLayer,
  changeObject,
  createLayer,
  deleteLayer,
  hiddenByFrame,
  moveLayer,
  moveObject,
  OBJECT_NAMES,
  type Canvas,
  type Id,
  type Layer,
  type SceneObject,
} from "@kinda-sketchy/document";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  PlusIcon,
  TrashIcon,
  UnlockIcon,
} from "@kinda-sketchy/ui";
import { useRef, useState } from "react";
import { useStore } from "zustand";
import type { OpenProject } from "../project/workspace";
import { AppearanceFields } from "./AppearanceFields";
import type { Editing } from "./editing";

/** Rows past this in one list are summed up, so a huge layer does not slow the panel. */
const MOST_ROWS = 300;

/** A row a drag can start on: an object, with the layer or group holding it, or a layer, which has no holder. */
interface Row {
  id: Id;
  parent: Id | null;
}

const nameOf = (o: SceneObject) =>
  o.type === "unknown" ? `Unknown (${o.originalType})` : (o.name ?? OBJECT_NAMES[o.type]);

interface Toggles {
  visible: boolean;
  locked: boolean;
  name: string;
  disabled: boolean;
  onVisible: () => void;
  onLocked: () => void;
}

function RowToggles({ visible, locked, name, disabled, onVisible, onLocked }: Toggles) {
  return (
    <>
      <button
        type="button"
        className="icon-only ghost small"
        aria-label={visible ? `Hide ${name}` : `Show ${name}`}
        aria-pressed={!visible}
        title={visible ? "Hide" : "Show"}
        disabled={disabled}
        onClick={onVisible}
      >
        {visible ? <EyeIcon /> : <EyeOffIcon />}
      </button>
      <button
        type="button"
        className={`icon-only ghost small${locked ? "" : " faint"}`}
        aria-label={locked ? `Unlock ${name}` : `Lock ${name}`}
        aria-pressed={locked}
        title={locked ? "Unlock" : "Lock"}
        disabled={disabled}
        onClick={onLocked}
      >
        {locked ? <LockIcon /> : <UnlockIcon />}
      </button>
    </>
  );
}

/** Adds a layer above the one chosen, which is where people expect it. Shown in the panel's header. */
export function NewLayerButton({ project, editing }: { project: OpenProject; editing: Editing }) {
  const pane = useStore(editing.store, (s) => s.panes[s.focused]);
  const canvas: Canvas | undefined = pane?.canvas ? project.state.canvases[pane.canvas] : undefined;
  return (
    <button
      type="button"
      className="icon-only ghost"
      aria-label="New Layer"
      title="New Layer"
      disabled={!canvas || project.readOnly !== null}
      onClick={() => {
        if (!canvas) return;
        const layer = createLayer(`Layer ${canvas.layers.length + 1}`);
        const at = canvas.layers.findIndex((l) => l.id === editing.layerOf(canvas));
        project.doc.editCanvas(canvas.id, addLayer(layer, at + 1));
        editing.setLayer(canvas.id, layer.id);
      }}
    >
      <PlusIcon />
    </button>
  );
}

/** `heading` draws the panel's own title and add button. A dock draws its own, so it passes false. */
export function LayersPanel({
  project,
  editing,
  heading = true,
}: {
  project: OpenProject;
  editing: Editing;
  heading?: boolean;
}) {
  const pane = useStore(editing.store, (s) => s.panes[s.focused]);
  const focused = useStore(editing.store, (s) => s.focused);
  useStore(editing.store, (s) => s.layers);
  const [open, setOpen] = useState<ReadonlySet<Id>>(new Set());
  const [renaming, setRenaming] = useState<Id | null>(null);
  /** The row being dragged, and the row it is over, so the drop shows before the button is let go. */
  const [dragging, setDragging] = useState<Row | null>(null);
  const [over, setOver] = useState<Id | null>(null);
  /** The layer whose name gets the focus back after renaming with the keyboard. */
  const refocus = useRef<Id | null>(null);
  const canvas: Canvas | undefined = pane?.canvas ? project.state.canvases[pane.canvas] : undefined;
  if (!canvas) return <aside className="layers" aria-label="Layers" />;

  const readOnly = project.readOnly !== null;
  const active = editing.layerOf(canvas);
  const edit = (e: Parameters<typeof project.doc.editCanvas>[1]) => project.doc.editCanvas(canvas.id, e);
  const toggleOpen = (id: Id) =>
    setOpen((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  /**
   * What a row needs to be dragged and dropped. A row drops only among the rows beside it: the objects of one
   * layer or group, or the layers themselves. Dropping on a row puts the dragged one in its place.
   */
  const rowDrag = (row: Row, name: string, drop: () => void) => ({
    draggable: !readOnly,
    "aria-grabbed": dragging?.id === row.id || undefined,
    title: readOnly ? undefined : `Drag to reorder ${name}`,
    onDragStart: (e: React.DragEvent) => {
      e.stopPropagation();
      setDragging(row);
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", name);
    },
    onDragEnd: (e: React.DragEvent) => {
      e.stopPropagation();
      setDragging(null);
      setOver(null);
    },
    onDragOver: (e: React.DragEvent) => {
      if (!dragging || dragging.parent !== row.parent || dragging.id === row.id) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "move";
      if (over !== row.id) setOver(row.id);
    },
    onDragLeave: () => void (over === row.id && setOver(null)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (dragging && dragging.parent === row.parent && dragging.id !== row.id) drop();
      setDragging(null);
      setOver(null);
    },
  });
  const dragClass = (id: Id) => `${dragging?.id === id ? " dragging" : ""}${over === id ? " drop-over" : ""}`;

  const selection = new Set(pane!.selection);
  // Other frames of the sequence open in the timeline are hidden on the canvas, though not in the document.
  const sequence = canvas.sequences.find((s) => s.id === pane!.frame?.sequence);
  const byFrame = sequence ? hiddenByFrame(canvas, sequence, pane!.frame!.frame) : new Set<Id>();

  const objectRows = (list: readonly SceneObject[], depth: number, layer: Layer, parent: Id): React.ReactNode[] => {
    const shown = [...list].reverse();
    const rows = shown.slice(0, MOST_ROWS).flatMap((o, i) => {
      const name = nameOf(o);
      const known = o.type !== "unknown";
      const row = (
        <li
          key={o.id}
          className={`object-row${selection.has(o.id) ? " on" : ""}${byFrame.has(o.id) ? " frame-hidden" : ""}${dragClass(o.id)}`}
          style={{ paddingLeft: depth * 12 }}
          {...rowDrag({ id: o.id, parent }, name, () =>
            // The list runs bottom first, so a row's place in it counts back from the end.
            edit(moveObject(dragging!.id, list.length - 1 - i)),
          )}
        >
          {o.type === "group" ? (
            <button
              type="button"
              className="icon-only ghost small disclosure"
              aria-label={open.has(o.id) ? `Collapse ${name}` : `Expand ${name}`}
              aria-expanded={open.has(o.id)}
              onClick={() => toggleOpen(o.id)}
            >
              {open.has(o.id) ? "▾" : "▸"}
            </button>
          ) : (
            <span className="disclosure" />
          )}
          <button
            type="button"
            className="row"
            aria-pressed={selection.has(o.id)}
            disabled={
              !known || depth > 1 || !o.visible || o.locked || !layer.visible || layer.locked || byFrame.has(o.id)
            }
            title={
              byFrame.has(o.id)
                ? "Another frame. The timeline hides it while this frame is shown."
                : depth > 1
                  ? "Objects inside a group are selected with their group"
                  : undefined
            }
            onClick={(e) =>
              editing.select(
                focused,
                e.shiftKey
                  ? selection.has(o.id)
                    ? pane!.selection.filter((id) => id !== o.id)
                    : [...pane!.selection, o.id]
                  : [o.id],
              )
            }
          >
            {name}
          </button>
          {known && (
            <RowToggles
              name={name}
              visible={o.visible}
              locked={o.locked}
              disabled={readOnly}
              onVisible={() =>
                edit(changeObject(o.visible ? "Hide" : "Show", o.id, (d) => void (d.visible = !d.visible)))
              }
              onLocked={() =>
                edit(changeObject(o.locked ? "Unlock" : "Lock", o.id, (d) => void (d.locked = !d.locked)))
              }
            />
          )}
        </li>
      );
      return o.type === "group" && open.has(o.id) ? [row, ...objectRows(o.children, depth + 1, layer, o.id)] : [row];
    });
    if (shown.length > MOST_ROWS)
      rows.push(
        <li key="more" className="more-rows" style={{ paddingLeft: depth * 12 + 22 }}>
          and {(shown.length - MOST_ROWS).toLocaleString()} more
        </li>,
      );
    return rows;
  };

  const layers = [...canvas.layers].reverse();
  const at = canvas.layers.findIndex((l) => l.id === active);

  return (
    <aside className="layers" aria-label="Layers">
      {heading && (
        <header>
          <h2>Layers</h2>
          <NewLayerButton project={project} editing={editing} />
        </header>
      )}
      <ul className="plain-list layer-list">
        {layers.map((layer) => (
          <li key={layer.id}>
            <div
              className={`layer-row${layer.id === active ? " on" : ""}${dragClass(layer.id)}`}
              {...rowDrag({ id: layer.id, parent: null }, layer.name, () =>
                edit(
                  moveLayer(
                    dragging!.id,
                    canvas.layers.findIndex((l) => l.id === layer.id),
                  ),
                ),
              )}
              /* Dragging a row would stop the name being selected while it is being typed. */
              draggable={!readOnly && renaming !== layer.id}
            >
              <button
                type="button"
                className="icon-only ghost small disclosure"
                aria-label={open.has(layer.id) ? `Collapse ${layer.name}` : `Expand ${layer.name}`}
                aria-expanded={open.has(layer.id)}
                onClick={() => toggleOpen(layer.id)}
              >
                {open.has(layer.id) ? "▾" : "▸"}
              </button>
              {renaming === layer.id ? (
                <input
                  type="text"
                  className="row-input"
                  aria-label="Layer name"
                  defaultValue={layer.name}
                  autoFocus
                  onFocus={(e) => e.target.select()}
                  onBlur={(e) => {
                    const name = e.target.value.trim();
                    if (name && name !== layer.name)
                      edit(changeLayer("Rename Layer", layer.id, (l) => void (l.name = name)));
                    setRenaming(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === "Escape") refocus.current = layer.id;
                    if (e.key === "Enter") e.currentTarget.blur();
                    if (e.key === "Escape") {
                      e.stopPropagation();
                      setRenaming(null);
                    }
                  }}
                />
              ) : (
                <button
                  type="button"
                  className="row"
                  aria-current={layer.id === active || undefined}
                  title="Double-click or press F2 to rename"
                  ref={(el) => {
                    if (!el || refocus.current !== layer.id) return;
                    refocus.current = null;
                    el.focus();
                  }}
                  onKeyDown={(e) => e.key === "F2" && !readOnly && setRenaming(layer.id)}
                  onClick={() => editing.setLayer(canvas.id, layer.id)}
                  onDoubleClick={() => !readOnly && setRenaming(layer.id)}
                >
                  {layer.name}
                </button>
              )}
              <RowToggles
                name={layer.name}
                visible={layer.visible}
                locked={layer.locked}
                disabled={readOnly}
                onVisible={() =>
                  edit(
                    changeLayer(
                      layer.visible ? "Hide Layer" : "Show Layer",
                      layer.id,
                      (l) => void (l.visible = !l.visible),
                    ),
                  )
                }
                onLocked={() =>
                  edit(
                    changeLayer(
                      layer.locked ? "Unlock Layer" : "Lock Layer",
                      layer.id,
                      (l) => void (l.locked = !l.locked),
                    ),
                  )
                }
              />
            </div>
            {open.has(layer.id) && (
              <ul className="plain-list">
                {layer.objects.length ? (
                  objectRows(layer.objects, 1, layer, layer.id)
                ) : (
                  <li className="more-rows">Empty</li>
                )}
              </ul>
            )}
          </li>
        ))}
      </ul>
      <AppearanceFields project={project} canvas={canvas} selection={pane!.selection} layerId={active} />
      <footer className="layer-actions">
        <button
          type="button"
          className="icon-only ghost"
          aria-label="Move Layer Up"
          title="Move Layer Up"
          disabled={readOnly || at < 0 || at === canvas.layers.length - 1}
          onClick={() => edit(moveLayer(active!, at + 1))}
        >
          <ArrowUpIcon />
        </button>
        <button
          type="button"
          className="icon-only ghost"
          aria-label="Move Layer Down"
          title="Move Layer Down"
          disabled={readOnly || at <= 0}
          onClick={() => edit(moveLayer(active!, at - 1))}
        >
          <ArrowDownIcon />
        </button>
        <button
          type="button"
          className="icon-only ghost danger-hover"
          aria-label="Delete Layer"
          title="Delete Layer"
          disabled={readOnly || at < 0 || canvas.layers.length === 1}
          onClick={() => edit(deleteLayer(active!))}
        >
          <TrashIcon />
        </button>
      </footer>
    </aside>
  );
}
