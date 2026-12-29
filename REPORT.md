# Access, walking widths and egress

Read-only audit of `origin/main` at `f405442b7e857c0c6115d27964a78286b5cf5f1a`. All measurements are in mm. These are results about the compiler's model. They do not establish safety or code compliance.

## Deduplication

I checked [cards.md](docs/plans/product-roadmap/cards.md) before ranking and grouped downstream symptoms under the earliest wrong result. **Six runtime issues have no exact match.** One more reproduces [RM9.691](docs/plans/product-roadmap/cards.md#rm9-691). A documentation contradiction and an unresolved width reading are listed separately. P1 changes route availability, P2 changes a width or its warning, and P3 affects the guide. Each linked `.arch` is an original reduced input.

| Severity | Finding | Nearest card | Example from the seeded run |
| --- | --- | --- | --- |
| P1 | Gate leads into water | RM1.3e, RM9.613 | `gate/1` |
| P1 | Walk starts behind a cabinet | RM9.519, RM9.553 | `threshold/1` |
| P1 | Covered water opens a fence | RM1.3e | `fence/10` |
| P1 | Balcony opening replaces the stair | RM1.3f, RM9.532 | `balcony/1` |
| P1 | Thick wall loses the room | **Duplicate RM9.691** | `thick/1` |
| P2 | Blocked width exceeds the opening | RM9.543, RM9.553 | `pinch/1` |
| P2 | Real slot reported as zero | RM9.553 | `pinch/0` |
| P3 | Contradictory balcony guidance | RM1.3f | Separate CLI check |

## Reproduction

Run `npm ci`, `npm run build`, then `node report/repro.mjs` from the repository root. For each file the script runs the following commands and prints a JSON projection of actual fields. `codes` contains every lint code. Pass just the basename to replay one case.

```sh
name=gate # or any of the other linked basenames without .arch
node dist/cli.js describe report/"$name".arch --json --facts egress,clearances
node dist/cli.js lint report/"$name".arch --json
```

## Run totals

**1,000 distinct generated plans, 202 with confirmed runtime problems.** 162 hit a finding with no exact card and 40 hit RM9.691. Another five had an unconfirmed stair-width difference. The other 793 agreed on the tested fields. Count one plan once, even if multiple fields fail. Reduced CLI cases, exploratory edits and reruns are outside these totals. This is a targeted sample with deliberately injected boundary cases.

| Family | Plans | Confirmed | Unconfirmed only |
| --- | ---: | ---: | ---: |
| Random room networks | 160 | 0 | 0 |
| Stair-only upper floors | 96 | 0 | 5 |
| Exterior thresholds | 72 | 48 | 0 |
| Wall thickness | 84 | 40 | 0 |
| Cabinet gaps | 96 | 32 (16 cap, 16 zero) | 0 |
| Divided and shared yards | 128 | 0 | 0 |
| Fence gaps | 96 | 10 | 0 |
| Courtyard exits | 80 | 40 | 0 |
| Balcony pairs | 64 | 32 | 0 |
| Two stairs with optional return | 64 | 0 | 0 |
| Door directly over water or deck | 60 | 0 | 0 |
| **Total** | **1,000** | **202** | **5** |

## How the comparison works

Run `node report/hunt.mjs` after building. This run used Node 24.22.3 and npm 11.19.1. The seed is `0x25c0de`. Each family/index derives its own 32-bit linear congruential sequence, so `node report/hunt.mjs network/0` or `node report/hunt.mjs pinch/8` prints a single plan, the independent evidence, mismatches and diagnostic codes without replaying earlier cases. The end of the output separates all 207 discrepancies from the confirmed subset. Each family prints one example key per cause. The script refuses duplicate input strings and plans with error diagnostics. A discrepancy is printed as data. Check `confirmed`, `known` and `reviewOnly` in the summary. No generated plans are written. [hunt.mjs](report/hunt.mjs) calls the built public `describe` and `lint` APIs. [oracle.mjs](report/oracle.mjs) has no product imports. The reduced cases below use the built CLI.

- The generator records each connection before compilation. BFS from outside gives depth. Repeating it at decreasing width cutoffs finds the widest path and its limiting connectors. For egress, deleting each link or place on one shortest path and retesting reach gives the mandatory chain. Two edge-disjoint routes exist exactly when a path exists and no individual edge deletion breaks reachability in these undirected graphs. The script also walks the returned witnesses, checking their endpoints, lengths and shared edges.
- The independent four-neighbour raster uses 100 mm cells indoors. Wall bands are painted solid, openings cut at their actual positions, and cabinet footprints restrict diameter by twice the Euclidean distance to them. Each candidate width gets a fresh flood. In the network family corners contain only small cabinets, so reaching each room centre and reaching its floor give the same width. The pinch family also computes the unavoidable cross section directly. The confirmed comparisons avoid inferring millimetre accuracy from a coarse grid.
- The stair tests use a new source on the upper landing, with a separate flight edge in the whole-building egress graph. Only the upstairs raster starts on the landing. No outside door upstairs is fabricated. In the two-stair group the oracle first removes the upper storey to identify live arrival flights. It then checks reach in the full building, including a return down the other stair into an otherwise isolated room. The thickness family compares face and centreline placement to a hand-derived single edge.
- For yards, a second raster spans the space between the house and the outer fence or wall. The tests paint the last surface on top and apply the 600 loose-end rule. They flood independently from a rear door, query the other door and the far side, then construct separate access and egress graphs. A fence keeps arrivals out but still allows an egress destination. A courtyard gate must be crossed to exit. Outdoor walking distances are out of scope per [RM1.3e](docs/plans/product-roadmap/cards.md#rm1-3e). The doorstep group repeats the water and deck order check at the room threshold itself. The balcony set pairs each opening with a door at the same position.

## Confirmed findings

### P1 · A gate into water supplies the only exit

[gate.arch](report/gate.arch) · `node report/repro.mjs gate.arch`

```text
gate.arch {"exits":[{"door":"g","kind":"opening","room":"@d"}],"hops":2,"entrances":["d"],"codes":["W_FLOOR_UNASSIGNED"]}
```

The only proposed path is `a → d → courtyard → g → outside`. The entire 1000-wide gate opens onto water. Its exterior probe (2000, 6200) is 100 inside the pond, with no deck. [Analysis, lines 321 and 2217](docs/analysis.md#L2217) says “one onto ground no one walks on (`outdoor water`) leads nowhere.” Expect `exits: []`, `hops: null`, `no_route: "no-way-out"` and `g` skipped as `onto-unwalkable-ground`. Removing the pond or covering it with a later deck also gives two hops. Only the bare water should break the route. This finding scores egress only.

In `src/analyze/access-graph.ts`, `unwalkableGroundAt` uses `outwardProbe` (`src/analyze/connectors.ts`), which needs a room on one side. Neither side of a gate has a room. In `src/analyze/egress-walk.ts`, `egressWalk` → `read` does probe both faces, but `openAir` returns outside for an unbounded face without rejecting water on this storey.

**Card check.** No exact match. RM1.3e concerns street access and barriers. RM9.613 concerns courtyard entrances. Neither addresses a gate with a wet exit face in egress.

### P1 · The walk starts behind a cabinet that seals the entrance

[cabinet.arch](report/cabinet.arch) · `node report/repro.mjs cabinet.arch`

```text
cabinet.arch {"walk":{"roomId":"a","walkDistanceMm":500,"bottleneckClearWidthMm":940,"detourRatio":1},"blocked_by":{"id":"f","clear_mm":0},"codes":["W_DOORWAY_BLOCKED"]}
```

The door spans x = 1500–2500. Cabinet `f` spans 1000–3000 and ends at y = 2900, the inner wall face. Even a point cannot pass. With `f` removed the CLI's 940 width is physically possible and lint is clear. Expect a one-hop door graph at 940, but no walk, `blocked` with `widestWayInMm: 0` and `W_PATH_TOO_NARROW` alongside the correct local warning. [Analysis, lines 455–462](docs/analysis.md#L455) says “A room the grid cannot reach at all is simply **absent** from `rooms[]`.” [W_PATH_TOO_NARROW](docs/error-codes.md#w_path_too_narrow) includes “when there is no gap at all.”

`src/analyze/nav-grid.ts` → `buildNav` calls `seedCells` for the exterior door without the eroded-floor mask. `walkInward` crosses the obstacle to the next free cell and `buildNav` stamps 940 there. `computeCirculation` in `src/analyze/circulation.ts` and `pathTooNarrow` in `src/lint/rules/circulation-facts.ts` consume that start.

**Card check.** No exact match. RM9.519 covers paired leaves, RM9.553 covers repair text and AF101 explains how to read a route. Here a single door's seed bypasses an entire obstacle.

### P1 · Hidden water opens a 400 mm fence gap

[gap.arch](report/gap.arch) · `node report/repro.mjs gap.arch`

```text
gap.arch {"entrances":["d"],"edge":{"doorId":"d","kind":"door","between":["exterior","a"],"nominalWidth":1000,"estimatedClearWidth":940,"hostCategory":"exterior","hostWallId":"w","exterior":true,"ambiguous":false},"room":{"id":"a","depthFromEntrance":1,"reachable":true,"bottleneckClearWidth":940},"codes":[]}
```

The street is north. The only break in the south enclosure is 2200 − 1800 = 400 at y = 6000. Both ends are loose. A later deck covers the entire pond with 200 to spare on every side. [Language reference, lines 3952–3962](docs/language-reference.md#L3952) says “A narrower gap there is closed” below 600. Expect `closedGround: "y"`, `exterior: false`, `entrances: []`, unreachable `a` with null depth and width, `circulation: null` and `W_NO_ENTRANCE`. Deleting just the hidden pond gives precisely that. Moving the fence ends out to 1700 and 2300 leaves a genuine 600 gap, which does admit `d`. The fenced yard remains a valid one-hop egress destination per [analysis, line 2186](docs/analysis.md#L2186).

`src/analyze/ground-walk.ts` → `closedRegions` includes every water edge in `stops` before visibility is tested. Both endpoints appear to stand on the invisible edge. The `stands` filter discards the other end across the gap. The later `topmost` pass cannot restore the missing barrier. `connectorEdges` in `src/analyze/access-graph.ts` then treats `d` as an entrance.

**Card check.** No exact match. RM1.3e implemented fences and street access. Its remaining outdoor walking graph is unnecessary to decide this gap. RM9.613 applies when no street is drawn.

### P1 · A cased opening onto an isolated balcony replaces the stair as the arrival

[slab.arch](report/slab.arch) · `node report/repro.mjs slab.arch` · matched pair `node report/hunt.mjs balcony/0` and `node report/hunt.mjs balcony/1`

```text
slab.arch {"rooms":[{"id":"b","depthFromEntrance":1,"reachable":true,"bottleneckClearWidth":null},{"id":"c","depthFromEntrance":1,"reachable":true,"bottleneckClearWidth":1000}],"entranceId":"q","hops":null,"codes":["W_BALCONY_NO_DOOR"]}
```

On level 2 the stair ends in `b`. A solid wall at x = 4000 runs across the full floor. The only other edge is `c — q — v`, an isolated balcony. The outward probe (6000,−200) is on `v`. The two connected components are disjoint. Expect arrival `s`, width 1000 for `b`, unreachable `c` with null depth and width, and `W_ROOM_UNREACHABLE`. Egress already gives `c` no path. Keep the exterior connector listed on the storey. Changing only `opening` to `door` restores these readings. [Analysis, lines 859–860](docs/analysis.md#L859) defines grounding by a way in from the ground and [lines 955–964](docs/analysis.md#L955) say “Its doors onto a balcony start no walk”. The project's independent treatment in [criteria.ts, line 2082](src/taste/criteria.ts#L2082) is explicit about a cased opening as well.

`src/analyze/storey-walk.ts` → `storeyGrounded` builds a graph with openings but passes only doors to `levelIsGrounded`. A missing lookup passes the `!d` branch. `slabNodes` also limits openings to decks. This changes the arrival inputs to `summarizeStorey` in `src/describe.ts` and `reachability.check` in `src/lint/rules/reachability.ts`.

**Card check.** No exact match. RM1.3f addresses sharing the walking graph. RM9.532 concerns roof decks. This is a cased opening on a standalone balcony.

### P1 · Door on a thick wall loses the only room (existing RM9.691)

[thick.arch](report/thick.arch) · `node report/repro.mjs thick.arch`

```text
thick.arch {"entrances":[],"between":["exterior",""],"exits":[{"door":"d","kind":"door","door_kind":"hinged","room":"@d"}],"hops":null,"codes":["W_ROOM_DISCONNECTED","W_NO_ENTRANCE"]}
```

The 600 wall has its inside face 300 from the centreline. The room begins exactly there. The inward probe (2000,600) is in `a`. The opening spans 1500–2500 and is the only way out. Expect `d` to join outside and `a`, depth and egress hops 1, clear width 1000 − 60 = 940, and neither warning. Egress creates an exit from an apparent courtyard `@d` instead. Extending just the room to the wall centrelines gives one hop, 940 and no warnings.

`src/analyze/connectors.ts` → `connectorConnection` and `src/lint/rules/per-room.ts` → `hasWayIn` miss the inner face beyond 200. `noEntrance.check` in `src/lint/rules/entrance.ts` consumes the graph and `egressWalk` reads the orphaned door as a gate.

**Card check.** Exact duplicate of [RM9.691](docs/plans/product-roadmap/cards.md#rm9-691), including its requested inside-face versus centreline control. The fictitious courtyard is an additional symptom.

### P2 · The reported blocked width exceeds a mandatory opening

[cap.arch](report/cap.arch) · `node report/repro.mjs cap.arch`

```text
cap.arch {"graph":200,"blocked":[{"roomId":"b","widestWayInMm":400}],"message":"The walk from the entrance to the room on the right of the plan squeezes to 400 mm and stops there — no way in is wider, so no route reaches the room (300 mm below the 700 mm minimum).","codes":["W_PATH_TOO_NARROW"]}
```

Every route into `b` passes through `e` at (6000,2500). The cabinet gap is 2800 − 2200 = 600. The full-width path has capacities 1140, 600 and 200. A 200 mm body fits centrally. Anything wider fails at `e`. Expect 200, shortfall 500. Removing both cabinets makes the measured walk to `b` read 200. Adding furniture should never raise the reported capacity of the same compulsory opening. [ADR 0008](docs/adr/0008-circulation-as-facts.md#L283) states “no walk or key route is wider than the widest door path it must take.” [Analysis, line 318](docs/analysis.md#L318) gives a leafless opening its full width.

`src/analyze/circulation.ts` → `computeCirculation` → `measureWaysIn` checks free-cell reach at smaller radii via `reachableFromAny` (`src/analyze/nav-reach.ts`). That check does not bound the diameter by the widths of the traversed connectors. `pathTooNarrow.check` in `src/lint/rules/circulation-facts.ts` quotes the first successful diameter.

**Card check.** No exact match. RM9.543 concerns runs after demolition. RM9.553 addresses wording about widening a door. The incorrect numeric result occurs with an ordinary cased opening.

### P2 · A visible 200 mm slot is called completely sealed

[zero.arch](report/zero.arch) · `node report/repro.mjs zero.arch`

```text
zero.arch {"graph":940,"blocked":[{"roomId":"b","widestWayInMm":0}],"message":"The walk from the entrance to the room on the right of the plan is blocked: furniture and its clearances leave no gap at all (0 mm against the 700 mm minimum).","codes":["W_PATH_TOO_NARROW"]}
```

The cabinets end at y = 2400 and start at 2600 over x = 2400–3600. Both y = 2450 and 2550 are clear rows for a point on the product's own 100 grid. A 50 mm diameter disk clears the entire row at 2450 with 25 to spare. The geometric bottleneck is 200. Expect the warning to remain and acknowledge a nonzero gap. [W_PATH_TOO_NARROW](docs/error-codes.md#w_path_too_narrow) “calls the walk blocked only when there is no gap at all.” [BlockedRoom](src/analyze/circulation.ts#L235) explicitly reserves zero for failure even for a point.

`src/analyze/circulation.ts` → `measureWaysIn` stops at radius 50. In `src/analyze/nav-grid.ts` → `buildGrid`, distance equal to the radius fails. Both rows therefore fail the last trial, and no point trial runs. `pathTooNarrow.check` in `src/lint/rules/circulation-facts.ts` interprets that as a seal.

**Card check.** No exact match. RM9.553 deals with the proposed remedy. This is a lower-bound classification error independent of connector caps.

### P3 · The reachability guide gives two answers for separate balconies

[balconies.arch](report/balconies.arch) · `node report/repro.mjs balconies.arch`

```text
balconies.arch {"room":{"id":"c","depthFromEntrance":null,"reachable":false,"bottleneckClearWidth":null},"hops":null,"codes":["W_ROOM_UNREACHABLE"]}
```

[Analysis, lines 891–894](docs/analysis.md#L891) says “The storey's balconies are read as one outside” and says the second room counts as reached. [Lines 959–963](docs/analysis.md#L959) say “a room whose only door opens onto one balcony is not reached by stepping out onto another.” The latter matches both the CLI and the drawing. The first slab ends at x = 3000 and the second starts at 5000. No step spans the 2000 gap. Expect the earlier passage to describe separate components. Here both connectors are doors and the runtime result is correct.

`src/analyze/storey-walk.ts` → `outdoorSlabs`, `separateBalconies`, `storeyWalkDigraph` and `src/lint/rules/reachability.ts` → `reachability.check` distinguish the slabs.

**Card check.** No separate documentation card found. RM1.3f concerns implementation drift. The separate-slab behaviour is already covered by [shaft-circulation.test.ts](test/shaft-circulation.test.ts#L701).

## Unconfirmed · Stair landing width (provisional P2)

[landing.arch](report/landing.arch) · `node report/repro.mjs landing.arch` · `node report/hunt.mjs stairs/9`

```text
landing.arch {"room":{"id":"c","depthFromEntrance":2,"reachable":true,"bottleneckClearWidth":1040},"walk":{"roomId":"c","walkDistanceMm":12100,"bottleneckClearWidthMm":900,"detourRatio":2.16},"codes":["W_PATH_TOO_NARROW"]}
```

The 1200 flight, 1500 clear landing ahead, 2300 beside it and 1100 − 60 = 1040 at `e` allow 1040 geometrically. The independent raster also finds 1040. The warning is downstairs for the 640 front door. Upstairs `buildNav` seeds the landing at 1200, but the first step away from the seed row is two cells from the stair footprint. `buildGrid` and `centreFreedomToClearWidth` in `src/analyze/nav-grid.ts` give (2 × 2 − 1) × 100 + 600 = 900 there. This may be the specified coarse clearance model ([analysis, lines 455–475](docs/analysis.md#L455)). No false reachability or warning demonstrated. Excluded from confirmed counts.

All five cases differ only on the walk width of upper room `c`. The door graph agrees. Replay with `node report/hunt.mjs stairs/<index>`.

| Index | Flight | Clear door | Independent minimum | Reported walk |
| ---: | ---: | ---: | ---: | ---: |
| 9 | 1200 | 1040 | 1040 | 900 |
| 20 | 1000 | 1040 | 1000 | 900 |
| 34 | 1000 | 940 | 940 | 900 |
| 53 | 1200 | 1040 | 1040 | 900 |
| 72 | 1200 | 1140 | 1140 | 900 |

**Card check.** No exact match. RM9.567 and RM9.594 cover arrival rooms and absent walks at a wall. There is ample landing space here.

## Verification on the audit branch

`npm ci` and `npm run build` completed. `node report/hunt.mjs` completed all 1,000 cases. `node report/repro.mjs` produced the nine CLI projections quoted here.

`docker-init -s -- npm run check:quick` exited 1 with two timeouts. Biome, drift (92 artifacts), the first 35 tests and 2,584 of 2,586 tests in the remaining selection passed. Only the timed-out files ran again, one at a time, with unchanged time limits.

| File and case | Original limit | Isolated time | File result |
| --- | ---: | ---: | ---: |
| `test/lint-hob-no-landing.test.ts` · `W_HOB_NO_LANDING > is silent over every plan under examples/ under every profile` | 120 s | 54.575 s | 16/16 passed |
| `test/taste-digests.test.ts` · `taste digests > recovers all three courtyard-family digests by removing only the R3, R14 and R38 inference note` | 5 s | 3.293 s | 825/825 passed |

```sh
npx vitest run test/lint-hob-no-landing.test.ts --poolOptions.forks.maxForks=1
npx vitest run test/taste-digests.test.ts --poolOptions.forks.maxForks=1
```
