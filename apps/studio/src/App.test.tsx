// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App";
import { testApp } from "./commands/testing";
import { VERSION } from "./shell/version";

let root: Root;
type TestApp = ReturnType<typeof testApp>;
let view: TestApp["view"];
let appearance: TestApp["appearance"];
let workspace: TestApp["workspace"];

/** The button with this name, or else the first whose name starts with it. */
const button = (name: string) => {
  const all = [...document.querySelectorAll("button")].map((b) => [b, (b.ariaLabel ?? b.textContent)!] as const);
  return (all.find(([, n]) => n === name) ?? all.find(([, n]) => n.startsWith(name)) ?? [])[0] as HTMLButtonElement;
};
const press = (name: string) => act(async () => button(name).click());
/** Opens the canvases card from the bar along the top, which is where the canvas list lives. */
const openCanvases = () => act(async () => document.querySelector<HTMLButtonElement>(".canvas-switcher")!.click());
/** Right-clicks the button with this name, which is how the lists open their menus. */
const rightPress = (name: string) =>
  act(async () => void button(name).dispatchEvent(new MouseEvent("contextmenu", { bubbles: true })));

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  // jsdom cannot run WebGL, so the canvas never finishes loading here. The renderer has its own tests.
  const app = testApp();
  ({ view, appearance, workspace } = app);
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<App {...app} />));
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

it("shows the version once, in the one bar along the top", async () => {
  const shown = () => [...document.querySelectorAll(".version")].map((e) => e.textContent);
  expect(VERSION).toMatch(/^\d+\.\d+\.\d+/);
  expect(shown()).toEqual([VERSION]);
  // The system menu bar takes the app's own menu away, and the bar stays.
  await act(async () => view.setState({ nativeMenu: true }));
  expect(shown()).toEqual([VERSION]);
  await press("New Project");
  expect(document.querySelector(".top-bar .version")).toBeTruthy();
  expect(shown()).toEqual([VERSION]);
  await act(async () => view.setState({ nativeMenu: false }));
  expect(shown()).toEqual([VERSION]);
});

it("names the open project in the bar along the top, in place of the app's own name", async () => {
  expect(document.querySelector(".bar-project")!.textContent).toBe("Kinda Sketchy");
  await press("New Project");
  const bar = document.querySelector(".top-bar")!;
  expect(document.querySelector(".bar-project")!.textContent).toBe("Untitled Project");
  expect(bar.textContent).not.toContain("Kinda Sketchy");
  // Saving quietly says nothing; the switcher names the canvas being worked on.
  expect(bar.textContent).not.toContain("Saved");
  expect(document.querySelector(".canvas-switcher")!.textContent).toBe("Canvas 1");
});

it("runs a command from the menu, which then closes", async () => {
  await press("Menu");
  const ticked = [...document.querySelectorAll("[aria-checked=true]")].map((e) => e.textContent);
  expect(ticked).toContain("Dark");
  await press("Light");
  expect(document.activeElement).toBe(button("Menu"));
  expect(appearance.set).toHaveBeenCalledWith("light");
  expect(document.querySelector(".menu")).toBeNull();
});

it("opens the command list with the cursor in the search box", async () => {
  await press("Menu");
  await press("Find a Command");
  expect(document.activeElement!.ariaLabel ?? document.activeElement!.getAttribute("aria-label")).toBe(
    "Search commands",
  );
  expect(button("Appearance: Light")).toBeTruthy();
  await press("Done");
  expect(document.querySelector("dialog")).toBeNull();
});

it("opens help, finds a section and goes back to it next time", async () => {
  await act(async () => view.setState({ dialog: "help" }));
  const box = document.activeElement as HTMLInputElement;
  expect(box.getAttribute("aria-label")).toBe("Search help");
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box, "onion skin");
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => document.querySelector<HTMLButtonElement>(".help-found")!.click());
  expect(document.querySelector(".help-text h3")!.textContent).toBe("Animation");
  await press("Done");
  await act(async () => view.setState({ dialog: "help" }));
  expect(document.querySelector(".help-text h3")!.textContent).toBe("Animation");
  await press("Done");
  await act(async () => view.setState({ dialog: "shortcuts" }));
  expect(document.querySelector(".help-text")!.textContent).toContain("Bring Forward");
});

it("makes a project, adds and deletes a canvas, and undoes it", async () => {
  await press("New Project");
  await openCanvases();
  expect(document.querySelector(".sidebar li")!.textContent).toBe("Canvas 1");
  await press("New Canvas");
  await press("Background");
  await press("Create");
  // The card waits behind the dialogs it opens, so the list is there to come back to.
  expect(document.querySelector(".sidebar [aria-current]")!.textContent).toBe("Canvas 2");
  expect(document.querySelector(".layers [aria-current]")!.textContent).toBe("Layer 1");
  await rightPress("Canvas 2");
  await press("Delete");
  expect(button("Canvas 2")).toBeUndefined();
  await press("Menu");
  await press("Undo Delete Canvas");
  expect(button("Canvas 2")).toBeTruthy();
});

it("keeps the canvases card up behind a dialog opened from it", async () => {
  await press("New Project");
  await openCanvases();
  await rightPress("Canvas 1");
  await press("Rename");
  expect(document.querySelector(".sidebar")).toBeTruthy();
  await press("Cancel");
  expect(document.querySelector(".sidebar")).toBeTruthy();
  // Picking a canvas is what closes it.
  await press("Canvas 1");
  expect(document.querySelector(".sidebar")).toBeNull();
});

