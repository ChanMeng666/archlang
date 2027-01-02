# Change Log — ArchLang VS Code extension

All notable changes to the **ArchLang** VS Code extension
([`ChanMeng.archlang`](https://marketplace.visualstudio.com/items?itemName=ChanMeng.archlang))
are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the extension follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

> **This extension is versioned independently of the core** `@chanmeng666/archlang`
> package. It bundles the core at build time (esbuild, `--no-dependencies`), so a new
> language feature in the core only reaches users **after the extension is rebuilt and
> republished**. See [CONTRIBUTING.md → Releasing](../../CONTRIBUTING.md#releasing) for
> the checklist that keeps the two in sync.

## [Unreleased]

## [0.78.0] - 2027-01-02

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.92.0`.**

## [0.77.0] - 2027-01-02

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.91.0`.**

## [0.76.0] - 2027-01-01

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.90.0`.**

## [0.75.0] - 2027-01-01

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.89.0`.**

## [0.74.0] - 2027-01-01

### Added

- Completion after `allow` in a furniture clearance suggests the furniture kinds you can use there and leaves out
  families that zone already allows. Choosing a kind just before `within` keeps the limit.

### Changed

- The line in the stores opens with the same sentence as the ArchLang home page.
- Includes the changes of `@chanmeng666/archlang` 1.88.0. Two straight `face` walls that meet flush now change
  thickness at the written point, a wall marked `status demolish` no longer blocks a door or window, and the
  warnings about clear space round the suggested move up to whole grid steps.

## [0.73.0] - 2027-01-01

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.87.0`.**

## [0.72.1] - 2026-12-31

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.86.1`.**

## [0.72.0] - 2026-12-31

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.86.0`.**

## [0.71.0] - 2026-12-30

### Added

- You can now place an opening by the gap `to jamb`, trace a room `from walls at`
  an interior point and `allow` furniture in a declared clear zone.

### Changed

- The extension bundles `@chanmeng666/archlang@1.85.0`.

### Fixed

- Formatting keeps comments with settings and leaves trailing comments outside the plan.

## [0.70.1] - 2026-12-30

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.84.1`.**

## [0.70.0] - 2026-12-30

### Changed

- A warning matched by `expect` becomes an **Expected** hint with the reason
  and no quick fix. An unfulfilled prefix still gives a warning.
- The extension bundles ArchLang 1.84.0, including measured wall faces and
  completions for room and zone names across line breaks.

### Fixed

- Renaming a variable used by a component leaves unrelated storeys' variables
  alone. You can jump to a room's definition and rename it from a label
  expression such as `"{hall.right}"`. Give the room a `label` first if
  the new ID would change its inferred use.
- Completing a room name after `against` or `on` keeps the edge suffix across
  comments and line breaks. After `between … and`, suggestions exclude the
  first room. Rooms and walls inside `if false` no longer appear in suggestions
  outside that branch. Completion and hover explain `strip` and `zone`.

## [0.69.0] - 2026-12-28

### Added

- Complete `fill` after a zone id or label to insert a quoted colour or keep one already written.
  The Problems panel warns when a colour becomes a zone label or a fill has no effect
  because a placed component already uses the name.

### Changed

- The extension bundles ArchLang 1.83.0.

## [0.68.0] - 2026-12-28

### Added

- The Problems panel labels a matching lint warning **Expected** and shows the reason from its
  `expect` prefix without control characters. If the warning no longer applies,
  `W_EXPECT_UNFULFILLED` points to the prefix.

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.82.0`.**

### Fixed

- Completing a room in `door on bax.old` or `against bax.old` removes the stale suffix.
  A real edge such as `.top` or `.north` stays in place.
- The language server preserves CR line endings when formatting CR-only documents. In these
  documents, line comments stop at the line break and diagnostics use the correct line numbers.

## [0.67.1] - 2026-12-28

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.81.1`.**

## [0.67.0] - 2026-12-27

### Added

- In Problems, select an ArchLang diagnostic code to open its explanation. Clients that support diagnostic data also
  receive local compiler and lint fixes with the document version their offsets refer to. A fix group that exceeds
  the limits leaves room for smaller fixes on later diagnostics.

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.81.0`.** New codes include `E_ARC_DOORWAY_WIDTH` and
  `W_BED_HEAD_AT_WINDOW`. Some stair, doorway and grid warnings show in more plans.
- The Markdown preview draws the storey requested with `arch level=2`. If the level is missing or invalid, it shows the
  problem and the source.
- With `archlang.lint.enabled` on, quick fixes include lint suggestions, such as adding `uses wc` to a room labelled "Powder".

### Fixed

- Go to Definition and Rename Symbol work on the right lines in files with CR-only line endings.
- Completing a room name keeps its edge in `against bay.top` and `door on bay.top`.
- Point diagnostics stay within their line.

## [0.66.0] - 2026-12-27

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.80.0`.** New words, highlighted too: `lift standard|high|vertical` on a
  garage door, `dims auto rooms clear` and `schedule fixtures`. A `keep` may stand in a component's body, and a broken one
  shows in Problems for each placed instance. New codes are `E_DOOR_LIFT` and `W_DIM_ROOM_CLEAR`. Some warnings show in more
  plans or in fewer: a door onto a closed courtyard is no entrance, a stair is held to the floors it climbs past, and a
  window off the `grid` is named. Format Document keeps the parentheses in `size (a + b) x (c / 2)`.
- **Rename Symbol** is refused for a room with `label ""` when the new id reads as another kind of room, as it was for a
  room with no `label`.

### Fixed

- Completion offers the modes of `dims auto`, `clear` after `dims auto rooms`, and the subjects of `schedule` before a
  letter is typed.

## [0.65.0] - 2026-12-26

### Added

- **Go to Definition** and **Rename Symbol** work on a room's or a wall's id (card RM9.53). A reference such as
  `swing into hall`, `hall.top`, `on w1` or `west.main` goes to the `id=` that declares it, and a rename changes that
  `id=` with every reference that resolves to it, in its own level or component. Labels, titles and comments are never
  changed. When a rename cannot be shown to be safe, nothing is changed and the reason is shown: the plan has an error or
  an `import`, the new name is taken, the old or the new name is written in a statement the plan does not run as it
  stands, or the id belongs to another kind of element.

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.79.0`.** New words: a rectangular room's `clear <W>x<D>` with
  `faces`, `load_bearing` on a wall, and `keep site setback`, `coverage` and `far`. New errors and warnings, among them
  `E_ROOM_CLEAR_EDGE`, `E_NUMBER_EXPONENT` and `W_DIMENSION_MISMATCH`, show in Problems, and some warnings now show in
  more plans or in fewer. A `sill` and a `head` written the wrong way round get a quick fix that exchanges them where the
  pair fits the wall, and a change to a door's `hinge` or `swing` is offered only when the changed door was checked.

### Fixed

- Completion no longer offers a `let` that is declared further down where the plan is read in order.

## [0.64.0] - 2026-12-25

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.78.0`** (no new statement or keyword). New warnings, among them
  `W_STAIR_DIR_MISMATCH`, `W_DOOR_ONTO_VOID`, `W_STOREY_TOO_LOW` and `W_ROOF_WORD_PLACED`, show in Problems. Format
  Document keeps every comment once and no longer writes `north up` into a plan that says nothing of north. A quick fix
  no longer writes one element's position into a loop or a component that draws several.

### Fixed

- **Rename Symbol** changes the name you picked and every use of it, and nothing else: calls inside a label's `{…}`,
  names that two blocks or two storeys each bind for themselves, function parameters and `place` uses are followed as the
  compiler reads them (card RM9.560). Go to Definition and Hover follow the same rules. A new name that cannot be a name
  there, such as `if` or `my width`, is refused with the reason.
- Accepting `s1.landing` after `on s1.l` no longer writes `on s1.s1.landing`; comments and label text no longer open the
  suggestion list; Problems no longer keeps a file's entries after you close it; and parameter hints no longer count the
  commas inside an array (card RM9.561).

## [0.63.0] - 2026-12-25

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.77.0`** (no new statement, keyword or code). A door, window or
  opening written a little beside its wall's line opens the wall right through in the preview. A misspelt clause word of
  a `roof` gets its hint and quick fix inside a one-line block too, and the error on `units ft` or `units in` says how to
  write the lengths. Some plans get new warnings about doors, stairs and openings beside a wall, others lose false ones,
  and storeys crowded with walls or rooms are checked faster.

## [0.62.0] - 2026-12-25

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.76.0`**: `flight … risers <n>`, a door `on <stair>.landing`,
  `winders … turn`, `stair … rail`, `outdoor … steps`, roof `dormer`, `verge`, the two sides of a gable and a flat
  roof's `eaves` reach the editor, with five new diagnostic codes. The words `dormer`, `drop`, `going`, `risers`,
  `steps`, `turn` and `verge` are highlighted. Some plans get new warnings: a `column` counts at doors, fixtures and
  walks, and appliances and fixtures count in front of a sink, basin or WC. Renaming a parameter also renames it in an
  arc's `radius`, in `floor boards` and in a landing's `winders`.

### Security

- The bundled `semver` moves to 7.8.6, which fixes a slow range parse (GHSA-rfgr-cjwv-66j6). The extension only
  checks the VS Code version against a fixed range, so it was not exposed.

## [0.61.0] - 2026-12-23

### Added

- Highlighting for `roof_window`, the roof clauses (`ridge`, `rise`, `edges`, `pitch`, `eaves`,
  `ceiling`, `slope`, `flat`) and `slide both`.

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.75.0`**: declared roof planes, `roof_window`,
  `floor boards`, `slide both` and `status` on roofs reach the editor, with 18 new diagnostic codes. A
  file that starts with a byte-order mark now parses. The refactor that offers a `for` loop works within
  a budget, so a large plan may be offered fewer loops.

## [0.60.1] - 2026-12-14

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.74.1`** (no new statement, keyword or code): the
  Markdown preview draws with the core's fixes (a shown route's label moves off a wall or a room's
  or `outdoor` surface's name; a `retaining` wall's soil fill on a long, flat arc no longer sags
  into the wall), and an `E_STEP_LIMIT` the editor lists for a room pair or a soil band inside a
  placed component now names the instance and points to its `place` line.

## [0.60.0] - 2026-12-13

Bundles core 1.74.0: the new `site` `datum` and `terrain`, `wall … retaining left|right`, `route`,
`schedule outdoor` and `schedule openings sizes` forms, and their diagnostics, reach the editor.

### Added

- **Lint warnings in the Problems panel**: the warnings `archlang validate` adds to the compiler's,
  such as `W_ROOM_DISCONNECTED`, appear as you type once the plan resolves without errors. The
  `archlang.lint.enabled` setting turns them off.
- **Room and wall id completion**: after `door between`, `window on`, `swing into`,
  `against wall` and similar clauses, completion lists the room and wall ids declared in the file
  (in a `component` or `level`, its own), and after a `wall` clause the wall categories it uses.

### Changed

- A diagnostic's `help` lines follow its message, as `archlang validate` prints them, so an
  `E_UNKNOWN_REF` shows the same "did you mean" as the CLI.
- **The README's feature list now says what the language server does today**: `import` is not
  resolved in the editor; go to definition and rename work on `let` names, parameters, loop
  variables and components declared in the file, not on room or wall ids; renaming a component
  does not yet follow its `place` uses.

## [0.59.0] - 2026-12-11

### Added

- **Format Document** runs the same formatter as `archlang fmt` and preserves LF and CRLF
  line endings. Files with syntax errors stay as written and show the error in the Problems panel.

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.73.0`**. The core adds
  `W_HOB_NO_LANDING` for hobs with too little worktop beside them and improves how `finish`
  places worktop on both sides. The Chinese residential advisory profile requires a clear
  bedroom short side of at least 1800 mm and sets the minimum usable kitchen area to 3.5 m².
  The core's `E_OPENING_NO_SHARED_WALL` hint explains how rounding imperial lengths can make a
  door miss its wall and suggests how to align them. The extension's refactor checks use the
  bundled core's lint rules.

## [0.58.1] - 2026-12-08

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.72.1`** (no new statement, keyword or code): the
  Markdown preview draws with the core's fixes (a title-block row that cannot fit on one line is
  drawn on two; an `outdoor` surface's label keeps off its own edge lines where it can; a
  `dims auto walls` chain no longer gives up where a curved wall stands behind the facade), and
  the `W_ANNOTATION_OVERLAP` and `W_DRAWING_OVERFLOW` warnings the editor lists among a file's
  diagnostics now also report an `R`/`φ` call-out line through a room's label and a positioning
  axis that takes the drawing past its paper.

## [0.58.0] - 2026-12-07

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.72.0`** (no new statement, keyword or code): the
  Markdown preview draws with the core's changes (the sheet fit now reserves what the page layout
  places around the drawing, so some plans without a `scale` fit at a different scale; a long
  `island`'s hob leaves a pan landing; an `outdoor` surface's label keeps off the `dims auto` chain
  lines where it can), and the `W_SCALE_OVERFLOW` and `W_DRAWING_OVERFLOW` warnings the editor lists
  among a file's diagnostics use the core's new wording and are raised by its new sheet fit. The
  extension exports no DXF, and the core's lint changes reach it only inside the refactor action's
  check that a rewrite leaves the lint findings as they were.

## [0.57.1] - 2026-12-06

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.71.1`** (no change to the language): the core's
  `finish` now shortens the title-block project name it writes to what the row holds, so the title
  it adds no longer raises `W_TITLE_OVERFLOW`, and furnishes a room placed relationally
  (`right-of …`) as it furnishes one placed `at (x,y)`; the `W_TITLE_OVERFLOW` catalogue example
  uses an invented address. The extension runs neither `finish` nor `explain`, and every plan
  compiles and lints byte-identically, so nothing it shows changes.

## [0.57.0] - 2026-12-05

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.71.0`**: `datum level <n>` and
  `site { … ground <mm> }` are new statements (the grammar highlights `datum` and `ground`), a
  `site` block may leave out its `street`, and `legend all` keeps the full legend now that a plain
  `legend` lists only what the drawing needs explained. The Problems panel can show the new codes
  `E_DATUM_LEVEL`, `E_GROUND_RANGE` and `W_SETTING_REPEATED` (a setting written twice); the new
  lint warning `W_SEAT_DRAWN_TWICE` is `archlang lint`'s, which the extension does not run. In the
  plans an ` ```arch ` fence draws in the Markdown preview, a `status new` wall is drawn solid, a
  floor or ground pattern stops short of the text on it, `dims auto` dimensions the building rather
  than the site, and a multi-storey plan draws its lot line only on the storeys with ground. The
  README shows the showcase's `city-apartment` and `riverside-house`.

## [0.56.4] - 2026-12-03

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.70.0`** (no new statement or keyword): the core
  adds the lint warning `W_CORRIDOR_DRAWN_INSIDE` and two taste criteria, which the extension does
  not run, and fixes `dims auto` on a facade turned slightly off the axis, which a drawn preview
  shows. The README's 3D preview caption no longer mentions contact shadows.

## [0.56.3] - 2026-11-28

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.69.0`** (no change to the language): the core adds
  `ResolveCtx.evaluate` for plugin elements and deprecates `ResolveCtx.eval`; the extension builds no
  plugin context, and every plan compiles byte-identically, so nothing it shows changes.

## [0.56.2] - 2026-11-23

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.68.2`** (no change to the language): `dims auto`
  on a plan whose arc-edged room bulges past a side that one of its straight edges runs along (a
  bay) ends that side's chains at the room's written vertices, so on such a plan an ` ```arch `
  fence's drawing in the Markdown preview shows the overall to the facade's outer face; every other
  plan draws as before. A lint message on a multi-storey plan no longer names its storey twice; the
  extension, which shows compile diagnostics, does not run the lint.

## [0.56.1] - 2026-11-23

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.68.1`** (no change to the language): a door on
  an arc wall is measured where it is drawn, so on such a plan a lint swing warning can appear or
  go away in `archlang lint`; the extension, which shows compile diagnostics, does not run the
  lint. The `E_DOOR_KIND_CURVED` hint now says the swing is measured where it is drawn. The plans
  an ` ```arch ` fence draws in the Markdown preview do not change.

## [0.56.0] - 2026-11-23

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.68.0`**: a `room polygon` ring can have curved
  edges (`arc (x,y) radius <mm> [cw|ccw] [major]` on the vertex the curve arrives at), which the
  Problems panel showed as a parse error; a radius under half the chord is the new
  `E_ROOM_ARC_RADIUS`, with a quick-fix to the minimum radius, and an arc too large for the room's
  tests is `E_ROOM_ARC_SAG`. In the plans an ` ```arch ` fence draws in the Markdown preview, a
  room's floor follows its arc edges, and a door, window or opening on an arc wall is drawn on the
  curve. The lint warning `W_FLOOR_UNASSIGNED` now also reports floor a person could stand in that
  no room covers, in `archlang lint`; the extension, which shows compile diagnostics, does not run
  the lint.

## [0.55.0] - 2026-11-22

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.67.0`**: the Problems panel can show the new
  compile warning `W_AREA_AS_LENGTH`, a length written as a name times itself (`size A x 3000`
  with `let A = W*W`). In the plans an ` ```arch ` fence draws in the Markdown preview, a room
  name wrapped onto two lines keeps its space in the SVG: its text content is the name
  ("Entrance Hall", not "EntranceHall"; no glyph moves), and some room labels led off their floor end their leader on
  another point. The new lint warnings `W_SEAT_FACING_WALL`, `W_STAIR_NO_VOID` and
  `W_TABLE_NO_SEAT` are in `archlang lint`; the extension, which shows compile diagnostics, does
  not run the lint.

## [0.54.0] - 2026-11-21

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.66.0`**: a misspelt word gets a quick-fix that
  rewrites that word alone (the Problems panel's message is unchanged; the suggested word is in the
  quick-fix's title); a refused relational opening (`E_OPENING_NIB` and its kin) offers the nearest
  legal positions as quick-fixes; a conflict (a broken keep, a placement cycle, an unplaced room, two
  overlapping rooms) points at the statements behind it as related information; and when `walls
  from rooms` refuses, the errors it causes name it as related information. Lint warnings,
  which the extension does not run, are unchanged here.

## [0.53.0] - 2026-11-19

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.65.0`**: an unknown name in an expression is
  one diagnostic in the Problems panel, its `E_UNKNOWN_REF` with the "did you mean" hint, no longer
  followed by an `E_ROOM_SIZE` "positive size" error for the 0 it read as. The plans an ` ```arch `
  fence draws in the Markdown preview place their labels as the core now does: a room's name keeps
  off the symbols at the width it prints, whatever order the rooms are written in, and one no
  placement can clear moves to clear floor nearby with a thin leader to its room; the north arrow
  keeps off the dimension chains; a `dims auto` wall-thickness figure keeps off the room names; and
  an uncatalogued piece's label is turned, or left out, when it does not fit the piece. The lint
  warning `W_DIM_THICKNESS_UNPLACED` and the `overprint` detail of `W_ANNOTATION_OVERLAP` are new
  in `archlang lint`; the extension, which shows compile diagnostics, does not run the lint.

## [0.52.0] - 2026-11-18

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.64.0`**: a door's or window's kind word may follow its
  clauses on the same line (`door … width 900 sliding`); a brief that cannot be met is reported as
  `E_INTENT_INFEASIBLE`; a multi-storey plan's caption states the whole building's area.

### Added

- A diagnostic's related locations appear under it in the Problems panel and the hover (LSP
  `relatedInformation`): a duplicate id links to the statement that first declared it, a door off
  its wall to the nearest wall, a placed instance's warning to its `place` statement.

