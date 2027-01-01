# A wall oven and microwave in one tall cabinet

**Proposal for [#2782](https://github.com/ChanMeng666/archlang/issues/2782).** I'd keep
your `tall_cabinet` and list its sections from the floor up. You'd see one cabinet on
the plan and count it once on the printed list. In 3D you'd see the drawer, wall oven,
microwave and double doors above, all in one continuous case.

**Proposed `.arch` file.** The `sections` block is new syntax for discussion. The room
size and the request to keep 900 mm free in front are examples.

```arch static
plan "Kitchen" {
  units mm
  schedule fixtures
  room id=k at (0,0) size 5273x3600 uses kitchen
  furniture tall_cabinet at (4623,0) size 650x915 rotate 90 clear front 900 in k
    sections height 2400 {
      drawer height 300
      oven height 600
      microwave height 450
      cabinet height 1050
    }
}
```

The oven starts 300 mm above the floor, the microwave at 900 mm and the cupboard at
1350 mm. To raise both appliances by 50 mm, change the drawer to 350 and the cupboard
to 1000. The top stays at 2400 mm and the plan stays the same.

**To use the example today**, omit the whole `sections` block. That gives you the
right footprint with a plain cabinet in 3D. A separate `oven` stands on the floor and
a `microwave` comes on a cart. Placing them together can trigger an overlap warning.

## Design notes

### A. Sections in a tall cabinet

The example keeps the order and heights of the issue's proposed `appliance_tower`.
Reusing `tall_cabinet` preserves its symbol, orientation and checks.
Starting the block with `sections height` leaves a separate `height` statement free
to set the building's default storey height.

### B. A base and height on any piece

**Alternative proposal.** Replace the cabinet and its block with these four lines.
Each `above` gives the bottom edge relative to the local finished floor. Each
`height` gives the piece's own height. They come as a pair.

```arch static
furniture drawer at (4623,0) size 650x915 label "Drawer" rotate 90 in k above 0 height 300
furniture oven at (4623,0) size 650x915 rotate 90 clear front 900 in k above 300 height 600
furniture microwave at (4623,0) size 650x915 rotate 90 in k above 900 height 450
furniture cabinet at (4623,0) size 650x915 label "Doors" rotate 90 in k above 1350 height 1050
```

**I'd start with A.** B has simpler syntax and works for other furniture, including
independently mounted items. It still needs a way to say which pieces share a case,
move together and count once.

### What changes in this kitchen

With either proposal the written `size` stays 650 mm across the page and 915 mm down.
At `rotate 90` the 915 mm front faces left.

| Result | A. One cabinet | B. Independent pieces |
| --- | --- | --- |
| Plan | One tall-unit symbol with its diagonal cross. | Four symbols in the same box. The last can hide the others. |
| Collisions | One solid footprint for overlaps, doorways, walking routes and repair. | Two pieces with explicit ranges collide only if they overlap in plan and in height. The oven and microwave can touch at 900 mm. |
| Operating space | Measure `clear front` once across the entire cabinet. Every section shares it. None adds a default depth. | Measure each piece's own request. Only the oven asks for 900 mm here. With aligned fronts the deepest request must fit. |
| `describe().furniture` | One `tall_cabinet` row with `height_mm` and ordered `sections[]`. The oven entry is `{kind: "oven", base_mm: 300, height_mm: 600}`. | Four rows, each with its own ID, `base_mm` and `height_mm`. |
| Fixture schedule | One `pantry` (the canonical family), count 1. A label such as `"Oven + microwave"` can distinguish it from plain storage. | One each of `drawer`, `oven`, `microwave` and `cabinet`. The first and last are custom categories. |
| 3D preview | A drawer pull, glazed oven door and handle, microwave window and controls, then paired doors. One case surrounds them. | Fit each model to its own range. Custom pieces are boxes. Resizing the microwave would shrink its cart too. Built-in fronts and continuous sides need extra instructions. |
| Shorten only the cupboard to 1000 mm | Reject the block. Report “Sections total 2350 mm. Cabinet height is 2400 mm.” Report excess the same way. Never stretch a front or fill a gap. | The top ends at 2350 mm. There is no cabinet total to check. Gaps are legal. Overlapping pieces would warn. |

The printed `schedule fixtures` table and `describe().schedule_fixtures` share the
[per-storey grouping rule](../../../../src/fixture-schedule.ts). Two ovens in A appear
only in the cabinet's section list. In B two ovens with the same label in the same
room give one oven row with count 2.

### Constraints on an implementation

- **Plan.** [ADR 0021](../../../adr/0021-plan-first-view-deprecated.md) and the
  [height rule](../../../agents/iron-laws.md#language--geometry) keep heights as data.
  The opt-in headroom contours and ridge, room schedule cells (RM-D188) and lifted
  garage door panel (RM-D397) do not cover furniture. Neither proposal prints heights
  or changes a symbol by height. Hiding or dashing pieces at a cut height in B would
  need a new exception. Drawing options must never change the facts.
- **Checks.** A retains [declared clearances](../../../adr/0029-furniture-relations.md)
  and the tall-unit window check. B would need a shared range test for lint and repair.
  Keep today's category test (`collidesInPlan`) when either range is unknown. Retain
  solid footprints for standing space, doorways and walking routes. A vertical gap
  between two appliances says nothing about whether a person fits.
- **Data.** A accepts a nonempty list of the four kinds shown, with repeats. Reject
  nested blocks and unknown kinds. For both options use the height checks in
  `src/datum.ts` for positive heights, nonnegative bases and in-range tops. Sum A's
  lengths in integer micrometres after expression evaluation. Point errors at the
  offending clause. Charge each entry before allocating it
  ([ADR 0022](../../../adr/0022-exact-decisions-and-bounded-input.md)).
- **Preview.** [ADR 0030](../../../adr/0030-3d-as-downstream-package.md) keeps 3D in
  `packages/archlang-3d`. Pass resolved sections from `resolvePlan()` through `Scene3D`.
  Place the case on the local finished floor and turn all fronts together. The written
  height replaces the [2100 mm pantry default](../../../../packages/archlang-3d/src/mesh/t0-utility.ts)
  for this instance. Omit the cart and any hob. Record assumed details such as the
  paired doors in `assumptions[]`.
- **Embedded page.** Estimated gzip growth is **0.5–1.0 kB for A** (block reader,
  kinds, height checks and total) and **0.2–0.5 kB for B** (two values and range
  checks). For scale, the [stair rail](stair-rail.md#playground-bytes) and
  [garage door](sectional-door-lift.md#playground-bytes) prototypes added 206 and
  321 bytes. Neither proposal has been measured. The estimates cover the
  [compiler path](../../../../src/compile-path.ts). `describe()`, lint, repair and 3D
  load separately. Measure before and after with `npm run size:embed` at implementation
  time and keep the existing budget.

### Suggested first version

1. **Try the four fronts in the 3D package alone.** Use a test fixture with the
   example's dimensions. Check the boundaries at 0, 300, 900, 1350 and 2400 mm,
   the left-facing handles and the continuous sides. This needs no public syntax.
2. **Connect A end to end.** Allow `sections` only on rectangular
   members of the `pantry` family (`tall_cabinet`, `pantry`, `larder`). Preserve
   sections through formatting, Plan JSON, `describe()` and the preview. Check a
   second oven, a turned and mirrored instance upstairs, short and overfull stacks,
   and a solid obstacle exactly 900 mm in front (clear) then 899 mm (`W_FURN_CLEAR_FRONT`).
   Plans without the block must keep byte-identical drawings, diagnostics, facts,
   lint and 3D output.

Leave polygon cabinets, general furniture offsets, warming drawers, side-by-side bays,
separate appliance purchasing lists, door travel and installation or ventilation
checks for later.
