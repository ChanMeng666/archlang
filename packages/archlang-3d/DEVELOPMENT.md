# Working on `packages/archlang-3d`

The map of the package for whoever changes it; `README.md` is the npm page. Not shipped.

A downstream reader of a resolved ArchLang plan. ArchLang itself draws plans; this package is separate
([ADR 0030](../../docs/adr/0030-3d-as-downstream-package.md)) and reads the core only through its public
seam ([ADR 0031](../../docs/adr/0031-core-exports-for-downstream-consumers.md)).

It adapts a `.arch` source to a plan-aligned **Scene3D v1** (or refuses by name), and builds from it
the one **Mesh3D** both the viewer and the GLB read (milestone M1a):

```ts
import { adaptPlan, validateScene3D } from "@chanmeng666/archlang-3d";
import { makeNodeWorld } from "@chanmeng666/archlang-3d/node";

const r = adaptPlan(source, { world: makeNodeWorld("examples") });
if (r.ok) validateScene3D(r.scene); // [] — or r.refusal.code: E3D_PLAN_ERRORS | E3D_NO_WALLS | E3D_CORE_TOO_OLD
const mesh = r.ok ? buildMesh(r.scene) : null; // closed, outward-wound shells; integer µm; glTF axes
```

- `src/walls/ownership.ts`: each wall's owned region from the core's `joinWallSet` split (H1), and
  `W3D_MIXED_HEIGHT_JOINT` where a lower wall owns a joint with a taller one. Once carried roofs
  are known, `roof-joints.ts` uses the mesh's zero-height cells to give back the part of a joint
  the roof removes. The core joins the remaining walls in source order there. The floor slab keeps
  the original outline. On a rejoined wall, Scene3D saves `Wall.followsRoof` from the original
  body and opening cuts. Neither surrendering nor reclaiming a joint changes which walls follow
  the roof. A notch with zero height cannot warn, even if another wall owns part of the joint.
  A failed cut keeps the original join and records `roof-joint-cut-unresolved`.
- A core `room … from walls at (x,y)` supplies the same centreline rectangle or polygon
  as an explicitly drawn room. The adapter takes that outline for the finish and keeps
  the original walls and door cuts. See `test/room-from-walls.test.ts`.
- `src/scene3d/`: the types, `scene3d.schema.json` and a zero-dependency validator.
  In `build.ts`, `standingRoofs` omits each `status demolish` roof before building the level
  and records one `roof-demolish-omitted` row per roof. A core without that field keeps every roof.
  The same list supplies the indices for carries and the outlines that can screen them. Match a
  carry by core object identity and keep each original id, even when `roof_2` now occupies slot 0.
  Only a retained host contributes skylights, and of those not one marked `status demolish`: `levelOf`
  leaves it out of `Level.roofWindows` with one `roof-window-demolish-omitted` row, so the roof is closed
  there in every output (card RM9.334). Mesh3D, GLB, sections, elevations and the roof plan
  all read that scene, so a removed roof affects neither the assumed flat slab nor sheet extents.
  `Level.roofWindows?: { id: string, roof: string, plane: number, footprint: Pt[] }[]` lists resolved
  windows in source order, absent when empty. The roof id belongs to that level. The index counts
  from zero among its retained planes. Match the core centre before rounding. The four plan points
  follow the core clockwise from least y then least x, in integer µm. Validation allows the combined
  rounding of both rings and checks for a notch between corners. Roof and window records carry
  no status field. `roofLight` (`mesh/roof.ts`) turns each into the hole `roofParts` cuts through its
  plane, a frame of four 40 mm members the slab's depth and a 16 mm pane. Its nodes are of kind `roof`
  (`roof:<id>:frame`, `:glass`; `extras.element` is `roof_window`), so whatever hides a roof hides them.
  `RoofCuts` has an allowance for them of its own (`Chimneys.lights`), and a chimney's rebuild of the
  roof keeps their holes, but not one it passes through. The second of two windows that overlap, and one
  that cannot be built, leaves the roof closed there (`roof-window-omitted`).
  The replay leaves the glass out (`payload.ts`): `mount.ts` draws every roof node opaque.
  `overlap.ts`: `W3D_FLOOR_OVERLAP` (V-GEO-05), rooms overlapping by more than 1 cm², the later one
  lifted 0.5 mm per step; `ground.ts`: `meta.groundZ`, the plan's `site { ground }` on the levels'
  z; unwritten, it is `ground 0`, the datum storey's elevation, ledgered `ground-z-default-0` (or
  `ground-z-terrain-not-read` when the site has a terrain); both rows stay out of the Mesh3D.
  `meta.groundLevels` (present only with a written `ground`): the storeys whose outdoor things stand on it.
  `terrain.ts`: `meta.terrain`, the triangles as written on the levels' z, the storeys that stand on them (from
  the one nearest the lowest ground along the outer walls to the one nearest the highest) and the count of
  boxes and pairs a cut would take. Over `MAX_TERRAIN_LOOKS` it is absent (`W3D_TERRAIN_TOO_LARGE`).
  `steps.ts`: the plan of an `outdoor` surface's `steps`, tread by tread. Their height (`Outdoor.steps.drop`) comes
  from the core's `describe()` (`stepsFacts` in the adapter, asked only for a plan that writes the clause).
