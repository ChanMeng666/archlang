/**
 * Error catalogue: the limits family. Budgets and caps: the step, element, drawing, range, input
 * and diagnostic limits, the hosted rate limit, and the range a lint ruleset's numbers are held to
 * (the import and keep caps live with their families).
 *
 * Merged into `ERROR_CATALOG` by `mergeFamilies` in `src/error-catalog.ts`; each code is written once, as its key.
 */

import { defineEntries, e, w } from "./entry.js";

export const LIMITS_ENTRIES = defineEntries({
  E_DIAGNOSTIC_LIMIT: e(
    "More than 500 diagnostics; further diagnostics were not collected.",
    "One compile reports at most 500 diagnostics. Past that the lexer and parser stop collecting and every later stage's are dropped, except a budget or cap that stopped the work (`E_STEP_LIMIT`, `E_DRAWING_LIMIT`, `E_ELEMENT_LIMIT` and the other `*_LIMIT` codes), which are always kept, and this one closes the list, at the end of the last retained ordinary diagnostic in UTF-16 code units (end of source if it lacks a local span). A page of stray characters, thousands of repeated declarations or one bad statement inside a long loop would otherwise cost more to report than the plan costs to compile. It is the error form, raised when any diagnostic, kept or dropped, is an error, so the plan draws nothing; when every one is a warning the limit is `W_DIAGNOSTIC_LIMIT` instead.",
    "Fix the first problems reported (they usually share one cause: a pasted binary file, a block that never closes, one bad line inside a loop) and compile again.",
    "for i in 0..600 { let x = 1 / 0 }   # error: 500 E_DIV_ZERO, then E_DIAGNOSTIC_LIMIT",
    "for i in 1..600 { let x = 1 / i }   # fixed: no division by zero, so no flood",
  ),
  E_ELEMENT_LIMIT: e(
    "The plan expands to too many elements.",
    "One resolution (the plan, or one storey) expanded past the element cap (5,000), usually a `for` over a huge range or a `while` whose body creates elements but never changes its condition. Expansion stops at the statement that crossed the cap; the elements before it are kept.",
    "Shrink the range, or make the loop terminate; split a genuinely huge site into storeys or separate plans.",
    "for i in 0..6000 { column at (i,0) size 1x1 }   # error: more than 5,000 elements",
    "for i in 0..50 { column at (i * 600, 0) size 300x300 }   # fixed: well under 5,000 elements",
  ),
  E_DRAWING_LIMIT: e(
    "The drawing is larger than any plan may draw.",
    "Before anything is drawn, `compile()` estimates the drawing primitives every element will emit (an upper bound per kind: a room 3 (4 with a floor finish), plus 2 when it is named and its label is not pinned, a door 5, a run one or two lines per tread, a fixture its own symbol), plus one per point of its outline and what `dims auto`, the axes and the margin tables add, summed over every storey because a multi-storey plan holds all its pages at once. Past 300,000 the drawing would take hundreds of megabytes, so the plan is refused, at the element whose estimate crosses the budget. Usually a loop that repeats long runs or large fixtures far more often than meant. The same code refuses `notes` that wrap to more than 200 lines of 57 characters, the most the NOTES table may draw (every character counts one; a drawn line holds about 35 Chinese ones), reported at the plan header with its own message. Drawing, it also counts each storey's wall joinery (the walls joined, and the walls cut where they cross) and tag placement before doing it, and sums each over every storey; past a storey's cap or the whole plan's, nothing is drawn, and the error names the storey being drawn; when it is the whole plan's cap the storey met (which can depend on the storeys before it), the message says so and what those storeys counted. With the opt-in `headroom` overlay, its lines and their labels (two per line) join the estimate, and more than 10,000 headroom lines over the plan is refused too, at the plan header, before any is drawn; without the overlay the plan draws. `describe` draws nothing and is not held by it; `lint` holds the storeys it draws for its annotation rules to the same caps, and past one skips those rules there instead of reporting this error.",
    "Draw fewer or shorter runs, shrink the loop, or split the building into separate plans. When the message names the `notes`, shorten them, or keep the long text in a separate document and reference it in one note. When it names the headroom lines, split the building into separate plans or compile without the overlay. When it names a storey, split the storey, draw fewer walls or tagged openings over one another or fewer openings tens of metres wide, or draw a long curved wall as an `arc`; when it names the whole plan, draw fewer storeys, or split or thin the storey it names.",
    "for i in 0..200 { escalator at (0, i * 2000) size 300000x1200 dir up }   # error: 429,800 units",
    "for i in 0..20 { escalator at (0, i * 2000) size 30000x1200 dir up }   # fixed: fewer, shorter runs",
  ),
  E_INPUT_TOO_LARGE: e(
    "The source is larger than this host accepts.",
    "An MCP server refuses a source above its byte cap before parsing it: the hosted one because each request has a CPU ceiling, the stdio one (4 MiB) because the syntax tree of a much larger text takes over a gigabyte of memory. The CLI and MCP `link` commands also enforce the Playground limit of 1 MiB (1,048,576 UTF-8 bytes before compression). Above that limit the CLI exits 2 without a link. Local CLI `compile` has no source byte limit. Its work and drawing budgets still apply.",
    "For `link`, shorten the UTF-8 source to 1 MiB or less before compression. To compile locally without a source byte limit, run `npx -y @chanmeng666/archlang compile plan.arch`. The stdio MCP server `npx -y @chanmeng666/archlang-mcp` accepts up to 4 MiB for `compile`.",
    "tools/call compile { source: <more bytes than the host's cap> }   # error on an MCP server, before any compile work",
  ),
  E_OUT_OF_RANGE: e(
    "A coordinate, dimension or setting exceeds the modelling range, or a range cannot step by one.",
    "Each element's bounds (the points it reports for the page: a rectangle's corners, a ring's vertices, a wall's faces) and the coordinates and lengths those do not carry (an opening's centre and width, a wall's thickness and arc radii, a dimension's offset, a room's label anchor), every `axes` position, every `site` boundary vertex and the `grid` must lie within ±33,554,432 mm (2^25 mm, about 33.5 km), the range inside which the geometry's integer predicates are exact. A finite value past it is not a building. The settings that scale a drawn length are held too: a wall's hatch `scale` and a theme `lineWeight` by what they DRAW on this drawing (the pattern tile and the heaviest pen, which grow with the drawing's size, must stay inside the range, so a coarse `scale 10` on a house is fine), a numeric `north` bearing from 0 to 33,554,432 degrees, a hatch `angle` within ±33,554,432 degrees, and on a `paper` plan a `scale` denominator small enough that the sheet stays inside the range. An element is checked once its `place` frames and relational placement are applied; it is reported once (its other diagnostics are withdrawn, and an opening in a dropped wall goes with it) and dropped from the plan, so nothing downstream draws or measures it. In `lo..hi`, stepping from below −2^53 or from 2^53 and above would repeat a value or skip an integer. The evaluator rejects the range.",
    "For dimensions and coordinates, check the units. A 30 m wall is `30000` or `30m`. Split sites larger than about 33 km into several plans. For `lo..hi`, use offsets from zero such as `0..2`.",
    "stair id=s at (0,0) size 1000000000000x3000 dir up   # error: a 1e12 mm flight",
    "stair id=s at (0,0) size 1000x3000 dir up   # fixed: a 3 m flight",
  ),
  E_RANGE_LIMIT: e(
    "Range too large.",
    "A `lo..hi` range would expand to more elements than the safety cap allows.",
    "Use a smaller range, or restructure to avoid materializing it.",
    "for i in 0..1000000 { … }   # error: range too large",
    "for i in 0..10 { column at (i * 600, 0) size 300x300 }   # fixed: a small range",
  ),
  E_RATE_LIMITED: e(
    "This address sent more requests than the host answers per minute.",
    "The hosted MCP server pays for every request it computes, so it answers each address at most a fixed number of times a minute and refuses the rest before compiling anything. It is a property of the host, not of the plan: the same source compiles locally with no limit.",
    "Wait a minute and retry, or compile locally, where there is no limit: `npx -y @chanmeng666/archlang compile plan.arch`, or the stdio MCP server `npx -y @chanmeng666/archlang-mcp`.",
    "tools/call compile { … }   # one call past the per-minute limit from one address: error on the hosted MCP server",
  ),
  E_RULESET_VALUE: e(
    "A lint ruleset value is not a finite number within the modelling range, or is set for a category with no front clearance.",
    '`lint(source, { ruleset })` (and `lintWithCoverage`) lays the caller\'s overrides over the defaults and the named profile, then checks every numeric field of the result before the plan is resolved: each must hold a finite number within ±33,554,432 (2^25, the modelling range `E_OUT_OF_RANGE` holds coordinates to), whatever its unit (mm, m² or a ratio), and a size a rule fits a shape to (`minStandableMm`) must also be above 0. `NaN`, `Infinity`, a value like `1e300`, or something that is not a number at all (`undefined`, which `{ doorwayLandingMm: undefined }` lays over the default, a string such as `"500"`, an object, a boolean) would otherwise reach the rules and their spatial grids. The per-use tables (`minRoomAreaByUseM2`, `minRoomShortSideByUseMm`, `minPathClearWidthByUseMm`) are checked entry by entry, each named by a dotted key (`minRoomAreaByUseM2.bedroom`); an entry left `undefined` is no entry. A table must be a plain object: a number, an array, a `Map` or `null` in its place is an error. So is `frontClearanceByCategoryMm`, by furniture category: each figure must be above 0, and a name must be a category the catalogue lists a front clearance for (`wc`, not `wardrobe`). `null`, where a field allows it (a rule turned off, a use exempted), passes. One error per bad value, naming the key and what the value is (not a number, not finite, beyond the range, zero or less, `undefined`, a string…) but never the value itself, in the code-unit order of the keys, at source offset 0, since the fault is the option and not the source; no rule runs, so the coverage report is `null`. The CLI and the MCP servers pass only named profiles, so only a library caller can raise it.',
    "Pass a finite number within the range (above 0 for `minStandableMm` and `frontClearanceByCategoryMm`), or leave the key out to keep its default; `null` turns off a rule whose field allows it.",
    "lint(source, { ruleset: { doorwayLandingMm: Number.NaN } })   # error: `doorwayLandingMm` is not a number, and no rule runs",
  ),
  E_STEP_LIMIT: e(
    "Evaluation did more work than any plan needs.",
    "One counter measures the work the whole resolution does (every storey, component instance and import): an expression evaluated, a statement run, a loop iteration, a value or character produced (charged before it is built), a binding copied, a diagnostic raised, a pair of a polygon ring's edges tested for a crossing, a few edges read when two polygon or round rooms have overlapping boxes, a distance tested to cut a `retaining` wall's soil band at an arc corner. Past 5,000,000 steps evaluation stops at the statement that crossed the budget and the plan draws nothing. Each loop's own caps hold (`E_RANGE_LIMIT`, `E_WHILE_LIMIT`, `E_ELEMENT_LIMIT`), but loops nested in loops, recursion that calls itself twice and a string that doubles multiply inside them. A ring's edge pairs grow with the square of its vertices, so one ring of about 3,000 vertices spends the budget with no loop in the plan, and so do many polygon or round rooms whose boxes overlap and whose outlines run to hundreds of vertices. A `retaining` wall whose soil band is cut at an arc corner tests from about a thousand to about 150,000 distances, the most where the wall's own edges run close along each other, so a few dozen of the worst spend it; the report is then at the wall.",
    "Remove the inner loop or the doubling, compute the value directly, draw long outlines with fewer vertices, keep the boxes of polygon rooms apart, give a `retaining` wall's arc corners room or mark fewer such walls, or split the plan.",
    "for i in 0..100000 { for j in 0..1000 { let x = i } }   # error: 100 million iterations",
    "for i in 0..100 { for j in 0..100 { let x = i } }   # fixed: ten thousand iterations",
  ),
  E_WHILE_LIMIT: e(
    "`while` exceeded its iteration cap.",
    "A `while` ran more times than the safety cap allows (usually a condition that never becomes false).",
    "Ensure the loop body updates a binding so the condition eventually fails.",
    "let i = 0\nwhile i < 1 { let y = i }   # error: i never changes",
    "let i = 0\nwhile i < 1 { i = i + 1 }   # fixed: the body updates i, so the condition fails",
  ),
  W_DIAGNOSTIC_LIMIT: w(
    "More than 500 diagnostics, all warnings; further diagnostics were not collected.",
    "One compile reports at most 500 diagnostics (`E_DIAGNOSTIC_LIMIT` explains the cap). When none of them is an error, neither those kept nor those dropped, the limit is this warning instead: the plan still draws, lints and describes, and only the report is cut short.",
    "Fix the first warnings reported (a flood of them usually has one cause, such as a line repeated hundreds of times) and compile again.",
    'room at (0,0) size 3000x3000\naccTitle "a"\naccTitle "a"   # … 600 such lines: 500 W_DUP_ACC_METADATA, then W_DIAGNOSTIC_LIMIT; the room still draws',
  ),
  W_LABEL_LIMIT: w(
    "Moving the room labels clear of what is drawn took more work than a storey or plan may; the rest stay where they are drawn, or at their polygon's centroid.",
    "Drawing, `compile()` finds where a label stands on each labelled polygon, moves each room's name and area off whatever is drawn under it, and counts the work before doing it: each place tried, each box and floor edge read, which grows with how many labels crowd one another and how long they are. Past 147,002,000 reads in a storey, or 742,112,000 over every storey, it stops: every label it had not yet moved stays where it is drawn without the move, possibly over another, and the plan is still drawn. A polygon's label it had not yet placed stands at the polygon's centroid, which can lie off a bent outline: a surface's label and the area figure of a room with no name stay there, a named room's label is put back on its floor where there is a place for it, and a piece of furniture's label that does not fit there is left out. The warning stands at the plan header, naming the storey: once for each storey that met a storey's cap, and once for the plan's cap, at the first storey that met it, saying what the storeys before it took. No shipped example spends 550,000 reads a storey. `describe` draws nothing; `lint` holds its own drawing to the same caps and past one skips its annotation rules there (`annotation-budget` in its coverage).",
    "Draw fewer rooms or labelled polygons on the storey, give the polygons fewer vertices, or move some of them to another storey; past the plan's cap, draw fewer storeys.",
    'for i in 0..4 { for j in 0..5 { room at (i * 800, j * 800) size 600x600 label "Living room with a long name" } }\nroom at (0, -200000) size 40000x40000 label "Store"   # … with 0..40 by 0..50, 2,001 crowded labels: W_LABEL_LIMIT; the plan still draws',
  ),
});
