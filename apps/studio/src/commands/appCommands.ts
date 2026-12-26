import type { Appearance, AppearanceSetting } from "@kinda-sketchy/ui";
import type { UpdateChecks } from "../updates/updates";
import type { DialogId } from "../view";
import type { Command } from "./commands";

const APPEARANCE_TITLES: Record<Appearance, string> = { system: "Match System", light: "Light", dark: "Dark" };

export interface AppActions {
  appearance: AppearanceSetting;
  openDialog: (id: DialogId) => void;
  quit: () => void;
  updates: UpdateChecks;
}

export const appCommands = ({ appearance, openDialog, quit, updates }: AppActions): Command[] => [
  ...(Object.keys(APPEARANCE_TITLES) as Appearance[]).map((value) => ({
    id: `appearance.${value}`,
    title: APPEARANCE_TITLES[value],
    group: "Appearance",
    isChecked: () => appearance.get() === value,
    run: () => appearance.set(value),
  })),
  {
    id: "app.check-updates",
    title: "Check for Updates…",
    // Greyed out in a browser, and in a build made with no update key, which cannot update itself.
    isEnabled: () => updates.store.getState().supported,
    run: () => void updates.check(true),
  },
  {
    id: "app.automatic-updates",
    title: "Check for Updates Automatically",
    isEnabled: () => updates.store.getState().supported,
    isChecked: () => updates.store.getState().automatic,
    run: () => updates.setAutomatic(!updates.store.getState().automatic),
  },
  { id: "app.quit", title: "Quit Kinda Sketchy", shortcut: "Mod+Q", run: quit },
  { id: "help.open", title: "Kinda Sketchy Help", shortcut: "F1", run: () => openDialog("help") },
  { id: "help.shortcuts", title: "Keyboard Shortcuts", run: () => openDialog("shortcuts") },
  { id: "help.commands", title: "Find a Command", shortcut: "Mod+/", run: () => openDialog("commands") },
  { id: "help.acknowledgements", title: "Acknowledgements", run: () => openDialog("acknowledgements") },
];
