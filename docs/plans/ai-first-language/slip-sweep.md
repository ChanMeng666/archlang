# AF116 · Where the first diagnostic points

Of 305 single edits, 179 produced a diagnostic. The first diagnostic covered the edit
82 times, including seven cascades. The mutually exclusive counts are **75 hits, 41
elsewhere, 63 cascades and 126 silent edits**.

Three results depend on the sites sampled. `drop-clause` removed only room labels
(53/53 silent), `mm-div-1000` changed only wall thicknesses (34/34 diagnosed) and
`past-wall` tried only 101% (8/8 diagnosed). The latter two each produced one
cascade. Excluding these three operators leaves **210 edits, with 35 hits, 41
elsewhere, 61 cascades and 73 silent edits**.

A **hit** measures location only. Of the 22 `change-use` hits, 18 flagged a
consequence of declaring a room `living` — a missing window (8), orientation (7),
room size (2) or access via a private room (1). None of those warnings says that
the use itself was wrong. The other four flagged missing kitchen fixtures.

The default dry run restored the original bytes in zero cases. In a separate control,
moving a window from 95% to 101% on a 10 m run let the fixer recover 95% exactly.
Starting at 90% produced the same repair but failed the byte comparison.

## Reproduce the measurement

Run `npx tsx scripts/slip-sweep.ts` in the repository root to print the [full run](#full-run)
below, starting with the seed line. The compiler and examples here are those of
`main@0fe8f4526`. The script keeps variants in memory. CI exercises the three hand-written
controls and the `--sample` inputs, `accessible.arch` and `one-room.arch`.

- Read every `.arch` under `examples/` in sorted relative-path order, resolving imports
  from the plan's directory. Start with zero compile and default lint diagnostics so
  every finding on a variant is new. The exclusions below account for eight scale
  warnings and six libraries without a drawing.
- A site is an eligible source occurrence. A loop or repeated placement can affect
  several objects through one edit. Each clean file contributes one draw per operator
  with sites in that file. Select the first 32 bits of SHA-256 of
  `116:<relative path>:<operator>` modulo the pool size as a zero-based index.
  Use the original text again for the next draw. A clean file with no editable text,
  an operator with no sites in the run or a stale or unchanged edit fails the run.
- The 54 clean plans and eight operators form 432 plan/operator pairs. **127 pairs
  had no eligible site** and produced no edit. They do not count as silent.
  Each of the remaining 305 pairs contributed one edit from the 5,636 sites
  across all plans. Related showcase variants count separately, so the rates
  describe this sample. They do not estimate how often authors make mistakes.

| Operator | Eligible change |
|---|---|
| id-letter | Replace the first ASCII letter of a referenced room or wall **declaration** with `z` (or `y` for `z`). Keep its uses intact. |
| drop-statement | Delete a reached wall, room, door, window, opening or furniture statement from its keyword through its last token. |
| drop-clause | Delete one room's quoted `label` clause without a placement override. |
| mm-div-1000 | Divide a positive integer wall thickness in millimetres by 1,000. |
| past-wall | Move the centre of an opening with a literal percentage to 101% of the wall run. |
| overlap | Grow one dimension by one grid step (1 mm without a grid). Use absolute, grid-aligned rectangles with a neighbour starting at the upper right or lower left on the same storey. |
| flip-door | Switch an explicit door hinge between left and right or an explicit swing between in and out. |
| change-use | Replace the first `uses` category with the first category in the grammar's list absent from that room. |

## Reading a row

Replace the original half-open byte range with **Insert** (`∅` deletes it).
The edited range has the same start and **New end**. All offsets are zero-based
UTF-8 bytes. Convert the core's UTF-16 indices on the edited string before comparing
locations. Compile findings come first, then default lint with duplicate off-wall
door reports suppressed. **Count** includes all emitted errors and warnings.

A location **covers** a nonempty edit when it contains the entire replacement
(`start ≤ editStart` and `editEnd ≤ end`). For deletion at byte `p`, require
`start ≤ p < end` or a zero-width location at exactly `p`. A location merely ending
at the cut misses. Check the first diagnostic's primary span, then each related
span, each in its own file. Only the edited file counts. Later diagnostics cannot
earn a hit. A missing location cannot cover anything.

1. **Silent** means zero diagnostics.
2. **Cascade** means four or more, regardless of coverage. Three is the reporting
   cutoff for a short list. This measures volume without inferring causation.
3. For one to three diagnostics, **hit** means the first covers the edit.
4. Otherwise the result is **elsewhere**. For example, reporting an unresolved
   reference at its use can be useful when the declaration changed.

**Restored** compares the `output_hash` of the CLI's `fix --dry-run --json` handler
on stdin with SHA-256 of the unmodified source. A valid repair can still differ in
position, spacing or spelling.

## Minimal silent reproductions

Each row gives a complete clean input. Replace the indicated text once or delete it
for `∅`. Both versions compile and return no default lint diagnostics. The example
column identifies a silent draw of the same kind in the full run.
The shortest examples (`drop-statement` and `flip-door`) contain neither rooms
nor sanitary fixtures. The `change-use` examples below have a room but no
fixtures, so they cannot expose a conflict between use and fittings.

| Operator | Example | Clean input | Replace | With |
|---|---|---|---|---|
| drop-statement | laneway-house.arch | `plan "P" { wall id=w exterior thickness 200 { (0,0) (4000,0) } window on w at 1500 width 600 }` | `window on w at 1500 width 600` | ∅ |
| drop-statement | library.arch | `plan "P" { wall id=w exterior thickness 200 { (0,0) (4000,0) } furniture sofa at (500,500) size 2400x900 label "Seating" }` | `furniture sofa at (500,500) size 2400x900 label "Seating"` | ∅ |
| drop-statement | showcase/drafting-sheets.arch | `plan "P" { wall id=w exterior thickness 200 { (0,0) (4000,0) } door on w at 50% width 900 swing in }` | `door on w at 50% width 900 swing in` | ∅ |
| drop-clause | one-room.arch | `plan "P" { room id=r at (0,0) size 4000x4000 label "Room" walls from rooms exterior 200 partition 100 door on r.top at 1000 from start width 900 }` | `label "Room"` | ∅ |
| drop-clause | corner-cafe.arch | `plan "P" { room id=r at (0,0) size 4000x4000 label "Lobby" walls from rooms exterior 200 partition 100 door on r.top at 1000 from start width 900 }` | `label "Lobby"` | ∅ |
| drop-clause | gallery-l.arch | `plan "P" { room id=r at (0,0) size 4000x4000 label "Gallery" walls from rooms exterior 200 partition 100 door on r.top at 1000 from start width 900 }` | `label "Gallery"` | ∅ |
| flip-door | gallery-l.arch | `plan "P" { wall id=w exterior thickness 200 { (0,0) (4000,0) } door on w at 50% width 900 hinge left }` | `hinge left` | `hinge right` |
| flip-door | one-room.arch | `plan "P" { wall id=w exterior thickness 200 { (0,0) (4000,0) } door on w at 50% width 900 swing in }` | `swing in` | `swing out` |
| flip-door | corner-cafe.arch | `plan "P" { wall id=w exterior thickness 200 { (0,0) (4000,0) } door on w at 50% width 900 swing out }` | `swing out` | `swing in` |
| change-use | courtyard-family.arch | `plan "P" { room id=r at (0,0) size 4000x4000 uses bedroom walls from rooms exterior 200 partition 100 door on r.top at 1000 from start width 900 window on r.bottom width 900 }` | `bedroom` | `living` |
| change-use | classroom-block.arch | `plan "P" { room id=r at (0,0) size 4000x4000 uses office walls from rooms exterior 200 partition 100 door on r.top at 1000 from start width 900 window on r.bottom width 900 }` | `office` | `living` |
| change-use | library.arch | `plan "P" { room id=r at (0,0) size 4000x4000 uses storage walls from rooms exterior 200 partition 100 door on r.top at 1000 from start width 900 window on r.bottom width 900 }` | `storage` | `living` |

### A furnished WC declared as a living room

Change only `uses wc` to `uses living`. Leave the WC and basin in place.

```text
plan "P" {
  room id=r at (0,0) size 4000x4000 uses wc
  walls from rooms exterior 200 partition 100
  door on r.top at 1000 from start width 900
  window on r.bottom width 900
  furniture wc in r anchor right flush size 700x400 rotate 90
  furniture basin in r anchor top-right flush size 600x450
}
```

Both versions compiled with zero diagnostics and passed default lint and strict
validation on the hosted ArchLang compiler build `1.83.0-0ccc60b4`. `describe`
classified the same room first as `Bathroom` and then as `LivingRoom`. This is a
separate reproduction, outside the 305 draws.

### What silence means

[RM9.0 §3.2](../product-roadmap/design/rm9.0-coverage-classes.md#32-声明不查的类)
treats room names as optional (CV22). CV27 applies when only a brief could tell us
that an item was required, a door should swing the other way or a room was meant
for another use. Those limits belong with AF121. Some silent edits leave clues
in the plan itself.

### Candidates for new rules

- **Sanitary fixtures in a living room.** In `two-storey.arch`, changing the
  upstairs room `bath` from `bath` to `living` leaves a WC, basin and shower.
  In `materials.arch` (`r_wc`) and `transit-hall.arch` (`r_wc_m`), changing
  `wc` to `living` leaves toilets and basins. In all three, the declared use
  conflicts with the fixtures visible in the source.
- **All rooms disappear.** In `parametric.arch`, deleting the sole `room`
  statement inside the loop removes all three rooms while leaving the walls,
  openings and furniture. At the measured revision,
  [the enclosure check](https://github.com/ChanMeng666/archlang/blob/0fe8f452682b016419a080f7b83632ce65ddddff/src/lint/rules/enclosure.ts#L1145)
  returns early when there are no rooms, so `W_FLOOR_UNASSIGNED` never runs
  its coverage check.

Both cases can be investigated without a brief. This sweep changes no rules.

## Full run

Seed 116. 54 clean plans, 14 excluded, 305 single edits.

| Operator | Sites | Planted | Hit | Elsewhere | Cascade | Silent | Restored |
|---|---:|---:|---:|---:|---:|---:|---:|
| id-letter | 614 | 53 | 2 | 16 | 35 | 0 | 0 |
| drop-statement | 3597 | 54 | 0 | 19 | 6 | 29 | 0 |
| drop-clause | 406 | 53 | 0 | 0 | 0 | 53 | 0 |
| mm-div-1000 | 291 | 34 | 33 | 0 | 1 | 0 | 0 |
| past-wall | 28 | 8 | 7 | 0 | 1 | 0 | 0 |
| overlap | 203 | 29 | 10 | 0 | 19 | 0 | 0 |
| flip-door | 59 | 22 | 1 | 0 | 0 | 21 | 0 |
| change-use | 438 | 52 | 22 | 6 | 1 | 23 | 0 |

Excluded by first diagnostic

- garden-loft.arch (W_SCALE_WITHOUT_PAPER)
- hexagon-pavilion.arch (W_SCALE_WITHOUT_PAPER)
- imports.arch (W_SCALE_WITHOUT_PAPER)
- lib/doors.arch (W_EMPTY_PLAN)
- lib/fixtures.arch (W_EMPTY_PLAN)
- lib/furniture.arch (W_EMPTY_PLAN)
- relational.arch (W_SCALE_WITHOUT_PAPER)
- remodel.arch (W_SCALE_WITHOUT_PAPER)
- showcase/lib/bathrooms.arch (W_EMPTY_PLAN)
- showcase/lib/furniture-sets.arch (W_EMPTY_PLAN)
- showcase/lib/kitchens.arch (W_EMPTY_PLAN)
- studio.arch (W_SCALE_WITHOUT_PAPER)
- themed.arch (W_SCALE_WITHOUT_PAPER)
- two-bed.arch (W_SCALE_WITHOUT_PAPER)

| File | Operator | Original bytes | Insert | New end | First | Cover | Count | Result | Restored |
|---|---|---|---|---:|---|---|---:|---|---|
| accessible.arch | id-letter | [812,813) | z | 813 | E_FURN_ROOM | - | 3 | elsewhere | no |
| accessible.arch | overlap | [838,842) | 3550 | 842 | W_ROOM_OVERLAP | related | 1 | hit | no |
| accessible.arch | drop-statement | [747,800) | ∅ | 747 | W_OPENING_OFF_WALL | - | 2 | elsewhere | no |
| accessible.arch | mm-div-1000 | [772,775) | 0.1 | 775 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| accessible.arch | drop-clause | [921,936) | ∅ | 921 | - | - | 0 | silent | no |
| accessible.arch | change-use | [942,949) | living | 948 | W_TABLE_NO_SEAT | - | 1 | elsewhere | no |
| accessible.arch | flip-door | [1029,1031) | out | 1032 | - | - | 0 | silent | no |
| aquarium.arch | id-letter | [2948,2949) | z | 2949 | E_ATTACH_WALL_REF | - | 2 | elsewhere | no |
| aquarium.arch | overlap | [4568,4573) | 18100 | 4573 | W_ROOM_OVERLAP | span | 1 | hit | no |
| aquarium.arch | drop-statement | [4438,4525) | ∅ | 4438 | W_FLOOR_UNASSIGNED | - | 1 | elsewhere | no |
| aquarium.arch | mm-div-1000 | [3407,3410) | 0.2 | 3410 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| aquarium.arch | change-use | [4609,4616) | living | 4615 | W_HABITABLE_NO_WINDOW | span | 1 | hit | no |
| aquarium.arch | drop-clause | [6427,6449) | ∅ | 6427 | - | - | 0 | silent | no |
| aquarium.arch | past-wall | [7833,7835) | 101 | 7836 | E_ATTACH_POS_RANGE | span | 1 | hit | no |
| aquarium.arch | flip-door | [7753,7755) | out | 7756 | - | - | 0 | silent | no |
| attached.arch | id-letter | [665,666) | z | 666 | W_SWING_ROOM_NOT_ADJACENT | - | 2 | elsewhere | no |
| attached.arch | drop-statement | [1826,1906) | ∅ | 1826 | - | - | 0 | silent | no |
| attached.arch | mm-div-1000 | [1073,1076) | 0.2 | 1076 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| attached.arch | past-wall | [1651,1653) | 101 | 1654 | E_ATTACH_POS_RANGE | span | 1 | hit | no |
| bungalow.arch | id-letter | [3233,3234) | z | 3234 | E_ATTACH_WALL_REF | - | 4 | cascade | no |
| bungalow.arch | overlap | [3960,3964) | 3050 | 3964 | W_ROOM_OVERLAP | related | 1 | hit | no |
| bungalow.arch | drop-statement | [9006,9090) | ∅ | 9006 | W_HOB_NO_LANDING | - | 1 | elsewhere | no |
| bungalow.arch | mm-div-1000 | [3405,3408) | 0.1 | 3408 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| bungalow.arch | drop-clause | [4327,4339) | ∅ | 4327 | - | - | 0 | silent | no |
| bungalow.arch | change-use | [4173,4180) | living | 4179 | W_ROOM_NOT_EQUATOR_FACING | span | 1 | hit | no |
| bungalow.arch | flip-door | [5444,5449) | left | 5448 | - | - | 0 | silent | no |
| classroom-block.arch | id-letter | [2225,2226) | z | 2226 | E_FURN_AGAINST | - | 1 | elsewhere | no |
| classroom-block.arch | drop-statement | [2858,2930) | ∅ | 2858 | W_SWING_ROOM_NOT_ADJACENT | - | 2 | elsewhere | no |
| classroom-block.arch | mm-div-1000 | [2321,2324) | 0.15 | 2325 | W_LENGTH_IN_METRES | span | 2 | hit | no |
| classroom-block.arch | drop-clause | [3432,3453) | ∅ | 3432 | - | - | 0 | silent | no |
| classroom-block.arch | change-use | [2847,2853) | living | 2853 | - | - | 0 | silent | no |
| classroom-block.arch | flip-door | [3703,3705) | out | 3706 | - | - | 0 | silent | no |
| clinic.arch | id-letter | [5555,5556) | z | 5556 | E_FURN_ROOM | - | 1 | elsewhere | no |
| clinic.arch | drop-statement | [6850,6927) | ∅ | 6850 | W_NO_ENTRANCE | - | 1 | elsewhere | no |
| clinic.arch | mm-div-1000 | [5236,5239) | 0.1 | 5239 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| clinic.arch | drop-clause | [5513,5530) | ∅ | 5513 | - | - | 0 | silent | no |
| clinic.arch | change-use | [5739,5750) | living | 5745 | W_HABITABLE_NO_WINDOW | span | 1 | hit | no |
| clinic.arch | past-wall | [4237,4239) | 101 | 4240 | E_ATTACH_POS_RANGE | span | 6 | cascade | no |
| corner-cafe.arch | id-letter | [1603,1604) | z | 1604 | E_ATTACH_WALL_REF | - | 2 | elsewhere | no |
| corner-cafe.arch | drop-statement | [1878,1945) | ∅ | 1878 | E_ATTACH_WALL_REF | - | 1 | elsewhere | no |
| corner-cafe.arch | mm-div-1000 | [1563,1566) | 0.1 | 1566 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| corner-cafe.arch | drop-clause | [2192,2205) | ∅ | 2192 | - | - | 0 | silent | no |
| corner-cafe.arch | change-use | [2291,2293) | living | 2297 | W_HABITABLE_NO_WINDOW | span | 1 | hit | no |
| corner-cafe.arch | flip-door | [3344,3347) | in | 3346 | - | - | 0 | silent | no |
| courtyard-family.arch | id-letter | [1851,1852) | z | 1852 | E_UNKNOWN_REF | - | 3 | elsewhere | no |
| courtyard-family.arch | overlap | [2261,2265) | 5050 | 2265 | E_ROOMS_OVERLAP | - | 30 | cascade | no |
| courtyard-family.arch | drop-statement | [7258,7320) | ∅ | 7258 | - | - | 0 | silent | no |
| courtyard-family.arch | drop-clause | [2507,2522) | ∅ | 2507 | - | - | 0 | silent | no |
| courtyard-family.arch | change-use | [2292,2299) | living | 2298 | - | - | 0 | silent | no |
| courtyard-house.arch | id-letter | [4180,4181) | z | 4181 | E_ATTACH_WALL_REF | - | 1 | elsewhere | no |
| courtyard-house.arch | drop-statement | [8441,8499) | ∅ | 8441 | - | - | 0 | silent | no |
| courtyard-house.arch | mm-div-1000 | [3812,3815) | 0.2 | 3815 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| courtyard-house.arch | drop-clause | [6282,6297) | ∅ | 6282 | - | - | 0 | silent | no |
| courtyard-house.arch | change-use | [5221,5226) | living | 5227 | W_ROOM_NOT_EQUATOR_FACING | span | 1 | hit | no |
| courtyard-house.arch | flip-door | [6981,6983) | out | 6984 | - | - | 0 | silent | no |
| furnished-flat.arch | id-letter | [2862,2863) | z | 2863 | E_ATTACH_WALL_REF | - | 3 | elsewhere | no |
| furnished-flat.arch | overlap | [3446,3450) | 5050 | 3450 | W_ROOM_OVERLAP | related | 2 | hit | no |
| furnished-flat.arch | drop-statement | [8598,8658) | ∅ | 8598 | - | - | 0 | silent | no |
| furnished-flat.arch | mm-div-1000 | [3300,3303) | 0.1 | 3303 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| furnished-flat.arch | drop-clause | [3866,3883) | ∅ | 3866 | - | - | 0 | silent | no |
| furnished-flat.arch | change-use | [3485,3491) | kitchen | 3492 | W_ROOM_NO_FIXTURE | span | 1 | hit | no |
| gallery-l.arch | id-letter | [1141,1142) | z | 1142 | E_FURN_ROOM | - | 6 | cascade | no |
| gallery-l.arch | drop-statement | [1532,1591) | ∅ | 1532 | W_NO_ENTRANCE | - | 1 | elsewhere | no |
| gallery-l.arch | mm-div-1000 | [915,918) | 0.3 | 918 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| gallery-l.arch | drop-clause | [1225,1240) | ∅ | 1225 | - | - | 0 | silent | no |
| gallery-l.arch | change-use | [1355,1360) | living | 1361 | W_HABITABLE_NO_WINDOW | span | 1 | hit | no |
| gallery-l.arch | past-wall | [1568,1570) | 101 | 1571 | E_ATTACH_POS_RANGE | span | 1 | hit | no |
| gallery-l.arch | flip-door | [2149,2153) | right | 2154 | - | - | 0 | silent | no |
| garden-house.arch | id-letter | [11371,11372) | z | 11372 | E_ATTACH_WALL_REF | - | 8 | cascade | no |
| garden-house.arch | overlap | [12138,12142) | 2500 | 12142 | W_ROOM_OVERLAP | related | 4 | cascade | no |
| garden-house.arch | drop-statement | [12755,12813) | ∅ | 12755 | W_ROOM_DISCONNECTED | - | 1 | elsewhere | no |
| garden-house.arch | mm-div-1000 | [11577,11580) | 0.1 | 11580 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| garden-house.arch | drop-clause | [12485,12502) | ∅ | 12485 | - | - | 0 | silent | no |
| garden-house.arch | change-use | [12263,12269) | living | 12269 | W_ROOM_NOT_EQUATOR_FACING | span | 1 | hit | no |
| garden-house.arch | flip-door | [4462,4466) | right | 4467 | - | - | 0 | silent | no |
| hillside-villa.arch | id-letter | [5367,5368) | z | 5368 | W_DOOR_OFF_WALL | related | 2 | hit | no |
| hillside-villa.arch | overlap | [14381,14385) | 1700 | 14385 | W_ROOM_OVERLAP | span | 5 | cascade | no |
| hillside-villa.arch | drop-statement | [8085,8181) | ∅ | 8085 | - | - | 0 | silent | no |
| hillside-villa.arch | mm-div-1000 | [12590,12593) | 0.3 | 12593 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| hillside-villa.arch | drop-clause | [5936,5950) | ∅ | 5936 | - | - | 0 | silent | no |
| hillside-villa.arch | change-use | [6474,6480) | kitchen | 6481 | W_ROOM_NO_FIXTURE | span | 1 | hit | no |
| hillside-villa.arch | flip-door | [7902,7904) | out | 7905 | - | - | 0 | silent | no |
| knob-flat.arch | id-letter | [954,955) | z | 955 | E_UNKNOWN_REF | - | 11 | cascade | no |
| knob-flat.arch | drop-statement | [847,943) | ∅ | 847 | E_UNKNOWN_REF | - | 3 | elsewhere | no |
| knob-flat.arch | drop-clause | [915,930) | ∅ | 915 | - | - | 0 | silent | no |
| knob-flat.arch | change-use | [936,943) | living | 942 | - | - | 0 | silent | no |
| laneway-house.arch | id-letter | [1235,1236) | z | 1236 | W_SWING_ROOM_NOT_ADJACENT | - | 3 | elsewhere | no |
| laneway-house.arch | drop-statement | [1872,1908) | ∅ | 1872 | - | - | 0 | silent | no |
| laneway-house.arch | mm-div-1000 | [677,680) | 0.2 | 680 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| laneway-house.arch | drop-clause | [1079,1103) | ∅ | 1079 | - | - | 0 | silent | no |
| laneway-house.arch | change-use | [1109,1115) | dining | 1115 | W_WET_ROOM_DOOR | - | 1 | elsewhere | no |
| laneway-house.arch | flip-door | [1490,1494) | right | 1495 | - | - | 0 | silent | no |
| library.arch | id-letter | [6058,6059) | z | 6059 | W_SWING_ROOM_NOT_ADJACENT | - | 11 | cascade | no |
| library.arch | drop-statement | [11275,11339) | ∅ | 11275 | - | - | 0 | silent | no |
| library.arch | mm-div-1000 | [3031,3034) | 0.3 | 3034 | W_LENGTH_IN_METRES | span | 2 | hit | no |
| library.arch | drop-clause | [5901,5919) | ∅ | 5901 | - | - | 0 | silent | no |
| library.arch | change-use | [6444,6451) | living | 6450 | - | - | 0 | silent | no |
| library.arch | past-wall | [7789,7791) | 101 | 7792 | E_ATTACH_POS_RANGE | span | 1 | hit | no |
| library.arch | flip-door | [8373,8376) | in | 8375 | - | - | 0 | silent | no |
| materials.arch | id-letter | [4750,4751) | z | 4751 | W_SWING_ROOM_NOT_ADJACENT | - | 14 | cascade | no |
| materials.arch | overlap | [4780,4785) | 12010 | 4785 | W_ROOM_OVERLAP | related | 3 | hit | no |
| materials.arch | drop-statement | [5788,5834) | ∅ | 5788 | - | - | 0 | silent | no |
| materials.arch | mm-div-1000 | [4523,4526) | 0.15 | 4527 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| materials.arch | drop-clause | [4872,4886) | ∅ | 4872 | - | - | 0 | silent | no |
| materials.arch | change-use | [5055,5057) | living | 5061 | - | - | 0 | silent | no |
| museum-wing.arch | id-letter | [1326,1327) | z | 1327 | W_DOOR_OFF_WALL | related | 5 | cascade | no |
| museum-wing.arch | overlap | [1663,1667) | 9100 | 1667 | W_ROOM_OVERLAP | related | 1 | hit | no |
| museum-wing.arch | drop-statement | [2350,2397) | ∅ | 2350 | W_HABITABLE_NO_WINDOW | - | 1 | elsewhere | no |
| museum-wing.arch | mm-div-1000 | [1356,1359) | 0.3 | 1359 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| museum-wing.arch | drop-clause | [1827,1844) | ∅ | 1827 | - | - | 0 | silent | no |
| museum-wing.arch | change-use | [1851,1857) | kitchen | 1858 | W_ROOM_NO_FIXTURE | span | 1 | hit | no |
| museum-wing.arch | past-wall | [2107,2111) | 101 | 2110 | E_ATTACH_POS_RANGE | span | 1 | hit | no |
| museum-wing.arch | flip-door | [2728,2731) | in | 2730 | - | - | 0 | silent | no |
| museum-wings.arch | id-letter | [3021,3022) | z | 3022 | W_SWING_ROOM_NOT_ADJACENT | - | 4 | cascade | no |
| museum-wings.arch | drop-statement | [4916,4974) | ∅ | 4916 | - | - | 0 | silent | no |
| museum-wings.arch | mm-div-1000 | [2974,2977) | 0.3 | 2977 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| museum-wings.arch | drop-clause | [3055,3076) | ∅ | 3055 | - | - | 0 | silent | no |
| museum-wings.arch | change-use | [3082,3087) | living | 3088 | - | - | 0 | silent | no |
| museum-wings.arch | flip-door | [4295,4300) | left | 4299 | W_OPENING_OVERLAP | span | 1 | hit | no |
| museum.arch | id-letter | [3370,3371) | z | 3371 | W_SWING_ROOM_NOT_ADJACENT | - | 5 | cascade | no |
| museum.arch | overlap | [2638,2643) | 26100 | 2643 | W_ROOM_OVERLAP | related | 2 | hit | no |
| museum.arch | drop-statement | [6923,6989) | ∅ | 6923 | - | - | 0 | silent | no |
| museum.arch | mm-div-1000 | [1691,1694) | 0.2 | 1694 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| museum.arch | drop-clause | [2650,2667) | ∅ | 2650 | - | - | 0 | silent | no |
| museum.arch | change-use | [3577,3579) | living | 3583 | W_HABITABLE_NO_WINDOW | span | 1 | hit | no |
| museum.arch | flip-door | [3943,3946) | in | 3945 | - | - | 0 | silent | no |
| one-room.arch | id-letter | [358,359) | z | 359 | E_ATTACH_WALL_REF | - | 2 | elsewhere | no |
| one-room.arch | drop-statement | [350,432) | ∅ | 350 | E_ATTACH_WALL_REF | - | 2 | elsewhere | no |
| one-room.arch | mm-div-1000 | [383,386) | 0.2 | 386 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| one-room.arch | drop-clause | [474,486) | ∅ | 474 | - | - | 0 | silent | no |
| one-room.arch | change-use | [492,498) | kitchen | 499 | W_ROOM_NO_FIXTURE | span | 1 | hit | no |
| one-room.arch | past-wall | [623,625) | 101 | 626 | E_ATTACH_POS_RANGE | span | 1 | hit | no |
| one-room.arch | flip-door | [549,551) | out | 552 | - | - | 0 | silent | no |
| parametric.arch | drop-statement | [904,948) | ∅ | 904 | - | - | 0 | silent | no |
| parametric.arch | drop-clause | [930,948) | ∅ | 930 | - | - | 0 | silent | no |
| parametric.arch | flip-door | [1153,1157) | right | 1158 | - | - | 0 | silent | no |
| practice-office.arch | id-letter | [2001,2002) | z | 2002 | E_FURN_AGAINST | - | 5 | cascade | no |
| practice-office.arch | drop-statement | [4016,4056) | ∅ | 4016 | - | - | 0 | silent | no |
| practice-office.arch | mm-div-1000 | [1826,1829) | 0.1 | 1829 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| practice-office.arch | drop-clause | [2732,2748) | ∅ | 2732 | - | - | 0 | silent | no |
| practice-office.arch | change-use | [2640,2646) | living | 2646 | W_TABLE_NO_SEAT | - | 1 | elsewhere | no |
| practice-office.arch | flip-door | [3256,3260) | right | 3261 | - | - | 0 | silent | no |
| sheet-notes.arch | id-letter | [1720,1721) | z | 1721 | E_ATTACH_WALL_REF | - | 4 | cascade | no |
| sheet-notes.arch | overlap | [2132,2136) | 3050 | 2136 | W_ROOM_OVERLAP | related | 1 | hit | no |
| sheet-notes.arch | drop-statement | [1712,1795) | ∅ | 1712 | E_ATTACH_WALL_REF | - | 4 | cascade | no |
| sheet-notes.arch | mm-div-1000 | [1832,1835) | 0.1 | 1835 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| sheet-notes.arch | drop-clause | [2059,2078) | ∅ | 2059 | - | - | 0 | silent | no |
| sheet-notes.arch | change-use | [2158,2165) | living | 2164 | - | - | 0 | silent | no |
| sheet-notes.arch | flip-door | [2550,2554) | right | 2555 | - | - | 0 | silent | no |
| showcase/cafe-bakery.arch | id-letter | [1338,1339) | z | 1339 | E_UNKNOWN_REF | - | 7 | cascade | no |
| showcase/cafe-bakery.arch | drop-statement | [8559,8632) | ∅ | 8559 | - | - | 0 | silent | no |
| showcase/cafe-bakery.arch | drop-clause | [1282,1298) | ∅ | 1282 | - | - | 0 | silent | no |
| showcase/cafe-bakery.arch | change-use | [1739,1745) | living | 1745 | W_ROOM_NOT_EQUATOR_FACING | span | 1 | hit | no |
| showcase/cafe-bakery.arch | mm-div-1000 | [1986,1989) | 0.3 | 1989 | W_LENGTH_IN_METRES | span | 3 | hit | no |
| showcase/city-apartment.arch | id-letter | [904,905) | z | 905 | E_UNKNOWN_REF | - | 5 | cascade | no |
| showcase/city-apartment.arch | overlap | [554,558) | 2050 | 558 | E_ROOMS_OVERLAP | - | 17 | cascade | no |
| showcase/city-apartment.arch | drop-statement | [2213,2275) | ∅ | 2213 | - | - | 0 | silent | no |
| showcase/city-apartment.arch | drop-clause | [942,957) | ∅ | 942 | - | - | 0 | silent | no |
| showcase/city-apartment.arch | change-use | [878,880) | living | 884 | W_ROOM_TOO_SMALL | span | 1 | hit | no |
| showcase/courtyard-home.arch | id-letter | [4170,4171) | z | 4171 | E_ATTACH_WALL_REF | - | 12 | cascade | no |
| showcase/courtyard-home.arch | overlap | [2373,2377) | 2250 | 2377 | E_ROOMS_OVERLAP | - | 30 | cascade | no |
| showcase/courtyard-home.arch | drop-statement | [15462,15508) | ∅ | 15462 | - | - | 0 | silent | no |
| showcase/courtyard-home.arch | drop-clause | [3028,3052) | ∅ | 3028 | - | - | 0 | silent | no |
| showcase/courtyard-home.arch | change-use | [2636,2643) | living | 2642 | - | - | 0 | silent | no |
| showcase/courtyard-home.arch | mm-div-1000 | [4124,4127) | 0.1 | 4127 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| showcase/drafting-sheets.arch | id-letter | [2319,2320) | z | 2320 | E_OPENING_NO_SHARED_WALL | - | 38 | cascade | no |
| showcase/drafting-sheets.arch | overlap | [2036,2040) | 3550 | 2040 | E_ROOMS_OVERLAP | - | 25 | cascade | no |
| showcase/drafting-sheets.arch | drop-statement | [3391,3490) | ∅ | 3391 | - | - | 0 | silent | no |
| showcase/drafting-sheets.arch | drop-clause | [2156,2173) | ∅ | 2156 | - | - | 0 | silent | no |
| showcase/drafting-sheets.arch | change-use | [2085,2092) | living | 2091 | - | - | 0 | silent | no |
| showcase/drafting-sheets.blueprint.arch | id-letter | [1452,1453) | z | 1453 | E_UNKNOWN_REF | - | 10 | cascade | no |
| showcase/drafting-sheets.blueprint.arch | overlap | [1771,1775) | 5450 | 1775 | E_ROOMS_OVERLAP | - | 25 | cascade | no |
| showcase/drafting-sheets.blueprint.arch | drop-statement | [9797,9862) | ∅ | 9797 | - | - | 0 | silent | no |
| showcase/drafting-sheets.blueprint.arch | drop-clause | [2272,2289) | ∅ | 2272 | - | - | 0 | silent | no |
| showcase/drafting-sheets.blueprint.arch | change-use | [2198,2205) | living | 2204 | - | - | 0 | silent | no |
| showcase/drafting-sheets.dark.arch | id-letter | [1736,1737) | z | 1737 | E_OPENING_NO_SHARED_WALL | - | 40 | cascade | no |
| showcase/drafting-sheets.dark.arch | overlap | [1303,1307) | 2950 | 1307 | E_ROOMS_OVERLAP | - | 25 | cascade | no |
| showcase/drafting-sheets.dark.arch | drop-statement | [6962,7028) | ∅ | 6962 | - | - | 0 | silent | no |
| showcase/drafting-sheets.dark.arch | drop-clause | [1578,1594) | ∅ | 1578 | - | - | 0 | silent | no |
| showcase/drafting-sheets.dark.arch | change-use | [2291,2298) | living | 2297 | - | - | 0 | silent | no |
| showcase/drafting-sheets.materials.arch | id-letter | [2288,2289) | z | 2289 | E_UNKNOWN_REF | - | 13 | cascade | no |
| showcase/drafting-sheets.materials.arch | overlap | [1550,1554) | 1650 | 1554 | E_ROOMS_OVERLAP | - | 26 | cascade | no |
| showcase/drafting-sheets.materials.arch | drop-statement | [9311,9366) | ∅ | 9311 | - | - | 0 | silent | no |
| showcase/drafting-sheets.materials.arch | drop-clause | [1935,1950) | ∅ | 1935 | - | - | 0 | silent | no |
| showcase/drafting-sheets.materials.arch | change-use | [2257,2264) | living | 2263 | - | - | 0 | silent | no |
| showcase/drafting-sheets.materials.arch | mm-div-1000 | [3208,3211) | 0.2 | 3211 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| showcase/drafting-sheets.mono.arch | id-letter | [2129,2130) | z | 2130 | E_UNKNOWN_REF | - | 10 | cascade | no |
| showcase/drafting-sheets.mono.arch | overlap | [1669,1673) | 1150 | 1673 | E_ROOMS_OVERLAP | - | 27 | cascade | no |
| showcase/drafting-sheets.mono.arch | drop-statement | [4615,4685) | ∅ | 4615 | W_ROOM_MISSING_DEFINING | - | 1 | elsewhere | no |
| showcase/drafting-sheets.mono.arch | drop-clause | [1487,1502) | ∅ | 1487 | - | - | 0 | silent | no |
| showcase/drafting-sheets.mono.arch | change-use | [1423,1425) | living | 1429 | W_ROOM_NOT_EQUATOR_FACING | span | 1 | hit | no |
| showcase/drafting-sheets.presentation.arch | id-letter | [1744,1745) | z | 1745 | E_OPENING_NO_SHARED_WALL | - | 40 | cascade | no |
| showcase/drafting-sheets.presentation.arch | overlap | [2057,2061) | 3550 | 2061 | E_ROOMS_OVERLAP | - | 25 | cascade | no |
| showcase/drafting-sheets.presentation.arch | drop-statement | [1538,1631) | ∅ | 1538 | E_UNKNOWN_REF | - | 27 | cascade | no |
| showcase/drafting-sheets.presentation.arch | drop-clause | [1321,1337) | ∅ | 1321 | - | - | 0 | silent | no |
| showcase/drafting-sheets.presentation.arch | change-use | [1608,1613) | living | 1614 | W_HABITABLE_NO_WINDOW | span | 1 | hit | no |
| showcase/drafting-sheets.rendered.arch | id-letter | [1638,1639) | z | 1639 | E_OPENING_NO_SHARED_WALL | - | 25 | cascade | no |
| showcase/drafting-sheets.rendered.arch | overlap | [2053,2057) | 3550 | 2057 | E_ROOMS_OVERLAP | - | 25 | cascade | no |
| showcase/drafting-sheets.rendered.arch | drop-statement | [9729,9793) | ∅ | 9729 | - | - | 0 | silent | no |
| showcase/drafting-sheets.rendered.arch | drop-clause | [2376,2399) | ∅ | 2376 | - | - | 0 | silent | no |
| showcase/drafting-sheets.rendered.arch | change-use | [1802,1809) | living | 1808 | W_ROOM_NOT_EQUATOR_FACING | span | 1 | hit | no |
| showcase/drafting-sheets.theme-from.arch | id-letter | [2237,2238) | z | 2238 | E_UNKNOWN_REF | - | 10 | cascade | no |
| showcase/drafting-sheets.theme-from.arch | overlap | [1401,1405) | 1650 | 1405 | E_ROOMS_OVERLAP | - | 25 | cascade | no |
| showcase/drafting-sheets.theme-from.arch | drop-statement | [9671,9732) | ∅ | 9671 | E_FACING_TARGET | - | 4 | cascade | no |
| showcase/drafting-sheets.theme-from.arch | drop-clause | [1411,1421) | ∅ | 1411 | - | - | 0 | silent | no |
| showcase/drafting-sheets.theme-from.arch | change-use | [2108,2115) | living | 2114 | - | - | 0 | silent | no |
| showcase/drafting-sheets.theme-override.arch | id-letter | [1915,1916) | z | 1916 | E_UNKNOWN_REF | - | 7 | cascade | no |
| showcase/drafting-sheets.theme-override.arch | overlap | [1396,1400) | 3050 | 1400 | E_ROOMS_OVERLAP | - | 25 | cascade | no |
| showcase/drafting-sheets.theme-override.arch | drop-statement | [6912,6976) | ∅ | 6912 | - | - | 0 | silent | no |
| showcase/drafting-sheets.theme-override.arch | drop-clause | [1864,1879) | ∅ | 1864 | - | - | 0 | silent | no |
| showcase/drafting-sheets.theme-override.arch | change-use | [2186,2193) | living | 2192 | - | - | 0 | silent | no |
| showcase/ferry-terminal.arch | id-letter | [1931,1932) | z | 1932 | E_ATTACH_WALL_REF | - | 2 | elsewhere | no |
| showcase/ferry-terminal.arch | drop-statement | [3371,3462) | ∅ | 3371 | W_SWING_ROOM_NOT_ADJACENT | - | 9 | cascade | no |
| showcase/ferry-terminal.arch | mm-div-1000 | [11353,11356) | 0.1 | 11356 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| showcase/ferry-terminal.arch | drop-clause | [2733,2752) | ∅ | 2733 | - | - | 0 | silent | no |
| showcase/ferry-terminal.arch | change-use | [3627,3634) | living | 3633 | W_HABITABLE_NO_WINDOW | span | 1 | hit | no |
| showcase/first-room.arch | id-letter | [301,302) | z | 302 | E_UNKNOWN_REF | - | 7 | cascade | no |
| showcase/first-room.arch | drop-statement | [690,757) | ∅ | 690 | W_ROOM_MISSING_DEFINING | - | 1 | elsewhere | no |
| showcase/first-room.arch | drop-clause | [333,348) | ∅ | 333 | - | - | 0 | silent | no |
| showcase/first-room.arch | change-use | [354,361) | living | 360 | - | - | 0 | silent | no |
| showcase/garden-cottage.arch | id-letter | [870,871) | z | 871 | E_UNKNOWN_REF | - | 13 | cascade | no |
| showcase/garden-cottage.arch | overlap | [1147,1151) | 2450 | 1151 | E_ROOMS_OVERLAP | - | 21 | cascade | no |
| showcase/garden-cottage.arch | drop-statement | [962,1105) | ∅ | 962 | E_UNKNOWN_REF | - | 8 | cascade | no |
| showcase/garden-cottage.arch | drop-clause | [1157,1173) | ∅ | 1157 | - | - | 0 | silent | no |
| showcase/garden-cottage.arch | change-use | [1266,1273) | living | 1272 | W_ROOM_TOO_SMALL | span | 2 | hit | no |
| showcase/garden-courtyard.arch | id-letter | [1354,1355) | z | 1355 | E_UNKNOWN_REF | - | 7 | cascade | no |
| showcase/garden-courtyard.arch | overlap | [1301,1305) | 5050 | 1305 | E_ROOMS_OVERLAP | - | 23 | cascade | no |
| showcase/garden-courtyard.arch | drop-statement | [7585,7685) | ∅ | 7585 | - | - | 0 | silent | no |
| showcase/garden-courtyard.arch | drop-clause | [1226,1240) | ∅ | 1226 | - | - | 0 | silent | no |
| showcase/garden-courtyard.arch | change-use | [1498,1502) | living | 1504 | W_ROOM_VIA_PRIVATE | span | 1 | hit | no |
| showcase/health-centre.arch | id-letter | [3144,3145) | z | 3145 | E_ATTACH_WALL_REF | - | 1 | elsewhere | no |
| showcase/health-centre.arch | drop-statement | [10263,10328) | ∅ | 10263 | - | - | 0 | silent | no |
| showcase/health-centre.arch | mm-div-1000 | [3174,3177) | 0.1 | 3177 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| showcase/health-centre.arch | drop-clause | [5319,5332) | ∅ | 5319 | - | - | 0 | silent | no |
| showcase/health-centre.arch | change-use | [4049,4054) | living | 4055 | - | - | 0 | silent | no |
| showcase/health-centre.arch | flip-door | [2375,2378) | in | 2377 | - | - | 0 | silent | no |
| showcase/kit-of-parts.arch | id-letter | [2529,2530) | z | 2530 | E_OPENING_NO_SHARED_WALL | - | 17 | cascade | no |
| showcase/kit-of-parts.arch | drop-statement | [4583,4671) | ∅ | 4583 | W_ROOM_DISCONNECTED | - | 1 | elsewhere | no |
| showcase/kit-of-parts.arch | drop-clause | [3004,3018) | ∅ | 3004 | - | - | 0 | silent | no |
| showcase/kit-of-parts.arch | change-use | [2826,2830) | living | 2832 | W_BATH_VIA_BEDROOM | - | 2 | elsewhere | no |
| showcase/kit-of-parts.inline.arch | id-letter | [7291,7292) | z | 7292 | E_UNKNOWN_REF | - | 3 | elsewhere | no |
| showcase/kit-of-parts.inline.arch | drop-statement | [5696,5736) | ∅ | 5696 | - | - | 0 | silent | no |
| showcase/kit-of-parts.inline.arch | drop-clause | [7909,7924) | ∅ | 7909 | - | - | 0 | silent | no |
| showcase/kit-of-parts.inline.arch | change-use | [7832,7836) | living | 7838 | W_BATH_VIA_BEDROOM | - | 2 | elsewhere | no |
| showcase/library-pavilion.arch | id-letter | [3205,3206) | z | 3206 | W_SWING_ROOM_NOT_ADJACENT | - | 14 | cascade | no |
| showcase/library-pavilion.arch | drop-statement | [19435,19505) | ∅ | 19435 | - | - | 0 | silent | no |
| showcase/library-pavilion.arch | mm-div-1000 | [2238,2241) | 0.3 | 2241 | W_LENGTH_IN_METRES | span | 3 | hit | no |
| showcase/library-pavilion.arch | drop-clause | [14059,14080) | ∅ | 14059 | - | - | 0 | silent | no |
| showcase/library-pavilion.arch | change-use | [3168,3174) | living | 3174 | W_ROOM_NOT_EQUATOR_FACING | span | 1 | hit | no |
| showcase/library-pavilion.arch | past-wall | [4644,4646) | 101 | 4647 | E_ATTACH_POS_RANGE | span | 1 | hit | no |
| showcase/renovation.arch | id-letter | [1570,1571) | z | 1571 | E_UNKNOWN_REF | - | 32 | cascade | no |
| showcase/renovation.arch | overlap | [2122,2126) | 2050 | 2126 | E_ROOMS_OVERLAP | - | 17 | cascade | no |
| showcase/renovation.arch | drop-statement | [3072,3144) | ∅ | 3072 | W_CIRCUITOUS_PATH | - | 3 | elsewhere | no |
| showcase/renovation.arch | change-use | [2354,2361) | living | 2360 | - | - | 0 | silent | no |
| showcase/renovation.arch | drop-clause | [2327,2347) | ∅ | 2327 | - | - | 0 | silent | no |
| showcase/renovation.arch | mm-div-1000 | [2837,2840) | 0.1 | 2840 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| showcase/riverside-house.arch | id-letter | [10462,10463) | z | 10463 | E_UNKNOWN_REF | - | 8 | cascade | no |
| showcase/riverside-house.arch | overlap | [1789,1793) | 6050 | 1793 | E_ROOMS_OVERLAP | - | 20 | cascade | no |
| showcase/riverside-house.arch | drop-statement | [2969,3043) | ∅ | 2969 | - | - | 0 | silent | no |
| showcase/riverside-house.arch | drop-clause | [1899,1923) | ∅ | 1899 | - | - | 0 | silent | no |
| showcase/riverside-house.arch | change-use | [1929,1936) | living | 1935 | - | - | 0 | silent | no |
| showcase/row-houses.arch | id-letter | [5724,5725) | z | 5725 | E_UNKNOWN_REF | - | 41 | cascade | no |
| showcase/row-houses.arch | drop-statement | [7905,7988) | ∅ | 7905 | - | - | 0 | silent | no |
| showcase/row-houses.arch | change-use | [5907,5914) | living | 5913 | - | - | 0 | silent | no |
| showcase/row-houses.arch | drop-clause | [5782,5794) | ∅ | 5782 | - | - | 0 | silent | no |
| showcase/studio-office.arch | id-letter | [2135,2136) | z | 2136 | E_OPENING_NO_SHARED_WALL | - | 26 | cascade | no |
| showcase/studio-office.arch | drop-statement | [5162,5218) | ∅ | 5162 | - | - | 0 | silent | no |
| showcase/studio-office.arch | drop-clause | [1615,1630) | ∅ | 1615 | - | - | 0 | silent | no |
| showcase/studio-office.arch | change-use | [773,778) | living | 779 | - | - | 0 | silent | no |
| showcase/studio-office.arch | mm-div-1000 | [2854,2857) | 0.2 | 2857 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| terrace-row.arch | id-letter | [4487,4488) | z | 4488 | W_DOOR_OFF_WALL | related | 50 | cascade | no |
| terrace-row.arch | drop-statement | [5789,5836) | ∅ | 5789 | W_BATH_VIA_BEDROOM | - | 8 | cascade | no |
| terrace-row.arch | mm-div-1000 | [4595,4598) | 0.1 | 4598 | W_LENGTH_IN_METRES | span | 4 | cascade | no |
| terrace-row.arch | change-use | [5070,5074) | living | 5076 | W_HABITABLE_NO_WINDOW | span | 4 | cascade | no |
| terrace-row.arch | drop-clause | [5050,5062) | ∅ | 5050 | - | - | 0 | silent | no |
| tiny-house.arch | id-letter | [3914,3915) | z | 3915 | E_FURN_AGAINST | - | 16 | cascade | no |
| tiny-house.arch | overlap | [3938,3942) | 5350 | 3942 | W_ROOM_OVERLAP | related | 1 | hit | no |
| tiny-house.arch | drop-statement | [5180,5235) | ∅ | 5180 | - | - | 0 | silent | no |
| tiny-house.arch | mm-div-1000 | [3552,3555) | 0.1 | 3555 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| tiny-house.arch | change-use | [3991,3997) | dining | 3997 | W_WET_ROOM_DOOR | - | 2 | elsewhere | no |
| tiny-house.arch | drop-clause | [4050,4066) | ∅ | 4050 | - | - | 0 | silent | no |
| tiny-house.arch | flip-door | [5014,5017) | in | 5016 | - | - | 0 | silent | no |
| townhouse.arch | id-letter | [4715,4716) | z | 4716 | W_OPENING_OFF_WALL | related | 1 | hit | no |
| townhouse.arch | drop-statement | [8666,8720) | ∅ | 8666 | W_BEDROOM_NO_WINDOW | - | 1 | elsewhere | no |
| townhouse.arch | mm-div-1000 | [9887,9890) | 0.2 | 9890 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| townhouse.arch | drop-clause | [5091,5113) | ∅ | 5091 | - | - | 0 | silent | no |
| townhouse.arch | change-use | [10306,10310) | living | 10312 | W_HABITABLE_NO_WINDOW | span | 1 | hit | no |
| townhouse.arch | flip-door | [5196,5200) | right | 5201 | - | - | 0 | silent | no |
| transit-hall.arch | id-letter | [3021,3022) | z | 3022 | E_FURN_AGAINST | - | 4 | cascade | no |
| transit-hall.arch | drop-statement | [5891,5955) | ∅ | 5891 | W_ROOM_DISCONNECTED | - | 1 | elsewhere | no |
| transit-hall.arch | mm-div-1000 | [2827,2830) | 0.2 | 2830 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| transit-hall.arch | drop-clause | [4820,4840) | ∅ | 4820 | - | - | 0 | silent | no |
| transit-hall.arch | change-use | [4553,4555) | living | 4559 | - | - | 0 | silent | no |
| transit-hall.arch | flip-door | [6488,6491) | in | 6490 | - | - | 0 | silent | no |
| turning-stair.arch | id-letter | [1828,1829) | z | 1829 | E_UNKNOWN_REF | - | 3 | elsewhere | no |
| turning-stair.arch | overlap | [2469,2473) | 3710 | 2473 | E_ROOMS_OVERLAP | - | 6 | cascade | no |
| turning-stair.arch | drop-statement | [2166,2199) | ∅ | 2166 | W_HABITABLE_NO_WINDOW | - | 1 | elsewhere | no |
| turning-stair.arch | change-use | [1890,1894) | living | 1896 | - | - | 0 | silent | no |
| turning-stair.arch | drop-clause | [1941,1955) | ∅ | 1941 | - | - | 0 | silent | no |
| two-storey.arch | id-letter | [1930,1931) | z | 1931 | E_ATTACH_WALL_REF | - | 2 | elsewhere | no |
| two-storey.arch | overlap | [4019,4023) | 3650 | 4023 | W_ROOM_OVERLAP | related | 1 | hit | no |
| two-storey.arch | drop-statement | [2851,2919) | ∅ | 2851 | W_ROOM_MISSING_DEFINING | - | 1 | elsewhere | no |
| two-storey.arch | mm-div-1000 | [1957,1960) | 0.1 | 1960 | W_LENGTH_IN_METRES | span | 1 | hit | no |
| two-storey.arch | drop-clause | [2242,2257) | ∅ | 2242 | - | - | 0 | silent | no |
| two-storey.arch | change-use | [3975,3979) | living | 3981 | - | - | 0 | silent | no |
