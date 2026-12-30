# Release comparison, hunt 43

The reference is the npm distribution of `@chanmeng666/archlang@1.83.0`. The candidate is **9d9c5642b8dc467e2e31c322af8a0631005b638a**, built with `npm ci` and `npm run build` on Linux, Node 24.22.3, npm 11.19.1. Both manifests say 1.83.0. The report branch starts at 0f1ec11a3. All source and Unreleased line references below use the candidate. The tag v1.83.0 was used only to discover changed predicates.

**Release review.** Two new P2 issues, B1 and T1. Two new P3 release-note gaps, F1 and T2. D1 is a previously reported example with a remaining documentation gap. The Boolean-name restriction is already tracked. Among the 4,211 paired inputs, 69 exhibit the unannounced F1 edit behaviour. None showed a confirmed new drawing error. The other findings require separate focused controls or API checks. Differences alone affect 1,280 rows.

## Reproduction

Run from the report checkout with Node 24. Use a fresh scratch directory.

```sh
export OUT="$(mktemp -d)"
export RC="$OUT/rc" OLD="$OUT/base/node_modules/@chanmeng666/archlang"
git fetch --no-tags origin 9d9c5642b8dc467e2e31c322af8a0631005b638a
git worktree add --detach "$RC" 9d9c5642b8dc467e2e31c322af8a0631005b638a
(cd "$RC" && npm ci --no-audit --no-fund && npm run build)
npm install --prefix "$OUT/base" --ignore-scripts --no-audit --no-fund @chanmeng666/archlang@1.83.0
REAL=1 node report/errors.mjs
node report/errors.mjs span
REAL=1 node report/focus.mjs
node report/fixtures.mjs
node report/types.mjs
node report/geometry.mjs
for mode in core cli edit export
do
  node report/run.mjs "$mode" > "$OUT/$mode.jsonl"
done
node report/summary.mjs
node report/summary.mjs --paths
```

The optional row name in `node report/errors.mjs span` selects a row and prints exact inputs and diagnostics. Each row runs `node <root>/dist/cli.js compile - --json` or `validate - --intent <file> --json` for a brief. Imports use a real scratch file instead of stdin. The batch driver exposes each bundle's own `runCli` in memory by replacing just the final `void main();` with an export. `REAL=1` or selecting one row also checks status and complete JSON against fresh, unmodified CLI processes. No edits to either build.

## First pass over error gates

43 small controls. There are 12 new compile failures and two additional new validation failures. Each 0 → 2 appears individually below. The first nine are the known compatibility issue. They reproduce an announced restriction even where the old drawing was usable. Counting them as new independent defects would duplicate RM9.745 F1. No other loss of a correct plan was established in these controls.

| Row | Body inside `plan "P" { … }` | Candidate error, exit 2 | Unreleased and verdict |
|---|---|---|---|
| letTrue | `let true = 7` | E_PARSE | 196–198, known |
| letFalse | `let false = 0` | E_PARSE | 196–198, known |
| component | `component true() {} place true() as a at (0,0)` | E_PARSE | 196–198, known |
| param | `component c(false) {}` | E_PARSE | 196–198, known |
| fn | `let f(true) = 1` | E_PARSE | 196–198, known |
| loop | `for false in 0..1 { column at (0,0) size 100x100 }` | E_PARSE | 196–198, known. One iteration drew one column. |
| alias | `component c() {} place c() as true at (0,0)` | E_PARSE | 196–198, known |
| module | `import "lib.arch" as false` | E_PARSE | 196–198, known |
| named | `import "lib.arch": c as true` | E_PARSE | 196–198, known |
| assign | `max = 1` | E_ASSIGN_UNDEF | 199–200, expected. No authored binding. |
| jump | `let n = len(9007199254740994..9007199254740996)` | E_OUT_OF_RANGE | 201–202, expected. Two integers are due. The odd second integer is unrepresentable. |
| cross | `room polygon (-2000,0) arc (2000,0) radius 2000 cw (2000,-2500) (130,-1993) (-2000,-2500)` | E_ROOM_POLY_SELF_INTERSECT | 113–114, expected. 130² + 1993² = 3,988,949 < 4,000,000. Each adjacent outside point forces a crossing of the upper semicircle. |
| span | `grid 0 room id=r at (0,0) size 1200x4000 walls from rooms exterior 200.00025 partition 100` | E_INTENT_ROOM_DIMENSION | 221–225, expected. Only validation changes. |
| windowMax | `room id=r at (0,0) size 4000x3000 uses bedroom wall id=w exterior thickness 720 { (0,-360) (4000,-360) } window on w at 2000 width 800` | E_INTENT_NO_WINDOW | 35–37, expected. Only validation changes. |

