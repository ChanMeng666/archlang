# Commands & CI

`package.json` is the script list. This file holds what the names don't say.

## Non-obvious scripts

- `npm run check:quick` (`scripts/check-quick.mjs`) is the local pre-push check: Biome on the
  changed files, the typecheck they need, `check:drift` (skipped when only tests changed) and the
  nearest tests by import distance, capped at `--max` (20) with the cut printed. The base is the merge
  base with `origin/main` (`--base`); `--list` prints the plan. What runs where: AGENTS.md § How to work.
  One child process at a time, each step timed. `--max` caps the branch's own changed test files, the
  directory-scanning guards and the import-distance tests together. Beyond it, each under its own cap, it adds
  what the import graph ranks too far away: the source-tree scanners a changed `src/`, `scripts/`, `eval/`,
  `test/` or `.claude/` file wakes (tests in `test/` that list that folder and read every file; at most 30 files:
  every one under 1 recorded second, then the others within 55, the ones scanning the fewest trees first,
  then the cheapest), the tests named after a changed module (at most 5 files and 35 recorded seconds), the three text guards
  CI failed on in #848, each only on its own inputs (`lint-fix-texts` on the error catalogue,
  `src/fix-producers.ts` or a `src/` module whose source has a `message:`/`fix:`/`hint:`/`hints:`
  property outside a comment line or whose first doc comment mentions "message" or "hint", if it is
  inside that test's transitive import closure; `opaque-literal-guard` on
  `.gitleaksignore`, a path it names, the IndexNow key or the catalogue; `docs-flags` on a page that
  test reads, deleted too; both on a module they import. The guard-read and fix-text triggers are
  derived from the files' text; the catalogue, fix-producers, IndexNow and `.gitleaksignore` triggers
  are named paths) and, for a `src/`
  change, the cheapest tests that pin their output over the examples corpus within `--pins` (default
  30) recorded seconds. Selection is `scripts/gate-select.mjs`. It still cannot see a guard
  that scans a directory in a way no rule above reads, and the expensive corpus pins (`keep-byte-identity`,
  `rendered-theme`) and `typecheck:all` are CI's, which is why a quick pass is never merge evidence.
- `check:drift` reads `git ls-files`, so a new file is invisible to `module-map` and `test-index` until it
  is `git add`ed (the gate says so), and CI checks the merge with `main`: a branch behind `main` can go
  red on `module-map` (line and importer counts cover the whole tree) with a green local drift.
- `npm run check` = `typecheck` + `lint` + `check:test-wiring` + `npm test`, and it is the owner's release
  gate only: ci.yml runs its parts (typecheck, `lint:ci`, `check:drift`, the vitest shards, `check:test-wiring`),
  never the script. Its `typecheck` covers `src/` only; CI runs `npm run typecheck:all`, which adds `test/`,
  `eval/`, `dataset/`, `scripts/`, `bench/` and every workspace, and needs `dist/` (from `npm run build`):
  without it the playground resolves the bare `archlang` specifier to the wrong package and reports dozens
  of spurious "no exported member" errors.
- CI runs `npm run check:drift`, separate from `check` (`check:quick` runs it too). `gen:all` orders `gen:spec`
  before `gen:llms` before `gen:cli` (the CLI reference states the bundle size `gen:llms`
  measures). Run `gen:example-svgs` after any rendering change.
- CI runs the vitest include list in `vitest.config.ts` — `test/`, `playground/test/`, `packages/*/test/`,
  `editors/vscode/test/` — in shards, `--shard=N/7` on Node 22 and `N/5` on Node 18, Node 20 and Windows.
  No `ci.yml` job runs the whole suite; CI's nightly `full-matrix` and the release's `prepublishOnly` do,
  unsharded. `check:test-wiring` fails on a test outside it.
- `*:build:only` scripts skip the core rebuild; `npm run build` must have run.
- `npm run size:embed` (`scripts/embed-path-size.mjs`) builds as CI's `e2e-playground-chromium` job does (`npm run build`,
  then `playground:build:only`; heavy, take the heavy lock) and prints the playground's embed path, each
  chunk's gzip bytes, the total, `embedPathBudget` and the headroom, then the same for the compiler path
  (`compilerPathBudget`) and the first use's path (`firstUsePathBudget`); exit 1 over any. `--no-build`
  measures the existing `playground/dist/`, `--json` prints one object. Its walk and sizes are
  `playground/scripts/chunk-walk.mjs`, the functions the startup-chunks gate (`playground/e2e/preview3d.spec.ts`)
  calls, so its totals are that gate's on the same build.
