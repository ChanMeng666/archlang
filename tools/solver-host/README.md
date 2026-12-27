# Keep the solver's own model

A solver can deliver the measurements for this job directly. Keep the native objects if the
receiver already checks those measurements. Add the ArchLang step when the receiver needs to
check an existing plan or get a drawing with an editable dimension.

## Replay offline

From the repository root with Node 18 or later, the first command needs only Node. The second
uses the repository's built package (`npm run build` in an installed checkout). There are no
downloads, services or plug-ins in the replay.

```sh
node tools/solver-host/native.mjs
node tools/solver-host/replay.mjs
```

The first command prints the script and native inventories as JSON.
The replay prints the directory containing both pairs of files, eight checked objects per path,
the measurements in millimetres and five expected refusals. An unexpected pass, a different
reason for refusal or a failed positive case exits nonzero. Both commands take no arguments.
The files are synthetic. These scripts only cover this job.

## One job, four ways to do it

Use the [two-room edit](../../docs/plans/product-roadmap/design/gr5-replay.md) on level 1.
In revision `Bay R7`, move the partition from 4500 to the first 500 mm grid line that gives
the west room at least 40 m² measured to wall axes. The 8000 mm depth gives x = 5000.
East has 56 m². Keep the door centred on its partition and the window on the east wall.
This example adds a north entrance and one dimension across the west room.

| Path | Candidate and evidence |
| --- | --- |
| Deterministic script | [solve](native.mjs) calculates the grid line and adjacent rooms in mm. The result goes straight to the receiver. |
| Existing source | [room.arch](room.arch) uses `at center` and a window at a coordinate. Read its Plan JSON page and DXF back from disk. |
| Host conversion | [host.json](host.json) stores metres and jamb offsets. [convert](arch.mjs) checks it before writing a temporary source string, then delivers the same two file types. |
| Native control | [nativeReview](native.mjs) reads the original objects with a few checks for fields, units and attachment. It needs no second model or ArchLang installation. |

[One receiver](review.mjs) compares every candidate with hand measurements fixed independently
of the solver, the host file and the compiler. It checks revision, floor, unique inventory and
each measured field. The revision comes from the host or the plan title. Changing the title
alone cannot repair stale geometry. An unchanged title and identical checked fields cannot
reveal a change to an unread field.

## What survives

Coordinates start at the northwest axis corner, x east and y south. The receiver uses whole
millimetres for this job. DXF y points north. The host measures from each edge start to the near
jamb. ArchLang walks from the start of the entire wall to the centre of the opening.

| Native object or field | Read back in mm | What the receiver can recover |
| --- | --- | --- |
| Level 1, `Bay R7`, m or mm | Plan JSON page level, plan title, `units mm` and DXF `$INSUNITS=4` | Scale is reversible given the input unit. Keep the page wrapper since the export lists the level clause in `dropped`. DXF alone gives no revision or floor. |
| `shell` 12 × 8 m, 0.24 thick | Closed 12000 × 8000 axes, thickness 240, east faces 11880 and 12120 | Recover the rectangle and wall thickness. |
| `divider` x = 5 m, 0.12 thick | x = 5000, faces 4940 and 5060 | Recover the straight axis. Reject arcs, extra vertices and open shells here. |
| `west`, `east` | Two floor rings split at x = 5000 | Check both outlines against the axis rectangles. No area rounding or label lookup. |
| `link` at 3.55 m, width 0.9 | (5000, 4000), jambs 3550 and 4450 | Subtract half the width for the near jamb. The door leaf plays no part. |
| `light` at 2.4 m, width 1.2 | (12000, 3000), jambs 2400 and 3600 | The walk is 12000 + 2400 + 600 = 15000. |
| `entry` at 1.5 m, width 1 | (2000, 0), jambs 1500 and 2500 | The north edge starts the walk. |
| `span` from 0 to 5 m | Dimension endpoints (0, 0) and (5000, 0), plan offset −600 | The sole dimension maps by endpoints. Its native id is lost in the export. |
| Missing fields, extra kinds, curves or storeys | Refused before conversion | Keep the native file. Never substitute a chord or a default thickness. |

The public `resolvePlan` checks actual host ids before export. The Plan JSON opening names a
category here. Only one wall matches each category. Seven ids survive in the page. The DXF
reader checks [model-space records](drawing.mjs) separately. It matches all 18 exterior and
six partition wall lines, including the jambs, and requires exactly two door inserts and one
window insert at their expected centres. It checks a horizontal `DIMENSION` entity's
extension points. For a drawing-only handoff, `readDrawing(dxf, false)` counts dimension lines
and labels and reports a missing entity as a loss. Editing requires the entity. This checks
file records only. No CAD editor was run.

## Failure and exit

[Replay](replay.mjs) removes the window, changes only the unit tag, adds a curved object and
supplies revision R6 with otherwise correct geometry. It also leaves the request in metres but
uses a 36-inch door. The receiver reports the original 900 mm and the substituted 914.4 mm.
[Tests](../../test/tools-solver-host.test.ts) also change the delivered files independently.

The receiver leaves room and storey names, door swing, appearance, heights, dimension
associativity and the host's constraint history unread. Only the existing plan names level 1
`Ground`. The host supplies no name, so the conversion leaves the level unnamed. The host
specifies no hinge or swing, so the exported doors use the compiler's defaults.
No code writes back to the host. Discard the derived files and the converter to exit.
For this inventory and placement check alone, the direct and native paths catch the same errors.
Keeping a second editable model would add synchronisation work without another check.
