# h23 · Pearlman Cabin, Idyllwild, Riverside County, CA

- HABS survey: CA-50 (title block "CA-50", "SHEET 4 OF 12 SHEETS"; LOC item ca3942, sheet 00004a), sheet 4 of 12, "Dimensional Floor Plan"
- Commons: https://commons.wikimedia.org/wiki/File:DIMENSIONAL_PLAN_-_Pearlman_Cabin,_52820_Middleridge_Drive,_Idyllwild,_Riverside_County,_CA_HABS_CA-50_(sheet_4_of_12).png
- LOC: https://www.loc.gov/pictures/item/ca3942.sheet.00004a
- Rights seen: "Public domain" (PD-USGov-NPS), as in the Commons file page
- Building: modern cabin, built 1957 (Commons/LOC notes; not printed on this sheet); 1 storey on this sheet; frame (10" curved wall, 6 7/8" and 4" wing walls, tapered wood columns); southern California mountains.
- Drawing: "1/4" = 1'-0"" + scale bar; dimensioned with grid lines W4…E4 / N4…S2 at 10'-0" plus many local chains, angles (17°, 23°) and one radius ("R 15'-3 1/8""). Drawn by William S. Clerk Solares (title block; the Commons file page spells it "Clere"); 2012 Peterson Prize entry.
- Fixture: `h23-pearlman-cabin.arch` · author time ~11 min (sub-agent run time as measured by the coordinating executor; the agent reported ~75) · compile rounds 4 (1 with 3 errors, 1 with 3 errors) · strict-validate rounds 5
- **Partial**: the 6" cavity/chase strip inside the wing's NW wall, the linen closet beside the shower, the storage label's room, the kitchen counter's second leg, the deck's 1'-0" inner edge line, the tree hatch and the step "DN" are not written (see Elements). Vertex positions are scaled from the printed 10'-0" grid (grid bubbles located on the 14388 px scan: 99.8 px/ft), about ±25 mm; local chains were not reconciled one by one.

## Elements

| Element on the sheet | Class | n | Tier | How written / why not |
|---|---|---|---|---|
| Curved 10" wall round the living area ("10" THICK WALL TYP.", "R 15'-3 1/8"") | non-orthogonal or curved walls | 1 | a | `wall … { (x,y) arc (x,y) radius R ccw major }`, 203° sweep, centre on W0/N0; R = printed inner radius + 5" |
| Glazed wall between the tapered columns (zig-zag, 7 straight runs) | non-orthogonal or curved walls | 1 | b | straight polyline wall, thickness 51 (not printed, scaled ~2"); each run filled by one `window fixed` (widths scaled) |
| Angled bedroom/bath wing, exterior "6 7/8" THICK WALL TYP." | exterior walls | 1 | a | one polyline wall, 175 mm, vertices scaled |
| Wing interior "4" THICK WALL TYP." (bath, shower box, bedroom door wall, hallway door wall) | interior walls | 4 | b | partition polylines, 102 mm; the shower box and linen-closet walls simplified to one run |
| Three printed thicknesses (10", 6 7/8", 4") + T-shaped fireplace wall | mixed wall thickness | 1 | a | one wall statement per thickness |
| T-shaped wall at the deck (bar + stem into the curve) | other (fin wall) | 1 | b | bar as a 175 mm straight wall (thickness scaled ~7"); stem = start of the curved wall |
| Open Living Area (incl. kitchen and vestibule, no walls between them on the sheet) | rooms (non-rectangular) | 1 | b | `room polygon` with one `arc` vertex; KITCHEN, VESTIBULE and STORAGE labels are not separate rooms (no walls on the sheet; label leaders undecidable) |
| Bedroom/Storage Room, Bathroom, Hallway (all at ~54° and ~30°) | rooms (non-rectangular) | 3 | a | `room polygon` on wall centrelines |
| 6" cavity strip inside the wing's NW wall ("DN" + "4'-3 1/2"" at its end) | other (chase / step) | 1 | c | left out; the strip is outside every room; "DN" step to the vestibule not written (no single-step form) |
| Pair of leaves in the curved wall onto the entrance landing | doors (other kinds) | 1 | b | `door double on curve` (double allowed on an arc); opening width scaled 1522, leaf widths not printed |
| Door living ↔ deck (single leaf hinged at the T wall) | doors (hinged) | 1 | b | `door on glass`, width 1650 scaled (no printed width; could be a pivot door) |
| Bedroom, bathroom and hallway/vestibule doors | doors (hinged) | 3 | b | `door on <wall> at` by point/run; widths scaled. `door between` rejected (E_ROOM_NOT_RECTANGLE, see Diagnostics) |
| Windows in the curved wall, "52 1/2" x 25 1/2" WINDOW TYP." | windows | 8 | a | `window on curve at <run>` width 1334 (printed); one short unit by the NE pier scaled 500 |
| Bedroom ribbon window (4 units), bath window, vestibule glazing | windows | 3 | b | written as one window each, widths scaled; the 4 mullioned units are one opening |
| Bath fixtures: WC, wash-basin in cabinet, shower | kitchen and bath fixtures | 3 | b | `wc`, `basin`, `shower` placed `at`, axis-aligned; `against` the 54° partition rejected (E_FURN_AGAINST), so each sits ~150 mm off the wall and unrotated |
| Kitchen counter (L, curved leg) | built-ins | 1 | b | one `counter` 600x1775 axis-aligned; the second leg and the curve lost |
| Built-in book shelf (at ~25°, against the curve) | built-ins | 1 | b | `bookshelf` 1700x420 axis-aligned; the 25° turn and the contact with the curve lost (`rotate` is quarter-turn only) |
| Fireplace hearth (curved band inside the wall) + chimney flue outside | fireplaces / hearths / chimneys | 2 | b | one `fireplace` rectangle for the hearth; the curved hearth shape and the chimney mass outside the wall not drawn |
| Tapered wood columns ("SEE COLUMN SCHEDULE FOR DIMENSIONS") | columns / posts | 6 | b | `column` squares, diameters scaled 200–343 mm; round and tapered lost |
| Deck (fan-shaped, curved west edge, "17°"), 1'-0" inner line | porches / verandas / open roofed space | 1 | b | `outdoor deck polygon`; the curved west edge is a 2-segment chord (outdoor has no `arc`); inner 1'-0" line omitted |
| Entrance landing outside the double door | outdoor ground | 1 | a | `outdoor paving polygon` (scaled) |
| "HATCH ON DECK FOR EXISTING TREE" 2'-4" x 2'-4" | other (tree hatch) | 1 | c | left out (an outdoor patch over the deck would overlap); recorded in notes |
| Grid lines W4…E4 / N4…S2 at 10'-0" | dimensions | 1 | b | `axes { x at … y at … }` at 3048 mm; labels print 1…9 / A…G (GB/T style), not W4…E4 / N4…S2 |
| Local chains, angles (17°, 23°), radius | dimensions | ~45 | b | `dims auto overall` + the auto R leader ("R4778"); ft-in chains and angle dims not reproduced |
| Room labels, wall-type notes, leaders | annotations | ~14 | b | room labels and `notes`; leader notes ("TYP." etc.) not drawn |
| Title block, 1/4" = 1'-0", north arrow (up), scale bar | sheet | 1 | b | `paper A1 landscape`, `scale 1:50` (1:48 printed), `north up`, `title` |

## Areas

| Room | Printed | Printed m² | ArchLang net m² | Δ % | Reason |
|---|---|---|---|---|---|
| Open Living Area | not printed | | 72.91 | | |
| Bedroom/Storage Room | not printed | | 13.58 | | |
| Bathroom | not printed | | 3.29 | | |
| Hallway | not printed | | 2.30 | | |

## Diagnostics

Rejections that forced a geometry change:
- E_ROOM_NOT_RECTANGLE, 3: "Door … is placed `between` "hall", a polygon room with an edge that is neither horizontal nor vertical". The three wing doors were rewritten `on <wall> at`. Position unchanged (same centre), no geometry change.
- E_FURN_AGAINST, 3: "segment 5 of wall "bathw" is not axis-aligned (placement supports quarter-turns only)". WC, basin and shower were moved to `at` placements, each about 150 mm off the 54° partition (perpendicular) and turned to the axes (printed turn ~36° lost).

| Code | n | Reading | Note |
|---|---|---|---|
| W_SCALE_OVERFLOW | 1 | real error (author) | A2 at 1:50 too small for the 17.0 x 15.3 m building; changed to A1 (the sheet itself is 36x24" ≈ A1). |
| W_WALL_END_SHORT | 1 | real error (author) | The glazed wall ended 22 mm short of the wing wall (scaled end on the outer face); moved onto the wing centreline. |
| W_ROOM_NOT_ENCLOSED (first round) / W_FURNITURE_OVERLAP / W_FURN_CLEARANCE | 3 | real error (author) | Bath vertices 12–33 mm off the wing centreline, and furniture `at` taken as a centre (it is the top-left); corrected. |
| W_ROOM_NOT_ENCLOSED | 1 | undecidable | "~1609 mm of its perimeter has no wall" = exactly the bath's NW edge (17073,6362)→(18024,5064), which lies on the wing wall's centreline to within 1 mm by calculation; the bedroom edge on the same wall run raises nothing. The cause is not visible from the CLI. |
| W_FIXTURE_FLOATING | 4 | rule too strict for a real building | The WC, basin and shower sit against a 54° partition on the sheet, and the counter against an angled counter return. `against` an angled wall is refused (E_FURN_AGAINST), so no placement can satisfy the rule. |
| W_FURNITURE_WALL_COLLISION | 1 | real error (author) | An axis-aligned 600x600 shower in a ~36°-rotated 2'-7" box cannot clear the walls: a modelling loss, not a building fault. |
| W_SWING_OBSTRUCTED | 1 | real error (author) | The WC is 26 mm inside the bath door swing only because the language turned it to the axes; the sheet shows it clear of the swing. |
| W_DOOR_CLEARANCE | 1 | undecidable | Bath door 560 mm (scaled). The doorway between the WC box and the shower box measures 658 mm between wall centrelines (scaled), so a narrow door is plausible, but no width is printed. |
| W_PATH_TOO_NARROW | 1 | undecidable | It follows from the same scaled 560 mm bath door. |
| W_OPENING_AT_JUNCTION (deck door) | 1 | rule too strict for a real building | The sheet hinges the deck door leaf directly at the T wall and puts the other jamb at a column, with no nib; the curved wall's stem starts at the same point. |
| W_OPENING_AT_JUNCTION (vestibule glazing) | 1 | rule too strict for a real building | The glazing frame butts the last 10" pier on the sheet (crop of the NE pier); a glazed wall needs no 100 mm nib. |
| W_OPENING_AT_JUNCTION (bath window, hallway door) | 2 | undecidable | Jambs 28–71 mm from a meeting face; the window and door widths are scaled, so the sheet does not settle whether there is a nib. |
| W_FLOOR_UNASSIGNED | 1 | real error (author) | "5.94 m² of walled floor, behind the walls of Open Living Area". The SVG shows a long mitre spike where the curved wall's start and the glazed wall's start meet at an acute angle at the T, and it encloses a hatched wedge up to column C4. The spike is drawn by the language, not the building; it is filed as author because the author chose that junction (both walls end on one point). It was not changed, because moving the joint would move the deck door. |
| W_ROOM_OUTSIDE_SHELL | 1 | undecidable | "0.12 m² … up to 26 mm past their outer face". 26 mm = half of the scaled 51 mm glazed wall; the glass thickness is not printed. |
| W_LEAF_TOO_WIDE | 1 | undecidable | Deck door leaf scaled 1650 ("at most 1219 mm"). The sheet draws one leaf ~5'-5" long and gives no width; it may be a pivot door. |

Final `validate --strict`: not ok, 16 warnings.

## Notes

- The language wrote the hard part well: a 203° major-arc wall with eight hosted windows and a double door by run length (`on curve at <run>`), and an arc-edged room polygon whose area is exact. The arc was right on the first compile (bulge confirmed by the living bbox reaching y = 16964 ≈ centre + R).
- The binding limits here are angle, not curve. Every placement helper (`door between`, `furniture against`, `rotate`) is axis-only, so the 54°/30° wing loses all fixture fidelity (E_ROOM_NOT_RECTANGLE, E_FURN_AGAINST) and the angled book shelf loses its turn.
- Drawing artefact with no diagnostic: two wall ENDS meeting at an acute angle (the arc start and the glazed wall at the T) produce a mitre spike several metres long, and lint then reports it as unassigned walled floor (W_FLOOR_UNASSIGNED). Worth a card: cap the mitre, or diagnose the acute end-to-end join.
- `outdoor` has no `arc` vertex, so the fan-shaped deck's curved edge becomes chords. The radius "R 15'-3 1/8"" scales ~1.6" short of the drawn inner face (1537 px = 15'-4 3/4"); the printed value was used.
- Grid labels: `axes` letters/numbers follow GB/T (1…9, A…G bottom-up) and cannot print HABS "W4…E4 / N4…S2".
- Printed chains near the columns (e.g. "1'-4"" + "4'-8 5/8"" for C3–C4) do not match the grid-scaled column centres (6'-7") one to one; they likely measure faces rather than centres. Not reconciled, so the scaled centres are used.
- `dims auto overall` prints an overall of 18471 against `describe` `bbox_outer` 16983 (+1488 mm) and a fractional 15191.11 against 15288: the phantom outline of card RM9.37 (checked by the coordinating executor in review round 1; the fixture keeps the statement as authored).
