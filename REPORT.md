# HUNT-60 | What survives a second edit?

Tested on `25232920d5cb048a2cdd2257a2c53563136a0e68` (Linux, Node 24.22.3). All the inputs below compile. The first two findings concern **hard constraints**. Both commands return success and overwrite the file. Checking only the compiler's exit code misses both failures.

## Reproduction

From the repository root, after `npm ci` and `npm run build`, run

```sh
node report/repro.mjs
node report/repro.mjs F1
node --import tsx report/sweep.mjs
node --import tsx report/sweep.mjs g444
```

The first command reads the examples in this report, invokes the built CLI in disposable directories and checks the **observed** behavior. A fix should make the corresponding assertion fail. The second runs a single finding. The sweep exercises the CLI dispatcher on private copies. It prints counts and leads for review. The last command shows the sources for one seed. The full sweep can also be partitioned into disjoint runs with arguments `1/3`, `2/3` and `3/3`. Pair selection uses the same global index in each run.

In each section save the plan as `p.arch` and run the commands from that directory. Use the local build (`node /path/to/archlang/dist/cli.js`) for `archlang`. Each order comparison starts with a fresh copy. This revision implements furnishing as `finish --only furnish` (ADR 0025). The standalone verb `furnish` exits 3.

## Coverage and interpretation

- The sweep starts with all 68 `.arch` files under `examples/` and 2,048 distinct generated plans. The families vary geometry, units (including feet and inches), local and imported components, placements, loops, branches, levels, keeps, precision, comments, blank lines, LF, CRLF, CR and final newlines.
- It checks compilation, hard keep results by occurrence, hashes and actual writes, replays unified patches and numeric edits, and checks the original statement slices outside the candidate changes. It compares furniture on each floor before and after repair, including moves missing from the log, and checks repair previews against writes. It also checks sheet and furniture change spans against the source. Offsets are UTF-16 unless stated otherwise.
- The script checks comment text and flags potential changes of attachment by inspecting neighboring tokens. Common keywords and duplicate statements can mask changes. For `fix`, the JSON log gives codes and titles. The script uses matching original diagnostics to estimate the allowed spans. Later passes can expose new diagnostics. These screens require inspection.
- It repeats the correcting commands on their output. Scaling is relative, so a further scale is another edit. The script checks reproducibility from the same input, replays the next preview and tests a retry guarded by the old hash. A documented refusal, including imports or imperial notation for scaling, must leave the file intact.
- Each plan gets one pair in both orders, rotating through all ten pairs. The script checks for restored warnings, reversal to the input and renewed edits. Different output bytes alone do not establish an undo. The small cases below also exercise boundaries outside the sweep.

**Sweep results**

All 2,116 inputs compiled, including 897 with hard keeps. Across the sweep, there were no detected compilation failures on accepted outputs, stale-hash writes, patch or hash mismatches, lost comment text, or changes to unrelated statements under the checks above. No immediate second correction changed the file in this corpus. The focused cases extend that coverage, particularly the keep failures in F1–F2 and the repeat edit in Q3.

| Pair | Plans tried in both orders | Different final bytes |
| --- | ---: | ---: |
| repair and transform | 211 | 40 |
| finish and transform | 211 | 31 |
| furnish and transform | 211 | 16 |
| fix and finish | 212 | 5 |
| Other six pairs combined | 1,271 | 0 |

Another repair changed the result after scaling on eight plans. Another finish changed it after fix on five plans. In one more case, `g81`, scaling made space for a previously declined dining table. That was a new opportunity to furnish. The comment screen flagged 155 finish invocations, including repeats across order tests. F6 isolates the scale case. A screen hit is not a separate finding.

Reviewed the open work in [RM9.855, RM9.858, RM9.864, RM9.807 and RM9.94](docs/plans/product-roadmap/cards.md), including the earlier repairs referenced by RM9.807. Excluded their known warning, blocker, wall-check, ranking and replay issues.

## Findings by impact

### F1. Default fix trades one hard door constraint for another

```arch
plan "P" {
  wall id=w partition thickness 100 { (0,0) (5000,0) }
  door id=a at (1000,200) width 800 wall w
  door id=b at (3000,200) width 800 wall w
  keep offset a from w 200
  keep offset b from w 0
}
```

```sh
archlang describe p.arch --json
archlang fix p.arch --json
archlang describe p.arch --json
```

