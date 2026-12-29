# Outdoor audit · hunt 26

Base `origin/main` at `f405442b7e857c0c6115d27964a78286b5cf5f1a`. Node 24.22.3, npm 11.19.1. Only this report and its reproducer are changed.

**637 distinct plans run, 27 affected, 9 confirmed findings.** Counts cover the reproducible corpus, including controls. Each unique source counts once across compile, describe, lint and CLI replays. Affected means a confirmed mismatch. These are targeted cases, so the fraction does not estimate prevalence.

628 rendered and 9 were rejected. Eight refusals are negative controls. F3 accounts for the ninth. Two open questions below are excluded from the affected count.

## Deduplication

Checked [product cards](docs/plans/product-roadmap/cards.md) at the base above before ranking. RM1.3e (lines 370–380) already delivered the barrier rule. Its remaining outdoor walk graph is separate from today's false entrance results. RM9.104 covers missing subtotal fields and deferred curved outdoor edges. RM9.138 covers grid tolerance on balcony rails. RM9.705, RM9.714 and RM9.715 already cover corner-window facing, table overflow and clipping at the sheet edge. RM9.722 concerns angled bays. None of these scope items is counted as a new defect.

| Severity | Finding | Affected plans |
| --- | --- | ---: |
| P1 | F1 · Gate opens a fence across its swing | 15 |
| P1 | F2 · Hidden water bypasses the minimum gap | 1 |
| P1 | F6 · SVG paint order reverses water and hides a fence | 3 |
| P2 | F3 · Triangular covers rejected | 1 |
| P2 | F4 · Polygon loses an area rounding tie | 2 |
| P2 | F5 · Remote wall suppresses balcony warning | 2 |
| P3 | F7 · SVG bearing precision | 1 |
| P3 | F8 · Label documentation differs from placement | 1 |
| P3 | F9 · Two-point fence closure | 1 |

## Reproduction

Run from the root. All geometry is synthetic, in mm. The dimension generator starts at seed 26. All other cases are enumerated. The script compares the built public APIs with independent expectations, prints mismatches and reports counts. An assertion failure means a broken setup or unexpected control. The single-case commands below print actual and expected data. To obtain any complete standalone `.arch`, use `node report/run.mjs --arch NAME`.

```sh
npm ci
npm run build
node report/run.mjs
node report/run.mjs --arch gate-2400 | npm run -s cli -- describe - --json
node report/run.mjs --arch water-deck | npm run -s cli -- lint - --json
node report/run.mjs --arch water-deck | npm run -s cli -- compile - --json
```

P1 changes an entrance verdict or hides a physical barrier. P2 changes a normal measurement, acceptance or diagnostic. P3 covers precision, documentation or degenerate input. For F1–F2 the output tuple is `[access.edges[0].exterior, closedGround or null, access.entrances, has W_NO_ENTRANCE]`.

## P1 · F1 · A gate opens a fence anywhere in its swing

`node report/run.mjs gate-2400`

```arch
plan "P" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (4000,0) }
  room id=r at (0,-3000) size 4000x3000
  door id=d on w at 2000 width 900
  outdoor id=a lawn at (0,0) size 4000x3000
  outdoor paving at (0,3000) size 4000x1000
  fence { (0,0) (0,3000) (4000,3000) (4000,0) }
  furniture garden_gate at (1400,2400) size 1200x1200
}
```

