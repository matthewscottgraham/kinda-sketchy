// The plus in a panel's header that makes a new one of whatever the panel lists. It runs a command and
// follows it, so it greys out exactly when that command's menu item does.
import { PlusIcon } from "@kinda-sketchy/ui";
import { useStore } from "zustand";
import type { Commands } from "../commands/commands";
import type { Editing } from "./editing";

interface Props {
  command: string;
  commands: Commands;
  /** Reading what the user is doing keeps the button in step with a command that follows the selection. */
  editing: Editing;
  /** Shown on hover and read out. The command's own title, unless it needs a shorter one here. */
  label?: string;
}

export function PanelAddButton({ command, commands, editing, label }: Props) {
  useStore(editing.store);
  const found = commands.get(command);
  const title = label ?? found.title;
  return (
    <button
      type="button"
      className="icon-only ghost"
      aria-label={title}
      title={title}
      disabled={found.isEnabled?.() === false}
      onClick={() => commands.run(command)}
    >
      <PlusIcon />
    </button>
  );
}
