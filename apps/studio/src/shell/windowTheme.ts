import type { AppearanceSetting } from "@kinda-sketchy/ui";
import { getCurrentWindow } from "@tauri-apps/api/window";

/** Keeps the title bar and system dialogs in the same light or dark as the app. */
export function matchWindow(appearance: AppearanceSetting) {
  const apply = () => {
    const value = appearance.get();
    getCurrentWindow()
      .setTheme(value === "system" ? null : value)
      .catch((error) => console.error("Could not set the window's theme.", error));
  };
  apply();
  appearance.subscribe(apply);
}
