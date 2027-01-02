// @vitest-environment jsdom
import { addRegion, createRegion } from "@kinda-sketchy/document";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { testApp } from "../commands/testing";
import { RegionsPanel } from "./RegionsPanel";

let root: Root;
let app: ReturnType<typeof testApp>;
let canvasId: string;
const project = () => app.workspace.store.getState().project!;
const canvasNow = () => project().state.canvases[canvasId]!;
const region = () => canvasNow().regions[0]!;
const label = (text: string) => [...document.querySelectorAll("label")].find((l) => l.textContent?.startsWith(text));
const input = (text: string) => label(text)!.querySelector("input")!;

const draw = async () =>
  act(async () =>
    root.render(<RegionsPanel project={project()} editing={app.canvas.editing} commands={app.commands} />),
  );

/** The place row's own fields: the picture number, then X and Y, which the region's box also has. */
const placeField = (n: number) => [...label("Place")!.parentElement!.querySelectorAll("input")][n]!;

const set = async (n: number, value: number) =>
  act(async () => {
    const field = placeField(n);
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(field, String(value));
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  app = testApp();
  await app.workspace.newProject();
  canvasId = project().canvas!;
  project().doc.editCanvas(canvasId, addRegion(createRegion("Hero", { x: 0, y: 0, width: 10, height: 10 })));
  app.canvas.editing.selectRegion(region().id);
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await draw();
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
});

it("pins a region to a place in a packed picture, and lets the packer choose again", async () => {
  expect(input("Place").checked).toBe(false);
  expect(label("Pic")).toBeUndefined();
  await act(async () => input("Place").click());
  expect(region().place).toEqual({ page: 1, x: 0, y: 0 });
  await draw();
  await set(1, 2);
  await draw();
  await set(2, 64);
  await draw();
  await set(3, 32);
  expect(region().place).toEqual({ page: 2, x: 64, y: 32 });
  await draw();
  await act(async () => input("Place").click());
  expect(region().place).toBeUndefined();
});

it("says what a place is, only while one is set", async () => {
  expect(document.body.textContent).not.toContain("in that picture's own pixels");
  await act(async () => input("Place").click());
  await draw();
  expect(document.body.textContent).toContain("in that picture's own pixels");
});

it("leaves the fields alone while the project can only be looked at", async () => {
  app.workspace.store.setState({ project: { ...project(), readOnly: "Somebody else has it open." } });
  await draw();
  expect(input("Place").disabled).toBe(true);
});
