# 20. An explicit, law-tested algebra layer under `place`, paths and printing

- **Status:** Accepted
- **Date:** 2026-09
- **Scope:** internal architecture (`src/algebra/`, element `transform`, the statement
  printer, the path engine, the equivariance oracle). No language syntax change.

## Context

`place … rotate r mirror m` ([ADR 0016](0016-component-instances-and-frames.md)) put one
group action — the eight rectilinear symmetries D4, composed with translation — behind
every derived fact a placed instance can carry: a fixture's quarter-turn, a stair's tail
edge, a dimension's text side, a door's hinge, a wall-face probe. Nothing enforced that the
sites computing those facts actually agreed with each other, or with the group law itself.
An audit of the codebase found five independent places where the group (or an
adjacent piece of shared structure — a graph traversal, a statement's printed form, a
wall-face query, a plan diff) had been re-derived by hand at each call site, and where the
copies had drifted:

| concern | before | re-encodings found | what drifted |
|---|---|---|---|
| D4 action (turn/mirror on a vector, a side, a compass letter, a quarter-turn) | a switch or lookup table at each call site | ~15, across `frame.ts`, `site.ts`, the fixture glyphs and each vertical-run element | a plugin element with no case in the switch made `compile()` **throw** a `TypeError` instead of returning a `Diagnostic` |
| graph/grid traversal (reachability, hop count, bottleneck width) | about eleven hand-written searches, one per consumer (`describe`, `lint`, `suggest`, Plan JSON, the nav grid) | each with its own 4-neighbourhood and its own tie-break | `connectorEdges` (`src/analyze.ts`) disagrees with itself by caller: `describe().access`, Plan JSON and circulation drop a connector touching three or more rooms as ambiguous, while lint reachability and `suggestTopology` keep the first two in source order (`slice(0, 2)`) — the two policies can answer "is this room reachable" differently |
| statement printing | `format.ts`'s pretty-printer, `fix-producers.ts`'s `emitOpening`, `elements/dim.ts`'s `emitSwapped`, and Plan JSON's decompiler | four independent printers for the same statement grammar | a fix that rebuilt a door/window/opening statement dropped an authored `sill`/`head`, because `emitOpening`'s printer didn't know that clause existed |
| wall-face queries ("which side of this wall has floor") | five copies (three took the tangent, two took the chord) across `site.ts`, `analyze.ts` and the facade dimension chain | — | a door's `swing into` an arc-hosted room disagreed with the leaf it actually drew, because `swing into`'s chord probe and the leaf's tangent probe chose opposite faces near a major arc's ends |
| plan diff | one `diffPlans` pass with an id-then-position match | — | rescued a moved room by label even when the label was **not** unique, silently pairing the wrong rooms |

The traversal row's drift is closed: every consumer now builds its edges through one
`connectorConnection`, whose `probe` policy joins a three-room connector to the room on
each face of its host wall and leaves it `ambiguous` only when a probe lands on a room
boundary, so `describe().access`, circulation, lint reachability, `suggestTopology` and
the intent channel give one reachability answer (`test/access-policy.test.ts`).

