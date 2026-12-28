# Nine drawing errors in archlang3d

Tested `origin/main` at `9ad05707a093064d72241deb325d4de918551d8d` on Linux with Node 24.22.3. The seeded run drew **6,660 sheets from 3,000 distinct sources**. All resolved. The largest error in the reduced section examples is an 850 mm change in the printed top level while the building stays 4 m high.

| View | Drawn | Sheets with a confirmed discrepancy |
| --- | ---: | ---: |
| Elevation | 2,700 | 240 |
| Section | 2,920 | 240 |
| Roof plan | 1,040 | 280 |
| Total | 6,660 | 760 |

Cases deliberately oversample each trigger. Frequencies below describe those trials only. A sheet can have several measurements. Each affected sheet here belongs to just one finding. The examples and CLI replays are outside the counts. I checked the exclusions in RM9.668, RM9.666 and RM9.305 before the sweep.

## Reproduce

Run from the repository root. The shell function uses this checkout's built CLI. Each command below sends the SVG to stdout and notes to stderr.

```sh
npm ci
npm run build
npm -w packages/archlang-3d run build
archlang3d() {
  node packages/archlang-3d/dist/cli.js "$@"
}
node report/replay.mjs
node report/sweep.mjs
```

[Replay](report/replay.mjs) runs the ten small files through the CLI and prints measurements in mm. [Sweep](report/sweep.mjs) uses the CLI's public `drawView` entry point in one process. Add `--examples` to see the first failing source for each check. Both scripts leave the checkout unchanged. The sweep prints observed failure counts and stops on a refused view.

[The SVG reader](report/svg.mjs) expands path commands, reads the printed scale and uses the ground stroke as the vertical reference. For horizontal registration I used a known end or symmetry axis. All target lengths, levels and sight lines come from the generated dimensions and elementary geometry. I used no scene, mesh, visibility routine or repository test oracle to derive the answers. Each direction and each cut gets its own prediction. Linear tolerance is 0.16 mm after paper rounding. Circular walls allow 3 mm at a jamb and 4.5 mm for a difference of two faceted radii. Printed levels round to the nearest mm.

## Findings by impact

### 1. The Top mark drops 850 mm at a full-height opening

[Section pair](report/01-jamb.arch) · [End elevations](report/01-end.arch)

```sh
archlang3d section report/01-jamb.arch --at A -o -
archlang3d section report/01-jamb.arch --at B -o -
archlang3d elevation report/01-end.arch --side west -o -
archlang3d elevation report/01-end.arch --side east -o -
```

**Observed.** A says `+4.000` and B says `+3.150`. West says `+3.150` and east says `+4.000`. All four silhouettes reach 4,000 mm. On B the top line is at paper y = 44.125 and ground at 124.125, a difference of 80 mm at 1:50.

**Expected.** The first jamb is at 500 + 1,500 − 1,001/2 = 1,499.5. Moving from x = 1,499 to 1,500 changes the cut material. Both cuts still look west at the 4,000 mm partition. Its lining also reaches 4,000. The assumed flat roof at 3,000 + 150 is lower. All four Top marks should say `+4.000`.

