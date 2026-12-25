# Feet and inches: the three checks before the seams (RM9.8a)

This note answers open problems 1, 2 and 5 of [`feet-and-inches.md`](feet-and-inches.md) § 9, which
ruling RM-D196 asks for before any conversion is threaded through the compiler. It was measured on
`main` `52e2fce2` (2026-12-25). It ships three things and converts no call site:

- `src/plan-units.ts`: the way in (`planLen` for a length, `planTol` and `planTol2` for a rounding
  allowance)
  and the way out (`mmOf`, `mm2Of`). Nothing in the compiler calls them yet, and for the millimetre
  each returns its argument itself.
- `test/plan-units.test.ts`: the exactness laws of § 2, each against `BigInt`.
- `scripts/unit-seam-inventory.ts` and its test: the count of § 1, repeatable on any commit.

No syntax, no range, no budget and no pinned value moves. Every metric plan is byte for byte what it
was, because no compiled path reads the new module.

## 1. Which numbers are lengths (open problem 1)

`npx tsx scripts/unit-seam-inventory.ts` sorts every numeric literal in `src/` by what its position
says about its dimension. The rules are in the script's header. They read syntax, so they are a first
sort and are wrong both ways: the "to read" figure is not an upper bound on the lengths.

| | Literals | Files |
|---|---:|---:|
| All of `src/` | 21,624 | 398 |
| In files outside the plan's unit (command line, lexer, parser, font widths, importers …) | 2,286 | 37 |
| Unit-free by position (0, an index, a type, a bit mask, a ratio, an angle, a count) | 14,184 | |
| **To read** | **5,154** | **249** |

The 5,154, by class:

| Class | Literals | Files | What the conversion step does |
|---|---:|---:|---|
| Named a length (`*_MM`, `…Mm`) | 204 | 49 | Through `planLen` where the plan's unit is known. Mechanical. |
| Named an area | 31 | 11 | A threshold in m² stays m²; the measured area goes out through `mm2Of`. |
| A unit factor beside `*` or `/` (1000, 1e6, 25.4 …) | 198 | 60 | Each is a place a millimetre becomes a metre or a square metre: an exit. Read each. |
| A value under 0.01 beside `+`, `-` or a comparison | 121 | 48 | Sorted per use, not per constant (§ 2.4): a rounding allowance through `planTol`, a bound on a cross product through `planTol2`, a bound on a sine or a ratio not at all. |
| Candidates | 4,600 | 243 | Read each, or convert its table as a whole. |

**Known leaks in the unit-free classes.** They hold real lengths, so the conversion step samples them
file by file and does not skip them:

- `x + 1` and `x - 2` are sorted as counts even where the 1 or 2 is a millimetre. (A 1 or 2 that is
  *compared* is now a candidate unless the other side is a `.length` or a `.size`: `ox > 1` in
  `src/geometry/rect.ts:57` is a 1 mm threshold, as are `:91`, `:141-143` and five in
  `src/geometry/wall-intrusion.ts`.)
- A name decides before the position does, so a length stored under a name that says limit, count or
  budget is unit-free. `MAX_` alone is no longer such a name: `MAX_HEIGHT` (`src/datum.ts:90`) is
  100,000 mm.
- A length multiplied by a literal count hides a length-typed expression behind a ratio.

How the 5,154 are spread:

- **Twelve files hold 2,363 of them**, and they are tables: the DXF pattern and group-code tables
  (`src/export/dxf-patterns.ts` 492, `src/export/dxf.ts` 447), the fixture catalogue (294), the
  hatches (246), four glyph libraries (521), the taste criteria (118), the lint rule set (89, of which
  87 are already named), the nav grid (78) and the sheet tables (78). A table has one dimension per
  column, so it is converted by one rule where it is read. The DXF tables are an exit: they are
  written in millimetres for a file that declares millimetres.
- **The other 2,791 are in 237 files:** 2,424 candidates, 147 unit factors, 118 tolerances, and 102
  already named a length or an area.
- **The tail is thin.** 96 files hold five or fewer, 238 in all.

The design note counted 74 named constants and "hundreds" of inline literals. The measured figure is
204 named and about 2,700 unnamed outside the twelve tables, before the leaks above are sampled.

