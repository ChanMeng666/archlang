# dataset/convert/ — open floor-plan tables to `.arch`

Card RM9.29. `npm run dataset:convert -- <table.csv> --source <source.json>` reads a geometry table in the shape the
Swiss Dwellings family of datasets uses and writes one `.arch` plan per floor, a report, and a
sample comparison. It is repository tooling: outside the core, no new dependency, nothing
downloaded, uploaded or published.

**This is a conversion, not a survey.** A converted plan is a reading of someone else's drawing
under stated rules. It is not an accurate record of a real building, and the report says what each
floor lost on the way.

## Status

- **Licences: not verified.** The card asks for the original terms to be read first. The session
  that wrote this converter could not reach the 4TU record (DOI
  `10.4121/e1d89cb5-6872-48fc-be63-aadd687ee6f9`), the Zenodo record of the original Swiss
  Dwellings, the CC BY 4.0 legal code or ResPlan's home: its network refused those hosts. The one
  page it read, the Modified Swiss Dwellings code repository, carries no licence file. So the
  licence named on the card (CC BY 4.0, version 2 of the 4TU record) is still the card's claim,
  unconfirmed. Until someone reads the terms at the source and records the version and date here,
  no converted data may be published, and ResPlan stays out.
- **The card is not done.** Still open: the licence check, a run on the real table, ten floors
  checked by a person against the source drawings, a data card, and feedback to RM9.32.
- **Not measured on real data.** Every number below comes from the self-authored sample. The
  pass rate and the failure distribution on the real tables are unknown.
- **Nothing is published.** Output goes to the git-ignored `dataset/out/convert/`. It is not
  part of the Hugging Face dataset, is never mixed into the eval corpus, and carries no canary.

## What is in the repository

| File | What it is |
| --- | --- |
| `table.ts` | the CSV and WKT readers, their limits, the declared source, and file names |
| `msd.ts` | the converter: the geometry steps, the emitted text, and what the table says about a floor |
| `geom.ts` | plane geometry helpers |
| `report.ts` | the compiler check per floor, the comparison with the source, the summary and the sample table |
| `cli.ts` | the command |
| `sample.ts`, `sample/floors.csv`, `sample/source.json` | twenty-one floors **invented here** in the table's shape, and the declaration that says so; no row comes from any dataset |

## The table it reads

One row per entity. Columns are found by name, in any order:

- `floor_id`, else `plan_id`: the floor a row belongs to (`--group-by <column>` names another);
- `entity_type`: `area`, `separator`, `opening`, `feature`;
- `entity_subtype`, else `roomtype`: `LIVING_ROOM`, `WALL`, `DOOR`, …;
- `geom`, else `geometry`: a WKT `POLYGON` or `MULTIPOLYGON`, in metres, y up.

The column names and subtype values are those of the Modified Swiss Dwellings curation code. They
have not been checked against the released file.

## The source it must be told

`--source <file.json>` is required. The file names where the table came from:

```json
{
  "name": "the dataset's name",
  "version": "the version of the record the table was taken from",
  "reference": "a DOI or URL",
  "author": "who made the dataset, as its record names them",
  "copyright": "the copyright notice the record carries",
  "licence": "the licence the table is used under",
  "licence_url": "a link to that licence's text",
  "licence_checked": "unverified"
}
```

`licence_checked` stays the word `unverified` until someone has read the terms at the source; then
it says who read them, when and where. All eight fields are required and are copied into the comment lines that open
every `.arch`, into `report.json` and into the first lines of `sample.md`. `sample/source.json`
describes the sample table and says it is fictional.

## What it does

1. Metres, y up, become whole millimetres, y down, with the areas' top-left corner at (1000, 1000).
2. Each area is cleaned (repeated and collinear points go) and must be a simple ring.
3. The source draws a room as its clear floor, so rooms either side of a wall are a wall apart.
   Each edge is cut wherever what it faces changes (another room begins, a wall ends or changes
   thickness), and each piece is pushed out to the middle of what it faces: half the gap to the
   room across when a wall fills it, else half the wall drawn on it, else nothing. Corners are
   re-cut from the moved pieces. A piece at most 150 mm long, or one whose reading is not steady
   along it, takes the reading of its neighbours: where two walls meet, a line across the edge
   says nothing about the wall along it.
4. Coordinates within 3 mm on one axis become one coordinate, and a corner that lands on another
   room's edge becomes a vertex of that edge, so two rooms at a wall share one centreline.
5. Walls are read back off the finished rings piece by piece: a piece with wall drawn across it,
   centred on it, is a wall of that thickness (to 10 mm), `partition` with a room on both sides and
   `exterior` otherwise. Runs on one line with one thickness are joined. Two rooms that touch get
   no wall. A wall polygon is solid between its outer ring and its holes.
6. A wall polygon no room edge runs along (a spur into a room) is written from its own outline
   when it is a plain rectangle.
