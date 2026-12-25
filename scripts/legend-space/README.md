# Where could a legend go?

A host that adds its own legend to a finished sheet needs blank paper of the right size. This
example proposes rectangles on a delivered sheet and then checks each one against everything
drawn on it. It runs locally from this checkout and sends nothing over the network.

It never draws and never moves anything. The answer is a list of rectangles. The sheet, the source,
`describe()` and `lint()` stay as they were, and no blank-paper ratio or quality score is produced.

## Try it

From the repository root, with the checkout's development dependencies installed:

```sh
node --import tsx scripts/legend-space/example.ts
```

That asks for three legend shapes (60 × 40, 40 × 60 and 120 × 20 mm) on a sparse sheet
([`turning-stair.arch`](../../examples/turning-stair.arch)) and a dense one
([`sheet-notes.arch`](../../examples/sheet-notes.arch)), each at 1 and at 2 grid cells per paper
millimetre, with 5 mm of trim and 2 mm kept clear. Both are A3 at 1:50. One JSON line per question.
To ask about a sheet that was handed over, name the SVG file:

```sh
node --import tsx scripts/legend-space/example.ts sheet.svg
```

| Verified places | 60 × 40 mm | 40 × 60 mm | 120 × 20 mm |
| --- | ---: | ---: | ---: |
| Sparse sheet, 1 or 2 cells per mm | 7 | 5 | 3 |
| Dense sheet, 1 or 2 cells per mm | 4 | 3 | 5 |

The counts depend on the order blank areas are met, top to bottom. They say how many separate
places were verified and nothing about which is better.

## Two steps

**The grid proposes.** The sheet is rendered small, one pixel per cell, and a cell counts as taken
when it is visibly not blank paper. Blank is the sheet's own ground colour, read from the file, so
a themed or dark sheet is searched like a white one. Blank rectangles at least as large as the legend, plus the
clear margin and one cell on every side, are collected in reading order. Each is widened and then
deepened as far as it stays blank. The trim and the host's keep-out areas are marked on the grid
first. The grid decides nothing: a hairline can cover two percent of a cell and leave it reading
as blank, and so can text printed nearly white.

**The shapes decide.** [`page.ts`](page.ts) reads the same file as shapes with their true extents.
A proposal is offered only when nothing reaches into it, in this order:

| Reason | What is checked |
| --- | --- |
| `trim` | The rectangle against the paper edge less the trim the host gives |
| `frame` | A stroked outline spanning most of the sheet: its line, and all paper outside it. With a double frame, inside every line |
| `keep-out` | Areas the host reserves, in paper millimetres |
| `title block` | The whole outline of the title block, blank rows included. It is known by its drawing: the sheet furniture that opens with an unfilled outline |
| `existing legend` | The whole outline around a heading that reads `LEGEND` |
| `text` | The inked box of each text after any rotation, measured in the bundled Roboto and widened to the core's width for the wider of Roboto and bold Helvetica |
| `pen` | Each stroked edge by its real line, widened by half its pen. Arcs are traced, and widened by the little they stray from their straight pieces. A mitred corner reaches further, by half the pen over the sine of half its angle, up to the miter limit |
| `fill` | The inside of every filled shape, however pale |

A rectangle beside a diagonal line is free even though it lies inside the line's bounding box.
A filled shape's holes are treated as filled, a dashed line as solid and a masked hatch as
unmasked, so each of those can only refuse more. The clear margin the host asks for is added to
every check.

A legend whose heading is not the English word `LEGEND` is not recognised as a legend. Its lines,
fills and texts still refuse a rectangle like any other ink, but blank paper inside its outline is
not reserved. The same holds for a title block drawn some other way. The answer cannot tell you
that a sheet has no legend, only that none was recognised. A double frame is known line by line,
also when one path draws both.

The sheet size gives one scale. When the title block prints a value of the shape `1:n` that
differs from it, the answer is `scale unconfirmed`, because a paper position worked out from
either could be off by that factor.

When a blank-looking area is refused, it is listed under `refused` with every reason and the
first line of the file that shows each. The shapes that were in the way are then marked on the
grid, cell by cell, and the paper left around them is proposed again. The search ends only when
the grid has no blank area of the legend's size left to propose.

## Reading the answer

```json
{ "result": "checked", "unit": "mm", "paper": { "width": 420, "height": 297 }, "cells": [420, 297],
  "candidates": [{ "x": 8, "y": 8, "width": 404, "height": 70 }], "refused": [] }
```

Coordinates are paper millimetres from the sheet's top-left corner. A candidate's `width` and
`height` are the verified free size at that place, never less than the legend. An empty
`candidates` list means no place was found: keep the sheet as it is.

`not verified` means no rectangle was checked at all, and gives the reason.

- **No paper** or **scale unconfirmed**: the file has no size in millimetres, or its two axes
  give different scales, so paper positions do not exist.
- **A referenced file is missing**: an `<image>` or `<use>` points outside the file. What it
  would draw, and where, is unknown.
- **A text has no measurable extent**: no bundled font has its glyphs.
- **Something on the sheet is not known to the reader**. Each element is read by a fixed list of
  attributes: `g`, `text`, `tspan`, `line`, `rect`, `polygon`, `path` and `circle`, with the
  attributes the compiler writes on them. Any other element, any other attribute (`style`,
  `class`, `stroke-linecap`, a stroke inherited from a group), a stroke with no width, a number
  written like `.99`, or a transform other than a list of `translate`, `rotate` and uniform
  `scale` is refused by name and line. Nothing unknown is skipped. The list will not grow in
  this example: a host with other input extends its own copy.
- **The file is damaged**: a tag is cut off, a group never closes, or the drawing ends early.
- **The question is not whole**: a keep-out area without a positive width and height, a legend
  size that is not positive, or a grid other than 1 or 2 cells per millimetre.
- **The ground colour is not a plain colour**, so blank paper cannot be told from ink.
- **Budget exhausted**: the work is counted, never timed. The defaults allow 1,000,000 grid
  cells, 50,000 shapes, 2,000 texts, 32 blank areas and 4,000,000 steps. A step is one shape
  tried against one rectangle or one cell; a filled outline costs a step per point, a keep-out
  area a step per check and a grid row to mark. Each text is measured by a small render of its
  own, which is why texts have their own count. An A3 sheet at 2 cells per millimetre is 498,960
  cells. An A0 sheet at that grid is refused on its paper size alone, before the rest of the file
  is read. Reading stops at the shape or text limit. When the search would need more blank areas
  or steps than the budget, nothing is offered, because the sheet was not searched to its end.

`checked` therefore always means the search ran to its end. An empty `candidates` list under it
means no blank area of the legend's size survives anywhere on the sheet.

## Limits

- The reader accepts only the default plan view the compiler writes. It is not a general SVG
  reader.
- Text extents come from the bundled Roboto and CJK files, widened as the table says. A viewer
  that substitutes a face wider than bold Helvetica inks a larger box. The clear margin is the
  host's allowance for that, and its default is zero.
- A verified rectangle is clear of what is drawn. Whether a legend there reads well is for a
  person to judge.
- This is an example for a host to copy and change. It adds no placement API, no language form
  and nothing to the drawing.
