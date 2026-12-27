# ArchLang compiler limits

Tested `c46b0d14a83b48662c330ecaf4a7b727dd92441f` from `origin/main`, on Linux with Node 24.22.3 and npm 11.19.1. Only this report and `report/` were added.

**No tested source crossed 10 seconds or 1 GB without a limit diagnostic.** No public call threw, timed out or hit the process limits. The most consequential result was a successful CLI compile that wrote infinite dimensions into the SVG. The exact step and compile drawing cutoffs held in the boundary tests.

| Findings | Impact |
| --- | --- |
| 1–2 | Incorrect SVG dimensions or scale text |
| 3–6, 8 | Rejections of in-range values, a redundant error, or a different character count |
| 7 | A discrepancy between the documented drawing total and lint coverage |
| 9–12 | Misleading diagnostics and undocumented range conventions |

## Reproduction and measurements

```sh
npm ci --no-audit --no-fund
npm run build
bash report/run.sh
```

Each `bash report/run.sh <case>` below runs three separate processes against `dist/index.js`. The last uses `lintWithCoverage`, the public form that exposes the skips behind `lint` (see `src/lint.ts:142–162`). Resolution errors give null coverage there. The CLI also reports source errors. A named case prints its full source and the relevant output fields. The runner logs differences from the documented expectations as data. A difference is a prompt to inspect the case, and does not by itself establish a defect.

Each process gets `timeout 60`, a 1 GiB data limit, a 640 MiB V8 old-space limit and a 4 GiB virtual address limit. A preliminary 1 GiB address-space limit prevented Node from reserving its code range before loading ArchLang. The table uses Linux peak resident memory. The 10 s and 1,000,000,000 byte thresholds are measurement criteria. The compiler's own limits are counts.

| Public call | Calls | Longest individual call | Input | Largest process RSS |
| --- | ---: | ---: | --- | ---: |
| `compile` | 2,485 | 579.30 ms | `draw-299999` | 255,448 KiB |
| `describe` | 2,485 | 319.96 ms | `aquarium` | 187,928 KiB |
| `lintWithCoverage` | 2,485 | 403.20 ms | `aquarium` | 225,092 KiB |

These measurements come from one complete run of 48 processes. Each surface ran three batches and 13 individually isolated budget tests. Times exclude startup, assertions and output logging. RSS includes the whole process, so the two batch peaks for describe and lint cannot be attributed to a single source. Maximum source size was 34,407 UTF-8 bytes. These are bounded local correctness tests, with no claim about worst-case runtime.

- `random` used seed 120726 for 2,424 cases including 2,048 two-instance plans. Of these, 1,055 used two levels, 1,036 used `卧室` and the rest used an empty label. The oracle reflects each corner, applies quarter turns and translates the extreme to one millimetre below, on or one millimetre beyond either signed limit. It checks the Scene floor polygons and described room boxes independently, or the offending instance and level. All 2,048 matched.
- The other 376 cases covered 120 straight windows, 180 settings and anchors, 20 ISO paper ratios, 48 Latin and Chinese NOTES strings, and eight stair and escalator lengths around the last accepted run. The discrepancies were 81 windows and four ratios, included in findings 3 and 4.
- `examples` adds 38 targeted cases and controls. `budgets()` adds 13 exact boundary tests. The 2,475 generated sources were distinct. `shipped` adds the ten largest top-level `examples/*.arch` files by bytes. All ten completed without errors.
- For the step oracle, a range loop with `n` iterations, a local string of `k` characters and a final string of `t` characters costs `13 + n × (14 + k) + 11 + t`. The nine built-ins are copied for the range and the final binding, ten bindings inside the loop. See `src/builtins.ts:70–133`, `src/ir/expand.ts:389–400,503,530–543,674–698` and `src/expr.ts:1032,1061,1117–1128`. One level and two sharing the budget passed at 4,999,999 and 5,000,000, then gave one `E_STEP_LIMIT` at 5,000,001. With two levels and `paper` the geometry and sheet passes both count. Totals 4,999,998 and 5,000,000 passed and 5,000,002 stopped on level 1. This agrees with `docs/adr/0022-exact-decisions-and-bounded-input.md:366–376`.
- The drawing oracle uses the hand calculation in finding 7. Two pages compiled at 299,999 and 300,000. At 300,001 the compiler named the crossing element and returned no pages. Describe succeeded at all three counts.

