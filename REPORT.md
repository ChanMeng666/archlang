# ArchLang source round trips

Audited `10a7d3bc9083014d91edd401111dfebcfe036de6` on Linux, Node 24.22.3.

**71 of 1,909 distinct inputs reproduced a confirmed problem.** This includes
65 of 1,885 `.arch` sources and 6 of 24 Markdown hosts. Another 782 differ
only in source locations, bringing the count with the strict byte rule to
**853 of 1,909**. The inputs include deliberate counterexamples and controls.
These counts do not estimate prevalence in user drawings.

## Deduplication and priority

I compared the failing operations and their causes with
[cards.md](docs/plans/product-roadmap/cards.md) and the backlog. The 15 groups
below include 11 without an exact match, one follow-up to a completed card
and three already tracked. R1 and R2 each cover two write paths.

| Priority | No exact match found | Follow-up | Already tracked |
| --- | --- | --- | --- |
| P1 – silent drawing change or broken caller | R1 rounding, R2 deleted export | — | — |
| P2 – lost information, incorrect refusal or unstable output | F1, F6, J1, M1, T1, T2 | J2 ([RM9.636](docs/plans/product-roadmap/cards.md#rm9-636)) | W1 ([RM9.744](docs/plans/product-roadmap/cards.md#rm9-744)), F5 ([RR.20](docs/backlog.md#L2532)) |
| P3 – layout, attachment or spelling | F2, F3, F4 | — | T3 ([RM9.750](docs/plans/product-roadmap/cards.md#rm9-750)) |

## Reproduce

From the repository root on this branch run

```sh
npm ci
npm run build
node --import tsx report/all.mjs --list
```

The final line contains `{"inputs":1909,"confirmed":71,"locationsOnly":782,"includingLocations":853}`.
`--list` adds initial compilation failures and import exceptions. The scripts
use the compiled public API and the CLI, either through `dist/cli.js` or
`runCli` in `report/cli.mjs`. CLI arguments below omit the executable.
Write tests use disposable copies. No tracked plan is rewritten.

| Input group in run order | Additional distinct inputs | Confirmed | Only locations |
| --- | ---: | ---: | ---: |
| Formatter, diagnostics and explicit north | 10 | 9 | 1 |
| Numeric printing | 2 | 2 | 0 |
| Reroll and while fixes | 9 | 9 | 0 |
| Edited JSON, counted by original source | 4 | 4 | 0 |
| Scale | 54 | 41 | 0 |
| Rotation and mirror, including controls | 432 | 0 | 0 |
| Rewrite matrix, including Markdown | 240 | 6 | 0 |
| Compiling repository sources and seeded sweep | 1,158 | 0 | 781 |
| **Total** | **1,909** | **71** | **782** |

`report/count.mjs` deduplicates the complete input text across scripts.
Line-ending, indentation and final-newline variants count separately.
Pages, repeated commands, derived output, auxiliary callers and extra
manual reductions do not add test cases. A declared JSON limitation is
reported separately below. The 71 include six inputs with known failures
alone (W1 × 4, F5 × 1, T3 × 1).

## P1 · R1 · Rounding an existing operand changes unrelated geometry

Run `node --import tsx report/precision.mjs`. The dispatcher gets the exact
arguments below. Both original sources and both returned sources compile.
Both commands exit 0. This is one numeric printing defect with two write
paths. Neither needs `--unsafe`. The operands already exist in the input.

### R1a · Repairing one bed deletes a room from the drawing

```arch
plan "P" { wall w thickness 200 { (0,0) (3000,0) } furniture bed at (500,0) if 0.0004 > 0 { room at (4000,0) size 3000x3000 } }
```

`repair - -o -` prints `furniture bed at (500, 100)` and `if 0 > 0 {`.
Its sole log line is `moved bed#1 (500,0) → (500,100) — pushed clear of wall "w_1"`.
`repair - --json` gives `ok:true` and `unresolved:[]`.
`describe().rooms.length` falls from 1 to 0.

The wall extends 200/2 = 100 mm either side of its centre. Moving the bed
to y = 100 clears it. Independently, 0.0004 > 0 is true, so the 3 m × 3 m
room must remain. The [repair table](docs/language-reference.md#L5959)
specifies “the `at` point” for a literal furniture placement.

`src/repair.ts` (`repairPass`) prints the whole edited plan.
`src/format.ts` (`checkedPlan`, `sameTree`) permits a three-decimal reparse
in repair mode. The change of branch causes no compile error to reject.

### R1b · Applying an attachment fix widens a door by 200 mm

```arch
plan "P" { wall id=w exterior thickness 200 { (0,0) (4000,0) } door at (1500,500) width 1/0.00125 }
```

`fix - -o -` logs `applied [W_DOOR_OFF_WALL] attach the door to wall "w" at 37.5%`.
The replacement is `door on w at 37.5% width 1 / 0.001`.
`describe().doors[0].width` changes from 800 to 1000.
`fix - --json --dry-run` also accepts the edit.

[W_DOOR_OFF_WALL](docs/error-codes.md#L4666) says “Move the door onto a wall,
or name its host”. Its foot should be at 1500 / 4000 = 37.5% and its
width should stay 1 / 0.00125 = 800 mm. `src/fix-producers.ts`
(`offWallFix` → `rewrite` → `emitOpening`) reprints the width too.
Both paths use `src/expr-source.ts` (`exprToSource`, `numLiteral`,
`literalPrinter`) with `fmtSource` in `src/num-format.ts`.

**Card check for R1.** No matching card. RM9.54 concerns output compiling,
RM9.554 instance coordinates, RM9.637 attachment feasibility and RM9.563
position parentheses. The formatter's lossless path already exists.
[Changelog](CHANGELOG.md#L1878) documents rounding numbers these commands
**compute**. Here rounding a pre-existing operand changes what gets computed.

## P1 · R2 · A loop rewrite deletes a component used by another file

Run `node --import tsx report/reroll.mjs`. It writes only temporary copies.

### R2a · Reroll merges statements across an export

Save the following as `parts.arch` without a final newline.

```arch
plan "P" {
  column at (0,0) size 200x200
component B() { column at (0,0) size 300x300 }
  column at (500,0) size 200x200
  column at (1000,0) size 200x200
}
```

The entire `main.arch` is `plan "Q" { import "parts.arch": B place B() as u at (0,0) }`.
The dispatcher runs `describe main.arch --import-root <temp> --json` before
and after `reroll parts.arch --write --json`. The first describe exits 0
with no diagnostics. Reroll exits 0 with `ok:true,wrote:true,applied:1`.
Reroll writes the following file.

```arch
plan "P" {
  for i in 0..3 {
    column at (i * 500, 0) size 200x200
  }
}
```

The module's SVG is unchanged. The second describe exits 2 with
`E_IMPORT_NOT_EXPORTED`, `E_UNKNOWN_COMPONENT` and `W_EMPTY_PLAN`.
The 300 × 300 column was the caller's only element.

[Language reference](docs/language-reference.md#L1040) requires “≥3
CONSECUTIVE statements”. The physical runs have length one and two.
Expect zero applicable loops and the export still present. The same script
replaces the intervening definition with `north up`, `grid 100` or a
blank line. Each disappears in the same replacement. The blank-line variant
is a stricter ownership check from the brief.

`src/reroll.ts` (`detectCandidates`, `buildCandidate`) scans `plan.body`
apart from `plan.components`, then replaces everything between the first
and last spans. Only comments guard that gap. `src/cli/commands-author.ts`
(`cmdReroll`) verifies the current drawing. No matching card. RM9.179
concerns errors in the original plan, RM9.744 the while fix and RM9.750
malformed UTF-8. This input is valid ASCII.

### R2b · The default while fix can erase the same export

Keep the caller, script and `describe` commands from R2a. Change only `parts.arch` as shown.

```arch
plan "P" {
let i = 0
component B() { column at (0,0) size 300x300 }
while i < 2 {
  column at (i*500,0) size 100x100
  i=i+1
}
}
```

`fix parts.arch --json` exits 0 and leaves only the two-iteration
`for i in 0..2` loop inside the plan. The caller goes from exit 0
(`W_WHILE_DEPRECATED`) to exit 2 with the same three codes as R2a.
[The canonical shape](docs/language-reference.md#L995) requires the
initializer “immediately before” the loop. One component stands between
them. Keep the component or offer no edit. In `src/while-fix.ts`,
`canonicalShapeAt` tests adjacency within the filtered body, and
`buildCandidateEdit` replaces the whole source interval. Same failure
class as R2a. RM9.744 W1 covers comment loss. It does not mention deleted exports.

## P2 · Information loss and incorrect refusals

Run `node report/fmt.mjs`. For F1–F5 it runs `node dist/cli.js fmt - --json`
twice, feeding the first `formatted` to the second, and checks the library separately.
Each block is a complete `.arch` without a final newline. F5 uses escapes for exact
bytes. Both passes exit 0 in all five cases. Excerpts below omit unchanged lines.

### F1 · P2 · A comment inside one expression attaches to a different binding

```arch
plan "P" { let a=1 let b=2 + # B
3 }
```

Actual output includes `let a = 1  # B` then `let b = 2 + 3`.
The offset of `# B` is between the plus and the last operand of **b**, after
the start of b. Keep it with b. In `src/format.ts`, `weaveSlots` steps back
to the preceding slot for an interior comment of a leaf, then tests whether
that slot ended on the same physical line. RM9.525 covers block membership. Both siblings belong to the same block.

### F6 · P2 · Formatting erases the evidence for parser warnings

Run `node --import tsx report/diagnostics.mjs`. For F6 and J1 it calls the CLI dispatcher with
`fmt - --json` or `validate - --stage drafting --json` and runs the named public
functions on the exact strings. Each snippet starts at column one and ends at `}`.

```arch
plan "P" { north up north down }
```

`describe().diagnostics` codes change from `[W_SETTING_REPEATED,W_EMPTY_PLAN]`
to `[W_EMPTY_PLAN]`. The settings printed are `units mm` and `north down`.
[Language reference](docs/language-reference.md#L99) says the second setting
“still overrides the first one's value (the last one wins), and is
`W_SETTING_REPEATED`”. The drawing is identical. One repetition became zero.

The same check fails with `plan "P" { theme { foo: "x" } }` and
`plan "P" { style wall { strok: "x" } }`. Only `units mm` and, for the
second, an empty style block survive. `W_UNKNOWN_THEME_KEY` and
`W_UNKNOWN_STYLE_KEY` respectively disappear, leaving just `W_EMPTY_PLAN`.
The parser [warns and ignores an unknown attribute](docs/language-reference.md#L5774).
The requested formatter invariant requires preserving the warning-producing text
or refusing the edit. This matters for a subsequent strict check.

`src/parser.ts` (`#settingWritten`, `#parseTheme`, `#parseStyle`) records
the warning but retains only effective values. `src/format.ts` (`readsBack`,
`contentOf`, `formatPlan`) accepts the smaller tree. No matching card found.
RM9.632 protects parsed content and boundaries. These examples lose warnings
even though the effective values agree.

### J1 · P2 · A round trip silently reopens the drafting north question

```arch
plan "P" { north up column id=c at (0,0) size 300x300 }
```

`planToJson` has neither `north` nor `dropped`. `planJsonToArch` returns
`plan "P" {\n  units mm\n  column id=c at (0,0) size 300x300\n}\n`.
The SVG matches. Before, `at_stage.clean` is true and `next` is null.
After, `clean` is false and `next.message` starts “The plan writes no
`north`”. Both commands exit 0.

[Stages](docs/analysis.md#L3626) says “Any written `north`, `north hidden`
included, answers it.” Carry explicit up, or disclose the loss of its
authorship as for automatic ids. `src/plan-json/to-json.ts` (`resolvedToJson`,
`northIsDefault`) omits up. Even a supplied `"north":"up"` is skipped in
`src/plan-json/emit.ts` (`emitArch`). `src/cli/commands-analyze.ts`
(`northUnstated`) reads presence. No matching card. RM1.2d concerns
`fmt` adding an absent north, the opposite direction on a different path.

### J2 · P2 · The JSON reader silently discards typed fields it cannot use

Run `node --import tsx report/json-fields.mjs`. These are **edited JSON**
tests. Export each input with `planToJson`, add the indicated fields to
row 0, then run `planJsonToArch` and `compile - --from-json -o -`. Each
edit produces `diagnostics:[]`, exit 0, empty stderr, and byte-identical
source to the unedited import.

| Complete .arch input | Add to the row | Actual line after import |
| --- | --- | --- |
| `plan "P" { wall id=w exterior thickness 100 { (0,0) (3000,0) } opening id=o at (1000,0) width 800 }` | `openings[0]` gets `{"hinge":"left","swing":"out"}` | `opening id=o at (1000,0) width 800 wall exterior` |
| `plan "P" { wall id=w exterior thickness 100 { (0,0) (3000,0) } window id=v at (1000,0) width 800 }` | `openings[0]` gets `{"swing":"in"}` | `window id=v at (1000,0) width 800 wall exterior` |
| `plan "P" { furniture id=f bed at (0,0) }` | `furniture[0]` gets `{"anchor":"top-left","flush":true}` | `furniture id=f bed at (0,0) size 1500x2000` |
| `plan "P" { wall id=w exterior thickness 100 { (0,0) (3000,0) } }` | `walls[0]` gets `{"material":"poche","material_angle":30,"material_scale":2}` | `wall id=w exterior thickness 100 { (0,0) (3000,0) }` |

[W_JSON_IGNORED_FIELD](docs/error-codes.md#L5534) says “The field has
the right type, but the drawing does not use it” and “A window or cased
opening does not use door fields.” Name the unused keys by path or reject
the combination. A bed has no room to anchor to here, and the default
material suppresses both hatch arguments. The reverse export already
reports `poche hatch`.

`src/plan-json/from-json.ts` (`validateOpening`, `validateFurniture`,
`validateWall`) accepts these values without recording their suppression
in `src/plan-json/emit.ts` (`emitOpening`, `emitFurniture`, `emitRows`).
Grouped as one reader gap. Related to **completed RM9.636**. Its current
checks cover other ignored fields, including `door_kind`, `open` and
`slide`. RM9.548 covers unknown keys. No separate open card found.

### M1 · P2 · In-place Markdown reports success with zero blocks on CR input

Run `node --import tsx report/writes.mjs`, which invokes
`md <temp>.md --in-place --json` twice on isolated files. For a minimal manual reproduction, run
`printf '~~~arch\rplan "P" {}\r~~~' > sample.md` in an empty temporary
directory and use `md sample.md --in-place --json`. The matrix includes
the following version with ownership markers, shown as a JSON string.

```json
"~~~arch\rplan \"P\" {\r# start\rcolumn id=c at (100,200) size 300x300\r\r# end\r}\r~~~"
```

Both versions give `"blocks":0,"changed":false`, exit 0. No image or fold.
With LF the same single pair of fences gives `"blocks":1,"changed":true`.
[CLI reference](docs/cli-reference.md#L218) says “each block stays, folded,
under its image”. There is one opening fence and one matching close.
[CommonMark line endings](https://spec.commonmark.org/0.31.2/#line-ending)
include a single carriage return. `src/cli/commands-render.ts` (`mdInPlace`)
normalizes CRLF only and `src/markdown.ts` (`extractArchBlocks`) splits on
LF. No matching card. RM9.708 covers `finish` and RM9.750 undecodable bytes.

### T1 · P2 · Signs and metric suffixes remove the off-grid allowance

Run `node --import tsx report/scale.mjs`. The CLI arguments for T1–T3
are `transform - --scale <factor> --json --dry-run`. No refusal writes a file.
The [CLI reference](docs/cli-reference.md#L756) specifies “a thing written off
the grid is allowed the factor times half the `grid` more” and “A scaled number
is rounded to the fineness it was written with”.

```arch
plan "P" { grid 100 column id=c at (140mm,0) size 200x200 }
```

With factor 2 this exits 2, `not-uniform`, “column "c" would have its corner
at x = 300 mm, 100 mm from 200 mm (the old 100 mm × 2); at most 50 mm is
allowed”. Change only `140mm` to `140` and it exits 0, writing `(280,0)`
in the preview with `off_grid_tolerance_mm:150` and `max_error_mm:100`.
`0.14m`, `-140` and even `(140,-100)` are refused. Of 48 sign, offset,
base and spelling combinations, 36 are refused.

140 snaps to 100. Twice 140 snaps to 300. The error against twice 100
is 100 mm, within 50 + 2 × 50 = 150 mm in every spelling and reflection.
`src/cli/transform-check.ts` (`compareScaled` → `writtenAt` → `plain`,
`wroteOffGrid`) accepts only unsigned bare numbers and abandons both
axes if either fails.

A second way to lose the same allowance is
`plan "P" { grid 100 wall id=w exterior thickness 200 { (0,0) (4000,0) } door id=d at (1140,0) width 800 }`.
The same command refuses the 100 mm error (2300 vs 2200). Replacing
`at (1140,0)` with `on w at 1140` succeeds and writes `on w at 2280`.
The opening branch passes scalar positions to `placed` and discards point
positions. No matching card. RM9.7 introduced scaling, RM9.750 F5 is about
unchanged numbers.

### T2 · P2 · The writer rounds an exact grid result to a whole millimetre

```arch
plan "P" { grid 0.5 column id=c at (101,0) size 200x200 }
```

Factor 0.5 exits 2, `not-uniform`, “column "c" would have its corner at
x = 51 mm, 0.5 mm from 50.5 mm (the old 101 mm × 0.5); at most 0.25 mm
is allowed”. The old coordinate spans 202 grid intervals. Halving gives
101 intervals, exactly 50.5 mm, with zero error. For `grid 2.5` and x = 105
the same command succeeds but prints 53 instead of 52.5 (`rounded:1`).
The compiler snaps that one back to the right position.

`src/cli/transform.ts` (`scaleSource`) substitutes 1 for every non-integer
grid before `fineness` and `snap`. `compareScaled` in
`src/cli/transform-check.ts` checks the real grid.
No matching card found, including RM9.7 and RM9.750.

## P3 · Comment and blank-line ownership

Run `node report/fmt.mjs` for the next three cases. The command for both passes is `fmt - --json`.

### F2 · P3 · Hoisting a setting leaves its trailing comment on a binding

```arch
plan "P" { let a=1 north up # N
}
```

Actual output has `north up` by itself and `let a = 1  # N`.
The token immediately preceding the comment is `up`. Keep it on `north up`.
`src/format.ts` (`formatPlan`) emits settings separately from the slots
passed to `weaveSlots`. RM1.2d covers an absent north. RM9.525 mentions
site and theme blocks. It does not mention the north line.

### F3 · P3 · A file footer becomes a plan comment

```arch
plan "P" {} # end
```

Actual suffix is `  # end\n}\n`. The original brace depth at the comment
is 0, the output depth is 1. Keep it after the closing brace.
`src/format.ts` (`formatPlan`) selects body comments with a lower bound
only. RM9.525 has a related same-block criterion but no file footer case.

### F4 · P3 · A point group separator disappears

```arch
plan "P" { wall w thickness 100 { (0,0)

(3000,0) } }
```

Actual line is `wall w thickness 100 { (0, 0) (3000, 0) }`.
There are two line breaks between points in the input and zero in the output.
Under the requested blank-line rule one empty line should separate these
points. In `src/format.ts`, `wallDoc` falls back to plain printing when
there is no comment, bypassing `slotsDoc` and `gapHasBlank`. RM9.525
covers comments, RM9.632 B1 gaps by standalone comments. This stricter
layout check comes from the audit brief.

## Already tracked · Excluded from the new findings

### W1 · P2 · Existing RM9.744 W1 also affects interior comments

`node --import tsx report/reroll.mjs` runs `fix - -o -` twice for each line ending.

```arch
plan "P" {
let i = # lo
0
while i < # hi
2 {
  column at (i*500,0) size 100x100
  i=i+ # step
1
# tail
}
}
```

On LF, CRLF, CR and mixed input the first pass exits 0, reducing four
comments to zero. The second makes no further change. Actual LF output
is `plan "P" {\nfor i in 0..2 {\n  column at (i*500,0) size 100x100\n}\n}`.
Expect one copy of each marker or a refusal. `src/while-fix.ts` (`buildCandidateEdit`) carries
comments in gaps after the initializer and condition, skipping their
interiors, the increment's interior and its footer. Only the tail is the
card's original location, but its comment multiset criterion covers all
four. Counted once as known.

### F5 · P2 · The second format still changes a CRLF file (known)

Run `node report/fmt.mjs` for two passes of `fmt - --json`.
Input bytes as a JSON string are `"plan \"P\" { # note\r \r\n}"`.
The first output contains `# note\r\r\n`, the second `# note\r\n`.
The second CLI answer has `changed:true`. Library equality fails too.
[Language reference](docs/language-reference.md#L60) says “Once the file is formatted,
`archlang fmt plan.arch --json` reports `changed: false`.”
`src/lexer.ts` (`lex`) removes trailing CRs before `src/doc.ts`
(`printDoc` / `trimBlanksEnd`) removes the space and exposes another CR.
No matching roadmap card. Same cause as [RR.20](docs/backlog.md#L2532),
distinct from RM9.744 W2 about pairing identical lines.

### T3 · P3 · Known duplicate of RM9.750 F5

Run `node --import tsx report/scale.mjs` for `transform - --scale 2 --json --dry-run`.

```arch
plan "P" { column id=c at (0.00,0) size 200x200 }
```

Factor 2 exits 0, reports `changed:true`, `scaled:1` and prints `(0,0)`.
Both coordinates are zero and the 200 mm sizes are fixed. Expect no change.
`src/cli/transform.ts` (`writtenMm`, `decText`, `scaleSource` → `change`)
compares the rewritten spelling. Excluded from new findings.

## Coverage and interpretation

### Position-only differences (excluded from defect counts)

```arch
plan "P" { room id=a at (0,0) size 3x3 }
```

`node --import tsx report/diagnostics.mjs` prints the spans before and after `format`.
The first `describe` warning `W_LENGTH_IN_METRES` spans [35,38) then
[50,53). The first `lint` warning `W_ROOM_TOO_SMALL` spans [11,38)
then [25,53). Raw bytes differ. The two strings put `3x3` at precisely
offsets 35 and 50, as expected for source locations. [The language reference](docs/language-reference.md#L6536-L6538)
says “`source.slice(span.start, span.end)` is the text it covers.” Keeping the
old positions would point at different text. I found no roadmap card requiring
identical spans across formatting.
See `src/format.ts` (`formatPlan`), `src/describe-full.ts` (`describe`),
`src/lint.ts` (`lint`) and the span exclusion in
[test/plan-json-roundtrip-law.test.ts](test/plan-json-roundtrip-law.test.ts#L21).
These differences are reported separately to retain the strict byte result.

### Mirror and rotation checks

Run `node report/frames.mjs` (seed `0x37a7`). The `transform` command supports
scaling. To test rotations and mirrors, the script composes `place` statements. Compare equal-depth
instances with identical ids against identity frames, so namespace differences
cannot hide a failure. In 24 generated bodies, all **240** SVG cycle comparisons
passed for four quarter turns in either direction and two or four reflections
on either axis, including rotated reflections. All 144 independent first-point
checks and 144 single-placement Plan JSON SVG comparisons passed.
[Frame semantics](docs/language-reference.md#L698) give the sign changes.
Clockwise maps (x,y) to (−y,x) in page coordinates.

### Rewrite matrix

`node --import tsx report/writes.mjs` runs 12 paths × 4 line-ending styles
× 3 indents (none, two spaces, tab) × 2 file endings, always on fresh temporary
copies. The 288 rows are command/input pairs. Six fail, all M1. Every command
exits 0. Both `fmt --write` and `repair -o` add the missing final break on
12/24 inputs each, consistent with a whole-file reprint. No foreign line
ending in the homogeneous files. No duplicate marker, lost marker or missing
gap before `# end`. Both `finish` stages, ordinary `fix`, inline, extract,
relative-room, `reroll --write`, `transform --scale 2` and `edit` all produce
changes. `edit` returns the source and leaves its input file alone.
The `edit` and `transform` results match the independently substituted strings exactly.
The script checks SVG equality for formatting, refactoring and rerolling,
and a second pass for formatting and Markdown.

### Corpus and generated sweep

Run `node report/sweep.mjs --list`. Seed `0x3700abcd`, fixed path order from
`git ls-files`. Five inputs use a virtual import world made from tracked
`.arch` files under their directory. Eleven distinct tracked inputs failed
initial compilation and are excluded. The generator varies dimensions,
grids, expressions, placements, indentation and LF, CRLF, CR or mixed line
endings. Half omit the final newline.

| Group | Read | Distinct | Compiled | Different describe bytes | Different lint bytes | Either | No JSON loss declared |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Repository | 703 | 689 | 678 | 71 | 397 | 404 | 127 |
| Generated | 480 | 480 | 480 | 61 | 377 | 377 | 325 |
| Total | 1,183 | 1,169 | 1,158 | 132 | 774 | 781 | 452 |

Among the 1,158 eligible sources, 781 differ when the raw `JSON.stringify`
results of `describe` and `lint` are compared before and after formatting.
All 781 agree after excluding `span` and keys ending in `Span`. All SVG
bytes match, including individual pages. A second pass changed nothing
for either `format` or `formatChecked` with line endings preserved.
Comment counts and text (ignoring trailing whitespace) match. The seeded
cases also retain the leading marker, trailing marker and following gap.

The sweep serialized and tried to read back **1,236 pages** from 1,158
sources. The 452 exports without a declared loss all recompiled with
byte-identical SVG. Of the 706 sources with a loss declaration, 375
matched, 327 changed SVG on at least one page (207 tracked, 120 generated)
and four failed to import. All four report `place`. The
[language reference](docs/language-reference.md#L793-L799) states
“A flattened document does not round-trip” and describes the dotted-id
error for imported components. The 120 generated differences came from
the `outdoor order` and `column order` cases. These results are separate
from the 144 placement checks and the focused north and JSON field tests.

## Unconfirmed and excluded

The 207 tracked sources with changed SVG already name losses. I did not
match every changed byte in those drawings to an individual loss warning.
Additional silent losses within that subset remain unconfirmed. The
repository-wide comment comparison checks text and multiplicity. Ownership
was tested on marked inputs and reduced examples. A match in the broader
comparison cannot establish correct attachment for every comment.
