import { addObject, type Canvas } from "@kinda-sketchy/document";
import { describe, expect, it } from "vitest";
import { testApp } from "./testing";

/** The app with a project open and one line drawn at the angle given, selected. */
async function ready(angle: number, length = 100) {
  const app = testApp();
  await app.workspace.newProject();
  const project = () => app.workspace.store.getState().project!;
  const canvasId = project().canvas!;
  const canvasNow = () => project().state.canvases[canvasId]! as Canvas;
  const radians = (angle * Math.PI) / 180;
  project().doc.editCanvas(
    canvasId,
    addObject(canvasNow().layers[0]!.id, {
      type: "line",
      id: "l1",
      transform: [1, 0, 0, 1, 100, 100],
      opacity: 1,
      visible: true,
      locked: false,
      x1: 0,
      y1: 0,
      x2: Math.cos(radians) * length,
      y2: Math.sin(radians) * length,
      stroke: "#000000",
      strokeWidth: 2,
    }),
  );
  app.canvas.editing.select(["l1"]);
  return { ...app, canvasNow, guides: () => canvasNow().guides };
}

describe("a guide from the selection", () => {
  it("runs down the canvas at the angle of a steep line", async () => {
    // A line 70 degrees below across leans 20 degrees from straight down, and down and to the right is
    // anticlockwise from down, so the angle is negative. A guide measures clockwise, as Rotate does.
    const app = await ready(70);
    app.commands.run("view.guide-from-selection");
    const [guide] = app.guides();
    expect(guide).toMatchObject({ axis: "x", angle: -20 });
  });

  it("runs across the canvas at the angle of a shallow line", async () => {
    const app = await ready(20);
    app.commands.run("view.guide-from-selection");
    expect(app.guides()[0]).toMatchObject({ axis: "y", angle: 20 });
  });

  it("leaves the angle out for a line that is already straight", async () => {
    const app = await ready(90);
    app.commands.run("view.guide-from-selection");
    const [guide] = app.guides();
    expect(guide!.axis).toBe("x");
    expect(guide!.angle).toBeUndefined();
  });

  it("passes through the middle of what is selected", async () => {
    const app = await ready(90, 200);
    app.commands.run("view.guide-from-selection");
    // The line runs from (100, 100) down to (100, 300), so a guide down it crosses the top edge at 100.
    expect(app.guides()[0]!.at).toBe(100);
  });

  it("is offered only when something is selected", async () => {
    const app = await ready(45);
    app.canvas.editing.select([]);
    expect(app.commands.get("view.guide-from-selection").isEnabled?.()).toBe(false);
  });
});
