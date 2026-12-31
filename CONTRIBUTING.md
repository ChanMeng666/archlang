# Contributing to ArchLang

Thank you for your interest in contributing! This guide explains how to get involved.

## How to Contribute

### Reporting Bugs

If you find a bug, please [open an issue](https://github.com/chanmeng666/archlang/issues/new/choose) with:

- Steps to reproduce the problem (the smallest `.arch` source that shows it helps most)
- Expected vs. actual behavior (screenshots or logs help)
- Your environment (OS, and relevant runtime/version)

For a plan on which ArchLang says something other than its docs, the walkthrough below shows each
step.

### Your first contribution: one counterexample

A counterexample is a short plan on which ArchLang does something other than what its docs, a
diagnostic or the language reference says it does. You need the CLI, not the compiler's source.
This walkthrough rehearses a counterexample that was reported and fixed already, so you can run
every step without filing anything.

**1. Check that nobody has it.** Search for the diagnostic code or the file name, here
`W_SCALE_WITHOUT_PAPER`, in three places:

- [issues](https://github.com/ChanMeng666/archlang/issues?q=is%3Aissue+W_SCALE_WITHOUT_PAPER), open
  and closed;
- [pull requests](https://github.com/ChanMeng666/archlang/pulls?q=is%3Apr+W_SCALE_WITHOUT_PAPER),
  open and closed (the merged [#1754](https://github.com/ChanMeng666/archlang/pull/1754) is among
  them);
- the roadmap cards, with `git grep -n W_SCALE_WITHOUT_PAPER -- docs/plans/product-roadmap/cards.md`
  in a clone. Each card is a heading with an anchor, and the heading ends in the card's status:
  `todo`, `doing`, `done`, `parked` or `dropped`. The cards are written in Chinese; codes, paths and
  card ids are not. This hit is in card RM9.211 (`cards.md#rm9-211`), status `done`.

If an open pull request covers it, comment there instead of opening an issue, and do not copy its
list of tasks. A `done` card or a merged pull request means it was fixed: run step 2 on the latest
release, and open an issue only if it still fails, linking that card or pull request. A `todo` card
that no open pull request names is free; a `doing` card is taken.

**2. Reproduce it from an empty folder**, with the released CLI rather than a clone. On Windows, use
Git Bash, or save the file from the link in a browser.

```bash
mkdir counterexample && cd counterexample
curl -fsSLo studio.arch https://raw.githubusercontent.com/ChanMeng666/archlang/ec9f723d27446aa7449c54355dcdd063d4bdedfd/examples/studio.arch
npx -y @chanmeng666/archlang --version
npx -y @chanmeng666/archlang lint studio.arch
```

That commit is `main` just before the fix. Line 3 of the file says "Default lint reports no
warning". The version printed was `1.74.1` when this was written, and the report's first line was:

```text
1 warning in 1 code: W_SCALE_WITHOUT_PAPER ×1
```

**3. Find the minimal diff**: the smallest edit after which the output matches the claim. Here it
is one line, and `lint` on the edited copy prints `✓ ok` with no warning:

```diff
   scale 1:50
+  paper A3
   north up
```

The diff also says where the fault is. The plan really has a scale and no sheet, so the comment was
wrong, not `lint`; the fix ([#1754](https://github.com/ChanMeng666/archlang/pull/1754)) corrected
the comment.

**4. Write it up** in a [bug report](https://github.com/chanmeng666/archlang/issues/new/choose):

```text
Expected: no warning (line 3 of examples/studio.arch: "Default lint reports no warning")
Actual:   1 warning in 1 code: W_SCALE_WITHOUT_PAPER ×1
Command:  npx -y @chanmeng666/archlang lint studio.arch
Version:  1.74.1
Input:    examples/studio.arch at ec9f723
Minimal diff: `paper A3` after `scale 1:50` gives no warning
Licence:  the project's own example (MIT)
```

For a plan you wrote, the licence line says it is your own synthetic plan, shared under the
project's MIT licence, so a maintainer can turn it into a test. Run from a clone, also give
`git rev-parse --short HEAD`: a checkout can print the released version number and still run
unreleased code. When this was written, the clone's `fix` text for this warning already differed
from 1.74.1's.

**When the plan is not yours to publish** (a real address, a client's plan, anything you cannot
share under MIT), send only the codes. The report's first line holds counts and codes and never
quotes the plan; the messages under it do, room labels included. Take it with
`npx -y @chanmeng666/archlang lint plan.arch 2>&1 | head -n 1` (rename the file first if its name
is private), or copy that line by hand, and file Expected, Actual, Command and Version with no input
and no diff. Do not send the plan by email
either. File only what you ran yourself: someone else's plan is theirs to report.

**Taking a sample down.** Edit the input out of your issue or comment, then delete the old revision
from its edit history (the "edited" menu on the post), because earlier revisions stay readable. Only
the maintainer can delete a whole issue: ask through the email in
[SUPPORT.md](SUPPORT.md#removing-a-shared-plan), without repeating the plan. A file in a pull request
stays in its commits after you delete it, so never commit an input you may need to take down. A
playground link with `#z=` carries the whole plan in the URL.

**5. If you open a pull request**, read its checks as [Quality gates](#quality-gates) explains: a
first contribution's CI waits for a maintainer's approval, and that wait is not a failure.

### Suggesting Features

Have an idea? [Open a feature request](https://github.com/chanmeng666/archlang/issues/new/choose) describing the problem you want to solve and your proposed solution.

### List, correct or withdraw a community project

Read the [listing criteria](https://archlang.uk/reference#community-packages) for your tier.
To suggest a listing, [open a feature request](https://github.com/chanmeng666/archlang/issues/new/choose).
Name the project and author, identify the licence and show how to start the project and what
it does with a plan or export. Include a picture of the result or an example we can run to make one.

- **Tool.** Link its public source repository.
- **Package.** Link the npm release and the README statements in the criteria. The list has a
  source column. If your package has no public repository, say so in the request.

**To change an entry**, reply on the original issue or [open an issue](https://github.com/chanmeng666/archlang/issues/new/choose).
Quote the listed name and link. For a correction, point to the right value in the project files
or release. For a rename, give both names and a link that shows the move. Check the start
instructions and picture credit for the old name too. To request removal, say whether you mean
the picture or the whole listing.

**Optional details for users** belong in your project. Tell people where to report problems.
If you stop maintaining the project, say which release you last supported and what still works.
You can request a listing without a compatibility report. If you share one, name the exact
builds of your project and ArchLang, the software you ran them with, the input, the command
and the result. A list of allowed versions or a screenshot cannot tell people which other
versions you tested.

**For maintainers**, compare the request with the licence, example and tier criteria. Check a
tool's public repository or a published package's imports and README. If a source link fails,
look for evidence of a move. One failed lookup cannot tell you whether the repository is gone.
Ask for missing evidence before adding a project. Remove entries that no longer qualify.

Before acting on a change or removal request, check that it comes from someone who runs
the project, for example through the project's own account or repository.

1. Edit `site-shared/community.json`. A new entry needs `group` (one of the file's `groups`) and
   `makes`, a short line on what the project makes. For a withdrawal, note any picture path before removing
   the entry. If the author wants only the picture removed, keep the entry and set `picture` to `null`.
2. In either case, if the entry had a picture, delete its file from `docs-site/public/community/`
   and any public copies, including those in `playground/public/community/`. Removing the link
   alone leaves the picture available at its old address.
3. Update hand-written mentions in places such as `scripts/templates/extend.md` and
   `playground/index.html`. Update tests that name the project or depend on the pictures or
   their order, including `test/site-community.test.ts` and `test/site-markdown.test.ts`.
4. Run `npm run gen:doors`. Check the README, `/extend`, `llms.txt` and served JSON for stale
   names, links and picture credits. The generator cannot verify a licence or an author's identity.

**After merging an outside pull request**, run `npm run sync:contributions`, write the new row's `lets`
in `site-shared/contributions.json` (what the change lets a reader do, checked against the code), and run
`npm run gen:doors`.

**To reopen an old project**, save the original plan, settings, lockfile, copies of the tools
and libraries you used, and a sample result. A rename or withdrawal leaves your local files
alone. Run those same copies and compare the result with the one you saved before editing.
If a tool is missing, keep the original plan and use the saved result for reference. Check who
published any replacement and what it does before using it, even if it has the same name.

[Rehearse both tiers offline](test/fixtures/community-entry/README.md) without filing anything.

### Submitting Changes

1. **Fork** the repository and **clone** your fork:
   ```bash
   git clone https://github.com/<your-username>/archlang.git
   cd archlang
   ```
2. **Create a branch** for your changes:
   ```bash
   git checkout -b feature/your-feature-name
   ```
3. **Make your changes** and verify them locally (see Development Setup below).
4. **Commit** with a clear message following [Conventional Commits](https://www.conventionalcommits.org/):
   ```bash
   git commit -m "feat: short description of your change"
   ```
5. **Add a line to `CHANGELOG.md`** under `## [Unreleased]` for anything a user would notice.
6. **Push** and open a Pull Request against the `main` branch.

## Development Setup

```bash
# Install dependencies (one root install bootstraps EVERY workspace)
npm install

# Rebuild the core on change — `dev` is `tsup --watch`, NOT a web server
npm run dev

# Production build of the core (dist/) — every workspace consumes it
npm run build

# Quick pre-push check on the files you changed (2 to 4 minutes): the local gate.
npm run check:quick
```

The sites are separate Vite apps: `npm run playground:dev` and `npm run docs:dev` (each builds the
core first). The playground is on Vite 8, which needs Node `^20.19` or `>=22.12` to build or serve;
the core itself still supports Node 18.

Try a change through the CLI rather than by looking at SVG:
`npm run cli -- compile examples/studio.arch -o studio.svg`, and the same with `describe` and `lint`
(`--json` gives the machine-readable form).

## Quality gates

**Before you open a PR**, run `npm run check:quick`: Biome, the typecheck the change needs, the
generated-file drift check, the nearest tests and [offline tool checks](docs/testing.md#offline-tool-checks)
that fit the local budgets. After a `docs/*.md` or
`docs-site/` edit, also run `npm run docs:build` (the test suite never compiles the site).

CI runs everything else on the PR: the full suite, the drift check, every workspace's typecheck,
the Playwright end-to-end suites and the 3D package. Only a green CI run is merge evidence, so you
do not need to run the whole suite locally. To reproduce a CI failure,
`npm run check` is slow but faithful (CI runs its parts as separate steps).

A pull request from a fork gets the ordinary CI run, and a maintainer lands it. On a first
contribution GitHub holds the fork's CI runs as awaiting approval until a maintainer approves them;
that wait is not a verdict on your change. Leave the pull request open: closing it before approval
records the held runs as failed.

To tell the two apart: while the runs are held, the pull request says its workflows are awaiting
approval and no check has a log yet. A failed test is a check with a name and a red cross, whose
Details open a job log where the failing step names the test. Read that log, fix the cause and push
to the same branch, which starts a new run (held again until approved, on a first
contribution).

**Full reference: [docs/testing.md](docs/testing.md)** — the test tiers, the golden/snapshot update
policy, **what to do when each class of guard goes red**, and the house patterns for adding tests.
Read it before you touch a golden or a pinned digest: a changed golden needs a byte-level reason in
the PR, never a re-bless to make a suite green.

## Generated files

Many files are generated from a single source (the grammars from `src/grammar/tokens.ts`, the
error-code docs from the error catalogue, `docs/cli-reference.md` from `src/manifest.ts`, the
schemas, `spec.llm.md`, `llms-full.txt` and more). The authoritative list is the `GENERATORS` table
in [`scripts/generators.ts`](scripts/generators.ts). **Never hand-edit a generated file**: change its
source and run `npm run gen:all`, then commit the output. CI fails on any drift.

The editor highlight palette is shared ([ADR 0014](docs/adr/0014-one-light-world.md)): the `--syn-*`
values live in the brand token block (byte-identical in `playground/src/styles/tokens.css` and
`docs-site/.vitepress/theme/style.css`), in the fallback hexes of `scripts/gen-grammars.ts` and in the
`archlangLight` Shiki theme (`docs-site/.vitepress/config.ts`). To recolour, change all four, then run
`npm run gen:grammars`.

## Adding to the language or the tools

- **A CLI flag or command**: `src/manifest.ts` is the single source of truth for the CLI (help, the
  reference page and the parser are all held to it). The full checklist is
  [`.claude/commands/new-cli-flag.md`](.claude/commands/new-cli-flag.md).
- **A clause or a value on an existing statement** has a [checklist](.claude/commands/new-clause.md)
  covering the parser, generators, readers, test tables and size limits.
- **A lint rule, an element, a fixture family or an MCP tool**: each has its checklist in
  [`.claude/commands/`](.claude/commands/) (`new-lint-rule.md`, `new-element.md`,
  `new-fixture-family.md`, `new-mcp-tool.md`), naming every place it must be registered and the
  test that fails when one is missed.
- **An element for your own program** needs no fork and no pull request: pass it to
  `compile(source, { plugins })`. [`tools/extend-without-fork/`](tools/extend-without-fork/) has a
  complete example.
- **A program that reads a plan** can use the [receiver examples](tools/receiver/). They compare
  two recorded npm releases offline and show how to check the objects and units a program receives.
- **A new language form** ships with a byte-identity test: plans that do not use it render,
  describe and lint exactly as before.
- **The compiler stays pure**: no I/O, clock, randomness or Node APIs in `src/` outside the CLI, and
  errors in user source are returned as catalogued diagnostics, never thrown. The rest of the hard
  rules are in [AGENTS.md](AGENTS.md).

## Releasing

Releases are cut by the maintainer; a contributor never bumps a version (the core, the MCP shim, the
VS Code extension, the CJK font or the 3D package) on a feature PR. The checklist the maintainer
follows, including the first-version-by-hand step for a new npm package, is
[`.claude/commands/release-check.md`](.claude/commands/release-check.md). Publishing is tokenless
(OIDC trusted publishing from `release.yml`); never add an npm token.

The paid evaluation harnesses and the Hugging Face dataset are maintainer-only as well: see
[`eval/README.md`](eval/README.md) and [`dataset/README.md`](dataset/README.md).

## Code of Conduct

By participating, you agree to abide by our [Code of Conduct](CODE_OF_CONDUCT.md). For questions or
support, see [SUPPORT.md](SUPPORT.md). For security issues, see [SECURITY.md](SECURITY.md).
