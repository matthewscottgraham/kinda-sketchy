# Canvases and the view

A project can hold many canvases, each with its own size, layers and regions. The button beside the project's
name in the bar along the top carries the name of the canvas being worked on, and opens the rest as a card in
the middle of the screen. Click one to work on it, which closes the card.

## Canvases

- {canvas.new} makes one, up to 16,384 pixels a side. Choose what it is for and the whole canvas is laid out for that job: its size, its regions, what they export as and, for a character, a sequence over each row. Everything it sets can be changed afterwards, and the dialog says what it will make before you make it.
- **Background** is a whole scene in one region, 1920 x 1080 on white.
- **Portraits** is a character's face, one region for each emotion you list, 768 x 1024 and see-through. Write the emotions separated by commas; the regions are named as you write them.
- **Character** is a character in the world, 512 x 512 and see-through: a row of frames for walking and a row for standing still, in each of four views, with a sequence over each row named Walk Front, Idle Front and so on. Tick **One side only** for a game that draws the other side mirrored, which leaves the left rows out. No idle frames leaves those rows out as well.
- **Props** is a number of objects, 512 x 512 and see-through, named Prop 1 and up.
- **Something else** is a size and a count of regions of your own, such as a tile or an icon.
- The size given is the size of each region. Where there is more than one, the canvas is made large enough to hold them all: side by side in rows for a character, and otherwise as close to square as the count allows. The regions abut, so what is drawn inside a box is exactly what it exports. A sheet that is not a character's starts without a sequence, and {frame.sequence-from-regions} turns its regions into frames.
- {canvas.rename}, {canvas.up}, {canvas.down} and {canvas.delete} work on the one that is open. Right-click a canvas in the list for the same, wherever the press lands.
- {canvas.settings} sets the size and the background colour, or makes the background see-through. A canvas can be resized whenever you like: artwork, guides and regions keep where they are, so a smaller canvas cuts off whatever falls outside it rather than moving anything.

## Groups

Canvases can be gathered into groups, one for each character or place: Wren's portraits and her walk in one, the forest path in another. A canvas is in one group or none, and the ones in no group are listed at the top.

- {canvas.new-group} makes a group and puts the open canvas straight into it. A canvas's own right-click menu has the same, and a **Move to** list of the groups to send it to one that is already there.
- Right-click the empty space in the card for **New Canvas** and a **New Group** that starts empty, taking no canvas in.
- Drag a canvas onto another to put it in that one's place, in that one's group. Drop it on a group's heading to add it at the end of that group, or on No Group, which appears under the list while you drag.
- {canvas.rename-group} and {canvas.ungroup} work on the group of the open canvas. Right-click a group for a canvas made straight in it, renaming, moving it up or down, and deleting it.
- Click a group's heading to fold it away, leaving the heading and how many canvases are in it, and again to open it. A canvas dropped on a folded group opens it. Which groups are folded belongs to the project on screen rather than the project file, so it is neither saved nor undone.
- {canvas.delete-group} keeps the canvases of the group and leaves them in no group.
- {canvas.up} and {canvas.down} move a canvas within its own group.

A group is more than tidiness: an export names the group its canvas is in, so an app importing the folder can file the pictures under the right character or place. See [Exporting](export).

## Moving around

- Scroll to move. Holding Space, or the middle mouse button, and dragging moves the view with any tool in hand.
- Pinch, or hold {key:mod} and scroll, to zoom at the pointer.
- {view.zoom-in} and {view.zoom-out} zoom at the middle.
- {view.fit-canvas} shows the whole canvas. {view.actual-size} shows one canvas pixel for each point on screen.

## Panels

The panels sit in three docks around the work: a column down each side and a strip along the foot. Drag a panel by its header to move it to another dock, or to reorder it within one. A line shows where it will land.

- Click a panel's title to fold it away and open it again, where it has a fold arrow.
- Drag the bar between a dock and the work to resize that dock. Each dock keeps its own size whatever is in it.
- {view.reset-panels} puts every panel back where it started. It is greyed out until something has been moved.

Where the panels sit is kept on this computer rather than in the project, so it stays the same whichever project is opened, and sharing a project never moves anybody else's panels.

Any box in the panels holding a number, such as a size, an angle or an opacity, can be dragged sideways to
change it, rather than typed into or stepped with the arrows. Hold {key:shift} while dragging for ten at a
time and {key:alt} for a tenth. Clicking the box still puts the cursor in it to type.

## Grid, guides and snapping

The Guides panel on the left holds the grid, the straight guides and the perspective, each folding away on its
own. Every one of the three carries an eye, a magnet and a padlock in its heading: the eye draws it or puts it
away, the magnet decides whether things snap to it, and the padlock leaves it drawn but stops it being changed
or taken hold of by accident.

