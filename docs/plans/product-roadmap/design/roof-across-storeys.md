# A roof across storeys (RM9.199)

This note is in English for the reporter of [issue #1733](https://github.com/ChanMeng666/archlang/issues/1733), who raised the same gap in [issue #1370](https://github.com/ChanMeng666/archlang/issues/1370). Card RM9.199 (`../cards.md`), rulings RM-D188, RM-D189, RM-D284 and RM-D294. The 3D side is RM9.77; roofs that meet in a valley are RM9.78. A design note only: it changes no source byte. Baseline `main` `a02c8674e`; every `file:line` is that commit.

**Measured** means run on that baseline, or on a throwaway prototype of this design outside the repository. The prototype is evidence, not the implementation.

## Today

A roof with planes belongs to the storey that writes it. The clear-height reading takes only the linings of the room's own storey (`src/analyze/headroom.ts:183`), so an attic over a kneewall storey is `no-lining` (`:268`). The eaves cannot be written from the attic either: a height must be above 0 (`src/elements/roof.ts:445`).

## Recommendation

**(a) A roof declared on a lower storey is the ceiling surface of the storeys above it, with no new syntax.** The 0 m line, the warning and the closed ring all read that one carried surface.

| | (a) The roof carries up | (b) `eaves` below the floor |
|---|---|---|
| New syntax, spec bytes | none | a wider range for `eaves`, and spec text |
| What the author writes | the roof, once | the roof twice, with a second `eaves` worked out by hand for each storey |
| Measured on #1733's first plan | works as written | three refusals in turn: `wall main` is on another storey (`E_ROOF_WALL`, `roof.ts:177`); as a `polygon`, a negative `eaves` is `E_HEIGHT_RANGE` (`:445`) and a `ceiling` is `E_ROOF_CEILING` (`:292`) |
| When the roof changes | the attic follows | the two copies can disagree |
| Drawing | nothing new by default | a second eaves outline on the attic page |

## Which surface carries, and how far

**Offset.** The surface is lowered by `D`, the difference of the two storeys' `elevation`s. An elevation is the sum of the `height`s below (`src/ir.ts:664`), and a storey `height` is floor to floor. So `slab` does not enter `D`. It matters only for the lower storey's own cap, as today (`headroomCaps`, `headroom.ts:409`).

**Which storeys.** Every storey above the roof's, not only the next one. Measured: a 400 mm storey put between the two of #1733's first plan moves the line to 2082.52, which is 1551.70 + 400 / tan 37°.

**Missing elevations.** If any storey from the roof's up to the one below the room has no written `height` (its own or the plan's), the roof does not carry. The 3000 mm default (`src/datum.ts:61`) would be a guess about a real floor, and the clear height already refuses it (`default-storey-height`, `datum.ts:352`). The room stays `no-lining`. The resolved plan does not say today whether one storey's height was written (`_heightsAuthored` is about the whole plan, `ir.ts:644`), so it gains an internal per-storey flag.

**Which roofs.** Only `roof overhang`. It names the closed wall ring it covers (`_follows`, `roof.ts:731`), so its extent over the house is known. A `polygon` may be a canopy and names no ring; it does not carry in v1. The carried surface is cut to that ring's centreline box, because rooms are written on centrelines. The overhang strip therefore never covers a neighbouring room, and a wing's roof stops at its own ring.

**Lining or exterior plane.** Per roof:

