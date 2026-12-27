# Area and schedule audit of `describe()`

**Five numerical or diagnostic defects and two contract discrepancies.** The largest errors are silent. A 0.01 mm intrusion removes 8.00 m² from a square room, and an integer-coordinate sloping wall removes 8.40 m² where it covers only 0.40 m². The printed schedules repeat both errors.

Tested `c46b0d14a83b48662c330ecaf4a7b727dd92441f` (fetched `origin/main`), Node 24.22.3, npm 11.19.1, Linux. Only this report and the scripts in `report/` are changes. All source line references below refer to that commit.

| ID | Severity | Reproduced effect | Generated inputs affected |
|---|---|---|---:|
| 1 | High, wrong result | A very narrow intersection loses a whole boundary contribution, including on a true arc | 10 |
| 2 | High, wrong result | The same sloping wall gives 7.59 to 15.61 m² under rigid transforms | 40 |
| 3 | False positive and wrong total | An exact 1 mm overlap raises a warning and changes the rounding rule | 8 |
| 4 | Wrong result | Half-hundredths round down in area rows and propagate to totals | 21 |
| 5 | Wrong result | World-coordinate cancellation changes a polygon's printed hundredth | 2 |
| 6 | Contract discrepancy | Some later net cells reappear after the storey budget closes | Separate replay |
| 7 | Wording | JSON retains full names where the sheet clips them | Separate replay |

## Reproduce

Run in the repository root. The sweep prints the first differing comparison for each affected input, then counts by family. A numbered replay prints the complete source and all differing comparisons. It is an observational script, so read the counters even on exit 0.

```sh
npm ci --no-audit --no-fund
npm run build
timeout 150s node --max-old-space-size=512 report/sweep.mjs
node report/sweep.mjs 2733
timeout 45s node --max-old-space-size=512 report/limits.mjs
timeout 45s node --max-old-space-size=512 report/replay.mjs
node report/replay.mjs strip --source | npm run -s cli -- describe - --select rooms,totals,schedule --json
```

Each named replay below also accepts `--source`. Output excerpts give the affected fields only. A missing field is distinguished from a numeric zero. The two SVG numbers after a room name or `TOTAL` are the outline and net cells in that order.

## 1. Nearby edges of a thin intersection are treated as one

**High · wrong result.** Run `node report/replay.mjs strip`.

```arch
plan "P" {
  schedule rooms
  room id=a at (0,0) size 4000x4000
  wall partition thickness 100 { (0,4049.99) (4000,4049.99) }
}
```

**Actual.** `ok=true`, `diagnostics=[]`. The CLI and library both report the following values.

```json
{
  "rooms": [{"id":"a","area_m2":16,"net_area_m2":8}],
  "totals": {"floor_area_m2":16,"net_floor_area_m2":8},
  "schedule": [{"no":"01","id":"a","name":"a","area_m2":16,"net_area_m2":8}]
}
```

The SVG cells read `01 | a | 16.00 | 8.00` and `TOTAL | 16.00 | 8.00`. Adding a contained 2 × 2 m room (`node report/replay.mjs contained`) gives net rows 8 and 4 but a net union of 16. The union exceeds the sum of both reported rows.

