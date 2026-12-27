# Component expansion and placement audit

Tested commit `c46b0d14a83b48662c330ecaf4a7b727dd92441f` on Linux with Node 24.22.3 and npm 11.19.1. All line numbers refer to that commit. The audit changes only this report and the scripts in [report/](report/).

**The most consequential failure is H01.** Adding one mirrored copy doubles the area of a previously placed room without a diagnostic. The trigger is a local function alias that overwrites a captured binding. The alias changes the captured function before the resolver transforms the rooms.

| Local ID | Severity | Reproduced behavior |
| --- | --- | --- |
| H01 | Wrong result | A local `let` in copy B changes the geometry of copy A |
| H02 | False positive | Looking up a module constant executes a drawing call with no components in scope |
| H03 | Wrong result | A binding hides an empty whole-file import |
| H04 | Wrong result | A parent instance disappears or follows its child in `describe` |
| H05 | Wrong result | Plan JSON silently loses zone membership when a zone reopens an instance |
| H06 | Wrong result | Named import aliases and parameters can declare dotted names |
| H07 | Wrong result | A repeated parameter silently selects the last argument |
| H08 | Wording | A function hint suggests a numeric loop variable, then suggests itself |
| H09 | Wrong result | A nested import error highlights unrelated text in the entry file |
| H10 | Wrong result | A function error in the entry file is assigned to an imported component's file |
| H11 | Wrong result | A range error loses the offending instance and placement location |

## Reproduction and coverage

Run from the repository root. The scripts use the public `dist/index.js` API. Imports use `makeVirtualWorld` with exactly the files shown. Each case below gives the full source, the relevant output fields and a command that prints the diagnostics and controls. The H identifiers belong to this report only.

```sh
npm ci
npm run build
node report/repro.mjs
node report/boundaries.mjs
timeout 240s node --max-old-space-size=768 report/sweep.mjs
```

