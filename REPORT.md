# Cross-implementation audit · hunt 45

Base `c2530c28cc38a9fe687ca706f669f84ff6177678`. Only this report and its replay tools were added. Run from the repository root with Node 24.22.3, `npm ci`, then `npm run build`. The scripts use the repository's own dependencies and generated, generic inputs. Private helpers are made visible in memory by `report/probe.mjs`, with no changes to product files.

## Deduplication

Compared the mechanisms and visible failures with [cards.md](docs/plans/product-roadmap/cards.md) and the root reports in `wip/codex/hunt-34` through `hunt-47`. Initial snapshot had reports on 34–43 and 47. Branch 44 was absent, 46 had no root report, 45 is this branch. “New” below means no match in available reports or cards. The same feature alone is insufficient for a match.

## Coverage

`node report/inventory.mjs` walks the TypeScript syntax trees of 1,168 tracked JS/TS files (19,376,422 bytes, 39,078 function nodes) in the three requested trees. It groups nontrivial bodies after collapsing whitespace. Pass `names` to group by identifier instead. These are candidates for comparison, not proof of equivalence. The experiments below target comparable functions and observable callers.

First batch · 243 distinct plans, 105 affected. Seed 4501, one fixed witness and 80 generated trials per row. Counts include controls. Targeted boundary cases do not estimate incidence in ordinary work.

## Confirmed findings in severity order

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