## [0.51.0] - 2026-11-17

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.63.0`**: the clauses after a statement's placement
  check in any order and `id=` after the kind word (`furniture bed id=b1`), with the new error
  `E_DUP_CLAUSE` for a clause written twice; a catalogued piece (`furniture wc at (…)`) needs no
  `size` under any placement; and new hints for `offset`, `hinged` and an outdoor word after `uses`
  in the editor's diagnostics. Rename now reaches the target of an assignment.

## [0.50.0] - 2026-11-15

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.62.0`**: the new warning `W_LABEL_PIECE_MISSING`
  (a room label naming a piece the room lacks) in the editor's diagnostics. The release adds no
  words, so completion is unchanged.

## [0.49.0] - 2026-11-14

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.61.0`**: the new warning `W_STAIR_RISER_TOO_HIGH`
  in the editor's diagnostics; the new floor words (`timber`, `carpeting`, `stone`) and `outdoor`
  kinds (`sand`, `soil`) check without an error, and the sixteen new fixture families complete
  after `furniture`.

## [0.48.0] - 2026-11-12

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.60.0`**: the new `slab` and `clear` clauses on
  a `level` and the `section` mark highlight and check in the editor, with their diagnostics
  (`E_CLEAR_SCOPE`, `E_SECTION_AXIS`, `E_SECTION_DUP`, `E_SECTION_LOOK`, `E_SECTION_SCOPE`,
  `W_CLEAR_HEIGHT_MISMATCH`).

