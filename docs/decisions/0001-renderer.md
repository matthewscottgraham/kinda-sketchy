# 0001: Render with CanvasKit

**Status:** accepted for macOS, 18 December 2026. Windows and a real iPhone still to check.

## Decision

Use CanvasKit 0.42 (Skia, BSD-3-Clause) with 4x multisampling, behind the renderer interface. Canvas 2D stays the fallback.

## How it was tested

One generated drawing in both libraries: 5,000 variable-width strokes in four layers, with multiply blending, an elliptical clip, layer opacity and one blurred group. Off-screen strokes were skipped. The view was 2560 x 1600 pixels.

It ran in the macOS 27.2 system web view, which Tauri uses, on an M3 Max, and in Safari on an iPhone 17 simulator. The simulator uses the Mac's graphics chip, so it shows compatibility and says nothing about phone speed.

## Results

Milliseconds to finish drawing one frame, including waiting for the graphics chip. A 60 fps frame is 16.7 ms.

| Mac | CanvasKit | Canvas 2D |
|---|---|---|
| Pan and zoom from cache | 2 | 3 |
| Drawing a new stroke | 2 | 4 |
| Redraw one layer of 1,250 strokes | 10 | 9 |
| Redraw everything, whole drawing in view | 26 | 32 |
| Redraw everything, zoomed in 2x | 12 | 25 |
| Redraw everything, zoomed in 8x | 7 | 29 |
| **20,000 strokes:** whole drawing | 90 | 78 |
| 20,000 strokes: zoomed in 2x | 19 | 44 |
| 20,000 strokes: zoomed in 8x | 9 | 33 |

| Target | Result |
|---|---|
| Pan and zoom at 60 fps | Met from cache, with a steady 17 ms per frame. Redrawing all 5,000 strokes every frame gives about 45 fps. |
| A new stroke within two frames | Likely. The drawing work takes 2 ms. The delay from pen to screen was not measured. |
| Start-up adds under one second | Met after the first launch, at about 0.3 s including the first draw. **Missed on the very first launch:** 1.5 s once on the Mac and 3.4 s once on a fresh simulator. |

The two libraries gave matching pictures. Edges looked the same at 5x magnification.

## Why CanvasKit

Canvas 2D was close on speed, so speed alone does not decide it. CanvasKit wins because blur, shadows, colour filters and curve-preserving shape booleans come with it, and the same code draws the screen and the exports. Canvas 2D has no filters in the Mac web view, so the test needed a separate WebGL blur just to take part.

## What this means for the build

- **Multisampling is required.** Without it, 6,725 visible strokes took 536 ms. With it, 14 ms.
- **Pan and zoom move a cached picture**, then redraw sharply when the movement stops.
- **Skip off-screen objects** before drawing.
- **The first launch needs a warm-up.** Compile the common shaders while the start screen is showing.
- **Download size:** 7.3 MB, or 2.9 MB compressed. It is bundled with the app and never fetched.
- **Memory:** CanvasKit reserved 128 MB for this drawing, not counting graphics memory. Objects must be freed by hand, so the backend owns all of them and tests check for leaks.
- **Security policy:** the app's content policy will probably need `wasm-unsafe-eval`. Check in milestone 1.

## Still to check

- Windows, using the same test. The plan requires this before milestone 3.
- A real iPhone, for speed and memory.
- Pen-to-screen delay, in S4.
