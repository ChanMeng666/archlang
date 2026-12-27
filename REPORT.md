# Mesh and GLB investigation

Tested `origin/main` at `c46b0d14a83b48662c330ecaf4a7b727dd92441f` with Node v24.22.3. Only this report and the scripts under `report/` were added. Source locations below are relative to `packages/archlang-3d/` unless they start with `docs/`.

**Eight findings.** The highest-impact case removes a whole floor slab. Two others leave material across a void without reporting it or reverse faces during GLB export. The CLI returned success in those three examples.

| # | Symptom | Severity | Reproduce from the repository root |
|---|---|---|---|
| 1 | A flush hole removes the slab | Wrong result | `node report/repro.mjs touch` |
| 2 | A crossing hole is missed and edge contact is flagged | Wrong result and false positive | `node report/repro.mjs cross` and `node report/repro.mjs outside` |
| 3 | Float32 export flips or collapses faces | Wrong result | `node report/repro.mjs flip` and `node report/repro.mjs collapse` |
| 4 | Frame exceeds the window height | Wrong result | `node report/repro.mjs frame` |
| 5 | Overlapping skylights both cut the roof | Wrong result | `node report/repro.mjs lights` |
| 6 | A 100 mm² overlap triggers a lift and strict refusal | False positive and wrong result | `node report/repro.mjs threshold` |
| 7 | A valid level number fails the GLB name check | False positive | `node report/repro.mjs level` |
| 8 | The third floor finish has the wrong reported lift | Wording | `node report/repro.mjs stack` |

## Reproduce

```sh
npm ci --no-audit --no-fund
npm run build
npm -w packages/archlang-3d run build
node report/repro.mjs
timeout 300s node --max-old-space-size=512 report/sweep.mjs
```

`report/repro.mjs` prints the complete input and selected measurements for each case. It calls the built CLI with `node packages/archlang-3d/dist/cli.js build - -o -` and reads its bytes from stdout. The CLI exits 0 on each normal build below except #7. All ten plans passed `describe`, adaptation and Scene3D validation. The package's shell, Khronos and node checks passed except for the naming failure in #7. Diagnostics quoted below are excerpts. Coordinates are in mm, with plan y mapped to GLB Z and height to GLB Y.

`report/sweep.mjs` generates 400 plans per family. Pass a case name such as `node report/sweep.mjs caps-2` to print just that input. Counts below are from the final seed `0x9c0de` run, excluding earlier runs and reduced examples.

## 1. A void flush with the top edge removes an entire L-shaped slab

**Wrong result** · `node report/repro.mjs touch`

```arch
plan "L" {
  wall exterior thickness 200 { (0,0) (4000,0) (4000,2000) (2000,2000) (2000,4000) (0,4000) close }
  void id=v at (500,-100) size 1000x1000
}
```

**Observed.** `describe.voids` contains `v` at (500, −100), size 1000 × 1000. Both outputs lack `L1/slab:slab`. The CLI still exports the walls and roof. The ledger says `shell-degenerate-or-touching-hole`, `shells_dropped = 1`, on the slab.

**Expected.** The outer face of the 200 mm wall runs from −100 to 4100 along each axis. Its L encloses 4200² − 2000² = 13,640,000 mm². An exact subtraction leaves 12,640,000 mm². The current nonrectangular fallback explicitly permits keeping all 13,640,000 mm² with a `void-not-cut-non-rect` row. Neither path yields zero. See `src/mesh/build.ts:8–11` and `src/mesh/slab.ts:1181–1185`, which specify “only when it lies strictly inside” and “otherwise the void is not cut there and the ledger says so”.

**Cause.** `src/mesh/slab.ts:1146–1154,1220–1226` uses a ray parity test for strict containment. Points on the top edge can count as inside. The touching ring then fails `holesApart` in `src/mesh/extrude.ts:62–65,159–167,190–192`. The only prism is discarded at `src/mesh/build.ts:1612–1635,1674–1675,1693–1696`.

