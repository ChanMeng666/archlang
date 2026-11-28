# h17 · Overhills, Harriman Cottage (Building No. 46), Overhills, Harnett County, NC (basement + first floor)

- HABS survey: NC-407-AA (title block "NC-407-AA", "Sheet 2 of 8 sheets"; LOC call number HABS NC-407-AA), sheet 2 of 8, "Basement Plan" + "First Floor Plan"
- Commons: https://commons.wikimedia.org/wiki/File:Basement_and_First_Floor_Plan_-_Overhills,_Harriman_Cottage,_West_of_Thurman_Road_and_East_of_Overhills_Golf_Course,_Overhills,_Harnett_County,_NC_HABS_NC-407-AA_(sheet_2_of_8).png
- LOC: https://www.loc.gov/pictures/item/nc0559.sheet.00002a
- Rights seen: Commons licence "Public domain", template PD-USGov-NPS
- Building: hunting-estate cottage, Overhills Historic District near Fort Bragg (no construction date on this sheet; drawn 2004 by Christella Lai and Sunny Stone, U.S. Army Corps of Engineers ERDC-CERL); 1 storey + attic over a part basement; timber frame (bead-board and tongue-and-groove finishes) on a common-brick basement; NC Sandhills.
- Drawing: CAD, 1/4" = 1'-0" (metre bar 1:48), north arrow pointing right. Dimensioned with full chains, but the chains run to window and door CENTRES (58'-4 1/2" N, 42'-4" S, 26'-7" W, 51'-5 1/2" E; basement 24'-2 1/2"); clear-size labels in every named room. Walls, sash widths and leaves are scaled. Only the 3840 px copy is available (2.2 px per inch, so about ±0.5").
- Fixture: `h17-harriman-cottage.arch` · author time ~50 min · compile rounds 4 (round 1: 14 errors) · strict-validate rounds 3

## Elements

| Element on the sheet | Class | n | Tier | How written / why not |
|---|---|---|---|---|
| Frame exterior walls (scaled 6.4"-6.9") | exterior walls | 1 ring | a | `walls from rooms exterior 165` |
| Frame partitions (scaled 5.9"-8.2"), the 3.6" bath/closet wall, 8" brick basement walls, 5" pine partition, 3" screen-porch walls | mixed wall thickness | 6 kinds | a | one partition value per level, `between bath1 and clo1 thickness`, the porches as typed `wall … thickness` polylines; a few interior walls lose 1"-2" |
| Dining, living, 2 bedrooms, 2 baths, corridor, lobby, 5 closets, basement storage room | rooms (rectangular) | 14 | a | rectangles on wall centrelines |
| Kitchen (bath + closet cut out of its NE corner), NE bedroom (two closets cut out), stair hall, basement (storage room cut out) | rooms (non-rectangular) | 4 | a | rectilinear `room polygon`s; the printed sizes are the overall extents (see Areas) |
| Screened porches, north (7'-6" x 15'-7") and south (10'-8" x 41'-3") | porches / verandas / open roofed space | 2 | b | written as rooms (they carry printed sizes and doors) with 3.25" walls; the insect-screen panels are drawn as solid wall |
| Porch floor outside the south screen line, 1'-2" skinned pine columns x4 | columns / posts | 4 | b | `outdoor deck` + `column` 14" square: the round section is lost |
| Basement brick pilasters x4 and chimney base | columns / posts | 5 | b | `column` blocks outside the wall line; the hatching is lost |
| Hinged doors | doors (hinged) | 21 | a | `door between …` with the datum edge where accepted; 8 placed `at (x,y) wall …` after E_OPENING_NIB (7 interior + the basement door) |
| French doors (pairs) to the south porch, screen doors | doors (other kinds) | 4 | a | `door double` x2; screen doors as hinged doors on the porch walls |
| Storage-room doorway (no leaf) | cased openings | 1 | a | `opening` |
| Windows (sash widths scaled, centres printed) | windows | 15 | a | `window on room.edge at … from start`; 1 placed by point (the areaway wall abuts it) |
| Fireplace (hatched masonry with brick hearth), living room | fireplaces / hearths / chimneys | 1 | b | `fireplace` 80.9" x 18.75" in the living room; the part of the mass behind the wall, the splayed firebox and the brick hearth are not drawn |
| Attic stair: two treads, quarter-turn winders, flight north | stairs | 1 | b | turning `stair` (flight, landing `winders 4`, flight); the 2-tread bottom flight is shorter than it is wide, so it is written over the 22" of floor at the corridor door to keep it running E-W |
| Exterior basement (areaway) stair, DN on the first floor and UP in the basement | stairs | 1 | a | `stair id=areaway` on both levels (dir down / dir up) = one vertical connection |
| Bath fixtures: WC x2, basin, tub, showers x2 | kitchen and bath fixtures | 6 | a | catalogued symbols |
| Vanity cabinet with an inset basin (bath 2) | kitchen and bath fixtures | 1 | b | written as a `basin` at the cabinet's size (review round 1; first written `vanity`, the catalogue's dressing table); no basin-in-cabinet symbol |
| Kitchen: one unlabelled box against the south wall; no sink or stove drawn | kitchen and bath fixtures | 1 | b | `counter`; what the box is is not said on the sheet |
| Closets (6) | built-ins | 6 | a | closets as small `storage` rooms with doors |
| Porch steps (N and S), areaway landing | outdoor ground | 3 | a | `outdoor paving` labelled |
| Areaway retaining wall (concrete, stippled) | other (site wall) | 1 | a | `wall … material concrete` polyline on both levels |
| Foundation walls continuing beyond the basement (break-less, drawn to the sheet edge of the basement view) | other (foundation walls) | 2 | c | only the excavated basement ring is written |
| Basement + first floor | multi-floor on one sheet | 2 | a | `level 0 "Basement"`, `level 1 "First Floor"`, same origin (basement west face under the kitchen wall, scaled) |
| Dimension chains to window/door centres, ft-in | dimensions | 34 | b | the printed centres drive the source; `dims auto overall` prints metric overall chains only |
| Room names + clear sizes; materials notes (floors, walls, ceilings) | annotations | 13 | a | room labels; materials as `notes` |
| Title block, two north arrows (pointing right), scale bars, section mark A | sheet | 1 | b | `title`, `north right`, `scale 1:48`, `paper A1` (sheet is 36" x 24"); section A (one marker pair, look direction not legible at this resolution) not written |

