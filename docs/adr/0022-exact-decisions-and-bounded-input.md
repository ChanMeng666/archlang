# 22. Exact decisions, measured determinism and bounded input

- **Status:** Accepted
- **Date:** 2026-10
- **Scope:** the number domain and resource bounds of `compile()`, the parser's handling of
  malformed input, the geometric predicates that decide a diagnostic, multi-storey
  reachability and circulation, `diffPlans`, and the eval's statistics. Three new catalogued
  errors (`E_NON_FINITE`, `E_ELEMENT_LIMIT`, `E_LAYOUT_UNPLACED`) and, by the addenda,
  `E_OUT_OF_RANGE`, `E_RUN_TOO_LONG`, `E_STEP_LIMIT` and `E_DRAWING_LIMIT`, and the warning `W_LABEL_LIMIT`; no language
  syntax change.

## Context

[ADR 0020](0020-algebraic-core.md) made the plan's symmetry group and path algebra explicit and
law-tested. This round asked the same question of the mathematics outside algebra — linear
algebra, graphs and flows, computational geometry, topology, order theory, logic, formal
languages, optimisation, numerical analysis, combinatorics, information theory, statistics,
evacuation, daylight and bidirectional editing — and kept only what lands on a reproduced
defect, a duplicate implementation or a capability someone needs. The axonometric view was
not studied: it is deprecated ([ADR 0021](0021-plan-first-view-deprecated.md)).

An audit of the code, then a red-team review that reproduced each finding through the built
CLI before any change, found that the places the code already believed correct were the weak
ones:

- **`compile()` threw on user input**, against its contract: a 400-digit literal became
  `Infinity` and then `RangeError: Invalid array length`; a `NaN` index threw a `TypeError`; a
  thousand coincident rooms produced 499,500 overlap warnings; 4,000 nested parentheses and
  `max(…)` over 200,000 arguments overflowed the stack; a 10^12 mm wall with a door exhausted
  memory.
- **The parser dropped input silently**: nothing after the plan's closing `}` was read or
  reported, and recovery from a failed statement could close the plan at a nested `}`.
- **Decisions rested on approximations**: the arc-radius check used `Math.hypot`, which is not
  correctly rounded, and refused exact semicircles; the door-swing check sampled nine points
  per arc and missed a 90,000 mm² overlap; a circle room walled by arcs was measured against
  its 48-gon and read one facet open. The stated tessellation error was understated (R/1400 and
  0.14 % for R/467 and 0.29 %), and the bench measured label placement rather than the joinery
  it was cited for.
- **Fixpoints and orders leaked**: vertical reachability ignored which room a stair stands in;
  intent `reachable` read the lowest storey only; an upper floor had no circulation facts at
  all; a doorway's carve depended on the order its points and connectors were visited;
  relational layout placed a failed room's dependants at `(0,0)`; `diffPlans` paired
  positional auto ids, so one inserted room shifted every neighbour.
- **Nothing compared engines.** CI pinned digests on V8 across Node versions; SpiderMonkey and
  JavaScriptCore, which run the same core in the playground, had never been compared.
- **The eval's feasibility proof summed floors** that one room can satisfy together, and live
  rates carried no interval.

## Decision

### 1. Where the geometry is exact, decide exactly

A diagnostic that answers yes or no is decided by an exact predicate wherever the inputs allow
one, not by sampling and not by a tolerance chosen after the fact.

- **Arc radius**: endpoints and radius are quantised to the 0.001 mm lattice (the precision the
  formatter prints) and `4R²` is compared with `DX² + DY²` in `BigInt`
  (`arcRadiusCompare`, `src/geometry/arc.ts`). An exact tie is built as the exact semicircle.
  The `E_ARC_RADIUS` and `E_ROOM_ARC_RADIUS` fixes preserve both endpoint expressions.
  They check the printed radius after grid snapping against the resolved chord and replace only
  the radius expression, adding a space after `radius` if needed. Coincident endpoints get no edit.
  Pinned by `test/arc-radius-exact.test.ts`.
- **Door swings**: `swingsCollide` (`src/geometry/swing-overlap.ts`) decides with the separating-axis test over
  the two sectors' finite candidate set (`sectorsObstruct`): a separating gap is clear, contact
  is measured only between collinear faces, and nothing is sampled. On axis-aligned whole-mm
  geometry the test is exact; on an oblique wall it reads within `VERTEX_EPS`, the vertex
  tolerance that already existed. Pinned by `test/swing-exact.test.ts` (the counterexample, a
  superset law against the frozen old predicate, an independent clipping oracle).
