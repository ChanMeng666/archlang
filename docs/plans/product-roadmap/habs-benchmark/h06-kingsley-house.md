# h06 · Kingsley Plantation, House, 11676 Palmetto Avenue, Jacksonville, Duval County, FL

- HABS survey: FL-478-B (title block "FL-478-B", sheet 2 of 10, "First Floor Plan"; LOC item fl0602)
- Commons: https://commons.wikimedia.org/wiki/File:First_floor_plan_-_Kingsley_Plantation,_House,_11676_Palmetto_Avenue,_Jacksonville,_Duval_County,_FL_HABS_FL-478-B_(sheet_2_of_10).tif
- LOC: https://www.loc.gov/pictures/item/fl0602.sheet.00002a
- Rights seen: Commons licence "Public domain", template PD-USGov-NPS
- Building: plantation house, Timucuan Ecological and Historic Preserve; date not printed on this sheet; first floor of a multi-storey house (stair "UP"); timber frame (walls ~6 1/2" scaled); central block between a north and a south porch, three west rooms with canted bays, three east rooms; NE Florida.
- Drawing: drawn by Gregoire Holeyman, Kingsley Plantation Project, 2005; scale "1/4" = 1'-0"" / "1:48" with ft and metre scale bars. Dimensioned by two chains only: top (7 parts, 76'-8") and west (3 parts, 42'-8 5/8"); no room sizes, no opening sizes. Only the 3840 px Commons rendering was used, so all other sizes are SCALED at 2.22 px per inch (about +/- 1"). North points DOWN.
- Fixture: `h06-kingsley-house.arch` · author time ~60 min (over the 45 min box; complete, not partial) · compile rounds 4 (2 with errors) · strict-validate rounds 4

## Elements

| Element on the sheet | Class | n | Tier | How written / why not |
|---|---|---|---|---|
| Exterior frame walls, ~6 1/2" (scaled) | exterior walls | 1 ring (25 runs) | a | one typed closed `wall id=ext exterior` polyline on centrelines |
| Interior partitions, ~6 1/2"-6 3/4" (scaled) | interior walls | 9 | a | typed `wall … partition` polylines; `between A and B` refused polygon rooms (E_ROOM_NOT_RECTANGLE), so every wall is typed |
| Three canted bays (front + two 30-45° facets) on the west rooms | non-orthogonal or curved walls | 6 facets | a | slanted runs in the exterior polyline |
| Building drawn up to ~1.5° out of square (e.g. NW room north face falls 10 px over 360 px) and walls that jog 4-7" between rooms (W-room/central-left 315.5", NW 311.5", SW 306.5" scaled) | other (out-of-square, jogs) | — | b | written square on one line per side (x = 312", 698") |
| Central-left room, east rooms (NE, E-middle, SE), chimney closet, stair closet | rooms (rectangular) | 6 | a | 4-point `room polygon` (rectangles); polygon because the walls are typed anyway |
| NW, W-middle, SW (canted bays), stair hall (notched by the stair closet) | rooms (non-rectangular) | 4 | a | `room polygon` with slanted bay edges |
| Hinged doors, leaf drawn with swing | doors (hinged) | 11 | a | `door at (x,y) width … wall … swing into …`; widths = drawn leaf length (scaled) |
| Opening W-middle / SW (no leaf drawn) | cased openings | 1 | a | `opening at (x,y)` |
| Windows in flat walls (incl. two per bay front) | windows | 18 | a | `window at (x,y) … wall ext`, widths scaled between pilasters |
| Windows in the bay facets | bay or oriel windows | 6 | a | `window at` the facet midpoint, 28" scaled |
| Chimney mass in the W-middle room with firebox opening east and hearth in the central-left room | fireplaces / hearths / chimneys | 1 | b | `column` for the masonry mass + `furniture fireplace against cl.left`; the firebox is drawn in the room in front of the wall, not cut into the mass |
| Small hatched stack outside the NE room's east wall | fireplaces / hearths / chimneys | 1 | b | `column` (a solid block); no chimney-stack form |
| Winding stair round a newel, entered from the east, running south to a break line | stairs | 1 | b | one straight flight `dir up` (entered from the south): E_STAIR_PIECES refused a winder landing as the first piece, and the footprint (73" x 94.5") has no room for a flight before a 66" winder landing; the break line is not drawn |
| North porch (with a stoop projection) and south porch, railed | porches / verandas / open roofed space | 2 | b | `outdoor deck` (polygon / rectangle); no roofed-porch form; railings not drawable (`rail` is balcony-only) |
| Porch columns (4 round on square bases, south) and posts (3, north) | columns / posts | 7 | b | `column` squares 9" / 7"; the round shafts are lost |
| North steps (6'-2 1/2" wide x 3'-11" deep, scaled) | outdoor ground | 1 | b | `outdoor paving … label "Steps"`: E_STAIR_WIDTH — a flight runs along its footprint's long axis, so wide shallow steps cannot be a `stair` |
| South steps (6'-0" x 6'-1", scaled) | outdoor ground | 1 | a | `stair … dir down` from the porch |
| Square floor registers/flue caps in five rooms, light rectangles in the bays (window seats or grates), the dashed beam lines and floor-board direction in the central-left room | other (floor features) | ~10 | c | no form; left out |
| Two printed chains, ft-in | dimensions | 2 chains, 12 figures | a | typed `dim … text "{…}"` with the printed ft-in strings (no `dims auto`) |
| Room names | annotations | 0 | a | none printed; rooms carry ids only (the drawn label is the area) |
| Title block, 1:48, two scale bars, north arrow pointing down | sheet | 1 | b | `paper A1 landscape` (nearest ISO sheet), `scale 1:48`, `north down`; the decorative arrow is not reproduced |

## Areas (printed clear size vs `describe` net_area_m2)

| Room | Printed | Printed m² | ArchLang net m² | Δ % | Reason |
|---|---|---|---|---|---|
| NW (bay) | not printed | — | 20.31 | — | the west chain gives centre-to-outer extents only |
| W-middle (bay) | not printed | — | 30.49 | — | |
| SW (bay) | not printed | — | 20.90 | — | |
| Chimney closet | not printed | — | 0.91 | — | |
| Central-left | not printed | — | 26.17 | — | |
| Stair hall | not printed | — | 19.24 | — | |
| Stair closet | not printed | — | 0.99 | — | |
| NE | not printed | — | 16.33 | — | |
| E-middle | not printed | — | 22.93 | — | |
| SE | not printed | — | 16.22 | — | |

## Diagnostics

Rejections that forced a geometry change:
- E_STAIR_PIECES, 1: the winding stair became one straight flight in the same footprint (73" x 94.5"); entry moved from the east side to the south end.
- E_STAIR_WIDTH, 1: the north steps (74.5" x 47") cannot run across their short axis; written as `outdoor paving` of the same size (no treads).
- E_ROOM_NOT_RECTANGLE, 20 (a cascade): `between`, `around` and `on room.edge` refused the polygon rooms; walls and openings were retyped by points. No geometry changed.

| Code | n | Reading | Note |
|---|---|---|---|
| E_ROOMS_OVERLAP / E_WALL_BETWEEN_NOT_ADJACENT | 2 | real error (author) | first round wrote `size mm(b - a)`, which rounds differently from `mm(b) - mm(a)`, so the NE/E-middle rooms missed by 1 mm and E-middle/SE overlapped; all rooms now take rounded vertices |
| E_PARSE | 3 | real error (author) | `for c in [ … ]` (loops take a range only) and `text TOPT[i]` (dim text must be a string literal; `"{TOPT[i]}"` works) |
| W_ANNOTATION_OVERLAP | 1 | real error (author) | round 2: "The figure 23367 of a `dims auto overall` chain is printed over the stair"; replaced by the two printed chains as typed `dim`s |
| W_STAIR_NO_LANDING (north steps) | 1 | rule too strict for a real building | round 2: "no landing at its head: there is no floor": the porch deck is the landing but is ground, not floor; gone once the steps became paving (E_STAIR_WIDTH above) |
| W_ROOM_TOO_SMALL | 2 | rule too strict for a real building | "only 1.25 m² (under 4 m²)" / "1.35 m²": a closet beside the chimney and a closet under the stair; the sheet prints no use, and a test copy with `uses storage` drops the warning |
| W_CIRCUITOUS_PATH | 1 | rule too strict for a real building | "3.13× the straight-line distance" to the chimney closet: the W-middle room has no door except the opening to the SW room (the sheet shows solid wall to the NW room and the central-left room), so the closet really is reached the long way |
| W_OPENING_AT_JUNCTION | 4 | rule too strict for a real building | closet door "jamb … 19 mm from the face", W-middle/SW opening 63 mm, central-left north door 95 mm, stair-closet door 35 mm: on the sheet these leaves fill their walls almost to the corner (e.g. the stair-closet leaf runs from 2095 px to 2168 px against an inner face at 2093 px, ~1"); scaled, so within +/- 1" |
| W_DOOR_NEAR_CORNER | 1 | rule too strict for a real building | stair-closet door: "nib … measures 137 mm (28 mm short)" of 165 mm; the closet is about 3'-3" wide inside and its door ~2'-9" |
| W_STAIR_NO_LANDING | 1 | real error (author) | "no landing at its foot: the partition wall at y 6566 stands 57 mm past the bottom step": the foot is at the south only because the winder had to be written as a straight flight; the real stair is entered from the open hall east of the newel |

Final `validate --strict`: not ok, 9 warnings.

## Notes

- With only a 3840 px raster and two printed chains, every opening and most walls are scaled (+/- 1"); the record marks scaled values in the source with "(s)".
- `between`, `around`, `walls from rooms` and `on <room>.<edge>` all refuse a polygon room, so a plan with even one canted bay drops to typed walls and `at (x,y)` openings for the rooms that touch it.
- Wide, shallow exterior steps and winding stairs entered from the side are both outside what `stair` can say (E_STAIR_WIDTH, E_STAIR_PIECES).
- The printed chains reproduce exactly with typed `dim … text`; `dims auto overall` in round 2 printed its figure over the south steps (W_ANNOTATION_OVERLAP), which the typed chains avoid.
- Five of nine final warnings are about door/opening nibs and small closets: normal in a 19th-century frame house.
