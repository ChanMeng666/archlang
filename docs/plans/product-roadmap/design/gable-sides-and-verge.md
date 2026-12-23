# A gable whose two sides differ, and a verge overhang (RM9.207)

This note is in English for the reporter of [issue #1732](https://github.com/ChanMeng666/archlang/issues/1732). Card RM9.207 (`../cards.md`). The spelling is settled by RM-D292 and RM-D295 ([rulings.md](../rulings.md#rm-d295)) and is not reopened here. This note adds the rules the spelling leaves open, the counter-examples, where the spec bytes come from, and the order of work. A design note only: it changes no source byte. Baseline `main` `138fa273e`; "prototype" is a throwaway patch of that commit, in no branch.

## Today, measured

The reporter's 9000 × 7000 room, wall 400 thick, with the four spellings available now:

| Roof | 1–2 m band | Planes |
|---|---:|---|
| `ridge x pitch 37 eaves 1250 ceiling 1340 flat 2240` | 15.06 m² (should be 7.53) | gable, ridge at y 3500, 4038.15 high; a lining slope on the north side too |
| `rise up …`, the same numbers | 7.53 m² | one shed plane |
| the issue's line (`verge 500 … up pitch 25 …`) | none | `E_PARSE` "Unknown statement "verge"", then "Expected "thickness"" |
| a side word alone (`… up eaves 2000`) | none | `E_PARSE` "Unknown statement "up"" |

`planesOf` (`src/elements/roof.ts:292`) holds one slope, one eaves height and one kneewall, and puts the ridge midway between the two faces. That is the only place in the core that assumes the sides are equal. The readers take each plane as it comes.

## The form

```text
roof overhang <mm> [verge <mm>] [wall <id>] ridge x|y pitch <deg> [eaves <mm>] [ceiling <mm> [slope <r>] [flat <mm>]]
     [up|down|left|right [pitch <deg>] [eaves <mm>] [ceiling <mm>]]…  [status <s>]
```

```arch static
roof overhang 400 verge 500 wall main ridge x pitch 37 eaves 1250 ceiling 1340 flat 2240 up pitch 25 eaves 2500 ceiling 2240
```

**Rules the ruling leaves open:**

1. **A side word names the side of the page**, as `rise` does, and at least one of its three clauses follows, in the order above. A clause not written keeps the common value. Side words are read by the roof's existing clause rule (`isClause`: on the roof's line, never before `=` or `(`), so `up`, `down` and `verge` stay free as names.
2. **Values are merged first and checked after.** `… ceiling 2240 flat 2240 down ceiling 1340` is legal, because only the merged sides count. The prototype checked the common pair first and refused it: the trap to test.
3. **The ridge is where the two planes meet.** With support faces `f0 < f1`, heights `e0`, `e1` and slopes `s0`, `s1`, it stands at `(e1 − e0 + s0·f0 + s1·f1) / (s0 + s1)`. When both sides are equal the code keeps today's `(f0 + f1) / 2`, so an equal roof stays equal to the last bit. It must fall strictly between the two outer wall faces; otherwise one side would have no plane over the room, and the roof is refused.
4. **`flat` is one height for both sides.** A second one would be a step in the ceiling, which no clause describes.
5. **`ceiling` equal to `flat` on one side** gives that side no slope, and the level patch runs to its inner wall face. On both sides it stays `E_ROOF_CEILING`, as today: that room has a flat ceiling, which is `level … clear`.
6. **Without `flat`**, the two linings meet on their own line, not under the ridge. In the example without `flat`, the ridge is at y 3346.55 and the lining's peak at y 3539.28, 3797.13 high.
7. **A side's lining follows that side's pitch**, unless the common `slope` is written, which then holds for both sides. There is no `slope` per side (RM-D295 names three clauses).
8. **A side `ceiling` needs a common one.** A lining on one side only has no edge to end at.
9. **The lining stays under the roof.** Each side is checked against its own plane at the inner face and at the end of its slope, and a peak without `flat` against both planes. Heights are linear between those points, so nothing else can cross.
10. **`verge`** moves only the two outline edges across the ridge. It moves no height and no wall face. It is more than 0, snaps to `grid` as `overhang` does, and may be smaller or larger than `overhang`.

**A premise that changed.** RM-D295 says `verge <mm>` and the `edges` word `verge` can never stand in one statement. Since RM9.313, `roof overhang` takes `edges`, so they could. The recommendation keeps the ruling's sentence true: `verge <mm>` is legal only with `ridge`. With `edges`, with `rise` and without planes it is refused. With `edges`, a number after `overhang` would be an overhang while RM-D342's future `eave <mm>` is a height, which invites a mistake. With `rise`, the high edge is neither eave nor gable, and nobody has asked.

