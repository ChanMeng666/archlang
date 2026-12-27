# ArchLang correction audit

At `c46b0d14a83b48662c330ecaf4a7b727dd92441f`, two `repair` moves can put furniture through a solid wall or over missing floor. Both return an empty `unresolved` list. The highest priority for `fix` is to check the chosen host and the actual printed placement. In one case the suggested edit turns a compilable door into a compile error. The CLI rolls that one back, but a consumer applying the individual suggestion gets the error.

| Cases | Surface | Consequence |
| --- | --- | --- |
| 01–02 | `repair` | A wall crossing or a missing part of the floor goes unnoticed. |
| 03–07 | Off-wall fixes | A wall pin, a curved run, a tie, rounding and an occupied span each expose a different error. |
| 08–11 | Radius, window height, CLI progress, alignment | A dependency is lost, a fix creates another error, or the log claims progress on identical text. |
| 12–13 | `finish` | Reissuing drops a comment. The reference also overstates the lint guarantee. |
| 14–15 | A lint hint and the public edit API | A proposed slide still fails. An insertion into empty text disappears. |

Of the 15 reproduced cases, 12 give wrong results, one is a false positive and two concern wording. Case 15 uses only the public edit API with a caller-supplied suggestion.

## Reproduction

From the repository root, with Node v24.22.3 here, run the following commands. The last two read the built public entry points and use stdin for the CLI.

```sh
npm ci
npm run build
timeout 240s node --max-old-space-size=768 report/sweep.mjs --cli
node report/repro.mjs
```

`node report/repro.mjs 01` runs one numbered case. The script reads the complete `arch` blocks below and asserts the observed failures and the controls. It prints selected result fields. In this report “paste” means apply just that diagnostic's indicated suggestion to the original text, then compile and lint. A CLI pass can see further fixes or roll back a bad edit. A CLI `ok` value alone says nothing about new warnings.

### Coverage and limits

- The deterministic run (seed `0x114da53`) generated **3,424 inputs**. It reached 36 codes and 43 code/tier combinations. It pasted all 1,983 machine-applicable and 609 maybe-incorrect suggestions separately, including each alternative. It checked that the default gate skipped review edits and 64 placeholder suggestions. It also exercised the CLI's opt-in `while` proof via `proveWhileFixes`. Use `--examples` to print the first input per signal.
- For each paste the script independently splices the original JS string from right to left, checks the public edit result against it and recompiles the pasted text. Offsets are UTF-16 units (`src/diagnostics.ts:11–18`). It counts diagnostics per level and code. Newly visible lint after a previously failing compile is not counted as a regression. The geometric checks use formulas for straight and circular projections, intervals for openings, an explicit rectangle for the gap in a floor and the actual wall segment crossed. The repro script also tests hand-written alternatives.
- The sweep exercised `repair` on 596 inputs (397 changed) and `finish` on 396 (370 changed). For repair it compared change records with the resulting resolved geometry and checked a comment outside the changed statements. Changed output uses canonical formatting (`src/repair.ts:203–205`), so whitespace changes alone did not count as defects. For finish it checked the default and accessibility-advisory profiles, subject to the exceptions in ADR 0024 lines 96–115. It exercised LF and CRLF, Chinese names, empty labels, repeated placements on one and multiple storeys, all quarter-turns with and without reflection, exact thresholds and coordinates near the model limit. A control checks the 60 mm paper threshold using the outer wall faces.
- A second run changed no source in those repair and finish samples, or in the 43 CLI replays (one representative per code/tier, 39 changed on the first run). No uncaught exception, timeout or memory failure occurred in the bounded run. These targeted samples give no performance bound. They cover only a subset of prose hints, imports and interacting edits. Counts below describe the constructed cases only.
- Duplicate screening used `npm run -s lookup` and `git grep` across `docs/backlog.md` and all six `cards.md` files. Related entries excluded from the count include RR.2, NR.1, NR.7, SR.10, SR.11, SR.13, M.22, G11, RM9.524, RM9.525, RM9.538, RM9.551, RM9.552, RM9.554, RM9.564, RM9.566, RM9.572 and RM9.604. G11 was read directly in `docs/plans/preview-and-remodel/cards.md:147–159`. The repeated-dimension issue belongs to RM9.566.

## 01. An opening on a different segment lets a table pass through a solid wall

**High · Wrong result · `repair`**

