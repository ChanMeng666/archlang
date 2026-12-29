# Furnish and finish audit

**72 of 381 base plans showed at least one confirmed problem.** The 11 findings below include four high-severity failures. A CR-only write can remove a column from the parsed plan, a dining table can disconnect a hall, and two different wall checks can admit a table across a partition. No product file was changed.

## Deduplication and counts

I compared symptoms and causes against [the roadmap cards](docs/plans/product-roadmap/cards.md) at `0fe8f452682b016419a080f7b83632ce65ddddff` before grouping the results. The bed search in H5 partly overlaps RM9.664. I found no exact card covering the remaining findings. Each section identifies the nearest card and why its scope matters. One finding covers all occurrences of the same failure mechanism, regardless of mode, room use or transform. Severity ranks loss of authored meaning, physical collisions and lost access first, then missed placements and misleading blockers, then warning wording and whitespace. U1 is separate.

| Corpus | Base plans | With a confirmed problem | What counted |
| --- | ---: | ---: | --- |
| Fixed-seed rooms | 224 | 26 | 12 severed walks, 9 incomplete use reports, 2 checked full-set witnesses and 3 incorrect sink reasons |
| Small exhaustive comparisons | 132 | 32 | 11 false refusals, 21 omitted column blockers |
| Reduced cases and controls, additional | 25 | 14 | 28 CLI inputs less two transforms of `sym` and `grid` already in the enumeration |
| **Total** | **381** | **72** | Each base counted once |

There were 832 input runs before collapsing transforms and the reused case (672 + 132 + 28), including 115 runs with confirmed evidence (68 + 32 + 15). A run here is one input tested in both modes. Repeated invocations, manual witness statements and exploratory reductions are excluded. The totals are a lower bound for these scripted checks. The mix includes targeted counterexamples, so the fraction is unsuitable as an estimate for user plans. “Confirmed” includes geometric failures against the requested physical checks even when the diagnostic-count law permits them. H9 records incorrect explanations separately from whether a whole room can be furnished.

## Reproduce

Tested on Linux with Node v24.22.3 and npm 11.19.1. Run at the repository root, on this branch. No network is needed after installation.

```sh
npm ci
npm run build
node report/run.mjs
node report/enumerate.mjs
node report/cases.mjs
```

- [rooms.mjs](report/rooms.mjs) generates new plans with seed `0x1818c0de`. Each family has 32 cases covering the seven table uses, combinations, all six unlisted uses and an unknown use. Families are rectangles, orthogonal Ls, columns, stairs, long narrow rooms, three or four doors, and windows with sills of 0, 100 or 400 mm. The two transforms also move the door hinges, stair direction and obstacles. [run.mjs](report/run.mjs) accepts a case id, for example `node report/run.mjs narrow9`.
- The public stage is `finish(source,{only:"furnish"})`, exposed by `node dist/cli.js finish p.arch --only furnish --json`. The complete command drops `--only furnish`. [cases.mjs](report/cases.mjs) writes only private, disposable copies under `report/` and runs both commands twice per input. The full mode for the `reissue` control also passes `--reissue`. Set `VERBOSE=1` for all disk contents. Case output uses `[kind,left,top,right,bottom,rotation]` in mm and degrees. `notes` contains furnish reasons. `codes` in that script lists compile, default lint and accessibility-advisory lint, in order. Quoted output below is excerpted from these runs.
- [geometry.mjs](report/geometry.mjs) checks resolved rectangles against the room ring and 100 mm inner wall bands, columns, stair footprints, one another, hinged-door sectors (including the 150 mm buffer), and 450 mm landings from the face. It checks backing edges, chair-to-desk and sofa-to-table rays, floor-length glass and selected tall-unit/hob contacts. These independent predicates cover the generated orthogonal geometry. Door-to-door obstruction looks for a blocking cross-section and can miss more complex detours. The reduced cases separately measure internal partitions and a hall with one way in.
- [enumerate.mjs](report/enumerate.mjs) tries 5,760 tuples across five uses, four widths and three depths. It enumerates both sizes at the three slots on each wall for beds, desks and sofas, both central rotations and four inset positions per dining size, and 12 × 12 WC/basin pairs. It checks clear floor, 450 mm wet front strips, columns and pair intersections before compiling 2,152 surviving trials and comparing counted diagnostics under both profiles. Optional items are omitted. Of 74 refusals, 11 had passing witnesses and 63 had none in this finite set. Both methods accepted 58 rooms. A negative result says nothing about arbitrary continuous positions. Separate control witnesses check particular random refusals. A sink on its own is evidence only about the named blocker.
- In the generated sample 477 of 672 inputs received furniture. Neither mode produced a further source change on a second pass. Furnish-only and full runs agreed on added furniture. No generated perimeter collision, door sweep intrusion, pair overlap, column or stair footprint overlap, tested facing error, missing outside-table scope or unreported increase in a gated code was observed. The 13 hob and 3 bed-window notes matched diagnostics. All generated LF/CRLF sources were recovered byte for byte after removing additions.
- The CLI checks found two byte mismatches among 56 mode/input pairs, both in full mode (H1 and H11). The CR-only input also lost a parsed object in furnish-only mode. Controls included Unicode and inline comments, an authored desk, two levels reusing an id, and a sheet reissue. The reissue comparison reverses the two explicitly authorized setting replacements. No second run wrote the file again. Source stability does not imply stable explanations, as H7 shows.