## [0.47.0] - 2026-11-12

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.59.0`**: five new warnings in the editor's
  diagnostics (`W_LENGTH_IN_METRES`, `W_GRID_SNAPPED`, `W_SET_VALUE_WORD`, `W_UNKNOWN_FURNITURE`,
  `W_UNKNOWN_THEME`), and the core's fixes to reachability on upper storeys and to walls that come
  within 0.015 mm of meeting.

## [0.46.0] - 2026-11-11

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.58.0`** (`winders` on a quarter-turn landing of a
  block `stair`, which highlighting and diagnostics now know, and at most 500 diagnostics per
  plan, then one `E_DIAGNOSTIC_LIMIT` or `W_DIAGNOSTIC_LIMIT`).
- The listing's 3D preview line says what "checked against the plan" means: every 3D element comes
  from the plan's elements, and every solid is closed.

## [0.45.0] - 2026-11-06

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.57.0`** (no change to the language).
- The listing shows a plan beside its 3D preview, from the same source, with the line "Same source,
  plan and 3D preview" and the 3D preview's limits; the 3D preview itself is the separate
  `archlang-3d` package, not part of the extension. The "Try it" section gives the ChatGPT app an
  example request and links the claude.ai connector to its steps.

## [0.44.0] - 2026-11-06

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.56.0`** (no change to the language).
- The listing shows a compiled plan and a "Try it" section with every way to use ArchLang,
  generated from `site-shared/doors.json`.

