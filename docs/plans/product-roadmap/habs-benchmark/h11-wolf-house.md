# h11 · Wolf House, 3821 Arbor Way, Charlotte, Mecklenburg County, NC (floor plan only)

- HABS survey: NC-412 (title block "NC-412", "Sheet 1 of 1"; LOC call number HABS NC-412), sheet 1 of 1, "Floor plan, elevation, site plan and site plan section". Only view 2 "Plan, scale 1/8" = 1'" is written.
- Commons: https://commons.wikimedia.org/wiki/File:Floor_plan,_elevation,_site_plan_and_site_plan_section_-_Wolf_House,_3821_Arbor_Way,_Charlotte,_Mecklenburg_County,_NC_HABS_NC-412_(sheet_1_of_1).png
- LOC: https://www.loc.gov/pictures/item/nc0592.sheet.00001a
- Rights seen: Commons licence "Public domain", template PD-USGov-NPS
- Building: mid-century single-storey house (no date on the sheet; the addition diagrams show a "current project" and two earlier projects); timber frame with wood siding on a stone sill, exposed glulam beams, a stacked-slate chimney/party wall, slate floors in the walkway and kitchen; a detached storage building and an open carport; Piedmont NC. Sheet is a 2011 Leicester B. Holland Prize entry, drawn by C. Derek Boesch.
- Drawing: CAD, plan at 1/8" = 1'-0" (1:96) with a graphic scale. Dimensioned by overall chains only (26'-7", 64'-9", 88'-3" E-W; 52'-7 1/2", 32'-8 1/2", 10'-0" N-S) plus clear-size labels in six rooms. Everything else is scaled from the full-resolution scan (the full-resolution Commons file, 4.16 px per inch). The plan is small on the multi-view sheet. No north arrow on the plan (the site plan has one, at another rotation), so no `north` is written.
- Fixture: `h11-wolf-house.arch` · author time ~50 min · compile rounds 6 (round 1: 40 errors, one cascade) · strict-validate rounds 4

## Elements

