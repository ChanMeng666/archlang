# Orchestration notes

For the coordinator (the session that plans, dispatches executors, reviews and merges). An
executor reads `AGENTS.md`, `gotchas.md` and the rule for its paths; it reads this file only when its
card says it is also the coordinator. Hard rules stay in `AGENTS.md`; owner decisions in `iron-laws.md`;
merge procedure and the CI job map in `commands.md`.

## Dispatching an executor

- **A worktree agent starts at `main`**, whatever branch the coordinator is on (`isolation:
  "worktree"` checks out the default branch). The card names the integration branch (default `main`);
  the executor's first step is `git fetch` and re-pointing its branch to it, and the coordinator checks
  each worktree's base with `git merge-base --is-ancestor <integration> HEAD` before merging.
- **A fix round is an executor too**: with two executors running, a red team's findings wait for a slot.
  Write the coordinator's rulings to a file in the scratchpad (`coord-round<n>-rulings.md`) and resume
  the executor with a pointer to it, so nothing is lost while it queues.
- **Name the reading in the brief**: the card lists every doc beyond `AGENTS.md`, `gotchas.md` and the path rule
  that the executor needs (architecture, testing § 2–3, a recipe); the agent definitions only default to the three.
- **The limits every card repeats**: run `npm run check:quick` once, at the end (plus `npm run docs:build`
  after a published `docs/*.md` edit); never the full suite, `check`, `check:drift`, `typecheck:all`,
  e2e or bench locally (the local-gate hook blocks them and CI is the gate); a vitest file, when it
  must run, takes `--poolOptions.forks.maxForks=2 --poolOptions.forks.minForks=1`; executors may
  overlap within safe memory, but heavy commands go one at a time through the heavy lock (the machine froze under three
  parallel test runs); never edit `docs/plans/*/cards.md` (adjacent card headings conflict on every
  merge; the coordinator records status in a records PR); no push or tag unless the card says so.
- **A card that touches the compiler path** (the core the playground's compiler or embed chunk
  bundles) tells the executor to run `npm run size:embed` (`commands.md` § Non-obvious scripts) under
  the heavy lock, on its base and on its branch, and to put both embed-path totals in the PR body
  (RM-D57); no scratch copy of the walk.
- **An executor that may wait long writes a state file first** (in its scratchpad: what is done, what
  remains) before it waits on an asset build or an idle machine; two executors lost their card that way on
  2026-11-11 and reported having none. When one says so, take over from raw `git`, not its judgement.
  Name the file after the card (`state-rm1.3a.md`, never `state.md`): one session's agents share the
  scratchpad, and two overwrote each other's `state.md` the same day.
- **Parallel executors, within safe memory.** The laptop has 15 GB. Dispatch another executor only with at
  least 4 GB free (`Get-CimInstance Win32_OperatingSystem`); below 2.5 GB dispatch nothing new. Run cards
  whose files are disjoint in parallel; cards that re-pin the same goldens stay serial.
- **A hook's block is final; say so in every brief.** Two executors, unasked, ran vitest through a lock
  script's `Invoke-Expression` or `cmd /c`, which `.claude/hooks/local-gate.mjs` did not read. It now reads
  the quoted command of the common launchers and a quoted argument that starts with a heavy call handed
  to a script, but not what a script runs of its own, a shell fed on stdin, `Start-Process`, `node -e`,
  `-EncodedCommand`, `env -S`, a git `!` alias or command text built at run time (`gotchas.md` § Tooling
  & process). Briefs forbid wrappers, other
  shells, env vars and `#allow-local-heavy` to get past any hook, and reviewers read the executor's
  wrapper scripts and logs.
- **Count compiler-path bytes before dispatching.** Two cards that both grow the compiler chunk compete for the
  same few hundred bytes under the embed, compiler and first-use ceilings; have each executor run
  `npm run size:embed` on its base first and stop at a ceiling (a raise is the owner's, and an embed raise is its
  own re-take PR: `iron-laws.md`).
- **Heavy lock** (one heavy command at a time across agents). The lock is the directory
  `D:\.claude-scratch\heavy.lock`: before `check:quick`, `docs:build`, any build or a render, create it with
  `New-Item -ItemType Directory` (atomic: it fails if it exists; retry every 60 s), write `<card> <UTC>` to
  `owner.txt` inside (the time after acquiring, not when the wait began, or a live lock looks stale), run, then delete the directory, pass or fail, ONLY if `owner.txt` still holds your line.
  A lock older than 40 minutes is stale once no heavy process runs. A release executor has priority.
