# Export audit at 10a7d3bc9083014d91edd401111dfebcfe036de6

**37 distinct source drawings, 11 affected.** Each source counts once across formats, levels, views and repeat runs. Counts cover the reproducible corpus under `report/`. A source counts as affected when a measured discrepancy or an interoperability limit is confirmed. Of eight confirmed groups, six have no matching card, including one in a frozen feature. Two reproduce existing cards. U1 is excluded. No product changes.

## Reproduce

Run from the checkout root using Node 24.22.3, npm 11.19.1 and Python 3.12 with PyMuPDF 1.26.6 and Pillow 13.0.0. Each case below links the complete minimal source. All names and geometry were made for this audit. For a fresh Python environment install the two reader dependencies with `python3 -m pip install PyMuPDF==1.26.6 Pillow==13.0.0`.

```sh
npm ci
npm run build
python3 -B report/run.py
```

Every per-case command below runs the following commands with the linked file on stdin. The driver keeps the output in memory except for multi-storey comparisons in a disposable directory under `report/`. The driver prints `FAIL` for a reproduced discrepancy and finishes the census. It does not use the exit status to count discrepancies. An unexpected CLI failure or unreadable file stops the run.

```sh
node dist/cli.js describe - --json --facts walls
node dist/cli.js compile - -f svg -o -
node dist/cli.js compile - -f png -o - --width 1072
node dist/cli.js compile - -f pdf -o -
node dist/cli.js compile - -f dxf -o -
node dist/cli.js compile - -f txt -o -
```

[The DXF reader](report/cad.py) uses only the Python standard library. It reads code/value pairs, header, tables, blocks and model space, resolves INSERT transforms and dimension blocks and reflects CAD Y once. Coordinates below use plan axes in mm, x right and y down, unless marked otherwise. It checks declared layers and metric headers. No repository DXF helper or exporter imports. PDF evidence comes from the delivered bytes via MuPDF. The scale and remodel checks found no optional content groups in PDF. Layer names and group codes below refer to DXF, with the corresponding geometry and ink measured in the flat PDF. TXT is a coarse location check. There are 23 fixed sources and 14 generated with seed 34017. The tally covers these sources and excludes exploratory CLI probes. The reader checks the ASCII subset used here with single-level rigid blocks. AutoCAD and Acrobat were not run.

## Deduplication

