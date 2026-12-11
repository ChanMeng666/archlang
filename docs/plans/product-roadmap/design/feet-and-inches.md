# Feet and inches as a real unit (RM9.8)

Design note for card RM9.8, written by cloud lane B on 2026-12-11 against `main` `9a68a93`. No
source byte changes with this note. The decisions it needs from the owner are in the draft ADR
[`adr-draft-feet-and-inches.md`](adr-draft-feet-and-inches.md), marked **awaiting the owner**.
RM9.8 also takes in RM3.4 (feet-and-inches display) and RM9.61 (the two acceptance cases), and it
settles the open question of backlog UF.13 (ruling RM-D149 left it under this card).

## 0. What exists today

- **Input only.** A length may be written `12ft`, `6in` or `12ft6in`. `imperialToMm`
  (`src/num-format.ts:241-271`) converts each literal exactly, then rounds it half away from zero
  to a whole millimetre, so `24ft` is 7315 and `12ft` + `12ft` is 7316 (reference § Imperial
  input, `docs/language-reference.md:382-421`). Every output is in millimetres.
- **No unit setting.** `units` accepts only `mm`. Anything else is `E_PARSE`, with "Unsupported
  units … (only "mm" is supported)" (`src/parser.ts:1332`).
- **The drift has a hint, not a fix.** Under RM-D149 (`rulings.md` §6.59),
  `E_OPENING_NO_SHARED_WALL` names a near-miss wall when a plan has imperial literals. Its residue
  is listed in backlog UF.13 (`docs/backlog.md:544-574`). An edge that misses its wall with no
  opening on it raises nothing; `26ft - 13ft` against `13ft` gives `E_WALL_BETWEEN_NOT_ADJACENT`
  with no word about rounding; `arch fmt` and Plan JSON write millimetres.
- **The film-making test found two more cases** (RM9.61, evidence F6). A plan with `12ft6in`-style
  input is dimensioned in millimetres, with half-millimetre figures such as `1524.5`. And `grid 50`
  snaps imperial sizes off their values.
- **Coordinates are already fractional.** The default `grid` is `0` (`docs/language-reference.md:53`),
  and a derived opening centre may fall on a half millimetre (`:1131`). The resolver snaps with
  `Math.round(v / g) * g` (`src/ir.ts:1028`). Relational placement adds in the plan's unit:
  `x = ref.at.x + ref.size.w + gap` (`src/layout.ts:95`).

## 1. The form

```text
plan "Cottage" {
  units ft-in
  room id=a at (0,0) size 12ft x 12ft label "Hall"
  room id=b below a size 12ft x 12ft label "Living"
  wall exterior thickness 6in { (0,0) (12ft,0) (12ft,24ft) (0,24ft) close }
  door on b.bottom at center width 3ft
}
```

One setting, `units ft-in`, does three things together: it makes the plan's lengths exact, it
displays them in feet and inches, and it shows areas in square feet. RM3.4 proposed a separate
display word (`dimension_units standard`). We propose folding that into this one setting, because
a plan displayed in feet but computed in rounded millimetres reproduces the UF.13 drift on the
sheet. A plan without the setting, or with `units mm`, behaves exactly as today. ADR decision D1
covers this choice.

## 2. The exact domain: whole sixteenths of an inch

In a `units ft-in` plan the plan's length unit is 1/16 in (1.5875 mm), held as an integer.

| Where | What happens |
|---|---|
| Lexer | `12ft` is 2304 and `6in` is 96, exactly. The digit-string method already used in `imperialToMm` does this, with no float multiply. A literal that is not a whole number of sixteenths, such as `0.03in`, is refused with a fix that offers the nearest sixteenth. We do not round it silently, because silent rounding at input is exactly what goes wrong today. |
| Expressions and `let` | Plain numbers in sixteenths. Addition, subtraction and integer multiples stay integers, so the arithmetic is exact. The largest coordinate, `MODEL_RANGE_MM / 1.5875`, is about 2.1 × 10⁷ sixteenths, and its square, about 4.5 × 10¹⁴, is under 2⁵³. So a product of two lengths is still an exact double. |
| A length slot (`size`, `at`, `width`, `thickness`, `gap`, `offset`, `grid`, …) | The slot's value rounds once, half away from zero, to a whole sixteenth. This is the only rounding inside the domain. It acts only on a quotient or a fractional factor, such as `W / 3`, never on a sum. |
| Room datums (`r.bottom`) and relational placement (`src/layout.ts`) | They run on the same integers, so `right-of`, `below` and `align` add exactly. |
| `grid` | It is a length: `grid 1in` snaps in sixteenths before conversion. |
| Conversion to the model | `sixteenthsToMm(n) = n × 127 / 80`, rounded half away from zero to the 0.001 mm lattice (ADR 0022). It uses digit-string arithmetic like `imperialToMm`. The error is at most 0.0005 mm. |

