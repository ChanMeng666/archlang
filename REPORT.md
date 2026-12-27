# ArchLang documentation audit · hunt 14

**Two silent result errors** stood out. A decimal half step can move a room by an entire grid interval. Two kinds of component children lose their instance in the public summary. The remaining 22 entries cover instructions, examples, data descriptions and links. Related failures with a common fix are grouped. I saw no reproducible false-positive diagnostic, uncaught exception, timeout or runaway memory use in these runs.

The source under review was `origin/main` at `c46b0d14a83b48662c330ecaf4a7b727dd92441f`, using Node 24.22.3. Locations below refer to that tree. All reproductions use the local build. The only tracked additions are this report and the scripts in [report/](report/).

| Priority for readers | Entries | Affected surface |
| --- | --- | --- |
| Verify exported data first | R1–R2 | Grid coordinates and component membership |
| Fix examples that block progress | D1–D5 | Imports, intent repairs, diagnostics, door swings and stairs |
| Correct setup and usage | D6–D9 | Format selection, the first edit and angled walls |
| Qualify claims about output | D10–D18 | Storeys, fields, totals, schedules, mirrored symbols and roof data |
| Correct gallery claims | D19–D20 | Room count and example coverage |
| Repair navigation | L1–L2 | Repository fragments and public raw Markdown routes |

## Reproduce the audit

Run from the repository root. The small commands under each finding also work individually after the builds. The batch probe creates and removes a temporary directory under `report/`. The other probes read inputs and print to stdout. No hosted service is required.

```sh
npm ci --no-audit --no-fund
npm run build
npm run docs:build:site
timeout 180 node --max-old-space-size=512 report/generated.mjs
timeout 180 node --max-old-space-size=600 report/examples.mjs
timeout 180 node --max-old-space-size=600 report/tables.mjs
timeout 90 node report/repro.mjs
timeout 90 node report/repro.mjs --batch
timeout 90 node report/links.mjs --details
```

- [Generated plans](report/generated.mjs) used seed `140014`. All **3,756** sources were distinct, with **18,444** comparisons. The script prints each discrepancy count and its first witness. A normal process exit means the sweep finished.
- [Examples](report/examples.mjs) read the 24 top-level Markdown files in `docs/` and 25 in `docs-site/`. The 726 tagged fences comprised 81 live, 43 other static and 602 catalogue blocks. Fragments got a plan wrapper or the indicated surrounding declarations. Twelve catalogue inputs went through Plan JSON. The script also covered five untyped plan blocks, five blocks in site dependencies, 38 top-level example files and 800 fences in public Markdown copies, of which 63 bodies were additional. These counts overlap across publication paths.
- All 267 labelled **Fixed** examples cleared their target code without an error. In 19 cases with applicable edits, replaying the highest-ranked local suggestion per occurrence reduced the target count and introduced no new error code. Of 335 other catalogue blocks, 37 did not emit the heading diagnostic in this harness. Some show remedies, commands, host limits or plugins. The individual findings below require additional evidence. The scripts leave schematic syntax with placeholders and these unmatched cases visible for inspection. Use `node report/examples.mjs --details` for locations, counts and diagnostics.
- [Tables](report/tables.mjs) ran 2,034 comparisons without a discrepancy. These include signatures and alias spellings across 30 commands (271 spellings), 54 profile cells, 119 furniture families and 202 spellings at four rotations, library sizes, 15 ISO paper cases, metric and imperial examples, opening defaults, level datum limits, text rendering, waste limits, the studio JSON excerpt, the three-step repair lesson and selected claims in 50 gallery entries. The CLI reference generator reads the manifest. That comparison measures drift only. Separate checks use the parser flag registry, CLI output, Plan JSON dimensions, SVG, lint, or hand arithmetic. Use `node report/tables.mjs --details` for per-storey gallery figures.
- [Focused probes](report/repro.mjs) include the two sides of the 5,000-element, 10,000-iteration and 500-diagnostic thresholds and the largest legal scale denominator and its successor on each paper size. The 15 additional showcase plans were also validated one by one with the strict CLI. The warning flood kept 500 warnings and then appended `W_DIAGNOSTIC_LIMIT`. [Link probes](report/links.mjs) use local assets and redirects. They make no claim about live HTTP responses.
- The scope was the current public instructions and runnable material. This was a generated-input audit with targeted checks of adjacent prose. It does not certify every historical figure, external standard, hosted response, or context-dependent example. No full test suite ran.