## [0.43.0] - 2026-11-05

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.55.0`** (L-shaped and railed voids, the refusal
  of arithmetic on an axis in an opening's position, `W_FURNITURE_ON_VOID`, which completion and
  diagnostics now know).

## [0.42.0] - 2026-11-04

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.54.0`** (the `rendered` theme and twenty new furniture
  families, which completion now offers).

## [0.41.0] - 2026-11-02

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.53.0`** (`sheet text`, `axis.3` datums, `hidden`, `mirror` on a piece and
  `floor` on a room, with completion and highlighting for the new words).

## [0.40.0] - 2026-11-02

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.52.0`** (window kinds, `door glazed_sliding`, `at corner` windows,
  `schedule rooms net`, and the sides of an L-shaped room, with completion and highlighting for the new words).

## [0.39.0] - 2026-11-02

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.51.0`** (room labels that shrink to fit, the width of a label read per
  character, and lint reports that name the storey). No language form changed.

## [0.38.0] - 2026-11-01

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.50.0`** (quarter-turn and half-turn stairs: a `stair` block of
  `flight` and `landing` pieces, with completion and highlighting inside it).


## [0.37.0] - 2026-11-01

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.49.0`** (a rectilinear `room polygon` in `walls from rooms`, with
  `door between` and `opening between` on it; very long polygon rings now stop with `E_STEP_LIMIT`).


## [0.36.0] - 2026-11-01

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.48.0`** (`W_EXTERIOR_RING_OPEN`; `W_STAIR_TOO_STEEP` no longer
  advises two flights; `E_PARSE` carries a hint for a hyphen in an id, a `,` between uses and a `;` at a line end).



## [0.35.0] - 2026-10-31

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.47.0`** (`W_WALL_END_SHORT`, `W_FURNITURE_ON_STAIR`;
  `W_ANNOTATION_OVERLAP` also reports a room label over a wall or a door's swing, or off its floor).

## [0.34.0] - 2026-10-28

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.46.0`** (`E_FURN_AGAINST_DEMOLISHED_WALL`;
  an opening dropped with its demolished wall is no longer drawn).

## [0.33.0] - 2026-10-28

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.45.0`** (wall `status` is drawn: a demolished
  wall as a dashed outline, with a `demolished` legend row and the DXF layers `A-WALL-DEMO` /
  `A-WALL-NEWW`).

## [0.32.0] - 2026-10-28

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.44.0`** (imperial length literals, wall
  `status`, the garage-opening lint and every diagnostic since 1.43.1).

