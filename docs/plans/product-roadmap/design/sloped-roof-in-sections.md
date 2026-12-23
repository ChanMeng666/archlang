# A sloped roof in sections and elevations: drawn, left out, wrong (RM9.383)

Card RM9.383 (`../cards.md`), left over from item 5 of RM9.310 ([#1973](https://github.com/ChanMeng666/archlang/pull/1973)) and a precondition of RM9.315. A design note only: it changes no source byte. Baseline `main` `dfb2a8d`, 2026-12-23. "Prototype" is a throwaway patch of `packages/archlang-3d`, in no branch.

**In one sentence:** today `archlang3d section` and `elevation` draw no pitched roof at all and cut everything under one to a single height; the engine that already draws stairs with sloping undersides can draw the roof and the walls under it from the same planes the 3D preview uses, and the prototype did so to 0.01 mm, at a cost that needs a fallback.

**Dependencies.** All three named on the card are done: DS13 (#1866, #1879), RM9.77 and RM9.310. No conclusion here waits for them. RM9.295 (the ray check knows one pitched roof a storey) is still open; PR 2 below needs it.

## What the recent pull requests settled

Each was run on the commit before it and on `main`; the two open ones at their heads.

| PR | Effect on a section or elevation | Item 5 of RM9.310 |
|---|---|---|
| #2107, walls reach the roof | #2063's loft: the wall beside the loft goes from 2600 to 3250, the roof's lowest underside | wall height only |
| #2115, valleys | The 3D preview and the roof plan have the valleys. In a section the main walls go from 798.58 to 1100 (better) and the wing's walls from 2400 to 2272.61 (worse, W4 below) | roof still not drawn |
| #2161, wall dormers | The wall under a dormer has a height of its own: 2450 beside 1570 | roof still not drawn |
| #2165 | None. It changes the playground, the install page and the Markdown README; it does not touch section costs, as this card's brief assumed | none |
| #2170 (open, `0897ff6`) | #2065's attic: gables stop at 2828.20 instead of 4500, and the false flat roof goes (W5 below) | roof still not drawn |
| #2181 (open, `1974472`) | None on the plans here. One post at a roof's edge, by its own description | none |

At both open heads the bands of every view measured below for the three main plans equal `main`'s, line for line. So the main part of item 5 is untouched: no pull request draws a pitched roof in a section.

## How it was measured

Plans: **H** is the reporter's plan of [#1731](https://github.com/ChanMeng666/archlang/issues/1731), **D** the attic of #2067 with its dormer, **W** the main house and wing of #1734 (`main-and-wing.arch`). Only `section` marks were added. Fixtures named here are in `packages/archlang-3d/test/fixtures/roofs/`. Three independent figures for each point:

- **hand:** from the written pitch and eaves, e.g. H: `1250 + (y + 200) · tan 37°`, less 150 for the underside;
- **drawn:** the lines of the sheet (`archlang3d section`, `elevation`);
- **mesh:** the 3D preview's own triangles cut by the plane. It agrees with the hand figure to 0.01 mm at every roof point below, so the geometry to draw exists; only the drawing lacks it.

Heights are mm above ±0. `—` is not drawn; a difference is drawn less hand.

### H, cut across the ridge (`x 2000`, looking west)

| Point | Hand | Drawn | Difference |
|---|---|---|---|
| Roof top, eave end `y -600` | 948.58 | — | missing |
| Roof top at the outer wall face `y -200` (the eaves) | 1250 | — | missing |
| Roof top, ridge `y 3500` | 4038.15 | — | missing |
| Roof underside, ridge | 3888.15 | — | missing |
| South wall, top at its outer face | 1100 | 1100 | 0 |
| South wall, top at its inner face | 1401.42 | 1100 | −301.42 |
| Attic floor level; storey height | 2570; 1500 | 2570; 1500 | 0 |
| Attic slab, end `y` (the thin wedge under the roof) | 1552 | 1651.23 | 99.23 short |
| Attic gable beyond the cut, top at the ridge | 3888.15 | — | missing |

### H, cut through one slope only (`y 1000`, looking north)

| Point | Hand | Drawn | Difference |
|---|---|---|---|
| Roof top, level from `x -600` to `9600` | 2154.26 | — | missing |
| Roof underside = both gable walls' tops | 2004.26 | 1100 | −904.26 |

### H, the attic's gable window (west elevation)

| Point | Hand | Drawn | Difference |
|---|---|---|---|
| Window `wa`, sill and head (2570 + 300, + 900) | 2870, 3470 | — | missing |
| Roof underside over the window's lower corner (`y 3200`) | 3662.08, so the window is whole | — | |
| Gable wall, top at the ridge | 3888.15 | — | missing |
| Attic slab's edge on the gable, 2350 to 2570 | in the wall's plane, no gap round it | drawn alone in the air | |

### H, the chimney through the roof (`x 4500`, and the south and north elevations)

| Point | Hand | Drawn | Difference |
|---|---|---|---|
| Top | 4670 | 4670 | 0 |
| Upper-floor part `ch2`, top (the attic slab's underside) | 2350 | 1100 | **−1250** (W1) |
| Roof top at its two outer faces, `y 4240` and `4860` | 3480.51, 3013.32 | — | missing |
| South elevation: visible from | 3013.32 | 2570 | 443.32 too much |
| North elevation: visible from (the ridge hides the rest) | 4038.15 | 2570 | 1468.15 too much |

### D, the wall dormer (`x 4000`, looking west)

| Point | Hand | Drawn | Difference |
|---|---|---|---|
| Dormer roof top at its eave `y -650` | 2511.84 | — | missing |
| Where it meets the main roof | `y 1177.75`, 2834.12 | — | missing |
| Ridge | 4782.71 | — | missing |
| Dormer front, top at outer and inner face | 2450, 2502.90 | 2450, 2450 | 0, −52.90 |
| Opposite wall, top at outer and inner face | 1570, 1821.73 | 1570, 1570 | 0, −251.73 |

### W, the wing and its valleys

| Point | Hand | Drawn | Difference |
|---|---|---|---|
| Cut along the wing's ridge (`x 8700`): ridge top | 3645.55 | — | missing |
| … ends at the valleys' top, `y` | 7369.00 | — | missing |
| … main ridge | 4249.15 | — | missing |
| … wing's gable, top | 3495.55 | 2272.61 | −1222.94 |
| Cut across the wing (`y 5000`): wing's eave end `x 5340` | 2422.61 | — | missing |
| … main roof beside it, top | 1860.38 | — | missing |
| … main partition `mid`, top | 1710.38 | 1100 | −610.38 |
| … outer wall under the wing's roof, top at its outer face `x 11710` | 2400 | 2272.61 | −127.39 (W4) |

The **roof plans** of H and W are right: ridges +4.038, +3.646 and +4.249, eaves +1.250 and +2.550, chimney +4.670, both valleys.

## The three classes

**Drawn right.** Floor levels and storey heights; slabs, but for their wedge; walls not under a roof; a chimney's top; the lowest height of each outer wall; an attic hatch (`void`) through the slab; the whole roof plan.

**Left out, and the sheet says so.** The pitched roofs (their number); that walls, posts, doors and windows stop at one height; that an attic's gables are not drawn; how many openings are cut or gone; the slab's wedge. In the JSON ledger only, not on the sheet: that what is left out hides nothing, so the chimney shows where the roof would cover it. The omission is honest, but the sheet is of little use: H's section is a tray with a floor in the air above it.

**Wrong.** What is drawn or said is not so:

| | What is wrong | Smallest plan |
|---|---|---|
| **W1** | A wall that ends at the **floor above** is cut to the roof's lowest height, and the sheet says it ends at the roof. The partition is drawn to 1100; it stands to 2350. In H this breaks the chimney in two, 1250 mm apart | plan 1 |
| **W2** | "drawn only up to +1.100, +2.570": +2.570 is the attic's floor, and nothing there is drawn up to it. The next note says that the attic's gable is "inside" the roof; from the west it is an outside wall | plan 1 with `wall id=g exterior thickness 400 { (0,1552) (0,5448) }` on level 2 |
| **W3** | Roof windows are left out, but neither the sheet nor stderr says so (`section-omits-roof-window` is in the JSON only). The README promises that "the sheet names what is missing" | `window-gable.arch`, `elevation --side bottom` |
| **W4** | Every wall under the wing's roof is drawn 127.39 mm below the wing's own eaves. The one height is now taken from a stretch of the **main** wall under the wing's overhang (`2550 − 150 − 350 · tan 20°`). New with #2115 | `main-and-wing.arch`, `elevation --side east` |
| **W5** | A pitched `roof polygon` below the attic: a flat roof is drawn at 4500 to 4650, and the sheet says "The plan writes no roof over the top storey". **#2170 fixes it** | `attic-polygon.arch` in #2065, `elevation --side left` |

Plan 1:

```arch
plan "Partition under an attic" {
  units mm
  section A (4500,-1000)->(4500,8000) look west
  level 1 "Upper" height 2570 slab 250 {
    wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    wall id=mid partition thickness 120 { (200,3500) (8800,3500) }
    room id=s at (0,3500) size 9000x3500
    room id=n at (0,0) size 9000x3500
    roof overhang 400 wall main ridge x pitch 37 eaves 1250
  }
  level 2 "Attic" height 1500 slab 220 {
    room id=attic at (0,1552) size 9000x3896
  }
}
```

## The smallest scope that can be drawn reliably

**Recommended: the roof planes and the walls and posts that end at them, in sections and elevations alike, by giving the existing solids a sloping top.**

Since DS15 a `Solid` may have a sloping `foot`, a plane under it. At any height its cross-section is still one polygon whose corners move in straight lines, which is all the envelope needs. A sloping top is the same thing turned over ([section.md § 9](../../drawing-set/design/section.md) already says that roofs could use it):

- **`Solid.head`**, optional: a plane the solid stays below. A wall under a roof has a level foot and a sloping head. A piece of roof has both, 150 mm apart.
- **One geometry.** The pieces come from the mesh builder's own cuts, as the prisms do now: walls divided at ridges, valleys and dormers, roof planes with their notches and with the openings for chimneys and roof windows. Nothing is worked out twice. A piece that is not convex is divided; pieces of one plane carry one name, so no seam is drawn.
- **Hiding comes with it.** A drawn roof hides what is behind it, with no code of its own.

The prototype, about 125 lines, gave every roof, wall and window figure missing above to 0.01 mm (not the slab's wedge). H's south elevation shows the chimney from 3013.32 and its north one from 4038.15; `ch2` reaches 2350.

**Traps it found:**

1. **A stair under a roof makes both vanish.** `leftOutOf` leaves out two sloping solids whose plans overlap and which move at the same heights. Every stair to an attic breaks that against the roof above it (measured: H with a stair lost the stair and a roof plane). The rule must ask whether the two share a volume. If they do not, their edges cannot cross at any height, which is all the engine needs.
2. **A roof across the flue.** Without the chimney's opening the roof is drawn through the stack. The openings belong in the same pull request as the roof.
3. **Broken lines.** Where a roof plane is divided into pieces, its cut line is broken too: W's wing slope at `x 6110` and `11290`, with parts of no length between. They must be joined.

**Not in this scope, and said on the sheet:** a dormer's cheeks, the slab's wedge, the frame and glass of a roof window, the lining. Fascia and verge boards are part of the roof's outline. Two roofs that cross with no valley share a volume; neither is drawn, and the sheet names them. No truss, rafter, layer or structural figure is drawn or inferred: the build-up is the preview's assumed 150 mm, and the sheet must say so.

**Dropped:** *cut lines only* (cheaper, but the walls beyond would stay at one height behind a full-height cut, and elevations would gain nothing); *slicing the mesh's triangles* (needs its own hidden-line step, and would replace the independent check); *raising each wall to its own lowest top* (walls would stand over the eaves with no roof to hide them, the reason the one height exists).

## Cost

The count is `viewLooks`, taken before any drawing, against `MAX_VIEW_LOOKS` = 2,000,000. Today these plans take 20 to 4,896. Prototype, the dearest of two elevations and two sections, counting plus drawing time on this machine:

| Plan | Looks | Time |
|---|---|---|
| H | 114,615 | 0.1 s |
| D | 266,873 | 0.2 s |
| Hipped roof, `hip-25` | 315,342 | 0.1 s |
| **W** | **711,595** (740,494 at `y 5000`) | 0.4 to 0.9 s |
| One gable over 5, 10, 20, 40 partitions | 51,326 · 90,209 · 201,959 · 560,993 | up to 0.6 s |
| Row of 2, 4 gabled houses, pitches all different | 115,017 · 743,509 | up to 0.7 s |
| Row of 8 (east elevation, limit lifted) | 5,676,700, **over** | 2.9 s |
| Row of 16 (east elevation, limit lifted) | 52,359,267, **over** | 11 s to count alone |

| Loop | Grows with | Held by |
|---|---|---|
| Corner against corner and edge in a band (`events`) | moving corners squared, a band | `MAX_VIEW_LOOKS`, charged first |
| Pieces between the split heights | splits × (moving corners + still faces) | the same |
| Whether two sloping solids share a volume | pairs that overlap in plan and move at once × (corners of both)² | the same, charged a pair |
| Dividing a roof plane or wall piece into convex parts | corners of the pieces the mesh has made | the mesh's own cut allowance |

In the row, looks grow six to nine times when the houses double: every roof moves in every other's bands. Eight houses in a row draw today and would be over the limit.

**So the limit must not refuse a plan that draws today.** Count with the roofs. Over the limit, count and draw as now, roofs left out and said, with one more sentence: too many sloping parts for this view. Refuse only if that is over too, as today. The limit stays 2,000,000; the worst added time is one count that stops there, 0.9 s at most in the runs above.

## Pull requests

All in `packages/archlang-3d`. No core change, no new syntax: `describe()`, `lint()` and the plan SVG cannot move. Start after #2170 and #2181, which change the same `mesh/` files, and measure again on top of them.

**PR 1, true sentences (0.5 day).** W1 to W3 in words: no height at which nothing ends; "at a pitched roof or the floor above it"; a gable called not drawn, not inside; one sentence for roof windows. These notes stay in use after PR 2, on every sheet that falls back.
*Accept:* the plans of W1 to W3 as tests that fail before; a plan without a pitched roof is byte-identical.

**PR 2, the roof and the walls under it (2 to 3 days).** `Solid.head`, the pieces from the mesh with their chimney and window openings, the shared-volume rule, the fallback, joined lines, and the assumed 150 mm on the sheet. W1's drawing and W4 end here.
*Accept:*
- every row of the tables above, to 0.02 mm, but for the slab's wedge;
- the ray check (RM9.295) reads the roof's and walls' triangles, two roofs on one storey among them, over every roof fixture, with planted faults it must find;
- H with a stair to the attic keeps both; two crossing roofs without a valley are named;
- each case mirrored and turned; a cut exactly on the ridge and on an eave;
- the row of 4 draws its roofs; the row of 8 falls back with its sentence and is not refused;
- counted work is never below the work done, as DS15's test asks;
- SHA-256 of both views unchanged for every plan without a pitched roof.

**PR 3, what is left round the roof (1 day).** Dormer cheeks, the slab's wedge, the frame and glass of a roof window.
*Accept:* D's two sides closed in the north elevation; H's slab ends at 1552; the window's four corners on the slope.

## Can RM9.315 start?

**No.** It draws the sides of a roof window's opening, square to the slope, from the lining to the frame. Missing:

1. **The roof cut itself,** with the window's opening through it: PR 2.
2. **The frame** the sides end at: PR 3.
3. **The lining.** The core already exports it (`RRoof.surfaces`, `kind: "ceiling"`; H: 1150 at the inner face, flat at 2240), so no new export is needed. Scene3D does not carry it (`roof-lining-not-shown`, RM-D197 R4). The section needs to read it: question 4.
4. **A way to draw the sides.** They lean square to the slope, so their plane is neither the roof's nor upright, and `Solid.head` does not cover them. In the cut they are two short segments that can be worked out in the plane. Seen beyond the cut they would need solids of their own.

With 1 to 3 in place it is 0.5 to 1 day for the cut alone. The other half of its title, the attic hatch, needs nothing: a `void` through the slab is already cut and drawn (measured: an opening from `y 3000` to `3700` in H).

## Questions for the owner

1. **Draw pitched roofs in sections and elevations by extending the stair engine, PRs 1 to 3?** Recommended: yes.
2. **Over the limit, draw today's sheet with a sentence instead of refusing?** Recommended: yes; no plan that draws today may stop drawing.
3. **May the section and sheet digests of `gable-cottage`, `veranda` and `mono-canopy` move in PR 2, old and new listed with the reason?** Recommended: yes, those plans only; they have pitched roofs. PR 1 may move the sheet digest of the first two for its wording.
4. **May a section draw the lining, as a thin line and only there, while the 3D preview goes on without it (RM-D197 R4)?** Recommended: yes, in a card of its own between PR 3 and RM9.315.
5. **May the cut roof be filled solid at the preview's assumed 150 mm, with the assumption on the sheet?** Recommended: yes; the assumed flat roof is drawn that way today.