| Generated sources | Independent expectation |
| ---: | --- |
| 504 | Place a component twice, with quarter turns, both mirror axes, Chinese text, empty labels and cardinal ties. For 252 sources declare level 2 before −1. Transform four corners by sine and cosine, subtract a half wall for net area, count aliases and derive names from the written placements. |
| 864 | Compute the four relative placements and their alignments with signed half-grid arithmetic. |
| 360 | Compare the farthest rectangle corner with ±33,554,432 mm, including equality and ±1 mm. |
| 288 | Test heights −1, 0, 1, 99,999, 100,000 and 100,001 mm. |
| 300 | Compare desk intersections with the 1 mm threshold at −1, 0, 1, 1.001 and 2 mm. |
| 1,440 | Use integer micrometres for 40 decimal pitches, six half steps, both signs and offsets −1, 0 and +1 µm. |

I checked `docs/backlog.md` and all six `cards.md` files using `npm run -s lookup` and `git grep`. Related or already tracked items excluded from the count include **RM9.186**, **U.19**, **RM9.542**, **M.9 / PS0.26**, **RM9.605** and **RM9.616**. The catalogue exemptions in `test/error-catalog-examples.test.ts:88–96,100–115,142–152` are relevant to the examples below. An exemption alone is no evidence of a defect.

## Silent result errors

### R1 · An exact decimal half step snaps toward zero

**Severity — wrong result.** Run `node report/repro.mjs grid`.

```arch
plan "X" {grid 100.2 room at (651.3,0) size 3006x3006}
```

The probe prints the input x, then `[rooms[0].bbox.x, diagnostics]`.

```text
651.299 [601.2,[]]
651.3 [601.2,[]]
Plan JSON x 601.2
651.301 [701.4,[]]
-651.3 [-601.2,[]]
```

**Expected.** `docs/language-reference.md:53` says “a coordinate halfway between two going away from zero”. In tenths of a millimetre, 6,513 = 6 × 1,002 + 501. Both signs are ties. The answer is **±701.4 mm**. Plan JSON also puts the positive tie at 601.2. The error is 100.2 mm without a warning. It occurred in 80 of 480 exact ties. All 960 neighbouring values passed.

**Cause and minimal repair.** `src/ir.ts:1366–1371` calls `snapToGrid` in `src/num-format.ts:64–67`. The quotient `651.3 / 100.2` is already `6.499999999999999` before rounding. Mirror symmetry holds here. The M.9 integer controls at ±25 on grid 50 both give the correct ±50. For ambiguous half steps with decimal operands, compare twice the remainder with the pitch using exact scaled integers, then restore the sign. Avoid globally widening the tie interval. Pin these four inputs, exact ±25 on grid 50, and decimal values on either side of the tie through `describe` and Plan JSON.

### R2 · Window and opening summaries lose the instance

**Severity — wrong result.** Run `node report/repro.mjs instance`.

```arch
plan "X" {
  component c() {
    wall id=w exterior thickness 200 { (0,0) (4000,0) }
    window id=v on w at 1000 width 900
    opening id=o on w at 3000 width 900
  }
  place c() as a at (0,0)
}
```

The actual `[windows, openings, diagnostics]` is

```json
[[{"id":"a.v","room":null,"width":900,"facing":"N"}],[{"id":"a.o","between":["exterior"],"width":900}],[]]
```

**Expected.** Both records should contain `"instance":"a"`. The written `as a` identifies the owner, and `freedom.elements` confirms it independently for both ids. `docs/analysis.md:662–663` says “Every room, door, window, opening and fixture born inside an instance also carries `instance`”. The generated cases missed all 1,008 windows and all 1,008 openings. Room, door and fixture ownership matched.

**Cause and minimal repair.** `src/describe/openings.ts:98–108,121–129` omits the stamp that the door mapper copies at line 42. Add optional `instance` to both summaries in `src/describe/types.ts:199,261` and conditionally copy `_instance`. Test a root element with the key absent and two placed children with different owners, including a mirrored placement on the upper storey.