- [sweep.mjs](report/sweep.mjs) ran **3,968 distinct inputs** with seed `0x10c0de`. The script counts each distinct combination of the main file and imported modules once. Repeats during development are excluded. It made 94,336 comparisons. **576 inputs failed only the instance list check** (H04). It prints the first input for each failing check and exits 1 on any mismatch.
- The geometry part ran `compile`, `describe` and `lint` on 288 layouts × 12 spellings (four turns, each with no mirror, `x` or `y`), covering all eight rigid orientations. Each storey has two separately parameterized copies. Of the 3,456 plans, 864 have two storeys, with the same names on levels −1 and 1 and independently specified doors. There were 4,320 storeys in all. 1,152 plans used `walls from rooms`. The remaining 2,304 used explicit walls. The inputs include Chinese plan titles, storey names, module filenames and room labels as well as `label ""`.
- The script reflects the four corners and rotates each one a quarter turn at a time to compute the expected bounding box. Room area is `w × h`. For 200 mm outer walls and a 100 mm partition the net is `(w − 150) × (h − 200)`. Heights keep both areas exact at two decimals. Aligned storeys keep upstairs exits clear of lower roofs. The known route is outdoors → A → B, with B isolated when the second door is omitted. The script checks actual edges, host IDs, reachability, depths and bottlenecks. It computes the whole warning multiset per storey and plan. The nominal and clear thresholds are both 700 mm, with 60 mm deducted for these doors. Inputs include 699/700/701 and 759/760/761 mm ([ruleset](src/lint/ruleset.ts#L530), [path rule](docs/language-reference.md#L5697)). **No geometry, connectivity or warning-count discrepancy** occurred in these layouts.
- For the other 512 inputs the script calculates each room's expected ID, position, size and label from the arguments, loop index, shadowing rules, module closure and optional root override. All passed. These cases use numeric shadowing. H01 tests the separate case of rebinding a function value.
- [boundaries.mjs](report/boundaries.mjs) ran 34 additional cases, each in a fresh process with a 12 s timeout and 384 MiB V8 old-space limit. All error-code lists matched. This includes ±33,554,432 mm and 1 mm either side, 64/65 component calls, 5,000/5,001 elements, 100,000/100,001 range entries, the step cap, recursion, cycles, bad imports, duplicate names, illegal transforms and their corrections. No uncaught exception, timeout or memory failure occurred in these runs. The final run peaked at 123,372 KiB RSS for an individual child.

I used `npm run -s lookup` and `git grep` over `docs/backlog.md` and all six `docs/plans/*/cards.md` files. Related records excluded from the new count include NR.6(1), SR.16(3), SR.5, E.11, M.9 / PS0.26, RM9.555, RM9.560, RM9.564, RM9.595 and RM9.605. PS0.26 was checked directly in the plan-soundness cards. NR.6(1) and SR.16(3) concern `E_DUP_ID` and `W_ROOM_OVERLAP` respectively. H09–H11 use different diagnostics and code paths. The counts above cover the final scripts. The focused examples below are separate.

## H01 · An alias in one instance changes another room's width

**Severity — wrong result.** The first room changes even though its own branch never binds `g`.

`node report/repro.mjs H01`

`main.arch`

```arch
plan "p" {
  let g(n) = 1000
  let f(n) = if n == 0 { 2000 } else { g(0) }
  component c(t) {
    if t { let g = f }
    room at (0,0) size f(1) x 1000
  }
  place c(false) as a at (0,0)
  place c(true) as b at (6000,0) mirror x
}
```

**Actual.** `compile().diagnostics` is `[]`. `describe` returns `[["a.room_1",2000],["b.room_1",2000]]` for the IDs and widths. The CLI (`node dist/cli.js describe - --json --select rooms,instances`) also gives `area_m2: 2` for each room. Removing the second placement gives `[["a.room_1",1000]]`. Renaming the unused inner binding to `alias` gives 1000 for both.

**Expected.** Both widths are 1000 mm and each room is 1 m². At definition time `f` captures the outer `g`. Hence `f(1) = g(0) = 1000`. The [function rule](docs/language-reference.md#L547) says “a closure over the names visible where it is defined”. The [block rule](docs/language-reference.md#L848) says “Each block is its own scope.”

**Cause and minimal fix.** [src/ir/expand.ts:543–546](src/ir/expand.ts#L543) adds the new name to the closure of *any* function-valued right-hand side. The alias returns the original object, so this rewrites `g` inside `f` to point to `f`. Both deferred room expressions now evaluate `g(0)` inside `f(1)` as `f(0)`. Install the self-reference only for a fresh `fnlit` definition. Preserve function identity for aliases.

**Regression test.** Assert both widths and areas above with the two orders of placement, with one instance alone and with an alias in a `for` body. Keep a genuinely recursive function test.

## H02 · A named import replays a drawable `else` branch during lookup

**Severity — false positive.**

`node report/repro.mjs H02`

`main.arch`

```arch
plan "p" { import "m.arch": c place c() as p at (0,0) }
```

`m.arch`

```arch
plan "m" {
  let W = 1000
  component c() { room at (0,0) size W x 1000 }
  if false { let a = 0 } else { c() }
}
```

**Actual.** `E_UNKNOWN_COMPONENT`, `Unknown component "c"`, `file: "m.arch"`, span `[106,109)` at `c()`. The module compiles alone without diagnostics. Adding `let W = 1000` to the importer also clears the error.

**Expected.** No error and one room `p.room_1` of size 1000 × 1000 mm. The module defines `c` and the named import needs only its binding `W`. [Language reference, lines 825–832](docs/language-reference.md#L825) specifies “the module's top-level bindings, evaluated in the module's scope” and distinguishes the whole-file component. [src/import.ts:98–103](src/import.ts#L98) explicitly excludes “every statement that draws or places” from binding evaluation.

**Cause and minimal fix.** [src/import.ts:127–130](src/import.ts#L127) spreads `...s` and overrides `else` only if its filtered array is nonempty. Here the retained `then` keeps the `if` alive and the unfiltered `else` survives. [src/ir/expand.ts:218–225](src/ir/expand.ts#L218) replays it with an empty component map. Always replace an existing `else` with its filtered list, even when empty.

**Regression test.** Import the example by name and assert one room and no error. Cover a drawable-only `then`, a mixed `else` with an assignment, and whole-file import where the call should draw.

## H03 · A binding masks an empty whole-file component

**Severity — wrong result, missing warning.**

`node report/repro.mjs H03`

`main.arch`

```arch
plan "p" {
  import "m.arch" as wing
  place wing() as w at (0,0)
  room id=r at (2000,0) size 1000x1000
}
```

`m.arch`

```arch
plan "m" { let W = 1000 }
```

**Actual.** `diagnostics: []` and room IDs `["r"]`. Replacing the module with `plan "m" { let W = 1000 level 1 { room at (0,0) size W x 1000 } }` still gives no warning.

**Expected.** One `W_IMPORT_EMPTY_FILE` on the import. A `let` draws nothing and the `level` is dropped. [Language reference, lines 762–767](docs/language-reference.md#L762) says “A module with no drawable body at all warns with `W_IMPORT_EMPTY_FILE`”. The [catalogue](src/error-catalog/import.ts#L96) also specifies “TOP-LEVEL drawable statements”.

**Cause and minimal fix.** [src/import.ts:140–143](src/import.ts#L140) filters out levels and plan-only marks while retaining bindings for execution. [Line 373](src/import.ts#L373) uses that list's length to decide whether there is drawing content. Keep the execution list intact and use a separate check for potentially drawable statements, descending through blocks and treating calls as potential drawing.

**Regression test.** Cover `let` alone, `let` plus a dropped level, and a binding inside a zone. Add a real room or a helper call and verify the warning disappears.

## H04 · The instance list omits a wrapper or puts it after its child

**Severity — wrong result.**

`node report/repro.mjs H04`

`main.arch`

```arch
plan "p" {
  component c() { room id=r at (0,0) size 1000x1000 }
  component w() { place c() as q at (100,0) }
  place w() as p at (0,0) rotate 90
}
```

**Actual.** Both `describe` and the CLI report only the child. The room is `p.q.r` and there are no diagnostics.

```json
[{"name":"p.q","component":"c","at":{"x":0,"y":100},"rotate":90}]
```

Adding `room at (2000,0) size 1000x1000` immediately after the inner `place` restores the parent but lists the names as `["p.q","p"]`.

**Expected.** The two placements are encountered in the order below. Rotating (100, 0) a quarter turn clockwise gives (0, 100). [Analysis, lines 656–660](docs/analysis.md#L656) says `describe().instances` lists “instances in source order” and reports “where its local `(0,0)` landed”. See also the [public type](src/describe/types.ts#L967).

```json
[{"name":"p","component":"w","at":{"x":0,"y":0},"rotate":90},
 {"name":"p.q","component":"c","at":{"x":0,"y":100},"rotate":90}]
```

**Cause and minimal fix.** [src/ir/groups.ts:237–252](src/ir/groups.ts#L237) creates groups only when a frame emits its first direct element. [src/ir.ts:2432–2450](src/ir.ts#L2432) derives the public list from those groups. Record the frame when `placeFrame` succeeds in [src/ir/expand.ts:638–644](src/ir/expand.ts#L638). Build the summary and placement locations in that order, independently of the groups used for geometry. Keep the Plan JSON handling of empty and nested components explicit.

**Regression test.** Check both variants above, a second mirrored placement and repeated names across levels. Assert the frame list, the child's composed origin and the unchanged dotted room ID.

## H05 · Plan JSON misses a zone reopened under the name of a placement

**Severity — wrong result, silent data loss.**

`node report/repro.mjs H05`

`main.arch`

```arch
plan "p" {
  component c() { room id=r at (0,0) size 1000x1000 }
  place c() as a at (2000,0)
  zone a { room id=b at (0,0) size 1000x1000 }
}
```

**Actual.** `planToJson` returns no `dropped` field. Compilation, export and `planJsonToArch` give no diagnostics. After reading the emitted source, the zone has lost one room.

| `describe().zones[0]` | Room IDs | Floor area |
| --- | --- | --- |
| Source | `["a.r","b"]` | 2 m² |
| Exported and re-emitted | `["a.r"]` | 1 m² |

**Expected.** Both 1 m² rooms belong to zone `a` in the input. Only the implicit membership will be regenerated by `place`. The export should therefore include `{"clause":"zone","count":1,"ids":["a"]}` in `dropped`. The [zone rule](docs/language-reference.md#L5499) says “Re-declaring the same path merges into the zone already declared”. The [loss table](docs/language-reference.md#L4979) lists “a `zone` block (its contents are exported)”. The geometry survives.

**Cause and minimal fix.** [src/ir/expand.ts:345–359](src/ir/expand.ts#L345) retains only the first declaration's `instance` flag. [src/plan-json/to-json.ts:807–808](src/plan-json/to-json.ts#L807) excludes such a path when listing explicit zones. Record that a path has an explicit declaration even if it was first opened implicitly. Use that fact to list lost zones without changing first-label semantics.

**Regression test.** Export both declaration orders and assert one `zone` loss for each. Include a plain placement as a control with no lost zone.

## H06 · Dotted names can be declared by a named import or parameter

**Severity — wrong result, invalid namespace accepted.**

`node report/repro.mjs H06`

`main.arch`

```arch
plan "p" { import "m.arch": c as a.b place a.b() as w at (0,0) }
```

`m.arch`

```arch
plan "m" { component c() { room at (0,0) size 1000x1000 } }
```

**Actual.** `diagnostics: []` and `instances: [{"name":"w","component":"a.b","at":{"x":0,"y":0},"rotate":0}]`. The script also reproduces acceptance of `component c(a.b)` and `let f(a.b)` with the parameter used in a numeric expression.

**Expected.** `E_DOTTED_DECL` on the declared `a.b`. [Language reference, lines 636–639](docs/language-reference.md#L636) says “a dotted name can only ever be a reference”. [The diagnostic catalogue](src/error-catalog/language.ts#L82) explicitly lists `as`. [The expression reader](src/expr.ts#L1083) assumes “A dotted name no binding can spell”.

**Cause and minimal fix.** The whole-file alias uses `declName` at [src/parser.ts:2990](src/parser.ts#L2990). A named import takes the raw token at [line 3006](src/parser.ts#L3006), as do the parameter readers at [2538](src/parser.ts#L2538) and [3116](src/parser.ts#L3116). Apply the existing [declaration validator](src/parser.ts#L2092) at those three sites.

**Regression test.** Require `E_DOTTED_DECL` at all three binding sites. Keep a short alias and a reference such as `w.r` legal.

## H07 · A repeated parameter silently discards the first argument

**Severity — wrong result.**

`node report/repro.mjs H07`

`main.arch`

```arch
plan "p" {
  component c(w,w) { room at (0,0) size w x 1000 }
  place c(1000,2000) as a at (0,0)
}
```

**Actual.** `diagnostics: []`, `a.room_1.bbox.w = 2000`. The same two arguments to `let f(w,w) = w` also give 2000. The control `component c(w,v) { let w = v … }` reports `E_REDEF`.

**Expected.** Reject the second `w` as a duplicate binding, for example with `E_REDEF`. [Language reference, lines 523–524](docs/language-reference.md#L523) says “Re-defining a name in the same scope is an error.” Both names are parameters of the same call. Their scope is shared with the body's bindings ([src/ir/expand.ts:267–272](src/ir/expand.ts#L267), [533–541](src/ir/expand.ts#L533)).

**Cause and minimal fix.** Both loops in [src/parser.ts:2536–2542](src/parser.ts#L2536) and [3114–3120](src/parser.ts#L3114) append parameter names without checking uniqueness. Component calls and [function calls](src/expr.ts#L1216) use `Map.set` for every argument. Check a local set of parameter names while the parser still has the duplicate token's span.

**Regression test.** Reject repeated parameters in both forms, even with equal arguments. Accept a parameter that shadows a plan-level `let`.

## H08 · Applying a function hint produces the same error

**Severity — wording.** The error is legitimate. Its proposed spelling cannot be called.

`node report/repro.mjs H08`

`main.arch`

```arch
plan "p" { for Width in [2000] { room at (0,0) size Widt(1) x 1000 } }
```

**Actual.** The script recompiles with exactly the replacement suggested by the first diagnostic.

```text
Widt(1)    E_UNKNOWN_FN  Unknown function "Widt"   did you mean "Width"?
Width(1)   E_UNKNOWN_FN  Unknown function "Width"  did you mean "Width"?
Width      diagnostics []    room_1 width 2000
```

**Expected.** Retain `E_UNKNOWN_FN` and omit the unusable suggestion. For `Width(1)`, explain that `Width` is a number. [Language reference, line 869](docs/language-reference.md#L869) says `for` binds the variable “for each item, in order”. Here its only value is 2000. [src/error-catalog/language.ts:162–165](src/error-catalog/language.ts#L162) specifies the callable choices as a built-in or a value-function in scope.

**Cause and minimal fix.** [src/expr.ts:1248–1255](src/expr.ts#L1248) searches every environment key, including non-callable values and the failing spelling. Filter the candidates to functions and built-ins and exclude the original spelling.

**Regression test.** Recompile each offered replacement in this example. Assert no suggestion of `Width` in either call, and retain a positive nearby function-name example.

## H09 · A missing nested import points into the wrong file

**Severity — wrong result, diagnostic location.** Leave `missing.arch` absent.

`node report/repro.mjs H09`

`main.arch`

```arch
plan "p" { import "m.arch": * room at (0,0) size 1000x1000 }
```

`m.arch`

```arch
plan "m" { let W = 1000 import "missing.arch": * }
```

**Actual.** The full diagnostic has no `file`. Slicing its span from the entry file gives `h": * room at (0,0) size`. In `m.arch` the same offsets select `import "missing.arch": *`.

```json
{"severity":"error","code":"E_IMPORT_NOT_FOUND","message":"Cannot resolve imported module \"missing.arch\"","span":{"start":24,"end":48}}
```

**Expected.** Keep the code and span and add `file: "m.arch"`. The missing file is the target, while the statement is in `m.arch`. [src/diagnostics.ts:135–144](src/diagnostics.ts#L135) defines `file` as “The FILE this diagnostic's `span` … is measured in” and says “Absent = the source passed to `compile()`.”

**Cause and minimal fix.** [src/import.ts:330–332](src/import.ts#L330) recursively passes the directory and an import node. [Line 358](src/import.ts#L358) forwards the node's span without the importing file's path, and [lines 269–278](src/import.ts#L269) emit it unqualified. Pass the importing file together with the import span. Stamp only diagnostics owned by that site so deeper imports retain their own locations.

**Regression test.** Assert that the indicated file and span select the missing import, including when the module is in a subdirectory. A missing direct import should still have no `file`.

## H10 · A root function's error is stamped with the caller's module

**Severity — wrong result, diagnostic location.**

`node report/repro.mjs H10`

`main.arch`

```arch
plan "p" { import "m.arch": c let f() = missing place c() as a at (0,0) }
```

`m.arch`

```arch
plan "m" { component c() { room at (0,0) size f() x 1000 } }
```

**Actual.** `E_UNKNOWN_REF`, `Unknown name "missing"`, `file: "m.arch"`, span `[40,47)`, `instance: "a"`, `component: "c"`. Those offsets select ` size f` in `m.arch`, including the leading space. They select `missing` in `main.arch`.

**Expected.** Keep the code, span, instance and placement note, with `file` absent. The only definition of `f` and its unbound reference are in the compiled source. [Language reference, lines 815–820](docs/language-reference.md#L815) gives the importing plan's bindings precedence. [src/diagnostics.ts:135–144](src/diagnostics.ts#L135) specifies the file in which the span is measured.

**Cause and minimal fix.** [src/expr.ts:1078–1079](src/expr.ts#L1078) retains the function body and closure without the defining file. [Lines 1221–1230](src/expr.ts#L1221) evaluate the body with the caller's error callback. [src/ir.ts:1490–1493](src/ir.ts#L1490) and [src/ir/expand.ts:851–856](src/ir/expand.ts#L851) apply the active element's file. Carry the defining source on a function value, including an explicit root marker. Use it for body diagnostics while preserving the call-site frame. Argument errors still belong to the caller.

**Regression test.** Assert the exact substring selected by the returned file/span pair. Also check an error in an argument written in `m.arch` and a function defined in the module.

## H11 · A one-millimetre overrun loses placement context

**Severity — wrong result, incomplete diagnostic.** The range verdict itself is correct.

`node report/repro.mjs H11`

`main.arch`

```arch
plan "p" { import "m.arch": c place c() as a at (33553433,0) }
```

`m.arch`

```arch
plan "m" { component c() { room id=r at (0,0) size 1000x1000 } }
```

**Actual.** This is the entire diagnostic. Moving the origin back to 33553432 gives `diagnostics: []`.

```json
{"severity":"error","message":"The geometry of room \"a.r\" reaches 33554433 mm, outside the modelling range of ±33554432 mm (2^25 mm, about 33.5 km)","code":"E_OUT_OF_RANGE","span":{"start":27,"end":60},"file":"m.arch"}
```

**Expected.** The right edge is `33553433 + 1000 = 33554433`. Keep `E_OUT_OF_RANGE`, the module and the room span, and include `instance: "a"`, `component: "c"` and a related span on the root `place`. The [range rule](docs/language-reference.md#L456) applies after placement. [ADR 0016, lines 154–159](docs/adr/0016-component-instances-and-frames.md#L154) requires the instance fields and says “When the `place`/call itself is in the compiled source, a `relatedSpans` entry points at it”.

**Cause and minimal fix.** [src/ir/checks.ts:115–117](src/ir/checks.ts#L115) creates the range diagnostic with only `el._file` and [line 156](src/ir/checks.ts#L156) pushes it directly. The resolver already saved the frame at [src/ir.ts:2421](src/ir.ts#L2421). Run the range diagnostic through [`stampProvenance`](src/ir/expand.ts#L851) with that frame before storing it in `domainOf`.

**Regression test.** Place the module once exactly at the limit and once 1 mm beyond it. Assert one diagnostic identifying only the second placement, then reflect and repeat at the negative limit.
