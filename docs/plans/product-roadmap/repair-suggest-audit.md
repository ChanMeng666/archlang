# Random-plan audit of `repair` and `suggest`

Card RM9.807. Read only: nothing in the compiler changes here. Measured on `main` at `92e5dd90`.

- **Scripts and seeds:** branch `wip/claude/rm9.807`, folder `report/`.
- **Size caps** (`npm run size:embed`): embed page 304,806 of 318,000 bytes, compiler path 325,725 of 339,000, first use 398,316 of 423,000. Before and after are the same, as only this file is added.

## What was checked

Small single-storey plans, 1 to 6 rooms, straight walls, up to 5 pieces, half of them on a grid. The generator writes
each plan from its seed number, and the same plan turned by a random quarter turn and mirrored.

| Question | `repair` | `suggest` |
| --- | --- | --- |
| Plans that compile | 10,469 | 11,480 (16,309 suggestions, 42,289 choices) |
| Output or pasted plan fails to compile | 0 | 0 |
| Second run still changes the plan | 0 | n/a |
| Hard `keep` broken | 0 of 1,711 plans with a `keep` | n/a |
| Statement changed that the log does not name | 2 plans: 15 | n/a |
| Warning still there after pasting the choice | n/a | 0 |
| Accusation left in the plan with nothing in `unresolved` | 0 | n/a |
| New warnings of another code | yes: 1, 2, 5, 6 | yes: 7, 8, 9, 13, 14 |
| Another answer when turned or mirrored | yes: 4, 10, 11 | only equal-length ties and half a grid step (14) |

A plan placed as a component, and as one of two storeys, was compared with the same plan written flat (107 and 95
plans): no difference in positions, and the second run changes nothing.

## Findings

Fifteen classes, by impact. "Plans" counts come from the full run unless they say otherwise. Line numbers are those of `92e5dd90`.
`node report/repro.mjs <number>` replays each one, with the hand edit where one exists.

### 1 · P2 · A cycle is parked on its lowest `(x, y)`, even in the next room

```arch
plan "P" {
  room id=a at (0,0) size 2000x3800 uses bedroom
  room id=b at (0,3800) size 2000x3900 uses bedroom
  furniture bed_double id=big at (300,5150) size 1500x2000
  furniture bed_single id=f at (500,3800) size 1000x2000 in b
}
```

- **Actual:** `f`, declared `in b`, moves to (500,3150) in room `a`. `W_FURNITURE_OVERLAP` becomes
  `W_FIXTURE_WRONG_ROOM`. The note says "These moves do not resolve the conflict", yet the move is written.
- **Through a wall too:** a rug at (5100,1000) in a 2400 mm wide living room ends at (2500,1000), in the corridor
  behind the partition (`1b`).
- **Expected:** room `b` has no free place for it, so `f` stays at (500,3800) with the note.
- **Where:** `src/repair.ts:3471` picks the lowest member. `settleOrbit` (`src/repair.ts:2425`) picks the
  smallest source text. `hardConflictsOf` (`src/repair.ts:1551`) has no "left its declared room" conflict, and
  `leftHomeOf` (`src/repair.ts:1997`) lets a piece into the next room on purpose where no wall is between, also when
  the piece declares its room.
- **Rate:** `W_FIXTURE_WRONG_ROOM` is new in 12 plans. Of 68 notes about a cycle on a moved piece (seeds 0 to 519), 5 had a
  member with fewer warnings than the parked one.
- **Fix:** choose the member with the fewest hard conflicts, the author's own position counting as a member, and use
  the lowest `(x, y)` only between equals. Add "leaves its declared room" to the conflicts `checkedRun` pins on.
  Tests pin the lowest member as the canonical one (`test/repair.test.ts:408`).

### 2 · P2 · A piece at the front door is moved 300 mm away, where 914 mm are needed

```arch
plan "P" {
  wall id=shell exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }
  room id=a at (0,0) size 4000x4000 uses living
  door on shell at 2000 width 900 swing out
  furniture sofa id=f at (1000,300) size 2000x900
}
```

- **Actual:** the sofa moves to (1000,400), "cleared the doorway approach", and `unresolved` is empty. Lint then
  reports `W_EXIT_APPROACH_BLOCKED` and `W_PATH_TOO_NARROW`: no route reaches the room.
