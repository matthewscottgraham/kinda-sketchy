// @vitest-environment jsdom
import { addObject, type Rectangle } from "@kinda-sketchy/document";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { testApp } from "../commands/testing";
import { EffectsPanel } from "./EffectsPanel";

let root: Root;
let app: ReturnType<typeof testApp>;
let canvasId: string;
const project = () => app.workspace.store.getState().project!;
const canvasNow = () => project().state.canvases[canvasId]!;
const objectNow = () => canvasNow().layers[0]!.objects[0] as Rectangle;
const effects = () => objectNow().effects ?? [];

const button = (label: string) =>
  [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent) === label);
const field = (label: string) => document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);

const draw = async () =>
  act(async () => root.render(<EffectsPanel project={project()} editing={app.canvas.editing} />));

const click = async (label: string) => {
  await act(async () => button(label)!.click());
  await draw();
};

const type = async (label: string, value: number) => {
  await act(async () => {
    const el = field(label)!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(el, String(value));
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await draw();
};

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  app = testApp();
  await app.workspace.newProject();
  canvasId = project().canvas!;
  const layer = canvasNow().layers[0]!.id;
  project().doc.editCanvas(
    canvasId,
    addObject(layer, {
      type: "rect",
      id: "r1",
      transform: [1, 0, 0, 1, 0, 0],
      opacity: 1,
      visible: true,
      locked: false,
      width: 10,
      height: 10,
      radius: 0,
      fill: "#ff0000",
      stroke: null,
      strokeWidth: 1,
    }),
  );
  app.canvas.editing.select(["r1"]);
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await draw();
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
});

it("adds an effect, changes it, and takes it away again", async () => {
  expect(document.body.textContent).toContain("No effects on this object");
  await click("Add an effect");
  await click("Blur");
  expect(effects().map((e) => e.kind)).toEqual(["blur"]);
  await type("Radius", 20);
  expect(effects()[0]).toMatchObject({ kind: "blur", radius: 20, on: true });
  await act(async () => field("Blur on")!.click());
  await draw();
  expect(effects()[0]!.on).toBe(false);
  await click("Delete Blur");
  expect(objectNow().effects).toBeUndefined();
});

it("holds a number inside what the field allows", async () => {
  await click("Add an effect");
  await click("Blur");
  await type("Radius", 5000);
  expect(effects()[0]).toMatchObject({ radius: 200 });
  await type("Radius", -4);
  expect(effects()[0]).toMatchObject({ radius: 0 });
});

it("puts the effects in the order they are drawn, and moves them", async () => {
  await click("Add an effect");
  await click("Outline");
  await click("Add an effect");
  await click("Glow");
  expect(effects().map((e) => e.kind)).toEqual(["outline", "glow"]);
  await click("Move Glow up");
  expect(effects().map((e) => e.kind)).toEqual(["glow", "outline"]);
  await click("Move Glow down");
  expect(effects().map((e) => e.kind)).toEqual(["outline", "glow"]);
});

it("works on the layer when nothing is selected", async () => {
  app.canvas.editing.select([]);
  await draw();
  expect(document.body.textContent).toContain("No effects on this layer");
  await click("Add an effect");
  await click("Adjust Colour");
  expect(canvasNow().layers[0]!.effects?.[0]).toMatchObject({ kind: "adjust", saturation: 0 });
  await type("Saturation", -50);
  expect(canvasNow().layers[0]!.effects?.[0]).toMatchObject({ saturation: -0.5 });
  expect(objectNow().effects).toBeUndefined();
});
