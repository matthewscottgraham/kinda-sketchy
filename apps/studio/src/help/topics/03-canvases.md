# Canvases and the view

A project can hold many canvases, listed on the left. Each has its own size, layers and regions.

## Canvases

- {canvas.new} makes one, up to 16,384 pixels a side. Choose what it is for, from a background, portrait, sprite, prop, tile or icon, and it starts at a size to suit: on white for a background or a tile, see-through for the rest. A width and height of your own can be typed in instead.
- {canvas.rename}, {canvas.up}, {canvas.down} and {canvas.delete} work on the one that is open. They are also under the button beside its name.
- {canvas.settings} sets the background colour, or makes the background see-through.

## Moving around

- Scroll to move. Holding Space, or the middle mouse button, and dragging works with any tool. {tool.hand} does the same without holding anything.
- Pinch, or hold {key:mod} and scroll, to zoom at the pointer.
- {view.zoom-in} and {view.zoom-out} zoom at the middle.
- {view.fit-canvas} shows the whole canvas. {view.actual-size} shows one canvas pixel for each point on screen.

## Two views at once

{view.split} shows two views side by side, of the same canvas or of two. Click one to work in it. It has a coloured edge.

## Grid, guides and snapping

- {view.grid} shows a grid. Its spacing is in {canvas.settings}.
- {view.guide-vertical} and {view.guide-horizontal} add a guide through the selection, or through the middle of the view. Drag a guide with the Select tool to move it.
- {view.clear-guides} removes them all.
- {view.snap} turns snapping on and off. Hold {key:mod} while dragging to stop it for a moment.

Things snap to points, edges, centres and guides, and to the grid while it is shown.
