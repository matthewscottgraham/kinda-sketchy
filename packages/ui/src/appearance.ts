// The appearance setting (match the system, light or dark) and applying its theme to the page.
import { THEMES, type ThemeMode, type Tokens } from "./themes";

export const APPEARANCES = ["system", "light", "dark"] as const;
export type Appearance = (typeof APPEARANCES)[number];

/** Where the choice is kept. The app decides, so this package does not need to know. */
export interface AppearanceStorage {
  load(): unknown;
  save(value: Appearance): void;
}

/** The part of matchMedia() this needs. */
export type DarkQuery = Pick<MediaQueryList, "matches" | "addEventListener">;

export interface AppearanceSetting {
  get(): Appearance;
  set(value: Appearance): void;
  subscribe(listener: () => void): () => void;
}

export const isAppearance = (v: unknown): v is Appearance => APPEARANCES.includes(v as Appearance);

function applyTokens(root: HTMLElement, tokens: Tokens) {
  for (const [name, value] of Object.entries(tokens))
    root.style.setProperty(name === "color-scheme" ? name : `--${name}`, value);
}

export function createAppearance(
  root: HTMLElement,
  storage: AppearanceStorage,
  systemDark: DarkQuery,
): AppearanceSetting {
  const listeners = new Set<() => void>();
  const saved = storage.load();
  let value: Appearance = isAppearance(saved) ? saved : "system";

  const mode = (): ThemeMode => (value === "system" ? (systemDark.matches ? "dark" : "light") : value);
  const apply = () => applyTokens(root, THEMES[mode()]);
  apply();
  systemDark.addEventListener("change", apply);

  return {
    get: () => value,
    set(next) {
      if (next === value) return;
      value = next;
      storage.save(next);
      apply();
      listeners.forEach((fn) => fn());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
