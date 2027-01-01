# Which tests read `ci.yml`?

Find the job id or step in [the workflow](../../.github/workflows/ci.yml). Check the gaps below
as well as the shared and job-specific assertions. These tests read YAML as text. Matching a
step's condition can leave its command completely unchecked.

## What needs manual review

| Where | What no test pins in this workflow |
|---|---|
| `on` | The `push` and `merge_group` triggers and the branch filters for pushes and PRs. Running the verdict with a simulated event says nothing about whether GitHub sends it. |
| `changes.outputs` | The output bindings, including `windows_tests` from `steps.early.outputs.tests`. Also inspect the `tests` path filter, the picker command, and the `TESTS` binding and command in `windows-early`. |
| Aggregator jobs | The **job-level** `if: always()` on `build`, `node-22`, `windows`, `e2e-playground`, `check-3d` and `e2e-docs`. Their verdict **step** conditions have separate pins. Only the Windows aggregator's verdict script runs in a test. |
| Aggregator inputs | The `needs.<job>.result` bindings in all six verdict steps and the `needs` lists of `build`, `e2e-playground`, `check-3d` and `e2e-docs`. |
| Other job conditions | The `!cancelled()` job guards on `builds`, the E2E workers and `check-3d-pass`, the benchmark's job guard, and the `node-22` aggregator's own `FULL_CI` expression. |
| `node-22-checks` | The `check:drift` and `eval:ci` commands. Workflow-wide script checks also leave the placement of `typecheck`, `lint:ci` and `check:test-wiring` open. On older Node shards the last-shard guards alone cannot catch a changed command. |
| `windows-tests` → `Generated artifacts are in sync` | CI's `npm run check:drift` command. Tests pin only the step's `if: matrix.shard == 7`. |
| `builds` | The core build, `typecheck:all`, `playground:build:only`, `mcp:build:only`, `mcp-worker:build:only`, VS Code's `vscode:build:only` and `check-dist-resources.mjs`. The viewer test checks a different Worker build in Playground E2E. |
| `builds` → tests needing the build | Whether `test:dist` actually runs or belongs to this job. Even a comment can satisfy the file-wide text check. |
| E2E setup | The later `docs:build:only` in `e2e-docs-shard`, the playground builds and the Firefox/WebKit test command. Spec-list checks cover the two sharded jobs below. |

## Across jobs

| When editing | What the test checks | Test |
|---|---|---|
| PR trigger and `concurrency` | Recognises a PR trigger, checks grouping by workflow and PR number with a run id or SHA fallback, and requires cancellation only for `pull_request`. | [workflow-concurrency](../../test/workflow-concurrency.test.ts) |
| Job names and matrices | Expands check names and compares them with `FULL_RUN_JOBS`, `INFORMATIONAL_JOBS` and `COVERED_JOBS` in [ci-proven.mjs](../../scripts/ci-proven.mjs). The release guard's required names must belong to the full run. | [ci-proven](../../test/ci-proven.test.ts) |
| Platform jobs and `PROVEN` | Checks the job conditions of `node-18-tests`, `node-20-tests` and `windows-tests`, the matching `FULL_LEG` values on `build` and `windows`, and the expression wherever a job defines `PROVEN`. | [ci-proven](../../test/ci-proven.test.ts) |
| Node 22 and skip markers | Requires `node-22-checks` and `node-22-tests` to share a job condition. Derives the marker jobs' `FULL_CI` from it by removing `!cancelled()` and excluding records pushes. Checks both `NOTHING_TO_RUN_STEPS` names and conditions. | [ci-proven](../../test/ci-proven.test.ts) |
| Step `if` expressions | Non-marker steps in those jobs require the standard `FULL_CI` guard or an exact exception. `STEP_IFS` in the test lists those exceptions and other jobs' step conditions by job id and step name or action. | [ci-proven](../../test/ci-proven.test.ts) |
| `continue-on-error` | Only `bench` has the literal job value `true`. The test lists steps carrying this key and checks the classification step's push-only value. | [ci-proven](../../test/ci-proven.test.ts) |
| PR and merge group only (`changelog`) | Compares the names of jobs with the exact PR-or-merge-group condition to `PR_ONLY_JOBS` in [release-ci-run.mjs](../../scripts/release-ci-run.mjs). | [release-ci-run](../../test/release-ci-run.test.ts) |
| `actions/setup-node` and npm cache | Requires `check-latest: true` on setup steps. A cache input must use the main-only expression and the next step must restore under the same condition. | [workflow-setup-node](../../test/workflow-setup-node.test.ts) |
| Browser system dependencies and `actions/cache` | Checks the `apt-debs` pair's guards and position around installs, package sets against the warm-up workflow, and cache action revisions against nightly and the local action. | [apt-debs-cache](../../test/apt-debs-cache.test.ts) |
| Scripts chained by `check` | Looks for script names on non-comment `run:` lines anywhere in the file. `COVERED_OTHERWISE` checks the alternatives for lint and test. | [ci-runs-check-scripts](../../test/ci-runs-check-scripts.test.ts) |
| Node and Windows Vitest shards | Checks the 1 through N matrix against the `--shard` denominator and direct `matrix.shard == N` guards. Checks Node 22 reporter and duration path strings. | [sequencer](../../test/sequencer.test.ts) and [ci-proven](../../test/ci-proven.test.ts) |

