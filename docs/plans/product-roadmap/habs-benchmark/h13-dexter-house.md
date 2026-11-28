# h13 · David Dexter House, Claremont, Sullivan County, NH

- HABS survey: NH-195 (survey number per the LOC record on Commons; LOC call number NH,10-CLAR,1-, item 28 "First floor plan"; LOC item nh0123); the image is a photograph of the measured drawing, the title block is not in the frame (delineator T. West per LOC/Commons credits)
- Commons: https://commons.wikimedia.org/wiki/File:First_floor_plan_-_David_Dexter_House,_Claremont,_Sullivan_County,_NH_HABS_NH,10-CLAR,1-28.tif
- LOC: https://www.loc.gov/pictures/item/nh0123.photos.104396p
- Rights seen: Commons licence "Public domain", template PD-USGov-NPS
- Building: two-storey house (stair "UP", cellar stair "DOWN"); date not printed on this sheet; timber frame (walls ~6 1/2", partitions ~6", scaled); two chimneys with back-to-back fireplaces, six rooms, closets, cupboards; New Hampshire.
- Drawing: hand-lettered ink, "SCALE 3/8" = 1'-0"" (1:32); dimensioned by the two overall sizes only (45'-3 3/4" x 36'-6 3/4") plus the note "KITCHEN HEARTH STONE 110" x 40""; no scale bar, no north arrow. Only the 3840 px Commons rendering was used: all inner sizes are SCALED at 5.68 px per inch (the two overall sizes give 5.683 and 5.675 px/in, so the photo is not visibly distorted), about +/- 1".
- Fixture: `h13-dexter-house.arch` · author time ~45 min · compile rounds 2 (0 errors) · strict-validate rounds 2

## Elements