**Likely cause.** [section/draw.ts L1279–1287](packages/archlang-3d/src/section/draw.ts#L1279-L1287) only takes heights from visible structure cells. A jamb lining classified as secondary can mask all masonry at the top. The outline still includes it.

**Frequency.** All 120 cuts just inside the opening and 120/120 elevations looking in from the open end. The 120 adjacent masonry cuts and 120 reverse elevations gave the correct value. All 480 geometry checks passed.

### 2. A lower-storey partition cuts a gap in the roof above a solid floor

[Minimal plan](report/02-slab.arch)

```sh
archlang3d roof-plan report/02-slab.arch -o -
```

**Observed.** A rectangle labelled `t +8.000` interrupts the ridge. Two 3,200 mm strokes leave 200 mm missing.

**Expected.** The entire partition lies under the unbroken upper slab. The [slab stop rule](packages/archlang-3d/src/mesh/build.ts#L1745-L1756) caps even an explicitly taller wall at 3,000 − 200 = 2,800. The ridge is at 3,000 + 3,000 + 2,100 tan(30°) = 7,212.44. Its length should be 6,000 + 2 × (100 + 200) = 6,600, continuous, with no visible partition or label.

**Likely cause.** [roofplan/plan.ts L361–377](packages/archlang-3d/src/roofplan/plan.ts#L361-L377) uses the authored or ground-adjusted wall height without applying the slab stop. It then uses that height for occlusion and labelling.

**Frequency.** 60/60 tall lower walls crossing the ridge in plan. All 60 short controls left the ridge intact.

### 3. A ridge crosses the open flue of a chimney

[Minimal plan](report/03-flue.arch)

```sh
archlang3d roof-plan report/03-flue.arch -o -
```

**Observed.** The three ridge lengths are 3,050, 700 and 3,050. The middle stroke runs through the flue.

**Expected.** The 5,000 mm stack passes the 4,212.44 mm ridge. Its outside width is 800 + 100 = 900, below the 1,200 mm chimney limit. The [opening runs to the outside face](packages/archlang-3d/src/mesh/build.ts#L90-L94). On y = 2,000 the roof ends at x = 2,550 and resumes at 3,450. Only the two 3,050 mm ends of the 7,000 mm ridge exist. The inner 800 − 100 = 700 is empty.

**Likely cause.** [roofplan/plan.ts L365–377](packages/archlang-3d/src/roofplan/plan.ts#L365-L377) subtracts the flue from the solid wall mask. [L1418–1437](packages/archlang-3d/src/roofplan/plan.ts#L1418-L1437) still draws the underlying plane edge in that hole. The missing roof material needs a separate test from the visible masonry.

**Frequency.** 60/60 stacks centred on the ridge. All 60 offset controls retained the continuous ridge. All 120 stack levels were correct or explicitly accounted for.

### 4. An open passage hides a visible ridge as if it had a lintel

[Minimal plan](report/04-gap.arch)

```sh
archlang3d roof-plan report/04-gap.arch -o -
```

**Observed.** One unbroken 3,000 × 200 wall rectangle crosses the roof. The ridge splits into two 3,400 mm strokes.

**Expected.** The [head defaults to the host height](spec.llm.md#L78), here 4,800. The 1,000 mm opening is centred at y = 500 + 1,500 = 2,000 and runs from y = 1,500 to 2,500. At the ridge, y = 2,000, there is no lintel or jamb. The full 7,000 mm ridge should show through the gap, with wall tops on either side of the passage.

**Likely cause.** [roofplan/plan.ts L362–376](packages/archlang-3d/src/roofplan/plan.ts#L362-L376) builds the mask from the complete footprint. Cuts only affect the `simpleTop` flag. The outline at [L1296–1302](packages/archlang-3d/src/roofplan/plan.ts#L1296-L1302) also uses the uninterrupted ring.

**Frequency.** 60/60 full-height passages. In 60 controls with a 2,200 mm head, the lintel correctly masked the width of the wall.

### 5. The roof plan labels both floors of a stacked parapet

[Minimal plan](report/05-stack.arch)

```sh
archlang3d roof-plan report/05-stack.arch -o -
```

**Observed.** There are 16 `wall-top` segments with both `lo +2.800` and `hi +6.000`. Four rings appear around the roof.

**Expected.** Both walls have the same centreline. The upper one extends 150 mm to each side, covering the lower one's 100 mm on both sides and at every corner. Every vertical ray to the lower wall hits the upper one first. The upper wall ends at 3,000 + 3,000 = 6,000. Only its eight edges and `hi +6.000` should remain.

**Likely cause.** [roofplan/plan.ts L312–314](packages/archlang-3d/src/roofplan/plan.ts#L312-L314) excludes every wall-versus-wall pair from the list of possible occluders. [L1287–1301](packages/archlang-3d/src/roofplan/plan.ts#L1287-L1301) tests the lower top against roofs alone.

**Frequency.** 60/60 nested wall rings. Shifting the upper storey 650 mm exposed part of the lower wall in 60/60 controls, as confirmed by both wall entries.

### 6. One visible eave gets two different levels

[Minimal plan](report/06-eaves.arch)

```sh
archlang3d roof-plan report/06-eaves.arch -o -
```

**Observed.** The sheet places `+3.000` and `+5.000` beside the same front edge. Only the higher eave is drawn. The overlap note says only the upper roof is drawn there.

**Expected.** Both roofs rise toward positive y. At y = 0 the higher eave spans x = −500 to 6,500 and covers the lower one from 0 to 6,000. Even at y = 1,000 their levels are 5,176 and 3,577. The lower roof becomes visible farther back, but its eave never does. Only `+5.000` belongs on that line under the [visible eave rule](packages/archlang-3d/src/roofplan/plan.ts#L145-L148).

**Likely cause.** [roofplan/plan.ts L1466–1473](packages/archlang-3d/src/roofplan/plan.ts#L1466-L1473) queries the datum with side zero. This bypasses the [same-side visibility test](packages/archlang-3d/src/roofplan/plan.ts#L1064-L1084) used by the actual edge.

**Frequency.** 40/40 coincident low edges. Moving the upper edge forward 200 mm suppressed the lower level in 40/40 trials. Moving it back 200 mm correctly retained the exposed level in another 40.

### 7. The sheet silently shortens an explicitly dimensioned window

[Minimal plan](report/07-head.arch)

```sh
archlang3d elevation report/07-head.arch --side north -o -
```

**Observed.** The window ends at 2,760 mm. The ledger contains `head-at-slab-above`, but the sheet and stderr give no warning about a shortened opening.

**Expected.** The window explicitly requests `head 3000`. The upper floor is at 3,000 and its slab is 240 thick, so the drawn head of 3,000 − 240 = 2,760 is correct. With sill 800, the requested height of 2,200 becomes 1,960. Count one shortened window. Changing the written head to 2,999 loses 239 mm and does produce the warning.

**Likely cause.** [section/draw.ts L455–473](packages/archlang-3d/src/section/draw.ts#L455-L473) infers a headless passage whenever the head equals the wall height. It applies that exception to an explicit window head too. [L680–683](packages/archlang-3d/src/section/draw.ts#L680-L683) then drops the opening from the count.

**Frequency.** 60/60 elevations and 60/60 sections at equality. All 120 controls with the head 1 mm lower reported the loss. All 240 sheets drew the correct clipped height.

### 8. An elevation says it draws stairs that are entirely underground

[Minimal plan](report/08-stair.arch)

```sh
archlang3d elevation report/08-stair.arch --side north -o -
```

**Observed.** The note starts “Stairs are drawn solid on an assumed waist”. The view only shows the 6,200 mm building outline. There is no stair stroke.

**Expected.** The ground is at level 0. The flight climbs from −2,800 to 0. It has no tread above grade and projects at x = 9,000 to 10,000, clear of the building ending at 6,100. Earth hides it all. The drawing correctly leaves it out and should omit the visible-stair note too.

**Likely cause.** [section/view.ts L182–196](packages/archlang-3d/src/section/view.ts#L182-L196) records a stair as shown from raw visible cells. [section/draw.ts L796–800](packages/archlang-3d/src/section/draw.ts#L796-L800) creates the note before [ground clipping at L1078](packages/archlang-3d/src/section/draw.ts#L1078-L1083).

**Frequency.** 60/60 buried flights. With ground at the lower floor, all 60 controls showed the stair and correctly described it.

### 9. A shifted 8 m section mark is described as shorter than a 6.2 m building

[Minimal plan](report/09-mark.arch)

```sh
archlang3d section report/09-mark.arch --at A -o -
```

**Observed.** The sheet says “The section line is shorter than the building” and draws the full cut.

**Expected.** The mark is 9,000 − 1,000 = 8,000 mm long. The exterior faces are at −100 and 6,100, giving 6,200 mm. The mark is longer by 1,800 mm. It misses the leftmost 1,100 mm because of its position. A note about extending beyond one endpoint would be accurate.

**Likely cause.** [section/draw.ts L1219–1228](packages/archlang-3d/src/section/draw.ts#L1219-L1228) tests containment and describes the result as a length comparison.

**Frequency.** 60/60 long marks shifted to miss one end. All 60 spanning controls avoided the warning. All 120 cuts had the correct full width.

## Checks with no discrepancy

These ten families account for 1,800 sources and 5,100 sheets. The other 1,200 sources and 1,560 sheets are the targeted trials and controls described above. Passing a check applies only to the listed quantities.

| Family | Sheets | What matched the independent calculation |
| --- | ---: | --- |
| Two-storey square, half gabled and half flat | 1,200 | 640 elevations with clockwise wall runs, door and window centres, widths, sill and heads, outer span and top. Also 480 sections through doors and windows and 80 roof plans with two eaves and a ridge. |
| Semicircular wall | 540 | 180 outer jamb pairs at radius plus half thickness using arc length divided by radius, and 360 cuts using the difference of two circle intercepts. |
| Diagonal wall | 720 | 360 elevations with width factors 0.8 and 0.6 on a 3–4–5 triangle, and 360 sections with thickness divided by 0.8. |
| Split-level entry | 420 | 140 landing doors spanning storeys with eight risers each side of the landing. The head equals half the climb plus the declared head. 280 sections also matched seven treads and the landing. |
| Oblique panel fence and short or tall wall | 480 | 80 front views for each blocker. Jamb visibility starts at the blocker top, or vanishes entirely. All 240 rear views hid the opening. |
| Roof window seen from above | 240 | 60 each exposed, half covered, fully covered and demolished. Projected length equals slope length times cosine. Hidden and demolished rows distinguished the two causes. |
| Hipped roof | 360 | 120 plans with four hips, ridge length equal to long side minus short side, and four eave levels. 240 cuts matched the changing plateau width and height. |
| Sight lines with rotated north | 180 | 60 each through a passage, against a closed door and against opaque glass. Only the passage exposed the rear window. |
| Sloping roof window in section | 240 | Both ends of the cut follow the sine and cosine components of the declared slope length. |
| Room with window board and door casing | 720 | 240 elevations with sill horns, head and width checks, plus 480 sections through the window. |

The section counts include **1,140 pairs** separated by 1 mm away from transitions. Each pair met its predicted geometry, including varying cuts on hips, curves and diagonals. The additional 120 pairs in finding 1 straddle a jamb. The change of cut material there is expected. The change in the printed building height is the defect.
