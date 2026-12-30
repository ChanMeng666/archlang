# Scoring and layout audit

Tested on `origin/main` at `0f1ec11a36b021dd5472336de969d12d40e8a0cc`, Node 24.22.3. Run `npm ci`, `npm run build`, then `node report/run.mjs` from the repository root. Targeted scripts print inputs, commands and selected output fields and assert the observed results. The totals cover the replay set, excluding exploratory runs and repeated verification. All examples are synthetic. Generated cases use seed 47.

## Deduplication and counts

Checked [cards](docs/plans/product-roadmap/cards.md) and the root REPORT.md at each of the following `wip/codex/hunt-` tips. “No match” below covers both the cards and all eight reports.

| Hunt | 34 | 35 | 36 | 37 | 38 | 39 | 40 | 41 |
|---|---|---|---|---|---|---|---|---|
| Commit | 48d00c5b6 | 3fd17c3c5 | 124bd1a8a | 8c671aedd | 8d6066a0a | 498092189 | 31c462ac3 | c460a2685 |

**346 distinct input texts, 27 affected by 13 confirmed issues** (2 P1, 7 P2, 4 P3). One further observation is unconfirmed. Pasted outputs are rechecks of their inputs. Both members of an inconsistent pair count. Different profiles, repeat calls and different briefs for the same source count once. P1 denotes a wrong gate result. P2 denotes changed scores or incorrect actionable results. P3 denotes misleading explanations or evidence.

## Confirmed

### B2 · P1 · The required landing also counts as the spare room, passing a contradictory brief

Run `node report/count.mjs`. The first case uses `node dist/cli.js score - --brief report/none.json --json` and `node dist/cli.js validate - --strict --intent report/none.json --json` with `{"rooms":0,"roomsInclude":[{"concept":"landing"}]}`. Walls and a door keep strict validation clean.

```arch
plan "P" {
  room id=a at (0,0) size 2000x3000 label "Landing" uses hall
  walls from rooms exterior 200 partition 100
  door on a.bottom at center width 900
}
```

Both exit 0. The meter returns `ok:true, satisfied:2, total:2, score:1, violations:[], scope.holds:true`. Strict validation says `true`, “no warnings”. The library explains “rooms: expected 0, got 1 (surplus is a circulation room — policy B)” and “label: concept \"landing\" ok (found 1)”.

The same defect accepts an unwanted bedroom in a consistent brief. Keep the room line, replace the walls and door with `room id=b at (2000,0) size 3000x3000 uses bedroom` and run the meter with `report/one.json` (`rooms:1`, same required landing). Again 2/2 and `holds:true`. Changing only the concept to `hall` in `report/hall.json` gives 1/2, `E_INTENT_ROOM_COUNT` and `holds:false`. The same room satisfies the concept in both.

