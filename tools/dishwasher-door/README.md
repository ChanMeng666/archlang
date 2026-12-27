# Dishwasher door travel in plan view

The public package supplies enough geometry for this experiment. The equipment travel belongs to
the caller. The experiment stops here, with no change to the compiler, language or lint rules.

Run offline from a built checkout with Node. The last number is the **horizontal projection in mm
beyond the closed front** of this particular appliance. Both numbers below are synthetic.

```sh
cd tools/dishwasher-door
node check.mjs example.arch 1 dw 500 "Synthetic A"
node check.mjs example.arch 1 dw 501 "Synthetic B"
node check.mjs example.arch 1 dw
```

In [the example](example.arch), the 450 mm wide front runs from (0,600) to (450,600). The counter
starts at y=1100 and faces the dishwasher. The 800 mm door leaf swings from a hinge at (300,1900) up to (300,1100).
The pedestrian route runs along y=1100. At 501 mm the open door reaches all three,
even though the plan itself has no lint warnings.

| Caller travel | Closed | Open |
| --- | --- | --- |
| 500 mm | clear | clear, all three just touch |
| 501 mm | clear | overlap with `opposite`, `entry` and `walk` |
| omitted | clear | unknown, no projection assumed |

## Inputs and evidence

`node check.mjs plan.arch level dishwasher-id [travel-mm [source]]` reads one self-contained plan.
Use level 1 for a plan without level blocks. Select the exact furniture id, including the instance
prefix for a placed component. Labels need not be unique. Travel takes a positive decimal number.
The optional source identifies the measurement or assumption and defaults to `caller`. Without travel,
both travel fields are null. No brand, footprint, catalogue clearance or `clear front` supplies it.

- `describe().furniture` identifies the dishwasher and its final rotation on the selected floor.
  `resolvePlan()` supplies the placed rectangles in plan coordinates. Their dimensions already include
  the instance transform. At 0°, 90°, 180° and 270° the front faces down, left, up and right respectively.
- `closed.bounds_mm` is the footprint. `open.bounds_mm` adds a full-width rectangular strip in front.
  The script tests each against every other furniture box and the swept quarter-discs from
  `doorLeaves()`, including both leaves of a double. `doors_without_swing` counts doors excluded
  because they have no such sector.
- Each `describe().routes` polyline counts even when hidden. A nonzero segment must enter the
  interior. The script assumes no route width, infers no walking path and does no rerouting.
  An edge or corner touch alone is clear. Tests use a 0.000001 mm inset for numerical noise.

Each state counts an obstacle once. `open.new_count` counts those added by opening.
`hits` lists up to 16 per state and `omitted` counts the rest. The zero-based `index` identifies
the storey's resolved element, or its `routes` row for a route. A hit id over 128 UTF-16 units
is null. The selected id and source are each limited to 128 units.

The host accepts a file up to 1 MiB, up to 5,000 levels, 5,000 elements and 20,000 route segments
on the selected level, subject to the package's own limits. Exit 0 gives a report, including
`unknown`. Exit 1 gives the first plan error code. Exit 2 means a file, argument or measurement
limit prevented a comparison.

This is a 2D intersection experiment. It cannot say whether objects meet in height, a panel
clears a handle, a wall separates the objects or a person can pass. It applies no professional
standard and makes no compliance claim. The [counterexamples](../../test/tools-dishwasher-door.test.ts)
also cover turns, reflections, upper floors, slanted swings and a route grazing a corner.