- **Expected:** (1000,1100), which leaves no warning.
- **Where:** `computeDoorwayPush` (`src/repair.ts:328`) gets its strips from `doorwayLandingMm`
  (`src/repair.ts:2983`). The rule's depth is `exitApproachMm` (`src/lint/rules/doorway.ts:213`).
- **Rate:** the most frequent class. `W_EXIT_APPROACH_BLOCKED` is new in 842 of 10,469 plans.
- **Fix:** for a door from outside, try the strip of `exitApproachMm` first, then the 300 mm strip if the room is too
  small. If the warning is there after the run, say so in `unresolved`.

### 3 · P2 · Two pieces refuse each other, so neither is repaired

```arch
plan "P" {
  wall id=shell exterior thickness 100 { (0,0) (3850,0) (3850,3750) (0,3750) close }
  room id=a at (0,0) size 3850x3750 uses bedroom
  furniture wardrobe id=w at (3200,450) size 600x1200 rotate 90
  furniture bed_single id=f2 at (0,1400) size 2000x1000
  furniture bed_double id=f3 at (2350,1050) size 1500x2000
}
```

- **Actual:** nothing changes. `f2` is refused because (50,1400) "would overlap f3", and `f3` because its move
  "would overlap f2".
- **Expected:** `f2` moves to (50,1400). With `f3` left where it is, they are 300 mm apart and one warning goes.
- **Where:** `checkedRun` (`src/repair.ts:2354`). `culpritsOf` (`src/repair.ts:1808`) pins both pieces of a new conflict
  in one round, and a pin is never taken back.
- **Rate:** 6 of 87 refused moves in seeds 0 to 519 were clean in the finished plan and cleared a warning.
- **Fix:** when a round ends, try each pinned piece's refused move once against the finished arrangement and accept
  it if it adds no conflict.

### 4 · P2 · Separating two pieces measures the overlap, not the way out, and tries one way

```arch
plan "P" {
  room id=a at (0,0) size 2500x3100 uses bedroom
  furniture bed_single id=bed at (100,1400) size 2000x1000
  furniture chair id=f at (650,1500) size 450x450
}
```

- **Actual:** nothing changes: "moving it to (-350,1500) would put it on floor no room covers".
- **Expected:** (650,950), 550 mm up, which leaves no warning. The same plan turned by 90 degrees is repaired.
- **Where:** `computeOverlapPush` (`src/repair.ts:806`, axis chosen at `src/repair.ts:833`). For a piece inside
  another, both overlaps equal the piece's own size, so they say nothing about the distance to an edge. In seed 5 a
  piece went 350 mm where 150 mm was clean.
- **Rate:** in seeds 0 to 519, 29 of the 96 overlaps left behind go away with one straight move that adds no warning.
- **Fix:** list the four exits by distance, as `computeDoorwayPush` does. Skip one that ends in a wall or off the
  floor, and take the next.

### 5 · P2 · A piece separated from a fixture stops in the space for using it

```arch
plan "P" {
  wall id=shell exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }
  room id=a at (0,0) size 4000x4000 uses kitchen
  door on shell at 3300 width 900 swing out
  furniture sink id=s at (1000,100) size 800x600
  furniture island id=f at (1000,600) size 1600x800
}
```

- **Actual:** the island moves to (1000,700), against the front of the sink. `W_FURN_CLEARANCE` is new: 0 of 550 mm.
  `unresolved` is empty.
- **Expected:** (1000,1250), which leaves no warning.
- **Where:** `computeOverlapPush` (`src/repair.ts:806`). `PLACEMENT_WARNINGS` (`src/repair.ts:2166`) does not hold
  the clearance codes, so no note is written either.
- **Rate:** new `W_FURN_CLEARANCE` in 202 plans, `W_HOB_NO_LANDING` in 245, `W_WC_SIDE_CLEARANCE` in 114,
  `W_FURNITURE_OVER_WINDOW` in 45, `W_HOB_UNDER_WINDOW` in 30.
- **Fix:** add the use space of a fixture to what a separation clears, when that place is free. At least write a
  note for a warning the run added.

### 6 · P2 · The circulation guard lets a narrow walk get narrower

```arch
plan "P" {
  wall id=shell exterior thickness 200 { (0,0) (4900,0) (4900,6900) (0,6900) close }
  wall id=h1 partition thickness 100 { (0,3850) (4900,3850) }
  room id=a at (0,0) size 4900x3850 uses office
  room id=b at (0,3850) size 4900x3050 uses bedroom
  door at (2400,6900) width 900 wall exterior sliding
  door at (2700,3850) width 900 wall partition hinge right swing in
  furniture bed_double id=f at (1450,4400) size 1500x2000
}
```

