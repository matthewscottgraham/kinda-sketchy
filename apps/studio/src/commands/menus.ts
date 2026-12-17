// What is in the menus. The native menu bar and the in-app menu are both made from this.

/** Items the system provides and runs itself. */
export type SystemItem =
  "About" | "Hide" | "HideOthers" | "Quit" | "Cut" | "Copy" | "Paste" | "SelectAll" | "Minimize" | "Fullscreen";

export type MenuEntry = { command: string } | { system: SystemItem } | { submenu: MenuGroup } | "separator";

export interface MenuGroup {
  title: string;
  entries: MenuEntry[];
  /** The group macOS shows under the app's name. Elsewhere it is an ordinary menu. */
  role?: "app" | "window" | "help";
}

const appearance: MenuGroup = {
  title: "Appearance",
  entries: ["system", "light", "dark"].map((v) => ({ command: `appearance.${v}` })),
};

export const MENUS: MenuGroup[] = [
  {
    title: "Kinda Sketchy",
    role: "app",
    entries: [
      { system: "About" },
      { command: "help.acknowledgements" },
      "separator",
      { submenu: appearance },
      "separator",
      { system: "Hide" },
      { system: "HideOthers" },
      "separator",
      { system: "Quit" },
    ],
  },
  { title: "Edit", entries: [{ system: "Cut" }, { system: "Copy" }, { system: "Paste" }, { system: "SelectAll" }] },
  { title: "Window", role: "window", entries: [{ system: "Minimize" }, { system: "Fullscreen" }] },
  { title: "Help", role: "help", entries: [{ command: "help.commands" }] },
];

/** Every command in a menu, at any depth. */
export const menuCommands = (groups: MenuGroup[]): string[] =>
  groups.flatMap((g) =>
    g.entries.flatMap((e) =>
      e === "separator" ? [] : "command" in e ? [e.command] : "submenu" in e ? menuCommands([e.submenu]) : [],
    ),
  );
