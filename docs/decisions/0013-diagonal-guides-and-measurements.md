# 0013: Diagonal guides and live measurements

**Status:** proposed, 3 January 2027. It finishes milestone 14.

Milestone 14 is part built: a canvas carries one perspective and one symmetry, the grid draws subdivisions, and
the Guides panel sets all three up. Two things are left, and this plans them: guides at any angle, and numbers on
screen while something is being drawn or dragged.

## What is hard here

Neither part is hard to draw. What is hard is that both touch the two places in the app that are easy to make
worse: snapping, which already has four kinds of target and a stated risk of too many snaps at once, and the
overlay, which is redrawn every frame while the pointer moves.

A straight guide today is an axis and a distance, and everything that reads one assumes that: snapping keeps two
sorted lists of numbers, one across and one down, and finds the nearest by a binary search. A line at 37 degrees
fits neither list. It has to be snapped to by projecting a point onto it, which is a different shape of
calculation, and it has to be kept out of the fast path so a canvas with no diagonal guides pays nothing.

Measurements are harder than they look for one reason: there is no text on the overlay. An overlay mark is a
path, a fill, a stroke and a dash, and the renderer draws it with the engine. Putting text there would mean a
font, a size in screen pixels, hinting and a colour for each theme, all of it in the renderer, for what is an
interface label rather than part of the picture.

## Where the code lives

- `packages/document`: the guide type, the edits that add, move and delete one, and the file format.
- `packages/geometry`: distance from a point to a line, and where two lines cross.
- `packages/editor`: snapping to a line at an angle, the guide handles on the overlay, and the measurements a
  tool reports while it is working.
- `packages/render`: drawing the diagonal guides, which is one more list of lines.
- `apps/studio`: the Guides panel's controls for them, the commands, and the measurement labels themselves.

## What a guide becomes

A guide keeps its axis and its distance and gains an angle:

```ts
export interface Guide {
  readonly id: Id;
  readonly axis: "x" | "y";
  readonly at: number;
  /**
   * Degrees the guide is turned from straight, clockwise on screen, from -89 to 89. Left out, it is straight,
   * which is every guide written before this.
   */
  readonly angle?: number;
}
```

An "x" guide runs down the canvas through `(at, 0)`; turned, it still passes through that point and leans by the
angle. A "y" guide runs across through `(0, at)` and leans the same way. This was chosen over a guide with a
point and a direction for three reasons: every guide already written reads back unchanged, the panel's list can
still be sorted by where a guide crosses the edge, and dragging a guide sideways is still moving one number.

The angle is limited to just under a quarter turn each way because at 90 degrees an "x" guide is a "y" guide, and
two ways of writing the same line is a bug waiting to be found. Turning past the limit is clamped.

### Making one

- **Dragging from a ruler** makes a straight guide, as now.
- **Turning one**: a guide picked up with {key:alt} held turns about where it crosses the canvas's edge instead
  of moving. The angle snaps to whole degrees, and to 0, 15, 30 and 45 while {key:shift} is held.
- **Guide at Angle...** in the Guides panel asks for an angle and a crossing point, for when a number is known.
- **Guide from Selection** takes the angle of the selected line or of the long side of the selection's box, which
  is how a guide usually gets its angle in practice: something is already drawn at the angle the rest must follow.

### What it does not do

Not in this milestone: guides that are a segment rather than a whole line, guides that belong to a layer,
guides that repeat at an interval, and guides that snap to each other.

## Snapping to a line at an angle

The sorted lists stay exactly as they are, and diagonal guides are a third kind of target beside them:

```ts
export interface SnapTargets {
  readonly xs: Float64Array;
  readonly ys: Float64Array;
  readonly points: readonly Point[];
  /** Guides at an angle, as a point on each and a unit direction. Empty in a canvas with none. */
  readonly lines: readonly { readonly at: Point; readonly dx: number; readonly dy: number }[];
  readonly grid: number | null;
}
```

A point snaps to a line by projecting onto it; the shift is the difference, and the line is reported so it can be
drawn while the snap holds. Order of preference, strongest first: a point, then a straight guide or an edge or a
centre, then a diagonal guide, then the grid. A diagonal guide sits below the straight ones because it is the
newest and least expected; it sits above the grid for the same reason the straight ones do.

Where two diagonal guides cross, and where one crosses a straight guide or an edge, is a point worth snapping to.
Those crossings are worked out once when a drag starts, with the rest of the targets, and only for guides whose
crossing falls inside the canvas. With the usual handful of guides that is a few dozen points, which the existing
point search handles without noticing.

The cost in a canvas with no diagonal guides is one empty array and one `if`, which is the point of keeping them
apart from the sorted lists.

