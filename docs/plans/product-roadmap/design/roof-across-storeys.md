# A roof across storeys (RM9.199)

This note is in English for the reporter of [issue #1733](https://github.com/ChanMeng666/archlang/issues/1733), who raised the same gap in [issue #1370](https://github.com/ChanMeng666/archlang/issues/1370). Card RM9.199 (`../cards.md`), rulings RM-D188, RM-D189, RM-D242, RM-D284 and RM-D294. The 3D side is RM9.77; roofs that meet in a valley are RM9.78. A design note only: it changes no source byte. Baseline `main` `a02c8674e`; every `file:line` is that commit.

**Measured** means run on that baseline, or on a throwaway prototype of this design outside the repository. The prototype is evidence, not the implementation.

## Today

A roof with planes belongs to the storey that writes it. The clear-height reading takes only the linings of the room's own storey (`src/analyze/headroom.ts:183`), so an attic over a kneewall storey is `no-lining` (`:268`). The eaves cannot be written from the attic either: a height must be above 0 (`src/elements/roof.ts:285`).

## Recommendation

**(a) A roof declared on a lower storey is the ceiling surface of the storeys above it, with no new syntax.** The 0 m line, the warning and the closed ring all read that one carried surface.

| | (a) The roof carries up | (b) `eaves` below the floor |
|---|---|---|
| New syntax, spec bytes | none | a wider range for `eaves`, and spec text |
| What the author writes | the roof, once | the roof twice, with a second `eaves` worked out by hand for each storey |
| Measured on #1733's first plan | works as written | three refusals in turn: `wall main` is on another storey (`E_ROOF_WALL`, `roof.ts:177`); as a `polygon`, a negative `eaves` is `E_HEIGHT_RANGE` (`:285`) and a `ceiling` is `E_ROOF_CEILING` (`:292`) |
| When the roof changes | the attic follows | the two copies can disagree |
| Drawing | nothing new by default | a second eaves outline on the attic page |

## Which surface carries, and how far

**Offset.** The surface is lowered by `D`, the difference of the two storeys' `elevation`s. An elevation is the sum of the `height`s below (`src/ir.ts:664`), and a storey `height` is floor to floor, so `slab` does not enter `D`. It matters only for the lower storey's own cap, as today (`headroomCaps`, `headroom.ts:409`).

**Which storeys.** Every storey above the roof's, not only the next. Measured: a 400 mm storey put between the two of #1733's first plan moves the line to 2082.52, which is 1551.70 + 400 / tan 37°. A storey whose floor is above the ridge has no carried surface and stays `no-lining`.

**Missing elevations.** If any storey from the roof's up to the one below the room has no accepted, written `height` (its own or the plan's), the roof does not carry. The 3000 mm default (`src/datum.ts:61`) would be a guess about a real floor, and the clear height already refuses it (`default-storey-height`, `datum.ts:352`). The resolver knows the answer (`heightWritten`, `ir.ts:1305`), but the resolved plan keeps it only when the plan writes a `slab` or `clear` (`datum.ts:358`). It gains an internal flag taken from `heightWritten`.

**Which roofs.** Only `roof overhang`. It names the closed wall ring it covers (`_follows`, `roof.ts:731`). A `polygon` may be a canopy and names no ring; it does not carry in v1. The carried surface covers exactly that ring's centreline box, because rooms are written on centrelines. An exterior plane is cut back to the box. A lining, which stops at the inner wall faces, is **prolonged** to it, so its 0 m line also runs from gable centreline to gable centreline.

**Lining or exterior plane.** Per roof:

1. If the declared lining rises above the floor (some `z` of it is above `D`), the lining carries.
2. Otherwise the exterior planes carry, and the room is marked `unlined`.

The second case is both of #1733's plans: their linings stop at the `flat 2240` collar, below the attic floor at 2570. The exterior plane is the roof's **outer** surface. Nobody has declared how thick the roof is, so what it gives is an upper limit. In ex. 1 it stands 401 mm above the lining at the inner wall face (1551 against 1150). With a lining parallel to the one below:

| Ex. 1 | Exterior plane | Parallel lining |
|---|---:|---:|
| 0 m line, y | 1551.70 | 2084.40 |
| 1 m line, y | 2878.74 | 3411.45 |
| 1–2 m band | 10.69 m² | 1.52 m² |

So on an `unlined` room **the overlay draws the 0 m line only**, which RM-D294 allows for the roof. RM-D188 allows the 1 m and 2 m lines from finished surfaces, and there is none here. The room gets one `W_HEADROOM_NOT_DRAWN` naming the missing lining. The WoFlV table prints its row without bands; a storey whose every room is `unlined` prints no table, as a storey without a lining does today (neither run). The facts keep the bands and the 1 m and 2 m positions, flagged `unlined`. An author whose lining does run on up there can say so today, with `clear 2240` on the lower storey in place of `flat 2240`. Measured: the lower storey's bands are unchanged and the attic reads the right-hand column. In ex. 1 this adds one `W_CLEAR_HEIGHT_MISMATCH`, because 2570 − 220 is 2350.

**When the upper storey has its own roof.** The search is per room: its own storey first, then the one below, and so on. The first storey with a roof over the room settles it. On every storey an `overhang` roof counts by its **wall ring**, never its eaves outline, and a `polygon` counts only when it covers the whole room, by itself or together with others of its storey. So a neighbour's eaves or a canopy over one corner changes nothing. Measured: an annex beside ex. 1 whose eaves reach 600 mm into the attic leaves the attic's bands, lines and warning as they were.

- An own roof with a lining reads exactly as today. If its ring covers only part of the room, the rest stays `uncovered_m2`, as today; a lower roof does not fill it in. `uncovered_reason` has one value today (`headroom.ts:93`); a room with both `no-lining` and `roof-junction` floor needs it to hold two.
- An own roof without planes, or planes without a lining, stays `no-lining`, as today. This is the way to say "this storey stands up through the roof below", and the new warning's hint names it.
- `clear` on the upper storey, written or derived, caps the carried surface: the attic's flat ceiling, with no new form.

**Several roofs.** Two carried surfaces over the same floor of one room are the existing `overlapping-ceilings` omission (`headroom.ts:274`): no figure, no line, no warning.

**A valley.** Where another roof of the same storey stands against the eaves edge of this one, the space past the 0 m line may be open into it. In #1733's second plan the wing's roof stands up to 1075 mm above the attic floor there. The stretch of the edge that the other roof covers gets no line, no `no_headroom_m2`, no warning and no assigned strip; its floor is `uncovered_m2` with the reason `roof-junction`, until RM9.78. The rest of the edge reads as usual. The other roof counts when:

- it rises above `D` somewhere, or has no planes to tell. A lean-to porch topping out below the attic floor changes nothing;
- its outer wall faces reach this roof's outer eaves face, within 1 mm; and
- it covers more than 1 mm of the edge, its wall centrelines measured against this ring's. A neighbour at the gable end covers none. The stretch then runs to its outer faces.

A `roof polygon` counts by its outline, since it names no ring. Measured on ex. 2 with the attic written from y 4400 to 11940: the wing covers x 5690 to 11500, so 8.96 m² is not measured. The line at 5941.70 is drawn from x 0 to 5690 and the one at 10398.30 in full, with 26.50 m² without headroom. There is one warning for both sides and no fix, because the fix would also cut floor in the valley. With the wing written as a polygon, the line stops at x 5340, its outline.

**Units placed on a level.** The reading works on resolved elements. A placed roof already has its planes and `_follows` transformed (`roof.ts:791`), and a placed room is in plan coordinates.

## What the corpus does

Measured: 2,081 distinct sources, being every `.arch` file and every inline `plan "…"` in the repository's `.ts` and `.md` files (fragments that only yield diagnostics included), each digested as all storeys' SVG, `describe()`, `lint()` and compile diagnostics. For the 19 with a pitch, also the `headroom` and `woflv` facts and the overlays' diagnostics.

