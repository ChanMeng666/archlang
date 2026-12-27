# Comparing a finite set of edits

Which north window can move clear of a wardrobe? How much bathroom floor would a larger
entry cost? Run the two examples and an independent width scan from the checkout.

```sh
npm run build
node tools/candidate-comparison/replay.mjs
```

The script takes no arguments. It reads the three files in [example](example), uses the
public package root and prints JSON to stdout. It makes no network requests and writes
nothing. Exit 1 means the two paths disagree about an eligible candidate or a fixture
could not be read. An unexpected argument gives exit 2.

## Reading the replay

Each problem lists the input order and the results of two methods. `direct` edits and
checks every input. `screened` first tests necessary conditions specific to this drawing,
then edits and checks **every survivor**. Each exact check includes compilation, lint,
the original brief and `impact` against the original source. A lock must be checked and
hold. Both compiler and lint warnings fail the strict check. See `reasons` and `unknown`
for why a row never reaches a ranker.

- `candidates` counts visited inputs against the budget before screening. `recomputed`
  counts full candidate checks, including those that fail.
- `leaks` lists candidates the screen let through that failed direct evaluation.
  `falseDrops` and `falseAccepts` list differences **after** rechecking, by candidate id.
- `elapsedMs` times each complete pass, including the screen when used, edits, checks and
  collecting results. It excludes common fixture loading and enumeration, the comparison
  of passes, ranking and JSON output. Time never decides when to stop or which draft wins.

## Timing without sharing the compile cache

Each invocation runs six pairs per problem, alternating which method goes first.
Before **each pass**, including the first, `search` calls the public `clearCache()`
outside the timed region. Compiler results and stage memos can be reused within
a pass only. Clearing those caches leaves the Node process running, so execution
times can still vary. `timings` records the order and both times for every pair.
The detailed rows and `elapsedMs` come from the last pair. A discrepancy stops
that comparison early and preserves the offending pair for inspection.

Three independent invocations on Linux with Node 24.22.3 gave 18 pairs per problem,
nine in each order. Counts below are per pair. Times are medians over all 18 passes
of each method, in milliseconds.

| Problem | Candidates | Full checks direct / screened | Leaks | False drops | Final false accepts | Direct ms | Screened ms | Pairs faster screened |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Window | 3 | 3 / 2 | 1 | 0 | 0 | 87.5 | 60.8 | 17 / 18 |
| Entry | 51 | 51 / 6 | 4 | 0 | 0 | 1483.2 | 211.9 | 18 / 18 |

Use the rechecked survivors for selection in both examples. Even the window screen
saved time in nine of nine direct-first pairs and eight of nine screened-first pairs.
The entry screen saved 45 full checks each time. These observations are specific to
the fixed drawings. Direct evaluation remains the reference for both audits.

To repeat the measurement, run the replay three times in separate Node processes.

```sh
(
  set -e
  for trial in 1 2 3; do
    node tools/candidate-comparison/replay.mjs
  done
)
```

## The window and the original inventory

Keep the 1200 mm north window in `sleep`, the entrance fixed and the original pieces in
their room. Move the window centre at most 1500 mm from x = 1300. That distance is
the only early check. At 1500 the wardrobe still covers glass. At 2500 the left jamb
just clears the wardrobe at 1900. At 3300 the drawing is clean but the move costs
2000 mm. This gives one eligible draft and `exhausted`. Trying just the first gives
`budget-stop`. With a 100 mm move limit, trying all three gives `no-solution` **only in
this set**. A missing required fact blocks selection. With no eligible draft after a full
pass, the answer is `unknown` only if some draft has unknowns and no definite reason
to reject it. A definite refusal on every row establishes `no-solution` even if other
facts are missing.

The separate `inventory` exercise allows one kind of soft warning,
`W_FURNITURE_OVER_WINDOW`. It still reports the strict result. Keeping the obstruction
would cost 10. Removing `chosen` while clearing the window or deleting `closet` would
cost just 5 and leave no warnings. Both fail before ranking. The other bed, `guest`,
cannot stand in for `chosen`. Losing the named pane leaves its position unknown.

The caller can grant a specific removal or supply an explicit old-to-new id for a
rename. The new id must be absent from the original inventory, even when removal is
allowed. In `reuse-bed-id`, calling `chosen` by the existing name `guest` would count
one bed twice. See the paired trials with identical source and different grants. The extra
wardrobe in `temporary` creates no obligation in `restored`. The inventory always
comes from the initial file and compares id, category and room.

## The entry and its trade-off

[Sketch Studio](../../docs/from-an-image.md) starts with a 3.64 m² net entry and a
2.86 m² net bathroom. Require at least 0.50 m² more entry, retain the hard 2750 mm
living-room clear minimum, and lock `d_front` and `w_main`. Check that the original
keep survives and independently measure the clear span with `validateIntent`.

Vary entry depth from 1500 to 1800 and the split from 3000 to 3600 mm in steps of
100. Centre the front door or place it 1500 mm from the start. At 3000 these coincide.
Omit the original, leaving 4 × (1 + 6 × 2) − 1 = 51 edits.

The inside faces take 150 + 50 mm off each entry dimension. Screen on
`(split − 200) × (depth − 200) ≥ 4,140,000 mm²` and `4500 − depth − 200 ≥ 2750 mm`.
On this grid all net areas are exact to the hundredth of a square metre.
Revisit both assumptions before changing the geometry or units.

Of 42 edits meeting the gain, four also pass strict checks. Increasing depth loses
living-room span. At a 3600 split the bathroom door swing is obstructed. Centring the
front door on a wider entry moves a locked door. Two fixed-door edits remain.

| Depth / split (mm) | Entry gain (m²) | Bathroom loss (m²) | Living clear (mm) |
| --- | ---: | ---: | ---: |
| 1500 / 3400 | 0.52 | 0.52 | 2800 |
| 1500 / 3500 | 0.65 | 0.65 | 2800 |

[replay.mjs](replay.mjs) supplies the preferences. Both functions get the same frozen
scalar readings for each eligible row. Minimising bathroom loss selects 3400 and
agrees with getting closest to 0.50 m² of gain. A 1 m² **preference** favours 3500.
The two branches then remain open. Each `behind` row gives the losing cost and the
best cost. A tie or a requirement to confirm each draft prevents automatic selection.
Selection never grants write access.

## Discrete span scan

Move the shared wall west by `d` from 0 to 600 mm in 50 mm steps. Read both dimensions
from `validateIntent`. The west room is always shorter horizontally. Its centreline
width is 4150 − d, its clear width 4000 − d after the two half-wall deductions.
`solverResidual` is the signed error of the explicitly placed line against
`keep fixed west.right`. The drawing checks this equation without running an optimiser.
`margin` is the measured clear width minus the independent 3600 mm design minimum.

Nine of 13 points pass. At 400 the margin is zero. At 450 the line is still exactly
placed but the room is 50 mm short. Using centrelines would also admit 450, 500 and
550. Excluding 200 leaves eight passes, including 150 and 250. No interval between
sampled points is certified.

The three `placementControls` stand outside those counts. They perturb the actual
wall x coordinate while the fixed target stays at 4150 − d. Positive error moves
the wall east. Each violates the fixed position, even when the width is sufficient.

| d (mm) | Placement residual (mm) | Clear width (mm) | Design margin (mm) |
| ---: | ---: | ---: | ---: |
| 350 | −25 | 3625 | +25 |
| 450 | +25 | 3575 | −25 |
| 450 | +50 | 3600 | 0 |
