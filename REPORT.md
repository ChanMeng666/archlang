# Geometry audit

Tested origin/main `f405442b7e857c0c6115d27964a78286b5cf5f1a` on Linux with Node 24.22.3 and npm 11.19.1. Only this report and its reproducers are in scope.

## Reproduce

```sh
npm ci
npm run build
node report/run.mjs
```

Run from the repository root. Each case name below also works with `node report/run.mjs NAME`. Add `--source` to print its complete input. The harness prints mismatches and a summary. It counts each distinct source once, even when several observations fail. It throws on duplicate sources. Minimal cases are fixed. All distances are in mm, areas in m². The reference in [report/reference.mjs](report/reference.mjs) uses no ArchLang geometry.

## First batch

Three distinct plans, three affected. One root cause. More checks follow.

### High · R1 · A curved room can pass validation with two crossings, or fail with none

**Roadmap** — No matching card in [cards.md](docs/plans/product-roadmap/cards.md). RM9.607 concerns overlap between rooms. All three cases below have one room. They share the same substitution of inscribed chords for the boundary during validation.

| Minimal input | Command | Actual | Expected |
|---|---|---|---|
| [cross.arch](report/cross.arch) | `node report/run.mjs cross` | No error, area 250.08, perimeter 151659 | `E_ROOM_POLY_SELF_INTERSECT`, two crossings |
| [simple.arch](report/simple.arch) | `node report/run.mjs simple` | `E_ROOM_POLY_SELF_INTERSECT` | Valid, 229.92 and 119317 |
| [shallow.arch](report/shallow.arch) | `node report/run.mjs shallow` | `E_ROOM_POLY_DEGENERATE`, two effective vertices | Valid, 0.18 and 12028 |

CLI cross-checks used `npm run -s cli -- describe report/cross.arch --facts quantities --json` and `npm run -s cli -- describe report/shallow.arch --json` (also `simple.arch`). The first publishes an invalid floor as a measurement.

**Basis.** [Language reference, lines 2022–23 and 2065–66](docs/language-reference.md#curved-edges-in-a-ring--arc) says “a ring with an arc needs only two vertices (a segment of a circle)” and “An arc that bulges across another edge is [`E_ROOM_POLY_SELF_INTERSECT`](docs/error-codes.md).” The chordal exceptions on lines 2054–59 cover grids, adjacency, containment and overlap. In the first two cases (1300,−19920) lies inside the 20000 circle, between its edge and the inscribed chord. In `cross` each leg from that point to y = −24000 crosses the arc. In `simple` both legs to the diameter endpoints stay in the disc by convexity. In `shallow` the 6013.32 chord has roughly 45.21 sag, with no internal multiple of 7.5° on the arc. [topology.mjs](report/topology.mjs) counts proper intersections and sums shoelace area and lengths at 32768 and 65536 subdivisions. Crossings agree, areas differ by under 0.00001 and perimeters by under 0.001.

**Trace.** [src/elements/room.ts](src/elements/room.ts#L1232) `resolvePolygon` passes `resolveRingArcs`'s tessellation to `effectiveVertices` and `polygonSelfIntersects`. [src/geometry/room-ring.ts](src/geometry/room-ring.ts#L149) `ringArcIndices`, `ringArcPoints` and `ringOfEdges` can reduce an entire edge to its chord. The downstream area uses the true arc.