[Intent, policy B](docs/intent.md#concept-matching) allows circulation rooms “beyond those named in the brief” and states “An extra bedroom in a plan with only the requested hall still fails.” One landing minus the required landing leaves zero spare. In both landing cases only the concept should pass, giving 1/2, score 0.5, `ok:false`, `holds:false` and a gating room-count violation. In `src/intent.ts`, `compileWithPaths` counts only the exact keys `hall` and `corridor` for `expectedCirc`. `checkOne` counts the actual landing as circulation. `src/intent-concepts.ts` → `isCirculationRoom` and `roomsMatchingConcept` recognise the room for both purposes. **No match.** RM9.763 L documents mixed uses. This is a single-use hall. Hunt-36 G1 concerns an impossible connection.

### W1 · P1 · Translating a compliant bedroom makes strict validation fail in three profiles

Run `node report/width.mjs`. For each row run `node dist/cli.js validate - --profile NAME --strict --json` and `node dist/cli.js score - --taste NAME --json` with X = 0 and then X = 2200.4. W is the width in mm.

```arch
plan "P" {
  room id=a at (X,0) size Wx4500 uses bedroom
  walls from rooms exterior 200 partition 100
  door on a.bottom at center width 900
  window on a.top width 1200
}
```

| NAME | W | Clear width, mm | Strict exits | Taste scores |
|---|---:|---:|---|---|
| cn-residential-advisory | 2000 | 1800 | 0 → 2 | 0.8125 → 0.8125 |
| uk-residential-advisory | 2350 | 2150 | 0 → 2 | 0.875 → 0.875 |
| us-residential-advisory | 2334 | 2134 | 0 → 2 | 0.875 → 0.875 |

All three go from “no warnings” to just `W_ROOM_TOO_NARROW`. UK says “The bedroom is 2150 mm wide between its wall faces, under the 2150 mm the profile asks of a bedroom — 0 mm short.” Each taste report gains exactly that one advisory. [Analysis, Profiles](docs/analysis.md#profiles) specifies clear bedroom widths of 1800, 2150 and 2134 mm. Each wall takes 100 mm from the width. W − 200 exactly meets the relevant minimum in both positions. Expect strict exit 0 in both.

`src/lint/rules/per-room.ts` → `roomClearShortSideMm`, `widthAsk`, `perRoomRules.check`. For UK the expression (2200.4 + 2350 − 100) − (2200.4 + 100) evaluates to 2149.9999999999995 in JavaScript and the raw value is compared to 2150. **No match.** RM9.762 D covers intent areas and RM9.711 covers opening and grid checks.

### S1 · P2 · The sole entrance suggestion still leaves the building without an entrance

Run `node report/claims.mjs` (S1). It runs `node dist/cli.js lint - --json` and `node dist/cli.js suggest - --json`, inserts the sole candidate before the closing brace and repeats lint.

```arch
plan "P" {
  room id=a at (0,0) size 3000x3000
  wall id=w exterior thickness 200 { (0,0) (3000,0) }
  outdoor water at (0,-1000) size 3000x1000
}
```

Before, `W_ROOM_DISCONNECTED` and `W_NO_ENTRANCE`. Suggest returns `W_NO_ENTRANCE` with `door on w at 50% width 900` and “A door on exterior wall \"w\" opens \"a\" to the outside as the building's entrance.” After, `W_NO_ENTRANCE` says “The plan's only door to the outside opens onto water, so there is no way into the building.”

[The candidate contract](src/suggest.ts) says “One concrete statement that would resolve a suggested fault”. [The paste test](test/suggest.test.ts) checks it clears the corresponding lint. At x = 1500 the full door faces the water strip. It cannot count as an entrance. `src/suggest.ts` → `suggestStorey`, `site`, `onHost` check the room and exterior nodes but miss the water verdict of `unwalkableGroundAt` in `src/analyze/access-graph.ts`. **No match.** RM9.734 and RM9.755 concern ground geometry and roomless yard gates. Lint correctly identifies the water here. RM9.752 concerns the wrong host stretch.

### S2 · P2 · Pasting the only door suggestion introduces a duplicate ID

Run `node report/claims.mjs` (S2), same commands as S1. Replace its water line with `window id=door_1 on w at 25% width 1000`. The same two warnings appear before, with no errors. The only candidate is `door on w at 72.5% width 900`. After pasting it, lint exits 2 with `E_DUP_ID`, “Duplicate id \"door_1\"”. Expect a pasteable statement to compile, as in the [paste test](test/suggest.test.ts). The input has only one explicit use of this name.

`src/suggest.ts` → `composeOpening` emits an unnamed door. `src/ir/groups.ts` → `assignIds` numbers doors before windows, so the generated door takes the existing window's name. **No match.** RM9.664 concerns seat deletion. Hunt-41 U1 exposes an existing duplicate after a spelling edit. Hunt-41 S2 and RM9.773 concern ambiguous wall references, absent here.

### G1 · P2 · Less overlap between two round baths raises the total

Run `node report/geometry.mjs` (G1) or `node dist/cli.js score - --taste generic --json` on these two variants. Change only the upper centre from `(5980,390)` to `(5998,0)`. The unchanged living room makes the difference visible after the cap.

```arch
plan "P" {
  level 0 {
    room id=a circle at (0,0) radius 3000 uses bath
    room id=c at (-7000,0) size 3000x3000 uses living
  }
  level 1 { room id=b circle at (5980,390) radius 3000 uses bath }
}
```

| Centre | Common disc diameter, mm | R20 measured | zoning | uncapped | score |
|---|---:|---|---:|---:|---:|
| (5980,390) | 7.2961 | 0/2 | 0 | 0.3333 | 0.3333 |
| (5998,0) | 2 | 2/2 | 1 | 0.6667 | 0.5 |

The first says “no bath's or WC's floor overlaps it on level 1”. The second says “The two baths or WCs stand one over the other.” Validity and all other subscores agree. [Analysis, R20](docs/analysis.md#taste--a-separate-score-that-never-gates) requires overlap “by more than 1 mm across” and says “read from the shapes, exactly”. Neither circle has an inside corner. The midpoint is half the centre distance from each centre, so a disc of diameter 6000 − √(x² + y²) fits inside **both** rooms. Both should read 2/2 and score 0.5 after the cap. Reducing overlap gets the higher score here.

`src/taste/criteria.ts` → `R20.judge`, `latticeRing`, `floorsOverlap`, `edgeSeparates`. The separating axes are those of inscribed polygons. At 3.75° the combined loss can reach 6000 × (1 − cos 3.75°) ≈ 12.85 mm. This is a discrepancy with the public precision claim. The source explicitly mentions tessellation. **No match.** RM1.2b introduces the criterion and RM9.348 covers review guidance.

### G2 · P2 · Rewriting a circle as two semicircles changes the score

Run `node report/geometry.mjs` (G2), same CLI as G1, one line per run.

```arch
plan "P" { room id=a circle at (3000,3000) radius 3000 uses bedroom }
plan "P" { room id=a polygon (0,3000) arc (6000,3000) radius 3000 cw arc (0,3000) radius 3000 cw uses bedroom }
```

First result has R18 `score:null` and total 0.5. Second has R18 `score:0.2435`, evidence “floor / minimum enclosing rectangle = 0.7865 (score 1 at 0.9, 0 at 0.75)” and total 0.3109. `describe` gives 28.27 m² for both and the second has two π sweeps about (3000,3000) of radius 3000. [Analysis, R18](docs/analysis.md#taste--a-separate-score-that-never-gates) says “a circle is skipped”. Expect the same skip and 0.5 in both. Even the geometric ratio would be π/4 ≈ 0.7854. `src/taste/criteria.ts` → `R18.judge` skips only `room.circle`, otherwise sending `latticeRing` to `minAreaRect` in `src/geometry/min-rect.ts`. **No match.** RM9.741 and RM9.795 address arc perimeter, intersections and naming.

### G3 · P2 · Translating or reflecting a door flips the 600 mm test

Run `node report/geometry.mjs` (G3), same CLI as G1. With no site, replace Y twice and F once per row.

```arch
plan "P" {
  grid 0
  room id=a at (0,Y) size 3000x3000 uses living
  room id=b at (3000,Y) size 3000x3000 uses hall
  walls from rooms exterior 200 partition 100
  door between a and b at 1050.0006 from F width 900
}
```

| Y | F | R16 | uncapped | score |
|---|---|---:|---:|---:|
| 0 | start | 0 | 0.3333 | 0.3333 |
| 0.0006 | start | 1 | 0.6667 | 0.5 |
| 0.0006 | end | 0 | 0.3333 | 0.3333 |

[Analysis, R16](docs/analysis.md#taste--a-separate-score-that-never-gates) asks “whether the nearer jamb is within max(wall thickness, 600 mm) of the room's corner”. Only the living side counts. In every row 1050.0006 − 900/2 = 600.0006 mm, above 600 even rounded to the nearest 0.001 mm. Expect 0 and total 0.3333. The [invariance test](test/taste-equivariance.test.ts) also includes R16 under translations and reflections. `src/taste/criteria.ts` → `R16.judge` subtracts coordinates rounded separately by `lattice` in `src/taste/arith.ts`. In row two, 1050.0012 and 0.0006 round to 1050.001 and 0.001.

A second boundary in the same comparison needs only three decimal places. Use Y = 0, height 2100 in both rooms and `door between a and b at center width 899.999`. The gap is (2100 − 899.999)/2 = 600.0005 mm. R16 gives 1 and total 0.5. Widths 900 and 899.998 give R16 1 and 0 respectively. Expect only 900 to pass. Integer division `nib2 / 2n` discards the half unit before comparison. **No match.** RM9.762 concerns intent and keep measurements, hunt-34 K1 concerns DXF dimensions.

### L1 · P2 · Swapping two room statements changes an uncapped total

Run `node report/light.mjs` (L1). The two calls use `node dist/cli.js score - --taste generic --json` on this input and again with just the two room lines exchanged.

```arch
plan "P" {
  room id=a at (0,0) size 3000x3000 uses living
  room id=b at (3000,0) size 3000x3000 uses bedroom
  wall id=x exterior thickness 200 { (0,0) (0,3000) }
  wall id=y partition thickness 100 { (3000,0) (3000,3000) }
  window on x at 70% width 1200
  window on y at 70% width 1200
  door on y at 20% width 900
  door on x at 20% width 900
}
```

| Room order | Validity | R7 | R12 evidence | R12 | light | score |
|---|---|---|---|---|---|---|
| a b | pass | 1 | habitable windows face E, W | 1 | 1 | 0.875 |
| b a | pass | 1 | habitable windows face W | 0.5 | 0.75 | 0.8125 |

[Analysis, R12](docs/analysis.md#taste--a-separate-score-that-never-gates) measures “the number of compass sides the habitable windows and glazed doors to the outside face”. The two outlooks from a are W and E, the one from b is W, in either order. Even counting only exterior aspects would give the same count in both. Only light changes. The other subscores sum to 2.5, so the totals are (2.5 + 1)/4 and (2.5 + 0.75)/4. No site or compass change.

`src/analyze/storey-light.ts` → `buildingLight` supplies both rooms in declaration order. `src/taste/criteria.ts` → `R12.judge` takes the first habitable room per window with `find`. **No match.** RM9.705 concerns a window wholly on the wrong side of a wall. Here a window on the shared wall belongs to both rooms in both orders. RM9.569 covers missing light sources and demolished glazing. Both rooms receive the shared window in R7 here.

### A1 · P2 · A loop hides a warning unique to the selected profile

Run `node report/claims.mjs` (A1). For each line compare `node dist/cli.js lint - --json`, the same with `--profile uk-residential-advisory`, and `node dist/cli.js score - --taste uk-residential-advisory --json`. Repeat with `us-residential-advisory`.

```arch
plan "P" { for i in 1..3 {room at (i*4000,0) size (i*1200) x 2400 uses bedroom} }
plan "P" {room at (4000,0) size 1200x2400 uses bedroom room at (8000,0) size 2400x2400 uses bedroom}
```

For both writings and both profiles, `W_ROOM_TOO_SMALL` counts are 1 default and 2 selected. The 2.88 m² bedroom warns in both. The 5.76 m² bedroom clears 4 m² but misses 7.5 m² (UK) and 6.5 m² (US). The loop's `advisory` lists only `W_ROOM_TOO_NARROW ×1`. Expanded, it also lists `W_ROOM_TOO_SMALL ×1`. Expect that extra warning in both. [Analysis, Profiles](docs/analysis.md#taste--a-separate-score-that-never-gates) promises “the warnings its lint profile raises that default `lint` does not”. This does not affect the cap.

`src/taste/index.ts` → `advisoryOf`, `samePlace` match by code, file, level and span. Both iterations have the same span and one default warning matches both selected warnings. **No match.** RM9.581 is about accepting an unknown profile name.

### B1 · P3 · One credited room is described as zero

Run `node report/claims.mjs` (B1), or pipe `plan "P" {room id=a at (0,0) size 3000x3000 uses bedroom}` to `node dist/cli.js score - --brief report/partial.json --json` with `{"roomsInclude":[{"concept":"bedroom","count":{"min":2}}]}`.

Exit 0, `ok:false, satisfied:0, total:1, score:0`. The violation is `E_INTENT_ROOM_MISSING`, “intent /roomsInclude/0: no room matching concept \"bedroom\" (needed 2, found 1)”. There is one matching bedroom, one short. The failed assertion and fraction agree with [Intent, gating](docs/intent.md) (“too few or too many rooms match a required concept”). The first clause contradicts the count. `src/intent.ts` → `checkRoomExists` chooses “no room” for every shortfall. **No match.** RM9.763 C concerns feedback for a surplus.

### L2 · P3 · R12 locates the only window on the empty floor

Run `node report/light.mjs` (L2), same CLI as L1.

```arch
plan "P" {
  level 0 "L" height 3000 {}
  level 1 "U" height 3000 {
    room id=a at (0,0) size 3000x3000 uses living
    walls from rooms exterior 200 partition 100
    window id=w on a.top width 1000
  }
}
```

R7 evidence has `ids:["a","w"], level:1`. R12 has `{"ids":["w"],"fact":"habitable windows face N","level":0}`. Expect level 1 for w, the only level containing a room or a window. `src/taste/report.ts` defines `TasteEvidence.level` as “The storey, on a multi-storey plan.” `src/taste/criteria.ts` → `R12.judge` calls `EvidenceList.add` with `storeys[0]` for the whole building. **No match.**

### L3 · P3 · A skipped Chinese daylight check gives two different thresholds

Run `node report/light.mjs` (L3) or pipe `plan "P" {}` to `node dist/cli.js score - --taste cn-residential-advisory --json`. The total correctly reads `null`. R7 reports `source:"GB 50096-2011 7.1.5 (window-to-floor area ratio at least 1/7)"` and `message:"Not judged: there is not enough to compare. The criterion asks for glazing of at least 8 % of the floor area in every habitable room."`

[Analysis, R7](docs/analysis.md#taste--a-separate-score-that-never-gates) specifies “target 8 % (`generic`, `uk-` and `us-residential-advisory`), 1/7 (`cn-residential-advisory`)”. Expect 1/7 (about 14.29%) for this profile. All four messages say 8%. `src/taste/criteria.ts` → `R7.judge`, `skipped`, `notJudged` read the fixed `asks` in `src/taste/advice.ts`. `scoreFromReports` in `src/taste/index.ts` selects the profile-specific source. **No match.**

### T1 · P3 · A rounded score of 1 becomes a false claim that the target was met

Run `node report/thresholds.mjs` (T1) or pass each line to `node dist/cli.js score - --taste generic --json`.

```arch
plan "P" {room id=a at (0,0) size 3200x4200 uses living walls from rooms exterior 200 partition 100 window on a.top width 799.99 }
plan "P" { room id=a at (0,0) size 6000.1x3000 uses living }
```

Both criteria give `score:1, measured:{num:1,den:1}`. The rounded scores agree with [ADR 0032 §3](docs/adr/0032-taste-separate-score.md). The counts and statements contradict the measurements.

- R7 says “The habitable room has glazing of at least 8 % of the floor area.” Net floor is 3000 × 4000 = 12,000,000 mm². Glass is 799.99 × (2100 − 900) = 959,988 mm², or 7.9999%. The 8% threshold is 960,000 mm².
- R9 says “The judged room is no longer than 2:1 (2.5:1 for a bathroom or WC).” Twice 3000 is 6000, less than 6000.1.

Expect zero of one meeting each stated threshold, even though each ramp rounds to 1. `src/taste/criteria.ts` → `R7.judge` and `R9.judge` increment `meeting` when the rounded value from `ramp` in `src/taste/arith.ts` equals `ONE`. **No match.** RM9.762 concerns different comparisons upstream of intent and keep checks.

## Generated controls

`node report/sweep.mjs` uses a fixed seed of 47. It checks 48 bedroom cases in four forms (base, translation, reflection, arithmetic expression) and two endpoint controls. Twelve groups use an explicit level. It independently recomputes subscore means, total means, validity caps and coverage from the reported criteria and default lint. All 776 taste readings stayed in bounds. Four reached 0 and four reached 1. The cap applied to 516. No extra discrepancies on these inputs.

The same script checks 772 brief readings, including empty briefs, floor area and size equality at both bounds, zero permitted bedrooms, reachability and an impossible demand for two 8 m² bedrooms inside 15 m². All 194 impossible cases led with `E_INTENT_INFEASIBLE`. It also pasted 480 candidate statements individually and checked resolution and disappearance of the target lint. All passed in this control group. The targeted S1 and S2 inputs are counted separately.

## Furnishing checks

`node report/furnish.mjs` runs `finish(source, {only:"furnish"})`, checks the result resolves and a second pass leaves it unchanged, then compares lint counts by storey and code, before and after, for the default and all five lint profiles. Seed 47 generates 120 plans, ten of them two-storey, across seven single uses and three combinations. 113 changed, 307 additions. No unexplained increase.

Under default lint, 14 plans gained `W_ROOM_MISSING_DEFINING` with an omitted-use note and one gained `W_BED_HEAD_AT_WINDOW` with that code in the note. [Furniture, Never worse](docs/furniture.md) expressly permits both. UK gained 20 area and five width warnings, CN gained five area warnings. The jurisdiction profiles are explicitly outside this guarantee. None of these increases count as findings.

## Unconfirmed and excluded from findings

### U1 · Possible P2 · Does R16 read the printed area at the cutoff?

Run `node report/thresholds.mjs` (U1), or `node dist/cli.js score - --taste generic --json`. Substitute W in both places.

```arch
plan "P" { room id=a at (0,0) size Wx3000 uses living room id=b at (W,0) size 2000x3000 uses hall walls from rooms exterior 200 partition 100 door between a and b at center width 900 }
```

W = 4998 gives R16 0 and total 0.3333. Both 4999 and 5000 give R16 `null`, reason `too-few-items`, total 0.5. The middle floor is 14.997 m², which is under [R16's 15 m² limit](docs/analysis.md#taste--a-separate-score-that-never-gates) but prints as 15.00. Its jamb is 1050 mm from the corner. An exact threshold would give R16 0. `src/taste/criteria.ts` → `R16.judge` explicitly uses the two-decimal `area_m2` from `describe`. The public text does not specify the cutoff precision, so this is left open. **No match.** RM9.762 D is about a translated intent area.
