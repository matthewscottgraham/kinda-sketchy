import { describe, expect, it, vi } from "vitest";
import { isEnabled } from "./commands";
import { exportDrawing, importDrawing, lossLine } from "./drawingCommands";
import { FAMILIES, fakeKit } from "../canvas/testing";
import { testApp } from "./testing";

const DRAWING = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50">
  <g id="body"><rect x="10" y="10" width="20" height="20" fill="#ff0000"/><circle cx="60" cy="25" r="10"/></g>
</svg>`;

/** The app with a project open, a file waiting in the picker, and the import ready to run. */
async function ready(text: string, name = "Hero", fonts = false) {
  const app = testApp(fonts ? async () => fakeKit() : undefined);
  if (fonts) for (const family of FAMILIES) app.storage.fonts.set(family.family, { styles: family.styles });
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
      <mask id="a"/><mask id="b"/><rect width="4" height="4"/></svg>`);
    const running = app.run();
    const question = await app.answer("cancel");
    expect(question.files).toEqual(["2 \u00d7 a mask (#a, #b)"]);
    await running;
    expect(app.canvasNow().layers).toHaveLength(1);
  });

  it("imports the rest when the user says so", async () => {
    const app = await ready(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">
      <mask id="a"/><rect width="4" height="4"/></svg>`);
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

describe("exporting a drawing", () => {
  const PENCIL = {
    type: "stroke" as const,
    id: "s1",
    transform: [1, 0, 0, 1, 0, 0] as [number, number, number, number, number, number],
    opacity: 1,
    visible: true,
    locked: false,
    color: "#112233",
    brush: { id: "pencil", kind: "pencil" as const, size: 6, pressure: 1, taper: 0.5, opacity: 1 },
    seed: 1,
    start: 0,
    blunt: [false, false] as [boolean, boolean],
    nodes: [
      { x: 0, y: 0, inX: 0, inY: 0, outX: 0, outY: 0, pressure: 1, width: 1 },
      { x: 30, y: 10, inX: 0, inY: 0, outX: 0, outY: 0, pressure: 1, width: 1 },
    ],
  };

  const WORDS = {
    type: "text" as const,
    id: "w1",
    transform: [1, 0, 0, 1, 10, 10] as [number, number, number, number, number, number],
    opacity: 1,
    visible: true,
    locked: false,
    text: "Hello",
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

  it("writes the canvas out under its own name, with no questions when nothing is lost", async () => {
    const app = await ready(DRAWING);
    await app.run();
    const out = exportDrawing(app.workspace, app.view, app.canvas.editing, app.canvas.fonts);
    await out();
    const [name, text] = [...app.storage.exportedDrawings][0]!;
    expect(name).toBe("Canvas 1");
    expect(text).toContain(`viewBox="0 0 1920 1080"`);
    expect(text).toContain(`inkscape:label="Hero"`);
    expect(app.workspace.store.getState().question).toBeNull();
  });

  it("asks about a pencil stroke, and writes nothing if cancelled", async () => {
    const app = await ready(DRAWING);
    const { doc, canvas } = app.project();
    doc.editCanvas(canvas!, { label: "Draw", change: (c) => void c.layers[0]!.objects.push(PENCIL) });
    const running = exportDrawing(app.workspace, app.view, app.canvas.editing, app.canvas.fonts)();
    const question = await app.answer("cancel");
    expect(question.files![0]).toMatch(/pencil stroke/);
    await running;
    expect(app.storage.exportedDrawings.size).toBe(0);
  });

  it("outlines pencil strokes when the user asks for that instead", async () => {
    const app = await ready(DRAWING);
    const { doc, canvas } = app.project();
    doc.editCanvas(canvas!, { label: "Draw", change: (c) => void c.layers[0]!.objects.push(PENCIL) });
    const running = exportDrawing(app.workspace, app.view, app.canvas.editing, app.canvas.fonts)();
    const question = await app.answer("outline");
    expect(question.choices.map((c) => c.answer)).toEqual(["cancel", "outline", "export"]);
    await running;
    expect([...app.storage.exportedDrawings.values()][0]).toContain(`id="s1"`);
  });

  it("writes text as outlines, and says so with letters on offer", async () => {
    const app = await ready(DRAWING, "Hero", true);
    const { doc, canvas } = app.project();
    doc.editCanvas(canvas!, { label: "Type", change: (c) => void c.layers[0]!.objects.push(WORDS) });
    // The font is read the first time text is drawn, so the export waits for it.
    await vi.waitFor(() => expect(app.canvas.fonts.get(WORDS.font)).toBeTruthy());
    const running = exportDrawing(app.workspace, app.view, app.canvas.editing, app.canvas.fonts)();
    const question = await app.answer("export");
    expect(question.files!.some((f) => /written as outlines/.test(f))).toBe(true);
    expect(question.choices.map((c) => c.answer)).toEqual(["cancel", "letters", "export"]);
    await running;
    const written = [...app.storage.exportedDrawings.values()][0]!;
    expect(written).not.toContain("<text");
    expect(written).toContain("<path");
  });

  it("keeps text as letters when the user asks for that instead", async () => {
    const app = await ready(DRAWING, "Hero", true);
    const { doc, canvas } = app.project();
    doc.editCanvas(canvas!, { label: "Type", change: (c) => void c.layers[0]!.objects.push(WORDS) });
    await vi.waitFor(() => expect(app.canvas.fonts.get(WORDS.font)).toBeTruthy());
    const running = exportDrawing(app.workspace, app.view, app.canvas.editing, app.canvas.fonts)();
    await app.answer("letters");
    await running;
    const written = [...app.storage.exportedDrawings.values()][0]!;
    expect(written).toContain("<text");
    expect(written).toContain("Hello");
  });

  it("writes nothing when the user closes the picker", async () => {
    const app = await ready(DRAWING);
    app.storage.cancelDrawingExport = true;
    await exportDrawing(app.workspace, app.view, app.canvas.editing, app.canvas.fonts)();
    expect(app.storage.exportedDrawings.size).toBe(0);
    expect(app.workspace.store.getState().error).toBeNull();
  });

  it("is off with no project open", () => {
    const app = testApp();
    expect(isEnabled(app.commands.get("canvas.export-svg"))).toBe(false);
  });
});
