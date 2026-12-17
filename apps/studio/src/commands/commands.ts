// Everything the app can do is a command. Menus, shortcuts and the command list all run the same ones.

export interface Command {
  id: string;
  title: string;
  /** Says what the title is about, for places that do not show the menu it is in. */
  group?: string;
  shortcut?: string;
  isEnabled?: () => boolean;
  /** For one-of-several choices, whether this one is chosen. */
  isChecked?: () => boolean;
  run: () => void;
}

export interface Commands {
  all: readonly Command[];
  get(id: string): Command;
  /** Runs a command unless it is disabled. */
  run(id: string): void;
}

export const fullTitle = (c: Command) => (c.group ? `${c.group}: ${c.title}` : c.title);

export function createCommands(all: readonly Command[]): Commands {
  const byId = new Map<string, Command>();
  const shortcuts = new Map<string, string>();
  for (const c of all) {
    if (byId.has(c.id)) throw new Error(`Two commands are called ${c.id}`);
    byId.set(c.id, c);
    if (!c.shortcut) continue;
    const taken = shortcuts.get(c.shortcut);
    if (taken) throw new Error(`${c.id} and ${taken} both use ${c.shortcut}`);
    shortcuts.set(c.shortcut, c.id);
  }
  const get = (id: string) => {
    const command = byId.get(id);
    if (!command) throw new Error(`No command called ${id}`);
    return command;
  };
  return {
    all,
    get,
    run(id) {
      const command = get(id);
      if (command.isEnabled?.() ?? true) command.run();
    },
  };
}
