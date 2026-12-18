# 0005: Project saving

**Status:** accepted for macOS, 18 December 2026. Both targets met. Windows still to check.

## Decision

Every save treats its files as one step. After any interruption, opening the project gives the old version or the new one, never a mix.

1. Check the files have not been changed by something else.
2. Write the new files into a hidden `.save` folder inside the project and flush them to disk.
3. Write a journal listing what goes where, with fingerprints of the old and new versions. From here the save will complete.
4. Move the files into place, flush, and remove the journal.

On opening, the app finishes a save that has a journal and discards one that does not. If a file matches neither the old nor the new version, something else changed it after the crash. The app then leaves everything alone and asks.

This code belongs in the Rust side of the app, behind a small file interface so it can be tested on a simulated disk.

## Safety results

The test save edits two files, adds a canvas and deletes a layer.

| Test | Result |
|---|---|
| Simulated power cuts, repeat power cuts and failed writes | 0 broken in 37,358 |
| Real process stopped at each of 29 steps | 18 old, 11 new, 0 broken |
| Any one of the 7 flushes left out | Some broken projects in each case, so all 7 are needed |
| Git branch switched while the app is open | Noticed, save refused, Git still clean |
| Crash during a save, then a branch switch, then open | Other branch never overwritten |

The simulated disk may lose, reorder, cut short or scramble anything not yet flushed.

## Speed

M3 Max, internal drive, full flush to disk. The layer has 1,000 strokes and is 1.0 MB.

| | |
|---|---|
| Save one layer (target 100 ms) | 26 ms, slowest 32 |
| Save a layer and its canvas file | 36 ms, slowest 43 |
| Save 10 such layers at once | 117 ms, slowest 124 |
| Turn the layer into text | 7 ms, or under 1 ms when only the changed stroke is rewritten |
| Read the layer back into objects | 4 ms |
| 500 undo steps | 1.8 MB, and undoing all of them restores the exact drawing |

Passing a layer from the web view to Rust was not measured.

## For the build

- Run saves off the main thread.
- Add `.save/` to the `.gitignore` created with each project.
- Before each save, check the whole project for outside changes, not just the files being saved. Compare sizes and dates first, so big projects stay quick.
- Something else could still change a file in the moment between the check and the move. Check again just before the journal is written.
- If the journal itself is damaged, open the project read-only and say so. Power cuts never caused this in the tests.
- Keep the simulated disk and the left-out flush checks as automated tests.

**Built in milestone 2**, in `crates/project-store`. The simulated disk, the left-out flush checks and a test that stops a real process while it saves all run with `cargo test`.

## Still to check

- Windows, where flushing folders works differently and virus scanners can briefly lock files.
- External drives, network drives and synced folders such as iCloud or Dropbox.

All saving code was written for this project with no added libraries. The undo test used Immer (MIT).

**Used again in milestone 7:** exported images are replaced as one step in the same way. They are written to a hidden folder and flushed, then the old and new folders swap names, with each rename flushed before the next. The same pretend disk stops the export at every step and cuts the power at every step, including again while tidying up, and the folder always holds the old export or the new one. The disk interface gained a folder rename for this.
