# Standing decisions & iron laws (never re-litigate)

Owner decisions and laws that no test fully states. Do not contradict them or re-open them outside
the process below. A change to one is proposed in a PR, recorded as a decision with its reverse-if in the owning
programme's README §3, marked *awaiting ratification* until the owner ratifies it in words, and
listed in the stage report (`docs/plans/plan-soundness/README.md` D18).

## Eval & dataset

- **T3 (the diagnostic-loop live experiment) has one owner-ratified run, ratified 2026-11-15; it ran
  2026-11-15 and its record is `eval/live-runs/2026-11-t3-result.md`.** The owner ratified in words "同意开启 T3，仅此一次，按上面的边界执行" (open T3,
  this once only, within the bounds below; product-roadmap RM-D45). That supersedes the 2026-07-12
  permanent decline for exactly one live run of `eval/l2-run.ts`, billed to an Anthropic
  promotional credit. Its bounds:
  - one run only, on `claude-sonnet-5-5` and `claude-haiku-5-5` (provider `anthropic`, run
    locally; the harness refuses any other provider or model); `eval-l2.yml` is never dispatched;
  - the analysis and the decision rule was pre-registered before the run, in
    `eval/live-runs/2026-11-t3-preregistration.md`;
  - the result is published in `eval/live-runs/` whatever it shows;
  - no loop-gain claim and no claim of its absence beyond the published record. The published record
    is the only statement of the result; any other claim, either way, needs an owner decision;
  - the dataset gains no multi-turn model-repair trajectories;
  - unchanged: the eval corpus is a public fixture, never held-out; the dataset canary is never
    regenerated; the seed-`20260712` dataset bytes stay untouched.

  Outside that one run nothing reopens. Never re-propose a second T3 run, a re-run or another
  model. L3–L5 stay unbuilt permanently, and the intent channel's adjacency/reachability
  assertions stay advisory (`gate: false`) permanently: the T4 gating-promotion hook stays closed.
  Never re-propose either. `eval/l2*.ts` is reference only outside that run.
- **T6 (area-syntax sugar) is parked**: no `area` token and no `m2` unit suffix unless one of the
  frozen G2 reversal triggers fires (archived as `research/2026-07-g2-verdict.md` in the
  archcanvas-growth docs archive). Area ships only as an intent-channel assertion.
- **Dataset contamination** (`test/dataset.test.ts`; the public-fixture and canary rules are in
  AGENTS.md § Hard rules): no number on the eval corpus is called held-out; `dataset/` imports only
  `../src/index.js`, never `eval/`; rows are deduplicated against that corpus by text and `describe()`;
  `repair`-split sources stay fully literal.
- **Judge comparability**: never compare eval rates across a `JUDGE_VERSION`/`SYNONYMS_VERSION`
  change. Regenerate `eval/judge-fixture.json` only for an approved bump, never to green a suite.
  Its `lintWarnings` counts are a side count, not a judgment: a lint PR whose new rule fires on an
  eval golden bumps that count with a per-row reason in the PR body and touches no field other than
  `lintWarnings` (plan-soundness D19, ratified 2026-10-27). A judgment field moves only under a
  ratified D-entry named in the row's fixture `notes` (D25: three goldens recorded as failing), and
  the offline `eval:ci` gate compares every golden with the fixture, never requires all to pass, and
  prints how many are recorded as failing (`fixtureVerdict`, `eval/run.ts`; D25's gate bullet,
  ratified 2026-10-27).
- **`eval/rubric.md` is frozen.** `eval:live`, `eval:fidelity-live` and `dataset:model-authoring -- submit`
  are paid and owner-only (hard rule: AGENTS.md § Hard rules; the fidelity run's bounds are
  product-roadmap RM-D46, the dataset config's RM-D47); CI runs `eval:ci`.
- **Uploads to the HF dataset repo `ChanMeng666/archlang-repair-trajectories` are the agent's (owner,
  2026-11-16, in words; product-roadmap RM-D55):** the agent uploads with the owner's logged-in `hf`
  CLI and verifies by SHA-256 (a mismatch stops and is reported), stopping for a login, 2FA, token or
  any other owner-only step, which it guides the owner through. Unchanged: replacing a published data
  file (a regeneration, new rows) needs an owner ruling first (RM-D47), the seed-`20260712` bytes stay
  as published, and no token in the repo or chat.

## Releases

- **Tokenless OIDC trusted publishing only** (hard rule: AGENTS.md § Hard rules). An auth failure means redo the npmjs
  trusted-publisher registration; publisher management is human only. `repository.url`'s owner must be
  `ChanMeng666` byte-for-byte or provenance fails with E422. Recipe: `docs/npm-oidc-publishing-playbook.md`.
