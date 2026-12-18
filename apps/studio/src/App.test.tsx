// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App";
import { createCommands } from "./commands/commands";
import { appCommands } from "./commands/appCommands";
import { projectCommands } from "./commands/projectCommands";
import { createMemoryStorage } from "./project/memoryStorage";
import { createWorkspace, type Workspace } from "./project/workspace";
import { createView } from "./view";
import { createCanvasParts } from "./canvas/parts";
import { canvasCommands } from "./commands/canvasCommands";
import { strokeCommands } from "./commands/strokeCommands";
import { referenceCommands } from "./commands/referenceCommands";
import { frameCommands } from "./commands/frameCommands";
import { regionCommands } from "./commands/regionCommands";
import { objectCommands } from "./commands/objectCommands";

const appearance = { get: () => "dark" as const, set: vi.fn(), subscribe: () => () => {} };
let root: Root;
let view: ReturnType<typeof createView>;
let workspace: Workspace;

/** The button with this name, or else the first whose name starts with it. */
const button = (name: string) => {
  const all = [...document.querySelectorAll("button")].map((b) => [b, (b.ariaLabel ?? b.textContent)!] as const);
  return (all.find(([, n]) => n === name) ?? all.find(([, n]) => n.startsWith(name)) ?? [])[0] as HTMLButtonElement;
};
const press = (name: string) => act(async () => button(name).click());

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  view = createView();
  workspace = createWorkspace(createMemoryStorage());
  // jsdom cannot run WebGL, so the canvas never finishes loading here. The renderer has its own tests.
  const canvas = createCanvasParts(workspace, () => new Promise(() => {}));
  const commands = createCommands([
    ...projectCommands(workspace, view),
    ...canvasCommands(workspace, view, canvas.editing),
    ...objectCommands(workspace, view, canvas.editing, canvas.preferences),
    ...strokeCommands(workspace, view, canvas.editing, canvas.brushes, canvas.loadKit),
    ...referenceCommands(workspace, view, canvas.editing, canvas.pictures),
    ...regionCommands(workspace, view, canvas.editing, canvas.preferences),
    ...frameCommands(workspace, view, canvas.editing, canvas.preferences),
    ...appCommands({ appearance, openDialog: (dialog) => view.setState({ dialog }), quit: vi.fn() }),
  ]);
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<App commands={commands} view={view} workspace={workspace} canvas={canvas} />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
});

it("offers its own menu only when there is no system menu bar", async () => {
  expect(button("Menu")).toBeTruthy();
  await act(async () => view.setState({ nativeMenu: true }));
  expect(button("Menu")).toBeUndefined();
});

it("runs a command from the menu, which then closes", async () => {
  await press("Menu");
  expect(document.querySelector("[aria-checked=true]")!.textContent).toBe("Dark");
  await press("Light");
  expect(appearance.set).toHaveBeenCalledWith("light");
  expect(document.querySelector(".menu")).toBeNull();
});

it("opens the command list with the cursor in the search box", async () => {
  await press("Menu");
  await press("Commands and Shortcuts");
  expect(document.activeElement!.ariaLabel ?? document.activeElement!.getAttribute("aria-label")).toBe(
    "Search commands",
  );
  expect(button("Appearance: Light")).toBeTruthy();
  await press("Done");
  expect(document.querySelector("dialog")).toBeNull();
});

it("makes a project, adds and deletes a canvas, and undoes it", async () => {
  await press("New Project");
  expect(document.querySelector(".sidebar li")!.textContent).toBe("Canvas 1");
  await press("New Canvas");
  await press("Sprite");
  await press("Create");
  expect(document.querySelector(".sidebar [aria-current]")!.textContent).toBe("Canvas 2");
  expect(document.querySelector(".layers [aria-current]")!.textContent).toBe("Layer 1");
  await press("Options for Canvas 2");
  await press("Delete");
  expect(button("Canvas 2")).toBeUndefined();
  await press("Menu");
  await press("Undo Delete Canvas");
  expect(button("Canvas 2")).toBeTruthy();
});

it("offers nothing that needs a project when none is open", async () => {
  await press("Menu");
  for (const name of ["Save Now", "Undo", "New Canvas", "Close Project"])
    expect(button(name).disabled, name).toBe(true);
  expect(
    [...document.querySelectorAll<HTMLButtonElement>(".menu button")].find((b) =>
      b.textContent!.startsWith("New Project"),
    )!.disabled,
  ).toBe(false);
});
