import { createDocument, renameProject, createProject, writeProject, type FileChange } from "@kinda-sketchy/document";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createAutosave, type SaveState } from "./autosave";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function start() {
  const state = createProject("Start");
  const doc = createDocument(state);
  const save = vi.fn<(changes: FileChange[]) => Promise<string[]>>(async () => []);
  const states: SaveState["kind"][] = [];
  const autosave = createAutosave({ doc, saved: writeProject(state), save, onState: (s) => states.push(s.kind) });
  return { doc, save, states, autosave, rename: (name: string) => doc.editProject(renameProject(name)) };
}
const lastSaved = (save: ReturnType<typeof start>["save"]) => save.mock.lastCall![0][0]!.text;

it("saves within 1.5 seconds of the first change, even if changes never stop", async () => {
  const { save, rename } = start();
  for (let i = 0; i < 40; i++) {
    rename(`Name ${i}`);
    await vi.advanceTimersByTimeAsync(100);
  }
  expect(save.mock.calls.length).toBeGreaterThanOrEqual(2);
  await vi.advanceTimersByTimeAsync(1500);
  expect(lastSaved(save)).toContain("Name 39");
});

it("does not write when undo has put everything back", async () => {
  const { doc, save, autosave, rename } = start();
  rename("New");
  doc.undo(null);
  expect(await autosave.flush()).toBe(true);
  expect(save).not.toHaveBeenCalled();
  expect(autosave.state.kind).toBe("saved");
});

it("saves a change made during a save, and never runs two at once", async () => {
  const { save, rename, autosave } = start();
  let running = 0;
  save.mockImplementation(async () => {
    expect(++running).toBe(1);
    if (save.mock.calls.length === 1) rename("Second");
    await new Promise((r) => setTimeout(r, 50));
    running--;
    return [];
  });
  rename("First");
  const both = Promise.all([autosave.flush(), autosave.flush()]);
  await vi.advanceTimersByTimeAsync(500);
  expect(await both).toEqual([true, true]);
  expect(lastSaved(save)).toContain("Second");
});

it("says when a save fails, keeps the change and tries again", async () => {
  const { save, rename, autosave } = start();
  save.mockRejectedValueOnce("The disk is full");
  rename("New");
  expect(await autosave.flush()).toBe(false);
  expect(autosave.state).toEqual({ kind: "failed", message: "The disk is full" });
  await vi.advanceTimersByTimeAsync(5000);
  expect(autosave.state.kind).toBe("saved");
  expect(lastSaved(save)).toContain("New");
});

it("stops after an outside change until a version is chosen", async () => {
  const { doc, save, rename, autosave } = start();
  save.mockResolvedValueOnce(["project.json"]);
  rename("Mine");
  expect(await autosave.flush()).toBe(false);
  rename("Mine too");
  await vi.advanceTimersByTimeAsync(20_000);
  expect(save).toHaveBeenCalledTimes(1);

  const theirs = new Map(writeProject(doc.state).files).set("project.json", "theirs").set("canvases/notes.txt", "keep");
  expect(await autosave.replaceWith(theirs)).toBe(true);
  expect(save.mock.lastCall![0]).toHaveLength(1);
  expect(lastSaved(save)).toContain("Mine too");
});