Actual `[true,null,["d"],false]`. Expected `[false,"a",[],true]`. The closed leaf at y = 2400 misses the fence at y = 3000 by 600 mm. [Language reference, lines 3962–3963](docs/language-reference.md#it-is-not-a-room-and-it-obstructs-nothing) says “it opens the fence that runs along its back edge, within 1 mm of it. Farther off it opens nothing”. At 2998 it also opens. At 3002 it closes. Even 1799 opens, with a 1201 mm separation. Tests at 2999, 3000 and 3001 correctly open.

In `src/analyze/ground-walk.ts`, `outsideGate` (347–369) clips against the entire footprint enlarged across the leaf. `closedRegions` applies it to both barriers and gap closures. The correct back edge is available in `leafOf`. **Cards** · Related to completed RM1.3e (b), no duplicate for swing depth.

## P1 · F2 · Fully covered water makes a narrow fence gap passable

`node report/run.mjs water-deck`

```arch
plan "P" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (4000,0) }
  room id=r at (0,-3000) size 4000x3000
  door id=d on w at 2000 width 900
  outdoor id=a lawn at (0,0) size 4000x3000
  outdoor paving at (0,3000) size 4000x1000
  fence { (0,0) (0,3000) (1800,3000) }
  fence { (2300,3000) (4000,3000) (4000,0) }
  outdoor water at (1800,2600) size 500x800
  outdoor deck at (1800,2600) size 500x800
}
```

Actual `[true,null,["d"],false]`. Expected `[false,"a",[],true]`. Gap = 2300 − 1800 = 500 mm. The last deck covers all 0.40 m² of water. Removing only the hidden water restores the expected result. Swapping deck and water also closes the gap. Without either patch, 599 closes and 600 opens.

[Language reference, lines 3959–3961](docs/language-reference.md#it-is-not-a-room-and-it-obstructs-nothing) says “A narrower gap there is closed.” [Access facts, line 321](docs/analysis.md) specify “the topmost surface at the door decides”. Here the door always sees lawn. The changed gap sees the same deck in both dry cases. The ground algorithm itself specifies “the edge of visible `water`” in `src/analyze/ground-walk.ts` line 6.

`closedRegions` in that file (449–484) adds **every** water edge to `stops` before checking visibility. Both loose ends then appear to stand on a barrier and lose their 500 mm bridge. The later `topmost` pass removes the water barrier but cannot restore the bridge. **Cards** · No duplicate. RM1.3e (c) covers the general rule. RM9.419 deals with 3D display.

## P1 · F6 · SVG layer grouping reverses water coverage and hides fences

`node report/run.mjs wet`

```arch
plan "P" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (4000,0) }
  room at (0,-3000) size 4000x3000
  door on w at 2000 width 900
  outdoor deck at (5000,0) size 1000x1000
  outdoor lawn at (0,0) size 4000x2000
  outdoor water at (0,0) size 4000x2000
}
```

Output is the door's `onto` (`dry` for absent), scene hatches, then SVG hatch fills after `</defs>`.

- Actual `["water",["deck","grass","water"],["deck","water","grass"]]`. The SVG paints an opaque grass base over all 8 m² of the pond at the door.
- Expected `["water",["deck","grass","water"],["deck","grass","water"]]`. The 1 m² deck sits 1000 mm clear. Removing only the deck (`wet-control`) restores water on top. [Analysis, line 321](docs/analysis.md) says “the topmost surface at the door decides: the last one drawn there”. `unwalkableGroundAt` in `src/analyze/access-graph.ts` correctly denies access.
- The converse, `node report/run.mjs dry`, gives `["dry",["grass","water","soil"],["grass","soil","water"]]`. The drawing puts water on top of a walkable patch. Expected soil last, matching the scene.

`node report/run.mjs hidden-fence`

```arch
plan "P" {
  units mm
  outdoor deck at (5000,0) size 1000x1000
  outdoor lawn at (0,0) size 3000x2000
  fence { (500,1000) (2500,1000) }
}
```

Actual `[2000,5,false]`. Expected `[2000,5,true]` for measured length, SVG fence lines including posts and whether removing those lines changes any pixel. Resvg renders the original and the same SVG without those five lines at 960 px width, with identical RGBA buffers. `visible-fence` removes just the distant deck and the lines become visible. [Language reference, line 4165](docs/language-reference.md) specifies “above the ground fills and below the building”.

**Common cause** · `src/backends/svg.ts` → `renderSvg` (516–537, 597–602) creates one bucket per CAD layer on first encounter across all passes. The deck introduces `L-SITE` before `L-PLNT`. Later water and even the furniture-pass fence go into that early bucket. See `src/elements/outdoor.ts` → `outdoor.render` and `src/elements/fence.ts` → `fence.render`. **Cards** · No duplicate. RM9.419 and RM9.437 concern 3D. The PDF tint and swatch cases at lines 441–452 concern colour, not SVG order.

## P2 · F3 · Two complementary triangles leave a courtyard “uncovered”

`node report/run.mjs court-split`

```arch
plan "P" {
  units mm
  schedule outdoor
  room polygon (0,0) (5000,0) (5000,1000) (1000,1000) (1000,4000) (5000,4000) (5000,5000) (0,5000)
  room at (4000,1000) size 1000x3000
  outdoor id=a deck polygon (1000,1000) (4000,1000) (1000,4000)
  outdoor id=b water polygon (1000,4000) (4000,1000) (4000,4000)
  walls from rooms exterior 200 partition 100
}
```

Actual `["E_ROOMS_NOT_TILING"]`, no SVG. The message includes “the rooms enclose a hole x 1000–4000, y 1000–4000 that is uncovered”. Expected `[16,9,[4.5,4.5],true]` for floor area, outdoor total, schedule areas and presence of the drawn total. The 5 × 5 m shell encloses a 3 × 3 m hole. Opposite sides of x + y = 5000 partition that square into two triangles of 3 × 3 / 2 = 4.5 m², sharing only the diagonal. Both are in the same group. `triangles` measures both correctly alone. `court` succeeds with one rectangular cover, `court-short` rejects a 1 mm deficit, and `court-overlap` allows an extra square metre of water on the full deck, giving 10 m² of surfaces over a 9 m² union.

[Language reference, lines 1350–1352](docs/language-reference.md) says “A hole is legal when `outdoor` surfaces cover it exactly”. [ADR 0028, lines 116–124](docs/adr/0028-rooms-primary-derived-walls.md) requires the same group and a single cover category, both satisfied. `src/room-tiling.ts` → `holeCover` (1134–1142) deliberately filters out every non-rectilinear polygon before testing the union. At minimum the diagnosis and published contract are inaccurate. **Cards** · No match. RM8.5b is about retaining covers through Plan JSON.

## P2 · F4 · A decimal polygon loses a rounding tie before the table or stamp is drawn

`node report/run.mjs row-ring`

```arch
plan "P" {
  units mm
  schedule outdoor
  outdoor paving polygon (0,0) (3125,0) (3125,1025.6) (0,1025.6) label "A"
}
```

Output in order is the area in `outdoor[]`, the outdoor total, the schedule fact, SVG row, SVG total and SVG stamp.

- Actual `[3.2,3.2,3.2,"3.20","3.20","3.2 m²"]`.
- Expected `[3.21,3.21,3.21,"3.21","3.21","3.2 m²"]`. Exact area = 3125 × 10256 / 10 = 3,205,000 mm². Rounding directly to hundredths gives 3.21. `row-rect` gives that answer with the same four corners.

`node report/run.mjs stamp-ring` isolates the same loss at the stamp precision.

```arch
plan "P" {
  units mm
  schedule outdoor
  outdoor paving polygon (0,100.2) (1000,100.2) (1000,2050.2) (0,2050.2) label "A"
}
```

Actual `[1.95,1.95,1.95,"1.95","1.95","1.9 m²"]`. Expected last item `"2.0 m²"`, as in `stamp-rect`. Height = (20502 − 1002) / 10 = 1950 mm, giving exactly 1.95 m².

[Language reference, lines 4579–4587](docs/language-reference.md) specifies the exact shoelace and two decimals. [RM-D463](docs/plans/product-roadmap/rulings.md#rm-d463) requires rounding once from mm². In `src/geometry/room-ring.ts`, `roomAreaMm2` protects products of integer tenths for rectangles. The polygon path uses binary differences and products in `src/geometry/polygon.ts` → `shoelace` / `cross3` (the first product is 3204999.9999999995). `roundArea` in `src/num-format.ts` then receives less than half. Consumers include `outdoorSchedule` in `src/sheet-tables.ts` and `outdoor.render` in `src/elements/outdoor.ts`. **Cards** · Residual case related to completed RM9.651 and RM1.5b, grouped once. The loss happens in measurement before their final rounding rule.

## P2 · F5 · A distant partition silences an inaccessible balcony warning

`node report/run.mjs reach-600`

```arch
plan "P" {
  units mm
  wall id=w exterior thickness 100 { (0,0) (4000,0) }
  door on w at 2000 width 900
  outdoor balcony at (0,500) size 4000x1500
  wall partition thickness 600 { (9000,0) (10000,0) }
}
```

Actual filtered lint codes `[]`. Expected `["W_BALCONY_NO_DOOR"]`, the result of `reach-0` without the partition. The door centre is 500 mm from the slab. Its wall is 100 mm thick, with 450 mm of clear space between its face and the balcony. The second wall starts 5000 mm to the right of the slab and has no door. Changing just that partition from 499 to 500 mm suppresses the warning.

[Diagnostic reference, line 4140](docs/error-codes.md#w_balcony_no_door) specifies “within one wall thickness of any of its edges” and recommends the wall the balcony hangs off. `src/lint/rules/outdoor.ts` → `balconyNoDoor.check` (245–254) uses the storey's maximum wall thickness for every door and window. **Cards** · No duplicate. RM9.138 concerns derived rails, RM9.691 concerns opening ownership by rooms.

## P3 · F7 · The SVG arrow can cross a compass rounding boundary

`node report/run.mjs north-44.999`

```arch
plan "P" {
  units mm
  north 44.999
  site { hemisphere south }
  room at (0,0) size 4000x3000 uses bedroom
  wall id=w exterior thickness 200 { (0,0) (4000,0) }
  window on w at 2000 width 900
}
```

Actual `[45,"N",false]`, expected `[44.999,"N",false]` for the arrow's SVG rotation, the window facing and presence of `W_ROOM_NOT_EQUATOR_FACING`. At `north-45` the actual tuple is `[45,"W",true]`. The two arrows encode the same angle despite different daylight verdicts. This is a precision problem in the SVG transform. The semantic direction and heuristic are correct.

[Language reference, line 56](docs/language-reference.md) says “an exact 45° tie rounds clockwise — while the arrow is drawn at the exact bearing”. In `src/backends/svg.ts` → `northArrow` line 652, `fmt(deg)` rounds the rotation to hundredths. `src/algebra/d4.ts` → `northQuarterTurns` uses the full bearing. **Cards** · No duplicate. RM9.33 covers the syntax summary, RM9.715 covers label collisions.

## P3 · F8 · The outdoor label rule promises a pole but prefers a centroid

`node report/run.mjs pole`

```arch
plan "P" {
  units mm
  outdoor paving polygon (0,0) (4000,0) (0,3000) label "A"
}
```

Actual `[6,1333.33,986.4,1000]` for m², text x, text y and recovered anchor y. Expected `[6,1000,986.4,1000]` under the [language reference, lines 3992–3994](docs/language-reference.md) promise “the drawn label sits at the ring's pole of inaccessibility”. For the 3–4–5 triangle that point is the incenter. The radius is (3000 + 4000 − 5000) / 2 = 1000 mm. The centroid's clearance from the hypotenuse 3x + 4y = 12000 is only 800 mm. There are no obstacles. The name's vertical offset is −0.2 × 68 mm.

`src/elements/outdoor.ts` → `outdoorLabelAnchor` and `outdoor.render` call `src/geometry/polygon.ts` → `polygonLabelPoint`, which returns immediately when the centroid is inside. The label is on the correct surface. The mismatch is the documented placement rule. **Cards** · No duplicate. RM9.184 concerns cost and RM9.715 covers page clipping.

## P3 · F9 · A two-point fence accepts close but skips its return length

`node report/run.mjs length-two`

```arch
plan "P" {
  units mm
  fence { (0,0) (3000,4000) close }
}
```

Actual `[true,5000]` for `closed` and `length_mm`. Expected `[true,10000]` under the documented sum if accepted. [Language reference, lines 4196–4197](docs/language-reference.md) says “`length_mm` is summed along the segments, plus the closing one when the run is `close`d”. The outbound leg is √(3000² + 4000²) = 5000 mm. The return to (0,0) is another 5000. Removing `close` gives `[false,5000]`. Inserting the collinear midpoint (1500,2000) leaves the path unchanged and gives `[true,10000]` (`length-split`).

The grammar accepts two points and `fence.resolve` retains the flag. Both `fenceSegments` in `src/elements/fence.ts` and `summarizeStorey` in `src/describe.ts` (799) require more than two points to add the closing segment. This is a degenerate run, so the discrepancy is low priority. **Cards** · No match for closed fence length.

## Checks and controls

- 216 window plans cross four quarter-turns, reflection in either local axis or neither, two hemispheres and nine bearings including the four ties and 405°. Each compares SVG rotation, window facing, street/back, equator, sunrise/sunset and orientation lint with the transformed top normal. Twelve glazed doors onto water block access while still supplying light. These are orientation heuristics, with no solar simulation.
- Twelve placements verify two named balcony rails against both the reported sides and full-length scene lines. The deck steps must point outwards on the transformed side, cover 600 × 1500 mm outside the deck, and leave the slab and deck areas at 9 m² together. A closed 3–4–5 m panel fence must measure 12 m. All passed.
- 36 placed `yard_gate` plans reproduce F1 at all 12 placements with the gate 600 mm inside. All on-line and 2 mm outside controls behaved as expected. Rotationally equivalent spellings are distinct input programs. The 15 F1 hits are one defect.
- For each of the 11 materials or slab kinds, 12 cases compare a rectangle or L-shaped decomposition (both windings for the rings) with `outdoor[]`, both totals, `schedule_outdoor`, the SVG row, total and one-decimal stamp. A separate shoelace calculation reads back the SVG fill. Both label centers must be on the footprint. The script checks the CAD layer, pattern definition and references on the drawing and in the legend, including the plain balcony. All 132 passed.
- `node report/run.mjs parking` checks two named zones plus loose ground. Bay 2.5 × 5 = 12.50 m², lane 3 × 5 = 15.00, patio 2.5² = 6.25. SVG subtotals match. The table totals 33.75. Unnamed lawn 2.5 × 1 brings the all-surface total to 36.25 and floor area stays zero. The legend has grass, paving once for both paving and patio, tarmac, and Bay with the same colour as its fill.
- `node report/run.mjs bow` checks a 3 × 2 m room with a semicircle of radius 1 m and an outdoor deck covering the semicircle's 1 × 2 m bounding rectangle. Room = 6 + π/2 → 7.57 m², deck = 2.00 m², overlap = π/2, union = 8.00. The SVG draws true arcs, the deck keeps its full row and lint warns. [The schedule rule](docs/language-reference.md#sheet-tables--room-schedule--legend) counts overlapping surfaces whole. A four-sided courtyard and diagonal covers are tested in F3.
- Syntax controls `reject-arc`, `reject-hole`, `reject-retraced`, `reject-fence-arc`, `reject-balcony-ring`, `reject-parking` and `reject-gate` all reject. A single outdoor polygon has one straight ring. It cannot express an arc or a separate hole. A retraced edge is refused. Parking is represented with ground, labels and vehicle fixtures. The gate fixture takes a footprint. The bare words do not add dedicated elements.
- For 13 fixture categories × 12 placements, the script reads the actual SVG furniture group, undoes the declared transform with an independent SVG transform, and compares a 320 px RGBA rendering to the unturned glyph. All normalized absolute differences were below 1% of reference channel sum. This tolerance allows rasterization differences. It also checks `legend all` names and that the fixture label is suppressed. Cases include tree, pine, shrub, plant, hedge, bamboo, two bed types, pool, car, bicycle, motorcycle and garden gate.
- Three right-angle fence tests found one bisector tick each for picket, panel and post. Twelve gate placements compare both SVG leaf ends with the two scene run ends across a 1600 mm break. All met.

## Unconfirmed observations · excluded from defect counts

### U1 · Overlap near the curved edge of a room

`node report/run.mjs chord-8970`

```arch
plan "P" {
  units mm
  schedule outdoor
  room circle at (0,0) radius 9000
  outdoor id=a deck at (8970,500) size 1000x200
}
```

Actual `[254.47,0.2,false]` for floor, schedule row and overlap warning. Exact geometry would give `true`. The circle reaches x = √(9000² − 700²) = 8972.74 even at the far end of the strip. Integrating √(9000² − y²) − 8970 from 500 to 700 gives 1958.26 mm² of overlap. The first 7.5° chord at y = 500 reaches only x = 9000 − 500 tan(3.75°) = 8967.23. x = 8950 warns and x = 9000 does not.

[Analysis, lines 179–206](docs/analysis.md) explicitly allows chordal room-to-room overlap. [The outdoor warning](docs/error-codes.md#w_outdoor_overlaps_room) does not say if that tolerance carries over. `src/lint/rules/outdoor.ts` → `outdoorOverlapsRoom.check` consumes the polygon from `src/geometry/room-ring.ts` → `ringOfCircle`. No matching card found. Potential P3 if the approximation needs documenting.

### U2 · A lawn's label sits on the pond above it

`node report/run.mjs island`

```arch
plan "P" {
  units mm
  outdoor lawn at (0,0) size 5000x5000 label "A"
  outdoor water at (500,500) size 4000x4000 label "B"
}
```

Actual `[41,true,true]` for the sum and whether the A and B name anchors lie inside the pond. A is at (2500,2483), B at (1900,2483). The total correctly adds 25 + 16. The visible lawn is 25 − 16 = 9 m². A visible-surface rule would give `[41,false,true]`, with A on the 500 mm border, for example at (2500,250). The [outdoor label rule](docs/language-reference.md#the-label) specifies the surface ring but leaves occlusion open. `outdoorLabelAnchor` in `src/elements/outdoor.ts` uses the entire footprint. `src/label-placement.ts` skips the outdoor fill layers as obstacles. No duplicate found. Potential P2 if visible ownership is required. This occurs with the correct SVG ground order and is separate from F6.
