# 37. Feet and inches are a second plan unit, the sixteenth of an inch; millimetres cross only at named seams

- **Status:** Decisions D0 to D7 below were accepted on 2026-12-11, by a ruling the owner delegated.
  Nothing else on this page is ruled on: the sections marked provisional record implementation
  choices that the syntax step may overrule. **Not yet a language form:** the compiler refuses
  `units imperial` today, as it refuses every `units` but `mm`, and no output of any plan has
  changed. Two parts are built and pinned by tests, with no caller in the compiler: the unit seam
  (`src/plan-units.ts`) and the feet-and-inches notation (`src/feet-inches.ts`). The setting, the
  literal record and the conversion of the compiler's constants are not built. The count under
  Consequences put the conversion step's cost well above the estimate D0 was decided on; the owner
  has seen it and lifted the cost ceiling (2026-12-25), so that step may go ahead.
- **Date:** 2026-12
- **Amends, when the setting lands:** the reference's § Imperial input rule ("each literal rounds on
  its own"), and only for plans that opt in.
- **Relates to:** [ADR 0020](0020-algebraic-core.md) (exact `orient2d` within the modelling range),
  [ADR 0022](0022-exact-decisions-and-bounded-input.md) (the number domain, to which this adds a
  second unit; counted budgets), [ADR 0027](0027-net-internal-area.md) (the area basis, untouched),
  [ADR 0031](0031-core-exports-for-downstream-consumers.md) (`resolvePlan` stays in millimetres).
- **Scope so far:** two modules and their law tests. No syntax, no range, no budget and no pinned
  value moves.

## Context

Lengths are millimetres. A length may be written `12ft`, `6in` or `12ft6in`; the literal is
converted exactly, then rounded on its own to a whole millimetre. So `12ft + 12ft` is 7316 and
`24ft` is 7315, and a door on the edge where the two meet is refused with
`E_OPENING_NO_SHARED_WALL`. A hint on that refusal names the near miss (backlog UF.13); it does not
remove it. The drawing is dimensioned in millimetres, half-millimetre figures such as `1524.5`
included, and `grid 50` snaps sizes written in feet off their values. Readers in the United States
have asked for drawings in feet and inches and areas in square feet.

Converting to millimetres later does not fix this. The compiler adds lengths after it resolves them
(ring corners, `place` frames, opening positions) and decides shared edges with exact equality, with
no tolerance anywhere. Any conversion that rounds brings the drift back:

- A count `n` of sixteenths is `n × 127/80` mm. Rounded to the 0.001 mm lattice, one sixteenth twice
  is 3.176 and two sixteenths are 3.175.
- A room 11 ft 7 in wide beside one 9 ft 5 in wide, inside a 21 ft shell: the second room's far
  edge comes out at 6400.799999999999 and the wall stands at 6400.8.
- Over whole-inch pairs, converting position and size separately differs from converting their sum
  16.9 % of the time.

A tolerance would give up the rule that a geometric decision is exact.

## Decision

1. **A plan setting makes the plan's own unit the sixteenth of an inch.** In such a plan the
   resolver, layout, frames, joinery, tiling and every geometric decision run unchanged on counts of
   sixteenths, as they run on millimetres in a metric plan. Authored lengths are whole numbers and
   their midpoints are halves, both exact doubles, so the lengths an author writes, their sums and
   their halves are exact, and so is a shared edge built from them. A quotient such as `W / 3` or
   `W / 7` is not: see Known gaps. The modelling range is about 2.1 × 10⁷ sixteenths, inside the
   2²⁵ units ADR 0020 measured.
2. **Millimetres cross only at named seams.**
   - **In.** Every millimetre constant the compiler applies to a plan (a catalogued footprint, a
     default thickness, a clearance, a lint threshold, a parser default) comes in through one
     function, `planLen`. *Provisional, and the syntax step may overrule it:* that function rounds
     to 1/1024 of a sixteenth, so sums of such constants are exact and do not depend on their order,
     and each constant moves by under 0.0008 mm; a tolerance comes in through `planTol` or
     `planTol2`, which do not round, because a tolerance under half a lattice step would otherwise
     become 0. The lattice and the two tolerance functions are how the built seam does it, not a
     ruling.
   - **Out.** `describe()`, Plan JSON, lint messages, the range check, the unit declarations of the
     DXF, PDF and SVG outputs, and the public `resolvePlan` a downstream package reads go out through
     `mmOf` and `mm2Of`.
   - **Source the compiler writes** (`finish`, Plan JSON to source, fixes, `fmt`) is in imperial
     literals in an imperial plan.
   - **Guards, none built yet.** The metric corpus will pass through the seams byte for byte; a
     static gate will cover the constants already converted; and an imperial plan will be shown to
     agree with its millimetre twin where the twin has no sums of authored lengths.
3. **A literal keeps a record of how it was written.** The evaluator reads each literal by the
   root plan's unit. A metric plan reads today's values, so nothing in it moves.
4. **The same setting sets the display.** Dimensions print in feet and inches to 1/16 in, areas in
   whole square feet, the sheet fits itself to an architectural scale, and the scale bar carries feet
   above and metres below.

### The decisions

