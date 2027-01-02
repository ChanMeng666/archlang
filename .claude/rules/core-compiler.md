---
paths:
  - "src/**"
  - "examples/**"
---

# Working on the core compiler

AGENTS.md § Hard rules apply; this says where they live.
- Environment comes through `World` (`src/world.ts`). A new numeric setting or length goes through
  the number-domain checks (`checkNumberDomain`/`checkDrawnSizes`, `src/ir/checks.ts`); no output
  prints `Infinity` or `NaN`.
- A shape-derived position uses `pointInPolygon`, `polygonLabelPoint`, or a floor probe along
  the wall normal. Drawings count floor at either distance on each side of a thick wall.
  A swing takes a decisive near reading first. Never use `room.size`, a bbox or a centroid.
- A byte-identity test takes its baseline with the test's own digest. An SVG+`describe()`+`lint()`
  corpus sweep cannot see parse/resolve diagnostics; add `compile().diagnostics` when a change
  reaches the resolver.
- An optional clause word after a statement (a new keyword read mid-line) reads only on that
  statement's own line and never before `=` or `(` (as the parser's `isTrailingWord` and the roof
  clauses in `src/elements/roof.ts` check); otherwise a program that names a binding or component
  with that word stops parsing. One older clause may wrap: an opening's or a roof's `wall <id>`
  may stand on the next line, and is the clause only where no `wall` statement's shape follows
  and the clause's reading can go on past `wall <id>` on that line (`wallClauseAt`, `src/wall-clauses.ts`).
- A new `.arch` file under `test/fixtures/` or `examples/` joins every corpus-enumerating law
  (site-datum, retaining, terrain: add its rows with the law's own digest) and moves the
  tiling probe's storey counts; plan for both before CI.
