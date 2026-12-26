# 33. `keep`: declared invariants, checked by the compiler, never solved

- **Status:** Accepted 2026-10-26 with the PR that builds the statement and its law (plan-soundness
  programme; `docs/plans/plan-soundness/README.md` §6 and §7 row 6). The design record and the
  as-built notes are internal planning notes. Decision 6 (the `--facts depends`
  rows and `arch impact`'s keeps) and the Plan JSON note are built by a second change.
- **Date:** 2026-10
- **Relates to:** [ADR 0004](0004-relational-placement-not-optimizer.md) and
  [ADR 0006](0006-solver-as-explicit-transform.md) (no solver inside `compile()`; a solver is an
  explicit transform), [ADR 0005](0005-no-invisible-architect.md) (refuse, never choose),
  [ADR 0016](0016-component-instances-and-frames.md) (an instance is closed),
  [ADR 0022](0022-exact-decisions-and-bounded-input.md) (exact decisions, counted budgets),
  [ADR 0028](0028-rooms-primary-derived-walls.md) §2 (the datum vocabulary a keep reads),
  [ADR 0029](0029-furniture-relations.md) (a declaration lint checks: `clear front`),
  [ADR 0032](0032-taste-separate-score.md) (the validity cap), [ADR 0024](0024-finish-as-explicit-transform.md)
  §6 and [ADR 0025](0025-furnish-as-explicit-transform.md) §7 (the never-worse law)
- **Scope:** one control statement, `keep`, with seven forms and three grades; its evaluation inside
  `compile()`; one compile-channel warning, `W_KEEP_VIOLATED`, and six refusal codes; a `keeps` fact
  in `describe()`, `validate --json`, `describe --facts depends` and `arch impact`. A plan with no
  `keep` compiles, describes, lints, validates and reports impact byte for byte as before. A plan
  whose keeps are all accepted, and which resolves within the step budget, draws, lints and resolves
  every element exactly as the same plan without them. A refused keep is a compile error, which
  stops lint, `describe()` and `finish` as any compile error does.
- **Numbering:** a new number rather than an addendum to ADR 0028, because a keep derives no
  geometry: what it decides is where a declared invariant is checked and reported, across
  `validate`, `next`, the taste cap, the never-worse law and the solver seam. 0030 and 0031 are
  reserved by the archlang-3d drafts (`docs/plans/archlang-3d/`).

## Context

Nothing in an ArchLang source says "this must stay". The plan-soundness programme's hold-fixed
ladder (the brief's numbers, then the lot, party walls, structural axes, shafts, wet stacks, and so
on down to annotations) is enforced by hosting and by `arch impact`'s report, and the third
mechanism it names, a declaration, does not exist.

The widening drill shows the cost (`test/plans/plan-soundness/repro/widen-before.arch`, `archlang
impact … --set AW=4500`). The living room grows by 500 mm, the bedroom placed `right-of` it moves
with it, and the partition between them, written at fixed coordinates, stays where it was. The
report lists three lint symptoms on the bedroom (no wall between the rooms, no door, floor outside
the shell) and nothing that names the cause, because the partition depends on nothing and so is
never "held". The first-contact audits found the same shape across storeys three runs in a row: an
upper partition over the middle of a hall, a first floor 100 mm wider than the ground floor because
`grid 100` snapped a size, and a first floor whose partitions stand on no wall below. No rule reads
any of them.

Every comparable system lets the author state an invariant: Revit's locked dimensions, FreeCAD's
and SolveSpace's sketch constraints, and IFC's `IfcObjective` with its `IfcConstraintEnum` grade
(HARD "must be followed rigidly", SOFT "should be followed", ADVISORY). Those systems *solve* their
constraints. ArchLang cannot inside `compile()` (ADR 0004, 0006), and does not need to: what is
missing is the check, and a residual that says by how much and which way.

Optional declarations are not used by cold authors (a `facing` clause appeared 0 times in 12
cold-authored plans), so a keep is not expected to lower first-contact defect counts unless a brief,
a reviewer or an authoring role writes it. Its use is in the change loop and in briefs that bind a
number.

## Decision

1. **`keep` declares an invariant that `compile()` checks and never solves.** It draws nothing and
   moves nothing: every element resolves exactly as it would without the keep, and the drawing is
   the same. It is a control statement, not an element (no id, no `drawCost`, outside
   `MAX_ELEMENTS`).

2. **Seven forms, each one exact measure on the resolved plan:**

   ```arch static
   keep align <d> <d> [<d> …]                  # one line: v(di) − v(d1) = 0
   keep equal width|depth <t> <t> [<t> …]      # one extent: m(ti) − m(t1) = 0
   keep offset <x> from <d> <mm>               # (v(x) − v(d)) − mm = 0
   keep min clear <room> <mm>                  # clear span − mm ≥ 0
   keep on axis <label> <wall>                 # v(wall) − v(axis) = 0
   keep stacked <id> on levels <n> <n> [<n> …] # footprint edges equal across storeys
   keep fixed <d> at <mm>                      # v(d) − mm = 0
   ```

   A datum `<d>` is a rectangular room's edge or centre (`r.left`, ADR 0028 §2), `axis <label>`, or
   a straight wall (or `<wall> segment <n>`) read as its centreline. A keep reads a datum exactly as
   an expression in the plan would: grid-snapped, as ADR 0028 §2 resolves it. The residual, the
   difference of the values the keep compares (and its own `<mm>`), is then put on the 0.001 mm
   lattice once, by sign-symmetric rounding (`sign(v)·round(|v|·1000)/1000`), and compared in
   lattice integers without tolerance; a difference with a centre on either side is compared at
   twice its value. (Amended 2026-10-26 by the second change: as accepted, each value was rounded and then
   subtracted, which could report 0.001 mm between two values 0.0005 mm apart, or hide it.) A
   keep's own `<mm>` is **never grid-snapped**. A target is an authored id. The residual
   is signed (`+` is right or below, `+y` down; for `min clear`, `+` is margin), in mm. `stacked`
   compares each element's resolved `at` + `size` rectangle; `offset` reads a piece of furniture at
   its footprint rectangle's own centre. `min clear` measures the widest free span between the bodies
   (± t/2, on the joined wall outline) of the straight walls that span the room's whole extent, on
   each axis, counts every wall body whatever its `height` (heights measure nothing), and reports the
   walls it could not read.

   *Amended 2026-12-23 (oblique walls):* `align` and `offset` also read a straight **oblique** wall
   (or segment), on its normal: its value is its signed distance from the origin across the line,
   `+` to the right (the normal is the wall's direction on the 0.001 mm lattice, reduced by the gcd
   and turned a quarter so its x is positive). Two lines compare only when they run the same way:
   both vertical, both horizontal, or oblique with the same reduced normal, decided on lattice
   integers, so parallel is exact and never a tolerance. An oblique wall's own ends are put on the
   lattice before its distance is read, so the wall reads the same whichever end is written first.
   The distance is taken in `+ − × ÷ √` (ADR
   0022 §2) and the residual is put on the lattice once, as for any other line; a point (an opening's
   or a piece's centre) is compared at 0.001 mm there too, not at the 0.0005 mm of a centre on an axis. An
   opening on a wall parallel to the line is read as that wall's line, whose ends went on the lattice.
   A distance across an oblique wall is seldom on the lattice, so the static facts add up the
   roundings: a conflict is claimed only beyond half a lattice unit per distance on the path, and
   nothing is `implied` or `redundant` but by a keep on the same two targets. `fixed` and `on
   axis` still refuse an oblique wall (it has no x or y), with the message they gave before; a
   static fact's `axis` names the normal (`n(4,-3)`). No plan that compiled before reads
   differently: every keep this admits was refused with `E_KEEP_MEASURE`.

3. **Three grades, monotone in every consequence. `hard` is the default.**

   | | `hard` | `soft` | `advisory` |
   |---|---|---|---|
   | compile channel | `W_KEEP_VIOLATED` when broken | — | — |
   | `validate --strict` | fails | passes | passes |
   | `validate --json` `next` | tier `warning` | tier `intent`, after the brief's gating items | never |
   | `describe()`, `validate --json`, `arch impact` | reported | reported | reported |
   | no-worse law of every source-rewriting transform (`finish`, `furnish`, `repair`, fix-apply, `reroll`) | counted | not counted | not counted |
   | taste cap, `lint()` | never | never | never |

   A broken hard keep means the source does not resolve to what it declares, so it ranks with the
   other compile-channel warnings ahead of validity, as plan-soundness D13 orders `next`. A keep is
   never a lint rule: lint's validity layer judges whether geometry contradicts itself, a keep
   records the author's contract, and a soft keep in lint would gate `--strict` and the never-worse
   law exactly as a hard one does while capping taste where a hard one does not. No grade caps taste,
   because the cap reads validity-layer lint codes only (ADR 0032 decision 4).

4. **Evaluated once, last, on the step meter.** A storey's keeps are evaluated after its resolution
   has finished (groups, `facing`, frames, openings, cross-element checks), in source order, and on
   a `paper` plan in the drawn pass only. Root-level keeps are taken out of the statements every
   storey shares before the storeys are built; `stacked` is evaluated after the last storey. Each
   keep is charged at expansion (one step per target, where `E_KEEP_LIMIT` is counted) and once
   before its measure (`1 + targets`, or its share of the wall scan for `min clear`), on
   `MAX_EVAL_STEPS`; the per-storey indexes the measures read are built and
   charged once. The storeys share one step counter, and the `stacked` pass continues it. There is
   no iteration and no fixed point. A result is stored beside the resolved plan, never on an element
   or on the memoised AST. A plan that crosses the step budget inside its keep pass, the `stacked`
   pass included, stops with `E_STEP_LIMIT` and is unresolved, as any plan that crosses it is.

5. **Refusals are typed and never chosen around.** `E_KEEP_TARGET` (an unknown, auto-id'd or
   unplaced target, an undeclared axis, a missing level), `E_KEEP_MEASURE` (no such measure: a
   polygon or circle room, mixed orientations, a curved or multi-segment wall, an opening's depth),
   `E_KEEP_SELF` (a target compared with itself), `E_KEEP_PLACEMENT` (inside a `component`;
   `stacked` inside a `level` or on a single-storey plan; another form at the root of a multi-storey
   plan, raised once and without a level), `E_KEEP_VALUE` (a length outside `MODEL_RANGE_MM`, a
   `min clear` ≤ 0), `E_KEEP_LIMIT` (more than 1,000 keeps, or more than 64 targets in one; raised
   once, every later keep dropped while still charged). Each is a compile error, as every refused
   statement's code is. Every `E_KEEP_*` and `W_KEEP_VIOLATED` message is id-free: rooms and walls
   are named by the shared phrase builder (`src/naming.ts`), and the ids and datums as written go in
   the first hint. The grammar is unambiguous by rule: a trailing grade word is always the grade, a
   value is the longest complete expression, and only `keep` is reserved (`min` stays the built-in).
   A keep defines no value, so keeps cannot form a cycle. Two keeps that contradict each other are
   both legal: both are measured, at least one reports, nothing moves.

   *Amended 2026-12-26 (keeps in components):* a `keep` inside a `component` is no longer refused. It is
   read in the component's own frame and measured once in each placed copy, where the plan draws that
   copy's elements, and its diagnostic names the copy. A keep of a component called without `place` is
   checked in the plan that calls it, on that plan's coordinates and axes. Still refused, as
   `E_KEEP_PLACEMENT`: in a placed component, a keep that names a positioning axis (`on axis`, or an
   `axis` target of any form), and in any component, `stacked` and every `keep site`. A placed copy
   carries no axis, and a component no storey and no lot.

6. **Static facts, reported, never acted on.** `describe --facts depends` lists per keep its
   targets, the bound names it constrains, its equation count, which of its equations the source
   already implies (a relational placement, a wall written on a datum) or another keep implies, and
   the keeps or statements it conflicts with, decided exactly on the declarations alone. A source
   implication is entered only when it survives grid snapping: the datum is an edge, never a centre,
   and every literal of the implying statement is a multiple of the grid. `arch impact` matches keeps
   by storey, text and occurrence, and lists keeps that broke, held while a target moved, healed,
   were added or were removed, each with its residual before and after (as built by the second change, a keep's
   targets are compared on its own storey, so an upper-storey keep is read like a ground-floor one;
   `impact`'s `changed` and `held` are the lowest storey's, and `other_storeys` gives those of the storeys above it); it reports
   `W_KEEP_VIOLATED` there rather than twice. The solver that would
   act on these facts stays an explicit transform (ADR 0006).

7. **The byte-identity law is pinned in two strengths.** Weak: a plan with no keep is unchanged in
   every storey's SVG, `describe()` (with and without `--facts depends`), `lint()`,
   `compile().diagnostics` and its order, `validate --json` and `impact --json`, against a baseline
   taken before code lands. Strong, for accepted keeps on plans within the step budget: a plan with
   keeps, compared with the same source with each keep's bytes blanked by spaces (newlines kept, so
   every later span, line and column stays put) inside the test, has the same SVG and `lint()`, the
   same `describe()` once the `keeps` key, `depends.keeps` and the `W_KEEP_VIOLATED` rows of its
   diagnostics are removed, and the same `compile().diagnostics` once the `W_KEEP_VIOLATED` rows are
   removed; with every keep holding, the diagnostics are the same with nothing removed. The D4
   equivariance law is checked through a source-level transformer of keeps (datum words, measure
   words and axes mapped by the turn or mirror), comparing residual sets unordered; the component
   route of the D4 oracle does not apply: the law here is of keeps written at plan level. *(Amended 2026-12-26: the
   reason given was that keeps are refused inside components. They are not, decision 5; a component's own keeps are
   checked against a plan-level oracle in `test/keep-component.test.ts`.)* As built, the law is stated over single-storey plans whose keeps name no axis and whose datums include no half-grid centre: a placed frame carries no positioning axis and no storey, so axis keeps and `stacked` keeps have no image under the instance route (a whole-plan transform would carry them), and the language's `snap` rounds a half toward +∞ (`Math.round`), so a mirrored half-grid centre snaps one grid away from its image: the fault is in snapping, not in the transformer.

   *Note, 2026-12-25 (a fact, the decision is unchanged):* the snap now sends a half away from zero,
   so that a plan and its mirror image snap to mirror images, and the law covers a half-grid centre (`test/keep-corpus/grid50-cx.arch`),
   turned and mirrored about the origin. About any other point a half step is not on a line of
   symmetry of the snap, so the law is not stated there. Axis keeps and `stacked` keeps are still
   outside it, for the reason above: the instance route carries no axis and no storey.

   *Amended 2026-10-27 (plan-soundness D24, ratified by delegation at the owner's request, D18):* the
   weak law's baseline (K1, `test/keep-byte-identity-baseline.ts`) is no longer only the one taken
   before code landed. A PR that moves a hashed output for a reason that is not `keep` re-takes the
   whole table with its generator (`test/keep-weak-law-gen.ts`), never by hand, records why in the
   table header and lists the moved files in its commit. A PR that touches keep code (`src/keep.ts`,
   the keep branch of `src/analyze/depends.ts`, `src/impact.ts`'s keep handling) may not re-take K1, so
   a keep change is still measured against a baseline taken without it. The three re-takes before this
   amendment comply: `4f5f456e` (17 files moved), `ade61803` (72 moved, 4 added) and
   `8a9533de` (5 moved); none of these commits touched keep code. Reversed if a re-take lands in a PR that
   touches keep code.

## Consequences

- An author, a brief or a reviewer can write down what must stay, and an edit that breaks it is
  named at the point of change with how far and which way, instead of through its symptoms. In the
  widening drill, `keep align a.right b.left p` turns three lint symptoms into one warning that says
  the partition is 500 mm left of the room edge.
- Stacking across storeys becomes checkable for rooms and shafts (`keep stacked`). Partitions over
  walls below need level-qualified datums, a later card.
- `lint()` never reads a keep, so no keep moves the lint output of any plan, and the drafting-layer
  carve-out of the drawing-change law is never touched by one.
- A soft keep never blocks shipping; an advisory keep is information only. An author who wants a
  keep to gate leaves the grade off.
- `keep` becomes a reserved word; the form words and grades after it are contextual, so no plan that
  uses `soft`, `fixed` or `stacked` as a name changes meaning. Plan JSON drops keeps, as it already
  drops axes, until a consumer needs them, and the export says how many it dropped.
- The spec gains one grammar line (483 UTF-16 units as built, with its newline; the design counted 432,
  and `spec.llm.md` is 29,815 units, 185 under its cap), paid for by cutting drawing-only prose from the
  `door`, `outdoor` and `height` lines; the language reference keeps that prose.
- `arch solve` gets its input: declared equalities, an inequality, grades that map to IFC's, and the
  static redundancy and conflict facts.

## Alternatives considered

- **Solve the keeps in `compile()`** (FreeCAD, SolveSpace, Revit): refused by ADR 0004 and 0006. A
  solved keep would move geometry the source does not state, and an over- or under-determined set
  would need a choice.
- **Report every grade as a lint rule** (the original research sketch): lint would read declarations
  that are not plan soundness, `--strict` and the never-worse law could not tell hard from soft, and
  the taste cap would rank a soft keep above a hard one.
- **An addendum to ADR 0028**: 0028 decides derived geometry; a keep derives none, and its decisions
  touch five other records.
- **`keep fixed` without a value** (checked only between two versions): `compile()` could never find
  it broken. With `at <mm>` every form is checked in every compile.
- **A static conflict warning** (`W_KEEP_CONFLICT`): a contradictory set already shows up as a broken
  keep with its residual, and the fact names the set; a second code would report the same problem
  twice.

## Reverse if

- A re-measure shows authors fixing lint warnings while leaving broken soft keeps they wrote: then a
  soft keep gains a lint presence that neither gates nor caps, decided again against decision 3.
- Hard keeps are seen failing `--strict` on plans whose authors meant them as notes: then the
  default grade becomes `soft`.
- A corpus plan crosses the step budget in its keep pass: then keeps move to a separate counted
  budget that skips visibly, as the taste score's does.
- Review of the implementation finds no decision here beyond ADR 0028's vocabulary: then this
  record is folded into 0028 as a dated amendment before it is accepted.
