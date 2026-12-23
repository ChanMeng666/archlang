# A column standing on the floor in front of a fixture (RM9.377)

Card RM9.377 (`../cards.md`). A design note only: it changes no source byte, no ADR, no field and
no rule. Everything under "today" was run through the CLI's own build of `main` at `63aee0b`,
after RM9.376 (#2119) and RM9.438 (#2160) landed. "With columns" figures come from a throwaway
copy of `src/` with the columns added to the two existing measures (§5); that copy is not in this PR.

**In short.** Lint and `describe()` do not see a `column` in front of a fixture, at any distance,
with or without `clear front`. The recommendation is to add columns to the two measures that exist,
not to build a third. No plan in the repository would gain a warning or move a locked result.

## 1. What is missed today

A 6000 × 5000 room with a `kitchen_sink` at (2000,100), 800 × 600, so its face is at y 700 and it
needs 550 mm. The WC is at (2000,100), 400 × 700: face at y 800, 450 mm. Gaps are from the face to
the column's near edge.

| Sample | Today | With columns (§5) |
|---|---|---|
| Sink, 300 × 300 column in the middle, gap 300 | silent | `W_FURN_CLEARANCE`, 300 mm left |
| The same with `clear front 550` | silent, `describe` says 550 of 550 | `W_FURN_CLEAR_FRONT`, `describe` 300 of 550 |
| WC, column in the middle, gap 250 | silent | `W_FURN_CLEARANCE`, 250 mm left |
| The same with `clear front 450` | silent, 450 of 450 | `W_FURN_CLEAR_FRONT`, 250 of 450 |
| **Enters the strip by 1 mm** (gap 549), declared | silent, 550 | warns, 549, 1 mm short |
| Enters by 1 mm, not declared | silent | silent: 549 is above the 330 mm of RM9.438 |
| Gap 329, then 330, not declared | silent, silent | warns, silent |
| **Only touches** the strip's far edge (gap 550) or its side, declared | silent | silent, 550 |
| Overlaps the strip's side by 1 mm, gap 200, declared | silent, 550 | warns, 200, as a chair there does today |
| Stands against the face (gap 0), not declared | silent | warns, 0 mm left |
| 200 × 200 column off to one side, gap 200, not declared | silent | silent: half the sink's front is free |
| WC, column edge on the pan's centreline, then 1 mm short of it, gap 250 | silent, silent | warns, silent |
| **Other storey**, same coordinates, declared | silent, 550 | silent, 550 |
| Both on storey 2, declared | silent, 550 | warns, 300, on storey 2 only |
| **Several**: columns at 300 and 200, either source order, declared | silent, 550 | one warning, 200 |
| Several: chair at 100, column at 200 | names the chair, 100 | unchanged |
| Several: column at 100, chair at 300 behind it, declared | names the chair, **300** | names the column, 100 |
| Several: a counter and a column that meet at the sink's middle, gap 200 | silent | warns: read as one, as RM9.438 reads two counters |
| `partition` wall between the sink and the column, not declared | silent | silent: RM9.438's wall test |
| **Turned** 0, 90, 180 and 270, each plain, `mirror x` and `mirror y` (12 placements) | silent, 550 in all 12 | the same in all 12: 549 warns and 550 does not (declared); 329 warns and 330 does not |

Controls in the sink's 300 mm place, today: a `chair`, a `washer` and a `basin` each warn. So the
strip is read, and the column is what is left out.

Two more readings of the same gap:

- **`clear sides`.** A double bed with `clear sides 600` and a column 200 mm away reads 600 of 600.
- **A suggested position can stand on a column.** In an empty 2400 × 2000 bathroom with a
  400 × 400 column at (1000,100), `W_ROOM_NO_FIXTURE` quotes `bathtub … anchor top flush`, which
  covers that column. With a `chair` there, the hint refuses the place.

**Why.** `clearWorldOf` (`src/furniture-relation.ts`) takes furniture, walls and doors, as ADR 0029
§4 lists them. `furnClearance` hands `frontBlockers` only furniture, and `placementClear`
(`src/lint/fixture-paste.ts`) reads furniture, walls, doors and openings. No lint rule on
furniture reads a `column`.

## 2. What the corpus would do

**Result: no plan gains a warning, no plan loses one, and no locked result of a plan moves.** This
holds for the recommendation and for every wider variant tried: any entry into the strip instead of
RM9.438's test; every fixture family with a catalogue depth, not three; and columns in the suggested
positions. For each variant, all of `lint()` (words and hints included) and all of `describe()` were
compared with today's.

### 2.1 What was scanned

3218 tracked text files. The 665 `.arch` files, every `arch` block in Markdown, every string in JSON
(the compressed evaluation results too), the Plan JSON and OpenPlan3D fixtures through their
importers, and every literal string in TypeScript and JavaScript that says `column` or `import`.
Imports were followed. 181 of these sources resolve to a plan with a column. 167 of the 181 have no
furniture, so there is no front to measure. The other 14, one by one:

| Source | Columns | Pieces | Pieces with a front to check | Nearest column to a checked strip | New warnings |
|---|---|---|---|---|---|
| `examples/museum.arch` | 20 | 29 | 13 | 10,700 mm | none |
| `examples/transit-hall.arch` | 11 | 37 | 16 | 8500 mm | none |
| `examples/showcase/ferry-terminal.arch` (2 storeys) | 5 | 118 | 42 | 6859 mm | none |
| `examples/showcase/library-pavilion.arch` (2 storeys) | 8 | 125 | 11 | 5450 mm | none |
| `examples/showcase/studio-office.arch` | 15 | 54 | 24 | 900 mm (a treadmill) | none |
| `tools/extend-without-fork/example/engine.arch` | 1 | 6 | 3 (one is a bed's `clear front`) | 6413 mm | none |
| `test/title-block/h15-215-west-gwinnett.arch` | 3 | 9 | 3 | no column is in front of a face on the same storey | none |
| `tools/plan-to-geojson/example/plan.arch` | 1 | 2 | 0 | | none |
| `tools/plan-to-geojson/example/plan.json` | 1 | 2 | 0 | | none |
| `test/rendered-theme.test.ts`, line 380 | 1 | 2 | 0 | | none |
| `test/export-dxf.test.ts`, line 286 | 1 | 1 | 0 | | none |
| `test/plan-json-dropped.test.ts`, line 41 | 1 | 1 | 0 | | none |
| `test/plan-json-dropped.test.ts`, line 188 | 1 | 1 | 0 | | none |
| `packages/archlang-3d/test/terrain.test.ts`, line 497 | 1 | 1 | 0 | | none |

The other `.arch` files with a column have no furniture: `mono-canopy` and `veranda` (3D roof
fixtures) and `shared-grid`.

### 2.2 The second count

#2160's first list missed ten plans, so this one was counted again another way, with no lint code.
A separate script read only what the CLI publishes: `compile -f json` for the boxes, `describe` for
the turns, `--facts clearances` for the catalogue depths. It intersected the rectangles itself.
It found the same `.arch` files and no overlap. The same arithmetic on the resolved elements of
all 181 sources, inline ones included, gave no overlap either (2737 piece and column pairs) and the
distances in the table.

Sources a test builds at run time are the scan's blind spot, so they were handled apart:

- **Random plans** (`test/helpers/arbitrary-plan.ts`): 3000 drawn, 1516 with a column, none moved.
- **Plans pasted together from parts**: I read every test file that writes a column and also a fixture
  with a depth (`equivariance-corpus`, `error-value`, `format`, `lang`, `lint-room-past-roof`,
  `rectilinear-sides`, `spec-forms`, `tables/edit`, `tables/room-past-roof-plans`). Only `format`
  has both in one plan. Its column stands 400 mm to the side of the sink's strip.
- **`finish()` and `repair()`** on the nine `.arch` files that have columns and are not 3D fixtures:
  the same output with and without columns.
- **Not covered:** held-out plans kept outside this repository, and the full test suite, which
  is CI's.

### 2.3 What would move

- **By this design:** the generated `docs/error-codes.md` and whatever pins the catalogue's words,
  because `W_FURN_CLEARANCE`'s cause would name columns. No plan digest, picture, PDF or 3D file.
- **By going further:** counting a column in `W_FURNITURE_OVERLAP` would change `studio-office`.
  Its server rack (x 11400–12000, y 150–1150) stands 200 × 50 mm inside a column
  (x 11800–12200, y −200–200). That check is not proposed here.
- **A zero is not proof the check works.** No plan in the corpus exercises it, so the implementing
  PR needs its own fixture pair (§7).

## 3. Option A: check it outside, from public geometry

No source change. The second count above is this option, and it worked: Plan JSON has each column's
and piece's rectangle, `describe` has the turn, and `--facts clearances` has the depth.

| For | Against |
|---|---|
| Available today; nothing in the language moves | `lint` stays silent and `describe` still says 550 of 550, which is wrong for whoever does not run the script |
| A user can choose any depth | It joins three calls. Plan JSON writes one file per storey without the storey's number inside it |
| | It must copy the 330 mm and middle-of-the-front tests, or it disagrees with lint |
| | Hints, `finish` and `repair` still suggest places on a column |

It suits a user's own stricter rule. It does not repair a `measured` value that is wrong.

## 4. Option B: add columns to the two measures there are (recommended)

| Reading | Today's measure | Change |
|---|---|---|
| Declared `clear front` and `clear sides` | `clearWorldOf` → `measureClear` | Columns become a fourth obstacle, measured by the same `polygonStandoff` |
| Catalogue depth at a sink, basin or WC | `frontBlockers` (RM9.376, RM9.438) | A column is one more **fixed piece**: under 330 mm and across the middle, alone or with what it touches |
| Suggested positions | `placementClear` | Refuse a place on a column, or one whose front a column blocks |

**Why a fixed piece and not an appliance.** RM9.376 counts an appliance as soon as it enters the
strip. RM9.438 counts a WC, a basin or a worktop only when nobody can get in front of the fixture.
A column is closer to the second: it cannot be moved, and a 120 mm post at the edge of a sink's
strip leaves the sink usable. The strict test would report that post and could suggest only
moving the sink. An author who wants every millimetre writes `clear front`, which is exact.

The choice cannot be settled from the examples: both tests report nothing there. The 330 mm is
ArchLang's own convention, with no source (RM-D406), and this note adds no figure.

**What stays as it is:**

- A `clear front` at least as deep as the catalogue replaces it; a shallower one does not. With
  `clear front 100` and a column at 300, `describe` reads 100 of 100 and `W_FURN_CLEARANCE` warns.
- The other families with a depth (hob, counter, shower and so on) count only free-standing pieces.
  A column 200 mm in front of a stove stays unreported, as a washer there is.
- `W_WC_SIDE_CLEARANCE`, door swings, doorway landings and the walking routes do not read columns (§6).

## 5. How it behaves

**Lint and `describe` agree because one function answers both.** `describe().furniture[].clear`
and `W_FURN_CLEAR_FRONT|SIDES` both call `clearWorldOf`. The columns go in as a required argument
of that function, so a caller that forgets them does not compile. `measured` keeps its name and type.
Lint names the obstacle; `describe` gives only the depth, as it does for a chair. The catalogue
check stays lint's alone: `catalogue_front_mm` in `--facts clearances` is what the catalogue lists,
not a finding that the space is free.

**The words.** `Fixture "WC" needs 450 mm of clear space in front but a column leaves 250 mm (200 mm
short).` The message gives no id; the hint does. Today's first two hints say to move or shrink the
obstacle. For a column they must go: the source does not say whether it carries load, so the hints
offer only to move or turn the fixture. When a column and a chair both block, the nearest is named,
and at equal depth the name decides, as now.

**Work.** Columns and pieces share the limit of 5000 elements (`MAX_ELEMENTS`), so fronts × columns
is never more than the pieces × pieces that lint already allows. One pass over a front's columns is
added to the pass over its furniture, and the walls are still read once per piece. On the throwaway
copy, 1000 sinks and 1000 columns took 387 ms against 218 ms without the check; 2000 sinks alone
take about 800 ms. `standingBefore` must take in columns too, or each suggested position measures
them again. The implementing PR proves this by counting, as RM9.438's tests do, not by time.

**What is not measured has to say so.**

| Case | Today | In the design |
|---|---|---|
| Curved wall in the strip, catalogue check | coverage reason `curved-front-wall` | the same reason, reached by a column as by a WC |
| Curved wall in a declared zone | not measured, a limit stated in ADR 0029 §4 | unchanged |
| A plugin's own `column` with no `size` (a round one, in `test/plugins.test.ts`) | nothing reads it | must not throw. It is skipped, with a new coverage reason. `clear.measured` is then an upper limit |
| A round column in an OpenPlan3D file | dropped on import, with `W_IMPORT_DROPPED` | unchanged: no column, so no finding |

`column` in the language is always a rectangle, and quarter turns keep it one, so no bounding box
is needed. A column cannot stand outside the `level` blocks of a multi-storey plan
(it is an error), so each storey's own list is complete.

## 6. Other fixed things

Each stood 300 mm in front of the same sink, on today's build. "Missing" is what the model would
need before a warning could be true.

| Thing | `clear front 550` | Catalogue check | Evidence or missing fact |
|---|---|---|---|
| Wall, straight | 350 (it was drawn 350 away), warns | **silent** | Measured in one check and not the other |
| `fireplace`, `radiator`, `island`, `planter` | 300, warns | warns | Furniture, already counted |
| `elevator` | 550, silent | silent | The shaft is a rectangle and solid. Nothing missing but its door side |
| `stair` | 550, silent | silent | Missing: which part is low enough to stop a person and which is head height above the floor |
| `escalator` | 550, silent | silent | As a stair |
| `void` | 550, silent | silent | A hole in the floor, or a shaft with walls? The plan does not say which |
| `fence` | 550, silent | silent | A line with no thickness to measure to. Belongs outdoors |
| `outdoor` surface | 550, silent | silent | A surface, not an obstacle; the overlap has its own warning |

**Silent here means "not checked", never "clear".** None of these is part of this design.

Columns are also unread by other checks. Shown on samples today: a column inside a door's swing (a
chest there raises `W_SWING_OBSTRUCTED`), beside a WC (a washer there raises
`W_WC_SIDE_CLEARANCE`), and inside a sink's own footprint (a chair there raises
`W_FURNITURE_OVERLAP`). The walking grid takes only furniture and walls as well
(`src/analyze/nav-grid.ts`), read from the code and not run.