**One new code, `E_ROOF_SIDE`**, at the word: a side not across the ridge (the message names the two that are), a side written twice, a side word after `rise` or `edges`, `verge` without `ridge`, and planes that do not meet between the walls. Wrong values keep their codes (`E_ROOF_PITCH`, `E_HEIGHT_RANGE`, `E_ROOF_CEILING`) at the side's own clause. A side word after `rise` or `edges` is `E_PARSE` "Unknown statement" today, which does not say what is wrong.

## By hand, and what the prototype gives

`tan 37°` = 0.7535541, `tan 25°` = 0.4663077; outer faces y −200 and 7200.

| | By hand | Prototype |
|---|---:|---:|
| Ridge, y | (1250 − 2500 + 0.4663077 · (−200) + 0.7535541 · 7200) / 1.2198618 = 3346.55 | 3346.5495 |
| From the south face | 3853.45 | 3853.45 |
| Ridge height | 1250 + 0.7535541 · 3853.45 = 4153.78 | 4153.78 |
| 2 m line, y | 6800 − 660 / 0.7535541 = 5924.15 | 5924.15 |
| 1–2 m band | 8.6 × 0.87585 = 7.53 m² | 7.53 m² |
| Outline | x −700 to 9700, y −600 to 7600 | the same |

The card's three acceptance numbers (7.53 m², 3.85 m, 4.15 m) hold.

**Readers that need no change** (run on the prototype):

- **Clear height, WoFlV, the overlay** read the patches as they are.
- **An attic above** (storey height 2570): one 0 m line, at y 5448.30 = 7200 − 1320 / 0.7535541, and none on the north side, where the roof is still 2593 mm up at the wall's centreline.
- **Opening heads:** the window and door in the north wall lose the two warnings the symmetric roof gives them, because the roof is higher there.
- **3D:** both planes, the boards (north fascia at 2325 mm, south at 967 mm) and the gable wall tops (to 4003.78 mm) follow with no line changed in `packages/archlang-3d`.
- **A placed file** turned and mirrored compiles. PR 1 checks its numbers.

## Counter-examples

| Written | Result |
|---|---|
| `ridge x … left eaves 2000` | `E_ROOF_SIDE`: with `ridge x` the sides are `up` and `down` |
| `ridge x … up eaves 2500 up pitch 25` | `E_ROOF_SIDE`: `up` twice |
| `rise up … up eaves 2000`, `edges … up eaves 2500` | `E_ROOF_SIDE` |
| `ridge x pitch 37 eaves 1250 up pitch 25 eaves 7000` | `E_ROOF_SIDE`: the planes would meet at y −342, outside the north wall |
| `… up` and nothing after it | `E_PARSE` naming the three clauses |
| `… eaves 1250 up ceiling 1340` | `E_ROOF_CEILING`: no common `ceiling` |
| `… ceiling 1340 flat 2240 up ceiling 2300` | `E_ROOF_CEILING` at the side: above `flat` |
| `overhang 400 verge 500` with `edges`, `rise` or nothing | `E_ROOF_SIDE` at `verge` |
| `… up pitch 37 eaves 1250 ceiling 1340`, the common values again | the same planes, bit for bit, as without it |
| `up = 5` or `verge(3)` on the next line | the statement it is today |

## Options dropped

- **`roof polygon` with a `ceiling`:** refused by RM-D295; the outline would no longer follow the walls.
- **Stating the ridge** (`ridge x at 3346`): a second source for a point the planes already fix, and the two could disagree.
- **Two pairs of numbers** (`pitch 37 25`): short, but nothing says which side is which, and a turned plan would swap them silently.
- **Side values on `edges`:** RM-D342 keeps a height per edge for later. When it lands, a law pins that `edges eave verge eave 2500 verge` and `ridge x … up eaves 2500` give the same planes. Until then only one spelling exists, so two answers are impossible.

## Spec bytes

Cap `< 30,000`, today 29,983 (`renderLlmSpec().length`): 16 free. Every figure is the rendered spec with the edit applied.

| New text on the `roof` line | |
|---|---:|
| Sides: "``, then for a side of a `ridge` `up\|down\|left\|right [pitch …] [eaves …] [ceiling …]` (`ceiling` = `flat`: level)``" | +111 |
| Verge: " [verge <mm>]" after `overhang <mm>`, and "; `verge`: past its ends" beside `ridge` | +37 |

