# Vertical circulation audit

Tested `10a7d3bc9083014d91edd401111dfebcfe036de6` on Node 24.22.3, npm 11.19.1.
Only this report and [the reproductions](report/) change. Run from the repository root.

```sh
npm ci
npm run build
node report/run.mjs
```

**369 distinct plans, 16 affected, 10 findings.** The counts cover the reproducible set, including
controls and attempted edits. A rejected edit counts as a trial. Its bad advice counts against
the original plan once. Replays, CLI cross-checks and exploratory drafts add no cases.
The runner uses seed 40 and checks the observed baseline. On a changed build a failure can
mean a fix. Each linked file below is the complete minimal input. Commands following each
link replay the case and controls. Output excerpts omit unrelated fields.

## Deduplication

Checked [the roadmap](docs/plans/product-roadmap/cards.md) before ranking. One finding per
cause. P1 means a wrong physical or reachability result, P2 a misleading check or unusable
specific repair, P3 an inaccurate instruction with a simple workaround.

## P1 · An opening below a turn erases the wall through the landing

[turn.arch](report/turn.arch) · `node report/run.mjs turn` ·
`node dist/cli.js describe report/turn.arch --facts stairs,clearances --json` ·
`node dist/cli.js lint report/turn.arch --json`

**Observed.** The landing is at `after_riser: 12, level_mm: 2400`. The opening has
`head: 2100`. The turn reads `{"end":"turn","need_mm":1000,"clear_mm":1000,"by":null}`.
No warnings. Deleting the opening changes the reading to `clear_mm: 0`, blocked by
wall w, with `W_STAIR_NO_LANDING`.