`lib.arch` is `plan "L" { component c() {} }`. For span, use `{"roomDimensions":[{"room":"r","clearSpanMm":{"min":1000,"source":"brief"}}]}`. Both display 1000. The margin changes from 0 to −0.0005 mm. Subtracting two half walls gives 999.99975 mm. The exact deficit is half a 0.0005 mm unit, so rounding away from zero fails the minimum as announced.

For windowMax the brief is `{"roomsInclude":[{"concept":"bedroom","windows":{"min":0,"max":0}}]}`. The wall face is y = −360 + 720/2 = 0. The only room touches the window between x=1600 and 2400. The old count was 0 and the candidate reports “only 1 window(s) ... (needed 0–0)”. The count and advice to remove it agree with docs/intent.md 70.

For the known group, the old error list is empty. The new message is `"true" is a boolean literal. Choose another name.` or the same with `false`. P1 compatibility impact for previously drawable plans, documented and already under review. See `src/parser.ts` (`#declName`), `src/ir/expand.ts` (`expandScopeFrame` for assignment), `src/expr.ts` (`evalExpr`), `src/elements/room.ts` (`curvedSelfIntersects`) and `src/intent.ts` (`spanResidual`). Hunt 35 K01 concerns editor renaming to a built-in function, a different operation. No duplicate of the Boolean restriction in hunts 34–41.

### Other changed or potentially stricter gates

| Probe rows | Observed old → candidate | Basis |
|---|---|---|
| face, corner, grid | E_PARSE → E_WALL_FACE, E_WALL_FACE_CORNER, E_WALL_FACE_GRID respectively, all 2 → 2 | These are all three new catalogue errors. Lines 96–98. A diagonal, incompatible offsets at a joint and 50 mm on a 20 mm grid are invalid. |
| range | E_PARSE → E_OUT_OF_RANGE, 2 → 2 | Measured wall beyond the 33,554,432 mm model range, 96–98. |
| status, retaining, order | Duplicate clauses now give E_DUP_CLAUSE in place of parse errors. Reverse order 2 → 0. | 306–307 |
| glued, dot | E_PARSE → E_IMPERIAL_FORM plus E_ROOM_SIZE. E_DOTTED_DECL stays, local hint changes. | 199–203. The rejected literal recovers to zero per docs/language-reference.md 467–471, just like the spaced size. |
| retrace | E_ROOM_POLY_SELF_INTERSECT → E_ROOM_POLY_DEGENERATE | 113–114. Reversing the same arc encloses zero. |
| clear, short, derive, width | E_ROOM_SIZE, E_PARTITION_TOO_SHORT twice and E_WALL_BETWEEN_WIDTH persist | 242–246. 200 rounds to 0 on grid 500. The last three exceed the available run by 1 mm. |
| cycle | E_IMPORT_CYCLE persists | 119–125. The file imports itself. |
| unresolved | Both reject the source. A rooms=0 brief gains E_INTENT_UNMEASURED. | 182–185. A failed parse does not establish zero rooms. |
| area | Both report E_INTENT_TOTAL_AREA | 237–239. 2000.8 × 6250 = 12.505 m². |
| id, shadow, constant | Room ID true and shadowed max pass both. Assignment to false already fails both with E_ASSIGN_UNDEF. | 196–200 |

Further controls, also run on the installed CLIs with `REAL=1`, rule out changes in acceptance from the moved or reworded checks.

| Rows | Same verdict in both builds | Check |
|---|---|---|
| roof, roofWall | 2, E_ROOF_AMBIGUOUS and E_ROOF_WALL | Two paths form a triangle. Neither alone closes it. Only the first gets the new advice about unnamed walls, 108–110. |
| hinge | 2, E_WINDOW_CORNER | A right hinge on the right corner of the top edge has no jamb. |
| roomArea, impossible | 2, E_INTENT_ROOM_AREA, also E_INTENT_INFEASIBLE for impossible | 4 × 3 = 12 < 13 m². A 13 m² minimum exceeds the whole-plan maximum of 12. Updated explanation at 179–181. |
| window, fixture | 2, E_INTENT_NO_WINDOW and E_INTENT_FIXTURE_COUNT | One required, zero present. |
| links, cutoff | 0, advisory E_INTENT_NOT_ADJACENT and E_INTENT_NO_DOOR, then E_INTENT_UNREACHABLE | Two rooms with no doors. Separate control with an entrance below but no route up. See 186–189 and D1. |