## Examples and repair instructions

### D1 · The package example recommends a rejected namespace

**Severity — wording, failed remedy.** Run `node report/repro.mjs imports`. The probe reports errors only and substitutes each spec below in a virtual World containing `@local/name/1.0.0/index.arch` exporting `a`. Adding `a()` after the corrected import produces one room without diagnostics.

```arch
plan "X" {
  import "???" : a
}
```

| Spec | Actual error |
| --- | --- |
| `???` | `E_IMPORT_NOT_FOUND` — `Cannot resolve imported module "???"` |
| `@bad` | `E_IMPORT_BAD_SPEC` — malformed package spec |
| `@scope/name:1.0.0` | `E_IMPORT_BAD_SPEC` — `Unknown package namespace "@scope" in "@scope/name:1.0.0" (only "@local" is supported)` |
| `@local/name:1.0.0` | None |

**Expected.** The example under `docs/error-codes.md:1269–1279` should demonstrate `E_IMPORT_BAD_SPEC` and its “namespaced spec” remedy should clear that error. `src/import.ts:46–59,353–355` passes ordinary strings to path lookup and accepts only `local` as the namespace. Starting with `@bad` and copying the recommended remedy leaves the same code.

**Repair and test.** In `src/error-catalog/import.ts:14–18` use `@bad` and `@local/name:1.0.0` and give the resolved module path. Regenerate with `npm run gen:errors`. Test the bad and good imports against one virtual World, checking the code and the binding separately.

### D2 · Two recommended doors fail to parse

**Severity — wording, failed remedy.** Run `node report/repro.mjs intent`. It starts with a hall, an exterior entrance and one adjoining room. The 4,000 mm shared wall exists in both cases. The two lines below come directly from `docs/error-codes.md:1494,1617`.

| Original violation | Suggested line | Actual compile result |
| --- | --- | --- |
| `E_INTENT_NOT_ADJACENT` | `door on wall_hall_bath width 800` | `E_PARSE` — `Expected "at" but found "width"` |
| `E_INTENT_UNREACHABLE` | `door on wall_hall_store width 800` | `E_PARSE` — `Expected "at" but found "width"` |

**Expected.** Each door should connect its two rooms as promised at `docs/error-codes.md:1485–1495,1608–1618`. The named-wall form requires `on <wall> at <pos> width <mm>` at `docs/language-reference.md:2204,2235–2239`. A centred 800 mm opening leaves 1,600 mm on either side.

**Repair and test.** Insert `at 50%` before `width` in `src/error-catalog/intent.ts:27,93` and regenerate the catalogue. Both corrected cases yielded `[]` for compile diagnostics and `[]` for intent violations. Test the full before, pasted and corrected sequence with `validateIntent` for adjacency and reachability.

### D3 · Two negative examples stop at the parser

**Severity — wording.** Run `node report/repro.mjs catalog`. These are the complete failing inputs after wrapping the two fragments separately.

```arch
plan "X" {
  site { street north
    boundary (0,0) (10000,0) }
}
```

```arch
plan "X" {
  strip right at (0,0) gap 100 { room size }
}
```

**Actual.** Each produced `["E_PARSE","W_EMPTY_PLAN"]`. Extra surrounding geometry cannot provide a missing token inside either statement.

| Heading and expected code | Why it fails and the smallest tested change |
| --- | --- |
| `docs/error-codes.md:3180–3191`, `E_SITE_BOUNDARY_DEGENERATE` | `src/parser.ts:1769–1772` requires three written points. Append `(20000,0)` in `src/error-catalog/site.ts:127`. Three collinear points reach the effective-corner rule at `src/ir.ts:2866–2873`. The result was `["W_EMPTY_PLAN","E_SITE_BOUNDARY_DEGENERATE"]`. |
| `docs/error-codes.md:3383–3393`, `E_STRIP_SIZE` | Bare `size` lacks its operand. Write `room size 1000` in `src/error-catalog/layout.ts:77`. The missing cross dimension reaches `src/ir/expand.ts:995–1003`. The result was `["E_STRIP_SIZE","W_EMPTY_PLAN"]`. |

