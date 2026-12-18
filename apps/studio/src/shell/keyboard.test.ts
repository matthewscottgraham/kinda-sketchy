// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { createCommands } from "../commands/commands";
import { installShortcuts } from "./keyboard";

afterEach(() => document.body.replaceChildren());

it("leaves Backspace and single letters to a text field while typing in it", () => {
  const remove = vi.fn();
  const tool = vi.fn();
  const save = vi.fn();
  installShortcuts(
    createCommands([
      { id: "delete", title: "Delete", shortcut: "Backspace", run: remove },
      { id: "tool", title: "Tool", shortcut: "V", run: tool },
      { id: "save", title: "Save", shortcut: "Mod+S", run: save },
    ]),
    () => false,
  );
  const key = (k: string, held: KeyboardEventInit = {}) =>
    window.dispatchEvent(new KeyboardEvent("keydown", { key: k, cancelable: true, ...held }));
  const field = document.body.appendChild(document.createElement("input"));
  field.focus();
  key("Backspace");
  key("v");
  // One of these is Mod on the platform the test runs on.
  key("s", { metaKey: true });
  key("s", { ctrlKey: true });
  expect(remove).not.toHaveBeenCalled();
  expect(tool).not.toHaveBeenCalled();
  expect(save).toHaveBeenCalledTimes(1);
  field.blur();
  key("Backspace");
  key("v");
  expect(remove).toHaveBeenCalledTimes(1);
  expect(tool).toHaveBeenCalledTimes(1);
});
