# h03 · Manges (James H. Mangus) Cabin, Moose, Teton County, WY

- HABS survey: WY-22 (sheet title block "SURVEY NO. WYO 22"; LOC call number WYO,20-MOOS.V,1-), sheet 2 of 6, "First Floor Plan / Second Floor Plan"
- Commons: https://commons.wikimedia.org/wiki/File:First_and_Second_Floor_Plan_-_James_H._Mangus_Cabin,_Moose,_Teton_County,_WY_HABS_WYO,20-MOOS.V,1-_(sheet_2_of_6).png
- LOC: https://www.loc.gov/pictures/item/wy0136.sheet.00002a
- Rights seen: Commons licence "Public domain", template PD-USGov-NPS
- Building: log cabin, no date printed on the sheet; 2 storeys (one room per floor, outside stair to the upper door missing); log construction; Grand Teton National Park, WY (Rocky Mountain West). The title block prints "MANGES CABIN"; Commons/LOC title it "James H. Mangus Cabin".
- Drawing: ink, dimensioned in ft-in with full chains on all four sides of the first floor (two chains N and S, one each E and W) and on three sides of the second floor, plus inside widths; scale bar only (feet + metres), no stated ratio; no north arrow. Drawn by Charles B. Goldy, Jr.
- Fixture: `h03-manges-cabin.arch` · author time ~15 min · compile rounds 2 (0 errors) · strict-validate rounds 2

## Elements

| Element on the sheet | Class | n | Tier | How written / why not |
|---|---|---|---|---|
| Log walls, 10" (17'-3" out / 15'-7" in; 23'-8" out / 22'-0" in), both floors | exterior walls | 8 | a | `wall exterior thickness 254 around [room]` per level |
| West face 23'-7" vs east face 23'-8" (plan 1" out of square) | other (out-of-square plan) | 1 | b | written as a 23'-8" rectangle; the west window is set from the north face (15'-2"), so the 1" falls into the 5'-7" south pier |
| One room per floor (no names printed) | rooms (rectangular) | 2 | a | rooms on wall centrelines, no `label` (none printed) |
| Windows with boxed log-end casings: N 2'-3", W 2'-10", E 2'-10" (first floor) | windows | 3 | a | `window on room.edge at … from start`; the casing detail is not drawn |
| Doorways with no leaf drawn: first floor S 3'-0"; second floor N 2'-0" (to the missing stair) and S 4'-0" (window enlarged) | cased openings | 3 | a | `opening` |
| Outside stair to the second-floor door ("STAIRS MISSING") | stairs | 0 | a | nothing drawn on the sheet; the note is kept in `notes` |
| Two floors side by side on one sheet | multi-floor on one sheet | 2 | b | two `level` blocks; compile writes two pages (`h03.L1.svg`, `h03.L2.svg`), not one sheet with both plans |
| Section mark A (one N-S cut through both floors, looking west) | sheet | 1 | b | plan-level `section A … look west`: drawn on the lowest storey only (the sheet marks it on both plans); its x (~8'-6") is scaled, no dimension printed |
| Log corner tails (saddle-notch ends past the corners) | other (log end-overhangs) | 8 | c | no form for log ends past the wall corner |
| Dimension chains, ft-in (first floor 10, second floor 7) | dimensions | 17 | b | `dims auto overall` prints mm; ft-in text only by hand-written `dim … text` |
| "STAIRS MISSING"; "OPENING ENLARGED AT A LATER DATE - ORIGINALLY A WINDOW"; "FIRST / SECOND FLOOR PLAN" | annotations | 4 | b | plan names as `level` names; the two notes go to the numbered `notes` table, not as text at the opening |
| Title block, scale bar (feet + metres) | sheet | 1 | b | `title` + auto scale bar (metric); no feet bar; no north arrow on the sheet, so no `north` |

## Areas

| Room | Printed | Printed m² | ArchLang net m² | Δ % | Reason |
|---|---|---|---|---|---|
| First floor room | 15'-7" x 22'-0" (inside dimensions printed) | 31.85 | 31.85 | 0.0 | |
| Second floor room | 15'-7" x 22'-0" (inside dimensions printed) | 31.85 | 31.85 | 0.0 | |

## Diagnostics

Rejections that forced a geometry change: none.

| Code | n | Reading | Note |
|---|---|---|---|
| W_DRAWING_OVERFLOW | 1 | real error (author) | "everything drawn measures 5258×8738 mm against 17675×8605 mm of drawing area, over by … 133 mm down": my section line overshot each face by a guessed 2'-6"; set to 2'-0" (scaled from the sheet). The message names only `outdoor`/`fence`/`site`/`roof` as the cause; here it was a `section` line. |

Final `validate --strict`: ok, 0 warnings.

## Notes

- The second-floor 2'-0" door opens onto nothing ("STAIRS MISSING"), yet `describe` lists it in level 2 `access.entrances` (`["opening_1", "opening_2"]`, the 4'-0" former window too) and no rule fires: an upper-storey exterior opening with no stair is read as a street entrance.
- No warning for a storey with no stair to it, and none for rooms with no `uses`/label: an unlabelled two-room log cabin is strict-clean.
- `section` is plan-level and drawn on the lowest storey only; HABS repeats the same cut mark on every floor it passes through.