- **No row moves.** #1733's two plans, added as controls, do: the first in its facts only, the second also in default `lint()` (its ring warnings go).
- **The check can fail.** With the rule "own storey first" taken out, exactly two corpus rows move, default output and facts: the same plan in `test/headroom-drawing.test.ts` and `test/woflv-table.test.ts`, whose upper storey writes its own roof.
- **One plan the sweep cannot read.** `UNDER(height)` in `test/describe-headroom.test.ts:341` is built from a template, and the rule does reach it: a full-size loft with no roof of its own, over a lined roof. Resolved by hand at heights 1900, 2200 and 2600, the loft gets bands and one new warning each (lines at x 1466.67, 1866.67 and 2400). That test asserts only the lower storey, so it stays green; PR 1 adds the loft's figures there.

**The law.** Default SVG, `describe()` and areas do not move for any plan: only the `headroom`/`woflv` facts, the overlays and `lint()` read the carried surface. `test/headroom-byte-identity.test.ts` holds that today, over its own rows. Each PR adds to `test/roof-storeys-byte-identity.test.ts`: `allStoreysDigestWithDiagnostics` (`test/helpers/byte-identity-digest.ts:101`) over every corpus plan, with the baseline from `main`'s `src/`. The planted fault above must turn it red. Default `lint()` does change for a user's plan of this shape; that is the feature.

## The 0 m line

It is one more contour of the `headroom` overlay, on `A-CLNG-HGHT`, drawn only when asked (RM-D188, RM-D294).

- **Where.** Where a carried surface meets the floor, per room. `thresholds_mm` stays `[1000, 2000]`, since the bands do not change; the line is an entry of `lines` with `threshold_mm: 0`.
- **At a room edge.** Today a line must have covered floor on both sides. A correctly written attic ends at y 1552, 0.3 mm inside the true line at 1551.70, and would lose its line. So cover is read on the headroom side only, at the first whole millimetre inside. The line is drawn when the room reaches within 1 mm of it, and not where the room stops further in.
- **Rounding.** Drawn and reported at the true position (1551.70), like every other contour. Only the fix rounds.
- **Label and stroke.** "0.00 m" from the same formatter (`src/overlays/headroom.ts:183`), placed only on the room side. The line type is `continuous`: 1.00 m is `center` and 2.00 m is `hidden` (`:69`), and this line is a real edge of the space.
- **Floor past the line.** Reported as `no_headroom_m2`, present only when above 0. It is never added to `under_1_m2`, and `floor_m2` stays the sum of the bands. On an `unlined` room the WoFlV counted area is withheld (`coverage`, `withheld_by: ["unlined"]`, `src/analyze/woflv.ts:207`).
- **Nothing undrawn in silence (RM-D242).** A round room, or one past the budget, is named by `W_HEADROOM_NOT_DRAWN` only when a lining on its own storey reaches it (`overlays/headroom.ts:124`), and the WoFlV table picks its storeys the same way (`woflv-table.ts:126`). Measured: a round attic room under a carried roof gets no line and no warning. Both must read the carried record.

## The warning and its fix

`W_ROOM_PAST_ROOF`, one per room, when the room covers floor of that roof more than 1 mm past a 0 m line, valleys left out. It sits in the enclosure family and reads the same carried record as the facts, handed over per storey by the building context (`src/lint/context.ts:33`).

**Rounding.** Into the room: up to a whole millimetre where the headroom is on the greater side, down on the other, after 1e-6 mm for float noise. On a plan with `grid`, to a multiple of it. Measured on `grid 50`: a room written 1552 is snapped back to 1550 and warned for ever; the fix gives 1600 to 5400 and is quiet.

**Sloping and turned lines.** Every carried plane is a rectangle (`planesOf`, `roof.ts:254`) and a placement turns only by quarters (`src/frame.ts:67`), so v1 lines run along x or y. An oblique line, once `edges` roofs carry, needs vertices rather than a rounded coordinate. Each moved vertex becomes the nearest whole-millimetre point with clear height 0 or more. Clear height is linear along the edge between two such points, so the whole edge is inside.

