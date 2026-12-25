# Assessment: go to definition and rename for room and wall ids (RM9.53 step 3)

**Status:** written as an assessment on 2026-12-11, while PR #1429 (RM9.53 step 2) was open, and
since implemented as option 3 of §3 (`src/lsp-ids.ts`, `src/id-spans.ts`; tests
`test/lsp-id-rename.test.ts`, `test/id-rename-law.test.ts`). The text below is the assessment as
written; where the code and it differ, the code and its file headers are current. Citations are by
symbol name; check each one again before building on it.

**Scope:** room ids and wall ids. Openings, furniture, stairs and other elements also declare
`id=`, and `facing <id>` and `keep … <id>` can name them. Those ids are out of scope here. A
rename of one of them is refused until a follow-up card takes them on.

**In one line:** build this from resolved lookups, never from tokens. Record each place an id is
*used* in a side table, with the byte span of the id alone. `definition()` and `rename()` read
that table. The proof is a corpus law: rename every id in every example, and the compiled plan
must not change.

## 1. Today

- `definition()` and `rename()` (`src/lsp.ts`) work only on `let` names, parameters, loop variables
  and components (`collectBindings`/`collectRefs`). They read only `parse()` and `lex()`; they do
  not resolve and have no `World`. A room or wall id is none of these names.
- Step 2's completion reads ids from the **tokens** (`declaredNames`, PR #1429). That is fine for a
  suggestion, where a missed id costs one keystroke.
- A rename that misses a use usually shows up as a diagnostic (`E_UNKNOWN_REF`,
  `E_ATTACH_WALL_REF`). Some misses are silent, and those are the dangerous ones:
  - a `wall <id|category>` reference that falls back to a category with the same name;
  - a `swing into` that still names a room, but a different one.

## 2. Where an id is written

Each row is a use that a rename must rewrite. An "id-only span" covers the id and nothing else.

