# Where an industrial sectional door goes when it opens (RM9.340)

This note is in English for the reporter of [issue #1980](https://github.com/ChanMeng666/archlang/issues/1980). Card RM9.340 (`../cards.md`), ruling RM-D367: one optional clause on the existing kind, a design note first. A design note only: it changes no source byte. Baseline `main` `138fa273e`; "prototype" is a throwaway patch of that commit, in no branch.

Please correct it against real doors, above all § What the words mean.

## Today, measured

The issue's garage: 5550 × 9000 outside, walls 240, door 3500 × 3500 in the gable.

| | Today |
|---|---|
| Plan | a dashed rectangle from y 240 to 1440: 1200 deep, the cap `PANEL_PROJECTION_MAX_MM` (`src/elements/door-panels.ts`). Without the cap it would be half the *width* |
| `door garage … lift standard` | `E_PARSE` "Unknown statement "lift"" |
| `describe()` | `kind: "garage"`, `width`, `head`. Nothing about the room above the door |
| `lint` | no warnings, with the flat outline and with `ridge y pitch 45 eaves 3000` |
| 3D | the panel stands closed; opened in the preview it rises straight up by its own height, through the roof here |

## The form

```text
door garage <placement> width <mm> [lift standard|high <mm>|vertical] [head <mm>]
```

```arch static
door garage id=gate at (2775,120) width 3500 wall shell lift standard head 3500
```

### What the words mean

| | The open panel | Rises above the head | Reaches into the room |
|---|---|---:|---:|
| `lift standard` | turns level at the head | 0 | `head` |
| `lift high <mm>` | goes up the wall by `<mm>`, the rest turns level | `<mm>` | `head` − `<mm>` |
| `lift vertical` | goes straight up the wall | `head` | 0 |

- **`high <mm>` is measured from the head of the opening** up to where the panel turns level. It must be more than 0 and less than `head`; at `head` the word is `vertical`.
- **The figures are the panel alone.** The track's curve, the springs and the motor need more, and that depends on the maker. The note states no allowance for them.
- `lift` is the trade's own word. ArchLang's lift for people is `elevator`, so the two do not meet.

**Rules:**

1. `lift` belongs to `garage` only. On another kind it is `E_DOOR_KIND_CLAUSE` with the fix that deletes it.
2. `standard` and `high` need a written `head`. The default head of 2100 is an assumption, and a measured drawing must not rest on one. `vertical` draws nothing overhead and needs none.
3. A missing `head`, or `high` outside 0 to `head`, is the new code **`E_DOOR_LIFT`**, at the clause.
4. `lift` is read as a clause only on the door's own line and never before `=` or `(`. **The prototype did not do this, and a plan with a component called `lift` stopped compiling.** The corpus has no such plan, so the byte-identity law would not have found it.

## The plan

With the clause, the dashed rectangle starts at the inner wall face, as wide as the door, and is as deep as the table says. No cap applies. `vertical` draws no rectangle; the closed panel and its two ticks stay. Prototype, on the example:

| | Rectangle, y | Depth |
|---|---|---:|
| no clause | 240 to 1440 | 1200 |
| `standard` | 240 to 3740 | 3500 |
| `high 1200` | 240 to 2540 | 2300 |
| `vertical` | none | 0 |

**When it meets the wall opposite, it is drawn to its full depth**, across that wall. Cutting it there would hide the one thing the reader needs to see. `measures()` and `bounds()` cover the full depth, so a very deep panel grows the page and stays inside the range checks.

**The rule on heights.** RM-D188 lets a height draw only opt-in clear-height lines, the ridge and schedule cells. Here a length in the plan comes from `head`. The clause is opt-in and no figure is printed, but it is still a new exception and needs the owner's word (question 1).

## `describe()`

A door with the clause gains one object; every other door keeps the fields it has.

```json
"lift": {
  "kind": "standard", "rises_mm": 0, "overhead_depth_mm": 3500,
  "clear_depth_mm": 8520, "headroom_mm": 525, "headroom_to": "roof", "unlined": true
}
```

- **`rises_mm`, `overhead_depth_mm`**: the table above.
- **`clear_depth_mm`**: from the inner face to the nearest wall face opposite, the least over the door's width. Here 8760 − 240 = 8520.
- **`headroom_mm`**: from the head to the lowest point of what is above, **over the whole area the panel takes** (door width × depth; for `vertical`, the line of the wall face). Under a roof that falls into the room, the low point is at the far end and not at the door, so "level with the jambs" is not enough.
- **`headroom_to`**: what was measured to, the first of these that the plan states:
  1. `ceiling`: a declared lining over that area;
  2. `roof`: the outer face of a pitched roof, with `unlined: true`, because rafters and build-up are not in the plan. The figure is then an upper limit, as in the `headroom` fact today;
  3. `clear`: the storey's clear height;
  4. `wall`: the host wall's height, when it or the storey's `height` is written.
- Otherwise `headroom_omitted: "no-height"`: no figure from the default 3000. An area only partly under a declared roof gives `"partly-covered"`.

**The door in the gable**, by hand, with `ridge y pitch 45 eaves 3000`. The jambs stand at x 1025 and 4525; the roof is 3000 + 1025 = 4025 high there and 5775 at the ridge.

| | mm |
|---|---:|
| Headroom at the jambs, to the roof's outer face | 4025 − 3500 = **525** |
| At the ridge | 5775 − 3500 = 2275 |
| At the jambs, less 240 of rafters and build-up measured square to the slope | 525 − 240 · √2 = 185.6 |

The reporter's 185 and 2275 are both right. The plan can state 525. It reaches 185 once the lining is in the plan, which today means `roof overhang … ceiling`. With the flat outline as written in the issue, the answer is 2275 with `headroom_to: "wall"`.

The head may stand above the eaves; nothing special is needed, because the height is read at the door and not at the eaves.

**Facts only, no lint rule.** A reader can compare `headroom_mm` with `rises_mm`, and `clear_depth_mm` with `overhead_depth_mm`. Here `high 1200` and `vertical` both fail against 525. A later advisory would take its allowance from the user; this note leaves its name and place open.

## 3D

- **The model stays closed**, as every door does (`door-pose-closed`), and so does the exported file.
- **The preview** opens it. Today one rigid panel moves up (`leafMotion`, `packages/archlang-3d/src/replay/leaves.ts`). With the clause the panel is built in sections that follow the path: up the wall, then level into the room.
- **Open, on the example:** `standard` lies level at z 3500 from y 240 to 3740. `high 1200` stands from z 3500 to 4700 and lies level there for 2300. `vertical` stands from 3500 to 7000, through a roof 5775 high, and the preview shows it so.
- One joint always falls where the panel turns, so an open panel has no tilted section. The sections are about 500 mm high, a drafting default written to the ledger.
- A `garage` door without the clause keeps its one panel and its motion.

## Counter-examples

| Written | Result |
|---|---|
| `door pocket … lift standard` | `E_DOOR_KIND_CLAUSE`, and the fix deletes `lift standard` |
| `door garage … lift standard`, no `head` | `E_DOOR_LIFT`: write the door's `head` |
| `… head 3500 lift high 3500` | `E_DOOR_LIFT`: that is `lift vertical` |
| `… head 3500 lift high 0` | `E_DOOR_LIFT`: that is `lift standard` |
| `lift high` and no number | `E_PARSE` |
| `lift(2000)` or `lift = 5` on the next line | the statement it is today |
| a door with a room on neither face, or on both | the side falls back as it does today for `garage` |

## Options dropped

- **A new kind** (`door sectional …`): the same symbol, and another arm in every switch over the kinds. Dropped by RM-D367.
- **No syntax, depth from a written `head`:** changes drawings people have, and cannot say `vertical`.
- **Facts and 3D only:** the lift must be written somewhere before either can know it.
- **`track` or `opens` as the word:** `track` already means the rail of a sliding door in this language's texts; `opens` reads like `open`, which is a fraction.
- **Cutting the projection at the wall opposite:** see § The plan.
- **An allowance built in** (for example 400 mm for the curve): a maker's figure presented as the language's.

## Spec bytes

Cap `< 30,000`, today 29,983 (`renderLlmSpec().length`): 16 free. Every figure is the rendered spec with the edit applied.

| New text on the `door` line | |
|---|---:|
| ` [lift standard\|high <mm>\|vertical]` | +35 |
| "hinge/swing/slide/open**/lift** REFUSES", "garage: **lift**" for "garage: none" | +5 |
| " `lift` (E_DOOR_LIFT): overhead depth `head` − `high`, `vertical` 0." | +68 |

| Cut | Why it can go | |
|---|---|---:|
| **D1** `furniture`: " (a WC is 400x700 on a N/S wall, 700x400 on E/W)" | an example of the rule just before it | −48 |
| **D2** rule 6: " (`furniture bed id=b1 …`)" | an example of the sentence it ends | −26 |
| **D3** `keep`: ", never solved" | "draws/moves nothing" follows | −14 |
| **D4** `strip`: "Pure sugar — " | "expands to absolute rooms" follows | −13 |
| **D5** `accTitle`: " OPTIONAL a11y name" → " a11y name" | the plan's settings around it are optional too | −9 |

After: 29,983 + 108 − 110 = **29,981**. No raise. The notes of this round share the 16 free units (RM9.207 takes 12), so this one takes none. D1 and D2 are the two cuts [roof-polygon-pitches.md](roof-polygon-pitches.md) kept in reserve for the owner. The other notes of this round do not use these five. Each cut is made in `scripts/gen-llm-spec.ts`.

## Playground bytes

`npm run size:embed` on the prototype, which has the grammar, the resolver, the drawing and two of the facts, and neither the headroom nor the fix:

| Path | `main` | Budget | Prototype |
|---|---:|---:|---:|
| embed | 335,423 | 336,000 | +321 |
| compiler | 350,970 | 351,000 | **+328**, 298 over |
| first use | 458,756 | 459,000 | +331, 87 over |

Allow 450 B for the finished PR 1. The compiler path has 30 B left, so **no syntax card fits**; the same question stands in the note for RM9.207, and one answer settles both. The headroom reader belongs with the lazily loaded fact readers, outside the compiler path.

## Byte identity

`test/door-lift-byte-identity.test.ts`: `allStoreysDigestWithDiagnostics` over every plan that writes no `lift` clause, baseline from `main`'s `src/` with the test's own digest body (pattern: `test/slide-both-byte-identity.test.ts`). Its rows include the component and the binding called `lift` from rule 4.

Already run on the prototype: 1,885 distinct sources, each hashed over the SVG, compile diagnostics, `describe()` with its optional facts, and `lint()`. Ten rows moved, all of them test sources with a deliberately malformed door. In each, the first difference is one word: `lift` in the `expected` list of that parse error. PR 1 re-states those rows with this reason. No drawing, fact or lint result of a valid plan moved.

3D: Mesh3D over the same corpus is unchanged, because only a door with the clause is built in sections.

## Pull requests

1. **Clause and plan** (1 day): grammar, `E_DOOR_LIFT`, `door-panels.ts`, `measures()` and `bounds()`, printer and `fmt`, Plan JSON, `describe()` with `rises_mm`, `overhead_depth_mm` and `clear_depth_mm`, the language reference, the law. *Accept:* the four rectangles above; every counter-example with its span; a mirrored and a turned `place`; a door to a room too shallow for the panel; the drawing gains no hand.
2. **Headroom** (0.5 to 1 day): the four sources and the two reasons for none. *Accept:* 525, 2275 with `wall`; a shed roof falling into the room, whose low point is at the far end; a lining; a storey `clear`; no written height.
3. **3D preview** (1 day, `packages/archlang-3d`): sections, path, the three open positions by coordinate; the closed model and the export of a door without the clause unchanged.

The reporter's PR is welcome for any of the three, in this order. We keep the spec text with its cuts, and the budget question.

## Questions for the owner

1. **May `lift` draw a depth taken from `head`?** Recommended: yes, as a named exception to RM-D188: opt-in, no figure printed, this rectangle only. Without it the clause can only be a fact.
2. **`lift standard | high <mm> | vertical`, with `high` measured from the head?** Recommended: yes.
3. **Must `head` be written for `standard` and `high`?** Recommended: yes. Otherwise a 3500 mm door without `head` is drawn 2100 deep and looks measured.
4. **At the wall opposite: draw the full depth and report `clear_depth_mm`?** Recommended: yes, with no lint rule for now.
5. **Cuts D1 to D5.** Recommended: approve.
6. **The compiler path** needs about 450 B for PR 1. Recommended: the one re-take asked for in the RM9.207 note.