## Areas

| Room | Printed | Printed m² | ArchLang net m² | Δ % | Reason |
|---|---|---|---|---|---|
| Storage Room (basement) | 10'-10" x 8'-10" (label) | 8.89 | 8.89 | 0.0 | written from the printed size |
| Basement | 21'-0" x 23'-3" (label, overall clear incl. the storage room) | 45.36 | 34.96 | -22.9 | the L excludes the storage room (8.89 m²) and partition; also the printed 23'-3" + two 8" walls is 4 1/2" more than the printed 24'-2 1/2" overall |
| Porch (north) | 7'-6" x 15'-7" (label) | 10.86 | 11.16 | +2.8 | 3.25" screen walls (scaled) |
| Dining Room | 17'-7" x 15'-7" (label) | 25.46 | 25.25 | -0.8 | walls scaled |
| Kitchen | 21'-7" x 13'-9" (label = overall extent) | 27.57 | 22.98 | -16.7 | bath and closet cut out of the NE corner |
| Bedroom (middle) | 15'-0" x 9'-0" (label) | 12.54 | 12.29 | -2.0 | walls scaled |
| Bedroom (NE) | 13'-10" x 17'-7" (label = overall extent) | 22.60 | 20.35 | -9.9 | two closets cut out of the NW corner |
| Living Room | 16'-1" x 27'-0" (label) | 40.34 | 39.97 | -0.9 | walls scaled |
| Bedroom (SE) | 16'-1" x 13'-10" (label) | 20.67 | 20.53 | -0.7 | walls scaled |
| Porch (south) | 10'-8" x 41'-3" (label) | 40.88 | 41.39 | +1.3 | screen walls scaled |
| Bath x2, corridor, stair hall, lobby, 6 closets | not printed | | | | |

## Diagnostics

Rejections that forced a geometry change: none. E_OPENING_NIB refused 9 relational doors/windows (n=9); each was re-placed by point at the same position and width, 0 mm moved. E_OPENING_DATUM (3) and E_SWING_SIDE (2) were author errors (below).

