# HUNT-51: is every checkable sentence in the docs true of the program? (work in progress)

Base e65a1e4485f5cb4e653f1b92353650da7ea9c3a5. Replay: `node report/run.mjs`. Output of the confirmed checks so far:

```text
MISMATCH L1
    actual   exit 0,0,0; diffPlans().openings []
    expected exit 2,2,2 and one `changed` row
    control holds  moving the door 100 mm trips the lock (exit 2)
    control holds  the two rules differ once the rooms grow ({"x":4000,"y":2500} against {"x":4000,"y":2000})
MISMATCH L2
    actual   "Roof "roof_1" has linings that would meet outside the walls' inner faces: bring the two `ceiling` heights closer, or add a `flat`"; `flat` clears 0/161
    expected some `flat` clears it, or the advice is not given
    control holds  the other remedy, closer heights, works (up ceiling 601)
MISMATCH L3
    actual   beside a level E_LEVEL_MIX ("Move the statement inside the `level` block it belongs to. Only settin"); inside it E_STRIP_NEST ("Move the `strip` to the plan body, alongside the other elements.")
    expected one of the two places is accepted, or both entries say a storey cannot hold a strip
    control holds  a strip in a plan with no level compiles
MISMATCH L4
    actual   ALPHA drawn: false, BETA drawn: true; "`title` is written again: the earlier one's value is overridden by this one" hint ["keep one `title` statement: delete the earlier or the later one"]
    expected ALPHA still applies and the warning names it
    control holds  one block draws both fields
    control holds  the rule does hold for `scale … hidden`
MISMATCH L5
    actual   last position that warns: 4250 (cover of room a 150 mm)
    expected 4300 (cover 3950 − (4300 − 450) = 100 mm)
    control holds  no warning at 4301, where the cover is 99 mm
MISMATCH L6
    actual   "The boundary between the bedroom and the store is open for 950 mm (x 4000, y 3050–4000), wider than a 900 mm doorway: they meet along 4000 mm on the line x 4000, y 0–4000, and that stretch has no wall, door or opening. Through that stretch they are one space that anyone walks through, but no door or opening joins them in the plan, so routes, privacy and enclosure are read as if it were walled."; with a 400 mm shell (750 mm of gap) warns: true
    expected quiet: the shell's body covers y 3900–4100, so 3900 − 3050 = 850 mm is open
    control holds  a partition that stops at 3100 is quiet
MISMATCH L7
    actual   W_FURNITURE_OVERLAP for a table under: pergola,gazebo,umbrella,greenhouse
    expected quiet for an overhead piece and what stands under it
    control holds  a hood over a hob is quiet
MISMATCH L8
    actual   {"id":"l","height":3000,"ground_omitted":"interior"}
    expected ground_max 500, as for the shell
    control holds  with the room drawn to the shell's inner face the lining keeps its figures
MISMATCH L9
    actual   outer edge at x 10000 is y 244.6: 145 mm of band
    expected y 300: 200 mm, one wall thickness
    control holds  the same corner with a straight return keeps 300 at x 10000
MISMATCH L10
    actual   the drawing changes for: stair, elevator, escalator, void, axes, notes, section, retaining, site boundary, label at
    expected only for "sheet tables, styles, circular rooms, roofs, storeys, accessibility metadata"
MISMATCH L11
    actual   timber: plain #f8f2e7, theme #fffefb, style #f8f2e7; carpeting: plain #faf6f0, theme #fffefb, style #faf6f0; stone: plain #f7f5f1, theme #fffefb, style #f7f5f1
    expected the style column equals the theme column
    control holds  the `theme` form drops the wash
MISMATCH L12
    actual   with the prefix [], without it []
    expected "this store is smaller than the default minimum": W_ROOM_TOO_SMALL in both
    control holds  an office of the same size warns
MISMATCH L13
    actual   label at x 1170 (room a ends at 600); <line x1="715.69" y1="1523.56" x2="300" y2="1500" stroke="#222222" stroke-width="9.28"/>
    expected "No leader line is drawn."
MISMATCH L14
    actual   4500 × 10 mm = 0.045 m² reported: true; 7200 × 7 mm = 0.0504 m² reported: false; sweep of 244: 11 reported at or under 0.05, 14 missed over it
    expected false; true; 0 and 0
    control holds  a 0.18 m² change is reported
MISMATCH L15
    actual   also warns for console_table,towel_rail,whiteboard,wall_ac,wall_art,hospital_bed,slide
    expected only "bed, bunk bed, crib, bath, WC, bidet, `sofa_l`, loveseat, bar counter, TV, mirror, treadmill"
    control holds  a bed, which the page lists, warns
MISMATCH L16
    actual   last y that warns for a hob: 130
    expected 299, the same 300 mm band
    control holds  the tall unit's band does reach 299 (last 299)
MISMATCH L17
    actual   offset 0 (the line crosses the room) warns: false; offset 2050 (y −50, in the wall's body −100…100) warns: false
    expected true; true
    control holds  offsets 1 and 1950 warn, 2200 (outside) does not
MISMATCH L18
    actual   "Door swing is obstructed — the swing needs 900 mm of clear radius but "sofa" is 900 mm from the hinge (0 mm short)."
    expected quiet: "A gap equal to the requirement is enough", and the requirement is 0
    control holds  901 is quiet, 899 warns
MISMATCH L19
    actual   a 1000 mm pan (exactly 2 × 500) is judged: false
    expected judged: only "more than twice the figure" is left out
    control holds  999 is judged and warns, 1001 is skipped
MISMATCH L20
    actual   rail sideways: E_PARSE; rail west: E_PARSE
    expected E_OUTDOOR_RAIL
    control holds  the same code on a lawn is raised
MISMATCH L21
    actual   Cannot resolve imported module "<tmp>/proj/lib/x.arch"
    expected resolves: the file is under the working directory
    control holds  `../lib/x.arch` from the same file works
MISMATCH L22
    actual   a balcony that writes `steps`: E_OUTDOOR_STEPS
    expected a legal balcony, as the egress section describes
    control holds  a deck takes the same clause
MISMATCH L23
    actual   1100 m² of floor: cellSizeMm 120
    expected 100: "Every plan up to 2500 m²" (the program uses the 3600 m² box: ceil(sqrt(3.6e9 / 250000)) = 120)
    control holds  a 2500 m² square reads 100
MISMATCH L24
    actual   100 mm partition, 150 mm gap: ["b"]; 400 mm partition, 400 mm gap: []
    expected [] and ["b"], if the tolerance were "one partition thickness"
    control holds  200 mm is adjacent and 202 is not
MISMATCH L25
    actual   a plan that writes only a door's `head`: height 3000
    expected "Absent when no `height` is written on the plan, a storey or a wall"
    control holds  with no vertical clause the key is absent
MISMATCH L26
    actual   a centred square lift: "D1"
    expected D4 from the table, which names only its footprint; or the table names the entry side
    control holds  a column of the same square keeps "D4"
MISMATCH L27
    actual   English left on the sheet: ["Room areas net of walls (* room outline)"]
    expected "It covers the fixed words of a plain sheet."
    control holds  adding `area_basis` removes the English line
MISMATCH L28
    actual   ["(u)","(t)","(u) use not known to be an ordinary room of the dwelling","(t) total withheld: a room's figure above is withheld"] (no `sheet text` key holds them)
    expected "Every fixed word on a sheet is English … `sheet text` replaces them", or a line under "What it never reaches"
MISMATCH L29
    actual   also change the SVG: width,theme,view
    expected only annotate, overlays, accessible, drawingOnly and onError
    control holds  noCache changes nothing
MISMATCH L30
    actual   also stamped: outdoor,fence,stair,escalator,elevator,void,roof
    expected one of `room`, `door`, `window`, `opening`, `furniture`, `dim`, or `column`
MISMATCH L31
    actual   10 of 63 reasons are nowhere on the page: block-stair,annotation-budget,curved-wc-wall,curved-landing-wall,wide-wc-pan,outdoor-budget,net-area-cap,net-area-budget,enclosure-pieces,chain-line-budget; `lint` prints wide-wc-pan: true
    expected "The reasons:" lists each
MISMATCH L32
    actual   museum.arch draws 20 columns; 38 shipped examples (toBe(38) in the test)
    expected eleven; thirty
MISMATCH L33
    actual   `datum level` at plan level beside `level` blocks: no error
    expected in the closed list: "Only settings (`units`/`grid`/`paper`/`scale`/`height`/`north`/`site`/`dims`/`title`/`axes`/`schedule`/`legend`/`notes`/`accTitle`/`accDescr`/`theme`/`style`/`sheet text`), `component`/`impo…"
