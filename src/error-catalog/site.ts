/**
 * Error catalogue: the site family. The site and outdoor elements: boundaries, streets, terraces,
 * balconies, fences, and the `outdoor` lint family.
 *
 * Merged into `ERROR_CATALOG` by `mergeFamilies` in `src/error-catalog.ts`; each code is written once, as its key.
 */

import { defineEntries, e, w } from "./entry.js";

export const SITE_ENTRIES = defineEntries({
  E_SITE_DUP: e(
    "Two `site` blocks in one plan.",
    "A plan declares `site` more than once. `axes` merges when repeated because two axis lists *append*; two `street` values **contradict**, and silently keeping the last one would hide an authoring mistake in the very statement whose job is to be the single source of orientation.",
    "Delete one of the blocks, or merge their fields into a single `site { … }`. The first block is the one that takes effect.",
    'plan "H" {\n  units mm\n  site { street south }\n  site { street north }   # error: site already declared\n}',
    'plan "H" {\n  units mm\n  site { street south }   # fixed: one site\n}',
  ),
  E_SITE_NO_STREET: e(
    "A `site` block declares nothing.",
    "A `site` writes at least one of `street`, `hemisphere`, `boundary`, `ground`, `datum` and `terrain` (RM-D144): an empty block says nothing, and refusing beats defaulting — there is no direction a building's frontage faces by default. Any one field is enough. Without a `street`, `describe --json` has no `site` (no direction name; a `boundary`'s lot facts are `lot`); a `hemisphere` still orients the plan for `W_ROOM_NOT_EQUATOR_FACING`, and with neither a `street` nor a `hemisphere` no orientation rule runs.",
    "Write the field the site is for inside the block: `street north`, `south`, `east` or `west` (the direction names), a `hemisphere`, a `boundary`, a `ground`, a `datum` or a `terrain`; or delete the empty block.",
    'plan "H" {\n  units mm\n  site { }   # error: the block declares nothing\n}',
    'plan "H" {\n  units mm\n  site { street south }   # fixed: the street named\n}',
  ),
  E_GROUND_RANGE: e(
    "A site's `ground` level is more than 100 m from the datum.",
    "`site { … ground <mm> }` is one constant outdoor ground level, in millimetres relative to the datum storey's finished floor (up is positive). A value beyond ±100 m is no ground a floor plan's building stands on, and is almost always a level written in the wrong unit. Like any error, it stops the compile until the clause is fixed.",
    "Write the ground level in millimetres relative to the datum storey's floor (`ground -450` is 450 mm below ±0).",
    "site { street south ground -450000 }   # error: 450 m below the datum",
    "site { street south ground -450 }   # fixed: 450 mm below the datum",
  ),
  E_SITE_DATUM: e(
    "A site's `datum` is not a literal elevation with its vertical datum's name.",
    '`site { … datum <mm> "<system>" }` labels ±0 (the datum storey\'s finished floor) with its absolute elevation in millimetres and the name of the vertical datum that elevation is measured in, such as `"DHHN2016"` or an EPSG code. It is a label: the compiler adds it to no other number, and every other height stays relative to ±0. The name is required, because an absolute elevation without its system is the classic survey mistake (one point differs by centimetres between two national datums). Refused: a value that is not one literal number (an expression, a name, or a number with a word glued to it such as `1e3`), beyond ±10 000 000 mm (10 km), or finer than 0.001 mm; a missing or blank name; a name longer than 64 code points. A refused clause sets nothing.',
    'Write `datum <mm> "<name>"`: a number literal within ±10 km with at most 3 decimals, then the vertical datum\'s name of 1–64 code points.',
    "site { street south datum 680960 }   # error: no vertical datum named",
    'site { street south datum 680960 "DHHN2016" }   # fixed: the system named',
  ),
  E_TERRAIN_POINT: e(
    "A terrain point is not three whole-millimetre literals in range.",
    "Each point of a `terrain`'s `tri` is `(x,y,z)`: three whole-millimetre number literals, signed, with no expression, unit or decimal, because the core takes the surveyor's ground as written and never rounds or snaps it. `x` and `y` lie within the modelling range of ±33 554 432 mm; `z` is the ground's height relative to ±0 (the datum storey's finished floor) and lies within ±100 000 mm, as a site's `ground` does. A refused point drops its whole `tri`; the block's other triangles still count.",
    "Write each point as `(x,y,z)` in whole millimetres within range: a survey in metres is ×1000.",
    "site { street south terrain { tri (0,0,0) (4000,0,0) (0,3000,1.5) } }   # error: 1.5 mm is no whole mm",
    "site { street south terrain { tri (0,0,0) (4000,0,0) (0,3000,2) } }   # fixed: whole millimetres",
  ),
  E_TERRAIN_DEGENERATE: e(
    "A terrain triangle's three corners are on one line.",
    "A `tri` of a site's `terrain` is one face of the ground. Three corners on one line (or two at the same `(x,y)`) enclose no area, so the triangle says nothing about the ground between them and is refused. The test is exact: whole-millimetre coordinates within the modelling range make the orientation test exact in double arithmetic.",
    "Move a corner off the line through the other two, or delete the `tri`: the faces beside it already cover its line.",
    "site { street south terrain { tri (0,0,0) (2000,0,0) (4000,0,100) } }   # error: the corners lie on y = 0",
    "site { street south terrain { tri (0,0,0) (2000,0,0) (4000,3000,100) } }   # fixed: a corner off the line",
  ),
  E_TERRAIN_VERTEX_CONFLICT: e(
    "One terrain position is written with two ground heights.",
    "Two corners of a site's `terrain` stand at the same `(x,y)` with different `z`: the ground would have two heights at one point, a cliff the triangles cannot draw. The later point is reported, and the message names the `tri` of the earlier one by the line and column it starts at (two may stand on one line). Corners shared by neighbouring triangles must repeat the same `z`.",
    "Give the point the same `z` everywhere it is written; the survey has one height for it.",
    "site { street south terrain { tri (0,0,0) (4000,0,0) (0,3000,0) tri (4000,0,50) (4000,3000,0) (0,3000,0) } }   # error: (4000,0) at z 0 and 50",
    "site { street south terrain { tri (0,0,0) (4000,0,0) (0,3000,0) tri (4000,0,0) (4000,3000,0) (0,3000,0) } }   # fixed: one height",
  ),
  E_TERRAIN_OVERLAP: e(
    "Two terrain triangles overlap, or meet at a T-junction.",
    "The triangles of a site's `terrain` tile the ground: two may share an edge or a corner, never part of their interiors, or the ground would have two heights. A corner of one inside an edge of another (a T-junction) is refused too: the ground on the two sides of that edge would not meet. Each such pair is reported once, on the later `tri`, and the message names the other by the line and column its `tri` starts at. The core never re-triangulates the author's faces, so the fix is the author's: split the long edge at the corner, or move the corner onto a shared one.",
    "Make neighbouring triangles share whole edges: split the edge at the corner that lies on it, or remove the doubled face.",
    "site { street south terrain { tri (0,0,0) (4000,0,0) (0,3000,0) tri (2000,1500,0) (4000,3000,0) (0,3000,0) } }   # error: (2000,1500) lies inside the first one's edge",
    "site { street south terrain { tri (0,0,0) (4000,0,0) (0,3000,0) tri (4000,0,0) (4000,3000,0) (0,3000,0) } }   # fixed: a shared edge",
  ),
  W_TERRAIN_MISSES_PLAN: w(
    "No wall of the plan stands on its terrain.",
    "A site's `terrain` is read under the walls: `describe --json` gives each wall the ground at its points and the highest ground along it (`heights.walls[]`). Here the plan has walls and the terrain passed its checks, yet not one wall point of any storey lies on a triangle, so no wall has a ground. The usual cause is a survey pasted in its own units or axes: coordinates still in metres (the triangles a few millimetres across), or y pointing up the page where the plan's points down. A wall that only partly leaves the terrain is not this warning: its row says `ground_omitted` instead. It is not reported when the plan already has a parse, import or resolve error, as that error may have dropped or moved the walls it would judge; an error only `compile()` adds, such as a pen from its options, leaves it.",
    "Write the triangles in the plan's millimetres and axes: multiply metres by 1000, and turn y to point down the page (`Y = c − 1000·y` for some constant c), so the survey lies under the building.",
    "site { street south terrain { tri (32,8,0) (38,8,1) (32,2,2) } }\nwall id=g exterior thickness 300 { (32000,8000) (38000,8000) (38000,2000) }   # warning: the survey is in metres",
    "site { street south terrain { tri (32000,8000,0) (38000,8000,1000) (32000,2000,2000) tri (38000,8000,1000) (38000,2000,1500) (32000,2000,2000) } }\nwall id=g exterior thickness 300 { (32000,8000) (38000,8000) (38000,2000) }   # fixed: in millimetres",
  ),
  W_DATUM_LOWEST_STOREY: w(
    "A terrain, an absolute datum or a ground level is measured from a basement's floor.",
    "A site's `terrain` heights, its `datum <mm>` and its `ground <mm>` are relative to ±0, and ±0 is the finished floor of the LOWEST storey unless `datum level <n>` names another. This plan has a storey below level 0, one at or above it, and no `datum level`, so ±0 is that basement's floor (a plan whose every storey is below level 0 has no ground floor to name, and is not warned). Heights taken from the ground floor (the usual survey convention) are then silently a storey or more off: every `ground_at`, `ground_max` and `embedment` in `describe --json`, what the `datum` labels, and the height of an `outdoor` surface's `steps` that is taken from the `ground`. A `ground` alone is reported only on a plan with such `steps`. It is a warning, not an error, because measuring from the basement is legal when the heights were written that way.",
    "Write `datum level 0` (or the storey whose floor is ±0) beside the `level` blocks, so the heights are measured from that floor; or, if they really are measured from the basement's floor, write `datum level` naming the basement to say so.",
    'site { street south terrain { tri (0,0,-100) (4000,0,-100) (0,3000,-100) } }\nlevel -1 { room id=k at (0,0) size 4000x3000 label "Store" uses storage }\nlevel 0 { room id=g at (0,0) size 4000x3000 label "Living" uses living }   # warning: ±0 is the basement floor',
    'datum level 0\nsite { street south terrain { tri (0,0,-100) (4000,0,-100) (0,3000,-100) } }\nlevel -1 { room id=k at (0,0) size 4000x3000 label "Store" uses storage }\nlevel 0 { room id=g at (0,0) size 4000x3000 label "Living" uses living }   # fixed: ±0 is the ground floor',
  ),
  E_OUTDOOR_SIZE: e(
    "An outdoor surface must have a positive size.",
    "An `outdoor … at (x,y) size WxH` statement's width or height evaluated to zero or a negative number, so there is no ground to draw, hatch or measure.",
    "Give it a positive `size W x H` — the surface's extent in plan. For a shape that is not a rectangle, use the `polygon` spelling instead.",
    "outdoor lawn at (0,0) size 0x4000   # error: zero width",
    "outdoor lawn at (0,0) size 4000x4000   # fixed: a positive width",
  ),
  E_OUTDOOR_POLY_DEGENERATE: e(
    "An outdoor ring is degenerate, or a balcony was given one.",
    "Either an `outdoor … polygon …` ring has fewer than 3 effective vertices once duplicate and collinear points are removed (so it encloses no area), or the ring was written on a `balcony`, which is rectangle-only: a balcony's railing is derived per EDGE — top, bottom, left, right — and a ring has no such edges.",
    "Give the ring at least 3 corners that are not all on one line. For a balcony, use `at (x,y) size WxH`; a polygonal balcony is deferred by name, not supported.",
    "outdoor paving polygon (0,0) (1000,0) (2000,0)   # error: all three are collinear",
    "outdoor paving polygon (0,0) (1000,0) (2000,1000)   # fixed: the third point turns a corner",
  ),
  E_OUTDOOR_POLY_SELF_INTERSECT: e(
    "An outdoor ring crosses itself.",
    "The vertices of an `outdoor … polygon …` describe a ring whose edges intersect (a bow-tie), so it encloses no single area — there is no unambiguous surface to hatch or to measure. Usually two vertices in the wrong order.",
    "Reorder the vertices so the ring is a simple polygon, walking the outline once without crossing back over itself.",
    "outdoor deck polygon (0,0) (4000,4000) (4000,0) (0,4000)   # error: a bow-tie",
    "outdoor deck polygon (0,0) (4000,0) (4000,4000) (0,4000)   # fixed: traced once around",
  ),
  E_OUTDOOR_RAIL: e(
    "A `rail` clause on something that is not a balcony, or an unknown edge word.",
    "`rail` names which edges carry a railing, and only a `balcony` has one. Written on any other ground surface it has no meaning — and a clause with no meaning is refused rather than silently dropped, so a plan never draws differently from what it says. The same code covers an edge word outside `top|bottom|left|right|all|none`.",
    "Delete the clause, or make the surface an `outdoor balcony`. For an unknown word, use one of the six edge words.",
    "outdoor deck at (0,0) size 3000x2000 rail all   # error: a deck has no railing",
    "outdoor deck at (0,0) size 3000x2000   # fixed: the clause deleted",
  ),
  E_OUTDOOR_STEPS: e(
    "A surface's `steps` clause cannot be drawn.",
    "`outdoor … steps down|up <side> risers <n> going <mm> [drop <mm>]` leads outside steps off one side of a rectangular surface. It is refused on a `balcony`, on `water` and on a `polygon`, whose sides have no name; for `risers` that is not a whole number from 2 to 64 (one riser has no tread: it is a kerb); and for a `going` or a `drop` that is not positive (`down` or `up` already says the direction). The surface is kept and drawn without its steps.",
    "Write the steps on a rectangular surface other than a `balcony` or `water` (a raised platform is a `deck`), with `risers` 2 to 64 and a positive `going` and `drop`. For steps off a ring, or narrower than the surface, put a small rectangular `paving` at its edge and write them there.",
    "outdoor paving at (0,0) size 1200x1500 steps down left risers 1 going 300   # error: one riser has no tread",
    "outdoor paving at (0,0) size 1200x1500 steps down left risers 2 going 300   # fixed: two risers, one tread",
  ),
  E_FENCE_CURVED: e(
    "A fence cannot have a curved (`arc`) edge.",
    "An `arc … radius …` clause appeared inside a `fence { … }` body. The post pitch, the panel offset and the reported `length_mm` are all measured along a STRAIGHT run, so a faceted curve would silently measure the facets rather than the arc — this release refuses rather than approximating (the same decision `roof` makes with `E_ROOF_CURVED`).",
    "Approximate the curve with short straight runs, which is what a fence built on a curve actually is.",
    "fence picket { (0,0) arc (3000,3000) radius 3000 }   # error: curved edge",
    "fence picket { (0,0) (1000,300) (2000,1000) (2700,2000) (3000,3000) }   # fixed: short straight runs",
  ),
  E_SITE_BOUNDARY_DEGENERATE: e(
    "The site `boundary` encloses no lot.",
    "A `site { boundary … }` ring has fewer than 3 effective vertices once duplicate and collinear points are removed, so there is no lot to draw a property line round or to report an area for.",
    "Give the boundary at least 3 corners that are not all on one line.",
    "site { street north\n  boundary (0,0) (10000,0) (20000,0) }   # error: all three points lie on one line",
    "site { street north\n  boundary (0,0) (10000,0) (20000,10000) }   # fixed: the third point makes a triangle",
  ),
  E_SITE_BOUNDARY_SELF_INTERSECT: e(
    "The site `boundary` crosses itself.",
    "The vertices of a `site { boundary … }` describe a ring whose edges intersect, so it encloses no single lot and `describe --json`'s `site.lot_area_m2` would have no honest value. Usually two vertices in the wrong order.",
    "Reorder the vertices so the boundary walks the lot line once without crossing back over itself.",
    "site { street north\n  boundary (0,0) (10000,10000) (10000,0) (0,10000) }   # error: a bow-tie",
    "site { street north\n  boundary (0,0) (10000,0) (10000,10000) (0,10000) }   # fixed: traced once around",
  ),
  W_OUTDOOR_OVERLAPS_ROOM: w(
    "A ground surface is laid over a room's floor.",
    "An `outdoor` surface's extent overlaps the floor of a room by more than a shared edge. Almost always a coordinate slip — a terrace written from the wrong corner, or a lawn given the building's own extent. It matters because ground and floor are reported in SEPARATE totals (`totals.outdoor_area_m2` and `totals.floor_area_m2`), so the overlapping piece is counted twice by anything that adds them for a plot figure. A surface that merely touches a room along its edge — a patio flush against the house — does NOT trip this. The footprint of a surface's `steps` is read as well, and the message then says that it is the steps.",
    "Move or resize the surface so it sits outside the building's rooms. If the overlap is deliberate (a covered terrace drawn under a room), the two are genuinely different things and one of them is the wrong element.",
    'room id=liv at (0,0) size 5000x4000 label "Living"\noutdoor paving at (1000,1000) size 3000x2000   # warning: on the living-room floor',
    'room id=liv at (0,0) size 5000x4000 label "Living"\noutdoor paving at (0,4000) size 5000x2000   # fixed: beside the floor',
  ),
  W_BALCONY_NO_DOOR: w(
    "A balcony with no way onto it.",
    "An `outdoor balcony` has no `door` and no way through a `window` within one wall thickness of any of its edges, so the drawing shows a slab that cannot be reached. A window counts as well as a door, because a full-height window is a normal way onto a balcony: `sill 0` counts, and so does a window with no `sill` clause, whose 900 mm is only the default. A window whose authored `sill` is above 0 stops above the floor and does not count; the message then gives the sill. A `fixed` or `tilt` window does not count whatever its sill: nobody walks through it.",
    "Add a door (or a full-height window) on the wall the balcony hangs off — the usual fix — or move the balcony to the facade that already has one.",
    "outdoor balcony at (2000,7200) size 4000x1600   # warning: no opening within reach",
    "wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,7200) (0,7200) close }\ndoor at (4000,7200) width 900 wall w\noutdoor balcony at (2000,7200) size 4000x1600   # fixed: a door opens onto it",
  ),
});