- `npm run sync:main` (`scripts/sync-main.mjs`) merges `origin/main` into the current PR branch: generated
  artifacts (whole-file ones on both sides) take `main`'s side and are regenerated (`--no-gen` skips
  `gen:all`), `CHANGELOG.md` is union-merged and must keep the branch's lines under `[Unreleased]`. Any
  other conflict stops with exit 2 for an agent, who resolves, `git add`s, and runs `-- --continue` (which
  keeps `--push` and `--changelog-exempt`). That includes a file its generator writes only in part
  (`partial` in `scripts/generators.ts`) and a `CHANGELOG.md` entry both sides edited. It commits with git's
  merge message, prints the re-review focus for the red team (files both sides changed, conflicts
  resolved by hand, code `main` changed one import away from a PR file, export declarations `main` added
  or removed and exports whose body it changed; generated artifacts, `CHANGELOG.md` and low-tier paths
  left out) and the new head's full SHA, then pushes only with `--push`; `--json` prints the same as one
  object. The focus says where to look first, never that the review can be skipped.
- `npm run train` (`scripts/merge-train.mjs`) builds, lands (`--land <pr> [--wait]`) and abandons
  (`--abandon <pr>`) a merge train: § Merging a PR, step 2. Its pure parts reuse `sync:main`'s exports;
  every `git` and `gh` call passes `forbidden()` first. It refuses a push whose destination names `main`
  in any spelling, a force or bulk push (`--force*`, a short-flag bundle holding `f`, a `+refspec`,
  `--mirror`, `--all`, `--prune`, `--tags`), `gh --admin` and `--auto`, a `gh pr merge` other than a
  plain `--merge` (no squash, rebase or `--delete-branch`), and a `gh api` call that is not a GET.
- `e2e:playground` / `e2e:docs` run Playwright against the BUILT site. `E2E_BASE_URL=<origin>` drops
  the preview server and drives that origin instead (nightly uses it with `--grep @prod`).
- `eval:ci` is the offline authorability gate: it scores the committed goldens (rewriting the
  tracked `eval/results.md`), compares each with `eval/judge-fixture.json` and exits 1 only on a
  regression against it (a golden recorded as passing that now fails, or a moved
  `physicalWarnings`/`lintWarnings` count). It never requires every golden to pass; its last line
  says how many are recorded as failing and under which decision (`fixtureVerdict`, `eval/run.ts`).
  `eval:fidelity` is a separate, judge-free corpus whose numbers are never compared with it;
  `eval:live` is paid and owner-only, and so is `eval:fidelity-live` (its live path; product-roadmap
  RM-D46), whose numbers are compared with neither. `npm run dataset:model-authoring -- submit` (the
  dataset's model-authoring config; product-roadmap RM-D47) is paid and owner-only too; its `plan`,
  `collect` and `build` phases spend nothing (`collect` only downloads what was paid for).
- `npm run digest:preview` (`scripts/digest-preview.ts`, card TR12) is optional; `check:quick` stays the
  local gate (AGENTS.md) and CI is the merge evidence. It runs the 64-hex digest pins of the tests under
  `test/` without vitest: every test file whose reach (its local imports, transitively, and the JSON
  tables they name) holds a 64-hex literal, loaded under a vitest stand-in
  (`scripts/digest-preview/vitest-shim.ts`), one file at a time. It lists each moved row (file, test,
  pinned hex, new hex) and exits 1 on one, or on any other failure (two measured digests that differ
  are labelled a failed law); zero work (an `--only` matching nothing, a file with no test, an async
  `describe` body, a file it cannot load) exits 2. Not covered: laws pinned by a vitest snapshot, which
  it names, and tests outside `test/`. Measured on this laptop: 8.7 minutes in one process (one run), 4.6–6.0
  with `--jobs 2` (eight runs); `--jobs <n>` splits the files by recorded seconds, `--only <part>` narrows them,
  `--list` prints them. `check:quick` runs it only with `--digests`; without it, a `src/` change prints
  the line naming it.
- `npm run digest:engines` (ADVISORY, always exits 0, last line `status=` clean, diverged, incomplete or
  baseline-stale) measures cross-engine determinism: the built `dist/` is run in Playwright chromium,
  firefox and webkit over examples, fixtures, recovery and eval plans plus transcendental probes, and
  each engine's `test/helpers/byte-identity-payload.ts` digest is compared with Node's and the pinned
  `while-byte-identity` baseline; a mismatch names the first differing payload part. It compares the
  agent-facing OUTPUT bytes (SVG, `describe()`, `lint()`, diagnostics, after 2-dp rounding), not
  transcendental agreement: a 1-ulp `Math.cos` difference is invisible by design, and `hypot` is
  caught only where it feeds an exact comparison. It measures, it fixes nothing. Set `PLAYWRIGHT_BROWSERS_PATH` to keep the browsers off the default cache.
- `gen:plugin` (in `gen:all`, drift-gated) writes the Claude Code plugin's manifest (`version`, the hosted MCP server) and the skill copies in `plugins/archlang/` and `plugins/archlang-cursor/`. Edit `skills/` (the umbrella `skills/archlang/` included), never the copies.
- `gen:agent-manifests` (in `gen:all`, drift-gated) writes the other hosts' files: `plugins/archlang/plugin.json` and `mcp.json` (hosted server), the Cursor plugin in `plugins/archlang-cursor/` (`.cursor-plugin/plugin.json`, `mcp.json` with the local server, `rules/archlang.mdc`), the root `.cursor-plugin/marketplace.json`, `integrations/copilot/*` and the root `gemini-extension.json` (the core's version: rerun after a bump). `plugins/archlang/` holds only Markdown, text, JSON and PNG and starts no local server: Anthropic's directory refuses anything else from an unverified publisher. Details: `docs/integrations.md`.
- `build:mcpb` rebuilds the core, then writes both `.mcpb` bundles to the gitignored `dist-mcpb/`;
  `prove:mcpb` unpacks one outside the repo and drives it over stdio. Neither runs in `ci.yml`: only
  `release.yml` runs them, last and best-effort, so a broken bundle shows as a yellow step on a
  green release.
