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

/** With Shift held, these keys report the character above them. Shortcuts name the key itself. */
const UNSHIFTED: Record<string, string> = { "{": "[", "}": "]", "+": "=", _: "-", "|": "\\" };

export function matches(e: KeyPress, text: string, mac: boolean): boolean {
  const s = parseShortcut(text);
  const [mod, other] = mac ? [e.metaKey, e.ctrlKey] : [e.ctrlKey, e.metaKey];
  const key = e.key.toLowerCase();
  const sameKey = key === s.key || (e.shiftKey && UNSHIFTED[key] === s.key);
  return sameKey && mod === s.mod && !other && e.shiftKey === s.shift && e.altKey === s.alt;
}

/** Shortcuts without Command or Ctrl are left out of the menu bar, which would take the key from text fields. */
export const hasModifier = (text: string) => parseShortcut(text).mod;

const ARROWS = { arrowleft: "←", arrowright: "→", arrowup: "↑", arrowdown: "↓" };
const MAC_KEYS: Record<string, string> = { enter: "Return", escape: "⎋", backspace: "⌫", delete: "⌦", ...ARROWS };
const OTHER_KEYS: Record<string, string> = {
  enter: "Enter",
  escape: "Esc",
  backspace: "Backspace",
  delete: "Del",
  ...ARROWS,
};

/** As the system's own menus show it. */
export function shortcutLabel(text: string, mac: boolean): string {
  const { key, mod, shift, alt } = parseShortcut(text);
  const names = mac ? { alt: "⌥", shift: "⇧", mod: "⌘" } : { mod: "Ctrl", alt: "Alt", shift: "Shift" };
  const held = { mod, shift, alt };
  const shown = (Object.keys(names) as (keyof typeof names)[]).filter((m) => held[m]).map((m) => names[m]);
  const named = (mac ? MAC_KEYS : OTHER_KEYS)[key] ?? (/^(.|f\d+)$/.test(key) ? key.toUpperCase() : key);
  return [...shown, named].join(mac ? "" : "+");
}

/** The form Tauri's menus take. */
export const accelerator = (text: string) => text.replace("Mod", "CmdOrCtrl");
