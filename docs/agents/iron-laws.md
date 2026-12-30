# Standing decisions & iron laws (never re-litigate)

Owner decisions and laws no test fully states (the hard rules are `AGENTS.md`'s). Do not contradict them
or re-open them outside this process: a change is proposed in a PR, recorded with its reverse-if in the
owning programme's README § 3, marked *awaiting ratification* until the owner ratifies it in words, and
listed in the stage report (`docs/plans/plan-soundness/README.md` D18).

## Eval & dataset

- **T3 (the diagnostic-loop live experiment) had one owner-ratified run, now spent; its record is
  `eval/live-runs/2026-11-t3-result.md`.** The owner ratified in words "同意开启 T3，仅此一次，按上面的边界执行"
  (open T3, this once only, within the bounds below). That superseded the earlier permanent decline for
  exactly one live run of `eval/l2-run.ts`. Its bounds:
  - one run only, on `claude-sonnet-5-5` and `claude-haiku-5-5` (provider `anthropic`, run locally;
    the harness refuses any other provider or model); `eval-l2.yml` is never dispatched;
  - the analysis and decision rule were pre-registered in `eval/live-runs/2026-11-t3-preregistration.md`;
  - the result is published in `eval/live-runs/` whatever it shows;
  - the dataset gains no multi-turn model-repair trajectories;
  - no loop-gain claim and no claim of its absence beyond the published record (`AGENTS.md`);
  - unchanged: the eval corpus is a public fixture, never held-out; the dataset canary is never
    regenerated; the seed-`20260712` dataset bytes stay untouched.

  Outside that one run nothing reopens. Never re-propose a second T3 run, a re-run or another model.
  L3–L5 stay unbuilt permanently, and the intent channel's adjacency/reachability assertions stay
  advisory (`gate: false`) permanently: the T4 gating-promotion hook stays closed. Never re-propose
  either. `eval/l2*.ts` is reference only.
- **T6 (area-syntax sugar) is parked**: no `area` token and no `m2` unit suffix unless one of the
  frozen G2 reversal triggers fires (archived as `research/2026-07-g2-verdict.md` in the
  archlang-lab plans/archlang-dev-history/docs-archive). Area ships only as an intent-channel assertion.
- **Dataset contamination** (`test/dataset.test.ts`): no number on the eval corpus is called
  held-out; `dataset/` imports only `../src/index.js`, never `eval/`; rows are deduplicated against
  that corpus by text and `describe()`; `repair`-split sources stay fully literal.
- **Judge comparability**: never compare eval rates across a `JUDGE_VERSION`/`SYNONYMS_VERSION`
  change. Regenerate `eval/judge-fixture.json` only for an approved bump, never to green a suite.
  A lint PR whose new rule fires on an eval golden bumps only its `lintWarnings` count, with a per-row
  reason in the PR body. A
  judgment field moves only under a ratified decision named in the row's fixture `notes` (D25: three
  goldens recorded as failing). The offline
  `eval:ci` gate compares every golden with the fixture, never requires all to pass, and prints how
  many are recorded as failing (`fixtureVerdict`, `eval/run.ts`).
- **`eval/rubric.md` is frozen.** The fidelity run's and the dataset config's bounds are owner rulings in
  `docs/plans/product-roadmap/rulings.md`; CI runs `eval:ci`.
- **Uploads to the HF dataset repo `ChanMeng666/archlang-repair-trajectories` are the agent's** (owner,
  in words): it uploads with the owner's logged-in `hf` CLI and verifies by SHA-256 (a mismatch stops
  and is reported), stopping for a login, 2FA, token or any other owner-only step, which it guides
  the owner through. Unchanged: replacing a published data file (a regeneration, new rows) needs an
  owner ruling first (RM-D47), the seed-`20260712` bytes stay as published, and no token in the repo or chat.

## Releases

- **OIDC**: an auth failure means redo the npmjs trusted-publisher registration; publisher management
  is human only. `repository.url`'s owner must be `ChanMeng666` byte-for-byte or provenance fails with
  E422. Recipe: `docs/npm-oidc-publishing-playbook.md`.
- **A `packages/mcp` change — even prose — publishes only with a version bump** in
  `packages/mcp/package.json` AND both `server.json` `version` fields; `release.yml` skips a version
  already on npm.
- **No core reaches npm without the whole suite green on that commit.** A publish by hand runs it in
  `prepublishOnly`; never narrow that. `release.yml` publishes with `--ignore-scripts` (owner,
  RM-D386) because `scripts/release-guard.sh` has already refused a commit whose CI did not run every
  leg green, and it runs `test:dist` on the build it ships. A test that reads the build joins
  `test:dist` (`test/release-workflow.test.ts`). Never drop the guard and keep the flag.
