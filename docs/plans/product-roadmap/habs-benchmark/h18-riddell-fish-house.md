# h18 · Riddell Fish House, 245 West K Street, Benicia, Solano County, CA

- HABS survey: CA-2082 (sheet caption "HABS NO CA-2082-17"; LOC call number CAL,48-BENI,8-17), "FIRST FLOOR PLAN" — a HABS photograph (photo 17) of a historic ink plan, not a measured drawing
- Commons: https://commons.wikimedia.org/wiki/File:FIRST_FLOOR_PLAN_-_Riddell_Fish_House,_245_West_K_Street,_Benicia,_Solano_County,_CA_HABS_CAL,48-BENI,8-17.tif
- LOC: https://www.loc.gov/pictures/item/ca1088.photos.019332p
- Rights seen: Commons licence "Public domain", template PD-USGov-NPS.
- Building: Victorian house (date not printed); 1 storey on this sheet (back stair "UP" and "DOWN", main stair to an upper floor); frame; Benicia, northern California. Three-sided bays on the dining room, stair landing, studio and parlor; a semicircular bay in the hall.
- Drawing: historic hand-drawn plan, photographed; "Scale 1/4 in to one foot" written, no scale bar; dimensioned by ROOM SIZES ONLY (written in the rooms: Servant's Room 9'9" x 10'9", Kitchen 13'6" x 14', Pantry / "Breakfast Room 9'3" x 11'" (pencil, a later hand), Dining Room 12 x 18, Studio 14' x 18'2", Hall 11'6" x 11'6", Parlor 14' x 17', Landing 4' x 7', Porch 6' x 9'9"). No door leaves are drawn anywhere. Positions scaled from the 3840 x 4860 photo at 4.69 px/in, fixed so the Parlor's drawn clear size equals its printed 14' x 17'.
- Fixture: `h18-riddell-fish-house.arch` · author time ~40 min · compile rounds 4 (0 errors) · strict-validate rounds 3

## Elements

| Element on the sheet | Class | n | Tier | How written / why not |
|---|---|---|---|---|
| Exterior frame walls (~6 in scaled) | exterior walls | 1 ring | a | one `wall exterior … { … close }` of 24 vertices |
| Partitions (~4 in scaled) | interior walls | 15 | a | `wall partition` runs by id |
| Three-sided bays (dining, landing, studio, parlor) | non-orthogonal or curved walls | 4 | a | slanted segments in the ring; rooms as slanted `room polygon` |
| Semicircular hall bay | non-orthogonal or curved walls | 1 | a | `arc … radius … cw` in the ring and in the Hall polygon (first written without `cw`: bulged into the hall, author) |
| Servant's Room, Seat, two Pantries, Closet, Passage | rooms (rectangular) | 6 | a | 4-vertex `room polygon` (explicit walls) |
| Kitchen (with the back-stair well), Dining, Studio, Landing, Hall, Parlor | rooms (non-rectangular) | 6 | a | `room polygon` incl. bays / arc |
| Open plan: Dining, Studio, Hall, Parlor and the stair foot meet with wide gaps and stub walls, no wall between some | cased openings | 11 | b | every gap is a wall + `opening on <wall>`; where nothing is drawn (stair foot, passage ends) a partition is invented only to host a full-width opening: rooms connect only through an opening in a wall |
| Openings into slanted rooms | cased openings | — | b | `opening between` a slanted polygon room is E_ROOM_NOT_RECTANGLE, so every interior gap is hosted `on <wall id> at <run mm>` |
| Front entrance (hall) and kitchen-porch entrance; no leaves drawn | doors (hinged) | 2 | b | `door at (x,y) … wall exterior` of the drawn gap; hinge and swing undecidable from the sheet |
| Windows incl. bay windows (3 on the hall arc) | windows | 23 | a | `window at (x,y) … wall exterior` (point on the centreline); interior windows Pantry→Seat `on w_seatE` |
| Bays as a whole | bay or oriel windows | 5 | a | ring geometry + windows on each face |
| Arch across the parlor bay (dashed, overhead) and "ARCH" at the passage end | other (overhead arch) | 2 | c | no overhead-line form; the parlor bay is open to the parlor, the passage arch is a cased opening |
| Central chimney with two 45-degree corner fireplaces (dining, studio); hall fireplace; parlor fireplace with outside chimney | fireplaces / hearths / chimneys | 4 + 2 masses | b | `column` for each mass; `furniture fireplace` only turns 0/90/180/270, so the two corner fireplaces are drawn square to the chimney's south face |
| Back stair: DOWN (cellar) and UP flights side by side, tops cut by break lines; main half-turn stair with a 4' x 7' landing in the west bay | stairs | 3 | b | two straight `stair`; the main stair as a turning `stair { flight landing flight }` at one width (36 in) though the drawn flights differ (38 / 28 in); the DOWN flight's entry end is fixed by `dir down` (north), the sheet enters it from the kitchen (south) |
| Sink with drainboard, wash tub | kitchen and bath fixtures | 3 | a | `counter` "Drain", `kitchen_sink`, `laundry_sink` "Tub" |
| Seat in the glazed strip west of the pantries; seat in the hall under the landing | built-ins | 2 | b | `counter` labelled "Seat" and `bench`; no built-in-seat symbol |
| Closet off the studio; small closet at the head of the main stair | built-ins | 1 + 1 | b | closet as a room (a); the stair-head closet is left out (it sits in the cut flight) |
| Front porch on posts, back porch | porches / verandas / open roofed space | 2 | b | `outdoor deck` labelled; no roofed-outdoor form; porch rails/side walls lost |
| Front steps, back steps | outdoor ground | 2 | b | `outdoor paving`, treads not drawn |
| Porch posts | columns / posts | 2 | a | `column` |
| Written room sizes | dimensions | 9 | c | the language has no room-size label form; recorded in the Areas table |
| Room names (typed) + pencil "Breakfast Room" over the pantry; "PASSAGE" written vertically | annotations | 12 | b | labels; the pencil relabel is folded into "Pantry (Breakfast Rm)"; "PASSAGE" shortened to "Pass." (no vertical label; the full word overprinted the walls: W_ANNOTATION_OVERLAP) |
| Caption "FIRST FLOOR PLAN", "Scale 1/4 in to one foot", HABS photo number | sheet | 1 | b | `title`, `north up` (no arrow on the sheet), `paper A3 portrait` auto-fit 1:100: the written 1/4" scale is not reproduced |

## Areas (printed clear size vs `describe` net_area_m2)

| Room | Printed | Printed m² | ArchLang net m² | Δ % | Reason |
|---|---|---|---|---|---|
| Servant's Room | 9'9" x 10'9" (room label) | 9.74 | 9.49 | -2.6 | sketch not to scale (drawn 9'6" N-S) |
| Kitchen | 13'6" x 14' (room label) | 17.56 | 19.74 | +12.4 | the room polygon includes the back-stair well (about 6' x 6'), which the printed size leaves out |
| Pantry / Breakfast Room | 9'3" x 11' (pencil label) | 9.45 | 8.78 | -7.1 | ArchLang = both pantries + seat strip (3.16 + 3.53 + 2.09); which area the pencil size means is undecidable |
| Dining Room | 12 x 18 (room label) | 20.07 | 16.96 | -15.5 | drawn 11'10" N-S and about 19' E-W with the bay, less the chimney corner; the written size and the sketch disagree |
| Studio | 14' x 18'2" (room label) | 23.63 | 21.01 | -11.1 | drawn 12'10" N-S; the sketch and the written size disagree |
| Hall | 11'6" x 11'6" (room label) | 12.29 | 17.96 | +46.1 | the Hall polygon also holds the stair foot / circulation north of it and the semicircular bay; the printed square is only the part south of the landing |
| Parlor | 14' x 17' (room label) | 22.11 | 23.82 | +7.7 | calibration room: its rectangle is 14'1" x 16'11"; the polygon adds the three-sided bay |
| Landing | 4' x 7' (label) | 2.60 | 6.23 | +139.6 | the Landing room holds both flights as well as the 4' x 7' landing (the `stair` landing piece is 46" x 77") |
| Porch (front, outdoor) | 6' x 9'9" (label) | 5.44 | 5.63 | +3.6 | `outdoor` area, not a room (describe `outdoor[]`); drawn 10'3" x 5'11" |

## Diagnostics

Rejections that forced a geometry change: none. (E_ROOM_NOT_RECTANGLE was met in a probe: `opening between` a slanted polygon room is refused, so all interior openings are hosted on wall ids; no geometry changed.)

| Code | n | Reading | Note |
|---|---|---|---|
| W_WINDOW_OFF_WALL | 3 | real error (author) | the hall arc was written without `cw` and bulged into the hall, so the three arc windows were off it. |
| W_OPENING_AT_JUNCTION | 1 | real error (author) | the passage openings were 1" wider than its clear (29 vs 28); corrected. |
| W_OPENING_OVERLAP | 2 | real error (author) | arc-window widths (not resolvable on the photo) guessed at 24" left 29 mm piers; set to 20". |
| W_ANNOTATION_OVERLAP | 1 | real error (author) | "Passage" did not fit a 0.67 m² room; shortened to "Pass." (the sheet writes it vertically). |
| W_OPENING_AT_JUNCTION | 2 | rule too strict for a real building | the passage is open full width at the kitchen end and arched full width into the studio; a wall-to-wall arch has no jamb nib by design. |
| W_OPENING_AT_JUNCTION | 2 | undecidable | Dining→Hall and Studio→Hall gaps leave 76 mm to the next wall face on the scaled sketch; the sheet's precision (about +-2 in) cannot say whether the real nib is under 100 mm. |
| W_OPENING_AT_JUNCTION | 4 | undecidable | bay windows (dining, landing) run to within 7-64 mm of the bay corners as drawn; the sketch does not resolve the corner posts. |
| W_ROOM_MISSING_DEFINING | 2 | rule too strict for a real building | Kitchen (no stove) and Dining Room (no table): the historic plan draws only fixed work (sink, tub), never loose furniture or a range. |
| W_FLOOR_UNASSIGNED | 1 | rule too strict for a real building | the 4.66 m² "unassigned floor" is the central chimney mass (written as a `column`), which has no floor. |
| W_ROOM_DISCONNECTED | 1 | undecidable | the glazed "Seat" strip has no gap drawn into it; how it was entered (perhaps through a pantry window-door) the sheet does not say. |
| W_STAIR_NO_LANDING | 1 | undecidable | the back-stair UP flight ends at the north wall on this sheet; its head (winders or a turn) is past the break line. |

Final `validate --strict`: not ok, 13 warnings.

## Notes

- This sheet is a photograph of a historic architect's plan, not a HABS measured drawing: the written room sizes and the drawn geometry disagree by up to 16 % (Dining, Studio), so no single scale satisfies every label. The fixture keeps the drawn geometry and reports each written size in the Areas table.
- The one real expressiveness gap here is connectivity in an open plan with slanted rooms: rooms connect only through an opening in a wall, and `between` refuses slanted polygons, so the author invents hosting walls and places every opening by run length on a wall id.
- Bays and the semicircular bay are fully expressible (slanted ring segments, `arc … cw`); arc direction is easy to get backwards (`cw` needed for a west bulge drawn south-to-north).
- `dims auto overall` printed the height as "16456.06" (a fractional mm from the arc extent) while the width prints "11531".
- Corner (45-degree) fireplaces cannot be written: `furniture` turns only in quarter turns.
