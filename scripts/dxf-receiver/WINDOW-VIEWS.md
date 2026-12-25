# One window made wider, found again in the plan, the elevation and the schedule

A window appears in several drawings: the plan, the elevation of the wall it sits in, and the door
and window schedule. After a change, all three should show the same window at the same new width.
This example measures the window in each drawing separately. No drawing is trusted because another
one is right.

The drawing is [two-storey.arch](two-storey.arch). Level 1 has two windows on the north wall,
`w_a` and `w_b`, both 1500 mm. Level 2 has windows with the same ids at the same places. The change
is one number: `w_a` on level 1 becomes 1600 mm.

## Try it

From the repository root, with the Node development dependencies installed:

```sh
node --import tsx scripts/dxf-receiver/window-views.ts > report.json
```

It needs no Python and sends nothing anywhere. It exits 1 when any drawing disagrees with the
source. The elevation comes from the separate `@chanmeng666/archlang-3d` package in this
repository; ArchLang's core draws plans only.

## What each drawing can tell you

None of the three drawings carries the window's id. The check first writes down what each one does
carry, and looks a window up only by facts the source states.

| Drawing | It gives | It lacks | How the window is found |
| --- | --- | --- | --- |
| Plan (DXF, one per storey) | A block named for the width, its insertion point, the wall lines beside it | The window's id and the storey | The block at the window's own point. The width is the gap between the wall ends there. |
| Elevation (SVG) | The side and scale in its title, the ground line, storey names with heights, the outline, the opening's edges | Any id on an opening | The opening whose centre is where the source puts it along the wall, and whose head is at the source's height. The width is the distance between its two jambs. |
| Schedule (on the plan sheet) | A mark such as W01, the room's name, the width, the type | The window's id | The window row that names the window's room. |

The report keeps three positions apart for each window: the plan coordinate in millimetres, the
projection on the facade (distance from the sheet's left outline and height above the ground line),
and the position on the paper. Seen from the north, east is on the left, so the facade runs the
other way from the plan. An elevation is written to 0.001 mm on paper, which is 0.05 mm of building
at 1:50; a measured width may differ from the source by that much and no more.

For this change, every view of `w_a` on level 1 reads 1600 mm and every view of the other three
windows reads 1500 mm. The level 2 plan is the same file byte for byte.

## Wrong handoffs it catches

Each was planted, and each fails in the view that shows it:

- **The other window of the same width was widened.** Plan, elevation and schedule each report
  the wrong width on their own.
- **The schedule is the earlier one.** The row for the window's room still prints 1500.
- **One opening is left out of the plan.** No block at the window's point.
- **One opening is left out of the elevation.** Nothing at the window's place and height.
- **The elevation is mirrored.** The opening is on the wrong side of the sheet.
- **The south sheet is handed in as the north one.** The title names another side.

Every drawing also has a SHA-256 beside the source's. A drawing that does not match is reported as
not this source's drawing, before anything is measured.

## What is listed instead of measured

These are not failures. The report lists them under their own status so nobody reads them as passed.

- **out of view**: the window is on another face. `w_a` is not in the south elevation.
- **occluded**: a wall of the same storey stands in front of the whole window, so the elevation
  shows nothing there.
- **partly occluded**: such a wall covers part of it, or ends exactly at one of its edges, where
  the sheet draws one line for both. The visible part is not measured.
- **ambiguous**: two windows in one room give two schedule rows that only the mark tells apart.
  The mark is made by the drawing and is not in the source, so the check names both rows and
  picks neither.

## What this does not tell you

- **No section is read.** A window the cut passes through is drawn differently.
- East and west elevations are not read: the sample has no opening there.
- Only a wall of the window's own storey counts as standing in front. A fence, another wing or a
  roof is not considered.
- Sill height is not measured: the drawn sill piece covers the opening's lower edge.
- Nothing is said about a printed sheet, links between sheets, or structure and daylight.

The smallest missing fact is the same in all three drawings: an id on the drawn window. With one,
the schedule would stop being ambiguous and the elevation would need no position to pair on.