**Test.** Regenerate the catalogue and require these two examples to reach their heading without `E_PARSE`. Retire their fragment exemptions at `test/error-catalog-examples.test.ts:151–152`. Keep definition-only recursion snippets separate. Calling the defined function and component did produce `E_CALL_DEPTH` and `E_RECURSION`.

### D4 · The building-relative door snippets lack a bordering floor

**Severity — wording, missing context.** Run `node report/repro.mjs fragments`. It extracts each indicated fence, wraps it in `plan "X" { … }`, and then runs the small changes below.

- `docs/language-reference.md:2230–2233` gives `E_SWING_SIDE` for `fire`, “its wall has floor on neither face”. The preceding prose assumes a building above the south wall. Prepending `room at (0,0) size 6000x4000` supplies that floor and the outward swing compiles with `[]`.
- `docs/language-reference.md:2288–2303` gives the same error for `front`. The door and the advertised landing sill are missing from the summary. Changing `swing inward` to `swing in` on this eastbound wall yields `[]` and `sill: 1084.615`, matching 6 × 2350 / 13 to three decimals.

**Expected and test.** The compiler follows `docs/language-reference.md:2215–2228` and `src/elements/door.ts:253–257`. Building-relative swings need floor on exactly one face. Include the floor in the first fence and use the direction-relative form in the second. Compile each wrapped fence and assert both the swing and the landing sill.

### D5 · The stair alternatives reuse one id in one block

**Severity — wording.** Run `node report/repro.mjs fragments`, row `3068`. The two statements at `docs/language-reference.md:3068–3071` together produce `E_DUP_ID`, `Duplicate id "attic"`. In separate plans, each compiles and the respective `rail` values are `[]` and `["left"]`.

**Expected and repair.** `docs/language-reference.md:3073–3081` describes the two rail choices. The same file at line 5079 says “Ids are unique WITHIN a level”, enforced in `src/ir/groups.ts:343–349`. Label these as alternatives in separate fences. Test each with `describe` and the stairs fact enabled.

## CLI and getting started

### D6 · The output-format introduction includes an unsupported flag

**Severity — wording.** Run

```sh
node dist/cli.js preview examples/one-room.arch -f png --json
```

**Actual.** Exit 3, empty stdout and the following stderr.

```text
error: unknown flag "-f" for `archlang preview` — did you mean `-o`?
usage: archlang preview <file.arch|-> [flags]   (try `archlang preview --help`)
```

**Expected.** `docs/cli-reference.md:68` advertises `-f` on `preview`. Its own table at lines 242–266 offers PNG and `--ascii`. Those paths choose the format in `src/cli/commands-render.ts:602,668`. The manifest at `src/manifest.ts:601,647–684` also restricts `md` to SVG and PNG. The full rendering list applies to `compile`, `batch` and `watch` (see `docs/cli-reference.md:320`).

**Repair and test.** Correct the list at `scripts/gen-cli-reference.ts:179`. State the two `md` values separately and keep `takeoff`'s CSV/Markdown options in its own table. Regenerate with `npm run gen:cli`. Check the introductory list against each command's accepted values and pin the `preview` usage exit.

### D7 · Batch ignores an output directory's extension

**Severity — wording, incorrect default.** Run `node report/repro.mjs --batch`. It uses an empty directory named `drawings.dxf` with `batch examples/one-room.arch -o <directory> --json`. The second run explicitly sets `-f dxf`.

```text
batch 0 [ 'one-room.svg' ] svg
batch 0 [ 'one-room.dxf' ] dxf
```

**Expected.** `docs/cli-reference.md:172–173` calls `-o` a directory but promises “default: the -o extension, else svg”. That suggests DXF here. The actual default is SVG regardless of the directory name, as `src/cli/commands-render.ts:871,877` and `src/cli/io.ts:708–710` specify.

**Repair and test.** Override the shared format description from `src/manifest.ts:183–187` at the batch use on line 560. Regenerate the CLI reference and test the two runs above, checking both filenames and the JSON format.

### D8 · Changing the room size leaves the tutorial dimension unchanged

**Severity — wording.** Run `node report/repro.mjs guide`. `docs-site/guide.md:18–25` says “Change `5000x4000` and watch the dimension follow.” The widget uses `examples/one-room.arch:8–10`. Output columns below are room width, outer width, SVG dimension texts and diagnostics.

