# Backlog

Forward-looking work queue. **`CHANGELOG.md` remains the only record of what shipped** — this file
records what has not, and is deleted from as items land. Item numbers are stable identifiers, so a
gap in the sequence means that item shipped; the commit that closed it is cited by whatever
referenced it. Closed entries are archived verbatim in the private sibling repository, at
`archlang-lab/backlog-archive.md` (`npm run backlog:archive`, i.e. `scripts/backlog-archive.mjs`, does the move; a finished entry reads `— \`done\` by #N` so it is archived); an archived id that a
tracked file still cites leaves a one-line tombstone `- <id> · <title> — <status> → archived (lab)`.
Every heading here reads ``### <id> · <title> — `<status>` ``, with status one of `todo`, `declared`,
`parked`, `deferred`, `decision` (waits on the owner), `note`. `docs/backlog-index.md` lists them all; it is
generated, so run `npm run gen:backlog-index` after any heading change.

It is also the state file for the `/loop` burn-down driver:

```
/loop Read docs/backlog-index.md. Take the topmost row whose status is `todo`. Locate it with
`grep -n '^### <id> · ' docs/backlog.md` and read from that line to the next `### `. Dispatch one
Opus subagent with isolation:"worktree" to implement it, run that item's stated verification gate,
then report the diff and the gate output to me and STOP for approval. Do not commit, do not
push, do not start a second item in the same tick.
```

Gates and merging: `AGENTS.md` (local gate is `check:quick`, CI is the full gate) and `docs/agents/gotchas.md` § Tooling & process (a clean auto-merge of a moved function is not evidence). One worktree per item; never two concurrent items on the same file. Items list only what they add on top.

**Read an entry's observations as evidence and its diagnosis as a hypothesis.** Symptoms here have
been reliable; stated causes have been wrong about as often as right. Check the arithmetic of a
stated cause before building on it, re-measure any number an entry quotes, and when an entry leaves
open which of two components is wrong, settle that first. Correct the entry in place when you close
it.

---

## Awaiting an owner decision

Each of these changes shipped output or tooling in a way the code cannot choose for itself. None
is to be started until its question is answered; the entry named holds the evidence.

| Item | The question |
|---|---|
| SR.45 | Export `evaluateIn` from the public surface, so a third-party element reading `ctx.evaluate` can apply the wrapper rule? It changes the public surface (ADR 0018). |

---

## Programmes with their own card list

A programme keeps its cards, decisions and evidence in its own folder, and this file only points
at it. Its cards follow the same rules as entries here: stable ids, deleted when they land.

| Programme | Folder | What it is for |
|---|---|---|
| Plan soundness (`PS*` cards) | `docs/plans/plan-soundness/` | Professional rules and taste: relation-first authoring, validity checks that read existing facts, a change model (`impact`, `keep`), a taste score. Takes over G.12 as card PS3 |
| Preview and remodel (A–F cards) | `docs/plans/preview-and-remodel/` | The downstream `packages/archlang-3d` reader of a resolved plan (ADR 0030, plan `docs/plans/archlang-3d/`) and the renovation wedge (wall status, a lock check, quantities, imperial input) |
| Drawing set (`DS*` cards) | `docs/plans/drawing-set/` | A scheme-stage drawing set from one model: derived indicators, a site layer, sections and elevations in `packages/archlang-3d`, analysis diagrams, a sheet pack |
| Engineering health (`EH*` cards) | `archlang-lab/plans/engineering-health/` (closed; dormant findings: EH.1) | Mechanical guards for every breakage class the 2026-11-09 audits found, CI/release/deploy signal, pure-move splits of the churn hotspots, generated maps, the backlog split |
| Math foundations (`MF*` cards) | `docs/plans/math-foundations/` | Exact clear width, walking distance, a footprint × height-interval model (wall-hung, ceiling-hung, curtains; `mount` as pure data in MF12, while 5.5's "above the cut" spelling stays its own question, MF-D3(a)), and the groundwork for drawing-set sections. Takes in M.12 as MF5 and M.16's clear-width item as MF1 |
| Checker reach (`CR*` cards, follow-ups `CRF*`) | `docs/plans/checker-reach/` | Interop (OpenPlan3D import, later OAS), short share links and preview cards, free 3D orbit, a write guard (`--expected-hash`), a public check suite and a versioned language spec before and after Show HN |
| Borrow from archify and archlang-section (`BW*` cards) | `docs/plans/borrow-archify-section/` | A one-command delivery with a hashed receipt, version-identity checks, a skill-version check for U.15's `doctor`, and the `describe()` facts a downstream section tool reads (datum, ground, stair risers). Rulings RM-D119…RM-D123 |
| Agent authoring and extensions (`AF*` cards) | [Scenarios](plans/product-roadmap/design/agent-design.md) and [order](plans/product-roadmap/v3.md#agent-design) | Checking original requirements, preserving selected edits, reporting extension losses and helping independent authors reuse components. |

---

## Wave 3 — hygiene, freshness, and the missing example

### 3.1 · Nightly is red — secret-scan false positives (issue #66; again since 2026-11-30) — `todo`

**Red again since 2026-11-30, the same class of false positive (recorded 2026-12-05).** Every nightly from 2026-11-30 (runs 46422340140 … 47262014192) fails only on `Secret scan (gitleaks)`; every `Test …` job is green, so `.claude/commands/release-check.md` does not count it, and 1.71.0 shipped over it. The findings are the `generic-api-key` rule matching digest pins (hex SHA-256 values) in test files, e.g. `test/import-module-lets.test.ts` (`["eval/goldens/accessible-bath.arch", "…"]`, commit 6095eab4), with more fingerprints already skipped from `test/byte-identity-baseline.ts`, `test/while-byte-identity-baseline.ts`, `test/room-arc-edges.test.ts` and others. No credential leaked. Every new digest pin can trip it again, so allowlisting by fingerprint one at a time does not keep up: fix it with a gitleaks allowlist that matches only the digest-pin shape in `test/**` (a 64-hex value in a pin table), verified by a planted real-looking key in a test file still being caught. Never switch the `generic-api-key` rule off. Card SR-side pointer: `docs/plans/showcase-redesign/handoff.md` §3.6.

**Corrected 2026-09-04 by reading the job list, and the entry was wrong twice over.**

**Wrong about WHICH job.** The failing job is **`Secret scan (gitleaks)`**. `Dependency audit
(report-only)` **passes** — it is report-only by design and cannot fail the night. So every night
this entry has been blamed for was a secret-scan failure.

**The gitleaks half is now fixed** (`.gitleaksignore`): three findings, all in
`paper/experiments/ecosystem/results-2026-08-22.json` at commit `ba3bbc4c`, all matched by the
`sourcegraph-access-token` rule, which fires on a bare 40-character hex run — and a git commit SHA
is one. Two are SHA-pinned GitHub Action references in a third party's workflow diff, the third is a
public npm package's `revision`. All three are other people's public commit SHAs; none is a
credential. They cannot be deleted, because `paper/` moved to a separate repository on 2026-08-26 and
gitleaks scans the FULL HISTORY. Allowlisted by commit-pinned fingerprint, so nothing else in that
file — or anywhere else — is suppressed. Verified locally: 648 commits, 0 findings; removing one
fingerprint makes exactly that one reappear.

**Wrong about the ADVISORY COUNT, which has quadrupled.** The entry says six advisories tracing to
exactly two roots. Measured 2026-09-04:

```
npm audit → 19 vulnerabilities: 2 critical, 9 high, 8 moderate
```

across a dozen roots — `brace-expansion`, `fast-uri`, `ip-address`, `js-yaml`, `linkify-it`,
`nanoid`, `postcss`, `undici`, `qs`, `hono`, `@hono/node-server`, `dompurify`, `esbuild`, `vite`,
`vite-node`, `vitest`, `@vitest/mocker`, `@vitest/coverage-v8`, `vitepress`. **Re-measure before
working from any of this.** It splits into three jobs that must not be one PR:

- **(a)** the leaf/transitive bumps with `fixAvailable: true` — the bulk, lockfile-only where possible.
- **(b) `vitest` 5.0.0, a MAJOR**, dragging `vite`, `esbuild`, `vite-node`, `@vitest/mocker` and
  `@vitest/coverage-v8`. The only route past both criticals. Its own worktree, its own PR, with the
  full four-workspace suite plus both E2E legs as the gate.
- **(c) `vitepress`, `fixAvailable: false`** — record it as accepted with a reason; do not force it.

**History, up to the residual table below:** the counts and versions from here to that table are as measured
on their dates. Since then `vitest` moved to 3 and `vite` to 6 (RM9.176), and overrides took `tsup`'s `esbuild`
to 0.28 and `vitepress`'s `vite` to 6. The table is the current state.

**(b) IS DEFERRED, and the reason is a measurement rather than a preference (owner call,
2026-09-04).** After (a), **`npm audit --omit=dev` reports 0 vulnerabilities** — every one of the
seven residuals is a DEV dependency. That is not an aside: `nightly.yml`'s dependency job runs
exactly `npm audit --omit=dev --audit-level=high`, which now exits 0, so the residuals do not appear
in this project's own security gate at all. Neither critical ships: `vitest` and
`@vitest/coverage-v8` are the test runner, absent from every published artifact, and the `vitest`
advisory itself is against the **UI server** (`--ui`), which nothing here starts —
CI runs `vitest run`.

Against that, (b) costs more than it first looked: it is `vitest` **2.1.9 → 5.0.0, three majors**,
across 281 test files (re-measured 2026-10-03; 203 when written) and four workspaces, with the snapshot-format risk that carries in a repository
that treats a moved golden as a finding to explain rather than a diff to bless. It does **not** clear
`esbuild` (tsup's node, see above), and it **splits** the `vite` tree that `vitepress@1.6.4` currently
shares, so (c) gets no better either. Five of seven advisories clear, all of them dev-only.

**Answered 2026-12-16 (RM-D262): take (b) now, as card RM9.176, on its own train.** The triggers below no longer gate it.

**Take (b) when one of these fires — not before:**
1. `npm audit --omit=dev` stops reporting 0, i.e. an advisory reaches a shipped dependency.
2. `vitepress` ships a release that wants `vite` 8, so (b) and (c) stop pulling apart.
3. Something else needs `vitest` 3+ on its own merits (a feature, a Node version, a plugin).
4. `tsup` ships a major that can reach `esbuild` 0.28, making a single pass clear all four groups.

Do **not** treat "two criticals outstanding" as a trigger on its own — that number is `npm audit`'s
default all-dependency reading, and the honest one for this repo is the `--omit=dev` figure, which
is 0.

**(a) is DONE (2026-09-04), and it was lockfile-only — no manifest moved.** All twelve
`fixAvailable: true` roots cleared with a plain `npm audit fix` (never `--force`), a 45-line
`package-lock.json` diff and nothing else:

```
before:  19 vulnerabilities (2 critical, 9 high, 8 moderate)
after:    7 vulnerabilities (2 critical, 1 high, 4 moderate)
```

Every move was a patch or minor: `@hono/node-server` 1.19.14→1.19.17, `brace-expansion`
2.1.1→2.1.4 and 5.0.6→5.0.9, `dompurify` 3.4.11→3.4.14, `fast-uri` 3.1.2→3.1.7, `hono`
4.12.29→4.13.5, `ip-address` 10.2.0→10.7.0, `js-yaml` 4.2.0→4.3.2, `linkify-it` 5.0.1→5.0.2,
`nanoid` 3.3.15→3.3.18, `postcss` 8.5.15→8.5.28, `qs` 6.15.3→6.16.0, `undici` 7.28.0→7.29.0.
**Not one output byte moved** — a 95-artifact SHA-256 sweep (`describe()` + `lint()` + every
storey's SVG across all 30 examples) is identical before and after, proved non-vacuous in both
directions first. `hono`/`@hono/node-server` are `@modelcontextprotocol/sdk`'s, i.e. `packages/mcp`'s
transitive tree; **the shim needs no version bump for this**, because its own `package.json` is
byte-unchanged and a consumer resolves its own transitive tree from the published manifest, not from
this lockfile.

**(a) was re-run 2026-10-03, again lockfile-only.** Trigger 1 above had fired in between —
`npm audit --omit=dev` reported 4 (1 low, 3 moderate: `dompurify`, `fast-uri`, `hono`,
`ip-address`) — and every one of them cleared with a plain `npm audit fix` (npm 11.18.0, the
version `release.yml` pins, so the diff carries no lockfile-format churn), a 64-line
`package-lock.json` diff, every manifest byte-unchanged:

```
before:  20 vulnerabilities (2 critical, 9 high, 8 moderate, 1 low)   --omit=dev: 4
after:   13 vulnerabilities (2 critical, 7 high, 4 moderate)          --omit=dev: 0
```

Moves, all patch or minor: `brace-expansion` 2.1.4→2.1.7 and 5.0.9→5.0.12 (three nodes),
`dompurify` 3.4.14→3.4.16, `fast-uri` 3.1.7→3.1.8, `hono` 4.13.5→4.13.12, `ip-address`
10.7.0→10.7.3, `markdown-it` 14.2.0→14.3.2, `undici` 7.29.0→7.30.0. No output byte moved: the
byte-identity suites in CI's `npm run check` pass unchanged. The vsce chain in the table below is new and
is **not** (a) despite npm's `fixAvailable: true`: `braces` has no fixed release (`<=3.0.3` is every
version), and the only route around it is `@vscode/vsce` 4.0.0, outside the manifest's `^3.2.1` —
3.9.2 is the newest stable 3.x.

**A correction to (b) that the next agent needs: `vitest` 5 will NOT clear the `esbuild` advisory.**
npm 10 reports `esbuild`'s `fixAvailable` as `vitest@5.0.0` (`5.0.3` on 2026-10-03; npm 11.18.0
reports `false` for `esbuild` and `vite`), but that only reaches
`node_modules/vite/node_modules/esbuild@0.21.5`. The **other** node in the advisory,
`node_modules/esbuild@0.27.7`, is **tsup's** — and `tsup@8.5.1`, the latest 8, pins `esbuild ^0.27.0`,
which cannot reach the fixed `0.28.1`. So that one has **no fix at any version of tsup 8** and is a
fourth group, not part of (b). Exposure is nil either way: both `esbuild` advisories
(GHSA-67mh-4wv8-2f99, GHSA-g7r4-m6w7-qqqr) are against `esbuild serve`, a dev server tsup never
starts. Note also that the root is on **`vitest` ^2.1.8** (resolved 2.1.9), so (b) is a *three*-major
jump, and `vitepress@1.6.4` pins `vite ^5.4.14` — it shares the one hoisted `vite@5.4.21` with
vitest 2 today, but `vitest` 5 wants `vite` 8, so (b) will **split** that tree rather than fix
`vitepress`. (c) clears only on a `vitepress` release.

**Residual after (a), grouped by why (re-measured 2026-12-23; `npm audit`: 6, 3 high and 3 moderate;
`--omit=dev` 0). That second figure cannot see what the VS Code extension bundles from its `devDependencies`
(`vscode-languageclient` and its `semver`); neither row below is bundled:**

| root | sev | why it stays |
|---|---|---|
| `vitest`, `@vitest/mocker`, `@vitest/coverage-v8` | moderate | GHSA-82fw-gwwq-j7x9 and GHSA-qxg6-89mg-rqv8 are fixed only in vitest 4.1.12 and later, which drops Node 18: the owner keeps Node 18 (RM-D282, RM-D308). Both need a reachable dev server running `mockerPlugin()`/`interceptorPlugin()` or browser mode; nothing here uses either |
| `parse5`, `jsdom`, `@types/jsdom` | high | GHSA-wp8c-jm64-5g84, fixed in `parse5` 8.1.1. `parse5` 8 is ESM only and `jsdom` 26, the last major whose `engines` take Node 18, asks for `parse5` 7, so an override is not safe there. Tests only, on HTML the tests write |

Outside npm, `e2e/requirements-render.txt` pins `pillow` 13.0.0, the newest release, and GHSA-rr9w-vmjp-9cg9
has no fixed release yet. It needs `ImageMath` on an untrusted image; this repository never calls it, and the
file is a local-only render CI never installs. Bump the pin when a fixed Pillow is out.

Root `overrides` carry three fixes that the parents' ranges do not reach. Drop each once its parent asks for
a fixed version itself: `tinypool` 2 under `vitest` 3 (its `engines` leave out Node 18, but its code runs there:
the Node 18 shards verify this on same-repository `train/`, `release/` and `integration/` code PRs
and on unproven code pushes to `main`), `minimatch` 11 under `@vscode/vsce`, and `minimatch` 11 with
`glob` 14 under `test-exclude` (nightly coverage, Node 22).

**A separate finding, not a vulnerability — RESOLVED 2026-09 by the hosting migration:**
`docs-site/.vercel/.env.production.local` held a JWT. It was gitignored (by a `.vercel` line in
`docs-site/.gitignore`), never tracked, and appears nowhere in history — a local Vercel CLI
artifact, no exposure. Both `.vercel/` directories were **deleted** when the sites moved to
Cloudflare Workers, along with the two gitignore lines that covered them (`playground/.gitignore`
held nothing else and went with them), so the file no longer exists on any machine that pulls this
branch. Kept here rather than removed because a directory-mode scan of an older checkout, or of a
working copy that never cleaned up, will still surface it — and the answer is still "a local CLI
artifact, no exposure". **The Cloudflare equivalent is `.wrangler/`** — local state and caches that
`wrangler` writes beside each `wrangler.jsonc`. It holds no credential (`wrangler` reads
`CLOUDFLARE_API_TOKEN` from the environment; in CI that is a repository secret, never a file), but
unlike `.vercel/` it is **not currently gitignored anywhere**. Add it before someone commits one.

**The lesson this entry is now an instance of:** a permanently red gate is a disabled gate that still
costs CI minutes. Left alone, the secret scan would have failed every night forever over three public
SHAs, training every reader to scroll past the job where a real finding would eventually appear.

**One framing from the original entry survives and still matters:** the shim is **stdio-only**, so
the `hono` and rate-limit code paths are unreachable at runtime — record that in the issue rather
than implying exposure. And a shim bump drags the pack-time resource law with it: the version must
land in `packages/mcp/package.json` **and both** of `server.json`'s version fields, or the release
workflow `npm view`-skips it and nothing reaches either registry.

- 3.2 · One playground origin constant — done by #841 → archived (lab)

### 3.3 · Adopt the two biome 2.6 rules switched off by the upgrade — `todo`

The 2.6 upgrade (RM0.5) switched these off in `biome.jsonc` so the bump changes no behaviour; adopt
each deliberately, one PR each, proving the fix is behaviour-neutral: `useMathMinMax` (34 warnings;
`Math.min`/`max` differ from the ternary on NaN and -0) and `useDomNodeTextContent` (2 warnings;
`innerText` is not `textContent`). `usePlaywrightValidDescribeCallback` (255 errors) stays off for
good: a false positive on our own `describe()`. Biome 2.6 also formats Markdown and YAML; both stay
excluded in `files.includes`.

### 3.4 · Replay scratch-directory removal: residue of the leak fix — `todo`

Non-blockers from the review of the scratch-directory fix (`removeScratch`,
`packages/archlang-3d/src/replay/video.ts`): (1) it uses sync `rmSync` with retries, which blocks
the event loop up to ~2 s per render under a lasting lock; `rm` from `node:fs/promises` takes the
same options; (2) a lasting removal failure is now silent: no log line or report field says a
directory was left; (3) no test pins that a failed removal keeps a SUCCESSFUL render's result, or
that a rejecting `browser.close()` still removes the directory; (4) the Windows cause (empty
directories left by parallel renders) is a hypothesis: a probe with a held file reproduced a
non-empty directory and a thrown error, not an empty one. If empty `archlang3d-replay-*`
directories still appear in the temp folder after the fix, investigate again.

### 3.5 · File-URL path guard: residue of the #915 fix — `todo`

Non-blockers from the review of #919 (`test/file-url-paths.test.ts`): (1) the guard misses realistic
variants: a three-slash `file:` template, `"file://" + path`, a destructured or stored
`new URL(import.meta.url)` whose `pathname` is read later or on the next line (the scan is per
line), `import.meta.url.replace("file://", "")`/`.slice(7)`, and `.tsx`/`.cts`/`.jsx` files; no
tracked file has one today; (2) `check:quick` selects the guard only for `scripts/` changes, and only
because of its `toContain("scripts/check-quick.mjs")` sanity literal (`scannedTrees()`,
`scripts/gate-select.mjs`), so the pattern returning in `dataset/` or `packages/*/scripts/` is
caught by CI, not locally; (3) `dataset/generate.ts` keeps its `endsWith("generate.ts")` fallback,
which also matches `eval/g1/generate.ts` if that script ever imports it; the `realpathSync` idiom in
`scripts/risk-tier.mjs` is the narrower replacement for all three entry-point checks; (4) no run of
`check:quick` from a checkout under a path with spaces has been recorded.

### 3.16 · The `bathroom` concept counts a room with only a WC — by design — `note`

Owner ruling, 2026-11-18: the `bathroom` concept (`src/intent-concepts.ts`) matches a room by its label
("bath", "shower room", …), its room type `Bathroom`, or `uses bath` or `uses wc`, so a WC-only room
matches; it reads no fixtures. The Chinese 卫生间 means either, so this is a question of
meaning, not a bug, and the behaviour stays. A stricter concept for a full bathroom (bath or shower
required) is added only when a brief needs it. Reported by the ArchCanvas eval, together with a second
ask (a combined kitchen and living room credited once); that ask is withdrawn because its eval inputs
were wrong (one room meets one requirement, so a caller asserts a combined room once).

### 3.17 · Frozen public tables: residue of #968 — `todo`

Non-blockers from the second review of #968:

1. `test/ast-values-frozen.test.ts` walks `Object.entries`, so a future frozen `Set` or `Map` table passes while staying mutable.
2. 40 of the 72 object-valued root exports are still not deep-frozen (`ROOM_TYPES`, `ERROR_CODES`, `PAPER_SIZES`, `THEMES`, `DEFAULT_THEME`, `PLAN_JSON_SCHEMA` and others). This predates #968, but the same reason for freezing applies to them. Freezing them is a behaviour change for a consumer that mutates them, so decide the release class first.
3. PR CI never runs `test/index-values.test.ts` on Windows. Standalone on a Windows laptop, its program build took 9.8 s over 912 files against its 60 s timeout; `types: []` cuts that to 4–6 s with the same result.
4. The new top-level `Object.freeze` calls carry no `@__PURE__` mark (`src/pure.ts`), like 27 other freezes in `src`. No measured effect.

- 3.18 · The playground's first-use bundle has about 1.9 KB of headroom left — done by #976 → archived (lab)
- 3.19 · The compiler path has about 0.7 KB of headroom left — done by #1002 → archived (lab)
- 3.19b · The first use has about 1.3 KB of headroom left after 3.19 — done by #1005 → archived (lab)
- 3.20 · Reclaim the compiler chunk after the RM-D114 re-take UP — done by #1385 → archived (lab)

### 3.21 · Local-gate hook: known bypasses and false blocks — `todo`

Found in the review of the CG39 hook change, which reverted to `main`'s matching (no reader exemption
survived review: sed `e`, awk `system()`, write-then-run, `xargs`/`read` from a file, PowerShell
`npm run (cat f)`). Measured against `.claude/hooks/local-gate.mjs` `verdict()`:
(1) **bypasses** of CI's suites: a quoted name (`npm run "check:drift"`, CI's job) and `npm t` (each
returns null; the option and `npm.cmd` forms are refused since TR4); (2) **false blocks** of read-only commands that
name a script unquoted: `git -C <repo> log -S check:drift`, CI's script read by `npm pkg get scripts.check:3d`,
`grep -rn check:3d …` (quote the name to search; this is the accepted cost). A fix pins each case in `test/local-gate-hook.test.ts`, blocked or allowed, and
keeps `test/agent-docs-gate.test.ts` flagging the same doc lines; a reader allow-list is not the fix.

### 3.22 · Taste advice cites a lab-only file in its shipped `source` text (declined) — `note`

Found in the review of CG40 (the source-comment ratchet). Three `source` strings in `src/taste/advice.ts`
(R9 aspect, R16 corner doors, R18 rectangularity) end with `(design-taste.md §4)`, a file only the
private lab repository holds, so a public reader of the advice cannot open it. They are shipped output,
not comments: the ratchet's lab-citation guard reads comments only and leaves them, and CG40 left them
unchanged so no SVG, `describe()` or `lint()` byte moves.
**Declined:** rewording moves 798 taste-digest rows (the advice `source` is hashed); the citation stays.

## Found by a consumer's bundler (2026-11-28)

- BND.1 · The bundled font lookup breaks a consumer's Turbopack dev server — done by #1081 → archived (lab)

## Found in the buildwithclaude review (2026-11-28)

Two follow-up suggestions from davepoon's review of the ArchLang plugin listing, merged as
[davepoon/buildwithclaude#871](https://github.com/davepoon/buildwithclaude/pull/871) on 2026-11-28
(comment: [issuecomment-7236555341](https://github.com/davepoon/buildwithclaude/pull/871#issuecomment-7236555341)).
He checked `plugins/archlang` at `50b5ac2`. Neither suggestion blocked the merge.

### SK.1 · Pin the CLI version in the Claude skills — `todo`

**Observed** ([davepoon's review](https://github.com/davepoon/buildwithclaude/pull/871#issuecomment-7236555341)
of buildwithclaude#871, 2026-11-28): "Pin the CLI in the skills:
`npx -y @chanmeng666/archlang@1.68.2` rather than the floating latest."

All five skills (`skills/*/SKILL.md`) tell the agent to run `npx -y @chanmeng666/archlang` with no
version. A later, incompatible CLI can change what a skill expects. He named 1.68.2 because that
was the plugin commit's version; do not leave that literal in the files.

**Hypothesis.** Pin at generate-or-release time from the package version (AGENTS.md: versions come
from npm/tags, never a hand-written doc). The shape is `npx -y @chanmeng666/archlang@<version>`.
Related residue: SR.32 item 4 (the `compatibility` line and docs-flags) and RM9.26 (README wording,
already shipped as #1066).

**Gate:** every skill invocation of the CLI is pinned; the pin is derived, not retyped; skill tests
and `check:quick` stay green. **Size:** S.

### SK.2 · `archlang-export` should ask before adding `--install` — `todo`

**Observed** (same review): "`archlang-export` adds `--install` by default for PDF/PNG. That runs
`npm install` in the user's current directory, so it would be nicer to ask first."

`skills/archlang-export/SKILL.md` puts `--install` on the happy-path compile commands for PDF and
PNG (step 4). `--install` is the CLI's opt-in that runs the package manager in `cwd` (npm
`install` or yarn `add`) for a missing optional render dependency (`@resvg/resvg-js` or `pdfkit`)
and retries (`src/cli/serialize.ts`, `autoInstall`). SVG and DXF need no optional deps.

**Hypothesis.** The skill should add `--install` only after the user agrees, because it writes
packages into the current folder. If they decline, keep a path: SVG or DXF, or a later retry.
The skill already has a "missing optional package: repeat with `--install`" fallback; use that
after consent, not as the default. The umbrella `skills/archlang/SKILL.md` also mentions
`--install` on preview; keep the two consistent.

**Gate:** the export skill's happy-path PDF/PNG commands do not include `--install` until the user
has agreed; a declined install still has a path. Skill tests green. **Size:** S.

## Found while fixing the 3D floor seams (2026-12-02)

### FS.1 · A thicker wall ending on a thinner one pokes past its far face — `todo`

Now card RM9.1088, with the newer count of the drawings it moves in `docs/plans/product-roadmap/design/lb-build-walls.md`.

A wall end is square-capped half its own thickness past its end (`wallBand`,
`src/geometry/band.ts`), so a 200 mm stem ending on a 100 mm wall stands 50 mm proud of that wall's
far face, in the plan's poché and in the 3D preview alike: a 200 × 50 mm bump into the room beyond.
`townhouse`'s `spine` on `w_back` shows it on every storey; the smallest repro is
`wall { (0,3000) (6000,3000) }` at 100 mm with `wall { (3000,0) (3000,3000) }` at 200 mm (the
outline runs `3100,3050 → 3100,3100 → 2900,3100 → 2900,3050`). ADR 0027 states the cap rule, names
this very case as intended ("its cap takes a little more than the thinner wall's inset") and measures
net area off it, so stopping the cap at the meeting wall's far face revises the ADR and moves drawings
and `describe()`'s net areas (`townhouse`'s `r_kitchen`, `r_bed2`, `r_master`: 17.14 → 17.15 m²).

Decided by RM-D143 (`docs/plans/product-roadmap/rulings.md` §6.56): fix it, in scope only. Where a
wall end lands inside the continuous run of one other wall (not at its endpoint), that end's solid
is clipped at the other wall's far face (an offset line, or a concentric arc on a curved run), so an
off-centre, angled or curved T stands proud nowhere; for a square T on the centreline that equals a
cap of the smaller half-thickness. Only the wall whose run holds the end counts. Free ends, L
corners, collinear thickness changes and junctions of several wall ends kept ADR 0027's cap (FS.4, which has
since given two-end L corners a mitre).
Over the 38 examples only `townhouse` has such a joint (`spine` 200 mm on `w_back` 100 mm, once a
storey). Every consumer of `wallBand` (net area, quantities, the wall's `bounds()`, the facade, the
joinery and the 3D preview reading it) gets the same clipped solid. Every other example stays
byte-identical in SVG, `describe()` and `lint()` (pinned by test); `townhouse`'s moves (net areas,
`--facts quantities` and `takeoff` face lengths and net perimeters, each storey's net total) are
explained in the PR, never re-pinned to green. The same PR amends ADR 0027's Decision §1 and its
consequence, the two "square cap at a free end" notes in `docs/analysis.md`, and says the area change
under Changed in `CHANGELOG.md`. A compiler change, not a small card: `v3.md` §3 stage 1b core lane,
after 1.70.0.

### FS.4 · Thicker walls stand proud in line and where three or more ends meet — `note`

Decided by RM-D390 (2026-12-23) on the three corners measured in #2058: where exactly two straight wall
ends meet, the corner is the one a bent wall has, and the thicker wall owns what the mitre leaves over
(ADR 0027, "Corners of two walls"; `src/geometry/corners.ts`; `test/wall-corners.test.ts`). `materials`'
300 mm `w_north` no longer stands 50 mm and 35 mm proud of `w_west` and `w_east`.

Unchanged by the same ruling: free ends, T joins (FS.1), thickness changes in line, curved ends and
junctions of three or more ends. Since RM-D479 (2027-01-02, #2822) three straight ends with two in line and
the third square to them are settled too: the thicker stops on the point (ADR 0027, "Three ends on a point";
`test/wall-three-ends.test.ts`), so `materials`' `p_spine` (150 mm) at (12000,5800) no longer pokes 25 mm into
`r_wc`. Other angles and four ends or more are still open.

### FS.2 · A door casing's inner edge line stipples where it meets the lining — `todo`

In the 3D preview a door's casing leg and its lining meet on the jamb plane, and the line at that
inside corner draws dashed at the preview's scale (`laneway-house`'s garden door, `townhouse`'s
upper doors). Observed on main at `3b882f5f` with the replay's end frame at 2000 × 1300: not drawing
the casing's `EdgesGeometry` removes it, and with the lining or the casing left out of the payload
the line is clean. The likeliest cause, unconfirmed, is a face of one competing with the other's
line in depth. Fix it in `packages/archlang-3d/src/replay/`, with the key frames re-pinned from CI.

### FS.3 · Two flat surfaces overlapping by 1 cm² or less can lose a rim line — `todo`

`flatLines` (`packages/archlang-3d/src/replay/floor-lines.ts`) cuts a floor's edge where a partner's
edge lies along it without asking which side of the line each surface lies on. Floors, and site
surfaces of one colour, that overlap by more than 1 cm² are lifted apart and are never partners, so
only an overlap of 1 cm² or less reaches it: there a stretch of the outer rim both share is treated
as a seam. Check the sides before cutting.

## Found in user feedback (2026-12-04): Show HN and Discussions

Readers' comments on the Show HN thread ([item 50706368](https://news.ycombinator.com/item?id=50706368),
57 comments, captured 2026-12-04) and [Discussion #1137](https://github.com/ChanMeng666/archlang/discussions/1137),
merged into themes. Each entry says what was checked. Imperial units are not repeated here: the new
evidence is a dated line under P2-10 (Wave 4), and the concentric-seating question is a line under
P3-7. Things that are already in the language (stairs, levels, imperial input) are UF.12.

### UF.1 · Storeys of a multi-level plan do not line up when switching levels (done; to archive) — `note`

**Closed:** RM9.214, #2426. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

Use RM9.214 for the paired view and coordinate checks.

**Observed** (speps): in Riverside House, switching L1 and L2 shifts the plan, so the two floors cannot
be compared by flicking between them. **Checked** on `main` with `arch compile
examples/showcase/riverside-house.arch`: both pages are A3 at the same scale, but L1's viewBox starts
at y = -10390 and L2's at y = -11300, a 910 mm shift (9.1 mm on paper at 1:100). Each storey's drawing
is centred on its own page (`src/backends/svg.ts`, the page rectangle from `src/sheet.ts`), and L1 also
draws the site (garden, terraces, river) that L2 does not. **First idea:** one page origin for every
storey of a plan (the union of the storeys' extents), so the building sits at the same sheet position on
each page. **Open:** is that the default (it moves every multi-level example's SVG) or opt-in; does the
playground's level switcher keep the view across the switch.
Sources: https://news.ycombinator.com/item?id=50748973

### UF.2 · A caret in the source should highlight what that statement drew — `todo`

RM9.64 owns the change, including stale previews and ambiguous matches.

**Observed** (three readers): placing the cursor on a statement, for example a `furniture sofa …` line,
should highlight that piece in the preview. **Checked:** the reverse exists: a click on the drawing
moves the caret to the source (`playground/src/interact.ts`, from `annotate`'s `data-span`); nothing
maps a caret to the drawing in the playground or the VS Code extension. **First idea:** on a selection
change, find the `[data-span]` nodes whose span holds the caret and outline them; walls carry no
anchors (reference § Source anchors), so a wall statement needs its own answer. **Open:** the VS Code
preview too, or the playground first.
**Scheduled:** card RM9.64 in `docs/plans/product-roadmap/v3.md` §3 (playground first).
Sources: https://news.ycombinator.com/item?id=50746829, https://news.ycombinator.com/item?id=50751634,
https://news.ycombinator.com/item?id=50747091

### UF.3 · 3D preview: doors and windows reported as flat voids (done; to archive) — `note`

**Closed:** RM9.225, #2426. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

Run RM9.225 before changing any mesh or material.

**Observed** (Hasz): "windows/doors show as flat void floating in space". **Not reproduced from
source:** `archlang3d build` of Riverside House on `main` writes door leaves, linings and casings, and
window frames, glass (translucent, alpha 0.4), reveals, sills and boards (`packages/archlang-3d/src/mesh/`,
`build.ts`, `openings.ts`); the playground builds the same mesh (`playground/src/plan3d.ts`). **First
step:** get the plan, the view and a screenshot from the reporter; then check whether the pale
translucent glass reads as a hole at the preview's default camera. **Open:** whether it is a defect at
all.
Sources: https://news.ycombinator.com/item?id=50747091

### UF.4 · The preview pans without bounds; a reader asks for pages — `todo`

RM9.214 covers returning to the sheet. Reconsider hard pan limits only if a reader still gets lost.

**Observed** (exabrial): the drawing area scrolls without limit in every direction; "Normal books have
pages." **Checked:** `playground/src/pan-zoom.ts` clamps the zoom (0.01 to 40) but not the translation;
there is a Fit button. The compiled SVG already is a page when the plan declares `paper`. **First
idea:** keep at least part of the page in view (clamp the pan to the page plus a margin), or a page
view that shows the sheet and steps between storeys. **Open:** what to do for a plan with no `paper`.
Sources: https://news.ycombinator.com/item?id=50749674

### UF.5 · Write an as-built room by its tape-measured clear size (done; to archive) — `note`

**Closed:** RM9.87, #2429. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

RM9.216 covers measured input without syntax. The language form stays with RM9.87.

**Observed** (CyLith): recording an existing house is hard because rooms are measured on wall
centrelines while a tape or laser measures face to face; sondr3 found the same alignment work painful in
another tool. **Checked:** rooms are centreline shapes (ADR 0027); `flush` measures furniture from the
inner face, but no room form takes a clear size. Related: U.9 (draw the clear size) and RM9.30 (an
as-built reading of the rules). **First idea:** an input form that states a room's clear width and depth
and derives the centreline box from the wall thicknesses. **Open:** how it composes with `walls from
rooms` and with walls of two thicknesses; reconciling inconsistent measurements is out of scope.
**Scheduled:** card RM9.65 in `docs/plans/product-roadmap/v3.md` §3 (a design draft first).
Sources: https://news.ycombinator.com/item?id=50747519, https://news.ycombinator.com/item?id=50747352

**Evidence (2026-12-10).** Survey-network adjustment is a closer analogue than SLAM for reconciling tape measurements
([QGIS Survey Adjustment](https://plugins.qgis.org/plugins/survey_adjustment/) fits distances with uncertainties by least squares with robust weights,
and [Survex](https://survex.com/) adjusts survey loops), while [magicplan](https://help.magicplan.app/magicplan-diagonal-measurements)
and [Leica DISTO Plan](https://shop.leica-geosystems.com/lat/measurement-tools/disto/leica-disto-plan-app) capture diagonals,
so a docs recipe could start with face-to-face lengths, a diagonal, a shared datum and a repeat measurement, leaving automatic fitting out of scope.

### UF.6 · A layout solver from a room programme — `parked`

RM-D298 limits the experiment to AF37. Reconsider search only if that comparison leaves a reproducible unmet layout need.

Two readers expected to list rooms, sizes and needs (a window or not, daily routes) and get a plan.
ADR 0004 and ADR 0006 keep `compile()` free of search; a solver could only be an explicit source
transform. The offline comparison measures the work left to the author.
Sources: https://news.ycombinator.com/item?id=50748415, https://news.ycombinator.com/item?id=50747721

### UF.7 · Structural and MEP layers (framing, electrical, plumbing, HVAC) — `note`

RM-D300 keeps specialist layers downstream. Check current listing requirements under RM-D288.

Asked for by two readers, including stud framing at US spacings and penetrations planning. The language
draws a plan only, with no structural or MEP model. **MEP ruled (RM-D147):** electrical, plumbing and HVAC
stay out of the core, drawn by packages outside it through the public extension surface; a community
package may be linked from the docs once it is on npm, marked as not part of ArchLang, not reviewed and
not a compliance check. The CLI gains no `--plugin` loader for now (RM-D148).
The community list includes `archlang-mep` from #1263 (RM-D179).
**Structural framing ruled (RM-D245, #1608):** rafters, ridge beams, trimmers and their lints stay out of the core and out of `packages/archlang-3d`; like MEP, a community package may build them on the public surface and be linked once it is on npm, under the same marking.
**Load-bearing walls:** the owner approved, in person, an annotation-only `load_bearing` marker on walls, iron law D25's one exception (rendering, the legend and optionally a DXF layer; no structural inference or claim). Card RM9.63 in `docs/plans/product-roadmap/v3.md` §3 is the schedulable card. Structural checks, `shear` and `fire-rated` stay out.
Sources: https://news.ycombinator.com/item?id=50747091, https://news.ycombinator.com/item?id=50754154

### UF.8 · Region- or parcel-specific rule checking — `parked`

RM-D299 limits this to advisory RM9.9. Revisit an extension with a named reader, a licensed rule source and a counterexample.

Readers asked for checks against a code or a parcel's rules. Today's regional lint profiles
(`us-`, `uk-`, `cn-residential-advisory`) are advisory reference profiles, not a compliance review
(ADR 0005); a parcel-level reading would extend that only as advice. The advisory site envelope is the current scope.
Sources: https://news.ycombinator.com/item?id=50749302, https://news.ycombinator.com/item?id=50747091,
https://news.ycombinator.com/item?id=50754154

### UF.9 · Game-map outputs (a Doom map, tabletop battlemaps) — `parked`

RM-D300 leaves this to external readers. Consider a missing fact only after an exporter demonstrates the loss on a small input.

One reader asked for a Doom map as a compile output; another for battlemaps with world state (chests).
A new output format for games is outside today's plan, DXF and PDF outputs; external readers can test conversion against the existing facts.
Sources: https://news.ycombinator.com/item?id=50751294, https://news.ycombinator.com/item?id=50751336

### UF.10 · Drag-and-drop furniture editing on the 2D plan — `parked`

RM-D298 requires a blocked task and a reversible source edit in AF13, AF35 and AF48 before a drag interaction.

One reader would add drag-and-drop pieces to the plan. The source is the plan, so a drag would have to
write the source back; a drag must preserve the exact source outside the chosen edit.
Sources: https://news.ycombinator.com/item?id=50749323

### UF.11 · Use cases named by readers — `note`

Evidence only, no work. Renovation and kitchen planning to the millimetre; recording an as-built
house or a digital twin; a floor plan behind a home-automation dashboard (the `annotate` anchors
`data-arch-id` and `data-arch-kind` already let a page bind clicks to rooms); game terrain maps and
battlemaps; furnishing suggestions for an empty house; drawing a plan from an image through an
assistant (docs: `from-an-image.md`); taking the 3D preview into Blender (the GLB download); comparing
with a SketchUp MCP connector; an auditorium with concentric seating (P3-7).
Sources: https://news.ycombinator.com/item?id=50752540, https://news.ycombinator.com/item?id=50747559,
https://news.ycombinator.com/item?id=50747352, https://news.ycombinator.com/item?id=50747519,
https://news.ycombinator.com/item?id=50751522, https://news.ycombinator.com/item?id=50747721,
https://news.ycombinator.com/item?id=50751369, https://news.ycombinator.com/item?id=50746641,
https://news.ycombinator.com/item?id=50751336, https://news.ycombinator.com/item?id=50747152,
https://news.ycombinator.com/item?id=50748467, https://news.ycombinator.com/item?id=50748916,
https://news.ycombinator.com/item?id=50748647, https://news.ycombinator.com/item?id=50747095,
https://news.ycombinator.com/item?id=50749323, https://news.ycombinator.com/item?id=50754154

- UF.12 · Readers asked for stairs, several floors and imperial input, which exist — done by #1367 → archived (lab)

### UF.13 · Imperial literals round one by one, so `12ft` + `12ft` misses a `24ft` wall — `parked`

Follow RM-D196 and RM9.8a then RM9.8b. Keep existing metric rounding while the ADR and implementation gates remain open.

**Observed** (2026-12-07, drawing a feet-and-inches demo for the Show HN replies): a two-storey plan
with a `24ft` shell and two stacked `12ft` rooms failed with `E_OPENING_NO_SHARED_WALL` on the
front door ("no wall lies on the edge `on hall.bottom` names (on y 7316 …)"). **Checked** on 1.72.0:
each imperial literal rounds to a whole millimetre on its own (reference § Imperial input,
`imperialToMm` in `src/num-format.ts`), so `24ft` = 7315 and `12ft` + `12ft` = 7316. The room edge
sits 1 mm off the wall, and the error does not point at the rounding. Without the door nothing flags
the gap: strict `validate` gives the same warnings as the exact plan. A literal whose total is a whole
number of inches divisible by 5 converts exactly and never drifts.
Minimal repro in [#1273](https://github.com/ChanMeng666/archlang/issues/1273). **Done so far:** the
trap and the workaround (write each length once and build on it by `let`, or draw the wall to a
datum) are in reference § Imperial input and in `docs/common-mistakes.md`. The lexer counts a
plan's imperial literals (`PlanNode.imperial`; `link` adds those of the modules it imports), and
`E_OPENING_NO_SHARED_WALL` on a run with no wall (`on <room>.<edge>` or `between`) names, in its
first hint, the nearest parallel wall that overlaps the run and lies off its line by at most half a
millimetre per literal, 5 mm at most, with both coordinates, and says the gap may be the rounding
(conditionally: the plan-wide count cannot prove which lengths the literals made). Never a demolished
wall, nor a partition where the edge needs an exterior wall (`nearMiss`, `src/opening-relation.ts`;
ruling RM-D149). A plan with no imperial literal is unchanged, down to its steps; an imperial plan
that reaches this refusal is charged the scan's steps. **Residue (unscheduled):** (1) a room edge
that misses its wall with no opening on it still raises nothing (strict `validate` warns as for the
exact plan; `W_ROOM_DISCONNECTED` fires only for a room with no opening at all, whatever the gap):
naming it would take a new lint rule. (2) Two rooms 1 mm apart from the rounding (`26ft - 13ft`
against `13ft`) give `E_WALL_BETWEEN_NOT_ADJACENT` with no word of it. (3) A drift past 5 mm goes
unnamed: twenty `1in` against `20in` are 8 mm apart; nor is the bound told that one literal was
multiplied (`n * H`). (4) `arch fmt` and Plan JSON write millimetres, so a plan passed through either
loses the hint (accepted; reference § Imperial input). **Compatibility boundary.** Changing the
semantics (keep exact values until resolve, round once) moves every imperial plan's bytes and the
documented rule, so it needs an owner ADR; the design choice is recorded in RM-D196.
Sources: https://github.com/ChanMeng666/archlang/issues/1273

### UF.14 · Bind a floor plan to Home Assistant entities — `todo`

RM9.219 owns the local example and the two-instance isolation check.

A reader drew dashboard buttons by hand for different lighting states. The ha-floorplan card looks up SVG
`id` values. ArchLang's `annotate` option repeats a logical `data-arch-id` across several SVG primitives.
Write a docs example that exports an annotated plan through the library, gives one target per entity a
unique SVG ID, and maps a light to that ID in YAML. Show the target change when the light turns on.
[Reader's dashboard](https://news.ycombinator.com/item?id=50751369) · [ha-floorplan lookup](https://github.com/ExperienceLovelace/ha-floorplan/blob/56b969418215e99081650534194990d061cdf35a/src/components/floorplan/floorplan-element.ts#L1322-L1400)

### UF.15 · Turn plan quantities into a build list — `note`

RM9.217 reconciles measured quantities. RM-D300 leaves pricing, stock and assembly to a recipient who has those inputs.

A reader asked for a list down to each piece of wood and nail, with assembly instructions.
`archlang takeoff` already reports wall lengths, room perimeters, floor areas and opening counts.
A piece list needs stock sizes, framing and fastening details. Assembly steps also need a construction
sequence. The plan lacks those inputs. A tool that takes them alongside the take-off belongs downstream.
[Build-list request](https://news.ycombinator.com/item?id=50754154) · [Take-off discussion](https://news.ycombinator.com/item?id=50757084)

### UF.16 · Third-party 3D furniture assets — `note`

A reader suggested placing furniture from an asset library in a walkthrough. RM-D182 declines an asset
pack for both the core and `packages/archlang-3d`. The roadmap excludes walkthroughs, PBR materials
and bitmap textures. A downstream viewer can supply its own furniture.
[Furniture request](https://news.ycombinator.com/item?id=50749323) · [Asset discussion](https://news.ycombinator.com/item?id=50753980)

## Found in a competitor read (2026-12-10): PlanDL

- CP.1 · Say when the canvas still shows the previous plan — done by #1367 → archived (lab)

### CP.2 · Teach one plan through saved edits and checker output (done; to archive) — `note`

**Closed:** RM9.211. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

RM9.211 uses a missing bedroom door and its restoration.

**Observed.** PlanDL's tutorial follows one house through seven saved stages. The shell raises entrance
and window warnings. The furnished house checks clean. **Checked.** ArchLang's guide introduces a
working room. Its editing and diagnostic examples live on separate pages. **First idea.** Follow one
small plan through three saved edits. Generate the diff, drawing and lint output from each file, and
check the expected warning codes so the lesson tracks the compiler. Use the same diagnostic code in the lesson and in the check.
[PlanDL tutorial](https://github.com/plandl/plandl/blob/97a594ab9e86aa2275a00ee1906fdf47bebd8e64/docs/content/examples/step-by-step.md#L26-L70)

### CP.3 · Check a measurement recorded beside the source for drift — `parked`

Use RM9.216 and AF36 to compare against a separate measurement first. Reopen if reviewers still miss drift in the same edit (RM-D299).

**Observed.** Changing a recorded room area from 30.81 to 1 m² made PlanDL report `INFER_MISMATCH`.
The geometry still measured 30.81 m². **Checked.** ArchLang already measures rooms with `describe`,
checks declared invariants with `keep` and compares edits with `impact`. **First idea.** Try an opt-in
comment on one named room's net area and a read-only check that prints the recorded and measured values.
Compare review effort against a small `describe` diff before considering another form.
[PlanDL measurement check](https://github.com/plandl/plandl/blob/97a594ab9e86aa2275a00ee1906fdf47bebd8e64/modules/core/src/analyze.ts#L554-L585)

- CP.4 · Expose the CLI formatter in VS Code — done by #1366 → archived (lab)

## Found in cloud lane A (2026-12-11)

### LS.1 · Renaming a component in VS Code leaves its `place` uses on the old name (fixed by RM9.560) — `note`

**Observed.** On `examples/clinic.arch`, `rename` on `component consult` returns one edit, the
declaration; the six `place consult(…)` statements keep the old name and become
`E_UNKNOWN_COMPONENT` (with knock-on `E_PLACE_REF` and `W_DIM_NO_WALL`). Direct `consult(…)`
calls are renamed. **Cause.** `collectRefs` in `src/lsp.ts` counts `instance` calls and `call` expressions as uses, not `place` statements. **Fix.** Count a
`place` statement's component name as a use; pin it with a rename test over clinic. **Done** with card
RM9.560: `src/lsp-scope.ts` counts it, `test/lsp-rename.test.ts` renames every name of clinic, and the README line is changed.

### LS.2 · The editor does not resolve `import` — `todo`

**Observed.** The language server compiles with no `World`, so `examples/imports.arch` shows
`E_IMPORT_NOT_FOUND` and `E_UNKNOWN_COMPONENT` in the editor while `archlang compile` is clean;
`examples/museum-wings.arch` also shows door warnings that follow from the missing component, and
diagnostics inside an imported file never appear. Completion, definition and signature help do not
see imported components. **First idea.** Give the server a read-only `World` over the workspace
folder. **Open.** How to keep the quickfix guard (`foreignDiagnostics` in
`editors/vscode/src/handlers.ts`) right once foreign spans can arrive.

### SK.3 · Snyk rates the `archlang` skill MEDIUM for the GBNF grammar URL — `todo`

**Observed** (skills.sh Snyk page, analysed 2026-12-10): W012, "Unverifiable external dependency":
the skill points a local model at the GBNF grammar on archlang.uk to constrain decoding, with no
digest or signature. The other four skills pass. **First idea.** Ship the grammar in the core npm package
with a command that prints it (today only the MCP package serves it, as a resource), or give its
SHA-256 beside the URL. Do not drop the
grammar to raise the score.

### SK.4 · `archlang-brief-to-plan` does not say what to do when the user does not answer — `todo`

Its step 2 stops on two requirements that cannot both hold, but says nothing about a skipped or
unanswered question. RM9.44 (#1405) gave the edit skill and the umbrella that rule: change nothing,
report it open, never pick a default. Bring step 2's contradiction stop into line. **Open.** Step 3
lets the agent follow a stated assumption when it cannot ask; keep that for items the brief does
not mention, and decide whether a contradiction between stated numbers may ever be assumed away.

## Found in issues (2026-12-10)

- FB.1 · Floor boards in real millimetres (#1323) — done by #1381 → archived (lab)

## Found while landing 1.68.0 (arc openings, arc rooms, telemetry; 2026-11-23)

- ARC1b · The model swing of a door on an arc still comes from the tangent — done by #1027 → archived (lab)

### ARC1c · Labels may sit closer to a curved opening's ink than to the footprint they avoid — `todo`

The annotation passes read a curved opening's old tangent footprint (Ruling B in #1019), so no label
moved; the drawn ink can be up to about `w²/8R` closer (worst measured 291.9 mm, a 1700 mm double door
on R1300, over 7,168 generated drum plans; on the corpus no label or text newly touches opening ink,
the closest at 145.5 mm). Give the annotation passes the true ink
as an obstacle without moving any label on plans whose openings are straight.

### ARC1d · The 3D leaf-through-wall check samples 19 points and misses a thin sliver — `todo`

Found by the #1027 review. `leafThroughWall` (`packages/archlang-3d/src/mesh/build.ts`) tests 19
points of an open leaf's mid-thickness line, a twentieth of the leaf apart, so a wall thinner than
that along the leaf is missed: `aquarium`'s `d_rot_n` always crossed the ~21 mm sliver of the straight
partition tangent to its rotunda, and was ledgered only once ARC1b moved the leaf 22.5 mm and one
sample landed about 2.5 mm inside the sliver's edge (a brittle pin in `test/doors-plan.test.ts`). Replace
the sampling with an exact segment-against-polygon test, in its own PR, with the corpus' ledger rows
listed.

### ARC2b · How much of a straight wet-room edge an arc wall covers — `note`

Addressed in RM9.707. `W_ROOM_NOT_ENCLOSED` clips the straight edge to the wall's
inner and outer radii and angular sweep. A 300 mm wall on a semicircle of radius
2000 mm covers 150 mm at each end of its diameter, leaving 3700 mm open.

### ARC3b · Net-area measurement mis-measures some rotated rings — `todo`

Found by the #1020 review (pre-existing, same on main): a ring of rooms rotated 17° reports 18.07 m²
unassigned at 87 % cover where 3.64 m² is true, and at 17 m / 73.3 m offsets the measurement gives no
answer, so the face is skipped and coverage still says `ran`.

### FW5b · A plan that does not parse cannot be contributed — `parked`

Keep the storage refusal. RM9.212 provides local recovery. Any new collection needs separate owner approval.

#1021 builds "Send this plan to improve ArchLang" on short links (ruling RM-D87), and `POST /api/share`
refuses `E_PARSE` / `E_STEP_LIMIT` plans, so the most common failure cannot be sent; the offer is
hidden for them. Collecting them needs a change to the short-link store's rule (or a separate store):
the owner's decision.

## Docs-site E2E

- DE.1 · The two /examples sheet tests ran 29 to 32 s against a 30 s timeout — done by #1011 → archived (lab)

- DE.2 · Cut the /examples page's cost so its sheet tests fit the default timeout — done (#2273) → archived (lab)

## Found while redrawing the showcase

Five things the twelve new examples ran into. None is a regression and none blocked an example from
shipping — each was worked around in the source, and the workaround is what makes it worth
recording: an author had to give something up. Every claim below was **reproduced**, and the
reproduction is quoted.

### S.3 · `strip` cannot nest inside `zone`, so strip rooms fall out of the schedule — `todo`

```
E_STRIP_NEST: "strip" is only allowed at plan level, not inside a block, component, or another strip
```

A `strip` is the cheapest way to lay out a run of rooms and a `zone` is the only way to group them
for `schedule rooms`, and the two cannot be combined — so strip-laid rooms land in the schedule's
`(no zone)` group. `examples/transit-hall.arch` hits both halves of this. The restriction is
deliberate (a strip resolves positions and a zone must not), but the two are orthogonal in principle:
a zone has **zero geometric semantics**, so there is no resolution-order reason a strip cannot sit
inside one.

## Found while burning down the gallery items (2026-09-02)

Five things the G.2/G.3/5.8 work turned up. None was in scope for the item that found it, and each
was deliberately NOT widened into — recorded here rather than half-fixed.

- G.5 · Circulation measures every walk from `entrances[0]` only — closed by W3b → archived (lab)

### G.10 · A `place`d plan does not round-trip through Plan JSON (the projection half is done) — `todo`

**Landed: the projection carries the reflection.** `planToJson` now emits `mirror: true` on every
fixture inside a reflecting `place` frame (the IR's `_mirror`), beside the quarter-turn it already
carried as `rotate` — the `Fx` in `M · R(l) = R(m − l) · Fx` that `rotate` cannot say. The key rides
the frame's fact, not the glyph's: symmetric families carry it too, though only a handed one draws
differently. A reflection-free plan's payload is byte-identical (no key).

**Landed: the way back refuses rather than approximates.** Source has no per-furniture `mirror` — only
a `place … mirror x|y` frame reflects a symbol — so `planJsonToArch`/`planFromJson` answer a
`mirror: true` piece with `E_JSON_MIRROR` instead of emitting the unmirrored symbol. `mirror: false`
is accepted as the absent key.

**Still open: a placed plan does not round-trip at all.** `planFromJson` refuses the namespaced ids
with a pathed `E_JSON_SCHEMA` (×3 on the minimal fixture). The tripwire stays armed (`test/plan-json.test.ts`,
"G.10"): its second test pins a pathed `E_JSON_SCHEMA` on an UNMIRRORED placement (a mirrored one is now
refused earlier, by `E_JSON_MIRROR`) and goes red when a placed plan starts round-tripping. Whoever
fixes that still has to decide what a mirrored fixture becomes on the way back, since source has no
word for it outside a `place`.

**Landed for one case: a placed component that derives its walls (PS3.9).** On that storey alone
the payload carries `components`/`instances` and marks the flattened rows `instance`, and the way
back prints `component` + `place`, so the frame carries the reflection. Widening the record to every
placed plan (which moves their Plan JSON) is plan-soundness card PS3.12.

**Landed: every placed storey carries its `place`s (RM3.1, PS3.12 and PS3.13).** The record is on
every storey with a `place`, the way back prints each `place` where its rows stood, and the
tripwire is now a law (`test/plan-json-place.test.ts`, `test/plan-json.test.ts`). The reflection
question is answered by the frame: the `place` states it. Still flattened, and reported as `place`:
a nested `place` and a component from an `import`. A position the arrays cannot hold is reported
as `place order`, and instances with different arguments as `component arguments`.

**Note (PR #232's red team): `door on <authored wall>` comes back absolute.** A door, window or
opening written `on <wall> at <pos>` is exported by its `x`/`y` and host category, never the `on`
clause, so after a round trip `describe().freedom` reports it absolute instead of attached (the
"bar `freedom`" exception below). It holds at the root and inside a PS3.9 component body alike.

**The CLI round-trip and its gap list.** `archlang compile -f json` writes the Plan JSON that
`compile --from-json` reads back, and `test/cli-plan-json-roundtrip.test.ts` holds every example
to byte-identical SVG, equal `describe()` facts (bar `freedom`, which flattens to absolute by
design) and equal `lint()` codes through that pipe, except exactly the list `CANNOT_ROUND_TRIP`
in `test/tables/plan-json-gaps.ts`, minus `imports.arch`, which the CLI's file World flattens:

- refused with `E_JSON_MIRROR` (a reflecting `place`): `clinic`, `museum-wings`, `terrace-row`, and
  `hillside-villa`'s level 2;
- storeys (each storey projects alone and draws differently from its sheet): `two-storey`,
  `townhouse`, `garden-house`, `hillside-villa`;
- the sheet layer (`schedule`, `legend`, `zone`): `furnished-flat`, `transit-hall`;
- `column` written before `furniture`: `museum`, the same shapes in another order;
- the style layer (`theme`, `style`): `themed`, `gallery-l`, `materials`;
- curves (`room circle`; a wall's `arc` travels): `aquarium`, `hexagon-pavilion`, `library`;
- `roof`: `tiny-house`, `bungalow`, `courtyard-house`, `two-bed`;
- accessibility metadata (`accTitle`, `accDescr`): `accessible` — the default SVG survives, so
  only the `describe()` comparison sees it.

**Open: carry `accTitle`/`accDescr` in Plan JSON — `todo`.** Unlike the gaps above this one is not
a whole layer the projection leaves out by design: it is two optional plan-level strings, which
`astToJson` already emits and `planToJson` drops. Add both to `PlanJson` and the schema (emitted
only when declared, so every other payload stays byte-identical), re-emit them in `emitArch`; the CLI round-trip
test's exact gap list then goes red until `accessible.arch` is taken off it.

The neighbouring rule, from [ADR 0016](adr/0016-component-instances-and-frames.md) and now stated in
`AGENTS.md`: when a fact crosses a frame, ask **can this be re-expressed in plan coordinates?** A
placement clause cannot (plan space has no word for a local corner) so it is dropped; a symbol's
handedness can, exactly, as one reflection about the footprint's own centre line — so it is flipped.
This item is the third case, and the answer is the same as the handedness one.

### G.8 · A per-category `style` — `todo`

Also deferred by name in v1.32.0 and previously untracked. `style <kind> { … }` reaches the fixture
layer as ONE kind, so there is no way to give `tree` a different pen from `sofa`. The symbols are
drawn with named line weights already, so the seam exists — the syntax does not. Any design has to
say how a per-category rule composes with the existing per-kind one.

---

## Equivariance findings

`place … rotate r mirror m` must carry every fact through the frame's D4 ⋉ Z² action. The oracle
(`test/helpers/d4-oracle.ts`; suites `test/equivariance-{corpus,scene,fuzz}.test.ts`) measures that law, and
every violation it finds is pinned in `test/tables/equivariance-known.ts`, per element and, for the raster,
with a size bound: a new one fails as `NEW`, a closed one as `FIXED` until its pin and its `STILL …`
witness are deleted, and each pin's class predicate must account for what it pins. Each entry below
is one pinned class; the gate for closing it is that suite going `FIXED` for exactly that class.
Status is `todo` for a defect and `declared` for a convention that is not a group fact.

- E.1 · `fix-pullback` — lint fixes rewrite a shared component in plan coordinates — closed by W5c → archived (lab)
- E.2 · `stair-tail` — a vertical run's arrow and entry edge ignore the frame — closed by W5b → archived (lab)
- E.3 · `stair-break-hand` — a mirrored stair keeps its break line's hand — closed by W5b → archived (lab)
- E.4 · `plugin-throw` — a plugin element inside `place` throws — closed by W2 → archived (lab)

### E.5 · `facing-tie` — a window on a 45° wall resolves its tie N/S-first — `declared`

`normalFacing` (`src/site.ts`) breaks a tie horizontal-first by stated convention, which an axis
swap does not commute with. Not a defect; the pin moves only if the convention does. The corner
half is closed: a window on a room's corner faces as its own wall does (RM9.705).

- E.6–E.10 · the nav grid breaks its ties in page order — closed by circulation v2 (E.9 by W3b) → archived (lab)

### E.11 · `float-translation` — facts change under a pure translation (circulation half closed by W3b) — `todo`

**Closed for circulation.** A translation re-rounds a curve's tessellation (placed 20 m out, a ring
vertex keeps one ulp less of its fraction), so the nav grid, sampling in absolute floats, resolved
exact ties the other way (`aquarium` detour 1.01 → 1, `library` reading-room walk 25500 → 25300 mm).
The grid now samples in its extent's own frame, each coordinate taken relative to the min corner and
snapped to a 2⁻¹⁰ mm lattice (`toExtentFrame`), so every circulation fact is invariant under a
translation unless a relative residue lies within about an ulp of a half-quantum (0 moves over 69
non-integer translations of 8 examples; `test/equivariance-corpus.test.ts` "closed classes",
`test/circulation-translation.test.ts`). The snap moved three
P₀ values to their translation-invariant readings (the baseline header names them).

The raster classes that shared this oracle closed with circulation v2 (E.6–E.10), so the class
now covers only lint outputs of float-sensitive geometry.

**Still open for lint:** a computed position that resolved an ulp off its integer (`at 12000 * 0.55`;
`at 55%` itself is exact since PS0.19) rounds back 20 m away and flips `W_POCKET_RUN`'s `>= need`, making its reverse-slide fix appear. Close by
snapping resolved positions (or comparing through the same snapped frame).

- E.12 · `slide-track` — a mirrored sliding door swaps its panels' tracks — closed by W5b → archived (lab)
- E.13 · `column-corner` — the frame carried a column's corner as a centre — closed by W5b → archived (lab)
- E.14 · `dim-text-side` — a dim's number was drawn inside its line for a negative offset — closed by W5b → archived (lab)

### E.15 · `dim-tick-hand` — a mirrored dim draws its ticks on the other diagonal — `declared`

Each 45° station tick is drawn along `dir + n` (`src/elements/dim.ts:290-291`), a slash of fixed page
sense relative to the line — a drafting convention, like a hatch angle. Its mirror image is the
other diagonal. Not a defect; the pin moves only if the tick convention does.

- E.16 · `nested-ref` — a reference into a nested instance fails once its plan is placed — closed by W8 → archived (lab)
- E.17 · `facade-probe-order` — placing a storey moved its `dims auto` chains — closed → archived (lab)

- E.18 · `annotation-overlap-translation` — `W_ANNOTATION_OVERLAP` changes under a pure translation — done by #999 → archived (lab)

### E.19 · `annotation-overlap-far-translation` — `W_ANNOTATION_OVERLAP` changes under a translation of 1.5 × 10⁶ mm or more — `todo`

Found by #999's red team, after E.18's fix: E.18 holds over the fuzz's range (offsets up to ±20 m, and
10⁶ mm), but placed further out some plans still lint differently. Over 400 plans of `planSpec`
(`fc.sample(planSpec, { seed: 7, numRuns: 400 })`, each drawn through `withInstance(spec, { rotate: 0,
at: { x: T, y: T } })`, `T` rounded up to the plan's grid) the share that differs is 1/400 at `T` =
1,500,000, 11/400 at 3,000,000 and 18/400 at 5,000,000. Reproducers: case #137 at 1,500,000 (the
rule reports a label far out that P₀ does not) and case #4 at 25,000,000 (P₀ reports one that far
out is led clear, `g.r1 → g.r0`). `main` before E.18 differs on the same cases at 25,000,000 and
33,000,000, so it predates the fix. Not yet traced to a pass: at those magnitudes an ulp of a
coordinate is 2⁻³²–2⁻²⁸ mm, so any label pass that compares absolute positions can flip. Gate: those
two cases lint the same as P₀; then widen the fuzz's translation or add a far-offset row.

### E.20 · `leader-dot-ignores-line` — the leader's dot is chosen before, and apart from, whether its line is clear — `todo`

Found while landing E.18 (#999). The leader step (`src/label-fit.ts`, ADR 0035) takes the dot first: the
first lattice place on the room's own floor, by key, that is clear of walls, texts and symbols. Only
then does it search the label's places, and it accepts a line only if it runs from the label to that
one dot. So a clear dot can force a poor line, or a blocked one, while another clear dot further down
the key would give a clean line. Two reproducers:

- `test/fixtures/dense-office.arch`: since E.18 the store's dot is its anchor (3750,1500), and its
  line `(4249.67,3597.77)→(3750,1500)` runs about 339 mm through the store's cabinet symbol
  (3850,1800–4450,2250; `segmentEntersRing` is true). Before E.18 the dot was (3144,894), and that
  line crossed neither the cabinet nor the shelving. The step ranks both lines in the same tier (each
  crosses a swing or a symbol), so it never compares them.
- The E.18 counterexample (`test/equivariance-fuzz.test.ts`, template `e18`) placed `rotate 90 mirror
  x` (or `rotate 270 mirror y`): the label is not led and `W_ANNOTATION_OVERLAP` reports it at every
  offset, where before E.18 a dot picked by rounding happened to give a clear line.

Gate: choose the dot together with the line (for example, try the dots in key order for each place,
or rank a place's line by the best dot), and keep it order-free and D4-symmetric. This moves drawings
that draw a leader (6 corpus plans), so it needs a swap-back of each moved row.

## Circulation findings (found while landing W3b)

Pre-existing defects and one owner decision that W3b and its red-team review ran into; none was in
W3b's scope.

- C.1 · A partition thinner than a nav cell does not block the walk — closed by circulation v2 → archived (lab)
- C.2 · `--overlay circulation` ignores floor voids — closed by circulation v2 → archived (lab)
- C.3 · The detour ratio is taken from the nearest-by-walk entrance, which can be roundabout — decided: keep it → archived (lab)

### C.5 · An oblique doorway is carved as an L-shaped tunnel — `todo`

A threshold joins a seed cell on each side of the wall by an x-then-y (and, since circulation v2,
also y-then-x) run of cells. Through a straight wall the seeds face each other and the run is a
straight slit; through a thick wall at an angle — `hexagon-pavilion`'s portals on the 1200 mm
drum — the nearest free cells on either side are several cells apart diagonally, and the run is an
L that tunnels through the masonry beside the opening rather than along it. Which tunnel is carved
depends on which seeds are chosen, so a rule change moves the walk (g_sw/g_se 9200/9300 → 9800
under circulation v2, then 9800 → 8800 when seeds stopped depending on carve order, E.10's
reopening) without any of those values being the opening's. Close by carving along the
opening's own axis (the host's normal at the connector) through the band, bounded by the opening's
width — a measured change for every oblique or curved doorway.

- C.4 · An exterior door at the corner of two rooms joins them and gives no entrance — closed by 1e0c2d9 → archived (lab)

### C.6 · `W_PATH_TOO_NARROW` names fewer doors than it could, to stay inside its re-measure budget — `todo`

A door is named only after a re-measure shows widening it clears the room, and one `lint()` run
may spend `MAX_ATTRIBUTION_MEASURES` (2) re-measures, storeys together
(`src/lint/work.ts`). The union-per-tier and door-graph proofs settle every
tree-shaped plan with one re-measure (`test/lint-attribution-budget.test.ts`), but a door graph
with cycles can need more. Measured over `examples/`, `test/fixtures/` and `eval/` under
`accessibility-advisory`: of the walk warnings that named a door before any verification existed,
10 still name none because the budget ran out first (the hillside villa's Study and Terrace among
them); 1 is named that was not. Lint time stays within 1.5× of the unverified rule except
`examples/library.arch` under `accessibility-advisory` (1.45–1.61× across five runs), where the
single re-measure of a large nav grid is most of the cost. Close by re-measuring a door variant
without rebuilding the raster (only the widened doorways' cells and stamps change), which would
make each re-measure cheap enough to raise the budget.

## Wall-face probe findings

Left open by routing "which side of this wall has floor" through `wallFaceProbes`
(`src/geometry.ts`) and giving `roomOfVertical` the room's shape. Neither was in that change's scope.
W5a closed the shape half of P.1 and #404 closed its message half.

- P.2 · `swing into <rectangle room>` on an arc host now probes both sides at the door — closed by RM9.742 → archived (lab)

## Axonometric view findings

Left open by W9, which made `compile(src, { view })` stop throwing on a wall set its openings
consume and stop painting an empty ring. None of these throws; each draws or reports wrongly.

**All four are won't-fix**: the view is deprecated and removed at 2.0 ([ADR 0021](adr/0021-plan-first-view-deprecated.md)), which closes them.

**The 2.0 bucket (in no schedule).** V.5 and V.6 below, 6.7, the escalation of PS0.16's warning and of the
no-host door and opening warnings to errors (`docs/plans/product-roadmap/README.md` RM-D6, RM-D16), and the
branch `origin/feat/remove-view` belong to one major release and are done together when 2.0 is decided. No
card schedules any of them before then; do not pick one up on its own.
PS0.16's warning is `W_SET_VALUE_WORD` (shipped by RM1.4): at 2.0 it becomes an error, `set <kind>(key: word)`
then refusing a bare word its kind does not read instead of taking it as text (RM-D6).

- V.1 · Mixed-height joints interpenetrate and draw in the wrong order — won't fix → archived (lab)
- V.4 · The joinery emits an UNCLOSED chain for a door consuming an arc wall under `grid` — won't fix → archived (lab)

### V.5 · 2.0 removal of the axonometric view (phase B) — `todo`

_In the 2.0 bucket: in no schedule, done with V.6, 6.7 and PS0.16's escalation at 2.0._

Phase A (deprecation) is done ([ADR 0021](adr/0021-plan-first-view-deprecated.md)). At 2.0, together
with the removal of `while`/reassignment (its own checklist: 6.7), delete:

- [ ] `src/view/`; the view branch in `pipeline.ts`; `Scene.view`; `CompileOptions.view`.
- [ ] the view branches in `backends/svg.ts`, `export/pdf.ts` and `export/dxf.ts` (the `V-3D-*` layers).
- [ ] the CLI `--view`, `resolveView` and `VIEW_FLAG`; the `index.ts` exports and the compile cache
      key's `view`.
- [ ] keep `joinWallSet` (the plan path uses it); un-export `themeBaseLookup` if only the view uses it.
- [ ] the 10 `test/iso-*.test.ts` and the iso snapshot.
- [ ] `VIEW_SVGS` in `scripts/gen-example-svgs.ts`, its `scripts/check-drift.ts` entries and
      `docs-site/public/view/*.svg`.
- [ ] `docs/axonometric.md`, its `docs-site/sync-docs.mjs` line and its `docs-site/.gitignore` entry.
- [ ] rebase the prepared `feat/remove-view` branch’s `AGENTS.md` line onto the amended height rule.
      Remove the view clause and keep the RM-D188 exception for opt-in contours, their labels and
      selected room schedule cells. Drop the view lines in `docs/agents/architecture.md` and rewrite
      the P3-2 note "The datum now has ONE consumer — the axonometric" below.
- [ ] prove it with a SHA-256 byte-identity sweep of `compile`, `describe` and `lint` over every example.

The deletion is already prepared and red-teamed on branch `origin/feat/remove-view` (branched from
the deprecation merge; byte-identity sweep 810/810; tests pin `--view` → exit 3; a manifest
example-flag guard). At 2.0: rebase it onto `main`, re-run its sweep, and move its CHANGELOG
`Removed — BREAKING` block into the 2.0.0 section. Rebase it, do not redo it.

### V.6 · 2.0 raises the Node floor to 22 — `todo`

_In the 2.0 bucket: in no schedule, done with V.5, 6.7 and PS0.16's escalation at 2.0._

Node 18 and 20 are end-of-life and get no security releases, yet `engines` stays `>=18` (root,
`packages/mcp`, `packages/font-cjk`) and CI/nightly still test them. Raising the floor is breaking,
so it waits for 2.0; until then nothing is exposed: the core and the MCP server open no network
connection and decompress nothing, and the sites run on workerd, not Node. At 2.0:

- [ ] every `engines.node` → `>=22`; drop 18/20 from the `ci.yml` and `nightly.yml` matrices and the
      `node-version: 20` legs (`ci.yml`, `arch-render-selftest.yml`, the arch-render README example).
- [ ] the engine-digest note (V8 on Node 18/20/22) and any doc naming Node 18 as supported.
- [ ] a CHANGELOG `Removed — BREAKING` line.

---

## Found while landing the issued-sheet statements (`notes`, `schedule openings`)

- N.2 · `E_LEVEL_MIX`'s remedy does not name `notes` among the plan-level settings — done by #839 → archived (lab)

### N.3 · A tag with every candidate place taken keeps its first place — `todo`

A tag tries up to seven places and takes the first clear of every opening, wall, drawn
primitive and tag on the storey (`src/opening-schedule.ts`); with `schedule openings` injected
into the corpus, 21 tags find none and stay on ink (dense furniture, a party wall), and 5 sit
on a room name the label pass did not move. Each is pinned in `test/opening-tags-corpus.test.ts`
(the list may only shrink). Better needs more candidate places or a leader line. Tags also
number per storey (`W01` on each level); a set-unique numbering is an owner call.

- N.4 · `fmt` round-trips `project`/`drawn_by`/`date` wrongly for a control character — done by #872 → archived (lab)

### N.6 · Letters the width tables do not hold — `todo`

Card RM9.714 cuts, wraps or holds the sheet tables' text by the ink of its letters (`inkWidth`,
`src/text-metrics.ts`), Latin included. What is left: a Latin room name in the ROOM SCHEDULE may still
run over its column rule into the empty half of AREA, and a letter outside the two width tables, such as
the Cyrillic `Ш`, still counts 0.62 em.

### N.7 · Sheet tables at extreme sizes — `declared`

Every margin table's row height scales with the drawing's reference dimension, so a plan wider
than about 4.65 km with 200 NOTES lines draws past `MODEL_RANGE_MM` (a 30 km plan: page height
216,004,640 mm) — as `schedule rooms` with 200 rooms already does on main (218,044,654 mm). The
slowest accepted `-f png` is 21–23 s / 7.9 MB (a 4×3 m plan with 200 lines). ROOM(S) clips at
23 characters with some slack left in the drawn column.

## Parked from the algebra programme (2026-09, [ADR 0020](adr/0020-algebraic-core.md))

### 6.1 · D4-orbit `reroll` for a component or a `place … mirror` — `todo`

W6b landed `arch reroll` + the LSP `refactor.rewrite` action + the `reroll()` API
(`src/reroll.ts`, sharing `src/pipeline.ts`'s one `compileUncached` with `compile()`), but
only for a **translation** arithmetic progression — same statement, same structure, a numeric
slot advancing by a constant delta each iteration (`for i in 0..N { … i*d … }`). It does not
recognise a run related by a D4 group element other than the identity: three `place`d
instances of the same component at `rotate 0`, `rotate 90`, `rotate 180` (or a mirrored pair)
are a real repetition — an ORBIT under `src/algebra/d4.ts`'s normal form — that a reader would
also fold into a loop by hand, but nothing here proposes `for r in [0, 90, 180] { place C(...)
rotate r ... }`. Detecting it needs a second structural-match mode (same statement/args, an
`at`/`rotate`/`mirror` triple forming a D4 orbit rather than an AP) ahead of the same proof
obligation `reroll.ts` already has; the proof machinery (`proves`/`compileUncached`) carries
over unchanged. Track under a new work-package; do not build ahead of it.

### 6.2 · A `mirror` fact on `describe()` furniture — `todo`

Plan JSON already projects a reflecting `place`'s furniture as `mirror: true`
(`planToJson`, G.10). `describe()`'s own furniture facts do not carry the equivalent bit, so
an agent reading `describe()` alone cannot tell a mirrored piece from an unmirrored one of
the same kind without also fetching Plan JSON. Small, additive, same key name.

- 6.3 · Plan JSON reflection on dims, doors and vertical runs — done (doors, dims), vertical _tail/_mirror not projected → archived (lab)

### 6.4 · Rectangle-algebra path consistency for `intent` (rejected for now (ADR 0020)) — `parked`

Considered and set aside while writing ADR 0020: routing the `intent` channel's
adjacency/reachability assertions through a general interval/rectangle constraint solver
instead of today's bipartite matching (`checkPredicates`). Rejected as an eval-judge risk —
a solver can satisfy a rubric with a *different* room assignment than the judge expects,
moving eval scores for reasons unrelated to plan quality. Revisit only against a concrete
rubric failure, not as a generalisation exercise.

### 6.5 · Exact projective predicates (orient2d / homogeneous intersection) (rejected for now (ADR 0020)) — `parked`

Measured bounds with today's plain double arithmetic: `orient2d` stays exact to `2²⁵` mm;
homogeneous line intersection is exact only to about 104 m (`2^(50/3)` mm ≈ 104,000 mm). Both cover every plan size the
language can express today. Revisit only if a shipped plan (not a synthetic stress case)
measures outside either bound. Re-examined and kept rejected in
[ADR 0022](adr/0022-exact-decisions-and-bounded-input.md): the exact decisions this round
needed were integer or `BigInt` comparisons on the 0.001 mm lattice and squared lengths, which
rely only on IEEE-exact `+ − × ÷ √`, not on projective predicates. The `2²⁵` mm bound is also
the candidate modelling range in M.1.

- 6.6 · A trig/hypot cross-engine audit — measured: no divergence; replacement not motivated → archived (lab)

### 6.7 · Removal of `while`, reassignment and boolean names at 2.0 (owner decision: remove at the next MAJOR, no code before then) — `parked`

_In the 2.0 bucket: in no schedule, done with V.5, V.6 and PS0.16's escalation at 2.0._

`W_WHILE_DEPRECATED`/`W_REASSIGN_DEPRECATED` (`src/while-deprecation.ts`) soft-deprecate the two
forms and `arch fix` offers a proven `while`→`for` rewrite (`src/while-fix.ts`); nothing is removed
before the major. Removing them is language-breaking, so it ships in the same 2.0 as the
axonometric removal (V.5) — one combined
plan, one migration note, one byte-identity sweep. No shipped example, `test/fixtures/*.arch` or
`dataset/` plan uses either form, so the sweep needs no example edits.

Checklist:

- [ ] **Reject `true` and `false` as declaration names.** Replace `W_BOOLEAN_NAME_DEPRECATED`
      in `Parser.#declName` with an error for `let` and component names, function and component
      parameters, `for` variables and `as` aliases. Tell users to rename the declaration and its
      references, including qualified uses such as `true.r.right`. Keep boolean literals and room IDs.
- [ ] **Escalate, do not delete, the parse.** `Parser.parseWhile` and `Parser.parseAssign`
      (`src/parser.ts`) keep recognising both forms so the error can point at the construct and
      carry the rewrite. `W_WHILE_DEPRECATED`/`W_REASSIGN_DEPRECATED` become errors under new
      catalogued `E_*` codes (`src/error-catalog.ts`; propose `E_WHILE_REMOVED` and
      `E_REASSIGN_REMOVED`, since the prefix encodes severity), raised from
      `src/while-deprecation.ts` (`checkWhileDeprecation`; rename the module), still forwarded
      from an imported module by `src/import.ts` and still ignored for a reassignment inside a
      `while` body. The `ast.ts` `WhileNode`/`AssignNode` stay so the parse tree and the fix can
      name them; the `while`/`assign` cases in `src/ir.ts`'s `expandScope` stop expanding (the
      plan does not resolve) and `E_WHILE_LIMIT` plus `MAX_ITERATIONS` retire.
- [ ] **The proven rewrite becomes the migration path.** `arch fix` keeps `proveWhileFixes`
      (`src/while-fix.ts`, wired in `src/cli/commands-author.ts`) and applies it to the new error.
      Because the plan no longer compiles, the proof cannot compare against the original run:
      re-root it on the parse-stage shape (`canonicalShapeAt`) and prove the twin against the
      pre-2.0 semantics kept as a test oracle, or ship the rewrite as `arch fix --migrate-2.0`
      run on the last 1.x. Decide this before the code: it is the one non-mechanical item.
- [ ] **The counter-example that is not a counted loop.** A `while` whose body does not have the
      canonical `let I = A; while I < B { …; I = I + 1 }` shape (or a bare reassignment) has no
      machine rewrite; the error's hint names `for NAME in A..B` and `let`, as today.
- [ ] **Generated surfaces** (never hand-edit; run `npm run gen:all` and `npm run docs:build`):
      `while` stays in `src/grammar/tokens.ts` `KEYWORDS` (the parser still recognises
      it, and the editors keep colouring it); remove `while-stmt` and `assign-stmt` from
      `scripts/gen-gbnf.ts` (`grammars/archlang.gbnf`) so a constrained decoder cannot emit them; update `scripts/gen-llm-spec.ts` (`spec.llm.md`,
      `llms-full.txt`); `gen:errors` for `docs/error-codes.md`.
- [ ] **Hand-written docs:** `docs/language-reference.md` ("Reassignment" and "Control flow"),
      `docs/error-codes.md` examples, `docs/agents/architecture.md`, `skills/archlang/SKILL.md`, and a migration
      note in `CHANGELOG.md` ("Removed"): the before/after for a counted loop, the accumulator
      (`let total = 0; while … { total = total + x }`, which has no `for` twin and needs an
      `if`/`let` chain or a component parameter), and the `arch fix` command.
- [ ] **Tests that change:** `test/while-deprecation.test.ts` (warning → error),
      `test/while-fix.test.ts`, `test/spec-forms.test.ts` and `test/diagnostics.test.ts`
      (the forms' spec rows and catalogued codes), `test/lang.test.ts`, and
      `test/while-byte-identity.test.ts` with `test/while-byte-identity-baseline.ts` (the
      `compile().diagnostics` law over every example and fixture: it must stay green with the
      new codes and NO re-measured row, since no shipped plan uses either form).
      `test/byte-identity-baseline.ts` and the other `*-byte-identity` suites must not move.
- [ ] **`arch fix`'s special case** (`src/cli/commands-author.ts`, the `W_WHILE_DEPRECATED`
      filter that calls `proveWhileFixes`) re-targets the new error code. `arch validate
      --strict` needs no change: it is the generic warnings-fail, and the error already exits
      non-zero.
- [ ] **Prove it:** SHA-256 sweep of `compile`, `describe` and `lint` over every example, and a
      plan using `while` returns the new `E_*` with a span and the rewrite, never throws.

- 6.8 · `museum-wings.arch`'s `full` layer was C1, and a double door read as obstructed — closed → archived (lab)
- 6.9 · `W_SWING_OBSTRUCTED`'s narrowing hint was wrong at a shortfall of 0 — closed → archived (lab)

### 6.10 · A door's `at` snaps to the grid silently (observation, no decision) (done; to archive) — `note`

**Closed:** RM1.4c. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

On `grid 100` the resolver rounds a door's `at` (`Math.round`: `src/ir.ts`,
`src/elements/door.ts`, `src/attach.ts`), so 900 mm leaves written at 20550 and 21450 resolve to
20600 and 21500: a double door's "shared jamb" lands at x=21050, 50 mm off an axis at 21000, and
nothing says so. No diagnostic reports the snap. Found via 6.8, which sidestepped it with even
1000 mm leaves; behaviour deliberately unchanged.

### 6.11 · A pair of door leaves is one doorway, and its clear width is one leaf's — `note`

Done by #2388. Ruling RM-D137 (card RM1.3c): the analysis recognises a pair of leaves, so `museum-wings.arch`'s main
entrance (two 1000 mm leaves) is one doorway, one edge and one entrance. Its clear width is that of ONE
leaf, 940 mm, as a `door double`'s is, and not the ~1940 mm of both: the figure is what a person passes
with one leaf open. Of two unequal leaves it is the wider's; where furniture leaves only the narrower to
walk through, the walk reads the narrower's (card RM9.519). The egress capacity of a doorway with both
leaves open stays with M.16.

- 6.12 · The swing-overlap sampler missed real overlaps — closed → archived (lab)

## Found in the robustness programme ([ADR 0022](adr/0022-exact-decisions-and-bounded-input.md))

Defects, limits and deferred capabilities the numbers/parser/predicates/multi-storey work turned
up and deliberately did not widen into. Each says what was re-run for this entry; where nothing
was, it says so and names where the observation came from.

- M.1 · Absurd finite magnitudes: a modelling range — closed (every sub-item decided) → archived (lab)
- M.2 · A global step budget for element-free nested loops — closed → archived (lab)

### M.4 · Shaft-reached storeys: what the first cut leaves out — `todo`

Circulation now walks a storey reached only by a stair, lift or escalator from the run a
person arrives by (ADR 0008's addendum). Left out, each re-run unless noted:

- `--overlay circulation` draws nothing there (`computeCirculationOverlay` gets no arrivals and
  the overlay path has no building context). Re-run: `hillside-villa` level 2's overlay SVG is
  byte-identical to the plain drawing; level 1's is not.
- Direction of travel is not modelled: `dir` is a per-storey drawing convention, so an escalator
  PAIR (one up, one down) seeds the upper storey at both cars. Re-run on a two-storey probe:
  the upper room is walked from `e_dn`.
- The landing test is now on the plan's geometry, and it is SAMPLED: nine points along the
  head, about 112 mm apart on a 900 mm flight, each 1 mm beyond it (`LANDING_PROBE_MM`,
  `src/analyze/circulation.ts`). An obstruction narrower than the spacing can sit unseen
  between two points, a free slot narrower than it can be missed, and floor 1 mm deep counts
  as a landing even with a partition 50 mm farther out. A probe one body radius deep was
  measured and not taken: it seals `two-storey`'s 200 mm upper landing (code comment; not
  re-run here).
- The nearest-cell fallback (a landing row with no free cell in some frames starts the walk
  beside the flight) can add up to two cells of frame spill on its own; the red team measured
  walks spilling up to 6 cells on random buildings against 4 before. The per-building bounds in
  `test/shaft-equivariance.test.ts` are measured, not proven.
- A landing that seeds nothing still reads `unreachable` (head against the shell) or
  `no_threshold` (a covered landing on a door-less storey); a distinct reason for a sealed
  landing would be a schema change (documented in `docs/analysis.md`, pinned by
  `test/shaft-circulation.test.ts`).
- Same-id stops whose footprints do not overlap on the two storeys raise nothing; a lint for
  them is deferred. (A run drawn along another axis upstairs now takes its own entry edge rather
  than reading its flight length as the landing width, pinned in
  `test/shaft-circulation.test.ts`.)
- Walls are never eroded, so the 400 mm passage under hillside's flight reads 700 (from the
  card's report; not re-run).
- `two-storey`'s upper landing is a 200 mm strip between the void and the stair head, a
  one-cell pinch: re-run, the landing reads 900 and every room past it 700, narrower than any
  door on the way (740, 840).
- Per-room reachability on an upper storey for intent `reachable`: done by RM9.10 (`levels[i].access.rooms[].reachable` is read per storey; a storey nobody arrives
  on reaches none of its rooms).
- `suggestTopology` per storey: done by RM9.10 (each storey walked as
  lint walks it, `level` and `insertAt` on a level plan, no door to the outside on a storey
  reached only by a shaft nor onto a roof). Its tolerance is the ruleset's `tolMm`, as lint's access
  graph reads it (RM9.864).
- `diffPlans` compares the lowest storey only (documented), so upper storeys are never diffed.
- An ungrounded storey's balcony doors share one exterior node, so a room opening only onto
  balcony B counts as reachable from a room opening onto balcony A, and the room-aware fixpoint
  inherits it (one node per outdoor surface would separate them). On a grounded storey
  `describe().vertical` relays through a room a shaft lands in, while lint's reachability never
  starts from it, so lint can call a room the building graph relays through disconnected.
  `buildingRoomReach` (the callback `describe()` passes to `verticalReach`) is not exported, so
  a caller of the public `verticalReach` must build its own. (From the card's reports; not
  re-run.)
- `describe()`/`lint()` compute the vertical fixpoint and then `arrivalRuns` recomputes it, plus
  one storey-removed fixpoint per ungrounded reachable storey: redundant, cheap at dozens of
  storeys (code read).

- M.5 · The corpus equivariance oracle does not cover multi-storey plans — closed (T0–T3) → archived (lab)

### M.6 · Load-sensitive visual and sheet tests — `todo`

`test/visual.test.ts` and `test/sheet.test.ts` hit vitest's 5 s per-test budget under heavy
machine load and pass alone: the same shape as 4.10, and the same options apply (an explicit
timeout on the heavy cases, never a raised global `testTimeout`). Observed during this
programme's gate runs; not reproduced on purpose here.

- M.7 · `diffPlans` follow-ups — closed → archived (lab)
- M.8 · The source formatter is lossy past three decimals, and silent when it refuses — done by #946 → archived (lab)

### M.9 · Grid snap rounds half up, so a mirror image snaps differently (done; to archive) — `note`

**Closed:** RM1.5b, #2431. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

`Math.round` rounds .5 toward +∞, so snapping is not odd-symmetric. Re-run on `grid 50`: a room
at x = 25 resolves to 50, at x = −25 to −0 (not −50; the JSON prints `0`). A mirrored drawing
therefore snaps to a different shape. The same rule makes `fmt2(−x) ≠ −fmt2(x)`: `fmt2(0.125)` is
`0.13`, `fmt2(−0.125)` is `−0.12` (re-run through `src/num-format.ts`). Changing either moves
output; it needs a decision and a sweep.

- M.11 · LSP rename misses an assignment target — done by #887 → archived (lab)

### M.12 · `detourRatio` divides a 4-connected walk by a straight line (observation, no decision) — `todo`

The walk is measured on the 4-connected nav grid (an L1-like length) and divided by the
Euclidean line, so a direct diagonal walk reads about √2. Re-run: an empty 8 m × 8 m room
entered by a door at x = 700 reports walk 7000, detour 1.41. Harmless at the default
`maxDetourRatio` of 3, misleading for a tight one. Related: C.3.

### M.13 · A polygon room's occupancy seed breaks ties in page order (done; to archive) — `note`

**Closed:** `90918b88`. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

`src/analyze/occupancy.ts` seeds a polygon room's doorway at the nearest free cell with ties
broken row-major (its own comment says so), the page-order tie the nav grid gave up in E.6–E.10.
Code read only; no flipped fact has been reproduced, and the occupancy grid is not in the
equivariance oracle's comparison.

### M.14 · A roof's acute corner is mitred without bound (decided by RM-D135) — `todo`

**Decided (RM-D135), ready to build:** cut the corner where the eave would run past four times the eave width, the same value as SVG's default `miterlimit`.

`roof overhang` meets two offset faces at their line intersection, so at an acute corner the
eave runs far past the wall. Re-run: a 10° corner with `roof overhang 600` on a 200 mm wall puts
the eave apex at (−8002, −700), about 8033 mm from the wall corner, while the wall joinery
bevels the same corner; lint is silent. The roof keeps its own `meet` rather than
`meetLines` (`src/geometry/intersect.ts`): unifying them moved about 11 % of decimal
rectilinear rings by 0.01 in SVG, so it needs its own measured change. `connectorEdges`
(`src/analyze.ts`) and `PARALLEL_SIN` (`src/geometry/intersect.ts`) are exported but no longer
imported outside their modules (grep re-run).

### M.15 · Parser recovery and resource-cap follow-ups — `todo`

**Carded as** AF1, the `relatedSpans` bullet only (`docs/plans/product-roadmap/cards.md` track 10, 2026-11-18).

- ~~`relatedSpans` (the "plan was closed here" note) reach only `arch compile`'s text output, not
  `--json` or the LSP.~~ Done by #944 (AF1): `diagnosticToJson` emits `related`, `instance` and
  `component`, and the language server emits `relatedInformation`.
- Indentation-guided recovery: a tab meeting spaces has no order, so such lines fall back to
  the previous rule; when a block header fails and its `}` is also missing, the deeper-indented
  lines are skipped as its body (pinned in `test/parser-recovery-metric.test.ts`).
- `relocateLabels` was quadratic in co-located rooms (about 11 s at 5,000 identical rooms, from
  the card's report). Identical rooms now continue a remembered sum (M.19): that plan compiles
  in 0.74–0.85 s, down from 7.0–7.3 s. Distinct rooms whose labels all overlap are still
  quadratic in the labels, because the exact sum has that many nonzero terms (M.19), so this
  alone does not justify raising `MAX_ELEMENTS`. `E_ELEMENT_LIMIT`'s catalogue
  text says "5,000" literally; `test/element-cap.test.ts` keeps it equal to `MAX_ELEMENTS`.
- The shared stack budget (`MAX_STACK_UNITS`, `src/expr.ts`) was measured cold on Node, Node
  workers and Chromium/Firefox/WebKit workers; the rule (minimum capacity / 1.5) is the thing to
  re-run when an engine changes, and the table lives in that docstring.
- `reroll`: a run that `buildCandidate` rejects (a `#` comment inside or after the maximal run)
  is rescanned from each later start, so detection stays quadratic on that input (about 3.2 s
  at 800 statements, from the card's report). The linear `findRun` kept these semantics on
  purpose.
- Eval `proveInfeasible` never combines a plan-wide floor with a concept's exact count:
  `{total ≤ 12, every room ≥ 5, exactly 3 bedrooms}` is infeasible but derives no conflict (from
  the card's report).
- RM9.707 addressed the 420 mm drum. `W_ROOM_NOT_ENCLOSED` counts a concentric wall
  whose inner face lies on the room radius. Its centreline is 210 mm away, beyond
  the usual 200 mm tolerance. A 418 mm wall on that same centreline leaves 1 mm clear
  and still draws the warning.

### M.16 · Deferred capabilities (each needs a consumer) — `deferred`

Recorded with reasons in ADR 0022; none was built this round.

- **Egress facts** (an opt-in `describe --facts egress`): room dominators, a door-disjoint second
  route, max-flow door capacity (6.11 settled the clear width only), the capacity left
  when any single exit fails (a minimum cut), exit separation. The dominators and the second
  route were since built (card RM1.2b, `docs/analysis.md` § Egress); the rest stays deferred.
- **A daylight-ratio fact**: glazing over floor area from the height datum already authored.
- **Roof ridges from the straight skeleton**: exact on ½ℤ for an integer rectilinear outline,
  but a roof plan is another drawing and a new language form.
  The [sloped-ceiling cards](plans/product-roadmap/design/sloped-ceilings.md) use authored roof planes and can proceed independently of M.16.
  A roof plan drawn from authored planes, not inferred ridges, is card DS23 in `packages/archlang-3d` (#1734).
- **Dimension completeness** (P2-8): which plan lengths no `dim` fixes; a set difference.
- **A deterministic `ownerOf`** for playground drag-to-edit: which literal owns a coordinate.
- **Small-scope parameter enumeration**: compile a component over a small parameter grid and
  report the failing values, worded for that range only.
- **A clear-width decision by squared comparison**: whether a disc of width w passes a gap is
  exact with squared distances (`BigInt` for large oblique values); the nav grid quantises it.
- **A per-brief cluster bootstrap for eval comparisons**: an observation only; it does not
  reopen G1.
- Interval-graph layering for `W_DIM_OVERLAP`, regular-path queries on the access graph, bare
  component extraction (MDL), a dataset entropy report: possible, no failure evidence yet.

### M.20 · Intent concept `dining-room` is not a table key, so a room labelled "Dining" misses it (done; to archive) — `note`

**Closed:** #2862. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

RM-D136 pairs M.20 with M.20a. Prepare the Portuguese false-positive cases first. Keep the single version change within that scope. Never compare scores across that boundary.

`CONCEPTS` (`src/intent-concepts.ts`) has `dining` but no `dining-room`, so `dining-room` is an
UNKNOWN concept and takes the literal fallback in `roomsMatchingConcept`: it matches the label
"Dining Room" but not "Dining". Re-run: a one-room plan labelled "Dining", intent
`{"roomsInclude":[{"concept":"dining-room"}]}`, `arch score <plan> --brief <intent> --json`
gives `satisfied: 0` and `E_INTENT_ROOM_MISSING`; the same plan against `dining` satisfies. The
fix is a table change (a `dining-room` key or alias), which bumps `SYNONYMS_VERSION`; the
version is pinned by a test and the eval scores through the same table, so RM-D136 covers only the
paired change.

### M.20a · Spanish and Portuguese label words in the concept table (NR.16's second half) (done; to archive) — `note`

**Closed:** #2862. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

RM-D136 pairs M.20 with M.20a. Prepare the Portuguese false-positive cases first. Keep the single version change within that scope. Never compare scores across that boundary.

NR.16 (ruling RM-D68) asked for es/pt words in both the use classifier and `CONCEPTS`
(`src/intent-concepts.ts`). #973 built the classifier half only: a room labelled "Dormitorio" or
"Cozinha" reads as `uses bedroom` / `uses kitchen` and meets every concept that carries a room
kind or a `room_type`. Six concepts carry neither, `consulting-room`, `meeting-room`,
`private-office`, `reception`, `suite` and `unit`, and match by their English label words alone,
so "Recepción", "Sala de reuniones", "Consultorio" or "Apartamento" never meets one; nor does a
master-bedroom phrase ("Dormitorio principal", "Quarto principal") count by its label. Adding
those words (and an accent fold to `synonymMatchesLabel`) changes the eval's table, so it bumps
`SYNONYMS_VERSION`, as covered by RM-D136. #973's first round carried such a table
change and its body lists the words; the false friends found there (a pt-PT "Quarto de banho
principal" read as a master bedroom, "Suíte" as the commercial `suite`) need guarding first.

- M.21 · `format()` writes the plan name with `JSON.stringify`, which the lexer cannot read back — done by #872 → archived (lab)

### M.22 · `finish` furnish stage: what it leaves alone (limits, not defects) — `todo`

`src/furnish.ts` furnishes rectangular rooms with an authored `id=` of their own, on every storey,
and only a room that holds no furniture. Each of these is reported in `unresolved` and left as it
is:

- polygon and circular rooms;
- rooms inside a component instance (a plan body can name them, `in u1.bed`, but the stage writes
  nothing for one; a single-storey plan's bytes and a storey's must agree if that changes);
- rooms over `MAX_ROOM_AREA_M2`;
- a room that already holds any furniture (fill-only: it is never topped up).

A relational room (`right-of a …`) is furnished like an absolute one since SR4b.1.

A kitchen run additionally needs a wall with an `id=` of its own for `against wall` to name;
without one the required piece has no position and the use is left out.

### M.23 · Default PNG export of a large sheet is over 2000 px on a side — `todo`

`arch compile -f png` at the default raster scale writes `examples/museum.arch` at 3179 x 2245
and `examples/studio.arch` at 9648 x 10214, and some image readers refuse an image over 2000 px
on a side. `-s <n>` lowers it (`studio.arch` at `-s 0.25` is 2412 x 2553). Re-run:
`node dist/cli.js compile examples/museum.arch -f png -o out.png`, then read the width and
height from the PNG header (bytes 16-23).

- M.24 · An unseeded property test flakes about once in 200 runs — done → archived (lab)
- M.19 · Quadratic passes the two budgets do not see — closed (label placement kept by decision; ring tests charged after a reopening) → archived (lab)

## Found in the symbol redraw ([ADR 0023](adr/0023-plan-symbol-drawing-language.md))

Things the plan-symbol redraw turned up and deliberately did not widen into. Each was re-run on
`main` for this entry through the CLI or the source named in it.

### D.4 · Fence ticks and window sills draw outside `bounds()` — `declared`

`fence.bounds()` is the run's points, and every post tick stands `7 × thin` either side of the run;
a corner tick lies along the bisector, past both runs. Re-run: `fence picket { (0,0) (6000,0)
(6000,4000) }` draws ticks to y = −67.2 and the corner tick from (6067.2, −67.2) to
(5932.8, 67.2). `window.bounds()` is empty on purpose (its comment); the sill stands 0.2 t proud
of the outside face, and `window.measures()` covers it. The page margin absorbs both today.

### D.5 · DXF dropped a hatch's `origin`/`zoom` (done; to archive) — `note`

Done on `main` before card RM4.2 looked (2026-12-25): `DxfBuilder.hatch` (`src/export/dxf.ts`)
writes a pattern's seed points from the fill's `origin` and scales its lines by `zoom`, as the SVG
and the PDF do (PDF: `drawPatterned`, `src/export/pdf.ts`). Nothing is left of it. The entry waits
only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

### D.6 · `pool_table` is catalogued `symmetric` but is not quarter-turn exact — `todo`

On a square footprint its rail, cushion and pockets follow the long axis, so a quarter-turn is a
different drawing; mirror and half-turn are exact. Re-run: `fixtureGlyph("pool_table", …)` against
`rotateNode(…, 90)` under `marksEqual`, for squares of 1–2400 mm at offsets 0, 100 and 1000:
false at every one. No D4 sweep covers it (`glyphs-misc.test.ts` sweeps `plant` and
`meeting_table`). `rug` and `shrub`, which failed the same sweep before the redraw, now pass. With
`requiresWall: false` and no `directional`, the flag changes no orientation decision; drop it or
make the square drawing D4-exact.

### D.7 · The sheet draws two different hairlines — `parked`

Keep both weights under RM-D299. Reopen with a reproducible misreading at print scale.

A sheet-table hairline (`rule(…, hairline)`, `src/sheet-tables.ts`) is `extraThin`,
`thin × 13/18`; the title block's row rules are drawn outside the Scene at `thin × 0.5`
(`src/backends/svg.ts`, `src/export/pdf.ts`). Re-run: `examples/garden-house.arch` level 1 has
`thin` 18, the schedule's and the legend's hairlines at 13 and the four title-block rules at 9, in
the SVG and in the PDF alike. One hairline for the sheet (`weightWidth("extraThin", sizes)` for
the title block too) moves the SVG and the PDF of every plan with a title block, so it is the
owner's call.

- **Closed: SVG and PDF disagreed on the table hairline.** The rule carried
  `paint.width = thin × 0.5` beside `lineWeight: "extraThin"`; SVG follows the weight and PDF
  reads `paint.width`, so the PDF drew the tables' hairlines at 9. The rule now carries the width
  its weight resolves to (`weightWidth`); no SVG moved.

### D.8 · The before/after specimen tool lives outside the repo (a want) (done; to archive) — `note`

**Closed:** RM8.5. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

Judging a redraw needs every family drawn old against new at one footprint, at 1:50 and 1:100
and in each theme. The tool used for this redraw was never committed; `scripts/` has no
equivalent. Consider promoting a `scripts/specimen` that takes two checkouts and writes one PNG
sheet, kept outside `check:drift`.

**Carded as RM8.5** (`docs/plans/product-roadmap/cards.md`, stage D, not started on 2026-11-11).

### D.9 · A wall-thickness call-out can sit on a stair, column, elevator or escalator — `todo`

`thicknessStation` (`src/scene-build.ts`) keeps a thickness call-out (`dims auto walls` and
`dims auto all`) off the openings on its wall and off furniture footprints, but nothing else that
stands on the floor blocks it. Re-run: `examples/townhouse.arch` draws its "300" at
(4871.25, 3550) on all three storeys, inside stair `st` (x 4150–5050, y 2600–5800); the same as
before the furniture rule landed. Its `el.kind !== "furniture"` test is a one-entry stopgap for
"what occupies floor". Close by declaring that once, on the element (an `ElementDef` field read
through the registry, with each element's `bounds()` as the footprint), and reading it here and
in any other placement that avoids obstacles. It moves the drawing of every plan whose call-out
stands on such an element.

---

## Wave 5 — deferred by name in v1.28.0 / v1.29.0

Each of these was **named in `CHANGELOG.md` at the time it was skipped**, not quietly omitted, so
nobody has to guess whether it was overlooked. Two v1.28 entries are already gone from this list:
`rug`, `sofa_l`, `piano` and `sun_lounger` were deferred there and **shipped in v1.29.0**.

### 5.1 · An `arc` edge under `roof overhang` — `todo`

`roof overhang <mm>` mitres a closed wall ring outward in closed form (line–line intersection,
orientation from the shoelace sign). A curved edge has no such offset in the same arithmetic, so
`E_ROOF_CURVED` **refuses** rather than approximating, and the author writes `roof polygon …`
instead. An offset ring that carries arcs is an offset ring whose whole consumer set has to
learn arcs; the `room polygon` ring learned them through one seam (card ARC2,
`archlang-lab/plans/arc2-room-arcs.md`, `src/geometry/room-ring.ts`), the pattern to follow.

**Gate:** the refusal's own test in `test/roof.test.ts` inverts — an arc-bearing ring must produce
a drawn eaves line at `R ± overhang` on the curved run, and the exact-coordinate assertions on the
straight runs must not move.

### 5.2 · A non-right-angle polygonal `void` — `todo`

**Shipped for right angles** (CR8, PR #493, merge `b3c72976`, 1.55.0): `void polygon …` takes a ring whose
every edge is horizontal or vertical (an L, a U, a notch), and a slanted, crossing or degenerate ring is
`E_VOID_POLY`. **What remains is a ring with a non-right-angle edge**, which needs the cell
machinery to change.

The original entry: `void … size WxH` was rectangle-only in v1. A ring form needs the machinery `room polygon` already
has, and **every consumer here was written on a rectangle**: the nav-grid obstacle, the poly-aware
room attribution, and `frame.ts`'s `transformElement`. Cheap to add to the grammar, not cheap to
add to those three.

### 5.3 · Area subtraction under a `void` — `todo`

A void deliberately does **not** reduce its room's area today; `describe --json`'s `voids[]` gives
the extent so a consumer can subtract. That decision is *pinned* by `test/void.test.ts`, so
changing it is an argument with a test rather than an oversight — which is the point. Before
reopening it, decide what a subtracted area means to `schedule rooms`, to the room label's `m²`
text, and to an intent's area assertion, because those three are what would silently disagree.

### 5.5 · A syntax for overhead dashes (the CONVENTION is settled; the syntax is not) — `todo`

`upper_cabinet` is drawn dashed because of *what it is*, and there is no way for an author to say
"draw this piece above the cut plane" about anything else. Any design has to decide whether it is a
clause on `furniture`, a property of a category, or a plan-level convention.

**The half of this item that was open is now closed.** It asked that `upper_cabinet`, `roof` and
`void` "agree about what dashed *means* before a fourth spelling appears" — and v1.31 supplied the
fourth (a `garage` door's overhead projection) and the agreement with it. The convention, stated
once and written into `src/elements/door-panels.ts`'s header, `docs/furniture.md` and the door-kinds
section of `docs/language-reference.md`:

> **A dashed outline means a thing above the horizontal cut a floor plan is taken at.**

Everything that draws one now derives its pattern from the single `dashedPattern(sizes)` helper in
`src/elements/glyph-lib.ts` and sets `lineType: "dashed"` beside it — `upper_cabinet`, `roof`,
`void`, the v1.31 `pergola` and the `shed`'s ridge, and the garage projection. (The three older
dashed rules in `door-panels.ts` — a `barn`'s two wall faces and a `bifold`'s opening line — dash
for a *different* reason, redrawing an edge the leaf covers, and deliberately keep their own raw
pattern with no named line type.)

What is still `todo` is the SYNTAX: an author still cannot say "draw this piece above the cut
plane" about an arbitrary `furniture` statement. The convention above is now the constraint any
such design has to satisfy rather than a question it has to answer.

**Item 5.7 supplied the SEMANTICS and deliberately did not touch this.** `overhead` is catalogue
data on four families (`upper_cabinet`, `wall_cabinet`, `mirror`, `range_hood`); this item is about
giving an author a word. So 5.5 is now a syntax problem, not a drawing one.

**One tripwire to respect when you take it.** `test/overhead-furniture.test.ts` pins that the
overhead set is exactly those four families **and that all four are `requiresWall`**. That premise
is load-bearing: it is why `W_FURN_CLEARANCE` has no `isOverhead` arm — every overhead piece is
already skipped one condition to the left, so an arm today would be unreachable, untested code.
A ceiling-hung family (a pendant, a projector, a ceiling fan hangs off the slab, not the fabric)
breaks both halves of that pin **on purpose** — and that is the moment to add the clearance arm,
which will then be reachable enough to test by consequence. **Deleting the pin instead of adding
the arm is the failure mode.**

### 5.6 · Angled furniture — `todo`

A fixture still draws on an **axis-aligned footprint**, so a piece against a sloped wall is not
turned to it. Deferred by name in v1.28.0. Related but not the same as 3.15 above (which is about
*measuring* against a curved wall, not drawing at an angle); both are instances of the fixture
layer knowing only rectangles.

## Room labels (found downstream, 2026-10-05)

### L.2 · What still overflows, by design — `declared`

Since #367 a room's label that does not fit is drawn smaller (`fitLabels`, `src/label-fit.ts`),
down to the furniture-label size, wrapped at a space where that helps, on a table of the wider of
Roboto's and Helvetica Bold's advances (`inkWidth`, `src/text-metrics.ts`). What is left:

- **A name wider than its room at the smallest height**: drawn there, and reported by
  `W_ANNOTATION_OVERLAP`. No leader line, and no word is ever split: `Abstellraum` does not become
  `Abstell-` · `raum` unless the author writes the space.
- **`wrapLabels` still judges at the generous estimate**, so the "Accessible WC" witness stays on
  one line through that step and is wrapped by `fitLabels` instead, which reads the width drawn.
- **The area figure never wraps.** It is a number and its unit, which no break should split. It
  goes down with the name, and past that overflows a room narrower than itself.
- **Fit is judged on the row through the label's anchor** by `wrapLabels`, so a name that would fit
  one line in a wider part of a polygon room may still wrap; and at most three line counts (the
  fewest and the next two) are tried, which bounds the work on any input.
- **The places tried are a lattice of the room's box** (`FRACTIONS`), so an L can have a clear
  place none of them hits. `W_ANNOTATION_OVERLAP`'s hint says the placer did not find one, no more.
- **An `outdoor` surface's name, a pinned label and the figure of a room with no name do not
  shrink**, and an `outdoor` name does not wrap; only a room's does.
- **The widths cover two faces, not every font.** A host with neither Helvetica nor Arial, or a
  theme that names another family, can draw a name wider than `inkWidth` reads. Outside the tables
  (past Latin-1, not CJK) a character takes the flat 0.62 em.

## A11y of the compiled drawing (found downstream, 2026-09-13)

v1.36.0 made an element a named control; the first consumer to wire a real screen reader to the
output (ArchCanvas, NVDA) then found what the compiler still leaves unnamed. **Every item here has
a consumer-side workaround today**, which is why none of them blocked the release and why each one
should be weighed against the cost of a new emitted attribute rather than fixed on sight. The
limitations are documented for consumers in
[`docs/language-reference.md`](language-reference.md) § "Known limitations (screen readers)" — an
entry closed here must be struck there in the same PR.

### A.1 · `dims auto` text is announced as a bare number — `todo`

**Landed on card RM7.1; archive this entry when its PR merges.** The second answer was taken in part, with the unit the model has: each figure `dims auto` draws carries `role="img"` and `aria-label="Dimension 3400 millimetres"` (`Radius …`, `Diameter …` for a curve) under `annotate` + `accessible`. That says the number is a length and gives its unit. **Still open:** it does not say which span, wall or room the figure measures, or that the figures of one chain belong together; the chains carry no such name today. The sheet's own text (A.4) is untouched. Pinned by `test/spoken-dims.test.ts`.

An automatic dimension chain draws its readings as `<text>` carrying **no `data-arch-id`**, so
`accessible` neither names them nor hides them: a reader announces `3400`, `600`, `5600` with
nothing saying what they measure or that they belong together. Measured with
`{ annotate: true, accessible: true }`: `bungalow.arch` emits **87** unowned `<text>` nodes, most of
them dimension readings; `furnished-flat.arch` 40; `studio.arch` 11.

Two candidate answers, and they are not the same decision. `aria-hidden="true"` says a dimension is
decoration, which is wrong for a drawing whose whole point is measurement. `aria-label="3.4 metres"`
says it in words, which needs a unit-to-prose rule (and a language for it) the compiler does not
have. **Whichever is chosen, the annotation layer's own text is the scope** — the title block, the
schedule and the legend are A.4 and must not be folded in by accident.

An **authored** `dim` element is already correctly handled on this half: its drawn number carries a
`data-arch-id` and is `aria-hidden`. See A.2 for the other half of that case.

### A.2 · An authored `dim` becomes a control called `Dim` — `todo`

A `dim` statement is an element, so under `annotate` + `accessible` its first non-`text` primitive —
a witness line — is stamped `role="button"` with the kind-only name `Dim`. `studio.arch` has four.
A focusable control named for its kind alone is defensible for a door (`Door` is what the drawing
says about it) and not for a dimension, which exists to report a number a reader cannot get from
that name.

The cheap answer is to exclude `dim` from the primary stamping, the way `wall` is already excluded
— but `wall` is excluded because unioned geometry has no one element to point at, which is a
different reason, and a selection UI may legitimately want to click a dimension. The honest answer
is probably the measured value in the name, which makes this the same unit-to-prose question as A.1;
settle that one first.

### A.3 · `describe().caption` names elements by raw id, and it is SPOKEN (done; to archive) — `note`

**Closed:** RM7.1, #2429. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

**Landed on card RM7.1; archive this entry when its PR merges.** Only the spoken sentence changed: the `<desc>` says `the door to Hall` (`two doors to Hall` for a pair; `a door to each of two rooms called Studio` for two rooms of one name) and `Room 1` (a room with no `label`, or an empty one), a door onto an `outdoor balcony` is not said as a way in, and `describe().caption` keeps its ids and every golden of its own. Pinned by `test/spoken-caption.test.ts`.

The `<desc>` under `accessible` is the caption, and the caption ends *"…entrance via `d_front`,
`d_garden`"* — an author's identifiers, read aloud to someone who cannot see the drawing.
Consumers rewrite the sentence client-side, which is a second model of a fact the compiler owns.
The caption should name a door the way `aria-label` does, and it already knows how: the naming rule
landed in v1.36 and `describe()` does not use it.

⚠ **The caption is not only an a11y string.** It is `describe().caption`, an agent-facing field with
its own consumers and its own goldens; changing its wording moves the `<desc>` bytes of every plan
compiled with `accessible`, and the byte-identity law covers the DEFAULT output, not this one. It
needs the same treatment any `describe()` change gets, not an a11y-shaped patch.

### A.4 · The sheet's own text is unowned (may be CORRECT as it stands) — `todo`

The title block, the room schedule, the legend, the north arrow and the scale bar are `<text>` with
no `data-arch-id`: neither named nor hidden. In ordinary browse mode that is **right** — they read
as the drawing's printed matter, which is what they are, and a schedule read linearly is genuinely
useful. It only breaks inside a consumer's `role="application"` scope, where a reader stops
browsing and nothing reaches them.

So this may need no compiler change at all, and the entry exists to stop the next agent from
"fixing" it by hiding the schedule. If anything is owed upstream it is a document structure the
scope can expose — the tables are already built in one place (`sheet-tables.ts`) — not an
`aria-hidden`.

### A.5 · NVDA browse mode drops an SVG `role="button"`'s name (NOT OURS; file upstream) — `todo`

NVDA announces the first character of `aria-label` on an SVG `role="button"` and stops. The markup
is correct and other readers announce it in full. **Nothing in this repository should change for
it**; the action is to file it with NVDA and cite the issue here, so the next consumer that meets
the symptom stops looking for a compiler bug. Recorded because an undocumented reader limitation
reads exactly like one of ours.

---

### A.6 · The MCP shim cannot ask for an operable drawing (done; to archive) — `note`

**Closed:** RM7.1, #2429. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

**Landed on card RM7.1; archive this entry when its PR merges.** As two new optional arguments, `annotate` and `acc_id_prefix`, and not as a retyped `accessible`, so the schema change is additive. `acc_id_prefix` holds at most 64 characters, and an argument that would do nothing is refused (`annotate` on `json`/`png`, a prefix without `accessible:true`). It reaches npm and the registry with the next release's version bump.

`packages/mcp`'s `compile` tool takes `accessible` as a **boolean** and passes `annotate` only for
`format:"txt"`, so an MCP host can get the `<title>`/`<desc>` pair and nothing else: no
`data-arch-primary`, no `role="button"`, no `aria-label`, and no `{ idPrefix }` for a page holding
several plans. The core has all of it; the shim's schema is what is behind.

Cheap to close — `accessible: z.union([z.boolean(), z.object({ idPrefix: z.string() })])` plus an
`annotate` passthrough — but it is a **schema change on a published tool**, so it ships under the
shim's own rules: a bump in `packages/mcp/package.json` AND both `server.json` version fields, or it
never reaches npm or the registry. Documented as a limitation in `packages/mcp/README.md` until then.

---

### A.7 · `--accessible` cannot produce an operable drawing, because `annotate` has no flag (done; to archive) — `note`

**Closed:** RM7.1, #2429. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

**Landed on card RM7.1; archive this entry when its PR merges.** `--annotate` on `compile`, `batch`, `md` and `watch`; a no-op for `-f txt`, refused with `-f json`, `pdf`, `png` and `dxf`. Not on `preview`, which this entry named: `preview` draws a PNG, or text with `--ascii`, and the flag stamps SVG attributes, so there it could only be accepted and do nothing. Pinned by `test/cli-annotate.test.ts`.

**The whole v1.36 feature is library-only, and nothing said so.** The element controls need
`annotate` and `accessible` together; `accessible` has a flag and `annotate` does not exist as one.
`src/cli/serialize.ts` turns `annotate` on for `-f txt` / `--ascii` alone, where the ASCII renderer
needs it — so `arch compile --accessible --acc-id-prefix plan-7` emits a `<title>`, a `<desc>`,
`role="img"`, and not one `role="button"`.

Found by `test/docs-flags.test.ts` while writing the docs for this, which is the guard working: the
README had promised a `--annotate` flag for some time and the file it does not cover is the one that
made the claim. Every doc now says library-only; the flag is what is missing, not the sentence.

Closing it is a flag (`--annotate`, on `compile`/`preview`/`md`) plus a manifest row, a
`FLAG_KEYS` entry and the bidirectional drift pin those bring with them — small, but it puts a
**new public flag** on the primary agent interface and regenerates `docs/cli-reference.md`,
`llms-full.txt` and every baked MCP resource, so it wants its own PR and a version of its own.
⚠ It must not silently widen what `-f txt` does: `annotate` is already forced there, and a flag
that reaches the same option needs to be a no-op for that format rather than a second path to it.
Pairs with **A.6** (the MCP shim has the matching gap on the same option).

---

## Not a defect — gitleaks in FILESYSTEM mode reports four more (2026-09-20)

**Deliberately not excluded. Do not "fix" this.** `gitleaks dir .` (filesystem mode) reports four
`sourcegraph-access-token` findings — two in `CHANGELOG.md`, two in `docs/backlog.md` — where a git
commit SHA appears in prose. That rule matches a bare 40-character hex string, and a commit SHA is
one; `.gitleaksignore`'s header already records the same rule firing on the ecosystem census.

They do not affect CI. The nightly `secrets` job runs `gitleaks-action`, which scans GIT history,
and history mode does not surface them: it reads commit diffs, where the leading `+` changes the
context the rule needs. Verified 2026-09-20 — a full-history scan of this branch is clean
(`no leaks found`, 708 commits) while a filesystem scan of the same tree reports these four.

The reason to leave them is the cost of excluding them. `CHANGELOG.md` and `docs/backlog.md` are
long-lived prose files that a real token could plausibly land in one day. (gitleaks can scope an
allowlist to a path AND a shape with `condition = "AND"`; the 2026-09-20 attempt wrote `matchCondition`,
a key gitleaks ignores, and got OR.) A path-only exclusion would switch the rule off for two files
that must keep it. A finding that CI never sees is not worth that.

If a future filesystem-mode scan is wanted as a gate, the answer is a per-finding fingerprint in
`.gitleaksignore`, not a path in `.gitleaks.toml`.

## Found by the fresh-agent audit (2026-10-13)

A fresh agent was given a one-paragraph brief ("2-bedroom flat, about 65 m², open-plan
kitchen-living, one bathroom, entrance hall, small balcony; a drawing I can send to a builder")
and worked blind from the README and the site on core 1.42.1 and MCP 0.2.24. The audit and the
programme that answers it are kept outside this repository, in the growth repo's
`strategy/agent-reach-programme-2026-10.md`. Its cards A1 to A9, B1 to B7, C1 to C6 and D1 to D6
cover: the `arch` command collision, the skill bundle, the MCP `instructions` and tool texts, the
four lint `fix` texts, the `finish` skip of a partly furnished room, the dimension call-outs over
openings, the docs-site loop, centreline versus net area, door tags, DXF units and layers, sheet
notes, and the rest of the reach work. This section holds only what no card covers. Line numbers
were checked against `main` when filed; the quoted commands and outputs are the audit's own and
were not re-run when filing. Re-measure before building on one.

- U.1 · The balcony door is treated as a place a walk arrives from — done by #698 → archived (lab)
- U.2 · Metres compile silently — done by #704 → archived (lab)

### U.2a · Metres still compile silently outside a room size and a wall thickness (done; to archive) — `note`

**Observed (AF0 probe on `main` at `7fd0c469`, `arch compile --json` then `arch lint --json`).**
In one plan with a 200 mm wall, these compiled with `ok: true` and no `W_LENGTH_IN_METRES`:
`door … width 0.9`, `window … width 1.2`, `furniture bed … size 1.6x2`, `room … polygon (0,0) (4,0)
(4,3) (0,3)`, and the mixed `room … size 4x3000` (one side is not under 100 mm, so the room rule
stays quiet by design). Only lint reaches any of them, each in its own terms: `W_DOOR_CLEARANCE`
("Door is 0.9 mm wide"), `W_BED_UNDERSIZED` ("The bed is 2 mm long"), and `W_ROOM_TOO_SMALL` for
the two rooms ("only 0.01 m²", "only 0 m²"). The window's 1.2 mm width draws no word at all. None
of these findings says the cause is the unit. **Decided for furniture (RM9.927):** a
furniture `size` with both sides under 10 mm, or one such side with a fraction, raises
`W_LENGTH_IN_METRES`. **Gate:** decide per clause which of the rest get a
metres floor (a door or window `width`, a polygon whose every coordinate is under 100 mm), and
record the choice here. Each chosen clause
then raises `W_LENGTH_IN_METRES` with a clause-times-1000 hint, pinned in
`test/silent-accepts.test.ts`, and that file's byte-identity law over `examples/` stays green.
**Decided and built (RM9.1093, #2862):** a door, window or opening `width` under 10 mm (a wall thickness's limit: one
number, and every width in metres is below it), and a `polygon` room with every coordinate under
100 mm (a rectangle's limit). A length with its unit is quiet. A `size` with one small side stays
quiet by design. **Size:** S.

- U.3 · A misspelt furniture category passes `validate --strict` — done by #848 → archived (lab)

### U.4 · A furniture `label` on a drawn symbol vanishes without a word (done; to archive) — `note`

**Closed:** RM-D6: a label on a drawn symbol is data, with no diagnostic. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

**Decided 2026-11-06 (RM-D6, owner-approved): no diagnostic.** A `label` is data, not a drawing: confirm that `describe().furniture[].label` carries it (add it if missing) and write one sentence in `docs/furniture.md` that a drawn symbol does not draw its `label` and that the label goes into `describe` and the schedule. Carded as part of RM1.4 (`docs/plans/product-roadmap/cards.md`); `schedule fixtures` is RM4.2. The text below is the original question.

**Observed (audit finding 11).** A `label` on a furniture item disappears from the drawing with
no diagnostic.

**Hypothesis, and why it is not a plain bug.** This is by design: a drawn symbol ignores its
`label` (AGENTS.md, "New element"), and the labelled-rectangle fallback is "the ONLY path that
renders a furniture `label` at all" (`src/elements/furniture.ts:347-348`). The gap is that the
author is never told. Either an info-level diagnostic when a `label` is present on a drawn
category, or a sentence in the spec, would close it. The spec has about 454 B of headroom and
a new diagnostic moves `lint()` only for plans that write such a label.

**Gate:** decision recorded in this entry first; then the chosen text is pinned by a test and
`describe()`/`lint()` over the examples are byte-identical (verify that no example writes a
label on a drawn symbol). **Size:** S.

### U.5 · A parse error that drops a plan's only drawable statement adds a `W_EMPTY_PLAN` (done; to archive) — `note`

**Narrowed (AF0, re-checked against the code).** The rule-6 half is done by PR #790 (CO-1):
`id=` may follow the kind word of `furniture`, `door`, `window`, `outdoor` and `wall`
(`idAfterKind`, `src/clause-order.ts`; the wall calls it at `src/elements/wall.ts:54`), so both
forms the audit wrote now compile instead of failing. Probe, `arch compile --json` on
`wall exterior id=w1 thickness 200 { … }` with a room, a `door on w1 at 50% width 900` and
`furniture bed id=b1 at (500,500) size 1600x2000`: `ok: true`, no diagnostic, the door resolves on
`w1` and `describe().furniture` lists `b1`. What remains is the cascade, for any parse error and not
only rule 6. Probe, a plan whose only statement is `wall exterior id=w1 thick 200 { … }`: exit 2,
`E_PARSE Expected "thickness" but found "thick"` and then `W_EMPTY_PLAN Plan has no walls, rooms,
or furniture — nothing to draw`. With a room beside the same wall line, only the `E_PARSE` is
reported, because `checkPlanDrawable` (`src/ir/checks.ts`) counts what resolved and the room did.
The remaining gate is the cascade half of the gate below; the `fix`-is-the-reordered-line half no
longer applies, since the reordered line is now legal. The text below is the original entry.

**Observed (audit finding 12, Appendix B).** `wall exterior id=w1 …` gives
`E_PARSE Expected "thickness" but found "id"` plus a cascading `W_EMPTY_PLAN`. Spec rule 6 says
`id=` comes first and names exactly this form as an error. The audit's agent could correct it
only with that rule in context.

**Hypothesis.** The wall parser (`src/elements/wall.ts:45-47`) eats the category word and then
expects `thickness`; it never checks for a stray `id=`. The same shape exists for `furniture
bed id=b1`, which rule 6 also lists. A targeted message ("`id=` goes before the category:
`wall id=w1 exterior`") with a machine `fix` would close both. The `W_EMPTY_PLAN` that follows
is a second symptom: it says nothing the parse error did not.

**Gate:** both rule-6 forms return one `E_PARSE` whose `fix` is the reordered line under
`arch compile - --json`; the cascade `W_EMPTY_PLAN` is suppressed when a parse error already
explains it, or the entry says why not. **Size:** S.

- U.6 · `uses balcony` does not point to `outdoor balcony` — done by #850 → archived (lab)

### U.7 · Two bedrooms are both typed `MasterRoom` in Plan JSON — `todo`

**Decided 2026-11-06 (RM-D6, owner-approved):** a deterministic rename with a numeric suffix (`MasterRoom`, `MasterRoom_2`) and one warning that lists the renames, in the family of `W_IMPORT_DROPPED`. Carded in RM3.1 (`docs/plans/product-roadmap/cards.md`). The text below is the original question.

**Landed (RM3.1): the rename, on the way in.** A document in which two rows declare one id (a
recogniser that names each room by its type) is read with the later rows renamed and one
`W_JSON_RENAMED_ID` listing them (`src/plan-json/import-notes.ts`,
`test/plan-json-import-notes.test.ts`). The export's many-to-one `room_type` below is unchanged.

**Observed (audit finding 16).** Both bedrooms of the audit plan come out of the Plan JSON
export typed `MasterRoom`.

**Hypothesis.** `USE_TO_ROOM_TYPE` maps `bedroom` to `MasterRoom` and the mapping is
documented as many-to-one (`src/plan-json.ts:90-97`; the inverse at `:144-150` folds
`MasterRoom`, `ChildRoom`, `SecondRoom` and `GuestRoom` back to `bedroom`). The source has no
way to say which bedroom is the master, so a consumer that reads the type reads an invented
fact. Options: keep, and say so in the export's documentation; or take a name-based hint. A
name-based guess would be a heuristic in a deterministic export and the entry leans against it.

**Gate:** decision written here; if the export documents it, a test pins the sentence. If the
mapping changes, every Plan JSON round-trip test and `--from-json` over the corpus stays
identical on `describe()`. **Size:** S.

### U.8 · `compile --json` returns a summary far heavier than a compile needs — `todo`

**Observed (audit finding 14).** `compile --json` returns a 13.7 KB summary for a five-room
plan; `arch context` is 107 KB (about 27k tokens); `spec.llm.md` is 29.5 KB with grammar lines
up to about 5 KB each. (The stale "~50KB" figure for `context` is card A1, not this entry.)

**Hypothesis.** The compile envelope carries the whole-plan `describe()` result beside the
SVG (`src/cli/commands-render.ts:238-247` and `:303-312`), so an agent that only wants to know
whether the compile worked pays for every room. `describe --select` already exists
(`src/cli/commands-analyze.ts:240`), which suggests `compile --json` could omit the summary
unless asked. The envelope is read by tools and tests; changing its default is a contract
change and needs its own decision.

**Gate:** `compile --json` on the audit plan is measured before and after with `wc -c`, the
size is quoted, and every existing envelope test is updated deliberately. **Size:** S to M.

### U.9 · No room shows its clear, face-to-face size (done; to archive) — `note`

**Closed:** #2489. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

**Observed (audit, "What ArchLang lacks").** Dimension chains are axis, opening and overall; no
room is annotated with its internal size. Bedroom 1 is drawn 12.6 m² and is 3450 × 3350 clear.

**Hypothesis.** Card D1 adds the net area figure to `describe()` and the schedule; it does not
draw a clear width and depth on the plan. This entry is the drawing half, an opt-in dims form.
It is a drawing change, so it needs a byte-identity law and bounds that cover what it draws.

**Gate:** an opt-in form draws clear sizes for rect rooms; plans not using it are
byte-identical; `bounds()` and `drawCost` cover the text. **Size:** M. D1 has landed
(`net_area_m2`, `docs/adr/0027-net-internal-area.md`), so this is unblocked.

### U.10 · The legend has one wall swatch and no wall types — `todo`

**Observed (audit, "What ArchLang lacks").** The legend shows a single "poche" swatch. Exterior
and partition walls are not told apart, and there are no build-up notes.

**Hypothesis.** `wall <category>` already carries `exterior` or `interior` and a `material`
(`src/elements/wall.ts:25`), so the data exists; the legend code does not read it. The legend
generator was not located when filing; find it first. Adding a swatch per category used would
move every sheet SVG, so it is a drawing change under the byte-identity rule.

**Gate:** a plan with both wall categories lists both in the legend; `describe()` and `lint()`
over the corpus unchanged; moved SVG rows re-pinned with the reason. **Size:** S to M.

### U.11 · The scale bar is 0 to 1 m on a 10 m plan — `todo`

**Observed (audit, "What ArchLang lacks").** The scale bar on the audit's 10.0 × 6.5 m sheet
is only 0 to 1 m.

**Hypothesis.** The length is `niceBarLength(refDim * SCALEBAR_TARGET_F)` over
`NICE_LENGTHS = [500, 1000, 2000, 5000, …]` (`src/chrome-layout.ts:37,203`), so the target
fraction is what makes a 1 m bar on a plan this size. Whether 1 m is wrong or just short is a
taste call; the audit only noted it. Any change moves the sheet SVG for every plan with one.

**Gate:** decision first; then re-pinned SVG rows with the reason, no `describe()` or
`lint()` movement. **Size:** S.

### U.12 · `finish` adds no worktop run to a kitchen (done; to archive) — `note`

**Closed:** RM9.6. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

**Observed (audit, "What ArchLang lacks").** `finish` furnishes rooms but adds no kitchen
worktop run, so a kitchen sheet shows appliances with nothing between them.

**Hypothesis.** The furnish table has rows per use with `required` and `place: "wall"` items
(`src/furnish.ts:69-102`) but no continuous-run item; a run is a different shape of placement
from a single piece. ADR 0025 decision 2 (fill only empty rooms) still applies.

**Gate:** on a bare kitchen, `arch finish --dry-run --json` lists the run and the result is
lint-clean; byte-identity laws gain a row per example whose `finish` output moves. **Size:** M.

- U.13 · The DXF is geometry only, beyond units and layers — done → archived (lab)

### U.14 · No `arch diff` verb, though `diffPlans` is exported (done; to archive) — `note`

**Closed:** RM2.2, #2434. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

**Observed (engineering gap audit, row 26).** `diffPlans` is public (`src/index.ts:232`), and
neither the CLI nor the MCP server exposes it, so a user cannot see what an edit changed.

**Hypothesis.** The verb is a thin wrapper: read two sources, call `diffPlans`, print with
`--json`. It lives under `src/cli/`, where Node APIs are allowed.

**Gate:** `arch diff a.arch b.arch --json` prints the delta; a CLI test and the manifest
drift gate (`gen:all`, `check:drift`) stay green. **Size:** S.

### U.15 · No `arch doctor` (done; to archive) — `note`

**Closed:** RM5.2, #2417. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

**Observed (engineering gap audit, row 25).** Nothing reports the optional dependencies
(resvg, pdfkit), the CJK font, the installed version against npm latest, or the MCP shim
version. The audit's agent met `--install` guidance that a local `npm i` had already made moot.

**Hypothesis.** A read-only CLI verb. The network lookup of the latest version must be
optional and off by default so the verb works offline.
RM-D119 makes that the only update check: `doctor --check-updates`, run by the user, never an
automatic one. It also compares the version a skill or plugin declares with the CLI's own (BW6/BW7,
`docs/plans/borrow-archify-section/`).

**Gate:** `arch doctor --json` reports each item on a clean install and on one without the
optional dependencies. **Size:** S.

### U.16 · `arch new` has one starter and cannot list templates (done; to archive) — `note`

**Closed:** RM5.2, #2417. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

**Observed (engineering gap audit, row 10).** `arch new` writes the single `STARTER` string
(`src/cli/commands-meta.ts:34`); there is no `--list` and no `--from <example>`.

**Hypothesis.** Templates can be the authored examples, copied at run time, so no new plan is
written by hand. The corpus holds mostly dwellings and museums; card D6 adds non-dwelling ones.

**Gate:** `arch new --list --json` lists names; `arch new --from <example>` writes a file that
compiles clean. **Size:** S.

- U.17 · No report says how many diagnostics carry a machine fix — done by #898 → archived (lab)

### U.18 · The playground PDF was raster (done by RM4.2; to archive) — `note`

Done by card RM4.2 (part 1). Download PDF runs the core's `toPdf` in the browser on pdfkit's browser
build (`playground/src/pdf-export.ts`, `PdfOptions.host`): paths and embedded text, the CLI's page.
pdfkit, the exporter and the font are fetched on the first PDF only, and the plan is uploaded
nowhere. jsPDF and html2canvas are gone from the bundle. One case is still a picture: a plan with
text the bundled face lacks (CJK labels, whose optional face is an 11 MB file the page does not
carry) is saved as one image page, and the status line says so. The hosted server's side of the gap
is HX.2. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

### U.19 · A global install can fail on the `arch` alias bin where npm's prefix is `/usr` — `todo`

**Observed (red-team of card A1; read from npm's source, not run on such a host).** The package
installs two bins, `archlang` and `arch`. npm's `bin-links` (`lib/link-gently.js:55-87`) throws
`EEXIST` when the global bin directory already holds a non-symlink of the same name and `--force`
is off. Where npm's prefix is `/usr`, `/usr/bin/arch` (coreutils) is that file, so
`npm i -g @chanmeng666/archlang` can fail outright. Where the prefix is `/usr/local`, the alias
instead shadows coreutils `arch` for the user's other scripts. Both behaviours predate A1, which
added `archlang`; the docs now lead with `npx -y @chanmeng666/archlang`.

**Hypothesis.** Dropping the `arch` bin removes both, at the cost of breaking scripts that call
it; that is a 2.0 decision for the owner.

**Gate:** on a Linux host whose npm prefix is `/usr`, `npm i -g` of the packed tarball succeeds
and `archlang --version` prints the version. **Size:** S.

- U.22 · `describe()` net-area budget — done by #742 and #771 → archived (lab)

### U.23 · The net-area meter is per storey read, so many storeys still make `describe()` slow — `todo`

**Observed (review of the U.22 close, 2026-11-16, `dist/cli.js describe --json` at 1.62.0).** The meter
of U.22 was first a per-plan total (`51e610b8`), then, in review, one meter per storey read
(`9e43b71c`; `src/analyze/net-area-memo.ts` module header). Nothing caps storeys times that total.
The plans below repeat the comb storey of `test/net-area-budget.test.ts`, with each storey shifted 1 mm
so the memo misses:

| Plan | Rooms measured | Wall time |
| --- | --- | --- |
| 1 storey × 4 combs | 2 of 4 | 0.8 s |
| 30 storeys × 2 combs | 60 of 60 | 9.9 s |
| 60 storeys × 2 combs | 120 of 120 | 20.4 s |
| 30 storeys × 2 combs, partitions removed (control) | 60 of 60 | 1.05 s |

No figure is omitted and no diagnostic is raised. `E_STEP_LIMIT` stops the plan somewhere between 60
and 100 storeys. The Worker's CPU cap still bounds the hosted tools.

**Hypothesis.** A plan-wide ceiling over the per-storey meters: give each read a share of a total, or
charge every storey to one plan meter and omit `net_area_m2` past it. Either must keep a storey's figures
independent of the order the storeys are read in.

**Gate:** the 60-storey plan above returns within the budget, with net areas omitted rather than late.
Each storey's figures do not depend on read order. The corpus `describe()` output does not move.
**Size:** M.

## Found downstream (2026-10-17)

ArchCanvas adopted net area and the issued-sheet statements and showed two gaps that only a
consumer sees. Each has an issue holding its measurements; the numbers below are the issue's own
and were not re-run when filing.

- H.1 · Lint messages still quote element ids (issue #187) — closed by PS2.22 and PS2.29 (PR #269); test/lint-messages-id-free.test.ts holds it; RM0.1, 2026-11-11 → archived (lab)

- H.2 · `finish()` advisory-code `accept` option (issue #189) — closed: superseded by #245 → archived (lab)

## Registry listings (opened 2026-10-10)

The state of each listing is the table in `docs/seo.md` § 8. These are what is still owed. The
2026-11-06/07 submissions and deferrals are in `archcanvas-growth marketing/geo-seo/handoff.md`.

Readings of the agent-reach E1/E2 metrics must discount the 2026-10-14 burst traffic (the owner's
own ~1,500 hosted-MCP requests; `docs/seo.md` section 8).

- O.1 · awesome-mcp-servers #14383 waits on its maintainer — closed: merged upstream 2026-11-17 → archived (lab)

### O.3 · Whether the Claude plugin directory publishes later versions after approval is unobserved — `todo`

The directory reads `plugins/archlang/` from the orphan branch `claude-plugin`, not `main`: it
downloads the whole repository archive and refuses one over 50 MiB compressed, and `main`'s is
larger. `.github/workflows/plugin-branch-mirror.yml` copies `plugins/archlang/` from `main` to that
branch and pushes only when the folder's tree changes. The directory checks the tracked branch about
every 6 hours (labelled "via scheduled check"); the Claude GitHub App, which picks pushes up in
minutes, can be connected only once the plugin is published. A push to the branch becomes a new
version at the next check, and a new version can replace one still in review, so changes to the
folder's sources (`docs/integrations.md` lists them) wait while a version is in review. The plugin has passed the scan and waits
for a reviewer (state: `docs/seo.md` section 8, which points to the listings record). Still
unobserved: whether, once the listing is approved, later versions are published without a new review
or a resubmission ("Auto-publish passing versions" is on; it does not apply to the first version);
settle it at the first change to `plugins/archlang/` after approval. The listing reads
`privacyPolicyUrl`; its manifest check calls the field unrecognized, a note, not a finding. The
OpenAI plugin directory needs a privacy-policy page and a terms page too; both exist, at
https://archlang.uk/privacy and https://archlang.uk/terms. The OpenAI submission's state is O.7 and
`docs/seo.md` section 8.

- O.7 · The next shim release carries the MCP tool annotations and the OpenAI/Codex listing — done → archived (lab)

### O.8 · `OPENAI_CATEGORIES` is a retyped list (re-check on disagreement) — `todo`

`OPENAI_CATEGORIES` in `scripts/gen-agent-manifests.ts` is retyped from the `plugin_category_unknown`
row of https://developers.openai.com/plugins/deploy/submission-errors as read on 2026-10-15. When
`test/agent-manifests.test.ts` or the portal disagrees with it, re-check it against that page.

- O.10 · Two Dependabot major bumps wait for a decision — closed by RM0.1, 2026-11-11: #119, #121, #206-#208 are closed, vitest majors are ignored in the Dependabot config (EH0.10), and the one open major bump, #603, is ruled by RM-D19 → archived (lab)
- O.11 · The OpenAI listing shows the `compile` tool's old title (BLOCKED on a third party) — closed by the post-publication Rescan, 2026-12-08 → archived (lab)

### O.12 · Two OpenAI starter prompts name a `plan.arch` a new user does not have — `todo`

"Make the bedroom in plan.arch 1 m wider…" and "Put plan.arch on an A3 sheet…" passed in ChatGPT on
2026-11-01, but that account's earlier chats had saved a `plan.arch`, which ChatGPT found. What a
user with no such file sees is unverified. **Gate:** both prompts run in an account with no saved
plan. If they fail or dead-end, reword them or have the skills offer to start from a brief; either
needs a new ZIP and the owner's resubmission.

### O.13 · The OpenAI plugin is untested in Codex (owner: a ChatGPT-login Codex) — `todo`

`codex-cli` on the owner's machine is logged in with a paid API key and its marketplaces list no
ArchLang, so it was not run; a paid run was not approved. **Gate:** one starter prompt in a Codex
signed in with a ChatGPT account.

### O.14 · The MCP WAF rule may throttle OpenAI's shared egress (check once traffic exists) — `todo`

The "mcp abuse guard" rule (100 requests per 10 s per IP, then a 10 s block) counts per IP, and
ChatGPT's calls may share addresses. This is inferred, not observed. **Gate:** the owner reads the
rule's WAF records in the Cloudflare dashboard, which an agent cannot open.

### O.16 · Arcade, which absorbed Smithery, may be a new listing (assess first) — `todo`

Smithery was acquired by Arcade (arcade.dev) and closed its MCP proxy and publishing on 2026-10-31;
our Smithery listing is gone and the release path no longer builds for it (#468). Arcade's catalogue
lists MCP servers (Context7, Exa). Unknown: whether it takes third-party stdio servers, by what
submission, and on what terms. The 2026-11-06 channel research found no submission route (it
records the Smithery row as retired), and arcade.dev on 2026-11-07 names an "Arcade Registry" to
"share and discover all your MCP tools" without saying who can publish to it, so the question is
still open. **Gate:** a short note in `docs/seo.md` § 8 saying yes (with the steps)
or no (with the reason); a submission itself is the owner's.

- O.20 · `publish-openvsx.yml` fetches its publish tools with install scripts on, in a job that can mint an OIDC token — done by #1402 → archived (lab)

## Hosted export and agent access (opened 2026-11-30, ADR 0036)

These four entries come from one question: should ArchLang pair a local process with an open browser
tab for agents, and what does a user who has only the hosted server lack? They were recorded on
2026-11-30 at the owner's request, with `docs/adr/0036-no-local-bridge-agents-reach-archlang-through-text.md`
(Proposed, a draft).

**HX.1 and HX.4 were decided the same day by the coordinating Claude session, under the owner's
delegation** (her words: 请你帮我做出最佳决策，然后记录下来，本次对话不做具体的开发，仅做开发规划。), and are
hers to overrule in one sentence: rulings RM-D117 and RM-D118, `docs/plans/product-roadmap/rulings.md`
§ 6.49. They are therefore not in "Awaiting an owner decision" above. The full plan, the acceptance
checklist, the sweep of public descriptions and the replacement wording are in `docs/plans/hosted-export.md`.
HX.2 is ordered after HX.1, and HX.3 stays parked. The owner has not ruled on ADR 0036's decisions 1 to 3.
No code or copy changes with this record. Numbers are from core 1.69.0, measured 2026-11-30 on Windows
with Node, `dist/` built 2026-11-29.

### HX.1 · A user who has only the hosted server cannot get a DXF (done; to archive) — `note`

**Closed:** RM9.39, #2424. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

**Observed.** `compile`'s `format` is `z.enum(["svg", "txt", "json", "png"])`
(`packages/mcp/src/tools.ts`); `dxf` and `pdf` are in neither MCP server. `packages/mcp/capabilities.md`
says "`dxf`: no dependency, CLI only", and that line is generated (`packages/mcp/scripts/gen-capabilities.ts`
marks every export format that `compile` lacks); it first appeared on 2026-11-11 (commit `9d0190d5`,
PR #703) and states the state, not a reason. **No recorded reason was found** for leaving DXF out (ADRs,
plans, backlog, rulings, git history, PRs and issues were searched). "Nobody asked for it" is an
inference. `toDxf(scene)` (`src/export/dxf.ts`) is pure, sync, zero-dependency and public
(`src/index.ts`); a scratch build of the hosted Worker on 2026-11-30 (3,599,227 bytes, 1,024 KiB gzip)
contains it. Today a hosted-only user gets a DXF this way: the agent calls `link`, gives the
`playground` URL, and the user chooses Share, Export, Download, DXF in the playground, which builds the
DXF in the browser from the plan in the URL fragment (`skills/archlang-export/SKILL.md`, "When the CLI
cannot run"). No link opens on an export: the only hash flags are `edit` and `3d`
(`playground/src/share.ts`).

**Measured** (core 1.69.0, 2026-11-30; "tokens" is bytes divided by 4):

| Plan | Source (bytes) | SVG (bytes, tokens) | DXF (bytes, tokens) | DXF gzipped (bytes; Node `zlib.gzipSync`, default level) | `toDxf` alone, Node (ms) |
|---|---:|---:|---:|---:|---:|
| `one-room` | 742 | 5,461 (1.4k) | 6,282 (1.6k) | 1,450 | 5.2 |
| `studio` | 3,883 | 20,125 (5.0k) | 28,291 (7.1k) | 4,722 | 4.5 |
| `classroom-block` | 5,763 | 114,510 (28.6k) | 90,720 (22.7k) | 12,013 | 17.4 |
| `courtyard-house` | 14,427 | 118,668 (29.7k) | 139,576 (34.9k) | 19,505 | 13.7 |
| `hillside-villa` (2 storeys, summed) | 18,422 | 259,620 (64.9k) | 303,195 (75.8k) | 43,142 | 21.9 |
| synthetic 60 KB grid (`measure-cpu.mjs`'s generator) | 61,293 | 456,725 (114k) | 481,652 (120k) | 33,787 | 11.4 |

A DXF is about 0.8 to 1.4 times the size of the SVG that `compile` already returns whole (0.79 for
`classroom-block`, 1.41 for `studio`).

**The options, with the facts for each.**

1. **`format:"dxf"` as text in the `compile` result.** Reuses `toDxf`, already bundled; about 4 to 22 ms
   in Node on Windows (core 1.69.0, 2026-11-30) on top of the compile. Token cost is the DXF column
   above (7k for `studio`, 35k for `courtyard-house`), 0.8 to 1.4 times the SVG's. The plan stays inside the existing `/mcp` call, which already has a per-address
   limit. A new enum value is an additive schema change, but any `packages/mcp` change ships with the
   next release's `release:pin` bump (`.claude/rules/mcp.md`), and `capabilities.md` is regenerated
   (`npm run gen:mcp-capabilities`). The user still has no file: the model must turn the text into one,
   and the repository records nothing about whether a chat host lets it.
2. **A hosted download URL, `/dxf/<payload>` (and `/pdf/`), mirroring `GET /svg/<payload>`.** `/svg/`
   takes the playground's `#z=` token (`base64url(deflate-raw(source))`), at most 88,406 characters
   (`MCP_PAYLOAD_CAP_CHARS`) inflating to at most 64 KiB, answers 400 for a malformed payload, 413 over
   the caps, 422 for a plan with errors and 429 over its per-address rate on a cache miss (3,000 a
   minute, `RATE_SVG`); it sends a strong `ETag`, `public, max-age=300, stale-while-revalidate=86400`
   unpinned, and `public, max-age=31536000, immutable` on the pinned `/v/<render version>/svg/<payload>`,
   which is also the edge-cache key (`packages/mcp-worker/src/app.ts`, `handleSvg`). A DXF twin needs:
   a route and parser (`parseSvgPath` already strips a `.svg` suffix), a content type
   (`application/dxf` is what the playground's blob uses), the same cache, `ETag` and rate-limit
   structure, a rule for storeys (`/svg/` serves the lowest storey only and has no `level` parameter),
   and a way for the agent to learn the URL (ADR 0026 lists "A `link` result that also names the `/svg/`
   URL" as deferred). Privacy: the plan is in the URL path and reaches the edge, exactly as for `/svg/`
   (`docs-site/privacy.md`, "The hosted MCP endpoint"); nothing is stored but the rendered file in the
   edge cache. Abuse: the rate binding plus the zone rule outside the repository (100 requests per 10 s
   per IP). A `/pdf/` twin additionally needs `pdfkit` and the font inside the Worker (HX.2).
3. **A short link, `/s/<id>.dxf` or `.pdf` (ADR 0034).** The playground Worker holds a stored plan in
   KV and serves `/s/<id>.png` (resvg-wasm, cached, `RATE_PREVIEW`), so a DXF would be a route and a
   `toDxf` call. But a plan is stored only when its owner asks: "Copy short link is the one action that
   sends a plan to the server" (ADR 0034), and `docs-site/privacy.md` lists it as the one thing on the
   sites that stores a plan. The MCP `link` tool "builds its URLs locally and fetches nothing"
   (`openWorldHint: false`, `tools.ts`) and mints no short link; having it store a plan would reverse
   that. The playground Worker's `pdfkit` is a stub too.
4. **`link` returning a playground deep link that opens on an export.** Needs a new hash flag and a
   playground change (`playground/src/share.ts` holds the flag rules). The plan stays in the fragment
   (the privacy advantage over 2 and 3). A browser download generally needs a user action (inferred).
   The PDF it reached would be the raster one (U.18).
5. **An MCP resource, an embedded resource, or `downloadFile` from the viewer.** The installed
   `@modelcontextprotocol/ext-apps` 2.1.0 has `App.downloadFile` (`ui/download-file`), taking an
   embedded resource or a `resource_link` the host fetches, and a host capability of the same name.
   The viewer (`packages/mcp-worker/src/viewer/viewer.ts`) uses only `callServerTool`. Which hosts
   honour any of this is not determined; ADR 0026 records one host where the viewer renders and claims
   no other.

**Not determined.** Host support for file delivery, a download link, a `resource_link` or
`downloadFile`; a host's tool-result size limit (none is stated for text); the size and time of a
`/dxf/` response on the platform (the table is Node); how a storey selector should work.

**Decision (the coordinating session, under the owner's delegation, 2026-11-30; hers to overrule in one
sentence; RM-D117).** Build option 2 for DXF only: `GET /dxf/<payload>` on the hosted server, modelled on
`/svg/<payload>`. Same payload token, same caps, the same pinned-version path, caching and `ETag`, the same
rate check on a cache miss, 422 for a plan with errors; the response is a file download (a DXF content
type and `Content-Disposition: attachment` with a filename). Reason: it reuses what `/svg/` already has,
needs no dependency and no storage, and costs the model a short URL instead of 7k to 76k tokens (`studio`,
`courtyard-house` and `hillside-villa`; 120k for the 60 KB synthetic plan).

- **Not chosen.** Option 1: the same order of token cost as the SVG (0.8 to 1.4 times), and the user still has
  no file. Option 3: it stores a plan, and `link` fetches nothing by design. Option 4: a playground change,
  and the PDF it reaches is the raster one (U.18). A DXF format in the stdio server: a local agent has the
  CLI (ADR 0012, ADR 0015).
- **How the agent learns the URL is part of the build.** The hosted server names it where ADR 0026 deferred
  "A `link` result that also names the `/svg/` URL". The `link` promise holds for `playground` and `embed`
  (the plan stays in the fragment); the download URL carries the plan in the path to the hosted server when
  it is opened, as `/svg/` does. The `link` description (`packages/mcp/src/tools.ts:871`, shared by both servers, so the hosted-only
  sentence needs a per-server override of the kind `pngUnavailable` already is), the hosted `read_me`, the
  `archlang-export` skill ("When the CLI cannot run": DXF by the download URL, PDF and PNG by the playground
  as now), `docs/integrations.md`, `docs-site/privacy.md` and the generated `capabilities.md` must say so
  (ten files carry the wording, listed in the plan, § 3).
- **Open design points** (decided in the build's review, by the evidence named in the plan, § 2): (A) where
  the URL sits. In the `link` result it costs tokens only when a plan is shared, but the agent must know to
  call `link` and the description's "never sent to a server" needs a qualifier; in the hosted `compile`
  result the agent always sees it, but it adds 590 to 7,403 characters (`one-room` to `hillside-villa`,
  2026-11-30) to every result. The coordinator's lean is `link`, with `read_me` naming it. (B) the storey
  selector: `/svg/` serves the lowest storey only, so a multi-storey plan needs one URL per storey (for
  example a query parameter) and the result must say how many there are. (C) the exact content type and
  filename (`floorplan.dxf`, `floorplan.L2.dxf`, the playground's and the CLI's one scheme). (D) a separate
  rate-limit binding or `RATE_SVG`. (E) a `resource_link` or `downloadFile` follow-up, only once host
  support is known (not determined today). (F) how hosts treat a URL of several thousand characters (not
  determined).
- **Plan, checklist, estimate:** `docs/plans/hosted-export.md` §§ 1 to 3; roadmap card RM9.39, about 3 days
  (AI-collaboration days, plus or minus 50 per cent). Basis: the `/svg/` route is about 125 lines
  (`packages/mcp-worker/src/app.ts` 473 to 598) and its tests about 140 lines (`worker.test.ts`, the 14 tests in the block at 630 to 771),
  most of which a `/dxf/` route reuses; the new work is the storey selector, the URL field and its text,
  the documents and the platform measurement. **Gate:** the checklist in the plan, § 3 (golden bytes against
  the CLI's `toDxf`, tests named after the `/svg/` tests, a multi-storey plan storey by storey, CPU p50 and
  p95 for the 60 KB plan on the platform inside `cpu_ms: 5000`, the bundle-size change recorded, `compat-check`
  additive, every document updated in the same PR, the shim version through `release:pin` at release).
  **Depends on** HX.4 step (a) only for the documents. **Size:** M.

**Built 2026-12-25 (RM9.39), not merged yet.** `GET /dxf/<payload>` and `/dxf/L<level>/<payload>` on the
hosted server, and `dxf.url` in the hosted `link` result. The choices for open points A to D and the
measurements are in `docs/plans/hosted-export.md` § 2.1 and § 3.1. Open after the build: the platform's
CPU reading, the hosts check (points E and F), `skills/archlang-export/SKILL.md` with its generated copies,
and whether `toDxf`'s second wall-joining pass is charged to the drawing meter (§ 3.1).

### HX.2 · A vector PDF for a hosted-only user waits on `pdfkit` in a Worker — `deferred`

**Observed.** `toPdf(scene)` (`src/export/pdf.ts`) needs the optional `pdfkit` (`import("pdfkit")`) and
reads the bundled font (`assets/fonts/Roboto-Regular.ttf`, 515,100 bytes) through lazy `node:fs`
(`src/backends/font.ts`). The hosted Worker build and the playground Worker both replace `pdfkit` with a
module that throws (`packages/mcp-worker/scripts/build.mjs`, `playground/wrangler.jsonc`). `pdfkit`
0.20.2 ships a browser build, `js/pdfkit.browser.mjs` (241 KB); the playground uses it since RM4.2, no Worker does. The
playground's PDF was a raster made with jsPDF until card RM4.2 (U.18), which draws it in the browser
with that build; on 2026-11-30 a hosted-only user got the raster
(`skills/archlang-export/SKILL.md` says "a vector PDF needs the CLI"). The CLI's PDFs measure 8,000 to
74,502 bytes for the examples above (28,993 bytes for the 60 KB synthetic plan).

**Plan: a time-boxed test, after HX.1** (roadmap card RM9.40, about 0.5 day; `docs/plans/hosted-export.md`
§ 6; ordered by the coordinating session under the owner's delegation, 2026-11-30, RM-D117). Stays
`deferred` until HX.1 is merged, because it reuses that route's skeleton and measurement harness. The test
is a scratch build, not shipped, in `wrangler dev --local`: `toPdf` with `pdfkit`'s browser build and the
font passed as bytes, over `one-room`, `studio`, `courtyard-house`, `hillside-villa` and the 60 KB plan.
Record whether the PDF is valid (compared with the CLI's bytes, which are deterministic, `src/export/pdf.ts`),
CPU p50 and p95 against `limits.cpu_ms: 5000`, and the change in the Worker's size and gzip size. **Time
box:** one AI-collaboration day. **Stop condition** (the coordinator's proposal, adjustable): stop and record
"PDF stays CLI and playground only" if the browser build gives no valid PDF for the examples within the
box, or p95 CPU exceeds 1,000 ms for any example or 2,500 ms for the 60 KB plan, or the Worker's gzip size
grows by more than 1 MiB (the repository states a platform limit of 10 MiB compressed, ADR 0034; the hosted
Worker was 1,024 KiB gzip on 2026-11-30). If it passes, the next step is a `/pdf/` route like HX.1's, as its
own card. (The playground's PDF is vector since RM4.2, U.18.) **Size:** S for the test, M for a route.

**Test run 2026-12-25 (RM9.40): it passes, no stop condition holds** (`docs/plans/hosted-export.md` § 6.1).
A scratch Worker under `wrangler dev --local` answered a valid PDF for all five plans. Its inflated objects
equal the CLI's and its bytes do not (the browser build deflates with `fflate`). Wall time on the test
machine: largest example p95 87 ms, 60 KB plan p95 432 ms; platform CPU time was not measured. Growth with
the font inlined: +530,700 bytes gzip. A route still needs three things the test patched by hand: a way to
give the core the font as bytes (`src/backends/font.ts` reads `node:fs`), a fix for the browser build's
top-level `new URL(…, import.meta.url)`, and a registered Helvetica. Nothing was added to the product, and
PDF stays CLI and playground only until a route is carded and ships.

### HX.3 · Copy a reference to an element from a rendered plan — `parked`

**Observed.** No request is recorded. The idea: a person points at an element in a rendered plan and
the agent learns which one. The groundwork on 2026-11-30:

- `compile(source, { annotate: true })` stamps `data-span="start:end"`, `data-arch-id`,
  `data-arch-kind`, `data-arch-label` and `data-arch-primary` (`src/backends/svg.ts`, the
  `opts.annotate` block); it is opt-in (ADR 0007) and exports never carry it.
- The MCP `compile` passes `annotate` only for `format:"txt"` (`packages/mcp/src/tools.ts`), so the SVG
  in the hosted viewer has no element ids.
- The playground hit-tests a click (`playground/src/interact.ts`) and shows a room's facts card
  (`playground/src/room-card.ts`) with "Jump to source" in edit mode. It has no copy-id or
  copy-reference action.
- The viewer has no handler that selects or identifies an element (its pointer and click handlers only
  pan and zoom) and uses only `callServerTool` (for `lint`). The
  installed ext-apps 2.1.0 has `sendMessage` and `updateModelContext`; which hosts honour them is not
  determined. The viewer sets `webMcpBridge: false` because it "has no tools of its own" (its comment);
  that is unrelated to sending text back.

**The two smallest forms** (inferred): (a) a playground button that copies the element's id and source
span as text, to paste to an agent; (b) the viewer sending that text with `sendMessage` where the host
supports it. For (b) the SVG the viewer draws would have to carry ids, which changes what `compile`
returns to the viewer and is its own design (the `annotate` option, ADR 0007, and the hosted result's
size). A wall has no one element to point at (unioned geometry), and a `dim` as a selectable control is the open
question of A.2.

**Gate to promote.** A request, from a user or an agent session, that the text reference would not
answer. Until then, nothing. ADR 0036 decision 3.

### HX.4 · Public descriptions read as if the MCP tools produce DXF and PDF (done; to archive) — `note`

**Closed:** RM9.38. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

**Observed (2026-11-30; the sweep in `docs/plans/hosted-export.md` § 4.1 is the full list).**

- **Reads as if the MCP tools return DXF and PDF (four):**
  - `packages/mcp/server.json:5`, the registry description: "Floor plans as code: compile, lint and
    repair ArchLang (.arch) floor plans to SVG, DXF and PDF." The `.mcpb` manifest copies it.
  - `docs-site/mcp.md:3-5`: "ArchLang is an open-source language for floor plans … you write `.arch` text
    and compile it to SVG, DXF or PDF."
  - `.claude-plugin/marketplace.json:12`: "The archlang skill and MCP server: author .arch floor plans and
    compile them to SVG/DXF/PDF with linting and geometric validation."
  - `llms-install.md:3-4`: "`.arch` source compiles to SVG, DXF or PDF. Its MCP server gives an agent the
    tools …"
- **Accurate but ambiguous (two):** `plugins/archlang/README.md:3-4` and the ArchLang row of
  `docs-site/floor-plan-tools-for-ai-agents.md:19`.
- **Accurate, silent about DXF on the hosted side:** `docs/integrations.md` (lines 66 and 180-182: "the
  hosted server has no PNG or PDF renderer"; `archlang-export` "hands PDF, PNG and DXF to the Playground
  through the `link` tool"), `packages/mcp/capabilities.md` ("CLI only"), the `archlang-export` skill, the
  hosted `read_me` and the tool descriptions.
- Against the enum: neither MCP server's `compile` returns `dxf` or `pdf` (HX.1). The language and the
  CLI produce both.

The descriptions are accurate about the language and the CLI and can be read as a claim about the MCP
tools. `server.json` is version-pinned (`.claude/rules/mcp.md`: a `packages/mcp` change ships with a
version bump, its `description` is capped at 100 characters), so changing it rides a release.

**Decision (the coordinating session, under the owner's delegation, 2026-11-30; hers to overrule in one
sentence; RM-D118).** Correct the wording first, independently of HX.1: a public description should be true on
the day it is read, not conditional on work that has not shipped, and after HX.1 the PDF half would still be
untrue. The sweep of every surface (file and line, the exact sentence, accurate or reads as if, 2026-11-30)
and the replacement wording for each are in `docs/plans/hosted-export.md` § 4 (the hosted-only surfaces
get a second sentence for after HX.1; the pinned manifests do not). Four surfaces read as if: `packages/mcp/server.json:5`, `docs-site/mcp.md:3-5`,
`.claude-plugin/marketplace.json:12` and `llms-install.md:3-4`. Two more are accurate but ambiguous:
`plugins/archlang/README.md:3-4` and the ArchLang row of `docs-site/floor-plan-tools-for-ai-agents.md:19`.

- **Step (a), first** (roadmap card RM9.38, about 0.5 day, docs only): the surfaces that are not
  version-pinned, with the "true today" wording. The high-tier `.claude-plugin/marketplace.json`
  (`scripts/risk-tier.mjs`) goes in its own small PR.
- **Step (b), at the next release** through `release:pin` (owner-only): `packages/mcp/server.json` (at most
  100 characters; a change needs the shim version bump in `package.json` and both `server.json` fields,
  `.claude/rules/mcp.md`), and the `.mcpb` manifest that copies its description. **The wording is set** (RM9.881): the plain "Floor plans your AI can write, and you can check: drawn to exact sizes, with problems listed." (93 characters) replaced the one written here. It
  names no format, and it carries no hosted-only
  claim, because the `.mcpb` bundle that copies it runs the local stdio server. The hosted-only fact (a DXF
  download URL) goes only on surfaces that describe the hosted server: `docs-site/mcp.md`, the hosted
  `read_me`, `docs/integrations.md`, the skill's "When the CLI cannot run" section.
- **Changes only on a publish or resubmission:** the MCP registry entry, the `.mcpb` bundle,
  the OpenAI directory listing, the awesome-list submissions and Glama's listing.

This entry changes none of those files; step (a) is its own card.

- HX.5 · The spec both MCP servers serve tells the reader to run the CLI or npx from a shell — done by #1406 → archived (lab)
- HX.6 · `llms-full.txt` (the `archlang://context` resource) still gives shell directions outside its spec section — done by #1646 → archived (lab)

## Visual-assets residue (from `archlang-lab/plans/visual-assets/handoff.md`, 2026-11-04)

### O.19 · `release.yml`'s `publish-arch-plan` publishes without testing what it packs — `todo`

**Observed.** The job builds the core, decides whether the version is on npm, and runs `npm publish -w packages/web-component` (whose `prepack` builds the package). It runs no test of the web component (`packages/web-component/test/`) and does not look at what the tarball will hold. Whatever CI proved on the release commit is the only evidence; a broken element or a file missing from the tarball would reach npm, and a published version cannot be taken back.

**Proposed gate.** Before the publish step, in the same job: run the web component's tests, and check the packed file list (`npm pack --dry-run --json -w packages/web-component`) against the files the package is meant to ship (`dist/`, the README, the LICENSE), failing the job on either. **Tier: high**, because it edits a workflow (`scripts/risk-tier.mjs`), so it needs the fresh-context review that tier asks for. **Size:** S.

- VA.1 · The bean bag reads stepped in 3D — done by #729 (RM8.6, lofted parts) → archived (lab)

- VA.2 · A balcony's railing is not built in 3D — done by #1586 → archived (lab)

### VA.3 · A room with no `uses` keeps the neutral floor (decision: read the label?) — `note`

RM-D299 keeps the neutral finish until the author declares a use.

`floorFinish` reads `uses` only; the label is deliberately not read. A label alone does not establish the use of a room.

- VA.4 · `--theme` on the CLI — done by #695 → archived (lab)
- VA.5 · Shadows in the replay — done by #737 (RM8.8, baked contact shadows) → archived (lab); removed on owner request (showcase-redesign SR0, PR #1118)

## Playground residue (public-surfaces cards P2 and P3, 2026-11-06)

- PG.1 · A room cannot be reached from the keyboard — done by #824 → archived (lab)
- PG.2 · The card and the tooltip pick a room by its shape — done by #822 → archived (lab)
- PG.3 · The facts line moves the drawing on the first compile — closed by MP5 (#565, the line is
  served) and PG-D6 (the stage's foot keeps its row); pinned by `boot.spec`'s first-compile stage-box case

## Website residue (Search Console fixes #640, #643, #655, 2026-11-10)

Left by the reviews of those PRs (review-cost cap). WS.1 and WS.2 fail only on input the docs do
not yet hold; WS.3 and WS.4 are true of the live site today.

- WS.1 · Four copies of the fence rule, none quite CommonMark — done by #825 → archived (lab)
- WS.2 · The rewriter's heading ids skip neither HTML comments nor `{#id}` — done by #825 → archived (lab)

### WS.3 · Example-page `lastmod` misses some of what the page shows — `todo`

`PAGE_INPUTS` (`playground/scripts/gen-static.mjs`) dates an example page by its newest input, but
`playground/src/facts-line.js`, `playground/src/plan-label.js`,
`playground/scripts/lean-thumb.mjs` and the compiler itself (`src/`, through the drawing and facts
the page embeds) also change the page and are not listed. Adding `src/` would move every page's date at every core change, so decide first whether
the compiler belongs (the package version may be the better signal). **Gate:** the
`test/playground-examples-rows.test.ts` pin lists the new inputs.

- WS.4 · "What this plan uses" has no row for `keep`, `import` or `style` — done by #868 → archived (lab)
- WS.5 · `style wall { fill }` and `{ hatch }` are accepted and draw nothing — done by #896 → archived (lab)
- WS.6 · The reference's `style` section is a hand-written copy of `STYLE_KEYS` — done by #888 → archived (lab)

### WS.7 · "What this plan uses" rows for `keep` and `import` — `deferred`

Left by WS.4 (#868): no `EXAMPLE_ROWS` plan writes `keep` or `import`, and the every-row-fires guard
rejects an unchecked detector. **Trigger:** the first example page whose plan writes either. **Gate:**
`test/plan-constructs.test.ts` lists the row on that page.
## Stairs in the 3D preview (public-surfaces card X3, 2026-11-06)

- ST.1 · Drawn treads against storey height — done by RM1.2a (#736) → archived (lab)
- ST.2 · Winder walking line drawn as the credited arc — done by #821 → archived (lab)
- ST.3 · `archlang-3d` builds a winder landing as a level landing — done by RM1.2g (#751) → archived (lab)

## 3D asset and surface residue (public-surfaces 3D cards X4b, X6, V2, 2026-11-06)

- 3D.1 · The asset check decodes the committed plan PNG — done by #826 → archived (lab)
- 3D.2 · No size budget for plan and poster PNGs — done by #828 → archived (lab)

### 3D.4 · Pitched roofs in the 3D preview (design first) (done; to archive) — `note`

**Closed:** RM9.199, RM9.420. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

Built for a storey with nothing above the roof (RM9.77): the planes a plan declares, and without them
the 150 mm flat slab (`roof-flat-150`). The viewer hides either until it is asked for, and every
surface's limits line says so. A roof over the storey above is still to do. **Gate:** a design note (which roof forms the core states, how the replay shows them)
before any code; the laneway GLB pin moves only with its reason.
See [RM9.72 and RM9.77](plans/product-roadmap/design/sloped-ceilings.md) for the authored planes, pitched preview and gable tops requested in #1370.

### 3D.5 · MP4 replays and byte ranges (measure) — `todo`

Cloudflare answers a `Range` request for `/3d/*.mp4` with 200, so Safari may not play the replays;
the sites fall back to the poster and an MP4 link. **Gate:** a real Safari check; if it fails,
serve the MP4s from a host that answers 206, or keep the fallback as the design.

## Catalogued footprints under every placement (card CO-2, PR #809, 2026-11-16)

Left by the review of that PR (review-cost cap). CO.1 is a hole that predates it; CO.2 records three
behaviours it documents rather than changes.

- CO.1 · Under `grid`, an `against` piece with no `size` snaps its footprint silently — done by #941 → archived (lab)

### CO.2 · Three documented limits of a defaulted footprint — `declared`

(1) `facing <id>` settles after placement, so it never turns a default: a turn onto the footprint's
short side is `E_FACING_TRANSPOSED`, which names the `size` to write. (2) Under `in … anchor <corner>`
with both edges walled, the footprint stays at `rotate 0` and the existing derivation backs it onto
the edge that shape fits, the north or south wall for a deep piece such as a WC. (3) A polygon
room's refusal (`a WxH piece there leaves the floor`) quotes the size as resolved, which may be the
footprint laid along an edge, not the catalogue's along × depth. (1) and (2) are in
`docs/furniture.md` § three placement modes; change one only with its byte-identity rows.

## Live-eval baseline gap (RM-D51, 2026-11-16)

- EV.1 · Diagnose the gpt-5.5 intent gap against the July baseline — done by #837 → archived (lab)

## Review residue of the promo-credit backlog run (PRs #837–#904, 2026-11-16/17)

Left by the reviews of those PRs (RR.1–RR.8 from #837–#850, RR.9–RR.18 from #855–#872, RR.19–RR.24 from #879–#904) (review-cost cap: two rounds, residue becomes cards).

- RR.1 · A door fix re-prints its statement with no step charge — done by #855 → archived (lab)

### RR.2 · Reprinting a door or window can drop interior comments — `todo`

Some fixes, including the `open` clamp and removal of a clause a door or window kind does
not accept, still reprint the whole statement. A comment between clauses can disappear.
Edit just the offending clause or value. The furniture spelling fix already edits only the
kind word, and attaching an opening to a wall copies the other clauses from the source.
**Gate:** a multi-line statement with comments keeps them after `archlang fix --unsafe`.

- RR.3 · `E_LEVEL_MIX` lists the plan-level settings by hand — done by #857 → archived (lab)
- RR.4 · `E_DRAWING_LIMIT`'s remedy does not cover the notes cap — done by #859 → archived (lab)
- RR.5 · The `uses` outdoor hint: `terrace` and a later word — done by #861 → archived (lab)
- RR.6 · Site-only link guard gaps — done by #863 → archived (lab)
- RR.7 · EV.1 record wording — done by #864 → archived (lab)

### RR.8 · Four small follow-ups — `todo`

(1) An `/adr` smoke check on the deployed site (WS.5). (2) Whether `W_DOORWAY_BLOCKED` is too strict
for furniture that only grazes a door's swing (EV.1: all 19 physical-lint intent losses).
(3) The Rooms control overlaps the drawing at ≤ 900 px (PG.1 review). (4) An oracle for
`docs-site/index.md` frontmatter links. (5) Site-link guard holes left by RR.6 (#863 review): same-page
`#fragment` links on site-only pages, a fragment on a source-less route (`/adr#x`) and raw `href=`
links are unchecked; README scanning skips dot directories and walks the filesystem, not the tracked
tree; absolute `archlang.uk` fragments outside READMEs (`docs/overview.md`, `llms-install.md`) and
fragment-less dead routes are unchecked; a bare URL followed by punctuation, or an id rendered by a
component the page does not name, is wrongly refused; a malformed `%` escape throws. (6) RR.11's
residue (#890): "§ import in `docs/language-reference.md` still lists a module's ignored settings by
hand (no `height`, `site`, `notes`, `style`, `sheet text`), unguarded." (7) RR.12's residue (#892):
"only the NOTES clause is pinned, by a test (a dependency-free leaf constant imported by both sides
was not tried); the primitive-budget message paraphrases the remedy and stays unpinned." Each becomes
its own card once looked at.

- RR.9 · A door's free first fix build recurs per storey — done by #939 → archived (lab)
- RR.10 · Window and opening fixes re-print their statement with no step charge — done by #880 → archived (lab)
- RR.11 · `E_LEVEL_MIX` follow-ups after RR.3 — done by #890 → archived (lab)
- RR.12 · `E_DRAWING_LIMIT`'s remedy retypes its message clause — done by #892 → archived (lab)
- RR.13 · `uses` outdoor-hint follow-ups after RR.5 — done by #881 → archived (lab)
- RR.14 · Live-delta prompt-hash follow-ups after EV.3 — done by #885 → archived (lab)
- RR.15 · The EV.1 record predates RM-D52 — done by #879 → archived (lab)
- RR.16 · Text-guard selection follow-ups after AG.1 — done by #895 → archived (lab)
- RR.17 · `fmt` follow-ups after M.21 — done by #884 → archived (lab)
- RR.18 · A per-upload owner instruction is not in the eval-dataset rule — decided by RM-D55 → archived (lab)

### RR.19 · `uses` hint follow-ups after RR.13 — `todo`

From #881's round-2 review. (1) `afterUses` (`src/parser.ts`) binary-searches the token list on every
comma or outdoor-word failure, so the hints are n log n, not linear; `test/room-uses.test.ts`'s
read-count slack is tuned to n = 400 and turns red above about 508 with no regression. Bound the
count by the number of failures, or look at the cursor first. (2) The off-cursor lookup is unpinned:
replacing the search with `lo = this.pos` passes every test; pin it with a plugin element that fails
on a consumed token after a `uses` list, or drop the search. (3) A missing-`size` error raised at an
outdoor word right after `uses` now carries the outdoor hint (true, untested), and the comments in
`src/parser.ts` and `src/elements/room.ts` still say only two errors carry it; `wall id=uses living
balcony …` gets a wrong outdoor hint because `afterUses` does not check that `uses` is a room clause
(the comma hint has had the same blind spot since #395). **Gate:** a test per item; no corpus output
moves.

### RR.20 · `fmt` is not a fixed point for a comment ending CR, blank, LF — `todo`

From #884's review (RR.17). `src/lexer.ts` stops trimming a comment's trailing CRs at a blank, then
`trimBlanksEnd` (`src/doc.ts`) strips the blank and exposes the CR: `# note\r \n` prints `# note\r`
on pass 1 and `# note` on pass 2. Strip the whole trailing `[ \t\r]*` run in one place. **Gate:** the
T5.2 idempotence law gains these line shapes; `arch fmt` over every tracked `.arch` stays
byte-identical.

### RR.21 · `style wall` ink follow-ups after WS.5 — `todo`

From #896's and #901's reviews. (1, now card RM9.1101) The PDF export (`src/export/pdf.ts`) collapses every `url(#…)`
fill to the scene theme's `pocheBase` and ignores `HatchSpec.ink`, so `style wall { fill | hatch }`
shows in the SVG and PNG only (the reference says so). (2) `test/style-keys-draw.test.ts`'s
"nothing else" half cannot fail for untagged ink (walls, dims). (3) The mixed precedence case,
`CompileOptions.theme { pocheBase }` with `style wall { fill, hatch }`, is correct by probe and
unpinned. (4) `test/style-reference-section.test.ts` drops parenthesised asides over the whole
section, so a wrong attribute written inside a parenthesis passes. **Gate:** a test per item; plans
that write no `style wall` stay byte-identical.

### RR.22 · `fix-coverage` follow-ups after U.17 — `todo`

From #898's review. (1) `W_WHILE_DEPRECATED` is counted among the codes with a span edit, but its fix
exists only inside `arch fix` (`src/cli/commands-author.ts`), never from `compile()` or `lint()`: say
so in the script's output or count it separately. (2) The function-comparison fallback in
`scripts/fix-coverage.ts` credits every `x.code === "…"` literal in the enclosing function, so a
future site in a function that tests several codes would over-credit. **Gate:** a synthetic-tree case
for each.

### RR.23 · Live eval: the sent system string on a CRLF checkout — `todo`

From #885's late review (RR.14). On a CRLF working copy the live run sends the system prompt with CRLF
while `promptSha256` is LF-normalised, so two runs that sent different bytes record the same hash;
`eval/README.md` documents only the hash's LF normalisation, and the comment in `eval/run.ts`'s `main()` says "those same strings
are sent". Normalise once and send the normalised string, or reword the comment. Also, "exit 3 before
any spend" is pinned only by a source-text order check (`test/eval-stats.test.ts`); a run of `main()`
with a bad baseline would pin the exit code. **Gate:** offline tests only; no paid run.

- RR.24 · Two statement reprints outside `reprint` (observation) — done by #936 → archived (lab)

### RR.25 · Re-print work under the 256-byte allowance is still uncharged — `todo`

Left by RR.9 (#939 review). A statement of 256 bytes or fewer still builds its first fix of each kind
per storey free (`REPRINT_FREE_BYTES`, `src/elements/reprint.ts`). The probe: 550 hinged doors of 255
bytes (a dense dead branch) in a component placed by 550 levels, 163 KB of source. It took 26.3 s and
4,862,000 steps, with no `E_STEP_LIMIT` (only `E_DRAWING_LIMIT`). The same plan with `double` doors,
which have no flip text, took 3.95 s at the same steps. The flip text is built for every hinged door
whether or not a diagnostic fires. One way: build the flip text only when a diagnostic that carries
it fires, or charge it at a per-byte rate past a much smaller allowance. **Gate:** the probe returns
`E_STEP_LIMIT` or finishes within budget in a time proportional to its steps; no pinned payload
moves (the longest corpus statement is 96 bytes).

- EB.1 · The embed-path size check is a Playwright-only number — done by #937 → archived (lab)
- EB.2 · Headroom on the playground's shared compiler chunk — done by #947 → archived (lab)

## Review residue of the v3 night (PRs #936–#953, 2026-11-18)

Non-blocking findings of that night's fresh-context reviews (the review-loop cap: residue becomes cards).
Each names the PR whose review found it; NR.16 is a downstream application's request, not review residue.

### NR.1 · `finish` drops a gridded kitchen's fridge without a word (#941) — `todo`

Since CO.1, a sizeless `against` piece on a grid warns, so `finish`'s never-worse gate refuses it and the
piece is left out: `test/main-entrance-fixtures/n7-back-hall.arch` loses its 600 × 650 fridge on `grid 100`,
with `unresolved` unchanged and a clean `lint`. One way: furnish writes the snapped `size`, or adds an
`unresolved` note. **Gate:** that fixture's finished plan keeps a fridge or says why not.

### NR.2 · `W_GRID_SNAPPED`'s hint for a sizeless piece names no fix (#941) — `todo`

The non-zero branch reuses `noteSnap` (`src/ir/silent-accepts.ts`): "Write a multiple of 100 mm … to keep the
value as written", but nothing was written. The fix is `size 600x700` (the snapped catalogue size). Also: when
both sides snap to 0, the message names only the depth. **Gate:** the hint quotes a pasteable `size` clause.

### NR.3 · CO.1 leftovers (#941) — `todo`

`src/expr.ts` near line 698 still says the largest compiling example spends 5,294 steps (now 5,306), and the
CHANGELOG omits the starter's `tv_unit` → `bookshelf` change (CLI output).

### NR.4 · EV.8 leftovers (#943) — `todo`

(1) `spec.llm.md` does not state the same-line rule for a kind word after the clauses. (2) With bare-CR line
ends, a next-line kind word is still absorbed (the lexer counts only `\n`), untested. (3) The GBNF accepts a
kind word on the next line (pinned as an over-acceptance). (4) LSP completion and `complete` do not offer a
kind word after `width`. **Gate:** each item fixed with a test, or stated as a known limit in the reference.

### NR.5 · RM9.1 leftovers (#942) — `todo`

(1) `exactRoomMm2`'s guard rounds `Math.round(mm2) / 1e6` but `describe()` prints `r2(mm2 / 1e6)`: a circle of
radius 9007 mm prints 254.86 while the guard computes 254.87, so it falls back to printed figures and drags
the total with it; guard on `r2(mm2 / 1_000_000)`. (2) A rectangle's area is `w * h` in `describe()` but a
shoelace over its ring in `intent.ts`; on a 0.1 mm grid they can round to different whole mm², so the exact
area depends on `at` by 1 mm². (3) No test of an L-shaped or counter-clockwise `floor_polygon`. (4) A summary
without `floor_polygon` now throws; `?? []` would route it to the printed fallback. (5) `eval/fidelity.ts`
still judges areas on printed figures. **Gate:** each item fixed with a test, or stated as a limit.

### NR.6 · AF1 leftovers (#944) — `todo`

(1) `E_DUP_ID` raised inside an imported component's body carries no `file` or `instance` (its span points
past the importer's end). (2) The section, `walls from rooms` and `open between` same-file gates have no
cross-file test. (3) A future dataset regeneration would include `related` in its diagnostic rows (decide
before regenerating; RM-D47). **Gate:** (1) and (2) each with a test; (3) a stated decision.

### NR.7 · AF6 leftovers (#946) — `note`

`repair` edits the affected placement tokens. Fixes and keep descriptions preserve the
precision of untouched operands (see `test/source-rewrite-precision.test.ts`). The playground
reports a Format refusal before checking for unchanged output (`playground/e2e/actions.spec.ts`).

### NR.8 · A plan saved with a byte-order mark does not parse (#946) (done; to archive) — `note`

**Closed:** RM9.168, #1656. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

`validate` on a BOM-prefixed plan gives `E_PARSE: Unexpected character "\uFEFF"` (seen in the MCP hash-parity
test). Editors on Windows write one; an agent reading such a file gets a parse error on line 1. One way: the
lexer skips a leading U+FEFF (spans keep the original UTF-16 offsets). **Gate:** a BOM plan compiles to the
same SVG as the plan without it. Done by #1656 (RM9.168): the lexer skips a U+FEFF at the start of a whole
source; the next `backlog:archive` run moves this entry.

### NR.9 · Budget-record leftovers (#947) — `todo`

(1) `compilerPathBudgetWhy` still says "under firstUsePathBudget, which stands", false since #947 re-took it
down. (2) `growthBudget` (ceiling 458,980 B over a 438,980 B baseline) guards nothing since RM0.7 (the compiler
path, 315,282 B, is ~124 KB under the baseline): re-baseline it by its rule or retire it. (3) `docs/agents/iron-laws.md`'s RM-D57 line could point at
`npm run size:embed` (#937 review). **Gate:** (1) and (2) fixed in the baseline file; (3) the owner's call.

- NR.10 · Moving the `E_INTENT_*` rows out of the compiler chunk's fix table (#948) — done by #976 → archived (lab)

### NR.11 · Test narrative that will rot (#936) — `todo`

`test/dim-swap-reprint.test.ts`'s header quotes wall-clock and RSS figures, and `src/elements/dim.ts` cites
`(backlog RR.24)`, which will be archived. Replace with what the test pins. **Gate:** no figure or backlog id left in either.

- NR.12 · The primary checkout's dependencies lag `main` (night of 2026-11-18) — done by #955 → archived (lab)

### NR.13 · RM9.2 leftovers (#950) — `todo`

(1) The 3-storey caption test has no doors and no entrance on levels 2 and 3, so a door or entrance swap
between those two would pass. (2) A level name is embedded verbatim, so a name containing `"`, `;` or `(`
blurs the clause (the plan name does the same today). (3) `archlang-3d`'s info strip sums storey areas
itself; it could read `totals.floor_area_all_levels_m2`. (4) Public `toScene(levelIr, { accessible: true })`
still captions one storey. **Gate:** each fixed with a test, or stated as a limit at its site.

### NR.14 · RM9.3 leftovers (#948) — `todo`

(1) The property test in `test/intent-infeasible.test.ts` is vacuous for the soundness bound: at its seed
no passing plan has demand above the ceiling, so only the deterministic repro bites; generate borderline
cases on purpose. (2) `violationStage` is not exported, so a library caller using
`predicateStage(v.predicate)` still gets `rooms` for `E_INTENT_INFEASIBLE`. (3) A self-contradicting
count (`rooms: 2` while `roomsInclude` needs 3) is not reported as infeasible. **Gate:** each with a test.

### NR.15 · AF3 leftovers (#951) — `todo`

(1) A dropped wall (`wallsShort`, `src/ir.ts`) silences independent errors on surviving walls
(`E_ATTACH_WALL_REF`, `E_ATTACH_POS_RANGE`, `E_WINDOW_WIDTH`) until the root error is fixed. (2) The
POISON-site guard regex in `test/error-value-law.test.ts` misses `= POISON` and `=> POISON` forms (no such
site today). **Gate:** (1) those errors reported beside the root, with a test; (2) the regex widened.

### NR.16 · Room words only in English (downstream ask, 2026-11-18) (done; to archive) — `note`

**Closed:** #973 and #2862. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

A downstream application reports that brief-check concept matching and the label classifier know only
English room words: Spanish and Portuguese labels ("Dormitorio", "Baño", "Cocina", "Quarto", "Banheiro",
"Lavandería", "Despensa", "Banheiro da suíte") classify as nothing, so gating room checks fail on rooms
that exist. About one in five of its recent briefs is in Spanish or Portuguese. Two ways: (a) a small,
accent-insensitive es/pt vocabulary in the concept table and the label classifier; (b) state that `uses`
tags and concepts are the language-neutral channel, never label words, with a lint when a room has no
`uses`. Until decided, the downstream app writes `uses` on every room. **Gate:** a decision recorded,
then the chosen form with a test per language. Decided (a) by RM-D68 (product-roadmap §6.31). #973
built the use-classifier half (`test/vocabulary-es-pt.test.ts`), through which the concepts that
carry a room kind or a `room_type` are met. The concept-table half is not built: it changes the
eval's table, so it shares M.20’s `SYNONYMS_VERSION` bump under RM-D136 (M.20a).

## Review residue of the v3 stage-1/2 session (PRs #972–#993, 2026-11-19…20 UTC)

Non-blocking findings of that session's reviews and the PRs' own residue lists (the review-loop cap:
residue becomes cards). Each names its PR. Already carded elsewhere, so not repeated: M.20a (#973's
concept half), U.2a and U.5 (#983), RR.22 (2) (#979's code-comparison over-credit), NR.9 (3) (#976's
iron-laws budget line). SR.14 is the record of the CV13 split (#996, #993), SR.18 and SR.19 come from #993's review and SR.20 from its residue. Dates in this section are UTC.

### SR.1 · NR.16 classifier leftovers (#973) — `todo`

(1) No es/pt outdoor words for `namesOpenAir` (its reading looks for the head noun last), and
`NON_RESIDENTIAL_VOCABULARY` stays English. (2) A label mixing English and es/pt words ("Hall de
entrada") can classify differently from before (no tracked plan has one). (3) "quarto de X" phrases
outside the guard read as a bedroom. **Gate:** each fixed with a test, or stated as a limit in
`docs/intent.md`.

### SR.2 · AF5 leftovers (#974) — `todo`

(1) The playground's diagnostics panel shows `cause` and `example` but not `fixed`
(`playground/src/diagnostics-panel.ts`). (2) `llms.txt`'s MCP tool list names nine tools; the
server registers twelve (`finish`, `explain` and `link` are missing; `packages/mcp/src/tools.ts`).
An agent cannot edit it as is: `llms.txt` is listed in `.claude/hooks/generated-artifacts.json`
(`gen:doors` owns one block of it), so the hook rule `generated-edit` refuses any Edit/Write of the
file, the hand-written tool list included; the `partial` list there is not read by the hook. The
fix needs `ARCHLANG_ALLOW_GENERATED_EDIT=1` in the shell that starts Claude Code, or an allow-list
entry (a hook change) for the hand-written part of a partial artifact.
(3) `E_IMPORT_NOT_FOUND` has no pair (it needs a World-serving harness); the 67 excused examples
have none either. **Gate:** (1) and (2) fixed, (2) with a guard that reads the registered names;
(3) a stated decision.

### SR.3 · RM9.4 leftovers (#975) — `todo`

(1) Chains still unlinked: a room whose ring is refused, a `wall … between|around` that refuses (its
id is "unplaced"), a step-limit stop; `W_ROOM_OVERLAP` to the `E_WALL_BETWEEN_NOT_ADJACENT` of a
door between the pair; `wall … between|around`'s `E_ROOMS_OVERLAP` to the openings on the edge it
leaves unwalled. (2) One `walls from rooms` refusing with two codes moves only the first code's
diagnostics to the front. (3) A difference of two noisy values keeps its error
(`12*FT - (12*FT - 3*FT/10)` prints `91.4400000000001`). (4) A fix's `newText` built from source text
(`src/datum.ts`'s `head ${wallHeight}`) does not go through `fmtSource`. **Gate:** each linked or fixed with
a test, or stated as a limit at its site.

### SR.4 · 3.18 leftovers (#976) — `todo`

(1) On a phone's Code view the status flash ("… did not load", "Preparing DXF…") may not be
visible. (2) Edit mode loads the 29,638 B press chunk on entry, because `applyFixes` shares a dist
chunk with `finish`; a build entry of its own would split them. (3) No e2e for an aborted
press-core fetch (the loader's reset and retry are unit-tested). **Gate:** (1) an e2e on a phone
viewport; (2) edit mode's bytes measured with `npm run size:embed`, no budget raised.

### SR.5 · AF2 leftovers (#978) — `todo`

(1) Done: a keyword of three or four letters with two neighbouring letters swapped is caught
(`wlal`). A letter moved further (`droo`) is not, nor a swap in an id of the author's own. (2) Done (RM9.930): a spelling fix is tried before it is a machine fix. (3) A relational typo inside an
imported module is fixed by hand only (`arch fix` refuses a fix whose `file` is another module).
(4) `rigth-of` lexes as three tokens, so a misspelt hyphenated direction gets no fix. (5) Other
unknown-id sites hint through `closest()` with no word-level fix: `wall between|around`,
`<room>.<edge>` datums, `E_UNKNOWN_REF`, `E_UNKNOWN_COMPONENT`. **Gate:** each with a test; (5)
pins the failing plans it moves. (6) An enum value at a statement start (`living` on its own line)
is not excluded as a language word: `KEYWORDS.enum` stays out of the compiler chunk for size; it
matters only if such a word is one slip from a statement keyword (#978's residue). **Gate** for (6):
a test, or a stated limit.

### SR.6 · AF8 leftovers (#979) — `todo`

(1) The fixable-codes source check is blind to helper spreads, `Object.assign`, spread parameters,
partial delegation and a ternary that credits a code; the output sweep is the backstop. (2) `arch explain`
and MCP `explain` could say whether `fix` resolves a code, and at which tier, from the same
table. (3) `test/fix-coverage.test.ts`'s `WITH_EDIT_FLOOR` duplicates the declared code set; it
could read `FIX_PRODUCERS`. **Gate:** (1) each form caught by a planted case, or stated in the
checker's header.

### SR.7 · RM9.0 coverage-note leftovers (#980) — `todo`

Its §5 (`docs/plans/product-roadmap/design/rm9.0-coverage-classes.md`): (1) multi-storey messages
name the storey twice ("in the hall on level 0 on level 0", `W_STAIR_TOO_STEEP`,
`W_STAIR_NO_LANDING`, `W_STAIR_RISER_TOO_HIGH`, `W_STAIR_SIDE_ENTRY`); (2) `spec.llm.md` does not
say `anchor` never turns a `sofa` (PS2.32's second half); (3) `anchor … flush` turns a
`reception_desk` the wrong way (PS2.43); (4) a wall that `open between` removed whole still gets a
thickness figure; (5) a corner `anchor`'s `inset` pulls in from both edges; (6) a tool fact of the
audit was already false on 1.60.0: it recorded `table` as not in the catalogue, but `table` has
been there since 2026-08-26 (CV13), so RM1.1b's auditors must not record it so. **Gate:** (1) and
(4) fixed with a test (a drawing change for (4): byte identity per RM-D56); (2), (3), (5) a fix or
a stated limit; (6) the RM1.1b audit brief says it.

- SR.8 · `check:quick` stops on an excluded generated file (#981) — done by #1154 → archived (lab)

### SR.9 · TR12 leftovers (#985) — `todo`

`npm run digest:preview`: (1) its selection is blind to pins reached by a dynamic import, a
concatenated path, a `.mjs` file or a file outside the tree; (2) a file whose tests are all skipped
reads as green; (3) a `process.exit(0)` inside a test is silent at `--jobs 1`; (4) the shared
module registry makes the report depend on `--jobs`; (5) its matcher diverges from vitest's in
places; (6) the two `git ls-files` premise tests fail inside a `git archive` tree. Not done: (b),
a CI job that runs the digest files first. (7) #985 leaves to the coordinator whether executor
briefs should ask for `npm run check:quick -- --digests` before the first push of a drawing change.
**Gate:** (1)–(4) each with a planted case; (7) a decision written into the brief guidance
(`docs/agents/orchestration.md`) or declined with its reason.

### SR.10 · AF4 leftovers (#987) — `todo`

(1) The anchor respell fix across a hyphen leaves the plan broken. (2) Sheet-text suggestions past
the first 16 are prose only. (3) At a missing clause only the first `expected` entry clears the
error. (4) The contextual starts (`sheet text`, `section A (`) are not in the plan-level list. (5)
The nine count or semantic `E_PARSE` sites and the lexer's carry no `expected`. (6) The prose
`closest()` hints (schedule, site field, sheet text key, outdoor kind, look direction) could move
onto the AF2 producer. The catalogue's `E_PARSE` fix text naming `expected` moves every `E_PARSE`
JSON `fix`: an owner call. **Gate:** (1) and (3) fixed with a test; the rest fixed or stated.

### SR.11 · RM9.11 leftovers (#988) — `todo`

(1) A tied snap ignores a door's approach and walls at the destination. (2) The free-destination key
reads live positions, so the answer depends on the order pieces are repaired. (3) A moved `facing`
piece can break its own `facing` (pre-existing). (4) Ties in the doorway, swing and stair pushes
are reported, not chosen (no wall id to order by). (5) A wrong-size fixture ("swap W and H") is not
changed. (6) "Test gaps": the coordinator's final review of #988 lists them as residue without
saying which; read them from #988's round-2 red-team report before carding. **Gate:** (1)–(3) each
with a test; (4) and (5) a ruling (new policy; ADR 0006 addendum); (6) its content recorded here or
carded.

### SR.12 · RM9.10 leftovers (#990) — `todo`

(1) A door into thin air on a storey stacked over an identical one is not reported (the language
states no ground level; a ground datum is a language change). (2) A curved lower exterior ring is
not read as a footprint. (3) `W_EXIT_APPROACH_BLOCKED`, `W_ENTRANCE_INTO_PRIVATE` and the
circulation walk still treat a door that is no way in as a door to the outside. (4) `W_NO_ENTRANCE`
stands down on a storey with any exterior door, including one onto a balcony only. (5)
`validateIntent` `reachable` reads the lowest storey's entrance (a basement plan fails), and its
pass wording counts the lowest storey only. (6) `spec.llm.md` says nothing about doors onto roofs.
(7) The held-out pair for `W_EXTERIOR_DOOR_ONTO_ROOF` is owed in private `archlang-lab`. M.4's other
items are untouched. **Gate:** (2)–(5) each with a test; (1) a language card; (6) within spec
headroom.

### SR.13 · AF9 phase A leftovers (#992) — `todo`

(1) A fix title does not say "moves every instance" for a span a component's instances or a `for`
body share. (2) MCP `fix` and L1 calling `rankFixes` is its own card, SR.17. (3) The nib move
ignores sibling openings and fixtures: in the final full fuzz (124 plans, 3,655 shifted cases) 11 of 188 fixes leave a
warning, all `E_OPENING_NIB` moves (`W_OPENING_OVERLAP` 6, `W_HOB_UNDER_WINDOW` 3,
`W_FURNITURE_OVER_WINDOW` 1, a blocked swing and doorway 1); no error and 0 hard-property failures.
(4) Slanted meeting walls: their footprint on the host is read as `standingJunctionSpans` reads it,
not probed further (round-2 red team). (5) #992's body lists "N2 (red team, round 1)" as residue
but does not state what N2 is; read it from the round-1 review before carding it. **Gate:** (1),
(3), (4) each with a test; (5) its content recorded here or carded.

- SR.14 · RM9.6 CV13 split by RM-D73 — done by #996 and #993 → archived (lab)
- SR.15 · A wrapped room label loses its space in the SVG text (downstream report, 2026-11-20) — done by #1010 → archived (lab)

### SR.16 · AF7 leftovers (#977) — `todo`

(1) `E_ROOMS_OVERLAP` gets no related spans: the tiling's `TileRoom` carries no room spans. (2)
`stacked` keeps get no notes (their targets are per storey). (3) `W_ROOM_OVERLAP` raised for a room
of an imported body carries no `Diagnostic.file` (the gap AF1 noted for `E_DUP_ID`, NR.6 (1)); a
`RelatedSpan.file` would let a note point into a module. (4) The sweep cannot see plans built by
functions inside test files or helpers; CI's full suite covers them. **Gate:** (1)–(3) each with a
test; any moved pin under RM-D69's four conditions as ruled for #977
(`docs/plans/product-roadmap/rulings.md` §6.32): "every row is proven strip==old by a committed
check; each touched table carries a header note; SVG, `lint()`, steps and parse stay unmoved; no
other digest is touched."

- SR.17 · MCP `fix` and L1 take the ranked fix (#992, RM-D70 Q3) — done by #1008 → archived (lab)

### SR.18 · `W_TABLE_NO_SEAT` reads a `table` whose label names a non-dining piece outside its closed list (RM9.6 follow-up) — `todo`

The rule (#993) reads every bare `table` whose label has no dining word (dining, dinner, dine, eat,
breakfast) unless the label names another piece: the whole words desk, island, nightstand, bedside,
dressing, console or coffee, or the phrases side table, end table, TV table or TV stand (ruling RM-D77).
Labels that are not dining tables still reach it: Hall table, Work table, Changing table, Pool table,
Workbench, Vanity, and non-English labels such as Mesa de centro, Couchtisch and 茶几. Options: (a)
extend the closed list one word or phrase at a time, each with a corpus probe and a both-sides test,
keeping the dining-word-wins ruling; (b) read a label through the catalogue's own piece words (as
`W_LABEL_PIECE_MISSING` reads a room label), so a label naming a catalogued non-dining piece declines
the table. Done when the listed labels are not read, the corpus re-count names each report that moves,
and the pinned label rows in `test/lint-table-no-seat.test.ts` (32: 12 not read, 20 read) hold. Option (b)
would flip "Sideboard", which is catalogued and is read today, so it needs its own ruling.

### SR.19 · `W_TABLE_NO_SEAT`: count the label classification (`roomUses`) per room — `todo`

The rule's work counter `tableSeatTests` (`src/lint/work.ts`) counts only the room x piece centre
tests. It does not see `roomUses` calls, so the half of #993's red team 2 M1 that moved the label
classification out of the per-(table, room) loop is pinned only by the dense test's skip-call bound
(a count, bounded by n) and the coordinator's timing (400 overlapping rooms and 800 tables lint in
about 1.2 s), not by a counter. **Gate:** a counter (or an existing one extended) counts the
classifications per room, and moving `roomUses` back into the per-table loop fails a test, not only
a timing.

### SR.20 · `W_TABLE_NO_SEAT` residue that is still live (#993, #996) — `todo`

(1) `eval/goldens/anchor-furniture.arch` reports once; its fixture side count was bumped under D19.
Whether to seat the golden is an eval-owner decision. (2) The reach version (distance from table to
seat) waits for a sourced `seatTableReachMm` (today `convention`). (3) Three defect-corpus clean
twins of other codes now carry this warning: `annotation-collisions/radius-over-piece.clean`,
`circulation-privacy/bath-off-open-plan.clean` and `clearances/masked-route-balcony-door.clean`;
each has a `table` in a living room with no seat, and their `expect: none` concerns their own
case's code. **Gate:** (1) decided by the eval owner and recorded; (3) seat each twin (or record why
not) with its pins re-measured under the drawing-change proof; (2) when the number has a source.

### SR.21 · `rankFixes` picks the fewer-byte alternative, not the nearer move (#1008 red team) — `todo`

Now card RM9.1095 in `docs/plans/product-roadmap/cards.md`; the cases below are its evidence.

`rankFixes` (`src/fix-apply.ts`) orders the alternatives on one diagnostic by applicability, then
edit magnitude (bytes removed plus bytes inserted), then edit start, then array index. AF9's
alternatives are all `maybe-incorrect` over one span, so the shorter replacement text wins whatever
it means, and `arch fix --unsafe`, MCP `fix`, L1, the LSP order and the playground's fix button all
follow it (SR.17). The AF9 producers list moves nearer first (`src/fix-producers.ts`
`openingMoveFix`). Cases: (1) a door written 25 mm past a meeting wall (rooms `a` 4000 × 3000 and
`b` 3000 × 3000 side by side, `walls from rooms exterior 200 partition 100`, a partition across `b`
at y 1500, `door between a and b at 1525 from start width 800`) is moved to `950` (575 mm) over
`2050` (525 mm). (2) The reviewer's short-bay plan: rooms `a` 4000 × 14000 and `b` 3000 × 14000, the
same walls, eight partitions across `b` 700 mm apart at y 5000, 5700, … 9900, and `door between a
and b at 9600 from start width 800`; `E_OPENING_NIB` offers `at 10450 from start` (850 mm away),
then `at 4450 from start` (5150 mm away), and `at 4450` is taken. (3) `E_OPENING_DATUM`'s fallback
pair ranks `end` over `start`, and its edge swap ranks `a.top` over `a.bottom`, by word length alone.
Options: let a producer state its own order (a rank or a cost the producer sets, which `rankFixes`
reads before magnitude), or rank AF9's moves by distance moved. Either changes what `arch fix --unsafe`
writes on such plans. **Gate:** the short-bay plan and case (1) get the nearer move from `arch fix
--unsafe` and MCP `fix`; the start/end and top/bottom order is decided and pinned; `test/rank-fixes.test.ts`
keeps the existing orders for alternatives no producer ranks.

### SR.22 · `dataset/trajectory.ts` claims L1's fix loop but still takes every alternative (#1008 red team) — `todo`

`recordTrajectory` (`dataset/trajectory.ts`) says its fix loop is "byte-for-byte the `l1Pipeline`
contract", but it still hands `applyFixes` every fix of every diagnostic (`diagnostics.flatMap((d) =>
d.fixes ?? [])`), where `l1Pipeline` takes the top of `rankFixes` per diagnostic since SR.17
(`l1Fixes`, `eval/l1.ts`). The two give the same bytes today, because both apply only
machine-applicable fixes and no producer gives a diagnostic two machine-applicable alternatives, but no
test holds them together. The dataset's published files are the owner's (RM-D47): a change that could
move a recorded `fixed_source` needs that ruling first. **Gate:** `recordTrajectory` calls `l1Fixes`
(or the header names the difference), and a test holds its fix stage equal to `l1Pipeline`'s over the
dataset's inputs; no published file is replaced without the owner's ruling.

### SR.23 · The `arch review` sheet's code and its note read as one word (#1010 residue) — `todo`

The review sheet (`src/cli/review.ts`) sets a note after a bold run inside the same `<text>` as a
`<tspan dx="8">`: a mark's code and its "not ringed" reason (`:637`) and the close-ups heading and its
"+N close-ups not drawn" count (`:658`). The 8-unit `dx` draws the gap, but the text content has no
space (a code and "(names no drawn element)" read "W_CODE(names no drawn element)"), the defect SR.15 fixed
for a wrapped room name. The sheet is CLI output, not `compile()`'s, and its SVG is pinned
(`test/cli-preview-review.test.ts:107`). **Gate:** each such `<text>`'s content holds a space between the
two runs, and the drawn glyphs do not move (SR.15's zero-size separator, `src/backends/svg.ts`, or a
measured alternative); the sheet's pin is re-taken with the reason, by swap-back.

### SR.24 · PNG font planning missed a wrapped name's first line (done by RM9.641, to archive) — `note`

Done by card RM9.641. `svgTexts` leaves the opening bracket of the first `<tspan>` for the next
match. `test/export-font-cjk.test.ts` covers the first line, the installed font and the warning
when the package is missing, including the narrow hall from the #1010 review.

## Review residue of the v3 stage-2 session (PRs #999–#1011, 2026-11-21…22 UTC)

SR.21–SR.24 above came from the same session; SR.25 onward were opened by its records PR.

### SR.25 · R16 now judges a polygon room written with a repeated vertex (#1007 merged-head review) — `todo`

#1007's round-2 fix made the shared `latticeRing` (`src/taste/criteria.ts`) drop a repeated vertex,
which R16 reads through `cornersOf`. A rectilinear polygon room written with its closing point (for
example `polygon (2000,0) (5000,0) (5000,3000) (2000,3000) (2000,0)`) was skipped by R16 before
(`non-rectangular-room`) and is judged now, so such a plan can gain `A_DOOR_OFF_CORNER` and a
different total. The records PR of 2026-11-22 adds the CHANGELOG sentence. **Gate:** an R16
assertion on a closed ring in `test/taste.test.ts`.

- SR.26 · `polygonsOverlap` misses identical or flush-aligned outlines (#1007 red team) — done by #1077 → archived (lab)

### SR.26a · `polygonsOverlap` misses rings that pass through each other's vertices (SR.26 residue) — `todo`

Two parallelogram rooms `polygon (3000,3000) (9000,3000) (6000,6000) (0,6000)` and
`polygon (6000,3000) (6000,9000) (3000,6000) (3000,0)` overlap on the 3 m square (3000..6000)², but
every crossing is a touch at a vertex inside the other ring's edge, no run is shared and no vertex
or midpoint is strictly inside, so neither `main` nor SR.26 reports `W_ROOM_OVERLAP`. The fix is an
edge that leaves such a vertex more than `eps` into the side of the edge the other ring's winding
fills. A prototype answered as an area oracle (`test/helpers/interiors-meet.ts`) on 590,260
lattice pairs, but with the edge-box prefilter it needs for speed it took the compiler path to
+176 B gzip over `main`, against 146 B of headroom at the time. Also left
here: a shared run, like a proper crossing, does not measure depth, so a sliver thinner than `eps`
along a run both rings share (a room `(0,0) (4000,0) (6000,3000) (4000,0.5) (0,0.5)` over a
4000×3000 room at the origin) reads as overlapping; a pair whose shared runs fall on both sides
reads by the three other cases only (the price of reading a doubled-back ring as its effective
ring for about 3 B), as two L rooms `(0,0) (4,0) (4,1) (2,1) (2,4) (0,4)` and
`(2,2) (3,2) (3,1) (4,1) (4,0) (2,0)` (× 1000 mm) do: one fills part of the other's arm and they
share a partition, about 2 % of the lattice pairs SR.26 fixes. A vertex test like
`effectiveVertices`'s costs about 27 B more. For the same reason two identical doubled-back
outlines read as apart, as on `main`: two `hall` rooms each written `(0,0) (4040,0) (4040,4000)
(4000,4000) (4000,2000) (2000,2000) (2000,4000) (0,4000)` on a 100 mm grid (the leg snaps to
nothing), or two L rooms each with a spike `(4000,2000) (4000,4000) (4000,2000)` up one edge.

Speed, from #1077's round-2 review: the run test measures an edge pair after a `cross3` rejection
(`b1` more than `VERTEX_EPS` off `a`'s line by `a`'s taxicab length), but where many pairs pass the
window it still costs more than the 140 ns a step `RING_READS_PER_STEP` assumes: two combs of 200
teeth slanting along (1,1), interleaved half a pitch apart, about 165 ns a step (about 100 on
`main`); an identical 720-gon about 95 (about 80); zigzag slabs a few mm apart about 35 (about 25).
Without the rejection they were about 700, 220 and 120. The step charges are unchanged; a fix
either reads less per pair or charges the run test its own rate.
**Gate:** the residue pin in `test/polygon-overlap-flush.test.ts` flips, within the path budget.

### SR.27 · `W_AREA_AS_LENGTH` residue (#1006) — `todo`

Closed by AF10 step 2 (the dimension check): (1) a square an imported component's body binds from
its module's name is reported, by a peek at the cached module env that runs nothing
(`EnvFallback.peek`, `src/expr.ts`); (2) the warning stays beside the `E_OUT_OF_RANGE` that drops
its statement; of (3), two or three lengths multiplied where they are proven lengths (a literal
keeps `unit` in the AST), an element's `at` (proof only) and a circle room's radius.

Left: (a) a literal with extra zeros has no signal that is not a size threshold, and RM-D81 found no
source for one. (b) `archlang fmt` prints `4m` as `4000`, so a formatted plan loses every proof that
starts from a literal; keeping the suffix moves `fmt`'s output for every plan that writes one.
(c) A bare number proves nothing, so `W / 2 * (D / 2)` is never an area; reading a bare literal as
a plain number would report `12000000 / W`. (d) The slots read are lengths, a furniture `rotate` and
a roof `pitch`; a stair's rise, a furniture `size`, a `strip`'s rooms, `place … at`, `axes`
positions, the site boundary and an arc's radius are not read yet. (e) A bare name multiplied three
times (`k*k*k`) is not named: sizes read the `k*k` signal alone, as before, and naming longer
products costs compile-path bytes the embed budget does not have. (f) A coordinate reads proof
only, never the name-times-itself signal (a counter squared is a sound coordinate). (g) A sum is
read two values at a time, so a bare number between two dimensions hides the first.

### SR.28 · R20 and `keep stacked` residue (#1007) — `todo`

(1) At a polygon's inside corner, an overlap of 1 mm or less can read either way under a mirror or
a turn (the margin is applied to the cut pieces, not the rings); deciding it on the rings closes it.
(2) The design's other half of R20 (wet rooms sharing walls) and R19 (a toilet over a habitable
room) are not built. (3) `keep stacked` needs identical rectangles, so a smaller bath over a larger
WC cannot be pinned with it.

### SR.29 · Session residue of 2026-11-21…22 (#999–#1011) — `todo`

Each item is small; split one off when it is picked up.
1. #1001: repair's "still stands in a wall where repair left it" note (`src/repair.ts`) has no
   test.
2. #1001 (CV08): seats 250–300 mm from a wall (`garden-loft:46`, `relational:42`,
   `laneway-house:49`) and one-seat sofas stretched deep (`knob-flat:38`, `laneway-house:49`,
   `remodel:55`, `two-bed:48`) are not reported.
3. #1003/#1004 (CV14): `examples/hillside-villa.arch:236-237`, `:285-287` still say "the void"
   (two now); the head band has no depth (a 2 mm strip clears it; a headroom rule needs a sourced
   figure); floor is sampled at three points per open stretch; a gap storey and an escalator are
   not read.
4. #1005: a broken-plan embed loads the lint chunk with the error card; the page-side `loadLint`
   has no bound on an import that never settles; the WebKit e2e opens a shared plan instead of a
   gallery pick, which WebKit could not click.
5. #1002: a broken embed loads about 126 KB gzip to draw its card; the fix column still rides the
   first use for Copy for LLM.
6. #1010: the K1 re-pin's moved files are listed in the merge commit `1f2cbbf2`, not in the
   re-pin commit.

- SR.30 · `evaluatorOf` residue (#1045 round-2 red team) — done by #1087 → archived (lab)
- SR.31 · Temp-path URLs on Windows: vite-node never percent-decodes — done by #1088 → archived (lab)

## Review residue of the 2026-11-29 session (PRs #1065–#1094)

Each entry is residue the coordinator carded from that session's reviews; split one off when it is picked up.

### SR.32 · Skills, `explain` and docs-flags residue (#1065, #1066, #1068) — `todo`

1. The umbrella `skills/archlang/SKILL.md` has the same gaps #1065 fixed in the two skills: the fixed `review.png`, no
   coverage or null handling, no `explain` or `A_*` note, no path for pre-existing warnings.
2. `archlang explain` does not know the `A_*` codes (`A_WET_UNSTACKED`, `A_NO_ENTRANCE_ROOM`, `A_BEDROOMS_EQUAL_SIZE`).
3. The regex at `test/docs-flags.test.ts:96` skips `@chanmeng666/archlang@<version>`.
4. `docs-site/start.md:27` has no provenance line; the skills' `compatibility` line could carry the pinned version; at
   ZIP build, check that the pinned archlang-3d version exists on npm. The command-level pin (every
   skill's `npx` invocation, not just the compatibility line) is SK.1.
5. `W_PATH_TOO_NARROW` and `W_DOOR_CLEARANCE` should cross-reference each other in their messages.
6. #1068: the 3D command table has no structured `required` field; the OpenAI ZIP check derives required flags from
   the text `(required` in a description.
(`north <deg>` in `spec.llm.md` is done: RM9.33.)

### SR.33 · Stair-landing residue (#1067) — `todo`

m4, a landing that is part ground, part room; m6, the `1e-6` mm seam tolerance. Which ground kinds count is RM9.36.

### SR.34 · Circulation-rule residue (#1069, CV16) — `todo`

A corridor holding its own lift or stair is silent on single-storey plans; no label reads as `circulation`; the dedupe
sort sets the emission order; an exempt landing does not mark its door; Stair Hall, Sunroom Entry, Mudroom and Hotel
Corridor still report; an exterior stair onto a balcony still flags a dead-end hall.

### SR.35 · The sync-main CHANGELOG union drops the blank line before a new `###` (done; to archive) — `note`

**Closed:** `test/sync-main.test.ts` covers it. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

Source: the 2026-11-29 session's merges. **Done when:** `npm run sync:main` keeps the blank line, with a test.

### SR.36 · TR14 cache growth: per-run apt-debs keys and `node-cache-Linux` — `todo`

TR14 stays `doing` (RM-D113): the cache measures 10.71 GB against the 8 GB target. **Done when:** the per-run
apt-debs keys and the `node-cache-Linux` key stop growing the cache, and a read shows it under 8 GB.

### SR.37 · CV11 rule PR questions (#1082, #1092) — `todo`

Should non-residential kitchens be judged? The rule PR must decide on core-and-shell, wc-off-servery and n7-back-hall,
which `finish` leaves empty. 42 to 44 test fixtures and 10 eval goldens fire; they go to the rule PR (RM-D110).
Also from #1082: the Windows `UPDATE_KEYFRAMES` run that re-takes the 3D key frames (CI-pinned, so `taken` keeps only
the Linux entry), and the readability of the counters that tiny-house, studio and the docs fences gained.
Island hob plates (#1092 round 2, coordinator's decision 2026-12-08): `W_HOB_NO_LANDING` reads a free-standing
cooking surface only, so a long `island`'s drawn plate (`islandHobPlate`, `hobEndGap`) is not judged. The gap the red
team measured is narrow: an island about 0.92–1.04 m long keeps its near landing at 305 mm but its far one between
305 and 381 mm, short of guideline 17's 381 mm side; below about 0.92 m both sides fall under 305 mm. Judging it
would mean measuring the plate's two landings on the island itself.

### SR.38 · CV-F1 residue (#1073) — `todo`

Polygon and circular kitchens get no landing run; `digest:preview` does not cover the snapshot laws;
`W_ANNOTATION_OVERLAP` after the sheet stage (4 of 700 off-corpus plans, 0 in the corpus; accepted in RM-D104).

### SR.39 · RM9.20 residue (#1076) — `todo`

Tie messages name upstairs terrace or roof doors (s7, t3b); t7c reads a garage side door as the main entrance;
brief-level intent (needs an Intent field, RM-D106); alcove, porch and courtyard limits; the non-residential gate (j1,
j3); D4 equivariance does not cover multi-storey plans; a cased-opening front door is not judged.

### SR.40 · RM9.21 residue (#1085) — `todo`

"Dual master" labels or briefs are not read; multi-storey bedrooms wait on PS2.14; doorless plans; a shared corridor
merges flats; the home-unclear message names "no living room" for the two-kitchen case (c3), where the
fault is the second kitchen; the taste budget margin is down to 1,002× (see 3.20, added by #1094).

### SR.41 · RM9.37 residue (#1078) — `todo`

~~Witness lines on a house drawn slightly off square~~ (RM9.1094, #2862; past 10 degrees it is
RM9.1120). Open: the stretched page on skewed facades; the rotation step at 0°; curved sides read to the centreline
bulge; the SVG/PDF chrome fallback differs from stored chrome on 27 plans;
the near-axis trimmed mitre up to 1.25 mm; a single leaning wall reads h·tanθ short.

~~The midpoint probe misses shallow steps in axis-aligned walls when the room outline follows
the step~~ (fixed in RM9.706). The overall dimension can still fall short at a shallow projection
with no room extending into it or at a shallow step in a sloping wall.

### SR.42 · BND.1 residue (#1081) (done; to archive) — `note`

**Closed:** its points are fixed since. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

`arch-plan@0.1.2` still carries the old URL form; the gate-select five-trees set is at its 30-file ceiling.

### SR.43 · New-card candidates from the RM9.28 benchmark (summary §7, #1075) — `todo`

Fireplaces and chimneys; open roofed spaces as rooms; winder stairs; non-rectangular rooms in `walls from rooms`,
`between` and `against`; `W_ROOM_DISCONNECTED` with stair-only attics; the mullion minimum; closet-door clearances; `W_DIM_INSIDE` with
two buildings; the h23 sharp-angle spike; `against` on a slanted wall (`E_FURN_AGAINST`, h23, part of the
non-rectangular-rooms candidate); the spec does not gloss `vanity` (a dressing table in the catalog; a washroom basin
is `basin`; h11, h17, h22 wrote it wrongly). Each becomes a card only after a minimal reproduction (as RM9.31).

- SR.44 · Nothing server-side protects archlang `main`; the push deny list has gaps (RM-D115) — done by RM-D116 → archived (lab)

### SR.45 · Over-claims left by the `evaluatorOf` fix (#1087) — `todo`

The comments claim more than the code does at `src/registry.ts:86-88`, `src/ir.ts:1037-1038` and
`test/plugins.test.ts:173-175`; and the null / non-function wording at `src/evaluator.ts:63-64` is off.
**Done when:** each comment states only the cases the code covers.

Carried from SR.30 and SR.31 (archived, done by #1087 and #1088), still open: (a) `evaluateIn` is not exported, so a third-party element reading `ctx.evaluate` cannot apply the wrapper rule; exporting it needs an ADR 0018 decision (listed above); (b) a temp path containing `#` or `?` still fails to import in `test/helpers/tmp.ts`, because vite-node cuts a module id there; today's temp dirs and prefixes contain neither.

## Review residue of the 2026-12-02 session (PRs #1107–#1110)

### SR.46 · Playground E2E "the worker draws what the page draws, byte for byte" reads a UI class (done; to archive) — `note`

**Closed:** RM9.249. Still wished for: a red case that fails on one changed drawing attribute. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

PR #1109 run 46781841282, job "Playground E2E chromium 2/3": `playground/e2e/editing.spec.ts:238`,
"townhouse: the worker's render is the page's", failed on the attempt and the retry, then passed on a
rerun of the same commit (a docs-only diff; `main` green). The log already shows the one differing
line: the root `<svg>` carried `class="pg-fade-in"` on one side and `class=""` on the other. That
class is the preview's fade-in (`playground/src/preview.ts`, added on render and removed on
`animationend`), and the test reads the live DOM (`.pz-stage svg` `outerHTML`), so it can catch the
class mid-animation. Not a drawing difference.
**Done when:** the comparison ignores the fade-in class (strip it, or wait for `animationend`) and
still fails on any difference in the drawing itself (a red case with one changed drawing attribute).

## Found while landing the PRs of 2026-12-04/05 UTC (#1146–#1164)

### SR.48 · Playground E2E "in view mode the one storey switcher … drives both views" is flaky — `todo`

`playground/e2e/preview3d.spec.ts:286` failed on the try and the retry in three runs on 2026-12-04; six
failed tries, five of them at `:305`:
- run 47340936624 (fix/nightly-1099): `:305` on both tries, `toHaveAttribute("data-view", "L2")` after
  the level-2 click in the 3D view;
- run 47344622382, attempt 1 (same branch): the first try at `:288`, the first `waitForPlan`
  (`html[data-booting]` still there after 15 s, `playground/e2e/fixtures.ts:87`), the retry at `:305`
  (`gh run view --log-failed --attempt 1`; attempt 2 was cancelled);
- run 47316807218 (feat/sr7.34-legend-essentials, red for another reason too): `:305` on both tries.

On fix/nightly-1099 it passed on the next head, a lockfile and allowlist change that cannot reach it.
It recurred on `main`'s push run 47472189240 (`6a16ecf7`, the #1164 merge), `:305` on both tries
(`data-view` still `"all"`), while #1164's own PR run had passed the same job.
Mostly one symptom, sometimes two, so read the traces before choosing a fix (`playwright-report-chromium-1` artifacts of
those runs, while they last). Leads, unverified: on a plain visit the first compile waits for the
browser's idle time (card MP5), which a loaded runner can starve past the 15 s; and unlike its
neighbours (the PG5b cases use `reducedMotion: "reduce"`) this case opens the 3D view with the
first-open animation playing when it clicks the storey.
**Done when:** the cause is named from a trace, the fix is not a raised timeout, and the case passes
`--repeat-each=20` on CI.

### SR.49 · Playground E2E engines: two WebKit boot cases of `panels.spec.ts` run at their 90 s budget — `todo`

`main`'s push run 47450951669 (`582821a7`, 2026-12-04 UTC) went red on the "Playground E2E engines" job, WebKit
only: `playground/e2e/panels.spec.ts:239` ("a failed compiler load is asked for again …") failed at `:263` and
passed on its retry; `:290` ("a second failed boot reloads the page once …") failed on both tries, each the 90 s
test timeout waiting for `#share > summary` (`panels.spec.ts:303`). The commit was #1158's merge, which changed the
compiler these cases load (`src/parser.ts`, `src/ir.ts`, `src/describe.ts`) and one generated line of
`playground/src/arch-language.js`. The next push run (47452589254, `dc5ef61a`) was green. Red runs undercount
this: `:239`'s fail-then-pass never turns a run red, and three red runs that night on `feat/sr4c-playground-cards`
had their engines job cancelled 1–2 minutes in, with these cases in flight. On green `main` pushes they run close to the budget: `:239` 1.2–1.3 min and `:290`
50.6 s–1.5 min (runs 47452589254, 47446415589, 47445571919, 47444276227).
**Done when:** a trace names why WebKit spends most of the 90 s here (`:290` uses the page four times,
`panels.spec.ts:306,314,321,328`, plus the reloaded page's boot, under `WEBKIT_SLOW` at `:217`),
and the case either gets faster or gets a budget the trace justifies; then it passes `--repeat-each=10` on
WebKit in CI.

### SR.50 · A plan statement read before `parsePlan`'s switch escapes the setting lists — `todo`

`datum level` (BW11, #1158) is read before `switch (t.value)` (`src/parser.ts`, after `atSheetText()`), and
`PLAN_SETTING_KEYWORDS` (`src/ast.ts`) still lacks `datum`: `E_LEVEL_MIX`'s message and catalogue fix, which list
what stays beside the `level` blocks, omit it. The guard that should have caught it, `test/levels.test.ts`
(`[...settings, "sheet text"]`), hand-adds the contextual starts instead of deriving them; BW20's new guard
(`test/setting-repeated.test.ts`, `[...words, "sheet", "datum"]`, on #1164, not yet on `main`) has `datum` but
repeats the hand-added pattern. No behaviour is wrong today (`datum level` inside a `level` is its own `E_PARSE`).
After #1164 merges. **Done when:** `datum` is in `PLAN_SETTING_KEYWORDS` (what moves: generated
`src/error-catalog-fixes.ts`, `docs/error-codes.md` and `llms-full.txt`, and the hand-written list in
`docs/language-reference.md` that `test/levels.test.ts` checks); and the parser's pre-switch reads are driven
by one table (start word plus display name) that both guards read, or a planted pre-switch read is shown to
turn both guards red.

### SR.51 · `compat-check` flags a literal or tagged union gaining or losing `| undefined` as a break — `todo`

Reproduced in review of #1165 with the unmodified `scripts/compat-check.mjs` (`typeSurface` +
`compareTypeSurfaces`) on two small `.d.ts` files: an input `mode: "a" | "b"` becoming `"a" | "b" | undefined`
(and a member `street: "N" | "S"` likewise) is reported as a "narrowed input type"; `number` or
`string | number` gaining `| undefined` is not. A tagged union of objects does the same (`{ type: "sq"; n: number }
| { type: "circ" }` as an input gaining `| undefined`). Cause: `enumDiff` and `variantDiff` both build
`rest … || "never"` and feed `compatible("never", "undefined", "input")`, and `subsumes` does not treat `never` as
contained in every type, so all-literal (enum-like) unions and tagged unions of objects take the path; a plain
union such as `string | number` does not. The mirror case, an output literal union losing
`| undefined` reported as a "widened output type", has the same cause. First reported by the BW19 executor,
whose one-line probe (`if (sub === "never") return true;` in `subsumes`) cleared it. **Done when:** a test in
`test/release-compat.test.ts` reproduces the false positives (a literal union and a tagged union gaining
`| undefined` as input, and the output mirror) and the fix turns them green, with cases proving
the two real breaks (an input losing `undefined`, an output gaining it) are still flagged.

## Engineering-health closing audit (2026-11-10)

### EH.1 · Open findings of the engineering-health closing audit, dormant — `note`

The programme is closed (`archlang-lab/plans/engineering-health/closing-audit.md` § 1). Its open findings are kept dormant: carded only when a signal asks for one. They are 02-F10 (Node 18/20/Windows on every main push, no `lcov`); 03-F6 (14 runner installs, 4 builds, no shared dist); 04 `AGENTS.md` cap and "Where to look" omissions; 05-F4 (catalog rides in every browser bundle: 4.4 % of `src` bytes), 05-F7/F8 (count-bounded caches); 06-F3 (`finish` on 1,500 rooms 4.6 s against the Worker's 5 s CPU cap, no per-tool cap), 06-F6 (short links: no TTL); 07-F6 (manual release steps), 07-F10 (both e2e jobs rebuild the core), 07 font-cjk (0 tests, no CI job). 03-F14 is O.20 and 06-F7 is the `npm audit` entry above, so neither is repeated here. Several may be fixed since; re-measure before carding.

## Test-programme findings (promo-credit programme, 2026-11-16)

From `archlang-lab/plans/product-roadmap/evidence/2026-11-test-findings.md` (§ 3, § 4, § 5). RR.8 (2), the
`W_DOORWAY_BLOCKED` strictness, is that plan's first direction and is not repeated here.

- EV.2 · A live run keeps no plan source per brief — done by #897 → archived (lab)
- EV.7 · `extractArch` scores the wrong text for a typed first block or a four-backtick fence — done by #940 → archived (lab)

### EV.9 · The dataset card states the pre-EV.7 extraction rule — `todo`

`dataset/CARD.md`'s `source` row says the `.arch` is extracted as "the first fenced block, else the
whole reply". EV.7 (#940) made the rule the first complete top-level `arch` or untyped fence, else
the pre-EV.7 regex's block, else the whole reply. Every published row reads the same under both (all
1,370 replies' first fence is a complete ` ```arch ` block), so no data is wrong, only the
wording. `dataset/CARD.md` is the published HF card, so changing it means re-uploading the card
(RM-D55, the agent's), which EV.7 left out of scope. **Gate:** the row states the new rule, and the
HF card is re-uploaded and its SHA-256 compared after.

### EV.10 · A wrapped `arch` block followed by a later block scores the later block — `todo`

After EV.7 (#940), `extractArch` (`dataset/model-authoring/reply.ts`) takes the first complete
top-level fence with an empty or `arch` info string before it falls back to the pre-EV.7 regex. When
the `arch` block sits inside a wrapper fence (a ` ```markdown ` or four-backtick wrapper, a typed
opener never closed, a closer glued to the plan's last line) and another fenced block follows, that
first step skips the wrapper and scores text from after the plan (the later block, e.g.
`arch compile a.arch`, or the plan run on to the later block's opener), where the old regex scored
the plan. `test/eval-live-sources.test.ts` › "known regression, backlog EV.10" pins the four shapes
as they score now. One way: prefer an explicitly `arch`-labelled block, at any nesting the reader can
see, over an untyped one, or take the legacy step's block when it is an `arch` block the first step
skipped. A change moves live scoring, so name it against `eval/live-baseline.json` as EV.7 did.
**Gate:** the four pinned shapes score the plan; every other case in that file and the 13 rows
parity samples keep their outputs (or each moved one is named); the 1,370 `model-authoring` replies
still score byte-identically.

- EV.3 · The baseline does not record the prompt it was measured under — done by #865 → archived (lab)
- EV.4 · `offset` and `hinged` written as statements get no hint — done by #866 → archived (lab)
- EV.8 · A door or window kind word after `width` is still a parse error — done by #943 → archived (lab)
- EV.5 · A refused opening offers no move (design first) — done by #992 (AF9 phase A) → archived (lab)
- EV.6 · The published dataset card quotes the superseded baseline — done by #856, the HF re-upload of 2026-11-16 and #858 → archived (lab)
- AG.1 · `check:quick` misses the text guards an executor most often trips — done by #867 → archived (lab)

### AG.2 · `check:quick` residue from AG.1's review — `todo`

Two things AG.1 left. (1) A by-name guard (a test the import graph reaches only because it names a
changed file) still competes for the 20 `--max` slots, so a change set with many `examples/` files
fills the cap with directory-scanning guards and the by-name guard is cut (review m1 of #867).
(2) `test/lint-fix-texts.test.ts` records about 61 s and runs uncapped on any error-catalogue or
`src/fix-producers.ts` change, which is most of a `check:quick` minute, and since #895 it also wakes
for about 40 % of `src/` (120 of 286 `src/**/*.ts`, by `composesFixText`). Cap `textGuards` by recorded
seconds with the cut printed, or split the `arch <cmd>` block of `test/lint-fix-texts.test.ts` into its
own cheap test. The header rule (first doc comment mentions "message" or "hint") misfires both ways:
`src/finish.ts`, `src/sheet-text.ts`, `src/text-safe.ts` and `src/taste/advice.ts` wake it, while
`src/statement-print.ts`, `src/fixtures-catalog.ts` and `src/furnish-table.ts` do not. Deletion wiring
(from RR.16's review round 1): `scripts/check-quick.mjs`'s deletion wiring is pinned by no test (a
temp-repo `--list` case would pin it); a delete-only branch that deletes a test file runs no step, so a
stale `test/INDEX.md` shows only in CI; deleting a `src/` module runs drift only; a case-only rename on
Windows is not seen as a deletion. One way for (1): give by-name guards their own extras slot.
**Gate:** `gate-select` tests for both; `scripts/check-quick.mjs` is high tier.

## Site chrome (found while fixing the nav overflow, 2026-09-20)

### N.1 · The nav row needs 1152px, and the hamburger persists until then (a WANT, not a bug) — `todo`

**The defect is fixed; this entry is the better answer that was deliberately not taken.** Nothing is
broken at any width today — `docs-site/e2e/page-chrome.spec.ts` ("the nav bar fits the viewport")
asserts zero page overflow AND zero last-item overhang on `/` and `/guide` across 768 → 1152. Do not
treat N.1 as a red.

(This is the nav entry. The plans' older "backlog N.1" meant a different entry that reused the number, `finish` missing the NOTES and schedule rows; commit `8909802c` fixed and removed it.)

What shipped, and why 1152. VitePress reveals the desktop nav row at `min-width: 768px`; our
eight-destination bar does not fit until 1152, so the reveal was moved there. The fault had two faces
and **only one of them scrolled**, which is the part worth carrying forward: below 960 `.VPNav` is
`position: relative`, so the too-wide row grew the document and the page scrolled sideways (272px at
768, 240 at 800, 140 at 900); at 960 VitePress makes `.VPNav` `position: fixed`, and **a fixed
element's overflow never grows the document** — so the row did not start fitting there, it started
being CLIPPED at the viewport edge while `scrollWidth - clientWidth` read 0. Measured overhang of the
last nav item ("Ecosystem"), Playwright/Chromium, reproduced independently on the live site:

```
/        960:+44  980:+24  1000:+4  1024:ok                  → was clipped across [960, 1003]
/guide   960:+179 1000:+139 1024:+115 1100:+39 1152:ok        → was clipped across [960, 1138]
```

⚠ **Never set this breakpoint from `scrollWidth` alone.** That number is 0 across the whole clipped
band; a binary search on it lands on 960 and ships a page whose last nav entry is severed at 1024.

**The cost of the answer taken, which is what remains open:** the hamburger persists to 1151px, so a
1024 iPad landscape and a 1100px laptop window get a hamburger beside ~500px of empty bar. That is
cosmetic, not broken — every destination is reachable and keyboard-focusable there (measured: 22
controls, 17 distinct hrefs) — but it is not what a docs site should look like at 1100.

**The recommended long-term fix is (B): cut the top level from seven items to five, and move the
breakpoint back down.** The arithmetic, so nobody re-derives it. The menu is **684px** intrinsic
(Guide 63 · Reference 110 · Examples 88 · Showcase 91 · AI Agents 106 · Playground 114 ·
Ecosystem 113). On a doc page at 960 the space left after the 272px sidebar gutter, the 183px search
box and the 32px right padding is **473px** — a **179px deficit**. Every saving that keeps all seven
items was costed and they do not reach it: item padding 12→6 buys 84px, 14px→13px labels ~30px,
dropping the `Ctrl K` chip ~40px — **154px ceiling**, at the cost of degrading the bar at 1440 where
nothing is wrong. Dropping Showcase (91px) and Ecosystem (113px) buys **204px** against the 179px
deficit, so the row would fit from 960 with room to spare; Showcase would move under an "Examples"
dropdown, and ArchCanvas/npm/GitHub stay reachable through the footer, the nav screen and
`socialLinks`.

Why it was not taken now (owner, 2026-09-20): **Showcase is deliberate outreach material** — the
famous-building plans — and demoting it from the top level is a content-strategy decision that should
not be forced by the schedule of a CSS fix. Decoupling them was the point: the defect is fixed today,
and the IA can be reconsidered on its own merits. The `nav` block in `docs-site/.vitepress/config.ts`
reasons about this IA in prose ("Playground is the standalone CTA — it is intentionally NOT repeated
inside Ecosystem"), so whoever picks this up should read that first.

Closing it means: change the `max-width` in the nav block at the foot of
`docs-site/.vitepress/theme/style.css`, change the `nav` array in `config.ts`, and widen the E2E's
width list — the overhang assertion already there is what proves the row fits, and it must keep
running on a route **with** a sidebar, which is the tight case.

---

## Accessibility — axe findings that are NOT ours (2026-09-20)

Found by the first `a11y-loop` pass over the rebuilt landing page, a doc page and the playground
(five passes each: default, dark, forced-colors, reduced-motion, 320px reflow; the playground also
driven through three storey-switcher states). **Everything this batch built came back clean** — the
nine-sheet landing page reported 0 violations, and all three switcher states reported 0. The
findings below pre-date it and are logged so they are not rediscovered from scratch.

### AX.1 · VitePress sidebar section headers promise button behaviour they do not keep (done; to archive) — `note`

**Closed:** RM9.231. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

5 × **SC 2.1.1 Keyboard (Level A)**. `#VPSidebarNav … div.item` carries `role="button"` and
`tabindex="0"` but activates on neither Enter nor Space, so a keyboard user can focus a collapsible
section and not collapse it. Upstream `VPSidebarItem.vue` (`data-v-b3fd67f8`), not our theme — the
fix means shadowing the component or adding a keydown handler, so it wants its own change. Real,
and live.

