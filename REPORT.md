# Formatter and parser audit

Tested `c46b0d14a83b48662c330ecaf4a7b727dd92441f` on Node 24.22.3. The branch changes only this report and the scripts in [report/](report/).

**Four clean plans changed under `fmt`.** Two still compiled without a diagnostic, with a reversed door swing or a different background. Two produced text the parser refused. There are also six parser findings and one separate observation about blank lines.

| ID | Severity | Reproduced effect |
| --- | --- | --- |
| F1 | Wrong result | The door swings to the other side of its wall. |
| F2 | Wrong result | The sheet loses its explicit background. |
| F3 | Wrong result | A `keep` target list consumes the next `route` keyword. |
| F4 | Wrong result | A component call becomes a `keep` grade followed by stray parentheses. |
| P1 | False positive | `schedule rooms` consumes a reassignment to `net`. |
| P2 | False positive | A misplaced multiline `show route` yields an extra error and a short span. |
| P3 | Wrong result | A rejected statement has no span in the recovery tree. |
| P4 | Wrong result | Named import aliases and formal parameters accept dotted declarations. |
| P5 | Wording | The suggested replacement for `axis.3` causes a new parse error. |
| P6 | Wording | The empty-site diagnostic omits a legal field. |
| B1 | Wrong result under the requested spacing rule | A blank line after a standalone comment disappears. |

## Reproduction and coverage

Run at the repository root. The scripts call only the public exports of `dist/index.js` and the built CLI on stdin. The witnesses assert the observed behavior at this revision. Pass an ID to replay one case, for example `node report/repro.mjs F1`.

```sh
npm ci --no-audit --no-fund
npm run build
timeout 180s node --max-old-space-size=512 report/sweep.mjs
node report/repro.mjs
```

```text
valid: 2304 passed
invalid: 768 passed
3072 distinct generated plans, 3456 page pairs, 128 automatic edits replayed
8 extreme cases passed
```

- The seeded sweep (`0x71c0de`) and the targeted witnesses above are separate. Each valid generated plan places one component twice. Half have two storeys. Each input family includes LF and CRLF. Cases cover BOM, Chinese text, an astral character, quoted `#`, empty labels, quarter turns, both mirrors and no mirror.
- The sweep compares every page's SVG bytes and all `describe()` facts before and after formatting. It compares diagnostics from `describe()` and `lint()` by severity, code, level and message. Independently, it mirrors each of four rectangle corners, multiplies by a quarter-turn matrix, translates, and checks both room boxes, areas, IDs, labels, ground and datum against the inputs. See `docs/language-reference.md:641–650,6251–6255`. A separate string-aware scan checks the expected comment list. Both passes must parse and print identical text.
- The invalid set uses 12 faults with varied prefixes. The expected half-open span comes from encoding the known prefix and bad fragment as UTF-16LE and dividing the byte counts by two (`docs/language-reference.md:6291–6315`). The sweep checks line and column, verbatim refusal, a hand-written correction and every supplied machine-applicable edit.
- A child process with a 15-second timeout and 256 MiB V8 old-space limit exercises 255, 256 and 257 nested blocks, 100,000-space runs, 2,000 comments, 2,000 invalid grids and axes at ±33,554,432 mm. The generated set also covers ground at ±100,000 mm and the site datum at ±10,000,000 mm. No product exception, timeout or heap exhaustion occurred in these runs.
- I checked `docs/backlog.md` and all six tracked `cards.md` files with `git grep` and queried records with `npm run -s lookup --`. Existing cases excluded include RR.20, RR.17, M.8, M.15, M.21, N.4, SR.5, SR.10, SR.50, RM1.2d, RM9.525, RM9.563 and RM9.87. F1 concerns the loss of a valid expression during printing. PS0.16, RM1.4 and RM-D6 cover the interpretation of an already bare word.

## F1 · A named expression becomes the opposite door swing

**Wrong result.** Run `node report/repro.mjs F1`.

```arch
plan "P" {
let out = "in"
set door(swing: (out))
wall id=w exterior thickness 100 { (0,0) (5000,0) }
door on w at center width 800
}
```

**Actual.** `fmt` exits 0 and writes `set door(swing: out)`. Both compilations have zero diagnostics. The parsed value changes from a reference to the string `"out"`. The SVG swing paths are

