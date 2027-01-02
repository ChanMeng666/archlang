/**
 * Error catalogue: the openings family. Doors and windows: sizes, kinds, hosts, heights and
 * swings, and the `openings` lint family.
 *
 * Merged into `ERROR_CATALOG` by `mergeFamilies` in `src/error-catalog.ts`; each code is written once, as its key.
 */

import { defineEntries, e, elementField, mmField, readingFields, sideField, sometimes, w } from "./entry.js";

const cornerHint =
  "The check skips storeys without walls. A wall of thickness t reaches t/2 + max(t, 1) mm from its centreline. The nearest point may be a wall corner, or a room corner may fall between the jambs. Among equally near walls, the note favours a matching wall reference, then walls with explicit ids, then category and id in code unit order. For automatic ids the wall dimensions and directed segments take precedence over the id. `fix` attaches it only to the wall it names, or that divides the two rooms it stands between.";

const onWall =
  "Use `on <wall> at <position>` for a wall with an id. A percentage measures the whole wall, including every side of a closed wall. `wall <id|category>` only filters walls and leaves the point where it is.";

const offered =
  "Where the warning carries a fix, `archlang fix` applies it only when it is machine-applicable: the statement is on one line and shows which wall it means, and nothing stands in the way. Any other fix needs `--unsafe`.";