**Expected.** The inner face is at 3999.99 mm. The wall occupies 4000 × 0.01 = 40 mm². The room has 15.99996 m² net, so all three net fields should be 16 and both printed net cells `16.00`. [ADR 0027, lines 29–38 and 66–74](docs/adr/0027-net-internal-area.md#decision) defines `net_area = area(room) − area(room ∩ ⋃ wall bands)` and says “A piece that two edges share is counted once.”

The same defect affects arcs. Run `node report/replay.mjs arc`.

```arch
plan "P" {
  schedule rooms
  room id=a polygon (-2000,0) arc (2000,0) radius 2000 ccw (2000,-1000) (-2000,-1000)
  wall partition thickness 100 { (-2049.99,0) arc (2049.99,0) radius 2049.99 ccw }
}
```

**Actual.** No diagnostics. Room, schedule and total give 10.28 m² outline and **2.00 m² net**, including the SVG. **Expected.** The rectangular part is 4 m² and the clear semicircle has radius 1999.99 mm. `4 + π × 1.99999² / 2 = 10.283122475…` m², hence **10.28** in each net field and printed cell. See `docs/analysis.md:185–189` on exact arcs.

**Cause.** `src/analyze/net-area.ts:521,541–547` interns both ends and the midpoint to deduplicate pieces. `src/geometry/band.ts:192,219–225,267–272` merges points within 0.015 mm. The opposing boundaries 0.01 mm apart get one key. For the straight strip the discarded term has magnitude `4000 × 3999.99 / 2` mm². The remaining integral passes the range check at `src/analyze/net-area.ts:592–598`. This changes the area itself. RM9.273 and `docs/analysis.md:1458–1467` describe joining endpoints for the optional floor **rings**.

**Smallest fix and test.** In the area integral, use the bucket key only to find candidates. Confirm that their supporting lines or circles and split intervals coincide before dropping a contribution. Keep the drawing's join tolerance local to drawing. Assert both examples with penetration 0, 0.001, 0.010, 0.015 and 0.016 mm and reversed directions. A true duplicate wall must still be deducted once. Check the contained-room upper bound too.

## 2. Fixed-distance probes cross a nearby slanted edge

**High · wrong result.** Run `node report/replay.mjs slant`. Every authored coordinate is an integer.

```arch
plan "P" {
  schedule rooms
  room id=a polygon (0,0) (4000,4) (4000,4004) (0,4000)
  wall partition thickness 100 { (0,3950) (4000,3954) }
}
```

**Actual.** `ok=true`, `diagnostics=[]`. The room and schedule report `area_m2=16`, `net_area_m2=7.6`. The total is `floor_area_m2=16`, `net_floor_area_m2=7.6`. The SVG prints `16.00 | 7.60` twice. Sweep cases 2733–2738 place this shape as a component.

| Transform | Identity | 90° | 180° | 270° | Mirror x | Mirror y |
|---|---:|---:|---:|---:|---:|---:|
| Actual net m² | 7.60 | 15.61 | 15.60 | 7.59 | 7.59 | 15.61 |
| Expected net m² | 15.60 | 15.60 | 15.60 | 15.60 | 15.60 | 15.60 |

**Expected and basis.** The parallelogram has 4000 mm vertical sides spaced 4000 mm apart. Even the entire free-ended band is only `100 × hypot(4000,4)` mm². Clipping it to the room gives 399,997.600001 mm² and leaves 15.6000024 m². [ADR 0027, lines 29–38, 66–72](docs/adr/0027-net-internal-area.md#decision) requires the room-band intersection and defines boundary membership by the two adjacent sides. The net cells and total should all read **15.60**.

**Cause.** At `src/analyze/net-area.ts:377,534–540` each side is tested 0.0001 mm from the midpoint. The wall's far face is only `50 × (√(1 + 0.001²) − 1) ≈ 0.000025` mm beyond the parallel room edge. A probe from that face lands back inside the room. Both lines contribute even though the outer one is outside the intersection. Their clipped ends differ by about 0.05 mm, so they have distinct keys. The spurious term depends on the bounding-box origin used at `:237–239,592` and survives the range guard. The first example in finding 1 has a 0.01 mm separation, well beyond this probe distance.

**Smallest fix and test.** Bound side probes by the distance to the next distinct boundary on the probe line, accounting for the work before doing it. If the adjacent sides cannot be resolved, omit the measurement as ADR 0027 allows. Add the eight placements in cases 2733–2740 and nearby rises of 0, 2, 8 and 9 mm. Assert both the value and the lower bound from the entire strip.

## 3. Exactly 1 mm can trigger the rectangle overlap warning

**False positive and wrong total.** Run `node report/replay.mjs threshold`.

```arch
plan "P" {
  schedule rooms
  room id=a at (0.3,0) size 4000.3x12000
  room id=b at (3999.6,0) size 4000x12000
}
```

**Actual.** `ok=true`, one `W_ROOM_OVERLAP`. Each row reads `48.00 | 48.00`. Both `floor_area_m2` and `net_floor_area_m2` are 95.99, and the SVG prints `TOTAL | 95.99 | 95.99`. With both x positions shifted left by 0.3 mm (`node report/replay.mjs origin`), the warning disappears and both totals become 96. Strict CLI compile promotes the first warning to an error. The following command returns `W_ROOM_OVERLAP` with `severity="error"` and exits 2.

```sh
node report/replay.mjs threshold --source | node dist/cli.js compile - --strict --json
```

**Expected.** The overlap is exactly `0.3 + 4000.3 − 3999.6 = 1` mm. `src/geometry/rect.ts:54–57` requires “more than 1 mm on both axes”. With no accepted pair, [ADR 0027, lines 170–175 and 185–188](docs/adr/0027-net-internal-area.md#overlapping-rooms-in-totals) keeps the rounded rows. The results should be no overlap warning and **96.00** for both totals in both placements. The geometric union of 95.9916 m² explains the value reached on the wrong branch.

**Cause.** `src/geometry/rect.ts:48–57` evaluates the depth in binary floating point as `1.0000000000004547`. `src/ir/checks.ts:384` uses that comparison to admit the pair into the overlap graph. The graph selects the union calculation.

**Smallest fix and test.** Compare endpoints in exact scaled integers when the inputs are on the decimal lattice, scaling the start and width separately before addition. Use the same decision for the accelerated pair count at `src/geometry/rect.ts:83–101`. Test 0.999, 1.000 and 1.001 mm, both axes and translations, including enough pairs to exceed the 200-warning limit. Only the last depth qualifies.

## 4. Some exact area ties round down

**Wrong result.** Run `node report/replay.mjs tie`.

```arch
plan "P" {
  schedule rooms
  room id=a at (0,0) size 1000x1005
}
```

**Actual.** No diagnostics. Both area fields in the room and schedule and both floor totals are `1`. The SVG reads `01 | a | 1.00 | 1.00` and `TOTAL | 1.00 | 1.00`.

**Expected.** `1,005,000 mm² = 1.005 m²`, so all six fields should be **1.01** and all four cells `1.01`. `docs/analysis.md:85–86,105` specifies two decimal places and the row-sum rule. `docs/language-reference.md:1015` says printed numbers send halves away from zero, also specified in `src/num-format.ts:59–64`.

**Cause.** `src/describe/caption.ts:195–200` and `src/sheet-tables.ts:252–253` divide mm² by 1,000,000 before `r2` multiplies by 100 (`src/describe/shared.ts:11`). The value reaching `roundAway` is `100.49999999999999`. The same conversion appears in `src/describe.ts:784,994`, `src/sheet-tables.ts:451` and `src/analyze/room-union.ts:225,230`.

| Additional complete replay | Actual | Expected |
|---|---:|---:|
| `node report/replay.mjs shell`, net and gross internal area inside a 1100 × 1105 shell with 100 mm walls | 1.00 | 1.01 |
| `node report/replay.mjs outdoor`, patio row and outdoor total | 1.00 | 1.01 |
| `node report/replay.mjs duplicate`, union of two identical rooms | 1.00 | 1.01 |
| `node report/sweep.mjs 2286`, second storey outline and building outline | 35.17, 51.92 | 35.18, 51.93 |

**Smallest fix and test.** Convert mm² directly to hundredths with `roundAway(mm2 / 10_000) / 100` at the area boundary. Preserve the policy for adding printed rows. Test 1,004,999, 1,005,000 and 1,005,001 mm², the four replays above and both rendered columns. The sweep found 15 failures among 150 explicit ties, five in courtyard plans and one in a two-level plan. This happens before any sum or intent comparison.

## 5. A distant polygon gains a hundredth without crossing the rounding threshold

**Wrong result.** Run `node report/replay.mjs translated`.

```arch
plan "P" {
  schedule rooms
  room id=a polygon (33000000,33000000) (33001045.001,33000000) (33001045.001,33000999.999) (33000000,33000999.999)
}
```

**Actual.** No diagnostics. Both room areas, schedule areas and floor totals are 1.05, with `1.05 | 1.05` printed twice. Moving the four vertices to a local origin (`node report/replay.mjs local`) gives 1.04 throughout.

**Expected.** Both placements should give **1.04**. The exact product in square micrometres is `1045001 × 999999 = 1044999954999`. This gives `1.044999954999 m²`, strictly below 1.045. `docs/analysis.md:85–86` specifies “the exact **shoelace** area of the ring” and an equal net figure when no wall touches it. All vertices are inside the model limit in `docs/language-reference.md:448–457`.

**Cause.** `src/geometry/room-ring.ts:83` calls `src/geometry/polygon.ts:49–61`. The products in `a.x * b.y - b.x * a.y` are around 10¹⁵ mm². Their rounding erases the 0.045001 mm² margin before the value reaches the display formatter. This is a polygon input in the base summary. E.11 concerns circulation and lint, and NR.5(2) concerns reconstructing a rectangle in `intent.ts`.

**Smallest fix and test.** Subtract the first vertex from each point before forming cross products. Test both windings near ±33,000,000 and at zero using the integer product above. Include a value on each side of the threshold to guard against an indiscriminate rounding bias.

## 6. A closed storey meter still allows later net cells

**Contract discrepancy · omitted values.** Complete commands for the generated fixture and the isolated control follow. The code that expands the 90 walls is in `report/replay.mjs:7–17`.

```sh
node report/replay.mjs budget
node report/replay.mjs budget --source | node dist/cli.js describe - --select schedule,totals --json
node report/replay.mjs fresh
```

**Actual.** Each of 45 vertical and 45 horizontal partitions is 20 mm thick. Rooms a, b and c span the grid with heights of 6000, 5900 and 5800 mm. The input resolves with the ten expected overlap warnings. There is no net total. Room and schedule JSON have the same pattern of present and absent keys, and the SVG prints the following cells.

| Net m² | a | b | c | d, away from walls | e, same geometry as a | f, touches walls | TOTAL |
|---|---:|---:|---|---:|---:|---|---|
| Actual | 26.01 | 25.50 | - | 1.00 | 26.01 | - | - |
| Expected under ADR 0027 | 26.01 | 25.50 | - | - | - | - | - |

**Basis.** [ADR 0027, lines 92–104](docs/adr/0027-net-internal-area.md#decision) says “that room and every later one on the storey omit the figure”. The first three rooms together exceed the 40 million units. Even counting just the 45 × 45 crossings, each splits four pairs of edges on both sides, giving at least `3 × 2 × 45² × 8 × (90 + 360) = 43,740,000` units by `src/analyze/net-area.ts:610–615`. The `fresh` control measures room c alone and returns the expected `5.1 × 4.9 = 24.99`. The discrepancy concerns **presence** after refusal. The returned values for d and e are arithmetically correct.

**Cause.** `src/analyze/net-area.ts:567–568` returns gross area without asking the meter when no band is near. `src/analyze/net-area-memo.ts:209–213` reuses a prior decision keyed by shape before trying a charge. The schedule asks for those same decisions at `src/sheet-tables.ts:229–234`.

**Smallest fix and test.** To implement the written rule, bind the first-pass decision to the room occurrence. When the meter closes, record omission for every subsequent occurrence, even zero-work cases. Reuse the recorded decisions for the schedule so earlier rows survive. Test the six-row sequence cold and after the control, with a fresh storey above it. If retaining zero-work results is intentional, document both exceptions in the ADR and `docs/analysis.md:86`.

## 7. “Exactly as the sheet draws it” overstates name fidelity

**Wording.** Run `node report/replay.mjs names`.

```arch
plan "P" {
  schedule rooms
  schedule outdoor
  room id=a at (0,0) size 4000x4000 label "东翼图书馆亲子公共阅览空间"
  outdoor id=p patio at (0,5000) size 2000x1000 label "西院户外儿童运动休闲活动场地"
}
```

**Actual.** No diagnostics. Numeric cells are correct.

| Field | JSON | SVG NAME |
|---|---|---|
| `schedule[0].name` | 东翼图书馆亲子公共阅览空间 | 东翼图书馆亲子... |
| `schedule_outdoor[0].name` | 西院户外儿童运动休闲活动场地 | 西院户外儿童运... |

**Expected and basis.** `docs/analysis.md:517–519,569–571` promises both schedules “exactly as the sheet draws it”. Taken literally this predicts the clipped strings in JSON. The field descriptions at `:531,582–583` call for the original names, while `docs/language-reference.md:4396,4484` explicitly allows clipping on the sheet. Preserve the full JSON names and make that distinction explicit.

**Location, smallest fix and test.** `src/describe.ts:1123–1128` returns the original rows. Only the drawing applies `clipWide` and `clip` at `src/sheet-tables.ts:1301,1369`. Qualify the two sentences above and the matching API comments at `src/describe/types.ts:1163–1179` to promise row order and numeric correspondence, with names before clipping. Test full and clipped strings side by side, plus `label ""` falling back to the ID. This concerns the data contract, separate from RM9.556's drawing fix.

## Coverage and exclusions

The deterministic sweep used seed `0x03c0ffee`. It passed **3,450 distinct sources** to both `describe()` and `compile()` via `dist/index.js`. There were **34,476 comparisons, 81 affected inputs and zero exceptions**. The final run took 14.44 s wall time with a 512 MiB V8 old-space limit and a 150 s timeout for the whole process. Peak process RSS was 341,708 KiB, including the generator and SVG compiler. No timeout or runaway allocation was reproduced in these runs.

| Cases | Inputs | Affected |
|---|---:|---:|
| Skewed rooms with columns and one or two diagonal walls, all eight rigid transforms | 480 | 0 |
| Two convex rooms, diagonal wall, overlap within or across groups | 400 | 0 |
| Circle pairs, circle vs strip including tangencies, circular shells, arc-edged rooms | 960 | 0 |
| Authored courtyards with exterior or partition inner rings | 240 | 5 |
| Two placements, Chinese names, empty labels, outdoor rows, fixture aliases and counts | 160 | 0 |
| Reversed storey order, separate doors and windows, level selection and building totals | 160 | 1 |
| Rectangular overlap depths 0.999, 1 and 1.001 mm | 120 | 8 |
| Exact rounding ties and translated polygons | 170 | 17 |
| Thin straight and curved intersections, nearly parallel slanted edges | 124 | 50 |
| Two overlapping disks cut by a circular wall | 320 | 0 |
| Multi-room unions, repeated shapes, zones, intersecting and demolished walls | 220 | 0 |
| Courtyard walls derived by `walls from rooms` | 96 | 0 |

**Independent expectations.** `report/oracle.mjs` constructs perpendicular strips from the authored endpoints, clips convex polygons by successive half-planes, triangulates in local coordinates and applies inclusion-exclusion. The multi-room cases count exact 100 mm tiles with boundaries on that grid. Circles use sectors, circular caps and lens intersections. Courtyards use rectangular subtraction. A column does not deduct net floor under ADR 0027's wall-only definition. The script compares each output with expectations computed from the generator. It reads the first sheet's SVG text and checks both storeys through JSON and `describeLevel`. The cases deliberately concentrate on boundary values, so the mismatch fraction does not estimate prevalence.

**Additional controls.** `report/limits.mjs` passed all 13 inputs, covering both signs of 33,554,432 mm and 1 mm beyond, coincident rooms through 201 rows including the warning cap and number padding, and 2,000 vs 2,004 nearby edges. At the latter limit the schedule correctly replaces the net cell and total with dashes. In `node report/replay.mjs snapped` the overlap hint suggests `right-of`. Applying it in `node report/replay.mjs repaired` cleared `W_ROOM_OVERLAP`. The separate size snap warning remained appropriate.

**Duplicate review.** Used `npm run -s lookup` and `git grep` across `docs/backlog.md` and all six `cards.md` files. Existing items excluded from the count include SR.26, SR.26a, U.22, U.23, PS0.15, PS4.12, N.6, N.7 and RM9.104. Also checked E.11, NR.5, M.9, RM1.5b, RM9.67, RM9.273, RM9.556, RM9.605 and RM9.607. The reported cases concern concrete outputs beyond those entries. No change to product code, docs, fixtures or snapshots was made.
