# ArchLang 3D geometry audit

Base `10a7d3bc9083014d91edd401111dfebcfe036de6`. Node 24.22.3, Linux.
**195 distinct plans, 9 affected by 5 confirmed faults.** One further
interpretation question is excluded from the affected count.
Counts cover the reproducible corpus, once per source, excluding exploratory edits.
All inputs are original. No product changes.

Run from the repository root after `npm ci` and `npm run build`.

```sh
node --import tsx report/run.mjs
node --import tsx report/run.mjs --list
node --import tsx report/run.mjs --source joint-46
```

The [runner](report/run.mjs) prints observed values, including known failures.
It reads the public core entry `dist/index.js` and the 3D package source at
this revision. Use `--source NAME` to print any plan, including generated ones. Lengths are mm and volumes mm³.
[Independent checker](report/mesh.mjs) reads only positions and indices.
It tests every indexed face for an exact zero cross product, requires two opposite
uses per geometric edge within each shell and sums signed tetrahedral volumes per
edge-connected component with BigInt. Consistent winding plus a positive sum
indicates outward normals for an embedded closed component. This cannot rule out
self-intersections or overlaps between separate solids. Those need separate probes.
All 8,025 shells and 368,862 triangles passed the three checks. The script
first checks a tetrahedron of known volume, then verifies that reversing its
winding, flipping a single face or collapsing a face triggers the expected test.
Section readings use `drawView` directly on the source. Its output shares
geometry with the mesh, so the independent references are the dimensions,
ray tests and hand calculations.

| Priority | Finding | Affected plans | Shortest command after `node --import tsx report/run.mjs` |
| --- | --- | ---: | --- |
| P2 | S1 · lost floor openings | 2 | `wells-ab` |
| P2 | W2 · window disappears | 1 | `head-2801` |
| P2 | W3 · duplicated corner solids | 4 | `corner` |
| P3 | W1 · frame crosses curved wall faces | 1 | `arc` |
| P3 | F1 · bed leg inside finish | 1 | `lift-2999` |

P2 means missing or duplicated building geometry. P3 covers local detail
errors. Frequencies reflect these targeted cases, without a population estimate.
The full run printed this summary.

```json
{"seed":39,"plans":195,"affected":9,"shells":8025,"triangles":368862,"flat":0,"badEdges":0,"nonpositive":0}
```

## Deduplication

Compared against [cards.md](docs/plans/product-roadmap/cards.md) at the base,
including completed cards. Each cause is counted once, with all variants grouped.
W1 is new. RM9.644 addresses short window rails in the vertical direction
(see the package changelog), RM9.666 concerns openings across wall segments
and RM9.747 concerns section strokes. None covers radial frame depth.

S1 is adjacent to RM9.644. Its recorded fix covers a void flush with or crossing
a nonrectangular boundary. These two voids are strictly internal and disjoint.
W2 is also adjacent to RM9.644. Reduced rails work on a short window until
the head is clipped. RM9.670 concerns the count on the sheet, which is correct here.
No matching open card found for either case.

W3 is new. RM9.631 mentions strips up to 2 mm when door cuts overlap.
This is a valid paired window and the duplicated region is 200 mm across.
RM9.323 mentions steps at arc openings, a different symptom from W1's
frame exceeding the wall's mathematical outer radius.

F1 and U1 have no matching card. RM9.644 addresses the trigger for lifting
overlapping finishes, RM9.427 covers ground placement and RM9.323 covers other
furniture details. None addresses the offset of a leg in a lifted room or
the reference for a top-hung piece's recorded underside.

## Confirmed

### S1 · P2 · Two disjoint wells close each other on a nonrectangular floor

[Minimal source](report/wells.arch) includes one room to check the finish too.
Run `node --import tsx report/run.mjs wells-ab wells-ba wells-a wells-b`.
The first two swap only the void declarations. A and B are vertical ray hits in
the slab at (2500,1000) and (2500,2600). Empty means open.

