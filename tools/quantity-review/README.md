# Why does this window move with the wall?

Two traced plans put the same window 10 ft along a 20 ft wall. One note centres it on the
wall. The other measures it from the west end. The drawings are identical until the room
grows. This offline example reads the reason from each record and leaves it pending when the
record gives none.

From the repository root with workspace dependencies installed, run

```sh
npm run build
node tools/quantity-review/basis.mjs tools/quantity-review/centred.json tools/quantity-review/from-west.json 25ft
```

The third argument is the next room width. It must be wider than both records. The command prints JSON and writes no files. It
exits 1 with a reason for a bad argument or a record it cannot read.

## Work it out by hand

The room is 20 × 15 ft (6096 × 4572 mm) on wall axes. Widen it to 25 ft (7620 mm) towards
the east. The entrance stays 5 ft from the north end of the west wall.

| Record | What it says about W1 | Editable plan | Centre at 20 ft | Centre at 25 ft |
| --- | --- | --- | --- | --- |
| [centred.json](centred.json) | Centred on the north wall | [centred.arch](centred.arch), `at center` | 3048 | 3810, moved 762 |
| [from-west.json](from-west.json) | 9 ft and twelve 1 in from the west end | [from-west.arch](from-west.arch), `at 120in from start` | 3048 | 3048 |
| [coordinates.json](coordinates.json) | Nothing | [coordinates.arch](coordinates.arch), `at (10ft,0)` | 3048 | Pending |

All three plans draw the same SVG at 20 ft. Edit `let width` in any of them to try the next
size. The third one will redraw with the window at 3048. That is where the coordinate is, not
an answer about what the designer meant. A `# PENDING` comment above a pending opening says so
in the plan itself.

## What a record carries

- The project, revision, storey, origin and axes. This example expects x east and y south from
  the northwest corner of the wall axes.
- Each view's page, scale and storey, with one length as written and as measured on paper.
  The plan is 1:48, the detail 1:24 and the legend 1:12. The written and measured lengths must
  give exactly that scale.
- The legend's symbols. `CL` means centred on the wall and `DIM` a distance from a wall end.
- Lengths as the host wrote them, in `ft`, `in` or `mm`.
- For each note, the opening and storey, the page view, the wall and the symbol. A distance
  also names its end, the point it starts from and every dimension in the chain. The free text
  in `note` is printed but never interpreted.

## When it stays pending

The traced centre must agree with the note, but agreement alone proves nothing. Each record
has a lookalike.

| Looks like | But | Result |
| --- | --- | --- |
| Centred | 10 ft is dimensioned from the west end and also from the east end | Pending, the two notes disagree at the next width |
| Measured from the west | The 10 ft starts on the wall's face, or at the other end | Pending |
| Centred by coordinate | 10 ft is half of 20 ft and no note says so | Pending |

It also stays pending if the legend and detail exchange scales or symbols, the detail is
mirrored, or a note or opening with the same number comes from another storey. A legend
from another storey explains nothing here either. If the plan
view itself fails its scale, axes or storey check, there is no draft at all.

`unresolved` lists what could not be recovered. For these records that is

| Object | Property | Reason |
| --- | --- | --- |
| W1 in `coordinates.json` | What the position follows | Coordinates only |
| W1 | Sill and head | Not in the record |
| D1 | Swing and slide | Not in the record, so the draft shows the compiler's default |
| Walls | Height | Not in the record |

## Feet and inches

ArchLang reads a length in feet or inches as whole millimetres. A length written in `mm` keeps
its decimals, so `304.8mm` stays 304.8. `conversions` keeps the written length beside
the exact value, the value used and the difference.

| Written | Exact mm | Used mm | Residual |
| --- | --- | --- | --- |
| 8in wall | 203.2 | 203 | −0.2 |
| 3ft door | 914.4 | 914 | −0.4 |
| 1ft overhang | 304.8 | 305 | +0.2 |
| 9ft and twelve 1in, added first as 120in | 3048 | 3048 | 0 |
| The same chain rounded one piece at a time | 3048 | 3043 | −5 |

A chain is added before it is rounded. A chain that mixes inches and millimetres is refused.

## What it reuses

`nativeCentre` works out the next centre from the record alone. The widened plan must agree
within 1 mm, which covers two rounded lengths. The entrance is compared with the
[host-side replay](../host-side/README.md) at zero tolerance.

`solverControl` replays the [solver example](../solver-host/README.md). Its door is centred in
the existing plan. The host file stores only a jamb offset. Both pass the native check at 4000
along an 8000 partition. At 10000 they part at 5000 and 4000. If you only need to check today's
positions, the native script is enough. If someone will change the plan next, ask for the note.

Each record is limited to 8192 characters, eight openings, sixteen notes and 64 dimensions in a
chain. It covers one rectangular room with four straight walls, windows and barn doors. It does
not read PDFs, guess a constraint or write back to the host. The [tests](../../test/tools-quantity-review.test.ts)
repeat the mapping on every side, with the wall drawn both ways, and inside turned and mirrored
components.