- {view.grid} shows a grid. Its fold sets the spacing, how many parts each cell is split into, its colour, how plainly it is drawn, and whether things snap to it. Spacing and subdivisions are also in {canvas.settings}.
- {view.guide-vertical} and {view.guide-horizontal} add a guide through the selection, or through the middle of the view, and so do Add down and Add across in the fold. Drag a guide with the Select tool to move it.
- {view.guide-from-selection} adds a guide along whatever is selected, taking its angle from the line itself, or from the longer side of its frame. It is the quickest way to carry an angle already drawn across the rest of the canvas.
- A guide can lean. Hold {key:alt} and drag a guide with the Select tool to turn it about the edge it is measured from, and hold {key:shift} as well to turn it in steps of 15 degrees. The Guides fold also takes an angle in degrees and adds a guide at it. A guide leans up to 89 degrees either way, where one measured down the canvas would become one measured across it.
- The angle is measured clockwise, as Rotate is, so a guide down the canvas leans to the left at a positive angle and a guide across it leans downwards.
- {view.guides} puts every straight guide away without losing it.
- {view.clear-guides} removes them all.
- {view.snap} turns snapping on and off altogether, over all three magnets. Hold {key:mod} while dragging to stop it for a moment. While snapping is off the magnets read as off, and turning one on turns snapping back on with it.

Things snap to points, edges, centres and guides, and to the grid while it is shown and set to snap. The grid snaps to its subdivisions, not only to whole cells. Points, edges, centres and guides win over the grid, as its lines are close together. Where two guides cross is a point, and so is where a guide that leans meets a straight one or an edge of the canvas. A straight guide wins over one that leans, which is the newer and the less expected of the two.

## Measurements

Numbers appear beside the work while it is drawn, moved, scaled or turned: the size of a box, the length and angle of a line, how far something has moved, what a scale comes to as a share of the old size, and how far a turn has gone. They are in canvas pixels, the only unit in the app, and they are never exported.

- {view.measurements} turns them off and on.
- {view.selection-size} keeps the size of what is selected on screen even while nothing is being dragged. It is off to begin with, since it sits over the artwork.

## Perspective

A canvas can carry one set of receding lines, drawn to work against and never exported. The Guides panel on the left sets them up, and so does the View menu.

- {view.perspective-1} is for looking straight at a wall, with depth running back to one point.
- {view.perspective-2} is for looking at a corner, each wall running to its own point.
- {view.perspective-3} adds a third point above or below, so uprights lean towards it as well.

The eye line runs right across the view, and each vanishing point draws a fan of lines through it. Drag a point with the Select tool to move it; a point sitting on the eye line carries the eye line with it, so the others on it follow. Hold {key:mod} while dragging to place it between whole pixels.

- {view.perspective} hides the lines without losing them.
- {view.lock-guides} leaves every guide drawn but stops its handles being picked up by accident.
- {view.clear-perspective} takes them away. It can be undone.

The Guides panel sets how many lines each point draws, how plainly they are drawn, and a colour for each point. The colours start after the three axes of a view into depth: across in red, up in green and back in blue. Lock perspective leaves the lines drawn but stops the points, the eye line and these settings being changed, and the panel's own switch turns its snapping off.

While snapping is on, and the perspective is set to snap, a line drawn with the Line tool that is already close to a receding line is pulled onto it. Hold {key:shift} instead to keep the line to 45 degree steps, or {key:mod} to stop both.

## Symmetry

With symmetry on, everything drawn with a brush or a shape tool arrives as several copies at once, mirrored or turned about a centre. The copies are real, separate objects added in one undo step. The Symmetry panel on the right sets it up, and so does the View menu.

Editing one of them edits the rest, mirrored: moving, resizing, turning, editing points, erasing, and changes to colour and the rest of the appearance. Each copy keeps its own name, and hiding or locking one leaves the others alone. Editing them all at once, such as moving the whole set, does exactly what it says instead. Deleting one copy leaves the rest where they are.

- {view.symmetry-vertical} mirrors left to right, about a line down the canvas.
- {view.symmetry-horizontal} mirrors top to bottom.
- {view.symmetry-quadrant} does both at once, so everything arrives four times.
- {view.symmetry-radial} turns the copies evenly all the way round. The Symmetry panel sets how many ways.
- {view.clear-symmetry} turns it off. Picking the kind already in use turns it off as well.

Drag the centre with the Select tool to move it. {view.lock-guides} stops that happening by accident. Moving the centre, changing the kind of symmetry, or turning it off, leaves the copies already drawn as ordinary separate objects: they stop following each other, because the mirror they were made with is no longer the one on the canvas. A canvas keeps its symmetry with the rest of the drawing, so it is still set up next time the project is opened.
