# Intent and plan audit

At `f405442b7e857c0c6115d27964a78286b5cf5f1a` on Linux with Node 24.22.3, five issues can produce a false proof or reverse a requirement. The direct proof API double-counts a multi-purpose room (A). A 0.1 mm translation changes two area verdicts (D). Three hard keep checks can pass below the required precision (F, G, H). The other new findings concern feedback and scoring. The expectation and display checks agreed with the independent counts.

All drawings and briefs here are synthetic. No live evaluation, services or external plans were used. CLI excerpts retain relevant fields with whitespace condensed. From the repository root, run the following to reproduce the full audit, including a duplicate-input check across all six scripts.

```sh
npm ci
npm run build
node --import tsx report/run.mjs
```

Append `--full` to print the complete JSON from the reduced CLI replays. Run any one row below after building to reproduce just that campaign. The random generator is a 32-bit linear congruential generator in [common.mjs](report/common.mjs). Controls are checked with assertions. Observed differences are counted so a future fix can reduce the reported totals.

## Counts and scope

**925 of 3,208 generated plans affected. Thirteen new findings and one existing card.** Of these, 861 plans exhibit a new finding and 64 reproduce only RM9.683. The two questions at the end are excluded.

| Reproduction | Seed | Plans | Affected | Findings |
|---|---:|---:|---:|---|
| `node --import tsx report/proof.mjs` | 23 | 512 | 248 | A 124, B 57, C 67 |
| `node report/geometry.mjs` | 2302 | 608 | 111 | D 54, E 57 |
| `node report/keeps.mjs` | 2303 | 1,304 | 299 | F 11, G 216, H 13, I 64. Five have F and G. |
| `node --import tsx report/expect.mjs` | 2304 | 144 | 0 | 1,152 CLI calls |
| `node --import tsx report/brief.mjs` | 2305 | 416 | 139 | J 43, K 64, L 32 |
| `node report/follow.mjs` | 2306 | 224 | 128 | M 64, N 64 |

A plan is a distinct generated source across all campaigns. Each campaign checks the requirements it generates. The counts exclude reductions, controls made by editing an already counted drawing, reruns and exploratory probes. Affected means at least one confirmed discrepancy on the original or its prescribed follow-up. A legitimate brief miss alone is never an issue. The generators deliberately concentrate on boundaries and ambiguous inputs. These proportions do not estimate field prevalence.

Findings are grouped by cause across commands and sorted by impact. P1 means a false proof or wrong gate, P2 an incorrect corrective action, assertion score or diagnostic, P3 a reporting discrepancy. Card comparisons use [cards.md](docs/plans/product-roadmap/cards.md) at the base revision, including completed cards. Related work is distinguished from an existing report of the same defect.

## Confirmed

### A · P1 · One compound label defeats a capacity proof

[Mixed room](report/mixed.arch)

```arch
plan "P" { room at (0,0) size 2000x2000 label "Bedroom Kitchen" }
```

Run `node --import tsx report/proof.mjs` (section A). The script calls the offline library directly. R0 and R1 ask for at least 4 m² for bedroom and kitchen respectively. T caps the total at 4 m². All three requirement objects are printed.

```text
proveInfeasible: rule: 'capacity', conflicts: [ 'R0', 'R1', 'T' ]
reason: 'the stated per-room minima demand 8 m² of floor, above the stated ceiling of 4 m²'
checkFidelity: ok: true, compiled: true, drifted: []
```

The correct proof list is empty. Both words occur literally in the one label. Each independent filter returns the same 2000 × 2000 mm room, so both readings and the total are 4 m². This reproduces even without using a room type or authored use to bridge concepts. It concerns the direct proof API used by fidelity. The separate one-room-one-concept assignment in CLI intent would require two rooms.

`src/intent-feasibility.ts` (`conceptsMayOverlap`, `proveInfeasible`) compares vocabulary entries pairwise and adds supposedly disjoint demands. `eval/fidelity.ts` (`scopeRooms`, `checkRequirement`, `checkFidelity`) filters each scope independently through `src/intent-concepts.ts` (`roomMatchesConcept`). The proof's own contract says “Returns `[]` for a satisfiable set.” **No duplicate found.** RM9.3 introduced proofs. RM9.671, RM9.684 and RM9.689 concern CLI intent and assignment.

