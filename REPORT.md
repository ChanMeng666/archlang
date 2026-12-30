# Scoring and layout audit

Tested on `origin/main` at `0f1ec11a36b021dd5472336de969d12d40e8a0cc`, Node 24.22.3. Run `npm ci`, `npm run build`, then `node report/light.mjs` from the repository root. Scripts print inputs, commands and selected output fields and assert the observed results. All examples are synthetic. The first batch uses fixed literals only.

## Deduplication and counts

Checked [cards](docs/plans/product-roadmap/cards.md) and the root REPORT.md at each of the following `wip/codex/hunt-` tips. “No match” below covers both the cards and all eight reports.

| Hunt | 34 | 35 | 36 | 37 | 38 | 39 | 40 | 41 |
|---|---|---|---|---|---|---|---|---|
| Commit | 48d00c5b6 | 3fd17c3c5 | 124bd1a8a | 8c671aedd | 8d6066a0a | 498092189 | 31c462ac3 | c460a2685 |

Batch 1 covers 4 distinct source texts, 4 affected. Both members of an inconsistent pair count. Different profiles, repeat calls and different briefs for the same source count once. P2 denotes changed scores or incorrect actionable results. P3 denotes misleading explanations or evidence.

## Confirmed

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