| Cut | Why it is a duplicate | |
|---|---|---:|
| **G1** `roof`: "REFUSES, never approximates — " | the two `E_` codes after it say so | −30 |
| **G2** intro: " (same source → identical output)" | the meaning of the word before it, "deterministic" | −33 |
| **G3** `stair`: "A stair has that ONE entry; " | the sentence before it says where each `dir` is entered | −28 |
| **G4** `zone`: "pure metadata: " | "every statement inside resolves as if the wrapper were deleted" follows | −15 |
| **G5** `fence`: "NOT a thin wall: " | the list after it says each difference | −17 |
| **G6** `outdoor`: "NOT a room — " | the list after it says so | −13 |

- After PR 1 (sides, G1 to G4): 29,988. After PR 2 (`verge`, G5, G6): 29,995. No raise.
- No test pins the six phrases (searched in `test/`, `scripts/`, `skills/`). They change `spec.llm.md` and its copies by `gen:spec`, and nothing a plan prints.
- The other design notes of this round name other cuts, so any of them can land in any order.

## Playground bytes: this is what blocks the card

`npm run size:embed`, gzip bytes:

| Path | `main` | Budget | Free | Sides | Sides and `verge` |
|---|---:|---:|---:|---:|---:|
| embed | 335,423 | 336,000 | 577 | +486 | +632 |
| compiler | 350,970 | 351,000 | **30** | **+494** | **+639** |
| first use | 458,756 | 459,000 | 244 | +492 | +637 |

The prototype lacks the printer, the checks of rule 9 and the catalogue entry, so the real cost is higher; allow 700 and 900 B. The code cannot be lazy: the first render parses and resolves it. RM-D373 forbids a raise without the owner. The spec has room; this budget has not.

## Byte identity

`test/roof-sides-byte-identity.test.ts`: `allStoreysDigestWithDiagnostics` over every plan that writes neither a side word nor `verge`, baseline from `main`'s `src/` with the test's own digest body (pattern: `test/roof-planes-byte-identity.test.ts`). The rows include names that are now clause words (`let up = 1`, a component `verge`) and a statement on the line after a roof.

Already run on the prototype: 1,885 distinct sources (every `.arch` file, and the inline plans without a template expression in the repository's `.ts` and `.md` files), each hashed over the default page's SVG, compile diagnostics, `describe()` with the `headroom` and `woflv` facts, `lint()` and both overlays. No row moved. Two things to expect in PR 1: a malformed roof line's `expected` list gains the new words, as it did for `ridge` and `rise`, and is re-stated in that law with its reason; and the law is proved able to fail by dropping the "equal sides keep the midpoint" branch.

## Pull requests

1. **Sides** (1.5 days): grammar, `planesOf`, printer (`src/statement-print.ts:205`), cursor (`src/cursor.ts:174`), `E_ROOF_SIDE`, language reference, spec with G1 to G4, generated files. *Accept:* the hand table; every counter-example with its span; rule 6 by hand; `ridge y` with `left|right`; the common values repeated equal nothing written; swapping the common and side values under `mirror y` gives the mirrored planes; an attic above; `fmt` round-trips.
2. **`verge`** (0.5 day): the outline, spec with G5 and G6. *Accept:* the outline by hand; planes run to the new verge and no height moves; `verge` equal to `overhang` equals nothing written; 3D verge boards at the new edge; the refusals.
3. **3D pin** (0.5 day, in `packages/archlang-3d`, tests only): the example's planes, boards and wall tops as above.

PR 1 closes what the reporter ranked first. `transform` needs nothing: no side word is kept on the resolved roof.

## Questions for the owner

1. **The compiler path is about 700 B short for PR 1 and 900 B for both.** Recommended: approve one re-take of the compiler and first-use budgets (and of the embed budget if PR 2 needs it), as its own PR by the rule of RM-D165, for the syntax cards that wait, rather than one per card. Otherwise the card waits for a cut of that size.
2. **Is `verge <mm>` legal only with `ridge`?** Recommended: yes. It keeps RM-D295's sentence true now that `overhang` also takes `edges`; allowing it later breaks nothing.
3. **May `roof polygon … ridge` take side words too, for `pitch` and `eaves`?** RM-D295 names only `roof overhang`. Recommended: yes. It is the same clause, the prototype gives it with no extra code, and refusing it needs a rule and a sentence. `ceiling` stays refused there.
4. **Cuts G1 to G6.** Recommended: approve all six.
