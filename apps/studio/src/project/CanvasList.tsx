// The canvases of the open project, under the groups they are in. Groups are made, renamed and emptied from here:
// a canvas is dragged between them, or moved with its own menu.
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
import { Menu, MoreIcon, PlusIcon, Popover, type MenuEntry } from "@kinda-sketchy/ui";
import { useCallback, useState } from "react";
import { isEnabled, type Commands } from "../commands/commands";
import { NameDialog } from "./NameDialog";
import type { OpenProject, Workspace } from "./workspace";

interface Props {
  project: OpenProject;
  commands: Commands;
  workspace: Workspace;
  /** Draws the panel's own title and add button. A dock draws its own, so it passes false. */
  heading?: boolean;
}

/** Which menu is open: a canvas's, or a group's. */
type OpenMenu = { at: HTMLElement; canvas: Id } | { at: HTMLElement; group: Id };
/** The name dialog in use: a new group for a canvas, or a group being renamed. */
type Naming = { canvas: Id } | { group: CanvasGroup };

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

export function CanvasList({ project, commands, workspace, heading = true }: Props) {
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [naming, setNaming] = useState<Naming | null>(null);
  const [dragging, setDragging] = useState<Id | null>(null);
  /** The row or group header a dragged canvas is over. A group header is "group:" and its ID, or "group:" alone. */
  const [over, setOver] = useState<string | null>(null);
  const close = useCallback(() => setMenu(null), []);
  const { groups, canvases } = project.state.project;
  const readOnly = project.readOnly !== null;
  const edit = (e: Parameters<typeof project.doc.editProject>[0]) => !readOnly && project.doc.editProject(e);
  const item = (id: string, label: string, danger = false) => ({
    label,
    danger,
    disabled: !isEnabled(commands.get(id)),
    onSelect: () => commands.run(id),
  });

  /** A canvas naming a group that is gone is shown with the ungrouped ones, so nothing can go missing. */
  const known = (group: Id | undefined) => group !== undefined && groups.some((g) => g.id === group);
  const sections: { group: CanvasGroup | null; rows: readonly CanvasEntry[] }[] = [
    { group: null, rows: canvases.filter((c) => !known(c.group)) },
    ...groups.map((group) => ({ group, rows: canvases.filter((c) => c.group === group.id) })),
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
    { label: "New Group…", disabled: readOnly, onSelect: () => setNaming({ canvas: canvas.id }) },
  ];

  const groupMenu = (group: CanvasGroup): MenuEntry[] => {
    const at = groups.indexOf(group);
    return [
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
        {...dropTarget(id, () => dropOn(id, group))}
      >
        <button
          className={`row${chosen ? " on" : ""}`}
          aria-current={chosen || undefined}
          onClick={() => workspace.selectCanvas(id)}
          onDoubleClick={() => commands.run("canvas.rename")}
        >
          {name}
        </button>
        {!readOnly && (
          <button
            className="icon-only ghost"
            aria-label={`Options for ${name}`}
            title="Options"
            aria-haspopup="menu"
            onClick={(e) => {
              workspace.selectCanvas(id);
              setMenu(menu ? null : { at: e.currentTarget, canvas: id });
            }}
          >
            <MoreIcon />
          </button>
        )}
      </li>
    );
  };

  const open = menu && ("canvas" in menu ? canvases.find((c) => c.id === menu.canvas) : null);

  return (
    <nav className="sidebar" aria-label="Canvases">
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
          return (
            <li key={group.id} className="canvas-group">
              <div
                className={`canvas-group-header${over === key ? " drop-over" : ""}`}
                {...dropTarget(key, () => dropOn(null, group.id))}
              >
                <span className="canvas-group-name" title={group.name}>
                  {group.name}
                </span>
                <span className="canvas-group-count">{rows.length}</span>
                {!readOnly && (
                  <button
                    className="icon-only ghost"
                    aria-label={`Options for the group ${group.name}`}
                    title="Options"
                    aria-haspopup="menu"
                    onClick={(e) => setMenu(menu ? null : { at: e.currentTarget, group: group.id })}
                  >
                    <MoreIcon />
                  </button>
                )}
              </div>
              {rows.length === 0 ? (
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
      {menu && (
        <Popover anchor={menu.at} onClose={close}>
          <Menu
            onClose={close}
            entries={
              "group" in menu
                ? groupMenu(groups.find((g) => g.id === menu.group)!)
                : [
                    item("canvas.rename", "Rename"),
                    item("canvas.up", "Move Up"),
                    item("canvas.down", "Move Down"),
                    ...(open ? groupEntries(open) : []),
                    "separator",
                    item("canvas.delete", "Delete", true),
                  ]
            }
          />
        </Popover>
      )}
      {naming &&
        ("group" in naming ? (
          <NameDialog
            title="Rename Group"
            name={naming.group.name}
            onSave={(n) => edit(renameGroup(naming.group.id, n))}
            onClose={() => setNaming(null)}
          />
        ) : (
          <NameDialog
            title="New Group"
            action="Create"
            name={`Group ${groups.length + 1}`}
            onSave={(n) => {
              const group = { id: newId(), name: n };
              // One step, so undo takes back the group and the canvas moving into it together.
              edit({
                label: "Add Group",
                change: (p) => {
                  addGroup(group).change(p);
                  setCanvasGroup(naming.canvas, group.id).change(p);
                },
              });
            }}
            onClose={() => setNaming(null)}
          />
        ))}
    </nav>
  );
}
