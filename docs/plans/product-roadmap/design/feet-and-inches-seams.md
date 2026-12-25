# Feet and inches: the three checks before the seams (RM9.8a)

This note answers open problems 1, 2 and 5 of [`feet-and-inches.md`](feet-and-inches.md) § 9, which
ruling RM-D196 asks for before any conversion is threaded through the compiler. It was measured on
`main` `52e2fce2` (2026-12-25). It ships three things and converts no call site:

- `src/plan-units.ts`: the one way in (`planLen`) and the one way out (`mmOf`, `mm2Of`). Nothing in
  the compiler calls them yet, and for the millimetre both return their argument itself.
- `test/plan-units.test.ts`: the exactness laws of § 2, each against `BigInt`.
- `scripts/unit-seam-inventory.ts` and its test: the count of § 1, repeatable on any commit.

No syntax, no range, no budget and no pinned value moves. Every metric plan is byte for byte what it
was, because no compiled path reads the new module.

## 1. Which numbers are lengths (open problem 1)

`npx tsx scripts/unit-seam-inventory.ts` sorts every numeric literal in `src/` by what its position
says about its dimension. The rules are in the script's header; they read syntax, so they are a first
sort that bounds the reading work from above.

| | Literals | Files |
|---|---:|---:|
| All of `src/` | 21,627 | 398 |
| In files outside the plan's unit (command line, lexer, parser, font widths, importers …) | 2,286 | 37 |
| Unit-free by position (0, an index, a type, a bit mask, a ratio, an angle, a count) | 14,591 | |
| **Left to read** | **4,750** | **238** |

The 4,750, by class:

| Class | Literals | Files | What the conversion step does |
|---|---:|---:|---|
| Named a length (`*_MM`, `…Mm`) | 204 | 49 | Through `planLen` where it is read. Mechanical. |
| Named an area | 31 | 11 | A threshold in m² stays m²; the measured area goes out through `mm2Of`. |
| A unit factor beside `*` or `/` (1000, 1e6, 25.4 …) | 198 | 60 | Each is a place a millimetre becomes a metre or a square metre: an exit. Read each. |
| A tolerance under 0.01 beside `+`, `-` or a comparison | 121 | 48 | A small length or area. A missed one is wrong by the tolerance times 0.59, not by a length. |
| Candidates | 4,196 | 229 | Read each, or convert its table as a whole. |

Two facts make the 4,196 smaller than it looks:

- **Half are tables.** Twelve files hold 2,304 of the 4,750: the DXF pattern and group-code tables
  (`src/export/dxf-patterns.ts` 492, `src/export/dxf.ts` 444), the fixture catalogue (294), the
  hatches (243), four glyph libraries (512), the lint rule set (89, of which 87 are already named),
  the taste criteria (81), the nav grid (76) and the sheet tables (73). A table has one dimension per
  column, so it is converted by one rule where it is read, not literal by literal. The DXF tables are
  an exit: they are written in millimetres for a file that declares millimetres.
- **The tail is thin.** 100 of the 238 files hold five literals or fewer, 258 in all.

The design note counted 74 named constants and "hundreds" of inline literals. The measured figure is
204 named and about 2,450 inline literals outside the twelve tables. That is about five times the
note's guess, and it is the main input to the cost in § 4.

**The rule for the reader**, which the static gate of the conversion step then enforces on the sites
it has converted:

1. A literal added to, subtracted from or compared with a length is a length, and goes through
   `planLen`. So does one stored under a name or passed to a parameter that is a length.
2. A literal that multiplies or divides a length is a ratio and stays, unless it is a unit factor,
   which is an exit and goes through `mmOf` or `mm2Of`.
3. 0 never converts. An angle, an index, a count and a step charge never convert.
4. A length on the sheet (a paper size, a text height, a pen) is a millimetre of paper, not of the
   plan. It converts only where it is multiplied by the scale into plan space, and that product is
   the converted value.
5. A quantum is a unit decision, not a length: see § 2.3.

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
- **Out and back is the identity** for every lattice value, whole sixteenths included: sampled
  across the range, and exhaustively for whole sixteenths to 2,000,000. This settles the Plan JSON
  round trip for compiler-derived values too (open problem 4), since they sit on the lattice.
- **`planLen` is odd**, so a mirrored plan gets mirrored constants.
- **`orient2d` on whole sixteenths is exact across the range**, as ADR 0020 measured for whole
  millimetres: the range is 2²⁴·³ sixteenths, inside 2²⁵.

### 2.2 What does not: `orient2d` on lattice points

On the lattice each coordinate difference carries 10 more bits, so a product of two differences can
need 72. The measured result:

- **Exact while both products fit:** `|dx · dy|` at most 2³³ square sixteenths, which is a reach of
  147 m by 147 m (or 1 km by 21 m), at any position in the range. 100,000 sampled triangles.
- **Past that, one failure only.** The computed sign is never the opposite of the true one, and a
  true zero is always computed as zero. A non-zero value can be computed as zero: three points read
  as collinear when they are not. The pinned counterexample sits inside the range, with vectors
  about 26.6 km long and a true determinant of one square step.

The reason the failure is one-sided: both products round by the same monotonic rule, so their order
never reverses, and equal reals round to equal doubles.

This is the same class as a metric plan with fractional coordinates today (a `W / 3`, a 0.001 mm
literal). It is not the full-range integer guarantee that the design note's § 2.2 states for
authored coordinates, and that note's § 7 asked for exactly this check.