- **Circle rooms**: enclosure is the angular coverage of concentric `arc` walls
  (`largestPerimeterGapCircle`, `src/analyze/perimeter-gap.ts`), so the answer does not depend on the
  tessellation step. It is not an integer predicate: two `atan2` calls per arc are made and
  documented, and the result is compared with a whole-millimetre threshold. Pinned by
  `test/circle-enclosure.test.ts`.

### 2. An exact tie is decided in `+ − × ÷ √`, integers or `BigInt`

ECMA-262 specifies the four operations and `Math.sqrt` exactly; `hypot`, `atan2`, `sin`, `cos`,
`log2` and `pow` are implementation-approximated. Where a verdict turns on an exact tie (an
arc radius equal to half its chord), this round decides it with exact arithmetic only, and the
arc check stopped using `Math.hypot` for it. The rule is that narrow, and the other two
decisions say how they depart from it: the swing test normalises its candidate axes with
`Math.hypot` (through `unit`) and reads a tie within `VERTEX_EPS`, exact on axis-aligned
whole-millimetre geometry; the circle-room measure makes two `atan2` calls per arc and compares
a length with a whole-millimetre threshold. The existing transcendental calls were NOT swept:
whether to replace them is decided by measurement (§3), and the measurement did not motivate
it.

### 3. Determinism across engines is measured, not assumed

`npm run digest:engines` (`scripts/engine-digests.ts`) runs the built core in Playwright
Chromium, Firefox and WebKit, rebuilds the byte-identity payload from the same functions
(`test/helpers/byte-identity-payload.ts`) and compares each engine's digests with Node's and with the
pinned baseline. The nightly `cross-engine` job runs it as an advisory signal that never fails
the night. Measured: 172 of 172 digests identical (86 plans × 2 payloads) in all three engines
and on Node, when the harness landed and again with every change of this round merged. It
compares output bytes after the compiler's rounding, so a transcendental difference that never
reaches an exact comparison is invisible by design; Playwright WebKit on Windows is not Safari.

### 4. The number domain and every resource bound are catalogued diagnostics

The inputs found to make `compile()` throw, hang or exhaust memory no longer do, and each
bound is reported by a catalogued code, never a silent truncation. This is not a proof that
no input can: the absurd finite magnitudes first left open here (a stair 10^12 mm long, a `dim`
at 1e308) are closed by the modelling range in the addendum below; what remains is in backlog M.1.

