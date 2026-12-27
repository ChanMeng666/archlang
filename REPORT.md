# DXF export audit

Tested `origin/main` at `c46b0d14a83b48662c330ecaf4a7b727dd92441f` on Linux with Node 24.22.3, Python 3.12.14 and ezdxf 1.4.5. All line numbers refer to that tree. Only this report and the reproduction scripts were added.

I reproduced **four DXF output defects**, **two documentation discrepancies** and **three upstream failures**. The clearest drawing failure is a 21.24 mm gap on each side of a 900 mm door. The file passes structural validation. A separate edit changed a thickness dimension's measured length from 200 to 250 mm while its text stayed at 200.

## Reproduce

Run from the repository root with ezdxf 1.4.5 available to Python. The cloud machine already had it. The scripts read the public `dist/index.js` API or use `dist/cli.js`. They write no drawings to disk.

```bash
npm ci --no-audit --no-fund
npm run build
python3 -B report/repro.py
timeout 35s node --max-old-space-size=384 report/limits.mjs
set -o pipefail
timeout 240s node --max-old-space-size=512 report/generate.mjs | timeout 240s python3 -B report/read.py
```

`repro.py` runs all the small cases below and prints selected fields. The last pipeline prints counts of differences and the first example of each. Its successful completion means the scan finished. For example, `node report/generate.mjs --source 5` prints the full input behind sample 5. The named examples also work, e.g. `node report/generate.mjs --source gap`. The generator passes each page’s original Scene to `toDxf` with `roomAreas: true`. The `tie` example also sets `loadBearingLayer: true`.

## Findings in the DXF output

### 1. Rounding ARC angles separates wall faces from their caps and jambs

**Severity — wrong result.** Both examples compile with `diagnostics: []`.

```arch
plan "p" { wall exterior thickness 200 { (0,0) arc (50,0) radius 30000000 cw } }
```

**Observed.** In `shallow`, ezdxf reads the following two wall faces. Coordinates below are millimetres in CAD axes.

| Radius (40) | Start (50) | End (51) | Start X | End X |
|---:|---:|---:|---:|---:|
| 30000100 | 90 | 90 | 25 | 25 |
| 29999900 | 90 | 90 | 25 | 25 |

The SVG path starts `M 0,-100 A 30000100 30000100 0 0 1 50,-100`. The DXF end caps still reach X = 0.0001 and 50.0001 on one face and −0.0001 and 49.9999 on the other.

