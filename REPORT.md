# HUNT-31 · Printed numbers and schedule content

Base `origin/main` at `f405442b7`. Only the audit files change. Run from the repository root after `npm ci` and `npm run build`.

```sh
node report/check.mjs
node --import tsx report/notation.mjs
node report/check.mjs D1-1000 --source
node report/check.mjs D1 --cli
```

The first command counts one drawing per SVG page. It checks 1,002 distinct sources including one two-storey source. A page with multiple bad cells counts once. Each finding's command prints the actual SVG text and the expected data for mismatches. Add `--source` to any exact case ID for its complete .arch file, or `--cli` to cross-check the text with `node dist/cli.js compile - -o -`. All inputs are synthetic. The script reads the compiled SVG, including nested text spans. It uses no product measurement or formatting helper to calculate expectations. Seed 31. Exploratory trials, diagnostics-only inputs and repeat CLI checks are outside the totals.

## Triage

I checked [cards.md](docs/plans/product-roadmap/cards.md) before ranking. Excluded HUNT-20 placement and clipping (RM9.713–715), the short partition at a facade (RM9.693), the shallow step (RM9.706) and window attribution by a corner (RM9.705). The findings below are grouped by cause and sorted by impact. P1 covers wrong building dimensions or fictitious chains. P2 covers smaller content errors that change a row, rate or chain span. P3 covers a last-digit error or an ambiguous qualifier. Reference line numbers below are in [the language reference](docs/language-reference.md) at the base commit.

**1,003 drawings checked. 21 had a confirmed error.** Of those, 19 had a wrong SVG and two had a wrong takeoff table. Ten distinct causes or failure modes remained after deduplication. Three other pages test unresolved interpretations and are outside the 21. The sample includes targeted reproductions and is unsuitable for estimating prevalence.

| Priority | Findings | Affected drawings |
| --- | --- | ---: |
| P1 | D3 face projection (2), C2 curved wall overall (1), C1 circle ticks (1) | 4 |
| P2 | O1 polygon area (4), D4 room gap (8), T2 waste rate (1) | 13 |
| P3 | D1 reflected opening (1), D2 decimal tie (1), L1 legend (1), T1 waste total (1) | 4 |

No confirmed mismatch in the tested unit conversions, physical paper dimensions, title rows, scale bars or scale-only changes. Five of the 720 Pair drawings omitted a partition thickness at 1:200. All five had a matching lint warning for that exact number, an explicit exception described below.

## Coverage and arithmetic

| Set | Drawings | Independent checks |
| --- | ---: | --- |
| Pair | 720 | Six seeded rectangles split unequally × four quarter turns × both reflection states × 1:50, 1:100 and 1:200 × overall, rooms, rooms clear, walls and all. Every case also has handwritten clear and faces dimensions, a door and window, tags, schedules and a legend. |
| Paper, Fit, Hidden, Loose | 73 | A0 through A4 in both orientations at six scales, including 2:25. Checked physical SVG width and height, viewBox spans, scale bar endpoints and both painted halves, title fields, all eight independent hide combinations and NOT TO SCALE without paper. A4 widths 9500, 18000, 30000 and 60000 fit first at 50, 100, 200 and 500 with 267 mm available horizontally. |
| Units | 64 | Convert thousandths of feet and inches together with 127/5 mm per inch. Contrast a sum of separately rounded literals, negative endpoints and the 2.5 in tie. Grid 100 must leave every hand dimension intact. |
| Groups | 36 | Disjoint room and outdoor areas at exact half-hundredths, nested and unzoned rows, repeated schedules, decimal commas, unnamed ground, per-group subtotals and totals at three scales. |
| Boards, Unequal | 48 | Board size, joint and angle modulo 180°, plus four unequal exterior thicknesses and a partition. Checked all four walls chains across eight orientations and three scales. |
| Tags | 10 | 1, 9, 10, 99 and 100 doors or windows. Matched every tag to a row with its own width, including the change from W01 to W001. |
| Radius, Diameter, OpenWalls, ImperialSize, Union, Fixture, Quantities, Levels | 12 | Derived curve text, manual pairing and overrides, open partition, mixed-unit room sizes, overlap union, fixture aliases, whole takeoff CSV, two level stamps and tag restart at the same auto scale. |
| U | 3 | Contract questions at the end. The script records present behavior separately. |
| Targeted cases and controls | 37 | Includes eight orientations for room and outdoor polygon ties, eight for the small gap and a 45.05 m² + 10% control. |

