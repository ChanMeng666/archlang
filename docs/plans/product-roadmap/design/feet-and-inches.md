# Feet and inches as a real unit (RM9.8)

Design note for card RM9.8, written by cloud lane B on 2026-12-11 against `main` `8c9f537`. It
changes no source byte. The decisions it needs from the owner are in the draft ADR
[`adr-draft-feet-and-inches.md`](adr-draft-feet-and-inches.md), decided by owner-delegated
ruling RM-D196 (`../rulings.md` §6.83).
RM9.8 also takes in RM3.4 (feet-and-inches display) and RM9.61 (two acceptance cases), and it
settles the open question of backlog UF.13, which ruling RM-D149 left under this card.

A first draft converted each length to millimetres at resolve. An Opus red-team review showed
that this fails: the compiler adds lengths again after resolve and decides shared edges with
`===`. §2.1 keeps that result, because it is the reason for the design that replaced it. A second
Opus round found no blocker. It found gaps, which are fixed below, and the open problems listed in
§9. Those open problems are why this card is larger than it looked.

## 0. What exists today

- **Input only.** A length may be written `12ft`, `6in` or `12ft6in`. The lexer folds the suffix
  into a plain number at lex time (`scanNum`, `src/lexer.ts:245-303`), and the AST keeps only
  `{ t: "num", value }` (`src/parser.ts:1821`). `imperialToMm` (`src/num-format.ts:241-271`)
  converts exactly, then rounds each literal on its own, half away from zero, to a whole
  millimetre. So `24ft` is 7315, but `12ft` + `12ft` is 7316 (reference § Imperial input,
  `docs/language-reference.md:382-421`). Every output is in millimetres.
- **No unit setting.** `units` accepts only `mm`. Anything else is `E_PARSE`: "Unsupported units …
  (only "mm" is supported)" (`src/parser.ts:1332`). `describe()` already emits `units: "mm"`
  (`src/describe.ts:862`, typed `"mm"`), and so does Plan JSON (`src/plan-json/schema.ts:90`,
  `const: "mm"`).
- **Modules.** An imported module's plan-level settings, `units` among them, are ignored, and the
  root's settings govern (`docs/language-reference.md:711-714`).
- **The drift has a hint, not a fix.** Ruling RM-D149 (`rulings.md` §6.59) added a hint to
  `E_OPENING_NO_SHARED_WALL` that names the near-miss wall. Its residue is in backlog UF.13
  (`docs/backlog.md:544-574`).
- **The film-making test** (RM9.61, evidence F6) found two more symptoms. A plan written with
  `12ft6in`-style input is dimensioned in millimetres, including half-millimetre values such as
  `1524.5`. And `grid 50` snaps imperial sizes off their values.
- **Decisions are exact, with no tolerance.** Room tiling compares with `===` and `<` only
  (`src/room-tiling.ts:16`), and so does the match between an opening and its wall
  (`src/opening-relation.ts:338`). Relational placement adds `ref.at.x + ref.size.w + gap`
  (`src/layout.ts:95`). Rings, frames and `place` keep adding after resolve
  (`src/geometry/room-ring.ts:102`, `src/frame.ts:190`, `:223-232`).

## 1. The form

```text
plan "Cottage" {
  units imperial
  room id=a at (0,0) size 12ft x 12ft label "Hall"
  room id=b below a size 12ft x 12ft label "Living"
  wall exterior thickness 6in { (0,0) (12ft,0) (12ft,24ft) (0,24ft) close }
  door on b.bottom at center width 3ft
}
```

One setting does three things: it makes lengths exact in sixteenths of an inch, it shows
dimensions in feet and inches, and it shows areas in square feet. RM3.4 proposed a separate
display word. We fold that into this setting, because a feet display over a millimetre model
would print the UF.13 drift.

The spelling is decision D1. We recommend `units imperial`, a single identifier. The spelling
`ft-in` would need a new hyphenated lexer compound, and `in` is already a keyword. Today the only
compounds are `right-of`, `left-of` and the corner anchors (`src/lexer.ts:553-571`). A plan
without a `units` line, or with `units mm`, behaves exactly as it does today.

## 2. Where the sixteenths live

### 2.1 Why "convert to millimetres at resolve" fails

Converting an integer count of sixteenths, `n`, to `n × 127/80` mm rounded to the 0.001 mm
lattice is not additive:

- `c(1) + c(1)` is 3.176, but `c(2)` is 3.175.
- Lattice decimals are not exact doubles either: `c(4) + c(2)` is 9.524999999999999, while `c(6)`
  is 9.525.

