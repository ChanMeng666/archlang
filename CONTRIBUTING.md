# Contributing to ArchLang

Thank you for your interest in contributing! This guide explains how to get involved.

## How to Contribute

### Reporting Bugs

If you find a bug, please [open an issue](https://github.com/chanmeng666/archlang/issues/new/choose) with:

- Steps to reproduce the problem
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
5. **Push** and open a Pull Request against the `main` branch.

## Development Setup

```bash
# Install dependencies (one root install bootstraps EVERY workspace)
npm install

# Rebuild the core on change — `dev` is `tsup --watch`, NOT a web server
npm run dev

# Production build of the core (dist/) — every workspace consumes it
npm run build

# Quick pre-push check on the files you changed (under a minute): the recommended local gate.
# CI runs the full suite, drift, typecheck:all, e2e and bench on your PR.
npm run check:quick

# Optional, slow (about 14 min on a laptop): typecheck + lint + the whole suite, the way CI runs it
npm run check   # optional, slow; CI runs its parts as separate steps
```

The sites are separate Vite apps: `npm run playground:dev` and `npm run docs:dev` (each builds the
core first). The playground is on Vite 8, which needs Node `^20.19` or `>=22.12` to build or serve;
the core itself still supports Node 18.

## Quality gates

**Before you open a PR**, `npm run check:quick` is the local gate (plus `npm run docs:build` after a
`docs/*.md` or `docs-site/` edit). CI runs the full suite, drift, typecheck:all, e2e and bench on the PR;
only CI green is merge evidence. The job list is in [docs/agents/commands.md](docs/agents/commands.md)
§ CI. Run the heavier commands below locally only to chase a CI failure (they are optional and slow):

| Command | Covers | Run it when |
|---------|--------|-------------|
| `npm run check:quick` | Biome, typecheck, drift and the nearest tests, for the files you changed | before every push |
| `npm run docs:build` | the VitePress site actually builds | any `docs/*.md` or `docs-site/` edit: **the core suite never compiles the site** |
| `npm run check` | typecheck + Biome + the full test suite (CI runs these checks as separate steps, not this script) | optional, slow: to reproduce a CI failure |
| `npm test` | the whole vitest suite: `test/`, `playground/test/`, `packages/*/test/`, `editors/vscode/test/` (CI runs the same include list in shards; the nightly runs `npm test`) | optional, slow: to reproduce a CI failure |
| `npm run check:drift` | every generator re-run and byte-compared against its artifact (CI runs it too; `check:quick` covers the files you changed) | optional: **`npm run check` does NOT include it** |
| `npm run typecheck:all` | every workspace too (playground, docs-site via vue-tsc, MCP shim and Worker, web component, archlang-3d, VS Code extension) | optional: you touched anything outside `src/` + `test/` (CI runs it in the `builds` job) |
| `npm run e2e:playground` / `npm run e2e:docs` | Playwright (chromium) against the BUILT app (CI runs both) | optional: you touched `playground/` or `docs-site/` |

The E2E suites (CI runs both) serve the built output, so build first — e.g.
`npm run build && npm run playground:build:only && npm run e2e:playground` (CI runs it). Setting
`E2E_BASE_URL=<origin>` makes either suite drive that origin instead, with no build and no preview
server (that is how the nightly workflow re-runs the read-only `@prod` subset against production).

**What PR CI runs.** `ci.yml` gates a PR on Node 22: a `checks` job (typecheck, lint, drift, eval) and
the test suite in seven shards; **Workspace builds** (every workspace compiles, `typecheck:all`, the MCP
baked-resource freshness check, the VS Code bundle tests); **Playwright E2E** (the playground in three
Chromium shards plus an engines job for Firefox and WebKit, and the docs site in three shards, each
behind one aggregate check); and `3D package (check:3d)`, which aggregates a suite pass and a
frame-budget pass. An informational benchmark comment never gates. Node 18, Node 20 and **Windows**
(tests + drift at the runner's default line endings) keep their checks but report green without running
on an ordinary PR; they run, each in five shards, on the maintainers' merge-train PRs, on unproven
pushes to `main` and nightly, so run the suite locally if your change is sensitive to Node version or
platform. A pull request from a fork gets the ordinary run; a maintainer lands it. On a first contribution GitHub
holds the fork's CI runs as awaiting approval until a maintainer approves them; that wait is not a
verdict on your change. Leave the pull request open: closing it before approval records the held runs
as failed with no jobs, and a maintainer will approve the run or land it. Layout and the merge
procedure: [docs/agents/commands.md](docs/agents/commands.md) § CI. `codeql.yml` adds static security
analysis on the same events. A separate `nightly.yml` runs production smoke, a report-only dependency
audit, a full-history secret scan, the OS×Node matrix, report-only coverage and the read-only E2E subset
against the live sites.

**Full reference: [docs/testing.md](docs/testing.md)** — the tiers, the golden/snapshot update
policy, **what to do when each class of guard goes red**, and the house patterns for adding tests.
Read it before regenerating a golden or updating a pin.

## Releasing

Several artifacts ship from this repo and are **released separately** — don't let them drift: the
core npm package, the VS Code extension, and (as of v1.13) the optional MCP server.

### Core — `@chanmeng666/archlang` (npm, via trusted publishing)

**Since v1.14.0 the npm publish is tokenless and runs in CI** (`.github/workflows/release.yml`,
OIDC trusted publishing with provenance — see the workflow's header comment). There is no npm
token anywhere; do not add one. The full transferable recipe (for this or any other repo) lives
in [docs/npm-oidc-publishing-playbook.md](docs/npm-oidc-publishing-playbook.md).

1. Update `CHANGELOG.md` and bump `version` in the root `package.json`.
2. Locally run `npm run check:quick` and `npm run docs:build`; the release PR's CI must be green on the
   suite, `check:drift` and `typecheck:all` (never the full suite locally).
   `check:drift` is a **separate hard gate that CI runs**, and that `npm run check` does not cover — it
   regenerates every artifact and fails if one drifted (see [CI drift gates](#ci-drift-gates-regenerate-before-you-push)).
   `npm run build && npm test` also run inside the publish via `prepublishOnly` (the owner's release), but they will
   **not** catch a `src/manifest.ts` edit whose `docs/cli-reference.md` was never regenerated.
3. Commit, push, then tag: `git tag vX.Y.Z && git push origin vX.Y.Z`. The tag push triggers
   `release.yml`, which publishes the core, then the MCP shim (if its version moved), then syncs
   the MCP registry — each step skips versions already on its registry, so re-running a partial
   failure is safe (`gh run rerun --failed <run-id>` re-runs the failed jobs).

> **Provenance gotcha:** npm rejects the publish (E422) if `package.json`'s
> `repository.url` casing differs from the real repo — it must say
> `github.com/ChanMeng666/archlang` (owner casing byte-exact), not `chanmeng666`.

> **One-time npmjs setup (already done for both packages):** each published package carries a
> Trusted Publisher registration on npmjs.com pointing at `ChanMeng666/archlang` +
> `release.yml`. Creating/changing that registration — like all token/maintainer/account
> management — is an interactive human-with-2FA operation by npm policy (token-based bypass of
> these is being retired through 2026–2027); agents cannot and should not automate it.

Pushing to `main` auto-deploys the playground and docs sites (Cloudflare Workers) — no manual step.

### VS Code extension — `ChanMeng.archlang` (Marketplace)

**The extension bundles the core at build time** (esbuild, `--no-dependencies`), so a core
release does **not** reach extension users until the extension is rebuilt and republished.
**Whenever a core change touches the language surface** — grammar/keywords, completion, hover,
diagnostics, or error/lint codes — republish the extension so its bundled services stay current:

1. Bump `version` in `editors/vscode/package.json` and add an entry to
   [`editors/vscode/CHANGELOG.md`](editors/vscode/CHANGELOG.md).
2. If the core moved, bump the `@chanmeng666/archlang` dev-dependency pin there to match.
3. Locally, `npm run build --prefix editors/vscode` then
   `npm run package --prefix editors/vscode` (`vsce package --no-dependencies`) → a `.vsix`, to
   check it; the published one is built by CI.
4. After the release tag, dispatch `gh workflow run publish-openvsx.yml --ref v<core version>`: it
   packages the extension and publishes it to the VS Code Marketplace and Open VSX through trusted
   publishing (OIDC, no token). The steps and the web-upload fallback are in
   `.claude/commands/release-check.md` ("VS Code Marketplace and Open VSX").

> Rule of thumb: **if you changed `src/grammar/tokens.ts`, the language services in
> `src/lsp.ts`, or the error/lint catalogs, the extension is stale until you republish it.**

> **"Did the rebundle actually take?" is automated.** esbuild stamps the resolved core version
> into the bundle as `__CORE_VERSION__`, and `editors/vscode/test/stdio.test.ts` asserts it matches
> — run `npm run vscode:build:only && npx vitest run editors/vscode` (CI's `builds` job does exactly
> this). That replaced the old by-hand "count new keywords in `dist/server.js`" probe.

> **Build and package in the PRIMARY checkout only — the build now refuses otherwise.** A
> `git worktree` checkout has no `node_modules`, so esbuild resolves the core by walking **up** and
> bundles the *shared* repo's, and the `__CORE_VERSION__` stamp cannot catch it because both stamp
> the same version. `editors/vscode/resolve-core.mjs` compares the resolved core's real path against
> the repo root of the tree being built and throws naming both paths. Junctioning the worktree's
> `node_modules` does **not** make it safe (npm links a workspace package by absolute path to the
> main tree), and the guard fires there too — correctly.

> **Its `@chanmeng666/archlang` range is pinned by a test, and every core release turns that test
> red on purpose.** `editors/vscode/test/lockstep.test.ts` asserts the range is a *string* equal to
> `^` + the root version; re-pin it as step 2, never relax the check. It is distinct from the
> freshness stamp above — that one says the BUNDLE is current, this one says the MANIFEST is honest,
> and the range once sat two releases stale while the stamp stayed green throughout.

A repack can also be **non-language** — the icon, `galleryBanner`, or other marketplace metadata
(e.g. `0.4.1` was an icon-only repack of `0.4.0`). Same steps 1–4 above (skip step 2 when the core
did not move); it still ships through `publish-openvsx.yml` on a release tag (step 4).

> **Editor syntax colors are generated, not hand-authored.** The live-editor highlight palette
> flows through `scripts/gen-grammars.ts` → `playground/src/arch-language.js` as
> `var(--syn-<name>, <fallback>)`. Since [ADR 0014](docs/adr/0014-one-light-world.md) the `--syn-*`
> values are **shared**: they live in the brand token block (duplicated byte-identically in
> `playground/src/styles/tokens.css` and `docs-site/.vitepress/theme/style.css`) and are also mirrored
> by the `archlangLight` Shiki theme in `docs-site/.vitepress/config.ts`. To recolor, change all four
> — the two token blocks, the generator's fallback hexes, and the Shiki theme — then run
> `npm run gen:grammars`; never hand-edit `arch-language.js` (CI fails on drift).

### MCP server — `@chanmeng666/archlang-mcp` (npm + MCP registry, via the same workflow)

The optional stdio shim in `packages/mcp/` is a **separately versioned** package, published
**after** the core it wraps — and since 0.2.0 the whole chain rides the same `release.yml`:

1. Bump `version` in `packages/mcp/package.json` **and** `packages/mcp/server.json` (**both** of
   `server.json`'s version fields — they must match), and bump its `@chanmeng666/archlang`
   dependency range to `^<the new core version>`. Do **not** hand-edit a version into
   `src/server.ts`: since 0.2.3 the handshake version is derived from `package.json`
   (`SHIM_VERSION`, via `readShimField()`), and a test pins the two together. `packages/mcp/test/lockstep.test.ts`
   checks all of the above, and the dep-range assertion is a **string** equality on purpose — a
   core release turns this package red until someone consciously re-pins, rebuilds the baked
   resources (`npm run mcp:build`, verified by `scripts/check-dist-resources.mjs` in CI) and bumps
   the shim.
2. The tag-triggered `release.yml` run publishes it to npm (OIDC + provenance) right after the
   core, then syncs the MCP registry with `mcp-publisher login github-oidc` → `publish` — also
   tokenless. The registry-sync step is guarded by the registry's own state, so an
   npm-succeeded/registry-failed partial run is recoverable by re-running the workflow.
3. Manual fallback (local): `npm run mcp:build`, `npm publish -w packages/mcp`, then from
   `packages/mcp/`: `mcp-publisher login github` (interactive device flow; CLI lives outside the
   repo, e.g. `D:\mcp-publisher\`) → `mcp-publisher publish`.

> **Three registry pitfalls** (they cost a same-day `0.1.0` → `0.1.1` republish): the
> `io.github.<Owner>/*` namespace is **case-sensitive** and the owner segment must match your
> GitHub login byte-for-byte (`io.github.ChanMeng666/…`); the registry **exact-matches** the npm
> package's **`mcpName`** field against `server.json`'s `name`; and the server **`description` is
> capped at 100 chars**. Any mismatch is rejected at publish.

### CJK font — `@chanmeng666/archlang-font-cjk` (npm, via the same workflow)

The Chinese/Japanese/Korean face the PDF and PNG backends use lives in `packages/font-cjk/` as a
**separately versioned** package. The core names it **exactly** in `optionalDependencies` (so
`npm i` / `npx` fetch it by default), and `release.yml` publishes it **before** the core. The
workflow fails before anything reaches npm if the pin and `packages/font-cjk/package.json`
disagree.

- **Its first version is published by hand, once.** npm offers the Trusted Publisher setting
  only on a package that already exists, and this repo never holds an npm token. So the owner
  runs, with 2FA: `npm publish -w packages/font-cjk --access public`, then configures
  npmjs.com → `@chanmeng666/archlang-font-cjk` → Settings → Trusted Publisher → GitHub Actions
  (`ChanMeng666/archlang`, `release.yml`). **No core release that pins it can ship before
  that.** Until then the font step fails with an auth error and stops the release before the
  core publish.
- **Regenerating the font** (rare: a new upstream Noto release or a coverage change):
  `pip install fonttools==4.63.0`, then `npm run gen:font-cjk`. The script downloads the pinned
  upstream TTC, verifies every input's SHA-256, subsets, renames and rewrites
  `ArchLangCJKSans-Regular.otf` plus its `.sha256`. It is deliberately **not** in `gen:all` /
  `check:drift` because it needs the network and Python. A changed font means a new package
  version **and** the same new exact version in the core's `optionalDependencies`.

### Dataset — `ChanMeng666/archlang-repair-trajectories` (Hugging Face)

The synthetic repair-trajectory + authoring dataset (roadmap Tranche 5) is generated by the in-repo
`dataset/` generator and published to Hugging Face under CC0-1.0. It is **repo tooling, not a
package** — no version bump of its own; it pins `archlang_version`.

**When to touch it.** A **language/core release that changes generated output** (anything that would
alter a compiled plan, its diagnostics, or `describe()` facts) means a new `archlang_version`:

1. Regenerate at the pinned seed: `npm run dataset:gen` (defaults `--repair-rows 1200
   --authoring-rows 400 --seed 20260712`).
2. Verify (the owner runs `npm test`): the contamination/determinism guard `test/dataset.test.ts` must stay green.
3. Bump `archlang_version` in `dataset/CARD.md` to the new core version.
4. Re-upload the three artifacts **and** the card (below).

A **card-only edit** (prose, links) re-uploads `README.md` alone.

**Upload** runs the `hf` CLI logged in as the owner; an agent does it (product-roadmap RM-D55), stopping
for the owner's login, 2FA, token or any other owner-only step, and checks each file's SHA-256 after (a
mismatch stops and is reported); **no tokens in the repo or in chat**, no CI automation.
Replacing a published data file (a regeneration after a core bump, new rows) needs an owner ruling
first (RM-D47; the seed-`20260712` bytes stay as published); without one the agent uploads only the
card, or the files a ruling names. Use the **canonical `ChanMeng666` namespace casing** (the owner segment is
identity-checked, same class of lesson as npm provenance / the MCP registry):

```bash
hf upload ChanMeng666/archlang-repair-trajectories dataset/out/repair.jsonl    repair.jsonl    --repo-type dataset
hf upload ChanMeng666/archlang-repair-trajectories dataset/out/authoring.jsonl authoring.jsonl --repo-type dataset
hf upload ChanMeng666/archlang-repair-trajectories dataset/out/report.json     report.json     --repo-type dataset
hf upload ChanMeng666/archlang-repair-trajectories dataset/CARD.md             README.md       --repo-type dataset   # card uploads AS README.md
```

The card's `task_categories` must come from HF's official list (`text-generation`, **not**
`text2text-generation` — the upload warns on an off-list value).

**Two permanent rules** (see `dataset/README.md` and
[ADR 0013](docs/adr/0013-repair-trajectory-dataset.md)): the canary GUID in `dataset/canary.ts` is
**never regenerated** (a new value silently splits the corpus and defeats leakage probing), and the
eval corpus (`eval/corpus.json` + goldens, a public regression fixture, not a holdout) stays
disjoint from the dataset — the public corpus is generated independently and deduplicated against it, enforced permanently by `test/dataset.test.ts`.

### Live authorability eval (optional, gated)

The offline `npm run eval:ci` (26 golden briefs, no API key) runs in CI. To re-measure against a
real model, run the guarded live harness:

```bash
npm run eval:live -- --yes    # needs OPENAI_API_KEY; writes eval/results.live.md + a delta vs eval/live-baseline.json
```

It is also wired as the `workflow_dispatch` workflow `.github/workflows/eval-live.yml` (uses the
repo secret `OPENAI_API_KEY`). Two further guarded, paid harnesses live beside it (same `--yes`
guard and key handling; details in `eval/README.md`), each with its own `workflow_dispatch`
workflow: `npm run eval:g1` (Gate G1 intent generation — already run, PASSED; kept for
reproducibility) and `npm run eval:l2` (the T3 L2 loop-vs-equal-budget-resampling experiment —
one owner-ratified run, ran 2026-11-15; record: eval/live-runs/2026-11-t3-result.md; bounds in `docs/agents/iron-laws.md`). **Harness gotcha:** reasoning models spend thinking tokens out of
`max_completion_tokens` — the cap in `eval/run.ts` is 16384 (a 4096 cap truncated `gpt-5.5` into
bogusly-low scores); suspect the token budget before the language if a new model scores implausibly
low.

### CI drift gates (regenerate before you push)

The generators produce the artifacts below, and CI runs a drift check of all of them in a single
`npm run check:drift` step (CI runs it). The run prints its own total (`✓ all N generated artifacts are in sync
with their sources`), so read the count there rather than from this page. The authoritative list is
the `GENERATORS` table in `scripts/generators.ts` (which `check:drift` runs) — this table mirrors it:

| Generated artifact | Generator | Source of truth |
|--------------------|-----------|-----------------|
| `editors/archlang.tmLanguage.json`, `playground/src/arch-language.js`, `docs-site/.vitepress/theme/arch-highlight.js` | `gen:grammars` | `src/grammar/tokens.ts` |
| `docs/error-codes.md` | `gen:errors` | `src/error-catalog.ts` |
| `src/error-catalog-fixes.ts` (the catalogue's `fix` column but the `E_INTENT_*` rows: what `compile()`'s error card reads, and `diagnosticToJson` with the next file) | `gen:errors` | `src/error-catalog.ts` |
| `src/error-catalog-fixes-intent.ts` (the `E_INTENT_*` rows of the `fix` column, which only `validateIntent` raises; read by `diagnosticToJson` and `renderErrorSvg`, never on the compile path) | `gen:errors` | `src/error-catalog.ts` |
| `spec.llm.md` | `gen:spec` | `src/grammar/tokens.ts` + `examples/` |
| `llms-full.txt` | `gen:llms` | `spec.llm.md` + `skills/archlang/SKILL.md` + `src/manifest.ts` + `src/error-catalog.ts` |
| `src/context-size.ts` | `gen:llms` | the byte size of the rendered `llms-full.txt` and of each `--section` |
| `docs/cli-reference.md` | `gen:cli` | `src/manifest.ts` (which states the sizes in `src/context-size.ts`) |
| `grammars/archlang.gbnf` | `gen:gbnf` | `src/grammar/tokens.ts` |
| `schemas/plan.schema.json` | `gen:plan-schema` | `PLAN_JSON_SCHEMA` |
| `schemas/intent.schema.json` | `gen:intent-schema` | `INTENT_JSON_SCHEMA` |
| `packages/mcp/capabilities.md` (the `archlang://capabilities` MCP resource) | `gen:mcp-capabilities` | the MCP tool registry (`packages/mcp/src/tools.ts`), `buildManifest()` and `EXPORT_FORMATS` (`src/manifest.ts`) |
| the `examples/*.svg` and showcase `examples/showcase/*.drawing.svg` the README or the overview embeds, plus the axonometric renders | `gen:example-svgs` | the matching `examples/*.arch` and `examples/showcase/*.arch` (lists: `README_SVGS`, `DRAWING_SVGS`, `VIEW_SVGS`) |
| `.claude/hooks/generated-artifacts.json` (the local-gate hook refuses a hand edit of any file it lists) | `gen:generated-artifacts` | the `GENERATORS` table itself |

Whenever a generator's source changes, run `npm run gen:all` to regenerate every artifact in
dependency order (`gen:spec` before `gen:llms`, which consumes it, and `gen:llms` before `gen:cli`,
which states the bundle size it measures) and commit the output;
**generated files must never be hand-edited.** `npm run check:drift` (optional, slow; CI runs it) reproduces the CI gate locally.

### The CLI surface lives in `src/manifest.ts`

`src/manifest.ts` is the **single source of truth for the whole CLI** — not just its docs. Each
command declares its exact flag set plus at least one worked example, and three things are derived
from that one declaration:

- **`docs/cli-reference.md`** is generated from it (`npm run gen:cli`) and drift-gated in CI.
- **Help is rendered from it.** `src/cli/help.ts` builds both top-level and per-command help
  (`arch <cmd> --help`) out of the manifest — including the `examples[]`, which a test requires to
  be non-empty for every command.
- **The parser is drift-tested against it.** `FLAG_KEYS` in `src/cli/io.ts` is checked
  **bidirectionally** by the "FLAG_KEYS — no drift vs the manifest" suite in `test/cli-help.test.ts`:
  every manifest flag (and alias) must have a parse-table entry, every parse-table entry must be
  declared by some command, and the two must agree on whether the flag takes a value. An undeclared
  flag is **rejected** at parse time (exit `3`, with a did-you-mean), never swallowed as a filename.

So **adding or changing a CLI flag or command is a four-part edit**, and skipping any part fails a
test or the drift gate:

1. Declare it in `src/manifest.ts` (the flag, plus an `examples[]` entry for a new command).
2. Add its `FLAG_KEYS` entry in `src/cli/io.ts` (matching `kind` — value-taking vs `boolean`).
3. Implement it in the command module under `src/cli/`.
4. `npm run gen:cli` (or `gen:all`) and commit the regenerated `docs/cli-reference.md`.

## Code of Conduct

By participating, you agree to abide by our [Code of Conduct](CODE_OF_CONDUCT.md). For questions or
support, see [SUPPORT.md](SUPPORT.md). For security issues, see [SECURITY.md](SECURITY.md).
