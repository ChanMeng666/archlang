# Spec text that can go, to make room for two roof forms (RM9.429)

**Approved by the owner, 2026-12-23: items 1–11.** Items 12–14 are not approved here and stay in reserve; item 13 is cut C1 of [entrance steps](entrance-steps.md), approved for that card alone. The cap is not raised. Each cut is made in the pull request that adds the text it pays for.

Two cards need room in `spec.llm.md`: RM9.207 (sides and `verge`, [#1732](https://github.com/ChanMeng666/archlang/issues/1732)) and RM9.430 (a wall dormer, [#2067](https://github.com/ChanMeng666/archlang/issues/2067)). This note lists cuts and measures them. It changes no spec byte, and the cap stays `< 30,000`.

**Answer.** Items 1–6 are enough for RM9.207. Items 1–11 are enough for both cards. Items 12–14 are a reserve.

## What is needed

UTF-16 units of `renderLlmSpec()`, each edit applied to a throwaway copy of `scripts/gen-llm-spec.ts` at `main` `fa610fb5c`. Today: 29,983, so 16 can be added.

| New text on the `roof` line | Units | Source |
|---|---:|---|
| RM9.207, sides | +111 | [gable-sides-and-verge.md](gable-sides-and-verge.md#spec-bytes), measured again: same |
| RM9.207, `verge` | +37 | same |
| RM9.430, `dormer` | +131 | [rm9.78-combined-roofs.md](rm9.78-combined-roofs.md) §6, measured again: same |
| **Both cards** | **+279** | needs cuts of at least 263 |

## The cuts, lowest risk first

"Where" names the place that still states the fact: first in the spec itself, then in `docs/language-reference.md` (LR). Items 1–6 are G1–G6 of the RM9.207 note, unchanged and in its order.

| # | Line | Now | After | Units | Where the fact still stands |
|---:|---|---|---|---:|---|
| 1 | `roof` | "REFUSES, never approximates — an `arc` edge is E_ROOF_CURVED, …" | "An `arc` edge is E_ROOF_CURVED, …" | −30 | The two codes that follow. LR § Roof, "It refuses rather than approximating" |
| 2 | intro | "deterministic (same source → identical output) and self-correcting" | "deterministic and self-correcting" | −33 | The word "deterministic". LR introduction |
| 3 | `stair` | "A stair has that ONE entry; to swap ends, draw it …" | "To swap ends, draw it …" | −28 | The sentence before says where each `dir` is entered. LR § Vertical circulation |
| 4 | `zone` | "grouping, pure metadata: every statement inside resolves as if the wrapper were deleted" | "grouping, every statement inside resolves as if the wrapper were deleted" | −15 | The rest of the sentence. LR § Zones |
| 5 | `fence` | "NOT a thin wall: no thickness, no poché, hosts NO opening, …" | "no thickness, no poché, hosts NO opening, …" | −17 | The list itself. LR § Fence |
| 6 | `outdoor` | "NOT a room — absent from `rooms[]`, …" | "absent from `rooms[]`, …" | −13 | The list itself. LR § Outdoor, "It is not a room" |
| 7 | `level` | "ACCUMULATES heights (NOT level × height) up from ±0" | "ACCUMULATES heights up from ±0" | −21 | "ACCUMULATES heights". LR § Elevation, and why it accumulates |
| 8 | `place` | "caller's coords and id space, no namespace" | "caller's coords and id space" | −14 | The caller's id space means no namespace of its own. LR § Components |
| 9 | `elevator` | "elevator [id=…] at (x,y) size <W>x<H>  # a lift shaft" | "elevator [id=…] at (x,y) size <W>x<H>" | −16 | The keyword; the `stair` line says `elevator` joins storeys as one shaft. LR § Vertical circulation |
| 10 | `outdoor` | "`totals.outdoor_area_m2`, area by exact shoelace on the ring form." | "`totals.outdoor_area_m2`." | −41 | How the number is computed, not how to write a plan. LR § Outdoor, "Everything measured comes from the **shape**" |
| 11 | `strip` | "laid end to end: each room's offset is the running sum of the previous extents + gap, and the shared cross dimension is" | "laid end to end, `gap` apart; the shared cross dimension is" | −60 | "End to end, `gap` apart" is the running sum. LR § Strip |
| 12 | `dim` | "Endpoint ORDER + the offset sign choose which side it lands on (the offset runs along the LEFT normal of from→to), so a reversed pair …" | "It runs along the LEFT normal of from→to (negative: the right), so a reversed pair …" | −51 | The rule that decides the side stays, and so does the sign. LR § Dimension |
| 13 | `zone` | "Membership is DECLARED, never inferred from position." | (nothing) | −54 | The `{ … }` body and "every statement inside". LR § Zones, "Membership is declared, never inferred" |
| 14 | `paper` text | "warns `W_SCALE_OVERFLOW` (your scale is never silently overridden)" | "warns `W_SCALE_OVERFLOW`" | −42 | Implied by the warning. LR § When it does not fit |

**Why 12–14 come last.** Item 12 rewrites a rule authors often get wrong. Items 13 and 14 deny something a reader could assume, and the spec then only implies the answer.

## How far each item gets

| Approved | Cut | RM9.207 alone | Both cards |
|---|---:|---:|---:|
| 1–4 | 106 | sides only: 29,988 | |
| 1–5 | 123 | 30,008, over | |
| **1–6** | 136 | **29,995** | 30,126, over |
| 1–10 | 228 | 29,903 | 30,034, over |
| **1–11** | 288 | 29,843 | **29,974** |
| 1–12 | 339 | 29,792 | 29,923 |
| 1–14 | 435 | 29,696 | 29,827 |

- After 1–11 and both cards, 25 units can still be added. Naming the dormer's error code in the spec, " (E_ROOF_DORMER)", takes 16 of them (29,990).
- The per-edge `eave <mm>` of RM-D342 (+19 in its own note) would fit instead of that code, not beside it. Item 12 makes room for both.
- If the dormer landed before RM9.207, items 1–5 would carry it (29,991).

## Shorter wordings

Either card can be written shorter. The wording is settled with the implementing pull request; none of these is needed if 1–11 are approved.

| | Text | Units | What it loses |
|---|---|---:|---|
| Sides, as designed | "``, then for a side of a `ridge` `up\|down\|left\|right [pitch …] [eaves …] [ceiling …]` (`ceiling` = `flat`: level)``" | +111 | |
| Sides, shorter | "``, then per `ridge` side `up\|down\|left\|right [pitch …] [eaves …] [ceiling …]` (= `flat`: level)``" | +94 | "= `flat`" no longer names `ceiling` |
| Sides, as a list | "``, then per `ridge` side `up\|down\|left\|right` its own `pitch`/`eaves`/`ceiling` (= `flat`: level)``" | +96 | the order of the clauses |
| Dormer, as designed | "`` `dormer up\|down\|left\|right <from> <to> eaves <mm> pitch <deg> [ceiling <mm>]`: a wall dormer on that eave between two coordinates.``" | +131 | |
| Dormer, `<side>` (**recommended**) | "`` `dormer <side> <from> <to> eaves <mm> pitch <deg> [ceiling <mm>]`: a wall dormer on that eave between two coordinates.``" | +119 | nothing once the sides' words stand just before it |
| Dormer, shortest | the same without "on that eave" | +106 | which wall it stands on |

With `<side>`, both cards after 1–11 come to 29,962. Only the shortest dormer with the sides as a list fits on items 1–10 (29,994).

## What was checked

- Every row is a real render. The generator's own guards pass for each cut alone and for all fourteen together.
- After all fourteen, the set of `E_*`/`W_*` codes, every code span and every clause of the element and statement lines are the ones of today. Those are what `test/spec-forms.test.ts` and the drift guards read.
- No string literal in the repository's tests, scripts, tools and packages, and no regular expression in `test/`, pins a removed phrase (a scan of the text before and after).
- The cuts do not overlap those proposed in the open notes for RM9.421 (−66) and RM9.340 (−110). Each of those notes pays for its own text. All of them applied together render.
- With the CLI at `main`: storeys of 3600, 2600 and 2600 report elevations 0, 3600 and 6200 (item 7); two rooms of a `strip` with `gap 200` start at x 0 and 3200 (item 11); a reversed `dim` pair gives `W_DIM_INSIDE`, and a negative `offset` puts it back outside (item 12).
- **Not checked:** the test suites on a trimmed spec, which are CI's in the pull request that makes the cut; and whether a model writes worse plans without these phrases, which only a paid evaluation could show.

## Not proposed

- **"(else PARSE ERROR)"** on `door` (−19). `door on w1 at 10% width 800 wall w1` is refused with `Expected "thickness" but found "}"`, which does not say what is wrong. The spec is the only place that does.
- **"(screen/SVG convention — *not* math y-up)"** in rule 2. It repeats "+y goes DOWN", but it guards the mistake that turns a whole plan over.
- **"(deterministic — fix it, don't blindly retry)"** beside exit code 2. It comes from the CLI manifest, so cutting it changes more than the spec.
- **"no structural or retaining-capacity check"** on `retaining`. It is a limit of the product, stated on purpose.

## When each cut is made

1. Items 1–4 with the sides of RM9.207, and 5–6 with its `verge`.
2. Items 7–11 with the `dormer` of RM9.430.
3. Items 12–14 need a new decision, for example if the dormer's text grows or RM-D342's `eave` is scheduled.