**Small fix and test.** Reuse `holeInside` at `src/mesh/slab.ts:1270–1282` for single rectangles too, preserving the fallback row. Test all four flush edges and a 1 mm inward offset on a nonrectangular slab and finish. Assert node presence, area and ledger in addition to closure. At y = −99 I measured 12,640,000 mm² with the cut in place.

## 2. A through-cut goes unreported while an outside void gets a warning

**Wrong result and false positive** · `node report/repro.mjs cross`

```arch
plan "L" {
  wall exterior thickness 200 { (0,0) (4000,0) (4000,2000) (2000,2000) (2000,4000) (0,4000) close }
  void id=v at (500,-500) size 1000x5000
}
```

**Observed.** The slab still measures 13,640,000 mm², with an empty cut/drop ledger. The CLI GLB measures 13,639,999 mm² rounded after float conversion. The opening runs across the entire left leg. Its missed overlap is 1000 × 4200 = 4,200,000 mm².

The converse case is `node report/repro.mjs outside`.

```arch
plan "L" {
  wall exterior thickness 200 { (0,0) (4000,0) (4000,2000) (2000,2000) (2000,4000) (0,4000) close }
  void id=v at (500,-1100) size 1000x1000
}
```

Here the slab area is correctly unchanged, but the ledger reports `{"kind":"void","id":"v","field":"cut","value":"slab","provenance":"default","rule":"void-not-cut-non-rect"}`. The outside void ends at y = −100. It shares one boundary segment and zero area with the slab.

**Expected.** The crossing case must report the skipped cut under `src/mesh/slab.ts:1181–1185` (“never silently”), or actually cut it to 9,440,000 mm². The exterior contact needs no cut and no such row. The predicate's own contract at `src/mesh/slab.ts:1169` says “overlaps `ring`'s interior at all (a corner inside, or crossing)”. See also `docs/language-reference.md:3705–3714` on where a void removes floor.

**Cause.** `rectTouches` at `src/mesh/slab.ts:1170–1179,1217–1219` checks vertices only. In the first example neither polygon contains a vertex of the other. In the second, parity again counts a boundary point. This happens before the strict containment decision in #1.

**Small fix and test.** Test for positive interior intersection, including edge crossings. For example, clip the ring to the rectangle and check positive area, with a bounding-box rejection first. Cover both examples, a shared corner, a coincident rectangle and the same layouts rotated by 90°. Assert exactly which void and slab the ledger names.

## 3. Float32 export reverses cap triangles and can collapse a jamb

**Wrong result** · `node report/repro.mjs flip`

```arch
plan "P" {
  wall exterior thickness 100 { (0,0) (4000,0) }
  room polygon (5999,8002) (0,12000) (0,8000) (3000,8001)
}
```

**Observed.** Both `L1/floor:room_1` and `L1/slab:slab` have two GLB triangles each whose winding opposes all three stored normals. For the thin top triangle on each node the script prints the following values.

```text
mesh  top.crossYmm2 = 1
GLB   opposed = 2, top.crossYmm2 = -1.860691, top.normalY = [1,1,1]
```

**Expected.** For A = (0, 8000), B = (5999, 8002), C = (3000, 8001), the Y component of (B − A) × (C − A) is 2 × 3000 − 5999 × 1 = +1 mm². The top must point up. The GLB encodes the last two Z coordinates as 8001.999855 and 8001.000404 mm, enough to reverse that sign. This reproduces with integer inputs within 12 m of the origin. `src/mesh/types.ts:6–9` requires “Triangles wind counter-clockwise seen from outside”, and `src/glb/write.ts:2–8` specifies the same mesh and axes. The GLB checks in `README.md:71–75` pass.

**Another manifestation** · `node report/repro.mjs collapse`

```arch
plan "F" {
  wall id=w exterior thickness 100 { (33000000,0) (33004000,0) }
  window on w at 501 width 1000
}
```

The left jamb starts 501 − 1000/2 = 1 mm from the end. This is within the ±33,554,432 mm domain in core `src/num-format.ts:25–30`. For `L1/wall:w` the complete distinct X coordinates and zero-area triangle counts are

```text
mesh [33000000,33000001,33001001,33004000]  zeroArea 0
GLB  [33000000,33001000,33004000]           zeroArea 12
```