## By job

| Job or step | What the test looks for | Test |
|---|---|---|
| `changes` → `Classify the changed paths` and `Verdict` | Checks selected range and proof input expressions, the classification condition and the Markdown suffix of negated globs. Compares the branch patterns with `FULL_LEG_PREFIXES` and runs the verdict's Bash with simulated events. | [ci-push-range](../../test/ci-push-range.test.ts) and [ci-proven](../../test/ci-proven.test.ts) |
| `changes`, `windows-early`, `windows` | Checks the picker step conditions, the early job's condition and the aggregator's `needs`. Runs the Windows verdict's Bash with supplied results for early tests and shards. | [ci-proven](../../test/ci-proven.test.ts) and [ci-push-range](../../test/ci-push-range.test.ts) |
| `node-22-checks` | Requires an unguarded `check:no-npx-in-plugin` step and the code predicate on the job. Checks the advisory step name in this job and one timeout-and-warning command for `gen-test-durations.mjs` across the file. | [ci-runs-check-scripts](../../test/ci-runs-check-scripts.test.ts) and [ci-proven](../../test/ci-proven.test.ts) |
| `node-22` → `Is before's push run still green?` | Checks dependencies, read permission and a blocking `--recheck` on records pushes. The alarm also matches the job and step names. | [ci-push-range](../../test/ci-push-range.test.ts) and [main-red-alarm](../../test/main-red-alarm.test.ts) |
| `node-22` docs leg | Looks for the list, `docs-leg.mjs` check and run commands in order, with `test/no-control-bytes.test.ts` named before the run. | [ci-push-range](../../test/ci-push-range.test.ts) |
| `node-22` and `builds` docs builds | Checks the step immediately after the **first** occurrence of each build command (`docs:build` and `docs:build:only`) for the offline `docs-bridge.mjs check` and its `FULL_CI` condition. | [deploy-bridge](../../test/deploy-bridge.test.ts) |
| `builds` → `test:dist` | For CI's workflow the only assertion is that `npm run test:dist` appears somewhere in `ci.yml`. | [release-workflow](../../test/release-workflow.test.ts) |
| `builds` → DXF reader | Looks between `builds` and `windows-tests` for `npm run check:dxf` and `e2e/requirements.txt`. Checks the pins in that file separately. | [export-dxf-blocks](../../test/export-dxf-blocks.test.ts) |
| `e2e-playground-chromium` and `e2e-docs-shard` | Checks each site's spec list covers every file once, argument order, filters and the playground's single-worker `@alone` run. | [e2e-shards](../../test/e2e-shards.test.ts) |
| `e2e-playground-chromium` → `Build hosted MCP Worker` and `Run the MCP viewer specs` | Checks step order, the shared shard, both guards, the viewer command, flaky results and report paths. | [e2e-shards](../../test/e2e-shards.test.ts) and [ci-proven](../../test/ci-proven.test.ts) |
| `check-3d-pass` | Looks for the matrix line derived from `PASSES` and the runner command with `--pass` anywhere in the workflow. | [3D e2e-runner](../../packages/archlang-3d/test/e2e-runner.test.ts) |

For example, moving only the Worker build from shard 3 to shard 2 breaks both the exact
condition in `STEP_IFS` and the viewer's same-shard assertion. To isolate those failures, run
`npm run check:quick -- --only test/ci-proven.test.ts test/e2e-shards.test.ts`.
The normal gate still applies. Check what work the new condition would skip before changing any pin.

For a file rename, [release-ship](../../test/release-ship.test.ts) also checks that the workflow
exists. To find new readers, start with `git grep -nF 'ci.yml' -- '*.test.ts'` and include tests
that scan the workflow directory, such as `workflow-setup-node`.

## Optional smoke of the local MCP package

`builds` builds the npm shim and compares its six copied resources with their sources.
To exercise the bin over real stdio, run these commands at the repository root with dependencies
already installed. Use Node 18.19+ on the 18.x line or Node 20.6 or later for
`import.meta.resolve`. Both commands work offline.

```sh
npm run mcp:build
node packages/mcp/scripts/smoke-stdio.mjs
```

The smoke checks the handshake against the package version, finds `compile`, submits an incomplete
plan and then compiles a labelled room to SVG on the same connection. It reads `archlang://spec`
and compares it with the built copy so the server's source fallback cannot hide a missing file.
After closing stdin, the smoke waits up to two seconds for a clean exit and checks for unfinished
stdout lines. A failure names the stage, shows up to the first 1,024 bytes of the bin's stderr
and exits nonzero. The hosted viewer and the desktop bundle have separate tests.
