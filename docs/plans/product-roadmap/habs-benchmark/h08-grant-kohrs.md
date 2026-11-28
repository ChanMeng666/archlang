# h08 · Grant-Kohrs Ranch, Ranch House, Highway 10, Deer Lodge, Powell County, MT

- HABS survey: MT-39-A (title block "SURVEY NO. MT-39-A"; LOC call number HABS MONT,39-DELO,1-A-), sheet 2 of 5, "First Floor Plan"
- Commons: https://commons.wikimedia.org/wiki/File:First_Floor_Plan_-_Grant-Kohrs_Ranch,_Ranch_House,_Highway_10,_Deer_Lodge,_Powell_County,_MT_HABS_MONT,39-DELO,1-A-_(sheet_2_of_5).png
- LOC: https://www.loc.gov/pictures/item/mt0047.sheet.00002a
- Rights seen: Commons licence "Public domain", template PD-USGov-NPS
- Building: ranch house (Grant-Kohrs Ranch National Historic Site; date not printed on this sheet); first floor of a multi-storey house (stairs "UP" in both halls); construction not stated on the sheet (front block ~10" walls, rear wing ~12" walls hatched as masonry, partitions ~5"); Deer Lodge, Montana.
- Drawing: drawn by Seracuse Lawler & Partners 1979, inked by Richard J. Cronenberger 1982; scale 1/4" = 1'-0" / 1:48 (bar checked: 99.8 px per foot on the 14427 px scan); ft-in; **room sizes only** (17 room-size labels, no dimension chain). The plan is drawn sideways on a portrait sheet; written with the sheet's north arrow up.
- Fixture: `h08-grant-kohrs.arch` · author time ~60 min (over the box) · compile rounds 7 · strict-validate rounds 7 · **partial** (see Elements: closets, cellar flight, outdoor stonework, flues left out)

## Elements

| Element on the sheet | Class | n | Tier | How written / why not |
|---|---|---|---|---|
| Exterior walls (~10" front block, ~12" rear wing, scaled) | exterior walls | 1 ring | b | `walls from rooms exterior 254`: one ring thickness, so the 12" rear-wing walls are drawn 10" |
| Partitions 5", heavier interior walls 6"-12" (scaled) | interior walls | ~30 runs | a | `partition 128` + 21 `between A and B thickness …` overrides |
| Several wall thicknesses meeting on one room edge (bath/sitting 12" vs exterior 10"; partition 8" vs exterior 10" on one centreline) | mixed wall thickness | 3 | b | one centreline per room edge: the thinner/thicker wall moves the clear face 1" (sitting -0.2 %, vestibule -0.7 %) |
| Rooms with printed sizes + unprinted halls, store-room | rooms (rectangular) | 19 | a | rooms on centrelines; printed sizes via `fi(ft, in)`, the unprinted spaces take the remainder |
| Dining room with a canted (three-sided) bay | rooms (non-rectangular) | 1 | b | the bay is its own `room polygon` with a hand-written bay `wall` and a wide `opening` to the dining room, because `walls from rooms` refused the slanted room (see Diagnostics) |
| Canted bay walls | non-orthogonal or curved walls | 1 | a | `wall exterior … { 4 points }` |
| Doors (hinged), all positions scaled | doors (hinged) | 25 | a | `door at (x, y) … wall … hinge near start\|end swing into <room>` |
| Door between dining and sitting room drawn with a dashed leaf/arc | doors (other kinds) | 1 | b | `opening` 5'-3"; the dashed leaf (meaning not stated) is lost |
| 9'-3" opening music room / parlor; bay opening | cased openings | 2 | a | `opening` |
| Windows (scaled) | windows | 24 | a | `window at (x, y) … wall …` |
| Two windows on the bay's canted faces | windows | 2 | c | left out (time box) |
| Front hall stair (up, from the east) and back hall stair (up from the east; cellar flight DN from its west end in the same run) | stairs | 2 | b | two straight `stair … dir up`; the cellar flight sharing the back-hall run is left out (one flight per footprint) |
| S.W. Porch 23'-4" x 13'-2" (screened, posts), Flower House 22'-6" x 8'-0" (glazed) | porches / verandas / open roofed space | 2 | b | written as rooms (they have doors and printed sizes) with ordinary 10" walls; posts, screens and glazing are lost |
| Front porch (unlabelled size) and the long platform/walk in front of it | porches / verandas / open roofed space | 2 | b | front porch as `outdoor deck` (scaled); the platform outline left out |
| Stone retaining walls, curved stone stair, stone steps and landings at five doors, step blocks | outdoor ground | ~10 | c | left out (time box; curved stone walls have no ground form other than polygons of `outdoor`) |
| Closets: master-bedroom double-door closet, closets off the front hall (double doors), store-room subdivision | built-ins | 4 | c | left out; the store-room is written as one room over their footprint (partial) |
| Hatched flues/chimneys in walls (bath corner, parlor south wall, kitchen east wall, back hall) | fireplaces / hearths / chimneys | 4 | c | no "flue in a wall" form; left out |
| Dashed outlines round the vestibules, bay and porches (eaves/foundation, not labelled) | other (unlabelled dashed outlines) | 5 | c | meaning not stated; left out |
| Room-size labels | annotations | 17 | b | room `label` (name only); the printed size text is not drawn (ArchLang prints its own m²) |
| Title block, scale, north arrow | sheet | 3 | a | `title`, `scale 1:48` on `paper A1 landscape`, `north up` |
| Dimensions | dimensions | 0 | a | none on the sheet; none written |

## Areas (printed clear size vs `describe` net_area_m2)

| Room | Printed | Printed m² | ArchLang net m² | Δ % | Reason |
|---|---|---|---|---|---|
| Kitchen | 13'-6" x 21'-3" | 26.65 | 26.65 | 0.0 | — |
| Pantry | 6'-11" x 14'-11" | 9.59 | 9.59 | 0.0 | — |
| Dining Room (+ bay) | 24'-2" x 19'-3" (bounding size, 19'-3" to the bay's inner face) | 43.22 | 36.68 (33.49 + bay 3.19) | -15.1 | the label is a bounding size of a room with a canted bay; the bay outline is scaled |
| Sitting Room | 22'-6" x 21'-2" | 44.24 | 44.16 | -0.2 | north edge: one centreline for the 12" bath wall and the 10" exterior wall |
| Bath | 11'-3" x 10'-0" | 10.45 | 10.45 | 0.0 | — |
| Bedroom (NE) | 11'-3" x 14'-7" | 15.24 | 15.25 | 0.1 | rounding |
| Vestibule (N) | 11'-3" x 7'-9" | 8.10 | 8.04 | -0.7 | east edge shares the 8" partition's centreline but is a 10" exterior wall |
| Master Bedroom | 19'-4" x 13'-6" | 24.25 | 24.25 | 0.0 | — |
| Office | 13'-8" x 14'-9" | 18.73 | 18.73 | 0.0 | — |
| Music Room | 19'-4" x 10'-3" | 18.41 | 18.41 | 0.0 | — |
| Parlor | 19'-4" x 18'-0" | 32.33 | 32.32 | 0.0 | rounding |
| Bedroom (S) | 11'-0" x 16'-7" | 16.95 | 16.95 | 0.0 | — |
| Flower House | 22'-6" x 8'-0" | 16.72 | 16.72 | 0.0 | as printed; the drawn glazing line scales ~5'-8" wide, so the sheet's label and drawing disagree |
| Vestibule (W), Vestibule (E) | 7'-6" x 5'-8" each | 3.95 | 3.95 | 0.0 | — |
| S.W. Porch | 23'-4" x 13'-2" | 28.54 | 28.54 | 0.0 | — |
| Back Hall, Front Hall, Store-room, bay | not printed | — | 17.30, 12.04, 7.18, 3.19 | — | — |

## Diagnostics

Rejections that forced a geometry change:
- E_ROOM_NOT_RECTANGLE ×1 (+ E_WALL_BETWEEN_ROOM ×2): "`walls from rooms` derives walls from rectangular or rectilinear rooms only: "dining" is a polygon room with an edge that is neither horizontal nor vertical". Changed: the dining room became a rectangle and the canted bay a separate polygon room with a hand-written wall and an `opening` across its mouth (0 mm of geometry moved; the bay's open mouth became a 3.5 m opening with 254 mm + 128 mm of wall at each end).
- E_PARTITION_TOO_SHORT ×1: ""sitting" and "veste" share a run of 144 mm". Changed: the east vestibule (scaled position) moved 144 mm west so that its east wall is the sitting-room wall line.

| Code | n | Reading | Note |
|---|---|---|---|
| W_GRID_SNAPPED | 24 | real error (author) | "size 4305.5 … snapped … by `grid 1`": half-millimetre thicknesses (`mm(5)` = 127); thicknesses re-rounded to even mm. |
| W_DOOR_OFF_WALL / W_WINDOW_OFF_WALL / W_OPENING_OFF_WALL / W_SWING_ROOM_NOT_ADJACENT | 71 | real error (author) | knock-on of the rejected `walls from rooms` (no walls were derived); gone once the bay was split. |
| W_LEAF_ACROSS_DOORWAY | 1 | real error (author) | "the open leaf of the door to "Sitting Room" parks 172 mm in front of the door to "Store-room""; I had not written the hinge; the sheet hinges it on the south jamb (`hinge near end`), which clears it. |
| W_SWING_OVER_STAIR | 1 | real error (author) | front-hall stair scaled 1" into the music-room wall; set against the wall face, the warning went. |
| W_OPENING_AT_JUNCTION (bay mouth, kitchen/back-hall door) | 2 | real error (author) | jambs ran into wall junctions of my construction (bay walls) and of a scaled door position; bay opening narrowed, door moved 150 mm north. |
| W_OPENING_AT_JUNCTION (bay front windows) | 2 | rule too strict for a real building | "its jamb at x 9175 is 44 mm from the face of the exterior wall … needs at least 127 mm": the bay's two front windows sit at its corners with narrow corner posts, as drawn (scaled 55 mm and 104 mm). |
| W_HABITABLE_NO_WINDOW | 1 | rule too strict for a real building | "Dining room … has no window on any of its walls": its daylight comes through the bay (two windows), which is a separate room only because of E_ROOM_NOT_RECTANGLE; light through a 3.5 m `opening` is not counted. |
| W_ROOM_NO_FIXTURE | 2 | undecidable | "Kitchen … has no fixtures", "Bathroom "Bath" has no fixtures": the sheet draws no fixtures in either room. |
| W_PATH_TOO_NARROW | 1 | undecidable | "squeezes to 672 mm (28 mm below the 700 mm minimum) … door between "Front Hall" and "Store-room"": the store-room door is unprinted and scales 2'-5" ±1", so the 28 mm shortfall is within the scaling error. |

Final `validate --strict`: not ok, 6 warnings.

## Notes

- Room-size labels alone are enough to write 16 of 19 rooms at Δ 0.0 % when the unprinted halls absorb the slack; every opening, wall thickness and the hall/store-room sizes are scaled.
- The one canted bay is the most expensive element: `walls from rooms` refuses the whole plan over one slanted room, and the workaround (bay as its own room) costs a daylight warning and a bounding-size Δ of -15 %.
- One centreline per room edge cannot carry two wall thicknesses on that edge; the clear size then drifts by half the difference.
- Partial: closets, the cellar flight, flues, all outdoor stonework and the two canted-face windows are left out (time box).
