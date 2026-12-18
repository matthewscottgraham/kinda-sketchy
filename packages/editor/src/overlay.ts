// The marks drawn over the artwork while editing, in screen pixels. Never exported.
import { findObject, localBounds, type Canvas, type Id } from "@kinda-sketchy/document";
import { isEmpty, multiply, rectPath, transformPath, type Path, type Rect } from "@kinda-sketchy/geometry";
import type { ToolOverlay } from "./tools";
import { viewMatrix, type View } from "./view";

/** Plain data the renderer draws as it is. */
export interface OverlayMark {
  path: Path;
  fill?: string;
  stroke?: string;
  width?: number;
  dash?: readonly [number, number];
}

export interface OverlayColours {
  selection: string;
  box: string;
  boxFill: string;
}

const boxPath = (r: Rect): Path => transformPath([1, 0, 0, 1, r.x, r.y], rectPath(r.width, r.height));

export function overlayMarks(
  canvas: Canvas,
  view: View,
  selection: readonly Id[],
  tool: ToolOverlay,
  colours: OverlayColours,
): OverlayMark[] {
  const screen = viewMatrix(view);
  const marks: OverlayMark[] = [];
  for (const id of selection) {
    const found = findObject(canvas, id);
    if (!found) continue;
    const local = localBounds(found.object);
    if (isEmpty(local)) continue;
    // The object's own box, turned and stretched with it, so a rotated shape gets a rotated outline.
    marks.push({
      path: transformPath(multiply(screen, found.matrix), boxPath(local)),
      stroke: colours.selection,
      width: 1,
    });
  }
  if (tool.box)
    marks.push({
      path: transformPath(screen, boxPath(tool.box)),
      fill: colours.boxFill,
      stroke: colours.box,
      width: 1,
      dash: [4, 3],
    });
  return marks;
}
