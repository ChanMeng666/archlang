# h12 · Durst House, 857 Fairview Drive, Fayetteville, Washington County, AR (main floor)

- HABS survey: AR-55 (title block "AR-55", "3 of 13"; LOC call number HABS AR-55), sheet 3 of 13, "Main Floor Plan"
- Commons: https://commons.wikimedia.org/wiki/File:Main_Floor_Plan_-_Durst_House,_857_Fairview_Drive,_Fayetteville,_Washington_County,_AR_HABS_AR-55_(sheet_3_of_13).png
- LOC: https://www.loc.gov/pictures/item/ar1151.sheet.00003a
- Rights seen: Commons licence "Public domain", template PD-USGov-NPS
- Building: mid-century house by John Gilbert Williams (architect, per the LOC record; no date on this sheet); main floor of a hillside house (other sheets carry the lower level); timber post-and-beam frame with glass walls between posts, Roman brick fireplace; NW Arkansas (Ozarks). Sheet is a 2012 Peterson Prize entry (University of Arkansas students).
- Drawing: ink/CAD, 3/8" = 1'-0" (1:32) with feet and metre scale bars; dimensioned by two overall chains (77'-5" E-W in 5 runs, 39'-1 1/4" N-S in 7 runs, both mostly to deck/trellis/roof lines) plus a clear-size label in every named room. Interior partitions, posts, doors and fixtures are not dimensioned: scaled from the 400 dpi scan (12.52 px per inch, checked against the printed chain and room sizes, which agree within ~1").
- Fixture: `h12-durst-house.arch` · author time ~60 min (over the box: reading the undimensioned interior took most of it) · compile rounds 3 (round 1: 15 errors) · strict-validate rounds 2

## Elements

