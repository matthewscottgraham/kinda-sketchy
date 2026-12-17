// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App";
import { createCommands } from "./commands/commands";
import { appCommands } from "./commands/appCommands";
import { createView } from "./view";

const appearance = { get: () => "dark" as const, set: vi.fn(), subscribe: () => () => {} };
let root: Root;
let view: ReturnType<typeof createView>;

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
  const commands = createCommands(appCommands({ appearance, openDialog: (dialog) => view.setState({ dialog }) }));
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<App commands={commands} view={view} />));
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
