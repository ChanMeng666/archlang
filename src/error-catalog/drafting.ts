/**
 * Error catalogue: the drafting family. The drawing and its sheet: dimensions, section marks, the title block,
 * scale, and the render config (themes, styles, materials, fonts, PNG), and the `annotation`
 * lint family.
 *
 * Merged into `ERROR_CATALOG` by `mergeFamilies` in `src/error-catalog.ts`; each code is written once, as its key.
 */

import { defineEntries, e, w } from "./entry.js";

export const DRAFTING_ENTRIES = defineEntries({
  E_DIM_CURVE_REF: e(
    "Invalid `dim radius`/`dim diameter` reference.",
    'A curve call-out references an element that does not exist, is not the right shape (a `diameter` on a rectangular room, a `radius` on a wall with no `arc` edge), matches several walls, or omits `segment <n>` on a wall with more than one arc. The compiler will not guess which curve was meant. A `wall … between`/`wall … around` the rooms refused (its own error, ADR 0028 §4) has no body, so naming it raises this code too, saying the wall "could not be placed (see its own error)": fix that error first.',
    "Name an existing, unique wall id whose edge is an `arc` (adding `segment <n>` when it has several), or an existing `room circle` id for `diameter`.",
    "dim radius w1   # error if w1 is straight, unknown, or has two arc edges",
    "wall id=w1 exterior thickness 200 { (0,0) arc (6000,0) radius 4000 }\ndim radius w1   # fixed: w1 has one arc edge",
  ),
  E_PNG_DEPENDENCY: e(
    "PNG/PDF export needs an optional dependency that is not installed.",
    "Rendering to PNG needs `@resvg/resvg-js` (PDF needs `pdfkit`); the optional binary is absent in this environment (it is not bundled, to keep the core zero-dependency).",
    "Install the optional dependency (`npm install @resvg/resvg-js`), or re-run with `--install` to fetch it automatically, or render to SVG/DXF (zero-dependency).",
    "archlang preview plan.arch --install   # fetches @resvg/resvg-js, then renders the PNG",
  ),
  E_SECTION_AXIS: e(
    "A section mark's cut line is slanted or has no length.",
    "`section <name> (x,y)->(x,y) look <compass>` marks where a section cuts the plan. The cut line runs horizontally or vertically: its two ends share a `y` or an `x`. A slanted line, or one whose two ends are the same point, is refused rather than straightened, because which end the author meant to move is not something the compiler can know.",
    "Give the two ends the same `x` (a vertical cut) or the same `y` (a horizontal one), at the length the cut should run.",
    "section A (0,0)->(6000,4000) look east   # error: a slanted cut line",
    "section A (0,2000)->(6000,2000) look north   # fixed: a horizontal cut line",
  ),
  E_SECTION_DUP: e(
    "Two section marks share a name.",
    "A section mark's name (`section A …`, `section 1 …`) names the section a drawing set refers to, so a plan marks each section once. The names are the sections' own, like axis labels: a room or a wall may share one.",
    "Rename one of the two marks, or delete the repeated line.",
    "section A (3000,-1000)->(3000,7000) look east\n  section A (0,2000)->(8000,2000) look north   # error: A is marked twice",
    "section A (3000,-1000)->(3000,7000) look east\n  section B (0,2000)->(8000,2000) look north   # fixed: each letter once",
  ),
  E_SECTION_LOOK: e(
    "A section mark looks along its own cut line.",
    "`look <compass>` says which way the section is seen from the cut, so it points across the cut line. The plan's `north` turns the compass word into a page direction, and that direction runs along the line: a vertical cut can look only the two compass ways that point left and right on the page, a horizontal one only the two that point up and down. The message names the two words this plan's north allows.",
    "Write one of the two compass words the message names, or turn the cut line.",
    "section A (3000,-1000)->(3000,7000) look north   # error under north up: a vertical cut looks east or west",
    "section A (3000,-1000)->(3000,7000) look east   # fixed: a vertical cut looks east or west",
  ),
  E_SECTION_SCOPE: e(
    "A section mark sits inside a `level`, `zone`, `component` or block.",
    "A section cuts the whole building, so its mark is a plan-level statement, written once, outside every block. It is drawn on the lowest storey's page. Inside a `component` it would be drawn once per placed copy, and inside a `level` block it would belong to one storey only.",
    "Move the line out to the plan level, beside the `level` blocks.",
    'level 1 "Ground" {\n    section A (3000,-1000)->(3000,7000) look east   # error: inside a level\n  }',
    'section A (3000,-1000)->(3000,7000) look east   # fixed: at plan level\n  level 1 "Ground" { }',
  ),
  W_CJK_FONT_MISSING: w(
    "PDF/PNG text has CJK characters, but the optional CJK font package is not installed.",
    "PDF and PNG draw text with an embedded font so the output does not depend on the host. The bundled Roboto has no Chinese, Japanese or Korean glyphs; those come from the optional `@chanmeng666/archlang-font-cjk` package, which npm installs by default but which is absent here (e.g. `--omit=optional`). The file still renders; the CJK characters come out as empty boxes.",
    "Install the font package (`npm install @chanmeng666/archlang-font-cjk`), or render to SVG, which uses the viewer's fonts.",
    'room at (0,0) size 4000x3000 label "厨房"   # -f pdf / -f png warns when the CJK font package is absent',
  ),
  W_GLYPH_UNSUPPORTED: w(
    "PDF/PNG text has characters no embedded font can draw.",
    "PDF and PNG draw text with embedded fonts only: Roboto (Latin, Greek, Cyrillic) and the optional CJK face (Chinese, Japanese, Korean). A character outside both — Thai, Arabic, Hebrew, Devanagari, emoji, a rare ideograph — has no glyph. The file still renders; those characters come out as empty boxes.",
    "Render to SVG, which uses the viewer's fonts, or rewrite the label in a covered script.",
    'room at (0,0) size 4000x3000 label "ห้องครัว"   # -f pdf / -f png warns: Thai has no embedded glyphs',
  ),
  W_HATCH_SCALE: w(
    "Hatch scale must be positive; using 1.",
    "A wall material `scale` evaluated to zero or a negative number.",
    "Use a positive `scale`.",
    "wall exterior thickness 200 material brick scale 0 { (0,0) (1,0) }",
    "wall exterior thickness 200 material brick scale 1 { (0,0) (1,0) }   # fixed: a positive scale",
  ),
  W_SANITIZED_CONFIG: w(
    "A disallowed config value was stripped.",
    "A theme/style value contained markup or a `data:` URL and was blanked for safety.",
    "Use a plain colour/string value (no `<`, `>`, or `url(data:…)`).",
    'theme { wall: "<script>" }   # warning: stripped',
    'theme { wall: "#333333" }   # fixed: a colour',
  ),
  W_UNKNOWN_MATERIAL: w(
    "Unknown wall material or room floor; the wall takes the default hatch, the room none.",
    "A wall `material` name, or a room `floor` word, is not one of the known hatches.",
    "Use a known word (for a wall e.g. brick, concrete, insulation, tile; for a floor tile, paving, deck, concrete, timber, carpeting, stone) or omit it.",
    "wall exterior thickness 200 material marble { (0,0) (1,0) }   # warning",
    "wall exterior thickness 200 material brick { (0,0) (1,0) }   # fixed: a known material",
  ),
  W_UNKNOWN_STYLE_KEY: w(
    "Unknown style key.",
    "A `style <kind> { … }` block uses a key not valid for that element kind.",
    "Use a valid key (e.g. fill / stroke / label, depending on the kind).",
    'style room { nope: "#000" }   # warning',
    'style room { fill: "#eeeeee" }   # fixed: a known key',
  ),
  W_UNKNOWN_THEME_KEY: w(
    "Unknown theme key.",
    "A `theme { … }` block uses a key that is not a theme property or alias.",
    "Use a known theme key (see the language reference / hover).",
    'theme { nope: "#000" }   # warning',
    'theme { wall: "#000" }   # fixed: a known key',
  ),
  W_UNKNOWN_THEME: w(
    "Unknown theme name; the plan is drawn in the default theme.",
    "`theme <name>` names no built-in theme and none the compile registers, so it selects nothing; names match exactly (`theme Rendered` is not `rendered`). Raised by `compile()` and the CLI's `validate` and `lint`, not by the library's `describe()`/`lint()`.",
    "Write a known theme name, or register the theme in the compile options.",
    'theme Rendered   # warning: did you mean "rendered"?',
    "theme rendered   # fixed: the theme's name",
  ),
  W_ROOM_LABEL_OUTSIDE: w(
    "A room's explicit label anchor falls outside the room.",
    '`label "…" at (x,y)` pins the label and area text at a point that is not inside the room\'s floor, so the text will be drawn over whatever is there instead.',
    "Move the anchor inside the room, or drop the `at (…)` — automatic placement uses the rectangle's centre, the circle's centre, or a polygon's area centroid (falling back to the interior point furthest from any edge where a concave ring puts that centroid off its own floor), so it lands inside either way.",
    'room polygon (0,0) (6000,0) (6000,6000) (0,6000) label "Hall" at (9000,9000)   # warning',
    'room polygon (0,0) (6000,0) (6000,6000) (0,6000) label "Hall" at (3000,3000)   # fixed: inside',
  ),
  W_DIM_NO_WALL: w(
    "A `dim faces`/`dim clear` endpoint has no wall to measure to.",
    "The endpoint-projection forms push each endpoint onto the FACE of the wall the measurement runs into, found as the nearest wall segment perpendicular to the dimension's own direction. One (or both) endpoints has no such wall within tolerance — the point is off the wall centerline, the wall is angled, or the plan has no wall there — so there is no face to project onto and the written point is measured as-is.",
    "Put the endpoint on the centerline of the wall the dimension runs into (the room-rectangle corner coordinate), or drop the `faces`/`clear` keyword and write the face coordinate yourself.",
    "wall exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }\ndim faces (0,9000)->(5000,9000) offset 600   # warning: nothing to project onto at y9000",
    "wall exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }\ndim faces (0,2000)->(5000,2000) offset 600   # fixed: each endpoint on the centreline of a wall it runs into",
  ),
  W_DIM_INSIDE: w(
    "A hand-written dimension line lands inside the building.",
    "A `dim`'s line is drawn at `offset` along the LEFT normal of from→to, so the ENDPOINT ORDER chooses which side it lands on. This dimension's line (not its witness lines) falls inside the room-extents bounding box, where it crosses room labels, furniture and poché instead of reading in the page margin. Almost always the endpoints are simply the wrong way round. Advisory: an interior dimension you actually want (a clear width inside a room) is legitimate — reverse it or leave the warning.",
    "Swap the two endpoints — the machine-applicable fix does it for you, but only when the swap actually moves the line out. Swapping mirrors the line across the segment being measured (negating the `offset` does the same thing), so it reaches the outside only when that segment is at the building's edge. A dimension whose measured run cuts THROUGH the plan reads inside either way and carries no automatic fix: measure along a facade instead, or raise the `offset` until the line clears the building.",
    'dim (0,6000)->(7000,6000) offset -500 text "7000"   # warning: the -500 offset pulls the line back inside',
  ),
  W_DIM_OVERLAP: w(
    "Two hand-written dimensions are drawn on top of each other.",
    "Two `dim` statements measuring PARALLEL runs land in the same chain tier: their drawn bands — the dimension line, its station ticks, and the length text riding above the line — intersect, so on paper one reads through the other. ArchLang never re-staggers a hand-written dimension (the author's `offset` IS the tier control — ADR 0005, no invisible architect), so the collision is reported rather than silently laid out. Adjacent members of one chain that merely SHARE a station tick are not a collision and never warn, and two dims generated by one `for` are skipped — they share an `offset` expression, so no bump could separate them.",
    "Move one of them out a tier: raise the magnitude of its `offset` (keeping its sign, which is the side it reads on). The machine-applicable fix computes the smallest whole number of chain tiers that clears the other dimension's line and text.",
    'dim (0,-100)->(7000,-100) offset -300 text "7000"\ndim (0,-100)->(4000,-100) offset -300 text "4000"   # warning: both in the same tier',
    'dim (0,-100)->(7000,-100) offset -600 text "7000"\ndim (0,-100)->(4000,-100) offset -300 text "4000"   # fixed: one tier each',
  ),
  W_DIM_TEXT_MISMATCH: w(
    "A hand-written dimension's number is not the span it measures.",
    'A `dim … text "…"` whose text reads as a length states a number that its own line contradicts. Read as a length: the whole text is digits with an optional decimal part and an optional unit `mm`, `cm` or `m` (a bare number is millimetres; thousands may be comma-grouped in threes when no unit is written; one to three digits with exactly three decimals and no unit, such as `4.000` or `12.500`, is not read, since it may be a European thousands dot or metres without the `m`, while `4.000 m` is read), so `4000`, `4,000`, `4000mm`, `3.5 m` and `350cm` are read and `VARIES`, `EQ`, `R9000`, `2300 clear` or `~4000` are not checked at all. **The rounding rule:** the text is read at its own written precision, and it agrees with the line when the span, rounded to the last digit written, is that number: `2 × |span − written| ≤ one unit of the last digit`, decided exactly on the 0.001 mm lattice. So `4000` covers 3999.5–4000.5 mm, `3.5 m` covers 3450–3550 mm and `4 m` covers 3500–4500 mm. A text copied from what the drawing prints when no `text` is given (the span to two decimals) therefore never warns, nor does any coarser rounding of it. The span is the one the line draws: after `faces`/`clear` moved its endpoints onto the walls, and the radius or diameter for a curve call-out. A number written finer than the lattice (more than three decimals in mm) is not checked. `dims auto` chains letter their own spans and are never judged.',
    "Decide which side is wrong. If the number is right, the endpoints are not on what it dimensions (a common cause is endpoints rounded to the grid off a jamb on an angled or curved wall): move them so they span the number. If the line is right, letter it with the measured span, or drop the `text` clause and the drawing prints the measured length. A fix rewrites a literal text to the span in the text's own unit and precision; it is `maybe-incorrect` (`archlang fix --unsafe`), because rewriting the text of a line drawn between the wrong points would bake the error in. No fix is offered for an interpolated text or a statement that draws more than one dimension.",
    'dim (0,-100)->(4000,-100) offset -300 text "4500"   # lint: the line spans 4000 mm',
    'dim (0,-100)->(4000,-100) offset -300 text "4000"   # fixed: the text says the span',
  ),
  W_ANNOTATION_OVERLAP: w(
    "A label or a `dims auto` number is printed over a symbol, a wall, a door swing, a section mark or another label, or a label runs off its room.",
    "Read off the drawing itself, after the label placer has moved every room label it could and shrunk what still did not fit: a room's name or area figure lies over a furniture, fixture or stair symbol, over a wall or over the area a door's leaf sweeps, or runs off its own floor; or a number `dims auto` writes (a wall-thickness figure, an `R` or `φ` call-out, a chain figure) lies over such a symbol, over a room's name or area figure, over a section mark (one of its strokes crosses the number's box, or the number is over its name) or over an `outdoor` surface's name or area figure; or a `dims auto` chain's dimension line, or the tick at either end of it, runs through such a symbol, a section mark or an `outdoor` surface's name or area figure (that text boxed at the width it draws; a line that only runs along an edge of one, or touches it at a point, does not run through it), in a report of its own, one per span; or the line of an `R` or `φ` call-out (the `R` leader from an arc's centre to the arc's midpoint, the `φ` line across a circle), or the tick at either end of it, runs through a room's name or area figure (boxed and tested as a chain's line reads a text), in a report of its own, one per call-out; a call-out's line is read against nothing else. A witness line is not read: it starts on the facade point it measures. A `dims auto` chain stands right beside the outer wall faces whatever ground lies there, so a section mark's ends and a ground surface's label can stand where it does. \"Over\" means the text's box (its estimated width at its drawn size, turned with it) shares more than 2 % of its area with one of the symbol's drawn shapes, the same threshold at which the label placer moves a label; a room's name or area figure is boxed there at the wider of that estimate and the width it draws, since a short name of wide letters such as \"WC\" draws past the estimate; against a wall, a swing or the floor's edge the box is taken at the width the text can draw, character by character, the wider of Roboto and Helvetica Bold (an estimate covering those two faces, not a promise for every font), not the generous 0.62 of its size per character, since a label stands right up to them in any small room. The placer never moves a label further off its floor than it started, so a name too wide for its room may slide along the room but not out of it. A room's label that does not fit is drawn smaller, down to the furniture-label size (2 mm on a sheet), and wrapped at a space where that helps; one that still does not fit is placed once more, on a finer lattice of its own floor or, joined to its room by a leader (a line ending in a dot on the room's floor), on the clear floor of a room beside it, never outside the building; one with no such place is reported here (an `outdoor` surface's label is not reported as the text printed over something, since it neither shrinks nor wraps; it is named only as what a `dims auto` number is printed over, when the placer found no clear ground for it). A label at the end of a leader is judged on the floor it stands on, and a text or a `dims auto` number that crosses a leader is printed over it. A label pinned off its room is `W_ROOM_LABEL_OUTSIDE`'s report, and a wall or swing under it is not repeated here; a rug is floor finish and does not count. Drafting only: `describe()`, Plan JSON and the drawing are unchanged by it. A `dims auto` number lettered on a room floor is not itself a fault: the thickness figure is written beside its wall, outside an exterior wall whose facade carries no chain and otherwise on the side with floor, and the `R` and `φ` call-outs inside the curve they measure, by convention. A thickness figure over a room's label is moved off it, or left out and reported by `W_DIM_THICKNESS_UNPLACED`; it stays over a label only on a plan so large that the search for its place ran out of its count, and is reported here then only while this rule's own count lasts (past it, as on a plan this large before, the storey's report is skipped and the lint coverage says so).",
    "For a room label: give it a clear point with `label \"…\" at (x,y)`, move the pinned point if it already has one, or move the piece or the door; a name reported at the smallest height had no clear place on its own floor or, with a leader, on the floor of a room beside it, so it needs a shorter name, a wider room or a clearer floor nearby; a pinned label is never led. A pinned label keeps its size. For a `dims auto` number: move the piece or the pinned label clear of it; a wall-thickness figure is lettered on the longest straight wall of its thickness at a run no crossing wall, opening, piece of furniture or stair stands on, so moving the piece off that wall frees one, or use `dims auto rooms` and state the thickness with a hand `dim`. For a `dims auto` chain's dimension line, or the tick at either end of it: move the piece clear of that line. Over a section mark, for a number or a line alike: lengthen the section so that its ends, where its strokes and name are drawn, stand beyond the chains. Over an `outdoor` surface's name or area figure (which takes no `label … at`): for a number over its name, alone or with its area figure, shorten the name, or move or resize the surface so that it has clear ground beside the chain for its label (the label placer moves it there when it can); for a number over its area figure alone, move or resize the surface the same way, since a shorter name leaves the area figure as wide; for a line, move or resize the surface so that its label stands clear of that line. There is no machine-applicable fix: where the label, the piece, the section mark or the surface should go is a drafting decision with no unique answer.",
    'paper A4 landscape\nscale 1:100\nroom id=bed at (0,0) size 3250x3000 label "Bedroom 4" at (2400,1900) uses bedroom\nfurniture bed at (1650,900) size 1500x2000   # lint: the pinned name is printed over the bed',
    'paper A4 landscape\nscale 1:100\nroom id=bed at (0,0) size 3250x3000 label "Bedroom 4" at (1600,450) uses bedroom\nfurniture bed at (1650,900) size 1500x2000   # fixed: the pinned point moved clear of the bed',
  ),
  W_DIM_THICKNESS_UNPLACED: w(
    "A wall-thickness figure that `dims auto walls` or `dims auto all` would write is left out of the drawing: it would be printed over a room's label, and no other place for it is clear.",
    "`dims auto all` letters each wall thickness once, and `dims auto walls` each one none of its walls chains already reads, beside the longest straight wall run along x or y of that thickness the drawing shows (a sloped run or an arc is never one, so a thickness drawn only on sloped or curved walls gets no figure; nor is a boundary `open between` opens over its whole clear span), at a stretch no crossing wall, opening, piece of furniture or stair stands on: outside it when it is an exterior wall whose facade carries no dimension chain, and otherwise on the side with floor. After the label placer has put every room's name and area figure where it finally stands, a figure printed over one of them (the `W_ANNOTATION_OVERLAP` test: the label's box covers more than 2 % of the figure's) is taken elsewhere: along the same wall, then beside the next-longest straight run along x or y of that thickness, then on the other side of either where there is floor (never into the band outside an exterior wall whose facade carries a chain). A place counts only when the figure there is clear of everything already drawn, by the same 2 %: the room labels, the opening tags, the axis bubbles, the furniture, fixture and stair symbols, the walls, the door swings and the other dimension figures. None of the places is, so the drawing leaves the figure out rather than print it over something. The warning names the wall and the thickness, and the rooms whose label the figure met. Drafting only: `describe()`, Plan JSON and the rest of the drawing are unchanged by it, and the thickness is still the wall's. The search is counted against what the label placer left of its own count; on a plan so large that it runs out, the figures not yet searched stay where they were first drawn, and `W_ANNOTATION_OVERLAP` reports those over a label only while its own count lasts (past it, the storey's `W_ANNOTATION_OVERLAP` report is skipped and the lint coverage says so, as on a plan this large before).",
    'Move a pinned label\'s `label "…" at (x,y)` point clear of the figure, or give an unpinned one a clear point, or move what stands along the wall, so a run of it reads clear (the hint names the rooms); or draw with `dims auto rooms` and state the thickness with a hand `dim` (`offset 0`, face to face) where it reads clear. There is no machine-applicable fix: where the figure or the label should go is a drafting decision.',
    'paper A4 landscape\nscale 1:100\ndims auto all\nwall id=shell exterior thickness 200 { (0,0) (1200,0) (1200,1200) (0,1200) close }\nroom id=r at (0,0) size 1200x1200 label "WC" at (600,600)\nwindow at (600,0) width 400 wall shell\nwindow at (1200,600) width 400 wall shell   # lint: the 200 figure has no clear place, and every facade carries a chain',
    'paper A4 landscape\nscale 1:100\ndims auto rooms\nwall id=shell exterior thickness 200 { (0,0) (1200,0) (1200,1200) (0,1200) close }\nroom id=r at (0,0) size 1200x1200 label "WC" at (600,600)\nwindow at (600,0) width 400 wall shell\nwindow at (1200,600) width 400 wall shell\ndim (300,-100)->(300,100) offset 0   # fixed: room chains, and the thickness by hand, face to face',
  ),
  W_TITLE_OVERFLOW: w(
    "A title-block value, or a `sheet text` caption with its value, is wider than its row.",
    "The title block is drawn at a fixed fraction of the drawing's size, each row its caption at the left and its value right-aligned at the right, and it neither wraps nor shrinks a value. This value's estimated width at the size it is drawn (characters × size × 0.62, the one width model the drawing uses) is more than the row holds between its two side pads, so it starts left of its own caption and prints over it, and past the block's frame when it is longer still. Both widths scale with the drawing, so the limit is a character count (about 25) on every sheet and at every scale. Only the authored `title { … }` rows are judged; on a multi-storey plan it is reported once. A caption the plan writes in `sheet text` is judged with its value, on every row, as it is drawn, and the warning sits on the block.",
    'Shorten the value to the number of characters the warning quotes and move the rest to a `notes "…"` line. When the warning names the caption `sheet text` writes, shorten that caption or the value until the two fit their row. There is no machine-applicable fix: what to cut is the author\'s wording.',
    'title {\n  project "27 Larch Hill Road, Ashworth Green - Ground Floor General Arrangement"   # lint: 69 characters, the row holds about 25\n}',
    'title {\n  project "27 Larch Hill Road"   # fixed: fits the row\n}',
  ),
  W_OPENING_NOT_DIMENSIONED: w(
    "An opening on the outside of the building is on no `dims auto all` chain.",
    "`dims auto all` draws an openings chain on each facade, and this door, window or cased opening is on none of them, so the drawing states its width nowhere and its position nowhere. The auto-dimensioner cannot place three kinds of opening: one on a CURVED wall (a chain measures along x or y, so a curve has no coordinate to tick; the curve gets an `R` call-out instead), one on an ANGLED wall (the facade chains run along x and y only), and one on a face that is not the building's outer outline, such as a courtyard or a recess another wall stands in front of. The warning reads the same facade model the chains are drawn from, so it fires exactly when the drawing leaves the opening out. Only openings on `exterior` walls that open to the outside are considered: a door joining two rooms is not a facade opening, even on a wall categorised `exterior`. A hand-written `dim` with an endpoint on the opening (a jamb, its centre, anywhere across its void) counts as dimensioning it, and the warning stands down. Until issue #109 a STEPPED facade dropped every opening on that side the same way, silently. Those openings are now chained, and this warning exists so the remaining gaps cannot be silent either.",
    "Dimension the opening by hand: a `dim` from the nearest corner to a jamb states the position the auto chains cannot, and one drawn on the opening itself (`offset 0`, jamb to jamb) states its width. Either clears the warning. There is no machine-applicable fix, because where that dimension reads is a drafting decision.",
    "dims auto all\nwall id=w1 exterior thickness 200 { (0,0) (6000,0) (6000,4000) (2000,6000) (0,4000) close }\nwindow on w1 at 12000 width 1200   # lint: on the angled wall, no chain can measure it",
    "dims auto all\nwall id=w1 exterior thickness 200 { (0,0) (6000,0) (6000,3000) (2000,6000) (0,4000) close }\nwindow on w1 at 11500 width 1200\ndim (4360,4230)->(3640,5190) offset 0   # fixed: a hand dim, jamb to jamb, on the angled wall",
  ),
  W_SCALE_WITHOUT_PAPER: w(
    "The declared scale has no paper size.",
    "Without a paper size the page follows the drawing's extent. The title block reads NOT TO SCALE and the scale bar still measures model distances.",
    "Add `paper A3` to print at the declared scale, or use `archlang finish` to choose a sheet.",
    "scale 1:50\nroom at (0,0) size 4000x3000",
    "paper A3\nscale 1:50\nroom at (0,0) size 4000x3000",
  ),
  W_SCALE_OVERFLOW: w(
    "The drawing does not fit the declared paper at the declared scale.",
    "The plan declares a `paper` size, so `scale` is operative: the building's outer-face extent has to fit the sheet minus the margins the page keeps around it: the sheet margin on each side, grown where the `dims auto` chains (on the sides that mode draws them) or the positioning-axis bubbles stand further out, and at the bottom grown to hold the chrome band (scale bar + title block) and the margin-table row that `schedule rooms` / `legend` occupy below it. That row, its tables side by side from the drawing's left edge, has to fit across the paper too, beside the left margin the building and its chains ask for. At the scale in force one of them does not. Your scale is NEVER silently overridden — a drawing is issued at the scale printed in its own title block — so nothing is clipped: the page keeps its margins and grows past the paper where the drawing needs the room. It can grow by less than the overflow quoted, or not at all, where the fit reserves room the page does not draw: a `dims auto` band no chain runs along, or another storey's deeper margin tables. Note that the SHEET FURNITURE counts, not just the building: adding a schedule to a tight sheet can raise this with no change to the plan's geometry, and a row of tables wider than the paper raises it however small the building is. Advisory: an oversize sheet you intend to trim or tile is legitimate.",
    "Pick a coarser scale (a larger denominator draws the building smaller), move up a paper size, drop a margin table you can do without, or drop the `scale` line and let the sheet auto-fit choose the finest scale from 1:50 / 1:100 / 1:200 / 1:500. A row of tables too wide for the paper is no narrower at a coarser scale: use a wider sheet (or turn it landscape) or drop a table.",
    "paper A4 landscape\nscale 1:50   # warning on a 20 m building: 1:100 or `paper A2` fits, or omit `scale` to auto-fit",
  ),
  W_DRAWING_OVERFLOW: w(
    "The whole drawing does not fit the declared paper, though the building, if the plan has one, does.",
    "Same ruler as `W_SCALE_OVERFLOW`, different subject. That rule measures the BUILDING's outer-face extent against the sheet minus those margins. This one measures **everything the plan draws** against that same area, except that the `dims auto` band is not reserved where the drawing already holds it (the chains stand off the building, so on ground drawn past a facade the band lies inside the drawing) — and a plan draws more than its building: everything it draws beyond the building's outer faces, such as ground, a fence, a lot line, eaves, a fixture set down outside the shell or a hand-written `dim`'s line and number, which can push the positioning-axis bubbles and the title block out, by as much as it reaches past the `dims auto` band. A positioning axis set left, right, above or below the building is measured too: its line, bubble and label stand at its position, so the drawing reaches there. The margin-table row counts as well: where hand-written dimensions or an axis drawn left of the building push the row, which starts at the drawing's left edge, past the paper's right edge, the warning quotes the row and the paper beside the left margin, in sheet mm. None of that is in the building's extent, so none of it can make the fit test say no, and `sheet.fits` stays `true` while the sheet cannot hold the drawing. A plan with no building (no room and no wall on any storey, only ground, say) gives the fit test nothing to measure, so all it draws can overrun, and the warning says that the plan draws no building rather than that the building fits. The two are mutually exclusive by design: the drawn extent CONTAINS the building, so when the building itself overflows you get `W_SCALE_OVERFLOW` instead and this would only repeat it. The warning quotes, on each axis, the drawn extent and the drawing area it is measured against (on a multi-storey plan, those of the storey that overruns that axis the most) and the overflow — a millimetre of eaves and a 40 m yard want different answers. Nothing is clipped: the page grows past the paper as far as the drawing needs, which can be less than the overflow quoted. `describe().sheet.drawing_fits` is this fact; `scene.sheet.page` is the page that actually came out. Advisory: a site plan you intend to issue oversize, trim or tile is legitimate.",
    "Move up a paper size or pick a coarser scale — both also shrink the building, so check the drawing still reads — or draw less beyond the building. There is deliberately NO machine fix: every remedy rewrites a decision the author made, and unlike a building overflow there is no defensible default, since re-scaling shrinks a building that was already sized correctly for the sheet (ADR 0005).",
    'paper A4 portrait\nscale 1:100\noutdoor lawn at (0,3500) size 4000x40000 label "Yard"   # warning on a 4 m cottage: the yard is 40 m long',
    'paper A4 portrait\nscale 1:100\noutdoor lawn at (0,3500) size 4000x4000 label "Yard"   # fixed: a 4 m yard fits the sheet',
  ),
});