**Observed.** The two `holds` values go from `[true, false]` to `[false, true]`. Both doors become attached to `w` at 20% and 60%. The report has `ok: true`, two machine-applicable edits and an empty `unresolved` list. Remove only the second keep and the same pass rolls back.

**Expected.** Without `--force`, preserve the first keep, either by declining the batch or by applying only the independent safe change. The `fix --help` rollback guarantee and the door test in `test/keep.test.ts` apply to each hard keep.

**Likely cause.** `src/fix-pass.ts`, `fixPassRejection`, compares the total number of `W_KEEP_VIOLATED` diagnostics. One newly satisfied keep cancels a different violation.

### F2. Scaling a clean plan can activate a failing hard keep

```arch
plan "P" {
  let W = 6001
  room id=a at (0,0) size W x 6000
  if W > 6000 { keep fixed a.right at 6001 }
  else { keep fixed a.right at 6000 }
}
```

```sh
archlang transform p.arch --scale 0.4 --json
archlang describe p.arch --json
```

**Observed.** Before scaling, the first branch runs and the room's right edge satisfies 6001. Both `W` and the comparison threshold round to 2400. The other branch runs. The command writes the file with `ok: true`. A hard keep now fails by 3600 mm. The old keep appears under `impact.keeps.removed` and the failing one under `added`. Both `keeps.broke` and `diagnostics.broke` are empty.

**Expected.** Refuse the write with `keep-broken`. The input had no broken keep. The `transform --help` contract explicitly refuses a broken hard keep. The difference is visible in `describe().keeps` even though the element IDs stay identical.

**Likely cause.** `src/cli/commands-transform.ts`, `brokenKeeps`, only reads `report.keeps.broke`. `src/impact.ts` accounts separately for added and removed keeps and suppresses the duplicate compile warning when both plans resolve.

### F3. Two disjoint rooms acquire a strip of shared floor

```arch
plan "P" {
  room id=a at (0,0) size 6001x6000
  room id=b at (6001.1,0) size 6000x6000
}
```

```sh
archlang transform p.arch --scale 0.5 --json
archlang describe p.arch --json
```

**Observed.** A ends at x = 6001 and B starts at 6001.1. After a successful write A ends at 3001 and B starts at 3000.6. They now overlap by 0.4 mm over their entire common depth of 3000 mm. Both individual edge errors are within tolerance. The room boxes in the compiled output confirm the overlap.

**Expected.** Refuse with `new-overlap`. The CLI promises that rooms will not newly overlap, independently of the per-coordinate rounding allowance. Shortening the second room's depth moves one corner into the interior, which makes the guard detect the overlap.

**Likely cause.** `src/cli/transform-check.ts`, `overlap`. Equal top and bottom edges leave no proper crossing and no strictly interior vertex. Neither room's label point lies in the narrow intersection.

### F4. The scale report claims zero error on dimension endpoints that differ by 100 mm

```arch
plan "P" {
  wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  dim faces (0,0)->(4000,0) offset 300
}
```

```sh
archlang transform p.arch --scale 2 --dry-run --json
archlang transform p.arch --scale 2 --dry-run
```

**Observed.** The dimension measures outside faces. Its resolved x endpoints change from −100 and 4100 to −100 and 8100. Both are 100 mm away from their doubled coordinates. JSON reports `max_error_mm: 0` with a 0.5 mm tolerance and no dimension exception in `not_compared`. The human report says every coordinate is within 0 mm. Inserting `# face note` and a newline between `dim` and `faces` leaves the original dimension identical, yet this version refuses with `not-uniform` and `off_mm: 100`.

**Expected.** Report the measured error and the wall-face allowance, or identify this exception to the advertised comparison. Trivia should leave the verdict unchanged. Keeping wall thickness fixed explains the geometry. It does not explain a zero maximum. See the `CheckPassed.max_error_mm` contract and `transform --help`.

**Likely cause.** `src/cli/transform-check.ts`, the `dim` branch recognizes faces by a whitespace-only regex. `scales` excludes comparisons with extra tolerance from `worst`. `src/cli/commands-transform.ts` presents that maximum as universal.

### F5. A furnishing note points outside the file being edited

Save this entry as `p.arch`.

```arch
plan "P" { import "lib.arch": box box() }
```

