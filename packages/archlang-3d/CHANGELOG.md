# Changelog

## [Unreleased]

### Changed

- A piece of furniture written with `polygon` is a block of its own outline. It filled the box round
  it, so a cut corner or the inside of an L was solid, and the walk and the trim of a door kept clear of
  floor that is free. It stands on the floor under the piece itself, not under the middle of that box. Its row in
  `assumptions` is now `furniture-polygon-as-outline-block`, in place of `furniture-polygon-as-bounding-block`, which
  stays for an island with stools built as a plain box. In Scene3D, a piece's `outline` and `back` are new.

### Added

- A worktop or a counter drawn round a corner from its `back` line is built as the L or U the plan draws: cabinets, doors, a plinth and a
  worktop along each segment, which meet at the corners. It stood as one block over the whole of its outer
  size, with the inside of the L and the aisle of the U filled. Needs a core that reads `back`; update the two packages together (#2836).
- A tall cabinet with a `sections` block is built as the plan lists it: one case of the height written, and in it a
  drawer, an oven, a microwave or a pair of doors for each section, all facing the cabinet's front. The height written
  takes the place of the 2100 mm a `tall_cabinet` stands at otherwise. `assumptions` lists the details the plan does
  not write, such as the size of each door, window and handle. Needs a core that reads `sections`; update the two
  packages together (#2782).
- `squat_wc` and `squat_toilet` are built with a model of their own: a slab 20 mm high with the pan let into it, and
  footrests to 30 mm. Nothing is built below the floor (card RM9.1031).
- `assumptions` has a `room-floor-offset-omitted` row for each room that writes a `floor_offset` other than 0: the
  preview does not raise or lower a floor yet, so the room, its doors and its windows stand on the storey floor
  (card RM9.975). `archlang3d section` and `elevation` say it in a note on the sheet, on stderr and in `--json`'s
  `notes`, with the level the plan gives each floor (card RM9.1096). See
  [the room clause](https://github.com/ChanMeng666/archlang/blob/main/docs/language-reference.md#room).
- A `glazed_sliding` door with `slide both`, which the plan draws as four panels, is built as four closed panels.
  The preview does not open its middle two yet: its panels stand still in the walk, and with `--doors plan` it stays closed
  and `assumptions` has a `door-pose-plan-no-swing` row for it (card RM9.1063).
- `assumptions` has a `window-reveal-omitted` row for each window that writes `reveal` or `frame`: the preview does not
  build them yet, so the frame stands in the middle of its wall. Where the core cannot write the plan as Plan JSON, which
  says which windows these are, each window has a `window-reveal-unknown` row instead (card RM9.1112).
- A door that writes `leaf` is built that wide. The preview builds no door frame, so the gap beside the leaf stays open, and
  `assumptions` has a `door-leaf-frame-omitted` row for each such door (#2857).
- `assumptions` has a `worktop-cutout-omitted` row for each sink and hob set into a worktop that turns a corner: the
  preview builds it as a unit of its own and cuts no hole in the worktop yet (#2836).
- `assumptions` has a `shower-channel-omitted` row for each shower that writes `drain channel`: the preview does not
  build the channel or the level floor yet, so the shower stands on a tray (#2855).

### Fixed

- A plan with errors is refused with the file, the line and the mistake in words, by every command that reads a plan:
  `b.arch:2:3: Room "a" must have a positive size (E_ROOM_SIZE)`. The advice names a command that exists,
  `npx -y @chanmeng666/archlang validate b.arch`. With `--json`, and from `adaptPlan`, each of `refusal.diagnostics` has a new `line` and
  `col` beside its `span` (card RM9.1068).
- `assumptions` lists the reveal round a window (`window-reveal-lining`) as it is built. It gave a head piece (`head: true`) to
  a window too narrow to have one, and in a curved wall just over 62 mm thick where the head, or all of the reveal, was
  too thin to build (card RM9.1049).
- `assumptions` lists the lining of a doorway (`door-lining-default`) as it is built. It gave a head piece (`head: true`)
  to a door or cased opening too narrow to have one (card RM9.1058).
- The number of parts the furniture of one 3D model is built of is bounded. Past the bound every piece of furniture is a
  plain box, from its own underside to its own top, and `assumptions` says how many and why
  (`furniture-parts-over-limit`). Walls, slabs, roofs, doors, windows and their trim are built as before (card RM9.1049).
- `archlang3d <command> --help` and `-h` print what each flag of that command does and exit 0. They were an unknown flag.
- `archlang3d --help` and `-h` print the commands with their flags and exit 0. They were an unknown command, exit 3.
  With no command at all the exit is still 3.

## [0.24.1] - 2027-01-02

### Fixed

- While an inspection state is applied, the viewer keeps its own roof when the inspection mesh has none. It was hidden
  with nothing drawn in its place, even with the roof shown. A mesh with a roof is inspected as before.
- A roof plan writes the level of a mono-pitch roof's high side when that side is written `wall` too
  (`edges eave verge wall verge`), not only `verge`. Where the edge is hidden inside a taller wall neither has a
  level. A high side with a point in the middle of it, as where `wall` changes to `verge`, has one level, not one for
  each part. Scene3D and the 3D preview do not change (card RM9.1007).
- A window in a curved wall 62 mm thick or less has its outside sill and inside board in the 3D preview. The floor plan
  drew the sill; up to 60 mm the preview left both out while `assumptions` listed them as built, and above that it
  built them 1 mm deep or less. They stand out from the wall's faces as on a straight wall, and end at the jambs.
  Thicker curved walls do not change (cards RM9.1011 and RM9.1021).

## [0.24.0] - 2027-01-02

### Added

- `check <model.glb> --json` lists what it did not look at, and why, under `verify.notRun`, and the command prints it.
  `./node` exports `checkGlbFile`, which returns the checks with that list, and `glbOmissions`, with the types `GlbReport` and `NotRun`
  (card RM9.983).
- `build --json` says under `assumptions` that a wall's `material` (`brick`, `concrete`, …) is not in the GLB, one
  `wall-material-not-in-glb` row for each word. The file itself is unchanged (card RM9.983).
- An island with stools along one side (`seating`) is built from its own outlines: the worktop, the cabinets recessed
  under it, and a stool at each place the plan draws one. The island is 900 mm high with the worktop's underside at 870 mm
  and a stool is 650 mm high; `assumptions` lists the three. An outlined island with `seating` no longer stands as a
  plain block. Needs a core that reads `seating`; update the two packages together.
- `assumptions` now says where a piece of furniture at its default height stands up through a pitched roof
  (`furniture-through-roof`, with the lowest underside of the roof it goes through), and where a hung piece goes over the top of the
  wall right behind it though other walls are taller (`furniture-hung-above-its-wall`) (card RM9.982). Heights count from the floor
  the piece stands on. Where there is too
  much to compare, a `furniture-fit-not-compared` row names the storey. The pieces themselves are built as before.

### Changed

- Sections, elevations and the roof plan follow the plan's `sheet text { decimal "," }`: levels, pitches, storey heights
  and the notes that quote them read `+4,237` and `30,5°`, as the floor plan's numbers do. A plan that does not write it
  is drawn exactly as before.

### Fixed

- The 3D preview now decides which side of a window is inside as the plan does for its sill, on a wall of any
  thickness, and so whether the window has a sill, board and reveal. In a curved room beside a wall under 400 mm
  thick, or where a room's edge was a few micrometres from the place the plan looks, 3D could show boards the
  plan does not, or leave out the ones it does. `floorSide` is now written for any window where the two
  readings differ. Needs ArchLang core 1.89.0 or later, as before; an older one still uses the floor polygons.
- On a thick wall written in feet and inches, 3D could show a sill and board where the plan draws none. Both now read
  the floor by the lengths as drawn.
- A window over half a circle now follows its curve: the frame, glass, sill, board and reveal were built
  straight across between its two jambs. Just under or over half a circle, its curve could stand centimetres or more off
  the wall.
- A roof plan writes the level of a mono-pitch roof's high side when the roof is written with `edges` too
  (`edges eave verge verge verge`). Only `rise` had it. A roof set at an angle has it too, where
  corners in whole millimetres leave that side a little off level. Scene3D and the 3D preview do not change.
- A ridge's level on the roof plan moves to the other side of the ridge when a roof window takes the first. It was
  left out "for lack of space".
- The top of a parapet that runs up the sheet is written on the roof plan, past the wall where the figure has no
  place beside it and none outside it either. At 1:50 a wall 200 mm thick or more had none.
- **Behaviour change.** `check <model.glb>` now fails broken or emptied models that it used to pass, and exits 2. It reads the shells back from the file (`V-GEO-02`, after
  the two checks it had) and fails one that is open, inside out or flat, and a node with no closed shell. It also
  fails a file without exactly one scene, the default one; a storey that is moved, turned or scaled; a node with no
  mesh, no material or another storey in its facts, turned, scaled or moved from the rest of the building (furniture
  apart), or drawn as points or lines; animations, skins, morph targets and extensions on a node; and a window whose
  wall is not in the file. A file past a fixed size or count, or with a name past a fixed length, is refused, from
  standard input or a pipe too (card RM9.983).
- A title that looks like a path (`Option A:/ sea view`, `Haus (/home/ office)`) no longer stops `build` and
  `check`. A path the file did not get from the plan's title still does, a network share's (`\\server\share`)
  too (card RM9.983).
- Two openings that overlap along their wall no longer wall each other up (card RM9.968): a light over a door, a window
  over a window, or a window that laps the doorway beside it. Each opening's wall under its sill and over its head filled
  the other's hole, a doorway included. The wall is now only what all of them leave. A plan where no openings overlap
  builds the same output as before. Where there is too much to compare, or the part two openings share cannot be cut
  out, they are built as before, and an `opening-overlap-not-cut` row for each says which.
- A wall under two pitched roofs of its own storey goes up to the higher one, whichever is written first (card RM9.969):
  two `roof overhang`s over the wall a house shares with its wing, or a `roof polygon` over the wing. It followed the one
  written first, and with the lower roof first the wall stopped short and left a hole under the higher. Two
  `roof overhang`s that both reach the storey above are compared there too, and so are two roofs that each cover a part
  of one room, such as a house and its wing drawn as one. Two roofs that both cover the whole of the same rooms keep the
  order they are written in. So does a `roof polygon` that covers no whole room, beside a roof that covers the whole of
  the room it lies over. Where there is too much to compare, `assumptions` has a `roof-heights-not-compared` row.

## [0.23.0] - 2027-01-01

### Added

- A furniture piece drawn as an outline (`furniture <kind> polygon …`) is shown as a plain block the
  size of the box around the outline, and the assumptions list says so
  (`furniture-polygon-as-bounding-block`).

### Changed

- The tops and seats of the nine kinds of furniture that draw their own seats (see Fixed) come from the core's new
  `symbolSeating`. Beside a core without it, those nine kinds stand as grey boxes
  and `assumptions` has a `furniture-seats-not-read` row for each. Update the two packages together.
- For code that reads the family tables: `T0_FAMILIES` has a new `dining_table` family, which takes its word from
  `table`, so the piece now carries the asset `t0:dining_table` and is 820 mm high, to the top of the chairs (it was 750).
  `t0LocalParts` also gives `null` for the nine families beside a core without `symbolSeating`.

### Fixed

- A section or elevation sheet no longer splits an emoji, a flag or a letter with its marks where it
  shortens a storey's or plan's name or breaks a row of text.
- In the 3D preview, a `dining_table` is now built as the plan draws it: the table top in the middle of its
  space, with the chairs round it. It was one table top as big as the whole space, chairs' places
  included, with no chair. A 2000x1400 mm one has a 1384x784 mm top and six chairs.
- Other furniture that draws its own seats now has them in the plan's places too. The chairs of a
  `meeting_table`, an `outdoor_table` and a `workstation` stand tucked under the top, as drawn, where they
  reached out to the edge of the space. The stools of a `bar_counter` and the stool of a `vanity` have the
  drawn size and place, the bench of a `piano` stands where it is drawn, and the top and benches of a
  `picnic_table` have their drawn length. A `reception_desk` already matched.

## [0.22.0] - 2027-01-01

### Added

- Scene3D windows can carry an optional `floorSide` (`1`, `-1`, `"both"` or `"neither"`): the side the
  floor is on, written only where the exact curve and the floor mesh disagree. It needs ArchLang core
  1.89.0 or later. The schema of 0.21.0 refuses this field.

### Fixed

- A narrow curved room beside a thick wall can now have its window sill, board and
  reveal in the 3D preview even where the floor mesh stops short of the curve.
  This fix requires ArchLang core 1.89.0 or later. Earlier cores
  continue to use the floor polygons.

## [0.21.0] - 2027-01-01

### Changed

- In the 3D preview, a `hob` or a `cooktop` no longer has an oven under it. It is the same glass
  plate and four burners set in an ordinary base cabinet with doors, for a kitchen whose oven
  stands elsewhere. A `stove` still has its oven and looks exactly as before. The plan drawing,
  the facts and the checks do not change.
- A `cooktop` now rises with the other kitchen fixtures in the replay, as a `hob` and a `stove`
  already did.
- For code that reads the family tables: `T0_FAMILIES` has a new `cooktop` family, which takes the
  words `cooktop` and `hob` from `stove`, so those pieces now carry the asset `t0:cooktop`.
  `FURNITURE_HEIGHT_MM` lists both at 900, as `stove`; a piece turned off the quarter turns, drawn as a grey
  box, was 750 high.

## [0.20.4] - 2026-12-31

### Changed

- The README says where the core package now keeps the **Check a window** program for work offline:
  `examples/write-an-extension.md`. Up to core 1.86.0 it was in the core package's `README.md`.

## [0.20.3] - 2026-12-30

### Fixed

- A two-point wall marked `close` counts once when choosing a flat roof's height,
  so a shorter wall no longer pulls the roof down by counting twice.
- On an L-shaped roof, a section along a roof window's side now opens the ceiling
  lining only when the cut includes the frame.
- A window between rooms on both sides of a thick wall no longer gets an exterior
  sill just because one room is shallow.

## [0.20.2] - 2026-12-30

### Changed

- The README shows how to check a minimum window width with the installed
  core package.

### Fixed

- In sections through a roof window, the lining now opens on the same side
  as the frame at the jambs, head and sill, including on a gable with a wing.
- A section through an exterior wall no longer draws a heavy joint line where
  rounding separated the wall top from a pitched roof.
- With ArchLang 1.84.0, `archlang3d` identifies an import cycle at the reference
  back to the entry file.
- The guide clarifies that a passage under a raised gable wall keeps the
  nominal wall height as its default head.
- In the 3D preview, separate floor openings stay open in either order, even
  when one fits into the bend of an L-shaped opening. Short windows keep
  their glass below the slab above. Paired corner windows share the wall
  above and below them, and their linings and sills meet diagonally.
  Curved window frames fit thin walls. Furniture follows a raised floor
  even when placed by coordinates. Outdoor mounting heights use the ground
  at each piece.

## [0.20.1] - 2026-12-28

### Fixed

- With ArchLang 1.83.0, a door, window or cased opening across a smooth join between an arc
  and a straight run of one wall now cuts through both runs in the 3D preview.
  On the straight run, the scene records `jambForm: "parallel"` for this cut.
  A door there omits the lining and casing, and a cased opening omits the casing.
- In sections and elevations, the top level now includes the lining of a full-height
  passage. Both drawings count clipped door, window and passage heads even when set to wall
  height. Leave the head off a passage to let it end with the wall.
- A stair or pitched roof hidden below ground no longer adds a construction note to the view.
- A section now gives the distance the building extends past each end of the marked line,
  rounded to the nearest millimetre, including on curved walls. Ends that round to zero are omitted.
- In `roof-plan`, an exposed parapet gap now has a solid line even when the roof reaches
  the inside face of the wall.
- When a landing door starts at or above the next floor, the wall beneath it now stops at the
  underside of that floor's slab. It used to extend into the slab.
- Sections and elevations of shallow dormer roofs no longer show stray dots from very short
  sloping lines.
- Some sections and elevations that previously omitted pitched roofs now show them.

## [0.20.0] - 2026-12-28

### Added

- `Roof.walls` keeps the ordered supports of `roof overhang … wall (wn,we,ws,ww)`.
  A listed flat roof uses the same height and warnings as a `roof polygon` with the same
  outline. A wing can meet the main roof along any listed wall.
  The schema of 0.19.0 rejects `Roof.walls`.

### Fixed

- `archlang3d roof-plan` clips wall tops at upper slabs, taller walls and roofs, and places
  the wall level on a visible edge. A passage without a lintel exposes the ridge, while a
  high window sill can still hide it. A gap in a parapet no longer implies a missing roof
  when the roof reaches the inside face.
- A chimney opening in the roof now clips the ridge, verge and roof window lines, including
  where the house wall closes the flue. A higher coincident eave hides the lower level
  even when the lower eave consists of two collinear edges.
- `elevation` and `section` can draw more views that previously returned `E3D_VIEW_TOO_LARGE`
  (#2545). Each attempt still has a work limit. If a drawing omits pitched roofs, the sheet
  says so.

## [0.19.0] - 2026-12-27

### Changed

- `WalkFloor.outdoorFaces()` reuses its first clipping result. The optional `outdoorOmission()` returns the bounds of all candidate dry tops in µm when the locator could not draw them all.
- A curved doorway now has parallel jambs. Its lining and casing follow the curved head,
  and a wall meeting just one face can leave room for the jamb lining. Scene3D openings
  may carry `jambForm` (parallel or radial) and `hostCircle` (the centre and radius for
  a radial opening crossing arcs).
  The schema of 0.18.0 refuses these two fields.

### Fixed

- `archlang3d build --storey <n>` and `view --storey <n>` now name levels skipped because
  they contain just a hidden roof, including when the number is out of range.
  Both commands still count levels with visible nodes from the lowest, even with `view --roof`.
  The combined GLB keeps those roofs.
- GLB export tries up to 18 local origins if rounding to single precision would flatten or reverse a face.
  All nodes except furniture share one origin across storeys so adjoining walls, windows and roofs stay together.
  If all candidates lose faces, export keeps the one with the fewest losses. Each affected node records
  `extras.archlang.float32LostFaces`. The `V-GLTF-02` result in `build --json` and `check --json`
  reports their sum in `facts.float32LostFaces`. `build` warns with `W3D_GLB_PRECISION` and the number of faces.
  With `--strict` it exits 2 with `E3D_STRICT` and writes nothing. Large integer storey numbers use decimal digits in node names.
- A void flush with a nonrectangular slab or finish leaves it in place and records the missed cut.
  A crossing void is reported and contact from outside is ignored. Short window rails leave room for glass.
  Overlapping roof windows keep the first opening, allowing for rounding along rotated seams.
  Rectangular floors lift only above 100 mm² of overlap. Each warning gives the pair's height difference (RM9.644).
- The house with a stair behind the walls and an angled picket fence in [#2545](https://github.com/ChanMeng666/archlang/issues/2545)
  now draws from both east and west. Sections through the flight can also fit within the same drawing limit
  by reusing the parts outside the stair's sweep. When a view still exceeds the limit, the message can
  point to the largest contributors and suggest what to simplify. Where a hidden stair is left out, the false marks it left on slanted fences go too. Thanks to @SunboX for reporting #2545.

## [0.18.0] - 2026-12-27

The peer range stays `^1.76.0`. What changes though the plan does not: the facts line of a replay in a plan with halls,
storage and the like; the Scene3D, the mesh and the GLB of a plan where a wall ends in a round one; a few lines in the
side views of low roofs; and where the visitor stops at the site's water. The panel that follows `lift` needs core 1.80.0.

### Added

- A garage door that writes `lift` (asked for in #1980) opens in the preview the way it says: the panel
  goes up the wall's inner face and turns level into the room, at the head for `standard`, the written length over it
  for `high`, and not at all for `vertical`. It is built in sections about 500 mm high (24 at most on either side of
  the turn, higher ones in a panel that would need more), with a joint where it turns, so no section of an open panel
  is tilted. The number is a drafting default, in a `door-lift-sections` row. It goes through a roof or a wall in its
  way: compare the figures in the core's `describe()`. The model and every file stay closed, as for the other doors.
  Scene3D has a new optional field, `lift`, on such a door alone, from the core's own figures; the schema of 0.17.0
  refuses a scene that has it. A door without the clause, and every door beside core 1.79.0 or earlier, is built and
  moves as before, byte for byte.
- When the walk has a mesh, the optional `WalkFloor.outdoorFaces()` gives a map of the walk the dry outdoor tops at
  floor level in plan coordinates (µm). Water cuts a hole in the terrace below it. A deck above the water stays on the
  map. A face whose cut cannot be resolved is left off the map, as are the remaining faces if the cut budget runs out.
  The route grid and where the visitor can walk are unchanged.

### Changed

- The facts line of the replay (`archlang3d view --replay`) counts halls, entries, storage, utility rooms and garages
  apart from the rooms ([#2458](https://github.com/ChanMeng666/archlang/issues/2458)): "10 rooms", then "15 other
  spaces (halls, storage, utility)", where it said "25 rooms". The uses are `describe()`'s, and a room counts as an
  other space only when all of its uses are such; one with no use stays a room. Both floor areas then say "all spaces".
  A plan with no such space keeps its line. `ReplayFacts.rooms` is still every room; the new optional `otherSpaces`
  says how many are other spaces, and of which kinds. For a program that reads the strip: `StripItem.id` has the new
  value `"other-spaces"`, and a plan with other spaces only has no `"rooms"` item.

### Fixed

- The walk crosses a corridor with no `room` that stands over the site's water: a lake drawn under the whole house, a
  stream that comes in through a wall. Since 0.17.0 such water stopped the visitor in the corridor, as a courtyard's pool
  does, though the preview roofs it. Water within the walls still stops the visitor in a yard, and wherever the
  preview builds no roof or storey over the place.
- No wall shows in the board that closes a dormer's side on the line of a wing's eaves. 0.17.0 mended the
  dormer's other sides and left this one. The wall ends behind the board and the board goes on over it.
- A section or an elevation draws no line in the slit that rounding leaves between two solids on one sloping plane, as a
  dormer's roof and the board under its side are. A stray line stood there, often twice. A sloping line
  that was drawn in fragments beside itself is drawn once, and lines under 2 µm on a sheet at 1:50 are left out.
  On roofs of about 0.2° and less a level line of a fraction of a millimetre can remain, where heights rounded to a
  thousandth of a millimetre make steps of their own.
- A round standing wall and a straight wall that ends in it share their corners, whether that wall stands or has
  `status demolish`, and so does the piece of a doorway in the round wall where another wall ends. Each cut the curve
  into chords for itself, so a sliver up to 2 mm deep was left between them that no wall owned, about 200 mm² at each
  joint of the hexagon pavilion. The Scene3D, the mesh and the GLB of a plan with such a joint change; of the shipped
  plans these are `aquarium`, `hexagon-pavilion` and `library-pavilion`, and in the Scene3D of `library` the outlines of
  three openings. A plan without such a joint keeps its bytes. Doorways laid over each other keep the chords they had,
  and so does a storey's round wall that walls taken down would give more than 100 corners more, or that stands on a
  surveyed terrain. Where a garden wall ends in a round wall of the house, the slab is cut at the same points; on a
  surveyed terrain, and where the garden walls would give the slab more than 100 corners more, it is not, and its edge
  can stand up to 2 mm from the wall's.
- The lining and the casing of an opening, a door's leaf, the parts of fences and railings, the stringers of a stair and
  the room test beside a chimney round half a micrometre away from zero, as the Scene3D does. In a wall 100.001 mm thick
  they stood 1 µm off its face on one side of the axis only, so a plan and its mirror image about x = 0 differed, and a
  room drawn to the middle of such a wall could pass for a chimney. Only a length or a coordinate that falls on half a
  micrometre changes.
- The README says how a yard on lower ground is walked: the preview lays a yard within the walls at the storey's floor,
  and the walk follows it there. The entry on terraces under 0.17.0 gave this as the walk's own doing.

## [0.17.0] - 2026-12-26

Beside core 1.79.0 a wall end that nothing meets stops at its last point, where it ran on by half the wall's thickness,
so the mesh, the sections and the elevations of such a plan change with the core. Where an entry below says "as before"
or "byte for byte", it compares the two versions of this package beside the same core.

### Added

- Scene3D has three optional fields, written only where a stair climbs past a storey that does not draw it: `climb` on
  the stair (the storey it arrives on and the height to it), and `from` and `unbuilt` on the `on` of a door on its
  landing. Every other scene is written as before. The schema of 0.16.0 refuses a scene that has them, so read such a file
  with 0.17.0. The entry on such stairs, below, says what each one means.

### Fixed

- The walk goes out of a door onto a terrace, a balcony or a landing, and back in (card RM9.584). It counted the slab and
  the rooms alone as floor, so every visitor stopped at the wall's outer face. `walkBuilding` with the displayed mesh
  now takes what the mesh lays of an `outdoor` surface level with the storey's floor. A surface that went down to the
  ground or along a terrain is not walked, nor are water, the treads of outdoor `steps` and their place where they lead
  up or the plan gives no height; fences and a balcony's railing stop the visitor out there. Water, fences and such
  steps now stop the visitor in a yard within the outer walls too, where the pool of a courtyard was crossed. A yard
  within the walls whose ground is lower is still walked at the floor's height. A stair that climbs under a terrace
  with no `void` stops under it, as under a room. Without a mesh the walk is as it was.
- The wall under a dormer ends behind the boards that close the dormer's two sides, as a main wall does behind the
  board under a wing's eaves (card RM9.584). It ended in their face, a patch of wall in each board. The same patch
  stood under a wing's eaves of 25 mm or less, shallower than the board is thick: there the board goes over the main
  wall as deep as the eaves, up to the face of the wing's own side wall. A plan without a dormer or such eaves builds
  what it built. An opening that reaches a board keeps its head, and the wall beside it ends in the board, as before.
  So does the wall at a dormer's side that lies on the line of a wing's eaves: that patch is still there.
- A flight that runs beside a lower landing of its own stair carries a balustrade along it (card RM9.577). Where three
  flights lie side by side and are not all of one length, the third passes the landing between the first two, a
  storey's worth lower, and that stretch of its edge stood open: the edge counted as closed wherever a landing lay
  past it, whatever its height. Each tread is now asked for the landing past it as it is for the flight past it, three
  risers or more lower, with a wall between the two closing it and a doorway in that wall opening it again. The stretch
  is in the same `stair-balustrade-over-flight` row. Three and four flights that lie only beside one another were
  already guarded on each side, and build what they built; so does every dog-leg. A tread whose middle is on the line
  where such a landing ends and the flight below it begins is the landing's.
- A stair that climbs past a storey that does not draw it is built once, over the whole height (card RM9.576). It was
  built twice, a storey each. The climb is the core's: its `stairClimbs` says which storey each `dir up` stair arrives
  on, the adapter writes that on a stair that passes a storey (`Stair.climb`, optional in Scene3D), and the mesh, the walk and the ground
  under the building read it and work nothing out. So the landing, its door and the risers agree with `lint` and
  `describe --facts stairs`; where a lift of the same id stands on the storey between, the core stops the stair there
  and so does the preview. With a core that has no `stairClimbs`, or a Scene3D written without the field, every stair
  climbs to the next storey, as before. `assumptions` has a `stair-rise-past-storey` row with the storey reached and
  the height. Along such a climb:
  - each tread asks the storey it stands in for the walls, columns and openings beside it, so a wall of the lowest
    storey no longer closes the side of a flight a storey over it;
  - the railing stands clear of every slab the climb passes and of the one it arrives at, not of the first alone;
  - a door on a landing over its own storey whose own wall stands past that landing is cut in that wall, as a
    landing door always was. Where its own wall ends under the landing, the doorway is cut in the wall of the storey
    its sill stands in (`on.from`, optional in Scene3D) and of the one over that, by a landing door's own checks
    with that storey for the door's own, and its leaf is built to its head; a roof over the storey the doorway ends
    in lowers the head, however far down the door is written. The door is not built at all, in no wall, with no
    slab opened and no leaf (`on.unbuilt`, optional in Scene3D), where those checks refuse: no wall stands there on
    the door's own, the wall there is of another thickness or on another line, it reaches neither the head nor the
    storey above, another wall or opening crosses the threshold, or the storey over it refuses its cut.
    `landing-door-stops-at-storey-top` then has one `not_built` row with the reason, and a section or a view
    counts such doors on a line of their own;
  - a wall of a storey it passes that a roof cuts low stands beside the treads the roof leaves it under, as on the
    storey the climb starts on;
  - `validateScene3D` refuses an `on.from` under 1 or past the scene's last storey, and a `climb.to` that names no
    storey over the stair's own;
  - the drafting-order replay walks it as one climb, through the storeys it passes;
  - a `rail` clause on the stop it arrives at is not read, and `stair-rail-on-upper-stop` says so;
  - the ground under a storey it passes names no foot or head of it.

  Buildings whose stairs stop on every storey they pass are byte for byte as before.
- Very large plans build in time that grows with their size, not its square (card RM9.570), and what is built is the
  same. A wall of 14 arcs at a chord tolerance of 0.001 mm (10,080 corners a ring) is meshed in about 0.5 s where it
  took 12, and one of 180 arcs (129,600 corners) in about 6 s where it did not finish in 100. 4,996 doors on one wall
  are meshed in about 1 s where they took 4, and 2,400 separate one-room buildings are adapted in about 2 s where they
  took 10. The vertex on a cap triangle's edge, a hole's place among the others, the obstacles beside a piece of trim
  and the floors that overlap are each found through an index (`mesh/box-tree.ts`, `mesh/edge-points.ts`). Splitting
  one cap has a limit on its reads (`MAX_CAP_SPLIT_WORK`): past it the solid is left out and ledgered
  `shell-caps-too-large`, also where it stands under a pitched roof or is a piece of one. The wall of 180 arcs takes
  a fifth of it. One shape is not faster: a long thin outline at an angle to both axes, with its corners in line along
  both sides, is still read corner for corner. It takes a third of the limit at 9,800 corners, the most a room can
  write, and a scene that carries one past about 17,000 corners, which was built before, is now left out and
  ledgered. Along an axis such a strip of 28,002 corners takes a hundredth of the limit.

## [0.16.0] - 2026-12-25

### Added

- `mountReplay` tells its host when the browser takes the WebGL context away and when it is back
  (`onContextLost`, `onContextRestored`, and `handle.contextLost`; card RM9.14). Until now a lost context left the
  preview blank or stale with no word to the host. The canvas keeps the frame it shows, calls made meanwhile are
  remembered, and on the context's return the handle draws again what it was last asked for: the replay time, the
  camera, the storeys, the roof, the settled scene's shadows and the size (a `resize` asked for meanwhile waits, since
  a canvas cannot change size and keep its picture). A picture asked of the presentation meanwhile fails with
  "its WebGL context is lost", no longer with "Picture too large.". A host that passes neither option draws what it drew
  before. The README's "In a page" shows the calls a host has for the storeys shown, a camera it names and that
  frame as a picture; they were already there (`view.showStoreys`, `view.restore`, `view.state`, the canvas's own
  `toDataURL`).
- `build --json` counts each storey's ground surfaces (`outdoor`, not the bare ground of a `site { terrain }`) and fences
  (`fence`, a balcony's or a void's railing among them) beside its walls and rooms (card RM8.3b).
- Where two pitched roofs of one storey lie one over the other, a wall or a column follows the one written first (of
  two `roof polygon`s that share a wall, the higher). Where its top goes up through the other one, the list of
  assumptions now says so (`top-through-lower-roof`, card RM9.280). It does not for a flat `roof polygon`, nor in every
  case where a pitched `roof polygon` that covers whole rooms lies there too.

### Changed

- Beside a roof written over a part of the building, the flat roof the preview assumes no longer goes through the
  slopes or over a garden (card RM9.574). For a plan that writes no roof, see the entries under Fixed on a courtyard or
  garden (RM9.547) and on a `void` over a courtyard (RM9.578); of the list below only the ring of walls touches it, or a
  plan whose roofs cover every room of its top storey whole.
  - Where pitched roofs cover less than half of the outline of the top storey's walls, a band of flat roof no longer
    runs on along the walls under them, through the slopes. A wall that keeps the storey's height keeps the band as far
    as the written roof stays under the flat roof's top: under a canopy against it, and along the lowest part of the
    eaves. Past the preview's allowance the bands stay as they were (`roof-default-bands-unresolved`).
  - A walled garden, a courtyard or a roof terrace no longer gets the flat roof where the plan writes a roof
    elsewhere: a canopy, a porch, a roof on a storey below, or the house's own roof where the garden is larger than
    the house. `roof-open-to-sky` says what is open, and `roof-over-no-room` what is roofed with no `room` drawn
    there, as in a plan that writes no roof. The house keeps the flat roof it had: where the garden alone made the
    roofs' share of the outline less than half, each room they do not cover whole has it outside them.
  - A closed ring of walls inside the house no longer gets a second slab inside the first, with or without a roof
    written.
  - Where pitched roofs cover half of the outline or more, a room they cover half of or more gets no flat roof over
    the rest of it, as before. `assumptions` now says so: a `roof-room-part-open` row for each such room, with the
    area left open (`mm2`). A `roof-default-rooms` row lists the rooms that get the flat roof (`laid`), those under
    the written roofs whole (`under_roof`) and those partly open (`part_open`), where not every room gets it.
  - There the flat roof lies on the walls of the house, as it does under half: it lay on a garden's walls where those
    were the higher.
  The floor slab under a walled garden stays: an `outdoor` surface lies on it.
- The Scene3D JSON Schema (`archlang3d schema scene3d`) names itself `https://archlang.uk/schemas/scene3d/v0.schema.json`
  in place of a placeholder on `example.invalid` (card RM0.10). `v0` marks a draft and is
  not the scene's own `version` field, which stays 1; a `$comment` in the schema says so. Nothing is served at that
  address yet. The shape does not change.

### Fixed

- A passage named after its two rooms (`open between a and b` with no `id`) has its lining and casing, as one with an
  `id` always had (card RM8.6c). A `:`, `/` or space in an id is written as `%3A`, `%2F` or `%20` in the name of its
  node in the GLB (`opening:a|b%3Aopen:lining`); `extras.archlang.id` keeps the id as it is. No other name changes.
  The exception: an `opening` as high as its wall, where none of that wall is left at one end or another wall crosses
  it there, so that the opening runs to the side of another wall or to nothing, has no lining or casing at that end. Opening a shared wall over its whole
  length therefore leaves the walls beside it plain. An opening with an `id` of its own follows the same rule, and
  loses the lining it had there. The list of assumptions names each such end and what it stops at (`opening-end-bare`).
- The list of assumptions gives `null` in place of a height for a doorway's casing leg that is not built (`legs` of
  `door-casing-default`, card RM8.6c). It gave the height the leg would have had.
- An elevation that draws no pitched roofs counts an opening that takes its wall's whole length and runs from under a
  roof that comes down to the floor to under a higher one, among those cut short or left out (card RM8.6c). It could
  miss one.
- Two doorways of one wall whose casings would meet on the pier between them share one leg as wide as the pier, where
  it is at least one casing wide (card RM8.6c). Both legs were left out there. Each doorway builds the half on its own
  side, and the list of assumptions says so, with the half's width (`door-casing-shared`).
- A window centred on the line between two rooms, or one wall thickness from the edge of a room, has its sill and its
  board, on the side where the drawing puts the sill (card RM8.6c). It had neither.
- A stair's handrail that stops part of the way along a flight, where a wall or the stair's other flight takes over or
  where the upper flight of a dog-leg begins its inner one, ends on a newel (card RM8.6c).
  Where a stretch has room for one newel alone, no rail runs past it.
- A flat roof outline of many points beside a pitched roof no longer slows the build: the whole mesh of a house under
  an outline of 800 points took 6 s and now takes 0.1 s (card RM9.280). Where so many edges cannot be read, the list of
  assumptions says so (`roof-cover-unresolved`), and no flat roof is assumed for the house as a whole.
- The flat roof assumed over a top storey with no written roof is open over a `void` of the top storey that ends on a courtyard
  of a storey below (card RM9.578). Only the top storey was read, so a court drawn on the ground floor with a `void`
  over it on the upper one was roofed over. Each void is now followed down. Over a stair that climbs from a storey, a
  room, or what that storey's roof would cover (a hall two storeys high) it ends and the roof stays; through a `void`
  of that storey it goes on. The roof is open only over a courtyard the same rules open on that storey, or over an
  `outdoor` surface drawn outside that storey's walls (a terrace, the ground beside a narrower storey), over that part
  of the void alone, from 400 mm across, and never over the top storey's own walls that carry it. The
  `roof-open-to-sky` row names the `voids` and their area (`under_voids_mm2`), and `roof-over-no-room` no longer counts
  an area opened this way. A void that ends on nothing the plan draws keeps its roof, and a new row says which
  (`roof-over-void-not-told-open`). A plan with a written roof over its top storey, a void over a room, and a court that no
  `outdoor` surface marks on its own storey are unchanged.
- A room under a terrace of the storey above has a floor slab over it (card RM9.558). The slab ended at the upper
  rooms, so under an `outdoor` surface there was only its 50 mm and the section drew the room open to the sky. What of
  the surface lies over a room of the storey below now lies on its own storey's slab, as thick as that
  (`slab-under-outdoor`; `slab-under-outdoor-unresolved` where it could not be cut). Over the ground, a courtyard, a
  void or a roof the plan writes for that lower storey nothing changes. A chimney or a wall of the storey below whose
  written height takes it past the terrace stands on as before, and the slab ends at its faces. Only the storey right
  below is read.
- A section no longer says that the plan writes no roof over a room whose terrace ends at the faces of the walls round
  it (card RM9.558).
- The board that closes a wing's eaves over a lower main roof goes on over the main wall, which stops behind it (card
  RM9.558). The end of that wall stood level with the face of the board and showed as a patch in it. Where the wing's
  own side wall stands in the board, or a door or window crosses it, it stays as it was. In a section or an elevation
  the main wall under the wing's roof is 25 mm shorter for it, and the board before it is not drawn, as no such board
  is. `roof-cheek-walls-unresolved` names a roof whose walls were past the limit on the work.
- A chimney built on an exterior wall, such as a gable, opens the roof (card RM9.321). The house wall owns the side the
  two share, so the chimney was not taken for one and the roof went on through it. The hole follows the chimney's whole
  outside, over the house wall too. It can stand in an inner corner or half on either side of the wall, and is at most
  1,200 mm wide: a wider ring, such as a porch or an annexe, stays a wall like any other. A chimney on the house has a
  `wall-through-roof` row only where a roof stays closed, and a flue beside it now says why it opens none
  (`roof-chimney-closed`).
- The flat roof assumed over a storey whose walls are all written lower than the storey lies on the tallest of them. A
  chimney no longer lifts it to the storey height (card RM9.326).
- The handrail round a `winders` landing is one run. It steps up with the treads as before, and at each step, along the
  landing's edge or at its corner, a post now joins the lower rail to the higher one, where a gap was left (card
  RM9.559).
- The upper flight of a dog-leg stair carries a balustrade on its inner side too, along the treads where the flight
  beside it is three risers or more lower, up to its head (card RM9.559). It had none, with a drop of more than 2 m near
  the top. A wall on the line between the two flights still takes its place, except along a doorway in it, and a `rail`
  clause that does not name the side leaves it out. The ledger gives the stretch (`stair-balustrade-over-flight`).
  The railing of a void above stands clear of the new newel, as of any other. Other stairs do not change.
- An outside stair whose foot hangs over a lower ground (`site { ground … }` or a `terrain`) stands on a plain plinth,
  from the ground to the floor it climbs from (card RM9.502). It is as wide as the stair and as deep as its first tread,
  or its first few where the risers are low. On a slope it goes down to the lowest ground round it; what of the foot
  lies over the building, a deck or a balcony gets none. The plan does not say what stands there, so the ledger has a
  `stair-plinth-assumed` row (`stair-plinth-unresolved` where the preview could not tell what stands there), and a
  section or an elevation that shows the plinth has a note (`section-stair-plinth-assumed`). Those show it only where
  the plan writes `ground`, for they draw no `terrain`. The stair itself does not change.
- A room drawn further from its walls than the thickest wall of the storey is thick, or short of a curved wall, got its
  assumed flat roof with a gap beside it, and nothing said so (card RM9.523). The gap stays, for an open shaft looks the same. A
  `roof-beside-gap-open` row now gives its area, and `roof-beside-gap-unresolved` says where that could not be told.
  For this, Scene3D's `wallArcPoints` is also written for a plan with a roof at a chord tolerance of your own choice.
- `archlang3d roof-plan` lists a roof as hidden where a steeper one covers it and the two share an oblique eave, also
  when rounding left a strip of one or two micrometres of its verge open at the eave (card RM9.523). In a random
  run of 36,000 covered roofs 83 were missing from the list, and 10 still are.
- No list of the plan is passed as call arguments any more, which an engine refuses past its own limit with a
  `RangeError` (card RM9.523).
- In a plan that writes no roof, the flat roof the preview assumes no longer covers a courtyard, a walled garden or a
  roof terrace, nor the walls round one, nor a low wing wall (card RM9.547). An area between the walls is open where
  an `outdoor` surface other than a `balcony` lies there and no `room` does, and where a wall lower than the house
  that goes round no room closes it off. A surface that runs on past the walls, as a driveway into a garage does,
  opens nothing; a garage with no `room` whose walls are lower than the house does open: write a `room` in it. The
  surfaces read are those drawn on the top storey: a courtyard through two storeys that is drawn on the lower one alone
  is open where the upper storey writes a `void` over it (RM9.578, above), and keeps its roof without one.
  `assumptions` lists what is open (`roof-open-to-sky`), and what is roofed though the plan names no room there
  (`roof-over-no-room`). For a plan that writes a roof, see card RM9.574, above; a roof with `status demolish` does not
  count as one.
- A `roof overhang … edges` whose wall runs straight on from a `wall` part into a `verge` part is cut where the
  word changes (card RM9.322). The core joins the two parts into one edge of the face, and the preview gave the
  whole edge the word over its middle: a verge board also along the part against the house, or none along the free
  part. A point in the middle of a wall where the word stays the same still adds no corner.
- A garden wall, a retaining wall and any other wall that runs round no room stand on the ground where the plan writes
  `site { ground }` or a `terrain` (card RM9.557). They stood at the floor of the house, on a strip of its slab, over a
  strip of lawn. The written `height` of such a wall counts from the ground, as a post's does, and its gate and what
  hangs on it go with it. A wall keeps its top and reaches down where it carries something: a flat roof the plan
  writes over any part of it, a pitched roof it is built up to, pitched roofs and the storey above over more than half
  of it together, or a deck under at least a quarter of it. Its gate, and a window with `sill 0`, are then on the
  ground, and its other windows as written. Where the ground is higher than the floor, a wall ends at the slab above
  as any wall does, and one written to end under a roof or a balcony stays at the floor. What of a garden wall is in
  the house's own wall is built as a part of that wall. The flat roof the preview assumes lies on the house alone. On
  a slope a wall has one level foot, on the lowest ground under it. In a courtyard or wholly on a deck it stays at the
  floor, and so does a wall along a room no more than 200 mm off it, one written in the same line as an outside wall,
  and a chimney on the house's wall. With the ground at the floor nothing changes. A Scene3D level names the outline
  without these walls (`house`), and the ledger row is `wall-on-ground`.
- **A garage, shed or other outbuilding drawn with walls and no `room`**, on a storey that has rooms elsewhere, is read
  as such walls: where the ground is not at the floor it loses its floor slab and the flat roof over it, and stands on
  the ground. Give it a `room` to keep them. On a storey with no `room` at all nothing changes (card RM9.557).
- A `lawn`, `planting`, `soil`, `gravel`, `sand` or `water` drawn over the house stops at the walls (card RM9.557). It
  showed as grass on every outside doorstep, and with a lower ground as a green line round the house. One wholly inside
  the rooms, such as an indoor pool or a planter, is still drawn, and so is a lawn over floor
  with no `room`; paving, patios, driveways, decks and balconies are as before. The ledger row is `outdoor-not-over-rooms`.
- `archlang3d section` and `elevation` say that a terrain is not drawn whenever the plan writes one, also beside a
  `ground`, and give the level the ground is drawn at (card RM9.557).

### Documentation

- The README says that a four-slope `roof overhang … edges` is not carried onto the storey above, and which ledger
  row says so (card RM9.322).

## [0.15.0] - 2026-12-25

### Added

- `archlang3d section` draws the finished lining a pitched roof declares (`ceiling`) as one thin line where the plane
  cuts it (card RM9.315). A roof window opens it: the sides of that opening run square to the slope, an assumption the
  sheet states, from the frame to the lining. A void in the floor above opens it with plumb sides, and a chimney goes
  up through it. Behind a floor that stands between a window and the lining the lining goes on, and a window wholly cut
  off like that opens nothing (`section-roof-window-reveal-barred`). A lining written higher than the underside of the
  roof as drawn gets a ledger row (`section-roof-lining-in-roof`), as does a dormer that is cut and declares no lining
  (`section-roof-lining-dormer-open`),
  and a view with too many parts is drawn without the lining and says so (`section-roof-lining-over-limit`). The
  preview and the elevations still show no lining. A section of a plan without a declared lining does not change.

### Fixed

- `archlang3d roof-plan`: two roofs that share an oblique eave or other edge are told apart where the shorter one ends,
  also when the corners round to the micrometre and the two edges are no longer exactly on one line (card RM9.327). The
  arrow of the flatter roof could stand at the top of the steeper one, not at the free end of its own eave, and the
  eave could be drawn whole by the lower one. A roof wholly under a steeper one on such an eave is reported as hidden
  where rounding used to leave it a few micrometres to show.
- `archlang3d roof-plan` says that the plan writes no roof over part of the building for exterior walls with their own
  `height` that turn or meet at an angle but do not close, such as three round a yard (card RM9.327). A straight wall
  that stands free, such as a parapet, still brings no such note.
- `archlang3d build --storey` and `view --storey` refuse a number too large to be exact as bad usage. A very long one
  was read as `Infinity`. The manifest's `--out` now also gives the default name under `--storey <n>`,
  `.storey-<n>.glb` (card RM9.433).
- A door, window or opening written a little beside its wall's line is built in the middle of its hole, which the
  core now cuts on the wall's line (card RM8.8d). Its `centre`, `jambs` and `leaves` in Scene3D lie there too.

These came from the review of earlier work (card RM9.502).

- A full-height lining wall along the inside of an outer wall no longer moves the assumed flat roof off that outer
  wall. An outer wall whose room stops more than half its thickness short of it is covered too. The slab also goes over
  the gap between a room and the outer wall it stops short of, an oblique one too.
- An elevation no longer draws a full-height line on a curved wall that is not there, where the wall curves inwards as
  well as outwards, and where one storey of a curved wall meets the next. Past the view's limit those lines stay and
  the ledger says so (`section-curved-seams-over-limit`); before, a view just under the limit was refused for them.
- The ledger says why a chimney leaves a roof above it closed in four more cases: a second one in the same opening, one
  with an exterior ring, one the opening in the floor misses by a millimetre, and one that starts more than a storey
  below that roof.
- A sheet that leaves out a pitched roof counts, among the openings cut short under it, an unnamed passage in a wall that
  stands on under another roof.
- At a chord tolerance of your own choice, slivers of a curved wall no longer stand up beside the storey above, and
  paving drawn to a curved wall leaves none beside it. Meshes at the default tolerance do not change.
- The level rail of a stair landing reaches its corner newels where the slab above moves them in. It stopped 1 mm short.
- `roof-polygon-gap` also covers one `roof polygon` that ends up to 20 mm short of a room.
- Plans with thousands of doors under one slab, or thousands of garden walls against a house, build several times
  faster.

## [0.14.0] - 2026-12-25

The core peer range rises to `^1.76.0` (`MIN_CORE`): the valleys and the wall dormers below are read from the core's
`roofValleys` and `dormeredSurfaces`, new in core 1.76.0. Update the two packages together. If an
install is forced beside core 1.75, the valleys between two roofs are missing from the model and nothing says so, and
a plan with a `dormer` is refused as a plan that does not parse (`E3D_PLAN_ERRORS`). `E3D_CORE_TOO_OLD` names only a
much older core, one without `resolvePlan` or `hatchKey`.

The Mesh3D and GLB of many plans change, such as those with a flat roof, winders, a `ground` or a `roof_window`; each
entry says which. The ledger rules `stair-landing-solid` and `stair-winders-solid` are gone, and `stair-winders-slab` holds an object
(under Fixed).

### Added

- `assumptions` says when a narrow gap is why roof polygons were not read over a room (card RM9.505, #2065, reported by
  SunboX): `roof-polygon-gap` names the room, the storey of the roofs, the roofs beside the gap, its width and where it
  is widest. It covers gaps of at most 20 mm, such as a valley leaves whose corners were rounded, when closing them
  would be enough for the roofs to cover the room. The model does not change.
- A flight that writes its `risers` (`flight … risers <n>`, card RM9.501, #2262) is built with that many, the one
  onto the landing or floor at its head included, so a flight can have a single tread. Stairs without the word build
  as before.
- `archlang3d section` and `elevation` draw the sides of a dormer, the sloping edge of a floor slab under a pitched
  roof, and roof windows (card RM9.453, #1973). A view with too many sloping parts for them is drawn without them, as
  before, and the sheet names them. The boards that close the sides of a wing's eaves are still not drawn.
- A door on a stair landing (`door … on <stair>.landing`, RM9.478, RM9.481, RM9.492 and RM9.291, #2261) has one
  leaf and frame, even when it opens through an aligned wall above: across an extra vertex, at a flush face, over a
  void reaching into the wall, and along a clear passage through a second upper wall. The leaf and frame stay under a
  third storey's slab, and a short host keeps its own lintel height. The walk can cross the threshold from the
  landing; a slab across the far side blocks it. The ledger reports a cut that stops at the storey top or a slab
  across the doorway. Pass the displayed mesh as the third argument to `walkBuilding(levels, height, mesh)` to respect
  refused threshold cuts too: the mesh records the affected lower levels in the optional `blockedLandings` map.
  `validateScene3D` checks a door's `on` against the stair and landing on its own level.
  Scene3D v1 gains the optional `Opening.on` with the stair ID, landing number and, where applicable,
  the available wall top in µm above the lower floor (`top`) and a crossing slab flag (`slab`).
- `archlang3d section` and `elevation` draw pitched roofs, and the walls and posts under them up to the roof (card
  RM9.452, #1973). The roof's thickness is the preview's assumed 150 mm, measured upright, and the sheet says so. A
  view with too many sloping parts is drawn without its pitched roofs, as before, and says that. Two pitched roofs
  that cross with no valley are named and not drawn. A plan without a pitched roof gives the same sheets as before.
- A stair that ends on winders (`winders <n> turn left|right`, card ST.4, #532) is built: its last winder stands one
  riser under the floor above, the side it is left by carries no balustrade, sections draw it on the same waist, and
  the walk goes off it there. Scene3D v1 gains the optional `StairLanding.exit`. Stairs without winders build as before.
- The steps of an `outdoor` surface (`steps down|up …`, card RM9.432, #1587) are built. Each tread stands from the
  foot of the steps up to its own top (`outdoor:<id>:steps`), and a landing they lead down from is solid to that
  foot; treads that lead up stand on the surface's level. The height is the one the core's `describe()` reports.
  A surface whose steps have a height stays at its storey's floor on a `ground` and on a `terrain`, as a `deck`
  does, and the terrain is open where it would cover the treads. The viewer's ground plane goes down to the lowest
  foot of the lowest storey's steps, or, on a written `ground`, is open over treads below it. The exported file has
  no such plane. Where the plan states no height the steps are part of the flat surface, and the ledger says why
  (`outdoor-steps-flat`); it gives the height of the others and where it came from (`outdoor-steps-solid`), and
  says so where the level they start at is not known (`outdoor-steps-start-at-floor`). At most 20,000 treads are
  built, and the plane is opened over at most 500 flights. Over a building, a landing and its treads are 50 mm
  thick, not solid (`outdoor-steps-over-building`). A lawn or other surface over the steps is open there, on a flat
  `ground` and with none too (`outdoor-open-over-steps`). Sections and elevations follow, and say where treads at
  or below their ground line are not drawn. Scene3D v1 gains the
  optional `Outdoor.steps`. A plan without the clause builds the same Mesh3D and GLB as before.
- A `roof polygon` with planes now shapes the storeys above it, as a `roof overhang` does (cards RM9.420,
  RM9.448, RM9.465 and RM9.499, #2065, reported by SunboX). Inside its outline their walls without a `height`
  end at its underside, and no flat roof is assumed under it. It can cover a whole room alone or with other polygons on its storey. No nearer roof may cover
  the room. Its underside must rise at least 150 mm above that room's floor, and every storey from its own up to
  the one below needs a written `height`. Where
  neighbouring polygons or a carried overhang meet, the walls they share follow the higher slope, in either order,
  also where one stops at the boundary of a room the other spans. A room left partly
  open or under roofs too low to qualify keeps its walls and its assumed flat roof.
  Floor that no `room` is drawn for goes by the same rule. A terrace marked `outdoor` gets no assumed flat roof.
  The sheet of a section says so.
  The ledger says `roof-over-storey-above` in place of
  `roof-over-storey-above-not-read`. Scene3D v1 gains the optional `carried[].polygon`, `carried[].outlinedAreas` and
  `undrawn`. A flat canopy or a lone polygon over part of a room changes nothing. A plan without a pitched
  `roof polygon` builds the same Mesh3D as before.
- Wall dormers (`roof … dormer`, card RM9.430, #2067, reported by SunboX) are built: the dormer's roof, the main roof
  open under it, a board on each side between the two (`roof:<id>:cheek`), and the outer wall up to the dormer's
  underside, so a window stands in it at its written height. The roof plan draws the dormer's edges, its valley, its
  pitch and its eaves height; sections and elevations take the wall up to a height of its own there. Scene3D v1 gains
  the optional `RoofPlane.dormer`. The ledger gives the line where the two roofs meet (`roof-dormer-from-planes`).
  A dormer may end under a wing's roof or run through it (card RM9.461): the higher roof is kept, and a board closes
  each step between the two. A building with more dormers than the geometry budget allows shows the main roof
  unbroken, and the ledger says why (`roof-dormer-not-drawn`). An attic whose floor a dormer rises through has
  the lower storey's roof over it (card RM9.463): its walls end under the dormer between the dormer's sides and under
  the main roof beside it, and no flat roof is assumed there. A side on the line of a wing's eaves is closed between
  the two roofs whichever is the higher, and no board stands in a chimney's flue. A plan without the clause builds the
  same output as before.
- Where only one side of a gable leaves its `eaves` to the storey's height (card RM9.207), the roof plan's note says which
  side of the sheet that is, and the ledger's `eaves_mm` row (`roof-eaves-storey-height`) has the value
  `{ side, height_mm }`. A roof that writes no `eaves` at all has the number.
- `stair … rail <sides>` decides which sides of a stair carry a balustrade (card RM9.421, #2066, reported by
  SunboX): `rail none` builds none, `rail left` the left one of the page alone, on every flight and landing that
  has that side. A named side with a wall past it still takes none. The ledger gives the clause
  (`stair-rail-from-plan`) and each open side it leaves bare (`stair-rail-omitted-by-plan`) as the author's, and the
  other sides as read from the shape. On the storey above, beside a `dir up` stair of the same id, the clause is not
  read (`stair-rail-on-upper-stop`). Scene3D v1 carries it as `Stair.rail`. A plan without the clause builds the same
  Mesh3D and GLB as before; sections and elevations draw no balustrade and do not change.
- `site { ground <mm> }` moves what is outdoors to that ground (#2071). Before, the 3D preview left it at the
  floor whatever the plan wrote. The surfaces, fences, posts and furniture of the storey at the ground go to
  its height. A `deck`, a `balcony`, whatever lies over the building and every higher storey stay. So write
  the landing of an outside stair as a `deck`. A surface partly over the building is cut there, and a fence
  where it crosses. A post that carries something keeps its top. The step at the door is shown as it is, and
  so is the gap under a house without a cellar. The replay's ground plane lies at the same height, open over
  a cellar or a sunken yard. The ledger names each element that moved
  (`outdoor-on-ground`, `fence-on-ground`, `column-on-ground`, `furniture-on-ground`), a stair that ends on
  a surface that moved (`outdoor-on-ground-at-stair`), the gap (`slab-over-ground-gap`) and a surface that
  could not be cut (`outdoor-ground-cut-unresolved`). Scene3D v1 gains the optional `meta.groundLevels`,
  Mesh3D `ground` and the replay's data `ground.area`. Sections and elevations follow. A plan without
  `ground` builds the same Mesh3D and GLB as before.
- `site { terrain { tri … } }` is built in the 3D preview and in the GLB (#2071, card RM9.428). The triangles are
  the ground as you wrote them, 50 mm thick and open where the building reaches down into them, so a cellar door
  on the low side is clear. Lawns, paving and drives are cut along the triangles' edges and lie on the slope.
  Fence posts and pickets stand upright on the ground under them, with the rails along the slope; outdoor posts
  and furniture stand there too. A `deck` and a `balcony` stay at the floor. Nothing is guessed past the
  triangles: what lies there is at the plan's `ground` where it writes one, else at the floor, and the ledger
  names it (`outside-terrain`). Both the ground and the surfaces on it are open over a deck or an outside stair
  that lies lower than the slope; a surface written after a deck lies on it. No retaining wall and no earthwork is added. A terrain too large to cut is left
  out whole, with the warning `W3D_TERRAIN_TOO_LARGE`; one that is not built, or not all of it, once the cuts are
  made has the warning `W3D_TERRAIN_INCOMPLETE`, which `meshWarnings(mesh)` gives a caller of `buildMesh`. The CLI,
  `--strict` and the playground read both. The bare ground is the node `outdoor:terrain:ground`, shaded in the viewer to stand
  out from the ground plane (card RM9.466), and the camera does not frame
  it. Scene3D v1 gains the optional `meta.terrain`. Sections, elevations and roof plans still draw the ground
  level and say so. A plan without a `terrain` builds the same Mesh3D and GLB as before.
- Each `roof_window` opens the roof in the 3D preview, with a 40 mm frame and a pane in the slope (#1608). The
  GLB names them `roof:<id>:frame` and `roof:<id>:glass`. Both hide and show with the roof. The replay page
  shows the opening and its frame without the glass. The frame's size is a default
  (`roof-window-frame-default`); a window too small for it, one that overlaps another, one a chimney passes
  through or ends in, and any in a roof that could not be cut are not built (`roof-window-omitted`). Where a window
  gives way to a chimney, one that overlapped only that window is built. A plan without a roof window builds the same
  Mesh3D and GLB as before.
- `--doors plan` opens doors that slide as the plan draws them, at their `open` (half open where the plan
  writes none; card RM9.145, issue #1605). A `barn` leaf parks on its `swing` face of the wall beside the
  doorway, a `pocket` leaf inside the wall, and `slide both` parks one leaf past each jamb. A `sliding` or
  `glazed_sliding` door shows its two panels on two tracks, so at most half the doorway is clear. `bifold`
  and `garage` doors stay closed (`door-pose-plan-no-swing`). A barn leaf that crosses another wall is
  ledgered `door-leaf-through-wall`, and a leaf thinner than 40 mm (a bypass panel's 18 mm, a pocket leaf
  in a thin wall) `door-leaf-thinner`. Scene3D v1 carries `Opening.open`, and `mirror` on a reflected
  `sliding` or `glazed_sliding` door; a Scene3D without `open` still builds those doors closed. The default
  build (closed doors) keeps its Mesh3D and GLB bytes, except for a `slide both` door (see Fixed).
- `archlang3d build --storey <n|all>` exports one storey to GLB at its original height.
  As in `view`, 1 selects the lowest storey, including a cellar. The default is still the whole building.
- A flat roof whose height the plan writes (`roof … eaves <mm>` with no pitch, card RM9.464, #2062) has its top there
  in the preview, in sections and in elevations; the note on a roof plan gives its level. Walls and posts keep their
  own height; `assumptions` and the sheet say where they end below the roof, and `assumptions` where the roof lies in a storey above. Scene3D v1 gains the optional `Roof.top`. A flat roof without the clause lies where it did.

### Fixed

- A chimney through a floor void can open the next storey's roof. Each flue in a row that shares
  a side with the previous flue gets a reason for staying closed. A room drawn to the shared
  wall's centreline no longer gets that message (RM9.321).
- A failed roof cut at one attic wall joint leaves independent joints intact. The notch warning
  counts only the part the lower wall owns. Tiny pieces under a slope follow it, and the assumed
  flat roof drops returns and rings narrower than 1 mm along axis-aligned edges (RM9.326).
- The half-coverage test for the assumed flat roof
  measures the area of the wall footprint (RM9.77). The roof plan draws a downhill arrow only
  where it fits and reports omitted arrows (DS23).
- A stair's handrail and newels no longer run into the slab of the storey above where its opening is as large as the
  stair (card RM9.288). They stand inside the edge of the opening, so the last steps up to the floor keep their
  railing. Where the opening is missing or smaller than the stair, the railing still passes through the slab, as the
  steps do. If the slab is too large to read, the railing is not moved and the ledger says so
  (`stair-rail-slab-unread`).
- A slab grazing a jamb no longer lowers the whole opening or removes its sill and board. Only strips
  along arc chords use the selected curve tolerance. Scene3D v1 records optional `Level.wallArcPoints`
  for such cuts at non-default tolerances. Each face of a doorway fits its casing to the slab and roof
  above. A lower roof outside the room leaves the trim intact even at a flush inside corner.
  Window sills and boards check their spans as well as their ends, and name an obstructing roof.
  A slab cut by a carried roof gets one cut area including the part over a short landing door (RM9.291).
- When a section or elevation omits a pitched roof, the opening count includes a passage named after its
  rooms if its entire wall disappears. A door that loses only the casing above its head no longer counts
  as cut short. Where the assumed flat roof follows a convex curved wall, different divisions of the
  same arc no longer draw a seam at the eave (RM9.297).
- A pointed parapet leaves its terrace open. The flat roof stays over the annexe walls when the room stops just
  short of them, without extending onto a parallel garden wall behind them. Opposite knee walls keep the floor between
  them, and the flat slab clears crossing slopes. The ledger records a lawn opened over just a stair landing, and
  unresolved roof coverage without discarding a proven cover. Stair and trim probes read nearby gables in a row of
  houses. Stair sides, roof crossings, chimney openings and local trim heights count their geometry work (RM9.448,
  RM9.499).
- Leftovers of roofs, walls and surfaces in the preview (cards RM9.471 and RM9.493). A lawn or paving on a ground above
  the floor is open over a deck, a balcony or a yard that stays below it. The treads of a flight past the end of a wall
  carry the balustrade, also above the middle tread, where they had none. A wall that the wall above only laps goes up to
  the roof, and no thin post stands at a sharp corner of unequal walls. A top-storey room that the written roofs cover
  less than half of keeps an assumed flat roof, with the walls along it, and the sheet says so; a terrace drawn as a
  `room` gets one too, one drawn as `outdoor` does not. Two roofs up to 2 µm apart cover a room together,
  knee walls a little out of parallel are no parapet. Where one of two roofs laps a room that the other shapes, the
  higher sets the walls they share however far apart their heights are, a `roof overhang` that covers no whole room
  included; two that end exactly at the line between their rooms are still not compared. New ledger rows:
  `balustrade_run_mm`, a flat roof written lower than its own thickness (`roof-flat-below-floor`, also a note on the
  sheet), a ground plane that could not be opened (`ground-plane-cut-unresolved`) and rooms beside a roof whose cover
  could not be told (`roof-beside-rooms-unresolved`). A slope left uncut by the assumed slab reads `uncut_mm2`. A plan with
  2,000 stacked lawns or 200 wings builds several times faster, with the same result.
- Each winder is now a tapered slab, so a door below the turn is visible in the 3D preview (#2262, reported by
  SunboX, RM9.476). Its depth is the greater of the stringer's depth below the nosing line and one riser rounded
  up to a whole micrometre. The slab never extends below the finished floor. The walk can pass under a landing
  or winder with at least 2 m of clearance from the finished floor to the underside (RM9.484).
  The ledger drops `stair-landing-solid` and `stair-winders-solid`. For a winder landing,
  `stair-winders-slab` records `risers_form(landing N)` as an object `{ form, thickness_mm }` instead of the
  string `"solid"`. The `form` is `"slab"` and `thickness_mm` is the nominal depth before clipping at the floor.
- Where a section or an elevation leaves its pitched roofs out, its notes say what is missing as it is (card RM9.451).
  Roof windows that are not drawn are counted, where only `--json` said so. Where a wall or a post under the roof goes
  up to the floor above, the note no longer says that all of them end at the roof. An attic's walls are "not drawn" and
  not "inside" the roof, its gables named where it has any, and no height is given that no wall, post, door or window
  is drawn up to.
- A `roof_window` marked `status demolish` in a roof that stays is no longer built or drawn on the roof plan, and the
  roof is closed where it was (card RM9.334): the preview shows the building after the work. A new window or chimney
  in its place opens the roof as usual. The ledger has
  a `roof-window-demolish-omitted` row for each, and the roof plan says it once. Without such a window nothing changes.
- A wall under a storey whose floor has many teeth is cut along that floor much faster: with 100 teeth over a wall
  folded 40 times, about 1 s where it took 16. What is built is the same.
- Finding what of a storey stands under the one above, and cutting it there, has a limit on its work now
  (`MAX_SLAB_CUT_WORK`, card RM9.439), and reads only the slab near each wall or column: 300 short walls that each
  cross the edge of a room with 300 teeth took two minutes, and take 3 s. A wall or a column past the limit keeps
  its height, and its row says that the limit is why (`part-under-slab-above-not-cut`,
  `part-under-storey-above-not-cut`), once a storey for each. A demolished wall has the row too (card RM9.440). The
  boards of a wing's cheeks are cut within the same limit. Two edges that lie across each other's extent are counted
  in full, crossing or not.
- A long fence over a `deck` of many corners, on a plan with a `ground` or a `terrain`, reads only the edges beside each
  post, picket and rail (card RM9.440). What is built is the same.
- Laying a storey's slab out of its rooms has a limit of its own (`MAX_SLAB_REGION_WORK`, card RM9.440), and each piece
  of a room reads only what overlaps it. Two rooms with 300 teeth of different depths took a minute and a half; one
  such room with two large rooms over it took more than three minutes. Each takes about a second, and so
  does a room with 600 teeth beside 2,000 small triangular ones, which took more than three minutes. The first room
  past the limit and those after it are added whole, and their rows (`slab-room-unsplit`) say so.
- Where two walls of the storey above that are not equally thick meet over a corner, or a thick one ends on a thin
  one, the thicker wall below no longer sends a thin post up to the roof beside them (card RM9.440). The same holds at
  corners that are not square, where equally thick walls left such posts too, up to about 170 degrees. Only what is left
  at a corner the walls below turn as well stays down: a wall that runs on, ends or turns away there goes up as before.
- A gable or another wall under a slope that rises past a flat roof beside it no longer stands in that roof's slab: the
  slab stops at the wall's face, and the ledger says so (`wall-through-roof`, card RM9.440).
- A demolished wall only partly under the storey above goes up to the roof past it, as a wall that stays does (card
  RM9.440).
- A section or an elevation stops a post at the edge of a sloped roof under that roof when the storey above ends over
  the post too (card RM9.440). The part past the storey above was drawn up to the post's highest point.
- Where a wall of the storey above ends on a lower wall, square to it, the lower wall now goes up to the roof beside
  that end (card RM9.439). A groove as wide as the upper wall was left in it, without a row.
- Where a carried roof cut the attic floor, one of two chimneys that share a side, written without that side, no longer
  goes up through the roof open there when the other stops under the floor (card RM9.439): both stop, and so does every
  further one of a row (card RM9.440). Beside a floor no roof cut, it still goes up.
- An `outdoor` surface where a carried roof took the attic's floor away is no longer lifted by 0.5 mm as if it lay on it.
- Where two `outdoor` surfaces overlap, the upper one now covers the lower one after zooming in too. The
  lower one came through in stripes, or covered it completely (#2064).
- A road, a pond or a path over a lawn stays whole in the viewer on a large site too (card RM9.437). On a site of
  200 × 120 m the lawn covered most of them, from the free camera and when walking upstairs. The free camera and the
  walk now draw each surface behind the ones that lie over it, on a site of any size. The replay and the preset views
  do so where the plan measures more than 60 m corner to corner. On a smaller site they draw as before, and there a
  surface can still be hidden in part until you turn the view. The Mesh3D and the GLB do not change.
- The free camera and the walk no longer cut off the far corners of the ground plane, which showed round a small
  building or where the plan writes a low `ground` (card RM9.437).
- A closed `barn` or `pocket` door written `slide both` is two leaves that meet at the middle of the doorway,
  no longer one panel, and walking up to it moves each leaf past its own jamb (card RM9.431). The Mesh3D and GLB
  of a plan with such a door change; every other plan keeps its bytes.
- A wing's roof now meets the main roof at two valleys, with no gap between them (card RM9.314, #1731, #1734). The
  planes are the core's own (`roofValleys`): the wing runs on to the
  main roof, the main roof is open between the valleys, and the walls at the junction and a door in them follow the
  wing. A 25 mm board closes the main roof's end under the wing's eaves (`roof-cheek-board-default`); over a main
  wall that ends lower, the wall line is closed as far as the wing's own wall, at the house's corner and up to the
  valley too. Where the storey above stands in the way, the
  boards stop at its slab and go on from it beside its walls. The roof plan draws the valleys as
  thin solid lines and no longer says the meeting is not declared. The ledger lists each valley
  (`roof-valley-from-planes`); a chimney of an attic the wing is not carried up to opens the wing's roof where it comes
  out there, not the main one's that is open under it (card RM9.440). Scene3D v1 names the new edges `valley` and `cheek` in `RoofPlane.edges`. A plan
  without such a wing builds the same Mesh3D and GLB as before. A wing as high as the main ridge is still drawn as
  declared. A roof window that reaches past the wing's eaves line or a valley is left out and listed
  (`roof-window-under-wing-omitted`). A roof plan with six or more wings on one side of a house can pass the limit
  on its work and be refused. A joined wing names its own wall in `Roof.wall`.
- An attic's floor slab and its finish no longer stand out of the roof carried onto the storey from below (card
  RM9.380, #1731). In that issue's plan the slab came out by up to 150 mm at its four corners and the finish by up
  to 5 mm along the eaves. Where the floor ends over the roof's eaves the slab now stops at the roof's underside and
  the finish in the middle of the roof's thickness; the rooms' areas and the clear heights stay as they were. The
  slab stays whole behind a wall that stands there at its own height, under the attic's own roof, in a room its
  outline covers, under a wall or a chimney that stands on it, and over a roof that only passes beneath. An open
  terrace over the eaves, with no wall round it, goes too when it shares an edge with the attic's floor. A wall or
  stack of the storey below goes on up where the slab over it is gone; a closed stack that only a part of the slab is
  gone over stops under the slab, whole, and under the roof where that is lower (`top-follows-roof`), so no stub of it
  shows over the slope. The ledger gives the area and the roofs
  (`slab-cut-under-carried-roof`, `floor-cut-under-carried-roof`); `slab-not-cut-under-carried-roof` and
  `floor-not-cut-under-carried-roof` say that a cut could not be made or would pass the limit on this work, and the
  slab or finish is whole. A section or an elevation with too many sloping parts leaves the slab's sloping edge out and says
  so in its notes.
  The viewer's walk still walks on the declared room. No published example changes.
- A solid under a sloped roof that closes to nothing at two corners in a row no longer has a doubled triangle
  there.
- A flat roof lies on what carries it, no longer on the tallest wall of its storey (#2062). `roof overhang` lies
  on the wall it follows. A `roof polygon` without a pitch lies at the storey height when a column, or a wall
  without a `height` of its own, stands under its outline. Otherwise it takes the height that the greatest
  length of wall inside the outline has, measured along each wall's own line (`Wall.line`, new in Scene3D v1);
  lengths within 1 mm of each other are a tie, and the lower height is taken. A wall counts when more of it lies
  inside than the storey's thickest wall is thick (and 1 mm for rounding), or all of it: less is a neighbour that
  ends in a shared corner. A chimney never counts. Without any wall it is the storey height. The assumed roof
  lies at the storey height, or on the walls when all of them are lower. A taller wall goes through
  (`wall-through-roof`): the slab stops at its faces, and a closed chimney opens it along its outer face, as in a
  pitched roof (`roof-opened-for-chimney`). A slab whose cut round a wall does not resolve, such as a comb-shaped
  one over a long wall, stays whole (`roof-walls-unresolved`). The ledger gives the height and where it comes
  from when it is not the tallest wall's or the walls differ (`roof-flat-height`). Scene3D v1 names the wall a
  flat `roof overhang` follows in `Roof.wall`. A flat roof that still lies on its storey's tallest wall keeps its
  geometry, in Mesh3D and in GLB, though the ledger can gain a `roof-flat-height` row; every other one moves. It
  is lower than before, except where all the walls of the storey are lower than the storey and a `roof polygon`
  stands over a column or over no wall: that one is higher, at the storey height.
- A wall or a post only partly under the storey above reaches the roof where it is clear of it (#2063). The
  whole wall used to keep its storey's height, which left a gap at the eaves and an open gable beside a loft.
  The part under the storey above is unchanged.
- A stair along a wall no longer gets a balustrade because the wall has a window there (#2068). A window with
  wall under it closes the side as the wall does; a door, a passage and a window down to the floor leave it
  open, unless the tread there is already at the opening's head. The ledger says how a window beside each flight or
  landing was read (`stair-side-beside-opening`).
- A wall that ends below the tread beside it, a low one or one the roof cuts, no longer counts as a wall there, with an
  opening or without: that side gets its balustrade (card RM9.440). A free stretch of a flight's side is still judged
  once, at its middle tread, so a wall that ends between that tread and the top ones leaves the top ones without. A wall
  whose written `height` is the storey's stands beside the last treads as any other wall does. Beside a winder landing
  each tread is judged at its own height.
- A roof plan can now draw the gable over 20 low cellar walls from #1734 within the existing work limit.
  It skips visibility comparisons for wall tops proved hidden under one slope. A refusal, whether in the
  geometry or while placing labels, names lower storeys and walls with an explicit `height` when either
  makes at least a tenth of the count.
- A roof plan draws every outer wall of a building that touches nothing, such as a shed apart from the house with no
  `roof` of its own (#1734, reported and fixed by SunboX). It was missing from the sheet, and no note said so. Its
  walls are now solid lines, and the sheet says that part of the building has no roof.
- A roof plan compares each edge of the outer walls only with what that edge's own box reaches, no longer with
  everything that touches the whole outline (#1734, from SunboX's patch). Larger houses are drawn within the same work
  limit: the 20 cellar walls with a dormer cost 595,572 looks in place of 2,791,084. A sheet that was drawn before
  is unchanged.

## [0.13.0] - 2026-12-23

The core peer range stays `^1.61.0` (`MIN_CORE`). A roof that covers a storey above its own is read only
beside core 1.75.0 or later.

### Added

- The browser viewer can be walked, inspected and presented from code. `walkBuilding`, `walkFloor` and
  `walkRoute` give the floors and a route through them; `MountOptions` gains `inspection`,
  `presentation`, `renderScale` and `transition`. New types: `WalkFloor`, `WalkPose` and `WalkStop`, and
  from the `browser` entry `Inspection`, `InspectionState`, `Sample`, `Section`, `Daylight`,
  `Presentation` and `PresentationOptions`. The playground's Walk, Inspect and Present tools use them.
- Roof plans draw the visible outline of each `roof_window` with a thin solid line. A fully hidden
  outline gets one `roof-plan-window-hidden` ledger row. Scene3D v1 carries the window id, host roof,
  plane index and projected corners in `Level.roofWindows`, absent when empty. Mesh3D and GLB
  cut no opening for a window.
- A chimney opens each pitched roof whose top face it clears across the entire wall, including
  a roof carried from below. The wall must have a written `height`, one independent closed loop,
  no door or window and no room inside. Exterior walls and rings surrounding the roof are excluded.
  The cut follows the outside wall face through the slopes, fascia and verge boards
  (`roof-opened-for-chimney`). The ledger explains partial penetrations, a second flue that
  shares a side with the first and nested exterior rings (`roof-chimney-closed`). A chimney joined
  to a house wall does not open the roof and has the `wall-through-roof` row alone. If the cut
  fails, the whole roof stays in place (`roof-chimney-cut-unresolved`). The preview omits flashing
  and fire clearance.
- `archlang3d roof-plan <plan.arch>` (card DS23) writes one SVG sheet of the roofs the plan declares, seen
  from above: each roof's outline and ridge, the outer wall face dashed under a roof and solid where none is
  written, the top of a wall whose `height` the plan writes, one downhill arrow a plane with its pitch in
  degrees (one decimal, from the plane), the levels of ridges, eaves (at the outer wall face for `roof overhang`,
  at the outline's edge for `roof polygon`), high sides and wall tops from ±0.000 in metres, a north point
  for a visible `north` setting, and the fixed words 示意，非施工图 / Schematic, not for construction.
  On an `edges` roof, a thin solid line marks each visible hip. A valley in the declared faces
  is refused as invalid roof data. Where roofs overlap only the higher is drawn. Their undeclared
  intersection line and a roof wholly under another are omitted. The sheet, stderr and `--json`
  report these omissions (`roof-plan-*` rows in `assumptions`). A plan that
  declares no roof planes is refused, `E3D_NO_ROOF`, exit 2, with a paste-in `roof` line only when it has
  been checked on that plan. The sheet, stderr and JSON notes count labels that did not fit. Flags `-o`,
  `--curve-tol`, `--json`; `drawView(source, { kind: "roof-plan" })` does the same from code. No section,
  elevation, Mesh3D or GLB moves.
- `archlang3d section <plan.arch> [--at <mark>]` and `archlang3d elevation <plan.arch> --side <side>`
  (card DS13) write one SVG sheet each: the view's lines, the cut structure filled, the ground line, a
  level mark a storey and one at the top, the storey heights, the plan's axes, a title with the scale,
  and the fixed words 示意，非施工图 / Schematic, not for construction. `--side` takes a compass side when
  the plan's `north` is a whole quarter turn and the sheet's `top`, `right`, `bottom` or `left` always.
  Pitched roofs are not drawn yet; what stands under a pitched roof stops at one height, the
  lowest its underside gets over the outer walls, under several roofs each part at its own, and a wall
  that writes a `height` keeps it. The sheet, stderr and `--json` (`notes`, `assumptions`) say what is
  missing: a part with no storey and no written or assumed roof over it (`section-no-roof-written`) and the gap between a raised slab
  and the ground (`section-omits-below-slab`) too. The default file takes the compass name where there is
  one, and `-2` for a mark that differs from an earlier one only in case. New refusals, exit 2: `E3D_NO_SECTION`, `E3D_SECTION_CHOICE`,
  `E3D_SIDE_NOT_SQUARE`, `E3D_VIEW_TOO_LARGE` (a count, `MAX_VIEW_LOOKS`) and `E3D_VIEW_EMPTY`.
  `drawView` does the same from code, in Node and in a browser. No Mesh3D or GLB moves.
- Sections and elevations draw stairs (card DS15): closed steps on the plan's own equal risers
  (`stairRisers`), over a 150 mm waist measured upright under each step's inner corner
  (`section-stair-waist-default`, ledgered where a stair shows), a level landing as thick, the flight
  below going on one going under it, and winders over a soffit that turns about their shared corner.
  A stair stands on the drawn floor, so its top step is one riser under the floor above. Stairs are
  structure: cut ones are filled. Handrails and balusters are not drawn, and the sheet says so. A stair
  whose sloping parts overlap another's in plan, or break a sloping part's conditions, is not drawn at
  all; the sheet and `section-omits-stairs` name it and say why, and nothing is refused. No Mesh3D or
  GLB moves.
- Declared roof planes are built in 3D (card RM9.77, issue #1603), on a storey with nothing above the
  roof. A `roof` that writes `ridge`, `rise` or `edges` becomes the core's own planes, each a 150 mm
  slab (measured vertically, ledgered `roof-pitched-buildup-default`) whose top face is the plane,
  with 25 mm fascia boards on its eaves and verge boards on its verges (`roof-edge-board-default`),
  none on a `wall` edge or a mono-pitch's high side. No pitch is inferred: a roof that declares no
  planes stays the flat slab. A wall at its storey's height follows the underside, a gable wall to its
  peak, its lintels and posts (`column`) with it (`top-follows-roof`, `head-at-roof`). A wall that
  writes a `height` keeps it: it stands through the roof (`wall-through-roof`) or short of it
  (`wall-below-roof`), with no warning. Under several roofs a wall follows each over its own part. The
  default flat roof is still added when the top storey declares planes and its roofs together cover less
  than half of the walls, so a canopy does not take the house's roof away. A
  `ceiling` (an interior lining) is not shown, ledgered `roof-lining-not-shown`.
- A declared roof that rises past the floor of a storey above is that storey's roof too (card RM9.77,
  issue #1731). The core says which storey it covers (`carriedRoofs`, read when the core has it), and the
  Scene3D carries that on the storey as `Level.carried`: the roof's storey and its place among that
  storey's `roofs`, how far its heights are lowered (`drop`, µm) and the centreline box it covers; absent
  on every other storey. That storey's walls follow the roof's underside by the rule a roof of its own
  sets (an attic's gables to the slope), its own roofs first and the carried one after them, and a wall
  that writes a `height` keeps it (`wall-through-roof`). The roof counts with the storey's own roofs when
  the top storey's default flat roof is decided. Below half coverage the flat roof covers the footprint
  outside the planes and stays over walls that keep storey height. Even above that share, a room
  screened by a lower outline gets a flat roof where nothing else covers it. The declared roof is built once, on its own storey, two storeys
  up as well as one. The storey's floor slab is not cut to the roof, ledgered
  `slab-not-cut-under-carried-roof`. The ledger says `roof-over-storey-above` for a carry it reads.
  Each higher storey where the roof rises past the floor over the wall footprint and goes unread
  gets `roof-over-storey-above-not-read`. An outline on that storey or one between shelters the rooms
  it covers in full. If a touched room lacks a clear verdict the storey keeps its previous fallback.
  Sections and elevations count the carried roof only over rooms it still covers. Walls following
  the roof stop at one height by the rule the storey's own roof would set: an attic whose gables come down to its floor is drawn as its floor and what stands
  through the roof (a chimney), and the sheet says that the walls, posts, doors and windows ending at the
  roof are left out (`section-storey-inside-roof`, `section-omits-top-under-slope`). A plan with no carried
  roof keeps its Scene3D, Mesh3D and GLB byte for byte.
- A declared roof plane carries the height the plan states for it (card DS23): `RoofPlane.datum`, the
  core's `RRoofSurface` datum and source, in micrometres: `z` above the storey's floor, the `line` it
  stands on (two points; absent where the core gives none, a flat collar ceiling) and `source`, where the
  core took it (`wall-face` the outer face of a bearing wall, the author's eaves; `edge` a polygon
  outline's own edge; `inner-face` the bearing wall's inner face; `flat` a flat collar ceiling's height;
  `storey` the eaves left unwritten). New public types `RoofDatum` and `RoofDatumSource`. The field is
  optional, so a Scene3D written without it still validates; a plan with declared planes writes it on
  every plane, and one without keeps its Scene3D byte for byte. Mesh3D, GLB, sections and elevations do
  not read it and do not move.
- The viewer shows the roof on request (card RM9.77): a "Roof" button in the replay page's toolbar
  and in the playground's 3D tab, off by default, and `archlang3d view --roof` to start with it
  shown, ledgered `roof-view-shown`; on a view with no roof (a lower storey on its own) it says so, the
  report's `roof` is `none` and nothing is ledgered. `ReplayOptions.roof` and `MeshOptions.roofShown` do the same
  from code; `ViewControl` gains `roofs`, `roof` and `showRoof`, and `ViewState` an optional `roof`.
  With the roof hidden every frame is the frame it was.
- The limits line (`PREVIEW_LIMITS`) says what the preview does with a roof: the viewer hides it until you
  show it, and it is pitched where the plan declares its slopes (card RM9.77).
- Scene3D is version 1 (was 0; card RM9.77). `Roof.form` takes `gable`, `mono` and `edges` beside
  `flat`, with `planes` (`ring`, `z` in µm, `edges`) and the provenance of each field in `fields`; a
  reader of version 0 could take every roof as flat. A Scene3D written by an earlier version of this
  package (`version: 0`) no longer validates, against the schema or with `validateScene3D`: build it
  again from its plan. `Wall.heightAuthored` is `true` on a wall whose
  `height` the plan writes. A plan that declares no planes keeps its Mesh3D and GLB byte for byte.
- The README shows the plan and its 3D preview side by side before the install section (card
  RM9.242), both files the docs site serves. The npm page shows them once this change is in a
  published version.
- A storey that writes `level … slab <mm>` gets a 3D slab that thick (card RM6.1b). The adapter
  reads the value from the core's public `describe()` (`heights.slab`), and only for a plan whose
  `level` blocks write a `slab`; the Scene3D carries it as `Level.slab` (µm, absent when not
  written; `BuildOptions.slabs`). The slab is [elevation − slab, elevation], its node's
  `thickness_mm` the author's value, and a wall or column of the storey below stops under it
  (`stops-under-slab-above`), so its top is the core's derived clear height. A storey that writes
  none keeps the 200 mm default; the `slab-default-200` row is left out only when every storey
  writes its own. A slab as thick as the storey below, or thicker (the core omits that storey's clear
  height, `slab-above-too-thick`), is laid down to that storey's floor and ledgered under the same
  name, and what stands under it stops there; a slab that rounds to 0 µm is laid 1 µm thick, ledgered
  `slab-rounded-up` (`Level.slab` is at least 1). A plan that writes no `slab` builds the Scene3D,
  Mesh3D and GLB it always did.
- The Scene3D carries two facts a section reader needs (card DS12), both read from the
  core's public resolved plan and neither read by the mesh. `meta.groundZ`: the plan's
  `site { ground <mm> }` on the levels' z: measured from the floor of its `datum level`
  storey (else the lowest storey) plus that storey's elevation. A plan that writes no `ground` reads
  as `ground 0`, that storey's floor, ledgered `ground-z-default-0` (field `ground_above_datum_mm`),
  or `ground-z-terrain-not-read` when its `site` writes a `terrain`, which the Scene3D does not read
  yet (`GROUND_Z_RULES`). The rows stay in the Scene3D's ledger and never reach the Mesh3D's, which
  builds no ground. `Level.axes`: the storey's declared
  positioning axes (`axis`, `pos` in µm, the core's `label`), absent when the plan declares none.
  `BuildOptions.datumLevel` names the datum storey; `adaptPlan` fills it. No corpus plan's Mesh3D or
  GLB moves; each corpus Scene3D gains only `groundZ` 0, the one ledger row and, on the five plans
  that declare axes, `axes`.
- A floor void's railing is built (card RM9.134). The Scene3D carries, per storey, each railed
  void's own outline and railed edges as the core resolves them (`Level.voidRails`: the snapped
  ring, or the rectangle's corners with `top`, `right`, `bottom`, `left` as edges 0 to 3; absent
  when no void is railed, so no other plan's Scene3D, Mesh3D or GLB moves). On each railed edge the
  balcony's railing stands on the hole's side, where the core draws it, 1100 mm over the floor
  finish: a post on each post tick the core draws, one post where two railed edges meet (short of a
  convex corner, past a reflex one; an edge no longer than a post builds nothing and its neighbours
  end clear of it). Where a stair climbing through the void already stands in the railing's room
  (its balustrade, newels, stringers or treads rising past the floor along a railed edge), the
  railing leaves out its posts, balusters and lower rail over that stretch, each post run ending with
  a post clear of the stair, and keeps its top rail, broken only where a stair solid stands in the
  top rail's own room (none does in the shipped plans). Each stretch is ledgered
  `void-rail-trimmed-at-stair` (`rail_trimmed(<edge>)`: the stair, from/to in mm along the edge,
  `omitted`, and `top_rail` `kept`, or `broken` with `top_rail_broken`). It is a `fence`-kind node
  keyed to its void,
  `L<n>/fence:<id>:rail`, with `extras.style` `void` and `extras.edges`, in the balcony railing's
  material (the GLB's `fence:void`). Height, profile and colour are ledgered
  `void-rail-height-default`, `void-rail-profile-default` and `void-rail-colour-default`. New
  exports: `voidRailPieces`, `extentInBox`; new types `VoidRail`, `VoidRailBand`. The docs site no longer says the void's railing is
  not built.
- A balcony's railing is built (backlog VA.2). Along each side the core rails (`rail`, derived or
  authored) it stands on the slab's top: posts where the core draws its post ticks (a nominal
  1200 mm, 2 to 24 divisions, one post where two railed sides meet), a handrail and a bottom rail,
  and balusters 110 mm apart (90 mm clear), 1100 mm high, the guard height Approved Document K
  (2013) table 3.1 asks on an external balcony. It is a `fence`-kind node keyed to its balcony,
  `L<n>/fence:<id>:rail`, with `extras.sides`; `rail none` builds none. It takes the post-and-rail
  fence's material whole, colour and roughness (`BALCONY_RAIL_PALETTE`, the GLB's `fence:balcony`).
  Height, profile and colour are ledgered `outdoor-rail-height-default`,
  `outdoor-rail-profile-default` and `outdoor-rail-colour-default`, and the ledger's
  `outdoor-rail-omitted` row is gone. New exports: `balconyRailPieces`, `BALCONY_RAIL_HEIGHT_MM`,
  `BALCONY_RAIL_PALETTE`, `BALCONY_RAIL_PROFILE`, `CORE_RAIL_PITCH_MM`, `CORE_RAIL_POSTS`. The
  limits line under every 3D preview no longer says "balcony railings yet".

### Changed

- The corner sofa, chair and shallow desk keep their outer size, height, footprint,
  facing and handedness (RM9.316). At 430 mm the corner cushion now ends in a
  point like the cross-sections of both adjoining seats. The former flat top
  spanned 40% of the seat in each direction (283.52 mm on the 2600 × 1600 sofa).
  The chair stretchers move in by 9% of the leg width on each side (2.835 mm on
  the 450 × 500 chair). Their diameter, height and length stay the same.
  The monitor base and keyboard stop at the desk's flat top, inset by the bevel
  run (the least of 7 mm and one eighth of either dimension). Only overhanging
  edges move, including the far edge of the base on very short desks. At 348 mm
  depth the base goes from 122.2 to 115.2 mm and the keyboard from 140 to
  138.8 mm. The screen, stem and gap between the two items stay in place.
  Lofted cushions and mattresses have level, mirror-symmetric top normals
  regardless of the cap triangulation. The same normal rule also levels the
  caps of bean bags, plants, trees, potted trees and shrubs. Shading changes
  no dimensions.
- The 3D preview and GLB share smooth corner normals on curved and lofted parts (RM8.14).
  Weighting by triangle area as well as corner angle keeps narrow fillets from shading the
  full fridge door or headboard. A 30° crease keeps caps, bevels and square edges crisp.
  With `NORMAL`, independent world-space buffers would take 4,020,068 bytes in Row Houses.
  Sharing accessors alone takes 2,364,832. Sharing and translating furniture nodes brings
  that to 1,573,964 under the 2,000,000-byte limit. Readers of `POSITION` must add the
  furniture node's translation to get world coordinates in metres.
  Mesh3D, dimensions (including every component height), footprints and orientation are unchanged.
  Upholstery is now eucalyptus green against oak, with warmer linen, cooler porcelain and darker
  steel. In light and blueprint themes, the same-facing linear luminance ratios for pale grey
  tile over timber are 1.30 and 1.43 respectively, and for neutral flooring over timber
  1.20 and 1.18 (minima over four orientations). The blueprint theme retains 60% of each
  fixture colour (was 40%). Timber, neutral flooring and tile retain 43%, 44% and 47%,
  respectively, with tile mixed towards grey to distinguish it from water. Both themes have
  new outlines and wall caps. The same three lights use less ambient fill, a higher key and
  a slightly stronger opposing fill for clearer top, lit and shaded faces.

- Eight kitchen and bathroom families gain shaped ceramic profiles or a bevel on the stone
  front (card RM8.13). Footprints, orientation, handedness, overall heights and every
  component's bottom and top stay the same. Dimensions are in mm.
  - `wc` keeps the bowl's 0–300 span. Its former constant elliptical section now has
    width/depth percentages of 80/80 at 0 and 12, 73.5/76 at 72, 74.5/77.5 at 144,
    82/85.5 at 222, 91/94 at 270 and 100/100 at 300. The cistern and its lid change
    from 25 mm corner radii to sixth-power superellipses.
  - `basin` uses matching fourth-power superellipses for the opening and bowl in place
    of corner radii of 10% of the short side (clamped to 10–60) and 10 more for the bowl.
    The bowl still extends 10 past each side and 10 into the slab.
  - Both `bathtub` tiers share a sixth-power superellipse in place of 8% corner radii
    (clamped to 6–80). They keep those original radii when the long side exceeds eight
    times the smaller of the short side and 1000, so the wall clears the unchanged well.
  - `shower` rounds the tray base and rim from square corners to a 10 mm outside radius.
    The square opening and the 10 mm side insets of the glass stay put.
  - `counter`, `kitchen_sink`, `stove` and `dishwasher` split the front 6.25 off the
    30 mm worktop. The new strip meets the slab from 870 to 900. Its front recedes 6
    over the last 6 of the rise (894–900), leaving 0.25 flat beside the joint.
    A depth below 7.25 keeps the original slab so neither piece is lost.
- The `sofa`, `armchair` and `loveseat` have rounded seats and arms with fourth-power
  superellipse sections and tapered wooden feet set into the arms (card RM8.12). The seat
  base's front edge moves back from `hd - 10` to `hd - 40` mm, where `hd` is half the depth.
  The seat deck drops from 280 to 250 mm and the seat cushions grow from 150 to 180 mm
  thick, so their tops stay at 430 mm. The feet run 10 mm up into the arms and stand under
  the middle 20/32 of each arm: 30 mm in from the side, as before, on arms of 100 to 160 mm,
  further in on wider arms, further out on arms of 64 to 100 mm, and narrower than 40 mm on
  arms under 64 mm.
  The `sofa_l` uses the same sections on both runs and arms, with a lofted corner cushion,
  and the same lower deck and thicker cushions.
  The `bed` has a crowned mattress. Its duvet and pillows use fourth-power sections and the
  throw at the foot uses a sixth-power section. The `chair` has a crowned seat pad and tapered
  legs that receive the stretchers and back rail. The `table` legs taper. The `table` and `desk`
  tops and the `bench` seat have bevelled upper edges. The `wardrobe` has a recessed rail
  under its cornice, with the door tops lowered from 2084 to 2060 mm to clear it. All ten
  families keep their overall heights, footprints and orientations.

### Fixed

- Sections and elevations keep the full wall height and windows of a room with an outline roof
  when the same wall wraps a neighbouring room under a pitched roof carried from below. Only the
  part under the pitch is cut short and reported in the ledger. A window that straddles the two
  rooms is still cut short as a whole, and the ledger reports it.
- The 3D preview, GLB, sections, elevations and roof plan omit a roof marked `status demolish`
  and its skylights. Only the remaining roofs trim walls, columns and openings or receive
  chimney cuts. The preview assumes its usual flat roof when the top storey has no roof left.
  The scene ledger records each omitted roof once (`roof-demolish-omitted`). Each sheet and
  stderr report the omission once. If no roof remains after demolition, sections and elevations
  explain the assumed flat roof and `roof-plan` says why it cannot draw a sheet (`E3D_NO_ROOF`, exit 2).
- The ledger reports each higher storey where a pitched roof rises past the floor
  over its wall footprint and the preview does not use that roof.
- An outline roof over part of an attic leaves the gables of the other rooms under
  the pitch from below. Scene3D records the rooms sheltered by the outline in
  `carried[].outlinedRooms` when both kinds of room share a storey.
- At a full inside corner between a counter, kitchen sink, stove or dishwasher and another
  of these units, the two 6 × 6 mm worktop bevels now meet on a diagonal (RM9.320). The
  covered 6.25 mm strip rises from 894 to 900 mm at its front beyond the first 6 mm of the
  joint. The 0.25 mm flat, 870 mm underside, exposed bevels, openings, overall heights,
  footprints and orientations stay in place. Partial contacts, gaps and miniature units with
  steeper bevels keep separate edges.

- The assumed flat roof now covers a wing to the ends of walls that keep the storey height.
  A porch overlapping just the wall leaves the slab whole. Under declared planes, including
  those carried from below, the slab leaves rooms, gables cut to the roof and walls with a
  written height clear. Sections and elevations identify the partial assumption.
- A wall cut away by a roof no longer notches a chimney or raises a mixed-height warning
  there. A joint that crosses the floor contour retains its standing part. Rejoining walls
  keeps the roof decision made on their original plans (`Wall.followsRoof` in Scene3D).
- An eave over a wall or outline written with a point in the middle of a straight side is an eave again.
  The preview read it as a join between two planes: it got no fascia and the roof plan drew it as a ridge.
- A wall only part of which stands under the storey above no longer stands inside that storey's slab
  (card RM9.206). It is cut along the slab's edge, its voids left out: the part under the slab stops at
  the underside, the rest keeps its height, and an opening any of which lies under the slab has its head
  cut there (`head-at-slab-above`). One ledger row a wall, `part-stops-under-slab-above`, gives the
  height and the plan outline (mm) of the part that was shortened, and the wall's node carries
  `top_under_slab_mm`, in the Mesh3D and in the GLB (`extras.archlang`), which the viewer reads
  (`ReplayNode.cutTop`) to draw that part's top as a cut top. The cut draws no line below the
  underside. An arc wall under the same arc above is cut with no strip left beside the slab. In the
  examples this moves the ground-storey shells of `garden-house` and `hillside-villa` and nothing else.
- A window whose sill is at the underside of the slab above, or at the roof over it, or leaves it less
  room than its frame's two members (80 mm), is left out and the wall is solid there (card RM9.206);
  it was built as two loose frame bars, one of them below its own sill. One ledger row says so,
  `opening-omitted-at-slab-above` or `opening-omitted-at-roof`, with the sill and the top it met. No
  example has one.
- A door's casing that reaches past its cut to the slab above stops at the underside: that leg is cut
  there (`casing_mm` gains `legs`) and no head piece runs over it (card RM9.206).
- A plan with a storey below ground (`level -1 "Keller"`) now gets its GLB. The writer names that
  storey's group `level:L-1`, but the naming check (V-GLTF-02) accepted only `level:L` followed by
  digits, so `build` refused every plan with a basement with `E3D_VERIFY_FAILED`. The check now
  accepts the minus sign, and a test builds a plan with `level -1`.
- A slab with voids in a row on a non-rectangular outline is now closed. earcut may run one cap
  edge across a vertex lying on it: three flue voids side by side, their sides in line, got a cap
  edge from the first to the third over the middle one's side, so `build` refused the plan with
  `E3D_VERIFY_FAILED V-GEO-02: … 12 open edges` once the house got an annex (a rectangular outline
  is cut exactly and never reaches earcut). `prism` now splits every triangle at a vertex on its
  edge, which fixes any shell whose cap earcut cut across a vertex on its outline or a hole the
  same way; no vertex is added and no digest moves. A test builds the case.
- A level landing in the parts build is a slab, not a solid box down to the storey floor. Stacked
  dog-leg and half-turn stairs put each landing over the one a storey below, so once the slab
  between them is opened for the stair (the `void` that `W_STAIR_NO_VOID` asks for) the upper box
  stood in the lower landing's headroom (about 1.27 m clear in a 2.75 m storey). The slab is as deep
  as the stringers hang under the nosing line (`STAIR_DETAIL.below`, clamp(1.2 r, 150, 250) mm),
  never below the floor; winder landings are unchanged. A stair with a level landing ledgers
  `stair-landing-slab` (field `landing_mm`) in place of `stair-landing-solid`; one whose landings
  are all winders keeps `stair-landing-solid`.

## [0.12.0] - 2026-12-13

The core peer range stays `^1.61.0` (`MIN_CORE`): nothing below reads a core export that 1.61.0 lacks.

### Added

- `archlang3d --version` (and `-V`) prints the package version, in the same format as `archlang --version`.

## [0.11.1] - 2026-12-05

The core peer range stays `^1.61.0` (`MIN_CORE`): nothing below reads a core export that 1.61.0 lacks.

### Fixed

- A round room's floor and the floor of an arc-edged room built along the same circle no longer
  overlap (card SR8.1, finding SR7.27). The round floor was cut into chords from angle 0 at the
  2 mm tolerance (106 at R4500) and each arc into its own (27 a quarter), so the two vertex sets
  differed and the floors overlapped: `library-pavilion` raised four `W3D_FLOOR_OVERLAP` of
  4,250 mm². A floor's curves are now cut at absolute angles about the centre, in the smallest
  multiple of the core's 48 a turn that meets the tolerance (144 at R4500), with the quarter points
  exact, so a round floor and an arc floor along it share every vertex. Walls are cut as before.
- A `void … polygon` in a floor that is no rectangle is cut as one hole, the outline of its grid
  cells, where that outline lies strictly inside the floor, meets no edge and stands apart from
  other holes (findings SR7.28, SR7.29). A cell was cut only while it stood apart from every earlier
  hole, so a cross in a round room kept its middle and two arms, a stepped well left open edges,
  and `riverside-house`'s L stair well left part of the landing's floor over it (ledgered
  `void-not-cut-non-rect`). Any other void is cut cell by cell as before.
- Over the shipped plans the Scene3D, Mesh3D and GLB move on `aquarium`, `hexagon-pavilion`,
  `library`, `courtyard-home`, `library-pavilion` and `riverside-house`; `laneway-house`,
  `two-storey` and `courtyard-house` do not, so the GLB pins and the key frames hold.

## [0.11.0] - 2026-12-03

The core peer range stays `^1.61.0` (`MIN_CORE`): nothing below reads a core export that 1.61.0 lacks.

### Breaking

- The replay no longer draws contact shadows (owner request): the translucent bands along the foot
  of every wall and round every standing piece of furniture read as hard-edged boxes in the 3D
  preview. The ground plane stays. Removed with them: the exports `contactShadows`, `contactFade`,
  `CONTACT_SHADOW`, `contactBandMm` and the types `ContactShadows`, `ShadowClass`, `ShadowLayer`;
  `ReplayNode.band`, `ReplayNode.flat` and `ReplayPayload.shadows`; and the Mesh3D ledger row
  `contact-shadows-viewer-only`, so every Mesh3D loses that one row and nothing else. The GLB, the
  Scene3D and the event table are unchanged. The limits line (`PREVIEW_LIMITS`) now says only the
  ground is the viewer's.

### Fixed

- A `door glazed_sliding` is now built in glass, as the plan draws it: each leaf is a 40 mm frame
  the leaf's depth (stiles, rails and a meeting stile where its two panels meet; the windows' frame
  width) round two 16 mm glass lites (the windows' pane), every piece meeting the next face to face,
  written as `door:<id>:frame` (in the windows' bronze) and `door:<id>:glass` (translucent, in the
  windows' glass), and ledgered `door-glazed-frame-default`. It was built
  as a plain `sliding` door's opaque oak panel, so a glass slider read as a solid door in the 3D
  preview and the GLB. The GLB gains the materials `door:glass` and `door:frame` where such a door
  exists. Every other door, and every plan without this kind, builds byte for byte as before.
- The 3D preview no longer draws a line across the floor where two rooms of one floor finish meet
  with no wall between them (an `open between`, a doorway): each room's floor outlined its whole
  rim, so the seam showed in line with the walls it continues (relational's living room and
  kitchen), nor between the pieces one room's floor is cut into round a void (two-storey's
  landing). Where the finish changes the line stays. Site surfaces of one colour likewise. The
  floors' sides where two meet are left out once both stand, as the walls' are: drawn, they showed
  as a dotted line along the seam at a grazing angle. Viewer only: Mesh3D, the GLB, Scene3D and the
  event table are untouched.

## [0.10.0] - 2026-11-28

The core peer range stays `^1.61.0` (`MIN_CORE`): nothing below reads a core export that 1.61.0 lacks.

### Breaking

- `playwright-core` is now an optional peer dependency (`>=1.40.0`), no longer a dependency (card
  CG19), so installing the package no longer installs it (14 MB). On a plain install, without it:
  `renderReplay` from `@chanmeng666/archlang-3d/node` rejects with "playwright-core is not
  installed: npm i -D playwright-core && npx playwright-core install chromium"; `archlang3d view
  --video` exits 1 with that message; `archlang3d view --replay` still writes the HTML and exits 0,
  saying its key frames were not measured, and `--json` reports `rendered: false`; `archlang3d
  doctor` gives the message on its `chromium` line. To render key frames or a video, install it
  beside the package:

  ```sh
  npm i -D playwright-core && npx playwright-core install chromium
  ```

## [0.9.2] - 2026-11-23

The core peer range stays `^1.61.0` (`MIN_CORE`): nothing below reads a core export that 1.61.0 lacks.

### Changed

- With a core that measures a door on a curved wall where it draws it (core 1.68.1, card ARC1b), an
  opening on an `arc` wall takes its jambs, and a door its leaves, from the two ends of the
  joinery's cut, through `doorSwing`/`doorLeaves` as before. The plan pose and the GLB build the
  leaf where the plan draws it. Which face a window's sill goes on (`insideOf`) is now probed from
  the opening's centre whenever the jambs' chord stands 1 mm or more off it, as the core's own
  face probe does. Otherwise the chord's sagitta could pass a wall thickness and find floor on
  both faces (a 1700 mm window on R1300). Every opening on a straight wall builds as before.
  Under `--doors plan` the example `aquarium` now ledgers `door-leaf-through-wall` for `d_rot_n`
  (and its node carries `through_wall: true`): its leaf crosses the sliver of the straight
  partition running tangent to the rotunda at that doorway. It always did, and the 19-point
  sampler stepped over the sliver until the leaf moved onto the jamb.

## [0.9.1] - 2026-11-23

The core peer range stays `^1.61.0` (`MIN_CORE`): nothing below reads a core export that 1.61.0 lacks.

### Changed

- A room whose `room polygon` ring has an arc edge (core 1.68.0, card ARC2) lays its floor finish
  to the curve at the chord tolerance, read from the room's exact `edges` (a public `RRoom` field
  new in core 1.68.0), the way a `room circle`'s floor is cut from its exact circle, where it took
  the core's fixed-step ring. The read is feature-detected: a core without the field carries no arc
  ring, and every other room builds as before.

## [0.9.0] - 2026-11-17

The core peer range stays `^1.61.0` (`MIN_CORE`): nothing below reads a core export that 1.61.0 lacks.

### Added

- `writeGlb` from a new entry, `@chanmeng666/archlang-3d/glb`, which carries no Node module, so a
  browser can write a plan's GLB bytes (a `Uint8Array`) without Node: the same function and the same
  bytes as `./node`'s `writeGlb` and `archlang3d build`, with `GLB_GENERATOR`, `bodyMaterialName`,
  `glbNodeName`, `levelNodeName` and `nodeExtras`. `./node` still exports all of them, and `.` and
  `./browser` are unchanged, so glTF-Transform reaches neither. The checks (glTF-Validator) stay in
  `./node`. The entry needs no bundler configuration: glTF-Transform (with `property-graph`) is
  now inlined into `dist/` at build, its unused Node reader (a lazy `import("node:fs")`, which
  webpack refuses for a browser target) shaken out, so `./glb` imports no Node module and no other
  package. `./node` and the CLI share that one copy; `@gltf-transform/core` stays a dependency at
  the same exact pin, though `dist/` no longer imports it.

### Fixed

- The no-browser path of `view` no longer leaves its scratch directory in the temp folder:
  `renderReplay` now removes it however it ends, including when no browser starts. The removal
  retries a busy directory (seen on Windows), and a failed removal never replaces the render's
  result or its error.

## [0.8.1] - 2026-11-15

The core peer range stays `^1.61.0` (`MIN_CORE`): nothing below reads a core export that 1.61.0 lacks.

### Fixed

- A contact-shadow band no longer crosses a narrow slot into the wall beyond it (card RM8.8b): where
  another wall face stands parallel to a band's own and facing it closer than two bands, each of the
  two bands takes half the gap. In the stress plan with a doorway leaving a 100 mm slot in a thicker
  wall, the 188 mm bands crossed the slot and showed 13 mm beyond the far face; in
  `hexagon-pavilion` the drum's and the east and west spokes' bands crossed the 52 mm between them.
  No other shipped plan's bands move, so the key frames, posters and videos are unchanged; the
  Mesh3D and GLB are untouched (the bands are the viewer's).
- `npm -w packages/archlang-3d run e2e -- <file>` now filters both of its passes (card RM8.8b): npm
  appended the filter to the frame-budget pass only, so every other e2e file ran regardless. The
  script is one runner (`scripts/e2e.ts`) that gives each pass the filters that select its files and
  skips a pass they select none of; with no filter it runs the same two passes as before.

### Changed

- The contact shadows' lookups cost less on a long thin plan and on a many-sided room (card RM8.8b):
  the faces are listed in near-square grid cells, about two a face, and a cell lists a face only when
  the two overlap (an exact test), not every face whose box reaches it. Tests a lookup makes fall
  from 36.9 to 4.6 on a row of 400 rooms, and from 545.5 to 62.2 on a 2880-sided round room. The
  bands are byte for byte the same.

## [0.8.0] - 2026-11-14

The core peer range rises to `^1.61.0` (`MIN_CORE`): the winder treads below are cut on the core's `winderTreads`, new in core 1.61.0, as the stairs read `treadCount` from 1.57.0. The read stays feature-detected, so a core below the floor still builds every plan, a `winders` landing level (`stair-winders-not-read`). The sixteen new families' generators and the new floor and ground finishes come into use only with a core that knows their words, 1.61.0; an older core never hands them a piece.

### Added

- The package's own warnings are shown where the replay is (product-roadmap card RM8.10, ruling
  RM-D32): `replayHtml` takes `notices` (`{ code, message }[]`, new types `ReplayNotice` and
  `ReplayHtmlOptions`) and writes each under the replay as plain text, the warning's own `message`
  and never a second copy of it; `archlang3d` passes the warnings of the view it writes
  (`W3D_MIXED_HEIGHT_JOINT`, `W3D_FLOOR_OVERLAP`); the combined view of a plan of several storeys puts the
  warning's storey first (`L2 ·`, new browser export `noticeLevelLabel`). The playground's 3D tab shows the same for the
  storey in view. The geometry is unchanged, and the payload, Mesh3D, GLB and key frames are
  identical with or without a notice; a replay with no notices is byte for byte as before.
- T0 generators for the core's sixteen new fixture families (product-roadmap card RM8.9), so none
  is a grey box: `wall_ac` (hung with its underside at 2100 mm), `condenser`, `chest_freezer`,
  `wine_fridge`, `display_cabinet`, `folding_screen` (its even count of panels, as the plan draws),
  `daybed`, `pool` (the water a slab at grade inside the coping, never dug: the ground is the
  viewer's, at floor level; ledgered `pool-water-at-grade`), `garden_gate`, `gazebo` (a lofted
  hipped roof), `greenhouse` (a gable extruded along its long axis), `wall_art` (hung by its top at
  1900 mm, three quarters as tall as it is wide, 300 to 1000 mm, its underside ledgered per piece),
  `climber`, `bamboo`, `potted_tree` and `stepping_stones` (the plan's count of stones). Every one is
  mirror-symmetric, with its height, mount and materials ledgered; a family may now ledger a further
  default (`T0Family.defaults`, `T0_DEFAULTS`). A plan that names none of the new words builds the
  same Mesh3D and GLB as before.
- A room's floor is laid in the finish its plan's author wrote (`room … floor <word>`, product-roadmap
  card RM8.7), read off the core's public `RRoom.floor` into Scene3D's new optional `Floor.pattern`;
  only a room with no `floor` word takes the default by its `uses` (`floorFinish`), ledgered as
  before (`floor-finish-default`). Five finishes join `FLOOR_FINISHES`, after the first three so a
  GLB's material names keep their order: `carpeting` (the palette's wool), `stone` (its stone),
  `deck` (its oak), `paving` (the colour an `outdoor paving` is built in) and `concrete`. The
  `outdoor` kinds `sand` (a pale buff, `SITE_PALETTE.sand`) and `soil` (the palette's soil) are
  built in their own colours, ledgered per kind (`outdoor-colour-3d`). New exports:
  `FLOOR_WORD_FINISH`, `wordFinish`. A plan that writes no `floor` word builds the same Mesh3D and
  GLB as before.
- The replay draws soft contact shadows (product-roadmap card RM8.8): translucent black bands
  baked once from the geometry when the replay is mounted, never a shadow map. Along the foot of
  each storey's walls and columns (their outline, a fan of the 16-gon at each outside corner, the
  bands mitred where a curved wall's chords meet), up both faces of each inside corner sharper than
  30° (stopping at a jamb), round each standing piece of furniture (a hung one casts none, and a rug,
  lower than its band, casts none and receives), along both sides of each fence run and round each
  stair's stringers; floors, outdoor surfaces, slabs, rugs and the ground only receive, each band on
  the highest of them under it. Each band fades in over the last quarter of its caster's rise. They
  are the viewer's, not the file's: the GLB is unchanged, and every Mesh3D ledgers them
  (`contact-shadows-viewer-only`, the widths and alphas of `CONTACT_SHADOW`). At most three draws a
  storey; `ReplayNode.band` carries each caster's width, `ReplayNode.flat` marks a rug, and
  `ReplayPayload.shadows: false` turns them off (the frame-time measurement only). The limits line
  (`PREVIEW_LIMITS`) says so. New exports: `contactShadows`, `contactFade`, `CONTACT_SHADOW`,
  `contactBandMm`.

### Fixed

- A `winders <n>` landing is built as its `n` tapered treads, one riser each (product-roadmap card
  RM1.2g, ruling RM-D36), where it was one level landing: the stair now climbs the risers the plan
  draws and `W_STAIR_RISER_TOO_HIGH` reads, `n - 1` more than on a level landing (`winders 8` up
  2750 mm: 16 risers of 171.875 mm, where it climbed 9 of about 306 mm). The treads are cut on the
  lines the plan's glyph draws across the landing, the core's new public `winderTreads`, read per
  stair (no storey is drawn for them), never re-derived; Scene3D's `StairLanding` gains an optional
  `winders` (each tread's plan ring, in climbing order), and `stairRisers(flights, landings?)` counts
  them. A landing's open edge takes a rail stepped with the treads, and the mesh ledgers each such
  landing (`stair-winders-from-drawing`) and its closed risers (`stair-winders-solid`). On a core
  without `winderTreads`, a `winders` landing is built level as before and ledgered
  (`stair-winders-not-read`). A plan with no `winders` builds the same Scene3D, Mesh3D and GLB as
  before.

## [0.7.0] - 2026-11-12

The core peer range stays `^1.57.0`: nothing below needs an export newer than core 1.57.0.

### Added

- Doorways, windows and stairs are built in their parts (product-roadmap card RM8.6). Every door
  and cased opening gets a lining on its jambs and head (0.1 of the wall's thickness, 12–25 mm; a
  door's in two halves round a 40 mm slot for its leaf, which keeps its length and place) and a
  casing on each wall face (0.35 t wide, 50–90 mm, 0.1 t proud, 10–20 mm), as parts `lining` and
  `casing` of its node. A barn door has no casing on the face its panel hangs on, a garage door
  none, a door on a curved wall no trim; a casing leg that would stand in another wall, a column,
  standing furniture (a rug is passed through), another doorway or a neighbour's trim is left out,
  never shortened, and a sill or board end that would meet a neighbour's stops at its jamb (every
  omission ledgered). A storey's trim is decided all at once, never in the order the plan writes its
  openings: every casing before any sill or board (a casing beats a horn), and two casing legs, or two
  windows' horns or spans, that meet are both left out or cut back, so swapping two openings' lines changes nothing and
  a mirror-symmetric plan gets mirror-symmetric trim. Every window gets a reveal
  lining on its inside half (`reveal`, in the frame's colour), an exterior sill proud of the outside
  face and past each jamb by 0.2 t, as the core draws it (`sill`, pale stone), and an interior board
  (`board`, oak); the outside is the core's own rule (`insideOf`, one wall thickness off each face).
  A stair is tread boards with open risers and solid landings (its own node), two stringers a flight
  (`stringer`) and a balustrade on each edge the probe finds open (`rail`, walnut: a sloping
  handrail 900 mm over the nosing line, a baluster a tread, a newel at each end; a level rail
  1000 mm over the stretches of a landing edge that no flight arrives on and no wall closes). Every size is a clamped share of the wall's thickness or the
  stair's own riser, going and width (`OPENING_DETAIL`, `STAIR_DETAIL`) and ledgered per opening
  and per stair; `stair-solid-default` is gone. New exports: `storeyTrim`, `insideOf`,
  `OPENING_DETAIL`, `stairDetail`, `STAIR_DETAIL`, `STAIR_RAIL_MATERIAL`.

### Changed

- A tree's, a plant's and a shrub's crown and a bean bag are one lofted shell through the dome's
  rings (`Part.loft`) instead of stacked round tiers, so they read smooth (backlog VA.1). The
  conifer keeps its tiers.

## [0.6.0] - 2026-11-12

The core peer range stays `^1.57.0`. The wall-joint fix below is the core's, so it takes core 1.59.0;
with an older core in the range those walls build as before.

### Added

- `renderReplay({ supersample: k })` (from `@chanmeng666/archlang-3d/node`; `VideoOptions.supersample`)
  draws each frame as the rounded mean of k × k renders shifted by fractions of a pixel, a whole
  number from 1 to 4, so edges are anti-aliased; 1, the default, draws as before. The replay page
  reads it from `ReplayPayload.supersample`, which `replayPayload` never sets: it is for offline
  generation, and a live page that sets it draws every frame k × k times. The posters and replay
  videos on archlang.uk are generated with 3 × 3 and 2 × 2.
- Outdoor surfaces and fences are built. Each of the nine `outdoor` kinds is a 50 mm slab whose top
  is its storey's floor level (Mesh3D kind `outdoor`, node `outdoor:<id>`, stage `brief`), in a
  colour from the core's theme: the tint the drawing fills it with (`lawn`, `paving` or `water`,
  `GROUND_TINT`) laid on six times over the theme's paper (`GROUND_WASH`), so lawn is #99b76f,
  paving #ab9f87 and water #699fc3. Four kinds the drawing tells apart only by hatch get colours of
  their own (`GROUND_SPLITS`, `SITE_PALETTE`): planting, deck, gravel and driveway. A surface never
  lies in the plane of a face it overlaps: over the slab it stands a step (0.5 mm) above the slab's
  top, over an earlier surface a step above that one, and a step more where it would meet a floor's
  bottom or top. Each `fence` (kind `fence`, stage `walls`, rising with the walls) has a post on
  every tick the core draws (round(run / pitch) divisions, 1 to 60, `fencePosts`) and its style's
  rails: a picket fence two rails and pickets, 1000 mm; a panel fence one board, 1800 mm; a
  post-and-rail fence a top rail, 1100 mm (`FENCE_PROFILES`, `FENCE_HEIGHT_MM`, `FENCE_PALETTE`).
  A fence whose points are all one point builds nothing. The colour rides on the node
  (`extras.colour`), and the GLB writes it as `outdoor:<kind>` and `fence:<style>`. Every default
  is in the ledger (`outdoor-thickness-default`, `outdoor-colour-wash`, `outdoor-colour-theme`,
  `outdoor-colour-3d`, `outdoor-overlap-lift`, `outdoor-rail-omitted`, `fence-height-default`,
  `fence-profile-default`, `fence-colour-default`, `fence-no-run`), in place of the two
  `m1-omits-outdoor-fences` rows. A balcony's railing is not built.
- The replay stands the building on a ground plane: a backdrop the viewer draws, not part of the
  building and not in the file (no Mesh3D node, not in the GLB). Its top is the lowest storey's
  floor level, so a garden lies flush in it, and it reaches 6 m past everything drawn
  (`GROUND_PLANE`, `ReplayPayload.ground`); it fades in as the core's drawing fades out
  (`ReplayState.ground`, 0 to 1). A view of an upper storey on its own draws no ground. Every
  Mesh3D says so in one ledger row, `ground-plane-viewer-only` (the storey, the margin, the light
  and dark colours). A plan without outdoor surfaces or fences builds the same nodes and the same GLB
  as before.
- `PREVIEW_LIMITS` names outdoor surfaces and fences, the ground backdrop and the balcony railings
  that are not built.

### Changed

- three.js 0.187.0 (was 0.186.1), pinned exactly and inlined into the replay HTML with its MIT
  notice, as before.

### Fixed

- `mountReplay` no longer draws a line on a flat wall surface where two wall pieces meet: beside a
  door or a window only the reveal between sill and head is outlined; the flat back of a T
  junction, the outer face of an L corner made of two walls and the joint of two walls in line
  carry no line, and no line cuts across a wall top there. The inside corners of a T or an X
  junction keep their lines. The walls' and columns' outlines are worked out across each storey
  (`src/replay/wall-lines.ts`) in place of three.js's `EdgesGeometry` per node, which every other
  node keeps. The faces two pieces share are not drawn either (they showed through a flat wall at
  a grazing angle): inside one wall always, and between two nodes once the walls and columns connected
  to it on the same storey are all up, so while the replay raises the walls each is drawn whole and no
  frame shows a gap. Known limit: during the rise, a face two walls share can still show a faint
  seam at a grazing angle; the finished storey has none. The
  playground's 3D tab, the replay HTML and the generated posters and videos all draw this way;
  Mesh3D, the GLB and Scene3D are unchanged.
- With core 1.59.0, walls that come within 0.015 mm of meeting no longer build a triangular piece
  next to the joint, or keep a slanted edge a few µm long: the core's wall joinery now closes those
  outlines (core `CHANGELOG.md`, 1.59.0, Fixed). No shipped plan hits it: every Mesh3D and GLB over
  the corpus is byte-identical.

## [0.5.0] - 2026-11-11

The core peer range stays `^1.57.0`. The rooted `import` below works with any core in it; with
1.58.0 or later a refused module reports the core's own refusal code.

### Breaking

- `archlang3d build`, `check` and `view` can now refuse a plan they built under 0.4.0: an `import`
  outside both the working directory and the plan's own directory, one that is not a `.arch` file,
  or one over 1 MiB is refused (exit 2, the refusal under `E3D_PLAN_ERRORS`; Fixed, below). The
  CLI has no flag to widen the root: run it from a directory that contains the module. A program
  can pass a wider root as the second argument of `makeNodeWorld(baseDir, root)` from
  `@chanmeng666/archlang-3d/node`. Nothing widens the `.arch` or 1 MiB rule.

### Added

- For a host page whose canvas follows its container (the playground's 3D stage):
  `handle.resize(width, height)` gives the canvas a new drawing size and redraws the last frame at
  it, the same frame a fresh mount at that size draws; `view.spin(degrees)` turns the view about
  its pivot by one step the host chooses (a turntable), taking the view as a drag does; and
  `viewToolbar(view, { compact: true })` puts Reset first and the six presets in a `View ▾`
  popover, every button keeping its name, `data-*` and `aria-pressed`. All three are opt-in: a
  host that never calls them, and the single-file replay HTML, draw and show exactly what they did.
- `viewToolbar(view, { storeys: false })` leaves out the "Storeys shown" buttons, for a host with
  its own storey control (the playground). On by default: the replay HTML's toolbar is unchanged.

### Changed

- The line every surface carries (`PREVIEW_LABEL`) now says what "checked against the plan" means:
  every 3D element comes from the plan's elements, and every solid is closed. The package
  description says the same; the npm page shows the new README at the next publish.
- A `winders` landing (core 1.58.0) is built as a level landing for now: its tapered steps are not
  built yet.

### Fixed

- An `import` is rooted like the core CLI's: `makeNodeWorld(baseDir, root?)` (and so `archlang3d build`, `check` and `view`) reads a module only from under `root` (default: the working directory) or `baseDir`, with links and junctions followed, only a `.arch` file, and only up to 1 MiB. A refused module is the core's `E_IMPORT_OUTSIDE_ROOT`, `E_IMPORT_NOT_ARCH` or `E_IMPORT_TOO_LARGE` at the `import` (reported through `E3D_PLAN_ERRORS`); with a core older than 1.58 the refusal reads as `E_IMPORT_NOT_FOUND`; the file is still never read. Before, any path an `import` named was read.

## [0.4.0] - 2026-11-06

The core peer range is now `^1.57.0` (was `^1.45.0`): 1.57.0 is the first core that exports
`treadCount`, which the stairs read. With an older core (npm warns of the peer range) everything
else works as before and no stair is built (`stair-no-flights`).

### Added

- Stairs. A straight stair and a turning stair (flights and landings) are built as stepped solids,
  read from the core's own stair: each flight's rectangle, the edge it is climbed from and the
  number of treads the plan draws on it (the core's new `treadCount` export), so the treads stand
  on the drawing's tread lines. A stair climbs to the floor of the storey above in equal risers, one
  per tread plus one at the head of each flight; a landing stands at the height its flight ends on.
  The flight is as wide as the stair's `width`, centred as the plan centres it, and solid down to
  its floor. The void in the floor above stays where the plan puts it.
- A stair is built once, on the storey it climbs from: a `dir up` stair climbs from its own
  storey, and the `dir down` stop above it is the same stair. A `dir down` stair with no stair of
  its id below is built from the storey below. A `dir up` stair on the top storey climbs that
  storey's height; a `dir down` stair on the lowest storey is not built. Each case is in the
  ledger.
- Stairs are oak, from the palette's `wood` (the core gives a stair no material), and the ledger
  says so (`stair-material-default`), with the solid form (`stair-solid-default`) and each stair's
  riser count (`stair-risers-from-treads`). In the GLB a stair is a `stair:<id>` node under its
  storey, in a `stair` material, its facts (direction, width, flights, risers, rise) in
  `extras.archlang`. In the replay it rises after its storey's walls. `build --json` counts stairs
  per storey.
- Scene3D: a stair carries `flights` (each `at`, `size`, `foot` and `treads`) and `landings`. Both
  are optional, so a Scene3D written before 0.4.0 still validates; its stairs are not built
  (`stair-no-flights`). New exports: `stairSolid`, `stairRisers`, `StairSolid`, `STAIR_MATERIAL`.

### Changed

- A replay of several storeys ends with the storeys assembled: they still rise one by one, each
  lifted 3 m clear of the one below, and once everything is up they come down to their real heights
  while the camera moves to frame the assembled building. The end frame, the Iso view and Reset show
  the storeys stacked; hiding the storeys above one is the cutaway. Every earlier frame is unchanged.
  `ReplayState` gains `settle` (0 while exploded, 1 at the end) and its `stop` runs on to the storey
  count during the settle; `cameraStops` returns one more fit for several storeys (the assembled
  building, last); `boxOfNodes` takes `settle`. New exports: `settledLift`, `stopCount`. A one-storey
  replay is the same in every frame.
- The preview's label is the line every ArchLang surface uses: "Same source, plan and 3D preview.
  The 3D preview is extruded from the same .arch file by the separate archlang-3d package, and
  checked against the plan." (`PREVIEW_LABEL`; its first sentence is `PREVIEW_LEAD`). The replay
  HTML also carries the limits line (`PREVIEW_LIMITS`): walls, openings, floors, stairs and furniture
  in flat colours; no pitched roofs yet, and no sections, elevations or BIM. `PREVIEW_ABOUT_URL`
  is the page that says what the preview shows.
- The side views' buttons are named "View from north" (east, south, west) instead of "North
  elevation" and so on: the 3D preview draws no elevations. The buttons still read N, E, S and W.
- The ledger row `m1-omits-stairs-outdoor-fences` is now `m1-omits-outdoor-fences`, written once
  for outdoor surfaces and once for fences, which are still not built.
- `PREVIEW_ABOUT_URL`, the page that says what the 3D preview shows and does not, is the docs
  site's `https://archlang.uk/3d` (it was this package's npm page). The playground's "What it
  shows" link follows it. The replay HTML does not carry the link, so its bytes are unchanged.

## [0.3.0] - 2026-11-05

### Added

- The replay's view turns freely: drag to rotate, scroll or pinch to zoom, right-drag or two fingers
  to pan, and on the focused view the arrow keys rotate and + / − zoom (three.js's own
  `OrbitControls`, inlined from the pinned three.js; no damping under reduced motion). The camera
  stays above the ground and zooms within limits taken from the building's fitted framing. The first
  movement takes the view and pauses the playback; a plain click on the view does nothing. A view
  taken from the replay keeps that frame's aim and framing but switches to the end view's lens, so a
  take in the top-down phase turns a top view in perspective, not the near-flat opening lens; the
  plan drawing that fades over the opening frames is not laid over a taken view. The canvas is an
  interactive element (`role="application"`) whose label says how to move it.
- Preset views: Iso (the replay's end view, exactly), Top, the four elevations from the plan's edges
  (N, E, S, W) and Reset, and, for a plan of several storeys, buttons that hide the storeys above a
  chosen one. A preset holds the view as a drag does (it pauses the playback), and its button shows
  as pressed while it holds. The single-file replay HTML carries them; for a page of your own,
  `mountReplay(canvas, payload, strip, { interactive: true })` returns `view` and `viewToolbar(view)`
  builds the buttons (`./browser`). The presets are plain maths in `.`: `presetCamera`,
  `distanceLimits`, `targetBounds`, `pivotAbove`, `takenLens`, `ELEVATION_RANGE`, `ZOOM`.
- Nothing changes for a replay nobody touches: `__seek(t)` still draws the replay's own frame at `t`,
  and the exported frames and the video are the same.

## [0.2.0] - 2026-11-04

### Changed

- The twelve T0 furniture pieces are drawn in materials instead of one colour per kind: oak, linen,
  wool, upholstery, ceramic, stone, brushed steel, glass and more, from one palette that the GLB and
  the replay both read. Each piece is still one node under its key (`furniture:<id>`); in the GLB it
  holds one primitive per material, named `fixture:<slot>`. The ledger records each family's
  materials (`furniture-material-default`).
- The pieces are more detailed: a bed with legs, a mattress, a duvet with its sheet turned down,
  pillows and a throw; a sofa with rolled arms and separate seat and back cushions; kitchen units with
  fronts, pulls and a stone worktop, a steel sink with its tap, an oven door and a hob with burner
  rings; a shower with a glass screen and a head; a WC and a basin with rounded ceramics. A kitchen
  sink, basin and shower are now ledgered taller (1160, 990 and 2000 mm: tap and screen), a rug lower
  (12 mm).
- A part can have rounded corners (`radius`), lie on its side (`axis`) or follow a polygon
  (`profile`). New exports: `t0Shells`, `t0LocalParts`, `partShell`, `sectionRing`, `T0_MATERIALS` and
  the palette (`PALETTE`, `MATERIAL_SLOTS`, `slotColour`, `slotGroups`, `linearRgb`).
- A small or thin piece keeps every part inside its footprint and its ledgered height; a detail with
  no room is left out, and a hole a part is built without is ledgered (`hole-degenerate`).
- The replay is lit as a model in soft daylight: a sky-and-ground light, one fixed key light and a
  soft fill (no shadow maps; still a pure function of `t`), so a wall's two visible faces read apart.
  Walls are a warm white with their cut tops drawn darker, doors oak, window frames slim and dark,
  glass pale and translucent; outlines are steady instead of stippled.
- Each floor is laid in a finish from its room's `uses`: timber for living, dining, bedroom, office,
  hall and circulation; pale tile for a bath, WC or utility room (whatever else it is) and for a
  kitchen or entry on its own; a neutral finish otherwise. Colour only. The floor node carries it
  (`extras.finish`), the ledger records it per floor (`floor-finish-default`), and the GLB writes it
  as `floor:timber`, `floor:tile` or `floor:neutral`.
- The GLB's building materials now come from the same palette as the replay (`KIND_PALETTE`,
  `FINISH_PALETTE`), and a window's frame and glass are written apart (`window:frame`, and
  `window:glass`, translucent) instead of one `window` material. New exports: `KIND_PALETTE`,
  `FINISH_PALETTE`, `FLOOR_FINISHES`, `FLOOR_FINISH_RULES`, `floorFinish`, `finishColour`,
  `WALL_CAP_SRGB`, and `bodyMaterialName` from `./node`.
- Every catalogued furniture word is built as a T0 piece; none is a grey box any more. Only a word
  outside the core's catalogue still stands as one. New pieces include planting (trees, a conifer,
  shrubs, a hedge, a palm, flower and raised beds), garden and play furniture, vehicles (a car, a
  bicycle, a motorcycle), the small site objects, and office, care and gym pieces. A towel rail
  hangs with its underside at 200 mm and a whiteboard at 900 mm (`furniture-mount-default`).
- `T0_HANDED` now also holds `reception_desk`, `bicycle` and `motorcycle`. A bicycle or a
  motorcycle is handed only laid along its width, as the core draws it; the new export
  `handedAt(family, W, D)` says whether a piece is handed at its size. A piece that is symmetric at
  its size is never greyed when the plan's reflection is unknown.
- A standing piece taller than its storey's walls (a tree in a garden) is built at its default
  height and ledgered (`furniture-above-walls`), never clipped.

### Removed

- **Breaking:** `t0Parts` and its `PlacedPart` type are gone. Use `t0Shells(furniture, floor)`, which
  returns the placed shells (with their material slots) and the count of holes left out, or
  `t0LocalParts(family, W, D)` for the parts in the piece's own frame.

## [0.1.2] - 2026-11-02

### Fixed

- A `door glazed_sliding` from the core no longer fails the scene check. It builds the closed panel a
  `sliding` door builds, so it is not glass in the model, and `door_kind` on the node names it.

## [0.1.1] - 2026-10-31

The first version published through the release workflow, with provenance.

### Fixed

- `archlang3d view --replay` no longer needs a browser for the HTML, as the README always said. In 0.1.0
  it wrote the file and then exited 1 where Chromium was missing. It now exits 0 and says the key frames
  were not measured; `--json` reports `rendered: false`. `--video` still needs Chromium and `ffmpeg`.

## [0.1.0] - 2026-10-31

The first version on npm, published by hand. Versions from 0.1.1 on go through the release workflow
with provenance.

### Added

- `archlang3d view <plan> --replay -o plan.html`: one offline HTML file in which the plan draws itself
  in its authoring order, the core's own drawing fades in, then the walls, openings and furniture
  rise. three.js 0.186.1 is inside the file with its licence notice. A line of plain facts from the
  core's `describe()` and `lint()` sits over the picture. `--video out.mp4` renders a 15 s 1080p30
  video through Playwright's Chromium and `ffmpeg`. `--theme`, `--storey`, `--seconds`, `--fps` and
  `--size` change what it shows.
- `archlang3d build <plan> -o plan.glb`: a GLB with a `level:L<n>` node per storey and one named node
  per mesh part, facts in `extras.archlang`. It writes nothing when a check fails, and the same plan
  and versions give the same bytes.
- `archlang3d check <plan|model.glb>`: the scene schema, closed shells, Khronos glTF-Validator (0
  errors, 0 warnings) and the node names against the plan.
- `archlang3d manifest --json`, `schema scene3d` and `doctor`, with `--json` and exit codes 0, 1, 2
  and 3.
- `--doors plan`: hinged and double doors stand at the swing the core draws. Doors are closed by
  default.
- Plan features carried through: curved walls to a chord tolerance (`--curve-tol`), demolished walls
  as translucent ghosts, furniture in twelve families with a grey box for the rest, and warnings for
  overlapping rooms and for walls of mixed height at a joint.
- The library: `.` (`adaptPlan`, Scene3D, `buildMesh`, the replay's timeline; works in a browser),
  `./browser` (`mountReplay`, `replayPayload`, with three.js) and `./node` (`makeNodeWorld`,
  `replayHtml`, `renderReplay`, `writeGlb`, the checks). `writeGlb(mesh, { generator })` sets
  `asset.generator`, which is `archlang-3d <version>` by default.
- A plan that cannot be read is refused by name: `E3D_PLAN_ERRORS`, `E3D_NO_WALLS`, `E3D_CORE_TOO_OLD`.
- Reads `@chanmeng666/archlang` `^1.45.0` as a peer dependency. `three` and `earcut` are pinned
  exactly, and every runtime dependency is listed in `THIRD_PARTY_NOTICES`.