**The rule for the reader**, which the static gate of the conversion step then enforces on the sites
it has converted:

1. A literal added to, subtracted from or compared with a length is a length, and goes through
   `planLen`. So does one stored under a name or passed to a parameter that is a length. A lint floor
   or ceiling is such a length, exactly like the default it bounds: both must take the same path, or a
   plan built from the defaults fails its own minimum (§ 2.4).
2. A rounding allowance or a probe distance (a vertex tolerance, a slack, the distance a point is
   nudged to test a side) goes through `planTol`; a bound on a cross product or an area through
   `planTol2`; a bound on a sine, a cosine or a ratio does not convert. The read decides, not the
   constant: `VERTEX_EPS` is a length at one read, an area at another, and
   `src/analyze.ts:1182` compares a sine with `1e-9`.
3. A literal that multiplies or divides a length is a ratio and stays, unless it is a unit factor,
   which is an exit and goes through `mmOf` or `mm2Of`.
4. 0 never converts. An angle, an index, a count and a step charge never convert.
5. A length on the sheet (a paper size, a text height, a pen) is a millimetre of paper, not of the
   plan. It converts only where it is multiplied by the scale into plan space, and that product is
   the converted value.
6. A quantum is a unit decision, not a length: see § 2.3.
7. A converted value is computed once per compile and passed in, never inside a pair loop (§ 3).

The inventory is a measurement and not a gate. A gate over every literal in `src/` would stop each
unrelated change that writes a number, with about thirty sessions editing `src/` at once.

## 2. Exactness on the 1/1024 lattice (open problem 2)

`planLen` rounds a millimetre constant to 1/1024 of a sixteenth of an inch. Every claim below is a
test in `test/plan-units.test.ts`, checked against integers in `BigInt`.

### 2.1 What holds across the whole modelling range

- **Sums are exact and order-free.** A lattice value within the range is an integer under 2³⁵ over
  1024, so a sum of up to 2¹⁷ such values is exact. Pinned with 1,000 converted constants in 200
  orders and at the range's edge; the control shows the same constants without the lattice do sum
  differently by order.
- **A constant moves by at most half a step**, 0.000775 mm, and the bound is reached. For a constant
  written with up to three decimals of a millimetre the result is the lattice value nearest the true
  quotient: exhaustively to 200 mm, and sampled to the end of the range. The proof is short: the
  true quotient's fraction is a multiple of 1/3175 of a step, so it is never nearer than 1/6350 to a
  half, and the float error is under 2⁻¹⁷ of a step.
- **Out and back is the identity on the lattice**, whole sixteenths included: sampled across the
  range, and exhaustively for whole sixteenths to 2,000,000. That covers the Plan JSON round trip
  (open problem 4) for authored lengths and for a converted constant used as it is. It does not cover
  a value the compiler halves or divides: 900 mm is 580,535 steps, an odd count, so half of it is on
  1/2048 and comes back one half-step off (pinned). Halves and quotients stay open under problem 4.
- **`planLen` is odd**, so a mirrored plan gets mirrored constants.
- **`orient2d` on whole sixteenths is exact across the range**, as ADR 0020 measured for whole
  millimetres: the range is 2²⁴·³ sixteenths, inside 2²⁵.

### 2.2 What does not: `orient2d` on lattice points

On the lattice each coordinate difference carries 10 more bits, so a product of two differences can
need 72. The measured result:

- **The sign is exact while both products fit:** `|dx · dy|` at most 2³³ square sixteenths, a reach
  of 147 m by 147 m (or 1 km by 21 m), at any position in the range. The value is exact as well when
  the difference of the two products also fits in 2⁵³ steps; a pinned case shows it otherwise is not.
  100,000 sampled triangles, the last binade under the limit included.
- **Halved points have half the reach.** The compiler halves coordinates (a centre line, a midpoint),
  which puts them on 1/2048. There the limit is 2³¹ square sixteenths: 73.6 m by 73.6 m. Sampled the
  same way.
- **Past the limit, a caller that reads the bare sign** never gets the opposite sign and always gets
  zero for a true zero, but can get zero for a non-zero value: three points read as collinear when
  they are not. The pinned counterexample sits inside the range, with vectors about 26.6 km long and
  a true determinant of one square step. Both products round by the same monotonic rule, so their
  order never reverses, and equal reals round to equal doubles.
