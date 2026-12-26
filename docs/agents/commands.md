# Commands & CI

`package.json` is the script list, and each script's header comment is its manual. This file is an
index of what the names and headers don't say.

## Non-obvious scripts

- `npm run check:quick` (`scripts/check-quick.mjs`, selection in `scripts/gate-select.mjs`) is the local
  pre-push check; its header says what it runs. It refuses at once: an uncommitted merge, a new file
  not `git add`ed, a tool not at the lockfile's version, a running `docs:build`. With a train head
  merged in, pass the `--base` it prints. It runs `size:embed` for playground inputs, the 3D pins for core geometry. CI's alone: guards that scan a folder no selection rule reads,
  `typecheck:all`, slow corpus pins (`rendered-theme`; `keep-byte-identity` but for the catalogue): a quick pass
  is never merge evidence. Commit and push only after reading `check:quick EXIT=0` on the exact tree you
  commit: a chained `check; commit; push` ignores a red gate.
- `npm run backlog:archive` and `npm run sync:showcase` read the sibling checkouts `archlang-lab` and
  `archlang-showcase` in `CHANMENG_ROOT` (default the parent folder; `scripts/cloud-setup.sh` clones the
  ones `CLOUD_SIBLINGS` names) and stop with a message when one is absent. In the lab,
  `node scripts/build-toc.mjs` and `node scripts/build-index.mjs` (both read tracked files: `git add` first).
- `check:drift` reads `git ls-files`: `git add` a new file first. CI checks the merge with `main`, so
  a branch behind `main` can go red on an artifact that carries a whole-file number (`public-surface`, `context-size`) with a green local drift. The generator list and its order: `GENERATORS` in `scripts/generators.ts`. Run
  `gen:example-svgs` after any rendering change.
- The owner's `npm run check` = `typecheck` + `lint` + `check:test-wiring` + `check:no-npx-in-plugin` +
  `npm test` (`.claude/commands/release-check.md` item 5 names it). `ci.yml` never runs it whole: CI runs
  `typecheck`, `lint:ci`, `check:test-wiring`, `check:no-npx-in-plugin` and the vitest shards
  (`test/ci-runs-check-scripts.test.ts` pins that every chained step runs). Its `typecheck` covers `src/` only; CI's
  `typecheck:all` adds the dev config and every workspace, and needs `dist/` (without it the playground
  resolves the bare `archlang` specifier to the wrong package and reports dozens of spurious "no
  exported member" errors).
- CI runs the vitest include list in `vitest.config.ts` in shards; no `ci.yml` job runs the whole suite
  (nightly's `full-matrix` and a by-hand publish's `prepublishOnly` do). `check:test-wiring` fails on a test
  outside the list.
- `*:build:only` scripts skip the core rebuild; `npm run build` must have run. `npm run dev` is
  `tsup --watch`, not a web server (`playground:dev` / `docs:dev` are the sites).
- `npm run size:embed` prints the playground's embed, compiler and
  first-use path sizes against their budgets, by the startup-chunks gate's walk. `npm run size:estimate`
  compares one entry with `main` in seconds: an estimate, never the verdict.
- `npm run sync:main` (`scripts/sync-main.mjs`; `.github/workflows/sync.yml` runs it for a PR by number) and the train (`scripts/merge-train.mjs`, run by
  `.github/workflows/train.yml`; `npm run train` where GraphQL works): § Merging a PR. The focus `sync:main` prints says where to look first, never that the review can be skipped.
- `e2e:playground` / `e2e:docs` run Playwright against the BUILT site. `E2E_BASE_URL=<origin>` drops
  the preview server and drives that origin instead (nightly uses it with `--grep @prod`).
- `eval:ci` is the offline authorability gate: it compares each golden with `eval/judge-fixture.json`
  and exits 1 only on a regression against it, never requiring every golden to pass (`fixtureVerdict`,
  `eval/run.ts`). `eval:fidelity` is a separate, judge-free corpus never compared with it. The paid,
  owner-only commands: `docs/agents/iron-laws.md` § Eval & dataset.
- `npm run digest:preview` (`scripts/digest-preview.ts`) is optional: the 64-hex digest pins of the
  tests under `test/` and `packages/archlang-3d/test/`, without vitest; `check:quick -- --digests` runs it. `npm run digest:engines` is
  advisory (always exits 0) and measures cross-engine determinism of the output bytes.
- Generators outside the drift gate: `gen:font-cjk` (Python + fonttools + network), `gen:3d-assets`
  (Chromium and ffmpeg; CI's `3D package suite pass` checks freshness), `sync:showcase` (reads the
  sibling `archlang-showcase` checkout; only its render `gen:showcase` is in `gen:all`).
- `gen:plugin` and `gen:agent-manifests` write the plugin and other hosts' files from `skills/` (edit
  `skills/`, never the copies; details `docs/integrations.md`); `gen:doors` writes the "Try it" blocks
  from `site-shared/doors.json`. `build:mcpb`/`prove:mcpb` and `build:openai-plugin`/`prove:openai-plugin`
  are not in `ci.yml`.

