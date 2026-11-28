# h05 · Dudley Farm, Farmhouse, Newberry, Alachua County, FL

- HABS survey: FL-565 (title block "HABS FL-565"; LOC/Commons call number "HABS FL-565", LOC item fl0707), sheet 2 of 22, "Farmhouse · First Floor Plan"
- Commons: https://commons.wikimedia.org/wiki/File:Farmhouse_-_First_Floor_Plan_-_Dudley_Farm,_Farmhouse_and_Outbuildings,_18730_West_Newberry_Road,_Newberry,_Alachua_County,_FL_HABS_FL-565_(sheet_2_of_22).png
- LOC: https://www.loc.gov/pictures/item/fl0707.sheet.00002a
- Rights seen: Commons licence "Public domain", template PD-USGov-NPS (work of a National Park Service employee; US federal work, public domain in the US).
- Building: farmhouse (date not printed on this sheet); 1 storey shown (a stair rises to an upper floor not on this sheet); timber frame with single-board partitions; north Florida. Original block = 4 rooms round a central stair hall; a rear kitchen/dining/bath wing with an enclosed porch ("Utility") and a back porch passage.
- Drawing: ink, 1/4" = 1'-0" with a scale bar; NO printed dimensions at all (scale bar only). Drawn by K. Blackey, G. Hall. Every size in the fixture is SCALED from the full-resolution scan (scale bar 10'-0" = 1005.5 px, 8.38 px/in), rounded to the whole inch; about +-2 in per position.
- Fixture: `h05-dudley-farmhouse.arch` · author time ~75 min (over the 45-min box: most of it locating walls and openings by pixel profile because nothing is dimensioned) · compile rounds 6 · strict-validate rounds 3

## Elements

| Element on the sheet | Class | n | Tier | How written / why not |
|---|---|---|---|---|
| Exterior frame walls, main block ~6 1/2" (scaled 53-58 px) | exterior walls | 1 ring | a | `walls from rooms exterior mm(6.5)` |
| Kitchen-wing north wall thinner (~5 1/2", 46 px) than the main block | mixed wall thickness | 1 | b | `walls from rooms` has one exterior thickness per ring: drawn 6 1/2"; the 1" difference is lost |
| Interior walls of four thicknesses: single-board partitions drawn as one ~1" line; stair-hall walls ~3"; old exterior wall between wing and main block 6 1/2"; double partition Boys'/Company ~10" | interior walls | 19 pairs | a | `partition mm(1)` default + `between A and B thickness` per pair |
| Utility, Dining, Kitchen, Bath, Back Porch, Company Room, Closet, Clo., Parent's Bedroom, 2 closets, Parlor | rooms (rectangular) | 12 | a | rooms on scaled centrelines |
| Boys' Room (closet bites its corner), Stair Hall (Clo. bites its side) | rooms (non-rectangular) | 2 | a | rectilinear `room polygon` |
| Dining / Kitchen / Back Porch open to one another (no wall on the sheet) | interior walls | 2 | a | `open between … width` = the full clear between the meeting walls (2800 / 1200 mm); a wider value is E_WALL_BETWEEN_WIDTH |
| Hinged doors (exterior 3, interior 11), where measured | doors (hinged) | 13 | a | `door on room.edge` / `door between`; one by point (`door at (x,y) … wall partition`) because the rooms share 3 runs |
| Back-porch east door | doors (hinged) | 1 | b | refused by `E_OPENING_NIB` (scaled jamb 93.5 mm from the bath partition face); moved 7 mm south |
| Pair of leaves on the Boys' closet | doors (other kinds) | 1 | a | `door double` |
| Screen doors hung on the same openings as the front, back-porch and utility doors (second leaf swinging the other way) | doors (other kinds) | 3 | c | one door per opening; recorded in `notes` |
| Windows (exterior), incl. ganged triples on the dining and kitchen north wall | windows | 18 | a | `window on room.edge at … from start` |
| Interior windows Utility→Dining and Utility→Boys' Room (old exterior windows left when the porch was enclosed) | windows | 2 | c | a window cannot stand on a wall derived by `walls from rooms` (`window` has no `between`; `on <wall>` is never allowed on derived walls); left out |
| Open shutters drawn outside windows | other (shutters) | ~8 | c | no shutter form; left out |
| Back-to-back fireplaces with a masonry chimney core between the closets | fireplaces / hearths / chimneys | 2 + core | b | two `furniture fireplace` (rotate 180 / 0) + core as `column` AND `void` (the core is not a room; an uncovered hole is E_ROOMS_NOT_TILING) |
| Wood stove on a tiled hearth (dining) + its chimney stack outside the north wall | fireplaces / hearths / chimneys | 1 + 1 | b | `fireplace` symbol labelled "Stove, hearth"; stack as `column`; no stove-on-hearth symbol, the tile hearth hatch is lost |
| Stair (enters south, rises north under the Clo.; upper flight dashed) | stairs | 1 | b | `stair … dir up`; the dashed overhead flight and the cut line are not drawn |
| Kitchen counter run, double sink, 20x29" unit (unlabelled), bath tub, WC, lavatory | kitchen and bath fixtures | 7 | a | `counter`, `kitchen_sink`, `bathtub`, `wc`, `basin` at scaled positions with `rotate` |
| Free-standing pantry with bifold doors (dining/kitchen), dining counter with shelf over, corner cupboard (Boys'), two walk-in closets + Clo. | built-ins | 3 + 3 | b | `pantry`, `counter`, `wardrobe` labelled; the bifold doors and the dashed shelf over the counter are lost; closets as rooms (a) |
| Front porch on four posts, open, roofed | porches / verandas / open roofed space | 1 | b | `outdoor deck` + 4 `column`; no roofed-outdoor-room form; the screen/rail lines on its edges are lost |
| Steps to grade (front, north-west, east) | outdoor ground | 3 | b | `outdoor paving`; treads not drawn |
| Porch posts | columns / posts | 4 | a | `column` |
| Cistern (separate structure, NE) on an irregular stone base | separate buildings | 1 | b | `outdoor water polygon` labelled; base outline and lid not drawn |
| Eaves (dashed), incl. the porch roof | other (roof outline) | 1 | a | `roof polygon` |
| Post-and-wire fence running off the sheet to the east; a triangular symbol east of the bedroom (unlabelled) | other (fence, symbol) | 2 | c | partial: left out for time (a `fence post { … }` could carry the line); the symbol is not explained on the sheet |
| Floor-board hatching (some rooms) | other (floor hatch) | 1 | c | left out; `floor timber` exists but the sheet's per-room board direction carries no meaning the language records |
| Dimensions | dimensions | 0 | a | none printed; `dims auto overall` |
| Room names, title, delineators | annotations | 15 | a | labels, `title`, `notes` |
| Title block, 1/4" = 1'-0", scale bar, north arrow | sheet | 1 | b | `paper A2 portrait` + `scale 1:48`: the HABS 24x18 in sheet is not an A size; A2 landscape at 1:48 overflowed (W_DRAWING_OVERFLOW, 3698 mm), so portrait |

## Areas (printed clear size vs `describe` net_area_m2)

| Room | Printed | Printed m² | ArchLang net m² | Δ % | Reason |
|---|---|---|---|---|---|
| all 14 rooms | not printed (no dimensions, no room sizes on the sheet) | — | 151.12 total (Stair Hall 23.43, Company 19.35, Bedroom 19.27, Boys' 17.47, Parlor 16.56, Dining 14.88, Utility 13.55, Kitchen 10.50, Back Porch 6.65, Bath 4.61, Closet 1.97, Clo. 0.76, closets 1.10 / 1.02) | — | sizes scaled from the scale bar only |

## Diagnostics

Rejections that forced a geometry change:
- E_OPENING_NIB, 1: back-porch east door moved 7 mm south (scaled jamb 93.5 mm from the bath partition face; 100 mm needed).
- E_ROOMS_NOT_TILING, 1: no geometry moved; the chimney core between the closets had to be covered by a `void` (it is solid masonry, not a floor hole).
- E_OPENING_HOST_AMBIGUOUS, 1: no geometry moved; the Clo. door is hosted by point (`door at (x,y) … wall partition`).

| Code | n | Reading | Note |
|---|---|---|---|
| E_ROOMS_OVERLAP | 1 | real error (author) | rooms written as origin + rounded size overlapped by 1 mm; rewritten as `S(a, b) = mm(b) - mm(a)` between scaled positions, and the Boys' Room as a polygon round its closet. |
| E_WALL_BETWEEN_WIDTH | 1 | real error (author) | full-clear open width computed with the wrong exterior half-thickness (2.75 in, not 3.25). |
| W_FIXTURE_BACK_TO_ROOM | 6 | real error (author) | fixtures written `at` without `rotate`; turned to their walls. |
| W_FURNITURE_WALL_COLLISION | 3 | real error (author) | scaled fixture edges 32-38 mm inside a wall face; pulled back to the face. |
| W_FURNITURE_OVERLAP | 1 | real error (author) | sink written on top of the counter; the run split counter / sink / counter. |
| W_DOOR_CLEARANCE | 4 | rule too strict for a real building | closet doors 18", 19", 22" and a 27" pair (343 mm leaves) are normal for closets nobody walks through. |
| W_DOOR_CLEARANCE | 1 | real error (building) | the bath door scales 23" (584 mm), under any modern passage minimum. |
| W_PATH_TOO_NARROW | 4 | rule too strict for a real building | the same four closet doors (283-499 mm clear) as bottlenecks to closets. |
| W_PATH_TOO_NARROW | 1 | real error (building) | the 23" bath door, 524 mm clear. |
| W_ROOM_MISSING_DEFINING | 3 | rule too strict for a real building | Dining (no table), Boys' Room and Parent's Bedroom (no bed): HABS draws built-ins only and the brief forbids furnishing. |
| W_ROOM_MISSING_DEFINING | 1 | undecidable | Kitchen "has no stove": the unlabelled 20x29" unit beside the sink counter may be a range or a refrigerator; the sheet does not say. |
| W_DOORWAY_BLOCKED | 1 | rule too strict for a real building | the free-standing pantry leaves 1156 mm of the open dining/kitchen boundary (needs 1200); a 45" walkway in an open room is normal. The boundary line is the author's (no wall). |
| W_FIXTURE_BACK_TO_ROOM | 1 | rule too strict for a real building | the pantry stands end-on to the north wall with its bifold doors on its west side, as drawn. |
| W_OPENING_OVERLAP | 1 | undecidable | two utility windows share a post the sheet draws ~3" (82 mm as scaled) against the rule's 100 mm mullion; within the +-2 in scaling error. |

Final `validate --strict`: not ok, 17 warnings.

## Notes

- No dimensions on the sheet: the whole fixture is scaled from the scale bar. For the benchmark, every position is "scaled" and carries about +-2 in; no Δ % is possible.
- The language says the open plan (dining / kitchen / back porch) well: `open between` at exactly the clear width leaves no wall stub.
- Interior windows (a porch enclosed around old exterior windows) are a real gap: a window cannot stand on a derived partition.
- A chimney core between two closets is not a room, and `walls from rooms` demands it be a `void` (a floor hole); it also rings it as exterior wall.
- The language cannot give a non-ISO sheet (HABS 24x18 in); A2 portrait at the printed 1:48 was the nearest fit.
- Over the time box: scale-only sheets cost about 1.5x a dimensioned sheet because each opening must be located by pixel profile.