- `build:openai-plugin` writes the OpenAI directory ZIP to the gitignored `dist-openai/` from the
  generated `plugins/archlang/` (adds the version, pins the skills' CLI; its `mcp.json` is already the
  hosted server) and checks what it wrote; `prove:openai-plugin` re-checks a ZIP. `--plugin-version=<v>`
  moves the listing's version and leaves the pin on the core. Neither is in CI; an agent may upload
  the draft, and the owner submits and publishes (`docs/integrations.md`).
- `gen:doors` writes the "Try it" blocks from `site-shared/doors.json` into `README.md`,
  `packages/mcp/README.md`, `editors/vscode/README.md` and `llms.txt` (in `gen:all` and the drift
  gate). Edit the JSON, never a block.
- `sync:showcase` reads a checkout of the archlang-showcase repository (`ARCHLANG_SHOWCASE_DIR`,
  default the sibling `../archlang-showcase`) into `docs/showcase.json` and the pictures in
  `docs-site/public/showcase/`, then renders `docs/showcase.md`. CI has no checkout, so only the
  render (`gen:showcase`) is in `gen:all` and the drift gate; `test/showcase-sync.test.ts` holds the
  pictures and links to the manifest's digests. Re-run it after a showcase plan changes.
- `gen:font-cjk` needs Python + fonttools + network and sits outside the drift gate.
- `gen:3d-assets` (`packages/archlang-3d/scripts/gen-3d-assets.ts`) writes the 3D preview's posters,
  replay MP4s, GLBs and `manifest.json` into `docs-site/public/3d/`. It needs Chromium and ffmpeg
  (`archlang3d doctor`), so it sits outside `gen:all` and the drift gate; its freshness check
  (`-- --check`) runs in CI's `3D package suite pass` job (`e2e/assets.e2e.ts`). Re-run it after a change to a
  listed plan or to the package's version, mesh or viewer.
- `npm run dev` is `tsup --watch`, not a web server (`playground:dev` / `docs:dev` are the sites).

## CI

`ci.yml` (push to `main`, PRs and the merge queue's `merge_group`), all gating except `bench`; the jobs behind the
`Node 22` check are not required by name, the `Node 22` aggregator gates on them. `main` is protected: its
required checks are the ten names `Node 18`, `Node 20`, `Node 22`, `Workspace builds`, `Windows (tests + drift)`, the two E2E legs, `3D package (check:3d)` and CodeQL's two `Analyze` legs (strict: a PR must contain `main`'s tip; no reviews), and repository
auto-merge is on. A new push to a PR cancels that PR's running CI (`concurrency`, per PR number); each
push to `main` runs in a group of its own and is never cancelled.

**Merged-result CI (`merge_group`).** Every workflow that produces a required check (`ci.yml`, `codeql.yml`)
also triggers on `merge_group`; a required check that did not would block the queue forever. Under it
`changes` classifies nothing (`code=true`), so every leg runs in full, Node 18, Node 20 and Windows
included (the queue is the last gate: `changes` sets `full_leg` on every `merge_group`); `changelog`
runs and `Node 22` expects it to succeed. The queue's checkout is the merge commit on `main` (or on
the PR queued ahead), so `HEAD^1` is still the base. There is no `pull_request` payload: the PR number
is parsed from `merge_group.head_ref` (`gh-readonly-queue/main/pr-<n>-<sha>`) and `changelog-exempt` is
read live from the PR, so the label must be on the PR when it enters the queue. `bench` and the PR
comment stay PR-only; `deploy.yml` and `main-red.yml` act on `push` runs only. `plugin-validate.yml`
and `arch-render-selftest.yml` are not required and do not run in the queue.

**Not available here:** a merge queue needs an organization-owned repo; on this user-owned repo
the API rejects a `merge_queue` ruleset (HTTP 422). The protection in force is branch
protection's `strict` required status checks ("require branches to be up to date before merging")
plus the repo setting "always suggest updating branches": a PR behind `main` cannot merge until its
branch includes `main`'s tip and the checks have re-run on that tree. The `merge_group` triggers stay
so the workflows are queue-ready if the repo ever moves to an organization.