Deduplication uses `docs/plans/product-roadmap/cards.md` and the REPORT.md files at hunt-34 through hunt-41, respectively 48d00c5b6, 3fd17c3c5, 124bd1a8a, 8c671aedd, 8d6066a0a, 498092189, 31c462ac3, c460a2685. Related solved work includes RM9.711, RM9.740, RM9.741 and RM9.745 F1/F2/F5/F7/F10.

## Confirmed issues after deduplication

### B1 · P2 · Surplus-room feedback asks for one unnecessary deletion

```arch
plan "P" {
  room at (0,0) size 2000x2000 uses hall
  room at (2000,0) size 3000x2000 uses bedroom
  room at (5000,0) size 2000x2000 uses storage
}
```

Brief `{"rooms":1}`. Run `node report/focus.mjs` (over and minusOne) or `node <root>/dist/cli.js validate - --intent brief.json --feedback --json`. Both exit 2 initially. The old advice acknowledged that “one extra circulation room (a hall/corridor) is allowed (policy B).” The candidate prints `2 rooms too many (expected 1, got 3). Reduce the count to 1.` Removing **only storage** passes both versions with two rooms, exit 0. One is the minimum number of removals needed for acceptance. Three rooms is the smallest such example with a positive target.

Docs/intent.md 308–311 says “The plan may have up to one extra room per storey if it has that many circulation rooms beyond those named in the brief.” There is one storey and one unnamed-in-the-brief hall. An exact-score target of one is valid. Feedback should distinguish it from the passing count of two. The check itself is correct. In src/intent.ts, `checkOne` passes the entire difference to `withRoomExcess` and `feedbackForViolation` treats it as the number to remove. Unreleased 186–189 promises the number to remove. The loss of the allowance in the advice is a regression. RM9.763 C covers the direction of the suggestion, without testing this allowance. RM9.766 concerns zero maxima. No duplicate in 34–41.

### T1 · P2 · A previously valid TypeScript call no longer builds

```ts
import { formatChecked } from "@chanmeng666/archlang";
['plan "P" {}'].map(formatChecked);
```

Run `node report/types.mjs`. The in-memory consumer imports each corresponding dist/index.js with the same NodeNext resolution, strict mode and no emit. The reference prints `consumer []`. The candidate produces **TS2345**. The relevant text is `Types of parameters 'options' and 'index' are incompatible. Type 'number' has no properties in common with type '{ preserveLineEndings?: boolean | undefined; }'.`

Array.map supplies a numeric index as argument two. The old unary callable can ignore that argument. The new optional object parameter rules out the callback assignment. A unary overload alongside the new signature would allow both documented call forms and preserve the old assignment. See docs/language-reference.md 72–73 for the LF default and docs/testing.md 209 for the release compatibility policy. Unreleased 46–52 covers the option but misses this source incompatibility. The repository's own type variance comparison reports zero findings here. The consumer demonstrates the gap. Location is `src/format.ts:178`, `formatChecked`. No matching card or hunt 34–41 finding. Callers can use `.map(s => formatChecked(s))` today.

### F1 · P3 · Thick-wall backing changes the default fix without a release note

```arch
plan "P" {
  wall partition thickness 900 { (0,0) (3000,0) }
  furniture wc at (1000,-1050) size 400x600
}
```

Run `node report/fixtures.mjs`, or `lint - --strict --json` and `fix - --dry-run --json` on both CLIs. The old lint code is W_FIXTURE_FLOATING with no applied edit. The candidate returns W_FIXTURE_BACK_TO_ROOM and a machine-applicable `rotate 180`. Lint after that change is empty. Moving the piece to y=450 changes strict lint **2 → 0** with no rotation needed. At y=−1051 both still report floating.

The wall occupies −450 to +450. At −1050 the WC ends at −450. Its bottom touches the wall, so the turn is correct per docs/error-codes.md 5028, which places the unrotated back at the top. At +450 the top already touches. The issue is the missing warning and automatic-edit migration note. Unreleased 173–178 is about wet-room enclosure. Lines 273–275 cover openings. This case has no room and no opening. The effect reaches an ordinary `fix`, even without `--unsafe`. See `backingScan` in src/fixture-orientation.ts, `fixtureFloating` and `fixtureBackToRoom` in src/lint/rules/furniture.ts. Related implementation e5fcaa755 came from RM9.761, whose card describes enclosure. RM9.545 covers curved walls. No matching omission in 34–41.

This affects 21 generated inputs, all `wet-` with suffixes 009, 012, 019, 020, 033, 037, 046, 050, 055, 063, 068, 071, 082, 092, 094, 109, 112, 119, 137, 139 and 140. Their 900 mm walls also have a 50 mm collision. Rotating fixes orientation only. The small case above removes that confounder.

