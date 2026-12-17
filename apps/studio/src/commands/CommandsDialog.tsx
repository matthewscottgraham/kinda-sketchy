import { Dialog } from "@kinda-sketchy/ui";
import { useState } from "react";
import { IS_MAC } from "../shell/platform";
import { fullTitle, type Commands } from "./commands";
import { shortcutLabel } from "./shortcuts";

/** Every command with its shortcut. Type to narrow the list, and press one to run it. */
export function CommandsDialog({ commands, onClose }: { commands: Commands; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const words = query.toLowerCase().split(/\s+/);
  const found = commands.all.filter((c) => words.every((w) => fullTitle(c).toLowerCase().includes(w)));
  const enabled = (i: number) => found[i] && (found[i].isEnabled?.() ?? true);
  const run = (id: string) => {
    onClose();
    commands.run(id);
  };

  return (
    <Dialog title="Commands and Shortcuts" onClose={onClose}>
      <form onSubmit={(e) => (e.preventDefault(), enabled(0) && run(found[0]!.id))}>
        <input
          type="search"
          className="command-search"
          placeholder="Search commands"
          aria-label="Search commands"
          data-autofocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </form>
      <ul className="command-list">
        {found.map((c, i) => (
          <li key={c.id}>
            <button className="menu-item" disabled={!enabled(i)} onClick={() => run(c.id)}>
              <span>{fullTitle(c)}</span>
              {c.shortcut && <kbd>{shortcutLabel(c.shortcut, IS_MAC)}</kbd>}
            </button>
          </li>
        ))}
      </ul>
      {!found.length && <p role="status">No commands match.</p>}
    </Dialog>
  );
}
