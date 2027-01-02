// What a project is made of. Plain data only: it changes through edits (edits.ts) and is never altered in place.

export type Id = string;

/** Fields a newer version of the app wrote that this one does not know. Kept and saved again. */
export type Extra = Readonly<Record<string, unknown>>;

import type { Matrix } from "@kinda-sketchy/geometry";
export { IDENTITY, type Matrix } from "@kinda-sketchy/geometry";

/** How something mixes with what is under it. */
export type BlendMode = "normal" | "multiply" | "screen" | "overlay" | "darken" | "lighten" | "add" | "difference";

export const BLEND_MODES: readonly BlendMode[] = [
  "normal",
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "add",
  "difference",
];

/**
 * What an object or layer does to the things clipped to it: masks them instead of being drawn with them.
 * "alpha" shows them where it has paint, "luminance" where it is light, and the "-out" pair are those inverted.
 * Set on something with nothing clipped to it, it is ignored and the object is drawn as usual.
 */
export type MaskKind = "alpha" | "luminance" | "alpha-out" | "luminance-out";

export const MASK_KINDS: readonly MaskKind[] = ["alpha", "luminance", "alpha-out", "luminance-out"];

/** How an object or layer is combined with what is under it. Left out, it is drawn normally and not clipped. */
export interface Compositing {
  /** Missing means normal. */
  readonly blend?: BlendMode;
  /**
   * Shown only where the nearest unclipped object or layer below it in the same list has paint, like a clipping mask.
   * With nothing below to clip to, it is drawn as usual.
   */
  readonly clip?: boolean;
  /** Missing means it is drawn like anything else. */
  readonly mask?: MaskKind;
}

/**
 * A copy made by symmetry: which set of copies it belongs to, and which of the mirrors made it, 0 being the one
 * that was drawn. While the canvas still has that symmetry, an edit to one copy is mirrored onto the rest.
 */
export interface Mirror {
  readonly set: Id;
  readonly at: number;
}

interface ObjectBase extends Compositing {
  /** Blur, shadow and the rest, in the order they are applied. Missing means none. */
  readonly effects?: readonly Effect[];
  readonly id: Id;
  readonly name?: string;
  /** Set only on artwork made with symmetry on, and taken off again as soon as the symmetry moves or goes. */
  readonly mirror?: Mirror;
  readonly transform: Matrix;
  /** 0 to 1. */
  readonly opacity: number;
  readonly visible: boolean;
  /** Cannot be selected on the canvas. */
  readonly locked: boolean;
  readonly extra?: Extra;
}

/** What every effect carries. */
interface EffectBase {
  readonly id: Id;
  /** Off keeps the settings but draws nothing, so an effect can be put aside without losing it. */
  readonly on: boolean;
  readonly extra?: Extra;
}

/** Softens what it is on. The radius is how far the softness reaches, in canvas pixels. */
export interface Blur extends EffectBase {
  readonly kind: "blur";
  readonly radius: number;
}

/** A copy behind, moved and softened. */
export interface Shadow extends EffectBase {
  readonly kind: "shadow";
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  /** Grows the shape before it is softened, so a shadow can be fatter than what casts it. */
  readonly spread: number;
  /** "#rrggbb" or "#rrggbbaa". */
  readonly colour: string;
}

/** A shadow in every direction at once, drawn behind the shape or inside its edge. */
export interface Glow extends EffectBase {
  readonly kind: "glow";
  readonly radius: number;
  readonly colour: string;
  readonly inside: boolean;
}

/** A band of colour around the edge, in canvas pixels. */
export interface OutlineEffect extends EffectBase {
  readonly kind: "outline";
  readonly width: number;
  readonly colour: string;
}

/** Colour changed with one matrix. Every number is 0 for no change. */
export interface Adjust extends EffectBase {
  readonly kind: "adjust";
  /** -1 to 1. */
  readonly brightness: number;
  /** -1 to 1. */
  readonly contrast: number;
  /** -1 to 1, where -1 is grey. */
  readonly saturation: number;
  /** Degrees, -180 to 180. */
  readonly hue: number;
  /** Mixes a colour over what is there. Missing means none. */
  readonly tint?: { readonly colour: string; readonly amount: number };
}

