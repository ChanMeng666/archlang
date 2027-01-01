# HUNT-59 · Polygon furniture in ArchLang 1.90.0

**The biggest miss is a real collision.** Two island tops share a 1,200 × 600 mm rectangle. Lint says the plan is clean and repair lists no outstanding conflict. A separate placement error prevents a chair in an empty corner from compiling.

Tested on `25232920d` from `origin/main`, Node 24.22.3 on Linux. Findings 1–13 are ordered by likely impact on a drawing or its author. Item 14 is a drawing convention that needs a decision. All distances below are millimetres.

## How to replay

After `npm ci` and `npm run build`, run from the repository root.

```sh
node report/repro.mjs
node report/repro.mjs 1 | node dist/cli.js lint - --json
node report/repro.mjs 1 control | node dist/cli.js lint - --json
node report/repro.mjs 6 | node dist/cli.js describe - --facts clearances --json
node --import tsx report/sweep.mjs
node --import tsx report/sweep.mjs 1960
node --import tsx report/scale.mjs
```

[repro.mjs](report/repro.mjs) prints observations in report order. Give it a number to print the complete plan and add `control` for its comparison. The script makes the JSON edit in item 13 and reads the export commands in item 14. Where it prints a pair, the outline comes first. Each of 1–12 also reproduced in **8 of 8 placements** of the example as a component, covering four turns with and without reflection. These are targeted checks. Frequency estimates describe the triggering layouts, with no assumption about their share of customer plans.

## Findings

### 1. Two L-shaped islands can occupy the same worktop without a warning

```arch
plan "Kitchen" {
  furniture island id=a polygon (0,0) (1800,0) (1800,600) (600,600) (600,1200) (0,1200)
  furniture island id=b polygon (600,0) (1800,0) (1800,600) (1200,600) (1200,1200) (600,1200)
}
```

**Observed.** No lint warnings. `repair().unresolved` is empty. Split just `b` into a 1,200 × 600 top at (600,0) and a 600 × 600 return at (600,600) and lint finds the overlap.