For Pair, clear widths subtract half the exterior and half the partition thickness. Clear depth subtracts the full exterior thickness. A quarter turn swaps page width and depth. The schedule totals sum independently rounded hundredths for these disjoint rooms ([analysis.md line 106](docs/analysis.md)). The stamp rounds raw square millimetres directly to tenths. Row order, cm tags, mm widths, handedness and chain order are checked. Reflection changes hand. Top and right get extra chains only when openings are there. The scale bar can legitimately change length. Wrapped thickness lists and a retained outside call-out are permitted by lines 3024–3042. An omission is accepted only when `lint` identifies the missing thickness with [W_DIM_THICKNESS_UNPLACED](docs/error-codes.md#w_dim_thickness_unplaced). For example, `node report/check.mjs Pair-0-7-200-all --source | node dist/cli.js lint - --json` explains 112 mm.

Chains of independently rounded spans can differ from an overall by a hundredth. The script computes each span from jamb positions. A residual alone is insufficient evidence of a defect. For example a 1001.25 mm window can leave two piers with exact half-hundredths. Both are rounded up. D1 instead changes under reflection.

The `Union` control is two 12 m² rooms sharing 4 m². The total must be 20 m². The `Groups` controls omit unnamed outdoor surfaces and sum displayed rows as specified at lines 4583–4588. RM9.104 covers a different question about reporting named totals in JSON. The fixture control counts a wc, its alias and a basin as 2 + 1, excluding the floor lamp. In `Quantities` the centreline rectangle is 5 × 4 m. Net floor is 4.8 × 3.8 = 18.24 m². Perimeters of 18.8 and 17.2 m give 36 m of faces and 108 m² before openings at 3 m height. The two-storey control uses a 20 m run, longer than A3's 19.5 m working width at 1:50, so both sheets must read 1:100.

**Language boundary.** I used `legend`, `schedule fixtures` and `takeoff` for material and quantity content. The 12 rejected inputs are checked separately. Five malformed imperial spellings give `E_IMPERIAL_FORM`. A zero on either side of an operative scale gives `E_NON_FINITE`. `units ft`, `units in`, `units imperial`, `schedule materials` and a free `callout "One" on r` give `E_PARSE`. Only `units mm` is active (lines 52, 398–440). Free call-outs remain RM9.85. Radius, diameter and wall-thickness call-outs are active. RM9.8b explicitly stops short of an imperial setting. The separate notation command exercises [ADR 0037](docs/adr/0037-feet-and-inches-as-a-plan-unit.md) directly, outside the drawing count. All 6,145 signed length cases, 1,537 source counts, 500 scale denominators and three square-foot checks passed. In particular the unrounded sum of two 45.5 ft² rooms is 91 ft² even though each prints 46.

**Scope.** The drawing comparison uses SVG text, paper geometry and the takeoff outputs. No independent PDF, DXF or raster extraction. No visual placement or collision findings. The script prints `bad` for mismatches including these known reproductions. `unexpected` is for failed controls. At this revision the full run returns 21 and 0 respectively.

## Confirmed

### D3 · P1 · A wall beyond the measurement line moves an endpoint already on a face

```arch
plan "Test" {
  wall exterior thickness 400 { (0,0) (0,1000) }
  wall partition thickness 100 { (-200,1100) (-200,2000) }
  wall exterior thickness 200 { (5000,0) (5000,1000) }
  dim faces (-200,960)->(5100,960)
}
```

Run `node report/check.mjs D3`. **5350** without warning. Delete the middle wall and the same line reads **5300**. In the clear-width twin, move the short partition to x = 200 and use `dim clear (200,960)->(4900,960)`. It prints **4650** instead of **4700**.

At y = 960 only the two exterior walls exist. Their outer faces are −200 and 5100, their inner faces 200 and 4900. Lines 2928–2932 say “an endpoint already on the outer face stays put”. The partition starts 140 mm beyond the measurement line. Its endpoint is closer than the exterior centreline (140 < 200) and passes the 150 mm proximity test. `src/geometry.ts` (`projectToWallFace`, `onWallReach`) selects it, then projects onto its infinite line, moving the endpoint another 50 mm. `src/elements/dim.ts` (`resolve`) accepts that result.

No matching card. RM9.368 compares two source revisions for stale annotations. This projection fails on a single unchanged drawing.

### C2 · P1 · A round wall gets two overall figures short by the wall thickness

```arch
plan "Test" {
  dims auto overall
  wall exterior thickness 200 { (0,0) arc (5000,0) radius 2500 arc (0,0) radius 2500 }
}
```

Run `node report/check.mjs C2 --cli`. Actual `5000 | 5000 | R2500`. Expected **R2500 only**. Lines 2210–2212 say “a curved facade carries no chain and no tick”. Even if overall spans were intended here, line 2945 defines overall as outer face to outer face. Both such spans would be 2 × (2500 + 200/2) = **5200 mm**. The printed 5000 measures the centreline circle.

`src/facade.ts` (`measureExtent`, `outlineOuter`, `sideGeoms`) takes the centreline extrema and has no straight wall for the face correction. `src/scene-build.ts` (`synthGbChains`) emits both overall spans anyway. No matching card. RM9.706 addresses a shallow straight step and RM9.367 addresses duplicated curve call-outs.

### C1 · P1 · A circular room generates 48 spurious partition dimensions

```arch
plan "Test" {
  dims auto rooms
  room circle at (0,0) radius 3000
}
```

Run `node report/check.mjs C1 --cli`. The stamp `28.3 m²` and `φ6000` are correct (9π m², 2 × 3000 mm). In between are two chains of **24** spans each. Each reads `25.67 | 76.56 | 126.14 | 173.56 | 218.02 | 258.74 | 295.04 | 326.28 | 351.95 | 371.59 | 384.88 | 391.58` followed by that sequence in reverse. Expected **zero** linear spans. There are no axes, straight edges or partitions. Lines 2210–2212 and 2944 exclude ticks on a curved facade.

The first false span is 3000 × (1 − cos(2π/48)) ≈ 25.67 mm. `src/scene-build.ts` (`synthGbChains`) reads `roomRing` for a circle. In `src/geometry/room-ring.ts`, `ringOfCircle` supplies 48 drawing samples while `roomCorners` correctly has no authored vertices. This is independent of C2, with the overall mode disabled. No matching card. RM9.367 and RM9.446 concern pairing handwritten and automatic curve labels. This input has no handwritten label.

### O1 · P2 · Turning a polygon changes its schedule row and total

```arch
plan "Test" {
  schedule outdoor
  component part() {
    outdoor paving id=a polygon (0,0) (2000.8,0) (2000.8,6250) (0,6250) label "A"
  }
  place part() as wing at (10000,0)
}
```

Run `node report/check.mjs O1`. The example (`O1-outdoor-0`) prints `A | paving | 12.50 | TOTAL | 12.50`. Append `rotate 90` or `mirror x` to the placement and both cells read **12.51**. Replacing `outdoor paving` with `room` and `schedule outdoor` with `schedule rooms` gives the same discrepancy in both area columns. The `12.5 m²` stamp is correct throughout.

Lines 4502 and 4581–4588 require independently rounded area cells from the polygon and a sum of the displayed outdoor rows. With integer tenths of mm the exact area is 20008 × 6250 / 10 = 12,505,000 mm². The two-place half-up result is **12.51 m²**, also the total. The total follows the single bad row, so it is counted once.

`src/geometry/polygon.ts` (`polygonSignedArea2`, `shoelace`) subtracts already transformed coordinates. 12000.8 − 10000 becomes 2000.7999999999993 in binary arithmetic. `roomAreaMm2` in `src/geometry/room-ring.ts` also serves as `outdoorAreaMm2`. `src/sheet-tables.ts` (`outdoorSchedule`, `roomScheduleFromAreas`) calls `roundArea` on that result. Related to completed RM9.634 and RM9.651. This remaining decimal-coordinate case changes the measured input to the rounding rule. No matching open card.

### D4 · P2 · The room that absorbs a gap changes on reflection

```arch
plan "Test" {
  dims auto rooms
  component part() {
    room at (0,0) size 3000x3000
    room at (3000.4,0) size 4000x3000
  }
  place part() as wing at (0,0)
}
```

Run `node report/check.mjs D4`. The width chain reads `3000 | 4000.4`. Append `mirror x` and it reads `4000 | 3000.4`. Lines 2943–2945 specify “the sorted unique room-boundary coordinates”. Those are 0, 3000, 3000.4 and 7000.4, so the differences are **3000 | 0.4 | 4000**, reversed under reflection. Even if suppressing the small gap is deliberate, the same room should not gain 0.4 mm on one orientation only.

`src/facade.ts` (`cleanTicks`) always keeps the smaller coordinate within `TICK_TOL` (0.5 mm). `src/scene-build.ts` (`synthGbChains`) then measures from that representative. No matching card. RM9.693 concerns the end of a wall in a walls chain. This example has no walls.

### T2 · P2 · The printed waste rate cannot reproduce the takeoff total

```arch
plan "Test" { room id=r at (0,0) size 10000x20000 }
```

Run `node report/check.mjs T2 --cli` or `node report/check.mjs T2 --source | node dist/cli.js takeoff - --waste 10.004`. The Markdown row reads `200 | 10 | 220.01`. CSV has the same three values. It should read **200 | 10.004 | 220.01**. The floor is 10 × 20 m². Multiplying by 1.10004 gives 220.008 m². The printed 10% gives exactly 220.00. [Analysis lines 1551–1553](docs/analysis.md) define the formula using `waste_pct`.

`src/analyze/quantities.ts` (`quantityFacts`) retains the rate. `src/analyze/takeoff.ts` (`cell`, `takeoffCsv`) and `src/cli/commands-analyze.ts` (`mdTable`, `takeoffMd`) display it via the two-place formatter. No matching card. AF93 is a separate estimate project.

### D1 · P3 · The same opening changes width on reflection

```arch
plan "Test" {
  dims auto
  wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  window on w at 1000 width 900.055
  schedule openings
}
```

Run `node report/check.mjs D1 --cli`. The top chain reads `649.97 | 900.05 | 2649.97`, but W01 reads `900.06`. Reflect about x = 2000 by changing 1000 to 3000. The chain reads `2649.97 | 900.06 | 649.97` and W01 still reads `900.06`.

Lines 2943 and 4525 specify the opening edges and nominal width. At x = 1000 the jambs are 549.9725 and 1450.0275. Subtracting gives 900.055 mm, or 900.06 at two places. The piers to −100 and 4100 round to 649.97 and 2649.97. These three add to 4200.00. The first chain adds to 4199.99. The reflected chain demonstrates the discrepancy independently of any tie policy.

Trace through `src/scene-build.ts` (`synthGbChains`, `emitChain`) and `src/elements/dim.ts` (`dimTextPrim`). Subtracting the generated endpoints loses the tie before printing. `src/opening-schedule.ts` (`openingRows`) uses the width directly. No matching card. RM9.711 concerns acceptance and whole-span recognition.

### D2 · P3 · A decimal tie rounds down even without subtracting endpoints

```arch
plan "Test" {
  wall id=w exterior thickness 200 { (0,0) (4000,0) }
  window on w at center width 1024.215
  schedule openings
  dim (0,0)->(1024.215,0)
}
```

Run `node report/check.mjs D2 --cli`. Both the hand dimension and W01 print `1024.21`. The two independent readings share one formatter. Either element can be removed to test just the other path. Lines 2878 and 4525 require the measured and nominal lengths in mm. At the formatter's two places and half-away rule, 1,024,215 µm divided by 10 is 102421.5 hundredths, hence **1024.22**.

`src/num-format.ts` (`makeNumFmt`, `fmt2`, `roundAway`) multiplies the binary value by 100 yielding 102421.49999999999. This occurs on a direct argument to `openingRows` and also in `dimTextPrim`. No matching card. RM9.651 is about area.

### L1 · P3 · Distinct material specifications print identical legend labels

```arch
plan "Test" {
  legend
  wall exterior thickness 200 material brick scale 1.001 { (0,0) (5000,0) }
  wall exterior thickness 200 material brick scale 1.002 { (0,3000) (5000,3000) }
}
```

Run `node report/check.mjs L1 --cli`. SVG defines `hatch-brick-s1_001-a0` and `hatch-brick-s1_002-a0`. Both rows say `brick x1`. The exact factors are 1001/1000 and 1002/1000. Distinguish them, e.g. `brick x1.001` and `brick x1.002`. Lines 4618–4619 require one row per distinct hatch. The explicit naming invariant on `src/sheet-tables.ts`'s `hatchName` is “so two specs of one material never collapse to the same label”. `src/hatches.ts` (`patternId`) keeps both values, while `hatchName` applies `fmt2` to both. No matching card. RM9.714 concerns table layout.

### T1 · P3 · A two-place waste rate rounds an exact tie down

```arch
plan "Test" { room id=r at (0,0) size 10000x8750 }
```

Run `node report/check.mjs T1 --cli` or `node report/check.mjs T1 --source | node dist/cli.js takeoff - --waste 5.32 --format csv`. CSV prints `floor_area_net_m2,87.5`, `waste_pct,5.32`, `floor_area_with_waste_m2,92.15`. Expected **92.16**. [Analysis lines 1551–1553](docs/analysis.md) specify rounding half up. Exactly 8750 × 10532 / 10000 = 9215.5 hundredths. The input rate fits the printed precision here.

`src/analyze/quantities.ts` (`withWaste`) gets 9215.499999999998 before rounding, so the loss already exists in the quantity consumed by `takeoffCsv`. Independent of T2. No matching card. RM9.651 covers rounding measured areas, not percentage multiplication.

## Unconfirmed interpretations

Each example below reproduces consistently. The ambiguity is which behavior the language promises. Priorities are provisional. None contributes to the confirmed issue count.

### U-open · P2 · Does a fully open partition keep a schedule row or a measuring face?

```arch
plan "Test" {
  schedule openings
  room id=a at (0,0) size 3000x3000
  room id=b right-of a size 3000x3000
  walls from rooms exterior 200 partition 120 { open between a and b }
  dim clear (0,1500)->(3000,1500)
}
```

Run `node report/check.mjs U-open --cli`. Only the headings appear in DOOR & WINDOW SCHEDULE. The hand dimension reads **2840**, with no warning.

- Line 1416 expressly includes the derived opening in `schedule openings`. That reading implies one **2800 mm** row (3000 − 2 × 100). Lines 4518–4527 define only door and window tags. `src/opening-schedule.ts` (`taggable`, `openingRows`) implements the latter. No matching card found. RM9.170 concerns door and window options. Recommend documenting the door/window-only rule if it is intentional.
- Lines 2928–2932 keep an endpoint with no wall across it, and lines 3045–3049 call this boundary a wall only in the data. By that reading the second endpoint stays at 3000, making **2900 mm** from x = 100, with `W_DIM_NO_WALL`. The current value subtracts another 60 mm. `src/elements/dim.ts` (`resolve`) passes standing walls to `projectToWallFace` in `src/geometry.ts`. Only the automatic wall pass in `src/scene-build.ts` (`dimensionedWalls`) explicitly excludes fully open boundaries. The automatic rule may be intentionally narrower. No matching card found. RM9.711 concerns whole-span recognition, which succeeds here. Recommend measuring only present faces for a hand dimension.

The room stamps are outside that ambiguity. Net area counts wall bands before cuts ([analysis.md line 86](docs/analysis.md)), hence 2840 × 2800 = 7.952 m², correctly stamped 8.0 m².

### U-axes · P2 · Both axes print but the interval disappears

```arch
plan "Test" {
  dims auto rooms
  axes { x at -500, 4500 }
  room at (0,0) size 4000x3000
}
```

Run `node report/check.mjs U-axes --cli`. Axis labels 1 and 2 appear. The only chain value is 3000. Lines 4404–4415 allow axes outside the building and say the chain measures the declared axes, suggesting **5000 mm** from −500 to 4500. Line 2984 limits the chain's extent to the rooms. `src/scene-build.ts` (`synthGbChains`) passes both ticks to `src/facade.ts` (`cleanTicks`) with limits 0 and 4000, excluding both. No matching card found. Recommend stating explicitly whether off-building axes participate.

### U-arc · P3 · Does walls mode include automatic radius leaders?

```arch
plan "Test" {
  dims auto walls
  wall exterior thickness 200 { (0,0) arc (5000,0) radius 2500 }
}
```

Run `node report/check.mjs U-arc --cli`. Only `N | 0 | 1 m` appears. Lines 2210–2212 imply one **R2500** for the single semicircle. Lines 3004–3016 describe straight walls and thicknesses in this mode. `src/scene-build.ts` (`synthDims`) skips `synthCurveDims` in `src/elements/dim.ts` specifically for walls mode. No matching card found. RM9.367 covers pairing existing leaders. Recommend making this exception explicit if walls mode is intended for straight runs only.
