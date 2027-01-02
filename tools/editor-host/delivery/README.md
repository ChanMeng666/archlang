# What goes with the drawing

When a draft is chosen, someone else has to check what it says about the doors and the floor. These examples set
that out from one revision of a plan and the records supplied for it, and say where every figure comes from. The
tables are for checking. Do not order from them: they hold no site measurement, waste or product. The plan is
[the two-door flat](../../../docs/plans/product-roadmap/design/four-sheets.md#revisions) in its three revisions.

| Revision | What changed |
|---|---|
| A | The partition stands at x = 5000 mm and both doors are 900 mm |
| B | The inner door `inside` is widened to 1049 mm |
| C | The partition goes back to x = 4500 mm and the door goes with it |

[The revision sheet](REVISIONS.md) says what changed from one revision to the next, what stayed and what nobody checked.

[The four sheets](SHEETS.md) puts the plan, a detail, the quantities and the revision sheet into one PDF.

The scripts live in this repository only. They read files and print. Only `sheets.mjs` writes a file, the PDF you name. Run them from the
repository root after `npm run build`.

## Check your own plan

Name the plan, then the record files that go with it. You can start without any records and see what is missing.

```sh
node tools/editor-host/delivery/parts.mjs flat.arch parts.jsonl --revision B
node tools/editor-host/delivery/quantities.mjs flat.arch paving.jsonl glazing.jsonl --parent older.arch
node tools/editor-host/delivery/quantities.mjs flat.arch paving.jsonl --json > table.json
node tools/editor-host/delivery/quantities.mjs flat.arch paving.jsonl --check table.json
node tools/editor-host/delivery/detail.mjs flat.arch parts.jsonl --door inside --revision B
```

- `--revision` names the revision. Without it, the plan's file name is used.
- `--parent` compares with an earlier plan, and `--parent-revision` names that one. Both plans use the same records
  unless you give the earlier one its own. Write `--parent-records` before each of its files, after the current ones:
  `quantities.mjs flat.arch glazing.jsonl --parent older.arch --parent-records glazing-old.jsonl --parent-records paving-old.jsonl`
- `--check` compares a table somebody sent back. Give the same plan, records, parent and names it was made with.
- A record file has no version of its own here, so the rows show the first 12 characters of its digest.
- Exit code 1 means there is a problem under `To settle first`, in your plan or in the earlier one, or that the
  table differs. What is only missing stands under `Still to check` and does not change the code. Exit code 2
  means a wrong command, or a file, plan or record that cannot be read.
- Windows PowerShell 5.1 saves what `>` catches as UTF-16, which `--check` refuses. Let `cmd` save the file:
  `cmd /c "node tools/editor-host/delivery/quantities.mjs flat.arch paving.jsonl --json > table.json"`

## The parts of each door

```sh
node tools/editor-host/delivery/parts.mjs B
node tools/editor-host/delivery/parts.mjs B --json
```

Every door has its own rows, also when two doors are the same size.

```text
Door inside, level 1
  opening.nominal      1049 mm [written] Width in the door's own line. two-doors.arch vB line 8
  frame.outside        1039 mm [computed from assumed figures] Outer edge to outer edge, along the wall. inside-node.jsonl v1 line 1
  leaf.thickness       35 mm [assumed] Synthetic horizontal section, leaf open into the bedroom. inside-node.jsonl v1 line 2
  leaf.width           unknown: inside-node.jsonl:2 does not say
```

(Four of the rows.) The front door `entry` has no records, so its frame, leaf, hinge, handle and floor level are all unknown.

| `basis` | Where the figure comes from |
|---|---|
| `written` | The number stands in the door's own line of the plan |
| `computed` | Worked out from the plan or from the records in `sources`. `assumed` is true when one of them is assumed |
| `supplied` | A record somebody supplied for this project |
| `assumed` | A record that is itself an assumption. All the records of this example are |
| `unknown` | Nobody said. `reason` tells what is missing |

The opening is the nominal one. It is not the hole left for the frame, and no part is worked out from
it. The same goes for the swing the plan draws and for a door's default height. The `reading` rows come from
[the door width example](../../door-widths/README.md): the plan's estimate, the width at the stop and the width
at the handle, each in a row of its own.

### Supply the records

One JSON object per line, so that each row can cite a file, a version and a line. See
[inside-node.jsonl](example/inside-node.jsonl) and [inside-hardware.jsonl](example/inside-hardware.jsonl).

- `id` is the part's own id, used once in the whole delivery. `part` is `frame`, `leaf`, `hinge`, `handle` or
  `floor`. `level` and `door` name the door, `<instance>.<id>` inside a placed component.
- `fits` is the door the record was made for: its nominal width, the room it opens into and its wall. `revisions`
  lists the revisions it may be used for. Leave it out if any will do.
- `basis` is `supplied` or `assumed`, and `method` says how the figures were taken.
- `zero` is the edge of the opening that positions start from, such as `north`. `reference` is the level that
  heights start from. A position's row repeats its edge as `zero`.
- Write each key once. A line that repeats one is refused, since only the last would count.

Leave out what you do not know. From a program, call `doorParts({ id, file, source }, evidence)`. Each
entry of `evidence` is `{ file, version, text }`.

### When the records do not agree

A record that does not fit is not used. Where two say different things, the row is unknown and lists both under
`claims`. `problems` names the door, the parts and the lines.

| Code | What is wrong |
|---|---|
| `other-door` | The door has another width, room or wall than the record was made for, as when two doors' records are exchanged |
| `part-id-twice`, `part-twice` | Two records share an id, or describe the same part of one door |
| `basis-conflict`, `basis-not-on-wall` | Positions start from different edges, or from an edge the wall does not have |
| `height-basis-conflict`, `cut-misses-handle` | Heights start from different levels, or the section does not pass through the handle |
| `hinge-conflict` | The hinge is on the other edge than the plan draws |
| `handle-conflict`, `does-not-fit` | The handle's figures do not add up, a position cannot be right, or the leaf or the inside of the frame is wider than the opening |
| `other-revision`, `no-such-door`, `generated-id`, `not-one-leaf` | The record is for another revision or a door this example cannot match |
| `unsupported-wall` | The door stands in a slanted or curved wall, or `resolvePlan()` names no wall for it |

If two doors are alike in width, room and wall, or only the figures of two records were exchanged, nothing here
can tell. That takes the original documents.

### Limits

- Records are read for doors of one hinged leaf in a wall that runs north to south or west to east. In a slanted
  or curved wall, and for every other kind of door, only the opening is listed.
- Each leaf of a pair is a door of its own here, with the other one under `opening.pair_with`.
- An `opening` with no leaf is not a door and is not listed. Its floor has a row in the
  [quantities](#the-quantities-row-by-row).
- A door made by a component stands in a wall of that component, or in the nearest wall of the plan,
  where that wall reaches it.
  Where `resolvePlan()` gives it neither, its wall, edges and swing are unknown, and a record cannot be matched to it.
- One plan file of up to 65,536 characters with up to 200 doors, eight evidence files of the same size and 400 records.
- The records are synthetic. Nothing here is a site measurement, a shop drawing or a statement that someone
  can get through.

## The detail of one door

`detail.mjs` draws sheet D201: one door, cut across at the height of the handle, 1:10 on A3. It takes its figures
from the parts above and adds none.

```sh
node tools/editor-host/delivery/detail.mjs B --handle-min 980
node tools/editor-host/delivery/detail.mjs B --svg > d201.svg
node tools/editor-host/delivery/detail.mjs B --check d201.svg
```

```text
At the stop: 1000 mm, leaf's face to stop, leaf at 90 degrees, from assumed records
At the handle: 955 mm, handle's outermost point to stop, leaf at 90 degrees, from assumed records
Plan estimate for this door: 989 mm, not measured on this section
Narrowest on the way to bedroom, by the plan's estimates: 840 mm, set by entry
Asked for at least 980 mm at the handle: not met, 955 mm is 25 mm short
```

(Five of the lines.) The first two are on the section, each between the two faces it names. The next two come from the plan and
are in the notes only. `--handle-min` is answered from the width at the handle and from nothing else. If that is
unknown, so is the answer, and the exit code is 1. The question is put to the width before it is rounded for the sheet.

- `--door` names the door, and `--level` its storey when two storeys use the same id. The example draws `inside`.
- The sheet has the section, the heights with the floor they start from, and a small plan with a ring round the door,
  which refers back to A101. `--json` lists every face with its position and source, and every dimension with its two
  faces. Positions there start from the north or west edge of the opening.
- The section stands the way the plan does. The scale is 1:10 while the opening is at most
  1600 mm wide and its wall at most 400 mm thick. Past either one, the sheet is drawn and marked at a smaller scale.
- To measure a sheet yourself, take the two extension lines `dim.<name>.a` and `dim.<name>.b` and the printed scale.

### When a dimension is left off

What is missing stands under `Not given`, and a reading that cannot be taken says why.

| Left off | When |
|---|---|
| The leaf, the handle and both widths | The leaf, its angle or the stop is unknown, the angle is not 90 degrees, or the records do not agree |
| The handle and its width | Neither the projection nor the outermost point (`outermost_mm`) is supplied, or nothing shows that the cut passes through the handle: both heights are needed, from one floor |
| The back of the leaf | Its thickness is unknown |

`parts.mjs` still lists the width at the stop for a leaf at another angle, and the width at the handle without a
height. The sheet does not draw those, since it could not show where they are measured.

### Check a sheet that comes back

`checkDetail(sent, revision, evidence, { door })` measures the dimensions between their extension lines and compares the
rest with the sheet it would draw. Give `--check` the same plan, records, names and `--handle-min` the sheet was made with.

A sheet can agree and still not be good enough. `--check` also prints the answer to `--handle-min` and what is to settle in
the records, and exits with 1 if the width is not met or is unknown, or if anything is to settle. In the returned object
`agrees` is about the sheet alone, `ok` about all of it, with the rest under `asked` and `to_settle`.

| Code | The sheet |
|---|---|
| `other-sheet`, `other-door`, `other-revision`, `other-input` | is for something else, or was made from another plan or other records |
| `wrong-face` | runs a dimension to another face, such as the outside of the frame or the structure. The face is named |
| `wrong-number` | prints a figure that its own lines do not give |
| `wrong-scale`, `wrong-level` | has another page size or printed scale, or names another floor as the zero of its heights |
| `no-basis`, `missing-dimension` | has a dimension that the records do not support, or has lost one they do |
| `differs`, `missing-item`, `extra-item` | differs in some other way |
| `unreadable` | is not in the form this script writes, as after saving it from a drawing program |

### Limits

- The doors are those the parts can be listed for: one hinged leaf in a wall that runs north to south or west to
  east, with an id of its own in the plan.
- Only the direction along the wall is to scale. No record says where the frame, leaf and handle stand across it, or
  how wide the leaf is, so the leaf is broken off.
- The sheet shortens long names. The JSON keeps them whole.

## The quantities, row by row

```sh
node tools/editor-host/delivery/quantities.mjs B
node tools/editor-host/delivery/quantities.mjs C --json
```

The table of B is compared with A, and that of C with B. Widening the inner door adds 149 × 100 mm of floor:

```text
  1.doorway.inside  0.1049 m² (104,900 mm²) = 1049 × 100
    was 0.0900 m² in A, change +14,900 mm² (+0.0149 m²)
    of inside, bedroom, living
    from two-doors.arch vB line 8, paving.jsonl v1 line 1, access.edges[inside].nominalWidth
```

| Section in the row number | What it counts |
|---|---|
| `net`, `net-total` | Floor inside the wall faces, from the exact edges in `describe --facts quantities`. The figure shown is the published one. For a storey it adds the rounded rooms, so it can differ from `raw` in the last decimal |
| `centreline`, `centreline-total` | Areas to the wall centrelines. They are for reference and go into no total |
| `doorway` | Floor laid through one doorway: nominal width times the full thickness of its wall, once. A doorway to the outside counts 0, and so does a demolished wall, whose strip the net areas already include. A doorway onto water or into a closed court counts once a record says it is laid |
| `covered` | The net floor and each laid doorway |
| `doors`, `windows` | One row per kind and width, with the id of every one in it. Doors that write `leaf` or `clear opening` have rows of their own, such as `1.doors.hinged.900.leaf-826` |
| `panes` | The panes of one window. The window is still one |

- `raw` is the unrounded figure in mm² and `shown` the rounded one. `change` is taken from the two `raw`
  figures, never from the rounded ones. A row that only one revision has gets its own reason.
- `takeoff` gives the matching line of `archlang takeoff --format csv` and its value.
- When a count of doors or windows holds others than before, `no_longer` names those that went and the row each
  stands in now, and `newly` those that came: `no longer here: inside, now in 1.doors.hinged.1049`.
- A row number is the storey, the section and the object: a room, doorway or window by its id, `floor` for a total,
  and the kind and width for a count of doors or windows, with the `leaf` and `clear opening` a door writes. An id written in the plan keeps its number from one
  revision to the next.
- The compiler numbers a room, door, opening, window or demolished wall without one, and the number can pass to
  another object when something is removed. A row for one such object has `id_written` false and is never compared:
  its change is unknown, and `parent.unmatched` lists what the earlier plan had. If the row is counted, `to_check`
  names it too. Totals and the counts of doors and windows are still compared. Write ids to get the other changes.

### What the plan does not say

Whether the floor runs through a doorway and how many panes a window has are agreed elsewhere. The records in
[paving.jsonl](example/paving.jsonl) and [glazing.jsonl](example/glazing.jsonl) are made up. They are listed
under `agreements`, apart from the rows.

Without a record the row is `pending`, and so is the `covered` row that needs it. Nothing is counted as zero.
`to_check` lists each such row with the object to ask about. With `"laid": false` the doorway counts 0.
Two records for one doorway, such as one from each room, are a problem to settle (`paving-twice`) and not two strips.

### Check a table that comes back

`checkTable(sent, revision, evidence, parent)` works the table out again from the plan and the records you hold,
and names every row that differs.

| Code | The row |
|---|---|
| `doorway-twice` | counts the floor of a doorway twice |
| `centreline-for-net` | has the area to the wall centrelines in place of the net area |
| `rounded-first` | takes the change from two rounded areas |
| `wrong-value`, `missing-row`, `extra-row`, `row-twice` | differs in some other way |
| `other-input` | The table was made from another plan, parent or record |

It finds a table that does not belong to your plan. It does not check the plan itself.

### Limits

- Net floor leaves out walls only. Columns and furniture are not taken off, as in `describe()`.
- Where rooms overlap, their sum is not the floor of the storey, so the total has no unrounded figure and `covered` is unknown.
  This is read from rounded figures, so a small overlap can go unnoticed, and with more rooms more of it can: twelve
  rooms in a row, each 4 mm over the next, hide 0.044 m². `archlang compile` warns of overlapping rooms with
  `W_ROOM_OVERLAP`, from just over 1 mm. Settle those first.
- A doorway in a curved wall, or a door made by a component, has no depth here and stays unknown. So does one whose
  rooms `describe()` cannot settle, such as a door with a wall end in the middle of it.
- Up to 1000 rooms, doorways, doors and windows, 50 storeys and 64 panes in a record.
- No waste, packaging, prices or purchasing.
