# Working from a cloud thread

A Claude Code cloud session (a Claude Projects thread or claude.ai/code) works on a fresh Linux VM
cloned from GitHub. It reads `AGENTS.md`, `.claude/rules/`, skills and agents like a local session,
but several local guardrails do not come with it. This page lists what is missing and the rules
that replace it. A thread on the owner's machine (Remote Control) is a local session: none of
this applies to it.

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
- An iron law (`iron-laws.md`), raising a size budget, regenerating the dataset canary.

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

## Usage

Cloud work counts against the plan's model usage. These limits are owner rulings (product-roadmap
`rulings.md`, cloud-first split; the review-model rule, RM-D171):

- At most 3 threads at once unless the owner says otherwise; one thread per card.
- New work after a thread has sat idle for more than an hour goes to a fresh thread with a short
  handoff: resuming an old thread re-reads its whole conversation.
- Attach only this repo to the project. Every attached repo's `CLAUDE.md`, rules, skills and agents
  load into every thread; a thread that needs a private repo adds it to itself.
- Review and red-team subagents never run on Fable: they run on the cheapest model that really does
  the review. How the coordinator applies it: Sonnet for mechanical checks (a train head equals its
  reviewed members; a lockfile-only patch bump; a records diff), Opus for judgement.