For duplicate review I used `npm run -s lookup -- <ids>` and `git grep` over `docs/backlog.md` and all six tracked `cards.md` files. Related records excluded from the new findings include M.1, M.2, M.8, M.15, M.19, N.6, N.7, NR.15, RR.4, RR.12, SR.27, U.22, FB.1, PS0.15, RM9.123, RM9.129, RM9.130, RM9.151, RM9.175, RM9.435, RM9.456, RM9.458, RM9.556, RM9.571, RM9.585 and RM9.611.

## 1. A valid pair of numbers produces infinite SVG dimensions

**Wrong result · high.** Run `bash report/run.sh physical physical-fixed`. The direct CLI reproduction uses `printf` to supply 308 zeroes because the language has no exponent syntax.

```sh
printf 'plan "P" {\npaper A4\nscale 1%0308d:1\ncolumn at (0,0) size 100x100\n}\n' 0 |
  timeout 60 prlimit --data=1073741824 --as=4294967296 --core=0 \
  node --max-old-space-size=640 dist/cli.js compile - -o -
```

**Observed.** Exit 0, only `W_DRAWING_OVERFLOW`. The root includes `width="Infinitymm" height="Infinitymm" viewBox="0 0 100 100"`. Describe reports `ok: true` and `sheet.scale_denominator: 1e-308`. Removing the scale as suggested produces a 1,413-byte SVG with no diagnostics.

**Expected.** Refuse the non-finite size with `E_NON_FINITE` at the scale and emit no invalid SVG. The page must cover at least 100 plan mm, so its physical size is at least 10³¹⁰ mm. `docs/language-reference.md:151–169,473–474` promises a page grown to the drawing, a true physical SVG size and an error for floating-point overflow. `docs/error-codes.md:2001–2005` includes quantities derived from finite dimensions.

**Cause and smallest fix.** `src/ir/sheet.ts:396–401` only tests the upper denominator. `src/scene-build.ts:1842–1854` grows the page, then `src/backends/svg.ts:433–434,476–479` divides by the denominator without a finite check. Validate both physical dimensions when the final page is known, before serialization. Reject an underflowed zero denominator as well. Add a regression for this command and a finite auto-fit control. Assert a finite physical size on every successful page.

## 2. A finite scale becomes 1:0 in both the drawing and description

**Wrong result · medium.** Run `bash report/run.sh denominator`.

```arch
plan "P" {
paper A4
scale 100000:1
column at (0,0) size 100x100
}
```

**Observed.** The SVG contains `>1:0</text>`. Describe returns `"scale":"1:0"` beside `"scale_denominator":0.00001`. The `W_DRAWING_OVERFLOW` message also says `at 1:0`.

**Expected.** The normalized scale is `1:0.00001`. The drawing may still overflow. `docs/language-reference.md:151–154` says “a drawing is issued at the scale printed in its own title block”. `docs/analysis.md:236` defines the operative denominator.

**Cause and smallest fix.** `src/ir/sheet.ts:248–251` formats non-integers to four decimals. `src/ir.ts:2987` records that string and `src/ir/sheet.ts:451,523` uses it in warnings. Fall back to the lossless decimal formatter when a positive denominator would display as zero. Test the numeric field, normalized string, warning and SVG title together, including ordinary `1:100` as a control.

## 3. The paper check rejects an exact boundary ratio

**False positive · medium.** Run `bash report/run.sh decimal decimal-a0 fraction-low fraction fraction-high`.

```arch
plan "P" {
paper A4
scale 0.09:10167.93
column at (0,0) size 100x100
}
```

**Observed.** Compile and describe return the diagnostic below. All three CLI commands with `- --json` exit 2. The same plan at `1:112977` compiles without errors.

```text
E_OUT_OF_RANGE  `scale 0.09:10167.93` on A4 puts the sheet at 33554169 mm, outside the modelling range of ±33554432 mm (the largest denominator on A4 is 112977)
```

**Expected.** Accept both spellings. Dividing the integer hundredths gives 1,016,793 ÷ 9 = 112,977 exactly. Multiplying by 297 gives 33,554,169 mm. `docs/language-reference.md:462–469` explicitly gives `1:112977` on A4. The A0 check also rejected `0.09:2539.8`, exactly `1:28220`.

