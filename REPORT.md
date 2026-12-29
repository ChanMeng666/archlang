# Room geometry and change reporting

**124 of 372 generated base plans exposed at least one of six confirmed defects.** The largest cluster was at exact decimal limits. An opening that exactly fits can be rejected or treated as narrower than the clear span. On the ordinary integer layouts the independent measurements agreed with the drawings and the Plan JSON round trips. The failures in that set concern dependencies, counts and renaming.

Tested `origin/main` at `0fe8f452682b016419a080f7b83632ce65ddddff` on Linux, Node 24.22.3, npm 11.19.1. No product files changed.

## Deduplication and severity

I checked [the product cards](docs/plans/product-roadmap/cards.md) at that revision before ranking. No exact open duplicate found. The card references below include related completed work and the closest open follow-up. One comparison error accounts for both outcomes of F1, including its downstream window error. F2 checks another limit in a separate function, with no opening. F4 and F5 both need a name collision, but each occurs without the other. F6 covers both position keywords. Counts overlap within the first batch. All 20 F5 trials also had F4. The 23 F6 trials were separate.

| Rank | Finding | Affected base plans | Closest card and disposition |
|---|---|---:|---|
| P2 F1 | Decimal opening exactly fits, but fails or loses `whole` | 39/48 | RM1.5b and RM9.616, related |
| P2 F2 | A shared edge equal to its specified thickness is rejected | 18/48 | RM9.616, related |
| P2 F3 | Positive clear dimension fails before adding the two wall halves | 24/48 | RM9.87, gap in the implemented feature |
| P2 F4 | Room dependency disappears when the room is called `exterior` | 20/180 | RM9.672, RM9.673 and RM9.683, adjacent cases |
| P3 F5 | `diff` undercounts unchanged derived walls | 20/180 | RM2.2 and RM9.672, adjacent cases |
| P3 F6 | Position keyword blocks a valid room rename | 23/180 | RM9.53, missed spelling collision |

P2 means a valid plan is refused or a machine-readable fact loses a real relation. P3 means a summary count or editor operation fails while the plan remains usable. No P0 or P1 reproduced. These deliberately stratified frequencies do not estimate production prevalence.

## Reproduction and counting

Run from the checkout root. The scripts read the checkout and emit results to stdout. The single-case runner prints the actual CLI arguments and selected output fields. Its variants use stdin. Source errors in the examples exit 2 in the child CLI. The audit scripts print mismatches even when they complete successfully.

```sh
npm ci
npm run build
node --import tsx report/audit.mjs
node report/boundaries.mjs
node report/replay.mjs
```

| Generator | Seed | Distinct base plans | With confirmed findings |
|---|---|---:|---:|
| [Groups](report/groups.mjs) and [audit](report/audit.mjs) | `0x19c0ffee` | 180 | 43 |
| [Boundary tests](report/boundaries.mjs) | `0x190abcde` | 192 | 81 |
| Total | | **372** | **124** |

One base plan is one trial. A trial counts once if any of its checks fails. Width and rename variants, imports, limit controls, reduced examples and repeat runs add no trials. For a single trial append its zero-based number, e.g. `node --import tsx report/audit.mjs 8` or `node report/boundaries.mjs 0`. Each generator has its own numbering.

