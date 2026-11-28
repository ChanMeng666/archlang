# h22 · Hawaiian Pineapple Company (HAPCO) Ltd. House, Lanai City, Maui County, HI

- HABS survey: HI-547 (title block "SURVEY NO. HI-547"; LOC item hi0934), sheet 2 of 3, "Floor Plan" (with Cross Section 'B' and Longitudinal Section 'A', not written)
- Commons: https://commons.wikimedia.org/wiki/File:Floor_Plan_and_Sections_-_Hawaiian_Pineapple_Company_(HAPCO)_Ltd._House,_644_Lanai_Avenue,_Lanai_City,_Maui_County,_HI_HABS_HI-547_(sheet_2_of_3).png
- LOC: https://www.loc.gov/pictures/item/hi0934.sheet.00002a
- Rights seen: Commons licence "Public domain", template PD-USGov-NPS
- Building: plantation-camp house, built 1924, demolished 2011 (Commons notes); 1 storey raised on posts over grade, with an attached concrete-floored garage at grade; single-wall wood construction ("1" x 11 5/8" WD. BOARDS", corrugated metal roof, per the sections); Lanai, Hawaii.
- Drawing: ink, 3/8" = 1'-0" with a feet scale bar; dimensioned by overall chains only (N 36'-6 1/2"; S 5'-0 3/4" + 21'-5 3/4" + 10'-0"; W 8'-3 1/2" + 4'-9 1/2" + 5'-3" = 18'-4"; E 18'-4"); rooms numbered 100–106 with floor finish, NO room sizes; no north arrow. Interior positions SCALED from the full-resolution scan (111.5 px/ft, about +-1"). Drawn by Minatoishi Palumbo Architects, Inc.
- Fixture: `h22-hapco-house.arch` · author time ~40 min · compile rounds 4 (2 with errors) · strict-validate rounds 3

## Elements

| Element on the sheet | Class | n | Tier | How written / why not |
|---|---|---|---|---|
| Single-board exterior walls (1" boards, battens outside) | exterior walls | 1 ring | b | `walls from rooms exterior 25`; the battens/girts drawn as small blocks along the walls are not drawn |
| Single-board partitions | interior walls | ~8 | a | `partition 25` |
| Bedrooms 103, 104 (104 with a north bump-out under "SLOPE AT CEILING"), closet, bathroom 105, hot water closet, kitchen 102, living room 101, garage 106 | rooms (rectangular) | 7 | a | rooms on wall lines (single-board walls: line = face) |
| Bedroom 104 with its north bay | rooms (non-rectangular) | 1 | a | rectilinear `room polygon` |
| Living room 101 and kitchen 102 with no wall between | other (open-plan room pair) | 1 | b | two rooms `open between`; the boundary (x = 15'-1.9", closet's west wall line) is the author's, not printed |
| Hinged doors (leaf + arc) | doors (hinged) | 2 | a | `door between …` / `door on <room>.<edge>` |
| Doors hard against a meeting wall: lanai–living, 104–living, 104–bath, kitchen–bath | doors (hinged) | 4 | b | refused by `E_OPENING_NIB`; moved 90, 96, 49 and 62 mm (Diagnostics) |
| Screen door (second leaf swinging out onto the lanai at the living-room door) | doors (other kinds) | 1 | c | one opening carries one leaf; the outward screen leaf is not drawn |
| Hot water closet, open front (no leaf drawn); garage front open to the dirt roadway | cased openings | 2 | b | `opening`; both refused by `E_OPENING_NIB` and narrowed 60 and 42 mm (Diagnostics) |
| Bedroom 103 north window | windows | 1 | b | refused by `E_OPENING_NIB`; moved 66 mm west (Diagnostics) |
| Windows (single sash between jamb blocks) | windows | 8 | a | `window on <room>.<edge> …` and one `window at (x,y)` (bedroom 104's main north wall, which `br104.top` does not name: the bay run is its outermost top) |
| Lanai 100 (wood deck under the roof, rail W and S, corner posts) | porches / verandas / open roofed space | 1 | b | `outdoor deck` labelled "100 Lanai": written as a `room` it left the whole house unreachable (see Diagnostics); no room number/area in `rooms[]`, rail not drawn |
| Steps down from the lanai to grade ("DOWN"); concrete walk | outdoor ground | 2 | b | `outdoor paving` "Steps (down)" / "Concrete walk"; treads and arrow not drawn |
| "GRASS AREA", "DIRT ROADWAY" | outdoor ground | 2 | c | unbounded on the sheet; left as nothing (no label without an area) |
| Lanai posts, garage corner posts (crossed boxes) | columns / posts | 5 | a | `column` |
| Bath: WC, vanity with oval basin; bedroom 103 wall basin; kitchen L counter with sink | kitchen and bath fixtures | 6 | b | `wc`, `basin` (twice: the vanity unit at its cabinet size, review round 1; first written `vanity`, the dressing table), two-plus-one `counter` pieces and `kitchen_sink`; the L's 45° corner and the dashed upper cabinets are lost |
| Dashed shelf/cabinet outlines (bedroom 103 basin surround, bedroom 104 NE, closet shelf, garage north) | built-ins | 4 | c | dashed = overhead; no form |
| Exterior cabinet box on the garage's east wall ("EXTERIOR CABINET" in Section A) | built-ins | 1 | c | left out (outside the wall line; depth only scalable) |
| "SLOPE AT CEILING" hatching (bedroom 104 bay, living/lanai) | other (ceiling slope hatch) | 3 | c | no ceiling form; `height` draws nothing |
| Overall chains (4 sides) | dimensions | 9 | b | `dims auto overall` prints mm |
| Room numbers + names + floor finish ("WOOD FLOOR", "CONCRETE", "WOOD DECK") | annotations | 8 | b | "103 Bedroom" etc. as `label`; finish only as `floor deck/concrete` on two (a hatch); the finish words are not printed |
| Title block, section marks A and B, scale bar | sheet | 3 | b | `title`, `section A … look north`, `section B … look east`; auto scale 1:50 on A3, not 3/8" = 1'-0"; no north arrow on the sheet |

## Areas

| Room | Printed | Printed m² | ArchLang net m² | Δ % | Reason |
|---|---|---|---|---|---|
| 106 Garage | 10'-0" x 18'-4" (S and E chains) | 17.03 | 16.82 | -1.2 | rooms on the wall lines, half a 25 mm wall off each side |
| 101 Living Room + 102 Kitchen | 21'-5 3/4" x 10'-0 1/2" (S chain; 18'-4" - 8'-3 1/2") | 20.04 | 19.72 | -1.6 | same; written as two rooms, 9.27 + 10.45 |
| 100 Lanai | 5'-0 3/4" x 10'-0 1/2" (chains) | 4.72 | — | | written as `outdoor deck`, not a room (no `net_area_m2`) |
| 103 Bedroom, 104 Bedroom, 105 Bathroom, Closet, Hot water closet | not printed | | | | |

## Diagnostics

Rejections that forced a geometry change (all `E_OPENING_NIB`, "is refused, not moved"; the sheet puts these jambs hard against the meeting wall):
- living-room door from the lanai moved 90 mm south (jamb 10 mm from bedroom 103's wall face; needs 100 mm);
- bedroom 104 door to the living room moved 96 mm east (4 mm from the 103/104 partition);
- bedroom 104 door to the bathroom moved 49 mm north (51.5 mm from the closet partition);
- bathroom door from the kitchen moved 62 mm east (38 mm from the closet/bath partition);
- bedroom 103 north window moved 66 mm west (34.5 mm from the hot water closet wall);
- hot water closet opening narrowed 60 mm (70 mm each side between its two short returns);
- garage front opening narrowed 42 mm (79 mm to the corner wall face; the sheet has a post there).

| Code | n | Reading | Note |
|---|---|---|---|
| E_OPENING_NIB (window "runs past the end of the wall") | 2 | real error (author) | `on br104.top` named the bay's run, not the main north wall: rewritten `window at (x,y)`; a living-room window crossed my own living/kitchen boundary: boundary moved |
| W_ROOM_UNREACHABLE | 7 | real error (author) | "Room "101 Living Room" can't be reached from the entrance": I wrote the open lanai as a `room` with `except lanai`, so nothing led in; rewritten as `outdoor deck` |
| W_ROOM_TOO_SMALL | 1 | real error (author) | "Kitchen is only 3.68 m²": my first living/kitchen boundary (x 22'-7") made it; moved to the closet's wall line |
| W_FURNITURE_OVERLAP | 1 | real error (author) | "kitchen_sink overlaps counter": the counter run is now split round the sink |
| W_SWING_ROOM_NOT_ADJACENT | 1 | real error (author) | "swings into "living", which does not border its wall": swing renamed after the boundary moved |
| W_SWING_OBSTRUCTED | 1 | real error (building) | "the hinges are 1607 mm apart where the two leaves need 1723 mm (116 mm short)": the two bathroom doors both swing into the 7'-3" bath and the sheet draws both leaves stopped at about 45° |
| W_WET_ROOM_DOOR | 1 | real error (building) | "105 Bathroom opens straight into 102 Kitchen": the bath door opens off the open living/kitchen space with no lobby, as drawn (the living/kitchen split is the author's, but either side is a habitable room) |
| W_PATH_TOO_NARROW | 1 | rule too strict for a real building | "squeezes to 635 mm … the opening from outside into "Hot water closet"": a service closet for the water heater, scaled 2'-3 1/2" wide (60 mm more lost to `E_OPENING_NIB`) |
| W_FIXTURE_BACK_TO_ROOM | 1 | rule too strict for a real building | "counter has its back to the room — the wall it stands against is on its right side": the return leg of the drawn L counter, its end butting the garage wall |
| W_ROOM_MISSING_DEFINING | 1 | rule too strict for a real building | ""103 Bedroom" is furnished (basin) but has no bed": HABS draws built-ins only, never a bed |
| W_ROOM_MISSING_DEFINING | 2 | undecidable | bathroom "has no bathtub or shower", kitchen "has no stove": none is drawn on the sheet; whether the house had them is not printed |

Final `validate --strict`: not ok, 7 warnings.

## Notes

- Single-wall (1") construction needs `exterior 25`; the language accepts it. The opening rule's 100 mm minimum is then the binding constraint: 7 of 17 openings (4 doors, 2 openings, 1 window; Diagnostics) sit closer than that to a meeting wall on the sheet and were refused.
- An open roofed deck numbered as a room (100 Lanai) has no faithful form: as a `room` it needs walls (or `except`, which cut off the access graph), as `outdoor deck` it loses its room number and area.
- Open-plan pairs (101/102) force an undrawn boundary whose position decides which room a window, door or warning belongs to (it moved `W_ROOM_TOO_SMALL` in and out).
- The sections give heights (7'-10" plate, 16'-3 1/4" ridge) and post foundations; not written (plan only, `height` draws nothing).