- **Merge train, not a serial queue.** Required checks are strict, so the old serial queue (`mq.sh`, kept in
  `claude-kept/2026-11-10-archlang-roadmap-v2/`) synced and merged one PR at a time; it is superseded, and its
  `gh pr update-branch` step must never run. Land reviewed PRs with `npm run train -- <pr> …`, then the red
  team on the train head, then `npm run train -- --land <train pr> --wait` (`commands.md` § Merging a PR,
  step 2). The build runs `gen:all`: hold the heavy lock. One train at a time across sessions (check `gh
  pr list --search "head:train/"` before any merge to `main`): a second train's base goes stale when the
  first lands, and `--land` then says "rebuild". The train's worktree sits in the primary's
  `.claude/worktrees/train-<stamp>` with a `node_modules` junction; `--land` and `--abandon` unlink it
  and remove the worktree, so never delete one by hand. `npm run sync:main` is in `.claude/settings.json`'s
  allow list; `npm run train` is not, so outside bypass mode each use asks (its `--land` merges into `main`).
- **A worktree that builds the playground** (`npm run size:embed`) junctions `playground\node_modules` to the
  primary's as well as `node_modules` (`gotchas.md` § Tooling & process). After a dependency PR, `npm install` (or `npm ci`) in
  the primary while no worktree gate runs, holding the heavy lock: every junctioned worktree reads that copy.
- **Name every scratchpad file uniquely** (card or agent prefix), not just the state file: parallel agents
  overwrote each other's `pr-body.md`.
- **When the machine is busy, a small edit is committed and reported "gate not run"** rather than held in a
  long wait loop; the coordinator runs the gate later or leaves it to CI.
- **How a day's work continues**: take the first `todo` card of the lowest open wave, honour
  `depends`, dispatch one executor into a worktree from `main` with the card text plus the finding's
  section from the audit report, at most two executors at once (EH-D1; heavy commands still go through
  the lock). Merge by tier (`scripts/risk-tier.mjs`; `commands.md` § Merging a PR).
- **Review depth**: a medium PR gets one fresh-context review against `REVIEW.md` and one fix round, a
  second round only for a new mechanism; CI reds found during a round are folded into it. Every
  pure-move PR repoints the source-text guards.

- **The `alg-*` executors do not push**; the main session pushes and opens the PR, and writes the body if
  the executor did not. A worktree branch can track `origin/main`, so push with an explicit
  `HEAD:<branch>`.
- **The session scratchpad is shared by parallel executors**: give each its own subfolder in the brief. A
  reviewer's `scratchpad/` left inside a worktree fails CI's lint step, and must not be staged.
- **A worktree locked by the running session refuses `git worktree remove`**, even with `--force`. Leave
  it for the session's end rather than removing it with `-f -f`.
- **Two actors in one worktree share one checkout.** A reviewer's `git checkout -b probe` silently
  redirects the other's commits. Verify a branch from a separate checkout (or `git -C`), and re-read
  an agent branch's tip with `git rev-parse` before merging it.

## Merging and CI

- **`gh pr checks <n> --watch --fail-fast` has exited early on the informational Benchmark job.**
  Watch without `--fail-fast`, then read every conclusion with
  `gh api repos/<owner>/<repo>/commits/<sha>/check-runs`.
- **`gh pr checks <n> --watch` right after `gh pr create` can return before the checks register**, and
  the merge is then refused by branch policy. Before merging, confirm `mergeStateStatus` is `CLEAN`.
- **`gh pr merge --match-head-commit` needs the full 40-character SHA**; a short one fails the
  merge, and a branch delete `;`-chained after it then closes the PR unmerged. The merge deletes
  the branch (the repository deletes a merged PR's head branch, and `npm run train -- --land` its members'
  branches, except that `--land` keeps, and reports, a member branch that moved after the pin or that
  another open PR uses as base or head): never delete it by hand (procedure: `commands.md` § Merging a PR).