**Expected.** The same obstruction with or without the low opening. Each of 18
risers climbs 3600 / 18 = 200 mm. The landing at 12 × 200 = 2400 is **300 mm above**
the opening and below the 3600 mm wall top. The wall occupies y = 1450…1550,
through the centre of the departing flight's edge at x = 2000. It blocks that
leg immediately. This comparison needs no assumption about a person's height.
[Language reference](docs/language-reference.md#L3239-L3249) requires each leg,
and [the rule](docs/error-codes.md#w_stair_no_landing) counts a wall “as far up
as it stands”. The full-height opening and a wall ending at 2300 are clear controls.

**Trace and overlap.** In [stair-facts.ts](src/lint/stair-facts.ts), `wallBodies` cuts
each opening in plan without reading its head. `storeyStairs` → `legBlock` checks
wall height, but `landingBlock` skips the cut part. No duplicate found. RM9.486
covers platform elevations and RM9.480 doors standing on landings. This is a cased
opening on the floor below the turn.

## P1 · A reachable transfer room is labelled unreachable

[return.arch](report/return.arch) · `node report/run.mjs return` ·
`node dist/cli.js describe report/return.arch --facts egress --json` ·
`node dist/cli.js lint report/return.arch --json`

**Observed.** `reachable_levels: [-1,2,7]`. L2 reports
`{"id":"q","depthFromEntrance":null,"reachable":false,"bottleneckClearWidth":null}`
and `W_ROOM_UNREACHABLE` (“can't be reached from the entrance”). Yet the same plan
gives `egress.rooms` for L2/q `no_route: "lift-only"`. Adding a third car serving only
L2/q and L4/other gives `reachable_levels: [-1,2,4,7]`, L4/other reachable and L2/q
still unreachable. L2/q is the sole way to L4.

**Expected.** L2/q is reachable. Trace the adjoining stops from the sole entrance
L−1/r → A → L2/r → A → L7/r → B → L2/q. The two cars share an open room on L7.
There is no other visit to q. Removing A's middle stop even makes q reachable at
depth 1. [analysis.md:871–893](docs/analysis.md#L871-L893) says “The rooms it lands in
become **arrival rooms**” and [line 2246](docs/analysis.md#L2246) defines `lift-only`
as “when a lift would lead out”. Both cars work in either direction.
The exception for coming back to a room already crossed (lines 904–909) cannot explain
this first visit to a different room.

**Trace and overlap.** In [vertical-links.ts](src/vertical-links.ts), `roomAwareReach`
can propagate via q. But `arrivalRuns` calls `cutAt` on *the entire storey*, splitting A
at L2. This hides the approach from L7 to B. `roomsArrivedIn` drops q as a return trip
and [verticals.ts](src/describe/verticals.ts) `arrivalSeedRoomsOf` excludes it.
No duplicate found. RM9.567 concerns the room at a stair edge, RM9.754 the playground,
and RM9.755 balcony or obstructed routes. All car centres here are inside rooms.

## P1 · A 600 mm projection of solid floor over the stair head passes lint

[probe.arch](report/probe.arch) · `node report/run.mjs probe` · `node dist/cli.js lint report/probe.arch --json`

**Observed.** Only `W_NO_ENTRANCE`. Enlarging the floor projection from 600 to
700 mm adds `W_STAIR_NO_VOID`. Cutting a matching void removes it.

**Expected.** Both solid projections should trigger the warning. The [catalogue](docs/error-codes.md#w_stair_no_void)
requires coverage “across the flight's whole width” wherever the upper floor stands.
At y = 2001 the flight spans x = 0…1500 and solid room floor covers x = 100…700,
a 600 mm obstruction. No opening exists. The control extends the right edge to 800.
The runner cuts exactly the projecting rectangle in both versions.

**Trace and overlap.** [stairs.ts](src/lint/rules/stairs.ts), `arrivesUnderFloor` →
`floorIn`, probes only x = 1, 750, 1499 on this span. All miss the polygon.
No duplicate found. RM9.6 introduced the rule. RM9.608 and RM9.612 concern intermediate
floors and RM9.645 includes seams *inside* a polygonal void. This is the arrival floor
and has no void.

## P1 · A narrower upper symbol hides a hole at the edge of the arriving flight

[wide.arch](report/wide.arch) · `node report/run.mjs wide` · `node dist/cli.js lint report/wide.arch --json`

**Observed.** `diagnostics: []`. Shortening **only the far end** of the upper
rectangle by 10 mm, keeping the head, flight widths and hole fixed, produces
`W_STAIR_HEAD_VOID` with “the floor ends 0 mm past the top step” and “1500 mm short”.
Writing 1500 on both stops also reveals the warning.

**Expected.** The [head landing](docs/error-codes.md#w_stair_head_void) is “the square
beyond the head as wide as the flight and as deep”. The lower 1500 mm flight
ends at y = 1500. Its landing [0,1500] × [0,1500] overlaps the hole by 200 × 500 mm.
The upper 900 mm flight occupies x = 300…1200. Its narrower band cannot clear
the lower flight's arrival. The [changelog](CHANGELOG.md#L426-L428) explicitly says
“`W_STAIR_HEAD_VOID` checks the width of the flight arriving from below.”

**Trace and overlap.** [stair-facts.ts](src/lint/stair-facts.ts), `landingsOf`, merges
coincident heads by rectangle and side alone. It keeps the arriving width only
for an upward continuation. [stairs.ts](src/lint/rules/stairs.ts), `stairHeadVoid.check`,
then uses 900. No duplicate found. RM9.568 handles reversed ends, RM9.503 a U-turn
landing, and RM9.491 width changes in circulation.

## P1 · A lift opens towards a gap in a concave floor

[edge.arch](report/edge.arch) · `node report/run.mjs edge` ·
`node dist/cli.js describe report/edge.arch --json`

**Observed.** On L4, `circulation.rooms` for q gives
`walkDistanceMm: 5100, bottleneckClearWidthMm: 700`. Replacing the notch
with an equal `void` yields `3500, 900`. No lint warnings in either case.
Moving the far edge of the notch from y = 3599 to 3601 also flips the result
from 5100 to 3500.

**Expected.** Use the north side in all four plans. [analysis.md:949–953](docs/analysis.md#L949-L953)
requires floor “at least 600 mm deep and wide” on the south side, “else the
opposite side”. Across the full x = 1500…3000 car face, floor extends from
y = 3000 to 3100, just 100 mm. At y = 3300 it is missing everywhere in front
of the car. North has the entire strip y = 900…1500. The explicit void control
removes precisely [1000,5000] × [3100,3500] from the same floor.

**Trace and overlap.** [lift-sides.ts](src/lift-sides.ts), `liftSides` → `hasFloor`
→ `clear`, tests room membership only at 1 and 600 mm from the face. It checks
explicit voids along the full segment. [vertical-links.ts](src/vertical-links.ts)
`liftSidesOn` supplies the edges to `arrivalRuns` and ultimately
[nav-grid.ts](src/analyze/nav-grid.ts) `landingCells`. Related to completed RM9.532
(lift against a wall). No card found for a missing strip between the two probes.

## P2 · Source order changes the reported drop at the top step

[near.arch](report/near.arch) · `node report/run.mjs near` · `node dist/cli.js lint report/near.arch --json`

**Observed.** `W_STAIR_HEAD_VOID` says “the floor ends 800 mm past the top step”
and “200 mm short”. The hint names `far`. Removing it leaves the same warning, now
at 0 mm and 1000 mm short. Simply reversing the statements also gives 0 mm.
Clearing both holes removes the warning.

**Expected.** The head is at y = 1500. The nearer void ends at 1500, the other at
700. The first gap is min(1500 − 1500, 1500 − 700) = 0 mm. Name the nearest
obstruction and flag the second one too if giving a complete repair.

**Trace and overlap.** [stairs.ts](src/lint/rules/stairs.ts), `stairHeadVoid.check`,
uses `find` and minimizes the distance only over pieces with the first hit's id.
No duplicate found. RM9.623 addresses the text for missing openings on passed floors.

## P2 · A three-stop escalator sends the author to the wrong floor

[entry.arch](report/entry.arch) · `node report/run.mjs entry` · `node dist/cli.js lint report/entry.arch --json`

**Observed.** `vertical.reachable_levels = [-1,2]`. On level 7, `W_NO_ENTRANCE` says
“write the stop on level -1 as `dir up`”. That stop already says `up`. Following the
direction advice leaves the same input and warning.

**Expected.** Name level 2. From [analysis.md, lines 1028–1035](docs/analysis.md#L1028-L1035),
“`dir down` at both is a down one” and “the escalator is read both ways” for up below,
down above. The only blocked leg is 2 → 7. Changing just the middle direction to `up`
gives `[-1,2,7]` and removes the warning.

**Trace and overlap.** [entrance.ts](src/lint/rules/entrance.ts), `storeyGap` → `stopElsewhere`,
takes the first reachable stop when no stop has `steps_off`, then tests the direction
of the adjacent pair. [vertical-links.ts](src/vertical-links.ts), `roomAwareReach` and
`escalatorTravels`, traverse adjacent pairs. **Partial overlap** with completed
[RM9.567](docs/plans/product-roadmap/cards.md#rm9-567) on wrong-floor advice for stairs.
This case has one room per floor and a one-way leg. RM1.3e item 3 concerns naming a main entrance.

## P2 · The shaft hint asks for the identical footprints already present

[kinds.arch](report/kinds.arch) and [square.arch](report/square.arch) ·
`node report/run.mjs mismatch` · `node dist/cli.js lint report/kinds.arch --json` ·
`node dist/cli.js lint report/square.arch --json`

**Observed.** The mismatch warning is correct. For the mixed pair the hint says
“Draw `s` with the same footprint on both storeys: on level -2 it is at (0,0) size
1200x3000, here at (0,0) size 1200x3000.” For the rotated square escalator the same
instruction quotes (0,0) and 1000x1000 twice. Reapplying those dimensions makes no
change. The alternative of renaming creates two unmatched runs if one shaft was intended.

**Expected.** For one shaft, say to match **kind** in the first case and **axis** in
the second. [The rule](docs/error-codes.md#w_shaft_footprint_mismatch) lists both
conditions separately from overlap. Replacing the elevator with the matching down
stair clears the first. Replacing the upper placement by `at (0,0)` without rotation
clears the second. Both fixes leave every resolved rectangle unchanged.

**Trace and overlap.** [vertical.ts](src/lint/rules/vertical.ts),
`shaftFootprintMismatch.check`, assigns a reason but no dedicated hint for these
branches. Both fall through to the same geometry hint. Grouped as one cause.
Related to RM9.568 (reversed ends) and RM9.645 (which points to #2550, including
numerical overlap limits). Neither lists this identical-box advice.

## P2 · Pasting the stair redraw changes the count on only one floor

[counts.arch](report/counts.arch) · `node report/run.mjs counts` · `node dist/cli.js lint report/counts.arch --json`

**Observed.** At 2700 mm, only `W_STAIR_RISER_TOO_HIGH`. The hint changes
`flight at (0,0) size 1000x1400` to `flight at (0,0) size 1000x1540` “on every
storey it is drawn on”. The script replaces **every** quoted fragment on both floors.
The warning disappears but `W_SHAFT_FOOTPRINT_MISMATCH` appears on L3 (“flight 1
has 7 risers there and 6 here”). At 3300 mm the same test starts with
`W_STAIR_TOO_STEEP`, changes both flights to 1820 and 1540 mm and yields 8 versus 6.

**Expected.** Include the upper count in the edit. [Language reference](docs/language-reference.md#L3197-L3228)
requires “the same number on each flight”. Initially 1400 / 280 = 5 treads and
6 risers, matching the explicit upper 6. At 1540, 5.5 rounds up to 6 treads,
7 risers. The two flights now need 7 + 6 = 13 risers at 2700 / 13 ≈ 207.692 mm.
Changing L3 flight 1 to `risers 7` as well gives no warnings. For 3300 the
corresponding `risers 8` gives 8 + 7 = 15, 220 mm each and no warnings.

**Trace and overlap.** [stairs.ts](src/lint/rules/stairs.ts), `redrawFor` and
`redrawText`, use the rising flight's syntax. [stair-redraw.ts](src/lint/stair-redraw.ts)
`moved` leaves a peer's explicit count intact if the move has no riser edit.
[block-stair-match.ts](src/lint/block-stair-match.ts) `blockDiffers` then detects it.
No duplicate found. RM9.501 added explicit counts, RM9.623 concerns passed floors
and RM9.645 covers other redraw failures. Both warning codes share this cause.

## P3 · The unmatched elevator hint asks for invalid syntax

[car.arch](report/car.arch) · `node report/run.mjs car` · `node dist/cli.js lint report/car.arch --json`

**Observed.** `W_STAIR_UNMATCHED` says “Draw the matching run with the same id `e` on
the storey above or below (each storey declares its own `dir`).” Copying the car to L2
with `dir down` gives `E_PARSE` / `Unknown statement "dir"`.

**Expected.** Advise copying the id and footprint alone. [spec.llm.md:82](spec.llm.md#L82)
gives `elevator [id=…] at (x,y) size <W>x<H>`. Copying it without a direction connects
`[-1,2]` and clears the warning.

**Trace and overlap.** [vertical.ts](src/lint/rules/vertical.ts), `stairUnmatched.check`,
and [the catalogue](src/error-catalog/vertical.ts), `W_STAIR_UNMATCHED`, give shared advice
for all three kinds. No duplicate found. RM9.533 covers stair directions.
