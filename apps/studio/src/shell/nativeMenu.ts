// Makes the system menu bar from menus.ts.
import { CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu } from "@tauri-apps/api/menu";
import { isEnabled, labelOf, type Commands } from "../commands/commands";
import type { MenuEntry, MenuGroup } from "../commands/menus";
import { accelerator, hasModifier } from "../commands/shortcuts";
import { IS_MAC } from "./platform";

/** Puts up the menu bar. Returns a function that brings its titles and ticks up to date. */
export async function installNativeMenu(groups: MenuGroup[], commands: Commands): Promise<() => Promise<void>> {
  const updates: (() => Promise<void>[])[] = [];
  /** Passes a value on only when it has changed, as every message to the system menu costs a little. */
  const onChange = <T>(read: () => T, write: (value: T) => Promise<void>) => {
    let last = read();
    updates.push(() => {
      const now = read();
      if (now === last) return [];
      last = now;
      return [write(now)];
    });
  };

  const item = async (entry: MenuEntry) => {
    if (entry === "separator") return PredefinedMenuItem.new({ item: "Separator" });
    if ("submenu" in entry) return group(entry.submenu);
    if ("system" in entry)
      return PredefinedMenuItem.new({ item: entry.system === "About" ? { About: null } : entry.system });
    const command = commands.get(entry.command);
    const { id, shortcut, isChecked } = command;
    const options = {
      id,
      text: labelOf(command),
      enabled: isEnabled(command),
      accelerator: shortcut && hasModifier(shortcut) ? accelerator(shortcut) : undefined,
      action: () => commands.run(id),
    };
    const made = isChecked
      ? await CheckMenuItem.new({ ...options, checked: isChecked() })
      : await MenuItem.new(options);
    onChange(
      () => labelOf(command),
      (text) => made.setText(text),
    );
    onChange(
      () => isEnabled(command),
      (enabled) => made.setEnabled(enabled),
    );
    // Choosing a ticked item unticks it, so ticks are always set again.
    if (made instanceof CheckMenuItem) updates.push(() => [made.setChecked(isChecked!())]);
    return made;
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
  return async () => void (await Promise.all(updates.flatMap((update) => update())));
}