### T2 · P3 · Public declaration additions missing from the release notes

Run `node report/types.mjs` on the two declaration trees. The following optional members were absent in npm. They appear in the corresponding public interfaces, so a consumer using `keyof` sees them. No plan is required. For example, `const key: keyof AssertionResult = "excessRooms"` becomes valid.

| Added member | Implementation | Nearest Unreleased lines |
|---|---|---|
| `ParseCtx.failCode?(code: string, msg: string): never` | src/registry.ts and src/parser.ts, parser context and `#fail` | 96–98 cover measured walls only |
| `AssertionResult.excessRooms?: number`, `cutOffStorey?: true` | src/intent.ts, `withRoomExcess` and the reachability check | 186–189 describe advice |
| `IntentViolation.floorAssumption?: string` | src/intent.ts, capacity proof and `feedbackForViolation` | 179–181 describe the assumption |

Expected under this audit's release-note rule is a public API note distinguishing an optional plugin hook and three **non-enumerable** metadata fields from JSON keys. For example, validating one bedroom against a limit of zero yields `assertions[0].excessRooms === 1` only on the candidate. Both JSON objects omit the property. No removal or runtime failure inferred. No matching public-type omission in the cards or hunts 34–41.

## Public type inventory

The TypeScript AST comparison removes comments, includes support declarations and compares every exported binding in all three package entry points. Root exports 816 → 817. The only added root export is `lintAfterCompile` (311–313). No removed name. Share 15 → 15 and link 9 → 9 have identical declarations. All three pairs returned `[]` from `compareTypeSurfaces`.

Beyond T1 and T2, the changes are expected. `FormatResult.lineEndingConflict` follows 46–52. `WallNode.face` and the keyword table implement 96–98. `World.entry/isEntry` and `ResolveCtx.file` follow 119–125. `SceneSummary.schedule_outdoor_totals` follows 153–156. Three description literals under `INTENT_JSON_SCHEMA` explain the maximum-only count at 186–187. `suggestTopology` adds its optional callback at 268–272. Supporting declarations carry array error state (`Value`, 204–205), rectangle sizes (`RoomDatums`, 242–246) and analytic edges (`RoomBox` and `RoomShape`, 173–176).

## Targeted CLI changes

`REAL=1 node report/focus.mjs` checks the following changes against the real binaries. These small controls stay outside the file, documentation and random denominators.

- One hall with a maximum of zero bedrooms now passes, 2 → 0. One bedroom with an explicit 0–0 range still fails but the advice changes from adding a bedroom to reducing the count to zero. Both match 186–189. B1 is the exception.
- `plan "P" { wall id=w exterior thickness 200 { (0,0) (5000,0) } window at (2000,0) width 800 wall bad }` gives **lint --strict 0 → 2** with W_WINDOW_OFF_WALL. Replacing window with opening gives **0 → 2** with W_OPENING_OFF_WALL. The door control stays 2. Each missing reference really has no matching wall. Standalone lint adds exactly one diagnostic per missing host. `lintAfterCompile` omits it. Expected under 285–287 and 311–313.
- For lint, validate and compile, one expected warning keeps strict exit 0. With `--hide-expected`, all three change from unknown flag (3) to 0, `hidden_expected:1` and empty diagnostics. Expected under 19–24.
- `fmt - --json` preserves CRLF instead of emitting LF. With a CR-only source and a backslash followed by CR inside the quoted plan name, **0 → 2**, `refusal:"readback"`, `changed:false`. A literal CR in the old reprint would split the string. Expected under 46–52.

## Unconfirmed as a new defect

Serializing and parsing a result before `feedbackForResult` loses the new excess metadata and predicate identity. The limit control gets advice to add a bedroom even on the candidate. The serialized path already gave that answer in npm. Docs/intent.md 536–537 describes feeding the result directly to the function. Both releases also say “no room” for “needed 2, found 1” (noRoom).

## Duplicate with a remaining release-note gap

**D1 · P3**. Hunt 38 M4 and RM9.786 M4 already identify the broken example. The implementation has improved. `node report/fixtures.mjs` runs `explain E_INTENT_NOT_ADJACENT` and checks the examples. With two adjoining 3000 × 3000 rooms a and b and walls from rooms, the old `door between a and b` gives E_PARSE, exit 2. The new `door between a and b at center width 800` and its opening variant both give exit 0 in both builds. The shared clear run is 3000 − 2 × 100 = 2800 mm. See src/error-catalog/intent.ts, E_INTENT_NOT_ADJACENT, and src/cli/commands-meta.ts, cmdExplain. Unreleased 186–189 describes a window example, leaving the door and cased opening corrections unmentioned. Counted once as a documentation omission. No further duplicate in the other seven reports.

