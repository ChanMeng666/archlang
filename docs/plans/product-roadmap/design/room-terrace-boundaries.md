# A room beside a terrace (RM9.339)

**Keep the current warnings.** A bare shared edge finds the deliberately missing walls, but it
also flags plans that show only the arrangement of floors. Even on a plan with exterior walls,
closing just the edge can create two new shell warnings. [RM-D363](../rulings.md#rm-d363)
rules out inferring enclosure from the distance to the eaves.

## What was measured

The survey used ArchLang `641c3960f` and [the gallery at `91fafc720`](https://github.com/ChanMeng666/archlang-showcase/tree/91fafc7207fb398cc8c802596c351b56620ab1e8/plans).
Each file counts once, including theme variants and repeated plans in different test directories.
The last two columns count straight runs between a room and a terrace on the same storey.

| Source | Files | Resolved | With a terrace | Surfaces | Touching | Separated by up to 200 mm |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `examples/` outside showcase | 41 | 41 | 4 | 7 | 12 | 4 |
| `examples/showcase/` | 27 | 27 | 21 | 31 | 13 | 39 |
| Gallery `plans/` | 11 | 11 | 5 | 15 | 0 | 23 |
| `test/site-fixtures/` | 1 | 1 | 0 | 0 | 0 | 0 |
| Rest of `test/` | 457 | 449 | 20 | 22 | 10 | 14 |
| Package test fixtures | 57 | 56 | 5 | 5 | 2 | 1 |
| Total | 594 | 585 | 55 | 80 | 37 | 81 |

**All 118 runs had cover.** The nine inputs that failed resolution were four keep refusals,
four resolution-order fixtures and a refused roof window. None declares a terrace. The site
fixture draws parking spaces in paving. The `terrace-row` example draws a row of houses.

The file count can be reproduced in three steps.

1. Resolve imports relative to each file with `makeNodeWorld` and read every level of
   `resolvePlan` once, using its single `ir` only when `levels` is empty. Inspect all outdoor
   surfaces and rooms. The 80 candidates comprise 24 decks, 22 balconies, 22 patios, eight
   paved terraces or porches (including `terr` in `site-edges.arch`) and four open-air rooms
   named Terrace, Quay loggia, Viewing deck and Roof terrace. Use `isOpenAir` for rooms.
   Explicit indoor `uses` take precedence. A `floor deck` finish alone says nothing about use.
2. Use the room and outdoor rings (`roomBox` retains the polygon) in the storey's
   `roomRects` map for `sharedRuns` in `src/lint/rules/enclosure.ts`. Keep opposite floors
   and merge contiguous collinear pieces. Separate coincident edges from the sensitivity
   check at the default `tolMm` of 200. Count neither a point contact nor an overlap as a
   shared edge. A curved outline needs its own reading.
3. Inspect `openStretches` against `runCandidates` with the counter list empty. Check wall
   bodies, hosted openings including windows, `open between`, open runs and the facing
   edge's resolved rail, including derived rails. Retain gaps over the module's 0.000001 mm
   numerical tolerance **before** applying any doorway threshold. Compare the actual
   storey and endpoints against the diagnostics. Five endpoint residues on Monticello's
   walls were below 0.000000000003 mm.

## What the tests expose

The following counts are separate from the file census. The [edge list in PR #2217](https://github.com/ChanMeng666/archlang/pull/2217)
groups repeated uses of the same geometry. For inline plans, the unit is a room and a run
within a distinct fixture layout. A change in stair direction or declaration order repeats
the same layout. A different patio outline counts separately.

| Source under `test/` | Bare contacts | Reading |
| --- | ---: | --- |
| `tables/ring-by-roof-plans.ts`, missing side and unwalled cut-in | 4 | True gaps. The walled twins close all four. |
| `lint-ring-by-roof.test.ts`, two 300 mm deck strips | 6 | False positives for a terrace warning. The strips mark open ground in a cross-wall gap. The defect under test runs across them. |
| `rooms-tiling-probe.test.ts`, four courtyard layouts | 14 | False positives. Rooms and a patio are the input to wall derivation. No walls have been requested yet. |
| `outdoor-steps.test.ts`, two decks | 2 | False positives. A symmetry example changes the steps on one side of an unwalled room. |
| `polygon-overlap-flush.test.ts`, returning patio edge | 2 | False positives. The floor-only example tests a backtracking polygon. |
| `tables/edit.ts`, patio at the width parameter | 2 | False positives. The patio follows the room at both widths. |
| `label-fit.test.ts`, coincident floors | 1 | Duplicate. An indoor room occupies the deck footprint and its boundary with Bath already warns. |

This is a conservative judgement about what a warning can claim. A test that supplies only
floor polygons gives no evidence that its author forgot a wall. Of the 31 contacts, 27
would therefore be unwanted reports, including one duplicate. Four more near misses appear
if separated edges count. Two room labels in `tables/floor-materials-plans.ts` also mislead
a text search. Terrace has `uses living` and Deck has `uses dining`.

### Which existing warning names the gap?

- `W_BOUNDARY_NO_WALL` compares rooms. It names the 1,648 mm missing side at x = 3,500.
  For the three bare sides of the cut-in it selects the 3,000 mm run at y = 3,000.
  Pasting its partition moves the warning to the 1,448 mm side at x = 6,000. Closing
  all three sides clears it. The two 9,000 mm shell warnings clear too.
- `W_EXTERIOR_RING_OPEN` pairs exterior wall ends. On the narrow deck strips it reports
  x = 4,500 from y = 3,000 to 3,900, across the strip. That tells us nothing about the need
  for walls along the strip. The balcony variants carry rails on their unbacked sides.
- `W_FLOOR_UNASSIGNED` measures floor left over in a closed face. Both rooms and outdoor
  surfaces assign floor. It identified none of these bare edges.

The eight relevant terrace and balcony rows of the roof tables and four deck layouts gave
the same bare counts in all eight rotated and reflected placements. The two-room check
was quiet at exactly 900 mm and fired at 901 mm. A declared `open between`, a wall carrying
a door and a window, and a corner touch each gave zero bare runs.

### A missing side is easy to find in one layout

The terrace generator in `scripts/probe-ring-by-roof.ts` places a storage room between two
wings. For seed 40007, take 300 layouts in order, including the generator's random draws
for placement. Every missing side runs from `(u,a)` to `(u,m)` on level 2.

| Surface | Side present | Side missing | Exact boundary warning | Plans with a missing side and a shell warning |
| --- | ---: | ---: | ---: | ---: |
| Terrace written as a room | 70 | 73 | 73 | 73 |
| Outdoor deck | 81 | 76 | 0 | 76 |

Restoring a 200 mm exterior wall on the missing side cleared the boundary and shell
findings in all 149 cases without adding a diagnostic. None of the shell messages quoted
that side's two endpoints. The 81 extra placements reproduced the same classification.
Those 300 drawings vary the dimensions of a single layout. They give no independent
evidence for a rule that would distinguish an intentional opening on another layout.

## A repair that changes the answer

This additional control keeps the deck back from both eaves. The two storeys compile
without diagnostics. No warning from the three rules above names the 1,448 mm contact.

```arch static
plan "P" {
  units mm
  level 1 height 2570 slab 250 {
    wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room id=z at (0,0) size 9000x7000
    roof overhang 400 wall main ridge x pitch 37 eaves 1250
  }
  level 2 height 2100 {
    wall exterior thickness 400 { (0,1552) (0,5448) }
    wall exterior thickness 400 { (9000,1552) (9000,5448) }
    room id=a at (0,1552) size 4500x3896 label "A" uses storage
    outdoor deck at (4500,2500) size 2000x1448 label "Terrace"
  }
}
```

Insert `wall id=sep exterior thickness 200 { (4500,2500) (4500,3948) }` before the deck.
The shared edge is covered. The two new free ends trigger two `W_EXTERIOR_RING_OPEN`
warnings, even with `door on sep at 724 width 900`. A wall extending from y = 1,552 to
5,448 avoids them, as does calling the shorter wall a partition. The shared edge alone
cannot tell the author which extent or wall type to use. That is why the survey stops
short of recommending a default warning.