## CI

`ci.yml` runs on a push to `main`, on PRs and on `merge_group` (kept so the workflows are queue-ready;
a merge queue needs an organization-owned repo). `main` is protected: the required checks are the ten
names `Node 18`, `Node 20`, `Node 22`, `Workspace builds`, `Windows (tests + drift)`, the two E2E legs,
`3D package (check:3d)` and CodeQL's two `Analyze` legs, strict (a PR must contain `main`'s tip; no
reviews). A new push to a PR cancels that PR's running CI; a push to `main` is never cancelled. The
job map is `ci.yml` itself: its header and each job's comment.

- **Record-only PRs.** `changes` sets `code=false` when every changed path is a record (the negated globs
  of its `dorny/paths-filter` step: unpublished Markdown, never a published page, an ADR, the README,
  `spec.llm.md`, a skill, or a non-Markdown file under `docs/plans/`). Every gating job still reports its
  check, green, and Node 22 runs the docs leg instead: a best-effort list of suites known to read a record,
  never proof. A records-only push to `main` (the same verdict over `before..sha`, when
  `scripts/ci-push-range.mjs` finds the range usable: not forced, a fast-forward that changed a file,
  `before`'s push run green) runs the whole Node 22 leg and skips only the platform, build, E2E and 3D
  legs (`ci.yml` header says why each is safe); otherwise, or on any error, it runs in full. A records
  run re-reads the run of its direct `before` when it ends and fails if that run has been re-run and is
  red or still running, or if GitHub cannot answer; it follows no longer chain (`ci.yml` header).
  Every record glob ends in `.md`, so no code file is ever a record.
- **Code PRs.** Node 18, Node 20 and Windows report green with a job-summary line and run nothing on an
  ordinary PR, but its changed test files that start a process or delete files run on Windows
  (`windows-early`). The owner accepted the trade-off: the platform legs run on every unproven code push to
  `main`, on train and release PRs and in nightly's `full-matrix`; a records push runs Node 22 only, covered by the
  portable-path check (`test/no-control-bytes.test.ts`, in every Node 22 run), the release guard and
  nightly. A break only on those legs appears after the merge, and law 2 below does not hold for them on
  an ordinary PR. Node 22 always runs (checks plus seven shards). Reverse if a platform break caused by a
  records change reaches a release tag or sits on `main` unseen for more than a day, if a break on a
  main-only leg sits unseen on `main` past a release, or if Node 18/20 breaks cost more than the legs.
- **Train PRs, release PRs and the proven push.** A `train/` or `release/` PR of this repository runs Node 18, Node 20 and Windows
  in full when it is code. A push to `main` whose merge such a PR's full run already proved skips its
  leaf jobs (`scripts/ci-proven.mjs` states the conditions; `node scripts/ci-proven.mjs --run <run id>`
  answers read-only; `test/ci-proven.test.ts` pins `FULL_RUN_JOBS` and the step guards to `ci.yml`).
- **E2E shards** run explicit spec lists balanced by measured seconds (`test/e2e-shards.test.ts`: each
  spec in exactly one list); rebalance from a run's log when a shard drifts.
- **Vitest shard balance and start order** come from `test/.ci.durations.json` (`test/sequencer.ts`).
  For each of three green PR runs use `gh run download <run id> -p 'test-durations-*' -D <dir>`, then
  `node scripts/gen-test-durations.mjs -o test/.ci.durations.json --median <dir1> <dir2> <dir3>`
  (`test/.durations.README.md`), when the same shard index is the slowest in three runs, or about monthly.
  One run's spread is not a trigger. Leave `test/.durations.json` alone when rebalancing CI.
  It sets costs for `check:quick` and `digest:preview`. A full refresh needs the owner's decision.
- **A break on a main-only leg** shows in the red push run of the code push that caused it (a records
  push skips those legs, so a platform break a record causes shows first in nightly), in nightly's
  pinned issue, and blocks a release (`.claude/commands/release-check.md` item 5; `release.yml`'s guard
  also refuses a tag whose own push run was records-only). Both alarms label their issue `ci-red`:
  `gh issue list -l ci-red` is the first thing a session checks. While `main` is red (its newest decisive
  `ci.yml` push run failed; `scripts/main-red.mjs`), the train (build and `--land`) and the hook
  `.claude/hooks/red-main-gate.mjs` (a `gh pr merge` into this repository) refuse to merge, naming the run.
  The merge that is the fix declares it: `--fixes-red-main` on the train (`fixes_red_main=true` in `train.yml`), the comment `#fixes-red-main` at
  the end of the `gh pr merge` command line. When `gh` cannot answer, both warn and go on; the hook waits
  at most 3 s for `gh` plus 2 s for each of its one or two `git remote` reads, the train 5 s.
- **apt caches.** The E2E legs' system-deps step follows the apt mirror; every apt install sits between
  the `apt-debs` restore and save steps (`.github/actions/apt-debs`; `apt-cache-warm.yml` keeps them warm
  on `main`). To reset a set (the only remedy for a corrupt deb):
  `gh cache list --key apt-debs-<set>- --json key -q '.[].key' | xargs -n1 gh cache delete`.
- Others: `codeql.yml` (gating; `prune-overlay-cache` keeps the newest two overlay
  caches); `nightly.yml` (prod smoke, audit, gitleaks over full history, `full-matrix`, report-only
  coverage and mutants, advisory `digest:engines` and `community-canary`, the `@prod` e2e subset,
  and `report`, the pinned issue's single writer); `deploy.yml` (both sites after a green push run, docs only once npm has
  the core version); `main-red.yml` (red on `main` → one pinned issue, closed by a green one, but a records run
  leaves another commit's red open); `new-guards.yml`
  (a read-only guard new to `main` runs on every open PR and comments if red); `release.yml` (a `v*`
  tag); `publish-openvsx.yml` (same tag; a dispatch on it retries). `eval-*.yml` are manual,
  owner-only; never dispatch `eval-l2.yml`.

### Merging a PR

For the coordinator, check the newest `ci.yml` push run for the current `main` SHA before
landing. Wait for success. A green ordinary PR alone cannot establish platform coverage.
Follow the red-main repair procedure above for a designated fix. Check the remote branch
with `git rev-parse origin/<branch>` after a sync and compare it to the intended head.
Verify the resulting push CI, then each applicable deployment against its commit.
A merge does not establish a package release.

**The laws every merge keeps:**
1. A merge is pinned to the reviewed commit (`--match-head-commit <full sha>`, never `--auto`), after a
   `reviewed <sha>` comment (medium and high tier).
2. CI is the full gate. A narrowing may skip only work that cannot be affected by the change.
3. After `main` is merged into a PR, the red team reads the merged head, and that head is the one
   pinned, unless `main` brought only low-tier paths and the merged tree differs from the pinned one
   only in low-tier paths (the scripts' `law 3:` line judges). A train head is a merged head too:
   `--land` needs `reviewed <train head>`, except for one member (same rule) and a train of low-tier
   members only. Reverse this if a break reaches `main` that reading the merged head would have caught.

Code PRs land by merge train: one full CI run for several reviewed PRs. The train is
`scripts/merge-train.mjs`, run by `.github/workflows/train.yml` (dispatched over REST; its header has
the calls, the token and why GITHUB_TOKEN cannot do it). `npm run train -- <args>` runs the same script
from a checkout whose `gh` can use GraphQL; a Claude cloud session's cannot. Should
`train.yml` stop on an expired token (the owner's to renew), land PRs one at a time (`cloud.md` § Merging). Before merging
anything into `main`, check for an open `train/*` PR and do not move `main` under it
(`--search "head:train/"` can miss a train opened minutes ago; run this, one line; the second is the
REST form):

```bash
gh pr list --state open -L 100 --json number,headRefName -q '[.[]|select(.headRefName|startswith("train/"))|.number]'
gh api "repos/ChanMeng666/archlang/pulls?state=open&per_page=100" -q '[.[]|select(.head.ref|startswith("train/"))|.number]'
```

One train at a time across sessions. Never name an ordinary same-repo branch `train/…` or `release/…`.

0. Run `node scripts/risk-tier.mjs`. Highest tier wins. Count both paths of a rename.
   - **Low** covers internal prose such as `.claude/rules/` Markdown. Merge on green CI.
   - **Medium** (default) covers code, tests, tooling, public text and `.claude/commands/` even
     with shell lines. Add one independent review in a fresh context (at most two rounds).
     Supply the diff and `REVIEW.md` without the author's verdict.
   - **High** adds the coordinator's safety judgement (owner's standing approval "判断是否能够合并，如果能，那就自动合并").
     High covers review policy, workflows, root `package.json`, merge and CI proof scripts, baselines,
     owner rules, frozen artifacts, manifests and deploy config. Under `.claude/`, settings, hooks,
     `agents/` and all `.mjs` are high. Gates in `scripts/` include `direct-run.ts`,
     `ci-push-range.mjs`, `docs-leg.mjs`, `release-ci-run.mjs`, `release-guard.sh`, `gitleaks-selftest.sh` and `playwright-flaky.mjs`.

   Executors never merge their PRs. Release decisions, paid eval and the npmjs account stay owner-only.
   Green Dependabot patches and minors ride the train by tier. Check workflow pins (high)
   against upstream tags. Majors await the owner. After two red runs, close with a card.
1. Review the diff as soon as the PR opens, never after CI; post `reviewed <full sha>` on the PR.
   That comment means "approved to merge at this SHA", and the train reads it as a gate: its
   FIRST line is exactly `reviewed <full sha>` (further lines may follow; a second line names the reviewing model), posted by the owner or a
   collaborator, and the newest wins (`withdrawn <sha>`: `cloud.md`). A review that asks for fixes is
   worded otherwise, never `reviewed <sha>: …`.
   Just before merging (for a train, before `--land`, on every member and the train's PR), read every
   comment again, whoever reviews: a must-fix finding that is neither fixed nor answered by its
   reviewer or the owner blocks the merge, whatever another review concluded.
2. **The train**, for several PRs that are reviewed and green, or any PR that is BEHIND. (A single
   up-to-date green PR may still merge directly: `gh pr merge <n> --merge --match-head-commit <full
   40-character sha>`, a merge commit, since a squash or rebase re-creates allowlisted gitleaks lines.)
   1. Build: dispatch `train.yml` with `mode=build` and `prs=<pr> [<pr>…]` (`dry_run=true` first if in
      doubt); the jobs' logs hold the script's output (train PR, focus, `law 3:` line; `train.yml`'s
      header has the REST calls to find it). What it refuses, merges, drops and prints: the header of `scripts/merge-train.mjs`.
   2. While CI runs: red-team the train head with the printed focus block (step 4) and post `reviewed
      <train head>` on the train PR, unless its `law 3:` line says none is needed.
   3. The coordinator, never an executor that authored a member, dispatches `train.yml` with `mode=land`
      and `prs=<train pr>` (the script's `--land <train pr> --wait`), the train PR number the build printed. It re-derives every member fact from
      GitHub and git, refuses unless every pin, review and check-run still holds, merges with
      `--match-head-commit`, and cleans up the members GitHub marked MERGED.
   - **Red train:** read the failing job (`gh run view <id> --log-failed`). If one member is clearly the
     cause, `mode=abandon` with the train PR (`--abandon`) and build again without it; if not, halve. `main`
     moved before landing (`--land` says "rebuild"): abandon and build again (a dispatch that waited behind
     a run while `main` moved stops with "dispatch again": do so); the members' reviews hold,
     the new train head needs its own unless `law 3:` says not.
3. **A PR dropped from a train** (if it conflicted with an earlier member, first let that member land),
   or one landing alone while BEHIND: dispatch `.github/workflows/sync.yml` with the PR number (its header
   has the call). It pushes only a fully resolved merge and lists hand conflicts in the log and the PR.
   For conflicts or a local sync, run `npm run sync:main -- --push` in the PR's worktree. Never use
   `gh pr update-branch` as it stales generated artifacts. Root and package changelogs require additions
   under `[Unreleased]`. Only for deliberate history edits labelled `changelog-exempt`, start with
   `npm run sync:main -- --push --changelog-exempt`. On exit 2, resolve and stage the files, then run
   `npm run sync:main -- --continue`. Wait for CI on the new head,
   red-team the merged head with the focus block it printed (step 4); post `reviewed <new full sha>`
   (if `law 3:` says no review, the coordinator checks `reviewed <pre-sync head>` is the newest
   approval, no `withdrawn` is newer, then posts the printed re-pin); board the next train, or merge with
   `--match-head-commit <new full sha>` once the required checks pass.
   A later push voids the pin. Several PRs BEHIND board a train, not one sync each.
   Before waiting on checks, check `mergeable` (`gotchas.md` § PRs & CI: a conflicting PR runs no CI).
4. A PR that merged `main` after its review is red-teamed again on the merged head, and so is a train
   head, unless law 3 exempts it: a clean merge with no shared file can still break it. The brief
   includes the focus block `sync:main` or the train printed.
5. PRs touching the same records (`CHANGELOG.md` `[Unreleased]`, handoff, cards) board one train, or are
   STACKED: the next branches from the previous PR's head and, once that merges, runs `npm run sync:main
   -- --push`, then step 4, then the coordinator re-pins (step 3). A stacked PR (base not `main`) cannot
   board a train.

## Release

`.claude/commands/release-check.md` is the checklist, the gate order (its items 5 and 6) and the human
steps. `release.yml` publishes the MCP shim (npm and registry), `@chanmeng666/arch-plan`, archlang-3d, archlang-markdown and
the MCPB bundle in their own jobs after the core, so a failure in one never blocks another; a step that fails after npm has
published is finished by re-running the run (idempotent). The owner says "release" for each release;
the agent then runs the whole path (release PR, tag, publish, Marketplace, Open VSX) and reports. A PR
merged after a release reaches the npm and Marketplace pages only at the next one.

## CLI contract

Every command takes `--json` (result on stdout, messages on stderr) and `-` for stdin. Exit codes:
`0` ok · `2` user-source error · `1` IO/internal · `3` bad usage · `4` stale source (`--expected-hash`). `arch manifest` prints the whole
CLI as data; `arch <cmd> --help` is rendered from `src/manifest.ts`. `-f svg|dxf|txt|json|pdf|png`
(`pdf`/`png` need the optional deps). `--accessible --annotate` gives the element controls;
`--accessible` alone stops at `<title>`/`<desc>`.
