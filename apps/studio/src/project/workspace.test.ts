import {
  addObject,
  createCanvas,
  deleteObjects,
  deleteCanvas,
  renameCanvas,
  renameProject,
} from "@kinda-sketchy/document";
import { beforeEach, expect, it, vi } from "vitest";
import { createMemoryStorage, type MemoryStorage } from "./memoryStorage";
import { createWorkspace, type Workspace } from "./workspace";

let storage: MemoryStorage;
let ws: Workspace;
const PATH = "/Untitled Project";
const project = () => ws.store.getState().project!;
const folder = () => storage.disk.get(PATH)!;
const file = () => folder().get("project.json")!;
/** Answers the next question, and returns what was asked. */
const answer = async (choice: string) => {
  await vi.waitFor(() => expect(ws.store.getState().question).not.toBeNull());
  const { question } = ws.store.getState();
  expect(question!.choices.map((c) => c.answer)).toContain(choice);
  ws.answer(choice);
  return question!;
};
const changeOutside = (from: string, to: string) => folder().set("project.json", file().replace(from, to));

beforeEach(async () => {
  storage = createMemoryStorage();
  ws = createWorkspace(storage);
  await ws.newProject();
});

it("makes a project that is on the disk before it is on screen, and opens it again unchanged", async () => {
  expect(folder().size).toBe(3);
  const before = project().state;
  project().doc.editProject(renameProject("Walk"));
  expect(await ws.closeProject()).toBe(true);
  expect(project()).toBeNull();
  const { saves } = storage;

  await ws.openProject(PATH);
  expect(project().state).toEqual({ ...before, project: { ...before.project, name: "Walk" } });
  await ws.saveNow();
  expect(storage.saves).toBe(saves);
});

it("keeps the open project when making another is cancelled", async () => {
  vi.spyOn(storage, "create").mockResolvedValue(null);
  await ws.newProject();
  expect(project().path).toBe(PATH);
  project().doc.editProject(renameProject("Still saving"));
  await ws.saveNow();
  expect(file()).toContain("Still saving");
});

it("asks before using or replacing a change made outside", async () => {
  changeOutside("Untitled Project", "From a branch");
  const check = ws.checkOutside();
  expect((await answer("folder")).files).toEqual(["project.json"]);
  await check;
  expect(project().state.project.name).toBe("From a branch");
  expect(project().save.kind).toBe("saved");

  const keepCopy = vi.spyOn(storage, "readAgain");
  project().doc.editProject(renameProject("Mine"));
  changeOutside("From a branch", "Another branch");
  const save = ws.saveNow();
  await answer("keep");
  await save;
  await vi.waitFor(() => expect(file()).toContain("Mine"));
  expect(keepCopy).toHaveBeenLastCalledWith(true);
});

it("saves nothing after Decide Later, and can be asked again", async () => {
  project().doc.editProject(renameProject("Mine"));
  changeOutside("Untitled Project", "Theirs");
  const check = ws.checkOutside();
  await answer("later");
  await check;
  await ws.saveNow();
  expect(file()).toContain("Theirs");
  expect(project().save.kind).toBe("conflict");
  const again = ws.resolveConflict();
  await answer("keep");
  await again;
  expect(file()).toContain("Mine");
});

it("does not close over a failed save unless told to", async () => {
  project().doc.editProject(renameProject("Precious"));
  storage.failWith = "The disk is full";
  const stay = ws.closeProject();
  expect((await answer("stay")).text).toBe("The disk is full");
  expect(await stay).toBe(false);
  expect(project().state.project.name).toBe("Precious");
  storage.failWith = null;
  expect(await ws.closeProject()).toBe(true);
  expect(file()).toContain("Precious");
});

it("opens a project with a merge conflict as read-only and leaves its files alone", async () => {
  await ws.closeProject();
  const layer = [...folder().keys()].find((p) => p.endsWith(".jsonl"))!;
  folder().set(layer, "<<<<<<< HEAD\n");
  await ws.openProject(PATH);
  expect(project().readOnly).toContain("could not be read");
  expect(project().problems[0]!.message).toContain("merge conflict");
  expect(() => project().doc.editProject(renameProject("x"))).toThrow();

  // Once it is fixed elsewhere, the project can be edited again.
  folder().set(layer, "");
  const check = ws.checkOutside();
  await answer("folder");
  await check;
  expect(project().readOnly).toBeNull();
});