```text
before   M 2100,800 A 800 800 0 0 0 2900,0
after    M 2100,-800 A 800 800 0 0 1 2900,0
```

**Expected.** Preserve `(out)`. The original SVG matches a door with explicit `swing in` byte for byte. The formatted SVG matches explicit `swing out`. The rule in `docs/language-reference.md:1026–1041` says `set` overrides subsequent doors and distinguishes values worked out from names. `test/format.test.ts:3–6,263–284` requires byte-identical compiled output.

**Cause and fix.** `src/format.ts:293–295` delegates to `src/statement-print.ts:216–222,416–417`. A reference loses its grouping, so `src/parser.ts:3059–3065` takes the bare name before `)` or `,` as text. Parenthesize `ref` values in `setValStr`. Test `swing` and `hinge` with a variable named for the opposite valid choice, in both argument positions. Compare against explicit door clauses and reformat twice.

## F2 · Combining two theme layers loses the explicit override

**Wrong result.** Run `node report/repro.mjs F2`.

```arch
plan "P" {
theme from "#123456"
theme { background: "#ef1234" }
room id=r at (0,0) size 2000x3000
}
```

**Actual.** `fmt` exits 0 and emits only `theme from "#123456"` for the theme. The first SVG rectangle changes from `fill="#ef1234"` to `fill="#ffffff"`. Both compilations have zero diagnostics and the full `describe()` results agree.

**Expected.** Keep both layers and the red background. Passing `{theme: {bg: "#ef1234"}}` to compilation of the formatted plan restores the exact original SVG. See `docs/language-reference.md:69–78,5526–5549` on keyed overrides and `src/scene-build.ts:1282–1286` on merge order.

**Cause and fix.** `src/parser.ts:1004–1014` stores independent layers. `src/format.ts:437–443,584–587` returns early for `themeFrom`. Emit that directive separately and still print the base and keyed block when present. Test both source orders, each layer alone and the combination, asserting background color, full SVG and a fixed point.

## F3 · Moving a setting lets a target list consume a route

**Wrong result.** Run `node report/repro.mjs F3`.

```arch
plan "P" {
axes { x at 0 }
room id=r at (0,0) size 2000x3000
keep align r.left axis 1
north up
route ped (0,0) (0,2000)
}
```

**Actual.** The original compiles cleanly. `fmt` exits 0 with `parsed:true`, moves `north up` to the header and produces these adjacent lines.

```text
  keep align r.left axis 1
  route ped (0, 0) (0, 2000)
```

The second `fmt` exits 2 with `parsed:false` and `E_PARSE Expected a statement but found "("` at `[141,142)`. Compilation also reports `E_UNKNOWN_COMPONENT` and `E_KEEP_TARGET` and returns an empty SVG. The refused text is byte-identical to the first output, so comparing strings alone misses this failure.

**Expected.** The alignment holds at x = 0 with a zero residual. The separate route must survive. Appending the default `hard` to the keep before formatting gives two valid statements, the original SVG and identical `describe().keeps`. See `docs/language-reference.md:4120–4128,4704–4717` and the stopping rule in `src/parser.ts:2315–2320`.

**Cause and fix.** `src/format.ts:557–562,591–630` moves the separator. `src/parser.ts:375–377,2475–2494` excludes contextual elements from the fixed starts and accepts `route` as a further target. Check the registry's contextual predicate at the cursor before extending the list (`src/elements/route.ts:288–293`). Test this sample both with and without the intervening setting and preserve a legal target named `route` outside that lookahead.

## F4 · Moving a setting turns a call into a grade

**Wrong result.** Run `node report/repro.mjs F4`.

```arch
plan "P" {
component soft() {}
room id=r at (0,0) size 2000x3000
keep fixed r.left at 0
north up
soft()
}
```

**Actual.** The clean input gives `fmt` exit 0. Its output places `soft()` directly after `keep fixed r.left at 0`. The second `fmt` exits 2 with `parsed:false` and `E_PARSE Expected a statement but found "("` at `[125,126)`. The SVG is empty. This keep has no variable-length target list.