- **A `packages/mcp` change — even prose — publishes only with a version bump** in
  `packages/mcp/package.json` AND both `server.json` `version` fields; `release.yml` skips a version
  already on npm.
- **`prepublishOnly` runs the whole monorepo suite**, including the VS Code bundle test, so
  `release.yml` builds that bundle before publishing. Never "fix" that by narrowing the gate.
- **The GitHub Release body is sliced from `CHANGELOG.md`** by `scripts/changelog-section.mjs`
  (`## [<version>]` to the next `## `). `[Unreleased]` stays on top.

## Brand & hosting

- **Brand assets are byte-sacred** (hard rule: AGENTS.md § Hard rules). Every variant of the logo master is a fill-swap only.
  The brand token block is duplicated byte-identically in both sites (`test/site-lockstep.test.ts`).
- **Both sites are light-only** (hard rule: AGENTS.md § Hard rules; ADR 0014). No dark surface.
- **Hosting is Cloudflare Workers static assets** (ADR 0019, `docs/hosting-and-domains.md`): docs at
  `archlang.uk`, playground at `playground.archlang.uk`. The Worker and workspace names
  `archlang-docs`/`archlang-playground` are not URLs — never rename them. The DNS records are
  proxied (a Workers custom domain must be). Bot Fight Mode, Email Obfuscation, Rocket Loader and
  Browser Integrity Check stay OFF, or the smoke test and the nightly byte-equality probe break.
  *Ratified by the owner in words, 2026-11-05 (CR-D3):* the docs Worker has no `main` script. The playground's has one that runs only for the paths its
  `assets.run_worker_first` array lists (`/s/*`, `/api/*`: short links, ADR 0034, plan decision
  CR-D3); every static path behaves byte for byte as it did with no script.
- **`archlang-mcp` (`packages/mcp-worker`, ADR 0026) is the third Worker and the only ArchLang one
  that is all script** (the Cloudflare account also holds an unrelated scripted Worker, `sunostats`, which
  shares the Workers Paid caps): its own deploy job, served at `mcp.archlang.uk`; DNS and the
  Workers plan are owner-only. A site never gains a `main` to share its work.
- **The hosted MCP spend bound is three things**: `limits.cpu_ms`, the account's billing alerts
  (the USD 10 budget alert and a usage alert on Workers Standard Requests above 5,000,000, both
  verified in the dashboard 2026-11-17; they email the owner and stop nothing), and the zone WAF rule `mcp abuse guard` (100 requests per 10 s per IP to any path on `mcp.archlang.uk`). The
  Worker's own rate-limit bindings are best-effort and are not part of the bound. The rule lives in
  the Cloudflare dashboard, not in the repository.

## Language & geometry

- **The modelling range is 2^25 mm** (`MODEL_RANGE_MM`, `docs/adr/0022-exact-decisions-and-bounded-input.md`):
  past it an element is `E_OUT_OF_RANGE`. Do not widen it to suit an input.
- **Budgets are counts, never time** (hard rule: AGENTS.md § Hard rules: `compile()` is bounded). Never replace
  `E_STEP_LIMIT` or `E_DRAWING_LIMIT` with a wall-clock timeout.
- **Ring work is charged** (`polygonSelfIntersects`, `polygonsOverlap`): the owner reopened M.19 on a
  376 s measurement. The label-placement residual stays kept.
- **No structural attribute on walls and no load-bearing check** (D25), with one exception the owner
  approved in person: an annotation-only `load_bearing` marker on a wall. The marker affects only how
  the wall is drawn, the legend and, optionally, a separate DXF layer. The compiler infers nothing from
  it and claims nothing about structure. Docs and any output wording say it is an annotation, not a
  structural verification. `shear` and `fire-rated` stay out. Cross-storey wall checks go through
  `keep stacked`, geometry only.
- **Not built yet, and open on their merit** (D29): names for a polygon's notch edges, winders,
  `shape` shortcuts, an `entry` clause, `locale`. A German profile stays out until its rules are read from
  the source, as the other profiles were.
- **A `lint()` diagnostic's `message` names things the way a person would** (rooms by label, doors
  by the rooms they join, walls by kind and the line they run on) and never quotes an element id;
  ids live only in `hint`. A consumer may show `message` to someone who never sees the source,
  while an agent edits by the id in the hint. A room with no label is named by its use or its place
  (`src/naming.ts`, shared by `lint()`, `taste()` and the `W_ROOM_OVERLAP` compile warning).
  `test/lint-messages-id-free.test.ts` holds it over the whole corpus, the catalogue examples and a
  label-stripped twin of each; `test/lint-fix-texts.test.ts` holds the wording of the codes it covers.