| Element on the sheet | Class | n | Tier | How written / why not |
|---|---|---|---|---|
| Exterior walls (posts + infill/glass), scaled 5.7"-6.9" | exterior walls | 1 ring | a | `walls from rooms exterior 152` |
| Partitions, scaled 5.1"-8.2" (kitchen south wall 8.2") | mixed wall thickness | 12 | b | one partition thickness (127 mm) for all; the 8" kitchen wall and 5.1" kitchen east wall are averaged |
| Living & Dining set back 2'-0 1/8" from the bedroom wing (an L outline) | rooms (rectangular) | 11 | a | 11 rectangles on centrelines (living, kitchen, hall, play, master, bath, 2 kids, 2 hanging spaces, master bath); the L comes from the tiling |
| Master bedroom: printed size stops at the wardrobe; the floor runs on to the master-bath door | rooms (non-rectangular) | 1 | b | written as the full rectangle with the wardrobe as a built-in, so its area is not the printed one (see Areas) |
| Hinged doors (deck door, kitchen door, hall, bath, master, master bath) | doors (hinged) | 6 | a | relational `on room.edge` where accepted; 3 placed `at (x,y) wall partition` after E_OPENING_NIB |
| Double-acting entry door (leaf and arc drawn both ways) | doors (other kinds) | 1 | b | written as one hinged door swinging inward; no double-acting kind |
| Accordion (folding) partitions, kids bedrooms to play room, stacked at the central partition | doors (other kinds) | 2 | b | `door bifold` 64" each on a partition line; the stacked-folds symbol and the dashed head track are lost, and a wall is drawn where the partition track is |
| Kitchen open to the play room under a dashed overhead line | cased openings | 1 | b | `opening` 76.4"; the dashed overhead (soffit/cabinet) line is lost |
| Hanging-clothes spaces open to each kids bedroom | cased openings | 2 | b | a 127 mm partition with a 53" `opening`; on the sheet there is no wall there, only cupboard ends |
| Glazed bays between posts (living N x5, kitchen N, play N x2, master N x2, entry side light) | windows | 11 | b | `window` per bay; 8 placed by point because a relational placement is refused (no nib between glass and post); the posts themselves are not drawn (see columns) |
| Roman brick fireplace with tiled hearth | fireplaces / hearths / chimneys | 1 | b | `fireplace` sized 30" x 100"; the hatched masonry outline, firebox shape and hearth tiles are not drawn |
| Kitchen: cooktop, sink, refrigerator, counters, lazy-susan corner | kitchen and bath fixtures | 7 | a | `stove`, `kitchen_sink`, `fridge`, `counter` (lazy susan as a labelled counter) |
| Bath + master bath: WC x2, basin x2, tub, corner shower (angled door) | kitchen and bath fixtures | 6 | b | catalogued symbols; the shower's chamfered corner is drawn square |
| Pantry, built-in bench with cubbies, master wardrobe, built-in storage x2, storage above toilet | built-ins | 6 | b | `pantry`, `bench` (labelled box), `wardrobe` x3; storage above the toilet left out (it is overhead) |
| Covered deck (wood) wrapping north and west | porches / verandas / open roofed space | 1 | b | `outdoor deck polygon` (8 vertices) labelled; roofed/trellised is not a property of ground |
| Entry bridge, concrete deck, concrete planter | outdoor ground | 3 | a | `outdoor deck` / `paving` / `planting` rectangles, labelled |
| Exterior stairs: north stair (UP from east), west wood stair (UP to north) | stairs | 2 | a | `stair … dir up`; both run along their long axis as drawn |
| Small stair west of the deck beside the planter (treads run across its long side) | stairs | 1 | c | a flight 64" wide x 44" long runs along its SHORT axis; `stair` always runs along the long axis, so it would be drawn turned; left out |
| Timber posts in the walls (about 25, every ~5'-9") | columns / posts | 25 | c | posts are part of the wall line; `column` would sit inside the wall poché; not written |
| Dashed beams overhead (5 pairs) | other (overhead beams) | 5 | c | no overhead/dashed line form; not written |
| Roof overhang (dashed) and trellis overhang (dashed) | other (roof outline) | 2 | b | one `roof polygon`; the trellis (open) and the solid roof are merged; values scaled |
| Boulder edging along the approach | other (landscape) | 1 | c | no form; not written |
| Dimension chains 77'-5" and 39'-1 1/4" (ft-in) | dimensions | 12 | b | `dims auto overall` prints metric overall chains; ft-in strings and the runs to deck/roof lines are not reproduced |
| Room names + clear-size labels, fixture notes with leaders | annotations | 25 | b | room `label`s kept; the printed size strings and leader notes are not reproduced |
| Section marks A, B, C | sheet | 3 | a | `section A\|B\|C … look …` between the printed markers |
| Title block, 1:32 scale, north arrow, scale bars | sheet | 1 | b | `title`, `scale 1:32`, `north up`, `paper A0` (the sheet is 36" x 24", not an ISO size) |

## Areas

| Room | Printed | Printed m² | ArchLang net m² | Δ % | Reason |
|---|---|---|---|---|---|
| Living & Dining | 28'-2 1/2" x 14'-1/8" (room label) | 36.72 | 36.47 | -0.7 | N-S centreline span scaled (167" clear vs printed 168 1/8") |
| Kitchen | 10'-4 6/8" x 11'-3/4" (room label) | 10.68 | 10.72 | +0.3 | scaled partition lines |
| Play Room | 13'-8 1/2" x 11'-1 3/4" (room label) | 14.20 | 14.26 | +0.5 | scaled partition lines |
| Master Bedroom | 11'-2 1/8" x 12'-3/8" (room label) | 12.49 | 14.31 | +14.5 | printed depth stops at the wardrobe front; the room is written to the wall behind it (wardrobe and the passage to the master bath inside) |
| Bath | 6'-9 7/8" x 5'-3 7/8" (room label) | 3.37 | 3.33 | -1.3 | one 127 mm partition thickness |
| Kids Bedroom 1 | 8'-7 3/8" x 7' (label printed "8'-7 3/8"-7'") | 5.60 | 5.24 | -6.5 | a 127 mm partition drawn where only cupboard ends stand, and depth to the folding-partition line |
| Kids Bedroom 2 | 8'-7 3/8" x 7' (as above) | 5.60 | 5.22 | -6.8 | as Kids Bedroom 1 |
| Master Bath | 6'-8 7/8" x 5'-5 1/2" (room label) | 3.42 | 3.37 | -1.4 | east wall line scaled; overall chain implies it 1.9" further west |
| Hall, 2 hanging spaces | not printed | | 3.05 / 1.40 / 1.43 | | |

## Diagnostics

Rejections that forced a geometry change: none. E_OPENING_NIB refused 15 relational openings (n=15); each was re-placed by point (`at (x,y) wall …`) at the same position and width, 0 mm moved. 14 were the glass-to-post / full-width conditions read below; 1 was mine (see the author row).

| Code | n | Reading | Note |
|---|---|---|---|
| E_OPENING_NIB | 14 | rule too strict for a real building | post-and-glass walls glaze from post to post and the accordion partitions span wall to wall: "the exterior wall derived from the rooms stands inside its span x 76–1722" (glass starts at the 3" corner post) |
| E_OPENING_NIB | 1 | real error (author) | master-bath door "runs past the end of the wall it can stand in there (x 17590–19380)": I measured `from start` from the master bedroom, not the shared edge |
| W_DRAWING_OVERFLOW | 1 | real error (author) | A1 at the printed 1:32 is 108 mm too narrow; paper changed to A0 (the sheet is 36" x 24") |
| W_FIXTURE_BACK_TO_ROOM / W_FOOTPRINT_TRANSPOSED | 12 | real error (author) | fixtures placed `at` without `rotate`; rotated to their walls |
| W_FURNITURE_OVERLAP | 1 | real error (author) | sink laid over a whole counter; counter split either side of the sink |
| W_SWING_OBSTRUCTED / W_DOORWAY_BLOCKED (kitchen door vs pantry) | 2 | real error (author) | door written 30" over a 28.1" clear opening; re-scaled to the posts, both warnings gone |
| W_OPENING_OVERLAP (first round) | 1 | real error (author) | entry door written 31" over 29.7"; corrected |
| W_OPENING_AT_JUNCTION | 15 | rule too strict for a real building | glass bays run from post to post, e.g. "its jamb at x 12403 is 21 mm from the face of the partition wall"; the accordion partitions and open hanging spaces are full-width by design |
| W_OPENING_OVERLAP | 1 | rule too strict for a real building | "leaving a 46 mm pier between them, under the 100 mm of a mullion": the entry door and side light share one 1.4" post (scaled 18 px) |
| W_DOOR_NEAR_CORNER | 1 | rule too strict for a real building | hall-to-play-room door fills the 34" hall end, "measures 62 mm (66 mm short)"; normal for a door closing off a passage |
| W_BEDROOM_NO_WINDOW | 2 | undecidable | the plan shows solid south walls for both kids bedrooms, which borrow light through the folding partitions from the glazed play room; a clerestory above the cut would not show |
| W_ROOM_MISSING_DEFINING | 1 | rule too strict for a real building | "furnished (wardrobe) but has no bed": HABS draws built-ins only; the wardrobe is a built-in, not loose furniture |
| W_DOOR_CLEARANCE | 1 | real error (building) | bath door "686 mm wide (under the 700 mm minimum)": scaled 27" between the jamb and the closet wall |
| W_PATH_TOO_NARROW | 2 | real error (building) | the bath door (626 mm clear) and master-bath door (677 mm clear) are narrower than 700 mm; both doors are scaled, about 27" and 29" |
| W_WC_SIDE_CLEARANCE | 2 | real error (building) | both WCs sit tight in a corner: centreline 348 mm and 320 mm from the side wall (scaled) |
| W_SWING_OBSTRUCTED | 1 | undecidable | master-bath door arc "3 mm short" of the WC: within the scaling error |
| W_DOORWAY_BLOCKED | 1 | real error (building) | the master-bath WC stands beside the door's approach ("leaves 46 mm"); the sheet draws the door arc ending at the WC |
| W_STAIR_NO_LANDING | 1 | undecidable | the north stair's foot is at grade, which the sheet does not draw ("floor ends 254 mm past the bottom step") |

Final `validate --strict`: not ok, 28 warnings.

## Notes

- The biggest gap here is placement: E_OPENING_NIB refuses every relational opening in a post-and-glass wall. Placing by point (`at (x,y) wall …`) keeps the geometry and turns each refusal into a W_OPENING_AT_JUNCTION warning, so a faithful plan of this house cannot pass `--strict`.
- The accordion partitions are the language's weakest point here: a folding door on a drawn wall line is not the same as a room divider that stacks open to almost the full width.
- Only 9 room sizes and 2 overall chains are printed. Everything inside is scaled. The printed room sizes match the scan within ~1", but the overall 63'-8 1/8" building run is ~1.9" shorter than the scaled east wall (765" vs 764 1/8" to the tick).
- Wall thickness is never printed. Scaled values range from 5.1" to 8.2" (kitchen south wall), which feeds the mixed-thickness row.
- No loose furniture is drawn, which matches the HABS convention. Written in all: 11 rooms, 9 doors (6 hinged, 1 double-acting written as hinged, 2 bifold), 3 openings, 11 windows, 19 fixtures, 5 outdoor pieces, 2 stairs, 1 roof, 3 sections.