Compared against [cards.md](docs/plans/product-roadmap/cards.md) at the revision above before ranking. RM9.535 fixed the no-paper limit and ordinary dashes. RM9.641 covers scale precision, glyph fallback and wall seams per [CHANGELOG](CHANGELOG.md?plain=1#L370-L373). The two PDF cases below exercise other paths. [ADR 0021](docs/adr/0021-plan-first-view-deprecated.md) freezes the deprecated projection covered by V1. RM9.738 covers K1 and RM9.715 covers K2. Both are excluded from the new issue count. The normal-width and no-paper controls pass. P1 denotes a physically incorrect placement. P2 denotes a visible or interoperability error with a usable workaround. P3 denotes a narrower drafting edge case.

| Rank | Group | Affected source names | Card comparison |
| --- | --- | --- | --- |
| P1 | G1 · Hinge misses the jamb | junction, bend | New geometry failure, adjacent to RM9.630 and RM9.666 |
| P2 | D1 · Continuous walk in CAD | walk | New, RM9.535 covers PDF |
| P2 | D2 · CAD metadata capacity | metadata | New, distinct from RM9.272 |
| P2 | F1 · Oversized scaled PDF | oversize | New, RM9.535 covers the unscaled branch |
| P2 | V1 · Missing walls in both views | derived, levels | New, feature frozen by ADR 0021 |
| P2 | K2 · Unreported page clipping | clip, cliproom | Existing RM9.715 |
| P3 | F2 · Zero-width demolition | zero | New, distinct from RM9.535 |
| P3 | K1 · Translation changes the reading | tie | Existing RM9.738 |

## Confirmed, highest severity first

### P1 · G1 · Hinge floats 100 mm beyond the end of its jamb

[junction.arch](report/cases/junction.arch) · `python3 -B report/run.py junction bend plainarc`

```arch
plan "Test" {
  wall id=w exterior thickness 200 { (-1000,1000) arc (0,0) radius 1000 cw (4000,0) }
  door at (0,0) width 1200 wall w hinge right
}
```

- `describe` reports one door of width 1200, outer bounds 5100 × 1100, no diagnostics. DXF A-WALL-EXTR ends at **(600,100)–(600,−100)**. In the expanded A-DOOR block the leaf starts at **(600,200)** and ends at (600,1400). The 90° ARC has radius 1200 and centre (600,200). PDF has `600 100 l 600 -100 l` on the wall, `600 200 m 600 1400 l` on the leaf and a cubic ending at (−600,200). SVG has the same separation. PNG red minima on the jamb, halfway across the gap and on the hinge read **27, 255, 85**. TXT shows the opening, with no swing detail.
- The [language reference](docs/language-reference.md?plain=1#L2161-L2183) says “A door's leaf hangs on a **jamb of the curved opening**” and the cut “follows the adjoining faces up to the jambs”. This is a tangent join with no turn. The centre of the quarter circle is (0,1000). The right half of the opening lies on the straight run, so x = 1200/2 and −100 ≤ y ≤ 100 on its jamb. The hinge must touch that segment. Instead y = 1000 − √(1000² − 600²) = 200, the continuation of the circle. The leaf and its swing miss the frame together.
- [bend.arch](report/cases/bend.arch) puts the centre 1500 mm along the arc, 70.796 mm before the join. Hinge (541.9072,159.5617) is **59.711 mm** from the finite jamb (537.6834,100)–(523.5005,−100). [plainarc.arch](report/cases/plainarc.arch) continues the same circle. The same hinge falls on the jamb at x = 600 between y = 78.0456 and 329.1796, giving zero gap.
- [`src/geometry/band.ts`](src/geometry/band.ts#L1069) · `openingCut` and `cutThrough` follow the adjoining wall. [`src/geometry.ts`](src/geometry.ts#L182) · `arcCutJambs`, `doorSwing` and `doorLeaves` use the host circle for both ends. [`src/elements/door.ts`](src/elements/door.ts#L387) · `drawDoor` passes those leaf and arc points to both exporters. Check the common geometry before changing either serializer.
- Related to RM9.630 and RM9.666 (#2595), which address the cut itself and leftover wall strips. Here the cut is clear. RM9.742 concerns swing choice and furniture collision. AF108 calls for a receiver test. None tracks a hinge off the finished jamb.

### P2 · D1 · A dashed walk becomes a continuous line in CAD

[walk.arch](report/cases/walk.arch) · `python3 -B report/run.py walk` adds `--overlay circulation` to the SVG, PNG, PDF and DXF commands.

- The one 900 mm door leads into one 4000 × 3000 room. The [documented walk](docs/language-reference.md#circulation) measures 1300 mm in `describe`. The matching LINE runs from (1950,150) to (1950,1450) on A-ANNO. Its group 6 is absent and the layer's group 6 is **CONTINUOUS**. SVG prints `stroke-dasharray="53.76 33.6"` and PDF uses `[53.76 33.6] 0 d`. Sampling the PNG at x = 1950 and y = 960, 1000 and 1050 gives red **51, 251, 51** across one gap.
- [ADR 0007](docs/adr/0007-opt-in-source-annotation.md?plain=1#L16) says “the DXF/PDF sister backends read the same Scene”. The path should retain a broken line type so it can be distinguished from continuous drafting ink. Independent check from the 4200 mm outer span gives the thin pen 4200 × 0.0016 = 6.72 mm and the walk's 8 and 5 pen units give 53.76 mm ink and 33.6 mm gap. A named CAD approximation could differ in pitch. A solid line has no gaps.
- [`src/overlays/circulation.ts`](src/overlays/circulation.ts#L109) · `circulationOverlayNodes` supplies only `paint.dash`. [`src/export/dxf.ts`](src/export/dxf.ts#L1714) · `emit` uses `dxfLineType(node.lineType)` alone. No matching card found. RM9.535(1) addresses the converse in PDF.

### P2 · D2 · A single room exceeds the CAD extended-data limit

[metadata.arch](report/cases/metadata.arch) · `python3 -B report/run.py metadata`. The one label is 2730 copies of 室. No tables or walls are required.

- `describe` retains 2730 characters. The CLI emits one A-AREA LWPOLYLINE with 66 group-1000 strings, each ≤250 ASCII bytes. They reassemble correctly in this reader. Their **16388 bytes** exceed AutoCAD's 16 KB extended-data limit per entity even before record overhead. This is an interoperability risk, with no claim that a particular reader discarded a specific tag.
- [Room outlines in DXF](docs/language-reference.md#output-formats) specifies the JSON pair. Autodesk AutoLISP Reference, `xdsize` and `xdroom`, limits total xdata to 16 KB per object. `["a",""]` costs 8 bytes and each JSON escape `\u5ba4` costs 6. Thus 8 + 2730 × 6 = 16388 > 16384. One fewer character gives 16382 payload bytes. An interoperable export needs to stay within the aggregate limit or report the loss.
- [`src/export/dxf.ts`](src/export/dxf.ts#L265) · `DxfBuilder.roomArea`, called by `toDxf`, splits the JSON per string without checking the total. RM9.272 considers control codes, copies and the work limit. RM9.715 concerns page clipping. Neither addresses the per-entity capacity. This finding counts only the capacity issue.

### P2 · F1 · A scaled sheet grows past the 14,400 pt reader limit

[oversize.arch](report/cases/oversize.arch) · `python3 -B report/run.py oversize unscaled`

- Actual output includes `W_SCALE_OVERFLOW`, `bbox_outer = 260000 × 200`, `fits = false`. The SVG is 5230 × 841 mm. DXF has two 260000 mm faces on A-WALL-EXTR. PDF 1.3 has a MediaBox of **14825.197 × 2383.937 pt**, UserUnit 1. MuPDF opens it. Consumers enforcing the 14400-unit limit cannot use the whole page at this size. No claim of observed clipping in Acrobat.
- The [paper contract](docs/language-reference.md#when-it-does-not-fit) says “Nothing is clipped” and “the page grows past the paper”. The [PDF paragraph](docs/language-reference.md#what-paper-mode-changes-in-the-output) calls 14,400 pt “the longest page a PDF reader opens”. The 14,400-unit bound is an implementation limit for readers such as Acrobat (Adobe PDF Reference, Appendix C). This is a compatibility risk. The 260000/50 = 5200 mm wall alone needs 14740.157 pt. Including 30 mm of margins gives 5230 × 72/25.4 = 14825.197 pt. The scale arithmetic is correct. The file needs an explicit representability check or a compatible page encoding that preserves physical scale. A fit warning alone leaves an out-of-range PDF.
- [unscaled.arch](report/cases/unscaled.arch) gives **14400 × 3661.998 pt** for the same wall. In [`src/export/pdf.ts`](src/export/pdf.ts#L723), `toPdf` applies `MAX_PAGE_PT` only without a paper page. The nearby 10²¹ guard is for PDFKit number serialization. RM9.535(3) explicitly covers files without `paper`, a distinct branch of this calculation.

### P2 · V1 · Both projections omit the entire shell generated by `walls from rooms`

[derived.arch](report/cases/derived.arch) · `python3 -B report/run.py derived written levels`. Each of the four graphical compile commands also runs with `--view iso` and `--view axon`. Measurements always come from the plan.

```arch
plan "Test" {
  room id=r at (0,0) size 4000x3000
  walls from rooms exterior 200 partition 100
}
```

- The facts include one closed 200 mm exterior wall, source `rooms`, and a 4200 × 3200 outer box. Plan DXF has eight exterior edges. For **each projection**, DXF has only four V-3D-FLOR lines, PDF has one painted face, SVG one face path. [written.arch](report/cases/written.arch) uses the same rectangular ring with explicit coordinates. Same facts for dimensions, same eight plan edges, now **24 V-3D-WALL lines, six PDF faces and six SVG paths** per view. At fixed PNG width 1072 the iso heights are 734 versus 1108 px, axon 1013 versus 1429.
- [levels.arch](report/cases/levels.arch) has two such storeys, a door below and a window above. Each view has eight floor edges, two PDF faces, no V-3D-WALL or V-3D-GLAZ. The projected upper origin is correctly at (0,−6000/√6) in iso and (0,−3000) in axon. All eight floor edges match [the documented projection](docs/axonometric.md#the-constants).
- Expected under [what the view draws](docs/axonometric.md#what-the-view-draws-and-where-the-geometry-comes-from) — “a wall solid is the **joined wall outline**”. Both single-storey rings have outer corners (−100,−100) to (4100,3100), inner corners (100,100) to (3900,2900). Identical walls should supply the same faces. A window also needs its glazing band.
- [`src/view/extrude.ts`](src/view/extrude.ts#L176) · `extrudeWalls` filters the storey's elements for explicit walls. `src/ir/types.ts` · `RWallsFromRooms` explains why the derived walls live in `ResolvedPlan.walls` only. [`src/view/iso.ts`](src/view/iso.ts#L52) · `toIso` receives only the surviving faces via `facesOf`. No matching card found. RM9.482 concerns landing doors. ADR 0021 freezes this illustrative view for removal in 2.0. Recorded for diagnosis only.

### P2 · K2 · Both ends of Chinese text fall outside A4 without a warning (duplicate)

[clip.arch](report/cases/clip.arch) and [cliproom.arch](report/cases/cliproom.arch) · `python3 -B report/run.py clip cliproom`

- A4 portrait, 1:50. Both reports say `fits: true`, omit `drawing_fits: false` and return no diagnostics. Both SVG strings and both DXF TEXT values are complete. A dimension override of 86 区 has DXF anchor (1500,387.5) in the dimension block. Its PDF ink bounds run from **−7.399 to 603.023 pt** on a 595.276 pt page. Page-bounded extraction reads **84 of 86**. With a room name of 110 区 the anchor is (2000,1480), ink runs from **−14.623 to 610.178 pt** and extraction reads **106 of 110**. Unbounded extraction recovers every character. The dimension-only source has no plan symbols in TXT.
- The [paper text sizes](docs/language-reference.md?plain=1#L129-L130) give 2.5 mm for dimensions and a 2 mm minimum for room names. At one em per full-width glyph, 86 × 2.5 = 215 mm and 110 × 2 = 220 mm. Both exceed the entire 210 mm sheet. Expect `W_DRAWING_OVERFLOW` as specified by [RM9.715](docs/plans/product-roadmap/cards.md#rm9-715), which already tracks both cases.
- [`src/ir/sheet.ts`](src/ir/sheet.ts#L99) · `sheetExtents` and [`src/chrome-layout.ts`](src/chrome-layout.ts#L308) · `dimReach` do not account for both full runs. `reachPoints` bounds dimension text by its anchor ± one font size. See [`src/sheet.ts`](src/sheet.ts#L443) · `drawingOverrun`, `resolveSheetDrawn` and [`src/export/pdf.ts`](src/export/pdf.ts#L561) · `drawText`. The loss is at the page boundary.

### P3 · F2 · Zero-width demolition lines become continuous PDF hairlines

[zero.arch](report/cases/zero.arch) · `python3 -B report/run.py zero normal`

- One demolition wall, axis (0,0)–(4000,0), faces at y = ±100. `wall_status.counts.demolish = 1`. SVG has `stroke-width="0"` and `stroke-dasharray="0 0"`. DXF retains four DASHED lines on A-WALL-DEMO as expected for its independent pens. PDF emits `0 w`, `[] 0 d`, `S`. At 1072 × 312, the central crop (240,110)–(850,200) has red range **255–255 in PNG, 224–255 in PDF**. It includes the two long faces at rows 136 and 176 and no page furniture.
- [Theme](docs/language-reference.md#theming) defines `lineWeight` as a “multiplier on all stroke widths”. SVG 1.1 §11.4 makes a zero-width stroke invisible. PDF 32000-1 §8.4.3.2 makes zero the thinnest device line. A zero times 11.2 stroke should leave the background untouched. [normal.arch](report/cases/normal.arch) gets red 27–255 in both, with PDF dash [38.4 25.6].
- [`src/export/pdf.ts`](src/export/pdf.ts#L136) · `drawNode` and `applyPaint` retain the stroke, turn off the all-zero dash and ask PDFKit to stroke at zero width. RM9.535(1) fixed ordinary dashes. It does not address the zero-pen case.

### P3 · K1 · Translating a door changes the reading by 0.01 mm and removes its DXF override (duplicate)

[tie.arch](report/cases/tie.arch) and [origin.arch](report/cases/origin.arch) · `python3 -B report/run.py tie origin`

- Both report width 900.005. All nine measured dimensions survive in both plans. The two horizontal chains give 4000 and 4200 each, the vertical pair gives 3000 and 3200, and the opening chain adds 1649.9975 + 900.005 + 1649.9975 = 4200. Moving the room 2000 mm right changes the SVG, PDF and DXF anonymous dimension block from **900.01 to 900**, while all three schedules stay at **900.01**. The native DIMENSION loses group 1. The received points are x = 4450.0025 and 3549.9975 at y = −100, versus 2450.0025 and 1549.9975 before translation.
- Both decimal differences equal 900.005 mm. At the half-hundredth they must yield 900.01 under [RM9.738](docs/plans/product-roadmap/cards.md#rm9-738) D1/D2, which covers this exact rounding path. The [DXF dimension contract](docs/language-reference.md#output-formats) specifies an override for a fractional reading.
- [`src/scene-build.ts`](src/scene-build.ts#L388) · `emitChain`, [`src/elements/dim.ts`](src/elements/dim.ts#L115) · `dimTextPrim` subtracts the endpoints before formatting, [`src/num-format.ts`](src/num-format.ts#L104) · `makeNumFmt` rounds, [`src/export/dxf.ts`](src/export/dxf.ts#L1475) · `writePart` infers a whole reading from the printed digits. Already tracked, counted once.

## Unconfirmed or contract-dependent observations

**U1 · Empty cased opening outside the CAD viewport** (potential P3, excluded). [passage.arch](report/cases/passage.arch) · `python3 -B report/run.py passage`. The 4000 mm opening consumes its host, so `describe` has a 12000 mm outer span and TXT marks the rightmost third. Its empty OPENING-4000 INSERT lands correctly at (8000 + 12000)/2 = 10000. CAD header x spans only 0…1000 and the viewport ends at 1026.31582. There is no visible missing ink. The [DXF contract](docs/language-reference.md#output-formats) says “the opening view holds” the extents but does not settle whether to include invisible references. [`src/elements/opening.ts`](src/elements/opening.ts#L218) · `cadPart` supplies the reference, [`src/export/dxf.ts`](src/export/dxf.ts#L1833) · `toDxf` skips `isUnpaintedCover` in the extent pass before `openingView`. Related to RM9.536 and RM4.2/J18, neither explicitly addresses the combined case.

## Other measured coverage

| Source | Result |
| --- | --- |
| [levels](report/cases/levels.arch) | All ten files match byte for byte. For each drawing format use `-o <dir>/test.<ext>` in place of stdout, compare `test.L-1.<ext>` and `test.L2.<ext>` to the single-file commands with `--level -1` and `--level 2`. The selected facts, Hall/书房, 4000/5000 dimensions, door/window symbols and blocks follow their own storey. A3 at 1:50. As documented, `--view iso` with TXT or with `--level 2` exits 3. |
| [imperial](report/cases/imperial.arch) | A0 portrait 1:100 gives 2383.937 × 3370.394 pt. 12ft6in = 3810 mm and 6in rounds to 152. Face and clear dimensions 3810 ± 152 = 3962 and 3658 in PDF, SVG and two native DXF measurements. PDF segments measure 39.6194 and 36.5794 mm on paper versus 39.62 and 36.58 expected. A 3ft opening rounds to 914 mm, x = 1448…2362, tag `D01 91,4`. |
| [mixed](report/cases/mixed.arch) | Chinese and Latin text wraps at the same two spaces in SVG, DXF and PDF. TXT and the facts retain the whole name. Optional CJK face installed by npm. |
| [fixtures](report/cases/fixtures.arch) | One canonical sofa block. Page turns 90°, 270°, 180° produce CAD turns 270°, 90°, 180° about (500,1200), (4300,1200), (2500,3300). All 108 transformed straight segments match PDF strokes. TXT has three S markers. |
| [renew](report/cases/renew.arch) | DEMO has four dashed edges, no hatch. PDF and SVG have two dashed outlines including the legend. New brick has CAD ANSI32 on A-WALL-NEWW and solid ink in PNG, per [remodel rules](docs/language-reference.md?plain=1#L1199-L1220). The 200 mm exterior wall keeps five outline edges. Its lower face at y = 100 breaks only at x = 3950…4050 for the new 100 mm return, which owns three edges. The separate demolition outline spans x = 1950…2050. All 12 edges match the PDF. |
| [circle](report/cases/circle.arch) and [curvewin](report/cases/curvewin.arch) | π × 2.7² = 22.90 m². Nonplotting A-AREA has two −1 bulges, A-FLOR a 2700 mm circle. φ5400 and R3000 each occur in one rotated linear DIMENSION with override, per RM9.370. The 1200 mm window at radius 3000 spans 0.4 rad. Four glazing-layer arcs have that sweep, radii 2900, 2975, 3025, 3100 and matching PDF endpoints. |

In `imperial` and `renew`, DXF declares AC1015 and turns on `$LWDISPLAY`. The [layer contract](docs/language-reference.md?plain=1#L6317-L6343) gives 50, 25 and 18 hundredths of a millimetre for walls, doors and dimensions. The imperial PDF wall, leaf and swing measure 0.500, 0.234 and 0.130 mm. At 1:100 the SVG door strokes are 23.4 and 13 model mm. DXF uses one A-DOOR pen for both. 25 is the nearest allowed group 370 value to 23.4 ([`src/export/dxf.ts`](src/export/dxf.ts#L660) · `dxfLineweight`). This difference is intentional.

### Generated checks

`python3 -B report/run.py --show arc4` prints one complete generated source. `python3 -B report/run.py line4 arc4` runs two. [matrix.py](report/matrix.py) fixes seed 34017 and generates `line0` through `line7` and `arc0` through `arc5`. All 14 pass, including 16 swing arcs.

- Eight 5000 mm walls cover both signs of the axes and 3–4–5 slopes. With unit tangent T, perpendicular N = (−Ty, Tx), width W and thickness t, the two jambs are at station C ± WT/2 and span ±tN/2. A single leaf turns through 90° to end at its pin ± WN. Each double leaf uses W/2.
- Six semicircles vary direction, hand and opening position. For radial unit vector U and face radius r = R ± 100, the jamb ends are U√(r² − W²/4) ± TW/2. The surviving face sweep is π − 2 asin(W/(2r)) radians. The hinge uses r = R.
- For those checks the DXF endpoint tolerance is 0.001 mm. Small unscaled PDF pages use 1 pt per model mm. Adding the SVG viewBox origin gives plan coordinates, checked to 0.015 mm against the hand formulas. Checks include SVG vertices, PNG ink at the calculated faces and jambs, a TXT opening, and one dimension per source.

## Local verification

The full driver printed `sources 37 affected 11`. After adding the pen, wall-edge and PNG gap checks, `python3 -B report/run.py renew imperial walk` reproduced D1 alone in that subset. For `junction.arch`, `npm run -s cli -- describe report/cases/junction.arch --json` and the equivalent `compile` and `lint` commands returned `ok: true` with empty diagnostics. `docker-init -s -- npm run check:quick` passed the generated-file check and 26 selected test files (35 + 3739 tests). No timed-out files needed a rerun. No full test run.
