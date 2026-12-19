# 0007: Asset package

**Status:** accepted, 19 December 2026. Built in milestone 9; what changed while building it is at the end.

Milestone 9 needs one format that an importing app can read without knowing anything about Kinda Sketchy's documents. This proposes that format, how atlases fit into it, what a profile is, and how it is checked. It describes the package from this side only. How an app stores what it imports is up to that app.

## One export, one manifest

Milestone 7 already writes a folder of PNGs and `export.json`. **I recommend the package is that same folder, with `export.json` moved to version 2**, rather than a second kind of export beside it.

- One place to look, one format to test, one safe folder swap. The app already refuses to replace a folder holding files `export.json` does not list, and that keeps working.
- Version 1 has no readers yet, so changing it now costs nothing. Readers check `format` and `version` and refuse what they do not know.
- With the atlas off, the package is loose images, as now. With it on, the same assets point into shared pictures instead.

## The manifest

Pixels are image pixels at the export's scale. The origin is the top left and y runs down. Every rectangle is `[x, y, width, height]` in whole pixels.

```json
{
  "format": "kinda-sketchy-export",
  "version": 2,
  "project": { "id": "p3x0", "name": "Forest" },
  "canvas": { "id": "c3x4", "name": "Hero" },
  "scale": 2,
  "profile": "sprites",
  "textures": [
    { "file": "Hero-1.png", "width": 1024, "height": 512 }
  ],
  "assets": [
    {
      "id": "n3x9",
      "name": "Walk 1",
      "kind": "sprite",
      "tags": ["sprite"],
      "texture": "Hero-1.png",
      "rect": [2, 2, 118, 230],
      "size": [128, 256],
      "offset": [6, 26],
      "pivot": [64, 256]
    }
  ],
  "sequences": [
    {
      "id": "q3xa",
      "name": "Walk",
      "fps": 12,
      "loop": true,
      "frames": [{ "assets": ["n3x9"], "hold": 1, "durationMs": 83.333 }]
    }
  ]
}
```

| Field | Meaning |
|---|---|
| `id` | Stays the same between exports, so importing again updates the asset in place. It is the region's ID; with one image per layer, `region/layer`; with no regions, the canvas's ID. |
| `name`, `tags` | As in the app. `name` is for people; never match on it. |
| `kind` | `portrait`, `sprite`, `prop`, `background` or `image`. See below. |
| `texture`, `rect` | The picture the asset is in and where. Loose images fill their whole picture. |
| `size` | The frame before trimming. Every frame of a sequence drawn in place has the same size. |
| `offset` | Where `rect`'s pixels sit inside that untrimmed frame. |
| `pivot` | Measured from the untrimmed frame's top left, so it is the same point in every frame of a walk however each one was trimmed. Missing means none. |
| `empty` | Present and true when nothing was drawn. The asset is one see-through pixel. |
| `sequences` | Frames in order. Several frames may name one asset, as a hold or a reuse. A frame lists one asset, or one for each layer from the top, or none when its region was not exported. |

**Change from version 1:** the pivot was measured from the trimmed image. Measuring from the untrimmed frame, with `offset` beside it, is what keeps feet still through trimmed frames: draw `rect` at `offset - pivot` from the character's position. The roadmap tests this.

Other apps' conventions, such as a pivot from 0 to 1 or y running up, belong in adapters, which work these values out.

### Kinds

An asset's kind comes from its region's tags: a tag named `portrait`, `sprite`, `prop` or `background` sets it. Otherwise a region shown by a sequence is a `sprite`, and any other is an `image`. No new field in the document, and kinds can be changed in the Regions tab as tags already are.

## Atlases

- **Packing:** MaxRects, best short side fit, with a fixed order (taller first, then wider, then by ID) so the same input always gives the same atlas, byte for byte on one system.
- **Options:** largest picture size (2048 by default), padding between assets (2 pixels), edge extrusion (1 pixel, which copies each asset's edge pixels outward so filtering in a game never picks up a neighbour), and power-of-two sizes on or off.
- **No rotation.** It saves a little space and costs every reader a code path.
- **Several pictures** when the assets do not fit in one, named `{canvas}-1.png`, `{canvas}-2.png`.
- **Too large for any picture:** an asset bigger than the largest size gets a picture of its own, and the export notes it.
- **Trimming** happens before packing, so see-through edges take no space.
- Holds and reuses are packed once.

## Profiles

A profile is a named set of export settings, and holds settings only: scale, atlas on or off with its options, the file name pattern, one image per layer, and which kinds to include. Two come with the app:

| Profile | Atlas | Kinds | Use |
|---|---|---|---|
| Images | off | all | Loose PNGs, as milestone 7 writes now. The default. |
| Sprites | on | all | Packed pictures for a game or an app that plays sequences. |

A canvas's export settings name a profile and keep any setting changed from it, so choosing Sprites and then a scale of 1 is remembered. Profiles for one particular app, such as Crumbs, are a profile with the settings that app wants. Nothing about that app goes in this repository beyond those settings.

## Checking it

Before the packer is written:

1. **A schema** at `packages/exchange/schema/export-v2.json`, in JSON Schema, for anyone reading the package in another language.
2. **A validator** in `packages/exchange` that checks what a schema cannot: every file named exists and nothing else is there, each `rect` lies inside its picture, assets in one picture do not overlap (padding included), IDs are unique, frames name assets that exist, and frames of a sequence drawn in place share one `size`.
3. **Samples** at `packages/exchange/samples/`: a loose package, an atlas package with a held frame, a package with an empty frame, and one of each kind. All made up and tiny. The importing app's repository keeps its own copy and tests against them, so both sides change together on purpose. A copy rather than a shared submodule keeps this repository public and the other private.

Every export runs the validator on what it is about to write, and refuses rather than writing a package that fails.

## Building it

1. Schema, validator and samples, with tests. Agree them with the importing side here.
2. Version 2 manifest from the existing export, still loose images. Pivot and kinds as above.
3. The packer, its options, extrusion and the atlas pictures.
4. Profiles and the export dialog.
5. The importer, in the importing app's repository.

## Decided

Settled on 19 December 2026, all as recommended:

1. The package is the export folder, with `export.json` moved to version 2. There is no separate package export.
2. An asset's kind comes from its region's tags, falling back to sprite for regions in a sequence and image for the rest.
3. Two profiles come with the app: Images, loose and the default, and Sprites, packed into an atlas.
4. The pivot is measured from the untrimmed frame's top left, y down. Other conventions belong in adapters.
5. The importing app's repository keeps its own copy of the samples.
6. The importer is built in a session of its own in the importing app's repository, so nothing from it passes through this public one. That session starts from the schema and samples once step 1 is done.

## Changed while building

- A frame lists `assets`, not one `asset`, because with one image per layer a frame shows several.
- `profile` is the profile's ID, `images` or `sprites`, not its display name.
- `sequences` is always present, empty when there are none.
- The check that frames of a sequence drawn in place share one `size` was left out: the manifest does not say how a sequence was drawn, and every frame of a sequence drawn in place already takes its size from a region of the same size.
- Atlas pictures never take a name an asset's own file would have, gaining an underscore if they would.
- A folder last exported as version 1 can still be replaced: the app reads either list when checking for files it did not write.