**Cause and smallest fix.** `src/sheet.ts:522–529` returns the floating quotient, here `112977.00000000001`. `src/ir/sheet.ts:396–406` compares it with the integer floor in `src/num-format.ts:47–50`. Compare the decimal components by cross multiplication at the boundary, using the authored decimal ratio. Test both exact spellings and the first out-of-range whole denominator.

There is a related **wording** issue for fractional denominators. Replacing the scale line with `scale 1:112977.5` yields `E_OUT_OF_RANGE` saying `33554317.5 mm, outside the modelling range of ±33554432 mm`. If the whole-number ceiling stays, the message should say that the denominator exceeds that ceiling and omit the false comparison of lengths. If physical sheet length is the criterion, compare `297 × b` with `33,554,432 × a` for `scale a:b` before rounding. Test this half step and `1:112978` separately.

## 4. Window width is charged against the perpendicular coordinate

**False positive · medium.** Run `bash report/run.sh window window-origin window-narrow`.

```arch
plan "P" {
wall id=w interior thickness 200 { (0,33554232) (3000,33554232) }
window id=v on w at 1500 width 1000
}
```

**Observed.** Compile returns an empty SVG. Compile and describe return the same error.

```text
E_OUT_OF_RANGE  The geometry of window "v" reaches 33554912 mm, outside the modelling range of ±33554432 mm (2^25 mm, about 33.5 km)
```

**Expected.** No range error. The wall ends 100 mm below the limit. The window is horizontal, so its 500 mm half-width changes only x. Even a sill at 0.7 × 200 mm would stop 60 mm inside. The translated origin control has window bounds `[1000,-108.4,1000,216.8]` in the Scene, including the cover. A width of 40 at the original location also passes. `docs/language-reference.md:449–460` defines the check on final geometry.

**Cause and smallest fix.** `src/elements/window.ts:743–754` adds 540 mm along the wall and 140 mm across it, then applies all 680 mm on both axes. The drawing uses separate axes at lines 489–506 and 514–551. For an ordinary straight host, project the along and across extents separately onto x and y. Preserve the curved and corner branches. Test horizontal and vertical hosts at both signs, including a real sill crossing and this in-range example.

## 5. Removing a wall also blames the opening it takes with it

**False positive · medium.** Run `bash report/run.sh host host-window host-fixed`.

```arch
plan "P" {
wall id=w interior thickness 200 { (0,33554433) (3000,33554433) }
opening id=o on w at 1500 width 1000
}
```

**Observed.** Compile and describe return two `E_OUT_OF_RANGE` errors. The first names wall `w` reaching 33,554,533 mm. The second names opening `o` reaching 33,554,433 mm. A hosted window also gets a second error. Moving only the wall to y = 0 clears both errors.

**Expected.** Keep only the wall error. The opening supplies 1,500 and 1,000 mm. Its y comes entirely from the wall. `docs/language-reference.md:458–460` says “a door, window or opening in a dropped wall goes with it”. `src/ir.ts:2580–2583` specifies “its host's report is the one report”.

**Cause and smallest fix.** `src/ir/checks.ts:127–157` suppresses inherited errors only for doors. By the time `src/ir.ts:2607–2614` removes the other hosted kinds their diagnostics have already been emitted. Apply the lost-host check to attached openings and windows, preserving independently invalid widths or absolute positions. Extend `test/model-range.test.ts:552–561` with this wall, both statement orders and an independently bad width.

## 6. A demolished wall is refused for a hatch it never draws

**False positive · medium.** Run `bash report/run.sh hatch-demolish-1000000 hatch-demolish-1 hatch-existing-1 hatch-existing-1000000`.

```arch
plan "P" {
wall id=w interior thickness 200 material brick scale 1000000 status demolish { (0,0) (3000,0) }
}
```

**Observed.** Compile and describe give `E_OUT_OF_RANGE` with ``Wall "w" hatch `scale` 1000000 draws a pattern tile of 117000000 mm on this drawing``. At scale 1 the demolished wall's SVG has zero `<pattern>` elements. The existing-wall control at scale 1 has one.

**Expected.** Draw the dashed outline without a hatch error. `docs/language-reference.md:462–466` limits the tile “on THIS drawing”. Lines 1131–1134 specify “a dashed outline with no poché”. The existing brick wall would draw a tile 3 × 0.013 × 3,000 × 1,000,000 mm wide and should still be refused.

**Cause and smallest fix.** `src/ir/checks.ts:202–211` measures every scaled wall. `src/scene-build.ts:1555–1559,1582–1585` passes no hatches for demolition. Skip demolished walls in the tile loop only. Keep their geometry in the page bounds. Test both statuses with the two scales and check the SVG pattern count.

