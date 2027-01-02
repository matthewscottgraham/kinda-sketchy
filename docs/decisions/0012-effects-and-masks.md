# 0012: Effects and masks

**Status:** proposed, 2 January 2027. It plans milestone 13.

Milestone 13 puts blur, shadow, glow, outline and colour adjustments on objects and layers, adds masks that are
not themselves drawn, lets a drawing be pushed onto a palette, reads and writes palette files, and decides what to
do about Display P3. This proposes what an effect is, how it is drawn, how it comes out of every export, and what
it costs.

## What is hard here

An effect is the first thing in the app whose result is not a shape. Everything drawn so far is paint inside an
outline, and three parts lean on that: `changedArea` redraws only the part of the canvas that changed, the
exporter trims see-through edges off a region, and hit testing asks whether a point is inside an outline. A blur
of 20 paints 60 pixels outside the shape, a shadow paints somewhere else entirely, and neither can be hit tested.
Each of those three has to learn how far an effect reaches.

The second hard part is that an effect has to look the same at every size. A region exported at four times the
canvas size must hold the same picture as the screen at four times zoom, or the acceptance test fails. That rules
out measuring a blur in screen pixels anywhere in the app.

The third is speed. An effect forces the drawing engine to gather what is under it into a layer of its own, which
is the one thing the renderer has been careful to avoid doing often.

## What the engine gives

Checked in this build of CanvasKit, not assumed: `ImageFilter.MakeBlur`, `MakeDropShadow`, `MakeDropShadowOnly`,
`MakeDilate`, `MakeErode`, `MakeColorFilter`, `MakeCompose` and `MakeBlend` are all there, as are
`ColorFilter.MakeMatrix`, `MakeBlend` and `MakeCompose`, and `RuntimeEffect.Make` for anything they cannot do.
Every effect below is one of those, so nothing needs a shader written by hand.

Skia applies an image filter through the current matrix, so a blur of 8 canvas pixels is 8 canvas pixels at any
zoom and any export scale. That is what makes the acceptance test reachable, and it is tested rather than trusted.

## Where the code lives

- `packages/document`: what an effect is, and the file format for it. No drawing.
- `packages/render/src/effects.ts`: an effect list becomes one CanvasKit image filter, cached per object.
- `packages/render/src/changed.ts`: how far an effect reaches, so the right part of the canvas is redrawn.
- `packages/geometry/src/colour.ts`: Oklab, and the nearest swatch to a colour. It has the colour maths already.
- `packages/exchange/src/palettes.ts`: palette files in and out. It is the package that already reads and writes
  files for the outside world.
- `packages/svg`: effects written as SVG filters, and read back where they are ours.
- `apps/studio`: the Effects panel, Remap Colours, and the palette file commands.

## What an effect is

```ts
export type Effect = Blur | Shadow | Glow | OutlineEffect | Adjust;

interface EffectBase {
  readonly id: Id;
  /** Off keeps the settings but draws nothing, so an effect can be tried and put aside. */
  readonly on: boolean;
  readonly extra?: Extra;
}

/** Softens everything under it. The radius is how far the softness reaches, in canvas pixels. */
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
  /** "#rrggbbaa". */
  readonly colour: string;
}

/** A shadow in every direction at once, drawn behind or inside. */
export interface Glow extends EffectBase {
  readonly kind: "glow";
  readonly radius: number;
  readonly colour: string;
  readonly inside: boolean;
}

/** A band of colour around the edge. */
export interface OutlineEffect extends EffectBase {
  readonly kind: "outline";
  readonly width: number;
  readonly colour: string;
}

/** Colour changed with one matrix. Each is 0 for no change. */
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
  /** Mixes a colour over what is there, 0 to 1. Missing means none. */
  readonly tint?: { readonly colour: string; readonly amount: number };
}
```

`effects?: readonly Effect[]` goes on `ObjectBase` and on `Layer`, next to `blend` and `clip`, and the list is
applied in order, each taking what the one before it made. Missing means none, so every file written so far reads
back unchanged and every object without effects costs nothing.