**Why this removes the UF.13 drift.** Every sum happens before the conversion, and the conversion
is a function. So `12ft + 12ft` and `24ft` are both 4608 sixteenths, and they come out as
byte-equal millimetre coordinates. The shell and the room edge coincide exactly; we do not rely on
a tolerance to absorb the difference.

**Why the 0.001 mm lattice and not whole millimetres.** Display reads a measured distance back
into sixteenths (§4). If each endpoint is rounded to a whole millimetre, it can be off by 0.5 mm,
and a distance by 1.0 mm. That exceeds half a sixteenth (0.794 mm), so `12'-6"` could print as
`12'-6 1/16"`. On the 0.001 mm lattice a distance is off by at most 0.001 mm, and every authored
length reads back exactly.

**What stays in millimetres.** Everything after the conversion: walls and joinery, lint thresholds,
catalogue footprints, symbol sizes, `describe()`, `lint()` and Plan JSON. Catalogue defaults are
not on the sixteenth lattice, and they need not be. They are the compiler's values, not the
author's, and no authored sum passes through them.

**Bare numbers.** Numerically, a bare number in a ft-in plan is a count of sixteenths. That keeps
`3 * 2ft` (1152, 6 ft) and `W / 2` right without the evaluator tracking dimensions. It does not
have such tracking today: AF10's `W_AREA_AS_LENGTH` (`src/expr.ts:89`, `src/error-catalog/language.ts:203`)
looks for one shape, not for units. A human, though, reads `thickness 6` as inches and
`size 4000x3000` as millimetres. So a length slot whose expression is built only from bare
numeric literals is refused, with fixes that offer the inch and millimetre readings
(`E_UNITLESS_LENGTH`, a working name). This check is syntactic and cheap. It does not catch
`let T = 6` followed by `thickness T`. AF10's later dimension work would close that gap, and the
ADR records the gap as accepted (decision D2).

**Metric suffixes in a ft-in plan** (`20mm`, `3.5m`). A metric length is rarely a whole number of
sixteenths, so it is refused with the nearest-sixteenth fix, as an off-lattice imperial literal
is (decision D2).

**Geometry predicates.** ADR 0020 measured plain-double `orient2d` exact on integer coordinates
within ±2²⁵ mm. A metric plan can already carry fractional coordinates (default `grid 0`,
half-millimetre centres), so the 0.001 mm lattice adds no new class of input. The implementing PR
still has to run the exact-predicate tests (`test/arc-radius-exact.test.ts` and the joinery and
tiling laws) on a ft-in fixture whose coordinates are odd sixteenths. If any predicate decides
differently from its exact answer there, stop and report it. Do not widen a tolerance.

## 3. Budgets, range and steps

- The conversion runs once per resolved coordinate. It is charged to the step meter before it
  allocates (`MAX_EVAL_STEPS`, `src/expr.ts`). Only ft-in plans pay, so a metric plan's step
  count does not move by a byte.
- `MODEL_RANGE_MM` is checked on the converted millimetres, where it is checked today
  (`checkNumberDomain`, `src/ir/checks.ts`). A sixteenth count past the range is `E_OUT_OF_RANGE`
  at the same statement.
- No new element. `drawCost` changes only where the dimension and area text is longer
  (`12'-6 15/16"` against `3827`). The implementing PR re-measures the text extents in `bounds()`.

## 4. Display