## High severity

### H1. In a CR-only file a comment absorbs a column on write-back

Run `node report/cases.mjs cr lf crlf`. The first source below uses **CR (0x0d) only** between lines, with no final newline. The script supplies the exact bytes.

```arch
plan "P" {
room id=r at (0,0) size 3000x3000 uses dining
# c
column at (100,100) size 200x200
}
```

Both modes wrote the file and gave `"columns":[1,0]`, `"notes":[]`, `"secondChanged":false`. The critical disk fragment in furnish-only mode is

```text
# c\rcolumn at (100,100) size 200x200\n  furniture dining_table in r anchor center size 1800x1500 rotate 0\n\r}
```

Removing that insertion restores the original bytes. Reopening the **written** file loses the column because the lexer now reads the comment through the first LF. Full finish also replaces the original CR just inside each brace. LF and CRLF controls both report `[1,1]` and restore exactly.

The column must still resolve and the comment must end after `c`. [ADR 0024 §5](docs/adr/0024-finish-as-explicit-transform.md) requires insertion “in the file's own indentation and line ending.” [ADR 0025 §9](docs/adr/0025-furnish-as-explicit-transform.md) requires every authored byte and comment to survive.

`src/furnish.ts` `insertionPoint` (2202) and `src/finish.ts` `Edits` (1167, constructor, `lineStart`, `lineEnd`, `render`) choose LF in the absence of CRLF. `src/diagnostics.ts` `sourceLineBreak` (275) switches the entire file to LF rules once one LF exists. `src/lexer.ts` `lexImpl` then includes the column in the comment. The write is through `src/cli/commands-author.ts` `cmdFinish`.

