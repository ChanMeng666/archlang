# Clear height under sloped ceilings

This design is in English so the reporter can check the measurements against their house. On both the upper floor and the attic, they want to see where a bed fits, whether the stair arrives at standing height and what a higher kneewall would gain. Their priority is dashed 1.00 m and 2.00 m lines **on the floor plan**, followed by a room-by-room area comparison of the existing and renovated house. The owner approved that scope on 11 December 2026. The features below are proposed work. [Issue and discussion](https://github.com/ChanMeng666/archlang/issues/1370)

## What to measure

For one room in each state, a dimensioned section would settle the open conventions. The owner ruled on 2026-12-14 that the work starts without it, on the defaults in [Measurement conventions](#measurement-conventions); a section, once supplied, is checked against them. Mark the finished floor, inside wall faces, kneewall, ridge and any floor above. Measure the ceiling lining at two known horizontal positions on each distinct slope, or give its pitch and one measured point. Mark where a flat ceiling meets it. Identify dimensions estimated from photographs. The reported main roof (about 37°) and cross-wing (about 20°, with higher eaves) give the exterior shape but leave the lining depth and the two valleys unresolved.

Today `roof polygon` draws the eaves outline. `roof overhang` follows the outer face of a closed wall ring. The core already reports authored height data and can derive clear height from the storey and slab above. A downstream preview may assume a flat slab. Interior measurements need their own evidence. [Roof element](../../../../src/elements/roof.ts) · [Height datum](../../../../src/datum.ts)

Model each surface as a bounded polygon in plan with an affine elevation on it, `z(x,y)`. Record its storey, roof, surface kind, reference line, datum and source. Start with a rectangular symmetric gable with two parallel support lines and a declared ridge direction, or a mono-pitch with a directed rise. Preserve the existing eaves ring, wall dependencies, arc restrictions and mitres. Record eaves and verge projections separately. Say whether an eaves measurement was taken at the wall face or at the projecting edge.

Author the finished ceiling independently, or derive it from an exterior plane with an explicit build-up and offset direction. A measured kneewall can anchor the slope where the lining meets it. A low partition or access hatch cannot establish the surface behind it. With a fixed wall-face datum and lining, lengthening the overhang leaves the interior contour in place. Keep existing storey `clear`, height-field gates and room area fields at their present meanings.

## From one surface to lines and areas

1. Intersect the room's finished-floor footprint with its ceiling patches on that storey. Account for holes by their footprint. Above the upper floor, an intervening attic floor or a flat ceiling can bound the room. In a dormer, identify which interior patch owns each part. Taking the lowest exterior plane everywhere would erase the standing room gained by the dormer.
2. On each covered patch compute vertical clear height, `h = z_ceiling − z_floor`. Clip the patch by the selected thresholds. Let `F` be the covered horizontal floor area and `A(t)` the horizontal area where `h ≥ t`, with thresholds in metres. The three bands are `A(2)`, `A(1) − A(2)` and `F − A(1)`. They sum to `F`. Report missing coverage and its reason separately.
3. Extract the common edges of adjacent, different bands. At exactly 1 m or 2 m the point belongs to the upper band. A flat patch at 2 m produces a line where it meets a lower band. A whole room at 2 m has no internal boundary. Suppress seams between patches of the same band and edges against unmeasured space.
4. Use unrounded pieces for all areas, deductions, weights and totals. Round once for display. Compare files by storey and authored room ID. Flag split or unmatched rooms. Return an empty value with a reason when a complete area cannot be measured.

### A renovation pair to check by hand

Take a 6 m × 4 m room measured between finished faces. The ceiling rises at 45° from each side of the 6 m span. The floor is level. Assume an eligible ordinary room with no deductions. At 45° a metre of horizontal run gains a metre of headroom.

| State | Height at each side | Distance in from either wall at 1 m / 2 m | From 2 m | 1–2 m | Under 1 m | Counted (WoFlV) |
|---|---:|---|---:|---:|---:|---:|
| Existing | 0.50 m | 0.50 m / 1.50 m | 12 m² | 8 m² | 4 m² | 16 m² |
| Ceiling raised 0.50 m | 1.00 m | at wall / 1.00 m | 16 m² | 8 m² | 0 m² | 20 m² |

The central strip grows from 3 m to 4 m wide along the 4 m length. Both middle strips remain 1 m wide. After the lift, the 1 m threshold touches the walls and there is no internal 1 m line. The finished footprint stays at 24 m². The counted gain is 4 m². Check this synthetic pair separately from the reporter's measured room.

### Independent check of the 6 m × 4 m pair

Two methods that share no intermediate numbers. Both use a symmetric ceiling, height `h(d) = h0 + s·d`, where `d` is the horizontal distance from the nearer long wall, `s` is rise over run (1 at 45°), `W` is the 6 m span and `L` the 4 m length.

**Method 1: geometry.** Solve `h(d) = t` for the line position, then add up the strips.

| State | 1 m line at `d` | 2 m line at `d` | From 2 m | 1–2 m (two strips) | Under 1 m (two strips) |
|---|---:|---:|---|---|---|
| Existing, `h0` = 0.50 m | (1 − 0.5)/1 = 0.50 m | (2 − 0.5)/1 = 1.50 m | (6 − 2·1.5) × 4 = 12 m² | 2 × (1.5 − 0.5) × 4 = 8 m² | 2 × 0.5 × 4 = 4 m² |
| Raised, `h0` = 1.00 m | 0 m (at the wall, not internal) | (2 − 1)/1 = 1.00 m | (6 − 2·1.0) × 4 = 16 m² | 2 × (1.0 − 0) × 4 = 8 m² | 0 m² |

**Method 2: closed form.** For a symmetric ceiling with no flat part, `A(t) = L · clamp(W − 2(t − h0)/s, 0, W)`. The three bands are `A(2)`, `A(1) − A(2)` and `F − A(1)` with `F = W·L = 24 m²`.

| State | `A(2)` | `A(1)` | From 2 m | 1–2 m | Under 1 m | Counted `A(2) + ½(A(1) − A(2))` |
|---|---|---|---:|---:|---:|---:|
| Existing | 4 · (6 − 2·1.5/1) = 12 | 4 · (6 − 2·0.5/1) = 20 | 12 | 20 − 12 = 8 | 24 − 20 = 4 | 12 + 4 = 16 |
| Raised | 4 · (6 − 2·1.0/1) = 16 | 4 · (6 − 0) = 24 | 16 | 24 − 16 = 8 | 24 − 24 = 0 | 16 + 4 = 20 |

The two methods agree in every cell, and both match the table above (12/8/4/16 becomes 16/8/0/20 m²). An implementation card may use either method as a test oracle; each is separate from the clip-and-sum the evaluator will run.

## Measurement conventions

These are the defaults RM9.72–RM9.75 build on. The reporter's measured sections have not arrived. On 2026-12-14 the owner ruled that the chain starts without them, so every convention below is a default, not a finding about any real house. **Revisable** marks a choice a measured section could change. German clauses are quoted from the official text (WoFlV §§3–4); DIN 277 is cited only as this document's table above cites it.

| # | Convention | Basis | Revisable |
|---|---|---|---|
| C1 | **Finished floor.** Every height is in metres above the top of the finished floor covering of that room (FFL), not the structural slab. A floor build-up is one number per room. | WoFlV §3(1) measures to the front edge of the lining (*Vorderkante der Bekleidung*); this document's "between finished faces" reading. | Yes, if a section shows a build-up that differs between states |
| C2 | **Inner wall face.** The plan boundary of a room is the finished face of the wall lining. Distances `d` on a ceiling slope run from that face. A wall without a bounding component uses the built edge. | WoFlV §3(1), second and third sentences. | No |
| C3 | **Kneewall (*Drempel*).** Its height is the vertical distance from FFL to the point where the finished ceiling plane meets the finished inner wall face. It is not the top of the structural kneewall and not the rafter. A low partition or access hatch does not anchor the slope. | Design doc, "What to measure". | Yes |
| C4 | **Ridge.** The highest line of the finished ceiling lining inside the room, not the exterior ridge. If a flat collar ceiling cuts the slopes, the ridge is not in the room and the flat height is recorded instead. | Design doc, steps 1 and 3. | Yes |
| C5 | **Slab above.** Where a floor lies above, it bounds the room from below at the underside of its finished ceiling. If that lining is unknown, the structural underside is used and the room is flagged as unlined. | Design doc, step 1 (an intervening floor or flat ceiling can bound the room). | Yes |
| C6 | **Sloped and flat ceiling meet.** The meeting line is where the sloped plane reaches the flat height, `d = (hc − h0)/s`. A flat patch at exactly 1 m or 2 m is in the upper band. A flat room at exactly 2 m has no internal line. | Design doc, step 3. | No |
| C7 | **Slope given as two points, or a point and a pitch.** Two points are `(d1, z1)` and `(d2, z2)` on one run, with `d` from C2 and `z` above FFL (C1). One point plus a pitch is `(d1, z1)` and a rise over run, `s`. Degrees convert by `s = tan(angle)`; 45° is `s` = 1. The lining pitch is independent of the roof's exterior pitch unless a build-up is declared. | Design doc, "What to measure" and "Model each surface…". | Yes, for the reporter's cross-wing with its higher eaves |
| C8 | **Clear height.** At a plan point, `h = z_ceiling − z_floor`: vertical, from FFL up to the lowest finished surface above (C4, C5). It is not measured perpendicular to the slope. | Design doc, step 2. WoFlV §4 says *lichte Höhe* without stating a direction; the vertical reading is this document's default. | Yes |
| C9 | **Lines and zone areas.** For thresholds `t` of 1.00 m and 2.00 m, the line is where `h = t`; the point at `t` belongs to the upper band. `F` is the horizontal floor area, `A(t)` the horizontal area where `h ≥ t`. Zones are from 2 m (`A(2)`), 1–2 m (`A(1) − A(2)`) and under 1 m (`F − A(1)`). Areas are horizontal projections and stay unrounded until display. | Design doc, steps 2–4. | No |
| C10 | **Counted area (WoFlV).** For an eligible ordinary room: `A(2)` at 100 %, the 1–2 m zone at 50 %, under 1 m not counted. Deductions under §3(3) (stairs, chimneys, niches) come first and are out of scope here. | WoFlV §4 Nr. 1–2. Weights for winter gardens and balconies (§4 Nr. 3–4) are not used. | No, unless the owner names another profile |

Nothing in this table adds a rule beyond the design doc and the two German clauses. Where the design doc was silent (C1, C2, C5 reading) the choice follows the WoFlV text.

## A constructed reference section

**This room is constructed, not measured.** It is plausible but describes no real house, and it must never be cited as evidence about the reporter's. It exists so RM9.72–RM9.75 have a second hand-checkable pair that includes a flat ceiling, which the 6 m × 4 m pair lacks.

An attic room with a symmetric ceiling, before and after a renovation that raises the kneewall and the collar ceiling.

| Item | Before | After |
|---|---|---|
| Attic FFL above ground-floor FFL | +5.40 m | +5.40 m (unchanged) |
| Room width `W` between inner faces, across the ridge | 5.00 m | 5.00 m |
| Room length `L`, along the ridge | 4.50 m | 4.50 m |
| Kneewall height `h0` (C3) | 0.80 m | 1.10 m |
| Lining slope `s` (C7) | 0.75 (36.87°) | 0.75 (36.87°) |
| Slope as two points `(d, z)` | (0, 0.80) and (2.00, 2.30) | (0, 1.10) and (1.8667, 2.50) |
| Flat collar ceiling `hc` (C4) | 2.30 m | 2.50 m |
| Floor above | none | none |

The collar is flat between the two meeting lines (C6): before, `d = (2.30 − 0.80)/0.75 = 2.00 m`, so the flat part is 5.00 − 4.00 = 1.00 m wide; after, `d = (2.50 − 1.10)/0.75 = 1.8667 m` and the flat part is 5.00 − 3.7333 = 1.2667 m wide. Positions below are measured across the width from the west inner face, `x` in 0 to 5.00 m (east face at 5.00 m); every line runs the 4.50 m length and is mirrored about `x` = 2.50 m.

**Line positions.** `d = (t − h0)/s`.

| Line | Before | After |
|---|---|---|
| 1 m | `d` = 0.2/0.75 = 0.2667 m; `x` = 0.2667 and 4.7333 | none: `h0` = 1.10 m is above 1 m everywhere |
| 2 m | `d` = 1.2/0.75 = 1.60 m; `x` = 1.60 and 3.40 | `d` = 0.9/0.75 = 1.20 m; `x` = 1.20 and 3.80 |
| Slope meets flat ceiling | `x` = 2.00 and 3.00 | `x` = 1.8667 and 3.1333 |

Neither collar height is exactly 2 m, so no flat patch sits on a threshold.

**Zone areas by geometry** (strips × `L` = 4.50 m). `F` = 5.00 × 4.50 = 22.50 m².

| Zone | Before | After |
|---|---|---|
| From 2 m | (3.40 − 1.60) × 4.5 = 1.80 × 4.5 = 8.10 m² | (3.80 − 1.20) × 4.5 = 2.60 × 4.5 = 11.70 m² |
| 1–2 m | 2 × (1.60 − 0.2667) × 4.5 = 2 × 1.3333 × 4.5 = 12.00 m² | 2 × 1.20 × 4.5 = 10.80 m² |
| Under 1 m | 2 × 0.2667 × 4.5 = 2.40 m² | 0 m² |
| Sum | 22.50 m² | 22.50 m² |
| Counted (C10) | 8.10 + ½ × 12.00 = 14.10 m² | 11.70 + ½ × 10.80 = 17.10 m² |

**Cross-check by the closed form** `A(t) = L · (W − 2(t − h0)/s)` (valid while `t` ≤ the flat height): before, `A(2)` = 4.5 × (5 − 3.2) = 8.10 and `A(1)` = 4.5 × (5 − 0.5333) = 20.10, so the zones are 8.10, 12.00 and 2.40. After, `A(2)` = 4.5 × (5 − 2.4) = 11.70 and `A(1)` = `F` (since `t` ≤ `h0`), so the zones are 11.70, 10.80 and 0. The counted gain is 3.00 m².

## Slot for the reporter's measured section

When the reporter supplies a dimensioned section of one room in each state (the "What to measure" list), RM9.71 resumes: check it against C1–C10 and the two pairs above before RM9.72 is accepted. Specifically, derive its line positions and zone areas by both methods, list each convention it contradicts, and note which dimensions came from photographs. A contradicted convention marked **Revisable** is updated here and in the cards that cite it; one marked **No** goes to the owner. Measured results go in a new subsection after this one and never replace the constructed section. Until then no card waits on this slot.

## Measurement basis

The geometric bands can be reported for any chosen thresholds. A profile names the purpose and the eligible floor area to which its weights apply.

| Basis | How it treats sloped space |
|---|---|
| Germany, WoFlV §4 | In an eligible ordinary room, headroom of at least 2 m counts fully. From 1 m inclusive to below 2 m counts half. Below 1 m contributes zero. Clauses 3–4 give distinct weights to spaces such as unheated winter gardens and balconies. [Official text, §4](https://www.gesetze-im-internet.de/woflv/__4.html) |
| Germany, WoFlV §§1–3 | Establish scope, room use and floor area between finished faces. Locate exclusions such as stairs with more than three rises and their landings, door recesses and qualifying niches. A chimney deduction requires both height over 1.50 m and footprint over 0.10 m². A roof penetration alone establishes neither. [§1](https://www.gesetze-im-internet.de/woflv/__1.html) · [§2](https://www.gesetze-im-internet.de/woflv/__2.html) · [§3](https://www.gesetze-im-internet.de/woflv/__3.html) |
| Germany, DIN 277:2021-08 | §5.3 distinguishes levels and differing heights, including sloping surfaces. §6.2 measures net room area horizontally at floor level. DIN 277 has its own area definitions. WoFlV weighting needs its own column. [DIN edition](https://www.dinmedia.de/de/norm/din-277/342217323) |
| UK, England's nationally described space standard | Gross internal area generally excludes headroom below 1.5 m. Qualifying eaves storage at 900–1500 mm counts half. IPMS separately identifies limited-use areas within its measurement. [England §10(f–g)](https://www.gov.uk/government/publications/technical-housing-standards-nationally-described-space-standard/technical-housing-standards-nationally-described-space-standard) · [IPMS All Buildings §D.3](https://www.rics.org/content/dam/ricsglobal/documents/standards/IPMS%20All%20Buildings%20-%20final.pdf#page=15) |
| US, appraisal under ANSI Z765-2021 | Fannie Mae's guidance excludes portions below 5 ft from qualifying finished area. At least half the room's finished area must reach 7 ft. [Fannie Mae measuring guidance](https://singlefamily.fanniemae.com/media/30266/display#page=1) |
| New Zealand, habitability | For a sloping habitable room, regulation 10 requires 2.1 m in an existing house or 2.4 m in a new house over at least half the floor area. Disregard parts below 1.5 m in that calculation. [Housing Improvement Regulations 1947, regulation 10](https://www.legislation.govt.nz/secondary-legislation/pco-drafted/1947/200/en/latest.pdf#page=8) |

For the German option, locate deductions before weighting the affected bands. Establish the use of storage behind a kneewall (*Abseite*) independently of its room label. With sufficient inputs, print `counted (WoFlV)` as the eligible full band plus half the eligible middle band for an ordinary room. If eligibility or deductions are unknown, keep the measured bands and withhold the counted figure and any total that requires it.

A Bruchköbel attic sales plan labels 1 m and 2 m clear height. A district building guide uses 1.50 m and 2.20 m lines for another purpose. These examples support selecting print thresholds independently of the measurement profile. [Bruchköbel plan, p. 14](https://hermann-immobilien.de/wp-content/uploads/2023/09/Expose-Bruchkoebel_Final-mit-Grundrissvariante.pdf#page=14) · [Südwestpfalz building guide, p. 33](https://www.lksuedwestpfalz.de/buergerservice/abteilungen/bauen-und-umwelt/bauen/bauherrenbroschuere-final-stand-250205.pdf?cid=qd4#page=33)

## Output and staging

Under the owner's narrow opt-in amendment (RM-D188), an explicit plan-output selection adds thin dashed contours and height labels to the selected storey's ordinary 2D Scene. SVG, DXF and PDF receive the same segments. A separate schedule selection prints band columns, with a counted column for a selected measurement profile. Both outputs read the same geometry. Changing the roof updates both when the lining derives from it. Sections, elevations, roof views and 3D meshes stay downstream.

| Cards | Acceptance milestone |
|---|---|
| RM9.71–RM9.73 | Agree the measured section. Declare the exterior and lining surfaces. Compute band areas, segments and coverage for both storeys. Keep the entrance canopy separate from living space. |
| RM9.74, then RM9.75 | Read the 1.00 m and 2.00 m lines on each floor plan at print scale. Then compare the four schedule columns by room between files. Check the printed and JSON rows against one calculation. |
| RM9.76 | Check each known opening head across its whole width, including both jambs and crossings between patches. Compare the authored head before host-wall clamping. Distinguish lining conflicts, roof breaches and incomplete coverage. Include a valid high gable window. |
| RM9.77 | Build the pitched preview and gable-wall tops downstream under 3D.4. Check roof visibility, provenance and replay. Sections can consume these planes after DS12 and DS13. |
| RM9.78, by trigger | After single-roof acceptance, use measured junction sections to split hips, half-hips, unequal wing valleys, dormer cheeks, roof-window and hatch reveals, and chimneys into implementation cards. This includes the roof window requested in #405. Explicit planes can proceed independently of M.16's inferred ridges. |

Engineering estimates, dependencies and tiers are in the [roadmap cards](../cards.md).

The owner decided (2026-12-11) who computes the WoFlV counted area. `describe()` exposes the band areas and the named profile’s counted area under an explicit analysis option, and the schedule only prints those values. Without that option, `describe()` output is byte-identical. Drawing options never change analytical facts.

## Acceptance and budgets

- Pin each new language form with the corpus SHA-256 law over SVG, `describe()` and `lint()`. With display options off, retain the height-stripping drawing comparison and byte-identical legacy outputs. With either option on, only the selected contours, their labels and the selected schedule cells may change. Everything else stays byte-identical. Any further layout change, such as moving an existing label or dimension or changing the page size, needs a new owner ruling. The drawing selection never changes the underlying analytical facts. [Height tests](../../../../test/height-byte-identity.test.ts)
- Exercise a ridge crossing, flat threshold patches, incomplete coverage, imports, a nondefault datum, rotations and reflections. Test both legacy roof spellings. At print scale check label overlap, sheet fit and distinction from the eaves outline. Read the SVG strokes, PDF dashes and DXF layer and linetype from actual exports.
- Bound thresholds, intersections, clipped pieces, vertices, segments and labels. Charge work before allocation. Check derived coordinates and lengths against `MODEL_RANGE_MM`. Return catalogued diagnostics with source spans in deterministic order. Budget contour strokes and labels separately from the roof outline. Include transformed endpoints and text extents in drawing costs and bounds.
- Measure the generated spec delta before choosing syntax. The audit counted 29,705 UTF-16 units. The strict cap left 294, including 150 reserved for RM9.68. Recheck the remaining 144 against the implementation base. Prefer API or CLI selections for display and profile. Trim demonstrable duplication before asking the owner about a measured deficit. [Spec audit](spec-context-audit.md)

## Comparable tools

Sweet Home 3D builds sloping ceilings from wall-end heights. Its roof-window example uses a tilted wall as the window host. Test the lining, host and reveal separately. FreeCAD BIM starts a roof from a closed wire with per-edge slopes, runs and overhangs. It can cut wall tops to the roof. These examples inform the single-roof and gable-top cases. [Sweet Home 3D window example](https://www.sweethome3d.com/blog/how-to-design-a-sloping-ceiling-with-window/) · [FreeCAD BIM Roof](https://github.com/FreeCAD/FreeCAD-documentation/blob/main/wiki/Arch_Roof.md)

An IFC roof can aggregate slabs, framing and subsidiary roofs such as dormers. Bonsai uses edge-specific angles for gable and hip classification. Those relationships are useful for downstream assemblies. The interior lining and the floor beneath it still need measured references. [buildingSMART IfcRoof](https://standards.buildingsmart.org/IFC/RELEASE/IFC4/FINAL/HTML/schema/ifcsharedbldgelements/lexical/ifcroof.htm) · [Bonsai roof model](https://github.com/IfcOpenShell/IfcOpenShell/blob/v0.8.0/src/bonsai/bonsai/bim/module/model/roof.py)
