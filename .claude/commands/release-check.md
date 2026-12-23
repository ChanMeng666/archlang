---
description: Pre-release checklist (run before pushing a v* tag)
disable-model-invocation: true
---

# Release check

Walk it before pushing a `v*` tag and report each item pass/fail with the evidence observed. It
only verifies: push nothing. Only the session that holds the owner's yes for this release walks it and
then runs the release steps (`docs/agents/cloud.md` § Releases).

## Checklist

1. **Establish the true latest release first**, never from a doc, a plan or the prompt. Probe:

   ```bash
   npm view @chanmeng666/archlang version
   npm view @chanmeng666/archlang-3d version
   git tag --sort=-v:refname | head
   gh api "repos/ChanMeng666/archlang/releases?per_page=3" -q '.[].tag_name'
   grep -m3 '^## ' CHANGELOG.md
   ```

   The target must be strictly greater than all of them (an npm version is immutable), and its
   semver class must match what changed — read `git log <lasttag>..main` and
   `git diff --stat <lasttag>..main`. New grammar/keyword, `E_*`/`W_*` code or public field ⇒ MINOR
   at least. Diff that log against `[Unreleased]`: no merged change may be missing.

2. **Versions consistent.**
   - On a clean `release/<version>` branch, `npm run release:prepare -- <version>`
     (`scripts/release-prepare.ts`; `--dry-run` previews) does every bump, the changelog sections,
     `gen:all` and the two bundles. It guesses minor or patch for the packages versioned on their own:
     check each against its diff, and pass `--set <dir>=<version>` or `--keep <dir>` to correct one.
     The items below say what it must have done.
   - It runs what `npm run release:pin` runs (`scripts/bump-lockstep.ts`;
     `-- <core version>` to name one, `--dry-run` to preview, `--shim-version x.y.z` to override). It
     sets the shim's core range and version and both `server.json` versions (the lockstep rules:
     `.claude/rules/mcp.md`), the VS Code core range, and the matching `package-lock.json` entries,
     printing each edit. It leaves alone the font pin (`packages/font-cjk`'s own version), the
     extension's own version and the generated pins below (`release:prepare` moves the extension's version
     and lock entry); when the 3D peer floor moves, edit its `packages/archlang-3d` lock entry by hand. Then run the lockstep tests and
     `test/version-identity.test.ts`, which stay the verifiers. The script replaces the hand edits,
     not the judgement about whether the extension needs a rebundle.
   - Root `package.json` `version` matches the newest `CHANGELOG.md` heading.
   - Ask whether the shim changed: `git diff <lasttag>..main -- packages/mcp`. Any mcp-visible
     change (a tool description, its README, a `server.json` field) needs the shim bump; its baked
     resources refresh only with one.
   - Publish order is core → shim: the shim must not publish while npm's core lacks a subpath it
     loads (`release.yml` enforces it: `packages/mcp/scripts/check-core-exports.ts`).
   - The Claude Code plugin manifest, the Gemini CLI manifest and the served `<arch-plan>` carry the
     core's version: after the bumps run `npm run gen:all` and commit them (`check:drift` fails on a
     stale one). The plugin's MCP server is the hosted one (no shim pin: Anthropic's directory
     refuses a local server from an unverified publisher).
   - Same range pin for `editors/vscode` (`editors/vscode/test/lockstep.test.ts`).
   - Ask whether `packages/web-component` changed (`git diff <lasttag>..main -- packages/web-component`):
     `@chanmeng666/arch-plan` (`publish-arch-plan`) publishes only a new version: bump it.
   - `publish-archlang-markdown` publishes only a new version of `@chanmeng666/archlang-markdown`.
     Since #2076 changed shipped files after `v1.75.0`, expect `release:prepare` to bump
     `packages/markdown` automatically on the next release. For that first bump, have the owner
     register the trusted publisher **before the tag**. If registration must wait, pass
     `--keep packages/markdown` to `release:prepare`. Item 7 checks that the registration is live.
     For the steps and the 2-day limit, see “A new npm package” under “After the tag”.
   - `packages/web-component`'s peer range on the core is a caret range
     (`packages/web-component/test/peer-range.test.ts`). A core MAJOR fails that test on purpose:
     check that `compile`, `diagnosticToJson` and `THEMES` still exist with the same shapes, then
     move the range.
   - `packages/font-cjk`: `release.yml` publishes it before the core and refuses a version/pin
     mismatch with the core's exact `optionalDependencies` pin.
   - `packages/archlang-3d` is versioned on its own and publishes only with a core release, when its
     version is not on npm (`publish-archlang-3d` needs `publish`, whose guard
     `scripts/release-guard.sh` refuses any ref but the `v<core version>` tag). A version bump
     touches exactly: `packages/archlang-3d/package.json` `version`; `package-lock.json`
     (`npm install --package-lock-only`, one line; `npm ci` passes without it); and
     `packages/archlang-3d/CHANGELOG.md` (a new section, dated on the release commit). A moved GLB
     pin (`test/pins.ts`) means moved geometry, never a release. Its peer range stays a caret range
     whose floor is `MIN_CORE`; a core MAJOR needs a look at the seam (ADR 0031) first. A core
     export archlang-3d needs → raise its peer floor and `MIN_CORE` to that core version and bump
     archlang-3d, in the same release or later. The core's `npm pack --dry-run` list stays free of
     3D code.

