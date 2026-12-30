# Cross-implementation audit · hunt 45

Base `c2530c28cc38a9fe687ca706f669f84ff6177678`. Only this report and its replay tools were added. Run from the repository root with Node 24.22.3, `npm ci`, then `npm run build`. The scripts use the repository's own dependencies and generated, generic inputs. Private helpers are made visible in memory by `report/probe.mjs`, with no changes to product files.

## Deduplication

Compared the mechanisms and visible failures with [cards.md](docs/plans/product-roadmap/cards.md) and the root reports in `wip/codex/hunt-34` through `hunt-47`. Initial snapshot had reports on 34–43 and 47. Branch 44 was absent, 46 had no root report, 45 is this branch. “New” below means no match in available reports or cards. The same feature alone is insufficient for a match.

## Coverage

`node report/inventory.mjs` walks the TypeScript syntax trees of 1,168 tracked JS/TS files (19,376,422 bytes, 39,078 function nodes) in the three requested trees. It groups nontrivial bodies after collapsing whitespace. Pass `names` to group by identifier instead. These are candidates for comparison, not proof of equivalence. The experiments below target comparable functions and observable callers.

1,684 distinct plans, 390 affected. Seeds 4501 (adjacency), 4502 (area), 4503 (free ends), 4504 (inspection and storey heights), 4505 (wall length). Counts include the fixed witnesses and controls, each distinct source counted once. Targeted boundary cases do not estimate incidence in ordinary work.

## Confirmed findings in severity order

### O1 · P1 · Even a window entirely past a free wall end can pass strict lint

**New.** RM9.95 introduced the end check. RM9.760 requires two walls of different thickness, hunt 38 M6 covers lateral tolerance, and hunt 34 G1 requires an arc junction. None explains the missing end check on a single straight wall. An author can move a flagged opening farther out, lose the warning and place the complete window in empty space.

```arch
plan "P" {wall exterior thickness 300 {(0,0) (3000,0)} window at (3400,0) width 600}
```