- **`E_NON_FINITE`**: a literal, an arithmetic result or a derived quantity (an element's
  extent, a room's area, the total area) that leaves the finite doubles; a literal or result is
  replaced by 0 so the plan still resolves and reports. `fmt3`'s `"0"` for a non-finite number
  stays only as a backstop (`src/num-format.ts`), and a finite value too large to scale is
  printed as itself.
- **Nesting**: blocks and expressions deeper than 256 (`MAX_NEST_DEPTH`) are an `E_PARSE`.
  Evaluation and expansion share one stack budget (`MAX_STACK_UNITS`, `src/expr.ts`), decided
  by measurement: overflow capacity was bisected cold on Node, Node workers and
  Chromium/Firefox/WebKit workers, and the budget is the smallest capacity over 1.5, the same
  on every host. The rule is what is re-run when an engine changes.
- **Size**: at most 5,000 elements per storey (`MAX_ELEMENTS`, `E_ELEMENT_LIMIT`); at most 200
  listed overlap pairs (`MAX_OVERLAP_PAIRS_LISTED`) and one counting warning; a spatial-index
  cell index of 2^52 or more is overflow (`src/geometry/grid-index.ts`).

Pinned by `test/non-finite.test.ts`, `test/element-cap.test.ts`, `test/grid-index.test.ts` and
`test/huge-coordinates.test.ts`. A modelling range (2²⁵ mm, the bound under which ADR 0020
measured `orient2d` exact) was left to the owner and is adopted in the addendum below; a global
evaluation-step budget is still left to the owner (backlog M.2).

### 5. A parse consumes the whole file, and recovery is measured

Content after the plan's closing `}` is an `E_PARSE` (`E_IMPORT_PARSE` in a module), so
`format()` refuses the file rather than rewriting it without the tail. Recovery after a failed
statement reads the file's indentation, a local signal no brace far away can move, and its
quality is a metric with floors that may only rise: every statement of a frozen corpus is
fingerprinted and mutants (a dropped `}`, a deleted token) are scored on how many survive
(`test/helpers/recovery-metric.ts`, `test/parser-recovery-metric.test.ts`, `test/recovery-corpus/`).
The metric was written before the recovery change and shows the loss it fixes.

### 6. Fixpoints and carves do not depend on order

- **Vertical reachability** is a Kleene fixpoint over `(storey, room)`: a shaft relays only from
  a room walkable on its own storey. The room search is injected (`StoreyRoomReach`,
  `src/vertical.ts`) and must be monotone in its seeds, which any graph search is; that is what
  makes the fixpoint well defined and order-independent. `verticalReach` takes it as an
  optional third argument, so the public call is unchanged without it.
- **Arrivals**: a run arrives on a storey when a neighbouring stop is reachable in the same
  building graph with that storey taken out (`arrivalRuns`), a property of connectivity, not of
  declaration order ([ADR 0008](0008-circulation-as-facts.md)'s addendum).
- **Doorway carve**: every connector's seeds are read from the nav grid as it stood before any
  connector carved, so point order (which a turn reverses) and connector order commute with
  the carve (`buildGrid`, `src/analyze/circulation.ts`; laws in
  `test/equivariance-corpus.test.ts`). A connector's inward walk to its seed stops at the
  room's first eroded floor cell, so a carve can no longer stamp a doorway's width past
  furniture or a stair (`test/carve-inward-walk.test.ts`).
- **Shaft landings** are decided on the plan's geometry (floor just beyond the head of the
  flight that nothing covers), not on grid cell centres, so a landing does not read open in one
  frame and covered in a turned one; multi-storey plans gain an equivariance law
  (`test/shaft-equivariance.test.ts`).
- **Relational layout** propagates a failed set: a dependant of a failure or a cycle is
  `E_LAYOUT_UNPLACED`, and only rooms on a cycle are `E_LAYOUT_CYCLE` (`src/layout.ts`,
  `test/relational.test.ts`).
- **`diffPlans`** pairs rooms whose ids are auto on both sides by a label unique on both sides,
  before the id. The rule reads both sides identically, so the diff stays antisymmetric
  (`test/diff-laws.test.ts`).

### 7. Constants and statistics are derived, not asserted

The tessellation error (sagitta R/467, area 0.29 %) is derived from `ARC_STEP_DEG` by a law
test that pins every place it is quoted (`test/arc-tessellation-error.test.ts`). The eval's
`proveInfeasible` takes the binding floor per concept and never sums floors one room can meet
together (`eval/fidelity.ts`); live rates carry a Wilson 95 % interval (`eval/stats.ts`), the
interval recommended for small binomial samples. A performance change is accepted only with an
equivalence oracle holding the old implementation verbatim (`test/reroll-findrun-oracle.test.ts`,
`test/interner-oracle.test.ts`) and a byte-identical corpus.

## Consequences

- **Good.** `compile()`'s "never throws" contract is now tested against the inputs that broke
  it. The arc check decides its tie exactly, the swing check no longer samples, the circle
  measure no longer depends on the tessellation, and each transcendental call left in them is
  documented where it is made. Cross-engine agreement is a number from a script, watched
  nightly.
- **Cost: behaviour changes**, each in `CHANGELOG.md`: a plan past 5,000 elements per storey,
  a recursion past the stack budget (`n + sum(n - 1)` is accepted to about 110 calls, where the
  512-call cap alone accepted more but could overflow) or nesting past 256 now fails with a
  diagnostic; a file with trailing content no longer compiles; three examples' upper storeys
  gain circulation facts and `hillside-villa` six `W_PATH_TOO_NARROW`; `hexagon-pavilion`'s two
  oblique-portal galleries walk 8800 instead of 9800; intent `reachable` fails a storey with no
  way in; furniture within the body radius plus the distance to the first free cell's centre
  of a doorway's face leaves the room behind it `blocked`. That distance depends on where the
  wall falls on the walk grid (0 < δ ≤ one cell), so the threshold is not a constant: 400 mm for
  a 100 mm partition on the 100 mm grid, 388 mm on a plan with 108 mm cells
  (`test/carve-inward-walk.test.ts`).
- **Cost.** One more bound per resource to keep calibrated. The stack budget's table is in
  `src/expr.ts` and goes stale with engines; the rule is what to re-run.
- **Open** (`docs/backlog.md`, section M): a global step budget, the limits of shaft-walked
  storeys (a sampled landing probe among them), the corpus oracle's exclusion of `level` plans,
  and the observations the audit re-verified (formatter precision, half-up grid snap, collation-dependent catalogue
  order, rename and assignment targets, the detour ratio's metric, an occupancy page-order tie,
  `suggestTopology` on upper storeys, an unbounded acute roof mitre).

## Rejected (recorded, not built)

- **Exact projective predicates** (backlog 6.5) stay rejected, consistently with this ADR: the
  decisions made exact here needed integers, `BigInt` and squared lengths, which rely only on
  IEEE-exact `+ − × ÷ √`. Plain-double `orient2d` is exact on integer coordinates below 2²⁵ mm
  (ADR 0020). Adaptive predicates would matter for non-integer inputs, and the one decision
  here that meets them (the swing test on an oblique wall) reads its tie within the existing
  `VERTEX_EPS` instead, with no observed defect to motivate more.
- **A whitelist guard on transcendental calls.** About 45 legitimate `sin`/`cos` sites; a guard
  would only freeze exemptions, and no failure was observed.
- **Rewriting `applyFixes`.** Nobody applies 2,000 fixes at once; 200 take about 22 ms, and the
  current form is the simplest that satisfies ADR 0020's commutation law.
- **Merging the three one-dimensional interval sweeps.** They answer three different questions.
- **Deduplicating `D4_MATS`** in `src/analyze/circulation.ts`: its element order feeds the
  label-point orbit's order, so a reorder could move a concave room's circulation.
- **The roof's mitre through `meetLines`.** Tried and reverted: about 11 % of decimal
  rectilinear rings moved by 0.01 in the SVG.
- **A corrected standard deviation in `eval/l2*.ts`.** That code is reference only and its live
  experiment is permanently declined; a source-normalising hash for the dataset had no reason.
  (2026-11-15: the owner has since ratified one live run of that experiment; see
  `docs/agents/iron-laws.md`. Its pre-registration states which σ it reads; the code's
  population σ is unchanged.)
- **A modular-coordination lint.** `grid` already snaps by construction; without one the lint
  would have to guess the module, choosing for the author ([ADR 0005](0005-no-invisible-architect.md)).
- **Linear programming, total unimodularity or Bellman–Ford in `arch repair`.** Its constraints
  are not all difference constraints (against-wall, swing sectors, the circulation guard), a
  second policy would result, and repair feeds the dataset's trajectories, which would move.
- **Compensated summation.** Areas are printed rounded; an ulp never changes a digit, and the
  shoelace sum is exact on integer millimetres within the plan sizes the language covers.
- **Spectral graph measures** (Laplacian spectrum, Fiedler vector, effective resistance): no
  floor-plan precedent was found in the search, the access graph has at most 17 nodes, exact
  integer connectivity facts say more, and an eigen-solver brings iteration and floats.
- **Visibility graphs and isovists.** O(N²) over about 20,000 cells is wrong for a synchronous
  compile, the reference implementation is GPL, and nobody asked.
- **Rectangular duals for layout generation.** They need a triangulated planar graph without
  separating triangles, which real access graphs are not, and they design for the author
  (ADR 0005).
- **A Datalog lint engine.** No maintainability evidence; it would be one more way to write a
  rule.
- **Incremental parsing, tree edit distance, Myers diff.** Parsing is 15–50 % of a compile,
  `.arch` is a shallow list keyed by ids so diffing is a matching problem, and changing the diff
  algorithm risks moving dataset rows.
- **Interval abstract interpretation of parameters.** It loses the correlation between variables
  (it cannot prove `x₂ − x₁ ≥ width`), so false alarms dominate; small-scope enumeration is
  more honest (deferred, below).
- **Evacuation-time models, sun paths, global label optimisation.** Respectively a step toward
  compliance claims, inexact trigonometry plus site data the language deliberately lacks, and an
  NP-hard problem with no failure evidence.
- **Topology through the joinery** (Betti numbers, Euler characteristic): the iron law forbids
  building the wall joinery to answer a `describe()` question. A winding-number point test is
  already equivalent to what is there.
- **`describe().freedom` as a rank**, a fixed-point or rational-number rewrite, and enumerating
  rectangular partitions for the dataset: no defect or consumer motivates them.
- **Bentley–Ottmann intersection, snap rounding in the interner, a DCEL that derives rooms from
  walls:** not taken this round. Backlog 4.1 lists a sweep line as a legitimate direction, but
  whether it beats the grid-bucketed pair scan at the corpus's size (about 1,000 segments at
  most) was not measured here, so it stays out until it is; any joinery change is held to "not
  one byte moves".

