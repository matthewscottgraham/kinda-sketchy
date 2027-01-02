// @vitest-environment jsdom
import type { Reference } from "@kinda-sketchy/document";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { testApp } from "../commands/testing";
import { SliceSheetDialog } from "./SliceSheetDialog";

const SHEET: Reference = {
  type: "reference",
  id: "ref",
  name: "Walk",
  transform: [1, 0, 0, 1, 0, 0],
  opacity: 1,
  visible: true,
  locked: false,
  file: "walk.png",
  width: 400,
  height: 200,
};

let root: Root;
let app: ReturnType<typeof testApp>;
let canvasId: string;
const project = () => app.workspace.store.getState().project!;
const canvasNow = () => project().state.canvases[canvasId]!;
const field = (label: string) =>
  [...document.querySelectorAll("label")].find((l) => l.textContent?.startsWith(label))!.querySelector("input")!;
const button = (name: string) => [...document.querySelectorAll("button")].find((b) => b.textContent === name)!;
const type = (label: string, value: string) =>
  act(async () => {
    const input = field(label);
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

const show = async (selection: string[]) => {
  app.canvas.editing.select(selection);
  await act(async () =>
    root.render(
      <SliceSheetDialog
        project={project()}
        canvas={canvasNow()}
        editing={app.canvas.editing}
        onClose={() => app.view.setState({ dialog: null })}
      />,
    ),
  );
};

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  app = testApp();
  await app.workspace.newProject();
  canvasId = project().canvas!;
  project().doc.editCanvas(canvasId, {
    label: "Add",
    change: (c) => void c.layers[0]!.objects.push({ ...SHEET, transform: [1, 0, 0, 1, 0, 0] }),
  });
  app.view.setState({ dialog: "slice-sheet" });
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
});

it("says what the grid will make, and slices on the button", async () => {
  await show(["ref"]);
  await type("Columns", "4");
  await type("Rows", "2");
  expect(document.body.textContent).toContain("8 regions from “Walk”, each 100 by 100 pixels");
  await act(async () => button("Slice").click());
  expect(canvasNow().regions.map((r) => r.name)).toEqual([
    "Walk 1",
    "Walk 2",
    "Walk 3",
    "Walk 4",
    "Walk 5",
    "Walk 6",
    "Walk 7",
    "Walk 8",
  ]);
  // The dialog closes itself, picks the first region and leaves the region tool ready to adjust it.
  expect(app.view.getState().dialog).toBeNull();
  expect(app.canvas.editing.current().region).toBe(canvasNow().regions[0]!.id);
  expect(app.canvas.editing.store.getState().tool).toBe("region");
});

it("refuses a grid that leaves no room, and marks what was typed", async () => {
  await show(["ref"]);
  await type("Margin", "500");
  expect(document.body.textContent).toContain("leaves no room");
  expect(button("Slice").disabled).toBe(true);
  await type("Margin", "x");
  expect(field("Margin").getAttribute("aria-invalid")).toBe("true");
  expect(button("Slice").disabled).toBe(true);
  await type("Margin", "0");
  expect(button("Slice").disabled).toBe(false);
});

it("asks for a sheet when none is picked", async () => {
  await show([]);
  expect(document.body.textContent).toContain("Select one reference picture to slice");
  expect(button("Slice").disabled).toBe(true);
  expect(canvasNow().regions).toEqual([]);
});

it("adds nothing while the project can only be looked at", async () => {
  app.workspace.store.setState({ project: { ...project(), readOnly: "Somebody else has it open." } });
  await show(["ref"]);
  expect(button("Slice").disabled).toBe(true);
});
