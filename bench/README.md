# Benchmark

`npm run bench` (runs `tsx bench/run.ts`).

It compiles deterministically-generated plans (`bench/gen.ts`, no `Math.random`/
`Date`, so source and SVG are byte-identical run to run), breaks the cost down by
stage (parse / resolve / toScene / renderSvg), times the analysis entry points
(lint / describe), and runs two **skewed** plans to isolate geometry hotspots.

## How to read it

There is no committed baseline: a number from one machine is not another's, and a file regenerated
once in a while drifts from the code under test. CI's `Benchmark (informational)` job instead
compares the PR against its own base **in the same job**: it checks out the merge commit and its
first parent (the base branch tip), runs `tsx bench/run.ts --json` on each twice, in the order
base, head, head, base (a systematic first-run bias then hits both sides equally), takes the per-row median of each side and posts the ratio head/base as a
PR comment. Nothing is built; `bench/run.ts` imports `src/` directly.

- A row is flagged only when its base time is above 5 ms **and** it moved by more than 50 %
  (`bench/compare.mjs`, unit-tested in `test/bench-compare.test.ts`). Below 5 ms a row is timer and
  scheduler noise.
- The comment prints a **noise floor**: the largest spread between the two base runs (identical
  code) over the rows above 5 ms. A flagged row near that figure is noise; one far above it is worth
  a local look.
- The job is informational and always exits 0. The deterministic gate for work done is
  `test/work-counts.test.ts` (counts, never time).
- Each side runs its own `bench/run.ts`; a PR that changes the generator or the harness moves every
  row, and a row only one side has is shown without a ratio ("removed" when only the base has it).
- Rows are grouped by stage name: pipeline stages, lint (its own class), other analysis.

Locally, `npm run bench` prints one run; for a before/after take back-to-back runs on one idle
machine in one session and read ratios, never absolutes across sessions or hosts.

Where the time goes: on the wall-heavy plans the hotspot is the joinery pass
(`joinWalls`, ADR 0018); `src/geometry/union.ts` is a test oracle and is not on the compile
path. `lint` on ROOM_HEAVY is no longer dominated by vocabulary matching: the label is split
once per classification and the numeric suffix is read by character code
(`src/vocabulary.ts`), which took that row to a small fraction of what it was. Profile again
before naming a hotspot there.

## Time per unit of work

Run `node --import tsx scripts/time-per-step.mjs` on an idle machine. It rotates three sizes
of each plan family and compares median time per unit within each stage. Resolution uses
evaluation steps. On the resolved plan, `compile()` uses estimated drawing units, and
`describe()` and `lint()` each use their own analysis steps. The script lists missing counts
separately. It prints ratios to stdout and flags large/small ratios above 3× on stderr.
Flags are leads for investigation and do not change the exit status.

## Methodology (fixed 2026-07)

The pipeline stages memoize (lex by content hash, parse by source hash, resolve
by AST identity), and the original harness timed repeated calls against the
**same** source/AST — so the parse and resolve rows measured cache lookups
(~0.08 ms), not work. Each timed closure now clears the stage caches it would
otherwise hit; `lint`/`describe` deliberately run against warm parse/resolve
caches so their rows isolate the analysis work itself. The generated BALANCED
plan also carried 100 furniture parse errors (a stale `id=` slot), which made
its lint/describe rows measure an early bail-out; the generator is fixed.
Baselines from before this fix are **not comparable**; nor are those from before the
generator moved to a grid layout (below).

## Generated layout (what the plans look like)

`bench/gen.ts` lays each element class out as a ⌈√n⌉-column grid, the classes stacked
as bands, so a ~1000-element plan is roughly square and on the order of 100 m across.
It used to lay every class out along a line (`x = i·1000`): ROOM_HEAVY was ~1 km long and
the other two plans 300 to 400 m. Without a sheet the renderer sizes the room font from the
drawing's reference dimension (`src/scene-build.ts`, `roomFont = refDim·0.03`), so room
fonts were 9 to 30 m on 800 mm rooms in every case and every label relocated: the
`toScene` rows measured label placement, not wall lowering. On the old layout
`relocateLabels` was about 58 % of BALANCED and about 97 % of ROOM_HEAVY `toScene`
(inspector profile). Element counts per case are unchanged.

