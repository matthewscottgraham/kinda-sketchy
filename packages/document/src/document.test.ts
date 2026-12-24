import { describe, expect, it, vi } from "vitest";
import * as edits from "./edits";
import {
  createCanvas,
  createDocument,
  createLayer,
  createProject,
  type DocumentState,
  type Reference,
  type SketchDocument,
} from "./index";
import { random, randomState, stroke } from "./testing";

/** Only what is in the project: undo also keeps deleted canvases to one side. */
const visible = ({ project, canvases }: DocumentState) => ({
  project,
  canvases: project.canvases.map((c) => canvases[c.id]),
});

const start = () => {
  const doc = createDocument(createProject("Test"));
  const [a, b] = [createCanvas(100, 100), createCanvas(200, 200)];
  doc.addCanvas(a, "A");
  doc.addCanvas(b, "B");
  return { doc, a: a.id, b: b.id, draw: (id: string, n: number) => draw(doc, id, n) };
};
const draw = (doc: SketchDocument, id: string, n: number, gesture?: string) =>
  doc.editCanvas(id, edits.addObject(doc.state.canvases[id]!.layers[0]!.id, stroke(n)), gesture);
const strokes = (doc: SketchDocument, id: string) => doc.state.canvases[id]!.layers[0]!.objects.length;

describe("reference pictures", () => {
  it("counts those shown now and those undo or redo could bring back, on any canvas", () => {
    const { doc, a, b } = start();
    const picture = (id: string): Reference => ({
      type: "reference",
      id,
      file: `${id}.png`,
      width: 1,
      height: 1,
      transform: [1, 0, 0, 1, 0, 0],
      opacity: 1,
      visible: true,
      locked: false,
    });
    const add = (canvas: string, ...ids: string[]) =>
      ids.forEach((id) =>
        doc.editCanvas(canvas, edits.addObject(doc.state.canvases[canvas]!.layers[0]!.id, picture(id))),
      );
    add(a, "deleted", "undone");
    doc.undo(a);
    doc.editCanvas(b, edits.deleteObjects([]));
    add(b, "shown");
    doc.editCanvas(a, edits.deleteObjects(["deleted"]));
    expect([...doc.referenceFiles()].sort()).toEqual(["deleted.png", "shown.png"]);
    add(b, "redo");
    doc.undo(b);
    doc.editProject(edits.deleteCanvas(b));
    expect(doc.referenceFiles()).toContain("shown.png");
    // Opened again, only what is shown counts.
    expect([...createDocument(doc.state).referenceFiles()]).toEqual(["shown.png"]);
  });
});

describe("undo", () => {
  it("returns exactly to every earlier state, and redo returns exactly to every later one", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const r = random(seed);
      const doc = createDocument(randomState(seed));
      const open = doc.state.project.canvases[0]!.id;
      const states = [visible(doc.state)];
      for (let i = 0; i < 30; i++) {
        const list = doc.state.project.canvases;
        const other = list[Math.floor(r() * list.length)]!.id;
        const choice = Math.floor(r() * 7);
        if (choice === 0) doc.addCanvas(createCanvas(10, 10), `New ${i}`);
        else if (choice === 1) doc.editProject(edits.renameCanvas(other, `Renamed ${i}`));
        else if (choice === 2) doc.editProject(edits.moveCanvas(other, Math.floor(r() * list.length)));
        else if (choice === 3 && other !== open) doc.editProject(edits.deleteCanvas(other));
        else if (choice === 4) doc.editCanvas(open, edits.addLayer(createLayer(`Layer ${i}`)));
        else draw(doc, open, 5000 + i);
        const now = visible(doc.state);
        if (JSON.stringify(now) !== JSON.stringify(states.at(-1))) states.push(now);
      }
      for (const state of states.slice(0, -1).reverse()) {
        doc.undo(open);
        expect(visible(doc.state), `seed ${seed}`).toEqual(state);
      }
      expect(doc.undoLabel(open)).toBeNull();
      for (const state of states.slice(1)) {
        doc.redo(open);
        expect(visible(doc.state)).toEqual(state);
      }
      expect(doc.redoLabel(open)).toBeNull();
    }
  });

  it("never changes a canvas that is not open", () => {
    const { doc, a, b, draw } = start();
    draw(a, 1);
    draw(b, 2);
    doc.undo(a);
    expect([strokes(doc, a), strokes(doc, b)]).toEqual([0, 1]);
  });

  it("brings a deleted canvas back with its drawing and its own undo", () => {
    const { doc, a, b, draw } = start();
    draw(b, 1);
    doc.editProject(edits.deleteCanvas(b));
    expect(doc.undoLabel(a)).toBe("Delete Canvas");
    doc.undo(a);
    expect(strokes(doc, b)).toBe(1);
    doc.undo(b);
    expect(strokes(doc, b)).toBe(0);
  });

  it("treats one drag as one step, and two drags as two", () => {
    const { doc, a } = start();
    for (const gesture of ["first", "second"])
      for (let i = 0; i < 5; i++) draw(doc, a, i + (gesture === "first" ? 0 : 10), gesture);
    doc.undo(a);
    expect(strokes(doc, a)).toBe(5);
    doc.undo(a);
    expect(strokes(doc, a)).toBe(0);
  });

  it("loses redo after a new edit in the list or the open canvas", () => {
    const { doc, a, draw } = start();
    doc.editProject(edits.renameCanvas(a, "Changed"));
    doc.undo(a);
    expect(doc.redoLabel(a)).toBe("Rename Canvas");
    draw(a, 1);
    expect(doc.redoLabel(a)).toBeNull();
  });
});

it("says nothing when an edit changes nothing", () => {
  const { doc, a } = start();
  const heard = vi.fn();
  doc.subscribe(heard);
  doc.editProject(edits.renameCanvas(a, "A"));
  expect(heard).not.toHaveBeenCalled();
});

it("refuses every change when read-only", () => {
  const doc = createDocument(randomState(1), true);
  expect(() => doc.editProject(edits.renameProject("x"))).toThrow("read-only");
  expect(() => doc.undo(null)).toThrow("read-only");
});
