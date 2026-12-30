# Trial ledger

Each ID links to the brief, observed room areas, exit codes and complete diagnostic objects. The draft link opens the source batch. Edits are listed by ID in [edits.json](edits.json) in application order. At the repository root run `python3 report/replay.py show 01 0` for the first draft, or use the desired ID and zero-based revision. A dash means no diagnostic and no applicable hint. Every last run is clean. A single judgement covers repeated occurrences of the same code in a round where the same edit addresses them. V marks the additional validate pass.

| Log | Draft | Rounds | Failed checks and first-use assessment |
|---|---|---:|---|
| [01](logs/01.json) | [Home](drafts1.txt) | 1 | **1** `W_FURNITURE_WALL_COLLISION` Yes. The fix gives flush. SKILL 243–246 promises no penetration, contradicted by 251–256 (D1). |
| [02](logs/02.json) | [Home](drafts1.txt) | 1 | **1** `E_OPENING_NIB` Yes. The hint gives 650 = 100 face + 100 nib + 450 half leaf. SKILL 219 applies.<br>`E_FURN_SIZE` Yes. Added an explicit footprint. Spec 78 omits sofa from the default list, SKILL 475 says most. |
| [03](logs/03.json) | [Home](drafts1.txt) | 0 | — |
| [04](logs/04.json) | [Home](drafts1.txt) | 0 | — |
| [05](logs/05.json) | [Home](drafts1.txt) | 0 | — |
| [06](logs/06.json) | [Home](drafts1.txt) | 2 | **1** `E_FURN_SIZE` Yes. The fix asks for both dimensions. Spec 78 lists meeting_table only among these two tables.<br>**2** `W_ROOM_MISSING_DEFINING` Yes via the hob hint. Its standalone example on the left would leave both landings missing. SKILL 477 omits the required counter.<br>`W_HOB_NO_LANDING` Yes. Pasted both offsets from the hint. SKILL 477 omits the two landing widths. |
| [07](logs/07.json) | [Office](drafts1.txt) | 1 | **1** `W_LEAF_TOO_WIDE` Yes. The suggested pair keeps the opening. SKILL 354 already gives the limit. |
| [08](logs/08.json) | [Office](drafts1.txt) | 0 | — |
| [09](logs/09.json) | [Office](drafts1.txt) | 0 | — |
| [10](logs/10.json) | [Office](drafts1.txt) | 0 | — |
| [11](logs/11.json) | [Office](drafts1.txt) | 1 | **V** `W_KEEP_VIOLATED` Yes in validate only. Lint was clean. Subtracted half the width and depth to centre the pair on the axes. S80 omits the corner convention and S101 omits the command name (D4). |
| [12](logs/12.json) | [Office](drafts1.txt) | 0 | — |
| [13](logs/13.json) | [Clinic](drafts2.txt) | 2 | **1** `E_PARSE` Partial. The list rules out this use, but S74 ends in an ellipsis. Chose a label from S74.<br>`E_UNKNOWN_REF` ×3 No. Restored the room via its invalid use, without declaring a let (H1).<br>`E_PLACE_REF` Yes. The hint says to fix the named room first. K245 refers to an existing room.<br>**2** `W_LEAF_TOO_WIDE` Yes. Chose the suggested sliding family at the same width, removing swing per S75 and K354. |
| [14](logs/14.json) | [Clinic](drafts2.txt) | 0 | — |
| [15](logs/15.json) | [Clinic](drafts2.txt) | 0 | — |
| [16](logs/16.json) | [Clinic](drafts2.txt) | 0 | — |
| [17](logs/17.json) | [Clinic](drafts2.txt) | 1 | **1** `W_POCKET_RUN` Yes. Reversed the slide as advised. S75 omits the 50 mm in 950 − 900. |
| [18](logs/18.json) | [Clinic](drafts2.txt) | 0 | — |
| [19](logs/19.json) | [Shop](drafts2.txt) | 1 | **1** `E_PARSE` Partial. The list rules out this use, but S74 ends in an ellipsis. Chose a label from S74.<br>`E_UNKNOWN_REF` ×4 No. Restored the room via its invalid use, without declaring a let (H1).<br>`E_DATUM_UNPLACED` Partial. Prep depends on the invalid sales room. S74 lists relative placement.<br>`E_WALLS_FROM_NO_ROOMS` No. Two rooms are already present. Correcting the use restored both (S88).<br>`E_LAYOUT_REF` No. The id is already correct. Fixed the use on the referenced room (S74). |
| [20](logs/20.json) | [Shop](drafts2.txt) | 1 | **1** `E_DOOR_LIFT` Yes. Added the required head (S75). K364–365 says a garage takes no clause. |
| [21](logs/21.json) | [Shop](drafts2.txt) | 1 | **1** `E_OPENING_DATUM` ×2 Partial. The fix supplies the syntax but no conversion. 6800 × 0.2 = 1360 from each end. K234–236 is for named walls, see S75. |
| [22](logs/22.json) | [Shop](drafts2.txt) | 0 | — |
| [23](logs/23.json) | [Shop](drafts2.txt) | 0 | — |
| [24](logs/24.json) | [Shop](drafts2.txt) | 1 | **1** `E_OPENING_DATUM` Yes. Added at center. S77 inherits the door placement. K218 stresses only doors. |
| [25](logs/25.json) | [School](drafts3.txt) | 1 | **1** `W_LEAF_TOO_WIDE` Yes. The paired option widens by 20 mm. Selected the listed sliding alternative to preserve the brief. K354 omits that lower bound on pairs. |
| [26](logs/26.json) | [School](drafts3.txt) | 0 | — |
| [27](logs/27.json) | [School](drafts3.txt) | 1 | **1** `E_DOOR_KIND_CLAUSE` Yes. Removed swing as directed, S75 lists slide and open. |
| [28](logs/28.json) | [School](drafts3.txt) | 0 | — |
| [29](logs/29.json) | [School](drafts3.txt) | 1 | **1** `W_FURNITURE_WALL_COLLISION` Yes. Added flush (K251, see D1). |
| [30](logs/30.json) | [School](drafts3.txt) | 0 | — |
| [31](logs/31.json) | [Yard](drafts3.txt) | 0 | — |
| [32](logs/32.json) | [Yard](drafts3.txt) | 1 | **1** `E_ROOMS_NOT_TILING` Yes via message and fix. The hint alone suggests an indoor room. S88 and K214 omit exact courtyard coverage to centrelines. Visible paving between faces is 3.8 × 3.8 m.<br>`E_OPENING_NO_SHARED_WALL` ×6 Yes for all six. Each fix points straight to tiling, S88. |
| [33](logs/33.json) | [Yard](drafts3.txt) | 0 | — |
| [34](logs/34.json) | [Yard](drafts3.txt) | 1 | **1** `E_OUTDOOR_RAIL` Yes. Deleted the balcony-only rail (S86). Kept the deck. |
| [35](logs/35.json) | [Yard](drafts3.txt) | 0 | — |
| [36](logs/36.json) | [Yard](drafts3.txt) | 0 | — |
| [37](logs/37.json) | [Levels](drafts4.txt) | 0 | — |
| [38](logs/38.json) | [Levels](drafts4.txt) | 0 | — |
| [39](logs/39.json) | [Levels](drafts4.txt) | 0 | — |
| [40](logs/40.json) | [Levels](drafts4.txt) | 1 | **1** `E_PARSE` No. Used the S93 header grammar, despite its promise of E_LEVEL_MIX. Duplicate hunt-38 M2. |
| [41](logs/41.json) | [Levels](drafts4.txt) | 0 | — |
| [42](logs/42.json) | [Levels](drafts4.txt) | 0 | — |
| [43](logs/43.json) | [Retrofit](drafts4.txt) | 0 | — |
| [44](logs/44.json) | [Retrofit](drafts4.txt) | 1 | **1** `E_OPENING_NIB` No. Its hint moves a retained entrance 130 mm to clear a removed partition. Used a datum pair to keep the centre, S73 and K260 (P1). |
| [45](logs/45.json) | [Retrofit](drafts4.txt) | 1 | **1** `E_OPENING_ON_DEMOLISHED_WALL` Yes. Switched to the new host. The CLI explains S73’s compressed wording. |
| [46](logs/46.json) | [Retrofit](drafts4.txt) | 0 | — |
| [47](logs/47.json) | [Retrofit](drafts4.txt) | 0 | — |
| [48](logs/48.json) | [Retrofit](drafts4.txt) | 0 | — |
| [49](logs/49.json) | [L](drafts5.txt) | 0 | — |
| [50](logs/50.json) | [L](drafts5.txt) | 1 | **1** `E_OPENING_HOST_AMBIGUOUS` Yes. The first hint picks the vertical edge. S40 explains an edge meeting the run. |
| [51](logs/51.json) | [L](drafts5.txt) | 1 | **1** `E_PLACE_POLY` Yes. Used the explicit placement option within the south leg. S40 lists centered as refused. |
| [52](logs/52.json) | [L](drafts5.txt) | 0 | — |
| [53](logs/53.json) | [L](drafts5.txt) | 1 | **1** `E_OPENING_HOST_AMBIGUOUS` Yes. The second hint picks the horizontal edge. S40 describes doors, S77 applies the same syntax. |
| [54](logs/54.json) | [L](drafts5.txt) | 1 | **1** `E_OPENING_NIB` Yes. Used 700 from the hint, 500 + 100 + 100 by S75. |
| [55](logs/55.json) | [Sloped](drafts5.txt) | 2 | **1** `E_ROOM_NOT_RECTANGLE` ×3 No for walls. Yes for both openings. Used the exact except hint, an explicit ring, and at for both openings. S88 and K220 omit the sole-room case (H3).<br>**2** `E_WALLS_FROM_NO_ROOMS` Yes. Dropped the derivation as suggested. Removing except alone would return to the first error (K220). |
| [56](logs/56.json) | [Sloped](drafts5.txt) | 0 | — |
| [57](logs/57.json) | [Sloped](drafts5.txt) | 0 | — |
| [58](logs/58.json) | [Sloped](drafts5.txt) | 1 | **1** `E_PLACE_POLY` Yes via message. Used at and rotate. The generic fix also suggests a side despite the slant rule in S74. |
| [59](logs/59.json) | [Sloped](drafts5.txt) | 0 | — |
| [60](logs/60.json) | [Sloped](drafts5.txt) | 0 | — |
