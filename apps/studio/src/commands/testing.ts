// The app's commands as main.tsx makes them, for tests. Nothing is drawn and no pictures load.
import type { CanvasKit } from "canvaskit-wasm";
import { vi } from "vitest";
import { createCanvasParts } from "../canvas/parts";
import { createMemoryStorage } from "../project/memoryStorage";
import { createWorkspace } from "../project/workspace";
import { createView } from "../view";
import { appCommands } from "./appCommands";
import { noUpdates } from "../updates/api";
import { createUpdateChecks } from "../updates/updates";
import { canvasCommands } from "./canvasCommands";
import { createCommands, type Commands } from "./commands";
import { frameCommands } from "./frameCommands";
import { objectCommands } from "./objectCommands";
import { paletteCommands } from "./paletteCommands";
import { projectCommands } from "./projectCommands";
import { drawingCommands } from "./drawingCommands";
import { referenceCommands } from "./referenceCommands";
import { regionCommands } from "./regionCommands";
import { strokeCommands } from "./strokeCommands";
import { textCommands } from "./textCommands";

/** `loadKit` stands in for the drawing engine. Left out, it never finishes, as nothing is drawn in most tests. */
export function testApp(loadKit: () => Promise<CanvasKit> = () => new Promise(() => {})) {
  const appearance = { get: () => "dark" as const, set: vi.fn(), subscribe: () => () => {} };
  const view = createView();
  const storage = createMemoryStorage();
  const workspace = createWorkspace(storage);
  const canvas = createCanvasParts(workspace, loadKit);
  // No updater in tests: noUpdates reports that this build cannot update itself.
  const updates = createUpdateChecks({ api: noUpdates, settle: async () => true });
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
    ...appCommands({ appearance, openDialog: (dialog) => view.setState({ dialog }), quit: vi.fn(), updates }),
  ]);
  return { appearance, view, workspace, storage, canvas, commands, updates };
}

export const allCommands = (): Commands => testApp().commands;
