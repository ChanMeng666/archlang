# Explicit walls in existing homes · investigation 17

**Four findings without a matching roadmap card affected 1,012 of 3,992 distinct plans.** Two involve door openings. In one, the default fix moves the door into a partition and lint reports no junction. In the other, adding a vertex to an unchanged circular wall makes a missed warning appear.

Tested `origin/main` at `0fe8f452682b016419a080f7b83632ce65ddddff` on Linux with Node 24.22.3. All source plans are synthetic. The branch adds only this report, reproducers and measurement scripts.

## Deduplication before ranking

I compared the symptoms and code paths with [product roadmap cards](docs/plans/product-roadmap/cards.md) at the tested revision, then checked [the older backlog](docs/backlog.md). The links in each finding name the closest entries.

- Excluded [RM9.691](docs/plans/product-roadmap/cards.md#rm9-691), including lost room assignments on thick walls and their dependent warnings. The screen tagged 737 bases with that pattern. The separate cases below either work without any opening, use hosts at most 400 mm thick, or use centerline rooms.
- Excluded [RM9.693](docs/plans/product-roadmap/cards.md#rm9-693). A missing intermediate wall-face tick after an endpoint offset gets no credit. The stepped example has **exactly coincident endpoints**, changes the overall extent and reproduces with `dims auto overall` alone.
- Grouped the fix and lint consequences of one missing junction into a single finding. Grouped wrong window ownership and missing bedroom advice in the same way. Kept three matches or close precedents in the older backlog separate from the new queue. Excluded the declared facing tie, render tolerances, rounding observations and the pending product question.

| Population | Count |
| --- | ---: |
| Random base draws | 4,000 |
| Byte-identical repeats, all in the stepped family | 8 |
| Distinct base sources | 3,992 |
| With at least one of the four new findings | **1,012** |
| With at least one of the three older observations | 2,071 |
| With both | 298 |
| With either, counted once | **2,785** |
| With no counted finding | 1,207 |

This is a targeted stress sample. The 400 crossings deliberately put a door over a known intersection. The rates would not estimate prevalence in submitted homes. Counts use the original source as the key. A rotation, reflection, successful edit, control or second warning adds no base. The small files below are reductions outside the denominator.

## Findings in priority order

High denotes a blocked or misleading opening, a missed check affecting access or bedroom daylight, or materially wrong construction dimensions. Medium denotes incorrect orientation or wet-room advice. The **new** column distinguishes the four candidates from rediscoveries.

| Rank | Impact | Finding | Distinct bases | New |
| --- | --- | --- | ---: | --- |
| 1 | High | [Default fix and lint miss the square end of a partition](#1-square-end-at-a-tee) | 311 | Yes |
| 2 | High | [A curved partition crosses the doorway undetected](#2-crossing-in-the-middle-of-an-arc) | 400 | Yes |
| 3 | High | [A neighboring window suppresses bedroom advice](#3-window-across-a-partition) | 203 | Yes |
| 4 | High | [A shallow step shortens the overall dimension](#4-shallow-step) | 292 | SR.41 |
| 5 | Medium | [A horizontal window faces west](#5-facing-near-a-return) | 98 | Yes |
| 6 | Medium | [An arc closes its empty chord in the wet-room check](#6-open-chord) | 300 | ARC2b |
| 7 | Medium | [A fully backed wet room reads open](#7-room-on-the-inside-face) | 1,479 | M.15 |

### 1. Square end at a tee

**High · 311 bases.** 155 used a door already on the wall. In another 156 the default off-wall fix placed the door there. In 47 of the 311 the partition actually enters the clear span. The rest have too little wall beside the jamb.

[Minimal input](report/junction.arch) · generated example 3. Run from the repository root.

```sh
node dist/cli.js fix report/junction.arch --dry-run --json
node dist/cli.js fix report/junction.arch -o - | node dist/cli.js lint - --json
node --import tsx report/repro.mjs junction
```

The CLI reports `"passes": 1`, `"applicability": "machine-applicable"` and `"unresolved": []`. Its replacement is `door on n at 45% width 800`. Lint on that output says `"summary": "no warnings"`. The preview gives the partition body in mm as `[[2940,150],[3060,150],[3060,3000],[2940,3000]]`. Moving the stem end from y = 160 to 150 yields `["W_OPENING_AT_JUNCTION"]`. Moving it to 220 yields only `["W_WALL_END_SHORT"]`.

**Expected.** Withhold this automatic placement. A door written there should get `W_OPENING_AT_JUNCTION`. The 300 mm host ends at y = 150. The stem starts at 160, but its 60 mm half thickness reaches y = 100. [ADR 0027, free ends](docs/adr/0027-net-internal-area.md#free-ends-owner-ruling-2026-12-25) says “An end whose cap touches anything keeps it”. The door spans x = 2300–3100. The stem blocks x = 2940–3060, all 120 mm of it. [The diagnostic](docs/error-codes.md#w_opening_at_junction) explicitly includes a tee with the meeting wall inside the opening. [The fix contract](CHANGELOG.md) says “Automatic edits skip positions past a wall end, across a meeting wall or too close to another opening.”

**Trace and dedup.** [`junctionSpans`](src/opening-junctions.ts) tests the face intersection against the written segment length plus `MEET_TOL_MM` (1 mm). It drops the retained cap. [`junctionLookup` / `openingAtJunction`](src/lint/rules/openings.ts) and [`offWallFix`](src/fix-producers.ts) via [`keepOuts`](src/host-spot.ts) share that omission. [RM9.637](docs/plans/product-roadmap/cards.md#rm9-637) shipped the junction guard. This is a residual counterexample to that guard, with no matching open card. [RM9.510](docs/plans/product-roadmap/cards.md#rm9-510) concerns genuinely free ends.

### 2. Crossing in the middle of an arc

**High · 400 bases.** [Minimal input](report/cross.arch) · generated example 3600. The host is straight.

```sh
node dist/cli.js lint report/cross.arch --json
node --import tsx report/repro.mjs cross
```

The CLI says `"summary": "no warnings"`. The paired output is `{"whole":[],"split":["W_OPENING_AT_JUNCTION"]}`. All 400 controls split the same circular locus at the crossing and recovered the warning.

**Expected.** Warn in both representations. The semicircle is centered at (3000,1200) with radius 2000. At y = 0 its left crossing is x = 3000 − √(2000² − 1200²) = 1400, exactly the door center. Even at the two host faces, y = ±100, the centerline crosses at x ≈ 1480 and 1330, both inside 950–1850. [The rule](docs/error-codes.md#w_opening_at_junction) includes “a tee, a crossing” and limits measurement to the ends **on a curved host**. Here the arc belongs to the other wall.

**Trace and dedup.** [`straightOf` and `junctionSpans`](src/opening-junctions.ts) only offer tangent rays at arc ends near the host. Both ends are 1200 mm away. [`openingAtJunction`](src/lint/rules/openings.ts) receives no candidate. [RM9.545](docs/plans/product-roadmap/cards.md#rm9-545) corrected a false positive between two arc ends touching the host. This miss occurs with neither end touching. [RM9.630](docs/plans/product-roadmap/cards.md#rm9-630) concerns the jamb geometry of a door hosted on a curve.

### 3. Window across a partition

**High · 203 bases.** [Minimal input](report/slot.arch) · generated example 28.

```sh
node dist/cli.js describe report/slot.arch --json
node dist/cli.js lint report/slot.arch --json
node --import tsx report/repro.mjs slot
```

| Change | `windows[0].room` | `W_BEDROOM_NO_WINDOW` |
| --- | --- | --- |
| As written | `"a"` | absent |
| Reverse only the room statements | `"b"` | absent |
| Original order, x = 3201 instead of 3180 | `"b"` | present |

**Expected.** Report `b` and warn about bedroom `a` in all three cases. [Analysis](docs/analysis.md#L97) says “the first room whose edge the window's centre is on”. The center is on b's edge. The entire 220 mm window, x = 3070–3290, is beyond the partition's right face at 3030. Bedroom a ends at 3000. It has [no window on its perimeter](docs/error-codes.md#w_bedroom_no_window). The separate short-jamb warning is warranted and does not light the bedroom.

**Trace and dedup.** [`pointOnRoomEdge` / `roomsAtPoint`](src/analyze/rooms.ts) extend a's edge by 200 mm along its run. [`windowSummaries`](src/describe/openings.ts) takes the first match. [`windowServesRoom`](src/analyze/connector-checks.ts) and [`roomHasWindow`](src/lint/rules/per-room.ts) credit both. No matching card found. The host is 300 mm, both rooms meet its centerline, and a spurious second room wins. RM9.691 concerns missing rooms beyond the normal tolerance. [RM9.169](docs/plans/product-roadmap/cards.md#rm9-169) concerns roof windows.

### 4. Shallow step

**High · 292 distinct bases · older backlog.** [Minimal closed shell](report/step.arch) · generated example 10.

```sh
node dist/cli.js compile report/step.arch --json
node --import tsx report/repro.mjs step
```

The CLI gives `"bbox_outer": {"w":6425,"h":4800}`. The numeric text on the plan is `4000, 2000, 6425, 4000, 4450`. The west chains read as follows.

| Mode | Actual chain in mm | Expected sum in mm |
| --- | --- | ---: |
| `all` | rooms 4000, overall 4450 | 4450 and 4800 |
| `rooms` | 4000 | 4450 |
| `walls` | 50 + 550 + 3550 + 300 = 4450 | 4800 |
| `overall` | 4450 | 4800 |

**Expected.** [Automatic dimension chains](docs/language-reference.md#automatic-dimension-chains) defines overall as “one span, outer face to outer face” and room ticks as “the sorted unique room-boundary coordinates on that axis”. The uppermost face is −450 − 400/2 = −650. The lower face is 4000 + 300/2 = 4150. The overall chain loses 350 mm. Room vertices at −450, 0 and 4000 should give 450 + 4000. All endpoints meet exactly. The other direction measures 6000 + 175 + 250 = 6425 correctly.

**Trace and dedup.** [`probeSide`, `sideGeoms`, `cleanTicks`](src/facade.ts) accept the nearer long wall at y = 0 because 450 ≤ 600. Its face at −300 becomes the limit. It clips the room tick at −450 too. [`synthGbChains` / `synthWallChains`](src/scene-build.ts) both use those limits. No exact roadmap card found. [RM9.460](docs/plans/product-roadmap/cards.md#rm9-460) fixed the bounding box, which is correct here. I matched this to “probe-path undercounts on orthogonal plans” in [SR.41](docs/backlog.md#L3110) and left it out of the new queue.

### 5. Facing near a return

**Medium · 98 bases with strictly unequal distances.** [Minimal input](report/return.arch) · generated example 53.

```sh
node dist/cli.js describe report/return.arch --json
node --import tsx report/repro.mjs return
```

The window record is `{"id":"window_1","room":"a","width":240,"facing":"W"}`. Sliding it 60 mm to the right along the same named wall changes `facing` to `"N"`.

**Expected.** Both positions face north. [Analysis](docs/analysis.md#L99) defines the direction as that “the window's wall faces” and gives the default top edge as N. The host lies on y = 0, the room lies below it and the entire window is east of x = 150. Here 150 mm to the perpendicular room edge is less than 200 mm to the room's top edge. The host is unambiguous.

**Trace and dedup.** [`windowSummaries`](src/describe/openings.ts) passes the rectangular room to [`windowFacingPage`](src/site.ts), which returns the direction of the closest room side before probing the host. No matching roadmap card found. Room ownership is correct at 400 mm. [Backlog E.5](docs/backlog.md#L871) declares an equal-distance tie convention. I excluded all 76 ties that changed normalized direction after a quarter turn. The other 98 cases were 150 or 180 mm from the return.

### 6. Open chord

**Medium · 300 bases · older backlog.** [Minimal input with an adjacent room](report/chord.arch) · generated example 9.

```sh
node dist/cli.js lint report/chord.arch --json
node --import tsx report/repro.mjs chord
```

Actual codes are `W_ROOM_DISCONNECTED`, `W_ROOM_NO_FIXTURE`, `W_ROOM_DISCONNECTED`, `W_NO_ENTRANCE`, `W_BOUNDARY_NO_WALL`. The last says “they meet along 4000 mm on the line y 0, x 0–4000 with no wall, door or opening anywhere on it”. There is no `W_ROOM_NOT_ENCLOSED`. The random family leaves that bay unassigned. The reduction assigns it to room b to obtain an independent reading of the same boundary.

**Expected.** Flag the bath's open edge. The [wet-room rule](docs/error-codes.md#w_room_not_enclosed) describes a perimeter run without a wall. At x = 2000 the arc's centerline is 2000 mm from the chord. Even allowing its 150 mm half thickness, over 3.6 m of the chord is clear. The default tolerance for an open run is [300 mm](src/lint/ruleset.ts#L535). [The boundary diagnostic](docs/error-codes.md#w_boundary_no_wall) explicitly says “a curved wall's chord backs no straight run”.

**Trace and dedup.** [`perRoomRules`](src/lint/rules/per-room.ts) calls [`largestPerimeterGap`](src/analyze/perimeter-gap.ts), whose horizontal test uses only the arc endpoints. No exact card found. [ARC2b](docs/backlog.md#L726) identifies the same chord substitution on the arc-edged room path in [`largestPerimeterGapEdges`](src/analyze/edge-cover.ts). This is its rectangular counterpart.

### 7. Room on the inside face

**Medium · 1,479 bases · older backlog.** [Minimal four-sided example](report/face.arch) · generated example 0.

```sh
node dist/cli.js lint report/face.arch --json
node --import tsx report/repro.mjs face
```

Actual text is “The bathroom is not fully enclosed (~3400 mm of its perimeter has no wall).” A 400 mm shell with the room on its new inner faces gives only `W_ROOM_DISCONNECTED`, `W_ROOM_NO_FIXTURE`, `W_NO_ENTRANCE`.

**Expected.** The missing length is 0 mm. All four sides coincide with the inner faces at x = 300, 3700 and y = 300, 2700. [The fix text](docs/error-codes.md#w_room_not_enclosed) says “only a missing wall counts”. At minimum the warning should describe a centerline tolerance failure. The finding concerns the physical claim in that message. I removed five candidates with a real slit at the stem end.

**Trace and dedup.** [`perRoomRules`](src/lint/rules/per-room.ts) passes [`DEFAULT_TOL` = 200](src/analyze/rooms.ts#L17) to [`largestPerimeterGap` / `largestPerimeterGapRing`](src/analyze/perimeter-gap.ts). A room edge on the face of a 600 mm wall is 300 mm from the line and fails. No door or window is needed, so RM9.691 cannot cause this result. [M.15](docs/backlog.md#L1349) already records the misleading message for circles and rectangles. No corresponding roadmap card found.

## Unconfirmed and excluded observations

### Review question about a column in front of a repaired door

**Potential medium · 155 bases, excluded.** [Minimal input](report/post.arch) · generated example 59.

```sh
node dist/cli.js fix report/post.arch --dry-run --json
node --import tsx report/repro.mjs post
```

The edit is `door on n at 41.667% width 900`. Before the edit, lint returns `["W_SWING_OBSTRUCTED"]`. Afterwards it returns `["W_SWING_OBSTRUCTED","W_DOORWAY_BLOCKED"]`. The column covers x = 2050–2950 and starts on the inside face y = 150. It fills almost the entire 900 × 300 mm landing. [The landing warning](docs/error-codes.md#w_doorway_blocked) is justified. Whether this should prevent automatic attachment is unclear. The related [out-of-range repair](docs/error-codes.md#e_attach_pos_range) explicitly excludes columns from its checks. I found no equivalent promise of a clear landing for the off-wall edit.

[`offWallFix`](src/fix-producers.ts) and [`keepOuts`](src/host-spot.ts) check walls and openings. [`doorwayBlocked` / `columnBlocks`](src/lint/rules/doorway.ts) check the landing later. [RM9.469](docs/plans/product-roadmap/cards.md#rm9-469) and [RM9.503](docs/plans/product-roadmap/cards.md#rm9-503) cover column detection and width. [RM9.637](docs/plans/product-roadmap/cards.md#rm9-637) covers attachment guards. None clearly settles whether to require review in this case.

### Display rounding

**Informational · 37 chain sums, excluded.** [Minimal input](report/rounding.arch) · derived from the positions after fixing example 35.

```sh
node dist/cli.js compile report/rounding.arch -o - | grep -oE '>[0-9.]+</text>' | head -6
```

The printed lengths are 3299.97 + 900 + 1950 + 900 + 850.02 = 7899.99 mm beside 7900. The geometric lengths are 3299.972 + 900 + 1950.004 + 900 + 850.024 = 7900. Each individual label follows [`dimTextPrim`](src/elements/dim.ts) and [`fmt2`](src/num-format.ts). There is no documented balancing requirement. [RM9.616](docs/plans/product-roadmap/cards.md#rm9-616) covers fractional room placement. No matching chain-rounding card found.

## Reproduction and coverage

The only dependencies are in the lockfile. From a clean checkout of this branch, run the following commands from its root. The runner writes JSON to stdout. It never writes a plan. The CLI examples use stdout or dry-run for fixes.

```sh
npm ci
npm run build
node --import tsx report/repro.mjs
node --import tsx report/run.mjs 0 4000 | node report/summary.mjs
node --import tsx report/printed.mjs 0 4000
node --import tsx report/refine.mjs
```

For a smaller run, use half-open bounds, e.g. `node --import tsx report/run.mjs 0 12`. Each raw row holds a base index followed by screening tags. A missing row has no tags. The summary applies the exclusions above. Print a source with `node --import tsx report/run.mjs 3 print plain`. Other frames are `turn` and `flip`. For an arc control use `node --import tsx report/run.mjs 3600 print plain all split`.

### Inputs and run accounting

- [Generator](report/generate.mjs) uses xorshift32 with seed `0x17ace551` and an index mix so a single index replays independently. Every exterior side is a separate `wall` with a distinct thickness, 300–900 mm. Partitions range from 60 to 300 mm. The survey family shifts ends by ±10–40 mm. The tee families include an endpoint on the host face, small offsets, actual gaps, pier intrusion and jamb distances on both sides of the threshold.
- Indices 0–3599 cycle through twelve families, 300 draws each. They cover two rooms, displaced ends, tees, off-wall doors, small windows either side of a return, a concave L, a 3–4–5 bevel, a semicircular bay with curved or straight room boundary, a shallow projection and a column at or beside a doorway. Rooms use the face, the centerline or a 10 mm bite into the wall. Indices 3600–3999 add the arc-crossing pairs. Each base has one original, a 90° rotation and a left-right mirror. The transform also changes arc sense and swing as needed.
- I ran [the main sweep](report/run.mjs) in ranges 0–900, 900–1800, 1800–2700, 2700–3600 and 3600–4000 and fed their JSON lines to [the counter](report/summary.mjs). Work totals include repeated draws and all three frames. The issue counts above use unique base inputs. There were **12,000 frame evaluations**, plus 1,200 split-arc controls.
- The runner compiles the off-wall inputs and takes the top-ranked machine-applicable off-wall edit with `applyFixes`. Of 2,700 off-wall occurrences across frames, 2,553 got an automatic attachment. The remaining 147 were left alone. It checks compilation, the next pass, wall identity, placement within 1.01 mm of the projection and the resulting warnings. This is a focused simulation of the attachment step. The reduced files also exercise CLI `fix`. No accepted edit left an off-wall diagnostic or compile error in this run.

### Independent checks and limits

**Area.** [The oracle](report/checks.mjs) builds the wall bands from input geometry, intersects adjacent offset lines at the corners, then uses Clipper2 WASM at 10,000 units/mm to subtract the bands with nonzero fill. It uses neither ArchLang's wall polygons nor its net integral for the expected area. [ADR 0027](docs/adr/0027-net-internal-area.md) excludes the full standing wall band, including thresholds. Structural columns enter the landing and mesh checks. They have no separate deduction in this wall-only definition. Example 0 gives 3820 × 4335 = 16,559,700 mm² and 3835 × 4335 = 16,624,725 mm². The reported rows are 16.56 and 16.62 m². Example 6, a concave polygon, clips to 23,620,150 mm² and reports 23.62 m². Example 7, with a bevel, clips to about 26,018,908 mm² and reports 26.02 m².

All **5,900 base room measurements** agreed to 0.01 m² in all frames. Disjoint totals matched the sum of rounded rows. For circular boundaries the polygon oracle is approximate. [Refinement](report/refine.mjs) increased half-circle resolution from 2,048 to 8,192 chords for 1,400 room measurements. The largest change was 8.97 mm². No rounded value changed. Eight readings within 10 mm² of a rounding boundary were checked again at 32,768 chords.

**Dimensions.** Grouping synthesized spans by side and offset gave **177,600 chains** over `all`, `rooms`, `walls` and `overall` in the three frames. Each chain was checked for continuity and compared to the appropriate room projection or exterior span. The D-shaped room uses its crown, the straight room below a bay its chord. The script also checks for the projected jamb ticks of straight exterior openings. The separate [printed-number pass](report/printed.mjs) read the actual scene's dimension text in the original frame, including `rooms clear`, in four ranges of 1,000. **67,200 chains, 135,586 figures**, no missing figures or individual errors above 0.00501 mm. The extra clear-size mode preserved the room chain. The 37 rounding residuals above are a comparison to the geometric chain, independent of checking whether that chain has the right endpoints.

**Transformations and warnings.** The runner compares room areas, owners, normalized window directions, attachment decisions, corresponding opening/wall/overall sums and counts by diagnostic code. The drawing convention always favors the bottom and left, so side sets can change. Annotation placement and drafting-only dimension warnings are excluded from the code comparison. Only the 76 declared facing ties changed those normalized results. The warning oracles target wet-room cover, bedroom windows, junctions, blocked landings and unchained openings. The results do not certify unrelated rules or every suggested move.

**Plan versus 3D.** `adaptPlan` and `buildMesh` came from the in-tree 3D package. The script compares opening ids, hosts, centers and widths, column bounds, wall-body polygon differences and **267,300 wall-occupancy probes** against a horizontal cut of mesh triangles 1200 mm above the floor. No probe or host mismatch was observed. The 50 mm² symmetric-difference screen flagged only the 1,000 bases with arcs. [The preview uses a 2 mm chord tolerance while core uses 7.5°](packages/archlang-3d/src/curves.ts#L1). Raw polygon equality is therefore unsuitable for those arcs. These are sampled sections and plan data. They do not establish equality at every height, or assess glass, trim, shading or rendering.