**When in doubt, no fix.** It is offered only when all the floor it removes lies in that roof's strip past the line, beyond the rounding itself.

| Room | Fix |
|---|---|
| `at … size …`, numbers written | One edit set on both. The parser records the room's `sizeSpan` (`src/ast.ts:398`) but no span for `at`; it gains one |
| `polygon` with every edge along x or y, if the result is one simple ring | Coordinates clamped to the line (measured: an L, and a U whose arms stay joined) |
| `polygon` with a slanted edge | None: clamping would change the slant. Comparing areas is not enough; a room slanting from (1000,0) to (0,7000) has equal areas by symmetry |
| The line would split the room, or the whole room is past it | None |
| The room runs on past the roof's ring, so the edge to move also bounds floor this roof does not cover | None (measured: a 12000 wide room over a 9000 ring) |
| A door, window, opening, stair or furniture stands in the strip to be removed or on its edge, side walls included, or furniture is placed `in` the room | None: the door would lose its room, the furniture its floor (measured for a door; the rest not run) |
| Any other statement takes its position from the room: a room placed against it, an opening `from <room>.<edge>`, `corner <room>.<edge>` or `on <room>.<edge>` (`ast.ts:436`), `walls from rooms` (`:1303`) | None (not run) |
| The room itself is placed against another, or is in a `strip`, a computed size or a `for` | None (not run) |
| The room left would be under 700 mm wide, the default clear path (`minPathClearWidthMm`) | None: `UNDER(2600)` would leave 200 mm (not run) |
| Drawn by a `place`, from an imported file, or more than once on any storey | None: one edit cannot serve every copy, and `arch fix` does not edit imported files (`src/fix-apply.ts:211`) (not run) |
| `circle` or arc edges | Not judged in v1; a coverage skip names it |

Without a fix the warning still prints the line's coordinates, so nobody has to work out 1552.

**Why lint is quiet afterwards.** The new edge is at most 1 mm (or one grid step) inside the line. When the attic repeats the lower closed ring, though, the fix leaves 23.25 m² inside the walls in no room, and `W_FLOOR_UNASSIGNED` would ask the author to grow the room back. So the strip past a 0 m line must count as assigned floor (`nonRoomCover`, `src/lint/rules/enclosure.ts:805`). Measured with that: fix, then lint, quiet. The refusals above are there so that the fix causes no new finding.

## The ring closed by the roof

`W_EXTERIOR_RING_OPEN` (`enclosure.ts:1422`) pairs the free ends of the exterior walls. The roof is read as a piece of shell:

1. A free end **reaches** a 0 m line when both hold. Along the line, it lies within the line's extent, widened at each end by half the thickness of the lower storey's wall. Across it, it lies past the line, or inside it by no more than half its own wall's thickness (the drawn cap) plus 100 mm.
2. Each end that stops inside is **carried on** to the line. An end past the line also counts where its wall crosses the line, so a return along the eaves does not hide the gable. Then the line between the outermost of these counts as wall, less the stretches that open-air ground covers.
3. Gaps between such ends are dropped only if the exterior walls and those pieces together leave **no room out** (`roomsLeftOut`, `src/analyze/open-shell.ts`, the reading the rule already uses). When a gable has a hole, try the same test with the reported holes between facing straight ends bridged across the eaves (RM9.624). Keep every hole warning. Drop only pairs on a continuous stretch of one roof line, and only if the bridges leave the gables at the eaves whole and no room out. An open high side parallel to the eaves is not a gable hole. A slit reported by `W_WALL_END_SHORT` is never bridged. With the storey closed, a gap between two ends of a cross wall goes too when both ends lie strictly inside the shared edge of two rectangular rooms and no open-air ground lies on that wall's line or within 100 mm of its faces. Ground further along the line does not count (RM9.332) where one room on each side covers the whole gap and both walls' caps, every piece of ground on the line breaks a roof line and lies outside the ring step 2 closes, and each other free end on the line meets a roof or is inside in the same way.