it("asks about an interrupted save, and cancelling opens nothing", async () => {
  await ws.closeProject();
  storage.interrupted = ["project.json"];
  const open = vi.spyOn(storage, "open");
  const first = ws.openProject(PATH);
  await answer("cancel");
  await first;
  expect(project()).toBeNull();
  const second = ws.openProject(PATH);
  await answer("finish");
  await second;
  expect(open).toHaveBeenLastCalledWith(PATH, "finish");
  expect(project().path).toBe(PATH);
});

it("shows a neighbour when the open canvas goes, and survives deleting the last one", () => {
  const { doc } = project();
  const first = project().canvas!;
  const second = createCanvas(10, 10);
  doc.addCanvas(second, "Two");
  ws.selectCanvas(second.id);
  doc.editProject(deleteCanvas(second.id));
  expect(project().canvas).toBe(first);
  doc.editProject(deleteCanvas(first));
  expect(project().canvas).toBeNull();
  doc.undo(null);
  expect(project().canvas).toBe(first);
});

it("renames a canvas's folder and writes only the layer that changed", async () => {
  const { doc, canvas } = project();
  const save = vi.spyOn(storage, "save");
  const group = {
    type: "group",
    id: "g1",
    transform: [1, 0, 0, 1, 0, 0],
    opacity: 1,
    visible: true,
    locked: false,
    children: [],
  } as const;
  doc.editCanvas(canvas!, addObject(project().state.canvases[canvas!]!.layers[0]!.id, group));
  await ws.saveNow();
  expect(save.mock.lastCall![0].map((c) => c.path.split("/").at(-2))).toEqual(["layers"]);
  doc.editProject(renameCanvas(canvas!, "Walk"));
  await ws.saveNow();
  expect([...folder().keys()].filter((p) => p.startsWith("canvases/walk--"))).toHaveLength(2);
  expect(folder().size).toBe(3);
});

it("stays ready for commands while it looks for outside changes", async () => {
  let finish: (files: string[]) => void = () => {};
  vi.spyOn(storage, "outsideChanges").mockReturnValue(new Promise((resolve) => (finish = resolve)));
  const check = ws.checkOutside();
  expect(ws.store.getState().busy).toBe(false);
  finish([]);
  await check;
});

it("moves out only pictures that neither the canvases nor undo need", async () => {
  const picture = (n: number) => ({ name: `p${n}.png`, data: new Uint8Array([0x89, 0x50, n]) });
  storage.queued.push(picture(1), picture(2), picture(3));
  const [used, removed, never] = (await ws.importReferences()).map((r) => r.file);
  const canvas = project().canvas!;
  const layer = project().state.canvases[canvas]!.layers[0]!.id;
  const place = (id: string, file: string) =>
    project().doc.editCanvas(
      canvas,
      addObject(layer, {
        type: "reference",
        id,
        file,
        width: 1,
        height: 1,
        transform: [1, 0, 0, 1, 0, 0],
        opacity: 1,
        visible: true,
        locked: false,
      }),
    );
  place("a", used!);
  place("b", removed!);
  project().doc.editCanvas(canvas, deleteObjects(["b"]));

  let cleaning = ws.cleanUpReferences();
  expect((await answer("cancel")).files).toEqual([never]);
  await cleaning;
  expect(storage.pictures.size).toBe(3);

  cleaning = ws.cleanUpReferences();
  await answer("move");
  await cleaning;
  expect([...storage.pictures.keys()]).toEqual([used, removed]);

  // Undo is gone once the project is opened again, and so is the need for the other one.
  await ws.closeProject();
  await ws.openProject(PATH);
  cleaning = ws.cleanUpReferences();
  expect((await answer("move")).files).toEqual([removed]);
  await cleaning;
  cleaning = ws.cleanUpReferences();
  expect((await answer("ok")).files).toBeUndefined();
  await cleaning;
  expect([...storage.pictures.keys()]).toEqual([used]);
});

it("moves no pictures while changes cannot be saved", async () => {
  storage.queued.push({ name: "p.png", data: new Uint8Array([0x89, 0x50]) });
  await ws.importReferences();
  project().doc.editProject(renameProject("Unsaved"));
  storage.failWith = "The disk is full.";
  await ws.cleanUpReferences();
  expect(ws.store.getState().error).toContain("nothing was moved");
  expect(storage.pictures.size).toBe(1);
});