## Live measurements

A tool that is working says what it would like shown, in canvas coordinates, and the interface draws it:

```ts
/** Numbers shown beside what is being drawn or dragged. In canvas pixels, placed by the interface. */
readonly measures?: readonly { readonly at: Point; readonly text: string }[];
```

They are drawn as HTML over the stage, not as overlay marks. That keeps fonts, theme colours and sharp text where
they already work, costs the renderer nothing, and means a measurement never ends up in an export by accident.
The labels are placed in screen pixels from the canvas point, nudged to stay inside the stage, and they do not
take the pointer.

What each tool reports:

- **Rectangle, ellipse, polygon and region**: width and height, beside the corner being dragged.
- **Line and pen**: the length of the segment and its angle from straight across, shown at its middle.
- **Move**: how far it has gone across and down.
- **Scale**: the new width and height, and the percentage of the old.
- **Turn**: the angle, from where the turn started.
- **Brush and eraser**: nothing. A measurement while sketching is noise, and this is a sketching app.
- **Selection, while nothing is being dragged**: the box's width and height, which answers "how big is this?"
  without a drag. This one can be turned off on its own, since it is the only one always on screen.

Numbers are rounded to the nearest pixel, or to one decimal place under 10, and angles to whole degrees. The unit
is the canvas pixel everywhere, because that is the only unit the app has.

A preference, kept on this computer with the other guide settings, turns measurements off altogether.

## Checking it

- Geometry: distance to a line, the crossing of two lines, and the clamp on the angle.
- Snapping: a point near a diagonal guide is pulled onto it; a point near both a straight and a diagonal guide
  takes the straight one; the grid is only used when nothing else is near; a canvas with no diagonal guides has
  an empty `lines` list and snaps exactly as it does today, which the existing tests already cover.
- Files: a guide with an angle goes out and comes back; a guide written before this reads as straight.
- Measurements: each tool reports what it should while it works and nothing when it is idle, with the rounding
  checked at the edges.
- By hand in the release app: a guide turned with {key:alt}, a line drawn along it, and the measurements read
  while each tool is used.

## Building it

1. The angle on a guide, in the type, the files and the panel's list, drawn by the renderer.
2. Turning a guide on the canvas, and the two commands that make one from an angle or from the selection.
3. Snapping to a diagonal guide, and to the crossings.
4. Measurements on the tools that report them, and the labels over the stage.
5. Help, the roadmap, and a look at the release app.

Each step leaves the app able to do something, so the milestone can stop after any of them.

## To settle

1. Is the angle on the existing guide right, or should a diagonal guide be its own thing in the file? The answer
   here is the angle, for the reasons above, but it is the one choice that is awkward to change later.
2. Should a diagonal guide snap a box, or only a point? This proposes a point only: pulling a box's corner onto a
   diagonal is rarely what is wanted, and it would fight the straight snapping on both axes.
3. Is the selection's size always on screen too much? It can be turned off, but the default matters.
4. Measurements in the canvas's pixels only, or should a region show its own pixels while it is being sized? The
   second is nicer for sprite work and is a small addition once the labels exist.

## What was built

Built on 3 January 2027, in four commits: the angle on a guide and how it is drawn, turning one and the two ways
of adding one at an angle, snapping, and the measurements.

A guide's angle is measured clockwise on screen, the way Rotate turns an object, which is why `guideAlong` and
`guideCrossing` live beside `guideLine` in the document package: the tool, the panel and the command all work the
angle out the same way, and none of them does the trigonometry itself. The one oddity of measuring clockwise from
two different axes is that the same lean reads positive on a guide across the canvas and negative on one down it.
That follows from the axes and is written down in the help rather than hidden by a second convention.

Snapping keeps a `lines` list beside the sorted arrays, and that list is empty unless a canvas has a guide that
leans, so nothing about the usual path changed. The crossings are worked out once, when the targets are built,
and only those that fall on the canvas are kept. A point still beats a line, so a crossing wins over either guide
through it.

## What was settled

1. A guide that leans is shown with the straight ones, at the same opacity and colour, and is dragged and turned
   with the Select tool. There is no separate list of them.
2. No, a box is not pulled onto a diagonal by its corners. Only a point is: the shape tools and the point tool,
   which is what `snapPoint` does, while `snapBox` stays on the two axes.
3. The selection's size is off to begin with, under View > Selection Size. The measurements that appear while
   something is being dragged are on, under View > Measurements, and both are remembered.
4. Canvas pixels only. A region being sized shows the same numbers as anything else; its own pixels would be a
   second unit in an app that has deliberately kept one.