One effect of a kind is not enforced: two blurs or three shadows are allowed, because people do that on purpose.
Saved effect styles are out of this milestone, as the roadmap says.

## Drawing them

The renderer already draws an object through `withOpacity`, which opens a layer when it has to. Effects use the
same door: when an object has effects that are on, it is drawn into a layer whose paint carries the image filter,
and the filter runs when the layer is put down.

| Effect | Built as |
|---|---|
| Blur | `MakeBlur(sigma, sigma, Decal, input)`, `sigma = radius / 2`, as the web does it |
| Shadow | `MakeDropShadow(x, y, sigma, sigma, colour, spread ? MakeDilate(spread, spread, input) : input)` |
| Glow, behind | `MakeBlend(SrcOver, MakeDropShadowOnly(0, 0, sigma, sigma, colour, input), input)` |
| Glow, inside | the same shadow-only filter, kept inside the shape with `SrcIn`, drawn over `input` |
| Outline | `MakeDilate(width, width, input)` filled with the colour, then `MakeBlend(SrcOver, that, input)` |
| Adjust | `MakeColorFilter(ColorFilter.MakeMatrix(m), input)` |

The adjustment matrix is built once from the five numbers, in that order: brightness, contrast, saturation, hue,
tint. The maths is in `packages/document`, not the renderer, so SVG export writes the same matrix rather than a
second guess at it.

Filters are cached per object in a `WeakMap`, beside the paths and paints already cached there, and thrown away
with the object when the object is replaced, which is what an edit does.

### How far it reaches

`reachOf` in `changed.ts` gains the effects, in canvas pixels before the object's transform:

- blur: `radius * 1.5` (three sigmas, which is where a Gaussian stops showing)
- shadow: `hypot(x, y) + spread + radius * 1.5`
- glow behind: `radius * 1.5`; inside: nothing
- outline: `width`
- adjust: nothing

A layer's effects grow the whole layer, so a change inside a layer with a blur redraws the layer's own bounds
grown by its reach. `paintedBounds` uses the same number, so a trimmed export keeps the shadow.

### What a click does

Hit testing ignores effects and masks: a point inside the shape picks the object, whether or not the mask shows it
and wherever the shadow fell. Anything else makes a fully masked object impossible to pick on the canvas, and a
blurred object hard to hit at its edge. The Layers panel is the other way in, as before.

## Masks

Clipping is already in the app: an object marked `clip` shows only where the nearest unclipped object below it
has paint, and a layer does the same. A mask is that with two changes: the thing doing the masking is not drawn,
and it may work by lightness instead of by cover.

```ts
/** On the object that others are clipped to: it masks them instead of being drawn with them. */
export type MaskKind = "alpha" | "luminance" | "alpha-out" | "luminance-out";
```

`mask?: MaskKind` goes on `Compositing`, so objects and layers both take it. `alpha` shows what is clipped to it
where it has paint; `luminance` where it is light; the `-out` pair are those inverted. Set on something that has
nothing clipped to it, it is ignored and the object is drawn as usual, the same rule `clip` already follows.

This keeps one idea in the document, and `drawStack` learns one thing: when the base carries `mask`, draw it into
the mask layer only, not into the picture. Convert to Mask and Release Mask in the Object menu set and clear the
flag on the selection.

A mask by lightness needs the base drawn through a colour matrix that moves lightness into alpha, which is a
`ColorFilter.MakeMatrix`, the same door as the adjustments.

## Colour adjustments against palette remap

They are different jobs and both are asked for. An adjustment is an effect: live, editable and reversible. A
remap changes the colours in the artwork for good, in one undo step.

- **Remap Colours…** lists every colour in the selection, or in the canvas when nothing is selected, each with how
  many objects use it and a target to set. The target is picked from a palette swatch or the colour picker. Fill,
  outline, gradient stops, stroke colour and text colour are all covered.