```text
one-room [5000,5200,["5200","4200"],[]]
one-room [4500,5200,["5200","4200"],[]]
one-room [4500,4700,["4700","4200"],[]]
```

**Expected and repair.** The first edit changes only the room. `dims auto overall` measures outer wall faces (`docs/language-reference.md:58`). The shell still spans 5,000 + 100 + 100 mm. Tell readers to replace every `5000` in this source with `4500`, including both shell vertices. This gives the third row. Replay the suggested edit and assert the 4,700 mm SVG text alongside the 4,500 mm room width.

### D9 · Angled walls work without an optional geometry engine

**Severity — wording.** Run `node report/repro.mjs angled`. A fresh Node process refuses external package imports before loading the public library and compiling

```arch
plan "X" {wall exterior thickness 200 { (0,0) (3000,0) (4000,2000) }}
```

**Actual.** External requests `[]`, diagnostics `[]`, joined path `M 0,-100 L 3061.8,-100 L 4089.44,1955.28 L 3910.56,2044.72 L 2938.2,100 L 0,100 Z`.

**Expected and repair.** `docs-site/guide.md:36–38` calls angled-wall geometry an optional lazy add-on. `docs/adr/0002-optional-dep-geometry.md:6–12` and `docs/language-reference.md:1086–1089` describe the current zero-dependency join. Remove angled walls from the add-on list and keep PNG/PDF. Test a joined non-orthogonal outline with external resolution disabled.

## Reading summaries and drawings

### D10 · A single explicit level already returns a levels array

**Severity — wording.** Run `node report/repro.mjs levels`. The probe prints level numbers, `totals.floor_area_all_levels_m2` and page count, with `null` for an absent field.

```text
levels [null,null,null]
levels [[2],null,1]
```

The second input is `plan "X" {level 2 "Upper" {room at (0,0) size 3000x4000}}`. The first places the same room at the root.

**Expected and repair.** `docs/analysis.md:686–689,699–700` says the key is “absent for a single-storey plan” and that one block adds nothing. `src/describe.ts:1254–1256,1314` emits `levels` for any explicit block. Only the all-level floor total at line 1353 needs two. Document the two conditions separately. Assert key presence for zero, one and two explicit blocks and the corresponding page counts (`docs/language-reference.md:5094–5096`).

### D11 · Equal floor heights alone do not justify multiplying by the level number

**Severity — wording, numeric rule.** Run `node report/repro.mjs elevation`. For example,

```arch
plan "X" {
  height 3000
  level 1 {room at (0,0) size 3000x3000}
  level 2 {room at (0,0) size 3000x3000}
}
```

**Actual.** The `[level,elevation]` pairs are `[[1,0],[2,3000]]`. Renumbering the lower floor to −1 gives `[[-1,0],[2,3000]]`. Both plans compile cleanly. The product rule would give `[[1,3000],[2,6000]]` on the first plan.

**Expected and repair.** `docs/language-reference.md:5197–5200` says the two methods “agree on a building whose storeys share one height”. Lines 5195–5197 and 5205–5207 correctly define a sum from the datum. `src/ir.ts:775,798,820,887–896` accumulates the actual intervening storeys. Replace the shortcut with the signed difference in sorted storey positions times the common height. Test 1/2, −1/2 and a non-lowest datum.

### D12 · The datum diagnostic points to an array that does not exist

**Severity — wording, field path.** Run `node report/repro.mjs elevation`, last two rows. With `datum level 0` and a 2,350 mm basement the probe prints `[[],false,-2350,[[-1,-2350],[0,0]]]`. The boolean is `Array.isArray(d.heights)`. With a single explicit `level 2` and `datum level 2` the result is `[[],false,0,[[2,0]]]`.

**Expected and repair.** `docs/error-codes.md:575` gives `describe().heights[].elevation` and assumes a single storey has no level block. `src/describe.ts:1094–1096,1254–1256` returns one object per summary. In `src/error-catalog/openings.ts:69` use `levels[i].heights.elevation` for each explicit level and `heights.elevation` for the lowest, and limit the no-declared-level case to plans without blocks. Regenerate the catalogue. Test both paths against −2,350 and zero and keep the valid one-block datum case.

### D13 · Whole-plan warnings may have no position or edit

