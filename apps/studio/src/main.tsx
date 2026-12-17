import "@kinda-sketchy/ui/styles.css";
import "./app.css";
import { createAppearance } from "@kinda-sketchy/ui";
import { isTauri } from "@tauri-apps/api/core";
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
import { createView } from "./view";

const root = document.documentElement;
const appearance = createAppearance(root, appearanceStorage, matchMedia("(prefers-color-scheme: dark)"));
const view = createView();
const commands = createCommands(appCommands({ appearance, openDialog: (dialog) => view.setState({ dialog }) }));

const inMenus = new Set(menuCommands(MENUS));
installShortcuts(commands, (id) => view.getState().nativeMenu && inMenus.has(id));

const render = () =>
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App commands={commands} view={view} />
    </StrictMode>,
  );

if (isTauri()) {
  matchWindow(appearance);
  // Wait for the menu bar, so the in-app menu does not flash up first.
  installNativeMenu(MENUS, commands)
    .then(
      (updateTicks) => {
        view.setState({ nativeMenu: true });
        appearance.subscribe(() => void updateTicks());
      },
      (error) => console.error("Could not make the menu bar. Using the menu button.", error),
    )
    .finally(render);
} else render();
