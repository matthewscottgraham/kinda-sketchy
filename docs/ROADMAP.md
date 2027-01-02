# Kinda Sketchy: roadmap

Status: draft for review, 18 December 2026. Read with [ARCHITECTURE.md](ARCHITECTURE.md).

Sizes are relative: S, M, L. I have left out dates, because the prototypes decide how hard the middle milestones are.

## 1. First release

**Goal:** draw a character and a background, animate a walk, and use the results in Crumbs.

**The test:** one character with four portraits and an eight-frame walk, plus a three-layer background, made start to finish in the app and shown in Crumbs.

| Step | Needed |
|---|---|
| Create artwork | Ink and sketch brushes, colour brush, shapes, point editing, eraser, fills, gradients, palettes, image references |
| Organise | Layers, groups, opacity, blend modes, clipping, align |
| Define regions | Named regions with scope, pivot, trim and batch PNG export |
| Animate | Sequences, frame duplicate and reorder, durations, playback, onion skin |
| Atlas | Automatic packing, padding, trim, manifest |
| Into Crumbs | Asset package and a Crumbs importer |

**Essential beneath all of it:** safe saving, undo, recovery, light and dark themes, shortcuts.

**Can wait without breaking the workflow:**

- SVG import and export, text, and blur, shadow and glow effects
- Symmetry, perspective guides, measurement tools
- Components, templates, tags, linked canvases
- Dockable and floating panels. The first release has resizable, collapsible side panels.
- Preview mode, parallax, simulated camera
- Manual atlas layout, sprite sheet slicing, Display P3
- Tablet and phone builds
- Configurable shortcuts. The first release has fixed shortcuts and a list of them.

SVG is the closest call, as you call it first-class. It comes straight after the first release because the Crumbs workflow runs on PNG.

## 2. Prototypes (milestone 0)

Small, throwaway, and kept out of the app's code. The targets are my proposals.

| # | Question | Prototype | Passes when |
|---|---|---|---|
| S1 | CanvasKit or Canvas 2D? | The same generated drawing in both: 5,000 strokes, blending, clipping, one blur. Run on macOS, Windows, and an iPhone or simulator. | Pan and zoom hold 60 fps on the Mac. A new stroke appears within two frames. Start-up adds under one second. **Done:** CanvasKit chosen, [decision 0001](decisions/0001-renderer.md). Windows still to run. |
| S2 | Do textured strokes look right and stay fast? | Pencil grain stamped along fitted curves, at several zooms | It looks like pencil to you. Redraw gives identical pixels. 1,000 textured strokes pan smoothly from cache. **Done:** the soft pencil is the default, [decision 0002](decisions/0002-pencil-texture.md). Windows still to run. |
| S3 | Can bucket fill work on loose ink lines? | Temporary raster, gap closing, trace, tuck under the line | Fills 18 of 20 sample areas with no visible gaps. **Done:** 19 of 20, [decision 0003](decisions/0003-bucket-fill.md). |
| S4 | What should a stroke store, and does pen pressure arrive? | Capture mouse, trackpad and pen input, stabilise, fit, edit width at points | Five or more times fewer points than raw input, with no visible change in shape. Pen pressure varies smoothly, or the gap is documented. **Storage passes** on real trackpad strokes, 6.5 times fewer points. Pen still to check, [decision 0004](decisions/0004-stroke-storage.md). |
| S5 | Is folder saving safe and quick? | Journalled save, stopped at every step, plus an outside Git change | Never leaves a broken project. One layer of 1,000 strokes saves in under 100 ms. **Done on macOS:** nothing broken, 26 ms, [decision 0005](decisions/0005-project-saving.md). Windows still to run. |
| S6 | How much SVG survives a round trip? | Files from Inkscape, Illustrator and Figma | A written list of what is kept, converted and lost. **Proposed** in [decision 0010](decisions/0010-svg-and-sheets.md), from the specification and what the three apps write. One real file out of each app finishes it. |

Questions settled without a prototype:

- **Undo:** Immer patches already work in Loops. S4 and S5 check their size on big drawings.
- **Atlas packing:** a well-known method, tested directly in milestone 9.
- **Effects:** S1 includes a blur, the hardest one.
- **Mobile:** S1 checks rendering. Pen feel on a tablet needs real hardware.

S1, S2 and S4 decide the architecture. If S1 fails for both options, stop and rethink the shell before going further.

## 3. Milestones

```
0 -> 1 -> 2 -> 3 -> 4 -> 5 -> 6 -> 7 -> 8 -> 9 -> 10  first release
                                                  |
        11 SVG, 12 text, 13 effects, 14 guides, 15 components,
        16 library, 17 workspace and preview, 18 tablet and phone
```

Every milestone also needs: tests passing, licences up to date, documentation for what changed, and both themes checked.

### 0. Prototypes and decisions (M)

