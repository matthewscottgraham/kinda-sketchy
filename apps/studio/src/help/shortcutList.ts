// Every shortcut, grouped as the menus are. Made from the commands, so it cannot fall behind them.
import type { Command, Commands } from "../commands/commands";
import { MENUS, menuCommands } from "../commands/menus";
import { shortcutLabel } from "../commands/shortcuts";

export interface ShortcutRow {
  what: string;
  keys: string;
}
export interface ShortcutSection {
  title: string;
  rows: ShortcutRow[];
}

const HELD: Record<string, { mac: string; other: string }> = {
  mod: { mac: "Command", other: "Ctrl" },
  alt: { mac: "Option", other: "Alt" },
  shift: { mac: "Shift", other: "Shift" },
  escape: { mac: "Escape", other: "Escape" },
};

export function heldKey(key: string, mac: boolean): string {
  const name = HELD[key];
  if (!name) throw new Error(`No key called ${key}`);
  return mac ? name.mac : name.other;
}

/** Keys held while using the pointer, which are not commands. */
const pointer = (mac: boolean): ShortcutRow[] => {
  const [mod, alt] = [heldKey("mod", mac), heldKey("alt", mac)];
  return [
    { what: "Move the view with any tool", keys: "Hold Space and drag" },
    { what: "Zoom at the pointer", keys: `${mod} and scroll` },
    { what: "Add to the selection, or take away from it", keys: "Shift and click" },
    { what: "Move a copy", keys: `${alt} and drag` },
    { what: "Keep proportions, a direction or a step of angle", keys: "Shift and drag" },
    { what: "Draw a shape, or resize, from the middle", keys: `${alt} and drag` },
    { what: "Stop snapping for a moment", keys: `Hold ${mod} and drag` },
    { what: "Pick up a colour with the brush or fill tool", keys: `${alt} and click` },
    { what: "Pick a colour for outlines", keys: "Shift and click with the eyedropper" },
    { what: "Rename or change the item with the focus", keys: "F2" },
  ];
};

/** Commands the system runs itself. They work the same way in every app. */
const system = (mac: boolean): ShortcutRow[] =>
  [
    ["Cut", "Mod+X"],
    ["Copy", "Mod+C"],
    ["Paste", "Mod+V"],
  ].map(([what, keys]) => ({ what: what!, keys: shortcutLabel(keys!, mac) }));

export function shortcutSections(commands: Commands, mac: boolean): ShortcutSection[] {
  const row = (c: Command): ShortcutRow => ({ what: c.title.replace("…", ""), keys: shortcutLabel(c.shortcut!, mac) });
  const listed = new Set(menuCommands(MENUS));
  const menus = MENUS.map((g) => ({
    title: g.title,
    rows: [
      ...menuCommands([g])
        .map((id) => commands.get(id))
        .filter((c) => c.shortcut)
        .map(row),
      ...(g.title === "Edit" ? system(mac) : []),
    ],
  }));
  const rest = commands.all.filter((c) => c.shortcut && !listed.has(c.id)).map(row);
  return [
    ...menus,
    { title: "Moving the selection", rows: rest },
    { title: "With the pointer", rows: pointer(mac) },
  ].filter((s) => s.rows.length);
}
