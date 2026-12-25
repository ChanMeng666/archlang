---
description: Add a new ArchLang lint rule and register it in every place a rule is listed
disable-model-invocation: true
---

# Add a new lint rule

`test/lint-rule-order.test.ts` goes red for every derivable place a new rule missed, naming each
file: fix what it lists.

## Steps, in dependency order

1. **The rule** in `src/lint/rules/<module>.ts`: a `LintRule` with `name`, `family`, `layer`,
   `category` (one, or one per code: `LINT_CATEGORIES` in `src/lint/context.ts`; `correctness` only
   where the plan contradicts what it states itself, with no threshold), `codes`, `stage` (one
   stage, or one per code) and `check(ctx)`. Returns `Diagnostic`s with a byte
   `span`, never throws. Guarded by `test/lint-layers.test.ts` (layer and codes) and the stage
   shape test in `test/stages.test.ts`.
2. **The family**, only if new: `LintFamily` and `FAMILY_NOUN` in `src/lint/coverage.ts`. Red
   without it: `tsc`, and `test/lint-rule-order.test.ts` (family words).
3. **The catalogue entry** for every code in `rule.codes`, with a firing example:
   the family file `src/error-catalog/<family>.ts` whose header names the rule's `LintFamily`
   (a new family file is imported and spread in `src/error-catalog.ts`). Red without it: `test/lint-rule-order.test.ts` (catalogued codes) and
   the catalogue tests.
4. **Append the rule to `LINT_RULES`** in `src/lint/rules/index.ts`, last unless the reading order
   says otherwise (order is contract). Red without the next step:
   `test/lint-rule-order.test.ts` (order).
5. **Pin its name** at the same position in `EXPECTED_ORDER` in `test/lint-rule-order.test.ts`.
6. **Classify it** in `RULE_CLASS` in `test/helpers/d4-oracle.ts` ("invariant" unless the doc comment above
   the table says the rule reads the sheet or a compass fact). Red without it:
   `test/lint-rule-order.test.ts` (classified), `test/equivariance-corpus.test.ts`.
7. **Give each code its stage row** in `DECIDED` in `test/tables/stage-decisions.ts`, and bump the
   per-stage counts in `test/stages.test.ts`. Red without it: `test/lint-rule-order.test.ts`
   (stage rows), `test/stages.test.ts` (decided table and counts).
7a. **Pin each code's category** in `CATEGORY` in `test/lint-categories.test.ts` (and in its
   `correctness` list, for one filed there), with the reason in the PR body. Red without it: `tsc`
   (no `category`), `test/lint-categories.test.ts` (the pinned table).
8. **Tests for the rule itself**: a `test/lint-<name>.test.ts` with a firing case and a clean case.
   A defect-corpus case marked `done` for a new code needs its row in `test/check-set/check-set.json`
   (the public check set); `test/check-set.test.ts` names the row, or says why the code is left out.
9. **Not derivable, check by hand** (no test lists them for you): a threshold the rule reads goes in
   `src/lint/ruleset.ts` (it names thresholds, not rules); a rule that reads furniture sets
   `readsFurniture` (`test/lint-hint-paste.test.ts`); `test/defect-corpus/README.md` lists a case
   per code it names; the totals in `test/rooms-tiling-probe.test.ts` and
   `test/walls-from-rooms.test.ts` if the rule judges room tiling or enclosure; the K1 keep digests
   move when `next` or lint output moves (`docs/agents/gotchas.md` § PRs & CI); the lint-code
   family table in `docs/analysis.md` § "`lint` — architectural soundness" lists the rule's code, and no test
   catches a missing row yet.
10. **`CHANGELOG.md`**: an `### Added` line under `[Unreleased]` naming the code (required; the
    release narrative lives only there).
11. **Regenerate**: `npm run gen:all` (error-code docs, `llms-full.txt`, the context-size figure).
12. **Prove it through the CLI** (`npm run cli -- lint --json` on a plan that fires it and on the examples,
    which must not move), then `npm run check:quick`, push, and read the PR's CI.
