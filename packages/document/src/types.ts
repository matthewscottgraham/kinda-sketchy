// What a project is made of. Plain data only: it changes through edits (edits.ts) and is never altered in place.

export type Id = string;

/** Fields a newer version of the app wrote that this one does not know. Kept and saved again. */
export type Extra = Readonly<Record<string, unknown>>;

/** [a, b, c, d, e, f], as in SVG and Canvas. */
export type Matrix = readonly [number, number, number, number, number, number];
export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

interface ObjectBase {
  readonly id: Id;
  readonly name?: string;
  readonly transform: Matrix;
  /** 0 to 1. */
  readonly opacity: number;
  readonly extra?: Extra;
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

/** A copy of the settings the stroke was drawn with, so changing a brush does not change old drawings. */
export interface BrushSettings {
  readonly id: string;
  readonly size: number;
  readonly extra?: Extra;
}

export interface Stroke extends ObjectBase {
  readonly type: "stroke";
  readonly color: string;
  readonly brush: BrushSettings;
  /** Makes the texture the same on every redraw. */
  readonly seed: number;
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
export type SceneObject = Group | Stroke | UnknownObject;

export interface Layer {
  readonly id: Id;
  readonly name: string;
  readonly visible: boolean;
  readonly locked: boolean;
  readonly opacity: number;
  readonly objects: readonly SceneObject[];
  readonly extra?: Extra;
}

export interface Canvas {
  readonly id: Id;
  readonly width: number;
  readonly height: number;
  readonly layers: readonly Layer[];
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
