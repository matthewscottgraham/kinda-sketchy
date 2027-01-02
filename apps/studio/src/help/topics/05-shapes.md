# Shapes and points

## Drawing shapes

Choose {tool.rect}, {tool.ellipse}, {tool.polygon} or {tool.line} and drag on the canvas.

- Hold {key:shift} to keep the sides equal, or to turn a line in steps.
- Hold {key:alt} to draw from the middle.

Fill, Outline, Width and Sides are in the Tool options panel, which shows only what the tool in use needs: Sides for the polygon alone, Width once there is an outline to set it on, and a line's colour and width outright, as a line is an outline and nothing else. They are used for new shapes, and with the Select, Edit Points or Lasso tool they change the selected ones.

## Editing points

Choose {tool.point} and click a shape to see its points.

- Drag a point to move it. Drag its handles to change the curve.
- Hold {key:alt} while dragging a handle to move it apart from the other one.
- {point.corner} and {point.curve} set what the picked points are, and the Tool options panel offers both. Double-clicking a point switches it between the two.
- Double-click the outline to add a point.
- Hold {key:shift} and click, or drag a box, to pick several points.
- {edit.delete} removes the picked points. The arrow keys move them.

Strokes have no points to edit. Use {tool.width} and {tool.opacity}, or {stroke.outline} first.

## Bringing shapes in from another app

{canvas.import-svg} reads an SVG file from Inkscape, Illustrator, Figma or anything else that writes one. What it holds arrives on a layer of its own, named after the file, selected and ready to edit as any other shapes.

Groups, ids, names, colours and gradients come across. SVG holds things this app does not, such as text, clipping and filters, so before anything is imported a list says what did not survive and how much of it there was. Cancel there and nothing is added.

The drawing arrives at its own size, centred, or shrunk to fit when it is larger than the canvas.
