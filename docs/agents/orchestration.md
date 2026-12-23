# Orchestration notes

Executors read the Executor contract below. The remaining sections guide the coordinator.
Hard rules stay in `AGENTS.md`, owner decisions in `iron-laws.md`, and the
merge procedure and the CI job map in `commands.md`. Executors run in cloud sessions: lanes, setup,
the rules no hook enforces and the owner-only list are in `cloud.md`.

## Starting and closing a task

Read the matching path rules even when the client does not load them automatically. Check the
remote default branch and open PRs (a draft PR claims its card) before changing a file. Preserve pending work.
Use `npm run -s lookup -- next` for the handoff, `order` for the queue and exact ids for
requirements. Reconcile the premise with merged changes and tests before scheduling a fix.

Triage each new issue and external PR. Link actionable work to a card and schedule it promptly,
or close it with a reason. Check the ruling and outbound authority before replying. Keep
proposals, decisions, implemented behaviour and published versions distinct. In a handoff, name
the checkout and changed files, evidence, open decisions and which delivery steps actually ran.

- **A public reply states the owner's choice in the option's own words**: "deferred" never becomes
  "not planned", and the only reasons given are ones a ruling or design doc records (grep `rulings.md`,
  `handoff.md` and the design docs first). Before replying on an issue, check for an open linked PR.
- **Work that waits on an outside contributor gets no watcher**: write the exact next step into the card
  or `handoff.md`, then stop; check once when a session next touches the item.
- **Review an outside PR against its card's proof and forbid lines, not only CI**, on a freshly fetched
  head; try the worst mixed case by hand; after merging, re-read the issue thread. Thank the contributor;
  never promise a release date.

## Executor contract

- Read `AGENTS.md`, `docs/agents/gotchas.md`, `docs/agents/iron-laws.md` and matching path rules.
  For core or cross-module work read `docs/agents/architecture.md`. For a new lint rule, element,
  fixture family, CLI flag or MCP tool read the matching file in `.claude/commands/`.
- Work on one card in your own checkout and branch (`claude/`, `codex/` or `grok/` by platform), never
  `train/*`. Fetch origin and verify
  the named integration tip (default `origin/main`) against the brief. Provision the branch
  from that tip. In a fresh, clean checkout with no pending work, create the task branch there with `git switch -c <new-branch> <tip>`
  before editing. Never reset an existing branch. Confirm `git merge-base --is-ancestor <tip> HEAD`.
  On a wrong tip, unexpected commits, conflicting edits or a false premise, stop and report.
- Stay in scope. Leave `docs/plans/*/cards.md` to the coordinator. Diff each moved body against
  its original. Preserve instruction budgets and assertions. For digest or golden movement
  read `docs/testing.md` § 2–3 and explain the change. Never bless it to pass.
- Run `npm run check:quick` once per stable tree at the end (after `bash scripts/cloud-setup.sh`),
  plus `npm run docs:build` for docs or docs-site edits. With background execution, leave an
  interim note and resume on notification. No sleep polling or hook bypass. Missing
  `check:quick EXIT=<code>` means an incomplete run. Leave CI-only work to CI.
- Commit or push only with explicit authority for each. Use Conventional Commits and the
  supplied attribution. Never merge or tag. Return files, findings, omissions, commit log and
  `git diff --stat` against the named tip, plus raw evidence: the gate's command, exit, pass/fail/skip
  counts, every FAIL and every vitest Error by name (an unhandled error can fail a run with zero
  failed tests); `git status --short`; after a push, the pushed head SHA, then end the turn: the
  coordinator reads the check-runs on that head and, per required check, which steps actually ran, not
  just the conclusion (Grok Build waits for CI once). Keep
  independent results after a failure and mark missing, pending or skipped evidence as such.
  Verification alone never edits, fixes or publishes.
- A question is text, never a choice form (the coordinator's answer cannot reach one): write
  `NEED-DECISION: <question>`, the options and your recommendation, then end the turn. A golden update, a wider scope
  or a new dependency is always such a question.

## Dispatching an executor

- Give each executor the contract, exact integration ref and scope. Recheck ancestry before merge.
  Resume an executor that left only an interim note after its check finished.
- **A fix round is an executor too**: write the coordinator's rulings to a file in the scratchpad
  (`coord-round<n>-rulings.md`) and resume the executor with a pointer to it, so nothing is lost while it queues.
- Check the card against merged work before dispatch. Name additional reading and evidence.
- **A non-Claude executor (Codex or Grok, and any Claude session with more than this repository attached)
  loads no `.claude/` hook; Codex and Grok load no agent definition either.** Its brief
  carries what those would enforce: the session's gate is only `npm run check:quick` (plus the build it needs and
  `npm run docs:build`); vitest, e2e and `npm run check` are CI's; no assertion is deleted or weakened to follow a
  move (re-point a positive control instead, and say so); scratch goes only to the named directory, nowhere else;
  it does not edit `cards.md`; a docs page edit checks the page's meta in `docs-site/.vitepress/config.ts`.
  Its branch gets the same fresh-context Claude review as any executor's. `cloud.md` § Rules no hook
  enforces here is the list to paste.