**Record-only PRs.** The `changes` job sets `code=false` when every changed path is a record: the
negated globs in its `dorny/paths-filter` step (Markdown under `docs/plans/`, `docs/agents/`, a few
unpublished `docs/*.md`, `.claude/**/*.md`, `AGENTS.md`, `CLAUDE.md`, `CHANGELOG.md`, `editors/vscode/CHANGELOG.md`; never a published
page, an ADR, the README, `spec.llm.md`, a skill, or a non-Markdown file under `docs/plans/`). Then
every gating job still reports its check, green, with its steps skipped, and Node 22 runs the docs
leg instead: `check:drift`, `check:test-wiring`, the suites that read a record (`docs-*`, the seven
that compile every `arch` fence of every Markdown page, `npm-tarball`) and `docs:build`. An unproven
push to `main`, a failed `changes` job or any other path runs everything. A suite that starts reading a record
joins the docs leg's list in `ci.yml`, or the record leaves the filter.

**Code PRs.** Node 18, Node 20 and Windows report green with a job-summary line and run nothing: they
run on every push to `main`, on train PRs, in the merge queue and in nightly's `full-matrix`. Each is an aggregator
on ubuntu over its own five-shard job (`Node 18 tests 1/5` to `5/5`, the same for Node 20,
`Windows tests 1/5` to `5/5`), which on an ordinary PR (and on a proven push) is skipped at job level,
so no runner starts; on any other event it requires the shards' `success`. The last shard also runs the
leg's non-test checks (typecheck, `lint:ci`, `check:drift`, `eval:ci` on Linux; `check:drift` on
Windows). Node 22 runs: `Node 22` is an aggregator over `Node 22 checks` and the shards `Node 22 tests
1/7` to `7/7`, and fails if one of them failed, was cancelled, or was skipped when `changes` did not
call the PR a record. An unproven push to `main` runs every leg, each suite split across its shards.
A failed `changes` job runs every leg on a PR too.

**Concurrency.** The account is GitHub Pro: 40 concurrent jobs. The peak, counted as every job with
work running at once a few seconds after `changes`: a train PR run about 38 (34 `ci.yml` leaves,
`changelog`, `plugin-validate` and CodeQL's two `Analyze` legs); an unproven push about 36 (no `changelog`, no
`bench`); an ordinary code PR about 26 (19 leaves, `changelog`, and the `Node 18`, `Node 20` and
`Windows (tests + drift)` aggregators, which start at once there because their shards are skipped,
plus the three other workflows' jobs). A train run and an ordinary PR run together exceed 40, so
some jobs queue; `npm run sync:main -- --push` and every new PR push start a run.

**Train PRs and the proven push.** A PR whose head branch starts `train/` in this repository (a
fork's `train/x` is an ordinary PR) runs Node 18, Node 20 and Windows in full when `changes` calls
it code (`full_leg`); a records-only one stays records-only. On a push to `main` only, `changes` runs
`scripts/ci-proven.mjs` (its header lists the conditions). In short, the push is proven when its
commit M is a two-parent merge pushed over M^1, tree(M) = tree(M^2), M^1 is an ancestor of M^2, and
a successful `pull_request` run of `ci.yml` for a `train/` branch at M^2, updated within 24 h, whose
PR into `main` merged as M, ran every job of a full run (`FULL_RUN_JOBS`, no job ran a
"nothing to run on this leg" step; only `Benchmark` may have any conclusion; `test/ci-proven.test.ts`
pins both lists and the step guards to `ci.yml`). A proven run skips every leaf job's work, its
aggregators require the skips, and every required name reports green with a job-summary line naming
the proving run; it concludes `success`, so `deploy.yml` and `main-red.yml` act as on any push. Any
error or doubt runs the push in full; an ordinary PR's merge fails the `train/` and full-run
conditions. `codeql.yml` is never short-circuited. `node scripts/ci-proven.mjs --run <run id>` says
read-only whether a train PR's run would prove its merge.

**Playground E2E** is an aggregator too (`Playground E2E (Playwright)`), over three Chromium shards
(`Playground E2E chromium 1/3` to `3/3`) and one job for the `@engines` specs in Firefox and WebKit
(`Playground E2E engines`). Each has its own `Flaky tests` step and its own report artifact on
failure (`playwright-report-chromium-<n>`, `playwright-report-engines`); the aggregator requires
`success` of both, which a record-only PR gives with every step skipped. The Chromium shards and the
three `Docs site E2E` shards run explicit spec lists (`matrix.include` `specs` in `ci.yml`), balanced
by each spec's measured seconds, not Playwright's `--shard`, which splits by test count in file order;
`test/e2e-shards.test.ts` fails unless each site's lists name every spec in its `e2e/` exactly once.
Rebalance from a run's log (the list reporter prints each test's time) when a shard drifts.

**Shard balance.** `test/sequencer.ts` splits the shards by the seconds per file in `test/.durations.json`, each file's whole cost in its worker with import and collect included (`test/durations-reporter.ts`; a JSON report's span is test time only), plus `FILE_OVERHEAD_S` (2) per file; the files the table lacks follow, in path order, each at the table's median onto the then-lightest shard, so adding one never moves a recorded file (`test/sequencer.test.ts`); within a shard the longest recorded file starts first (vitest's default starts the largest source file first, which left a small slow file running alone at the end). Each `Node 22 tests` shard uploads its files' map as `test-durations-<n>`, and nightly's `full-matrix` job (the `Test ubuntu-latest / Node 22` leg) the whole suite's as `test-durations`. Refresh as the median of three runs: `gh run download <run id> -p 'test-durations-*' -D <dir>` for each, then `node scripts/gen-test-durations.mjs -o test/.durations.json --median <dir1> <dir2> <dir3>` (rows for files in the runs are replaced, rows for deleted files dropped; `test/.durations.README.md`). Refresh when the same shard index is the slowest in three runs of the same table, or about once a month. One run's spread is not a trigger: a runner can be about 1.3× faster or slower than another, and every file it runs moves with it. `check:quick`'s test budgets (`scripts/gate-select.mjs`) read the same seconds and are pinned against a table 1.3× costlier (`test/gate-select.test.ts`).