1. If the declared lining rises above the floor (some `z` of it is above `D`), the lining carries.
2. Otherwise the exterior planes carry, and the room is marked `unlined`. That is convention C5 of [the clear-height design](sloped-ceilings.md#measurement-conventions) (the structural underside, flagged).

The second case is both of #1733's plans. Their linings stop at the `flat 2240` collar, below the attic floor at 2570, and say nothing about the attic. Prolonging the lining past its collar would put the line at 2084.40 and leave about 24 m², not the 33.2 m² of the card. An author who does have a parallel lining up there can say so today: give the lower storey `clear 2240` in place of `flat 2240`. Measured: the lower storey's bands are the same, and the attic then reads the lining (line at 2084.40).

**When the upper storey writes its own.** The search is per room: the room's own storey first, then the one below, and so on. The first storey with any roof outline over the room settles it.

- An own roof with a lining reads exactly as today.
- An own roof without planes, or planes without a lining, stays `no-lining`, as today. This is also the way to say "this storey stands up through the roof below".
- `clear` on the upper storey, written or derived, caps the carried surface. That is the attic's flat ceiling, with no new form.

**Several roofs.** Roofs whose rings do not overlap each cover their own rooms. Two carried surfaces over the same floor of one room are the existing `overlapping-ceilings` omission (`headroom.ts:274`): no figure, no line, no warning. Where another roof's outline crosses the strip outside a 0 m line, that line is a valley in a real house. It gives no warning and no fix until RM9.78. Measured on #1733's second plan, where a wing joins the main house at y 4400: an attic written 4400 to 11940 is warned on the free side (y 10398) and not on the wing's side (y 5942).

**Storeys of different outline.** The plan shares one origin, so position alone decides. A room only partly under the ring reports the rest as `uncovered_m2`, as today.

**Units placed on a level.** The reading works on resolved elements. A placed roof already has its planes and `_follows` transformed (`roof.ts:791`), and a placed room is in plan coordinates. Nothing is read from source there except the fix (below).

## What the corpus does

Measured: 2,081 distinct sources, being every `.arch` file and every inline `plan "…"` in the repository's `.ts` and `.md` files (fragments that only yield diagnostics included), each digested as all storeys' SVG, `describe()`, `lint()` and compile diagnostics. For the 19 with a pitch, also the `headroom` and `woflv` facts and the overlays' diagnostics.

- **No row moves.** #1733's two plans, added as controls, do move: the first in its facts only, the second also in default `lint()` (its ring warnings go).
- **The check can fail.** With the rule "the room's own storey first" taken out, exactly two corpus rows move, default output and facts: the same plan in `test/headroom-drawing.test.ts` and `test/woflv-table.test.ts`, whose upper storey writes its own roof.
- **One plan the sweep cannot read.** `UNDER(height)` in `test/describe-headroom.test.ts:341` is built from a template, and the rule does reach it: a full-size loft with no roof of its own, over a lined roof. Resolved by hand at heights 1900, 2200 and 2600, the loft gets bands and one new warning each (lines at x 1466.67, 1866.67 and 2400). That test asserts only the lower storey, so it stays green. PR 2 should add the loft's figures there.

**The law.** Default SVG, `describe()` and areas do not move for any plan: the carried surface is read only by the `headroom`/`woflv` facts, the overlays and `lint()`. `test/headroom-byte-identity.test.ts` holds that today, over its own rows. Each PR adds a law, `test/roof-storeys-byte-identity.test.ts`: `allStoreysDigestWithDiagnostics` (`test/helpers/byte-identity-digest.ts:101`) over every corpus plan, with the baseline from `main`'s `src/`. The planted fault above must turn it red. Default `lint()` does change for a user's plan that has this shape; that is the feature.

## The 0 m line

It is one more contour of the `headroom` overlay, on `A-CLNG-HGHT`, drawn only when asked (RM-D188, RM-D294).

- **Where.** Where a carried surface meets the floor, per room. An own lining starts at a height above 0 (`roof.ts:445`), so the line appears only on carried surfaces. `thresholds_mm` stays `[1000, 2000]`, since the bands do not change; the line is an entry of `lines` with `threshold_mm: 0`.
- **At a room edge.** Today a line must have covered floor on both sides. A correctly written attic ends at y 1552, 0.3 mm inside the true line at 1551.70, and would lose its line. So cover is read on the headroom side only, at the first whole millimetre inside. The line is drawn when the room reaches within 1 mm of it, and not where the room stops further in.
- **Rounding.** Drawn and reported at the true position (1551.70), like every other contour. Only the fix rounds.
- **Label and stroke.** "0.00 m" from the same formatter (`src/overlays/headroom.ts:183`), placed only on the room side. The line type is `continuous`: 1.00 m is `center` and 2.00 m is `hidden` (`:69`), and this line is a real edge of the space.
- **A lining under the roof.** The line is the lining's, or the exterior plane's on an `unlined` room, by the rule above. Never both.
- **Floor past the line.** Reported as `no_headroom_m2`, present only when above 0. It is never added to `under_1_m2`, and `floor_m2` stays the sum of the bands. On an `unlined` room the WoFlV counted area is withheld (`coverage`, `withheld_by: ["unlined"]`) while the bands stay (`src/analyze/woflv.ts:207`).

## The warning and its fix

`W_ROOM_PAST_ROOF`, one per room, when the room reaches more than 1 mm past a 0 m line. It sits in the enclosure family and reads the same carried record as the facts. The building context (`src/lint/context.ts:33`) hands it over per storey, as it already does for shafts.

**Rounding.** Into the room: up to a whole millimetre where the headroom is on the greater side, down on the other, after 1e-6 mm for float noise. On a plan with `grid`, to a multiple of it. Measured on `grid 50`: a room written 1552 is snapped back to 1550 and warned for ever; the fix gives 1600 to 5400 and is quiet.

**Sloping and turned lines.** Every carried plane is a rectangle (`roof.ts`, `planesOf`) and a placement turns only by quarters (`src/frame.ts:67`), so v1 lines run along x or y. An oblique line, once `edges` roofs carry, needs vertices rather than a rounded coordinate. Each moved vertex becomes the nearest whole-millimetre point with clear height 0 or more. Clear height is linear along the edge between two such points, so the whole edge is inside.

| Room | Fix |
|---|---|
| `at … size …`, numbers written | One edit set on both. The parser records `sizeSpan` (`src/ast.ts:353`) but no span for `at`; it gains one |
| `polygon` with every edge along x or y, if the result is one simple ring | Coordinates clamped to the line (measured: an L, and a U whose arms stay joined) |
| `polygon` with a slanted edge | None. Clamping would change the slant |
| The line would split the room, or the whole room is past it | None |
| Placed relative to another room, or others placed against it; a `strip`; a computed size; a `for` | None |
| Drawn by several placements | One edit when all agree, else none (`reconcileSharedFixes`, `src/lint.ts:256`) |
| `circle` or arc edges | Not judged in v1; a coverage skip names it |

Without a fix the warning still prints the coordinates of the line, so nobody has to work out 1552.

The slanted row is a trap, not a preference. The prototype accepted a fix when the clamped area equalled the clipped area. On a room slanting from (1000,0) to (0,7000) the two are equal by symmetry, and it offered (1000,1552) … (0,5448), a different wall line. The test must be on edge directions.

**Why lint is quiet afterwards.** The rounded edge is at most 1 mm (or one grid step) inside the line, so the room no longer passes it. One other rule does speak. When the attic repeats the lower closed ring, the fix leaves 23.25 m² inside the walls in no room, and `W_FLOOR_UNASSIGNED` then asks the author to grow the room back. So the strip between the ring and the 0 m line must count as assigned floor (`nonRoomCover`, `src/lint/rules/enclosure.ts:805`). Measured with that: fix, then lint, quiet.

## The ring closed by the roof

`W_EXTERIOR_RING_OPEN` (`enclosure.ts:1422`) pairs the free ends of the exterior walls. A pair is dropped when:

1. both ends point at **the same** 0 m line of one carried roof, within that line's length; and
2. each end's **drawn** end (half the wall's thickness past its last point) reaches the line, passes it, or stops at most `wallGapMm` short. That is 100 mm by default, the slit the neighbouring rule already allows (`:1253`).