| # | Question | Decided |
|---|---|---|
| D0 | The cost: the exact design is several times the first estimate | Build the exact design, in two steps: the seams first, with no syntax, so the metric corpus proves byte identity; then the syntax and the display. There is no cheaper design that is exact. |
| D1 | The spelling | `units imperial`. A hyphenated `units ft-in` would need a new lexer form, and `in` is a keyword. |
| D2 | A length with no imperial suffix in an imperial plan | Refused when a bare non-zero literal is the whole of a length slot or of one coordinate (`thickness 6`, `at (1200, 0)`), with fixes offering the inch reading and the sixteenth nearest the millimetre reading. `0` is allowed anywhere, and so is a bare number inside a larger expression, where it counts sixteenths. A bare length becomes a type error once the evaluator tracks dimensions. |
| D3 | How areas are shown | Whole square feet. A total is the sum of the unrounded areas, rounded once. |
| D4 | What `describe()`, Plan JSON and lint report | Millimetres and m², as today. An imperial plan gains one additive key, `display_units`. `units: "mm"` and its schema constant stay, and lint messages stay in millimetres. |
| D5 | The scales an imperial sheet fits itself to | 1:48, 1:96 and 1:192, printed `1/4" = 1'-0"`, `1/8" = 1'-0"` and `1/16" = 1'-0"`. A declared `scale 1:50` still works and prints as `1:50`. |
| D6 | Imperial literals in a `units mm` plan | Unchanged: each literal rounds on its own. The hint on `E_OPENING_NO_SHARED_WALL` adds "or write `units imperial`". The half-millimetre dimensions and the grid snapping are fixed only in plans that opt in. |
| D7 | A module whose `units` differs from its root | Reported once, naming both. The root's reading applies, so a metric library is unusable under an imperial root. |

### The notation (provisional)

Everything in this section is a provisional implementation choice, built ahead of the setting so the
syntax step has something pinned to call. None of it is ruled on beyond what D3 and D5 say, and the
syntax step may overrule any of it: the printed form, the looser spellings the reader takes, writing
every divisor of 192 as a scale, and writing a source literal as decimal inches.

One function prints a length and one reads it, over the whole count of sixteenths
(`src/feet-inches.ts`):

| Length | Printed |
|---|---|
| A foot or more | Feet, a hyphen, inches 0 to 11, a reduced fraction: `12'-6"`, `12'-6 1/2"`, `12'-0"`, `12'-0 1/2"` |
| Under a foot | Inches only: `7 3/4"`, `6"` |
| Under an inch | The fraction only: `3/4"` |
| Nothing | `0"` |
| Negative | One leading minus for the whole figure: `-12'-6"` |

- **A length rounds once**, half away from zero, to a whole sixteenth. Every figure after that is
  integer arithmetic on the count, so a carry is never a second rounding: 11 31/32 in prints
  `1'-0"`, never `12"`.
- **The reader takes what the printer prints and a few looser spellings**: feet alone (`12'`), a
  space or nothing for the hyphen (`12' 6"`, `12'6"`), a zero-foot lead (`0'-6"`), leading zeros
  (`007'-06"`), a fraction not reduced (`6 2/4"`) or with no zero before it after feet
  (`12'-1/2"`), inches past a foot with no feet written (`18"`), and a leading minus. It reports the
  precision a text was written to. It does not read inches of 12 or more after feet, a fraction finer than a
  sixteenth, a decimal, a grouped number, a unit word or the typographic primes: a check that
  compares a text with a length treats those as no claim.
- **An area rounds once** to a whole square foot, on the area in square sixteenths divided by
  36,864. A 7 ft by 6 ft 6 in room is 45.5 sq ft and prints 46; the route through square metres
  computes 45.49999999999999 and would print 45.
- **A scale** `1:d` is written as inches to the foot when one foot is a whole number of sixteenths
  on paper (`d` divides 192), and as `1:d` otherwise.
- **A source literal** for a whole count is feet from one foot up and inches as an exact decimal:
  `12ft6in`, `6.5in`, `12ft0.0625in`. A literal is read from its written digits, never by a float
  multiply, which also says whether it is a whole number of sixteenths: `0.5in` is, `0.03in` is
  not.

## Consequences

- Metric plans and every current example keep the same SVG, `describe()`, `lint()` and step counts,
  now and after the setting lands; a byte-identity law will pin that. Two texts will move in a
  `units mm` plan: the `E_PARSE` message for an unsupported `units` word, and, by D6, the hint on
  `E_OPENING_NO_SHARED_WALL`, which gains "or write `units imperial`" in plans that write imperial
  literals.
- In an imperial plan the lengths an author writes, their sums and their halves are exact, so the
  UF.13 drift, which comes from adding written lengths, cannot happen there.
- Most of the cost and most of the risk is the constant seam: a constant that misses it is wrong by
  a factor of 1.5875, and nothing reports it. A count of the compiler's numeric literals found about
  5,150 to read, 2,360 of them in twelve tables.
- Away from whole sixteenths, on the 1/1024 lattice, `orient2d` is exact only within a reach of
  147 m by 147 m (73.6 m by 73.6 m for a halved point). Beyond it a caller that reads only the sign
  never gets the opposite sign, but can read a non-zero value as zero. That is accepted: the
  predicate stays plain double arithmetic, and no integer path is added for it.
- **Known gaps.** A quotient is not exact in either unit: a tiling built from `W / 3` or `W / 7` can
  miss its shell in an imperial plan as it can in a metric one, and the near-miss hint applies in
  both. A bare length reached through a `let` (`let T = 6`, then `thickness T`) is read as
  sixteenths without a word until the evaluator tracks dimensions. Lint messages in an imperial plan
  are in millimetres. Decimal feet, decimal inches alone, an imperial display of a metric plan and
  imperial lint thresholds are not proposed.
- The language spec will gain about 90 characters when the setting lands. No size cap is raised for
  it.
