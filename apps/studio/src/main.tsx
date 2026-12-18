import "@kinda-sketchy/ui/styles.css";
import "./app.css";
import { createAppearance } from "@kinda-sketchy/ui";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { appCommands } from "./commands/appCommands";
import { createCommands } from "./commands/commands";
import { MENUS, menuCommands } from "./commands/menus";
import { installShortcuts } from "./shell/keyboard";
import { installNativeMenu } from "./shell/nativeMenu";
import { appearanceStorage } from "./shell/storage";
import { matchWindow } from "./shell/windowTheme";
import { projectCommands } from "./commands/projectCommands";
import { createMemoryStorage } from "./project/memoryStorage";
import { tauriStorage } from "./project/tauriStorage";
import { createWorkspace } from "./project/workspace";
import { createView } from "./view";

const root = document.documentElement;
const appearance = createAppearance(root, appearanceStorage, matchMedia("(prefers-color-scheme: dark)"));
const view = createView();
const workspace = createWorkspace(isTauri() ? tauriStorage : createMemoryStorage());

/** Every way out of the app comes through here, so nothing is left unsaved. */
const quit = async () => {
  if (isTauri() && (await workspace.closeProject())) await getCurrentWindow().destroy();
};

const commands = createCommands([
  ...projectCommands(workspace, view),
  ...appCommands({ appearance, openDialog: (dialog) => view.setState({ dialog }), quit: () => void quit() }),
]);

// Other programs change files while the user is elsewhere, so save on the way out and look on the way back.
window.addEventListener("blur", () => void workspace.saveNow());
window.addEventListener("focus", () => void workspace.checkOutside());

const inMenus = new Set(menuCommands(MENUS));
installShortcuts(commands, (id) => view.getState().nativeMenu && inMenus.has(id));

const render = () =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App commands={commands} view={view} workspace={workspace} />
    </StrictMode>,
  );

if (isTauri()) {
  matchWindow(appearance);
  void getCurrentWindow().onCloseRequested((e) => {
    e.preventDefault();
    void quit();
  });
  // Wait for the menu bar, so the in-app menu does not flash up first.
  installNativeMenu(MENUS, commands)
    .then(
      (update) => {
        view.setState({ nativeMenu: true });
        const updateMenu = () => void update();
        appearance.subscribe(updateMenu);
        workspace.store.subscribe(updateMenu);
        view.subscribe(updateMenu);
        // Undo means something else while typing.
        for (const event of ["focusin", "focusout"]) window.addEventListener(event, () => setTimeout(updateMenu));
      },
      (error) => console.error("Could not make the menu bar. Using the menu button.", error),
    )
    .finally(render);
} else render();