### AX.2 · Playground — three pre-existing violations — `todo`

`scrollable-region-focusable` ×2 (SC 2.1.1) on two scrollable panes with no keyboard access;
`focus-not-visible` (SC 2.4.7) on CodeMirror's `.cm-content`; `reflow-horizontal-scroll`
(SC 1.4.10) on `header > .tb-cell:nth-of-type(2)` at 320 px. That header cell is the View select —
nothing this batch touched. The CodeMirror one is upstream CM6.

### AX.3 · Do NOT re-report these two — they are measurement artifacts — `note`

**21 `keyboard-unreachable` on `/guide` are a tool budget, not a focus trap.** The walk gives up
after 60 Tab steps and the sidebar alone spends most of them. Driven manually: the code copy button
takes focus at step **62**, the footer credit link at **77**, and the cycle repeats every 82 steps
(77 → 159 → 241 → 323). The tab order is complete.

**91 `color-contrast` needsReview on the landing page are inside the compiled SVG plans.** axe
cannot resolve a background through the shape stack and says so — "could not be determined because
it is overlapped by another element". The room labels are `#222222` on sheet paper: **15.90:1** on
white, **14.22:1** on `--paper`. Both pass AA and AAA. Resolve by reasoning about the source, never
by widening a rule.

## Wave 4 — P2 language features

