// @vitest-environment jsdom
import { expect, it } from "vitest";
import { allCommands } from "../commands/testing";
import { canvasMenu } from "./canvasMenu";

const labels = (entries: ReturnType<typeof canvasMenu>) =>
  entries.flatMap((e) => (e === "separator" || "heading" in e ? [] : [e.label]));

it("names a command the app has for every entry, both with and without a selection", () => {
  const commands = allCommands();
  for (const selected of [true, false]) {
    const entries = canvasMenu(commands, selected);
    expect(labels(entries).length).toBeGreaterThan(0);
    expect(labels(entries).filter((l) => !l)).toEqual([]);
  }
});

it("offers what to do with the selection, and what to do with the canvas without one", () => {
  const commands = allCommands();
  expect(labels(canvasMenu(commands, true))).toContain("Group");
  expect(labels(canvasMenu(commands, false))).toContain("Select All");
  expect(labels(canvasMenu(commands, false))).not.toContain("Group");
});