**Expected.** Keep the grade `hard` and the call `soft()`. Writing `keep fixed r.left at 0 hard` explicitly before formatting preserves the original SVG, targets and zero residual. `docs/adr/0033-keep-invariants.md:110,150–151,220–221` makes `hard` the default, gives a trailing grade priority and permits `soft` as a name.

**Cause and fix.** After the same move in `src/format.ts:557–562,591–630`, `src/parser.ts:2399` consumes `soft` as the optional grade. Preserve the grade rule. When the new neighbor starts with a grade-named call or assignment, print the keep's effective default grade explicitly. Include the advisory default of site keeps (`docs/language-reference.md:4716–4717`). Test all three grade names and require both CLI passes to exit 0.

## P1 · A reassignment after a room schedule fails at the equals sign

**False positive.** Run `node report/repro.mjs P1`.

```arch
plan "P" {
let net = 1
schedule rooms
net = 2
room at (0,0) size net * 1000 x 3000
}
```

**Actual.** `fmt` exits 2, returns the input verbatim and reports `E_PARSE Expected a statement but found "="` at `[42,43)`.

**Expected.** Read the reassignment and produce a 2,000 mm room width. Moving the schedule below the assignment gives that width with only `W_REASSIGN_DEPRECATED`. The name is bound (`docs/language-reference.md:527–538`). Lines 4538–4540 describe the modifier rule “As with `net` after `schedule rooms`” and the exceptions for `(` and `=`.

**Cause and fix.** `src/parser.ts:1589–1596` guards only `(`. Use `!this.isTrailer(this.peek(1))` as defined at lines 1487–1489. Add three next-line cases for a bare `net`, `net()` and `net = 2`. Only the first should enable the net stamp.

## P2 · The span of a misplaced route setting stops before its kind

**False positive.** Run `node report/repro.mjs P2`. The exact input, with CRLF and no final newline, is this JSON string.

```json
"plan \"中🏠\" {\r\nlevel 0 {\r\nshow route\r\nped\r\n}\r\n}"
```

**Actual.** `parse` reports two errors.

```text
[25,35) E_PARSE  `show route` is a plan-level statement: write it outside any `level`, `component` or block
[37,40) E_PARSE  Unknown statement "ped"
```

**Expected.** One placement error covering `[25,40)`, the entire `show route\r\nped`. The prefix occupies 25 UTF-16 units and the statement occupies 15. The exact two-line statement parses at plan level with `showRoutes: ["ped"]`. A single-line version in the level gives one error covering all three words. The syntax and scope are in `docs/language-reference.md:4120–4128`. The same-line constraint in `src/parser.ts:1110–1120` binds `show` to `route`.

**Cause and fix.** The plan reader at `src/parser.ts:1130–1146` takes a route kind across a newline. The recovery branch at lines 2815–2821 consumes an identifier only on the opening line. Consume a recognized `ROUTE_KINDS` member across line breaks and leave a following statement start alone. Test LF, CRLF, the valid plan placement and a following room.

## P3 · A recovery node lacks the diagnostic's source range

**Wrong result.** Run `node report/repro.mjs P3` or

```sh
printf '%s' 'plan "P" {level 0 { accTitle "X" }}' | node dist/cli.js ast - --json
```

**Actual.** Exit 2. `E_ACC_PLACEMENT` correctly covers `[20,32)`. The complete `ast.body[0].body[0]` is

```json
{"kind":"error","id":"","line":1,"message":"\"accTitle\" is only allowed at plan level, not inside a block or component"}
```

**Expected.** The node should also have `"span":{"start":20,"end":32}`, covering `accTitle "X"`. `src/ast.ts:1608–1616` specifies “capturing the skipped span and the diagnostic message”. `docs/cli-reference.md:526–538` describes locating statements by offset. An unknown statement in the same position does carry its span.

**Cause and fix.** `src/parser.ts:2743–2749` computes the span only for the diagnostic. The early return at lines 2836–2838 bypasses line 2874. Attach `this.spanFrom(start)` when constructing each directly returned error node, ideally in one helper. Test both `parse` and `ast --json` by slicing the input with the inner node's range. Keep the generic recovery case as a control.

## P4 · Dotted names enter local bindings through unchecked declarations

**Wrong result.** Run `node report/repro.mjs P4`. The script supplies `unit.arch` through `makeVirtualWorld`.

