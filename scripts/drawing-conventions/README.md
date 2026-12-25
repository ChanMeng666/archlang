# Two office conventions, one sheet

Two offices can ask different things of the same drawing. This example measures one delivered
sheet once and lets two invented conventions read the same measurements. It runs locally from
this checkout and sends nothing over the network.

Both offices are fictional: **Alder & Finch drafting notes**, version 2026.2, and **Kestrel Yard
sheet habits**, version 4.1. Each is a short list of preferences. It is not a standard, not a
regulation and not a compliance test, and a `note` is never an error in the drawing.

## Try it

From the repository root, with the checkout's development dependencies installed:

```sh
node --import tsx scripts/drawing-conventions/example.ts > receipt.json
```

That compiles [`examples/sheet-notes.arch`](../../examples/sheet-notes.arch) and reads the SVG it
wrote. To read a file that was handed over instead, name it:

```sh
npm run cli -- compile examples/sheet-notes.arch -o sheet.svg --json
node --import tsx scripts/drawing-conventions/example.ts sheet.svg
```

The receiver hashes the text it was given before it reads it. The command decodes the file as
UTF-8 first, so the digest is of that text. Any other drawing, even a sound one, is answered with
`different drawing` and no office reads it. The command exits 1 for that and
for a damaged file. A digest identifies content. It cannot authenticate a sender.

## What is measured

[`sheet.ts`](sheet.ts) reads the file and knows no convention. Every row carries the line of the
delivered file it came from.

| Fact | Read from | On this sheet |
| --- | --- | --- |
| Paper size and scale | `width`, `height` and `viewBox` of the root element. The scale is used only when both axes give the same ratio and every title block value of the shape `1:n` gives it too | 420 × 297 mm, 1:50 |
| Layers | The `id` of each layer group, in file order | `A-FLOR`, `A-WALL`, `A-DOOR`, `A-GLAZ`, `A-ANNO-TEXT`, `A-ANNO-DIMS`, `A-ANNO` |
| Pens | Each distinct `stroke-width` per layer, with its count. A hatch line is listed once under the fill pattern that draws it | 4.5 to 25 model units, 0.09 to 0.5 mm on paper |
| Text heights | The `font-size` each run of characters inherits | 76 to 175 model units, 1.52 to 3.5 mm on paper |
| Title block | The caption and value of each row, beside each other or stacked | six rows, `PROJECT` to `SCALE` |

The text height is the `font-size` as written, divided by the scale. It is the size of the em
square. The height of a capital letter depends on the font the viewer substitutes and is not
measured here. Sheet furniture such as the title block sits outside every CAD layer, so its rows
have `layer: null`.

The title block is recognised by its drawing, as the sheet furniture that opens with an unfilled
outline. A caption is paired with the right-aligned text that follows it, which also holds when a
long value is stacked under its caption. Rows are keyed by the caption as printed. The compiler
prints English captions unless the plan renames them, so on a sheet with translated captions the
rows an office asks for by their English names read as absent. When no such outline is found the
answer is `not recognised`. That is not a statement that the sheet has no title block.

A pen inside a mask is not listed, because a mask cuts ink away. A swatch in a legend draws its
pattern at a smaller size than the pattern states. The pattern's stated pen is the one listed.

## What each office says

[`conventions.ts`](conventions.ts) holds the two conventions and one function, `interpret`. It
answers four fixed questions and returns the measurement, the clause it was read against and the
convention's name and version.

| Question | Alder & Finch 2026.2 | Kestrel Yard 4.1 |
| --- | --- | --- |
| Layers asked for | all four present: `pass` | all three present: `pass` |
| Thinnest pen | at least 0.09 mm, thinnest is 0.09 mm: `pass` | at least 0.13 mm, 0.09 and 0.126 mm are thinner: `note` |
| Smallest text | at least 1.5 mm, smallest is 1.52 mm: `pass` | at least 1.8 mm, fifteen runs at 1.52 mm: `note` |
| Title block rows | all five present: `pass` | no `CHECKED BY` row: `missing field` |

There are three kinds of result besides `pass`.

- **`file damaged`** comes from the reader, before any office is asked. A cut tag, a group that
  never closes, a pen or height that is not a number, or a file that is not a drawing at all.
  No convention is applied to a damaged file.
- **`note`** means the measurement differs from that office's preference. The other office may
  pass the same measurement.
- **`missing field`** means there was nothing to check. A stroke states no width (it is listed
  with `model: null`, apart from the pens that were measured). A layer the office asks for is absent, a
  text carries no height, the title block lacks a row or prints it empty (`absent` and `empty`
  are listed apart), or the paper scale could not be confirmed so no paper size exists. An absent layer is not proof of a lost object: a plan with no windows
  has no `A-GLAZ` layer.

A width labelled in inches on a millimetre sheet makes the two axes disagree. The sheet then
reports `scale unconfirmed`, both ratios are kept as evidence, and the pen and text questions
become `missing field`. When both sizes carry the same wrong unit the axes agree with each other,
so the ratio is also compared with the scale the title block prints. A sheet labelled 420 × 297 cm
gives 1:5 against a printed 1:50 and is `scale unconfirmed` too. The printed scale is found by
the shape of its value, `1:n`, so a row whose caption was renamed still counts. Each pen and text
finding says what its scale rests on: `the two axes and the printed scale`, or
`the two axes alone` when no value in the block has that shape. The layer and title block answers do not depend on the unit and stay as
they were. Limits are compared in whole micrometres, so a pen written exactly at a limit is at it.

## What stays separate

- The facts are measured once. Reading them for one office changes nothing for the next, in
  either order, and with no convention the same facts are still returned.
- The conventions are frozen data. Nothing is registered, loaded or remembered between calls.
- The source, the compiled drawing, `describe()` and `lint()` are never touched. No convention
  can add an architectural diagnostic.
- The reader accepts only the default plan view the compiler writes. It is not a general SVG
  reader, and it does not read DXF. For the objects a DXF keeps, see the
  [DXF receiver](../dxf-receiver/README.md).

This is an example for a host to copy and change. It adds no configuration format, no style
package and no claim that a drawing meets any office's or region's rules.