7. A run of at least four short chords on one circle, each turning at most 20°, is written as
   `arc`. A regular polygon of up to 17 sides stays a polygon.
8. Each door and window goes on the nearest wall within reach, `at (x,y) … wall <id>`, as wide as
   its polygon is along that wall.

## What it changes or leaves out, and where that is counted

`report.json` lists these per floor (`issues`, `left_out`) and in total.

These changes are the conversion itself, apply to every floor, and are **not** counted:

- metres become whole millimetres;
- a room's outline moves from its clear floor to the wall centrelines;
- repeated points and points on the line of their neighbours (within 0.5 mm) leave a ring;
- coordinates within 3 mm on one axis become one, and a corner within 3 mm of another room's edge
  becomes a vertex of that edge;
- a wall's thickness is read to the nearest 10 mm, at least 50; under 30 mm reads as no wall;
- a piece of an edge at most 150 mm long, or one whose reading is not steady, takes its
  neighbours' reading;
- wall runs on one line with one thickness and kind are joined, and where two rooms read one
  piece of wall differently the reading most of them give is kept (the thinner on a tie);
- a wall written from its own outline runs on to the centreline of the wall it butts into;
- an opening is placed at its centre's foot on the wall's centreline, its width to the nearest
  10 mm; only the outer ring of an opening or column polygon is read;
- a recovered arc's radius is a whole number of millimetres through three of its points;
- of two readings of one curved wall, the longer is kept.

Everything else is counted by name:

| Case | What happens | Counted as |
| --- | --- | --- |
| A room with a hole | the outline is kept, the hole dropped; a rectangular `COLUMN` is still drawn | `hole_dropped`, `hole_dropped_mm2` |
| Two rooms touching, no wall | one shared edge, no wall, and so no way through in the access graph | visible as `W_ROOM_DISCONNECTED` |
| A gap of at most 100 mm with no wall drawn | closed up, no wall | `bare_gap_closed` (per room edge) |
| A wall drawn up to 25 mm off a room's edge | the room runs to that wall's centreline all the same | `face_gap_closed` (per room edge) |
| A wall, opening or column polygon with under three points, or far outside the floor | dropped | `sliver_entity` |
| A curve of radius over 46,705 mm | stays chords (the compiler refuses a shallower arc, `E_ROOM_ARC_SAG`) | not counted: nothing changes |
| A run of chords on one circle | written as `arc` | `arc_recovered` (per curve) |
| A curved edge of an outdoor area | stays chords | `outdoor_arc_as_chords` |
| Balcony, loggia, terrace, patio, garden | `outdoor`; a balcony that is not a rectangle becomes `paving` | `balcony_polygon_as_paving` |
| Shaft, void, lightwell, elevator area | shapes the walls round it, is not a room | `left_out.area_*` |
| Railing, feature (toilet, sink, …), other separators | left out | `left_out.<type>_<subtype>` |
| A column that is not an axis-aligned rectangle | left out | `left_out.column_not_a_rectangle` |
| A rectangular wall no room edge runs along | written from its own outline | `wall_off_room_edge_kept` |
| Any other wall no room edge runs along | left out | `left_out.wall_not_on_room_edge` |
| A subtype the table does not know | a room labelled with its name, no `uses` | `unmapped_subtype` |
| `MULTIPOLYGON` area | one room per part | `multipolygon_split` |
| Unreadable or empty geometry | row dropped | `bad_geometry` |
| Geometry text over 131,072 characters, a ring over 2,000 vertices | row dropped | `geometry_too_long`, `ring_too_long` |
| A self-crossing or sliver area | row dropped | `self_intersecting_area`, `sliver_area` |
| A room whose centreline ring crosses itself | keeps its clear-floor ring | `centreline_failed` |
| An opening with no wall in reach, too narrow, wider than its wall, or over another | dropped | `door_off_wall`, `window_too_narrow`, … |
| An opening running past its wall's end | moved onto the wall | `door_moved_onto_wall` |
| A floor with no area, no room, no id, or wider than 2 km | skipped | `skipped_reasons` |
| A floor over 5,000 rows, 5,000 polygons, 60,000 vertices or 300 million work steps | skipped | `too_many_entities`, `too_many_polygons`, `too_many_vertices`, `work_limit` |

Every floor in `report.json`, whether converted, skipped or failing to compile, carries a `table`
block: its room, window and door rows, counted before any geometry is read and before any reason
to skip, and `rooms_dropped`, the room rows refused one by one with row number and reason. On a
skipped floor every room row is lost: the block gives their count and `skipped` gives the reason,
and rows are listed one by one only if they were refused before the floor was skipped. The
summary's `room_rows` adds these up over the table. `sample.md` writes each floor's count
differences, `issues` and `left_out` under its table.

Door swings, hinge sides and window kinds are not in the source and are not invented: every door
is written as the language's default.

## Limits

Each is a count checked before the work it bounds; none is a time.