- **Actual:** the bed moves to (1450,4500). The walk in goes from 400 mm to 300 mm, where no route reaches either
  room, and a second `W_PATH_TOO_NARROW` appears. The door swing it moved for is still obstructed.
- **Expected:** the bed stays. The comment on the guard promises that a tight path is left "no worse".
- **Where:** `firstNewPinch` (`src/repair.ts:1487`) only asks whether a walk crosses 700 mm.
- **Rate:** `W_PATH_TOO_NARROW` is new in 22 plans, `W_ROOM_NO_CLEAR_PATH` in 7.
- **Fix:** also refuse a move that makes a walk already below the minimum narrower.

### 7 · P2 · `suggest` does not see furniture on the other side of the wall

```arch
plan "P" {
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=v1 partition thickness 100 { (4000,0) (4000,4000) }
  room id=a at (0,0) size 4000x4000 uses circulation
  room id=b at (4000,0) size 4000x4000 uses bedroom
  window on shell at 7000 width 1200
  door on shell at 2000 width 900
  furniture table_round id=t at (2900,1500) size 1000x1000
}
```

- **Actual:** the first choice is `door on v1 at 50% width 900`. Pasted, it adds `W_SWING_OBSTRUCTED`,
  `W_DOORWAY_BLOCKED` and `W_PATH_TOO_NARROW` (0 mm).
- **Expected:** a place beside the table, such as `door on v1 at 700 width 900`, which adds nothing. With the table
  on the bedroom side, `suggest` already finds such a place.
- **Where:** `src/suggest.ts:1134` reads `rectOf(room)` only. `furnitureBlockedRuns` is at `src/suggest.ts:358`.
- **Rate:** a first choice adds `W_DOORWAY_BLOCKED` in 99 cases and `W_SWING_OBSTRUCTED` in 204 (classes 7 and 8 together).
- **Fix:** when `to` is a room, add its furniture runs from its own side of the edge.

### 8 · P2 · `suggest` does not see the leaves of other doors

```arch
plan "P" {
  wall id=shell exterior thickness 200 { (0,0) (5400,0) (5400,4000) (0,4000) close }
  wall id=v1 partition thickness 100 { (1400,0) (1400,4000) }
  room id=a at (0,0) size 1400x4000 uses circulation
  room id=b at (1400,0) size 4000x4000 uses bedroom
  window on shell at 3400 width 1200
  door on shell at 16800 width 900 hinge left swing in
}
```

- **Actual:** the first choice `door on v1 at 50% width 900` adds `W_SWING_OBSTRUCTED`: two leaves meet.
- **Expected:** the same door with `swing out`, or the door at 800 mm. Neither adds a warning.
- **Where:** `blockedRuns` (`src/suggest.ts:342`) reads openings in the same edge only, and `composeOpening`
  (`src/suggest.ts:404`) never writes a `swing` or `hinge`.
- **Rate:** see class 7. `W_LEAF_ACROSS_DOORWAY` comes from the same gap in 13 first choices.
- **Fix:** block the runs the other leaves reach, or try the door's four hands and print the first clean one.

### 9 · P2 · `suggest` puts a jamb at the corner of two walls

```arch
plan "P" {
  wall id=shell exterior thickness 300 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=v1 partition thickness 100 { (4000,0) (4000,4000) }
  room id=a at (0,0) size 4000x4000 uses circulation
  room id=b at (4000,0) size 4000x4000 uses bedroom
  window on shell at 7000 width 1200
  door on shell at 2000 width 900
  furniture wardrobe id=w at (4050,1300) size 600x1200 rotate 270
  furniture wardrobe id=x at (4050,2500) size 600x1200 rotate 270
}
```

- **Actual:** the first choice `door on v1 at 16.25% width 900` adds `W_OPENING_AT_JUNCTION`: the jamb is 50 mm
  from the outside wall, where 100 mm are needed.
- **Expected:** `door on v1 at 700 width 900`, 50 mm further along, which adds nothing.
- **Where:** `src/suggest.ts:1063` takes the free run from the room edge, which is the wall's centre line, and
  centres the door in it. The bodies of meeting walls are not blocked.
- **Rate:** 152 first choices and 658 later ones. The same gap at the end of an outside wall gives
  `W_DOOR_NEAR_CORNER` in 21 first choices and 572 later ones.