Save this library beside it as `lib.arch`.

```arch
plan "L" { component box() { room id=r at (0,0) size 4000x4000 } }
```

```sh
archlang finish p.arch --only furnish --json
```

**Observed.** The note for room `r` gives `span: {start: 29, end: 62}` without a file name. The entry has only 41 characters before the final newline. That range selects the room statement in `lib.arch`. A consumer indexing the returned source gets part of the import and call.

**Expected.** Qualify the range with its module, point at the local call, or omit the optional span. `FinishNote.span` describes the authored statement the note points to. The same operation on a local component supplies a usable range.

**Likely cause.** `src/furnish.ts`, `furnishStage`'s `note` copies `room.span` without `room._file`. `src/finish.ts` interprets the range in the entry source.

### F6. Adding paper separates a scale directive from its leading comment

```arch
plan "P" {
  # Keep this scale for printing
  scale 1:50
  room at (0,0) size 4000x4000
}
```

```sh
archlang finish p.arch --only sheet --json
```

**Observed.** `paper A4 landscape` is inserted between the print instruction and `scale 1:50`. The comment text is byte-identical but now immediately precedes `paper`. The same effect is visible with the full command on generated case `g8`.

**Expected.** Insert the new paper before the leading comment block so the comment remains immediately above the scale it documents. This is the HUNT-60 adjacency requirement, stronger than the byte-preservation rule in ADR 0024 section 5.

**Likely cause.** `src/finish.ts`, `Edits.addPaper` takes the start of the scale line without including its preceding comments.

### F7. Title insertion spans cannot reproduce the output with trailing blanks

```arch
plan "P" {   }
```

```sh
archlang finish p.arch --only sheet --json
```

**Observed.** There are three spaces inside the braces. The log places the title at offset 13, just before the closing brace. The output has all three original blanks **after** the new title, before the brace. The title and the settings actually went in together at offset 10. Replaying the stated insertion at 13 would put the original blanks before the title. The same mismatch occurs with a room and spaces before an inline closing brace.

**Expected.** The zero-width span should point at the actual insertion boundary in the input, as specified by `FinishChange.span`. The output and its unified diff agree with each other.

**Likely cause.** `src/finish.ts`, `Edits.addTitle` records `closing.at`. `render` uses the header position for an empty body, the line start for an indented closing line, and `closing.blanks` for an inline brace.

### F8. A live component argument is reported as uncompiled

```arch
plan "P" {
  component cell(x) { room at (x,0) size 2000x2000 }
  if true { cell(500) }
}
```

```sh
archlang transform p.arch --scale 2 --json
archlang describe p.arch --json
```

**Observed.** The argument changes from 500 to 1000. The room exists on both sides and its left edge moves from 500 to 1000. The comparison checks one element. Nevertheless `unchecked` includes that exact edit. Removing the always-true wrapper retains the geometry and removes the warning.

**Expected.** Do not classify this argument as belonging to an untaken branch. `TransformDraft.unchecked` and the command help reserve the list for numbers where nothing was compiled.

**Likely cause.** `src/cli/transform.ts`, `geometryOf` and `blocks`. Liveness is inferred from element span starts inside a block. The expanded room's span points to the component definition outside the conditional.

### F9. A two-storey repair log cannot identify which piece moved where

```arch
plan "P" {
  level 1 {
    wall exterior thickness 200 { (0,0) (4000,0) }
    furniture id=f sofa at (500,0) size 1000x500
  }
  level 2 {
    wall exterior thickness 300 { (0,0) (4000,0) }
    furniture id=f sofa at (500,0) size 1000x500
  }
}
```

```sh
archlang repair p.arch --json
archlang repair p.arch -o out.arch
```

**Observed.** Both edits land correctly. The JSON distinguishes levels 1 and 2. The actual write logs `moved f (500,0) → (500,100)` and `moved f (500,0) → (500,150)`, both against `exterior_1`, with no floor on either row.

**Expected.** Include the level in the human log so each row identifies a unique source piece. `RepairChange.level` explicitly documents that IDs are unique only per level. This case has two independent statements and no stale refusal.

**Likely cause.** `src/cli/commands-author.ts`, `cmdRepair`'s stderr loop interpolates `c.id` and skips `c.level`. The unresolved loop also uses only the ID.

### F10. Transform claims a write when JSON is the only output

