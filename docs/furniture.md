# Furniture & Fixtures

`furniture` places a piece of furniture or a built-in fixture into a plan. Every
catalogued kind draws a **real plan symbol** — a WC with a cistern and a seat, a bed
with a headboard and pillows, a wardrobe with its hanging rail and hangers — in the same drawing
vocabulary as the door arcs and window panes. Anything ArchLang doesn't know still
renders as a **labelled rectangle**, which is the escape hatch for a piece the
catalogue has no word for. The label is drawn only inside the rectangle: upright when it fits,
turned along a tall piece when only that fits, and otherwise not drawn at all (`describe` still
lists it).

Where you put it matters to the [soundness checks](analysis.md): the linter knows a WC
should have its back to a wall, that a bath needs a wet fixture, and that a door leaf
should not sweep across a basin.

This page covers the placement modes, the symbol catalogue, how a symbol is oriented
and sized, the importable fixture library, and the lint rules that key off furniture.
The one-line grammar lives in the
[language reference](language-reference.md#furniture).

## Three placement modes

A piece is positioned **absolutely** by its top-left corner, **snapped against a
wall** so its back sits on the wall face, or **anchored inside a room**'s box. The two
non-absolute modes derive the piece's rotation for you. For rectangular placements, the depth of
a `clear` zone can be followed by `allow <kind>` on the same line. Every zone but `clear front`
accepts `within <mm>` after the kind.

| Mode | Grammar | You give | ArchLang derives |
|------|---------|----------|------------------|
| **Absolute** | `furniture <kind> at (x,y) [size <w>x<h>] [rotate <degrees>] [in <room>]` | corner, footprint (optional for a kind that has one), optional quarter-turn | nothing — what you write is what's drawn, plus the **footprint**, turned by `rotate`, if the kind has one and you omit `size` |
| **Against wall** | `furniture <kind> against wall <ref> [segment <n>] [offset <mm>] [side left\|right] [size <along>x<depth>] [in <room>]` | which wall, how far along, optionally a depth | the position **and** the rotation, from the wall — plus the **footprint**, if the kind has one and you omit `size` |
| **In a room** | `furniture <kind> in <room> centered\|anchor <a> [flush] [inset <mm>] [size <w>x<h>] [rotate …]` | which room, which corner/edge, footprint (optional for a kind that has one) | the position from the room's box (or, with `flush`, from the backing wall's face), and — for a kind whose facing means something — the rotation from the wall the anchor names; with `size` omitted, the **footprint**, laid along that wall |
| **Against a room edge** | `furniture <kind> against <room>.<edge> [offset <mm>] [size <along>x<depth>]` | which room edge, how far along | the position and the rotation, from the wall standing on that edge (a derived wall too) or the edge line |

```arch static
# Absolute: a bed by its top-left corner, 2000 mm across and 1500 mm down, turned three
# quarter-turns (`rotate 270`) so its head is on the left wall.
furniture bed at (4250,300) size 2000x1500 rotate 270 in r_bed

# Against a wall: a 600-mm-deep counter run 1800 mm long, snapped to the north wall,
# its centre 1800 mm along the wall from the wall's start, on the interior (room) side.
furniture counter against wall north offset 1800 side left size 1800x600 in r_kitchen

# Against a wall with NO size: the catalogued footprint is used (a fridge is 600 along
# the wall by 650 deep), so the only numbers left are the ones this plan chooses.
furniture fridge against wall w_west offset 400 in r_kitchen

# In a room: a WC on the bathroom's south edge — `rotate 180` (cistern to that wall) is
# derived, and `flush` puts its back on that wall's inner face (no thickness to work out).
furniture wc in r_bath anchor bottom flush size 400x700
```

- **`rotate`** turns the symbol about its centre by any multiple of 90 degrees.
  Angles wrap at 360, so `rotate -90` gives 270 and `rotate 450` gives 90. Other angles
  raise [`E_FURN_ROTATE`](error-codes.md#e_furn_rotate). A written
  `size` is the drawn box as written, across then down; a catalogued footprint (no `size`)
  turns with the symbol. It is exact integer geometry, so the output stays byte-stable.
- **`against wall <ref>`** snaps the piece's back onto a wall named by `id` or kind.
  - `segment <n>` selects which leg of a multi-point wall (0-based) to sit against.
  - `offset <mm>` puts the piece's centre that far along the segment from its start (the
    segment's midpoint when omitted).
  - `side left|right` picks which face of the wall to sit on, and is the reverse of what
    the words suggest. On a wall drawn left to right on the page, `side left` puts the
    piece **below** the wall and `side right` **above** it; on one drawn top to bottom,
    `side left` is the page's left and `side right` its right. Facing along the wall
    from its first point to its next, `side left` is on your right: the side a door's
    `swing in` opens to and `retaining right` marks. On a closed wall whose points run
    clockwise on the page, `side left` is inside. When you give `in <room>` and no
    `side`, the room picks the face for you.
  - `size` may be **omitted** for any kind with a catalogued footprint (the "Footprint"
    column below) — it is read as `along × depth`, along the wall and into the room.
    A kind with no footprint and no `size` is [`E_FURN_SIZE`](error-codes.md), under
    every placement.
  - The rotation is **derived from the wall**, so combining `against` with an
    explicit `rotate` is an error ([`E_FURN_AGAINST`](error-codes.md)).
- **`size` may be omitted under `at` and `in <room>` too**, for a kind with a catalogued
  footprint; the plan `w × h` it stands for is the footprint at the piece's quarter-turn.
  - `at (x,y)` draws it with the back north at `rotate 0` (`along` across, `depth` down: a WC
    is 400 × 700), its two sides swapped under `rotate 90` or `270` (700 × 400).
  - `in <room> anchor <edge>` lays it along the wall it backs onto: when exactly one edge
    the anchor names has a wall behind it, and the kind's facing means something, the back
    goes on that edge and the rotation is derived from it, so `furniture wc in bath anchor
    right` is a 700 × 400 WC at `rotate 90`, the same piece as writing `size 700x400`.
    Otherwise (no walled edge, a corner walled on both edges, a written `rotate` or
    `facing`, or a kind whose facing means nothing, such as a `sofa_l` or a `hedge`) it
    takes the footprint at `rotate 0`, turned by any `rotate`, and the derivation below
    reads it as it reads a written size. `spec.llm.md` lists the two
    groups of kinds.
  - `facing <id>` is settled after the piece is placed, so it reads the footprint at
    `rotate 0`; a turn that would put the piece's back on the wrong side of its footprint is
    [`E_FACING_TRANSPOSED`](error-codes.md), which names the `size` to write.
  - Under a `grid` the footprint snaps as a written size does, with
    [`W_GRID_SNAPPED`](error-codes.md) when that moves it (under `against` too); a side that
    snaps to nothing is [`E_FURN_SIZE`](error-codes.md) under `at` and `in`, and under `against`
    a `W_GRID_SNAPPED` that names the side (a written size that snaps to nothing is
    `E_FURN_SIZE` under every placement).
- **`in <room>`** records the owning room (by `id`). A trailing `in <room>` doesn't
  move the piece — it lets the linter check the piece is actually inside that room and
  lets `against` infer the interior side. A non-existent id is
  [`E_FURN_ROOM`](error-codes.md). The leading form (`in <room> centered\|anchor …`)
  both positions and owns the piece.
- **`flush` measures the inset from the wall FACE.** A room's rectangle runs along wall
  **centerlines**, so `anchor bottom` alone leaves the piece's back half a wall thickness
  inside the solid — which is why you would otherwise write `inset 100` for a 200-mm wall
  you never named ([`W_FURNITURE_WALL_COLLISION`](error-codes.md) if you forget). `flush`
  re-bases `inset` (default still `0`) onto the **inner face** of the wall behind each
  anchored edge — centerline + thickness / 2, toward the room — so `anchor bottom flush`
  lands on the plaster and `anchor bottom flush inset 50` sits 50 mm off it. It applies
  per edge and independently (a corner anchor can be flush on one edge only), an anchored
  edge with no wall behind it keeps the room-rectangle reference, and it needs an anchored
  edge at all: `centered` / `anchor center` is [`E_FURN_FLUSH`](error-codes.md). Write it
  **before** `inset`, whose reference it changes.
- **`anchor <edge>` also aims a piece.** An anchor names the wall(s) the piece is
  pushed against, so for a kind whose facing means something the quarter-turn is
  derived — no `rotate` to work out by hand. It is derived only when the answer is
  **unique** (ADR 0005): the anchored edge must have a wall behind it, and the
  footprint's aspect must allow that edge to be the back (a 400 × 700 WC is 400 *along*
  the wall and 700 *deep*, so it can only back onto a horizontal edge). `anchor
  bottom-left` in a walled corner therefore still has one answer for that WC, while a
  square 600 × 600 counter in the same corner has two — so nothing is derived and
  [`W_FIXTURE_BACK_TO_ROOM`](error-codes.md) asks you to pick. An explicit `rotate`
  always wins.

## Polygonal footprints

List the vertices in perimeter order. The last vertex joins back to the first. Coordinates
accept the same expressions and variables as `at (x,y)`.

```arch
plan "Island" {
  furniture island id=kitchen_island polygon
    (0,483) (0,0) (2007,0) (2007,1422) (940,1422)
}
```

The plan draws a filled footprint and uses it as an obstacle in furniture overlap,
clearance, and walking checks. A kind whose own symbol is a dashed outline hung above the cut
plane (`range_hood`, `wall_cabinet`, `upper_cabinet`, `wall_art`) keeps that pen: dashed and unfilled, so
the hob under a hood stays visible. A polygon draws without built-in fittings, so use four
corners to draw a rectangular island without a sink or hob. A polygon can take an
optional `label` and `in <room>`. Set orientation and placement in the vertices.

Lint reads the shape you drew, so a doorway, a window or a `clear` zone in the empty corner of an L is clear.
For a thin diagonal strip of overlap, lint measures its horizontal and vertical extents, even when the
strip is narrower than 1 mm across its slope.
`facing <id>` reads the shape of a target drawn this way: a chair in the empty corner of an L turns to the nearer arm.
A piece drawn this way has no front, back or sides. The checks that need one leave it out: the space in front of
a fixture, a fixture's back to the room, the sides of a WC, the worktop beside a hob, and the way a seat faces.
`in <room>` allows it the same 100 mm past the room's edge as a rectangle. In front of a sink, basin or WC,
`W_FURN_CLEARANCE` reads a U-shaped worktop part by part: arms that pass beside the front leave the middle clear.

`archlang transform --scale` scales the points with the plan; a `size` stays as written.

`archlang repair` does not move a piece drawn by its outline. Where lint flags one for an overlap, a wall, a doorway, a door
swing, a stair or the wrong room, `unresolved` names the piece: rewrite the points of its `polygon`. A plan with more
outline comparisons than `repair` has steps for is returned unchanged, and `unresolved` says so.

### Drawn from the back line

