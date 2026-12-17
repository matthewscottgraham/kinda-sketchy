import type { Appearance, AppearanceSetting } from "@kinda-sketchy/ui";
import type { DialogId } from "../view";
import type { Command } from "./commands";

const APPEARANCE_TITLES: Record<Appearance, string> = { system: "Match System", light: "Light", dark: "Dark" };

export interface AppActions {
  appearance: AppearanceSetting;
  openDialog: (id: DialogId) => void;
}

export const appCommands = ({ appearance, openDialog }: AppActions): Command[] => [
  ...(Object.keys(APPEARANCE_TITLES) as Appearance[]).map((value) => ({
    id: `appearance.${value}`,
    title: APPEARANCE_TITLES[value],
    group: "Appearance",
    isChecked: () => appearance.get() === value,
    run: () => appearance.set(value),
  })),
  { id: "help.commands", title: "Commands and Shortcuts", shortcut: "Mod+/", run: () => openDialog("commands") },
  { id: "help.acknowledgements", title: "Acknowledgements", run: () => openDialog("acknowledgements") },
];
