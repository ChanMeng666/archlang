# Geometry audit

Tested origin/main `f405442b7e857c0c6115d27964a78286b5cf5f1a` on Linux with Node 24.22.3 and npm 11.19.1. Only this report and its reproducers are in scope.

## Reproduce

```sh
npm ci
npm run build
node report/run.mjs
```

Run from the repository root. Each case name below also works with `node report/run.mjs NAME`. Add `--source` to print its complete input. The harness prints mismatches and a summary. It counts each distinct source once, even when several observations fail. It throws on duplicate sources. Minimal cases are fixed. All distances are in mm, areas in m². The reference in [report/reference.mjs](report/reference.mjs) uses no ArchLang geometry.

## Results and deduplication

**150 distinct plans, 14 affected.** This is the reproducible corpus, excluding exploratory edits and repeat runs. The 120 seeded plans passed. Of the 30 named plans, 11 exhibit six distinct defects, one exposes a documentation conflict and two reproduce an existing card. The other 16 comprise 13 passing controls, two documented limits and one unconfirmed case. These deliberately selected cases do not estimate prevalence.

Checked [the roadmap](docs/plans/product-roadmap/cards.md) first. The thick-wall case repeats RM9.691 and is reported separately. The seven remaining groups are ordered by impact. High means an invalid measured floor, incorrect swing or collision result, or lost access. Medium covers a wrong assignment, a precise measurement boundary or a misleading documented rule.

| Severity | Group | Affected plans | Roadmap disposition |
|---|---|---:|---|
| High | R1 · Room validation | 3 | No matching card |
| High | D1 · Directed door swing | 2 | Archived backlog P.2 still reproducible |
| High | F1 · Parallel jambs and furniture | 2 | Additional lint case for RM9.630 |
| Medium | W1 · Window behind another arc | 1 | Related to RM9.705, different fallback |
| Medium | A1 · Area ties | 2 | Residual cases after RM9.651 |
| Medium | P1 · Net perimeter | 1 | Distinct from RM9.273 ring omissions |
| Medium | C1 · Two-point close | 1 | Reference conflicts with RM9.495 semantics |
| High, duplicate | K1 · Thick wall | 2 | RM9.691 |

The final line from `node report/run.mjs` was

```json
{"plans":150,"failed":14,"counts":{"ring":3,"turn":2,"jamb":2,"close":1,"perimeter-gap":1,"bay":1,"tie":2,"RM9.691":2},"sampledMaxMM":{"station":0,"windowEdge":0,"swing":0.002,"leader":0}}
```

Here `failed` counts plans disagreeing with the reference. The runner exits successfully after collecting the observations. `sampledMaxMM` covers the seeded controls and the mixed run, with the maximum over measured fields only.

### Seeded coverage

[report/sweep.mjs](report/sweep.mjs) starts a 32-bit linear congruential generator at 27. The following 120 plans passed the listed checks. Append an index from 0 through 23 to any prefix, for example `node report/run.mjs bow-3 --source`.

| Family | Plans | Reference |
|---|---:|---|
| `slant-` | 24 | Rotated rectangles on a 3–4–5 frame. Offset all four edges by half thickness, compare both areas and perimeters, wall length, clear and outside spans |
| `circle-`, `ring-` | 48 | Whole circles, both directions, as a circle room or a pair of semicircular edges. Concentric inner wall face. Check radius leaders and, for circles, diameter |
| `half-` | 24 | Half-disc rooms with just the curved edge walled. The net straight edge is the inner diameter. Check radius leaders |
| `bow-` | 24 | Shallow walls and matching rooms, R = 120000, 1000000, 12000000 and 33000000, including sweeps below 0.0003 radians. Inset only the curved side, retain both radial end faces |

