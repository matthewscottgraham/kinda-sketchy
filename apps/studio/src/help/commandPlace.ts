import type { Commands } from "../commands/commands";
import { MENUS, type MenuGroup } from "../commands/menus";

const menuOf = (id: string, groups: readonly MenuGroup[]): string[] | null => {
  for (const g of groups)
    for (const e of g.entries) {
      if (e === "separator") continue;
      if ("command" in e && e.command === id) return [g.title];
      const inside = "submenu" in e ? menuOf(id, [e.submenu]) : null;
      if (inside) return [g.title, ...inside];
    }
  return null;
};

/** Where a command is in the menus, such as "Object > Align > Align Left Edges". */
export function commandPlace(id: string, commands: Commands): string {
  return [...(menuOf(id, MENUS) ?? []), commands.get(id).title.replace("…", "")].join(" > ");
}
