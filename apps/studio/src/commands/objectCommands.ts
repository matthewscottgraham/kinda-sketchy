// Commands that arrange the selection, and the grid, guides and snapping that help with it.
import {
  addAbove,
  addGuide,
  asCorner,
  asCurve,
  deleteGuides,
  findObject,
  guideAlong,
  guideCrossing,
  moveObjects,
  newId,
  replaceObject,
  setPerspective,
  setSymmetry,
  SYMMETRY_KINDS,
  withNewIds,
  type Canvas,
  type SymmetryKind,
} from "@kinda-sketchy/document";
import { apply } from "@kinda-sketchy/geometry";
import {
  alignEdit,
  createPerspective,
  createSymmetry,
  distributeEdit,
  flipChange,
  frameCentre,
  nudgeEdit,
  nudgePoints,
  parentsOf,
  placedOf,
  pointTarget,
  quarterTurnEdit,
  selectionFrame,
  toCanvas,
  transformEdit,
  type Alignment,
  type Frame,
} from "@kinda-sketchy/editor";
import type { StoreApi } from "zustand/vanilla";
import type { CanvasPreferences } from "../canvas/preferences";
import type { Editing } from "../canvas/editing";
import type { Workspace } from "../project/workspace";
import type { View } from "../view";
import { createCanvasFocus } from "./canvasFocus";
import type { Command } from "./commands";

/** How far a copy lands from its original, in canvas pixels, so it can be seen. */
const DUPLICATE_OFFSET = 10;
/** Arrow presses closer together than this are one undo step, so holding an arrow key is undone at once. */
const NUDGE_JOIN_MS = 1000;

