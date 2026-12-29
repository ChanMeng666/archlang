# Repair, fix and suggest audit

Read-only investigation on `10a7d3bc9083014d91edd401111dfebcfe036de6` with Node 24.22.3 on Linux. Run `npm ci`, then `npm run build` and the commands below from the repository root. All plans are synthetic. CLI commands below use `arch` as shorthand for `node dist/cli.js`. JSON excerpts omit unrelated fields. No product changes.

## Deduplication

The audit confirmed **13 findings** (4 P1, 8 P2 and 1 P3). Three contract questions are listed separately. I checked [cards.md](docs/plans/product-roadmap/cards.md) at the base revision. I group symptoms by cause and use P1 for unsafe unattended edits or incorrect geometry, P2 for blocked workflows or inconsistent results and P3 for reporting only. AF116/AF117 describe measurement and paste-back audits. RM9.739 (output-directory relocation), RM9.744 (while comments and mixed line endings), RM9.750 (invalid UTF-8) and RM9.752 (partial wall coverage) are excluded as existing work.

## Results

**6,000 generated plans, 1,780 affected** by at least one confirmed discrepancy. These are deliberately selected fault families with randomized geometry, placements and source forms. This fraction does not estimate incidence on user drawings. Reduced examples and repeat runs are outside the denominator. A plan and its imports count once. The 5,600-row main run and 400-row route extension use disjoint ids. The first command below runs both. Add `--routes` to run just the extension. Every input had a diagnostic.

| Check | Affected plans | First replay id |
| --- | ---: | ---: |
| F1, invalid attachment hides low wall | 82 | 0 |
| F1, spurious reduction of a valid head | 140 | 1 |
| F2, arc activates invalid sliding door | 140 | 15 |
| F3, dimension loses a comment | 140 | 38 |
| R1, unreported swing obstruction | 114 | 24 |
| S1, suggested head too high | 140 | 30 |
| S2, ambiguous suggested wall | 140 | 31 |
| S3, bathroom bypass still goes through bedroom | 100 | 5600 |
| C1, valid import reported as unresolved | 467 | 20 |
| C2, repair preview differs from file | 378 | 33 |

The first four rows cover **502** plans with unsafe machine edits. Of these, **222** acquired another error code. The 87 order discrepancies below are a subset of F1. C1 overlaps other rows. The core union is 1,402. C2 adds 378 separate plans. F4, F5, C3 and C4 are additional focused checks outside this count.

### Reproduction and scope

```sh
node --import tsx report/all.mjs
node report/sweep.mjs 41
node --import tsx report/disk.mjs 33
node report/cases.mjs
node report/cli.mjs
```

- [Generator](report/generate.mjs) uses seed `0x41a7d35b` and independent integer streams by id, 40 families × 140 rows plus 400 three-room route cases. There were 3,130 direct plans, 859 local calls, 983 single placements, 140 double placements and 888 imported components. Inputs include loops, numbered storeys, rotations, mirrors, negative offsets, non-ASCII headers and three line endings.
- [Core](report/sweep.mjs) checked **5,213** individual machine offers on **4,333** plans from all **25** machine-fixable codes in `src/fixable-codes.ts`, including the CLI's proven while rewrite. The script compiles and lints each distinct result. **737** imported offers were first refused on the caller, then applied to their named in-memory source and rechecked through the caller. All outputs matched independent right-to-left splices. The script compares comment multisets and, for 2,386 resolvable pairs, selected physical fields of other element kinds. It cannot prove preservation of every semantic property within a rewritten statement.
- Diagnosis matching uses multiplicity by code, file and level, splitting the two door-kind clauses by message. No original machine-fix target survived by that measure. A different error with the same key can escape a count check. The sweep used default applicability throughout.
- **643** multi-offer sets ran in original, reverse and cyclic order. The **140** order-dependent batches all reported overlaps. **407** unskipped sets with distinct diagnostic keys also ran forward and backward with freshly obtained edits after each step. **87** diverged silently, all F1. For the other 53 tall-wall cases without a position offer, the script independently puts the door at length minus half-width and checks that the head fits.
- **4,940** candidates on **1,660** plans were pasted individually at the supplied level offset or the final plan brace, using the file's line endings. The script rechecks the advertised code and errors. An error that disables lint is a failed paste.
- **6,750** calls to `repair` on the 6,000 inputs. All **750** changed plans stabilized on the very next call. **60** calls gave explicit cycle or non-settling notices. No external oscillation, new compile error, or single-storey move-log mismatch was seen. The residue check covers wall/fixture, furniture overlap, swing and doorway warnings when `unresolved` is empty. The CLI import limitation is counted only on inputs independently resolved with their dependencies.
- [Disk](report/disk.mjs) invokes `runCli` with real files in a fresh scratch directory and verifies changed outputs with the built library. **3,650** default fix writes, including 113 multi-pass results and **245** writes still containing errors. Those errors were reported. All preview hashes, reported diffs and statuses agreed with the write run. No dependency changed. Repair wrote **3,620** outputs and declined **2,380**, leaving a sentinel destination intact every time. Of 750 changed files, 378 differed from the JSON text only in line endings. [Focused CLI checks](report/cli.mjs) also exercise the built executable and independent patch application.

