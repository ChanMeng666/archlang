# h16 · MacColl House, 1157 Highway 15-401 West, Bennettsville, Marlboro County, SC

- HABS survey: SC-876 (title block "SURVEY NO. SC-876"; LOC call number HABS SC-876), sheet 2 of 13 (stamped "SHEET 2 OF 13 SHEETS"; the printed "SHEET 6 OF 10 SHEETS" is struck through), "First Floor Plan" and "Attic Floor Plan"
- Commons: https://commons.wikimedia.org/wiki/File:First_Floor_Plan_and_Attic_Floor_Plan_-_MacColl_House,_1157_Highway_15-401_West,_Bennettsville,_Marlboro_County,_SC_HABS_SC-876_(sheet_2_of_13).png
- LOC: https://www.loc.gov/pictures/item/sc1182.sheet.00002a
- Rights seen: Commons licence "Public domain", template PD-USGov-NPS
- Building: 1½-storey frame house (date not printed on this sheet): main block of two rooms, rear wing of two rooms flanking a recessed rear porch, full-width front porch, exterior end chimney; frame construction (thin walls, board floors); South Carolina. 2010 Charles E. Peterson Prize entry, second place.
- Drawing: drawn by Bridget O'Brien; scale 1/4" = 1'-0" / 1:48 on both plans; ft-in; **room clear sizes only** (one clear chain per side of the first floor, plus a 34'-3 1/8" overall), the attic has a 29'-0 5/8" roof overall and a 4'-7" / 5'-9 3/4" / 4'-7" east-wall chain; no opening is dimensioned, wall thickness is not printed, no north arrow. Only the 3840 px copy exists locally (40.45 px per foot), so every scaled value is ±1".
- Fixture: `h16-maccoll-house.arch` · author time ~40 min · compile rounds 5 · strict-validate rounds 5

## Elements