```arch
plan "P" { room at (0,0) size 4000x3000 }
```

```sh
archlang transform - --scale 2 --json < p.arch
```

**Observed.** `changed: true`, `wrote: true`, `target: "-"`. Stdout is only the JSON envelope containing the candidate. No raw source is emitted and no destination file is written.

**Expected.** Return `changed: true` and `wrote: false`. This is the same stdin/JSON distinction already enforced for `fix` and `finish` (RM9.771 C4). Plain stdin mode without JSON does stream the new source.

**Likely cause.** `src/cli/commands-transform.ts` computes `wrote` without checking the JSON target. Its JSON branch returns before the source-streaming branch.

## Cases requiring a contract decision

These are reproducible results. The combined behavior requested in HUNT-60 is stronger than the guarantees of the individual commands.

### Q1. Fix can invalidate the sheet that finish just fitted

```arch
plan "P" {
  room at (0,0) size 5000x7000
  dim (0,0)->(5000,0) offset 1200
}
```

```sh
cp p.arch reverse.arch
archlang finish p.arch --json
archlang fix p.arch --json
archlang compile p.arch --json
archlang fix reverse.arch --json
archlang finish reverse.arch --json
archlang compile reverse.arch --json
```

**Observed.** Finish first chooses A4 landscape at 1:50. Fix moves the dimension line outside, removing `W_DIM_INSIDE` but introducing `W_DRAWING_OVERFLOW`. Plain finish then treats the sheet as authored. In reverse order, finish chooses A4 portrait at 1:50 and the drawing fits. Seed `g444` exposed this interaction with `--reissue`. This reduction needs no flags.

**Expected for composition.** Preserve fit or report that the earlier sheet choice needs reissuing. ADR 0024 guarantees fit when finish chooses the sheet. ADR 0011's rollback policy does not explicitly protect it from later edits.

**Where to look.** `src/lint-fix-producers.ts` (`dimSwapFix`), `src/fix-pass.ts` and `src/finish.ts` (`sheetStage`).

### Q2. Shrinking a repaired plan restores its wall collision

```arch
plan "P" {
  wall exterior thickness 200 { (0,0) (4000,0) }
  furniture id=f sofa at (500,50) size 1000x500
}
```

```sh
cp p.arch reverse.arch
archlang repair p.arch -o p.arch
archlang transform p.arch --scale 0.5 --json
archlang lint p.arch --json
archlang transform reverse.arch --scale 0.5 --json
archlang repair reverse.arch -o reverse.arch
archlang lint reverse.arch --json
```

**Observed.** Repair moves the sofa from y = 50 to 100. Scaling returns it to 50 while the wall stays 200 thick. `W_FURNITURE_WALL_COLLISION` returns and is correctly listed in the transform impact. In reverse order the sofa ends at y = 100 and clears the wall.

**Expected for composition.** Retain the clearance or decline the edit if that property is meant to survive scaling. Scaling absolute coordinates while keeping manufactured sizes fixed explains the current behavior. Whether a reported collision must block a write is a product choice.

**Where to look.** `src/cli/transform.ts`, `src/cli/commands-transform.ts` and the furniture wall clearance check in `src/repair.ts`.

### Q3. A successful fix run can leave a machine edit for the next invocation

```arch
plan "P" {
  room at (0,0) size 4000x2000
  room at (0,-400) size 4000x200
  room at (0,-1200) size 4000x200
  dim (0,0)->(4000,0) offset 500
  dim (0,-800)->(4000,-800) offset 300
  dim (0,-1576)->(4000,-1576) offset 300
}
```

```sh
archlang fix p.arch --json
archlang fix p.arch --json
archlang fix p.arch --json
```

**Observed.** The first invocation swaps the first dimension, shifts and swaps the second, then shifts the third to offset 476. It exits successfully with `W_DIM_INSIDE` in `unresolved`. The second swaps the third dimension and writes again. The third writes nothing.

**Expected for composition.** A second invocation would ideally be byte-stable. ADR 0011 section 4 permits bounded work and the unresolved code is accurate. A distinct indication that another invocation can still make progress would help callers if partial results remain valid.

**Where to look.** `src/cli/commands-author.ts` (`cmdFix` loop) and the interacting `dimInside` and `dimOverlap` rules in `src/lint/rules/dims.ts`.
