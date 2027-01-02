/**
 * Error catalogue: the furniture family. Furniture and fixture statements: sizes, rooms,
 * `against`/`flush`/`clear` and `facing`.
 *
 * Merged into `ERROR_CATALOG` by `mergeFamilies` in `src/error-catalog.ts`; each code is written once, as its key.
 */

import { defineEntries, e, w } from "./entry.js";

export const FURNITURE_ENTRIES = defineEntries({
  E_FURN_SIZE: e(
    "Furniture needs a positive size: written, or its kind's catalogued footprint.",
    "A furniture item's width or height evaluated to zero or a negative number (a catalogued footprint can snap to zero on a coarse `grid`), or it has no `size` and its kind has no catalogued footprint to default to (a kind with one may leave `size` out under any placement).",
    "Write a positive `size W x H`, for a kind with no footprint too; on a `grid`, keep each side at least half a grid step, or set a finer `grid`.",
    "furniture bed at (0,0) size 0x2000   # error",
    "furniture bed at (0,0) size 900x2000   # fixed: a positive size",
  ),
  E_FURN_POLYGON: e(
    "Furniture needs a simple polygon footprint with positive area.",
    "The snapped vertices are collinear, collapse to fewer than three effective vertices, or form a self-intersection.",
    "List at least three non-collinear vertices in perimeter order and use a finer grid if points snap together.",
    "furniture island polygon (0,0) (1000,0) (2000,0)",
    "furniture island polygon (0,0) (1000,0) (1000,1000)",
  ),
  E_FURN_ROOM: e(
    "Furniture placed `in` an unknown room.",
    "A furniture item names a room with `in <roomId>`, but no room has that id.",
    "Use the id of an existing `room id=…`, or drop the `in` clause.",
    "furniture bed at (0,0) size 1500x2000 in bedrm   # error: no room id=bedrm",
    "room id=bedrm at (0,0) size 4000x4000\nfurniture bed at (0,0) size 1500x2000 in bedrm   # fixed: the room exists",
  ),
  E_FURN_ROTATE: e(
    "Furniture rotation must be a quarter-turn.",
    "A furniture item's `rotate` must be a multiple of 90 degrees. Angles wrap at 360, so `rotate -90` and `rotate 270` give the same turn.",
    "Use a multiple of 90, e.g. `rotate 90`.",
    "furniture wc at (0,0) size 400x700 rotate 45   # error: not a quarter-turn",
    "furniture wc at (0,0) size 400x700 rotate 180   # fixed: a quarter-turn",
  ),
  E_FURN_AGAINST: e(
    "Invalid `against wall` or `against <room>.<edge>` fixture placement.",
    'A wall-anchored fixture references an unknown wall, omits `segment` on a multi-segment wall, omits `side`, sits on a non-axis-aligned segment, has an out-of-range offset, or also sets `rotate`. The compiler will not guess which wall/side/segment was meant. A `wall … between`/`wall … around` the rooms refused (its own error, ADR 0028 §4) has no body, so naming it raises this code too, saying the wall "could not be placed (see its own error)": fix that error first. `against <room>.<edge>` (ADR 0029 §2) raises it when the name is not a room edge, the offset is off the edge, `in <room>` names another room, or the wall on the edge is not one body on the line across the piece\'s whole span (a wall beside the line, a part-covered span, two thicknesses, or a run declared `open between`).',
    "Name an existing wall id, add `segment <n>` for multi-segment walls, give `side left|right` (when the message says its centre would lie outside the room on either side, write the `offset` the hint quotes instead: a `side` alone would put the piece in another room; the hint looks at walls and openings, not at other pieces or columns, nor, inside a placed component, at the walls outside it), keep the segment axis-aligned, and drop any explicit `rotate`. With `against <room>.<edge>`, keep the offset on the edge and move the piece to a span one wall covers, or place it `at (x,y)`.",
    "furniture wc against wall w1 side left size 400x700   # error if w1 is unknown or multi-segment",
    "wall id=w1 interior thickness 100 { (0,0) (3000,0) }\nfurniture wc against wall w1 side left size 400x700   # fixed: one straight segment",
  ),
  E_FURN_AGAINST_DEMOLISHED_WALL: e(
    "A piece of furniture backs onto a wall marked `status demolish`.",
    "A `wall … status demolish` (or a `walls from rooms … status demolish` statement) is a wall the remodel takes out: it is drawn, but it encloses nothing, hosts nothing and counts in no area. A piece placed `against wall <id>` naming it, or `against <room>.<edge>` where it is the only wall on the edge, would back onto a wall that is no longer there, so the plan contradicts itself. `against wall <category>` names only the walls of that category that stay, and raises this code when every one of them is coming out.",
    "Back the piece onto a wall that stays (`against wall <id>` naming it), place it `at (x,y)` or `in <room> anchor <edge>`, or keep the wall: `status existing` (or no `status` at all).",
    "wall id=p partition thickness 100 status demolish { (4000,0) (4000,5000) }\n  furniture wardrobe against wall p side left size 1200x600   # error: the wall is being demolished",
    "wall id=p partition thickness 100 { (4000,0) (4000,5000) }\n  furniture wardrobe against wall p side left size 1200x600   # fixed: the wall stays",
  ),
  E_FURN_BACK: e(
    "A piece cannot be drawn from its `back` line.",
    "`furniture <kind> back (x,y) (x,y)… depth <mm> [side left|right]` draws a piece from the line its back runs on. It works for `worktop` and `counter`, and for a word that is not a catalogued kind, which draws a plain outline. A sofa is refused for now: `sofa_l` is an L by itself. The line has two to six points and one to five segments. Each segment runs straight across or straight down the page, and the next one turns a right angle. A bend inward takes one `depth` off the front on each side of it: an end segment with one has to be longer than the `depth`, and a segment with one at both ends longer than twice the `depth`. A bend outward gives that back. No two parts of the piece may meet away from a shared corner. The points, `depth` and `side` say where the piece stands, how big it is and which way it faces, so `at`, `polygon`, `against`, `in … centered` or `anchor`, `size`, `rotate`, `facing`, `mirror` and `seating` are refused beside them.",
    "Follow the message: write the points it gives, make the short segment longer or the `depth` smaller, delete the clause it names, or draw the piece with `polygon`.",
    "furniture worktop back (100,2500) (100,100) (1300,100) (1300,2500) depth 600   # error: no floor between the arms",
    "furniture worktop back (100,2500) (100,100) (2300,100) (2300,2500) depth 600   # fixed: 1000 mm between the arms",
  ),
  E_FURN_FLUSH: e(
    "`flush` on a placement that touches no edge.",
    "`flush` measures `inset` from the inner face of the wall behind an *anchored edge*. A `centered` piece (or the equivalent `anchor center`) is pushed against no edge, so there is no wall face to measure from.",
    "Anchor the piece to the edge you want it flush with (`anchor bottom flush`, `anchor top-left flush`), or drop `flush` and keep it centred.",
    "furniture wc in bath centered flush size 400x700   # error: centred, so nothing to be flush with",
  ),
  E_FURN_CLEAR: e(
    "Invalid furniture `clear` clause.",
    "`clear front|sides|left|right <mm>` declares a depth the piece needs kept free (ADR 0029 §4). The depth must be a positive number of millimetres within the modelling range, and each zone is written at most once on a piece. `clear sides` is both sides, so it cannot stand beside `clear left` or `clear right`. `clear corners` takes no depth: it asks for the rectangle where `clear front` meets each side written, so it needs both. After a depth, `allow <kind> [within <mm>]` names a kind of piece that may stand in that zone. Name each kind once (an alias is the same kind). Use a positive `within`, and never on `front` or after `clear corners`. `allow any`, `allow door`, `allow wall` and `allow column` are refused. Door swings, walls and columns always count. A piece drawn from its `back` line takes `clear front` alone, which applies to every front: its open ends have no zone yet.",
    "Write one positive depth per zone, e.g. `clear front 600`, keep either `clear sides` or the sides one by one, write `clear front` and a side beside `clear corners`, name a furniture kind after `allow`, or drop the clause.",
    "furniture wardrobe at (0,0) size 1800x600 clear front 0   # error: a clear depth must be positive",
    "furniture wardrobe at (0,0) size 1800x600 clear front 600   # fixed: a positive depth",
  ),
  E_FURN_SEATING: e(
    "Invalid `seating` on an island.",
    "`seating <edge> stools <n> overhang <mm> [clear behind <mm>]` puts stools along one side of an `island` placed `at (x,y)`, or drawn with a convex `polygon`. A rectangle names its own `top`, `right`, `bottom` or `left`, read before `mirror` and `rotate`. A polygon names both ends of one straight edge, in either order. The count is a whole number, each stool needs 400 mm of that edge, and the overhang must leave the cabinets every side the worktop has. An island takes one seated side for now.",
    "Follow the message: name the two ends of one edge, write fewer stools or a smaller overhang, or keep one `seating` clause and place the other stools as `furniture stool`.",
    "furniture island at (0,0) size 2000x1000 seating bottom stools 6 overhang 300   # error: six stools need 2400 mm",
    "furniture island at (0,0) size 2000x1000 seating bottom stools 3 overhang 300   # fixed: 667 mm each",
  ),
  E_FURN_DRAIN: e(
    "Invalid `drain channel` on a shower.",
    "`drain channel <edge> [offset <mm>] [length <mm>]` says along which side of a `shower` its floor drains. The side is the shower's own `top`, `right`, `bottom` or `left`, read before `mirror` and `rotate`. The channel is 70 mm wide and centred on that side. `offset` is how far inside the side it starts, 0 when left out. `length` is the channel's own, and when left out the side less 100 mm at each end, so a side of 200 mm or less needs one written. The channel has to fit inside the shower. An outline (`polygon`) has no sides to name.",
    "Follow the message: write a `length` or an `offset` that fits, or delete the clause on a piece that is not a shower drawn as a rectangle.",
    "furniture shower at (0,0) size 1000x1400 drain channel top length 1100   # error: the side is 1000 mm long",
    "furniture shower at (0,0) size 1000x1400 drain channel top length 900   # fixed: it fits",
  ),
  E_FURN_SECTIONS: e(
    "Invalid `sections` on a tall cabinet.",
    "`sections height <mm> { … }` lists what a `tall_cabinet`, `pantry` or `larder` holds, from the floor up. Each line is a `drawer`, an `oven`, a `microwave` or a `cabinet`, then `height <mm>`. The heights must add up to the height of the cabinet: nothing is stretched and no gap is filled. A cabinet takes 1 to 24 sections.",
    "Change the heights until they add up to the cabinet's, or write their total as the cabinet's height. On any other kind of piece, leave the block out.",
    "furniture tall_cabinet at (0,0) size 600x600\n  sections height 2400 { drawer height 300 oven height 600 cabinet height 1400 }   # error: 2300 mm of 2400",
    "furniture tall_cabinet at (0,0) size 600x600\n  sections height 2400 { drawer height 300 oven height 600 cabinet height 1500 }   # fixed: 2400 mm",
  ),
  E_FACING_TARGET: e(
    "`facing` names no rectangle to face.",
    "`facing <id>` derives a piece's quarter-turn from a target in its own plan or component (ADR 0029 §3): another piece of furniture, a rectangular room, or a door, window or opening on a straight axis-aligned wall. An unknown id, the piece itself, a wall, a polygon or circle room, an element that could not be placed, or an element of another component is refused.",
    "Name a furniture piece, a rectangular room or an opening of the same plan or component, or turn the piece with `rotate`.",
    "furniture chair at (0,0) size 450x450 facing nowhere   # error: no element has that id",
    "furniture id=t table at (0,0) size 800x800\nfurniture chair at (175,850) size 450x450 facing t   # fixed: t exists",
  ),
  E_FACING_MISS: e(
    "No front of the piece points at its `facing` target.",
    "`facing` takes the quarter-turn whose front ray, from the middle of the piece's front edge, first enters the target (ADR 0029 §3). When the piece is diagonal to the target, or its front's middle is not in line with it, no turn's ray enters it, and the compiler will not turn the piece toward a target it does not face.",
    "Move the piece so the middle of its front lines up with the target across x or y, or name a target in line with it.",
    "furniture id=t table at (0,0) size 800x800\nfurniture chair at (2000,2000) size 450x450 facing t   # error: the chair is diagonal to the table",
    "furniture id=t table at (0,0) size 800x800\nfurniture chair at (175,850) size 450x450 facing t   # fixed: in line with the table",
  ),
  E_FACING_TIE: e(
    "Two fronts of the piece point at its `facing` target equally near.",
    "Against a rectangle, at most one turn's front ray enters a target the piece does not overlap, so a tie means the piece overlaps its target (ADR 0029 §3). Against an outline (`polygon`), a piece in the inside corner of an L can also stand equally far from both arms. The compiler will not choose between the turns.",
    "Move the piece off its target so that one side faces it; in the corner of an outline, move it nearer one arm or write `rotate` in place of `facing`.",
    "furniture id=t table at (0,0) size 800x800\nfurniture chair at (175,175) size 450x450 facing t   # error: the chair stands inside the table",
    "furniture id=t table at (0,0) size 800x800\nfurniture chair at (175,850) size 450x450 facing t   # fixed: the chair stands south of the table",
  ),
  E_FACING_CONFLICT: e(
    "A piece states its turn twice.",
    "`facing <id>` derives the quarter-turn, so it cannot be written beside `rotate`, `against wall …` or `against <room>.<edge>`, which each state or derive the turn too (ADR 0029 §3). One source of truth for the turn.",
    "Keep `facing` and drop `rotate` (or place the piece with `at` or `in <room> …`), or keep the other clause and drop `facing`.",
    "furniture id=t table at (0,0) size 800x800\nfurniture chair at (175,850) size 450x450 rotate 180 facing t   # error: two turns",
    "furniture id=t table at (0,0) size 800x800\nfurniture chair at (175,850) size 450x450 facing t   # fixed: facing alone turns it",
  ),
  E_FACING_SYMMETRIC: e(
    "A piece with no front cannot face anything.",
    "The catalogue marks a category `symmetric` when its symbol has no front or back (a table, a stool, a rug), so a derived turn would change nothing anyone could see (ADR 0029 §3).",
    "Drop `facing` from the symmetric piece; put `facing` on the pieces that face it instead.",
    "furniture id=c chair at (0,0) size 450x450\nfurniture table at (0,900) size 800x800 facing c   # error: a table has no front",
    "furniture id=c chair at (0,0) size 450x450\nfurniture table at (0,900) size 800x800   # fixed: facing dropped from the piece with no front",
  ),
  E_FACING_TRANSPOSED: e(
    "Facing the target would put the piece's back on the wrong side of its footprint.",
    "A catalogued piece with a non-square footprint has its back on one pair of sides: the long ones for a wardrobe (1800 along x 600 deep), the short ones for a WC (400 along x 700 deep). When the turn that faces the target would put the back on the other pair, the footprint (`size`, or the catalogue's) lies the wrong way, and the symbol would be drawn stretched (ADR 0029 §3).",
    "Swap the `size` (the message gives it), so that the side its back belongs on runs across the direction the piece faces.",
    "furniture id=b bed at (0,0) size 1500x2000\nfurniture tv_unit at (2500,800) size 1500x450 facing b   # error: write size 450x1500",
    "furniture id=b bed at (0,0) size 1500x2000\nfurniture tv_unit at (2500,800) size 450x1500 facing b   # fixed: the long side across the facing",
  ),
  W_UNKNOWN_FURNITURE: w(
    "A furniture word is not a catalogued kind but is close to one.",
    "An unknown furniture word is legal and draws a blank rectangle, so a misspelt kind (`grand_pianno`, `WC`) passed silently. Reported for an unlabelled piece whose word is a catalogued kind in another case or, past four letters, one with a letter added or dropped (two, past six; a changed letter counts as two); a `label` marks a piece of your own.",
    "Write the kind the message names (the warning offers it as a `maybe-incorrect` fix, applied by `archlang fix --unsafe`), or add a `label`.",
    'furniture grand_pianno at (0,0) size 1500x1500   # warning: did you mean "grand_piano"?',
    "furniture grand_piano at (0,0) size 1500x1500   # fixed: the catalogue spelling",
  ),
});
