// The tools, as a vertical strip down the side of the canvas area. What each tool is set to is in the
// Tool options panel.
import type { ReactNode, KeyboardEvent } from "react";
import {
  BrushIcon,
  EllipseIcon,
  EraserIcon,
  EyedropperIcon,
  FillIcon,
  GradientIcon,
  OpacityIcon,
  WidthIcon,
  LassoIcon,
  LineIcon,
  NudgeIcon,
  PointIcon,
  PolygonIcon,
  RectangleIcon,
  RegionIcon,
  SelectIcon,
  TextIcon,
} from "@kinda-sketchy/ui";
import { useStore } from "zustand";
import { TOOL_GROUPS } from "../commands/canvasCommands";
import { fullTitle, type Commands } from "../commands/commands";
import { shortcutLabel } from "../commands/shortcuts";
import { IS_MAC } from "../shell/platform";
import type { Editing } from "./editing";

const ICONS: Record<string, ReactNode> = {
  select: <SelectIcon />,
  point: <PointIcon />,
  lasso: <LassoIcon />,
  brush: <BrushIcon />,
  eraser: <EraserIcon />,
  width: <WidthIcon />,
  opacity: <OpacityIcon />,
  nudge: <NudgeIcon />,
  eyedropper: <EyedropperIcon />,
  gradient: <GradientIcon />,
  fill: <FillIcon />,
  region: <RegionIcon />,
  rect: <RectangleIcon />,
  ellipse: <EllipseIcon />,
  polygon: <PolygonIcon />,
  line: <LineIcon />,
  text: <TextIcon />,
};

/** Arrow keys move between the tools, so Tab passes them in one step. Both axes, as the strip may be turned. */
function moveFocus(e: KeyboardEvent<HTMLDivElement>) {
  const buttons = [...e.currentTarget.querySelectorAll("button")];
  const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
  const to = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: -1 }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  buttons.at(to % buttons.length)?.focus();
}

export function ToolPalette({ editing, commands }: { editing: Editing; commands: Commands }) {
  const tool = useStore(editing.store, (s) => s.tool);

  return (
    <div className="tool-palette" role="toolbar" aria-label="Tools" aria-orientation="vertical" onKeyDown={moveFocus}>
      {TOOL_GROUPS.map((group, g) => (
        <div key={g} className="tool-group">
          {group.map(({ id, shortcut }) => {
            const command = commands.get(`tool.${id}`);
            return (
              <button
                key={id}
                type="button"
                className={`icon-only${tool === id ? " on" : ""}`}
                aria-pressed={tool === id}
                tabIndex={tool === id ? 0 : -1}
                aria-label={fullTitle(command)}
                title={`${command.title} (${shortcutLabel(shortcut, IS_MAC)})`}
                onClick={() => commands.run(`tool.${id}`)}
              >
                {ICONS[id]}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