Measured, with attic walls 2100 high so that the check reads them:

| Attic walls | Result |
|---|---|
| #1733 ex. 1, gables on the line | closed |
| The same, gables written full width `(0,0) (0,7000)` | closed |
| #1733 ex. 2 as posted: drawn end 48.3 mm short | closed |
| Ex. 2 with each end 51 mm shorter (99.3 mm short) | closed |
| Ex. 2 with each end 53 mm shorter (101.3 mm short) | **warns** |
| Gables 1 m short of the line | **warns** |
| Both gables missing, eaves walls only: each gap runs from one 0 m line to the other under the ridge | **warns** |
| Mono-pitch with its high side open | **warns** |

"Both ends on a 0 m line", as the card has it, would pass the missing gables: their ends do lie on lines, but on two different ones, with the roof 1468 mm up between them. Hence "the same line", and the direction.

Only the warning changes. `describe()` still says `no-closed-exterior-ring` and its areas stay the author's (RM-D294).

## By hand, and what the compiler says

`tan 37°` = 0.7535540501. The roof meets the floor at `outer face + (D − eaves) / tan(pitch)`.

| | #1733 ex. 1 | #1733 ex. 2 (main roof) | #1370 house with an attic | #1370 issue plan with an attic |
|---|---:|---:|---:|---:|
| `D` / `eaves` | 2570 / 1250 | 2570 / 1250 | 2550 / 1250 | 2750 / 900 |
| Outer faces | −200, 7200 | 4190, 12150 | −210, 7750 | −200, 7200 |
| **0 m lines** | 1551.70, 5448.30 | 5941.70, 10398.30 | 1515.16, 6024.84 | 2255.03, 4744.97 |
| Ridge above the attic floor | 1468.15 | 1679.15 | 1699.15 | 938.15 |
| 1 m lines | 2878.74, 4121.26 | 7268.74, 9071.26 | 2842.20, 4697.80 | none |
| Room between the lines, net m² | 33.24 | 43.66 as written | 38.68 | 21.40 |
| 1–2 m / under 1 m, m² | 10.69 / 22.56 | 19.97 / 23.68 | 15.92 / 22.76 | 0 / 21.40 |
| **Today**: facts | `no-lining` | `no-lining` | `no-lining` | `no-lining` |
| **Today**: ring warnings | 0 (its gables are 1500 high) | 2 | 2 | 2 |
| **Prototype** | every figure above; ring 0 | every figure above; ring 0; no 0 m line, the room stops 258 mm inside it | every figure above; ring 0 | every figure above; ring 0 |

