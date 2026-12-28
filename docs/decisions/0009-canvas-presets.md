# 0009: What a canvas is made for

**Status:** proposed, 28 December 2026. Nothing is built.

[Decision 0008](0008-groups-and-project-export.md) made a canvas say what its pictures are for, and the project say
whose they are. New Canvas still asks the question the wrong way round. It offers six kinds of picture, a width, a
height and a count of regions, and leaves the work of turning those into a usable canvas to the person drawing. A
character's walk needs its regions laid out by hand and eight sequences built one at a time, every time. This proposes
that New Canvas lays out the whole canvas for the job it is for.

## What a project is made of

Four kinds of canvas cover the work, and nothing else has come up in practice:

1. **A background**, one picture filling a single region.
2. **A character's portraits**, one per emotion.
3. **A character's sprites**, standing and walking, in four views.
4. **Props**, one picture each.

## What the importing app needs

Crumbs takes a package and files every asset in it, so what it expects is what these presets have to produce. From its
importer and its character model:

- **Every asset becomes one picture, and every sequence becomes one animated picture.** A sheet is never one thing on
  the other side. A canvas of twelve portraits arrives as twelve pictures, and a walk arrives as one animated picture
  per view.
- **Portraits are held one per emotion.** The emotion is a word, matched by name.
- **A character's sprites are held per view, in two sets**, standing still and walking, each set naming a picture for
  front, back, left and right. The standing set can be left empty. A view with no picture of its own borrows the
  opposite side, drawn back to front, so a character drawn from one side still turns around.
- **Props and backgrounds are one picture each**, and a background is also what a map is painted from.

So a character needs up to eight animated pictures, or six where one side is mirrored. The canvas has to carry a
sequence for each of them, not one sequence for the sheet.

## The presets

**I recommend New Canvas offers the four jobs above, each laying out the canvas, its regions, their kinds and its
sequences, with a fifth choice for a canvas of your own.**

| Preset | What it lays out | Kind |
|---|---|---|
| Background | 1920 x 1080 on white, one region over the whole canvas, named after the canvas | `background` |
| Portraits | One region of 768 x 1024 per emotion, named for the emotion | `portrait` |
| Character | A row of regions of 512 x 512 per view per state, with a sequence over each row | `sprite` |
| Props | A number of regions of 512 x 512, named Prop 1 and up | `prop` |
| Something else | A size and a count of regions, as the dialog asks today | Automatic |

Every size is a starting point, as the kinds' sizes are today, and the regions can be moved, renamed and added to
afterwards. A preset is a layout, not a mode: nothing about the canvas remembers which preset made it.

- **Portraits start at four emotions**, neutral, happy, sad and angry, with the rest added by typing. The importing
  app's list is longer, and a canvas of all of it is a day's drawing laid out before a line is drawn. The four are the
  ones a scene needs first.
- **A character starts at four frames walking and two standing**, in four views, which is eight rows and 24 regions on
  a 2048 x 4096 canvas. An option for one side only drops it to six rows, leaving the other side to the mirror.
- **Props ask for a count**, as regions do today.

## Laying a sheet out in rows

`regionSheet` puts a count of equal boxes in the squarest grid it can. A character sheet needs a row per sequence, of
the length that sequence has, so the rows cannot come from one count.

**I recommend a second layout function beside it**, taking a list of rows, each a name and a count, and returning the
regions with the canvas size to hold them. A row is laid out left to right, rows run down, and a short row leaves the
rest of its line empty rather than wrapping into the next. `regionSheet` stays as it is for the Props preset and for
the count the dialog already asks for.

Region names come from the row: `Walk Front 1` to `Walk Front 4` under a sequence named `Walk Front`. The frames
export as those names through the existing `{region}` pattern, and the sequence is what the importing app turns into
one animated picture.

## Sequences made with the canvas

The Character preset is the first thing to make sequences without anyone pressing a button. `newSequenceFromRegions`
already builds one from a list of regions, at the usual 12 fps, looping, so the preset calls it once per row. The
canvas arrives with eight sequences named for the view and the state, which is exactly what the other side files by.

Nothing else makes sequences. A sheet of portraits or props is still regions alone.

## What this does not do

- **It does not make the group.** A character is two canvases, portraits and sprites, which belong in one group named
  for them. New Canvas makes one canvas. A New Character that makes both, in a group, is worth having and is a step of
  its own, after the presets are proved.
- **It does not set an export profile.** The kinds the presets set already steer the export, and a profile is a
  separate choice about files rather than about drawing.
- **It does not drop Tile and Icon.** They stop being top-level choices and become sizes to type, under Something
  else. Neither reaches the importing app as a kind of its own today.

## Checking it

1. **Tests for the row layout**: a sheet of uneven rows, a row of one, and a count that would make a canvas larger
   than 16384 pixels being refused with the size named.
2. **Tests for the Character preset**: eight sequences, each over its own row, named for its view and state, and six
   with one side only.
3. **Tests for region names**: a preset's names surviving `safeName` and `uniqueNames` unchanged, so an export writes
   the files the other side expects.
4. **A sample** is not needed. The presets write ordinary canvases, and the package format does not change.

## Building it

1. The row layout function and its tests. Smallest piece, useful on its own.
2. The dialog: the five presets, their options, and what each says it will make.
3. The Character preset's sequences.
4. Help and screenshots.

The format does not change at any step, so none of this reaches a reader of a package.

## To settle

1. Four frames walking and two standing, or other counts.
2. Whether one side only is the default, given that the other side is mirrored anyway.
3. Whether the four starting emotions are the right four.
4. Whether Props asks for names as well as a count.
5. Whether New Character, making a group of two canvases, follows straight after.
