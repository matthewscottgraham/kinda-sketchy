# Layers

Layers are listed on the right, with the top one first. New artwork goes into the highlighted layer.

## Working with layers

- The plus button adds a layer above the one you are on.
- Double-click a name to rename it, or press F2 while it has the focus.
- The eye hides a layer and the padlock locks it. You cannot draw on a hidden or locked layer.
- The arrows under the list move a layer up or down. Dragging a row does the same.
- The arrow beside a name lists the objects in the layer. Each can be hidden or locked too, and dragging a row moves an object up or down the drawing order. A row only drops among the rows beside it, so an object stays in its own layer or group.

## Blending and opacity

The row under the list changes the selected objects, or the whole layer when nothing is selected. It has a blend mode, such as Multiply for shadows, and an opacity.

## Clipping

Turn on Clip to show a layer only where the layer below it has paint. This keeps shading inside a coloured shape. Objects can be clipped to the object below them in the same way.

## Masks

The menu beside Clip turns an object or layer into a mask. A mask is not drawn itself: whatever is clipped to it is
shown through it. There are four kinds.

- Where it has paint. The usual one, and the same shape as clipping.
- Where it is light. White shows everything, black nothing, and grey part of it, so a gradient fades out what is clipped to it.
- Where it has none, and where it is dark. The opposite of the first two, for cutting a hole.

A mask with nothing clipped to it is drawn as usual, so turning one on before putting something above it changes
nothing yet.

## Effects

The Effects panel on the left holds blur, shadow, glow, outline and colour adjustments for the selected objects, or
for the whole layer when nothing is selected.

- Add an effect picks the kind. Several can be stacked, and each one works on what the one above it left.
- The tick turns one off without losing its settings, and the arrows change their order.
- Sizes are in canvas pixels, so an effect looks the same however far you zoom in and whatever scale you export at.
- Effects are part of the object, so they move, scale and turn with it, and they are saved and undone with it.

Exported SVG carries effects as filters, and a mask as an SVG mask. Reading such a file back brings this app's own
effects with it; another app's filter cannot be read, and a mask comes back as nothing, as clipping does.