The net area of ex. 1 leaves out its chimney. The #1370 house is built from the reporter's section: 37°, walls 0.42 m, 7.12 m between them, eaves 1250, and the roof about 1.3 m below the attic floor at the outer wall, which gives `D` ≈ 2550. Its length, 9000, is ours. The heights come from photographs (±5 cm, ±1°); 5 cm moves the line by 66 mm.

A room written at the lower storey's size in ex. 1 is warned once, and the fix gives `at (0,1552) size 9000x3896`, the reporter's own numbers.

**Where the card and the measurements differ:**

1. "The lining where there is one" does not give 33.2 m² in ex. 1; the exterior plane does.
2. Ex. 2's walls end 258.3 mm inside the 0 m line, where the roof is 194.6 mm up. "On the line within 1 mm" would not quiet it. Counting the drawn end leaves 48.3 mm.
3. "Fix, then lint is quiet" needs the `W_FLOOR_UNASSIGNED` change above.
4. 33.2 m² is the **net** area. `area_m2` of the same room is 35.06.
5. Ex. 1 never had the ring warning: walls under 2100 mm are left out of that check (`src/analyze/open-shell.ts:293`).

## The gables

The reporter would also like to write the gables full width and have them drawn only inside the 0 m line. The check accepts that writing. The drawing does not clip the walls: the default drawing would then follow a height, which RM-D188 rules out. With the overlay on, the 0.00 m line shows where the gable ends.

## Budgets, range, keys

