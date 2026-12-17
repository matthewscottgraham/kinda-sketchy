// Makes the system menu bar from menus.ts.
import { CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu } from "@tauri-apps/api/menu";
import type { Commands } from "../commands/commands";
import type { MenuEntry, MenuGroup } from "../commands/menus";
import { accelerator } from "../commands/shortcuts";
import { IS_MAC } from "./platform";

/** Puts up the menu bar. Returns a function that brings its ticks up to date. */
export async function installNativeMenu(groups: MenuGroup[], commands: Commands): Promise<() => Promise<void>> {
  const ticks: (() => Promise<void>)[] = [];

  const item = async (entry: MenuEntry) => {
    if (entry === "separator") return PredefinedMenuItem.new({ item: "Separator" });
    if ("submenu" in entry) return group(entry.submenu);
    if ("system" in entry)
      return PredefinedMenuItem.new({ item: entry.system === "About" ? { About: null } : entry.system });
    const { id, title, shortcut, isEnabled, isChecked } = commands.get(entry.command);
    const options = {
      id,
      text: title,
      enabled: isEnabled?.() ?? true,
      accelerator: shortcut && accelerator(shortcut),
      action: () => commands.run(id),
    };
    if (!isChecked) return MenuItem.new(options);
    const check = await CheckMenuItem.new({ ...options, checked: isChecked() });
    ticks.push(() => check.setChecked(isChecked()));
    return check;
  };
  const group = async ({ title, entries }: MenuGroup): Promise<Submenu> =>
    Submenu.new({ text: title, items: await Promise.all(entries.map(item)) });

  const submenus = await Promise.all(groups.map(group));
  const menu = await Menu.new({ items: submenus });
  await menu.setAsAppMenu();
  if (IS_MAC) {
    await submenus[groups.findIndex((g) => g.role === "window")]?.setAsWindowsMenuForNSApp();
    await submenus[groups.findIndex((g) => g.role === "help")]?.setAsHelpMenuForNSApp();
  }
  return async () => void (await Promise.all(ticks.map((update) => update())));
}
