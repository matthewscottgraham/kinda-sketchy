# Exporting

Choose {canvas.export}. Each canvas remembers its own settings.

## What is written

Every [region](regions) that is ticked becomes a picture. With no regions ticked, the whole canvas becomes one. References are never included.

Beside the pictures is a file called export.json. It lists each picture's name, size, pivot, tags and frame timing, for apps that import them.

## Where it goes

Pictures go into a folder named after the canvas, inside the project's exports folder. Choose picks another place and Show opens it.

Exporting again replaces the last export. If the folder holds files the app did not write, it stops and says so.

## Profiles

- **Images** writes loose PNG files.
- **Sprites** packs them into shared pictures, called atlases, for games.

You can change any setting after picking a profile. Use Profile Settings puts them back.

## Settings

- **Scale** makes pictures larger or smaller. 2 gives twice the pixels.
- **One image for each layer** exports the layers of a region apart.
- **File names** is a pattern. `{region}` is replaced by the region's name, and so on.
- **Padding** and **Edge** leave space around each picture in an atlas, so that neighbours do not show at the edges.
- The kinds at the bottom limit the export to portraits, sprites and so on.