## [0.31.1] - 2026-10-17

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.43.1`** (two lint messages name doors by
  the rooms they join and walls by their kind and line; the hints keep the ids).

## [0.31.0] - 2026-10-14

### Added

- **Floor plans in the Markdown preview.** A fenced block tagged `arch` (or `archlang`) renders
  as the compiled plan in VS Code's built-in Markdown preview; a plan with an error shows its
  diagnostic and source instead.

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.43.0`** (the `notes` keyword, `schedule
  openings`, the title block's `number` and `revision`, and lint hints that carry the edit that
  clears them).

## [0.30.0] - 2026-10-09

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.42.1`** (`arch finish`, and
  `W_BATH_VIA_BEDROOM` no longer flags an en-suite beside a bathroom off circulation). The
  published `.vsix` was packaged after 1.42.1 and carries it; this entry first said 1.42.0.
  - The release adds no grammar, keyword or diagnostic code, and `finish` is a CLI and library
    transform the extension does not call. The rebundle keeps the extension's language
    services at the published core.

## [0.29.0] - 2026-10-06

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.41.0`** (a room name too wide for its room
  now wraps onto several lines).
  - The extension draws nothing, so the change does not reach the editor: diagnostics, hover
    and completion are byte-identical over every shipped example and test fixture. The
    rebundle keeps the extension's language services at the published core.

## [0.28.0] - 2026-10-05

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.40.0`.**
  - A component imported from a module now resolves a name against that module's own
    plan-level `let`s and value-functions, so a file that the core accepts no longer shows
    `E_UNKNOWN_REF` / `E_UNKNOWN_FN` on such a name. No file that was clean before gains a
    diagnostic.
  - `ERROR_CODES` is ordered by code unit instead of the host's collation. The codes
    themselves, hover and completion are unchanged.

## [0.27.0] - 2026-10-03

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.39.0`** (visual-polish release: the plan
  symbols, doors, windows and ground hatches are redrawn).
  - The extension draws nothing, so the redraw reaches it only through the drawing budget: the
    redrawn symbols emit more primitives (a window's drawing cost is 4 → 6), so a plan close to
    the budget can report **`E_DRAWING_LIMIT`** sooner. Diagnostics are otherwise byte-identical
    over every shipped example and test fixture; hover and completion are unchanged.

## [0.26.0] - 2026-10-02

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.38.0`** (robustness release).
  - **Seven new diagnostics** (`arch explain <CODE>`): `E_NON_FINITE`, `E_ELEMENT_LIMIT`,
    `E_LAYOUT_UNPLACED`, `E_OUT_OF_RANGE`, `E_RUN_TOO_LONG`, `E_STEP_LIMIT` and
    `E_DRAWING_LIMIT`. Inputs that used to throw, overflow the stack or run out of memory now
    return one of them; coordinates and lengths are held to a 2^25 mm modelling range.
  - **Content after the plan's closing `}`** (a stray `}` or a second `plan` block) is an
    `E_PARSE` on the first trailing token instead of being dropped silently.
  - **`W_SWING_OBSTRUCTED`** decides door-swing clashes exactly; **`E_ARC_RADIUS`** accepts exact
    semicircles and its fix writes a radius that passes; **`W_ROOM_NOT_ENCLOSED`** on a wet
    `room circle` is measured against its `arc` walls.
  - **Circulation facts**: a storey reached only by a shaft now has them, a stair is a way up
    only from a reachable room, and a door's width applies only on the cells it opens.

## [0.25.0] - 2026-10-01

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.37.1`** (spans core 1.36.0 to 1.37.1).
  - **Re-roll refactor action.** A run of statements whose numbers advance by a constant step is
    offered as a `refactor.rewrite` code action that rewrites it into a proven-equivalent `for` loop
    (the same engine as `arch reroll`). It is offered only on an explicit refactor request, never on
    an automatic one, and only for a selection that covers the run.
  - **Rename and find-references find every use of a name**, including uses inside a placed
    component.
  - **`describe --facts symmetry,syntax`** and `mirror: true` on reflected doors and dimensions in
    Plan JSON reach the editor's `describe` consumers; `place` now composes (a component may
    reference the instances it places).
  - **`W_SWING_OBSTRUCTED`** no longer fires on a textbook double door, and its "narrow the door"
    hint quotes a width that clears.
  - **Deprecations surface as warnings**: `while`/reassignment carry an advisory
    (`W_WHILE_DEPRECATED`, `W_REASSIGN_DEPRECATED`); the axonometric view is deprecated.
  - **Accessible output**: `annotate` + `accessible` make a compiled plan keyboard-reachable.

## [0.24.0] - 2026-09-04

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.35.0`.** The vertical datum layer reaches the
  editor: `sill`/`head` heights on openings and storey heights parse, complete and diagnose as
  data (heights draw nothing on the plan). The opt-in axonometric view is a compile option only.

## [0.23.0] - 2026-09-04

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.34.0`.** New advisory `W_DRAWING_OVERFLOW`
  (a drawing that overflows its sheet) and a `sheet.drawing_fits` key in `describe`.
- **Completion offers the 129 fixture categories** in a furniture statement's category slot.

## [0.22.0] - 2026-09-03

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.33.0`.** Twelve silent wrong answers fixed
  (curved-wall circulation, mirrored handed fixtures, lint rules that refused correct drawings);
  one new advisory code, no language change.

## [0.21.0] - 2026-08-29

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.32.0`.** Twenty-six new fixture families across
  five domains are valid furniture categories; fourteen fixture symbols are redrawn.

## [0.20.0] - 2026-08-29

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.31.0`.** Outdoor plans: ground surfaces,
  fences and a site lot line; twenty-one outdoor fixture families; `uses garage` with
  `W_GARAGE_TOO_NARROW`; and `door garage`, the sixth door kind.

## [0.19.0] - 2026-08-28

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.30.0`.** One zero-dependency wall-joinery pass
  for every wall; no new syntax.

## [0.18.0] - 2026-08-26

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.29.0`.** New forms: `roof` (the eaves
  projection line) and `void` (a hole in this storey's floor plate); four new furniture families.

## [0.17.0] - 2026-08-26

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.28.0`.** The room-furniture vocabulary and the
  glyph layer it is drawn on; furniture-bearing drawings change.
