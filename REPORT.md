# Compiled drawing audit

**93 of 216 pages have at least one confirmed issue** in this targeted sample. The 211 independent source plans produced 648 exports, one SVG, PNG and PDF per page. 93 plans are affected. 23 affected pages had **no diagnostics at all** across compile, lint and both exporters. The remaining affected pages had unrelated warnings or reported collisions. This is a stress sample, so these fractions do not estimate incidence in real projects.

The most consequential failures hid dimensions or identifiers. On a single-door plan the CLI returned `"diagnostics": []` and lint returned `"summary": "no warnings"`, yet the plate for `D01 90` erased part of `1250`. Another sheet put the leading digit of `1001.05` in the preceding column. The scale bar arithmetic checked out, but five bars were cut short by the page edge.

## Deduplication and triage

Reviewed [cards.md](docs/plans/product-roadmap/cards.md) at `0fe8f452682b016419a080f7b83632ce65ddddff` and followed its backlog references. One finding per placement, sizing or serialization failure. A mask, a covered glyph and a pair of intersecting text boxes at the same spot count once. Page counts below overlap. The total is the union of F01–F15. D01 is a documentation discrepancy. U01 stays outside the count.

- **Already tracked in part.** [RM4.1](docs/plans/product-roadmap/cards.md#L574) includes [N.6](docs/backlog.md#L1068). F04 groups those known Latin cases with the additional affected columns. [N.3](docs/backlog.md#L1057) already records the fallback behind F01, with no dedicated matching card found. The tag-on-tag case matters because of an explicit guarantee.
- **Related work.** [RM9.556](docs/plans/product-roadmap/cards.md#L6117) fixed wide-script cells and authored CJK titles. [RM9.371](docs/plans/product-roadmap/cards.md#L4412) measured readability and declined a new default hint. [RM9.621](docs/plans/product-roadmap/cards.md#L7115) concerns wall thickness on room floors. None establishes that all overlaps below must issue a particular code. I distinguish measured loss from a documented warning promise.
- **Severity.** P1 means a printed measurement or identifier can be lost or misread. P2 means lost text, a collision or a misleading fit result with less direct impact on measurements. P3 covers presentation, very low precision limits and documentation. The per-finding card assessment follows each example.

| Rank | Finding | Pages |
|---|---|---:|
| P1 | F01 · Opening plates hide earlier text | 32 |
| P1 | F02 · Staggered chain numbers collide | 20 |
| P1 | F03 · Thickness numbers print on walls | 11 |
| P1 | F04 · Latin names or note bodies cross cells and frames | 14 |
| P1 | F05 · The opening width straddles a divider | 3 |
| P1 | F06 · The scale bar extends off the page | 5 |
| P2 | F07 · A hand dimension is cropped | 1 |
| P2 | F08 · Long names run off the sheet | 2 |
| P2 | F09 · The bar and title share the same area | 4 |
| P2 | F10 · Generated LEVEL overflows silently | 3 |
| P2 | F11 · Latin project text passes the width estimate | 2 |
| P2 | F12 · The north arrow touches its label | 2 |
| P2 | F13 · NOTES numbers or headings escape the frame | 4 |
| P3 | F14 · Whitespace differs across formats | 2 |
| P3 | F15 · A positive nominal width prints as zero | 2 |

## Reproduction and evidence

Base as above, ArchLang 1.83.0, Node 24.22.3, npm 11.19.1, Linux, Python 3.12.14, PyMuPDF 1.26.6 and Pillow 13.0.0. All drawings below are original. [cases.mjs](report/cases.mjs) fixes the generator seed at `0x20a4cafe`. It covers ISO A4 through A0 in both orientations, automatic fit, explicit scales from 1:1 to 1:2000, drawings without paper, 180–2400 mm room strips, dense openings, long Latin and Chinese, Japanese and Korean strings, decimal commas, grouped schedules, hidden elements and levels from −1 to 1.

Commands run from the root, with the Python dependencies already available. On a clean Python environment install them with `python3 -m pip install PyMuPDF==1.26.6 Pillow==13.0.0`.

```sh
npm ci
npm run build
node report/export.mjs
node report/geometry.mjs > report/out/geometry.log
node report/pixels.mjs
python3 report/readback.py
python3 report/samples.py
python3 report/summary.py
npm run --silent cli -- compile --json report/out/tag-number.arch
npm run --silent cli -- describe --json report/out/tag-number.arch
npm run --silent cli -- lint --json report/out/tag-number.arch
```

`bash report/replay.sh` repeats the complete measurement after the build. Each command below selects the indicated source files from that run and repeats the export and checks for just those files. The literal inputs in the examples are also written to `report/out/<name>.arch`. A level suffix such as `.L1` belongs to the output, never the input. Omit arguments to regenerate the aggregate index and proof sheets.

- [export.mjs](report/export.mjs) calls the built `compile`, `describe` and `lint` on the same string. Every input compiled. Each page uses its own scene and the matching level's facts. For each key inspect `.json` for facts, dimensions, frames and diagnostics, `.geo.json` for measured text and intersections, and `.read.json` for printed numbers, PDF and raster measurements. `summary.json` contains the union, full page list, codes and the reverse index by finding. `report/out/` is disposable.
- [geometry.mjs](report/geometry.mjs) reads emitted SVG text and visible spans with their actual anchors and rotations. It obtains outline boxes with resvg, bundled Roboto and the installed ArchLang CJK face, with system fonts off. All coordinates below are **model mm**, x right and y down. Boxes are [left, top, right, bottom]. Divide by the scale denominator for paper mm. It compares the viewport, scene frames, SVG rules, tag plates, filled wall contours and north polygon. A 0.03 mm tolerance excludes serialization noise. A number straddling a rule counts even when the rule runs between glyphs.
- For intersecting boxes it renders the two isolated elements on the same local grid at 80 samples per smaller em. Contact requires at least four shared samples with alpha ≥128 in each. Sample counts below use this grid. Only a **later** opaque plate can erase an earlier label. Wall behind an opaque tag is excluded as a text-on-wall hit. The test detects obscuration and overprint independently of the compiler's estimated boxes. It does not attempt every possible line or hatch collision.
- [readback.py](report/readback.py) reads schedule rows by their printed coordinates and compares values to `describe` including missing net values, zone subtotals in the disjoint fixtures, totals and item counts. It also checks IDs, positive widths, decimal conversion and the documented half case. PDF checks use PyMuPDF text traces including multiplicity, page dimensions and adjacent rectangle operations. The PNG test samples the solid half at mid-height with allowance for its neighbour's pen and pixel rounding. [pixels.mjs](report/pixels.mjs) re-renders the saved SVG at the PNG viewport using the shipped rasterizer. This is a same-engine test. PDF run equality can persist through clipping or spacing differences.
- **Visual check.** I inspected 57 PNG/PDF crop pairs on 56 distinct pages in [samples.py](report/samples.py)'s nine proof sheets. The pairs show actual PNG pixels on the left and rasterized PDF regions on the right. Sheet 1 covers schedules, 2 dimensions and tags, 3 notes and legends, 4 titles and north, 5 scale bars, 6 numerical and multilingual cases, 7 spacing and paper edges, 8 small rooms and walls, 9 fractional widths and controls. They corroborate the measurements and do not drive the counts.

Throughout, **clean** means compile and lint both returned empty diagnostic lists. **Room warnings** means only `W_ROOM_DISCONNECTED` and `W_NO_ENTRANCE` in lint. **Empty plan** means only `W_EMPTY_PLAN` in compile and empty lint. On the explicit-paper examples marked as fitting the actual sheet state is `fits=true`, `drawingFits=true`, `grown=false`. References below use [the language reference](docs/language-reference.md) at this base.

## P1 · Measurements and identifiers

### F01 · Opening plates erase dimensions, names and earlier tags

`bash report/replay.sh tag-number tag-room tag-pair tag-plain tag-clash`

```arch
plan "A" {
  paper A4 scale 1:100
  schedule openings sizes
  dims auto all
  room id=r at (0,0) size 3200x4100
  walls from rooms exterior 200 partition 100
  door on r.top at center width 900
}
```

```arch
plan "A" {
  paper A4 scale 1:200
  schedule openings sizes
  room id=r at (0,0) size 5000x3300 label "休息室"
  walls from rooms exterior 200 partition 100
  door on r.top at center width 900
  window on r.right at center width 1200
}
```

```arch
plan "A" {
  paper A4 scale 1:200
  schedule openings sizes
  wall id=w exterior thickness 200 { (0,0) (3000,0) }
  window on w at 600 width 200
  window on w at 1000 width 200
  window on w at 1400 width 200
  window on w at 1800 width 200
  window on w at 2200 width 200
}
```

All three are clean and fit. The CLI also returned `ok=true`, SVG `bytes=11096`, `written=false` in JSON mode, and `describe` reported a 3200 × 4100 room with a 900 mm opening for `tag-number`.

| Subject | Actual intersection or erased ink | Independent check |
|---|---|---|
| `D01 90` over `1250` | The number's box is [264.99, −658.07, 791.60, −475.45]. The opaque frame including its stroke starts at y = −609 and hides 2,166 samples. | The two solid returns should each read (3200 − 900) / 2 = 1150 mm to the wall centreline ends, or 1250 mm including the 100 mm end projection. The plain `D01` control clears the number. |
| `W01 120` over `休息室` | The plate reaches x = 2162 inside a name ending at 2761.50. It hides 1,184 samples. | The rightmost character should remain readable. |
| `W05 20` over `W01 20` and `W04 20` | The last white plate hides 1,177 and 3,225 samples respectively. | Five disjoint 200 mm openings on 400 mm centres need five distinct IDs. The four-window control has no collisions. |

[Lines 4538–4550](docs/language-reference.md#L4538) say “If none is, two tags still never overlap”. The next fallback permits placement over other ink and ultimately at the first position. The tag pair contradicts the guarantee. The other two show the cost of that fallback without a useful diagnostic. Of 32 affected pages, 26 mask dimensions, 12 mask room text and 10 mask tags, with overlap between these sets.

**Trace and cards.** `src/opening-schedule.ts` → `tagCandidates`, `openingTagFrames` (same-reach filter, then clear of everything, clear of tags, first candidate), `openingTagNodes`. See `src/scene-build.ts` → `drawScene`, `src/label-fit.ts` → `fitLabels` and `src/lint/rules/annotations.ts` → `annotationOverlap`. Known fallback in N.3. [RM9.81](docs/plans/product-roadmap/cards.md#L2667) and [RM9.93](docs/plans/product-roadmap/cards.md#L2866) cover size tags, with no separate card found for this erasure. Proof 2 and 9.

### F02 · Staggered dimension numbers still overprint every second span

`bash report/replay.sh auto-number`

```arch
plan "A" {
  paper A4 scale 1:200
  dims auto all
  wall id=w exterior thickness 200 { (0,0) (3000,0) }
  window on w at 600 width 200
  window on w at 1000 width 200
}
```

Clean and fitting. The two `200`s at x = 600 and 1000, y = 350 occupy x = [201.56, 992.82] and [601.56, 1392.82]. They overlap by 391.26 mm, or 1.96 mm on paper, with 444 shared samples. The `500` and `200` at y = 1050 share another 428. The opposite side repeats the collision.

**Expected.** The spans are 500 + 200 + 200 + 200 + 1900 = 3000 mm. Each should be readable separately. Alternating the two sides still leaves only 400 mm for numbers about 791 mm wide. The count uses same-row pairs only, excluding additional perpendicular crossings.

**Trace and cards.** `src/scene-build.ts` → `staggerChain`, `emitChain` (index parity, no second-neighbour test). `src/lint/rules/dims.ts` → `dimOverlap` reads source `dim` elements. `src/lint/rules/annotations.ts` → `annotationOverlap` has no equivalent chain-number pair check. No exact card found. RM9.371 is related. Proof 2 and 8.

### F03 · A wall-thickness number lands on the neighbouring wall

`bash report/replay.sh wall-300 wall-400 wall-1000`

```arch
plan "A" {
  paper A4 scale 1:100
  dims auto all
  wall exterior thickness 200 { (0,0) (4000,0) }
  wall partition thickness 100 { (0,300) (4000,300) }
}
```

Clean and fitting. The rotated `100` at (2000, −107.5) has box [1916.93, −303.91, 2099.55, 82.32]. It shares 939 samples with the exterior wall and 159 with `200`. At 400 mm spacing the wall contact rises to 1,029. At 1000 mm there are no hits.

**Expected.** The 200 mm wall centred on y = 0 fills [−100, 100]. The second wall starts at y = 250. Their clear gap is only 150 mm, smaller than the number's 386.23 mm height after rotation. [Lines 3010–3014](docs/language-reference.md#L3010) say “written past the wall's face”. Use a clear side or report the occupied placement. The nine strip cases have other annotation warnings. The two isolated walls show the failure without room labels.

**Trace and cards.** `src/scene-build.ts` → `synthWallDims`, `thicknessSide`, `thicknessStation`, `stationRuns` (parallel segments skipped at lines 728–734), `restationThickness` (returns with no room labels). RM4.2 and RM9.621 concern numbers on a room floor. No matching parallel-wall card found. Proof 2.

### F04 · Latin names obscure schedule values and run through frame rules

`bash report/replay.sh room-name opening-name outdoor-name legend-name legend-word note-text`

```arch
plan "A" {
  paper A4 scale 1:100
  schedule rooms
  room id=r at (0,0) size 12000x3000 label "West Wing Meeting Room West Wing Meeting Room"
}
```

```arch
plan "A" {
  paper A4 scale 1:100
  schedule openings
  room id=r at (0,0) size 9000x3000 label "WWWWWWWWWWWWWWWWWWWWWW"
  walls from rooms exterior 200 partition 100
  window on r.right at center width 1200
}
```

```arch
plan "A" {
  paper A4 scale 1:100
  schedule outdoor
  outdoor id=y lawn at (0,0) size 4000x3000 label "WWWWWWWWWWWWWWW"
}
```

```arch
plan "A" {
  paper A4 scale 1:100
  legend
  zone z "WWWWWWWWWWWWWWWWW" fill "#aaccee" { outdoor id=y lawn at (0,0) size 4000x3000 }
}
```

```arch
plan "A" {
  paper A4 scale 1:100
  sheet text { floor "Decorative surface finish" }
  legend
  room id=r at (0,0) size 4000x3000 label "Room" floor tile
}
```

```arch
plan "A" {
  paper A4 scale 1:100
  notes "WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW"
}
```

These sheets fit. The problem is local to the cells and frames. The control `room-long` crosses the divider at x = −4800 even though its text stops short of the area digits.

| Input and diagnostics | Actual | Expected and basis |
|---|---|---|
| `room-name`, room warnings | The name covers `36.00` in [−3140.04, 9876.87, −2682.76, 10015.66], 762 shared samples. | 12 m × 3 m = 36.00 m². Both the printed area and total should be readable as specified in [4490–4496](docs/language-reference.md#L4490). |
| `opening-name`, room warnings | The 22 W's extend to x = −4482.56, through `1200` at [−5123.99, −4723.76], 1,073 samples. | The window is 1200 mm wide. [Line 4522](docs/language-reference.md#L4522) says “Clipped to the column with `...`”. |
| `outdoor-name`, clean | The name covers `lawn`, 937 samples. | Its 15 W's advance about 2529 mm at size 190. NAME has only 2000 mm before padding. KIND needs its own column. |
| `legend-name`, clean, and `legend-word`, room warnings | Zone text projects 715.60 mm beyond the right frame. `tile Decorative surface finish` projects 231.78 mm. | [Line 4778](docs/language-reference.md#L4778) says “A table column widens for a word you wrote”. The legend needs that much additional reach or a fitted label. |
| `note-text`, empty plan | The single line ends at −557.77, 2267.23 mm beyond the right rule at −2825. | [Lines 4607–4611](docs/language-reference.md#L4607) specify “long text makes the table taller, never wider”. Break the unspaced run before the rule. |

**Trace and cards.** `src/sheet-tables.ts` → `layoutSheetTables`, `charsIn`, `clipWide` (Latin-only room names pass through), `clip`, `legendWorded`, `scanNote`, `wrapNote`, `cellNodes`. `src/text-metrics.ts` → `fitEnd`, `unitsAt` count ordinary Latin at 0.62 em. Roboto W advances about 0.887 em. **Partial duplicate of RM4.1 / N.6** for room, note body and floor legend. Opening, outdoor and zone cases extend the same problem. RM9.556 explicitly preserved Latin output. Proof 1, 3 and 9.

### F05 · The first digit of WIDTH prints in ROOM(S)

`bash report/replay.sh centimetres fraction decimals`

```arch
plan "A" {
  paper A4 scale 1:100
  schedule openings sizes
  wall id=w exterior thickness 200 { (0,0) (3000,0) }
  window on w at center width 1001.05
}
```

Clean and fitting. `describe` and the emitted string both say `1001.05`. The right-aligned number occupies x = [−7412.37, −6745.51]. The WIDTH cell starts at −7325. Its first digit is 87.37 mm into ROOM(S), about 0.87 mm on paper. The divider passes through the gap after that digit. A door at `1100.25` repeats it, as do both comma widths on `decimals` at 1:75.

**Expected.** [Line 4523](docs/language-reference.md#L4523) defines WIDTH as “The nominal width in mm.” All digits should be in that column. The 700 mm cell minus its 113 mm end pad leaves 587 mm to the anchor. The measured left reach is 674.37 mm. This fails even with an empty room name.

**Trace and cards.** `src/opening-schedule.ts` → `openingRows`. `src/sheet-tables.ts` → `layoutSheetTables` (`COL_WIDTH`, `col("width", COL_WIDTH, "end")`), `openingTableNodes`, `cellNodes`. No matching card found. RM9.556 addresses the room name obscuring WIDTH, a separate input to the layout. Proof 6 and 9.

### F06 · A 500 mm scale bar has only 282 mm inside the sheet

`bash report/replay.sh bar-detail bar-free scale-2 bar-clean`

```arch
plan "A" {
  paper A4 scale 1:1
  wall exterior thickness 10 { (0,0) (120,0) }
}
```

Clean and fitting. The A4 landscape viewport runs from −88.5 to 208.5. The two rectangles span −73.5 to 176.5 to 426.5, correctly encoding 250 + 250 = 500 mm. Only 208.5 − (−73.5) = **282 mm**, or 56.4%, is on the page. The `0.5 m` legend extends 220.37 mm past the right edge. The PDF rectangle pair spans 1417.3231 pt before clipping. The PNG solid half measures 1683.99 px against 1683.50 expected. The second half is truncated. The free-sized `bar-free` shows just 234 of 500 mm. The 1:5 control clears the edge.

**Expected.** Show the full labelled span at the declared scale, choose a shorter bar, or signal that it cannot fit. [Lines 151–154](docs/language-reference.md#L151) say “Nothing is clipped” and describe page growth. At 1:1 even the entire 297 mm sheet cannot hold a 500 mm bar. The loss occurs at the viewport, after correct unit conversion.

**Trace and cards.** `src/chrome-layout.ts` → `niceBarLength` (minimum 500), `layoutChrome`, `anchorChromeToSheet`. `src/backends/svg.ts` → `scaleBar` and `src/export/pdf.ts` → `drawChrome` draw both halves. RM4.1 / U.11 is related to choosing useful lengths on ordinary plans. It does not specify the too-long minimum or clipped endpoint. Proof 5.

## P2 · Missing text, misplaced frames and warnings

### F07 · The fit ignores most of a hand-written dimension number

`bash report/replay.sh dimension-edge`

```arch
plan "A" {
  paper A4 scale 1:100
  dim (0,0)->(3000,0) text "測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測測"
}
```

Clean and fitting. At (1500, 475) the 140 characters at size 250 occupy x = [−15990.50, 18980.75]. The page is [−13350, 16350]. It clips 2640.50 mm on the left and 2630.75 mm on the right. No `W_DRAWING_OVERFLOW`.

**Expected.** Even the simple estimate 140 × 250 = 35,000 mm exceeds the entire 29,700 mm sheet. The [diagnostic catalog](src/error-catalog/drafting.ts#L210) names “everything the plan draws” and specifically “a hand-written `dim`'s line and number”. The page should contain that text and the fit should report the excess. See also [lines 151–154](docs/language-reference.md#L151).

**Trace and cards.** `src/ir/sheet.ts` → `sheetExtents`, `resolveSheet`, `drawingOverflowDiagnostic`. `src/chrome-layout.ts` → `dimReach`, `reachPoints`. Both use the anchor ± one font size, here x = [1250, 1750]. No matching card found. Proof 7.

### F08 · Long room and outdoor names are cut by the paper edge

`bash report/replay.sh outside-text room-edge pinned`

```arch
plan "A" {
  paper A4 scale 1:100
  outdoor id=y lawn at (0,0) size 4000x3000 label "会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室会議室"
}
```

```arch
plan "A" {
  paper A4 scale 1:100
  room id=r at (0,0) size 3000x3000 label "会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室会议室"
  walls from rooms exterior 200 partition 100
}
```

Both sheets report a fit. The outdoor label is clean. Its visible outline before viewport clipping runs from −14491.60 to 18489 on a page from −12850 to 16850. The room name runs from −14991.60 to 17989 on [−13350, 16350]. Both lose 1641.60 mm left and 1639 mm right. The room does get `W_ANNOTATION_OVERLAP` in lint plus room warnings. Neither gets a sheet overflow warning. The separate deliberately off-floor `pinned` control gets `W_ROOM_LABEL_OUTSIDE` and is excluded.

**Expected.** The outdoor string alone occupies 32,980.60 mm, 3280.60 more than the sheet. A warning about a room's own floor cannot tell the author how much text is missing from the exported sheet. Apply the whole-drawing test in [the catalog](src/error-catalog/drafting.ts#L210) and the no-clipping rule in [lines 151–154](docs/language-reference.md#L151).

**Trace and cards.** `src/elements/outdoor.ts` → `bounds`, `render`, `outdoorLabelAnchor`. `src/elements/room.ts` → `bounds`, `render`, `roomLabelAnchor`. Compare `src/ir/sheet.ts` → `sheetExtents` and `src/chrome-layout.ts` → `dimReach` with the final ordinary label extents. [RM4.4 / #367](docs/plans/product-roadmap/cards.md#L705) concerns wrapping or leading a long name out of a small room. No exact card found for paper cropping or outdoor text. Proof 7 and 8.

### F09 · The scale bar and title frame occupy the same space

`bash report/replay.sh bar-table slender tall`

```arch
plan "A" {
  paper A4 scale 1:100
  room id=r at (0,0) size 4000x17700
}
```

```arch
plan "A" {
  room id=r at (0,0) size 1000x10000
  title { project "A" }
}
```

Room warnings. The A4 sheet fits and has ample horizontal room from −12850 to 16850. The bar occupies x = [0, 2000] and y = [18200, 18340]. The title starts at x = 600 on that same row, ending at 4000. Their common width is **1400 mm** (14 mm on paper). The default SCALE row alone triggers it. On the free-sized `slender` plan the frame starts at −2400, 700 mm left of the viewport. The word `PROJECT` starts 517.46 mm outside. There is no declared paper in that control, so the clipping there is independent of sheet warnings.

**Expected.** [Lines 167–169](docs/language-reference.md#L167) describe “the scale bar and title block moved to the sheet's bottom corners”. The 3400 mm block plus 2000 mm bar cannot fit side by side inside the drawing's 4000 mm width. The 29,700 mm paper has room for both. This group excludes F06 pages where the bar itself is cut short.

**Trace and cards.** `src/chrome-layout.ts` → `layoutChrome` anchors at `bounds.minX` and `bounds.maxX − w`. `anchorChromeToSheet` returns that layout when the bottom band cannot clear the content vertically. Free-sized pages keep it too. RM4.1 mentions bar length and a title-layout constraint. No matching shared-band card found. Proof 4 and 5.

### F10 · Automatic LEVEL values bypass title overflow checks

`bash report/replay.sh level latin-level level-edge`

```arch
plan "A" {
  paper A4 scale 1:100
  level 0 { room id=r at (0,0) size 4000x3000 label "Room" }
  level 1 "上层办公室上层办公室上层办公室上层办公室上层办公室" { room id=r at (0,0) size 4000x3000 label "Room" }
}
```

Room warnings on both storeys. Level 0 fits its frame. Level 1 stamps `1 — ` and 25 CJK characters. The ink starts at 10086.29, **1863.71 mm** left of the frame at 11950. The Latin control overruns by 71.06. With 160 CJK characters the value starts at −15563.71, which is 2713.71 mm left of the entire page. All report a fit. Neither `W_TITLE_OVERFLOW` nor `W_DRAWING_OVERFLOW` appears.

**Expected.** The first value's measured width is 5083.26 mm in a 3400 mm frame. [Lines 4778–4781](docs/language-reference.md#L4778) specify `W_TITLE_OVERFLOW` for “a value too long for it on its own”. The generated level value needs the same coverage, including on upper levels.

**Trace and cards.** `src/chrome-layout.ts` → `titleRows`, `titleRowStacks`, `layoutChrome`. `src/lint/rules/annotations.ts` → `titleOverflow` returns early without authored title or sheet wording, skips upper levels and checks rows without the level stamp. RM9.556 addresses authored CJK values. [RM9.84](docs/plans/product-roadmap/cards.md#L2712) concerns arranging floors together. No exact match. Proof 4 and 7.

### F11 · Wide Latin project values pass the title estimate

`bash report/replay.sh project title-zh`

```arch
plan "A" {
  paper A4 scale 1:100
  title { project "WWWWWWWWWWWWWWWWWWWWWW" }
}
```

Empty plan, no `W_TITLE_OVERFLOW`. The value spans [9977.13, 13675.92], projecting 472.87 mm left of the block at 10450. `words-4` repeats the failure with a room. The 18-character CJK `title-zh` control correctly gets the warning.

**Expected.** The width estimate is 22 × 0.62 × 190 = 2591.60 mm. The row has 3400 − 2 × 170 = 3060 mm between pads. The measured width is **3698.79 mm**. Stacking the caption cannot make this value fit. The same [title rule](docs/language-reference.md#L4778) applies. This is an underestimate in a checked value, separate from the missing LEVEL check.

**Trace and cards.** `src/title-fit.ts` → `titleValueFits`, `titleValueWidth`, `src/chrome-layout.ts` → `titleRowStacks`, `src/lint/rules/annotations.ts` → `titleOverflow`. Related to RM9.556 and N.6, neither of which covers Latin title values. Proof 4.

### F12 · A horizontal north arrow pierces its own word

`bash report/replay.sh north north-west`

```arch
plan "A" {
  paper A4 scale 1:100
  sheet text { north "North" }
  north right
  room id=r at (0,0) size 4000x3000 label "Room"
}
```

```arch
plan "A" {
  paper A4 scale 1:100
  sheet text { north "正北方向" }
  north left
  room id=r at (0,0) size 4000x3000 label "Room"
}
```

Room warnings. For east the arrow tip is (4000, −825). `North` spans x = [3901.41, 4518.65] and y = [−919.01, −721.47]. The polygon and word share 187 samples. For west, `正北方向` runs across the tip at x = 3100 with 978 shared samples.

**Expected.** [Lines 4783–4786](docs/language-reference.md#L4783) allow six UTF-16 units for north. Both words are legal. The east word is centred only 0.8 × 260 = 208 mm beyond the tip. The left part of its ink reaches back 306.59 mm. At least another 98.59 mm is needed just to clear the point.

**Trace and cards.** `src/chrome-layout.ts` → `northArrowInk`, `northArrowBox` measure the combined obstacle. `src/backends/svg.ts` → `northArrow` and `src/export/pdf.ts` → `drawChrome` set the word offset. No matching card found. [RM1.2e](docs/plans/product-roadmap/cards.md#L337) concerns a lint hint. Proof 4.

### F13 · NOTES numbering and custom headings escape the frame

`bash report/replay.sh note-index note-heading notes-100`

```arch
plan "A" {
  paper A4 scale 1:100
  notes "A" "A" "A" "A" "A" "A" "A" "A" "A" "A"
}
```

```arch
plan "A" {
  paper A4 scale 1:100
  sheet text { notes "说明说明说明说明说明说明说明说明说明说明说明说明说明说明说明说明说明说明说明说明" }
  notes "A"
}
```

Empty plan. Index `10.` starts at −10219.61 against a left rule at −10175, 44.61 mm outside. Single digits stay inside. In the A2 run `100.` protrudes 75.65 mm at 1:50. The 40-character CJK heading ends at −2441.68 instead of inside the right rule at −2825, an excess of 383.32 mm. The one-character note fits.

**Expected.** The number has only 350 − 147 = 203 mm before its end anchor, while `10.` needs 247.61. The caption needs nearly 7600 mm before padding. [Lines 4607–4611](docs/language-reference.md#L4607) describe a numbered table and [4778–4779](docs/language-reference.md#L4778) promise width for custom words. Both edges should include their contents.

**Trace and cards.** `src/sheet-tables.ts` → `layoutSheetTables` (fixed `noW`, NOTES skips `captionHeld`), `opened`, `notesNodes`. RM4.1 / N.6 covers Latin note body wrapping. The number and caption fail with a one-letter body, with no exact card found. Proof 3.

## P3 · Format differences, precision and documentation

### F14 · PDF preserves repeated spaces that collapse in SVG and PNG

`bash report/replay.sh whitespace space-control space-dim space-dim-control`

```arch
plan "A" {
  paper A4 scale 1:100
  dim (0,0)->(3000,0) text "3000          mm"
}
```

```arch
plan "A" {
  paper A4 scale 1:100
  dim (0,0)->(3000,0) text "3000 mm"
}
```

```arch
plan "A" {
  paper A4 scale 1:100
  room id=r at (0,0) size 6000x3000 label "A          B"
  title { project "C          D" }
}
```

The first two are clean. The third and its single-space control have room warnings. The SVG text nodes contain all ten spaces. At the default SVG whitespace setting the rendered gaps collapse. Both pairs produced **byte-identical PNGs**. The first PDF run in each pair has different widths.

| Pair | Ten spaces, PDF pt | One space, PDF pt | Difference |
|---|---:|---:|---:|
| Dimension `3000` to `mm` | 45.924 | 30.107 | 15.817 |
| Room `A` to `B` | 37.249 | 15.105 | 22.144 |

**Expected.** Pick one whitespace interpretation across exports of the same scene. The dimension gets nine extra spaces in PDF, about 1.757 pt each. [SVG 1.1 §10.10](https://www.w3.org/TR/SVG11/text.html#WhiteSpace) specifies consolidation with the default `xml:space`. The discrepancy is observable regardless of the preferred policy.

**Trace and cards.** `src/backends/svg.ts` → `serialize`, `titleBlock` (ordinary text has no preserve attribute), `src/backends/png.ts` → `renderPngFromSvg`, `src/export/pdf.ts` → `drawText`. No equivalent card found. Proof 7.

### F15 · A positive width prints as zero in the opening schedule

`bash report/replay.sh zero-width zero-door`

```arch
plan "A" {
  paper A4
  schedule openings sizes
  wall id=w exterior thickness 200 { (0,0) (3000,0) }
  window on w at center width 0.004
}
```

```arch
plan "A" {
  paper A4
  schedule openings sizes
  wall id=w exterior thickness 200 { (0,0) (3000,0) }
  door on w at center width 0.004
}
```

The window is clean. The door gets only `W_DOOR_CLEARANCE` in lint. In both cases `describe` returns width `0.004` mm. The tag contains `<0.01` cm but the table says `0` mm. The sheet autoscaled to 1:50.

**Expected.** [Line 4523](docs/language-reference.md#L4523) calls the cell the nominal width in mm. 0.004 rounds to 0.00 at two decimals, so this is a loss of positivity, with correct rounding. An explicit bound such as `<0.01` **mm** would preserve the fact that the width is positive. The existing tag rule at [4534–4536](docs/language-reference.md#L4534) is for centimetres. The table policy is open. This is an extreme input, included because the compiler accepts it.

**Trace and cards.** `src/opening-schedule.ts` → `openingRows` uses `fmt2`. See `src/num-format.ts` → `makeNumFmt` and the separate floor in `fmtWidthCm`. RM9.93 concerns size tags. No exact table card found. Proof 6.

### D01 · The documented centimetre tie example disagrees with the implementation

Use the literal `centimetres` input and command in F05. This is a documentation finding on two pages and adds zero drawing failures.

`bash report/replay.sh centimetres fraction decimals`

The clean window produces `W01 100.11` and the decimal-comma case `W01 100,11`. The table and `describe` both give 1001.05 mm. [Lines 4530–4533](docs/language-reference.md#L4530) say “1001.05 mm falls just below the half and prints `100.1`.” That describes the binary value. Decimal arithmetic gives 1001.05 / 10 = 100.105, hence 100.11 with half-up rounding. The `1001.25` control yields 100.13 as documented.

**Trace and cards.** `src/num-format.ts` → `fmtWidthCm` uses the hundredths digit before conversion. [test/sheet-annotations.test.ts lines 136–143](test/sheet-annotations.test.ts#L136) explicitly expect `100.11` and `100,11`. The example and the binary-rounding sentence need reconciliation with the tested behavior. No matching card found. RM9.93 is related to the feature.

## Unconfirmed and excluded observations

### U01 · The comma under a net area just grazes a wall

`bash report/replay.sh A2-portrait-200 A0-portrait-200`

```arch
plan "A" {
  paper A2 portrait
  scale 1:200
  north 37
  dims auto overall
  schedule rooms net
  schedule openings sizes
  legend
  notes "Office"
  sheet text { decimal "," total "合計" }
  room id=r at (0,0) size 9000x2800 label "会議室"
  walls from rooms exterior 200 partition 100
  door on r.top at center width 900
  window on r.right at center width 1200
  title { project "A" number "01" }
}
```

Both sheets are clean. The `22,9 m² net` outline reaches y = 2715.01 against a wall beginning at 2700, with only five shared samples per page. The label is centred at y = 2450 with size 500. The box used by `src/text-layout.ts` → `textExtent`, `textBox` ends at 2450 + 250 = 2700. Its overlap by that measure is zero. `src/lint/rules/annotations.ts` → `annotationOverlap` and [the catalog](src/error-catalog/drafting.ts#L162) specify more than 2% of the estimated box. Proofs 8 and 9 show a small contact. I could not establish a missed warning under that rule. No specific card found beyond RM9.371. No severity assigned.

**Counting controls.** Of 108 pages with raw geometry events, 89 survive triage. The other 19 include U01, the pinned label, warned title overflow and already reported room-label collisions. F14 and F15 add four distinct pages. On a page with multiple findings each event is judged separately. For example, a title warning on `words-5` does not diagnose overwritten table cells. `overflow` produced `W_SCALE_OVERFLOW` and `ground-overflow` produced `W_DRAWING_OVERFLOW`, both with page growth. The 19-character CJK room name in `room-zh` printed `中中中中中中中...`. These controls do not establish a general failure of warning delivery.

## Checks that passed and scope limits

- **Schedules.** 701 numeric cells agreed at display precision. These include 95 room and 95 net entries, 91 totals of each kind, eight room subtotals, 303 opening widths, 12 outdoor values and six fixture values. The positive-width check in F15 is additional. All 280 ordinary size-tag conversions agreed with decimal rounding. Two more size tags used a less-than sign. The checks include grouped examples and level-specific rows. Cell correctness can coexist with F04 and F05.
- **Bars.** Of 216 pages, 215 had a visible bar setting and one deliberately hid it. All 215 SVG rectangle sums and PDF spans matched the stated model length before cropping. PDF lengths used a 0.03 pt tolerance. No unexplained solid-half PNG sample failed. F06 describes what actually survives the page boundary.
- **Formats.** All 216 normalized SVG renders reproduced the exported PNG byte for byte. PDF page dimensions matched within 0.03 pt and the multisets of 7,669 PDF text runs matched the SVG runs. These comparisons do not cover every vector path or exact glyph position. The same literal text can render differently as in F14. Multi-storey pages were tested one scene at a time. A combined PDF container and alternative system fonts were outside this run.
- **Replay.** [pages.tsv](report/pages.tsv) records the per-page outcome, including suppressed controls and warning codes. Compare it with `cmp report/pages.tsv report/out/pages.tsv` after a full replay. Raw files remain local. No product code or project test fixtures were changed.