**Cards** — No matching finish case. [RM9.664a](docs/plans/product-roadmap/cards.md#rm9-664a) and RM9.649 cover formatting and editor behavior on CR files. RM9.637's recorded work concerns opening fixes.

### H2. A dining table cuts the only walk to a second room

Run `node report/cases.mjs path wider cut`.

```arch
plan "P" {
room id=r at (0,0) size 1700x6000 uses dining
room id=s below r size 1700x2000 uses hall
walls from rooms exterior 200 partition 100
door on r.top at center width 900 swing outward
door between r and s at center width 750 swing into s
}
```

Both modes wrote `furniture dining_table in r anchor center size 1500x1800 rotate 90`. The only furnish note is the outside-table note for hall `s`. The script reads the following values from `describe().circulation` and default lint.

```text
before  roomId=s walkDistanceMm=6800 bottleneckClearWidthMm=690
after   "blocked":[{"roomId":"s","widestWayInMm":0}]
after   The walk from the entrance to the hall is blocked: furniture and its clearances leave no gap at all (0 mm against the 700 mm minimum).
```

The sole path runs from the top door down to the partition. The inner faces are at x = 100 and 1600. The table occupies [100,1600] × [2100,3900]. Even a point cannot pass. At 750 mm nominal width the hall already has one `W_PATH_TOO_NARROW`. After furnishing it still has one. With **only** the second door widened to 900, the previous walk clears 840 mm and the stage rejects the same table with `W_PATH_TOO_NARROW`. In the one-room control `cut`, remove `s` and replace the last door with `door on r.bottom at center width 900 swing outward`. The same table separates both doors, with no furnish note.

The physical expectation is to keep the sole connection passable or leave the table out. This is a limitation of the counted contract in ADR 0025 §7. The counts themselves are correct. The [circulation model](docs/analysis.md#circulation--how-a-person-walks-the-plan) uses a 300 mm body radius. The 12 generated narrow cases with this symptom each had a straight, empty passage before furnishing and a complete cross-section with no gap of 600 mm after it. Two have zero gap. Those single-room cases measure door-to-door travel, distinct from the stronger two-room reproduction above.

`src/furnish.ts` `Site.fits` (1980) tests local approaches and sweeps. `refusal` (467) and `gainedCodes` (298) compare the counts from `src/finish.ts` `codesOf` (324), without comparing route loss. `src/lint/rules/circulation-facts.ts` `W_PATH_TOO_NARROW` reports both conditions under one code.

**Cards** — No duplicate found. [RM9.553](docs/plans/product-roadmap/cards.md#rm9-553) concerns the lint hint, RM9.541 the cost of the walk check and [AF90](docs/plans/product-roadmap/cards.md#af90) a separate proposed arranger.

### H3. A table can straddle an entire 30 mm partition

Run `node report/cases.mjs thin thicker`.

```arch
plan "P" {
room id=r at (0,0) size 3000x3000 uses dining
wall id=w partition thickness 30 { (300,1500) (2700,1500) }
}
```

Actual in both modes is `"pieces":[["dining_table",600,750,2400,2250,0]],"notes":[]`. At thickness 31 the table disappears and the note names `W_FURNITURE_WALL_COLLISION`.

A partition occupies [300,2700] × [1485,1515]. Its intersection with this table measures **1800 × 30 mm**, across the full thickness. The table should be refused. ADR 0025 §6 says a candidate is dropped “when it leaves the room's clear floor”. This is a complete crossing even though the existing diagnostic tolerance absorbs it.

`src/furnish.ts` `Site` (1551) builds wall bands only for polygon rings. For rectangles `Site.fits` relies on the outside faces and downstream checks. Both `src/lint/rules/furniture.ts` `furnitureWallCollision` (614) and `src/repair.ts` `hardConflictsOf` (1464) require strictly more than 30 mm. `src/geometry/wall-intrusion.ts` `wallIntrusionDepth` can return at most the wall thickness here.

**Cards** — No duplicate found. [RM9.677](docs/plans/product-roadmap/cards.md#rm9-677) changes training examples. RM9.537 concerns the cost of collision checks.

### H4. A window removes the solid below its sill from the placement check

Run `node report/cases.mjs sill solid`.

```arch
plan "P" {
room id=r at (0,0) size 3000x3000 uses dining
wall id=w partition thickness 100 { (300,1500) (2700,1500) }
window on w at center width 2000 sill 900
}
```

Actual in both modes is again `"pieces":[["dining_table",600,750,2400,2250,0]],"notes":[]`. Removing just the window gives `"pieces":[]` with `W_FURNITURE_WALL_COLLISION`.

The window spans x = 500…2500 and starts 900 mm above the floor. The table crosses **1800 × 100 mm** of the wall at floor level, extending 700 mm beyond each face. The window offers no passage. Refuse this table under the same clear-floor criterion as H3. The `window` grammar in [spec.llm.md](spec.llm.md) says “`sill`/`head` bound the glazing”.

`src/furnish.ts` `Site.fits` defers the interior wall check as in H3. `src/lint/context.ts` `buildLintContext` and `src/repair.ts` `hardConflictsOf` pass wall openings to `src/geometry/wall-intrusion.ts` `wallIntrusionDepth` (115). The straight-wall branch subtracts the opening's entire horizontal span without reading its kind or sill. This failure survives a 100 mm wall and has a separate cause from H3.

**Cards** — No matching placement case. [RM9.347](docs/plans/product-roadmap/cards.md#rm9-347) covers bed heads, RM9.529 covers window-related slide advice.

## Medium severity

### H5. Three retries on the same failing choice lead to an absolute refusal

Run `node report/cases.mjs grid window` and `node report/enumerate.mjs office-1600-1400-grid`.

```arch
plan "P" {
grid 200
room id=r at (0,0) size 1600x1400 uses office
walls from rooms exterior 200 partition 200
}
```

The stage leaves the room empty and reports

```text
furnishing "r" would raise W_GRID_SNAPPED, which the plan does not have now (the required `desk` has no position that avoids it) — the room was left empty
```

The net rectangle measures 1400 × 1200. The first desk's 700 mm depth is off-grid. Both sides of the second desk are multiples of 200. All **12** small-desk statements pass, including `furniture desk in r anchor top-left flush size 1200x600 rotate 0`. The source and this witness both have zero compile diagnostics and the same three codes under both lint profiles. The [furnish table](docs/furniture.md#furnishing-empty-rooms--archlang-finish) says “`desk` 1400 × 700, then 1200 × 600”. The error is claiming no position avoids a warning. A bounded search can truthfully say it exhausted its trials.

The same issue occurs without a grid, with different sill heights.

```arch
plan "P" {
room id=r at (0,0) size 1800x3000 uses bedroom
walls from rooms exterior 200 partition 100
window on r.top width 1200 sill 0
window on r.bottom width 1200 sill 1600
}
```

Actual is `"pieces":[]` and `W_FURNITURE_OVER_WINDOW` with “the required `bed` has no position that avoids it”. The three top placements all meet floor-length glass. `furniture bed in r anchor bottom-left flush size 1500x2000 rotate 180` clears the top wall by 800 mm and adds **no** code. The bottom sill clears the 1500 mm bed-head threshold ([analysis](docs/analysis.md), “A sill at or above that height is clear”). The original and this witness both give `[[],["W_NO_ENTRANCE","W_ROOM_DISCONNECTED"],["W_NO_ENTRANCE","W_ROOM_DISCONNECTED"]]` in the CLI case script.

`src/furnish.ts` `Site.candidates` queues all positions for each size. `propose` (891, 934) checks the whole proposal, then restarts at the first candidate with `MAX_CHECKS_PER_PIECE = 3`. `judge` and `leftOut` report impossibility. In the generated sample `node report/run.mjs low0` and `node report/run.mjs low28` print additional checked witnesses for a bed and a WC with basin. The former needs the permitted `W_BED_HEAD_AT_WINDOW` note. Wet rooms also have a separate bounded `wetSet` search. These witnesses establish false refusals even when the search path differs.

**Cards** — **Partial overlap** with [RM9.664](docs/plans/product-roadmap/cards.md#rm9-664) on bed/window search order after RM9.347. Counted once here. No matching general retry or grid case found. RM1.4c concerns emitting grid diagnostics and [RM9.529](docs/plans/product-roadmap/cards.md#rm9-529) limits claims in a different lint hint.

### H6. A kitchen run fits along a wall the note says is absent

Run `node report/cases.mjs short`.

```arch
plan "P" {
room id=r at (0,0) size 6000x2500 uses kitchen
wall id=w partition thickness 100 { (0,0) (2800,0) }
}
```

Actual is `"pieces":[]` with

```text
"r" has no wall behind any of its edges to stand the required `kitchen_sink` against — the room was left empty
```

The script also compiles the following complete run. It removes `W_ROOM_NO_FIXTURE` and adds no diagnostic under either profile.

```arch
furniture kitchen_sink against wall w offset 400 side left in r
furniture counter against wall w offset 1100 side left in r
furniture stove against wall w offset 1700 side left in r
furniture counter against wall w offset 2300 side left in r
```

The intervals are 0–800, 800–1400, 1400–2000 and 2000–2600. They leave 200 mm of wall. The pieces project from y = 50 to 650 with 1850 mm remaining. [Furniture, relative placement](docs/furniture.md) says “Each piece needs a wall across its full width.” The witness has that support, including both landings. The note should identify the coverage cutoff if the run is skipped.

`src/fixture-orientation.ts` `backingScan` (200) requires at least half the **room edge**, here 3000 mm. `src/furnish.ts` `Site` filters the wall out before `Site.against` can try a piece. `nowhere` (644) converts `walled === 0` to the quoted assertion.

**Cards** — No duplicate found. [RM9.82](docs/plans/product-roadmap/cards.md#rm9-82) and RM9.665a concern derived walls without an id. This wall has a writable id.

### H7. The eight-item cutoff silently drops a required use

Run `node report/cases.mjs cap`.

```arch
plan "P" {
room id=r at (0,0) size 5000x5000 uses kitchen bedroom living office
walls from rooms exterior 200 partition 100
}
```

On the first pass the categories are `kitchen_sink, counter, stove, counter, fridge, bed, wardrobe, sofa, coffee_table` with `"notes":[]`. On the same source after write-back the second call returns `"secondChanged":false` and

```text
"r" holds furniture but not every piece its use requires — office: `desk` missing; finish fills only empty rooms
```

The first result should already identify the omitted office. [Furniture](docs/furniture.md) says “A use whose required pieces cannot be placed together is left out whole and named in `unresolved`.” The table requires the desk. Kitchen, bedroom and living reserve 4 + 2 + 2 slots, including optional items. The ninth piece shown is the explicitly permitted extra hob landing. The defect is the silent omission.

`src/furnish.ts` `groupsFor` (1144) stops adding categories once `seen.size` reaches `MAX_PIECES_PER_ROOM`. The office never reaches `propose`, `settle` or `leftOut`. `roomsByFill` (1385) checks the full table next time.

**Cards** — No match. [AF90](docs/plans/product-roadmap/cards.md#af90) is separate. RM9.234 concerned dining convergence. Here the source is at a fixed point.

### H8. An empty multi-use room loses all but one failure, sometimes attaching another use's code

Run `node report/cases.mjs pair mixed`.

```arch
plan "P" {
room id=r at (0,0) size 1300x1300 uses living office
walls from rooms exterior 200 partition 100
}
```

Actual is one note and no furniture.

```text
no position for the required `sofa` in "r" clears its walls, its doors and the pieces before it — the room was left empty
```

Both uses should be named under the same documented rule as H7. The room has 1100 mm on either axis. The smallest sofa requires 1600 and the smallest desk 1200. Neither can fit.

```arch
plan "P" {
grid 200
room id=r at (0,0) size 1600x1600 uses bedroom office
walls from rooms exterior 200 partition 200
}
```

Actual is only `W_GRID_SNAPPED` with “the required `bed` has no position that avoids it”. Neither bed ever enters a compile trial because its length is 2000 and the floor is 1400 square. The code comes from the **desk** trials. Give the bed's geometric reason and separately describe the office result (H5).

`src/furnish.ts` `propose` retains a shared `blocking` value updated by later trials. The final empty-room branch of `judge` (999–1005) combines that with `dropped[0]`. This happens even with just two attempted groups, independently of the cutoff in H7.

**Cards** — No duplicate found. [RM9.564](docs/plans/product-roadmap/cards.md#rm9-564) covers other placement messages. RM9.637 concerns repairs to openings.

### H9. A filtered candidate loses the actual blocker in the reason

Run `node report/cases.mjs column clear sink`.

```arch
plan "P" {
room id=r at (0,0) size 1600x1000 uses office
walls from rooms exterior 200 partition 100
column at (700,400) size 200x200
}
```

Actual is `"pieces":[]` and

```text
no position for the required `desk` in "r" clears its walls, its doors and the pieces before it — the room was left empty
```

The only obstacle is the column. Removing it gives `["desk",100,100,1500,800,0]`. That 1400 × 700 desk clears the 1400 × 800 interior. Even the 1200 × 600 desk cannot avoid the central 200 × 200 column. No door or earlier piece exists. The correct outcome is an empty room with the column identified. The same controlled comparison succeeded in 21 of the small examples.

A second way to reach this message is through kitchen look-ahead.

```arch
plan "P" {
room id=r at (0,0) size 1300x1400 uses kitchen
wall id=w partition thickness 100 { (0,0) (1300,0) }
}
```

Actual says “no position for the required `kitchen_sink` in "r" clears its walls, its doors and the pieces before it”. A sink at `against wall w offset 400 side left in r` covers x = 0…800 and needs 600 + 550 mm beyond y = 50. It clears every listed obstacle. The sink and stove need 800 + 600 = **1400 mm together** on the only 1300 mm wall. The sink-only control necessarily lacks the other defining pieces. It checks the geometric claim, and makes no claim of a complete kitchen. Report the run shortage. ADR 0025 §5 explicitly says “the sink is placed only where the stove can follow.”

`src/furnish.ts` `offColumns` (572) filters in `Site.fits`. `Site.candidates` (1775) drops sinks when `follows` fails. `nowhere` (644) receives no such cause and lists neither the column nor the required successor on a named wall.

**Cards** — No duplicate found. [RM9.529](docs/plans/product-roadmap/cards.md#rm9-529) is the analogous `W_ROOM_NO_FIXTURE` lint hint. RM9.377 concerns physical front-clearance checks. These cases concern the reason returned by the transform.

## Low severity

### H10. The note says an existing warning is absent

Run `node report/cases.mjs already`.

```arch
plan "P" {
grid 200
room id=r at (0,0) size 2000x2000 uses living
walls from rooms exterior 200 partition 100
}
```

The input compile array is `["W_GRID_SNAPPED"]`. Both modes then say

```text
furnishing "r" would raise W_GRID_SNAPPED, which the plan does not have now (the required `sofa` has no position that avoids it) — the room was left empty
```

The 100 mm partition setting already snaps to 200. Either sofa's 900 mm depth would add another occurrence. The refusal is justified. The note should say the count would increase, consistent with [Furniture, never worse](docs/furniture.md) (“if a checked diagnostic count increases”).

`src/furnish.ts` `gainedCodes` (298) correctly compares multiplicities. `leftOut` (653) and `judge` (999) phrase any increase as first appearance.

**Cards** — No duplicate found. [RM9.13](docs/plans/product-roadmap/cards.md#rm9-13) addresses grouping snap warnings. RM1.4c addresses their coverage.

### H11. Sheet insertion consumes an authored tab

Run `node report/cases.mjs tabs`. There is one literal tab after the opening brace and no terminal newline.

```arch
plan "P" {	room at (0,0) size 1200x1200}
```

Furnish-only leaves the file alone. Full finish returns `"wrote":true,"restored":false`. The exact disk output, JSON escaped, is

```text
"plan \"P\" {\n  paper A4 landscape\n  scale 1:50\n  dims auto overall\n  schedule rooms\n  room at (0,0) size 1200x1200\n  title { project \"P\" }\n}"
```

Tab count goes from 1 to 0. The room tokens survive. ADR 0024 §5 says “every authored byte and comment survives.” Preserving the tab before the room would meet that requirement. There is no `--reissue` here.

`src/finish.ts` `Edits` constructor sets the range after the opening brace through the first nonblank. `Edits.render` (1262) replaces that range with line breaks and inferred indentation. This also explains why a full run can lose whitespace in H1, whose semantic damage occurs independently in furnish-only mode.

**Cards** — No duplicate found. [RM9.664a](docs/plans/product-roadmap/cards.md#rm9-664a) concerns CR formatting and editor work.

## Observed behavior without a confirmed contract violation

### U1. Rotation or reflection changes the piece count

Run `node report/cases.mjs sym symR symM`. The three inputs share the same room and column after rigid transformations.

```arch
plan "P" {
room id=r at (0,0) size 2700x3000 uses living
walls from rooms exterior 200 partition 100
column at (1100,1500) size 200x200
}
```

| Variant | Room size | Column top left | Output |
| --- | --- | --- | --- |
| Original | 2700 × 3000 | (1100,1500) | sofa |
| Clockwise 90° | 3000 × 2700 | (1300,1100) | sofa, coffee_table |
| Reflect x | 2700 × 3000 | (1400,1500) | sofa, coffee_table |

Equal counts would be possible. The inverse transform of either two-piece layout fits in the original. Its first sofa backs onto the right wall and puts the suggested table at x = 700…1300, y = 1000…2000, right over the column. Reflection moves the column out of that footprint. The initial wall choice can change after rotation.

**Assessment** — Reproduced, tentatively low impact for this example. ADR 0025 §6 explicitly breaks ties by “top, right, bottom, left”. The table is optional. No count-invariance requirement was found. `src/furnish.ts` `Site` edge sort, `Site.candidates` front placement and `propose` explain the difference. No matching card found. [AF90](docs/plans/product-roadmap/cards.md#af90) concerns alternative arrangements.

Across the 224 generated comparisons, a quarter-turn changed counts on `L10`, `column14`, `low15`. Reflection changed counts on `column14` and `low8`. That is **four** distinct base cases. `low15` also has an independently confirmed missing note. For each example, pass the id to `node report/run.mjs` to see all three sources, added statements and notes.
