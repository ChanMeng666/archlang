# h19 · The Old G. H. Cunningham Farmstead (tenant house and main house), Waxahachie vicinity, Ellis County, TX

- HABS survey: TX-3378 (title block "TX-3378", sheet 2 of 3, "Floor Plan Tenant House" + "Floor Plan Main House"; LOC item tx0688)
- Commons: https://commons.wikimedia.org/wiki/File:Floor_Plan_of_Tenant_House_and_Floor_Plan_of_Main_House_-_G._H._Cunningham_Farmstead,_230_feet_southeast_of_intersection_of_Curry_and_Vincent_Roads,_Waxahachie,_Ellis_HABS_TX-3378_(sheet_2_of_3).png
- LOC: https://www.loc.gov/pictures/item/tx0688.sheet.00002a
- Rights seen: Commons licence "Public domain", template PD-USGov-NPS
- Building: two separate 1-storey timber-frame houses (walls ~6", scaled): a 4-room tenant house with a front porch, and a main house (rooms 100-108) with a rear ell, a screened back porch, an open west porch, a 7'-8" south porch, an exterior brick chimney and an attic stair; date not printed; Ellis County, Texas.
- Drawing: delineated by Edward T. Sergeant, July 1992 (Rocky Mountain Regional Office); "SCALE: 1/4" = 1'-0"" with feet/metre scale bars for each plan. Main house: one 4-part chain across the top and one 3-part chain on the east side; tenant house: overall sizes only (24'-4" x 28'-4"). Only the 3840 px Commons rendering was used: inner sizes are SCALED at 2.22 px per inch, interpolated between the printed chain ticks (about +/- 1").
- Fixture: `h19-cunningham-farmstead.arch` · author time ~55 min (over the 45 min box; complete) · compile rounds 3 (0 errors) · strict-validate rounds 3

## Elements

| Element on the sheet | Class | n | Tier | How written / why not |
|---|---|---|---|---|
| Tenant house and main house, drawn side by side | separate buildings | 2 | b | one plan; the tenant house is a `component` placed `as th` (both houses number their rooms 100-103); their relative place is the sheet layout, not a site relation |
| Exterior frame walls ~6" (scaled) | exterior walls | 2 rings + 1 run | a | typed `wall exterior` (main block ring, rear-ell run, tenant ring) |
| Partitions ~6", two thin ~3" partitions (106/105, 105/104) | mixed wall thickness | 15 | a | typed `wall partition` at 152 / 76 mm |
| Rooms 100-108, tenant 100-103, screened porch, passage, closet, attic-stair strip | rooms (rectangular) | 16 | a | 4-point `room polygon`s, numbered labels as printed |
| Room 105 (L-shaped, under the ell) | rooms (non-rectangular) | 1 | a | 6-point `room polygon` |
| Hinged doors with swing arcs | doors (hinged) | 22 | b | `door at (x,y) … swing …`, widths scaled; hinge side transcribed only where lint flagged a clash |
| Screen door of the back porch (dashed) | doors (other kinds) | 1 | b | a hinged `door … swing outward` in a 1 1/2" "screen" wall; no screen-door form |
| 46" gap from room 101 into the closet, crossed by a thin (red) line, no swing | cased openings | 1 | b | `opening`; what closes it is undecidable from the image |
| Windows (incl. a mulled pair in room 107) | windows | 23 | a | `window at (x,y)`; the pair as two windows (see W_OPENING_OVERLAP) |
| Exterior brick chimney on the west wall of room 100, firebox inside | fireplaces / hearths / chimneys | 1 | b | `column` for the stack outside + `furniture fireplace against r100.left`; the firebox is not cut into the wall |
| Brick flue at the partition corner of tenant room 100 | fireplaces / hearths / chimneys | 1 | b | `column` |
| Attic stair in the strip east of room 101, entered from room 102 through a side door; no arrow printed | stairs | 1 | b | `stair … dir up` (straight flight); direction and entry end are not printed |
| Bathtub and WC in room 104 | kitchen and bath fixtures | 2 | a | `furniture bathtub`, `furniture wc` against the walls they touch |
| Closet in the stair strip; a short partition stub/shelf in tenant room 101 | built-ins | 2 | b | closet as a small room; the stub in tenant 101 left out |
| Screened back porch (posts along the screen) | porches / verandas / open roofed space | 1 | b | a room with a 1 1/2" "screen" wall; posts not drawn |
| West porch (concrete, 3 posts), south porch 7'-8" (6 posts), tenant front porch (planked, 4 posts, east part dashed) | porches / verandas / open roofed space | 3 | b | `outdoor paving` / `outdoor deck`; the dashed (uncertain/roof-only) part of the tenant porch is drawn solid |
| Porch posts | columns / posts | 13 | b | 4"/5" square `column`s (scaled) |
| Steps off the west end of the south porch | outdoor ground | 1 | b | `outdoor paving … label "Steps"`: a flight runs along its footprint's long axis, and these steps run across it |
| Long diagonal walk/ramp lines west of the main house | outdoor ground | 1 | c | no form for a line-only site feature; left out |
| Two chains on the main house, overall sizes on the tenant house, ft-in | dimensions | 9 figures + 2 | a | typed `dim … text "{…}"` with the printed strings |
| Room numbers, note "100, 101, etc. refer to room identification numbers in narrative", section marks A and B | annotations | 3 kinds | b | labels and `notes`; the section-cut marks A/B are not written (`section` needs a cut line the sheet does not give in full) |
| Title block, 1/4" = 1'-0", two scale bars, two north arrows (rotated ~45°) | sheet | 1 | b | `paper A1 landscape`, `scale 1:48`; no `north` written (the arrows point about 45° off the page axes); the compiler still draws a north arrow |

## Areas (printed clear size vs `describe` net_area_m2)

| Room | Printed | Printed m² | ArchLang net m² | Δ % | Reason |
|---|---|---|---|---|---|
| Tenant 100 / 101 / 102 / 103 | not printed | — | 14.09 / 14.35 / 14.39 / 14.12 | — | only the outside size 24'-4" x 28'-4" is printed |
| Main 100 / 101 / 102 / 103 / 104 / 105 / 106 / 107 / 108 | not printed | — | 22.13 / 22.01 / 21.33 / 15.78 / 7.13 / 16.78 / 7.07 / 20.78 / 3.19 | — | chains locate outer faces only |
| Screened porch, passage, closet, stair strip | not printed | — | 6.72 / 0.73 / 1.02 / 0.73 | — | |

## Diagnostics

Rejections that forced a geometry change: none.

| Code | n | Reading | Note |
|---|---|---|---|
| W_WINDOW_OFF_WALL | 1 | real error (author) | round 1: the room-104 north window "does not lie on any wall": the author split that wall line at the porch corner; the main block is now one ring |
| W_SWING_OBSTRUCTED | 1 | real error (author) | round 1: "the hinges are 864 mm apart where the two leaves need 1524 mm": both doors at room 102's north-west corner took the default hinge; the sheet hinges them at the far jambs, now `hinge near end` |
| W_TITLE_OVERFLOW | 1 | real error (author) | project value 26 characters; shortened |
| W_DIM_INSIDE | 2 | rule too strict for a real building | the tenant house's 24'-4" and 28'-4" lines sit outside the tenant house but "inside the room-extents bounding box" (`explain W_DIM_INSIDE`), which spans both buildings; raising the top offset to clear the porch did not change it |
| W_ROOM_TOO_SMALL | 4 | rule too strict for a real building | room 108 "only 3.76 m²", and the passage/closet/stair strip (1.03, 1.41, 1.03 m²) east of room 101: small service spaces, as drawn |
| W_OPENING_AT_JUNCTION | 7 | rule too strict for a real building | doors of the ell and porch (13-69 mm), 105/106 (40 mm), the stair-strip doors (31, 75 mm), the 108 window (97 mm): the sheet draws these jambs against the corners; scaled, +/- 1" |
| W_OPENING_AT_JUNCTION (window over the porch corner) | 1 | undecidable | "the partition wall at x 8547 stands inside its span": the room-104 north window scales from 2601 to 2685 px and the screen-porch corner post sits at 2682 px; a 1" reading error decides it |
| W_OPENING_OVERLAP | 1 | rule too strict for a real building | "leaving a 94 mm pier … under the 100 mm of a mullion": the room-107 north windows are a mulled pair in one frame on the sheet |
| W_DOOR_CLEARANCE | 1 | real error (building) | "Door is 533 mm wide": the attic-stair door from room 102 scales 21" (47 px leaf) |
| W_PATH_TOO_NARROW | 2 | undecidable | "squeezes to 677 mm (23 mm below)": the 29" doors to room 108 and into room 102 are scaled; 1" more clears it |
| W_STAIR_NO_LANDING | 1 | undecidable | "no landing at its foot: the exterior wall … 0 mm past the bottom step": the sheet prints no arrow or UP/DN, so which end is the foot is not known |
| W_STAIR_SIDE_ENTRY | 1 | rule too strict for a real building | "opens onto the side of the stair": the sheet shows the side door from room 102 straight onto the boxed attic stair |
| W_ANNOTATION_OVERLAP | 1 | real error (author) | "The area figure (1.0 m²) … is printed over the stair": the stair strip is written as its own unnamed room, so the compiler prints its area on the flight; left, since merging it into another room would change the plan |

Final `validate --strict`: not ok, 21 warnings.

## Notes

- The printed top chain does not add up: 2'-0" + 6'-1" + 20'-1 1/2" + 22'-6 1/4" = 50'-8 3/4", printed total 50'-7 3/4"; the fixture follows the parts and prints the total as printed. The tick positions (1936, 1985, 2146, 2682, 3283 px) agree with the parts except the 2'-0" (49 px, i.e. ~22").
- Two buildings in one plan work through `component` + `place … as`, but sheet-level rules (W_DIM_INSIDE) still treat them as one building.
- Wide, shallow steps cannot be a `stair` (flight along the long axis); third drawing in this batch with that gap.
- Partial: the site walk/ramp lines and the tenant room-101 stub are left out; hinge sides are default except where lint flagged them.