3. **CHANGELOG.md has an entry for the new version**, and
   `node scripts/changelog-section.mjs <version>` exits 0 with the section body. A new sheet-level
   statement is called out there, because a consumer that strips or owns the sheet layer must learn it.
   `release.yml` makes it the GitHub Release body word for word: read it as published text against the
   release tree (an entry written before later merges can go stale or contradict another).

4. **`package.json` `repository.url` owner is byte-exact `ChanMeng666`** (provenance fails with E422
   otherwise).

5. **Gates green.** `npm run check:quick` and `npm run docs:build` locally; `check`, `check:drift`
   and `typecheck:all` are the release PR's CI gates on GitHub (never the full suite locally). A green PR says nothing about
   Node 18, Node 20 or Windows unless its branch starts `train/` or `release/`: name the release branch
   `release/<version>`, so its PR runs every leg and the merge is proven (tag about a minute later).
   Before merging the release PR, read both, for the commit it branches from:

   ```bash
   gh run list --workflow ci.yml --branch main --event push --limit 3
   gh run view <id> --json headSha,jobs --jq '.headSha, (.jobs[] | "\(.conclusion)  \(.name)")'
   gh run list --workflow nightly.yml --limit 1
   gh run view <id> --json jobs --jq '.jobs[] | select(.name | startswith("Test ")) | "\(.conclusion)  \(.name)"'
   ```

   The newest completed push run must be `main`'s head and `success` on every job, with `Node 18`,
   `Node 20` and `Windows (tests + drift)` listed; a proven run (its `Changed paths` summary names
   the train PR run that proved it) skips every leaf job's work, so read that train run's jobs
   instead. A records-only push run (its `Changed paths` summary says "Record-only push") runs
   only Node 22 and skips the platform shards, so read the newest full push run; while only records
   land nothing re-runs the full matrix on `main`, and nightly's `full-matrix` is the backstop for
   environment drift between full runs.
   Every nightly `Test …` job must be `success` (a red `Secret scan` is not one of these).
   A red one blocks the release until it is fixed on `main`. The bump commit's own push run gates
   the publish: `release.yml`'s guard (`scripts/release-guard.sh`) refuses a tag whose commit lacks
   green required checks, and one whose own push run was not full (every job, Node 18, Node 20 and
   Windows shards included, concluded `success` with no "nothing to run" step) or proven by a train or
   release PR's full run (`scripts/release-ci-run.mjs`). A records-only push run is neither, so tag a commit
   whose push run was full or proven; the bump commit changes `package.json`, so its run is never records-only.

   The version-bump PR lands directly (one up-to-date green PR), merged by the session that holds the
   owner's yes, never through the train; tag the resulting `main` commit when its push run is full or
   proven, and green.

6. **Built artifacts** (CI's `builds` job; run them if it has not run), in a fresh checkout of the
   release branch with its own `npm ci` (`bash scripts/cloud-setup.sh`;
   `.claude/rules/release-and-packages.md`), before the release PR's CI runs the suite: CI's vitest
   shards include `editors/vscode/test/stdio.test.ts`, which compares the bundled server's stamped
   core version with the workspace's, so a stale `editors/vscode/dist/server.js` fails it.

   ```bash
   npm run build && npm run mcp:build:only
   node packages/mcp/scripts/check-dist-resources.mjs
   npm run vscode:build:only && npx vitest run editors/vscode  #allow-local-heavy release gate
   npx vitest run packages/mcp/test/lockstep.test.ts test/version-identity.test.ts  #allow-local-heavy release gate
   ```

   When `packages/archlang-3d`'s version is new, also (the job runs the same; `--dir` is a new,
   empty directory outside the repository):

   ```bash
   npm -w packages/archlang-3d run notices && git diff --exit-code packages/archlang-3d/THIRD_PARTY_NOTICES
   npm run check:3d  #allow-local-heavy release gate
   npm -w packages/archlang-3d run prove:pack -- --dir <empty dir>
   npm -w packages/archlang-3d run prove:pack -- --dir <another> --core <the peer floor>
   ```

   `prove:pack` proves the packed tarball beside a core from npm; nightly's `pack-3d` job runs both on
   `main`, so read it first. Run it with
   `PLAYWRIGHT_BROWSERS_PATH` at an empty directory too (a local browser can hide a failing
   `view --replay`).

