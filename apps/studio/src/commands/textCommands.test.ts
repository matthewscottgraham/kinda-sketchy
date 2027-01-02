import { describe, expect, it, vi } from "vitest";
import { FAMILIES, fakeKit } from "../canvas/testing";
import { isEnabled } from "./commands";
import { testApp } from "./testing";

const WORDS = {
  type: "text" as const,
  id: "w1",
  transform: [1, 0, 0, 1, 10, 10] as [number, number, number, number, number, number],
  opacity: 1,
  visible: true,
  locked: false,
  text: "ab",
  font: { family: "Helvetica", weight: 400, italic: false },
  size: 20,
  lineHeight: 1.2,
  letterSpacing: 0,
  align: "left" as const,
  width: 100,
  height: 24,
  fill: "#000000",
  stroke: null as string | null,
  strokeWidth: 1,
};

/** The app with one text box on the canvas, its font read, and the box selected. */
async function ready() {
  const app = testApp(async () => fakeKit());
  for (const family of FAMILIES) app.storage.fonts.set(family.family, { styles: family.styles });
  await app.workspace.newProject();
  const open = app.workspace.store.getState().project!;
  const canvas = open.canvas!;
  open.doc.editCanvas(canvas, { label: "Type", change: (c) => void c.layers[0]!.objects.push(WORDS) });
  app.canvas.editing.select([WORDS.id]);
  await vi.waitFor(() => expect(app.canvas.fonts.get(WORDS.font)).toBeTruthy());
  const canvasNow = () => app.workspace.store.getState().project!.state.canvases[canvas]!;
  return { ...app, canvas: { ...app.canvas }, canvasNow, canvasId: canvas };
}

describe("convert to outlines", () => {
  it("is offered only while a text box is selected", async () => {
    const app = await ready();
    expect(isEnabled(app.commands.get("text.outline"))).toBe(true);
    app.canvas.editing.select([]);
    expect(isEnabled(app.commands.get("text.outline"))).toBe(false);
  });

  it("puts a group of paths in place of the words", async () => {
    const app = await ready();
    app.commands.run("text.outline");
    await vi.waitFor(() => expect(app.canvasNow().layers[0]!.objects[0]!.type).toBe("group"));
    const group = app.canvasNow().layers[0]!.objects[0]!;
    expect(group.type === "group" && group.children).toHaveLength(2);
    expect(app.canvas.editing.current().selection).toEqual([WORDS.id]);
  });

  it("is one undo step, and typing comes back with it", async () => {
    const app = await ready();
    app.commands.run("text.outline");
    await vi.waitFor(() => expect(app.canvasNow().layers[0]!.objects[0]!.type).toBe("group"));
    const { doc } = app.workspace.store.getState().project!;
    expect(doc.undoLabel(app.canvasId)).toBe("Convert to Outlines");
    doc.undo(app.canvasId);
    expect(app.canvasNow().layers[0]).toMatchObject({ objects: [{ type: "text", text: "ab" }] });
  });

  it("says so rather than making nothing when the font has not loaded", async () => {
    const app = testApp();
    await app.workspace.newProject();
    const open = app.workspace.store.getState().project!;
    open.doc.editCanvas(open.canvas!, { label: "Type", change: (c) => void c.layers[0]!.objects.push(WORDS) });
    app.canvas.editing.select([WORDS.id]);
    app.commands.run("text.outline");
    await vi.waitFor(() => expect(app.workspace.store.getState().error).toMatch(/no outlines/));
    const now = app.workspace.store.getState().project!;
    expect(now.state.canvases[now.canvas!]!.layers[0]!.objects[0]!.type).toBe("text");
  });
});
