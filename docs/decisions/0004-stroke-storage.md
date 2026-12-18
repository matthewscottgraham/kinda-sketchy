# 0004: Stroke storage and input

**Status:** stroke storage passes on real trackpad strokes, and Wacom pen pressure works in the app through the native bridge, 18 December 2026. Real mouse strokes still to check.

## Proposed

- A stroke stores curve points: position, two handles, pressure and an editable width factor.
- Smoothing looks both ways along the stroke and stops at corners. Smoothing that trails the pointer was rejected because it shrank loops.
- The stored curve is fitted while drawing, so nothing jumps when the pointer lifts.
- Points can be added without changing the shape, then dragged to change width.

## Results on real trackpad strokes

11 strokes drawn by the user in a Mac web view window. The user said it felt fine.

| | |
|---|---|
| Points stored | 266 from 1,717, or 6.5 times fewer |
| Furthest the curve strays from the smoothed input | 0.40 units |
| Sideways movement from smoothing at the default, 0.4 | 0.05 units typical, 1.41 at most |
| Sideways movement from smoothing at full | 0.31 units typical, 5.67 at most |
| Samples a second | About 125 |
| Delay before the page receives a sample | About 6 ms |

The trackpad arrives as a mouse with fixed pressure. WebKit's separate force reading did change, reaching about 2, so trackpad pressure may be possible on Macs. It needs its own test. Until then, speed sets the width.

## Results on generated strokes

| | |
|---|---|
| Points saved, pen at 200 samples a second | 16.4 times fewer |
| Points saved, mouse at 120 | 8.6 times fewer |
| Points saved, trackpad at 60 | 4.9 times fewer |
| Points saved, mouse at 60 | 3.9 times fewer |
| Furthest the curve strays from the smoothed input | 0.42 units |
| Average error on loops, pen: trailing / both ways | 1.46 / 0.20 units |
| Live stroke of 401 samples in the Mac web view | 1 ms a frame, 3 ms at worst |
| 60-second pen stroke, 12,000 samples, in Node | 63 ms, too slow to refit whole every frame |

The target is five times fewer. Input at 60 samples a second misses it because there is little to remove.

## Wacom pen on macOS

Checked 18 December 2026 with 42 strokes from a Wacom tablet in the Mac web view test window.

| | |
|---|---|
| What macOS reports | Real pen pressure: 244 levels from 0 to 1 |
| What the web view receives | A mouse with pressure fixed at 0.5, so no pressure at all |
| Tilt | 0 in both, so the tablet or driver does not report it here |
| Samples a second | About 125, the same as the trackpad |

WebKit on macOS hands the pen to the page as a mouse. Pressure has to come from the native side of the app, which can see it.

**Built in milestone 5:** the app watches its own mouse and tablet events on macOS (`src-tauri/src/pen.rs`) and passes each pen pressure reading to the page before the event reaches the web view. A pointer that arrives as a mouse within 100 ms of a reading is treated as the pen and takes that pressure. Without a pen, speed sets the width as before. Confirmed with the Wacom tablet in the release app: harder presses draw wider lines.

## Still to do
- Real mouse strokes.
- For the build: refit only the end of long live strokes, and curve the width between points. It currently changes in straight lines, which leaves a visible peak.
