# h15 · 215 West Gwinnett Street (House), Savannah Victorian Historic District, Savannah, Chatham County, GA

- HABS survey: GA-1169-A (survey number per the LOC record; the title block spells it "Survey no. GA 1169A", "Sheet 2 of 2"; LOC call number HABS GA,26-SAV,53A-), sheet 2 of 2, "First Floor Plan, Parlor Level" + "Second Floor Plan"
- Commons: https://commons.wikimedia.org/wiki/File:First_Floor_Plan_and_Second_Floor_Plan_-_Savannah_Victorian_Historic_District,_215_West_Gwinnett_Street_(House),_Savannah,_Chatham_County,_GA_HABS_GA,26-SAV,53A-_(sheet_2_of_2).png
- LOC: https://www.loc.gov/pictures/item/ga0086.sheet.00002a
- Rights seen: Commons licence "Public domain", template PD-USGov-NPS
- Building: late-19th-century Savannah Victorian house (no date on the sheet; "Savannah Project 1979", drawn by Stephen H. Lauf); 2 storeys over a raised base (parlor level), a rear wing, a canted front bay on both floors, an enclosed side piazza (room H) and an open east piazza; timber frame; coastal Georgia.
- Drawing: ink, 1/4" = 1'-0" (metre bar 1:48). Dimensioned by overall chains only, to wall faces and bay corners (49'-8 3/4" twice, 58'-4", 51'-6", 33'-5", 18'-1"), and a clear-size label in every lettered room (A-P). Interior walls, doors and windows are not dimensioned: scaled from the 3840 px copy (2.215 px per inch, about ±0.5").
- Fixture: `h15-215-west-gwinnett.arch` · author time ~40 min · compile rounds 3 (0 errors) · strict-validate rounds 3

## Elements