### D · P1 · Translating a rectangle by 0.1 mm reverses both area gates

[Plan](report/shift.arch), [minimum](report/min.json) and [maximum](report/max.json)

```arch
plan "P" { room id=a at (0.1,0) size 2000.1x3005 }
```

```sh
node dist/cli.js validate report/shift.arch --intent report/min.json --json
node dist/cli.js validate report/shift.arch --intent report/max.json --json
node dist/cli.js score report/shift.arch --brief report/min.json --json
node dist/cli.js score report/shift.arch --brief report/max.json --json
node report/geometry.mjs
```

Each brief applies the same bound to room a and to the total. The script also reruns each after changing only the x origin to 0.

| Bound | At x = 0.1 mm | At x = 0 mm and expected at both positions |
|---|---|---|
| min 6.010301 | exit 2, 1/3, score 0.3333, `E_INTENT_ROOM_AREA` and `E_INTENT_TOTAL_AREA` | exit 0, 3/3, score 1 |
| max 6.0103 | exit 0, 3/3, score 1, `violations: []` | exit 2, 1/3, score 0.3333 |

Exit codes in the table refer to validate. Score exits 0. The minimum diagnostic says `total 6.0103 m² outside [6.010301, ∞] (floor)`. Exact arithmetic gives 2000.1 × 3005 = 6,010,300.5 mm². [The intent contract](docs/intent.md#the-shape) says “An exact half mm² rounds up.” The correct value is 6,010,301 mm². The 54 affected draws each failed both ways, counted once. All 512 independent size checks passed.

`src/describe/rooms.ts` (`roomSummaries`) builds `floor_polygon` from `src/geometry/room-ring.ts` (`roomCorners`, `roomRing`). The right edge becomes 2000.1999999999998. `src/intent.ts` (`ringAreaMm2`, `exactRoomMm2`, `exactRoomArea`, `exactTotalFloorArea`) preserves that error in the decimal calculation before rounding. **No exact duplicate found.** RM9.671 and RM9.651 are related completed area cards. Neither lists this translation-dependent half-mm² case. RM9.605 is about net aggregation.

### F · P1 · Coverage and FAR lose a half-millionth

[Plan](report/ratio.arch)

```arch
plan "P" {
  site { boundary (0,0) (10000,0) (10000,10000) (0,10000) }
  wall exterior thickness 200 { (1000,1000) (3750,1000) (3750,2925) (1000,2925) close }
  keep site coverage max 6.2687% hard
  keep site far max 0.062687 hard
}
```

Run `node dist/cli.js validate report/ratio.arch --strict --json`.

Exit 0, `"ok":true,"diagnostics":[]`. Both hard rows return `"holds":true,"measured":0.062687,"limit":0.062687,"residual":0` (fields selected). Either keep reproduces alone.

The exterior faces enclose (2750 + 200) × (1925 + 200) = 6,268,750 mm². Covered and total floor are identical here. Dividing by the 100,000,000 mm² lot gives 0.0626875, exactly 62,687.5 millionths. The specified millionth lattice and the implementation's Math.round give 62,688 at the exact tie. Both rows should measure 0.062688 with residual −0.000001, `holds:false`, `W_KEEP_VIOLATED` and strict exit 2.

`src/keep-site.ts` (`measureSiteKeeps`, `ratioQ`) divides before scaling. The product is 62687.49999999999 in binary floating point. See ADR 0038, coverage and floor area ratio. **No duplicate found.** RM9.9 concerns the introduction of site constraints. RM9.683 concerns other forms.

### G · P1 · A hard setback passes even when its own row shows a shortfall

[Plan](report/setback.arch)

```arch
plan "P" {
  site { street north boundary (0,0) (10000,0) (10000,10000) (0,10000) }
  wall exterior thickness 200 { (1000,1000) (4000,1000) (4000,4000) (1000,4000) close }
  keep site setback front 900.0005 hard
}
```

Run `node dist/cli.js validate report/setback.arch --strict --json`.

Exit 0, no diagnostics. The row says `"holds":true,"residual_mm":0` and `"required_mm":900.001,"measured_mm":900`.

The north edge is at y = 0. The north wall's outer face is exactly 1000 − 100 = 900 mm away. Against the authored 900.0005 mm the residual is −0.0005. [Keep datums](docs/language-reference.md) specify `sign(v)·round(|v|·1000)`. This is −1 tick, so expect −0.001 mm, a broken hard keep and strict exit 2. ADR 0038 explicitly puts the difference on that lattice once.

`src/keep-site.ts` (`measureSiteKeeps`) passes `d - w.mm` to `src/keep.ts` (`halfOf`, `lattice`). Here the difference is −0.0004999999999881766. **No duplicate found.** Unlike RM9.683's min-clear case, this subtraction precedes rounding. The ratio path in F is independent.

### H · P1 · A derived right edge loses a half-tick before fixed comparison

[Plan](report/fixed.arch)

```arch
plan "P" {
  room id=a at (0.1,0) size 2000.1x3000
  keep fixed a.right at 2000.1995
}
```

Run `node dist/cli.js validate report/fixed.arch --strict --json`.

Exit 2 due to `W_ROOM_DISCONNECTED` and `W_NO_ENTRANCE` only. The row reports `"keep":"fixed a.right at 2000.2","grade":"hard","holds":true,"residual_mm":0`.

With walls and a door to remove the unrelated warnings, the same hard keep passes strict validation with exit 0 and `"summary":"no warnings"`. Expect exit 2.

```sh
sed '/  keep/i\  walls from rooms exterior 100 partition 100\n  door on a.bottom at center width 800' report/fixed.arch | node dist/cli.js validate - --strict --json
```

Grid is off. Exact x + width = 2000.2. Subtracting the unsnapped 2000.1995 gives +0.0005 mm, which becomes +0.001 mm. Expect `holds:false` and an additional `W_KEEP_VIOLATED`. [The language reference](docs/language-reference.md) says “the keep's own `<mm>` is never snapped” and specifies sign-symmetric residual rounding.

`src/keep-measure.ts` (`readLine`, `measureFixed`, `diffH`, `decimalDifference`) forms x + width as 2000.1999999999998. Decimal subtraction starts from that value. **No duplicate found.** RM9.683 lists equal-looking printed values on other forms. This fixed verdict itself is wrong. D involves the polygon area calculation, which this path never reads.

### B · P2 · A decimal equality crosses the strict proof threshold

[Plan](report/edge.arch) and [brief](report/edge.json)

```arch
plan "P" { room at (0,0) size 1010x1000 label "Bedroom" }
```

```sh
node dist/cli.js validate report/edge.arch --intent report/edge.json --feedback --json
node dist/cli.js score report/edge.arch --brief report/edge.json --json
```

Both list `E_INTENT_INFEASIBLE` before `E_INTENT_TOTAL_AREA`. Validate exits 2 with `"satisfied":2,"total":3`. Score exits 0 with `"score":0.6667`. The proof says `1 "bedroom" × at least 1.01 m² = 1.01 m² of rooms, above the total floor area of at most 1 m²`.

Keep the total-area failure, fraction and exits. Omit the proof and its relaxation prompt. [An impossible brief](docs/intent.md#an-impossible-brief) requires “more than 0.005 m² per room it counts plus 0.005 m²”. Exactly 1.01 − 1 = 0.010 m² equals the one-room allowance. In JavaScript that subtraction is 0.010000000000000009. The exact bands still conflict. This issue is confined to the threshold for reporting a proof.

`src/intent-feasibility.ts` (`slackM2`, `exceeds`, `proveInfeasible`) and `src/intent.ts` (`validateIntent`, `infeasibleViolation`). **No duplicate found.** RM9.3 is the original feature. RM9.651 and RM9.671 cover area display and measurement, separate from this proof threshold.

### C · P2 · A surplus bedroom prompts the author to add another

[Plan](report/extra.arch) and [brief](report/extra.json) with `count.max = 1`

```arch
plan "P" {
  room at (0,0) size 2000x2000 label "Bedroom"
  room at (3000,0) size 2000x2000 label "Bedroom"
}
```

```sh
node dist/cli.js validate report/extra.arch --intent report/extra.json --feedback --json
node --import tsx report/proof.mjs
```

Exit 2. `E_INTENT_ROOM_MISSING` says `no room matching concept "bedroom" (needed 1–1, found 2)`. The feedback starts `Add a room for "bedroom"`. The script inserts `room at (6000,0) size 2000x2000 label "Bedroom"` before the closing brace and rechecks via stdin. Exit 2 again, now `needed 1–1, found 3`, still asking for an addition.

The failure is correct. The message should identify the excess and advise reducing the matching count by one. The [assignment rule](docs/intent.md#concept-matching) gives every matching bedroom to this only entry. The excess grows from 1 to 2 when following the prompt.

`src/intent.ts` (`checkRoomExists`, `blame`, `feedbackForViolation`) uses the shortage text for both sides of a band. **No duplicate found.** RM9.684 and RM9.689 cover room assignment. This case has one possible assignment.

### E · P2 · Repair describes a local cycle as impossible placement

[Plan](report/cycle.arch)

```arch
plan "P" {
  wall partition thickness 200 { (0,0) (0,3000) }
  furniture box at (600,800) size 1000x800
  furniture id=b box at (0,800) size 600x800
}
```

```sh
node dist/cli.js repair report/cycle.arch --json
sed 's/(0,800)/(2000,800)/' report/cycle.arch | node dist/cli.js validate - --strict --json
sed 's/(0,800)/(2000,800)/' report/cycle.arch | node dist/cli.js repair - --json
```

All exit 0. First repair returns `changed: false` with this unresolved reason for b.

```text
can't be placed without conflict — it cycles between 2 positions ((0,800) ↔ (100,800)); parked on the lowest of them, adjust manually
```

The witness gives `summary: "no warnings"` and `unresolved: []`. The wall ends at x = 100 on this side and the first piece spans [600,1600]. The same b fits at [2000,2600]. Only its x changes. The correction should report exhaustion of those two local moves. No automatic search or relocation is required.

`src/repair.ts` (`computeWallPush`, `computeOverlapPush`, `repairStorey` at `cycleNote`) treats a repeated move as evidence about all positions. **No duplicate found.** RM9.54 and RM9.637 address output validity and harmful edits. This is the explanation given when no edit ships.

### J · P2 · The suggested window statement does not parse

[Plan](report/window.arch) and [brief](report/window.json) requiring one window in room `a`

```arch
plan "P" {
  room id=a at (0,0) size 3000x4000
  walls from rooms exterior 200 partition 100
}
```

```sh
node dist/cli.js validate report/window.arch --intent report/window.json --feedback --json
node --import tsx report/brief.mjs
```

The first command exits 2 with `E_INTENT_NO_WINDOW`. The script repeats it over stdin and inserts each trial before the closing brace. The first prompt reads

```text
Add a window to the "a" room — e.g. `window on <wall> at <pos>` (only 0 window(s) in room(s) matching "a" (needed 1)).
```

Filling both slots gives `window on a.top at center`. Exit 2, `E_PARSE`, `` This window has no `width <mm>`: expected "width" but found "}" ``. With `window on a.top at center width 900`, exit 0, no intent misses. The [window grammar](docs/language-reference.md#window) requires `width <mm>` after the position. The witness leaves 1050 mm at either end of the 3000 mm run.

`src/intent.ts` (`feedbackForViolation`, `E_INTENT_NO_WINDOW`). **No duplicate found.** RM9.569 concerns daylight eligibility. The count is right here, the sample edit is incomplete.

### K · P2 · A rejected room earns full credit for a zero-room brief

[Plan](report/broken.arch) and [brief](report/zero.json) containing `{"rooms":0}`

```arch
plan "P" { room id=a at (0,0) size 0x3000 }
```

```sh
node dist/cli.js validate report/broken.arch --intent report/zero.json --json
node dist/cli.js score report/broken.arch --brief report/zero.json --json
```

Validate exits 2 with `E_ROOM_SIZE`. Its intent block and score both have `"ok":false,"satisfied":1,"total":1,"violations":[]`. Score exits 0 with `"score":1`, `"holds":false`, `"unmeasured":[]`.

Keep the compile error and exit codes. No count is available on a failed resolution. Expect 0/1, score 0, and an unmeasured `/rooms`. [Gating vs. advisory](docs/intent.md#gating-vs-advisory) lists “the plan did not resolve” under `E_INTENT_UNMEASURED`. The comment on `validateIntent` also says “every gating assertion fails naturally”. The numeric meter currently rewards failure even though the overall gate stays red.

`src/intent.ts` (`checkOne`, room-count branch, `validateIntent`, `intentScope`) reads an empty fallback as a measured zero. `src/cli/commands-analyze.ts` (`cmdScore`) reports the resulting fraction. **No exact duplicate found.** RM9.671's completed total-area work guards against the same failure mode for area.

### M · P2 · Interior doors cannot reach a storey with no arrival

[Plan](report/entry.arch) and [reachability brief](report/entry.json)

```arch
plan "P" {
  level 0 {
    room id=a at (0,0) size 3000x4000
    walls from rooms exterior 200 partition 100
    door on a.bottom at center width 800
  }
  level 1 {
    room id=b at (0,0) size 3000x4000
    room id=c at (3000,0) size 3000x4000
    walls from rooms exterior 200 partition 100
  }
}
```

```sh
node dist/cli.js validate report/entry.arch --intent report/entry.json --feedback --json
node report/follow.mjs
```

The script checks three variants over stdin. All exit 0 because reachability is advisory. Initially 0/1, `E_INTENT_UNREACHABLE`. The message says `Add interior doors to connect the unreachable room(s) to the rest of the plan` and identifies `no way into storey(s): 1`. Adding `door between b and c at center width 800` upstairs gives the same 0/1 and advice. Adding `door on c.top at center width 800` there as well gives 1/1.

There is only one possible interior room pair upstairs. Even its complete graph has no path from a. [Reachability](docs/intent.md#the-shape) requires “its own exterior door, or a stair/lift/escalator from a room you can reach”. First advise a valid arrival, then connect rooms on that storey. The exterior door tests only how the graph models an arrival.

`src/intent.ts` (`checkOne`, `feedbackForViolation`). The former distinguishes a cut-off storey, the latter always recommends interior doors. **No duplicate found.** RM9.671 concerns building-wide reachability counts. Here the reachability verdict is correct.

### N · P2 · The CLI describes a conditional area proof as forbidding every edit

[Plan](report/shared.arch) and [brief](report/shared.json) with two rooms of at least 12 m² each and a 21 m² total cap

```arch
plan "P" {
  room at (0,0) size 4000x3000 label "Bedroom"
  room at (4000,0) size 4000x3000 label "Kitchen"
}
```

```sh
node dist/cli.js validate report/shared.arch --intent report/shared.json --feedback --json
sed 's/(4000,0)/(3000,0)/' report/shared.arch | node dist/cli.js validate - --intent report/shared.json --feedback --json
```

Initially exit 2, 4/5, `E_INTENT_INFEASIBLE` then `E_INTENT_TOTAL_AREA`. The prompt says “These numbers cannot all hold, so no edit to the plan meets them”. The single edit above gives exit 0, 5/5 and no intent violation. It also produces **`W_ROOM_OVERLAP`**. This is a witness for plain intent only. It would fail strict validation.

The disjoint lower bound of 24 is correct for the first drawing. The second drawing has an intersection of 1000 × 3000 mm. The union is 12 + 12 − 3 = 21 m². [An impossible brief](docs/intent.md#an-impossible-brief) explicitly allows that accounting when overlap is reported. Qualify the refusal as applying to separate floors. The issue is the universal wording. It does not imply that a designer should overlap rooms.

`src/intent.ts` (`validateIntent`, `infeasibleViolation`, `feedbackForViolation`) chooses the mode of `src/intent-feasibility.ts` (`proveInfeasible`) from the current diagnostics, then drops that condition from the advice. **No duplicate found.** RM9.607, RM9.612 and RM9.671 concern measurement or overlap arithmetic. This case needs no rounding. A uses a single room under independent concept filters.

### L · P3 · Unasked score dimensions appear perfect

[Plan](report/only.arch) and [area-only brief](report/only.json)

```arch
plan "P" { room id=a at (0,0) size 3000x4000 }
```

Run `node dist/cli.js score report/only.arch --brief report/only.json --json`. Exit 0, `"subscores":{"rooms":1,"labels":1,"area":1,"adjacency":null}`.

Only total area is asserted. 3000 × 4000 mm gives 12 m² against a cap of 20. The overall 1/1 and area subscore are correct. [The CLI contract](docs/intent.md#from-the-cli) says “a dimension the brief never asserts is `null`”. Read literally, rooms and labels should both be null, like adjacency.

`src/intent.ts` (`projectSubscores`) explicitly defaults these two fields to 1. This confirms a documentation/API disagreement. The code comment indicates a deliberate scoring convention. **No duplicate found** in cards.md.

## Existing card reproduced

### I · P2 · Minimum clear span rounds the operands separately

[Plan](report/clear.arch)

```arch
plan "P" {
  room id=a at (0,0) size 2500.0004x3000
  keep min clear a 2500.0006
}
```

Run `node dist/cli.js validate report/clear.arch --strict --json`.

Exit 2, including `W_KEEP_VIOLATED`. The row reports `"holds":false,"residual_mm":-0.001,"measured_mm":2500`. The unbounded rectangle is intentional. A keep can measure to its bare edge. No brief clear span is asserted.

The shorter interval is 2500.0004 mm. The raw shortfall of 0.0002 mm rounds to zero, so the keep should hold under the single-rounding rule in the language reference. The unrelated entrance and disconnected-room warnings remain.

`src/keep-clear.ts` (`clearSpan`) and `src/keep-measure.ts` (`measureMinClear`) subtract separately quantized values. **Duplicate of RM9.683, second bullet.** Included once in affected counts and excluded from new issues.

## Additional checks and controls

The keep campaign includes 128 draws each for a six-keep combination (align, equal width and depth, offset, fixed centre and on axis), two-level stacked edges and a walled clear span compared separately with the brief. These ordinary integer cases agreed. Further draws target site ratio, setback and submillimetre boundaries. Each generated row is also cross-checked against the number of hard keep warnings.

The two-room campaign calls the CLI dispatcher with in-memory plan input and a temporary brief under `report/`, removed on completion. A 100 mm integer grid defines the dimensions. Two outer wall halves subtract 200 mm from the combined width and depth for gross internal area. One outer face and half a partition subtract 150 mm from the first room's width for clear span. A door in the common wall gives adjacency. Both an exterior entry into a and the interior door are necessary and sufficient for reachability here. The top window faces N, W, S or E for north up, right, down or left. One toilet counts as one WC. The script checks all **4,480** individual outcomes on 320 plans, their gates, violation codes, four subscores, the score fraction and exits. All agreed with the independent calculations. All 164 concrete adjacency door suggestions tried satisfied that assertion. J is about the separate window prompt. K and L use additional draws.

For expectations, 96 sets of standalone boxes, 24 loop plans and 24 component plans give 227 matched warnings, 150 stale prefixes and 396 unexpected overlaps before filters. Each later piece owns every earlier intersection and a reason excuses at most the first. Both axes must overlap. Gaps and intersections stay well away from the tolerance. The script compares `lint`, `validate`, `compile` under strict JSON and a rotating stage, profile or display filter with and without `--hide-expected`. Counts, diagnostics, summaries, exits and `next` agreed. [One control](report/expected.arch) has one match and one stale prefix. Run `node dist/cli.js validate report/expected.arch --strict --json --hide-expected`. Exit 2, `hidden_expected:1`, only `W_EXPECT_UNFULFILLED` visible, also named by `next`. Removing the flag restores the matched warning. Both summaries count two.

A further 96 drawings vary the grade of an offset from a room edge to a box centre. The boxes intersect and the later one has an expectation. Repair refused all 32 hard-breaking moves. In each soft or advisory case it separated the boxes by the calculated translation, leaving the old prefix stale. With or without the prefix the original validity warning capped the generic taste score at 0.5. Run `node dist/cli.js score report/graded.arch --taste generic --json` for [one example](report/graded.arch). It returns `"score":0.5,"uncapped":0.8204,"capped":true`.

## Unconfirmed and excluded from the totals

- **Mixed-use surplus room (possible P1 under a stricter reading).** [Plan](report/policy.arch) and [brief](report/policy.json). Run `node dist/cli.js validate report/policy.arch --intent report/policy.json --json`. Two rooms, one `uses bedroom`, one `uses kitchen hall`. Requested count 1 with a bedroom. Exit 0, 2/2, `scope.holds:true`, `subscores.rooms:0.5`. “Pure circulation” in docs/intent.md would exclude the kitchen and fail `/rooms`. However, eval/rubric.md lines 56–58 explicitly allow `uses hall`. `src/intent-concepts.ts` (`isCirculationRoom`) and `src/intent.ts` (`checkOne`) follow that broader definition. Related to RM9.684 and the explicit deferral of stricter counting in [room-matching.md, decision D](docs/plans/product-roadmap/design/room-matching.md). No separate defect claimed.
- **Missing site (possible P3 wording gap).** [Plan](report/only.arch) and [brief](report/site.json). Run `node dist/cli.js validate report/only.arch --intent report/site.json --json`. Exit 2, `scope.unmet` names `/roomsInclude/0/windows` with `E_INTENT_NO_SITE` but `scope.unmeasured:[]`. The street direction has no value. The broad wording in docs/intent.md suggests listing the path there too. `src/intent.ts` (`intentScope`, `IntentScope.unmeasured`) limits that list to `E_INTENT_UNMEASURED`. No duplicate found. The refusal itself is correct.

## Repository verification

The fixed-seed replay completed with 3,208 distinct sources and 925 affected. The last change to the brief script switched its standalone validator import to the built entry. Its 416 inputs were rerun with the same 139 affected, 4,480 individual assertion checks and 164 door trials. Biome passed on the report scripts and data.

`docker-init -s -- npm run check:quick` selected 28 files. The combined check did **not** pass. The generator initially recorded the report script as a new source consumer. After changing that import, `npm run gen:surface` regenerated `docs/agents/public-surface.md` byte-identically to the base. No generated changes are included. The original test run passed 17 files, reported 11 failures or timed-out setups and recorded an `onTaskUpdate` timeout. Each affected file was rerun once in isolation with `npx vitest run <file> --poolOptions.forks.maxForks=1`. No timeouts or tests were changed. The full suite was not run.

| File | Isolated result |
|---|---|
| `test/expected-warnings.test.ts` | 112 passed, including review JSON and cross-storey rule visits |
| `test/cli-refactor-room.test.ts` | 47 passed |
| `test/cli-levels.test.ts` | 18 passed |
| `test/tools-editor-host-edit.test.ts` | 40 passed |
| `test/tools-dishwasher-door.test.ts` | 38 passed |
| `test/tools-cross-storey.test.ts` | 33 passed |
| `packages/web-component/test/takeover.test.ts` | 18 passed |
| `test/analysis-meter-byte-identity.test.ts` | 16 passed |
| `test/taste-digests.test.ts` | 825 passed |
| `test/expect-byte-identity.test.ts` | 37 passed, 1 timeout. The aquarium fixture took 5,592 ms against 5,000 ms. No digest mismatch was reported. |
| `test/cli-commands.test.ts` | 18 passed, 3 failures. Compile to `/dev/stdout`, preview to `/dev/stdout`, and review preview to `/dev/fd/1` returned child status `null` instead of 0. Durations were 12,241, 12,291 and 12,526 ms with a 12,000 ms subprocess limit. Consistent with timeout, cause unconfirmed. |

The four remaining failures are excluded from the audit counts.