```text
wells-ab voids ["a","b"] slab 3908000000 finish 87500000 A [] B [[-200,0]]
wells-ba voids ["b","a"] slab 4420000000 finish 100300000 A [[-200,0]] B []
wells-a voids ["a"] slab 3908000000 finish 87500000 A [] B [[-200,0]]
wells-b voids ["b"] slab 4620000000 finish 105300000 A [[-200,0]] B []
```

Both probes should be open with both voids. [spec.llm.md](spec.llm.md) defines
a void as “a hole in THIS storey's floor”. The L-shaped void has area
3000 × 1000 + 1000 × 2000 = 5,000,000 mm². The square is 400 mm clear of both arms.
For either order, (6200 × 4200 − 1000 × 1500 − 5,000,000 − 1200²) × 200 =
**3,620,000,000** for the slab. The finish uses 6000 × 4000 instead and 5 mm
thickness, giving **80,300,000**. The error fills 1.44 or 4 m² of floor.
Section A at 1:50 shows only one gap, 103.213–123.213 or 131.213–155.213 on paper.
Both should appear. The ledger reports `void-not-cut-non-rect` for b or for a#1 and a#2.

[mesh/slab.ts](packages/archlang-3d/src/mesh/slab.ts) `voidPieces` uses
`apart(box)` and `taken.push(box)` even after reconstructing the polygon with
`unionRing`. This treats its empty notch as occupied. In reverse order
`cutCell` falls back to testing cells that touch one another.

### W2 · P2 · Raising a window head 1 mm removes the whole opening

[Minimal source](report/clerestory.arch).
Run `node --import tsx report/run.mjs head-2800 head-2801`.

```text
head-2800 head 2800 wall [[0,2740]] glass [2740,2800] [["window-rails-reduced",29.5]]
head-2801 head 2801 wall [[0,2800]] glass absent [["opening-omitted-at-slab-above",{"omitted":"no room over the sill","sill_mm":2740,"top_mm":2800}]]
```

The first head in each row comes from `describe`. The slab underside is
3000 − 200 = 2800, so min(head,2800) − 2740 = **60 mm** for both.
Section A at 1:50 has a 93.575 − 92.375 = 1.2 mm paper gap in the control
and 90.5 − 90.5 = 0 in the other. The wall gains 900 × 200 × 60 mm³.
The package's [short-window fix](packages/archlang-3d/CHANGELOG.md) says
“Short window rails leave room for glass.” Two 29.5 mm rails and 1 mm of glass fit.
In [mesh/build.ts](packages/archlang-3d/src/mesh/build.ts) `levelNodes` →
`lowered` requires more than two full 40 mm rails when clipping. It closes
the opening before the adaptive `railHeight` branch runs.

### W3 · P2 · Paired corner windows duplicate the wall below and above them

[Minimal source](report/corner.arch).
Run `node --import tsx report/run.mjs corner corner-nw corner-sw corner-se`.
All four give the same values. The first ray is at (6001,−1).

```text
corner pair ["b","a"] wall [[0,850],[2000,3000],[0,850],[2000,3000]] volume 11476000000 panes [[850,2000]] [[850,2000]]
```

