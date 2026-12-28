# 0008: Canvas groups and project export

**Status:** accepted and built, 27 December 2026. What changed while building it is at the end.

An importing app should be able to take one folder and put everything in it where it belongs, without being told
anything. [Decision 0007](0007-asset-package.md) got most of the way: every asset in a package carries a kind. Two
things are missing. A kind is set by spelling a tag correctly, and nothing above a canvas says whose asset it is, so
four portraits of one character and that character's walk arrive as unrelated folders. This proposes a kind that is
chosen rather than typed, groups of canvases in the project, and the project-level export that carries both.

## What is already there

- `export.json` version 2 gives every asset a `kind`: `portrait`, `sprite`, `prop`, `background` or `image`.
- The kind comes from the region's tags. A tag named after a kind sets it; otherwise a region shown by a sequence is a
  `sprite` and any other is an `image`.
- A profile can limit an export to chosen kinds, and the export dialog has the checkboxes for it.
- An export writes one canvas into one folder named after that canvas, with its own `export.json` naming only that
  canvas.

So kinds reach the importing app already. What follows changes how they are set, and what surrounds them.

## Kind as a field

**I recommend a region carries an optional `kind`, chosen from a list in the Regions tab**, instead of a tag that has
to be spelled.

The tags field is one line of free text. Nothing says `background` is a word with meaning, nothing catches
`backgrounds`, and two kind tags on one region quietly take whichever comes first in `ASSET_KINDS`. A region's kind
decides where its image lands in another app, which is too much to rest on spelling.

| Piece | Change |
|---|---|
| `Region` | Add `kind?: AssetKind`. Missing means work it out as now. |
| Regions tab | A list beside the name: Automatic, Portrait, Sprite, Prop, Background, Image. Automatic shows what it worked out, as "Automatic (sprite)". |
| Canvas | Add `defaultKind?: AssetKind` to `ExportSettings`, used by regions set to Automatic. A canvas of backgrounds is then one choice, not one per region. |
| Tags | Stay free labels, and still reach the manifest. The app stops writing kinds as tags. |
| Old projects | A kind tag still sets the kind when the field is missing, so nothing has to be converted and the tag keeps working for anyone who typed it. |

Order of precedence: the region's own `kind`, then a kind tag, then the canvas's `defaultKind`, then a sprite for a
region in a sequence and an image for the rest.

Nothing in the package changes. `kind` is already there and already required.

## Groups of canvases

**I recommend the project lists groups, and each canvas names at most one.** A group is a name and an ID, nothing more.

```ts
interface CanvasGroup {
  readonly id: Id;
  readonly name: string;
  readonly extra?: Extra;
}

interface Project {
  readonly groups: readonly CanvasGroup[]; // In the order shown.
  readonly canvases: readonly CanvasEntry[]; // Each may carry group?: Id.
}
```

- **One level, no nesting.** "Wren" and "Forest Path" is what the work needs. Nesting costs a tree in the canvas list,
  a path in the manifest and a rule for what an importing app does with depth it cannot use, and buys little.
- **Folders, not tags.** A canvas belongs in one place, and the export has to put its folder somewhere. Tags would
  leave both the list and the folder layout ambiguous. Region tags stay the free-form side of this.
- **The canvas list** grows a header for each group, with its canvases under it, dragged between groups and reordered.
  Canvases in no group sit at the top, ungrouped, as they do now.
- **Undo.** Groups live in the project file, so they undo with the canvas list, as names already do.

This overlaps milestone 16, which promises an asset browser with folders, tags and search. Groups are the small early
slice of it that the export needs, and the browser can grow from them rather than replacing them.

## What the manifest carries

A package gains one optional field beside `canvas`:

```json
{
  "format": "kinda-sketchy-export",
  "version": 2,
  "project": { "id": "p3x0", "name": "Forest" },
  "group": { "id": "g3x1", "name": "Wren" },
  "canvas": { "id": "c3x4", "name": "Portraits" }
}
```

It stays version 2. The schema already tells readers to ignore fields they do not know, and the validator does not
refuse unknown ones, so a package with a group imports into the Crumbs importer as it stands and is simply filed at
the top until that side reads the field. A canvas in no group leaves `group` out.

Between them the two fields say everything an importing app needs:

| Field | Answers |
|---|---|
| `kind` | What this asset is, and so what it can be used as. |
| `group` | Whose it is, and so where it belongs. |
| `canvas` | Which sheet it came off, for people reading the folder. |

Asset IDs do not change, because they are still region IDs. Moving a canvas into a group, renaming the group, or
splitting one group into two re-files assets on the next import and never duplicates them.

## The project export

**I recommend Export All Canvases writes one parent folder of packages, with an index at the top**, rather than merging
every canvas into one package.

```
Forest/
  export.json                       the index
  Wren/
    Portraits/export.json + PNGs    a version 2 package
    Walk/export.json + PNGs
  Forest Path/
    Background/export.json + PNGs
  Icons/export.json + PNGs          a canvas in no group
```

Each canvas folder is an ordinary package, so it can still be exported and imported on its own, and the safe folder
swap keeps working per canvas: one canvas failing leaves the others as they were. Merging instead would mean one
manifest with assets from every canvas, one atlas across canvases, and a whole-project export that is all or nothing.

The index is a small format of its own:

```json
{
  "format": "kinda-sketchy-exports",
  "version": 1,
  "project": { "id": "p3x0", "name": "Forest" },
  "exported": "2026-12-27T10:04:00Z",
  "packages": [
    { "path": "Wren/Portraits", "group": { "id": "g3x1", "name": "Wren" }, "canvas": { "id": "c3x4", "name": "Portraits" } },
    { "path": "Icons", "canvas": { "id": "c3x8", "name": "Icons" } }
  ]
}
```