- **The GitHub Release body is sliced from `CHANGELOG.md`** by `scripts/changelog-section.mjs`
  (`## [<version>]` to the next `## `). `[Unreleased]` stays on top.

## Brand & hosting

- **Brand**: every variant of the logo master is a fill-swap only. The brand token block is duplicated
  byte-identically in both sites (`test/site-lockstep.test.ts`). Light-only: ADR 0014.
- **Hosting is Cloudflare Workers static assets** (ADR 0019, `docs/hosting-and-domains.md`): docs at
  `archlang.uk`, playground at `playground.archlang.uk`. The Worker and workspace names
  `archlang-docs`/`archlang-playground` are not URLs — never rename them. The DNS records are
  proxied (a Workers custom domain must be). Bot Fight Mode, Email Obfuscation, Rocket Loader and
  Browser Integrity Check stay OFF, or the smoke test and the nightly byte-equality probe break.
  *Ratified by the owner in words:* the docs Worker may have a script only to prevent caching
  missing scripts (RM-D413). The playground has a script
  that runs only for the paths its `assets.run_worker_first` array lists (`/s/*`, `/api/*`: short
  links, ADR 0034); every static path behaves byte for byte as it did with no script, except that a
  missing `/assets/` file's 404 is `no-store` (RM-D403).
  For docs, the coordinator chose asset-first routing with navigations left to the asset layer
  (#2287). The fallback sets `Cache-Control: no-store` only on GET/HEAD 404s under `/assets/`
  ending in `.js`.
- **`archlang-mcp` (`packages/mcp-worker`, ADR 0026) is the third Worker and the only ArchLang one
  that is all script** (an unrelated scripted Worker on the account shares the Workers Paid caps): its
  own deploy job, served at `mcp.archlang.uk`; DNS and the Workers plan are owner-only. A site never
  gains a `main` to share its work.
- **The hosted MCP spend bound is three things**: `limits.cpu_ms`, the account's billing alerts (they
  email the owner and stop nothing), and the dashboard's zone WAF rule `mcp abuse guard` (100 requests
  per 10 s per IP on `mcp.archlang.uk`). The Worker's rate-limit bindings are best-effort, not part of it.

## Language & geometry

- **The modelling range is 2^25 mm** (ADR 0022): never widen it to suit an input.
- **Ring work is charged** (`polygonSelfIntersects`, `polygonsOverlap`), after a 376 s measurement.
  The label-placement residual stays kept.
- **No structural attribute on walls and no load-bearing check** (D25), with two exceptions the owner
  approved in person, both annotation-only. (1) A `load_bearing` marker on a wall: it affects only how
  the wall is drawn, the legend and, optionally, a separate DXF layer. (2) `wall … retaining left|right`
  (RM-D205), side required: it marks only the site fact that earth lies on that side. Its only effects
  are `describe()` echoing the written side, a soil band on that side (SVG, DXF, PDF) and a parse
  diagnostic for a malformed or misplaced marker; no lint reads it, and no importer writes it. The
  compiler infers nothing from either and claims nothing about structure.
  Docs and any output wording say it is an annotation, not a structural or retaining-capacity
  verification. `shear` and `fire-rated` stay out. Cross-storey wall checks go through
  `keep stacked`, geometry only.
- **Not built yet, and open on their merit**: names for a polygon's notch edges, winders, `shape`
  shortcuts, an `entry` clause, `locale`. A German profile waits until its rules are read from the
  source.
- **A `lint()` diagnostic's `message` names things the way a person would** (rooms by label, doors
  by the rooms they join, walls by kind and the line they run on) and never quotes an element id;
  ids live only in `hint` (a consumer may show `message` to someone who never sees the source). A room with no label is named by its use or its place
  (`src/naming.ts`, shared by `lint()`, `taste()` and the `W_ROOM_OVERLAP` compile warning).
  Held by `test/lint-messages-id-free.test.ts` and `test/lint-fix-texts.test.ts`.
- **Circulation**: furniture within R + δ of a doorway's face reads the room `blocked` (no one can
  stand in the doorway). There is no far-seed stamp: routes start and rooms are reached on the
  room's floor, and a door's width lives only on the cells its carve opened.
- **The `spec.llm.md` size cap is raised only after provable duplication is trimmed**; the rules are
  in `test/llm-spec-drift.test.ts`.