```arch
plan "P" {
wall id=w partition thickness 100 { (0,0) (5000,0) (5000,1000) (0,1000) }
opening on w at 8500 width 2000
furniture id=a table at (1000,-1050) size 3000x1000
furniture id=b table at (2000,-500) size 1000x400
}
```

**Observed.** `W_FURNITURE_OVERLAP` becomes a clean compile and lint. Repair moves `b` from `(2000,-500)` to `(2000,50)`, reports “separated from an overlapping piece; pushed clear of wall "w"” and returns `unresolved: []`. This happened on 77 of 96 variations.

**Expected.** Leave `b` in place and report the crossing, as happens with `width 1999`. The centre travels from `(2500,-300)` to `(2500,250)` across the first run at `y=0`. The opening starts after the first two runs and is centred at `(2500,1000)`. The first run is solid for all 5,000 mm. The language reference promises to leave out and report a move through a wall (`docs/language-reference.md:5792–5794`, ADR 0006 lines 97–102).

**Cause and smallest fix.** `src/repair.ts:1661–1665` tests Euclidean distance to every opening of the polyline. At distance 1,000 the half-width test just passes. Require a cut on the crossed run and test its interval along that run. Retain adjacent collinear continuations. Test widths 1,999, 2,000 and 2,001, plus a real cut in the first run.

## 02. Five sample points miss the notch under a repaired table

**High · Wrong result · `repair`**

```arch
plan "P" {
room polygon (0,0) (4000,0) (4000,4000) (1800,4000) (1800,2000) (1200,2000) (1200,4000) (0,4000)
furniture id=a table at (1000,500) size 2000x1000
furniture id=b table at (1000,1000) size 2000x1000
}
```

**Observed.** Repair moves `b` to `(1000,1500)` with reason “separated from an overlapping piece” and `unresolved: []`. Only `W_ROOM_DISCONNECTED` and `W_NO_ENTRANCE` remain. All 160 generated notches left some of the inset footprint over the gap.

**Expected.** Decline and report this move under `docs/language-reference.md:5792–5796` and ADR 0006 lines 97–102. The original table ends at `y=2000`. The new one ends at 2,500. No floor exists over `x=1200…1800, y=2000…2500`. Even after the implementation's 100 mm inset, 600 × 400 mm of table has no floor.

**Cause and smallest fix.** `src/repair.ts:1628–1644,1691–1696` samples the centre and four inset corners. Their x coordinates are 1,100, 2,000 and 2,900. Check the inset footprint against the union of floors. For an orthogonal notch, testing coverage in each strip between consecutive room vertices suffices. Test this notch, a rectangle without it, and a second room filling the gap.

## 03. A named door host is discarded for a shorter, incompatible wall

**High · Wrong result · `W_DOOR_OFF_WALL`**

```arch
plan "P" {
wall id=w exterior thickness 200 { (0,0) (5000,0) }
wall id=p partition thickness 100 height 1800 { (0,1000) (5000,1000) }
door at (2500,800) width 800 wall w
}
```

**Observed.** The only input diagnostic is `W_DOOR_OFF_WALL`. The machine edit is `door on p at 50% width 800`. Pasting it yields `E_OPENING_ABOVE_WALL` (2,100 mm head, 1,800 mm host). Default CLI `fix` rolls back with `passes: 0` and `unresolved: ["W_DOOR_OFF_WALL"]`. All 72 named-host samples switched walls and 58 gained this error.

**Expected.** `door on w at 50% width 800` compiles and lints cleanly. “`wall <ref>` pins the door to a wall by `id` or `kind`” (`docs/language-reference.md:2211–2212`). Both walls are standing. G11 concerns demolition.

**Cause and smallest fix.** `src/elements/door.ts:680–695` passes all walls to the producer. `src/fix-producers.ts:106–111,257–264` selects by distance and drops `node.wall`. Restrict candidates to the authored host before projection, withholding the edit if no compatible host exists. Test the explicit id with both a low and a full-height neighbouring wall and verify the host id in the result.

## 04. Projecting onto the chord sends an opening to the wrong place on a curve

**High · Wrong result · `W_WINDOW_OFF_WALL`**

```arch
plan "P" {
wall id=w exterior thickness 100 { (0,0) arc (5000,0) radius 2500 cw }
window at (1000,-1500) width 800
}
```

**Observed.** The machine edit `window on w at 20% width 800` gives no further diagnostics. Its resolved centre is `(477.458,-1469.463)` mm. All 160 generated bisector cases missed the radial projection by more than 0.001 mm.

