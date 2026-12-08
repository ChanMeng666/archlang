---
description: Pre-release checklist (run before pushing a v* tag)
disable-model-invocation: true
---

# Release check

Walk this checklist before pushing a `v*` tag. Report each item as pass/fail with the evidence
you observed. Do NOT push anything — this command only verifies. It runs on the owner's machine,
never in a cloud thread (`docs/agents/cloud.md` § Releases).

## Checklist

1. **Establish the TRUE latest release first.** Never take the current version from a doc, a plan
   or the prompt. Probe:

   ```bash
   npm view @chanmeng666/archlang version
   npm view @chanmeng666/archlang-3d version
   git tag --sort=-v:refname | head
   gh release list --limit 3
   grep -m3 '^## ' CHANGELOG.md
   ```

   The target must be strictly greater than all of them (an npm version is immutable), and its
   semver class must match what changed — read `git log <lasttag>..main` and
   `git diff --stat <lasttag>..main`. New grammar/keyword, `E_*`/`W_*` code or public field ⇒ MINOR
   at least. Diff that log against `[Unreleased]` so no merged change is missing from the notes.

2. **Versions consistent.**
   - After the root `package.json` version bump run `npm run release:pin` (`scripts/bump-lockstep.ts`;
     `-- <core version>` to name one, `--dry-run` to preview, `--shim-version x.y.z` to override). It
     sets the shim's core range, the shim's version (patch + 1 when the range moves) and both
     `server.json` versions, the VS Code core range, and the matching `package-lock.json` workspace
     entries (`packages/mcp` version and range, `editors/vscode` range, and the lock's own `version`
     and root `""` entry from the root `package.json`; edited in place, no `npm install`), printing
     each edit; it leaves the font pin
     (`packages/font-cjk`'s own version), the extension's own version and the generated pins
     (below) alone; when the extension's own version moves, edit its `editors/vscode` lock entry by
     hand, and when the 3D peer floor moves, its `packages/archlang-3d` lock entry. Then run the
     lockstep tests and `test/version-identity.test.ts`, which stay the verifiers. The bullets that follow say what
     each pin is and why; the script replaces the hand edits, not the judgement about whether the
     extension needs a rebundle.
   - Root `package.json` `version` matches the newest `CHANGELOG.md` heading.
   - Ask whether the shim changed: `git diff <lasttag>..main -- packages/mcp`. ANY mcp-visible
     change (including a tool description, its README, a `server.json` field) needs a bump in
     `packages/mcp/package.json` AND both `version` fields of `packages/mcp/server.json` —
     `release.yml` skips a version already on npm.
   - The shim's baked resources (`spec.llm.md`, `llms-full.txt`, the GBNF, both schemas,
     `packages/mcp/capabilities.md`) are copied
     at pack time and refresh ONLY with a version bump — a legitimate reason to bump with an empty
     diff. Its core dep range is pinned as the string `^` + the root version, so every core release
     reddens `packages/mcp/test/lockstep.test.ts` on purpose: re-pin, rebuild, bump. Never relax it.
   - Publish order is core → shim. The shim's `link` tool loads `@chanmeng666/archlang/link`, so the
     shim must not publish while npm's latest core lacks `./link` (`npm view @chanmeng666/archlang exports`).
     `release.yml` enforces it: `packages/mcp/scripts/check-core-exports.ts` fails the shim publish when
     npm's copy of the range's minimum lacks a subpath the server loads.
   - Claude Code plugin manifest (`plugins/archlang/.claude-plugin/plugin.json`): its `version` is
     the core's and its MCP server is the hosted one (no shim pin: Anthropic's directory refuses a
     local server from an unverified publisher). After the version bumps run
     `npm run gen:plugin` and commit the manifest; `check:drift` fails on a stale one. The Gemini CLI
     manifest (`gemini-extension.json`) carries the core's version too: run `npm run gen:agent-manifests`. The hosted
     server ships on every `main` push (`deploy.yml`'s `deploy-mcp`), so a plugin installed from
     `main` reaches the new tools without waiting for npm.
   - Same range pin for `editors/vscode` (`editors/vscode/test/lockstep.test.ts`).
   - The served `<arch-plan>` (`docs-site/public/arch-plan.js`) names the core version in its
     jsDelivr URL: after the version bump run `npm run gen:arch-plan` (or `npm run gen:all`) and
     commit it with the plugin manifest; `check:drift` fails on a stale one.
   - `packages/web-component`'s peer range on the core is a caret range
     (`packages/web-component/test/peer-range.test.ts`). A core MAJOR (2.0) fails that test on
     purpose: check that `compile`, `diagnosticToJson` and `THEMES` still exist with the same
     shapes, then move the range.
   - `packages/font-cjk`: `release.yml` publishes it before the core and refuses a version/pin
     mismatch with the core's exact `optionalDependencies` pin.
   - `packages/archlang-3d` is versioned on its own: a core release needs nothing from it, and
     `release.yml`'s `publish-archlang-3d` job does nothing unless its version is not on npm. It
     publishes only with a core release: the job `needs: publish`, and the publish job's guard
     (`scripts/release-guard.sh`, since 2026-11-09) refuses any ref that is not the `v<core version>`
     tag, so a dispatch from `main` publishes nothing and the 3D job is skipped. A bump merged
     between core releases waits on `main` for the next `v*` tag. A version bump
     (0.1.0 → 0.1.1) touches exactly: `packages/archlang-3d/package.json` `version`; `package-lock.json`
     (`npm install --package-lock-only`, one line; `npm ci` still passes without it, so nothing but this
     list catches it); and
     `packages/archlang-3d/CHANGELOG.md` (a new section, dated on the release commit). Nothing else:
     `ARCHLANG_3D_VERSION` reads the manifest, `playground/package.json` says `*`, and the GLB pin
     (`test/pins.ts`) uses a fixed generator, so a moved pin means moved geometry, never a release.
     Its peer range stays a caret range whose floor is `MIN_CORE` (same test); a core MAJOR needs a
     look at the seam (ADR 0031) before the range moves. A core that adds an export archlang-3d
     needs → raise its peer floor and `MIN_CORE` to that core version and bump archlang-3d, after
     that core is on npm, or in the same release: `publish-archlang-3d` needs `publish`, whose shim
     step waits until npm shows the new core, and `prove:pack` installs the core's `latest` (done:
     `treadCount`, core 1.57.0, archlang-3d 0.4.0's stairs, floor `^1.57.0`). The core ships no 3D
     code: its `npm pack --dry-run` list stays free of it. Its README and `CHANGELOG.md` may show
     the 3D preview beside its plan, in the PS-D12 words (PS-D11, `docs/plans/public-surfaces/3d.md`).

3. **CHANGELOG.md has an entry for the new version**, and
   `node scripts/changelog-section.mjs <version>` exits 0 with the section body. A new sheet-level
   statement is called out there: a consumer that strips or owns the sheet layer must learn it
   (ArchCanvas had to add `notes` to its strip list by hand; no test of its own could have caught it).

4. **`package.json` `repository.url` owner is byte-exact `ChanMeng666`** (provenance fails with E422
   otherwise).

5. **Gates green.** `npm run check:quick` and `npm run docs:build` locally; `check`, `check:drift`
   and `typecheck:all` are the release PR's CI gates on GitHub (never the full suite locally). A green PR says nothing about
   Node 18, Node 20 or Windows: those legs report green without running on an ordinary PR, and only
   `main`'s runs and a train PR's run (`train/*`) prove them. Before merging the release PR, read both, for the commit it branches from:

   ```bash
   gh run list --workflow ci.yml --branch main --event push --limit 3
   gh run view <id> --json headSha,jobs --jq '.headSha, (.jobs[] | "\(.conclusion)  \(.name)")'
   gh run list --workflow nightly.yml --limit 1
   gh run view <id> --json jobs --jq '.jobs[] | select(.name | startswith("Test ")) | "\(.conclusion)  \(.name)"'
   ```

   The newest completed push run must be `main`'s head and `success` on every job, with `Node 18`,
   `Node 20` and `Windows (tests + drift)` listed; a proven run (its `Changed paths` summary names
   the train PR run that proved it) skips every leaf job's work, so read that train run's jobs instead. Every nightly `Test …` job must be `success`
   (a red `Secret scan` is not one of these). A red one blocks the release until it is fixed on
   `main`. The bump commit's own push run gates the publish: `release.yml`'s guard
   (`scripts/release-guard.sh`) refuses a tag whose commit lacks green required checks, so a red
   there means the tag publishes nothing until a fix lands (below).

   The version-bump PR lands directly (one up-to-date green PR) or as a one-member train
   (`npm run train -- <pr>`); tag the resulting `main` commit when its push run is green.

6. **Built artifacts** (CI's `builds` job; run locally if it has not run):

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

   `prove:pack` packs the tarball, installs it beside a core from npm and proves every entry, the
   types, the CLI's checked GLB and a replay with three.js inline that fetches nothing. Its summary
   line gives the tarball's size.

   Gate ORDER: these builds come BEFORE the release PR's CI runs the suite (item 5). CI's vitest shards include
   `editors/vscode/test/stdio.test.ts`, which compares the bundled server's stamped core version with
   the workspace version, so a stale `editors/vscode/dist/server.js` fails it after a version bump.

   Run every build and package step in the PRIMARY checkout, never a `.claude/worktrees/*` one: a
   worktree resolves the core by walking up to the shared repo and bundles that one.
   `editors/vscode/resolve-core.mjs` refuses in that case, and the `__CORE_VERSION__` stamp cannot
   tell the two apart.

7. **Every package whose version moves has a live trusted publisher on npmjs.** Its package page →
   Settings → Trusted Publisher must not read "Expired" (a "Pending validation" one validates on
   this publish if it is inside its 48 hours). An expired one fails the publish step with
   `npm error 404 Not Found - PUT https://registry.npmjs.org/@chanmeng666%2f<pkg>` right after the
   provenance statement is signed, and every later publish step in that job is skipped (1.72.1: the
   font package's registration had lapsed unused, so the core and the shim did not go out either). The
   fix is the owner's sign-in and security key: delete the expired entry, add a new one
   (`ChanMeng666` / `archlang` / `release.yml`, no environment, "Allow npm publish"), then rerun.

## After the tag (human / external steps)

- **Tag when the bump commit's CI is green, then prove the embed URL.** `deploy.yml` deploys
  `https://archlang.uk/arch-plan.js` and the `/embed` recipe pinned to package.json's version on
  jsDelivr, so it holds the docs deploy while npm lacks that core version (a 404 from the registry;
  the live site keeps the previous version; the playground and the MCP Worker deploy as usual). A
  hold is a warning in the Deploy run, and an error (a red Deploy run) once the commit that set the
  version is 6 hours old. Once the core is on npm, the tag's `release.yml` `redeploy` job dispatches
  `deploy.yml` for `main`'s tip if that commit's push run of CI is green; if it is not green yet,
  that run's own deploy follows when it goes green, and a red tip waits for the next green push. By
  hand, after a failed or re-dispatched release: `gh workflow run deploy.yml --ref main`. So a late
  tag only delays the docs site; it no longer breaks it. Still tag the moment the bump commit's CI
  run is green (about 30 s after a train merge, about 8 min after an unproven direct merge). It
  cannot go earlier: `release.yml`'s guard refuses a
  commit without green required checks, so a tag pushed before then fails "Guard the release", publishes
  nothing, and its `verify` job polls npm for each missing package for about 10 minutes. If that
  happens, wait for the CI run to go green and `gh run rerun <id> --failed` (1.59.0 was tagged at the
  merge and published by its rerun). When the publish is done and the Deploy run that `redeploy`
  dispatched has finished (before it, the live page still serves the previous version and proves nothing):

  ```bash
  curl -sI https://cdn.jsdelivr.net/npm/@chanmeng666/archlang@<version>/+esm   # expect 200
  ```

  then open `https://archlang.uk/arch-plan-demo.html` and check that both plans draw and the third
  element shows its `E_PARSE` box, or run its `@prod` case:
  `E2E_PROD=1 E2E_BASE_URL=https://archlang.uk npx playwright test -c docs-site arch-plan --grep @prod` #allow-local-heavy (a release step against the live site).

- **Release is tokenless OIDC.** The tag runs `.github/workflows/release.yml` (npm with provenance,
  then the MCP registry via github-oidc); re-runs are idempotent. Never add an npm token; an auth
  failure means redo the npmjs trusted-publisher registration (human with 2FA).
- **A failed publish leaves the live embed broken until the rerun publishes** (the site already
  pins the new version), so fix it at once. `gh run rerun <id> --failed` refuses while any job of the
  run is still going, and the "Verify the packages are on npm" job ran well past its ~10 minutes on 1.72.1's failed
  attempt. Cancel the run (`gh run cancel <id>`), then rerun its failed jobs.
- **MCP registry race.** The registry step can 404 on a version npm has published but not yet made
  visible. Both npm publishes have already succeeded; run `gh run rerun <id> --failed`. Never delete
  the retry loop (`docs/backlog.md` 4.7).
- **Confirm the registry entry is live.** After the registry publish, read the entry and check that
  `remotes` names `https://mcp.archlang.uk/mcp` and the description is `packages/mcp/server.json`'s:

  ```bash
  curl -s "https://registry.modelcontextprotocol.io/v0.1/servers/io.github.ChanMeng666%2Farchlang-mcp/versions/latest" | node -e "const s=JSON.parse(require('fs').readFileSync(0,'utf8')).server; console.log(s.version, s.description, JSON.stringify(s.remotes))"
  ```
- **Sigstore 409 on a provenance publish.** `npm error code TLOG_CREATE_ENTRY_ERROR … (409) an
  equivalent entry already exists in the transparency log` fails a publish job without publishing
  (seen on `publish-archlang-3d` at v1.54.0). Nothing is broken: `gh run rerun <id> --failed` publishes
  it with provenance; then wait out the npm visibility race below before checking `npm view`.
- **npm visibility race.** npm shows a just-published version only about 3 minutes after `npm publish`
  returns. The shim's core-exports check waits `VIEW_ATTEMPTS` x `VIEW_INTERVAL_MS`
  (`packages/mcp/scripts/check-core-exports.ts`, 8 minutes) for it; if it still trips, nothing is
  broken: run `gh run rerun <id> --failed` (idempotent).
- **A new npm package's FIRST version is published by hand by the owner** (as for
  `@chanmeng666/archlang-font-cjk`), then registered as a trusted publisher; later versions go
  through `release.yml`. `@chanmeng666/arch-plan` (0.1.0 published by hand) is published by `release.yml`'s
  `publish-arch-plan` job. The owner registers its trusted publisher once on npmjs.com
  (`@chanmeng666/arch-plan` → Settings → Trusted Publisher → GitHub Actions, repo `ChanMeng666/archlang`,
  workflow `release.yml`, no environment); until then that job fails with an auth error and nothing
  else is affected. Its `prepack` refuses a stale root `dist/`, so `npm run build` first when publishing by hand.
  npmjs lists a new trusted publisher as "Pending validation" and it LAPSES unless one publish goes
  through it within about 48 hours, so register only when a core release is about to go: right after registering, a NEW version of that package must go
  out with the next core release (bump it, merge, push the `v<core version>` tag; the tag's run skips
  every version already on npm and publishes only the new ones). `gh workflow run release.yml --ref main`
  publishes nothing: the guard (`scripts/release-guard.sh`, since 2026-11-09) refuses a ref that is not
  the `v<core version>` tag, and every publish job `needs: publish`. On the
  registration form tick "Allow npm publish" (`release.yml` publishes directly; the form prefers staged
  publishing and warns), label free, environment empty. Afterwards `npm view` lists a `0.0.0-stage`
  placeholder version made by npm's staged-publish machinery: ignore it, never unpublish it by hand.
  Any NEW package follows this order: first version by hand, register, then a NEW version through
  `release.yml` within 2 days (<https://docs.npmjs.com/trusted-publishers>: "must complete its first
  successful publish within 2 days", then it expires and must be deleted and recreated). A rerun
  validates nothing when every version is already on npm, since it skips them: bump first.
  arch-plan did this (0.1.0 by hand, without provenance; 0.1.1 through the workflow, with it).
  npm cannot register a publisher for a package that does not exist
  (<https://docs.npmjs.com/cli/v11/commands/npm-trust>: "must already exist on the npm registry").
  **`@chanmeng666/archlang-3d`** is this case, and the plan is decided (arch-plan's route):
  1. Date the `[0.1.0]` section of its `CHANGELOG.md`, merge, and run item 6's `prove:pack` with
     `PLAYWRIGHT_BROWSERS_PATH` at an empty directory: a version cannot be taken back, and a machine with
     a browser hid that `view --replay` failed without one (0.1.0).
  2. The owner publishes 0.1.0 by hand, from the primary checkout after root `npm run build`:
     `npm publish -w packages/archlang-3d --access public` (no `--provenance`: npm refuses it off a
     supported CI, and `publishConfig` omits it for this reason; `prepack` builds). Until then the
     job skips with a notice. 0.1.0 carries no provenance.
  3. The owner registers: npmjs.com → package → Settings → Trusted Publisher → GitHub Actions,
     `ChanMeng666` / `archlang` / `release.yml`, environment empty, tick "Allow npm publish".
  4. Within 2 days: a PR with the 0.1.1 bump (item 2's list), merged, then the next core release's
     `v<core version>` tag. The job publishes 0.1.1 with provenance, which validates the
     registration. Confirm with `npm view @chanmeng666/archlang-3d@0.1.1 dist.attestations`.

  Every later `@chanmeng666/archlang-3d` version is published the same way: only by a core
  release's `v*` tag run, and only when its `package.json` version is not on npm.
- **VS Code Marketplace and Open VSX: one workflow, tokenless.** `publish-openvsx.yml` publishes
  `ChanMeng.archlang` to both stores through trusted publishing (OIDC; Marketplace policy on the
  `ChanMeng` publisher since 2026-12-08, Open VSX registration before it). Each store skips a
  version it already has, so the run is safe to repeat. After a release that bumps `editors/vscode`:
  1. Dispatch it on the tag, never `main` (it builds the ref it runs on):
     `gh workflow run publish-openvsx.yml --ref v<core version>`, then watch the run. It packages
     one `.vsix`, publishes to the Marketplace, reads the version back from the gallery (vsce can
     report success on a gallery 404), then publishes to Open VSX.
  2. Verify the published package: download
     `https://marketplace.visualstudio.com/_apis/public/gallery/publishers/ChanMeng/vsextensions/archlang/<version>/vspackage`
     and check INSIDE it: `Identity Version`/`Publisher` in `extension.vsixmanifest`;
     `extension/package.json`'s version and core range; `ARCHLANG_CORE_VERSION` in `dist/server.js`;
     the release's new keywords/error codes in `dist/core.mjs` (the core is bundled there once).
     Search with a literal matcher, never a regex. Check `https://open-vsx.org/api/ChanMeng/archlang`.
  3. An auth failure means redo that store's trusted-publisher registration (the workflow header
     names both), never add a PAT. A failed Marketplace step does not stop the Open VSX step, and a
     re-run skips what each store already holds (`--skip-duplicate` covers a version the gallery
     is still verifying).
  4. Fallback when the Marketplace step cannot publish: the web upload in the owner's signed-in
     Chrome (needs the owner's go-ahead for this release; a published version cannot be withdrawn).
     1. Build FROM THE TAG, not `main`: a worktree at `v<core version>`, root `npm run build`, then
        `npm run package` in `editors/vscode`. Upload the highest un-uploaded `.vsix` only.
     2. Verify INSIDE that `.vsix` before uploading, as in step 2 (`extension.vsixmanifest`
        Identity, `extension/package.json`, `ARCHLANG_CORE_VERSION` in `dist/server.js`, new codes
        in `dist/core.mjs`).
     3. `https://marketplace.visualstudio.com/manage/publishers/ChanMeng` (wait ~6 s; signed in
        means it names `ChanMeng666@outlook.com`; if it asks for a sign-in, stop and ask the owner,
        never type a password) → the ArchLang row's "More Actions..." (locate it with
        `javascript_tool`; `find` misses it) → Update → `file_upload` the ABSOLUTE `.vsix` path →
        Upload. Live when the `vspackage` URL above answers 200 (minutes).
     4. Then make sure Open VSX has the version: if the run skipped or failed its Open VSX step,
        dispatch `publish-openvsx.yml --ref v<core version>` again (it now skips the Marketplace).
- **MCPB bundle (automatic).** `release.yml` builds `archlang-mcp-<mcp version>.mcpb` (`npm run
  build:mcpb`, proven with `npm run prove:mcpb`) and attaches it to the GitHub Release, best-effort:
  the Claude Desktop extension. The manifest is generated, never committed. Smithery is no longer a
  step: it was acquired by Arcade and closed publishing on 2026-10-31 (its CLI login returns 404 and
  the `chanmeng-dev/archlang` listing is gone), so the `.smithery.mcpb` variant was retired.
- **OpenAI plugin directory (submit and publish are human steps).** Hosted tool calls follow `main`; ChatGPT's tool definitions follow only after a scan, so after a deploy that changes the hosted tools or instructions press Rescan on the portal's MCPs tab (`docs/integrations.md`, OpenAI step 6). The hosted tools follow `main`,
  but the listing's skills pin the CLI to the version in their ZIP, so they stay on it until a new
  ZIP is published. After a release that changes the skills or the language: in the primary
  checkout, `npm run build:openai-plugin`, then "Create draft from ZIP" in the portal; an agent may
  upload it. An update between core releases keeps the CLI pin and names a higher plugin version,
  `npm run build:openai-plugin -- --plugin-version=<version>`. Wait for the scans, then the owner submits (six attestations) and publishes. Steps in
  `docs/integrations.md`.
- **ClawHub skill (OpenClaw).** Republish `skills/archlang` at the core's version:
  `clawhub skill publish skills/archlang --slug archlang --name ArchLang --version <core>`. The CLI
  is installed globally; `clawhub login` is the owner's device flow, so an agent asks the owner to
  log in when `clawhub whoami` fails. Check with `clawhub inspect archlang` (latest and the scan).
- **Docker MCP Catalog.** The entry (`servers/archlang/server.yaml` in `docker/mcp-registry`, from
  the owner's fork `ChanMeng666/mcp-registry`) pins an archlang commit. When the MCP package's
  version moved, open a follow-up PR there that moves `source.commit` to the release commit
  (`docs/backlog.md` O.17). While the entry's own PR (#6704) is still open, move `source.commit` on
  that PR's branch instead (`gh api -X PUT repos/ChanMeng666/mcp-registry/contents/servers/archlang/server.yaml`
  with the file's `sha` and `branch`).
