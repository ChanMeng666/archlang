# Draft ADR: feet and inches as a plan unit

> **Superseded 2026-12-25** by [`docs/adr/0037-feet-and-inches-as-a-plan-unit.md`](../../../adr/0037-feet-and-inches-as-a-plan-unit.md),
> the public record of these decisions. This draft stays as the text ruling RM-D196 decided on.

- **Status:** Draft. D0–D7 decided by owner-delegated ruling RM-D196 (`../rulings.md` §6.83): D0 (a), split into a seams-first card and a syntax-and-display card; D1–D7 as recommended. The
  implementing PR turns this into `docs/adr/00NN-…`. That PR removes the card and ruling ids and the
  private paths, because an ADR is public copy (`test/adr-public-copy.test.ts`).
- **Card:** RM9.8. Design: [`feet-and-inches.md`](feet-and-inches.md).
- **Would amend:** the reference's § Imperial input rule ("each literal rounds on its own"), and
  only for plans that opt in. It adds a second plan unit beside the millimetre to ADR 0022's number
  domain. ADR 0027's area basis is untouched.

## Context

Today lengths are millimetres. An imperial literal is converted exactly, then rounded on its own to
a whole millimetre. So `12ft + 12ft` and `24ft` differ by 1 mm, and a door on that edge is refused.
An owner-delegated ruling (2026-12-07) added a hint naming the near-miss and left the semantics
to this card. The drawing shows millimetres, including half-millimetre figures. US readers have
asked for feet-and-inches drawings and square-foot areas.

Converting to millimetres at resolve does not fix this. The compiler adds lengths after resolve,
and it decides shared edges with exact equality, so any conversion that rounds brings the drift
back. The design note works through a counterexample in §2.1.

## Proposed decision

1. A plan setting (D1) makes the plan's unit the sixteenth of an inch. The resolver, layout,
   frames, joinery and every geometric decision run unchanged in that unit, exactly as they run in
   millimetres today.
2. Millimetres cross only at named seams.
   - **In:** compiler constants and parser defaults come in through one function. That function
     rounds to a dyadic lattice, so sums do not depend on the order of addition.
   - **Out:** `describe()`, Plan JSON, lint messages, the range check, the DXF, PDF and SVG unit
     declarations, and the public `resolvePlan` that the 3D package reads all go out through one
     function.
   - **Source emitters** write imperial literals.
   - **Guards:** byte identity of the metric corpus through the seams, a static gate on constant
     reads, and a twin law on sum-free plans.
3. Literals keep a record of how they were written. The evaluator reads each literal by the
   root's unit. A metric plan keeps today's values, so nothing in it moves.
4. The same setting displays dimensions in feet and inches to 1/16 in, and areas in square feet.
   It also uses an architectural scale series and a two-unit scale bar.

## Decisions for the owner

Each has a recommendation. The owner may pick any option.

| # | Question | Options | Recommended |
|---|---|---|---|
| D0 | The cost | (a) Do the exact design, about 10–15 days against the card's 4, perhaps split into seams first (no syntax) and then syntax and display. (b) Defer RM9.8 and keep today's literals and the hint. | **(a)**, if feet and inches stays on the roadmap as ruled. The card's own prohibition (never convert, round and store) rules out a cheaper design that would be exact. |
| D1 | The spelling | (a) `units imperial`. (b) `units ft-in`, which needs a new hyphenated lexer form; `in` is a keyword. | **(a)** |
| D2 | What a length with no imperial suffix means in an imperial plan | (a) Refuse a bare non-zero literal that is a whole length slot or one whole coordinate, with fixes. Accept a wide gap: `W - 6`, `2ft + 100`, `let T = 6` and the corpus idiom `i * 3600` all pass silently as sixteenths. (b) Make a bare length a type error. This needs dimension tracking in the evaluator and depends on AF10. (c) Read bare numbers as millimetres rounded to sixteenths, with a warning. That loses exactness wherever they are used. | **(a) for the first step, then (b) once AF10 lands.** (a) catches the most common slip, a pasted metric coordinate, and nothing more. |
| D3 | How areas are shown | (a) Whole sq ft. (b) One decimal. | **(a)**. Totals are summed unrounded, then rounded once. |
| D4 | What `describe()`, Plan JSON and lint report | (a) Millimetres and m² as today. Add one additive key, `display_units`, on imperial plans. The existing `units: "mm"` and its schema `const` stay. Lint messages stay in mm. The Plan JSON round-trip law is shown on authored lengths. For compiler-derived values on the seam's lattice it is shown or stated as a limit. (b) Report plan units, which breaks the `units` contract. | **(a)** |
| D5 | Auto-fit scales for an imperial plan | (a) 1:48, 1:96, 1:192, printed as `1/4" = 1'-0"`. (b) The metric series. | **(a)** |
| D6 | Imperial literals in `units mm` plans | (a) Keep per-literal rounding, and the hint adds "or write `units imperial`". Consequence: the half-millimetre dimensions and `grid 50` snapping are fixed only in plans that opt in. (b) Round once at resolve in every plan. That moves every such plan's bytes, and a millimetre model still cannot keep sums exact. | **(a)** |
| D7 | A module whose `units` differs from its root | (a) Report it once, naming both, and the root's reading still applies. In practice, metric libraries are unusable under an imperial root. (b) Ignore it, as today. | **(a)**. Until now there was only one unit, so a module and its root could never disagree. |

## Consequences, if adopted as recommended

- Metric plans and every current example keep the same SVG, `describe()`, `lint()` and step counts.
  A byte-identity law test pins this. The one exception is the `E_PARSE` text for `units <other>`.
- An imperial plan's sums and shared edges are exact, so UF.13's drift cannot happen in it.
- The seam's lattice is 1/1024 of a sixteenth (owner-delegated ruling, 2026-12-25). On it a bare-sign
  `orient2d` is exact while `|dx · dy|` is at most 2³³ square sixteenths, a 147 m by 147 m reach, and
  73.6 m on points the compiler halves; past that it can read a point within about 10⁻⁸ mm of a line
  as on it. Whole sixteenths keep the full-range guarantee.
- The cost ceiling has been lifted by the owner (2026-12-25): the measured count puts the work above
  the 10–15 days of D0.
- Most of the cost, and most of the risk, is the constant seam. A missed constant is wrong by a
  factor of 1.5875. The static gate is the main guard, and the design note lists what is still open
  (§9).
- The spec gains about 90 UTF-16 units (measured, plus the generated `units` line). That fits under
  the 30,000 cap without touching the 150-unit reserve held for another card, but it competes with
  the other proposed syntax cards. No budget is raised.
- `archlang fmt` keeps imperial literals as written.
- Known gap: a bare-number length reached through a `let` is not caught until the evaluator tracks
  dimensions.
