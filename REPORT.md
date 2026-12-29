# Change reporting audit · hunt 28

Base `f405442b7e857c0c6115d27964a78286b5cf5f1a` on Linux, Node 24.22.3. Only this report and the reproduction scripts are tracked changes.

## Scope and replay

First batch — **26 distinct parent plans, 26 affected**, 13 per family including one reduced example and 12 seeded variations. This is a targeted sample. A reverse comparison, identical-input check, candidate paste, or replay of a case does not add another parent. One cause shared by several commands counts once. The roadmap comparisons below refer to [cards.md](docs/plans/product-roadmap/cards.md) at the base commit.

```sh
npm ci
npm run build
node --import tsx report/compare.mjs
```

Seed `0x28c0de`, no external data. The scripts run the real CLI dispatcher with files in a fresh directory under `report/`. Add `--mini --show --binary` for just the reduced cases with exact bytes, commands, exit codes and full JSON from `node dist/cli.js` (called `arch` below). Outputs below are field selections. Each source ends in LF. In every comparison we also check the two tools agree on row contents, verify the files stayed untouched and compile both inputs without cache. The expected changes come from the constructed coordinates and operation.

## Confirmed findings

### F1 · High · Inserting one labelled room adds the surviving room a second time

**13/13.** Both directions give a false inventory and the sum of the row areas contradicts the total. Related to RM2.2 (PS0.23) and RM9.575, both done. The latter fixes doors and windows. I found no separate card for this room-row discrepancy after a successful match.

`a.arch`

```arch
plan "P" {
room at (0,0) size 3000x3000 label "A"
}
```

For `b.arch`, insert exactly `room at (4000,0) size 2000x3000 label "B"` on a new line immediately before A.

```sh
arch diff a.arch b.arch --json
arch impact b.arch --against a.arch --json
arch diff b.arch a.arch --json
arch impact a.arch --against b.arch --json
```

Actual, exit 0. The forward rows in both reports are `room_1 added` (+6 m²) and `room_2 added` (+9 m²). Diff gives `rooms.unchanged: 0`. Impact gives `totals.area_m2: {"before":9,"after":15,"delta":6}` and the following translation.

```json
[{"level":null,"kind":"room","before":"room_1","status":"matched","after":"room_2","reused":true}]
```

Reverse reports both removed (−6, −9). Expected one addition (+6), one survivor, and one removal (−6) on reversal. A's four corners, label and 9 m² floor are identical. B adds 2000 × 3000 / 10⁶ = 6 m². [Analysis, following an automatic id](docs/analysis.md#following-an-automatic-id-across-drafts) says “`matched` gives the successor's new id.” Neither room has a written id to lock.

**Trace.** `src/diff.ts` → `matchRooms` pairs A by its unique label. `src/impact.ts` → `impactOf` realigns several other kinds before `buildChanges`. The latter still walks raw room ids and treats the surviving A under its new number as one-sided. `src/diff-report.ts` → `groupsOf` subtracts both rows from the after count.

### F2 · High · The first entrance suggestion opens a different room

**13/13.** A pasted instruction compiles, but the stated destination is wrong. AF117 proposes a general paste-back audit. It does not list this failure on a partially covered edge.

`a.arch`

```arch
plan "P" {
room id=a at (0,0) size 6000x3000
room id=b at (1000,-3000) size 5000x2000
wall id=w exterior thickness 200 { (0,0) (1000,0) (1000,-1000) (6000,-1000) }
}
```

```sh
arch suggest a.arch --json
# Insert the first candidate on its own line before the closing brace in b.arch.
arch describe b.arch --json
arch impact b.arch --against a.arch --lock a,b,w --json
```

Actual, `W_NO_ENTRANCE`, `roomId: "a"`. The first candidate is `door on w at 57.143% width 900`. Its rationale reads “A door on exterior wall "w" opens "a" to the outside as the building's entrance.” After pasting, `doors[0].between` is `["exterior","b"]`. Only the door was added and the three locks pass. The intentionally open outline has lint warnings. They do not affect which edge contains the door.

Expected a candidate for A to land along y = 0 or be withheld. The wall runs 1000 + 1000 + 5000 = 7000 mm. The proposed station is 4000.01 mm, on the third segment at (3000.01, −1000), on B's bottom edge. The entire 900 mm opening lies on B's edge, 1000 mm from A.

**Trace.** `src/suggest.ts` → `hostWallForEdge` accepts partial coverage. `suggestStorey` uses `longestFreeRun` on the whole room edge, then `composeOpening` takes the percentage from `src/fix-producers.ts` → `projectPointOntoWall`. The projection can switch segments. The rationale keeps the original room.
