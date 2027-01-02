# 0010: SVG and sheets

**Status:** proposed, 2 January 2027. It answers prototype S6 and plans milestone 11.

Milestone 11 brings artwork in and out as SVG, and adds two smaller things that sit on the same ground: slicing a
sheet into regions, and laying an atlas out by hand. This proposes what SVG is kept, converted and lost, where the
code lives, and how the two smaller features work.

S6 asks for "a written list of what is kept, converted and lost". The tables below are that list, drawn from the SVG
specification and from what the three apps write. What it still wants is a real file out of each app to check it
against, which is the first thing I would ask for.

## Where the code lives

**I recommend a new package, `packages/svg`, allowed to import `geometry`, `document` and `brushes`.**

- The document must not learn a file format, and `exchange` is the asset package's home, with its own schema,
  validator and samples. Mixing a second format in would blur both.
- Nothing needs the renderer. Geometry's `Path` is already move, line, cubic and close, which is SVG's `M`, `L`, `C`
  and `Z`, so one writer turns any object into a `d` attribute and one parser turns a `d` back.
- `brushes` is wanted for `strokeOutline`, which already turns a stroke into the outline the renderer fills.

Parsing is our own, as the rest of the maths here is. The `d` grammar, the transform list and the handful of colour
spellings are small and well defined; an arc becomes cubics by the conversion in the specification's appendix. The
XML itself is read with `DOMParser`, which the web view has and the tests can be given.

## Import

### The page

| In the file | What happens |
|---|---|
| `viewBox` | Sets the canvas size. One user unit becomes one canvas pixel. |
| `width`, `height` in px or none | Used when there is no `viewBox`. |
| `width`, `height` in mm, cm, in, pt, pc | Converted at 96 pixels to the inch. |
| `width`, `height` as a percentage | Ignored, with a note. The `viewBox` decides. |
| `preserveAspectRatio` | Ignored, with a note. Nothing is letterboxed on import. |

Everything lands on one layer named after the file. Layers are this app's idea, not SVG's, and guessing them from
the group tree would be wrong as often as right.

### Shapes

| In the file | What it becomes |
|---|---|
| `rect`, with `rx` or `ry` | Rectangle. A differing `rx` and `ry` becomes a path, with a note. |
| `circle`, `ellipse` | Ellipse. |
| `line` | Line. |
| `polyline`, `polygon` | Path, open or closed. Not the app's Polygon, which is a regular one stretched to a box. |
| `path` | Path. Arcs and quadratics become cubics. |
| `g` | Group. |
| `svg` nested inside | Group, with a note where it clips. |
| `image` | Reference, with a note. The document has no raster artwork, only the reference pictures that exports leave out. A real image object is milestone 13's business, not this one. |
| `text`, `tspan`, `textPath` | Lost, counted. Text is milestone 12. |
| `use`, `symbol`, `defs` content | Lost, counted, except the gradients named below. |
| `clipPath`, `mask`, `filter`, `pattern`, `marker` | Lost, counted. What they were on still arrives, unclipped and unfiltered. |
| `switch`, `foreignObject`, `script`, animation elements | Lost, counted. |

A subpath inside a `path` that runs the opposite way becomes a hole, which is what `PathShape.holes` is for.
`fill-rule="evenodd"` is read and, where it disagrees with the non-zero reading, the shape is split so the result
looks the same.

### Paint

| In the file | What happens |
|---|---|
| `fill`, `stroke` as a colour name, `#rgb`, `#rrggbb`, `rgb()`, `rgba()`, `hsl()` | Kept, as `#rrggbb` or `#rrggbbaa`. |
| `fill-opacity`, `stroke-opacity` | Folded into that colour's alpha. |
| `opacity` | The object's opacity. |
| `stroke-width` | Kept. |
| `none` | No fill or no stroke, which the model already has. |
| `stroke-dasharray`, `stroke-linecap`, `stroke-linejoin`, `stroke-miterlimit` | Lost, counted. The model has no cap or join. |
| `mix-blend-mode` | Kept where it is one of the app's eight, lost and counted otherwise. |
| `style="..."` and presentation attributes | Both read, the style attribute winning, as in a browser. |
| A `<style>` sheet | Class and id selectors only, which is what Illustrator writes. Anything else is counted as lost. |
| `currentColor`, `context-fill`, variables | Lost, counted, and drawn black. |

### Gradients

`linearGradient` and `radialGradient` with `stop` children become the app's linear and radial gradients.
`gradientUnits` in either spelling is worked out, and `gradientTransform` is folded into the points, since the
model's gradient is in the shape's own space. `xlink:href` between gradients is followed, which is how all three
apps share stops. A focal point (`fx`, `fy`) away from the centre, and a `spreadMethod` other than `pad`, are lost
and counted.

