# Draft ADR: feet and inches as a plan unit

- **Status:** Draft, **awaiting the owner**. Nothing here is decided. Once the owner rules, the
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
2. Millimetres cross only two seams. Compiler constants come in through one function, and
   `describe()`, Plan JSON, lint messages and the range check go out through one function. Two
   laws pin both seams. Through the seams, a metric plan is byte-identical. An imperial plan
   describes to the same millimetres as its metric twin, within 0.001 mm.
3. Literals keep a record of how they were written. The evaluator reads each literal by the
   root's unit. A metric plan keeps today's values, so nothing in it moves.
4. The same setting displays dimensions in feet and inches to 1/16 in, and areas in square feet.
   It also uses an architectural scale series and a two-unit scale bar.

## Decisions for the owner

Each has a recommendation. The owner may pick any option.

| # | Question | Options | Recommended |
|---|---|---|---|
| D0 | The cost | (a) Do the exact design, about 8–10 days against the card's 4. (b) Defer RM9.8 and keep today's literals and the hint. | **(a)**, if feet and inches stays on the roadmap as ruled. The card's own prohibition (never convert, round and store) rules out a cheaper design that would be exact. |
| D1 | The spelling | (a) `units imperial`. (b) `units ft-in`, which needs a new hyphenated lexer form; `in` is a keyword. | **(a)** |
| D2 | What a length with no imperial suffix means in an imperial plan | (a) Refuse a bare non-zero literal that is a whole length slot or a `+`/`-` operand of a length, and refuse a metric literal that is not a whole number of sixteenths. Both come with fixes. Accept the gap that a bare number reached through a `let` passes. (b) Bare numbers are inches, which needs dimension tracking in the evaluator. (c) Bare numbers are millimetres, rounded to sixteenths, with a warning. | **(a)** |
| D3 | How areas are shown | (a) Whole sq ft. (b) One decimal. | **(a)**. Totals are summed unrounded, then rounded once. |
| D4 | What `describe()`, Plan JSON and lint report | (a) Millimetres and m² as today. Add one additive key, `display_units`, on imperial plans. The existing `units: "mm"` and its schema `const` stay. Lint messages stay in mm. The Plan JSON round-trip law covers authored lengths only (compiler-derived values come back within 0.0005 mm). (b) Report plan units, which breaks the `units` contract. | **(a)** |
| D5 | Auto-fit scales for an imperial plan | (a) 1:48, 1:96, 1:192, printed as `1/4" = 1'-0"`. (b) The metric series. | **(a)** |
| D6 | Imperial literals in `units mm` plans | (a) Keep per-literal rounding, and the hint adds "or write `units imperial`". Consequence: the half-millimetre dimensions and `grid 50` snapping are fixed only in plans that opt in. (b) Round once at resolve in every plan. That moves every such plan's bytes, and a millimetre model still cannot keep sums exact. | **(a)** |
| D7 | A module whose `units` differs from its root | (a) Report it once, naming both. The root's reading still applies. (b) Ignore it, as today. | **(a)**. Until now only one unit existed, so the two could never disagree. |

## Consequences, if adopted as recommended

- Metric plans and every current example keep the same SVG, `describe()`, `lint()` and step counts.
  A byte-identity law test pins this. The one exception is the `E_PARSE` text for `units <other>`.
- An imperial plan's sums and shared edges are exact, so UF.13's drift cannot happen in it.
- Most of the cost, and most of the risk, is the constant seam. A missed constant is wrong by a
  factor of 1.5875. The twin law is the guard.
- The spec gains about 90 UTF-16 units (measured, plus the generated `units` line). That fits under
  the 30,000 cap without touching the 150-unit reserve held for another card, but it competes with
  the other proposed syntax cards. No budget is raised.
- `archlang fmt` keeps imperial literals as written.
- Known gap: a bare-number length reached through a `let` is not caught until the evaluator tracks
  dimensions.
