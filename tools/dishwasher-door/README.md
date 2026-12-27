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

## Which edge opens

`describe().furniture` identifies the appliance and its final rotation. `resolvePlan()` supplies
its rectangle in plan coordinates, already transformed. The output names the `front_edge`
used for the projection. At 0°, 90°, 180° and 270° it is `bottom`, `left`, `top` and `right`
respectively. The drawing default for a missing rotation is 0° (bottom front). This is the
convention for an ordinary `at` placement, including a freestanding one.

If public `lintWithCoverage()` reports `W_FIXTURE_BACK_TO_ROOM` for the selected appliance, the tool
leaves `front_edge` and `rotate` null. The closed footprint is still measured. The open state
is `unknown` with reason `front-not-established`. When instances or loop copies share a
statement, public `impact()` against an empty plan supplies the warning's element id.

The same unknown result applies when the check skipped the polygon room containing the
appliance's centre (including its boundary) or ran out of work on the selected floor.
Only a written `rotate` (including zero), `against wall` or `against <room>.<edge>` supplies
the front in that case. A plan budget stop names the affected codes. A furniture budget
stop names only the family, so the tool treats that floor conservatively. It also leaves
the front unknown if locating the centre would require over 20,000 skipped polygon edges.

With coverage, a centered placement needs an explicit `rotate` or `facing`. The tool reads
the selected statement with `parse()` to distinguish explicit zero from an absent turn.
It accepts a derived turn and the upright default at the top edge. An implicit `anchor top`
needs a wall on the floor and no `W_FIXTURE_FLOATING` for this piece. At a corner a local zero
can also mean the compiler could not choose a backing wall. The tool conservatively leaves
that case unknown, even if only the top wall backs the corner. Use a single edge, an explicit
turn or `against wall` to make the intended front clear. Rotating or reflecting the entire
component cannot establish a missing local direction.

## What counts

- `closed.bounds_mm` is the footprint. `open.bounds_mm` adds a full-width rectangular strip in front.
  Both states test furniture boxes on this floor. Overlapping rugs and carpets (`underlay`) and
  hanging pieces such as wall cabinets (`above-floor`) appear separately in `not_counted.items`.
  The [turning-space lists](../turning-space/turning_space.mjs) supply these assumptions.
- `doorLeaves()` supplies the swept quarter-discs, including both leaves of a double.
  `doors_without_swing` counts excluded types such as pocket doors. The tool does not
  measure the moving panels of folding (`bifold`) or garage doors. A hinged or double door
  without a host wall goes in `unhosted_swing_doors` instead. Its sweep is unknown. A known
  overlap still counts, otherwise the measured state is `unknown` with reason `unhosted-swing`.
- Each `describe().routes` polyline counts even when hidden. A nonzero segment must enter the
  interior. The script assumes no route width, infers no walking path and does no rerouting.
  An edge or corner touch alone is clear. Tests use a 0.000001 mm inset for numerical noise.

Each state counts a known obstacle once. `open.new_count` counts those added by opening.
`hits` and `not_counted.items` each list up to 16 items per state with independent totals and
`omitted` counts. Each item's `category` is the furniture category, door kind or route kind.
The zero-based `index` identifies the storey's resolved element, or its `routes` row for a route.
An item id or category over 128 UTF-16 units is null. The selected id and source are each
limited to 128 units.

The host accepts a file up to 1 MiB, up to 5,000 levels, 5,000 elements, 5,000 instances and
20,000 route segments on the selected level, subject to the package's own limits. It refuses
to scan more than 50,000 diagnostics from either lint or impact. Exit 0 gives a report,
including `unknown`. Exit 1 gives the first plan error code. Exit 2 means a file, argument or
measurement limit prevented a comparison.

**Walls, columns and stairs are not checked as obstacles.** The tool does not check whether
a wall separates objects, their heights coincide, a panel clears a handle or a person can
pass. It applies no professional standard and makes no compliance claim.
The [counterexamples](../../test/tools-dishwasher-door.test.ts) include a seeded comparison
against polygon clipping and a real Node process for each exit code.