| Element on the sheet | Class | n | Tier | How written / why not |
|---|---|---|---|---|
| Frame exterior walls (both floors) | exterior walls | 2 rings | a | one closed `wall exterior` polyline per storey (walls-from-rooms refuses the slanted bay, so every wall is typed) |
| Partitions, scaled 6.75", and the two 12"-13.7" pocket-door walls; 9" upper wall | mixed wall thickness | 3 kinds | a | `thickness` per typed wall |
| Canted front bay, both floors (three sides at about 56°) | non-orthogonal or curved walls | 2 | a | slanted segments in the ring; the bay room is a `room polygon` with slanted edges |
| Rooms D, G, F, C; N, P, O, K, L | rooms (rectangular) | 9 | a | rectangles on the typed centrelines |
| Rooms B and J (rectangle + canted bay), L-shaped piazza H, halls E+A and M+I | rooms (non-rectangular) | 5 | b | polygons; E/A and M/I are drawn as one open space with no wall, so each pair is written as one room and loses its two printed names |
| Enclosed side piazza (room H) with posts and glazing along 40'-4" | porches / verandas / open roofed space | 1 | b | a room with a 6" typed wall; partial: the glazing between ~13 posts and the posts themselves are not written |
| Open east piazza with columns; north back stoop | porches / verandas / open roofed space | 2 | b | `outdoor deck` labelled; 3 columns written as 10" `column`s; the stoop's 4 posts are not written |
| Hinged doors | doors (hinged) | 15 | a | `door at (x,y) wall <id>` (all walls are typed, so every opening is placed by point) |
| Bi-parting pocket doors D-C (5'-10") and C-B (8'-3"); double entrance doors | doors (other kinds) | 3 | b | `door pocket` (one leaf; the sheet's pairs slide both ways) and `door double` |
| Windows (sash centres and widths scaled) | windows | 29 | a | `window at (x,y) wall …` |
| Bay sashes (3 per floor, on the canted sides and front) | bay or oriel windows | 2 | a | three windows on the slanted segments of each bay |
| Fireplaces with hatched chimney breasts and hearths (D, C, B; N, K, J) | fireplaces / hearths / chimneys | 6 | b | `fireplace` blocks inside the rooms; the breasts that project into the piazza and the hearth outlines are not drawn |
| Main stair, straight flight with flared, curved bottom steps; seen again from above | stairs | 1 | b | `stair id=main` on both levels (dir up / dir down) with a `void` over the flight head; the curved flare is drawn straight |
| Piazza stair to grade (DN) | stairs | 1 | a | `stair … dir down` |
| Bath P: WC and a 5'-8" x 2'-6" fixture along the north wall | kitchen and bath fixtures | 2 | b | `wc` and `bathtub`; the second fixture is not labelled, and reading it as a tub is my inference |
| Counter with two dots in room G | built-ins | 1 | b | `counter`; what the dots are (sinks?) is not said |
| Roof planes of the two porches drawn on the upper plan | other (lower roofs seen from above) | 2 | c | no form for roof planes below the cut on an upper storey; not written |
| First + second floor | multi-floor on one sheet | 2 | a | `level 1`, `level 2`; the stair is one vertical connection |
| Overall chains (ft-in) | dimensions | 6 | b | `dims auto overall` (metric); the printed chains drive the ring |
| Room letters + clear sizes, title | annotations | 16 | b | `label`s (two pairs merged, see rooms row) |
| Title block, north arrow (rotated ~20°, heavy leg down), scale bars, trim line | sheet | 1 | b | `north down` (the ~20° tilt is lost), `scale 1:48`, `paper A1`, `title` |

## Areas

| Room | Printed | Printed m² | ArchLang net m² | Δ % | Reason |
|---|---|---|---|---|---|
| D | 16'-4" x 15'-3" (label) | 23.14 | 23.07 | -0.3 | walls scaled |
| E + A | 17'-4" x 6'-6" + 32'-11" x 9'-11" (two labels) | 40.79 | 40.29 | -1.2 | written as one room (no wall between them) |
| G | 8'-10" x 12'-4" (label) | 10.12 | 10.05 | -0.7 | walls scaled |
| F | 7'-9" x 11'-10" (label) | 8.52 | 8.68 | +1.9 | F's west wall stands ~7" east of E's; written on one line |
| C | 16'-4" x 16'-9" (label) | 25.42 | 25.53 | +0.4 | walls scaled |
| B | 16'-2" + 5'-10" bay x 16'-8" (label; the bay's area is not derivable) | 25.03 | 30.68 | +22.6 | printed m² is the rectangle only; ArchLang includes the canted bay |
| H | 40'-4" x 7'-2" (label) | 26.85 | 30.79 | +14.7 | the label gives the long leg; the polygon also holds the wider north end beside room D |
| N | 16'-11" x 15'-6" (label) | 24.36 | 23.32 | -4.3 | written on the first-floor wall lines; the printed upper room is ~7" longer N-S |
| M + I | 17'-7" x 6'-3" + 21'-9" x 9'-11" (two labels) | 30.25 | 30.47 | +0.7 | one room (no wall between them) |
| P | 8'-9" x 12'-3" (label) | 9.96 | 10.05 | +0.9 | walls scaled |
| O | 7'-8" x 12'-3" (label) | 8.73 | 8.68 | -0.5 | walls scaled |
| K | 16'-9" x 16'-9" (label) | 26.07 | 25.98 | -0.3 | walls scaled |
| L | 10'-6" x 10'-0" (label) | 9.76 | 9.31 | -4.6 | scaled 9'-10 3/4" x 10'-0"; the printed 10'-6" does not match the drawn walls |
| J | 16'-6" + 5'-10" bay x 16'-8" (label; bay not derivable) | 25.55 | 30.87 | +20.8 | rectangle only vs the room with its bay |

## Diagnostics

Rejections that forced a geometry change: none (every opening is placed by point on typed walls, so no E_OPENING_NIB can arise).

| Code | n | Reading | Note |
|---|---|---|---|
| W_BOUNDARY_NO_WALL | 2 | real error (author) | "\"Room E\" and \"Room A\" have no wall between them … one space": the sheet names two rooms over one open hall; merged into one room per floor (labels "Rooms E + A", "Rooms M + I") |
| W_ROOM_VIA_PRIVATE / W_BATH_VIA_BEDROOM | 4 | real error (author) | knock-on effects of the unmerged halls (the upper hall could not reach M); they went away after the merge |
| W_STAIR_NO_VOID | 1 | real error (author) | no well over the flight on the upper storey; `void` added (the sheet draws the rail returning at the well) |
| W_OPENING_AT_JUNCTION (E-F door, first round) | 1 | real error (author) | door centre misread by 4"; re-scaled from the jamb at the G/F wall |
| W_ROOM_DISCONNECTED | 1 | undecidable | room H "has no door or opening": the sheet draws none; the piazza is presumably entered through full-height sashes from C and B, which the plan does not mark as doors |
| W_POCKET_RUN | 2 | rule too strict for a real building | "needs 1867 mm of clear wall past the left jamb but only 969 mm": the sheet's pocket doors are bi-parting pairs (half the width into each side, and 969 mm ≥ 889 mm); the language has a one-leaf pocket only |
| W_DOOR_CLEARANCE | 1 | rule too strict for a real building | entrance "double door whose leaves are each 630 mm": a 4'-1 1/2" pair opened together |
| W_STAIR_UNMATCHED | 1 | rule too strict for a real building | the piazza stair runs to grade, which is never a second storey |
| W_OPENING_AT_JUNCTION | 6 | rule too strict for a real building | sashes and doors 28-97 mm from a corner or the pocket wall (e.g. "jamb at y 10871 is 76 mm from the face of the partition wall"); normal in this house, and scaled |
| W_ROOM_MISSING_DEFINING (N, K, J: no bed) | 3 | rule too strict for a real building | "furnished (fireplace) but has no bed": the fireplace is a built-in, and HABS draws no loose furniture |
| W_ROOM_MISSING_DEFINING (P: no basin) | 1 | undecidable | the sheet draws a WC and one more fixture in P; whether a basin stood there is not shown |
| W_WC_SIDE_CLEARANCE | 1 | real error (building) | "centreline 343 mm from the bathtub beside it" (scaled) |

Final `validate --strict`: not ok, 16 warnings.

## Notes

- The slanted bay pushes the whole plan off `walls from rooms` and onto typed walls with openings placed by point. That route never refuses (no E_OPENING_NIB), but it gives up the relational checks.
- HABS letters rooms A-P and prints a size for each, but two printed "rooms" per floor are halves of one open hall. The language makes you choose between one room and a wall, so the letters are lost.
- Two stacked storeys written on one set of wall lines agree with the printed upper sizes within ±1% except N (-4.3%) and L (-4.6%). The upper walls are not exactly over the lower ones (up to ~7").
- The bay rooms' printed sizes are written as "16'-2" + 5'-10" bay x 16'-8"", so their area cannot be compared directly.
- Partial: room H's glazing and posts, the stoop posts and the lower roof planes on the upper plan are not written.
