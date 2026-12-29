# Change reporting audit · hunt 28

Base `f405442b7e857c0c6115d27964a78286b5cf5f1a` on Linux, Node 24.22.3. Only this report and the reproduction scripts are tracked changes.

## Scope and replay

**200 distinct parent plans, 85 affected by six confirmed findings.** The failures span 67/182 valid UTF-8 plans and 18/18 encoding boundary cases. One further valid plan has an unresolved interpretation (U1), excluded from the 85. A reverse comparison, identical-input check, candidate paste, or replay of a case does not add another parent. One cause shared by several commands counts once. The roadmap comparisons below refer to [cards.md](docs/plans/product-roadmap/cards.md) at the base commit. No exact open duplicate was identified for the six findings. F1 overlaps the acceptance goals of the completed RM2.2.

```sh
npm ci
npm run build
node --import tsx report/compare.mjs
node --import tsx report/edit.mjs
node --import tsx report/rewrite.mjs
node --import tsx report/scale.mjs
node --import tsx report/bytes.mjs
node --import tsx report/directions.mjs
node --import tsx report/relative.mjs
node --import tsx report/placement.mjs
```

Seed `0x28c0de`, no external data. Use the root of the checkout. The scripts run the CLI dispatcher with files in a fresh directory under `report/`. Add `--mini --show --binary` for just the reduced cases with exact bytes, commands, exit codes and full JSON from `node dist/cli.js` (called `arch` below). Outputs below are field selections. The reduced sources below end in LF. The first line of each F6 file is given as raw bytes. The larger cases also exercise CRLF and multibyte text. For every diff/impact pair, we check that the two tools agree on the lowest storey's rows, verify the files stayed untouched and compile both inputs without cache. The expected changes come from the constructed coordinates and operation.

| Script | Independent check | Parents | Affected |
| --- | --- | ---: | ---: |
| bytes.mjs | Compare the raw prefix outside two edits, including a control that refuses lossy decoding. | 18 | 18 |
| compare.mjs | Prepend a labelled room, then reverse. Project a suggested entrance along a bent wall. | 26 | 26 |
| edit.mjs | Change W. Compare stationary columns, changing door widths with moving centres, and fixed-centre controls. | 51 | 28 |
| rewrite.mjs | Shared-wall pairs and repeated rows of rooms. Check successful writes, reversals, repeated operations and refusals. | 26 | 0 |
| scale.mjs | Rescale a room with a decimal zero at the origin. | 13 | 13 |
| directions.mjs | One station change on one of up to three levels. Reverse the comparison and check the signed page vector, names, counts and lock. | 48 | 0 |
| relative.mjs | Literal width edit and relative positioning. Compare bytes, coordinates, locks, area, successful writes and safe refusals. | 17 | 0 |
| placement.mjs | Same geometry, different reference. U1 is pending interpretation. | 1 | 0 confirmed |
| **Total** | | **200** | **85** |

Each of the six reduced failures also reproduced via the built CLI in a separate process. The first case in each family is included in these counts. Each randomized script uses a different offset from the same seed. The reported totals exclude exploratory probes. In particular, this sample does not estimate prevalence across arbitrary designs.

**Severity.** High covers lost source bytes, a false inventory, the wrong room or an erroneous lock that stops an edit. Medium covers an omitted displacement where the lock still protects the door. Low covers a numeric spelling change with no geometric effect. Finding numbers follow discovery order.

## Local verification

`npm ci` and `npm run build` completed. The first quick check flagged script formatting and a generated consumer list because the scripts imported the source entry. I formatted the scripts and used the built package for the independent recompiles. No generated file differs from the base. `docker-init -s -- npm run check:quick` then passed (8 files, 236 tests, 92 generated artifacts in sync). I checked the final selection with `npm run check:quick -- --list`, ran Biome on all nine scripts, and ran the four additional selected files separately (114 tests passed).

```sh
docker-init -s -- npm run check:quick -- --only test/label-placement.test.ts test/placement-errors.test.ts test/route-label-placement.test.ts test/label-placement-oracle.test.ts
```

The label placement oracle warned about a 51.1-second synchronous stretch and passed. No test timed out. The full suite was outside this audit.

## Confirmed findings

### F6 · High · Two writers silently replace bytes outside their edit

**18/18 non-UTF-8 inputs** (9 inline, 9 reroll). The same decoding step accounts for both writers. No matching card found. AF13 covers a separate command that already checks its input. The affected files have a single Latin-1 byte in a comment. This loss was not observed on valid UTF-8.

The following commands construct both minimal files byte for byte and reproduce the problem in a fresh directory. Use Bash with `arch` on PATH. The first line is a comment containing the byte E9, followed by LF. The commands only target the new samples.

