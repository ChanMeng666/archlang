# @chanmeng666/archlang-3d

3D preview of an [ArchLang](https://archlang.uk) floor plan: a separate package that reads the same
`.arch` source and is checked against the plan. ArchLang itself draws plans; this package leaves
your source and the core's drawing as they are.

<p align="center">
  <img src="https://archlang.uk/feature-pictures/3d-preview.svg" alt="The floor plan of a furnished flat." width="380">
  <img src="https://archlang.uk/3d/furnished-flat.poster.png" alt="The same flat as a 3D preview." width="380">
</p>

From a plan it writes a replay (one HTML file: the plan draws itself, then the walls rise) and a GLB
for any glTF viewer. Same source, plan and 3D preview. The 3D preview is extruded from the same .arch file by the separate archlang-3d package, and checked against the plan: every 3D element comes from the plan's elements, and every solid is closed.

3D preview: walls, openings, floors, stairs, furniture, outdoor surfaces and fences in plain colours, and the terrain a plan writes;
any other ground is the viewer's, not part of the building and not in the file; the viewer hides the roof until you show it, and it is pitched where the plan declares its slopes; no sections, elevations or BIM.

## Install

```sh
npm install @chanmeng666/archlang-3d @chanmeng666/archlang
```

Needs Node 20 or newer. The core,
[`@chanmeng666/archlang`](https://www.npmjs.com/package/@chanmeng666/archlang), is a peer dependency at `^1.76.0`.

Even a 3D preview that matches the plan doesn't check your minimum window width.
Try **Check a window** in `node_modules/@chanmeng666/archlang/examples/write-an-extension.md`
(core 1.86.0 and earlier: in its `README.md`).
In the example's `window.mjs`, change `width 1200` to `width 1400` and rerun `node window.mjs`.
Both minimums now pass.

For the replay below, take a plan from the examples the core ships:

```sh
cp node_modules/@chanmeng666/archlang/examples/laneway-house.arch plan.arch
```

## Replay

```sh
npx archlang3d view plan.arch --replay -o plan.html
```

`plan.html` opens offline. The pinned three.js is inside the file with its licence notice, and nothing
is fetched from a network. `--theme dark` and `--storey <n>` change what it shows.

A plan of several storeys rises storey by storey, each lifted clear of the one below so the floor
underneath stays in view, and at the end the storeys come down to stand on each other at their real
heights.

The view turns freely: drag to rotate, scroll or pinch to zoom, right-drag or two fingers to pan,
and the buttons give Iso, Top, the views from north, east, south and west, and Reset (and, with several storeys, hide the
storeys above one). Moving the view pauses the playback.

To make a video as well, add Playwright's browser and `ffmpeg` on your `PATH`. `playwright-core` is
an optional peer dependency, not installed with this package:

```sh
npm i -D playwright-core
npx playwright-core install chromium
npx archlang3d view plan.arch --replay -o plan.html --video plan.mp4
```

Playwright keeps its browsers in a cache shared by every project on the machine, and this install
can remove browser versions it considers unused.

Without a browser, `view` still writes `plan.html` and exits 0. `npx archlang3d doctor` reports what is
installed.

## GLB

```sh
npx archlang3d build plan.arch -o plan.glb --json
npx archlang3d build plan.arch --storey 1 -o lowest.glb
npx archlang3d check plan.glb --json
```

`build` runs its checks before it writes, and writes nothing when one fails. They hold the GLB to the
plan: its nodes are the ones built from the plan, each named for its element (`wall:<id>`, `door:<id>`,
a part as `door:<id>:casing`) under a `level:L<n>` node, with its facts in `extras.archlang`. A `:`, `/`, `%` or space
of the id is `%3A` and so on in the name, and as written in the facts. The shells are closed, and Khronos
glTF-Validator reports 0 errors and 0 warnings. The same plan and versions give the same bytes.

`check plan.glb` has the file alone. It reads the shells back and fails one that is open, inside out or pressed flat,
and a node with no closed shell. It fails a file that has not one scene, the default one; a storey that is moved,
turned or scaled; a node with no mesh, with a part that has no material or is drawn as points or lines, turned or
scaled, moved from the rest of the building (furniture apart), or whose facts name another storey; animations, skins,
morph targets and extensions on a node, which can move what the file holds; and a window with a sill piece or board
whose wall is not in the file.

It cannot tell everything. `--json` lists what was not looked at, and why, under `verify.notRun`, and the command
prints it: a wall left out, or one whose corners were moved; furniture moved to another place, near or far; a shell
left out of a node; normals turned round; a wrong material; an opening whose wall is not in the file, where the
opening can be as large as the wall was; and shells stored in a form the exporter does not write (sparse, compressed,
strips). To find a missing or moved piece, build the plan again and compare the two files. A flat shell is not failed
on a node that has `float32LostFaces` (below), as long as another shell of the node holds a volume.

The checks are for files as `build` writes them. In one that another tool has saved with its triangles in another order,
or with quantized positions and a scale on the nodes to match, they can fail a good model or miss a fault.

A file of more than 256 MiB, 16 MiB of JSON or 100,000 nodes (whichever it reaches sooner), 12 million vertices, normals and
indices, or 9 million triangle corners is not read, and fails. So does one with a node's name or id of more than 4,096
characters, or a storey's name of more than 400.

A title is the author's own text: `Option A:/ sea view` is built like any other. `check plan.glb`, which does not
know the title, fails a scene name that holds a path to a file or folder (`C:\Users\me\plan`, `D:/plan.arch`).

GLB positions use single precision. If rounding would flatten or reverse a face, the exporter tries
local origins. All storeys, including their roofs, share one origin so common corners stay together.
Each piece of furniture keeps its own origin. If every candidate loses faces, the exporter keeps the
placement with the fewest losses. Each affected node stores its count of flattened or reversed
faces in `extras.archlang.float32LostFaces`. The `V-GLTF-02` result in `build --json` and
`check --json` gives the total in `facts.float32LostFaces` when positive. `build` reports that total
on stderr as `W3D_GLB_PRECISION` and includes the warning in JSON diagnostics. With `--strict` it
exits 2 with `E3D_STRICT` before writing the GLB.

For `build` and `view`, count levels with visible nodes from the lowest, starting at 1.
A level with a hidden roof and nothing else gets no number, even with `view --roof`.
The roof stays in the combined GLB. With a numeric `--storey`, both commands name such
skipped levels on stderr (up to 20, then a count), including in an out-of-range error.
A level with no nodes takes no number. For a cellar at `level -1` and a
ground floor at `level 0`, `--storey 1` exports the cellar and `--storey 2` the ground floor.
Each keeps its original position and the same nodes as in the combined GLB. Omit the flag or
use `--storey all` for the whole building. A number outside the range exits 3 without writing.
Without `-o` the file is `plan.storey-1.glb`, beside the whole building's `plan.glb`. A stair is
in the storey it climbs from, and a roof in the storey that declares it. The `--json` report names
the storey under `view` and gives counts and bounds for the exported nodes: walls, floors, doors, windows, furniture,
columns, stairs, ground surfaces the plan writes (`outdoor`, not the bare ground of a terrain) and fences, a railing among the fences. Input levels, scene and mesh warnings,
and assumptions still describe the whole build, so `--strict` also refuses for those warnings on another
storey. The GLB precision warning counts faces in the exported nodes. `-f scene3d` needs all storeys
because a roof can extend from one storey into another.

A GLB draws every wall in one material: a `wall … material brick` is not in the file, and `build --json` has a
`wall-material-not-in-glb` row under `assumptions` for each such word.

A room's `floor_offset` is not drawn yet: the room, its doors and its windows stand on the storey floor, and
`assumptions` has a `room-floor-offset-omitted` row for each such room. A section or an elevation also says so in a
note, with the level the plan gives each of these floors. It names up to eight rooms and counts the rest.
Nor are a window's `reveal` and `frame`: its frame stands in the middle of the wall, and `assumptions` has a
`window-reveal-omitted` row for it. Where the core cannot write the plan as Plan JSON, each
window has a `window-reveal-unknown` row instead.
A door that writes `leaf` is built that wide. No door frame fills the gap beside it, and `assumptions` has a
`door-leaf-frame-omitted` row for it.
A shower's `drain channel` is not built: the preview stands it on a tray, and `assumptions` has a
`shower-channel-omitted` row for it.

What a plan does not state is assumed, and `--json` lists each value under `assumptions`. Doors are
closed unless you pass `--doors plan`, which opens them as the plan draws them: a hinged or double
door at its swing, a sliding, barn or pocket door at its `open`. Bifold and garage doors stay closed, and so does a
`glazed_sliding` door with `slide both`, whose four panels are not opened yet.
The panel of a garage door that writes `lift` is built closed in sections about 500 mm high, a drafting default
(`door-lift-sections`). Where the preview opens it, it goes up the wall's inner face and turns level into the room as
the clause says, also through a roof or a wall in its way.

On a nonrectangular floor, a separate opening can fit inside the bend of an L-shaped one.
Where a slab cuts a window short, the frame rails shrink to leave glass visible as long as
the sill is below the slab. The linings, sills and boards of paired corner windows
meet on a diagonal. On a curved wall, the frame and glass are at most as deep as the wall.
The sill and the board stay inside a curved wall's opening. Where the wall is 62 mm thick or less they have no room
there, and stand out from its faces between the jambs.
At a thick wall beside a narrow curved room, the preview uses the plan's curved
floor edge to decide which side gets the sill.

A worktop or a counter drawn round a corner from its `back` line is built as the L or U the plan draws, with cabinets, doors, a plinth
and a worktop along each segment. A sink or a hob set into it is built as a unit of its own in the same place: no hole is cut in the worktop
yet, and `assumptions` has a `worktop-cutout-omitted` row for it. Any other piece with an outline (`polygon`) is a plain block of that outline at its kind's
height, and `assumptions` says so (`furniture-polygon-as-outline-block`).

The number of parts one model's furniture is built of is bounded. Past the bound every piece is a plain box, or a block of
its own outline, from its own underside to its own top, and `assumptions` says how many and why (`furniture-parts-over-limit`).

A `stove` is built with an oven under its burners. For a cooking surface set in a worktop, with the oven
somewhere else, write `hob` or `cooktop`: the same burners over a base cabinet with doors.

If overlapping rooms raise a floor finish, furniture placed with `in` follows its named
room. Without a room name, it follows the highest finish under its centre.
On a sloping site, a television or mirror stays on its garden wall. Its recorded
mounting height runs from the local finish under its centre to its underside.

Furniture stands at a default height and is never cut to fit. `assumptions` says where that shows:
`furniture-through-roof` names a piece that a pitched roof comes down into, with the roof's lowest underside there, and
`furniture-hung-above-its-wall` a hung piece whose top is over the wall behind it. Heights are in millimetres from the
floor the piece stands on. `furniture-fit-not-compared` names a storey with too much to compare.

Openings that overlap along their wall, such as a light over a door, share one hole. Where the overlap costs too much
to work out, or cannot be cut, each opening has an `opening-overlap-not-cut` row that says which, and its own wall under
the sill and over the head may close a part of the other.

This is a preview of the plan, not a design or construction document.

`npx archlang3d --version` prints the installed version. `npx archlang3d manifest --json` lists every command and flag, and `npx archlang3d schema scene3d`
prints the Scene3D JSON Schema. Exit codes: `0` ok, `1` IO or environment, `2` the plan is refused, the
section, elevation or roof plan cannot be drawn, or a check failed, `3` bad usage.

## Sections and elevations

```sh
npx archlang3d section plan.arch --at A -o section.svg
npx archlang3d elevation plan.arch --side south -o south.svg
```

Each writes one SVG sheet: what the plan's heights show from one side, or cut along a section line,
with the ground line, level marks, storey heights, the plan's axes and a scale. Every sheet says
示意，非施工图 / Schematic, not for construction, and no flag takes that away.

`section` needs a section line in the plan, such as `section A (-1000,2000)->(7000,2000) look north`;
on a plan with none it prints one you can paste. `--at` may be left out when there is one line. The cut
runs through the whole building. The sheet reports how far the building extends past each end
of the mark, with left and right as seen in the section. For a curved wall it uses the farthest
point on the outer face in that direction. It rounds to the nearest millimetre and omits ends
that round to zero.

The top level follows the drawn building outline, including a full-height jamb lining.
A sheet counts doors, windows and passages cut short under a pitched roof or an upper slab.
A passage without a written `head` uses the nominal wall height. If a gable raises a
3000 mm wall above the passage, the opening still ends at 3000 mm. A lower roof or slab
can shorten the opening without adding it to the count. Writing `head` at wall height
requests that specific height.

`--side` takes `north`, `south`, `east` or `west` when the plan's north is a whole quarter turn, and the
plan sheet's own `top`, `bottom`, `left` or `right` on every plan.

Without `-o` the file goes beside the plan, as `plan.section-A.svg` or `plan.elevation-south.svg`. An
elevation's file takes the compass name when the plan has one, even when you asked for `bottom`. Of two
section lines named `A` and `a`, the later one's file is `plan.section-a-2.svg`.

Stairs are drawn solid, their steps over an assumed 150 mm waist, upright under each step's inner corner,
and a landing as thick. The sheet explains this and the omission of handrails and balusters
where the stair shows. An elevation hides the part below ground. A section can expose it
where the cut reaches below ground. A stair with a sloping
part that breaks that part's conditions, or two stairs that overlap in plan where they slope, are not drawn,
and the sheet names each and why. Where the plan gives a ground lower than the floor an outside stair climbs from,
the preview and these drawings put a plain plinth under the stair's foot, down to that ground. The plan does not
write it: `assumptions` has a `stair-plinth-assumed` row, or `stair-plinth-unresolved` where the preview could not tell
what stands there and draws none. A sheet that shows a plinth says so (`section-stair-plinth-assumed`). The drawings
show it where the plan writes `ground <mm>`: they do not draw a `terrain`, and with a `terrain` alone they show
level ground at the ground floor. Where the foot stands over the steps of a deck there is no plinth and no row: draw
the stair's foot clear of the steps, or on the deck.

A section or elevation can skip a stair fully hidden behind walls, slab edges or window glass.
These drawings show glass as opaque. A cut through the stair still shows the steps. If the drawing
exceeds its work limit, the message can suggest which parts to simplify. For example, a shorter
picket fence can help when many pickets overlap in the view.

Pitched roofs are drawn at an assumed thickness of 150 mm, taken upright, and the walls and posts under one go up
to it. The sheet gives the thickness where a pitched roof shows. Drawn with them are the boards that close a dormer's sides, the sloping edge of a floor
slab under a roof, and the frame and glass of a roof window, cut or seen as a wall's window is. A section also draws
the lining the roof declares (`ceiling`), where it is cut, as one thin line without a thickness. A roof window opens
it with sides assumed square to the slope, and a void in the floor above with plumb ones. Not drawn yet: the
boards that close the sides of a wing's eaves; the sheet says so. Two pitched roofs that cross with no valley
between them are not drawn, and the sheet names both. A view with too many sloping parts is drawn without those three,
which the sheet then names (`section-roof-details-over-limit` in the ledger). One with too many still is worked out a
second way, which skips what is hidden and what has not changed with the height. If that is over the limit too, the
view is drawn without its pitched roofs, and says so. It is refused if both ways are over the limit even then. Where the lining alone is too much, the sheet leaves it out and says so
(`section-roof-lining-over-limit`). If telling the seams of a curved wall from its edges is, every line is drawn
(`section-curved-seams-over-limit`). Under a roof that is not drawn for that reason
the walls, posts, doors and windows stop at one height, the lowest the roof comes over the outer walls,
so a gable is drawn without its triangle, and an inner wall that goes up to the floor above stops there too. Where that
height is the storey's own floor nothing that ends at the roof is drawn, and the sheet names the storey. A
wall whose `height` the plan writes keeps that height, and so does one with half or less of its plan under
the roof. The sheet assumes a flat roof over the top storey's wall footprint when there is no roof over it.
Wherever no roof is over the top storey, that roof is open over a courtyard or a walled garden: an area between the walls
with no `room` that an `outdoor` surface marks, or that a wall lower than the house that goes round no room, or a
`garden` wall, closes off. A surface marks an area when at least half of the surface lies in such areas, and it covers
at least half of that one or has at least half of itself in it; where the storey draws no room, it has to cover at
least half of the area. One with more than a tenth of itself outside the outline of the walls marks nothing: a
driveway up to a garage, or the paving round a shed. The walls out there, and a low wing wall, carry none of the roof.
An `outdoor balcony` opens nothing, nor does a surface that lies under at least half of a room, or, where the storey
draws no room, under at least half of its outline: that is the plot's ground. The `outdoor` surfaces read are those
drawn on the top storey, and a `void` of the top storey is followed down: a courtyard that goes up through two storeys
and is drawn on the lower one is open where the upper storey writes a `void` over it, and keeps its roof without one.
Storey by storey, a part of the void over a stair that climbs from that storey ends indoors (a stair well); over a
`void` of that storey it goes on down; over a room, or whatever else that storey's roof would cover by the rules above,
it ends indoors and the roof stays whole there (a hall two storeys high). The roof is open over what is open for
certain, and nothing else: a courtyard those rules open on that storey, or, outside that storey's walls, an `outdoor` surface drawn on it
(a terrace, the ground). Over nothing drawn the void goes on down beside the storey; what ends on a room that way, or
on nothing at all, keeps its roof, and `assumptions` says so (`roof-over-void-not-told-open`): draw the `outdoor`
surface it is over. The parts are joined, and what is under 400 mm across after that opens nothing. The
top storey's walls that carry the roof keep it over their whole thickness.
A yard behind walls as high as the house with no `outdoor` surface in it keeps the roof: draw one. An area
under 400 mm wide on average that no surface marks keeps it too. A garage or a carport with no `room` whose walls are
lower than the house is taken for a yard and has no roof: write a `room` in it. `assumptions` lists what is open
(`roof-open-to-sky`, with the `voids` it is open over and `under_voids_mm2`), what is roofed though the plan names no room there (`roof-over-no-room`, from 1 m², on a storey
with a room or an `outdoor` surface), and where it could not be told (`roof-open-to-sky-unresolved`).
It lies at the storey height, or on the tallest wall where all of them are lower, a chimney not counted. A flat roof you write with
`eaves <mm>` and no pitch has its top at that height, and walls and posts keep their own. Without `eaves`,
a flat `roof overhang` following one closed wall rests on that wall. A list such as `wall (wn,we,ws,ww)`
uses the same height and warnings as `roof polygon` with the same outline. Both use the storey height when a column, or a wall without
a `height` of its own, stands under its outline. Otherwise it takes the height that the greatest length of
wall inside the outline has, taken along each wall's own line. Lengths within 1 mm of each other are a tie,
and the lower height is taken. A wall counts when more of it lies inside than the storey's thickest wall is
thick (and 1 mm for rounding), or all of it: less is a neighbour that ends in a shared corner. A chimney never
counts, except one built on the house where nothing else stands under the outline. Without any wall the roof lies at the storey height. `assumptions` says which it was
(`roof-flat-height`). A taller wall goes through a flat roof, and a closed chimney opens it.
A closed chimney of the same storey built on an exterior wall opens the roof over it too, flat or pitched, along the
chimney's whole outside. The wall can be straight, two walls that meet behind it, or an inner corner of the house. The
chimney is at most 1,200 mm wide, across the shorter side of its outside: a wider ring is taken for a porch or an annexe
(`no_chimney` in its row). In a row of flues that share sides one opens the roof. Each of the others has a
`roof-chimney-closed` row where the plan writes the row in order from that one. A flue written after both its neighbours
has its `wall-through-roof` row alone. One on a curved wall, or one that starts on a storey below, opens none.
Beside a pitched roof that the top storey writes over a part of itself, two cases.
When the roofs with planes cover less than half of the outline of its walls, the flat roof covers that outline outside
the planes, less a courtyard or a walled garden as above. On a wall that keeps the storey height it stays where a
written roof stays under its top, as a canopy against the wall or the lowest part of the eaves does, and ends where
the slope comes up through it (`roof-default-bands-unresolved` where the preview could not tell: the band then runs
on under the slope).
When they cover half or more, each top-storey room that they cover less than half of still gets the flat roof, with the
walls along it. That includes a terrace drawn as a `room`: draw it as `outdoor` to leave it open. A room they cover
half of or more gets none, so what of it they leave is open: `roof-room-part-open` names the room and gives the area
(`mm2`). Draw the roof over the whole room, or divide the room where the roof ends. `roof-default-rooms` lists the
rooms that get the flat roof (`laid`), those wholly under the written roofs (`under_roof`) and those partly open
(`part_open`), where not every room gets it.
A walled garden can be so large that the roofs cover less than half of the outline though they cover half of the
house or more. Then each room they do not cover whole gets the flat roof outside them, and the garden none.
The storey's floor slab is another matter: it lies under the whole outline of the walls, a walled garden included,
and an `outdoor` surface there lies on it. Where the ground is not at the floor, the garden's walls stand on the
ground instead, and the slab goes without them (see `site { ground }` below).
`roof-beside-rooms-unresolved` says where the preview could not tell of a room, and `roof-cover-unresolved` where it
could not tell of the footprint: it then counts as covered.
A room drawn further from its walls than the thickest of them, or any way short of a curved one, can leave floor between
with no roof over it. `roof-beside-gap-open` gives the area (`mm2`), and `roof-beside-gap-unresolved` says where the
preview could not tell. Draw the room to its walls. Where the open floor is a terrace or a yard within the same walls,
with no wall between, draw it as `outdoor` instead: it stays open, and the row goes.
A roof whose eaves are on one storey also shapes the storeys above that it rises past: their walls without a
`height` end at its underside, and no flat roof is assumed under it. A `roof overhang … edges` with hips, such as
a four-slope roof, is not carried this way: an attic over it is built as though the roof ended at its own storey.
Where the roof rises past the floor of the attic over its walls, `assumptions` has a
`roof-over-storey-above-not-read` row; an attic that draws rooms and no walls has none. The core's
`describe --facts headroom` gives `roof-not-carried` for a room there. One slope written with `edges` is carried. A pitched `roof polygon` can cover a
whole room that no nearer roof covers. If no single polygon qualifies, several on the same storey can cover
the room together. Overlaps count once. At most 1 cm² of the room may remain uncovered. The preview tries
leaving out redundant pieces in reverse declaration order. A dormer entirely within a required slope drops
out in either order. If a dormer and a second slope can each complete the cover, the one written earlier stays.
Write the main slopes before the dormer in that case.
Each contributing polygon needs planes (`pitch` with `ridge`, `rise` or `edges`). Its underside must reach
at least 150 mm above the floor somewhere over that room. Every storey from its own up to the one below
the room needs a written `height`. A room left partly open or under roofs too low to qualify keeps its
walls and assumed flat roof. The same coverage rule applies to floor with no `room` drawn once a room
has qualified the roofs. Write `outdoor` for a terrace between two low parapets to leave it open.
`assumptions` says which roof was read (`roof-over-storey-above`) and which was not
(`roof-over-storey-above-not-read`, and `roof-polygon-carry-allowance` where a plan has too many roofs and rooms to
compare). An area whose cover could not be settled has a `roof-polygon-carry-unresolved` row naming the room and
the step, and the other areas keep their roofs. Where one polygon or several would cover a room but for a narrow gap, 20 mm
at most, between them or along the room's edge, a `roof-polygon-gap` row names the room (or `undrawn`, the number of an area with no `room` drawn), the storey
that writes the roofs, the roofs beside the gap, its width over the room (`width_mm`) and a place where it is widest
(`at_mm`, x and y on the plan). The width is the diameter of the widest disc in the gap that lies against one of its
edges, and the 20 mm limit goes by it too. Between two straight edges that is the distance across; where several gaps
meet it can be more than any one of them, and a little less than the widest disc of all. A corner rounded to the
millimetre is enough to open a gap. Nothing is said of a wider opening. Where a plan has too much to compare, each
storey that was not searched in full has a `roof-polygon-gap-allowance` row. Where one of two roofs
of the same storey, polygon or `roof overhang`, laps a room that the other shapes, the walls they share follow the
higher, in either order. This also applies when both shape one room and a polygon stops at the boundary
of a second room that the other shapes. Where two roofs each cover a separate room and meet exactly
at the room line, their heights are not compared. Two roofs that both cover the whole of the same rooms keep declaration
order. The core's clear heights read a `roof overhang` alone. The same holds on the storey that writes the roofs, and of two roofs
that each cover a part of one room, such as a house and its wing drawn as one. Where a plan has too much to compare,
walls keep declaration order, and a `roof-heights-not-compared` row names the storey.
Under a declared plane, including one carried from below, the flat roof leaves rooms, walls cut by the
slope and walls with a written height clear, except in a room covered less than half, which is roofed up to the plane. Any other part with no written roof and no storey over it
is drawn open, and the sheet names its storey. The sheet omits whatever stands between a raised floor
slab and the ground.
Furniture is left out on purpose, and nothing is hatched by material. The sheet names what is missing,
the command prints the same, and `--json` lists all of it under `assumptions`. The line weights and marks
are this project's own; no drafting standard is claimed.

## Roof plan

```sh
npx archlang3d roof-plan plan.arch -o roof-plan.svg
```

The roof plan shows the roofs that remain after demolition on one SVG sheet, seen from above
in the plan's orientation.
It draws outlines and level ridges in solid lines. On an `edges` roof, thinner solid lines show
the hips; where a wing's roof meets the main one they show the two valleys. Each `roof_window` appears as a thin solid outline at its projected size. Higher roofs
and wall tops hide the parts beneath them. Labels and arrows stay clear of the window opening.
A shared edge appears once, with the roof line taking precedence.
Where space allows, a downhill arrow shows the fall and a figure gives the pitch in degrees
(rounded to one decimal). A short slope can carry the figure alone. The JSON ledger records
omitted arrows and each missing label, including a pitch without a visible place to anchor it.
Levels are in metres from ±0.000 for ridges, eaves, mono-pitch high sides
and the tops of walls with a written `height`. A plan that writes `sheet text { decimal "," }` has a
decimal comma in the numbers of its roof plan, sections and elevations. By default ±0.000 is the lowest finished floor.
To use the ground floor above a cellar, put
[`datum level 1`](https://archlang.uk/reference#the-datum-storey-and-the-ground-level)
beside the `level` blocks if the cellar is `level 0` and the ground floor is `level 1`.
With a 2.450 m cellar, a ridge at +8.115 m then reads +5.665 m and eaves at +4.950 m read
+2.500 m. Use the declared level number. For a cellar at `level -1` and ground floor at
`level 0`, write `datum level 0`. The section and elevation use the same zero. The
`roof-plan-datum` entry in `--json` identifies that floor. `site { ground -280 }` sets the
outdoor ground 280 mm below the chosen zero and leaves the zero in place. The 3D preview then lays the
lawns, paving, fences and garden walls (walls that run round no room) of that floor on the ground; a
`deck`, a `balcony` and a surface whose `steps` have a height stay at the floor. A garage or shed drawn with
walls and no `room`, beside a house that has rooms, counts as such walls: it loses its floor slab and
stands on the ground. Give it a `room` to keep its floor. Where a surface that stays at the floor lies over a room of
the storey below, it stands on its own storey's
floor slab, which goes round a chimney or a wall written high enough to pass it. The slab follows the storey right below: a room
two storeys down, or a chimney that starts there, changes nothing. Known limit: at a free edge the side of
the surface and the side of the slab lie in one plane in the GLB, so the two can flicker there.
`site { terrain { tri … } }` lays them on the slope and builds the triangles themselves, open at the
building. The section, elevation and roof plan do not draw a terrain.

Eaves levels are taken at the outer wall face for
`roof overhang` and at the outline's edge for `roof polygon`. The outer wall face is dashed under a
roof and solid elsewhere. Where the roof meets the inside of a parapet, a gap in the parapet
can expose the outer face without leaving the building unroofed. A visible `north` setting adds a north point. The sheet always says
示意，非施工图 / Schematic, not for construction.

Where roofs overlap without meeting at valleys, the higher one at each point hides the other. The sheet explains when the
meeting is undeclared. If the roofs cross, the line where they cross is not drawn. The sheet also
reports wholly hidden roofs and the number of labels that did not fit. A fully hidden window
gets one `roof-plan-window-hidden` row with its id in the JSON ledger. Where a wing meets the main roof,
the core refuses a window outside its exposed face with `E_ROOF_WINDOW_FACE`. With an older core that
accepts the window on its declared face, the adapter omits it and records `roof-window-under-wing-omitted`.
A roof without planes
contributes its outline and nothing else. The `--json` assumptions list further omissions including
gutters and downpipes, tiles and membranes, rafters and purlins, dormers (unless the sheet draws one) and parapets.

Scene3D v1 carries roof windows in the optional `levels[].roofWindows` array. Each entry has
an `id`, the `roof` id on that level, a zero-based `plane` index into that roof's `planes`, and
a `footprint` of four `[x, y]` plan points in integer micrometres. The array is absent on levels
without roof windows.

The 3D preview opens the roof at each `roof_window`, straight down through the slab, and sets a
40 mm frame and a pane in the slope (`roof:<id>:frame` and `roof:<id>:glass` in the GLB). Both
hide and show with the roof. The frame's size is a default (`roof-window-frame-default`), and the
lining below the window is not modelled. The replay page shows the opening and its frame without
the glass. Sections and elevations draw the opening, the frame and the glass.

A window is left out, and the roof stays closed where it was, in these cases. Each has a row in the ledger
(`roof-window-omitted`, with the reason) unless another rule is named:

- its frame would leave no glass between the members;
- it overlaps a window the plan writes earlier; when that one gives way to a chimney, this one is built;
- a chimney passes through it, or ends inside the roof there;
- the roof could not be cut within the limit on that work: then the whole roof stays closed;
- an older core accepts a window extending under a wing (`roof-window-under-wing-omitted`);
- it is marked `status demolish` (`roof-window-demolish-omitted`), or its roof is.

The roof plan, section and elevation leave out roofs marked `status demolish` and their skylights.
Each sheet and stderr report the omission once. The JSON ledger lists each omitted roof separately.
A `roof_window` marked `status demolish` in a roof that stays is left out of the 3D preview, the GLB, the
roof plan, and every section and elevation, and the roof is closed where it was: they show the building after the
work. Each such window has a `roof-window-demolish-omitted` row, and each of these sheets says it once. A new window or chimney in its
place opens the roof as usual.

A plan without roof planes is refused (`E3D_NO_ROOF`, exit 2). If no roof planes remain after
demolition, the message says so. When the command finds a `roof` line that draws, it tells you
whether to paste it before the closing brace of the plan or of a particular level.
Without `-o` the file goes beside the plan as `plan.roof-plan.svg`. The `--json` report follows
the same format as `section` and `elevation`.

## Library

```js
import { readFileSync, writeFileSync } from "node:fs";
import { adaptPlan, buildMesh } from "@chanmeng666/archlang-3d";
import { makeNodeWorld, writeGlb } from "@chanmeng666/archlang-3d/node";

const result = adaptPlan(readFileSync("plan.arch", "utf8"), { world: makeNodeWorld(".") });
if (!result.ok) throw new Error(result.refusal.code); // E3D_PLAN_ERRORS, E3D_NO_WALLS, E3D_CORE_TOO_OLD
writeFileSync("plan.glb", await writeGlb(buildMesh(result.scene)));
```

Pass the displayed mesh to `walkBuilding(levels, height, mesh)` so the walk stops at a landing
door when the mesh could not cut its threshold through the slab or floor finish.

With that mesh the walk also goes out of a door onto an `outdoor` surface the mesh lays level with the storey's floor: a
terrace over a room, a balcony up to its railing, a landing. It stops at the door, or at the surface's edge, where the
ground is lower or slopes, at water, at a fence, where outdoor `steps` begin, and at a landing whose level the
core does not know. The preview lays a yard within the outer walls at the storey's floor, also where the plan's ground
is lower, and the walk follows it there; water, fences and the places of steps that lead up stop the visitor. Water
within the walls does so where the preview builds no roof or storey over the place, and in a yard. Elsewhere it does not:
a corridor with no `room` under a roof is walked, whatever water the plan draws under the house. The playground's walk map fits the rooms and the dry
outdoor surfaces the mesh lays at floor level. A terrace on the map adds no room to the visit count.

Two known limits of the walk, both on a stair that climbs past a storey it does not stop on:

- On a storey it passes that draws no `void` over the stair, nothing guards the stair: a visitor on that storey is
  not stopped at it. `lint` reports such a floor (`W_STAIR_NO_VOID`).
- `WalkPose.level` is the storey the climb starts on or the one it arrives at, never one it passes.

In a browser, `writeGlb` comes from `./glb` and returns the same bytes, with no file system
(`./glb` is new in 0.9.0):

```js
import { adaptPlan, buildMesh } from "@chanmeng666/archlang-3d";
import { writeGlb } from "@chanmeng666/archlang-3d/glb";

const result = adaptPlan(source);
if (result.ok) {
  const bytes = await writeGlb(buildMesh(result.scene)); // a Uint8Array
  const url = URL.createObjectURL(new Blob([bytes], { type: "model/gltf-binary" }));
}
```

The checks `build` runs (glTF-Validator among them) need Node and stay in `./node`. `./glb` needs no
bundler configuration: glTF-Transform, which writes the GLB, is built into the package with its
unused Node reader removed, so the entry imports no Node module and no other package.

### In a page

A page that shows the preview mounts it on its own canvas. Everything below comes from the package's
entries:

```js
import { compile } from "@chanmeng666/archlang";
import { adaptPlan, buildMesh } from "@chanmeng666/archlang-3d";
import { mountReplay, replayPayload } from "@chanmeng666/archlang-3d/browser";

const result = adaptPlan(source);
if (!result.ok) throw new Error(result.refusal.code);
const payload = replayPayload(buildMesh(result.scene), {
  title: "Plan",
  svg: compile(source).svg,
  width: 960,
  height: 540,
});
const handle = mountReplay(canvas, payload, undefined, {
  interactive: true,
  // The browser took the WebGL context away: the canvas keeps its frame until it is back.
  onContextLost: () => (status.textContent = "3D preview paused"),
  // The handle has drawn again what it was last asked for.
  onContextRestored: () => (status.textContent = ""),
});
await handle.ready;
handle.seek(1); // the settled end frame

// Storeys 1…n, and a camera by position, target (mm, Y up) and lens (degrees).
handle.view.restore({
  camera: "free",
  position: [21000, 9000, 16000],
  target: [5000, 1500, 4000],
  fov: 35,
  storeys: 1,
});
handle.view.at(1); // draw it
const png = canvas.toDataURL("image/png"); // that frame as a picture
const kept = handle.view.state(); // carry the view over to the next mount: view.restore(kept)
```

`handle.view.showStoreys(n)` shows storeys 1 to `n` and hides those above. The storeys below `n` stay:
no call shows one storey by itself. The canvas is an ordinary 2D canvas, so `toDataURL` and `toBlob`
work at any time. While the context is away the canvas keeps its frame and its size, and a `resize`
asked for then is taken when the context is back. If the browser never gives it back
(`onContextRestored` is not called), call `handle.dispose()`, mount again and restore the kept view. `mountReplay` throws where the browser has
no WebGL; nothing about the plan, the mesh or the GLB depends on it.

### When a door or a window does not show

Work down the layers and stop at the one that lacks the piece. Having a mesh is not the same as being
in view, so the last step is a camera, not a file.

1. **The plan.** `archlang describe plan.arch --json` lists the opening on its storey. Ids are counted
   per storey: `window_1` names one window on each.
2. **The scene and the mesh.** `adaptPlan(source)` has it among the openings of its storey,
   `scene.levels.find((l) => l.level === n).openings` (`level` is the storey's number, from 1; the
   array counts from 0), and `buildMesh(scene).nodes` has its parts under keys such as `L1/window:window_1:frame`,
   `L1/window:window_1:glass`, `L1/door:d_front` (the leaf), `L1/door:d_front:lining`.
   `npx archlang3d build plan.arch --json` gives the door and window counts per storey.
3. **The GLB.** Compare the keys `readGlbNodes(bytes)` from `./node` returns with the keys of
   `buildMesh(scene).nodes`: a key in the mesh and not in the file is the fault. `npx archlang3d check
   plan.glb` reads the file by itself (it is valid glTF, and each node is named `<kind>:<id>[:<part>]` with
   extras that agree, and closed shells); it has no plan to compare with, so it passes a file that lacks a piece. Glass
   is written translucent (`alphaMode: BLEND`, alpha 0.4), not
   clear: a viewer that ignores blending draws it as a pale solid pane.
4. **The view.** A piece that is in all three and not in the picture is hidden by something or not
   drawn:
   - the storey above covers it from the Iso and Top views: `view.showStoreys(n)`, or the storey
     buttons;
   - its wall faces away: the views from north, east, south and west each face one side;
   - the roof, once shown, covers the top storey;
   - while the replay plays, a storey's pieces lie flat until its walls go up: look at the end frame
     (`seek(1)`, or Reset);
   - `handle.contextLost` is true: the browser took the WebGL context and the canvas shows an old
     frame (see "In a page");
   - `mountReplay` threw: the browser has no WebGL, and no plan would draw.
5. **The frame is there and the glass is not.** From the side the wall faces, with nothing above or
   in front, a window shows its frame and an empty hole. The camera sees the place, so nothing covers
   the pane: its material is what fails. In the GLB, look at the material `window:glass` (`door:glass`
   on a glazed door): `alphaMode` is `BLEND` and the fourth number of `baseColorFactor` is 0.4. If the
   file is right and another viewer draws no pane, that viewer's handling of blended materials is the
   place to look; if this package's view draws none, send the report below.

If it still does not show, an issue needs the plan, the storey and id of the piece, `view.state()` (the
camera and storeys), the browser and its version, the operating system and the WebGL renderer the
browser reports (`chrome://gpu`, or `about:support` in Firefox), and whether the GLB of the same plan
shows the piece in another viewer.

| Entry | For | Holds |
|---|---|---|
| `@chanmeng666/archlang-3d` | Node and browsers | `adaptPlan`, Scene3D, `buildMesh`, `drawView` (the SVG of a section, an elevation or the roof plan), the replay's timeline |
| `@chanmeng666/archlang-3d/browser` | browsers, with three.js | `mountReplay(canvas, payload)`, `replayPayload` |
| `@chanmeng666/archlang-3d/glb` | Node and browsers (0.9.0 and later) | `writeGlb` (the GLB's bytes) and its node names |
| `@chanmeng666/archlang-3d/node` | Node | `makeNodeWorld`, `replayHtml`, `renderReplay`, `writeGlb`, the checks |

## Licence

MIT. Every runtime dependency is listed with its licence in `THIRD_PARTY_NOTICES`.