- **Objective:** answer S1 to S5 and settle the open questions.
- **Includes:** the prototypes above, with a short decision record for each.
- **Excludes:** any reusable app code.
- **Prerequisites:** your review of this plan.
- **Tasks:** build each prototype, measure, write the decision, review the stroke and file formats.
- **Depends on:** nothing.
- **Accept when:** renderer, stroke format and file format are chosen with numbers behind them.
- **Tests:** the measurements, repeated on Windows.
- **Risks:** prototypes growing into the product. Delete them afterwards.

### 1. Foundations (S)

**Status:** built and checked on macOS. The Windows build and CI run once the repository is on GitHub.

- **Objective:** an empty app that builds, tests and looks like Crusty Loops.
- **Includes:** repository, package rules, CI, licence script, theme, basic controls, command list, window and menus.
- **Excludes:** drawing and project files.
- **Prerequisites:** bundle ID confirmed.
- **Tasks:** add both licence files, set up workspaces, bring over the theme and controls, add lint rules for package boundaries, sign a test build.
- **Depends on:** 0.
- **Accept when:** macOS and Windows builds open in both themes, and a forbidden import fails CI.
- **Tests:** theme contrast, command list, build on both systems.
- **Risks:** polishing the shell too early.

### 2. Projects, saving and undo (L)

**Status:** built and checked on macOS. Windows is done on CI, see section 5. The file format is version 1 and can still be changed freely until the first release.

- **Objective:** documents that cannot be lost.
- **Includes:** document types, commands, undo, folder format, autosave, journal, session backup, outside change warning, migrations, canvas list.
- **Excludes:** drawing tools. Test data comes from scripts.
- **Prerequisites:** S4 and S5.
- **Tasks:** write the types and commands, the ordered writer and tolerant reader, the save transaction in Rust, conflict check, new and open screens.
- **Depends on:** 1.
- **Accept when:** killing the app at any moment loses at most the last two seconds, saving an unchanged project changes no bytes, and a branch switch is noticed.
- **Tests:** fault injection, undo and round-trip property tests, migration samples.
- **Risks:** the format is expensive to change later. Review it before finishing.

### 3. Canvas, shapes and layers (L)

**Status:** built and checked on macOS: 5,000 shapes pan and zoom at 60 fps in the release app, and two canvases were edited side by side. Windows is done on CI, see section 5. Per-layer caching is left for later (see the architecture notes).

- **Objective:** draw and arrange shapes on a canvas.
- **Includes:** renderer, zoom and pan, rectangle, ellipse, line, polygon, select, move, layers and groups with visibility, locking and order, solid colours, canvas background and checkerboard settings, remembered panel sizes.
- **Excludes:** brushes, effects, snapping.
- **Prerequisites:** S1.
- **Tasks:** scene builder and backend, caching, tool framework, pointer input, layer panel, tool options panel.
- **Depends on:** 2.
- **Accept when:** a 5,000 object canvas pans at 60 fps on the Mac, and two canvases can be edited side by side.
- **Tests:** image comparison, hit testing, performance run.
- **Risks:** cache errors that show old artwork.

### 4. Object editing (M)

**Status:** built and checked on macOS in the browser preview and the release app. Scale, turn and flip work inside turned and stretched groups, every edit undoes in one step, and holding Cmd (Ctrl on Windows) holds snapping off. Guides are added from the View menu and moved by dragging, as there are no rulers yet. Edit menu: Make Corner and Make Curve, which set the picked points sharp or curved while the Edit Points tool has some picked.

- **Objective:** precise editing of everything on the canvas.
- **Includes:** multiple and lasso selection, scale, rotate, flip, duplicate, copy and paste, group, point and handle editing, align and distribute, grid, straight guides, snapping to points, edges, centres and guides, numeric position and size.
- **Excludes:** perspective, symmetry, live measurements.
- **Prerequisites:** none beyond milestone 3.
- **Tasks:** transform handles, point tool, snapping index, align commands, keyboard nudging.
- **Depends on:** 3.
- **Accept when:** every edit undoes in one step, and snapping can be held off with a key.
- **Tests:** transforms on nested groups, snapping maths, replayed drags.
- **Risks:** rotated and nested groups. Cover them early.

### 5. Brushes (L)

**Status:** built and checked in the browser preview with replayed mouse and pen input. Wacom pressure works through a native bridge. Feel will be tuned over later rounds of feedback, as planned. Tools: Brush (B), Eraser (E, parts of strokes or whole objects), Width (W), Opacity (Y), Nudge (N, pushes drawn lines and shapes about). Ellipse moved from E to O. Object menu: Smooth Strokes, Simplify Strokes, Convert to Outline. Brush size with [ and ]. Presets: Ink, Fine Liner, Brush Pen, Sketch, Soft Shading, Marker, Flat Colour, with favourites. Not yet: the toothy pencil preset, saving your own presets, editing the points of holes after Convert to Outline.

These came out of feedback rather than the brief:

- Opacity (Y) fades a line along its length, giving each point its own opacity the way Width gives it its own width. A stroke left alone draws exactly as before.
- Nudge bends shapes as well as strokes, converting an editable shape to a path first.
- The Hand tool went. Space and the middle button already pan, so it only took a slot in the toolbar.

- **Objective:** drawing that feels good.
- **Includes:** ink, sketch and colour brushes, stabilising, speed and pressure width, presets and favourites, object and cut eraser, smooth, simplify, width editing, nudging lines about, convert to outline.
- **Excludes:** custom texture import, tilt.
- **Prerequisites:** S2 and S4.
- **Tasks:** stroke fitting, outline builder, texture stamping, live overlay, cut tool, preset panel.
- **Depends on:** 4.
- **Accept when:** you are happy to ink a character with a mouse, a trackpad and a pen, and strokes look the same after reopening.
- **Tests:** replayed input, image comparison, cutting edge cases, performance with texture.
- **Risks:** feel is subjective, so plan several rounds of your feedback.

### 6. Colour and references (M)

- **Objective:** finish a coloured illustration.
- **Includes:** bucket fill, gradients, eyedropper, swatches, project palettes with groups, recent colours, HEX, RGB and HSL, opacity, blend modes, clipping, PNG and JPEG references on the canvas and in a panel.
- **Excludes:** palette remapping, palette import and export, vector masks, Display P3, filters.
- **Prerequisites:** S3.
- **Tasks:** fill tool, gradient handles, palette files and panel, compositing, reference import.
- **Depends on:** 5.
- **Accept when:** a finished character can be coloured without leaving the app, and references never appear in any export.
- **Tests:** blend mode images, fill samples, a test that exports every reference arrangement.
- **Risks:** bucket fill. If S3 is weak, ship closed-shape fill and the colour brush first.

**Status:** built and checked in the browser preview: a gapped ring filled under its ink, a reference imported, faded and sampled, a gradient dragged across a shape, and multiply set over a reference. Checked in the release app on 2 January 2027, where a reference is a real file on a real disk: the picture was copied into the project's references folder byte for byte under a name from its contents, drawn on the canvas, faded to 40%, and sampled with the eyedropper, which gave #b3d2ef, the band's colour at 40% over white. A gapped ring refused to fill and said to close the gap or raise the gap size, then filled under its ink once the size covered it, and a gradient was dragged across the filled shape. An export of a region holding the reference wrote the artwork and not one pixel of the reference, and both its layer images came out empty and were left out. Blend mode and clipping were checked there too, on 2 January 2027: the blend list opens from the keyboard once the field has focus, Multiply on the upper layer darkened it where it crossed the layer below, and a stroke on a clipped layer stayed hidden where the layer below had nothing and appeared as soon as clipping came off. Both settings were written to the canvas file. Tools: Fill (K, Alt-click picks a colour), Gradient (G), Eyedropper (I, Alt with the brush or fill tool). Canvas menu: Import Reference. Colour fields open a picker with HEX, RGB and HSL, opacity, recent colours and the project's swatches. The right column gains blend mode, opacity and clip for the selection or the active layer, and Palettes and References tabs. Removing reference files a project no longer uses, and keeping a reference picture in backups, came later in milestone 10 part 1 as Clean Up References and references in backups.

### 7. Regions and PNG export (M)

- **Objective:** turn artwork into named files.
- **Includes:** region tool and list, scope, pivot, tags, trim, scale, include switch, one image per layer group, flattened image, batch export, naming pattern, progress and cancel.
- **Excludes:** atlases, application adapters.
- **Prerequisites:** milestone 6 compositing.
- **Tasks:** region editing, export renderer with tiles, PNG writing with colour profile, safe folder swap, export panel.
- **Depends on:** 6.
- **Accept when:** an export matches the canvas, a repeat export is identical, and a failed export leaves old files intact.
- **Tests:** image comparison, trim offsets, overlapping and empty regions, odd names.
- **Risks:** soft edges and blending against transparency.

**Status:** built and checked in the browser preview, in light and dark: regions drawn and resized on the canvas, one made from a selection, a pivot moved, and two regions exported at 2x. Checked in the release app on 1 January 2027, where the folder swap runs on a real disk: an export matched the canvas, exporting again rewrote the files byte for byte the same, and an export into a folder it could not write refused to start, saying so and leaving the last export as it was. Tools: Region (C). Canvas menu: Region from Selection, Delete Region, Export Images (Cmd+E). View menu: Show Regions, which draws region outlines with every tool. The right column gains a Regions tab with each region's name, box, pivot, tags, trim, include switch and scope. These are my choices, not part of the brief:

- Scale and naming belong to the canvas's export settings rather than to each region, so every image from one export has the same scale. Per-region scale can follow if a sheet ever needs mixed sizes.
- "One image per layer group" became one image for each visible top-level layer. Marking groups for export can come later.
- A region's name may contain a slash, but it becomes a dash in the file name. Subfolders can come with the asset package.
- Not yet: progress within a single very large image (progress is counted per image), and the export runs on the main thread, so the window can pause briefly while a large image draws.
- Found in the release app, fixed on 2 January 2027: when the swap can move the old folder aside but not delete it, the export said it succeeded and left a hidden `.Canvas 1.old` beside the new one, and every later export then refused to start with "Permission denied (os error 13)". Nothing was lost either way, so this was a message and tidying fault, not a safety one. A leftover the app may not delete is now moved to `.Canvas 1.stuck`, which frees the name the swap needs, and every later export tries to clear it again. Checked in the release app on the same folder that found it: three exports in a row, the middle one where the old app refused, and the leftover gone once its permission was put right.
- The same fault sat in the whole-project export, found and fixed on 2 January 2027 by chasing the first one: a package folder the app may not delete stopped the index being written at all, so every later export left the index describing an older one, for good. The packages the index names are all in place by then, so the index now goes down and the folder that could not be taken away is left for the next export. Checked in the release app against the build from before the fix, which refused with "Could not finish the export. Permission denied (os error 13)".

### 8. Frame animation (M)

- **Objective:** animate with regions as frames.
- **Includes:** named sequences, one-track timeline, add, duplicate, delete and reorder frames, durations, playback speed, loop, onion skin.
- **Excludes:** tweening, several tracks, bones.
- **Prerequisites:** none beyond milestone 7. Region scope is decided.
- **Tasks:** sequence commands, timeline panel, playback from cached frames, onion skin overlay.
- **Depends on:** 7.
- **Accept when:** an eight-frame walk can be drawn and played at 12 fps, and duplicating a frame makes an independent copy in one undo step.
- **Tests:** frame commands, shared regions in two sequences, playback timing.
- **Risks:** unclear link between frames and layers. Try the interface on paper first. **Settled** in [decision 0006](decisions/0006-frames.md): a frame is a sequence entry pointing at a region, drawn-in-place frames keep their artwork in one group per layer, and the timeline runs along the bottom.

**Status:** built and checked in the browser preview, in light and dark: a sequence started from a drawing, eight frames made with Duplicate Frame, a frame changed without changing its neighbours, frames stepped through, moved, deleted and undone, onion skins shown, and playback started and stopped. Playback at 12 fps was checked by the timing tests, not by eye, as the preview runs in the background where the browser slows animation down. Checked in the release app on 2 January 2027: a drawing selected and turned into a sequence, frame 1 held for twelve, then seven presses of Duplicate Frame for eight frames at 12 fps, each frame its own region with its own copy of the artwork; a stroke added to one frame left the other seven as they were; one more duplicate and a single Undo took the frame, its region and its copied artwork away together; onion skin showed and hid a neighbour's stroke, from the checkbox and from Shift+O; Move Frame Earlier swapped two frames. Playback was timed, not watched: with loop off, eight frames held twelve each at 12 fps last 8.00 seconds, and the release app was still playing 5.8 seconds in and had stopped by 8.4 seconds, so the playback clock follows real time. How it looks at 12 fps is still not judged by eye. The window was driven from the background, where the system slows a hidden window's drawing, and the timeline's current frame marker did not move while it played. That is the same limit the preview had, and it needs someone watching the app in front of them. Frame menu: New Sequence, New Sequence from Regions, New Frame, Duplicate Frame, Delete Frame, Move Frame Earlier (Alt+Left) and Later (Alt+Right), Play (Enter), Previous Frame (comma) and Next Frame (full stop). View menu: Onion Skin (Shift+O) and Show Timeline. These are my choices, beyond decision 0006:

- New sequences are called "Animation", then "Animation 2" and so on, so frames read "Animation 1", "Animation 2".
- Commands such as Select All act on what the pane shows, so they leave other frames alone.
- Moving a frame also moves its region in the regions list, so the list and the export follow the timeline.
- Deleting a sequence keeps its regions and artwork.
- Enter still presses a focused button; it plays only when no button or field has focus.
- Not yet: New Sequence from Regions takes every included region rather than offering a tag, and onion skins sit under everything, so an opaque layer outside the frames hides them. The Regions tab folds a sequence's frames under the sequence since milestone 10.
- Found during the milestone 7 pass, fixed on 2 January 2027: a folded sequence in the Regions tab counted its regions and called them frames, so "Walk" read 2 frames while the timeline and the manifest had 3. Duplicating a frame on a sheet shows the same region again, by design, so the two numbers differ whenever a frame is held. The row now says regions, which is what it lists and what the export writes.

### 9. Atlas and Crumbs (L, two repositories)