## [0.16.0] - 2026-08-25

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.27.0`.** One new language form reaches the
  editor and three lint rules widen, so this is a minor rather than a patch.
  - **An opening's position along a wall is now an expression.**
    `door|window|opening … on <wall> at <pos>` used to accept a single `number` token, which made
    the attachment form unusable from inside a `for` loop — the one place it is most worth having.
    `on w1 at bay * i + 600 width 700` now parses, `let` bindings are in scope there exactly as
    they are for `width`, and completion/diagnostics follow the same expression grammar every other
    numeric slot uses. One deliberate wrinkle the hover and the error text both state: inside
    `<pos>` a `%` is the percent **suffix**, so it always ends the expression and never means
    modulo — write `(5000 % 3000)` if you meant the operator.
  - **Every parse and lex error now carries a code: `E_PARSE`.** Until now the single most common
    failure in the editor — a syntax error — arrived with no `E_*` code at all, so it could not be
    selected, filtered or explained the way every other diagnostic can. It is catalogued, and its
    entry says what makes it unlike the others: resolution never ran, so there is never a quick fix
    to offer and nothing about what the plan *means* has been judged.
  - **`E_DIV_ZERO` and `E_TYPE` from an expression now point somewhere.** A `bin`/`range` node built
    over a literal carried no span, so those diagnostics reached the editor with a real message and
    nothing to underline. The span is now taken from the token stream — first token to last, so it
    covers the whole expression rather than its left half.
- **Three lint rules widened, so the editor may flag files it used to pass.** Every one of these is
  a defect the rule already claimed to catch:
  - `W_FURNITURE_WALL_COLLISION` can see a wall that is not axis-aligned (it opened with a
    `return 0` for anything diagonal, so a sofa drawn straight through a 45° wall linted clean). A
    curved segment is now declined outright rather than measured against its chord.
  - `W_FIXTURE_WRONG_ROOM` measures the fixture's **footprint** against the room's own floor instead
    of asking only where its centre is — at a corner, a piece can be 72% inside three other rooms
    with its centre comfortably in.
  - `W_NO_ENTRANCE` no longer stands down when a shell is drawn entirely from `partition` walls; it
    reads the same access graph `describe()` reads.

### Note

- No change to the extension's own source. Its version moves because the language it bundles does —
  the `.vsix` inlines the core at build time, so users see none of the above until this upload lands.

## [0.15.1] - 2026-08-13

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.26.1`** — the release that ran five shipped
  surfaces nobody's test had ever executed. No new syntax and no new catalogued code reaches the
  editor, but its **diagnostics and quick fixes differ**, because nine core `src/` files changed and
  four of them are on the bundled language server's path:
  - **`W_DIM_INSIDE` no longer offers a quick fix that undoes itself.** "Swap the endpoints" is only
    offered when the swap actually moves the dimension line out of the building. On a dimension whose
    measured run cuts *through* the plan the line reads inside either way, so the old fix was
    re-offered every pass and swapped back forever — applying it from the lightbulb walked the file
    in a 2-cycle. The warning still reports; it now honestly carries no automatic fix, and its
    hover text says so and names the alternatives (measure along a facade, or raise the `offset`).
    The predicate behind it moved to the core's `src/geometry.ts` so the rule and the fix producer
    share one source.
  - **The formatter no longer drops door kinds.** `Format Document` on a file containing
    `door … pocket … slide left` (or any `sliding` / `barn` / `bifold`, or an `open <0..1>` clause)
    used to return it as a plain hinged door — a silent semantic rewrite of the drawing by the one
    command a user is entitled to assume is safe. Shipped since v1.25.0; fixed here.
- **The extension's core dependency range is now guarded.** `editors/vscode/test/lockstep.test.ts`
  requires it to be a string equal to `^` + the core's version, so a core release reddens the
  extension on purpose until someone consciously re-pins. It had sat two releases stale at `^1.24.0`
  because nothing checked it — the `__CORE_VERSION__` bundle-freshness stamp stayed green the whole
  time, since esbuild resolves the workspace symlink regardless of what the manifest declares. Only
  the manifest had rotted.

## [0.15.0] - 2026-08-12

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.26.0`** — the release that made the language's
  descriptions of itself agree with its parser. No new syntax reaches the editor, but two new
  catalogued codes do:
  - **`E_ROOM_ALIGN`** and **`E_ROOM_ALIGN_AXIS`** with their hovers and **quick fixes**. A
    relationally-placed room's `align <word>` used to accept any word at all and silently lay the
    room out against the leading edge — `align sideways`, and `align left` after `right-of`, both
    compiled clean and drew the wrong plan. Both are now refused, and both fixes rewrite the
    offending word alone, so a typo'd alignment is a one-keystroke repair in the editor rather than
    a drawing nobody questions.
  - Completion and hover now derive their relational direction and alignment value sets from the
    core's single tables rather than a second hand-typed copy.

### Fixed

- The extension's `@chanmeng666/archlang` dependency range was `^1.24.0` — **two releases behind** —
  so the range no longer described the core it bundles. It is re-pinned to `^1.26.0`. (The bundle
  itself was current; the `__CORE_VERSION__` stamp test proves what actually shipped, which is why
  the stale *range* went unnoticed.)

## [0.14.0] - 2026-08-11

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.25.0`** — the "orientation & openings" release,
  so the bundled services learn two new language surfaces and stop reporting a window's aspect
  backwards on a courtyard plan:
  - **thirteen new tokens** in the regenerated TextMate grammar and in completion — the plan-level
    **`site { street … hemisphere … }`** block with its `north`/`south`/`east`/`west` and
    `north`/`south` value words, and the door kinds **`hinged`**, **`sliding`**, **`barn`**,
    **`bifold`** and **`pocket`** with their **`slide left|right`** and **`open <0..1>`** clauses;
  - **nine new catalogued codes with their hovers** — `E_SITE_DUP`, `E_SITE_NO_STREET`,
    `E_INTENT_NO_SITE`, `W_ROOM_NOT_EQUATOR_FACING`, `E_DOOR_KIND_CLAUSE`, `E_DOOR_OPEN_RANGE`,
    `E_DOOR_KIND_CURVED`, `W_POCKET_RUN` and `W_DIM_OVERLAP`, the last two carrying
    machine-applicable quick fixes (reverse the slide; bump the dimension out one chain tier);
  - the analysis behind the language services stops deriving positions from a bounding box where
    the shape itself is the honest datum: a window's `facing` is now probed off its own wall (a
    courtyard plan used to report every courtyard-wall window backwards), a concave room's
    circulation anchor sits in the room rather than on the lip of its notch, and `swing into <room>`
    and `furniture … against wall` ask a `polygon`/`circle` room's ring instead of its box.