- **Past the limit, a caller that compares the value with a tolerance** can be moved either way by
  the same rounding. "One failure only" is a statement about the bare sign.

A false zero is not always the safe verdict. In `segmentsCross` (`src/analyze/connectors.ts:519`)
and in the privacy sight-line test (`src/lint/rules/privacy.ts:276`) it reads a crossing as a touch,
which is a missed finding; in `polygonSelfIntersects` it can refuse a valid ring. What makes the
limit acceptable is its size: a false zero needs the point within about 2⁻⁵² of the span from the
line, of the order of 10⁻⁸ mm across the whole range, far below half a lattice step (0.000775 mm) and
below anything a plan states. This is the same class as a metric plan with fractional coordinates
today (a `W / 3`, a 0.001 mm literal). It is not the full-range integer guarantee that the design
note's § 2.2 states for authored coordinates.

**What reaches a predicate on the lattice.** Authored coordinates are whole sixteenths and their
midpoints are halves, both far inside the limit at any size a building has. A lattice fraction enters
a coordinate only through a compiler constant (a default thickness, a clearance, a catalogue
footprint), and a 1/2048 fraction through half of one. Outside the importers there are 55
cross-product expressions in 40 files. Many are compared against a tolerance (`VERTEX_EPS`, `1e-9`,
`MEET_TOL_MM × len`); those tolerances must arrive through `planTol` or `planTol2` (§ 2.4). The ones
that read a bare sign or `!== 0` (`cross3` in `src/geometry/polygon.ts:44`,
`src/analyze/connectors.ts:520-523`, `src/analyze/circulation-overlay.ts:79`,
`src/lint/rules/privacy.ts:277` and the like) take the limit above. `src/terrain.ts` already decides
in `BigInt` on the doubles as they are, which is exact on any dyadic value and needs no change.
(`src/geometry/min-rect.ts` is in `BigInt` too, but on inputs first rounded to 0.001: § 2.3.)

**Decided (owner-delegated, 2026-12-25): the lattice stays 1/1024.** The limit is stated in the
draft ADR's consequences and goes into the ADR with it. The alternatives measured, for the record:

| Lattice | Bare-sign `orient2d` exact to | A constant moves by | Cost |
|---|---|---|---|
| **1/1024 (chosen)** | 147 m × 147 m; 73.6 m on halved points | 0.0008 mm | None. |
| 1/32 | 4.7 km × 4.7 km | 0.025 mm | The twin law's 0.01 mm becomes 0.05 mm. |
| 1/2 | the whole range | 0.4 mm | A default 200 mm wall is drawn 200.025 mm. |
| 1/1024, with `BigInt` when the double says zero past the limit | the whole range | 0.0008 mm | A shared exact predicate and its bytes in the embed budget. |

### 2.3 Decimal quanta do not nest in a dyadic lattice

At least six places quantise to 0.001 of the unit, which is not a multiple of 1/1024:

- `ARC_QUANTUM` (`src/geometry/arc.ts:87`): the exact arc-radius test rounds to 0.001 before `BigInt`.
- `SCALE` (`src/geometry/clipper.ts:39`): the optional integer clipper.
- `lattice` (`src/taste/arith.ts:20`): the taste score's exact arithmetic.
- `lattice` (`src/keep.ts:67`): the `keep` residuals, in half-lattice units.
- `src/geometry/min-rect.ts`: its exact rectangle is of points already rounded to 0.001.
- `fmt3` and `fmtSource` (`src/num-format.ts`): printed coordinates and compiler-written source.

The list comes from a search for a rounding by 1000 and is not proven complete; the conversion step
re-runs that search. In an imperial plan an authored value is a whole sixteenth and sits on both
grids. A lattice value does not, so each of these would decide a constant-derived point at its
nearest 0.001 sixteenth, as they already do for a metric value with more than three decimals. The
conversion step must either give an imperial plan a dyadic quantum at these sites or say that it
keeps the decimal one. Two quanta are already dyadic: `FRAME_QUANTUM_MM` (1/1024,
`src/analyze/nav-grid.ts:1421`) and `RING_ARC_CENTRE_QUANTUM` (2⁻²⁰, `src/geometry/room-ring.ts:132`).

