# HUNT-52: the same plan moved, turned, mirrored or written another way

Read-only hunt on `e65a1e448` (`integration/batch-0101e`). Nothing under `src/` was changed. Nine confirmed differences and two unconfirmed ones. Every confirmed case was run again through the built CLI from a new empty directory (`sh report/replay.sh`).

## Result

| # | Severity | What changes the conclusion | Conclusion that changes |
|---|---|---|---|
| F1 | P2 | A room written as a polygon (an L-shaped room too) | `W_PATH_TOO_NARROW` is lost: a 291 mm gap is reported as a 700 mm walk |
| F2 | P2 | A half turn, where the plan is not a whole number of 100 mm cells | `W_PATH_TOO_NARROW` appears or disappears; 500 mm becomes 700 mm |
| F3 | P2 | One straight wall given an in-line vertex, or written as two statements | False `W_POCKET_RUN`; score 0.9167 becomes 0.5 |
| F4 | P2 | Moving the plan by tenths of a millimetre | Five rules flip exactly at their limit ("200 mm … measures 200 mm (0 mm short)") |
| F5 | P3 | The same room as rectangle or polygon | `W_ROOM_NO_CLEAR_PATH` is silent on the rectangle |
| F6 | P3 | Order of the `room` statements | Number of `W_PATH_TOO_NARROW` findings |
| F7 | P3 | Order of the `dim` statements | Number of `W_DIM_OVERLAP` findings |
| F8 | P3 | Moving the plan by tenths of a millimetre | Long float tails in a message and in `describe()` |
| F9 | P3 | Two overlapping rooms as rectangles or polygons | `rooms[].adjacent` |

No severity is P1: none of these crashes, and the plan drawn is the same.

Severity: P2 is a wrong verdict an author would act on. P3 is a wrong count, number or listing beside a correct verdict.

## What was run

| Set | Plans | Pairs compared | Plans with an undocumented change of finding |
|---|---:|---:|---:|
| Corpus: every tracked `.arch` and every literal plan in `test/*.ts` that can be rewritten | 1,495 | 21,585 | 23 |
| Threshold plans: one dimension swept in 10 mm steps, both sides of every change kept (`gaps.ts`) | 375 | 5,791 | 9 |
| The same threshold plans, each moved 40 times by tenths of a mm | 375 | 15,000 | 31 |
| Hand-written plans for rarely fired rules: roofs, sheets, voids, lifts (`rare.ts`) | 109 | 1,523 | 0 |
| Random furnished two-room plans, 800 on a 100 mm step and 800 on a 10 mm step (`fuzz.ts`) | 1,600 | 19,200 | 198 |
| Wall with and without a joint (`joints.ts`) | 702 | 1,404 | 54 |
| Empty two-room plans on a 10 mm step, half turn (`offgrid.ts`) | 1,500 | 1,500 | not a finding: walks compared |

In all 5,781 different plans and 66,003 pairs; 306 plans changed a finding without a documented reason (23 + 31 + 198 + 54; the 9 threshold plans are among the 31 or are the same rule). The corpus pairs: 19,295 of 21,585 are equal in every fact compared, wording included.

Each plan is resolved, then written out again in absolute coordinates, so a turned plan is a separate file and no `place` is involved. For the corpus and threshold sets the frames are a turn by 90/180/270, three mirrors, shifts by whole and fractional mm, statements shuffled, walls written from the other end, a wall with an in-line vertex, a wall as two statements, rectangles as polygons, metres, and feet and inches. Feet and inches compare a plan rounded to 5 in (127 mm exactly) with the same plan in mm. All 1,475 feet-and-inch pairs agree. The 1,484 metre pairs agree except one that quotes the authored spelling in its message.

Compared: lint codes and levels, messages and hints (with positions, side words and name order removed), `describe()` without positions, and for the corpus `score --taste generic`.