| Element on the sheet | Class | n | Tier | How written / why not |
|---|---|---|---|---|
| Frame exterior walls (scaled ~6.5"), partitions (~5") | exterior walls | 1 ring | a | `walls from rooms exterior 165 partition 127` |
| Stacked-slate chimney spine (scaled 38") between family room, dining room and kitchen; 11.6" storage-building walls | mixed wall thickness | 2 | b | `between … thickness 965`; the spine's firebox and jogged outline are drawn as a straight 38" wall |
| Rectangular rooms: bath, bedrooms x2, master bath, its closet, utility closet, dressing closet, 2 closets, dining, kitchen, storage | rooms (rectangular) | 12 | a | rectangles on scaled centrelines |
| Master bedroom (dressing-closet notch), family room (L round the bedroom-wing hall and the entry), hall | rooms (non-rectangular) | 3 | a | rectilinear `room polygon`s; the printed family-room size is the overall extent |
| Hinged doors | doors (hinged) | 7 | a | relational where accepted; 5 placed `at (x,y) wall …` after E_OPENING_NIB |
| Double entry doors, double storage doors, bifold dressing-closet doors | doors (other kinds) | 3 | a | `door double` x2, `door bifold` |
| Cased openings: dressing closet to the master, closets, family room to dining room, dining room to kitchen beside the spine | cased openings | 7 | a | `opening` x5 (4 placed by point), `open between` x2 |
| Windows: master-bedroom glass between 4 posts, west windows in pairs, family-room glass, kitchen and dining glazing | windows | 25 | b | one `window` per bay; the posts and mullions are not drawn separately (see the W_OPENING_OVERLAP row) |
| Fireplace in the spine, raised hearth | fireplaces / hearths / chimneys | 1 | b | `fireplace` sized to the hearth; the firebox is cut into the spine on the sheet, but it is drawn as a block in front of the 38" wall |
| Bath: WC, corner shower (angled front), vanity; master bath: long vanity with basin | kitchen and bath fixtures | 4 | b | catalogued symbols; both basin units written as `basin` at the cabinet size (review round 1; first written `vanity`, the dressing table); the shower's angled front is drawn square |
| Kitchen L counter, back counter (no sink or range drawn on the sheet) | kitchen and bath fixtures | 3 | a | `counter` x3 |
| Built-in cabinets between the family room and the entry, coat-closet cabinet | built-ins | 2 | a | `counter` / `wardrobe`, labelled |
| Detached storage building (16'-3" x 8'-3") | separate buildings | 1 | b | a room `except`ed from walls-from-rooms with `wall … around [storage]` (E_ROOMS_NOT_TILING otherwise) |
| Open carport with 6 posts, roof outline dashed | porches / verandas / open roofed space | 1 | b | `outdoor paving` + 6 `column`s, scaled from the sheet at low precision (±2"); the roof outline is not drawn |
| Stone (slate) walk to the front door | outdoor ground | 1 | b | `outdoor paving` rectangle; the curving walk to the street is cut at 18' |
| Hipped-roof outline (dashed) over the house | other (roof outline) | 1 | c | not written: the ring of an L-shaped hipped roof with valleys could be a `roof polygon`, but its vertices are not dimensioned |
| Overall chains (ft-in) | dimensions | 6 | b | `dims auto overall` prints metric overall chains |
| Room names + six clear-size labels, materials note | annotations | 10 | a | room labels ("Dinning Room" as printed); materials as `notes` |
| Multi-view sheet (elevation, site plan, site-plan section, section detail, addition diagrams) | sheet | 5 | c | out of scope for the brief (plan only); ArchLang has no elevation/section-detail views |
| Title block, scale 1/8" = 1' | sheet | 1 | b | `title`, `scale 1:96`, `paper A2` (the plan alone; the 36" x 24" sheet holds five other views) |

## Areas

| Room | Printed | Printed m² | ArchLang net m² | Δ % | Reason |
|---|---|---|---|---|---|
| Master Bedroom | 18'10" x 19'6" (label) | 34.12 | 32.32 | -5.3 | the dressing closet's notch is cut out of the written polygon; the printed size is the nominal rectangle |
| Bedroom (middle) | 13' x 11'6" (label) | 13.89 | 13.80 | -0.6 | walls scaled |
| Bedroom (south) | 15'6" x 11'5" (label) | 16.44 | 16.89 | +2.7 | walls scaled |
| Family Room | 32'2" x 19'6" (label = overall extent of an L) | 58.27 | 48.79 | -16.3 | an L: the 32'-2" runs from the hall to the spine across the entry; the notch under the utility closet is not floor |
| Dinning Room | 15'1" x 11'5" (label) | 16.00 | 16.58 | +3.6 | the area under the kitchen opening beside the spine falls to the dining room |
| Storage | 16'3" x 8'3" (label) | 12.46 | 12.47 | +0.1 | thick walls scaled at 11.6" |
| Kitchen, baths, hall, closets, utility | not printed | | | | |

## Diagnostics

Rejections that forced a geometry change: none. E_ROOMS_NOT_TILING (1) forced a form change only: the detached storage building is `except`ed and walled with `around`. E_OPENING_NIB (18) refused relational openings; each was re-placed by point at the same position and width (0 mm), apart from the author errors below.

| Code | n | Reading | Note |
|---|---|---|---|
| E_ROOMS_NOT_TILING | 1 | rule too strict for a real building | "the rooms form 2 separate parts (… \"master\", \"storage\")": a detached outbuilding on the same plan is normal |
| E_OPENING_NO_SHARED_WALL | 35 | real error (author) | cascade from the tiling error (no walls were derived), cleared with it |
| E_OPENING_HOST_AMBIGUOUS | 2 | real error (author) | rooms sharing 2-3 edges need a datum edge through an end; `c3.top` still "meets 2 of them", so placed by point |
| E_OPENING_NIB | 15 | rule too strict for a real building | glass and doors run to the corners of a small frame house, e.g. "its span x 8730-10668 leaves a jamb 3.5 mm from the face of the exterior wall" |
| E_OPENING_NIB | 3 | real error (author) | the dining-room west wall was taken at its inner face (4.6" off); the hall-to-bath door and the kitchen's corner window were read 1" past the wall end |
| E_WALL_BETWEEN_OPEN | 1 | real error (author) | a hand-typed spine stub on an edge declared `open`; replaced by a 38" derived wall with an opening below the spine |
| W_FURNITURE_WALL_COLLISION / W_FURNITURE_OVERLAP | 3 | real error (author) | cabinets 32 mm and the coat closet 38 mm into walls (scaled 1"-1.5" too deep); basin laid over the counter (then a `vanity`, now a `basin` at the cabinet size); storage walls first written 4.6" (net +11%) |
| W_OPENING_AT_JUNCTION | 15 | rule too strict for a real building | jambs 2-73 mm from a meeting wall: glass and doors set tight to corners and to the chimney spine |
| W_OPENING_AT_JUNCTION | 3 | undecidable | the partition "stands inside its span" by 1, 12 and 21 mm: inside the ±0.5" scaling error |
| W_OPENING_OVERLAP | 9 | rule too strict for a real building | "leaving a 61 mm pier between them, under the 100 mm of a mullion": the sheet's paired and ganged windows share 1.5"-3" mullions or posts |
| W_PATH_TOO_NARROW (master bath door 27.6", its closet 25.4", closet 26.5") | 4 | real error (building) | 641 mm and 673 mm clear through scaled 2'-2" to 2'-4" openings |
| W_PATH_TOO_NARROW (storage) / W_DOOR_CLEARANCE | 2 | rule too strict for a real building | "one of its two leaves, 613 mm": a 4'-5" pair of storage doors opened together |
| W_DOOR_NEAR_CORNER | 1 | rule too strict for a real building | the bath door sits in the corner of the hall ("measures 0 mm"), as drawn |
| W_FIXTURE_FLOATING | 1 | rule too strict for a real building | the kitchen counter's L arm is a peninsula: "not against a wall" by design |
| W_ROOM_NO_FIXTURE (master bath) | 1 | real error (author) | "has no fixtures (WC, basin, shower…)": the basin unit was written as `vanity`, the catalogue's dressing table; rewritten as `basin` in review round 1, which clears it |
| W_ROOM_MISSING_DEFINING (master bath) | 1 | undecidable | after the `basin` correction: "is furnished (basin) but has no bathtub or shower"; the sheet draws nothing else in the master bath |
| W_ROOM_MISSING_DEFINING (bath: no basin) | 1 | real error (author) | the same word choice (`vanity` for the basin unit); cleared by `basin` in review round 1 |
| W_ROOM_MISSING_DEFINING (kitchen: no sink, no stove) | 1 | undecidable | the sheet draws counters only |
| W_ROOM_DISCONNECTED | 1 | undecidable | "Utility Closet … can't be entered": no door is legible on the sheet |

Final `validate --strict`: not ok, 38 warnings (39 before the review round 1 `basin` correction).

## Notes

- `walls from rooms` assumes one connected building. A detached outbuilding drawn on the same plan needs `except` + `around`, and first produced 35 cascade errors.
- E_OPENING_NIB again refuses most real glass-to-corner and door-to-corner conditions. Placing them by point keeps the geometry but moves them into 18 W_OPENING_AT_JUNCTION warnings.
- The basin units were first written `vanity`; in the catalogue that word is a dressing table, and `spec.llm.md` does not gloss it. Rewritten as `basin` in review round 1.
- With only six room sizes printed at 1:96, interior accuracy is about ±0.5"; three junction warnings sit inside that noise.
- Partial: the roof outline, the full walk to the street and the other five views on the sheet are not written.
