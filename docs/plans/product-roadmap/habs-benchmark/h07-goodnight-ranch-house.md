# h07 · Charles Goodnight Ranch House, Goodnight, Armstrong County, TX

- HABS survey: TX-3529 per Commons/LOC; the sheet's title block prints "SURVEY NO. TX-3527" (LOC item tx1056), sheet 2 of 9, "First Floor Plan"
- Commons: https://commons.wikimedia.org/wiki/File:First_Floor_Plan_-_Charles_Goodnight_Ranch_House,_Goodnight,_Armstrong_County,_TX_HABS_TX-3529_(sheet_2_of_9).tif
- LOC: https://www.loc.gov/pictures/item/tx1056.sheet.00002a
- Rights seen: Commons licence "Public domain", template PD-USGov-NPS
- Building: ranch house (no date printed on this sheet); first floor of a 2-storey house (stairs "UP" inside and outside); wood frame ("exterior: wooden siding", "interior: gypsum board"); Texas Panhandle. Three porches and a patio.
- Drawing: CAD, 1/4" = 1'-0" (metric 1:48) with scale bars; dimensioned by overall chains on all four sides (to porch and wing extremities) plus room-size labels; no interior dimension chains, so every interior wall, door and window position is SCALED (src image 3840 px, ~26.7 px/ft, so +-2-3"). Drawn by Matthew Brinkman and William Harkness (Texas Tech, 2002-2003).
- Fixture: `h07-goodnight-ranch-house.arch` · author time ~55 min (over the box; geometry is scaled) · compile rounds 3 (2 with errors) · strict-validate rounds 2

## Elements

| Element on the sheet | Class | n | Tier | How written / why not |
|---|---|---|---|---|
| Exterior frame walls (7": 14'-10 1/4" out minus 13'-8" clear, master bedroom) | exterior walls | 1 ring | a | `walls from rooms exterior 178 …` |
| Interior partitions (~5", scaled) | interior walls | ~14 | a | `partition 127` |
| Two wall thicknesses (exterior 7", partitions ~5") | mixed wall thickness | 2 | a | the two thicknesses of `walls from rooms` |
| Canted dining-room bay (two 45° sides + front) | non-orthogonal or curved walls | 3 | b | a dining polygon with the bay is refused (`E_ROOM_NOT_RECTANGLE`); bay walls written by hand as an `exterior` polyline, its floor (~2.95 m²) belongs to no room |
| 45° corner walls of the parlor/master-bedroom/dining fireplace; patio's canted east end; bath linen-closet diagonal | non-orthogonal or curved walls | 3 | c | written square: rooms meet at a right-angled corner; diagonals not drawn |
| Parlor, Master Bedroom, Stair Hall, Office, Closet (former outer office), Hallway 1, Bath, Den, Kitchen, unlabelled closet off the master bedroom | rooms (rectangular) | 10 | b | rooms on scaled centrelines; Stair Hall absorbs the under-stair closet and passage (x 18.6–23.65 ft), Hallway 1 written as a plain rectangle open to the Den |
| Dining Room with canted bay | rooms (non-rectangular) | 1 | b | rectangle; bay floor lost (see above) |
| Hinged doors, leaf + arc drawn | doors (hinged) | 8 | a | `door between … at … from start/<room>.<edge>` and `door on <room>.<edge>` |
| Hinged doors hard against a meeting wall: master-bedroom east, hallway–bath, kitchen–patio | doors (hinged) | 3 | b | refused by `E_OPENING_NIB`; moved 59, 83 and 72 mm (Diagnostics) |
| Pair of small leaves, stair hall to dining (scaled 2'-2" overall) | doors (other kinds) | 1 | a | `door double` |
| Leaf-less openings (bedroom–dining, parlor–stair hall, den–kitchen, hallway–den) | cased openings | 4 | a | `opening between …`; hallway–den as `open between` (no wall) |
| Leaf-less opening dining–hallway | cased openings | 1 | b | refused by `E_OPENING_NIB`; moved 42 mm south (Diagnostics) |
| Windows (single sash between trim blocks) | windows | 13 | a | `window on <room>.<edge> at … from start`; bay window `window at (x,y)` on the hand wall |
| Dining-room bay | bay or oriel windows | 1 | b | see canted walls; the bay is not part of the room |
| Diagonal corner fireplace (parlor side, hatched firebox) | fireplaces / hearths / chimneys | 1 | b | `fireplace in parlor anchor bottom-right flush`: axis-aligned (rotate takes 0/90/180/270 only) |
| Den fireplace/chimney block on the den–kitchen partition (stepped) | fireplaces / hearths / chimneys | 1 | b | `fireplace against den.right`, sized; stepped outline lost |
| Stair-hall stair (lower flight west, winders at the turn, upper flight north) | stairs | 1 | b | turning `stair { flight landing … winders 3 flight }`; winder count and entry end read from the drawing, not printed |
| Outside stair east of the closet, rising north from the patio | stairs | 1 | a | `stair … dir up` |
| Enclosed flight under it (box x 52–63 ft, break line, arrow west) | stairs | 1 | c | purpose not printed (cellar?); box and flight left out, so no walls there |
| Kitchen L counter (with 45° corner) | kitchen and bath fixtures | 2 | b | two `counter against kitchen.top/right`; diagonal corner and inner line lost |
| Bath: 2 oval basins in a counter, oval tub, WC | kitchen and bath fixtures | 4 | b | `basin` x2, `bathtub at … rotate 90` (oval drawn as a rectangle), `wc`; the basin counter is not written |
| Bath: unlabelled compartment at the south end; diagonal linen closet | built-ins | 2 | c | not printed what they are; left out |
| Den built-in cabinet beside the fireplace; closet shelf lines | built-ins | 3 | c | left out (time; function not printed) |
| West L-shaped porch, north porch, kitchen porch | porches / verandas / open roofed space | 3 | b | `outdoor deck` (polygon for the L), labelled; no roof, railing or "open roofed" form |
| Patio; steps to grade (west, south-west, north porch, kitchen porch, patio) | outdoor ground | 6 | b | `outdoor paving` labelled "Patio"/"Steps"; tread lines and "UP" arrows not drawn |
| Porch posts (square, ~20) | columns / posts | ~20 | c | expressible as `column`, left out for time (partial) |
| Unlabelled rectangle-in-rectangle south of the den (cistern / cellar door?) | other (unidentified outdoor object) | 1 | c | not printed what it is |
| Overall chains (N 6 + overall, S 8 + 2 overall, W 5 + overall, E 6 + overall) | dimensions | 30 | b | `dims auto overall` prints mm; the sheet's chains reach porch edges and wing ends that the auto chain measures differently |
| Room names with "W x D" size labels; materials list | annotations | 12 | b | names as `label`; the printed sizes are dropped (a size string would print on the plan as a label); materials in `notes` |
| Title block, north arrow (pointing left), section marks A and B, scale bars | sheet | 4 | b | `title`, `north left`, `section A … look west`, `section B … look north`; auto scale picks 1:100 on A2, not 1:48 |

## Areas

| Room | Printed | Printed m² | ArchLang net m² | Δ % | Reason |
|---|---|---|---|---|---|
| Parlor | 14'-1" x 17'-0" (label; 14'-1" is N-S here) | 22.24 | 22.33 | +0.4 | scaled walls |
| Master Bedroom | 13'-8" x 20'-2" (label) | 25.61 | 26.02 | +1.6 | scaled walls |
| Stair Hall | 10'-0" x 11'-7" (label) | 10.76 | 15.15 | +40.8 | written room includes the under-stair closet and the passage to the dining room (one rectangle) |
| Dining Room | 13'-7" x 16'-2" (label, incl. bay) | 20.40 | 16.00 | -21.6 | bay floor left out (`E_ROOM_NOT_RECTANGLE`) |
| Office | 14'-1" x 17'-2" (label) | 22.46 | 22.43 | -0.1 | |
| Bath | 7'-1" x 18'-1" (label) | 11.90 | 13.10 | +10.1 | drawn bath scales ~7'-6" clear between the wall lines; the label likely measures to the inner furring line |
| Den | 14'-5" x 17'-0" (label) | 22.77 | 21.46 | -5.7 | drawn den scales ~14'-0" N-S |
| Kitchen | 12'-2" x 13'-10" (label) | 15.64 | 15.36 | -1.8 | scaled walls |
| Closet (master bedroom), Closet (former outer office), Hallway 1 | not printed | | | | |

## Diagnostics

Rejections that forced a geometry change:
- `E_ROOM_NOT_RECTANGLE` x1 ("`walls from rooms` derives walls from rectangular or rectilinear rooms only: "dining" is a polygon room with an edge that is neither horizontal nor vertical"): dining written as a 14.2 x 13.0 ft rectangle; the canted bay (~2.95 m²) is out of the room, its walls hand-written; a 12'-10" minus 192 mm opening is cut in the derived wall across the bay mouth, which the building does not have (192 mm also forced by `E_OPENING_NIB`, jamb 4.8 mm from the bay wall face).
- `E_OPENING_NIB` x4 (all "is refused, not moved"): master-bedroom east door moved 59 mm north (jamb 41.5 mm from the office/porch wall face); dining–hallway opening moved 42 mm south (58.5 mm); hallway–bath door moved 83 mm east (17 mm); kitchen–patio door moved 72 mm east (28.5 mm). On the sheet all four jambs sit right at the meeting wall.

| Code | n | Reading | Note |
|---|---|---|---|
| E_WALL_BETWEEN_NOT_ADJACENT | 3 | real error (author) | `size F(4.4)` rounded separately from `at F(19.25)` left a 1 mm gap ("share no edge"); rooms rewritten corner-to-corner as `F(x2) - F(x1)` |
| E_OPENING_DATUM | 2 | real error (author) | "`mb.top` meets the shared edge … at neither of its ends"; rewritten `from start` |
| W_FOOTPRINT_TRANSPOSED | 1 | real error (author) | "symbol is 640 mm along its back and 1676 mm deep"; added `rotate 90` |
| W_FIXTURE_FLOATING | 1 | rule too strict for a real building | "Fixture "bathtub" is not against a wall": the sheet draws a free-standing oval tub ~2 ft off the east wall |
| W_DOOR_CLEARANCE | 1 | undecidable | "leaves are each 336 mm wide": the pair is scaled at 2'-2" overall; the sheet does not say whether it is a passage door or a pass-through |
| W_PATH_TOO_NARROW | 2 | real error (building) | bath door "672 mm clear" (scaled 2'-4") and den–kitchen opening "640 mm" (scaled 2'-1"): the drawing does show these narrow openings, but both widths are scaled, not printed |
| W_HABITABLE_NO_WINDOW | 1 | rule too strict for a real building | "Dining Room … has no window": its window is in the bay, which the language could not keep in the room |
| W_FLOOR_UNASSIGNED | 1 | rule too strict for a real building | "2.95 m² of walled floor, behind the walls of "Dining Room", is in no room": the bay floor, same cause |
| W_ROOM_MISSING_DEFINING | 1 | undecidable | "Kitchen … has no kitchen sink and no stove": the sheet draws counters only, no sink or range symbol |

Final `validate --strict`: not ok, 7 warnings.

## Notes

- The sheet gives only overall chains and room-size labels; the interior was scaled. The labels are not consistently W x D (Parlor 14'-1" x 17'-0" is N-S x E-W; Master Bedroom 13'-8" x 20'-2" is E-W x N-S).
- The single biggest loss is the canted bay: one non-orthogonal edge removes the room from `walls from rooms`, and the follow-on warnings (no window, unassigned floor) are consequences of that, not of the building.
- `E_OPENING_NIB` refused 4 of 17 openings that the building has hard against a meeting wall (doors in a corner are common in this house).
- Partial: ~20 porch posts, the enclosed flight under the outside stair, bath compartment and linen closet, den cabinet left out.
- Paper: the HABS sheet is 1:48 on a 24x36-ish sheet; auto-fit chose 1:100 on A2.
