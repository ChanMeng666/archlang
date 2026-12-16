# Working from a cloud thread

A Claude Code cloud session (a Claude Projects thread or claude.ai/code) works on a fresh Linux VM
cloned from GitHub. It reads `AGENTS.md`, `.claude/rules/`, skills and agents like a local session,
but several local guardrails do not come with it. This page lists what is missing and the rules
that replace it. A thread on the owner's machine (Remote Control, or the project's **+** → Work
locally) is a local session: none of this applies to it.

## What a cloud thread lacks

- **Treat `.claude/settings.json` as absent**: the Projects docs say its hooks
  (`.claude/hooks/local-gate.mjs` among them), permission and deny rules and env do not apply in a
  cloud thread, and `.mcp.json` does not load. If a hook does fire, obey it.
- **The owner's personal memory is not there.** Project memory and project instructions are.
- **GitHub sees the owner.** Git and `gh` go through a proxy with the owner's own credentials, so
  GitHub cannot tell the thread from the owner. The proxy refuses tag pushes, branch deletions and
  GraphQL: `gh pr …` and `npm run train` fail; `gh api` (REST) works. REST can still create a tag
  or a Release, dispatch a workflow (`release.yml` has `workflow_dispatch`) or delete a branch: the
  proxy's refusals are not a wall against those, only the rules below are.
- **Private repos** (archlang-lab, archcanvas, archcanvas-lab, archcanvas-growth) are only there if
  the thread's task attached them.

The hard walls left are branch protection on `main` (PR required, admins included, no force push,
required checks) and the proxy. Everything else below is a rule the thread keeps itself.

## Owner-only: stop and hand back

- Create, push or delete a tag (a `v*` tag publishes through `release.yml`); create a GitHub
  Release; dispatch `release.yml`, `publish-openvsx.yml`, `eval-live.yml` or any publish workflow.
- `npm publish`, and anything on npmjs, the VS Code Marketplace, Open VSX, the OpenAI or Claude
  directories, Hugging Face, Google Search Console, DigitalOcean or Neon.
- `eval:live`, `eval:fidelity-live`, `dataset:model-authoring -- submit`.
- Repo settings, rulesets, branch protection, environments, secrets, webhooks, Actions permissions,
  approving a pending deployment.
- Pushing `main`, force-pushing, rewriting history, deleting a branch the thread did not create.
- An iron law (`iron-laws.md`), raising any budget, size or file cap or baseline (the `spec.llm.md`
  cap included), regenerating the dataset canary.

## The local gate without the hook

- `npm ci` first; `npm run build` when a step needs `dist/`.
- Prove a change with `npm run check:quick` (+ `npm run docs:build` after a `docs/*.md` edit) and
  the CLI (`archlang compile|describe|lint --json`), then push the branch and read the PR's CI.
- CI runs them, never the thread (nor through a wrapper): vitest directly, `npm test`, `check`, `check:drift`,
  `typecheck:all`, `check:3d`, e2e, bench, Playwright. Only CI green is merge evidence.
- Moving a golden is the owner's (`vitest -u` is the owner's update command, `gotchas.md`): hand it
  back; never bless a golden to green a suite. Never hand-edit `dist/` or a generated file.

## Merging

- Tier with `node scripts/risk-tier.mjs`. Low: merge on green CI. Medium/high: one fresh red-team
  review first (`redteam`, model per Usage below), at most 2 rounds; leftover findings become
  backlog cards.
  Then approve at the reviewed head, as `commands.md` § Merging a PR asks, over REST:
  `gh api repos/ChanMeng666/archlang/issues/<n>/comments -f body="reviewed <full 40-char head sha>"`.
  The first line stays exactly that; a second line names the reviewing model.
  The train refuses a medium or high PR without it.
- Read a PR with `gh api repos/ChanMeng666/archlang/pulls/<n>` (`head.sha`, `mergeable_state`) and
  its CI with `gh api repos/ChanMeng666/archlang/commits/<sha>/check-runs`.
- Before any merge, list open PRs (`gh api "repos/ChanMeng666/archlang/pulls?state=open"`); never
  move `main` under an open `train/*` PR.
- A single PR that is up to date with `main` and green may merge directly:
  `gh api -X PUT repos/ChanMeng666/archlang/pulls/<n>/merge -f sha=<full 40-char head sha> -f merge_method=merge`.
  A PR behind `main` is brought up to date with `npm run sync:main -- --push` in its worktree
  (never GitHub's branch update, which stales generated artifacts;
  `commands.md` § Merging a PR), then waits for CI on the new head and, at medium/high, a fresh
  `reviewed` line (or the re-pin its `law 3:` line prints).
