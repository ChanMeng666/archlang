# Contributing to ArchLang

Thank you for your interest in contributing! This guide explains how to get involved.

## How to Contribute

### Reporting Bugs

If you find a bug, please [open an issue](https://github.com/chanmeng666/archlang/issues/new/choose) with:

- Steps to reproduce the problem (the smallest `.arch` source that shows it helps most)
- Expected vs. actual behavior (screenshots or logs help)
- Your environment (OS, and relevant runtime/version)

### Suggesting Features

Have an idea? [Open a feature request](https://github.com/chanmeng666/archlang/issues/new/choose) describing the problem you want to solve and your proposed solution.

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

# Quick pre-push check on the files you changed (under a minute): the local gate.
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
generated-file drift check and the nearest tests, on the files you changed. After a `docs/*.md` or
`docs-site/` edit, also run `npm run docs:build` (the test suite never compiles the site).

CI runs everything else on the PR: the full suite, the drift check, every workspace's typecheck,
the Playwright end-to-end suites and the 3D package. Only a green CI run is merge evidence, so you
do not need to run the whole suite locally. To reproduce a CI failure,
`npm run check` is slow but faithful (CI runs its parts as separate steps).

A pull request from a fork gets the ordinary CI run, and a maintainer lands it. On a first
contribution GitHub holds the fork's CI runs as awaiting approval until a maintainer approves them;
that wait is not a verdict on your change. Leave the pull request open: closing it before approval
records the held runs as failed.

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
- **A lint rule, an element, a fixture family or an MCP tool**: each has its checklist in
  [`.claude/commands/`](.claude/commands/) (`new-lint-rule.md`, `new-element.md`,
  `new-fixture-family.md`, `new-mcp-tool.md`), naming every place it must be registered and the
  test that fails when one is missed.
- **An element for your own program** needs no fork and no pull request: pass it to
  `compile(source, { plugins })`. [`tools/extend-without-fork/`](tools/extend-without-fork/) has a
  complete example.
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