Run `node dist/cli.js lint - --strict --json` with the line on stdin. Also run `node --import tsx report/ends.mjs`, which sets `grid 0` to include half-millimetre controls. It checks both diagnostic channels as [Analysis, lines 2753–2757](docs/analysis.md#L2753) requires.

| Centre x | Window span | Compiler | Lint | Strict lint exit |
|---:|---|---|---|---:|
| 2695 | 2395–2995 | [] | [] | 0 |
| 3000 | 2700–3300 | [] | W_OPENING_PAST_WALL_END | 2 |
| 3400 | 3100–3700 | [] | [] (“no warnings”) | 0 |
| 3451 | 3151–3751 | W_WINDOW_OFF_WALL | [] | 0 |

Expected at 3400, a placement or end warning. The 600 mm opening fits a 3000 mm run, yet its nearer jamb is already 100 mm beyond the end. [Analysis, lines 3014–3016](docs/analysis.md#L3014) says “An opening can reach a free end, but not pass it”. [geometry.ts](src/geometry.ts) `hostInfoForWalls` and `WallGrid.hostInfo` accept 400 mm because `onWallReach(300)` is 450 mm. [openings.ts](src/lint/rules/openings.ts) `onRun` agrees with [host-spot.ts](src/host-spot.ts) `alongHost` plus `halfOn` on both jambs. But `openingPastWallEnd.check` skips a centre beyond the end on the assumption placement already reported it. **183/732** failed, all 61 probes per kind (window, door and cased opening) just beyond an end within reach. The 549 inside, on-end and beyond-reach controls agreed.

### M1 · P1 · A rectangular room above the maximum passes validation

**New residual case.** RM9.736 addressed polygon products. RM9.762 D concerns reconstruction after translation and RM9.785 concerns net bands and overlap totals. This needs no move, wall or overlap. No matching hunt report, including the 2000.8 × 6250 control in hunt 43. A caller relying on exit status can accept a floor 0.005 m² over the requested maximum.

```arch
plan "P" {grid 0 room at (0,0) size 3906.25x2108.16}
```

Run `node --import tsx report/area.mjs`. It also runs `node dist/cli.js validate - --json --intent report/rect.json` on this line and on the same room written as `polygon (0,0) (3906.25,0) (3906.25,2108.16) (0,2108.16)` in place of the entire `at … size …` clause. The brief is `{"totalAreaM2":{"max":8.23,"source":"limit"}}`.

| Form | Raw mm² | Room m² | Assertion detail | Exit |
|---|---:|---:|---|---:|
| size | 8234999.999999999 | 8.23 | area: total 8.23 m² within [0, 8.23] | 0 |
| polygon | 8235000 | 8.24 | area: total 8.24 m² outside [0, 8.23] (limit) | 2 |

Expected 390625 × 210816 / 10000 = 8,235,000 mm², hence 8.24 printed and `E_INTENT_TOTAL_AREA`, exit 2 for both. [Intent, line 72](docs/intent.md#L72) requires exact total area rounded once to whole mm². [room-ring.ts](src/geometry/room-ring.ts) `roomAreaMm2` recovers whole mm² for tenths only on the size path. `measuredRingAreaMm2` handles four decimals on the polygon path. [num-format.ts](src/num-format.ts) `roundArea` then rounds the former down. [intent.ts](src/intent.ts) `exactRoomMm2` rejects the conflicting geometry, so `exactTotalFloorArea` uses the understated printed row. **1/161** size inputs and **0/161** matching polygons failed.

### M2 · P2 · Moving an arc room makes a failing brief pass by 1 mm²

**New residual case.** Related to RM9.762 D, which fixed the straight-ring and size paths. RM9.785 mentions shared area arithmetic but does not cover this curved intent calculation. No matching hunt finding. The gate can change after placing the same room in site coordinates. The demonstrated difference is one square millimetre at a precise limit.

```arch
plan "P" {grid 0 room polygon (10000000,10000000) arc (10001062,10000000) radius 531 cw (10000000,10002000.2)}
```

Run `node --import tsx report/area.mjs`. The CLI step uses `node dist/cli.js validate - --json --intent report/arc.json` with `{"totalAreaM2":{"max":1.505009,"source":"limit"}}`. Subtract 10000000 from every coordinate for the control. Both print 1.51 m².

| Origin | Assertion detail | Exit |
|---|---|---:|
| (0,0) | area: total 1.50501 m² outside [0, 1.505009] (limit) | 2 |
| Moved | area: total 1.505009 m² within [0, 1.505009] | 0 |

Expected `E_INTENT_TOTAL_AREA` and exit 2 in both. Triangle plus semicircle gives 531 × 2000.2 + π × 531² / 2 = 1,505,009.503099… mm², or 1,505,010 mm² under [the same rule](docs/intent.md#L72). [room-ring.ts](src/geometry/room-ring.ts) `roomAreaMm2` uses [band.ts](src/geometry/band.ts) `loopAreaFrom` relative to the first vertex and still gets 1505009.50309902. [intent.ts](src/intent.ts) `arcRingAreaMm2` subtracts products near 10¹⁴ in world coordinates before adding the segment. The result 1505009.4984119157 goes through `exactRoomMm2` and `exactTotalFloorArea`. **8/81** moved cases and **0/81** local controls failed. The generator selects independent areas 0.0001 to 0.04 mm² from a half.

### W1 · P2 · A two-point wall acquires a fictitious return in diff and 3D inspection

**New consumers.** RM9.495 fixed navigation, roofs and wall lowering. RM9.741 C1 documented this rule. No matching hunt report. Removing a redundant word looks like a 3 m reduction in the change summary and the inspector overstates the required wall length.

```arch
plan "P" {wall id=w exterior thickness 100 {(0,0) (3000,0) close}}
```

Run `node --import tsx report/length.mjs`. The second input drops only `close`. The `describe` quantities in both plans give `length_centreline_mm: 3000`. Actual inspector values are `6000 mm` and `3000 mm`. Actual `diffPlans` summary is `Wall "w" 6000 mm → 3000 mm long`. Expected 3000 mm for both with no length change. [Language reference, lines 1166–1168](docs/language-reference.md#L1166) says “On a two-point wall it adds no segment, even when the wall is an arc.”

[geometry.ts](src/geometry.ts) `hasClosingSegment` and `segmentsOfWall` require more than two points for the return, as used by [quantities.ts](src/analyze/quantities.ts) `wallCentrelineLength`. [diff.ts](src/diff.ts) `wallOffset` and `wallLength`, and [inspect-data.ts](playground/src/inspect-data.ts) `detail`, use the flag alone. With `(0,0) arc (3000,0) radius 1500 cw close`, inspection shows 7712.39 instead of 1500π ≈ 4712.39 mm. The extra 3000 is the chord. **62/124** plans failed (31 straight and 31 curved with `close`, zero without). Each pair is one comparison of two distinct plans.

### A1 · P2 · A corner becomes a one-way neighbour

**New.** RM9.155, RM9.188 and RM9.456 concern work limits and omitted lists. No matching hunt finding. The room card and consumers of `describe().rooms[].adjacent` can disagree depending on which room the user selects.

```arch
plan "P" {room id=a polygon (0,0) (1000,1000) (0,1000) room id=b polygon (1000,1000) (2000,2000) (2000,1000)}
```

Run `node --import tsx report/adjacency.mjs`. Also checked with `npm run -s cli -- describe - --json` using this line on stdin. Actual adjacency arrays in room order were `[["b"],[]]`. The transform check returned `false` in both directions. Expected `[[],[]]`. Both coordinates of every point of a are at most 1000 and both coordinates of every point of b are at least 1000. The only common point is (1000,1000). [Analysis, lines 156–160](docs/analysis.md#L156) requires a “run of positive length” and excludes a shared corner.

In [polygon.ts](src/geometry/polygon.ts) `collinearOverlapLength` subtracts a projected endpoint from the diagonal's length. The residue is `2.2737367544323206e-13` mm. [rings-adjacent.ts](src/geometry/rings-adjacent.ts) `ringsAdjacent` accepts any positive result through [room-kinds.ts](src/analyze/room-kinds.ts) `roomsAdjacent`. [transform-check.ts](src/cli/transform-check.ts) `sharedStretch` and `shareEdge` require more than 0.001 mm. That tolerance differs by design. These inputs have exactly zero overlap under either definition. **24/81** triangle plans failed. All **81** rectangular edge and corner controls agreed across the rectangle, polygon and transform checks.

### A2 · P2 · Two tangent circles are listed as mutual neighbours

**New.** RM9.741 covers arc intersections within a room and net perimeter, RM9.824 covers net area. No matching hunt finding. Both room cards report an edge neighbour where a shared wall cannot be placed.

```arch
plan "P" {room id=a circle at (0,0) radius 1000 room id=b circle at (1200,1600) radius 1000}
```

Run `node --import tsx report/adjacency.mjs` or pipe the line into `npm run -s cli -- describe - --json`. Actual arrays were `[["b"],["a"]]`, transform's `shareEdge` returned `false`. Expected `[[],[]]`. The centres are 2000 mm apart by the 3–4–5 triangle, exactly the sum of the radii. There is one point of contact. [Analysis, lines 211–217](docs/analysis.md#L211) says “a circular room reports no adjacent rooms even when it is tangent to one.”

[room-ring.ts](src/geometry/room-ring.ts) `ringOfCircle` supplies 48 chords. Opposite chords can be parallel and overlap in projection within the default 200 mm in [rooms.ts](src/analyze/rooms.ts). The same `roomsAdjacent` → `ringsAdjacent` path as A1 accepts that artificial run. Here the error survives a positive projected-length threshold. The transform helper is a comparison on the same rings, not the authority on curves. **81/81** externally tangent pairs on the 3–4–5 direction failed.
### R1 · P3 · The 3D inspector and the opening schedule disagree by 0.01 mm

**New surface of a related rounding problem.** RM9.738 D1/D2 covered drawn dimensions and schedule widths. Hunt 34 K1 covered a dimension and DXF. Neither covers the playground inspector. Reading the same door from its preview and its printed schedule yields different specifications.

```arch
plan "P" {grid 0 wall id=w exterior thickness 100 {(0,0) (3000,0)} door on w at center width 900.005 schedule openings}
```

Run `node --import tsx report/inspect.mjs`. Actual `microns: 900005`, `schedule: '900.01'`, inspector `{ name: 'Width', value: '900 mm', origin: 'Plan' }`. Expected 900.01 mm at two decimals. Exactly 900005 µm is 90000.5 hundredths of a millimetre. [num-format.ts](src/num-format.ts) `roundHundredths` rounds half away from zero through `fmtMm` in [opening-schedule.ts](src/opening-schedule.ts) `openingRows`. [inspect-data.ts](playground/src/inspect-data.ts) `catalogue` → `detail` → `mm` calls `toFixed(2)` after dividing the 3D integer by 1000. The binary value is just below the tie. **31/61** mismatched (15 doors and 16 windows). The inspector data was generated through the real adapter and mesh without a browser.