- **Map to Palette…** takes a palette and pushes every colour onto its nearest swatch. Nearest is in Oklab, not in
  RGB, because RGB distance puts a dark blue next to a dark green. The dialog shows the before and after of every
  colour it is about to change, and nothing is changed until it is accepted.

## Palette files

`packages/exchange/src/palettes.ts` reads and writes:

| Format | In | Out | Note |
|---|---|---|---|
| `.gpl` | yes | yes | GIMP and Inkscape. Plain text, one colour a line, names kept |
| `.hex` / `.txt` | yes | yes | One `rrggbb` a line. What Lospec gives |
| `.json` | yes | yes | Ours, with groups, which no other format holds |
| `.ase` | to settle | to settle | Adobe. Binary, documented, needs a reader of its own |

Import makes a palette named after the file, with its groups where the format has them and one group where it does
not. Export writes the palette shown. A colour with alpha is written without it in `.gpl` and `.hex`, which cannot
hold it, and that is counted on a loss report as everywhere else.

## Effects in exports

- **Images and the asset package**: the renderer draws them, so they are already right. The region's box grows by
  the reach when the region is trimmed.
- **SVG**: each effect becomes a `<filter>` on the element. Blur is `feGaussianBlur`, shadow is `feDropShadow`,
  glow is `feGaussianBlur` with `feFlood` and `feComposite`, outline is `feMorphology` with `feFlood`, and an
  adjustment is `feColorMatrix` with the matrix the renderer used. A mask becomes `<mask>`, with
  `mask-type="luminance"` or `"alpha"`. Filters are written once each and shared by id where two objects carry
  the same settings.
- **Reading SVG back**: a filter we wrote comes back as the effect it was, by its id and shape. Anything else is
  counted on the loss report as now. A `<mask>` comes back as a mask.

## Display P3

This is the part I would rather do last, and the part most likely to grow. What it touches: every colour in the
file, the picker, the renderer's surface, the fill tool's raster, every image written, and the tests that compare
pixels. [The architecture](../ARCHITECTURE.md) put it after the first release for that reason, and the first
release has happened.

What I would build:

1. `project.colorSpace` takes `"display-p3"` beside `"srgb"`. Colours stay `#rrggbb` and mean what they mean in
   the project's space, which is how every other app holding hex in a wide space does it.
2. The drawing surface is made in that space. CanvasKit has `ColorSpace.DISPLAY_P3`, which the renderer passes
   when it makes its surface.
3. Exported PNGs carry the profile. CanvasKit's encoder does not attach one, so the chunk is written on the Rust
   side, where the file is already being handled. This is the piece I am least sure of and would measure first.
4. The picker shows which space it is in, and says when a colour typed in is outside sRGB.
5. Changing a project from one space to the other is not offered. A project is made in one space and stays there.

If that reads as too much for this milestone, the honest alternative is to move it to its own small milestone
after 13 and leave the field in the file format, which costs nothing now.

## Speed

Every effect is a layer, and a layer is a surface allocation and a blit. What keeps it usable:

- The filter for an object is built once and cached, not rebuilt each frame.
- Only the changed area is redrawn, which is what the reach work above is for.
- A blur's radius is capped at 200 canvas pixels in the interface, which is past anything useful and short of
  what makes a frame take a second.
- The Effects panel shows a count when a canvas has more than, say, 20 effects on, as a quiet warning.

Measured before and after on the three sample canvases, with a note of the frame time in the roadmap, the way the
pencil texture was measured.

## Checking it

- Each effect on a plain square, drawn at 1, 2 and 4 times, each compared against the same drawing scaled by the
  same amount, within a tolerance for filtering. This is the acceptance test, and it is what catches an effect
  measured in screen pixels by mistake.
