# h10 · W. A. Glasner House, 850 Sheridan Road, Glencoe, Cook County, IL

- HABS survey: IL-1098 (survey number per the LOC record on Commons; the title block spells it "SURVEY NO. ILL 1098"; LOC call number HABS ILL,16-GLENC,2-), sheet 2 of 4, "First Floor Plan"
- Commons: https://commons.wikimedia.org/wiki/File:First_floor_plan_-_W._A._Glasner_House,_850_Sheridan_Road,_Glencoe,_Cook_County,_IL_HABS_ILL,16-GLENC,2-_(sheet_2_of_4).png
- LOC: https://www.loc.gov/pictures/item/il0326.sheet.00002a
- Rights seen: Commons licence "Public domain", template PD-USGov-NPS
- Building: W. A. Glasner House (Frank Lloyd Wright; the date of building is not printed on this sheet and the LOC record on Commons gives none, so it is unknown from the sources used); main floor of a house on a ravine (stairs DN to a lower level, none up); frame construction with stone fireplace wall and stone garden walls; octagonal study and octagonal bedroom; Glencoe, Illinois.
- Drawing: drawn by "V.R.", July 1967 (gift of Rudolph J. & Elizabeth K. Nedved, Architects); scale 1/8" = 1'-0" with a graphic bar (50.3 px per foot on the 9586 px scan); **scale bar only**: no dimension, no room size. North arrow about 30° east of up.
- Fixture: `h10-glasner-house.arch` · author time ~50 min · compile rounds 6 · strict-validate rounds 6 · **partial** (representative: the main rooms, both octagons, window ribbons as separate windows, a few fixtures; see Elements)

## Elements