### 2.4 Three ways in, sorted per use

`planLen` turns anything under half a step, 0.000775 mm, into 0. That is pinned as a known limit:
`planLen(1e-6, SIXTEENTH_INCH) === 0`. Sent through it, these would break without any error:

- `PROBE_MM = 1e-4` (`src/analyze/net-area.ts:386`): the probe on each side of a boundary piece
  becomes the piece's own midpoint, and the net area comes out 0.
- `1e-6` in `src/analyze/perimeter-gap.ts:43`: no segment is horizontal or vertical unless exactly so.
- `VERTEX_EPS = 1e-6` (`src/geometry/polygon.ts:41`), read at `:140` against a cross product and at
  `:624` per edge pair, and by the door-swing test.

So the seam has a second way in for these: `planTol` (a length) and `planTol2` (an area) convert
without rounding, so the allowances in use (10⁻⁹ and up) never become 0.

The opposite mistake is as silent. A lint floor or ceiling is a length the plan is compared with, and
it goes through `planLen`, like the default it bounds. A 305 mm landing placed from its constant is
`planLen(305)`, 192.1259765625 sixteenths; a 305 mm minimum sent through `planTol` is 192.1259842…,
and the plan built from the compiler's own default is reported (`W_HOB_NO_LANDING`). Pinned:
`planLen(900) < planTol(900)`.

| The value is | Goes through | Examples |
|---|---|---|
| A length the plan is built from or compared with | `planLen` | A default, a footprint, a clearance, a lint floor or ceiling |
| A rounding allowance or a probe distance | `planTol` | A vertex tolerance, a slack, the nudge that tests a side |
| A bound on a cross product or an area | `planTol2` | `VERTEX_EPS` at `src/geometry/polygon.ts:140` |
| A bound on a sine, a cosine or a ratio | nothing | `1e-9` at `src/analyze.ts:1182` |

The sort is per use, not per constant: one constant can stand in more than one row.

A test unit without a lattice cannot see a tolerance sent through `planLen`, because it converts it
exactly. The harness of § 4 therefore needs a second test unit that has a lattice. Neither unit sees a
floor sent through `planTol` unless the plan under test sits exactly on that floor, so the harness
corpus needs plans built from the defaults.

### 2.5 The door-swing test (the other half of open problem 2): answered for one case only

`swingsCollide` (`src/geometry/swing-overlap.ts`) is **not** exact on lattice coordinates in general,
even with every wall axis-aligned. `sectorsObstruct` also tests the oblique axes from a hinge to the
other sector's vertices, normalised with `Math.hypot`, and reads contact within `VERTEX_EPS`. The
pinned counterexample, in steps: one leaf hinged at (0, 0) with radius 580,644 opening toward +x and
+y, the other hinged at (1,161,288, 1,524) with radius 580,645 opening toward −x and −y. The hinges
are closer than the sum of the radii (by one square step in the squares), so the arcs overlap, and
the test reads them as clear.

What is pinned as exact is one configuration: two leaves facing each other on one wall line read one
lattice step of gap as clear, a single point of contact as clear and one step of overlap as a
collision, in both orders, at 2,004 positions across the range and for a radius with a 1/2048
fraction.

So, for open problem 2: arcs that meet off the axes are decided within `VERTEX_EPS`, on the lattice
as on whole millimetres today, where ADR 0022 § 1 claims exactness only for axis-aligned whole-mm
geometry. Whether that claim carries to the lattice is not shown here and the counterexample says it
does not in general. The tolerance must arrive through `planTol`; the test with a converted tolerance
has not been run, because nothing passes one in yet. The clearance a rule passes is a length for
`planLen`.

## 3. Budgets (open problem 5)

`planLen` and `mmOf` are one multiplication, one division and at most one `Math.round`. They allocate
nothing and loop over nothing. Measured: 11.5 ns a call (Node 22, this container). So the question
is only how many calls a compile can make, and each stage already bounds that:

