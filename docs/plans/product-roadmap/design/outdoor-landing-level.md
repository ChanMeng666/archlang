# An outdoor landing's own level between two flights (RM9.454)

**Status: design only, stops here.** No outside user has asked for a landing between two flights of outdoor steps, so by the card nothing is built. This note changes no source byte. Baseline: `main` `ae1bc40`; "prototype" is a throwaway patch of that commit, in no branch.

**If it is built: add no word.** The lower landing's level follows from the flight that ends on it. A new word is needed only for a low landing that no flight reaches, and nobody has asked for that either.

## Who asked

Searched on 2026-12-23: every issue, pull request, comment, review comment and discussion of this repository not written by the owner or a bot, for landing, Podest, platform, flight, terrace, stoop, Treppe, 台阶 and 平台; then [feedback.md](../feedback.md) and `feedback-social.json`.

| Source | What it says | A landing between two outdoor flights? |
|---|---|---|
| [Discussion #1587](https://github.com/ChanMeng666/archlang/discussions/1587), gerontec | One landing at ±0, one flight of two risers. His sketches include `risers 2 from 0 to -340` and `outdoor … level 0 steps west 2` | No. Shipped as [entrance steps](entrance-steps.md). The nearest request: both sketches write a level, but his landing is at the floor |
| [#2071](https://github.com/ChanMeng666/archlang/issues/2071), SunboX | "the landing of an outside stair really is at floor level" | No: at the floor |
| [#1370](https://github.com/ChanMeng666/archlang/issues/1370), SunboX | A canopy over the entrance landing | No |
| [#1980](https://github.com/ChanMeng666/archlang/issues/1980), gerontec | Where a sectional door's panel goes | No: no steps in it |
| [#362](https://github.com/ChanMeng666/archlang/issues/362), [#532](https://github.com/ChanMeng666/archlang/issues/532), [#1582](https://github.com/ChanMeng666/archlang/issues/1582), [#1583](https://github.com/ChanMeng666/archlang/pull/1583), [#1586](https://github.com/ChanMeng666/archlang/pull/1586) | Landings of a `stair` between storeys | No: another element |
| `feedback.md`, `feedback-social.json` | #1587 and indoor stairs | No |

The need was found by our own reviews of [#2190](https://github.com/ChanMeng666/archlang/pull/2190) and [#2200](https://github.com/ChanMeng666/archlang/pull/2200).

## The example, by hand

Ground at −850, two flights of 170 mm risers with a landing between them. It compiles and lints clean today.

```arch static
site { ground -850 }
outdoor id=upper paving at (-1320,990) size 1200x1500 steps down left risers 2 going 300 drop 340
outdoor id=lower paving at (-2820,990) size 1200x1500 steps down left risers 3 going 300 drop 510
```

Risers: 340 / 2 = 170 and 510 / 3 = 170. Going outward, to the left:

| Part | x | Level |
|---|---|---:|
| `upper`, the landing at the door | −1320 to −120 | 0 |
| its tread | −1620 to −1320 | −170 |
| **`lower`, the landing between** | −2820 to −1620 | **−340** |
| its tread 1 | −3120 to −2820 | −510 |
| its tread 2 | −3420 to −3120 | −680 |
| the ground | left of −3420 | −850 |

## How far it goes today

| Written | `describe()` on `lower` | 3D |
|---|---|---|
| `drop` on both, as above | `drop 510`, `riser 170`; no `foot_level`, no `foot_above_ground` | `lower` stands at 0, its foot at −510: 340 too high (ledger: `outdoor-steps-start-at-floor`) |
| no `drop` on `lower` | `drop_omitted: "start-unknown"` | laid flat |
| `lower` 100 mm away from the first foot, `drop 510` | `foot_level −510`, 340 above the ground: wrong, because it is taken at the floor | the same |

The plan is right in all three, since it prints no height. Only the facts and the 3D preview fall short.

## Without a new word

**Rule.** A landing lies at the foot of the flight that ends on it, when all of this holds:

1. the flight's **whole** outer edge lies on the landing, within the allowance that "touches" has today (half a `grid`, at least 1 mm);
2. that flight has a **written** `drop`, and its own start is known, at the floor or by this same rule;
3. every flight that touches the landing meets 1 and 2, and they agree within 1 mm;
4. at most eight flights touch it (this bounds the work), and they form no ring.

Otherwise the answer stays today's `start-unknown`. Steps that lead `up` onto a landing work the same way, with the sign turned.

The review of #2190 decided not to guess this level. The rule does not guess: it reads a written height and a flight that ends on the landing. Where that `drop` is missing, the flight may as well end on the ground, and nothing is derived.

**Measured on the prototype:**

| Case | `lower` |
|---|---|
| the example | `foot_level −850`, `foot_above_ground 0` |
| the same without `drop` on `lower` | `drop 510` from `ground`, `riser 170`, `foot_level −850` |
| no `ground`, `drop` on both | `foot_level −850` |
| a third flight in the chain | its level follows too |
| two flights end on it and agree | derived |
| they differ (340 and 300); a ring; contact at a corner; a landing narrower than the foot | as today |
| no `drop` on `upper` | as today: 850 on 2 risers warns with `W_STAIR_RISER_TOO_HIGH` |

**Out of its reach:** a low landing that no flight touches (row 3 above); a landing written with `steps up` to a terrace, which is still taken at the floor; and a storey whose own level the plan does not state. Row 3 has a remedy already: move the landing to the foot.

## With `drop`, `foot_level`, `site { ground }` and 3D

- **`drop`** keeps its meaning, the height of its own flight. Written on `lower` it wins; left out, it is the landing's level less the `ground`, if the ground lies lower.
- **`foot_level`** and `foot_above_ground` appear where they are missing today. No new key: the start is `foot_level + drop` for steps `down`, `foot_level − drop` for `up`.
- **`site { ground }` and `terrain`** never set a landing's level. They still give a missing `drop` and the check at the foot. `upper` keeps reporting its foot 510 above the ground, which is true, although it ends on a landing.
- **Riser rule:** a flight whose height becomes known is judged by `W_STAIR_RISER_TOO_HIGH`, so a chain without the second `drop` can now warn, rightly.
- **3D** reads that start instead of the storey's floor. By hand: `lower` −850 to −340, its treads −850 to −510 and −850 to −680, and no `outdoor-steps-start-at-floor` row. The 3D part was not prototyped. A lower deck **without** `steps` has no row that carries a level, so it would stay where 3D puts it today.

## Byte identity

- **The law:** a plan in which no flight ends on another surface with `steps` gives the same SVG, `describe()`, `lint()` and diagnostics. `test/outdoor-steps-byte-identity.test.ts` stays as it is. A second table is added, with digests from `main`: one flight; two flights apart; contact at a corner; a ring; two feet that differ.
- **Run on the prototype:** all 105 `.arch` files under `examples/` and `test/fixtures/` give equal digests (`allStoreysDigestWithDiagnostics`, old against new). None of them writes `steps`, so the second table is what tests the rule's edges.
- **What moves:** the facts, and possibly the riser warning, of a plan with such a chain. Its SVG does not: three variants of the example were compared. This is **not** the card's "a plan without the new word is byte-identical", because there is no new word to leave out. `steps` is unreleased (npm has 1.75.0), so until the next release no published output moves.
- Tests in `test/outdoor-steps-height.test.ts` and the 3D package that pin `start-unknown` for exactly this chain would have to be re-stated. That needs the coordinator's decision.

## Cost

`spec.llm.md` is 29,351 characters against a cap of 30,000, so 648 can be added (`renderLlmSpec().length`; the file is 29,648 bytes). Each row is a real render:

| Form | Text on the `outdoor` line | Characters | After |
|---|---|---:|---:|
| **No word** | nothing: the language reference explains it | **0** | 29,351 |
| No word, rule stated | "; a flight with a written `drop` sets the level of the landing it ends on" | +73 | 29,424 |
| `level` on the surface | ` [level <mm>]` and "`level`: the surface vs ±0, omitted: the floor." | +61 | 29,412 |
| `from` in the clause | ` [from <mm>]` and "`from`: level they start at vs ±0, omitted: the floor." | +67 | 29,418 |

Playground, `npm run size:embed` on the prototype (gzip bytes; it has all of the core part except the cap of eight):

| Path | `main` | Prototype | Budget |
|---|---:|---:|---:|
| embed | 314,751 | +237 | 320,000 |
| compiler | 349,984 | **+240**, 776 left | 351,000 |
| first use | 434,013 | +228 | 443,000 |

**Work:** one pass over the contacts that are found today, at most eight kept a landing, then one visit a landing. The most surfaces tried, 3,000, `describe()` once, before and after: a chain of 3,000 flights 80 and 77 ms; all on one spot 79 and 91 ms; all overlapping, where every foot meets every landing, 212 and 408 ms. The search is charged to the step meter today; the new visits would be charged too.

## Alternatives

| | Why not now |
|---|---|
| **`outdoor … level <mm>`** | The best word if one is ever needed: it also covers a low landing no flight reaches and a deck without `steps`, and gerontec sketched it. But it is a second place to state what the first `drop` already says, so the two can disagree, and `level` already opens a storey |
| `steps … from <mm>` | The same repetition, and nothing for a surface without steps |
| Two flights in one clause (`steps … then …`) | A second grammar for what two surfaces already draw; the landing between would have no id, label or area |
| Level from `ground` or `terrain` | A landing between two flights is by definition not on the ground |
| Leave it as it is | What the card says while nobody asks. The answer today is incomplete but honest: it says that the start is unknown |

## If it is built

Times are for an agent session, without CI and review.

1. **Core** (about 1 hour): the rule in `src/steps-height.ts`, walked without recursion so that a long chain cannot overflow the stack; the language reference; `docs/analysis.md`; CHANGELOG; the second table. *Accept:* the levels above by hand, on four sides, mirrored and turned; every "as today" row; hints that lead to no second warning.
2. **3D** (1 to 1.5 hours, `packages/archlang-3d`): the start in the adapter and in every reader of `mesh/steps.ts` (`mesh/build.ts`, `steps-place.ts`, `terrain.ts`). *Accept:* the boxes above by hand; a plan without a chain unchanged.
3. **`level <mm>`** (about 1.5 hours, both packages): only when someone brings a plan the rule cannot read.

## Question

**Build steps 1 and 2 before the next release, or wait for a user?** Recommended: wait, as the card says. The one argument for doing it now is that no published output would move; later, a published `start-unknown` turns into a number, which is an addition and needs only a CHANGELOG line.
