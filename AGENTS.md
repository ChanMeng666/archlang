# AGENTS.md

ArchLang compiles declarative `.arch` to SVG floor plans; the root core (`@chanmeng666/archlang`)
also runs in browsers. Executor sessions run in the cloud: set up with `bash scripts/cloud-setup.sh`
(`npm ci`, build) before using the CLI (`npm run cli -- <command>`).

## How to work

- Prove a change through the CLI (`npm run cli -- compile|describe|lint --json`), not by eyeballing SVG.
- The session's gate is exactly `npm run check:quick` (+ `npm run docs:build` for docs), and executor
  briefs list only that. `check`, drift, `typecheck:all`, vitest runs, e2e and bench are CI's, and
  only CI green is merge evidence. Most sessions load no hook: keep `docs/agents/cloud.md` § Rules no
  hook enforces here yourself.
- Commit or push only when asked. Merge by risk tier; code PRs ride the merge train
  (`docs/agents/commands.md` § Merging a PR).

## Hard rules

- `compile()` is pure, sync, deterministic: no I/O, time, randomness or Node APIs in `src/` outside
  `src/cli.ts`+`src/cli/`; environment via the `World` seam; numbers via `src/num-format.ts`; never
  mutate the memoised parse-stage `PlanNode` (clone). Zero runtime deps.
- User-source errors are returned as a `Diagnostic` (byte `span` + catalogued `E_*`/`W_*`), never
  thrown.
- `compile()` is bounded: every input returns within the step budget and the drawing budget. Charge
  new evaluator work to the step meter before allocating (`MAX_EVAL_STEPS`, `E_STEP_LIMIT`,
  `src/expr.ts`); budgets are counts, never time. Every coordinate/length stays within
  `MODEL_RANGE_MM` (`src/num-format.ts`, `E_OUT_OF_RANGE`).
- New element = one `src/elements/` module registered in `defs.ts`, no switch; it declares
  `drawCost` (an upper bound on what it draws) and `bounds()`/`measures()` covering every coordinate
  and length it draws, so the budget and range checks see it (ADR 0022). New fixture category = a
  `FIXTURE_FAMILIES` row + a `CATALOG` entry; a drawn symbol ignores its `label`.
- Never hand-edit `dist/` or a generated file; run `gen:*`. Drift-green proves reproducibility, not
  correctness: derive generator templates from the source of truth, never retype.
- A derived position comes from the shape, never its bounding box or centroid.
- Every new language form ships a byte-identity law pinned by test (SHA-256 of SVG + `describe()` +
  `lint()` over the examples). Never bless a golden to green a suite.
- Heights draw only RM-D188 opt-in contours, the ridge, schedule cells and a `lift` door's panel; `--view` measures nothing
  (`describe`/`lint` never learn it). 3D lives only in `packages/archlang-3d`, never a core
  dependency (`.claude/rules/archlang-3d.md`).
- A drawing change never moves `describe()`/`lint()` over the corpus, except drafting-layer lint
  rules and sheet-fit verdicts, which read the sheet (ADR 0032; SR-D10; `docs/agents/iron-laws.md`);
  a glyph never gains handedness and a loss is allow-listed (`test/glyph-chirality.test.ts`).
- A clean auto-merge of a moved function another branch modified is not evidence: diff the moved
  body (`docs/agents/gotchas.md` § PRs & CI).
- Releases are tokenless OIDC (`v*` tag); never an npm token, never automate npmjs account/2FA.
  Site deployment follows green `main` push CI. Before a tag: follow `.claude/commands/release-check.md`.
- Eval: one T3 live run, spent (record and bounds: `docs/agents/iron-laws.md` § Eval & dataset);
  no loop-gain claim either way; its published record is the only statement of the result, any other
  claim needs an owner decision. `eval:live`, `eval:fidelity-live` and
  `dataset:model-authoring -- submit` are paid, owner-only; the eval corpus is a public fixture,
  never a holdout; dataset canary never regenerated.
- Sites are light-only. Keep `brand/archlang-logo-master.svg` byte-identical. For docs loading and
  first use, read `.claude/rules/sites.md`.
- The docs Worker runs only as an asset fallback. Its sole change is `Cache-Control: no-store`
  on GET/HEAD 404s for paths under `/assets/` ending in `.js` (ADR 0034).
- No secrets in this public repo. Versions come from npm/tags/`gh release`, never a doc; release
  narrative lives only in `CHANGELOG.md`.

## Where to look

`REVIEW.md` bad-diff checklist · `docs/agents/iron-laws.md` owner decisions · `docs/agents/gotchas.md`
traps (the root `.ignore` hides files from search) · `docs/agents/orchestration.md` triage and
handoff · `docs/agents/cloud.md` lanes, setup, owner-only list, release flow ·
`docs/testing.md` golden policy. `npm run -s lookup -- next` reads the roadmap handoff §2;
`order` gives the queue, and exact card, ruling and backlog ids give their source lines
(`docs/agents/ids.md`). Authoring `.arch` (not contributing): `spec.llm.md`,
`skills/archlang/SKILL.md`.

Conventional Commits. Sole root instruction file (`CLAUDE.md` just imports it); path rules:
`.claude/rules/`. Together ≤ 5,000 bytes (`wc -c`).
