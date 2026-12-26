---
description: Add a clause or a value to an existing statement and cover its grammar, readers, tests and size limits
disable-model-invocation: true
---

# Add a clause word

Use `door garage … lift standard|high <mm>|vertical` as a worked example. Start with
`git grep -n -w lift -- src scripts test docs` and repeat for a sibling clause and its types.
A new **value** extends the branches of an existing clause. A new **clause** also needs a
slot in the parser, the order law and any table of permitted clauses. A new statement kind
has its own recipe in `.claude/commands/new-element.md`.

## Steps, in dependency order

1. **Vocabulary and permission.** In `src/grammar/tokens.ts`, put the clause in
   `ATTRIBUTE_KEYWORDS` and its closed values in `KEYWORDS.enum`. Define the values once and
   derive their type. If a new word is contextual and an existing id should keep that spelling,
   list it in `UNRESERVED_KEYWORDS`. Check the missing-`=` hint for `room id <name> at …`
   (`src/parser.ts`) and imported OpenPlan3D ids (`src/import/openplan3d.ts`). A reserved
   attribute can suppress the hint and cause the importer to rename an id.
   Single-word door choices use `DOOR_ENUMS`. A choice that takes an
   expression, like `high`, has a separate list (`DOOR_LIFTS`). For a kind-specific clause
   extend `DoorClauseName` and **every** row of `DOOR_KIND_CLAUSES`. Decide what omission means.
   In `test/closed-vocabularies.test.ts` add a separate token list to `SETS` (AST and sheet
   exports are discovered). In `test/door-enums.test.ts` cover the copy detector, highlighting
   buckets, exact kind keys and grammar productions. Check old expectations in `test/doors.test.ts`.
2. **Parse and preserve names.** Add optional fields, expression and span to `src/ast.ts`.
   Register the word in `readClauses` in the element module (`src/elements/door.ts`) and in
   `OPENING_CLAUSES` in `src/attach.ts` for openings. Check duplicate clauses, a missing
   argument before the next clause, line ends and the expected words on a wrong kind.
   Keep a binding, id, call or plugin statement with the same spelling legal. In
   `test/helpers/clause-order-law.ts` extend the statement's `PERMUTED` set and check
   `VALUE_AFTER` for values that can themselves look like clause words. Exercise both orders
   in a real plan even if no example uses the word (`test/clause-order-byte-identity.test.ts`).
3. **Resolve and diagnose.** Check the kind table before using the clause. Evaluate its
   expression, validate prerequisites and limits, and carry only present facts into
   `src/ir/types.ts`. For example, `high` needs a rise strictly between zero and the written
   head. Catalogue errors in `src/error-catalog/openings.ts`. Teach `src/fix-producers.ts`
   to drop all related fields together when fixing a refused clause. Preserve them on
   other fixes and in `src/statement-print-placed.ts`. Compile the suggested replacement.
4. **Readers.** Walk the new expression in `src/cursor.ts` and add two parameter values to
   `READS` in `test/cursor-exhaustive.test.ts`. Check `src/cli/transform.ts` (including a
   wall named like the clause), `src/cli/transform-check.ts` and `test/cli-transform.test.ts`.
   For Plan JSON check `src/plan-json/types.ts`, `src/plan-json/schema.ts`,
   `src/plan-json/from-json.ts`, `src/plan-json/to-json.ts` and `src/plan-json/emit.ts`.
   Check the hints in `src/plan-json/unknown-keys.ts` too. Its `sideOf` reads
   `DOOR_KIND_CLAUSES` to suggest `hinge` or `slide`. Round-trip explicit and omitted
   values and reject an orphan argument in either direction.
5. **Output, where applicable.** Trace `src/describe/types.ts`, `src/describe/openings.ts`,
   `src/describe.ts` and public type exports in `src/index.ts`. Bound derived work across
   storeys (`src/describe/lift-depth.ts`). For a drawn change check `drawCost`, `bounds`
   and `measures` against the actual shape. If the geometry extends past the opening,
   test the last allowed millimetre and the first refused one in `test/model-range.test.ts`.
   The panel example also reaches
   `src/elements/door-panels.ts`, `src/analyze/symmetry.ts`, `src/opening-schedule.ts`
   and the settled position shared by `src/geometry/band.ts` and `src/ir/groups.ts`.
   The height exception in ADR 0021 covers that panel alone.
6. **Generate from the vocabulary.** Update `src/element-docs.ts`, `ELEMENT_GRAMMAR` and
   `CLAUSE_ATTRIBUTES` in `scripts/gen-llm-spec.ts`, and the clause and value productions in
   `scripts/gen-gbnf.ts`. Keep required arguments attached to their branch in both grammars.
   In `test/spec-signatures.test.ts` check **both** `SAMPLES["door lift"]` (e.g.
   `"high <mm>"` needs `"high 900 head 2100"`) and the ordered list of kind-limited parameters.
   Put positive and negative snippets in `test/spec-forms.test.ts`, including any old refusal
   the new form changes.
7. **Behaviour and compatibility.** Follow `test/door-lift.test.ts` for boundaries, omission,
   rotation, mirror and wrong kinds. Pin byte identity for plans without the clause using
   the same measurement on the pre-change tree (`test/door-lift-byte-identity.test.ts`).
   Include collisions in calls, bindings and loops as in `test/tables/door-lift-plans.ts`.
   Search for old claims in `docs/language-reference.md`, `docs/analysis.md` and
   `docs-site/examples.md`. If CLI behaviour changes, check flag descriptions in
   `src/manifest.ts`. Add the user-facing change under Unreleased in `CHANGELOG.md`.
8. **Regenerate and measure before the gate.** Stage new files, then run `npm run gen:all`.
   Review the generated highlighting, `grammars/archlang.gbnf`, `schemas/plan.schema.json`,
   `src/spec-signatures.ts`, `src/spec-topics.ts`, `src/error-catalog-fixes.ts` (generated
   from the error catalogue), error and CLI references, agent bundles
   and indexes (`scripts/generators.ts`). Keep `spec.llm.md` below
   30,000 UTF-16 code units by trimming duplication in the generator. Compare the **handwritten**
   “about N KB in all” and “the catalog alone is about N KB” in `llms.txt` with the generated
   `src/context-size.ts` and the UTF-8 bytes of `llms-full.txt` and its errors section.
   `test/context-size.test.ts` allows 10% either way and checks the claims in
   `docs-site/agents.md` and the agent skill too. Keep the caps and scope intact.
9. **Prove the change.** Run `npm run cli -- describe plan.arch --json` with the clause,
   a second argument and the clause omitted. Check the rejected form with `compile` and
   the corrected plan with `lint`. Run `npm run check:quick` and, for docs, `npm run docs:build`
   in sequence. For a source change run `npm run digest:preview -- --jobs 4` on an idle
   machine. Explain each moved row before requesting a decision on any pin. Check hand-written
   expectations and snapshots separately in the diff. CI runs the full suite.