The equivariance oracle built to check the first row (`test/helpers/d4-oracle.ts`; every example and
random plan placed under each of the eight group elements, every fact checked to transform
by the group's action) is what turned "probably fine" into a enumerated, falsifiable list:
16 violation classes, most closed over the course of this work and recorded in
`test/tables/equivariance-known.ts` and `docs/backlog.md` ("Equivariance
findings"). None of the five rows above was a hypothetical risk; each had a shipped,
reproduced defect, cited against the commit that closed it.

## Decision

### 1. A domain-free algebra leaf, `src/algebra/`

`d4.ts`, `semiring.ts` and `paths.ts` state the group and the path abstraction exactly
once, with no dependency on the rest of the compiler — `test/algebra-leaf.test.ts` pins that
every import inside the folder stays inside the folder (value imports only). `d4.ts` is one
normal form, `R^k · Fx^f` (reflect first, then turn), and one set of actions on vectors,
wall sides, compass letters and quarter-turns, plus `det` as the handedness homomorphism
that tells a caller whether a frame reflects. `semiring.ts` states four selective, isotone,
monotone semirings — `BOOLEAN`, `MIN_PLUS`, `MAX_MIN`, lexicographic — as the algebraic
structure reachability, hop distance and clear-width bottleneck all share; `paths.ts`'s
`bestPaths` is the one label-setting search (generalised Dijkstra) that is correct for any
semiring meeting those three laws. The nav and occupancy grids' own searches (typed arrays,
an inlined heap; up to 250k cells) were **not** replaced — they stay specialised for speed
and are instead oracle-tested against `bestPaths` on the same grids
(`test/path-algebra.test.ts`: `bfs` ≡ unit `MIN_PLUS`, `reachableFromAny` ≡ `BOOLEAN`,
`widestBottleneck` ≡ `MAX_MIN`, `distanceTransform4` ≡ multi-source unit `MIN_PLUS`). The
access graph (`buildDoorAccessGraph`), lint reachability, `suggestTopology` and
`storeyGrounded` were unified onto the engine directly (`reachFrom`, `buildDoorAccessGraph`
in `src/analyze.ts` now call `bestPaths`). Being a leaf is the property that lets every one
of those downstream modules — describe, lint, suggest, Plan JSON — share it without a
dependency cycle.

### 2. Elements own their frame action

`ElementDef.transform` (handed a `TransformCtx` facade — declared in `src/registry.ts`, built
per frame by `frame.ts`'s `makeTransformCtx`) makes the D4 ⋉ Z² action part of an element
module's own contract, alongside `parse`/`resolve`/`render`. A plugin element registered
without a `transform` and used inside a `place` is refused with a `Diagnostic`
(`E_INSTANCE_NO_TRANSFORM`) — never the `TypeError` `compile()` used to throw; so is a plugin
that replaces a built-in kind, inherits its action, and resolves to a shape that action
cannot read. This is the
mechanism, not merely the fix: it is what makes "does this element carry correctly through a
turn or mirror" a property of the module that draws it, checkable in isolation, rather than
a fact some central switch has to keep in sync with every new element.

### 3. The equivariance oracle is a permanent gate

`test/helpers/d4-oracle.ts` places every shipped example and a fuzz corpus under each of the eight
group elements and asserts every fact — geometry, `describe()`, `lint()` — transforms by the
group's action. It stays in the suite after this work lands, not only during it. **Pin
discipline:** a violation is data, not prose — `test/tables/equivariance-known.ts` carries one entry
per class, each with a predicate that decides which fact instances it covers; a new
violation the predicate doesn't already cover fails as `NEW`; closing a class deletes its pin
and the oracle itself becomes the witness (`FIXED` is a transitional state, kept only long
enough to prove the closing commit actually closes it — see `test/equivariance-corpus.test.ts`
"closed classes"). A convention that is not a group fact (a fixed drafting angle, a
tie-break rule stated once and never claimed to be equivariant) is `declared`, not `todo`:
`facing-tie` and `dim-tick-hand` in `docs/backlog.md` are declared, not defects.

### 4. Proof-gated rewrites share one pipeline

The `while`→`for` machine-applicable fix (`src/while-fix.ts`) only offers a rewrite after
compiling the candidate twin and comparing it against the original on every axis `compile()`
can check — identical SVG on every page, equal `describe()`, equal diagnostics minus the one
warning removed — with the loop body kept byte-for-byte. `compile()` itself does none of
that proof work; the fix lives one layer up specifically so `compile()` stays a pure function
of its source text (see `src/while-fix.ts`'s header for the red-team rounds that moved
it there). `reroll()` (`src/reroll.ts`) shares this same shape and, once a red-team
round found it re-deriving parse→link→resolve→render a second time, shares the literal
PIPELINE too: `src/pipeline.ts`'s `compileUncached` is the one function `compile()`'s
memo-cache wrapper and `reroll()`'s twin-compile proof both call, so the two can never drift
apart. Neither `compile()` nor `pipeline.ts` carries any proof state of its own — the LSP
`refactor.rewrite` action (`refactorActions`) and `arch reroll` are where the proving happens,
one layer up.

### 5. Laws pinned by test, not by convention

- **Printer round-trip.** `parse(format(s))` describes the same plan as `parse(s)`, modulo
  trivia — `test/print-roundtrip.test.ts`'s stronger, AST-level form of the SVG-level law
  `test/format.test.ts` already pinned. `test/emit-opening-oracle.test.ts` and
  `test/fix-printer.test.ts` pin the neighbouring claim for the OTHER printer, `emitOpening`
  (`src/fix-producers.ts`): a fix that rebuilds a door/window/opening statement keeps every
  clause the original had, `sill`/`head` included. Plan JSON's decompiler is deliberately
  the fourth printer, not a consumer of `statement-print.ts`: it prints full-precision
  `String(n)` from already-rounded, validated JSON values rather than the `Expr` AST that
  module's leaf printer takes (see the comment at `src/plan-json.ts`'s `num()`), so it does
  not converge with the other three and this ADR does not claim it does.
- **Diff antisymmetry.** `diffPlans` rescues a moved room by label only when the label is
  unique on *both* sides (`test/diff.test.ts`, `test/diff-laws.test.ts`,
  `test/unified-diff.test.ts`), and pairs openings with no `id=` the same way from either side
  (RM9.575; an `id=` only one side writes is outside the law) — a **behaviour change** for a plan with duplicate labels,
  see `CHANGELOG.md`.
- **Fix commutation.** `test/fix-commute.test.ts`, over `applyFixes`: disjoint admissible
  fixes commute (output never depends on input array order), an identical duplicate
  suggestion is idempotent, and of two overlapping fixes exactly one applies —
  deterministically, the one whose edit starts earliest.
- **Cursor exhaustiveness.** `test/cursor-exhaustive.test.ts`'s independent reflective-walk
  oracle finds exactly the same `Expr` objects, by reference, as `cursor.ts`'s
  `statementExprs` — the gap it closed missed `opening` entirely and dropped furniture's
  `against`/`place` clauses, a door's `open`, a wall's `arc radius` and a `level`'s `height`
  from LSP rename/references.
- **Composition associativity.** `flatten(place(place(C)))` resolves to the same statements
  as the equivalent flat plan (`test/compose-assoc.test.ts`) — ADR 0016 §3's addendum.
- **Semiring laws.** Selectivity, isotonicity, monotonicity for all four named semirings,
  and the textbook case that is NOT isotone (shortest-widest), pinned as a counterexample
  (`test/semiring.test.ts`); the shared engine reproducing every specialised grid search's
  own numbers, oracle-tested rather than assumed (`test/path-algebra.test.ts`).
- **The conjugation law for symmetry.** `Stab(gP) = g · Stab(P) · g⁻¹`, pinned over the
  shipped corpus (`src/analyze/symmetry.ts`, exercised by `test/symmetry.test.ts`).

## Consequences

- **Good.** A new element only has to state its own frame action once; the oracle finds a
  missing or wrong one for free, as data rather than as a bug report months later. A fix
  that rebuilds a statement can no longer drop a clause the printer didn't know about,
  because there is exactly one printer. `place` composing associatively
  (ADR 0016 §3 addendum) turned "does this component still work once it's placed inside
  another component" from a question nobody could answer without trying it into a law a
  test states.
- **Cost.** Behaviour changes ship with this work, each called out in `CHANGELOG.md`:
  - `diffPlans` rescues a moved room by label only when the label is unique on both sides;
  - `validate --strict` now exits 2 for `while`/reassignment;
  - the composition search order: a component that places a child can resolve
    differently, or newly raise `E_FURN_AGAINST`;
  - `terrace-row.arch` is redrawn (its mirrored units' rear doors were on the wrong track);
  - negative `dim` offsets: the number is drawn on the side the offset points to, and
    `W_DIM_OVERLAP`'s band follows it — at the plan root too, not only inside a `place`;
  - nearest-entrance circulation changes the numbers of 12 multi-entrance examples;
  - `no_door_route`: `relational.arch`'s kitchen, bedroom and bath lose their walks;
  - the 1/1024 mm circulation sampling lattice moves `aquarium`, `hexagon-pavilion` and
    `library` by one grid step each;
  - `AccessEdge.ambiguous` now means "the wall-face probe could not decide", not "touches
    three or more rooms".

  None is silent; each has its own test and its own CHANGELOG entry.
- **Cost.** The algebra leaf is one more layer to learn before touching a `place`-adjacent
  bug: a contributor now needs `src/algebra/d4.ts`'s normal form, not just the call site
  they're fixing. `docs/agents/architecture.md` and `docs/agents/gotchas.md` carry the two
  sentences that make that fast.
- **Landed.** `arch reroll`, the LSP `refactor.rewrite` action (`refactorActions`), and
  the `reroll()` API (`src/reroll.ts`), sharing `src/pipeline.ts`'s one `compileUncached` with
  `compile()`, are
  built against this same algebra: detect a candidate rewrite (span-blind AST structural
  match, exact arithmetic progression), then PROVE it through the one pipeline (byte-identical
  SVG per page, `describe()` facts, `lint()`/diagnostic multisets) before it is ever offered.
- **Landed.** The access `probe` policy (the traversal row above), nearest-entrance
  circulation (backlog G.5, a `MIN_PLUS` sum over the entrances), circulation sampled in
  its own snapped frame (E.11's circulation half) and a concave room measured over its
  label-point orbit, picked D4-symmetrically (E.9).
- **Landed (follow-up).** The four raster classes (`raster-tie`, `entrance-seed-walk`,
  `anchor-far-tie`, `threshold-carve`; backlog E.6-E.8 and E.10) closed with circulation v2:
  the nav grid breaks its ties by the group, not by the page, and their pins are now laws
  in `test/equivariance-corpus.test.ts`. Plan JSON carries the frame's reflection on doors
  and dimensions as it does on furniture (`mirror`, refused on the way back with
  `E_JSON_MIRROR`; backlog 6.3). `museum-wings.arch`'s east hall door is now the mirror of
  the west one, and its main door a mirror pair of leaves on a shared jamb, so `full` is D1 x;
  `W_SWING_OBSTRUCTED` exempts single-point contact, so that pair lints clean (backlog
  6.8, 6.9).
- **Open.** What `test/tables/equivariance-known.ts` still pins: `float-translation` (E.11's lint
  half: an exact comparison on a resolved coordinate, `W_POCKET_RUN`'s `>= need`, flips under
  a pure translation), and the two declared conventions, `facing-tie` (a corner or 45°
  window resolves N/S first) and `dim-tick-hand` (the tick convention). Outside the oracle:
  an oblique doorway is carved as an L-shaped tunnel (backlog C.5); a door's `at` snapping to
  the grid without a diagnostic (backlog 6.10); and `while`/reassignment
  removal, which waits for the next major (backlog 6.7, one plan with the axonometric
  removal). None is affected by anything in this ADR.

## Rejected (recorded, not built)

- **E-graphs** for the rewrite/proof work (the `while`→`for` fix; `reroll()`). An
  e-graph earns its cost on a search space with many equivalent forms to rank; both are each
  a single proposed rewrite proven by compile-and-compare, not a search — the machinery would
  cost more than the one rewrite it verifies.
- **PGA / `ganja.js`** (projective geometric algebra) for the frame representation. D4 ⋉ Z²
  on a rectilinear grid is exactly a signed-permutation matrix plus a translation — no
  trigonometry, so no float is introduced and output stays byte-stable (ADR 0016 §2). A
  geometric-algebra representation is strictly more general than this problem needs and
  would reintroduce the float instability the signed-permutation form exists to avoid.
- **Operad / Catlab vocabulary** for describing composition. `place` composing
  associatively is a property worth a test (`test/compose-assoc.test.ts`), not a reason to
  adopt category-theoretic machinery or its terminology in the source — the group and
  semiring vocabulary already in `src/algebra/` says everything a reader needs.
- **Units-of-measure types.** Clashes with the standing bare-number-millimetres convention
  and the parked area syntax (`T6`, see `docs/agents/iron-laws.md`); a units type system is
  a much larger, orthogonal change this work does not need.
- **Rational rotations** (beyond the four quarter-turns D4 already has). No shipped language
  form asks for an angle that isn't a multiple of 90°; P3-7 (arbitrary rotation) is its own
  deferred item in `docs/backlog.md` with its own open questions about what the handed rules
  mean off-axis.
- **Pijul patch theory** for the plan diff. `diffPlans` answers "what changed between two
  resolved plans", a snapshot comparison; Pijul's patch algebra targets composable,
  commuting edits over time, a different problem than the one `diffPlans` or `arch fix`
  solve.
- **Rectangle-algebra path consistency on *intent*.** The `intent` channel's `roomsInclude`/
  adjacency checks already run as a bipartite matching (see `CHANGELOG.md`, "an intent
  concept no longer swallows the room a later concept needs"); routing them through a
  general interval/rectangle constraint solver was considered and rejected as an eval-judge
  risk — a constraint solver can find a *different* satisfying assignment than the judge's
  rubric expects, moving scores for reasons unrelated to plan quality.
- **Exact projective predicates** (orientation/intersection via projective coordinates).
  Measured bounds with the plain double arithmetic already in use: `orient2d` stays exact
  to `2²⁵` mm (≈ 33.5 km); homogeneous line intersection is exact only to about 104 m
  (`2^(50/3)` mm). No observed defect motivated adopting exact predicates, and `BigInt` is
  available if a plan is ever measured that needs more precision than either bound gives —
  this is a decision to wait for that evidence, not a claim that no plan could exceed it.
- **An FCA (formal concept analysis) catalogue audit** for the fixture/vocabulary tables.
  Needs a synonyms-version bump (`JUDGE_VERSION`/`SYNONYMS_VERSION`, see
  `docs/agents/iron-laws.md`) to compare against, which this work does not have a reason to
  take on its own.

## Prior art, cited by name

- **Spatter** (Deng, Mang, Zhang, Rigger — PACMMOD 2024) — metamorphic testing of spatial
  database engines: an input is transformed by an affine map and the engine's answer is
  checked for agreeing with that map, restricted to INTEGER matrices to avoid float false
  positives; it found 34 real bugs this way. This is the precedent for the equivariance
  oracle (§3) — the same idea, one map at a time from D4 rather than affine in general —
  **not** for layout synthesis.
- **Mohri (2002)**, "Semiring Frameworks and Algorithms for Shortest-Distance Problems" —
  the selective/isotone/monotone conditions `paths.ts` states and checks.
- **Sobrinho (2002)**, "Algebra and Algorithms for QoS Path Computation and Hop-by-Hop
  Routing in the Internet" — a second, independent source for the same conditions, and for
  the theorem that isotonicity is necessary and sufficient for a label-setting (generalised
  Dijkstra) search to be correct. `test/semiring.test.ts` does not pin that theorem (a test
  cannot pin an "if and only if"); it pins the four named semirings' laws and the
  shortest-widest counterexample, the textbook non-isotone case.
- **Szalinski** (PLDI 2020, uwplse) — rewrites flat, unrolled CAD programs into loops via
  equality saturation plus "inverse transformations" that recognise an arithmetic
  progression in a sequence of translated/rotated copies. This informed the DESIGN of
  `reroll()` (`src/reroll.ts`) — propose a rewrite, prove it, without adopting an
  e-graph (see "Rejected" above) — not the statement printer.
- **Hillier & Hanson (1984)**, *The Social Logic of Space* — the permeability-graph reading
  behind `src/analyze/syntax.ts`'s depth/RA/RRA/integration facts.
- **Stiny / Krishnamurti** — the concrete debt is Krishnamurti's maximal-line normal form
  (Krishnamurti 1980; `src/analyze/symmetry.ts`'s header cites it by name), which is what
  lets the `shell` symmetry layer merge collinear same-thickness wall segments before
  comparing, so how an author split a wall into statements does not change its reported
  symmetry.

## Honesty

This is, as far as searched, the first application of an explicit, law-tested D4 ⋉ Z²
algebra layer *in a tool of this kind* (a declarative floor-plan compiler). It is not a new
technique in the general sense — group actions, semirings and label-setting search are all
textbook — and this ADR does not claim otherwise.
