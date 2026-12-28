// An open project: its current state, its undo and who to tell when it changes.
// The canvas list and each canvas have their own history. Undo takes back the latest step in the list
// or the canvas you are looking at, and never touches another canvas.
import { listCanvas } from "./edits";
import { applyEdit, redoStep, startHistory, undoStep, type Edit, type History } from "./history";
import { withMirroring } from "./mirror";
import type { Canvas, DocumentState, Id, Project } from "./types";

export interface SketchDocument {
  readonly state: DocumentState;
  readonly readOnly: boolean;
  editProject(edit: Edit<Project>, gesture?: string): void;
  editCanvas(id: Id, edit: Edit<Canvas>, gesture?: string): void;
  /** Lists a new canvas, in a group when one is given, so the group is part of the same undo step. */
  addCanvas(canvas: Canvas, name: string, group?: Id): void;
  /** What undo and redo would do while this canvas is open, or null when there is nothing. */
  undoLabel(openCanvas: Id | null): string | null;
  redoLabel(openCanvas: Id | null): string | null;
  undo(openCanvas: Id | null): void;
  redo(openCanvas: Id | null): void;
  /** Reference pictures the project shows now, or that undo or redo could bring back. */
  referenceFiles(): Set<string>;
  subscribe(listener: () => void): () => void;
}

/** Every reference picture named anywhere in a value. */
function findReferences(value: unknown, found: Set<string>): void {
  if (typeof value !== "object" || value === null) return;
  // Point lists are long and hold only numbers.
  if (Array.isArray(value) && typeof value[0] === "number") return;
  if ("type" in value && value.type === "reference" && "file" in value) found.add(String(value.file));
  for (const v of Object.values(value)) findReferences(v, found);
}

type Slot = { project: true } | { canvas: Id };

export function createDocument(initial: DocumentState, readOnly = false): SketchDocument {
  let project = startHistory(initial.project);
  const canvases = new Map(Object.entries(initial.canvases).map(([id, c]) => [id, startHistory(c)]));
  let state = initial;
  let order = 0;
  const listeners = new Set<() => void>();

  const canvasHistory = (id: Id) => {
    const history = canvases.get(id);
    if (!history) throw new Error(`No canvas has the ID ${id}`);
    return history;
  };
  const changed = () => {
    state = { project: project.value, canvases: Object.fromEntries([...canvases].map(([id, h]) => [id, h.value])) };
    listeners.forEach((fn) => fn());
  };
  /** A new edit ends redo for the list as well, as the two share one timeline. */
  const dropRedo = () => {
    if (project.future.length) project = { ...project, future: [] };
  };
  const guard = () => {
    if (readOnly) throw new Error("This project is read-only");
  };

  /** Which history to step, given how to read the step it would take. */
  const pick = (
    open: Id | null,
    top: (h: History<never>) => number | undefined,
    better: (a: number, b: number) => boolean,
  ) => {
    const listed = open !== null && project.value.canvases.some((c) => c.id === open);
    const own = listed ? top(canvasHistory(open) as History<never>) : undefined;
    const list = top(project as History<never>);
    if (own === undefined && list === undefined) return null;
    const useCanvas = own !== undefined && (list === undefined || better(own, list));
    return (useCanvas ? { canvas: open! } : { project: true }) as Slot;
  };
  const undoSlot = (open: Id | null) =>
    pick(
      open,
      (h) => h.past.at(-1)?.order,
      (a, b) => a > b,
    );
  const redoSlot = (open: Id | null) =>
    pick(
      open,
      (h) => h.future.at(-1)?.order,
      (a, b) => a < b,
    );
  const historyAt = (slot: Slot) => ("canvas" in slot ? canvasHistory(slot.canvas) : project);

  const step = (slot: Slot | null, move: <T extends object>(h: History<T>) => History<T>) => {
    guard();
    if (!slot) return;
    if ("canvas" in slot) canvases.set(slot.canvas, move(canvasHistory(slot.canvas)));
    else project = move(project);
    changed();
  };

  return {
    get state() {
      return state;
    },
    readOnly,
    editProject(edit, gesture) {
      guard();
      const next = applyEdit(project, edit, ++order, gesture);
      if (next === project) return;
      project = next;
      changed();
    },
    editCanvas(id, edit, gesture) {
      guard();
      const before = canvasHistory(id);
      // Copies made with symmetry follow each other, so one edit reaches all of them in the same step.
      const next = applyEdit(before, withMirroring(before.value, edit), ++order, gesture);
      if (next === before) return;
      canvases.set(id, next);
      dropRedo();
      changed();
    },
    addCanvas(canvas, name, group) {
      guard();
      canvases.set(canvas.id, startHistory(canvas));
      this.editProject(listCanvas({ id: canvas.id, name, ...(group === undefined ? {} : { group }) }));
    },
    undoLabel: (open) => {
      const slot = undoSlot(open);
      return slot && historyAt(slot).past.at(-1)!.label;
    },
    redoLabel: (open) => {
      const slot = redoSlot(open);
      return slot && historyAt(slot).future.at(-1)!.label;
    },
    undo: (open) => step(undoSlot(open), undoStep),
    redo: (open) => step(redoSlot(open), redoStep),
    referenceFiles() {
      const found = new Set<string>();
      for (const h of [project, ...canvases.values()]) findReferences(h, found);
      return found;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