Step 3 is for the whole storey, so an open annex also keeps the warnings that a sound attic beside it has today (measured: gables with returns go from 2 warnings to 0 alone, and keep them beside an open annex).

**The 100 mm is the rule's own constant.** It is not `wallGapMm`, which has the same value and the opposite job: `W_WALL_END_SHORT` *reports* every slit between two walls up to that figure (`enclosure.ts:1291`). Here the line is computed from an eaves height and a pitch, and is only as good as they are. The reporter gives his as ±5 cm and ±1°. On these plans that moves the line by 66 mm and 65 mm: 131 mm at the plain worst, 93 mm as independent errors (root sum of squares), so 100. At 37° the roof is then at most 75 mm above the floor at the wall's end. A project that changes `wallGapMm` changes nothing here.

Measured, with attic walls 2100 high so that the check reads them:

| Attic walls | Ring |
|---|---|
| #1733 ex. 1, gables on the line | closed |
| Gables written full width `(0,0) (0,7000)`; or one so and one on the line | closed |
| Gables with short returns along the line, `(600,1552) (0,1552) (0,5448) (600,5448)` | closed |
| Three exterior gables over two rooms | closed |
| 200 mm gables flush with the outer face of the 400 mm wall below (centrelines x −100 and 9100) | closed |
| 100 mm gables ending 140 mm inside the line | closed; at 151 mm, **warns** |
| A lined attic, gables on the lining's line (2085 to 4915) | closed |
| #1733 ex. 2 as posted: drawn end 48.3 mm inside | closed |
| Ex. 2 with each end 51 mm shorter (99.3 mm) | closed |
| Ex. 2 with each end 53 mm shorter (101.3 mm) | **warns** |
| Gables 1 m short of the line | **warns** |
| Gables on the line, the room still written 7000 deep | **warns** twice, until the room is cut |
| Ex. 2 with the attic written from y 4400 | **warns** twice: the room runs past the walls |
| Ex. 1 with an annex, x 9000 to 12000, outside the roof and open to the south | **warns**, as today |
| Two rooms, a gable and a cross wall, the far gable missing | **warns** |
| Both gables missing, eaves walls only | **warns** |
| A 900 mm hole in one gable | **warns** once, for the hole |
| Mono-pitch with its high side open | **warns** |

Part of ex. 2's south line is a valley. The whole line still counts here, because the question is whether the written walls meet the declared roof, and the card asks for this plan to be quiet. The facts make no claim about the floor beyond it.

Only the warning changes. `describe()` still says `no-closed-exterior-ring` and its areas stay the author's (RM-D294).

## By hand, and what the compiler says

`tan 37°` = 0.7535540501. The roof meets the floor at `outer face + (D − eaves) / tan(pitch)`.

| | #1733 ex. 1 | #1733 ex. 2 (main roof) | #1370 house with an attic | #1370 issue plan with an attic |
|---|---:|---:|---:|---:|
| `D` / `eaves` | 2570 / 1250 | 2570 / 1250 | 2570 / 1250 | 2750 / 900 |
| Outer faces | −200, 7200 | 4190, 12150 | −210, 7750 | −200, 7200 |
| **0 m lines** | 1551.70, 5448.30 | 5941.70, 10398.30 | 1541.70, 5998.30 | 2255.03, 4744.97 |
| Ridge above the attic floor | 1468.15 | 1679.15 | 1679.15 | 938.15 |
| 1 m lines (facts only, `unlined`) | 2878.74, 4121.26 | 7268.74, 9071.26 | 2868.74, 4671.26 | none |
| Room between the lines, net m² | 33.24 | 43.66 as written | 38.23 | 21.40 |
| 1–2 m / under 1 m, m² | 10.69 / 22.37 | 19.97 / 23.68 | 15.47 / 22.77 | 0 / 21.40 |
| **Today**: facts | `no-lining` | `no-lining` | `no-lining` | `no-lining` |
| **Today**: ring warnings | 0 (its gables are 1500 high) | 2 | 2 | 2 |
| **Prototype** | every figure above; ring 0 | every figure above; ring 0 | every figure above; ring 0 | every figure above; ring 0 |

