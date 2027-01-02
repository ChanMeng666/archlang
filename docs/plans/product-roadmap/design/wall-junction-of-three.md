# Where should the thick wall stop when three walls meet?

**The thick wall will stop at the written point (x = 0) when the thin wall continues the line.**
On 2027-01-02 the coordinator made this decision (RM-D479) under authority delegated by the owner.
The change will remove 25,000 mm² of wall in the 300 mm example from
[#2822](https://github.com/ChanMeng666/archlang/issues/2822).

```text
 y mm    Today           At the point
 -150    ...xxx|######   ......|######
 -100    ...xxx|######   ......|######
  -50    ######|######   ######|######
    0    ######|######   ######|######
   50    ...xx#|######   .....#|######
  100    ...xx#|######   .....#|######
  150    .....#|#.....   .....#|#.....
```

Each cell is 50 × 50 mm. The y coordinate marks the top of a row. The divider marks x = 0.
`#` is wall, `.` is clear and `x` marks the wall to be removed. The thin walls run left and down.
Only four of the ten removed cells lie in the room at bottom left.

The compiler used for this study follows
[ADR 0027](../../../adr/0027-net-internal-area.md#corners-of-two-walls-owner-ruling-2026-12-23)
and gives three or more ends square caps. The decision calls for a narrow amendment covering
only the right-angle junction shown here.

## The two possible stops

The 300 mm wall runs right for 5,000 mm. Both other walls are 100 mm thick. Without the left wall
(`on`), the two-wall corner needs to reach the far face of `down` at x = −50. With `on`, that line
already continues for 3,000 mm. Moving the step to x = 0 keeps the change of thickness where the
author put it, even if someone later changes the thickness of `down`.

The two stops differ on the exposed side, above the horizontal run. With the **point** option the
outline steps from (0, −150) to (0, −50). With the **face** option both x coordinates are −50.
Below the run, both options turn at (−50, 50) and (50, 150). Today the thick end reaches x = −150,
or −300 for a 600 mm wall.

| Thick wall | Wall today, mm² | Point, mm² | Face, mm² | Net floor today → either, m² |
|---|---:|---:|---:|---:|
| 300 mm | 2,215,000 | 2,190,000 | 2,195,000 | 11.64 → 11.65 |
| 600 mm | 3,820,000 | 3,682,500 | 3,695,000 | 11.59 → 11.65 |

The point removes **25,000** or **137,500 mm²**. The face leaves an extra 5,000 or 12,500 mm²
above the room. The room spans (−3000, 0) to (0, 4000). Its clear rectangle would be
2,950 × 3,950 mm, or 11.6525 m², in both cases. The outer box stays 8,000 × 4,150 or
8,000 × 4,300 mm respectively.

## Which of the eleven files change?

At [25232920d](https://github.com/ChanMeng666/archlang/tree/25232920d5cb048a2cdd2257a2c53563136a0e68)
I could reproduce the reported **11 files out of 707** by counting first and last points.
The issue includes the area script but omits the search code. Of 34 candidate positions,
two are the seam of the same circle on different storeys and one is an open passage.
That leaves **31 junctions in 10 files**, all at right angles, including one four-way crossing.

The **point** and **face** columns give the wall area each option would remove, in mm².
For the face option the step follows the far face of the perpendicular wall, so its offset
varies with that wall's thickness. In these files the removed area equals the gain in unrounded
net floor. Totals count every storey and include the separate recovery copy.

| File | Point | Face | Printed net floor by affected storey, m², today → point / face | Outer box, both |
|---|---:|---:|---|---|
| [Placement](../../../lessons/pages/placement.arch) | 0 | 0 | 31.48 unchanged | same |
| [Hillside Villa](../../../../examples/hillside-villa.arch) | 5,000 | 0 | L1 176.98 → 176.99 / 176.98 | same |
| [Materials](../../../../examples/materials.arch) | 4,375 | 1,250 | 119.67 → 119.68 / 119.67 | same |
| [Courtyard Home](../../../../examples/showcase/courtyard-home.arch) | 0 | 0 | 152.51 unchanged | same |
| [Drafting Sheets, materials](../../../../examples/showcase/drafting-sheets.materials.arch) | 7,500 | 7,500 | 117.60 → 117.61 / 117.61 | same |
| [Library Pavilion](../../../../examples/showcase/library-pavilion.arch) | 0 | 0 | L1 275.35 and L2 274.87 unchanged | same |
| [Studio Office](../../../../examples/showcase/studio-office.arch) | 10,000 | 0 | 295.04 → 295.05 / 295.04 | same |
| [Materials, recovery copy](../../../../test/recovery-corpus/materials.arch) | 4,375 | 1,250 | 119.67 → 119.68 / 119.67 | same |
| [Haus, end winders](../../../../test/stair-end-fixtures/haus_winders_end.arch) | 5,175 | 2,250 | L−1, 0, 1 each 25.68 unchanged | same |
| [Haus, winders](../../../../test/stair-facts-fixtures/haus_winders.arch) | 21,075 | 18,150 | L−1 and 1 each 102.65 → 102.66 / 102.65, L0 102.33 → 102.34 / 102.33 | same |
| [215 West Gwinnett](../../../../test/title-block/h15-215-west-gwinnett.arch) | 14,706.5 | 8,978 | L1 169.09 → 169.10 / 169.09 | same |
| **Total over file paths** | **72,206.5** | **39,378** | | |

The point changes 22 junctions in eight files. The face changes 17 in six. At both steps in Studio
Office the face leaves the entire overhang. In Materials, the point gives the workshop 3,750 mm²
and the WC 625 mm². The face gives each 625 mm². The workshop alone crosses a rounding boundary
under the point option, from 91.17125 to 91.175 m², printed as 91.17 and 91.18.
In Haus with end winders the stair and hall gain 1,350 and 375 mm² per floor at the point,
yet both displayed figures stay put. Compare the unrounded figures first.

### Find each junction

Coordinates and full thicknesses are in mm. Directions point **away** from the junction in plan
coordinates, with R for increasing x and D for increasing y. Each saving is per occurrence in mm².
Multiple levels or files on one row mean the measurement repeats at each one.

| File and level | (x, y) | Wall thickness by direction | Point | Face |
|---|---|---|---:|---:|
| Placement | (4200, 0) | L200 R200 D100 | 0 | 0 |
| Hillside Villa 1 | (8000, 4200) | L200 R200 U100 D100 | 0 | 0 |
| Hillside Villa 1 | (8000, 8200) | U100 D200 R200 | 5,000 | 0 |
| Materials, each copy | (12000, 3000) | U100 D150 R150 | 1,875 | 0 |
| Materials, each copy | (12000, 5800) | U150 D100 R100 | 2,500 | 1,250 |
| Courtyard Home 1 | (15500, 4000) | U300 D300 L100 | 0 | 0 |
| Drafting Sheets | (3500, 4100) | L100 R100 D150 | 3,750 | 3,750 |
| Drafting Sheets | (6200, 4100) | L100 R100 D150 | 3,750 | 3,750 |
| Drafting Sheets | (14200, 3000) | U200 D200 L100 (void) | 0 | 0 |
| Library Pavilion 1, 2 | (14000, 6500) | R200, 300 thick circular wall counted twice | 0 | 0 |
| Studio Office | (6000, 2800) | U200 D100 R200 | 5,000 | 0 |
| Studio Office | (14400, 2800) | L200 R100 U200 | 5,000 | 0 |
| Haus, both files −1, 0, 1 | (3610, 2435) | L180 R150 D130 | 1,725 | 750 |
| Haus, winders −1, 0, 1 | (6240, 1770) | U190 D190 L150 | 0 | 0 |
| Haus, winders −1, 0, 1 | (6240, 3870) | L150 R150 U190 | 3,800 | 3,800 |
| Haus, winders −1, 0, 1 | (3610, 5960) | U130 D130 L150 | 1,500 | 1,500 |
| Haus, winders −1, 0, 1 | (3610, 8910) | L150 R150 U130 | 0 | 0 |
| West Gwinnett 1 | (7976, 5339) | L305 R171 D171 | 14,706.5 | 8,978 |

Library Pavilion's `w_drum` returns to its first point along eight arcs. Only `w_staff` ends there,
and `w_east` runs through. In Drafting Sheets, `open between r_kitchen and r_living` voids the
100 mm run. Neither qualifies. The two bedroom partitions in that file do qualify. Each sticks
25 mm past the corridor face across its full 150 mm width. The corridor wall has the same thickness on
both sides, so both choices remove the same rectangle.

## Scope of the decision

RM-D479 (2027-01-02) applies only where **exactly three straight wall ends meet at one point**.
Two must point in opposite directions and the third must be perpendicular to both. No other
wall segment may pass through or end at that point. The thicker of the two opposite walls
stops at the written point. All other junctions of three or more ends keep their square caps.

This covers every measured excess above. Use local directions so rotating or reflecting the
plan, or reversing a wall, gives the same result.

* Keep the thinner cap buried in the thicker wall.
  If both are equally thick, leave that line alone. Limit the perpendicular cap to the smaller
  half thickness on the line if it sticks through. This also handles a thick branch on two thin
  walls. It preserves the usual overlap where no edge has to move. A corner at the point is still
  connected, so do not mark it `free`.
* Keep the existing rules for two ends alone, including a straight continuation. A branch ending
  halfway along a single unbroken wall is a different T with only one end. Leave it, gaps,
  free ends, curved ends, closed seams, bends, folded or coincident directions, other passing runs,
  measured `face` steps and voided runs alone. Count a duplicate wall once. Keep the caps if
  trimming would break another contact, expose an opening or run into a nearby bend. Fall back
  for the whole junction together.
* Resolve each storey separately. Group existing and new walls together. A `demolish` end must never
  turn a standing pair into a triple. Keep demolition separate, including its present contact rules
  for standing walls beside it and exteriors below. Demolition-only triples keep their square
  caps. They supply no floor area.
* **Four or more ends** keep their square caps. The four-way crossing in Hillside Villa
  already has the same outline either way. A cross with one 300 mm arm and three 100 mm arms
  would lose two 100 × 100 mm squares if each adjacent pair met. There is no exposed back side
  on which to choose a step. Consider that case separately, with tests for which wall owns
  the middle at different heights and with different materials.
* **Other angles** keep their square caps. A future design could order the rays around the
  point, intersect the two faces looking into each gap, and use the written step for opposite
  rays. Check the whole ring for crossings and use the existing two-wall mitre, range,
  short-segment and next-bend guards. Retain caps on ambiguous, too sharp or unsupported
  cases pending a bevel and ownership rule. Do not pick a pair by source order.

Here is why the last two cases deserve separate treatment. Each arm below runs 4,000 mm from
the origin. Angles start at +x and turn towards +y. Areas are wall union in mm², rounded to
the nearest mm². The last two columns explore alternatives, including cases outside the decision.

| Directions in degrees | Thicknesses in order, mm | Today | All ends flush at origin | Adjacent faces meet |
|---|---|---:|---:|---:|
| 0, 90, 180 | 100, 100, 100 | 1,195,000 | 1,195,000 | 1,195,000 |
| 0, 120, 240 | 200, 200, 200 | 2,382,679 | 2,382,679 | 2,382,679 |
| 0, 120, 240 | 300, 100, 100 | 2,010,359 | 1,994,226 | 1,995,670 |
| 0, 90, 180, 270 | 200, 100, 200, 100 | 2,380,000 | 2,380,000 | 2,380,000 |
| 0, 90, 180, 270 | 300, 100, 100, 100 | 2,400,000 | 2,380,000 | 2,380,000 |

At 120° with unequal walls, the two intersections on the thick arm are about 28.87 mm
**behind** its start. Flush ends would leave notches. At 5° between 300 and 100 mm arms the
intersection is about 2,293 mm away. A local change there could consume most of a short wall.

## One shape for the drawing and the measurements

* **Resolve once.** Extend the group check and the test for other segments on the point in
  `src/geometry/corners.ts`. Reuse `wallEndFaces` in `src/geometry/free-ends.ts`, the per-storey
  split in `src/ir.ts` and the point-keyed end faces in `src/ir/side-tables.ts`. Keep the work
  bounded and charge additional searches before allocation. Ensure a hand-built wall set,
  a resolved subset and a copied scene all use the intended faces.
* **Draw and export.** `wallBand` in `src/geometry/band.ts` feeds `src/wall-lowering.ts` and
  `joinWallSet`. Check the SVG outline, hatch boundaries, PNG and PDF, and DXF outlines,
  layer splits and hatches. The point study changed SVG and DXF on 12 storeys in eight files.
  Even the face alternative changed Hillside Villa's L1 DXF handles with zero area change.
* **Measure.** `src/analyze/net-area.ts` subtracts the union of standing bands before openings.
  Keep end faces in the memo key. Check room stamps, schedules, totals and rooms derived from
  walls. The exterior-only join for gross internal area and the drawn `bbox_outer` in
  `src/describe.ts` stayed unchanged throughout. Trimming the outermost projection could
  shrink the box on other plans. Check `outerFaceBounds`, page extents and overall dimensions. Keep the
  centreline box and the separate square-cap sheet-fit convention.
* **Take off quantities.** Keep written lengths. Recompute exposed face lengths, room net
  perimeters, height-based face areas and floor quantities in `src/analyze/quantities.ts` and
  `src/analyze/takeoff.ts`. The total exposed wall length fell by 100 mm in Drafting Sheets
  and 60 mm per storey in `haus_winders.arch`. It stayed level elsewhere. Check individual
  wall credits even when the perimeter holds.
* **Lift to 3D.** `packages/archlang-3d/src/walls/ownership.ts` splits the same join by
  wall. Compare the solids and meshes, including mixed heights, cut openings and material
  seams. Both the scene and the mesh changed for the same eight files in the point study.

Across all eleven files the default lint results stayed unchanged.

### Saved results at merge time

**Maintainers will review and update the saved results when merging the implementation.**
Please leave them unchanged in the external pull request.

Expect **about 60 digest rows** to change. This estimate comes from the saved keys and what
each test hashes. The digest suites have yet to run against an implementation. Count a shared
row once even if many tests read it.

| Where | Likely rows | What they store |
|---|---:|---|
| `test/corpus-digests/` | 14 | Six `WHOLE` rows, plus Hillside Villa and Materials in each of families, lining, scene-and-steps and stair |
| `test/byte-identity-baseline.ts` and `test/keep-byte-identity-baseline.ts` | 4 + 2 | Drawing and semantic rows, then one K1 row for each top-level example affected |
| Load-bearing, DXF before extents, WoFlV table | 10 + 2 + 2 | Scene and writer digests, including paired DXF/PDF entries |
| Other drawing and analysis laws | 17 | Two each for headroom, opening head, rendered theme, room from walls, stair under roof and WoFlV, three legend twins, the combined legend remainder and one stair-room row |
| `packages/archlang-3d/test/` | 4 + 3 | GLB and mesh rows in `pins.ts`, scene plus mesh in `roof-polygon-identity.test.ts` |

That gives 58 likely rows. Check section and elevation projections separately. A cut can miss
the change. The oblique three-end cases in `test/wall-corners.test.ts` and
`test/wall-free-ends.test.ts` should still pass as written.

In the point study, five SVG lines changed in `hillside-villa` L1 and five in `materials`.
Three lines changed in each of the villa's two axonometric views. Expect two plan
entries in `test/__snapshots__/snapshot.test.ts.snap`, two in `iso-snapshot.test.ts.snap` and the two
committed example SVGs to move. Inspect the four corresponding PNG candidates in
`test/__goldens__` (villa L1, Materials, Drafting Sheets materials and Studio Office).
Check the villa and Studio Office GLBs, plans and posters under `docs-site/public/3d/`.
A changed solid need not show at every pixel scale or camera angle. This study leaves all
saved results in place.

### Embedded page

This note adds zero browser bytes. For the three-end rule I would allow **roughly 0.4–0.8 kB
gzip** of extra compiler code on the embed path if it reuses the existing grouping and contact
search. As a size comparison, minifying and gzipping `corners.ts` alone gives 1,522 bytes.
The existing pair solver alone gives 498 bytes, and omitting it from the module saves 368.
The estimate assumes one or two additions of that size. General angle handling would
need a separate estimate. Only a matched pair of builds can establish the actual change.

## Reproduce the figures

Use the revision above with Node 24 and the locked dependencies. From the repository root,
`npm ci` and `npm run build` supply the public API. The following read-only query reconstructs
the **candidate list**. It deliberately includes both appearances of a ring's seam.

```bash
git ls-files -z -- '*.arch' | node --input-type=module -e '
import {readFileSync as read} from "node:fs"
import {resolvePlan} from "./dist/index.js"
let ok=0, walls=0, hits=0
for (const f of read(0,"utf8").split("\0").filter(Boolean)) {
  const {ir,levels}=resolvePlan(read(f,"utf8"))
  if (!ir) { console.error("unresolved",f); continue }
  ok++
  const pages=levels.length ? levels : [{ir,level:"single"}]
  if (pages.some(p=>p.ir.walls.length)) walls++
  let hit=false
  for (const p of pages) {
    const ends=p.ir.walls.flatMap(w=>[w.points[0],w.points.at(-1)].map(({x,y})=>({x,y,w})))
    for (const [xy,g] of Map.groupBy(ends,e=>e.x+","+e.y))
      if (g.length>=3 && new Set(g.map(e=>e.w.thickness)).size>1) {
        console.log(f,p.level,xy,g.map(e=>e.w.id+"="+e.w.thickness).join(" "))
        hit=true
      }
  }
  if (hit) hits++
}
console.log({ok,walls,hits})'
```

Of 738 tracked sources, 722 resolved, 707 had walls and 11 had matches at 34 storey positions.
The query reports all 16 unresolved inputs. Resolving imports relative to the input
file with `world.read` brought the totals to 727 resolved and 712 with walls, with the same hits.
For the strict pass, use `cornerSegments` and the `straightEnds` rules,
per storey and status set, with `PointInterner`. Test distinct open runs with positive thickness,
exclude arcs at the end and voided runs, and count every segment on the point with
`distPointToWallSegment` and `SNAP_MM`. The remaining 30 triples and one cross all meet exactly.

### Compare the outlines and floor areas

I ran `node --import tsx /path/to/compare.mjs` from the repository root. The temporary
script iterated over files, storeys and both options against today's caps, with an optional
(x, y) filter. It is outside the repository. To repeat the experiment in a scratch script,
use the following recipe.

1. Run the script in [the issue](https://github.com/ChanMeng666/archlang/issues/2822) with
   `joinWallSet` imported from `./dist/index.js`. For the floor reading add
   `room id=r at (-3000,0) size 3000x4000 label "Floor"` inside the plan. For each repository
   file use `resolvePlan` and every `levels[].ir`, falling back to `ir` for a single floor.
2. In a scratch process, read the original `wallCorners` result first. For a selected triple
   let H and L be the two opposite half thicknesses, larger first, and C the branch half
   thickness. If H exceeds L, replace the larger cap's reach with 0 for the point or C for
   the face. In both runs reduce the branch reach to L if C exceeds L. Keep every other
   end. For reach r, move from the meeting point by r along the **arriving** unit vector.
   Offset that centre to either side by the wall's own half thickness and use `faceOf`'s
   start/end order for `plus` and `minus`. The study supplied these faces in memory before
   resolution completed and cleared caches between runs. For example, a Node module load hook
   can wrap `wallCorners` in memory before importing `src/index.ts`. Point the 3D package's
   core import at that same module.
3. Sum signed `loopArea` from `src/geometry/band.ts` over
   `joinWallSet(walls, []).result.outline`. Keep holes negative and include arc segments.
   Repeat with `openings: []` on shallow wall copies retaining their original points.
   The area **differences** agreed with and without cuts. Use `netAreaBands` and
   `roomNetAreaMm2` from `src/analyze/net-area.ts` for unrounded floor, then `describeLevel`
   on `describe` for the printed rooms, totals and `bbox_outer`. Measure each junction alone,
   then the whole file together. Compare every page's `compile` SVG, `toDxf(page.scene)`,
   `lint`, `takeoffSummary` and the 3D package's `adaptPlan` scene and `buildMesh` output.
4. For the angle table use the issue's wall constructor from (0, 0) to
   (4000 cos θ, 4000 sin θ). Sum the joined loops before and after setting each near reach
   to zero. Independently walk the rays in angular order. Visit each far cap's two tips,
   then the intersection of the facing offset lines with the next ray. For opposite
   directions use the two offsets at the origin. Close the polygon and take its shoelace
   area. Check the distance of each intersection to the origin before accepting a mitre.

For an independent arithmetic check on every straight triple above, set M to the larger of
H and C. The square cap of that wall fills the central square of half width M. On the exposed
side the point clears two rectangles of width M and heights M − L and M − H. On the branch
side it clears one of width M − C and height M − L. The face puts back a strip C wide and
H − L high. For West Gwinnett, H = 152.5 and L = C = 85.5. The point clears 10,217.5 mm²
in room D and 4,489 mm² in the single room labelled “Rooms E + A”. The face clears 4,489 mm² in each.

Pass the full thicknesses of the thicker continuation, thinner continuation and branch in that order.
The last arguments here reproduce West Gwinnett. Use `300 100 100` or `600 100 100` for the issue.

```bash
node -e '
const [H,L,C]=process.argv.slice(1).map(t=>Number(t)/2)
const M=Math.max(H,C), point=M*(M-L)+M*(M-H)+(M-C)*(M-L)
console.log({point,face:point-C*(H-L)})' 305 171 171
```

Compare the reported rooms and totals with the current CLI.

```bash
npm run -s cli -- describe examples/materials.arch --json --select rooms,totals,bbox_outer
npm run -s cli -- describe test/title-block/h15-215-west-gwinnett.arch --level 1 --json --select rooms,totals,bbox_outer
npm run -s cli -- describe test/stair-facts-fixtures/haus_winders.arch --level 1 --facts quantities --json --select quantities
```

To inventory the saved rows, count the matching keys below and add the aggregate `REST` row
in the legend test. For SVG lines compare each version of `compile(source).svg` with
`git diff --no-index --numstat` on two scratch files, repeating
with `view: "iso"` and `view: "axon"` for the villa.

```bash
keys='"(examples/(hillside-villa|materials|showcase/(drafting-sheets\.materials|studio-office))|test/(recovery-corpus/materials|stair-facts-fixtures/haus_winders))\.arch"'
git grep -cE "$keys" -- test/corpus-digests test/keep-byte-identity-baseline.ts \
  test/{headroom,legend-all,load-bearing,opening-head,room-from-walls,stair-under-roof,woflv,woflv-table}-byte-identity.test.ts \
  test/rendered-theme.test.ts test/tables/dxf-before-extents.ts
git grep -cE '"(hillside-villa|materials)(\.arch)?"' -- test/byte-identity-baseline.ts \
  packages/archlang-3d/test/pins.ts
git grep -nE '^ +\[?".*(hillside-villa|haus_winders|h15-215-west-gwinnett)' -- \
  packages/archlang-3d/test/roof-polygon-identity.test.ts test/stair-room-at-edge.test.ts
```

For the size proxy run the following in the same checkout. On a future implementation compare
`npm run size:embed -- --json` on its exact base and on the change with the same toolchain.

```bash
node --input-type=module -e '
import {readFileSync} from "node:fs"
import {gzipSync} from "node:zlib"
import {transformSync} from "esbuild"
const s=readFileSync("src/geometry/corners.ts","utf8")
const a=s.indexOf("function cornerOf("), b=s.indexOf("export function cornerSegments(")
for (const text of [s,s.slice(a,b),s.slice(0,a)+s.slice(b)])
  console.log(gzipSync(transformSync(text,{loader:"ts",minify:true,format:"esm"}).code).length)'
```