| Use | Form | Span in the AST today |
|---|---|---|
| Opening by rooms | `door between A and B` | yes, id-only: `OpeningBetween.a`/`.b` are `WallsPairRoom` |
| Host wall or edge | `on w`, `on r.top` | `OpeningAttach.wallSpan` (the whole token; `r.top` is dotted) |
| Position from a datum | `at 800 from r.left` | `AttachFrom.datum.span` (a dotted token) |
| Host clause | `wall <id\|category>` on an opening | no: `DoorNode.wall` is a bare string |
| Swing | `swing into r` | no: `swingInto` is a bare string |
| Furniture | `in r` | no: `FurnitureNode.room` is a bare string |
| Furniture | `against r.edge`, `facing r` | yes, but each runs from the keyword to the target (`FurnitureAgainstEdge.span`, `facing.span`) |
| Furniture | `against wall w` | yes, id-only: `FurnitureAgainst.wallSpan` |
| Relational room | `right-of a` | no: `RoomRel.ref` is a bare string |
| Walls from rooms | `except`, `open between`, `between … thickness` | yes, id-only: `WallsPairRoom` |
| Wall by rooms | `wall … between A and B`, `around A B` | yes, id-only (the wall's `between`/`around` spec) |
| Datums in expressions | `a.right`, `west.main.left` | the `Expr` ref span (the whole dotted name) |
| Keeps | `keep align a.left …` | yes, `KeepRef.span` (dotted for a datum) |
| Dimensions | `dim radius <wallId>`, `dim diameter <roomId>` | no: `DimCurve.ref` is a bare string |
| Placed instances | `west.<id>` from the importing plan | the dotted ref |

A rename must split a dotted token (`r.top`, `west.main.left`) at the right dot. The id is
everything before the last edge or datum word. A `place … as west` name and a room named `west`
can collide in the dotted form.

Ids are scoped:

- Each `level` is its own scope, so the same id can appear on several storeys.
- Each `component` body is its own scope. A `place … as west` exposes the body's ids as
  `west.<id>`.
- An inline macro call puts the body's ids in the caller's id space.
- `import` brings ids from another file, which the editor does not resolve (LS.2).

## 3. Options

1. **Tokens, as completion does.** This is cheap. But without re-implementing the parser it cannot
   tell `wall exterior` (a category) from `wall w1` (an id), and any grammar change can silently
   break it. **Rejected for rename.** Go to definition could live with it, but two models of the
   same fact drift apart.
2. **Parser spans on every use.** Add an id-only span to each bare-string field above
   (`DoorNode.wall`, `swingInto`, `FurnitureNode.room`, `RoomRel.ref`, `DimCurve.ref`), and split
   the dotted ones.
   - This changes the parse stage on the compile path. The memoised `PlanNode` gets bigger but is
     not mutated. The byte-identity law and `size:embed` both apply.
   - It is not enough on its own. Whether `wall exterior` names a wall id or a category, and which
     room `west.main` is, are known only once the reference resolves.
3. **Parser spans plus a reference index from the resolver (recommended).** On each successful
   lookup, the lookup site records `{ declaration span, use span, scope }` in a side table. The
   table is returned next to the resolved plan, never inside the memoised parse output, and the
   `compile()` result shape does not change (`CompileResult` is append-only).
   - **Lookup sites.** There is no single place.
     - Rooms are looked up in `roomOf` (`src/wall-relation.ts`), `src/room-datums.ts` and
       `src/opening-relation.ts`. Each raises `E_UNKNOWN_REF` on a miss.
     - Walls are looked up in `src/attach.ts`, which raises `E_ATTACH_WALL_REF` on a miss. It
       matches **an id or a category** (`w.id === ref || w.category === ref`), and only an id
       match is recorded.
     - `swing into`, `facing`, `dim` and the `wall <id|category>` clause each have their own.

     The card's first task is to list all of these sites.
   - **Expansion.** A `for` body or an inline macro is resolved once per expansion, so the same
     source span is recorded many times. The index keys uses by source span, so the duplicates
     collapse. An id computed on each iteration (from a string with an interpolation) has no single
     declaring span, so a rename of it is refused.
   - **Cost.** The language server does not resolve today. `definition()` and `rename()` would
     resolve when asked, not on every keystroke. Without a `World`, a plan with an `import` does
     not resolve, and a plan with errors may not either. In those cases rename refuses rather than
     guesses. Expect that often on half-written plans.

## 4. Proof the card would carry

- **A rename law over the corpus.** For every example, rename each authored room and wall id to a
  fresh name. Then:
  - the plan compiles with no new diagnostic;
  - `describe()` equals the original with the id mapped;
  - renaming back gives an SVG byte-identical to the original.

  A use that the index misses breaks this law immediately.
- **Go to definition** from each recorded use lands on the declaration's `id=<name>` token.
- **Scope:**
  - renaming a level's `hall` leaves another level's `hall` alone;
  - renaming `main` in a component body rewrites `west.main` in the importing plan;
  - an id declared in an inline macro's body is renamed at its one source span, together with
    every use of it in the caller's id space.
- **Refusals:** a rename across an `import`, or to a name already declared in the same scope,
  returns no edit and gives a reason.

## 5. Size and order

- **Estimate, not measured:** about 3 days on Opus:
  - 1 day for the list of lookup sites and the id-only spans;
  - 1 day for the index;
  - 1 day for the LSP functions, with the corpus law and the scope tests.

  That is more than the card's 1.5 days for steps 2 and 3 together, because step 3 needs the
  resolver.
- **No dependency.** LS.1 (a component rename misses `place` uses) is separate: its fix is one more
  branch in `collectRefs`, and it should not wait for this card.
- **Compiler path.** Touching the parser and the resolver puts this on the compiler path. The PR
  states `size:embed` on `main` and on the branch. The corpus law above is the byte-identity
  evidence: compile, `describe()` and `lint()` stay unchanged when no rename is requested.

## 6. Open question for the owner

Decided by owner-delegated ruling RM-D200 (`../rulings.md` §6.83): no.

Should a rename also rewrite ids that are quoted in comments and in `label "…"` strings? The
recommendation is no: a label is drawn text, not a reference.