## Deferred (each needs a consumer or a measurement)

- **Egress facts** (opt-in `describe --facts egress`): room dominators, a door-disjoint second
  route, integer max-flow door capacity (which would also settle backlog 6.11's double door),
  the capacity left when any single exit fails (a minimum cut), exit separation. Fits ADR 0005 as facts, but has no consumer and is nearly constant on houses. (Since built, opt-in: the dominators and the door-disjoint second route. The capacities, the minimum cut and exit separation stay deferred.)
- **A daylight-ratio fact** from the height datum (glazing over floor area); no consumer, and
  the default for an unauthored height is undecided.
- **Roof ridges from the straight skeleton.** For an integer rectilinear outline the skeleton
  is exact on ½ℤ (event times are half-integers, no square root), but a roof plan is a second
  drawing and a new language form.
- **Dimension completeness** (backlog P2-8): which lengths no `dim` fixes, a set difference
  rather than a constraint solver's floating-point rank.
- **Replacing `hypot`/`atan2`/`log2`** at decision sites: not motivated by §3's measurement.
- **A deterministic `ownerOf(coordinate)`** for playground drag-to-edit (unique, shared,
  ambiguous or derived; only a unique owner auto-applied, proven with `diffPlans`).
- **Small-scope parameter enumeration**: compile a component over a small parameter grid and
  report the exact failing values, worded for that range only.
- **A clear-width decision by squared comparison**: whether a disc of width w passes a gap is
  decidable exactly with squared distances (and `BigInt` for large oblique values), where the
  nav grid quantises it today; no failure has been traced to the quantisation.
- **A per-brief cluster bootstrap for eval comparisons**: an observation only. Resampling the
  closed G1 comparison by brief widens its interval to include zero; G1 is not reopened, and the
  live report's Wilson intervals (§7) are the change this round made for small samples.
- **Smaller candidates without failure evidence yet**: interval-graph layering for
  `W_DIM_OVERLAP`, regular path queries over the access graph, bare-call component extraction,
  grammar-constrained decoding beyond the GBNF, a certified label point, a dataset entropy
  report, an arc edge under `roof overhang` (backlog 5.1).

## Prior art, cited by name

Only sources the research read in the original (paper or source code) are cited; a claim
known only second-hand is not.

- **ECMA-262** (the Number type and `Math` object): the four operations and `Math.sqrt` are
  correctly rounded; the other `Math` functions are implementation-approximated. The engines'
  own implementations were read: V8's `src/base/ieee754.cc`, SpiderMonkey's `js/src/jsmath.cpp`,
  JavaScriptCore's `Source/JavaScriptCore/runtime/MathCommon.h`.
- **Shewchuk**, adaptive-precision geometric predicates, and the `robust-predicates` package
  (Unlicense): considered for §1 and not needed on integer inputs (6.5 above).
- **Miller**, "Adding Error Bars to Evals" (arXiv 2411.00640), and **Brown, Cai & DasGupta
  (2001)** on interval estimation for a binomial proportion: the case for intervals on small
  eval samples and for Wilson over Wald.
- **Diekmann & Tratt (2020)**, CPCT+ error recovery, with tree-sitter and Lezer: read for §5;
  only the idea of a bounded repair verified by re-parsing carries over, as a direction for
  `arch fix`.
- **Cooper, Harvey & Kennedy**, "A Simple, Fast Dominance Algorithm", and networkx's
  `dominance.py`, node-splitting connectivity and Edmonds–Karp (BSD-3); Hopcroft–Tarjan
  articulation points: the deferred egress facts.
- **Aichholzer et al. (1995)**, **Barequet, Eppstein, Goodrich & Vaxman (2008)** and **Emiris &
  Katsamaki (2019)** on straight skeletons and L∞ Voronoi diagrams of orthogonal polygons: the
  ½ℤ exactness of deferred roof ridges. CGAL's implementation is GPL-3 and was used for ideas
  only.
- **Clipper2**'s offsetting (BSL-1.0): the reference miter policy for an acute roof corner.
- **Mapbox polylabel** (ISC): a label point with a certified error bound, unscheduled.
- **depthmapX** and **Turner et al. (2001)** (GPL-3): visibility graph analysis, rejected above.
- **Kleinberg & Tardos**, interval partitioning (earliest-start greedy uses exactly depth
  colours): the deferred `W_DIM_OVERLAP` layering.
- **ISO 129-1:2018 §4.1.1** (each dimension shown once): the deferred completeness fact;
  SolveSpace (GPL-3) and FreeCAD's PlaneGCS (LGPL-2.1) decide redundancy by floating-point rank,
  which is the approach not taken.
- **Szalinski** (PLDI 2020), Stitch and babble (MIT): program compression; `reroll()` already
  proposes and proves, and only bare-call extraction could stay byte-identical.
- **Sketch-n-Sketch** (PLDI 2016) and **Foster et al. (2007)** on lenses: the deferred `ownerOf`,
  deterministic where Sketch-n-Sketch chooses heuristically.

This ADR claims no novelty: every technique above is textbook or published, and where the
research found no precedent for applying one to floor plans it says only that none was found
in the search.

## Addendum (2026-10-02): the owner's four decisions

The questions this ADR left to the owner are decided. Each is measured in the cited tests; the
backlog holds the evidence.

1. **A modelling range of 2²⁵ mm is adopted** (`MODEL_RANGE_MM`, `src/num-format.ts`; the new
   `E_OUT_OF_RANGE`, which refines §4). It is checked once, after `place` frames and relational
   placement, and reported once per element, which is dropped together with its openings. North,
   hatch angle, `grid` and a `paper` plan's scale denominator have derived domains. A wall's hatch
   `scale` and a theme `lineWeight` are held by the tile and the pen they draw, not by a fixed cap,
   so a coarse `scale 10` on a house stays valid. A `stair`/`escalator` run of more than 1,100
   treads (about 308 m, `MAX_RUN_TREADS`) is the new `E_RUN_TOO_LONG`. The exceptions §4 listed are
   closed; the remaining sub-items are in backlog M.1. Pinned by `test/model-range.test.ts`.
2. **The far-seed stamp is dropped.** A key route starts, and a room is reached, on its floor
   (the cells walkable before any carve), so every path through a door crosses an opened cell
   that carries its width and the stamp could only cap paths that do not use the door. ADR 0008
   has the three measured steps. The front-door and shaft-landing stamps are unchanged.
3. **The R + δ `blocked` class stays** (Consequences, the doorway carve): furniture within R + δ
   of a doorway face leaves the room `blocked`. No one can stand in the doorway, and the old
   reading was the carve artefact. No code change.
4. **`spec.llm.md` headroom is restored by trimming provable duplication**, the rule the cap's own
   test states first, with no language fact removed. The cap stays at 30,000 characters.

## Second addendum (2026-10-02): the delegated decisions

The owner delegated what the first addendum left open (backlog M.1's sub-items and M.2). Each
is measured in the cited tests; the backlog holds the measurements.

1. **A `lineWeight` from the compile options is held like the source's.** `opts.theme`, or a
   theme in `opts.themes` the plan selects and does not override, is held to the drawn-pen rule
   by `compile()` (the pipeline, on the theme the drawing will use: `planTheme`,
   `src/scene-build.ts`). The value has no source span, so the one `E_OUT_OF_RANGE` is placed at
   the `plan "…"` header (`PlanNode.headerSpan`) and says the value came from the compile options;
   a value that is not a finite number is reported without being printed. `describe()` and
   `lint()` take no theme. Pinned by `test/model-range.test.ts`: the API and the source refuse at
   the same weight.
2. **A plan-level setting out of range is reported once per plan.** A theme `lineWeight` is
   checked once over the building (at the first storey whose pen leaves the range), and a report
   raised inside the `axes` block, the `site` block or the plan's `height` is kept once,
   untagged. Nothing else is collapsed: a statement written once and expanded on several storeys
   (a component placed on two floors) is reported on each, with its level. `north`, `grid` and a
   `paper` scale already were reported once.
3. **One evaluation-step budget across the whole resolution** (`MAX_EVAL_STEPS`, 5,000,000,
   `src/expr.ts`; `E_STEP_LIMIT`), a count and never a time, so `compile()` stays deterministic.
   A step is a unit of evaluator work bounded by a constant: an expression node, a statement, a
   loop iteration, a value or character produced, a binding copied, a hint's edit-distance cell, a
   diagnostic raised. Whatever builds a string is charged before it builds it, so no surface can
   allocate past the budget, and the walks over a value (printing, `==`) use an explicit stack, so
   an array nested 100,000 deep costs its items, never the JS stack. The counter runs across every storey (a storey starts where the one
   below stopped, a `paper` plan's geometry probes and drawn pass count into one total, and the
   start is part of the storey's memo key), and the crossing unwinds inside `resolve()` with an
   internal signal, so the plan resolves to no elements with `E_STEP_LIMIT` at the statement that
   crossed it. A plugin's nested `compile()` runs under a fresh budget of its own. The bound is
   1,005 times the largest corpus plan that compiles (the margin is measured against plans that
   compile; the catalogue's demonstrations of the other caps are 19 times under it); M.2's nested
   loops reach it in about a second. Pinned by `test/step-budget.test.ts`.
4. **One drawing budget over every storey, before rendering** (`MAX_DRAW_UNITS`, 300,000,
   `src/draw-budget.ts`; `E_DRAWING_LIMIT`, a new code because the total is across every kind,
   not one run), checked by `compile()` only: `describe()` and `lint()` draw nothing. The estimate
   is a tight upper bound per kind: each `ElementDef` declares its `drawCost` (a room 3, a door 5; since room-label leaders (ADR 0035) a named room whose label is not pinned 5, with a leader's line and dot,
   a run its treads, a fixture its own glyph, counted), plus one unit per point of its `bounds()`,
   plus each storey's plan-wide passes (`dims auto`, axes, the lot line, the tables); a kind with
   none is 72. A first version charged a flat 72 per element and refused real buildings, which is
   why the estimate is held from both sides: at or above what is drawn for every kind, fixture
   category and corpus plan, and its primitive part at most four times what is drawn over the
   corpus. The budget is derived from memory: each kind's densest shape at 300,000 units held at
   most 186 MB after collection and peaked at most 330 MB, and every one ran under a 512 MB heap.
   Pinned by `test/drawing-budget.test.ts`.
5. **Won't fix, recorded.** The total-area `E_NON_FINITE` branch stays as an unreachable
   backstop. `arch fmt`'s 0.001 mm canonical form below |n|·1000 ≤ 2^53 is the language's
   resolution (the lattice §1's arc check decides on), so a sub-micrometre literal printing 0 is by
   design. *Amended (backlog M.8, 2026-11):* that no longer holds for `arch fmt`. A literal
   off the lattice still resolves as written, so a 3 dp printer made a formatted plan draw, describe
   and lint differently (`1500.0049` printed as `1500.005`). `format()` now prints each literal
   losslessly (`fmtLiteral`, `src/num-format.ts`); a value with three decimals or fewer keeps its
   bytes. Annotation primitives (a door leaf, glazing, dimension ticks) may reach slightly past the
   range on an accepted plan; they are finite, and only bounds and measures are held.

## Third addendum (2026-12-15): caps charged while drawing

Delegated decision, 2026-12-14. This records what was built under that decision; it does not reopen the
decisions above.

1. **The drawing budget is unchanged.** Item 4 of the second addendum is still an estimate made
   before anything is drawn, over every storey.
2. **Four counts are charged while drawing, per storey, before each piece of work** (`src/draw-meter.ts`):
   - the wall joinery's classification, at most 24,585,000 units per storey. A unit is one read of an
     edge near a probe; each edge a containment test walks is an eighth of one, each group of
     coincident edges read is forty, and each edge put in the joinery's index is the larger of forty
     and the index cells it fills, charged before it is put there. The weights were measured so that a
     unit takes about the same time (70 to 100 ns on the measuring machine) whatever the plan's shape:
     a long wall wound edge by edge, walls piled over one another, or an ordinary building; an index
     cell takes about twice a unit;
   - the wall joinery's split phase, which cuts each wall edge where others cross it, at most 3,374,000
     units per storey: a unit per index cell an edge fills, an eighth of one, rounded up, per edge's
     candidate list, an eighth of one, rounded up per query, for each index cell, key or entry a query
     reads past its own cells, and a unit per pair intersected, each before its work;
   - the opening tags' placement, at most 2,960,000 obstacle cells and tests per storey, with or
     without a sheet;
   - the room-label relocation (`relocateLabels`), at most 147,002,000 reads per storey, charged at
     the rate the step meter charges ring reads: each place scored, floor test, grid cell and box
     its sums read is paid before it is done.

   Each storey counts afresh, in the plan view and in the `--view` drawing. Each count is also summed
   over every storey a compile draws and held to a whole-compile cap, at most 34,942,000 units of
   joinery classification, 3,374,000 of the split phase and 2,960,000 tag tests per plan and 742,112,000 reads of label relocation per run, charged
   before the work like the storey's. A storey or plan past any cap but the label relocation's is reported with the existing
   `E_DRAWING_LIMIT` at the plan header, naming the storey being drawn when it ran out (and, for a
   whole-compile cap, what the storeys before it counted), and nothing is drawn. Past the label
   relocation's cap `compile()` is not refused: it stops moving labels. A label it had placed but not
   moved stays where it is drawn. A polygon's label it had not yet placed stands at the polygon's centroid, which can
   lie off a bent outline: a surface's label and the area figure of a room with no name stay there, a named
   room's label is put back on its floor where there is a place for it, and a piece of furniture's label that
   does not fit is left out. One `W_LABEL_LIMIT` warning is returned at the plan header for each
   storey that met a storey's cap and once for the plan's cap, at the first storey that met it (owner ruling, 2026-12-16). `lint()` holds its own drawing to the label cap as to the
   others. Which cap a storey
   meets first can depend on the storeys before it; the storey named never does. `describe()` is not
   held by them, as by item 4; `lint()` holds the storeys it draws for its annotation rules to the
   same caps and skips those rules past one. The label cap is the same for `compile()` and
   `lint()`, so a storey `compile()` draws whole is one `lint()`'s drawing, drawn with the same options, accepts.
3. **Each cap is calibrated against the corpus, not derived from memory as item 4 is**: at least ten
   times the largest storey over the examples, the showcase, the fixtures and the plans the tests
   build, rounded up to thousands (the label relocation's largest storey, a living room 1.2 km long
   with 200 bedrooms under it, reads 14,700,184; its largest whole plan, the 24-storey tower,
   74,211,188). That largest storey counts 2,458,404 units of joinery and 295,996
   tag tests, and 337,396 units of the split phase. The whole-compile caps follow the same rule over
   the whole plan: the largest counts 3,494,160 units of joinery (a 24-storey tower of 200 flats a
   floor); no plan's storeys sum past the corpus's largest single storey of tag tests or of the split
   phase, so those two whole-compile caps are set equal to the storey caps (a whole-compile cap is
   never lower than its storey cap). The one input left out of the joinery maximum is a hostile plan
   a test builds to stop another budget (2,000 overlapping walls, 10,128,967 units); it stays under
   the cap too. Only constructed inputs reach any cap, such as walls stacked a millimetre apart by
   the hundred, one wall traced through about 5,000 or more points (the work grows with the points,
   whatever the wall's shape), or hundreds of windows at one spot. Pinned by
   `test/drawing-meter.test.ts`.
4. **Raising any cap is the owner's call; lowering one follows the standing rule for budgets.** The
   decision is reversed if a real user plan reaches any cap.
5. **Known gaps.**
   - Before the whole-compile caps, a compile was bounded only by storeys × cap (24 storeys just
     under the joinery cap took about 100 s); constructed plans of two or more such storeys, which
     compiled before, are now refused (owner ruling, 2026-12-15).
   - In the split phase a query that shares several index cells with an entry visits it once per cell
     but is charged once: 600 identical walls stay under the split cap and take about 3.6 s.
   - `lint()` holds the label total per run of its own drawing, not per rule. A plan of six storeys
     each at the label cap still compiles in about 8 s, most of it label relocation up to the
     run's cap, and lints in about 13 s, most of which is not.
   - Memory: the wall indices no longer take a compile past the 512 MB item 4 states. The storeys measured
     just under each cap peak at most about 0.3 GB above an empty compile (0.5 GB at the split cap and
     3.1 GB at the classification cap while the indices held an array a cell). A storey refused at either cap can still pass
     512 MB before it is refused, about 1.6 GB at the most measured: that is the cut edges and their
     groups, not the indices.