| Element on the sheet | Class | n | Tier | How written / why not |
|---|---|---|---|---|
| Exterior frame walls, ~6 1/2" (scaled) | exterior walls | 4 | a | one typed closed `wall exterior` ring on centrelines, outer size = the printed 45'-3 3/4" x 36'-6 3/4" |
| Partitions ~6" (scaled); 4" wall east of the chimney; single-line board walls of the cupboards | mixed wall thickness | 10 | a | typed `wall partition` runs at 152 / 102 / 38 mm |
| Rooms 1-6, two closets, two cupboards, the side-entry lobby (no name printed) | rooms (rectangular) | 11 | a | 4-point `room polygon`s labelled as printed; closets and cupboards `uses storage` (their printed names) |
| Hinged doors with swing arcs (incl. 4'-0" front door and two outward-swinging north doors) | doors (hinged) | 17 | b | `door at (x,y) … swing …`; widths scaled; hinge side transcribed only for the east door (flagged by lint), the others take the default hinge |
| 12/12 sash windows with shutter pockets ("SOLID INDIAN SHUTTERS", "RECESSED INDIAN SHUTTERS") | windows | 14 | b | `window at (x,y)`; the dashed shutter pockets in the wall are not drawable (kept in `notes`) |
| West chimney mass between the closets, firebox to room 3; east L-shaped chimney mass with fireboxes to rooms 6 and 1 | fireplaces / hearths / chimneys | 2 masses, 3 fireboxes | b | masses as `column`s (one rectangle, one L from two), fireboxes as `furniture fireplace` in front of the wall, not cut into the mass |
| Kitchen hearth stone 110" x 40" (printed) in room 6 | fireplaces / hearths / chimneys | 1 | b | `furniture fireplace … size 110in x 40in`: a flush floor slab becomes an obstacle (see W_SWING_OBSTRUCTED) |
| Rectangle in room 4 in front of the west chimney (a hearth stone with no firebox shown) | other (hearth stone) | 1 | c | no flush-slab form; left out |
| Straight stair, 14 risers, "UP" north | stairs | 1 | a | `stair … dir up` |
| Cellar stair "DOWN" under the main stair and its door from room 5 | stairs | 1 | c | partial: its enclosure and door swing are not legible on the photo; left out |
| Cupboard beside the west chimney (inside the west closet) | built-ins | 1 | a | `furniture pantry` sized to the drawn box |
| Two cupboards beside the east chimney with their own doors | built-ins | 2 | a | small rooms `uses storage` with doors |
| Small box with a narrow door between the two north doors of room 6 | built-ins | 1 | c | illegible on the photo; left out |
| Overall dimensions, ft-in | dimensions | 2 | a | typed `dim … text "45'-3 3/4\""` |
| Room names, closet/cupboard names, general notes, shutter leader | annotations | 6 notes | b | `label`s and `notes`; the leader arrow "RECESSED INDIAN SHUTTERS" is not drawable |
| Scale note 3/8" = 1'-0"; no north arrow on the sheet | sheet | 1 | b | `paper A1 landscape`, `scale 1:32`; the compiler draws a north arrow (up) although no `north` was written, and there is no way to say "north not shown" short of `north up hidden`, which would assert a direction |

## Areas (printed clear size vs `describe` net_area_m2)

| Room | Printed | Printed m² | ArchLang net m² | Δ % | Reason |
|---|---|---|---|---|---|
| Room 1-6, closets, cupboards, lobby | not printed | — | 23.63 / 20.23 / 26.38 / 23.10 / 12.18 / 19.65; 2.29, 1.77; 0.82, 0.61; 3.34 | — | only the overall size is printed; whole floor inside the ring matches 45'-3 3/4" x 36'-6 3/4" by construction |

## Diagnostics

Rejections that forced a geometry change: none.

| Code | n | Reading | Note |
|---|---|---|---|
| W_SCALE_OVERFLOW | 1 | real error (author) | round 1 `paper A2` at the printed 1:32: "does not fit A2 landscape at 1:32 — the building measures 13811×11144 mm"; now `paper A1` |
| W_TITLE_OVERFLOW | 1 | real error (author) | "DRAWING NO. value is 26 characters"; shortened |
| W_LEAF_ACROSS_DOORWAY | 1 | real error (author) | "the open leaf of the door from outside parks 110 mm in front of the door to Room 6": the sheet hinges the east door at its south jamb; `hinge near end` added |
| W_DOOR_CLEARANCE | 8 | real error (building) | "Door is 648 mm … 686 mm wide (under the 700 mm minimum)": the room, closet and cupboard doors scale 25 1/2"-27" between jambs; scaled, +/- 1" |
| W_PATH_TOO_NARROW | 4 | real error (building) | "squeezes to 588 … 677 mm": the same narrow doors on the routes to rooms 4, 3 and the closets |
| W_PATH_TOO_NARROW (cupboard) | 1 | rule too strict for a real building | "to "Cup board" squeezes to 400 mm and stops there": the 110" x 40" hearth stone, written as furniture, stands in front of the cupboard door; on the building it is a flush floor slab |
| W_SWING_OBSTRUCTED | 1 | rule too strict for a real building | "Hearth stone 110x40 is 333 mm from the hinge": a door swings over a flush hearth stone; the obstacle exists only because the slab is written as a fireplace |
| W_DOORWAY_BLOCKED | 1 | rule too strict for a real building | same door and same hearth stone, "leaves 0 mm" |
| W_OPENING_AT_JUNCTION | 2 | rule too strict for a real building | cupboard doors "54 mm" / "80 mm" from the wall face: on the sheet each cupboard door fills the cupboard front from side to side |
| W_FLOOR_UNASSIGNED | 1 | rule too strict for a real building | "1.46 m² of walled floor next to Closet and Closet is in no room": that floor is the west chimney mass, written as a `column` |
| W_ROOM_TOO_SMALL | 1 | rule too strict for a real building | "only 3.89 m² (under 4 m²)": the unnamed side-entry lobby between the east door, room 6 and room 1 |
| W_LEAF_TOO_WIDE | 1 | undecidable | "one hinged leaf 1229 mm wide … at most 1219 mm (10 mm over)": the front door leaf scales 48.4" against a 48" limit, inside the +/- 1" reading error |

Final `validate --strict`: not ok, 20 warnings.

## Notes

- With only overall sizes printed, every interior position is scaled; the record cannot separate a drafting error from a building fact below about 1".
- 13 of 20 final warnings are door/path width rules firing on 25-27" doors of an old New England house: real, by the rules' own terms.
- A flush hearth stone has no form: as furniture it blocks doors (3 warnings); as nothing it is lost.
- Partial: the cellar stair (DOWN), its door, and a small box between the north doors are left out (illegible on the photograph).
- The compiler draws a north arrow by default on a `paper` sheet even when the source has no `north`.