- Diagnostic messages for obstructed swings, blocked doorways, fixture clearance and narrow walks
  now state the value required, the value measured and the shortfall, and list the remedies —
  including, for an obstructed swing, the door kinds that dissolve the problem entirely.

## [0.13.0] - 2026-07-26

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.24.0`** — the "geometry II" release, so the
  bundled services stop assuming every edge is straight:
  - six new tokens in the regenerated TextMate grammar and in completion — the **`arc (x,y) radius
    R`** wall-body clause with its **`cw`**/**`ccw`** and **`major`** modifiers, and **`room …
    circle at (cx,cy) radius R`**;
  - three new catalogued codes with their hovers — **`E_ARC_RADIUS`** (a radius under half the
    chord describes no circle; the hover's quick fix substitutes the minimum radius),
    **`E_ROOM_RADIUS`**, and **`E_DIM_CURVE_REF`** (a `dim radius`/`dim diameter` naming a missing,
    ambiguous or wrong-shaped element);
  - the analysis behind the language services follows the curve rather than its chord: a circular
    room's area is exact **πR²** in `describe()`, openings on an arc are attributed by **arc
    length**, and `describe().rooms[].floor_circle` reports the true centre and radius.
- Bumped the dev-dependency pin `^1.22.0` → `^1.24.0` to match the bundled core.
- **This upload supersedes 0.11.0 and 0.12.0, which were packaged but never uploaded** — the
  Marketplace still lists 0.10.0 (core 1.21.0) as its only version, so installing this one carries
  the composition, polygon and curve tiers at once.

## [0.12.0] - 2026-07-26

> Packaged but **never uploaded** to the Marketplace; 0.13.0 supersedes it.

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.23.0`** — the "geometry I" release:
  - the **`polygon`** keyword in the regenerated grammar and in completion, making a room a simple
    closed ring (`room … polygon (x,y) (x,y) (x,y) …`) instead of a rectangle;
  - four new catalogued codes with their hovers — **`E_PLACE_POLY`** (relational and in-room
    placement refuse a ring rather than approximating it),
    **`E_ROOM_POLY_SELF_INTERSECT`**, **`E_ROOM_POLY_DEGENERATE`**, and the advisory
    **`W_ROOM_LABEL_OUTSIDE`**;
  - exact shoelace areas and centroid labelling in `describe()`, plus
    `describe().rooms[].floor_polygon`;
  - the `Paint.miterLimit` cap, so an acute wall joint no longer grows a mitre spike in the PDF
    export.

## [0.11.0] - 2026-07-26

> Packaged but **never uploaded** to the Marketplace; 0.13.0 supersedes it.


### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.22.0`** — the "composition" release, so the
  bundled services stop seeing a component as a text macro and a plan as one flat list of rooms:
  - three new statement keywords in the regenerated TextMate grammar and in completion —
    **`zone <id> ["Label"] { … }`**, **`place <component>(…) as <name> at (x,y)`** and the
    **`mirror x|y`** clause (alongside `rotate 0|90|180|270`);
  - **dotted identifiers highlight and complete** (`west.main`, `west.perimeter`): the lexer's
    identifier rule now takes a dotted tail, which is legal in reference positions only;
  - three new catalogued codes with their hovers — **`E_DOTTED_DECL`** (a dotted name used where a
    declaration is expected), **`E_DUP_INSTANCE`** (two `place`s share an instance name), and the
    advisory **`W_IMPORT_EMPTY_FILE`** (`import "x.arch" as x` where the module has no drawable
    body);
  - **a diagnostic raised inside an imported component body now points at the file it was written
    in.** The bundled quick-fix path inherits the accompanying safety fix: `applyFixes` refuses any
    suggestion carrying a `file`, so a "Fix" action on an imported component's diagnostic can no
    longer splice foreign byte offsets into the file you have open (a corruption present since
    imports shipped in v0.10).

## [0.10.0] - 2026-07-26

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.21.0`** — the "vertical" release, so the bundled
  services stop treating a building as one floor:
  - four new statement keywords in the regenerated TextMate grammar and in completion —
    **`level <n> ["Name"] { … }`**, **`stair`**, **`elevator`** and **`escalator`** (with the
    `dir up|down` clause and the stair's `width <mm>`);
  - six new catalogued codes with their hovers — **`E_LEVEL_MIX`** (a drawable statement beside a
    `level` block has no floor to belong to), **`E_LEVEL_DUP`**, **`E_LEVEL_NEST`**,
    **`E_VERT_SIZE`**, **`E_STAIR_WIDTH`**, and the advisory **`W_STAIR_UNMATCHED`** (a shaft whose
    id appears on only one storey connects nothing);
  - diagnostics now carry the storey that raised them, so a fault on the top floor is reported
    against the right level rather than pooled;
  - the analysis behind the language services: `describe()`'s new `levels` / `vertical` keys, and
    circulation clear widths that are measured on a grid sized from the plan's **area**, so a large
    building's numbers discriminate instead of quantising to one coarse cell.
- Bumped the dev-dependency pin `^1.19.0` → `^1.21.0` to match the bundled core.

A single-storey plan with no vertical element behaves exactly as it did under 0.9.0.

## [0.9.0] - 2026-07-26

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.20.0`** — the "sheet & datum" release, so the
  bundled services pick up the whole new sheet surface:
  - four new statement keywords in the regenerated TextMate grammar and in completion —
    **`paper <size> [orientation]`** (with the `A4`…`A0` / `landscape` / `portrait` value
    vocabulary), **`axes { x at … / y at … }`**, **`schedule rooms`** and **`legend`**;
  - the new catalogued code **`W_SCALE_OVERFLOW`** with its hover (a declared `paper` + `scale`
    the building does not fit — advisory, your scale is never silently overridden);
  - the operative drawing scale itself: a `paper` plan's annotation sizes are now a constant number
    of millimetres on the sheet × the scale denominator, so the preview of a large building is
    legible instead of carrying metre-tall room labels;
  - `describe()`'s three new keys (`axes`, `sheet`, `schedule`) behind the same language services.