export type Effect = Blur | Shadow | Glow | OutlineEffect | Adjust;
export type EffectKind = Effect["kind"];
export const EFFECT_KINDS: readonly EffectKind[] = ["blur", "shadow", "glow", "outline", "adjust"];

/** The widest a blur or glow is allowed to be, in canvas pixels. Past this a frame takes longer than it is worth. */
export const EFFECT_RADIUS_MAX = 200;

export interface GradientStop {
  /** 0 at the start of the gradient to 1 at the end. */
  readonly at: number;
  readonly colour: string;
}

/**
 * Colour that changes across a shape. Points are in the shape's own space, so the gradient moves and turns with it.
 * A linear gradient runs from `from` to `to`. A radial one is centred on `from` and reaches `to`.
 */
export interface Gradient {
  readonly kind: "linear" | "radial";
  readonly from: { readonly x: number; readonly y: number };
  readonly to: { readonly x: number; readonly y: number };
  /** Two or more, in order. */
  readonly stops: readonly GradientStop[];
}

export type Fill = string | Gradient;

/** Colours are "#rrggbb", or "#rrggbbaa" when see-through. Null means none. */
export interface Paint {
  readonly fill: Fill | null;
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

/** The font a text box asks for. It is kept as asked even on a computer that has not got it. */
export interface TextFont {
  readonly family: string;
  /** 100 to 900. */
  readonly weight: number;
  readonly italic: boolean;
}

export type TextAlign = "left" | "centre" | "right";

/**
 * Words in a box. The text wraps to the box's width; the height is the box's own, which the app grows to fit while
 * the words are typed, so a box opened on a computer without the font keeps the size it was laid out at.
 */
export interface TextBox extends ObjectBase, Paint {
  readonly type: "text";
  readonly text: string;
  readonly font: TextFont;
  /** The height of the font, in canvas pixels. */
  readonly size: number;
  /** A multiple of the font's own line. */
  readonly lineHeight: number;
  /** Added after every letter, in canvas pixels. */
  readonly letterSpacing: number;
  readonly align: TextAlign;
  readonly width: number;
  readonly height: number;
}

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
  /** Set by editing the opacity by hand, 0 to 1. Left out where the whole stroke is as solid as its brush. */
  readonly opacity?: number;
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
/**
 * A picture to draw over, kept in the project's references folder. It is drawn on the canvas but left out of every
 * export. `width` and `height` are its size in pixels; the transform places and scales it.
 */
export interface Reference extends ObjectBase {
  readonly type: "reference";
  /** Its name in the references folder. */
  readonly file: string;
  readonly width: number;
  readonly height: number;
}

export type SceneObject = Group | Stroke | Shape | PathShape | TextBox | Reference | UnknownObject;

/** Objects that can be selected, moved and drawn. */
export type KnownObject = Exclude<SceneObject, UnknownObject>;

export interface Layer extends Compositing {
  /** Applied to the whole layer once it is drawn. Missing means none. */
  readonly effects?: readonly Effect[];
  readonly id: Id;
  readonly name: string;
  readonly visible: boolean;
  readonly locked: boolean;
  readonly opacity: number;
  readonly objects: readonly SceneObject[];
  readonly extra?: Extra;
}

/**
 * A vertical guide ("x") sits at a distance across, a horizontal one ("y") at a distance down. Turned, it still
 * passes through that place and leans by its angle, so every guide is one axis and one distance however it lies.
 */
export interface Guide {
  readonly id: Id;
  readonly axis: "x" | "y";
  readonly at: number;
  /**
   * Degrees the guide is turned from straight, clockwise on screen. Left out, it is straight, which is every
   * guide written before angles. Kept just inside a quarter turn, since at a quarter turn it is the other axis.
   */
  readonly angle?: number;
}

/** How far a guide can be turned each way. At 90 an "x" guide would be a "y" guide, written two ways. */
export const GUIDE_ANGLE_MAX = 89;

/** An angle kept inside what a guide allows, rounded to whole degrees. */
export const guideAngle = (degrees: number) =>
  Math.max(-GUIDE_ANGLE_MAX, Math.min(GUIDE_ANGLE_MAX, Math.round(degrees))) || 0;

/** A point that receding lines run towards. One sitting on the horizon has no `y` and follows it. */
export interface VanishingPoint {
  readonly id: Id;
  readonly x: number;
  /** Left out when it sits on the horizon. */
  readonly y?: number;
  /** The colour its lines are drawn in, as `#rrggbb`. Left out, it takes the usual one for its place. */
  readonly colour?: string;
}

/**
 * Lines receding towards one, two or three vanishing points, with an eye line across the canvas.
 * Drawn to line artwork up against and to snap to, and never exported.
 */
export interface Perspective {
  /** The eye line, in canvas pixels down. */
  readonly horizon: number;
  /** One to three. */
  readonly points: readonly VanishingPoint[];
  /** How many lines each point draws out across the canvas. */
  readonly rays: number;
  /** How plainly the lines are drawn, from see-through to solid. */
  readonly opacity: number;
  /** Whether a drawn line is pulled onto a receding line it is already close to. */
  readonly snap: boolean;
  /** Stops the vanishing points and the eye line being taken hold of by accident. */
  readonly locked: boolean;
  readonly extra?: Extra;
}

/**
 * The colour each vanishing point starts in, after the three axes of a view into depth: across in red,
 * up in green and back in blue. A fourth point is impossible, so three is all it ever needs.
 */
export const VANISHING_COLOURS: readonly string[] = ["#e05252", "#52b45e", "#5a86e0"];

/** How plainly a new perspective's lines are drawn. */
export const DEFAULT_PERSPECTIVE_OPACITY = 0.5;

/**
 * Copies of new artwork, mirrored or turned about a point. A canvas has one or none, and having one means
 * it is in use: anything drawn arrives as separate copies. The lines are drawn on screen and never exported.
 */
export type SymmetryKind = "vertical" | "horizontal" | "quadrant" | "radial";
export const SYMMETRY_KINDS: readonly SymmetryKind[] = ["vertical", "horizontal", "quadrant", "radial"];

export interface Symmetry {
  readonly kind: SymmetryKind;
  /** The point the copies are mirrored or turned about, in canvas pixels. */
  readonly x: number;
  readonly y: number;
  /** For "radial" only: how many ways round, counting the original. */
  readonly ways: number;
  readonly extra?: Extra;
}

export const DEFAULT_WAYS = 6;
export const WAYS_MIN = 2;
export const WAYS_MAX = 32;

/** How many lines a new perspective draws from each vanishing point. */
export const DEFAULT_RAYS = 12;
export const RAYS_MIN = 3;
export const RAYS_MAX = 72;

/** What an exported asset is for. See docs/decisions/0007-asset-package.md. */
export type AssetKind = "portrait" | "sprite" | "prop" | "background" | "image";
export const ASSET_KINDS: readonly AssetKind[] = ["portrait", "sprite", "prop", "background", "image"];

/** A point measured from a region's top left, in canvas pixels. */
export interface RegionPoint {
  readonly x: number;
  readonly y: number;
}

/**
 * A named part of the canvas that exports as an image. Regions never own artwork: they say what to draw and where.
 * The box is in whole canvas pixels.
 */
export interface Region {
  readonly id: Id;
  readonly name: string;
  readonly tags: readonly string[];
  /** What the asset is for. Missing works it out: a kind tag, the canvas's default, then sprite or image. */
  readonly kind?: AssetKind;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** The point the image is held by, such as the feet. Missing means none. */
  readonly pivot?: RegionPoint;
  /** The layers and groups to draw. Missing means everything, including the background. */
  readonly scope?: readonly Id[];
  /** Cut away see-through edges, keeping where the image sat. */
  readonly trim: boolean;
  /** Whether Export includes it. */
  readonly include: boolean;
  /**
   * Where the image goes in a packed picture, set by hand, in the picture's own pixels. Missing lets the packer
   * choose, which is what every region does until someone pins one down. The size is the image's own.
   */
  readonly place?: AtlasPlace;
  readonly extra?: Extra;
}

/** A place in a packed picture, counting pages from 1 as the file names do. */
export interface AtlasPlace {
  readonly page: number;
  readonly x: number;
  readonly y: number;
}

/**
 * How a canvas exports: a profile, and any of its settings changed for this canvas. Kept with the canvas so that
 * exporting again gives the same files. Settings left out take the profile's.
 */
export interface ExportSettings {
  /** "images" or "sprites". A name this version does not know exports as "images". */
  readonly profile: string;
  /** Image pixels for each canvas pixel. */
  readonly scale?: number;
  /** File names, with {canvas}, {region}, {layer}, {tag} and {scale} filled in. */
  readonly pattern?: string;
  /** One image for each visible layer instead of one flattened image. */
  readonly byLayer?: boolean;
  /** Pack the images into shared pictures. */
  readonly atlas?: boolean;
  /** The largest atlas picture, in pixels across. */
  readonly maxSize?: number;
  /** See-through pixels between packed images. */
  readonly padding?: number;
  /** Pixels each packed image's edge is copied outward, so filtering never reaches a neighbour. */
  readonly extrude?: number;
  /** Atlas pictures are a power of two across and down. */
  readonly powerOfTwo?: boolean;
  /** The kinds of asset to export. */
  readonly kinds?: readonly AssetKind[];
  /** The kind a region of no kind of its own takes, instead of sprite or image. */
  readonly defaultKind?: AssetKind;
  readonly extra?: Extra;
}

/** One step of a sequence. Several steps may show the same region. */
export interface SequenceFrame {
  readonly id: Id;
  readonly region: Id;
  /** How many frames it shows for, at the sequence's rate. Missing means 1. */
  readonly hold?: number;
  readonly extra?: Extra;
}

/**
 * Frames played in order. A frame points at a region and owns no artwork. A region with a scope draws that frame's
 * own groups, as when every frame is drawn in the same place; one without draws whatever is in its box, as on a sheet.
 */
export interface Sequence {
  readonly id: Id;
  readonly name: string;
  /** Frames a second. */
  readonly fps: number;
  readonly loop: boolean;
  readonly frames: readonly SequenceFrame[];
  readonly extra?: Extra;
}

export const DEFAULT_FPS = 12;

export const DEFAULT_EXPORT: ExportSettings = { profile: "images" };

export interface Canvas {
  readonly id: Id;
  readonly width: number;
  readonly height: number;
  /** Null leaves the canvas see-through. */
  readonly background: string | null;
  readonly layers: readonly Layer[];
  /** Straight lines to line things up against. Not drawn in exports. */
  readonly guides: readonly Guide[];
  /** Receding lines to line things up against, or null when the canvas has none. Not drawn in exports. */
  readonly perspective: Perspective | null;
  /** Mirrored or turned copies of new artwork, or null when the canvas has none. Not drawn in exports. */
  readonly symmetry: Symmetry | null;
  /** In the order they are listed and exported. */
  readonly regions: readonly Region[];
  readonly sequences: readonly Sequence[];
  readonly export: ExportSettings;
  readonly extra?: Extra;
}

/**
 * Canvases of one subject, such as a character or a place. A group holds no canvases itself: a canvas names the
 * group it is in, so moving one is a change to that canvas's entry alone.
 */
export interface CanvasGroup {
  readonly id: Id;
  readonly name: string;
  readonly extra?: Extra;
}

/** A canvas as the project lists it. The name is here so that the list has its own undo. */
export interface CanvasEntry {
  readonly id: Id;
  readonly name: string;
  /** The group it is in. Missing means it is in none. */
  readonly group?: Id;
  readonly extra?: Extra;
}

/** A colour in a palette, with an optional name such as "Skin shadow". */
export interface Swatch {
  readonly colour: string;
  readonly name?: string;
}

export interface PaletteGroup {
  readonly id: Id;
  readonly name: string;
  readonly swatches: readonly Swatch[];
}

/** Colours to pick from, shared by every canvas in the project. Each is a file of its own. */
export interface Palette {
  readonly id: Id;
  readonly name: string;
  readonly groups: readonly PaletteGroup[];
  readonly extra?: Extra;
}

export interface Project {
  readonly id: Id;
  readonly name: string;
  readonly colorSpace: "srgb";
  /** In the order they are shown. Canvases in no group are shown above them all. */
  readonly groups: readonly CanvasGroup[];
  readonly canvases: readonly CanvasEntry[];
  readonly palettes: readonly Palette[];
  readonly extra?: Extra;
}

export interface DocumentState {
  readonly project: Project;
  /** Includes canvases that were deleted this session, so undo brings them back as they were. */
  readonly canvases: Readonly<Record<Id, Canvas>>;
}