it("reaches the tools with one Tab stop and arrow keys, and renames a layer with F2", async () => {
  await press("New Project");
  const tools = [...document.querySelectorAll<HTMLButtonElement>("[role=toolbar] button")];
  expect(tools.filter((t) => t.tabIndex === 0)).toHaveLength(1);
  const key = (name: string) =>
    act(
      async () =>
        void document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true })),
    );
  tools[0]!.focus();
  await key("ArrowLeft");
  expect(document.activeElement).toBe(tools.at(-1));
  await key("ArrowRight");
  expect(document.activeElement).toBe(tools[0]);
  document.querySelector<HTMLElement>(".layers [aria-current]")!.focus();
  await key("F2");
  expect(document.activeElement!.getAttribute("aria-label")).toBe("Layer name");
  await key("Enter");
  expect(document.activeElement!.textContent).toBe("Layer 1");
});

it("gives every control a name", async () => {
  await press("New Project");
  for (const tool of ["Brush", "Eraser", "Fill", "Gradient", "Region", "Select"]) {
    await press(`Tool: ${tool}`);
    const unnamed = [...document.querySelectorAll<HTMLInputElement>("button, input, select, [tabindex='0']")].filter(
      (el) => !el.getAttribute("aria-label") && !el.textContent!.trim() && !el.labels?.length,
    );
    expect(unnamed.map((el) => el.outerHTML)).toEqual([]);
  }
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

it("makes a group from the canvas card's empty space, and a canvas inside it", async () => {
  await press("New Project");
  await openCanvases();
  await act(
    async () =>
      void document.querySelector(".sidebar")!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true })),
  );
  await press("New Group…");
  await press("Create");
  expect(document.querySelector(".canvas-group-label")!.textContent).toBe("Group 1");
  // The group starts empty: the open canvas is not taken in.
  expect(document.querySelector(".canvas-group-empty")).toBeTruthy();
  await act(
    async () =>
      void document
        .querySelector(".canvas-group-header")!
        .dispatchEvent(new MouseEvent("contextmenu", { bubbles: true })),
  );
  // The card has a New Canvas button of its own, so this presses the one in the menu.
  const inMenu = [...document.querySelectorAll<HTMLButtonElement>(".popover button")];
  await act(async () => inMenu.find((b) => b.textContent === "New Canvas")!.click());
  await press("Background");
  await press("Create");
  // The group's own menu makes the canvas without leaving the card, so the list is still on screen.
  expect(document.querySelector(".canvas-group .plain-list")!.textContent).toBe("Canvas 2");
});

it("folds a canvas group away and opens it again", async () => {
  await press("New Project");
  await openCanvases();
  const header = () => document.querySelector<HTMLButtonElement>(".canvas-group-name")!;
  const rowsShown = () => document.querySelectorAll(".canvas-group .canvas-row").length;
  await act(
    async () =>
      void document.querySelector(".sidebar")!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true })),
  );
  await press("New Group…");
  await press("Create");
  // An empty group has nothing to fold away.
  expect(header().disabled).toBe(true);
  await rightPress("Canvas 1");
  await press("Group 1");
  expect(rowsShown()).toBe(1);
  expect(header().ariaExpanded).toBe("true");
  await act(async () => header().click());
  expect(header().ariaExpanded).toBe("false");
  expect(rowsShown()).toBe(0);
  await act(async () => header().click());
  expect(rowsShown()).toBe(1);
});

it("lays a character's canvas out in rows, a sequence over each", async () => {
  await press("New Project");
  await openCanvases();
  await press("New Canvas");
  await press("Character");
  const hint = () => document.querySelector(".kinds .hint")!.textContent!;
  // Four views walking and four standing still, at four and two frames.
  expect(hint()).toContain("8 rows of 512 × 512 on a 2048 × 4096 canvas");
  expect(hint()).toContain("Walk Front to Idle Right");
  await press("Create");
  const open = workspace.store.getState().project!;
  const canvas = open.state.canvases[open.canvas!]!;
  expect([canvas.width, canvas.height]).toEqual([2048, 4096]);
  expect(canvas.regions).toHaveLength(24);
  expect(canvas.sequences.map((s) => s.name)).toEqual([
    "Walk Front",
    "Walk Back",
    "Walk Left",
    "Walk Right",
    "Idle Front",
    "Idle Back",
    "Idle Left",
    "Idle Right",
  ]);
  // Every frame of a sequence points at a region of its own row, in order.
  expect(canvas.sequences.flatMap((s) => s.frames.map((f) => f.region))).toEqual(canvas.regions.map((r) => r.id));
  expect(canvas.export.defaultKind).toBe("sprite");
});

it("says how big a canvas the choices need, and refuses one no graphics card will hold", async () => {
  await press("New Project");
  await openCanvases();
  await press("New Canvas");
  await press("Portraits");
  const field = (label: string) =>
    // The tool bar has a Width of its own, so this looks inside the dialog only.
    [...document.querySelectorAll("dialog label")]
      .find((l) => l.textContent!.startsWith(label))!
      .querySelector("input")!;
  const type = (label: string, text: string) =>
    act(async () => {
      const input = field(label);
      // React listens for the native setter, so a plain value assignment never reaches it.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  await type("Emotions", "Neutral, Happy");
  expect(document.querySelector(".kinds .hint")!.textContent).toContain(
    "2 regions of 768 × 1024 on a 1536 × 1024 canvas, named Neutral, Happy",
  );
  // Tall boxes keep a sheet of portraits to one column, so the size that no card will hold is a long walk.
  await press("Character");
  await type("Width", "1000");
  await type("Height", "1000");
  await type("Walk frames", "24");
  expect(document.querySelector("[role=alert]")!.textContent).toContain("24,000 × 8,000 pixels");
  expect(button("Create").disabled).toBe(true);
  await type("Walk frames", "4");
  expect(button("Create").disabled).toBe(false);
});
