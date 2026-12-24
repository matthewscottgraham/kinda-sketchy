// Starting a sequence from regions already on the canvas, for the command and its dialog.
import { newSequenceFromRegions, nextSequenceName, type Canvas, type Id, type Region } from "@kinda-sketchy/document";
import type { StoreApi } from "zustand/vanilla";
import type { OpenProject } from "../project/workspace";
import type { Editing } from "./editing";
import type { CanvasPreferences } from "./preferences";

/** The regions a sequence can be made from. */
export const sequenceRegions = (canvas: Canvas): Region[] => canvas.regions.filter((r) => r.include);

/** Makes a sequence with a frame for each region, and opens it in the timeline of the focused pane. */
export function startSequence(
  {
    project,
    editing,
    preferences,
  }: { project: OpenProject; editing: Editing; preferences: StoreApi<CanvasPreferences> },
  canvas: Canvas,
  regions: readonly Id[],
) {
  const { edit, sequence } = newSequenceFromRegions(nextSequenceName(canvas), regions);
  project.doc.editCanvas(canvas.id, edit);
  editing.setPlaying(false);
  editing.showFrame(editing.store.getState().focused, { sequence: sequence.id, frame: sequence.frames[0]!.id });
  preferences.setState({ timeline: true });
}
