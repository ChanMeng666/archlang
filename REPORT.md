# ArchLang equivalence audit

Tested origin/main `0f1ec11a36b021dd5472336de969d12d40e8a0cc` with Node 24.22.3 after `npm ci` and `npm run build`. Only the report and its local reproductions change.

## Deduplication

I compared symptoms and causes with [cards.md](docs/plans/product-roadmap/cards.md) and the root REPORT.md on each origin/wip/codex/hunt branch from 34 through 41. In numerical order the report revisions were `48d00c5b`, `3fd17c3c`, `124bd1a8`, `8c671aed`, `8d6066a0`, `49809218`, `31c462ac`, `c460a268`. Related work is identified per item. Repeated effects of one computation count once.

The eight report heads were unchanged at the final comparison. Main advanced to `fecd8f0c4` after branch creation. Its cards file is identical to the one above. Results refer to the original build.

## Results

**Five distinct defects affected 112 of 2,210 distinct source drawings.** The fixed inputs are deliberately concentrated at rounding boundaries. The counts describe this reproduction set. They cannot estimate a production failure rate.

| Severity | Finding | Wrong drawings | Effect |
|---|---|---:|---|
| P1 | S1 | 2 | Opposite wall selected or valid placement refused |
| P1 | G1 | 4 | Incorrect cut location, including one missed pier warning |
| P1 | G2 | 100 | Gap disappears in both relative and strip layouts |
| P2 | V1 | 3 | Wrong room owns the same hole |
| P3 | F1 | 3 | Missing fence post mark |

P1 changes model geometry, acceptance or a physical clearance result. P2 changes attribution. P3 is confined to drafting. The nine incorrect targeted inputs are S1 A, S1d A, G1 A, G2 A/C, G2w A/C, V1 B and F1 B. The other 103 come from the boundary sweep.

## Replay

From the root, after building, run the following offline scripts. Each drawing goes through `compile()`, `describe()` and `lint()` in the built public package.

```sh
node report/cases.mjs
node report/sweep.mjs
node report/matrix.mjs
```

| Script | Groups | Source runs | Unique inputs | Groups with a defect | Wrong inputs |
|---|---:|---:|---:|---:|---:|
| cases | 7 | 17 | 17 | 7 | 9 |
| sweep | 171 | 510 | 510 | 54 | 103 |
| matrix | 444 | 1,720 | 1,683 | 0 | 0 |
| Total | 622 | 2,247 | 2,210 | 61 | 112 |

The matrix reuses 37 inputs across comparisons. Each identical source counts once. The sets are disjoint. Counts exclude CLI replays, syntax probes and exploratory reductions. A refused input counts as wrong only when its equivalent should compile. In G2w, refusal is correct.

The seven targeted groups contain seventeen drawings, nine with a confirmed error. These are fixed inputs with no random sampling. Each block below is the body of `plan "P" { … }`. The script prints a complete input with a second argument A, B or C. I also checked G1 through the source CLI and the remaining groups through the built CLI.

```sh
for side in A B; do
  for verb in compile describe lint; do
    node report/cases.mjs G1 "$side" | npm run -s cli -- "$verb" - --json
  done
done
```

For the other ids I used the same loop with `node dist/cli.js "$verb" - --json`, adding side C for S1, G2 and G2w. The CLI includes compile diagnostics in its lint output. The API returns an empty lint array for a refused input.

## Confirmed findings in severity order

### P1 · S1 · A compass selector silently chooses the opposite wall and turns a desk through 180°

Run `node report/cases.mjs S1`. B substitutes `segment 0` for `segment north`. C replaces the whole placement with `at (1900,100)`.

```arch
wall id=w exterior thickness 200 {
 (0,0) (5000,0) (5000,-4000) (2000,-4000) arc (0,0) radius 5000 cw major close
}
furniture id=f desk against wall w segment north side left size 1200x600
```