- **Steps.** The carried record of a storey is built once, not per room: one step per 64 elements scanned on each storey below (the prototype's charge) plus one per roof kept, before anything is allocated. It runs on the reader's own meter, one per storey (`headroom.ts:425`), so no plan's compile budget moves. A room past the budget is `budget`, as today; the lint rules give a coverage skip.
- **Drawing.** Each 0 m line is one more line in the existing count (`MAX_HEADROOM_LINES`, `src/overlays/headroom.ts:60`) and label work (`:63`): at most two per gable for a rectangular room, more where a room's outline breaks the line. No new limit.
- **Range.** Every line is clipped to a patch, and every patch lies in its wall ring's box, so positions stay within `MODEL_RANGE_MM` (`src/num-format.ts:30`). Heights below the floor are used, never printed. The `out-of-range` omission (`headroom.ts:400`) still covers the areas.
- **Finding keys.** Each diagnostic carries its `level`, and the shared-fix census is keyed by file and span per storey (`src/lint.ts:231`). One imported attic placed on two storeys with different 0 m lines is therefore two findings, with no fix, since one edit cannot serve both.
- **Playground bytes.** An estimate from bundling `src/compile-path.ts` (minified, gzip). The whole prototype adds **1,092 B**. `main` has 609 B left on the embed path and 820 B on the compiler path, so **it does not fit as things stand.** The clear-height and WoFlV fact readers are on that path only because `describe()` imports them (`src/describe.ts:98`), and the playground never asks for `facts`. Without them `main` is 4,496 B smaller and this design adds 29 B. Hence PR 1. The lint rules are not on the path, and the overlay is already handed in (`src/compile-memo.ts:33`).
- **Spec bytes.** None. No sentence of `spec.llm.md` becomes false: its `roof` line says "`--overlay headroom` draws 1 m/2 m headroom lines", which still holds for a storey's own lining. The 0 m line goes into the language reference.

## Where it meets open work

- **Opening heads (RM9.76, PR #1838).** That rule compares an opening's head with the roofs of its own storey, so an attic's gable window is not judged. It already reads `_follows` the way this design does. Once both are merged, a small card can hand it the carried record. Until then it stays silent there, which is safe.
- **The ridge (PR #1823).** It draws a roof's ridge on the roof's own storey. This design does not repeat it on the attic page. Whichever merges second counts the 0 m lines among the lines a ridge and its labels avoid.
- **3D (RM9.77).** The core exports the carried record (roof, its storey, the storeys it covers, `D`). 3D reads that and works out no planes of its own.
- **Contradicting roofs on one ring (RM9.208).** Two roofs following one ring both carry and give `overlapping-ceilings`.

## Pull requests

1. **The fact readers leave the compiler chunk.** `describe()` of the package is unchanged; the playground's has no `facts` option. *Accept:* every digest law unmoved; `size:embed` falls, by about 4.5 kB on the estimate above; the size budgets are then re-taken by their own rule (RM-D83).
2. **The carried roof, the facts and the 0 m line.** *Accept:* the hand table above, for all four plans; unwritten `height`, own roof, own outline, `clear` cap, two storeys up, two roofs over one room; an imported attic placed turned and mirrored; the label on the room side; the overlay off is byte-identical; the corpus law with its planted fault; the record exported for RM9.77.
3. **`W_ROOM_PAST_ROOF` and its fix,** with the `W_FLOOR_UNASSIGNED` change. *Accept:* the fix table row by row, each fix applied and then linted quiet, including `grid 50` and the repeated closed ring; 0.70 mm past is quiet and 1.70 mm warns; the slanted room gets no fix.
4. **The ring closed by the roof.** *Accept:* the ring table row by row, including 51 and 53 mm. Planting "both ends on any 0 m line, whichever way they run" turns the missing-gables row red.

PR 1 comes first. 3 and 4 need 2 and not each other.

## Questions for the owner

1. **Approve (a), with no new syntax and no spec bytes?** Recommended: yes.
2. **When the lining stops below the attic floor, should the exterior planes carry, marked `unlined`?** The card says "the lining where there is one". Recommended: yes; it is the only reading that gives the reporter's figures, and the WoFlV area stays withheld.
3. **May the ring count as closed when a wall's drawn end stops up to `wallGapMm` (100 mm) short of the line?** Recommended: yes. RM-D294 sets 1 mm for the room fix only. With 1 mm here, the reporter's second plan keeps warning until its walls are lengthened.
4. **May `W_FLOOR_UNASSIGNED` treat floor past the 0 m line as assigned?** Recommended: yes; otherwise one warning's fix causes another.
5. **Leave gable walls drawn as written, not cut at the 0 m line?** Recommended: yes, RM-D188 as it stands. Cutting them would need a change to that rule.
6. **If PR 1 is not wanted, raise the embed and compiler path budgets?** Recommended: no raise; do PR 1.
