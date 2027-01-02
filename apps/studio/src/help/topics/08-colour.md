# Colour

## Filling line art

Choose {tool.fill}, pick a colour and click inside an area.

- Small gaps between line ends are closed for you. Gap sets the widest one, in pixels.
- If an area is still open, the app shows where. Close it with a line, or make Gap larger.
- Clicking an area you filled before changes its colour.
- The colour goes under the lines, into the layer you are on.

## Picking colours

Press a colour to open the picker. It takes HEX, RGB or HSL values and an opacity, and lists recent colours and the project's palettes.

{tool.eyedropper} picks up a colour from the canvas for fills and brushes. Hold {key:shift} and click to pick it for outlines.

## Gradients

1. Choose {tool.gradient}.
2. Drag across a filled shape. The gradient runs from where you press to where you let go.
3. Drag its ends to change it.

The strip above the canvas holds the colours. Press the strip to add one, drag one to move it, and use the Stop colour to change it. With the keyboard, move to a stop and use the arrow keys, or Delete to remove it.

## Palettes

The Palettes tab on the right keeps colours that every canvas in the project shares.

- Click a colour to draw with it. The selected objects take it too.
- Hold {key:shift} and click to use it for outlines.
- Double-click a colour to change, name or delete it, or press F2 while it has the focus.
- The plus button adds the colour you are using now.

Changing a palette colour does not change what you have already drawn.

## Changing colours you have already drawn

{canvas.remap-colours} lists every colour in the selection, or in the whole canvas when nothing is selected, with
how many times each is used. Set what each one should become, then accept. Fills, outlines, gradient stops, pencil
strokes and text are all covered, and how see-through a colour is stays as it was.

Map to Palette fills in all of them at once, each going to the swatch of a palette it looks most like. Looks most
like goes by how the eye reads a colour, not by its numbers, so a dark blue does not land on a dark green. Nothing
is changed until you accept, and one accept is one step in the history.

## Palettes from other apps

{project.import-palette} reads a palette file and adds it to the project. Three kinds are read:

- `.gpl`, GIMP's palette, which Krita, Inkscape, Aseprite and others write.
- `.hex`, one colour per line, six or eight hex digits.
- `.json`, this app's own, which keeps the groups and the names of the colours.

{project.export-palette} writes the first palette out, in whichever of those you pick. Only the JSON keeps groups
and names; the other two are a flat list of colours. Adobe's `.ase` is not read or written.
