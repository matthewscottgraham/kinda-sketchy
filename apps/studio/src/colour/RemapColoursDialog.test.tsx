// @vitest-environment jsdom
import { addObject, addPalette, type Canvas } from "@kinda-sketchy/document";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { testApp } from "../commands/testing";
import { RemapColoursDialog } from "./RemapColoursDialog";

let root: Root;
let app: ReturnType<typeof testApp>;
let canvasId: string;
let closed = 0;
const project = () => app.workspace.store.getState().project!;
const canvasNow = () => project().state.canvases[canvasId]! as Canvas;
const fills = () => canvasNow().layers[0]!.objects.map((o) => (o as { fill: string }).fill);

const button = (label: string) =>
  [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === label);
const field = (label: string) => document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);

const draw = async () =>
  act(async () =>
    root.render(
      <RemapColoursDialog
        project={project()}
        canvas={canvasNow()}
        editing={app.canvas.editing}
        onClose={() => closed++}
      />,
    ),
  );

const pick = async (label: string, colour: string) => {
  await act(async () => {
    const el = field(label)!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(el, colour);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await draw();
};

const rect = (id: string, fill: string) => ({
  type: "rect" as const,
  id,
  transform: [1, 0, 0, 1, 0, 0] as [number, number, number, number, number, number],
  opacity: 1,
  visible: true,
  locked: false,
  width: 10,
  height: 10,
  radius: 0,
  fill,
  stroke: null,
  strokeWidth: 1,
});

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  closed = 0;
  app = testApp();
  await app.workspace.newProject();
  canvasId = project().canvas!;
  const layer = canvasNow().layers[0]!.id;
  project().doc.editCanvas(canvasId, addObject(layer, rect("a", "#ff0000")));
  project().doc.editCanvas(canvasId, addObject(layer, rect("b", "#ff0000")));
  project().doc.editCanvas(canvasId, addObject(layer, rect("c", "#00ff00")));
  project().doc.editProject(
    addPalette({
      id: "p1",
      name: "Flat",
      groups: [
        {
          id: "g1",
          name: "All",
          swatches: [{ colour: "#cc0000" }, { colour: "#00cc00" }, { colour: "#0000cc" }],
        },
      ],
    }),
  );
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await draw();
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
});

it("lists the canvas's colours with their counts, most used first", () => {
  const rows = [...document.querySelectorAll(".remap-row")].map((r) => r.textContent);
  expect(rows[0]).toContain("#ff0000");
  expect(rows[0]).toContain("2 uses");
  expect(rows[1]).toContain("#00ff00");
  expect(rows[1]).toContain("1 use");
});

it("changes nothing until it is accepted, then changes every use at once", async () => {
  expect(button("Change 0 Colours")).toBeTruthy();
  await pick("New colour for #ff0000", "#0000ff");
  expect(fills()).toEqual(["#ff0000", "#ff0000", "#00ff00"]);
  await act(async () => button("Change 1 Colour")!.click());
  expect(fills()).toEqual(["#0000ff", "#0000ff", "#00ff00"]);
  expect(closed).toBe(1);
});

it("can put a colour back before accepting", async () => {
  await pick("New colour for #ff0000", "#0000ff");
  await act(async () => button("Keep #ff0000")!.click());
  await draw();
  expect(button("Change 0 Colours")).toBeTruthy();
});

it("maps every colour onto the nearest swatch of a palette", async () => {
  const swatches = project().state.project.palettes[0]!.groups.flatMap((g) =>
    g.swatches.map((s) => s.colour.toLowerCase()),
  );
  expect(swatches.length).toBeGreaterThan(1);
  await act(async () => button("Map to Palette")!.click());
  await draw();
  const accept = [...document.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Change"))!;
  await act(async () => accept.click());
  for (const fill of fills()) expect(swatches).toContain(fill);
});
