/**
 * Error catalogue: the vertical family. Storeys (`level` blocks), stairs, voids and shafts, and
 * the `stairs` and `vertical` (storey-matching) lint families.
 *
 * Merged into `ERROR_CATALOG` by `mergeFamilies` in `src/error-catalog.ts`; each code is written once, as its key.
 */

import { LEVEL_MIX_FIX } from "../level-mix-fix.js";
import { defineEntries, e, w } from "./entry.js";

const changeOfFlights = `level 1 {
  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }
  room id=h1 at (100,100) size 7800x7800 label "Hall"
  door at (6000,8000) width 1000 wall w hinge left swing in
  stair id=s1 at (1000,3000) size 1000x3000 dir up
}
level 2 {
  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }
  room id=h2 at (100,100) size 7800x7800 label "Landing"
  stair id=s1 at (1000,3000) size 1000x3000 dir down
  stair id=s2 at (2500,3000) size 1000x3000 dir up
  wall id=p partition thickness 100 { (2250,100) (2250,7900) }
}
level 3 {
  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }
  room id=h3 at (100,100) size 7800x7800 label "Attic"
  stair id=s2 at (2500,3000) size 1000x3000 dir down
}`;

export const VERTICAL_ENTRIES = defineEntries({
  E_VERT_SIZE: e(
    "Vertical circulation must have a positive size.",
    "A `stair`, `elevator` or `escalator` footprint's width or height evaluated to zero or a negative number, so there is no run to draw.",
    "Give it a positive `size W x H` — the footprint the run occupies on this storey.",
    "stair id=s at (0,0) size 900x0 dir up   # error: zero depth",
    "stair id=s at (0,0) size 900x2600 dir up   # fixed: a positive depth",
  ),
  E_STAIR_WIDTH: e(
    "Stair flight `width` is outside the footprint.",
    "A `stair`'s optional `width` is the FLIGHT width measured across the run, so it has to be positive and no wider than the footprint's cross-axis extent (the short side — the flight always runs along the long one). This value is not.",
    "Drop `width` to fill the footprint, or give a value between 0 and the footprint's short side.",
    "stair id=s at (0,0) size 900x2600 dir up width 1200   # error: cross extent is 900",
    "stair id=s at (0,0) size 900x2600 dir up width 900   # fixed: within the cross extent",
  ),
  E_STAIR_RAIL: e(
    "A stair's `rail` clause names a side the flight is entered or left by.",
    "`rail` on a `stair` says which sides of the page may carry a balustrade in the 3D preview. A straight flight has two long sides; its other two are where you step on and off, so a railing there would close the stair. The flight runs along the footprint's long axis, and that decides which two are left.",
    "Name one of the two long sides, or write `all` or `none`: `left` and `right` on a footprint that is square or taller than wide, `top` and `bottom` on a wider one.",
    "stair id=s at (0,0) size 900x2600 dir up rail top   # error: entered or left across the top",
    "stair id=s at (0,0) size 900x2600 dir up rail left   # fixed: a long side",
  ),
  E_STAIR_PIECES: e(
    "A stair's flights and landings do not make one stair.",
    "The block form of `stair` is one stair of authored rectangles in climbing order. It alternates `flight` and `landing`, starts on a flight, ends on a flight or on a landing with `winders`, has at least two flights (one, where it ends on winders) and needs `width`, the flight width. Each piece touches the next along an edge that holds the whole flight, no two pieces overlap, and a flight between two landings leaves by the edge opposite the one it is entered by, because a flight is straight. A flight's direction comes from what it touches, never from its long side. A flight may write its steps, `risers <n>`, a whole number from 2 to 1101 that counts the one onto the landing or floor at its head: `risers 2` is a single tread. `risers` on a landing is a parse error. A landing with `winders` is refused unless the count is a whole number from 2 to 8, the landing is exactly `width` × `width`, and it turns a quarter (entered and left across two adjacent sides); `winders` on a flight is a parse error. No flight follows the winders a stair ends on, so that landing, and only that one, must say which way it turns, as a person climbing: `turn left` or `turn right` after `winders <n>`.",
    "Check the order of the pieces and that each one ends exactly where the next begins. A landing may be wider or longer than the flights it joins.",
    "stair id=s dir up width 1000 { flight at (0,1000) size 1000x1000 flight at (0,0) size 1000x1000 }   # error: two flights with no landing between",
    "stair id=s dir up width 1000 { flight at (0,2000) size 1000x1000 landing at (0,1000) size 1000x1000 flight at (0,0) size 1000x1000 }   # fixed: a landing between",
  ),
  E_RUN_TOO_LONG: e(
    "A stair or escalator run is longer than any run the plan draws.",
    "A `stair` or `escalator` is drawn with one tread line (or chevron) per 280 mm going along its footprint's long side, and at most 1,100 of them: a run longer than about 308 m — past the longest built escalator and moving walkway — would be drawn as tens of thousands of lines, so it is refused instead of drawn thinned. It holds at any size, inside the modelling range or not. Usually a size in the wrong unit (`size 2000x1200` meant, `size 2000000x1200` written).",
    "Check the footprint's long side; a real run is a few metres. Model a long concourse as a `room` with several runs in it.",
    "escalator id=e at (0,0) size 400000x1200 dir up   # error: a 400 m run",
    "escalator id=e at (0,0) size 12000x1200 dir up   # fixed: a 12 m run",
  ),
  E_VOID_SIZE: e(
    "A floor void must have a positive size.",
    "A `void`'s width or height evaluated to zero or a negative number, so there is no opening in the floor plate to draw or to route circulation around.",
    "Give it a positive `size W x H` — the hole's extent in plan.",
    "void id=well at (2000,1000) size 0x3000   # error: zero width",
    "void id=well at (2000,1000) size 1000x3000   # fixed: a positive width",
  ),
  E_VOID_POLY: e(
    "A `void … polygon` ring must run only horizontally and vertically, without crossing itself.",
    "A void's ring is cut into the rectangles it is made of, because the walking grid, the stair and furniture checks and `finish` read a hole as rectangles. A ring with a slanted edge, one that crosses itself, or one with fewer than four effective vertices (after duplicate and straight-through points are removed) has no such cut, so it is refused rather than read as its bounding box.",
    "Write the ring with horizontal and vertical edges only (an L, a U, a notch), each corner once, or split a slanted hole into rectangle `void`s.",
    "void id=well polygon (0,0) (3000,0) (2000,2000) (0,2000)   # error: a slanted edge",
    "void id=well polygon (0,0) (3000,0) (3000,2000) (0,2000)   # fixed: horizontal and vertical edges",
  ),
  E_VOID_RAIL: e(
    "A void's `rail` clause names an edge the void does not have.",
    "A rectangle `void` names its railed edges by side (`top|bottom|left|right`, or `all`/`none`); a `polygon` void numbers them, edge n running from point n to point n+1, counted from 0 like a wall's `segment <n>`. A side word on a ring (an L has two edges facing the same way), a number on a rectangle, or a number that is not one of the ring's edges is refused rather than guessed.",
    "On a rectangle write side words; on a ring write `all`, `none` or edge numbers from 0 to one less than its point count.",
    "void id=well polygon (0,0) (3000,0) (3000,1000) (1000,1000) (1000,3000) (0,3000) rail 6   # error: edges are 0 to 5",
    "void id=well polygon (0,0) (3000,0) (3000,1000) (1000,1000) (1000,3000) (0,3000) rail 5   # fixed: edges are 0 to 5",
  ),
  E_LEVEL_DUP: e(
    "Two `level` blocks declare the same storey number.",
    "Level numbers identify the storeys of one building, so each may be declared once; two `level 1` blocks would produce two pages both claiming to be level 1.",
    "Renumber one of them, or merge the two bodies into a single `level` block.",
    "level 1 { room at (0,0) size 3000x3000 }\nlevel 1 { room at (0,0) size 3000x3000 }   # error: level 1 twice",
    "level 1 { room at (0,0) size 3000x3000 }\nlevel 2 { room at (0,0) size 3000x3000 }   # fixed: each level once",
  ),
  E_LEVEL_MIX: e(
    "A drawable statement sits beside `level` blocks.",
    "A plan is either single-storey (no `level` block) or entirely made of them: anything that draws belongs to exactly one storey, so a room/wall/door/`for`/`strip`/component call at plan level next to a `level` block has no storey to belong to.",
    LEVEL_MIX_FIX,
    'plan "H" {\n  room at (0,0) size 3000x3000   # error: move it into a level\n  level 1 { wall exterior thickness 200 { (0,0) (3000,0) close } }\n}',
    'plan "H" {\n  level 1 {\n    room at (0,0) size 3000x3000   # fixed: inside the level\n    wall exterior thickness 200 { (0,0) (3000,0) close }\n  }\n}',
  ),
  E_LEVEL_NEST: e(
    "`level` used inside a block or component.",
    "A `level` block is a plan-level statement: it partitions the whole plan into storeys, so it cannot be nested inside another `level`, a `for`/`if`/`while` body, a `strip`, or a component definition.",
    "Move the `level` block out to the plan body. To draw the same content on several storeys, put it in a `component` and call it from each level.",
    "component c() { level 1 { } }   # error: only allowed at plan level",
    "component c() { }\nlevel 1 { }   # fixed: at plan level",
  ),
  W_SWING_OVER_STAIR: w(
    "A door's swing sweeps a stair or the landing at its end.",
    "A hinged door's quarter-disc (the one the drawing shows) overlaps a `stair`'s footprint, or the landing a flight is stepped off onto at its head, or, at its foot, the 400 mm Approved Document K (2013) 1.24 and Diagram 1.8 ask a dwelling's door to leave clear across the flight's width (in a building other than a dwelling, 1.23b, the whole foot landing). A person stepping off the flight walks into the leaf, or the leaf strikes someone on the treads. The landing is the square beyond the end as wide as the flight and as deep as it is wide (AD K 1.20; at least 1200 mm long outside a dwelling, 1.23a). On a storey where the flight goes `up` its foot is here; where it comes `down`, its head; a storey a flight from below arrives on and continues up from owes both. On a storey the flight rises from, only the part of the footprint lower than the door's head counts (the treads climb the storey height over the run, so a leaf swings under the high end); that height is the storey's `height`, or 3000 mm when the plan authors none, a default that can only quiet the rule. A block stair rises over its flights alone, its landings level, and its pieces are read one by one, so the floor it wraps round is floor. A door on a stair landing (`on <stair>.landing`) stands on that landing, so only the flights that meet it are read, and the storey's other stairs are a `landing-door` skip in the lint coverage report. A touch is not an overlap.",
    "Open the door to the other side of its wall (flip its `swing`) or hang it on the other jamb (flip its `hinge`); the hint says when either clears the stair. Otherwise move the door or the stair, or use a `sliding` or `pocket` door, which sweeps nothing. There is no machine-applicable fix: which way a door opens is a design decision.",
    'wall id=w partition thickness 100 { (0,2600) (8000,2600) }\nroom id=land at (0,2600) size 8000x1900 label "Landing"\ndoor id=d at (4900,2600) width 700 wall w hinge near start swing into land   # lint: its leaf sweeps the top of the flight\nstair id=s at (4900,2700) size 2200x1000 dir down',
    'wall id=w partition thickness 100 { (0,2600) (8000,2600) }\nroom id=land at (0,2600) size 8000x1900 label "Landing"\ndoor id=d at (1000,2600) width 700 wall w hinge near start swing into land   # fixed: clear of the flight\nstair id=s at (4900,2700) size 2200x1000 dir down',
  ),
  W_STAIR_NO_LANDING: w(
    "A flight has no landing at its foot or head, or a landing between two flights is too short.",
    "Beyond the end a flight is entered from on this storey (its foot where it goes `up`, its head where it comes `down`, and the head of a flight from below that continues upward), a wall stands, a `void` opens (at a foot), or the floor ends, nearer than the landing the flight needs: as long as the flight is wide (Approved Document K (2013) 1.20, \"At the top and bottom of every flight, provide landings the width and length at least as great as the smallest width of the flight\"; at least 1200 mm in a building other than a dwelling, 1.23a). The floor is a room's, or `outdoor` ground a person can walk on (not `water` or a `planting` bed, and not a `lawn` in the air: one on a storey numbered above 0, not the lowest, where the landing's middle lies over no lower storey; where surfaces overlap, the one drawn last decides), so an exterior stair steps off onto paving or a balcony. Ground has no walls, so it counts only as deep as it covers the middle half of the flight's width, read on its shape: a strip shallower than the landing reports where the floor ends (\"the floor ends 600 mm past the bottom step\"), and a path narrower than that band, or ground that begins only some way past the step, reports that there is no floor; the hint says to extend the ground, or to draw a firm surface where a soft one lies, or to move the stair. The depth is measured across the middle half of the flight's width, from the wall's drawn body (a cased opening is passable and cut out; a door's closed leaf is not), so a wall drawn along the flight's flank is not read as standing across its end. A person stepping off walks into the wall, or must turn on the last step. A curved wall is not measured. On a block stair the foot is the first flight's and the head the last's, and another part of the same stair standing past that end cuts the landing short, as it does for the walking grid. A landing between its flights must run that length along each flight that meets it, from that flight's step, because a flight is stepped off straight ahead: the walking line is read leg by leg, never as its whole length, which a half-turn landing 500 mm deep would pass. Each flight meets its landing along its whole `width` (`E_STAIR_PIECES`), so a landing at a corner is never shorter than that: there only a wall across it, or the 1200 mm of a building other than a dwelling, reports. A wall counts only on a stop the flights rise from, as far up as it stands, because the landing stands above that floor, and one drawn on the landing's edge is half in it. A `dir down` stop with no matching block below reads the landing's own length and no wall, because its walls stand above its floor and the landing below it. A `void` or the lack of a room under a landing does not count. Such a landing is read on the stop its flights climb from, so a shaft reports it once; lengthen it, with the flights moved so they still touch it.",
    "Move the stair, shorten it, or move the wall until the quoted depth stands clear beyond the end. There is no machine-applicable fix: moving a stair moves the rooms around it.",
    "wall id=p partition thickness 100 { (0,3000) (4000,3000) }\nstair id=s at (500,200) size 900x2350 dir up   # lint: the partition stands 400 mm past the bottom step, where 900 mm is needed",
    "wall id=p partition thickness 100 { (0,3600) (4000,3600) }\nstair id=s at (500,200) size 900x2350 dir up   # fixed: 1000 mm past the bottom step",
  ),
  W_STAIR_NO_TRANSFER: w(
    "No path connects the top of one straight stair to the foot of the next.",
    "The room graph reaches both stairs, but walls cut off the walk between their landings. A room can span both sides of a partition. The check blocks the arriving stairwell and only the part of the next flight with less than 2 m of headroom. It allows any gap and skips low walls and every segment a door or opening cuts.",
    "Put a door or opening through the partition or move a stair to leave a path between the landings.",
    changeOfFlights,
    changeOfFlights.replace("(2250,7900) }", "(2250,7900) }\n  door at (2250,1000) width 900 wall p"),
  ),
  W_STAIR_SIDE_ENTRY: w(
    "A doorway opens onto the side of a flight.",
    "A door or cased opening in a wall along a `stair`'s flight, beside it with less than a doorway's width (`minDoorWidthMm`, or its own width if narrower) past either end, stands nearer to the flight than the ruleset's least clear path width (`minPathClearWidthMm`, 700 mm): stepping through, a person meets the flight's side partway up its rise, with no landing to turn on. A flight is entered at its foot or head, from a landing (Approved Document K (2013) 1.20). Measured from the wall's face to the footprint's side. Only the part of a rising flight under 2 m of rise is beside a person (AD K 1.11's headroom), read against the storey's `height`, or 3000 mm when the plan authors none, a default that can only quiet the rule. A block stair rises over its flights alone, its landings level, each flight read on its own, and a landing has no side to enter by. A doorway past either end of the flight is the landing rules' question, not this one's, and a door on a stair landing is entered from the landing, so it is not judged.",
    "Move the doorway along its wall past the foot or head of the flight, or move the stair so at least the quoted width stands between them. There is no machine-applicable fix.",
    "wall id=w partition thickness 100 { (4000,0) (4000,3000) }\ndoor id=d at (4000,1450) width 800 wall w\nstair id=s at (4200,300) size 1100x2400 dir up   # lint: the doorway is 150 mm from the flight",
    "wall id=w partition thickness 100 { (4000,0) (4000,3000) }\ndoor id=d at (4000,1450) width 800 wall w\nstair id=s at (5200,300) size 1100x2400 dir up   # fixed: clear of the doorway",
  ),
  W_STAIR_HEAD_VOID: w(
    "A void opens on the landing at the head of a flight.",
    "On the storey a flight arrives at (the `dir down` stop of its id, or the head of a flight from below that continues upward), a `void` overlaps the landing a person steps off the flight onto: the square beyond the head as wide as the flight and as deep (Approved Document K (2013) 1.20; 1200 mm deep outside a dwelling, 1.23a). The top step meets a hole. The stairwell itself may be a void; only the floor beyond the head is judged.",
    "Draw the void over the flight itself, ending at its head (the stairwell, which `W_STAIR_NO_VOID` asks for), or move it past the foot end or shrink it, so the landing beyond the head is floor. There is no machine-applicable fix.",
    'level 2 "First" {\n  stair id=s at (100,1500) size 900x2600 dir down\n  void id=g at (100,200) size 900x1100   # lint: the floor ends 200 mm past the top step\n}',
    'level 2 "First" {\n  stair id=s at (100,1500) size 900x2600 dir down\n  void id=g at (100,1500) size 900x2600   # fixed: the stairwell, ending at the head\n}',
  ),
  W_STAIR_NO_VOID: w(
    "The floor of a storey covers the head of a flight that climbs to it from the storey below.",
    "A `stair` going `up` on one storey has its next stop, the same id, on this storey, and the `void` pieces of this storey do not cover the head of the flight that climb ends on (a straight stair's footprint; a block stair's last flight, never the box round its pieces) across the flight's whole width: the line just inside its head edge. Where that line is left open and this storey's footprint stands there (a room's shape, or inside a closed exterior wall ring: the footprint W_EXTERIOR_DOOR_ONTO_ROOF reads), the floor covers the flight, so a person climbing it meets the floor. A sliver at a corner or a strip down one side does not clear it; a floor over the flight's low end is no defect. Reported on this storey's stop. A geometric fact: no figure is read. A void on the landing beyond the head is `W_STAIR_HEAD_VOID`'s.",
    "Draw a `void` on this storey over the flight (its `at` and `size`, or a `polygon` over a block stair's pieces), across its whole width at its head and clear of the landing beyond the head. There is no machine-applicable fix.",
    'level 1 "Ground" {\n  room id=h at (0,0) size 3000x5000\n  stair id=s at (100,1500) size 900x2600 dir up\n}\nlevel 2 "First" {\n  room id=l at (0,0) size 3000x5000\n  stair id=s at (100,1500) size 900x2600 dir down   # lint: the floor covers the head of the flight\n}',
    'level 1 "Ground" {\n  room id=h at (0,0) size 3000x5000\n  stair id=s at (100,1500) size 900x2600 dir up\n}\nlevel 2 "First" {\n  room id=l at (0,0) size 3000x5000\n  stair id=s at (100,1500) size 900x2600 dir down\n  void id=well at (100,1500) size 900x2600   # fixed: the stairwell\n}',
  ),
  W_STAIR_TOO_STEEP: w(
    "A stair is too short to climb its storey.",
    "A `stair` going `up` climbs its storey's floor-to-floor `height`, or the heights of several up to its next stop where the storeys between do not draw it, and its run (a straight flight's long side, or the sum of a block stair's flights) is shorter than the least run that climb needs: the fewest risers no higher than `stairMaxRiseMm`, and one going fewer, each at least `stairMinGoingMm` (and, under a pitch cap, the riser over `stairMaxPitchRatio`). A block stair owes one going fewer again per landing, because a flight ends on its landing as the top flight ends on the floor above, and its flights must hold those goings whole: a flight's remainder is no use to the next, so 1210 + 1210 mm sums to the 2420 mm that 11 goings of 220 mm need and holds 5 + 5. Under a pitch cap each riser count is tried while the going still shrinks. A flight that writes `risers <n>` is also held to them: its run over its n − 1 treads is at least `stairMinGoingMm`, or under a pitch cap the going its riser asks. One that writes none and is too short for two goings of `stairMinGoingMm`, the two treads any flight draws, is reported too. The hint gives the `risers` to write, with any length they need, and, where the written count climbs the storey, the length that keeps it. The default, 220 mm risers and 220 mm goings with no pitch cap, is the most generous of the figures read (Approved Document K (2013) Table 1.1, private stair): a flight that fails it fails every code cited. `uk-residential-advisory` adds AD K's 42° pitch, `us-residential-advisory` IRC R311.7.5's 7¾ in riser and 10 in tread, `cn-residential-advisory` GB 50096-2011 5.7.4's 0.20 m riser and 0.22 m tread. Judged only where the plan authors a height (`describe().heights`); otherwise the coverage report says the stair checks skipped it. Judged on the storey the flight climbs from; one drawn `up` on the last stop of its shaft is `W_STAIR_DIR_MISMATCH` instead.",
    "Lengthen the flight (its `size` along the run, on every storey the shaft is drawn) to the quoted run, correct the storey `height` if it is wrong, or draw one block stair, `stair dir up width 1000 { flight … landing … flight … }`, where a landing replaces one going. A winder landing counts only the whole goings of `stairMinGoingMm` that fit on the quarter arc of radius `width / 2` round its inner corner, never more than it has winders, so adding winders past that does not clear the warning. Splitting the climb into separate stairs does not clear the warning: each is still judged against the whole storey. There is no machine-applicable fix: a longer flight moves the rooms around it.",
    "height 2800\nstair id=s at (200,200) size 1000x2000 dir up   # lint: 13 risers and 12 goings of 220 mm need a 2640 mm run",
    "height 2800\nstair id=s at (200,200) size 1000x3220 dir up   # fixed: 12 treads, 13 risers of about 215 mm",
  ),
  W_STAIR_RISER_TOO_HIGH: w(
    "A stair's drawn treads climb its storey on risers that are too high.",
    "The plan draws each flight with one tread per 280 mm of its run (rounded, at least two), whatever the storey height, or one fewer than the `risers` it writes, and the stair climbs the storey on those treads: one riser per tread, one at the head of each flight, and one per line drawn across a winder landing. `winders n` draws n − 1 lines, which split the landing into n tapered steps: the riser at the head of the flight before it climbs onto the first, and each line onto the next, so the landing adds n − 1 risers, and one more, onto the floor above, where the stair ends on it. The 3D preview builds the same steps. So the drawing states a riser, the storey's floor-to-floor `height` over those risers (or the heights of several, up to its next stop, where the storeys between do not draw it), and here it is higher than `stairDrawnMaxRiseMm` (default 220 mm, Approved Document K (2013) Table 1.1, a private stair; no profile sets another, because the profiles' own riser figures were read second-hand). `W_STAIR_TOO_STEEP` judges the run against the shortest run that climbs the storey and never counts the treads drawn, so a flight it passes can still draw too few: a 2900 mm flight draws 10 treads, 11 risers of about 245 mm up a 2700 mm storey. On a flight that writes `risers` the hint gives the count to write. A stair `W_STAIR_TOO_STEEP` reports is not reported again here: its hint then quotes one redrawing that answers both, so pasting it never raises this one. Judged only where the plan authors a height (`describe().heights`); otherwise the coverage report says the stair checks skipped it. Judged on the storey the flight climbs from. The `steps` of an `outdoor` surface are held to the same limit where their height is known (a written `drop`, or a site `ground` below the floor): that height over their `risers`, with no storey height needed. The hint names the `risers` to write or, where the height came from the `ground`, offers `drop` (over a basement `datum level` first).",
    "Paste the hint: it quotes each flight statement to redraw, as it is and as it becomes, on every storey the shaft is drawn (a straight stair's `size`; a block stair's flight lengthened away from its landing, its `at` moved where it grows toward its foot). The numbers are the resolved ones: where the source writes an expression, or a value the `grid` moved, find the statement by its value and write the new one whole. A stair inside a `place` is written in its component's own frame, so the hint gives each flight's run (and its `risers`, where written) before and after: change them in the component, away from the landing, moving the flight's `at` where it grows up or left. No flight is lengthened onto another piece of its stair, or into the landing at its foot or head: another flight takes the treads, and where none has the room the hint quotes no statement. Every 280 mm of a flight's run draws one more tread, so one more riser. Or correct the storey `height` if it is wrong. There is no machine-applicable fix: a longer flight moves the rooms around it.",
    "height 2700\nstair id=s at (200,200) size 900x2900 dir up   # lint: 10 treads, so 11 risers of about 245 mm",
    "height 2700\nstair id=s at (200,200) size 900x3220 dir up   # fixed: 12 treads, 13 risers of about 208 mm",
  ),
  W_STAIR_PAST_ROOF: w(
    "A stair, or the void over it, runs past the line where the roof over it meets the floor.",
    "The stair arrives under a roof with planes (a `roof overhang` or `roof polygon` that writes a `pitch`): its storey's own or, where that storey has no roof over the stair, that of a storey below (each storey between writing its `height`), and the stair, or the `void` over it on the storey where it arrives, goes more than 1 mm past the line where that roof comes down to the floor: the line `describe --facts headroom` reads, on the same carried roof. `W_ROOM_PAST_ROOF` reads that line too, and where a wing's roof runs into the main one both read the higher of the two. A stair arrives on a storey when the stop of its id on the nearest storey below is `dir up`, or, with none, when it is drawn `dir down` there. Past that line there is no headroom at all, so a stair and its void give one warning, which names every line, the stretch it runs along, how far past it they go (`past_mm` in `under_roof`) and the storey the roof is written on; `W_STAIR_HEADROOM_LOW` is then not given as well. The surface is the declared lining where it rises above the floor, otherwise the roof's outer planes, and then the finished ceiling meets the floor further in still. A stair two roofs stand over, or one some of which no single roof covers, is not judged: the coverage report names it (`stair-roof-unclear`). Nor is one under a roof with no planes (an eaves outline) that keeps the roof below from it (`roof-outline`). Nor is one over a lower storey's roof with a storey between that writes no `height` (`stair-roof-height`). Under a roof with hips or a `roof polygon` the warning says that some of the stair or its void is where the roof is below the floor, and names no line. **Why:** past that line the roof is under the floor, so the top of the stair and the hole for it stand in or outside the roof.",
    "Move the stair and its void, on every storey it is drawn on, to where the roof is above the floor. Under the roof of a storey below, giving the upper `level` its own `roof` over the stair works too: a storey's own roof is read first. Under the storey's own roof, raise that roof instead, by its `pitch` or `eaves`. There is no machine fix: where a stair goes moves the rooms around it.",
    'level 1 "Upper" height 2600 {\n  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }\n  stair id=s at (3000,200) size 3000x900 dir up\n  roof overhang 500 wall w ridge x pitch 45 eaves 1600\n}\nlevel 2 "Attic" {\n  stair id=s at (3000,200) size 3000x900 dir down   # lint: the roof meets this floor at y 900\n  void at (3000,200) size 3000x900\n}',
    'level 1 "Upper" height 2600 {\n  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }\n  stair id=s at (3000,2550) size 3000x900 dir up\n  roof overhang 500 wall w ridge x pitch 60 eaves 1600\n}\nlevel 2 "Attic" {\n  stair id=s at (3000,2550) size 3000x900 dir down   # fixed: under the ridge of a steeper roof\n  void at (3000,2550) size 3000x900\n}',
  ),
  W_STAIR_HEADROOM_LOW: w(
    "A stair arrives under a roof with too little headroom at its head.",
    "The stair arrives under a roof with planes (a `roof overhang` or `roof polygon` that writes a `pitch`): its storey's own or, where that storey has no roof over the stair, that of a storey below (each storey between writing its `height`), and along the edge where its top step meets the floor across the flight's width, the height from that floor up to the roof is less than `stairHeadroomMm` (default 2000 mm, Approved Document K (2013) 1.11 and Diagram 1.3; 2032 mm in `us-residential-advisory`, IRC (2021) R311.7.2). The height is read on the carried roof `describe --facts stairs` prints as `under_roof`, but judged before the cap that fact puts on it: the rule warns only when the roof itself is below the limit at the head, and then gives the capped headroom there, in hundredths of a millimetre and always as a figure under the limit (or only as less than the limit, where no hundredth says it truly), while the fact gives it to 0.001 mm. A storey above whose slab leaves less clear height than the roof does is the clear-height rules' to report, not this one's: under a roof 2553.20 mm over the head, an attic 2100 mm high under a 220 mm slab reads 1880 mm in `under_roof`, and no warning is given. Where the roof declares no lining above the floor it is read to the roof's outer surface: the clear height is less by the roof's build-up, so a figure under the limit is under it for certain, and one over it says nothing, so nothing is said. A lining that does not reach above the floor is read instead of the outer surface once it is raised above it. A stair that goes past the line where the roof meets the floor is `W_STAIR_PAST_ROOF` instead. Approved Document K (2013) 1.13 and Diagram 1.4 accept less for a loft conversion of a dwelling where there is no room for the full height; set `stairHeadroomMm` to the figure that applies. `null` turns the rule off. Only a library call sets another figure, `lint(source, { ruleset: { stairHeadroomMm: 1800 } })`: the command line takes only the one its `--profile` gives. Where the roof is below the limit everywhere inside the wall centrelines, the message says so with its greatest height there, as no move under it helps. The hint offers a move or turn only if the roof can clear the full width of the top step with every flight and landing under the roof and between the inside wall faces, the landing at each end included where one lies along the slope. The stair can move within a larger `void`. Under a roof with hips or a `roof polygon` whether the stair fits where the hint sends it is not checked: the hint says only that the roof is higher elsewhere inside the walls. The headroom over the flight on the storey it climbs from is not read here. **Why:** a person climbing the stair walks into the roof at its head.",
    "Move the stair on every storey it is drawn on. If the hint suggests a turn, run the top step along the slope's level lines. Keep all flights and landings between the inside wall faces under the roof, with enough height across the top step and floor past each end for its landings. Move or resize the void if needed. Under a roof with hips or a `roof polygon`, check that the flights and landings fit there yourself. Where neither move nor turn fits, raise the surface the message names, by the clauses its hint gives: the roof by its `pitch` or `eaves`; a declared lining by its `ceiling`, its `slope` (the roof's `pitch` where it writes none) and its `flat`, of which one alone may not be enough. A lining below the floor is read only once it is raised above it. Or, under the roof of a storey below, give the upper `level` its own `roof` over the stair. There is no machine fix.",
    'level 1 "Upper" height 2600 {\n  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }\n  stair id=s at (3000,2550) size 3000x900 dir up\n  roof overhang 500 wall w ridge x pitch 45 eaves 1600\n}\nlevel 2 "Attic" {\n  stair id=s at (3000,2550) size 3000x900 dir down   # lint: at most 1650 mm at its head\n  void at (3000,2550) size 3000x900\n}',
    'level 1 "Upper" height 2600 {\n  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }\n  stair id=s at (3000,2550) size 3000x900 dir up\n  roof overhang 500 wall w ridge x pitch 60 eaves 1600\n}\nlevel 2 "Attic" {\n  stair id=s at (3000,2550) size 3000x900 dir down   # fixed: a steeper roof\n  void at (3000,2550) size 3000x900\n}',
  ),
  W_AXES_DIFFER: w(
    "The plan's one `axes` block comes out as different grids on two storeys.",
    "A multi-storey plan declares `axes` once, outside the levels, and each storey evaluates the block against its own bindings. A `let` written inside a `level` is one of them, so the same label stands at another position on that storey, and `keep on axis` holds there against that storey's own axis. The drawing shows both grids; the storeys just do not share one.",
    "Move the `let` the block reads to the plan, so every storey reads one value. There is no per-storey grid: a storey that really is set out differently is a different plan.",
    'plan "G" {\n  axes { x at 0, BAY }\n  level 1 { let BAY = 6000 }\n  level 2 { let BAY = 7000 }   # warning: axis 2 stands at two positions\n}',
    'plan "G" {\n  let BAY = 6000\n  axes { x at 0, BAY }\n  level 1 { }\n  level 2 { }   # fixed: one BAY for every storey\n}',
  ),
  W_SHAFT_FOOTPRINT_MISMATCH: w(
    "A shaft's runs on two neighbouring storeys do not stand over each other.",
    "The same `id` on two `level` blocks is one shaft. On two neighbouring stops of it, the runs do not line up: a lift car is not in exactly the same footprint (a shaft is plumb), or a stair or escalator runs along the other axis, or its two footprints overlap by less than half of the smaller one, or one stop draws a different kind of run, or a stair or escalator drawn `up` below and `down` here has its top step at one end of the footprint there and at the other end here (a `place` mirrored or turned on one storey alone). The flight climbed on one page then arrives somewhere else on the next. Reported on the upper stop. Half is the programme's threshold, not a code's: a footprint redrawn a little longer or shifted by a wall's thickness passes. A block stair is the same block on both stops, with no share of overlap: the same flights and landings in the same climbing order, each at the same `at` and `size`, at the same `width`, with the same number of risers on each flight and the same `winders` on each landing: copy the block and change only `dir`. A straight flight over or under a block always mismatches, because those are two stairs, and two stairs take two ids. Only the id joins two stops: nothing is inferred from where they stand.",
    "Draw the run with the same `at` and `size` on both storeys (the hint quotes both) and the same way round (one `mirror` and `rotate` where a `place` draws it), or give two unrelated runs different ids. There is no machine-applicable fix: which storey is right is the author's call.",
    'level 1 "G" { stair id=s at (0,0) size 900x2600 dir up }\nlevel 2 "1" { stair id=s at (3000,0) size 900x2600 dir down }   # lint: the footprints do not overlap',
    'level 1 "G" { stair id=s at (0,0) size 900x2600 dir up }\nlevel 2 "1" { stair id=s at (0,0) size 900x2600 dir down }   # fixed: one footprint',
  ),
  W_STAIR_DIR_MISMATCH: w(
    "A stair's `dir` does not fit the storeys that draw it.",
    "The same `id` on two `level` blocks is one stair, and each storey writes its own `dir`: `up` on the storey the climb starts from, `down` where it ends. Reported in two cases. A storey writes `dir up` on the last stop of the id, which comes up from a storey below: no storey above draws the stair, so its `UP` arrow leads nowhere, and `W_STAIR_TOO_STEEP` and `W_STAIR_RISER_TOO_HIGH` leave it alone, as the climb they would measure is not drawn. Or a storey writes `dir down` although the next stop of that id is on a storey above, so no storey draws the climb between the two. The drawing then has an arrow the wrong way, and the checks of the climb do not run, as they read the `dir up` run: how steep it is (`W_STAIR_TOO_STEEP`), its risers (`W_STAIR_RISER_TOO_HIGH`) and whether the floor above opens over it (`W_STAIR_NO_VOID`). They may report the stair once it is corrected. An `escalator` is not judged: one that carries people up is `up` on both storeys, and one that carries them down is `down` on both. Nor is a storey that draws another run of the same id `up`.",
    "Write `dir up` on the run of the storey the climb starts from, and `dir down` only on the storey where it ends. On a storey in the middle, where the stair goes on up, that is `dir up`. If the last stop does climb on, to a roof terrace for example, draw its next stop, with the same id, on a `level` above. Where one `component` draws the stair on several storeys, take it out and write it on each `level`, with its own `dir`. There is no machine-applicable fix: which way a run goes is the author's to say.",
    'level 1 "G" { stair id=s at (0,0) size 900x2600 dir down }   # lint: the next stop is above, on level 2\nlevel 2 "1" { stair id=s at (0,0) size 900x2600 dir down }',
    'level 1 "G" { stair id=s at (0,0) size 900x2600 dir up }   # fixed: the climb starts here\nlevel 2 "1" { stair id=s at (0,0) size 900x2600 dir down }',
  ),
  W_STAIR_UNMATCHED: w(
    "A run of vertical circulation appears on only one storey.",
    "In a multi-storey plan the ONLY thing that joins two floors is identity: a `stair`/`elevator`/`escalator` with the same `id` in two `level` blocks is one shaft. This id appears on exactly one storey, so it connects nothing — usually a typo in the id, or the matching run was never drawn on the floor above or below. **Known limitation:** a top-floor stair that genuinely goes only to a roof hatch, and a lift that stops short of a storey it passes, both trip this rule; it is advisory, so leave it.",
    "Draw the same run with the SAME `id` on the neighbouring storey (each storey declares its own `dir` — `up` on the lower floor, `down` on the upper one), or fix the id.",
    'level 1 "G" { stair id=s at (0,0) size 900x2600 dir up }\nlevel 2 "1" { }   # warning: "s" is on level 1 only',
    'level 1 "G" { stair id=s at (0,0) size 900x2600 dir up }\nlevel 2 "1" { stair id=s at (0,0) size 900x2600 dir down }   # fixed: "s" on both levels',
  ),
});