```arch
plan "U" {component C() {room id=r at (0,0) size 2000x3000}}
```

The importing file is

```arch
plan "P" {
import "unit.arch": C as west.main
west.main()
}
```

The same gap occurs without imports in these two independent inputs.

```arch
plan "P" {
component C(west.main) {room at (0,0) size west.main x 3000}
C(2000)
}
```

```arch
plan "P" {
let f(west.main) = west.main
room at (0,0) size f(2000) x 3000
}
```

**Actual.** All three produce `diagnostics: []`, a 2,000 mm room width and the same SVG as replacing `west.main` throughout with `main`. The whole-file alias `import "unit.arch" as west.main` gives `E_DOTTED_DECL` on `west.main`.

**Expected.** Reject the dotted declaration at its name token with `E_DOTTED_DECL`. `docs/language-reference.md:636–638` says “a dotted name can only ever be a reference”. `docs/error-codes.md:828–834` explicitly includes `as`.

**Cause and fix.** `src/parser.ts:3004–3007,2537–2539,3115–3117` reads raw identifier values. Route those binding tokens through `declName` (lines 2092–2104), as for the whole-file alias on line 2990. Test each declaration, a valid plain name and a legitimate reference to a placed instance. Assert that the primary range covers the declaration.

## P5 · Applying the suggested name for a numeric axis produces another error

**Wording.** Run `node report/repro.mjs P5`.

```arch
plan "P" {room id=axis.3 at (0,0) size 3000x3000}
```

**Actual.** `E_DOTTED_DECL` suggests `declare it as "3" and address it from outside as "<instance>.3"`. Substituting the suggested name gives

```arch
plan "P" {room id=3 at (0,0) size 3000x3000}
```

The next diagnostic is `E_PARSE Expected ident but found "3"` at `[18,19)`.

**Expected.** Suggest a legal undotted name such as `axis_3`, which compiled cleanly. `docs/language-reference.md:4328–4329` defines `axis.3` as an axis coordinate. `src/lexer.ts:97–98,611–616` allows digits in that special suffix while an identifier must start with a letter or underscore.

**Cause and fix.** `src/parser.ts:2092–2104` always suggests the final segment. If it starts with a digit, use an identifier-safe fallback for both the hint and recovered name. Replay the actual suggested edit for `axis.3` and keep the existing short-name behavior for `west.main`.

## P6 · The empty-site diagnostic omits terrain

**Wording.** Run `node report/repro.mjs P6`.

```arch
plan "P" {site {}}
```

**Actual.** The error code is correct. The message is incomplete.

```text
E_SITE_NO_STREET  `site` declares nothing — write a `street`, a `hemisphere`, a `boundary`, a `ground` or a `datum`
```

**Expected.** Include `terrain` in the alternatives. `docs/language-reference.md:226–227` and `docs/error-codes.md:3256–3262` list all six fields. This control parses and compiles without errors.

```arch
plan "P" {site {terrain {tri (0,0,0) (1,0,0) (0,1,0)}}}
```

**Cause and fix.** `src/parser.ts:1826–1839` checks `terrain` and then hand-lists five fields. Build the message from `SITE_FIELDS`, already copied at line 1745. Test that every field appears and that the terrain-only block remains valid.

## B1 · Blank line after a standalone comment

**Wrong result under the requested spacing rule.** Run `node report/repro.mjs B1`. I found a local blank-gap rule, but no public promise to retain every blank line. I list this separately from the ten findings above.

```arch
plan "P" {
let a = 1
# group

let b = 2
}
```

**Actual.** Both LF and CRLF inputs give exit 0 and this output.

```arch
plan "P" {
  units mm

  let a = 1
  # group
  let b = 2
}
```

**Expected.** Keep one empty line between `# group` and `let b = 2`. Moving the empty line to just before the comment preserves it. The comment survives once in both cases. The relevant implementation rule is `src/format.ts:475–481`, which recognizes a blank gap for either newline convention.

**Cause and fix.** `src/format.ts:505–516` tests the gap up to the first leading comment, then emits the whole group and the statement contiguously. Check the gap between consecutive leading comments and from the final leading comment to the statement, using the existing `gapHasBlank`. Test one blank on each side, spaces or tabs on the empty line, LF, CRLF and a second pass.