## Confirmed findings

The standard for unattended edits is [ADR 0011 §2](docs/adr/0011-machine-applicable-fixes.md), “provably correct; safe to apply unattended.” Its §4 rollback threshold is a rise in the **count** of errors. The requested check for a new error **identity** is stronger. F1 and F2 demonstrate that difference.

### F1 · P1 · Fix shortens a valid door by 500 mm, or commits a new error

Run `node report/cases.mjs` (F1 tall and low, including `arch fix - --dry-run --json`). The input names the host wall explicitly.

```arch
plan "P" {
wall id=w exterior thickness 200 height 4000 { (0,0) (4000,0) }
door on w at 4200 width 800 head 3500
}
```

The compiler offers two machine edits, `E_ATTACH_POS_RANGE` and `E_OPENING_ABOVE_WALL`. Applying only the first yields **zero errors** with `at 3600 width 800 head 3500`. Both batch orders and default fix instead give `at 3600 width 800 head 3000`, `ok:true, passes:1, unresolved:[]`. The second edit claims “the wall's own height (3000 mm)”. Rechecking after each edit makes the result order-dependent with no reported conflict.

The last possible centre is 4000 − 800/2 = 3600 mm. The 3500 mm head fits with 500 mm to spare. Keep it. For the converse, change the wall to `height 1800` and omit `head 3500`. The sole machine edit now replaces the only error, `E_ATTACH_POS_RANGE`, with **a new** `E_OPENING_ABOVE_WALL` (exit 2, `passes:1`). The default 2100 mm head exceeds the wall by 300 mm. Withhold a safe edit that fails this check.

`src/attach.ts::resolveAttachment/attachPosFix` evaluates the horizontal fit. The invalid position leaves no host for `src/datum.ts::hostWallHeight/resolveOpeningHeights`, so the plan default drives the competing edit. `src/cli/commands-author.ts::cmdFix` compares error counts only. Related to completed RM9.564, whose acceptance requires no new error. The reported endpoint overshoot and later swing warning differ from these vertical errors.

### F2 · P1 · A radius edit activates an incompatible door

Run `node report/cases.mjs` (F2, including `arch fix - --dry-run --json`).

```arch
plan "P" {
wall id=w exterior thickness 200 { (0,0) arc (4000,0) radius 500 }
door sliding on w at 50% width 800
}
```