**What reaches a predicate on the lattice.** Authored coordinates are whole sixteenths and midpoints
are halves, both far inside the limit. A lattice fraction enters a coordinate only through a compiler
constant (a default thickness, a clearance, a catalogue footprint). Outside the importers there are
55 cross-product expressions in 40 files. Most are compared against a tolerance (`VERTEX_EPS`,
`1e-9`, `MEET_TOL_MM × len`), which a false zero below the tolerance cannot change. The ones that
read a bare sign or `!== 0` (`src/geometry/polygon.ts:45`, `src/analyze/connectors.ts:520-523`,
`src/analyze/circulation-overlay.ts:79`, `src/geometry/min-rect.ts:46` and the like) take the limit
above. `src/terrain.ts` already switches to `BigInt` for points that are not whole units, which is
exact on any dyadic value and needs no change.

**Options for the owner**, since a bound that is narrower than the modelling range is a precision
finding under RM-D196:

| | Lattice | `orient2d` exact to | A constant moves by | Cost |
|---|---|---|---|---|
| (a) | 1/1024, as designed | 147 m × 147 m | 0.0008 mm | None. State the bound in the ADR. |
| (b) | 1/32 | 4.7 km × 4.7 km | 0.025 mm | None in code; the twin law's 0.01 mm becomes 0.05 mm. |
| (c) | 1/2 | the whole range | 0.4 mm | A default 200 mm wall is drawn 200.025 mm; twins differ visibly. |
| (d) | 1/1024, sign tests in `BigInt` when the double says zero past the limit | the whole range | 0.0008 mm | A shared exact predicate and its bytes in the embed budget. |

Recommended: **(a)**. A building plan does not have a 147 m reach in both axes with a compiler
constant deciding a sign at one square step, the failure is the conservative one, and a metric plan
with fractions has it today. (d) is the fallback if the owner wants the full range.

### 2.3 Decimal quanta do not nest in a dyadic lattice

Three places quantise to 0.001 of the unit, which is not a multiple of 1/1024:

- `ARC_QUANTUM` (`src/geometry/arc.ts:87`): the exact arc-radius test rounds to 0.001 before `BigInt`.
- `SCALE` (`src/geometry/clipper.ts:39`): the optional integer clipper.
- `fmt3` and `fmtSource` (`src/num-format.ts`): printed coordinates and compiler-written source.

In an imperial plan an authored value is a whole sixteenth and sits on both grids. A lattice value
does not, so the arc test would decide a constant-derived point at its nearest 0.001 sixteenth, as it
already does today for a metric value with more than three decimals. The conversion step must either
give an imperial plan a dyadic quantum at these three sites or say that it keeps the decimal one. Two
quanta are already dyadic and need nothing: `FRAME_QUANTUM_MM` (1/1024, `src/analyze/nav-grid.ts:1421`)
and `RING_ARC_CENTRE_QUANTUM` (2⁻²⁰, `src/geometry/room-ring.ts:132`).

## 3. Budgets (open problem 5)

`planLen` and `mmOf` are one multiplication, one division and at most one `Math.round`. They allocate
nothing and loop over nothing. Measured: 11.5 ns a call (Node 22, this container). So the question
is only how many calls a compile can make, and each stage already bounds that:

| Stage | What converts | Calls bounded by | Worst case at the bound |
|---|---|---|---|
| Evaluator | A synthesized default read as a number | `MAX_EVAL_STEPS` (5,000,000): one read is inside one charged step | 58 ms, if every step were such a read |
| Resolve | Constants read per element | `MAX_ELEMENTS` (5,000) × the constants one element reads (tens) | Under 2 ms |
| Render | Constants read per drawn primitive | `MAX_DRAW_UNITS` (300,000): `drawCost` bounds the primitives | 3.5 ms a constant read per unit |
| Lint | Thresholds read per check | `MAX_LINT_PLAN_STEPS` (15,547,000) | A threshold is read once per rule per plan, not per step: under 1,000 reads |
| `describe()`, Plan JSON | One `mmOf` per reported number | Linear in elements; the largest example (`library.arch`) reports 445 numbers | Microseconds |
| DXF, PDF | One `mmOf` per written coordinate | `MAX_DRAW_UNITS`; `library.arch` draws 24,511 numbers | 0.3 ms; a few ms at the cap |
| SVG | The unit declaration and the scale | Constant | Nothing per coordinate: SVG user units are plan units |

No stage gains a loop, so no budget is raised and no step count of a metric plan moves: the
millimetre path returns before any arithmetic. The step meter charges work before allocation; these
calls allocate nothing, so they sit inside the step that reads them and add no charge. A stage that
reads the same constant per element should convert it once per compile, which the conversion step
can do with a per-plan table; the bounds above hold without it.

## 4. What this says about the cost

Ruling RM-D196 stops the card if the total "clearly exceeds 15 days". With the measured count:

- The twelve tables, one rule each, with their tests: about 2 days.
- About 2,450 inline literals in about 225 files, read against the rule of § 1 and threaded: 5 to 7
  days. The 14,591 unit-free literals need no reading.
- The static gate over converted sites and the test-factor harness: about 2 days.

That is 9 to 11 days for the rest of RM9.8a against its 5 to 7, and 14 to 19 with RM9.8b's 5 to 8.
It is at the ruling's line, not clearly past it. It is an estimate from a count, and the count is
the part that is measured.

**The harness the conversion step should use.** `PlanUnit` allows a power-of-two unit with no
lattice, such as 4 units to the millimetre. In it `planLen` and `mmOf` are exact inverses on every
double, so a fully converted compiler must give, for a plan whose authored lengths are multiplied by
4, outputs that are byte for byte the metric ones after `mmOf`. A constant that is not converted, or
is converted twice, is then off by a factor of 4 or 16 and not by a rounding, so one planted
omission fails the comparison wherever that constant reaches an output. `test/plan-units.test.ts`
pins the two properties this rests on. The 80/127 unit cannot give that proof, because its
conversions round.