| Code | n | Reading | Note |
|---|---|---|---|
| E_PARSE | 2 | real error (author) | "Unknown statement \"notes\"" inside a `level`; moved to plan level |
| E_OPENING_DATUM | 3 | real error (author) | "`kitchen.top` meets the shared edge … at neither of its ends": I named a datum edge that does not end the shared edge |
| E_SWING_SIDE | 2 | real error (author) | French doors `swing inward` on a wall with the porch room behind it ("floor on both faces"); written `swing into living` / `into bed4` |
| E_OPENING_NIB | 9 | rule too strict for a real building | small cottage doors sit 1"-4" from the corners (e.g. "leaves a jamb 91 mm from the face of the partition"); the areaway wall stands 2" from the basement door |
| W_FURNITURE_WALL_COLLISION | 1 | real error (author) | bath shower "penetrates the partition wall … 60 mm": that wall is 3.6", not 6.5"; typed `thickness mm(3.6)` |
| W_OPENING_AT_JUNCTION | 7 | rule too strict for a real building | doors 14-91 mm from a meeting wall; the low areaway wall runs under the bedroom window sill ("the exterior wall at x 10531 stands inside its span"); heights are not part of the check |
| W_DOOR_NEAR_CORNER | 2 | rule too strict for a real building | "measures 122 mm (44 mm short)" / "65 mm": doors set close to the corner, normal in this cottage |
| W_DOOR_CLEARANCE (basement door, closet door) | 2 | real error (building) | "660 mm" and "671 mm": scaled 26" and 26.4" leaves |
| W_DOOR_CLEARANCE (French pairs) | 2 | rule too strict for a real building | "leaves are each 623 mm wide … a person passes through one leaf": both leaves of a French pair open together (49" clear) |
| W_PATH_TOO_NARROW | 6 | real error (building) | 600-666 mm through scaled 26"-28" doors (basement, closets, stair hall) |
| W_PATH_TOO_NARROW | 4 | undecidable | 677/689 mm: 11-23 mm short, inside the ±0.5" scaling error of a 2.2 px/in copy |
| W_BATH_VIA_BEDROOM | 2 | rule too strict for a real building | the bath serving the middle bedroom and the bath shared by the two east bedrooms are en-suites by design |
| W_DOORWAY_BLOCKED | 1 | real error (building) | the basin stands beside the bath door ("leaves 68 mm"); the sheet draws it there |
| W_LEAF_ACROSS_DOORWAY | 2 | real error (building) | both linen-closet doors open into bath 2 across its bedroom doors (hinges read from the drawn arcs) |
| W_WC_SIDE_CLEARANCE | 1 | real error (building) | "centreline 368 mm from an exterior wall" (scaled) |
| W_ROOM_MISSING_DEFINING (kitchen) | 1 | undecidable | "no kitchen sink and no stove": the sheet draws none; the kitchen's fittings are not recorded |
| W_ROOM_MISSING_DEFINING (bath 2) | 1 | real error (author) | "has no basin": the basin unit was written as `vanity`, the catalogue's dressing table; rewritten as `basin` in review round 1, which clears it |
| W_STAIR_NO_LANDING (basement, areaway foot) | 1 | real error (building) | "stands 634 mm past the bottom step … needs 775 mm": the areaway bottom is that tight (scaled) |
| W_STAIR_NO_LANDING (attic stair foot) | 1 | real error (building) | the real foot has ~22" of floor at the corridor door, under the 889 mm the rule wants; written over (see stairs row) |
| W_STAIR_NO_LANDING (areaway head, level 1) | 1 | undecidable | "there is no floor": the grade at the stair head is not drawn |
| W_STAIR_SIDE_ENTRY | 1 | undecidable | door "38 mm from the flight": the flight end is scaled; the sheet draws the door at the foot landing |
| W_STAIR_UNMATCHED | 1 | undecidable | the attic stair goes to a storey not on this sheet |
| W_ANNOTATION_OVERLAP | 1 | rule too strict for a real building | the stair hall is filled by its stair, so its area figure has nowhere else to print |

Final `validate --strict`: not ok, 36 warnings (37 before the review round 1 `basin` correction).

## Notes

- The chains dimension openings, not walls. That suits the language well: `window … at <centre> from start` takes the printed numbers directly, and every printed centre agreed with the scan within 1/2", except one (bedroom NE north window, 2" off).
- `level` worked as intended. The areaway stair written with one id on both levels is reported as a vertical connection, so the basement is reachable only through it.
- Polygon rooms fit closets cut out of a room. The printed sizes for those rooms are overall extents, hence the large Δ.
- 10 of 37 warnings come from narrow 1930s-era doors (26"-29"); 9 are corner and nib rules on a small frame house.
- The basement's printed numbers do not close by 4 1/2" (23'-3" clear + 2 x 8" brick vs 24'-2 1/2" overall).
- Partial: the foundation walls running past the basement and section mark A are not written.