Left out as known or documented: whole-mm rounding, the paper direction (`W_ANNOTATION_OVERLAP`), RM9.839, grid-bound numbers that move by one cell, which room owns an opening exactly on a party line, which entrance a walk starts from, and the order names are listed in.

Coverage limits. 771 corpus sources did not compile on their own, 31 were empty, and about 100 could not be rewritten (mostly roofs, also arc-edged rooms, corner windows, landing doors, rails on voids). Roofs are covered only by `rare.ts`. Sites are not mirrored. Lint ran under the default ruleset, except `W_ROOM_TOO_NARROW` under `uk-residential-advisory`. Other profiles, the other taste presets, drawings, 3D and exports were not compared. 150 of 1,526 rewritten corpus plans do not give exactly the original's findings before any transform, mostly because the sheet statements are not rewritten. Pairs compare two rewritten plans, so this does not affect them. `check:quick` and the test suite were not run, since no source changed.

## F1. A polygon room's walk steps over the furniture at its door (P2)

`report/cases/01-rect.arch` and `01-poly.arch` differ only in how the bedroom is written:

```arch
plan "P" {
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall id=mid partition thickness 100 { (3000,0) (3000,4000) }
  room id=a at (0,0) size 3000x4000 label "Living" uses living
  room id=b at (3000,0) size 3000x4000 label "Bedroom" uses bedroom
  # 01-poly: room id=b polygon (3000,0) (6000,0) (6000,4000) (3000,4000) label "Bedroom" uses bedroom
  furniture bed at (3300,300) size 1500x2000
  door id=front at (1500,4000) width 900 wall shell
  door id=inner at (3000,2000) width 900 wall mid hinge left swing in
  window at (1500,0) width 1600 wall shell
  window at (4500,0) width 1200 wall shell
}
```

**Run.** `archlang lint 01-rect.arch --json`, `archlang describe 01-rect.arch --json`, then the same for the other two files.

**Actual.**

| File | `W_PATH_TOO_NARROW` | `circulation` for the bedroom |
|---|---|---|
| `01-rect` | "squeezes to 300 mm and stops there — … no route reaches the room" | `blocked`, `widestWayInMm: 300` |
| `01-poly` | none | reached, 4100 mm, `bottleneckClearWidthMm: 700` |
| `01-L` (an L that cannot be a rectangle) | none | reached, 4300 mm, 700 |

**Expected.** The same answer, and the rectangle's is right. The door's jamb meets the bedroom face at (3050, 2450). The nearest corner of the bed is (3300, 2300). The gap is √(250² + 150²) = 291.5 mm, so a 700 mm walk does not exist. Card RM9.755 states the rule: from the inside of the door walk inwards, stop at an obstacle, never step over it.

**How often.** On the 100 mm step, where the grid has no rounding of its own, 94 of 800 random furnished plans lose `W_PATH_TOO_NARROW` when rectangles are written as polygons. None gains it. In the corpus 9 plans change, including `test/defect-corpus/clearances/bed-before-door-face.arch`. A stair beside the door does the same.

**Where.** `src/analyze/nav-grid.ts`, `seedCells`. The rectangle goes through `walkInward`, which breaks at the first eroded cell. The polygon branch takes the nearest free cell in growing rings. Its check for eroded cells only works where `g.floorEroded` is set, and the code comment says only an entrance reads that grid. The threshold calls pass `floorEroded` as an argument that the polygon branch never reads.

**Duplication.** RM9.755 (hunt-25) is the same defect for rectangles and for entrances, closed by #2722. The interior door of a polygon room is what it left. `docs/analysis.md` line 176 describes the nearest-cell seed for a polygon, but not that it may cross furniture. Nothing in hunts 34 to 48.

## F2. A half turn changes whether a room can be reached (P2)

`report/cases/06-plan.arch`:

```arch
plan "P" {
  wall id=s exterior thickness 200 { (0,0) (5850,0) (5850,3400) (0,3400) close }
  wall id=m partition thickness 100 { (2500,0) (2500,3400) }
  room id=a at (0,0) size 2500x3400 label "Living" uses living
  room id=b at (2500,0) size 3350x3400 label "Store" uses storage
  door id=front at (0,1000) width 900 wall s hinge left swing out
  door id=inner at (2500,1750) width 900 wall m hinge left swing in
  furniture cabinet at (2950,1100) size 1500x2000
}
```

`06-turned.arch` is the same plan turned 180° by hand. `06-place.arch` puts it in a component and writes `place home() as h at (5850,3400) rotate 180`.

**Run.** `archlang lint <file> --json` and `archlang describe <file> --json`.

**Actual.**

| File | `W_PATH_TOO_NARROW` for the store | `circulation` |
|---|---|---|
| `06-plan` | "squeezes to 500 mm and stops there" | `blocked`, 500 |
| `06-turned` | none | reached, 6600 mm, 700 |
| `06-place` | none | reached, 6600 mm, 700 |

**Expected.** One verdict, and it is the warning. The door spans y 1300 to 2200 and the cabinet stands in front of all of it (y 1100 to 3100). Between the partition's face (x 2550) and the cabinet (x 2950) are 400 mm, so the way in is 400 mm wide at best. `docs/analysis.md` lines 497 to 502 say that off the grid "a number can still move by a cell". Here the number moves by two cells (500 to 700 mm) and crosses the 700 mm limit, so the finding goes.

**How often.** `fuzz.ts` on a 10 mm step: under a half turn 28 findings of `W_PATH_TOO_NARROW` change over 800 plans, in both directions, and 4 of `W_CIRCUITOUS_PATH`. On a 100 mm step: none in 800. `offgrid.ts`: with no furniture at all, 312 of 3,000 room walks move by more than one cell, and the largest move is three (5900 to 6200 mm). The shipped `examples/transit-hall.arch` moves by two (19800 to 20040 mm on a 120 mm cell).

**Where.** `src/analyze/nav-grid.ts`, where `buildNav` and `navCellSizeMm` lay whole cells from the minimum corner; `src/analyze/circulation.ts` and `src/lint/rules/circulation-facts.ts` read the result against the limit.

**Duplication.** New as a changed verdict. Backlog M.4 notes that walls are never eroded, so a 400 mm passage can read 700. That explains why 700 is possible, not why it depends on the frame. Its "up to 6 cells" note is about storeys reached by a stair.

## F3. A joint in a straight wall is read as the wall's end by `W_POCKET_RUN` (P2)

Three files with the same walls. Only the partition's spelling differs:

```arch
# 03-one
wall id=m partition thickness 100 { (4000,5000) (4000,0) }
# 03-vertex
wall id=m partition thickness 100 { (4000,5000) (4000,2600) (4000,0) }
# 03-two
wall id=m partition thickness 100 { (4000,2600) (4000,0) }
wall id=m2 partition thickness 100 { (4000,5000) (4000,2600) }
# in all three
door id=p pocket at (4000,2000) width 800 wall m slide left
```

**Run.** `archlang lint <file> --json`, `archlang score <file> --taste generic --json`.

**Actual.** `03-one`: no finding, score 0.9167. `03-vertex` and `03-two`: "Pocket door has nowhere to slide — it needs 850 mm of clear wall past the left jamb but only 200 mm is available … (650 mm short)", score 0.5.

**Expected.** No finding. The jamb is at y 2400 and the straight wall runs to y 5000, which leaves 2600 mm. The entry's own reason is that "the wall must continue past the slide-side jamb by at least the door's own width plus end clearance", and it does.

**Basis.** The catalog text also says the run is measured "to the end of the host segment", which is what the code does. That sentence is at odds with the sibling rules: `W_OPENING_LONGER_THAN_WALL` says "the run carries on over the wall's in-line vertices and over another wall of the same thickness drawn on along the same line", and `W_DOOR_NEAR_CORNER` notes in `src/lint/rules/doors.ts` that "an in-line vertex is no corner".

