// The menus inside the window, for when there is no system menu bar.
import { Menu, MenuIcon, Popover, type MenuEntry as UiEntry } from "@kinda-sketchy/ui";
import { useCallback, useState } from "react";
import { isEnabled, labelOf, type Commands } from "../commands/commands";
import { MENUS, type MenuGroup } from "../commands/menus";
import { shortcutLabel } from "../commands/shortcuts";
import { IS_MAC } from "./platform";

/** The commands in each group, under its name. System items only work in the system menu bar. */
const toEntries = (groups: MenuGroup[], commands: Commands): UiEntry[] =>
  groups.flatMap(({ title, entries }) => {
    const own = entries.flatMap((e) => (e !== "separator" && "command" in e ? [commands.get(e.command)] : []));
    const items = own.map((c) => ({
      label: labelOf(c),
      onSelect: () => commands.run(c.id),
      disabled: !isEnabled(c),
      checked: c.isChecked?.(),
      shortcut: c.shortcut && shortcutLabel(c.shortcut, IS_MAC),
    }));
    const nested = entries.flatMap((e) => (e !== "separator" && "submenu" in e ? [e.submenu] : []));
    return [...(items.length ? [{ heading: title }, ...items] : []), ...toEntries(nested, commands)];
  });

export function MenuButton({ commands }: { commands: Commands }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const close = useCallback(() => setAnchor(null), []);
  return (
    <>
      <button
        className={`icon-only ghost${anchor ? " open" : ""}`}
        aria-label="Menu"
        title="Menu"
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
      >
        <MenuIcon />
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={close}>
          <Menu entries={toEntries(MENUS, commands)} onClose={close} />
        </Popover>
      )}
    </>
  );
}