- Several code PRs waiting at once ride the train (`commands.md` § Merging a PR): report them ready;
  the train runs on the owner's machine. Do not rebuild the train in REST.
- Once a PR merges or closes, stop watching it: a watched PR wakes the thread and spends usage.

## Releases: the cloud prepares, the owner's machine ships

- A cloud thread may prepare the release PR: target version from npm and tags (never a doc),
  `CHANGELOG.md` section, version bump, `npm run release:pin`, `npm run gen:all`, `check:quick`.
  It stops at "ready to release vX.Y.Z" and does not merge that PR.
- After the owner's yes for that release, a thread on the owner's machine follows
  `.claude/commands/release-check.md`: merge, tag, watch `release.yml`, dispatch
  `publish-openvsx.yml` (VS Code Marketplace and Open VSX, tokenless), the OpenAI directory upload
  through Claude in Chrome. One yes covers one release.
- There is deliberately no tag ruleset. `scripts/release-guard.sh` publishes only a tag that equals
  `v` + `package.json`'s version, on a commit of `main` whose required checks are all green and whose
  `CHANGELOG.md` has that version's heading, so a stray tag publishes nothing new; a ruleset cannot tell the thread from the owner (same identity), so it would have to
  be switched off by hand for every release; and the one open window (release PR merged, tag not
  yet pushed) is closed by the cloud never merging a release PR.

## The project: coordinator and threads

How the coordinator runs the project (its own practice, not an owner ruling). Product behaviour is as
the Projects docs describe it at the time of writing; the UI labels may move.

- The project's chat is the coordinator: it dispatches, tracks and records, and writes no code.
  Each piece of work is a thread, its own cloud session with its own context, branch and PR; the
  Overview pane lists threads by state. One card = one thread = one branch = one PR; follow-ups on
  the same card go back to that thread.
- Project instructions (Project settings > General) are read by threads started after the edit.
  Project memory (Project settings > Memory) holds durable facts, never PR state: the live state is
  the product-roadmap `handoff.md`.
- Before a delegated decision, quote the owner rulings already on the card, `rulings.md` and the
  PR's comments; a delegated decision never contradicts one.
- If PR auto-fix is on for a thread's PR, the thread wakes on a red CI or a review comment and
  pushes a fix. Turn it off for that PR (the docs put it in the PR's ⋯ menu in the thread's Changes
  card) or tell the thread to stop watching *before* posting `reviewed <sha>`, since that comment
  itself can wake the thread. After the pin the thread pushes nothing except `sync:main` as
  § Merging says (then a fresh pin); a red CI is reported to the coordinator, not fixed silently.
- Resolve a thread once its PR merges or closes (thread menu → Resolve).

## Working alongside a local session

- The owner's machine is a second lane, not a mirror: a local session has the hooks, deny rules,
  `.mcp.json` and the owner's personal memory, and runs the train, releases, Chrome work and the
  private lab pushes.
- A local session reaches the project in three ways: the owner types `/send-to-project` in it to
  post one message to the coordinator (a Claude Code command, not in the Projects docs; it needs
  Remote Control); the Projects docs' "Continue in project" for a connected session; or it pushes a
  branch and names it in the project chat (always works). The
  project reaches the local side through GitHub: PRs, their comments and `handoff.md`.
- The lane table in `handoff.md` says which files each lane owns; a lane stays out of another
  lane's files. A cross-lane change that happens anyway: whichever merges first stands and the other
  syncs (owner ruling RM-D194). Only one train runs at a time across all sessions.

## Usage

Cloud work counts against the plan's model usage. These limits are owner rulings (product-roadmap
`rulings.md`, cloud-first split; the review-model rule, RM-D171):

- At most 3 threads at once unless the owner says otherwise; one thread per card. The local machine
  runs at most two executors besides (RM-D194).
- New work after a thread has sat idle for more than an hour goes to a fresh thread with a short
  handoff: resuming an old thread re-reads its whole conversation.
- Attach only this repo to the project. Every attached repo's `CLAUDE.md`, rules, skills and agents
  load into every thread; a thread that needs a private repo adds it to itself.
- Review and red-team subagents never run on Fable: they run on the cheapest model that really does
  the review. How the coordinator applies it: Sonnet for mechanical checks (a train head equals its
  reviewed members; a lockfile-only patch bump; a records diff), Opus for judgement.