The one-millimetre strip should survive as a solid. The Float32 spacing at 33,000 m is 3.90625 mm.

**Cause.** `src/glb/write.ts:180–185,201–218,233` computes normals before casting positions to Float32 metres. Only furniture is recentered. `src/cli/commands.ts:243–246` checks the shells before export, and `src/check/verify.ts:186–196` checks file validity, identity and metadata after export. A valid index buffer can still describe inverted or collapsed geometry.

**Small fix and test.** Check the rounded positions before writing. If a nondegenerate face collapses or changes orientation, retry with a local origin near that part of the mesh and a node translation, using the existing furniture mechanism. Fail explicitly if the retry still loses a face. Decode both fixtures after writing and assert a positive Y cross product on each top, a negative one below, no new zero areas and a distinct jamb. Exercise both the library writer and the CLI.

## 4. A short window puts both frame rails into solid wall

**Wrong result** · `node report/repro.mjs frame`

```arch
plan "W" {
  wall id=w exterior thickness 100 { (0,0) (3000,0) }
  window on w at 1500 width 600 sill 900 head 920
}
```

**Observed.** `describe.windows[0]` gives `sill=900`, `head=920`, `width=600`. The frame has a 60 mm overall height around a 20 mm aperture.

```text
mesh  frameYmm [880,940]                 glassYmm [900,920]
GLB   frameYmm [879.999995,939.999998]   glassYmm [899.999976,920.000017]
```

**Expected.** Frame and glass must stay in [900, 920]. `DEVELOPMENT.md:71` says “window frame and glass kept inside the cut” and `src/mesh/build.ts:67–69` says “every part kept inside its cut”. The upper and lower walls occupy the extra 20 mm on each side.

**Cause.** In `src/mesh/build.ts:3454–3459,3485–3499`, `fit` clips the plan footprint only. The rails always use `z0 + 40 mm` and `z1 − 40 mm`. The insufficient-height guard at lines 2620–2629 applies when another structure lowers the opening.

**Small fix and test.** Bound the vertical member size by the available height before extrusion, leaving room for glazing and recording any reduced default. Apply the same bound to projecting trim where present. Check sill-to-head distances of 20, 39, 40, 80 and 81 mm, including a window with a room on one side. Assert the actual Y range of every frame member and the glass in both outputs.

## 5. Two skylights with a 10 × 10 mm overlap are both installed

**Wrong result** · `node report/repro.mjs lights`

```arch
plan "R" {
  wall exterior thickness 200 { (1000,3000) (3000,3000) }
  roof polygon (0,0) (4000,0) (4000,4000) (0,4000) rise up pitch 60 eaves 2800
  roof_window id=a at (1000,1000) width 1000 length 1600
  roof_window id=b at (1990,1790) width 1000 length 1600
}
```

**Observed.** The ledger has no `roof-window-omitted` row. Both outputs include `L1/roof:a:glass` and `L1/roof:b:glass`. The roof material excluding window nodes has projected area 14,400,100 mm², measured as signed volume divided by the 150 mm vertical build-up.

**Expected.** The projected depth is 1600 × cos(60°) = 800 mm. The first footprint spans [500,1500] × [600,1400], the second [1490,2490] × [1390,2190]. Only the first window should cut, leaving 16,000,000 − 800,000 = 15,200,000 mm². `docs/language-reference.md:3649–3656` gives the slope projection. `README.md:309–313` lists “it overlaps a window the plan writes earlier” as a reason to omit the later window. `DEVELOPMENT.md:47–48` names the ledger row. No overlap tolerance is stated for this rule.

**Cause.** `src/mesh/build.ts:3966–3975` uses the strict greater-than comparison against `OVERLAP_MIN_UM2` from `src/mesh/roof.ts:45–46`. That threshold is 100 mm² for deciding what lies under a roof. It also governs the later re-selection at `src/mesh/build.ts:1153`. Increasing both overlap dimensions to 10.001 mm yields the expected omission.

**Small fix and test.** Use a separate skylight intersection predicate that distinguishes positive overlap from touching, allowing only coordinate rounding error. Use it for both selections. Test 0, 1, 10 and 10.001 mm corner overlaps, the retained pane id, cut area and omission reason. Reverse the source order and expect the winner to change.

