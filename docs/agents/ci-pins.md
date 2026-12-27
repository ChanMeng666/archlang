# Which tests read `ci.yml`?

Find the job id or step in [the workflow](../../.github/workflows/ci.yml), then check both tables.
One edit can break a rule for the whole workflow and a rule for that job. The tests read YAML
as text, so a step name, indentation or the order of two steps can matter.

## Across jobs

| When editing | What must still agree | Test |
|---|---|---|
| `on` and `concurrency` | PRs share a group by PR number. Only a PR run can cancel its predecessor. | [workflow-concurrency](../../test/workflow-concurrency.test.ts) |
| Job names and matrices | Expanded check names match `FULL_RUN_JOBS`, `INFORMATIONAL_JOBS` and `COVERED_JOBS` in [ci-proven.mjs](../../scripts/ci-proven.mjs). The release guard's required names belong to the full run. | [ci-proven](../../test/ci-proven.test.ts) |
| Job and step conditions | `FULL_LEG`, `PROVEN`, the Node 22 predicate, `FULL_CI` and both skip markers (`NOTHING_TO_RUN_STEPS`) agree. `STEP_IFS` in the test keys exceptional conditions by job id and step name and compares the full expression. | [ci-proven](../../test/ci-proven.test.ts) |
| `continue-on-error` | Only `bench` can fail at job level without failing the run. The test lists the allowed steps separately and checks the push-only exception for classification. | [ci-proven](../../test/ci-proven.test.ts) |
| PR and merge group only (`changelog`) | Names under this exact job condition match `PR_ONLY_JOBS` in [release-ci-run.mjs](../../scripts/release-ci-run.mjs). A push skips them. | [release-ci-run](../../test/release-ci-run.test.ts) |
| `actions/setup-node` and npm cache | `check-latest` is true. Only main saves. The restore step follows setup with the same condition. | [workflow-setup-node](../../test/workflow-setup-node.test.ts) |
| Browser system dependencies and `actions/cache` | The `apt-debs` restore and save surround the installs under the same guard. Package sets match the warm-up workflow. Cache action revisions agree with nightly and the local action. | [apt-debs-cache](../../test/apt-debs-cache.test.ts) |
| `run` lines covering `npm run check` | Every chained script runs in CI, including the alternatives for lint and test in `COVERED_OTHERWISE`. | [ci-runs-check-scripts](../../test/ci-runs-check-scripts.test.ts) |
| Node and Windows Vitest shards | The matrix covers 1 through the denominator in `--shard`. Extra shard conditions select the last shard. Node 22 reporters, duration file and upload path agree. | [sequencer](../../test/sequencer.test.ts) and [ci-proven](../../test/ci-proven.test.ts) |

## By job

| Job or step | What the test looks for | Test |
|---|---|---|
| `changes` → `Classify the changed paths` and `Verdict` | Push range and proof inputs, Markdown-only record globs, and the actual Bash verdict for pushes, PRs, forks and merge groups. | [ci-push-range](../../test/ci-push-range.test.ts) and [ci-proven](../../test/ci-proven.test.ts) |
| `changes`, `windows-early`, `windows` | Early test selection, the job condition and `needs`, then the Windows aggregator's Bash verdict for early tests versus shards. | [ci-proven](../../test/ci-proven.test.ts) and [ci-push-range](../../test/ci-push-range.test.ts) |
| `node-22-checks` | `check:no-npx-in-plugin` runs unconditionally within the code job. `Test-time budgets (advisory)` runs once with a timeout and a warning on failure. | [ci-runs-check-scripts](../../test/ci-runs-check-scripts.test.ts) and [ci-proven](../../test/ci-proven.test.ts) |
| `node-22` → `Is before's push run still green?` | Job dependencies, read permission and a blocking `--recheck` on records pushes. The alarm also matches the job and step names. | [ci-push-range](../../test/ci-push-range.test.ts) and [main-red-alarm](../../test/main-red-alarm.test.ts) |
| `node-22` docs leg | List the suites, verify collection with `docs-leg.mjs`, then run them. Include `test/no-control-bytes.test.ts`. | [ci-push-range](../../test/ci-push-range.test.ts) |
| `node-22` and `builds` docs builds | The offline `docs-bridge.mjs check` follows each build immediately, with the corresponding `FULL_CI` condition. | [deploy-bridge](../../test/deploy-bridge.test.ts) |
| `builds` → tests needing the build and DXF reader | CI contains `npm run test:dist`. The DXF test looks between `builds` and `windows-tests` for `check:dxf` and the pinned requirements file. | [release-workflow](../../test/release-workflow.test.ts) and [export-dxf-blocks](../../test/export-dxf-blocks.test.ts) |
| `e2e-playground-chromium` and `e2e-docs-shard` | Each site's spec list covers every file once. Argument order, filters and the separate single-worker `@alone` run matter. | [e2e-shards](../../test/e2e-shards.test.ts) |
| `e2e-playground-chromium` → `Build hosted MCP Worker` and `Run the MCP viewer specs` | Build and run on the same shard after the playground specs. Check both guards, the viewer command, flaky results and report paths. | [e2e-shards](../../test/e2e-shards.test.ts) and [ci-proven](../../test/ci-proven.test.ts) |
| `check-3d-pass` | The pass matrix follows `PASSES`. The runner receives `--pass` from the matrix. | [3D e2e-runner](../../packages/archlang-3d/test/e2e-runner.test.ts) |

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
already installed. Both work offline.

```sh
npm run mcp:build
node packages/mcp/scripts/smoke-stdio.mjs
```

The smoke checks the handshake against the package version, finds `compile`, submits an incomplete
plan and then compiles a labelled room to SVG on the same connection. It reads `archlang://spec`
and compares it with the built copy so the server's source fallback cannot hide a missing file.
A failure names the stage and exits nonzero. The hosted viewer and the desktop bundle have separate tests.
