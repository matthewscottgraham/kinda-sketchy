// What the user is doing to the open project: the tool, the style for new shapes, and what each pane shows.
// None of this is saved in the project.
import { findObject, type Canvas, type Id } from "@kinda-sketchy/document";
import type { GradientChoice, Style, ToolId, View } from "@kinda-sketchy/editor";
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
  /** One pane, or two side by side. */
  panes: readonly Pane[];
  focused: number;
  /** The layer new shapes go into, for each canvas. */
  layers: Readonly<Record<Id, Id>>;
  /** What the gradient tool gives shapes. */
  gradient: GradientChoice;
  /** The widest gap between line ends the fill tool closes, in canvas pixels. */
  fillGap: number;
  onion: OnionSettings;
  /** The timeline is playing the focused pane's sequence. */
  playing: boolean;
}

export interface Editing {
  store: StoreApi<EditingState>;
  setTool(tool: ToolId): void;
  setStyle(change: Partial<Style>): void;
  setGradient(change: Partial<GradientChoice>): void;
  setFillGap(gap: number): void;
  focus(pane: number): void;
  toggleSplit(): void;
  select(pane: number, ids: readonly Id[]): void;
  selectPoints(pane: number, indexes: readonly number[]): void;
  selectRegion(pane: number, id: Id | null): void;
  /** Opens a sequence at a frame, or closes the timeline's sequence with null. */
  showFrame(pane: number, frame: ShownFrame | null): void;
  setOnion(change: Partial<OnionSettings>): void;
  setPlaying(playing: boolean): void;
  setView(pane: number, canvas: Id, view: View): void;
  setLayer(canvas: Id, layer: Id): void;
  /** The layer new shapes go into: the one chosen, or the top one. */
  layerOf(canvas: Canvas): Id | null;
  /** The focused pane. */
  current(): Pane;
  /** Each pane's size in screen pixels, for zooming around its centre. */
  readonly sizes: Map<number, { width: number; height: number }>;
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
    panes: [blank(workspace.store.getState().project?.canvas ?? null)],
    focused: 0,
    layers: {},
    gradient: GRADIENT,
    fillGap: FILL_GAP,
    onion: ONION,
    playing: false,
  }));
  const change = (fn: (s: EditingState) => Partial<EditingState>) => store.setState((s) => fn(s));
  const updatePane = (index: number, fn: (p: Pane) => Pane) =>
    change((s) => ({ panes: s.panes.map((p, i) => (i === index ? fn(p) : p)) }));

  // The focused pane always shows the canvas the workspace has open, so undo and the canvas
  // commands act on what the user is looking at. Other panes keep theirs while it exists.
  let path: string | null = null;
  workspace.store.subscribe(({ project }) => {
    if (!project) {
      path = null;
      return store.setState({ panes: [blank(null)], focused: 0, layers: {} });
    }
    if (project.path !== path) {
      path = project.path;
      return store.setState({ panes: [blank(project.canvas)], focused: 0, layers: {} });
    }
    const { canvases } = project.state;
    const listed = new Set(project.state.project.canvases.map((c) => c.id));
    change((s) => ({
      panes: s.panes.map((p, i) => {
        const canvas = i === s.focused || !p.canvas || !listed.has(p.canvas) ? project.canvas : p.canvas;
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
      }),
    }));
  });

  const current = () => {
    const s = store.getState();
    return s.panes[s.focused]!;
  };

  return {
    store,
    current,
    sizes: new Map(),
    setTool: (tool) => store.setState({ tool }),
    setStyle: (style) => change((s) => ({ style: { ...s.style, ...style } })),
    setFillGap: (fillGap) => store.setState({ fillGap }),
    setGradient: (gradient) => change((s) => ({ gradient: { ...s.gradient, ...gradient } })),
    focus(pane) {
      const s = store.getState();
      if (pane === s.focused || !s.panes[pane]) return;
      store.setState({ focused: pane });
      const canvas = s.panes[pane]!.canvas;
      if (canvas) workspace.selectCanvas(canvas);
    },
    toggleSplit() {
      const s = store.getState();
      if (s.panes.length > 1) {
        const kept = s.panes[s.focused]!;
        return store.setState({ panes: [kept], focused: 0 });
      }
      // The second pane starts on the next canvas, which is what side by side is most often for.
      const list = workspace.store.getState().project?.state.project.canvases ?? [];
      const at = list.findIndex((c) => c.id === current().canvas);
      const next = list[at + 1] ?? list[at - 1] ?? list[at];
      store.setState({ panes: [s.panes[0]!, blank(next?.id ?? null)], focused: 0 });
    },
    select: (pane, ids) =>
      updatePane(pane, (p) => {
        const same = ids.length === p.selection.length && ids.every((id, i) => id === p.selection[i]);
        return same ? p : { ...p, selection: ids, points: [] };
      }),
    selectPoints: (pane, indexes) => updatePane(pane, (p) => ({ ...p, points: indexes })),
    selectRegion: (pane, region) => updatePane(pane, (p) => (p.region === region ? p : { ...p, region })),
    showFrame: (pane, frame) =>
      updatePane(pane, (p) => {
        if (p.frame?.sequence === frame?.sequence && p.frame?.frame === frame?.frame) return p;
        // What was selected may now be hidden, so the selection starts again.
        return { ...p, frame, selection: [], points: [] };
      }),
    setOnion: (onion) => change((s) => ({ onion: { ...s.onion, ...onion } })),
    setPlaying: (playing) => store.setState({ playing }),
    setView: (pane, canvas, view) => updatePane(pane, (p) => ({ ...p, views: { ...p.views, [canvas]: view } })),
    setLayer: (canvas, layer) => change((s) => ({ layers: { ...s.layers, [canvas]: layer } })),
    layerOf(canvas) {
      const chosen = store.getState().layers[canvas.id];
      return canvas.layers.some((l) => l.id === chosen) ? chosen! : (canvas.layers.at(-1)?.id ?? null);
    },
  };
}
