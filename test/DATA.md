# Test data directories

Every directory under `test/` that holds data (plans, images, snapshots, tables) rather than test code. A
folder with a README keeps its source, regeneration and readers there; the others are described here.
`test/data-manifest.test.ts` fails when a data directory exists that this file does not list, or a listed
one is gone.

**The rule.** A data directory is a direct child of `test/` other than `helpers/` and `setup/`, the two
folders that hold support code. Test files (`*.test.ts`) live at the top of `test/`, never in a data
directory. A directory name starting with `.` or named `node_modules` is not counted.

A row's README cell links the folder's `README.md` when it has one (the guard requires the link) and is
`—` otherwise. A reader is a file that names the folder's path, relative to `test/` unless it starts with
`scripts/`, `packages/` or `.github/`; the guard checks each listed reader exists and names the folder in a line of code (a path such as `test/<dir>/`, `"<dir>"` in a `join`, or `"<dir>"` alone, not a comment). A `__snapshots__/` reader is a test with a `<test>.snap` file there, which vitest finds without a path. The
list is a sample, not the whole set: `rg -l "<folder>" test scripts` finds every reader.

| Directory | Purpose | README | Read by |
|---|---|---|---|
| `__ascii__/` | Expected ASCII renderings of two examples | — | `ascii.test.ts` |
| `__goldens__/` | PNG goldens of the example plans (visual and schedule tests) | — | `visual.test.ts`, `schedule.test.ts` |
| `__snapshots__/` | Vitest snapshot files, one per snapshotting test | — | `accessible-svg.test.ts`, `annotate.test.ts`, `error-svg.test.ts`, `iso-snapshot.test.ts`, `scene.test.ts`, `snapshot.test.ts` |
| `callout-fixtures/` | A plan with thickness call-outs for the net-area oracles | — | `dim-thickness-callout.test.ts`, `net-area.test.ts` |
| `check-set/` | The public check set: plan pairs, each judged on one lint code | [README](check-set/README.md) | `check-set.test.ts`, `lint-report.test.ts` |
| `claims/` | A small plan for each limit `docs/passed-check.md` states, with the result it must keep giving | — | `claims.test.ts` |
| `community-canary/` | Fixture lock for the nightly community-package canary | [README](community-canary/README.md) | `scripts/community-canary.mjs` |
| `corpus-digests/` | The digests several byte-identity laws read, a row per plan (`docs/testing.md` § 3) | — | `corpus-digests.test.ts`, `terrain-byte-identity.test.ts` |
| `defect-corpus/` | Plans with one verified defect each, plus clean twins | [README](defect-corpus/README.md) | `defect-corpus.test.ts` |
| `finish-fixtures/` | A plan before `finish`, for the finish and annotation tests | — | `finish-furnish.test.ts`, `annotation-dim-lines.test.ts` |
| `fixtures/` | General-purpose plans and schemas shared by many tests | — | `axes.test.ts` |
| `floor-unassigned/` | Plans for the `W_FLOOR_UNASSIGNED` rule and its oracle | — | `lint-floor-unassigned-standable.test.ts`, `room-arc-edges.test.ts` |
| `keep-corpus/` | Plans for the `keep` statement and its byte-identity law | [README](keep-corpus/README.md) | `helpers/keep-harness.ts`, `plan-json-dropped.test.ts` |
| `main-entrance-fixtures/` | Plans that decide the main entrance door | [README](main-entrance-fixtures/README.md) | `main-entrance.test.ts`, `level-aware.test.ts` |
| `plans/` | First-contact, repro and 3D stress plans read as frozen input | [README](plans/README.md) | `main-entrance.test.ts`, `impact.test.ts` |
| `recovery-corpus/` | Plans with broken syntax for parser recovery and vocabulary oracles | — | `parser-recovery-metric.test.ts`, `lint-provenance.test.ts` |
| `resolve-order/` | Plans whose relational statements resolve in a pinned order | — | `resolve-order-byte-identity.test.ts` |
| `review-sheet/` | Plans for the preview review sheet and `suggest` | — | `cli-preview-review.test.ts`, `suggest.test.ts` |
| `silent-accepts/` | Inputs the compiler once accepted silently, with clean twins | — | `silent-accepts.test.ts`, `furniture-lint.test.ts` |
| `site-fixtures/` | A site plan (street, parking) | — | `site-parking-fixture.test.ts` |
| `stair-end-fixtures/` | A stair that ends on winders, from the measured house of issue #532 | — | `block-stair-end-winders.test.ts` |
| `stair-facts-fixtures/` | A winder-stair plan read by the stair, datum and site tests | — | `describe-stairs.test.ts`, `site-datum.test.ts` |
| `tables/` | Typed plan builders and JSON tables shared by tests | — | `arc-openings.test.ts`, `block-stair-byte-identity.test.ts` |
| `taste-corpus/` | Plan pairs for the taste separation law | [README](taste-corpus/README.md) | `taste.test.ts`, `helpers/taste-sources.ts` |
| `terrain-fixtures/` | A sloped-site plan for the terrain tests | — | `terrain.test.ts`, `step-budget.test.ts` |
| `title-block/` | A title block with long rows | — | `title-block-rows.test.ts` |
| `walls-from-rooms/` | Plans written as rooms, with walls derived | — | `walls-from-rooms.test.ts`, `plan-json.test.ts` |