**Severity — wording, API contract.** Run `node report/repro.mjs diagnostics`. The equivalent CLI call is

```sh
printf '%s' 'plan "屋🏠" {room id=r at (0,0) size 4000x4000}' | node dist/cli.js lint - --json
```

**Actual.** Both channels give `W_NO_ENTRANCE`, “The plan has no exterior door or opening — there is no way into the building.” The library record contains `severity, code, message, hints`. The CLI adds the text `fix`, “Add a `door` on an `exterior` wall.” Neither record has `span`, `line`, `col` or `fixes`.

**Expected and repair.** `docs-site/javascript.md:86` promises “each with a code, a position and a fix”. `docs/analysis.md:2513–2514` promises locations for every CLI warning. The rule at `src/lint/rules/entrance.ts:235` names a whole-plan absence. `src/diagnostics.ts:106–122` makes locations and edits optional, and `src/diagnostic-json.ts:284–294` adds fields conditionally. Describe positions as optional and distinguish hints, CLI advice and edits. Test this alongside the located `W_ROOM_DISCONNECTED` from the same input. The separate offset-unit issue is RM9.186.

### D14 · Overlap makes the floor total smaller than the row sum

**Severity — wording, numeric rule.** Run `node report/repro.mjs areas`.

```arch
plan "X" {
  room id=a at (0,0) size 3000x4000
  room id=b at (1000,0) size 3000x4000
}
```

**Actual.** `[[[12,12],[12,12]],16,16,["W_ROOM_OVERLAP"]]` gives the outline and net values for each room, then both totals and the diagnostic. `docs-site/check-a-floor-plan.md:115–116` says “The plan's totals add them up.” That would give 24 m².

**Expected and repair.** The common strip measures 2 × 4 = 8 m². The union is 12 + 12 − 8 = 16 m². `docs/analysis.md:105` specifies union measurement for overlapping groups and documents budget exceptions. Qualify the simple sum for disjoint rooms and link to the overlap rule. Test these two rooms, then move `b` to x = 3,000 and assert a 24 m² total.

### D15 · Removing zones changes the issued SVG when the schedule groups them

**Severity — wording.** Run `node report/repro.mjs zones`.

```arch
plan "Z" {schedule rooms zone west "West" { room id=a at (0,0) size 3000x4000 }}
```

**Actual.** All six compilations returned empty error lists. Counts below show the SVG string length in JavaScript code units and the number of `SUBTOTAL` labels. The two real files are the examples named on the site.

| Input | With zones | Wrappers removed | Floor area each way |
| --- | ---: | ---: | ---: |
| Above | 4,054 / 1 | 3,438 / 0 | 12 m² |
| `examples/courtyard-house.arch` | 94,225 / 3 | 91,823 / 0 | 163 m² |
| `examples/transit-hall.arch` | 141,861 / 4 | 138,584 / 0 | 3,600 m² |

**Expected and repair.** `docs/language-reference.md:5471–5474` promises “the same output bytes”. `docs-site/examples.md:472–474,630–631` repeats this for the two files. The actual groups follow `docs/language-reference.md:5480–5481,5517–5522` and `docs/analysis.md:542–546`. Limit the guarantee to geometry and ids. Explain that room and outdoor schedules can change. Test equal room boxes and area, and assert the change to the printed subtotals with a schedule enabled.

### D16 · A mirrored handed fixture changes handedness

**Severity — wording.** Run `node report/repro.mjs mirror`.

```arch
plan "X" {
  component c() {furniture sofa_l at (0,0)}
  place c() as a at (0,0)
  place c() as b at (6000,0) mirror x
}
```

**Actual.** The two SVG inside edges read `L 896,896 L 896,1537.28` and `L 5104,896 L 5104,1537.28`. The return moved across the sofa. Here x′ = 6000 − 896 = 5104 and the two y coordinates stay fixed.

**Expected and repair.** `docs/language-reference.md:648–650` describes a quarter turn as sufficient for handed glyphs. `docs/furniture.md:370–376` explicitly describes the reflected `sofa_l`. `src/frame.ts:214–221,321–325` carries both facing and reflection. Update the parenthesis to cover both. Test the two return edges under reflection and rotation, since a bounding box alone cannot establish handedness.

### D17 · The axonometric page gives an obsolete explanation for omitting roofs

