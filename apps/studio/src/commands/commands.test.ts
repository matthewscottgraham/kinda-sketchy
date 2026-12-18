import { describe, expect, it, vi } from "vitest";
import { createMemoryStorage } from "../project/memoryStorage";
import { createWorkspace } from "../project/workspace";
import { createView } from "../view";
import { appCommands } from "./appCommands";
import { projectCommands } from "./projectCommands";
import { createCanvasPreferences } from "../canvas/preferences";
import { canvasCommands } from "./canvasCommands";
import { createBrushes } from "../canvas/brushes";
import { strokeCommands } from "./strokeCommands";
import { referenceCommands } from "./referenceCommands";
import { frameCommands } from "./frameCommands";
import { regionCommands } from "./regionCommands";
import { createReferencePictures } from "../canvas/references";
import { objectCommands } from "./objectCommands";
import { createEditing } from "../canvas/editing";
import { createCommands } from "./commands";
import { MENUS, menuCommands } from "./menus";
import { hasModifier, matches, parseShortcut, shortcutLabel, type KeyPress } from "./shortcuts";

const press = (key: string, held: Partial<KeyPress> = {}): KeyPress => ({
  key,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...held,
});

describe("commands", () => {
  const run = vi.fn();

  it("rejects a repeated name or shortcut", () => {
    expect(() =>
      createCommands([
        { id: "a", title: "", run },
        { id: "a", title: "", run },
      ]),
    ).toThrow("Two commands");
    const both = ["a", "b"].map((id) => ({ id, title: "", shortcut: "Mod+K", run }));
    expect(() => createCommands(both)).toThrow("both use Mod+K");
  });

  it("does not run a disabled command, and reports an unknown one", () => {
    const commands = createCommands([{ id: "a", title: "", isEnabled: () => false, run }]);
    commands.run("a");
    expect(run).not.toHaveBeenCalled();
    expect(() => commands.run("b")).toThrow("No command called b");
  });
});

describe("the app's commands", () => {
  const appearance = { get: () => "dark" as const, set: vi.fn(), subscribe: () => () => {} };
  const workspace = createWorkspace(createMemoryStorage());
  const view = createView();
  const commands = createCommands([
    ...projectCommands(workspace, view),
    ...canvasCommands(workspace, view, createEditing(workspace)),
    ...objectCommands(workspace, view, createEditing(workspace), createCanvasPreferences()),
    ...strokeCommands(workspace, view, createEditing(workspace), createBrushes(), () => new Promise(() => {})),
    ...referenceCommands(
      workspace,
      view,
      createEditing(workspace),
      createReferencePictures(
        () => new Promise(() => {}),
        () => new Promise(() => {}),
      ),
    ),
    ...regionCommands(workspace, view, createEditing(workspace), createCanvasPreferences()),
    ...frameCommands(workspace, view, createEditing(workspace), createCanvasPreferences()),
    ...appCommands({ appearance, openDialog: vi.fn(), quit: vi.fn() }),
  ]);

  it("are all valid and all in the menus, and the menus hold nothing else", () => {
    commands.all.forEach((c) => c.shortcut && parseShortcut(c.shortcut));
    // Nudging is for the arrow keys only. A menu item for each direction would add eight to the Object menu.
    const listed = commands.all.map((c) => c.id).filter((id) => !id.startsWith("object.nudge-"));
    expect(menuCommands(MENUS).sort()).toEqual(listed.sort());
  });

  it("tick the appearance in use", () => {
    const ticked = commands.all.filter((c) => c.isChecked?.()).map((c) => c.id);
    expect(ticked.sort()).toEqual(["appearance.dark", "tool.select", "view.onion", "view.snap", "view.timeline"]);
  });
});

describe("shortcuts", () => {
  it("use Command on a Mac and Ctrl elsewhere", () => {
    expect(matches(press("k", { metaKey: true }), "Mod+K", true)).toBe(true);
    expect(matches(press("k", { ctrlKey: true }), "Mod+K", true)).toBe(false);
    expect(matches(press("k", { ctrlKey: true }), "Mod+K", false)).toBe(true);
  });

  it("need exactly the keys named", () => {
    expect(matches(press("K", { metaKey: true, shiftKey: true }), "Mod+K", true)).toBe(false);
    expect(matches(press("K", { metaKey: true, shiftKey: true }), "Mod+Shift+K", true)).toBe(true);
    expect(matches(press("k"), "Mod+K", true)).toBe(false);
  });

  it("are shown the way each system shows them", () => {
    expect(shortcutLabel("Mod+Shift+K", true)).toBe("⇧⌘K");
    expect(shortcutLabel("Mod+Shift+K", false)).toBe("Ctrl+Shift+K");
    expect(shortcutLabel("Escape", true)).toBe("⎋");
    expect(shortcutLabel("Backspace", false)).toBe("Backspace");
  });

  it("match the key under a shifted character, and keep single keys out of the menu bar", () => {
    expect(matches(press("}", { metaKey: true, shiftKey: true }), "Mod+Shift+]", true)).toBe(true);
    expect(matches(press("]", { metaKey: true }), "Mod+Shift+]", true)).toBe(false);
    expect(hasModifier("V")).toBe(false);
    expect(hasModifier("Mod+G")).toBe(true);
  });

  it("reject a misspelt key", () => expect(() => parseShortcut("Cmd+K")).toThrow("Not a shortcut"));
});
