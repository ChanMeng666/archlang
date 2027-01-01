# Rooms from a point and walls measured by a face

**Status** Draft · RM9.695 and RM9.696 · Design for discussion

## For the surveyor

No released version of ArchLang supports `face` or `from walls` yet.
Using either proposed form today will give an error.

**One slanted or curved standing wall anywhere on a storey rules out
all rooms from points on that storey**, even across the house. Under
this proposal you could still draw rooms explicitly and use measured
faces on individual horizontal or vertical walls.

Write the line you measured and tell us which face it is. Walk from the
first point to the second on the page. Walking right, `face left` is
above you. Walking down, it is on the right of the page. Use exactly the
same corner for the two walls meeting there, even when their thicknesses
differ.

Here is your 7.52 × 8 m shell in millimetres, before the partitions go in.
Walk clockwise round the outside. Put a point anywhere inside the room.

```arch static
plan "House" {
  units mm
  dims auto walls
  wall id=w_top exterior thickness 720 face left { (0,0) (7520,0) }
  wall id=w_east exterior thickness 660 face left { (7520,0) (7520,8000) }
  wall id=w_base exterior thickness 720 face left { (7520,8000) (0,8000) }
  wall id=w_west exterior thickness 720 face left { (0,8000) (0,0) }
  room id=hall from walls at (1000,1000) label "Flur"
}
```

The clear floor measures `7520 − 720 − 660 = 6140` by
`8000 − 720 − 720 = 6560` mm, or **40.28 m²**. With the partitions in
the full example below, the same point picks just the **6.99 m²** hall.
No need to trace the kitchen or push its corners into the plaster.

Use one point per intended room, away from the walls. Two points that can
reach each other through a missing divider will flag the mistake. With
only one point, check the outline and area for an unintended extra space.
Doors and windows leave the boundary in place. A room must close and
cannot wrap around a courtyard. Mark an open-air court as `outdoor`.
Opening distances still run from the start of the wall's centreline to
the middle of the opening.

### Three questions for the surveyor