## 6. Exactly 100 mm² of floor overlap lifts a room and blocks strict export

**False positive and wrong result** · `node report/repro.mjs threshold`

```arch
plan "T" {
  wall exterior thickness 100 { (0,0) (4000,0) }
  room id=a at (0,0) size 2000x2550
  room id=b at (1990,2540) size 3000x2000
}
```

**Observed.** The public `overlapArea` returns 100000000.00097656 µm². Mesh and GLB put floor b at Y = [0.5, 5.5] mm. Adding `--strict` exits 2 with the following message.

```text
archlang3d: E3D_STRICT W3D_FLOOR_OVERLAP: Rooms a and b overlap by 100 mm²; b's floor is lifted 0.5 mm above a's so the two never draw in the same plane.
```

**Expected.** The intersection is [1990,2000] × [2540,2550], exactly 100 mm² or 100,000,000 µm². V-GEO-05 in `src/scene3d/overlap.ts:2–6,16–17` and `DEVELOPMENT.md:50–51` specifies “more than 1 cm²”. Both finishes should span [0,5] mm. No 3D overlap warning or strict failure is due. Core `W_ROOM_OVERLAP` is a separate diagnostic.

**Cause.** Triangle clipping and summation in `src/scene3d/overlap.ts:53–56,70–83,119–125` introduce a fractional square micrometre. Line 168 compares the raw result to the threshold. `src/scene3d/build.ts:776–788` uses that decision to lift the floor.

**Small fix and test.** For axis-aligned rectangles use integer interval intersections before the triangle fallback, consistently in the area and threshold paths. Test b at x = 1989.999, 1990 and 1990.001, corresponding to 100.01, 100 and 99.99 mm². Only the first should lift and fail strict export. I observed exit codes 2, 2 and 0 respectively.

## 7. The verifier rejects the writer's own finite storey number

**False positive** · `node report/repro.mjs level`

```arch
plan "层" {
  level 1000000000000000000000 {
    wall exterior thickness 150 { (0,0) (4000,0) }
  }
}
```

**Observed.** `describe.levels` reports level `1e+21`. The scene validates, the mesh has three nodes including `L1e+21/slab:slab`, and the glTF validator passes. The CLI exits 2 and emits no GLB.

```text
archlang3d: E3D_VERIFY_FAILED V-GLTF-02: group "level:L1e+21" is not level:L<n>
```

**Expected.** The accepted level should be exportable with a consistent group and key prefix. `docs/language-reference.md:474–476` explicitly excludes “a storey `level` number” from the drawing range. `README.md:71–74` describes the group. The example uses a finite integer written entirely in decimal, with no `--storey` flag.

**Cause.** `src/glb/write.ts:106,195` and `src/mesh/build.ts:1637` interpolate a JavaScript number, which produces exponential notation from 10²¹. `src/check/verify.ts:115–117` accepts decimal digits only despite specifying “the writer's own spellings”.

**Small fix and test.** Share a canonical integer formatter for the group and all key prefixes, expanding exponential spellings into decimal digits. Keep the existing rejection of leading zeroes and negative zero. Test both signs of 10²¹ and a 10²⁰ control through the CLI and node readback.

## 8. A three-room overlap warning understates the lift

**Wording** · `node report/repro.mjs stack`

```arch
plan "Rooms" {
  wall exterior thickness 100 { (0,0) (4000,0) }
  room id=a at (0,0) size 2000x2000
  room id=b at (1000,0) size 2000x2000
  room id=c at (1500,0) size 2000x2000
}
```

**Observed.** The adapter's warning for a and c says

```text
Rooms a and c overlap by 1000000 mm²; c's floor is lifted 0.5 mm above a's so the two never draw in the same plane.
```

Both the mesh and the CLI GLB have floor ranges a [0,5], b [0.5,5.5], c [1,6] mm.

**Expected.** All three pairs overlap by more than the threshold. The first floor starts at 0, b is one step higher and c is one step above b. The warning for a and c should say **1 mm**. The geometry agrees with `src/scene3d/overlap.ts:5–6`, “a stack of three overlapping rooms takes 0, 0.5 and 1 mm.”