- **A fix list that says "restore main's bytes" for a generated-looking file names the test or generator
  that owns it**, or says none was found (grep `test/` and `tools/` first): a "hand patch" once was a picture
  a site test requires to equal a generator's output, and the revert reddened CI.
- **Before promising or dispatching a change to a scan, gate, budget, allowlist, ignore file or hook**, read
  `REVIEW.md`'s blocker list and the file's own header. "Small and reversible" does not make a loosening
  the coordinator's call: put it to the owner with the residual risk; a loosening the owner delegates is
  recorded as delegated, and the old state stays restorable.
- **A review fix that adds a "check against all the others" loop proves it bounded with a work-count test**
  (a regex: timed on about 200 kB, `REVIEW.md`): such a fix once made a source under 1 KB compile for minutes.
- **A read-only brief that allows the CLI says where output goes** (stdout or the agent's scratch, never the
  repository): `archlang compile <file> -f json` without `-o` writes beside the source, and a per-level probe
  rewrites committed SVGs. Run probes on a copy; read `git status --short` after the agent returns.
- **Settle a fact dispute with a measurement of a different shape, not agreement or a rerun**, and check the
  arithmetic of a cause a card states before building on it.
- **A hook's block is final; say so in every brief.** Briefs forbid wrappers, other shells, env vars and
  `#allow-local-heavy` to get past any hook (except the update command below, when the brief gives it; what the hook cannot see: its header), and reviewers read the
  executor's wrapper scripts and logs.
- **A change that moves a boundary** (a hook, a scan or allowlist config, a merge or CI-proof script)
  puts the adversarial case table in the brief as a done-criterion: the executor runs every case through
  the old and the new version and reports each verdict that became more permissive as intended or as a
  defect; a review starts from that table instead of rebuilding it.
