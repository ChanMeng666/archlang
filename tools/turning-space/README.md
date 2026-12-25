# turning-space (experimental)

How large a circle lies on each room's free floor, and does one of a diameter **you assume** fit?
A worked example outside the compiler: it reads public facts and adds no rule, no command and no
diagnostic. It holds no regulation's figure, so it gives no default diameter. `fits` says that a
circle fits a drawing. It does not say that a room is accessible, or that anyone can turn in it.

```sh
npm install @chanmeng666/archlang
node turning_space.mjs example/edges-1400.arch --diameter 1400 --diameter 1600
```

It reads `describe()`'s `net_floor_rings`, so it needs a package version whose
`describe(source, { facts: ["quantities"], netFloorRings: true })` gives them. On an older one every room
is `measured: false`. The command reads one file. For a plan that imports others, call
`turningSpace(source, diameters, { world })`.

Exit 0 means the plan was read, whatever the answers. 1 means it does not compile, 2 is a usage error.

## What it measures

The free floor is the room's net floor, walls already out, less furniture, columns, stairs, lifts,
floor voids and fences. Per room:

| Field | Meaning |
|---|---|
| `free_area_m2` | the net floor under nothing. `null`: too many pieces to cut up. Arcs are read as chords of 1° |
| `largest_circle.doors_not_counted` | bounds on the largest circle's diameter, and one place for its centre |
| `largest_circle.clear_of_door_swings` | the same, off the floor that hinged and double leaves sweep |
| `obstacles` | what stands on this floor. Empty can mean an empty room or a plan with no furniture yet |
| `open_edge_mm` | how much of the floor's edge has no wall along it |
| `assumed` | one row per diameter: a `result` and its reasons |

| `result` | When |
|---|---|
| `fits` | a circle that wide lies on the free floor, clear of the door swings too |
| `depends` | only if the floor under a door's swing counts (`door-swing`). The caller decides that |
| `does-not-fit` | none lies on it, and what is missing cannot change that |
| `unknown` | a fact is missing: `floor-goes-on`, `search-stopped` or `obstacle-without-size` |

`floor-goes-on`: past an edge with no wall, or a cased opening, the next space may lend the circle
floor. Through a gap `g` wide, a circle of diameter `D` can reach out by at most
`D/2 - sqrt(D²/4 - g²/4)`. A room short by more than twice that is `does-not-fit`. Doors count as closed.

The bounds end 0.1 mm apart (`precision_mm`), and a diameter between them counts as fitting. The
search stops at a count of readings, never at a time. A room that needs more keeps bounds that are true and
further apart, and `search-stopped` where they do not settle the diameter. A room with no figures is `measured: false`,
with the reason in `missing`.

## Edges, for two assumed diameters

1400 and 1600 are numbers picked for this example. `example/edges-1400.arch` and
`example/edges-1600.arch` are one plan with one number changed. For the plan's own `d`:

| Room | Clear size | Largest circle | Result |
|---|---|---|---|
| `exact` | `d` wide | `d` | `fits` |
| `short` | `d - 1` wide | `d - 1` | `does-not-fit` |
| `bend_fits` | an L, both arms about 0.854 `d` wide | `d` or a little more | `fits`, in the bend. No arm is `d` wide |
| `bend_short` | the same, arms 1 mm narrower | under `d` | `does-not-fit` |
| `island` | 0.8 `d` clear round a table | 0.937 `d` | `does-not-fit`, with more than 5 times the circle's area free |
| `door_in` | `d` by `d + 300`, the door opens in | `d`, or far less off the swing | `depends` |
| `open_a`, `open_b` | each `d - 200` wide, no wall between | `d - 200` | `unknown` |

An area cannot answer the question, nor can a width.

## Facts that are missing

| Missing | What the script does | Where it would come from |
|---|---|---|
| Where a piece stands: `describe()` lists furniture without a position | reads the footprint from `resolvePlan()` | public already, in the other call |
| Which edges of a net floor have no wall | works it out from the outline and the walls. A curved edge on the outline counts as open | a general geometric fact, if more than one outside reader needs it |
| Which pieces hang above the floor or lie flat on it | keeps its own list, `NOT_IN_THE_WAY`, and prints what it left out as `not_counted`. `--ignore rug,mirror` replaces the list | the catalogue knows, and exports nothing |
| A piece's real outline | takes its whole rectangle, so a round table blocks its corners too | not in the language |
| Free height for knees and toes under a table, a basin or a worktop | counts the piece as solid | not in the language |
| The floor that a bifold, barn, sliding or garage door takes | none, and lists the door under `doors_without_a_swing` | not in the language |
| Handles, skirting, radiators or anything else not drawn | nothing | the plan |
| Which figure applies, and what may overlap it | nothing | you |

`test/tools-turning-space.test.ts` holds the script to the table of edges, to hand-worked circles and to a
second, slower search. Nothing here is part of the npm package, and the core never reads it.
