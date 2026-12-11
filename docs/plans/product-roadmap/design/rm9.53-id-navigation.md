# Assessment: go to definition and rename for room and wall ids (RM9.53 step 3)

**Status:** assessment only, written 2026-12-11 on `main@8c9f537` with PR #1429 (RM9.53 step 2)
open. Nothing here is implemented. Read every `file:line` again before building on it.

**In one line:** do it from the resolver, never from tokens. During resolution, record each place
an id is *used*, with its byte span, in a side table, and have `definition()`/`rename()` read that
table. The proof is a corpus law: rename every id in every example and the compiled plan must
not change.

## 1. Today

- `definition()` and `rename()` (`src/lsp.ts`) work only on `let` names, parameters, loop variables
  and components (`collectBindings`/`collectRefs`). Their source is the AST's `Expr` refs and
  `instance` statements. A room or wall id is none of these.
- Step 2's completion reads ids off the **tokens** (`declaredNames`). That is fine for a suggestion,
  where a missed id costs one keystroke. For a rename it is not: a missed use breaks the plan with
  no warning. Backlog LS.1 is an existing case of this (a component rename misses `place` uses).

## 2. Where an id is written

Each row is a use that a rename must rewrite.

| Use | Form | Span in the AST today |
|---|---|---|
| Opening by rooms | `door between A and B` | partial: the opening's `span`, no per-name span |
| Edge host / position | `on r.top`, `at 800 from r.left` | `posSpan`/`atSpan` cover the clause, not the id |
| Swing | `swing into r` | `swingInto` is a bare string (`src/ast.ts:458`) |
| Host wall | `wall <id>` on an opening | bare string (`src/ast.ts` `wall?: string`) |
| Furniture | `in r`, `against r.edge`, `against wall w` (`wallSpan`, `src/ast.ts:560`), `facing <id>` | `against wall` only |
| Relational room | `right-of a`, `align …` | no |
| Walls from rooms | `except`, `open between`, `between … thickness` | yes, `WallsPairRoom` (`src/ast.ts:1198`) |
| Wall by rooms | `wall … between A and B`, `around A B` | yes (`src/ast.ts:143-144`) |
| Datums in expressions | `a.right`, `west.main.left` | the `Expr` ref span |
| Keeps | `keep align a.left …` | yes, `KeepRef.span` (`src/ast.ts:1328`) |
| Dimensions | `dim radius <wallId>`, `dim diameter <roomId>` | to check |
| Placed instances | `west.<id>` from the importing plan | the dotted ref |

Ids are scoped per `level` (ids repeat across storeys) and per `component` body. A `place … as
west` exposes the body's ids as `west.<id>`. An inline macro call puts them in the caller's id
space. `import` brings ids from another file, which the editor does not resolve (LS.2).

## 3. Options

1. **Tokens, like completion.** Cheap. It cannot tell `wall exterior` (a category) from `wall w1`
   (an id) without re-implementing the parser, and every grammar change can silently break it.
   **Rejected for rename.** Go to definition could live with it, but two models of one fact drift
   apart.
2. **Parser spans on every use.** Add a span to each bare-string field in the table. This changes
   the parse stage on the compile path. The memoised `PlanNode` grows but is not mutated; the
   byte-identity law and `size:embed` both apply. It is still incomplete without resolution:
   `west.main` and datum refs only become an id once they resolve.
3. **A reference index from the resolver (recommended).** The resolver already decides what each
   name resolves to: `E_UNKNOWN_REF`, with its did-you-mean, is raised exactly where a lookup fails
   (`src/wall-relation.ts:100-136`, `src/room-datums.ts`, `src/opening-relation.ts`). On a
   successful lookup, record `{ declaration span, use span, scope }` in a side table returned
   beside the resolved plan, never inside the memoised parse output. `definition()` and `rename()`
   then read the table. Uses the resolver never visits (for example, an opening on a plan that does
   not resolve) are simply not offered: rename refuses rather than guesses.

## 4. Proof the card would carry

- **Rename law over the corpus.** For every example and every authored room and wall id, rename it
  to a fresh name. The result must:
  - compile with no new diagnostic;
  - give a `describe()` that equals the original with the id mapped;
  - give an SVG byte-identical to the original after renaming back.
  A use the index misses fails this law at once.
- **Go to definition** from each recorded use lands on the declaration's `id=<name>` token.
- **Scope:** renaming a level's `hall` does not touch another level's `hall`. Renaming a component
  body's `main` rewrites `west.main` in the importing plan. Inline-macro ids are renamed with the
  caller's.
- **Refusals:** a rename across an `import`, or to a name already declared in the same scope,
  returns no edit and gives a reason.

## 5. Size and order

- About 2 to 3 days on Opus: the index (1 day), the LSP functions and adapter (0.5 day), and the
  corpus law plus scope tests (1 day).
- No hard dependency. Doing LS.1 (component rename and `place`) in the same change is cheap,
  because the index sees `place` uses too.
- Touching the resolver puts this on the compiler path: the PR states `size:embed` on `main` and on
  the branch, and the corpus law above is the byte-identity evidence (compile, `describe()` and
  `lint()` unchanged when no rename is requested).

## 6. Open question for the owner

Should a rename also rewrite ids inside comments and `label "…"` strings that quote them? The
recommendation is no: a label is drawn text, not a reference.