- **A card that touches the compiler path** (the core the playground's compiler or embed chunk
  bundles) tells the executor to run `npm run size:embed` (`commands.md` § Non-obvious scripts) on its
  base and on its branch, and to put both embed-path totals in the PR body; no scratch copy of the walk.
  Two such cards compete for the same few hundred bytes under the embed, compiler and first-use ceilings:
  each stops at a ceiling (a raise is the owner's, and an embed raise is its own re-take PR: `iron-laws.md`).
- **An executor that may wait long writes a state file first** (what is done, what remains): a CI-length
  wait, not a `check:quick` run, which takes minutes and from which the harness wakes it. When one
  says so, or stops at a usage limit, or comes back after its context compacted, resume it with
  `SendMessage`, restate the card, the branch, the PR and what is left, and take over from raw `git`, not
  its judgement. Name every scratchpad file after the card or agent (`state-rm1.3a.md`, never
  `state.md`): parallel agents share the scratchpad and have overwritten each other's files.
- **A fix round may rewrite a pinned law to match its own code.** Its brief asks for every pre-existing
  assertion it changed (old value, new value, why), and the coordinator's mechanical check lists the removed
  `expect(` lines of the whole PR against `main`, not only the round's delta. A law pinned on `main` comes back
  verbatim unless an owner ruling changes it; a test the same PR added may change with the design.
- **A corpus proof covers every plan the tests compile**: the tracked `.arch` files and the inline sources in
  `test/tables/*.ts` and test helpers. `check:quick` runs only the nearest tests, so law tables and source-text
  guards (a test that reads a comment in `src/`) may first go red in CI; read that run's failures before a fix round.
- **Snapshots and PNG goldens a drawing change moves**: the executor lists the entries and leaves them. When the
  coordinator has decided it for that change, the card's session runs the scoped update
  (under the owner's RM-D400: `vitest run -u … #allow-local-heavy RM-D400`, naming the snapshot files, unfiltered; `UPDATE_GOLDENS=1` for `test/visual.test.ts`), reads every changed line, and commits
  it separately with what moved and why.
- **Run cards whose files are disjoint in parallel**; cards that re-pin the same goldens stay serial.
- **Take new card and ruling ids from `origin/main`**, never from a checkout that may lag. When
  another session is live, claim the ids with the coordinator before writing them. A rebase that
  conflicts in `cards-index.md`, `rulings-index.md` or their `.json` twins takes main's side and reruns `npm run gen:roadmap-index`.
- **Reproduce a reporter's claim on a fresh build** of current `origin/main`, never an older `dist/`,
  which can predate the syntax the issue uses.
- **How a day's work continues**: take the first `todo` card of the lowest open wave, honour
  `depends`, dispatch one executor on a branch from `main` with the card text plus the finding's
  section from the audit report. Merge by tier (`scripts/risk-tier.mjs`; `commands.md` § Merging a PR).
- Give the reviewer (a new cloud session, or `redteam`) a matching read-only checkout, full head and base SHAs, card or re-review
  focus, diff including moved originals and available CI step evidence. Supply large diffs as
  readable files outside the checkout. The coordinator obtains git and CI data and checks
  anything still pending before merge. Select Sonnet for mechanical checks and Opus for
  judgement, never Fable. When a cheaper review missed a real defect, that class of check goes back
  to Opus, and the report says so.
- **Review depth**: a medium PR gets one fresh-context review against `REVIEW.md` and one fix round, a
  second round only for a new mechanism; CI reds found during a round are folded into it. Every
  pure-move PR repoints the source-text guards.
- **A branch can track `origin/main`**, so push with an explicit `HEAD:<branch>`. A reviewer's
  `scratchpad/` left inside a checkout fails CI's lint step, and must not be staged.
- **Two actors in one checkout share it.** A reviewer's `git checkout -b probe` silently
  redirects the other's commits. Verify a branch from a separate checkout (or `git -C`), and re-read
  an agent branch's tip with `git rev-parse` before merging it.

## Merging and CI

- **Land reviewed PRs with the train** (`commands.md` § Merging a PR): build, then the red team on the
  train head (unless law 3 waives it), then land. One train at a time across sessions (filter open PRs on
  the head branch starting `train/` before any merge to `main`): a second train's base goes stale when the
  first lands, and landing then says "rebuild".
- **After pinning a merge or a train, start the next item that does not depend on it**; wait only on a real
  dependency.
- **Read `main`'s push run and the PR's state, decide, then merge in a separate command.** Tier the final
  head just before merging (a late fix round can touch a high-tier path); a scripted merge aborts while a
  `train/*` PR is open, printing the list is not enough.
- **The same job red on consecutive `main` runs with code that cannot reach it: measure, do not rerun.**
  Repeat the case N times and count; declare `--fixes-red-main` only for the real fix.
- **A dormant branch with unmerged commits and no PR becomes the tag `archive/<branch>` before it is
  deleted**, so SHAs cited in docs stay reachable; a merged or closed PR's branch is deleted outright.
  From a cloud session both steps are the owner's (the proxy refuses tags and branch deletions).
- **A dependency bumped by hand keeps Dependabot's 7-day cooldown**: `npm install <pkg> --before=<today
  minus 7 days>`, and check the publish date of each package added or changed. Every merge that changes
  `.github/dependabot.yml` starts a Dependabot run that rebases its PRs: batch such edits.
- **`gh pr checks <n> --watch --fail-fast` (where GraphQL works) has exited early on the informational Benchmark job.**
  Watch without `--fail-fast`, then read every conclusion with
  `gh api repos/<owner>/<repo>/commits/<sha>/check-runs`. Right after `gh pr create` the checks may not be
  registered yet: before merging, confirm `mergeStateStatus` is `CLEAN`.
- **`gh pr merge --match-head-commit` needs the full 40-character SHA**; a short one fails the
  merge, and a branch delete `;`-chained after it then closes the PR unmerged. The merge deletes
  the branch (`--land` keeps, and reports, a member branch that moved after the pin or that another open
  PR uses as base or head): never delete it by hand.
- **When two open PRs share a data shape** (a manifest, a JSON schema, a component's props), land them in
  one train: a break only on a main-only leg (Node 18, Node 20, Windows) is not caught by an ordinary PR.
- `scripts/risk-tier.mjs` puts `docs/agents/commands.md`, `docs-site/public/_headers`, `_redirects`, any
  `server.json` and the root `package.json` in the high tier: keep such a line out of an otherwise
  medium PR and land it separately.
- **A closing keyword (`close`, `fix`, `resolve` and their forms, then `#<n>`) in a PR's title, body or
  commits closes that issue when the PR merges.** Post the issue's reply before merging, and write
  "for #<n>" when the merge should not close it.

## Releases, registries and hosting

- **`publish-openvsx.yml` builds the ref it runs on**, and a version cannot be withdrawn: the tag's push starts it; to retry, dispatch the tag, `--ref v<version>`, or code merged after the release ships under the released number.
- **Pushing `main` deploys the docs; only a `v*` tag moves npm.** A merged, unreleased language
  feature makes `archlang.uk` document syntax `npx @chanmeng666/archlang` cannot parse. Say so when
  you land one without releasing it.
- **(MCP registry) Search matches server names only**, so the 100-char `description` says what the
  server is for.
- **The hosted MCP's precise rate guard is a zone WAF rule in the Cloudflare dashboard**
  (`mcp abuse guard`, ADR 0026 "Addendum: production"). The Worker's own bindings count per server,
  so the repository alone shows a limit that does not hold; the WAF rule covers every path on the host.