## 7. Recommendation

**Option B, in one PR, for columns only.** The three rows of §4 belong together: a check that counts
columns while the hints do not would suggest places that it then reports.

The PR should have:

1. A fixture pair: a WC with a column 250 mm in front, and its twin with the column clear.
2. Tests for every bold row of §1, and for 329 and 330 mm, the WC centreline, a column with a counter,
   a wall between, `clear sides`, and a hint that is quiet once followed.
3. The plugin column with no `size`: no throw, and the coverage line says it was not measured.
4. A count of measurements, not a time.
5. The §2 scan again on the `main` of that day. Any plan that moves stops the PR.
6. ADR 0029 §4's obstacle list amended, once the owner has agreed to question 1.

It should not say anything about load, change the 330 mm, add a field to `describe`, or raise the
warning to an error.

## 8. Questions for the owner

1. **May ADR 0029 §4 be amended so that a `column` counts as an obstacle in `clear front` and
   `clear sides`?** Recommended: **yes**. Without it `describe` keeps reporting space that is not there.
2. **With no `clear` written, should a column warn only when it leaves under 330 mm in the middle of
   a sink's, basin's or WC's front, as another fixture does, rather than as soon as it enters the strip?**
   Recommended: **yes, only under 330 mm**; whoever needs more writes `clear front`.
3. **Should the other checks in §6 that miss columns (door swings, WC sides, overlaps, walking routes) and
   the other fixed things wait for cards of their own?** Recommended: **yes**. An overlap check
   would already change `studio-office`, so it needs its own decision.
