# Stools and countertop overhangs on a kitchen island

**Proposal for [#2780](https://github.com/ChanMeng666/archlang/issues/2780).**
The new syntax in these examples isn't available in ArchLang yet.

On [your five-sided island](https://github.com/ChanMeng666/archlang/issues/2778),
the last corner joins back to the first. That sloping side measures about
1,329 mm. I'd put **two stools** there, facing the island. Three would leave
only 443 mm per person.

```arch static
plan "Breakfast on the diagonal" {
  units mm
  furniture island id=kitchen_island polygon
    (0,483) (0,0) (2007,0) (2007,1422) (940,1422)
    seating edge from (940,1422) to (0,483) stools 2 overhang 300
}
```

- **Pick both ends.** Cut a corner elsewhere and the stools stay put.
  Bend this edge and ArchLang would ask you to pick a side again.
- **Measure the finished top.** The cabinets stop 300 mm short of that
  edge to leave knee room. The top stays where you drew it.
- **Measure walking space from the backs of the stools.** Add
  `clear behind 900` to ask for 900 mm of free floor there.

Did you measure the five points at the edge of the countertop or at
the cabinet faces?

---

## Design details for review

This builds on [polygon furniture in #2783](https://github.com/ChanMeng666/archlang/pull/2783).
Its [tests](https://github.com/ChanMeng666/archlang/blob/0f1cd4f53d2fd4481d848f69fa67d29c0e16625c/test/polygon-furniture.test.ts)
use the same five points, with a variable for depth. In that proposal,
`furniture island polygon` closes straight edges in perimeter order and
accepts `label` and `in <room>`. Its points supply size and orientation.
**Every `seating` line below is a further proposal.**

### 1. Which edge survives an edit?

**Recommendation.** Use the familiar `top`, `right`, `bottom` and `left`
on a rectangle, as in `door on hall.bottom` or `window on hall.right`.
Read them locally, before turning or mirroring the island.
On a polygon, give both ends of one straight edge. Here the upper right
corner has been clipped. The seating line is unchanged.

```arch static
plan "Same seats after a corner cut" {
  units mm
  furniture island id=kitchen_island polygon
    (0,483) (0,0) (1907,0) (2007,100) (2007,1422) (940,1422)
    seating edge from (940,1422) to (0,483) stools 2 overhang 300
}
```

**Alternative.** `seating edge 4` is short and follows the zero-based
`segment 4` on a wall. It picks the diagonal in the original plan and
the horizontal bottom edge in the edited plan. Both plans have an
edge 4, so a range check would miss the switch.

Reuse the [wall selector](../../../../src/segment-select.ts) rule that exactly
one segment must match. Compass selectors miss diagonals, and
`segment containing hall.bottom` needs a room edge. A door or window
`on <wall> at 50%` follows a distance along the whole wall, which can
change when another corner moves.

Evaluate and snap both endpoints like the outline, then match the pair
in either order against adjacent corners after `effectiveVertices`, including
the closing pair. An extra point at (470,952.5) on the diagonal disappears.
A bend at (470,1000) survives. Point to the clause and report “Those corners
no longer share a straight edge. Choose the two ends of one edge.”
Never pick the nearest edge. Shared `let` expressions can move a corner
and its reference together.

### 2. What does the size include?

**Recommendation.** Keep the finished countertop as the footprint.
Here is the two-sided example from #2780.

```arch static
plan "Breakfast around the corner" {
  units mm
  furniture island at (1500,1700) size 2000x1400
    seating bottom stools 3 overhang 300
    seating right stools 2 overhang 300
}
```

The top ends at x = 3500 and y = 3100. The cabinet ends at x = 3200
and y = 2800, leaving a 1700 × 1100 mm base. Move each selected line
inward **perpendicular** to its edge and intersect the inside half-planes.
The two recesses meet at one corner. On the five-sided top the cabinet
line runs parallel to the diagonal, exactly 300 mm from it, though
its intersections with the left and bottom sides move about 424 mm.
Reject an inset that collapses the base or removes an edge.

**Alternative.** Treat the dimensions as cabinet sizes and extend the top.
That suits a cabinet order but makes this top 2300 × 1700 mm. Adding
seating would push the countertop 300 mm into each adjoining aisle.

### 3. Where does free floor begin?

**Recommendation.** Give each stool a proposed 400 × 400 mm footprint,
with its inner edge touching the top in plan. Take its outer edge as
the back. From there, measure a strip one stool wide straight out
to the first obstacle on that storey. Here a 100 mm wall runs parallel
to the diagonal.

```arch static
plan "A wall behind the stools" {
  units mm
  furniture island id=kitchen_island polygon
    (0,483) (0,0) (2007,0) (2007,1422) (940,1422)
    seating edge from (940,1422) to (0,483) stools 2 overhang 300 clear behind 900
  wall id=w interior thickness 100 { (1,2362) (-939,1423) }
}
```

The wall centreline is about 1,328.65 mm from the countertop edge.
Allow 50 mm to its near face and 400 mm for the stool. That leaves
**878.65 mm** of free floor.
The proposed warning would say “The wall leaves 879 mm behind the stools.
You asked for 900 mm.” Changing the wall endpoints to `(1,2402) (-939,1463)`
leaves about 907 mm. The check would report the full 900 mm requested
and the warning would disappear.

**Alternative.** Measure from the countertop. That is easy to survey,
but the same wall would pass with 1,279 mm, counting the floor occupied
by the stools as walking space.

Extend [the declared clearance rule](../../../../src/lint/rules/furniture-relations.ts)
(`furn-clear-declared`, `W_FURN_CLEAR_FRONT`). For the row, `clear behind`
would declare `clear front` on the face towards the aisle. A round
stool has no intrinsic front and no catalogue `W_FURN_CLEARANCE`
minimum. Today's strips follow the plan axes. Use the edge's axes for the
[strip measurement](../../../../src/furniture-relation.ts), including
wall bodies, solid furniture, sized columns and door swings. Take the
shortest result across the stools, capped at the requested depth.
Touching the strip boundary alone passes. Omit the clause to skip
this measurement.

With or without that clause, feed the top and each stool as obstacles to
`W_PATH_TOO_NARROW` and `W_ROOM_NO_CLEAR_PATH`. Those rules check
routes and room access. A clear route elsewhere can bypass this row.

### 4. How many stools fit on a slope?

**Recommendation.** Keep the written count. Divide the full edge length
into equal places and put each centre halfway along its place, 200 mm
outward. Use the outline's winding to find the outside. The sitter looks
inward, even on a mirrored island. Keep that direction in the model
because the round symbol alone can't show it.

```arch static
plan "Trying a third stool" {
  units mm
  furniture island id=kitchen_island polygon
    (0,483) (0,0) (2007,0) (2007,1422) (940,1422)
    seating edge from (940,1422) to (0,483) stools 3 overhang 300
}
```

The diagonal spans 940 mm horizontally and 939 mm vertically. With two
places the centres project onto it at 332.16 and 996.49 mm from the
named start. With three, show this proposed warning on `stools 3`.

> Three stools on this 1,329 mm edge leave 443 mm per person.
> Allowing 600 mm each would take 1,800 mm. Try `stools 2`.

That edit restores 664 mm per place. The proposed 600 mm allowance
leaves 100 mm on each side of a 400 mm stool. It's a planning aid.
Compare before rounding. At 600 mm or more, pass. Below 600 mm, warn
while the stools still fit. Below 400 mm (four stools here), reject the
overlap before drawing.

**Alternative.** Choose the count automatically, as `bar_counter` does.
That saves a number but can silently lose a seat after a small edit.
Here the author can judge whether three close seats are useful.

### A check against the original drawing

In #2783 a 200 × 200 mm bin at `(50,1050)` fits in the empty corner of
the island's bounding box. Keep that result without seating. With two
stools, their centres should be near (563.65,1328.75) and (93.65,859.25).
Now the bin overlaps the second stool at (94,1055). Moving the bin to
`(50,1200)` clears both stools while staying inside the same box.
`W_FURNITURE_OVERLAP` should flag only the middle case.

## Suggested implementation

1. **One seated edge.** Support the diagonal example and any one side
   of a rectangle, including spacing and optional clearance. Carry that
   row through all the outputs below. Reject a second row explicitly.
2. **Several seated edges.** Accept #2780's two rows together. Resolve
   the cabinet outline once, reject repeated edges even if reversed,
   and check stools and free strips across rows at shared corners.

| Area | Change to review |
| --- | --- |
| Grammar | Extend `src/elements/furniture.ts` and the furniture node with repeatable `seating` clauses. Keep source spans for errors. Support expressions, formatting and rename. Require a positive integer count, a nonnegative overhang and a positive depth if given. Report unsupported combinations at the clause. |
| Geometry and checks | Resolve once in local coordinates. Carry the sides, corners, stool footprints and normals through turns, reflections and each instance. Share the actual shapes with overlap, wall, door, stair, void, room, walking and repair checks. Keep seats attached during repair. Extend `W_SEAT_DRAWN_TWICE` to manual duplicates. |
| `describe()` | Keep one furniture entry. Add an optional `seating` list with endpoints, count, overhang, stool centres and inward directions, and requested and measured clearance when declared. Include the cabinet outline. Copy nested points and report omitted measurements. |
| Plan drawing | Draw a solid countertop edge, a dashed recessed cabinet face and the existing round stool marks. Replace the rectangle's stock overhang line. Retain its sink or hob. Polygon tops stay plain. Include the stools in drawing bounds and cost. |
| 3D | In `packages/archlang-3d`, build the seated top and base from their outlines and place stools at the same centres. The bounding block recorded in #2783 would cover part of the seating area. Record assumed heights. |
| Plan JSON | Add optional `furniture[].seating` to version 1. Store the side or both points, count, overhang and optional clearance. Validate before emitting source. Recompute derived geometry on import. Extend the polygon reader and writer before their early returns. |
| Embedded player | The parser and drawing ship in the player. Share the outline and stool code, keep 3D separate and compare gzip bytes with `npm run size:embed` before and after each step. Recover space on that path if needed. Leave `embedPathBudget` unchanged. |

**First version.** Limit seating to `island` with `at … size` or a convex
straight-sided polygon. Leave concave outlines, curved runs, custom stool
sizes, moving stools under the top, automatic counts and other furniture
families for later. No claim about structural support or code compliance.

**Acceptance checks for implementation.** Use the examples above, reverse
the ring and place the same kitchen twice, turned and mirrored on different
storeys. Check exact spacing and clearance boundaries, a split edge,
the warning fixes, formatting and Plan JSON round trips.
Charge work before expanding seats or obstacle lists and keep
diagnostics bounded. Plans without `seating` should keep byte-identical
drawings, `describe()`, lint and Plan JSON.