**How often.** `joints.ts` slides nine kinds of opening past a joint in a partition and in an exterior wall: 1,404 pairs. 108 differ, all of them pocket doors, and every other rule agrees. In the corpus the same happens on `examples/showcase/city-apartment.arch`.

**Where.** `src/lint/rules/doors.ts`, `pocketRun` and `pocketRunMm`. They take `d.host`, one segment. `inLineRunOf` (`src/lint/in-line-run.ts`) is what the neighbouring rules use.

**Duplication.** None in the cards, the backlog or hunts 34 to 48.

## F4. Five rules flip at their exact limit when the plan moves (P2)

Each pair is one plan at the origin and the same plan moved. All written coordinates are decimals with at most one digit, so every distance is exactly the same.

| Case | Move | At the origin | Moved |
|---|---|---|---|
| `04-corner` | (7.7, 3.3) | silent | `W_DOOR_NEAR_CORNER`: "should be at least 200 mm, … but measures 200 mm (0 mm short)" |
| `04-float` | (3131.7, 327.6) | silent, score 1 | `W_FIXTURE_FLOATING`: "basin" is not against a wall; score 0.5 |
| `04-swing` | (3131.7, 327.6) | `W_SWING_OBSTRUCTED`: "needs 900 mm … is 900 mm from the hinge (0 mm short)" | silent |

The first one in full:

```arch
plan "P" {
  wall id=s exterior thickness 200 { (7.7,3.3) (1007.7,3.3) (1007.7,2503.3) (7.7,2503.3) close }
  room id=r at (7.7,3.3) size 1000x2500 label "Store" uses storage
  door id=d at (507.7,2503.3) width 600 wall s hinge left swing out
}
```

**Run.** `archlang lint 04-corner-origin.arch --json` and the same for `-moved`; likewise the other two.

**Expected.** By hand:

- Corner: 507.7 − 300 − 7.7 = 200, and 200 is at least 200, so no finding in either place.
- Basin: its back stands 300 mm from the wall's centreline, and `fixtureWallTolMm` is 300, so it is against the wall in both places.
- Swing: the hinge is at (2550, 4000) and the bed's edge at y 3100. That is 900 mm for a 900 mm leaf, so nothing is short. Here the plan at the origin is the wrong one.

The messages contradict themselves ("0 mm short").

**How often.** Over the 375 threshold plans, 31 flip for at least one of 40 moves. They involve `W_DOOR_NEAR_CORNER`, `W_SWING_OBSTRUCTED`, `W_FIXTURE_FLOATING`, `W_FURNITURE_WALL_COLLISION` and `W_POCKET_RUN`. In the corpus, moving `eval/goldens/compact-studio.arch` by (123456, 7.1) adds `W_FIXTURE_FLOATING` and `W_FIXTURE_BACK_TO_ROOM`.

**Where.** `src/lint/rules/doors.ts` (`tightestCorner` against `need` in the `W_DOOR_NEAR_CORNER` rule, and the swing test), `src/lint/rules/furniture.ts` (`W_FIXTURE_FLOATING`, `W_FIXTURE_BACK_TO_ROOM`). `src/lint/rules/openings.ts` compares the same kind of distance with `EPS = 1e-6` and does not flip.

**Duplication.** Partial. Backlog E.11 (`todo`) has this class but names only `W_POCKET_RUN`, and only for a computed position. The other rules, plain authored decimals and the "0 mm short" text are new. W1 of hunt-47 is a bedroom width in `score`.

## F5. A sealed doorway: the rectangle stays silent (P3)

`02-rect.arch` and `02-poly.arch`: a 600 × 2000 mm shelf stands flush behind the whole door of a 4 × 4 m store.

**Run.** `archlang lint <file> --json`.