- **Objective:** artwork arrives in Crumbs ready to use.
- **Includes here:** atlas packing, asset package, Crumbs profile for portraits, sprites, props and backgrounds.
- **Includes in Crumbs:** package import and re-import, animated images, playback in the app. Unity playback can follow.
- **Excludes:** writing straight into a Crumbs project, manual packing.
- **Prerequisites:** package format agreed from both sides. **Settled** in [decision 0007](decisions/0007-asset-package.md): `export.json` version 2 is the package, checked by a schema, a validator and shared samples, with the importer built in its own session in the other repository.
- **Tasks:** write the schema, validator and samples first, then the packer and exporter, then the Crumbs importer.
- **Depends on:** 8.
- **Accept when:** the first release test passes, and exporting again updates the same assets in Crumbs.
- **Tests:** packing with no overlaps, sample packages checked in both repositories, feet staying still through trimmed frames.
- **Risks:** Crumbs work being larger than expected. Still images can ship first.
- **Status:** this repository's part is built: the schema, validator and samples, the version 2 manifest, the atlas packer and the two profiles in the export dialog. The importer is built in the Crumbs repository, tested against its own copy of the samples. Playback in Unity follows.

### 10. First release (M)

- **Objective:** something you can hand to other people.
- **Includes:** offline help with search, shortcut list, updater with an off switch, signing, large project checks, accessibility pass, app icon, example project for tests only.
- **Excludes:** new features.
- **Prerequisites:** signing accounts and an update key with a backup.
- **Tasks:** write help, adapt the Loops release workflow, fix what daily use finds, take screenshots.
- **Depends on:** 9.
- **Accept when:** a new user completes the first release test using only the help, on macOS and Windows, offline.
- **Tests:** full run on both systems, update from a previous build, check that no fixtures ship.
- **Risks:** Windows differences found late. Use it weekly from milestone 3.
- **Order:** part 1 fixes known gaps, part 2 is help, accessibility, large projects and the icon, part 3 is signing and updates. macOS comes first, and Windows once someone can test it there.
- **Status:** part 1 is built: references in backups, Clean Up References, frames folded under their sequence, a tag choice for New Sequence from Regions, and the cut-off Clip label. Part 2 is built: offline help with search, a shortcut list, the accessibility pass, faster large projects and the app icon. A screen reader is not needed, so that is off the list. Updating from a previous build is checked. The first release test with a new user is still to do.

### 11. SVG and sheets (L)

- **Objective:** artwork moves between this app and the drawing apps people already use.
- **Includes:** SVG import and export, a loss report, slicing a sheet into regions, a fixed place in the atlas.
- **Excludes:** PSD, text, raster artwork as objects of its own.
- **Prerequisites:** S6's written list of what survives a round trip. **Proposed** in [decision 0010](decisions/0010-svg-and-sheets.md), which wants one real file out of each of the three apps to finish.
- **Tasks:** the path writer and the `d` parser, import, export, sheet slicing, a fixed place in the atlas.
- **Depends on:** 10, S6.
- **Accept when:** files from Inkscape, Figma and Illustrator keep groups, IDs and gradients.
- **Tests:** round-trip samples, one file per row of the conversion tables, the packer with places fixed by hand.
- **Risks:** endless SVG variations. The loss report says what did not survive rather than guessing at it.

**Status:** import is built, in `packages/svg` and behind Canvas: Import SVG…. The package reads and writes path data, reads XML, transforms, lengths, the CSS colour spellings and the style cascade, and turns a file into objects: the page from its viewBox, every shape SVG draws, paths with their curves as node handles and their inner outlines as holes, linear and radial gradients in either unit system, groups, ids and names. Everything it cannot keep is counted with the ids it happened on, and the app shows that list before anything is added, with Cancel. The objects arrive on a layer named after the file, selected, as one undo step. Import has not been tried in the release app: the file picker is a native panel, which background control of the app cannot drive. Export is built too, behind Canvas: Export SVG…. A canvas goes out as one file: layers as layers Inkscape reads back as layers, groups as groups, shapes keeping their own kind, colours and alpha apart as SVG keeps them, gradients in the shape's own space, opacity, blend modes and clipping. Ink and colour strokes are written as the shape of their line. A pencil stroke is left out and counted, with a button on the report to outline it anyway. References are left out, as in every other export. A file written out and read back brings its shapes, names, ids, colours and gradients with it, which is what S6 asked for, and the three sample canvases were written out and looked at in a browser. Export has not been tried in the release app either: it ends at a native save panel. Sheet slicing is built: Slice Sheet, on a selected reference picture, cuts it into a grid set by columns, rows, a margin and spacing in the picture's own pixels, and makes one region per cell, named after the sheet and numbered across then down, as one undo step. The cells follow the picture's own place and size on the canvas, so the frames can be traced, exported one by one or turned into a sequence. A fixed place in the atlas is built: a region can be pinned in the Regions tab to a picture number and a position in that picture's own pixels, and the packer lays everything else out around it. The plan checks the places before anything is written, counting the copied edge, and drops one that will not fit or that lands on another with a note, so an export always comes out whole. Places are unused, with a note, for loose images or one file per layer. Milestone 11 is built but for what needs someone at the machine: import and export both end at a native file panel, which background control cannot drive, and S6 still wants one real file out of each of Inkscape, Illustrator and Figma to finish. Of the six questions in [decision 0010](decisions/0010-svg-and-sheets.md), four are answered by what was built and written back into it; what is left is whether pictures should wait for an image object of their own, and the three sample files.