**Expected.** `window on w at 25% width 800` gives `(732.233,-1767.767)` mm. From the centre `(2500,0)`, the input vector `(-1500,-1500)` points 45° along a 180° arc. The perpendicular foot is one quarter of the run. See the projection contract at `src/fix-producers.ts:185–188,233–239` and “an arc contributes its arc length” at `docs/language-reference.md:2088–2091`.

**Cause and smallest fix.** `src/fix-producers.ts:190–207` uses endpoint differences for all lengths and projections. Use actual segment lengths and the arc's clamped radial projection, then accumulate distance along the wall. Test both turn directions, a straight run after an arc and the exact quarter point.

## 05. Equally near runs of a single wall bypass the ambiguity gate

**High · Wrong result · `W_DOOR_OFF_WALL`**

```arch
plan "P" {
wall id=w exterior thickness 100 { (0,0) (4000,0) (4000,4000) (0,4000) close }
door at (2000,2000) width 900
}
```

**Observed.** Default `fix` writes `door on w at 12.5% width 900`, placing the door at `(2000,0)`. Cycling the same ring's first vertex to `(4000,0)` leaves the recommendation at 12.5% but puts the door at `(4000,2000)`. Both outputs lint cleanly. All 32 ties within a single U-shaped wall got automatic edits.

**Expected.** No unattended edit. The four distinct projected points are all exactly 2,000 mm away. ADR 0011 lines 37–42 and 71–75 require uniqueness and downgrade a choice to `maybe-incorrect`. The sweep's two-wall controls get that tier.

**Cause and smallest fix.** `src/fix-producers.ts:204,217–226,264` collapses all runs to one minimum per wall and retains the first equal projection. Track ties between distinct projected positions, including those on one wall. Test cyclic shifts of this square and a unique nearer edge. Deduplicate two segments projecting onto the very same vertex.

## 06. A percentage rounded to three decimals moves a legal jamb off the wall

**High · Wrong result · `W_DOOR_OFF_WALL`**

```arch
plan "P" {
wall id=w exterior thickness 200 { (0,0) (33554000,0) }
door at (450,1000) width 900
}
```

**Observed.** `door on w at 0.001% width 900` clears `W_DOOR_OFF_WALL` and adds `W_OPENING_PAST_WALL_END`, reporting a 114 mm overrun. The printed percentage locates the centre at 335.54 mm. In 31 of 32 long-wall cases the projected jamb was exactly on the boundary before printing and past it afterwards.

**Expected.** `door on w at 450 width 900` gives the exact projected interval `[0,900]` with no warning. The wall is within `MODEL_RANGE_MM` (`src/num-format.ts:30`). Millimetre positions are legal (`docs/language-reference.md:2236–2239`). See the free-end rule at `docs/error-codes.md:5633–5641` and ADR 0011 lines 37–39.

**Cause and smallest fix.** `src/fix-producers.ts:106–110,257–266` emits a percentage without checking the round trip. Prefer an exact distance when the printed percentage changes the fit. Validate both jambs after printing and snapping. If the exact projection itself overhangs, withhold the unsafe edit. Test the long wall above and a 5,000 mm wall with centres 0 and 450.

## 07. A machine edit cuts a door directly through an existing window

**High · Wrong result · `W_DOOR_OFF_WALL`**

```arch
plan "P" {
wall id=w exterior thickness 200 { (0,0) (5000,0) }
window on w at 50% width 800
door at (2500,800) width 800
}
```

**Observed.** Default `fix` produces `door on w at 50% width 800`. Its JSON reports `ok: true` and `unresolved: []`. `W_DOOR_OFF_WALL` is replaced by `W_OPENING_OVERLAP`. Both intervals are exactly `[2100,2900]`. All 32 occupied-host samples gained the overlap.

**Expected.** Withhold the machine fix on a blocked span. Two openings cannot share wall length (`docs/error-codes.md:5609–5618`). Moving the door left or right requires a choice (ADR 0011 lines 71–75). This uses one literal door and one already hosted window, with no shared statement or nib move.

**Cause and smallest fix.** `src/fix-producers.ts:250–267` only asks which wall is nearest. Check the projected interval against the other openings before promotion, using the host clearance check already used at `src/attach.ts:95–119`. Test both statement orders and a control whose window is clear of the projection.

## 08. Fixing a radius freezes a parameter in the endpoint

**Medium · Wrong result · `E_ARC_RADIUS` and `E_ROOM_ARC_RADIUS`**

```arch
plan "P" {
let L = 4000
wall exterior thickness 200 { (0,0) arc (L,0) radius 500 cw }
}
```

