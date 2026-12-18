import type { Commands } from "../commands/commands";
import { hasModifier, matches } from "../commands/shortcuts";
import { IS_MAC } from "./platform";
import { isTyping } from "./textEditing";

const pressable = () => {
  const el = document.activeElement;
  return el instanceof HTMLButtonElement || el instanceof HTMLInputElement || el instanceof HTMLAnchorElement;
};

/** Runs commands from the keyboard. `handledBySystem` names those the menu bar already answers, so none run twice. */
export function installShortcuts(commands: Commands, handledBySystem: (id: string) => boolean) {
  window.addEventListener("keydown", (e) => {
    if (e.defaultPrevented) return;
    const command = commands.all.find((c) => c.shortcut && matches(e, c.shortcut, IS_MAC));
    if (!command || handledBySystem(command.id) || (e.repeat && !command.repeats)) return;
    // Letters, Backspace and Escape belong to a text field while typing in one.
    if (!hasModifier(command.shortcut!) && isTyping()) return;
    // Enter and Space press the focused button or switch, as they always do.
    if (/^(enter| )$/i.test(command.shortcut!) && pressable()) return;
    e.preventDefault();
    commands.run(command.id);
  });
}