### 12. Text (M)

- **Objective:** words belong in a drawing, and come out the same wherever it is opened.
- **Includes:** text boxes, fonts from the system, a warning when one is missing, Convert to Outlines, text in and out of SVG.
- **Excludes:** text on a path, a style per character, shaping for joining and right-to-left scripts, typing Chinese, Japanese or Korean.
- **Prerequisites:** planned in [decision 0011](decisions/0011-text.md).
- **Tasks:** the layout package, the font side in Rust, the object and its file format, the Text tool and typing, missing fonts, outlines and SVG.
- **Depends on:** 10, 11 for the path parser.
- **Accept when:** text exports the same on Mac and Windows.
- **Tests:** layout, caret and hit testing against fixed measurements; the same canvas exported on both systems, compared pixel by pixel; a project whose font is not installed.
- **Risks:** font access on iOS, for milestone 18. Shaping and IME are left out on purpose and written down.

**Status:** built. `packages/text` lays words out over a font's measurements: greedy wrapping, alignment, line
height, letter spacing, a caret that walks code points, words and lines, hit testing, and selection. It knows
nothing of a drawing engine, so the renderer, the editor and both exporters work from one answer and the tests run
in Node. Shaping, a style per character and IME are left out on purpose, and the help says so.

The Rust side walks this computer's font folders, reads each file with `ttf-parser` and lists the families with
their styles, weights and slants, skipping the system's own hidden faces. Apple's older fonts name themselves only
in Macintosh name rows, so those are decoded too, and a font asked for out of a collection is copied into a file of
its own, since the drawing engine reads only the first font of a `.ttc`. `glyph_outlines` gives a letter's outline
as path data in fractions of an em, which `packages/svg` parses, so a curve means the same thing everywhere.

A text box is an object like any other: words, font, size, line height, letter spacing, alignment, width and
height, saved in the project file and drawn by the renderer as glyphs. The Text tool drags a box out or clicks one
at a readable size, takes the keyboard until Escape, and grows the box as the words fill it. A font this computer
has not got is stood in for by the nearest there is, the name it asks for is kept, and the project says which are
missing. Convert to Outlines turns a box into a group of paths, one for each letter. SVG brings `<text>` and
`<tspan>` in as boxes and writes text out as outlines by default, with a button on the report to keep it as
letters.

Found by looking at the release app: the drawing engine rounds a letter's width to whole pixels unless it is told
not to, so measuring at size 1 made every advance 0 or 1 and the words piled up or spread out. Fonts are now
measured at 2048 with hinting off and linear metrics on, and drawn the same way. Found at the same time: an upright
font was written into the project file as `["Helvetica",400,null]`, which the reader refused, so a saved drawing
with text would not open. The slant is left out when it is upright, the reader takes the old files too, and random
projects in the tests now hold text boxes, which is what would have caught it.

Still to do: the same canvas has not been exported on Mac and Windows and compared pixel by pixel, which is what
milestone 12 is accepted on. Of the six things decision 0011 left to settle, five are answered by what was built;
the sixth, whether a box should carry its own height, was answered yes.

### 13. Effects and masks (L)

- **Objective:** a drawing can be softened, lit and masked without leaving the app, and it comes out the same
  wherever it is drawn.
- **Includes:** blur, shadow, glow, outline and colour adjustments on objects and layers; masks that are not
  drawn themselves, by cover or by lightness; Remap Colours and Map to Palette; palette files in and out;
  Display P3.
- **Excludes:** saved effect styles, effects on a canvas as a whole, inside shadow.
- **Prerequisites:** planned in [decision 0012](decisions/0012-effects-and-masks.md), which has six things to
  settle.
- **Tasks:** the effect types and the adjustment matrix, drawing them with the engine's filters, the Effects
  panel, masks, the two colour commands, palette files, effects in SVG, Display P3.
- **Depends on:** 10, and 11 for SVG.
- **Accept when:** effects stay editable, and the same canvas drawn on screen and exported at several scales
  holds the same picture.
- **Tests:** each effect at 1, 2 and 4 times compared against the same drawing scaled; an exported region
  against the renderer's own picture; the redrawn area when a shadow falls outside its shape; masks of each
  kind; palette files round-tripped; effects through SVG both ways.
- **Risks:** speed, since every effect is a layer of its own. Display P3 reaches every colour, the fill tool's
  raster and every image written, and CanvasKit's encoder does not attach a profile, so the PNG chunk would be
  written on the Rust side.

