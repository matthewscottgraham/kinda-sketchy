// What the user is doing to the open project: the tool, the style for new shapes, and what the pane shows.
// None of this is saved in the project.
import { findObject, type Canvas, type Id } from "@kinda-sketchy/document";
import type { GradientChoice, Style, TextChoice, ToolId, Typing, View } from "@kinda-sketchy/editor";
import { createStore, type StoreApi } from "zustand/vanilla";
import type { Workspace } from "../project/workspace";

export interface Pane {
  canvas: Id | null;
  selection: readonly Id[];
  /** Points picked with the point tool, on the one selected object. */
  points: readonly number[];
  /** The region picked with the region tool or in the regions panel. */
  region: Id | null;
  /** Where it was looking at each canvas it has shown, so going back keeps the place. */
  views: Readonly<Record<Id, View>>;
  /** The sequence open in the timeline and the frame shown. Other frames of it are hidden on the canvas. */
  frame: ShownFrame | null;
}

export interface ShownFrame {
  sequence: Id;
  frame: Id;
}

/** Neighbouring frames shown faintly under the one being drawn. */
export interface OnionSettings {
  on: boolean;
  before: number;
  after: number;
}

export interface EditingState {
  tool: ToolId;
  style: Style;
  /** What the canvas pane is showing. */
  pane: Pane;
  /** The layer new shapes go into, for each canvas. */
  layers: Readonly<Record<Id, Id>>;
  /** The palette open in the palettes panel, or null for the first one. */
  palette: Id | null;
  /** What the gradient tool gives shapes. */
  gradient: GradientChoice;
  /** What new text boxes are made with. */
  text: TextChoice;
  /** The text box being typed into, or null. */
  typing: Typing | null;
  /** The widest gap between line ends the fill tool closes, in canvas pixels. */
  fillGap: number;
  onion: OnionSettings;
  /** The timeline is playing the pane's sequence. */
  playing: boolean;
}

export interface Editing {
  store: StoreApi<EditingState>;
  setTool(tool: ToolId): void;
  setStyle(change: Partial<Style>): void;
  setGradient(change: Partial<GradientChoice>): void;
  setText(change: Partial<TextChoice>): void;
  /** Starts or stops typing into a text box. */
  setTyping(typing: Typing | null): void;
  setFillGap(gap: number): void;
  select(ids: readonly Id[]): void;
  selectPoints(indexes: readonly number[]): void;
  selectRegion(id: Id | null): void;
  /** Opens a sequence at a frame, or closes the timeline's sequence with null. */
  showFrame(frame: ShownFrame | null): void;
  setOnion(change: Partial<OnionSettings>): void;
  setPlaying(playing: boolean): void;
  setView(canvas: Id, view: View): void;
  setLayer(canvas: Id, layer: Id): void;
  /** Opens a palette in the palettes panel, or goes back to the first one with null. */
  setPalette(palette: Id | null): void;
  /** The layer new shapes go into: the one chosen, or the top one. */
  layerOf(canvas: Canvas): Id | null;
  /** What the pane is showing. */
  current(): Pane;
  /** The pane's size in screen pixels, for zooming around its centre. Null until it has been laid out. */
  size: { width: number; height: number } | null;
}

const STYLE: Style = { fill: "#c77b58", stroke: null, strokeWidth: 2, sides: 6 };
/** The gap size decision 0003 was measured at. */
export const FILL_GAP = 24;
const GRADIENT: GradientChoice = {
  kind: "linear",
  stops: [
    { at: 0, colour: "#c77b58" },
    { at: 1, colour: "#f2d3a2" },
  ],
};
const blank = (canvas: Id | null): Pane => ({
  canvas,
  selection: [],
  points: [],
  region: null,
  views: {},
  frame: null,
});
const ONION: OnionSettings = { on: true, before: 1, after: 1 };
/** Helvetica on a Mac, Arial on Windows; whichever is there, the other is the first stand-in. */
const TEXT: TextChoice = {
  font: { family: "Helvetica", weight: 400, italic: false },
  size: 24,
  lineHeight: 1.2,
  letterSpacing: 0,
  align: "left",
};

