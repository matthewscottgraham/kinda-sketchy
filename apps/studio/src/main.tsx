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
import { hasModifier } from "./commands/shortcuts";
import { installShortcuts } from "./shell/keyboard";
import { installNativeMenu } from "./shell/nativeMenu";
import { appearanceStorage } from "./shell/storage";
import { matchWindow } from "./shell/windowTheme";
import { paletteCommands } from "./commands/paletteCommands";
import { projectCommands } from "./commands/projectCommands";
import { createMemoryStorage, type MemoryStorage } from "./project/memoryStorage";
import { tauriStorage } from "./project/tauriStorage";
import { createWorkspace } from "./project/workspace";
import { createView } from "./view";
import { loadCanvasKit } from "./canvas/canvasKit";
import { createCanvasParts } from "./canvas/parts";
import { canvasCommands } from "./commands/canvasCommands";
import { devCommands } from "./commands/devCommands";
import { strokeCommands } from "./commands/strokeCommands";
import { textCommands } from "./commands/textCommands";
import { drawingCommands } from "./commands/drawingCommands";
import { referenceCommands } from "./commands/referenceCommands";
import { frameCommands } from "./commands/frameCommands";
import { regionCommands } from "./commands/regionCommands";
import { listenForPen } from "./canvas/penPressure";
import { refuseFileDrops } from "./shell/fileDrop";
import { refuseWebViewMenu } from "./shell/webViewMenu";
import { installNumberDrag } from "./shell/numberDrag";
import { objectCommands } from "./commands/objectCommands";
import { installClipboard } from "./canvas/clipboard";
import { createUpdateChecks } from "./updates/updates";

const root = document.documentElement;
const appearance = createAppearance(root, appearanceStorage, matchMedia("(prefers-color-scheme: dark)"));
const view = createView();
const storage = isTauri() ? tauriStorage : createMemoryStorage();
const workspace = createWorkspace(storage);
const canvas = createCanvasParts(workspace, loadCanvasKit);

/** Every way out of the app comes through here, so nothing is left unsaved. */
const quit = async () => {
  if (isTauri() && (await workspace.closeProject())) await getCurrentWindow().destroy();
};

// An update settles the open project the same way quitting does, since installing restarts the app.
const updates = createUpdateChecks({ settle: () => workspace.closeProject() });

const commands = createCommands([
  ...projectCommands(workspace, view),
  ...paletteCommands(workspace, view),
  ...canvasCommands(workspace, view, canvas.editing, canvas.docks),
  ...objectCommands(workspace, view, canvas.editing, canvas.preferences),
  ...strokeCommands(workspace, view, canvas.editing, canvas.brushes, canvas.loadKit),
  ...textCommands(workspace, view, canvas.editing, canvas.fonts),
  ...referenceCommands(workspace, view, canvas.editing, canvas.pictures),
  ...drawingCommands(workspace, view, canvas.editing, canvas.fonts),
  ...regionCommands(workspace, view, canvas.editing, canvas.preferences),
  ...frameCommands(workspace, view, canvas.editing, canvas.preferences),
  // Release builds leave these out unless built with VITE_DEV_TOOLS=1, for measuring the real app.
  ...(import.meta.env.DEV || import.meta.env.VITE_DEV_TOOLS === "1" ? devCommands(workspace, canvas.editing) : []),
  ...appCommands({ appearance, openDialog: (dialog) => view.setState({ dialog }), quit: () => void quit(), updates }),
]);

// Other programs change files while the user is elsewhere, so save on the way out and look on the way back.
window.addEventListener("blur", () => void workspace.saveNow());
window.addEventListener("focus", () => void workspace.checkOutside());

installClipboard(workspace, view, canvas.editing);
installNumberDrag();
updates.start();
listenForPen();
refuseFileDrops();
refuseWebViewMenu();

const inMenus = new Set(menuCommands(MENUS));
installShortcuts(commands, (id) => {
  const { shortcut } = commands.get(id);
  return view.getState().nativeMenu && inMenus.has(id) && !!shortcut && hasModifier(shortcut);
});

const render = () =>
  void staged.then(() =>
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <App commands={commands} view={view} workspace={workspace} canvas={canvas} updates={updates} />
      </StrictMode>,
    ),
  );

/** Marketing screenshots (scripts/screenshots.sh); left out of every other build. */
const staged =
  import.meta.env.MODE === "screenshots"
    ? import("./screenshots").then((m) =>
        m.stageScreenshot({ storage: storage as MemoryStorage, workspace, view, canvas, commands, appearance }),
      )
    : Promise.resolve();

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
        updates.store.subscribe(updateMenu);
        workspace.store.subscribe(updateMenu);
        canvas.editing.store.subscribe(updateMenu);
        canvas.preferences.subscribe(updateMenu);
        view.subscribe(updateMenu);
        // Undo means something else while typing.
        for (const event of ["focusin", "focusout"]) window.addEventListener(event, () => setTimeout(updateMenu));
      },
      (error) => console.error("Could not make the menu bar. Using the menu button.", error),
    )
    .finally(render);
} else render();
