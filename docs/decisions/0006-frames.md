# 0006: Frames and sequences

**Status:** accepted, 19 December 2026, and built in milestone 8. The decisions taken and what was built are at the end.

Milestone 8 needs an answer to the risk the roadmap names: what links a frame to its artwork. This proposes one model for two ways of animating, the screens that go with it, and the file format.

## Two ways to animate

| | Drawn in place | Laid out as a sheet |
|---|---|---|
| How it looks | Every frame drawn in the same spot, one on top of the next, like a flipbook | Frames drawn side by side, each in its own box |
| Good for | Walks, idles, anything drawn over the last frame | Effects, icons, poses copied from a sheet |
| Region | The same box for every frame, scoped to that frame's own groups | One region per frame, drawing everything in its box |
| While drawing | Only the current frame shows, with onion skin | Everything shows, as now |

Both are the same thing underneath: **a frame is an entry in a sequence that points at a region.** The difference is only whether the region has a scope. Nothing new owns artwork, as the architecture already decided.

## The model

```ts
interface Sequence {
  id: Id; name: string;
  fps: number;           // 12 by default
  loop: boolean;
  frames: SequenceFrame[];
}
interface SequenceFrame {
  id: Id;
  region: Id;
  hold?: number;         // frames to show it for, 1 if missing
}
```

- Sequences are saved in `canvas.json` under `sequences`, left out when there are none, like guides and regions.
- **Change from the architecture:** a frame stores `hold`, a whole number of frames, instead of `durationMs`. Animators time in frames ("on twos"), and changing the frame rate then keeps the timing in step. Milliseconds are worked out on export.
- Two entries may point at the same region, which is how a frame is held in two places or shared between two sequences. The roadmap's test for shared regions covers this.

### Frame groups

A drawn-in-place frame's artwork lives in groups, one in each layer it uses, all named after the frame ("Walk 3"). Its region's scope lists those groups. Layers stay separate, so ink and colour can still be on their own layers and the fill tool still tucks colour under ink.

```
Ink layer
  Walk 1   group  <- in the scope of region "Walk 1"
  Walk 2   group  <- in the scope of region "Walk 2"
Colour layer
  Walk 1   group  <- also "Walk 1"
  Walk 2   group
Background layer   <- in no frame, so it shows behind every frame
```

## While drawing

One sequence is open at a time, chosen in the timeline. Its current frame decides what the canvas shows.

- **Other frames are hidden on screen only.** Groups in the scope of another frame of the open sequence, and not in the current frame's scope, are left out of the drawing and out of clicks. Nothing in the document changes, so stepping through frames adds no undo steps and no file changes. Artwork in no frame, such as a background, always shows.
- **New artwork goes into the current frame.** Drawing on a layer puts the new object in the current frame's group in that layer. If the frame has no group there yet, one is made and added to the scope in the same undo step. This answers "where do I draw frame 3": pick frame 3, draw.
- **Onion skin** draws neighbouring frames faded under the current one, the earlier ones tinted warm and the later ones cool. Each is moved so its pivot lines up with the current frame's, or its top left when there is no pivot. That means onion skin works for sheet frames too: the frame next door is shown where the current one is.
- The layers panel shows other frames' groups dimmed with a note that the timeline hides them, so nothing seems lost.

## Frame commands

Each is one undo step.

| Command | Drawn in place | Laid out as a sheet |
|---|---|---|
| New Frame | Adds an empty frame after the current one, with the same box and pivot | Adds a region the same size beside the last one |
| Duplicate Frame | Copies the frame's groups with new IDs, directly above the originals, and a new region scoped to the copies | Adds another entry for the same region, as a hold |
| Delete Frame | Removes the entry. Its region and groups go too, unless another entry still uses them | Removes the entry. The region goes if nothing else uses it. Artwork stays, as the frame never owned it |
| Move Frame Earlier / Later | Reorders entries. Dragging in the timeline does the same | Same |

Frame regions are named "Walk 1", "Walk 2" and so on, and renumbered when frames move, unless renamed by hand. Their region IDs never change, so a re-import in Crumbs still updates the same assets.

