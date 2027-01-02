// Turning a text box into outlines: one path for each letter, which can be edited like any other shape.
// The glyphs themselves are read by the desktop shell, which is the only part of the app that can read a font.
import {
  newId,
  type Canvas,
  type Group,
  type PathShape,
  type SceneObject,
  type TextBox,
} from "@kinda-sketchy/document";
import { parseD, subpathsOf } from "@kinda-sketchy/svg";
import type { FontLibrary } from "./fonts";
import { layoutOf } from "./textLayout";

/** The first line of the text, for naming the group. */
const firstLine = (text: string) => text.split("\n")[0]?.slice(0, 40) ?? "";

/**
 * The text as a group of paths, or null while the font is still loading. Each letter keeps its own holes, and
 * sits in its place through its transform, so the outlines are the shapes the canvas was drawing.
 */
export async function textOutlines(
  fonts: FontLibrary,
  glyphOutlines: (file: string, index: number, glyphs: number[]) => Promise<string[]>,
  o: TextBox,
): Promise<Group | null> {
  const layout = layoutOf(fonts, o);
  const source = fonts.source(o.font);
  if (!layout || !source) return null;
  const placed = layout.lines.flatMap((line) => line.cells.map((cell) => ({ cell, baseline: line.baseline })));
  const glyphs = [...new Set(placed.map((p) => p.cell.glyph))];
  const outlines = await glyphOutlines(source.file, source.index, glyphs);
  const byGlyph = new Map(glyphs.map((glyph, at) => [glyph, outlines[at] ?? ""]));

  const children: PathShape[] = [];
  for (const { cell, baseline } of placed) {
    const d = byGlyph.get(cell.glyph);
    // A space, or a letter the font draws as a picture, has no outline to make.
    if (!d) continue;
    const subpaths = subpathsOf(parseD(d));
    const first = subpaths[0];
    if (!first) continue;
    children.push({
      type: "path",
      id: newId(),
      // The glyph is in fractions of an em, so the size and the place it sits in go in its transform.
      transform: [o.size, 0, 0, o.size, cell.x, baseline],
      opacity: 1,
      visible: true,
      locked: false,
      fill: o.fill,
      stroke: o.stroke,
      // The outline is drawn in the glyph's own space, which the size stretches.
      strokeWidth: o.strokeWidth / o.size,
      closed: true,
      nodes: first.nodes,
      holes: subpaths.slice(1).map((sub) => sub.nodes),
    });
  }

  return {
    type: "group",
    id: o.id,
    name: o.name ?? firstLine(o.text) ?? undefined,
    transform: o.transform,
    opacity: o.opacity,
    visible: o.visible,
    locked: o.locked,
    ...(o.blend ? { blend: o.blend } : {}),
    ...(o.clip ? { clip: o.clip } : {}),
    children,
  };
}

/** The text boxes anywhere in a canvas. */
export function textBoxesIn(canvas: Canvas): TextBox[] {
  const found: TextBox[] = [];
  const walk = (list: readonly SceneObject[]) => {
    for (const o of list) {
      if (o.type === "text") found.push(o);
      else if (o.type === "group") walk(o.children);
    }
  };
  for (const layer of canvas.layers) walk(layer.objects);
  return found;
}

/**
 * A copy of the canvas with every text box turned into outlines, for an export that must keep the shape of the
 * words whatever fonts the reader has. A box whose font has not loaded is left as it is.
 */
export async function canvasWithOutlinedText(
  fonts: FontLibrary,
  glyphOutlines: (file: string, index: number, glyphs: number[]) => Promise<string[]>,
  canvas: Canvas,
): Promise<{ canvas: Canvas; outlined: number; left: number }> {
  const boxes = textBoxesIn(canvas);
  if (!boxes.length) return { canvas, outlined: 0, left: 0 };
  const made = new Map<string, Group>();
  for (const box of boxes) {
    const group = await textOutlines(fonts, glyphOutlines, box);
    if (group) made.set(box.id, group);
  }
  const swap = (list: readonly SceneObject[]): SceneObject[] =>
    list.map((o) => {
      if (o.type === "text") return made.get(o.id) ?? o;
      if (o.type === "group") return { ...o, children: swap(o.children) };
      return o;
    });
  return {
    canvas: { ...canvas, layers: canvas.layers.map((l) => ({ ...l, objects: swap(l.objects) })) },
    outlined: made.size,
    left: boxes.length - made.size,
  };
}