- **Fix:** block the half thickness of each meeting wall plus the jamb the rules ask for.

### 10 · P3 · Equally short ways apart are settled by the page, and nothing says so

```arch
plan "P" {
  furniture desk id=a at (1000,1000) size 1000x1000
  furniture desk id=f at (1600,1600) size 1000x1000
}
```

- **Actual:** `f` moves to (2000,1600). Turned by 90 degrees, the plan still moves it along x, so the two answers are
  different arrangements. The change log does not mention a tie.
- **Expected:** a stated order, as ADR 0006 (addendum of 2026-11-20) has for wall ties, and a note in the log.
- **Where:** `src/repair.ts:833`.
- **Rate:** 109 turned and 71 mirrored answers of 20,022 pairs differ with no stated tie. This class, 3, 4 and 11
  are the causes found in the samples.
- **Fix:** prefer the way that leaves the piece on a wall or inside its room, then the first edge of the piece
  itself, and log it.

### 11 · P3 · "The fixpoint ended" hides the real reason

```arch
plan "P" {
  wall id=shell exterior thickness 300 { (0,0) (3950,0) (3950,7600) (0,7600) close }
  wall id=h1 partition thickness 100 { (0,4400) (3950,4400) }
  room id=a at (0,0) size 3950x4400 uses bath
  room id=b at (0,4400) size 3950x3200 uses bedroom
  door at (1050,0) width 900 wall exterior hinge left swing out
  door at (2500,4400) width 900 wall partition hinge right swing in
  furniture shower id=f at (100,40) size 900x900
}
```

- **Actual:** the shower moves once, to (100,150), and stays 50 mm in the wall. The note says "repair's fixpoint ended before it
  could be placed". A second run on that output gives the reason: the guard refused the next step because of the
  walk from `b` to `a`.
- **Expected:** the first run names the guard. In the mirrored plan the shower is placed, at (2900,450).
- **Why mirrored plans differ:** the walk is read on 100 mm cells, and 3950 mm is not a whole number of them. ADR 0008 calls
  these numbers coarse. At 4000 mm both plans give the same answer.
- **Where:** `src/repair.ts:3087` writes the general text. The guard's note is made near `src/repair.ts:3511`.
- **Rate:** all 12 such notes in seeds 0 to 519 had a better reason on the second run.
- **Fix:** keep the last refusal of a piece that moved, and print it in place of the general text. RM9.855 is about
  the same notes.

### 12 · P3 · "Swap W and H" leads to another wall and the same advice

```arch
plan "P" {
  wall id=shell exterior thickness 200 { (0,0) (4850,0) (4850,3000) (0,3000) close }
  furniture bathtub id=f at (1000,1050) size 700x1700 rotate 90
}
```

- **Actual:** the note says "swap W and H in `size`, then re-run repair". After the swap the tub no longer touches the
  bottom wall. Repair snaps it to the left wall and gives the same advice again.
- **Expected:** advice that works in one step: `at (1000,2200) size 1700x700 rotate 180` leaves no warning.
- **Where:** `src/repair.ts:1084`.
- **Rate:** 7 of 80 such notes in seeds 0 to 519.
- **Fix:** print the position and the turn with the swapped size.

### 13 · P3 · The strip `suggest` keeps free is shallower than the exit rule

```arch
plan "P" {
  wall id=shell exterior thickness 300 { (0,0) (6000,0) (6000,2600) (0,2600) close }
  room id=a at (0,0) size 6000x2600 uses living
  furniture island id=b at (2000,1000) size 2000x600
}
```

- **Actual:** the third choice, `door on shell at 17.442% width 900`, adds `W_EXIT_APPROACH_BLOCKED`: 850 mm free
  where 914 mm are needed.
- **Expected:** a place beside the island in the same wall, such as `door on shell at 800 width 900`.
- **Where:** `APPROACH_DEPTH` (`src/suggest.ts:133`) is 900 mm from the centre line, so half the wall is lost.
- **Rate:** 72 first choices and 272 later ones.
- **Fix:** measure from the wall face, and use `exitApproachMm` for a door from outside.

### 14 · P3 · `suggest` prints a point that is not on the plan's grid

