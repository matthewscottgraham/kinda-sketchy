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

const appearance = { get: () => "dark" as const, set: vi.fn(), subscribe: () => () => {} };
let root: Root;
let view: ReturnType<typeof createView>;
let workspace: Workspace;

const button = (name: string) =>
  [...document.querySelectorAll("button")].find((b) => (b.ariaLabel ?? b.textContent)!.startsWith(name))!;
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
  const commands = createCommands([
    ...projectCommands(workspace, view),
    ...appCommands({ appearance, openDialog: (dialog) => view.setState({ dialog }), quit: vi.fn() }),
  ]);
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<App commands={commands} view={view} workspace={workspace} />));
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
  expect(document.querySelector(".canvas-summary p")!.textContent).toBe("512 x 512 px, 1 layer, 0 objects");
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