| Stage | What converts | Calls bounded by | Worst case at the bound, converting at the read |
|---|---|---|---|
| Evaluator | A synthesized default read as a number | `MAX_EVAL_STEPS` (5,000,000): one read is inside one charged step | 58 ms, if every step were such a read |
| Resolve | Constants read per element | `MAX_ELEMENTS` (5,000) × the constants one element reads (tens) | Under 2 ms |
| Resolve, pair loops | `VERTEX_EPS` per edge pair (`src/geometry/polygon.ts:624`) | The step meter, at up to `RING_READS_PER_STEP` (14) pairs a step | About 0.8 s: 5,000,000 × 14 × 11.5 ns |
| Render | Constants read per drawn primitive | `MAX_DRAW_UNITS` (300,000) | 3.5 ms a constant read per unit |
| Lint | Thresholds read per check, some per pair: the 1 mm of `rectsOverlap` per rectangle pair (`src/geometry/rect.ts:57`, called per pair by the furniture rules) | `MAX_LINT_PLAN_STEPS` (15,547,000), at up to 14 pairs a step | 0.18 s a threshold read per step; about 2.5 s at 14 pairs a step |
| `describe()`, Plan JSON | One `mmOf` per reported number | Linear in elements; the largest example (`library.arch`) reports 445 numbers | Microseconds |
| DXF, PDF | One `mmOf` per written coordinate | `MAX_DRAW_UNITS`; `library.arch` draws 24,511 numbers | 0.3 ms; a few ms at the cap |
| SVG | The unit declaration and the scale | Constant | Nothing per coordinate: SVG user units are plan units |

So converting at the read is not free in the pair loops: at the budget's edge it adds up to
seconds. **The requirement for the conversion step: a constant is converted once per compile,
where the plan's unit is known, and the value is passed in** (a parameter, or a per-plan table of
converted constants). Then the calls are bounded by the number of constants, about 5,000 at most, or
60 µs, and no pair loop contains a conversion. The static gate should refuse a `planLen` or `planTol`
call inside a loop body.

With that rule no stage gains a loop or a per-iteration cost, so no budget is raised and no step
count of a metric plan moves: the millimetre path returns before any arithmetic. The step meter
charges work before allocation; these calls allocate nothing.

## 4. What this says about the cost

Ruling RM-D196 stopped the card if the total "clearly exceeds 15 days"; the owner has since lifted
that line (below). With the measured count, a **lower bound**:

- The twelve tables, one rule each, with their tests: about 2 days.
- About 2,790 literals in 237 files, read against the rule of § 1 and threaded, plus sampling the
  unit-free classes for the leaks of § 1: 6 to 8 days.
- Passing converted values in instead of converting at the read (§ 3), which changes signatures:
  not estimated.
- The static gate over converted sites and the two-unit harness: about 2 days.

That is 10 to 12 days for the rest of RM9.8a against its 5 to 7, and 15 to 20 with RM9.8b's 5 to 8.
It does not count the exits and the source the compiler writes that the design note's § 2.2 lists:
DXF, PDF and SVG declarations, the public `resolvePlan`, `finish`, Plan JSON to source, the fix
producers and `reroll`. So the true total is higher than 15 to 20 days. **The owner has seen this
(2026-12-25) and lifted the 15-day stop line, so the conversion step may be dispatched.** The count is
measured; the days are an estimate from it.

**The harness the conversion step should use: two test units.**

1. A power-of-two unit with no lattice, such as 4 units to the millimetre. In it `planLen` and `mmOf`
   are exact inverses on every double, so a fully converted compiler must give, for a plan whose
   authored lengths are multiplied by 4, the metric plan's numbers exactly after `mmOf`. The
   exception is anything rounded to 0.001 of the unit (§ 2.3): a third of a millimetre prints 0.333,
   but through the test unit it is 1.333 over 4, which is 0.33325. So the comparison is exact on
   unrounded numbers and on plans whose values have at most three decimals, and the harness lists
   every rounded output it compares within half a printed step instead.
   A constant that is not converted, or is converted twice, is off by a factor of 4 or 16 and not by
   a rounding, so one planted omission fails the comparison wherever that constant reaches an output.
   The 80/127 unit cannot give that proof, because its conversions round.
2. A unit with a lattice, such as 4 units to the millimetre on whole units. The first unit converts a
   tolerance sent through `planLen` exactly and sees nothing; this one turns it into 0, which moves a
   verdict. Lengths on its lattice still convert exactly, so the scaled plan stays comparable.

`test/plan-units.test.ts` pins the properties both rest on.
