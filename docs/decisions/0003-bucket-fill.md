# 0003: Bucket fill

**Status:** accepted, 18 December 2026.

## Decision

Find the area on a temporary picture of the lines, close gaps using the line ends, then trace the area into an ordinary editable shape.

1. **Join line ends.** Each end is joined to the line or end it was heading towards, up to the Gap size setting. Two ends that point at the same corner are joined through that corner.
2. **Flood from the click,** starting with a small view and widening only if needed.
3. **Take in small pockets** closed off mainly by these joins, such as between detail strokes. Rooms separated mainly by ink stay separate.
4. **Extend the fill under the ink** to the middle of the line, so no pale edge shows.
5. **Trace, smooth and thin** the outline. Holes are kept.

The usual pixel method, where gaps are closed by width alone, was the comparison.

## Results

Gap size 24. A pass means no unfilled patch thicker than 1.5 units and no more than 1.5% spilled outside.

| | Line ends (chosen) | Pixel method |
|---|---|---|
| 20 sample areas (target 18) | 19 | 13 |
| Random shapes, plain | 170 of 173 | 110 of 173 |
| Random shapes with loose detail inside | 402 of 427 | 182 of 427 |
| Two rooms sharing a wall with a gap | 199 of 200 | 199 of 200 |

The random shapes were not used for tuning. A second new set gave the chosen method 131 of 137, 415 of 463 and 200 of 200. All shapes were generated, not drawn by a person.

| Speed on an M3 Max | |
|---|---|
| Fill one shape | 1 to 35 ms |
| Fill one of 400 shapes, 1,750 lines | About 0.2 s |
| Click the open background of that drawing | About 0.3 s |

## Known limits

- **Gap size must be larger than the gap.** At 12, most shapes with gaps of up to 18 stayed open. The app says the area is open and changes nothing.
- **Strokes that nearly cross a shape can split it.** The remaining part needs a second click.
- **Very small shapes** can spill slightly at a gap. This is the one sample area that failed.
- **A fill does not follow later line edits.** It is an ordinary shape once made.

## For the build

- Run the fill off the main thread, so a slow one never blocks drawing.
- Gap size is measured in canvas units. Test whether screen units feel better when zoomed in.
- Show the joins briefly when a fill fails, so the open spot is easy to find.
- Keep the 20 areas and the random shapes as automated tests.

All code was written for this project. No outside code or assets were used for the fill.

**Built in milestone 6:** the method is in `packages/fill` and gives the same answers as S3: 19 of the 20 areas, with the tiny area the one that fails. It runs in a Web Worker. A click inside a shape with no lines drawn over it changes that shape's fill, and a click on an area filled before changes its colour. New fills go under the lowest stroke or line in the target layer. The gap is set in the tool bar, 24 canvas pixels by default. When an area is open, the joins it tried are shown until the next click. Gap size in screen units is still to try.