## Paired sweep

The scripts compare **4,211 input occurrences** (4,180 unique byte strings). 3,110 unique sources compile on npm, 3,118 on the candidate. The broader count includes invalid diagnostic examples, grammar fragments and repeated source in different contexts. All 1,800 generated drawings are distinct. Every mode covers every row. No previously accepted input stopped compiling in this sweep. No previously passing brief failed. The small targeted cases above have separate denominators.

| Input source | Rows | npm compiled | RC compiled | Any difference |
|---|---:|---:|---:|---:|
| All tracked .arch files | 720 | 709 | 709 | 69 |
| Markdown arch fences including nested examples | 823 | 158 | 159 | 49 |
| Additional plan wrappers on arch fragments | 649 | 420 | 427 | 39 |
| Unlabelled and text fences with language statements | 108 | 12 | 12 | 1 |
| Additional plan wrappers on those fragments | 93 | 23 | 23 | 8 |
| Inline plan literals | 18 | 14 | 14 | 0 |
| Random | 1,800 | 1,800 | 1,800 | 1,114 |
| **Total** | **4,211** | **3,136** | **3,144** | **1,280** |

The file scan includes all six directories from test/helpers/corpus.ts (153 files), as well as every other tracked .arch file. The Markdown scan covers 380 tracked .md and .mdx files. It uses `extractArchBlocks`, an extra nested-fence pass and the syntax filters in `report/inputs.mjs`. It does not execute code in prose or host-language examples. The fixed xorshift32 seed is 0x43ad2026. Each family contributes 150 plans. Differences in any mode by family are corner windows and door 0, thick face 104, auto dimensions 150, attic 74, stair 0, wet 92, furniture 108, shared partition 150, outdoor 150, obstructing column 133, curved wall 150 and near a wall end 3.

For a single pair use `node report/run.mjs core wet-009` or substitute another mode and ID. This prints the generated source and the full paired values, with SHA-256 for renderings. For batch runs the per-row JSONL records the input hash, errors, exit statuses and changed fields. The summary verifies row alignment across modes. In `--paths`, [] means any index and # means a length change. Counts overlap. A change of order alone is tracked too.

## Independent geometry checks

Run `node report/geometry.mjs`. It reads the seed coordinates and compares derived numbers and identities against each library. It makes 1,500 checks across 1,050 of the same generated plans. There were zero candidate misses. The old misses below include an absent field.

| Property, 150 checks each | Old misses | Why the change is expected (Unreleased) |
|---|---:|---|
| Face room has an entrance / owns the window | 104 / 104 | Inner edge is at half thickness. Door and window lie on the enclosing wall with that room immediately inside. 273–275, 297–302 |
| Wet room has an entrance | 92 | Same contact test. Enclosure warnings also follow 173–178. See F1 separately for the fixture. |
| Top dimension chain | 150 | dims-000 ends at 6499, past the inner face at 6814 − 410 = 6404. Old [720,6864] becomes [720,6044,820]. Clear span is 6814 − 360 − 410. 111–112 |
| Full shared opening | 5 | pair-046 has 4923.2 − 900 = 4023.2 mm available and asks for exactly that. The whole opening flag and dimensions change in 046, 056, 082, 096 and 133. See docs/analysis.md on `open.whole` and 242–246. |
| Outdoor total / rectangular polygon area | 150 / 0 | One listed patio has area width × depth. The room has area 2000.8 × 6250 = 12.505 m², printed as 12.51 on both in this orientation. 153–156, 237–239 |
| Doorway clear width / two rooms on opposite faces | 130 / 100 | column-000 spans y=1582…2418, blocked at 2070…2270. Longest interval is max(488,148) = 488 mm, previously 836. 279–280 and 273–275 |
| Door swings toward room on arc | 150 | At (3000,0) the tangent is vertical. The room occupies x ≥ 3000, so the leaf must swing out from the circle. JSON swing in → out and the chair is in its path. 230–236 |

### F1 extent across commands

The 21 `fix` edits above are a subset of **69** different `repair` output hashes in the wet group. See `node report/run.mjs edit wet-001`. In that case the bottom wall face is 5918 − 720/2 = 5558. Both versions move the WC down from y=4918 to 4958 so that 4958 + 600 = 5558. Only the candidate also turns it 180 degrees. See src/repair.ts, `orientationVerdict` and `repairStorey`. This is one missing release note, affecting 69/1800 generated plans (3.83%) through the edit commands. No evidence of a wrong rotation in this sample.
