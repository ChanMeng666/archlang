# dataset/convert/ — open floor-plan tables to `.arch`

Card RM9.29. `npm run dataset:convert -- <table.csv>` reads a geometry table in the shape the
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
- **Not measured on real data.** Every number below comes from the self-authored sample. The
  pass rate and the failure distribution on the real tables are unknown.
- **Nothing is published.** Output goes to the git-ignored `dataset/out/convert/`. It is not
  part of the Hugging Face dataset, is never mixed into the eval corpus, and carries no canary.

## What is in the repository

| File | What it is |
| --- | --- |
| `msd.ts` | the converter: CSV and WKT readers, the geometry steps, the emitted text, and facts read from the source alone |
| `geom.ts` | plane geometry helpers |
| `report.ts` | the compiler check per floor, the comparison with the source, the summary and the sample table |
| `cli.ts` | the command |
| `sample.ts`, `sample/floors.csv` | thirteen floors **invented here** in the table's shape; no row comes from any dataset |

## The table it reads

One row per entity. Columns are found by name, in any order:

- `floor_id`, else `plan_id`: the floor a row belongs to (`--group-by <column>` names another);
- `entity_type`: `area`, `separator`, `opening`, `feature`;
- `entity_subtype`, else `roomtype`: `LIVING_ROOM`, `WALL`, `DOOR`, …;
- `geom`, else `geometry`: a WKT `POLYGON` or `MULTIPOLYGON`, in metres, y up.

The column names and subtype values are those of the Modified Swiss Dwellings curation code. They
have not been checked against the released file.

## What it does

1. Metres, y up, become whole millimetres, y down, with the areas' top-left corner at (1000, 1000).
2. Each area is cleaned (repeated and collinear points go) and must be a simple ring.
3. The source draws a room as its clear floor, so rooms either side of a wall are a wall apart.
   Each edge is pushed out to the middle of what it faces: half the gap to the room across when a
   wall fills it, else half the wall drawn on it. Corners are re-cut from the moved edges.
4. Coordinates within 3 mm on one axis become one coordinate, and a corner that lands on another
   room's edge becomes a vertex of that edge, so two rooms at a wall share one centreline.
5. Walls are read back off the finished rings: an edge with wall drawn across it is a wall of
   that thickness (to 10 mm), `partition` with a room on both sides and `exterior` otherwise. Runs
   on one line are joined. Two rooms that touch get no wall.
6. A run of at least four short chords on one circle, each turning at most 20°, is written as
   `arc`. A regular polygon of up to 17 sides stays a polygon.
7. Each door and window goes on the nearest wall within reach, `at (x,y) … wall <id>`, as wide as
   its polygon is along that wall.

## What it changes or leaves out, and where that is counted

`report.json` lists these per floor (`issues`, `left_out`) and in total.

| Case | What happens | Counted as |
| --- | --- | --- |
| A room with a hole | the outline is kept, the hole dropped; a rectangular `COLUMN` is still drawn | `hole_dropped`, `hole_dropped_mm2` |
| Two rooms touching, no wall | one shared edge, no wall, and so no way through in the access graph | visible as `W_ROOM_DISCONNECTED` |
| A gap of at most 100 mm with no wall drawn | closed up, no wall | not counted separately |
| Balcony, loggia, terrace, patio, garden | `outdoor`; a balcony that is not a rectangle becomes `paving` | `balcony_polygon_as_paving` |
| Shaft, void, lightwell, elevator area | shapes the walls round it, is not a room | `left_out.area_*` |
| Railing, feature (toilet, sink, …), other separators | left out | `left_out.<type>_<subtype>` |
| A column that is not an axis-aligned rectangle | left out | `left_out.column_not_a_rectangle` |
| A wall polygon no room edge runs along | left out | `left_out.wall_away_from_rooms` |
| A subtype the table does not know | a room labelled with its name, no `uses` | `unmapped_subtype` |
| `MULTIPOLYGON` area | one room per part | `multipolygon_split` |
| Unreadable or empty geometry | row dropped | `bad_geometry` |
| A self-crossing or sliver area | row dropped | `self_intersecting_area`, `sliver_area` |
| An opening with no wall in reach, too narrow, wider than its wall, or over another | dropped | `door_off_wall`, `window_too_narrow`, … |
| An opening running past its wall's end | moved onto the wall | `door_moved_onto_wall` |
| A floor with no area, no room, no id, over 5,000 entities, or wider than 2 km | skipped | `skipped_reasons` |

Door swings, hinge sides and window kinds are not in the source and are not invented: every door
is written as the language's default.

## Running it

```bash
npm run dataset:convert -- dataset/convert/sample/floors.csv
npm run dataset:convert -- /path/to/table.csv --out /path/to/out --sample 10
npm run dataset:convert -- --write-sample      # regenerate sample/floors.csv from sample.ts
```

It writes `<out>/<floor>.arch`, `<out>/report.json` and `<out>/sample.md`, and prints the summary.
Each floor is checked in-process with `compile()` and `lint()`: no compile diagnostic and no lint
warning is the bar `arch validate --strict` sets (`valid` is the same without the warnings).

## The sample, measured

Thirteen invented floors: a four-room flat, the same flat turned 30° and mirrored, an open
kitchen, a slanted partition, a curved bay drawn in chords, a room with a hole, a balcony, walls
cut at their doors, a shaft, a floor of bad rows, and two floors with nothing to convert.

| | |
| --- | --- |
| Floors | 13: 11 converted, 2 skipped (`no_areas`, `no_rooms`) |
| Compile with no error (`validate`) | 11 of 11 |
| Clean under `validate --strict` | 4 of 11 |
| Room count equal to the source | 11 of 11 |
| Every room area within 2 % of the source | 11 of 11 (largest difference 0.6 %: the dropped hole) |
| Door-connected room pairs equal | 11 of 11 |
| Wall-sharing room pairs equal | 11 of 11 |

Why the other seven fail `--strict` (floors raising each warning): `W_ROOM_NO_FIXTURE` 4,
`W_OPENING_AT_JUNCTION` 3, `W_ROOM_DISCONNECTED` 2, and one each of `W_DOOR_NEAR_CORNER`,
`W_LEAF_ACROSS_DOORWAY`, `W_LEAF_TOO_WIDE`, `W_SWING_OBSTRUCTED`. These are what a table with no
fixtures and no door swings can be expected to raise, so on real data the strict rate is likely
to be low for the same reasons. That is a guess until it is measured.

On a turned floor `describe()` can list more wall-sharing pairs than the source has: its
`adjacent` reads room edges within 200 mm, which takes in some rooms that only meet at a corner.

## Before any real run

1. Read the licence on the 4TU record and on the original Swiss Dwellings record, and write the
   name, version and date under Status. Stop if derivatives may not be redistributed.
2. Download the table to a directory outside the repository and run the command on it.
3. Check ten floors of `sample.md` by eye against the source drawings.
4. Publishing is a separate owner decision the card does not grant.
