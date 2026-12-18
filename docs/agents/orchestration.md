# Orchestration notes

For the coordinator (the session that plans, dispatches executors, reviews and merges). An
executor reads `AGENTS.md`, `gotchas.md` and the rule for its paths; it reads this file only when its
card says it is also the coordinator. Hard rules stay in `AGENTS.md`; owner decisions in `iron-laws.md`;
merge procedure and the CI job map in `commands.md`. Notes that hold only on the owner's machine
(memory limits, the heavy lock, the shared primary checkout, junctioned worktrees, Claude in Chrome,
off-site messages) are in `archlang-lab/agents/local-machine.md`.

## Starting and closing a task

Read the matching path rules even when the client does not load them automatically. Check the
remote default branch, open PRs and worktrees before changing a file. Preserve pending work.
Use `npm run -s lookup -- next` for the handoff, `order` for the queue and exact ids for
requirements. Reconcile the premise with merged changes and tests before scheduling a fix.

Triage each new issue and external PR. Link actionable work to a card and schedule it promptly,
or close it with a reason. Check the ruling and outbound authority before replying. Keep
proposals, decisions, implemented behaviour and published versions distinct. In a handoff, name
the checkout and changed files, evidence, open decisions and which delivery steps actually ran.

## Dispatching an executor

- **A worktree agent starts at `main`**, whatever branch the coordinator is on (`isolation:
  "worktree"` checks out the default branch). The card names the integration branch (default `main`);
  the executor's first step is `git fetch` and re-pointing its branch to it, and the coordinator checks
  each worktree's base with `git merge-base --is-ancestor <integration> HEAD` before merging.
- **A fix round is an executor too**: write the coordinator's rulings to a file in the scratchpad
  (`coord-round<n>-rulings.md`) and resume the executor with a pointer to it, so nothing is lost while it queues.
- **Name the reading in the brief**: the card lists every doc beyond `AGENTS.md`, `gotchas.md` and the path rule
  that the executor needs (architecture, testing § 2–3, a recipe); the agent definitions only default to the three.
- **Check the card's premise before dispatching**: read what merged since the card was written; a card can
  describe work an earlier PR already did. An executor that finds this reports and stops; the real residue becomes a new card.
- **The limits every card repeats**: `npm run check:quick` once per stable tree, at the end (plus
  `npm run docs:build` after a docs edit), started with `run_in_background`. The executor
  ends its turn with an interim note naming what it waits for (not its report), is woken by the completion
  notification, finds the `check:quick EXIT=<code>` line (none: the run failed or was killed) and only then
  reports; it never polls the log with `sleep` loops nor reruns on an unchanged tree. An interim note with
  no report after it: resume the executor with `SendMessage`. Heavy commands are CI's (AGENTS.md); heavy
  local commands go one at a time; never edit `docs/plans/*/cards.md` (adjacent card
  headings conflict on every merge; the coordinator records status in a records PR); no push or tag unless
  the card says so.
- **A non-Claude executor (the Codex CLI) loads no `.claude/` hook, rule or agent definition.** Its brief
  carries what those would enforce: the local gate is only `npm run check:quick` (plus the build it needs and
  `npm run docs:build`); vitest, e2e and `npm run check` are CI's; no assertion is deleted or weakened to follow a
  move (re-point a positive control instead, and say so); scratch goes only to the named directory, nowhere else;
  it does not edit `cards.md`; a docs page edit checks the page's meta in `docs-site/.vitepress/config.ts`.
  Its branch gets the same fresh-context Claude review as any executor's. Invocation and model choice:
  `archlang-lab/agents/local-machine.md`.
- **A hook's block is final; say so in every brief.** Briefs forbid wrappers, other shells, env vars and
  `#allow-local-heavy` to get past any hook (what the hook cannot see: its header), and reviewers read the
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
  owner has sanctioned it for that change, the coordinator runs the scoped update (`vitest run -u` naming the
  snapshot files, unfiltered; `UPDATE_GOLDENS=1` for `test/visual.test.ts`), reads every changed line, and commits
  it separately with what moved and why.
- **Run cards whose files are disjoint in parallel**; cards that re-pin the same goldens stay serial.
- **Take new card and ruling ids from `origin/main`**, never from the primary checkout, which lags. When
  another session is live (ListAgents), claim the ids by message before writing them. A rebase that
  conflicts in `cards-index.md` or `rulings-index.md` takes main's side and reruns `npm run gen:roadmap-index`.
- **Reproduce a reporter's claim on a fresh build**: a worktree's own `npm run build`, not the primary's
  `dist/`, which can predate the syntax the issue uses.
- **How a day's work continues**: take the first `todo` card of the lowest open wave, honour
  `depends`, dispatch one executor into a worktree from `main` with the card text plus the finding's
  section from the audit report. Merge by tier (`scripts/risk-tier.mjs`; `commands.md` § Merging a PR).
- **Review depth**: a medium PR gets one fresh-context review against `REVIEW.md` and one fix round, a
  second round only for a new mechanism; CI reds found during a round are folded into it. Every
  pure-move PR repoints the source-text guards.
- **A worktree branch can track `origin/main`**, so push with an explicit `HEAD:<branch>`. A reviewer's
  `scratchpad/` left inside a worktree fails CI's lint step, and must not be staged.
- **Two actors in one worktree share one checkout.** A reviewer's `git checkout -b probe` silently
  redirects the other's commits. Verify a branch from a separate checkout (or `git -C`), and re-read
  an agent branch's tip with `git rev-parse` before merging it.

## Merging and CI

- **Land reviewed PRs with the train**: `npm run train -- <pr> …`, then the red team on the train head
  (unless law 3 waives it), then `npm run train -- --land <train pr> --wait` (`commands.md` § Merging
  a PR). One train at a time across sessions (filter open PRs on `headRefName` starting `train/` before any merge
  to `main`): a second train's base goes stale when the first lands, and `--land` then says "rebuild".
  `--land` and `--abandon` remove the train's worktree, so never delete one by hand. `npm run sync:main`
  is in `.claude/settings.json`'s allow list; `npm run train` is not, so outside bypass mode each use asks
  (its `--land` merges into `main`).
- **`gh pr checks <n> --watch --fail-fast` has exited early on the informational Benchmark job.**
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

- **`publish-openvsx.yml` builds the ref it is dispatched on**, and a version cannot be withdrawn: dispatch the tag, `--ref v<version>`, or code merged after the release ships under the released number.
- **Pushing `main` deploys the docs; only a `v*` tag moves npm.** A merged, unreleased language
  feature makes `archlang.uk` document syntax `npx @chanmeng666/archlang` cannot parse. Say so when
  you land one without releasing it.
- **(MCP registry) Search matches server names only**, so the 100-char `description` says what the
  server is for.
- **The hosted MCP's precise rate guard is a zone WAF rule in the Cloudflare dashboard**
  (`mcp abuse guard`, ADR 0026 "Addendum: production"). The Worker's own bindings count per server,
  so the repository alone shows a limit that does not hold; the WAF rule covers every path on the host.