```arch
plan "P" {
  grid 50
  wall exterior thickness 200 { (0,0) (8000,0) (8000,3050) (0,3050) close }
  wall partition thickness 100 { (4000,0) (4000,3050) }
  wall partition thickness 100 { (7000,0) (7000,3050) }
  room id=a at (0,0) size 4000x3050 uses circulation
  room id=b at (4000,0) size 3000x3050 uses bedroom
  window at (5500,0) width 1200 wall exterior
  door at (2000,0) width 900 wall exterior
}
```

- **Actual:** the first choice is `door at (4000, 1525) width 900`. Pasted, it adds `W_GRID_SNAPPED`.
- **Expected:** `door at (4000, 1550) width 900`, the place the compiler uses anyway.
- **Where:** `composeOpening` computes the snapped point and checks it, then prints the one before snapping
  (`src/suggest.ts:453`).
- **Rate:** 20 first choices and 33 later ones. Half a step also goes to another side when the plan is mirrored.
- **Fix:** print `at`, not `p`.

### 15 · P3 · An anchored piece is rewritten in place, and the log does not say so

```arch
plan "P" {
  wall id=shell exterior thickness 200 { (0,0) (9000,0) (9000,4450) (0,4450) close }
  wall id=v1 partition thickness 100 { (3350,0) (3350,4450) }
  room id=r0 at (0,0) size 3350x2000 uses bath
  door at (3350,1050) width 800 wall partition hinge left swing in
  furniture desk id=f0 in r0 anchor top-right inset 0 size 1200x600
  furniture basin id=f1 in r0 anchor top-right inset 100 size 500x450
}
```

- **Actual:** `in r0 anchor top-right inset 100` becomes `at (2750, 100) … rotate 0 in r0`, the same position. `f1` is
  in neither `changes` nor `unresolved`. The basin no longer follows the corner when the room is resized.
- **Expected:** a piece that ends where it began keeps its own text.
- **Where:** one pass moves it and a later one moves it back. `composeChanges` (`src/repair.ts:2465`) then drops the
  entry, but the rewritten text stays.
- **Rate:** 2 plans (seeds 7095 and 9252).
- **Fix:** put the author's statement back when the net move and turn are nothing, or log the lost anchor.

## Removed as false or already known

- **`W_FIXTURE_BACK_TO_ROOM` after a snap** (603 plans): always noted, and documented. Only the advice in its note is a finding (12).
- **`W_ROOM_VIA_PRIVATE`, `W_ENTRANCE_INTO_PRIVATE`, `W_CIRCUITOUS_PATH` after a pasted door:** these speak of the plan, which the
  new door makes readable. They are not about where in the wall the door stands.
- **`W_PATH_TOO_NARROW` after a pasted door:** in 8 sampled cases no place in the same wall avoided it. Only the
  cases of finding 7 stay.
- **New `W_FIXTURE_FLOATING`** (257 plans): a wall fixture moved off another fault, always named in `unresolved`.
- **"Moved a piece with no warning"** (153 pieces): the samples were pushed by another piece, or stood at a doorway where
  lint names only the worst piece.
- **Other answers under a stated tie** (wall order, edge order): ADR 0006.
- **A seat left facing a wall when repair did not move it:** a lint finding, not a repair one.
- **Known cards and reports:** first choices that overlap together (RM9.822), which walls a note names and the recheck scope
  (RM9.855), a choice that warns ranked above a clean one (RM9.864, `paste-sweep.md` finding 4), the window hint and `suggest`
  (RM9.916), curved walls (RM9.861), polygon furniture (RM9.888, HUNT-59), and `fix`, `transform` and `finish` (HUNT-60).

## Not covered

Curved and slanted walls, polygon rooms and furniture, columns, stairs and imports. Components and two storeys only in
the comparison above. Each replay used the default rules, no `--ruleset`.

## Reproduce

From a clone with its packages installed, on `wip/claude/rm9.807`:

```sh
npx esbuild report/lib.ts --bundle --format=esm --platform=node --outfile=report/.lib.mjs
bash report/run.sh <out-dir> 11480 && node report/merge.mjs <out-dir>   # the full run
node report/repro.mjs 4                 # one finding, by number
node report/show.mjs repair W_FIXTURE_WRONG_ROOM 2096   # shrink one seed
node report/turn.mjs 419                # shrink an answer that differs when turned
node report/extra.mjs 0 260 v           # refused moves, overlaps left, advice, notes
node report/samewall.mjs 0 2000         # was there a cleaner place in the same wall?
node report/wrap.mjs 0 120              # flat, component, two storeys
node report/quiet.mjs 9252              # a statement changed without a log entry
```
