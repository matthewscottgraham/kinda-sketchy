# 0002: Pencil texture

**Status:** accepted for macOS, 18 December 2026. Windows still to check.

## The two techniques

Both draw from the same stored curve, width and pressure, so a stroke can switch between them.

- **A, toothy:** a ribbon follows the stroke, and pressure decides how much paper grain shows through. A grain setting runs from fine pencil to crayon.
- **B, soft:** small flecked marks are stamped along the stroke. It reads as soft graphite and builds up tone where lines overlap.

## Measurements

macOS 27.2 web view on an M3 Max, 2560 x 1600 pixels, CanvasKit with 4x multisampling. Times include waiting for the graphics chip.

| | A, toothy | B, soft |
|---|---|---|
| Pan 1,000 strokes from cache | 60 fps | 60 fps |
| Draw a live stroke | 3 ms | 5 ms |
| Redraw 1,000 strokes | 22 ms | 24 ms |
| Redraw 5,000 strokes | 91 ms | 116 ms |
| Prepare 1,000 strokes after opening | 66 ms | 83 ms |
| Redrawn twice, same pixels | Yes | Yes |
| Moved, same texture | Yes, within 1 level of 255 | Yes, within 1 level of 255 |
| Cut in two | Only the tapered tips change | No change |
| Zoomed out to 25% | About 22% darker | About 3% darker |

## Decision

B is the default Sketch brush. It gives the soft pencil look the brief asks for, cuts cleanly and keeps its tone when zoomed out. A is planned as a second, rougher preset.

## What this means for the build

- **Texture belongs to the stroke.** Grain fixed to the canvas would shimmer when an object or animation frame moves.
- **A stroke stores a seed, a grain origin and a starting distance.** The last two keep the texture unchanged after a cut.
- **Prepared strokes are cached** and dropped when off screen. 5,000 of them raised CanvasKit's reserved memory from 128 MB to 221 MB.
- **A needs two fixes:** square ends after a cut, and tone correction when zoomed out.
- **Zooming in past about 4x softens the grain**, because the texture has a fixed resolution. Large exports have the same limit.
- **SVG export embeds textured strokes as images**, as already planned.

## Still to check

- Windows, with the same test.