Since RM9.475 the attic of ex. 2 also reads the wing's roof where it runs into the main one: its bands are 20.42 / 23.24 m², not 19.97 / 23.68. The wing is over 1 m on 415.14 mm of width for 1068.74 mm, which is 0.44 m². The table keeps the figures of the main roof alone. Since RM9.485 `W_ROOM_PAST_ROOF` and `W_FLOOR_UNASSIGNED` read the wing's roof there as well, so the stretch is no valley to them; a wing that does not run in still is.

The net area of ex. 1 leaves out its chimney. The #1370 house is built from the reporter's section: 37°, walls 0.42 m, 7.12 m between them, eaves 1250, and his floors at +2.75 m and +5.32 m, which give `D` = 2570, the roof 1.32 m below the attic floor at the outer wall. Its length, 9000, is ours. The heights come from photographs. This column first had `D` 2550; it is worked again at 2570, with the room cut at 1542 and 5998. The prototype measured it at 2550, every figure as worked then; at 2570, `main` gives every figure above, ring 0. The test plan of that house (`test/tables/roof-storeys-plans.ts`) is written at 2570 too, since RM9.584.

A room written at the lower storey's size in ex. 1 is warned once, and the fix gives `at (0,1552) size 9000x3896`, the reporter's own numbers.

**Where the card and the measurements differ:**

1. "The lining where there is one" does not give 33.2 m² in ex. 1; the exterior plane does.
2. The card wants each room's 0 m line in the facts. Ex. 2's room gets none: it stops 258.3 mm inside the line.
3. Ex. 2's walls end there too, where the roof is 194.6 mm up. "On the line" within 1 mm would not quiet it.
4. The card rounds the fix to whole millimetres; on a plan with `grid` it must round to the grid step.
5. "Fix, then lint is quiet" needs the `W_FLOOR_UNASSIGNED` change above.
6. 33.2 m² is the **net** area. `area_m2` of the same room is 35.06.
7. Ex. 1 never had the ring warning: walls under 2100 mm are left out of that check (`open-shell.ts:293`).

## The gables

On 18 December the reporter asked not to work out 1552 and 5448 for the gable walls either. He prefers writing them full width, as on the storey below, and the check accepts that: nothing is recalculated and a window keeps its distance from the house corner. The wall is still drawn as written, so in ex. 1 about 1.55 m of it shows past the roof at each end; the overlay's 0.00 m line shows where they meet. Drawing it only inside the line would make the default drawing follow a height, against RM-D188. His other idea, a fix that also moves the wall ends and keeps the openings in place, needs no rule change. It can be a later card if full-width gables do not serve.

## Budgets, range, keys