## Starting a sequence

- **New Sequence** makes a drawn-in-place sequence. Its first frame takes the picked region's box, or the selection's bounds, or the whole canvas. If artwork is selected, it is grouped into the first frame, one group per layer.
- **New Sequence from Regions** makes a sheet sequence from the included regions in list order, or only those with a chosen tag.

## Screens

The timeline is a panel along the bottom of the canvas area, which can fold away. Everything happens in it except drawing.

```
+---------------------------------------------------------------------------------+
| [Walk v] [+]   12 fps   [x] Loop   [>]   Onion: 1 before, 1 after   [ ]          |
| +------+------+------+------+-----------+------+------+------+                   |
| |  1   |  2   |  3   |  4   |  5  (x2)  |  6   |  7   |  8   |  [+]              |
| | img  | img  |*img* | img  |   img     | img  | img  | img  |                   |
| +------+------+------+------+-----------+------+------+------+                   |
+---------------------------------------------------------------------------------+
```

- Each cell is a thumbnail, wider when held for longer. The current frame is outlined. Click to go to a frame, drag to reorder, drag a cell's right edge to change its hold.
- **Playback** runs in a preview beside the strip, from small cached pictures of each frame lined up by pivot, never by moving the canvas view. This works for both kinds of sequence and keeps playback smooth however heavy the canvas is. Pictures are redrawn when the frame's artwork changes. When paused, the canvas follows the current frame.
- The Regions tab lists a sequence's frame regions folded under the sequence's name, so eight frames do not bury the other regions.

Proposed shortcuts: Enter plays and pauses, comma and full stop step back and forward, Shift+O turns onion skin on and off, and Alt with the left and right arrows moves the current frame. Space stays as pan.

## Export

Each frame exports as its region already does. `export.json` also gains a `sequences` list (name, fps, loop, and each frame's image and duration in milliseconds), which costs little now and is what milestone 9's asset package needs.

## Walking through the test

An eight-frame walk at 12 fps:

1. Draw the first pose on the Ink and Colour layers, select it, choose New Sequence. Frame 1 holds the pose, and the region fits it with the pivot at the feet.
2. Duplicate Frame seven times. Each copy is its own group, so changing frame 4 never changes frame 3.
3. Step through with comma and full stop, adjusting each pose over the onion skin.
4. Press Enter to watch it loop at 12 fps. Drag frame 5's edge to hold it for two frames.
5. Export Images writes Walk 1 to Walk 8 and their timing.

## Building it

1. **Document:** sequence types, file format and edits. Frame commands as pure functions over a canvas, tested without a screen.
2. **Editor:** the display filter for hidden frames, applied to drawing and hit tests. New objects going into the current frame's group.
3. **Renderer:** onion skin layers, faded and tinted. Small cached frame pictures for thumbnails and playback.
4. **App:** the timeline panel, playback clock, commands and shortcuts.
5. **Export:** sequences in `export.json`.

Tests, as the roadmap lists: frame commands (duplicate makes an independent copy in one undo step, delete keeps shared regions), shared regions in two sequences, and playback timing from a fake clock. Holds are tested by checking which frame shows at each moment.

## Decided

Settled on 19 December 2026, all as recommended:

1. A frame's length is a hold in whole frames. Milliseconds are worked out on export.
2. Delete Frame deletes the frame's own artwork, as animation apps do. It can be undone, and anything another frame still uses stays.
3. The timeline runs along the bottom of the canvas area and can fold away.
4. Shortcuts: Enter plays and pauses, comma and full stop step back and forward, Shift+O turns onion skin on and off, Alt with the left and right arrows moves the current frame.
5. Onion skin is tinted: warm for earlier frames, cool for later ones.

## Built in milestone 8

Everything above is built except folding a sequence's regions under its name in the Regions tab, and choosing a tag for New Sequence from Regions. The model, the hiding, drawing into the current frame, onion skins, the frame commands, holds, the timeline and `export.json` work as described. The roadmap lists the small choices made along the way. All of it was written for this project with no added libraries.