- `src/curves.ts`: arcs to a chord tolerance (default 2 mm).
- `scene3d/build.ts` splits paired window cuts along the corner mitre before building
  sills and lintels. `mesh/openings.ts` follows the same mitre for reveal linings
  and trim clearance. The core's `windowFloorSide`, asked of the rooms as drawn, decides every window's side.
  Where the floor polygons give a different answer, `Opening.floorSide` carries the correction
  through Scene3D to both trim and rail clearance. Older cores and scenes use the polygon.
  `mesh/slab.ts` checks a polygon opening against accepted
  cells with `BoxTree.intersects`. In `mesh/build.ts`, a window shortened by a slab uses the
  same rail sizing as a written short window. Curved frames and glass stay within
  the host thickness. On a curved host at most 2 mm thicker than the frame is deep, the sill and the board stand proud
  of the faces; reading them against their neighbours has its own allowance (`Chimneys.atTrim`). Furniture placement and trim clearance share the named room's
  lift or the highest finish under the centre. Outdoor wall fixtures move with the
  wall and report their underside above the local finish at each fixture's centre.
- `src/mesh/`: Mesh3D — slab (rooms ∪ wall outline less voids, `slab.ts`, and what of an `outdoor` surface lies over
  a room of the storey right below, `slab-outdoor.ts`, up to the faces of a wall that goes on past it; as thick as the storey's
  `level … slab`, `Level.slab`, else 200 mm ledgered `slab-default-200`), floors, columns, walls
  (body + sill + lintel per opening, meeting vertex to vertex; cut along the edge of the slab above,
  `cutUnder`, so the part under it stops at its underside; `plan-index.ts` spares it the points and edges
  that cannot matter, and `slab-cuts.ts` limits a build's work on it; `parts-budget.ts` bounds the parts of a model's furniture, counted by `t0PartCount` before any is built (card RM9.1049); `shared-cuts.ts` parts the openings that overlap along their wall, so each part is filled once (card RM9.968); `box-tree.ts` finds what stands near a box where thousands of
  things stand in one row, and `edge-points.ts` the vertex on a cap triangle's edge, within `MAX_CAP_SPLIT_WORK`, card RM9.570), demolished walls as translucent
  ghosts (`wall:<id>:demolish`), closed door leaves (a `glazed_sliding` leaf as glass in a frame,
  `door:<id>:glass`/`:frame`; under `--doors plan` a sliding, barn or pocket door's leaves stand at
  its `open`, `door-slide.ts`; a garage door that writes `lift` has its panel in sections, `door-lift.ts`,
  which also gives the path the preview moves them along, `replay/leaves.ts`), window frame and glass kept inside the cut,
  the openings' trim (`openings.ts`: a doorway's lining and casing, but at no end of a wall-high opening where its wall has no piece left or another wall crosses it, a window's reveal, exterior
  sill and interior board, each a part of the opening's node, sized off the host's thickness),
  T0 parametric furniture (`t0.ts`: parts over a box, ellipse, superellipse, rounded or profiled section,
  extruded up or sideways, or lofted through a dome's rings, each in a material slot; the twelve laneway families there, the
  living/bedroom/office batch in `t0-living.ts`, kitchen/bath/utility in `t0-utility.ts`, the
  site (planting, garden, vehicles, terrace, small standing objects) in `t0-outdoor.ts`, office
  and commercial in `t0-office.ts`, the shared part kit in `t0-kit.ts`: every catalogued family)
  and a grey box for a word outside the catalogue, stairs (`stair.ts`, `stairDetail`: tread boards
  with open risers, two stringers per flight, one slab per level landing and one tapered slab per
  winder (one riser apart, cut along the core's `winderTreads` lines, with one more riser and no
  rail at the `exit` of a stair that ends on winders), a balustrade on each edge with no
  wall past it (`openingCloses`: a window with wall under it is wall) that the plan's `rail` clause
  does not leave out (`Stair.rail`, `stair-rail-omitted-by-plan`) and that stands inside the opening of the slab
  above (`stair-rail-slab.ts`), a post at each step of a winder landing's rail (`railPosts`), a balustrade beside
  another flight, or a landing of the stair, along the treads where that one is `STAIR_DETAIL.drop` risers or more lower, from the Scene3D's
  `flights` and `landings`, which carry the core's `treadCount`; built once per climb, on the storey it climbs from, up to the storey the core has it arrive on (`Stair.climb` from the core's `stairClimbs`, read in `stair-climb.ts` and never worked out here; `stair-rise-past-storey` where it passes a storey, each tread then asking the storey it stands in);
  `stair-plinth.ts`: the plinth assumed under a foot that hangs over a lower ground, `stair:<id>:plinth`, which a view
  draws as a solid of the stair without a `foot`), a hidden roof (`roof.ts`:
  the planes the plan declares, as 150 mm slabs with fascia and verge boards, and the wall, lintel and
  post tops that follow their underside, past the end of a storey above too (`clearOf`, `overWall`); a roof the core carries onto a storey above its own,
  `Level.carried`, is that storey's too, its planes lowered by the core's `drop`, `roofsOver`, and
  a `roof polygon` that covers a whole room there alone or with others on its source storey joins the same list
  (`scene3d/polygon-carry.ts` describes the rule, and `shareWalls` there says which roofs trade height over a wall they share, on their own storey too; `scene3d/polygon-gaps.ts` ledgers the narrow gap that kept several
  from it, with an allowance of its own, and moves nothing). The core leaves it out, as it may be a canopy. The preview
  marks it `polygon` so that the assumed flat roof beside it is
  settled area by area, not by the share of the outline (`mesh/roof-beside.ts`; floor with no `room` is found once, in
  `scene3d/undrawn.ts`, and kept as `Level.undrawn`), and a wall beside an area it only laps
  goes up to the storey's height, for the flat roof there, or to the planes where they are higher (`Rooms.keep`);
  its slab and finishes stop in the middle of that roof's thickness (`mesh/proud.ts`, whose head states which part goes; its work is charged to a `RoofCuts` of its own); a
  wing's roof and the main one end at the core's valleys, `roofValleys`, read once in `scene3d/roof.ts`, which names
  their edges `valley` and `cheek`; `cheekBoards` closes the main roof's end under the wing's eaves, down to
  the top of a wall that ends lower, and closes that wall's line as far as the wing's own wall
  (`Roof.wall`). `behindBoards` has a wall that crosses such a board, or one at a dormer's side, end behind it, as deep
  as the board or as the nearest face that runs along in it. `boardsOf` finds the edges beside a wing that are too short for a board in at most three
  passes. The core carries
  each roof onto an attic as declared, the preview as joined; where the wing is not carried up too, the main
  roof's declared planes go with it, `Level.carried[].planes`). The top storey
  gets a flat slab on its wall footprint if it has no roof over it. That footprint is the walls' outer ring, filled, so
  `openAir` (`mesh/open-air.ts`, card RM9.547) first takes out the yards and gardens in it, and the walls that run along
  no roofed area; `voidsToSky` (same file, card RM9.578) then follows each `void` of the top storey down through the
  storeys below, reading each with `openAir` on an allowance of its own, and takes out what ends on a face open to the
  sky for certain (a yard `openAir` opens there, or an `outdoor` surface outside that storey's outline); a stair that
  climbs, a room and whatever that storey's roof would cover are indoors, and what ends on nothing drawn keeps the roof
  (`roof-over-void-not-told-open`). It is asked only where no roof is over the top storey, and of the storeys as the plan
  writes them, a garden's walls in their outline (RM9.557 lays the slab without those). A plan with nothing open keeps the footprint as it is, corner for corner, but for a closed ring of
  walls inside the house, whose own ring in `Level.footprint` is left out (`outlineOf`, card RM9.574). The
  `roof-default-footprint` row says which (`WHOLE_ROOF`, `OPENED_ROOF`), and the drawings read
  both. Past its `SlabCuts` the whole footprint stays (`roof-open-to-sky-unresolved`). `flatRoofPlan` holds the rule
  for a storey with planes of its own over a part of it (card RM9.574). It asks, as before, what share of the walls'
  whole outline the roofs cover. Under half, `defaultRoof` keeps the slab on that outline less what `openAir` finds
  open, outside the planes and above walls that retain storey height; the `roof-open-to-sky` and `roof-over-no-room`
  rows are said as with no roof written. It subtracts the bands of those walls from what of each plane stays under
  the slab's top (`pastSlab`, `mesh/roof-beside.ts`) before cutting the footprint, so a porch lapping just the wall
  leaves the slab intact; where a plane of the storey's own comes up through that top no band is left
  (`roof-default-bands-unresolved` past the allowance: the bands stay). At half or more,
  `besidePlanes` (`mesh/roof-beside.ts`, card RM9.471) still gives each
  room covered less than half (`ROOF_COVERS`) that slab outside the roofs, a terrace drawn as a `room` included. A
  room covered half or more gets none: `roof-room-part-open` gives what of it is left open, and `roof-default-rooms`
  names the three kinds of room.
  `besideOpen` lays it on the stretches of wall along those rooms, never on a wall that just ends there. Where the
  share is under half of the whole outline but not of the outline less what is open (a large walled garden),
  `besidePlanes` is asked for every room not covered whole, so the house keeps what it had. In all three the slab's
  height is read without the walls out in the open (`FlatRoofPlan.out`). Under a roof
  carried up from below the outline stays whole and every band stays. Past its
  `SlabCuts`, or where a cut does not resolve, `roof-beside-rooms-unresolved` says so (for the footprint as a whole, `roof-cover-unresolved`). `openFloor` then records the floor beside those
  rooms that no roof, slab or `room` has (`roof-beside-gap-open`), on an allowance of its own. Elsewhere rooms, walls following the slope and walls with a written height get no assumed slab
  under a plane. The slab lies at the storey height, or at the tallest wall where every wall but a chimney is lower
  (`assumedHeight`, `flat-roof.ts`). For a flat roof the plan writes, `flatHeight` decides. One with a written
  height (`Roof.top`, `roof … eaves <mm>` with no pitch, card RM9.464) has its top there; `gapUnder` ledgers the walls and posts that end below it
  (`roof-flat-gap`), and one that lies in a storey above has a `roof-over-storey-above-not-read` row. Without a written top,
  a single closed wall sets the height (`Roof.wall`). Listed walls (`Roof.walls`) and `roof polygon`
  share the outline calculation. The adapter reads `hostWallId` or `hostWallIds` from the core's public
  `describe()`, `depends`. The outline calculation chooses the storey height when a
  column (more than 1 cm² of it), or a wall without a `height` of its own, stands under its outline. Otherwise it
  takes the height that the greatest length of wall inside the outline has, measured along each wall's own line
  (`Wall.line`, `lengthInside`), never on its owned region, whose corners go to the wall written first. Lengths
  within 1 mm of each other are a tie, and the lower height is taken. An outline drawn within a wall's thickness
  has the wall. A wall counts when more of it lies inside than the storey's thickest wall is thick (and 1 mm for
  rounding), or all of it: less is a neighbour that ends in a shared corner.
  A chimney never counts; without any wall it is the storey height. `roof-flat-height` ledgers the choice.
  `layFlat` ledgers a taller wall going through (`wall-through-roof`) and cuts the slab before the prisms are made:
  a closed chimney opens it, any other wall is cut out along its faces, and over a wall that ends within the
  slab's thickness only the part above it is laid. An opening of that wall that is open across the whole
  thickness keeps the slab. These scans and cuts have an allowance of their own (`Chimneys.flat`), charged for
  every corner, those of holes too; past it the height is the storey's and the slab stays uncut
  (`roof-walls-unresolved`). It also stays uncut, with the same row, where a cut does not resolve: `cutUnder`
  takes two crossings for each edge of the walls, which a comb-shaped outline over one long wall exceeds.
  `roof-flat-sliver` records the offcuts left out.
  The ledger records omitted offcuts of 1 cm² or less or narrower than 1 mm (`roof-default-sliver`)
  and failed cuts (`roof-default-cut-unresolved`). A section or elevation names a room whose
  coverage it cannot resolve in `section-room-roof-cut-unresolved`.
  When an outline could hide a carried roof, the adapter asks for the core's headroom facts.
  A room marked `roof-outline` keeps its wall pieces (including the outer half of a gable)
  and posts at their usual height. For a straight partition, the two faces are a wall
  thickness apart, even beside a door. Join the room edges along each side before
  testing the span, allowing for end caps. Rooms may meet within the wall or end
  at its faces. Wherever one side is outlined, it owns the full thickness. A
  change to open rooms on both sides cuts across the wall at the change, regardless
  of room order, wall direction or triangulation.
  A wall crossing the boundary or wrapping both rooms still splits at the room edge.
  Its outer half follows the nearer floor edge. A sheltered piece follows a local
  plane only where that plane reaches it. A canopy over a wall alone settles no room.
  A mixed storey keeps these floor ids on the carry as `outlinedRooms`. A lower outline
  can leave a top room exposed even when the carried roof spans most of the storey.
  The assumed flat slab covers that room first. Below half coverage it also covers
  the remaining footprint outside the planes and above standing walls, even over
  other rooms. At or above half it adds only exposed wall caps. Sections
  count the actual slab and only planes applicable to each room. Without a measured
  room, or if any touched room lacks a measurement or an explicit `roof-outline`
  verdict, the preview retains the previous fallback for that carry.
  On a declared ground (`site-ground.ts`): which surfaces, fence stretches, posts and furniture of a storey
  at the ground stand on it, by kind, storey and place; what is dug below it (`Mesh3D.ground`, the hole in
  the viewer's plane); and the gap under a slab, which the elevations read too (`hanging`).
  A wall that runs round no room (`scene3d/free-walls.ts`, the one test for it) goes to that ground whole, with its
  openings and what hangs on it, or keeps its top on what it carries (`loadsOver`), and is left out of the slab's
  outline (`wall-on-ground.ts`; `Level.house`, read through `slabOutline`, since a terrain the mesh cannot build leaves
  the slab whole: `Mesh3D.wholeSlabs`).
  `laidOut` (`mesh/build.ts`) lays every wall before anything is built, with its `height` over the storey's floor as
  every other height there; what fills a joint in the house's wall is moved into that wall. A lawn
  and the other surfaces that are ground themselves stop at the walls of their storey's rooms (`over-rooms.ts`).
  On a terrain (`terrain.ts`): the surfaces cut along the triangles, the bare ground less the building and the
  surfaces, each node's pieces joined into one shell (`drape`) so no line shows along a fold; every cut is
  charged to a `SlabCuts` of its own first, and so is what each fence asks of the triangles (`fenceReads`).
  `TerrainField` files the triangles in square cells of the plan. `caps.ts` triangulates a piece whose rings touch
  in a point, which `prism` refuses. What is missing is told by `meshWarnings` (`W3D_TERRAIN_INCOMPLETE`), after
  the mesh is built. `section/draw.ts` builds the plan without the terrain.
  Entrance steps (`mesh/steps.ts`): `settleSteps` decides first, against `MAX_STEP_TREADS`, which flights are built
  with their height; every other becomes part of its flat surface there, so no later stage sees it. A surface with
  steps that are built stays at the floor (`staysAtFloor`). `mesh/steps-place.ts` finds what of a landing and its
  treads is over a building, where they are thin, and opens the surfaces that lie over steps on a flat ground or at a
  floor (`MAX_OPENING_WORK`); `layTerrain` opens those on its triangles.
  The site (`outdoor.ts`:
  each `outdoor` surface a 50 mm slab at its storey's floor level, coloured from the core's theme;
  each `fence` its style's posts, rails and pickets; a balcony's railing on each side the core
  rails, `balconyRailPieces`, its posts on the core's post ticks; the same railing on each edge a
  `void … rail` rails, on the hole's side as the core draws it, from the Scene3D's `voidRails`,
  `voidRailPieces`; every default ledgered); `earcut`
  (ISC) for caps.
  A chimney cut needs an authored height, no openings and no room enclosed. One that stands free has one owned wall
  footprint with one inner loop; one on the house is open where the house owns its side (`houseStack`, below).
  Exterior walls and rings enclosing a roof are excluded.
  On the same cells that give `wall-through-roof`, `roofField` measures the least and greatest
  underside of each roof, including overlapping roofs. The wall must clear the greatest height
  plus the vertical build-up. A partial penetration or an exterior ring inside the shell
  stays closed (`roof-chimney-closed`). In a row of flues, `sharedStack` follows each missing
  side back to the stack that owns it. A flue that depends on a neighbour stays closed.
  The room check reaches the centreline of the shared side. The building shell cannot
  supply that side to a row of flues.
  `houseStack` finds a flue built on the house, which owns the sides they share: the two ends of the flue's piece lie on
  one line of house wall, of one wall or two, or on the two faces of an inner corner. Each leg goes on to half the
  flue's thickness past that wall's centreline, or as far as its own brick shows on the other side. The Scene3D holds the
  line drawn (`Wall.line`) only on a storey with a flat roof over a wall list or polygon, so the outline goes by the brick. A
  ring more than 1,200 mm wide (`HOUSE_STACK_MAX_UM`, across the shorter side of its outside) is an annexe: a wall like
  any other, with `no_chimney` in its `wall-through-roof` or `roof-flat-height` row. A house opening counts as one into
  the flue where its cut reaches between the two legs, measured along the face. What is found is kept for each
  allowance (`knownOf`), so a row of flues pays for each once. `unroofed` (`section/draw.ts`)
  asks it for that outline, so that the opening is no floor without a roof. `openRoofs` and
  `layFlat` leave out the `wall-through-roof` row of one whose every roof is open.
  An independent stack can reach the next storey's own roof through a floor void.
  `ThroughVoid` checks that the openings contain the entire outside section and that
  the built slab clears it. The opening names the wall's storey and the roof's storey.
  Once every storey has been measured, `openRoofs` rebuilds each pierced roof on its own
  storey, cutting the slab and boards along the wall's outer face (`roof-opened-for-chimney`).
  The preview omits flashing, fire clearance and the interior lining (`roof-lining-not-shown`),
  which only a section draws.
  A wall dormer (`RRoof.dormers`) is one more plane of its roof, after the others (`RoofPlane.dormer`), and the core's
  `dormeredSurfaces` notches the main plane under it. Its two sides are cheeks like a wing's, and `roofField` never
  spans one solid across a side, where the roof has two heights. `scene3d/dormers.ts` counts what the dormers of a
  building add before any of it is done, and decides for each roof as a whole: past `MAX_DORMER_WORK` the roof is as
  declared (`roof-dormer-not-drawn`), so the mesh, the sections and the roof plan read the same planes.
  Where a dormer rises through the floor above, the core carries the roof up with it (`carriedRoofs`, RM9.463), and the
  attic's walls end under the dormer between its sides and under the main roof beside it, from those same planes.
  `RoofCuts` filters by plan extent and passes all nearby outlines together to `cutUnder` once
  per slab or board. It keeps narrow offcuts. Each mesh allows eight million units for scans,
  room and neighbour checks and squared local edge counts. A refused charge spends nothing.
  A split allows two crossings per nearby flue edge, enough to enter and leave a convex part.
  If a cut exceeds the allowance or fails the polygon checks, the complete original roof
  stays in place and the ledger records `roof-chimney-cut-unresolved` for each affected ring.
  A family whose symbol draws its own seats (`seated`, `t0-kit.ts`: a dining, meeting, patio or picnic table,
  a workstation, a reception desk, a bar counter, a vanity, a piano) is built on the top and the seats the core's
  `symbolSeating` gives, so no chair band or seat count is written here; a core without it leaves a grey box,
  ledgered (`furniture-seats-not-read`).
  An island with a `seating` clause (`island.ts`) is raised from the outlines and the stool middles `describe()` gives
  (`Furniture.seating`, read by `seatedIslands` in `adaptPlan`), at any angle; the trim and the walk read the worktop
  and the square under each stool (`standsOn`), not one box round them.
  A piece with an outline of its own carries it (`Furniture.outline`), is a block of it, and has its floor read at a point
  on the piece (`spotOf`, `outline.ts`), since the middle of its box may lie off it. A worktop that turns a corner also
  carries its back line (`Furniture.back`, read from `describe()` by `bentWorktops` in `adaptPlan`) and is built from that
  (`bent-counter.ts`): one cabinet run a segment, adjoining ones meeting on the slant across the corner (card RM9.1130).
  A tall cabinet with a `sections` block (`Furniture.sections`, the core's `RFurniture.sections` in µm) is built as
  that list from the floor up (`sectionedCabinetShells`, `t0.ts`; fronts and limits in `sectionedCabinet`,
  `t0-utility.ts`): one case of the written height, in place of the family's default. Its assumed details have ledger
  rows of their own, by the piece's id (card RM9.958).
  A wall-hung family hangs at a ledgered mount (`T0_MOUNT_MM`; a television by its top,
  `T0_HUNG_FROM_TOP`); a piece taller than its storey's walls (a tree) is built at its default
  height and ledgered (`furniture-above-walls`, `furniture-hung-above-walls`; `mesh/furniture-fit.ts` finds a piece through a pitched roof, `furniture-through-roof`, or over the wall it hangs on, `furniture-hung-above-its-wall`); a handed one
  (`T0_HANDED`: L-sofa, chaise, grand piano, reception desk; a bicycle or a motorcycle laid along
  its width, `handedAt`) is built reflected when the core's Plan JSON says the plan reflects it
  (`Furniture.mirror`, read by `adaptPlan` through `planToJson`).
- `src/mesh/solids.ts` (card DS13): the vertical prisms the mesh is built of, kept beside each shell by
  `collectMesh` (`build.ts`; the Mesh3D is `buildMesh`'s, byte for byte) for a section to read; a
  shell not kept (furniture's, a sloped roof's) is counted in `leftOut`. A stair is kept as the closed
  solids a section draws it as (`stairParts`, card DS15), each over a `Foot`, not as its shells. Under a
  sloped roof everything that follows it stops at one height a roof (`roofStops`), resolved once the
  storey's nodes are all in; a wall under several roofs is split at their edges (`split`), and one that
  cannot be cut stops at the lowest of them. That is what a view draws where it cannot draw the roofs. `sloped`
  (card RM9.452) is the same mesh with the roofs: their planes less the openings cut in them, and the walls and
  posts up to them, in convex pieces under a sloping top (`Solid.head`; `sloped-pieces.ts`). `detailed` (card RM9.453)
  adds what is built round them: the boards at a dormer's sides, a slab's sloping edge and roof windows, each handed
  over by what builds its shells (`DrawnAs`, `SolidSink.drawn`).
- `src/section/`: one axis-aligned section or elevation (card DS13;
  `docs/plans/drawing-set/design/section.md`). `envelope.ts`: between two neighbouring
  heights the view is one plan problem, the nearest face or the cut solid along each sight line;
  `foot.ts` and `sloped.ts`: the same where a solid's foot slopes (card DS15, § 9) or its top (card RM9.452);
  `hidden.ts` checks full stair coverage against stationary faces after geometry checks, keeping
  the same snap marks. `sloped.ts` keeps the original plan available and caps alternative work
  at its price. When reuse pays for itself in a split stair band, it solves the still stretches
  outside the moving corners' range once. The count pays for this and for reading the saved cells.
  `lines.ts`: a line where two cells differ; `view.ts`: `sectionView`, with what it leaves out (a
  stair whose parts break `Foot`'s conditions, two roofs that cross, furniture) and the stair waist and
  roof thickness it assumes in its ledger, and `withRoofs` and `withDetails`, the plan with its pitched roofs and with
  what is round them. The sheet and the visibility checks for stairs, plinths and pitched roofs
  share the excavated intervals below ground. The top level reads the cropped building lines.
  `adaptForDrawing` records passage spans during the wall-height walk. An omitted passage
  head defaults to the nominal wall height before any gable extension. The existing storey
  index matches these to resolved openings without spending any of the visibility allowance.
  Sections also keep the joined outlines of standing walls. The span of the building includes
  the extrema on those arcs between chord vertices. Only the reported overruns round to whole mm.
  `lining.ts`: the declared lining where a section cuts it, read from the core's `ceiling` patches
  and never from the mesh, with what opens it (card RM9.315); `draw.ts`: `drawView`, from source to
  SVG or a named refusal: the side or the mark, the count limit (`viewLooks`, before any band is worked
  out; over it the view is counted without what is round the roofs; over it both ways, `near.ts` works them out in the same order, and only then is the view without its roofs counted, band by band and by `near.ts`: six counts at most. `near.ts` draws the cells of `sloped.ts` with hidden stairs left out, only where a band differs from the last and over faces that can show, each step charged before it is taken), the crop at the ground, and the notes a reader is told. `test/section-oracle.ts` checks the
  cells with rays through the mesh's triangles, and through closed stairs of its own built from the
  Scene3D's flights, and shares no code with them.
- `src/roofplan/`: what is seen from above of the roofs a plan declares (card DS23;
  `docs/plans/drawing-set/design/roof-plan.md`). `geometry.ts`: a plane's height over
  the plan, where a point stands against a ring, the stretches of a segment inside it; `plan.ts`:
  `roofPlan`, each plane's edges less what a higher surface of another roof (or a wall's own top)
  hides, the kind of each line, one downhill arrow and the pitch per plane, the levels (the eaves at
  the plane's declared `datum` line), the outer wall face under a roof or not, and the count
  (`roofPlanLooks`, the geometry subtotal). The 2,000,000-look view limit covers geometry
  and label placement. Each search reserves frame, ink, surface and ring tests before scanning.
  A second layout spends what remains after the first pass even though it replaces the first pass's ledger.
  For wall tops the view reads the flat-ground mesh on demand. `collectMesh` supplies the
  built slabs and their voids. The mesh ledger identifies full and partial wall stops and which
  roofs opened for a chimney. The roof and its panes use the stack's outside contour, including
  the side a house wall closes. The masonry keeps its own outline and height on each side of a stop.
  A through cut leaves the jambs and any sill. A door starting upstairs leaves its lower wall intact.
  The view clips the original edges against slabs and taller walls, then combines those intervals
  with roof coverage before locating a level on a remaining stretch. At an exterior passage the
  inner face still has to meet the roof. The roof outline at the outer face alone decides
  whether to dash the passage line.
  A separate `RoofCuts` allowance of 8,000,000 steps pays for the view's indexing, wall cuts,
  slab and wall edge comparisons and eave endpoint tests. The mesh retains its own limits.
  A wall difference that cannot be resolved keeps the wall whole and records
  `roof-plan-wall-cut-unresolved`. Exhausting the allowance returns `E3D_VIEW_TOO_LARGE`.
  A rise into an `edges` plane counts as a valley only beyond what micrometre rounding of its
  ring and of the join explains. An apparent rise reserves a further ring scan.
  A `valley` edge is two roofs' own, never that error; roofs that share one leave no meeting, and a `cheek`
  draws nothing, for the wing's eaves are the line there.
  Stroke ownership at equal height follows source order. At a common eave the rise on the shared
  side decides visibility. Planes within 1 µm of each other over all they share both stay visible. Clip from the unrounded front
  before placing the arrow on the grid. For equal arrow fronts prefer the lower midpoint, then smaller y, then smaller x.
  Where an exterior wall top replaces the facade, check coverage up to its inner face.
  Pitch uses the engine's approximate `Math.atan` only for the printed tenth of a degree. Of 79
  visible faces on the 28 pinned sheets, the nearest to a rounding boundary is mono-canopy
  (9.9999825493°, 0.0499825493° above 9.95°). This margin is specific to those drawings.
  A level join is a ridge. For runs of at least 1 mm a difference of up to 1 mm between
  ends also counts as level (`LEVEL_STEP_UM`, the last digit printed). Mark the higher end's
  level. A sloping return shorter than that step stays a hip, as on the veranda.
  A pane reserves box tests against the host plane's candidates. Only surfaces meeting the pane's
  box count towards edge clipping and the interior search for exposed glass. A sweep along the longer
  axis charges active box comparisons first. Each window edge pays for its two heights, each host edge
  and each possible earlier visible piece from touching boxes. The roof keeps shared strokes, then
  the first window keeps the common stretch, allowing for independent corner rounding on oblique lines.
  Test the label centre, arrow shaft and both barbs against exposed glass. Report an arrow conflict.
  Visible stretches use the solid `edge` pen on the `roof` layer and keep labels clear. A fully hidden
  outline gets one `roof-plan-window-hidden` row with its id and host, with no sheet text.
  `test/roof-plan-oracle.ts` checks the visible ridges, hips and window outlines independently from the
  core's own surfaces and shares no code with it. `draw.ts`: `drawRoofPlan` (`drawView`'s `roof-plan`), the
  data on a sheet: pens by line kind, arrows and pitches where space permits, the levels, the north point, the
  sentences and ledger rows, words tried beside the stretch or arrow they label until one place is clear
  (else a `roof-plan-text-omitted` row), and `E3D_NO_ROOF`. Labels prefer all four corners on their own
  visible plane, then the centre on it, then blank paper clear of roof planes, outline-only roofs
  and solid wall tops.
  `test/roof-plan-drawing.test.ts` reads the sheet back against the data.
- `src/drawing/`: the sheet, with nothing of a section in it (DS15 and DS23 draw on it too). `style.ts`:
  pens by what a line is, text sizes and widths; `svg.ts`: marks in millimetres to SVG, one number
  formatter, one escape; `sheet.ts`: a scale and a paper off the core's tables; `annotate.ts`: ground
  line, level marks, storey heights, axes, and the title block every drawing shares (title, the fixed words,
  notes: `titleRows`, `placeRows`); `plan-sheet.ts`: a drawing seen from above, its band and north column. `test/drawing-oracle.ts` reads
  the SVG back for `drawing.test.ts`.
- `src/materials.ts`: the material slots and the ONE palette the GLB writer and the viewer both
  read (a T0 piece stays one node; one primitive or mesh per slot), the building's kind colours
  (`KIND_PALETTE`) and the floor finishes (`FINISH_PALETTE`; a room's from its authored `floor`
  word, `FLOOR_WORD_FINISH`, else from its `uses`, `floorFinish`, ledgered `floor-finish-default`), the site's (`GROUND_TINT`, `GROUND_SPLITS`,
  `FENCE_PALETTE`) and the viewer's ground plane (`GROUND_PLANE`: drawn by `mount.ts` only, never a node).
- `src/replay/`: the replay (M1a) — `timeline.ts` (the event table and `stateAt(t)`, pure; several
  storeys rise exploded and settle to their real heights by the end),
  `payload.ts` (what a replay carries, browser-safe), `mount.ts` (browser: three.js,
  `mountReplay(canvas, payload)` → `seek`/`frameHash`; with `interactive: true` the free camera,
  three.js's `OrbitControls`, → `view`), `wall-lines.ts` (the walls' and columns' outlines, worked
  out across each storey so a seam between two flat pieces draws no line, and their faces without
  the ones two pieces share, level tops and tops that slope under a roof plane alike: inside one node always, between nodes once the nodes meeting there are
  all up, so every frame of the rise is closed; pure, browser-safe), `floor-lines.ts` (the floors' and
  site surfaces' outlines, without the seam where two of one finish meet at one height, drawn until
  both stand; their shared sides are left out by `wallFaces` too; every other node keeps three.js's `EdgesGeometry`),
  `ground-depth.ts` (which site surfaces and slabs others lie over, and how far back each is drawn; pure), `camera.ts`
  (the end camera and the stops, and the free camera's presets and limits, `presetCamera`, all pure), `view-dom.ts` (the presets', Reset's and
  the storeys' buttons, and the Roof button, `viewToolbar`; the roofs travel as the payload's `roofs`,
  apart from `nodes`, so no frame or camera reads them until they are shown), `viewer.ts` (the HTML's host:
  `__seek`/`__frameHash`), `viewer-bundle.ts` (`viewer.ts` plus three.js as one script), `html.ts`
  (one offline file), `video.ts` (Playwright's Chromium on SwiftShader + ffmpeg; `supersample`, off
  by default, anti-aliases the generated posters and videos: each frame is the mean of k × k
  sub-pixel renders).
- `src/glb/write.ts`: the GLB (M1b), written with glTF-Transform from the same Mesh3D: a
  `level:L<n>` node per storey, under it one node per Mesh3D node named `<kind>:<id>[:<part>]`
  (`nameOf` writes the id's `:`, `/`, `%` and spaces percent-encoded; `extras.archlang.id` has it as it is), its facts in `extras.archlang`; deterministic bytes.
- `src/check/verify.ts`: V-SCH-01, V-GEO-02, V-GLTF-01 (Khronos glTF-Validator, 0 errors and 0
  warnings) and V-GLTF-02 (the GLB's nodes are the Mesh3D's, named per plan §3.6, and stand as written).
  For a GLB alone, `checkGlbFile` reads the solids back (`src/check/glb-file.ts`: its own bounded reader, `GLB_LIMITS`)
  and lists what it did not run. `src/glb/notes.ts`: the ledger rows for what a GLB drops of its Scene3D.
- A host page's calls (card RM9.14) are the README's "In a page": `mountReplay`'s `onContextLost` /
  `onContextRestored` and `handle.contextLost` (the mount holds the frame while the context is away and
  draws again on its return; `e2e/host-hooks.e2e.ts`), `view.showStoreys`, `view.restore` / `view.state`
  for a camera the host names, and the 2D canvas's own `toDataURL`. The WebGL context and `renderStill`
  (`video.ts`, the asset scripts' own) are not exported. A door or a window that "does not show" is
  looked for layer by layer (card RM9.225; the README's steps, `test/opening-layers.ts`,
  `e2e/opening-visible.e2e.ts`: what a part adds to the frame at a fixed camera).
- `src/browser.ts` (`./browser`): `replayPayload` + `mountReplay` + `PREVIEW_LABEL` and
  `PREVIEW_LIMITS` (the PS-D12 line and the limits line, `payload.ts`) for a page
  that shows the replay (the playground's 3D preview tab, card A5); it bundles three.js, so it is
  not `.`.
- `src/glb.ts` (`./glb`): `writeGlb` and its naming for a page with no Node; glTF-Transform rides
  only this entry and `./node`, never `.` or `./browser` (`test/browser-safety.test.ts`).
- `src/node.ts`: the Node `World` and the Node-only builders (replay, GLB, checks), kept out of the
  browser entry. The World is `src/world.ts`: an `import` is read only from under the working
  directory or the plan's own directory, only `.arch`, only up to 1 MiB, a copy of the core CLI's
  held in lockstep by the repository's `test/workspace-seams.test.ts`. With a core older than 1.58
  the refusal reads as `E_IMPORT_NOT_FOUND`; the file is still never read.

The command (from the repository root):

```sh
npm -w packages/archlang-3d run archlang3d -- view examples/laneway-house.arch --replay -o laneway.html --video laneway.mp4 --json
```

`archlang3d build plan.arch -o plan.glb --json` writes the checked GLB (exit 2 and nothing written
when a check fails); `check <plan.arch|model.glb>`, `manifest --json`, `schema scene3d` and `doctor`
complete the CLI (exit codes 0 ok · 1 IO/environment · 2 refused or failed · 3 usage).

`view` writes a single offline HTML file (the plan draws itself in its authoring order, the core's own
drawing fades in, then the walls rise) and, with `--video`, a 15 s 1080p30 MP4; `--json` reports the
frame count and the key frames' pixel hashes. Needs Chromium through Playwright and `ffmpeg`.

Licences: every runtime dependency, transitively, is source-checked in `licences.json` (an allow
list at exact versions, and a deny list starting with `straight-skeleton@3`); `test/licences.test.ts`
enforces it and `THIRD_PARTY_NOTICES` is generated from it (`npm -w packages/archlang-3d run notices`).

The build: `npm -w packages/archlang-3d run build` (`tsup.config.ts`; root `npm run build` first, the
declarations read the core's) writes `dist/`, and `prepack` runs it. The repository itself never reads
`dist/`: tests import `src/`, `npm run archlang3d` runs under tsx and the playground aliases the
package to `src/` (`playground/vite.config.js`, `playground/tsconfig.json`). `dist/viewer.iife.js` is
the replay's script, bundled once at build time, so a consumer needs no esbuild;
`npm -w packages/archlang-3d run prove:pack -- --dir <empty dir>` installs the real tarball into an
empty project with a core from npm and uses it from outside (`release.yml` runs it before publishing).

`ARCHLANG_3D_VERSION` is read from `package.json` and stamped into every GLB and Scene3D. The GLB pin
(`test/pins.ts`) is taken with a fixed generator, so a version bump leaves it alone. The public
surfaces' assets are not: `scripts/gen-3d-assets.ts` (root `npm run gen:3d-assets`) writes each listed
plan's poster (`renderStill`, the canvas alone at `__seek(1)`; a storeyed plan whose stair is the
point shows storey 1 alone and adds the assembled frame as `poster-full`), replay MP4 (only for a
plan whose row says `video: true`), GLB and plan PNG (the core's own drawing of that storey through
its PNG path, `renderPng`, the bytes `arch preview` writes) into `docs-site/public/3d/` with a
`manifest.json`, and `e2e/assets.e2e.ts` fails until they are regenerated after a changed plan, a
moved poster frame, a changed GLB content or plan PNG pixels, and on a file there that the manifest
does not list. Another repository runs it from a checkout of this one:
`npm run gen:3d-assets -- --out <dir> --plan <name>=<path.arch>`.

Assets change only when what they show changes. A version bump of the core or of this package
rewrites nothing and fails nothing (the manifest records, per file, the versions that wrote it, and
the check prints an older one as a note). A poster is rewritten when its re-rendered frame hash
moves; a GLB when its content hash moves (the Mesh3D written with a fixed `asset.generator`, so the
version it names is not content); a plan PNG when its decoded pixels' hash moves; an MP4 is
re-encoded only when its plan's source or imports change,
or when `--videos` asks for every one (after a change to the replay or the geometry that the poster
and GLB already show). A file a plan no longer has is deleted, so a regenerated directory holds only
what the manifest lists.

Tests: `test/*.test.ts` run in the core's `npm test`; heavy tests go in `e2e/*.e2e.ts` and run with
`npm run check:3d` at the repository root. The plan and its cards: `docs/plans/archlang-3d/`,
`docs/plans/preview-and-remodel/`.