- **Steps.** The carried record of a storey is built once, not per room: one step per 64 elements scanned on each storey below (the prototype's charge) plus one per roof kept, before anything is allocated. It runs on the reader's own meter, one per storey (`headroom.ts:424`), so no plan's compile budget moves. A room past the budget is `budget`, as today; the lint rules give a coverage skip. The ring rule's second reading runs under the caps of the first.
- **Drawing.** Each 0 m line is one more line in the existing count (`MAX_HEADROOM_LINES`, `src/overlays/headroom.ts:60`) and label work (`:63`). No new limit.
- **Range.** Every line is clipped to its wall ring's box, so positions stay within `MODEL_RANGE_MM` (`src/num-format.ts:30`). Heights below the floor are used, never printed. The `out-of-range` omission (`headroom.ts:400`) still covers the areas.
- **Finding keys.** Each diagnostic carries its `level`, so one attic placed on two storeys with different 0 m lines is two findings, without a fix.
- **Playground bytes.** Estimated from bundling `src/compile-path.ts` (minified, gzip), the prototype with the parser's `at` span adds **1,492 B**. After #1828 and the two contributor PRs it made room for, about 1,800 B are left on the embed path and 2,000 B on the compiler path. So it fits, with roughly 310 B and 510 B to spare, and no budget is raised. The embed margin is thin enough that the optional card below may well be needed. The lint rules are not on that path, and the overlay is handed in (`src/compile-memo.ts:33`).
- **Spec bytes.** None. The `roof` line of `spec.llm.md` says "`--overlay headroom` draws 1 m/2 m headroom lines", which still holds for a declared lining. The 0 m line goes into the language reference.

## Where it meets open work

- **Opening heads (RM9.76, PR #1838).** That rule compares an opening's head with the roofs of its own storey, so an attic's gable window is not judged. Once both are merged, a small card can hand it the carried record. Until then it stays silent there, which is safe. (Done by RM9.290: a storey with no planes of its own reads the carried record.)
- **The ridge (PR #1823, merged since this baseline).** It draws a roof's ridge on the roof's own storey. This design does not repeat it on the attic page; PR 1 adds the 0 m lines to what a ridge and its labels avoid. RM9.300 later drew it on each storey the roof is carried onto too, over the rooms read under it.
- **3D (RM9.77).** The core exports the carried record (roof, its storey, the storeys it covers, `D`). 3D reads that and works out no planes of its own.
- **Contradicting roofs on one ring (RM9.208).** Both carry and give `overlapping-ceilings`.

## Pull requests

1. **The carried roof, the facts and the 0 m line.** *Accept:* the hand table above, for all four plans; an unwritten and a refused `height`, own roof over all and over part of a room, own outline, neighbour's eaves, `clear` cap, two storeys up, above the ridge; a valley over part of an edge, the same as a polygon, and a porch below the floor; an imported attic placed turned and mirrored; an `unlined` room draws 0 m only and says so; a round attic room is named; the overlay off is byte-identical; the corpus law with its planted fault; the record exported for RM9.77. The PR states the real `size:embed` before and after.
2. **`W_ROOM_PAST_ROOF` and its fix,** with the `W_FLOOR_UNASSIGNED` change. *Accept:* the fix table row by row, each fix applied and then linted quiet, including `grid 50` and the repeated closed ring; 0.70 mm past is quiet and 1.70 mm warns.
3. **The ring closed by the roof.** *Accept:* the ring table row by row. Planting "no room-left-out test" turns the missing-gable rows red.

2 and 3 need 1 and not each other.

**Optional card: the fact readers leave the compiler chunk.** The clear-height and WoFlV readers are on the playground's path only because `describe()` imports them (`src/describe.ts:98`), and the playground never asks for `facts`. Without them `main` is 4,496 B smaller and this design adds 44 B. *Trigger:* PR 1, before merge, measures less than 300 B left on either path. *Accept:* the measured drop, and every digest law unmoved.

## Questions for the owner

**Decided 2026-12-19, all four as recommended:** RM-D326 to RM-D329 ([rulings.md](../rulings.md#rm-d326)).

Notice, not a question: a lower storey's roof becomes the attic's ceiling surface with no new syntax (a), as RM-D294 already foresees.

1. **When the lining stops below the attic floor, may the roof's outer surface carry instead, marked `unlined`, with only the 0 m line drawn?** Recommended: yes; it alone gives the reporter's 1552 and 33.2 m², but every line it gives, the drawn 0 m line too, is 533 mm further out than a parallel lining's (1551.70 against 2084.40).
2. **May a wall end stop up to 100 mm inside the roof line, beyond its drawn cap, and still count as meeting the roof?** Recommended: yes; the reporter's second plan stops 48 mm inside, and RM-D294 set 1 mm for the room only.
3. **May floor past the 0 m line count as assigned for `W_FLOOR_UNASSIGNED`?** Recommended: yes; otherwise the fix that RM-D294 asks to be quiet raises that warning (23.25 m² in ex. 1 with a closed ring).
4. **RM-D294 may be amended if a user shows that the fix flow is not enough; is the reporter's wish of 18 December, gables drawn only inside the line, that case?** Recommended: not yet; full-width gables pass the check with nothing to recalculate, at the price of about 1.55 m of wall drawn past the roof at each end by default.