**Severity — wording.** Run `node report/repro.mjs roof`.

```arch
plan "X" {roof polygon (0,0) (6000,0) (6000,4000) (0,4000) ridge y pitch 45}
```

**Actual.** `resolvePlan` gives no diagnostics and two surface z arrays, `[3000,6000,6000,3000]` and `[6000,3000,3000,6000]`. The half span is 3,000 mm. At 45° the rise is also 3,000 mm.

**Expected and repair.** `docs/axonometric.md:33–35` says the language stores only the eaves outline and lacks pitch. `docs/language-reference.md:3376–3395` specifies the pitched surfaces. Keep the limitation scoped to the deprecated view. Test the resolved eaves and ridge heights when documenting that view's omissions.

### D18 · Window sill and head live on the window row

**Severity — wording, field path.** Run `node report/repro.mjs roof`, row `height`. The input is `plan "X" {height 3000 wall id=w exterior thickness 200 { (0,0) (6000,0) } window on w at 4000 width 1500}`.

**Actual.** `heights` is `{"storey_height":3000,"elevation":0,"walls":[{"id":"w","height":3000}]}`. The window row holds `"sill":900,"sill_default":true,"head":2100`.

**Expected and repair.** `docs/axonometric.md:107–110` directs readers to `heights` for these opening values. Use `windows[].sill`, `windows[].head` and the respective door/opening rows, as in `docs/analysis.md:100` and `src/describe/openings.ts:107,127`. Test the stated lookups both with and without an authored height.

## Gallery

### D19 · Hillside Villa has eleven rooms upstairs

**Severity — wording, count.** Run

```sh
node dist/cli.js describe examples/hillside-villa.arch --level 2 --select totals --json
```

**Actual.** `"selected_level":2`, `"rooms":11`, `"floor_area_m2":140.76`, `"diagnostics":[]`. `node report/repro.mjs villa` prints the ids.

**Expected and repair.** `docs-site/examples.md:175–176` says “ten more rooms over 140.76 m²”. Lines 20–23 identify `describe` on the file as the source. There are eight direct rooms and three `ensuite` placements in `examples/hillside-villa.arch:220–240`, each with one room on line 42. Change ten to eleven. Test both the count and area on level 2 in addition to the ground-floor gallery figures.

### D20 · The live gallery deliberately omits three complete examples

**Severity — wording.** Run `node report/repro.mjs gallery`. It compares the top-level files with the live widget names and calls the CLI on each omitted plan. The output gives success, rooms and area in m².

```text
imports.arch [true,1,20]
museum-wing.arch [true,4,216]
museum-wings.arch [true,9,504]
live pages and clean additional examples [50,15]
```

**Expected and repair.** `docs-site/examples.md:10–14` promises “Every complete plan” in `examples/` live and editable. `docs-site/sync-docs.mjs:129–146,299–307` intentionally excludes those three, including the independently compilable wing described in `examples/museum-wing.arch:1–6`. Qualify the introduction and link the three exceptions as repository examples. Test that every top-level plan has either a live entry or a documented exclusion. All 15 additional showcase sources passed `validate --strict`.

## Internal links

### L1 · Ten repository links use the wrong version suffix

**Severity — wording, broken anchors.** Run `node report/links.mjs --details`. Among 1,320 internal references in the top-level documents, the following seven distinct targets miss their GitHub headings. The first six target `docs/language-reference.md` and the last targets `docs/analysis.md`.

| Source lines | Actual fragment | Expected fragment | Heading line |
| --- | --- | --- | ---: |
| `docs/analysis.md:85,147` | `polygonal-rooms-v1-23` | `polygonal-rooms-v123` | 1897 |
| `docs/analysis.md:102,445`, `docs/whats-new.md:622` | `void--a-hole-in-the-floor-v1-29` | `void--a-hole-in-the-floor-v129` | 3705 |
| `docs/analysis.md:103` | `outdoor--ground-outside-the-building-v1-31` | `outdoor--ground-outside-the-building-v131` | 3794 |
| `docs/analysis.md:104` | `fence--a-boundary-line-on-the-ground-v1-31` | `fence--a-boundary-line-on-the-ground-v131` | 4064 |
| `docs/analysis.md:114` | `the-lot-line--boundary-v1-31` | `the-lot-line--boundary-v131` | 249 |
| `docs/common-mistakes.md:23` | `dimensioning-a-curve-v1-24` | `dimensioning-a-curve-v124` | 2141 |
| `docs/language-reference.md:2136` | `curves-what-is-exact-and-what-is-chordal-v1-24` | `curves-what-is-exact-and-what-is-chordal-v124` | 178 |