Each curved case uses 65536 straight intervals per run. Compare gross and net shoelace areas and polygonal lengths to `describe` and its `quantities` at the printed precision. Walk cumulative distances to locate both openings. Test floor membership one thickness either side by even-odd crossings. Compare the assigned rooms, resolved centres and radial window edges on both faces. Check dimension lengths, text and radius tips. For the door, intersect the polyline with parallel jambs, rotate each leaf numerically and compare 1025 positions against the compiler Scene. There are 32 each of left-hinged, right-hinged and double doors. Rounded to 0.001, the largest deviations were 0 for centres, window edges and radius tips, and 0.002 for swings (tolerance 0.05).

### Mixed run control

[Mixed wall](report/mixed.arch), `node report/run.mjs mixed`, tests cumulative length. The last straight side leans inward by 1 over 3000, a turn of about 0.019° from the semicircle's tangent. The door is 5000 from the start, the window at 50% of the closed run. Both the sampled and resolved centres round to (−2357.662,−1855.109) and (2524.143,−1621.328). Both openings serve r. The independent inward offset clips the 2900 arc against the inclined face. Areas are 32.14 and 30.03, perimeters 21424 and 20710, all matching the output.

## Findings

### High · R1 · A curved room can pass validation with two crossings, or fail with none

**Roadmap** — No matching card in [cards.md](docs/plans/product-roadmap/cards.md). RM9.607 concerns overlap between rooms. All three cases below have one room. They share the same substitution of inscribed chords for the boundary during validation.

| Minimal input | Command | Actual | Expected |
|---|---|---|---|
| [cross.arch](report/cross.arch) | `node report/run.mjs cross` | No error, area 250.08, perimeter 151659 | `E_ROOM_POLY_SELF_INTERSECT`, two crossings |
| [simple.arch](report/simple.arch) | `node report/run.mjs simple` | `E_ROOM_POLY_SELF_INTERSECT` | Valid, 229.92 and 119317 |
| [shallow.arch](report/shallow.arch) | `node report/run.mjs shallow` | `E_ROOM_POLY_DEGENERATE`, two effective vertices | Valid, 0.18 and 12028 |

CLI cross-checks used `npm run -s cli -- describe report/cross.arch --facts quantities --json` and `npm run -s cli -- describe report/shallow.arch --json` (also `simple.arch`). The first publishes an invalid floor as a measurement.