- **Ordinary layouts.** Thirty each of rows, columns, horizontal and vertical gaps filled by a third room, and two four-room grids with different open boundaries. Inputs vary origins, spans, alignment, clear versus centreline dimensions, explicit `faces`, pair order, override thickness, opening IDs, width and position. For each base I widened the first room by 300, 400 or 500 mm. I also ran two independent renames, one of the first room and one of an endpoint of an `open between`. An explicit width edit uses `edit`. Rename uses the editor API and a separate expected source. The CLI only offers `size.w` for `edit`.
- **Independent measurements.** [geometry.mjs](report/geometry.mjs) imports no product code. It splits box edges at endpoints and counts owners, merges exterior runs, then integrates uncovered cells of the rectangle cut by square-capped wall bands, before cuts ([ADR 0027](docs/adr/0027-net-internal-area.md)). The generator places boxes using coordinate arithmetic. It computes the clear span from the thickest perpendicular wall at each end, places a specified opening about its midpoint, counts offsets back from the larger coordinate, and centres a desk in the room box.
- **Checks.** The audit compares these results with `describe` including wall and dependency facts, the SVG floor polygons, wall fill at sampled stations, jambs, glazing, desk and applicable clear stamps, and the exported Plan JSON and its recompiled source. The stamp check skips stepped grid variants after resizing where caps can interrupt a face. The second rename checks the openings, cuts, changed rows and wall count. SVG checks sample the geometry in model coordinates. They do not test pixel rendering. The scripts use the built public API and the CLI's `diffReport` via the locked `tsx` dependency. The expected moves and unchanged counts come from the independent boxes, walls and apertures. Agreement between `diff` and `impact` alone would be circular.
- **Boundary tests.** Four sets of 48 cover opening width, partition length, coarse-grid clear size, and expected errors for disconnection, overlap, wrong face class and duplicate `faces`. The first two compute limits in integer tenths of a millimetre and check both sides at ±0.1 mm. All 48 refusal controls gave the expected code. The grid batch includes 24 positive controls with larger clear dimensions.
- **Interpretation.** ID replacement may produce room removal/addition and a changed written host may produce `rehosted` ([language reference](docs/language-reference.md#L6095), [test](test/diff-renamed-walls.test.ts#L50)). The audit checks those separately from displacement. It found no wrong replacement bytes on the 180 width edits, no disagreement in expected movement or named lock violations, and no lost geometry in the checked round trips. The extra rename exercises [RM9.470 item 6](docs/plans/product-roadmap/cards.md#L5247) directly. I saw no removal/addition of the derived opening under that rename.

## P2 F1 — A full-width opening changes meaning after translation

[open.arch](report/cases/open.arch)

```arch
plan "Pair" {
 room id=a at (0,6000) size 3000x3000.3
 room id=b right-of a size 3000x3000.3
 walls from rooms exterior 200 partition 100 { open between a and b width 2800.3 }
}
```

```sh
node dist/cli.js compile report/cases/open.arch --json
node report/replay.mjs open
```

**Observed.** Exit 2, `E_WALL_BETWEEN_WIDTH`. The diagnostic includes “an opening 2800.3 mm wide does not fit the 2800.3 mm clear”. Changing only the origin to `(0,0)` produces `[]` diagnostics. With all three `.3` fractions changed to `.1`, `describe - --json --facts walls` returns this projection.

```json
{"id":"a|b","points":[{"x":3000,"y":6000},{"x":3000,"y":9000.1}],"open":{}}
```

On that second input, add `window on a.top at 450 from end width 800`. Compilation now reports `E_OPENING_NIB`, “its span x 2150–2950 leaves a jamb 0 mm from the face of the partition”. Remove only `width 2800.1` and the window passes. The two failure modes occurred in 17 and 22 trials respectively.

**Expected.** The jambs are at 6100 and 8900.3 mm. Their separation is exactly 2800.3 mm. Both decimal cases must compile and have `"open":{"whole":true}`. The window centre is 3000 − 450 = 2550, with no standing partition at its right jamb. The [pair clause rule](docs/language-reference.md#L1393) subtracts half the meeting thickness at each end. [Wall facts](docs/analysis.md#L2107) reserve `{}` for a narrower opening. [The nib rule](docs/language-reference.md#L1547) exempts an entirely voided boundary on a continuing host.

**Trace.** [`deriveWallsFromRooms`](src/room-tiling.ts#L482) subtracts absolute coordinates, uses `width > clear` to reject and `width === clear` to mark the whole span. The first difference is 2800.2999999999993 in binary arithmetic. The second is 2800.1000000000004. [`wallFacts`](src/describe/walls.ts#L68) and [`openBoundaryIds`](src/opening-junctions.ts#L222) consume that flag.

**Cards.** Related to [RM1.5b](docs/plans/product-roadmap/cards.md#L697) on translation and [RM9.616](docs/plans/product-roadmap/cards.md#L7046) on decimal tiling. The latter addressed failure to join room edges. These rooms tile and the failure is in the later opening comparison. No card found for either exact-fit outcome.

## P2 F2 — A partition can be “shorter” than its own length

[short.arch](report/cases/short.arch)

```arch
plan "Pair" {
 room id=a at (0,0) size 3000x3000.1
 room id=b at (3000,2900) size 3000x3000
 walls from rooms exterior 200 partition 100 { between a and b thickness 100.1 }
}
```

```sh
node dist/cli.js compile report/cases/short.arch --json
node report/replay.mjs short
```

**Observed.** Exit 2, `E_PARTITION_TOO_SHORT`, “share a run of 100.1 mm, from (3000, 2900) to (3000, 3000.1), shorter than the 100.1 mm partition”. A thickness of 100 passes.

**Expected.** The vertical intersection is [2900, 3000.1], length 100.1 mm. Equality passes. The [refusal table](docs/language-reference.md#L1330) says “A shared edge **shorter** than the partition is thick”. The pair clause overrides the 100 mm default.

**Trace.** [`shortRuns`](src/room-tiling.ts#L874) compares the raw endpoint difference, 100.09999999999991, with 100.1. [`refusalText`](src/elements/walls-from-rooms.ts#L799) formats the result. The decimal retry in [`twoReadings`](src/ir.ts#L1227) checks for a noisy endpoint. The endpoints here are already decimal, while the subtraction loses precision.

**Cards.** [RM9.616](docs/plans/product-roadmap/cards.md#L7046) concerns shared-edge alignment and `E_ROOMS_NOT_TILING`. This test uses two absolute corners and fails the independent minimum-length predicate. No exact duplicate found.

## P2 F3 — Positive tape measurement fails on a coarse grid

[clear.arch](report/cases/clear.arch)

```arch
plan "Pair" {
 grid 500
 room id=a at (0,0) clear 200x2500
 room id=b right-of a size 3000x3000
 walls from rooms exterior 500 partition 100
}
```

```sh
node dist/cli.js compile report/cases/clear.arch --json
node report/replay.mjs clear
```

**Observed.** Exit 2, `E_ROOM_SIZE`, “Room "a" must have a positive size”. Replacing `clear 200x2500` with `size 500x3000` succeeds and yields the following fields for `a`.

```json
{"area_m2":1.5,"net_area_m2":0.5,"bbox":{"x":0,"y":0,"w":500,"h":3000}}
```

**Expected.** Both centreline dimensions already lie on the grid. Width is 200 + 500/2 + 100/2 = 500 mm, depth is 2500 + 500/2 + 500/2 = 3000 mm. Net floor is 0.2 × 2.5 = 0.50 m². [The reference](docs/language-reference.md#L1936) says “`grid` still snaps the centreline size”. [ADR 0039 §1](docs/adr/0039-clear-size-is-input-over-the-centreline-room.md) calls for adding half the wall on each edge. The tape reading is positive and the centreline size is positive.

**Trace.** [`rectSize`](src/elements/room.ts#L580) snaps the raw clear dimensions for the initial positivity check. Here 200 snaps to zero. The early return bypasses the addition and the later centreline snap.

**Cards.** [RM9.87](docs/plans/product-roadmap/cards.md#L2769) implemented equivalence with `size`. No separate card found for this ordering error. [RM1.5b](docs/plans/product-roadmap/cards.md#L697) concerns tie handling. This input has no tie.

## P2 F4 — A derived wall hides a room reference from the change explanation

[dependency.arch](report/cases/dependency.arch)

```arch
plan "Pair" {
 room id=exterior at (0,0) size 3000x3000
 room id=b right-of exterior size 3000x3000
 walls from rooms exterior 200 partition 100
}
```

```sh
node report/replay.mjs dependency
node dist/cli.js describe report/cases/dependency.arch --json --facts depends
```

The runner hashes the original file, runs `edit` with `--room exterior --old 3000 --set size.w=3400 --expected-hash <sha256> --json`, then sends the independently widened source to `impact - --against report/cases/dependency.arch --json` and `diff report/cases/dependency.arch - --json`.

**Observed.** The first line is the dependency row. The second is the change for `b` in both `edit.impact.changed` and `impact.changed`, with area fields omitted.

```json
{"id":"b","kind":"room","on":[],"params":[],"axes":[]}
{"name":"b","id":"b","kind":"room","change":"moved","detail":"moved 400 mm right","why":[],"root":"unexplained"}
```

The edited source is byte-correct. `diff` also reports the 400 mm move. Renaming just the room and its reference to `a` in the original gives `"on":["a"]`. All 20 collisions lost the dependency. In 19, a dependent room moved and its chain had no root explanation.

**Expected.** The right edge is 0 + 3000 before and 0 + 3400 after. The room row should contain `"on":["exterior"]` and the move should have `"root":"edited"` with a step `{"via":"on","name":"exterior","change":"resized"}`. [Dependency facts](docs/analysis.md#L1299) include “a relational room's reference room”. The ring has its own `derived_walls` table. [Impact](docs/analysis.md#L2350) follows the recorded dependency back to the edit.

**Trace.** [`readDepends`](src/analyze/depends.ts#L538) deletes every `on` name that also keys a derived wall. The check discards a genuine room lookup. [`readDepends`](src/impact.ts#L781) and [`buildChanges`](src/impact.ts#L1647) then have no direct room edge to follow.

**Cards.** [RM9.672 and RM9.673](docs/plans/product-roadmap/cards.md#L7546) cover room removal/rename and the distinction between a room and outdoors. [RM9.683](docs/plans/product-roadmap/cards.md#L7629) covers replacing an authored wall with a derived wall. Here both plans derive the ring, the room keeps its ID, and even one plan's dependency table is wrong. Related follow-up.

## P3 F5 — Renaming a room makes one unchanged wall disappear from the count

[count.arch](report/cases/count.arch)

```arch
plan "Box" {
 room id=a at (0,0) size 3000x3000
 walls from rooms exterior 200 partition 100
}
```

```sh
node report/replay.mjs count
sed 's/id=a/id=exterior/' report/cases/count.arch | node dist/cli.js diff report/cases/count.arch - --json
```

**Observed.** The `walls` group is `{"changed":[],"unchanged":0}`. Comparing the original with itself returns `{"changed":[],"unchanged":1}`. The renamed plan's `describe --facts walls` lists the closed `exterior` ring through (0,0), (3000,0), (3000,3000), (0,3000), thickness 200.

**Expected.** One unchanged wall in both comparisons. The room rename moves no point on the 12000 mm ring. The [wall pairing rule](docs/language-reference.md#L6115) counts a derived wall as a wall. `node dist/cli.js help diff` defines `unchanged` as “the after side's elements of that group with no row”. No wall row changed.

**Trace.** [`countsOf`](src/diff-report.ts#L95) inserts room IDs into one `seen` set, then skips the ring when its internal ID is present. [`groupsOf`](src/diff-report.ts#L127) subtracts changed walls from this short count. With a single room there are no relational dependencies, so F4 is unnecessary.

**Cards.** [RM2.2](docs/plans/product-roadmap/cards.md#L628) introduced the counts. [RM9.672](docs/plans/product-roadmap/cards.md#L7552) addresses the missing room change in `impact`, which does appear here. No matching `diff` count item found.

## P3 F6 — The position word can block room rename

[rename.arch](report/cases/rename.arch)

```arch
plan "Box" {
 room id=center at (0,0) size 3000x3000
 walls from rooms exterior 200 partition 100
 window on center.top at center width 800
}
```

```sh
node report/replay.mjs rename
```

**Observed.** From `source.indexOf("center.top")`, the public `definition` and `renameOutcome(source, use, "z")` return respectively

```json
{"start":22,"end":28}
{"refused":"a reference to \"center\" has no position that can be edited"}
```

The reverse rename from `z` to `center` says `"center" would change what another reference in the plan means`. Changing only the position to `at 800 from end` gives the expected two edits for `center`. A room named `end` with `on end.top at 800 from end` gives the same refusal.

**Expected.** Edit [22,28) and [109,115) only. The second `center` selects a position. The manually renamed control yields the same Plan JSON window at (1500,0) with width 800 and `"at":"center"`. Only the edge changes to `z.top`. [The reference index design §2](docs/plans/product-roadmap/design/rm9.53-id-navigation.md#L32) lists `on r.top` as a use a rename must rewrite and identifies `OpeningAttach.wallSpan`. There is one resolved declaration and no second room binding here.

**Trace.** [`placeOnEdge`](src/opening-relation.ts#L962) passes the full attachment span to `readEdge`. [`locate`](src/lsp-ids.ts#L86) finds two matching words. [`symbolsOf`](src/lsp-ids.ts#L197) requires proof for both and blocks the symbol when the keyword has no reference. [`renameId`](src/lsp-ids.ts#L398) reports the refusal.

**Cards.** [RM9.53](docs/plans/product-roadmap/cards.md#L2494) requires ID-only ranges and preservation of plain words. [RM9.642](docs/plans/product-roadmap/cards.md#L7307) is related editor work. No exact case found.

## Unconfirmed policy question, excluded from the defect counts

### U1 — Should a stationary room receive a row for a net-area change alone?

**Potential P3.** [net.arch](report/cases/net.arch)

```arch
plan "Step" {
 room id=a at (0,0) size 3000x3000
 room id=b below a size 5000x3000
 walls from rooms exterior 300 partition 100
}
```

```sh
node report/replay.mjs net
```

The runner changes only `a`'s width to 5000 with `--lock b`, checks the edit and compares the two sources independently. `describe` gives `b` 12.96 then 13.16 m² net at the same 5000 × 3000 box. `edit` says `"unchanged":["b"]`, `impact` puts `b` in `held` and `diff.rooms` has only `a` in `changed` and `"unchanged":1`. The net total delta is 5.80 m². The row for `a` alone accounts for 5.60 m².

The readings agree with [ADR 0027](docs/adr/0027-net-internal-area.md). The second room gains a strip 2000 mm long and (300 − 100)/2 = 100 mm deep, or 0.20 m². If the comparison is intended to account for every room's net area delta, a separate measurement row for `b` would explain the difference. The documented [room classifications](docs/language-reference.md#L6083) describe changes to the room itself. Its centreline shape and own fields did hold. I found no promise that a room lock includes neighbouring wall bands. I therefore cannot establish a contract violation. The generator flagged 34 layouts for this separate review.

**Trace and cards.** [`pushRoomChange`](src/diff.ts#L885) classifies by the room's centreline area and outline. [`roomAreas`](src/impact.ts#L1267) attaches net numbers to changed rows. [`compareLocks`](src/lock.ts#L190) reads locked fields. [RM9.46](docs/plans/product-roadmap/cards.md#L2457) and [RM2.2](docs/plans/product-roadmap/cards.md#L628) cover area reporting and grouped changes, with no explicit net-only requirement found.