**Basis and repair.** `docs-site/link-rewrite.mjs:216–221,589–592` defines the GitHub rule for canonical files. Removing punctuation from `v1.23` yields `v123`. Independent Markdown heading extraction and the repository's `headingIds` agreed on every correction. Lines 605–613 tolerate a VitePress id or a unique near match during site conversion. Update the ten fragment strings and test canonical targets strictly before that fallback. All 14,295 checked HTML references across 85 built pages resolved locally, including fragment ids.

### L2 · Relative links in the public raw Markdown cannot resolve from the published route

**Severity — wording, missing local targets.** Run `node report/links.mjs --details`. The probe resolves 1,591 internal references from the base URLs of 42 published Markdown files. It found **286 distinct link strings pointing at 140 absent paths** after applying the built redirect table. Fragments account for much of the difference. The detailed output lists the links and source pages. Examples include

| Canonical line | Published source | Actual resolved path with no local target | Intended resource |
| --- | --- | --- | --- |
| `docs/analysis.md:84` | `/analysis.md` | `/language-reference.md#room` | `/reference.md`, room heading |
| `docs/furniture.md:191` | `/furniture.md` | `/docs-site/public/catalogue/wc.png` | `/catalogue/wc.png` |
| `docs/repair-a-room.md:6–7` | `/repair-a-room.md` | `/lessons/repair-a-room/step-1.arch` | `docs/lessons/repair-a-room/step-1.arch` in the repository |
| `docs/whats-new.md:700` | `/whats-new.md` | `/cli-reference.md` | `/cli.md` |

**Expected and repair.** `docs-site/sync-docs.mjs:56–74,153–165,171–174` publishes the canonical bytes at `/<route>.md` for tools. Only the HTML source passes through `linkRewrite`. `docs-site/public/_redirects:10–11` covers two extensionless spellings. The worker at `docs-site/worker/index.ts:4–8` passes the Markdown and image requests to the assets layer. Preserve the promised bytes by adding aliases for the three renamed Markdown documents, publishing or redirecting the lesson and ADR targets, and mapping the repository image prefix to the deployed assets. Test resolution from the raw page URLs separately from the HTML crawl. This finding covers local build paths and configured redirects only.

## Catalogue cases requiring context

The following is the separate list printed by `node report/examples.mjs`. These 37 heading codes were absent in the general harness. Some are covered by the more specific runs above. None is counted as a finding solely because it appears here.

```text
E_DOTTED_DECL E_IMPORT_BAD_SPEC E_IMPORT_CONFLICT E_IMPORT_CYCLE
E_IMPORT_FORMAT E_IMPORT_LIMIT E_IMPORT_NOT_ARCH E_IMPORT_OUTSIDE_ROOT
E_IMPORT_PARSE E_IMPORT_TOO_LARGE E_INPUT_TOO_LARGE E_INSTANCE_NO_TRANSFORM
E_INTENT_NOT_ADJACENT E_INTENT_NO_DOOR E_INTENT_NO_SITE E_INTENT_NO_WINDOW
E_INTENT_ROOM_AREA E_INTENT_ROOM_MISSING E_INTENT_UNREACHABLE
E_LOCKED_ELEMENT_CHANGED E_LOCK_UNNAMED E_PLUGIN_SHAPE E_PNG_DEPENDENCY
E_RATE_LIMITED E_SET_OVERRIDE E_SITE_BOUNDARY_DEGENERATE E_STALE_SOURCE
E_STRIP_SIZE W_BATH_VIA_BEDROOM W_CIRCUITOUS_PATH W_CJK_FONT_MISSING
W_DIAGNOSTIC_LIMIT W_GLYPH_UNSUPPORTED W_IMPORT_DROPPED W_LABEL_LIMIT
W_ROOM_NO_CLEAR_PATH W_ROOM_UNREACHABLE
```
