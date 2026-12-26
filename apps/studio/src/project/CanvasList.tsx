import { Menu, MoreIcon, PlusIcon, Popover } from "@kinda-sketchy/ui";
import { useCallback, useState } from "react";
import { isEnabled, type Commands } from "../commands/commands";
import type { OpenProject, Workspace } from "./workspace";

interface Props {
  project: OpenProject;
  commands: Commands;
  workspace: Workspace;
  /** Draws the panel's own title and add button. A dock draws its own, so it passes false. */
  heading?: boolean;
}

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
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setAnchor(null), []);
  const item = (id: string, label: string, danger = false) => ({
    label,
    danger,
    disabled: !isEnabled(commands.get(id)),
    onSelect: () => commands.run(id),
  });

  return (
    <nav className="sidebar" aria-label="Canvases">
      {heading && (
        <header>
          <h2>Canvases</h2>
          <NewCanvasButton project={project} commands={commands} />
        </header>
      )}
      <ul className="plain-list">
        {project.state.project.canvases.map(({ id, name }) => {
          const chosen = id === project.canvas;
          return (
            <li key={id} className="canvas-row">
              <button
                className={`row${chosen ? " on" : ""}`}
                aria-current={chosen || undefined}
                onClick={() => workspace.selectCanvas(id)}
                onDoubleClick={() => commands.run("canvas.rename")}
              >
                {name}
              </button>
              {project.readOnly === null && (
                <button
                  className="icon-only ghost"
                  aria-label={`Options for ${name}`}
                  title="Options"
                  aria-haspopup="menu"
                  onClick={(e) => {
                    workspace.selectCanvas(id);
                    setAnchor(anchor ? null : e.currentTarget);
                  }}
                >
                  <MoreIcon />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {anchor && (
        <Popover anchor={anchor} onClose={close}>
          <Menu
            onClose={close}
            entries={[
              item("canvas.rename", "Rename"),
              item("canvas.up", "Move Up"),
              item("canvas.down", "Move Down"),
              "separator",
              item("canvas.delete", "Delete", true),
            ]}
          />
        </Popover>
      )}
    </nav>
  );
}
