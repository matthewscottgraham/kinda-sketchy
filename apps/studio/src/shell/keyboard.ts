import type { Commands } from "../commands/commands";
import { matches } from "../commands/shortcuts";
import { IS_MAC } from "./platform";

/** Runs commands from the keyboard. `handledBySystem` names those the menu bar already answers, so none run twice. */
export function installShortcuts(commands: Commands, handledBySystem: (id: string) => boolean) {
  window.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.repeat) return;
    const command = commands.all.find((c) => c.shortcut && matches(e, c.shortcut, IS_MAC));
    if (!command || handledBySystem(command.id)) return;
    e.preventDefault();
    commands.run(command.id);
  });
}
