// What a right-click on the canvas offers: the commands for what was pressed, from the same list as the menus.
import type { MenuEntry } from "@kinda-sketchy/ui";
import { isEnabled, labelOf, type Commands } from "../commands/commands";
import { shortcutLabel } from "../commands/shortcuts";
import { IS_MAC } from "../shell/platform";

/** With artwork selected, what can be done to it. */
const SELECTED: readonly string[] = [
  "edit.duplicate",
  "edit.delete",
  "separator",
  "object.group",
  "object.ungroup",
  "separator",
  "object.forward",
  "object.backward",
  "object.front",
  "object.back",
  "separator",
  "region.from-selection",
  "separator",
  "edit.select-all",
  "edit.deselect",
];

/** With nothing selected, what can be done to the canvas itself. */
const EMPTY: readonly string[] = [
  "edit.undo",
  "edit.redo",
  "separator",
  "edit.select-all",
  "separator",
  "view.fit-canvas",
  "view.actual-size",
  "separator",
  "canvas.settings",
];

/** The entries for one canvas menu. Disabled commands are still shown, so the menu keeps the same shape. */
export const canvasMenu = (commands: Commands, selected: boolean): MenuEntry[] =>
  (selected ? SELECTED : EMPTY).map((id) => {
    if (id === "separator") return "separator";
    const command = commands.get(id);
    return {
      label: labelOf(command),
      onSelect: () => commands.run(id),
      disabled: !isEnabled(command),
      shortcut: command.shortcut && shortcutLabel(command.shortcut, IS_MAC),
    };
  });