### Names and ids

The accept condition is that groups, ids and gradients survive. So:

- `id` is kept in `extra.svgId` and written back on export, so a file can go out and come back with its ids.
- A name comes from `inkscape:label` where there is one, else Illustrator's and Figma's `id` when it reads as a
  name rather than a number, else nothing.
- `display:none` and `visibility:hidden` set `visible` to false rather than dropping the object.

## Export

Every object in the document already turns into a geometry `Path`, so the writer is one function from `Path` to a
`d` attribute, plus the paint. Groups become `g`, transforms become `transform="matrix(...)"`, opacity, blend and
clip become `opacity`, `mix-blend-mode` and a `clipPath`. References are left out, as the PNG export leaves them.

Strokes are the one hard case. **I recommend ink and colour brushes are outlined with `strokeOutline` and written
as a filled path, and pencil strokes are written as an `image` holding their own pixels at the export scale, and
counted in the loss report.** A pencil stroke is grain stamped along a line; an outline of it would be a lie in the
shape of a vector. The export dialog gets one switch, "Outline textured strokes", for anyone who would rather have
the shape than the grain.

**Built as:** the switch is a third button on the loss report, "Outline Pencil Strokes", shown only when there are pencil strokes to outline. The report is the only dialog the export has, and a switch would have needed a second one.

## The loss report

One dialog, after reading a file and before writing one: a line per thing that did not survive, with how many
times and the first few element ids, then Keep going or Cancel. It is shown, with a Copy button, and nothing is
written to disk. An import that loses nothing says so in a line and does not stop.

## Sheet slicing to references

The roadmap's line can be read two ways, so I propose the one I think it means: **Slice Sheet, on a selected
reference picture, cuts it into a grid and makes one region per cell**, named after the sheet, so a sheet somebody
sent you can be traced and exported frame by frame, and New Sequence from Regions animates it. The grid is set by
columns and rows or by cell size, with a margin and spacing, as sheets are usually written.

The other reading, cutting the picture into one reference file per cell, makes a pile of files the app then has to
keep track of, and regions already do that job. This wants settling before it is built.

**Built as:** the first reading. Slice Sheet, on a selected reference, asks for columns, rows, a margin and spacing in the picture's own pixels, and makes one region per cell, named after the sheet and numbered across then down. The cells follow the picture's transform, so a sheet that has been moved or resized still slices where it is shown. Say the word if you meant the other reading and it can be built alongside.

## Manual atlas layout

The packer is MaxRects and decides everything today. **I recommend an asset can be given a fixed place**, set in
the Regions tab as a rectangle in atlas pixels, with the packer laying the rest out around the fixed ones. A fixed
place that overlaps another, or falls outside the largest picture size, is refused before the export starts, by
the validator that already checks for overlaps.

**Built as:** a region's Place, ticked in the Regions tab, holding a picture number and a position in that picture's own pixels; the size is the image's own, so there is nothing to mistype there. The packer puts the pinned ones down first and lays the rest out around them. The plan checks each place before anything is written, counting the copied edge as part of what has to fit, and a place that will not fit or that lands on another is dropped with a note rather than stopping the export, so a number somebody mistyped never costs them the whole run. Places are unused, with a note, when the export is loose images or one file per layer.

## Checking it

- `packages/svg/samples/` holds a small file per row of the tables above, each with what it should become.
- A round trip test: read a file, write it, read it again, and compare the two documents with ids ignored. Shapes,
  paint and gradients must match exactly; anything counted as lost is allowed to differ once, on the first pass.
- One real file out of Inkscape, one out of Illustrator and one out of Figma, each with groups, ids, gradients and
  a bit of text, checked in as samples. These are what finish S6, and I cannot make them here.

## Building it

1. `pathToD` and the `d` parser, in `packages/svg`, with tests. Then transforms, colours and the style cascade.
2. Import: the page, shapes, paint, structure, gradients, and the loss report.
3. Export: shapes and paths, then strokes and the outline switch.
4. Sheet slicing.
5. Manual atlas layout.

Each step ends with the app able to do something, so the milestone can stop after any of them.

## To settle

1. A new `packages/svg`, or this inside `packages/exchange`?
2. `image` on import becomes a reference, which exports leave out. Right, or should it wait for a real image object?
3. Pencil strokes export as pixels, with a switch to outline them instead. Right? Built as: left out and counted, with a button on the loss report to outline them instead.
4. Sheet slicing makes regions on the sheet, not a pile of reference files. Which did you mean? Built as: regions.
5. Text is lost and counted, rather than converted to outlines. Milestone 12 brings it back.
6. Can you export one file each from Inkscape, Illustrator and Figma for the samples?
