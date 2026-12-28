# Follow one stair from the plan to the section

In [stair.arch](stair.arch), the landing of `st` and the floor of L−1 start at the same
elevation. Raise just that floor by 280 mm. Its window and slab move up 280 mm. The landing,
the door on it and both ends of the stair stay put.

Run the [worked check](check.mjs) from the repository root after installing the workspace dependencies.

```sh
npm run build
npm -w packages/archlang-3d run build
node tools/stair-elevations/check.mjs
```

The script takes no arguments. It checks four versions of this drawing and a refused section,
and exits nonzero on a failed reading. The cuts and vertex probes are specific to this fixture.
Both packages are read through their public exports. The tool writes no files.
The [3D package test](../../packages/archlang-3d/e2e/pack.e2e.ts) runs this same command
in CI after both packages have been built.

## Work it out on paper

All dimensions below are in mm. Absolute means relative to the finished floor of L0, the
explicit `datum level 0`. Each storey's local zero is its own finished floor. For a local
height `h` on a floor with base `E`, the absolute elevation is `E + h`.

The two flights and their shared landing are the ones in
[the one-stair check](../../packages/archlang-3d/test/stair-one-reading.test.ts).
The up and down drawings of `st` connect L−2 and L0. The door `front` belongs to L−2,
even where its sill is level with L−1. There is no stair stop on L−1.

Start at L0 and subtract the storey heights going down. L−1 is `−middle` and
L−2 is `−middle − (rise − middle) = −rise`. The two flights have 14 risers each.
The landing is 14/28 of the climb above L−2. Add the default 2100 to get the door head.

| Case and only edit from the starting plan | L−2 base | L−1 base | L0 base | One riser | Local sill / head on L−2 | Absolute landing / door head |
|---|---:|---:|---:|---:|---:|---:|
| negative, as written | −5600 | −2800 | 0 | 5600 / 28 = 200 | 2800 / 4900 | −2800 / −700 |
| split, set `middle = 2520` | −5600 | −2520 | 0 | 200 | 2800 / 4900 | −2800 / −700 |
| lower, set `rise = 5880` | −5880 | −2800 | 0 | 5880 / 28 = 210 | 2940 / 5040 | −2940 / −840 |
| missing, omit L−1 and give L−2 the full `rise` | −5600 | absent | 0 | 200 | 2800 / 4900 | −2800 / −700 |

In **split**, the heights become 3080 and 2520. Their sum stays 5600. The top of the
L−2 wall rises 280 to −2520. The L−1 wall shortens by 280 and its top stays at 0.
The window sill on L−1 moves from −2800 + 900 = −1900 to −2520 + 900 = −1620.
The slab under it moves
from [−3000, −2800] to [−2720, −2520]. The upper part of the doorway shrinks to
−700 − (−2520) = 1820. The full doorway remains 2100 high.

In **lower**, only the starting floor moves down 280. Its wall grows from 2800 to 3080
and its top stays at −2800. Its window and cased opening move the full 280, the landing
and door head move down 140 and L−1 and L0 stay fixed.

In **missing**, the gap in level numbers contributes no height. A repeated addition of
the starting base gives −8400 for the landing, and missing it gives +2800. The hand result
is −5600 + 14 × 200 = −2800. The check substitutes each wrong sum in turn for the
computed elevation, the reported threshold and the reported landing. All six must fail
against the hand result.

## Which number belongs to which object?

The table uses **negative**. Pair each id with its storey. The repeated `n`, `r`, `v` and
`w` name different objects on different storeys. Source status applies to the local value.
Absolute sums are derived. Field paths below are relative to the matching `describe().levels[]`.

