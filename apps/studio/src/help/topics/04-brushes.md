# Brushes and strokes

Every line you draw stays a line, which you can move, reshape and recolour later.

## Drawing

Choose {tool.brush}. The Tool options panel has the brush, its colour, its size and Smooth. More smoothing gives steadier lines that follow the pointer more loosely.

- Ink, Fine Liner and Brush Pen draw solid lines.
- Sketch and Soft Shading look like pencil.
- Marker and Flat Colour are for colouring by hand.

The star keeps a brush at the top of the list. {brush.smaller} and {brush.larger} change the size. Hold {key:alt} and click to pick up a colour from the canvas.

## Pens

With a pen, pressing harder draws wider. With a mouse or trackpad, a quick movement draws thinner.

## Erasing

Choose {tool.eraser}, then how it works in the Tool options panel:

- **Parts of Strokes** cuts away what is under the eraser.
- **Whole Objects** removes everything it touches.

The eraser works on the layer you are on, so other layers are safe.

## Changing a line's width

Choose {tool.width}. Press on a stroke and drag away from it to widen it there, or towards it to narrow it.

## Fading a line along its length

Choose {tool.opacity}. Press on a stroke and drag up to make it solid there, down to make it see-through. The
fade eases between the points either side, so a line can come out of nothing and go back into it.

Both tools press on the nearest point, and add one where none is close, without changing the shape the line
already has.

## Nudging lines about

Choose {tool.nudge}, then drag across your lines and shapes. Points under the ring follow the pointer, hardest in the middle and not at all at the edge, so lines bend rather than jump. A shape becomes an outline of points the first time it is pushed, the same as editing its points by hand.

Size sets how wide the ring is and Push sets how closely the lines follow. Keep dragging and the brush carries the line with it.

Pushing adds points to a line where it needs them to bend. Use {stroke.simplify} afterwards for fewer points. The brush works on the layer you are on, and leaves locked and hidden objects alone.

## Tidying lines

Select strokes first, then use:

- {stroke.smooth} for steadier lines.
- {stroke.simplify} for fewer points.
- {stroke.outline} to turn lines into filled shapes, which you can edit point by point.