7. **Every package whose version moves has a live trusted publisher on npmjs.** Its package page →
   Settings → Trusted Publisher must not read "Expired" (a "Pending validation" one validates on
   this publish if it is inside its 48 hours). An expired one fails the publish step with
   `npm error 404 Not Found - PUT https://registry.npmjs.org/@chanmeng666%2f<pkg>` right after the
   provenance statement is signed, and every later publish step in that job is skipped. The fix is the
   owner's sign-in and security key: delete the expired entry, add a new one (`ChanMeng666` /
   `archlang` / `release.yml`, no environment, "Allow npm publish"), then rerun.

8. **Check community package compatibility.** Read the “Community package canary (advisory)” section
   of the newest completed nightly on `main`. If you need to reproduce a failure, run
   `npm run canary:community` on the release checkout. It runs third-party code with your local credentials.
   Check the job log for a compatibility failure. Before counting any streak, run
   `npm view archlang-mep version` and compare it with the tested pin. If npm has a newer release,
   wait for its seven-day cooldown, re-read its published code and [bump the pin](../../test/community-canary/README.md).
   Start the count with the first confirmed failure on that newest release. Record its version and
   date on card RM9.70. Discard the old pin's streak. A passing run ends the streak.
   Before tagging, document the break in `CHANGELOG.md` or get the owner's approval and open an
   issue on the package's repository with the failing example and error. Under RM-D186, a failure
   lasting more than 30 days or the author abandoning the package triggers the takeover: fork it under
   `@chanmeng666` with MIT attribution (the new package's first publish and trusted-publisher
   registration are the owner's).

## After the tag (human / external steps)

- **`npm run release:ship -- <pr> --sha <reviewed head> --yes "<the owner's words>"` does the merge, the
  tag, the waiting, ClawHub and the read-back of every channel** (`scripts/release-ship.mjs`). The PR's
  body needs the line `Owner's yes for <version>: "<the owner's words>"` first. After a
  failure, fix or rerun what it names and run the same command again. The items below are what it relies
  on, what to do when it stops, and the three steps it leaves: reading inside the published `.vsix`, the
  live embed page and the OpenAI portal.
- **Tag the moment the bump commit's CI is green, then prove the embed URL.** Do not wait for CodeQL or
  the deploy: the guard reads `ci.yml` only. A tag pushed earlier
  fails "Guard the release" and publishes nothing: wait for the CI run, then
  `gh run rerun <id> --failed` for `release.yml`'s run and `publish-openvsx.yml`'s. `deploy.yml` pins `https://archlang.uk/arch-plan.js` and the `/embed`
  recipe to package.json's version on jsDelivr, so it holds the docs deploy while npm lacks that core
  (a warning, an error after 6 hours); the tag's `redeploy` job requests a trusted-main deploy once
  the core is on npm. By hand, run
  `gh api --method POST repos/ChanMeng666/archlang/dispatches -f event_type=deploy-main`. When that Deploy run has finished
  (before it, the live page proves nothing):

  ```bash
  curl -sI https://cdn.jsdelivr.net/npm/@chanmeng666/archlang@<version>/+esm   # expect 200
  ```

  then open `https://archlang.uk/arch-plan-demo.html` and check that both plans draw and the third
  element shows its `E_PARSE` box, or run its `@prod` case:
  `E2E_PROD=1 E2E_BASE_URL=https://archlang.uk npx playwright test -c docs-site arch-plan --grep @prod` #allow-local-heavy (a release step against the live site).

- **Release is tokenless OIDC.** The tag runs `.github/workflows/release.yml` (npm with provenance,
  then the MCP registry via github-oidc, in its own job); re-runs are idempotent. Never add an npm token; an auth
  failure means redo the npmjs trusted-publisher registration (human with 2FA).
- **A failed publish leaves the live embed broken until the rerun publishes** (the site already
  pins the new version), so fix it at once. `gh run rerun <id> --failed` refuses while any job of the
  run is still going, and the "Verify the packages are on npm" job can run well past its ~10
  minutes: cancel the run (`gh run cancel <id>`), then rerun its failed jobs.
- **Transient publish failures: rerun, never edit.** `gh run rerun <id> --failed` (idempotent) is
  the remedy for: the MCP registry step's 404 on a version npm has published but not yet made
  visible (never delete its retry loop, `docs/backlog.md` 4.7); a Sigstore 409 (`npm error code
  TLOG_CREATE_ENTRY_ERROR … an equivalent entry already exists in the transparency log`); and the
  npm visibility race (npm shows a new version about 3 minutes after `npm publish` returns; the
  shim job polls about 8 minutes, the registry step and the 3D job 10). Check `npm view` only
  after the race, and rerun a failed "Publish the core" job only once `npm view` answers for the core,
  or it tries to publish the same version again.
- **Confirm the registry entry is live.** After the registry publish, read the entry and check that
  `remotes` names `https://mcp.archlang.uk/mcp` and the description is `packages/mcp/server.json`'s:

  ```bash
  curl -s "https://registry.modelcontextprotocol.io/v0.1/servers/io.github.ChanMeng666%2Farchlang-mcp/versions/latest" | node -e "const s=JSON.parse(require('fs').readFileSync(0,'utf8')).server; console.log(s.version, s.description, JSON.stringify(s.remotes))"
  ```
- **A new npm package.** npm cannot register a trusted publisher for a package that does not exist,
  so the owner publishes its first version by hand from a checkout of `main` after root
  `npm run build` (`npm publish -w <dir> --access public`, no `--provenance`: npm refuses it off a
  supported CI), then registers the trusted publisher (as in item 7). A new registration lapses
  unless one publish goes through it within 2 days, so register only when a core release is about to
  go, then bump that package, merge, and push the next `v<core version>` tag (a rerun validates
  nothing when every version is already on npm: bump first). Confirm with
  `npm view <pkg>@<version> dist.attestations`; ignore a `0.0.0-stage` placeholder, never unpublish it.
- **VS Code Marketplace and Open VSX: one workflow, tokenless.** `publish-openvsx.yml` publishes
  `ChanMeng.archlang` to both stores through trusted publishing (OIDC). Each store skips a version
  it already has, so the run is safe to repeat. The tag's push starts it beside `release.yml`:
  1. Watch the run. It does not wait for `release.yml`, so if the core's publish failed, get that rerun
     green at once: the stores already show an extension that carries this core. To retry, dispatch it on the tag, never `main` (it builds the ref it runs on):
     `gh workflow run publish-openvsx.yml --ref v<core version>`.
  2. Verify inside the published package
     (`https://marketplace.visualstudio.com/_apis/public/gallery/publishers/ChanMeng/vsextensions/archlang/<version>/vspackage`):
     `Identity Version`/`Publisher` in `extension.vsixmanifest`; `extension/package.json`'s version
     and core range; `ARCHLANG_CORE_VERSION` in `dist/server.js`; the release's new keywords/error
     codes in `dist/core.mjs`, searched with a literal matcher. Check
     `https://open-vsx.org/api/ChanMeng/archlang`; it can lag minutes behind "Published", so poll `/latest`.
  3. An auth failure means redo that store's trusted-publisher registration (the workflow header
     names both), never add a PAT; a re-run skips what each store already holds.
  4. Fallback when the Marketplace step cannot publish, only with the owner's go-ahead for this
     release (a published version cannot be withdrawn): build a `.vsix` from the tag (a checkout at
     `v<core version>`, root `npm run build`, `npm run package` in `editors/vscode`), check inside it
     as in step 2, and upload the highest un-uploaded `.vsix` only, in the owner's signed-in Chrome
     at `https://marketplace.visualstudio.com/manage/publishers/ChanMeng` (the ArchLang row's "More
     Actions..." → Update, located with `javascript_tool` since `find` misses it, then `file_upload`
     the absolute `.vsix` path; a sign-in prompt stops you: ask the owner). Then re-dispatch the
     workflow for Open VSX if it skipped.
