# Two DXF files, two questions

Both are called DXF and both come from CAD. A surveyor's file says how the ground lies. A plan file says
where the walls and windows are. What makes one of them trustworthy says nothing about the other, so
they are checked apart.

## The surveyor's mesh

The reference is the anonymised survey of [#1106](https://github.com/ChanMeng666/archlang/issues/1106), kept as
[slope-1106.arch](../../../test/terrain-fixtures/slope-1106.arch). How its layers would be read, and the account of all 484
entities, is in the [import design](../../../docs/plans/product-roadmap/design/surveyor-dxf-import.md). No importer exists yet.
This page adds what that design leaves open about a mesh that somebody has already brought over.

### Is it the same surface?

| Count | Value |
| --- | ---: |
| Triangles | 271 |
| Corners | 158 |
| Edges | 428 |
| Edges between two triangles | 385 |
| Edges on the rim | 43 |

The right counts do not show the right surface. Take the two triangles that share the edge from
(30786, 3788) to (30748, 5048). Their other corners are (27203, 2208) and (31114, 4604). Join those two
instead and every count above stays the same, as do all corners and heights. At (30768, 4392) the ground goes from
−133 to 534 mm, which is 667 mm higher.

So compare the triangles themselves, each as its three corners with their heights. The order of the triangles and of the corners in one
does not matter. A receiver who kept only the points cannot pass this check.

### What does ±0 stand for?

| Statement | Who says it | What it can back |
| --- | --- | --- |
| Heights from −435 to 7760 mm | The mesh | Heights relative to ±0 |
| z is measured from the garage floor | The note in the survey | That ±0 is the garage's finished floor |
| A finished floor at 680.96 m | An example sentence in the issue | Nothing about the garage. It does not say which floor |
| `datum 680960 "DHHN2016"` | The fixture's author | That somebody joined the two lines above |

The mesh is the same with and without the `datum` line. An absolute height such as 680,960 + 7760 = 688,720 mm
therefore rests on a figure that the survey file does not hold. Before anyone relies on it, ask the surveyor for the
height of the garage floor and the name of the height system.

### Contours and spot heights

They stay on a list of their own. They are not ground that the draft has lost, and not ground it has checked.

| In the survey | Number | In a plan | What it is still good for |
| --- | ---: | --- | --- |
| Contours | 90 | Not expressed | Comparing with the mesh, if they were not made from it |
| Spot heights | 116 | Not expressed | Independent points where they were measured apart from the mesh. 29 lie outside it |

Counting them as read would say that something was compared. Nothing was, because the original file is not in this repository.
The figures 90, 116 and 29 come from the [terrain design](../../../docs/plans/product-roadmap/design/terrain-and-retaining.md).

## The window blocks in a plan

[cad-window.mjs](cad-window.mjs) reads four walls and the windows in them from a plan DXF. From the repository root, with the
development dependencies installed and after `npm run build`, run

```sh
cd tools/editor-host/interchange
node --import tsx cad-window.mjs cad-plan.dxf cad-layers.json cad-survey.json
```

It prints JSON and writes no files. `source` is a plan that compiles. The third file is optional. With it, the plan goes straight to
[the comparison with the sheet](README.md#is-this-draft-really-that-sheet), and the answer is in `comparison`. Exit code 0
means that nothing is open, 1 that something is, and 2 that a file cannot be read.

[cad-layers.json](cad-layers.json) says what the file means. Names have to match whole, in capitals or not.

| Field | Meaning |
| --- | --- |
| `unit` | `mm`, `cm`, `m`, `in`, `ft`, or null to take it from the header |
| `walls` | The layer with two closed outlines of four corners, the outer and the inner faces |
| `windows` | The layer with the glass lines, and the names of the blocks that are windows |
| `ignore` | Layers that do not matter here |
| `known` | Optional. Two points of the file and the `mm` between them, from a tape or a written dimension |

An insert has a layer of its own. A window counts only if every layer on the way to its glass is the one for walls or the one for
windows. Layer `0` is no exception.

A window is as long as its block's lines on that layer, measured along the wall. Lines in blocks inside it count as well. Put a sill that is longer than the opening on another layer.
The coordinates stay those of the file, with y turned to run down the page. The walls are `side_1` to `side_4`, clockwise from the top left,
and the windows `glass_1` onwards. Use these names under `matches` in the survey.

### What was tried

| In the file | What comes back |
| --- | --- |
| Millimetres, centimetres or metres | The same plan |
| An insertion point at a jamb, in the middle or far away | The same window |
| A block inside a mirrored or turned block | The window where it is drawn |
| One block inserted twice, once at half size | Two windows of 1200 and 600 mm |
| Two windows in one place, or two blocks with one name | Candidates |
| No unit, or a header and a person who disagree | No plan. Candidates in the numbers of the file |
| A dimension that prints 6500 over 6200 mm | No plan |
| Nothing that confirms the unit, neither `known` nor a dimension in millimetres on a file in another unit | The plan, and a line that says so |
| A window inserted on a layer that is frozen, off, ignored or not named | A candidate and a line that says why |
| Glass or walls on a layer that is frozen or off | Candidates |
| A window whose glass is partly in a block inside it | The whole window, or a candidate if a part is not read |
| A hidden window | No window, and a line that says so |
| A circle, such as a round column | A count, and a line that says so unless its layer is ignored |
| Windows only in paper space | No window, and a line that says so |
| A window taken apart into lines | A candidate with its middle and width |
| Walls as loose lines, or one of two outlines | No plan. The lines are a candidate |
| An outside file that did not come along | Its name |
| Walls and no window | Four walls, no window and nothing open |

`candidates` are for a person to look at. None of them is in `source`. `open` also names layers that nobody mentioned,
such as one with doors. `settled: true` says that the names explain the file. It does not say that the file is right, which
only the comparison with another source can.

### Limits

The plan is one rectangle or another shape of four straight sides, up to 64 windows, and walls from 40 to 1500 mm thick. ArchLang's own DXF draws its walls
as loose lines, so its walls come back as a candidate. Points up to 1 mm apart count as the same.
Heights, sills, heads, doors, rooms and north are in `notStated`, because a plan DXF does not give them. Any height you see for
this plan elsewhere is a default. A file that draws more than 100,000 entities and corners is refused. Binary DXF, DWG, IFC and old `POLYLINE` outlines are not read. Lists are cut at 20 with a `LeftOut` count.
The drawing itself is read by the [moved-door example](../../../scripts/dxf-receiver/DOOR-MOVE.md). The
[tests](../../../test/interchange-cad-window.test.ts) try each row of both tables.