**Basis.** [Language reference, lines 2022–23 and 2065–66](docs/language-reference.md#L2022) says “a ring with an arc needs only two vertices (a segment of a circle)” and “An arc that bulges across another edge is [`E_ROOM_POLY_SELF_INTERSECT`](docs/error-codes.md).” The chordal exceptions on lines 2054–59 cover grids, adjacency, containment and overlap. In the first two cases (1300,−19920) lies inside the 20000 circle, between its edge and the inscribed chord. In `cross` each leg from that point to y = −24000 crosses the arc. In `simple` both legs to the diameter endpoints stay in the disc by convexity. In `shallow` the 6013.32 chord has roughly 45.21 sag, with no internal multiple of 7.5° on the arc. [topology.mjs](report/topology.mjs) counts proper intersections and sums shoelace area and lengths at 32768 and 65536 subdivisions. Crossings agree, areas differ by under 0.00001 and perimeters by under 0.001.

**Trace.** [src/elements/room.ts](src/elements/room.ts#L1232) `resolvePolygon` passes `resolveRingArcs`'s tessellation to `effectiveVertices` and `polygonSelfIntersects`. [src/geometry/room-ring.ts](src/geometry/room-ring.ts#L149) `ringArcIndices`, `ringArcPoints` and `ringOfEdges` can reduce an entire edge to its chord. The downstream area uses the true arc.

### High · D1 · A door swings away from its named rectangular room

**Roadmap** — No matching card. RM9.630 covers jamb geometry, RM9.691 covers the reach of room attribution at thick walls. Here the wall is 200 thick and `between` is correct. [Backlog P.2](docs/backlog.md#L991) separately records this exact topic as closed by W5a. This case still reproduces on main.

| Minimal input | Command | Actual | Expected |
|---|---|---|---|
| [turn.arch](report/turn.arch) | `node report/run.mjs turn` | `between=["exterior","r"]`, open tip (2173.214,−400), no warning | (3773.214,−400), opposite sweep |
| [chair.arch](report/chair.arch) | `node dist/cli.js lint report/chair.arch --json` | `W_DOORWAY_BLOCKED ×1` | Also `W_SWING_OBSTRUCTED ×1` |

[turn-poly.arch](report/turn-poly.arch) and [chair-poly.arch](report/chair-poly.arch) use the identical rectangle expressed as four vertices. `node report/run.mjs turn-poly` and `node dist/cli.js lint report/chair-poly.arch --json` give the expected tip and both warnings respectively. `node dist/cli.js lint report/turn.arch --json` reports “no warnings”.

**Basis.** [Language reference, line 2323](docs/language-reference.md#L2323) says “`swing into <room>` picks `in`/`out` so the leaf opens toward that room's side of the host wall.” The major arc has centre (0,0). At (3000,0) travel is down. Of (2800,0) and (3200,0) only the latter is in the room. The parallel jambs are at y = ±400, so hinge x = √(3000² − 400²) = 2973.214. The tip must advance 800 towards +x. [turns.mjs](report/turns.mjs) compares 1025 points on the drawn quarter-circle to that construction. Maximum error is 1600. A dense sector contains the chair centre (3350,−150).

**Trace.** [src/elements/door.ts](src/elements/door.ts#L123) `swingInto` uses the normal to the entire chord and the box centre for rectangles. The polygon branch calls `wallFaceProbes` along the local normal. [src/geometry.ts](src/geometry.ts#L154) `doorSwing` and `doorLeaves` carry the chosen side into rendering and [src/lint/rules/doors.ts](src/lint/rules/doors.ts#L90).

### High · F1 · Furniture collisions use a radial cut at a parallel door

**Roadmap** — Related to [RM9.630](docs/plans/product-roadmap/cards.md#rm9-630) (parallel jambs, done). Its acceptance criteria cover the cut, leaf and schedule. These two lint misclassifications on one uninterrupted arc are additional evidence outside that list. No joint or adjacent segment is involved.

| Minimal input | Command | Actual wall collision | Expected |
|---|---|---|---|
| [in-wall.arch](report/in-wall.arch) | `node report/run.mjs in-wall` | None. `node dist/cli.js lint report/in-wall.arch --json` gives “no warnings” | `W_FURNITURE_WALL_COLLISION` for 4200 mm² of solid |
| [in-cut.arch](report/in-cut.arch) | `node report/run.mjs in-cut` | “Furniture \"box\" penetrates an exterior wall — 224 mm into its 600 mm thickness.” | No wall collision, zero solid overlap. Doorway and swing warnings are appropriate |

**Basis.** [Language reference, lines 2145–48](docs/language-reference.md#L2145) specifies “parallel jambs square to the wall at its centre, exactly `width` apart on both faces.” Both drawn cut paths have jambs at x = ±600. [solids.mjs](report/solids.mjs) integrates 16384 vertical slices through each footprint against 1200 ≤ radius ≤ 1800, y ≥ 0, excluding |x| < 600. The 70 × 60 box at (620,1600) lies completely in solid wall and spans over 80 radially, above the 30 slack in [src/lint/measure.ts](src/lint/measure.ts#L45). `node report/run.mjs no-cut` on [the same box without a door](report/no-cut.arch) reports 82 mm. The other footprint ends at x = 580, inside the cut throughout.

**Trace.** [src/lint/rules/furniture.ts](src/lint/rules/furniture.ts#L593) `furnitureWallCollision` calls [wallIntrusionDepth → arcIntrusionDepth](src/geometry/wall-intrusion.ts#L155). [arcOpeningVoid](src/geometry/arc-opening.ts#L15) returns one angular interval using [jambHalf](src/geometry/arc.ts#L418) at radius 1500. The angle needed is asin(600/ρ) at **each** radius ρ. [The error catalogue](docs/error-codes.md#L5171) also says curved edges are never checked. The positive control and [existing test](test/furniture-lint.test.ts#L289) demonstrate otherwise.

### Medium · W1 · A second curved wall fails to block a bay window

**Roadmap** — Related symptom in [RM9.705](docs/plans/product-roadmap/cards.md#rm9-705). Its declaration-order and near-corner cases need other conditions. Here a single room is 3000 away from the window and the fallback path ignores a curved barrier. No thick wall (RM9.691) or competing room. Group with RM9.705 for triage.

[bay.arch](report/bay.arch), `node report/run.mjs bay`, returns `{"actual":"r","expected":null,"blocked":true}`. `node dist/cli.js describe report/bay.arch --json` assigns window v to r. `node report/run.mjs bay-line` returns null with a [straight barrier](report/bay-line.arch) through the same crossing. `node report/run.mjs bay-open` returns r with [no barrier](report/bay-open.arch).

**Basis.** [Analysis, line 97](docs/analysis.md#L97) attributes a bay window from the inward probe “unless a wall stands on or across the chord there.” [arcWindowRoom's contract](src/analyze/connector-facts.ts#L33) also excludes a wall “crossing the way in”. The window centre is (3000,−3000), its inward normal points down to the room's top edge at y = 0. The inner arc has centre (3000,4000) and radius 5000. Its solid spans y = −1100 to −900 on that normal, 2000 from the opening centre to the blocking centreline. [extra.mjs](report/extra.mjs) samples that path up to y = 200.

**Trace.** [src/describe/openings.ts](src/describe/openings.ts#L76) `windowSummaries` falls back to [src/analyze/connector-facts.ts](src/analyze/connector-facts.ts#L46) `arcWindowRoom`. Its endpoint distance test covers both wall types, but `segmentsCross` is gated on `!g.arc`. This finding concerns attribution. No assertion about a daylight warning is needed.

### Medium · A1 · Exact area rounding ties change when the room moves

**Roadmap** — Related to [RM9.634](docs/plans/product-roadmap/cards.md#rm9-634), [RM9.651](docs/plans/product-roadmap/cards.md#rm9-651) and [RM9.667](docs/plans/product-roadmap/cards.md#rm9-667), all done. These are residual errors **before** the single rounding step, without multiple rooms, overlap or a second rounding. Grouped as one translation defect with two numerical paths.

| Minimal input | Command | Actual gross / net | Expected gross / net |
|---|---|---|---|
| [triangle.arch](report/triangle.arch) | `node report/run.mjs triangle` | 4.80 / 3.67 | 4.80 / 3.68 |
| [decimal.arch](report/decimal.arch) | `node report/run.mjs decimal` | 15.00 / 15.00 | 15.01 / 15.01 |

In both cases `quantities.rooms[0].area_net_m2` and `totals.net_floor_area_m2` repeat the lower value. `node report/run.mjs triangle-moved` and `node report/run.mjs decimal-origin` give the expected figures after [moving the first by (100,100)](report/triangle-moved.arch) or [the second by (0,−10000)](report/decimal-origin.arch).

**Basis.** [Analysis, lines 85–86](docs/analysis.md#L85), [RM-D463](docs/plans/product-roadmap/rulings.md#rm-d463) and [roundArea](src/num-format.ts#L71) require rounding square mm directly to hundredths of m², positive ties up. In the first room 12x + 5y = 24000 moves inward 100 to 12x + 5y = 22700. Intersect with x = 100 and y = 100. The resulting legs give 1750 × 4200 / 2 = 3675000 mm². The second triangle gives 12500 × 24008 / 20 = 15005000 mm² with no wall. [extra.mjs](report/extra.mjs) checks both with integer arithmetic.

**Trace.** `node dist/cli.js describe report/triangle.arch --facts quantities --json` gives x = 1849.9999999999998 for the corner at 1850. [src/analyze/net-area.ts](src/analyze/net-area.ts#L781) `netAreaDetail` and `regionBoundary` integrate the offset geometry. The bare polygon goes through [polygonSignedArea2 → shoelace](src/geometry/polygon.ts#L49), where subtracting 10000 from 12400.8 already falls below 2400.8. Both reach [src/num-format.ts](src/num-format.ts#L71) `roundArea` below a tie.

### Medium · P1 · Two distinct circular boundaries contribute only one circumference

**Roadmap** — Related to [RM9.273](docs/plans/product-roadmap/cards.md#rm9-273) (ring assembly and omissions) and [RM9.664](docs/plans/product-roadmap/cards.md#rm9-664) (fixed probes). The scalar perimeter being wrong before ring assembly is distinct. The 0.01 gap is 100 times the current 0.0001 probe. This is an extreme precision case.

[gap.arch](report/gap.arch) with `node report/run.mjs gap` and `node dist/cli.js describe report/gap.arch --facts quantities --json` gives net area **24.63**, net perimeter **36443**, `net_floor_rings_omitted="inconsistent"`. Expected **24.63** and **55292**. `node report/run.mjs gap-circle` on [the same room as a circle](report/gap-circle.arch) returns 55292. `node report/run.mjs gap-wide` on [a 0.02 gap](report/gap-wide.arch) also agrees with its reference.

**Basis.** [Analysis, lines 1525–28](docs/analysis.md#L1525) says “a wall standing free on the floor adds its outline.” The two faces at radii 2800 and 3000 both lie strictly inside radius 3000.01. The floor is a disc and an outer annulus. [gaps.mjs](report/gaps.mjs) sums three dense lengths, agreeing with 2π(2800 + 3000 + 3000.01). Even collapsing the gap to zero would leave only the 2800 circle and give 17593. The documented 0.015 endpoint rule permits an omitted ring list. It does not explain reporting a perimeter for only one side of the narrow annulus.

**Trace.** [roomNetPerimeter](src/analyze/quantities.ts#L216) calls [regionBoundary](src/analyze/net-area.ts#L681) without its net-area options. The non-adaptive branch keys arcs by the interned endpoints and midpoint alone. [PointInterner.get](src/geometry/band.ts#L264) snaps the two similarly split semicircles together. A single full-circle room has different keys. The area path additionally checks `sameInterval`.

### Medium · C1 · Two-point arc with `close` loses the diameter promised by the reference

**Roadmap** — [RM9.486](docs/plans/product-roadmap/cards.md#rm9-486) and [RM9.495](docs/plans/product-roadmap/cards.md#rm9-495) deliberately treat two-point walls as open for other consumers. Counted as one confirmed **documentation conflict**. Whether to change the geometry remains undecided.

[close.arch](report/close.arch) with `node report/run.mjs close` gives `[9425,13.21,14911]` for wall run, room net area and net perimeter. Verified by `node dist/cli.js describe report/close.arch --facts quantities --json`. The public rule predicts `[15425,12.63,14707]`, which `node report/run.mjs return` gives for [an explicit return](report/return.arch).

**Basis.** [Language reference, lines 1120–21](docs/language-reference.md#L1120) allows two points and says “`close` connects the last point back to the first”. [Analysis, line 1508](docs/analysis.md#L1508) counts the closing segment. Here a 6000 return along the diameter covers different floor than the arc. The net floor inside a 200 wall is the radius-2900 disc clipped at y = 100. [solids.mjs](report/solids.mjs) integrates the retained arc and closing chord. With no return the disc instead stops at y = 0.

**Trace.** [src/geometry.ts](src/geometry.ts#L358) `hasClosingSegment` requires more than two points. `segmentsOfWall` therefore drops the return for [wallCentrelineLength](src/analyze/quantities.ts#L140) and [wallBand](src/geometry/band.ts#L775). This explains the three readings together.

## Confirmed duplicate, excluded from new findings

### High · K1 · Thick arc loses the only entrance — RM9.691

[thick-410.arch](report/thick-410.arch) and [thick-720.arch](report/thick-720.arch), `node report/run.mjs thick-410` and `node report/run.mjs thick-720`, both give `between=["exterior"]`, `W_ROOM_DISCONNECTED` and `W_NO_ENTRANCE`. Expected `["exterior","r"]` and neither warning. The window remains assigned to r. [thick-200.arch](report/thick-200.arch) and [thick-400.arch](report/thick-400.arch) give the expected connection. Direct duplicate of [RM9.691](docs/plans/product-roadmap/cards.md#rm9-691), including its inner-face convention.

[limits.mjs](report/limits.mjs) probes at radii 3000 ± t, on either side of the wall. Only the inner point is inside radius 3000 − t/2. All openings lie on cardinal axes, where the 48-gon has exact vertices. [connectorConnection](src/analyze/connectors.ts#L384) requires the ordinary door's centre to touch the room, using the same tolerance at every thickness. [faceConnection](src/analyze/connectors.ts#L256) discards the valid face when that test fails. The gaps to the centreline at 410 and 720 are 205 and 360.

## Documented limits

### Documented limit · Declared furniture clearance

[strip.arch](report/strip.arch), `node report/run.mjs strip`, gives `{"declared":900,"measured":900}` and no warnings. The dense inner semicircle gives 456.589 of free space, approaching √(2900² − 500²) − 2400 = 456.571. [ADR 0029 §4](docs/adr/0029-furniture-relations.md#L181) explicitly says “an arc segment is not measured in this work”. [src/furniture-relation.ts](src/furniture-relation.ts#L126) `wallBody` returns null and `wallBoxes` skips it in `readStrip`. RM9.376 and RM9.377 cover appliances and columns. This is a scope caveat for the general wording in [analysis.md](docs/analysis.md#L102). Excluded from failure counts.

### Documented limit · 48 sides at large radius

[large.arch](report/large.arch), `node report/run.mjs large`, gives `between=["exterior"]`, `window=null`, `W_SWING_ROOM_NOT_ADJACENT` and tip radius 100899.991. At R = 100000 both one-thickness-inward probes are on the true floor and outside the 48-gon. The dense reference would connect r, assign its window and swing inward. [Language reference, lines 2185–87](docs/language-reference.md#L2185) explicitly makes door attribution chordal. [pointOnRoomEdge](src/analyze/rooms.ts#L69), [arcWindowRoom](src/analyze/connector-facts.ts#L46) and [swingInto](src/elements/door.ts#L123) read that polygon. Different from RM9.691 because this wall is 100 thick and its room follows the centreline. Excluded from failure counts.

## Unconfirmed, excluded from counts of affected plans

**Low if actionable · Radial face dimensions.** [radial.arch](report/radial.arch), `node report/run.mjs radial`, prints 6000 for both `clear` and `faces`, with two `W_DIM_NO_WALL` warnings. The diameter at the two faces of a 200 wall is 5800 and 6200 respectively, also measured by [limits.mjs](report/limits.mjs). At each endpoint the local tangent is perpendicular to the dimension. [Language reference, lines 2928–32](docs/language-reference.md#L2928) refers to a perpendicular segment and does not explicitly include tangents. [dim resolution](src/elements/dim.ts#L303) calls [projectToWallFace](src/geometry.ts#L819), which deliberately skips arcs. No matching card found. RM9.367 concerns duplicate leaders. This is a possible clarification to the reference, with no established requirement for projection onto a curve.

## Local verification

`npm ci` and `npm run build` succeeded. `docker-init -s -- npm run check:quick` passed Biome, generated-file drift and the five guard files. The only failure in the remaining eight files was a 5000 ms timeout in [test/taste-digests.test.ts:5138](test/taste-digests.test.ts#L5138), “recovers all three courtyard-family digests by removing only the R3, R14 and R38 inference note”. The isolated rerun `npx vitest run test/taste-digests.test.ts --poolOptions.forks.maxForks=1` passed all 825 tests, including that one in 3345 ms. No timeout or test was changed. The mixed control was added after quick-check selection. The final 150-plan run and `node_modules/.bin/biome check report` included it.