| Element on the sheet | Class | n | Tier | How written / why not |
|---|---|---|---|---|
| Exterior frame walls (~8", scaled) | exterior walls | 1 ring + 3 | b | `walls from rooms exterior 204` + three hand rings; the many short jogs of the real outline are straightened |
| Partitions (~5", scaled) | interior walls | ~12 | b | `partition 128`; closets and the bath/toilet/dress subdivisions are merged (partial) |
| Main rooms (dine/guest L, gallery, dress, bath, master L, stair/closets, kitchen, living, entrance, greenhouse, bedroom bath) | rooms (rectangular) | 11 | b | rectangles and two rectilinear L polygons, all scaled; several drawn spaces merged |
| Octagonal study, octagonal bedroom | rooms (non-rectangular) | 2 | a | `room polygon` (8 points) on centrelines |
| Octagon walls | non-orthogonal or curved walls | 2 | a | `wall … { 8 points close }`, excluded from `walls from rooms` (`except study bedrm bedbath`) |
| Doors (scaled) | doors (hinged) | 11 | b | `door between` / `on` / `at (x,y) wall`; the octagons' doors are on their canted sides, which border no rectangular room (the gap between a canted side and the next room is nobody's floor) |
| Doors between gallery/dine, gallery/living, living/entrance (open) | cased openings | 3 | a | `open between` |
| Casement ribbons (living, master, kitchen, study, bedroom, greenhouse) | windows | 20 | b | each ribbon written as 3-4 separate windows (scaled); the continuous mullioned ribbon is lost |
| Stone fireplace wall (dine), round fireplace (bedroom octagon, drawn as a ring) | fireplaces / hearths / chimneys | 2 | b | dine: `furniture fireplace against dine.left` (inside face only; the rubble-stone mass outside is lost); bedroom ring: left out |
| Stair DN to the lower level off the gallery; entrance stair DN; service stair DN | stairs | 3 | b | one straight `stair … dir down` (scaled; its entry door is my guess); the two others left out |
| Bath fixtures (tub, basins, WC, shower), kitchen sink | kitchen and bath fixtures | 6 | b | 5 written (`bathtub`, `basin`, `wc`, `shower`, `kitchen_sink`); kitchen counters and the second basin left out |
| Built-ins: guest built-in bed, benches/seats, closets (CL., CLOS.), REF. alcove, window seats | built-ins | ~12 | c | left out (time box) |
| Loose furniture drawn on the sheet (dining table + 8 chairs, living-room chairs/tables, master bed, rugs) | other (loose furniture drawn on a HABS sheet) | ~20 | c | not written: the benchmark excludes loose furniture |
| Greenhouse (glazed lean-to) | porches / verandas / open roofed space | 1 | b | written as a room with ordinary walls and one large window per side |
| Fountain terrace with fountain basin and planters; paved terrace north of the master bedroom | outdoor ground | 2 | b | `outdoor paving` rectangles (scaled); fountain basin and planters lost |
| Stone garden walls, curved terrace wall, triangular entrance terrace, garden, ravine line | outdoor ground | ~6 | c | left out (curved/angled ground and free-form walls; time box) |
| Dashed ceiling/roof lines in both octagons | other (ceiling lines) | 2 | c | no overhead-line form |
| Room labels | annotations | 14 | a | room `label` |
| Title block, scale, north arrow (~30° east of up) | sheet | 3 | b | `title`, `scale 1:100` on `paper A2` (1:96 not attempted), `north up`: `north` takes up/down/left/right only, so the 30° arrow is lost |
| Dimensions | dimensions | 0 | a | none on the sheet; none written |

## Areas (printed clear size vs `describe` net_area_m2)

| Room | Printed | Printed m² | ArchLang net m² | Δ % | Reason |
|---|---|---|---|---|---|
| all rooms | not printed (scale bar only) | — | 191.37 total (living 40.95, dine/guest 29.32, kitchen 25.46, master 24.36, bedroom octagon 17.06, study octagon 9.64, …) | — | — |

## Diagnostics

Rejections that forced a geometry change:
- E_OPENING_NIB ×3: the entrance's outside door, scaled 3'-0" wide 1.6 ft from the edge start, did not fit between the nibs of the entrance corner and the bedroom octagon's wall face ("leaves a jamb 8.551 mm from the face of wall "bedw""): written 700 wide (214 mm narrower), centre 567 mm from the edge start (79 mm south). The living-room ribbon's first window ("leaves a jamb 50 mm from the face of the exterior wall"): moved 52 mm east.

| Code | n | Reading | Note |
|---|---|---|---|
| E_ROOMS_NOT_TILING | 1 | real error (author) | "the rooms form 2 separate parts ("dine", "bedbath")": the bedroom bath touches only the excluded octagon; given its own `wall … around [bedbath]` and excluded. |
| E_OPENING_NO_SHARED_WALL | 21 | real error (author) | knock-on of the tiling error (no walls derived). |
| W_OUTDOOR_OVERLAPS_ROOM | 1 | real error (author) | fountain terrace scaled 1.4 ft into the master bedroom; trimmed to the wall face. |
| W_FURNITURE_WALL_COLLISION | 2 | real error (author) | "wc penetrates the exterior wall … 102 mm": `anchor` without `flush`; added `flush`. |
| W_SWING_OVER_STAIR, W_STAIR_NO_LANDING | 2 | real error (author) | "its open leaf sweeps the flight itself", "607 mm past the top step … 490 mm short": the basement stair and the door to it are my scaled guess (the sheet's head is reached from the west through the dressing area); not resolved within the time box. |
| W_OPENING_AT_JUNCTION, W_DOOR_NEAR_CORNER (octagon doors) | 3 | real error (author) | the entrance-to-bedroom and bath-to-bedroom doors sit where my rectangles meet the octagon walls; on the sheet they are on canted sides with their own nibs. Unresolved: a canted side borders no rectangular room, so the drawn position cannot be hosted between two rooms. |
| W_SWING_OBSTRUCTED, W_DOORWAY_BLOCKED | 2 | real error (author) | "shower is 193 mm from the hinge": my bedroom-bath rectangle moved the door from the canted side to the flat; the drawn bath is tiny and its door is on the diagonal. |
| W_ANNOTATION_OVERLAP | 1 | real error (author) | "The name "Entrance" … printed over a wall and the swing": a 1.2 m² written entrance (the drawn one is larger and partly canted); label kept. |
| W_DOOR_CLEARANCE | 2 | undecidable | "Door is 671 mm wide", "610 mm wide": scaled widths (2'-2", 2'-0") of a dressing-room and a bathroom door; with no printed size the shortfall is within the scaling error. |
| W_PATH_TOO_NARROW | 5 | undecidable | "squeezes to 672 mm (28 mm below …)", "611 mm": all follow from the scaled 2'-4"/2'-2" doors; one ("Bath … blocked") is the shower placement above. |
| W_CIRCUITOUS_PATH | 1 | undecidable | "to "Greenhouse" is 4.12×": measured from the kitchen door I wrote; the sheet's real entrance door positions are approximated. |
| W_ROOM_MISSING_DEFINING | 3 | undecidable | dine "has no dining table" (the sheet draws one, loose furniture excluded by the benchmark); kitchen "no stove and no counter" (counters drawn but not written, stove not identifiable); bedroom bath "no basin" (none identifiable on the sheet). |

Final `validate --strict`: not ok, 19 warnings.

## Notes

- With no printed dimension at all, every value is scaled; the benchmark can measure expressibility here but not size fidelity.
- Two octagonal rooms joined to rectangular rooms are the hard case: `walls from rooms` must exclude them, and the doors on their canted sides have no room on the other side, which produces nib/junction warnings that are artefacts of the approximation, not of the building.
- Ribbon windows (Wright's continuous casement bands) have no form; written as separate windows.
- `north` accepts only the four directions; a 30° arrow cannot be written.
- Partial: built-ins, two stairs, the bedroom's round fireplace, the stone garden walls and the curved terrace were left out (time box).
