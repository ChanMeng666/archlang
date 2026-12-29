# Access, walking widths and egress

Read-only audit of `origin/main` at `f405442b7e857c0c6115d27964a78286b5cf5f1a`. All measurements are in mm. These are results about the compiler's model. They do not establish safety or code compliance.

## Deduplication

I checked [cards.md](docs/plans/product-roadmap/cards.md) before ranking. The findings below group downstream errors under the earliest wrong result. P1 means the model reverses reachability or invents a usable route. P2 means a wrong width, attribution or diagnostic with the route still intact. Each linked file is an original reduced input.

## Reproduction

Run `npm ci`, `npm run build`, then `node report/repro.mjs` from the repository root. For each file the script runs the following commands and prints a JSON projection of actual fields. `codes` contains every lint code. Pass just the basename to replay one case.

```sh
node dist/cli.js describe report/"$name".arch --json --facts egress,clearances
node dist/cli.js lint report/"$name".arch --json
```

## First checkpoint

Three reduced plans, three confirmed discrepancies. Randomized totals will be counted separately.

## Confirmed findings

### P1 · A gate into water supplies the only exit

[gate.arch](report/gate.arch) · `node report/repro.mjs gate.arch`

```text
gate.arch {"exits":[{"door":"g","kind":"opening","room":"@d"}],"hops":2,"entrances":["d"],"codes":["W_FLOOR_UNASSIGNED"]}
```

The only proposed path is `a → d → courtyard → g → outside`. The entire 1000-wide gate opens onto water. Its exterior probe (2000, 6200) is 100 inside the pond, with no deck. [Analysis, lines 321 and 2217](docs/analysis.md#L2217) says “one onto ground no one walks on (`outdoor water`) leads nowhere.” Expect `exits: []`, `hops: null`, `no_route: "no-way-out"` and `g` skipped as `onto-unwalkable-ground`. Removing the pond should give the observed two hops. This finding scores egress only.

In `src/analyze/access-graph.ts`, `unwalkableGroundAt` uses `outwardProbe` (`src/analyze/connectors.ts`), which needs a room on one side. Neither side of a gate has a room. In `src/analyze/egress-walk.ts`, `egressWalk` → `read` does probe both faces, but `openAir` returns outside for an unbounded face without rejecting water on this storey.

**Card check.** No exact match. RM1.3e concerns street access and barriers. RM9.613 concerns courtyard entrances. Neither addresses a gate with a wet exit face in egress.

### P1 · The walk starts behind a cabinet that seals the entrance

[cabinet.arch](report/cabinet.arch) · `node report/repro.mjs cabinet.arch`

```text
cabinet.arch {"walk":{"roomId":"a","walkDistanceMm":500,"bottleneckClearWidthMm":940,"detourRatio":1},"blocked_by":{"id":"f","clear_mm":0},"codes":["W_DOORWAY_BLOCKED"]}
```

The door spans x = 1500–2500. Cabinet `f` spans 1000–3000 and ends at y = 2900, the inner wall face. Even a point cannot pass. Removing `f` restores the walk. Expect a one-hop door graph at 940, but no walk, `blocked` with `widestWayInMm: 0` and `W_PATH_TOO_NARROW` alongside the correct local warning. [Analysis, lines 455–462](docs/analysis.md#L455) says “A room the grid cannot reach at all is simply **absent** from `rooms[]`.” [W_PATH_TOO_NARROW](docs/error-codes.md#w_path_too_narrow) includes “when there is no gap at all.”

`src/analyze/nav-grid.ts` → `buildNav` calls `seedCells` for the exterior door without the eroded-floor mask. `walkInward` crosses the obstacle to the next free cell and `buildNav` stamps 940 there. `computeCirculation` in `src/analyze/circulation.ts` and `pathTooNarrow` in `src/lint/rules/circulation-facts.ts` consume that start.

**Card check.** No exact match. RM9.519 covers paired leaves, RM9.553 covers repair text and AF101 explains how to read a route. Here a single door's seed bypasses an entire obstacle.

### P1 · Hidden water opens a 400 mm fence gap

[gap.arch](report/gap.arch) · `node report/repro.mjs gap.arch`

```text
gap.arch {"entrances":["d"],"edge":{"doorId":"d","kind":"door","between":["exterior","a"],"nominalWidth":1000,"estimatedClearWidth":940,"hostCategory":"exterior","hostWallId":"w","exterior":true,"ambiguous":false},"room":{"id":"a","depthFromEntrance":1,"reachable":true,"bottleneckClearWidth":940},"codes":[]}
```

The street is north. The only break in the south enclosure is 2200 − 1800 = 400 at y = 6000. Both ends are loose. A later deck covers the entire pond with 200 to spare on every side. [Language reference, lines 3952–3962](docs/language-reference.md#L3952) says “A narrower gap there is closed” below 600. Expect `closedGround: "y"`, `exterior: false`, `entrances: []`, unreachable `a` with null depth and width, `circulation: null` and `W_NO_ENTRANCE`. Deleting just the hidden pond gives precisely that. The fenced yard remains a valid one-hop egress destination per [analysis, line 2186](docs/analysis.md#L2186).

`src/analyze/ground-walk.ts` → `closedRegions` includes every water edge in `stops` before visibility is tested. Both endpoints appear to stand on the invisible edge. The `stands` filter discards the other end across the gap. The later `topmost` pass cannot restore the missing barrier. `connectorEdges` in `src/analyze/access-graph.ts` then treats `d` as an entrance.

**Card check.** No exact match. RM1.3e implemented fences and street access. Its remaining outdoor walking graph is unnecessary to decide this gap. RM9.613 applies when no street is drawn.
