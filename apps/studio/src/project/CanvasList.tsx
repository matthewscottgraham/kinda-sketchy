import { Menu, MoreIcon, PlusIcon, Popover } from "@kinda-sketchy/ui";
import { useCallback, useState } from "react";
import { isEnabled, type Commands } from "../commands/commands";
import type { OpenProject, Workspace } from "./workspace";

interface Props {
  project: OpenProject;
  commands: Commands;
  workspace: Workspace;
}

export function CanvasList({ project, commands, workspace }: Props) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setAnchor(null), []);
  const item = (id: string, label: string, danger = false) => ({
    label,
    danger,
    disabled: !isEnabled(commands.get(id)),
    onSelect: () => commands.run(id),
  });

  return (
    <nav className="sidebar" aria-labelledby="canvases">
      <header>
        <h2 id="canvases">Canvases</h2>
        <button
          className="icon-only ghost"
          aria-label="New Canvas"
          title="New Canvas"
          disabled={project.readOnly !== null}
          onClick={() => commands.run("canvas.new")}
        >
          <PlusIcon />
        </button>
      </header>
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
