// Shortcuts are written once, as "Mod+Shift+K". Mod is Command on a Mac and Ctrl elsewhere.

export type KeyPress = Pick<KeyboardEvent, "key" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">;

interface Shortcut {
  key: string;
  mod: boolean;
  shift: boolean;
  alt: boolean;
}

const MODIFIERS = ["mod", "shift", "alt"] as const;

export function parseShortcut(text: string): Shortcut {
  const parts = text.toLowerCase().split("+");
  const key = parts.pop();
  const held = new Set(parts);
  if (!key || parts.some((p) => !MODIFIERS.includes(p as never))) throw new Error(`Not a shortcut: ${text}`);
  return { key, mod: held.has("mod"), shift: held.has("shift"), alt: held.has("alt") };
}

export function matches(e: KeyPress, text: string, mac: boolean): boolean {
  const s = parseShortcut(text);
  const [mod, other] = mac ? [e.metaKey, e.ctrlKey] : [e.ctrlKey, e.metaKey];
  return e.key.toLowerCase() === s.key && mod === s.mod && !other && e.shiftKey === s.shift && e.altKey === s.alt;
}

/** As the system's own menus show it. */
export function shortcutLabel(text: string, mac: boolean): string {
  const { key, mod, shift, alt } = parseShortcut(text);
  const names = mac ? { alt: "⌥", shift: "⇧", mod: "⌘" } : { mod: "Ctrl", alt: "Alt", shift: "Shift" };
  const held = { mod, shift, alt };
  const shown = (Object.keys(names) as (keyof typeof names)[]).filter((m) => held[m]).map((m) => names[m]);
  return [...shown, key.length === 1 ? key.toUpperCase() : key].join(mac ? "" : "+");
}

/** The form Tauri's menus take. */
export const accelerator = (text: string) => text.replace("Mod", "CmdOrCtrl");
