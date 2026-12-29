# Geometry audit

Tested origin/main `f405442b7e857c0c6115d27964a78286b5cf5f1a` on Linux with Node 24.22.3 and npm 11.19.1. Only this report and its reproducers are in scope.

## Reproduce

```sh
npm ci
npm run build
node report/run.mjs
```

Run from the repository root. Each case name below also works with `node report/run.mjs NAME`. Add `--source` to print its complete input. The harness prints mismatches and a summary. It counts each distinct source once, even when several observations fail. It throws on duplicate sources. Minimal cases are fixed. All distances are in mm, areas in m². The reference in [report/reference.mjs](report/reference.mjs) uses no ArchLang geometry.

## Findings after two batches

Eight distinct plans, five affected. Two root causes. Controls include two equivalent polygons and one documented limit.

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

### High · D1 · A door swings away from its named rectangular room

**Roadmap** — No matching card. RM9.630 covers jamb geometry, RM9.691 covers the reach of room attribution at thick walls. Here the wall is 200 thick and `between` is correct. [Backlog P.2](docs/backlog.md#L991) separately records this exact topic as closed by W5a. Treat this as a surviving case on main, not a new proposal.

| Minimal input | Command | Actual | Expected |
|---|---|---|---|
| [turn.arch](report/turn.arch) | `node report/run.mjs turn` | `between=["exterior","r"]`, open tip (2173.214,−400), no warning | (3773.214,−400), opposite sweep |
| [chair.arch](report/chair.arch) | `node dist/cli.js lint report/chair.arch --json` | `W_DOORWAY_BLOCKED ×1` | Also `W_SWING_OBSTRUCTED ×1` |

[turn-poly.arch](report/turn-poly.arch) and [chair-poly.arch](report/chair-poly.arch) use the identical rectangle expressed as four vertices. `node report/run.mjs turn-poly` and `node dist/cli.js lint report/chair-poly.arch --json` give the expected tip and both warnings respectively. `node dist/cli.js lint report/turn.arch --json` reports “no warnings”.

**Basis.** [Language reference, line 2323](docs/language-reference.md#L2323) says “`swing into <room>` picks `in`/`out` so the leaf opens toward that room's side of the host wall.” The major arc has centre (0,0). At (3000,0) travel is down. Of (2800,0) and (3200,0) only the latter is in the room. The parallel jambs are at y = ±400, so hinge x = √(3000² − 400²) = 2973.214. The tip must advance 800 towards +x. [turns.mjs](report/turns.mjs) compares 1025 points on the drawn quarter-circle to that construction. Maximum error is 1600. A dense sector contains the chair centre (3350,−150).

**Trace.** [src/elements/door.ts](src/elements/door.ts#L123) `swingInto` uses the normal to the entire chord and the box centre for rectangles. The polygon branch calls `wallFaceProbes` along the local normal. [src/geometry.ts](src/geometry.ts#L154) `doorSwing` and `doorLeaves` carry the chosen side into rendering and [src/lint/rules/doors.ts](src/lint/rules/doors.ts#L90).

### Documented limit · Declared furniture clearance

[strip.arch](report/strip.arch), `node report/run.mjs strip`, gives `{"declared":900,"measured":900}` and no warnings. The dense inner semicircle gives 456.589 of free space, approaching √(2900² − 500²) − 2400 = 456.571. [ADR 0029 §4](docs/adr/0029-furniture-relations.md#L181) explicitly says “an arc segment is not measured in this work”. [src/furniture-relation.ts](src/furniture-relation.ts#L126) `wallBody` returns null and `wallBoxes` skips it in `readStrip`. RM9.376 and RM9.377 cover appliances and columns. This is a scope caveat for the general wording in [analysis.md](docs/analysis.md#L102). Excluded from failure counts.