A plan that declares none of `paper` / `axes` / `schedule` / `legend` renders exactly as it did
under 0.8.0.

## [0.8.0] - 2026-07-25

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.19.0`** — two language-surface releases had
  accumulated (1.18.0's `arch suggest` round shipped without an extension repack), so the bundled
  services pick up:
  - the new **`flush`** keyword (wall-face-referenced in-room placement) in the regenerated TextMate
    grammar and in completion;
  - the new **`dim faces` / `dim clear`** statement forms;
  - four new catalogued codes with their hovers and, where they carry one, their **quick fixes** —
    **`W_FIXTURE_BACK_TO_ROOM`** (a fixture against a wall with its back to the room; fix inserts or
    rewrites `rotate <n>`), **`W_DIM_INSIDE`** (a hand dim whose line lands inside the plan; fix swaps
    the reversed endpoints), **`W_DIM_NO_WALL`**, and the error **`E_FURN_FLUSH`** (`flush` with no
    anchored edge);
  - derived fixture orientation for `in <room> anchor <edge>` placement, `describe().bbox_outer`, and
    1.18.0's stable-ref `suggest` candidates (a suggestion the extension surfaces no longer names a
    wall by a positional auto-id that re-binds on a later edit).
- Bumped the dev-dependency pin `^1.15.0` → `^1.19.0` to match the bundled core.

## [0.7.0] - 2026-07-12

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.15.0`** — a language-surface release, so
  the bundled services pick up: **optional metric unit suffixes** (`3m`/`3cm`/`3mm` fold to
  millimetres; syntax highlighting via the regenerated TextMate grammar), the new advisory
  **`W_ALIAS_MATCH`** (a room's use inferred from an indirect alias like "Powder" → WC) with
  its **quick fix** inserting the explicit `uses …`, canonical quick-fix ordering via the
  core's new `rankFixes`, and the `describe().freedom` placement facts. Bumped the
  dev-dependency pin `^1.14.0` → `^1.15.0` to match the bundled core.

## [0.6.0] - 2026-07-12

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.14.0`**, refreshing the bundled
  language services and error catalog. Diagnostics and `explain` now recognize the eight
  v1.14 **intent-channel** codes (`E_INTENT_ROOM_MISSING`, `E_INTENT_ROOM_COUNT`,
  `E_INTENT_ROOM_AREA`, `E_INTENT_TOTAL_AREA`, `E_INTENT_NOT_ADJACENT`,
  `E_INTENT_UNREACHABLE`, `E_INTENT_NO_DOOR`, `E_INTENT_NO_WINDOW`) surfaced by the core's
  new intent verification (`validateIntent` / `arch validate --intent` / `arch score`).
  Bumped the dev-dependency pin `^1.13.0` → `^1.14.0` to match the bundled core.

_Rebundle only — no new extension configuration or runtime-behavior change beyond the newer bundled core._

## [0.5.0] - 2026-07-11

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.13.0`**, picking up the v1.13 language
  surface so highlighting, completion, hover, and diagnostics cover the new AI-native
  authoring sugar: opening **attachment** (`door|window|opening on <wall> at <pos>`,
  `swing into <room>`, `hinge near start|end`), the **`strip`** layout block, and
  **`furniture … in <room> anchor <corner|edge> [inset <mm>]`**, plus the new catalogued
  codes (`E_ATTACH_WALL_REF`, `E_ATTACH_POS_RANGE`, `E_STRIP_NEST`, `E_STRIP_SIZE`,
  `E_JSON_SCHEMA`, `E_JSON_KIND`). Bumped the dev-dependency pin `^1.12.0` → `^1.13.0` to
  match the bundled core.

_No new configuration or runtime-behavior change beyond the newer bundled core._

## [0.4.1] - 2026-07-10

### Added

- **Marketplace icon.** The extension now ships a listing icon
  (`images/icon.png` — the sanctioned void-tile + plum A-frame mark composition from the
  brand kit) plus a dark `galleryBanner` (`#0f1115`), so `ChanMeng.archlang` no longer shows
  the default placeholder. Icon-only repack; no language-surface or bundled-core change.

## [0.4.0] - 2026-07-06

### Changed

- **Rebundled the core at `@chanmeng666/archlang@1.12.0`**, picking up the v1.12 language
  surface: new plan-level **`accTitle` / `accDescr`** accessibility keywords (highlighting,
  completion, hover) and the new diagnostic codes `E_ACC_PLACEMENT` / `W_DUP_ACC_METADATA`
  in the bundled catalog.

## [0.3.1] - 2026-07-03

### Changed

- **Rebuilt against core `@chanmeng666/archlang@1.10.0`** (was bundled against a
  pre-v1.4 core). This refreshes the bundled language services and TextMate grammar to
  the current language surface — so completion, hover, diagnostics, and highlighting now
  cover everything the language gained since the previous package (room `uses` tags, the
  `opening` element, `against wall` / `rotate` furniture, `dims auto`, and the current
  error/lint-code catalog).
- **Accurate README.** The listing now documents the full LSP feature set the extension
  already provides (hover, completion, go-to-definition, rename, signature help) instead
  of describing it as "minimal."
- Bumped the dev dependency pin `@chanmeng666/archlang` `^1.0.1` → `^1.10.0` to match the
  bundled core.

_No runtime-behavior change beyond the newer bundled core; no new configuration._

## [0.3.0] - 2026-06-27

### Added

- Grammar and diagnostics updated for `dims auto` and the newer lint rules shipped in the
  core at the time.

## [0.2.0] - 2026-06-26

### Changed

- **Bundled with esbuild** into a self-contained, slim `.vsix` — the grammar and
  language-configuration are copied in at build time so the package resolves them without
  `../` paths, and the core is inlined rather than shipped as a dependency.
- Corrected the Marketplace **publisher to `ChanMeng`** and the extension **id to
  `archlang`** (`archlang-vscode` was taken).

## [0.1.0] - 2026-06-26

### Changed

- Packaged against the **published** core rather than a local link.

## [0.0.1] - 2026-06-25

### Added

- Initial release: a language server (LSP) for `.arch` files providing **live
  diagnostics** plus **hover, completion, go-to-definition, rename, and signature help**,
  and **TextMate syntax highlighting** from the shared generated grammar.