Designed and evidenced in the competitor-borrowing roadmap §5 (archived with the other research
docs outside this repository). Each one
**adds tokens**, so each needs: its own design pass, full `gen:*` regeneration, closed value sets
**interpolated from the source of truth, never retyped into a generator**, a byte-identity law
pinned by test ("a plan that does not use it renders, describes and lints exactly as before",
proven by a SHA-256 sweep over the shipped examples), and a corpus entry in the executable-spec gate.

| # | Feature | Status | Note |
|---|---|---|---|
| P2-7 | Four-sided authorable clearances + embedded-insert exemption | `todo` | Most contained — widens `clearanceMm` (`src/fixtures-catalog.ts:21`) to `{front,back,left,right}` plus a per-statement override. **Re-scope before starting:** v1.28.0 took that catalog from 18 categories to **59 across 36 families** and gave `FixtureSpec` two more flags (`directional`, then v1.29's `underlay`), so "one default per category" is now a far larger table to be right about — and an underlay already has a stated exemption (it never blocks a fixture's use-space) that a four-sided rule must not re-litigate |
| P2-10 | Feet-and-inches display formatting (`dimension_units standard`) | `todo` | **Display only** — millimetres stay the internal unit and the measured truth. Route through `fmt()` |
| P2-8 | Targeted dimension selection (dimensions on named walls/fixtures) | `todo` | Composes with the sheet layer |
| P2-2 | Room-relative door hand | `todo` | **Behaviour change for every plan with a reversed wall — must be staged.** (a) an advisory `W_*` naming the doors whose hand would move, zero geometry change; (b) the flip behind a release boundary, goldens re-blessed after review. Check the `place … mirror` goldens specifically: `frame.ts`'s `det < 0` handedness flip must compose with the new rule, not fight it |

