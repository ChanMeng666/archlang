# h02 · Stone Cabin, Arches National Park, Moab, Grand County, UT

- HABS survey: UT-142 (title block "UT-142"; LOC item ut0714), sheet 3 of 4, "Floor Plan"
- Commons: https://commons.wikimedia.org/wiki/File:Floor_Plan_-_Stone_Cabin,_Moab,_Grand_County,_UT_HABS_UT-142_(sheet_3_of_4).png
- LOC: https://www.loc.gov/pictures/item/ut0714.sheet.00003a
- Rights seen: Commons licence "Public domain", template PD-USGov-NPS
- Building: one-room rubble-stone cabin, partly ruined (fallen stone at the NW and SW corners and in the west wall); date not printed on this sheet; 1 storey; masonry (dry/rubble stone); Utah desert.
- Drawing: delineated by Alexander Matsov, 2012; scale "1/2"=1'-0"" / "1:24" with ft and cm scale bars; dimensioned in ft-in with full chains on all four sides plus the inside size "DIRT FLOOR 15'-2" x 12'-0"". North points to the LEFT of the sheet.
- Fixture: `h02-stone-cabin.arch` · author time ~20 min · compile rounds 3 (0 errors) · strict-validate rounds 2

## Elements

| Element on the sheet | Class | n | Tier | How written / why not |
|---|---|---|---|---|
| Rubble-stone walls, E/W 2'-0", N/S 1'-10" (from 19'-2" − 15'-2" and 15'-8" − 12'-0") | mixed wall thickness | 4 | b | one `wall exterior thickness …` run per side (610 / 559 mm); the irregular, bulging faces are drawn as straight runs, and the west wall's 16'-0" chain (4" longer than the east 15'-8") is lost: the outline is a 15'-8" x 19'-2" rectangle |
| Dirt-floor room | rooms (rectangular) | 1 | a | room on wall centrelines, net = printed 15'-2" x 12'-0" |
| East window 2'-3", south window 3'-0 1/2" (frames at the outer face) | windows | 2 | a | `window on <wall> at … from start`, positions from the printed chains (8'-0", 5'-11 1/2") |
| West wall 3'-0" gap (no leaf drawn) | cased openings | 1 | a | `opening on wbot`, 3'-11 1/2" + 3'-8 1/2" from the corner |
| Fireplace recess in the north wall (~2'-0" x 1'-0", scaled) with the chimney bulge outside (3'-3" chain) | fireplaces / hearths / chimneys | 1 | b | `furniture fireplace against cabin.left`: drawn standing in the room, not cut into the wall; the outer bulge of the wall is not drawn |
| Fallen rubble in the west wall (3'-8 1/2") and heaps at NW/SW corners | other (ruined wall / rubble) | 3 | c | no ruin or rubble form; the west wall is drawn whole across the 3'-8 1/2" rubble span; recorded in `notes` |
| "3" drain pipe under south wall", "surface drainage" arrow | other (site drainage) | 2 | c | no pipe/flow-arrow form; text kept in `notes` |
| Dimension chains, ft-in, 4 sides | dimensions | 4 | b | `dims auto overall` (mm, overall only); the ft-in chains are not reproduced |
| "DIRT FLOOR 15'-2" x 12'-0"" label, leaders | annotations | 1 | b | `label "Dirt floor"`; the drawn area under the label is the centreline area (22.1 m²), not the printed clear size; leaders not drawable |
| Title block, 1:24 scale, scale bars, north left | sheet | 1 | b | `paper A2 landscape` (nearest ISO sheet), `scale 1:24`, `north left`; the decorative arrow/arch emblem not reproduced |

## Areas (printed clear size vs `describe` net_area_m2)

| Room | Printed | Printed m² | ArchLang net m² | Δ % | Reason |
|---|---|---|---|---|---|
| Dirt floor | 15'-2" x 12'-0" (room-size label) | 16.91 | 16.91 | 0.0 | per-side wall thickness lets the net size match |

## Diagnostics

Rejections that forced a geometry change: none.

| Code | n | Reading | Note |
|---|---|---|---|
| W_SCALE_OVERFLOW | 1 | real error (author) | first round had `paper A3` with the printed `scale 1:24`: "The drawing does not fit A3 landscape at 1:24 — the building measures 5385×5842 mm"; the HABS sheet is larger than A3, so `paper A2` was chosen |

Final `validate --strict`: ok, 0 warnings.

## Notes

- A free wall end is drawn with a square cap of half its thickness: the first round ran each side wall corner to corner on the outer faces and the caps overshot by half a thickness (bbox_outer 5385 mm against the printed 15'-8" = 4775 mm). No diagnostic flagged it; caught from `describe` `bbox_outer`. Runs now stop half a thickness short of the outer corner.
- Four separate wall runs were needed only because one `around` ring has one thickness; with them the net area matches the printed clear size exactly.
- The room label prints the centreline area (22.1 m²) where HABS prints the clear size; net is only in `describe`.
- Ruins (fallen sections, rubble heaps) have no form; a ruined wall is either drawn whole or omitted.
