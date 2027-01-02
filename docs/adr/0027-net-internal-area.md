# 27. Net internal area beside the centreline area

- **Status:** Accepted
- **Date:** 2026-10
- **Relates to:** [ADR 0022](0022-exact-decisions-and-bounded-input.md) (decide geometry exactly
  where the inputs allow), [ADR 0008](0008-circulation-as-facts.md) (`describe()` reports facts)
- **Scope:** `describe()` gains `rooms[].net_area_m2`, `totals.net_floor_area_m2` and, on a
  `schedule rooms` plan, `schedule[].net_area_m2`; the drawn ROOM SCHEDULE gains a NET AREA
  column. No language syntax, no change to `lint()`, `area_m2` unchanged.

## Context

A room is drawn on wall centrelines, so `area_m2` runs to the middle of every wall round it.
That is the right figure for a plan's geometry, and two consumers depend on it byte for byte:
the dataset deduplicates rows by `describe()` (`dataset/dedup.ts`) and the fidelity eval scores
room areas (`eval/fidelity.ts`). It is not the figure a buyer, a brief or a building code means
by "room area". They mean the floor between the walls. On a typical flat that is about 8%
less: the agent-UX audit plan reports 65.00 m² on centrelines and about 60.0 m² net.

An agent reading `describe()` could only estimate the difference. The owner decided
(agent-reach decision 2, 2026-10-13) that `describe()` gains a new field `net_area_m2`,
`area_m2` stays as it is, and the byte-identity law tables are re-measured once, with this
reason written down. The same record adds a condition: if net area cannot be computed exactly
from the room's shape for wall-less edges or curved rooms, the field ships only for the cases
it can state exactly, and no copy calls an approximate figure a measurement.

## Decision

**1. Net area is the room's floor that no wall stands on.**

    net_area = area(room) − area(room ∩ ⋃ wall bands)