For an L-shaped or U-shaped worktop, write where its back runs and how deep it is. ArchLang works out the front.
([LB-Mike's idea](https://github.com/ChanMeng666/archlang/issues/2836).)

```arch
plan "Kitchen" {
  wall exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  room id=k at (0,0) size 5000x4000 label "Kitchen"
  furniture worktop back (100,2700) (100,100) (3700,100) depth 600 clear front 1000 in k
}
```

- **Points.** Two to six, at right angles: each segment runs straight across or straight down the page. Another
  angle is refused for now, and the message says where the point would go. A point in the middle of a straight run is
  dropped. The points and `depth` follow `grid`.
- **Side.** The piece lies on the left of the line as you walk along it, as `side left` does after `against wall`. Write
  `side right` for the other side: the same points backwards with `side right` give the same piece.
- **Kinds.** `worktop`, `counter`, and a word that is not a catalogued kind, which draws its outline and its label.
  Any other catalogued kind is refused, and the message names the ones that work.
- **Too short.** A bend inward takes one `depth` off the front on each side of it, so a middle segment between two
  such bends has to be longer than twice the `depth`. The message gives the length.
- **With it.** `id`, `label`, `in <room>` and `clear front`. The clauses that place, size or turn a piece
  (`at`, `size`, `rotate`, `facing`, …) are refused, since the points and `side` already say it. A component that holds the
  piece can be turned and mirrored.
- **One segment** is the same piece as the rectangle in its place.

Each segment has a front, and **`clear front`** is measured from every one. The piece's depth is the least, and a chair in the inner
corner is reported once. The opposite arm of a U counts: with arms 900 mm apart, `clear front 1000` warns that
"its own opposite arm leaves 900 mm". The open ends have no clear zone yet, so `clear sides`, `left`, `right` and `corners` are
refused. Without a written `clear front`, a worktop's catalogue depth is asked of every front, and opposite arms are not measured against each other.

One segment along a wall is enough to stand against it, so the free arm of a peninsula is fine. `describe()` gives the row
its `polygon`, the `back` line, and its `fronts`: both ends, the direction each faces and its measured depth.
Plan JSON keeps `back`, `depth` and `side`. `archlang transform --scale` scales the points, and `depth` stays as
written. `archlang repair` leaves the piece where it is and says to rewrite its points. 

**A sink or a hob in the worktop** is a piece of its own. Write it where it stands:

```arch static
furniture worktop back (100,2500) (100,100) (3700,100) (3700,2500) depth 600 clear front 1000
furniture kitchen_sink at (1500,100) size 800x600
furniture hob at (3100,1200) size 600x600 rotate 90
```

- It is set into the worktop when its whole footprint lies on one segment, corner squares included, and it faces the way that
  segment's front faces. Lint then reports no overlap between the two, and the worktop is drawn under it whichever line comes first.
- Its own front starts at the worktop's front edge, so a sink 450 mm deep in a 600 mm worktop needs its free floor in
  front of the worktop. `clear front` on the sink is measured from there too.
- This works for a `kitchen_sink` and a `stove`, by any of their names. A hob turned another way, one that reaches past the edge, and
  a fridge or a dishwasher still overlap. So does a sink on a worktop written with `size` or `polygon`.
- It keeps its other checks. A hob on an arm that stands free in the room is still "not against a wall", and
  `archlang repair` leaves it in the worktop and says so.

In 3D a worktop or
a counter is built as the L or U it is, with cabinets, doors, a plinth and a worktop along each segment. Any other word is a plain block of its
outline, as a `polygon` is.


## Relations: `facing`, `against <room>.<edge>`, `clear`

Placement says where a piece is; a relation says what it is for (ADR 0029). Each is declared by
you, derived in closed form, reported by `describe()` only when written, and checked by lint.

```arch static
# The TV backs onto the living room's north edge; the sofa turns to face it.
furniture id=tv tv_unit against living.top offset 2500
furniture id=sofa sofa at (1400,2600) size 2200x900 facing tv

# A chair turns to the table it is sat at; a wardrobe keeps 600 mm free in front.
furniture id=t dining_table at (3800,1200) size 900x900
furniture chair at (4050,2150) size 450x450 facing t
furniture wardrobe against bed.right clear front 600
```

- **`facing <id>`** takes the quarter-turn whose front ray, from the middle of the front edge,
  enters the target nearest. It refuses rather than guesses: no turn hits (`E_FACING_MISS`), two
  hit equally near (`E_FACING_TIE`: the piece overlaps its target, or stands equally far from two arms of
  a target drawn with `polygon`), the piece already states a
  turn (`E_FACING_CONFLICT`), it has no front (`E_FACING_SYMMETRIC`), or the turn would put a
  catalogued piece's back on the wrong side of its footprint (`E_FACING_TRANSPOSED`, swap the `size`).
- **`against <room>.<edge>`** backs the piece onto that edge: on the face of the one wall standing
  on the line, or on the line itself. It is the way to reach a wall `walls from rooms` derived.
- **`clear front|sides|left|right <mm>`** is a declaration, never a catalogue default: a wardrobe's front is
  approached from the side or behind sliding doors often enough that a fixed number warned on
  correct plans. Declared, it is measured against solid pieces, wall bodies, door swings and columns (an
  obstacle that only touches the zone at a point or along a line leaves it clear). A catalogued
  clearance is a floor: a declared `clear front` shallower than it does not silence
  `W_FURN_CLEARANCE`; both are measured. A program that calls `lint()` can set another figure for a
  category ([analysis](analysis.md#the-clear-depth-in-front-of-a-piece)).
- **`clear left <mm>` and `clear right <mm>`** ask for one side only, such as the open side of a single bed
  in a corner: `clear right 750`. Write both to give each side its own depth; `clear sides` with either is
  `E_FURN_CLEAR`. Left and right are the piece's own, the left and right of its symbol at `rotate 0` with its
  back at the top of the page, not those of someone lying in the bed:

  | `rotate` | The piece's left is this edge on the page | Its right |
  |---|---|---|
  | 0 | left | right |
  | 90 | top | bottom |
  | 180 | right | left |
  | 270 | bottom | top |

  A turn that `facing` or `against` derives counts the same, and `mirror` swaps the two. In
  `against wall … side left`, `left` is a side of the wall, not of the piece.
- **`clear corners`** asks for the floor where the front meets each side you wrote, so you can walk round the
  foot of a bed: `clear front 750 clear sides 750 clear corners`. It takes no number, since each corner is as
  deep as its side and the front. It needs `clear front` and a side. Nothing asks for it by default. A chair
  beyond the foot and to the side stands in neither strip, and only `clear corners` finds it. The warning is
  `W_FURN_CLEAR_SIDES`, once for a piece, for the worse corner. It gives the shortest straight move that clears
  the corner, and the hint says which way. It tells you to move a piece only where that piece would fit, and not
  when a `keep` measures it or a component draws it in several places. It does not name again what the front or
  the side already reports.
  An `allow` on the front or the sides does not reach the corners: write `clear corners allow bench` for a bench
  that is longer than the bed is wide.
- **`allow <kind> [within <mm>]`** after a `clear` zone names a kind of piece that may stand in it, such
  as a bedside table beside a bed: `clear sides 750 allow bedside_table within 600`. Everything else is
  still an obstacle, a wardrobe behind the table included. `within`, on any zone but `clear front`, is measured from the piece's own back
  edge, a bed's head. The part beside the bed may reach exactly that distance. If it reaches farther,
  lint suggests how far to move it back when possible and which `within` value would include it.
  Without `within` the piece may stand anywhere in the zone.
  Repeat `allow` for another kind. Kinds match by family, so an alias counts, but `chair` does not cover
  `office_chair`, `outdoor_chair` or `armchair`. Walls, columns and door swings always count.
  After `allow`, the editor suggests furniture kinds you can use in that zone. You can also type a custom kind.
  For a short clearance, `W_FURN_CLEAR_FRONT` and `W_FURN_CLEAR_SIDES` round the required distance up
  and the available space down to whole millimetres. On a grid the suggested move rounds up to a whole
  number of grid steps. For example, a 20 mm shortfall on a 50 mm grid calls for a 50 mm move.
  [`describe()`](analysis.md) lists up to 50 ids per zone and counts any others in `allowed_omitted`.

## The symbol catalogue

A hundred and twenty families, two hundred and four names with the aliases, and **every one
of them draws**.
The tables below are grouped by the room the pieces belong to.

Four columns need a word of explanation:

- **Plan and 3D preview** shows each family twice, from one generated one-piece `.arch` file:
  on the left the symbol as the compiler draws it (default theme, on a sheet at `scale 1:50`),
  on the right the 3D preview of the same file. The piece stands at its catalogued footprint,
  or at a typical size where the kind has none; the low wall around it is there because the 3D
  preview raises nothing without a wall. The pictures are generated by `scripts/specimen.ts`
  (`npx tsx scripts/specimen.ts catalogue`), never drawn by hand; the same tool draws every family
  at 1:50 and 1:100 under each theme, and compares two checkouts side by side.
  Same source, plan and 3D preview. The 3D preview is extruded from the same .arch file by the separate archlang-3d package, and checked against the plan: every 3D element comes from the plan's elements, and every solid is closed.
  3D preview: walls, openings, floors, stairs, furniture, outdoor surfaces and fences in plain colours, and the terrain a plan writes; any other ground is the viewer's, not part of the building and not in the file; the viewer hides the roof until you show it, and it is pitched where the plan declares its slopes; no sections, elevations or BIM.
  More on what it shows: [the 3D preview](https://archlang.uk/3d).
- **Footprint** is the catalogued `along × depth` in millimetres — the size any
  placement uses when you omit `size`. A dash means the kind has none, so `size` is
  required there.
- **Facing** says what ArchLang will do about which way the piece points.
  **Derived** means the symbol has an unmistakable back — a cistern, a tap, a nosing, a
  headboard, a wardrobe's door line — so an anchor can derive the quarter-turn and
  [`W_FIXTURE_BACK_TO_ROOM`](error-codes.md) flags a piece against a wall that faces the
  wrong way. A `reception_desk` is checked the other way round: the side visitors come to is
  drawn along its back, so at a wall it needs a `rotate` that turns that side to the room (180
  at a wall on the north). The turn an anchor derives puts it at the wall. **Symmetric** means the symbol is drawn so that a quarter-turn changes
  nothing, so its facing carries no meaning and is neither derived nor checked.
  **Free** means the piece is *drawn* with a front but is arranged rather than installed
  — a sofa's back to the room is a room-divider layout, not a defect — so nothing is
  derived and nothing is warned about.
- **Wall** marks the kinds that carry `requiresWall`, which means **services** and
  nothing else: supply, waste, venting, or hanging off the wall by definition. Those are
  the kinds [`W_FIXTURE_FLOATING`](error-codes.md) applies to. A bookcase is not one of
  them — a library's stacks are free-standing runs mid-floor, which is what stacks are.

### Bath

| Kind (and aliases) | Plan and 3D preview | Symbol | Footprint | Facing | Wall |
|---|---|---|---|---|---|
| `wc` · `toilet` | <img src="../docs-site/public/catalogue/wc.png" width="240" height="90" loading="lazy" alt="wc: its plan symbol, and the 3D preview of the same source"> | a rounded cistern across the back with its flush button, a four-centre **oval** bowl in front, the seat opening and two hinge ticks | 400 × 700 | derived | ✓ |
| `basin` · `lavatory` | <img src="../docs-site/public/catalogue/basin.png" width="240" height="90" loading="lazy" alt="basin: its plan symbol, and the 3D preview of the same source"> | a rounded vanity top with an inset four-centre **oval** bowl and its floor line, a tap and spout at the back and the waste — **two bowls** on a long enough slab | 600 × 450 | derived | ✓ |
| `shower` | <img src="../docs-site/public/catalogue/shower.png" width="240" height="90" loading="lazy" alt="shower: its plan symbol, and the 3D preview of the same source"> | a rounded tray with its floor let into the rim, four falls running from the corners to the waste, and the waste — a ring with a disc in it. With `drain channel`, a level floor and a channel instead | 900 × 900 | symmetric | ✓ |
| `bathtub` · `tub` · `bath` | <img src="../docs-site/public/catalogue/bathtub.png" width="240" height="90" loading="lazy" alt="bathtub: its plan symbol, and the 3D preview of the same source"> | a rounded rim and an inset well whose **foot end is a near half-circle** and whose head end is nearly square, two taps on the head deck and the waste beside them | 1700 × 700 | derived | ✓ |
| `bidet` | <img src="../docs-site/public/catalogue/bidet.png" width="240" height="90" loading="lazy" alt="bidet: its plan symbol, and the 3D preview of the same source"> | one body, **flat at the back** with rounded corners and **round at the front**, a four-centre oval bowl let into it, two valves and the spout between them at the back, the jet from the spout into the bowl, and the waste — a `wc` with no cistern | 400 × 700 | derived | ✓ |
| `squat_wc` · `squat_toilet` | <img src="../docs-site/public/catalogue/squat_wc.png" width="240" height="90" loading="lazy" alt="squat_wc: its plan symbol, and the 3D preview of the same source"> | the slab set in the floor, a **pan** in the middle that narrows from the wall end to a round front, its waste near the wall, and a grooved **footrest** either side | 450 × 600 | derived | ✓ |
| `urinal` | <img src="../docs-site/public/catalogue/urinal.png" width="240" height="90" loading="lazy" alt="urinal: its plan symbol, and the 3D preview of the same source"> | a **U** bowl run to the wall face — square at the back, a semicircle at the front — with its rim, the flush plate across its back and the waste | 400 × 350 | derived | ✓ |
| `mirror` | <img src="../docs-site/public/catalogue/mirror.png" width="240" height="90" loading="lazy" alt="mirror: its plan symbol, and the 3D preview of the same source"> | the glass, with a run of 45° reflection ticks across it — one per four depths of length, three to twelve | 900 × 50 | derived | ✓ |
| `towel_rail` · `towel_radiator` | <img src="../docs-site/public/catalogue/towel_rail.png" width="240" height="90" loading="lazy" alt="towel_rail: its plan symbol, and the 3D preview of the same source"> | the rail seen from above as one tube between a **stile** at each end, the two wall brackets, and a **towel** hung over the middle | 500 × 120 | derived | |

The tub is deliberately **uneven** — a deep deck at the tap end, a shallow rim at the foot, and
a well that is nearly square at one end and round at the other — so the drawing says which end
you get in at. `lavatory` is one of only two aliases that differ from their head (`sink`, which
also counts as wet, is the other): it does **not** count as a wet fixture for
[`W_ROOM_NO_FIXTURE`](error-codes.md), which has always been true of it, while `basin`
does.

`urinal` is the only symbol in the catalogue drawn as a **U** against its wall, and that is
the honest plan of it: a wall-hung urinal has no back — the wall is its back — so the top of the
bowl *is* the wall face, with square back corners, and its bowl runs to the very back edge of
its footprint, where every other bath fixture's bowl stands clear of it.

A `squat_wc` is the WC of its room wherever a check asks whether the room has one, and its front is judged as
a `wc`'s is. The side figures ([`W_WC_SIDE_CLEARANCE`](error-codes.md) and `W_ACCESSIBLE_WC_SIDE_WALL`) were read for a
seated WC, so they do not judge it, and lint coverage says so (`squat-pan`). In a room labelled
accessible, a squat WC with no seated one beside it raises [`W_ACCESSIBLE_WC_NO_SEAT`](error-codes.md). The symbol
says which end stands at the wall, not which way a person faces. `finish` still writes `wc`.

`mirror` and `bidet` are both `requiresWall`, for the two different reasons that flag
covers. A bidet is plumbed. A mirror hangs off the wall by definition — the
`upper_cabinet` case, not the plumbing one. Neither carries a zone that would let it
stand in for a WC or a basin: `bidet` counts as a wet fixture, `mirror` deliberately does
not, because a mirror over a console table does not make a room a bathroom.

**A level shower with a channel.** A shower you walk into without a step has a floor that falls to a channel, often near a
wall. Write `drain channel` and the side it runs along:

```arch
plan "Bathroom" {
  room id=bath at (0,0) size 2600x2800 label "Bathroom" uses bath
  walls from rooms exterior 200 partition 100
  door on bath.bottom at 1600 from start width 800
  furniture shower in bath anchor top-left flush size 1000x1400 drain channel top offset 100
  furniture wc against bath.right offset 1150
  furniture basin in bath anchor top-right flush
}
```

- The plan shows the grate, 70 mm wide, and thin lines for the fall of the floor: to the grate from the far side, and
  behind it too where `offset` leaves a strip of floor there. No rim and no round waste are drawn.
- `offset` and `length` must stay on the statement's line, as the clause itself does. The full list of rules is under
  [Furniture](language-reference.md#furniture).
- `legend all` gives such a shower its own row, beside that of a shower with a tray.
- `archlang transform --scale` leaves `offset` and `length` as written, as it does the shower's `size`. `archlang repair`
  keeps the channel on its side when it moves the shower.
- The 3D preview still shows a tray, and lists that among its assumptions.

### Kitchen & utility

| Kind (and aliases) | Plan and 3D preview | Symbol | Footprint | Facing | Wall |
|---|---|---|---|---|---|
| `kitchen_sink` · `sink` | <img src="../docs-site/public/catalogue/kitchen_sink.png" width="240" height="90" loading="lazy" alt="kitchen_sink: its plan symbol, and the 3D preview of the same source"> | counter slab, a centred rounded bowl with a waste, a tap ring with its spout at the back — **two bowls** from aspect 2, and a **drainer board with four grooves on each side** once the run leaves room for them; symmetric at every size | 800 × 600 | derived | ✓ |
| `counter` · `worktop` | <img src="../docs-site/public/catalogue/counter.png" width="240" height="90" loading="lazy" alt="counter: its plan symbol, and the 3D preview of the same source"> | slab with an upstand line near the back, a front-edge line near the front and a division tick at every 600 mm base-cabinet module boundary between them (none on a run shorter than two modules) | 600 × 600 | derived | ✓ |
| `stove` · `hob` · `cooktop` | <img src="../docs-site/public/catalogue/stove.png" width="240" height="90" loading="lazy" alt="stove: its plan symbol, and the 3D preview of the same source"> | slab with the glass hob plate, four burners as concentric rings — **the large pair along the back, the small pair in front** — and a row of four control knobs along the front. The picture shows `stove`: in 3D, `hob` and `cooktop` stand on a base cabinet with doors and have no oven | 600 × 600 | derived | ✓ |
| `fridge` · `refrigerator` | <img src="../docs-site/public/catalogue/fridge.png" width="240" height="90" loading="lazy" alt="fridge: its plan symbol, and the 3D preview of the same source"> | five rear vents and a straight recessed pull, centred on an upright or on the larger leaf beside a vertical door seam on a side-by-side | 600 × 650 | derived | ✓ |
| `oven` | <img src="../docs-site/public/catalogue/oven.png" width="240" height="90" loading="lazy" alt="oven: its plan symbol, and the 3D preview of the same source"> | carcass, three control knobs on the back edge, and the door with its glass window and handle bar — **plus four burners when the footprint is wide enough to be a range**, its knobs moving to a rail under the hob | — | free | |
| `dishwasher` | <img src="../docs-site/public/catalogue/dishwasher.png" width="240" height="90" loading="lazy" alt="dishwasher: its plan symbol, and the 3D preview of the same source"> | a plate rack with four straight teeth crossing two rails, a control strip and a wide recessed pull along the front | 600 × 600 | derived | ✓ |
| `island` | <img src="../docs-site/public/catalogue/island.png" width="240" height="90" loading="lazy" alt="island: its plan symbol, and the 3D preview of the same source"> | worktop, the line the seating overhang starts at along the front, and — **by aspect** — a hob plate with four burners or a sink bowl with its tap at one end | — | free | |
| `upper_cabinet` · `wall_cabinet` | <img src="../docs-site/public/catalogue/upper_cabinet.png" width="240" height="90" loading="lazy" alt="upper_cabinet: its plan symbol, and the 3D preview of the same source"> | the outline, a door-face line across the front band and a door split at every 600 mm module boundary (none on a run shorter than two modules), drawn **entirely dashed** | 600 × 350 | derived | ✓ |
| `washer` · `washing_machine` | <img src="../docs-site/public/catalogue/washer.png" width="240" height="90" loading="lazy" alt="washer: its plan symbol, and the 3D preview of the same source"> | carcass, the control strip across the back with its dial and button, and the door ring with a **white porthole** | 600 × 600 | derived | ✓ |
| `dryer` | <img src="../docs-site/public/catalogue/dryer.png" width="240" height="90" loading="lazy" alt="dryer: its plan symbol, and the 3D preview of the same source"> | centred dial, open drum with three horizontal lint-filter slots that shorten towards the front, and a service recess | 600 × 600 | derived | ✓ |
| `laundry_sink` · `laundry_tub` | <img src="../docs-site/public/catalogue/laundry_sink.png" width="240" height="90" loading="lazy" alt="laundry_sink: its plan symbol, and the 3D preview of the same source"> | one deep bowl, a tap ring and spout, an exposed waste and two wash ribs towards the front | 600 × 500 | derived | ✓ |
| `water_heater` · `boiler` | <img src="../docs-site/public/catalogue/water_heater.png" width="240" height="90" loading="lazy" alt="water_heater: its plan symbol, and the 3D preview of the same source"> | the cylinder in plan, its jacket ring, and two pipe stubs running back to the wall | 600 × 600 | derived | ✓ |
| `range_hood` | <img src="../docs-site/public/catalogue/range_hood.png" width="240" height="90" loading="lazy" alt="range_hood: its plan symbol, and the 3D preview of the same source"> | the hood outline with a fan ring, four blade radials and a hub ring, drawn **entirely dashed** | 900 × 500 | derived | ✓ |
| `microwave` | <img src="../docs-site/public/catalogue/microwave.png" width="240" height="90" loading="lazy" alt="microwave: its plan symbol, and the 3D preview of the same source"> | carcass, the door frame and its glass window over the left three-quarters, and the keypad strip with three buttons on the right | 500 × 400 | derived | |
| `bar_counter` | <img src="../docs-site/public/catalogue/bar_counter.png" width="240" height="90" loading="lazy" alt="bar_counter: its plan symbol, and the 3D preview of the same source"> | the worktop over the back of the footprint, the overhang line, and **1.2 stool seats per counter-depth of run**, one to eight | 1800 × 600 | derived | |
| `pantry` · `tall_cabinet` · `larder` | <img src="../docs-site/public/catalogue/pantry.png" width="240" height="90" loading="lazy" alt="pantry: its plan symbol, and the 3D preview of the same source"> | carcass, the door-front line, a door per 0.9 depths of width (one to four) with a centred pull, and the **tall-unit cross** — two diagonals over the carcass, the drafting mark for joinery that rises to the ceiling | 600 × 600 | derived | |
| `wall_ac` · `split_ac` · `air_conditioner` · `ac_indoor` | <img src="../docs-site/public/catalogue/wall_ac.png" width="240" height="90" loading="lazy" alt="wall_ac: its plan symbol, and the 3D preview of the same source"> | the indoor unit of a split air conditioner, hung above the cut plane and so drawn **entirely dashed**: the casing, the filter line behind, the louvre and the air outlet along its front | 900 × 250 | derived | ✓ |
| `condenser` · `ac_outdoor` · `outdoor_unit` · `heat_pump` | <img src="../docs-site/public/catalogue/condenser.png" width="240" height="90" loading="lazy" alt="condenser: its plan symbol, and the 3D preview of the same source"> | rear coil line and a central fan with four mirror-paired blades and a hub, flanked by up to three air intakes on each side where space permits | 850 × 350 | derived |  |
| `chest_freezer` | <img src="../docs-site/public/catalogue/chest_freezer.png" width="240" height="90" loading="lazy" alt="chest_freezer: its plan symbol, and the 3D preview of the same source"> | the cabinet, its lid inset from it, the hinge line along the back, and the lid's handle on the front edge | 1100 × 650 | derived |  |
| `wine_fridge` · `wine_cooler` | <img src="../docs-site/public/catalogue/wine_fridge.png" width="240" height="90" loading="lazy" alt="wine_fridge: its plan symbol, and the 3D preview of the same source"> | an under-counter cooler: the top, the **glass door** along the front with its handle bar, and three bottle shelves **dashed** under the top | 600 × 600 | derived |  |

`washer` and `dryer` are the same box at the same size and stand side by side in most
utility rooms, so they are drawn to differ by *shape*: a glyph carries no text, so a
letter is not available to tell them apart even if it were good drafting.

`island` is free-standing **by definition** — that is what makes it an island — so it
needs no wall and has no single frontal clearance. It is *no longer* symmetric: the
symbol gained a seating overhang along one side, which is a distinguishable front, so the
catalog flag came off to keep the data true. Nothing observable changed with it — an
island still derives no rotation and still never trips
[`W_FIXTURE_BACK_TO_ROOM`](error-codes.md), because that needs `requiresWall` or
`directional` and an island is neither. To seat people at it, write the side and the count,
`furniture island at (1200,1500) size 2400x1000 seating bottom stools 3 overhang 300`
([Stools at an island](language-reference.md#furniture)): the stools stand outside the worktop.
The stools drawn *inside* a `bar_counter` are a different piece with a different footprint. A `stool`
can also be placed by itself.

**Four symbols read their own footprint and draw a different appliance either side of a
threshold**, because the fixture word alone cannot tell them apart and inventing one
answer would be wrong for half the plans that use it. A `kitchen_sink` at aspect 2 or over
takes a second bowl, and whenever the bowls leave room — one bowl from about aspect 1.7, two
from about 2.7 — a drainer board on each side (never a single trough — a bowl is at most 1.25
times as wide as it is deep); a `fridge` at aspect 1.4 or
over splits its door down the width (a side-by-side) and below it draws one door; an `oven` at
aspect 1.6 or over is a **range** and gains a hob; an `island` at aspect 1.8 or over takes a
hob at one end rather than a sink. Give the piece an explicit `size` to choose. Lint reads the
island's fitting the same way: a long island counts as the kitchen's hob and a compact one as its
sink, so a kitchen with an island needs no second one on the wall
([`W_ROOM_MISSING_DEFINING`](error-codes.md)). With `seating`, the fitting stands on the cabinets, and is neither
drawn nor counted where they are too small for it.

A `pantry`, `tall_cabinet` or `larder` can list what it holds from the floor up, such as a drawer, a
built-in oven, a microwave and doors above: see `sections` under
[Furniture](language-reference.md#furniture). The plan symbol does not change, and the 3D preview
builds each front.

`range_hood` is the second symbol here drawn entirely dashed, and it makes the convention
the drawing's rather than one glyph's: **a dashed outline means a thing above the cut
plane** — `upper_cabinet`, `roof`, `void`, the outdoor `pergola` and a garage door's
projection all say the same. The two kitchen ones are told apart by what is inside: a
cabinet's door line and splits run edge to edge, a hood's fan is a ring about the centre.

### Bedroom

| Kind (and aliases) | Plan and 3D preview | Symbol | Footprint | Facing | Wall |
|---|---|---|---|---|---|
| `bed` | <img src="../docs-site/public/catalogue/bed.png" width="240" height="90" loading="lazy" alt="bed: its plan symbol, and the 3D preview of the same source"> | mattress, headboard band at the head, **one or two pillows**, and the duvet with its turned-down band and **one folded corner** at the foot | 1500 × 2000 | derived | |
| `double_bed` | <img src="../docs-site/public/catalogue/double_bed.png" width="240" height="90" loading="lazy" alt="double_bed: its plan symbol, and the 3D preview of the same source"> | the same drawing — two pillows from a mattress aspect of 0.6, so at their catalogued sizes both draw two | 1800 × 2000 | derived | |
| `nightstand` · `bedside_table` | <img src="../docs-site/public/catalogue/nightstand.png" width="240" height="90" loading="lazy" alt="nightstand: its plan symbol, and the 3D preview of the same source"> | carcass and the top's edge bevel, the **lamp standing toward the back** (a white shade with the bulb ring inside it), and the drawer front with its pull on the room side | 450 × 400 | derived | |
| `wardrobe` · `robe` · `closet` | <img src="../docs-site/public/catalogue/wardrobe.png" width="240" height="90" loading="lazy" alt="wardrobe: its plan symbol, and the 3D preview of the same source"> | carcass, the door-front line near the front face, a divider between **door bays**, and in every bay the hanging rail at mid-depth (**dashed** — hidden inside the closed cabinet) with short hanger strokes across it | 1800 × 600 | derived | |
| `bunk_bed` | <img src="../docs-site/public/catalogue/bunk_bed.png" width="240" height="90" loading="lazy" alt="bunk_bed: its plan symbol, and the 3D preview of the same source"> | a pillow inside the lower mattress, a **dashed** upper deck and an open ladder with two rails and three rungs joining the deck to the foot of the frame | 1000 × 2000 | derived | |
| `crib` · `cot` | <img src="../docs-site/public/catalogue/crib.png" width="240" height="90" loading="lazy" alt="crib: its plan symbol, and the 3D preview of the same source"> | a rounded frame with **seven bars on each long side** at catalogue size and a blanket spanning the mattress, with a shallow curved fold | 700 × 1300 | derived | |
| `dresser` · `chest_of_drawers` | <img src="../docs-site/public/catalogue/dresser.png" width="240" height="90" loading="lazy" alt="dresser: its plan symbol, and the 3D preview of the same source"> | carcass and, on the room side, a row of **drawer fronts** (one per 0.8 depths of width) each with its pull | 1200 × 500 | derived | |
| `vanity` · `dressing_table` | <img src="../docs-site/public/catalogue/vanity.png" width="240" height="90" loading="lazy" alt="vanity: its plan symbol, and the 3D preview of the same source"> | a **dashed** curved mirror against the wall and two drawer pedestals flanking a round stool with a stitched seat | 1200 × 500 | derived | |
| `hospital_bed` | <img src="../docs-site/public/catalogue/hospital_bed.png" width="240" height="90" loading="lazy" alt="hospital_bed: its plan symbol, and the 3D preview of the same source"> | the frame with a panel across the **head and the foot**, four **split side rails**, the mattress with the joints of its articulated deck, and the pillow — made, so no folded corner | 1000 × 2200 | derived | |

None of these carries `requiresWall` — a bed needs no pipe — but all nine are
**directional**, because the symbol has a back worth turning toward a wall. That is what
lets `anchor top` derive `rotate 0` for a bed and put its headboard where you meant it.

The wardrobe is drawn the way a joiner's plan draws one. Its **door bays** are a fraction rule
read off the footprint — one per 0.875 depths of width, so a 1800 × 600 robe gets three 600 mm
doors — and each bay holds its own **dashed** rail (above the cut plane and behind a closed
door, the one thing a dash means) with a run of hanger strokes across it, three to five a bay.
Nothing else in the piece is dashed, and the counts depend on the footprint alone, never on the
pen.

### Living & dining

| Kind (and aliases) | Plan and 3D preview | Symbol | Footprint | Facing | Wall |
|---|---|---|---|---|---|
| `sofa` · `couch` | <img src="../docs-site/public/catalogue/sofa.png" width="240" height="90" loading="lazy" alt="sofa: its plan symbol, and the 3D preview of the same source"> | rounded body, an arm at each end running the full depth, and a row of back and seat **cushions** — one per 0.62 depths of seat, up to four | — | free | |
| `armchair` | <img src="../docs-site/public/catalogue/armchair.png" width="240" height="90" loading="lazy" alt="armchair: its plan symbol, and the 3D preview of the same source"> | the `sofa` construction with **one** cushion and broader arms | — | free | |
| `coffee_table` | <img src="../docs-site/public/catalogue/coffee_table.png" width="240" height="90" loading="lazy" alt="coffee_table: its plan symbol, and the 3D preview of the same source"> | **hard** top with softly eased corners and a **white inset panel** (the glass or tray) a tenth of the short side in; no legs — they are under the top | — | symmetric | |
| `tv_unit` | <img src="../docs-site/public/catalogue/tv_unit.png" width="240" height="90" loading="lazy" alt="tv_unit: its plan symbol, and the 3D preview of the same source"> | carcass, the door splits and one pull per door on the room side, and the **television** standing on its back edge — a slim panel on a foot plate, so it already draws its TV: do not hang a `tv` over it | 1500 × 450 | derived | |
| `table` | <img src="../docs-site/public/catalogue/table.png" width="240" height="90" loading="lazy" alt="table: its plan symbol, and the 3D preview of the same source"> | **hard** top and one bevel line just inside it — exactly the `dining_table`'s top, without the chairs; no legs — they are under the top | — | symmetric | |
| `dining_table` | <img src="../docs-site/public/catalogue/dining_table.png" width="240" height="90" loading="lazy" alt="dining_table: its plan symbol, and the 3D preview of the same source"> | the table inside a chair-zone band, **with the chairs tucked under it** | — | symmetric | |
| `chair` | <img src="../docs-site/public/catalogue/chair.png" width="240" height="90" loading="lazy" alt="chair: its plan symbol, and the 3D preview of the same source"> | a rounded upholstered seat and a pill-ended **backrest bar** along the rear edge | — | free | |
| `stool` · `barstool` | <img src="../docs-site/public/catalogue/stool.png" width="240" height="90" loading="lazy" alt="stool: its plan symbol, and the 3D preview of the same source"> | a round **white seat** and the **footrest ring** standing proud of it at the full footprint — two concentric true circles about the footprint centre | — | symmetric | |
| `bench` | <img src="../docs-site/public/catalogue/bench.png" width="240" height="90" loading="lazy" alt="bench: its plan symbol, and the 3D preview of the same source"> | slab with its board joints running **lengthwise** along whichever axis is longer | — | free | |
| `fireplace` | <img src="../docs-site/public/catalogue/fireplace.png" width="240" height="90" loading="lazy" alt="fireplace: its plan symbol, and the 3D preview of the same source"> | the chimney **breast** against the wall, the **hearth** slab in front of it, and the splayed **firebox** cut into the breast's room face, with its grate | 1200 × 400 | derived | |
| `radiator` | <img src="../docs-site/public/catalogue/radiator.png" width="240" height="90" loading="lazy" alt="radiator: its plan symbol, and the 3D preview of the same source"> | a shallow slab with its fins ticked across the depth inside the casing, at a clamped pitch | 1000 × 100 | derived | |
| `sideboard` · `buffet` | <img src="../docs-site/public/catalogue/sideboard.png" width="240" height="90" loading="lazy" alt="sideboard: its plan symbol, and the 3D preview of the same source"> | carcass, the door splits along the run, and one pull per door on the room edge | 1600 × 450 | derived | |
| `loveseat` · `sofa_2` | <img src="../docs-site/public/catalogue/loveseat.png" width="240" height="90" loading="lazy" alt="loveseat: its plan symbol, and the 3D preview of the same source"> | the `sofa` construction with its cushion count **pinned at two seats**, whatever the footprint | 1500 × 850 | free | |
| `chaise` | <img src="../docs-site/public/catalogue/chaise.png" width="240" height="90" loading="lazy" alt="chaise: its plan symbol, and the 3D preview of the same source"> | the `sofa` construction with **one** arm (the left) and the other end **open**: a row of back cushions and one long seat cushion you lie along | 1600 × 800 | free | |
| `tv` | <img src="../docs-site/public/catalogue/tv.png" width="240" height="90" loading="lazy" alt="tv: its plan symbol, and the 3D preview of the same source"> | a slim panel on the room face and the wall bracket behind it — **not** the `tv_unit`, which is a carcass; hangs clear of the floor, so a low unit (a `sideboard`, a `dresser`) may stand under it | 1200 × 80 | derived | |
| `coat_rack` | <img src="../docs-site/public/catalogue/coat_rack.png" width="240" height="90" loading="lazy" alt="coat_rack: its plan symbol, and the 3D preview of the same source"> | a round base, the pole, and four hook arms on the diagonals, each ending in a knob | 400 × 400 | symmetric | |
| `shoe_cabinet` | <img src="../docs-site/public/catalogue/shoe_cabinet.png" width="240" height="90" loading="lazy" alt="shoe_cabinet: its plan symbol, and the 3D preview of the same source"> | slim carcass, the door splits, and a long **finger-pull** along the front of each door | 800 × 300 | derived | |
| `sofa_l` · `corner_sofa` | <img src="../docs-site/public/catalogue/sofa_l.png" width="240" height="90" loading="lazy" alt="sofa_l: its plan symbol, and the 3D preview of the same source"> | the `sofa` construction round an L: the back run along the rear edge, the return down the **left**, a **square corner seat**, an arm at each free end, and the fourth quadrant left as open floor | 2600 × 1600 | free | |
| `floor_lamp` | <img src="../docs-site/public/catalogue/floor_lamp.png" width="240" height="90" loading="lazy" alt="floor_lamp: its plan symbol, and the 3D preview of the same source"> | seen from above as the parasol is: the **shade**, its open top with the light in it, and the spider fitting — a finial on four struts to the rim | 450 × 450 | symmetric | |
| `side_table` · `end_table` | <img src="../docs-site/public/catalogue/side_table.png" width="240" height="90" loading="lazy" alt="side_table: its plan symbol, and the 3D preview of the same source"> | a hard top with eased corners, its bevel, and the lower **shelf dashed** under it (hidden by the top) | 500 × 500 | symmetric | |
| `console_table` | <img src="../docs-site/public/catalogue/console_table.png" width="240" height="90" loading="lazy" alt="console_table: its plan symbol, and the 3D preview of the same source"> | a long shallow top, its bevel, the **back rail** along the wall edge, and the stretcher shelf **dashed** under the top | 1200 × 350 | derived | |
| `ottoman` · `pouf` · `footstool` | <img src="../docs-site/public/catalogue/ottoman.png" width="240" height="90" loading="lazy" alt="ottoman: its plan symbol, and the 3D preview of the same source"> | an upholstered block, its padded top, and the **tufting** — a grid of buttons, two by two on a square and more along a long one | 600 × 600 | symmetric | |
| `bean_bag` | <img src="../docs-site/public/catalogue/bean_bag.png" width="240" height="90" loading="lazy" alt="bean_bag: its plan symbol, and the 3D preview of the same source"> | a soft, nearly round sack, the raised **back as a crescent**, and the hollow a body sits in | — | free | |
| `rug` · `carpet` | <img src="../docs-site/public/catalogue/rug.png" width="240" height="90" loading="lazy" alt="rug: its plan symbol, and the 3D preview of the same source"> | a woven body with a border band inside it and a fringe off each short end (all four on a square rug) — unfilled, and the **only symbol drawn entirely in the detail pen** | — | symmetric | |
| `piano` · `grand_piano` | <img src="../docs-site/public/catalogue/piano.png" width="240" height="90" loading="lazy" alt="piano: its plan symbol, and the 3D preview of the same source"> | a **grand**: the keyboard across the back, the straight bass side down the right, a round tail, the concave bent side and the treble shoulder (tangent arcs throughout) with the lid line inside; a bench in front of the keys when the footprint is at least 1.3 widths deep | — | free | |
| `display_cabinet` · `vitrine` · `curio_cabinet` | <img src="../docs-site/public/catalogue/display_cabinet.png" width="240" height="90" loading="lazy" alt="display_cabinet: its plan symbol, and the 3D preview of the same source"> | a tall carcass, the **glass** showing what is inside, the door-front line, the split between its pair of doors and a pull each side of it | 1000 × 400 | derived |  |
| `folding_screen` · `room_divider` · `privacy_screen` | <img src="../docs-site/public/catalogue/folding_screen.png" width="240" height="90" loading="lazy" alt="folding_screen: its plan symbol, and the 3D preview of the same source"> | the panels **zig-zagging** across the footprint, an even number of them (two to eight) so both ends stand on the back line, with a hinge at every fold | — | free |  |
| `daybed` · `day_bed` | <img src="../docs-site/public/catalogue/daybed.png" width="240" height="90" loading="lazy" alt="daybed: its plan symbol, and the 3D preview of the same source"> | a bed-sized seat closed on three sides — the back along the wall side and an arm at each end — with its mattress between them | 2000 × 900 | free |  |
| `wall_art` · `artwork` · `painting` · `picture` | <img src="../docs-site/public/catalogue/wall_art.png" width="240" height="90" loading="lazy" alt="wall_art: its plan symbol, and the 3D preview of the same source"> | a picture on a wall, above the cut plane and so **dashed** and unfilled, so the piece under it shows through: the frame and the canvas inside it | 900 × 50 | derived | ✓ |

`sofa`, `armchair`, `chair`, `bench`, `sofa_l`, `loveseat` and `chaise` are deliberately
**free**: seating is arranged, not installed, so ArchLang neither derives a rotation for them
nor warns when one faces the room. `tv_unit`, `tv`, `sideboard` and `shoe_cabinet` are the
exception — each is directional (each has a front) but still carries no services, so floating
one as a room divider raises nothing.

**A `loveseat` is a `sofa` with its cushion count pinned.** Both draw from one construction,
so the pair cannot drift apart; what separates them is the number of seats, which is the fact
the two words actually carry. A `sofa` reads the length of its seat and draws three cushions
on a 2000 × 900 footprint; a `loveseat` draws two on any footprint.

**A `tv` and a `tv_unit` are different kinds, not synonyms.** A media console is 450 mm deep
and a wall-mounted panel is 80, so a plan that draws the first where the second belongs has
taken 370 mm of walkway away. Both are `directional`, and the symbols differ: the console has a
carcass, door splits and pulls on the room side, and a television standing on its back edge; the
mounted panel is a slim slab on the room face and the bracket behind it, and nothing else.

**A wall-mounted `tv` over a low unit is not an overlap.** The panel hangs clear of the floor, so
a unit low enough to stand under it is the arrangement and `W_FURNITURE_OVERLAP` stays quiet: a
`sideboard` (`buffet`), a `dresser` (`chest_of_drawers`), a `console_table`, a `radiator` or a
`bench`. That list is positive and short on purpose: anything else under a TV still warns, a
`fireplace`'s mantel, a tall unit (a `wardrobe`, a `fridge`), a `desk` and a second TV included. A
TV over a `tv_unit` warns too. The standard symbol draws its own television. A `tv_unit` drawn
with `polygon` has no built-in TV, so the hint suggests moving or resizing a piece. For a
wall-mounted TV above a media console, draw the console as a `sideboard`
(`furniture sideboard against r.left offset 2200 size 1800x450` under
`furniture tv against r.left offset 2200 size 1400x100`).

**`fireplace` and `radiator` are not `requiresWall`, and both are genuinely serviced.** That
flag means the piece cannot work without a wall *behind* it, and neither of these can be
flagged without warning on a normal drawing: a radiator is as often fed from the floor as from
the wall and lives under a window, and a free-standing stove in the middle of a room is a plan
someone drew on purpose. Both are `directional` instead, which is the claim the drawing can
back: a fireplace's firebox opens onto the room with its hearth in front of it, and a radiator's
fins run across it, from the back toward the front.

**`sofa_l`'s return is always on the LEFT, and there is no right-handed twin — but
`place … mirror` now draws one.** A `sofa_l_r` category was rejected rather than forgotten:
it would put the fix in the vocabulary, where every future handed symbol would need its own
twin. So a reflecting instance frame hands the glyph its own chirality instead, in
`frame.ts` — the one place the handed rules are flipped — and the symbol is drawn as its own
mirror image. Turn it with `rotate` where a quarter-turn is what you want; reach for
`place … mirror` when you want the mirror-image piece.

**Handedness is DERIVED from the drawing, not declared per family.** Sixteen of the 120
shipped families have no vertical mirror axis (`bed`, `desk`, `bathtub`, `island`, `washer`,
`microwave`, `mirror`, `chaise`, `reception_desk`, `piano`, `sofa_l`,
`bicycle`, `motorcycle`, `mailbox`, `ev_charger`, `double_bed`) at their catalogued
footprints (1000 × 600 for the five that have none). Handedness is a property of the drawing
rather than of the family, though:
`counter`, `fridge`, `upper_cabinet`, `bicycle` and `motorcycle` are handed at some
footprints and symmetric at others — the first three because their detail is tiled by aspect,
the bikes because they are drawn along their own long axis — which a per-family flag simply
cannot express. **A symbol that has a mirror axis renders byte-identical whether its instance
was reflected or not**, at every footprint;
see `src/elements/glyph-chirality.ts` and `test/glyph-chirality.test.ts`.

**A `sofa_l` is checked as the L it draws.** Its `size` is still the whole bounding rectangle, which
is what you place it by and what `describe()` prints. The empty quadrant is floor: a coffee table, the end
of a partition or a column there raises nothing, and a walk may cross it. Overlap with furniture and
columns, walls, rooms, stairs, floor openings, doorway approaches, the clear space in front of other pieces
and both walking checks read the same two runs as the symbol, whichever way it is turned or mirrored, and
`repair` and `furnish` read them too. A door's swing is still checked against the whole rectangle, and so is a
position that a hint or `repair` proposes for the sofa itself, with one exception: in front of a doorway in a
slanting or curved wall, `repair` reads the position it proposes by the two runs. `suggest` also keeps the doors and
openings it offers clear of the whole rectangle.

**A `piano` carries no footprint on purpose, so `furniture piano against wall <id>` is
[`E_FURN_SIZE`](error-codes.md).** That form derives the rotation from the wall under the
back-on-top rule, and a piano's back-on-top *is* its keyboard — so the one thing it could
derive is the one orientation a piano is never in. Place it with `at (x,y)` and a `rotate`,
which is how it goes on a drawing anyway.

### Office & misc

| Kind (and aliases) | Plan and 3D preview | Symbol | Footprint | Facing | Wall |
|---|---|---|---|---|---|
| `desk` | <img src="../docs-site/public/catalogue/desk.png" width="240" height="90" loading="lazy" alt="desk: its plan symbol, and the 3D preview of the same source"> | top with its edge bevel and the modesty panel across its back, the **drawer pedestal** on the right drawn **dashed** (it is under the top), and the monitor standing at the back | — | free | |
| `office_chair` | <img src="../docs-site/public/catalogue/office_chair.png" width="240" height="90" loading="lazy" alt="office_chair: its plan symbol, and the 3D preview of the same source"> | a rounded white seat, a **crescent** back of two true arcs, an armrest each side, and the five-star base **dashed** under the seat | — | free | |
| `bookshelf` · `bookcase` · `shelf` | <img src="../docs-site/public/catalogue/bookshelf.png" width="240" height="90" loading="lazy" alt="bookshelf: its plan symbol, and the 3D preview of the same source"> | carcass, the back panel, a divider between bays and a block of three book spines in each bay, read from the footprint's own long axis; stood on end it is a **double-sided** stack — the back panel is the long centre line and books stand on both sides | 900 × 300 | derived | |
| `plant` · `planter` | <img src="../docs-site/public/catalogue/plant.png" width="240" height="90" loading="lazy" alt="plant: its plan symbol, and the 3D preview of the same source"> | a scalloped crown of eight lobes, alternately long and short as a tree's are, filled with the planting tint, over the pot ring, with eight ribs and the stem | — | symmetric | |
| `car` | <img src="../docs-site/public/catalogue/car.png" width="240" height="90" loading="lazy" alt="car: its plan symbol, and the 3D preview of the same source"> | body rounded at both ends, the bonnet and boot panels, the windscreen and rear window as white trapezoids with the roof between them, a pillar line each side, and a wing mirror each side — inside the footprint | — | free | |
| `sun_lounger` · `lounger` | <img src="../docs-site/public/catalogue/sun_lounger.png" width="240" height="90" loading="lazy" alt="sun_lounger: its plan symbol, and the 3D preview of the same source"> | frame and three white cushion panels — the raised back with its headrest at the head end, the seat, and the leg rest | — | free | |
| `meeting_table` | <img src="../docs-site/public/catalogue/meeting_table.png" width="240" height="90" loading="lazy" alt="meeting_table: its plan symbol, and the 3D preview of the same source"> | a long eased top inside a chair band, with the `dining_table` chairs tucked under it, backrests out — up to six a side and one at each end | 2400 × 1200 | symmetric | |
| `reception_desk` | <img src="../docs-site/public/catalogue/reception_desk.png" width="240" height="90" loading="lazy" alt="reception_desk: its plan symbol, and the 3D preview of the same source"> | an **L** counter — a run along the back with a return down the left, its corners filleted but the reflex corner left sharp — the transaction ledge on the visitor faces, a nosing on each staff face, and the chair inside the L | 2400 × 900 | derived | |
| `filing_cabinet` | <img src="../docs-site/public/catalogue/filing_cabinet.png" width="240" height="90" loading="lazy" alt="filing_cabinet: its plan symbol, and the 3D preview of the same source"> | narrow carcass and the top's edge bevel, three drawer lines across it, and the pull on the front edge | 450 × 600 | derived | |
| `locker` | <img src="../docs-site/public/catalogue/locker.png" width="240" height="90" loading="lazy" alt="locker: its plan symbol, and the 3D preview of the same source"> | a run of narrow doors at a clamped count, the door-front line near the front face, and a pull on each door | 1200 × 450 | derived | |
| `pool_table` | <img src="../docs-site/public/catalogue/pool_table.png" width="240" height="90" loading="lazy" alt="pool_table: its plan symbol, and the 3D preview of the same source"> | the rail, the cushion band inside it, the cloth, and **six pockets** — four at the corners, two on the long rails | 2500 × 1400 | symmetric | |
| `treadmill` | <img src="../docs-site/public/catalogue/treadmill.png" width="240" height="90" loading="lazy" alt="treadmill: its plan symbol, and the 3D preview of the same source"> | frame, the console at the wall end with its display, the two side platforms, and the belt between them as a stadium | 800 × 1800 | derived | |
| `whiteboard` | <img src="../docs-site/public/catalogue/whiteboard.png" width="240" height="90" loading="lazy" alt="whiteboard: its plan symbol, and the 3D preview of the same source"> | the board on the wall edge, the frame's end caps, and the **pen tray** along its foot — solid, not dashed: the cut plane passes through it, as through a `tv` | 1800 × 100 | derived | |
| `printer` · `copier` | <img src="../docs-site/public/catalogue/printer.png" width="240" height="90" loading="lazy" alt="printer: its plan symbol, and the 3D preview of the same source"> | the machine, the scanner lid with its hinge line at the back, the paper exit, and the **control panel** with its display at the front | 600 × 650 | derived | |
| `server_rack` | <img src="../docs-site/public/catalogue/server_rack.png" width="240" height="90" loading="lazy" alt="server_rack: its plan symbol, and the 3D preview of the same source"> | a run of cabinets (one per 0.6 depths of width, one to eight), each with its rear and front door lines, its two mounting rails **dashed** behind the doors, and a handle on the front | 600 × 1000 | derived | |
| `workstation` · `desk_pod` | <img src="../docs-site/public/catalogue/workstation.png" width="240" height="90" loading="lazy" alt="workstation: its plan symbol, and the 3D preview of the same source"> | two rows of desks **back to back** with the privacy screen between them, the desk splits, a monitor on each desk, and the `dining_table` chairs tucked under them — one to four a side | — | free | |
| `potted_tree` · `indoor_tree` | <img src="../docs-site/public/catalogue/potted_tree.png" width="240" height="90" loading="lazy" alt="potted_tree: its plan symbol, and the 3D preview of the same source"> | a tree in a tub for indoors: a crown of sixteen lobes in the planting tint, the pot seen through it, four branches on the diagonals and the trunk — about 2 m tall where a `plant` is 1.1 m | — | symmetric |  |

A `sun_lounger` is aimed at the sun, and ArchLang has no sun model — the `site` layer names an
aspect, not a daylight measurement — so nothing here derives which way it points and nothing
warns about it. Say so with `rotate`.

The six commercial kinds take the drawing out of a house. Two things about them are decided
rather than obvious. **`meeting_table` follows `dining_table`'s rule that the footprint includes
its chairs** — the dimension a plan needs to check is the one you cannot pull a chair out of —
so a 2400 mm table is authored as roughly 3000 mm of footprint; it is drawn with an eased top,
which is what tells it from the square-topped dining table at a glance. And
**`treadmill` carries the largest `clearanceMm` in the catalogue, 900 mm**, because the run-off
space behind a user is the one thing a gym plan can be wrong about in a way that matters;
`dresser`, `vanity` and `filing_cabinet` carry 600, for a drawer or a chair.

`car` earns its place for the same reason `bench` does: it is drawn on real plans (a
carport, a driveway, a garage) and a model asked for one will write the word whether or
not the catalogue knows it. Its long axis is the driving direction, drawn top-to-bottom
like every other symbol's depth, so `rotate 90` parks it across a garage.

### Outdoor

Thirty-six families for what a site plan draws once the drawing leaves the building. They
live in their own module (`src/elements/glyphs-outdoor.ts`), drawn in the indoor symbols' line
language (outline in the symbol ink, detail in the fine pen, true curves), and follow one rule
the indoor tables do not: **planting is a canopy that masks the ground** — the tree, the
conifer, the shrub, the hedge and the palm are each one closed outline **filled with the lawn
tint**, so
the ground hatch under them is painted out and the crown reads as one mass.

| Kind (and aliases) | Plan and 3D preview | Symbol | Footprint | Facing | Wall |
|---|---|---|---|---|---|
| `tree` · `deciduous_tree` | <img src="../docs-site/public/catalogue/tree.png" width="240" height="90" loading="lazy" alt="tree: its plan symbol, and the 3D preview of the same source"> | a canopy scalloped into sixteen lobes and **filled with the lawn tint** (it masks the ground hatch under it), eight forked branches and the trunk | — | symmetric | |
| `conifer` · `pine` | <img src="../docs-site/public/catalogue/conifer.png" width="240" height="90" loading="lazy" alt="conifer: its plan symbol, and the 3D preview of the same source"> | a sixteen-point needled star canopy (notched to 0.6 of the crown) in the lawn tint, eight spokes and the tree's trunk | — | symmetric | |
| `shrub` · `bush` | <img src="../docs-site/public/catalogue/shrub.png" width="240" height="90" loading="lazy" alt="shrub: its plan symbol, and the 3D preview of the same source"> | a closed cloud of eight equal lobes in the lawn tint, with a smaller cloud of foliage inside | — | symmetric | |
| `hedge` | <img src="../docs-site/public/catalogue/hedge.png" width="240" height="90" loading="lazy" alt="hedge: its plan symbol, and the 3D preview of the same source"> | ONE continuous band in the lawn tint, **both** faces scalloped and both ends rounded, with the hidden stem line dashed down its middle, and **no box** | 2000 × 600 | free | |
| `bbq` · `grill` · `barbecue` | <img src="../docs-site/public/catalogue/bbq.png" width="240" height="90" loading="lazy" alt="bbq: its plan symbol, and the 3D preview of the same source"> | a gas grill: the firebox with its barred grate, a **shelf each side**, and three control knobs on the front | 1200 × 600 | derived | |
| `outdoor_table` · `patio_table` | <img src="../docs-site/public/catalogue/outdoor_table.png" width="240" height="90" loading="lazy" alt="outdoor_table: its plan symbol, and the 3D preview of the same source"> | the dining table's language — the top inside a chair band, chairs tucked under it — round with four chairs when near-square, rectangular with chairs down the sides otherwise, and the parasol hole | — | symmetric | |
| `outdoor_chair` · `patio_chair` | <img src="../docs-site/public/catalogue/outdoor_chair.png" width="240" height="90" loading="lazy" alt="outdoor_chair: its plan symbol, and the 3D preview of the same source"> | the dining chair's seat and backrest with an **arm** down each side and slat joints across the seat | — | free | |
| `umbrella` · `parasol` | <img src="../docs-site/public/catalogue/umbrella.png" width="240" height="90" loading="lazy" alt="umbrella: its plan symbol, and the 3D preview of the same source"> | an eight-panel canopy sagging between its ribs, the ribs, and the pole | — | symmetric | |
| `bicycle` · `bike` | <img src="../docs-site/public/catalogue/bicycle.png" width="240" height="90" loading="lazy" alt="bicycle: its plan symbol, and the 3D preview of the same source"> | from above: two narrow **tyres** in line, one top tube from under the saddle to the bar, the saddle **tapering** from a broad round back to a short nose, the handlebar across the front tyre with its **ends swept back** towards the rider, and the cranks with their rounded pedals | — | free | |
| `motorcycle` | <img src="../docs-site/public/catalogue/motorcycle.png" width="240" height="90" loading="lazy" alt="motorcycle: its plan symbol, and the 3D preview of the same source"> | from above: the two tyres (the rear wider), the body narrowing to tail and headstock over them, the seat, the tank, and the handlebar with its mirrors | — | free | |
| `hot_tub` · `spa` | <img src="../docs-site/public/catalogue/hot_tub.png" width="240" height="90" loading="lazy" alt="hot_tub: its plan symbol, and the 3D preview of the same source"> | the rounded shell, the water, the moulded bench round a sunken footwell, and a seat division mid-side | — | symmetric | |
| `swing` · `swing_set` | <img src="../docs-site/public/catalogue/swing.png" width="240" height="90" loading="lazy" alt="swing: its plan symbol, and the 3D preview of the same source"> | the top beam, an A-frame splaying to two feet at each end, and two seats hung on their chains | — | free | |
| `trampoline` | <img src="../docs-site/public/catalogue/trampoline.png" width="240" height="90" loading="lazy" alt="trampoline: its plan symbol, and the 3D preview of the same source"> | the padded frame, the mat, and twenty-four springs across the narrow band between them | — | symmetric | |
| `bin` · `wheelie_bin` | <img src="../docs-site/public/catalogue/bin.png" width="240" height="90" loading="lazy" alt="bin: its plan symbol, and the 3D preview of the same source"> | the body, its lid, the handle along the hinged back edge, and the grip at the front | 600 × 700 | derived | |
| `mailbox` · `letterbox` | <img src="../docs-site/public/catalogue/mailbox.png" width="240" height="90" loading="lazy" alt="mailbox: its plan symbol, and the 3D preview of the same source"> | the box with its flap, and the flag beside it | 400 × 300 | derived | |
| `ev_charger` | <img src="../docs-site/public/catalogue/ev_charger.png" width="240" height="90" loading="lazy" alt="ev_charger: its plan symbol, and the 3D preview of the same source"> | the pedestal against the back edge with its display, and the cable — a **true arc** — with its plug | 400 × 300 | derived | |
| `pergola` | <img src="../docs-site/public/catalogue/pergola.png" width="240" height="90" loading="lazy" alt="pergola: its plan symbol, and the 3D preview of the same source"> | the overhead frame and a rafter grid, **dashed** and unfilled, on four **solid** posts | — | symmetric | |
| `sandpit` · `sandbox` | <img src="../docs-site/public/catalogue/sandpit.png" width="240" height="90" loading="lazy" alt="sandpit: its plan symbol, and the 3D preview of the same source"> | the timber frame, a plain sand field, and a corner seat board in each corner | — | symmetric | |
| `fire_pit` | <img src="../docs-site/public/catalogue/fire_pit.png" width="240" height="90" loading="lazy" alt="fire_pit: its plan symbol, and the 3D preview of the same source"> | the stone surround with its joints, the fire bowl, four logs and the embers | — | symmetric | |
| `shed` · `garden_shed` | <img src="../docs-site/public/catalogue/shed.png" width="240" height="90" loading="lazy" alt="shed: its plan symbol, and the 3D preview of the same source"> | the walls with a pair of doors swung in from the front, the floor, and a **dashed** roof ridge | 2400 × 1800 | derived | |
| `clothesline` · `washing_line` | <img src="../docs-site/public/catalogue/clothesline.png" width="240" height="90" loading="lazy" alt="clothesline: its plan symbol, and the 3D preview of the same source"> | a T-post at each end of the run with four lines strung between the arms | — | free | |
| `palm` · `palm_tree` | <img src="../docs-site/public/catalogue/palm.png" width="240" height="90" loading="lazy" alt="palm: its plan symbol, and the 3D preview of the same source"> | a crown of eight long pointed **fronds**, one closed outline in the lawn tint, each with its midrib and two pairs of leaflets, round the trunk | — | symmetric | |
| `flower_bed` · `planting_bed` | <img src="../docs-site/public/catalogue/flower_bed.png" width="240" height="90" loading="lazy" alt="flower_bed: its plan symbol, and the 3D preview of the same source"> | the bed with its edging, and two rows of six-petal **flowers** in the lawn tint along its own long axis | 2000 × 800 | free | |
| `boulder` · `rock` | <img src="../docs-site/public/catalogue/boulder.png" width="240" height="90" loading="lazy" alt="boulder: its plan symbol, and the 3D preview of the same source"> | a faceted outline with a broad base, and the three ridges that run from its crown | — | free | |
| `picnic_table` | <img src="../docs-site/public/catalogue/picnic_table.png" width="240" height="90" loading="lazy" alt="picnic_table: its plan symbol, and the 3D preview of the same source"> | the top with its board joints, a **bench along each long side**, and the end frames crossing between them | 1800 × 1500 | free | |
| `slide` · `playground_slide` | <img src="../docs-site/public/catalogue/slide.png" width="240" height="90" loading="lazy" alt="slide: its plan symbol, and the 3D preview of the same source"> | the **chute** with its bed and its rounded run-out lip, the platform at its head, and the ladder up to it | 800 × 3000 | derived | |
| `bollard` | <img src="../docs-site/public/catalogue/bollard.png" width="240" height="90" loading="lazy" alt="bollard: its plan symbol, and the 3D preview of the same source"> | the post from above: its body, the cap's chamfer ring and its centre | 200 × 200 | symmetric | |
| `bike_rack` · `cycle_stand` | <img src="../docs-site/public/catalogue/bike_rack.png" width="240" height="90" loading="lazy" alt="bike_rack: its plan symbol, and the 3D preview of the same source"> | a row of Sheffield **hoops** across the run, one per short side of run (one to ten), each with a base plate at both feet | 2000 × 800 | free | |
| `raised_bed` · `vegetable_bed` | <img src="../docs-site/public/catalogue/raised_bed.png" width="240" height="90" loading="lazy" alt="raised_bed: its plan symbol, and the 3D preview of the same source"> | the timber frame with a **post in each corner**, the soil, and two rows of seedlings along its long axis | 2400 × 1200 | free | |
| `pool` · `swimming_pool` · `plunge_pool` | <img src="../docs-site/public/catalogue/pool.png" width="240" height="90" loading="lazy" alt="pool: its plan symbol, and the 3D preview of the same source"> | a pool as **one object**: the coping, the water inside it and the tile line under the water's edge | — | symmetric |  |
| `garden_gate` · `yard_gate` | <img src="../docs-site/public/catalogue/garden_gate.png" width="240" height="90" loading="lazy" alt="garden_gate: its plan symbol, and the 3D preview of the same source"> | a pair of leaves closed along the back edge, the joint where they meet, a post at each end, and each leaf's swing into the footprint | — | free |  |
| `gazebo` · `pavilion` · `garden_pavilion` | <img src="../docs-site/public/catalogue/gazebo.png" width="240" height="90" loading="lazy" alt="gazebo: its plan symbol, and the 3D preview of the same source"> | the roof **dashed** with its four hips to the apex, the deck under it as an outline (the furniture in it reads through), and four **solid** posts | — | symmetric |  |
| `greenhouse` · `glasshouse` | <img src="../docs-site/public/catalogue/greenhouse.png" width="240" height="90" loading="lazy" alt="greenhouse: its plan symbol, and the 3D preview of the same source"> | the frame of its walls and the glass inside it, as unfilled outlines (the benches and pots in it read through), and — **dashed**, above the cut plane — the ridge along its own long axis and the glazing bars across it | — | free |  |
| `climber` · `climbing_plant` | <img src="../docs-site/public/catalogue/climber.png" width="240" height="90" loading="lazy" alt="climber: its plan symbol, and the 3D preview of the same source"> | a climbing plant on its trellis: the foliage in the lawn tint, scalloped along its front, the trellis rail on the wall edge and the stems into the leaves | 1200 × 300 | derived |  |
| `bamboo` | <img src="../docs-site/public/catalogue/bamboo.png" width="240" height="90" loading="lazy" alt="bamboo: its plan symbol, and the 3D preview of the same source"> | a clump along its own long axis in the lawn tint, with two rows of culms seen end on | 2000 × 600 | free |  |
| `stepping_stones` | <img src="../docs-site/public/catalogue/stepping_stones.png" width="240" height="90" loading="lazy" alt="stepping_stones: its plan symbol, and the 3D preview of the same source"> | a path of flat stones along its own long axis, one per 1.2 widths of run (two to twenty-four), the gaps between them equal | — | free |  |

**Nothing out here carries `requiresWall`, and that is a decision.** The flag means services —
supply, waste, venting, or hanging off a wall by definition — and
[`W_FIXTURE_FLOATING`](error-codes.md)'s own remedy line says "supply/waste/venting runs in the
wall". Two kinds tempt you to set it anyway and both are wrong: a `hot_tub` is genuinely plumbed
and is still set *down* on a deck and fed from below, so a tub in the middle of a terrace is the
normal arrangement; an `ev_charger` is genuinely wired and is as often on a free-standing bollard
as on a wall. Outdoors the wall is the exception.

**`bbq` is the only outdoor kind with a frontal clearance** (900 mm — the standing room a cook
needs at an open grill). The hot tub deliberately has none: it is symmetric, so it has no front
to measure one from. The barbecue's back is the **top** edge, this module's convention — the
knobs are on the bottom, where the cook stands, so the top is the edge that goes against a wall
or fence.

The `shrub` and the `hedge` are each **one closed loop of arcs** — no straight run and no box
(a box around a hedge makes it read as a tray), and no gap between the arcs, which is what lets
them carry the lawn tint.

The **dashed** marks follow one convention every time — *above the cut plane or hidden*, the
rule `upper_cabinet` follows indoors and the one `roof` and `void` ship: the `pergola`'s frame
and rafters (its posts are cut, so they are solid), the `shed`'s roof ridge, the `gazebo`'s roof
and hips, the `greenhouse`'s ridge and glazing bars, and the `hedge`'s stem line under its foliage.

The seven `directional` kinds (`bbq`, `bin`, `mailbox`, `ev_charger`, `shed`, `slide`, `climber`)
are the ones you would write `against wall` or `anchor` about, and they carry a footprint, as do
the runs (`hedge`, `flower_bed`, `raised_bed`, `bike_rack`, `bamboo`), the `picnic_table` and the
`bollard` — so
`furniture shed against wall fence` needs no `size`.
`outdoor_chair` is deliberately **free**, for the reason every other seat in the catalogue is:
seating is arranged, not installed.

**A `garden_gate` is a piece, not a door in a fence.** A `fence` takes no `door`, and the bare word
`gate` is kept for a gate in a fence line, which the language defers by name. Write the fence as two
runs with a gap between them, and stand the gate in the gap with `at` and `rotate`; its depth is the
leaves' swing. It is a way through on the ground: a fence drawn along its back edge is open where it
stands, so a door onto the lawn behind is [still a way in](language-reference.md#it-is-not-a-room-and-it-obstructs-nothing).

**A `pool` is an object with its coping, not a ground surface**: an `outdoor water` region is still
the water surface it was. In the 3D preview the water is a slab at grade inside the coping, never
dug below it (the ground is drawn at floor level and would hide it), and the 3D ledger says so.
The `gazebo`'s roof is part of the piece's own drawing and its own 3D geometry, not a `roof`
element. A `climber` is the seventh wall-mounted kind: its trellis is fixed to the wall by its
back, so standing it end-on to a wall is flagged as the wrong way round, as a radiator would be.

## How a symbol is drawn

**Two tones, two pens.** A symbol's OUTLINE is drawn with the thin pen in a derived symbol
ink — `furnitureStroke` mixed three sevenths of the way toward the wall ink, so it reads at
4.5:1 or better on the room fill in every shipped theme — and its DETAIL (cushion joints,
pillows, burners, drains) with the finest pen, 0.13 mm on a sheet, in `furnitureStroke`
itself. Stairs, lifts and escalators follow the same two tones, but every line of them is the
thin pen. On the plan, `style furniture { stroke "#…" }` sets the detail tone and the outline
follows it in the same hue, and a named
colour (`stroke "teal"`) is used for both; the legend's swatches are drawn in the plan's theme
and do not pick up a `style furniture` override. The labelled rectangle of an uncatalogued
word is not a symbol and keeps `furnitureStroke`.

**Back on top.** Every symbol is drawn with the side that goes against a wall along the
**top** edge of its footprint, then quarter-turned about the footprint centre. So
`rotate 0` faces the back **north**, `90` east, `180` south, `270` west. Orient by the
wall the piece sits against, or let **`against wall`** / **`in <room> anchor <edge>`**
do it for you.

**A drawn symbol ignores its `label`.** The label stays in `describe().furniture[].label`.
Add [`schedule fixtures`](language-reference.md#sheet-tables--room-schedule--legend) to list
it beside the family and count on the sheet. Write `in <room>` to group the piece under
that room, otherwise it appears under `-`. Two beds with `in guest` and `label "Guest"`
share a row with a count of 2. The table skips the `floor_lamp` family. A custom category
such as `table_lamp` is still listed.
An uncatalogued piece such as `furniture hammock at … label "Hammock"` still draws a
rectangle with its label inside when it fits.

An unlabelled word that is close to a catalogued kind (`furniture grand_pianno`) raises `W_UNKNOWN_FURNITURE`,
which names the kind it is near and offers it as a fix that `archlang fix --unsafe` applies (plain
`archlang fix` leaves it, since the word may be a piece of your own and the kind names the auto id; the fix
re-prints the whole statement in canonical form, so comments inside a multi-line statement are
dropped); a `label` marks the piece as your own and keeps it quiet.

**A `rug` is an UNDERLAY, and it is the only kind that is.** An underlay lies flat on the
floor: furniture stands on it and people walk over it. The drawing honours that in two ways,
and four rules read the same fact — every one of them declining a check rather than adding one.

- **It is drawn first, under every other piece of furniture**, whatever order the statements
  are in: a `rug` written *after* the sofa standing on it renders exactly as if it had been
  written before, so the sofa's body covers the rug's lines instead of the lines running across
  the seat. Two rugs keep their own order.
- **It is drawn with no fill at all** — the only floor-level symbol that is (`upper_cabinet` and
  `range_hood`, above the cut, are the others) — so it hides nothing even where no piece stands
  on it, and every line of it is in the **detail pen**: it has no outline-weight edge, so it
  reads as a floor finish, subordinate to the furniture's outlines.
- **A piece standing on it is not an overlap.** `W_FURNITURE_OVERLAP` skips an
  underlay-and-not-an-underlay pair. Two rugs overlapping *each other* still warn — one rug
  half over another is a drawing mistake, and nothing about walking on them says otherwise.
- **It never blocks a fixture's use-space.** A rug reaching under the basin is not what
  `W_FURN_CLEARANCE` is about; you stand on it.
- **It never blocks a route.** Both walkability models — the whole-plan circulation grid
  behind `archlang describe --json`'s `circulation` block and the per-room flood fill behind
  `W_ROOM_NO_CLEAR_PATH` — drop it before they inflate anything by a body radius, so a rug
  across the only way into a room does not seal that room off.

[`W_FURNITURE_WALL_COLLISION`](error-codes.md) deliberately still applies: what you can walk
on has no bearing on whether it is drawn inside the plaster. The **door** rules
(`W_SWING_OBSTRUCTED`, `W_DOORWAY_BLOCKED`) do not yet know about underlays either, so a rug
in a doorway is still reported today.

**Several symbols read their own footprint and change what they draw** (`fridge`, `oven`,
`island`, `kitchen_sink` and `outdoor_table` too); two worth spelling out follow. No branch looks
at the category word, because the shape is the honest datum:

- **`basin`** draws **two** bowls, at the quarter points, once the slab is at least
  **2.2** times as wide as it is deep — the vanity convention. Below that it draws one,
  centred.
- **`bed`** / `double_bed` draw **two** pillows once the mattress aspect (`w / h`)
  reaches **0.6**, and one below it. On a 2000-long bed that falls at exactly the
  conventional 1200 mm single/double split, so `furniture bed … size 1500x2000` draws the
  double it plainly is and a `double_bed` squeezed to 900 draws the single it has become.

**A dashed outline means ABOVE THE CUT PLANE, or HIDDEN inside a closed piece.** A floor plan
is a horizontal section, so anything that sits above the cut is drawn dashed — present, but not
cut — and unfilled, so whatever it overhangs still reads through it. `upper_cabinet` is dashed
in its entirety because a wall cabinet hangs above the counter; a `bunk_bed`'s **upper deck** is
dashed for the same reason, and drawing it solid would claim the room has two mattresses of
floor area; a `vanity`'s **mirror band** is dashed because the mirror stands on the table. A part
of a piece is dashed on the same terms: a `wardrobe`'s **hanging rail** (above the cut, behind its
closed doors), a `desk`'s **drawer pedestal** (under the top) and an `office_chair`'s **five-star
base** (under the seat) are drawn dashed over the surface that hides them. It is
the same convention `roof`, `void` and the outdoor `pergola` and `shed` ridge follow, through
one shared `dashedPattern()` helper. There is no syntax for saying "draw this piece above the
cut plane" — a kind is dashed because of what it is.

**`dining_table`'s footprint includes its chairs.** `furniture dining_table … size WxH`
declares the whole **eating zone**: the table is the inner rectangle inside a chair-zone
band, and the seats are drawn in that band. That is the dimension a plan needs to check —
a table you cannot pull a chair out of is not a table that fits — so a 1200 mm table is
authored as roughly 2400 mm of footprint. Each long side seats one chair per 2.2 band
depths of table, up to four, and each end seats one; a chair is tucked under the top by 30%
of its depth, so the seats meet the table rather than float beside it. A square table seats
one a side — the four-seater — and stays the same drawing under a quarter-turn.

**The ASCII plan shows none of this.** `archlang compile -f txt` (and `archlang preview --ascii`)
reduces each piece to a **single uppercase letter** at its centre — the first letter of
its category — because a character grid has no room for a symbol. The CLI turns on the
`annotate` metadata the text backend needs to recover a category, so this works out of the
box; a *library* caller passing a Scene built without `compile(src, { annotate: true })`
gets no marker at all for a drawn piece.

## Plain boxes for your own symbols

`compile(source, { plainFurniture: true })` draws each piece as its box: the rectangle, or the
outline of a `polygon`, at its size, place and turn. The plan, `describe()` and `lint()` stay as
they are, so the checks still know what every piece is. SVG, DXF and PDF all follow it.

- A written `label` is drawn where it fits, as on a word the catalogue does not know.
- What hangs above the floor (a wall cabinet, a hood, a wall-mounted air conditioner, wall art or a
  mirror) is a dashed box with no fill, so it does not hide what is under it. A mirror's own symbol is
  solid and filled; only its plain box is dashed.
- A rug, and a piece whose symbol leaves most of its rectangle free, is a box with no fill, so what
  stands on or in it shows: `pergola`, `gazebo`, `greenhouse`, `swing`, `clothesline`, `garden_gate`,
  `bike_rack`, `bicycle`, `motorcycle`, `folding_screen`, `coat_rack`, `towel_rail`, `ev_charger`,
  `office_chair`, `stool`, `palm` and `conifer`, and their other names. So is `stepping_stones`.
- An L-shaped sofa (`sofa_l`, `corner_sofa`) or `reception_desk` is its whole rectangle, also with no fill: the
  empty corner is inside the box, and what stands there stays in view.
- Every other box is filled, and covers what is written before it also where the symbol would not (the
  corners around a round tree).
- A piece written as a `polygon` keeps the outline, fill and label it has without the option.
- The stools of an island's `seating` are boxes too. With `annotate` they carry the island's own
  `data-arch-id`, and the first box with that id is the island itself.
- `legend all` lists no furniture, since no symbol is drawn.
- In DXF a rectangle of a catalogued kind, without stools and with no label drawn, is still a block named
  for its kind and size, turned with the piece. Anything else is a flat outline, with its label.
- A room's name may stand elsewhere, since it keeps clear of what is drawn.

A box does not show which way the piece faces. With `annotate`, each box carries the piece's id in
`data-arch-id`. `describe().furniture` gives that id its `rotate`: 0 when absent, which is the back
at the top of the page, then clockwise. The front is opposite, though visitors come to a
`reception_desk` at its back. The first two points of a rectangle are also
the two ends of its back. Plan JSON (`planToJson`) gives `x`, `y`, `width`, `height` and `rotate`,
and `mirror: true` for a piece that is handed the other way. A `polygon` has no front.

## Sizes: catalogued footprints and the fixture library

The **Footprint** column above is what every placement uses when you omit `size`, so the
common case has no numbers in it at all:

```arch static
furniture stove        against wall w_west offset 1200 in r_kitchen
furniture kitchen_sink against wall w_west offset 2000 in r_kitchen
furniture fridge       against wall w_west offset 2800 in r_kitchen
furniture wc           in r_bath anchor right flush
furniture basin        at (5200,600)
```

`against` reads it as `along × depth`. `at (x,y)` and `in <room>` take a plan `w × h`, so they
read it at the piece's quarter-turn: back north at `rotate 0`, turned by a written `rotate`, or,
under `anchor <edge>` for a kind whose facing means something and with no `rotate` or `facing`
written, laid along the one walled edge the anchor names (the rule is under
[the placement modes](#three-placement-modes)). A kind with no footprint needs an explicit `size` under every
placement ([`E_FURN_SIZE`](error-codes.md)).

### The sizes as data

A program that places furniture can read the catalogue's figures before it writes a plan:

```sh
archlang manifest --fixtures --json
```

In JavaScript, `fixtureSizes()` returns the same object. Both are read from the catalogue the compiler and `lint`
use. There is one row a word, in `fixtures`:

```json
{ "category": "toilet", "alias_of": "wc", "default_size": { "along": 400, "depth": 700 }, "front_clear": 450, "sits": "floor", "long_side": "depth" }
```

| Field | Meaning |
|---|---|
| `default_size` | the footprint used when `size` is left out: `along` the back, `depth` out from it, in mm. `null` when the kind has none and `size` must be written |
| `front_clear` | the clear floor [`W_FURN_CLEARANCE`](error-codes.md) asks in front by default, on the side opposite the back. `null` when it asks none. A lint profile can set another figure |
| `sits` | where the piece is in height: an `underlay`, which other pieces stand on (a rug); `hung` on the wall at the height the plan is cut at, with room for a low unit under it (a `tv`); `overhead`, above that height (a wall cabinet, an extract hood); or `floor`, for every other word: it is not marked as off the floor, and the overlap check takes it as standing there. That is no claim that it does: a `urinal`, a `whiteboard` and a `towel_rail` hang on a wall and read `floor`. Pieces with different values can share a place where [`W_FURNITURE_OVERLAP`](error-codes.md) allows it. It is no height in mm, and says nothing of whether the piece is fixed |
| `long_side` | the side that is the longer one in every model. A size with the other side longer by 5 to 4 or more is [`W_FOOTPRINT_TRANSPOSED`](error-codes.md). Absent for a kind sold in both shapes |
| `smallest` | the least `length` and `width` before [`W_BED_UNDERSIZED`](error-codes.md). Only some beds have it: the catalogue sets no other least or greatest size |
| `alias_of` | the first name of the family, when this word is another name for it |

`size_limits` holds for every kind: each side is more than `over` and at most `up_to` mm.

Every size here is the one before the plan's `grid` rounds it, and the limits are checked after. On `grid 50` a written
side of 20 becomes 0, which is refused ([`E_FURN_SIZE`](error-codes.md)), and the default 80 of a kind becomes 100.

### The fixture libraries

Two importable libraries package the standard pieces at typical residential sizes, for
when you would rather call a component than write a footprint:

```arch static
import "lib/fixtures.arch": wc, basin, shower, bathtub, kitchen_sink, counter, fridge
import "lib/furniture.arch": bed, double_bed, sofa, desk, wardrobe

wc(6200, 4600)
basin(5200, 4450)
shower(6000, 5000)
```

| Library | Components |
|---------|------------|
| `lib/fixtures.arch` | `wc` 400 × 700 · `basin` 600 × 450 · `shower` 900 × 900 · `bathtub` 1700 × 700 · `kitchen_sink` 800 × 600 · `counter` 600 × 600 · `fridge` 600 × 650 |
| `lib/furniture.arch` | `bed` 1500 × 2000 · `double_bed` 1800 × 2000 · `nightstand` 450 × 400 · `wardrobe` 1800 × 600 · `sofa` 2000 × 900 · `sofa_l` 2600 × 1600 · `rug` 2000 × 1400 · `armchair` 900 × 850 · `coffee_table` 1100 × 600 · `tv_unit` 1500 × 450 · `dining_table` 2400 × 2000 · `desk` 1400 × 700 · `bookshelf` 900 × 300 · `piano` 1500 × 1500 · `sun_lounger` 700 × 1900 · `stove` 600 × 600 · `washer` 600 × 600 |

Imports need a filesystem, so they work from the CLI and the library but not in the
browser playground — the flagship `examples/studio.arch` uses inline `furniture` for
exactly this reason. `examples/furnished-flat.arch` is the worked example: a two-bedroom
flat furnished with thirty-eight of the hundred and twenty families across all five domains,
`archlang validate --strict` clean.

## Furnishing empty rooms — `archlang finish`

`archlang finish plan.arch` furnishes the rooms that hold no furniture, then completes the sheet
(`--only furnish` runs the first step alone). It is an explicit source transform
([ADR 0025](adr/0025-furnish-as-explicit-transform.md)): `compile` never adds a piece. The room's
use comes from `uses`, else from its label. A room with several uses gets the union, the wall
fixtures first. The table describes the rooms of a dwelling.

| Room use | Pieces, in the order they are placed |
|---|---|
| `bedroom` | `bed` 1500 × 2000, then 900 × 2000 · `wardrobe` 1800 × 600, then 1200 × 600 (optional) |
| `living` | `sofa` 2000 × 900, then 1600 × 900 · `coffee_table` 1000 × 600 (optional) |
| `dining` | `dining_table` 1800 × 1500, then 1400 × 1300 |
| `office` | `desk` 1400 × 700, then 1200 × 600 · `office_chair` 500 × 500 (optional) |
| `kitchen` | `kitchen_sink` · `stove` · `counter` or `worktop` 600 × 600, then 400 × 600 · `fridge` (optional) |
| `bath` | `wc` · `basin` · `bathtub` or `shower` (optional) |
| `wc` | `wc` · `basin` |

Sizes are along the wall × into the room, in mm; a piece with no size uses its catalogued
footprint. A room of any other use (`hall`, `circulation`, `entry`, `storage`, `garage`,
`utility`) or of no known use gets no piece: `utility` does not say laundry, and a plant room
carries the tag too. It is still named in `unresolved`, so that list holds every room left
empty: with the use that has no row, or, when neither `uses` nor the label or id names one, with
the uses that would furnish it. Such a note carries `scope: "outside-table"` and asks nothing of
the author unless the room should hold furniture. A room larger than 100 m² is not a dwelling
room; it is named in `unresolved` and left as it is.

A use's wall fixtures form one run: the stove next to the sink, the worktop next to the stove and
the fridge next to the worktop, on one wall. A worktop with no room left in the run stands against
another wall (the other leg of an L, or across a galley), a 400 mm module when 600 does not fit. A
use whose required pieces cannot be placed together is left out whole and named in `unresolved`.

Once a room's pieces are proposed, `finish` tries them once more as an upgrade, kept only when it
holds every piece the first layout holds and raises no code the first layout does not. A kitchen's
run becomes sink, worktop, stove, a second worktop, then the fridge, so a cook has a landing either
side of the hob (the NKBA Kitchen Planning Guidelines, guideline 17, ask 12 in, 305 mm, on one side
and 15 in, 381 mm, on the other; either module is a full landing). Where the room cannot hold that
run with every piece of the first layout, the fridge included, the first layout is written as it
was. When that first layout leaves the hob short of a landing (`W_HOB_NO_LANDING`), two more
layouts are tried: the same run without the optional pieces the first layout left out, and the
hob's run laid first (worktop, hob, worktop, at each place the room's walls offer one) with the
sink and the other pieces round it. The first one the never-worse check accepts is written; the
second worktop is then the one piece a room may hold past the table's eight. A kitchen furnished
one piece at a time is tried the same way. If none of these layouts fits a worktop on
each side of the hob, `finish` keeps the first layout. The room's `unresolved` note names
`W_HOB_NO_LANDING`. The check for missing furniture (`W_ROOM_MISSING_DEFINING`) is
described below.

**Bed against a window.** In a narrow bedroom the window wall may be the only place
a bed fits. `finish` tries the 1500 mm bed even beside a window before it tries the
900 mm bed. The narrower bed might still fit against a solid wall.

A WC stands with its centreline at least as far from each side face as `W_WC_SIDE_CLEARANCE`
asks under `accessibility-advisory` (450 mm; [analysis](analysis.md)), the strictest ruleset the
never-worse check holds. A bathroom or WC that the pieces,
placed one at a time, would leave empty is tried as whole sets: each position of the pan, with
the basin and the bath or shower completed around it, the basin also tried against the end of a
door's approach or of the floor kept in front of the pan. The first set the check accepts is
written; a room that no set fits stays empty, with the reason. The same upgrade keeps the access
zone in front of a pan clear, 1100 mm deep from its front and 350 mm either side of its centreline
(Approved Document M vol 1, Diagram 2.5), up to the nearest wall in it; a basin or a shower may
stand in it. It moves a bathtub out of the zone where the room holds every piece elsewhere, and
otherwise leaves the first layout as it was.

- **Fill only.** A room gains pieces only when nothing stands on its floor and nothing is
  declared `in` it. A piece stands on a room's floor when its footprint reaches it; a piece
  declared `in` another room must reach more than 100 mm onto it, the overhang
  `W_FIXTURE_WRONG_ROOM` allows at a wall. Nothing authored is moved, resized or deleted.
  - A room that holds some pieces but lacks one its use requires (a living room with a lamp
    and no sofa) is named in `unresolved` with the missing pieces, and is not filled. A piece
    that does the job counts: a `double_bed` for a `bed`, and a `urinal` or a `squat_wc` for a `wc` in any
    wet room, a dwelling bathroom included.
  - `finish` and `lint` ask for different pieces, both read from the table above. `finish` names
    each piece the table does not mark optional. `W_ROOM_MISSING_DEFINING` warns only where the
    piece that makes the room what it is is missing. So `finish` names a `sofa` or a `desk` that
    `lint` never asks for, and a `basin` that `lint` does not miss when one stands in the next room.
    `lint` warns of a bathroom with no `bathtub` or `shower`, which the table marks optional because
    a small bathroom may have no space for one. `finish` names such a piece too, after its own list, as
    one `lint` also warns of, with that code in `codes`. So a furnished room with no note gets no
    `W_ROOM_MISSING_DEFINING` but one you marked with `expect`. This holds for that code alone: in a
    room called "Piano room", `lint` can ask for the piano (`W_LABEL_PIECE_MISSING`) and `finish` says
    nothing of it.
  - A room whose only pieces are declared `in` it but stand outside it is named in
    `unresolved` as holding no piece on its floor, with `W_FIXTURE_WRONG_ROOM`, and is not
    filled: fix the piece's position or its `in` first.
- **Relative placement.** A services fixture names its wall with `against wall <id> offset …`
  when it can. Without a writable wall id, as under `walls from rooms`, a kitchen run uses
  the room edge instead, for example `furniture kitchen_sink against k.top offset 500 in k`.
  The offset measures to the centre from the left end of a horizontal edge or the top of a
  vertical edge. There is no `side`. Each piece needs a wall across its full width. Several
  segments on the edge line can support one piece if their thicknesses agree and none of
  that span is declared `open between`.
  With both named and unnamed walls, `finish` can keep an anchor if the room edge cannot support the piece.
  In a shared room, fitting more kitchen pieces along a room edge can leave too little space for a dining table or sofa.
  A WC, basin or bath on an unnamed wall keeps its
  anchor. Free-standing pieces also use `in <room> anchor …`. The stage never writes `at (x,y)`.
- **Never worse.** The plan must still compile. `finish` tries another position if a
  checked diagnostic count increases. If a narrow walk warning persists, it also checks
  whether a walk to a room falls below the required width, gets narrower still or
  becomes blocked. It compares the clear width from each bedroom to its nearest
  bathroom even when the nearest bathroom changes.
  It checks the furniture and its reserved floor space against solid walls, including
  thin partitions and the wall below a window. Floor-level doors and cased openings
  leave gaps. If the wall check reaches its limit, the ordinary checks can miss a thin
  partition or the wall below a window.
  An optional piece such as a wardrobe can be left out without a note. A room it
  cannot furnish stays empty, with the reason in `unresolved`.
  The comparison uses the default rules and `accessibility-advisory`. It excludes
  drafting warnings and the residential-advisory profiles. The furnishing stage
  handles three warnings separately.
  - `W_ROOM_MISSING_DEFINING` is judged on the finished set of pieces for each use.
    If a defining piece cannot fit, `finish` omits that use's pieces. The room's
    `unresolved` note identifies the missing piece. It can name the omitted use
    without listing a code. For example, a kitchen-diner can keep its kitchen
    and still get this warning for a missing dining table.
  - `W_HOB_NO_LANDING` can remain in a furnished kitchen. The room's note in
    `unresolved` names the code if `finish` finds no layout with enough worktop
    space on both sides of the hob.
  - `W_BED_HEAD_AT_WINDOW` can be new when `finish` keeps a bed with its head
    against a window. This is allowed only if the `unresolved` note for the same
    room on the same storey names that code.
- **Scope.** Rectangular rooms, and polygons whose every edge is horizontal or vertical: a piece stands only on an outermost run or at a corner that is a vertex of the ring. A kitchen can name a polygon edge only when it identifies one run. A circle or a slanted polygon is reported in `unresolved` and left as it is. A room
  of a placed component is reported too: furnish the component, or write the piece yourself where
  the instance is placed, `furniture rug in u1.bed anchor center size 800x600 rotate 0`.
- **Voids, lifts and escalators.** A piece keeps off the storey's own `void`s, lift shafts and
  escalators, on a single-storey plan as on each storey of a plan with `level` blocks, and
  [`W_FURNITURE_ON_VOID`](error-codes.md#w_furniture_on_void) reports a piece that stands on one. A
  `void` on another storey takes no floor here.
- **Storeys.** A plan with `level` blocks is furnished storey by storey, by the rules of a
  single-storey plan. Each storey's statements go inside its own block, so `in <room>` and
  `against wall <id>` mean that storey's room and wall when the same id stands on another level. A
  piece keeps off a shaft's flights and landings, and a flight that passes through the floor from
  the storey above or below. The same checks and all three exceptions apply on each storey.
  Fewer warnings on one storey cannot offset an increase in a checked count on another.
  `changes` and `unresolved` entries carry the `level`.
- **Time.** Each check of the "never worse" gate compiles and lints the whole building, so `finish`
  takes longer as storeys are added, and it grows faster than the storey count. As one measurement,
  not a promise: `--only furnish` on the same floor of seven furnished rooms and a hall took about
  2 s for one storey, 17 s for four and between 34 s and 58 s for eight, on a busy machine.

## Furniture-aware lint rules

Placing fixtures meaningfully lets `archlang lint` reason about habitability. The
furniture and fixture rules (each documented in the [error catalog](error-codes.md)):

| Code | Flags |
|------|-------|
| `W_FIXTURE_FLOATING` | a **services** fixture — plumbed, vented, or hung off the wall (WC, basin, shower, bath, sink, counter, stove, fridge, dishwasher, washer, dryer, upper cabinet) — placed away from any wall |
| `W_FIXTURE_BACK_TO_ROOM` | a piece that *is* against a wall but faces the wrong way — its back (cistern, tap, nosing, headboard, wardrobe door line, bookshelf's open face) turned to the room. Carries a `rotate` fix when one edge is unambiguously the back. Arranged seating never trips it, nor does a piece standing side-on or end-on: one that touches the wall only with a side or an end its footprint rules out as a back, its front off the wall too (a bed lengthwise along it, a wardrobe end-on), unless it is a services or wall-mounted piece (radiator, fireplace, TV, EV charger). Write that layout `at` or `in <room> anchor <edge> flush` with a `rotate`, since `against` always backs a piece onto the wall. A `reception_desk` is read the other way round: it warns when the side visitors come to is at a wall, unless people are served through that wall, over a low one (up to 1200 mm) or through a cased opening or an inside window |
| `W_FIXTURE_WRONG_ROOM` | a piece declared `in <room>` whose **footprint** does not sit on that room's floor (100 mm of overhang is allowed — a room edge is a wall centreline) |
| `W_FURNITURE_OVERLAP` | two pieces overlapping by more than 1 mm on both axes — **except** pieces at different heights, which is the arrangement: an underlay and a piece standing on it (a sofa on a rug), a piece that hangs on the wall above the cut plane (`upper_cabinet`, `mirror`, `range_hood`, `wall_ac`, `wall_art`) and what stands under it (a hood over a hob), and a wall-hung `tv` over a low unit (a sideboard, a chest of drawers). A `tv` over anything else still warns, a fireplace or a `tv_unit` (whose standard symbol draws its own TV) included. A roofed garden piece (a `pergola`, `gazebo`, `umbrella`, `greenhouse` or `shed`) counts as standing on the ground, so a table under one warns: write `expect W_FURNITURE_OVERLAP reason "…"` before the later of the two when that is meant. Also a piece, other than an underlay, drawn 1 mm or more into the part of a `column` that stands clear of the walls, whatever height it hangs at. `repair` moves no piece off a column: it names it in `unresolved` |
| `W_FURN_CLEARANCE` | furniture blocks the space in front of a fixture. A kitchen sink, basin, WC or squat WC also needs clearance from a washer, dryer, dishwasher, fridge or stove, unless walls hide it completely. Another sanitary fixture, a worktop or a `column` counts only when it stands at the middle of the front and leaves less than 330 mm there (`frontBodyDepthMm`), so a compact bathroom or a galley kitchen stays quiet. Pieces and columns that touch are read as one. At a WC or squat WC an edge on the centreline counts; at a sink or basin the piece must pass the middle. Where a curved wall crosses the middle of the space, no other sanitary fixture or worktop there is judged; an appliance or a `column` is not judged where a curved wall could hide the whole of it (`curved-front-wall` in the coverage report). Underlays and overhead pieces are exempt. If the sink, basin or WC overlaps the blocker, that pair gets only `W_FURNITURE_OVERLAP` |
| `W_ROOM_NO_FIXTURE` | a bath / WC / kitchen room with none of the relevant fixtures |
| `W_SWING_OBSTRUCTED` | a door leaf or swing arc sweeping onto a fixture or into a `column` |
| `W_FURN_CLEAR_FRONT` / `W_FURN_CLEAR_SIDES` | a declared `clear front` depth / a declared `clear sides`, `clear left` or `clear right` depth, or a `clear corners` area, with a solid piece, a wall body, a door swing or a column inside it. `W_FURN_CLEAR_FRONT` also judges the `clear behind` of an island's stools |
| `W_FURNITURE_ON_VOID` | a piece, a rug as much as a wardrobe, standing on a `void` of its own storey, a lift shaft or an escalator: there is no floor there |
| `W_ACCESSIBLE_WC_NO_SEAT` | a room whose label says accessible, holding a `squat_wc` and no `wc` |
| `W_SEAT_SPACING` | the stools of an island's `seating` with less than 600 mm of its side each (`seatPlaceWidthMm`) |
| `W_SEAT_FACING_AWAY` | a chair, office chair or outdoor chair within 600 mm of a table or desk whose front faces away from every one of them (`seatTableReachMm`) |
| `W_FOOTPRINT_TRANSPOSED` | a piece of a family that comes in one shape (`wc`, `bathtub`, `bed`, `sofa_l`, `bidet`, `mirror`, `bar_counter`, `bunk_bed`, `crib`, `loveseat`, `tv`, `treadmill`, `console_table`, `towel_rail`, `slide`, `whiteboard`, `hospital_bed`, `wall_ac`, `wall_art`, `squat_wc`) whose symbol frame has its long side where the catalogue footprint has its short one, by at least 5:4, so it draws turned a quarter: `sofa_l … size 900x2400` with no `rotate`. A family sold in both shapes (wardrobe, filing cabinet, locker, sink) is not judged |

These are **advisory** — facts and warnings, never an auto-arranger (see
[ADR 0005](adr/0005-no-invisible-architect.md)). See
[Analysis: describe & lint](analysis.md) for the full rule set and profiles.
