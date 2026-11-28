# h01 · Cunningham Cabin, Moose, Teton County, WY

- HABS survey: WY-25 (sheet title block "WYO 25"; LOC call number WYO,20-MOOS.V,2-), sheet 2 of 5, "Floor Plan"
- Commons: https://commons.wikimedia.org/wiki/File:Floor_Plan_-_Cunningham_Cabin,_Between_Snake_River_and_U.S._Route_89,_Moose,_Teton_County,_WY_HABS_WYO,20-MOOS.V,2-_(sheet_2_of_5).png
- LOC: https://www.loc.gov/pictures/item/wy0038.sheet.00002a
- Rights seen: Commons licence "Public domain", template PD-USGov-NPS ("...a work of a National Park Service employee... As a work of the U.S. federal government, such work is in the public domain in the United States.")
- Building: log homestead cabin (two log pens + open breezeway, "dog-trot"); date of building not printed, sheet note "cabin completely restored in 1956"; 1 storey; log construction; Rocky Mountain West.
- Drawing: ink, dimensioned in ft-in (two chains each side + inside widths), scale bar only (no stated ratio). Drawn by Charles B. Goldy, Jr.
- Fixture: `h01-cunningham-cabin.arch` · author time ~12 min · compile rounds 1 (0 errors) · strict-validate rounds 2

## Elements

| Element on the sheet | Class | n | Tier | How written / why not |
|---|---|---|---|---|
| Log walls, west pen (9") | exterior walls | 4 | a | `wall exterior thickness 229 around [living]` |
| Log walls, east pen (9 1/2" E-W, 9" N-S by the printed chains) | mixed wall thickness | 4 | b | one ring = one thickness; 241 mm all round, so the N-S clear depth is 25 mm short |
| Living Room, Blacksmith Shop | rooms (rectangular) | 2 | a | rooms on wall centrelines |
| Breezeway (roofed, open both ends) | porches / verandas / open roofed space | 1 | b | `outdoor paving` labelled: no "roofed outdoor room" form; the floor of the passage is not a room |
| Log wall over the breezeway north end, dashed, "appears to be a later addition" | other (uncertain or overhead wall) | 1 | c | no dashed or "uncertain" wall form short of `status demolish`, which means something else; omitted, recorded in notes |
| Log end-overhangs at corners (saddle-notch tails) | other (log tails) | 8 | c | no form for log tails past the corner |
| Windows (2'-3"/2'-4") | windows | 3 | a | `window on room.edge at … from start` |
| Doorways to the breezeway + 4'-5" shop doorway (no leaf drawn) | cased openings | 3 | a | `opening` |
| Work bench | built-ins | 1 | a | `furniture counter … label` |
| Forge (masonry, against east wall) | fireplaces / hearths / chimneys | 1 | b | `fireplace` symbol, sized; the forge's open-sided brick shape is not drawn |
| Anvil location (stump) | other (loose equipment) | 1 | c | no anvil/stump symbol; an uncatalogued word would draw a labelled box (left out) |
| Dimension chains, ft-in | dimensions | 6 | b | `dims auto overall` prints mm; ft-in text only by hand-written `dim … text` |
| North arrow at ~45° | sheet | 1 | b | `north up` kept: the sheet's arrow is rotated about 45°; not reproduced |
| Notes, title | annotations | 2 | a | `notes`, `title` |

## Areas

| Room | Printed | Printed m² | ArchLang net m² | Δ % | Reason |
|---|---|---|---|---|---|
| Living Room | 14'-1" x 13'-9" (13'-9" = 7'-11" + 2'-10" + 3'-0") | 17.99 | 17.98 | -0.1 | rounding to whole mm |
| Blacksmith Shop | 14'-1" x 13'-9" (8'-4" + 2'-5" + 3'-0") | 17.99 | 17.88 | -0.6 | one thickness per ring: 9 1/2" on all four sides, but the N-S walls are 9" by the chains |

## Diagnostics

Rejections that forced a geometry change: none.

| Code | n | Reading | Note |
|---|---|---|---|
| W_TITLE_OVERFLOW | 1 | real error (author) | project value 43 chars; shortened |

Final `validate --strict`: ok, 0 warnings.

## Notes

- The breezeway as ground means the two pens have exterior doors only; this matches how the cabin is used.
