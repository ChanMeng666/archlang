# Repair, fix and suggest audit

Read-only investigation on `10a7d3bc9083014d91edd401111dfebcfe036de6` with Node 24.22.3 on Linux. Run `npm ci`, then `npm run build` and the commands below from the repository root. All plans are synthetic. CLI commands below use `arch` as shorthand for `node dist/cli.js`. JSON excerpts omit unrelated fields. No product changes.

## Deduplication

I checked [cards.md](docs/plans/product-roadmap/cards.md) at the base revision. I group symptoms by cause and use P1 for unsafe unattended edits or incorrect geometry, P2 for blocked workflows or inconsistent results and P3 for reporting only. AF116/AF117 describe measurement and paste-back audits, not individual defects. RM9.739 (output-directory relocation), RM9.744 (while comments and mixed line endings), RM9.750 (invalid UTF-8) and RM9.752 (partial wall coverage) are excluded as existing work.

## Confirmed findings

### C1 · P2 · A valid import stops repair of local furniture

`node report/cli.mjs` runs `arch compile p.arch --json`, `arch lint p.arch --json`, `arch repair p.arch --json` and `arch repair p.arch -o out.arch` in one directory. Use `a.arch` containing `plan "A" { component box() {} }` and this `p.arch`:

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

`node report/cli.mjs` runs `arch fix p.arch --dry-run --json`, pipes its `diff` into `git apply --check -`, then runs `arch fix p.arch --json`. Use one line, no trailing newline:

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
