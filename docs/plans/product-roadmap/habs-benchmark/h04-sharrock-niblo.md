# h04 · Sharrock-Niblo Farm, Log House, Grady Niblo Road, Dallas, Dallas County, TX

- HABS survey: TX-3535-A (title block "SURVEY NO. TX-3535-A"; LOC call number HABS tx-3535-A), sheet 2 of 5, "Floor Plan"
- Commons: https://commons.wikimedia.org/wiki/File:Floor_Plan_-_Sharrock-Niblo_Farm,_Log_House,_Grady_Niblo_Road,_Dallas,_Dallas_County,_TX_HABS_tx-3535-A_(sheet_2_of_5).png
- LOC: https://www.loc.gov/pictures/item/tx1070.sheet.00002a
- Rights seen: Commons licence "Public domain", template PD-USGov-NPS
- Building: single-pen log house (date not printed on this sheet; "later" floor/window/hatch, SE corner "stabilized 2007"); 1 storey; log construction ("roughly notched logs ... squared to 6" wide") with a dry-stacked field-stone end chimney; north Texas.
- Drawing: drawn by Morgan Harrison & Leslie Leffke, 2007 (Texas A&M Center for Heritage Conservation); scale "3/4" = 1'-0"" / "1:16"; ft-in; outside chains on all four sides (no opening sizes on the north wall, no wall thickness, no room size). The printed chains do not close: north 14'-0" vs south 5'-6" + 2'-10" + 6'-0" = 14'-4"; east 15'-0" vs west 4'-6" + 6'-0" + 5'-0" = 15'-6". The graphic scale bars do not match the stated scale (the 5 ft bar measures ~250 px/ft on the 14439 px scan; the 14'-0" chain and 3/4" = 1'-0" both give ~302 px/ft); scaled values below use the chains.
- Fixture: `h04-sharrock-niblo.arch` · author time ~35 min · compile rounds 6 · strict-validate rounds 6

## Elements

| Element on the sheet | Class | n | Tier | How written / why not |
|---|---|---|---|---|
| Log walls, squared to 6" | exterior walls | 4 | a | `wall id=w exterior thickness 152 { … close }` on the centreline ring |
| East wall leaning out to the collapsed SE corner (north 14'-0", south 14'-4") | non-orthogonal or curved walls | 1 | b | the ring's east run is slanted 4" over 15'-0"; the drawn bow of the leaning logs is lost (straight segment) |
| One room (trapezoid) | rooms (non-rectangular) | 1 | a | `room polygon` on the same four centreline points; net area exact (see Areas) |
| Board and batten door 2'-4" x 6'-0", hung on the east jamb | doors (hinged) | 1 | a | `door at (x, y) … wall w hinge near end swing inward`; position scaled (no chain) |
| South doorway 2'-10", "original door missing" | cased openings | 1 | a | `opening at (…) width 864 wall w` on the printed 5'-6" / 2'-10" / 6'-0" chain |
| North window, "later window opening and tar paper over plywood" | windows | 1 | b | `window` ~3'-0" wide, scaled; the plywood infill (a blocked opening) has no form, kept in `notes` |
| Dry-stacked field-stone chimney, 3'-0" x 6'-0", U-shaped firebox open through the west wall | fireplaces / hearths / chimneys | 1 | b | `furniture fireplace against wall w segment west … side right size 1829x914` (outside face); the log wall is drawn continuous, so the firebox opening through it and the stone U outline are lost |
| Concrete pads at both doorways | outdoor ground | 2 | a | `outdoor paving` labelled; sizes scaled (~3'-0" x 1'-3", ~2'-11" x 1'-3") |
| Ceiling joists 6" x 4" (dashed), later hatch to roof space (dashed), 10" x 7" beam over fireplace | other (overhead framing shown dashed) | 8 | c | no overhead / dashed-above element; recorded in `notes` only |
| Log ends projecting past the corners (notched corners) | other (log-end tails) | 4 | c | no form for log tails past a corner |
| Dashed rectangle just outside the walls (meaning not labelled) | other (unlabelled dashed outline) | 1 | c | meaning undecidable from the sheet; left out |
| Four dimension chains, ft-in | dimensions | 10 | a | hand `dim … text "14'-0\""` on the outside faces; the west chain starts 6" north of the face (at the log end), which is how its 15'-6" closes against the 15'-0" east side |
| Free text labels next to elements (no leaders) | annotations | 11 | b | six numbered `notes`; the labels' placement beside each element is lost |
| Title block, scale 3/4" = 1'-0", north arrow (up) | sheet | 3 | a | `title`, `scale 1:16` on `paper A1 landscape` (sheet is 36" x 24"), `north up` |
| Section lines A (straight) and B (jogged) | sheet | 2 | b | `section A … look north`, `section B … look west`; B's jog (~10'-9" east north of the jog, ~7'-8" south of it) cannot be written, only the south leg is kept |

## Areas (printed clear size vs `describe` net_area_m2)

| Room | Printed | Printed m² | ArchLang net m² | Δ % | Reason |
|---|---|---|---|---|---|
| Log House | derived from the chains less two 6" log walls: 13'-0" (N) / 13'-4" (S) x 14'-0" trapezoid | 17.13 | 17.13 | 0.0 | written as the same trapezoid; the 15'-6" west chain was not used for the depth (it starts at the log end) |

## Diagnostics

Rejections that forced a geometry change: none.

| Code | n | Reading | Note |
|---|---|---|---|
| E_FURN_AGAINST | 1 | real error (author) | "Furniture "fireplace_1" needs `side left\|right`"; added the side. |
| E_PARSE | 1 | real error (author) | "Unknown statement "size"": `offset (expr)` parsed as a call; moved the expression to a `let`. |
| (no code: placement) | 1 | real error (author) | `side left` on the west run put the chimney inside the room (Plan JSON `x: 152`); `side right` gives `x: -914` (outside face). The run is walked south-to-north and "left" is the +x side, the opposite of a screen reading. |
| W_DRAWING_OVERFLOW | 1 | real error (author) | "The BUILDING fits A2 landscape at 1:16, but the whole DRAWING does not ... 756 mm down" (notes + pads); the HABS sheet is 36" x 24", so `paper A1`. |
| W_ANNOTATION_OVERLAP | 1 | real error (author) | "The figure 4572 of a `dims auto overall` chain is printed over the fireplace "Chimney""; the auto chain does not clear a projecting chimney; replaced by the sheet's own chains (hand `dim`), which sit outside it as printed. |

Final `validate --strict`: ok, 0 warnings.

## Notes

- The building is out of square and the sheet says so in its numbers: the two printed opposite sides differ by 4" (N/S) and by 6" (E/W chain). A slanted ring and `room polygon` carry the 4" lean exactly; nothing warned on the non-orthogonal wall.
- No construct exists for a fireplace whose firebox opens THROUGH an exterior wall to an outside chimney mass: the wall must stay closed (an `opening` there would join the room to the exterior in the access graph).
- `dims auto overall` ignores a fixture projecting outside the wall ring and prints over it; writing the sheet's chains with `dim … text` was clean and more faithful (ft-in text).
- `against wall … segment west` picks the run by its outward face, but `side` is still required and reads against the run's walking direction, not the outward face it just named.
- Window position/width and door position are scaled (no chain on the north wall); every other position is from a printed chain.