**A break on a main-only leg appears after the merge** of an ordinary PR (a train PR's run shows it
before), and nothing blocks on it. It is seen in three
places: the red push run on `main`, with GitHub's failed-run notification to whoever merged;
nightly's `report`, which lists a failed `full-matrix` job in the pinned issue, by the next 03:00 UTC;
and `.claude/commands/release-check.md` item 5, which refuses a release on either. Both alarms label their issue
`ci-red` and comment on every red run, so `gh issue list -l ci-red` is the first thing a session
checks; a green run closes the issue with a comment.

What each job runs. The poles: of a PR code run, `3D package frame-budget pass` and a Node 22 shard;
of a full run, the Windows and Node 18 shards. Wall-clock readings and their runs live in
`docs/plans/ci-throughput-research.md` § 12.2, not here.

| Job (CI's check name) | Runs |
|---|---|
| `changes` (Changed paths) | classifies the PR's paths, marks a train PR (`full_leg`), and on a push to `main` decides `proven` (`scripts/ci-proven.mjs`); not a required check |
| `node-18-tests`, `node-20-tests` (Node 18 tests 1/5 … 5/5, Node 20 tests 1/5 … 5/5) | unproven push, merge queue and train PRs (job-level skip on other PRs and a proven push): `vitest run --shard=N/5`; shard 5 first runs typecheck, `lint:ci`, `check:drift` and, after the tests, `eval:ci` |
| `build` (Node 18, Node 20) | aggregator over its version's shard job: green with a job-summary line on an ordinary PR, requires the shards' skip on a proven push, else their `success` |
| `node-22-checks` (Node 22 checks) | typecheck, `lint:ci`, `check:drift`, `eval:ci` |
| `node-22-tests` (Node 22 tests 1/7 … 7/7) | `vitest run --shard=N/7` |
| `changelog` (CHANGELOG under [Unreleased]) | PR and merge queue, record-only PRs too: `scripts/check-changelog-unreleased.mjs HEAD^1` (every added CHANGELOG line under `[Unreleased]` or under the `## [x.y.z]` heading a release PR adds, no released line deleted). A deliberate edit of released history carries the PR label `changelog-exempt` (then `--exempt`: reported, not refused); label, then re-run the job. Not a required check; `node-22` requires its success (on a PR and in the queue) |
| `node-22` (Node 22) | gates on `node-22-checks`, `node-22-tests` and, on a PR or in the queue, `changelog`; on a record-only PR, runs the docs leg |
| `builds` (Workspace builds) | `build`, `typecheck:all`, all five workspace builds (docs, playground, MCP shim, hosted MCP Worker, VS Code), MCP `check-dist-resources.mjs`, VS Code bundle tests, `check:test-wiring`, `check:dxf` with ezdxf in a virtualenv, wheels only, never its local-only render, ODA or AutoCAD readers, whose licences are not cleared for CI (each only here) |
| `windows-tests` (Windows tests 1/5 … 5/5) | unproven push, merge queue and train PRs (job-level skip on other PRs and a proven push), on windows-latest: `vitest run --shard=N/5` at the runner's default line endings, shard 5 then `check:drift` (no `eval:ci`) |
| `windows` (Windows (tests + drift)) | aggregator over `windows-tests`, on ubuntu: green with a job-summary line on an ordinary PR, requires the shards' skip on a proven push, else their `success` |
| `e2e-playground-chromium` (Playground E2E chromium 1/3 … 3/3) | every playground spec in Chromium, three explicit spec lists balanced by measured seconds, then `Flaky tests` |
| `e2e-playground-engines` (Playground E2E engines) | the `@engines` specs in Firefox and WebKit, then `Flaky tests` |
| `e2e-playground` (Playground E2E (Playwright)) | aggregator: requires `success` of both jobs above |
| `e2e-docs-shard` (Docs site E2E 1/3 … 3/3) | Playwright against the built docs site, three explicit spec lists balanced by measured seconds, then `Flaky tests`; report artifact `playwright-report-docs-<n>` on failure |
| `e2e-docs` (Docs site E2E (Playwright)) | aggregator: requires `success` of the three shards |
| `check-3d-pass` (3D package suite pass, 3D package frame-budget pass) | `npm run check:3d`'s two vitest passes, one job each (`npm -w packages/archlang-3d run e2e -- --pass=<suite\|frame-budget>`) on Linux: `packages/archlang-3d`'s heavy tests (GLB through glTF-Validator, determinism over the corpus, CLI exit codes, the tarball through `npm pack`, the replay in Playwright's Chromium on SwiftShader with ffmpeg, the key-frame pixel baseline pinned to this job's Chromium); browsers in `PLAYWRIGHT_BROWSERS_PATH`, cached by the `playwright-core` version |
| `check-3d` (3D package (check:3d)) | aggregator: requires `success` of both passes; required |
| `bench` | informational PR-head vs merge-base timings, two runs each (order B H H B), ratios and a noise floor in the job summary (+ a PR comment on same-repo PRs); never gates (the gate is `test/work-counts.test.ts`): `continue-on-error`, and a benchmark that produced no table says so in the summary instead of failing; skipped on a record-only PR |

Coverage is not in `ci.yml`: nightly's `coverage` job runs `test:coverage` (report-only). The E2E legs
vary most: their "Install Chromium system deps only" step runs on every run (it installs fonts the
runner image lacks, which the specs' layout depends on), and its time, from seconds to well over ten
minutes, follows the apt mirror. Every apt install in `ci.yml` and `nightly.yml` sits between the
`apt-debs` restore and save steps (`.github/actions/apt-debs`): the cached debs pre-fill apt's archive
directory, so a hit reads `Need to get 0 B/… of archives`. A key names the package set, the runner
image version, the Playwright version and a hash of the install commands; a run whose restored debs
were incomplete saves a newer entry (`…_run<run id>-<attempt>`), which the next restore takes.
`apt-cache-warm.yml` (daily, on dispatch, and on a `main` push that changes it, the action, `ci.yml`,
`nightly.yml` or the lockfile) keeps those caches on `main`'s scope, since a PR's own cache is
readable only by that PR. To reset a set (also the only remedy for a corrupt deb of the right size),
delete its entries and let the next run refill them:
`gh cache list --key apt-debs-<set>- --json key -q '.[].key' | xargs -n1 gh cache delete`.
Options and status: `docs/plans/ci-throughput.md`.

### Merging a PR

Code PRs land by merge train (`npm run train`, `scripts/merge-train.mjs`): one full CI run for several
reviewed PRs, instead of one sync, one CI run and one re-review per PR. An ordinary PR's run is the
first run of Node 18, Node 20 and Windows only in the `push` run on `main` (§ CI); a train PR's run
runs them before the merge when `changes` calls the change code (a records-only train does not run them).
Before merging anything into `main` (a train or a direct merge), check for an open `train/*` PR
(`gh pr list --search "head:train/"`) and do not move `main` under it: one train at a time across sessions.
Never name an ordinary same-repo branch `train/…`: it runs the full matrix when the change is code
and cannot board a train.

0. Tier the change by what it touches, not who wrote it: `node scripts/risk-tier.mjs` (highest path
   wins; renames count both paths; a path no rule names is medium). **Low** (internal prose:
   `docs/plans`, `docs/agents` except `commands.md` and `iron-laws.md`, `.claude` rules/commands/agents,
   contributor docs): merge once CI is green. **Medium** (code, tests, examples, tooling, published and public text incl. docs pages,
   ADRs, READMEs, `CHANGELOG.md`): also one independent review in a fresh context, given the diff and
   `REVIEW.md`, not the author's conclusion; two rounds at most. **High** (the review policy itself,
   workflows, root `package.json`, `vitest.config.ts`, `scripts/check-*`, the merge and CI-proof
   scripts (`scripts/ci-proven.mjs`, `merge-train.mjs`, `sync-main.mjs`, `gate-select.mjs`,
   `nearest-tests.mjs`, `workspaces.mjs`, `biome-steps.mjs`) and `test/sequencer.ts`, baselines,
   `.gitleaksignore`, `.claude/settings.json` and hooks, owner rules, frozen artifacts, manifests,
   deploy config): also one fresh-context review, and the coordinator's own judgement that the diff is
   safe (the owner's standing approval: "判断是否能够合并，如果能，那就自动合并"). An executor
   never merges its own PR. The decision to release, paid eval and the npmjs account stay owner-only.
1. Review the diff as soon as the PR opens, never after CI; post `reviewed <full sha>` on the PR.
   That comment means "approved to merge at this SHA", and `npm run train` reads it as a gate: its
   FIRST line is exactly `reviewed <full sha>` (further lines may follow), posted by the owner or a
   collaborator, and the newest such comment is the one in force. A review that asks for fixes is
   worded otherwise, never `reviewed <sha>: …`.
2. **The train**, for several PRs that are reviewed and green, or any PR that is BEHIND. (A single
   up-to-date green PR may still merge directly: `gh pr merge <n> --merge --match-head-commit <full
   40-character sha>`, a merge commit, since a squash or rebase re-creates allowlisted gitleaks lines.)
   Run from any checkout, holding the heavy lock (`orchestration.md`; the build runs `gen:all`):
   1. `npm run train -- <pr> [<pr>…]` (`--dry-run` first if in doubt, `--json` for an object). It refuses
      the whole build, creating nothing (exit 2), when a PR is not open, targets another branch, comes
      from a fork, is a draft or a `train/` PR, has no `reviewed <its head>` comment (medium and high
      tier), or its own CI run on that head is not completed and successful. Otherwise it cuts
      `train/<UTC stamp>` from `origin/main`'s tip in its own worktree, merges each reviewed head in the
      order given, resolves generated artifacts and `CHANGELOG.md` by `sync:main`'s rules, DROPS a PR with
      any other conflict (or with CHANGELOG lines left outside `[Unreleased]`) and goes on, runs `gen:all`
      once on the tip, pushes, and opens the train PR. Its body holds the record `--land` reads, first;
      the focus is capped there and posted whole as a comment when cut; stdout has the PR number, the
      dropped list and each member's re-review focus.
   2. While CI runs: red-team the train head with that focus block (step 4) and post `reviewed <train
      head>` on the train PR. The script says when that is not needed: a train of low-tier members only,
      or a one-member train whose tree is the member's reviewed tree.
   3. The coordinator, never an executor that authored a member (an executor never merges its own PR),
      runs `npm run train -- --land <train pr> --wait` with the train PR number the build printed (a
      `gh pr list --search head:train/` in the same breath can still return nothing, and `--land` then
      reads `--wait` as the number). It re-derives every member fact from GitHub and
      git (branch, draft, base, repository, tier, the pin inside the train head) instead of trusting the
      body's record, and it refuses unless the train head and every member's
      head are still the recorded ones, `main` is still the train's base, the review comments are there,
      the train's own `ci.yml` run (event `pull_request`, the train branch, the train head) is completed
      and successful, and every check-run passed: never the check names alone, which GitHub matches per
      SHA (so every member gets a fresh merge commit and the train head is never a member's head);
      `--wait` also re-reads a BLOCKED merge state that lags green CI for a short bounded grace. It
      prints `scripts/ci-proven.mjs --run`'s `proves: yes|no|unknown` (`unknown` when no proof line
      could be read; information: on "no", `main`'s push run runs every leg itself). It merges with
      `--match-head-commit`, reads the state back, and only then deletes each member branch GitHub marked
      MERGED (still at its pinned SHA, no open PR based on it, and not another open PR's head),
      comments `landed by train #<n> (<sha>)` on it, and removes the train branch and worktree. A
      member not marked MERGED is reported and left.
   - **Red train:** read the failing job (`gh run view <id> --log-failed`). If one member is clearly the
     cause, `npm run train -- --abandon <train pr>` and build again without it; if not, halve: abandon,
     build with the first half, then the rest. `main` moved before landing (`--land` says "rebuild"):
     abandon and build again; the members' reviews hold, the new train head needs its own (step 2.2).
3. **A PR dropped from a train** (the drop names what it conflicted with: if an earlier member, first let
   that member land), or one landing alone while BEHIND: `npm run sync:main -- --push` in the
   PR's worktree (never `gh pr update-branch`: GitHub's textual merge stales generated artifacts). If it
   stops (exit 2), resolve the listed files, then `--continue`. It takes `main`'s side of a generated
   artifact and runs `gen:all`, union-merges `CHANGELOG.md` and checks its lines sit under
   `[Unreleased]`, and stops on anything else (`scripts/sync-main.mjs`). Then, in this order: wait for
   CI on the new head; red-team the merged head with the focus block `sync:main` printed (step 4); post
   `reviewed <new full sha>`; board the next train, or merge with `gh pr merge <n> --merge
   --match-head-commit <new full 40-character sha>` once the required checks pass. A later push voids the
   pin: re-review, re-run this step. Several PRs BEHIND at once board a train (step 2), never one sync
   each: each sync starts a full CI run.
4. A PR that merged `main` after its review is red-teamed again on the merged head, every
   time, and so is a train head: a clean merge with no shared file can still break it. The red team's
   brief includes the re-review focus block `sync:main` or the train printed (overlap, hand-resolved
   conflicts, import-linked files, export declarations the other side added or removed, exports whose
   body it changed; for a train member the other side is `main` since its merge base plus the other
   members).
5. PRs touching the same records (`CHANGELOG.md` `[Unreleased]`, handoff, cards) board one train, or are
   STACKED: the next branches from the previous PR's head and, once that merges, runs `npm run sync:main
   -- --push`; then re-review (step 4), then the coordinator re-pins. Independent PRs run in parallel. A
   stacked PR (base not `main`) cannot board a train.
6. Unlink a worktree's `node_modules` junction before removing the worktree (`--land` and `--abandon`
   do it for the train's own).

`codeql.yml` `analyze` gates too (and runs weekly). Its `prune-overlay-cache` job runs after it on a
`main` push and the weekly run only (skipped on PRs, not a required check). It is the repo's first
job with `actions: write`, scoped to that job, and it deletes all but the newest two
`codeql-overlay-base-database-*` caches (~400 MB each, one per `main` run, never pruned by CodeQL).
`nightly.yml`: `prod-smoke`
(`scripts/smoke.mjs`), `audit` (report-only), `secrets` (gitleaks over full history),
`full-matrix` (CI runs `npm test` + `check:drift`), `coverage` (`test:coverage`, the coverage summary and artifact; report-only, `continue-on-error`, outside `report`), `mutants` (`scripts/mutants.mjs --mutants 40`: sampled mutants against their nearest tests, the table in the job summary and the `mutants-report` artifact; report-only, `continue-on-error`, outside `report`), `cross-engine` (`digest:engines`, advisory: never fails the night, a divergence updates
the pinned issue; its report is an
artifact), `e2e-prod` (the read-only `@prod` subset against the live sites; its docs half also
detects a stale deploy), and `report` (the single writer of the pinned issue; a fully green night comments on it and closes it). `deploy.yml` deploys
both sites after a green CI run on every push to `main`, a proven run included (the docs site only once npm has
package.json's core version; `release.yml`'s `redeploy` deploys it after the publish) (the playground with its Worker, KV namespace and rate limits from
`playground/wrangler.jsonc`; the CI token `CLOUDFLARE_API_TOKEN` needs Workers KV Storage: Edit; a Workers
usage alert is an owner step in the Cloudflare dashboard, outside the repo); the hosted-MCP deploy
diffs against the head of the previous green push run. `main-red.yml` turns a red CI run on `main` into one pinned issue and closes it on the next green run (a break on a main-only leg, Node 18, Node 20 or Windows, or a flake
shows first in the push run; a train PR shows it before the merge); `release.yml` publishes on a `v*` tag; `publish-openvsx.yml` (manual, dispatched by the agent on the release tag) publishes the VS Code
extension to the Marketplace and Open VSX through trusted publishing. The `eval-*.yml`
workflows are manual and owner-only — never dispatch `eval-l2.yml` (the one owner-ratified T3 run is
local, on the Anthropic provider; `docs/agents/iron-laws.md`).

## Release

`.claude/commands/release-check.md` is the checklist and holds the human steps.
Two things it pins:

- **Gate order in the PRIMARY checkout**: `npm run build`, `npm run mcp:build:only`,
  `npm run vscode:build:only`, then `npm run check` (the owner-sanctioned release gate, with `#allow-local-heavy`). `check` runs
  `editors/vscode/test/stdio.test.ts`, which compares the bundled server's stamped core version with
  the workspace version, so a stale `editors/vscode/dist/server.js` fails it after a version bump.
- **npm shows a just-published version only about 3 minutes after `npm publish` returns.** The
  shim's core-exports check (`VIEW_ATTEMPTS`, `VIEW_INTERVAL_MS` in
  `packages/mcp/scripts/check-core-exports.ts`) can trip on it. The MCP-registry publish validates
  against npm, so `release.yml` first runs "Wait for npm to show the shim version" (`npm view
  … --prefer-online` every 20 s, up to 10 minutes) and fails there if npm never answers. Whatever
  still fails, the remedy is `gh run rerun <id> --failed` (idempotent; backlog 4.7).

`@chanmeng666/arch-plan` is published by `release.yml` in its own job, `publish-arch-plan`, after the
core, so a failure there never blocks the core, the shim or the registry. `publish-archlang-3d`
likewise runs after `publish`, so a release can raise archlang-3d's core peer floor to the core it
publishes. The VS Code extension is published by dispatching `publish-openvsx.yml` on the tag: one `.vsix`
to the Marketplace and Open VSX, tokenless (release-check, "VS Code Marketplace and Open VSX"). A step that fails after npm has published (a GitHub 500, the registry) is finished by
re-running the run; the registry probe asks for `version=latest`, so a re-run skips a
version already published.

The owner says "release" for each release; the agent then runs the whole path (release PR, tag,
publish, Marketplace, Open VSX) and reports. A PR merged after a release reaches the npm and
Marketplace pages only at the next one.

## CLI contract

Every command takes `--json` (result on stdout, messages on stderr) and `-` for stdin. Exit codes:
`0` ok · `2` user-source error · `1` IO/internal · `3` bad usage · `4` stale source (`--expected-hash`). `arch manifest` prints the whole
CLI as data; `arch <cmd> --help` is rendered from `src/manifest.ts`. `-f svg|dxf|txt|json|pdf|png`
(`pdf`/`png` need the optional deps). `annotate` has no CLI flag, so the element controls that
`accessible` + `annotate` produce are library-only.
