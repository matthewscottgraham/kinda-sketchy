// The canvases of the open project, under the groups they are in. Groups are made, renamed and emptied from here:
// a canvas is dragged between them, or moved with its own menu. Every menu here opens on a right-click.
import {
  addGroup,
  deleteGroup,
  moveGroup,
  newId,
  placeCanvas,
  renameGroup,
  setCanvasGroup,
  type CanvasEntry,
  type CanvasGroup,
  type Id,
} from "@kinda-sketchy/document";
import { Menu, PlusIcon, Popover, type MenuEntry } from "@kinda-sketchy/ui";
import { useCallback, useRef, useState } from "react";
import type { Editing } from "../canvas/editing";
import { isEnabled, type Commands } from "../commands/commands";
import { CreateCanvasDialog } from "./CreateCanvasDialog";
import { NameDialog } from "./NameDialog";
import type { OpenProject, Workspace } from "./workspace";

interface Props {
  project: OpenProject;
  commands: Commands;
  workspace: Workspace;
  editing: Editing;
  /** Draws the panel's own title and add button. A dock draws its own, so it passes false. */
  heading?: boolean;
  /** Called after a canvas is opened, so the card the list sits in can close behind it. */
  onOpen?: () => void;
}

/** What a menu is about: a canvas, a group, or the panel itself. It opens where the press landed. */
type Subject = { canvas: Id } | { group: Id } | "panel";
type OpenMenu = { anchor: HTMLElement; at: { x: number; y: number }; subject: Subject };
/** A group being named: an existing one renamed, or an empty new one. */
type Naming = { group: CanvasGroup } | "new";

/** Makes a canvas. Shown in the panel's header. */
export function NewCanvasButton({ project, commands }: { project: OpenProject; commands: Commands }) {
  return (
    <button
      className="icon-only ghost"
      aria-label="New Canvas"
      title="New Canvas"
      disabled={project.readOnly !== null}
      onClick={() => commands.run("canvas.new")}
    >
      <PlusIcon />
    </button>
  );
}

