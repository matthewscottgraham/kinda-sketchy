# Regions

A region is a named part of a canvas that exports as its own picture. Regions do not hold artwork, so you can move them freely.

## Making one

- Choose {tool.region} and drag out a box.
- Or select artwork and choose {region.from-selection}.

Drag a region to move it, and its handles to resize it. {region.delete} removes it and leaves the artwork.

## Settings

The Regions tab on the right lists them. Pick one to change:

- **Name.** Pictures are named after it.
- **Pivot.** The point an app holds the picture by, such as a character's feet. Drag it on the canvas or type it in.
- **Kind.** What the region is for: a portrait, a sprite, a prop, a background or a plain image. An app importing the export files it by this, so a background lands among the backgrounds without being told. Automatic works it out, and says in brackets what it settled on: a kind set for the whole canvas in [Export](export), or else a sprite for a frame of a sequence and an image for anything else.
- **Tags.** Words that travel with the picture, for whatever an importing app makes of them. A tag named after a kind still sets the kind of a region left on Automatic, which is how kinds were set before they had a list of their own.
- **Place.** Where this picture goes when the export packs everything into one picture, set as a picture number and a position in that picture's own pixels. The packer lays everything else out around it. Off, the packer chooses, which is what every region does until you pin one down. See [Exporting](export).
- **Trim.** Cuts away see-through edges.
- **Everything or Chosen Layers.** Whether it draws all it covers, or only the layers and groups you tick.

The box beside each name says whether it is exported. Unticking it takes the region off the canvas as well, so what
is outlined is what will be exported. The one you have picked stays drawn either way, so it can still be moved.

## Seeing them

Each region is named on the canvas, above its box, with the picked one marked out from the rest. A region too small
on screen for its name to fit is left unnamed until you zoom in.

{view.regions} keeps the outlines and names on screen with every tool.

## Slicing a sheet

A sheet of frames somebody sent you comes in as a [reference](references). Pick it and choose {region.slice-sheet} to cut it into a grid: columns and rows, with a margin around the sheet and spacing between cells, all in the picture's own pixels. Each cell becomes a region, named after the sheet and numbered across then down.

The regions follow the sheet as it is shown, so moving or resizing the picture first is fine. From there the frames can be traced over, exported one by one, or turned into a sequence with {frame.sequence-from-regions}.