/** The frame still shown after an edit: the same one, or the sequence's first if it went, or none. */
function keptFrame(canvas: Canvas | undefined, shown: ShownFrame | null): ShownFrame | null {
  const s = shown && canvas?.sequences.find((q) => q.id === shown.sequence);
  if (!s || !shown) return null;
  if (s.frames.some((f) => f.id === shown.frame)) return shown;
  return s.frames[0] ? { sequence: s.id, frame: s.frames[0].id } : null;
}

export function createEditing(workspace: Workspace): Editing {
  const store = createStore<EditingState>(() => ({
    tool: "select",
    style: STYLE,
    pane: blank(workspace.store.getState().project?.canvas ?? null),
    layers: {},
    palette: null,
    gradient: GRADIENT,
    text: TEXT,
    typing: null,
    fillGap: FILL_GAP,
    onion: ONION,
    playing: false,
  }));
  const change = (fn: (s: EditingState) => Partial<EditingState>) => store.setState((s) => fn(s));
  const updatePane = (fn: (p: Pane) => Pane) => change((s) => ({ pane: fn(s.pane) }));

  // The pane always shows the canvas the workspace has open, so undo and the canvas commands
  // act on what the user is looking at.
  let path: string | null = null;
  workspace.store.subscribe(({ project }) => {
    if (!project) {
      path = null;
      return store.setState({ pane: blank(null), layers: {}, palette: null });
    }
    if (project.path !== path) {
      path = project.path;
      return store.setState({ pane: blank(project.canvas), layers: {}, palette: null });
    }
    const { canvases } = project.state;
    updatePane((p) => {
      const canvas = project.canvas;
      const shown = canvas ? canvases[canvas] : undefined;
      // Objects that were deleted or undone are no longer selected.
      const selection = canvas === p.canvas && shown ? p.selection.filter((id) => findObject(shown, id)) : [];
      const region = canvas === p.canvas && shown?.regions.some((r) => r.id === p.region) ? p.region : null;
      const frame = canvas === p.canvas ? keptFrame(shown, p.frame) : null;
      const same =
        canvas === p.canvas && selection.length === p.selection.length && region === p.region && frame === p.frame;
      return same
        ? p
        : { ...p, canvas, selection, region, frame, points: selection.length === p.selection.length ? p.points : [] };
    });
  });

  const current = () => store.getState().pane;

  return {
    store,
    current,
    size: null,
    setTool: (tool) => store.setState({ tool }),
    setStyle: (style) => change((s) => ({ style: { ...s.style, ...style } })),
    setFillGap: (fillGap) => store.setState({ fillGap }),
    setGradient: (gradient) => change((s) => ({ gradient: { ...s.gradient, ...gradient } })),
    setText: (text) => change((s) => ({ text: { ...s.text, ...text } })),
    setTyping: (typing) => store.setState({ typing }),
    select: (ids) =>
      updatePane((p) => {
        const same = ids.length === p.selection.length && ids.every((id, i) => id === p.selection[i]);
        return same ? p : { ...p, selection: ids, points: [] };
      }),
    selectPoints: (indexes) => updatePane((p) => ({ ...p, points: indexes })),
    selectRegion: (region) => updatePane((p) => (p.region === region ? p : { ...p, region })),
    showFrame: (frame) =>
      updatePane((p) => {
        if (p.frame?.sequence === frame?.sequence && p.frame?.frame === frame?.frame) return p;
        // What was selected may now be hidden, so the selection starts again.
        return { ...p, frame, selection: [], points: [] };
      }),
    setOnion: (onion) => change((s) => ({ onion: { ...s.onion, ...onion } })),
    setPlaying: (playing) => store.setState({ playing }),
    setView: (canvas, view) => updatePane((p) => ({ ...p, views: { ...p.views, [canvas]: view } })),
    setLayer: (canvas, layer) => change((s) => ({ layers: { ...s.layers, [canvas]: layer } })),
    setPalette: (palette) => store.setState({ palette }),
    layerOf(canvas) {
      const chosen = store.getState().layers[canvas.id];
      return canvas.layers.some((l) => l.id === chosen) ? chosen! : (canvas.layers.at(-1)?.id ?? null);
    },
  };
}