export const OPENINGS_ENTRIES = defineEntries({
  E_ARC_DOORWAY_WIDTH: e(
    "The doorway is too wide for the curved wall.",
    "Parallel jambs need to cross the narrow face of the wall.",
    "Reduce the width below twice the wall radius minus the wall thickness.",
    "wall id=w exterior thickness 200 { (0,0) arc (2000,0) radius 1000 cw }\ndoor on w at 50% width 1800",
    "wall id=w exterior thickness 200 { (0,0) arc (2000,0) radius 1000 cw }\ndoor on w at 50% width 1700",
  ),
  E_DOOR_WIDTH: e(
    "Door must have a positive width.",
    "A door's width evaluated to zero or a negative number.",
    "Give the door a positive `width`.",
    "door at (0,0) width 0   # error",
    "door at (0,0) width 900   # fixed: a positive width",
  ),
  E_DOOR_KIND_CLAUSE: e(
    "That clause is not available on this kind of door.",
    "A `door` statement carries a clause its kind has no meaning for: `hinge` on any of the sliding family (`sliding`/`glazed_sliding`/`barn`/`bifold`/`pocket` — nothing is hinged to a jamb) or on a `double` door (a leaf hangs on each jamb, so there is no side to choose), `swing` on a `sliding`, `glazed_sliding` or `pocket` door (the panel stays in the plane of the wall, or inside it), or `slide`/`open` on a `hinged` or `double` door (nothing travels along the wall). `lift` (where the open panel goes) belongs to `garage` only, and a `garage` door takes nothing else. `leaf` and `clear opening` (the sizes of a swinging leaf) belong to `hinged` and `double` only. `reveal` and `frame` (where the frame stands in the wall) belong to every kind but `barn`, which hangs on the face of its wall, and `garage`, whose panel stands behind it. `slide both` (two leaves that part from the middle) belongs to `barn`, `pocket` and `glazed_sliding` only: `sliding` and `bifold` do not take it, so there it is this error at the word `both`, with no machine fix (the kind is the author's choice). ArchLang refuses rather than draws the statement as if the clause were absent — silently ignoring a written clause is the silent-error design this project rules out (the v1.23 precedent: rectangle-only clauses REFUSE a polygon room rather than approximate it).",
    "Delete the clause (the machine-applicable fix does exactly that), or change the door's kind to one the clause belongs to. `swing` on a `barn` or `bifold` door is legal and means which FACE of the wall the panel hangs on or folds toward — it is not a leaf arc.",
    "door pocket on w1 at 50% width 900 hinge left   # error: a pocket door has no hinge",
    "wall id=w1 exterior thickness 200 { (0,0) (4000,0) }\ndoor pocket on w1 at 50% width 900   # fixed: no hinge clause",
  ),
  E_DOOR_LANDING: e(
    "A door's `on <stair>.landing` names no landing it can stand on.",
    "`door … on <stair>.landing [<n>]` stands the door on a landing of a turning stair, whose height comes from the stair. It is refused where that cannot be: no turning stair of that id is written on this storey (in the same component, if the door is in one); the stair is `dir down` here, so its landings are below this floor; the stair has several landings and no number is written, or has no landing of that number; the landing is `winders`, tapered steps with no floor to stand on; or no face of the door's wall touches the landing along the whole doorway (within half a `grid`, at least 1 mm).",
    "Write the door on the storey where the stair is `dir up`, name a level landing by its number as a person climbs, and stand its wall against that landing's edge. A door that stands on the floor takes no `on`.",
    "stair id=st1 dir up width 1000 { flight at (0,1100) size 1000x1300 landing at (0,100) size 2000x1000 flight at (1000,1100) size 1000x1300 }\nwall id=n exterior thickness 200 { (0,0) (4000,0) }\ndoor on n at 1800 width 900 on st1.landing   # error: half of the doorway is past the landing",
    "stair id=st1 dir up width 1000 { flight at (0,1100) size 1000x1300 landing at (0,100) size 2000x1000 flight at (1000,1100) size 1000x1300 }\nwall id=n exterior thickness 200 { (0,0) (4000,0) }\ndoor on n at 1000 width 900 on st1.landing   # fixed: the whole doorway is against it",
  ),
  E_DOOR_LEAF: e(
    "A door's `leaf` or `clear opening` does not fit.",
    "`width` is the hole in the wall. `leaf <mm>` is the door that hangs in it, centred, and `clear opening <mm>` is what it leaves to walk through. So the leaf can be no wider than the hole, and the clear opening no wider than the leaf (or than the hole, with no `leaf` written). On a `double` door `leaf` is one leaf, and two together can be no wider than the hole; `clear opening` is the width with both open, no wider than the two leaves. Each must be more than 0.",
    "Write the sizes so that `width` ≥ `leaf` ≥ `clear opening` (on a `double` door, `width` ≥ twice the `leaf` ≥ `clear opening`), or leave out the one you do not know: without `leaf` the door fills the hole, and without `clear opening` the clear width is estimated.",
    "wall id=w1 exterior thickness 200 { (0,0) (4000,0) }\ndoor on w1 at 50% width 900 leaf 926   # error: wider than the hole",
    "wall id=w1 exterior thickness 200 { (0,0) (4000,0) }\ndoor on w1 at 50% width 1000 leaf 926 clear opening 865   # fixed: each fits in the one before",
  ),
  E_DOOR_KIND_CURVED: e(
    "A sliding-family or garage door cannot sit on a curved wall.",
    "The panel of a `sliding`, `glazed_sliding`, `barn`, `bifold` or `pocket` door is a straight rectangle running along a straight track, and its pocket/track geometry is straight by construction — none of that survives on a wall whose hosting edge is an `arc`. A hinged leaf does survive (it hangs on a jamb of the curved opening, closing along the chord to the other, and its swing is measured where it is drawn), and so do a `double` door's two (one on each jamb, each measured where it is drawn), so only the sliding family and `garage` are refused. Refusing is deliberate: drawing a straight panel across a curved reveal would be a wrong drawing with no diagnostic.",
    "Use a `hinged` door on the curve (the default — delete the kind word), or move the door onto one of the wall's straight runs.",
    "wall w1 thickness 200 { (0,0) arc (6000,0) radius 4000 }\ndoor pocket on w1 at 50% width 900   # error: curved host",
    "wall w1 thickness 200 { (0,0) arc (6000,0) radius 4000 }\ndoor on w1 at 50% width 900   # fixed: a hinged door, the default",
  ),
  E_DOOR_OPEN_RANGE: e(
    "`open` must be between 0 and 1.",
    "`open <f>` is the fraction of its travel a sliding-family panel is DRAWN at — 0 is closed, 1 fully open — so a value outside `[0,1]` names a position the panel cannot reach. It is a drawing fact only: nothing measured (`lint`, `describe`, the intent channel) reads it, so a half-open door can never silence a clearance warning.",
    "Give `open` a fraction in `[0,1]`; `archlang fix` clamps it to the nearer end for you, unless the statement draws several doors from a computed `open`. Omit it entirely for the default 0.5.",
    "door sliding on w1 at 50% width 1600 open 1.5   # error: outside [0,1]",
    "wall id=w1 exterior thickness 200 { (0,0) (4000,0) }\ndoor sliding on w1 at 50% width 1600 open 1   # fixed: within [0,1]",
  ),
  E_DOOR_LIFT: e(
    "Garage doors with `lift standard` or `lift high` need a `head`, and `lift high` a length below it. `lift vertical` needs neither.",
    "`lift standard|high <mm>|vertical` says where a `garage` door's panel goes when it opens, and the plan draws how far it reaches into the room: the `head` for `standard`, the `head` less the length for `high`. Either is refused on a door that writes no `head`, because the default head is an assumption and a depth drawn from it would look measured. The length after `high` counts from the head of the opening up to where the panel turns level, so it must be more than 0 (at 0 the panel turns at the head: `lift standard`) and less than the `head` (from there on nothing is left to turn level: `lift vertical`). `lift vertical` reaches nowhere into the room and needs no `head`.",
    "For `lift standard` or `lift high`, write `head` in mm. The `high` length must be positive and below the head. Use `lift vertical` for no overhead panel.",
    "wall id=w exterior thickness 240 { (0,0) (6000,0) }\ndoor garage on w at 50% width 3500 lift standard   # error: no head",
    "height 4000\nwall id=w exterior thickness 240 { (0,0) (6000,0) }\ndoor garage on w at 50% width 3500 lift standard head 3500   # fixed: the panel is 3500 deep",
  ),
  E_HEIGHT_RANGE: e(
    "A height is outside the range a storey can be built at.",
    "A `height`, `slab`, `clear`, `sill` or `head` clause, a `roof`'s `eaves`, `ceiling` or `flat`, or a `height` in a cabinet's `sections`, evaluated to a number no building has: zero or negative, not finite, or above 100 m. A clause value must lie in (0, 100 m]; a roof plane's derived height must lie in [−100 m, 100 m] (the lower bound is a terrain's ground bound): a steep `pitch` over a wide span or a long `overhang` is refused at its `pitch`, and a lining that a `slope` lifts past 100 m at its `slope`. A wall or a head at zero is not a low one, it is a missing one. A window `sill` of exactly 0 is the one exception and is legal — it means a floor-length window. **The range guards the ENDS, not the units:** heights are millimetres like every other number in the language, so `height 3` is three millimetres, is inside the range, and is accepted — the compiler will not guess that three metres was meant, because that would put a number in the datum the author never wrote.",
    "Write the height in millimetres. Dropping a `height`, `sill` or `head` clause restores its default — 3000 for a storey, 2100 for a door or window head, 900 for a window sill. For an opening, the automatic fix can drop a lone height clause if the defaults fit. A storey without its `slab` or `clear` simply states none. A `height` in a cabinet's `sections` has no default and no automatic fix: write one in range. A roof clause carries no automatic fix. Lower the clause value or the `pitch` or `overhang` that determines it.",
    "wall id=w1 exterior thickness 200 height 0 { (0,0) (4000,0) close }   # error: a wall with no height",
    "wall id=w1 exterior thickness 200 height 2700 { (0,0) (4000,0) close }   # fixed: 2700 mm",
  ),
  E_CLEAR_SCOPE: e(
    "A multi-storey plan writes `clear` on the plan's `height` line.",
    "`height <mm> clear <mm>` states a single-storey plan's clear height. In a plan of `level` blocks the plan-level `height` is only every storey's default, and a default clear height is nothing the author said about any one storey, so each storey writes its own in its header.",
    "Move the clause into each `level` header, after the storey's `height` and `slab`.",
    'height 3000 clear 2400   # error: the plan has levels\n  level 1 "Ground" { }',
    'level 1 "Ground" height 3000 clear 2400 { }   # fixed: in the level header',
  ),
  E_DATUM_LEVEL: e(
    "A `datum level` names no storey of the plan.",
    "`datum level <n>` sets the finished floor of a declared `level` to ±0. `describe()` reports the lowest storey's elevation in `heights.elevation` and each declared storey's in `levels[i].heights.elevation`. Even a single `level` block can serve as the datum. With no `level` blocks, the only floor is already at ±0.",
    "Name a declared storey (its number, as its `level` header writes it), or delete the line.",
    'datum level 3   # error: the plan has no level 3\n  level 0 "Ground" { }\n  level 1 "Upper" { }',
    'datum level 1   # fixed: the upper storey is ±0\n  level 0 "Ground" { }\n  level 1 "Upper" { }',
  ),
  W_CLEAR_HEIGHT_MISMATCH: w(
    "A storey's written clear height disagrees with the one its heights give.",
    "A `level … clear <mm>` is reported as written. The same storey's `height` less the `slab` the storey above writes gives a second value, and the two differ by 0.001 mm or more (the precision the language prints a number in), so one of the three numbers is likely wrong.",
    "Correct the `clear`, the storey's `height` or the upper storey's `slab`, or drop the `clear` and let `describe()` derive it.",
    "level 1 height 3000 clear 2400 { }\n  level 2 slab 300 { }   # warning: 3000 - 300 = 2700",
    "level 1 height 3000 clear 2700 { }\n  level 2 slab 300 { }   # fixed: 3000 - 300 = 2700",
  ),
  W_STOREY_TOO_LOW: w(
    "A storey's written height is too low for its clear height or for the slab above.",
    "A storey's `height` runs from its floor to the floor above, so it holds both the clear height and the `slab` the storey above writes. It is reported when that `slab` is as deep as the `height` or deeper, or when the storey's own `clear` is more than its `height` and no slab above gives a value to compare (`W_CLEAR_HEIGHT_MISMATCH` does that). A storey that writes no `height` is not judged. Nothing is changed: `describe()` reports what was written.",
    "Raise the `height`, or lower the `slab` of the storey above or the `clear`, whichever number is wrong.",
    "level 1 height 300 { }\n  level 2 slab 320 { }   # warning: the slab above is deeper than the storey",
    "level 1 height 3000 { }\n  level 2 slab 320 { }   # fixed: 2680 clear",
  ),
  E_SILL_ABOVE_HEAD: e(
    "A window's sill sits at or above its head.",
    "A `window`'s `sill` is the bottom of the glazing and its `head` is the top, both measured from this storey's floor. When the sill is not below the head there is no opening between them — the statement describes a window with no glass in it. Refused, and never swapped by the compiler: which of the two is wrong is for the author to say, by an edit or by running the fix.",
    "Lower the `sill` below the `head`, or raise the `head`; a high window writes both, since the default head is 2100 mm. When both are written the wrong way round, `archlang fix` exchanges them. Otherwise the fix drops the `sill` clause for the 900 mm default: `maybe-incorrect`, since it loses a number you wrote, and not offered when the head is no higher than that default. Neither is offered when the statement draws several openings from computed heights.",
    "window id=w on wall1 at 50% width 1200 sill 2400 head 2100   # error: sill above head",
    "wall id=wall1 exterior thickness 200 { (0,0) (4000,0) }\nwindow id=w on wall1 at 50% width 1200 sill 900 head 2100   # fixed: sill under head",
  ),
  E_OPENING_ABOVE_WALL: e(
    "An opening's head is above the wall it is cut in.",
    "A `door`/`window`/`opening` whose `head` exceeds its host wall's own `height` would run out through the top of the wall. The wall's height is the authored `wall … height`, else this storey's, else the 3000 mm default — so this fires on a low parapet or a short storey as readily as on a mistyped head. In a room with a `floor_offset` the head is counted from that room's floor, between two rooms from the higher one, and the wall still from the storey floor.",
    "Keep the `head` at or below the wall top and above the `sill`, or raise the wall with `wall … height`. The automatic fix can lower a written `head` to the wall top, counted from the floor the opening stands on, only for a single opening with a valid sill below that height.",
    "wall id=w1 exterior thickness 200 height 2200 { (0,0) (4000,0) close }\n  door id=d on w1 at 50% width 900 head 2400   # error: head above a 2200 wall",
    "wall id=w1 exterior thickness 200 height 2200 { (0,0) (4000,0) close }\n  door id=d on w1 at 50% width 900 head 2100   # fixed: the head is under the wall top",
  ),
  E_OPENING_ON_DEMOLISHED_WALL: e(
    "A door, window or opening stands in a wall marked `status demolish`.",
    "A `wall … status demolish` (or a `walls from rooms … status demolish` statement) is a wall the remodel takes out: it is drawn, but it encloses nothing, hosts nothing and counts in no area. A `door`/`window`/`opening` hosted on it would stand in a wall that is no longer there, so the plan contradicts itself.",
    "Remove the opening (it goes with the wall), host it on a wall that stays, or keep the wall: `status existing` (or no `status` at all).",
    "wall id=p partition thickness 100 status demolish { (4000,0) (4000,5000) }\n  door id=d on p at 50% width 800   # error: the wall is being demolished",
    "wall id=p partition thickness 100 { (4000,0) (4000,5000) }\n  door id=d on p at 50% width 800   # fixed: the wall stays",
  ),
  E_WINDOW_CORNER: e(
    "A window placed `at corner` does not stand at a true corner of two walls.",
    "`window on <room>.<edge> at corner <room>.<edge>` runs a window to the corner the two edges make, with a window on each of the two walls, and no wall left at the corner between them. So it is refused where that is not what the plan says: on a door or a cased opening; on `on <wall>`, since a corner is read from a room's edges; on two edges that do not meet at an end, or belong to different rooms; where either edge has no exterior wall that stays and ends exactly on the corner (a wall running on past it, a partition, a demolished wall); where a third wall or a column stands at the corner; on a window no wider than the other wall is thick; with no window at the corner on the other wall, or more than one; on two windows with different `sill`, `head`, `reveal` or `frame`; on two measured by `reveal` in walls of different thickness; and on a `hinge` naming the corner end, since a hinge needs a jamb and no wall is left there. A polygon's side words name its outermost runs, which meet only at convex corners, so a re-entrant corner cannot be named. Refused, never approximated: taking away the wall at a corner is a statement about the corner.",
    "Write the other window (the hint quotes it), name two edges of one room that meet at an end, or stand the window clear of the corner with `at <mm> from <room>.<edge>`.",
    "room id=r at (0,0) size 4000x3000\n  walls from rooms exterior 200 partition 100\n  window id=n on r.top at corner r.right width 1500   # error: no window on r.right",
    "room id=r at (0,0) size 4000x3000\n  walls from rooms exterior 200 partition 100\n  window id=n on r.top at corner r.right width 1500\n  window id=e on r.right at corner r.top width 1500   # fixed: the window on r.right",
  ),
  E_REVEAL_SIDE: e(
    "`reveal` names a face of the wall that the plan does not single out.",
    "`reveal outside|inside|<room> <mm>` on a `window` or a `door` measures the frame's place from one face of its wall. `inside` is the face with floor beside it (a room or a `void`), `outside` the other. Both words need floor on exactly one side: a wall between two rooms, or inside one room, has it on both, and a free-standing wall on neither. A room's id names the face that room is on, so the room must stand beside the wall at the opening, on one side only. The sides are read as they are for the window's sill. Refused, never guessed: the opening is drawn with its frame in the middle.",
    "Name the face by the room on that side, as the hint writes it, or leave `reveal` out and keep `frame`, which stands in the middle of the wall.",
    "room id=a at (0,0) size 3000x3000\n  room id=b at (3000,0) size 3000x3000\n  wall id=w1 partition thickness 300 { (3000,0) (3000,3000) }\n  window on w1 at 50% width 900 reveal outside 50   # error: floor on both faces",
    "room id=a at (0,0) size 3000x3000\n  room id=b at (3000,0) size 3000x3000\n  wall id=w1 partition thickness 300 { (3000,0) (3000,3000) }\n  window on w1 at 50% width 900 reveal a 50   # fixed: the face in room a",
  ),
  E_REVEAL_DEPTH: e(
    "The frame of a window or a door does not fit in the thickness of its wall.",
    "`reveal … <mm>` is the distance from the named face to the near side of the frame, and `frame <mm>` the frame's depth, 60 mm where `reveal` is written without it. The distance is 0 or more, the depth more than 0, and the two together are at most the wall's thickness: equal is allowed, with the frame flush with the far face. Refused, never clamped.",
    "Write a distance up to the one the hint gives, or a shallower `frame`. Check that the distance runs from the face to the frame, not to the glass or the leaf.",
    "room id=r at (0,0) size 4000x3000\n  walls from rooms exterior 300 partition 100\n  window on r.top at center width 1200 reveal outside 260 frame 70   # error: 330 mm in a 300 mm wall",
    "room id=r at (0,0) size 4000x3000\n  walls from rooms exterior 300 partition 100\n  window on r.top at center width 1200 reveal outside 230 frame 70   # fixed: flush with the inner face",
  ),
  E_SWING_SIDE: e(
    "`swing inward` or `swing outward` on a wall with no single inside.",
    "`swing inward|outward` is relative to the building: `inward` opens the leaf towards the one face of the host wall that has floor (on a wall at least 400 mm thick, or beside a `polygon` or `circle` room, check just past each face first, then one wall thickness from the centreline if both sides agree. Beside such a room, floor anywhere between the two counts if neither finds any. On a thinner wall with only rectangular rooms beside the door, use the second distance, and where neither side has floor there, a rectangular room that ends before it), `outward` away from it. A wall between two rooms (or one free-standing inside a room) has floor on both faces, a garden wall has it on neither, and a door with no host wall has no faces at all, so neither word picks a side, and guessing one would put the leaf where the author did not mean it. The door falls back to its default swing. A door whose placement was refused is not told this as well: the refusal is the report.",
    "Name the room the leaf opens into with `swing into <room>`, or write the wall-relative `swing in|out` (`in` is the right-hand side of the wall's drawn direction on the page, `out` the left).",
    "wall id=w1 partition thickness 100 { (3000,0) (3000,3000) }\nroom id=a at (0,0) size 3000x3000\nroom id=b at (3000,0) size 3000x3000\ndoor on w1 at 50% width 800 swing inward   # error: floor on both faces",
    "wall id=w1 partition thickness 100 { (3000,0) (3000,3000) }\nroom id=a at (0,0) size 3000x3000\nroom id=b at (3000,0) size 3000x3000\ndoor on w1 at 50% width 800 swing into a   # fixed: the room the leaf opens into",
  ),
  E_WINDOW_KIND_CLAUSE: e(
    "That clause is not available on this kind of window.",
    "A `window` statement carries `hinge` on a window that hangs on no jamb: a window with no kind, or a `fixed`, `tilt` or `sliding` one. Only `casement` and `tilt_turn` take it. ArchLang refuses rather than draws the statement as if the clause were absent, as it does for a door (`E_DOOR_KIND_CLAUSE`).",
    "Delete the clause (the machine-applicable fix does exactly that), or change the window's kind to `casement` or `tilt_turn`.",
    "window fixed on w1 at 50% width 1500 hinge left   # error: a fixed window has no hinge",
    "wall id=w1 exterior thickness 200 { (0,0) (4000,0) }\nwindow fixed on w1 at 50% width 1500   # fixed: no hinge clause",
  ),
  E_WINDOW_WIDTH: e(
    "Window must have a positive width.",
    "A window's width evaluated to zero or a negative number.",
    "Give the window a positive `width`.",
    "window at (0,0) width 0   # error",
    "window at (0,0) width 1200   # fixed: a positive width",
  ),
  E_OPENING_DATUM: e(
    "The opening has no usable datum or the grid changes its measurement.",
    "A relational opening (`door|opening … between A and B`, `door|window|opening … on <room>.<edge>`) is placed along the shared edge run or the edge by `center`, `<mm> from start|end`, `<mm> from <room>.<edge>` or `axis <label>` (ADR 0028 §5). A door or a cased opening must write one (a door is held to an end or an edge, never centred by default); a plain `at <mm>` or `at <pct>%` names no datum there. `from <room>.<edge>` needs an edge perpendicular to the run through one of its ends (not a parallel edge, a centre line `cx|cy`, or an edge meeting the run elsewhere), and `axis <label>` an axis that crosses the run. On a pair that shares several edges only `from <room>.<edge>` picks one, so the code here means an edge that meets none of them at an end, and any other position is `E_OPENING_HOST_AMBIGUOUS`. On the existing `on <wall> at …` form the same datums are read where the datum line crosses the wall's straight run at exactly one point. Arithmetic on a positioning axis in any of these positions (`at axis.2 + 500`, under `from` or `%` too) is refused here as well: an axis is a plan coordinate and a position along a wall a distance along it, so the result would land on the axis only on a wall that starts at 0. With `to jamb` the grid must preserve the width and the distance to the near jamb. With `from face` there must be a perpendicular wall at the mark and all such faces must agree. A missing face, conflicting faces or a grid that moves the opening all give this error. A named jamb needs a unique opening already placed in the same group and storey, wholly on this run and on the same straight segment. The span points at the position or the datum.",
    "Write a position the run can read: `at 600 from start`, `at 600 from end`, `at center`, or an edge through one end of the run (`from a.top` on a vertical run). On a pair that shares several edges only the edge will do: write the position the hint quotes. For arithmetic on an axis, write `at axis <label>` to stand on it, or the distance along the wall the hint quotes. For `face`, check that one wall continues and the meeting faces agree. With `to jamb`, choose a gap and width that let the grid preserve both width and centre. A fix can add an end to a bare offset or replace a parallel edge (maybe-incorrect). Edit any placeholders.",
    "room id=a at (0,0) size 4000x3000\nroom id=b at (4000,0) size 3000x3000\nwalls from rooms exterior 200 partition 100\ndoor between a and b width 800   # error: a door needs a position",
    "room id=a at (0,0) size 4000x3000\nroom id=b at (4000,0) size 3000x3000\nwalls from rooms exterior 200 partition 100\ndoor between a and b at 1500 from start width 800   # fixed: the door has a position",
  ),
  E_OPENING_HOST_AMBIGUOUS: e(
    "A relational opening's run carries more than one wall and its position does not land it on one, its position does not pick one of the edges two rooms share, or an `open between` clause names a pair that shares more than one edge.",
    "`door|opening … between A and B` stands in the one wall body on the pair's shared edge run (ADR 0028 §5). Two authored halves, or an authored span beside a derived remainder (the `~2` pieces coexistence leaves), give more than one, and the compiler does not choose between them (ADR 0005). `… on <room>.<edge>` stands in one exterior wall body on that edge. An edge can carry several, part exterior and part partition, or exterior either side of a narrower neighbouring room: the position, measured along the whole room edge, says where the opening lands, and it stands in an exterior body when its whole span lies on that body and on no other wall. With an exterior body on the edge, a span that crosses from one body to the next, stands on a partition, stands on no body, or lies on two walls at once is refused here; with none it is `E_OPENING_NO_SHARED_WALL`. A `status demolish` wall still takes up the span it lies on, but it is no exterior body. A polygon room wrapped round its neighbour shares several edges with it, and only `at <mm> from <room>.<edge>`, with an edge that meets one of them at an end, picks one: `at center`, `from start|end`, `at axis <label>` or no position would be a choice the author did not write. `open between A and B` derives one opening on one edge, so such a pair has no single answer there either (ADR 0028 §3). The span points at the clause.",
    "On a room's edge with several walls: write the position the hint quotes for the exterior wall you mean, where it quotes one (a fix, when one is found, writes each; maybe-incorrect). On a run with more than one wall: make it one wall (drop the authored wall lying on the derived line, or join the halves), or place the opening `on <wall> at …` on the wall you mean. Where two placed components each draw a wall on the line, no wall has to go: write the `on <component>.<wall> at …` or `at (x,y)` the hint quotes (clear of the walls that meet it and of other openings; where a leaf swings and furniture before the opening are not checked, nor, inside a placed component, the walls outside it). On a pair that shares several edges: write the position the hint quotes, `at <mm> from <room>.<edge>`, or `at (x,y)` where no room edge picks the one you mean. On an `open between` clause: write the two rooms as one room if no boundary should stand between them, or remove the clause and write the statement the hint quotes, `opening id=o between A and B at <mm> from B.<edge> width <mm>`, or `opening at (x,y) width <mm>` where no room edge picks it (a derived wall has no id to name).",
    "room id=a at (0,0) size 4000x3000\nroom id=b at (4000,0) size 3000x3000\nwall id=half partition thickness 100 { (4000,0) (4000,1500) }\nwalls from rooms exterior 200 partition 100\ndoor between a and b at 600 from end width 800   # error: the authored half beside the derived remainder",
    "room id=a at (0,0) size 4000x3000\nroom id=b at (4000,0) size 3000x3000\nwalls from rooms exterior 200 partition 100\ndoor between a and b at 600 from end width 800   # fixed: one derived wall on the edge",
  ),
  E_OPENING_NIB: e(
    "A relational opening leaves too short a nib of wall at a junction; it is refused, never moved.",
    "A relational opening's jamb must stand at least `max(100 mm, host thickness / 2)` from the face of every wall meeting its host, no meeting wall may stand inside its span, and it must lie on its run and on its host wall (ADR 0028 §5). These are the default values and the measure `W_OPENING_AT_JUNCTION` warns with for a hand-placed opening, including its exemption for a cased opening flush (0 mm) with a meeting wall's face; `compile()` reads no lint profile. An `open between` boundary voided over its whole clear span is no meeting wall, unless the host stops at it with nothing carrying on: a jamb there has no wall beside it, and the message names the boundary and, where no wall stands either, the host's free end, because nothing is drawn along it. The author asked for a derived position, so the compiler refuses rather than slide it (ADR 0004, ADR 0005), and names the nearest legal position in the hint. The position named also keeps off what the refusal does not read and `lint` would report there: a wall that reaches the host by its square end only, a curved wall that passes it part-way along, and, where there is another place, a column before a door or a cased opening (on either side of the wall, whichever way a leaf swings). With no other place the hint says that a column stands in front of it. An opening placed `on <wall> at …` is not refused: it warns, as it always did. The span points at the clause.",
    "Use the suggested position or move a meeting wall. If no position fits, check the width at this centre. A fix can move or narrow the opening (maybe-incorrect).",
    "room id=a at (0,0) size 4000x3000\nroom id=b at (4000,0) size 3000x3000\nwalls from rooms exterior 200 partition 100\ndoor between a and b at 500 from start width 800   # error: the jamb is on the ring's face, with no nib",
    "room id=a at (0,0) size 4000x3000\nroom id=b at (4000,0) size 3000x3000\nwalls from rooms exterior 200 partition 100\ndoor between a and b at 1500 from start width 800   # fixed: a nib each side",
  ),
  E_OPENING_NO_SHARED_WALL: e(
    "A relational opening's run carries no wall (or, on a room edge, no exterior wall).",
    "`door|opening … between A and B` stands in the wall on the pair's shared edge run, derived or authored, and `… on <room>.<edge>` in the exterior wall on that edge (ADR 0028 §5). With no wall on the run, or with no exterior wall standing on an edge (one partition or several, an `open between` boundary, a `status demolish` wall), there is nothing to stand in; the compiler does not invent one. In a plan that writes imperial literals (`12ft`, `6in`; those of the modules it imports count too), a wall lying parallel to the line and overlapping it, off it by no more than half a millimetre per literal and 5 mm at most, is named in the first hint with both coordinates (never a demolished wall, nor a partition where the edge needs an exterior wall). The hint says the gap may be the rounding, not that it is: each literal rounds to a whole millimetre on its own, so `12ft` + `12ft` is 7316 where `24ft` is 7315, and a room edge built from a sum misses a wall drawn to the length written once. The span points at the clause.",
    "Add the wall (`walls from rooms` derives every shared edge; or write it by hand on that line), or place the opening `between` the two rooms that share the edge. On a room's partition a fix, when one is found, moves a door or an opening `between` the rooms, or a window to the room's one exterior edge (maybe-incorrect), else writes a placeholder.",
    "room id=a at (0,0) size 4000x3000\nroom id=b at (4000,0) size 3000x3000\nwall id=shell exterior thickness 200 { (0,0) (7000,0) (7000,3000) (0,3000) close }\ndoor between a and b at 600 from start width 800   # error: no wall on x 4000",
    "room id=a at (0,0) size 4000x3000\nroom id=b at (4000,0) size 3000x3000\nwall id=shell exterior thickness 200 { (0,0) (7000,0) (7000,3000) (0,3000) close }\nwall id=mid partition thickness 100 { (4000,0) (4000,3000) }\ndoor between a and b at 1500 from start width 800   # fixed: a wall on x 4000",
  ),
  E_OPENING_WIDTH: e(
    "Opening must have a positive width.",
    "A cased opening's width evaluated to zero or a negative number.",
    "Give the opening a positive `width`.",
    "opening at (0,0) width 0   # error",
    "opening at (0,0) width 900   # fixed: a positive width",
  ),
  W_SWING_ROOM_NOT_ADJACENT: w(
    "`swing into <room>` names a room the door does not border.",
    "A door's `swing into <room>` points the leaf toward a room, but that room does not share the door's host wall (its box does not touch the wall within tolerance), so which side it means is undefined. A door whose placement was refused is not told this as well: the refusal is the report.",
    "Point `swing into` at a room the door actually opens onto, or use explicit `swing in|out`. The door falls back to its default swing.",
    "wall id=w1 partition thickness 100 { (0,0) (4000,0) }\ndoor on w1 at 50% width 800 swing into faraway   # warning: not on this wall",
    "wall id=w1 partition thickness 100 { (0,0) (4000,0) }\ndoor on w1 at 50% width 800 swing in   # fixed: the wall-relative swing",
  ),
  W_DOOR_OFF_WALL: w(
    "Door does not lie on any wall.",
    `A door's position is outside the reach of the nearest matching wall, or no wall matches its reference. ${cornerHint} An offered edit stays clear of every wall that meets the run. Where a column stands within a door's width of the doorway, the edit says so and waits for review.`,
    `Move the door onto a wall. ${onWall} ${offered}`,
    "wall id=w exterior thickness 200 { (0,0) (4000,0) }\ndoor at (2000,500) width 900 wall w",
    "wall id=w exterior thickness 200 { (0,0) (4000,0) }\ndoor on w at center width 900",
  ),
  W_WINDOW_OFF_WALL: w(
    "Window does not lie on any wall.",
    `A window's position is outside the reach of the nearest matching wall, or no wall matches its reference. ${cornerHint}`,
    `Move the window onto a wall. ${onWall} ${offered}`,
    "wall id=w exterior thickness 200 { (0,0) (4000,0) }\nwindow at (2000,500) width 1200 wall w",
    "wall id=w exterior thickness 200 { (0,0) (4000,0) }\nwindow on w at center width 1200",
  ),
  W_OPENING_OFF_WALL: w(
    "Opening does not lie on any wall.",
    `A cased opening's position is outside the reach of the nearest matching wall, or no wall matches its reference. ${cornerHint}`,
    `Move the opening onto a wall. ${onWall} ${offered}`,
    "wall id=w exterior thickness 200 { (0,0) (4000,0) }\nopening at (2000,500) width 1000 wall w",
    "wall id=w exterior thickness 200 { (0,0) (4000,0) }\nopening on w at center width 1000",
  ),
  W_OPENING_HOST_TIE: w(
    "A component's opening stands equally near two walls outside it.",
    "A door, window or cased opening written at a point in a `place`d component, on no wall the component draws, is hosted after placement by the nearest standing wall of the plan, where that wall reaches it. Here two different walls are equally near (two walls drawn on one line, or a point on the joint of two walls). The answer does not depend on the order the walls are written in: neither wall is cut and the opening keeps what it had. Two segments of one wall are not a tie, and a wall being demolished is never counted.",
    "Follow the hint, whose statement compiles. Where the two walls differ in category, add `wall exterior` or `wall partition` to the statement in the component. Otherwise write the opening in the plan that draws the walls, with `wall <id>`, or `between <A> and <B> at center` for a partition derived from rooms. Moving the opening off the joint, or drawing the two walls on different lines, also clears it. A component cannot name a wall outside itself.",
    "component entry() {\n  door at (2000,0) width 900\n}\nwall id=a exterior thickness 200 { (0,0) (4000,0) }\nwall id=b exterior thickness 200 { (0,0) (4000,0) }\nplace entry() as e at (0,0)   # warning: a and b are equally near",
    "component entry() {\n  door at (2000,0) width 900\n}\nwall id=a exterior thickness 200 { (0,0) (4000,0) }\nwall id=b exterior thickness 200 { (0,3000) (4000,3000) }\nplace entry() as e at (0,0)   # fixed: only a runs under the door",
  ),
  W_OPENING_AT_JUNCTION: w(
    "An opening runs into a wall junction, or leaves too short a nib of wall beside a jamb.",
    "A door, window or cased opening sits on its host run where another wall meets it — a tee, a crossing, a host that itself ends on another wall, or a corner — and either that wall's body stands inside the opening's span, or the nib of wall between a jamb and that wall's FACE is shorter than `max(minJunctionNibMm, host thickness × junctionNibThicknessRatio)` (100 mm and half the thickness by default). The meeting wall's footprint is where its two face lines cross the host's face line, so an angled wall is measured at the face. A curved wall that meets the host at both ends has a footprint at each end and none between them, unless its bow never leaves the host's body. A curved wall that crosses the host's centreline part-way along itself counts where it crosses, with or without a vertex there; one that only touches the host's side does not. A wall that stops short of the host's face by less than half its own thickness counts too, because its square end is drawn against the host. On a curved host only the two ends are measured. The host run is the whole straight run: a wall meeting it past an in-line vertex of the host, or past the joint where another wall of the same thickness carries the line on (within 5 degrees and 1 mm), counts too. **Why:** a jamb needs a return of wall to carry its frame and architrave or its lining (100-150 mm in trade practice), and a wall inside an opening is a pier standing in it, which also leaves the rooms it serves a guess. The thickness limb is `W_DOOR_NEAR_CORNER`'s threshold read at the face instead of the centreline: for two walls of one thickness, a nib of one thickness to the corner point is a nib of half the thickness to the meeting face. **A door `W_DOOR_NEAR_CORNER` reports is not measured here at its host's corners** (one defect, one warning), only against tees and crossings, and every plan's `W_DOOR_NEAR_CORNER` output is unchanged. A door that rule passes is measured at corners too: on a thin wall its one thickness to the corner's centreline point is less than this rule's nib at the face (a 100 mm partition: 50 mm at the face, against 100). A cased opening whose jamb lands flush (0 mm) on a meeting wall's face is not reported for that jamb: the face is its jamb, and there is no sliver of wall left to carry anything (a hall that opens its full width into a room). A door or a window there still is. An `open between` boundary voided over its whole clear span meets nothing, unless the host stops at it with nothing carrying on: a jamb there has no wall beside it, and the message names the boundary and, where no wall stands either, the host's free end, because nothing is drawn along it.",
    "Move the opening along its run. The hints quote each direction that has a clear position: the span it lands on, the nib it leaves and the `on <wall> at <pos>` or `at (x,y)` clause. Every quoted position was checked: on the run, the nib kept to every meeting wall, a mullion kept to every other opening, `W_DOOR_NEAR_CORNER`'s nib kept at a corner, and the same rooms served, which the hint names. The two leaves of a double door move together, with a clause for each. When no direction has one, the hint gives the longest clear stretch of wall and says to use another wall the same rooms share, or to move the meeting wall. Accept it where the plan means it: glazing running past a junction onto a mullion, a screen stopping short of a cased opening's head, a frame fixed into the meeting wall. There is no machine-applicable fix: every remedy moves something the author placed, and there are always at least two.",
    "wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }\nwall partition thickness 100 { (4000,0) (4000,5000) }\nwindow on shell at 4500 width 2000   # lint: the partition stands inside the window's span",
    "wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }\nwall partition thickness 100 { (4000,0) (4000,5000) }\nwindow on shell at 6000 width 2000   # fixed: clear of the partition",
    {
      subject: elementField("the opening"),
      measured_mm: sometimes(
        mmField(
          "from its jamb to the other wall; the shorter of two, and absent when a wall stands inside the opening",
        ),
      ),
      limit_mm: sometimes(mmField("the least allowed there; absent when a wall stands inside the opening")),
      overlap_mm: sometimes(
        mmField(
          "how much of the opening the wall inside it takes, the widest of several; absent when none stands inside",
        ),
      ),
      other: elementField("that wall, or the `open between` boundary"),
      ...readingFields(
        "each wall or boundary the sentence lists, when it lists several",
        {
          measured_mm: sometimes(mmField("from the jamb to that wall")),
          limit_mm: sometimes(mmField("the least allowed there")),
          overlap_mm: sometimes(mmField("how much of the opening that wall takes")),
          other: elementField("that wall, or the `open between` boundary"),
        },
        true,
      ),
    },
  ),
  W_OPENING_LONGER_THAN_WALL: w(
    "An opening is wider than its host wall run.",
    "A door, window or cased opening spans more than its continuous straight wall run or its host arc. The run carries on over the wall's in-line vertices and over another wall of the same thickness drawn on along the same line, either way round (within 5 degrees at the joint and 1 mm of one straight line); a wall of another thickness ends the run. The maximum at the current centre keeps both ends on the run and allows the clearance E_OPENING_NIB requires where a jamb meets another wall, including a flush cased jamb. At a free end the opening can reach the end of the wall, but an opening that fits its run and passes a free end is `W_OPENING_PAST_WALL_END`'s report.",
    "Use the maximum width quoted for this centre or choose a longer host. If no positive width fits, move the opening to a clear stretch of wall.",
    "wall id=p partition thickness 100 { (0,0) (0,3000) (0,8000) }\ndoor on p at 4000 width 20000",
    "wall id=p partition thickness 100 { (0,0) (0,3000) (0,8000) }\ndoor on p at 4000 width 8000   # both ends are free",
    {
      subject: elementField("the opening"),
      measured_mm: mmField("its width"),
      limit_mm: mmField(
        "the whole length of its wall's straight run, in-line segments and walls that carry it on included, or of its arc. Neither the length of the segment it stands on nor the widest opening that fits at its centre, which the message gives",
      ),
      other: elementField("the host wall"),
    },
  ),
  W_OPENING_PAST_WALL_END: w(
    "An opening runs past the end of its wall.",
    "A door, window or cased opening passes a free end of its straight wall run or host arc. Its centre or even both jambs may lie beyond that end. A span wholly beyond an end where the wall meets another wall, turns a corner of its own or stops at an `open between` boundary is also reported, and the message says which. On an arc, a centre beyond such an end is enough. The message gives how far the outer jamb passes the end. If the opening runs into the junction or leaves too short a nib, `W_OPENING_AT_JUNCTION` reports it instead (for a door at a corner, `W_DOOR_NEAR_CORNER`). A wall meeting the other half of its span is a separate defect, reported beside this warning. An opening centred on its run but wider than it is `W_OPENING_LONGER_THAN_WALL`'s. The run carries on over in-line vertices and along walls of the same thickness. A wall of another thickness carrying the line on past the end still prevents this warning.",
    "Move the opening back along its wall. The hints quote checked positions where available. If a narrower width fits at this centre, use the quoted width. At a free end you can also extend the wall where indicated. Every remedy moves something the author placed, so there is no machine-applicable fix.",
    "wall id=p partition thickness 100 { (0,0) (5000,0) }\ndoor on p at 4700 width 900   # lint: 150 mm past the wall's free end",
    "wall id=p partition thickness 100 { (0,0) (5000,0) }\ndoor on p at 4500 width 900   # fixed: on the wall",
    {
      subject: elementField("the opening"),
      residual_mm: sometimes(mmField("how far it runs past the end of its wall; absent when that is less than 1")),
      other: elementField("the host wall"),
    },
  ),
  W_OPENING_ABOVE_LINING: w(
    "An opening's head stands above the sloped ceiling over it.",
    "A door, window or cased opening writes a `head`, and somewhere across its width, jambs included, the room-side lining a `roof … ceiling …` declares is lower than that head: the frame would run up through the ceiling. The lining is read off each face of the host wall that has one over the floor beside it, and the whole width is compared, so a slope that is high enough over one jamb and too low over the other is found, as is a low place between two jambs that both pass. Heights are mm above the storey's finished floor. On a storey that declares no plane of its own, the roof of a storey below that is carried up over the room is read instead, lowered to this floor: its lining where that rises above the floor, and then only `W_OPENING_ABOVE_LINING` is raised, else its outer planes. Only a written `head` is compared, as written (from the landing, for a door on a stair landing); a default head says nothing. Where two roofs stand over the opening and disagree, or it leads into a wing or stands in the wing's own wall, whose junction with the roof is not declared, or part of its width is under no declared plane, nothing is reported there and the lint coverage report says so. A head above the roof itself is `W_OPENING_ABOVE_ROOF`, reported beside this one.",
    "Lower the `head` to the figure quoted, or move the opening to where the ceiling is higher, or raise the roof's `ceiling`. Where the head is above a `flat` collar neither a move nor a higher `ceiling` alone helps: raise `flat`. Where a mono-pitch wing's lining is a little too high to meet the main one and would clear the head if it did, the hint gives the wing's lower `ceiling`. If a dormer or a wing covers the opening, draw that part as its own `roof`. There is no machine-applicable fix: every remedy changes something the author decided.",
    "wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }\nroof overhang 500 ridge y pitch 45 eaves 1200 ceiling 1000\nwindow at (1500,0) width 1000 head 2100   # lint: the ceiling is 1900 mm high at its left jamb",
    "wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }\nroof overhang 500 ridge y pitch 45 eaves 1200 ceiling 1000\nwindow at (3000,0) width 1000 head 2100   # fixed: under the ridge",
    {
      subject: elementField("the opening"),
      measured_mm: mmField(
        "the height of its head above this storey's floor: its `head`, and on a stair landing the height of the landing too",
      ),
      limit_mm: sometimes(
        mmField(
          "the height of the lining there above the same floor; absent when that is not above it. Not a value to write as `head`, which is measured from a landing where the opening stands on one: when one can be written, the hint gives the `head` to write",
        ),
      ),
      residual_mm: sometimes(mmField("how far `measured_mm` is over `limit_mm`")),
    },
  ),
  W_OPENING_ABOVE_ROOF: w(
    "An opening's head stands above the roof plane over it.",
    "A door, window or cased opening writes a `head`, and somewhere across its width, jambs included, the outer roof plane a `roof … pitch …` declares over its wall is lower than that head: the opening would run out through the roof. The plane is read at both faces of the host wall and the lower one governs, because the opening is cut through the whole wall. On a storey that declares no plane of its own, the roof of a storey below that is carried up over the room is read instead, lowered to this floor: its lining where that rises above the floor, and then only `W_OPENING_ABOVE_LINING` is raised, else its outer planes. Only a written `head` is compared, as written (from the landing, for a door on a stair landing); a default head says nothing. Where two roofs stand over the opening and disagree, or it leads into a wing or stands in the wing's own wall, whose junction with the roof is not declared, or part of its width is under no declared plane, nothing is reported there and the lint coverage report says so. A head under the roof but above the ceiling lining is `W_OPENING_ABOVE_LINING`.",
    "Lower the `head` to the figure quoted, or move the opening to where the roof is higher, or raise the roof's `eaves`. A wing raised as high as the ridge of the roof it runs into parts from it, so the hint then says how far to raise that roof too. If a dormer or a wing covers the opening, draw that part as its own `roof`. There is no machine-applicable fix: every remedy changes something the author decided.",
    "wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }\nroof overhang 500 ridge y pitch 45 eaves 1200\nwindow at (0,2000) width 1000 head 2100   # lint: the roof is 1200 mm high over this wall",
    "wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }\nroof overhang 500 ridge y pitch 45 eaves 2200\nwindow at (0,2000) width 1000 head 2100   # fixed: the eaves clear the head",
    {
      subject: elementField("the opening"),
      measured_mm: mmField(
        "the height of its head above this storey's floor: its `head`, and on a stair landing the height of the landing too",
      ),
      limit_mm: sometimes(
        mmField(
          "the height of the roof there above the same floor; absent when that is not above it. Not a value to write as `head`, which is measured from a landing where the opening stands on one: when one can be written, the hint gives the `head` to write",
        ),
      ),
      residual_mm: sometimes(mmField("how far `measured_mm` is over `limit_mm`")),
    },
  ),
  W_OPENING_OVERLAP: w(
    "Two openings on one wall run overlap, or leave a pier thinner than a mullion.",
    "Two openings (doors, windows or cased openings) sit on one host run (the same segment, collinear straight segments of one wall, or one straight run that another wall of the same thickness carries on), and their along-run spans intersect or the pier of wall between them is thinner than `minMullionMm` (100 mm by default). Two openings cannot share a length of wall: one cuts through the other's frame, and a pier thinner than a mullion has no room for the two frames that meet on it. One warning per pair, on the LATER-declared opening, naming both by the rooms they serve. The two leaves of one double door (two hinged doors closing onto one shared latch jamb) are one opening and are not reported.",
    "Move one of the two along the run. The hints quote, for each opening and each direction, the nearest position that keeps a mullion to every other opening and the junction nib to every meeting wall and still serves the same rooms, with its source clause, or say that none exists. Where the two are deliberately one framed unit (a door with a sidelight, windows meeting on a slim mullion), accept the pier warning. There is no machine-applicable fix.",
    "wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }\ndoor on shell at 4600 width 900\nwindow on shell at 3800 width 1200   # lint: 250 mm of the window's span is the door's",
    "wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }\ndoor on shell at 4600 width 900\nwindow on shell at 2500 width 1200   # fixed: clear of the door",
    {
      subject: elementField("the later opening"),
      measured_mm: sometimes(mmField("the pier between the two; absent when they overlap")),
      limit_mm: sometimes(mmField("the least pier allowed, `minMullionMm`; absent when they overlap")),
      overlap_mm: sometimes(mmField("the length of wall both take; absent when a pier stands between them")),
      other: elementField("the earlier opening"),
    },
  ),
  W_CONNECTOR_AMBIGUOUS: w(
    "A door or cased opening does not join two rooms cleanly.",
    "The access graph reads which two spaces a connector joins off the faces of its host wall. This one either cannot be read at all (three or more rooms meet at its point and a face probe lands on a room boundary, or in no room behind an interior wall, so the edge is `ambiguous` and joins nothing), or one face of its clear span covers more than one room (`straddles`, typically a partition meeting the host inside the doorway), so the rooms it opens into are a guess. A straddle counts only when at least two rooms each cover `max(minStraddleCoverMm, host thickness × junctionNibThicknessRatio)` of that face (100 mm by default), measured from 50 mm inside each jamb (a quarter of the width on a doorway under 200 mm) and net of the body of the wall meeting the host there: a smaller sliver is a jamb set against the meeting wall, which `W_OPENING_AT_JUNCTION` reports alone. The message names the rooms on each side by label, with how much of the span each covers; the ids are in the hints. **Why:** a doorway joins exactly two spaces; when one side spans two rooms, `describe()`'s `between`, reachability and the circulation walk all rest on a reading the plan does not support. A connector at a wall junction usually also raises `W_OPENING_AT_JUNCTION`: that warning is about the wall in the opening, this one about which rooms it serves.",
    "Move the connector so each side lies in one room. The hints quote each direction with a checked position (each side in one of the rooms it touches now, no straddle, no room left unreachable, the junction nib and mullions kept), the two spaces it then opens between, and its source clause. Accept it only if the rooms it spans are one open space with no wall between them, so the doorway serves both. There is no machine-applicable fix.",
    "wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }\nwall partition thickness 100 { (4000,0) (4000,5000) }\nroom at (0,0) size 4000x5000\nroom at (4000,0) size 4000x5000\ndoor on shell at 4000 width 900   # lint: its inner side spans both rooms",
    "wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }\nwall partition thickness 100 { (4000,0) (4000,5000) }\nroom at (0,0) size 4000x5000\nroom at (4000,0) size 4000x5000\ndoor on shell at 2000 width 900   # fixed: its inner side is in one room\ndoor at (4000,2500) width 800 wall partition",
    {
      subject: elementField("the door or opening"),
      ...readingFields(
        "each room a side spans together with another, first one side, then the other",
        {
          measured_mm: mmField("how much of that side the room takes"),
          side: sideField(
            "the side of the doorway: `inner` of an exterior wall, or `one` and `other` where neither is outside",
          ),
          other: elementField("the room"),
        },
        true,
      ),
    },
  ),
});