MISMATCH L34
    actual   "The hall is 600 mm wide between its wall faces, under the 900 mm the profile asks of a hall — 300 mm short."
    expected the entry's list of figures names it: "a bedroom 1800 mm under `cn` or 2150 mm under `uk`, a habitable room 2134 mm and a hall 914 mm under `us`"
MISMATCH L35
    actual   ["W_ALIAS_MATCH","W_HABITABLE_NO_WINDOW"]
    expected []: "that alias yields to any other kind the label names, except dining"
    control holds  "Laundry" alone is quiet
MISMATCH L36
    actual   not in the table: section (drafting), route (drafting), roof_window (walls)
    expected every kind: "The stage of each element kind is fixed by the compiler"
MISMATCH L37
    actual   no source_hash from: validate,lint,describe,compile,takeoff
    expected "the hash is the `source_hash` of a `--json` run"
    control holds  fix, repair, finish and fmt print it
MISMATCH L38
    actual   23 plain-number lets, `unexplained` by file {"garden-house.arch":1,"townhouse.arch":3,"two-storey.arch":3}; two-storey.arch W=8100: "furniture bed_1 moved 100 mm right why: no recorded dependency reaches a change"
    expected "6 of the 26 single-number overrides … all in `townhouse.arch`"
MISMATCH L39
    actual   room b, `at (4000,0)` to `right-of a`: lock.ok true
    expected not ok: "changed its placement rule"
    control holds  the room really moved by 1 mm trips it
MISMATCH L40
    actual   bar_counter ["W_SEAT_DRAWN_TWICE"], counter ["W_FIXTURE_FLOATING"]
    expected no warning once the fix is followed
    control holds  the remedy is offered for a bar counter that warns

40 checks, 1087 inputs run: 40 mismatches; 32 controls, 0 broken
```
