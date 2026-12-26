# 38. Site keeps: the author's own setbacks, coverage and floor area ratio

- **Status:** Accepted 2026-12-25 with the change that builds them (owner ruling, 2026-11: the
  author's own site numbers go through `keep`).
- **Date:** 2026-12
- **Relates to:** [ADR 0033](0033-keep-invariants.md) (`keep`: checked, never solved; grades;
  refusals; the byte-identity laws), [ADR 0022](0022-exact-decisions-and-bounded-input.md) (exact
  decisions, counted budgets), [ADR 0005](0005-no-invisible-architect.md) (refuse, never choose),
  [ADR 0027](0027-net-internal-area.md) (an area that cannot be read is left out and named).
- **Scope:** three more forms of `keep` and the fact module they read
  (`src/analyze/site-metrics.ts`, `src/keep-site.ts`). No new diagnostic code, no new field of
  `site`, no new top-level form. ADR 0033 is not amended: where this record differs from it (the
  default grade, where the forms sit, a ratio residual), it says so and applies to these three
  forms only.

## Context

A lot has numbers its owner must hold a design to: how far the building stands from each boundary,
how much of the ground it covers, how much floor it carries for the ground it has. They come from
outside the drawing, and they differ from one street to the next. ArchLang had nowhere to write
them, and the drawing-set plan's derived indicators report figures without judging them.

A `keep` is already the statement for a number the author declares and the compiler checks without
solving. The owner ruled that these numbers go there, under the existing `W_KEEP_VIOLATED`.

## Decision

1. **Three forms, each a number the author writes.**

   ```arch static
   keep site setback front|side|rear <mm> …   # each side at most once, at least one
   keep site coverage max <n>%
   keep site far max <n>
   ```

   They read the plan's one `site`: no target is named. Nothing here names a jurisdiction, a zone
   or a limit, no number is proposed, and no message says a plan meets anything.

2. **The default grade is `advisory`.** The author's number is a note about rules the compiler
   cannot see, so by default it is reported and gates nothing. Written `soft` or `hard` it has that
   grade's consequences as ADR 0033 decision 3 gives them; a broken `hard` one is
   `W_KEEP_VIOLATED`. Every other form keeps `hard` as its default.

3. **They are the plan's, measured once after the last storey.** A site keep stands at the plan's
   root, on a single-storey plan and on a plan of `level` blocks alike; inside a `level` or a
   component it is `E_KEEP_PLACEMENT`. With no `site { boundary … }` there is no lot:
   `E_KEEP_TARGET`. A number outside its domain is `E_KEEP_VALUE` (a setback below 0, a coverage
   outside (0, 100], a ratio outside (0, 1000]).

4. **Measured on the real shapes.** The buildings are, per storey, the standing `exterior` walls
   that close, joined as the drawing joins them and read at their outer faces
   (`exteriorBuildings`, `src/analyze/exterior-tree.ts`), arcs kept as arcs. Only exterior walls
   count: a ring finished by a wall of another category is not closed.
   - *A ring inside a building* is read by what stands in it: a room under a roof makes it the
     building's own floor (an inner leaf, a shaft); open-air rooms alone make it a court, taken
     out and listed in the row; no room at all leaves the keep unknown, with the ring left out of
     the figure.
   - *Lot sides.* An edge of the lot ring is `front` when its outward normal is within 45° of the
     street's page direction (`site { street … }` turned by `north`), `rear` within 45° of the
     opposite, `side` otherwise, and on no side at 45°. `north` written as a word or a whole
     number of quarter turns gives a page axis, and the test is two exact products and a
     comparison. Any other bearing is read as its real direction: a facing letter may snap to a
     quarter, but which edge faces the street may not, since at 40° the snapped answer names
     another edge. The products are then floats, and an edge within a millionth of a radian of
     45° is on no side.
   - *Setback.* For each side written, the least distance between any storey's outline and any lot
     edge on that side, in closed form for a line and for an arc, less the declared distance; the
     difference goes on the 0.001 mm lattice once.
   - *Coverage.* The area of the union of the storeys' footprints, by Green's theorem over the
     union's boundary, over the lot's shoelace area. Storeys with one outline are one region.
   - *Floor area ratio.* The sum of each storey's area inside its outline over the lot's area.
     Every `level` written counts.

   Only walls are read. An eave or other roof overhang, a balcony, a porch without exterior walls,
   a canopy and a free-standing column add nothing; an exterior wall that divides an enclosure
   leaves both parts counted, so an open court against the outer wall reads as covered. The author
   writes a number that allows for what their rules count and this reading does not.

   A ratio goes on a lattice of 0.000001 once and is compared in whole counts; a limit that rounds
   to nothing there is refused (`E_KEEP_VALUE`). Its residual is
   `limit − measured`, a ratio and no length: the row carries `measured`, `limit` and `residual`
   under `unit: "ratio"`, its `residual_mm` is 0, and `impact` marks its residuals the same way. In every form `+` is margin.

5. **Unknown is said, never guessed.** With no `street`, a lot edge on no side, no lot edge on a
   side written, a storey whose exterior walls do not close, an exterior wall that ends on no exterior wall, a
   run of exterior walls that encloses nothing, a ring inside a building with no room in it, no
   building at all, or work past a cap, the keep does not hold and lists why (`unknown`, `omitted`
   for the storeys left out, `open_walls` for the walls ending free). It is reported broken only
   when what was measured already breaks it: a storey left out, or a shell closed later, can only
   add cover and floor and can only stand nearer. A row that measured nothing carries no figure,
   and `impact` prints `not measured` for it, never a residual of 0. A `hard` keep that could not
   be checked is reported under `W_KEEP_VIOLATED` with a message that says so, because the source
   does not show what it declares.

   An exterior wall whose end meets no exterior wall makes the keep unknown whatever it is: an open shell would
   enclose ground once closed, and the compiler cannot tell it from a garden wall written
   `exterior`. An author keeps a garden wall out of the reading by writing it as a `fence` or
   under another category. A building partly outside the lot is no unknown: the row says
   `outside_lot` and does not hold, since a distance to a boundary the building crosses, or a
   cover counted off the lot, is not the figure the keep declares. The lot's own edges cut every
   outline edge and each piece is read at its middle, so a notch narrower than a wall face is seen.

6. **Bounded and charged.** A site keep is paid for on the plan's step meter like every other
   statement, each pass charged with its own count before it runs: the walls of each storey, each
   free end's stations against every segment, the pairs of exterior segments and the contacts the
   joinery cuts at, the outline's nesting tests (loops × edges), the room points and their tests against a ring inside a building, the outside-lot pieces, a
   setback's lot edges × outline edges, and the union's two passes. Every keep then pays for its
   own row: one step per storey and per entry of the lists the row carries, so many keeps over
   many storeys reach `E_STEP_LIMIT` and never build rows unpaid. The storeys' outlines, the
   outside-lot reading and the union are made once for the plan, however many site keeps read
   them. A storey of more than 500 exterior segments, or any one pass of more than 400,000 tests,
   is not read and the keep is unknown (`too-much-work`). So the cost of the form is bounded per
   storey and per pass, and a plan already near `MAX_EVAL_STEPS` can reach `E_STEP_LIMIT` because
   it writes one, as it can for any other statement.

7. **The byte-identity laws.** Weak: every plan of `examples/` and `test/keep-corpus/`, none of
   which writes a site keep, has the SVG, `describe()`, `lint()` and `compile().diagnostics` of
   every storey it had before, pinned by SHA-256 against the tree this change starts from
   (`test/keep-site-byte-identity.test.ts`). Strong: a plan with site keeps draws, lints and
   describes as the same source with the keeps blanked, once `keeps` and the `W_KEEP_VIOLATED` rows
   are removed (`test/keep-site.test.ts`).

8. **The reader is handed in.** What measures a site keep (`src/keep-site.ts`,
   `src/analyze/site-metrics.ts`) is an argument of the resolver, never an import of it. Every
   entry of the package hands it in (`src/resolve-full.ts`: `compile()`, `describe()`, `lint()`,
   the CLI, the MCP server), so nothing changes for them. A build entry that only draws or
   describes takes it as an argument and carries none of it: the playground loads it with the
   first source that writes `keep site`. Handed no reader, the resolver measures nothing and says
   so: each site keep's row is `holds: false` with `unknown: ["not-loaded"]`, and one written
   `hard` is reported as not checked. The loop, each keep's first step and the refusal for a plan
   with no lot stay in the resolver (`evaluateSiteKeeps`, `src/keep.ts`), so the errors are the
   same with and without a reader, with one exception: the reader's work is charged to the step
   meter and a missing reader does none, so a plan within reach of the step budget stops at
   `E_STEP_LIMIT` only when the reader is there. The memos hold the reader in their key only for
   a plan whose site keeps were read (`memoisedBySiteKeeps`): any other plan has one resolution
   and one compile result, the same objects whoever asks, and a plan that has them has one per
   reader, so "not checked" and a verdict never answer for each other. The playground waits a
   bounded time for the reader and then draws without it. Both ways are held to the same results
   over the same plans, through the memos in either order (`test/keep-site-entries.test.ts`).

## Consequences

- A brief's site numbers can be written beside the plan and re-checked on every edit, in the same
  place and with the same grades as every other declared invariant.
- The fact module is shared: the drawing-set indicators are to read the same lot area, outer
  footprint and gross outer floor area, and report them without judging.
- The static facts (`describe --facts depends`) list a site keep with `constrains_unknown`: it
  reads every exterior wall and the lot line, and that dependency is not traced.
- A corner lot has one `street`, so its second frontage reads as a side; a floor below ground
  counts in the ratio like any other storey. An author who needs otherwise writes the numbers that
  hold for the reading given here.
- Plan JSON drops these keeps. *(Amended 2026-12-26: it now carries the other keeps in `keeps`; a site keep
  is still dropped and named among the dropped clauses, as are `stacked` and a keep that names a positioning axis.)*

## Alternatives considered

- **Importing the reader from the resolver.** Simplest, and every page that draws a plan then
  loads the lot's geometry whether or not the plan writes a site keep. Refused for the size of
  the path every first compile loads.
- **Leaving a site keep out of a build without the reader.** A keep that is not reported reads
  as one that holds. Refused: it is listed, and said not to have been checked.

- **Fields on `site`** (`site { setback … far … }`): refused by the owner's ruling. A field would be data with no
  check, or a check with no grade and its own diagnostic family.
- **A rule profile per jurisdiction:** the numbers are per lot, not per country, and a profile
  would claim a reading of regulations nobody here has read.
- **`hard` by default, as other keeps:** a plan that copies a planning note would start to fail
  `--strict` on a number the compiler has no authority over. The author opts in with one word.
- **Bounding boxes for speed:** refused by the hard rule that a derived position comes from the
  shape. The closed forms are cheap, and the caps bound the rest.
