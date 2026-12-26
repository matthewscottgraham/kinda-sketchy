// Mirrored and turned copies of new artwork. The copies are real, separate objects added in the same undo
// step as the original, so they can be edited, moved and deleted on their own afterwards.
import {
  withNewIds,
  DEFAULT_WAYS,
  type Canvas,
  type Group,
  type KnownObject,
  type Symmetry,
  type SymmetryKind,
} from "@kinda-sketchy/document";
import { IDENTITY, multiply, rotationAround, scalingAround, type Matrix, type Point } from "@kinda-sketchy/geometry";
import { toScreen, type View } from "./view";

/** Symmetry to start from, centred on the canvas. */
export const createSymmetry = (kind: SymmetryKind, canvas: { width: number; height: number }): Symmetry => ({
  kind,
  x: Math.round(canvas.width / 2),
  y: Math.round(canvas.height / 2),
  ways: DEFAULT_WAYS,
});

const centreOf = (s: Symmetry): Point => ({ x: s.x, y: s.y });

/**
 * The transforms the copies take, on the canvas, not counting the original. A mirror flips about the centre,
 * a quadrant does both and the diagonal between them, and radial turns evenly all the way round.
 */
export function symmetryMatrices(s: Symmetry): Matrix[] {
  const at = centreOf(s);
  switch (s.kind) {
    case "vertical":
      return [scalingAround(-1, 1, at)];
    case "horizontal":
      return [scalingAround(1, -1, at)];
    case "quadrant":
      return [scalingAround(-1, 1, at), scalingAround(1, -1, at), scalingAround(-1, -1, at)];
    case "radial": {
      const ways = Math.max(2, Math.round(s.ways));
      return Array.from({ length: ways - 1 }, (_, i) => rotationAround((Math.PI * 2 * (i + 1)) / ways, at));
    }
  }
}

/** How many objects one drawn object becomes, counting itself. */
export const symmetryCount = (s: Symmetry | null) => (s ? symmetryMatrices(s).length + 1 : 1);

/**
 * The object as drawn, followed by its copies. Each copy is the same artwork with new ids, carrying the
 * mirror or turn in its own transform, so nothing about the stroke itself changes.
 */
export function withSymmetry<T extends KnownObject>(object: T, s: Symmetry | null): KnownObject[] {
  if (!s) return [object];
  return [
    object,
    ...symmetryMatrices(s).map((m) => {
      const copy = withNewIds(object);
      return { ...copy, transform: multiply(m, copy.transform) };
    }),
  ];
}

/**
 * The same set as one group, for drawing what a stroke will look like while it is still being drawn.
 * Nothing is added to the document, and the group is never saved.
 */
export function symmetryPreview(object: KnownObject, s: Symmetry | null): { object: KnownObject; matrix: Matrix } {
  if (!s) return { object, matrix: object.transform };
  const group: Group = {
    type: "group",
    id: `${object.id}-symmetry`,
    transform: IDENTITY,
    opacity: 1,
    visible: true,
    locked: false,
    children: withSymmetry(object, s),
  };
  return { object: group, matrix: IDENTITY };
}

/** The lines showing where the mirror or the turn sits, in screen pixels, long enough to cross the pane. */
export function symmetryLines(
  s: Symmetry,
  view: View,
  size: { width: number; height: number },
): { from: Point; to: Point }[] {
  const at = toScreen(view, centreOf(s));
  const reach = Math.hypot(size.width, size.height) + Math.hypot(at.x - size.width / 2, at.y - size.height / 2);
  const through = (angle: number) => ({
    from: { x: at.x - Math.cos(angle) * reach, y: at.y - Math.sin(angle) * reach },
    to: { x: at.x + Math.cos(angle) * reach, y: at.y + Math.sin(angle) * reach },
  });
  // A vertical mirror is a line down the canvas, so the mirror and the line it draws are at right angles.
  if (s.kind === "vertical") return [through(Math.PI / 2)];
  if (s.kind === "horizontal") return [through(0)];
  if (s.kind === "quadrant") return [through(0), through(Math.PI / 2)];
  const ways = Math.max(2, Math.round(s.ways));
  return Array.from({ length: ways }, (_, i) => through((Math.PI * i) / ways));
}

/** Whether a press lands on the centre, which drags it. `reach` is in canvas pixels. */
export function symmetryAt(canvas: Canvas, p: Point, reach: number): boolean {
  const s = canvas.symmetry;
  return !!s && Math.hypot(s.x - p.x, s.y - p.y) <= reach * 2;
}