An importing app reads the index, then each package it names. One pointed at a single canvas folder sees a package as
before, so both ways in work.

Details that need settling in the build:

- **Folder names** come from `safeName`, with `uniqueNames` settling two canvases of the same name in one group.
  Nothing else in the layout can collide, because a group's folder holds canvas folders only.
- **Replacing a parent folder.** The per-canvas swap is unchanged. The parent is replaced only when every folder in it
  is one the index lists, matching the rule that already protects a canvas folder from deleting files the app did not
  write. A group folder is treated the same way.
- **A canvas that fails or is stopped** leaves its own folder untouched and is left out of the index, and the export
  reports it.
- **Progress** counts assets across every canvas, so one bar covers the run.
- **Profiles** stay per canvas. A project export runs each canvas with its own settings, which is what makes one run
  able to write loose backgrounds and a packed walk.

## Checking it

1. **A schema** at `packages/exchange/schema/exports-v1.json` for the index, beside the package schema, and `group`
   added to `export-v2.json` as an optional field.
2. **A validator** in `packages/exchange` for the index: every path it names exists and holds a readable package, no
   folder in the parent is unlisted, paths stay inside the folder, and IDs are unique.
3. **Samples** at `packages/exchange/samples/`: a project of two groups and an ungrouped canvas, mixing a loose package
   and an atlas package. The Crumbs repository keeps its own copy, as it does for the package samples, so both sides
   change together on purpose.
4. **Tests** for the kind precedence order, for a group rename leaving asset IDs alone, and for a parent folder holding
   a stray folder being refused.

## Building it

1. The `kind` field, the Regions tab list and the canvas default. Smallest piece, useful on its own.
2. Groups in the project file, the canvas list with headers and dragging, and `group` in the manifest.
3. The index schema, validator and samples.
4. Export All Canvases, its folder layout and the parent folder check.
5. Help and screenshots.
6. The Crumbs side: filing by group on import, in its own session in that repository.

Steps 1 and 2 are worth having even if the project export is put off, because a kind that cannot be mistyped and a
canvas list that is not flat are both wanted on their own.

## Decided

Settled on 27 December 2026, all as recommended:

1. Kind is a field on a region, with a default for the canvas, and tags stay free labels.
2. One level of groups, each canvas in at most one, rather than nesting or tags.
3. `group` is an optional field in a version 2 package, with no version bump.
4. A folder of packages with an index, rather than one merged package for the project.
5. A group does not reach the file name pattern. The folders carry it, and a flat export of one canvas has no group
   to name.
6. Export All Canvases exports every canvas. The kinds filter does the narrowing, canvas by canvas.

## Changed while building

What differed from the proposal above, in the order it was built:

- **New Canvas sets the default.** What a canvas is for, which New Canvas already asked to pick its size and
  background, now also sets the canvas's default kind: a canvas made as a Portrait exports portraits without anything
  else being touched. A tile and an icon set none, so their regions stay plain images.
- **The default kind is an export setting**, resolved through profiles like the rest, so it is set in the Export
  dialog beside the kinds filter. The Regions panel shows what it gives, as "Automatic (portrait)", rather than
  setting it in two places.
- **Groups are edited in the canvas list**, not through commands. A canvas's own menu has Move to, which lists the
  groups, No Group and New Group…; a group's heading has New Canvas, Rename, Move Up, Move Down and Delete; the
  panel's empty space offers New Canvas and New Group…. Every one of them opens on a right-click, where the press
  landed, as the canvas's own menu does. Only Move Canvas Up and Move Canvas Down changed as commands, and they now
  move a canvas within its own group, which is what the list shows.
- **One flat list of canvases, still.** A canvas names its group, and the list is kept in the order the panel draws,
  so a group is a heading rather than a container. Nothing has to be moved when a group goes, and a canvas naming a
  group that is gone is simply shown with the ungrouped ones.
- **Dragging** a canvas onto another puts it in that one's place and that one's group. A group's heading takes a drop
  at the end of the group, and a No Group strip appears below the list while dragging, which is the way back out.
- **No file format change.** `kind`, `defaultKind`, `groups` and a canvas's `group` are all fields that are left out
  when they are not used, so a project written before today reads and writes the same bytes.

Steps 3 and 4, the project export:

- **The folder is named after the project**, inside the export folder, so single-canvas exports stay beside it and
  the parent check never has to tell the two apart. `exports/Forest/Wren/Portraits` is a package;
  `exports/Portraits` is the same canvas exported on its own.
- **A folder is the app's own when everything in it is a package.** The check does not read the old index at all: a
  folder passes when it holds only the index, folders holding a package, and groups of those. This is simpler to
  explain than matching against the last index, and an export stopped half way can never leave a folder the next
  export refuses.
- **The index is written last**, after the packages it names, to a hidden file that takes its place in one step. A
  folder is never left naming a package that is not there, and an index left half written is cleared away by the
  next export rather than counted as somebody else's file.
- **Packages the new index does not name are taken away**, and a group folder left with no canvases goes with them.
  That is what removes a canvas deleted or renamed since the last export.
- **Stopping writes no index.** The canvases already written stay as they are, each a whole package, and the folder
  keeps the list it had. The next export writes the index again.
- **`exported`** is in the index: an ISO time in UTC, so an importing app can tell one export from the next without
  comparing every file. It is the one field whose value is not the same twice, so samples pass it in.
- **A canvas with nothing to export is left out** rather than written as an empty folder, and the dialog says how
  many were left out.
- **One renderer for the whole run**, rather than one for each canvas, since it is the expensive thing to make.