**Observed.** The machine edit is `arc (4000, 0) radius 2000 cw`. It compiles. Changing `L` to 3000 afterwards leaves the end at `(4000,0)`. Both producers erased `L` in all 72 wall and 72 room variants. The input uses integers only.

**Expected.** `arc (L,0) radius 2000 cw`. The radius is half the 4,000 mm chord, and changing `L` to 3000 should then put the endpoint at `(3000,0)`. The documented edit “substitutes the minimum” (`docs/language-reference.md:2068–2072`, room variant at 2020–2022, and `docs/error-codes.md:375–381`).

**Cause and smallest fix.** `src/elements/wall.ts:424–438,448–459` and `src/elements/room.ts:1402–1412` replace the entire arc using resolved endpoint numbers. Record the radius expression span and replace only that expression. Check the minimum against the retained endpoint. Test the later parameter change on walls and rooms, with and without a grid.

## 09. Lowering a window head creates a window of zero height

**High · Wrong result · `E_OPENING_ABOVE_WALL`**

```arch
plan "P" {
wall id=w exterior thickness 200 { (0,0) (5000,0) }
window on w at 50% width 800 sill 3000 head 3100
}
```

**Observed.** The only error is `E_OPENING_ABOVE_WALL`. The machine suggestion `head 3000` changes it to `E_SILL_ABOVE_HEAD`. Default `fix` keeps that change because the error count stays at one. With an implicit sill and `height 900` on the wall, lowering `head 2100` to 900 even leaves both errors on paste. The CLI rolls that variant back.

**Expected.** Withhold the machine suggestion when `sill >= wallHeight`. The constraints are `sill < head <= wallHeight` (`docs/language-reference.md:5435–5437`, `docs/error-codes.md:2039–2045`). There is no solution by lowering only the head. The author must choose whether to lower the sill or raise the wall. With `sill 2999` the proposed head works.

**Cause and smallest fix.** `src/datum.ts:366–390` tests for a written head and a single occurrence but omits the sill check. Gate the edit and catalogue advice on available height. Test the sill one millimetre below, at and above the wall height and test the default 900 mm sill.

## 10. The CLI counts four successful passes on identical text

**Medium · False positive · `fix` progress and head-height diagnostic**

```arch
plan "P" {
wall id=w exterior thickness 100 height 900 { (0,0) (5000,0) }
window on w at 50% width 800 head 900
}
```

**Observed.** The correct `E_SILL_ABOVE_HEAD` is accompanied by `E_OPENING_ABOVE_WALL` claiming a 2,100 mm head. Its suggestion replaces `head 900` with `head 900`. Feed the plan to `node dist/cli.js fix - --dry-run --json`. Exit 2, `ok: false`, `passes: 4`, four identical `E_OPENING_ABOVE_WALL` applications, equal input and output hashes and no diff.

**Expected.** Only `E_SILL_ABOVE_HEAD`, `passes: 0`, `applied: []`, no diff. The written head equals the wall height, so it does not exceed it (`docs/error-codes.md:2043`). ADR 0011 lines 58–62 says “It stops on zero progress”.

**Cause and smallest fix.** `src/datum.ts:360–366,383–389` substitutes the recovery default before diagnosing the authored head. Check the original values for diagnostics. Separately, `src/cli/commands-author.ts:347,365–369` counts accepted suggestions instead of checking for a text change. Break before logging when `report.output === current`. Test the JSON above and a batch with one effective edit plus a no-op.

## 11. Spelling correction offers an alignment that its own direction forbids

**Medium · Wrong result · `E_ROOM_ALIGN`**

```arch
plan "P" {
room id=a at (0,0) size 4000x3000
room right-of a align lef size 3000x3000
}
```

**Observed.** The message proposes `left` and so does the machine edit. Pasting it fails with `E_ROOM_ALIGN_AXIS`. The CLI recovers in a second pass with `top`. Of 88 generated `E_ROOM_ALIGN` suggestions, 39 introduced the axis error.

**Expected.** Offer `top` directly if interpreting `lef` as the leading edge, or withhold the automatic edit. `right-of` aligns vertically (`docs/error-codes.md:2820–2822,2839–2841`). The leading-edge counterpart is already defined in `src/ast.ts:243–266`.

**Cause and smallest fix.** `src/elements/room.ts:924–934` searches all six words and passes the result to `src/fix-producers.ts:380–390` before checking its axis. Translate any match through `relAlignCounterpart` before building both message and edit. Test `right-of … lef`, `below … botom` and a legal near miss in a single paste.