The compiler adds lengths after resolve (ring corners, `place` frames, opening positions) and
decides shared edges with `===`, so the drift comes back. The review's counterexample:

- Room a is 11ft7in wide, and room b, placed `right-of a`, is 9ft5in wide.
- The shell is 21ft wide, with a door on `b.right`.
- b's right edge comes out at 6400.799999999999, but the wall stands at 6400.8, so the door fails
  with `E_OPENING_NO_SHARED_WALL`.

Over whole-inch pairs, `c(at) + c(size)` differs from `c(at + size)` 16.9 % of the time.
Converting the corners instead still fails 0.7 % of the time. This route also breaks the card's
own prohibition: do not convert feet to millimetres, round and store (`cards.md` RM9.8: "this is
exactly today's defect"). A tolerance would break `src/room-tiling.ts`'s "no tolerance anywhere".

### 2.2 The design: the plan's own unit is the sixteenth

In an imperial plan the resolved plan is in sixteenths of an inch, just as a metric plan is in
millimetres. The resolver, layout, `place` frames, joinery, tiling and every geometric decision
run unchanged on these numbers.

This keeps the arithmetic exact. Authored values are integers and midpoints are halves; both are
exact doubles, and their sums stay exact under 2⁵³. That is the same exactness class as a metric
plan written in whole millimetres today. `MODEL_RANGE_MM` is about 2.1 × 10⁷ sixteenths, well
inside 2²⁵ units, so two existing guarantees still hold: ADR 0020's integer `orient2d` bound, and
`frame.ts`'s law that a transform followed by its inverse returns the same bytes.

Millimetres appear only at the seams below:

| Seam | What crosses it |
|---|---|
| **In:** compiler constants | Every millimetre constant the compiler applies to a plan passes through one function, `planLen(mm)`. It is the identity in a metric plan and `mm × 80/127` in an imperial one. This covers catalogue footprints, glyph and symbol sizes, default thicknesses and clearances, and lint thresholds. `mm × 80/127` is not dyadic, so sums of such constants would depend on the order of addition (the second review measured 28.3 % of cases for common footprints). `planLen` therefore rounds its result to 1/1024 of a sixteenth, a dyadic lattice: sums stay exact and order-free, and each constant moves by under 0.002 mm. A count on `8c9f537`: 74 `const *_MM` definitions in 42 files under `src/`, the fixture catalogue (`src/fixtures-catalog.ts`), unnamed tolerances (`EPS = 0.5` in `src/furnish.ts:231`, `DEFAULT_TOL = 200` in `src/analyze/rooms.ts:18`, `DIM_INSIDE_EPS = 1` in `src/geometry.ts:108`) and hundreds of inline literals. This seam is most of the card's cost (§7). |
| **Out:** reported numbers | `describe()`, Plan JSON, lint messages and the `MODEL_RANGE_MM` check read the plan's numbers through `mmOf(units)` (`× 127/80`) and format them with `src/num-format.ts`, as today. The exports declare millimetres and must convert too: DXF's `$INSUNITS` 4 (`src/export/dxf.ts:888-889`), PDF's 1 mm = 1 pt (`src/export/pdf.ts:16-18`) and the SVG sheet's `width="…mm"` (`src/backends/svg.ts:461`). So does `resolvePlan`, the public export that `archlang-3d` reads (ADR 0031, `packages/archlang-3d/src/adapter/adapt.ts:83`): its numbers stay millimetres, or the 3D preview comes out 1.5875× small. |
| **Out:** source the compiler writes | Every emitter of `.arch` text writes imperial literals in an imperial plan, never bare numbers that the plan would then refuse or misread. That covers `finish` (`src/furnish.ts:1681`), Plan JSON to source (`src/plan-json/emit.ts`), fix producers and `reroll`. |
| **Synthesized AST nodes** | Some mm constants enter as AST numbers at parse time, not through a constant: a `dim` without `offset` gets `{ t: "num", value: 300 }` (`src/elements/dim.ts:313`), and `src/ir/expand.ts:868` and `src/reroll.ts:228-229` do the same. Their provenance (§2.3) is a third kind, "compiler mm", read through `planLen`. |

If the seam misses a constant, that value ends up 1.5875 times too large or too small, and
nothing reports it. §7 lists three guards. None of them alone covers drawing-only constants, so
the static gate is the one that matters most.

**Quotients and midpoints stay fractional sixteenths,** just as `W / 3` and centres stay
fractional millimetres in a metric plan. Nothing rounds inside the domain. A tiling built from
`W / 3` can miss its shell in either unit, and the RM-D149 near-miss hint applies in both.

### 2.3 Literals: record what was written, decide at evaluation

The lexer cannot know the plan's units. The `units` line is read after lexing, and an imported
module is lexed once for every importer. So the lexer keeps folding as it does today, and each
number token, `WxH` dimension token and AST `num` node additionally records what was written:
the suffix (`ft`, `in`, `ftin`, `mm`, `cm`, `m` or none) and the raw digits. The parse stage
still records only source; it stays memoised as today, and no `PlanNode` is mutated.

The evaluator reads that record:

- **Metric root:** today's value, so no byte changes.
- **Synthesized node** (a parser default, §2.2): read as compiler millimetres through `planLen`.
- **Imperial root:** `12ft` is 2304 and `6in` is 96, computed exactly from the digits.
- **Imperial root, off the lattice:** a literal that is not a whole number of sixteenths, such as
  `0.03in`, is refused with a fix offering the nearest sixteenth.
- **Imperial root, metric suffix:** a literal such as `20mm` is refused the same way, unless it
  happens to be a whole number of sixteenths.

`archlang fmt` reads the same record and writes `12ft6in` back as written. That closes UF.13
residue (4) for imperial plans.

### 2.4 Bare numbers

In an imperial plan, a bare number is a count of sixteenths. That keeps `3 * 2ft` (6 ft) and
`W / 2` right without the evaluator tracking dimensions. The evaluator does not track dimensions
today: `W_AREA_AS_LENGTH` (`src/expr.ts:89`) looks for one shape only. Because the record says
which literals were bare, a syntactic rule is possible. It is deliberately narrow:

- **Refused** (`E_UNITLESS_LENGTH`, a working name): a bare non-zero literal that is the whole of a
  length slot or of one coordinate of a point. Examples: `thickness 6`, `size 4000x3000`,
  `at (1200, 0)`. The fixes offer the inch reading (`6in`) and the sixteenth nearest to the
  millimetre reading.
- **Allowed:** `0` anywhere. Also any bare literal inside a larger expression, and any slot that
  is not a length (`rotate 90`, `open 0.5`, counts).
- **The gap is wide.** A rule that refused `W - 6` would have to know that `W` is a length, and
  that is dimension tracking. So `W - 6`, `2ft + 100`, `let T = 6` then `thickness T`, and the
  corpus idiom `at (10800 + i * 3600, 0)` (`examples/classroom-block.arch:95`, `clinic.arch:131`,
  `corner-cafe.arch:76`, `practice-office.arch:86`) all pass silently as sixteenths. A metric plan
  pasted under `units imperial` is caught only where a coordinate is a single bare literal. This is
  the strongest argument for D2(b): bare numbers become a type error once AF10's dimension work
  lands. The ADR puts the choice to the owner.

### 2.5 Modules

An imperial module's `units` line is ignored, as today. Its literals take the root's reading:

| Root \ module | Bare `200` in a length | `12ft` |
|---|---|---|
| Metric root, any module | 200 mm (today) | 3658 mm, per literal (today) |
| Imperial root, any module | refused by §2.4, naming the import | 2304 sixteenths |

A module that declares a different `units` from its root is reported once, naming both. Today the
setting is ignored, but with only `mm` possible the two could never disagree. This is decision D7.
In practice a metric library is unusable under an imperial root: its single-literal coordinates
are refused, and its other bare numbers are misread (§2.4). D7 says so.

**UF.13's machinery is off in an imperial root.** The lexer's imperial-literal count
(`src/lexer.ts:84`, `src/import.ts:360`) and the near-miss bound of half a millimetre per literal
(`src/opening-relation.ts:854`) assume per-literal rounding. In an imperial root no literal rounds,
so the count is not used and the hint does not fire.

## 3. Budgets and range

Literal conversion in the evaluator is charged to the step meter before it allocates
(`MAX_EVAL_STEPS`, `src/expr.ts`). `planLen` and `mmOf` mostly run in resolve, render, `describe`
and lint, which have no evaluator meter. Each call is one multiplication per value that the stage
already handles, so it adds no new loop. The implementing PR must still show that every such site
sits inside work the existing budgets already bound. Only imperial plans pay, so a metric plan's
step count does not move by a byte.

`MODEL_RANGE_MM` is checked on `mmOf` of each coordinate, at the same statements as today.

`drawCost` counts primitives, not characters (`src/draw-budget.ts:2-10`), so it does not change.
Text gets longer (`12'-6 15/16"` against `3827`), so the PR re-measures text extents in `bounds()`.

## 4. Display

| Output | Imperial plan |
|---|---|
| Dimension text | The measured length in sixteenths, rounded half away from zero to a whole sixteenth: `12'-6"`, `12'-6 1/2"`, `7 3/4"` (under a foot, inches only), `3/4"` (under an inch, the fraction only). Fractions are reduced. Authored lengths are integers, so they print exactly. |
| `W_DIM_TEXT_MISMATCH` | It reads the author's `text` (`src/lint/rules/dims.ts:269-300`). In an imperial plan it also parses the feet-and-inches notation. That depends on the source, not the display. Because it is a change in `src/lint/**`, which the local core lane owns, sequence it there. |
| Room area label and schedule | Square feet: the area in sixteenths² divided by 36,864 (16² × 144), which is exact on authored geometry. The route through m² misrounds exact half square feet (a 7ft × 6ft6in room is 45.5 sq ft but computes to 45.49999999999999). It is rounded once, to whole square feet (D3). Totals are summed unrounded and rounded once (RM9.1). RM9.45's area-basis label applies unchanged. |
| Scale | The architectural series 1:48, 1:96 and 1:192, printed as `1/4" = 1'-0"` and so on, for both auto-fit and the title block (D5). An explicit `scale 1:50` still works. |
| Scale bar | Feet above and metres below (HABS probe item 28). |
| `describe()`, Plan JSON | Millimetres and m², as the existing `units: "mm"` already says. ADR 0027's area basis is unchanged. An imperial plan gains one additive key, `display_units: "imperial"`. The existing `units` field keeps its `"mm"` type and its schema `const` (D4). |
| `lint()` messages | Millimetres, through `mmOf`, in the first step. Feet-and-inches wording would be a later card (D4). |
| Plan JSON round trip | Authored lengths come back exactly: `mm × 80/127` returns the integer. Plan JSON writes raw doubles (`src/plan-json/to-json.ts:280-283`, `src/plan-json/source-tokens.ts:10`), and `n × 127/80 × 80/127 === n` held for every n ≤ 2 × 10⁶ tested. Compiler-derived values, such as a catalogue footprint, sit on `planLen`'s lattice, so the law must be shown for them too, or stated on authored values only (D4). |

## 5. UF.13: `units mm` plans with imperial literals

| Option | What moves | Recommendation |
|---|---|---|
| (a) Keep per-literal rounding in metric plans, and add "or write `units imperial`" to the RM-D149 hint. | Only that hint's text, on that refusal path, in plans with imperial literals. | **Recommended.** Consequence: RM9.61's two symptoms (half-millimetre dimensions and `grid 50` snapping) are fixed only for plans that write `units imperial`. A metric plan with `12ft6in` still prints `1524.5`. |
| (b) Round once at resolve, in every plan (the issue's option 3). | Every imperial-in-mm plan's SVG, `describe()` and `lint()`, and the documented rule. Even then, §2.1 shows that a millimetre model cannot keep sums exact. | Not recommended. |

This is decision D6.

## 6. Acceptance cases

Cases 1 and 2 come from RM9.61. Case 3 is UF.13's own repro, and case 4 is the review's
counterexample.

1. **No half millimetres.** An imperial plan has `size 12ft6in x 10ft` rooms, a centred door and
   `dims`. Every dimension string is normalised: feet, then inches 0–11, then a reduced
   fraction with an odd numerator, as in `12'-6 1/2"`, `7 3/4"` or `3/4"`. The test parses each
   string back to sixteenths and compares it with the measured length. A pattern match alone would
   pass `1524"` or `12'-15"`. No string shows a decimal millimetre. Room areas are in square feet.
2. **The grid respects imperial sizes.** In an imperial plan, `grid 50` is `E_UNITLESS_LENGTH`, and
   its two fixes, from §2.4, are `grid 50in` and `grid 1.9375in` (1 15/16 in, the sixteenth nearest 50 mm, which is 31.496 sixteenths). With
   `grid 1in`, `12ft6in` sizes are not snapped. Under `units mm`, `grid 50` behaves as today, byte for
   byte.
3. **UF.13 #1273.** A `24ft` shell around two stacked `12ft` rooms, with a door on `b.bottom`,
   compiles clean in an imperial plan. Under `units mm` it still reports today's
   `E_OPENING_NO_SHARED_WALL`, with the RM-D149 hint plus the D6 clause.
4. **Sums that are not doublings.** In an imperial plan, the §2.1 example (11ft7in, then 9ft5in,
   against a 21ft shell) compiles clean. A property test also runs random tilings in whole inches and
   odd sixteenths, including through `place … rotate 90` and `mirror`. Case 3 alone proves
   nothing, because a doubling is exact in doubles even in millimetres.

## 7. Proof and cost

- **Byte identity.** Every tracked example, and every `arch` block in the docs, keeps its SVG,
  `describe()` and `lint()` SHA-256 and its step counts (the new-form law, pinned by test). The
  one listed exception: the `E_PARSE` text and `expected` list for `units <other>`
  (`src/parser.ts:1332`) change, in files that write an unsupported unit.
- **Seam guards.** (1) The metric corpus passes through `planLen` and `mmOf` byte-identical. (2) A
  static gate: a test that fails when a `*_MM` constant, or a numeric literal on a geometry path, is
  read without `planLen`. This is the guard for drawing-only constants (sheet sizes, glyphs, hatch
  pitch) and lint thresholds. (3) The twin law, limited to plans with no sums of authored
  lengths. An imperial plan and its metric twin, written in exact-mm decimals, agree in
  `describe()` to within 0.01 mm (a millimetre twin with sums has §2.1's drift itself).
- **Exact predicates.** The exact-predicate tests run on imperial fixtures:
  `test/arc-radius-exact.test.ts` and the joinery and tiling laws. Authored coordinates in
  plan units are integers and halves. Constants on `planLen`'s 1/1024 lattice are dyadic, but they
  are not integers, so the implementing PR must check that `orient2d` stays exact at that
  resolution within the range (ADR 0022 §1 notes which tests are exact only on whole-mm geometry).
- **`size:embed`.** Report the number on `main` and on the branch. If the budget would need raising,
  stop: that is the owner's call.
- **Spec.** On `main` `8c9f537`, the rendered `spec.llm.md` is 29,758 UTF-16 units. The
  `test/llm-spec-drift.test.ts:126` bound (`30_000 - 1 - 150`, the RM9.68 reserve) leaves 91 free.
  Adding `` `units imperial`: lengths exact in 1/16in, need ft/in; shown ft-in, areas sq ft.`` to
  rule 1 measures 81 units. The generated `units` line in the Structure block
  (`scripts/gen-llm-spec.ts`, from `SETTING_GRAMMAR`) adds about 9 more. That fits on its own, but
  not alongside RM9.86 (about 80, proposed in open PR #1426). Whichever lands second needs a trim
  card first (RM-D124). The cap and the 150-unit reserve are not raised.
- **Generated artifacts.** The keyword set, grammar, spec and reference all come from `gen:*`.
- **Size.** The card estimates 4 days. With the §2.2 seams we estimate 10–15 days (±50 %). Most of
  that time goes to threading `planLen` through every millimetre constant, inline ones included,
  building the static gate, and moving the exports and source emitters. That extra cost is
  decision D0. One way to split the card: first the seams with no syntax (a test-only unit factor,
  so the metric corpus proves byte identity), then the syntax and the display.

## 8. Not proposed

- Decimal feet or decimal inches alone (`units ft`, `units in`) for survey or civil work. Ask again
  if a request names one.
- Imperial display of a metric plan, or metric display of an imperial plan.
- Imperial lint thresholds. Rules keep their sourced numbers, which enter through `planLen`.
- A second imperial card (RM-D160).

## 9. Open problems (second review, left for the implementing card)

The review cap of two rounds is reached. These items are known and not yet designed:

Items 1 and 5 are answered in [`feet-and-inches-seams.md`](feet-and-inches-seams.md), and item 2 for
`orient2d`. For the swing test it pins one case (two leaves on one wall line) and a counterexample to
exactness elsewhere, so that half stays open. Item 4 holds for values on the 1/1024 lattice only;
halves and quotients stay open.

1. **The static gate's reach.** Inline numeric literals on geometry paths number in the hundreds.
   Before any syntax lands, someone has to decide which of them are lengths and which are counts
   or ratios.
2. **Exactness at the 1/1024 lattice.** `orient2d` and the swing test need checking on non-integer
   dyadic coordinates within the range (ADR 0022 §1).
3. **Bare numbers.** D2(a) catches only single-literal coordinates and slots. Choosing D2(b) makes
   AF10's dimension work a dependency.
4. **Plan JSON round trip** for compiler-derived values on the `planLen` lattice.
5. **Budgets.** Show, site by site, that seam calls in resolve, render, `describe` and lint sit
   inside existing budgets.

## 10. The notation, built ahead of the setting (RM9.8b, first part)

Measured on `main` `8fc0d42c` (2026-12-25). This part was built ahead of the card by the
coordinator's dispatch of 2026-12-25; RM9.8b itself stays `parked`, and its trigger and dependencies
are unchanged. The owner has seen the conversion step's cost and lifted the cost stop line the same
day, so that step may be dispatched. `units imperial` is still refused and no output of any
plan moves. What is built is the part of §4 that needs no syntax:

- `src/feet-inches.ts`, with no caller in the compiler: `fmtFeetInches` and `readFeetInches` (the
  §4 dimension text and its reading, for `W_DIM_TEXT_MISMATCH`), `squareFeet` and `squareFeetTotal`
  (D3), `fmtArchScale` and `readArchScale` (D5), `imperialToSixteenths` and `fmtImperialLiteral`
  (§2.3's exact reading of a literal, and what a source emitter writes).
- `test/feet-inches.test.ts`: the round-trip, single-rounding, carry and sign laws, against `BigInt`
  and the lexer.
- The ADR, as [`docs/adr/0037-feet-and-inches-as-a-plan-unit.md`](../../../adr/0037-feet-and-inches-as-a-plan-unit.md).

**Choices this part made, for the syntax step to keep or overrule:**

- A negative length prints one leading minus (`-12'-6"`); nothing prints `0"`; whole feet print
  `12'-0"`.
- The reader takes looser spellings than the printer writes (§4's "parses the feet-and-inches
  notation"), and returns the precision a text was written to, so the mismatch rule can compare at
  that precision as it does for `3.5 m`. It reads no decimal (`6.5"`) and no typographic prime: such
  a text is no claim, which can only make the rule quieter.
- `fmtArchScale` writes every scale where a foot is a whole number of sixteenths on paper (the 14
  divisors of 192), not only D5's three. 1:128 (3/32 in) is not one of them and prints `1:128`.
- `fmtImperialLiteral` writes whole sixteenths only. A computed value on the 1/1024 lattice has up
  to 14 decimals of an inch, which `String` does not always print in full; the emitters of such
  values need their own rule.
- `fmtSquareFeet` returns digits only. The unit word on the label (`sq ft`) is the display step's.

**Package size.** The module is not imported by `src/index.ts` or by anything the compile path
reaches, so no bundle holds it: `npm run size:embed` is 318,423 bytes before and after (budget
320,000), and every chunk on the three measured paths keeps its name. It edits no other file of
`src/`: adding `export` to the two digit-string helpers of `src/num-format.ts` renamed three chunks
and moved their gzip sizes by a byte or two each way, so the module carries its own copy of the pair
until the step that wires it in.
When the setting lands and the scene builder calls the module, it will enter the compile path; with
1,577 bytes of headroom that step measures first and stops if the budget would need raising.

**Spec bytes.** The rendered `spec.llm.md` is 29,627 UTF-16 units against a cap of 29,999
(`SPEC_CAP_CHARS - 1`; the 150-unit reserve §7 mentions has since been spent and lifted). That
leaves 372. The setting costs 90:

| Addition | Units |
|---|---:|
| Rule 1 gains `` `units imperial`: lengths exact in 1/16in, need ft/in; shown ft-in, areas sq ft.`` with its leading space | 81 |
| The Structure block's `units mm` becomes `units mm\|imperial` | 9 |

It fits today with 282 to spare. If other forms land first and it no longer fits, these sentences
can go, each stating nothing the reference does not (measured with their leading space):

| Sentence in the spec | Units | The fact stays in |
|---|---:|---|
| ``Big plan? `paper A1` + `dims auto all` is the professional default.`` | 68 | Advice, no fact; the reference's "Paper and scale" section describes both settings. |
| `` `describe --json` reports the result as `sheet`.`` | 49 | The reference, "What paper mode changes in the output" ("`describe()` gains a `sheet` block"). |
| `(your scale is never silently overridden)` | 42 | The reference ("An authored `scale` is never silently overridden") and `W_SCALE_OVERFLOW`'s catalogue text. |
| `(25.4 rounded half away from 0)` | 32 | The reference's § Imperial input, with its table. |

Together 191, more than twice the 90. None is cut here: a cut is its own trim card (RM-D124).