```bash
mkdir sample-28 && cd sample-28 || exit 1
printf '# \351\nplan "P" {\nlet W = 3000\nroom at (0,0) size W x 2000\n}\n' > inline.arch
printf '# \351\nplan "P" {\nroom at (0,0) size 3000x2000\nroom at (3000,0) size 3000x2000\nroom at (6000,0) size 3000x2000\n}\n' > loop.arch
arch fix inline.arch --refactor inline-let:W --expected-hash "$(sha256sum inline.arch | cut -d' ' -f1)" --json
arch reroll loop.arch --write --expected-hash "$(sha256sum loop.arch | cut -d' ' -f1)" --json
head -1 inline.arch | od -An -tx1
head -1 loop.arch | od -An -tx1
```

Actual, both exit 0 with `ok:true,wrote:true`, respectively `replaced:1` and `applied:1`. Both first lines now read `23 20 ef bf bd 0a`. Recompilation yields the same SVG, default description and lint codes as the decoded input. Those checks miss the byte loss.

Expected either a refusal without writing or the unchanged prefix `23 20 e9 0a`. The let and every room start after that LF. No selected span reaches the first line. The original hash matches, so this is independent of stale input. As a control, `arch transform a.arch --scale 2 --json` on each original reports `invalid-text` and preserves the file.

**Trace.** `src/cli/source-hash.ts` → `readGuarded` hashes the buffer, then decodes it as UTF-8. E9 alone becomes U+FFFD. In `src/cli/commands-author.ts`, `fixRefactor` passes a round-trip check only to `relativeRoom`. Its let path and `cmdReroll` both send the whole decoded and edited string to `writeBack` in `src/cli/io.ts`.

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

### F3 · High · A stationary column trips a lock and blocks a valid edit

**11/17** algebraically stationary columns. RM9.470 covers a missed material change and RM9.458 a small real translation plus rethickening. Neither covers an invented displacement from arithmetic.

`a.arch` (in `b.arch` change the binding from 3000 to 3202)

```arch
plan "P" {
let W = 3000
room id=a at (0,0) size W x 3000
column id=c at (W*0.1-W/10,500) size 200x200
}
```

```sh
H=$(sha256sum a.arch | cut -d' ' -f1)
arch edit a.arch --room a --via W --set size.w=3202 --old 3000 --expected-hash "$H" --lock c --json
arch diff a.arch b.arch --json
arch impact b.arch --against a.arch --lock c --json
```

Actual, edit exits 2 with `reason:"lock-changed"`, `locks.changed:["c"]` and no source. Diff and impact both report the room resize **and** `column c moved less than 1 mm`. Impact exits 2 with `E_LOCKED_ELEMENT_CHANGED`. The reverse trips the lock too.

Expected only the room to widen by 202 mm (+0.606 m²), with a passing lock and the edited text returned. For every W, x = W/10 − W/10 = 0, y = 500. In binary64 the new x is about 5.68 × 10⁻¹⁴ mm. Substituting literal zero on each side produced that side's byte-identical SVG. [Analysis, changed rows](docs/analysis.md#impact--change-one-number-see-what-follows) says “Writing the same position another way is no change.”

**Trace.** `src/id-deltas.ts` → `keyOf` serializes the raw values. `src/impact.ts` → `indexElements` and `buildChanges` compare these fingerprints and the raw coordinates. `src/lock.ts` → `changeOf` accepts the movement row as sufficient. `src/edit.ts` → `edit` refuses the result.

### F4 · Medium · A simultaneous door slide disappears behind its width change

**17/17** with a sliding centre versus **0/17** with the centre fixed. This loses the displacement, although the door lock still fails correctly. RM2.2 covers a slide alone. RM9.458 covers concurrent changes of walls and room labels. Neither lists this door case.

`a.arch` (in `b.arch` set W to 4500)

```arch
plan "P" {
let W = 4000
room id=a at (0,0) size W x 3000
wall id=w exterior thickness 200 { (0,0) (6000,0) }
door id=d on w at W/2 width W/5
}
```

```sh
H=$(sha256sum a.arch | cut -d' ' -f1)
arch edit a.arch --room a --via W --set size.w=4500 --old 4000 --expected-hash "$H" --lock w --json
arch diff a.arch b.arch --json
arch impact b.arch --against a.arch --lock w,d --json
```

Actual, edit succeeds with both door reads marked `reported:true`. All three reports call d `resized` with detail `width 800 mm → 900 mm`. The door lock also gives only that detail (exit 2). Replace `W/2` by `2000` in both files and the door row is identical.