- **Circulation**: furniture within R + δ of a doorway's face reads the room `blocked` (kept; no one can
  stand in the doorway). There is no far-seed stamp: routes start and rooms are reached on the
  room's floor, and a door's width lives only on the cells its carve opened.
- **The `spec.llm.md` size cap is raised only after provable duplication is trimmed**; the rules are
  in `test/llm-spec-drift.test.ts`.

- **ArchLang is plan-first: it draws 2D plans only** (ADR 0021,
  `docs/adr/0021-plan-first-view-deprecated.md`). The axonometric view (`src/view/`, `--view`) is
  deprecated: fix nothing in it, promote it nowhere. It is deleted at the next major together with
  `while`/reassignment, and that deletion is already prepared (see `docs/backlog.md`) — rebase it,
  don't redo it. Heights are data (`describe()`, Plan JSON, a future data export such as IFC), never
  a drawing.
- **A generator's template can go stale while `check:drift` is green** (hard rule: AGENTS.md § Hard rules). Derive from
  `KEYWORDS`/`RULES`/`buildManifest()`, and give each generator a guard that fails when a
  source-of-truth entry has no rendering.
- **Every new language form ships a byte-identity law** (hard rule: AGENTS.md § Hard rules). Prove it with a SHA-256 sweep whose payload is SVG
  + `describe()` + `lint()` (add `compile().diagnostics` when the resolver is reachable), taking the
  baseline with the test's own digest body. A moved golden is a finding to explain first.
- **A drawing change never moves `describe()`/`lint()` over the corpus, except drafting-layer lint rules,
  which read the sheet** (hard rule: AGENTS.md § Hard rules; ADR 0032; owner decision taken by delegation, `docs/plans/plan-soundness/README.md` § 3
  D17/D18). `W_ANNOTATION_OVERLAP` and `W_TITLE_OVERFLOW` (PS2.12,
  `src/lint/rules/annotations.ts`) read the drawn sheet, because the defect they report (text
  printed over a symbol, a wall, a door swing or a label, or off its room; a title value wider than
  its row) exists only there: they build
  the storey's Scene and read where labels and `dims auto` numbers landed. So a renderer change that
  moves a label, a `dims auto` number, a symbol's drawn shape or the title block can move them. A PR
  that does so lists each corpus plan whose drafting-layer lint moved, says whether the plan or the
  renderer was wrong, and proves nothing else moved (the swap-back law in
  `test/byte-identity-baseline.ts`'s header). Every other rule still reads only the plan's facts.
  Drafting-layer codes are also excepted from `finish`'s never-worse law (`NOT_GATED_DRAFTING`,
  read from `LINT_CODE_LAYERS`; ADR 0024 §6, ADR 0025 §7). One validity code is named instead
  (owner ruling RM-D150, 2026-12-08): `finish` may leave `W_HOB_NO_LANDING` only in a room whose
  `unresolved` note names it, after every layout it tries fails to land the hob (`NAMED_NOT_GATED`,
  `src/furnish.ts`; the 2026-12-08 amendments to ADR 0024 §6 and ADR 0025 §7).
  **The sheet-fit verdicts are excepted the same way** (owner ruling SR-D10, 2026-12-05): they
  measure what the sheet draws (`planTableRows`, `src/sheet-tables.ts`, reserves the margin tables'
  rows). So a drawing change that changes what the sheet draws (a table's or the legend's rows)
  may move `describe().sheet`'s `fits`, `drawing_fits` and `scale_denominator` when
  `scale_auto` is true (and so the top-level `scale`), and `W_SCALE_OVERFLOW` / `W_DRAWING_OVERFLOW`.
  `scale_auto` itself, `paper`, `orientation` and every other `sheet` field may not move, nor any other
  `compile().diagnostics` code: if an auto scale flips and another diagnostic moves, that needs its own ruling. Like the drafting-layer clause, the PR
  lists each corpus plan whose verdict moved and why. It covers those verdicts only: a PR that moves
  any other `describe()` field (rooms, areas, doors, every model fact) or a non-drafting lint rule
  under this clause is wrong.