**Cause.** `src/scene3d/overlap.ts:170–175` hard-codes a single step for every pair. Lines 181–188 compute the actual lifts using the highest predecessor.

**Small fix and test.** Format each pair's difference once the lifts are known, or describe the 0.5 mm step above the highest earlier overlap without naming a pairwise distance. Check a/b, a/c and b/c against 0.5, 1 and 0.5 mm. Keep the ordinary two-room wording unchanged.

## Coverage and limits

The final run accepted **5,200 distinct plan bodies** and wrote 5,200 GLBs in memory. It examined 127,067 Mesh3D shells, 41,372 GLB primitives and 1,700,936 exported triangles. There were no exceptions, timeouts, heap-limit failures, nonfinite coordinates or normals, invalid scenes, unpaired Mesh3D edges or nonpositive Mesh3D shell volumes in that run. A missing solid can pass every test on the surviving shells.

| Generated family | Independent expectation | Cases flagged out of 400 |
|---|---|---:|
| `openings` | Solid wall volume less three cut volumes, leaf and window spans, flush end jambs | 100 (#4) |
| `stairs` | Accumulated elevations, authored slab depth at and around storey height, rectangular hole areas, step heights from `describe(source, {facts: ["stairs"]})` and a 5 mm finish | 0 |
| `twins` | One component placed twice, integer quarter turns and both mirror axes, ascent direction, glass bounds and floor areas | 0 |
| `roofs` | Mono-pitch slope projection, opening volume and skylight bounds up to 85° | 0 |
| `wells` | L area and exact rectangle intersection, including the permitted logged fallback | 200 (#1–2) |
| `precision` | Jamb gaps of 0.125 to 3 mm at origins up to 33 km, triangle area after encoding | 100 (#3) |
| `hips` | Rotated four-hip roof area from a 2D determinant less the projected window | 0 |
| `turns` | Explicit riser counts including 2 and the 1101 limit, level landings and 2–8 winders, top faces recovered by height | 0 |
| `sliding` | Core `toScene` drawn panel extents versus leaf or frame extents in plan pose, including fully open and closed, mirrored and paired | 0 |
| `corners` | Number of retained skylights and remaining roof volume at contact and positive overlap | 150 (#5) |
| `caps` | Integer cap area and exported face orientation against stored normals | 73 (#3) |
| `overlap` | Integer interval overlap at 100 mm² and 0.01 mm² to either side | 20 (#6) |
| `partial` | 200 roof pairs before and after following the instruction at `README.md:192–195` to cover the whole room | 0 |

The `partial` pairs reported the expected uncovered area first and cleared `roof-room-part-open` after the edit. The stair cases include a basement, skipped and consecutive storeys, and upper `dir down` stops. The generator also uses Chinese plan and level names and empty room labels. #7 and #8 are focused cases outside the sweep.

`report/geometry.mjs` reads JSON, buffer views, accessor strides, indices, positions, normals and translations directly from the binary. It computes volume by integrating vertical flux through triangles. It checks Mesh3D edge incidence by index and GLB edge direction balance by position across normal seams. It checks normals against geometric winding, with a separate zero-area test. The GLB writer batches solids, so balanced edges alone cannot prove each original shell survived or exclude self-intersection. Dimensions use a default 0.003 mm tolerance, with explicit allowances for float precision and projected heights in the script. Exact threshold and winding decisions use separate comparisons.

The sweep uses public package exports only. The reduced examples additionally run the CLI and built-in checks. The timeout and V8 old-space limit cover the sweep process as a whole. They do not establish worst-case resource bounds.

**Duplicate review.** I used `npm run -s lookup` and `git grep` across `docs/backlog.md` and all six `cards.md` files. The reproduced storey-selection case is already RM9.433. Other exclusions included ARC1d, UF.3, FS.3, RM9.288, RM9.440, RM9.576, RM9.617, RM9.630 and RM9.631. FS.3 concerns replay rim lines. #6 changes the exported floor position and the CLI exit code.
