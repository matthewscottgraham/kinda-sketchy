import { describe, expect, it, vi } from "vitest";
import { isEnabled } from "./commands";
import { importDrawing, lossLine } from "./drawingCommands";
import { testApp } from "./testing";

const DRAWING = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50">
  <g id="body"><rect x="10" y="10" width="20" height="20" fill="#ff0000"/><circle cx="60" cy="25" r="10"/></g>
</svg>`;

/** The app with a project open, a file waiting in the picker, and the import ready to run. */
async function ready(text: string, name = "Hero") {
  const app = testApp();
  await app.workspace.newProject();
  app.storage.queuedDrawing = { name, text };
  const run = importDrawing(app.workspace, app.view, app.canvas.editing);
  const project = () => app.workspace.store.getState().project!;
  return {
    ...app,
    run,
    project,
    canvasNow: () => project().state.canvases[project().canvas!]!,
    error: () => app.workspace.store.getState().error,
    /** Answers the loss report once it is up. */
    async answer(choice: string) {
      await vi.waitFor(() => expect(app.workspace.store.getState().question).not.toBeNull());
      const { question } = app.workspace.store.getState();
      app.workspace.answer(choice);
      return question!;
    },
  };
}

describe("importing a drawing", () => {
  it("puts it on a layer named after the file, selected and ready to draw on", async () => {
    const app = await ready(DRAWING);
    await app.run();
    const canvas = app.canvasNow();
    expect(canvas.layers.map((l) => l.name)).toEqual(["Layer 1", "Hero"]);
    const [group] = canvas.layers[1]!.objects;
    expect(group).toMatchObject({ type: "group", extra: { svgId: "body" } });
    expect(app.canvas.editing.current().selection).toEqual([group!.id]);
    expect(app.canvas.editing.layerOf(canvas)).toBe(canvas.layers[1]!.id);
    expect(app.error()).toBeNull();
  });

  it("is one step in the undo list", async () => {
    const app = await ready(DRAWING);
    await app.run();
    const { doc } = app.project();
    const open = app.project().canvas;
    expect(doc.undoLabel(open)).toBe("Import SVG");
    doc.undo(open);
    expect(app.canvasNow().layers).toHaveLength(1);
  });

  it("asks before importing a file with something missing, and imports nothing if cancelled", async () => {
    const app = await ready(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">
      <text id="a">one</text><text id="b">two</text><rect width="4" height="4"/></svg>`);
    const running = app.run();
    const question = await app.answer("cancel");
    expect(question.files).toEqual(["2 \u00d7 text (#a, #b)"]);
    await running;
    expect(app.canvasNow().layers).toHaveLength(1);
  });

  it("imports the rest when the user says so", async () => {
    const app = await ready(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">
      <text id="a">one</text><rect width="4" height="4"/></svg>`);
    const running = app.run();
    await app.answer("import");
    await running;
    expect(app.canvasNow().layers[1]!.objects).toHaveLength(1);
  });

  it("says so when the file holds nothing it can draw", async () => {
    const app = await ready(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>`);
    await app.run();
    expect(app.error()).toMatch(/holds nothing/);
    expect(app.canvasNow().layers).toHaveLength(1);
  });

  it("reports a file that is not a drawing rather than throwing", async () => {
    const app = await ready("<html><body/></html>");
    await app.run();
    expect(app.error()).toMatch(/not <svg>/);
  });

  it("does nothing when the user closes the picker", async () => {
    const app = await ready(DRAWING);
    app.storage.queuedDrawing = null;
    await app.run();
    expect(app.error()).toBeNull();
    expect(app.canvasNow().layers).toHaveLength(1);
  });

  it("is off with no project open", () => {
    const app = testApp();
    expect(isEnabled(app.commands.get("canvas.import-svg"))).toBe(false);
  });
});

describe("the loss report", () => {
  it("counts each kind and names where it happened", () => {
    expect(lossLine({ what: "text", count: 1, ids: ["title"] })).toBe("1 \u00d7 text (#title)");
    expect(lossLine({ what: "a mask", count: 9, ids: [] })).toBe("9 \u00d7 a mask");
    expect(lossLine({ what: "a filter", count: 7, ids: ["a", "b"] })).toBe("7 \u00d7 a filter (#a, #b, and more)");
  });
});