A grid alone was not enough: the font is still a fixed fraction of the drawing, so 300 or
1000 rooms on one unsheeted drawing cannot hold their labels. Every generated plan
therefore declares `paper A0 landscape` (no `scale`; the sheet auto-fits one), which sizes
labels from the paper. With 3000 mm rooms and a font of a few hundred plan millimetres no
label relocates, and label placement is negligible in every case; an inspector profile of
BALANCED shows `joinWalls` at over 90 % of the run. ROOM_HEAVY `toScene` dropped by more
than an order of magnitude.

The lint and describe workload changed shape as well, not only the geometry: 3000 mm rooms
no longer raise `W_ROOM_TOO_SMALL` (300, 1000 and 4 warnings per plan before), so the
lint rows now measure a different diagnostic set.

Do not compare anything measured before this layout change with anything after it.

## Earlier findings (historical)

Profiling the two `resolve` hotspots with skewed plans:

| Plan | Stresses | resolve (median) |
|------|----------|------------------|
| `ROOM_HEAVY` (1000 rooms) | O(R²) room-overlap check | ~4 ms |
| `OPENING_HEAVY` (400 walls × 600 openings) | per-opening host-segment scan | ~15 ms |

- **The O(R²) room-overlap check is *not* a bottleneck** — 1000 rooms (≈500k
  pair iterations) costs ~4 ms. Left as-is (no premature optimization).
- **The per-opening host-segment scan dominated** `resolve`. Each opening
  previously scanned every wall **twice** — once in `isOnWall` (off-wall warning)
  and again in `hostSegment` (hosting) — each call recomputing
  `distPointToSegment` per segment.

## Optimization applied (determinism-safe)

`hostInfoForWalls()` (`src/geometry.ts`) fuses those two scans into **one pass**
that evaluates `distPointToSegment` once per segment and returns both the nearest
segment and the on-wall flag. `resolve` calls it through a one-entry memo so the
back-to-back `isOnWall` + `hostSegment` calls for the same opening share a single
scan.

This is **byte-identical** to the original: the nearest uses the same first-wins
`dist < best` rule; `onWall` is an order-independent OR of the per-wall tolerance
test. Guarded by:

- the golden-SVG snapshot tests (output unchanged), and
- `test/geometry-hostinfo.test.ts` — a fast-check property asserting the fused
  helper equals `hostSegmentForWalls` + `isOnSomeWall` over 500 random inputs.

Measured effect: `resolve` −31% on the balanced plan, −21% on the opening-heavy
plan; full `compile()` of 1000 elements ~28 ms.

## Spatial grid index (T3.7)

The fused scan was still `O(openings × wallSegments)`, and room overlap `O(R²)`.
Both are now backed by a uniform-grid bucket index (`src/geometry/grid-index.ts`):

- **Room overlap** buckets each room's box and tests only rooms sharing a cell.
  Two rooms overlap ⟹ their boxes intersect ⟹ they share a cell, so the same
  overlaps are found; warnings are sorted into `(a,b)` order so the diagnostics
  stay byte-identical to the former double loop.
- **Host lookup** (`WallGrid`, `src/geometry.ts`) buckets wall segments and, for
  each opening, queries an expanding box. A box of half-size `r` is guaranteed to
  contain every segment within distance `r`, so the box grows until it provably
  holds both the nearest segment (`r ≥ bestDist`) and the on-wall tolerance band
  (`r ≥ maxTol`); a final pass scans the gathered segments in global index order
  with the same first-wins `dist < best` rule.

This is **provably byte-identical** to the brute-force scan — pinned by
`test/geometry-hostinfo.test.ts` (`WallGrid` ≡ `hostInfoForWalls`, 600 random
inputs incl. far points + refs) and `test/grid-index.test.ts` (grid room-overlap
≡ the O(n²) loop, 300 random room sets), plus the golden snapshots.

Measured effect (median `resolve`, ~1000-element skewed plans): `ROOM_HEAVY`
~4 ms → ~2 ms; `OPENING_HEAVY` ~15 ms → ~8.5 ms. The remaining `OPENING_HEAVY`
cost is now dominated by `render` (opening cuts), not hosting.
