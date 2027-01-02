// @vitest-environment jsdom
import { addObject, type Rectangle } from "@kinda-sketchy/document";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { testApp } from "../commands/testing";
import { AppearanceFields } from "./AppearanceFields";

let root: Root;
let app: ReturnType<typeof testApp>;
let canvasId: string;
const project = () => app.workspace.store.getState().project!;
const canvasNow = () => project().state.canvases[canvasId]!;
const objectNow = () => canvasNow().layers[0]!.objects[0] as Rectangle;
const select = (label: string) => document.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;

const draw = async (selection: string[]) =>
  act(async () =>
    root.render(
      <AppearanceFields
        project={project()}
        canvas={canvasNow()}
        selection={selection}
        layerId={canvasNow().layers[0]!.id}
      />,
    ),
  );

const choose = async (label: string, value: string, selection: string[]) => {
  await act(async () => {
    const el = select(label);
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
    setter.call(el, value);
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await draw(selection);
};

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  app = testApp();
  await app.workspace.newProject();
  canvasId = project().canvas!;
  project().doc.editCanvas(
    canvasId,
    addObject(canvasNow().layers[0]!.id, {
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
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await draw(["r1"]);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
});

it("makes an object a mask and lets it go again", async () => {
  expect(select("Mask").value).toBe("");
  await choose("Mask", "luminance", ["r1"]);
  expect(objectNow().mask).toBe("luminance");
  await choose("Mask", "", ["r1"]);
  expect(objectNow().mask).toBeUndefined();
});

it("masks the layer when nothing is selected", async () => {
  await draw([]);
  await choose("Mask", "alpha", []);
  expect(canvasNow().layers[0]!.mask).toBe("alpha");
  expect(objectNow().mask).toBeUndefined();
});
