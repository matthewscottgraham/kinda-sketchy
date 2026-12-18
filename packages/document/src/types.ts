// What a project is made of. Plain data only: it changes through edits (edits.ts) and is never altered in place.

export type Id = string;

/** Fields a newer version of the app wrote that this one does not know. Kept and saved again. */
export type Extra = Readonly<Record<string, unknown>>;

import type { Matrix } from "@kinda-sketchy/geometry";
export { IDENTITY, type Matrix } from "@kinda-sketchy/geometry";

interface ObjectBase {
  readonly id: Id;
  readonly name?: string;
  readonly transform: Matrix;
  /** 0 to 1. */
  readonly opacity: number;
  readonly visible: boolean;
  /** Cannot be selected on the canvas. */
  readonly locked: boolean;
  readonly extra?: Extra;
}

/** Colours are "#rrggbb". Null means none. */
export interface Paint {
  readonly fill: string | null;
  readonly stroke: string | null;
  /** In canvas pixels, centred on the outline. */
  readonly strokeWidth: number;
}

/** Shapes keep their own measurements until their points are edited, so a rectangle stays a rectangle. */
export interface Rectangle extends ObjectBase, Paint {
  readonly type: "rect";
  readonly width: number;
  readonly height: number;
  readonly radius: number;
}

export interface Ellipse extends ObjectBase, Paint {
  readonly type: "ellipse";
  readonly width: number;
  readonly height: number;
}

/** A regular polygon stretched to fill its box. */
export interface Polygon extends ObjectBase, Paint {
  readonly type: "polygon";
  readonly width: number;
  readonly height: number;
  readonly sides: number;
}

export interface Line extends ObjectBase {
  readonly type: "line";
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly stroke: string;
  readonly strokeWidth: number;
}

export type Shape = Rectangle | Ellipse | Polygon | Line;

/** A point on an outline. Handles are offsets from the point, and a zero handle makes a sharp corner on that side. */
export interface PathNode {
  readonly x: number;
  readonly y: number;
  readonly inX: number;
  readonly inY: number;
  readonly outX: number;
  readonly outY: number;
}

/** An outline of points and curves. A shape becomes one when its points are edited. */
export interface PathShape extends ObjectBase, Paint {
  readonly type: "path";
  readonly nodes: readonly PathNode[];
  /** Joins the last point back to the first. */
  readonly closed: boolean;
  /**
   * Closed outlines inside it that are left empty, such as the middle of a letter O. They turn the opposite way to
   * the outline around them, so the non-zero rule leaves them unfilled.
   */
  readonly holes: readonly (readonly PathNode[])[];
}

export interface Group extends ObjectBase {
  readonly type: "group";
  readonly children: readonly SceneObject[];
}

/** A point on the line through the middle of a stroke. Handles are offsets from the point. */
export interface StrokeNode {
  readonly x: number;
  readonly y: number;
  readonly inX: number;
  readonly inY: number;
  readonly outX: number;
  readonly outY: number;
  /** 0 to 1, from the pen, or from speed with a mouse or trackpad. */
  readonly pressure: number;
  /** Set by editing the width by hand. 1 leaves it to the brush and pressure. */
  readonly width: number;
}

/** How a stroke is drawn: a solid inked line, soft pencil marks, or a flat wash of colour. */
export type BrushKind = "ink" | "pencil" | "colour";

/** A copy of the settings the stroke was drawn with, so changing a brush does not change old drawings. */
export interface BrushSettings {
  /** The preset it came from. */
  readonly id: string;
  readonly kind: BrushKind;
  /** The widest the line gets, in canvas pixels, before the stroke's transform. */
  readonly size: number;
  /** How much pressure, or speed with a mouse, changes the width. 0 keeps it even, 1 lets it reach nothing. */
  readonly pressure: number;
  /** How much the ends narrow to a point, from 0, round ends, to 1. */
  readonly taper: number;
  /** 0 to 1. Overlapping parts of one stroke do not build up. */
  readonly opacity: number;
  readonly extra?: Extra;
}
export interface Stroke extends ObjectBase {
  readonly type: "stroke";
  readonly color: string;
  readonly brush: BrushSettings;
  /** Makes the texture the same on every redraw. */
  readonly seed: number;
  /** How far along the original stroke this one begins, so the texture does not jump when a stroke is cut. */
  readonly start: number;
  /** Ends left by cutting, at the start and the end. They stay round instead of tapering. */
  readonly blunt: readonly [boolean, boolean];
  readonly nodes: readonly StrokeNode[];
}

/** An object type from a newer version. It is not drawn, and it is saved again as it was. */
export interface UnknownObject {
  readonly type: "unknown";
  readonly id: Id;
  readonly originalType: string;
  readonly extra: Extra;
}

/** Later objects in a list are drawn on top. */
export type SceneObject = Group | Stroke | Shape | PathShape | UnknownObject;

/** Objects that can be selected, moved and drawn. */
export type KnownObject = Exclude<SceneObject, UnknownObject>;

export interface Layer {
  readonly id: Id;
  readonly name: string;
  readonly visible: boolean;
  readonly locked: boolean;
  readonly opacity: number;
  readonly objects: readonly SceneObject[];
  readonly extra?: Extra;
}

/** A vertical guide ("x") sits at a distance across, a horizontal one ("y") at a distance down. */
export interface Guide {
  readonly id: Id;
  readonly axis: "x" | "y";
  readonly at: number;
}

export interface Canvas {
  readonly id: Id;
  readonly width: number;
  readonly height: number;
  /** Null leaves the canvas see-through. */
  readonly background: string | null;
  readonly layers: readonly Layer[];
  /** Straight lines to line things up against. Not drawn in exports. */
  readonly guides: readonly Guide[];
  readonly extra?: Extra;
}

/** A canvas as the project lists it. The name is here so that the list has its own undo. */
export interface CanvasEntry {
  readonly id: Id;
  readonly name: string;
  readonly extra?: Extra;
}

export interface Project {
  readonly id: Id;
  readonly name: string;
  readonly colorSpace: "srgb";
  readonly canvases: readonly CanvasEntry[];
  readonly extra?: Extra;
}

export interface DocumentState {
  readonly project: Project;
  /** Includes canvases that were deleted this session, so undo brings them back as they were. */
  readonly canvases: Readonly<Record<Id, Canvas>>;
}