The [language reference](docs/language-reference.md#openings-by-relation) says
“the drawing mitres their glass, faces and sills from the inner corner to the outer one”.
`describe` pairs the windows. Their two nominal widths include the corner twice.
The physical wall should contain **one** sill and **one** lintel there.
The volume is (6200 × 4200 − 5800 × 3800) × 3000 −
(2 × 1400 × 200 − 200²) × 1150 = **11,402,000,000**.
The excess is exactly 200² × (850 + 1000) = 74,000,000.
This produces coincident exterior patches. The panes also cross. Section A
shows the correct sill height (118.375 − 101.375 = 17 mm on paper at 1:50)
but conceals the multiplicity.

[scene3d/build.ts](packages/archlang-3d/src/scene3d/build.ts) `wallsAndOpenings`
retains both full cuts. [mesh/build.ts](packages/archlang-3d/src/mesh/build.ts)
`levelNodes` → `cutOf` extrudes each sill and lintel separately.
As controls, `node --import tsx report/run.mjs tee cross elbow butt`
checks normal 200/100 mm wall intersections. Rays through the seam meet at
±100 mm with no positive overlap. The two elbow volumes are 3,630,000,000
and 870,000,000, including the 50 mm extension of the main wall.

### W1 · P3 · A curved window frame sticks through both faces of a thin wall

[Minimal source](report/arc.arch). The section line is only for measurement.
`npm run -s cli -- describe report/arc.arch --json` returns `"ok": true`,
`"bbox_outer": { "w": 4040, "h": 2020 }` and window width 800.
Run `node --import tsx report/run.mjs arc straight`. Output excerpts follow.

```text
arc width 800 radius [1970,2030.002] frame Y [900,2100]
arc frame at x=2000 Y=925 [[-2028.378,-1968.426]]
straight width 800 depth [-20,20] frame Y [900,2100]
straight frame at x=2000 Y=925 [[-20,20]]
```

[DEVELOPMENT.md](packages/archlang-3d/DEVELOPMENT.md) specifies “window frame and glass kept inside the cut”.
The semicircle about (2000,0) has radius 2000 and half thickness 20, so frame
vertices must lie between radii 1980 and 2020, allowing 2 mm chord error.
They overshoot by about 10 mm on **each** side. In section A the lower rail spans
112.929 to 114.128 on paper at 1:50, or 59.95 mm. Replacing the arc with a
straight segment gives 40 mm. The window still exists and its height is right.

In [mesh/build.ts](packages/archlang-3d/src/mesh/build.ts) `levelNodes` uses
`insideCut` for straight frames. Its curved branch sends the full ±30 mm to
[mesh/extrude.ts](packages/archlang-3d/src/mesh/extrude.ts) `sectorBand`
without limiting depth to the available band.

### F1 · P3 · A bed leg penetrates the lifted finish of its own room

[Minimal source](report/lift.arch). Run
`node --import tsx report/run.mjs lift-3000 lift-2999`.

```text
lift-3000 room b finish [0,5] leg [5,95] []
lift-2999 room b finish [0.5,5.5] leg [5,95] ["W3D_FLOOR_OVERLAP"]
```

The 1 mm room overlap is intentional in this probe and triggers the correct
warning. At (4015,1088), over a metre outside the overlap, the bed belongs
unambiguously to b in `describe`. Its leg and finish occupy the same 0.5 mm.
[mesh/t0.ts](packages/archlang-3d/src/mesh/t0.ts) defines the local frame as
“origin at the footprint's centre on the floor finish”. Expected bottom
5 + 0.5 = **5.5 mm**. Small visual impact and requires a warned plan.
[scene3d/overlap.ts](packages/archlang-3d/src/scene3d/overlap.ts) `floorLifts`
computes the adjustment. [mesh/build.ts](packages/archlang-3d/src/mesh/build.ts)
`levelNodes` uses a single `floorTop` for `fittedFurniture` and `pieceOn`
returns zero for a piece in a room. The package deliberately omits furniture
from sections, so the evidence here is the mesh itself.

## Unconfirmed

### U1 · P3 if unintended · Which datum governs the recorded TV mount outdoors?

[Minimal source](report/mount.arch). Run
`node --import tsx report/run.mjs mount0 mount-600`.

```text
mount0 TV [1030,1705] mirror [1105,1905] ledger [["mount_mm",1025],["mount_mm(mirror)",1100]]
mount-600 TV [430,1105] mirror [505,1305] ledger [["mount_mm",425],["mount_mm(mirror)",1100]]
```

Both meshes move correctly with the garden wall. From local grade plus 5,
the TV underside stays at 1700 − 1200 × 9/16 = **1025 mm**, the mirror at
**1100 mm**. Only the TV's ledger value changes. In `mesh/build.ts` →
`levelNodes`, `furniture-mount-from-top` subtracts the storey finish from a
shifted shell, while `furniture-mount-default` records the family offset.
The [T0 definitions](packages/archlang-3d/src/mesh/t0.ts) describe an underside
above the finish, but the outdoor datum for this per-piece field is unclear.
425 is correct relative to the indoor finish. A local offset would be 1025.

## Additional comparisons

- `cuts-0` through `cuts-23` draw independent 6 m walls. Seed 39 varies thickness,
  height and both openings. Compare widths and heights with `describe`, use a
  horizontal ray at 1300 mm for both pairs of jambs and vertical rays for masonry.
  Volume is t × (6000h − door area − window area). Section A alternates between
  door and window. Measure the SVG cut fill at sheet scale (0.2 mm model tolerance
  for rounded coordinates and lintels split by casing). For example `cuts-0`
  reads 263 mm thick, 2618 high, 3,310,565,889 mm³, with lintel pieces of 90 + 369 mm.
- 68 oblique T joints use a 120 mm branch. Its effective length is centreline
  length minus 100 / |sin(angle)|. Check volumes within 100,000 mm³ and occupancy
  0.05 mm either side of the expected seam. No sampled gap or penetration.
- `curve-bare`, `curve-door`, `curve-opening`, `curve-window` use a semicircle of
  radius 2000 and thickness 200 at height 3100. The bare volume is π × 2000 × 200 × 3100.
  Subtract the radial sector for a window, the difference of two circular strips
  between parallel jambs for doors and passages. Maximum discrepancy under 0.1%
  at default 2 mm chord tolerance, threshold 0.5%. Centre sections and rays agree.
- `ghost-0`, `ghost-100`, `ghost-200`, `ghost-300` keep the standing wall and door
  unchanged. The 2500 mm demolition ghost at thickness 100 or 200 stops at the
  standing face. At 300 it owns the join and the ledger states “ghost overlaps
  a thinner standing wall by 60000 mm²” (300 × 200), explicitly allowed by
  `scene3d/build.ts` → `demolishedOf`. Section fill dimensions match after sheet translation.
- [Three storeys](report/stack.arch) and variants `skip`, `polygon` check
  `describe` elevations and section labels −2.570, ±0.000 and +3.120 m.
  Mesh Y starts at the bottom storey, so subtract 2570 for this datum.
  Walls stop at 2430 and 5510 before the upper slabs. The upper slab volume is
  (6200 × 4200 − 900 × 3000) × 180 = 4,201,200,000. Rays check the well and
  both edges ±1 mm in slab and finish. Compare all 11 tread tops with
  `describe({facts:["stairs"]})` risers and 5 + base + k × rise / 12.
  A normal climb rises 3120. Skipping the middle storey rises 5690 once.
  These are geometric checks only, with no judgement on stair design.
- 67 roof plans sample seven wall points apiece. Gable, hip, mono and
  skylight runs each use 15 pitches from 10° to 60°. Six dormers use main
  pitches from 25° to 50° and a 5° dormer. No measured separation over 0.1 mm.
  At plan (3011,13) in `gable-30`, 2800 + 113 tan(30°) − 150 =
  2715.241 for both wall and roof underside. In `dormer-30` both are
  3259.886. At y = 300 both cheek boards span the two undersides.
  Sections at 30° check ridge positions where present. The 800 × 1200 skylight
  removes 800 × 1200 × cos(pitch) × 150 from the roof including its boards.
  The pane volume is 720 × 1120 × cos(pitch) × 16. On `removed-30` there is
  no window node and the slab is again 150 mm deep at the centre.
- `turn-0 turn-90 turn-180 turn-270 mirror` run together compare the vertices
  of 117 furniture families after undoing each plan rotation and six requested
  reflections. Also checked `describe` rotations, footprint bounds, ledger
  heights, seven fixed mounts, the size-dependent TV and art mounts and all
  standing bases against finish Y = 5. The highest bed vertices move from
  north to east, south and west. Each piece has local dimensions 1200 × 700
  for this transform check, independent of its usual catalogue size.