**Expected.** Each arc must join its end caps. The half-angle is `asin(25/30000000) × 180/π ≈ 0.0000477465°`, giving angles near 89.9999522535° and 90.0000477465°. Both round to 90° at four places. [Language reference, lines 2098–2104](docs/language-reference.md#L2098-L2104) promises “The two visible faces are emitted as **true arcs**” and a real gap with radial jambs.

A normal-width door makes the displacement measurable on a 4 m run (`gap`).

```arch
plan "p" { wall id=w exterior thickness 200 { (0,0) arc (4000,0) radius 30000000 cw } door on w at center width 900 }
```

`describe().doors[0].width` is 900 and SVG puts the jambs at X = 1550 and 2450. On the outer face the DXF jamb lines end at X = 1549.9985 and 2450.0015. The arcs stop at **1528.759531 and 2471.240469**, leaving about 21.239 mm of open linework on each side. The intended opening width and the wall cuts are intact. The arc endpoints are wrong.

**Cause and smallest fix.** [src/export/dxf.ts:95,305–312](src/export/dxf.ts#L305-L312) uses the coordinate formatter `fmt4` for angles in degrees. At this radius half an angular rounding step is 26.18 mm. Use a higher precision angle formatter for groups 50 and 51, for example the existing lossless `fmtLiteral`. Keep the coordinate precision unchanged.

**Regression test.** Read back both examples and match the endpoints from centre, radius and angles to the cap / jamb LINE endpoints within 0.001 mm. Include a mirror and an arc across 0°. Reject a zero sweep for either positive-length face.

### 2. The optional load-bearing layer loses part of the exterior wall

**Severity — wrong result.** Run `python3 -B report/repro.py` and read `tie`. The library call is `toDxf(compile(source).scene, { roomAreas: true, loadBearingLayer: true })`.

```arch
plan "p" { wall exterior thickness 200 load_bearing { (0,0) (4000,0) } wall partition thickness 200 { (2000,0) (2000,3000) } }
```

**Observed.** No diagnostics. The top face at CAD Y = 100 splits across these layers.

```text
y=100 A-WALL-INTR 1900.0 2100.0
y=100 A-WALL-LOAD 0.0 1900.0
y=100 A-WALL-LOAD 2100.0 4000.0
```

The `A-WALL-LOAD` hatch has two rectangles over the latter two intervals. The partition hatch runs from Y = 100 down to −3000. Freezing partitions cuts a 200 mm gap through the marked exterior. The marked fill measures 760,000 mm².

**Expected.** The equal-thickness walls have the same default pattern. [Language reference, lines 6102–6109](docs/language-reference.md#L6102-L6109) says “the `exterior` wall owns it.” [Lines 1242–1245](docs/language-reference.md#L1242-L1245) put the marked wall on `A-WALL-LOAD`. Its top face should cover X = 0…4000 and its hatch should measure 4000 × 200 = **800,000 mm²**. The partition should stop at Y = −100. The 200 × 200 junction accounts for the full difference.

**Cause and smallest fix.** [src/export/dxf.ts:1509–1518](src/export/dxf.ts#L1509-L1518) replaces the exterior class with a generic load class ranked after interior. [src/geometry/joinery-classify.ts:675–699](src/geometry/joinery-classify.ts#L675-L699) gives equal peers to the first class. Preserve exterior priority during classification, for instance with an internal marked-exterior class before interior, then map it to the same final load layer. Moving every marked partition ahead of every exterior would reverse the problem.

**Regression test.** Use both statement orders, mark each side in turn, and check ownership of the top edge and the junction square with the option on and off. Keep the different-hatch source-order rule.

### 3. A window's background adds an extra frame to the wall

**Severity — wrong result.** In `mask` the wall is free-standing. There is no sill.

```arch
plan "p" { wall id=w exterior thickness 200 { (0,0) (4000,0) } window on w at center width 1000 }
```

**Observed.** No diagnostics. SVG draws four strokes, at Y = ±100 and ±25, plus a white fill with no stroke. Expanding `WINDOW-1000` gives **eight** LINEs on `A-GLAZ`. In addition to the four strokes it draws this rectangle.

```text
(1500,-111.2) -> (2500,-111.2) -> (2500,111.2) -> (1500,111.2) -> (1500,-111.2)
$EXTMIN = (0,-111.2,0)     $EXTMAX = (4000,111.2,0)
```

The same problem reaches native arcs (`curvedMask`).

```arch
plan "p" { wall id=w exterior thickness 200 { (0,0) arc (4000,0) radius 2500 cw } window on w at center width 1000 }
```

The stroked SVG arcs have radii **2400, 2600, 2475, 2525**. The DXF also contains arcs of radii **2388.352 and 2611.648** and two connecting LINEs. Its maximum Y is 1111.648 instead of 1100.

**Expected.** [Language reference, lines 2569–2577](docs/language-reference.md#L2569-L2577) specifies “both wall faces carried across it” and “two panes centred in the wall, a quarter of its thickness apart”. A free-standing wall “draws no sill.” The straight drawing should span Y = −100…100. [The DXF guide, lines 106–108](docs-site/text-to-dxf-floor-plan.md#L106-L108) says “The DXF holds the same 2D drawing as the SVG”. [ADR 0018, lines 186–189](docs/adr/0018-zero-dep-wall-joinery.md#L186-L189) identifies the opaque cover as a background overhanging by a pen. The specific discrepancy is converting that fill into visible CAD edges.

**Cause and smallest fix.** [src/elements/window.ts:384–391,508–515](src/elements/window.ts#L384-L391) emits the cover. [src/export/dxf.ts:1606–1612](src/export/dxf.ts#L1606-L1612) excludes only door and opening covers. [Lines 1685–1701](src/export/dxf.ts#L1685-L1701) outline the window polygon or path unconditionally. Skip the window's fill-only cover in the shared predicate used by both entity emission and extents (line 1816). Preserve visible sills, panes and the separate room outlines.

**Regression test.** Expand the two inserts, count and locate the strokes, then check header and model layout extents. Include a real exterior sill and a second, mirrored instance. RM9.536 addressed unpainted door and passage covers only.

### 4. An automatic whole-mm thickness stays frozen after a dimension edit

**Severity — wrong result on regeneration.** The initial figure is correct. Case `thickness` uses an automatically generated call-out and no authored text.

```arch
plan "p" { wall id=w exterior thickness 200 { (0,0) (4000,0) } dims auto walls }
```

**Observed.** No diagnostics. The only DIMENSION has group 1 equal to `200`. In memory, change its second witness point (`dim.dxf.defpoint3`) from (2000,100,0) to (2000,150,0), call `dim.render()`, write to a buffer and reopen with ezdxf. The first witness remains (2000,−100,0). The script prints

```text
before 200.0 group 1 '200'
witnesses (2000.0, -100.0, 0.0) (2000.0, 100.0, 0.0)
after 250.0 [('MTEXT', '200')]
```

**Expected.** Omit group 1. The distance along the vertical dimension after editing is 150 − (−100) = **250 mm** and the regenerated number should be 250. [Language reference, lines 2959–2962](docs/language-reference.md#L2959-L2962) calls this “a short dimension across the longest straight wall run”. [Lines 6130–6133](docs/language-reference.md#L6130-L6133) list R, φ, authored text and fractional figures as overrides and say “any other figure is the reader's own measure.” This edits the dimension itself. No wall association is assumed.

**Cause and smallest fix.** [src/scene-build.ts:865,881,887–892](src/scene-build.ts#L887-L892) passes the formatted number as explicit text. [src/elements/dim.ts:401](src/elements/dim.ts#L401) copies it to the CAD part and [src/export/dxf.ts:1464–1468,346](src/export/dxf.ts#L1464-L1468) preserves it. Leave CAD text unset for generated whole-mm thicknesses. Keep the existing drawing text for layout, fractional overrides and any explicit user override, including numeric text.

**Regression test.** Repeat the edit and re-read above for `walls` and `all`. Verify that an explicitly authored `text "200"` still stays 200 and a fractional call-out retains its precision.

## Discrepancies in the reference

### 5. A zero-length dimension stays flat

**Severity — wording.** Case `zero` compiles with no diagnostics.

```arch
plan "p" { wall id=w exterior thickness 200 { (0,0) (4000,0) } dim (0,0)->(0,0) }
```

**Observed.** The reader finds these entities on `A-ANNO-DIMS`.

```text
DIMENSION count 0
flat ['LINE', 'LINE', 'LINE', 'LINE', 'LINE', 'TEXT'] ['0']
```

**Expected from the documentation.** One dimension entity. [Language reference, lines 6130–6132](docs/language-reference.md#L6130-L6132) says “Every `dim` and `dims auto` figure is a rotated `DIMENSION` that measures along its own line”. [The DXF guide, lines 76–77](docs-site/text-to-dxf-floor-plan.md#L76-L77) repeats the universal claim.

**Cause and smallest fix.** [src/elements/dim.ts:385–394](src/elements/dim.ts#L385-L394) intentionally returns no CAD part for a zero run because it has no direction. [src/scene-build.ts:2026–2028](src/scene-build.ts#L2026-L2028) leaves it out of the parts list and [src/export/dxf.ts:1817–1827](src/export/dxf.ts#L1817-L1827) emits the primitives. Keep that behaviour, already required by [test/export-dxf-blocks.test.ts:633–636](test/export-dxf-blocks.test.ts#L633-L636). Qualify both promises with “nonzero” and explain the flat fallback.

**Regression test.** Extend the existing zero case to check the displayed 0, then move the second endpoint by 1 mm and require one measuring DIMENSION.

### 6. Explicit `material poche` on a new wall also produces SOLID

**Severity — wording.** Case `poche` compiles with no diagnostics.

```arch
plan "p" { wall exterior thickness 200 material poche status new { (0,0) (3000,0) } }
```

**Observed.** The only hatch reads `A-WALL-NEWW SOLID solid flag 1`.

**Expected from the documentation.** [Language reference, lines 1149–1152](docs/language-reference.md#L1149-L1152) describes a new wall as “hatched with its own material (`brick` is `ANSI32`), or `SOLID` when it writes no material or `material none`”. This wall explicitly names a material. The ordinary pattern for `poche` is `ANSI31` ([src/hatches.ts:424–426](src/hatches.ts#L424-L426)).

**Cause and smallest fix.** [src/hatches.ts:41](src/hatches.ts#L41) sets the default to `poche`. [src/export/dxf.ts:1570–1578](src/export/dxf.ts#L1570-L1578) checks the resolved material, so explicit and implicit poché both use solid fill. [test/wall-status-drawing.test.ts:18–19,320–339](test/wall-status-drawing.test.ts#L320-L339) specifies “SOLID for none or poché”. Add explicit `material poche` to the list of SOLID cases in the reference.

**Regression test.** Add this explicit poché input alongside the omitted, `none` and `brick` cases. Check the pattern and group 70.

## Upstream cases on the DXF path

The following checks run before the DXF writer. Two involve wall resolution and one can block strict export of a valid dimension.

### 7. An outer wall radius exceeds the model limit without a diagnostic

**Severity — wrong result.** Case `limit` uses the exact maximum centreline radius.

```arch
plan "p" { wall exterior thickness 200 { (0,0) arc (4000,0) radius 33554432 cw } }
```

**Observed.** `diagnostics: []`. The two DXF ARC radii (group 40) are **33554532** and **33554332**. SVG also draws both radii. The outer one exceeds the limit by 100 mm. Reducing the input radius to 33554333 still gives 33554433 with no error.

**Expected.** One `E_OUT_OF_RANGE` at the wall, with no out-of-range wall in the export. [Language reference, lines 449–460](docs/language-reference.md#L449-L460) says “Every coordinate and length a plan resolves to lies within **±33,554,432 mm**” and explicitly includes “a wall's thickness and arc radii”. [AGENTS.md, lines 24–30](AGENTS.md#L24-L30) requires `bounds()` and `measures()` to cover “every coordinate and length it draws”. The outer radius is `R + thickness / 2` regardless of how short the chord is.

**Cause and smallest fix.** [src/elements/wall.ts:312–338](src/elements/wall.ts#L312-L338) checks the coordinates along each face and the centreline radius. Here all face points lie near the origin. [src/geometry/band.ts:470–474](src/geometry/band.ts#L470-L474) and [src/geometry/arc.ts:273–275](src/geometry/arc.ts#L273-L275) add the offset, then [src/export/dxf.ts:309](src/export/dxf.ts#L309) writes the resulting radius. Include the outer radius among the wall's measures. Keep the retaining-wall soil allowance based on the centreline.

**Regression test.** With this thickness and chord, 33554332 must still succeed with outer radius 33554432. At 33554333 and 33554432 require the same error already returned for 33554433. Repeat in both sweep directions. Angle precision in finding 1 has no bearing on this test.

### 8. The offered arc fix collapses a short chord and repeats the error

**Severity — wrong result from a machine-applicable fix.** The first error is valid. Run both commands below or run `python3 -B report/repro.py` to splice the returned edit at the reported span.

```bash
printf '%s\n' 'plan "p" { wall exterior thickness 200 { (0,0) arc (0.0001,0) radius 0 } }' | node dist/cli.js compile - -f dxf --json
printf '%s\n' 'plan "p" { wall exterior thickness 200 { (0,0) arc (0, 0) radius 0.001 } }' | node dist/cli.js compile - -f dxf --json
```

**Observed.** The first command exits 2 with `E_ARC_RADIUS` and `Wall "exterior_1" has an arc edge with a non-positive radius`. Its `arc-radius-min` edit replaces bytes `[47,70)` with `arc (0, 0) radius 0.001`. The second command applies exactly that edit. It also exits 2 with `E_ARC_RADIUS`.

```text
Wall "exterior_1" has an arc edge of radius 0.001 spanning a 0 mm chord — no circle of that radius passes through both endpoints (the minimum is 0)
```

The CLI's own dry run also exited 2. It reported `passes: 1`, one applied fix and `unresolved: ["E_ARC_RADIUS"]`.

```bash
printf '%s\n' 'plan "p" { wall exterior thickness 200 { (0,0) arc (0.0001,0) radius 0 } }' | node dist/cli.js fix - --dry-run --json
```

**Expected.** [ADR 0022, lines 56–60](docs/adr/0022-exact-decisions-and-bounded-input.md#L56-L60) says “The `E_ARC_RADIUS` fix is solved for the endpoint as printed, so applying it always clears.” [Error catalogue, lines 375–381](docs/error-codes.md#L375-L381) also promises an automatic minimum. Keeping the endpoint at 0.0001 with the suggested radius 0.001 compiled with no diagnostics.

**Cause and smallest fix.** [src/elements/wall.ts:432–438,448–458](src/elements/wall.ts#L432-L458) rounds the endpoint to three decimal places. [src/geometry/arc.ts:147–155](src/geometry/arc.ts#L147-L155) accepts a positive radius spanning the rounded zero chord, but [lines 191–197](src/geometry/arc.ts#L191-L197) reject zero length on the next compile. When rounding would merge endpoints, preserve the endpoint with `fmtLiteral` and solve for that printed value. Withhold the edit if the snapped chord still has zero length.

**Regression test.** Apply the actual returned edit to this ASCII source and recompile. Require distinct endpoints and no second radius error. Keep a 4000 mm control, for which the edit gave radius 2000, exit 0 and four native wall arcs.

### 9. A standalone dimension triggers an empty-plan warning and blocks strict export

**Severity — false positive.** This input parses successfully. U.5 concerns an additional warning after a parse failure.

```arch
plan "p" { dim (0,0)->(4000,0) }
```

```bash
printf '%s\n' 'plan "p" { dim (0,0)->(4000,0) }' | node dist/cli.js compile - -f dxf --strict --json
```

**Observed.** Strict export exits 2 with only `W_EMPTY_PLAN` and the message “Plan has no walls, rooms, or furniture — nothing to draw”. Without `--strict`, the CLI exits 0 with the same warning and reports 8141 DXF bytes. [repro.py](report/repro.py) reads the two actual exports and prints

```text
DIMENSION A-ANNO-DIMS 4000.0 SVG text 4000
```

**Expected.** No empty-plan warning and strict exit 0. The [error catalogue, lines 4601–4607](docs/error-codes.md#L4601-L4607) gives the cause as “The plan resolved to no drawable elements.” Here the dimension has a 4000 mm run, five strokes and a figure. [Language reference, lines 6130–6132](docs/language-reference.md#L6130-L6132) explicitly describes the measuring entity.

**Cause and smallest fix.** [src/ir.ts:2825](src/ir.ts#L2825) calls [src/ir/checks.ts:269–294](src/ir/checks.ts#L269-L294), whose list of drawable kinds omits `dim`. [src/elements/dim.ts:371–402](src/elements/dim.ts#L371-L402) renders it and supplies the CAD part. [src/cli/commands-render.ts:266–288](src/cli/commands-render.ts#L266-L288) honours strict mode and suppresses the export. Count a resolved `dim` in `checkPlanDrawable` and retain the strict gate.

**Regression test.** Compile this source with strict DXF output and read the single 4000 mm dimension. Keep `plan "p" { units mm }` as the genuinely empty control.

## Coverage and independent checks

[generate.mjs](report/generate.mjs) uses seed `0x502d0f02` and rejects duplicate sources. The run covered **2,400 distinct plans, 2,800 pages**, all with empty compile diagnostics. The focused examples and controls are additional. Counts below are for a deliberately uneven selection of dimensions and radii and do not estimate prevalence in real projects.

| Family | Inputs | What varied |
|---|---:|---|
| Junction | 400 | Equal-thickness T joints, material, angle, existing / new / demolish, optional load layer for the partition, auto dimensions |
| Curve | 400 | CW / CCW, minor / major, half-chord and half-chord + 0.001 mm, door swing, hinge, quarter turns, X and Y mirrors, radius figure |
| Twins | 400 | One component placed twice with independent transforms, a room, wall, door, window, opening and dimension per placement |
| Levels | 400 | Two storeys sharing a local room id, curved polygon below, circle above, Chinese names and diameter figures |
| Text and units | 400 | Empty labels, Chinese, CAD control sequences, fractional diagonals, offsets, feet and inches, metres |
| Shallow arcs | 400 | Radius 100,000 to 33,554,432 mm, short chords and longer runs with a door |

[read.py](report/read.py) reads DXF with ezdxf, expands insertions and dimension blocks, and parses the SVG XML separately. It compares line endpoints and text anchors after reversing Y (0.008 mm), matches oriented arc endpoints (0.025 mm) and compares radii (0.006 mm). Wall layers are combined only for the SVG outline comparison. Header, declared layer, pen and host checks use the DXF tables, source parameters and expected layer names. Each file had ASCII records, AC1015, `$INSUNITS = 4`, `$MEASUREMENT = 1` and `$LWDISPLAY = 1`. All 2,800 reads completed with no errors or fixes from `doc.audit()`.

- **1,400 doors, 800 windows and 800 openings.** Insert counts and widths agreed with `describe`. The 800 windows produced 3,200 excess LINEs across all 400 twins pages. The glazing discrepancy was also reproduced on a curved wall in [repro.py](report/repro.py).
- **4,546 dimensions.** Numeric figures agreed with the reader's initial measurements within 0.0052 mm. Checks included direct hypotenuse calculations and the conversions 12 ft 6 in = 3810 mm and 1.25 m = 1250 mm. In the junction group, 114 group-1 strings were whole numbers equal to the wall thickness. The edit in finding 4 was tested separately.
- **2,000 closed room loops.** The reader joined ARCHLANG XDATA by room id on each level, checked labels and recovered areas using the shoelace formula plus signed circular segments. For bulge `b`, each correction is `r²(θ − sin θ)/2` with `θ = 4 atan(b)`. Areas matched the `area_m2` field in `describe` for each room within 0.005001 m². Separate CLI exports of levels −1 and 2, declared in reverse order, returned the same local id `r` with an empty label and 6 m² below, `书房` and 12 m² above.
- **400 shallow-arc pages.** On 386 pages, 1,162 wall ARCs failed the endpoint comparison to SVG. The missing and extra counts refer to the same unmatched pairs. A separate distance check found 232 pages with an arc endpoint more than 1 mm from the closest wall LINE endpoint. On 74 pages at least one ARC had equal start and end angles. On 69 pages the outer radius exceeded the model limit. These sets overlap.

[limits.mjs](report/limits.mjs) also exercised grid ties of both signs, zero and full-wall door widths, the exact minimum wall radius and a value 0.001 mm below it, the outer radius at the model limit, decimal commas and a Chinese label split over XDATA records. One bounded run with 256 placements produced 833,149 ASCII bytes and exactly 256 INSERTs, 256 room loops and 256 DIMENSIONs. The 3 ft door widths in `describe` were 914 mm.

I reproduced no uncaught product exception, timeout or uncontrolled memory growth in these runs. The standalone dimension in finding 9 was the only confirmed false positive. The checks cover these inputs and ezdxf readback. They do not establish behaviour in every CAD program or a general resource bound.

## Duplicate search

I ran `npm run -s lookup` on related IDs and `git grep` across `docs/backlog.md` and all tracked `cards.md` files before counting findings. Related records excluded from the count include U.5, U.13, D.4, D.5, AL3n, D1, J18, RM4.2, RM4.3b, RM4.3d, RM4.3e, RM9.63, RM9.272, RM9.349, RM9.369, RM9.370, RM9.441, RM9.467, RM9.507, RM9.511, RM9.520, RM9.527, RM9.536, RM9.585, RM9.589, RM9.621, RM9.628 and RM9.630.