**Status:** built, apart from Display P3, which is now a milestone of its own. Effects and masks are part of an
object or a layer, saved with it and undone with it. The renderer draws them with the engine's filters inside the
object's own transform, so a radius is in canvas pixels and comes out the same at any zoom or export scale; an
export draws a margin past its box and cuts it off, or a blur at the edge would be missing what feeds it. The
Effects panel sets them, the menu beside Clip makes an object or layer a mask of one of four kinds, Remap Colours
lists every colour in the selection or canvas with Map to Palette beside it, palettes are read and written as
`.gpl`, `.hex` and this app's own `.json`, and SVG carries effects as filters and a mask as an SVG mask.

**What was built instead:** the engine stretches its own filters by the matrix in force, dilate and erode
included, so no effect is measured in screen pixels and nothing had to be rebuilt per scale. Remap Colours and Map
to Palette are one dialog with a button, not two commands, since both work on the same list of colours. Adobe's
`.ase` is not read or written: it is binary and its colours are in spaces this app does not keep. A mask whose
sense is inverted cannot be said in SVG and is counted as lost on export. Effects go out as filters and come back
through what this app writes beside them; another app's filter is counted as lost, since the handful of effects
here cannot hold an arbitrary filter graph.

**Still to do:** Display P3, which is now milestone 19. The speed of several effects at once has not been measured
on a large canvas.

### 14. Drawing aids (M)

- **Objective:** the lines that are hard to draw by eye, straight or receding or at an angle, can be worked
  against, and the app says how big and how far while the work is going on.
- **Includes:** symmetry, perspective, diagonal guides, snapping to them and to where they cross, live
  measurements while drawing, dragging, scaling and turning.
- **Excludes:** shape recognition, guides that are a segment, guides per layer, guides that repeat.
- **Prerequisites:** planned in [decision 0013](decisions/0013-diagonal-guides-and-measurements.md), which has
  four things to settle, all now settled.
- **Tasks:** the angle on a guide, turning one on the canvas, snapping to it and to the crossings, measurements
  on the tools that report them, help and checks.
- **Depends on:** 10.
- **Accept when:** symmetry makes real, separate strokes, a line can be drawn along a guide at any angle, and
  every tool that changes size, place or angle says so in numbers while it does.
- **Tests:** the snapping maths, guides with an angle through the files, what each tool reports while it works,
  and a replay of a drawing made with symmetry.
- **Risks:** too many snaps at once. Diagonal guides sit below the straight ones and above the grid, and a
  canvas with none pays nothing for them.

**Status:** built, 3 January 2027. Perspective and symmetry are in, along with the Guides panel that sets them
up. A canvas carries one perspective and one symmetry, saved with it and undone with it. Symmetry still makes real, separate
strokes, and they stay in step: the copies of one set are marked, and editing any of them mirrors the edit onto
the rest until the symmetry moves or goes. A line drawn with the Line tool while snapping is on is pulled onto a
receding line it is already close to; that is the only snap they add, and it can be turned off on the perspective
itself. The grid draws subdivisions, and the grid and the perspective each carry their own colour, opacity,
snapping and lock, with a colour per vanishing point after the axes of a view into depth. Symmetry has a dockable
panel of its own.

A guide can lean, up to 89 degrees either way, measured clockwise as Rotate is. Hold Alt and drag a guide with
the Select tool to turn it about the edge it is measured from, with Shift for steps of 15 degrees; the Guides
fold takes an angle and adds a guide at it, and Guide from Selection takes the angle already drawn. Things snap
to a guide that leans, after the straight ones and before the grid, and to where guides cross each other, a
straight guide or an edge. A canvas with no leaning guide works out no crossings and pays nothing for the
feature. Numbers appear beside the work while it is drawn, moved, scaled or turned, as HTML over the stage
rather than marks the renderer has to draw, and the size of the selection can be left on screen as well. What
was settled while building this part is in decision 0013.

### 15. Components (L)

- **Objective:** artwork that is drawn once and placed many times, so fixing the one changes them all.
- **Includes:** components kept by the project, instances on a canvas, nesting, named properties for variants
  and states, making one from a selection, entering one to edit it, detaching one, and the files for all of it.
- **Excludes:** sharing components between projects, the asset browser, tags, templates and search, which are
  milestone 16. Animating an instance, which waits on how sequences and components meet.
- **Prerequisites:** planned in [decision 0014](decisions/0014-components.md), which has four things to settle.
- **Tasks:** the component type and the third history, expansion and the loop check, the editing loop, named
  properties, then SVG, help and the large-project run.
- **Depends on:** 10.
- **Accept when:** editing a component updates every instance of it on every canvas, a loop is refused with the
  two components named, and undo takes back a component edit and a canvas edit in the order they were made.
- **Tests:** the dependency order and the loop check, expansion leaving unchanged parts identical, properties
  and their defaults, the file round trip, and one undo test across the two histories.
- **Risks:** expansion cost on a canvas with hundreds of instances, and overrides drifting until an instance no
  longer follows its source. Properties answer the second: an instance can change only what the component
  exposes.