1. In [#2608](https://github.com/ChanMeng666/archlang/issues/2608) the
   kitchen polygon's bottom edge is at `720 + 6560 − 10 = 7270` mm,
   10 mm short of the wall's inside face at 7280 mm. Should the kitchen
   extend to that face, or did you mean to exclude the strip?
2. Does the bath partition end at 6790 mm as written or at the shell's
   inside face at 6860 mm?
3. For openings, would a distance from the inside corner to the nearer
   jamb remove the remaining arithmetic, or do you record the centre?

---

## Technical appendix

### The complete ground floor

The following readings are hand calculations against the rules in
[`0fe8f4526`](https://github.com/ChanMeng666/archlang/commit/0fe8f452682b016419a080f7b83632ce65ddddff).
The full example preserves the survey's wall directions and ids. Future
tests can compare it with an explicit plan.

[Issue #2613](https://github.com/ChanMeng666/archlang/issues/2613) asks to stop
tracing the kitchen. [Discussion #2060](https://github.com/ChanMeng666/archlang/discussions/2060)
shows the corrected shell and the measurements available to the author.
[Issue #2608](https://github.com/ChanMeng666/archlang/issues/2608) supplies the
partitions, column, doors and original rooms. Use its kitchen–bath partition at
`y = 2050`, including the 100 mm half thickness missing from the earlier
[#2607](https://github.com/ChanMeng666/archlang/issues/2607) example.

The example uses millimetres, with `(0,0)` at the outside top left.
The bathroom was measured but had no room declaration. The commented line
shows how to name it too. No bathroom door was supplied.

```arch static
plan "Haus" {
  units mm
  dims auto walls
  north 74
  accTitle "Haus: Erdgeschoß"

  level 1 "Erdgeschoß" {
    wall id=w_aussenflur exterior thickness 720 face left {
      (0,0) (7520,0)
    }
    wall id=w_aussenkuecheflur exterior thickness 660 face left {
      (7520,0) (7520,8000)
    }
    wall id=w_aussenkueche exterior thickness 720 face right {
      (0,8000) (7520,8000)
    }
    wall id=w_aussenterasse exterior thickness 720 face right {
      (0,0) (0,8000)
    }

    wall id=w_kuecheflur partition thickness 200 face left {
      (720,2560) (4520,2560)
    }
    wall id=w_flurbad partition thickness 210 face right {
      (4520,720) (4520,2900)
    }
    wall id=w_kuechebad partition thickness 200 face left {
      (4620,1950) (6790,1950)
    }

    column id=saeule at (3280,4065) size 430x440

    room id=flur from walls at (1000,1000) label "Flur" uses hall
    door on w_kuecheflur at 3220 width 840 swing out hinge near end
    door id=haustuer on w_aussenflur at 3535 width 1010 hinge near end
    room id=kueche from walls at (1000,3000) label "Küche" uses kitchen
    # room id=bad from walls at (5000,1000) label "Bad" uses bath
  }
}
```

#### Check the seven walls

Read left and right while walking from the first point to the second on the
page. Walk right along both horizontals and down both verticals, just as in
the report. A bearing of 74° changes compass readings, never these sides.
The four thicknesses clockwise from the top are 72, 66, 72 and
72 cm. Half widths are 360, 330, 360 and 360 mm.

| Wall | Calculation from the measured face | Resolved centreline, in written order | Inside face |
| --- | --- | --- | --- |
| Top | `0 + 360` | `(360,360) → (7190,360)` | `y = 720` |
| Right | `7520 − 330` | `(7190,360) → (7190,7640)` | `x = 6860` |
| Bottom | `8000 − 360` | `(360,7640) → (7190,7640)` | `y = 7280` |
| Left | `0 + 360` | `(360,360) → (360,7640)` | `x = 720` |

Thus the outside measures `7190 − 360 + 330 + 360 = 7520` by
`7640 − 360 + 360 + 360 = 8000`. The centreline spans are 6830 and 7280.
The inside spans are `6860 − 720 = 6140` and `7280 − 720 = 6560`.

| Partition | Written face and limits along the run | Centreline and opposite face |
| --- | --- | --- |
| Kitchen–hall | `y = 720 + 1840 = 2560`, from `x = 720` to `720 + 3800 = 4520` | `y = 2660` and `2760` |
| Hall–bath | `x = 4520`, from `y = 720` to `2560 + 200 + 140 = 2900` | `x = 4520 + 105 = 4625` and `4730` |
| Kitchen–bath | `y = 720 + 1230 = 1950`, from `x = 4520 + 100 = 4620` to `4620 + 2170 = 6790` | `y = 2050` and `2150` |

The bath wall starts 5 mm to the left of the vertical axis. At its other
end it stops 70 mm before the right inside face. Its 100 mm cap reaches 6890,
30 mm into the shell. The kitchen–hall wall's cap reaches 4620, 5 mm short
of the vertical **axis** but 100 mm inside its band. Its left end and the
vertical wall's top end meet the shell at 720. The vertical wall's bottom
end at 2900 is free. Its last 140 mm project below the hall wall into the
kitchen. Keep that projection.

#### Check the dimension strings

In #2607 the horizontals ended at `7520 − 360 = 7160` while the right wall
stood at 7190 and ran from 330 to 7670. The horizontals reach past its
inside face at 6860. Since RM9.693, `wallsMeetingFacade` checks across the
wall's width, so both the original centrelines and the paired faces split
the last 2790 mm into 2130 mm clear and 660 mm of wall.

Expected `dims auto walls` spans in increasing coordinate order follow from
`wallsMeetingFacade` and `wallChainTicks`. Each row sums to its outside span.

| Side | Spans (mm) | Sum |
| --- | --- | ---: |
| Top | 720 + 3800 + 210 + 2130 + 660 | 7520 |
| Bottom | 720 + 6140 + 660 | 7520 |
| Left | 720 + 1840 + 200 + 4520 + 720 | 8000 |
| Right, as written | 720 + 6560 + 720 | 8000 |
| Right, if the bath partition ends at 6860 | 720 + 1230 + 200 + 5130 + 720 | 8000 |

The right chain tests the **endpoint** at
6790, `7190 − 6790 = 400` mm from the facade axis, beyond `330 + 0.5` mm.
The cap closes the floor but earns no tick. Changing just `(6790,1950)` to
`(6860,1950)` ends the run on the inside face, with the same net rooms and
a longer host. Keep both tests. Inferring a room must never stretch a wall
to earn a tick.

#### Check the column, doors and rooms

- The column's upper left is `(720 + 2560, 720 + 1840 + 200 + 1305)`.
  Its far corner is `(3710,4505)`. It occupies `430 × 440 = 189200` mm².
  ADR 0027 deducts wall bands, so this column changes neither area figure.
- The internal door keeps the reported offset `2440 + 360 + 840/2 = 3220`
  from `x = 720`. Its centre is `(3940,2660)` and its jambs are at 3520 and
  4360. It joins hall to kitchen and swings towards the hall.
- The entrance offset is `360 + 2670 + 1010/2 = 3535` from `x = 360`.
  Its centre is `(3895,360)`. Its jambs at 3390 and 4400 put the near one
  `3390 − 720 = 2670` from the inside corner and the far one
  `4520 − 4400 = 120` from the partition. Keep `W_OPENING_AT_JUNCTION`
  (minimum `max(100,720/2) = 360`). It connects outside to hall. Both hinges
  remain at the larger x. The entrance swings into the hall.
- `(1000,1000)` is in the hall, with `720 < x < 4520` and `720 < y < 2560`.
  `(5000,1000)` is in the bath, with `4730 < x < 6860` and `720 < y < 1950`.
  `(1000,3000)` is below 2760, clear of the projection, column and outer
  walls. I chose the three interior points for this example.

Use these explicit rooms as the centreline control. The kitchen's
turn at `(4625,2660)` lies in wall material, as a shared corner should.

```arch static
room id=flur at (360,360) size 4265x2300 label "Flur" uses hall
room id=kueche polygon (4625,2050) (7190,2050) (7190,7640)
  (360,7640) (360,2660) (4625,2660) label "Küche" uses kitchen
# room id=bad at (4625,360) size 2565x1690 label "Bad" uses bath
```

| Room | Centreline calculation (mm²) | Net calculation (mm²) | `area_m2` / `net_area_m2` |
| --- | --- | --- | --- |
| Flur | `(4625 − 360) × (2660 − 360) = 9809500` | `3800 × 1840 = 6992000` | 9.81 / 6.99 |
| Bad, if named | `(7190 − 4625) × (2050 − 360) = 4334850` | `2130 × 1230 = 2619900` | 4.33 / 2.62 |
| Küche | `6830 × 7280 − 9809500 − 4334850 = 35578050` | `6140 × 4520 + 2130 × 610 − 210 × 140 = 29022700` | 35.58 / 29.02 |

The kitchen has six centreline corners and **eight** clear corners. The
clear boundary, clockwise from the strip under the bath, is
`(4730,2150) (6860,2150) (6860,7280) (720,7280) (720,2760) (4520,2760) (4520,2900) (4730,2900)`.
The lower kitchen is `7280 − 2760 = 4520` deep. The strip under the bath
adds `2760 − 2150 = 610`. Deduct the free end exactly once. As a second
check, the three clear floors together occupy
`6140 × 6560 − 3800 × 200 − 2180 × 210 − 2130 × 200 = 38634600` mm².
The three centreline rooms tile `6830 × 7280 = 49722400` mm².
The two named rooms alone report totals of 45.39 and 36.01 m² by addition
of the rounded rows. Naming Bad gives 49.72 and 38.63 m² and supplies no
way into Bad.

**The original kitchen polygon needs two controls.** The reply on #2613
promised the same area. In #2608 the vertices evaluate to
`(710,2750) (4625,2750) (4625,2140) (6880,2140) (6880,7270) (710,7270)`.
Its outline is `6170 × 4520 + 2255 × 610 = 29263950` mm². The last two
y values are `720 + 6560 − 10 = 7270`. This leaves a 10 mm strip of
floor **outside** the polygon along the bottom. Its net is
`29022700 − 6140 × 10 = 28961300` mm² (28.96 m²). Moving both to 7280
restores 29.0227 m² net (printed as 29.02). The other offsets end in
wall material.
Keep the literal report and that one-edge correction as distinct fixtures.
The old Flur extends from `(710,710)` to `(4530,2570)`, so all four offsets
are in walls and its net already agrees. Match the measured floor and the
corrected polygon's net, without building the missing strip into the language.

### A. Selecting a room

#### An explicit request to measure

| Spelling | Benefit | Cost |
| --- | --- | --- |
| `room id=k at (1000,3000)` with no size | Matches #2613 and takes the fewest words. | Omitting `size` by mistake can succeed and change `at` from corner to interior point. Today `parseTail` in `src/elements/room.ts` diagnoses that omission, including a misplaced `clear`. |
| **`room id=k from walls at (1000,3000)`** | Says what owns the shape. An editor can offer it as a complete phrase. Missing `size` keeps its diagnostic. | Two extra words and a separate resolution phase. |
| `room id=k bounded by [a b c d]` | Names the intended runs in an ambiguous survey. | A wall can border several rooms or only part of one. The author must identify and maintain the circuit, the hard part of the kitchen. |

Use the second form. Parse `from walls at` in the shape slot beside `polygon`
and `circle`. Accept the usual optional id, label, label pin, uses and floor.
Keep a separate seed expression and its span in `RoomNode`. No `size`,
`clear`, `faces`, relational placement or second shape on that room.
An ordinary `at` still needs `size` or `clear`, and a `strip` keeps its grammar.

[ADR 0028](../../../adr/0028-rooms-primary-derived-walls.md) builds the
shell from a tiling, with one exterior thickness and overrides for shared
partitions. [ADR 0039](../../../adr/0039-clear-size-is-input-over-the-centreline-room.md)
adds half the assumed thicknesses to a taped rectangle, then verifies each
edge. `at` remains its centreline corner. Neither rule reads the four
thicknesses from hand-drawn walls. In #2060, `size 3000x2000`
on 200 mm walls gives `2800 × 1800 = 5.04` m² net. `clear 3000x2000` with
those derived walls gives a 3200 × 2200 outline and 6.00 m² net. Keep both
readings. The new form starts from an existing wall layout.

#### Which boundary belongs to the room?

Let `U` be the union of standing wall bands before cutting openings, `F` the
connected open floor containing the point, and `C` the proposed centreline
room. Require the interior of `C` outside `U` to be **exactly F**. This
allows a solid spur in a room. It prevents a single ring from claiming an
enclosed court or a second floor pocket. Keep `C` as the ordinary resolved
room and use `F` to verify it. Here is what would change if we stored `F`.

| Reader | Inside faces as the room (`F`) | Centreline room (`C`, recommended) |
| --- | --- | --- |
| Area, stamps and schedules | For a representable clear polygon, subtracting bands removes zero more area. Outline and net both become the clear figure. A detached wall creates a hole the single polygon cannot encode. | [ADR 0027](../../../adr/0027-net-internal-area.md) measures `area_m2` on the outline and subtracts the union of intersecting bands once for net. It catches the kitchen projection. Existing net omission limits, starred fallback and independent stamp/schedule rounding still apply. |
| Doors and cased openings | In this checkout a door centre 360 mm from a face misses the default 200 mm touch test. A successful probe into the hall alone cannot establish its entrance. Room edges on opposite faces also fail to share a run for `between`. | Both sides share an axis. `haustuer` touches Flur at y = 360. The inside door touches both rooms at y = 2660. The normal host, ambiguity, straddle and reachability rules apply. A virtual extension adds no host length. |
| Windows and daylight | A straight window at the same 360 mm distance can have no room in the summary or daylight check. A one-sided window fix would leave the schedule inconsistent. | The same window touches the normal room edge. Preserve the distinction between the one room shown and all rooms served. Windows add no walking edge. |
| Dimensions and placement | A 210 mm partition gives two room ticks at 4520 and 4730. A face-only rectangle can miss the overlap needed for a clear-size stamp. An inset measured from the old corner changes meaning. | One room tick at 4625. The wall chain still reads both faces. `dim faces` and `dim clear` project as today. Rectangles can earn `dims auto rooms clear`, the L cannot. Datums and anchors see the same runs as the explicit twin. |
| `edit`, locks and impact | There is no literal width to edit. Adjusting a wall can also change topology, including vertex count and holes. | There is still no source width. Refuse with `unsupported-shape` on an otherwise eligible root request. Compare locks on resolved outlines. A wall move can affect both neighbours. |
| Plan JSON | `area`, `polygon` and `floor_polygon` would freeze a clear outline. Re-importing it loses centreline relations and a room with a hole would need a schema decision. | `src/plan-json/to-json.ts` writes resolved `x/y/width/height`, outline `area`, `floor_polygon` and `polygon` for the L. `emit.ts` writes `size` or the actual polygon. As with `clear`, a supported round trip preserves geometry and loses the recipe. |
| 3D | Finishes stop at wall faces, leaving strips at cut thresholds unless a new rule fills them. A different ring can also change the slab union. | `packages/archlang-3d/src/mesh/build.ts` keeps its room finishes, slab union, void cuts, columns and joined wall bodies. Neighbouring finishes reach the common axis through a doorway. Compare to the explicit plan downstream. |

Several readers matter here. In `src/analyze/connectors.ts`,
`connectorConnection` calls `roomsAtPoint` with `tol` for ordinary hosts.
With fewer than three touching rooms it checks the host and asks
`faceConnection` for rooms that also touch. It falls back to `doorConnections`.
The centre and inset jamb probes stand a wall thickness from the axis
(at least 1 mm).
Three or more touches invoke the ambiguity policy. A landing door already
uses `max(tol, thickness/2)`. At thicknesses 400 and 410 the inner faces
are respectively 200 and 205 mm away. This draft relies on no increase in
`DEFAULT_TOL` and leaves the separate thick-wall repair to RM9.691.

`src/describe/openings.ts` takes the first touching room for a window,
`windowServesRoom` in `src/analyze/connector-checks.ts` tests each room and
both have an arc fallback. `src/opening-schedule.ts` also reads
`connectorConnection`. Test all three. In `src/scene-build.ts` declared axes
win per direction, otherwise the room chain uses vertex coordinates.
`dims auto walls` has its own facade test. `src/ir/room-sizes.ts` tests
straight opposing faces and open lengths on rectangles. These distinctions
explain why one door or one printed area is too weak a test.

#### Owner decision for A2 (2026-12-29)

[ADR 0028](../../../adr/0028-rooms-primary-derived-walls.md) §1 says
“`resolve()` places every room first” and “It then freezes a **datum
table**”. Its alternatives reject “Walls primary, rooms derived” because
“a missing wall simply merges two rooms”.

The owner agreed that rooms may be found from walls as an optional
form, the default unchanged, with ADR 0028 amended in the implementing
PR. The spelling and the ADR wording are proposals.

A1 is a pure function. B1 and B2 resolve authored walls in the existing
wall phase. All three can land independently of the amendment.

Append the following paragraph to §1, keeping its opening and
*Alternatives considered* intact. The draft shows the decision date.
Use the amendment date in the A2 implementation PR.

> *Amended 2026-12-29:* rooms remain primary by default. Only an explicit
> `room … from walls at (x,y)` defers a room until after wall resolution.
> Reserve its slot but exclude it from placement, wall inputs and wall
> derivation. Freeze the ordinary room datums and grid axes as before.
> Resolve explicit point walls against that table, then find the rooms
> requested by interior points. Freeze a second table including their
> datums for openings and later readers. Never feed that table back into
> walls. Each point claims one bounded floor component. If a missing
> divider leaves two points in one component, report an error at the
> second point and refer to the first. A component without a point
> creates no room.

For example, remove `w_kuecheflur` and its hosted door. Flur at
`(1000,1000)` and Küche at `(1000,3000)` now share a floor. Report
`E_ROOM_SEED_DUPLICATE` at the kitchen point, relate the hall point and
suggest checking for a missing divider. Check the duplicate **before**
emitting the merged ring. If the missing wall instead opens the room
to the outside, report `E_ROOM_NOT_ENCLOSED`. With only one claim and
a floor that stays enclosed, geometry alone cannot reveal the missing
room. The drawing shows the larger outline and `describe()` reports
the increased area. Advise one point per intended room. The guarantee
of a divider on each shared edge remains specific to `walls from rooms`.

#### Resolution order and ownership

The current `resolveGroup` in `src/ir.ts` resolves rooms, places relational
rooms, freezes their datums and resolves walls before hosted openings.
`wallEndFaces` runs later on the complete storey. A naive call to the
enclosure lint rule during room parsing would have neither walls nor ends.

1. Reserve ids, source slots and expansion environments normally. Keep the
   existing path when neither phrase appears. Flag the new forms during
   expansion so ordinary groups need no extra scan. Set seeds aside.
   Resolve ordinary rooms and their placement, then freeze their datums.
   A seed can read lengths and bindings like an ordinary point. Evaluate
   it once in its own frame and snap it to `grid`. Do not let it read a
   room datum.
2. Resolve the group's explicit point walls, including B, against that table.
   An ordinary room, wall expression or earlier stage that needs a pending
   room would create a backwards dependency. Reject that reference. In
   this version a group with seeds cannot also contain `walls from rooms`
   (even with `except`), `wall … between` or `around`. Keep `clear` with
   its own deriving statement in other groups. A face wall alone needs no
   seed and may coexist with ordinary room authoring.
3. Compute provisional ends with the existing corner and free-end rules on
   local standing walls. Pass ends explicitly to `wallBand`. Build the
   arrangement once for all seeds. Fill successful slots in original order
   and freeze a **new** datum table including those rooms. Then resolve
   hosting, `swing into`, furniture, dimensions and other consumers. Keep
   registry diagnostic order and the existing error-value path for a failed
   room. Never fabricate a rectangle at the origin or mutate the cached AST.
4. A `place` resolves locally before the frame carries its result. A second
   instance gets its own walls and points. An inline call or `for` expands
   into its caller as usual. On the final storey, after `wallEndFaces` has
   considered all groups and the exterior walls immediately below, verify
   the carried rooms against the actual bands. Check `outdoor` and `void`
   now that their shapes exist. Use one shared storey pass when a recheck
   is needed. Never borrow another instance's wall to close a local gap,
   or use the level below as a side. Do not iterate placement.

For this recheck, recompute the enclosure with the **final** bands. Require
a single bounded floor corresponding to the carried ring and compare the
centreline outlines geometrically, ignoring winding, start vertex and
redundant collinear points. Reject lost or changed enclosure (including a
split or a merger) or a changed outline. Do not compare the provisional
and final clear polygons or their areas for equality. Apply the same
seed, overlap and outdoor checks to the final geometry.

For example, an upper-storey stub 200 mm thick can retain a 100 mm cap
because its end stands over an exterior wall immediately below
(`src/ir.ts`, `wallEndFaces`). If the added rectangle lies wholly on
previously clear floor, away from the point, and the stub is still a
bridge, the ring is unchanged. Accept the room. The ordinary final band
deduction reduces net area by `200 × 100 = 20000` mm².
A partition supplied by another instance that divides the floor
changes the enclosure and must fail.

#### An exact construction for the initial scope

Support straight, horizontal and vertical standing walls on a storey with
seeds. This includes ordinary rectilinear polylines. A seed needs a single
simple centreline ring. Reject an oblique or curved standing segment on that
storey explicitly, even one far away. A later extension could isolate unrelated
components before widening the geometry. Existing explicit polygons with
`arc` edges and circles remain available on plans without seeds.

`src/analyze/wall-faces.ts` already finds the holes of the pre-cut band
union, using `joinWallSet` with emptied openings, signed loops and containment.
It can skip an entire storey and has no centreline answer. Use its definition
and compare with it in tests. Keep the new geometry helper independent of
analysis and rendering. Use the actual `src/geometry/band.ts` loops, including
the ends from `corners.ts` and `free-ends.ts`. No pixel fill, clearance grid,
bounding rectangle, widening tolerance or optional geometry backend is needed.

1. **Prepare the solids.** Work on resolved coordinates, after existing
   snapping. Use exact ordering of equal or distinct axis coordinates.
   Intersect a horizontal and vertical by copying x and y as `meetLines`
   does in `src/geometry/intersect.ts`. Use exact doubled integer micrometres
   for representable inputs and `BigInt` for products. Reject coordinates
   that cannot round-trip on this lattice, degenerate bands or a distinct
   vertex whose fusion by the band interner would change topology.
   The interner's `SNAP_MM` (0.015 mm) must never bridge a real slit.
   Check all derived points against `MODEL_RANGE_MM`.
2. **Add supporting axes.** Use the finite centreline runs. For an open
   end meeting the side of a perpendicular wall, continue its axis to that
   wall's axis for the room calculation alone. Require the other finite
   run to span the crossing, the actual two bands to meet across positive
   width, and the whole continuation to be in their union. Bound its length
   by the retained cap reach plus the other half thickness. Keep the first
   crossing along the ray, coalescing identical axes. Join facing collinear
   ends only over a continuously covered interval between meeting caps.
   Refuse conflicting continuations. Never prolong a free stub through air.
   In the example this takes x from 4520 to 4625 and 6790 to 7190, and the
   left and top partition starts from 720 to 360. The crossing at 4625
   already lies on the bath run starting at 4620.

   **A flush change of thickness** can leave parallel axes ending at
   the same station on different lines. When exactly two runs extend
   in opposite directions from that station, share one continuous face
   and have material on the same side of it, join their axis ends across
   the thickness change. Require the whole link to be inside the two
   bands with no competing continuation. For the 720 to 600 example
   in B, insert `(3000,360) → (3000,300)`. Count this 60 mm link as an
   axis edge for the room only. It supplies no wall, opening host or
   extra net deduction. Infer it from the resolved runs and bands so
   ordinary point walls give the same answer. If the selected ring
   needs an ambiguous link, report `E_ROOM_WALL_SHAPE` at the joint
   and suggest an explicit `room polygon`. Never bridge a gap in air.

3. **Split the edges.** Overlay the band boundaries and supporting axes.
   Split at every cross, T, endpoint and both ends of collinear overlap.
   Sort cuts along each run, remove duplicates and zero pieces. For each
   undirected piece retain the axis flag, every contributing wall and the
   signed band traversals per wall. A duplicate wall cannot cancel a solid.
   A redundant vertex on a straight stretch cannot create a room.
4. **Walk the planar faces.** Make two directed edges per piece. Order
   outgoing directions clockwise on the page. To keep the face on the
   right, take the edge immediately counter-clockwise from the incoming
   edge's twin, returning on the twin at a dead end. Walk each directed
   edge once. Attach inner boundary walks to their containing face by
   exact half-open ray crossings from the walk's right side, with symbolic
   offsets at ties. Mark the unbounded face. Use per-wall nonzero winding
   on each region to mark the union `U`. A box may reject candidates.
   It cannot prove containment.
5. **Read the same subdivision twice.** Across shared edges of positive
   length join adjacent non-solid regions to obtain free components.
   Separately join regions, solid ones included, across every non-axis
   edge to obtain axis faces. Label both partitions once. For each strict
   interior point look up its bounded free component and bounded axis
   face. Require a one-to-one match of the free region labels in both
   directions. Every uncovered region in that axis face must belong to
   this component and vice versa. Thus a second pocket cannot pass by
   having the same area. Reject an unresolved pinch.
6. **Emit the outline.** Trace axes separating that face from another.
   Omit a bridge with the same face on both sides, such as the last
   `2900 − 2660 = 240` mm of the vertical partition. Its full band still
   deducts floor. Reject holes, repeated vertices, self-crossings and
   multiple rings. Merge collinear neighbours, start at the least `(y,x)`
   vertex and go clockwise in the local frame. Emit a rectangle for four
   right angles, otherwise an ordinary `RRoom.poly`. Keep seed and wall
   provenance in side tables. A label follows the existing placement
   rules. Moving a seed within its floor changes no resolved geometry.

#### What the point can select

| Situation | Result |
| --- | --- |
| Door, window, cased `opening`, several cuts that divide a wall into pieces, even a full-width opening | The uncut host is a boundary. A passage connects rooms without combining them. A point in the threshold is in the band. To join the floors, remove the separating run. |
| `open between` with or without a width | This is a clause of `walls from rooms`, which requires rooms first. Refuse the mixed group. In another group the host and ordinary opening keep ADR 0028 semantics, including the full-span dimension exception. |
| Column, furniture or fence | No boundary, no deduction and no way to plug a leak. A seed under a column still chooses its floor. A detached solid wall inside a room *does* cost net area. |
| `existing`, default, `new`, `demolish` | Include the first three. Ignore demolished walls when finding either boundary. Removing a divider can put two points on the same floor. Removing an outer wall can expose a point to infinity. |
| Wall ends miss | Overlapping or edge-touching bands can close a room if the centreline construction agrees. A real slit to infinity fails even at 1 mm. A gap in an internal partition can leave a single bounded floor. Never close a gap by proximity. Corner-only contact that makes a pinch is ambiguous. |
| Point on a band or its boundary, including a corner | Reject after snapping. Strictly outside the band is necessary. A point on an actual axis also fails. |
| Point in a courtyard | A point on or inside a declared `outdoor` or `void` fails. Reject a candidate claiming a positive area of declared outdoor ground. A void elsewhere retains its existing cut semantics. A bare, four-sided, enclosed court and an empty room can be geometrically identical. An explicit seed claims that unmarked cell as indoor. Leave it unseeded or mark the court `outdoor`. Never infer occupancy from the word `exterior` or from the access graph. |
| Nested ring, two seeds in one cell, overlap with an ordinary room | Reject an annular candidate. The innermost simple room may stand on its own. The second seed gets a duplicate error even with different labels. Reject positive-area overlap with an existing room's **free floor** for this new form. Touching along an edge is fine. Preserve existing explicit-room overlap diagnostics. |

The final comparisons against existing rooms, outdoor surfaces and voids
must use their shapes. Use exact rectangle or straight-ring intersections,
including containment without crossings. If the initial orthogonal algorithm
cannot certify a potentially intersecting curved or slanted shape, report the
unsupported shape. Never decide a point is in a yard from its box.
`src/analyze/walled-courts.ts` uses room and access information downstream,
so using it to infer those same rooms would be circular.

### B. Writing the wall that was measured

| Choice | What it buys | What it costs |
| --- | --- | --- |
| **`wall id=t exterior thickness 720 face left { (0,0) (7520,0) }`** | Each wall keeps its own id, category, thickness, direction, height, finish, status and opening offsets. Works for the isolated partition as well as the shell. | Authors must name a side. Two walls need an exact shared face vertex to request a shared corner. |
| `walls outline { (0,0) edge t 720 (7520,0) edge r 660 … close }` | A complete outside circuit can infer the outward normal from winding. Offset each edge inward by its own half width and intersect neighbours, including last with first. | Needs a new collection, expansion and id rules, segment metadata, a direction rule for offsets and hinges, and explicit treatment of holes. A single `RWall` has one thickness. It cannot represent this circuit. A partition still needs another form. |
| Editor converts measured faces to today's point walls | No parser changes and the resulting file works everywhere. Useful for a one-time import. | The file loses the taped line. A later thickness edit moves it. A different editor, CLI or agent cannot recover which side to hold. Converting each endpoint independently can recreate the 30 mm error. |

Choose the first. Use `face` exactly once immediately before the point body,
after any existing head clauses. Its argument names the written face as
seen in the direction of travel. Require two distinct points on one
horizontal or vertical run. No `close`, `arc`, extra vertex, `between` or
`around` on that wall. An ordinary wall still takes its existing polyline
or relation. `retaining` remains an independent annotation.

#### Which left?

Use the walking direction of `retaining` and `swing` because both
already describe a physical side of a directed wall. On a run drawn
to the right, `face left` is **above**, like `retaining left` and
`swing out`. `face right` is below, where `swing in` opens. Furniture
has a different convention. `against wall … side left` places the
piece **below** this run. Keep furniture unchanged. Show the direction
arrow and highlight the measured edge in editor help for `face`.

For a 720 mm wall written left to right on `y = 0`, `face left` gives
an axis at 360 and material from 0 to 720. Switching to `face right`
puts the axis at −360 and the material from −720 to 0. One word moves
the wall a full 720 mm. A mismatched pair of inside and outside faces
at a corner gets `E_WALL_FACE_CORNER` with a hint to check the side.
A single wall or a consistently reversed circuit can be valid. Check
the **signed** points in `describe --facts walls` against the tape
(e.g. `y = 360` on the top run) and the outside spans in
`dims auto walls`. A length alone cannot reveal a translation.

#### A shared corner, calculated once

1. Evaluate endpoints and thickness as in `src/elements/wall.ts`, keeping
   the existing expression, grid and range checks. For unit direction
   `d = (dx,dy)` the page-right normal is `n = (−dy,dx)`. For `face left` translate
   the supporting line by `+n × thickness/2`. For `face right` use the
   opposite sign. Keep the along-run coordinates at an unpaired end.
   Normal square caps and free ends still apply there. A face specifies
   a support line, never an instruction to trim away a meeting wall.
2. Index **written** endpoints after snapping by group, point and
   standing/demolished set. Exactly two perpendicular face runs ending
   there request a corner. Intersect the two translated lines once and
   use the identical point for both ends, whether the common vertex
   started or ended either run. Require the written corner to be the
   corresponding intersection of two inside faces or two outside faces.
   In particular, both signed changes of length at the corner must have
   the same sense, both shortening or both lengthening. Reject crossed
   choices, a reversal, collapse or an ambiguous third end. Two
   collinear face runs sharing an endpoint must continue flush along
   one face with both bodies on the same side, even when thickness
   changes. Otherwise report `E_WALL_FACE_CORNER`. A T onto another
   run's interior gets no corner pairing. An ordinary centreline
   endpoint never volunteers as a face point.
3. At `(7520,0)` the translated lines are `y = 360` and `x = 7190`.
   The top shortens by **330** and the right by **360** at that corner.
   At `(6860,720)` the two inside faces would instead lengthen to the
   same joint. Preserve the authored traversal order. Feed the resulting
   `RWall.points` to the ordinary wall pipeline before indexing hosts.
   At right angles `cornerOf` in `src/geometry/corners.ts` limits the
   thicker end by the thinner half width. The top reaches
   `7190 + 330 = 7520`, with no 30 mm spur. Verify paired corners against
   final end treatment. Refuse a competing through-wall that invalidates
   that result. Never snap neighbouring vertices together by a new radius.
4. A derived centreline must itself be representable on the active grid.
   With `grid 10`, a snapped 210 mm thickness puts the centre 105 mm off
   the face. Refuse that half-step and suggest `grid 5` for this input.
   The default grid is off. Never snap twice and move the surveyed face.
   Check both written and derived coordinates, lengths and band extents.

There is no automatic outside on a single wall. For a clockwise circuit on
the page, the outside is on the left. For a counter-clockwise circuit it is
on the right. In the full example the bottom and left walks run against a
clockwise traversal. Reversing one run requires exchanging left and right to
hold the face fixed. Under `place` solve in the component frame. A rotation
preserves the side. A reflection exchanges world left and right and carries
the already resolved points and door hand with it. The exterior stays on
the same physical side. Apply no second offset.

For a later curved face the parallel curve would be concentric. A clockwise
left face of radius `R` gives centre radius `R − t/2` and opposite radius
`R − t`. A clockwise right face gives `R + t/2` and `R + t`. Reverse the
signs for counter-clockwise. A collapsed radius, two possible trimmed
intersections or a change of sweep need a rule before that ships. Reject
the clause at the arc today. Do not offset a chord. An ordinary arc host
continues to measure `radius × swept angle`.

#### A straight joint with a step on the other side

```arch static
wall id=thick exterior thickness 720 face left { (0,0) (3000,0) }
wall id=thin exterior thickness 600 face left { (3000,0) (6000,0) }
```

Accept this collinear joint only when the runs extend in opposite
directions from the shared endpoint and the material stays on the
same side of the line. Otherwise report `E_WALL_FACE_CORNER` at the
second endpoint and relate the first.

Here both bodies lie below `y = 0`. Keep both stations at `x = 3000`.
The measured face is flush at `y = 0`. One axis ends at `(3000,360)`
and the other starts at `(3000,300)`. The 60 mm difference is intentional.
There is no mitre or attempt to move one axis onto the other.
Both wall bodies stop at the shared station, so the inside face steps
from 720 to 600 at `x = 3000`. In `src/geometry/free-ends.ts` a transverse
axis at the joint keeps the usual T or crossing treatment. A return or
partition beyond it does not extend the thick wall. The ends remain
connected. A uses the short link at the station and deducts the actual union.

Change only the second wall to `face right`. The 720 mm wall from
`(0,0)` to `(3000,0)` occupies `0 ≤ y ≤ 720`. The 600 mm wall from
`(3000,0)` to `(6000,0)` now occupies `−600 ≤ y ≤ 0`. Their bodies
fall on opposite sides of the measured line. Report `E_WALL_FACE_CORNER`
at the second `(3000,0)` and suggest restoring `face left`.

#### An unpaired end that sticks out

Issue `W_WALL_FACE_OVERRUN` at compile time. A projecting end can be
intentional, so warn and keep the measured geometry. Never silently
trim, snap or pair the ends. After `wallEndFaces` and before opening
cuts, inspect both directions of each contacting pair of transverse
runs in the same set if **either** wall used `face`. Include ordinary
centreline ends. An unpaired end qualifies if its end cross-section
or retained cap touches the other band, including equality. The axes
can cross before the ends, as in the 1 mm example below. A crossing
with no terminal contact does not qualify. Measure along the outgoing
axis from the far face of the other band to the actual drawn end.
Warn only for a strictly positive excess. A flush join, a T stopping
inside the other band and two ordinary walls get no new warning.

Give both written endpoints in the same storey frame after snapping,
the signed difference (second minus first), the reached coordinate,
the far face and the excess in mm. Relate the other endpoint's source
span. At a T use the nearer end of the contacted run, first in written
order on a tie. Report once per joint, choosing the larger excess,
then source order for a tie. Give the corrected point in the coordinates
of the source being edited. Label component coordinates in the hint
so they are distinct from the storey coordinates in the message.

- Take the top and right walls alone. Keep the top end at `(7520,0)`
  and start the right wall at `(7520,1)`.
  The difference is `(0,+1)` mm. The unpaired top axis ends at
  `(7520,360)` and its retained cap reaches `x = 7520 + 360 = 7880`,
  **360 mm beyond** the right face at 7520. Starting the right wall
  at `(7520,0)` pairs the corner and removes the warning.
- In the same two-run test, write the right axis directly from
  `(7190,360)`. The difference from the top face endpoint is
  `(−330,+360)` mm. The top still reaches 7880. Use the common face
  corner for both runs or the common axis corner `(7190,360)` for
  both. Both repairs must clear the warning.
- The bath cap reaches 6890 inside the right wall, short of 7520.
  It stays quiet. Also test exact equality and 1 mm beyond the far
  face, with the face clause on either member.

#### Which numbers survive?

- `describe --facts walls` (`src/describe/walls.ts`), Plan JSON
  `walls[].points`, host selection, DXF and 3D use the converted centreline.
  The four shell runs remain four authored walls. Nothing adds a
  `derived_walls` row. Keep the written side, expressions and point spans
  in the AST for `fmt`. Importing resolved JSON gives ordinary point walls.
- `src/attach.ts` measures `on w at` to the opening **centre** along the
  resolved host from its first point. `from end` reverses the origin,
  `center` and percentages use the resolved length. A window at 50% on
  the top is at `360 + 6830/2 = 3775`, 15 mm past the midpoint of the
  measured face. `between` and `on room.edge` retain the run or edge's
  smaller-coordinate origin. No implicit shift to the nearest tape corner.
  On this plan the entrance can also read
  `door id=haustuer on w_aussenflur at (720 + 2670 + 1010/2 - flur.left) width 1010 hinge near end`.
  The datum supplies 360. A dedicated tape-to-jamb offset remains separate work.
- `src/edit.ts` edits a root rectangle's written width or its binding and
  has no wall-coordinate setter. Keep that restriction. If an eligible
  width feeds a face wall, recompile the candidate and compare resolved
  walls, thicknesses, openings and rooms through `impact` and locks.
  An endpoint change may affect both walls of a pair. Never write back
  the converted coordinates into a face clause, or patch a generated
  vertex as if it were a seed. Suppress such source fixes until a unique
  inverse is proven in the original frame.
- In `src/analyze/depends.ts` record the seed expression's bindings,
  supporting wall ids and the neighbour thicknesses a paired corner
  reads. Compute both axes directly from the two source records. There is
  no recursive evaluation of the neighbour's finished wall. Preserve
  instance prefixes and budget omissions. Compare actual geometry on
  recompilation even when a previously distant wall becomes a boundary.
  Treat the seed as an absolute point for `freedom`. It grants no editable
  width.

### Grammar, limits and diagnostics

#### Keep existing names legal

In both element parsers follow the same-line check for `clear` in
`src/elements/room.ts` (lines 378–386). For `face` and each word of
`from walls`, require `ctx.peek(-1).line` and `ctx.peek(1).line` to
equal `ctx.peek().line`. A word followed by `=` or `(` starts no such
clause. Once the phrase matches, `at (x,y)` uses the usual point parser.
If `face` joins `KEYWORDS`, put it in `UNRESERVED_KEYWORDS` in
`src/grammar/tokens.ts` too. Test a binding reassignment `face = 1`
and a component call `face()` on the same and following lines, a clause
split onto the next line and a formatter round trip for each new form.

#### Count the work before doing it

Use `chargeSteps` in `src/expr.ts` against the existing 5,000,000 steps
shared across levels, instances and paper passes. A plan using neither
phrase pays zero additional steps. Set the current step site before each
phase. Reuse the same limits for provisional and final reads, charging both
when both run. Memo hits must pay the recorded work. For the new walks
charge one step per read, comparison, record or copied item unless an
existing helper already meters that work. Prepay bulk passes and sorts
by their counts. Never charge one unit for a list of arbitrary length.

Use **one new geometry limit** for A. Admit at most **2000 input
edges** `E` per arrangement, counting every standing band boundary
edge and every supporting axis edge before splitting, including any
extra links. Count coincident contributions before deduplication. A
standalone straight wall costs four band edges and one axis. Thus 400
such walls use all 2000 edges and 401 need 2005. Count actual edges on
polylines. There is no separate segment limit. The analysis guards in
`src/analyze/wall-faces.ts` stay local to that reader. Admission gives
no guarantee of finishing inside the shared step budget.

| Work | Prepayment per pass |
| --- | --- |
| Expand and pair B | Each wall and each seed counts as one element under `MAX_ELEMENTS = 5000` per storey. Pay per entry and point read, per endpoint record and per lookup. At most 10000 endpoints for B alone. Sort with `sortSteps(n)` from `src/room-tiling.ts` before sorting. Reject a third incident end without enumerating all pairs at that vertex. |
| Check B overruns | On a storey with a face wall, pay for each indexed segment, box visit, candidate pair and contact test in each direction, including ordinary walls. Pay before recording each witness or reporting its spans. Dense contacts can cost quadratic work. |
| Prepare A | Count the standing runs `S` including closing runs before materialising them. Each already requires an axis edge. Stop if this lower bound exceeds the combined allowance. Prepay `S(S−1)/2` box pairs (79800 for 400 runs). Reuse contacts for end candidates. Pay per candidate, scanned interval, band edge, link and end check, including repeated work inside small-set paths. Check the combined count before adding each edge. |
| Split and order | Pay `E(E−1)/2` before testing edge pairs (at most 1999000). Charge each cut on each edge before appending (at most two common points per straight pair), then `sortSteps` per cut list. Pay for each piece, owner, vertex, adjacency entry and both directed edges before allocation. |
| Walk and classify | Charge each directed visit, queue item, containment and winding edge read, neighbour or component merge and region label. Use iterative walks. An all-walks scan can be quadratic in pieces. Prepay each scan by its actual length. |
| Select and verify | Pay per seed, boundary read, candidate shape edge and intersection pair. Scanning 2000 edges for each of 3000 seeds alone would take 6000000 reads and must stop early. Keep one claim per face and one copy per accepted ring. Pay for every copied vertex, transformed point, dependency and diagnostic. Reuse the existing metered ring validity and overlap checks. |

Count the outputs of helpers **before** building them, by a conservative bound
or a charged count pass. No unmetered product of seeds, levels, shapes
or identifiers. Keep the existing `MAX_DRAW_UNITS = 300000` accounting
for resolved vertices and drawing, and the independent net limits of 2000
curves, 20 million probe work per room and 40 million work per storey read.
An omitted net measurement can still leave a valid room. Failed enclosure
work cannot.

#### Proposed diagnostic catalogue

A refusal is a compile error. Use `diag`, the relevant family in
`src/error-catalog/` and `relatedSpans`. Preserve the level, instance
and imported file. `src/diagnostics.ts` defines half-open UTF-16 spans.
Point at the expression the author can change.

| Code | Primary span and action |
| --- | --- |
| `E_ROOM_WALL_DEPENDENCY` | The premature room reference or competing wall derivation. Relate the `from walls` clause. Give explicit points or an independent room shape. |
| `E_ROOM_SEED_WALL` | The pair of coordinates, with the containing or touching wall as a related span. Put the point strictly on the room floor. |
| `E_ROOM_SEED_OUTSIDE` | The seed on declared ground or a void, or whose selected floor overlaps outdoor ground. Relate the conflicting shape. Leave the court unseeded. |
| `E_ROOM_NOT_ENCLOSED` | The point in the unbounded region, including a plan with no walls. Show one witnessed gap with its two endpoint spans and separation when available. Otherwise say the outside is reachable. Never guess a missing segment. |
| `E_ROOM_SEED_DUPLICATE` | The later seed, relating the earlier claim or overlapping explicit room. Show both seed points when present. Check for a missing divider or keep one claim. |
| `E_ROOM_WALL_SHAPE` | The offending arc, slanted edge, unrepresentable coordinate or seed whose ring pinches, has a hole, fails the two-region test, lacks a bounded axis face despite a closed floor or changes enclosure or outline after placement. Relate the responsible edge where known. Offer explicit room geometry. |
| `E_ROOM_WALL_LIMIT` | The first excess input edge or the seed requesting the arrangement. Give the combined edge count and its limit. Use an explicit room or simplify the wall set. |
| `E_WALL_FACE` | Missing, duplicate or invalid side, incompatible shape or extra clause, at the offending token. Write one side and a single straight axis-aligned run. |
| `E_WALL_FACE_CORNER` | The competing endpoint or collapsed run, relating the other end. Check sides and joint coordinates or supply centreline runs. |
| `W_WALL_FACE_OVERRUN` | Warning at the protruding end, relating the contacted wall. Show both endpoints, their signed difference and the excess past the far face. Check the corner coordinates and reference lines. |
| `E_WALL_FACE_GRID` | The face point that would move, relating the thickness. Give the computed half step and suggest a finer grid. |

Retain `E_WALL_THICKNESS`, `E_OUT_OF_RANGE` (±33554432 mm),
`E_ELEMENT_LIMIT`, `E_STEP_LIMIT` and `E_DRAWING_LIMIT` for their current
jobs. A group failure reports once, with at most two related spans and
one short hint. Preserve the 500-diagnostic guard. Use fixed descriptions
and formatted measurements, never an entire list of walls or a copied
source expression. Names and labels do not establish identity. Pay for
every emitted character and list item before copying. For `depends` use
its existing output meter and `omitted: "budget"`.

For example, a point on the kitchen's left face at `(720,3000)` should
report `E_ROOM_SEED_WALL` on that coordinate pair and relate the left
wall. Moving it to `(1000,3000)` removes the error. If the left exterior
wall is then removed, the latter point reports `E_ROOM_NOT_ENCLOSED`.
Neither case warrants an automatic edit to the building.

### Language budget

At the cited revision `spec.llm.md` has 29898 UTF-16 units with LF endings.
`test/llm-spec-drift.test.ts` requires the render to be **less than** the
30000 in `scripts/byte-caps.mjs`. That leaves 101 units. A minimal patch
to the element lines in `scripts/gen-llm-spec.ts` fits on paper. Counts
include the leading space of each insertion.

| Insertion point | Text | Units |
| --- | --- | ---: |
| Before the wall body | ` [face left\|right]` | 18 |
| After the wall comment marker | ` On one H/V run, face left is above for →.` | 42 |
| End of the room explanation | ` OR from walls at (x,y), H/V walls only.` | 40 |

Here H/V means horizontal or vertical. The literal pipe and the right
arrow each count once. `29898 + 18 + 42 + 40 = 29998`, leaving one unit
to spare. No sentence needs to be removed on this base. Recompute the
generated render including the keyword list on each implementation card.
Keep the ceiling. Put the worked survey, exclusions and diagnostics in
the [language reference](../../../language-reference.md). Change generators,
never their outputs by hand.

### Recommendation and delivery

Ship B's per-wall side and A's explicit interior point independently.
Together they preserve the survey, avoid duplicate polygon arithmetic and
keep the existing area and hosting contracts. Defer arbitrary-angle and
arc offsets, rooms with holes, any automatic partition repair, a circuit
statement, direct wall or seed editing and a tape-to-jamb origin. Leave
warning suppression, the old thick-wall association bug and facade tolerance
changes out of these cards. Keep the geometry dependencies, schemas and
baselines unchanged.

The owner agreed that rooms may be found from walls as an optional
form, the default unchanged, with ADR 0028 amended in the implementing
PR. The spelling and the ADR wording are proposals.

#### Independently mergeable cards

Each row has its own acceptance test. A geometry helper can land without
new syntax. Each syntax card must include its parser, resolver, printer,
catalogue, documentation and generated grammar changes together. Test A with
the seven ordinary centreline walls and B with the explicit rooms above.
Neither requires the other to merge.

| Card | Files and tests | Invariant |
| --- | --- | --- |
| B1. Convert measured runs | New `src/geometry/wall-by-face.ts` and `test/wall-by-face.test.ts`. Solve signed offsets and endpoint pairs. Cover all four written directions, reversal, inside and outside corners, 720/660, a flush 720 to 600 change, 210 on grids 5 and 10, a T, a third end, collapse and range edges. | Pure helper. The same physical face survives all eight rotations and reflections. No compiler path changes. |
| B2. Accept `face` after B1 | `src/ast.ts`, `src/elements/wall.ts`, `src/ir.ts`, `src/statement-print.ts`, `src/error-catalog/walls.ts`, `src/analyze/depends.ts` and the language files below. Test the explicit-room twin in `test/dims-auto-walls.test.ts` and `test/describe-walls.test.ts`, with doors, windows, locked wall impact and JSON re-import. | For the four exterior walls, SVG, `describe()` and `lint()` must be byte-for-byte identical to the correct centreline version. The original walls ending at 7160 give the same top dimension chain as the measured faces, with or without the partitions. |
| A1. Find and certify a cell | New `src/geometry/room-from-walls.ts` and `test/room-from-walls-geometry.test.ts` using `band.ts`, `free-ends.ts` and `intersect.ts`. Compare exact hand rings and free areas to `wallFaces` as a second reading of the same bands. Include the 60 mm link, stubs, a solid island, duplicated and split runs, a real gap, pinch, nested court and a missing side. | No grid fill, no wall movement, no parser changes. Every accepted ring passes the two-way floor comparison. |
| A2. Resolve a named point after A1 | Amend `docs/adr/0028-rooms-primary-derived-walls.md` in the A2 implementation PR. Update `src/elements/room.ts`, `src/ast.ts`, `src/ir.ts`, `src/ir/groups.ts`, `src/room-datums.ts`, `src/statement-print.ts`, `src/error-catalog/rooms.ts`, `src/analyze/depends.ts`, `src/edit.ts` and the language files. New `test/room-from-walls.test.ts` and cases in `test/step-budget.test.ts`. Check ordinary walls, the original and corrected polygon, doors, daylight, net, locks, refusals, provenance and final-storey validation. | Old missing-size errors stand. No cycle, phantom room, fabricated edit or lost seed after formatting. |
| AB. Pin the whole survey after A2 and B2 | A new `test/fixtures/rooms-by-face/` survey and explicit twin, `test/rooms-by-face.test.ts` and a downstream test in `packages/archlang-3d/test/`. Compare points, ring vertices, both area columns, four chains, hosts, access, Plan JSON round trip and 3D floor and wall footprints. | Same physical result as the explicit twin. No inferred bath door, vanished junction warning or automatic 70 mm extension. |

**B2 acceptance.** Take only the four exterior walls from the full
survey. Compare with four ordinary walls using the centreline endpoints
in the seven-wall calculation above. Hold ids, order, traversal,
thicknesses, settings and dimensions fixed. Compare the complete SVG
bytes and the serialised `describe()` and `lint()` results byte for
byte, with no filtering or normalisation. This test needs no A syntax.
Separately exercise the 1 mm miss, the mixed face and centreline joint,
both repairs, the flush thickness change and the reversed-side checks.
For the collinear 720/600 pair above, assert `E_WALL_FACE_CORNER` and
both endpoint spans for `face left` followed by `face right`. Restoring
the second `face left` must clear the error and leave the 60 mm axis step.

**A1 and A2 acceptance.** In A1 count the same bounded faces under
all eight rotations and reflections and transform each expected ring
with the input. Include the offset axes of the 720 to 600 joint and
the 400 versus 401 straight-wall admission boundary. In A2 remove the
divider between two claimed rooms, then remove an outside wall. Check
the two distinct errors and spans. Compare an upper stub with and
without the exterior wall below. Accept the same ring with 0.02 m²
less net floor, then reject a new partition splitting the enclosure.

For both syntax cards include `src/grammar/tokens.ts`, `scripts/gen-gbnf.ts`,
`scripts/gen-llm-spec.ts`, the language reference and affected grammar,
formatting, traversal and source-fix consumers. Pin the no-new-form law
over SVG, `describe()`, `lint()`, compile diagnostics, scenes and evaluation
steps on the existing corpus. Use `test/room-clear-byte-identity.test.ts`
as precedent. Inspect handwritten expectations, snapshots and editor tests
separately. Removing the conversion must break the corner and chain test.
Removing inference must break the seed-to-ring test.

Exercise both forms under two instances, a loop, a mirror, a quarter turn
and an upper level. Include empty, repeated and Chinese labels, exact face
points and points one unit either side, full and partial cuts, demolition,
an ordinary open plan and an extra collinear vertex. Vary each survey
measurement independently. Compare each changed plan to a separately
calculated explicit twin, counting extra and missing regions and ticks.
Fail a test on unexpected refusal. Paste each suggested correction and
compile it again with a changed thickness. For budgets generate
a long chain, a ring, dense crossings, thousands of seeds and a
60000-character binding.
Record the accepted and refused counts, maximum work, output bytes and
Linux time on each implementing card. No such timings are claimed here.
