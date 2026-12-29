# Repair, fix and suggest audit

Read-only investigation on `10a7d3bc9083014d91edd401111dfebcfe036de6` with Node 24.22.3 on Linux. Run `npm ci`, then `npm run build` and the commands below from the repository root. All plans are synthetic. CLI commands below use `arch` as shorthand for `node dist/cli.js`. JSON excerpts omit unrelated fields. No product changes.

## Deduplication

I checked [cards.md](docs/plans/product-roadmap/cards.md) at the base revision. I group symptoms by cause and use P1 for unsafe unattended edits or incorrect geometry, P2 for blocked workflows or inconsistent results and P3 for reporting only. AF116/AF117 describe measurement and paste-back audits, not individual defects. RM9.739 (output-directory relocation), RM9.744 (while comments and mixed line endings), RM9.750 (invalid UTF-8) and RM9.752 (partial wall coverage) are excluded as existing work.

## Confirmed findings

The standard for unattended edits is [ADR 0011 §2](docs/adr/0011-machine-applicable-fixes.md), “provably correct; safe to apply unattended.” Its §4 rollback threshold is a rise in the **count** of errors. The requested check for a new error **identity** is stronger. F1 and F2 demonstrate that difference.

### F1 · P1 · Fix shortens a valid door by 500 mm, or commits a new error

Run `node report/cases.mjs` (F1 tall and low, including `arch fix - --dry-run --json`). Initial input.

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

### C1 · P2 · A valid import stops repair of local furniture

`node report/cli.mjs` runs `arch compile p.arch --json`, `arch lint p.arch --json`, `arch repair p.arch --json` and `arch repair p.arch -o out.arch` in one directory. Use `a.arch` containing `plan "A" { component box() {} }` and this `p.arch`.

```arch
plan "P" {
import "a.arch": box
wall exterior thickness 200 { (0,0) (3000,0) }
furniture sofa at (800,50) size 1200x700
}
```

Compile returns `ok:true`, lint returns `W_FURNITURE_WALL_COLLISION`. Repair returns `changed:false`, `"the plan does not resolve — fix the errors first (\`archlang validate\`), then re-run repair"`. File mode exits 0 and writes the original. Removing just the unused import moves y from 50 to 100. The wall's inside face is at 200/2 = 100 mm, so the same local 50 mm correction is available with the empty component. At minimum the command should not diagnose failed resolution of this valid input.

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

`node report/cli.mjs` runs `arch fix p.arch --dry-run --json`, pipes its `diff` into `git apply --check -`, then runs `arch fix p.arch --json`. Use one line, no trailing newline.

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