The room is its own shape (a rectangle, a `room polygon`'s ring, a `room circle`), never its
bounding box. A wall's **band** is the solid the drawing draws for it before any opening is
cut, built by `wallBand()` in `src/geometry/band.ts`, the same builder the wall joinery uses:
its two faces at ± half its thickness, square across its last point at an end that nothing meets
(amended by owner ruling, 2026-12-25; see [Free ends](#free-ends-owner-ruling-2026-12-25)) and a square cap past any other, a mitre at each joint
(bevelled past the stroke's mitre limit), and true concentric arcs on a curved run. Where
exactly two straight ends of separate walls meet, the corner is mitred too (amended by owner
ruling, 2026-12-23; the rule is in [Corners of two walls](#corners-of-two-walls-owner-ruling-2026-12-23)).

The first version of this rule inset only the edges that had a wall centreline ON them. That
missed every wall standing on a floor any other way, and the shipped corpus has them:
`examples/hexagon-pavilion.arch`'s 1200 mm drum is tangent to the inner edge of all six wedge
galleries, so its outer half-band covers about 1.5 m² of each (15.09 → 13.55 m², 11.97 →
10.52 m²). The figure is now what the drawing shows. What follows from the definition:

- **A wall on the room's edge takes half of itself** (each wall its own thickness). A shared
  partition takes half from each room either side. This is the old inset, and on every room
  where the old rule was right the two give the same number (see Consequences).
- **A wall standing on the floor takes what it stands on**: a drum tangent to a room, a bay
  curving into it, a wall whose centreline is off the edge, a wall across or inside the room.
- **A wall end that meets another wall is drawn square-capped**, half its thickness past the end, and
  the cap stands on whatever floor is there. One that nothing meets stops at its last point. Where a thicker wall ends on an edge beside a thinner one,
  its cap takes a little more than the thinner wall's inset, unless the two ends make a corner of
  two walls.
- **A joint is drawn mitred**, so at an inside (reflex) corner of one wall run the corner
  square is wall. Two separate walls whose ends meet there have the same corner. Where three or
  more ends meet, each is square-capped.
- **An edge with no wall loses nothing**, and a door or window does not cut the band: the
  threshold inside a wall's thickness is not floor.
- **A circle** is cut by whatever band crosses it: a concentric arc wall walled all round by
  one thickness leaves `π(r − t/2)²`, and a straight wall tangent to it takes the circular
  segment its band covers.

**2. Exact, or omitted.** The area of `room ∩ ⋃ bands` is computed by Green's theorem on its
boundary. Every edge of the room and of every band whose box meets the room's box (straight
lines and true arcs) is split at every crossing with every other, in closed form
(`src/geometry/intersect.ts`). A piece lies on the boundary of the covered region exactly when
one side of it is in the room and in a band and the other side is not. Each such piece adds
`½∮(x dy − y dx)` in closed form: a line by its two ends, an arc by its ends, centre and swept
angle. Off the axis-aligned micron grid, merge overlapping segments on the same line
before finding their common cuts. Compare the shorter segment against the longer support.
This avoids computing the same crossing twice, since a shallow intersection amplifies
the support error by the reciprocal of the sine of the angle. Original incident edges
still cut the joined line. For grid segments and circular arcs, point keys find candidates
and the support and interval must agree. A tangency within arithmetic noise gives a single
cut at the perpendicular foot or on the line of centres. Straight polygon rooms use integer
shoelace products on the 0.0001 mm grid when every coordinate lies less than 0.000001 mm
from a grid point. Off that grid and in arc-edged rooms, the products are relative to
the first vertex.

On an axis-aligned micron grid the two probes stay clear of distinct edges. Otherwise
each offset is at most half the distance to the nearest distinct edge. When floating point
cannot separate a probe from the midpoint, a piece outside the room box contributes
nothing. Bound the remaining uncertainty by the sum of the absolute integrals of all
such pieces. No tessellation or sampling enters the area. An arc piece reads
its angle through `Math.atan2`, which is not exactly rounded across engines, so a room crossed
by a curved band may differ in the last ulps between platforms, far below the 0.01 m² it is
printed to.

The uncertainty check guarantees only the room's printed 0.01 m² precision. An accepted
sum of unresolved contributions is strictly smaller than the distance to the nearest
rounding boundary, at most 5,000 mm². For this source of error alone, the whole-mm²
reading in `src/lint/rules/per-room.ts` can therefore differ by up to 5,000 mm² per room.
The intent total in `src/intent.ts` sums unrounded figures before rounding. For N additive
room readings the corresponding bound is 5,000 × N mm². A rule near a threshold can
change verdict even when the printed room figures agree.

**Work decision.** Count `edgeWork` against the same per-room limit as the inside tests,
including any split repeated on joined lines. Keep the larger of the original and joined
piece counts for the inside tests. A very large room that previously fit the inside-test
budget alone can now lose its net figure and dependent totals. This bounds the additional
geometry work without increasing the limit.

The figure is **omitted** (no `net_area_m2` on the room) in the following cases.

- The room's box meets more than `MAX_NET_CURVES` (2,000) room and band edges. The pair loop
  is quadratic in them, and the cap bounds it. No shipped room reaches 140.
- The walk over the split's pieces would cost more than `MAX_NET_PROBE_WORK` (20,000,000), a
  count charged before each phase. The two probes per piece cost
  2 × pieces × (nearby band boxes and edges + the fullest y-band of the room ring).
  A shared split prepays the original curve scan, each retained curve and all retained
  pairs. Off the axis-aligned micron grid, also prepay the neighbour pair pass, one
  neighbour list per curve, every list entry, one visit per entry per piece of its curve
  and a pool of one duplicate comparison per piece.
- The candidate comparisons exhaust that pool with another comparison still needed.
- Unresolved pieces could change the printed net area at 0.01 m² precision, or the oriented
  boundary fails to close within 0.000001 mm on the adaptive walk.
- The boundary integral is not finite, or falls outside `[−ε, area + ε]` with
  `ε = 10⁻⁹ · area + 10⁻³ mm²`. That is the signature of a configuration the split did not
  resolve. No shipped room triggers it.
- The storey has spent its total (added for backlog U.22). Each read of one storey's rooms (its
  `describe()` summary, its `lint()` run, its drawing in `compile()`) opens a meter of
  `MAX_NET_PLAN_WORK` (40,000,000) units, charged each room's counts (initial pairs, optional
  shared split, then the walk) before the work they pay for, rooms in element order. Past it the meter closes:
  that room and every later one on the storey omit the figure, and the storey's figures, its
  drawn schedule and lint's net reading omit the same rooms. A memo hit charges what the miss
  charged, so the answer never depends on what ran before. Lint's coverage report files such a
  room as `net-area-budget`, apart from `net-area-cap` (a room past its own caps). No shipped
  storey charges more than 275,000 for its areas (550,000 with the takeoff's net perimeters).

When any room's figure is omitted, `totals.net_floor_area_m2` is omitted too (never a sum over
a subset), and so are the room schedule's net subtotal and TOTAL. The omitted cell is drawn `-`,
the table's ASCII mark for "no value" (the DOOR & WINDOW SCHEDULE's HAND column uses it).
`describe()` has no notes channel, so the absent key is the signal. Within `ε`, the result is
clamped to `[0, area]` so that `net <= area` holds to the last bit. The clamp removes float
noise and nothing else: the corpus test reads the unclamped figure and finds it inside
`[0, area]` on every room.

**3. Implementation.** `src/analyze/net-area.ts` (`netAreaBands`, `roomNetAreaMm2`,
`netAreaDetail`), re-exported from `src/analyze.ts` beside `roomAreaMm2`. `describe()` builds
a storey's bands once and measures every room against them. A drawn room schedule and its stamps share those figures. The drawing budget charges scheduled plans before drawing, counting each room's edges times the wall segments whose box meets it, without building a band. Stamps on unscheduled plans use the separate whole-plan allowance described below. The public `roomSchedule()` measures net area only when it
is given the walls; without them its rows carry no net figure at all, never one equal to
`area_m2`.

**4. What reports it.**

- `describe().rooms[].net_area_m2`: 2 dp, `<= area_m2`, equal to it when no wall touches the
  room. Absent when omitted.
- `describe().totals.net_floor_area_m2`: net floor covered by the rooms, using the overlap and rounding
  rules below. Absent when a contributing net measurement is unavailable.
- `describe().schedule[].net_area_m2` on a `schedule rooms` plan.
- The drawn ROOM SCHEDULE's NET AREA column, with its subtotals and TOTAL. The centreline
  column is labelled `AREA (CENTRELINE, m²)` and the new one `NET AREA (m²)`. These are the
  owner's "Area (centreline)" and "Net area" in the table's capitals, with the unit kept. The
  AREA column widens to hold its label. The NO. and NAME cells keep their place; the AREA
  cells and totals move right with the column's right edge.

`lint()` does not read net area. The minimum-area rules stay on `area_m2`, so no diagnostic
moves. Zones, the caption and Plan JSON are unchanged.

## Consequences

- Every `describe()` payload gains the fields, so every byte-identity row that digests
  `describe()` moved. They were re-measured once, with the reason written in each table's
  header (`test/byte-identity-baseline.ts`, "EVERY row re-measured, once"). The switch from
  the edge inset to the band rule moved six more plans, each named with its rooms in "Six
  plans re-measured again": `hexagon-pavilion`, `tiny-house`, `aquarium`, `hillside-villa`,
  `materials` and `townhouse`. A hybrid run of the law tests, with the earlier `describe()`,
  shows that nothing else moved.
- On the red-team's constructed rooms (32 of its 36 resolve as written), the band rule gives
  the edge inset's number to the square millimetre wherever the inset was right (13 rooms):
  walls on the edge, shared partitions, a T, collinear runs, reversed runs, reflex joints and
  a U. It differs where a band stands on the floor (an intrusion, a through-wall, an offset
  wall, a free end's cap), and on a thin oblique room where the old insets crossed and were
  clamped to zero. In every one of the 32 it agrees with the grid oracle.
- Every `schedule rooms` sheet's room schedule is wider, by the NET AREA column and by what
  the AREA column grew to hold its label. A legend, door & window schedule or notes table to
  its right moves right by that width. No page size in the corpus moved.
- `area_m2` remains the centreline figure, so `dataset/dedup.ts` and `eval/fidelity.ts` read
  the same numbers as before.
- `test/net-area.test.ts` holds every corpus room to a grid oracle (`test/helpers/net-area-oracle.ts`)
  within the oracle's own error bound. The oracle shares only the band and the room's own area
  with the code. The same test shows the oracle rejects the old inset-only figure on
  hexagon-pavilion, so an intrusion like that one cannot hide again.
- The D4 equivariance oracle (`test/helpers/d4-oracle.ts`) holds net area invariant under every turn
  and mirror of a placed plan.
- The integral is bounded by per-room curve and probe caps. Summary and schedule reads charge pair tests and probes to a 40-million-unit meter per storey. A refused measurement omits the net figure.

## Amendment (owner ruling, 2026-12-11)

Room labels on plan sheets now use the net floor area defined above. The area is measured after demolition, with or without a room schedule. A wall-free edge follows the room outline. A curved room uses its exact result when available. If the calculation omits net area, the stamp prints the outline area with an asterisk. The sheet states the basis when a deduction changes a printed figure or an outline figure is marked. A single translatable note explains both readings across SVG, PDF, PNG and DXF.

After a wall deduction, the stamp rounds the measured area half up to one decimal and the schedule rounds it independently to two decimals (owner ruling, 2026-12-28). A room without a deduction keeps its original outline stamp. An explicit `schedule rooms net` retains its named net stamps. The schedule still includes the centreline column, `takeoff` still reports `area_centreline_m2`, and `describe().rooms[].area_m2` still measures the outline. The model has no finish layers.

Without a room schedule, stamp measurement shares 350,000 work units across the plan, ascending by level and in room source order. It charges wall-band setup, the room boundary and candidate scan, then the split pairs and the two inside tests per piece before doing that work. The shared split and additional neighbour and interval checks use a separate step meter shared by the same levels, capped at `MAX_EVAL_STEPS`. This keeps stamp decisions independent of whether resolution or drawing reads them first. The first refused charge closes the allowance. That room and subsequent rooms print starred outlines. Sheet fit and drawing read the same decisions.

## Overlapping rooms in totals

The centreline total in the caption, `totals.floor_area_m2`, zones, Plan JSON and the
schedule's centreline column measures the union of the room outlines on one storey.
The net total in `describe()`, takeoff and the schedule measures that union less the
standing wall bands defined above. An overlapping set rounds once, after measurement.
Disjoint sets keep the sum of the rounded room rows. The building total adds its
storeys' printed outline totals. Each schedule group measures its own members, so
two groups covering the same floor can have subtotals whose sum exceeds the total.

A horizontal sweep splits the floor at vertex heights, arc extrema and boundary
intersections. Within each strip the crossings keep their order. The winding of each
room and each wall band determines which intervals are floor. A straight boundary
contributes a trapezoid; a curved boundary adds its signed circular segment in closed
form. This measures circles and arc-edged rings on their actual curves. For axis-aligned
layouts every crossing is already at a vertex height. Shared edges have zero area.

The pairs accepted by the existing overlap diagnostic form a graph. Each connected
component contributes one rounded measurement. Rooms sharing only an edge, and
pairs below the check's tolerance, keep their rounded rows. Each zone or schedule
group uses the induced graph of its own rooms.

The outline and net sweeps have separate counted allowances divided among storeys.
Work is charged before it runs. A component whose outline cannot be measured within
the allowance contributes its original rounded row sums, including its net rows
when available. The plan still compiles and carries its overlap warning. When an
outline is measured but its net sweep exceeds the net allowance, the net total is
omitted and the schedule prints a dash.

The default overlap diagnostic stays a warning. Strict CLI compile and validate retain
its stable code, source locations and repair guidance, promote its severity to error
and exit 2. The check concerns two rooms claiming the same floor.

## Corners of two walls (owner ruling, 2026-12-23)

A square cap knows nothing of the wall it meets. A 300 mm wall ending on a 100 mm wall's end at a
right angle stood 100 mm proud of the thin wall's outer face, 30,000 mm² of wall that nobody would
build, and it took floor from a room beyond. Two 200 mm walls at 135° drew a notch and two spurs
where one bent wall draws a mitre.

Where exactly two straight wall ends meet on a point, with nothing else on it, the corner is now the
one a bent wall has. The outer faces run on to meet each other, and so do the inner faces; both ends
stop on the line between those two points.

- The mitre limit is the bent wall's, taken on the mean of the two half thicknesses. Past it the
  corner is bevelled, and the thicker wall (the one written first when they are equal) owns the
  triangle between the two outer corners.
- At a right angle two equal walls already drew this corner, so nothing about them moves. Of two
  unequal walls the thicker now stops at the thinner's outer face, and owns the overlap as before.
- A free end (since 2026-12-25 only one that meets something, see [Free ends](#free-ends-owner-ruling-2026-12-25)), a T, two walls in line, a curved end, a junction of three or more ends (but one, since 2027-01-02: [Three ends on a point](#three-ends-on-a-point-delegated-ruling-2027-01-02)) and an end with
  another wall running through it keep the square cap. So do both walls when one is too short for the
  mitre (the corner would take more than half its end segment, or more than the wall's own next bend
  leaves of that face), and an end an `open between` clause
  voids.
- Standing and demolished walls are read as two sets, so a wall being taken down never shapes the
  corner of one that stays.

The corner is worked out once for each storey and `wallBand()` reads it, so the drawing, DXF, net
area, gross internal area, the takeoff, the page's extent, the overall dimensions and the 3D preview
have one solid. `bbox_outer` follows the drawn corner where two straight wall ends meet,
while the sheet fit still uses square caps. Finding
corners is linear in the walls on a plan with a few of them, and charges nothing; with many, the index
that asks whether anything else stands on each point is charged to the evaluation step meter.

Over the shipped examples only the drawing of `materials` moves: its 300 mm wall stood 50 mm and
35 mm proud of the 200 mm and 230 mm walls at the building's corners. No example's areas or
warnings move. A plan with a room outside such a corner gains a little net area there: 5.84 m²
becomes 5.85 m² beside a 300 mm and a 100 mm wall.

## Three ends on a point (delegated ruling, 2027-01-02)

A 300 mm wall and two of 100 mm met on one point, one of the thin walls carrying the thick one's line on and
the other square to it. The thick wall's square cap ran 150 mm past the point, 25,000 mm² of wall that nobody
wrote, 10,000 mm² of it in the room in the corner.

Where exactly three straight wall ends meet on a point, two in line and the third square to them, with nothing
else on it:

- Of the two in line the thicker stops flush on the written point, and the thinner keeps the cap that is buried
  in it. Two of one thickness keep what they had.
- The third stops on the thinner one's far face at the furthest: its cap is no deeper than half that wall.
- The point, not the far face of the third wall: the change of thickness stays where it was written, whatever
  the thickness of the wall that meets it.
- All three keep their square caps when taking one off would part it from another wall it touches (one written
  to the line of any of the three still meets it there), when an opening reaches the point, and when one of the
  three is no longer than the caps cover. An opening counts where it stands on its wall's line, and a point
  written along that line does not hide it.
- Everything else keeps its caps as before: four ends or more, any other angle, ends folded onto one line, a
  wall ending halfway along another, a curved end, a run an `open between` clause voids, a measured change of
  thickness, and three walls to be demolished. Standing and demolished walls are two sets here too.

At other angles and with four ends the ends would leave notches, or need a rule for which wall owns the middle.

It is worked out with the two-wall corners, so every reader of a wall's band has it. A copied Scene, which has
lost what resolving recorded, works it out again before the joints of new and existing walls are moved. Over the repository's plans
it changes 22 junctions in 8 files and takes 72,206.5 mm² of wall off them. Some net areas grow by 0.01 m². No
outer box and no `lint` result moves there. On a plan whose third wall is the thicker one and stands on the edge,
`bbox_outer` loses the cap that stood proud, and agrees with `dims auto`.

## Free ends (owner ruling, 2026-12-25)

A wall's written length means one thing, so this holds for every plan, with no setting.

A square cap lets a wall close on another one: on its centreline, on its face, or on an end a small gap
away. Where nothing stands within the cap it closes nothing, and it is wall nobody wrote: a 200 mm wall
written 4000 mm long, alone, was drawn 4200 mm long, and a curve grew a straight tail at each end.

An end whose cap touches no wall stops at its last point, square across the wall, or on the radius for a
curve. "Touches" is asked of the wall solid as it would be drawn with that cap: other walls' faces, bends,
corners, curves and caps, and the rest of the same wall, within the joinery's 0.015 mm snap. Only walls count
as touching, not columns.

- An end whose cap touches anything keeps it, with whatever it closes. So a T, a junction of three or
  more ends (but [one](#three-ends-on-a-point-delegated-ruling-2027-01-02)), a thickness change in line, a curve running on from a wall and two ends a small gap apart
  are drawn as before.
- A cap that touched nothing left no gap, ring or slit open when it goes.
- An end can meet a wall one storey down. A gable may end on the eaves wall under it, or stop at the knee
  line on the gable wall that goes on below. So an end whose cap overlaps an exterior wall of the storey
  right below keeps the cap, and an attic's walls and slab stay as long as they were. That wall is read as it
  is drawn, its own free ends flush, and contact alone does not count: a wall exactly over a free-ended one
  is as long as it.
- Standing and demolished walls are read as two sets, as for corners, but a demolished end looks at the
  standing walls beside it too, as they are drawn: it ran into them. A demolished end that carries on in line
  from a standing wall's own end stops on that end: the dashes begin where the standing wall stops. That holds
  for a free standing end; one that keeps its cap, such as for an exterior wall of the storey below, is drawn half
  its thickness into the demolished wall, and the demolished end keeps its own cap. One that runs
  into a standing wall's side still keeps its cap (owner ruling, 2026-12-26). A standing end never looks
  at a demolished wall. On the storey below a standing wall meets the standing walls, and a demolished one any.
- A wall written twice, from the same end, from the other, or again in parts, is one wall and closes nothing
  on itself. Written twice whole, it makes the corner that the one wall makes. A demolished wall and a standing
  one on the same line are two walls.
- A Scene carries, as plain data, which ends keep their cap for a wall it does not join them with (the storey
  below, a standing wall beside a demolished one), so a copy of it joins as it was drawn.
- `W_WALL_END_SHORT` reports the same ends with the same figures: `wallGapMm` is measured from where the cap
  stood, so the slit on the drawing is longer than the figure by half the wall's thickness at each free end.
- Up to 64 wall segments a storey, as many on the one below and as many standing beside demolished ends, the
  search charges nothing. Past that it is charged to the evaluation step meter, and so is a storey with more
  than 64 that looks at a smaller one.

### A measured wall against another (coordinator ruling, 2027-01-02)

A wall written by its `face` is often a lining: its side lies against another wall for its whole length.
The cap past its end then touches that wall too, and the rule above kept it, so a lining ran half its
thickness past the point measured for it, into whatever stood there. That touch closes nothing.

- An end of a `face` wall is free where its cap touches other walls only along a side that already lies
  against them just behind the end. "Against" is within the 0.015 mm snap, with up to twice that of overlap.
  A wall that carries on from one it lies against counts with it: a vertex, or the next of two walls end to end.
- Anything ahead of the end keeps the cap: a wall across it, the other leg of a corner, another lining
  end to end or a small gap away. So does a wall beside the cap that the side does not lie against.
- What a wall lies against is the other wall's own body. Its square cap counts where that closes on a third
  wall, or where the body itself lies along the side further back: a lining may run a little past the end of
  the wall behind it. Two walls that only touch at a corner keep each other's caps.
- An end that stands over an exterior wall of the storey below keeps its cap as any end does, a lining's too.
- Each end is asked for itself. A wall written by its centreline keeps its caps, and so does a `face` wall
  written over one. A `face` end at a change of thickness is a step and is not asked.
- The end is not loose: the checks that look for an open shell read it as met, as they did with its cap.
- Plan JSON writes `face` for such walls, as for a step. An instance it only flattens has none.