- **ArchLang is plan-first: it draws 2D plans only** (ADR 0021). The axonometric view (`src/view/`,
  `--view`) is deprecated: fix nothing in it, promote it nowhere. It is deleted at the next major
  together with `while`/reassignment, and that deletion is already prepared (`docs/backlog.md`) —
  rebase it, don't redo it. Heights are data. RM-D188 permits two explicit selections. A floor plan
  may label and draw boundaries between chosen clear-height bands from that storey's finished floor
  and ceiling. A selected room schedule may print band areas and a named profile's counted area.
  Both are off by default, preserving the existing bytes. With either option on, only the selected
  contours, their labels and the selected schedule cells may change. Everything else stays
  byte-identical. Drawing options never change analytical facts. Sections, elevations, roof views and 3D meshes stay downstream.
  The contours are `overlays: ["headroom"]`, which also draws the ridge of a `roof … ridge x|y` on
  `A-ROOF` (owner, #1734 point 1), and no other roof line. RM-D241: with it on the drawn content is identical; only
  container bookkeeping may move (DXF handles, `$HANDSEED`, table counts; PDF font subset, glyph ids,
  `/W`, ToUnicode, offsets), kept small: its DXF handles follow every other, its PDF operators come
  last. RM-D242: on, a room the measurement leaves out warns (`W_HEADROOM_NOT_DRAWN`). Held by
  `test/headroom-drawing.test.ts`. The schedule cells are a separate WoFlV table, `overlays: ["woflv"]`,
  at the end of the table row (RM-D250, coordinator, delegated by the owner). RM-D251 (owner): with it
  on only that table, the page size (viewBox/width/height), the background rect and the page-anchored
  area-basis footer may change; everything else stays byte-identical, and off everything is. RM-D241's
  bookkeeping applies as for the headroom lines. Held by `test/woflv-table.test.ts`.
  RM-D397 (owner) adds one named exception, not an option but a clause: a `door garage` that writes `lift` draws its
  open panel as deep as its `head` says. That one rectangle only, no height printed, and a plan without the clause
  is byte-identical (`test/door-lift-byte-identity.test.ts`).
- **Generators**: derive templates from `KEYWORDS`/`RULES`/`buildManifest()`, and give each generator a
  guard that fails when a source-of-truth entry has no rendering.
- **The byte-identity law's proof** is a SHA-256 sweep whose payload is SVG + `describe()` + `lint()`
  (add `compile().diagnostics` when the resolver is reachable), the baseline taken with the test's own
  digest body. A moved golden is a finding to explain first.
- **Drafting-layer lint rules** (ADR 0032; owner decision taken by delegation,
  `docs/plans/plan-soundness/README.md` § 3): `W_ANNOTATION_OVERLAP` and `W_TITLE_OVERFLOW`
  (`src/lint/rules/annotations.ts`) read the drawn sheet, because the defect they report (text printed
  over a symbol, a wall, a door swing or a label, or off its room; a title value wider than its row)
  exists only there: they build the storey's Scene and read where labels and `dims auto` numbers
  landed. So a renderer change that moves a label, a `dims auto` number, a symbol's drawn shape or the
  title block can move them. A PR that does so lists each corpus plan whose drafting-layer lint moved,
  says whether the plan or the renderer was wrong, and proves nothing else moved (the swap-back law in
  `test/byte-identity-baseline.ts`'s header). Every other rule still reads only the plan's facts.
  Drafting-layer codes are also excepted from `finish`'s never-worse law (`NOT_GATED_DRAFTING`, read
  from `LINT_CODE_LAYERS`; ADR 0024 §6, ADR 0025 §7). Two validity warnings may increase only when
  `finish` names the exact code in `unresolved` for the affected room on the same storey.
  RM-D150 covers `W_HOB_NO_LANDING` when none of the kitchen layouts tried lands the hob
  (`NAMED_NOT_GATED`, `src/furnish.ts`). RM-D455 (owner approval, 2026-12-27) lets
  `finish` keep a bed with its head against a window and report `W_BED_HEAD_AT_WINDOW`.
  RM-D455 covers no other code or furniture. All other diagnostic and furniture-conflict
  checks remain in force (ADR 0024 §6 and ADR 0025 §7).
- **The sheet-fit verdicts are excepted the same way** (owner ruling SR-D10; `planTableRows`,
  `src/sheet-tables.ts`): a drawing change that changes what the sheet draws (a table's or the legend's rows) may move `describe().sheet`'s
  `fits`, `drawing_fits` and `scale_denominator` when `scale_auto` is true (and so the top-level
  `scale`), and `W_SCALE_OVERFLOW` / `W_DRAWING_OVERFLOW`. `scale_auto` itself, `paper`, `orientation`
  and every other `sheet` field may not move, nor any other `compile().diagnostics` code: if an auto
  scale flips and another diagnostic moves, that needs its own ruling. The PR lists each corpus plan
  whose verdict moved and why. A PR that moves any other `describe()` field (rooms, areas, doors, every
  model fact) or a non-drafting lint rule under this clause is wrong.
- **A derived position comes from the shape**: a defect class `archlang lint` cannot see. The grep that
  finds a new instance: `room\.size`/`r\.size\.w` without a nearby `r.poly` branch. Fix locally: probe
  the floor along the wall normal (`openingSides`), or use `polygonLabelPoint`.
  Drawings count floor on each side at the usual distance or 1 mm past a thick face.
  For door swings a decisive near reading takes precedence. Never build the wall joinery to answer a `describe()` question.

## Owner policies

- **The playground embed ceiling** (delegated ruling RM-D57; its re-take rule owner-ratified):
  `embedPathBudget` in `playground/e2e/startup-chunks.baseline.json` is not raised. A PR that touches
  the compiler path states the embed path's before and after gzip bytes. A raise
  outside the rule below is the owner's (`REVIEW.md`: a relaxed cap). **Ratified by the owner in
  words** ("我授权你自动实施合并"): a raise merges on the coordinator's judgement after a fresh-context
  review when it is its own re-take PR, for a card that needs the bytes and has shown no cheaper cut,
  by the file's own rule (the measured path × 1.025, rounded up to a thousand, leaving headroom below
  glTF-Transform's ~19,900 B), with the numbers in `embedPathBudgetWhy`; the headroom rule alone
  limits little, so the real controls are that precondition and the separate PR. It covers
  `embedPathBudget` only.
- **Playground path budgets** (delegated ruling RM-D165, ratified by the owner):
  `compilerPathBudget` and `firstUsePathBudget` follow the embed re-take rule above: own PR,
  fresh-context review, a card that needs the bytes, no cheaper cut, no heavyweight marker in the
  walked path, numbers in `…Why`; the review must also attribute the growth since the last re-take from
  the before/after path bytes the cards' PRs stated; the unstated remainder is hunted, not re-taken. A re-take above 372,900 B
  (compiler) or 490,600 B (first use), 110 % of the values RM-D165 found, goes back to the owner. Not
  `viewBudget`, `growthBudget`, `gzip`, `compilerGzip`; `embedPathBudget` keeps its own rule.
- **Size budgets re-taken DOWN** (owner, in words: "我同意授权"): after a measured cut, the
  coordinator lowers `compilerPathBudget`, `embedPathBudget` or `firstUsePathBudget` in
  `playground/e2e/startup-chunks.baseline.json` by their own rule (measured path × 1.025, rounded up to
  a thousand) without asking, with the numbers in the budget's `…Why` field and the PR. It does not
  cover `viewBudget`, `growthBudget` (a delta) or the `gzip` baselines. A raise of any budget, or a
  re-take not by that rule, stays the owner's (the embed and path-budget exceptions above aside).
- **High-tier merges** (owner, in words): the coordinator judges whether a high-tier PR (workflows,
  root config, hooks, owner rules, policy files) can merge and merges it after a fresh-context review
  and green CI, without asking per PR. Still owner-only: `eval:live`,
  `eval:fidelity-live` and `dataset:model-authoring -- submit`, the npmjs account, anything that
  spends money. An executor never merges its own PR.
- **Merging a PR**: the agent merges by risk tier without asking (`docs/agents/commands.md` § Merging a
  PR), never a red gate or an unread diff. Dependabot patch/minor bumps merge the same way on
  green CI, with no `@dependabot rebase`: Dependabot's rebasing is off, and the train or a sync brings in
  the newest `main`. A major bump waits for the owner.
- **The release chain** (version-bump PR, tag, `release.yml`, proofs, hand publishes, listings) runs
  end to end by the coordinator on the owner's standing yes (RM-D470): it picks the moment and asks
  nobody. It does not allow a loosened check, a raised budget, a major version or a new package's first
  publish; the ruling has the whole list and how the yes ends. The owner is needed only for OTP/2FA, logins,
  account/token/secret creation, acceptance of terms and attestations, and native file pickers.
  *Ratified by the owner in words:* "以后发版不要再问我要同意，我授权一直同意"
- **Listings**: an agent may drive a submission form or a publish step through the owner's logged-in
  browser or CLI when the owner has asked for that listing; the final submit of anything that
  accepts terms, and Cloudflare dashboard edits, are the owner's (`docs/seo.md` section 8).
- **The full test suite runs on GitHub CI, never on the owner's machine** (owner). A CI red is read
  from CI's log, not reproduced by a local full run.
- **Distribution first**: ArchLang is for distribution and credibility; revenue is secondary.
- **ArchCanvas moves its core only on purpose** (the owner): the versions it depends on are in its own
  `package.json`. Its prompts inject `spec.llm.md` verbatim, so a core bump changes what the model
  writes, and only a paid run can price that. A new language form is not a reason to bump it.