**Actual.** Both give `W_DOORWAY_BLOCKED` and `W_PATH_TOO_NARROW`. Only the polygon also gives `W_ROOM_NO_CLEAR_PATH`: "can't be entered — furniture and door swings seal off the floor by its door (only 0 m² reachable)".

**Expected.** The finding on both. The shelf covers y 1000 to 3000 on the wall's face and the door spans 1550 to 2450, so nobody can step off the threshold. The catalog describes the finding as "a person stepping through a door/opening has no clear floor path into the usable space". The comment on the polygon branch states the same aim: "a doorway sealed by furniture still contributes no seed". The comment on the rectangle branch asks for the whole inward column to be blocked, which fits what that branch does but not the catalog.

**Where.** `src/analyze/occupancy.ts`, the rectangle branch of the seed loop. It keeps stepping through blocked cells and seeds the first free one behind the shelf. This is the reverse of F1: here the polygon branch stops and the rectangle branch steps over. `test/defect-corpus/clearances/bed-blocks-alcove.arch` shows it in the corpus.

**Duplication.** RM9.755 fixed the same step in `nav-grid.ts` only. RM9.541 concerns the cost of this loop.

## F6. The number of narrow-walk findings follows the order of the rooms (P3)

`09-order-a.arch` has three rooms in a row, front, middle and back, joined by two 700 mm doors. `09-order-b.arch` has the last two `room` lines swapped.

**Run.** `archlang lint <file> --json`.

**Actual.** a: two findings, for "Middle" and for "Back". b: one finding, for "Back". `test/fixtures/chain30.arch` goes from 29 findings to 4 when shuffled.

**Expected.** The same findings. `test/order-invariance.test.ts` states the law: a plan's rooms written in another order are the same plan. Its list of exceptions does not include this one. The catalog says "a room or route whose pinch is a door already named is not reported again", which explains the mechanism but not which room is named. Both doors are still named in both orders, so no door is missed.

**Where.** `src/lint/rules/circulation-facts.ts`, `already` and `reported` in the `W_PATH_TOO_NARROW` rule, walked in source order.

**Duplication.** None found. Backlog C.6 is about the re-measure budget.

## F7. The number of overlapping dimensions follows the order of the `dim` lines (P3)

`08-order-a.arch`: three dimensions on one line at `offset -800`, x 0–3000, 2000–6000 and 5000–8000. `08-order-b.arch` swaps the last two.

**Run.** `archlang lint <file> --json`.

**Actual.** a: two `W_DIM_OVERLAP`. b: one, and the collision of 5000–8000 with 2000–6000 is not mentioned.

**Expected.** The same two collisions. The catalog says the rule reports two `dim` statements whose drawn bands intersect, and both pairs do.

**Where.** `src/lint/rules/dims.ts`, the pair loop: `seen` holds the later statement, so a statement that hits two others is reported once.

**Duplication.** None found.

## F8. Float tails after a move (P3)

**Run.** `archlang lint 05-bed-moved.arch --json` and `archlang describe 05-clear-moved.arch --json`, both moved by (0.3, 0.7).

**Actual.** "The head of the bed in Bedroom overlaps 349.999999999999 mm of a 1800 mm window". `furniture[].clear.front` is `{"declared":700,"measured":599.9999999999998}`.

**Expected.** 350 and 600, as at the origin. The bed spans x 8150 to 9950 and the window 6700 to 8500, and 8500 − 8150 = 350. The cabinet ends at y 2000 and the wardrobe starts at y 2600. (`05-bed` also draws `W_FURNITURE_WALL_COLLISION` in both files; it has no part in this.)

**Where.** `src/lint/rules/bed-head-at-window.ts` (`fmtWritten(covered)`), `src/describe/furniture.ts` (`clear`).

**Duplication.** RM9.820 (`todo`) covers the plan's `bbox` and asks which other plan-level numbers skip the rounding. These two are per piece and not in it.

