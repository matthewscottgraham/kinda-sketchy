# Kinda Sketchy: architecture plan

Status: approved, 18 December 2026. Milestones 1 to 5 are built.

Labels used here: **Brief** means you asked for it. **Found** means I checked it in code or measured it. **Proposed** means it is my recommendation and open to change.

The milestones, first release and prototypes are in [ROADMAP.md](ROADMAP.md).

## 1. Recommendation in short

- Tauri 2 shell, React 19 and TypeScript, matching Crusty Loops.
- A document model and editor in plain TypeScript, with no React, Tauri or Crumbs imports.
- Rendering with Skia (CanvasKit) behind a small interface, chosen by prototype. See [decision 0001](decisions/0001-renderer.md).
- A project is a folder of small JSON files, with one object per line so Git diffs are readable.
- Exports go through one neutral asset package. Crumbs is one adapter that reads it.
- A first release limited to drawing, colouring, regions, frames and atlases. SVG, text, effects, components and tablets follow.

## 2. Where I would change the brief

These are the points that looked wrong, contradictory or too expensive.

| # | Brief | Problem | Proposed |
|---|---|---|---|
| 1 | Frames are export regions, and regions do not own artwork | "Duplicate frame" and "delete frame" have no clear meaning, because nothing says which artwork belongs to a frame. Frames also cannot be drawn on top of each other, which is how onion skinning normally works. | **Agreed.** Give a region an optional **scope**: all artwork, or a named list of layers and groups. A new frame is a group plus a region scoped to it. Regions stay central and never copy artwork. |
| 2 | The workflow ends with an atlas in Crumbs | Exporting is half of the work. Crumbs needs an importer and atlas playback. | **Agreed.** Treat Crumbs support as its own piece of work in the Crumbs repository (milestone 9). |
| 3 | Direct export into a Crumbs asset directory | Two apps writing one project's files can lose data. | Write a package folder. Crumbs imports it and owns its own files. |
| 4 | Eraser, with selection limited to whole objects | Erasing part of a vector stroke needs a rule. Painting over with a hidden "erase" stroke makes artwork hard to edit and export. | Two modes: erase whole objects, and cut. Cut splits strokes and subtracts from filled shapes. |
| 5 | Fill tool | Bucket-filling line art needs a closed area, and vector lines rarely meet exactly. | Fill closed shapes directly. For line art, find the area from a temporary raster with gap closing, then trace it to a vector shape. Prototype first. |
| 6 | PNG is reference only, and sprite sheets import as frames | These conflict. Sliced frames would be raster artwork. | Slices become references to trace over, and never export. |
| 7 | Variants, states and overrides for components | Variants and states are the same mechanism with different names. | One system of named properties, such as `outfit` and `door`. Label them as variants or states in the interface. |
| 8 | Folders, collections and tags | Three ways to organise the same list. | Folders and tags. Add collections if tags prove too weak. |
| 9 | Full parity on phones | Same engine and file format is realistic. The same editing comfort on a phone is not. | Same capabilities in code. Design for desktop, then tablet, then phone, where viewing and light edits come first. |
| 10 | Pressure, tilt and tablets, with no tablet to test on | Tablet behaviour cannot be verified without one. | **Agreed:** mouse, trackpad and pen all matter. Mouse and trackpad get stabilising and speed-based width. Pens get pressure, checked on the desktop in S4. Recorded input is replayed in tests. Tablet support is not advertised until tried on a real one. |
| 11 | Parallax preview and simulated camera | Useful only if the target app can play the result. | Leave out of the first release, and confirm the need in Crumbs first. |
| 12 | Display P3 as a working space | It affects every colour, effect and export, for little gain in game art. | Store the colour space with the project from day one. Support sRGB only until after the first release. |

The size of the brief is the largest risk. It describes an illustration app, a frame animator, a component system and a preview tool. The roadmap orders them so each step is usable.

## 3. What the existing code offers

### Crusty Loops (public, GPL-3.0-or-later)

**Found:** Tauri 2, React 19, strict TypeScript 6, Zustand, Immer, Vite and Vitest. It ships for macOS, Windows, iPhone and iPad. There is no Android project.