**P2-10 evidence (2026-12-04):** readers ask for feet and inches on the drawing, not only as input: [Discussion #1137](https://github.com/ChanMeng666/archlang/discussions/1137) ("It looks like you can specify units in imperial in the code, but the rendered output is all in metric"; US lumber and drywall come in imperial sizes), and on the Show HN thread [bklyn11201](https://news.ycombinator.com/item?id=50749302) ("USA friendly (e.g., measurements …)") and [Hasz](https://news.ycombinator.com/item?id=50747091) ("units :)"). Still to learn from them: which outputs need imperial first (dimension strings, the schedule, areas in sq ft, DXF units).

**P2-10 evidence (2026-12-10).** In PlanDL 0.7.0, `check --units us` printed the living room as
12′ 10″ × 25′ 11″ and 332 ft². The model keeps metric measurements internally, the display-only
change proposed in P2-10. [PlanDL unit formatters](https://github.com/plandl/plandl/blob/97a594ab9e86aa2275a00ee1906fdf47bebd8e64/modules/core/src/units.ts#L1-L16)

### 4.5 · Deferred by name in v1.31.0 — `todo`

Four things the ground track decided NOT to do, recorded so the next person finds a decision
rather than an omission:

- **Ground in the circulation model.** An `outdoor` surface obstructs nothing today: you can walk
  on the lawn, and you can walk on the `water`. Fixing the pond without fixing the pond-with-a-
  bridge is the trap — a gate in a fence, a stepping-stone path and a `water` feature all want the
  same answer — so the whole question is one piece of work rather than a per-kind special case.
  Note the nav grid presently models the INSIDE of the building only, so "walk the garden" is a
  larger change than it looks.
- **A curved fence** (`E_FENCE_CURVED`). The post pitch, the panel offset and `length_mm` are all
  measured along a straight run. Wants the per-segment arc lowering `wall` already has, plus an
  arc-length pitch — not a facet.
- **A polygonal balcony** (`E_OUTDOOR_POLY_DEGENERATE` covers it). The railing is derived per named
  EDGE (`top`/`bottom`/`left`/`right`) and carried through a `place` frame by those edges' outward
  normals; a ring has no such names. Wants a per-EDGE rail model first, which is the real work.
- ~~**`outdoor` in Plan JSON.**~~ Done in RM3.1 (PS0.21): `outdoor[]` and `fences[]` are optional
  keys of their own, and with them taken out `planToJson` is byte-identical with and without ground
  (`test/outdoor-byte-identity.test.ts`; the round-trip law `test/plan-json-roundtrip-law.test.ts`).

A fifth was found while reviewing the flagship for release and is filed on its own, since it is a
defect in an existing rule rather than a scope decision: **4.8**, a `dims auto` chain running across
an `outdoor` surface attached to the facade it measures.

### 4.7 · The MCP registry publish races npm (done; to archive) — `note`

**Closed:** `release.yml` waits for npm; the length of that wait is TR66. The entry waits only for `scripts/backlog-archive.mjs`, which needs the lab checkout.

**Closed in v1.31.0 with a bounded retry; RE-OPENED by v1.34.0, which the retry did not save.** Three
consecutive clean runs had made this look settled — and the AGENTS.md rows were right to keep saying
a clean run is *evidence the retry works, not proof the race is gone*. Here is the counterexample.

**What happens.** `mcp-publisher publish` hands the registry a `server.json`, and the registry
validates it by looking the package up on npm — the package this same job published seconds earlier.
npm's registry has not yet made that version visible to a third party, so it 404s:

```
registry validation failed for package 0 (@chanmeng666/archlang-mcp):
NPM package '@chanmeng666/archlang-mcp' exists, but version '0.2.14' was not found (status: 404).
```

**The budget is the defect, and it is now measured rather than guessed.** The retry is 6 attempts
20 s apart — **a 2-minute window**. On v1.34.0 every one of the six 404'd. The publish itself was
fine: `npm view @chanmeng666/archlang-mcp version` read `0.2.14` immediately afterwards, and a manual
`gh run rerun --failed` succeeded with no change, which is the signature of a race and not of a bad
manifest.

| release | outcome |
|---|---|
| v1.30.0 | failed, manual `gh run rerun --failed` |
| v1.31.0 · v1.32.0 · v1.33.0 | green on attempt 1 |
| **v1.34.0** | **all 6 retries 404'd; manual re-run needed** |
| **v1.43.1** (2026-10-16 UTC) | **all 6 retries (6 × 20 s) 404'd.** The shim publish signed its provenance at 13:36:14 and returned at 13:36:16; the registry still answered 404 at 13:38:01; `npm view …@0.2.26` first answered at 13:39:17, about 3 minutes later. Recovered by `gh run rerun --failed` once `npm view` showed the version. **Budget raised after it:** `release.yml` now waits for `npm view @chanmeng666/archlang-mcp@<version> version --prefer-online` to answer, every 20 s for up to 10 minutes, before the registry publish, and fails with an error if it never does; the six retries stay as the second line |

**Blast radius, which is why this is worth fixing rather than living with.** The registry step sits
*before* the GitHub Release step, so its failure also left the Release uncreated while both npm
packages were already public — a half-published state that reads, from `gh release list`, exactly
like "the release never happened".

**Directions, in order of how much they actually address the cause.** Widen the window well past two
minutes with backoff (cheap, and npm visibility is measured in minutes, not seconds); or poll
`npm view <pkg>@<version> version` until it answers *before* invoking `mcp-publisher`, which turns a
blind retry into a precondition; or move the GitHub Release step **ahead of** the registry step, so a
registry race can never again hide a successful npm publish. The last one is independent of the other
two and worth doing regardless.

**Do not** narrow this to "re-run it by hand" — that is the workaround, and it has now been needed
twice in five releases.

- 4.10 · A 5 s test budget on a heavy optional import — done by #829 → archived (lab)

### 4.1 · Joinery pass performance — `todo`

`toScene` got roughly **3× slower** when v1.30 replaced the three wall-lowering paths with one
joinery pass (ADR 0018). The cost was measured, accepted on 2026-08-28 and tracked here; it was
**not** an oversight and the `bench` PR comment is informational and has never gated.

**Measured back-to-back against `main`'s `src/` in one session** (`git checkout main -- src/`,
bench, restore):

| corpus | main | v1.30 | delta |
|---|---|---|---|
| all 29 examples, every storey, total | 57.5 ms | 162.0 ms | +182% |
| mean per storey | 1.98 ms | 5.59 ms | +182% |
| slowest real plan (`library`) | 6.75 ms | 16.0 ms | +137% |
| `bench` OPENING_HEAVY (400 walls, 600 openings) | 5.96 ms | 116.3 ms | +1852% |
| `bench` BALANCED | 120.7 ms | 184.7 ms | +53% |
| `bench` ROOM_HEAVY | 190.8 ms | 235.4 ms | +23% |

`OPENING_HEAVY` is the worst case *because* 400 disjoint axis-aligned segments is exactly what the
retired rectangle sweep was fastest at.

**Restated: the deltas stand, the `bench` absolutes do not.** Each row above is a difference on
the same bench in the same session, so the joinery pass's cost is what it says. But the three
`bench` ABSOLUTES were measured on the old one-line generated layout (a ~1 km drawing whose
room font was metres tall), where every label relocated: `relocateLabels` was about 58 % of
BALANCED and about 97 % of ROOM_HEAVY `toScene` (inspector profile, `bench/README.md`). Do not
budget against 184.7 ms or 235.4 ms as joinery cost; OPENING_HEAVY was the only clean joinery
measurement. `bench/gen.ts` now lays plans out on a grid on an A0 sheet, where label placement
is negligible and `joinWalls` is over 90 % of BALANCED, and `bench/baseline.json` is still the
old one: regenerate it on an idle machine before quoting fresh absolutes.

**Landed: the constant factors.** `PointInterner` keys its cells with nested integer maps
instead of template strings, and `chainLoops` computes each edge's undirected key once instead
of on every sort comparison; the algorithm, iteration order and `pointKey` strings are
unchanged and the output byte-identical (`test/interner-oracle.test.ts`, the joinery oracles,
every golden). Measured back to back in one session on a loaded machine (not re-run here):
`toScene` about 0.55–0.75× on BALANCED and OPENING_HEAVY, `joinWalls` alone about 0.85–0.95×.

**That profile no longer holds; re-measured 2026-10-03 before choosing what to change.** The
earlier table (split 61.5 ms, about 45 % of the pass) predates the constant factors above. On the
same OPENING_HEAVY input, timed as `joinWalls` alone (inputs built once, compiled JS, temporary
phase instrumentation since reverted), the split was about **21–27 %** of the pass, and grouping
plus chaining together were larger:

| OPENING_HEAVY, ms per call | split | group | index | classify | chain |
|---|---|---|---|---|---|
| before | 7.9 | 7.7 | 1.5 | 8.8 | 11.4 |
| after (landed below) | 8.7 | 2.4 | 1.6 | 7.7 | 4.3 |

Phase attribution in a garbage-collected run is fuzzy: a collection is billed to whichever phase
triggers it, which is why `split` reads slightly higher "after" here. With a forced collection
before each call (all absolutes inflate), split read 14.2–16.3 ms before and 9.6–12.2 after.
Compare shapes, not single cells.

**The split's pair scan before RM7.1** (OPENING_HEAVY, per call). Of 4,000 edges the grid
paired 7,600 candidates, all with overlapping boxes. All 7,600 pairs were axis-aligned
(6,400 vertical x horizontal, 1,200 collinear). The split made 8,800 interner lookups.
RM7.1 removed all 8,800 on this input and kept the same pairs.

**Landed 2026-10-03: the second round** (`src/geometry/joinery.ts`). Same algorithm, same
iteration order, same emitted floats. Proven by `test/joinery-split-oracle.test.ts`, which keeps
each replaced form verbatim, runs old against new over every example storey and generated wall
sets, and compares with `Object.is`, so −0 and one ulp both count. Each of its blocks was shown
to fail on a planted defect, and counts the inputs that reached the new path. Also checked
outside the suite: main's and this `joinWalls` were bit-identical on all 320 calls `compile()`
makes over 107 corpus sources (plan view and every `--view`), and on 3,000 generated inputs; a
planted one-ulp change was caught in 189 of the 320.

- *Per-call point-key memo.* `pointKey` was rebuilt for the same interned vertex by grouping,
  chaining, rotation and the final sort; a `Map<Point, string>` owned by the call returns the
  same string, already hashed.
- *Lines grouped through nested maps.* `L|k1|k2` equality is exactly `(k1, k2)` equality, since
  a point key holds one `|`, so the concatenated key is never built. Arcs keep the full key.
  `[k1, k2].sort()` became one comparison (`<` is the code-unit order `sort()` uses).
- *An unread field removed.* Each group carried a `coincident` set (and called `sameDirection`
  to fill it) that nothing ever read; classification probes both sides instead.
- *Probe allocations.* A probe asked `queryBox` for the cuts, which builds a `Set` and an array
  only to deduplicate; whether ANY cut contains the probe is all that is asked, so it walks the
  cells directly. `contextAt`'s per-group `Set` became a stamp array keyed by wall-index slot.
- *The fill that IS the outline.* When every side of every edge reads the same for "owned by g"
  as for "owned", the fill would rebuild the outline's edges one for one and chain them again;
  it takes the outline's loops in fresh arrays instead. That is every single-material plan,
  OPENING_HEAVY and BALANCED included. Multi-material plans keep the general pass.
- *The axis-aligned split shortcut.* A vertical x horizontal pair returns `(v.x, h.y)` before
  `parallel`. Exact because `parallel` is always false for such a pair and `meetLines` already
  returned that point with no arithmetic; all it saves is `parallel`'s two square roots. It is
  worth **2–6 % of the split, about 1 % of the pass** (final code with and without it, six
  rounds, one of which went the other way). That is small but real and exact. The item's
  premise that this pair needed a "general line–line solve" was already untrue.

Measured back to back in one session on a cloud VM (`origin/main` d4a9a3f against this change,
interleaved): `joinWalls` alone **0.58–0.71×** on OPENING_HEAVY (six rounds, median about 0.65)
and 0.65–0.70× on BALANCED; `npx tsx bench/run.ts --json` `toScene` **0.70–0.73×** on
OPENING_HEAVY and 0.70–0.78× on BALANCED (three rounds); real plans `museum` 0.64–0.77× and
`library` (multi-material, so no fill reuse) 0.75–0.90×. Ratios only: `bench/baseline.json` was
not regenerated and must be on an idle machine.

**Tried and rejected, with the evidence:**

- *A sweep line instead of the grid pair scan.* The grid's candidates already ARE the
  box-overlap pairs (7,600 of 7,600 overlap), so a sweep cannot cut the pair count, only the
  index build (about 1.6 ms). A one-dimensional sweep would test every pair that overlaps on its
  axis: **348,000** along x and **234,000** along y on OPENING_HEAVY (BALANCED: 167,010 and
  107,950 against 4,800). That is 30–46× the pair work to save the build. Not built. Only a
  two-dimensional structure could compete, and the grid is one.
- *An explicit comparator for the chainer's `startKeys` sort.* The default `sort()` was a
  visible line in the profile (about 6 %), but an explicit code-unit comparator measured the same:
  the cost is the comparisons, not the comparator. Not landed.

**Earlier trials on card RM7.1 (2026-12-25).**
Same cloud-VM method (an unminified bundle of `src/`, `toScene` on the `bench` OPENING_HEAVY and
BALANCED plans, interleaved runs, ratios only; the machine was also running other work).
`toScene` was about 37–39 ms median on OPENING_HEAVY on this machine; the 116.3 ms this entry
opened with was measured on another, so the two are not compared here. Self time: garbage collection about 24 %, `PointInterner.get` about 12 % (22,600 calls per
`toScene`, of which 12,800 ask for coordinates already asked for), then `splitAll`, the grid
index and `chainLoops` at 3–6 % each.

- *An exact-coordinate memo in front of `PointInterner.get`.* It is exact: for one pair of
  coordinates the answer never changes later, because any point registered afterwards has a later
  ordinal than the one first returned. It measured 0.92–0.99x on OPENING_HEAVY and 0.96x on
  BALANCED `toScene` (medians, three interleaved rounds), with a second map entry per coordinate.
  This fell within the run-to-run spread. We dropped the extra map.
- *Skipping `Math.hypot` when the candidate's coordinates equal the query's.* Exact, and no
  measurable change: the lookups cost, not the distance.
- *Fewer young-generation collections* (a larger semi-space, as a probe only): the minimum moved
  by under 5 %, so allocation is not a lever of the size the 24 % suggests.

**Landed on RM7.1 (#2467).** An earlier trial skipped a second lookup only for collinear
pairs and saved 4–5 % of the split. The join now reuses a registered endpoint at **any**
crossing with exactly the same x and y. An earlier point within the fuse radius would have
absorbed that endpoint when it was registered. A later point cannot outrank it. Even a small
difference still requires a search, since a different point may win there. This matters for
retraced faces whose corners can be less than 0.01 mm apart.

Consecutive edges of a band or cut also reuse the answer for a shared input point, including
at the seam. The check requires the same object. A null edge breaks the run, and an open
loop keeps its own last endpoint. On OPENING_HEAVY this took input lookups from 8,000 to
4,000 and crossing lookups from 8,800 to zero. That leaves 4,000 of 16,800 lookups inside
the join, with the same SVG bytes.

**The 3× target remains unmet.** Median speedups for `joinWalls` alone (old time divided
by new, 60 interleaved calls per build) were **1.05×** on OPENING_HEAVY, **1.18×** on
BALANCED, **1.09×** on `museum` and **1.02×** on `library`. All four were within the
local run-to-run spread. The ranges of the five 12-call block medians overlapped for each
plan. At the drawing limit, a single compile with 705 identical window cuts fell from
1,188 to 545 ms. Both builds refused cut 706.

In the new OPENING_HEAVY profile, `joinWalls` took 34.2 % of CPU samples across the
whole uncached compile, down from 38.7 %. Classifying edges still took 13.5 % of the
compile, splitting 6.6 %, chaining 3.9 % and grouping 2.5 %. Classification is now the
largest part of the join.

**The constraint, and it is the whole point of the item.** Any fix must stay **INSIDE the one
algorithm**. Legitimate directions: an exact axis-aligned shortcut within the split phase,
fewer allocations per group, a cheaper `undirectedKey` (all three landed above); a sweep line
was measured and rejected above. **Never a second
pipeline** — a rectilinear fast path would reintroduce exactly the three-paths structure ADR 0018
removed, and the four defects that came with it. That the joinery's rectilinear outline is
vertex-identical to the old rectangle boolean's (reversed and rotated) makes the shortcut *look*
free; it is not, because the fills and the opening cuts would have to agree too, and then there are
two implementations of the ownership rule to keep in step.

**Two approaches already shown NOT to apply** — do not re-try them without new evidence:

- *Classify per HATCH GROUP so each call sees a fraction of the plan* (proposed in the Stage-A
  notes). The ownership rule is **cross-group by design**: "an edge is on group `g`'s fill iff
  exactly one side is owned by `g`" is what makes two materials tile without a doubled boundary.
  Splitting the call breaks the decision the fills depend on — and `OPENING_HEAVY` is single-material
  anyway, so it would not have helped the worst case.
- *Stop rebuilding the spatial indices per call.* There is exactly **one `joinWalls` call per plan**;
  there is nothing to reuse across.

**Gate for any attempt:** the output must not move by one byte. `test/joinery-oracle.test.ts`,
`test/joinery-pipeline.test.ts` and the whole golden set are the proof, and a re-bless is a red
flag, not a step.

### NS · Not scheduled — recorded so they are not lost — `note`

- **P2-5** measured-vs-drawn edge separation ·
  **P2-6** multi-flight stairs — each needs its own design pass.
- **Deferred from the axonometric view (P3-3, shipped)**, by name: the roof (there is no pitch
  datum, only an eaves outline — approximating one is the move `roof` itself refuses), furniture,
  ground, fences, stairs and every annotation layer; and the painter's algorithm has no answer for
  two interpenetrating solids.
- **The rest of P3** (IFC4 export, occupancy-grid export, `arch vary`, `--why`, anchor-relative
  coordinates) — each is a project, not a task. **P3-2's prerequisite is DONE**: element heights and
  opening sill/head heights landed as the v1.35 vertical
  datum layer (`src/datum.ts`, branch `feat/height-datum`) — `RWall.height`, `sill`/`head` on every
  resolved opening, `ResolvedPlan.storeyHeight`/`elevation`, and `Opening.kind`/`sill`/`head` on the
  list a wall keeps of what is cut into it, which is what a 2.5D slice at a sensor height reads.
  **P3-2 itself stays open.** The datum now has ONE consumer — the axonometric — and what building
  it discovered is worth carrying: nothing was missing for a 2.5D slice, but a **slab thickness**
  still does not exist (v1's storey height is floor-to-floor and a wall runs the full storey), so
  a consumer that must separate structural depth from clear height has to add it.
- **P3-7 arbitrary rotation** is deliberately NOT built; the trade-off is recorded in the archived
  competitor-borrowing roadmap.
  Any future design must first answer what the handed rules (`hinge left`,
  `against wall … side left`, `anchor top-left`, `right-of`) mean at non-axis angles, plus grid snap
  and `fmt()` stability.
  **Evidence (2026-12-04):** a reader asked whether an auditorium with concentric seat rows can be drawn ([Show HN](https://news.ycombinator.com/item?id=50747095)). Curved walls and arc rooms exist, but a piece turns only by quarter turns and the expression language has no `sin`/`cos`, so seats cannot face the centre of an arc.

### SET · Settled — never re-propose — `note`

`T3` (the diagnostic-loop live experiment) has **one owner-ratified run** (ratified 2026-11-15; ran 2026-11-15; record: eval/live-runs/2026-11-t3-result.md) and no other; `T6` (area-syntax sugar) is
**parked** behind the frozen G2 reversal triggers. See `docs/agents/iron-laws.md` before touching
either.
