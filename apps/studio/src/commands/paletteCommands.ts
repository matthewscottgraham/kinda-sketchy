// Palettes taken from and given to other apps. A palette read in is added to the project; one written out is
// offered in the format the user picks, since only this app's own JSON keeps groups and swatch names.
import { addPalette, readPalette, writePalette, type PaletteFormat } from "@kinda-sketchy/document";
import type { StoreApi } from "zustand/vanilla";
import type { Workspace } from "../project/workspace";
import type { View } from "../view";
import type { Command } from "./commands";
import { createGuards } from "./guards";

/** What each format keeps, so the choice can be made without knowing the endings. */
const FORMATS: { label: string; format: PaletteFormat; note: string }[] = [
  { label: "GIMP Palette (.gpl)", format: "gpl", note: "Read by Krita, Inkscape, Aseprite and others." },
  { label: "Plain Colours (.hex)", format: "hex", note: "One colour per line." },
  { label: "This App (.json)", format: "json", note: "Keeps the groups and the names." },
];

export function paletteCommands(workspace: Workspace, view: StoreApi<View>): Command[] {
  const { editable, project } = createGuards(workspace, view);

  /** The palette the user is looking at, which is the first one until there is a way to pick another. */
  const current = () => {
    const open = project();
    return open ? (open.state.project.palettes[0] ?? null) : null;
  };

  const bringIn = async () => {
    const open = editable();
    if (!open) return;
    const file = await workspace.importPalette();
    if (!file) return;
    try {
      const palette = readPalette(file.name, file.text);
      const count = palette.groups.reduce((n, g) => n + g.swatches.length, 0);
      if (!count) {
        workspace.store.setState({ error: `"${file.name}" holds no colours.` });
        return;
      }
      const still = editable();
      if (!still) return;
      still.doc.editProject(addPalette(palette));
    } catch (error) {
      workspace.store.setState({ error: error instanceof Error ? error.message : String(error) });
    }
  };

  const sendOut = async () => {
    const palette = current();
    if (!palette) return;
    const answer = await workspace.ask({
      title: `Export "${palette.name}"`,
      text: "Which format?",
      files: FORMATS.map((f) => `${f.label}: ${f.note}`),
      choices: [{ label: "Cancel", answer: "cancel" }, ...FORMATS.map((f) => ({ label: f.label, answer: f.format }))],
      cancel: "cancel",
    });
    const chosen = FORMATS.find((f) => f.format === answer);
    if (!chosen) return;
    const still = current();
    if (!still || still.id !== palette.id) return;
    try {
      await workspace.exportPalette(`${still.name}.${chosen.format}`, writePalette(still, chosen.format));
    } catch (error) {
      workspace.store.setState({ error: error instanceof Error ? error.message : String(error) });
    }
  };

  return [
    {
      id: "project.import-palette",
      title: "Import Palette\u2026",
      group: "File",
      isEnabled: () => !!editable(),
      run: () => void bringIn(),
    },
    {
      id: "project.export-palette",
      title: "Export Palette\u2026",
      group: "File",
      isEnabled: () => !!current(),
      run: () => void sendOut(),
    },
  ];
}