## 12. Reissuing a sheet removes an authored comment

**High · Wrong result · `finish --only sheet --reissue`**

```arch
plan "P" {
wall exterior thickness 200 { (0,0) (30000,0) }
scale 1: # 留下
 10
}
```

**Observed.** `finish(s, {only:"sheet", reissue:true})` returns `changed: true` and a clean result with `paper A1 landscape` and `scale 1:50`. The text `# 留下` is gone. The change's `from` is `"scale 1: # 留下\n 10"`. All 160 generated reissues dropped the embedded comment, including the parallel case between paper size and orientation.

**Expected.** Keep the comment once, for example `scale 1: # 留下` followed by ` 50` on the next line. ADR 0024 lines 49–54 and 65–67 permits changing paper and scale and promises “every authored byte and comment survives”. See also `docs/language-reference.md:5848–5855`.

**Cause and smallest fix.** `src/finish.ts:906–922,1274–1284` replaces the whole span with newly composed text. Replace the value tokens only, or decline a replacement that would swallow a comment. Test scale and paper, LF and CRLF, a comment between tokens, the exact count of its UTF-8 bytes and a byte-identical second run.

## 13. The reference promises a dimension fallback that the current rule excludes

**Low · Wording · `finish`**

```arch
plan "P" {
wall id=w exterior thickness 200 { (0,0) (4000,3000) }
window on w at 2000 width 800
}
```

**Observed.** Compile and lint start clean. `finish(s)` adds `dims auto all` and returns `unresolved: []`. Lint now reports `W_OPENING_NOT_DIMENSIONED`. Manually switching to `dims auto overall` clears that warning.

**Expected.** `docs/language-reference.md:5857–5864` promises no new code under any profile except a named kitchen exception, and gives exactly this angled-window example for stepping down to `overall`. ADR 0024 lines 96–104 and 110–115 explicitly exclude drafting codes and residential-advisory profiles. The implementation follows the amended ADR.

**Cause and smallest fix.** Update the reference above and the similar assertion at `src/finish.ts:25–30` to describe the actual exclusions at `src/furnish.ts:270–299` and `src/finish.ts:314–316`. Keep this lint-clean input as a documentation example checked against the default finish and subsequent lint, including the empty refusal list.

## 14. The first pocket-door hint recommends a side already known to be too short

**Low · Wording · `W_POCKET_RUN`**

```arch
plan "P" {
wall id=w partition thickness 100 { (0,0) (2000,0) }
door pocket on w at 800 width 900 slide left
}
```

**Observed.** The first hint reads “Slide it the other way — `slide right` — though that run is no longer.” Pasting `slide right` still reports `W_POCKET_RUN`, now 200 mm short. No structured reversal is offered.

**Expected.** Say the right run is longer but still 200 mm short, and omit the reversal instruction. The left and right runs measure `800 − 450 = 350` and `2000 − 800 − 450 = 750` mm. Each needs `900 + max(50,45) = 950` mm (`docs/error-codes.md:5698–5700`).

**Cause and smallest fix.** `src/lint/rules/doors.ts:1232–1249` gates the structured edit with `reverseFits` but still emits the imperative hint and assumes the opposite run is no longer. Reuse the measured length for the text. Test this plan and lengths 2,199 and 2,200 where reversal first works at 2,200.

## 15. The public edit API accepts an insertion into an empty buffer and loses it

**Medium · Wrong result · `applyFixes` API only**

This is a caller-supplied suggestion. No compiler producer is assumed to emit it.

```sh
node --input-type=module -e '
import {applyFixes} from "./dist/index.js"
const f = {title:"insert", applicability:"machine-applicable",
  edits:[{span:{start:0,end:0},newText:"plan \"P\" {}"}]}
const r = applyFixes("",[f])
console.log(JSON.stringify([r.output,r.applied.length,r.skipped.length]))'
```

**Observed.** `["",1,0]`.

**Expected.** `["plan \"P\" {}",1,0]`. A zero-width span denotes an insertion (`src/diagnostics.ts:40–44`). The output must include every committed edit (`src/fix-apply.ts:116–123`).

**Cause and smallest fix.** `src/fix-apply.ts:52–56` returns immediately when the original buffer is empty, even though `src/fix-apply.ts:232–236` committed and replayed the edit. Remove the early return and concatenate the parts. Test no edits, this insertion, and insertion before an existing Unicode character.