export function CanvasList({ project, commands, workspace, editing, heading = true, onOpen }: Props) {
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [naming, setNaming] = useState<Naming | null>(null);
  /** The group a new canvas is being made in, from that group's own menu. */
  const [adding, setAdding] = useState<Id | null>(null);
  const [dragging, setDragging] = useState<Id | null>(null);
  /** The row or group header a dragged canvas is over. A group header is "group:" and its ID, or "group:" alone. */
  const [over, setOver] = useState<string | null>(null);
  const panel = useRef<HTMLElement>(null);
  const close = useCallback(() => setMenu(null), []);
  const { groups, canvases } = project.state.project;
  const readOnly = project.readOnly !== null;
  /** A folded group shows its heading and its count, and keeps its canvases out of the way. */
  const isFolded = (group: Id) => project.folded.includes(group);
  const fold = (group: Id, folded: boolean) => workspace.foldGroup(group, folded);
  const edit = (e: Parameters<typeof project.doc.editProject>[0]) => !readOnly && project.doc.editProject(e);
  const item = (id: string, label: string, danger = false) => ({
    label,
    danger,
    disabled: !isEnabled(commands.get(id)),
    onSelect: () => commands.run(id),
  });

  /** Opens a menu where the press landed, and leaves the presses further out alone. */
  const openMenu = (subject: Subject, before?: () => void) => (e: React.MouseEvent) => {
    // The web view's own menu is refused everywhere (shell/webViewMenu.ts). These take its place.
    e.preventDefault();
    e.stopPropagation();
    if (readOnly) return;
    before?.();
    setMenu({ anchor: panel.current!, at: { x: e.clientX, y: e.clientY }, subject });
  };

  /** A canvas naming a group that is gone is shown with the ungrouped ones, so nothing can go missing. */
  const known = (group: Id | undefined) => group !== undefined && groups.some((g) => g.id === group);
  const inGroup = (group: Id) => canvases.filter((c) => c.group === group);
  const sections: { group: CanvasGroup | null; rows: readonly CanvasEntry[] }[] = [
    { group: null, rows: canvases.filter((c) => !known(c.group)) },
    ...groups.map((group) => ({ group, rows: inGroup(group.id) })),
  ];

  /** Dropping on a row puts the dragged canvas in its place, in that row's group. */
  const dropOn = (before: Id | null, group: Id | undefined) => {
    if (dragging && dragging !== before) edit(placeCanvas(dragging, before, group));
    setDragging(null);
    setOver(null);
  };
  const dropTarget = (key: string, onDrop: () => void) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!dragging || dragging === key) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (over !== key) setOver(key);
    },
    onDragLeave: () => void (over === key && setOver(null)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      onDrop();
    },
  });

  const groupEntries = (canvas: CanvasEntry): MenuEntry[] => [
    { heading: "Move to" },
    ...groups.map((g) => ({
      label: g.name,
      checked: canvas.group === g.id,
      disabled: readOnly,
      onSelect: () => edit(setCanvasGroup(canvas.id, g.id)),
    })),
    {
      label: "No Group",
      checked: !known(canvas.group),
      disabled: readOnly,
      onSelect: () => edit(setCanvasGroup(canvas.id, undefined)),
    },
    item("canvas.new-group", "New Group…"),
  ];

  const groupMenu = (group: CanvasGroup): MenuEntry[] => {
    const at = groups.indexOf(group);
    return [
      { label: "New Canvas", disabled: readOnly, onSelect: () => setAdding(group.id) },
      {
        label: isFolded(group.id) ? "Expand" : "Collapse",
        disabled: inGroup(group.id).length === 0,
        onSelect: () => fold(group.id, !isFolded(group.id)),
      },
      { label: "Rename", disabled: readOnly, onSelect: () => setNaming({ group }) },
      { label: "Move Up", disabled: readOnly || at === 0, onSelect: () => edit(moveGroup(group.id, at - 1)) },
      {
        label: "Move Down",
        disabled: readOnly || at === groups.length - 1,
        onSelect: () => edit(moveGroup(group.id, at + 1)),
      },
      "separator",
      { label: "Delete Group", danger: true, disabled: readOnly, onSelect: () => edit(deleteGroup(group.id)) },
    ];
  };

  const canvasMenu = (canvas: CanvasEntry): MenuEntry[] => [
    item("canvas.rename", "Rename"),
    item("canvas.up", "Move Up"),
    item("canvas.down", "Move Down"),
    ...groupEntries(canvas),
    "separator",
    item("canvas.delete", "Delete", true),
  ];

  /** The menu of the panel's own empty space, which is about neither a canvas nor a group. The group it makes is
   * empty, rather than taking the open canvas in as the menu bar's New Group does. */
  const panelMenu = (): MenuEntry[] => [
    item("canvas.new", "New Canvas"),
    { label: "New Group…", disabled: readOnly, onSelect: () => setNaming("new") },
  ];

  const row = (entry: CanvasEntry, group: Id | undefined) => {
    const { id, name } = entry;
    const chosen = id === project.canvas;
    return (
      <li
        key={id}
        className={`canvas-row${dragging === id ? " dragging" : ""}${over === id ? " drop-over" : ""}`}
        draggable={!readOnly}
        aria-grabbed={dragging === id || undefined}
        onDragStart={(e) => {
          setDragging(id);
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", name);
        }}
        onDragEnd={() => {
          setDragging(null);
          setOver(null);
        }}
        // A right-click is about the canvas it landed on, so it is picked first, as a left-click would.
        onContextMenu={openMenu({ canvas: id }, () => workspace.selectCanvas(id))}
        {...dropTarget(id, () => dropOn(id, group))}
      >
        <button
          className={`row${chosen ? " on" : ""}`}
          aria-current={chosen || undefined}
          onClick={() => {
            workspace.selectCanvas(id);
            onOpen?.();
          }}
          onDoubleClick={() => commands.run("canvas.rename")}
        >
          {name}
        </button>
      </li>
    );
  };

  const subject = menu?.subject;
  const open =
    subject && subject !== "panel" && "canvas" in subject ? canvases.find((c) => c.id === subject.canvas) : null;

  return (
    <nav ref={panel} className="sidebar" aria-label="Canvases" onContextMenu={openMenu("panel")}>
      {heading && (
        <header>
          <h2>Canvases</h2>
          <NewCanvasButton project={project} commands={commands} />
        </header>
      )}
      <ul className="plain-list">
        {sections.map(({ group, rows }) => {
          if (!group) return rows.map((entry) => row(entry, undefined));
          const key = `group:${group.id}`;
          const shown = !isFolded(group.id);
          return (
            <li key={group.id} className="canvas-group" onContextMenu={openMenu({ group: group.id })}>
              <div
                className={`canvas-group-header${over === key ? " drop-over" : ""}`}
                // A canvas dropped on a folded group opens it, so the canvas is not put somewhere out of sight.
                {...dropTarget(key, () => (fold(group.id, false), dropOn(null, group.id)))}
              >
                <button
                  type="button"
                  className="canvas-group-name"
                  title={group.name}
                  aria-expanded={shown}
                  disabled={rows.length === 0}
                  onClick={() => fold(group.id, shown)}
                >
                  <span className="disclosure" aria-hidden="true">
                    {shown ? "\u25be" : "\u25b8"}
                  </span>
                  <span className="canvas-group-label">{group.name}</span>
                </button>
                <span className="canvas-group-count">{rows.length}</span>
              </div>
              {!shown ? null : rows.length === 0 ? (
                <p className="hint canvas-group-empty">Drag a canvas here.</p>
              ) : (
                <ul className="plain-list" aria-label={group.name}>
                  {rows.map((entry) => row(entry, group.id))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {/* Dropping below the last row takes a canvas out of every group, which is the only way back out by dragging. */}
      {groups.length > 0 && dragging && (
        <div
          className={`canvas-drop-out${over === "group:" ? " drop-over" : ""}`}
          {...dropTarget("group:", () => dropOn(null, undefined))}
        >
          No group
        </div>
      )}
      {menu && subject && (
        <Popover anchor={menu.anchor} at={menu.at} onClose={close}>
          <Menu
            onClose={close}
            entries={
              subject === "panel"
                ? panelMenu()
                : "group" in subject
                  ? groupMenu(groups.find((g) => g.id === subject.group)!)
                  : open
                    ? canvasMenu(open)
                    : []
            }
          />
        </Popover>
      )}
      {adding !== null && (
        <CreateCanvasDialog
          project={project}
          workspace={workspace}
          editing={editing}
          group={adding}
          onClose={() => setAdding(null)}
        />
      )}
      {naming === "new" ? (
        <NameDialog
          title="New Group"
          action="Create"
          name={`Group ${groups.length + 1}`}
          onSave={(n) => edit(addGroup({ id: newId(), name: n }))}
          onClose={() => setNaming(null)}
        />
      ) : (
        naming && (
          <NameDialog
            title="Rename Group"
            name={naming.group.name}
            onSave={(n) => edit(renameGroup(naming.group.id, n))}
            onClose={() => setNaming(null)}
          />
        )
      )}
    </nav>
  );
}