- **Two green PRs used to break `main` together**; strict protection and a train's tested merge now
  block that. The trap that remains is a break only on a main-only leg (Node 18, Node 20, Windows),
  which an ordinary PR does not run: when two open PRs share a data shape (a manifest, a JSON schema, a
  component's props), land them in one train, and read `main`'s own CI after every merge.
- **CI runs only on PRs whose base is `main`.** A stacked PR gets no CI, and retargeting it to
  `main` fires `edited`, not a run: push a commit (or rebase and force-push) to start one.
- A PR that touches `docs/agents/commands.md` is high tier (`scripts/risk-tier.mjs`), so it needs a
  fresh-context review and the coordinator's judgement: keep such a line out of an otherwise medium PR and land it separately.
- `scripts/risk-tier.mjs` also puts `docs-site/public/_headers`, `_redirects`, any `server.json` and
  the root `package.json` in the high tier, so an SEO or metadata PR that regenerates `_headers`
  is reviewed as high tier even when the rest is docs.
- **A local run that skipped the full suite reports green on what it ran**: on a low-load round the corpus guards and CodeQL fire only in CI, so read a PR's checks before starting the next card.
- **For the owner's rare local run, `npx vitest run --maxWorkers=N` errors in this repo unless `--minWorkers=1` is also given.**

## Releases, registries and hosting

- **`publish-openvsx.yml` builds the ref it is dispatched on**, and a version cannot be withdrawn: dispatch the tag, `--ref v<version>`, or code merged after the release ships under the released number.
- Right after an OIDC publish, `npm view` and jsDelivr can still show the old version for a few
  minutes (the log says "being processed"): wait and re-query the registry; never re-run the release.
- **Pushing `main` deploys the docs; only a `v*` tag moves npm.** A merged, unreleased language
  feature makes `archlang.uk` document syntax `npx @chanmeng666/archlang` cannot parse. Say so when
  you land one without releasing it.
- **(npm) A newly registered trusted publisher lapses unless a publish goes through it within about
  48 hours**; publish a new version of it with the next `v<core version>` tag (a dispatch from `main` is refused by the release guard; `.claude/commands/release-check.md`).
- **(MCP registry) Search matches server names only**, so the 100-char `description` says what the
  server is for; the tool-name lockstep lives in `packages/mcp/README.md`'s tool table
  (`packages/mcp/test/server.test.ts`).
- **The hosted MCP's precise rate guard is a zone WAF rule in the Cloudflare dashboard**
  (`mcp abuse guard`, ADR 0026 "Addendum: production"). The Worker's own bindings count per server,
  so the repository alone shows a limit that does not hold; the WAF rule covers every path on the host.
- **`taskkill` on `workerd.exe` kills every session's `wrangler dev`.** Stop only the process you
  started, by its PID.

## The primary checkout

- **A stale zero-byte `.git/index.lock` in the primary checkout** (left by a killed git process)
  makes `git checkout` and `gh pr merge` fail. Delete it only after confirming no git process runs.
- **The primary checkout can hold CRLF working copies** (`core.autocrlf=true`) that git shows clean;
  byte-digest tests then fail only there. `git ls-files --eol | grep w/crlf` finds them: delete the
  file and `git checkout -- <path>`; never re-pin a digest.

## Browser, site QA and off-site messages

- **The a11y-loop forced-colors pass reports colour-contrast findings that are artifacts.** A finding's
  `passes` array names the passes it occurred in. In Windows high-contrast emulation the browser
  replaces backgrounds, so axe measures the foreground against white and reports about 1.0:1 for any
  coloured button; axe's own documentation excludes `color-contrast` there. Before acting on a
  single-pass finding, read the element's computed colours in a real browser and check the pair with
  `a11y-loop contrast <fg> <bg>`, then audit the live production URL: an identical finding there
  predates the change and is the tool. A finding that lists all five passes, or a reflow-only one,
  has been real.
- **Claude in Chrome's screenshot can time out on platform.openai.com and after a Playground PDF
  download** ("renderer may be frozen"). The page still works: read and drive it with
  `javascript_tool`. A long `#z=` link cannot be retyped by hand; a truncated hash silently shows
  the default example, so check the editor's first line.
- **The Claude in Chrome extension drops after a terminal crash**; the owner reconnects it with
  `/chrome`.
- **Off-site messages are the owner's in practice, not only by rule:** X and LinkedIn paywall a
  message request to someone who does not follow the account, Reddit refuses every agent route
  (extension, HTTP, fetch), and a subagent will not send a message on an approval relayed by
  another agent, so the main session acts on the owner's words itself or hands the item back.