## 7. Lint treats the 300,000 estimate as a per-storey limit

**Wording · medium.** Run both commands for equal total cost.

```sh
bash report/run.sh draw-300001
bash report/run.sh single-300001
```

**Observed.** Compile refuses both plans with `E_DRAWING_LIMIT`, `estimated at 300001 primitives`, crossed at `column "column_1"`. Describe succeeds. The single-storey annotation family is `partial` with reason `annotation-budget`. With two storeys the family is `{"family":"annotation","status":"ran"}` and `W_ANNOTATION_OVERLAP` is present on **both** levels.

**Check.** The split plan costs 67 × 2,207 + 7 = 147,876 on level 0 and 68 × 2,207 + 7 + 2,037 + 5 = 152,125 on level 1. Each full escalator has 1,100 treads, the short one 1,015. Each costs twice that count plus three marks and four corners. A room with no name costs seven and a column five. See `src/elements/escalator.ts:58–70`, `src/elements/room.ts:992–999,1022–1026`, `src/elements/column.ts:50–56` and `src/draw-budget.ts:98–103`.

**Expected under the reference.** `docs/language-reference.md:889–894,921–923` gives 300,000 over all storeys and says lint uses “the same caps, the storeys of one run summed”. That implies an `annotation-budget` skip on level 1. No lint error is expected. ADR 0022, lines 407–410 and 435–440, separates the estimate from the four counters charged during drawing. The narrower interpretation should be explicit if intended.

**Cause and smallest fix.** `src/lint/rules/annotations.ts:351–361` calls `drawBudgetDiagnostic([{ ir }], …)` with one storey. Only the subsequent metered draw receives shared counters. `src/pipeline.ts:211–216` passes the full list for compile. If the estimate is per storey for lint, qualify the reference and the catalogue source at `src/error-catalog/limits.ts:28` accordingly. To implement the current wording, carry remaining estimated units across the annotation draws, debiting once per storey. Pin the two coverage results alongside `draw-300000`.

## 8. A line with 29 supplementary Chinese characters consumes two lines

**False positive under the documented count · low.** Run the following controls.

```sh
bash report/run.sh unicode-131072-28 unicode-131072-29 unicode-23383-29 unicode-23383-57 unicode-23383-58
```

**Observed.** Each note starts with 199 explicit line breaks. At 28 copies of U+20000 (`𠀀`) the plan compiles. At 29 it gives `E_DRAWING_LIMIT` with “more than 200 lines of 57 characters” and lint skips annotations. With U+5B57 (`字`), both 29 and 57 pass and 58 fails.

**Expected.** 199 + ⌈29 / 57⌉ = 200. `docs/error-codes.md:844` says “every character counts one”. `docs/language-reference.md:4513–4518` distinguishes this limit from the width used to draw Chinese text.

**Cause and smallest fix.** `src/sheet-tables.ts:1001–1012` replaces only `WIDE` matches with one Latin unit. The class at `src/text-metrics.ts:124–131` omits supplementary ideographs. The two UTF-16 units are counted separately and `src/sheet-tables.ts:879–889` avoids breaking the pair. Fold supplementary characters to one unit for the refusal count while keeping actual drawing and wrapping intact. Pin the five cases above and a mixed line at 57 code points.

## 9. The reported number can be on the permitted boundary or even zero

**Wording · medium.** Run `bash report/run.sh precision precision-edge precision-grid precision-north precision-angle sheet-overflow`.

```arch
plan "P" {
room at (-33554432.0001,0) size 1000x1000
}
```

**Observed.** Compile and describe give `E_OUT_OF_RANGE` with `The geometry of room "room_1" reaches -33554432 mm, outside the modelling range of ±33554432 mm`. The exact displayed boundary passes. The grid, north and hatch-angle cases also display the limit in place of the offending value.

A second reproduction, `bash report/run.sh sheet-overflow`, uses A4 with a finite scale denominator of 10³⁰⁶. The refusal says `puts the sheet at 0 mm, outside the modelling range of ±33554432 mm`. The product 297 × 10³⁰⁶ exceeds the finite double range.

**Expected.** Keep the errors. Quote `-33554432.0001 mm` and describe the overflowed sheet as beyond the numeric range. `src/ir/checks.ts:46–50` requires the value, limit and unit. `src/num-format.ts:8–14` says the zero fallback is “NOT a way to represent an overflow”. The limits are inclusive in `docs/language-reference.md:449–469`.

