# h21 · W. Arms House, 648 Wick Avenue, Youngstown, Mahoning County, OH

- HABS survey: OH-2479 (title block "SURVEY NUMBER OH-2479"; LOC item oh1934), sheet 4 of 13, "Second Floor Plan"
- Commons: https://commons.wikimedia.org/wiki/File:Second_Floor_Plan_-_W._Arms_House,_648_Wick_Avenue,_Youngstown,_Mahoning_County,_OH_HABS_OH-2479_(sheet_4_of_13).tif
- LOC: https://www.loc.gov/pictures/item/oh1934.sheet.00004a
- Rights seen: Commons licence "Public domain", template PD-USGov-NPS
- Building: large masonry house, now a museum ("Exhibit Space" with the historic room use in brackets); no date printed on this sheet; this sheet is the second floor of a multi-storey house; masonry (hatched brick/stone walls, 1'-6" exterior); Ohio (Midwest). W. Arms House Project 2007, Kent State University; 2007 Charles E. Peterson Prize entry, first place.
- Drawing: CAD, 1/4" = 1'-0", feet and metric scale bars, north arrow up; full exterior chains on all four faces (N 18 segments + 72'-5 3/4", S 13 + 71'-9 7/8", W 12 + 77'-7 5/8", E 13 + 78'-8 1/2"; each chain sums to its overall within 1/4") plus room-size labels; no interior chains, so interior walls are SCALED (~26.4 px/ft on the 3840 px copy, +-3").
- Fixture: `h21-arms-house.arch` · author time ~50 min · compile rounds 3 (2 with errors) · strict-validate rounds 1 (+1 trial of a U-stair, refused)

## Elements

| Element on the sheet | Class | n | Tier | How written / why not |
|---|---|---|---|---|
| Exterior masonry walls 1'-6" | exterior walls | 1 ring | a | `walls from rooms exterior 457 …` |
| Brick partitions (~1'-0", scaled) | interior walls | ~14 | a | `partition 305` |
| Thin frame partitions around closets (~4–6") | mixed wall thickness | ~10 | c | closets merged into larger rooms ("Closets", "Passage + closets"); their thin walls are not written |
| Pilasters / wall thickenings at window piers (N wall of the NE bedroom; the east "bay" 1'-8 5/8" proud from 37'-10 1/2" to 59'-5", chain) | other (wall projections) | ~6 | c | one thickness per ring; projections not drawn, the east windows sit in the plain wall |
| Six labelled rooms (Servant Bed Room, Bed Room x2, Office, Sitting Room, Bath Rooms) + hall, back-stair hall, passage, 2 closet groups | rooms (rectangular) | 8 | b | rectangles on scaled centrelines; closet groups merged |
| Servant bed room + open back hall; NE bedroom wrapping the closets; central stair hall | rooms (non-rectangular) | 3 | b | rectilinear `room polygon`; the servant room's north alcove and closet (x 14–30 ft, y 1.7–7.4 ft) left out |
| Hinged doors (leaf + arc) | doors (hinged) | 8 | a | `door between … at … from start/<room>.<edge>` |
| Office–hall south door, bath–hall door | doors (hinged) | 2 | b | refused by `E_OPENING_NIB`; moved 122 and 137 mm north (Diagnostics) |
| Doorless openings (hall–bedroom, hall–sitting, sitting–bedroom) | cased openings | 3 | a | `opening between` |
| Doorless openings hall–bedroom S, servant room–hall | cased openings | 2 | b | refused by `E_OPENING_NIB`; narrowed 153 mm, moved 47 mm (Diagnostics) |
| Closet and WC doors inside the merged closet groups | doors (hinged) | ~6 | c | partial: left out with the closets |
| Windows (double-hung, in deep reveals) | windows | 12 | a | `window on <room>.<edge> at … from start`, positions from the printed chains |
| North window over the hall (printed 7'-7"), servant room south window | windows | 2 | b | refused by `E_OPENING_NIB`; narrowed 239 mm, moved 3 mm (Diagnostics) |
| Sitting-room fireplace (chimney mass in the west wall) | fireplaces / hearths / chimneys | 1 | b | `fireplace against sitting.left`, sized; the chimney mass is not drawn |
| Chimney mass north of the office | fireplaces / hearths / chimneys | 1 | c | no firebox drawn; left out |
| Back stair: two flights joined by winders at the head (U-turn) | stairs | 1 | b | two straight `stair`s; one turning stair with two winder quarters is refused (`E_STAIR_PIECES`: "must alternate flights and landings: piece 3 is a landing") |
| Main straight stair in the central hall | stairs | 1 | a | `stair … dir down` (direction not printed) |
| Built-in shelf/closet outlines (NW alcove box, closets) | built-ins | ~5 | c | partial: left out |
| Overall + segment chains, ft-in with 1/8" fractions | dimensions | 60 | b | `dims auto overall` prints mm; the fractional chains are not reproduced |
| "Exhibit Space (historic use) W x D" labels, notes | annotations | 6 | b | name + historic use as `label`; the size line dropped |
| Title block, north arrow, scale bars (feet + metric) | sheet | 3 | b | `title`, `north up`, auto bar (metric); 1/4" = 1'-0" not kept (auto 1:100 on A2) |
| Other floors (sheet shows only the 2nd floor) | multi-floor on one sheet | 0 | a | single storey written |

## Areas

| Room | Printed | Printed m² | ArchLang net m² | Δ % | Reason |
|---|---|---|---|---|---|
| Exhibit Space (Servant Bed Room) | 28'-7" x 16'-8" (label) | 44.26 | 53.25 | +20.3 | written polygon includes the open back hall east of the label's rectangle (~9.8 m²) |
| Exhibit Space (Bed Room), NE | 19'-3" x 20'-1" (label) | 35.92 | 36.52 | +1.7 | polygon includes the strip east of the closets |
| Office (Bed Room) | 11'-4" x 15'-11" (label) | 16.76 | 16.15 | -3.6 | scaled walls |
| Exhibit Space (Sitting Room) | 18'-6" x 21'-1" (label) | 36.24 | 33.07 | -8.7 | east wall projection (1'-8 5/8") not drawn; scaled west wall |
| Exhibit Space (Bath Rooms) | 17'-1" x 11'-11" (label) | 18.91 | 17.53 | -7.3 | scaled walls |
| Exhibit Space (Bed Room), S | 17'-10" x 27'-1" (label) | 44.87 | 44.66 | -0.5 | |
| Hall, Back stair, Passage + closets, Closets (x2) | not printed | | | | |

## Diagnostics

Rejections that forced a geometry change (all `E_OPENING_NIB`, "is refused, not moved"):
- office–hall south door moved 122 mm north (jamb 30.5 mm from the hall/bath partition face; needs 152.5 mm);
- bath–hall door moved 137 mm north (jamb 15.5 mm from the hall/bedroom partition);
- servant room–hall opening moved 47 mm north (jamb 105.5 mm from the servant/passage partition);
- hall–south bedroom opening narrowed 153 mm and re-centred (the hall/bath partition "stands inside its span");
- north window over the hall (printed 7'-7", between chain points 40'-5" and 48'-0") narrowed 239 mm to 2072 mm: the printed chain leaves 7 3/8" (187 mm) to the wall jog, the rule wants 228.5 mm ("half the 457 mm wall"), and the scaled partition on the other side wants 228.5 mm too;
- servant room south window (printed 3'-2 7/8" at 22'-6 7/8") moved 3 mm west (jamb 225.5 mm, needs 228.5 mm).

| Code | n | Reading | Note |
|---|---|---|---|
| E_OPENING_HOST_AMBIGUOUS | 3 | real error (author) | "share 2 edges … `at F(2.6) from start` does not say which": rewritten `from <room>.<edge>` |
| W_ROOM_NO_FIXTURE | 1 | undecidable | "Bathroom "Exhibit Space (Bath Rooms)" has no fixtures": the sheet names the historic use but draws no fixtures in today's exhibit space; `uses bath` follows the bracketed name |
| W_DOOR_CLEARANCE | 1 | rule too strict for a real building | "Door is 671 mm wide": the scaled 2'-2" door from the bath rooms to the WC/closet group; narrow closet doors are normal in a house of this age (width scaled, not printed) |
| W_NO_ENTRANCE | 1 | rule too strict for a real building | "The plan has no exterior door": this sheet is the second floor, reached by the stairs; an upper storey drawn alone has no entrance |
| W_STAIR_NO_LANDING | 1 | rule too strict for a real building | "has no landing at its head … 198 mm short": the real head is a winder turn into the second flight, which the language refuses (`E_STAIR_PIECES`), so the flights are written apart |

Final `validate --strict`: not ok, 4 warnings.

## Notes

- Partial: NW alcove and closet off the servant room, the closets between the bedrooms (3, merged into one), passage closets, WC/closet group (merged), and the chimney mass north of the office.
- `E_OPENING_NIB` changed 6 of 29 openings; the north window case is set by PRINTED chain values (7 3/8" of wall to a jog), not by my scaling.
- A U-turn stair with winders at both quarters (common in 19th-c. back stairs) cannot be written: one turning stair must alternate flights and landings.
- Upper-floor sheets drawn alone always trip `W_NO_ENTRANCE`.
