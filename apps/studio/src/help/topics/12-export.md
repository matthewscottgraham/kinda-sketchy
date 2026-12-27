# Exporting

Choose {canvas.export}. Each canvas remembers its own settings.

## What is written

Every [region](regions) that is ticked becomes a picture. With no regions ticked, the whole canvas becomes one. References are never included.

Beside the pictures is a file called export.json. It lists each picture's name, kind, size, pivot, tags and frame timing, for apps that import them. It also names the canvas and the [group](canvases) it is in, so an app reading the folder can file everything under the right character or place by itself.

## Every canvas at once

{project.export} writes the whole project in one go, into a folder named after it. Each canvas becomes a folder of
its own, under a folder for its [group](canvases) where it is in one, and each keeps its own settings, so a packed
walk and loose backgrounds come out of the same run.

Beside those folders is an export.json that names every one of them, with its group and its canvas. An app can be
pointed at the folder and file everything itself.

- A canvas with nothing to export is left out.
- A canvas folder the index does not name, such as one for a canvas since deleted, is taken away.
- Stopping leaves the canvases already written as they are, and the folder keeps the list it had.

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
- The kinds limit the export to portraits, sprites and so on. They leave the others out of the folder altogether.
- **Regions set to Automatic are** sets what this canvas's regions export as when they are set to Automatic, which is how a canvas of backgrounds is said once rather than region by region. A new canvas takes it from what it is for. Any region can still be set to a kind of its own in the [Regions](regions) panel.