| Element on the sheet | Class | n | Tier | How written / why not |
|---|---|---|---|---|
| Frame exterior walls (thickness not printed; 5 1/12" derived from the overall, 130 mm used) | exterior walls | 1 ring per level | a | `walls from rooms exterior 130 partition 130` (first floor), `wall exterior … around [attic]` |
| Partitions | interior walls | 4 | a | derived by `walls from rooms` |
| Four first-floor rooms, one attic room | rooms (rectangular) | 5 | a | rooms on centrelines from the printed clear sizes; `floor timber` for the drawn floor boards |
| Doors (all hinged, 2'-9" to 2'-11", scaled) | doors (hinged) | 5 | a | `door on <room>.<edge>` / `door between`; hinge side and swing as drawn |
| Door from the rear east room drawn with a DASHED leaf and arc | doors (hinged) | (1 of the 5) | b | written as an ordinary door; the dashed meaning (removed? conjectural?) is not stated and has no form |
| Windows 2'-3" (first floor 7, attic 7) | windows | 14 | a | `window on <room>.<edge> at … from start\|end`; positions scaled |
| Attic knee-wall windows drawn open on stays (hopper sashes) | windows | (4 of the 14) | b | plain `window`; the open-sash/stay drawing is lost |
| Exterior end chimney: stack 5'-9 3/4" x ~2'-10", brick hearth projecting ~10" inside, firebox | fireplaces / hearths / chimneys | 1 | b | `furniture fireplace at … rotate 270` on the outside face (as h04); the inside brick hearth and the firebox opening through the wall are lost |
| Same chimney at attic level (flue, brick breast, no firebox) | fireplaces / hearths / chimneys | 1 | b | `furniture chimney` (an uncatalogued word: a labelled box); no flue/stack form |
| Stair to the attic: winders at the foot entered from the east, straight run south | stairs | 1 | b | straight `stair` in a component placed `mirror y` (entered from the north, as the UP arrow), same id on both levels + `void`; the winder start cannot be written (probe: "E_STAIR_PIECES Stair "s" must alternate flights and landings: piece 1 is a landing") |
| Stair enclosure (thin board partitions W and S of the stair) | built-ins | 1 | c | not written |
| Attic stair opening, framed (scaled ~9" west of and ~11" longer than the stair below) | stairs | 1 | b | `void` placed over the first-floor stair footprint, not at the attic drawing's scaled position |
| Recessed rear porch 6'-1" clear, roofed | porches / verandas / open roofed space | 1 | b | `outdoor deck` labelled; roof not expressible as an open roofed room |
| Front porch 9'-0" deep, full width | porches / verandas / open roofed space | 1 | b | `outdoor deck` labelled; the porch railing as `fence picket` (a fence is "not a thin wall", no rail form on a deck: `rail` is balcony-only) |
| Front steps 4'-9" x ~5'-11", rear steps 5'-8 1/2" x ~6'-11" | outdoor ground | 2 | b | `outdoor deck` labelled "Steps"; a `stair` runs "along the LONG axis", and both flights are wider than deep, so the treads would run the wrong way |
| Porch posts and rear-step newels (~6" square) | columns / posts | 6 | a | `column` (sizes scaled) |
| Two plans on one sheet | multi-floor on one sheet | 2 | a | `level 1 "First Floor Plan"`, `level 2 "Attic Floor Plan"`; one SVG per level |
| Lower roofs seen from the attic (rear wing + porch, partly shingled) and the steps beyond | other (roofs below, seen in plan) | 2 | c | `roof` is one eaves outline of what oversails; no "lower roof seen below" form |
| Thin lines across the floor boards in two rooms (board joints) | other (floor-board joints) | 2 | c | not written |
| Clear-size chains (top, west), porch/steps/overall chain, attic east chain | dimensions | 12 | a | hand `dim clear … text` for the clear sizes, plain `dim … text` for the rest, ft-in text as printed |
| Attic 29'-0 5/8" overall (to the roof edge seen below) | dimensions | 1 | c | the lower roof it measures is not drawn, so it is left out |
| Plan titles + scale captions | annotations | 2 | a | `level` names |
| Title block, scale, no north arrow | sheet | 2 | b | `title`, `scale 1:48`, `paper A1 landscape`; ArchLang draws a north arrow although none is written and the sheet has none |

## Areas (printed clear size vs `describe` net_area_m2)

| Room | Printed | Printed m² | ArchLang net m² | Δ % | Reason |
|---|---|---|---|---|---|
| Rear west room (rw) | 9'-5 7/8" x 8'-10 5/8" (chains) | 7.83 | 7.83 | 0.0 | — |
| Rear east room (re) | 11'-4 1/4" x 8'-10 5/8" (chains) | 9.37 | 9.37 | 0.0 | — |
| Main west room (mw) | x 15'-1 1/4" (depth printed; width 9'-5 7/8" by the partition aligned with the rear chain, scaled) | 13.32 | 13.31 | 0.0 | rounding |
| Main east room (big) | not printed (6'-1" + one wall + 11'-4 1/4" wide, wall unprinted) | — | 25.07 | — | width depends on the unprinted wall thickness |
| Attic | not printed (depth 14'-11 3/4" printed, width not) | — | 38.66 | — | — |

## Diagnostics

Rejections that forced a geometry change: none.

| Code | n | Reading | Note |
|---|---|---|---|
| W_SWING_OVER_STAIR | 1 | real error (author) | "its open leaf comes within 400 mm of the bottom step": I placed the stair unmirrored, entered from the south; `mirror y` puts the foot at the north as the sheet's UP arrow shows, and the warning went. |
| W_STAIR_NO_LANDING (attic) | 1 | real error (author) | same cause (the unmirrored `dir down` put the head against the attic north wall); gone after `mirror y`. |
| W_STAIR_NO_LANDING (first floor) | 1 | rule too strict for a real building | "has no landing at its foot: the partition wall at y 2903 stands 12 mm past the bottom step … 816 mm short": the real stair is entered from the east through winders at its foot (sheet: "UP" arrow enters from the east), a normal cottage stair; the winder start cannot be written (E_STAIR_PIECES), so the straight flight's foot faces the wall. |
| W_ROOM_DISCONNECTED | 1 | rule too strict for a real building | "The room on level 2 has no door or opening — it can't be entered", while `describe` says `vertical.connections` st.s reaches levels [1, 2] and the attic is `reachable: true, depthFromEntrance 1`; an attic reached by an open stair needs no door. |

Final `validate --strict`: not ok, 2 warnings.

## Notes

- The sheet prints only clear room sizes; ArchLang reproduces them exactly as net areas (Δ 0.0 %), but the wall thickness, which closes the overall, must be derived (5 1/12") and every opening is scaled.
- Lint and describe disagree about the attic: describe's access graph walks the stair shaft, `W_ROOM_DISCONNECTED` does not.
- Stairs that start with winders (very common in 18th/19th-century houses) and steps wider than they are deep (porch steps) are both outside the stair grammar.
- No "open roofed space" form: both porches become `outdoor deck`; railings become `fence`.
- An absent north arrow cannot be written; omitting `north` still draws one.