| Output | ft-in plan |
|---|---|
| Dimension text | The measured distance in mm × 80/127, rounded half away from zero to a whole sixteenth. It is printed as `12'-6"`, `12'-6 1/2"` or `7 3/4"` (under a foot, inches only), with the fraction reduced and the precision 1/16. `W_DIM_TEXT_MISMATCH` compares an authored `text` in the same notation. |
| Room area label and schedule | Square feet, from the unrounded area in mm² ÷ 92,903.04 (exact: 1 sq ft = 0.09290304 m²). It is rounded once for display, to whole sq ft (decision D3). Totals are summed unrounded and rounded once (RM9.1's rule). The area basis label from RM9.45 applies unchanged. |
| Scale | The architectural series: 1/4" = 1'-0" (1:48), 1/8" = 1'-0" (1:96), 1/16" = 1'-0" (1:192). Auto-fit chooses from this series, and the title block prints the imperial form (decision D5). An explicit `scale 1:50` still works. |
| Scale bar | Two scales, feet above and metres below (HABS probe item 28, RM9.32 triage). |
| `describe()`, `lint()`, Plan JSON | Unchanged numbers, in mm and m². ADR 0027's basis does not change, and RM3.4's "not in `describe()`" holds. One additive key, `units: "ft-in"`, appears at plan level only on plans that write the setting. Whether lint messages also quote ft-in is decision D4; we recommend millimetres in the first step. |
| `archlang fmt` | It writes lengths back as ft-in literals (`fmtLiteral`), so a formatted ft-in plan keeps its literals. That closes UF.13 residue (4) for these plans. |
| Plan JSON round trip | It carries mm plus `units`. Reading back takes `round(mm × 80/127)`, which is exact given the 0.0005 mm conversion error, so the round trip is lossless. |

## 5. UF.13: what happens to `units mm` plans that use imperial literals

| Option | Bytes | Recommendation |
|---|---|---|
| (a) Keep per-literal rounding in `units mm` plans. Add one clause to the RM-D149 hint: "or write `units ft-in`". | Only the diagnostic text on that refusal path, for plans with imperial literals. No other byte moves. | **Recommended.** The exact behaviour is one line away for anyone who needs it, and no existing plan changes. |
| (b) Round once at resolve in every plan (the issue's option 3). | Every imperial-in-mm plan's SVG, `describe()` and `lint()` can move, and the documented rule changes. | Not recommended. It needs an ADR that changes the reference's rule, and a ft-in plan already gets the exact behaviour. |

This is decision D6.

## 6. Acceptance cases

RM9.61 contributes cases 1 and 2. Case 3 is UF.13's own repro.

1. **No half millimetres on the sheet.** A `units ft-in` plan with `size 12ft6in x 10ft` rooms, a
   centred door and `dims` prints only ft-in text: every dimension string matches
   `^(\d+'-)?\d+( \d+/\d+)?"$`. It contains no decimal millimetre, so no `1524.5`. Each room
   label's area is in sq ft.
2. **The grid respects imperial sizes.** In a ft-in plan, `grid 50` is `E_UNITLESS_LENGTH`. Its
   fix offers `grid 2in` (50 mm is not a whole number of sixteenths, so `grid 50mm` is not offered). `grid 1in` leaves `12ft6in` sizes unsnapped. Under `units mm`, `grid 50`
   behaves as today, byte for byte.
3. **UF.13 #1273.** A `24ft` shell around two stacked `12ft` rooms with a door on `b.bottom`
   compiles with no diagnostic under `units ft-in`. Under `units mm` it still gives today's
   `E_OPENING_NO_SHARED_WALL` with the RM-D149 hint, plus the D6 clause if (a) is chosen.

## 7. Proof the implementing PR owes

- **Byte identity.** Every tracked example, and every `arch` block in the docs, keeps the same SHA-256
  of SVG, `describe()` and `lint()`, and the same step counts. None of them writes `units ft-in`.
  This is the new-form law, pinned by test.
- **A ft-in fixture set.** The three cases above; a quotient (`W / 3`) rounding once; an odd
  sixteenth through `place … rotate 90` and `mirror`; a relational chain of five rooms that adds
  exactly; `arch fmt` and Plan JSON round trips; the exact-predicate tests from §2.
- **`size:embed`.** Report the number on `main` and on the branch. The conversion, formatter and
  scale series are compiler-path code. If the budget would need raising, stop and report; raising
  it is the owner's call.
- **Spec.** On `main` `9a68a93` the rendered `spec.llm.md` is 29,732 UTF-16 units. The
  `test/llm-spec-drift.test.ts:115` bound (`30_000 - 1 - 150`, the RM9.68 reserve) leaves about 117.
  This note's proposed addition to rule 1, measured as the delta from the current sentence, is
  81 units:
  `` `units ft-in`: lengths exact to 1/16in, need a suffix; shown ft-in, areas sq ft.`` That fits
  alone. It does not fit beside both RM9.83 and RM9.86 (about 90 together), so whichever lands
  second needs a trim card first (RM-D124: remove provable duplication). The cap and the 150-unit
  reserve are not raised.
- **Generated artifacts.** The keyword closed set, the grammar, `spec.llm.md` and the reference all
  come from `gen:*`. None is hand-edited.

## 8. Not proposed

- `units ft` or `units in` alone (decimal feet, decimal inches). Survey and civil work use decimal
  feet. Ask again if a request names it.
- Metric display of an imperial plan, or imperial display of a metric plan. The setting is one
  word for both directions.
- Imperial lint thresholds. Rules keep their sourced metric numbers. A source given in inches,
  such as NKBA, is converted once in the rule, as it is today.
- A second imperial card (RM-D160: "do not open a second imperial card").