## F9. Overlapping rooms are neighbours only as polygons (P3)

`07-rect.arch` and `07-poly.arch`: rooms 0–7000 and 6000–12000 wide, both 5000 deep.

**Run.** `archlang describe <file> --json`.

**Actual.** Rectangles: `adjacent` is `[]` for both. Polygons: each lists the other.

**Expected.** One answer. `docs/analysis.md` (Adjacency) says two rooms are adjacent when an edge of each is parallel, within a partition's thickness, and overlaps, and that this "is the same question the rectangle rule asks". The top edges share x 6000 to 7000, so by that text they are adjacent.

**Where.** `src/analyze/room-kinds.ts`, `roomsAdjacent`: the rectangle branch compares only facing sides.

**Duplication.** None found. Only overlapping rooms are affected.

## Unconfirmed

- **U1.** `test/grid-index.test.ts#3` and `#4`, very large synthetic plans, change one `W_BOUNDARY_NO_WALL` when turned 90° or moved. This may be the rule's step allowance running out at a different place. Not reduced.
- **U2.** `test/plans/plan-soundness/repro/family-apartment.arch`: a WC 250 mm from both a basin and a wall names the basin in some frames and the wall in others. The finding and its figure stay the same.

Two differences looked like defects and were errors of the harness: walls derived from rooms were not written out, and some stairs were written from the wrong end. Both were fixed and the sweep was run again. The figures here are from that last run.

## By rule

Pairs in which the rule fires on at least one side, from the corpus, the threshold plans and the rare-rule plans. "Same" means the same number of findings on each storey. 81 of 95 rules agree in every pair. The 15,000 moves of F4, the fuzz of F1 and F2 and the joints of F3 are not in this table. Kinds: turn, mirror, shift, order, wall (joint, two statements, other end), poly, unit.