**Expected.** Report `W_FURNITURE_OVERLAP` and name both fixed outlines in repair. The entire rectangle from (600,0) to (1800,600) belongs to both pieces. Their returns also touch along x = 600. That contact cannot cancel the shared top. See the overlap and repair contracts in [Polygonal footprints](docs/furniture.md#polygonal-footprints).

**Where and how often.** [polygonsOverlap](src/geometry/polygon.ts#L584) accepts the final shared-edge case only for `runs === 1`. These rings have shared edges with interiors on both the same and opposite sides. No proper crossing or strictly interior vertex or midpoint rescues this case. Both [lint](src/lint/rules/furniture.ts#L129) and [repair](src/repair.ts#L1599) call it. Specific to exact alignments, plausible when duplicating a module on a kitchen grid.

### 2. A chair in the empty corner of an island fails to compile

```arch
plan "Kitchen" {
  furniture island id=i polygon (0,0) (2000,0) (2000,400) (400,400) (400,2000) (0,2000)
  furniture chair at (500,900) size 400x400 facing i
}
```

**Observed.** `E_FACING_TIE` says the chair overlaps the island and all four fronts are equally close. With the left arm named `i` and the horizontal extension separate, the chair compiles at `rotate 90`.

**Expected.** Face left. The left ray enters the island after 100 mm, the upward ray after 500 mm. The other two miss. [ADR 0029 §3](docs/adr/0029-furniture-relations.md) selects the nearest entry into the resolved footprint. The chair has the front here, so this does not require a front on the outline.

**Where and how often.** [facingTarget](src/elements/furniture.ts#L1705) returns the extent of every furniture target to `facingTurn`. Common geometry for seats tucked inside a return, triggered when authors use `facing` instead of specifying a turn.

### 3. An allowed island loses 600 mm of declared side clearance

```arch
plan "Kitchen" {
  furniture bench id=b at (0,0) size 1000x1800 clear right 700 allow island within 500
  furniture island id=i polygon (1100,0) (2300,0) (2300,1500) (1800,1500) (1800,400) (1100,400)
}
```

**Observed.** `W_FURN_CLEAR_SIDES` says the island exceeds `within 500`, suggests moving it back 1,000 or raising the allowance to 1,500, and `describe().furniture[0].clear.right.measured` is 100. The tiled plan measures 700 and lists `i` in `allowed`.

**Expected.** The strip ends at x = 1700. Only the first 400 mm from the bench's back are occupied inside it. The return starts at x = 1800. [ADR 0029 §4](docs/adr/0029-furniture-relations.md) explicitly limits `within` to the part in the zone. Keep the whole 700 clear under this allowance.

**Where and how often.** [readStrip](src/furniture-relation.ts#L457) clips for standoff, then [letsIn and sideReach](src/furniture-relation.ts#L92) use the whole piece for reach. Affects L and stepped returns extending past a side allowance outside the measured strip. Requires an explicit `within`.

### 4. Following a corner clearance hint blocks the next bench

```arch
plan "Kitchen" {
  furniture bench id=a at (0,0) size 1000x1000 clear front 800 clear right 800 clear corners
  furniture bench id=b at (1500,2500) size 300x400 rotate 180 clear front 700
  furniture island id=i polygon (1500,1500) (1800,1500) (1800,1800) (1500,1800)
}
```

**Observed.** `W_FURN_CLEAR_SIDES` recommends moving `i` down 300. Adding 300 to each of its y coordinates clears the corner and causes `W_FURN_CLEAR_FRONT` on `b`. Its measured front depth falls from 700 to 400. The rectangular control suggests moving `a` up 300 instead.

**Expected.** Suppress the island move or offer the safe bench move. [ADR 0029 §4](docs/adr/0029-furniture-relations.md) requires a proposed corner move to leave all declared zones free.

**Where and how often.** [canMove](src/lint/rules/furniture-relations.ts#L157) updates `at` on the trial piece but leaves `poly` at the original location. The second bench sees the moved box and clips the old vertices. Requires two nearby clearance claims, a realistic arrangement along a seating aisle. Even a four-corner island triggers it.

### 5. A short return hides a missing partition along the rest of a room

```arch
plan "Kitchen" {
  room id=a at (0,0) size 4000x3000 uses dining
  room id=b at (0,3000) size 4000x3000 uses storage
  furniture island polygon (100,2400) (3900,2400) (3900,3000) (700,3000) (700,3600) (100,3600)
}
```

**Observed.** No `W_BOUNDARY_NO_WALL`. The equivalent 600 × 1,200 upright and 3,200 × 600 top restore the warning. Removing the island also restores it.

**Expected.** Warn. Only x = 100–700 crosses y = 3000. The rest of the island ends at the boundary, leaving a run of 3,300 on its right alone. The [enclosure rule](src/lint/rules/enclosure.ts#L510) credits fixed furniture that stands on both sides, with 900 as the default gap threshold.

**Where and how often.** [openStretches](src/lint/rules/enclosure.ts#L518) tests the transverse extent after [outlineSpans](src/outline-reads.ts#L21) has merged adjacent intervals. One interval supplies the crossing for the whole run. Most relevant to serveries between separately enclosed rooms with one long edge snapped to the dividing line.

### 6. A 1 mm lip turns a 1,900 mm clear passage into a reported 200 mm gap

```arch
plan "Kitchen" {
  wall id=w interior thickness 100 { (0,0) (4000,0) }
  opening on w at 2000 width 2600
  furniture island id=i polygon (800,100) (1400,100) (1400,349) (3100,349) (3100,900) (800,900)
}
```

**Observed.** `W_DOORWAY_BLOCKED` fires, repair names `i`, and `clearances.doorways[0].stretch.clear_mm` is 200. Split the island at x = 1400 and the warning disappears with 1,900 clear. The comparison agrees at y = 348 (200 clear) and y = 350 (1,900 clear).

**Expected.** At y = 349 the long arm reaches exactly 1 mm into the approach ending at y = 350. [openingBlock](src/geometry/door-rects.ts#L67) uses [more than 1 mm on each axis](src/geometry/rect.ts#L70). Apply that test locally. Only the short arm qualifies, leaving x = 1400–3300 open, above the 1,200 requirement.

**Where and how often.** [partsAlong](src/lint/outline-steps.ts) supplies one combined span with the short arm's depth. The issue concerns the verdict and measured width. Two of the 160 wide-opening cases exposed a width discrepancy (1960 and 1968). The example extends the shallow part to make the verdict change. Narrow tolerance band, possible with surveyed or rounded dimensions.

### 7. Wall contact away from a window is credited under the glass

```arch
plan "Kitchen" {
  wall id=w exterior thickness 200 { (0,0) (4000,0) }
  window on w at 2500 width 1000 sill 0
  furniture island polygon (0,100) (500,100) (500,250) (3500,250) (3500,800) (0,800)
}
```

**Observed.** `W_FURNITURE_OVER_WINDOW` says the island stands against all 1,000 mm of glass. The optional `clearances.low_units` fact agrees. Split at x = 500 and both disappear.

**Expected.** The part in front of the window is 150 mm off the wall face. Only the far left end touches the wall, well outside the window at x = 2000–3000. The [low-unit check](src/lint/clearance-measure.ts#L545) distinguishes standing near the glass from being against it, allowing 30 mm from the face. The contact used to claim cover should be in the window span.

**Where and how often.** [hobWindowCover and hobNearHost](src/lint/clearance-measure.ts#L563) combine a clipped window intersection with the closest approach anywhere on the piece. Affects stepped or returned low units near floor-length glazing. Tall units have a different rule.

### 8. The overlap hint tells the user to delete the only television

```arch
plan "Kitchen" {
  furniture tv_unit id=i polygon (0,0) (1000,0) (1000,600) (0,600)
  furniture tv at (100,100) size 600x300
}
```

**Observed.** `W_FURNITURE_OVERLAP` says the unit already draws a TV, the plan shows two and the author can delete `tv`. Compile the first line alone and the scene contains just one plain polygon. The rectangular `tv_unit` actually draws its fittings.

**Expected.** Keep any applicable collision warning with a generic move hint. Deleting the only TV removes it from the drawing. [Polygonal footprints](docs/furniture.md#polygonal-footprints) expressly omit built-in fittings.

**Where and how often.** [furnitureOverlap](src/lint/rules/furniture.ts#L137) asks [drawsAlready](src/fixtures-catalog-facts.ts#L72) using just the categories. Narrow exposure, limited to a host with a catalogued fitting and a separate matching piece.

### 9. Sub-millimetre contact inside a return is reported as a collision

```arch
plan "Kitchen" {
  furniture island id=i polygon (0,0) (2000,0) (2000,400) (400,400) (400,2000) (0,2000)
  column at (399.5,800) size 500x500
}
```

**Observed.** `W_FURNITURE_OVERLAP` reports 1 × 500 mm. The return actually intersects the column by 0.5 mm and the rectangular control is quiet. Replacing the column with `furniture bench at (399,800) size 500x500` also warns for the polygon alone.

**Expected.** No warning in either example. [intoColumn](src/analyze/column-inside.ts) requires at least 1 mm for columns. [rectsOverlap](src/geometry/rect.ts#L70) requires more than 1 mm for a furniture pair. The gap to the other arm is 400 mm.

**Where and how often.** [furnitureOverlap](src/lint/rules/furniture.ts#L124) tests those thresholds on the whole extent and then asks only for polygon overlap. Seen at inside edges with fine coordinates, including a whole-millimetre boundary for pairs. Less likely on coarse grids.

### 10. Repair loses the island's identity at the column threshold

```arch
plan "Kitchen" {
  furniture island id=i polygon (0,0) (1000,0) (1000,600) (0,600)
  column id=c at (999,100) size 300x300
}
```

**Observed.** Both forms correctly warn about 1 × 300 mm of overlap. Only the polygon gets a generic `unresolved` row with id `plan`. The rectangle gets `i`. Move the column to x = 998 and the polygon also gets `i`.

**Expected.** Keep the polygon still and identify `i` in both positions, as [the repair contract](docs/furniture.md#polygonal-footprints) promises. This case uses a plain rectangle whose extent is exact.

**Where and how often.** [repair's column census](src/repair.ts#L1621) and [column note](src/repair.ts#L3731) add [outlineIn](src/repair.ts#L794)'s strict greater-than test after the inclusive column check. Limited to the 1 mm boundary, including integer inputs.

### 11. A chair facing along the table edge appears to face the table

```arch
plan "Kitchen" {
  furniture table id=i polygon (0,0) (1000,0) (1000,600) (0,600)
  furniture chair at (-200,700) size 400x400 rotate 180
}
```

**Observed.** Only the rectangular table triggers `W_SEAT_FACING_AWAY`. The same omission occurs with an unturned chair at (300,1200), exactly 600 mm away and facing away.

**Expected.** Warn for both. The first ray runs exactly along x = 0 and never enters the table interior. The second chair is still within reach. [ADR 0029 §§3 and 6](docs/adr/0029-furniture-relations.md) exclude boundary rays and include a gap equal to the reach.

**Where and how often.** [rayOf and seatFacingAway](src/lint/rules/furniture-relations.ts#L393) clip against a 1 mm band for the ray and require positive area in a reach box for proximity. Most noticeable on snapped chair centre lines and exact 600 mm gaps.

### 12. An unlabelled misspelt furniture kind loses its correction

```arch
plan "Kitchen" {
  furniture islnd id=i polygon (0,0) (1000,0) (1000,600) (0,600)
}
```

**Observed.** Compile accepts the outline silently. With `at (0,0) size 1000x600` it offers `island` via `W_UNKNOWN_FURNITURE`. The same discrepancy occurred for `conter`, `fridg` and `WC`.

**Expected.** Flag the near match on the kind token, with wording appropriate to a plain outline. The [documented opt-out](docs/furniture.md#L636) is a label. Category spelling still determines which checks apply.

**Where and how often.** [Furniture resolution](src/elements/furniture.ts#L483) returns before [noteUnknownCategory](src/elements/furniture.ts#L700). All four tested near matches lost the warning. Correct spellings and deliberately labelled custom pieces are unaffected.

### 13. Plan JSON silently accepts a string in a numeric extent

```arch
plan "Kitchen" {
  furniture island id=i polygon (0,0) (1000,0) (1000,600) (0,600)
}
```

Export with `planToJson`. On `json.furniture[0]` remove the four optional extent fields and add `"width": "bad"`. Pass the document to `planJsonToArch`. The repro repeats the edit with each of `x`, `y`, `width` and `height` individually.

**Observed.** Source is returned with no diagnostic in all four cases. With a rectangular piece, replacing the corresponding number rejects the input with `E_JSON_SCHEMA`. The unedited polygon round trip works.

**Expected.** Report the mistyped field. The exported `PLAN_JSON_SCHEMA` declares each as a number when present. An omitted extent is valid and the polygon remains authoritative.

**Where and how often.** [validateFurniture](src/plan-json/from-json.ts#L1142) returns after [validatePolygon](src/plan-json/from-json.ts#L599), whose ignored-field check only considers numeric values. Limited to edited or third-party JSON, including integrations that stringify numeric fields.

## Uncertain drawing convention

### 14. An outlined range hood hides the hob in PDF and loses dashes in DXF

```arch
plan "Kitchen" {
  furniture hob at (0,0) size 600x600
  furniture range_hood polygon (0,0) (600,0) (600,600) (0,600)
}
```

**Observed.** Both forms pass the overlap check. In the PDF page stream the second square has a solid fill and stroke (`B`), painted over the hob. The ordinary hood has a dashed stroke (`S`) and leaves the burners visible. DXF emits four continuous lines for the outline. The rectangular control uses a dashed block.

**Proposed expectation.** Keep the hood unfilled and dashed without drawing a fan. [The kitchen convention](docs/furniture.md#L341) uses dashes above the cut plane, while [the outline description](docs/furniture.md#polygonal-footprints) promises a filled footprint. The export difference is reproducible. Which convention should prevail needs a product decision.

**Where and how often.** [renderFootprint](src/elements/furniture.ts#L155) assigns the same fill and solid pen to every category. The loss of detail matters when a hood follows a hob in paint order and covers it. No evidence of a PDF coordinate error.

## Scope and controls

[plans.mjs](report/plans.mjs) generates 2,560 distinct outline sources, including 1,120 `island` sources, and 3,072 rectangular comparisons. There are 512 each of rectangles, Ls, Us, short steps and convex bevelled pentagons. The placements include wall contact, wall penetration, room crossings, component turns and reflections, reversed windings and an upper storey. The examples above include additional targeted pairs.

- **Shape controls.** 2,048 outlines have exact rectangular unions. ArchLang columns only accept rectangular sizes. A finite union of those rectangles cannot reproduce a sloping edge. Each pentagon therefore has inscribed and circumscribed controls plus its independently transformed vertices. The script flags differential measurements only where both controls agree. No finding relies on treating a bevel as a square. Plain rectangular pieces avoid introducing an island symbol's fittings. The hob and window layouts use counters.
- **Lint and facts.** [sweep.mjs](report/sweep.mjs) compares the presence of the listed geometry warnings, declared front depth, blocked approaches, clear stretch and circulation room records. It checks the affected storey's vertices in `describe()` and Plan JSON before and after reimport. Stair and void clauses explicitly listed in `dropped` explain the replay warning changes. The script records these changes for inspection. No valid outline lost a vertex in the sweep.
- **Repair.** The script checks fixed points and outstanding named conflicts after repair. It also lists differences in remaining warnings. Rectangular controls may move, so different post-repair warnings alone do not establish a defect.
- **Scale.** [scale.mjs](report/scale.mjs) runs the CLI dispatcher with `transform - --scale 2 --dry-run --json` on each input. All 2,560 polygon plans passed with the expected points. Of the controls, 768 passed and 2,304 returned `not-uniform`. Fixed dimensions can shift the world-space top-left of a turned or reflected tile relative to the scaled corner (case 2). The control therefore checks fixed dimensions separately. These refusals are outside the polygon findings.
- **Exports.** All tested footprint edges were present in DXF and PDF on the storey containing the piece. The checks read DXF lines including counter block inserts and closed paths in decompressed PDF page streams. They verify geometry, with a separate paint check in item 14. No visual equivalence of different symbols is assumed.
