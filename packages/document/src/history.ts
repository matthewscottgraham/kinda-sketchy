// A value with undo, kept as the patches each step made.
import { applyPatches, enablePatches, produceWithPatches, type Draft, type Patch } from "immer";

enablePatches();

const MAX_STEPS = 500;

/** A named change. Everything that alters a document is one of these. */
export interface Edit<T> {
  label: string;
  change: (draft: Draft<T>) => void;
}

export interface Step {
  label: string;
  /** Counts up across every history in a document, so steps in different ones can be put in order. */
  order: number;
  patches: Patch[];
  inverse: Patch[];
  gesture?: string;
}

export interface History<T> {
  readonly value: T;
  readonly past: readonly Step[];
  /** The next step to redo is last. */
  readonly future: readonly Step[];
}

export const startHistory = <T>(value: T): History<T> => ({ value, past: [], future: [] });

/** Applies an edit. Edits in a row with the same gesture, such as one drag, make a single step. */
export function applyEdit<T extends object>(h: History<T>, edit: Edit<T>, order: number, gesture?: string): History<T> {
  const [value, patches, inverse] = produceWithPatches(h.value, edit.change);
  if (!patches.length) return h;
  const last = h.past.at(-1);
  const joins = gesture !== undefined && last?.gesture === gesture;
  const step: Step = joins
    ? { ...last, order, patches: [...last.patches, ...patches], inverse: [...inverse, ...last.inverse] }
    : { label: edit.label, order, patches, inverse, gesture };
  return { value: value as T, past: [...(joins ? h.past.slice(0, -1) : h.past), step].slice(-MAX_STEPS), future: [] };
}

export function undoStep<T extends object>(h: History<T>): History<T> {
  const step = h.past.at(-1);
  if (!step) return h;
  // Once undone, a step is finished: a later edit must not join it.
  const undone = { ...step, gesture: undefined };
  return { value: applyPatches(h.value, step.inverse), past: h.past.slice(0, -1), future: [...h.future, undone] };
}

export function redoStep<T extends object>(h: History<T>): History<T> {
  const step = h.future.at(-1);
  if (!step) return h;
  return { value: applyPatches(h.value, step.patches), past: [...h.past, step], future: h.future.slice(0, -1) };
}
