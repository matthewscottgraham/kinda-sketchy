// Commands for sequences and their frames, which the timeline and the Frame menu share. See decision 0006.
import {
  deleteFrame,
  duplicateFrame,
  moveFrame,
  newFrame,
  newSequence,
  nextSequenceName,
  type Canvas,
  type Edit,
  type Id,
  type Sequence,
} from "@kinda-sketchy/document";
import { isEmpty } from "@kinda-sketchy/geometry";
import type { StoreApi } from "zustand/vanilla";
import type { Editing } from "../canvas/editing";
import type { CanvasPreferences } from "../canvas/preferences";
import { sequenceRegions, startSequence } from "../canvas/sequences";
import type { Workspace } from "../project/workspace";
import type { View } from "../view";
import { createCanvasFocus } from "./canvasFocus";
import type { Command } from "./commands";
import { selectionBounds } from "./regionCommands";

export function frameCommands(
  workspace: Workspace,
  view: StoreApi<View>,
  editing: Editing,
  preferences: StoreApi<CanvasPreferences>,
): Command[] {
  const { focused, editableFocus, edit } = createCanvasFocus(workspace, view, editing);

  /** The sequence open in the focused pane's timeline, and where its shown frame is. */
  const open = (editable = true) => {
    const f = editable ? editableFocus() : focused();
    const shown = editing.current().frame;
    const sequence = f && shown ? f.canvas.sequences.find((s) => s.id === shown.sequence) : undefined;
    const at = sequence ? sequence.frames.findIndex((x) => x.id === shown!.frame) : -1;
    return f && sequence && at >= 0 ? { f, sequence, at, frame: sequence.frames[at]! } : null;
  };
  const show = (index: number, sequence: Id, frame: Id) => {
    editing.setPlaying(false);
    editing.showFrame(index, { sequence, frame });
    preferences.setState({ timeline: true });
  };
  /** Makes a change that adds a frame, then shows that frame. */
  const addFrame = (make: (c: Canvas, s: Sequence, frame: Id) => { edit: Edit<Canvas>; frame: Id }) => () => {
    const o = open()!;
    const made = make(o.f.canvas, o.sequence, o.frame.id);
    edit(made.edit);
    show(o.f.index, o.sequence.id, made.frame);
  };
  const step = (by: number) => () => {
    const o = open(false)!;
    const n = o.sequence.frames.length;
    const next = o.sequence.loop ? (o.at + by + n) % n : Math.min(Math.max(o.at + by, 0), n - 1);
    editing.setPlaying(false);
    editing.showFrame(o.f.index, { sequence: o.sequence.id, frame: o.sequence.frames[next]!.id });
  };

  return [
    {
      id: "frame.new-sequence",
      title: "New Sequence",
      group: "Frame",
      isEnabled: () => !!editableFocus(),
      run: () => {
        const f = editableFocus()!;
        const picked = f.canvas.regions.find((r) => r.id === editing.current().region);
        const bounds = selectionBounds(f.canvas, f.selection);
        // The selection's box, or the picked region's, or the whole canvas.
        const box = !isEmpty(bounds)
          ? bounds
          : (picked ?? { x: 0, y: 0, width: f.canvas.width, height: f.canvas.height });
        const made = newSequence(nextSequenceName(f.canvas), box, f.selection);
        edit(made.edit);
        show(f.index, made.sequence.id, made.sequence.frames[0]!.id);
      },
    },
    {
      id: "frame.sequence-from-regions",
      title: "New Sequence from Regions",
      group: "Frame",
      isEnabled: () => !!editableFocus()?.canvas.regions.some((r) => r.include),
      run: () => {
        const f = editableFocus()!;
        const regions = sequenceRegions(f.canvas);
        // Without tags there is nothing to choose between.
        if (regions.some((r) => r.tags.length)) return view.setState({ dialog: "sequence-from-regions" });
        startSequence(
          { project: f.open, editing, preferences },
          f.canvas,
          regions.map((r) => r.id),
        );
      },
    },
    {
      id: "frame.new",
      title: "New Frame",
      group: "Frame",
      isEnabled: () => open() !== null,
      run: addFrame((c, s, frame) => newFrame(c, s.id, frame)),
    },
    {
      id: "frame.duplicate",
      title: "Duplicate Frame",
      group: "Frame",
      isEnabled: () => open() !== null,
      run: addFrame((c, s, frame) => duplicateFrame(c, s.id, frame)),
    },
    {
      id: "frame.delete",
      title: "Delete Frame",
      group: "Frame",
      isEnabled: () => open() !== null,
      run: () => {
        const o = open()!;
        // The frame that takes its place stays shown, or the one before at the end.
        const next = o.sequence.frames[o.at + 1] ?? o.sequence.frames[o.at - 1];
        edit(deleteFrame(o.sequence.id, o.frame.id));
        editing.showFrame(o.f.index, next ? { sequence: o.sequence.id, frame: next.id } : null);
      },
    },
    {
      id: "frame.earlier",
      title: "Move Frame Earlier",
      group: "Frame",
      shortcut: "Alt+ArrowLeft",
      isEnabled: () => (open()?.at ?? 0) > 0,
      run: () => {
        const o = open()!;
        edit(moveFrame(o.sequence.id, o.frame.id, o.at - 1));
      },
    },
    {
      id: "frame.later",
      title: "Move Frame Later",
      group: "Frame",
      shortcut: "Alt+ArrowRight",
      isEnabled: () => {
        const o = open();
        return !!o && o.at < o.sequence.frames.length - 1;
      },
      run: () => {
        const o = open()!;
        edit(moveFrame(o.sequence.id, o.frame.id, o.at + 1));
      },
    },
    {
      id: "frame.previous",
      title: "Previous Frame",
      group: "Frame",
      shortcut: ",",
      repeats: true,
      isEnabled: () => (open(false)?.sequence.frames.length ?? 0) > 1,
      run: step(-1),
    },
    {
      id: "frame.next",
      title: "Next Frame",
      group: "Frame",
      shortcut: ".",
      repeats: true,
      isEnabled: () => (open(false)?.sequence.frames.length ?? 0) > 1,
      run: step(1),
    },
    {
      id: "frame.play",
      title: "Play",
      group: "Frame",
      shortcut: "Enter",
      isEnabled: () => (open(false)?.sequence.frames.length ?? 0) > 0,
      isChecked: () => editing.store.getState().playing,
      run: () => {
        editing.setPlaying(!editing.store.getState().playing);
        preferences.setState({ timeline: true });
      },
    },
    {
      id: "view.onion",
      title: "Onion Skin",
      group: "View",
      shortcut: "Shift+O",
      isChecked: () => editing.store.getState().onion.on,
      run: () => editing.setOnion({ on: !editing.store.getState().onion.on }),
    },
    {
      id: "view.timeline",
      title: "Show Timeline",
      group: "View",
      isChecked: () => preferences.getState().timeline,
      run: () => preferences.setState((s) => ({ timeline: !s.timeline })),
    },
  ];
}