| Part | Use |
|---|---|
| `src/theme/themes.ts`, `color.ts` | Reuse. A theme names nine roles, and every other token is derived with a 4.5:1 text contrast check. Rename the music-specific tokens. |
| `Popover`, `Menu`, `Icons`, inline edit, slider styling | Reuse with small changes. Icons are drawn on a 16-unit grid in the current text colour. |
| `src/model/store.ts` | Reuse the design: Immer patches, named steps, merging a drag into one step, 500 entries. |
| Autosave | Reuse the behaviour: save 1.5 s after an edit, show one message on failure, retry on the next edit. |
| Command IDs shared by menus and keys | Reuse the idea. Its shortcuts are hard-coded, so configurable shortcuts need a new keymap. |
| `scripts/third-party-licenses.mjs` | Reuse. It writes the licence file and CI fails when it is out of date. |
| Build, signing and updater workflows | Reuse as a starting point, including the check that keeps the Apple team ID out of Git. |
| Canvas drawing for the piano roll | Do not reuse. It is specific to music. |

**The look to match:** warm dark and parchment light themes from the Lost Century palette, one accent for active things, 13 px system font, 5 px corners, thin dividers, flat panels, filled primary button, outlined toggles and floating zoom controls in the corner.

### Crumbs (private)

Crumbs is a private project, so its details are kept out of this repository. Its code cannot be shared as-is.

**Proposed:** reuse ideas and test cases from its snapping, perspective guides and SVG import. Write new code.

### Shared modules

- **Asset package format: yes.** This is the true contract between the apps. Make it a small MIT-licensed package with a schema, a validator and sample files. Write it as plain JavaScript with type definitions so both apps can use it.
- **Theme and controls: later.** Keep them in `packages/ui` here. Publish them once they have settled and Loops wants them back.
- **Drawing engine: no.** The two apps need different document models.

## 4. Platform

**Tauri fits.** You already build, sign, update and ship with it. Creative work happens in the web view, so the shell stays small: file transactions, fonts, dialogs, menus and updates.

Alternatives considered:

- **Electron** gives one browser engine everywhere, which helps rendering. It has no iOS or Android route.
- **A native Rust interface** avoids the web view, but the whole Loops design system would be rebuilt.
- **Flutter** covers every platform with Skia, but shares nothing with your code or skills.

**Measured** in the macOS 27.2 system web view on an M3 Max, with a throwaway test page:

| Feature | Result |
|---|---|
| Canvas 2D `filter` (blur and similar) | **Missing** |
| Canvas 2D blend modes in the brief | All seven present |
| WebGL2, WebGPU | Present, 16,384 px maximum texture |
| Display P3 canvas | Present |
| Coalesced and predicted pointer events | Present |
| Listing installed fonts from the page | **Missing**, so Rust must do it |
| Filling 1,000 / 5,000 / 10,000 paths of 60 points on a 2048 px canvas | 6 / 13 / 22 ms |

These numbers are from one fast Mac. Windows, iOS and Android are untested.

Platform limits to plan for:

- **iOS and Android storage.** Keep projects in the app's own folder first. Opening any folder on the device needs extra native work.
- **Linux.** Not in the brief. There is a [report](https://lr.sudovanilla.org/r/WebKit/comments/1ae2jyh/is_there_no_way_to_get_stylus_pressure_in_webkit) of pen pressure always reading 0 in Tauri on Linux, so I would not target it.

## 5. Rendering

The renderer takes a read-only scene and draws it. Nothing else in the app knows which library is underneath.

| Option | For | Against |
|---|---|---|
| **CanvasKit** (Skia, BSD-3-Clause) | Same drawing code on every platform, for both screen and export. Covers blur, shadows, colour filters, blend modes, clipping, shape booleans and text in one library. | A download of several MB, uses WebGL rather than WebGPU, needs manual memory handling, and needs font files passed in. |
| **Canvas 2D** | Built in, fast in the test above, simple. | No filters on macOS, so effects need a second renderer. Output can differ slightly between platforms. |
| **Vello** | Modern Rust renderer. | Its [own README](https://skia.googlesource.com/external/github.com/linebender/vello/+/bf5b0f968356bec23fefe76e715e2f91502893eb/sparse_strips/vello_hybrid/README.md) says it is not ready for production. |
| **Custom WebGPU renderer** | Full control. | A project of its own. |
| **SVG elements in the page** | Easy to inspect. | Slows down with thousands of strokes, and cannot do textured brushes well. |

**Decided:** CanvasKit with 4x multisampling. [Decision 0001](decisions/0001-renderer.md) has the measurements. Canvas 2D is the fallback, and the interface makes the switch contained.

Pipeline:

```
document -> scene builder -> scene -> backend -> screen
                                   -> backend -> export image
```

- The scene builder resolves transforms, clipping, visibility and brush geometry. It caches by object, so an edit rebuilds one object.
- The stroke being drawn lives on its own overlay. The rest of the canvas is cached while you draw.
- Caches are the size of the view. One full 4096 px layer takes 64 MB, so canvas-sized caches per layer are ruled out.
- Guides, selection handles, references and region outlines are drawn in a separate overlay pass. The export scene builder has no access to them, so they cannot leak into exports.
- Large exports render in tiles.

**Built in milestone 3 (Found):** the renderer keeps one picture of the whole view. Panning and zooming stretch that picture while a full redraw would take over 10 ms, then draw sharp once movement stops. Objects off screen are skipped, and outlines are kept per object and freed when the object goes. Since milestone 10 an edit redraws only the area it changed (see below).

## 6. Document model

```
Project
  canvases, palettes, components (later), settings
Canvas
  size, colour space, guides
  layers: tree of Layer > Group > Object
  regions: ExportRegion[]
  sequences: Sequence[]
Object
  stroke | path | shape | text (later) | reference | instance (later)
```

Rules:

- Coordinates are canvas pixels as decimals, with the origin at the top left.
- Every object has a stable ID, a transform and an opacity. Transforms are stored and never baked into points, which keeps future animation possible.
- A rectangle stays a rectangle until you edit its points.
- Objects carry plain data only. Behaviour is looked up by type, so new types do not change existing code.
- Unknown fields are kept when saving, so an older app does not erase newer data.
- References are a separate object type that the exporter refuses.
- **Built (Found):** shapes are `rect` (with corner radius), `ellipse`, `polygon` (regular, with a number of sides) and `line`. Each object also has `visible` and `locked`, left out of files when they are the usual value. A canvas has a `background` colour, or null for see-through. The checkerboard behind see-through areas is an app setting, not part of a project. Each object type's file fields live in one entry in `files/kinds.ts`.
- **Built in milestone 4 (Found):** editing a shape's points turns it into a `path`: a list of points with handles, open or closed, drawn with the same fill and outline. It looks exactly as the shape did. A canvas keeps its `guides`, each across or down at a distance, left out of the file when there are none. Transforms on the selection are worked out on the canvas, then carried into each object's own space through the groups it is in, so an object deep in turned and stretched groups follows the pointer exactly. Snapping collects its targets once when a drag starts: the canvas edges and centre, guides, each object's box edges and centre, its corners, and the grid when shown. Guides, edges and corners win over the grid. Copy and Paste answer the web view's own clipboard events, so the system Edit menu works for text fields and the canvas alike. The clipboard holds objects in the same form as layer files, so pasted objects are checked like opened ones.
- **Built in milestone 5 (Found):** a stroke keeps a full copy of its brush: kind (`ink`, `pencil` or `colour`), size, how much pressure changes the width, taper and opacity. It also keeps `start`, how far along the original stroke it begins, and `blunt`, which ends were left by cutting and stay round. Widths are worked out from pressure, each point's width factor and the taper, and change smoothly through points. Ink and colour fill an outline built from the middle line; the pencil stamps the soft marks from S2, placed by the seed and the distance from `start`, so cutting never moves the grain. A `path` can have `holes`, closed outlines that turn the other way, which Convert to Outline needs for loops. Brush code lives in `packages/brushes`, which the editor and renderer use and which depends only on geometry and the document.
- **Built in milestone 6 (Found):** a fill is a colour or a gradient (`linear` or `radial`, two points in the object's own space and its stops). Colours may carry an alpha pair. Objects and layers can have a blend mode and `clip`, which shows them only where the nearest unclipped item below has paint; both are left out of the file when normal. Palettes are files of their own under `palettes/`, listed in order in `project.json`, each with named groups of swatches. A reference is an object like any other, kept in a layer, holding the name of a picture in the project's `references/` folder. Pictures are copied in under a name made from their contents and never change, so they are written straight into place rather than through the save journal, and backups copy them beside the project files (see milestone 10). Every export goes through one renderer call that takes references out of the lists before drawing, so nothing below or clipped to one changes. The bucket fill lives in `packages/fill`, which depends on nothing, and runs in a worker in the app.

### Strokes

```ts
interface Stroke {
  id: string; type: "stroke";
  nodes: StrokeNode[];   // curve through the middle of the stroke
  brush: BrushSettings;  // a copy of the settings used, plus the preset ID
  seed: number;          // makes texture identical every time
  color: ColorRef; opacity: number; transform: Matrix;
}
interface StrokeNode {
  x: number; y: number; in?: Point; out?: Point; // Bezier handles
  width: number;         // 1 = the brush size
  opacity?: number; tilt?: Tilt;
}
```

- Pen samples are smoothed, then fitted to a few curve nodes when the pen lifts. The fit is the stored artwork.
- Outlines and texture are calculated from the nodes and never saved.
- Brush settings are copied into the stroke, so editing a preset does not change old drawings.
- Stabilising happens while drawing. **Changed in milestone 5:** Smooth Strokes and Simplify Strokes fit the stroke again from its own line, as an edit that undoes in one step. Keeping the raw samples so smoothing can be changed later would make files several times larger, so it waits until someone misses it.
- Texture is stamped along the stroke using the seed and the distance from the start. A cut stroke stores its starting distance, so the grain does not jump.

### Export regions

```ts
interface ExportRegion {
  id: string; name: string; tags: string[];
  rect: Rect; pivot?: Point;
  scope: { kind: "all" } | { kind: "nodes"; ids: string[] };
  trim: boolean; include: boolean;
}
interface Sequence {
  id: string; name: string; loop: boolean; fps: number;
  frames: { id: string; region: string; hold?: number }[]; // hold in whole frames, 1 if missing
}
```

- The hold sits on the sequence entry, so one region can be held for different times in different sequences. It counts frames at the sequence's rate rather than milliseconds, so changing the rate keeps the timing in step; export works out milliseconds. See [decision 0006](decisions/0006-frames.md).
- Onion skins line up by pivot, or by the region's top left when there is no pivot.
- "Export-enabled groups" means top-level layers and groups marked for export. Nested groups flatten into their parent.
- Trimming records the offset, so a trimmed frame still lines up.
- **Built in milestone 7 (Found):** a region is a box in whole canvas pixels, so exports never land between pixels and blur. The pivot is measured from the region's top left and stays put on the canvas when the region is resized. `scope` is a list of layer, group or object IDs; left out, the region draws everything visible, including the background. A scoped region draws the items it names even when they are hidden, so frames can be hidden while you work, and never draws the background. IDs that no longer exist are passed over, and the export says when a region is left with nothing. How a canvas exports (scale, file name pattern, one image per layer) is saved in `canvas.json` as `export`, so exporting again gives the same files. With no regions included, the whole canvas is one image. "One image per layer" means each visible top-level layer; nested groups flatten into their layer, and layer images that come out empty are left out, while an empty region still writes one see-through pixel so a blank frame keeps its place.
- **Built in milestone 8 (Found):** sequences are saved in `canvas.json` under `sequences`, one to a line, with `loop` and `hold` left out at their usual values. A sequence is drawn in place when its frames' regions have a scope, and laid out as a sheet when they do not; nothing else marks the difference. While a sequence is open, the pane hides the other frames' items by drawing a copy of the canvas with them marked hidden. The document never changes, so stepping through frames makes no undo steps and no file changes, and tools, commands and the eyedropper all see that copy. New artwork goes into the current frame's group in the chosen layer through a placement that every tool and Paste uses; the first object in a layer makes the group and adds it to the frame in the same undo step. Onion skins are drawn by the renderer under the artwork, each clipped to its frame's box, moved to line up by pivot and tinted with a colour matrix. Timeline pictures go through the same export call, at one scale for the whole sequence so they line up, and are drawn again a quarter of a second after the artwork stops changing. `export.json` gains a `sequences` list when there are any: each frame names its region's images, its hold and its length in milliseconds.

- **Built in milestone 9 (Atlas):** `export.json` is now version 2, as [decision 0007](decisions/0007-asset-package.md) describes, and is the whole package. A canvas's export settings name a profile and keep only what was changed from it, so the file stays small and a later change to a profile reaches every canvas that left that setting alone. Profiles live in `packages/exchange` as plain settings. An export runs in three steps: draw and trim each asset, then write each one or pack them all, then build the manifest and check it against what was written. The packer is MaxRects with best short side fit over a fixed order, so the same assets land in the same places; the atlas pictures copy each asset's edge outward and leave padding see-through. The validator checks what JSON Schema cannot, such as overlaps and files in the folder, and every export passes it or is thrown away. The schema and the samples sit in `packages/exchange`, and a test fails if the exporter would write the samples differently, so a format change is always deliberate.
- **Built in milestone 10, part 1 (Fixes):** each backup now holds the project's reference pictures. A picture's name and size stand for its contents, and copies share its space on the disk with hard links where they can, so ten backups do not take ten times the room. A picture that cannot be read is named in a warning and never stops the rest. File > Clean Up References moves pictures nothing uses into a Removed References folder beside the backups, and deletes nothing. A picture counts as used if any canvas file on the disk names it, or if undo or redo in this session could bring it back, and pictures the app did not copy in are left alone. The Regions tab lists a sequence's frames under the sequence, folded until opened or picked. New Sequence from Regions asks which tag to use when any included region has one.
- **Built after the first release (Found):** a canvas carries two more sets of lines that are drawn to work
  against and never exported, both saved with it and both undone through its own history. `perspective` is an eye
  line, one to three vanishing points and how many lines each draws; a point without a `y` of its own sits on the
  eye line and carries it when it moves, which is what makes one, two and three point perspective one shape rather
  than three. `symmetry` is a kind (vertical, horizontal, quadrant or radial), a centre and, for radial, how many
  ways round. Symmetry is on whenever a canvas has one: a brush stroke or shape arrives as real, separate objects,
  one for each copy, added in the same undo step. Each of them carries a `mirror` mark, the set it belongs to and
  which mirror made it, and `withMirroring` in `packages/document/src/mirror.ts` wraps every canvas edit: when one
  copy of a set changes, the others are rewritten from it, mirrored, in the same step, so an edit of any kind is
  made to the whole set. Name, hidden and locked stay each copy's own, a set whose copies all changed at once is
  left alone, and the marks come off the moment the symmetry moves, changes or goes, so a copy only ever follows a
  mirror that is on the canvas. While a stroke is still being drawn the copies are shown as one throwaway group on
  the live overlay, which is the only place a group of strokes reaches the renderer that way. Whether the straight guides and the perspective are drawn,
  and whether any guide's handles can be taken hold of, belong to the app rather than the project, as the grid does: the grid carries its
  spacing, how many parts each cell is split into, its colour, its opacity, whether things snap to it and its own
  lock, and snapping uses its finest line, so subdivisions are snapped to as the cells are. The grid and the
  perspective each have their own settings, in folds of the Guides panel that open and close on their own and
  are remembered beside the panels' own folds, each fold carrying its own show and lock switches in its heading;
  symmetry has a panel of its own. What the current tool is set
  to, and the selection's place and size, are panels as well rather than a bar over the canvas: the options panel
  shows only the fields the tool in use needs, so a polygon offers Sides, a line offers its colour and width
  outright, an outline width appears once there is an outline, and the picking tools show the fields the
  selection can take. A new canvas can also
  be laid out as a sheet of named regions: `regionSheet` sizes it for a count of regions at the chosen size, as
  close to square as the count allows, and gives each one a name and a box with no scope. No sequence is made, so
  the regions start as images to export, and New Sequence from Regions turns them into frames. `regionRows` lays
  the same boxes out by row instead, one row per name and each as long as it needs to be, for a sheet whose rows
  each become a sequence; a row of one is named for the row, and a row asked for nothing is left out. See
  [decision 0009](decisions/0009-canvas-presets.md).
- **Built in milestone 10, part 2 (Found):** help is Markdown in `apps/studio/src/help/topics`, bundled with the app. Topics name commands by ID, so menu places and shortcuts in the text come from the commands, and a test fails if one is missing. The shortcut list is made the same way.
- **Large projects (Found):** objects are found through an index kept for each layer's list, so work on a large selection grows with the drawing and no longer with its square. One move of 20,000 selected strokes went from 46 s to about 80 ms. A drag keeps one set of patches however long it lasts. Over 500 selected objects show one box in place of an outline each. The renderer compares the last canvas with the new one and redraws only the area that differs, falling back to the whole view for changes to layer settings, clipped lists, onion skins and previews. With 20,000 strokes on screen, showing a finished stroke went from about 890 ms to 50 ms. What is built for a stroke is shared by every copy with the same points and kept while it is off screen. A full redraw at that size takes about 0.4 s, and the first one is slower because every outline is built then: about 1.8 s for each 5,000 strokes of 20 points.

### Keeping the future open

Stable IDs, stored transforms and sequence entries that point at things are enough to allow component animation, meshes and storyboards later. I would add no other hooks for them now.

## 7. State and undo

- The document is immutable and changes only through named commands.
- Undo uses Immer patches, as in Loops. A drag is one step. Point lists are replaced whole, so each stroke edit is one small patch.
- Each canvas has its own history, and so does the list of canvases. Undo takes back the latest step in the list or the open canvas. Palettes and components will have their own. Undo in one canvas never changes another.
- An action that touches two histories, such as making a component from a selection, adds a step to the one you are looking at. Undoing it leaves the unused component in the library.
- Selection, zoom, tool and panel layout are separate from the document and have no undo.

## 8. Project files and saving

```
MyGame/
  project.json                     format version, name, defaults
  canvases/
    giuseppe-walk--c7f2/
      canvas.json                  size, layer order, regions, sequences
      layers/
        ink--l91a.jsonl            one object per line
        colour--l3be.jsonl
  references/                      imported images
  palettes/
  exports/                         optional, chosen by the user
```

- The name in a path is for people. The ID after `--` is what the app trusts, so renaming is safe.
- Drawing a stroke rewrites one layer file.
- Files use fixed key order, coordinates rounded to 0.01 px, one object per line, and a final newline. Saving an unchanged file produces identical bytes.
- No timestamps, zoom, selection or thumbnails in the project. Thumbnails live in the system cache folder.
- In a layer file, an object inside a group names it with `in`, and comes after it. Moving one object changes one line.
- A new project gets a `.gitignore` for `.save/`, the folder a save works in. The app does not edit it after that. `exports/` can always be made again from the project, so commit it only if the files are wanted somewhere without Kinda Sketchy. Its hidden `.<canvas>.export` and `.<canvas>.old` folders exist only while an export runs.

**Saving:**

1. Autosave 1.5 s after the first unsaved edit, and at once when you leave the app. A project is a folder from the moment it is created, so there is no unsaved state.
2. Write changed files under temporary names and flush them.
3. Write a short journal listing the renames, do the renames, delete the journal.
4. On open, finish or discard any journal left by a crash.
5. Back up the project each time it opens, in the app data folder, unless nothing changed. The last 10 are kept.

**Git while the app is open:** before each save, compare the files with what was last read. If something else changed them, ask whether to reload or keep the current version. Without this, autosave would overwrite a branch switch.

**Versions:** one number in `project.json`, with migrations as pure functions tested against saved examples. A project from a newer app opens read-only. So does one with damaged files or a Git merge conflict, with a list of what is wrong.

## 9. Export

```
regions + sequences -> render -> asset package -> profile -> files
                                              \-> Crumbs adapter
```

1. **Core exporters** produce images, SVG and atlases.
2. **The asset package** is the export folder: its PNGs and `export.json` at version 2, listing each asset's ID, name, kind, picture and rectangle, untrimmed size, trim offset and pivot, and sequences with frame durations. It also names the group of canvases it came from, where the canvas is in one, so an importing app can file a character's portraits and walk together. See [decision 0007](decisions/0007-asset-package.md) and [decision 0008](decisions/0008-groups-and-project-export.md).
3. **Profiles** set scale, padding, naming and which kinds to include. They hold settings only.
4. **Adapters** convert a package for one application.

A whole project exports as a folder of those packages, named after the project, with a canvas folder under a folder
for its group and an index at the top naming them all. Each package is still a package on its own, so an importing
app can read one canvas or the lot. See [decision 0008](decisions/0008-groups-and-project-export.md).

Other decisions:

- IDs stay the same between exports, so re-importing updates assets in place.
- Atlas packing uses the MaxRects method with fixed sorting, so the same input gives the same atlas. Padding, edge extrusion and a size limit are options. Manual arrangement comes later.
- Exports are written to a temporary folder and swapped in, so a failed export leaves the old one intact.
- **Built in milestone 7 (Found):** each canvas exports into a folder named after it, inside the project's `exports/` folder or another folder chosen for the project. The chosen folder is remembered in the app's settings on this computer, never in the project, as it is a place on one machine. New images are written to a hidden folder beside the old one and flushed, then the two swap names, each rename flushed before the next. Opening the export dialog, or starting an export, finishes tidying after one that was cut off: the old folder comes back unless the new one had already taken its place. The power-cut tests from S5 run against this too. A folder is only ever replaced while everything in it is listed in its `export.json`, so files someone else put there are never deleted; the export stops and names them instead. `export.json` lists each image with its region, layer, tags, size, where it sits in the region's full box after trimming, and the pivot measured from the image itself. Milestone 9's asset package builds on it. PNGs are written by `packages/exchange` with the platform's own deflate and adaptive row filters, and are marked as sRGB with matching gAMA and cHRM chunks. The same canvas gives the same bytes on one system; another system's deflate may pack the same pixels differently. Images larger than one 4,096 pixel square are drawn in tiles. Skia can smooth an edge a little differently where a shape crosses a tile's edge, by a few levels in a few pixels, so only images too big for one tile are tiled. Soft edges are read back unpremultiplied, so they keep their colour against see-through instead of turning dark. Images over 16,384 pixels across, or 64 million pixels in all, are refused before anything is drawn.
- **SVG export** writes shapes, fills, gradients, groups and clipping as editable SVG. Variable-width strokes become filled outlines. Textured strokes and effects without a reliable SVG form are embedded as images, and the export lists them.
- **SVG import** keeps groups, order, IDs, transforms, gradients and clipping. Unsupported elements keep their source text and appear in a report.

## 10. Subsystems

| Subsystem | Owns | Must not know about |
|---|---|---|
| Geometry | Curves, fitting, bounds, hit tests, snapping maths | Documents, interface |
| Document | Types, commands, history, migrations | Rendering, files, React |
| Editor | Tools, selection, snapping, pointer input | React, Tauri, the rendering library |
| Render | Scene builder, brushes, compositing, backends | Tools, files |
| Exchange | Regions to images, atlas, SVG, packages, adapters | React, Tauri |
| Storage | File layout, journal, conflict check | The interface. Uses a small file system interface. |
| UI kit | Theme, buttons, popovers, icons | Artwork |
| App | Workspace, panels, menus, shortcuts, shell connection | Nothing is off limits. It wires everything together. |

**Panels and docks (Found):** a screen says what its panels are and where each one starts; `panelLayout.ts` says
where they are now, after any dragging. There are three docks, a column each side and a strip across the work
alone, and `resolveDocks` reads the stored arrangement against what the screen declares: an id the screen no
longer has is dropped, and one nobody placed is added to the end of its home dock, so a panel added later shows
up without the arrangement being thrown away. Where the panels sit, their folds and each dock's size are kept on
this computer, never in a project. Dragging is HTML5 drag and drop with a MIME type of its own, so a panel never
lands on a list of rows; that only works because the window sets `dragDropEnabled: false`, and with Tauri's own
handler on a drag inside the page fires dragstart and dragend and nothing in between. No test can show that: it
only happens in the shell. With it off, a file dropped on the window would navigate the web view, so
`shell/fileDrop.ts` refuses every drop that is not the app's own.

How they talk:

- Panels and tools send commands to the document.
- The document reports which objects changed. The scene builder, storage and thumbnails listen.
- Pointer input is converted into one sample type (position, pressure, tilt, time, device) before any tool sees it.
- Components, animation and layers are parts of the document, each in its own module.
- The Rust side exposes a few commands: read, commit a save, list fonts, read a font, choose a folder.
- **Built in milestone 5:** on macOS the Rust side also passes pen pressure to the page, because WebKit reports a tablet pen as a mouse with no pressure.

## 11. Repository

```
apps/studio/            React app and src-tauri
packages/geometry/
packages/document/
packages/brushes/       stroke widths, outlines, pencil marks, cutting
packages/editor/
packages/render/
packages/exchange/
packages/svg/           SVG in and out, started in milestone 11
packages/text/          text layout, caret and hit testing, over font measurements
packages/asset-package/ shared format, MIT
packages/ui/
fixtures/               small test projects, never shipped
docs/
```

Storage starts inside `apps/studio`. It moves to a package if something else needs it.

**Tooling:** npm workspaces, TypeScript strict, Vite, Vitest, ESLint, Prettier, clippy. ESLint fails when a package imports something `tools/boundaries.mjs` does not list for it. That is how SOLID is enforced in practice.

**Tests:**

| Kind | Covers |
|---|---|
| Unit | Geometry, commands, migrations, packing |
| Property | Undo returns the exact previous document. Save then load gives the same document. |
| Image comparison | Brushes, blending, export |
| Fault injection | Stopping a save at every step still leaves a valid project |
| Replay | Recorded pointer input produces the expected stroke |
| Performance | Generated documents of 1,000, 5,000 and 20,000 strokes |

**CI:** type check, lint, tests, clippy and licence check on every pull request. Mac and Windows builds weekly and by hand, and a release workflow started by hand drafts a release from the same bundles.

**Fixtures:** small hand-made projects are committed. Large ones are generated by a script. Promotional artwork belongs in a separate folder or repository using Git LFS. A release check fails if any fixture is in the bundle.

**Documentation:** this file, the roadmap, short decision records in `docs/decisions/`, a file format reference, and user help in Markdown that is bundled and searchable offline.

**Project rules:** no emojis or em dashes, short plain text, no AI attribution in commits, every outside asset and library credited, no secrets or private project details.

### Licences

- This app is GPL-3.0-or-later. `packages/asset-package` is MIT.
- Crusty Loops is GPL-3.0-or-later. Every commit is under your account, so you can reuse your own code here under any licence.
- Libraries considered so far: CanvasKit (BSD-3-Clause), React, Zustand, Immer, Dockview (all MIT). Each is confirmed again when added.
- Stroke fitting follows the least-squares method published by Philip Schneider (1990), and the pencil's random numbers use the mulberry32 method. Both were written here from the published maths. No outside code is copied.
- The Lost Century palette is credited on Lospec to SurrealEmber. I found no stated licence. Credit it, and check its page before release.
- System fonts are used in place and never copied into projects. Converting text to outlines avoids missing fonts.

## 12. Main risks

| Risk | Response |
|---|---|
| The scope outgrows one person's time | A small first release, and each milestone usable alone |
| CanvasKit is too slow or too large on a real phone | S1 passed on the Mac and ran in a simulator. Test a real device before milestone 18. The interface allows Canvas 2D. |
| Textured strokes are slow in large drawings | S2, with caching per object |
| Pen pressure may not reach the macOS web view | S4 tests it with your pen. If it fails, read pressure in the native shell. |
| Tablet feel cannot be tested | Recorded input, and a borrowed device before any claim |
| A save bug destroys artwork | Journal, fault tests, session backup, Git |
| Bucket fill is unreliable on loose lines | S3, with adjustable gap closing |
| The document format needs to change late | Migrations from version 1, format reviewed after S1 to S4 |