Expected the 500 mm room widening, unchanged wall and the width change as reported, **plus 250 mm right** (left in reverse). The centre goes from 2000 to 2250. Jambs change from [1600,2400] to [1800,2700], versus [1550,2450] with the fixed centre. [Edit one room](docs/edit-one-room.md#L44) says “The report lists what moved with the chain that moved it”. The single `let` edit moves the centre on the very same wall.

**Trace.** `src/diff.ts` → `diffOpenings` records width. `src/impact.ts` → `buildChanges` calls `openingDetail` for a resize and continues before the positional comparison. The row reaches `src/lock.ts` → `changeOf` and `src/edit.ts` → `edit` unchanged.

### F5 · Low · Transform rewrites zero even when every dimension stays put

**13/13** decimal-zero parents. RM9.7 describes whole-plan scaling. RM9.592 concerns preserving selected objects. No card found for this no-op rewrite.

`a.arch`

```arch
plan "P" {
room id=a at (0.00,0) size 3000x2100
}
```

```sh
# Run each on a fresh copy of a.arch
arch transform a.arch --scale 1.000001 --json
arch transform a.arch --scale 2 --json
```

Actual, first command exits 0, `changed:true`, `wrote:true`, `numbers.scaled:1`, `numbers.rounded:2`, `impact.changed:[]`. Its entire `changes` array is `[{"line":2,"col":15,"from":"0.00","to":"0"}]`. The written file differs by exactly those three deleted bytes. The second command writes `at (0,0) size 6000x4200`.

Expected under the audit's byte-preservation criterion, the first command should leave the file untouched and the second should keep `at (0.00,0)`. Both factors leave 0 exactly 0. At 1.000001 the new edges are 3000.003 and 2100.0021 mm, which round back to the original whole mm under [the transform rule](docs/cli-reference.md#archlang-transform). The first result has identical SVG, identical description and a passing room lock. This is avoidable source churn. The CLI promises that only numbers change and does not explicitly guarantee retention of equivalent numeric spellings.

**Trace.** In `src/cli/transform.ts`, `writtenMm` and `decText` remove trailing zeros. `scaleSource`'s local `change` compares strings. `src/cli/commands-transform.ts` → `cmdTransform` compares the full texts when deciding to write. The `rounded` counter includes dimensions that were rounded back and never rewritten.

## Checks without a confirmed defect

`rewrite.mjs` builds each pair independently from width, height, a neighbour's width and a factor. It checks the exact room boxes and the door's centre displacement and width. Each operation starts from the specified parent or the output of the inverse operation.

- `rename(source, offset, newName)` is the public editor API. The script applies the returned edits in descending offset order for a binding, a room referenced by another room and a wall referenced by a door. It checks the exact resulting bytes, unchanged dimensions, updated door endpoints in the access graph and refusal of a conflicting room id.
- `arch fix a.arch --refactor inline-let:W --json` and `extract-let:W=4000@all` (width varies) replace three reads each. `arch reroll a.arch --json` followed by `--write` replaces three to six rooms with one loop. A second write applies zero loops. Expected source strings are constructed separately, including comments, indentation and line endings.
- These equivalence checks compare the recompiled SVG, full default description and diagnostic and lint codes, severities and messages. The script also checks hashes and the actual output files. For scale factors 2 and 0.5 it checks the resulting geometry and an exact inverse. At 1.000001 the integer-only pairs stayed byte-identical.
- `directions.mjs` generates 2–5 rooms per storey, variable partition directions and furniture. It changes one named door or cased opening station by 100–700 mm. The expected page displacement is the station difference times the wall traversal sign on its axis. All 48 forward and 48 reverse comparisons target the correct element and level. Only lowest-storey edits trip the lock. The script checks `lowest_only` for repeated ids and does a self-comparison on every parent.
- `relative.mjs` directly widens one room 300 mm. The room's area change is 300 times its depth divided by 10⁶. Locking the neighbour allows the edit and locking the target rejects it. Separately, `fix --refactor relative-room:rightRoom` writes just the placement on nine enclosed pairs. Eight bare pairs refuse with `output-differs` because a lint span would shift. They retain all original bytes, as the [CLI rule for relative-room](docs/cli-reference.md#archlang-fix) requires.

## Unconfirmed as a defect

### U1 · Possible medium · Same wall and jambs, different attachment rule

One parent, excluded from confirmed counts. I found no card settling the difference between the host's identity and the rule selecting it. RM2.2 covers opening changes, including actual motion and a hinge change.

`a.arch`

```arch
plan "P" {
room id=a at (0,0) size 4000x3000
wall id=w exterior thickness 200 { (0,0) (4000,0) }
door id=d on w at 2000 width 900
}
```

In `b.arch` replace only `on w at 2000` with `on a.top at center`.

```sh
arch diff a.arch b.arch --json
arch impact b.arch --against a.arch --lock d --json
node --import tsx report/placement.mjs --binary
```

Both say `re-hosted: wall "w" → on a.top` and impact exits 2 with `E_LOCKED_ELEMENT_CHANGED`. The public `diffPlans` row gives `hostBefore` and `hostAfter` both as `wall "w"`. The centre stays at (2000,0), the jambs at x = 1550 and 2450, the same pair of spaces is connected and the SVG matches. The new dependency would matter on a later edit. In `src/diff.ts`, `diffOpenings` treats a change in the written relation as a host change. `src/impact.ts` → `openingDetail` and `src/lock.ts` → `changeOf` carry that through.

[Analysis](docs/analysis.md#L2365) says “Writing the same position another way is no change.” The type comment for `OpeningChange` also records relational placement as written. The evidence establishes the behaviour, but leaves the intended scope of this lock unclear.

**NEED-DECISION** Should a door lock protect the positioning rule as well as the resolved door? I recommend preserving the lock failure for the changed dependency and naming it a placement-rule change. Reserve “re-hosted” for a different wall or different connected spaces.
