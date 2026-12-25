# turning-space (experimental)

How large a circle lies on each room's free floor, and does one of a diameter **you assume** fit?
A worked example outside the compiler, from public facts. It adds no rule, command or diagnostic.
**It claims compliance with no code or standard**: it has no default diameter, and `fits` says that a
circle fits a drawing, not that a room is accessible.

```sh
npm install @chanmeng666/archlang
node turning_space.mjs example/edges-1400.arch --diameter 1400 --diameter 1600
```

It needs a version whose `describe(source, { facts: ["quantities"], netFloorRings: true })` gives
`net_floor_rings`; without them every room is `measured: false`. A plan that imports files goes through
`turningSpace(source, diameters, { world })`. Exit 0: the plan was read, whatever the answers. 1: it does
not compile. 2: a usage error.

## What the experiment found

Public facts are enough to say `fits`, on the floor as drawn. They are not enough to say `does-not-fit` in
many furnished rooms: a piece has a box and no outline, and what lies past an opening is not measured.

| What is missing | Here | Should it come from the core? |
|---|---|---|
| Which edges of a net floor have no wall, and which are a doorway | worked out from the outline, the walls and the openings | the one general geometric fact worth weighing, once a second outside reader needs it |
| A piece's real outline | takes the box. `FILLS_ITS_BOX` lists the symbols that fill it | the drawing has it (`toScene`), not tied to the piece's id. Weigh it with the first |
| Which pieces hang above the floor or lie flat on it | its own lists, `ABOVE_FLOOR` and `NOT_IN_THE_WAY` | the catalogue knows and exports nothing. A list is cheap, so not yet |
| Where a piece stands: `describe()` gives no position | reads `resolvePlan()` | no, that call is public |
| Free height for knees and toes, the height of a hung piece | counts a standing piece as solid, names a hung one | no, the language does not have it |
| Floor taken by a bifold, barn, sliding or garage door | none. Lists the door under `doors_without_a_swing` | no |
| Which figure applies, and what may overlap it | nothing | no, that is yours |

## What it measures

The free floor is the net floor, walls out, less furniture, columns, stairs, lifts, floor voids and fences.

| Field | Meaning |
|---|---|
| `free_area_m2` | the net floor under no box. `null`: too many pieces to cut up. With `free_area_is_approximate`, arcs were read as chords of 1° |
| `largest_circle` | bounds on the diameter and one place for the centre, `doors_not_counted` and `clear_of_door_swings` |
| `obstacles`, `above_floor` | what stands on this floor, and what hangs over it. No obstacle can also mean no furniture drawn yet |
| `open_edge_mm` | how much of the floor's edge has no wall along it |
| `assumed` | per diameter, a `result` and its reasons in `because` |

| `result` | When |
|---|---|
| `fits` | a circle that wide lies on the free floor, off the door swings. With `piece-above-floor`, only partly under a hung piece |
| `depends` | only if the floor under a door's swing counts (`door-swing`). The caller decides that |
| `does-not-fit` | none lies on it, and no fact above could change that |
| `unknown` | one could: `furniture-measured-as-box`, `doorway`, `floor-goes-on` or `search-stopped` |

- `furniture-measured-as-box`: without the pieces of unknown outline, a circle might fit. A piece that fills its
  box counts less 20 mm, or a twentieth of its short side, all round, for its rounded corners.
- `doorway`, `floor-goes-on`: through a way `g` wide, a circle of diameter `D` can reach out by at most
  `D/2 - sqrt(D²/4 - g²/4)`. A room short by more than twice that is `does-not-fit`.
- The bounds end 0.1 mm apart (`precision_mm`), and a diameter between them counts as fitting. The search stops
  at a count of readings, never at a time. Cut short, its bounds stay true and it says `search-stopped`; a room
  it did not reach is `measured: false` with the reason in `missing`.

**Not read:** clear height. A circle can lie under a low sloped roof (`describe()` has the opt-in `headroom`
fact for that). Nor handles, skirting or anything else not drawn.

## Edges, for two assumed diameters

1400 and 1600 are numbers picked for this example. `example/edges-1400.arch` and
`example/edges-1600.arch` are one plan with one number changed. For the plan's own `d`:

| Room | Clear size | Largest circle | Result |
|---|---|---|---|
| `exact` | `d` wide | `d` | `fits` |
| `short` | `d - 1` wide | `d - 1` | `does-not-fit` |
| `bend_fits` | an L, both arms about 0.854 `d` wide | `d` or a little more | `fits`, in the bend. No arm is `d` wide |
| `bend_short` | the same, arms 1 mm narrower | under `d` | `does-not-fit` |
| `island` | 0.8 `d` clear round a square block | 0.937 `d` | `does-not-fit`, with more than 5 times the circle's area free |
| `door_in` | `d` by `d + 300`, the door opens in | `d`, or far less off the swing | `depends` |
| `open_a`, `open_b` | each `d - 200` wide, no wall between | `d - 200` | `unknown` |

An area cannot answer the question, nor can a width.

`test/tools-turning-space.test.ts` holds the script to this table, to hand-worked circles and to a second,
slower search. Nothing here is part of the npm package, and the core never reads it.