**Status:** planned, 3 January 2027. Not started.

## 4. After the first release

These are planned in less detail on purpose. Each gets a full plan when it is next.

| # | Milestone | Includes | Excludes | Depends on | Accept when | Tests | Main risk | Size |
|---|---|---|---|---|---|---|---|---|
| 16 | Library and templates | Asset browser, folders, tags, search, linked canvases, templates | Marketplace | 15 | 500 assets search instantly | Large project run | Duplicating the canvas list | M |
| 17 | Workspace and preview | Dockable and floating panels, configurable shortcuts, full-screen preview, backgrounds, safe areas | Game engine features | 10 | Layout survives restart and small windows | Layout and key conflict tests | Docking library fit with the Loops look | M |
| 18 | Tablet and phone | iPad, then Android tablet, then phones. Touch, pen pressure and tilt, adapted panels, device storage | Cloud sync | 17, real devices | The first release test passes on an iPad | Device testing, memory limits | No hardware, Android storage | L |
| 19 | Display P3 | Wider colours through the picker, the document, the renderer and every image written | New colour models beyond P3 | 13 | A P3 red is still a P3 red after a save, an export and a read back | Round-trip and exported-profile tests | The engine's surfaces, the fill tool's raster, and the profile chunk a PNG needs, which the encoder does not attach | M |

**Milestone 17, part built:** the panels are dockable. Three docks, dragged by a panel's header, each dock
resizable and each panel foldable, with the arrangement kept on this computer and Reset Panel Layout to forget
it. Floating panels, configurable shortcuts, full-screen preview, backgrounds and safe areas are still to do.

**Added outside the milestones:** New Canvas can lay a canvas out as a sheet of named regions at the size chosen,
so a sprite sheet or an icon set can be started in one step. New Sequence from Regions animates them afterwards.

**Added outside the milestones:** a region's kind is now a field chosen from a list rather than a tag that has to be
spelled, with a default for the canvas that New Canvas sets from what the canvas is for; canvases are gathered into
groups, one for each character or place; and Export All Canvases writes the whole project as one folder of packages
with an index naming them all, so Crumbs can be pointed at a project and file every picture under the right
character or place by itself. [Decision 0008](decisions/0008-groups-and-project-export.md) has the shape of it.
Groups are the early slice of milestone 16's folders.

Milestones 11, 12, 13 and 14 are built, apart from Display P3, which is now milestone 19. Milestone 15,
components, is next and is planned in decision 0014. The library, templates and the asset browser stay in
milestone 16.

Parallax and simulated camera stay off the list until Crumbs can use them. Storyboards are a separate project after milestone 15.

## 5. Decisions and questions

**Decided 18 December 2026:**

- A region can be limited to chosen layers and groups. Frames use this.
- Bundle ID `com.crustworks.kindasketchy`.
- Sprite animation will be added to Crumbs as part of milestone 9.
- The app is GPL-3.0-or-later. The asset package is MIT, so Crumbs can include it freely.
- The app is called Kinda Sketchy.
- Mouse, trackpad and pen all matter, so brushes are tuned for each.
- The Sketch brush uses the soft pencil by default. A toothy preset follows it.

**Decided 18 December 2026, later:**

- The pen is a Wacom tablet.
- There is no Windows machine to test on. The Windows job in GitHub Actions is now on: every push and pull request runs the tests, Clippy and the Rust build on a Windows runner, alongside the weekly Windows build. That reads the code only Windows compiles, the pen bridge's arm for everything but macOS and the retry and flush that folder saving takes there. It is not a substitute for sitting at the app: the first release test on Windows still wants a machine or a Windows 11 virtual machine on this Mac (UTM runs it for Arm).

**Decided 1 January 2027:**

- A screen reader is not needed. The accessibility pass stands as it is, and nothing waits on trying one.
- Windows counts as done on what CI gives: it builds the app, lints it and runs every test there on each
  push. There is no machine to sit at, and the milestones no longer wait on one. Untried either way: pen
  pressure through the Windows web view, saving to a real disk, and the first release test on Windows.

**Found during milestone 5:** the Wacom tablet's pressure does not reach the macOS web view. macOS sees 244 pressure levels, but WebKit passes the pen on as a mouse with pressure fixed at 0.5 ([decision 0004](decisions/0004-stroke-storage.md)). The native side of the app now reads it and passes it to the page, and it works with the Wacom in the release app. Windows is expected to report pen pressure from its own web view, which is untried, see section 5.

Decisions I have made unless you object:

- Repository name `kinda-sketchy`.
- macOS and Windows first. No Linux.
- Each canvas has its own undo history.
- Canvases open one at a time, each with its own zoom. They do not share one endless board. The split view of two canvases was built and then taken out again: it earned too little for what it cost to keep.
- Autosave is always on.
- Crumbs imports packages. This app never writes into a Crumbs project.
