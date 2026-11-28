# h09 · Barela-Reynolds House, Calle Principal, Mesilla, Dona Ana County, NM — PARTIAL

- HABS survey: NM-205 (title block "HABS NM-205"; LOC item nm0269), sheet 4 of 8, "First Floor Plan and Cornice Details" (only the FIRST FLOOR PLAN is in scope; the cornice details are ignored)
- Commons: https://commons.wikimedia.org/wiki/File:First_Floor_Plan_and_Cornice_Details_-_Barela-Reynolds_House,_Calle_Principal,_Mesilla,_Dona_Ana_County,_NM_HABS_NM-205_(sheet_4_of_8).png
- LOC: https://www.loc.gov/pictures/item/nm0269.sheet.00004a
- Rights seen: Commons licence "Public domain", template PD-USGov-NPS.
- Building: adobe courtyard house round a patio (date not printed on this sheet); 1 storey on this plan; adobe, walls about 13-24 in thick and not square to one another; southern New Mexico. Spanish room names (Sala Grande, Zaguan, Oratorio).
- Drawing: CAD-era ink, FIRST FLOOR PLAN 1/4" = 1'-0" (1:48), feet and metre scale bars; NO printed dimensions (scale bar only). Creator: Mark Schara. Break lines: "BREAK LINE / SHEET 3" printed on both the west and the east edge at the level of the Guest Bedroom / Dining Room (scan y about 8800 px): the plan continues on sheet 3. All positions SCALED from the scan (15'-0" = 1504 px, 3.04 mm/px), written in whole mm.
- Fixture: `h09-barela-reynolds-house.arch` · author time ~45 min · compile rounds 4 · strict-validate rounds 2
- PARTIAL: written = the north wing only (Oratorio, Wine Room, Utility Room, passage, Closet: 5 of about 20 spaces). Left out for time: Patio, Sala Grande, both Bathrooms, Laundry Room, Bedroom, Kitchen, Dining Room, Zaguan, Children's Bedroom, Closet and Guest Bedroom (west), the unnamed rooms south of the break-line level, the corner fireplaces, portal posts, the cornice details.

## Elements

| Element on the sheet (written wing; the rest is partial, see header) | Class | n | Tier | How written / why not |
|---|---|---|---|---|
| Adobe outer walls of the wing (13-24 in, each run its own thickness) | exterior walls | 3 | a | explicit `wall exterior thickness <scaled> { … }` per run |
| Adobe partitions (4 in to 24 in) | interior walls | 7 | a | explicit `wall partition` runs |
| Different thickness per wall and along one wall (the Oratorio's east wall narrows southward; buttress-like projections, splayed window reveals) | mixed wall thickness | 11 | b | one thickness per run (average of the two faces); the buttresses, the narrowing and the splayed reveals are lost |
| Walls a few degrees off square, rooms trapezoidal | non-orthogonal or curved walls | 11 | a | slanted centreline coordinates |
| Oratorio, Wine Room, Utility Room, passage, Closet (none rectangular) | rooms (non-rectangular) | 5 | a | `room polygon` on the scaled centrelines |
| Paired doors to the patio (2) and Oratorio-Wine Room (1) | doors (other kinds) | 3 | a | `door double at (x,y) … wall <id>` |
| Single doors | doors (hinged) | 3 | a | `door at (x,y) … wall <id>` |
| Windows in deep splayed reveals (Oratorio) | windows | 3 | b | `window at (x,y)`; the splay of the reveal is not drawn |
| Interior window / niche with casements in the Oratorio's NE corner | windows | 1 | c | left out: it sits inside the 24 in wall, opening into a recess, not across to a room |
| Floor finishes: tile (Oratorio, drawn as a corner sample), flagstone (passage) | other (floor finish) | 2 | a | `floor tile`, `floor stone` (drawn-only hatch; ArchLang hatches the whole room) |
| Wide open side of the Oratorio to the Sala Grande (not written) | cased openings | 1 | c | partial: left as a gap in the ring (W_EXTERIOR_RING_OPEN) |
| Thin overhead/diagonal line across the Wine Room NE corner | other (overhead line) | 1 | c | no overhead-line form |
| Dimensions | dimensions | 0 | b | none printed; `dims auto overall` REMOVED: on this plan it printed 10704.17 x 31541.12 mm against `describe` bbox_outer 8864 x 14467 mm and grew the SVG viewBox to 105983 x 35443 mm |
| Room names | annotations | 5 | b | labels; "Pass." is the author's (the passage is unnamed on the sheet) |
| Title block, scale 1/4" = 1'-0" / 1:48, two scale bars, north arrow at about 60 degrees ("BUILDING NORTH" vs N) | sheet | 1 | b | `paper A2 portrait` + `scale 1:48` (A3 at 1:48 is W_SCALE_OVERFLOW); `north up`: the sheet's rotated arrow and its building-north/true-north pair are not reproduced |
| Break lines "BREAK LINE / SHEET 3" (west and east edges) | sheet | 2 | c | no break-line form; recorded in `notes`; outside the written wing |

## Areas (printed clear size vs `describe` net_area_m2)

| Room | Printed | Printed m² | ArchLang net m² | Δ % | Reason |
|---|---|---|---|---|---|
| Oratorio, Wine Room, Utility Room, passage, Closet | not printed (no dimensions, no room sizes) | — | 37.04 / 19.15 / 2.31 / 1.49 / 1.94 | — | scaled only; net is centreline area less half of thick, averaged walls, so the 24 in walls cut a lot (Oratorio area_m2 45.79 vs net 37.04) |

## Diagnostics

Rejections that forced a geometry change: none.

| Code | n | Reading | Note |
|---|---|---|---|
| W_ROOM_OVERLAP | 3 | real error (author) | rounding put the Utility/passage/Closet corners 1-2 mm north of the Wine Room's slanted south edge; corners recomputed on the line. |
| W_SCALE_OVERFLOW | 1 | real error (author) | A3 portrait cannot hold the wing at the printed 1:48; A2. |
| W_OPENING_AT_JUNCTION | 1 | real error (author) | first guesses at the passage door centres overlapped a wall by 8 mm; recentred on the drawn opening. |
| W_DOOR_CLEARANCE | 2 | rule too strict for a real building | the patio door pairs (1204 / 1277 mm, leaves 602 / 639 mm) open both leaves; pairs of narrow leaves are normal. |
| W_PATH_TOO_NARROW | 1 | rule too strict for a real building | to the Oratorio through one leaf of the 1204 mm pair (579 mm clear); both leaves open give the full width. |
| W_DOOR_CLEARANCE | 1 | real error (building) | the Oratorio-Wine Room doorway is a pair in a 781 mm (31 in, scaled) opening, leaves 391 mm. |
| W_PATH_TOO_NARROW | 1 | real error (building) | to the Wine Room the same 781 mm pair is the bottleneck (331 mm per leaf). |
| W_OPENING_AT_JUNCTION | 3 | rule too strict for a real building | the passage door fills the passage (861 mm clear, 799 mm door), the Closet door and the Utility door start at a wall face as drawn: doors set in the depth of thick adobe walls have no 100 mm nib. |
| W_EXTERIOR_RING_OPEN | 1 | real error (author) | the partial wing stops where the Oratorio opens to the unwritten Sala Grande, so the ring is open; not fixable without writing the rest of the house. |

Final `validate --strict`: not ok, 9 warnings.

## Notes

- Partial: 5 of about 20 spaces; the adobe plan is irregular enough (skewed rooms, varying 13-24 in walls, buttresses, splayed reveals) that one wing took the whole time box. Each remaining room needs four scaled corners and a thickness per wall.
- The language expresses skewed adobe geometry well with explicit walls and polygon rooms; what is lost is per-wall thickness variation and reveal/buttress shape.
- Possible defect for the roadmap: `dims auto overall` on this plan (open exterior ring, slanted runs) prints 10704.17 x 31541.12 mm for an 8864 x 14467 mm building and inflates the page about 12 times; repro = add `dims auto overall` back to the fixture. h18 (closed ring with slanted bays and an arc) prints near-correct values (11531 x 16456.06 vs bbox_outer 11594 x 16439).
- The break lines fall outside the written wing; a full fixture would need a break-line form or a note.