- **A derived position comes from the shape** (hard rule: AGENTS.md § Hard rules). This is a defect
  class that `arch lint` cannot see. The grep that finds a new instance: `room\.size`/`r\.size\.w`
  without a nearby `r.poly` branch. Fix locally: probe one wall thickness off each face and ask
  which side has floor (`pointInRoomBox`/`pointInPolygon`), or use `polygonLabelPoint`. Never build
  the wall joinery to answer a `describe()` question.

## Owner policies

- **The playground embed ceiling (delegated ruling RM-D57, its re-take rule owner-ratified, 2026-11-17; product-roadmap README
  § 6.25):** `embedPathBudget` in `playground/e2e/startup-chunks.baseline.json` (351,000 B when ruled; re-taken DOWN to 310,000 B by
  EB.2, #947, by the baseline file's own × 1.025 rule) is not raised. A PR
  that touches the compiler path states the embed path's before and after gzip bytes. A raise outside the rule below is
  the owner's (`REVIEW.md`: a relaxed cap). **Ratified by the owner in words, 2026-11-17** ("我授权你自动
  实施合并"): a raise merges on the coordinator's judgement after a fresh-context review when it is its
  own re-take PR, for a card that
  needs the bytes and has shown no cheaper cut, by the file's own rule (the measured path × 1.025,
  rounded up to a thousand, leaving headroom below glTF-Transform's ~19,900 B), with the numbers in
  `embedPathBudgetWhy`; the headroom rule alone limits little, so the real controls are that
  precondition and the separate PR. It covers `embedPathBudget` only.
- **Size budgets re-taken DOWN (owner, 2026-11-22, in words: "我同意授权"; RM-D83, product-roadmap README
  § 6.36):** after a measured cut, the coordinator lowers `compilerPathBudget`, `embedPathBudget` or
  `firstUsePathBudget` in `playground/e2e/startup-chunks.baseline.json` by their own rule (measured path
  × 1.025, rounded up to a thousand) without asking, with the numbers in the budget's `…Why` field and the
  PR. It does not cover `viewBudget` (PS-D5's ceiling), `growthBudget` (a delta) or the `gzip` baselines.
  A raise of any budget, or a re-take not by that rule, stays the owner's (the embed exception above aside).
- **High-tier merges (owner, 2026-11-09, in words):** the coordinator judges whether a high-tier PR
  (workflows, root config, hooks, owner rules, policy files) can merge and merges it after a
  fresh-context review and green CI, without asking per PR. Still owner-only: the decision to release,
  `eval:live`, `eval:fidelity-live` and `dataset:model-authoring -- submit`, the npmjs account, anything that spends money. An executor never merges its own PR.

- **Merging a PR**: once CI is green and the diff has been read (a code change: adversarially
  reviewed), the agent merges without asking, pinned to the reviewed commit (procedure:
  `docs/agents/commands.md` § Merging a PR). It never merges a red gate or an unread diff.
  Dependabot patch/minor bumps merge under the same rule after `@dependabot rebase` onto a fresh
  `main` and green CI; a major bump waits for the owner.
  Committing and pushing still happen only when asked.
- **The release chain** (version-bump PR, tag, `release.yml`, proofs, hand publishes, listings) runs
  end to end by the agent once the owner has decided that release: no decision, no tag, and neither a
  schedule nor an earlier release's decision is one. The owner pauses it only for OTP/2FA, logins,
  account/token/secret creation, acceptance of terms and attestations, and native file pickers.
  *Ratified by the owner in words, 2026-11-11:* "发布的决定归所有者；决定之后，发布链含 tag 由代理执行。"
- **Listings**: an agent may drive a submission form or a publish step through the owner's logged-in
  browser or CLI when the owner has asked for that listing; the final submit of anything that
  accepts terms, and Cloudflare dashboard edits, are the owner's (`docs/seo.md` section 8).
- **The full test suite runs on GitHub CI, never on the owner's machine** (owner, 2026-11-04). The local
  gate is `check:quick` (AGENTS.md § How to work); then push and start the next item; the coordinator
  lands it, by train or a pinned direct merge, once it, or its train, is green and, if its tier needs it,
  `reviewed <sha>` (`docs/agents/commands.md` § Merging a PR; product-roadmap RM-D49). A CI red is read
  from CI's log, not reproduced by a local full run.
- **Distribution first**: ArchLang exists for distribution and credibility; revenue is secondary.
- **ArchCanvas moves its core only on purpose** (preview-and-remodel D47, amending D28; the owner,
  2026-11-16): its development restarted, and the versions it depends on are in its own `package.json`.
  Its prompts inject `spec.llm.md` verbatim, so a core bump changes what the model writes, and only a paid
  run can price that. A new language form is not a reason to bump it.
