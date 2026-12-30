# Scoring and layout audit

Tested on `origin/main` at `0f1ec11a36b021dd5472336de969d12d40e8a0cc`, Node 24.22.3. Run `npm ci`, `npm run build`, then `node report/run.mjs` from the repository root. Scripts print inputs, commands and selected output fields and assert the observed results. All examples are synthetic. The first batch uses fixed literals only.

## Deduplication and counts

Checked [cards](docs/plans/product-roadmap/cards.md) and the root REPORT.md at each of the following `wip/codex/hunt-` tips. “No match” below covers both the cards and all eight reports.

| Hunt | 34 | 35 | 36 | 37 | 38 | 39 | 40 | 41 |
|---|---|---|---|---|---|---|---|---|
| Commit | 48d00c5b6 | 3fd17c3c5 | 124bd1a8a | 8c671aedd | 8d6066a0a | 498092189 | 31c462ac3 | c460a2685 |

14 distinct source texts, 12 affected. Both members of an inconsistent pair count. Different profiles, repeat calls and different briefs for the same source count once. P2 denotes changed scores or incorrect actionable results. P3 denotes misleading explanations or evidence.

## Confirmed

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

`src/analyze/storey-light.ts` → `buildingLight` supplies both rooms in declaration order. `src/taste/criteria.ts` → `R12.judge` takes the first habitable room per window with `find`. **No match.** RM9.569 covers missing light sources and demolished glazing. Both rooms receive the shared window in R7 here.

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
