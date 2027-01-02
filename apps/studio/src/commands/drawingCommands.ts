import { PENCIL_LEFT_OUT, readSvg, writeSvg, type Loss } from "@kinda-sketchy/svg";
import type { StoreApi } from "zustand/vanilla";
import { placeDrawing } from "../canvas/drawings";
import type { FontLibrary } from "../canvas/fonts";
import { canvasWithOutlinedText } from "../canvas/outlines";
import type { Editing } from "../canvas/editing";
import type { Workspace } from "../project/workspace";
import type { View } from "../view";
import { createCanvasFocus } from "./canvasFocus";
import type { Command } from "./commands";

/** One line of the loss report. Counts are shown so a file with hundreds of one thing reads as one line. */
export const lossLine = (loss: Loss) => {
  const where = loss.ids.length
    ? ` (${loss.ids.map((id) => `#${id}`).join(", ")}${loss.count > loss.ids.length ? ", and more" : ""})`
    : "";
  return `${loss.count} \u00d7 ${loss.what}${where}`;
};

/** Asks for an SVG file and puts what it holds on a layer of its own, selected, after saying what did not survive. */
export function importDrawing(workspace: Workspace, view: StoreApi<View>, editing: Editing) {
  const { editableFocus, edit } = createCanvasFocus(workspace, view, editing);
  return async () => {
    const before = editableFocus();
    if (!before) return;
    const file = await workspace.importDrawing();
    if (!file) return;
    try {
      const drawing = readSvg(file.text);
      if (!drawing.objects.length && !drawing.losses.length) {
        workspace.store.setState({ error: `"${file.name}" holds nothing this app can draw.` });
        return;
      }
      if (drawing.losses.length) {
        const answer = await workspace.ask({
          title: "Some of this drawing did not come across",
          text: `Everything else from "${file.name}" is ready to go on a layer of its own.`,
          files: drawing.losses.map(lossLine),
          choices: [
            { label: "Cancel", answer: "cancel" },
            { label: "Import the Rest", answer: "import", primary: true },
          ],
          cancel: "cancel",
        });
        if (answer !== "import") return;
      }
      const focus = editableFocus();
      // The user may have closed the project or changed canvas while the dialog was up.
      if (!focus || focus.canvas.id !== before.canvas.id) return;
      if (!drawing.objects.length) return;
      const { edit: place, ids, layer } = placeDrawing(focus.canvas, file.name, drawing);
      edit(place);
      // New artwork goes on the layer that just arrived, which is what the user is looking at.
      editing.setLayer(focus.canvas.id, layer);
      editing.select(ids);
    } catch (error) {
      workspace.store.setState({ error: error instanceof Error ? error.message : String(error) });
    }
  };
}

/** Writes the canvas on screen as an SVG file, after saying what cannot go into one. */
export function exportDrawing(workspace: Workspace, view: StoreApi<View>, editing: Editing, fonts: FontLibrary) {
  const { focused } = createCanvasFocus(workspace, view, editing);
  return async () => {
    const focus = focused();
    if (!focus) return;
    const name = focus.open.state.project.canvases.find((c) => c.id === focus.canvas.id)?.name ?? "Canvas";
    try {
      // Text goes out as outlines, so the words keep their shape for a reader without the font. The report
      // says so and offers letters instead, which stay editable in another drawing app.
      const outlined = await canvasWithOutlinedText(fonts, workspace.fonts.glyphOutlines, focus.canvas);
      let written = writeSvg(outlined.canvas);
      const losses = [
        ...(outlined.outlined
          ? [{ what: "text, written as outlines so its shape cannot change", count: outlined.outlined, ids: [] }]
          : []),
        ...written.losses,
      ];
      if (losses.length) {
        const pencil = written.losses.some((l) => l.what === PENCIL_LEFT_OUT);
        const answer = await workspace.ask({
          title: "Some of this canvas cannot go into an SVG file",
          text: `Everything else goes into "${name}.svg".`,
          files: losses.map(lossLine),
          choices: [
            { label: "Cancel", answer: "cancel" },
            ...(pencil ? [{ label: "Outline Pencil Strokes", answer: "outline" }] : []),
            ...(outlined.outlined ? [{ label: "Keep Text as Letters", answer: "letters" }] : []),
            { label: "Export", answer: "export", primary: true },
          ],
          cancel: "cancel",
        });
        if (answer !== "export" && answer !== "outline" && answer !== "letters") return;
        // Outlining gives the shape of the line in place of its grain, which is the closest SVG can come.
        if (answer === "outline") written = writeSvg(outlined.canvas, { outlineTextured: true });
        if (answer === "letters") written = writeSvg(focus.canvas);
      }
      await workspace.exportDrawing(name, written.text);
    } catch (error) {
      workspace.store.setState({ error: error instanceof Error ? error.message : String(error) });
    }
  };
}

export function drawingCommands(
  workspace: Workspace,
  view: StoreApi<View>,
  editing: Editing,
  fonts: FontLibrary,
): Command[] {
  const { editableFocus, focused } = createCanvasFocus(workspace, view, editing);
  const bringIn = importDrawing(workspace, view, editing);
  const sendOut = exportDrawing(workspace, view, editing, fonts);
  return [
    {
      id: "canvas.import-svg",
      title: "Import SVG…",
      group: "Canvas",
      isEnabled: () => editableFocus() !== null,
      run: () => void bringIn(),
    },
    {
      id: "canvas.export-svg",
      title: "Export SVG…",
      group: "Canvas",
      isEnabled: () => focused() !== null,
      run: () => void sendOut(),
    },
  ];
}
