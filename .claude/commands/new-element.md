---
description: Add a new ArchLang element via the registry convention
disable-model-invocation: true
---

# Add a new element

Elements go through the registry (`src/elements/defs.ts`), never a `switch`. Every other place a
kind is named, with the `tsc` error or test that catches it, is "The checklist" below.

## Steps

1. **Create `src/elements/<name>.ts`** exporting an `ElementDef` (an existing leaf element is the
   template), with a `transform(el, t)` so a `place`d component can carry it; flip any handed fact
   when `t.reflected`.

2. **Register it** in `BUILTIN_DEFS` and `KEYWORDS.element`, add the kind to the types, and answer
   every `tsc` error that raises (the rows of "The checklist"). A yes/no question about kinds is a
   `KIND_FACETS` field (`src/elements/facets.ts`), never a new per-kind `switch` or kind list.

3. **Declare `drawCost` and the range inputs.** `drawCost(resolved)` is an upper bound on the
   primitives `render()` emits (`src/draw-budget.ts`; without it the kind is estimated at
   `DEFAULT_DRAW_COST`, wrong for anything that grows with its size); `test/drawing-budget.test.ts`
   checks estimate >= drawn. `bounds()` must list every point drawn and `measures()` every other
   coordinate or length (an opening's width, a thickness, a radius, an offset), because the
   resolver holds both to `MODEL_RANGE_MM` (`E_OUT_OF_RANGE`). Any loop the element runs is
   charged to the step budget (`src/expr.ts`) or capped by a constant, before it allocates.

4. **Add unit tests in `test/`** covering parse, resolve, and render for the new element.

5. **`npm run gen:all`** — new tokens/keywords move the generated spec, grammars, GBNF and schemas.

6. **Keep `examples/studio.arch` lint-clean and import-free** (`test/world.test.ts`): use inline
   `furniture <fixture>` there, not imports.

7. **`CHANGELOG.md`**: an `### Added` line under `[Unreleased]`. **Prove it through the CLI**
   (`npm run cli --` `compile`, `describe --json` and `lint --json` on a plan that uses the kind and on
   the examples, which must not move), then `npm run check:quick`, push, and read the PR's CI.

## The checklist

Each row is a place a new kind is named and what fails when it is forgotten. A row with no failing
check is a gap: say so in the PR.

### The registry (one module, one line)

| Place | What it holds | Caught by |
| --- | --- | --- |
| `src/elements/<name>.ts` | the `ElementDef`: parse, resolve, render, `bounds()`, `measures()`, `drawCost`, `transform` | `test/transform-seam.test.ts` (a `transform` on every built-in), `test/drawing-budget.test.ts` (estimate ≥ drawn), `test/model-range.test.ts` |
| `src/elements/defs.ts` `BUILTIN_DEFS` | the def, appended at the end (order is id assignment and resolve order) | `test/element-keyword-drift.test.ts`, `test/element-facets.test.ts` |
| `src/element-docs.ts` `ELEMENT_DOCS` | the `doc` and `params` hover and completion show; never on the element module, which every compile loads | `tsc` (a kind with no row), `test/element-docs.test.ts` |
| `src/grammar/tokens.ts` `KEYWORDS.element` | the keyword, at the end, in `BUILTIN_DEFS` order | `test/element-keyword-drift.test.ts`, `test/element-facets.test.ts` |

### The types

| Place | What it holds | Caught by |
| --- | --- | --- |
| `src/ast.ts` `ElementKind` + `AstElement` | the kind literal and its `…Node` | `tsc` at every exhaustive site below |
| `src/ir/types.ts` `ResolvedElement` | its `R…` type (extends `RBase`) | `tsc` at every exhaustive site below |

### Per-kind dispatch outside the registry (each exhaustive at the type level)

| Place | What the kind must answer | Caught by |
| --- | --- | --- |
| `src/elements/facets.ts` `KIND_FACETS` | one row with `cropped`, `shell`, `stacked`, `tracksId`, `unprojected`, `opening`, `vertical`, `styled`, `label` | `tsc` checks every kind and matches `tracksId` to the resolved type's `_idAuthored` field. `test/element-facets.test.ts` checks each facet. |
| `src/cursor.ts` `ELEMENT_EXPRS` | every expression field, in source order | `tsc` (TS2741) + `test/cursor-exhaustive.test.ts` |
| `src/cursor.ts` `statementBodies` | nested statement lists (none for an element) | `tsc` (`nonElementKind` in the `default`) |
| `src/statement-print.ts` `statementText` | the canonical printed form | `tsc` (TS2366, return type `Doc` with no `default`) |
| `src/stages.ts` `ELEMENT_KIND_STAGES` | the authoring stage it is placed at | `tsc` (TS2741) |
| `src/analyze/statement-reads.ts` `addStatementIds` | the ids/axes it reads beyond its expressions (`describe --facts depends`, `impact`) | `tsc` (`nonElementKind`) |
| `src/analyze/symmetry.ts` `drawnRecs` | its footprint records, or why another record covers it | `tsc` (`const unhandled: never`) |
| `src/datum.ts` `statementAuthorsHeights` | whether its source authors a height (`_heightsAuthored`) | `tsc` (`nonElementKind`) |
| `src/ir/groups.ts` `markPlacement` | its `_placement` (`describe().freedom`), or none | `tsc` (the explicit union of unplaced kinds) |

### Sets built from, or held to, `KIND_FACETS`

`CROPPED` (`src/cli/review.ts`), `SHELL_KINDS` (`src/furnish.ts`), `STACKED_KINDS`
(`src/keep-measure.ts`), `UNPROJECTED_KINDS` (`src/plan-json/to-json.ts`), `OPENING_KINDS` (`src/plan-json/from-json.ts`) are
built from the table. The label fallback of `elementLabelOf` reads its `LABEL_FIELDS` column
(`src/elements/drawing-facets.ts`). TypeScript checks it against every row. `VERTICAL_KINDS` (`src/vertical.ts`, a public tuple) and `STYLE_KEYS` (`src/theme.ts`,
whose key order feeds the generated spec) are held to it by `test/element-facets.test.ts`.
A kind marked `unprojected` needs a `DROPPED_WORDS` entry (`src/cli/serialize.ts`): `tsc`, since
that table is a `Record` over `PlanJsonDroppedClause`.

### Not caught by any check

- `src/describe.ts` (`summarize`) and its row type in `src/describe/types.ts`: a summary row for the
  kind, when `describe()` should report it.
- `src/error-catalog/<family>.ts` (the family the element belongs to, e.g. `openings.ts`, `walls.ts`,
  `site.ts`; a new file is imported and spread in `src/error-catalog.ts`): an entry per new
  `E_*`/`W_*` code (`test/error-catalog-*.test.ts` catch a
  raised code with no entry, not a missing diagnostic).
- `src/lint/rules/`: any rule the kind needs (the lint-rule recipe is `.claude/commands/new-lint-rule.md`).
- The two hand-written opening-kind literals of Plan JSON in `src/plan-json/`: the
  `OpeningJson.kind` type (`types.ts`; `"door"`, `"window"`, `"opening"`) and the `openings[].kind`
  enum of `PLAN_JSON_SCHEMA` (`schema.ts`) (which `schemas/plan.schema.json` is generated from). A kind marked `opening`
  in `KIND_FACETS` also needs both.
- Generated artifacts (grammars, spec, GBNF, schemas): `npm run gen:all`.