`[E_ARC_RADIUS]` → machine edit `500` → `2000` → `[E_DOOR_KIND_CURVED]`. Default fix accepts that pass and reports `ok:false, passes:1, unresolved:["E_DOOR_KIND_CURVED"]`, exit 2. The radius really must be ≥ 4000/2. But [the catalog](docs/error-codes.md#e_door_kind_curved) says “A sliding-family or garage door cannot sit on a curved wall.” No radius can make this combination valid. Downgrade or withhold the unattended edit. This distinguishes a new error on a dependent element from residual errors on unrelated statements.

`src/elements/wall.ts::resolveArcs` offers the edit while recovering to a straight segment. `src/elements/door.ts::resolve` enforces the kind only once the arc exists. Same count guard as F1, distinct producer. No matching card found.

### F3 · P1 · Default fixes erase comments inside rewritten spans

Run `node report/cases.mjs` (F3, including `arch fix - --dry-run --json`).

```arch
plan "P" {
room at (0,0) size 4000x3000
dim (0,0)->(4000,0) # keep
offset 500
}
```

`W_DIM_INSIDE` → `dim (4000, 0)->(0, 0) offset 500`, `ok:true, passes:1, unresolved:[]`. The only comment is gone. [The specified edit](docs/error-codes.md#w_dim_inside) is “Swap the two endpoints”. It should preserve that one comment or decline automatic application. `src/elements/dim.ts::emitSwapped` and `src/lint-fix-producers.ts::dimSwapFix` reprint a whole statement.

The script also exercises the same loss with `height # keep` followed by `0` on the next line (entire clause deleted), and on the straight wall from F1 without its height. A comment immediately before the value disappears from `head 4500` → `head 3000`, `on w at 5100` → `on w at 3550` and `slide right` → `slide left`. See `src/datum.ts::heightRangeDiagnostic/resolveOpeningHeights`, `src/attach.ts::attachPosFix`, `src/lint-fix-producers.ts::pocketRunFix`. Counted once. Related to RM9.744's general comment-preservation check, outside its named while/refactor/reroll examples. RM9.525 covered fmt/repair.

### R1 · P1 · Repair says there is nothing to repair when the table blocks the door

Run `node report/cases.mjs` (R1), or `arch lint p.arch --json`, `arch repair p.arch --json` and `arch repair p.arch`. Add `grid 50` immediately after the opening brace for the control.

```arch
plan "P" {
wall exterior thickness 200 { (0,0) (4000,0) }
door at (2000,0) width 1000 hinge left swing in
furniture table at (1100,600) size 500x500
}
```

Both inputs have exactly `W_SWING_OBSTRUCTED`. Without a grid, repair returns `changed:false, changes:[], unresolved:[]`, prints `(no changes — nothing to repair)`, and the warning remains. With the grid, `moved table#1 (1100,600) → (950,600) — moved out of a door's swing`. Lint is then clean.

The hinge is at (1500,0). The table covers x = 1100…1600 at y = 600, so the open leaf meets it 600 mm along its 1000 mm radius. Every original number is already a multiple of 50. Expect a move or an explicit unresolved note. [The catalog](docs/error-codes.md#w_swing_obstructed) directs the author to “move the obstruction (`archlang repair`)”. The lint hint even says “`archlang repair` computes the smallest clearing shift.” `src/repair.ts::computeSwingPush` returns null for an absent grid even on a hit. `nextFix` treats that as clear, and `src/cli/commands-author.ts::cmdRepair` prints the all-clear. No matching card found. RM9.496 dealt with near misses, RM9.552 with door changes. This is actual contact.

### F4 · P2 · A room-use insertion joins the next statement

Run `node report/cases.mjs` (F4). There is deliberately no space between the closing quote and `column`.

```arch
plan "P" {
room at (0,0) size 4000x3000 label "Foyer"column at (5000,0) size 200x200
}
```

Compile has zero errors. `W_ALIAS_MATCH` offers `" uses entry"`. Applied alone it produces `uses entrycolumn` and `E_PARSE`. CLI fix rolls back (`passes:0, unresolved:["W_ALIAS_MATCH"]`). Expect two tokens, `entry column`, preserving the separate column. [The catalog](docs/error-codes.md#w_alias_match) says “This pins the classification without changing the room's `describe()` type.” `src/lint/rules/alias-match.ts::aliasMatch.check` inserts at the end of the room with only a leading separator. No matching card found. RM9.538 concerns shared statements.

### F5 · P2 · A machine head edit emits a forbidden numeric literal

Run `node report/cases.mjs` (F5).

```arch
plan "P" {
height 0.0000001
door at (0,0) width 800 head 1
}
```

`E_OPENING_ABOVE_WALL` offers `head 1e-7`. Applying it introduces `E_NUMBER_EXPONENT` and `E_HEIGHT_RANGE`. CLI fix rolls back with `passes:0`. Expect `head 0.0000001` or no machine fix. This is a numerical boundary case. [The accepted height range](docs/error-codes.md#e_height_range) is (0, 100 m] and [the lexical rule](docs/error-codes.md#e_number_exponent) says “the language reads no exponent form”. `src/datum.ts::resolveOpeningHeights` interpolates a JavaScript number directly. `src/lexer.ts::lex` rejects its exponent notation. No matching card found.

### S1 · P2 · Suggested openings exceed the wall height

Run `node report/cases.mjs` (S1, `suggestTopology`, insert each candidate separately and compile).

```arch
plan "P" {
wall id=w exterior thickness 200 height 1900 { (0,0) (4000,0) }
room at (0,0) size 4000x3000 uses bedroom
}
```

No input errors. `W_NO_ENTRANCE` → `door on w at 50% width 900` and `W_BEDROOM_NO_WINDOW` → `window on w at 50% width 1200`. Each independently gives `E_OPENING_ABOVE_WALL`. Both default heads are 2100 mm, 200 mm too high. A [“ready-to-paste” statement](docs/cli-reference.md#archlang-suggest) should fit or be omitted. `src/suggest.ts::suggestStorey/composeOpening` checks plan runs without the host height checked by `src/datum.ts::resolveOpeningHeights`. No duplicate found. Full-width straight wall, unlike RM9.752.

### S2 · P2 · An authored wall name can still be ambiguous

Run `node report/cases.mjs` (S2, same paste-back check).

```arch
plan "P" {
wall id=partition exterior thickness 200 { (0,0) (4000,0) }
wall partition thickness 100 { (0,3000) (4000,3000) }
room at (0,0) size 4000x3000 uses bedroom
}
```

No input errors. `door on partition at 50% width 900` and `window on partition at 50% width 1200` each introduce `E_ATTACH_WALL_REF`. The reference matches **two** walls, one by id and one by category. Expect a unique reference (here `on exterior`) or coordinates. `src/suggest.ts::composeOpening` prefers an authored id unconditionally, while `src/attach.ts::wallsNamed/resolveAttachment` accepts id **or** category. Same ready-to-paste requirement as S1. No matching card found. RM9.752 concerns the projected point, which here is on a full wall.

### S3 · P2 · The proposed bathroom bypass still goes through the bedroom

Run `node report/cases.mjs` (S3), or `node report/sweep.mjs 5600` for a generated variant. The reduced case uses one continuous wall h.

```arch
plan "P" {
room id=a at (0,0) size 1500x3000
room id=b at (1500,0) size 4500x3000 uses bedroom
room id=c at (0,3000) size 6000x3000 uses bath
wall id=e exterior thickness 200 { (0,0) (1500,0) }
wall id=v partition thickness 100 { (1500,0) (1500,3000) }
wall id=h partition thickness 100 { (0,3000) (6000,3000) }
door on e at 750 width 800
door on v at 1500 width 800
door on h at 5200 width 800
}
```

`W_BATH_VIA_BEDROOM` has a single candidate, `door on h at 39.167% width 900`. Its rationale says it “links "c" to "a", giving it a route that avoids the bedroom.” Paste it. Compilation succeeds, `describe().doors.at(-1).between` is `["b","c"]`, and `W_BATH_VIA_BEDROOM` remains.

The new centre is 6000 × 0.39167 = 2350.02 mm. The entire opening spans x = 1900.02…2800.02, opposite bedroom b. Room a ends at 1500. A control at 750 mm spans 300…1200, connects `["a","c"]` and clears the warning. `src/suggest.ts::suggestStorey` chooses a neighbour with `neighboursOnEdge`, then searches the **whole** edge with `longestFreeRun`. The unreachable-room branch instead clips to `neighbourRunsOnEdge`. No exact duplicate found. RM9.752 concerns partial wall coverage. Here one wall covers the entire edge and both candidate positions lie on it. RM9.528 concerns mixed uses, absent here.

### C1 · P2 · A valid import stops repair of local furniture

`node report/cli.mjs` runs `arch compile p.arch --json`, `arch lint p.arch --json`, `arch repair p.arch --json` and `arch repair p.arch -o out.arch` in one directory. Use `a.arch` containing `plan "A" { component box() {} }` and this `p.arch`.

```arch
plan "P" {
import "a.arch": box
wall exterior thickness 200 { (0,0) (3000,0) }
furniture sofa at (800,50) size 1200x700
}
```

Compile returns `ok:true`, lint returns `W_FURNITURE_WALL_COLLISION`. Repair returns `changed:false`, ``"the plan does not resolve — fix the errors first (`archlang validate`), then re-run repair"``. File mode exits 0 and writes the original. Removing just the unused import moves y from 50 to 100. The wall's inside face is at 200/2 = 100 mm, so the same local 50 mm correction is available with the empty component. At minimum the command should not diagnose failed resolution of this valid input.

`src/cli/commands-author.ts::cmdRepair` uses a filesystem world only for the later check. `src/repair.ts::repairPass` calls `resolvePlan(source)` without it. No matching product card found. **Known outside that list** in [SR7.59](docs/plans/showcase-redesign/README.md) (missing World, playground). This confirms the CLI impact without an imported collision.

### C2 · P2 · Repair's JSON preview and file disagree on line endings

Run `node report/cli.mjs`. Use C1's `p.arch` without the import, ending every line including the last with CRLF. Compare `arch repair p.arch --json` to `arch repair p.arch -o out.arch`.

```text
repair {"eol":"\n","preview":121,"written":121,"sameHash":true}
repair {"eol":"\r\n","preview":121,"written":127,"sameHash":false}
repair {"eol":"\r","preview":121,"written":121,"sameHash":false}
```

The printed plan has six lines. Six extra CR bytes explain 127 − 121. Expect the preview of a file write to give the same bytes and revision, or document the distinction. The hash of the JSON string itself is correct. This is a preview consistency finding under the requested check. [CLI reference](docs/cli-reference.md#archlang-repair) describes JSON as a report, with no dedicated dry-run option. `src/cli/commands-author.ts::cmdRepair` returns JSON before calling `src/diagnostics.ts::sourceReprint` for files. No duplicate found. RM9.744 concerns matching repeated lines with mixed endings, whereas uniform CRLF suffices here.

### C3 · P2 · The diff for an unterminated file cannot be applied

`node report/cli.mjs` runs `arch fix p.arch --dry-run --json`, pipes its `diff` into `git apply --check -`, then runs `arch fix p.arch --json`. Use this single line without a trailing newline.

```arch
plan "P" { height 0 }
```

```diff
--- a/p.arch
+++ b/p.arch
@@ -1,1 +1,1 @@
-plan "P" { height 0 }
+plan "P" {  }
```

Git exits 1 (`patch does not apply`), yet fix writes `plan "P" {  }` without a newline. With final LF, the exact same diff passes Git (exit 0) and fix retains LF. The dry-run and write hashes agree in each case. The [CLI example](docs/cli-reference.md#archlang-fix) says “preview the exact unified diff `fix` would write”. Expect `\ No newline at end of file` markers on both unterminated lines. `src/unified-diff.ts::unifiedDiff` drops the trailing empty split element and gives every line a newline. No matching card found.

### C4 · P3 · A JSON-only pipe reports a write

Use C3's input with `arch fix - --json < p.arch` (`node report/cli.mjs`). The only stdout is one JSON object, `"wrote":true,"target":"-"`, with a diff but no `source` or `written_hash`. No file or corrected source stream was produced. Expect `wrote:false` for a report-only result by the CLI's own definition in `src/cli/commands-author.ts::cmdFix` (“whether (and where) bytes landed”). It computes `wrote` before choosing JSON vs source stdout. Compare `fixRefactor`'s relative-room guard. No matching card found.

## Reported conflict, excluded from failures

`node report/cases.mjs` (Tie) uses F2 with a straight wall and `door sliding on w at 50% width 900 hinge left swing in`. Both `E_DOOR_KIND_CLAUSE` edits replace the same span. One batch leaves `swing in`, reversing it leaves `hinge left`. Each explicitly skips one with `overlaps an earlier fix`. CLI fix clears both in two passes. This satisfies the requested explicit-conflict exception. [ADR 0011 §3](docs/adr/0011-machine-applicable-fixes.md) says “deterministic regardless of suggestion order”, broader than the tie rule documented in `src/fix-apply.ts::applyFixes`.

## Unconfirmed as product defects, excluded from totals

### U1 · P3 if forbidden · A spelling edit exposes a pre-existing duplicate

`node report/cases.mjs` (U1, `arch fix - --dry-run --json`).

```arch
plan "P" {
room id=a at (0,0) size 4000x3000 uses bedrom
room id=a at (4000,0) size 4000x3000
}
```

`E_PARSE` → `bedroom` → `E_DUP_ID`, exit 2, one accepted pass. There were already two declarations of `a`. The strict new-code rule would reject this, but [ADR 0011 §4](docs/adr/0011-machine-applicable-fixes.md) allows one fix to expose another issue. `src/fix-producers.ts::spellingFix`, `src/cli/commands-author.ts::cmdFix`. No matching card found.

### U2 · P3 if joint use is intended · Two independent suggestions share a centre

Run `node report/cases.mjs` (U2). Use S1 with the wall's `height 1900` removed. Both first choices compile and clear their individual targets. Together, in either order, they give `W_OPENING_OVERLAP`. The 900 mm door spans 1550…2450 and the 1200 mm window spans 1400…2600. A jointly safe set would need distinct positions. `src/suggest.ts::suggestStorey/blockedRuns` considers existing openings. The CLI promises advisory candidates and never promises joint use. No matching card found.

### U3 · P3 if literal code matching is required · Missing door grouped with unreachable rooms

Run `node report/cases.mjs` (U3).

```arch
plan "P" {
room id=a at (0,0) size 4000x3000
room id=b at (4000,0) size 3000x3000
walls from rooms exterior 200 partition 100
door on exterior at 2000 width 900
}
```

Lint emits only `W_ROOM_DISCONNECTED`. Suggest returns `code:"W_ROOM_UNREACHABLE", roomId:"b"`. Its first candidate, `door on partition at 50% width 900`, clears lint. A client joining by exact code would find no suggestion. Room b has zero ways in. `src/lint/rules/per-room.ts::perRoomRules.check` distinguishes this from a room with an opening but no path in `src/lint/rules/reachability.ts::reachability.check`. `src/suggest.ts::suggestStorey` groups them, as does the corpus assertion in `test/suggest.test.ts`. This could be intentional. No matching card found. RM9.141 covers missed wall faces.