| Limit | Value | Past it |
| --- | --- | --- |
| One CSV field | 131,072 characters | the rest is not kept; the row is `geometry_too_long` |
| One ring | 2,000 vertices | the row is `ring_too_long` |
| One floor | 5,000 rows, 5,000 polygons (every part of every `MULTIPOLYGON`), 60,000 vertices | the floor is skipped |
| One floor's work | 300 million charged steps | the floor is skipped as `work_limit` |

The largest regular floor the row cap admits (992 rooms, 4,962 rows) costs 102 million steps (a
test pins the count; no time is recorded here). A floor built to be slow reaches the limit and is
skipped. The whole table's rows are held in memory until the file ends (a floor's
rows need not be adjacent), so memory grows with the table; the file's text is read in 1 MiB
chunks and never held whole. A quoted field that never closes is an error naming its record.

## Running it

```bash
npm run dataset:convert -- dataset/convert/sample/floors.csv --source dataset/convert/sample/source.json
npm run dataset:convert -- /path/to/table.csv --source /path/to/source.json --out /path/to/out --sample 10
npm run dataset:convert -- --write-sample      # regenerate sample/ from sample.ts
```

It writes `<out>/<file>.arch`, `<out>/report.json` and `<out>/sample.md`, and prints the summary.
A file is named after its floor id reduced to letters, digits, `.`, `_` and `-`; two ids that
reduce to one name, or to names differing only in letter case, get `-2`, `-3`, … and each floor's
`file` is recorded in `report.json`. Running again into the same directory removes the `.arch`
files the earlier run recorded there and this run did not write again (only those: a file the
earlier report does not name, or one that does not open with this tool's `# Source:` line, is left
alone), and lists them as `removed_stale`. A table or source file that cannot be read exits 2. `--sample` and `--limit` take whole numbers and anything else
is refused.
Each floor is checked in-process with `compile()` and `lint()`: no compile diagnostic and no lint
warning is the bar `arch validate --strict` sets (`valid` is the same without the warnings).

## The sample, measured

Twenty-one invented floors: a four-room flat, the same flat turned 30° and mirrored, an open
kitchen, a slanted partition, a curved bay drawn in chords, a room with a hole, a balcony, walls
cut at their doors, a shaft, a floor of bad rows, an edge that is part wall and part open, a wall
standing into a room, four walls drawn as one polygon with a hole, a corridor whose side changes
thickness, a wall across a room, the same wall with both rooms 10 mm short of it, one line of wall
thin then thick, a wall with a room behind only part of it, and two floors with nothing to convert.

| | |
| --- | --- |
| Floors | 21: 19 converted, 2 skipped (`no_areas`, `no_rooms`) |
| Compile with no error (`validate`) | 19 of 19 |
| Clean under `validate --strict` | 5 of 19 |
| Every room row of the table became one room | 17 of 19 (the bad-row floor keeps 1 of 6; one floor writes a two-part `MULTIPOLYGON` row as two rooms) |
| Every window row became a window | 18 of 19 (the bad-row floor keeps 1 of 3) |
| Every door row became a door | 18 of 19 (the bad-row floor keeps 2 of 3) |
| Every converted room's area within 2 % of the source | 18 of 19 (the floor whose one room is drawn straight through a wall reads 2.5 % less: the output's net area leaves the wall out) |
| Door-connected room pairs equal | 19 of 19 |
| Wall-sharing room pairs equal | 19 of 19 |

The last three rows compare only the rooms the converter kept, and read the source side from the
same parsed and cleaned rings the conversion starts from: they check the later steps (centrelines,
walls, hosting), not the reading of the table.

Why the other fourteen fail `--strict` (floors raising each warning): `W_ROOM_DISCONNECTED` 9,
`W_NO_ENTRANCE` 6, `W_ROOM_NO_FIXTURE` 5, `W_BEDROOM_NO_WINDOW` 3, `W_OPENING_AT_JUNCTION` 3,
`W_HABITABLE_NO_WINDOW` 2, and one each of `W_DOOR_NEAR_CORNER`, `W_LEAF_ACROSS_DOORWAY`,
`W_LEAF_TOO_WIDE`, `W_SWING_OBSTRUCTED`. Seven of the floors added for review have no door or no
window at all, which is where most of the entrance and window warnings come from. A table with no fixtures and no door swings can
be expected to raise the rest, so on real data the strict rate is likely to be low for the same
reasons. That is a guess until it is measured. A test pins these numbers.

On a turned floor `describe()` can list more wall-sharing pairs than the source has: its
`adjacent` reads room edges within 200 mm, which takes in some rooms that only meet at a corner.

## Before any real run

1. Read the licence on the 4TU record and on the original Swiss Dwellings record, and write the
   name, version and date under Status. Stop if derivatives may not be redistributed.
2. Download the table to a directory outside the repository, write its `source.json` beside it
   (`licence_checked` naming who read the terms and when), and run the command on it.
3. Check ten floors of `sample.md` by eye against the source drawings.
4. Publishing is a separate owner decision the card does not grant.