- **MCPB bundle (automatic).** `release.yml` builds `archlang-mcp-<mcp version>.mcpb` (`npm run
  build:mcpb`, proven with `npm run prove:mcpb`) and attaches it to the GitHub Release, best-effort:
  the Claude Desktop extension. The manifest is generated, never committed.
- **OpenAI plugin directory** (`docs/integrations.md`; an agent does all of it, Submit with its
  attestations and Publish included, RM-D391). After a
  deploy that changes the hosted tools or instructions, press Rescan on the portal's MCPs tab; "Last checked" may not move, so confirm by comparing the portal's
  stored instructions and tool descriptions with what `https://mcp.archlang.uk/mcp` serves. After
  a release that changes the skills or the language: take the ZIP `release.yml` built from the tag
  (`release:ship` downloads it; else `gh run download <run id> -n openai-plugin`; between core releases,
  `npm run build:openai-plugin -- --plugin-version=<version>`), then the plugin's page → "Upload new
  version". Start it first: the skill scans take 10 to 15 minutes. Then submit, tick the attestations
  that are true, and publish. A new or changed attestation, or one that is not true, goes to the owner.
- **ClawHub skill (OpenClaw).** Republish `skills/archlang` at the core's version:
  `clawhub skill publish skills/archlang --slug archlang --name ArchLang --version <core>`. The CLI
  is installed globally; `clawhub login` is the owner's device flow, so an agent asks the owner to
  log in when `clawhub whoami` fails. Check with `clawhub inspect archlang` (latest and the scan).