| Object and host | Local | Absolute | Source |
|---|---:|---:|---|
| Bases and finished floors of rooms `r` on L−2, L−1, L0 | 0 each | −5600, −2800, 0 | Explicit datum and storey heights. Derived `heights.elevation`. Local zero is the reference plane. |
| Top of each exterior wall `n` | 2800 each | −2800, 0, 2800 | Derived `heights.walls[].height` inherited from `heights.storey_height` |
| Landing 1 of `st` on the climb from L−2 | 2800 | −2800 | Derived from the two stops. `stairs[].landings[].level_mm` is unknown here, with `level_omitted: "skips-storey"`. The threshold is available in `doors[].level`. |
| Threshold and head of `front` on L−2/n | 2800 to 4900 | −2800 to −700 | Explicit `doors[].on`, derived `sill`, default door height 2100. `head` includes the sill. `level` is already absolute. |
| Cased opening `pass` on L−2/n | 0 to 2300 | −5600 to −3300 | Floor by definition, explicit `openings[].head` |
| Window `w` on L−2/n | 800 to 2200 | −4800 to −3400 | Explicit `windows[].sill` and `head` |
| Window `w` on L−1/n and L0/n | 900 to 2100 | −1900 to −700 and 900 to 2100 | Default `sill_default: true` and omitted head in the source |
| Void `v` through the slab under `r` on L−1 and L0 | −200 to 0 | −3000 to −2800 and −200 to 0 | Explicit `heights.slab`, derived edges. `voids[]` identifies the room and footprint. |

**Unknown** belongs to a particular field. In **missing**, the up stop gives
`level_mm = −2800` directly. The down stop still says `dir-down`. Neither omission is
a budget result. **Budget-omitted** is exercised separately by adding 800 partitions of
different heights west of section A. `drawView` refuses it with `E3D_VIEW_TOO_LARGE`.
There is no SVG and the section readings stay absent.

## Compare the four readings

- **Plan.** `compile().pages[].scene.walls[].openings` gives plan positions and widths.
  Match them to `resolvePlan().levels[].ir.walls[].openings` by storey and host, then read
  `ownerId`, `sill` and `head`. Plan x runs right and y runs down. Neither is height.
  The two single-parameter edits leave every floor plan SVG byte-identical.
- **Checks.** `describe(src, { facts: ["stairs", "provenance"] })` supplies the table and
  `vertical.connections[].levels`. Check the host against `provenance.elements[].hostWallId`
  on that storey. A literal window can still use default heights.
  `lintWithCoverage` runs the stair family. The drawn
  L−1 has no entrance or stair stop, so it gets `W_NO_ENTRANCE` and `W_ROOM_DISCONNECTED`.
  Removing L−1 leaves no warnings. Lint supplies no elevation measurement.
- **Section.** `drawView` returns the SVG. Compare its signed Level labels in metres × 1000
  with the 1:50 cut lines. Read the L0 tick from the `levels` path. Height in mm is
  `50 × (y at L0 − y on paper)`. Both cuts look west. Measure horizontally from plan
  y = 8300 towards the north. A at x = 8700 cuts the windows (0–300) and landing
  (6300–7400). B at x = 9430 cuts `pass`, the slabs ending at the void (300–2700),
  the landing through the threshold (6300–7700) and the door head (7400–7700).
- **Mesh.** `ir.elevation` in mm and `adaptPlan().scene.levels[].elevation` in µm start at
  the lowest floor. Scene opening heights are local. For `buildMesh` node shell positions
  `[x, up, y]`, use `(up − scene elevation of L0) / 1000`. The landing probe is at
  (8300, 900), the void rim at (8300, 5600). The upper cut `front#above` on L−1/n
  cites the same source door. Its heights are local to L−1.

## Where the wall stops in the mesh

Where the next slab covers a wall, the mesh wall body stops at the underside of that
slab. Here the slab is 200 thick. This applies in all four drawings. L0 has no slab above
it and its wall reaches 2800. The wall node also contains strips above and below openings.
To measure the wall body, the check reads both south corners at (6700, 8300) and
(12300, 8300), away from the landing door.

| Case | L−2 nominal top | L−2 mesh corner | L−1 nominal top | L−1 mesh corner |
|---|---:|---:|---:|---:|
| negative | −2800 | −3000 | 0 | −200 |
| split | −2520 | −2720 | 0 | −200 |
| lower | −2800 | −3000 | 0 | −200 |
| missing | 0 | −200 | absent | absent |

The mesh's `floor.finish_mm` assumption adds 5 mm to the floor and landing surfaces.
In **negative** the section and threshold read −2800 and the mesh landing reads −2795.
The finish and wall cuts affect only the preview readings in this comparison.