| Observed | A · north | B · segment 0 and C · coordinates |
|---|---|---|
| compile | ok, no diagnostics | ok, no diagnostics |
| SVG A-FURN path starts | M 4094,-4100 L 2906,-4100 | M 1906,100 L 3094,100 |
| describe furniture[0].rotate | 180 | omitted (0) |
| lint | W_FURNITURE_WALL_COLLISION, “200 mm into its 200 mm thickness” | [] |

**Expected B and C.** [Segment selectors](docs/language-reference.md#furniture) (2831–2843) says a selector “resolves to exactly that number, so the plan draws, describes and lints as if the number were written”. The arc has centre (5000,0). Its radii to the two endpoints are (−3000,−4000) and (−5000,0). The clockwise major arc goes around the top, right and bottom. The floor is below segment 0 and above segment 2. Only 0 faces north. The back of the desk goes 100 mm below y = 0, centred at x = 2500. A produces byte-identical SVG to an explicit `segment 2` control at y = −4000. B and C give byte-identical SVG. This is a silent change of host, position and rotation.

**Smaller refusal with the same cause.** Run `node report/cases.mjs S1d`. Keep the furniture line and use `wall id=w exterior thickness 200 { (0,0) (4000,0) arc (0,0) radius 2000 cw close }`. A reports `E_SEGMENT_SELECT`, “wall "w" encloses no area”, with no desk or SVG. B (`segment 0`) compiles, draws the path starting at 1406,100 and lints cleanly. A lower semicircle encloses 2,000,000π mm². Its diameter is its sole north-facing segment.

**Trace.** `src/segment-select.ts` → `selectSegment` computes orientation from endpoint cross products alone, then `facing` uses that sign for every straight segment. The chord polygon has signed double area −32,000,000 mm² in S1 and zero in S1d. The missing circular segment reverses the first sign and makes the second positive. `src/elements/furniture.ts` → `placeAgainst` trusts the selection. `src/lint/rules/furniture.ts` → `furnitureWallCollision.check` sees the displaced desk.

**Duplicate check.** No match in 34–41 or cards. RM9.616 mentions `segment containing` and decimal incidence. RM9.742 and RM9.789 concern doors on curved segments. S1 uses integer coordinates, a compass selector and a straight backing segment. Hunt 34 G1 is a jamb at an arc joint.

### P1 · G1 · Midpoint placement moves a door by 73.63 mm and suppresses the thin-pier warning

Run `node report/cases.mjs G1`. B replaces `on w at center` with `at (1850,1700)`. The first two elements suffice to show the move. The window exposes the lint consequence.

```arch
grid 100
wall id=w exterior thickness 200 { (0,0) (3700,3400) }
door on w at center width 900
window on w at 3400 width 700
```

| Observed | A | B |
|---|---|---|
| First vertex of the SVG door leaf | 1491.54,1370.61 | 1545.76,1420.43 |
| describe totals, doors and windows | 1, 1 | 1, 1 |
| compile diagnostics | [] | W_GRID_SNAPPED |
| lint | [] | W_OPENING_OVERLAP, “leaving a 48 mm pier between them, under the 100 mm of a mullion” |

**Expected B geometry and lint on both.** [Wall attachment](docs/language-reference.md#door) (lines 2352–2358) walks the wall to its centre, then projects the snapped point onto the line. The [grid rule](docs/language-reference.md#plan-level-settings) says “a coordinate halfway between two going away from zero”. Half the vector is (1850,1700), which snaps to (1900,1700). The window snaps to (2500,2300). Project their difference along (3700,3400) and subtract the half-widths. The pier is (600×3700 + 600×3400) / √25250000 − 800 = 47.772 mm. A instead matches the SVG for (1800,1700), leaving 121.404 mm. The missing physical warning and displaced wall cut justify P1. Source-based snap notices are separate.

**Trace.** In `src/attach.ts` → `resolveAttachment`, `src/geometry.ts` → `segmentPointAlong` and `unit` compute (3700 / length) × (length / 2) = 1849.9999999999998. `src/num-format.ts` → `snapToGrid` correctly rounds that smaller input down. `src/lint/rules/openings.ts` → `openingOverlap.check` then measures the wrong pier.

**Duplicate check.** No match in 34–41 or the cards. RM9.520 covers inconsistent consumers after projection. Here the cut and symbol agree on the wrong grid point before projection. Hunt 38 M3/M6 concern off-wall diagnostics and hunt 34 G1 an arc joint. Neither occurs here.

### P1 · G2 · A half-inch gap disappears and two separate rooms become one tiled floor

Run `node report/cases.mjs G2` and `node report/cases.mjs G2w`. Use all three sides for each.

```arch
grid 25.4
room id=a at (0,0) size 2819.4x3048
room id=b right-of a gap 12.7 size 3048x3048
```

B replaces `right-of a gap 12.7` with `at (2832.1,0)`. C replaces both rooms with `strip right at (0,0) gap 12.7 height 3048 { room id=a size 2819.4 room id=b size 3048 }`. G2w appends `walls from rooms exterior 203.2 partition 101.6` to each.

| Observed | A and C | B |
|---|---|---|
| G2 SVG second floor polygon starts at | 2819.4,0 | 2844.8,0 |
| G2 describe rooms[1].bbox.x | 2819.3999999999996 | 2844.7999999999997 |
| G2 lint | W_ROOM_DISCONNECTED ×2, W_NO_ENTRANCE, W_BOUNDARY_NO_WALL | same |
| G2w compile and describe | ok, derived walls `exterior` and `a\|b` | E_ROOMS_NOT_TILING, ok false |
| G2w lint | W_ROOM_DISCONNECTED ×2, W_NO_ENTRANCE | [] from lint() on refusal, E_ROOMS_NOT_TILING from the CLI including compilation |

**Expected B in both tests.** The [reference](docs/language-reference.md) calls relative placement “deterministic sugar over absolute coordinates” (1877–1882). A strip stands against the previous snapped edge “exactly as if it were written `right-of`” (2293–2303). [ADR 0004](docs/adr/0004-relational-placement-not-optimizer.md) lines 19–23 specifies adding the gap before snapping. Room A spans exactly 111 grid steps. Add 0.5 and round away from zero (line 83). Room B starts at step 112, 2844.8 mm. The open strip is a full 25.4 mm wide after snapping. “The rooms must tile one connected floor, exactly” (1382–1394). Generating a shared partition is a false acceptance.

**Trace.** `src/num-format.ts` → `snapToGrid` returns 111 × 25.4 as 2819.3999999999996. `src/rel-place.ts` → `relativeAt` adds the gap to get 2832.0999999999995. Both `src/layout.ts` → `place` and `src/ir/expand.ts` → `stripRooms` snap this below the tie. Unlike G1, this needs no wall or unit vector.

**Duplicate check.** No matching case in 34–41. RM9.562 fixed use of the previous unsnapped extent. Both paths now use its snapped value and both fail. RM9.616 concerns exact decimal tiling refusal after subtraction, while the displacement here already exists without tiling. RM9.762 concerns keep and area thresholds.

### P2 · V1 · Moving a plan 0.1 mm changes which room owns a floor hole

Run `node report/cases.mjs V1`. B changes only `at (0,0)` on the final line to `at (0.1,0)`. Removing the desk still shows the wrong room in describe. It is included to expose the lint message.

```arch
component c() {
 room id=a at (0,0) size 1200x3000 label "A"
 room id=b right-of a size 1200x3000 label "B"
 void polygon (100,500) (1600,500) (1600,2500) (1100,2500) (1100,1500) (100,1500)
 furniture desk at (300,600) size 500x500
}
place c() as k at (0,0)
```

Both compile cleanly. The SVG hole moves as requested (first point 100,500 → 100.1,500), and `voids[0].area_m2` stays 2. But `voids[0].room` changes from `k.a` to `k.b`. Both lint runs raise `W_FURNITURE_ON_VOID`. “Furniture "desk" stands on a void in "A"” becomes “Furniture "desk" stands on a void in "B"”. The warning survives but identifies the wrong room.

**Expected A for both.** The [void reference](docs/language-reference.md#void--a-hole-in-the-floor-v129) says it “gives the room that holds most of the void” (3907–3909). Split at x = 1200. A contains 1000 × 1000 + 100 × 2000 = 1,200,000 mm² and B contains 400 × 2000 = 800,000 mm². The desk is wholly in A. [Analysis](docs/analysis.md) line 103 refers to the centre of the largest rectangle. The largest individual grid cell also selects A at (600,1000).

**Trace.** `src/elements/void.ts` → `transform` recuts the ring with `piecesOfRing`. `src/analyze/room-holding-most.ts` → `roomHoldingMost` gives each whole cell to the room containing its centre. It compares 1,000,000 to 1,000,000 before moving, so the lower id wins. Afterwards (1100.1 − 100.1) × 1000 evaluates to 999999.9999999999 while the two right cells still total 1000000. `src/describe.ts` → `summarizeStorey/ownerOfRing` and `src/lint/rules/floor-gaps.ts` → `furnitureOnVoid.check` use the same vote.

**Duplicate check.** No match in 34–41. Hunt 39 S1 / RM9.782 concerns two holes in a 3D slab. RM1.5a CRF2/CRF3 addressed input order and coordinate wording. Neither input changes declaration order. RM9.785 concerns net floor rounding.

### P3 · F1 · A 124 mm translation removes a fence post from the drawing

Run `node report/cases.mjs F1`. Each line below is a separate plan body.

```arch
fence { (0.1,0) (900.1,0) }
fence { (124.1,0) (1024.1,0) }
```

The SVG vertical post marks are at x = [0.1, 450.1, 900.1] and [124.1, 1024.1]. Both runs have `fences[0].length_mm = 900`, `style = "picket"` and no compile or lint diagnostics. This changes a drawing convention only.

**Expected.** B must also have a mark at 574.1. Both lengths are exactly 900 mm. The [fence reference](docs/language-reference.md#fence--a-boundary-line-on-the-ground-v131) says “two identical fences draw identically wherever they sit on the sheet” (4245–4248).

**Trace.** `src/algebra/coordinates.ts` → `distanceBetween` subtracts 1024.1 − 124.1 as 899.9999999999999. In `src/elements/fence.ts`, `fence.render` uses `postCount`, rounding length / 600 to one interval instead of two at 1.5.

**Duplicate check.** No matching card or report in 34–41. RM9.735 F6 concerns occlusion by a second layer. There is only one element here.

## Coverage and comparison rules

The [language reference](docs/language-reference.md) defines the following comparisons. The line numbers refer to the tested commit.

| Matrix group | Compared | Basis |
|---|---|---|
| on | Named straight wall offset vs calculated XY for doors, windows and cased openings | 2352–2366, distance walks the wall |
| relative, strip | All four directions, leading, middle and trailing alignment, gaps, horizontal and vertical strips | 1877–1887 and 2293–2305 |
| shell, open | Explicit clockwise ring and downward partition vs derived walls, and a centred partial opening vs its own statement | 1366–1369, 1428–1432 and 1455–1471 |
| inline, repeated-calls | One component call or a row of calls vs literal statements | 634–650, a bare call splices its body into the caller's coordinates |
| for, let | Half-open range expansion and numeric substitution without reassignment | 560–593 and 910–933 |
| units, default | mm/cm/m suffixes including both sides of a size, optional settings and hinged door defaults | 82–83, 402–424 and 2327–2330. Only mm is a plan unit |
| order | Swapped two disjoint named room declarations with a single entrance | The same rectangles and shared boundary, no change to scope, paint overlap or entrance priority. See also [the room order law](test/order-invariance.test.ts) |
| move, turn, mirror | Whole component vs independently rewritten coordinates, including door swing and a handed sofa | 703–719, 2788–2806 and 6540–6542. Translation, (x,y) → (−y,x) and (x,y) → (−x,y) |
| walk, curve | Rectangular plans with furniture, and circular or arc-edged rooms with an arc-hosted door | 703–719 and [the grid-aligned circulation law](test/equivariance-fuzz.test.ts) |

**Matrix.** Seed 420042 generates 16 groups per family for the first 15 families. Inputs share ids and automatic numbering by construction. The script compares the full SVG, sorting only the two non-overlapping floor fills and their stamp text within their slots for the room swap. For transformed pairs, both drawings end up in the same world coordinates. The script compares severity, code and message for lint, and severity and code for compiler diagnostics. Source offsets, fixes and hints address different text.

The fact comparison drops `freedom`, `input_graph`, `instances`, `derived_walls`, `relation` and duplicate diagnostics. It maps the two derived partition names to the one manual id. The swap also skips the order-dependent caption and sorts room lists and endpoint pairs. For `open`, the explicit `between` form alone has `centreline_at` ([analysis.md, line 96](docs/analysis.md)). The script checks that value against the midpoint of the shared side before comparing the common facts.

An additional 140 layouts (seed 4239) and 64 circular layouts (fixed enumeration) each run in six frames. These compare all four vertices of the drawn door leaf after undoing each transform, plus door summaries, totals, access, circulation and diagnostic codes. This supplementary check covers part of the SVG. The full-SVG comparisons above cover the requested rigid motions separately. To print an input, run e.g. `node report/matrix.mjs turn 0 B`.

**Boundary sweep.** The sweep uses fixed finite ranges. Pass a finding id to list differences, or a row and side to get the source, e.g. `node report/sweep.mjs G1 48 A`.

| Group | Independent check | Observed |
|---|---|---|
| G1 | 100 diagonals with odd x and even y counts of 100 mm. Literal midpoint and exact snapped XY must give identical SVG and lint. Compare the attachment with both | 3 of 100 attachments shift, rows 48, 66, 88 |
| G2 | Width n × 25.4 mm, n = 100…159. Add 12.7 mm. Check the second SVG polygon and describe in tenths of a mm against 254 × (n + 1) | 48 of 60 widths fail twice, once per placement form. All 60 absolute controls agree with hand calculation |
| V1 | Remove the desk and translate by 0…0.9 mm in tenths, keeping the two exact overlap areas | Wrong at 0.1 and 0.6 mm |
| F1 | Ten 900 mm fences beginning at 1.0…1.9 mm, each repeated 124 mm farther right | Two shifted copies lose their middle tick, starting at 125.1 and 125.6 mm |

## Unconfirmed and excluded

**Standalone `repeat`.** I found no such repetition statement in the reference, grammar or parser. The following probe returns `E_PARSE`, `Unknown statement "repeat"`. There is no documented expansion to grade. Repeated component calls and `for` are tested separately.

```sh
printf '%s\n' 'plan "P" { repeat 2 { column at (0,0) size 200x200 } }' | node dist/cli.js compile - --json
```

**Scope limits.** The order checks exclude overlapping paint, schedule order, ties between several entrances and competing hosts. A grid can legitimately change a shape when different written corners round separately (reference line 83). G1 and G2 compare the same pre-snap point. The V1 translation has no grid. No additional discrepancy remained unclassified in the replay set.

## Local verification

`docker-init -s -- npm run check:quick` exited 0. Biome passed on all three scripts, the 94 generated artifacts matched, and the selected seven test files passed (35 + 34 = 69 tests). No timeout reruns were needed. The audit did not run the full suite.
