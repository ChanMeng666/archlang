# Draft ADR: feet and inches as a plan unit

- **Status:** Draft, **awaiting the owner**. Nothing here is decided. When the owner rules, this
  becomes `docs/adr/00NN-…` in the implementing PR. That PR drops the card and ruling ids and the
  private paths, because an ADR is public copy (`test/adr-public-copy.test.ts`).
- **Card:** RM9.8. Design: [`feet-and-inches.md`](feet-and-inches.md).
- **Would amend:** the reference's § Imperial input rule ("each literal rounds on its own"), and
  only for plans that write `units ft-in`. It adds to ADR 0022's number domain, but does not
  change it. ADR 0027's area basis is untouched.

## Context

Lengths are millimetres. An imperial literal is converted exactly, then rounded to a whole
millimetre on its own, so `12ft + 12ft` and `24ft` differ by 1 mm and a door on the shared edge is
refused. A hint names that near-miss (owner-delegated ruling, 2026-12-07), but the semantics were
left for this card. The drawing shows millimetres, including half-millimetre figures. US readers
have asked for feet-and-inches drawings and square-foot areas.

## Proposed decision

1. A plan setting, `units ft-in`, makes the plan's lengths whole sixteenths of an inch. Expressions,
   `let`, room datums and relational placement add exactly. Each resolved coordinate converts once
   to millimetres on the 0.001 mm lattice. Everything after that conversion, including
   `describe()`, `lint()` and Plan JSON, stays in millimetres.
2. The same setting displays dimensions in feet and inches to 1/16 in, room and total areas in
   square feet, an architectural scale series, and a two-unit scale bar.
3. A plan without the setting is unchanged, byte for byte.

## Decisions for the owner

Each has a recommendation; the owner may pick another option.

| # | Question | Options | Recommended |
|---|---|---|---|
| D1 | One setting for exact input and display, or two? | (a) `units ft-in` does both. (b) Keep RM3.4's separate display word. | **(a).** A feet display over rounded millimetres would print the drift. |
| D2 | What does a length with no imperial suffix mean in a ft-in plan? | (a) Refuse a length slot built only from bare literals, and refuse metric-suffix literals that are not whole sixteenths; both come with fixes. Accept the documented gap that `let T = 6` then `thickness T` passes. (b) Bare numbers are inches (CAD convention). This needs dimension tracking in the evaluator, so `3 * 2ft` stays 6 ft. (c) Bare numbers are millimetres, rounded to sixteenths, with a warning. | **(a).** It needs no new evaluator dimension machinery, and every authored value stays exact. |
| D3 | How are areas shown? | (a) Whole sq ft. (b) One decimal. | **(a)**, the usual US plan practice. Totals are summed unrounded, then rounded once. |
| D4 | Do lint messages quote ft-in in a ft-in plan? | (a) Not in the first step: messages keep millimetres, and `lint()` bytes depend only on the geometry. (b) Yes, which moves `lint()` text for these plans only. | **(a)**, with (b) as a later card if users ask for it. |
| D5 | Should auto-fit use imperial scales in a ft-in plan? | (a) Yes: 1:48, 1:96, 1:192, printed as `1/4" = 1'-0"`. (b) No: keep 1:50, 1:100, 1:200, 1:500. | **(a).** |
| D6 | What about imperial literals in `units mm` plans (UF.13's option 3)? | (a) Keep per-literal rounding, and have the existing hint add "or write `units ft-in`". (b) Round once at resolve in every plan. | **(a).** Nothing moves except that hint's text, and the exact behaviour is one line away. (b) moves every such plan's bytes and changes a documented rule. |

## Consequences, if adopted as recommended

- Metric plans, and every current example, keep the same SVG, `describe()`, `lint()` and step
  counts. A byte-identity law test pins this.
- A ft-in plan pays the conversion steps and nothing else.
- The spec gains about 81 UTF-16 units, measured. It fits under the 30,000-unit cap without
  touching the 150-unit reserve held for another card. It competes with two smaller syntax cards
  for the remaining room; no budget is raised.
- `archlang fmt` and Plan JSON keep ft-in plans lossless.
- Known gap: a bare-number length reached through a `let` is not caught until the evaluator tracks
  dimensions (AF10).