export function objectCommands(
  workspace: Workspace,
  view: StoreApi<View>,
  editing: Editing,
  preferences: StoreApi<CanvasPreferences>,
): Command[] {
  const { editableFocus, selected, edit, together, pickedPoints } = createCanvasFocus(workspace, view, editing);

  const flip = (axis: "x" | "y", title: string, shortcut: string): Command => ({
    id: `object.flip-${axis === "x" ? "across" : "down"}`,
    title,
    group: "Object",
    shortcut,
    isEnabled: () => !!selected(),
    run: () => {
      const f = selected()!;
      const frame = selectionFrame(f.canvas, f.selection);
      if (frame) edit(transformEdit(title, placedOf(f.canvas, f.selection), flipChange(frame, axis)));
    },
  });

  const turn = (clockwise: boolean): Command => ({
    id: `object.rotate-${clockwise ? "clockwise" : "anticlockwise"}`,
    title: clockwise ? "Rotate 90° Clockwise" : "Rotate 90° Anticlockwise",
    group: "Object",
    isEnabled: () => !!selected(),
    run: () => {
      const f = selected()!;
      const e = quarterTurnEdit(f.canvas, f.selection, clockwise);
      if (e) edit(e);
    },
  });

  const align = (how: Alignment, title: string): Command => ({
    id: `object.align-${how}`,
    title,
    group: "Align",
    isEnabled: () => !!selected(),
    run: () => {
      const f = selected()!;
      const e = alignEdit(f.canvas, f.selection, how);
      if (e) edit(e);
    },
  });

  const distribute = (axis: "x" | "y", title: string): Command => ({
    id: `object.distribute-${axis === "x" ? "across" : "down"}`,
    title,
    group: "Align",
    isEnabled: () => (selected()?.selection.length ?? 0) >= 3,
    run: () => {
      const f = selected()!;
      const e = distributeEdit(f.canvas, f.selection, axis);
      if (e) edit(e);
    },
  });

  const lastNudge = { time: 0, gesture: "" };
  const nudge = (name: string, key: string, dx: number, dy: number, by: number): Command => ({
    id: `object.nudge-${name}${by > 1 ? "-far" : ""}`,
    title: `Nudge ${name[0]!.toUpperCase()}${name.slice(1)}${by > 1 ? ` ${by} Pixels` : ""}`,
    group: "Object",
    shortcut: `${by > 1 ? "Shift+" : ""}${key}`,
    repeats: true,
    isEnabled: () => !!selected(),
    run: () => {
      const now = performance.now();
      if (now - lastNudge.time > NUDGE_JOIN_MS) lastNudge.gesture = `nudge-${newId()}`;
      lastNudge.time = now;
      const p = pickedPoints();
      const f = selected()!;
      const e = p
        ? nudgePoints(p.canvas, p.selection[0]!, p.points, dx * by, dy * by)
        : nudgeEdit(f.canvas, f.selection, dx * by, dy * by);
      if (e) edit(e, lastNudge.gesture);
    },
  });

  /** Setting the picked points sharp or curved, which the Edit Points tool offers while any are picked. */
  const shapePoints = (kind: "corner" | "curve"): Command => ({
    id: `point.${kind}`,
    title: kind === "corner" ? "Make Corner" : "Make Curve",
    group: "Edit",
    isEnabled: () => !!pickedPoints(),
    run: () => {
      const f = pickedPoints();
      if (!f) return;
      const target = pointTarget(f.canvas, f.selection);
      if (!target) return;
      const { path } = target;
      const nodes = kind === "corner" ? asCorner(path.nodes, f.points) : asCurve(path.nodes, f.points, path.closed);
      edit(replaceObject(kind === "corner" ? "Make Corner" : "Make Curve", { ...path, nodes }));
    },
  });

  const addGuideAt = (axis: "x" | "y"): Command => ({
    id: `view.guide-${axis === "x" ? "vertical" : "horizontal"}`,
    title: axis === "x" ? "Add Vertical Guide" : "Add Horizontal Guide",
    group: "View",
    isEnabled: () => !!editableFocus(),
    run: () => {
      const f = editableFocus()!;
      const size = editing.size;
      const paneView = editing.current().views[f.canvas.id];
      // Through the middle of the selection, or else the middle of the view.
      const frame = f.selection.length ? selectionFrame(f.canvas, f.selection) : null;
      const middle = frame
        ? frameCentre(frame)
        : paneView && size
          ? toCanvas(paneView, { x: size.width / 2, y: size.height / 2 })
          : { x: f.canvas.width / 2, y: f.canvas.height / 2 };
      edit(addGuide({ id: newId(), axis, at: Math.round(axis === "x" ? middle.x : middle.y) }));
    },
  });

  /**
   * The way a selection points, on the canvas: along the line itself when one line or a two point path is
   * selected, and otherwise along the longer side of its frame.
   */
  const selectionAlong = (canvas: Canvas, selection: readonly string[], frame: Frame) => {
    const only = selection.length === 1 ? findObject(canvas, selection[0]!)?.object : undefined;
    const ends =
      only?.type === "line"
        ? ([
            { x: only.x1, y: only.y1 },
            { x: only.x2, y: only.y2 },
          ] as const)
        : only?.type === "path" && only.nodes.length === 2
          ? ([only.nodes[0]!, only.nodes[1]!] as const)
          : null;
    const matrix = only ? findObject(canvas, only.id)!.matrix : frame.matrix;
    const [from, to] = ends
      ? [apply(matrix, ends[0]), apply(matrix, ends[1])]
      : [
          apply(frame.matrix, { x: frame.box.x, y: frame.box.y }),
          frame.box.width >= frame.box.height
            ? apply(frame.matrix, { x: frame.box.x + frame.box.width, y: frame.box.y })
            : apply(frame.matrix, { x: frame.box.x, y: frame.box.y + frame.box.height }),
        ];
    return [to.x - from.x, to.y - from.y] as const;
  };

  /**
   * A guide along what is selected. That is the line itself for a line, and the longer way round the box for
   * anything else, which is how a guide usually gets its angle: something is already drawn at the angle the
   * rest must follow.
   */
  const guideFromSelection = (): Command => ({
    id: "view.guide-from-selection",
    title: "Guide from Selection",
    group: "View",
    isEnabled: () => !!editableFocus()?.selection.length,
    run: () => {
      const f = editableFocus()!;
      const frame = selectionFrame(f.canvas, f.selection);
      if (!frame) return;
      const [dx, dy] = selectionAlong(f.canvas, f.selection, frame);
      const { axis, angle } = guideAlong(dx, dy);
      const middle = frameCentre(frame);
      edit(
        addGuide({
          id: newId(),
          axis,
          at: Math.round(guideCrossing(axis, middle, angle)),
          ...(angle ? { angle } : {}),
        }),
      );
    },
  });

  const addPerspective = (kind: 1 | 2 | 3, title: string): Command => ({
    id: `view.perspective-${kind}`,
    title,
    group: "View",
    isEnabled: () => !!editableFocus(),
    run: () => {
      const f = editableFocus()!;
      // Adding one always shows it, so nothing appears to happen while it is hidden.
      preferences.setState({ perspective: true });
      edit(setPerspective(createPerspective(kind, f.canvas)));
    },
  });

  const SYMMETRY_TITLES: Record<SymmetryKind, string> = {
    vertical: "Vertical Symmetry",
    horizontal: "Horizontal Symmetry",
    quadrant: "Quadrant Symmetry",
    radial: "Radial Symmetry",
  };

  /** Picking the kind already in use turns symmetry off again, so one menu item works both ways. */
  const symmetry = (kind: SymmetryKind): Command => ({
    id: `view.symmetry-${kind}`,
    title: SYMMETRY_TITLES[kind],
    group: "View",
    isEnabled: () => !!editableFocus(),
    isChecked: () => editableFocus()?.canvas.symmetry?.kind === kind,
    run: () => {
      const f = editableFocus()!;
      const now = f.canvas.symmetry;
      edit(setSymmetry(now?.kind === kind ? null : { ...createSymmetry(kind, f.canvas), ...now, kind }));
    },
  });

  const toggle = (
    id: string,
    title: string,
    shortcut: string | undefined,
    on: () => boolean,
    change: () => void,
  ): Command => ({
    id,
    title,
    group: "View",
    ...(shortcut ? { shortcut } : {}),
    isChecked: on,
    run: change,
  });

  return [
    {
      id: "edit.duplicate",
      title: "Duplicate",
      shortcut: "Mod+D",
      isEnabled: () => !!selected(),
      run: () => {
        const f = selected()!;
        const parents = parentsOf(f.canvas, f.selection);
        const copies = f.selection.flatMap((id) => {
          const found = findObject(f.canvas, id);
          return found ? [{ above: id, object: withNewIds(found.object) }] : [];
        });
        // Each copy sits in its original's group, so it moves through the same space.
        const offset = moveObjects(
          copies.map((c) => ({ id: c.object.id, parent: parents.get(c.above)! })),
          DUPLICATE_OFFSET,
          DUPLICATE_OFFSET,
        );
        edit(together("Duplicate", [addAbove("Duplicate", copies), offset]));
        editing.select(copies.map((c) => c.object.id));
      },
    },
    flip("x", "Flip Horizontal", "Shift+H"),
    flip("y", "Flip Vertical", "Shift+V"),
    turn(true),
    turn(false),
    align("left", "Align Left Edges"),
    align("centre", "Align Horizontal Centres"),
    align("right", "Align Right Edges"),
    align("top", "Align Top Edges"),
    align("middle", "Align Vertical Centres"),
    align("bottom", "Align Bottom Edges"),
    distribute("x", "Distribute Horizontally"),
    distribute("y", "Distribute Vertically"),
    ...[1, 10].flatMap((by) => [
      nudge("left", "ArrowLeft", -1, 0, by),
      nudge("right", "ArrowRight", 1, 0, by),
      nudge("up", "ArrowUp", 0, -1, by),
      nudge("down", "ArrowDown", 0, 1, by),
    ]),
    toggle(
      "view.grid",
      "Show Grid",
      "Mod+'",
      () => preferences.getState().grid.show,
      () => preferences.setState((s) => ({ grid: { ...s.grid, show: !s.grid.show } })),
    ),
    toggle(
      "view.snap",
      "Snapping",
      "Mod+;",
      () => preferences.getState().snap,
      () => preferences.setState((s) => ({ snap: !s.snap })),
    ),
    toggle(
      "view.measurements",
      "Measurements",
      undefined,
      () => preferences.getState().measure,
      () => preferences.setState((s) => ({ measure: !s.measure })),
    ),
    toggle(
      "view.selection-size",
      "Selection Size",
      undefined,
      () => preferences.getState().measureSelection,
      () => preferences.setState((s) => ({ measureSelection: !s.measureSelection })),
    ),
    shapePoints("corner"),
    shapePoints("curve"),
    addGuideAt("x"),
    addGuideAt("y"),
    guideFromSelection(),
    {
      id: "view.clear-guides",
      title: "Clear Guides",
      group: "View",
      isEnabled: () => !!editableFocus()?.canvas.guides.length,
      run: () => edit(deleteGuides(editableFocus()!.canvas.guides.map((g) => g.id))),
    },
    addPerspective(1, "One-Point Perspective"),
    addPerspective(2, "Two-Point Perspective"),
    addPerspective(3, "Three-Point Perspective"),
    toggle(
      "view.perspective",
      "Show Perspective",
      undefined,
      () => preferences.getState().perspective,
      () => preferences.setState((s) => ({ perspective: !s.perspective })),
    ),
    toggle(
      "view.guides",
      "Show Guides",
      undefined,
      () => preferences.getState().guides.show,
      () => preferences.setState((s) => ({ guides: { ...s.guides, show: !s.guides.show } })),
    ),
    toggle(
      "view.lock-guides",
      "Lock Guides",
      undefined,
      () => preferences.getState().guidesLocked,
      () => preferences.setState((s) => ({ guidesLocked: !s.guidesLocked })),
    ),
    ...SYMMETRY_KINDS.map(symmetry),
    {
      id: "view.clear-symmetry",
      title: "Clear Symmetry",
      group: "View",
      isEnabled: () => !!editableFocus()?.canvas.symmetry,
      run: () => edit(setSymmetry(null)),
    },
    {
      id: "view.clear-perspective",
      title: "Clear Perspective",
      group: "View",
      isEnabled: () => !!editableFocus()?.canvas.perspective,
      run: () => edit(setPerspective(null)),
    },
  ];
}