| Rule | Pairs | Same | Changed by (changed/pairs of that kind) | Reading |
|---|---:|---:|---|---|
| `W_ACCESSIBLE_WC_SIDE_WALL` | 320 | 320 |  |  |
| `W_ALIAS_MATCH` | 226 | 226 |  |  |
| `W_ANNOTATION_OVERLAP` | 595 | 498 | turn 68/143, mirror 29/98 | known: reads the sheet, whose shape follows the paper direction |
| `W_BALCONY_NO_DOOR` | 70 | 70 |  |  |
| `W_BATH_VIA_BEDROOM` | 192 | 192 |  |  |
| `W_BEDROOM_NO_WINDOW` | 2020 | 2020 |  |  |
| `W_BED_HEAD_AT_WINDOW` | 462 | 462 |  |  |
| `W_BED_UNDERSIZED` | 155 | 155 |  |  |
| `W_BOUNDARY_NO_WALL` | 1470 | 1467 | turn 2/322, shift 1/324 | unconfirmed U1 |
| `W_CIRCUITOUS_PATH` | 72 | 72 |  |  |
| `W_CONNECTOR_AMBIGUOUS` | 220 | 220 |  |  |
| `W_CORRIDOR_DRAWN_INSIDE` | 64 | 64 |  |  |
| `W_DIM_INSIDE` | 182 | 182 |  |  |
| `W_DIM_OVERLAP` | 57 | 55 | order 2/4 | F7 |
| `W_DIM_TEXT_MISMATCH` | 74 | 74 |  |  |
| `W_DIM_THICKNESS_UNPLACED` | 42 | 42 |  |  |
| `W_DOORWAY_BLOCKED` | 1560 | 1559 | poly 1/100 | documented: a reach-in closet is a rectangular room |
| `W_DOOR_CLEARANCE` | 695 | 695 |  |  |
| `W_DOOR_NEAR_CORNER` | 1714 | 1704 | shift 10/548 | F4 |
| `W_DOOR_ONTO_VOID` | 42 | 42 |  |  |
| `W_ENTRANCE_INTO_PRIVATE` | 192 | 192 |  |  |
| `W_EXIT_APPROACH_BLOCKED` | 1998 | 1998 |  |  |
| `W_EXPECT_UNFULFILLED` | 42 | 42 |  |  |
| `W_EXTERIOR_DOOR_ONTO_ROOF` | 56 | 56 |  |  |
| `W_EXTERIOR_RING_OPEN` | 293 | 293 |  |  |
| `W_FIXTURE_BACK_TO_ROOM` | 657 | 614 | shift 2/127, poly 41/41 | poly documented (`non-rectangular-room`); shift F4 |
| `W_FIXTURE_FLOATING` | 1800 | 1799 | shift 1/560 | F4 |
| `W_FIXTURE_WRONG_ROOM` | 104 | 104 |  |  |
| `W_FLOOR_UNASSIGNED` | 494 | 494 |  |  |
| `W_FOOTPRINT_TRANSPOSED` | 250 | 250 |  |  |
| `W_FURNITURE_ON_STAIR` | 133 | 133 |  |  |
| `W_FURNITURE_ON_VOID` | 80 | 80 |  |  |
| `W_FURNITURE_OVERLAP` | 431 | 431 |  |  |
| `W_FURNITURE_OVER_WINDOW` | 253 | 253 |  |  |
| `W_FURNITURE_WALL_COLLISION` | 737 | 737 |  |  |
| `W_FURN_CLEARANCE` | 481 | 481 |  |  |
| `W_FURN_CLEAR_FRONT` | 82 | 82 |  |  |
| `W_FURN_CLEAR_SIDES` | 80 | 80 |  |  |
| `W_GARAGE_OPENING_UNDERSIZED` | 57 | 53 | poly 4/4 | documented: polygon garages are not judged |
| `W_GARAGE_TOO_NARROW` | 185 | 173 | poly 12/12 | documented: polygon garages are not judged |
| `W_HABITABLE_NO_WINDOW` | 5597 | 5597 |  |  |
| `W_HOB_FRIDGE_GAP` | 269 | 269 |  |  |
| `W_HOB_NO_LANDING` | 1255 | 1255 |  |  |
| `W_HOB_UNDER_WINDOW` | 255 | 255 |  |  |
| `W_LABEL_PIECE_MISSING` | 59 | 58 | poly 1/5 | documented: left to the hint of `W_ROOM_NO_FIXTURE` when that hint places the piece |
| `W_LEAF_ACROSS_DOORWAY` | 158 | 158 |  |  |
| `W_LEAF_TOO_WIDE` | 275 | 275 |  |  |
| `W_NO_ENTRANCE` | 6681 | 6681 |  |  |
| `W_OPENING_ABOVE_LINING` | 70 | 70 |  |  |
| `W_OPENING_ABOVE_ROOF` | 168 | 168 |  |  |
| `W_OPENING_AT_JUNCTION` | 1068 | 1068 |  |  |
| `W_OPENING_LONGER_THAN_WALL` | 54 | 54 |  |  |
| `W_OPENING_NOT_DIMENSIONED` | 39 | 39 |  |  |
| `W_OPENING_OVERLAP` | 284 | 284 |  |  |
| `W_OPENING_PAST_WALL_END` | 55 | 55 |  |  |
| `W_OUTDOOR_OVERLAPS_ROOM` | 84 | 84 |  |  |
| `W_PATH_TOO_NARROW` | 3131 | 3119 | order 3/202, poly 9/205 | F1, F6 (and F2 off the grid) |
| `W_POCKET_RUN` | 84 | 82 | wall 2/17 | F3 |
| `W_ROOF_CONFLICT` | 70 | 70 |  |  |
| `W_ROOM_DISCONNECTED` | 7137 | 7137 |  |  |
| `W_ROOM_MISSING_DEFINING` | 3562 | 3562 |  |  |
| `W_ROOM_NOT_ENCLOSED` | 262 | 262 |  |  |
| `W_ROOM_NOT_EQUATOR_FACING` | 72 | 72 |  |  |
| `W_ROOM_NO_CLEAR_PATH` | 50 | 45 | poly 5/7 | F5 |
| `W_ROOM_NO_FIXTURE` | 2784 | 2784 |  |  |
| `W_ROOM_OUTSIDE_SHELL` | 117 | 117 |  |  |
| `W_ROOM_PAST_ROOF` | 98 | 98 |  |  |
| `W_ROOM_TOO_NARROW` | 42 | 39 | poly 3/3 | documented: rectangular rooms only |
| `W_ROOM_TOO_SMALL` | 979 | 979 |  |  |
| `W_ROOM_UNREACHABLE` | 174 | 174 |  |  |
| `W_ROOM_VIA_PRIVATE` | 256 | 256 |  |  |
| `W_SCALE_WITHOUT_PAPER` | 42 | 42 |  |  |
| `W_SEAT_DRAWN_TWICE` | 42 | 42 |  |  |
| `W_SEAT_FACING_AWAY` | 186 | 186 |  |  |
| `W_SEAT_FACING_WALL` | 143 | 143 |  |  |
| `W_SHAFT_FOOTPRINT_MISMATCH` | 94 | 94 |  |  |
| `W_STAIR_DIR_MISMATCH` | 42 | 42 |  |  |
| `W_STAIR_HEADROOM_LOW` | 56 | 56 |  |  |
| `W_STAIR_HEAD_VOID` | 30 | 30 |  |  |
| `W_STAIR_NO_LANDING` | 1065 | 1065 |  |  |
| `W_STAIR_NO_TRANSFER` | 30 | 30 |  |  |
| `W_STAIR_NO_VOID` | 716 | 716 |  |  |
| `W_STAIR_PAST_ROOF` | 84 | 84 |  |  |
| `W_STAIR_RISER_TOO_HIGH` | 242 | 242 |  |  |
| `W_STAIR_SIDE_ENTRY` | 159 | 159 |  |  |
| `W_STAIR_TOO_STEEP` | 184 | 184 |  |  |
| `W_STAIR_UNMATCHED` | 69 | 69 |  |  |
| `W_SWING_OBSTRUCTED` | 2613 | 2613 |  |  |
| `W_SWING_OVER_STAIR` | 138 | 138 |  |  |
| `W_TABLE_NO_SEAT` | 520 | 520 |  |  |
| `W_TITLE_OVERFLOW` | 42 | 42 |  |  |
| `W_WALL_END_SHORT` | 161 | 161 |  |  |
| `W_WALL_OUTSIDE_SHELL` | 104 | 104 |  |  |
| `W_WC_SIDE_CLEARANCE` | 570 | 570 |  |  |
| `W_WET_ROOM_DOOR` | 256 | 256 |  |  |

## Replay

```sh
bash scripts/cloud-setup.sh
sh report/replay.sh                                # the confirmed cases, from an empty directory
sh report/run.sh out/sweep                         # corpus, about 5 min on 4 cores
for i in 0 1 2; do node --import tsx report/gaps.ts $i 3 out/gaps/$i.jsonl & done; wait      # 1.5 min
for i in 0 1 2 3; do node --import tsx report/gaps.ts $i 4 out/moves/$i.jsonl 40 & done; wait  # 1.5 min
node --import tsx report/rare.ts 0 1 out/rare/0.jsonl
node --import tsx report/fuzz.ts 1 400 100         # also: 2 400 100, 3 400 10, 4 400 10
node --import tsx report/joints.ts
node --import tsx report/offgrid.ts
python3 report/table.py report/codes.txt out/sweep out/gaps out/rare
python3 report/totals.py out/sweep out/gaps out/moves out/rare
```

Create `out/gaps`, `out/moves` and `out/rare` first. All seeds are fixed.