- A region exported at 2 times, compared against the renderer's own picture of it, so export and screen agree.
- The reach: a shadow far outside its shape still redraws, tested through `changedArea` rather than by eye.
- Masks: alpha, luminance and both inversions, on an object and on a layer, drawn and compared.
- Remap and Map to Palette: the colours in the document afterwards, and one undo step.
- Palette files: a round trip through each format, and one real `.gpl` out of Inkscape and one `.hex` from Lospec
  as samples.
- SVG: effects written, read back, and compared; and one file opened in a browser and looked at.

## Building it

1. The effect types, the file format, and the adjustment matrix, with tests. Nothing drawn yet.
2. Drawing them: the filter chain, the cache, the reach, and the scale tests.
3. The Effects panel: add, reorder, turn off, delete, and the fields for each kind.
4. Masks: the flag, `drawStack`, the two menu commands, and the tests.
5. Remap Colours and Map to Palette, with Oklab in geometry.
6. Palette files in and out.
7. Effects and masks in SVG, both ways.
8. Display P3, if it stays in this milestone.

Each step leaves the app able to do something, so the milestone can stop after any of them.

## To settle

1. Effects on objects and layers, but not on a canvas as a whole. Right?
2. Inside glow and inside shadow: I have planned inside glow and left inside shadow out. Do you want both?
3. Palette remap in two commands, Remap Colours for picking each one and Map to Palette for pushing the lot onto
   the nearest swatch. Or one dialog doing both?
4. `.ase` in and out, or is `.gpl`, `.hex` and our own `.json` enough?
5. Display P3 in this milestone, or its own milestone after it? The field goes in the file format either way.
6. Effects are written into SVG as filters rather than being baked into the shapes. Right? Baking would make a
   file every app reads the same way, at the cost of editing it afterwards.

## What was built

Built between 30 December 2026 and 3 January 2027, in the order the plan set out, apart from Display P3.

- Effects and masks are part of an object and of a layer, written into the project files and undone with it. An
  effect that is off is kept with its settings, so it can be turned back on.
- The renderer draws a list of effects as one image filter on one `saveLayer`, which also carries the opacity, so
  a semi-transparent object with a shadow is still one layer. The filter is built inside the object's own
  transform, so every size is in canvas pixels.
- The engine stretches its own filters by the matrix in force, dilate and erode included. Nothing had to be built
  per scale, and a run at 1, 2 and 4 times gives the same picture. This was measured, not assumed: the band of an
  outline is 6 canvas pixels wide at every scale.
- An export draws a margin past its box, the widest any effect in the canvas reaches, and cuts it off afterwards.
  Without it a blur at the edge of a region was missing what feeds it from outside.
- A canvas that holds an effect redraws in full rather than in parts: the changed area would have to take in
  everything the effect reaches, through every transform above it, and the saving is not worth that.
- Masks sit in the same place in the renderer as clipping: the base is not drawn, and what is clipped to it is cut
  down by where the base has paint, by how light it is, or by the opposite of either. A mask with nothing clipped
  to it is drawn as usual.
- Remap Colours and Map to Palette are one dialog, not two commands. Both work from the same list of every colour
  in the selection, or in the canvas when nothing is selected, and nothing changes until it is accepted. Nearest
  is in Oklab, as planned.
- Palettes are read and written as `.gpl`, `.hex` and this app's own `.json`, which is the only one that keeps
  groups and swatch names.
- SVG carries effects as filter primitives and this app's own list beside them, so a file that goes out and comes
  back is unchanged. Another app's filter is counted as lost. A mask goes out as an SVG mask, which this app does
  not read back, as clipping already does not.

## The six things, settled

1. Effects are a list on the object, each with its own id, and they are applied in the order they are listed.
2. The reach formulas in this plan are what the renderer and the export margin both use.
3. One dialog with a Map to Palette button, not two commands.
4. `.ase` is not read or written. It is binary, and its colours are in spaces this app does not keep.
5. Display P3 is a milestone of its own, now 19 on the roadmap. The `colorSpace` field stays as it is.
6. Effects are written into SVG as filters, not baked into the shapes, so they can still be edited.