**Cause and smallest fix.** The three-decimal formatter at `src/num-format.ts:133–134` is used at `src/ir/checks.ts:49`, `src/parser.ts:918,2114`, `src/elements/wall.ts:241` and `src/ir/sheet.ts:404`. When rounding would change the verdict, print the round-tripping decimal. Guard the product before formatting, as `src/ir/checks.ts:219–222` does for drawn sizes. Test the displayed numbers as well as the codes, including the exact boundary and both signs.

## 10. The floor-board remedy omits the violated upper bound

**Wording · medium.** Run `bash report/run.sh boards-length boards-longer boards-edge boards-width boards-joint`.

```arch
plan "P" {
room at (0,0) size 4000x3000 floor boards 240x33554433 joint 1
}
```

**Observed.** The CLI's `compile - --json` exits 2 and gives the following message and remedy.

```text
E_FLOOR_BOARDS  Floor boards: the board length, which must be positive, is 33554433
Give the boards a positive `<width>x<length>`, a `joint` of 0 or more, `along x`, `along y` or an angle in degrees, and a width in millimetres.
```

The size and joint already meet those conditions. Changing the length to the positive 33,554,434 still gives the same error with that value. Changing it to 33,554,432 clears it. The width and joint variants likewise name only their lower bounds.

**Expected.** Identify the offending measure and its maximum of 33,554,432 mm. `docs/language-reference.md:449–454` gives the range. `docs/error-codes.md:1073–1079` omits that upper bound from both cause and fix.

**Cause and smallest fix.** `src/elements/room.ts:695–699` routes both failures through the lower-bound message. Split the comparisons, keep `E_FLOOR_BOARDS` and include the upper bound in `src/error-catalog/rooms.ts:95–98`. Test the three clauses at and just past the limit, isolating width with zero joint, and assert the remedy as well as the code.

## 11. The board origin has an undocumented local-frame check

**Wording · low.** Run `bash report/run.sh boards-local boards-final`.

```arch
plan "P" {
component b() { room at (0,0) size 2000x3000 floor boards 100x1000 origin (33554433,0) }
place b() as u at (-1,0)
}
```

**Observed.** Compile and describe return `E_OUT_OF_RANGE` with `Floor boards: the origin, or the seam half a pitch beside it, reaches 33554433 mm`. Writing the room directly at `(-1,0)` with origin `(33554432,0)` succeeds.

**Expected under the reference.** The translated origin is exactly on the limit. The half-pitch seam is only 50 mm away in y. `docs/language-reference.md:456–458` says “The check runs on the final plan coordinates, after `place` frames”. That predicts acceptance.

**Cause and smallest fix.** `src/elements/room.ts:707–719` deliberately checks the local origin and seam, then lines 1006–1013 check the final values. `test/floor-boards.test.ts:354–366` expressly requires the local refusal. Document both checks as an exception in the range section and catalogue. Pair the existing test with this equivalent directly written room and a local origin exactly on the boundary.

## 12. A room can be wider than the stated maximum length

**Wording · low.** Run `bash report/run.sh length length-edge`.

```arch
plan "P" {
room at (-1,0) size 33554433x1000 label ""
}
```

**Observed.** Compile returns `diagnostics: []` and 1,450 SVG bytes. Describe returns `ok: true` and `"bbox":{"x":-1,"y":0,"w":33554433,"h":1000}`. The x endpoints are −1 and 33,554,432. Both are legal and their difference exceeds the stated length limit by one millimetre.

**Expected under the opening sentence.** `docs/language-reference.md:449–454` begins “Every coordinate and length a plan resolves to lies within **±33,554,432 mm**”. Read literally this predicts one `E_OUT_OF_RANGE`, as does `src/num-format.ts:24–28`. The detailed list that follows checks rectangle corners.

**Cause and smallest fix.** `src/elements/room.ts:992–1014` returns the ring and additional measures, with no separate rectangular width. `src/ir/checks.ts:85–88,113–117` checks exactly those values. `test/model-range.test.ts:489–498` explicitly allows a span longer than the limit between legal endpoints for a run. Clarify that a span represented by endpoints may be as long as twice the coordinate limit. Add this accepted rectangle and a control moved right by one millimetre that must be refused. This preserves the existing endpoint convention.
