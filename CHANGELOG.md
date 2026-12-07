# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Removed

- The npm package no longer ships the full-sheet SVGs of five showcase plans, `examples/showcase/<plan>.svg` for `riverside-house`, `city-apartment`, `courtyard-home`, `garden-cottage` and `row-houses` (about 0.9 MB), and the repository no longer commits them (card SR4c.11). No page embeds them: the README pictures each plan by its drawing-only `examples/showcase/<plan>.drawing.svg`, which still ships. `arch compile examples/showcase/<plan>.arch -o <plan>.svg` writes the full sheet, one file per storey, named by its level (`<plan>.L<level>.svg`), and the first of them has the bytes of the file removed. The guard that pairs the committed SVGs with the pages now compares files, so a plan's drawing-only picture no longer counts as an embed of its full sheet.

### Fixed

- PNG export draws every character of the CJK font (#1262). About 200 characters, among them 器, 具 and the fullwidth colon and semicolon `：` `；`, were drawn as empty boxes in a PNG, with no diagnostic, while the PDF drew them; a label that began with one of them lost every CJK character after it as well. The font's only character map (cmap format 4) reaches their glyphs, numbered above 32,767, through its glyph ID array, and resvg's font reader found no glyph there. `@chanmeng666/archlang-font-cjk` 1.0.1 adds a format 12 cmap with the same mapping, which readers prefer; the outlines are unchanged and the file grows by about 148 KB. The core pins 1.0.1. In a PNG, curly quotes inside a CJK label are now drawn in the CJK face, wider than Roboto's, so such a label's width changes. SVG output, PDF output and every PNG of a plan with no CJK text are unchanged.
- The title `finish` shortens to fit its row is no longer cut inside the sequences below (card SR4b.7), and no longer cut back to almost nothing (card SR4b.8). The cut counted code points, so it could keep an `e` and drop the combining accent after it (`Cafe` + U+0301 became `Cafe…`), or keep the first part of an emoji sequence. It now never ends before a combining mark (General_Category M), a variation selector (U+FE00–U+FE0F, U+E0100–U+E01EF), an emoji skin-tone modifier (U+1F3FB–U+1F3FF) or a tag character (U+E0020–U+E007F, as in England's flag), never before a zero-width joiner or the code point after one, and never between the two regional indicators of a flag, paired from the start of their run. That is not a full grapheme segmentation: a Hangul syllable written as conjoining jamo, a virama conjunct, a prepended mark, Thai SARA AM and CR LF can still be cut. The marks are read from the runtime's own Unicode tables, so a mark newer than the runtime's Unicode version can still be cut before; the other ranges are written out in the code. When going back to the last whole word would keep fewer than half of the characters that fit, the cut now falls inside the word: `A Supercalifragilisticexpialidocious house` is written `A Supercalifragilisticex…`, where it was `A…`. A name whose first character, kept whole, is wider than the row (an emoji sequence beside a long `sheet text` caption, say) now gets no title block, with the note `finish` already gives when nothing of a name fits, where it used to get a cut that could split that character. Names whose whole words keep half or more are cut as before, so `Min Bedroom Flat (faithful)` and `Min Bedroom Flat (laundered)` are both still written `Min Bedroom Flat…`. Over the tracked `.arch` files no title `finish` writes moves.
- Under `walls from rooms`, `finish`'s note on a kitchen left without its run now gives a remedy the author can write (card SR4b.10). It said no wall behind the kitchen had an `id=` of its own for `against wall` to name, but a wall `walls from rooms` derives has no name an author can write. The note now quotes the same wall typed by its rooms, with the category, thickness and status it was derived with, for the first edge, in the order the stage tries the kitchen's edges, that holds none of the kitchen's doors or openings, or else for the first edge, but never for one opened by an `open between` or a courtyard's ring. For a partition that is `wall id=<name> partition thickness <t> between <A> and <B>`, with its two rooms written in; for the outline it is `wall id=<name> exterior thickness <t> around [<rooms>]`, with `<rooms>` left for the author to list every room the outline goes round. Written into the plan, the quoted wall takes over the span `walls from rooms` derived there. When a hand-written wall is behind the kitchen too, the note adds "or give a wall written by hand an `id=`". When every derived wall behind the kitchen is opened by an `open between` (an authored wall there is refused, `E_WALL_BETWEEN_OPEN`) or is a courtyard's ring, the note quotes none and says why for each; it then names an `id=` on a hand-written wall behind the kitchen, if there is one. Behind hand-written walls alone the note is unchanged. Over the tracked `.arch` files only `finish`'s `unresolved` notes move: 5 kitchen notes in 3 files; `compile()`, `describe()`, `lint()` and every statement `finish` writes are unchanged.
- `W_ANNOTATION_OVERLAP` no longer tells you to shorten an `outdoor` surface's label when a `dims auto` number is printed over its area figure alone, which a shorter name leaves as wide (card SR7.71c). The hint for such a number now ends "Move or resize the deck "Deck" so that it has clear ground beside the chain for its label (the label placer moves it there when it can; a shorter name leaves its area figure as wide)"; for a number over the name, alone or with the area figure, it ends "Shorten the name of the deck "Deck", or move or resize it so that it has clear ground beside the chain for its label (the label placer moves it there when it can)". The catalogue's **Fix** text gives the two cases apart the same way; it is what `arch explain W_ANNOTATION_OVERLAP`, `docs/error-codes.md`, `llms-full.txt` and the `fix` field of `arch lint --json` and `arch validate --json` print. A chain's dimension line, or the tick at either end of it, is now reported as running through a symbol, a section mark's name or an `outdoor` surface's label only when some stretch of it lies inside that shape or text box; a line that only runs along an edge or touches it at a point is not, wherever the piece stands along it (card SR7.74e). Before, such a line was reported or not depending on whether one of three points on it (a quarter, half and three quarters of the way along) fell on that edge. The label placer, which keeps an `outdoor` surface's label off the chains by the same test, reads it the same way. Reading the chains' lines now has a count of its own, so a storey near the rule's count no longer loses its other `W_ANNOTATION_OVERLAP` reports to the lines; past that count only the lines' reports are left out, and the lint coverage says so with a reason of its own, `chain-line-budget` (card SR7.74g). Over every tracked `.arch` file and the docs' `arch` fences the drawing, `describe()`, `compile().diagnostics` and `lint()` (default and `accessibility-advisory`) are unchanged: no report appears or disappears.
- The label placer now keeps an `outdoor` surface's name and area figure off the surface's own drawn edge lines (a balcony's railing, a surface's outline) where it finds a place on the surface that is no more crowded (card SR7.74k). The placer did not read those lines, so the area figure of a narrow balcony could sit on its inner rail. A label with no such place stays where it was, and no rule reports the case. Two plans in the repository's test corpus move, and no example or showcase plan does: the balcony label of `test/plans/plan-soundness/audits/first-contact-plans/1-apartment.arch` moves up off the inner rail, and the balcony label of `test/finish-fixtures/agent-ux-prefinish.arch` moves to the top of the balcony; there a `dims auto` dimension line still runs through it, so its `W_ANNOTATION_OVERLAP` report now names the chain's figure 2200 where it named the figure 3000. `describe()` does not change on any plan.
- The pictures in the README's "What you get" are larger (card SR4c.10). Each plan drawing now has a line of its own at the full width of the page, with its 3D preview under it at half that width, instead of sharing a row with one or two other pictures; on GitHub's page the room names in the plans are at least twice as tall as before.
- `W_DRAWING_OVERFLOW` on a plan with no room and no wall (only ground, say) no longer says that the building fits and that the overrun comes from what is drawn beyond the building's outer faces (card SR7.1k). It now says the plan draws no building, that the fit test measures only a building's outer faces and so has nothing to measure, and asks for a larger sheet, a coarser scale or less drawn. The message on a plan with a building is unchanged. The catalogue entry's summary and explanation now cover both cases; its Fix text, which `validate --json` prints as the warning's `fix`, still speaks of a building ("both also shrink the building", "draw less beyond the building").
- The language reference no longer says that under `W_SCALE_OVERFLOW` the page always grows past the paper (card SR7.1l): it grows where the drawing needs the room, can grow by less than the overrun the warning's two quoted extents imply or not at all where the fit reserves room the page does not draw, and can grow by more where something is drawn beyond the building.
- The language reference and the `W_DIM_THICKNESS_UNPLACED` catalogue entry now say that a wall-thickness figure is lettered only on a straight wall run along x or y (card SR7.1p): a sloped run or an arc never carries one, so a thickness drawn only on sloped or curved walls gets no figure. The drawing is unchanged.

## [1.72.0] - 2026-12-07

Nothing is breaking in the library API or the command line, and no plan that compiled before stops compiling (`node scripts/compat-check.mjs` against 1.71.1 reads every change as additive). No new statement (sheet-level or other), keyword or code: the catalogue stays at 284 codes and `src/index.ts` is unchanged. The minor is for the exported type `OverprintKind`, which gains `dim-line`, `section-mark` and `outdoor-label` now that `W_ANNOTATION_OVERLAP` reads a `dims auto` chain's dimension line and a chain figure over a section mark or an `outdoor` surface's label; code that switches over it exhaustively must handle them. The exported sheet-fit functions (`fitsOnSheet`, `usablePlanMm`, `chooseScaleDenominator`, `resolveSheetSpec`) return the new fit's numbers for the same input, and `SheetFitInput` gains an optional `axes` field while its `autoDims` also takes a `dims auto` mode. DXF export now writes a complete AutoCAD 2000 file, with a lineweight on every layer and pattern hatches that carry their definition lines. Drawing changes: the sheet fit reserves what the page layout places around the drawing (twelve of the repository's test and benchmark plans with no `scale` now auto-fit 1:50; no example moves), a long `island`'s hob leaves a pan landing at its end, the label placer keeps an `outdoor` surface's label off the chain lines where it can, and the showcase plans draw their dimensions with `dims auto`. Which outputs move, and on which plans, is in each entry below.

### Changed

- The showcase plans in `examples/showcase/` draw their dimensions with `dims auto` in place of hand-written `dim` lines. Renovation, Row Houses, Kit of Parts (and its inline twin), Studio Office, Ferry Terminal, Health Centre, Library Pavilion, Riverside House and Drafting Sheets (with its eight theme variants) use `dims auto all`. City Apartment uses `dims auto walls` and keeps by hand its overall length and depth and the chain of every jamb on its south facade, read beyond the balcony. Cafe Bakery, Courtyard Home and Garden Cottage use `dims auto rooms` and keep by hand their overall dimensions and the jamb chain of one facade: the cafe's shopfront chain, read beyond its pavement terrace; Courtyard Home's street-facade chain, over its front garden; the cottage's garden-facade chain, inside the room chain. Every plan in `examples/showcase/` passes `archlang validate --strict` with nothing to report, Studio Office included: it is now drawn on A2 landscape (it was A3), since with its chains on four sides it no longer fits A3, and it no longer raises `W_DRAWING_OVERFLOW`. To keep the chains clear, the section lines of Library Pavilion and Riverside House are lengthened so that their marks stand beyond the chains, and some pieces outside the buildings move or change size: garden pieces on Row Houses (a bicycle), Ferry Terminal and Health Centre (two trees each), Riverside House (the car, moved east in its drive, east of the dimension chains; the garden gate and its fence; two trees; and the outdoor dining set and barbecue, now at the east end of the pool terrace), Drafting Sheets (the shed, the two raised beds and the sun lounger), Courtyard Home (two bicycles, the clothesline, the outdoor table set, the umbrella and the sandpit) and Garden Cottage (the motorcycle, the terrace table set and the sun lounger), and the balcony pieces of Kit of Parts (a smaller bistro table and its two chairs along the balustrade) and City Apartment. Inside the buildings, Library Pavilion's reading room seats three at each of its four tables (it seated four), so that the drum's `R4500` figure sits on no chair; the call-out's line still crosses the corners of one reading table, one chair and one column. Its room label is placed automatically. Drafting Sheets' note now reads "All dimensions in millimetres; do not scale from the drawing.": under `dims auto all` its middle chains measure the rooms (to the wall centrelines), so "outer face to outer face" no longer held. Over the `.arch` files under `examples/`, the drawings of these 22 showcase files move and no other; `describe()` moves for Library Pavilion (four chairs fewer and section A's ends), Riverside House (the ends of sections A and B, the outdoor chairs' rotation and the two fence runs east of the house joined into one) and Studio Office (`sheet.paper`, `drawing_fits` and the overflow diagnostic), and `lint()` moves for none. The README's playground links to the changed plans, the README pictures drawn from them and the 3D previews of the changed plans on the docs site are regenerated.
- `dims auto walls` letters a wall-thickness figure only for a thickness none of its walls chains already reads, so a figure no longer repeats a chain's number on a room floor; `dims auto all` letters every thickness as before.
- DXF export writes a lineweight on every `LAYER` (group code `370`, card RM4.3, #682), so a drawing plotted by lineweight draws its lines at the pens the SVG and PDF draw them with, without a colour-to-pen table. Each layer takes the paper width of the pen its main linework is drawn with, snapped to the nearest value DXF allows: walls (`A-WALL-EXTR`, `A-WALL-INTR`, `A-WALL-NEWW`, `A-WALL-DEMO`, `A-WALL`) 0.50 mm; `A-DOOR` 0.25 mm (the 0.234 mm door pen); `V-3D-WALL` 0.30 mm; `A-FLOR-BALC`, `A-FLOR-HRAL`, `L-PLNT` and `L-SITE` 0.13 mm; every other layer 0.18 mm. The values are the drafting pens at a theme `lineWeight` of 1; a theme that scales its pens does not move them. A `HATCH` takes its layer's weight, which a pattern line in the SVG does not. A void's railing layer `A-FLOR-HRAL` is now declared (its entities named a layer the file did not declare), only in a drawing that draws a railing. Colours and layer names are unchanged. Every DXF changes by one `370` pair per `LAYER` record, and a drawing with a railed void also by its `A-FLOR-HRAL` record; SVG, PDF, `describe()` and `lint()` are unchanged. The HEADER also sets `$LWDISPLAY` to 1, so AutoCAD and BricsCAD show the weights on screen, not only in a plot (every DXF gains that one pair).

### Fixed

- DXF pattern hatches and blocks, the review's tail (card RM4.3f). `concrete`'s `ANSI37` cross-hatch prints at 0.13 mm (370 = 13), the hairline of the other ground and floor patterns; it printed at the 0.18 mm thin pen, heavier than every other pattern. The SVG draws concrete as dots, which stroke nothing, so its drawing is unchanged. Decking and paving lay their definition from where the SVG tile draws its lines, half a repeat in (decking's boards, paving's joints), so the CAD lines fall on the SVG's instead of between them: their HATCH base points (43/44) move, nothing else. The two blocks the format reserves (`*Model_Space`, `*Paper_Space`) sit on layer `0`, as AutoCAD writes them, not `A-WALL-EXTR`. A HATCH written by name alone (a ground kilometres across) is drawn by AutoCAD from its pattern file, but not by ezdxf or the ODA converter, which hold none (ODA's audit deletes it). Every DXF changes in its four reserved block records; one with a `concrete`, `deck` or `paving` hatch also there. SVG, PDF, `describe()` and `lint()` are unchanged.
- A DXF pattern hatch too dense for Autodesk Viewer is drawn sparser (card RM4.3e). Viewer's translator leaves out, without a word, a pattern HATCH that draws about 100,000 short lines or more (measured with one `AR-RSHKE` floor: drawn at 96,351, left out from 104,999), though AutoCAD opens and plots it. Each pattern HATCH now draws at most 50,000, half that: one that would draw more repeats every `k`th time the SVG pattern repeats, `k` the smallest whole number that brings it within, so its scale (41) and its definition lines are `k` times the SVG's and the pattern is `k` times sparser than the SVG's in that room. Over the examples three hatches change, each ×2: the timber floors of Ferry Terminal's two storeys and Health Centre's sand. `npm run check:dxf` now fails a pattern HATCH past the bound (it listed pages past a rough 20,000 as information) and counts dashes and dots only, not gaps. SVG, PDF, `describe()` and `lint()` are unchanged; every other DXF is byte-identical.
- A long `island`'s drawn hob plate is now read as a cooking surface by `W_HOB_UNDER_WINDOW`, `W_HOB_FRIDGE_GAP`, the `hobs` rows of `describe --facts clearances` and the placement check behind quoted positions, each measuring the plate where the symbol draws it (turn and mirror included) rather than the whole island (an island against a `sill 0` window is still reported by `W_FURNITURE_OVER_WINDOW` on its whole outline, and by `W_HOB_UNDER_WINDOW` as well when its plate is under that window); over the tracked plans no drawing, `describe()` or `lint()` output moves, and three plans' `hobs` facts gain their island.
- A boundary that `open between` opens over its whole clear span, which the drawing does not show as a wall, no longer gets a tick on the `dims auto walls` chain or a wall-thickness figure under `dims auto walls` or `all`. The `rooms` and `all` chains, which measure the rooms, still tick the line between the two rooms unless the plan declares axes in that direction.
- The `W_SCALE_OVERFLOW` and `W_DRAWING_OVERFLOW` messages and the `W_SCALE_OVERFLOW` catalogue entry no longer say that the sheet margin gives way before the page grows (the page keeps its margins and grows past the paper where the drawing needs the room), and `W_DRAWING_OVERFLOW` now says the overrun comes from what is drawn beyond the building's outer faces instead of listing ground, a fence, a site boundary and eaves, which left out the hand-written dimensions and the axis bubbles they can push out.
- The README's five showcase pictures now show only the plan: the sheet's title block, room schedule and paper margins are gone (card SR4c.6); `npm run gen:example-svgs` writes them as `examples/showcase/<plan>.drawing.svg` beside each plan's unchanged `<plan>.svg`, and `llms.txt` points its `<arch-plan>` example at `first-room.arch`.
- `finish` no longer blames an unnamed wall when it leaves a room without its pieces, except where the wall's name is the reason (card SR4b.4). Its note that no position for a required piece clears the room's walls, doors and earlier pieces added "and no wall behind it has an `id=` of its own for `against wall` to name" whenever none of the room's walls had an `id=`. That is true only of a use whose pieces stand in a run, a kitchen's: "next to the piece before" can be written only as `against wall … offset`, so a kitchen whose walls have no `id=` gets no run (naming a wall is needed for one, though not enough on its own: a kitchen too small for its run stays empty with its walls named). A WC, a bathroom or any other room takes its pieces in the anchored form (`in <room> anchor …`) on an unnamed wall, so its note now leaves that clause out. A kitchen's note keeps it and says why: "…: the kitchen run stands its pieces side by side, which only `against wall … offset` can write". Only `finish`'s `unresolved` notes move (over the tracked `.arch` files, the 12 kitchen notes that carry the clause, in 10 files); `compile()`, `describe()`, `lint()` and every statement `finish` writes are unchanged.
- DXF export writes a complete AutoCAD 2000 file (card RM4.3d). The file was headed `AC1015` but written the R12 way, with no handles, owners or subclass markers, and without the tables, layer `0`, reserved blocks and `OBJECTS` section the format requires, so AutoCAD and the Open Design Alliance's converter refused it. Every object now has a handle (`$HANDSEED` above them all) and its owner's handle, every entity its `AcDbEntity` and own subclass markers, and the file holds `CLASSES`, the VPORT, VIEW, UCS and APPID tables, layer `0`, the `ByBlock`/`ByLayer` linetypes, the `Standard` dimension style, the `*Model_Space`/`*Paper_Space` blocks and an `OBJECTS` section with the layouts. Handles are numbered in a fixed order, so the file is still a pure function of the plan. Nothing drawn moves: with the added structure taken out, every DXF of the corpus is the file it was, byte for byte; coordinates, layers, colours, lineweights, linetypes, hatch patterns, text and the order of the entities are unchanged, and SVG, PDF, `describe()` and `lint()` are byte-identical. A file is about twice its old size. A hatch that is not solid still carries no pattern definition lines, so a reader that does not know the pattern by name (the ODA converter) drops it.
- DXF pattern hatches carry their pattern's definition lines, repeat where the SVG pattern does and carry the SVG pattern's pen (card RM4.3b). Every hatch that is not solid (walls, room floors, `outdoor` surfaces, legend swatches) was written at scale 1 with no definition lines: a reader with no pattern library (ezdxf, the ODA converter) drew nothing or dropped it, and AutoCAD, BricsCAD and LibreCAD drew the named pattern at its own millimetre spacing, `ANSI31` every 3.175 mm of the plan, near-solid at 1:50. Each HATCH now writes its standard pattern's lines (group 78 and each line's 53/43/44/45/46/79/49) in drawing units, scaled and turned as AutoCAD writes them, from the `acadiso.pat` definitions of the names already used; the names and layers are unchanged. Its scale (41) is the SVG pattern's repeat, from the same hatch module, over the definition's own spacing, so poché's 45° lines lie on the SVG's lines at the SVG's pitch. Its angle (52) now turns the way the SVG does: a material `angle 30` was written 30, which turns the pattern the other way from the drawing; it is now 330 (the DXF's y points up). A legend swatch's re-framed ground tile (its origin and zoom) is honoured as in the SVG. Each pattern HATCH carries its own lineweight (370), the width the SVG strokes that pattern with on paper: 0.13 mm for poché and every ground and floor pattern, 0.09 mm for brick, insulation and tile, 0.18 mm for concrete; a solid fill keeps its layer's. No written length leaves the modelling range: a hatch whose definition lines would (a `GRAVEL` ground kilometres across, whose longest gap is about 31 tiles) is written by its name and scale alone. The definitions are ezdxf's (MIT), credited in `THIRD-PARTY-NOTICES.md`. SVG, PDF, `describe()` and `lint()` are byte-identical; a DXF with a pattern hatch grows by its definition lines, and with those, 370, 41 and 52 taken out of each HATCH every DXF of the corpus is the file it was. The pattern is the standard one of its name, so it can differ from the SVG's drawing (`concrete`'s speckle is `ANSI37`'s cross-hatch).
- The catalogue's **Fix** text for `W_ANNOTATION_OVERLAP` now gives a remedy for each case the rule reports (card SR7.71a): a `dims auto` chain's dimension line through a piece (move the piece clear of that line), a number or a line over a section mark (lengthen the section so that its ends stand beyond the chains) and a number or a line over an `outdoor` surface's name or area figure (give the surface clear ground, shorten its label, or move or resize it; an `outdoor` label has no `at`). Before, it only said to move the piece or the pinned label clear of a `dims auto` number. That text is what `arch explain W_ANNOTATION_OVERLAP`, `docs/error-codes.md`, `llms-full.txt` and the `fix` field of `arch lint --json` and `arch validate --json` print. No lint verdict, hint, `describe()` or drawing changes.
- `W_ANNOTATION_OVERLAP` now reads a `dims auto` chain's dimension line as well as its figure (card SR7.74). It reports a chain span whose dimension line, or the tick at either end of it, runs through a drawn symbol (a piece of furniture, a fixture, a stair, a lift or an escalator), a section mark (a stroke it crosses, or its name) or an `outdoor` surface's name or area figure, in a warning of its own beside any about the figure. Before, only the figure was read: `examples/garden-house.arch` drew its overall chain's line through the patio's outdoor table and umbrella and lint was silent. A section mark's name and the two texts of a ground label are read at the width they draw, not the 0.62 em estimate, so a line passing beside one is not reported. Witness lines and the lines of the zero-offset call-outs (`R`, `φ`, a wall thickness) are not read. The overprint detail names the subject `dim-line`, its `text` the figure the span carries. The hint for a chain number over a section mark now asks for the mark's ends to stand beyond the chains, not just clear of that number. Over every tracked `.arch` file and the docs' `arch` fences the drawing, `describe()` and `compile().diagnostics` are unchanged; lint gains 20 reports on 16 plans, among them `examples/garden-house.arch`, `examples/courtyard-family.arch` and `examples/showcase/garden-courtyard.arch`, whose overall chains run through pieces in their gardens, and the hint of one existing report changes wording. Those three examples now stand their garden pieces clear of the chains (card SR7.74a, next entry).
- Three examples move their garden pieces off their overall dimension chains, so `W_ANNOTATION_OVERLAP` no longer reports a chain line through them (card SR7.74a). `examples/garden-house.arch` sets the patio's outdoor table and umbrella 1.5 m further from the house, south of the chain. `examples/showcase/garden-courtyard.arch` sets its two raised beds side by side south of the chain and turns the slide a quarter in plan (3000 x 800, `rotate 90`), so that its chute runs east–west with the ladder at the east end: 3 m of slide fits neither the 1400 mm of lawn north of the chain's line nor the 2600 mm south of it. `examples/courtyard-family.arch` moves the swing, the sandpit, the fire pit and its three chairs south of the chain and makes the pergola 3000 x 2000 so that it fits on the patio south of it. Each piece stays on its own ground. All three plans pass `arch validate --strict` with nothing to report, and `lint()` gains no report on any of them, so the examples page's claims about two of them hold again: Garden House's `archlang lint` raises no warnings, and every plan of the showcase set, the Garden Courtyard House included, passes `archlang validate --strict` with nothing to report. Under the `accessibility-advisory` profile `examples/courtyard-family.arch` also loses its `W_DOORWAY_BLOCKED` at the bedroom's garden door, which the pergola stood 100 mm too close to. Nothing outside these three plans moves. For each of them the drawing of the storey the pieces stand on and every export of it (the Plan JSON included), the `lint()` output, the visual golden and the digest pins that hash them move (garden-house's first floor is unchanged); `describe()` moves only for garden-courtyard (its slide now records `rotate: 90`); and the playground link to garden-house on the overview page, which carries the plan's source, is regenerated.
- The label placer now keeps an `outdoor` surface's name and area figure off the dimension lines of the `dims auto` chains and the ticks at their ends when it finds a place for the label on the surface clear of them and no more crowded, so `W_ANNOTATION_OVERLAP` reports a chain's line through such a label less often (a room's label is placed as before, and `describe()` does not change).
- PDF export shows every `outdoor` surface's tint on the plan (#1198). A `lawn`, `planting`, `paving`, `deck`, `gravel`, `water`, `driveway` or `patio` drew its tint and then a flat poché-base fill (the PDF's stand-in for the pattern) over it, so every one of them printed the same beige and a `theme { lawn: … }` or `theme { paving: … }` override did not show. The pattern's fill is now left out over the tint, as it already was for `sand` and `soil`. SVG, PNG, DXF, `describe()` and `lint()` are unchanged, and an older ground kind's legend swatch keeps its poché-base fill in a PDF.
- `W_ANNOTATION_OVERLAP` now reports a `dims auto` number printed over a section mark (one of its cut or look strokes crosses the number, or the number is over the mark's name) or over an `outdoor` surface's name or area figure (card SR7.71). Since `dims auto` chains sit right beside the building, a section line whose end stops near it could cross a chain figure with no warning: `examples/showcase/riverside-house.arch` switched to `dims auto all` drew section B's cut stroke through the west chain's 1400 and lint was silent. The overprint detail names such a mark as `section-mark` (its `id` the section's name) and such a label as `outdoor-label` (its `id` the surface's). Lint output over the shipped examples, the test fixtures and the docs' `arch` fences is unchanged; the drawing is unchanged everywhere.
- The sheet fit now reserves what the page layout places around the drawing, and no more. It decides `describe().sheet.fits` and `drawing_fits`, `W_SCALE_OVERFLOW`, `W_DRAWING_OVERFLOW`, the scale the sheet auto-fits and the sheet `arch finish` writes. The layout keeps each page margin at the sheet margin or, where something stands further out, at that plus a gap: the `dims auto` chains, the `axes` bubbles beyond them, a hand-written `dim`'s line, ticks and number, and the `R`/`φ` call-out `dims auto` draws from a curve's centre; below the drawing it holds the scale bar, title block and margin tables. The fit reserved the sheet margin and, on top of it, the deepest chain band on all four sides whenever `dims auto` was on, and the margin plus the title block and tables below; it reserved nothing for the axis bubbles, and the drawing test did not measure a hand dimension's line and number or a curve's call-out. It now reserves, on each side, the larger of the margin and what stands there: the chains on the sides each mode draws them (`walls` one chain, on every facade; `rooms` and `overall` one, on the bottom and the left; `all` three, on all four), the axis bubbles, and the title block and tables in the bottom margin. For the whole drawing the part of the chain band that ground, eaves, a fence or a lot line already reaches across past the building is not reserved again, storey by storey, and a plan with no building draws no chain and reserves none. Over the tracked `.arch` files every sheet that raises neither warning now comes out exactly paper-sized and every sheet that raises one comes out larger; before, a plan whose axis bubbles stood past its dimension chain could be issued taller than its paper with no warning (`examples/showcase/studio-office.arch`, then on A3, by 110 mm), and a hand dimension past the drawing could grow a page with no warning too. The fit does not lay the page out, so it still reserves the band along a facade no chain runs along (a curved one, or a top or right one with no opening under `dims auto all`) and the deepest storey's table row on every storey, and there it can quote more than the page grows. On A3, `examples/showcase/studio-office.arch` raised `W_DRAWING_OVERFLOW` (110 mm down) under this fit; it is now drawn on A2 and raises nothing (see the showcase entry under Changed). Twelve plans with no `scale` auto-fit 1:50 where they fitted 1:100, and their drawing and the `W_ANNOTATION_OVERLAP` reports that read it move with the scale: eleven first-contact audit plans on A3 under `test/plans/plan-soundness/` and `docs/plans/product-roadmap/habs-benchmark/h07-goodnight-ranch-house.arch` on A2, whose ground does not fit at 1:50 (auto-fit measures the building), so it now raises `W_DRAWING_OVERFLOW` (711 mm down). No other drawing moves, and `describe()` moves in `sheet`, `scale` (and their copies on each level) and the overflow diagnostics, nowhere else. `arch finish` writes a different `paper`, `scale`, `dims auto`, `schedule rooms` or `legend` on 131 of the tracked files (with or without `--reissue`), mostly a smaller paper or the same one turned; where an authored sheet cannot hold a `legend` it now leaves it out (it used to add it, and the page grew), and on eight plans it adds a `dims auto`, `schedule rooms` or `legend` it used to leave out. Its reason for the sheet it writes quotes the drawn extent at the scale it picks, a hand dimension's line and number included. On a multi-storey plan `W_DRAWING_OVERFLOW` now quotes, on each axis, the drawn extent and drawing area of the storey that overruns that axis the most. `test/fixtures/storeys-eaves-overflow.arch` now carries 3000 mm eaves, since eaves out to 2000 mm fit its sheet.
- The `island` symbol's hob now leaves a pan landing at the island's end (card SR7.76). A long island (aspect 1.8 or over) drew its hob plate 6% of its length from its end, so every such island shorter than about 5.1 m left less than the 305 mm of landing that `W_HOB_FRIDGE_GAP` asks for beside a cooking surface: 144 mm on `riverside-house`'s 2.4 m island, 108 mm on an 1800 x 900 island. The plate now stands 305 mm from the end (6% of the length on an island over about 5.1 m, as before) whenever its far side still keeps more than 305 mm; an island too short for that, which is never one over about 0.92 m long, keeps the 6% gap. The plate keeps its size, and the symbol is still handed at every footprint. The 305 mm is one constant that the default lint ruleset's `hobLandingMm` also reads, so the two cannot drift apart. Over the corpus only the drawing of the three plans with a long island moves (`examples/hillside-villa.arch`, `examples/showcase/riverside-house.arch` and `docs/gallery/family-of-four.arch`: their first storey's SVG and circulation overlay); every `describe()`, `describe --facts symmetry`, `lint()` (default and `accessibility-advisory`) and `compile().diagnostics` is byte-identical. Lint still does not read the hob an island draws as a cooking surface.

### Shipped alongside

- **`@chanmeng666/archlang-mcp` 0.2.58**, re-pinned to `^1.72.0`. Its baked `llms-full.txt` gains this release's `W_ANNOTATION_OVERLAP` summary and Fix text, the `W_DRAWING_OVERFLOW` wording and the catalogue bundle's size (80 KB) in `archlang context`; the tools, their descriptions and their count are unchanged.
- **VS Code extension 0.58.0** (`editors/vscode/CHANGELOG.md`): rebundles this core.
- `@chanmeng666/archlang-3d` is unchanged at 0.11.1 (its core peer range stays `^1.61.0`), `@chanmeng666/arch-plan` at 0.1.3 (the `<arch-plan>` element served from archlang.uk loads this core) and `@chanmeng666/archlang-font-cjk` at 1.0.0.

## [1.71.1] - 2026-12-06

Nothing is breaking in the library API or the command line, and no plan that compiled before stops compiling. No new statement, keyword, code or public field: the catalogue stays at 284 codes and `src/index.ts` is unchanged. Two `finish` fixes, a new showcase plan and fixes to the docs site and the playground; every example that was already there renders, describes and lints byte for byte as before. Two other outputs move: `arch explain W_TITLE_OVERFLOW` (and the MCP `explain` tool) prints a new example, and the shipped `spec.llm.md` and `llms-full.txt` change in two lines (the Structure skeleton's fence and one `describe --json` mention).

### Added

- A fifteenth showcase plan, `examples/showcase/ferry-terminal.arch`: a two-storey ferry terminal whose concourse rises 5 m to the departures hall on a pair of escalators, each 13.6 m long, with a stair and a lift in the core and an open stair from the viewing deck down to the quay as the upper floor's second way out (card SR2c). Along the quay a loggia written `floor paving` runs under a viewing deck written `floor deck`, and the deck is edged by a glass balustrade, a wall written `material none` and drawn plain, with no hatch; its legend row reads "glass balustrade" through `sheet text`. It is lint-clean under `validate --strict`, appears in the playground's plan gallery and on the docs site's `/examples` page, and with it the showcase set uses every element, floor and wall material, so `test/showcase-coverage.test.ts` records no gap. No other plan changed: every other example renders, describes and lints byte for byte as before. It has no asset on the docs site's `/3d` page, because `@chanmeng666/archlang-3d` does not draw escalators yet; the playground's 3D preview builds the rest of the building, without them.

### Changed

- The docs site's `/showcase` page shows the archlang-showcase repository's ten current plans (five historic buildings, each drawn after a named published plan, and five original plans), and none of the film, TV and game recreations that repository retired (card SR5d). The page, its pictures and its playground links are no longer copied by hand: `npm run sync:showcase` reads a showcase checkout into `docs/showcase.json` and `docs-site/public/showcase/`, `npm run gen:showcase` (drift-gated) renders `docs/showcase.md` from that manifest, and `test/showcase-sync.test.ts` holds every picture and link to the digests it records.
- The docs site's `/3d` page and the playground's plan gallery and `/examples/` index picture each plan as its drawing alone (`compile(…, { drawingOnly: true })`), as the docs home page and the 3D plan PNG already did (card SR6.3). A plan on `paper` was pictured as its whole sheet, so the drawing was a small patch among the title block and tables. `/3d` shows `/home/<name>.drawing.svg`, the file the home page's band uses; the full sheet stays at `/examples/<name>.svg`. The playground's thumbnails keep their walls, doors, windows and floors and lose only the sheet's margin (45 of the 49 existing ones change; the largest is 14,250 B, within the 16,384 B budget). Sites only: no shipped file, and no `compile()`, `describe()` or `lint()` output, moves.

### Fixed

- `finish` no longer turns a lint-clean plan into one that fails `--strict` with the title block it adds (card SR4b.2). It wrote `title { project "<plan name>" }` whatever the name's length, and a name over about 25 characters raised `W_TITLE_OVERFLOW`; the block neither wraps nor shrinks a value. A name wider than its row is now cut at a word, with `…` after it (`plan "Twenty-six chars plan name"` gets `title { project "Twenty-six chars plan…" }`), judged by the very functions the rule uses, so the caption a `sheet text` writes counts too; the change log says the name was shortened. `compile()`, `describe()` and `lint()` do not move.
- `finish` furnishes a room placed relationally (`room id=b right-of a …`), the way `skills/archlang/SKILL.md` teaches a plan, as it furnishes a room placed `at (x,y)` (card SR4b.1). It used to leave such a room empty when its use needs a piece written `in <room> anchor` (a bed, a sofa, a desk), saying "a relational room has no fixed `at`", though rooms are placed before any furniture and a hand-written `furniture bed in b anchor …` there compiles and lints clean. A relational room whose pieces all stand against a wall (a WC, a bathroom) also changes when its walls have no `id=` to name, as under `walls from rooms`: it used to be left empty, and now gets its pieces in the anchored form (`furniture wc in w anchor right flush …`). `compile()`, `describe()` and `lint()` do not move.
- On the docs site, a link to a heading on the same page lands on that heading: each code in the `/errors` index, and the in-page links on `/reference`, `/analysis` and `/says-no`, went nowhere (card SR6.1). The docs in the repository spell such a link the way GitHub names a heading (`#e_acc_placement`) and the site names it differently (`#e-acc-placement`); `docs-site/link-rewrite.mjs` already re-spelled a link to another page and now re-spells a same-page one too, so the docs keep GitHub's spelling and no heading on the site changes its id. Eleven hand-written same-page links in `docs/language-reference.md`, `docs/analysis.md` and `docs/says-no.md` were dead on GitHub, and five of them (`#roof`, `#void`, and three that leave out the em dash the site keeps in a heading's id) on the site as well; each now uses its heading's GitHub anchor. `test/docs-site-links.test.ts` checks every same-page link on both sides.
- On the docs site, a code block written as four-space-indented markdown renders as a fenced block, so a long line scrolls inside the text column: on ADRs 0027, 0028 and 0029 a 390 px phone no longer scrolls the whole page sideways (page widths were 497, 1042 and 754 px) and a desktop line no longer runs under the "On this page" outline (card SR6.2). `docs-site/indented-code.mjs` does it for every page, so no ADR text changed; `test/docs-indented-code.test.ts` and `docs-site/e2e/no-sideways.spec.ts`, a sweep of every published page at 390 and 1440 px, guard it. A code block with no language no longer draws an empty language tab at its top right.
- Three code snippets that are only a plan header no longer render as live widgets that draw an empty plan (`W_EMPTY_PLAN`) with an "Open in Playground" link: two on the docs site's `/reference` page and the Structure skeleton on `/spec` are now `arch static` (card SR6.10). The skeleton's fence changes in `spec.llm.md` and `llms-full.txt` too, where the one `arch describe --json` now reads `describe --json`, as the spec writes it everywhere else. `test/docs-fences.test.ts` fails on a live docs fence that draws an empty plan, and `test/spec-forms.test.ts` still compiles the skeleton.
- The `W_TITLE_OVERFLOW` catalogue example, which `arch explain`, the MCP `explain` tool and the docs site's `/errors` page print, uses an invented address in place of a TV one from the retired showcase plans (card SR6.11). It is 69 characters, as before, and still overflows with the same warning.
- The playground's drawing no longer has a drop shadow under its sheet; the sheet keeps its white ground and hairline edge on the grid (card SR6.17). The drawing is laid out at up to 8,192 px a side and scaled to fit, and CI's WebKit painted the blurred shadow at that size: each of the three paints when a shared plan opens and the editor enters took a frame of 2.1 to 6.2 s, so the e2e test of the editor's lint ran past its 30 s timeout there (issue #1189). Without the shadow no frame there took longer than 1.3 s. Measured on CI's Playwright WebKit only, not in Safari; Firefox's frames all came in under 100 ms, and Chromium was not measured. `playground/test/stage-paint.test.ts` fails on a `box-shadow`, `filter` or `backdrop-filter` anywhere on the stage.
- The published ADRs no longer cite private planning paths, pull request or issue numbers, or internal card and ruling ids, and ADRs 0023 and 0036 paraphrase the owner's chat messages instead of quoting them (two quotes in 0023, one in 0036) (card SR6.4). Each decision, consequence and date is unchanged; where a removed card id named work not yet built, the sentence now says it is planned. `test/adr-public-copy.test.ts` fails if any of them returns to `docs/adr/`.
- The playground's Hillside Villa blurb names the A1 sheet the plan is issued on, not A2 (card SR6.7); `test/playground-examples-rows.test.ts` checks every paper size a row names against the plan's own sheet.
- The docs site's footer and the playground's More menu call ArchCanvas "the AI architectural designer" in its link (card SR6.13). The 3D preview is called by that name on `/privacy` and in the playground's notice when the browser takes its WebGL context away, which read "3D view" (card SR6.16).
- The docs site's style sheets A-101 to A-106 on `/examples` lay each band of three sheets three across where the text column is at least 600 px wide (at 1440 px each sheet is 211 px), and one a row below that; a two-column rule had put the third sheet of each band alone on a second row (card SR6.5). A sheet's file name wraps only after a dot (`drafting-sheets.` / `presentation.arch`), where it had broken inside a word (`drafting-sheets.presentation.a` / `rch`). A sheet's header (`A-105`, `THEME PRESENTATION`) stays on one line, its tracking tightened on a sheet under 200 px wide, so the titles in a row line up. `docs-site/e2e/homepage-links.spec.ts` checks both bands at 1440, 1280, 1024 and 390 px.
- In the live examples on `/examples`, "Plan and source →" stays on one line: the two links take a line of their own when they do not fit beside the plan's facts, where the link had been squeezed to 35 px wide, one word a line, in all 50 widgets (card SR6.6). `docs-site/e2e/archlive.spec.ts` checks its width at 1440 and 390 px.
- A code block's language tab on the docs site sits above the first line of code instead of over its end: it was 32 px tall in the block's 20 px top padding, so on `/agents`, `/cli`, `/embed`, `/reference` and `/spec` it covered the last characters of a first line long enough to reach it (card SR6.14). The tab is now 20 px tall and stays shown. `docs-site/e2e/page-chrome.spec.ts` checks every tabbed block on four of those pages at 1440 and 390 px.
- The `<arch-plan>` sample page, `/arch-plan-demo` (linked from `/embed`), had none of the site's look (a system font, blue links and greys of its own); it now takes the site's colours and type stacks from a copy of the brand tokens, with a header linking home and back to `/embed`, and styles the error list through `arch-plan::part(diagnostics)` (card SR6.15). The element loaded by URL now draws the showcase's `first-room.arch` instead of `studio.arch`. `test/site-lockstep.test.ts` holds each copied token equal to the shared block and fails on one the page declares but never uses.

### Shipped alongside

- **`@chanmeng666/archlang-mcp` 0.2.57**, re-pinned to `^1.71.1`. Its baked `spec.llm.md` and `llms-full.txt` gain this release's Structure-skeleton fence and `describe --json` wording; the tools, their descriptions and their count are unchanged.
- **VS Code extension 0.57.1** (`editors/vscode/CHANGELOG.md`): rebundles this core.
- `@chanmeng666/archlang-3d` is unchanged at 0.11.1 (its core peer range stays `^1.61.0`), `@chanmeng666/arch-plan` at 0.1.3 (the `<arch-plan>` element served from archlang.uk loads this core) and `@chanmeng666/archlang-font-cjk` at 1.0.0.

## [1.71.0] - 2026-12-05

Nothing is breaking in the library API or the command line, and no plan that compiled before stops compiling (`node scripts/compat-check.mjs` against 1.70.0 reads every change as additive). Four new codes, and new forms, hence the minor: the warnings `W_SETTING_REPEATED` (a setting written twice; it fails `validate --strict`) and `W_SEAT_DRAWN_TWICE` (a lint warning), and the errors `E_DATUM_LEVEL` and `E_GROUND_RANGE` (the catalogue grows from 280 to 284 codes). New forms: `datum level <n>` and `site { … ground <mm> }`, which only `describe()` reads; a `site` block without a `street`; `legend all`, the full legend, now that a plain `legend` lists only what the drawing needs explained; and `describe --facts stairs`. No new sheet-level statement: `legend all` is the `legend` statement with one more word, so a consumer that strips or owns the sheet layer must match it as `legend`. New API: `compile(src, { drawingOnly: true })`, which draws the plan without its sheet furniture, and ten exports from the package root (`DIM_TICK`, `SITE_FIELDS`, `REPEATED_SETTING_SLOTS` and seven types). Drawing changes: a `status new` wall is drawn solid in the wall pen, a floor or ground pattern stops short of the text drawn on it, `dims auto` dimensions the building rather than the site, a multi-storey plan draws its lot line only on the storeys with ground, and a plain `legend` drops its furniture rows. Fixes: a wall-mounted `tv` over a low unit is not an overlap, an `island` counts as the kitchen's hob or sink, the playground opens plans that `import`, and a round room's floor and an arc-edged one beside it meet without overlap in 3D. The showcase set (`examples/showcase/`) is new, and the README, the playground and the agent gallery now open on it. Which outputs move, and on which plans, is in each entry below. `@chanmeng666/archlang-3d` 0.11.1 ships alongside, with those curved floors and polygon voids cut whole; its core peer range is unchanged.

### Fixed

- On a multi-storey plan the `site { boundary … }` lot line is drawn only on the pages of the storeys that draw ground, a `fence` or an `outdoor` surface other than a `balcony` (a balcony is part of its storey, not the site), or on the lowest storey's page when no storey does (card SR7.2). Every storey drew it, and on a storey without ground it framed the page: a dashed lot line round an empty garden, since a multi-storey plan's ground and fences are written in the storey that has them, with most of the sheet blank. Such a page is now laid out on its own building (its walls, roof line, dimensions and anything its own `level` draws), and the scale bar, title block and tables are set out round that drawing as on any page; a basement or a `level 0` below the garden storey leaves the lot with the garden. A single-storey plan draws exactly as before. The drawn-size checks (a wall's hatch `scale`, a theme `lineWeight`) measure each storey's page with the lot line only where that page draws it, so a storey is no longer refused with `E_OUT_OF_RANGE` for a lot it does not draw. A drawing change: `describe()` still reports the lot on every storey and the plan-level lint rules are unchanged. The drafting-layer rules, which read the sheet (ADR 0032), can change on a page that no longer draws the lot line; over the 1,026-plan corpus no lint result moves, and the drawing moves on the upper page of the four multi-storey plans with a lot line (`garden-house`, whose upper storey draws only a balcony, and the showcase `riverside-house`, `library-pavilion` and `row-houses`) and on nothing else.
- `dims auto` measures and dimensions the building, not the site (cards SR7.1 and SR7.38). Every chain now stands one slot off the building's outer face whatever `outdoor` ground, `site` or fence the plan draws around it; until now a facade with ground beyond it pushed its whole chain stack past the furthest ground, so on a site plan the chains ran along the lot's edge and every witness line crossed the lawn, the pool or the river back to the wall (what the chains measure was already the building's and does not change). `dims auto walls` now draws a walls chain on each of the four facades, ticking the outer corners and both faces of every wall that meets that facade, read off the facade's own outline (so an L-shaped building's recessed leg is chained where it stands), as well as the thickness figures it lettered before; it used to draw those figures alone. A wall-thickness figure on an exterior wall whose facade carries no chain is written outside the wall, read across it from outside, instead of on the room's floor beside it; where the facade carries a chain it stays on the floor side. Drawing only: `describe()` is unchanged on every plan, and over the 1,026-plan corpus the drawing moves on 22 plan files (27 sheets), every one of them a `dims auto` plan with ground beyond a facade or a shell wall whose facade carries no chain, and on no plan without `dims auto`. One plan was wrong, not the renderer: with its chain beside the house, `examples/garden-house.arch`'s overall figure stood over a sun lounger on the deck (`W_ANNOTATION_OVERLAP`), because the plan put the loungers in the dimension band, so the two loungers now lie along the deck's south edge, clear of it, and the plan lints clean again.
- A `status new` wall is drawn solid in the wall pen, whatever its material (card SR7.32). It drew exactly like an existing wall, so a renovation plan could not show its new work; only the DXF filed it apart. A remodel now reads as a renovation set does: new walls solid, existing walls in their lighter hatched poché, demolished walls dashed, in every theme and in `mono` (black on white). Where a new and an existing wall of the same thickness meet, the junction goes by their geometry, not their status: at a square T the wall that runs through draws whole across it and the other stops at its face, and two walls meeting end to end in line each draw exactly their own length (a blocked-up doorway is drawn from jamb to jamb); a T at another angle, or an L, is shared as any two walls' junction is; the two fills share one outline, with no seam. The `legend` adds a `new` row with a solid swatch when a wall is new (its word is the new `sheet text` key `new`), and a new wall's material gets no row, since it is not drawn. The `new` and `demolished` swatches are drawn in the walls' pen, a `style wall { stroke }` one included. In the DXF a new wall stays on `A-WALL-NEWW` with its own material's hatch (`brick` is `ANSI32`); one with no written material, or `material none`, is a `SOLID` hatch. Only plans that write `status new` move, and only their drawing, besides one more case: a plan with a `status demolish` wall, a `legend` and a `style wall { stroke }` draws its `demolished` swatch in that pen now. Otherwise: over the 1,026-plan corpus `describe()`, `lint()` and `compile().diagnostics` are byte-identical, and the SVG and DXF of every other plan are too. `examples/remodel.arch` (its legend gains the row, so its page is one row taller; its header comment is reworded), `examples/showcase/renovation.arch` (its notes reworded for the new drawing) and the wall status example in `docs/whats-new.md` move.
- A floor or ground pattern no longer runs through the text drawn on it (card SR7.37). A room's `floor` pattern, and an `outdoor` surface's hatch, is drawn through a `<mask>` that clears a margin round each line of every label standing in it (a room's name and area figure, a surface's label and area), so the pattern stops short of the letters and the tint under it shows; the mask acts on that hatch alone, inside its own ring, so the walls, fixtures, door swings and axes drawn above it stay whole, and the PNG export renders it. Each mask id is the drawing's own (the accessible id prefix, then a hash of its masks), so drawings inlined on one page keep their own masks. An opening tag's circle or box (`schedule openings`) is filled with the page colour. Under `--theme mono` the timber herringbone had covered the corridor's area figure and tags D03 to D08 of `drafting-sheets.mono`. A drawing change only: no Scene node is added (the drawing budget is unchanged), and `describe()`, `lint()` and the diagnostics are byte-identical over the corpus; the SVG of 43 corpus plans moves (the ones with a label on a `floor` pattern or a hatched `outdoor`, or with `schedule openings`).
- `W_ROOM_MISSING_DEFINING` credits the fitting an `island` draws into its top (card SR7.35): a long island (1.8 times as long as it is deep, or more, in the frame its symbol is drawn in) draws a hob and counts as the kitchen's stove, a compact one draws a sink and counts as its kitchen sink. The credit reads the drawing's own predicate, so the two cannot disagree. A kitchen with a wall-run sink and a long island was reported for having no stove, so a lint-clean island kitchen always drew a second hob or sink. `finish` reads a furnished room's pieces the same way. Over the examples, the showcase set and every docs fence no warning moves; the drawing does not change.
- The playground opens a plan that `import`s (card SR8.2, finding SR7.41). Its compiles had no World, so every `import` was `E_IMPORT_NOT_FOUND` and `kit-of-parts` opened from its import-free twin. The playground now carries the modules of `examples/showcase/lib/` as `lib/<file>.arch`, loaded on the first plan that says `import` (no startup chunk carries them), and every compile of such a plan (the render in the worker, the panels, the exports, the 3D preview and the embed) reads them; any other path is still `E_IMPORT_NOT_FOUND`, with no network or file access. A plan of one's own or a shared link that imports `lib/bathrooms.arch` reads the playground's copy. `kit-of-parts` now opens, and its static page shows and links, `kit-of-parts.arch` itself; the docs site keeps the twin. `archlang link` compiles a link against the same modules (read from the package's `examples/showcase/lib/`), so it no longer warns that `kit-of-parts` does not compile, and it names an imported module that differs from the playground's copy. `compile()`, `describe()` and `lint()` are unchanged; a plan that never says `import` compiles in the playground exactly as before.
- The 3D preview lays a round room's floor and the floor of an arc-edged room built along the same circle without overlap (card SR8.1, finding SR7.27). The round floor was cut into chords from angle 0 at the 2 mm tolerance (106 at R4500) and each arc into its own (27 a quarter), so the floors overlapped by 4,250 mm² and `library-pavilion` raised four `W3D_FLOOR_OVERLAP`; both are now cut at the same absolute angles, a multiple of the core's 48 a turn (144 at R4500). In the core, a `room circle`'s 48-gon stands its four quarter points exactly: its 180° point was one ulp off (`Math.sin(Math.PI)` is not 0), so its ring crossed an arc-edged neighbour's at their shared end. That moves one coordinate of a circle room's Plan JSON `polygon` and `floor_polygon` (`aquarium`, `library`, `library-pavilion`: `14000.000000000002` → `14000`), and of an arc-edged room's `floor_polygon` where its arc passes a quarter point (a bay's apex: `3899.9999999999995` → `3900`); SVG, `describe()`, `lint()` and `compile().diagnostics` are byte-identical over the corpus. In 3D, a `void … polygon` in a floor that is no rectangle is cut as one hole, where its grid cells were cut only while apart (findings SR7.28, SR7.29): a cross in a round room kept its middle and two arms, a stepped well left open edges, and `riverside-house`'s L stair well left part of the landing's floor over it. The 3D of `aquarium`, `hexagon-pavilion`, `library`, `courtyard-home`, `library-pavilion` and `riverside-house` moves; laneway's pins and the key frames do not. `library-pavilion` now gets its 3D assets (a storey-1 poster, the assembled one, a GLB and the plan PNG of the drawing alone), and the assets of `library`, `courtyard-home` and `riverside-house` (its MP4 too) are regenerated.
- `examples/showcase/city-apartment.arch`: the folding screen by the daybed stands 1.5 m long (`rotate 90`). Its footprint was written transposed, so it drew as a 300 mm screen of two panels slanting across 1.5 m, in the plan and in 3D (finding SR7.54). Only this plan's outputs move.
- Every `sun_lounger` written long and narrow (`size 1900x700`) without a turn now says `rotate 90`, so its cushions run along its length (finding SR7.73): `examples/showcase/riverside-house.arch`, `garden-cottage.arch`, `drafting-sheets.arch` and its eight variants, and the test corpus's `examples/garden-house.arch` and `examples/hillside-villa.arch`. The footprints are unchanged; the symbol drew its back, seat and leg rest as three bands across 700 mm. `examples/showcase/riverside-house.arch` also cooks on a kitchen `island` (the hob it draws is the kitchen's only one, so the wall run loses its stove and hood) with two stools along its hob-free half, where a `bar_counter` stood in; no showcase plan used `island` before SR7.35 let lint credit its hob. Two showcase comments now say what is true since SR7.1 and SR8.1. Only these plans' outputs move.
- `grammars/archlang.gbnf` (the constrained-decoding grammar) accepts a `room … polygon` ring with `arc` edges: it rejected every arc-edged room since they were added, so a model decoding under it could not write one. The grammar only accepts more; `compile()`, `describe()` and `lint()` are unchanged.
- MCP server descriptions (`packages/mcp/server.json`, `docs-site/mcp.md`, `.claude-plugin/marketplace.json`, `llms-install.md`) now accurately state that the MCP tools return SVG, ASCII and Plan JSON (plus PNG via the local server), not DXF and PDF, which come only from the CLI or playground. A new test (`packages/mcp/test/lockstep.test.ts`) prevents future descriptions from claiming DXF or PDF for the MCP tools.
- `W_FURNITURE_OVERLAP` no longer warns on a wall-mounted `tv` over a low unit (card SR7.4): a `sideboard`, a `dresser`, a `console_table`, a `radiator` or a `bench` under the screen is the arrangement, not a collision, since the panel hangs clear of the floor. The list is positive (the catalogue's new `low` flag, each family checked against the 3D package's heights): a TV over anything else still warns, a `fireplace`'s mantel, a tall unit and a second TV included. A `tv` over a `tv_unit` also still warns, now with a hint saying why: the console's symbol already draws a television, so the plan shows two; for a wall-mounted TV above a media console, draw the console as a `sideboard`. `repair` reads the same pairs: it no longer counts them as conflicts nor pushes one piece off the other, and that now holds for every pair lint never reports, so a piece on a rug and a picture or a wall cabinet over a unit are no longer pushed apart either. The `tv` stays at the cut plane for every other rule (it is not an overhead piece) and nothing is drawn differently.

### Added

- `W_SETTING_REPEATED`, a warning on a setting written twice (card BW20, ruling RM-D145): a second `units`, `grid`, `paper`, `scale`, `height`, `datum level`, `north`, `dims auto`, `title`, `theme <name>` or `theme from`, or a field written twice in one `site { … }` or `title { … }` block, still overrides the first one's value (the last one wins, unchanged), and is now flagged on the later statement with the earlier one in `relatedSpans`; a clause of the earlier statement the later one does not write (a `height`'s `clear`, a `scale` or `north` `hidden`, a `theme <name> { … }` block's keys the later block does not set) still applies, and the warning names it; a refused value (`E_GROUND_RANGE`, a `grid` out of range) is not reported as a repeat. Because it is a warning, `arch validate --strict` (and the MCP `validate` tool with `strict: true`) now fails a plan that repeats a setting. Lists that append (`axes`, `notes`), flags that only turn on (`schedule`, `legend`, `hidden`) and the keyed `theme { … }` and `style` blocks are not repeats; `accTitle`/`accDescr` stay `W_DUP_ACC_METADATA` and a second `site` block `E_SITE_DUP`. No example or fixture writes a setting twice, so nothing they report moves. New public surface: the runtime exports `SITE_FIELDS` and `REPEATED_SETTING_SLOTS` and their types `SiteField` and `RepeatedSettingSlot`.
- `datum level <n>` and `site { … ground <mm> }`, two facts only `describe()` reads (card BW11, issue #1106). `datum level <n>` names the storey whose finished floor is ±0: each storey's `heights.elevation` is then measured from it, negative below it (without it the lowest storey is ±0, as before). `ground <mm>` is one constant outdoor ground level, relative to that floor with up positive, reported as `heights.ground` on every storey. Either opens the `heights` block on its own; neither draws anything or moves `--view` or the 3D preview, and `lint()` reads neither (`site { ground <mm> }` needs no `street`; a `street` or a `hemisphere` brings the block's own lint rule, and a `street` its derived facts). New codes: `E_DATUM_LEVEL` (a `datum` that names no declared storey, or any `datum` on a single-storey plan) and `E_GROUND_RANGE` (a `ground` beyond ±100 m). `arch fmt` prints both; Plan JSON reports them as `dropped`. A plan with neither is byte-identical in SVG, `describe()`, `lint()` and its diagnostics.
- `describe --facts stairs` reports, per storey, the treads and risers every stair draws (card BW13, issue #1106): per flight its treads and risers, per landing the risers drawn across it with, on a `winders` landing, a winder's going on the walking line (the quarter arc of radius `width / 2` round its inner corner, over its winders), the stair's totals, and the riser, the storey height over those risers, on a `dir up` stair of a plan that authors heights. They are the counts the plan already draws, one tread per 280 mm of a flight's run: the drawing, the 3D preview and `W_STAIR_RISER_TOO_HIGH` read the same functions, so a figure here never disagrees with them (`W_STAIR_TOO_STEEP`, which judges a run by rule and never counts treads, still can). The tread count cannot be set by the author. A downstream stair check such as `archlang-section`'s `stair_check.py` can read them instead of recounting the drawing. `--select stairs` needs `--facts stairs`. New public surface: the types `StairStepFact`, `StairStepFlight` and `StairStepLanding`. Opt-in: without it `describe()` is byte-identical on every plan, and the drawing and `lint()` do not change. `test/stair-facts-fixtures/haus_winders.arch`, a measured house from `archlang-section` (MIT, used with its author's permission), is a new test fixture.
- Lint warns `W_SEAT_DRAWN_TWICE` when a separate `chair`, `office_chair`, `outdoor_chair` or `stool` (`barstool`) stands on a seat another piece's symbol already draws, or within `seatTableReachMm` (600 mm) behind it (card SR7.8): a `dining_table`'s and a `meeting_table`'s chairs, a `workstation`'s desk chairs, a `reception_desk`'s staff chair and a `bar_counter`'s stools are drawn inside their footprint, so a seat pulled up to them draws twice. Where each piece draws its seats is read off its own drawer, so a seat at a side the symbol leaves free (a desk pod's end, a bar's back) is never reported. Each family's seats come from one layout function its drawer places them by, so the lint never runs a drawer. `seatTableReachMm: null` turns it off, as it does `W_SEAT_FACING_AWAY`. A `maybe-incorrect` fix deletes the seat when its statement places that one piece and nothing names it. `examples/showcase/row-houses.arch` drew four separate chairs round each ground-floor `dining_table` (20 reports); they are removed, so no shipped plan raises it, and only that plan's drawing moves.
- The docs site's 3D assets (`docs-site/public/3d/`) cover thirteen showcase plans (cards SR2b and SR8.1): every plan of `examples/showcase/` but the drafting-sheet variants, each with a poster, a GLB and a plan PNG of the drawing alone (`compile`'s `drawingOnly`, owner ruling SR-D6); `riverside-house` and `city-apartment` also get a replay MP4. The plan PNG budget rose from 300,000 to 1,250,000 B and the GLB budget from 1,000,000 to 2,000,000 B (owner ruling SR-D8); both caps apply to every plan the generator writes assets for, not only the showcase set. The assets of the existing plans are unchanged.
- The showcase set in `examples/showcase/` (card SR2): fourteen plans (a two-storey riverside house, a city flat, a courtyard home, a garden cottage, a design studio, a corner café and bakery, a health centre, a terrace of row houses, a library pavilion, a flat renovation, a first room, a flat assembled from a component library in `examples/showcase/lib/`, a drafting sheet with eight theme and material variants, and the earlier garden courtyard house), each clean under `validate --strict`. The docs site's /examples page shows every one, and the playground lists all fourteen (its gallery thumbnail budget rose from 10 KB to 16 KB for them, owner ruling SR-D7). `test/showcase-coverage.test.ts` holds the set to use every element, fixture family, door, window and ground kind, fence style, material and theme, bar five recorded gaps (`escalator`, `island`, the `paving` and `deck` room floors, and `material none`). The top-level `examples/*.arch` and every output for them are unchanged.
- `compile(src, { drawingOnly: true })` draws the plan without its sheet furniture: no `paper` sheet, title block, room or opening schedule, legend or notes, on the page a plan without `paper` gets (the drawing and its margins, with its dimensions, opening tags, scale bar and north arrow). A plan on `paper` keeps its sheet's text and pen sizes, so the drawing is the one the sheet carries; its Scene nodes are the default's with the sheet tables cut off the end (`test/drawing-only.test.ts`). It is for a picture of the plan beside something else: a `gen:3d-assets` plan row can opt in (`drawingOnly`) to draw its plan PNG that way (owner ruling SR-D6), and every showcase row does. Opt-in: without it `compile()` is byte-identical on every plan, and `describe()` and `lint()` take no such option.
- `DIM_TICK` is exported from the package root: a dimension tick's half-length as a fraction of `scene.sizes.refDim`, so an editor drawing its own dimensions over the plan gives them the drawing's ticks without a second copy of the value. A re-export only; no output changes (ADR 0031, amendment 2026-12-04).

### Changed

- A `site` block may leave out `street` (card BW19, ruling RM-D144): any one of `street`, `hemisphere`, `boundary` and `ground` makes a site, so `site { ground -450 }` compiles; only an empty `site { }` is still `E_SITE_NO_STREET`. `describe().site` is unchanged and present only with a `street`: a site without one names no direction there, its `boundary` lot is reported under a new top-level `lot` (`lot_area_m2`, `lot_bbox`), its `ground` is `heights.ground` as before, and an intent's symbolic `windows.facing` is `E_INTENT_NO_SITE`, as with no `site`. A `hemisphere` written without a `street` still orients the plan for `W_ROOM_NOT_EQUATOR_FACING` and the taste score's aspect criterion (R12); with neither, no orientation rule runs. Plan JSON version 1 keeps `site.street` required, so a site without one is left out of the document and what it holds is listed under `dropped` (`site boundary`, `site ground`, and the new `site hemisphere`). The AST holds such a block as `PlanNode.siteWithoutStreet` (a new `SiteNodeWithoutStreet`), so `SiteNode`, `SiteFacts` and `describe().site` keep their types. New public surface: the types `SiteNodeWithoutStreet` and `SiteLotFacts` (`describe().lot`), the `ResolvedPlan.siteWithoutStreet` field, an optional third argument of `checkPredicates` (`{ siteWithoutStreet }`, which `validateIntent` passes so `E_INTENT_NO_SITE` says the site names no `street` and asks for one inside the existing block), `AssertionResult.siteWithoutStreet` (present only on that assertion), and the lint-coverage skip reason `no-orientation` (a site with neither a `street` nor a `hemisphere`). Every plan that compiled before is unchanged.
- `legend` lists only what the drawing needs explained (card SR7.34): one row per hatch in use (wall, ground or room `floor`), the `demolished` and `new` wall rows, and one row per window kind and for a `glazed_sliding` door. Furniture and fixture symbols get no row: a bed or a basin reads on a plan without a key, and on a furnished sheet they took about 40 rows, half the page of `examples/showcase/renovation.arch` and `drafting-sheets`, around the three rows that explain its status. The new `legend all` keeps the full list: on every shipped plan it draws, describes and lints exactly as `legend` did before (`test/legend-all-byte-identity.test.ts`). A plain `legend` with nothing to list (no wall, ground or floor pattern, status or window kind) draws no table. The sheet fit reserves the shorter table, so a sheet can now hold a drawing it overflowed, and a `paper` with no `scale` can choose a finer scale: an A4 landscape sheet with a 9.2 m shell and twelve furniture pieces now takes 1:50 where it took 1:100 (`legend all` keeps 1:100). Those sheet-fit verdicts (`describe().sheet`'s `fits` and `drawing_fits`, the scale a `paper` without `scale` chooses, `W_SCALE_OVERFLOW`, `W_DRAWING_OVERFLOW`) measure what the sheet draws, and may move with it (owner ruling SR-D10). Over the corpus (every `.arch` file and Markdown fence in the repository, 1,185 plans) the SVG moves on the 38 plans that write `legend` and place a piece with a symbol, and on no other; `lint()` does not move on any plan. `describe()` and `compile().diagnostics` move on one: `test/recovery-corpus/materials.arch`, an older copy of `examples/materials.arch` whose A3 sheet at 1:50 now holds its drawing once the legend's fixture rows are gone, so its `W_SCALE_OVERFLOW` and `sheet.fits: false` are gone. `finish` adds a `legend` only when it would draw a row (a material, a wall status or a window kind to list), and Plan JSON reports a dropped `legend all` with that text.
- The README, the MCP server's README and the VS Code extension's README show plans from the showcase set (`examples/showcase/`, card SR4): `riverside-house` with its 3D preview, `city-apartment`, `courtyard-home`, `garden-cottage` and `row-houses`. The package now ships those five drawings as `examples/showcase/*.svg` (about 0.8 MB unpacked); no library or command-line behaviour changes.
- The `@chanmeng666/arch-plan` README's `<arch-plan>` example loads `https://archlang.uk/examples/first-room.arch`, a plan of the showcase set drawn without a sheet, so the element shows the plan itself (card SR4c).
- The playground opens on the showcase's `riverside-house`, and its gallery's "Start here" group opens with `first-room` (card SR4c). The drawing built into the page may now be a plan with storeys or a sheet: a plan with storeys is drawn at its lowest storey with its storey switcher shown at once (the facts line names that storey, as after a compile), and picking another storey loads the compiler and draws it; a sheet's own paper size on its `<svg>` gives way to the pixel size the live drawing takes, so it fits the stage as any plan does. A plain visit still compiles nothing before a use, and the compiled drawing replaces the built-in one byte for byte. A plan on `paper` now opens framed on its drawing (the viewBox of `compile(…, { drawingOnly: true })`, dimensions and north arrow included) instead of the whole sheet: the built-in drawing does so before any script, the app takes that view over with no jump, and a plan on `paper` opened from the gallery or a link shows the whole sheet until the compiler worker has measured its drawing (one more compile, after the drawing has been sent), then glides there unless the view was moved; an edit never re-frames. FIT still fits the whole sheet, and the static example page of a plan on `paper` shows its drawing (the sheet's text stays in the page). On a 1280 × 720 window the default's room labels went from a median of 5.6 to 9.4 px tall. A link to a showcase plan word for word, the default's own permalink among them, is now named and not marked as someone else's plan: the page knows each showcase plan by a fingerprint of its source, so its source need not be loaded first. The facts line stays on one row at any width, cut with an ellipsis at its end. The stage lays a drawing out with its longer side at most 8,192 px; the viewBox and every coordinate are unchanged. One viewBox unit per px laid an A3 sheet out at 29,700 × 42,000 px, and with that sheet on screen every WebKit run in CI ended with its runner stopped. For a plan above the cap, the most it can be zoomed in, per viewBox unit, drops by the cap's factor (an A3 sheet keeps a raster of 8,192 px across its 42,000 units); the A1 `museum`, which a 1280 × 720 window could not fit before (its fit fell below the smallest zoom), now fits. The library and the command line are unchanged.
- The agent gallery (`/gallery`) is rewritten (card SR4b): each of its eleven plans is written again from its one-paragraph brief (the briefs are unchanged) with the current language, by one model (Claude Opus 5.5), and passes `archlang validate --strict` after one `archlang finish`; the flat with a change request is written first, then edited in place, with `archlang impact` showing nothing it did not name moved. The page, now titled "Floor plans written by an AI agent", says how they were made. The home page's hero shows the new `studio` plan, and its file label and the `/gallery` description now say the source was completed with `arch finish`. No library or command-line behaviour changes.
- The skills no longer tell an agent to run `npx`: Anthropic's Claude plugin directory refused every version since 1.68.2 with the finding "Runs an npx or uvx package". The umbrella `archlang` skill and the four task skills now ask for the CLI installed globally (`npm i -g @chanmeng666/archlang`) and, without it, for the ArchLang MCP tools; `archlang-brief-to-plan` and `archlang-export` offer the 3D preview by the playground link alone, without the `npx -y @chanmeng666/archlang-3d` command 1.70.0 added to them. The Claude plugin's README installs the CLI and the local MCP server with `npm i -g`. `npm run check` now runs `scripts/check-no-npx-in-plugin.mjs`, which fails on an `npx` or `uvx` anywhere in `plugins/archlang/`. The plugins' copies of the skills are regenerated; the library and the command line are unchanged.

### Shipped alongside

- **`@chanmeng666/archlang-3d` 0.11.1** (`packages/archlang-3d/CHANGELOG.md`): a round room's floor and the floor of an arc-edged room along the same circle are cut at the same absolute angles, so they share every vertex and meet without overlap (`library-pavilion` raised four `W3D_FLOOR_OVERLAP`), and a `void … polygon` in a floor that is no rectangle is cut as one hole. Its core peer range stays `^1.61.0`.
- **`@chanmeng666/archlang-mcp` 0.2.56**, re-pinned to `^1.71.0`. Every tool's `annotations` now carries its `title` (the hosted server's `read_me` too; Claude's connector directory asked for it); its `server.json` description no longer claims DXF and PDF; its README shows `riverside-house` and its 3D preview; and its baked spec, grammar and capabilities gain this release's forms and codes. The tools, their input schemas and their count are unchanged.
- **VS Code extension 0.57.0** (`editors/vscode/CHANGELOG.md`): rebundles this core, so the Problems panel shows the new codes, and highlights `datum` and `ground`.
- **`@chanmeng666/arch-plan` 0.1.3**: its README's example loads `first-room`, and its SVG sanitiser counts the `<mask>` the compiler now writes under a floor or ground pattern among the compiler's own tags, so such a drawing takes the fast path again (0.1.2 still shows it, through the full parse). `@chanmeng666/archlang-font-cjk` is unchanged at 1.0.0.

## [1.70.0] - 2026-12-03

Nothing is breaking in the library API or the command line, and no plan that compiled before stops compiling. One new code, hence the minor: the lint warning `W_CORRIDOR_DRAWN_INSIDE` (the catalogue grows from 279 to 280 codes). No new statement or keyword, no new sheet-level statement, and `src/index.ts` is unchanged. `score --taste` (and `taste()`) reads two more criteria, R38 entrance room and R39 bedroom hierarchy, with the advice codes `A_NO_ENTRANCE_ROOM` and `A_BEDROOMS_EQUAL_SIZE` (`coverage.weight.total` 12 → 14). `finish` stands a kitchen's hob between two worktops, and the shipped kitchens now do. Fixes: `W_ROOM_OVERLAP` sees rooms with the same outline, `W_STAIR_NO_LANDING` reads outdoor ground as floor, `dims auto` no longer prints a phantom size for a facade turned slightly off the axis, and a browser bundle that imports the core no longer trips on the PNG and PDF backends' font lookup. Which outputs move, and on which plans, is in each entry below. `@chanmeng666/archlang-3d` 0.11.0 ships alongside: breaking for this 0.x package (the contact shadows and their exports are removed), with glass `glazed_sliding` doors and no seam lines across one floor finish.

### Fixed

- `W_ROOM_OVERLAP` reports two polygon rooms with the same outline, and a rectangle room that fills one arm of an L room: every corner and edge midpoint of each lay on the other's outline and no edge crossed, so the exact polygon test read them as apart, while two identical rectangles were reported (backlog SR.26). A run of edge longer than 1 mm (for an arc-edged room, longer than its curve's sagitta) that two shapes share with their insides on the same side of it now counts as overlap; two rooms either side of a shared wall, or meeting at a corner, still do not, and neither does an outline that doubles back along the other's edge (a spike, or a leg that snaps or evaluates to zero length), which reads as the outline the compiler accepts, nor a room refused as self-intersecting: a stretch they share with their insides on opposite sides vetoes it, even one under 1 mm (a spike drawn up the other's edge in short pieces). The same test decides `W_OUTDOOR_OVERLAPS_ROOM`, so an outdoor surface with the same outline as a room, rectangle or polygon, or one filling an arm of an L room, now raises it. Two shapes that each pass through the other's corners are still read as apart, and a sliver thinner than 1 mm along a shared edge reads as overlapping (SR.26a). `compile()`, `describe()`, `lint()`, `taste()` and `finish()` are byte-identical on every tracked plan.
- A browser bundle that imports the core no longer trips on the PNG and PDF backends' font lookup. Next.js `next dev --turbopack` failed every page whose client bundle reached the core with `Module not found: Can't resolve '../../assets/fonts/Roboto-Regular.ttf'`, and plain webpack 5 failed its build with `Can't resolve '../../assets/fonts'` after listing the 503 KiB font as an asset to bundle. Both read the lookup's `new URL(…, import.meta.url)` as an asset to bundle. The lookup now builds its URLs with the `URL` of the lazily imported `node:url`, which Turbopack (Next.js 15.5), webpack 5.113 and Vite 6.4 do not read: `next dev --turbopack`, `next build` and plain webpack now build with no resolve error and no font in their output, and Vite, which was never affected, still puts no font in its output. A Vite consumer still has to mark the optional backends (`clipper2-wasm`, `@resvg/resvg-js`) external, as before. Under Node the font is still found next to the built chunk (`dist/assets`) and in the repository source (`assets/fonts`). `compile()`, `describe()` and `lint()` are unchanged, and the playground's bundle code is the same (some chunk names re-hash).
- `dims auto` reads the overall size of a side that has no wall parallel to it from the walls as drawn, so a facade turned slightly off the axis no longer prints a phantom size (card RM9.37). Each wall segment facing that side is read on its own two drawn faces, clipped to the measured span, where its face line used to be extended past the wall's end: the card's repro (a 4 m square turned about 1°) printed 15500.32 and now prints 4272.48, a true 1° square printed 15528.87 and now 4271.67, and 0.1° printed 118613.06 and now 4206.99. Where a corner's mitre stands past the measured span, the clip trims its tip, so the figure can fall short of the drawn outline: the repro's drawn outline is 4273.47, and a 4 m square of 200 mm walls turned under 2° is up to 1.23 mm short (exact at 0° and from 2° up). A single wall leaning off an otherwise orthogonal plan is short by about half the wall's thickness times the lean's slope (2.5 mm at 100 mm in 4 m, 10 mm at 400 mm), which is the figure it printed before. How the walls are grouped into statements no longer changes the figure. Witness lines are drawn as before, so the page can still be several times the building: 16.5 m by 17 m for the repro's 4.3 m square, against 342 m by 343 m before. `describe()` and `lint()` are unchanged over the corpus; drafting-layer codes may change off it.
- `W_STAIR_NO_LANDING` reads `outdoor` ground as floor: an exterior stair whose foot lands on paving, or whose head lands on a balcony, no longer reports "there is no floor". Every surface but `water` counts, and where surfaces overlap the one drawn last decides, as for what a door opens onto. Ground has no walls, so it counts only as deep as it covers the middle half of the flight's width, measured on its shape: a 600 mm strip under a 1000 mm landing reports "the floor ends 600 mm past the bottom step", and a path narrower than that band, or ground that begins some way past the step, reports "there is no floor"; for ground the hint says to extend it or move the stair. Only a landing that stands on no room's floor reads the ground, so an interior stair is judged as before however much ground lies round the building. On a plan whose stair lands on such ground, the rules that share the landing see it too: `W_FURNITURE_ON_STAIR` reports furniture standing on it, `W_SWING_OVER_STAIR` a door leaf sweeping it, `finish` keeps furniture off it and `repair` moves furniture off it, and `describe(src, { facts: ["clearances"] })` gives that landing its measured `clear_mm` (with `by: null` when the ground covers it) instead of `0` with `by: { kind: "no-floor" }`. Found by the 2026-11 HABS probe (RM9.31). `compile()` is byte-identical on every plan; `describe()`, `lint()` and `finish()` are byte-identical on every shipped example.
- The 1.69.0 note on `ResolveCtx.evaluate` overstated which wrappers are honoured. A plugin that wraps a built-in element and replaces one of the context's two evaluator members is honoured only while the other is still the compiler's own; that covers a wrapper that replaced the old `eval` member with a function of its own, as before 1.69.0. It does not cover a wrapper that hands the old member the compiler's evaluator from another resolve: the built-in then evaluates with `evaluate`, where before 1.69.0 it used the old member (in the pinning test, a column sized by a `let` draws this plan's 300 where it drew the other plan's 600). Nor does it cover two wrappers that each replaced a different member: the built-in uses `evaluate`. The language reference now says a wrapper should replace both members with the same function. Nothing in the compiler changed; `compile()`, `describe()` and `lint()` are byte-identical on every plan.

### Added

- `score --taste` (and `taste()`) reads a fourteenth criterion, R39 bedroom hierarchy, in the geometry subscore, with the advice code `A_BEDROOMS_EQUAL_SIZE` (card RM9.21). In a home of two bedrooms or more it reads the largest bedroom, by net floor area, against the others: another bedroom of the same net floor area as `describe()` prints it, to 0.01 m², or a rectangle drawn alike (the same width and depth, either way round, the walls round them making the net areas differ), scores 0; a largest bedroom larger than every other scores 1. Its source is the nationally described space standard (2015), 10(e), read on gov.uk: one double bedroom must be at least 2.75 m wide and every other double at least 2.55 m. ArchLang's own reading is that the standard so recognises a principal bedroom, and that the plan should draw one bedroom larger than the rest. Only equality is judged: the standard gives no ratio, and its least areas (7.5 m² for a single bedroom, 11.5 m² for a double) need the bedspaces, which a plan does not say, so no size is used and the advice never names an area to make a bedroom. A home is read from the storey as the rooms reached from one another without going outside, so the houses of a terrace are judged apart. Not judged: a plan where a bedroom's home has no living, dining or kitchen room or has two kitchens (`home-unclear`, a new skip reason: a bedroom wing entered from outside or by its own stair, a bedroom with no door, two flats off a common corridor drawn inside the building), except a sleeping floor: a storey with no living, dining or kitchen room whose bedrooms are one home, that a stair or lift stops inside, on a plan with a day room on another storey and at most one kitchen on the other storeys, read as the bedrooms of the house below; a home with a room that is a bedroom and a day room at once (`uses bedroom living`) as large as its largest bedroom (`mixed-bedroom`, a new skip reason: that room may be the main bedroom); a plan whose bedrooms stand on more than one storey (`no-dwelling`, until dwellings are declared); a plan that reads as non-residential; and a plan where no home has two bedrooms. Bedrooms that are meant to match (a house share, two main bedrooms) say so with `keep equal width` and `keep equal depth` naming them, by one statement or a chain, and holding as drawn: that home is not judged (`kept-equal`, a new skip reason); a broken keep, of any grade, is not read. It is advice: `lint()` and `describe()` never read it, the drawing does not change, and `repair` and `finish` move no area for it. Every report gains the R39 entry and its weight (`coverage.weight.total` 13 → 14). Over `examples/**` it reports `A_BEDROOMS_EQUAL_SIZE` on two plans, `bungalow` (two bedrooms of 3000 × 4800) and `courtyard-house` (two of 5500 × 3000), and `validate --taste <profile>`'s `next` (and the MCP `validate` tool's, given `taste`) now names it on both, where it named `A_DOOR_OFF_CORNER`.
- `score --taste` (and `taste()`) reads a thirteenth criterion, R38 entrance room, in the circulation subscore, with the advice code `A_NO_ENTRANCE_ROOM` (card RM9.20). It reads the room the main entrance opens into, one door in: a living, dining or kitchen room with no entry, hall or circulation use scores 0, and a hall, foyer, entry or corridor (or any room that is not a day room) scores 1. Which doors it reads: (a) when `describe().access.mainEntrance` names a door on any storey (the door `preview --review` marks), that door alone, on the lowest storey that names one; (b) otherwise the entrance candidates, and the doors of a tie, on every storey whose access basis is not `upper-storey`, so a front door above a basement with no door out, or above a garage storey whose only door is a garage door, is the one read; (c) never a door onto the roof of a storey below that `buildingGround().notWayIn` rules out, nor a door onto an `outdoor balcony`; (d) when nothing is left, or a storey read in (b) is entered by a cased opening (a doorway with no leaf, which the choice never names), it is not judged (`no-main-entrance`). When more than one door is read (a tie, or candidates on two storeys), every one is, and doors that read differently are not judged. A room written `uses living entry` is a sitting room that is also the entrance room and passes, the message saying it "also serves as an entry": that is how a plan says the door opens into the living room on purpose. Any room with an entry, hall or circulation use passes whatever its size. Not judged: a plan that reads as non-residential, a plan with no living, dining or kitchen room and a studio whose one habitable room, counted over every storey, is the room entered (both `too-few-items`), and a landing room with no classified use (`no-uses`, a new skip reason beside `no-main-entrance`). The depth, one door in, is ArchLang's own choice: the source, Alexander's *A Pattern Language* pattern 130 (entrance room), read in the 1977 edition, gives no depth for the indoor part, and no foyer size is assumed for any country. It is advice: `lint()` and `describe()` never read it, and the drawing does not change. Every report gains the R38 entry and its weight (`coverage.weight.total` 12 → 13). Over `examples/**` it reports `A_NO_ENTRANCE_ROOM` on eight plans (`accessible`, `attached`, `garden-loft`, `laneway-house`, `sheet-notes`, `studio`, `terrace-row` and `themed`), each a front door straight into the living or living-kitchen room. Because these plans lint clean, `validate --taste <profile>`'s `next` (and the MCP `validate` tool's, given `taste`) now names `A_NO_ENTRANCE_ROOM` on `accessible`, `laneway-house` and `studio`, where it named nothing, and on `garden-loft`, `terrace-row` and `themed`, where it named `A_DOOR_OFF_CORNER`, `A_DAYLIGHT_LOW` and `A_SINGLE_ASPECT`.
- Lint warns `W_CORRIDOR_DRAWN_INSIDE` when the only way in reads as the balcony because a corridor, hall or entry with no door to the outside opens only into the dwelling (card RM9.6, coverage class CV16; plan-soundness PS2.42): most often the building's common corridor is drawn as a room inside the dwelling's exterior walls, or the dwelling's own entrance has no door out drawn. It reports when every door to the outside on the storey opens onto an `outdoor balcony`, no stair or lift arrives on it, and a room whose every use is entry, hall or circulation, whose label names no store, utility room or place of work ("Hall Cupboard" and "Entry Closet" are not read), that holds no stair, lift or escalator (the room `describe().verticals[].room` names) and has no door to the outside, opens only into one other room by a door with a hinged leaf. That door reads as an inside door: `describe().access.entrances` lists only the balcony door, the floor area counts the corridor, and the privacy rules cannot judge the plan (the lint coverage report says `balcony-only-entrance`). The warning is at that door, once per door; its hints say to draw the corridor outside the walls (for example as `outdoor paving`) with the front door on the exterior wall, or to draw the room's door to the outside, leading with the second for an entry or hall. It reports and does not re-read the room as the way in, so `describe()` and every other rule are unchanged, and so is the lint coverage report outside the plans it reports on. A plan that reads as non-residential is declared (`non-dwelling`), not judged. It is a validity-layer warning: it fails `validate --strict` and `lint --strict` where it appears, and caps a `taste()` score at 0.5. Over `examples/**` it reports nothing.

### Changed

- `archlang finish` stands a kitchen's hob between two worktops where the room allows: once a room's pieces are proposed, it lays them out again as sink, counter, stove, counter (then the fridge), each abutting the next, so a cook has a landing either side (the NKBA Kitchen Planning Guidelines, guideline 17: 12 in, 305 mm, on one side and 15 in, 381 mm, on the other). The same second pass moves a bathtub out of the WC access zone, 1100 mm deep in front of the pan and 350 mm either side of its centreline (Approved Document M vol 1, Diagram 2.5); a basin or a shower may stand in it. The second layout is kept only when it holds every piece the first holds and raises no code the first does not; otherwise the room is furnished exactly as before. The `W_ROOM_NO_FIXTURE` and `W_ROOM_MISSING_DEFINING` hints quote a kitchen's hob the same way, between two counters written `against <room>.<edge> offset …`, and keep a quoted piece out of a WC's access zone; where neither fits they quote the set they quoted before. Over the repository's plans, `compile()`, `describe()` and `lint()` are byte-identical except those two codes' hint text; `finish` output moves on 14 test plans, none under `examples/`, and in each room keeps every piece it placed before.
- The shipped kitchens give every hob a worktop to land a pan on either side (card RM9.6, coverage class CV11; NKBA Kitchen Planning Guidelines, guideline 17: 12 in, 305 mm, on one side and 15 in, 381 mm, on the other). In 17 `examples/*.arch` plans (20 hobs: `terrace-row`'s four units share one), the `docs/overview.md` copy of `laneway-house` and two docs-site fences (`floor-plan-with-a-coding-agent`, `vs-mermaid`) the stove stood beside a sink, a fridge, an oven or bare floor on at least one side; in four more (`courtyard-house`, `furnished-flat`, `imports`, `practice-office`) it stood at the end of its run against a wall. Each now stands between two counters, by a counter added or moved beside it, or the stove moved along its run; the playground's "Flat with one thing to fix" sample gets the same edit and keeps its one finding. Every landing is at least 381 mm except three of 305 to 380 mm (`tiny-house` 350, whose 2.5 m galley also holds a sink, now a 600 mm single bowl, and a slimline fridge; `courtyard-house` and `furnished-flat` 350, beside a wall or a window). No room, wall or opening moved. In each plan `lint()` is unchanged apart from the byte spans after the inserted lines, `compile().diagnostics` likewise, `describe()` differs only in the furniture it lists and the furniture counts, and the drawing only in the kitchen run. The README and `docs/overview.md` playground links and the committed example SVGs are regenerated.
- The `archlang-brief-to-plan` and `archlang-edit-plan` skills end with one taste review once the plan is clean, as the umbrella `archlang` skill already did: `archlang score plan.arch --taste generic --json` and `archlang preview plan.arch --review` (`plan.review.png`), run once each. The final report lists the score with the weight it judged, each `A_*` advice code and the review sheet, and says the advice is not an error: the agent does not iterate on it, and the user decides. In `archlang-edit-plan` the review also runs on a plan whose strict check fails only on warnings it carried before the edit, and the agent does not fix those just to make the check clean. Both skills note that `archlang explain` does not know `A_*` codes.
- The `archlang-brief-to-plan` and `archlang-export` skills end their report with the way to the 3D preview: the playground link (`archlang link plan.arch`, or the MCP `link` tool) opens the plan where the user switches to **3D** and can download a GLB, and from a shell with Node 20+ `npx -y @chanmeng666/archlang-3d view … --replay` or `build …` writes it with the separate `@chanmeng666/archlang-3d` package, which the core does not depend on. The skills call it a preview of the plan, not a design or construction file. `packages/archlang-3d/test/docs-site.test.ts` holds each such command to the package's own command table, required flags included. The OpenAI plugin ZIP (`npm run build:openai-plugin`) pins that command to the 3D package's version, as it pins the core CLI's.
- The `archlang-brief-to-plan` skill checks a brief for a home against a short list before it writes the plan: an entrance with somewhere for coats, a wardrobe in each bedroom, a place for laundry, storage, and the number of bathrooms. For each item the brief does not mention, the agent writes down the assumption it takes (draw it or not, and why) or asks the user; when it cannot ask, it draws per the assumption, and the final report lists every such assumption. The skill gives no sizes for these items, an assumption never changes a number the brief states, and nothing in the compiler checks the list (no new diagnostic). The plugins' copies of the skill are regenerated.

### Shipped alongside

- **`@chanmeng666/archlang-3d` 0.11.0** (`packages/archlang-3d/CHANGELOG.md`): the replay no longer draws contact shadows, and the exports `contactShadows`, `contactFade`, `CONTACT_SHADOW`, `contactBandMm`, the types `ContactShadows`, `ShadowClass` and `ShadowLayer`, and the replay payload's shadow fields are removed with them (breaking for this 0.x package, hence the minor); a `door glazed_sliding` is built in glass in a frame, as the plan draws it, where it was an opaque panel; and the 3D preview no longer draws a line across the floor where two rooms of one finish meet with no wall between them. Its core peer range stays `^1.61.0`.
- **`@chanmeng666/archlang-mcp` 0.2.55**, re-pinned to `^1.70.0`. Its baked spec gains the `north` line's bearing in degrees, and its README no longer mentions contact shadows; the tools, their descriptions and their count are unchanged.
- **VS Code extension 0.56.4** (`editors/vscode/CHANGELOG.md`): rebundles this core.
- `@chanmeng666/arch-plan` is unchanged at 0.1.2 (the `<arch-plan>` element served from archlang.uk loads this core) and `@chanmeng666/archlang-font-cjk` at 1.0.0.

## [1.69.0] - 2026-11-28

Nothing is breaking in the command line, and no plan that compiled before stops compiling. No new statement, keyword or code: the catalogue stays at 279 codes and `src/index.ts` is unchanged. **New API:** `ResolveCtx.evaluate`, the plugin context's expression evaluator under a name code scanners do not flag; `ResolveCtx.eval` is deprecated and kept. Code that builds a `ResolveCtx` itself, rather than using the one `resolve` is handed, must now provide `evaluate` (below). `compile()`, `describe()` and `lint()` are byte-identical on every plan. `@chanmeng666/archlang-3d` 0.10.0 ships alongside: `playwright-core` is now an optional peer, so a plain install no longer brings a browser driver.

### Added

- `ResolveCtx.evaluate(e)`, the expression evaluator a plugin element's `resolve` calls (`compile(src, { plugins })`). It is the function `ResolveCtx.eval` has always been, under a name that code scanners do not read as a call to JavaScript's global `eval`: the HOL plugin scanner zeroed its "No eval or Function constructor" check on the old member's call sites, and other package scanners flag the same text. It is a new required member: code that builds a `ResolveCtx` itself (rather than using the one `resolve` is handed) must now provide `evaluate`, or spread an existing context. A plugin that wraps a built-in element and hands it a context of its own may replace either member: the built-ins evaluate with the one the wrapper replaced (the one that is not the compiler's own), so a wrapper that replaced the old member is honoured as before, and a context that has only the old member still compiles. The repository's tests no longer build functions from strings either: the ones that run generated or extracted code load it as a real ES module from a scratch file, and `test/no-dynamic-code.test.ts` fails on either pattern in any tracked code file. `compile()`, `describe()` and `lint()` are byte-identical on every plan.

### Deprecated

- `ResolveCtx.eval`: use `ResolveCtx.evaluate`, which is the same function on every context the compiler builds. The member is unchanged (a method with the same signature), so a plugin that calls it keeps working and type-checking; the public surface is append-only, so it is removed only in a major version.

### Changed

- The docs site (archlang.uk) and the playground (playground.archlang.uk), already deployed from `main`; no npm package carries them. Both sites share one set of motion tokens (enter, exit and press timings, all zero under reduced motion), and the playground's Share, More and gallery menus close the way they open. The playground shows one notice at a time (with "Show in source" on a broken plan's notice), offers Undo after a gallery pick replaces the visitor's own plan and after a saved plan is deleted or restored, opens Embed as a modal dialog, seeds Intent's starter brief with the plan on screen's own facts, and names the next step when a copy fails. The docs site's live examples keep their last good drawing, dimmed, with a one-line error under it, so a typo no longer changes the widget's height, and "Open in Playground" is a real link. Accessibility fixes from an audit: the sidebar's group headings are buttons only where the group collapses (Enter and Space, `aria-expanded`), the search button's accessible name includes its visible shortcut, wide reference tables scroll inside their own box below 768 px instead of scrolling the page, and the playground header's controls may wrap on a screen at most 380 px wide and under 500 px tall, where "Make your own" was clipped.

### Shipped alongside

- **`@chanmeng666/archlang-3d` 0.10.0** (`packages/archlang-3d/CHANGELOG.md`): `playwright-core` is an optional peer dependency (`>=1.40.0`), no longer a dependency (breaking for this 0.x package, hence the minor). Without it, `renderReplay` rejects and `archlang3d view --video` exits 1 with the install command, `archlang3d view --replay` still writes the HTML without measured key frames, and `archlang3d doctor` names it. Its core peer range stays `^1.61.0`.
- **`@chanmeng666/archlang-mcp` 0.2.54**, re-pinned to `^1.69.0`. Its baked spec, `llms-full.txt`, GBNF, schemas and capabilities resource are unchanged, and so are the tools, their descriptions and their count.
- **VS Code extension 0.56.3** (`editors/vscode/CHANGELOG.md`): rebundles this core.
- `@chanmeng666/arch-plan` is unchanged at 0.1.2 (the `<arch-plan>` element served from archlang.uk loads this core) and `@chanmeng666/archlang-font-cjk` at 1.0.0.

## [1.68.2] - 2026-11-23

Nothing is breaking in the library API or the command line, and no plan that compiled before stops compiling. No new statement, keyword, code or public field: the catalogue stays at 279 codes and `src/index.ts` is unchanged. Two fixes (card ARC2c). `dims auto` on a plan whose arc-edged room bulges past a side that one of its straight edges runs along (a bay) reads that side at the room's written vertices: only such a plan's drawing moves (the overall chain's figure and ends, and under `dims auto all` the end span and total of an openings chain along that axis); over the corpus that is ArchCanvas's Bay Bungalow arc fixture, whose vertical overall reads `12250` instead of `12858.81`. A lint message on a multi-storey plan no longer names its storey twice for a stair or a piece in an unlabelled room (`W_STAIR_NO_VOID`, `W_STAIR_HEAD_VOID`, `W_FURNITURE_ON_VOID` and the other stair messages below). Plans without an arc-edged room draw byte-identically; `describe()` does not move on any plan.

### Fixed

- `dims auto` no longer ends a chain at an arc that bulges past a straight facade of its room (card ARC2c). Since 1.68.0 a room's extent reached its arc's bulge, so on a facade whose straight edges the bulge stands proud of (a bay) the side found no straight wall face at the extent's edge, and the chains there ran from the room's arc apex, a room line: on ArchCanvas's Bay Bungalow written with an arc living room the vertical overall read `12858.81` where the same plan with a rectangular living room reads `12250`. The chains now read an arc-edged room's extent one side at a time. A side that one of the room's straight edges runs along ends at the room's outermost written vertex there, so the chain reaches that facade's outer face whether or not a wall stands on the arc, and the bulge is dimensioned by its `R` leader; on the Bay Bungalow every chain reads as on the rectangular plan. Every other side ends at the room's true extent, bulge included, as before: an apse's round end, a stadium's two ends, a half disc's curved side, and both sides of an axis whose written vertices all lie on one line (a half disc on its diameter, a lens), so those plans draw as in 1.68.1. Only a plan with such a bay in a room ring and `dims auto` moves, in its drawing (SVG, PDF, PNG and DXF): the overall's figure and the ends of its line, and under `dims auto all` the end span of an openings chain along that axis and its total (a window on the east facade of a 6000 × 4000 room with an R1500 bay on its north side: the end span from `781.97` to `500`, the total from `4481.97` to `4200`). `describe()` and `lint()` do not move. Over the corpus the one such plan is that Bay Bungalow; every other plan is byte-identical in SVG, `compile().diagnostics`, `describe()` and `lint()`.
- A lint message on a multi-storey plan no longer names its storey twice when what it reports stands in an unlabelled room ("the stair in the hall on level 1 on level 1", "stands on a void in the hall on level 2 on level 2"): the room's own phrase already says the storey. A labelled room ("in "Landing" on level 2") and a place in no room ("in the middle of the plan on level 2") are unchanged. It reached every stair message that names the stair, `W_STAIR_NO_VOID`, `W_STAIR_HEAD_VOID`, `W_STAIR_TOO_STEEP`, `W_STAIR_NO_LANDING`, `W_STAIR_SIDE_ENTRY`, `W_STAIR_RISER_TOO_HIGH`, `W_SWING_OVER_STAIR` and `W_FURNITURE_ON_STAIR`, and `W_FURNITURE_ON_VOID`. Over the corpus only two plans' `lint()` text moves: the first-contact audit's `5-townhouse` (`W_STAIR_NO_VOID`, and `W_STAIR_SIDE_ENTRY` under the accessibility profile) and the reproduction in `docs/plans/product-roadmap/design/rm9.0-coverage-classes.md` (`W_STAIR_TOO_STEEP`, `W_STAIR_NO_LANDING`, `W_STAIR_NO_VOID`).

### Shipped alongside

- **`@chanmeng666/archlang-mcp` 0.2.53**, re-pinned to `^1.68.2`. Its baked spec, `llms-full.txt`, GBNF, schemas and capabilities resource are unchanged, and so are the tools, their descriptions and their count.
- **VS Code extension 0.56.2** (`editors/vscode/CHANGELOG.md`): rebundles this core.
- `@chanmeng666/archlang-3d` is unchanged at 0.9.2 (its core peer range stays `^1.61.0`), `@chanmeng666/arch-plan` at 0.1.2 (the `<arch-plan>` element served from archlang.uk loads this core) and `@chanmeng666/archlang-font-cjk` at 1.0.0.

## [1.68.1] - 2026-11-23

Nothing is breaking in the library API or the command line, and no plan that compiled before stops compiling. No new statement, keyword, code or public field: the catalogue stays at 279 codes and `src/index.ts` is unchanged. One behaviour fix (card ARC1b, ruling RM-D89): a door on a curved (`arc`) wall is now measured where it is drawn, so only plans with a door, window or opening on an arc move, and only in what measures them (`lint()`, `describe --facts symmetry`, `describe()`'s measured `clear` depth of a piece whose `clear` zone meets such a door's swing, `repair()`, `finish()` and the 3D preview). The drawing does not move on any plan: SVG, PNG, PDF, DXF, ASCII and every label, tag, leader, thickness figure and north arrow are unchanged. Over the shipped examples, `describe()` without facts and `lint()` do not move; `describe --facts symmetry` reports `full.exact: false` for `hillside-villa` and `library`; the 3D scene moves on `aquarium`, `hexagon-pavilion`, `hillside-villa` and `library`. The `E_DOOR_KIND_CURVED` hint and cause are reworded.

### Fixed

- A door on a curved (`arc`) wall is now measured where it is drawn (card ARC1b, ruling RM-D89). Since 1.68.0 its leaf was drawn hung on a jamb of the curved opening, while the swing that `lint`, `describe --facts symmetry`, `repair()` and the 3D preview read (`doorSwing`/`doorLeaves`) was still built along the tangent at the doorway, up to 62.5 mm off the drawn leaf at the hinge and 65.1 mm at the tip (`aquarium`'s double door on its R8000 drum). Now both are one construction, and the symmetry fact and the 3D preview read a window's and a cased opening's jambs on the curve too. The drawing does not change: SVG, PNG, PDF, DXF and ASCII are byte-identical on every plan, and no label, tag, leader, thickness figure or north arrow moves (they still avoid the tangent footprint; card ARC1c). On the shipped plans: `describe --facts symmetry` reports `full.exact: false` instead of `true` for `hillside-villa` and `library` (a jamb now at the cut's angle is off the half-millimetre lattice). On another plan with an opening on a curve the fact's `centre` can move too, because it is measured from the corrected points: two mirrored casement windows on an R1300 drum report it at (1300, 1300), the drum's own centre, where it read (1300, 1264.0449). The group, the axis, the elements and every `hand` never move; the 3D scene's jambs move on `aquarium`, `hexagon-pavilion`, `hillside-villa` and `library`, and its door leaves on `aquarium` (the GLB of `aquarium` changes; no committed 3D asset does). `describe()` without facts and `lint()` are unchanged on every shipped plan; on another plan with a door on a curve, `W_SWING_OBSTRUCTED` can appear or go away with the piece the drawn leaf does or does not meet, a label standing over the drawn swing can add `W_ANNOTATION_OVERLAP`, a swing message quotes the leaf as drawn, as wide as the chord between the jambs ("the swing needs 1582 mm of clear radius" for a `width 1700` door on an R1300 drum), and `repair()` can move a piece by a different amount or not at all; a piece's measured `clear` depth in `describe()` and its `W_FURN_CLEAR_FRONT`/`W_FURN_CLEAR_SIDES` figure can move too. The `E_DOOR_KIND_CURVED` hint and cause now say the swing is measured where it is drawn.

### Shipped alongside

- **`@chanmeng666/archlang-mcp` 0.2.52**, re-pinned to `^1.68.1`. Its baked spec, `llms-full.txt`, GBNF, schemas and capabilities resource are unchanged, and so are the tools, their descriptions and their count.
- **`@chanmeng666/archlang-3d` 0.9.2** (`packages/archlang-3d/CHANGELOG.md`): an opening on an `arc` wall takes its jambs, and a door its leaves, from the two ends of the joinery's cut, and a window's sill face is probed from the opening's centre. Its core peer range stays `^1.61.0`. With core 1.68.1 use 0.9.2: 0.9.1 can put a window's sill on the wrong face where the jambs' chord stands more than a wall thickness off the curve.
- **VS Code extension 0.56.1** (`editors/vscode/CHANGELOG.md`): rebundles this core.
- `@chanmeng666/arch-plan` is unchanged at 0.1.2 (the `<arch-plan>` element served from archlang.uk loads this core) and `@chanmeng666/archlang-font-cjk` at 1.0.0.

## [1.68.0] - 2026-11-23

Nothing is breaking in the library API or the command line, and no plan that compiled before stops compiling. The language gains one form: a `room polygon` ring can have curved edges, with the wall's `arc (x,y) radius <mm> [cw|ccw] [major]` clause (ARC2, ruling RM-D88), which was a parse error. The catalogue goes from 277 to 279 codes: `E_ROOM_ARC_RADIUS` (with a machine-applicable fix to the minimum radius) and `E_ROOM_ARC_SAG`. A plan that linted clean can gain `W_FLOOR_UNASSIGNED` where it leaves floor a person could stand in that no room covers, and then fails `validate --strict` and `lint --strict` (ARC3); over the corpus no plan gains it. **New API:** `RRoom.edges`, the exact boundary of an arc-edged ring; `describe()`'s `floor_arcs` on such a room, typed `FloorArcSummary`; Plan JSON rooms' optional `arcs`; the lint ruleset number `minStandableMm` (default 600) and the lint coverage reason `enclosure-pieces`; the AST's optional `RoomNode.arcs`; and an optional `ElementDef` hook, `annotationFootprint` (ARC-W1). Behaviours that move output on plans that compiled before: a door, window or opening on an arc wall is drawn on the curve (ARC-W1); over the shipped examples `aquarium`, `hexagon-pavilion`, `hillside-villa` and `library` move, only that opening's ink, and `E_DOOR_KIND_CURVED`'s hint changes. The hosted MCP server and the playground now count catalogued diagnostic codes and a closed list of page events, with no plan content, and the playground offers to send a plan with an error or a warning to improve ArchLang, only on the user's confirmation (FW1, FW4, FW5; rulings RM-D86, RM-D87); `compile()`, `describe()` and `lint()` are unchanged by it.

### Added

- A `room polygon` ring can have curved edges (card ARC2, ruling RM-D88): the wall's `arc (x,y) radius <mm> [cw|ccw] [major]` clause, written on the vertex the curved edge arrives at, so a room follows a bay, an apse or a bowed facade instead of stopping at the chord (`room id=living polygon (0,0) (2400,0) arc (5400,0) radius 1900 cw (5800,0) (5800,6800) (0,6800)`). A ring ending `arc (x0,y0) …` back on its first vertex curves its closing edge; a ring with an arc needs only two vertices. It was a parse error ("not supported inside a `room polygon` ring"). The area is exact, the vertices' shoelace plus each arc's circular segment in closed form: on ArchCanvas's Bay Bungalow written this way the living room is 40.98 m² (39.44 m² without its bay), and `W_FLOOR_UNASSIGNED` no longer reports the bay. The floor is drawn with true arcs (a `path`, in every backend), the room's extent reaches the bulge, and `describe()` gains `floor_arcs` on such a room (`from`, `to`, `center`, `r`, `sweep` in radians; `floor_polygon` stays the written vertices). Plan JSON rooms gain an optional `arcs` beside `polygon` (the written vertices): one entry per edge, from a vertex to the next and the last back to the first, each a wall point's `arc` (`radius`, `dir`, `major`) or `null` where straight; it round-trips, and `polygon` takes two vertices when `arcs` holds an arc. `arch fmt` keeps the clause. `dims auto` ticks only the written vertices and adds one `R<r>` leader per distinct centre and radius, shared with the walls'. The net area, the label pin and `W_ROOM_NOT_ENCLOSED` read the true curve (an arc edge backed by a concentric arc wall is walled); `W_BOUNDARY_NO_WALL` does not judge a curve two rooms share, as it does not judge a `room circle`'s. Grids, adjacency, containment and the room-overlap check read the curve as chords at the absolute angles k · 7.5° about its centre (a `room circle`'s), so two rooms either side of one curve share its vertices and neither overlaps the other; a room whose arc shares a circle room's curve shares its vertices too. The 3D preview lays the floor finish to the curve at its chord tolerance. Two new errors, each keeping the edge straight: `E_ROOM_ARC_RADIUS`, a radius under half the chord, with the wall's machine-applicable fix to the minimum; and `E_ROOM_ARC_SAG`, an arc whose chords would stand more than 100 mm (the room containment slack) off the curve: past radius 46,705 mm for an arc of 7.5° or more. An arc-edged room refuses what a slanted polygon refuses (datums, relational placement against it, anchors, `walls from rooms`, `between`), and the refusals of relational placement, anchors and `walls from rooms` name "an arc edge". An intent's `roomDimensions` refuses an arc-edged room as it refuses a slanted one (no single width). The catalogue goes up by these two codes. Plans without an arc in a room ring do not move: over the corpus (695 sources), SVG, diagnostics, DXF, ASCII, `describe()`, `lint()` under every profile, Plan JSON, steps and the 3D scene are byte-identical (`test/room-arc-edges.test.ts` pins the law over `examples/` and `test/fixtures/`).
- Telemetry for the diagnostics flywheel, with no content collected (cards FW1, FW4, FW5; rulings RM-D86, RM-D87). The hosted MCP Worker writes one more Analytics Engine point after each `compile`, `describe`, `lint` or `validate` call: `["result", tool, ok|error|refused, codes]`, the codes being the catalogued ones of its result, deduped, sorted, at most 20, `;`-joined (never a message, span, label or id); the reply is byte for byte what it was. The playground counts a closed list of page events through its Worker's new `POST /api/event` (≤ 1 KiB, a larger body is a 413; a body that is not exactly one listed event is a 400; no refusal writes anything) into a new dataset, `archlang_playground`: a compile (its outcome and codes, sent only after 2 s without a newer one and at most once per outcome and codes in 10 s), an export by format, opening the 3D view, a link made (short, full or embed), and an applied fix (its code). It sends with `navigator.sendBeacon` only, nothing under Global Privacy Control, Do Not Track or an automated browser (and the Worker drops any event that arrives with `Sec-GPC: 1` or `DNT: 1`), and `embed.html` sends nothing. The editor's diagnostics list offers "Send this plan to improve ArchLang" when it shows an error or a warning (not for a plan that does not parse, which the short-link store refuses): a dialog says what is sent and why, and only its confirmation stores the plan as a short link, as Copy short link does, sending `{ z, contribute: true }` to `POST /api/share`; the Worker then writes one `contribute` point itself, with the id it minted and the catalogued codes of the compile it ran on the stored plan, whatever privacy signal the request carries (the user asked for it in the dialog). The page sends no event for it, and `POST /api/event` takes no id. The privacy page says all of this. `compile()`, `describe()` and `lint()` are unchanged.

### Fixed

- `W_FLOOR_UNASSIGNED` now reports floor a person could stand in that no room covers, whatever share of the face the rooms cover (card ARC3). It needed the rooms to cover less than `minFaceCoverRatio` (95 %) of a walled face, so a bay a rectangular room leaves beyond its straight edge, a small share of a big face, was never reported: on ArchCanvas's Bay Bungalow the living room's 1.13 m² bay, 97 % of the face covered, said nothing. A face is now also reported when one connected piece of its empty floor holds a circle `minStandableMm` across (a new ruleset number, default 600, a convention for a standing person's footprint) and at least `minUnassignedM2` (0.5 m²) of floor on its own. The pieces are read from the boundary the cover measurement already walks (outer loops less the rooms standing free inside them), and the circle test is an exact erosion over straight edges and true arcs, with no tessellation, sampling or bounding box. It is a circle rather than a 600 × 600 mm square so the answer does not change when the plan is turned, and because the Bay Bungalow's bay, 608.8 mm deep, holds a 608.8 mm circle but no square wider than about 585 mm. A strip narrower than the circle (rooms drawn a little short of their walls) is still never reported, and two small pieces are not added together, even where they touch at a corner: the pieces are traced one region at a time, so the answer does not depend on the order the rooms are written in or on a turn or mirror of the plan. A plan that linted clean can therefore gain this warning where it leaves such floor in no room, and then fail `validate --strict` and `lint --strict`. `minStandableMm` must be above 0: zero or less is refused with `E_RULESET_VALUE` like any other bad ruleset value, and the message prints the diameter as set (`608.5`: two decimals, never a whole millimetre). The message gives the piece's area, the rooms beside it and a curved wall along it ("1.13 m² of walled floor next to "Living", along a curved wall, is in no room, in one piece a person could stand in (it holds a circle 600 mm across): …"). The share's report is unchanged. The work is counted against `MAX_EVAL_STEPS` per storey before it runs; a face it cannot afford is judged by its share alone, and the coverage report files an `enclosure-budget` skip (cap `point-tests`). A face whose empty floor does not split cleanly into regions (room edges a micron off coincident on a plan drawn at an angle) is also judged by its share alone, under a new coverage reason, `enclosure-pieces`. Over the corpus (every tracked `.arch` file and every `arch` fence in `docs/`, README and spec, 1,116 plans) nothing moves: three faces reach the new test (`hillside-villa`'s living bay and the `living-bay-no-window` defect-corpus pair), and their bays hold circles of only about 422 and 380 mm.
- A window on a curved (`arc`) wall is drawn on the curve (card ARC-W1). It was drawn as straight lines along the tangent at its centre, so its jambs stood off the wall by about `w²/8R` (170 mm for a 1600 mm window on a 1900 mm bay, more than half a 250 mm wall) and it poked out of the curved faces. Now its two wall-face lines, its glazing and a sliding window's arrow are arcs about the wall's centre, its sill (horns included) follows the arc, its jambs are radial and stand on the joinery's own cut, and its cover is the cut's annular sector; a line over 120° is drawn in pieces, and `drawCost` counts them. A hinged or `double` door on a curve is now DRAWN with each leaf hung on a jamb of the cut, on the wall's centreline, closing along the chord between them (the leaf stays straight, as wide as that chord); its swing as `lint()`, `describe --facts symmetry`, `repair()` and the 3D preview measure it is still taken from the tangent at the doorway, so on a curve the drawn leaf stands off the measured one by the tangent's offset (over the shipped plans at most 62.5 mm at the hinge, `aquarium`'s double door on its 8 m drum). A door's and a cased opening's (invisible) cover is the cut's sector too, so the DXF draws the doorway with arcs, and the ASCII preview carves along the curve. The `E_DOOR_KIND_CURVED` hint now says the leaf is drawn on a jamb of the curved opening and its swing measured from the tangent. Every backend draws the new arcs (SVG, PDF, PNG, DXF `ARC` entities). Straight walls draw exactly as before, the straight runs of a curved wall included. Only plans with a door, window or opening on an arc move, and only that opening's own ink: their SVG, PDF, PNG, DXF and ASCII (over the shipped examples, `aquarium`, `hexagon-pavilion`, `hillside-villa` and `library`); no room label, opening tag, leader, dimension or north arrow moves on any plan. `describe()`, `lint()` and `compile().diagnostics` do not move over the corpus, except the `E_DOOR_KIND_CURVED` hint.

### Shipped alongside

- **`@chanmeng666/archlang-mcp` 0.2.51**, re-pinned to `^1.68.0`: its baked spec, `llms-full.txt` and Plan JSON schema follow this core (the `room polygon` line names the `arc` vertex, `floor_arcs` and `E_ROOM_ARC_RADIUS`; the two new codes are listed; a room's `arcs`), and its capabilities resource lists `E_ROOM_ARC_RADIUS` among the codes `fix` applies by default. The tools, their descriptions and their count are unchanged. The hosted server's `read_me` now says it also counts a `compile`, `describe`, `lint` or `validate` call's outcome and catalogued codes; it deploys with `main`.
- **`@chanmeng666/archlang-3d` 0.9.1** (`packages/archlang-3d/CHANGELOG.md`): an arc-edged room's floor is laid to the curve at the chord tolerance. Its core peer range stays `^1.61.0`.
- **VS Code extension 0.56.0** (`editors/vscode/CHANGELOG.md`): rebundles this core.
- `@chanmeng666/arch-plan` is unchanged at 0.1.2 (the `<arch-plan>` element served from archlang.uk loads this core) and `@chanmeng666/archlang-font-cjk` at 1.0.0.

## [1.67.0] - 2026-11-22

Nothing is breaking in the language, the command line or the library API. Four new warnings can appear on a plan that was clean before, and each fails `validate --strict` where it appears: `W_AREA_AS_LENGTH` from `compile()` (AF10), and the validity-layer lint warnings `W_SEAT_FACING_WALL` (CV08), `W_STAIR_NO_VOID` (CV14) and `W_TABLE_NO_SEAT` (CV13), which also fail `lint --strict` and cap a `taste()` score at 0.5. The catalogue goes from 273 to 277 codes, each new one with a corrected example (`fixed`). `score --taste` reads a twelfth criterion, R20 wet stacking, with the advice code `A_WET_UNSTACKED` (RM1.2b). The MCP `fix` tool with `unsafe:true` now takes the alternative `archlang fix --unsafe` takes (SR.17). `repair()` now turns a straight seat it pushed with its front onto a wall half a turn, logged as its own change ("turned so its back is on wall …"; RM-D80). Behaviours that move output on plans that compiled before: the SVG of every plan with a wrapped room name moves by the separator that keeps its space (SR.15, no glyph moves); some led room labels redraw, and on some plans `W_ANNOTATION_OVERLAP` can newly appear where a label that used to be led stays put (E.18). Over `examples/**` none of the new warnings reports under the default ruleset or the `accessibility-advisory`, `cn-residential-advisory`, `uk-residential-advisory` and `us-residential-advisory` profiles, because the examples that drew such a table, sofa or stair were changed first (listed below). Under `--profile residential-basic`, which judges every plan as a home, `W_TABLE_NO_SEAT` reports on four non-residential examples (`aquarium` 3, `library` 14, `museum` 2, `practice-office` 1), so `lint --profile residential-basic --strict` and `validate --profile residential-basic --strict` now fail there. **New API:** an optional `ResolveCtx` member, `squaredName` (AF10), which the resolver supplies. No new statement, and Plan JSON keeps its shape. Over the agent gallery (`docs/gallery`, plans shown as their agents delivered them), `lint()` now reports `W_TABLE_NO_SEAT` on six plans (`bungalow`, `family-house`, `family-of-four`, `one-bed`, `revision`, `two-storey`), `W_SEAT_FACING_WALL` on `l-shape` and `W_STAIR_NO_VOID` on `two-storey`. The playground loads less JavaScript (cards 3.19 and 3.19b). At this release, a first use loads 413,346 B gzip, the compiler path 313,753 B and the embed page 301,098 B. On `main` before card 3.19 (44c16e12) they were 467,832 B, 332,355 B and 318,546 B.

### Added

- `score --taste` (and `taste()`) reads a twelfth criterion, R20 wet stacking, in the zoning subscore, with the advice code `A_WET_UNSTACKED` (card RM1.2b item 2). On a plan of two or more storeys that hold a bath or a WC, it scores the share of those rooms whose floor overlaps, in plan, one on the nearest storey above or below that holds one. A utility room is not read: the source speaks of sanitary facilities. The overlap is decided exactly on the 0.001 mm lattice, from the floors' shapes (a polygon's ring, a circle's 48-gon, a rectangle's corners; a repeated vertex, such as the closing point of an explicitly closed ring, counts once), never their bounding boxes. Floors that touch, or do not meet, are never stacked; two rectangles are stacked exactly when they overlap by more than 1 mm across on both axes (the margin `W_ROOM_OVERLAP` uses); a floor reaching more than 1 mm across into a polygon's floor is stacked (a bath flush with an arm of an L-shaped WC below, or 1.1 mm into one) and one reaching 1 mm or less is not. Only an overlap of 1 mm or less across at an inside corner of a polygon can read either way: the polygon is cut into convex pieces to be compared, and there the result depends on the cut, which a mirror or a turn of the plan can change (where the ring starts does not). Several on a storey are each judged. A plan of one storey, or with baths and WCs on one storey only, is not judged (`too-few-items`). The source is the Scottish Government's *Conversion of traditional buildings: guidance*, 3.12.4 (sanitary facilities stacked one above the other in multi-storey projects, where possible). It is advice: rooms that do not stack are legal, and `lint()` and `describe()` never read it. Every report gains the R20 entry and its weight (`coverage.weight.total` 11 → 12). Over `examples/**` it judges `garden-house` and `townhouse` (1, every bath and WC stacked) and `hillside-villa` (0 of 4: `A_WET_UNSTACKED`, its total 0.926 → 0.826 under `generic`). Because `hillside-villa` lints clean, its lowest taste score is now R20's, so `validate --taste <profile>`'s `next` (and the MCP `validate` tool's, given `taste`) names `A_WET_UNSTACKED` there, where it named R16's `A_DOOR_OFF_CORNER` before. `docs/edit-one-room.md` shows how to make a stack a checked statement with `keep stacked`. The same change lets R16 judge a rectilinear polygon room written with a repeated vertex (its closing point, say), which it skipped before as not rectangular, so such a plan can gain `A_DOOR_OFF_CORNER` (backlog SR.25).

- `compile()` warns `W_AREA_AS_LENGTH` when a length is a name times itself (card AF10, step 2's first slice, ruling RM-D81): with `let W = 4m` and `let A = W*W`, `size A x 3000` drew a room 16,000,000 mm long, 48,000 m², without a word. A room `size` side, a wall point, a wall or `walls from rooms` thickness, and a door, window or opening `width` are read; the warning fires when the expression is `W*W` or a name bound to one (a `let`, a parameter, a name bound to that name), points at the name as written, and says the value it was drawn as. It reads no size threshold, so the square is the whole signal: it fires however small the value (but not on a square drawn as 0), and is quiet once any further arithmetic makes a new value (`A / W`, `sqrt(W*W + D*D)`, `W*D`), and wherever the name the square was made under reads another value where the length is read, so it never names the wrong binding (a function's parameter, as in `let sq(x) = x*x` then `sq(W)`; a component parameter, root `let` or nested `let` that shadows the name; a reassignment after the square). One known gap: inside an imported component, a square its body binds from the module's name (`let A = W*W`, `W` the module's) is not reported, while `size W*W` written there is. Like every warning, it fails `validate --strict` on such a plan. The drawing is unchanged, no step count moves (the mark rides on the value the product makes anyway), and units are never converted. Over `examples/**` it reports nothing.
- Lint warns `W_SEAT_FACING_WALL` when a sofa, L-sofa, loveseat or armchair (`sofa`, `couch`, `sofa_l`, `corner_sofa`, `loveseat`, `sofa_2`, `armchair`) has its front against a wall, with no floor between, so nobody can sit on it (card RM9.6, coverage class CV08). The front is read off the drawn turn (at `rotate 0` a seat's back is to the north), never off the box or which side is nearer a wall, and an L-sofa's two fronts are the inner edges of its L, as its symbol draws them. A straight wall counts when its solid reaches the front line and covers at least half of it, a door or cased opening in it (an `open between` boundary included) being floor and a window wall; no distance or tolerance is measured, so a seat any distance off the face is not reported, and a seat with its back to the room is never judged (a sofa is arranged, not installed). The usual way in is `in <room> anchor <edge> flush`, which never turns a sofa. The hint gives the turn: half a turn, or a quarter turn for a sofa drawn deeper than it is wide. It is a validity-layer warning: it fails `validate --strict` and `lint --strict` where it appears, and caps a `taste()` score at 0.5. The two shipped examples that drew such a sofa were turned before the rule (ruling RM-D73, see the examples line below), so over `examples/**` it reports nothing. `repair()` does not hand back a seat it moved with its front on a wall (ruling RM-D80): when any of its moves (most often a push out of a wall, which lands a piece flush on the face) leaves a sofa, loveseat or armchair so, the seat is also turned half a turn, its footprint unchanged, logged as its own `rotated` change ("turned so its back is on wall …"); a moved seat it cannot turn so (an L-sofa, whose open quadrant a half turn would move; a piece still in a wall; a `rotate` written as an expression; a `facing`; a seat between two walls) is listed in `unresolved` with the reason, and the rule reports it. A seat repair does not move is never turned.
- Lint warns `W_STAIR_NO_VOID` when a flight climbs from the storey below to a storey whose floor covers it at its head, with no `void` open there (card RM9.6, coverage class CV14). The flight read is the one the climb ends on: a straight stair's footprint, or a turning stair's last flight, never the box round its pieces (a void over the notch of floor it turns round does not count). The storey's void pieces must cover the head of that flight across its whole width (the line just inside its head edge): a void elsewhere on the storey, one that only touches the flight, a sliver at a corner or a strip down one side does not clear it, and a floor over the flight's low end is no defect. Where the head is left open it is reported only if the storey's footprint stands there (a room's shape, or inside a closed exterior wall ring: the footprint W_EXTERIOR_DOOR_ONTO_ROOF reads), so a stair arriving where the storey draws no floor is not. It is reported once per storey the flight arrives at, on that storey's stop of the stair (on a run that continues upward, as `townhouse`'s middle storey does, both storeys it reaches). No figure is read: it is a geometric fact, a validity-layer warning, so it fails `validate --strict` and `lint --strict` where it appears. The four shipped examples that lacked the void (five storeys) gained it first (ruling RM-D73, see the examples line below), so over `examples/**` it reports nothing; over the rest of the repository's plans it reports the stair fixtures and audit plans that draw no stairwell, and the agent gallery's `two-storey` (`docs/gallery`). Two catalogue entries change with it: `W_STAIR_HEAD_VOID`'s fix now reads "Draw the void over the flight itself, ending at its head (the stairwell, which `W_STAIR_NO_VOID` asks for), or move it past the foot end or shrink it, …" where it read "Move the void beside the flight or past its foot end, or shrink it, …", and its `fixed` example draws that stairwell in place of a void beside the flight; `W_EXTERIOR_DOOR_ONTO_ROOF`'s `fixed` example gains a stairwell `void` over its stair.
- Lint warns `W_TABLE_NO_SEAT` when a dining table has nowhere to sit at it (card RM9.6, coverage class CV13). A piece that does a dining table's job (the catalogue's `serves: "dining_table"`: a bare `table`) in a home's room with a day use (living, dining or kitchen; a studio's `uses living bedroom` counts, a bedroom-only room never does) whose floor holds no chair, office chair, outdoor chair, stool or bench is reported, once, at the table. A sofa or an armchair does not count, a `dining_table` is never reported (its symbol draws its chairs), and a `coffee_table`, `side_table`, `desk` or `meeting_table` is not read. A table's label decides one thing: one with a dining word (dining, dinner, dine, eat, breakfast, as a whole word) is read whatever else it says, and otherwise one whose label names another piece (the whole words desk, island, nightstand, bedside, dressing, console, coffee, or the phrases side table, end table, TV table, TV stand) is not; "side" or "TV" alone names nothing. A piece is in a room when its footprint centre is on the room's floor; no distance is measured. It is a validity-layer warning: it fails `validate --strict` and `lint --strict` where it appears, and caps a `taste()` score at 0.5. A room with no classified use that holds a table it does not report is declared to the lint coverage report (`no-uses`), and a plan that reads as non-residential (a café, a classroom) is not judged (`non-dwelling`), except under `residential-basic`. That declaration moves the lint coverage of eight shipped non-residential examples: its `contents` family goes from ran to partial on `aquarium`, `classroom-block`, `clinic`, `library`, `materials` and `practice-office`, and `corner-cafe` and `museum` (already partial) add `non-dwelling` to their skips. Their drawing and `describe()` are unchanged, and so are their `lint()` diagnostics under the default ruleset and every profile but `residential-basic`. The nine shipped examples that drew such a table gained chairs before the rule (ruling RM-D73, see the examples line below), so over `examples/**` it reports nothing under the default ruleset and those four profiles. Under `residential-basic`, which judges every plan as a home, it reports on four of those non-residential examples: `aquarium` (3 tables), `library` (14), `museum` (2) and `practice-office` (1).

### Changed

- The MCP `fix` tool (stdio and hosted) now applies, of several alternative fixes on one diagnostic, the one `archlang fix` applies: the first of `rankFixes`, where it applied the first in array order and reported the next as skipped ("overlaps an earlier fix") (backlog SR.17). The diagnostics that give two alternatives today are AF9's, for a refused relational opening, and their fixes are `maybe-incorrect`, so this changes only a `fix` call with `unsafe:true`. A door written just past a meeting wall (`E_OPENING_NIB`) can get the other bay's position, the shorter edit, as `archlang fix --unsafe` takes it. A position measured from an edge parallel to the wall, with no edge of the room meeting an end of it (`E_OPENING_DATUM`), is now measured `from end` where it was `from start`. The alternative it did not take is no longer listed in `skipped`. The eval's L1 tier takes the same pick; it applies only machine-applicable fixes, which have no alternatives today, so no L1 result moves. Other tools, `compile()`, `describe()` and `lint()` are unchanged.
- A first use of the playground in view mode no longer loads `lint()` and its rules, which no view-mode render runs (card 3.19b): it loads about 55 KB gzip less JavaScript (466,851 B to 411,888 B). They now come in a chunk of their own. Entering edit mode loads it with the editor, and the compile worker loads the same file with the editor's first request, so the Checks tab's Lint section and the lint gutter show what they did. Turning on the Checks overlay, or a first press of Format, Finish, Repair furniture or the DXF/TXT downloads (Finish and Repair read lint), now fetches that chunk too, where a first use had loaded it before. The compiler and embed paths are unchanged (312,495 B to 312,477 B and 299,850 B to 299,826 B). These sizes were taken when the change landed; this release's are in the summary above. A fourth build-only entry, `src/lint-path.ts` (not a package export, not in the tarball), splits the built core for this; `dist/index.js` exports the same values from the same code.
- The playground's compiler chunk no longer carries `compile()`'s error card (`onError: "svg"`) and the catalogue's fix column it prints (card 3.19): a first compile on the playground loads about 19.9 KB gzip less in that chunk (compiler path 332,355 B to 312,481 B), the embed page about 18.7 KB less (318,546 B to 299,840 B), and a first use about 1.2 KB less (467,832 B to 466,680 B, sizes taken when the change landed; the fix column now rides the header actions' `first-use` chunk, which Copy for LLM's `diagnosticToJson` reads). The embed still shows the same card for a plan that is broken on first load, now drawn by `renderErrorSvg`, which that plan loads. `compile()` and every other export return what they did; the playground compiles through a build-only `compileWithoutErrorCard` (`src/compile-path.ts`, not a package export).
- Nine shipped examples draw chairs at their dining tables (card RM9.6, coverage class CV13, ruling RM-D73): `bungalow`, `courtyard-house` (two on the south side of each of its tables, the dining room keeping its north side as the walk to the kitchen), `garden-loft`, `hexagon-pavilion` (the reading and the tea table), `laneway-house`, `remodel`, `showcase/garden-courtyard`, `townhouse` and `two-bed`. Each of these tables stood in a living room, dining room or kitchen with nothing to sit on. Every chair is 500 × 500 mm, on its plan's grid and turned to its table with `facing <table id>` (each table now has an id). Each chair is centred on its table's axis, except `courtyard-house`'s, which stand two to a table, 400 mm either side of it. Where the table is centred or anchored in its room, the chairs are placed from the room: `garden-loft` anchors them with insets taken from the table's (two `let`s), and `laneway-house` anchors them to its room with the table's half-depth written as 450 (it is the playground's default plan, which takes no `let`), so neither places them by a coordinate. To make room for the chairs, `garden-loft`'s and `garden-courtyard`'s tables move away from the sofa and the south wall, `remodel`'s and `two-bed`'s tables grow 100 mm longer so their chairs centre on the 100 mm grid, and `remodel`'s pinned room label moves 300 mm south, clear of the chairs. Their drawings, `describe()` (furniture, circulation) and work counts move with the new pieces, a room label the chairs now stand under moves clear of them, and their playground permalinks are re-minted. `lint()` reports what it did on all nine. No compiler behaviour changes.
- Two shipped examples turn their sofa to face the room (card RM9.6, coverage class CV08, ruling RM-D73): `townhouse`'s living-room sofa, anchored to the south wall at `rotate 0`, had its front on that wall and now takes `rotate 180`, its back on the wall and its front toward the media unit; `terrace-row`'s 800 × 1800 sofa, anchored in the living room's south-west corner at `rotate 0`, had its front on the street wall and was drawn as a one-seat sofa stretched 1800 deep, and now takes `rotate 270`, its back on the side wall and its three seats facing the room (the two mirrored houses read it as `rotate 90`). The footprints do not move. Their drawings move (only the sofa), `describe()` gains each sofa's `rotate`, the evaluation steps of the two plans grow by the new literal (the K1 keep table and the work counts are re-taken: `terrace-row` +4, one step per placed house, and `townhouse` +2, the fixed cost of any one `rotate` literal in that `level` plan), `terrace-row`'s drawing units grow by 16 (four more cushions per sofa, four times), and their playground permalinks in `docs/overview.md` are re-minted. `lint()` and `compile().diagnostics` are unchanged. No compiler behaviour changes.
- Four shipped examples draw the stairwell over each flight that climbs to an upper storey (card RM9.6, coverage class CV14, ruling RM-D73): `garden-house` (level 2), `hillside-villa` (level 2), `townhouse` (levels 2 and 3) and `turning-stair` (level 2) drew that storey's floor over the flight, with no `void`. Each now writes a `void` on the flight's own footprint, as `two-storey` already did: a straight stair's `at` and `size`, and for `turning-stair` a `polygon` over its two flights and its landing that leaves out the floor its turn wraps round. Only those upper storeys' drawings move (the void's dashed outline and diagonals over the stair, nothing else on the page); `describe()` gains each void in `voids[]` and nothing else; `hillside-villa`'s iso and axonometric views draw the new hole in the gallery floor; the evaluation steps and drawing units of the four plans grow by the new statements (the K1 keep table and the work counts are re-taken); the 3D preview's slab and floor take the stairwell out, so `turning-stair`'s and `hillside-villa`'s 3D assets are regenerated; and their playground permalinks in `docs/overview.md` are re-minted. `lint()` and `compile().diagnostics` are unchanged (the diagnostics after the new lines in `townhouse` move their byte spans). No compiler behaviour changes beyond the fix below.

### Fixed

- A room name the drawing wraps onto two or more lines now reads as the name in the SVG (backlog SR.15): its `<text>` element's text content, what a search, a copy or a schedule check reads, is "Entrance Hall", where it was "EntranceHall". The space a break removes is kept between the lines' `<tspan>`s in a `<tspan font-size="0" xml:space="preserve">` of its own, so no glyph moves: the lines stand where they stood (measured in Chrome and resvg; the PNG is pixel-identical), and the PDF, DXF and ASCII outputs are unchanged. A break falls only at a space, never inside a word or before a `/`, so the text content always equals the label, spaces included. The SVG of every plan with a wrapped name moves by those separators alone; `describe()` and `lint()` do not change.
- `W_STAIR_NO_LANDING` no longer reads a `void` that only touches a flight's foot landing as standing on it ("a void opens 0 mm past the bottom step"): any void whose clip against the landing has no area is skipped. That is a void ending exactly at the step (the stairwell of the flight below, drawn under a flight that rises from the same footprint, as on `townhouse`'s middle storey once its stairwell is drawn), a void whose edge lies on the quarter line the landing is read across (the middle half of the flight's width), and a void touching only the landing's corner at the step. A touch is not an overlap, as for a landing between a stair's flights. A void that reaches into the landing (50 mm over that quarter line, or past the step) is still reported. Over the corpus no `lint()` output changes.
- A room's label that the leader step leads off its floor (ADR 0035) is now led the same way when the plan is moved, over the range the equivariance fuzz covers (tested at offsets up to ±20 m, and at 10⁶ mm) (backlog E.18). The line's dot goes on the first place of the step's lattice whose dot stands wholly on the room's floor and touches no wall's or text's box and no symbol's drawn shape (a symbol's box only decides whether its shape is read). Those tests read float rounding as contact: a dot wholly on the floor could read about 10⁻⁹ mm² outside it, or touching a wall's box or a symbol's shape, at different places for different coordinates. So the same plan moved 20 m could end its leader on a different dot, and where that dot's line was blocked the label stayed where it was and `W_ANNOTATION_OVERLAP` reported it (a three-room strip found by the equivariance fuzz: "Living" over a WC at the origin, led clear 20 m away). The dot's floor, the boxes it meets and the symbols' shapes are now read relative to the dot, ignoring an area below a billionth of the dot's box. Some led labels redraw: their line ends on another dot (the first one the rule allows, now read without the rounding), and a label beside one can move to stay clear of the new line. On some plans the warning can also newly appear: where the dot the rule now picks forces a line that is blocked, a label that used to be led stays where it was and `W_ANNOTATION_OVERLAP` reports it (the strip above, turned 90° and mirrored, does this at every offset). Over the corpus one drawing moves, `test/fixtures/dense-office.arch`: the store's leader ends on the room's anchor (it now runs through the store's cabinet symbol), and the kitchenette's name moves one step east, clear of that line. `describe()` and `lint()` do not change over the corpus. Moved much further, from about 1.5 × 10⁶ mm (1.5 km), `W_ANNOTATION_OVERLAP` can still differ on some plans; that predates this fix and is tracked as backlog E.19.

### Shipped alongside

- **`@chanmeng666/archlang-mcp` 0.2.50**, re-pinned to `^1.67.0`: the `fix` tool takes, of several alternative fixes on one diagnostic, the one `archlang fix` takes, and its description says so (SR.17, on both servers). Its baked spec and `llms-full.txt` follow this core: the stair line names `W_STAIR_NO_VOID`, and the four new codes are listed. The tools, their count and the capabilities resource are unchanged.
- **VS Code extension 0.55.0** (`editors/vscode/CHANGELOG.md`): rebundles this core.
- `@chanmeng666/archlang-3d` is unchanged at 0.9.0 (since v1.66.0 only its tests and their fixtures changed, and one comment in its source), `@chanmeng666/arch-plan` at 0.1.2 (the `<arch-plan>` element served from archlang.uk loads this core) and `@chanmeng666/archlang-font-cjk` at 1.0.0.

## [1.66.0] - 2026-11-21

Nothing is breaking in the language, the command line or the library API. Several behaviours move, each listed below, mostly in what a diagnostic says and offers: a misspelt word gets a did-you-mean hint and a fix that rewrites it, machine-applicable (so a plain `archlang fix` now applies it) only when the word is no word of the language, is written nowhere else, its candidates are a closed word list and no other candidate is within the distance limit (`bedrom` is; `dor`, with `for` at the limit, and a misspelt room id are `maybe-incorrect`) (AF2); an `E_PARSE` carries what the parser would have read (`expected`, AF4); a refused relational opening carries fixes and a blocked doorway's lint warning a move, none machine-applicable (`archlang fix --unsafe` takes the `maybe-incorrect` ones; AF9 phase A); a conflict names the statements behind it in `related` (AF7); a `walls from rooms` refusal is listed before the errors it causes, which gain `cause` (RM9.4); and a number in a message prints without float noise (RM9.4), so a few warnings' messages change on plans that compile. Spanish and Portuguese room labels now classify (NR.16), so `describe().rooms[].uses` and the lint rules that read a room's use can change on a plan whose labels are written in those languages. In a plan of `level` blocks a door that opens over a lower storey's roof no longer counts as a way in when its storey has another arrival (RM9.10), so `W_ROOM_UNREACHABLE` and `describe().levels[i].access` can change there, and the intent check `reachable` now also fails on any plan of `level` blocks where a storey above the lowest has a room nobody reaches, roof door or not (advisory: `score` and the violations list move, the gate does not). `repair()` now makes two furniture choices it used to decline and moves a piece off a stair (RM9.11). **New code:** `W_EXTERIOR_DOOR_ONTO_ROOF`, a validity-layer warning (under `--strict` it fails a lint where it appears). **New output:** `expected`, `expectedAt` and `expectedMore` on `E_PARSE`; `cause` on a diagnostic a refused `walls from rooms` caused; `related` notes on `W_KEEP_VIOLATED`, `E_LAYOUT_CYCLE`, `E_LAYOUT_UNPLACED` and `W_ROOM_OVERLAP` (AF7) and on the errors a refused `walls from rooms` causes (RM9.4); `level` and `insertAt` on a suggestion; `wallSpan` and `posSpan` in `archlang ast --json`; and the fixable codes in the `archlang://capabilities` resource (AF8). **New API:** `diagnosticFix`; `Diagnostic.cause` and `DiagnosticJson.cause`; `CatalogEntry`'s optional `fixed` (AF5); `ResolveCtx.derivationRefused`/`refusedDerivation` (RM9.4), `ParseCtx.failNear` (AF2) and `ParseCtx.failExpected` (AF4). **MCP:** a new tool, `explain` (12 tools on both servers). No new statement, sheet-level or other, and Plan JSON keeps its shape.

### Changed

- `repair()` and `arch repair` now make the two furniture choices they used to decline, and move a piece off a stair (card RM9.11, a downstream request; `docs/adr/0006-solver-as-explicit-transform.md` gains an addendum, ruling RM-D71). A wall fixture floating equally far from two walls ("is equidistant from two walls") is snapped onto one of them: among the walls whose face is nearest (the gap from the piece's edge to the wall's face, the length of the move), a wall the piece's catalogued size lets it back onto, then the one whose side of the room is free (the footprint lands clear of every other piece and inside the piece's room), then the smallest wall id (an unnamed wall's `<category>_<n>` sorts by `n`, so `partition_2` comes before `partition_10`), then the run of that wall written first in its points, then edge order (top, bottom, left, right); the order is total. A fixture in a corner with its back to the room ("faces the room with no single wall to back onto") is turned onto one: only the walls its size lets it back onto count, and among them the nearest face behind its edge, then the smallest wall id, then the run written first, then edge order. The change's `reason` names the key that separated the pick from the best candidate making a different move. Repair's no-worse check now also never lets a piece onto floor no room covers, nor through a wall (through a doorway is allowed, and so is moving into the next room where no wall stands between them), nor onto a stair: a chain of pushes that ended outside the building (an overlap push into the shell, then the wall push to its far side) is left out and reported. A piece standing side-on to a wall (a bed lengthwise along it) or in a polygon room, which `W_FIXTURE_BACK_TO_ROOM` does not report, is no longer reported or turned by repair either; a piece whose `size` runs the wrong way for the wall it touches is told to swap W and H, since no `rotate` can back it on; and a piece whose turn `facing` states is reported, never given a `rotate` (which was `E_FACING_CONFLICT`), also when a move rewrites its placement as an `at`. A turn's `reason` names the side the piece was turned to (it named the first walled side). A piece standing on a stair's flight or on a landing it owes, as `W_FURNITURE_ON_STAIR` reads it (including the head landing of a flight arriving from the storey below), is moved off it by the shortest axis move that clears every part of the stair at once without running into a wall, so the stair joins its storeys again; two equally short moves, no such move, or a move a later fix undoes is reported and the piece left where it was (with every piece that move pushed), and a wall fixture on a stair is still snapped when the stair has no single way off. Repair still never adds a door or a window. `lint` attaches no new fix (a choice is not a proof, ADR 0011), and `compile()`, `describe()` and `lint()` are byte-identical over the corpus. Over the corpus, `repair()` output changes in nine plans, each only where it reported one of these refusals: two corner fixtures are turned to the south wall (`eval/goldens/reception-suite`, `sized-office-mix`), a side-on bed (`examples/tiny-house`) and a bookshelf in a polygon room (`examples/hillside-villa`) are no longer reported, and nine wrong-size notes in seven plans take the new wording. The playground's repair panel heads its unresolved list "repair follows a stated rule and reports what it cannot decide" (it said "repair never guesses").
- When `walls from rooms` refuses (rooms that overlap, a thickness that is not positive), its error is listed before the doors, windows and openings it leaves with no wall to stand in, and before a door between two rooms it refused for overlapping, and each of those names it (card RM9.4). A 1 mm overlap gave one `E_ROOMS_OVERLAP` listed after every `E_OPENING_NO_SHARED_WALL` and `E_WALL_BETWEEN_NOT_ADJACENT` it caused, so the root came last and `validate`'s `next` pointed at a door. Now the root comes first and is `validate`'s `next`, inside a `place`d instance and an imported module too; every dependent keeps its own report, which gains a `note` on the root (`related` in `--json`) and the new key `cause` (`{ code, line, col, span }`, or `{ code, span, file }` for a root in another module, after `related`), its hint says to fix the root first, and its `fix` (in `--json`, on the `= fix:` line of `arch compile` and the other commands, on the `--error-svg` card and in the playground's diagnostics panel) names the root to fix first in place of the catalogued "Add the wall …". A root that does not reach the final list, because its statement went out of the modelling range, is never named: an opening that lacks the statement's walls follows from that statement's `E_OUT_OF_RANGE` instead (listed first, and `validate`'s `next`), and any other dependent is put back as it was. With walls drawn by hand nothing is linked yet: a 1 mm overlap raises no diagnostic of its own (`W_ROOM_OVERLAP` starts at 2 mm), and neither `W_ROOM_OVERLAP` nor the `E_ROOMS_OVERLAP` of `wall … between|around` names its dependents. Only plans that already fail change order, and nothing is dropped. **New API:** `Diagnostic.cause`, `DiagnosticJson.cause`, `diagnosticFix()` (the fix a diagnostic shows, given a code's fix table), and two optional `ResolveCtx` members, `derivationRefused` and `refusedDerivation`, which the resolver supplies.
- A number in a diagnostic's message prints without float noise (card RM9.4): `let FT = 304.8` and `size 12*FT x 14*FT` under `grid 1` said `size 3657.6000000000004 x 4267.2 was snapped to 3658 x 4267`; it now says `3657.6`. Only a non-integer whose shortest form has more than 15 significant digits changes, to its 15-digit form; an integer, a value the author wrote (`2749.9999`) and a value below 1e-6 or from 1e21 print as before. `W_GRID_SNAPPED` keeps every digit when the shorter form would snap elsewhere: `322.5*25.4` under `grid 1` still reads `8191.499999999999 … snapped to 8191`, never `8191.5`. This can change the message of a plan that compiles, and only where the old text printed float noise: `W_GRID_SNAPPED`, `W_DOOR_CLEARANCE` (`Door is 670.56 mm wide`, was `670.5600000000001`), `W_ROOM_LABEL_OUTSIDE`, `W_DIM_INSIDE` and `W_BALCONY_NO_DOOR`; on a failing plan also `E_ATTACH_POS_RANGE`, `E_HEIGHT_RANGE`, `E_SILL_ABOVE_HEAD`, `E_OPENING_ABOVE_WALL`, `E_DOOR_OPEN_RANGE`, `E_FURN_AGAINST`, `E_STAIR_WIDTH`, `E_ROOF_OVERHANG`, `E_ROOF_SELF_INTERSECT`, `E_WALL_BETWEEN_WIDTH`, `E_ROOMS_NOT_TILING` and `E_PARTITION_TOO_SHORT`.
- The agent skill (`skills/archlang/SKILL.md`, the workflow section of `archlang context`, and the skill copies in the Claude Code, Cursor and OpenAI plugins) opens with a short "Before you write or edit" section (card RM9.5): ask the units and whether each size is nominal (to wall centrelines), outside or clear before the first room, with the arithmetic for a 200 mm shell; edit in place and lock the ids the request does not name with `impact --set … --lock` before the edit and `impact --against … --lock` after; put a number the brief fixes in a `keep`; and which end a straight `stair` is entered from. The bundle `archlang context` prints grows from 177 KB to 179 KB (its workflow section from 34 KB to 36 KB), and `context --help` states the new sizes. The language, `spec.llm.md`, `compile()`, `describe()` and `lint()` are unchanged.
- The playground's first use loads about 28 KB (gzip) less (card 3.18). Format, Finish, Repair furniture and the DXF and TXT downloads now load their code when one of them is first pressed, or when the menu that holds it opens, not with the first compile. The intent violations' fixes (`E_INTENT_*`, which only `validateIntent` raises) are no longer in the compiler chunk (card NR.10). What every function returns is unchanged: `diagnosticToJson` and `renderErrorSvg` still give every code's catalogued fix.

### Added

- Plans of `level` blocks are read storey by storey (card RM9.10). A door or cased opening to the outside opens over a lower storey's footprint when the point just outside it lies on one of that storey's rooms or inside its closed exterior wall rings (read even-odd, edges included), and its own storey draws no `outdoor` surface there. Such a door stops being a way in only when its storey still has another arrival: a door from the ground that opens over no footprint, or a stair, lift or escalator from a storey grounded by one. The new warning `W_EXTERIOR_DOOR_ONTO_ROOF` names it then ("…opens over the footprint of level 1; if that is a roof, nobody arrives through it: draw a deck or balcony there, or make it a window"), and its storey is walked from its other arrivals: `W_ROOM_UNREACHABLE` names a room only that door reaches, `describe().levels[i].access.rooms[]` counts no room from it, and a stair that stands in such a room carries nobody up (`vertical.reachable_levels`). Where the door is the storey's only arrival (a bridge, an upper flat with no stair, a ground floor over a larger basement with no door of its own) it keeps the role it always had and nothing moves. `suggestTopology` (`arch suggest`, the MCP `suggest` tool, the playground's Suggest panel) now reads every storey, walks an upper one from the rooms its shafts land in, offers no door to the outside on a storey reached only by a shaft nor over a lower storey's footprint, and on a level plan gives each suggestion `level` and `insertAt` (where that storey's block closes; the playground inserts there after finding the same statement again on the current source, not at the plan's closing brace, which was `E_LEVEL_MIX`). The intent check `reachable` names each storey's unreached rooms (`unreachable on level 2: bath, bed2`), and now fails on any plan of `level` blocks where a storey above the lowest has a room nobody reaches, roof door or not (1.65.0 passed such a plan); the violation is advisory, so `score` moves and the gate does not. A plan of one storey, with or without a `level` block, is byte-identical in every output, and no shipped example moves.
- A parse error says what the parser would have read where it stopped (card AF4, after rustc's "expected one of"): an `E_PARSE` diagnostic carries `expected`, a list of the words, punctuation, operators and token classes the parser takes at the token it stopped at. First the position's own alternatives, read from the token table and the parser's own word lists (`["polygon", "circle", "at", "right-of", "left-of", "below", "above"]` after `room id=r`, `["<number>"]` after `grid`, every statement keyword, `<name>` and `}` where a statement starts, and inside a `component`, `level` or loop only the statements that block reads). Then every word the parser tried at that token before it failed (`["at", "dir"]` after `stair id=s`, `["{", "hidden"]` after `title`, the clauses the statement before would still have read), then the operators that would continue an expression ending there; a did-you-mean word is listed only where the parser reads it, since a hint is a guess and not the grammar. `expectedAt` gives that token's offset when the error is spanned on its whole statement (a missing `width`), and `expectedMore` counts what a long list leaves out (the `sheet text` keys keep their first 16). `diagnosticToJson` puts the three after every other key but `rule` and `overprint`, which follow them, so the CLI's `--json`, the MCP tools and the editor's code actions carry them; an `E_PARSE` whose position has no such list (a lexical error, a wall with one point) has none, and no other diagnostic changes. A word of the list glued to the number after it, which the lexer reads as one name (`size (A)x3000`, `width900`, `level2`, `size3000x3000`), gets a did-you-mean hint and a `maybe-incorrect` fix that splits it (`x 3000`); a word ending in digits is split before it is respelt. An enum value after `hinge`, `swing` or `slide` that is not in its list, and the word after `dims` or `units`, are now spanned on that word, not on the token after it or on the keyword; the enum values get the AF2 did-you-mean, as do a furniture `anchor`, `clear`, `status`, `dir`, a `strip` direction, a `title` field, a `keep` form or measure and a `set` element kind. Inside a block, a statement keyword the block does not read is no longer offered as a did-you-mean.
- A refused relational opening and a blocked doorway carry fixes (card AF9, phase A, ruling RM-D70). None is machine-applicable, so a plain `archlang fix` changes nothing; `archlang fix --unsafe` and an editor's quick-fixes take them. `E_OPENING_NIB` offers the nearest legal centre on each side of the written one within its stretch of wall, judged by the compiler's own placement check, and its hint now names both positions when two are equally near (a door written on a meeting wall's body was told only the lower one) and a cased opening's flush jamb (`opening between a and b at 450 from start` was told `600`, though `500` compiles). `E_OPENING_HOST_AMBIGUOUS` on a room's edge offers each position its hint quotes, and a move that replaces `at center` says so in its title. `E_OPENING_NO_SHARED_WALL` on one partition of a room's edge moves a door or cased opening `between` the two rooms, and a window to the room's one exterior edge, or gives it the placeholder `on <exterior edge of "a">` when the room has several; a window's hint no longer offers `between`, which a window cannot take. `E_OPENING_DATUM` swaps a parallel datum edge (`from a.left` on a vertical run) for each edge of the same room through an end of the run, and gives `at 600` or `at 40%` with no datum, or no position, a placeholder skeleton. `W_DOORWAY_BLOCKED` moves a door or cased opening written at a literal position along its wall until its landing misses every piece, offered only where its swing is clear too. Each fix rewrites the position (or the edge's name) alone, so the rest of the statement keeps its bytes; to know where, the parse records two spans on an opening's `on`/`between` lead, `wallSpan` and `posSpan`, which `archlang ast --json` now prints. Only failing or warned plans change.
- Each diagnostic code's catalogue example is paired with a corrected one (card AF5): `CatalogEntry` gains an optional `fixed`, the example edited as the entry's own `fix` says, so that it compiles with no error and without the code (a warning's correction also raises nothing its example did not, and no correction is the example with its offending line deleted unless deleting is the fix). A test runs both halves. 204 of the 205 codes whose example is run had one when it landed (205 of 206 at this release, with `W_EXTERIOR_DOOR_ONTO_ROOF`); `E_IMPORT_NOT_FOUND` has none, since its fix is a module that exists and a bare snippet has no file system to serve one. The 67 codes whose example the test cannot run have none either: those raised off the `.arch` channel (an intent, a JSON payload, a foreign import, a host's caps, the CLI's file system, a render-time font, a plugin, an `impact` option) and the one-line fragments whose code needs a whole building around them (a wall to be off, rooms to be unreachable between, a sheet to overflow). `arch explain <CODE>` prints it under `Fixed:`, `explain --json` returns it in `entry`, and `docs/error-codes.md` shows it under each example. The new MCP tool `explain` (stdio and hosted) returns the same `{ ok, code, entry }` as `explain --json`, `{ ok:false, code }` for an unknown code. `compile()`, `describe()` and `lint()` are unchanged, and the catalogue text stays out of the playground's compiler chunk.
- Spanish and Portuguese room labels classify (backlog NR.16, ruling RM-D68). The label classifier behind `describe().rooms[].uses`, the lint rules and `finish` knew only English words, so a room with no `uses` labelled "Dormitorio", "Baño", "Cocina", "Quarto", "Banheiro", "Lavandería", "Despensa" or "Banheiro da suíte" classified as nothing, and a brief's room check failed on a room that was there. It now reads a small closed set of es/pt room words (bedroom, bathroom, WC, kitchen, dining, living, entry, hall, garage, storage, laundry), compared whole-word and, in this classifier alone, without accents ("Bano" is "Baño"; `normalizeLabel` still prints the accents). Ambiguous words are aliases (`W_ALIAS_MATCH`: "Habitación", "Aseo", "Lavabo") or left out ("Sala", "Salón", "Suíte", "Estudio", "Oficina", "Escritorio"), and "Quarto de banho" (a bathroom), "Quarto de arrumos" (a store) and the like are no bedroom unless another "Quarto" in the label names one. A label that mixes English with these words can read differently ("Hall de entrada" was `hall` and is now `entry`); no tracked plan has one. A brief concept that carries a room kind or a `room_type` (`bedroom`, `bathroom`, `kitchen`, `dining`, …) is now met by such a room through its `uses`; the concept table itself is unchanged and its label words stay English, so `SYNONYMS_VERSION` stays 1. `uses` stays the language-neutral channel and always wins. No tracked plan with an English label moves in its drawing, `describe()`, `lint()` or diagnostics.
- A conflict names the statements behind it (card AF7). A broken hard keep (`W_KEEP_VIOLATED`) carries a related span at the statement of each element it names ("`w1` placed here"), or, for an element of a placed instance, at the `place` statement that made it ("`east` placed here"); a relational placement cycle (`E_LAYOUT_CYCLE`) points at the next room's clause ("`q` placed right-of `p` here"), a room left unplaced (`E_LAYOUT_UNPLACED`) at the room it waits on (at its instance's `place` when that room is in a placed instance), and two overlapping rooms (`W_ROOM_OVERLAP`) at the other room ("the other room placed here"). They show as `note:` lines in the text output and as `related` in `--json`, MCP and the LSP. Only statements in the compiled source get a note. The code, message, span and hints of each diagnostic are unchanged.
- A misspelt word gets a did-you-mean hint and a fix that rewrites that word alone (card AF2), from one producer after TypeScript's spelling suggestion: an unknown statement word (`dor`, or a clause word that ended its statement early, `lable` or `rotat`), an unknown room in `right-of`/`left-of`/`below`/`above` (`right-of hal`), a clause word the parser expected (`open betwen a and b`, `widht`) and a `uses` word (`bedrom`). The candidates are the language's own word lists and, for a room, the plan's other room ids; a candidate is one within ⌊0.4 × the word's length⌋ added or dropped letters (a changed letter counts two). The hint names the nearest candidate, the first in the list's order on a tie. The fix is machine-applicable, so a plain `arch fix` applies it, only when the misspelt word is no word of the language and the source writes it nowhere else (a parameter, an imported name, a binding or an id is the plan's own word), the candidates are a closed list of words for that position (the statement keywords, the clause and value words on a statement's line, the room uses; never the one word a position expected), and no other candidate is within the distance limit, the limit itself included; otherwise it is maybe-incorrect (`arch fix --unsafe`). A list is not a grammar: a machine fix can still write a word the statement does not take (`room … widt 900` becomes `width`), and the recompile then says so. So `bedrom`, `kitchn` and `levle` are machine-applicable, while `dor` (with `for` at the limit) and `lable` (with `slab`) are maybe-incorrect, a room id is never respelt by a plain `arch fix` (`right-of hal` hints `hall`), nor are `open betwen` and `widht`, and a word of the language in the wrong place (`left`, `closet`) is never rewritten. `E_LAYOUT_REF` is now spanned on the unknown id rather than the whole `room` statement. The diagnostics a relational room in an imported component raises in placement now name its module (`file`), so an `E_LAYOUT_REF` fix is never applied to the importing file, and a compiling plan's `W_ROOM_LABEL_OUTSIDE` on such a room gains the correct `file` (no tracked plan raises one). The search over room ids runs at most 500 times per pass, and only while the whole resolution has spent under a fifth of its step budget, so a plan of many bad references, in one group, in placed components or on many storeys, reports as before. `W_UNKNOWN_FURNITURE` is spanned on the kind word, and its fix (still maybe-incorrect) writes the catalogued kind over that word alone instead of reprinting the statement, so `at (500,500)` keeps its bytes. Apart from that `file`, only plans that already have an error report anything new, and their step counts grow by the search; every other tracked plan compiles, describes and lints to the same bytes and steps except the two that raise `W_UNKNOWN_FURNITURE`, whose warning's span and fix moved. New API for element plugins: the optional `ParseCtx.failNear(msg, near, t?, span?)`, a parse error where `t` should have been one of `near`, which carries the same hint and fix.
- The `archlang://capabilities` resource lists the codes `fix` can resolve, by applicability (card AF8, after TypeScript's `getSupportedErrorCodes()`): 20 codes `machine-applicable` (applied by default), 7 `maybe-incorrect` (applied only with `unsafe:true` or `archlang fix --unsafe`) and 3 `has-placeholders` (never applied) when it landed; at this release, with AF2's and AF9's codes, 21, 14 and 5, each marked CLI when only `archlang fix` reaches it, since the MCP `fix` tool reads `compile`'s diagnostics and not `lint`'s. A code that can take two tiers says when it takes each: the off-wall fixes are `maybe-incorrect` when two or more walls tie for nearest, and the `while` rewrite when the loop is inside a component. The list is generated from a table of the fix producers, held to their source by a test (`src/fixable-codes.ts`). The test reads, from the source, each code's fix sites, the producer they call, the stage their file gives and the `applicability` literals the producer writes. It also checks every fix emitted over the corpus and the catalogue's examples. `scripts/fix-coverage.ts` now also counts a fix attached through a local constant, by assignment, by `push` or copied from another object. `compile()`, `describe()`, `lint()` and the drawing are unchanged.

### Shipped alongside

- **`@chanmeng666/archlang-mcp` 0.2.49**, re-pinned to `^1.66.0`: a new tool, `explain` (a diagnostic code's catalogue entry; 12 tools on both servers); the `suggest` description says each suggestion carries `level` and `insertAt` (RM9.10); the capabilities resource lists the codes `fix` can resolve by applicability (AF8); and the baked spec and capabilities follow this core.
- **VS Code extension 0.54.0** (`editors/vscode/CHANGELOG.md`): rebundles this core.
- `@chanmeng666/archlang-3d` is unchanged at 0.9.0, `@chanmeng666/arch-plan` at 0.1.2 (the `<arch-plan>` element served from archlang.uk loads this core) and `@chanmeng666/archlang-font-cjk` at 1.0.0.

## [1.65.0] - 2026-11-19

Nothing is breaking in the language, the command line or the library API. Several behaviours move, each listed below, nearly all in where the drawing puts its labels and in the drafting-layer lint that reads them: room labels are placed the same whatever order the rooms are written in, are read against symbols at the width they print, and a label no pass can clear is led to clear floor nearby with a leader (ADR 0035), so a drawing can move where a label stood over a symbol, a wall, a door's swing or another label, and `W_ANNOTATION_OVERLAP` falls from 111 to 94 reports over the tracked plans over the 531 tracked `.arch` files against 1.64.0 (101 to 91 of them across the leader change alone), though a plan can also gain one where a figure moved off a label lands on a symbol, so a strict lint can newly fail; the north arrow keeps off the dimension chains and axis bubbles (23 of the shipped examples' pages move); a `dims auto` wall-thickness figure keeps off the room labels or is left out; an uncatalogued piece's label is turned or left out when it does not fit its rectangle; and an unknown name in an expression is its one diagnostic, so a plan that already had an error reports fewer. A named room whose label is not pinned adds 2 to the drawing-cost estimate (a leader's line and dot), so a plan near the drawing budget can be refused a little earlier. The 24 `ast.ts` tables among the values now exported at runtime are frozen (`Object.freeze`). `describe()` and every validity-layer lint rule are unchanged on every plan without an error. **New code:** the drafting-layer warning `W_DIM_THICKNESS_UNPLACED`, a wall-thickness figure left out because no place for it is clear (no tracked plan raises it; under `--strict` it fails a lint where it appears). **New output:** `overprint` on a `W_ANNOTATION_OVERLAP` warning in `lint --json`, `validate --json`, the hosted `POST /check` and the MCP `lint` and `validate` tools, and `Scene.chrome.north` on a page whose north arrow moved. **New API:** `diagnosticOverprint` and `diagnosticToJson`'s `overprint` option, `historicalNorth`, the types `DiagnosticOverprintJson`, `LabelPart`, `OverprintItemJson`, `OverprintKind`, `NorthArrowBox` and `NorthSpot`, and, at runtime, the 25 constants and the function `relAlignCounterpart` that the `.d.ts` already declared. No new statement, sheet-level or other, and Plan JSON keeps its shape.

### Changed

- An unknown name in an expression is now its one diagnostic, not the first of several (card AF3). `size wdth x 3000` after `let width = 4000` gave `E_UNKNOWN_REF` (with its "did you mean "width"?" hint) and then `E_ROOM_SIZE: Room "a" must have a positive size`, because the name read as 0. The name now evaluates to an error value, as TypeScript gives an unresolved name its error type: an operator, an index, an `if`, a built-in or a `let` fed it yields it again without a report of its own, and an element that reads it is left out of the plan with every diagnostic it raised except the evaluator's. So an unknown name in a size, a position, a `place` origin or a component argument no longer brings a "positive size" error or a `W_ROOM_OVERLAP` with the room at the 0 it was drawn from, an unknown `for` iterable no longer adds `"for" expects an array`, and a `for` bound, an `if` condition or a `strip` extent that reads it expands nothing. The same holds for the evaluator's other refusals (`E_UNKNOWN_FN`, `E_TYPE`, `E_DIV_ZERO`, `E_INDEX`, `E_NON_FINITE` from arithmetic, `E_ARITY`, `E_ARGCOUNT`'s missing arguments and a refused room datum). Only a plan that already had an error changes: every tracked plan without one compiles, describes and lints to the same bytes and steps.
- A `W_ANNOTATION_OVERLAP` report of a `dims auto` figure printed over a room's label names where that label is, not where the figure stands (card AL6). A wall-thickness figure lettered beside a wall can stand in the room next to the label it covers, and the message then said `… printed over the name "Kitchenette / Break" in "Boardroom"`; it now reads `… printed over the name "Kitchenette / Break", so the two overprint each other on the drawing.`, as it already did when the figure and the label share a room. The room a figure stands in is now said only of the pieces under it: a figure over labels alone adds no room (each label's phrase names its own, so labels of two rooms add none either), and a figure over a piece and another room's label says the room right after the piece (`… printed over the table in "Pavilion", the name "Annex" …`) rather than after the whole list, where it read as the label's. A figure over a piece and its own room's label reads as before. Only that wording moves, and only on such a plan: no tracked plan but the new witness fixture (`test/fixtures/dense-office.arch`) raises it, so every other one lints to the same bytes.
- The north arrow keeps off the dimension chains and axis bubbles (card AL1). It stood at the top right of the drawing whatever was there, so on a plan with `dims auto` it was drawn over the top chains' figures. It still stands there when that spot is clear; otherwise it moves beyond both bands: into the page's top-right corner, else to the top of the margin right of the right-hand chains, else to the right end of the margin above the top chains, keeping the gap the scale bar keeps from the bottom chains (or half the room there is, when that is less). Only when none of those has room does a plan without `paper` grow its top and right margins just enough for the corner; a sheet's page never grows, and the arrow then keeps its old spot. SVG and PDF draw it from one placement. `Scene.chrome.north` (type `NorthArrowBox`) is present only on a page whose arrow moved; it is absent on every other page, and the arrow then stands at its historical spot, which the newly exported `historicalNorth(scene.bounds, scene.sizes.margin, scene.sizes.refDim)` returns. Only the drawings whose arrow moved change (23 of the shipped examples' pages, 33 of the 136 corpus pages that draw an arrow); `describe()` and `lint()` are unchanged on every plan.
- A `dims auto walls`/`all` wall-thickness figure keeps off the room labels (card AL5). It was placed before the room names and area figures, so it could be printed over one, and `W_ANNOTATION_OVERLAP` reported it. Now, once the labels stand where the label passes leave them, a figure printed over one (by that rule's own test) is taken elsewhere: along the same wall, then beside the next-longest straight wall of that thickness, then on the other side of either where there is floor (never into the band outside an exterior wall, where the chains are). A place counts only when the figure there is clear of everything already drawn: the labels, the opening tags, the axis bubbles, the symbols, the walls, the door swings and the other dimension figures. When there is none, the figure is not drawn and the new `W_DIM_THICKNESS_UNPLACED` says which (below). The search is counted against what the label placer leaves of its count (`MAX_FIT_WORK`); on a plan so large that it runs out, the figures not yet searched stay where they were drawn, and `W_ANNOTATION_OVERLAP` reports those over a label only while its own count lasts (past it, as on such a plan before, the storey's report is skipped and the lint coverage says so). The lint reads the layout the drawing kept, on the drawing's own view of the storey (a `status demolish` wall included), so the two agree. A drawing moves only where a figure stood over a label. The lint can also move on a plan with a `status demolish` wall and `dims auto walls`/`all`, label or not: it measured the figures on the storey after the demolition, while the drawing letters them on the storey as drawn, demolished walls included, so a figure the drawing put on a demolished wall's run and over a piece (a sofa, say) was not reported and now is. Of the tracked plan files, only the label-crowding witness moves, its "200" figure off the kitchenette's name to the south wall (its drawing and its one report; the one tracked remodel, `examples/remodel.arch`, has no `dims auto`); every other plan file draws, describes and lints to the same bytes.
- The label of an uncatalogued furniture word stays inside its rectangle (card AL4). It was drawn upright at the centre whatever its width, so "Display" on a 300 mm screen ran across the piece and the wall beside it. It is still drawn so when it fits the rectangle, both by the width estimate the label passes use and by the width it draws (so `MMWW` or a CJK word, wider in ink than estimated, is judged by its ink); otherwise it is turned to read up the piece when the piece is taller than wide and it fits along it; otherwise it is not drawn, since it is never set below the furniture-label size (it stays in `describe()`). Text is never mirrored, so a mirrored piece draws the same label. A room's name that the label fitting pass shrinks or wraps, and that then stands on a piece's label, is moved off it to a place where that same lettering is no worse in any other way (no further off its floor, over nothing new); the pass never shrinks or wraps a name for it. `W_ANNOTATION_OVERLAP`'s `overprint` lists a piece's label a room's name or area figure, or a `dims auto` number, is printed over as a `furniture-label` (the piece's `id` and the text), after the piece itself, which the message already named; it is read only for a text already over the piece, so the rule's count is unchanged. Where a label is now left out or turned, a room's name can be placed differently around it, and a wall-thickness figure too (so `W_DIM_THICKNESS_UNPLACED` can appear or go). No tracked plan moves but the label-crowding witness, whose fixture now carries the case (every piece label elsewhere fits upright); `describe()` and `lint()` are unchanged on every plan.
- A room's name or area figure is read against a furniture, fixture or stair symbol, and against a piece's own label, at the wider of the width estimate and the width it draws (card AL3w). A short name of wide letters draws past the estimate ("WC" is 1.24 em estimated and 1.67 em of ink), so a "WC" printed over a basin stood clear of it: the label passes left it there and `W_ANNOTATION_OVERLAP` did not report it. The relocation, the fitting pass and the rule now read that one width, so such a name is moved, at full size where a place is clear, or shrunk, or reported; every other text is read as before, and in the fitting pass and the rule a `dims auto` number, the walls, the door swings and the floor's edge are read as before. Four tracked plans draw differently: the label-crowding witness (its two WCs' names now on one line beside the basin), and `examples/laneway-house.arch`, `eval/goldens/anchor-furniture.arch` and `test/taste-corpus/r6-bed-in-kitchen.good.arch` (each bedroom's name, read at its wider ink, now stands on clearer floor at the same size). So does a test's inline plan of a symmetric shed, whose name and area figure move to the other bottom corner: the two corners score equal but for a rounding error, and the wider box tips it. `describe()` and `lint()` are unchanged on every tracked plan. On another plan the lint can move where a label moves: `W_ANNOTATION_OVERLAP`, and the drafting-layer `W_DIM_THICKNESS_UNPLACED`, since a wall-thickness figure is placed around the labels where they stand.
- Room labels are placed the same whichever order the rooms are written in (card AL3a). The relocation took the labels in the order of the source, and each label it placed stood in the way of the next, so the same rooms written in another order could draw differently; five tracked plans did. It now takes them in an order read off the plan: by the label's point, top to bottom and then left to right, as the fitting pass already did, comparing positions on a micrometre grid so the same plan moved by a decimal offset draws the same. A label pinned with `label "…" at (x,y)` stands in the way of every other from the start. Every label placed still stands in the way of the next, even one too wide for its room that the fitting pass will shrink later, so its neighbour can still be moved and shrunk for it (card AL3e); letting such a label give way was tried and left labels printed over each other. A plan that draws `walls from rooms` can still depend on the order: with `dims auto` its wall-thickness figures are placed before the labels, in an order of their own (card AL3f), and its derived walls are added up in their own order, so a label between two places a mirror makes equal can settle on the other one (card AL3g). No tracked plan draws differently. Two plans the tests hold inline do (`frames` in `test/tables/openings-between-plans.ts` and `test/tables/wall-between-around-plans.ts`, both one unit placed in eight turns and mirrors on one sheet): in the first, which of two overlapping area figures gives way now follows the plan; in the second, five labels in four copies are placed again, and four `W_ANNOTATION_OVERLAP` reports are worded for it (their `hints` with them), with the count, codes and spans unchanged. `describe()` is unchanged on every plan. On another plan the drawing and the lint can move where the order decides which label gives way.
- A room's label that no label pass can clear is led to clear floor nearby, with a leader (card AL3b, ADR 0035). When a named room's label, unpinned, still stands over a symbol, a wall, a door's swing or a piece's label, or off its floor, after the label passes have moved and shrunk it, it is placed once more on a lattice about the room's point, on its own floor or the floor of another room of the same storey, never outside the building. Every floor's places are ranked together by their distance from the point; the larger text sizes are tried first, and at each size the first clear place stops the search, so its own floor wins only when one of its places comes first (a corridor wins only among places at the same distance). A label that leaves its floor is joined to its room by one thin line ending in a dot on the room's own floor; the line crosses no third room, no text, no other leader and no wall but one between the two floors. The new place must be clear of every symbol, wall, swing, label, tag, figure and piece's label, and each text, at the width it prints, clear of every other text. Pinned labels and labels that fit never move; a label with no such place, or past the step's own work count, stays as it was and is reported. `W_ANNOTATION_OVERLAP` judges a led label on the floor it stands on, and its fix text says the drawing now tries a leader; `W_DIM_THICKNESS_UNPLACED` can move too, as the wall-thickness figures keep off the labels where they now stand. Over the corpus `W_ANNOTATION_OVERLAP` falls from 101 to 91 reports; the shipped examples draw as before. A named, unpinned room's `drawCost` grows by 2 (the line and the dot), so a plan near the drawing budget can be refused a little earlier; The internal work counter (`compileWork()` in `src/pipeline.ts`, not a package export) gains `labelLeaders`, the places the step tried. `describe()` and every validity-layer lint rule are unchanged.

### Added

- `historicalNorth`, and the types `NorthArrowBox` and `NorthSpot`, are exported (card AL1). A Scene whose `chrome.north` is absent draws the north arrow at `historicalNorth(scene.bounds, scene.sizes.margin, scene.sizes.refDim)`; when present, `chrome.north` says where it was moved and by which rule.
- `W_ANNOTATION_OVERLAP` says which text is printed over what, as data, in `lint --json`, `validate --json`, the hosted `POST /check` and the MCP `lint` and `validate` tools (card AL6): an `overprint` key, after every other key of the diagnostic (after `rule` when there is one; in `validate --json`, `stage` follows it), holding `subject`, the text the warning is about, and `over`, each thing that text is printed over, in the order the rule found them (the drawn symbols; then, for a room's label, a wall, the door swings and its floor's edge; for a figure, one entry per room whose label it covers). Each entry has a `kind` (`room-label`, a room's name and area figure as the one label they make; a `dims auto` figure as `dim-chain`, `dim-thickness`, `dim-radius` or `dim-diameter`; a drawn `symbol`, a `wall`, a `door-swing`, or the `floor-edge` of the room's own floor; `furniture-label`, `chrome` and `leader` are named for checks still to come), and, where it applies, `id` (the element's id as `describe()` lists it), `room` (the id of the room a label belongs to, or that a figure stands in), `text` (as the sheet draws it; a `room-label`'s is the room's name, or its area figure when it has none) and `parts`, which of a room label's texts, `name` and `area`, each measured on its own, are involved: on each thing under a room's label, the texts that lie over that thing, and on a label a figure covers, the texts it covers. So a reader can tell the author's room name or area figure from a figure the `dims auto` chain drew, which the warning's `span` (always the room's statement) cannot say, and which text is over which thing, which the message, joining "the name and the area figure", cannot. Ids appear there and in the hints, never in the message. `lint()` returns the same diagnostics as before and `JSON.stringify(lint(src))` is byte-identical: the detail is kept beside each diagnostic in a `WeakMap`, as `rule` is, so a copy, a `structuredClone` or a `postMessage` loses it, and it is read where `lint()` ran. New: `diagnosticToJson(source, d, { overprint: diagnosticOverprint })` (with the option absent, the output is as before), the export `diagnosticOverprint`, and the types `DiagnosticOverprintJson`, `LabelPart`, `OverprintItemJson` and `OverprintKind`. On a core older than this one the MCP shim's warnings carry no `overprint`. Also new, the witness plan of the label-crowding cards, `test/fixtures/dense-office.arch`: an eleven-room office, 20 × 12.5 m, drawn with `dims auto all`.
- `W_DIM_THICKNESS_UNPLACED`, a drafting-layer lint warning (card AL5): a wall-thickness figure `dims auto walls` or `dims auto all` leaves out of the drawing, because where it would stand it is printed over a room's name or area figure and no other place for it is clear of everything already drawn. It names the wall the figure belongs on, the thickness and the rooms whose label the figure met, sits on that wall's statement, and its hint says how to free a place (move a pinned label's point, give an unpinned one a clear point, move a piece) or to state the thickness with a hand `dim`. It has no fix. Like every drafting code, `finish` does not count it. No tracked plan raises it.

### Fixed

- The package root now exports at runtime the 25 constants and the function `relAlignCounterpart` that its `.d.ts` already declared as values: `USE_KINDS`, `AUTO_DIMS_MODES`, `NORTH_DIRS`, `ARC_DIRS`, `REL_DIRS`, `AXIS_ALIGNS`, `REL_DIR_AXIS`, `REL_ALIGN_CENTERS`, `REL_ALIGNS`, `FURNITURE_ANCHORS`, `CLEAR_ZONES`, `DIM_REFS`, `VERTICAL_DIRS`, `OUTDOOR_KINDS`, `RAIL_EDGES`, `RAIL_SIDES`, `FENCE_STYLES`, `STRIP_DIRS`, `LEVEL_SHARED_KINDS`, `PLAN_SETTING_KEYWORDS`, `LEVEL_MIX_STAYS_OUTSIDE`, `TITLE_FIELD_KEY`, `SCHEDULE_SUBJECTS`, `COMPASS_DIRECTIONS`, `HEMISPHERES`. `import { USE_KINDS } from "@chanmeng666/archlang"` type-checked, but in Node failed to link (`SyntaxError: … does not provide an export named …`) and through a bundler or a namespace import was `undefined`, because `src/index.ts` re-exported `ast.ts` with `export type *`: the declaration bundler (tsup's rollup-plugin-dts) emits value declarations reached through `export type *` as value exports, while the JS bundle drops them. The tables are frozen (`Object.freeze`), since they are now reachable by consumers. Additive; no other `ast.ts` value became public, and `compile()`, `describe()` and `lint()` are unchanged.

### Shipped alongside

- **`@chanmeng666/archlang-mcp` 0.2.48**, re-pinned to `^1.65.0`: its `lint` and `validate` tools add `overprint` to a `W_ANNOTATION_OVERLAP` warning (none on an older core), and the baked spec and capabilities follow this core.
- **VS Code extension 0.53.0** (`editors/vscode/CHANGELOG.md`): rebundles this core.
- `@chanmeng666/archlang-3d` is unchanged at 0.9.0, `@chanmeng666/arch-plan` at 0.1.2 (the `<arch-plan>` element served from archlang.uk loads this core) and `@chanmeng666/archlang-font-cjk` at 1.0.0.

## [1.64.0] - 2026-11-18

One command-line change is breaking: `arch fmt` exits 2 on a plan it cannot parse, where it exited 0 (below). The language and the library API break nothing, but four behaviours move, each listed below: a piece placed `against` with no `size` on a grid now warns `W_GRID_SNAPPED` (it snapped silently), so a strict lint can newly fail; `validateIntent()` judges area bands on exact areas, so a verdict can move either way; a very long statement placed on many storeys can now reach `E_STEP_LIMIT`; and `format()` no longer rounds a number literal to 0.001. **New code:** the error `E_INTENT_INFEASIBLE`, a brief whose numbers cannot all hold. **New form:** a `door`'s or `window`'s kind word may come among the clauses after its placement, on the statement's own line. **New output:** `related`, `instance` and `component` on a diagnostic's JSON, `parsed` on `fmt --json`, `conflicts` on an `E_INTENT_INFEASIBLE` violation in `validate --intent --json`, and `totals.floor_area_all_levels_m2` in `describe()`. **New API:** the exported type `RelatedSpanJson`, `RelatedSpan.file` and `IntentViolation.conflicts`. On a multi-storey plan, the caption, `<desc>` and the `arch describe` header now state the whole building's area.

### Breaking

- **`arch fmt` now exits 2 on a plan that does not parse (it exited 0)**, breaking for scripts that relied on exit 0 (card AF6, backlog M.8). It still refuses such a plan rather than rewrite it: the source comes back verbatim on stdout, and `fmt --write` leaves the file untouched. What changed is that the refusal is said. `--json` now gives `ok: false`, the new `parsed: false` and the parse `diagnostics`, with every key it gave before (`source_hash` included). Human mode prints one line on stderr (`✗ plan.arch not formatted: 1 parse error, the source is unchanged (archlang validate lists them)`), or nothing under `--quiet`. A plan that parses gets `parsed: true` in `--json`, and its exit code and output are unchanged.

### Fixed

- `validate --intent`, `score --brief` and `validateIntent()` judge a floor-area band (`totalAreaM2`, `roomsInclude[].areaM2`) on the exact floor area, to a whole mm², instead of the 2 dp figure `describe()` prints (card RM9.1). The exact area is read back from each room's geometry in the summary (`floor_polygon`, `floor_circle`), so a summary read back from JSON is judged exactly too. This moves verdicts both ways. A total exactly at a band edge now passes where its printed figure was over it: five rooms of exactly 40.000 m² failed a `max` of 40 as "total 40.01 m² outside [0, 40]", because the band read `describe()`'s total, the sum of the rounded room areas. A figure that rounds onto the edge but is past it now fails where it passed: one room of 4040 x 9901 mm (40.00004 m², printed 40) fails a `max` of 40, and a `min` fails a figure just under it that rounds up. Where the printed figure alone would contradict the verdict, the total's detail prints the exact one in full ("total 40.00004 m² outside [0, 40]"). A figure a caller replaced is judged as printed. `grossInternalAreaM2` is still judged on the printed figure, since the summary carries no unrounded source for it. `describe()` is unchanged and still prints 40.01 and 40.
- On a plan of two or more storeys, `describe()`'s `caption`, each page's accessible `<desc>` and the `arch describe` text header state the whole building's floor area, where they stated the lowest storey's as the total (card RM9.2): `"Two-storey house" — a 2-level floor plan, 7 rooms, 112 m² total; level 1 "Ground floor" (3 rooms, 56 m², 3 doors, 2 windows; entrance via front): Hall (15.4 m²), …`, and `Two-storey house — 2 levels, 7 room(s), 112 m²; level 1 "Ground floor": 3 room(s), 56 m²` (`--level 2` names level 2). Every figure of the storey (its rooms, area, doors, windows and entrance) sits inside its level's clause, named when the level has a name, so nothing after the opening clause reads as the building's. `describe --json` adds `totals.floor_area_all_levels_m2` on the top-level totals, after the building's gross internal area keys: the storeys' figures summed, as printed. No other key changes. A single-storey plan, and a plan with one `level` block, is byte-identical.

### Added

- `validate --intent`, `score --brief`, the MCP `validate` and `score` tools and `validateIntent()` report a brief whose numbers cannot all hold as one new error, `E_INTENT_INFEASIBLE`, listed before every other violation (card RM9.3). Before any plan is read, the intent contract's per-room area floors (each times its `count.min`) are added up against its `totalAreaM2` ceiling, and the message writes the sum out: `3 "bedroom" × at least 12 m² = 36 m² + 1 "living-room" × at least 10 m² = 10 m² + 1 "bathroom" × at least 3.5 m² = 3.5 m² = 49.5 m² of rooms, above the total floor area of at most 40 m²`. Its feedback says which numbers to relax; it has no fix, since no edit to the plan clears it. It is raised only with that arithmetic: a contract it cannot prove impossible gets none (three 12 m² bedrooms in 40 m², with no floor stated for the other rooms, is not reported). The band misses it causes are still listed after it, and `ok`, `satisfied`, `total`, the subscores and the score are unchanged. Every number in the message is printed exactly as written, and its products and sum are exact. It is a `brief`-stage finding (`validate --stage brief` shows it). `IntentViolation` gains an optional `conflicts` (the intent paths), which `validate --intent --json` appends to that violation only. The derivation is the eval's `proveInfeasible`, moved into `src/intent-feasibility.ts`; it now also multiplies a plan-wide room floor by the rooms the concepts require (`{total ≤ 12, every room ≥ 5, exactly 3 bedrooms}`, backlog M.15) and calls a sum a conflict only when it passes its ceiling by more than 0.005 m² per counted room plus 0.005 m², the bound of `describe()`'s display rounding, which a plan's total can fall back to (so three exactly 12.004 m² bedrooms in a total judged at 36.00 m² against 36.005 are not called impossible, nor 0.1 × 3 against 0.3). No eval score or corpus derivation moves.
- A diagnostic's related locations, and the placed instance and component it came from, reach the JSON every tool reads (card AF1, backlog M.15). `diagnosticToJson`, and with it `--json` on `compile`, `lint`, `validate` and the other commands, both MCP servers and the playground, adds `related` (each `{ message, line, col, span }`, or `{ message, span, file }` for a location in an imported module, like rustc's secondary spans), `instance` and `component`, only on a diagnostic that carries them and after its other keys (`rule` stays last), so every other diagnostic prints the same bytes as before. Until now only `arch compile`'s text output showed them. The VS Code language server gives them as `relatedInformation`. A duplicate id (`E_DUP_ID`) now points at the other statement that declares it ("first declared here", or "also declared here" when that statement comes later in the file). A related span carries its own `file` (`RelatedSpan.file`), so the "placed here" note on a diagnostic from an imported component's body is shown framed in the compiled source, where it was printed as an offset into the module. A note that names another element (the nearest wall of a door, window or opening off its wall, the open edge of `walls from rooms`) is left out when that element is written in another file, where it pointed at the wrong file's bytes.
- A `door`'s or `window`'s kind word may also come among the clauses after its placement, in any order with them (backlog EV.8): `door id=d on w at 50% width 900 sliding`, `door … swing in hinged` and `window … width 900 casement` now parse, where each was `E_PARSE: Unknown statement "sliding"` (or `"hinged"`, `"casement"`). The door or window is the one the kind written straight after the keyword gives, so it draws, describes and lints the same, kind-dependent clause checks (`E_DOOR_KIND_CLAUSE`, `E_WINDOW_KIND_CLAUSE`) see the kind wherever it is written, and `arch fmt` prints it after the keyword. A second kind word, before `on` or among the clauses, is `E_DUP_CLAUSE`. It is read only on the same line as the word before it: a kind word that starts a line is the next statement, as before (`sliding door id=d2 …` after a door is still `E_PARSE: Unknown statement "sliding"`, and `hinged` there keeps its hint), and one that begins a statement (`sliding = 2`, `casement(1)`) still does. A plan that parsed before parses to the same tree (`test/clause-order-byte-identity.test.ts`). The spec's clause-order sentence and the GBNF grammar say so.

### Changed

- `arch fmt` (and `format()`) no longer rounds a number literal to 0.001 (backlog M.8). It prints each literal in the shortest form that reads back as the same number: `room at (0.0004,1.0005)` now formats to `at (0.0004, 1.0005)`, not `at (0, 1.001)`. A formatted plan therefore compiles to the same drawing, facts and findings as the plan it came from. Every literal with three decimals or fewer prints as before, and `fmt` output over every tracked `.arch` file is byte-identical. `repair`, `finish`, `fix` and the importers still print the numbers they compute to 0.001.
- The playground's compiler chunk no longer carries `lint()` and its rules, which only the editor runs (card EB.2). The embed page loads about 49 KB gzip less JavaScript (350,995 B to 301,504 B). On the main playground page the compiler chunk is as much smaller, but a first use also loads the header actions and the compile job, which now import `lint()` from the core's lazy chunk, so a first use loads about 12.5 KB less (486,181 B to 473,646 B): edit mode's share of the core (completion, the intent panel, takeoff) now loads with edit mode instead. A second build-only entry, `src/first-use-path.ts` (not a package export, not in the tarball), splits the built core for this; `dist/index.js` exports the same values from the same code.
- A piece placed `against` a wall or a room edge with no `size` now reports a catalogued footprint that the plan's `grid` moved, with `W_GRID_SNAPPED` naming the "catalogued size" as `at` and `in` already did (backlog CO.1); it was snapped silently. The drawing does not change. A side the grid takes to 0 (a 50 mm deep `mirror` on `grid 200`) is that warning naming the side, not an error, so a plan that compiled still compiles; a written size that snaps to 0 stays `E_FURN_SIZE`. Seven examples write the snapped size out and stay warning-free, drawn as before. `finish` writes no sizeless `against` piece that would now warn: on a gridded plan it leaves out a piece whose catalogued footprint is off the grid (one plan in the test corpus, `test/main-entrance-fixtures/n7-back-hall.arch`, loses its fridge, 600 x 650 on `grid 100`).
- The step budget now charges a fix that re-prints a long statement on every storey. A door, window, opening or `dim` statement longer than 256 source bytes now spends `1 + length` steps each time its fix text is built (once per storey and once per `paper` pass), and so does a hinged door's flipped text and a `dim`'s swapped text, which are built whether or not a diagnostic fires. Before, the first build per storey was free. A component holding a very long such statement (tens of kilobytes) and placed by a few hundred `level`s now stops at `E_STEP_LIMIT` in about a second, where it ran for tens of seconds. Shorter statements spend exactly what they did, and every shipped example compiles to the same bytes and steps.
- The MCP registry manifest (`packages/mcp/server.json`) carries a `title` (ArchLang) and two `icons`, the plum app icon (SVG) and the 180 px touch icon (PNG), both served from archlang.uk, so registry readers can show a name and an icon. They reach the registry with this release.
- The Claude Code plugin (`plugins/archlang/`) connects to the hosted MCP server, `https://mcp.archlang.uk/mcp` (HTTP, no sign-in, rate-limited), where it started the local one with `npx -y @chanmeng666/archlang-mcp@<version>`: Anthropic's plugin directory refused 1.63.0 because it accepts a local MCP server, and any file that is not Markdown, text, JSON, YAML or an image, only from a Verified organization. The plans the plugin's MCP tools compile are therefore sent to `mcp.archlang.uk` ([privacy](https://archlang.uk/privacy)); the skills still drive the local CLI, which sends nothing. For the local server instead, `claude mcp add archlang -- npx -y @chanmeng666/archlang-mcp` and disable the plugin's. The folder's portable `mcp.json`, which GitHub Copilot CLI and other Agent Plugins clients read, names the hosted server too (it was the local one); the OpenAI ZIP already did. The folder gains a `README.md` saying what the plugin runs and sends, and ships the licence as `LICENSE.txt`.
- archlang.uk: URLs that older copies of the docs linked to now redirect (301), some reported as 404 by Search Console and the rest found in review: `/examples/museum-wing.arch`, `/examples/museum-wings.arch`, `/brand/README`, `/dataset/CARD`, `/dataset/README`, `/eval/README`, `/CHANGELOG`, `/CHANGELOG.html` and `/CHANGELOG.md` to the file on GitHub, `/schemas/plan.schema.json` to `/plan.schema.json`, and `/playground`, `/playground/`, `/playground/index` and `/playground/index.html` to the playground.
- The Cursor plugin moves to its own folder, `plugins/archlang-cursor/` (manifest, `rules/archlang.mdc`, the skills, and a `mcp.json` that still starts the local server), named by a new root `.cursor-plugin/marketplace.json`. Nothing changes for Cursor users: a local copy of the old folder keeps working; copy `plugins/archlang-cursor/` to `~/.cursor/plugins/local/archlang` to refresh it.

### Shipped alongside

- **`@chanmeng666/archlang-mcp` 0.2.47**, re-pinned to `^1.64.0`: the registry manifest (`server.json`) carries a `title` and two `icons`, and the baked spec and capabilities follow this core.
- **VS Code extension 0.52.0** (`editors/vscode/CHANGELOG.md`): rebundles this core and shows a diagnostic's related locations in the Problems panel.
- `@chanmeng666/archlang-3d` is unchanged at 0.9.0, `@chanmeng666/arch-plan` at 0.1.2 (the `<arch-plan>` element served from archlang.uk loads this core) and `@chanmeng666/archlang-font-cjk` at 1.0.0.

## [1.63.0] - 2026-11-17

Nothing is breaking in the language or the API. **New code:** the error `E_DUP_CLAUSE`, a clause (or `id=`) written twice in one statement. **New forms:** the clauses after a statement's placement come in any order, `id=` may follow the kind word of `furniture`, `door`, `window`, `outdoor` and `wall`, and a piece with a catalogued footprint may leave out `size` under every placement, so with `size` left out `E_FURN_SIZE` now fires only for a kind with no footprint. A plan that compiled before parses to the same tree and compiles, describes and lints as before, except for the two drawing changes below (a `winders` landing's walking line, now the arc the lint counts, and `style wall { fill }` / `{ hatch }`, now drawn) and one budget change: a door, window or opening fix rebuilt in a loop is now charged to the step meter, so a loop of off-wall doors can stop at `E_STEP_LIMIT` where it ran on before. **API:** `ParseCtx` gains `diag` and `failAt` (the parser supplies both; nothing a plugin implements changes), and `HatchSpec` an optional `ink`. No new runtime export: `PLAN_SETTING_KEYWORDS` and `LEVEL_MIX_STAYS_OUTSIDE` (`src/ast.ts`) reach only the type surface, through `export type *`. No new output field: Plan JSON, `describe()` and `lint --json` keep their shapes. No new sheet-level statement: nothing here adds a statement; `style wall` draws on the walls' poché and its legend swatch. Also new: `W_UNKNOWN_FURNITURE`'s `arch fix --unsafe` fix, hints for `offset`, `hinged` and an outdoor word after `uses`, `arch fmt` quoting every string with the language's escaper, `E_LEVEL_MIX` naming every plan-level form, LSP rename reaching an assignment's target, the playground's keyboard Rooms control, and the hosted MCP viewer on ext-apps 2.1.0.

### Added

- The clauses after a statement's placement come in any order, each once (card CO-1), in `room` (a `strip`'s rooms included), `furniture`, `door`, `window`, `opening` and `outdoor`: `furniture bed at (500,500) rotate 90 label "Bed" size 1500x2000` is the piece `… size 1500x2000 label "Bed" rotate 90` was, and a room's `size` may follow its `label`. `id=` may also follow the kind word of `furniture`, `door`, `window`, `outdoor` and `wall` (`furniture bed id=b1`, `door double id=d1`, `wall exterior id=w1`), which spec rule 6 used to list as a parse error. **New code:** the error `E_DUP_CLAUSE`, a clause (or `id=`) written twice, reported with the span of the second and a related span on the first, the first kept. A plan that parsed before parses to the same tree, its key order included: `test/clause-order-byte-identity.test.ts` pins every example's parse and its SVG, `describe()`, `lint()` and diagnostics against `main` before the change. Out of the old order, a clause word followed by `=` or `(` still starts its own statement (`size = 3`, `rotate(1)`), as it always did; `E_UNKNOWN_COMPONENT` on such a call now hints to drop the parentheses. A statement missing a clause it needs (a rectangle room's `size`, an opening's `width`) is still one `E_PARSE`, now spanned on that statement and naming it, with what stood in the clause's place (`Room "a" has no \`size <W>x<H>\`: expected "size" but found "uses"`) and that token's hints; the statements after it read exactly as they did (a `wall` statement after `door at (x,y)` with no `width` stays a wall). The GBNF grammar (`grammars/archlang.gbnf`) renders the same order-free clauses and post-kind `id=`, from the same lists. **API:** `ParseCtx` gains two members: `diag(d: Diagnostic)`, for an element's parser to report a catalogued diagnostic and keep parsing, and `failAt(msg: string, span: Span)`, `fail` reported at a span (a whole statement) with the current token's hints. `fail` itself is unchanged. The parser supplies both, so a plugin's `parse` may call them and nothing it implements changes.
- A piece with a catalogued footprint may leave out `size` under every placement (card CO-2), not only under `against`: `furniture wc at (1000,1000)`, `furniture wc in bath centered` and `furniture wc in bath anchor right` now compile, where they were `E_FURN_SIZE`. `against` reads the footprint as along × depth, as before. `at` and `in` take a plan W×H, so they read it at the piece's quarter-turn: back north at `rotate 0` (a WC is 400x700), its sides swapped under a written `rotate 90` or `270` (700x400), and under `in <room> anchor <edge>`, for a kind whose facing means something and that no `rotate` or `facing` turns, laid along the one edge the anchor names that has a wall behind it, with the rotation derived from it as before (`furniture wc in bath anchor right` on a walled edge is the 700x400 WC at `rotate 90` that `size 700x400` writes). With no walled edge, or a corner walled on both edges, the anchor takes the footprint at `rotate 0` and derives the rotation from its shape as it does for a written size; `facing` reads the footprint at `rotate 0`. Under a `grid`, `at` and `in` snap the footprint as they snap a written size and say so (`W_GRID_SNAPPED`, naming the "catalogued size"); a side the grid takes to 0 is `E_FURN_SIZE`, which quotes the catalogued and the snapped size. `against` still snaps it silently, as before (backlog CO.1). Each default draws, describes and lints as the same statement with that `size` written out, except for byte spans and, under a grid, `catalogued size` where the written one says `size`; the diagnostics come in the same order (`test/footprint-any-placement.test.ts`, for every family and alias with a footprint, under each placement form, with and without a grid; a footprint the grid zeroes is checked on its own). The spec's furniture line names which kinds an `anchor` lays along its walled edge, derived from the same predicate, and `test/fixture-classifier-drift.test.ts` compiles that sentence as written. `E_FURN_SIZE` now fires only for a kind with no footprint, and says why instead of "no default footprint for …": `a sofa has no catalogued footprint to default to`, or `"hammock" is not a catalogued fixture`, with a hint on what to write. The spec's furniture line, the `context --level starter` text, the LSP completion detail and `E_FURN_SIZE`'s explanation say the same. A plan that compiled before compiles identically: the same test pins every example's SVG, `describe()`, `lint()` and diagnostics against `main` before the change. One pinned plan that already raised `E_FURN_SIZE`, `test/resolve-order/rooms-and-walls-diagnose.arch`, moves by that message and its hint alone.
- `W_UNKNOWN_FURNITURE` offers the kind it names as a fix (backlog U.3): the statement re-printed with that kind, `maybe-incorrect`, so `arch fix --unsafe` (and `applyFixes` at that tier) applies it and plain `arch fix` never does. The word may be a piece of your own, the auto id follows the kind (`Sofa_1` becomes `sofa_1`), and a kind can change what the piece accepts (a symmetric `table` refuses `facing`). The diagnostic's message, span and every plan's output are unchanged; the parse tree is unchanged.
- `offset` or `hinged` written where a statement starts (live runs: a clause cut off from its statement) keeps its `E_PARSE` "Unknown statement" message and span and now carries a `= help:` hint (card EV.4): `offset` names the forms that take it (`furniture … against wall <id> offset <mm>`, `against <room>.<edge> offset <mm>`, `dim … offset <mm>`, `keep offset …`) and how an opening or an anchored piece is moved instead; `hinged` says it is a door kind written after `door` and that the hinge side is `hinge left|right`. Valid programs, including ones that name a variable, loop variable or component `offset` or `hinged`, are unchanged.
- An outdoor word after `uses` (backlog U.6, RR.5, RR.13): `room … uses balcony`, any other `outdoor` kind, `terrace` (drawn as `outdoor balcony`) or `garden` (`outdoor lawn`), read case-blind, now names the element that draws it in the `E_PARSE` it raises (`"balcony" is not a room use: draw it as its own \`outdoor balcony\` surface outside the room`), in a `room` and a `strip`'s rooms alike. After a valid list on the same line (`uses living balcony`) the room is kept and the hint rides the error the word already raised where the next statement should start, its message and span unchanged. The same word anywhere else (an assignment, a component call, a plugin keyword) parses as before.
- The playground opens a room's facts card from the keyboard (backlog PG.1): a "Rooms" control in the drawing's lower-right corner, out of sight until it has the focus as a skip link is, lists the storey's rooms from `describe()`; each opens the same card with the focus, and Escape returns it to the control. Pointer behaviour is unchanged. The example pages' "What this plan uses" table gains a `style` row, linked to a new "Per-element styles" section of the language reference.

### Changed

- A block `stair`'s walking line turns over a `winders` landing on a quarter arc of radius `width / 2` round the landing's inner corner, where it was one straight chord between the two flights (backlog ST.2). The arc is the length `W_STAIR_TOO_STEEP` already counts the winders' goings on (about 0.785 × `width`; the chord was 0.707), so the drawing and the lint now read one length. In the SVG that stretch is a `<path>` where it was a `<line>`, one per winder landing. Only a plan that writes `winders` draws differently, and its `describe()` and diagnostics do not move (`test/block-stair-winders-walking-arc.test.ts`), except that the arc is a room-label obstacle where the chord was not, so a label near the landing's inner corner may place differently (and the drafting-layer `W_ANNOTATION_OVERLAP` with it); the flight that carries the break line is chosen as before.
- MCP (`@chanmeng666/archlang-mcp` and the hosted server): the `describe` tool's description names both room areas: `area_m2` on the wall centrelines and `net_area_m2`, the floor no wall stands on, absent when it cannot be computed exactly, and their totals `floor_area_m2` and `net_floor_area_m2`, which is absent when any room's net area is. The tool's output is unchanged.
- The hosted MCP server's plan viewer is built with `@modelcontextprotocol/ext-apps` 2.1.0 in place of 1.7.5 (card RM5.4). Both speak the same MCP Apps protocol (2026-01-26): the tools, the resources, the viewer's `text/html;profile=mcp-app` resource and its metadata are unchanged, and the viewer sends a host the same messages. The page grows from about 517 KiB (112 KiB gzipped) to 661 KiB (149 KiB gzipped), the size of the SDK client that 2.x builds on. The npm MCP server does not use ext-apps and is unchanged.
- Tooling: `npm run train` (`scripts/merge-train.mjs`) lands several reviewed pull requests with one full CI run. It cuts a `train/<UTC stamp>` branch from `main`'s tip, merges each pull request's reviewed head into it, resolves generated artifacts and `CHANGELOG.md` by `sync:main`'s rules, drops a pull request with any other conflict, and opens one pull request against `main`; a `train/` pull request runs every CI leg, Node 18, Node 20 and Windows included. `--land` merges it only when its own run passed and every member's head and review are still the ones recorded; `--abandon` closes it. The push to `main` that lands a train is proven (`scripts/ci-proven.mjs`): when the train's run tested the identical tree with every job, the push run skips the work and reports each required check green, naming that run. The scripts are not part of the published package.

### Fixed

- `style wall { fill }` and `style wall { hatch }` now recolour the walls' poché and its legend swatch in the SVG and PNG (backlog WS.5); they were accepted and stored but never drawn. Floor and ground patterns keep the plan's `theme` ink, and `CompileOptions.theme` still wins. A plan that writes neither key compiles byte-identically to before; the PDF export does not read them yet.
- `arch fmt` (and `formatPlan`, which `repair` prints through) now quotes every string with the language's own escaper (backlog M.21, N.4): the plan name, level names, zone labels, import specs, every title field, `accTitle`/`accDescr`, `theme from` and theme and style values were written with `JSON.stringify`, whose `\t`, `\r` and `\uXXXX` the lexer reads back as other text. A tab, CR, control character or lone surrogate in one now reads back as itself, and a space or tab before a raw CR, U+2028 or U+2029 in a string or comment is no longer stripped as trailing whitespace. No file without such a string or comment moves: `fmt` output over every tracked `.arch` file is byte-identical to before. A comment now drops every trailing CR, not one, so `fmt` is a fixed point on a CR CR LF line, and the trailing-blank strip is linear in a long blank run (backlog RR.17).
- The playground's room tooltip and facts card pick a room by its shape (`floor_polygon`, `floor_circle`), not its bounding box (backlog PG.2): on an L, a trapezoid or the rotunda, a point inside the box but outside the room no longer opens that room's card. The smallest containing room still wins, and equal rooms tie to the earlier one.
- `E_LEVEL_MIX`'s message and its catalogued fix name every form that may stay outside the `level` blocks (backlog N.2, RR.3, RR.11): the full settings list, held to the parser's by a test (`height`, `notes`, `accTitle`, `accDescr`, `theme`, `style` and `sheet text` were missing), `keep stacked` and a plan-level `section` mark. The language reference's Levels list says the same.
- `E_DRAWING_LIMIT`'s catalogue entry names its second trigger, `notes` that wrap past the notes cap, and its fix says to shorten them (backlog RR.4).
- LSP rename reaches the target of an assignment (backlog M.11): renaming `x` in `let x = 1000` also rewrites the `x` of `x = x + 1000`, and renaming from that target reaches the same sites.
- A door, window or opening fix that re-prints its statement is built once per statement and charged to the step meter for every build after the first (backlog RR.1, RR.9, RR.10), as `W_UNKNOWN_FURNITURE`'s is charged for each of its builds: a loop of such statements rebuilt it on every pass for free. A plan with one such diagnostic per statement spends the steps it did; a loop of off-wall doors can now stop at `E_STEP_LIMIT` where it ran on before.

### Shipped alongside

- **`@chanmeng666/archlang-mcp` 0.2.46**, re-pinned to `^1.63.0`: the `describe` tool's description names `area_m2` and `net_area_m2` and their totals (its output is unchanged), and the README's link to the language reference's operability section is fixed. Its baked `spec.llm.md`, `llms-full.txt` and GBNF grammar are this release's: order-free clauses, `id=` after the kind word, `E_DUP_CLAUSE` and a catalogued footprint under every placement; the Plan JSON schema is unchanged.
- **`@chanmeng666/archlang-3d` 0.9.0** (its own `CHANGELOG.md`): a new entry, `@chanmeng666/archlang-3d/glb`, writes a plan's GLB bytes in a browser without Node or bundler configuration, and `view`'s no-browser path no longer leaves its scratch directory behind. Its core peer range stays `^1.61.0`.
- **VS Code extension 0.51.0** (`editors/vscode/CHANGELOG.md`): rebundles this core.
- `@chanmeng666/arch-plan` is unchanged at 0.1.2; the `<arch-plan>` element served from archlang.uk loads this core. `@chanmeng666/archlang-font-cjk` is unchanged at 1.0.0.

## [1.62.0] - 2026-11-15

Nothing is breaking in the language or the API. One Plan JSON document changes for existing plans (the `sill` change below). **New code:** the warning `W_LABEL_PIECE_MISSING`, a room whose label names a piece the room does not hold; no example plan raises it. **New exports:** `lintReport` (the `arch lint --json` document as data) with the types `LintReport` and `LintReportOptions`, and the Plan JSON types `OutdoorJson` and `FenceJson`. **New output fields:** Plan JSON's optional `outdoor[]`, `fences[]` and `rooms[].floor`, under the same schema `$id` and `version: 1`, written only on a plan that has them; four new `dropped` rows (`auto id`, `place`, `outdoor order`, `fence order`); and `faces_omitted: "plan-budget"` in the quantities facts. **A Plan JSON change for consumers:** a plan with a `height` and a window whose sill the source did not write used to get that window's resolved `sill` (900 mm by default) in its document, and now gets no `sill` key on that window. The field was always optional, and a missing `sill` reads back as the default. No new sheet-level statement: nothing here draws. Also new: the public check set (`test/check-set/`), whose default column holds only cases a `V` or `S-full` number decides as far as rules cite the numbers they read (a rule that reads an uncited `convention` number still puts its case there), and the hosted `POST /check` on `mcp.archlang.uk`; and, in the 3D preview, contact shadows that stop at a narrow slot.

### Added

- Plan JSON carries the ground and the floor (card RM3.1, first half; PS0.21): three optional keys, added under the same `$id` (`https://archlang.uk/plan.schema.json`, `version: 1`) as `GOVERNANCE.md` § Compatibility and deprecation allows, so every existing document stays valid. `outdoor[]` holds each `outdoor` surface (`id`, `kind`, the extent, the `polygon` ring, `label`, and a balcony's `rail` only where the source wrote the clause, `[]` for `rail none`); `fences[]` holds each `fence` (`id`, `style`, `points`, `closed`); `rooms[].floor` holds a room's `floor <pattern>`. They are written only on a plan that has them, so a plan with none writes the document it wrote before, except for the `sill` change under Fixed, which changes the document of a plan with a `height` and a window whose sill the plan did not write; `compile --from-json` writes them back as the statements, and `schemas/plan.schema.json` describes them. A ground surface is still no room: it is in no `rooms` row, area total, `edges` or `input_graph` fact. `dropped` no longer reports `floor`, `outdoor` or `fence` (the three words stay in the `PlanJsonDroppedClause` type, which only grows). `examples/courtyard-family.arch`, whose `walls from rooms` needs the `outdoor` cover of its courtyard, now comes back from Plan JSON as a plan that compiles. New type exports: `OutdoorJson` and `FenceJson`, beside `RoomJson` and `ColumnJson`.
- `dropped` reports four more things the document does not carry. `auto id`: a wall, room, door, window or piece written without `id=` gets the id the resolver made written into the document, so in the plan that comes back that id counts as written, and a lint hint that names only written ids names it (`W_BALCONY_NO_DOOR`'s "the 1500 mm window" becomes "window `window_1`"). Most plans report it. Also `place` (an instance exported flattened, under dotted ids no source can declare; one carried as `components`/`instances` is not reported), `outdoor order` (a surface written before a room comes back after the rooms) and `fence order` (a fence written before a piece or a column comes back after them). `compile -f json` prints a note for each, as for the others. A balcony's rail is drawn on the furniture pass but in a CAD layer group of its own, which the SVG opens at the balcony's tint, before any piece's group, so where the balcony is written relative to furniture and fences changes no byte, and it is not reported.
- The round-trip law `test/plan-json-roundtrip-law.test.ts`: every shipped example in scope, through `-f json` and `--from-json`, compiles to byte-identical SVG, `describe()` and `lint()`. Two exceptions: `freedom`, which records how each position was written, is compared whole only on a plan that writes every position as a number, and otherwise as its totals and the elements it names; and the source `span`s of each lint diagnostic and each fix edit are left out. Plans written with each new key are held the same way. Its scope table, `test/tables/plan-json-scope.ts`, lists every statement and clause with what Plan JSON carries of it, and the test holds it to the words `dropped` can report.
- The public check set (card CR10, `test/check-set/`): cases judged pass or fail, each a plan that must report one lint code and a twin, differing only in the fix, that must not. `check-set.json` lists them and `node test/check-set/run.mjs` runs them through `archlang lint --json` (`--arch "<command>"` for a built or installed CLI, `--url <POST /check URL>` for the hosted one, `--opt-in` to add the opt-in column), exiting 1 when a case fails; the README has a GitHub workflow that builds the CLI from the same checkout and runs it, and says what lint skips (a plan that does not parse or resolve, no `site`, no `level`, no `height`). A passing case says a rule reports the defect it was written for, not how many defects lint finds in a plan someone else wrote: on 1.60.0, six briefs produced plans with 57 defects; the final lint reported 8 of them (and 1 in part). The default and opt-in columns take one case per code from the defect corpus, leaving out a code whose every case rests on a number graded `S-secondary` or `M`; a case whose finding cites a number graded `convention`, `S-secondary` or `M` is in the opt-in column, which runs only when asked for, so the default column holds only cases a `V` or `S-full` number, or none, decides, but only as far as rules cite the numbers they read: a rule that reads a `convention` number without citing it puts its case in the default column all the same, as `test/check-set/README.md` says. For example, `W_SEAT_FACING_AWAY` reads `seatTableReachMm` and `W_FLOOR_UNASSIGNED` reads `minFaceCoverRatio`; these two are examples, not the full list. The cross-jurisdiction column adds plans of its own, each run under `uk-residential-advisory`, `cn-residential-advisory` or `accessibility-advisory` and decided by a key that profile sets and the provenance table grades `V` or `S-full`; the default ruleset does not report their code, and no number moves into it. `us-residential-advisory` has no case, its numbers being second-hand. `test/check-set.test.ts` judges every case and holds each column to its sources.
- The hosted MCP server answers `POST /check` (`mcp.archlang.uk/check`): a plan, as `{ "source", "profile"?, "strict"? }` JSON or as the plain body with `?profile=` and `?strict=1`, linted, answered with the document `arch lint --json` prints for it, `rule` included. It reads no `import`, is capped like a tool argument (`E_INPUT_TOO_LARGE`), and has its own per-address rate (`RATE_CHECK`, 600 a minute, `E_RATE_LIMITED`). Each check counts one data point, `check` and the profile name.
- New export `lintReport(source, { profile?, strict?, world? })`, with the types `LintReport` and `LintReportOptions`: the `arch lint --json` document as data, the same keys in the same order, so `JSON.stringify(report, null, 2)` plus a newline is the CLI's stdout (held by `test/lint-report.test.ts`). `arch lint` now takes its diagnostics from the same code; its output is byte-identical over the examples and the defect corpus, under the default ruleset and `--profile uk-residential-advisory --strict`.
- The warning `W_LABEL_PIECE_MISSING` (card RM1.2c): a room whose label names a catalogued piece, by its family name or an alias, that the room does not hold. "Desk Nook" with no desk in it is reported; "Bedroom" names no bed, because words match whole. A word the use vocabulary reads as the room's own name (`bed`, `bath`, `shower`, `pantry`, `plant` and the rest) is not read, so "Bed 2" and "Plant Room" stay silent, and neither is a word for a place or the landscape (a family the catalogue now marks `place`: a pool, a tree, a rock, a gazebo, a shed), so "Palm Court" and "Pool House" stay silent; nor is the label's head noun ("Desk 2"). The words after `with` and inside parentheses are read as pieces, by the last word of each phrase ("Lounge with Piano", "Utility (Washer)"; "Room with Swing Door" names no swing), and a piece the label negates is not read ("Bedroom (no TV)", "Store (ex-Piano Room)", "Bedroom (TV-free)"). A piece counts when its footprint centre is on the room's floor, on its own storey, and a piece that does another's job, or a more specific piece named after it, counts for it (a `reception_desk` is a desk, a `tv_unit` a TV). A piece `W_ROOM_MISSING_DEFINING` or `W_ROOM_NO_FIXTURE` already reports is left to them. The hint quotes checked statements that place the piece (in an empty room, with the pieces that define its use, so pasting raises nothing new), or says to change the label. No example plan raises it.

### Fixed

- `describe --facts quantities` and `arch takeoff` now charge a storey's wall face lengths to the storey's net-area total, after every room's area and net perimeter (card RM1.3d, the residue of U.22): the faces' pair tests and boundary walk were held only to their own caps before. Past the total the storey reports `faces_omitted: "plan-budget"` (a new value) and no `length_face_mm`, so the walls never take a room's share. No shipped plan comes near the total, and over the corpus every output is byte-identical.
- `W_ROOM_VIA_PRIVATE` walks a balcony as the reachability rule walks it (card RM1.3d): on a storey reached by a shaft, a room whose only way in crosses a balcony from a bedroom is now reported as reached through that bedroom. Before, the rule's walk never crossed the outside, so it found no route to such a room and said nothing, while `describe().access` and `W_ROOM_UNREACHABLE` counted it reached. The walk is shared, so it can also make a warning go silent: a room with a second way in across a balcony is no longer reported as reached only through the bathroom, bedroom or WC on its other way, and `W_WET_ROOM_DOOR`'s passage warning, which stays silent where `W_ROOM_VIA_PRIVATE` reports the room behind a wet room, is then reported for that wet room instead. On a storey a shaft arrives on, the same balcony walk also feeds these rules' count of a private room's ways out and the rooms their fix hints and passage hints offer as candidates. A storey with a door from the ground is walked as before. Three walks now take their graph from one helper, `storeyWalkDigraph`: the cross-storey reach (`storeyRoomReach`), the reachability rule and these privacy rules.
- Plan JSON writes a window's `sill` only when the statement wrote one (J16). Under the heights gate it wrote every window's resolved sill, so the plan that came back read a default 900 mm sill as authored, and `W_BALCONY_NO_DOOR` then reported a balcony beside such a window that the original plan did not. A plan with no `height` writes no `sill`, as before. A consumer sees this change: in the document of a plan with a `height`, a window whose sill was not written now has no `sill` key, where it used to have the resolved value. The key was always optional.

### Shipped alongside

- **`@chanmeng666/archlang-mcp` 0.2.45**, re-pinned to `^1.62.0`: no tool changes; the `compile` tool's Plan JSON output carries the new keys and `dropped` rows through the core, and its baked `spec.llm.md`, `llms-full.txt` and Plan JSON schema are this release's: the schema describes the `outdoor`, `fences` and `floor` keys, and `llms-full.txt` catalogues `W_LABEL_PIECE_MISSING`.
- **`@chanmeng666/archlang-3d` 0.8.1** (its own `CHANGELOG.md`): a contact-shadow band stops at a narrow slot instead of showing beyond the far wall face, the shadows' lookups cost less on long thin plans and many-sided rooms, and its `e2e` script filters both passes. Its core peer range stays `^1.61.0`.
- **VS Code extension 0.50.0** (`editors/vscode/CHANGELOG.md`): rebundles this core.
- `@chanmeng666/arch-plan` is unchanged at 0.1.2; the `<arch-plan>` element served from archlang.uk loads this core.
- The repository root now has a `.mcp.json` naming the MCP server, for MCP directories that detect one (#765); it is not in any npm package.

## [1.61.0] - 2026-11-14

Nothing is breaking. **New code:** the warning `W_STAIR_RISER_TOO_HIGH`, with its ruleset key `stairDrawnMaxRiseMm`. **New words:** the floor words `timber`, `carpeting` and `stone`, the `outdoor` kinds `sand` and `soil`, and sixteen fixture families (39 words with their aliases); a plan that writes none of them compiles, describes and lints byte for byte as before, and the floor and ground words stay usable as names. **New exports:** `winderTreads` and `diagnosticRule` (with `diagnosticToJson`'s optional third argument), and the types `DiagnosticJsonOptions`, `DiagnosticRuleJson` and `RuleSourceJson`. **New output field:** a lint warning raised against a ruleset number names it, as `rule`, in `lint --json`, `validate --json` and the MCP `lint` and `validate` tools; `lint()` itself returns what it did. No new sheet-level statement: the five floor and ground words add legend rows, `sheet text` keys and DXF hatch names, and the sixteen families draw on `A-FURN`, as furniture does. Also new: the drafting stage's north hint, a per-storey total for net internal area, a door onto water that is no way in, and, in the 3D preview, soft contact shadows, the written floor finishes, winder treads and the package's own warnings beside the replay.

### Added

- A lint warning raised against a ruleset number now says which one, in `lint --json` and `validate --json` and in the MCP `lint` and `validate` tools (card RM1.6b): a `rule` key, after every other key of the diagnostic (in `validate --json`, `stage` follows `rule`), holding `profile` (the built-in profile the run used, `null` for none) and that key's row of `lint --rules --json` (`key`, `value`, `units`, `from`, `verification`, `document`, `clause`, `edition`, and `note`/`also` where the row has them). The rule names its key where it raises the warning, so a code that several keys can raise names the one that did: `W_ROOM_TOO_SMALL` on `examples/two-bed.arch` under `uk-residential-advisory` names `minDoubleBedroomAreaM2` (11.5 m², NDSS 10(d), `V`), not the bedroom's per-use floor. A warning no ruleset number drives (a room with no door, a bedroom with no window, two openings overlapping) has no `rule`, nor has one held to several numbers at once (`W_STAIR_TOO_STEEP`'s riser, going and pitch; a bed short of both its length and its width; `W_FLOOR_UNASSIGNED`'s cover ratio and least area; `W_LEAF_ACROSS_DOORWAY`'s approach depth and door width, and `W_STAIR_SIDE_ENTRY`'s gap and door width, which name the depth or the gap only when the doorway is narrower than `minDoorWidthMm`), nor one whose number the caller's own `ruleset` option set. `lint()` returns the same diagnostics as before, and `JSON.stringify(lint(src))` is byte-identical: the reference is kept beside each diagnostic in a `WeakMap`, so a copy, a `structuredClone` or a `postMessage` of a diagnostic loses it, and it is read where `lint()` ran. New: `diagnosticToJson(source, d, { rule: diagnosticRule })` (the third argument is optional; with two, the output is as before), the export `diagnosticRule`, and the types `DiagnosticJsonOptions`, `DiagnosticRuleJson` and `RuleSourceJson`. The existing hint texts, the GB 50096 citations among them, are unchanged. The playground, the web component, the hosted share links and the error card do not attach it. On a core older than this one the MCP shim's warnings carry no `rule`.
- The `lint --rules --json` draft schema now has its `$id`, `https://archlang.uk/schemas/lint-rules/v0.schema.json` (`v0`: still a draft, under `GOVERNANCE.md` § Compatibility and deprecation), and the document's `schema.id` prints it where it printed `null`.
- Sixteen fixture families (card RM8.9), each with its plan symbol and its 3D preview: `wall_ac` (`split_ac`, `air_conditioner`, `ac_indoor`), `condenser` (`ac_outdoor`, `outdoor_unit`, `heat_pump`), `chest_freezer`, `wine_fridge` (`wine_cooler`), `display_cabinet` (`vitrine`, `curio_cabinet`), `folding_screen` (`room_divider`, `privacy_screen`), `daybed` (`day_bed`), `pool` (`swimming_pool`, `plunge_pool`), `garden_gate` (`yard_gate`), `gazebo` (`pavilion`, `garden_pavilion`), `greenhouse` (`glasshouse`) and `wall_art` (`artwork`, `painting`, `picture`), and four planting families (ruling RM-D29): `climber` (`climbing_plant`), `bamboo`, `potted_tree` (`indoor_tree`) and `stepping_stones`. The indoor AC unit and a picture hang off their wall above the cut plane, as a mirror does, so they draw dashed and need a wall; the `climber`'s trellis is wall-mounted; the `display_cabinet` is a tall unit. A `pool` is one object with its coping (`outdoor water` is unchanged), and a `garden_gate` stands in a gap between two `fence` runs (a fence still hosts no `door`). None draws a hand. The 3D preview builds each from its own generator: the AC unit hung at a door head, a picture hung by its top at 1900 mm, a gazebo's hipped roof and a greenhouse's gable as part of the piece, a pool's water at grade (ledgered `pool-water-at-grade`). A plan that names none of the 39 words compiles, describes and lints byte for byte as before, under the default theme and `rendered` (a new byte-identity law, `test/rm89-families-byte-identity.test.ts`).
- Three floor words and two ground kinds (card RM8.7): `room … floor timber` (herringbone parquet), `floor carpeting` (fitted carpet, a fine dot grid) and `floor stone` (coursed stone), and `outdoor sand` and `outdoor soil` (bare earth). Each is a hatch with its own legend row, `sheet text` key and DXF `HATCH` name (`AR-HBONE`, `CROSS`, `AR-RSHKE`, `AR-SAND`, `EARTH`); sand and soil sit on the `paving` tint, on the site and planting layers. Under `theme rendered` a `timber`, `carpeting` or `stone` room is washed in a pale tint of its material (a third of the way from the room colour to the wood, wool or stone furniture tint), so the pattern keeps at least 2:1 against it (ruling RM-D28, ADR 0023's 2026-11-12 amendment); the four older floor words take no wash, no other theme draws one, and an author's single furniture colour drops it with the tints. A floor stays a drawing fact: `describe()`, `lint()` and Plan JSON (`dropped`) read the plan as without it. The 3D preview lays a room in the finish its `floor` word names (`Floor.pattern` in Scene3D; new `FLOOR_WORD_FINISH`, `wordFinish`), with the `uses` default and its ledger entry only where no word is written, and builds sand and soil in their own colours. A plan that writes none of the five words (as a floor, a ground or a `sheet text` key) compiles, describes and lints byte for byte as before, under every theme; the words stay usable as names, and `arch import --from openplan3d` keeps an id spelled `sand` or `soil` as it did. A `sheet text` block may now rename the five words (writing one was `E_PARSE` before), and the message for a mistyped floor word, `outdoor` kind or `sheet text` key lists or suggests from the longer set. The fitted floor is `carpeting` because `carpet` is the `rug` furniture family.
- The 3D preview (`@chanmeng666/archlang-3d`) draws soft contact shadows along the foot of the walls, up their inside corners and round the standing furniture, baked from the geometry (no shadow map). They are the viewer's: the GLB is unchanged, and the limits line under every 3D view now says "the ground and the soft contact shadows are the viewer's". The plan drawing has no shadows and is unchanged.
- `validate --stage drafting` now says when a plan writes no `north`. A plan without `north` still draws a north arrow, pointing up the page, so `next` is an `info` item with no code: the sheet's arrow assumes the top of the page is north; write `north <dir>` to say which way it is, or `north hidden` to draw no arrow. It ranks after every tier that gates and above taste, so `next` names it until it is answered, and the drafting stage is not clean until then. It is no diagnostic: `compile()`, `lint()`, plain `validate`, `ok`, the exit code and the summary are unchanged. A plan that writes any `north` (`north … hidden` included) gets nothing, and `arch fmt` always writes `north up`, which answers it. The parse records where `north` is written (`PlanNode.northSpan`); nothing draws, describes or lints from it.
- The warning `W_STAIR_RISER_TOO_HIGH` (backlog ST.1): the plan draws a flight with one tread per 280 mm of its run, whatever the storey height, and the 3D preview climbs the storey on those treads, so the drawing implies a riser height. Where the plan writes a `height` and that riser is above 220 mm, the stair is reported, with the run that draws enough treads. The 220 mm comes from Approved Document K (2013) Table 1.1, private stair. It is the new ruleset key `stairDrawnMaxRiseMm`: no profile overrides it, and `null` turns the check off. `W_STAIR_TOO_STEEP` passed such flights, because it judges the run and not the treads drawn. A winder landing counts its drawn steps (`winders n` draws n risers where a level landing is one). The hint quotes each flight statement to redraw, as it is and as it becomes (its `at` too, where a block stair's flight grows toward its foot), so pasting it is the fix. A stair `W_STAIR_TOO_STEEP` already reports is not reported twice: that warning's hint then quotes one redrawing that answers both, so pasting it never raises the other. Where the plan writes no `height`, the stair is skipped, and the coverage report says so. `examples/two-storey.arch` (a 2900 mm flight drew 11 risers of about 245 mm up its 2700 mm storey) and `examples/turning-stair.arch` (5 + 5 treads, 12 risers of about 229 mm up 2750 mm) now draw longer flights: 3250 mm, and 1540 + 1530 mm.

- New export `winderTreads(landing, before, after)` (card RM1.2g): the tread lines a `winders <n>` landing is drawn with, the `n - 1` lines from its inner corner that the plan's stair glyph and `W_STAIR_RISER_TOO_HIGH` already use. It is pure and bounded: it returns no line unless `winders` is a whole number from 2 to 8, the range the resolver admits, so at most 7. The 3D preview cuts the landing's tapered treads on these lines. `W_STAIR_RISER_TOO_HIGH`'s explanation (`arch explain`, `docs/error-codes.md`) no longer says the 3D preview builds a winder landing level. Over the corpus and every winder count, every SVG, `compile().diagnostics`, `describe()` and `lint()` is byte-identical; only that one explanation moves.

### Changed

- `GOVERNANCE.md` now states the compatibility and deprecation policy for schemas, language forms and exports (card CR11a, ruling RM-D30): additive only within a major version, a breaking change is a new `$id`, deprecation lasts at least one minor, `v0` marks drafts, and new schemas live at `https://archlang.uk/schemas/<name>/v<major>.schema.json`. The two existing `$id` values do not change. The release compatibility gate now also fails a changed or dropped root `$id` on a gated schema that carries one (today `plan-schema`; waive it with `BREAKING: plan-schema: /$id`). The intent schema is guarded by its pin test, and the Scene3D schema is not gated yet. No output of the compiler changes.
- The playground's bundler (rolldown) no longer keeps the core's CLI manifest, JSON schemas, keyword table or stage tables in a bundle that never reads them (card RM0.7d): the top-level values it could not prove side-effect-free are marked so (`src/pure.ts`). The playground's compiler path is about 3.2 KB gzip smaller. Every value is built as before, and the published types are unchanged.
- Tooling: `npm run sync:main` (`scripts/sync-main.mjs`, card TP1) merges `origin/main` into a pull request's branch for a contributor. A conflict in a file a generator writes whole takes `main`'s side and is regenerated with `gen:all`, and a `CHANGELOG.md` conflict where both sides only added lines keeps both, which must stay under `[Unreleased]`. Any other conflict stops the script for the contributor to resolve (`-- --continue` resumes), including a file a generator writes only in part (a README's doors block, the plugin manifest's version) and a `CHANGELOG.md` entry both sides edited. It then lists where a reviewer of the merged head should look first: the files both the pull request and `main` changed, the conflicts resolved by hand, code `main` changed that a file of the pull request imports or is imported by, the exports `main` added or removed, and the exports whose body `main` changed. The script is not part of the published package.
- The built core is split by what the playground's compiler chunk serves (card RM0.7f): a build entry, `src/compile-path.ts` (not a package export, not in the tarball), names `compile`, `describe`, `describeLevel`, `lint` and `THEMES`, so `dist/index.js` now imports the chunks that reach them and a chunk holding the rest (`finish`, `repair`, `toDxf`, `planToJson`, `validateIntent`, `completion` and the like). The playground's embed page and its compile worker load about 41.7 KB gzip less. The playground page itself does not get lighter: it loads that chunk with the header actions before its first render, which the idle load now fetches ahead of the first use. `compile()` moved from `src/index.ts` to `src/compile.ts` unchanged, and every `pure(() => …)` call also carries `/* @__PURE__ */`. The exports, their behaviour and the published types are unchanged.

### Fixed

- The PDF and the legend now show the `rendered` floor wash and the `sand` and `soil` ground tint (card RM8.7b). A PDF has no pattern fills and painted every floor and ground pattern as one flat poché-base colour, which covered the wash of a `timber`, `carpeting` or `stone` room under `theme rendered` and the `paving` tint `sand` and `soil` are drawn on; it now draws no fill for those patterns there, so the colour the room or surface was painted in shows. Their legend swatches, which drew the pattern on the bare page, are now drawn on that colour (the swatch's frame takes it as its fill), read from where the drawing reads it (`roomFloorFill`, the `outdoor` kind's tint, a `style room` or `style outdoor` block's colour where one is written). The floor half needs a real wash, so under every theme but `rendered` a floor-only word's PDF and swatch are unchanged; the ground half holds under every theme, as the plan draws the ground tint under every theme. Only plans that write one of the five words change, in their PDF and their legend (SVG, PNG, DXF entity order); `describe()` and `lint()` do not move. The older floor words and ground kinds keep their poché-base fill in PDF and their untinted swatches.
- Net internal area now has a total per storey, not only a cap per room (backlog U.22, PS0.15). Rooms each just under the per-room caps used to cost `describe()` time in proportion to their number (60 such rooms: about 1.1 billion units of work and 10 s; now 37 million and 2 s, resolution included). Each read of one storey's rooms (its `describe()` summary, its `lint()` run, its drawing in `compile()`) now has a meter of 40,000,000 units (`MAX_NET_PLAN_WORK`), charged each room's counts (the pair tests of its split, then its walk) before the work they pay for, rooms in element order. Past it, that room and every later one on the storey omit `net_area_m2`, as a room past its own cap already does, and the net totals are omitted with them. The storey's figures, its drawn ROOM SCHEDULE (`-` in those rows) and lint's net reading omit the same rooms, on every storey of a building. Under a net-area ruleset, `W_ROOM_TOO_SMALL` then reads the drawn area and its hint says the storey's net-area work was spent, and the lint coverage report files the room as `net-area-budget` (a room past its own caps as `net-area-cap`). A memo hit charges what the miss charged, so the answer never depends on what ran before. The sheet fit's count of ROOM SCHEDULE rows no longer measures any net area, because the row count never depended on one. No shipped plan comes near the total: the heaviest storey, in `test/fixtures/star30.arch`, charges 272,216. Over the 473 corpus plans, every SVG, circulation overlay, `describe()` (with and without `quantities`), `lint()` under every profile and `compile().diagnostics` is byte-identical.
- A door that opens onto water is no longer a way in (backlog 4.5). An `outdoor` surface still obstructs nothing, but its kind now says whether the ground can be walked on: every kind but `water`. A door to the outside whose outside lies on `water`, with no walkable surface drawn over that point, leads nowhere a person can go. It is not an entrance, its access edge joins nothing (`describe().access.edges[]` gives `between: ["", <room>]`, `exterior: false` and the new `onto: "water"`), and the room behind it is reached only by its other doors. The topmost surface at the door decides, the last one drawn there: a pond drawn inside a lawn is water at its door, and a `deck` or `paving` drawn over the water (a bridge, stepping stones) keeps the door a way out. Lint reads the same graph. A building whose only doors open onto a pond gets `W_NO_ENTRANCE`, worded to name those doors and say they open onto water (a plan with no door to the outside keeps its sentence), and `suggest` says the same. A room reached only through such a door gets `W_ROOM_UNREACHABLE`. The garden itself is still not walked: the circulation grid models the inside of the building only. Plan JSON has no `outdoor` (deliberately), so its own reachability check cannot see the pond. No corpus door opens onto water, so no shipped plan's SVG, `describe()` or `lint()` moves.
- `suggest` no longer reconnects a room through a bedroom when a better room is next to it (plan-soundness PS0.6). For a room no door reaches, each interior candidate is now sited on the run of the wall that its neighbour lies across, so the door opens into the room its rationale names. Before, a wall shared by a hall and a bedroom got one door at its longest free run, which could sit against the bedroom while the rationale said "hall". Each candidate is put on the wall that stands on that stretch (two walls can share one room edge), and only a room across the wall counts as a neighbour (a room overlapping along the same side does not). Candidates are ranked by the room they pass through, counting a room reached only through a bedroom (or a wet room) as one: a circulation space first, for every room, then a living, dining or kitchen space, then any other room that is not private, then a wet room, then a bedroom, last. A private room still prefers an interior door to a new exterior one, except through a bedroom or a wet room, and a room that is not private keeps its longest-run order among the rest. Over the corpus every suggestion's first candidate, pasted, clears the fault it names. `compile()`, `describe()` and `lint()` are unchanged.
- `W_PATH_TOO_NARROW` on a storey reached only by stairs, elevators or escalators that are all narrower than the minimum now says so. No door widening can clear any walk there, so no door is named, as before, but the hint still said to widen the tightest door. A room whose reading is the run's own width, with every door on its way already clearing the minimum, and whose walk, re-measured with the run widened, clears it, now gets "the bottleneck is the stair it is reached by, 800 mm wide", and its hint quotes the clause that clears the minimum: the stair's `size`, or its written `width` (with its `size` when the footprint is too narrow). Where that re-measure cannot be afforded (it comes from the same small count of re-measures the door attributions use), or does not clear, the message names nothing and the hint leads with the stair, then the furniture, never a door: on `garden-house` and `hillside-villa` the ground floor's doors spend that count. A stair's written `width` is now the width a walk arrives at (it was the footprint's). A room behind a door narrower than the minimum as well keeps the door hint and adds the stair's. In the corpus only the `accessibility-advisory` profile (900 mm) meets such a storey: the upper floors of `garden-house` and `hillside-villa`, where the flights are 800 mm. Their accessibility-profile `lint()` text moves; nothing else moves.
- Storeys reached by a stair, lift or escalator, with no door from the ground (backlog M.4, RM1.3b):
  - `--overlay circulation` now walks such a storey from the runs that arrive on it, as `describe().circulation` does. It used to get no arrivals: on `garden-house`'s first floor it drew the walks from the balcony door, and on the upper floors of `hillside-villa`, `two-storey` and `townhouse` it drew nothing. On every corpus storey the pinch labels it draws are now the bottlenecks `describe()` reports, room for room.
  - Each `outdoor balcony` is now its own way through. One exterior node used to join every balcony door on such a storey, so a room whose only door opened onto balcony B counted as reachable from a room with a door onto balcony A (`describe().access`, `W_ROOM_UNREACHABLE`, `W_BATH_VIA_BEDROOM`, the walk, and `describe().vertical`'s relay). Two doors onto one balcony still join, and so do balconies whose shapes overlap or share an edge (one balcony round a corner drawn as two). `describe().access.edges` still lists each balcony door with its one `exterior` end.
  - An escalator's direction of travel is read from its two stops' `dir`, "which way this run travels from THIS storey". `dir up` at both ends is an up escalator, which no one arrives on the lower storey by; `dir down` at both is a down one. A pair drawn the stair way (`up` below, `down` above) does not say which way it moves, and is read both ways, as before. Before, an up-and-down pair seeded the upper storey at both cars. Reach follows the direction too (`vertical.reachable_levels`, the rooms lint starts from): a storey that only a down escalator joins to the floor below is not reached, and `W_NO_ENTRANCE` says the escalator carries people only away from it.
  - No corpus plan's SVG, `describe()` or `lint()` moves. Only the circulation overlay on 30 upper-storey pages changes.

- The 1.60.0 notes below said a `section` mark draws in `A-ANNO` and `A-ANNO-TEXT`. It draws only in `A-ANNO`: its cut line, its look lines and its name are all on the `annotations` pass (`src/elements/section.ts`), which is `A-ANNO`; `A-ANNO-TEXT` is the room labels' layer. The entry is corrected; the drawing did not change.

### Shipped alongside

- **`@chanmeng666/archlang-mcp` 0.2.44**, re-pinned to `^1.61.0`: the `lint` and `validate` tools attach each warning's `rule` (on an older core they carry none, as before), and its baked `spec.llm.md`, `llms-full.txt` and GBNF are this release's, so they carry the new floor words and ground kinds.
- **`@chanmeng666/archlang-3d` 0.8.0** (its own `CHANGELOG.md`): soft contact shadows in the replay, each room's floor in the finish its plan writes, `sand` and `soil` in their own colours, a generator for each of the sixteen new families, a `winders` landing built as its tapered treads on the core's `winderTreads`, and the package's own warnings written under the replay and in the playground's 3D tab. Its core peer range rises to `^1.61.0`, the first core with `winderTreads`.
- **VS Code extension 0.49.0** (`editors/vscode/CHANGELOG.md`): rebundles this core.
- `@chanmeng666/arch-plan` is unchanged at 0.1.2; the `<arch-plan>` element served from archlang.uk loads this core.

## [1.60.0] - 2026-11-12

Nothing is breaking. **New grammar:** `slab <mm>` and `clear <mm>` on a `level`, `clear <mm>` after a single-storey plan's `height`, and the plan-level `section` mark. **New codes:** the errors `E_CLEAR_SCOPE`, `E_SECTION_AXIS`, `E_SECTION_DUP`, `E_SECTION_LOOK` and `E_SECTION_SCOPE`, and the warning `W_CLEAR_HEIGHT_MISMATCH`. A plan that writes none of the new clauses compiles, describes and lints byte for byte as before; `section`, `slab` and `look` stay usable as names. **A new drawn statement:** a `section` mark draws in the annotation layer (`A-ANNO`), beside the dimensions, so a consumer that strips or restyles that layer strips or restyles it too. Also new: `/furniture`, a picture of every furniture family in plan and in 3D, and doorway, window and stair detail in the 3D preview.

### Added

- The two facts a section needs (RM6.1, issue #532). A floor build-up and a clear height: `level <n> ["Name"] [height <mm>] [slab <mm>] [clear <mm>] { … }`, and `height <mm> clear <mm>` on a single-storey plan. Neither draws anything. Once any storey writes one, each storey's `describe().heights` adds `slab`, and either `clear_height` with `clear_height_source` (`authored`, or `derived` from the storey's height less the `slab` above) or `clear_height_omitted` with a reason. A value is never guessed. New: `E_CLEAR_SCOPE` (a `clear` on a multi-storey plan's `height` line) and the warning `W_CLEAR_HEIGHT_MISMATCH` (a written `clear` that disagrees with the derived one to 0.001 mm). And a section mark: `section <name|int> (x,y)->(x,y) look north|south|east|west`, a plan-level statement drawn at both ends of the cut line on the lowest storey's page, reported under a new top-level `describe().sections` (`id`, `from`, `to`, `look`, and `toward`, the page direction). New errors: `E_SECTION_AXIS` (a slanted or zero-length cut), `E_SECTION_DUP`, `E_SECTION_LOOK` (a look along the cut line; the message names the two words the plan's north allows) and `E_SECTION_SCOPE` (inside a `level`, `zone`, `component` or block). `section`, `slab` and `look` are not reserved words: a plan that names something `section`, `slab` or `look` parses as before, and a plan that writes none of the new clauses compiles, describes and lints byte for byte as before. Plan JSON carries none of them yet and lists them under `dropped`.
- `docs/furniture.md` (archlang.uk `/furniture`) shows every catalogued family as a picture: its plan symbol and, in the same image, the 3D preview of the same one-piece source, under the 3D preview's own label and limits line. The pictures are generated by `scripts/specimen.ts catalogue`, which also draws specimen sheets of every family at 1:50 and 1:100 under each theme (`sheets`) and a before/after sheet of two checkouts (`compare`). The tool is for contributors and is not part of the published package.
- Two example plans that between them draw every furniture family no example drew before: `examples/courtyard-family.arch`, a family house round a courtyard (bunk beds, a crib, a games room with a pool table, a gym, a fireplace, a garage with a motorcycle, a hot tub, a swing, a sandpit, a fire pit), in the playground and on `/examples`; and `examples/showcase/garden-courtyard.arch`, which draws the twenty families added in 1.54.0. No compiler output changes for any other plan.

### Changed

- A bundle that compiles but never explains a code or prints the CLI manifest no longer carries the diagnostic catalogue's messages, causes and examples, nor the manifest's command help: `diagnosticToJson` reads the catalogue's `fix` column from its own generated module (`src/error-catalog-fixes.ts`, `npm run gen:errors`), and the two top-level values that kept the rest alive (`ERROR_CODES`, `MANIFEST_COMMAND_NAMES`) are marked pure. The playground's compiler chunk loses about 68 KB gzip (458,385 to 390,608 B on its first-compile path); its diagnostics panel reads the full catalogue in edit mode only. Every output is byte-identical: `compile()`, its diagnostics and `--error-svg` card, `describe()`, `lint()`, `arch explain` and the manifest.
- Tooling: the release-compatibility check (`node scripts/compat-check.mjs`, `test/release-compat.test.ts`) reads a tagged union, object variants told apart by a literal discriminant such as `AstElement`'s and `Statement`'s `kind`, as an enum-like set: a new variant (a new element kind) passes, a removed one fails and is named, and a variant on both sides is still held to the variance of its role. A constant keyed by a set (`ELEMENT_KIND_STAGES`, a `Readonly<Record<K, V>>`) is read one member per key, as an `as const` object is: a key may be added, not removed.

### Shipped alongside

- **`@chanmeng666/archlang-mcp` 0.2.43**, re-pinned to `^1.60.0`: no tool changes; its baked `spec.llm.md`, `llms-full.txt` and GBNF are this release's, so they carry `slab`, `clear` and `section`.
- **`@chanmeng666/archlang-3d` 0.7.0** (its own `CHANGELOG.md`): doors and cased openings get linings and casings, windows a reveal, an exterior sill and an interior board, and a stair is built as treads, stringers and balustrades, with every size a share of the wall's or the stair's own dimensions and a storey's trim decided independently of the order the plan writes its openings; tree, plant and shrub crowns and the bean bag are one lofted shell. The posters, replay videos and GLB files on archlang.uk are regenerated with them. Its core peer range stays `^1.57.0`.
- **VS Code extension 0.48.0** (`editors/vscode/CHANGELOG.md`): rebundles this core.
- `@chanmeng666/arch-plan` is unchanged at 0.1.2; the `<arch-plan>` element served from archlang.uk loads this core.

## [1.59.0] - 2026-11-12

Nothing is breaking. **Five new warnings** (`W_LENGTH_IN_METRES`, `W_GRID_SNAPPED`, `W_SET_VALUE_WORD`, `W_UNKNOWN_FURNITURE`, `W_UNKNOWN_THEME`) name what the compiler used to accept without a word; each is a warning only, so every plan compiles and draws as before, but `validate --strict` fails on them (and `arch lint --strict` on the two it lists, `W_UNKNOWN_FURNITURE` and `W_UNKNOWN_THEME`). Also new: `arch lint --rules` (where every threshold comes from), `--theme` on the drawing commands, the MCP `archlang://capabilities` resource and `next` from the MCP `validate`, and outdoor surfaces and fences in the 3D preview.

### Added

- `arch lint --rules [--profile <name>] [--json]` prints the ruleset `lint` runs, every threshold with its value, its units and where it comes from: the document, clause, edition and how the text was read, one of five grades (`V`, the official text; `S-full`, the full text in a third-party copy; `S-secondary`, a summary, a handout or an article quoting it; `M`, a magazine; `convention`, ArchLang's own choice). It covers the default ruleset's numbers too (for example the WC's 1.1 m² and the bathroom's 2.0 m², GB 50096-2011 5.4.2). It lints nothing, takes no plan, and changes no other output: `lint()`, `LINT_PROFILES` and `DEFAULT_RULESET` are as before. The JSON shape is a draft and may still change. Advisory, never a compliance claim.
- `--theme <blueprint|mono|dark|presentation|rendered>` on `compile`, `watch`, `batch`, `md` and `preview`: draw with a named colour theme without writing `theme <name>` into the source. It is `CompileOptions.theme`, so it wins over the source's `theme` statement, `theme from`, `style` blocks and a single `furniture` colour for every key the named theme sets, and a key the theme leaves unset (a `lineWeight`, a `font`) keeps the source's value. The names are read from `THEMES`. An unknown name exits 3 with the list; it is refused (exit 3) with `-f json`, `-f txt`, `-f dxf`, `preview --ascii` and `preview --review`, which carry no theme colours. Without the flag every output is byte-identical to before; `describe` and `lint` do not take it.
- A docs page, `/says-no` ("When the compiler says no, and why"): seven small plans the checks flag, with the real `lint`, `validate` and `impact --lock` output, what `validate --strict` does, and a table of the numbers the lint profiles set, read from `LINT_PROFILES`. `scripts/says-no.ts` renders every output on the page and `test/docs-says-no.test.ts` fails when the page differs.
- `/analysis` names `gerontec/archlang-section`, which reads `describe --json`, with its author's description.
- Five warnings for what the compiler used to accept without a word. Each is a warning only: the plan compiles and draws exactly as before, and `validate --strict` fails on it. `W_LENGTH_IN_METRES`: a rectangle room's `size` with both sides under 100 mm, or a wall thickness under 10 mm, reads as metres (`size 4x3` is a room 4 mm by 3 mm); the message names the millimetre value it was read as and the hint writes the clause in millimetres. `W_GRID_SNAPPED`: `grid` moved a written room or furniture `size`, a wall `thickness`, a `walls from rooms` `exterior`/`partition` thickness or a door's `at (x,y)`; the message gives the value as written and as drawn. `W_SET_VALUE_WORD`: a bare word in `set <kind>(…)` that the kind does not read is taken as text and does nothing (`set door(width: W)` is the text "W", never the value of `W`); it becomes an error at 2.0. `W_UNKNOWN_FURNITURE`: an unlabelled furniture word that is no catalogued kind but is close to one (`grand_pianno`, `WC`) names the kind it is near. `W_UNKNOWN_THEME`: `theme <name>` that names no built-in theme and no theme the compile registers (`theme Rendered`) says so and names the nearest known name; the plan is still drawn in the default theme. `examples/aquarium`, `gallery-l`, `garden-house`, `hillside-villa` and `two-bed`, and two `docs/gallery` plans, wrote values `grid 100` moved; their sources now write the values the drawing already used (a 450 mm basin the grid drew at 500 is written 500), so each one draws, describes and lints exactly as before and raises nothing new.
- MCP (`@chanmeng666/archlang-mcp` and the hosted server): a sixth resource, `archlang://capabilities`, lists every tool both servers serve and the one the hosted server adds (`read_me`), the authoring loop, the export formats (which ones only the CLI writes, which need an optional dependency), what ArchLang does not do, the limits (every `*_LIMIT` budget in the error catalogue, and the hosted server's argument cap and request rate), the CLI commands no tool serves, and links to the image workflow (`/from-an-image`) and the edit-one-room guide (`/edit-one-room`). It is generated from both servers' tool lists, `buildManifest()`, `EXPORT_FORMATS`, the error catalogue and the hosted server's limits by `npm run gen:mcp-capabilities` (`packages/mcp/capabilities.md`, drift-gated).
- MCP `validate` returns `next`, the one item to fix first, as `validate --json` does: the same item in the same tier order (`NEXT_TIERS`), as the payload's last key before `source_hash`, `null` when nothing is left. It takes `profile` (an advisory lint ruleset, whose warnings are then the ones reported, as `validate --profile` reports them) and `taste` (a taste profile that ranks `next`'s taste tier and never fails the plan); an unknown name returns `{ ok: false, error }` as data. Both arguments are optional, so a call without them returns what it did plus `next`. A broken `soft` keep is not yet weighed over MCP, which does not measure keeps: where `validate --json` names one as `next`, the MCP tool can return a later item or `null`.
- The 3D preview (`@chanmeng666/archlang-3d`) builds a plan's `outdoor` surfaces and `fence`s: each surface a thin slab at its storey's floor level in a colour from the core's theme (four kinds the drawing tells apart only by hatch get colours of their own), each fence style its own posts, rails and pickets. The replay stands the building on a ground plane: a backdrop the viewer draws, not part of the building and not in the file (the GLB holds what the plan's elements build). A balcony's railing is not built yet; the limits line under every 3D preview says so. The core's drawings, `describe()` and `lint()` are unchanged.
- archlang.uk's `/examples` and `/gallery` give each plan a "Rendered colours" checkbox, off by default, that shows it drawn with the `rendered` theme (`compile(src, { theme: THEMES.rendered })`, as `--theme rendered` draws it). The gallery's rendered sheets are fetched only when the box is ticked.
- The playground has an "Edit one room" sample, the plan of `/edit-one-room` with `split` as a knob and the `archlang impact plan.arch --set split=3200 --lock r_main,w_main` check in its header. The `archlang` skill's loop and the `archlang-edit-plan` skill now lock what must not move with `impact --lock` before an edit, and re-run it after.

### Changed

- `spec.llm.md` (and with it `llms-full.txt` and the MCP shim's baked copies) is 1,251 UTF-16 units shorter: facts it stated twice and prose that only says how a thing is drawn are cut, each kept in `docs/language-reference.md`. The door line now lists the clauses each door kind takes, read from `DOOR_KIND_CLAUSES`. The limit (`< 30_000`) is not raised.

- `NEXT_TIERS` gains an eighth and last tier, `"info"`, so the `NextTier` union widens and `validate --json` and the MCP `validate` tool can return `next.tier: "info"`. It holds `W_GRID_SNAPPED`, which reports what the drawing already is, so it is chosen only when nothing in any other tier is left (after `taste`); every other `next` is what it was.
- `arch lint` now also lists the compile-channel `W_UNKNOWN_FURNITURE` and `W_UNKNOWN_THEME` (before the lint findings, in the order `validate` lists them), and `arch lint --strict` fails on either, as it does on the lint rule `W_ALIAS_MATCH`. The library's `lint()` is unchanged.
- The MCP server's `instructions` add one sentence pointing to `archlang://capabilities`, say to fix `validate`'s next item first, and shorten the `finish` step (891 of the 900 characters, from 879).
- The header comment of `examples/studio.arch` no longer says the plan is "architecturally sound" or that every room opens off the hall. It states what the plan measures: no warning under the default rules, one `W_ROOM_TOO_SMALL` under `uk-residential-advisory`. Comment only, and the new header has the old one's byte length and line count: the drawing, `describe()`, `lint()` and every byte span are unchanged.
- The 3D preview's posters and replay videos on archlang.uk and in the README are anti-aliased: `gen:3d-assets` draws each poster pixel from 3 × 3 samples and each video pixel from 2 × 2 (`renderReplay({ supersample })` in `@chanmeng666/archlang-3d/node`, off by default), and the outlines keep their weight. The live 3D preview (the playground's 3D tab, `archlang3d view --replay`) is not anti-aliased, as before.

### Fixed

- Walls that come within 0.015 mm of meeting (the distance at which the wall joinery merges two points into one) no longer lose a piece where they meet: two walls in line one a few µm off the other's line, a T whose stem stops just short of the bar, an L whose second leg starts just off the first's end, parallel walls whose faces are a few µm apart, a chain of short walls each slightly off the last, at whole-number and fractional coordinates alike. The joinery split one wall's face at the joint and not the other's, so the outline could not close: in the 3D preview (`@chanmeng666/archlang-3d`) a wall's piece next to the joint came out a triangle, the other kept a slanted edge a few µm long, and the SVG carried empty `M x,y Z` subpaths. The joinery now pairs two edges that come within that distance of each other, not only edges that overlap, and merges every two points within it (before, two points 0.005–0.015 mm apart could stay separate when they rounded to key cells two apart). Where several earlier points lie within 0.015 mm of a new one, it still merges with the first one registered, which is now sometimes a farther one it could not see before, so such a point can join a different neighbour than it did. The same point merging is used by the wall bands `describe()` measures, so for a plan with walls that close together `describe()` can change too: `totals.gross_internal_area` is now omitted (`no-closed-exterior-ring`) where it reported an area from the broken outline, or is omitted for that reason instead of `exterior-ring-subdivided`; rooms' net areas and the `quantities` fact's wall face lengths use the same merging. Still open: an L whose corners are further apart than 0.015 mm while its faces are within it. No shipped plan or tracked fixture hits any of this: every drawing, `describe()`, `lint()`, Plan JSON, Mesh3D and GLB is byte-identical over the corpus.
- The 3D preview no longer draws a line on a flat wall surface where two wall pieces meet. Beside a door or a window only the reveal between sill and head is outlined, not the wall above and below it; the flat back of a T junction, the outer face of an L corner made of two walls and the joint of two walls in line carry no line; and no line cuts across a wall top at those places. The inside corners of a T or an X junction keep their lines. The outline of a storey's walls and columns is now worked out across all of them (`@chanmeng666/archlang-3d`, `src/replay/wall-lines.ts`), and the faces two pieces share are no longer drawn, so the seams do not show through a wall seen at a grazing angle either: inside one wall always, and between two walls (or a wall and a column) once the walls and columns connected to it on the same storey are all up, so while the replay raises them each one is drawn whole and no frame shows a gap (known limit: during the rise, a face two walls share can still show a faint seam at a grazing angle, which the finished storey does not). The playground's 3D tab, the replay HTML and the posters and videos all draw this way; Mesh3D, the GLB and Scene3D are unchanged.
- `describe()` read every room of an upper storey reached only by a stair or lift as `reachable: false`, with no depth and no bottleneck, while `lint()` treated the rooms the shaft lands in as that floor's way in. Each storey's `access.rooms[]` now counts from where a person arrives: on a storey with no door from the ground, the rooms a shaft lands in are reachable at `depthFromEntrance: 1`, at the width of the flight stepped off (the width the circulation walk already seeds there), and the other rooms through the doors from them. The rooms counted from are those a shaft that a person arrives by on that storey stops in, at either end (both ends of a turning stair arrived on from above and below); a room that holds only a shaft boarded there (a stair on up to a floor reached only through this one) is no arrival and is counted through its doors. `access.entrances` and `access.hasEntrance` still list only the storey's own doors. `arch preview --review` now draws those rooms' access-graph nodes solid, not dashed.
- On such a storey a door onto a balcony was treated as its way in: `describe().circulation` walked the whole floor from the balcony slider (`examples/garden-house.arch`'s upper storey: the landing was reached through Bedroom 1, 7000 mm from the balcony), and a room whose only door opened onto a balcony counted as reachable from the street. `describe().circulation` now walks such a storey from the stair, and a balcony door is a way through and never a start. `W_ROOM_UNREACHABLE` names a room that only a balcony door leads to, as long as no room reached from the stair also opens onto a balcony: the storey's balconies are read as one outside, so a room reached only through a second balcony still counts as reached. The `--overlay circulation` drawing does not yet take the stair as that storey's way in: on `garden-house`'s upper storey it still draws the walks from the balcony slider.
- A door onto an `outdoor balcony` counted as a place a walk arrives from (only the `balcony` kind changes: a door onto any other outdoor kind, a `deck` for one, is still a way in from the ground). On a flat with a front door and a balcony slider, `circulation` measured the living room from the balcony, and the hall's widest way in was the slider's width carried through the living room. A balcony door is now no way in for a room a door from the ground reaches without going outside, in `describe().access` (depth and bottleneck), `describe().circulation`, the circulation rules' nearest-entrance walk, the circulation overlay and `repair`; a balcony door into a room nothing else reaches stays its way in, so which rooms are reachable does not change.
- The playground no longer undoes a knob move made within a quarter of a second of picking a plan from the gallery: the picked plan's pending render used to fire afterwards, reset the knobs and write the picked plan back to the draft and the link.

### Shipped alongside

- **`@chanmeng666/archlang-mcp` 0.2.42**, re-pinned to `^1.59.0`: the `archlang://capabilities` resource, `next`, `profile` and `taste` on `validate`, and the new `instructions` (above); its baked `spec.llm.md`, `llms-full.txt` and GBNF are this release's.
- **`@chanmeng666/archlang-3d` 0.6.0** (its own `CHANGELOG.md`): outdoor surfaces and fences, the ground plane, `renderReplay({ supersample })`, the wall lines and the joinery fix (above), and three.js 0.187.0. Its core peer range stays `^1.57.0`.
- **VS Code extension 0.47.0** (`editors/vscode/CHANGELOG.md`): rebundles this core.
- `@chanmeng666/arch-plan` is unchanged at 0.1.2; the `<arch-plan>` element served from archlang.uk loads this core.

## [1.58.0] - 2026-11-11

**Two changes are breaking for scripts.** `arch impact` now exits 2 on a plan that does not parse (it exited 0). And the CLI now refuses an `import` that lies outside both the import root and the plan's own directory, is not a `.arch` file, or is over 1 MiB, so a plan that compiled under 1.57.0 can now fail with exit 2; `--import-root <dir>` widens the root. Both ship in this minor release; see Breaking below. **Five security fixes**, under Security: the CLI and `archlang3d` read an `import`ed module only from under a root (before, any path an `import` named was read); `E_IMPORT_PARSE` no longer quotes the module's text; a share link that inflates past 1 MiB is refused instead of hanging the page, and every browser surface puts a compiled SVG on the page through one sanitiser; and the Node `decodePlanHash` stops at 1 MiB.

### Breaking

- An `import` the CLI used to read can now be refused, as an error at the `import`, so `compile`, `validate` and the other commands that fail on an error exit 2 on a plan that compiled under 1.57.0: a module outside both the import root (the working directory by default) and the plan's own directory is `E_IMPORT_OUTSIDE_ROOT` (for example, run from `plans/`, `import "../lib/furniture.arch"`), a module that is not a `.arch` file is `E_IMPORT_NOT_ARCH`, and one over 1 MiB is `E_IMPORT_TOO_LARGE`. Pass `--import-root <dir>` naming a directory that contains the module to read it again; nothing widens the `.arch` or 1 MiB rule. `archlang3d build`, `check` and `view` are rooted the same way (exit 2, the refusal reported under `E3D_PLAN_ERRORS`) and have no `--import-root`: run them from a directory that contains the module, or call `makeNodeWorld(baseDir, root)` from `@chanmeng666/archlang-3d/node` with a wider `root`. It is a security fix (Security, below).
- `arch impact` now exits 2 on a plan that does not parse (breaking for scripts that relied on exit 0), with `{ ok: false, diagnostics }` under `--json`. `fmt`, `repair`, `reroll`, `suggest`, `complete` and `link` keep exit 0 on such a plan, now documented in `docs/cli-reference.md`; `fmt` returns the source verbatim and `fmt --write` leaves the file untouched.

### Security

- The CLI reads an `import`ed module only from under the import root (the working directory, or `--import-root`) or the plan's own directory, with symbolic links and junctions followed, only a `.arch` file, and only up to 1 MiB. Before, `import "../../secret.txt"`, an absolute path or `C:/Windows/win.ini` was read, and its parse error quoted the file's first tokens. A refusal is `E_IMPORT_OUTSIDE_ROOT`, `E_IMPORT_NOT_ARCH` or `E_IMPORT_TOO_LARGE` at the `import`. The playground, the MCP servers and the `<arch-plan>` element read no files, so they refuse no import.
- The archlang-3d CLI's `import` is rooted like the core CLI's: `archlang3d build`, `check` and `view` (and `makeNodeWorld` from `@chanmeng666/archlang-3d/node`, which takes the root as an optional second argument, default the working directory) read an imported module only from under the working directory or the plan's own directory, with links and junctions followed, only a `.arch` file, and only up to 1 MiB; a refusal is `E_IMPORT_OUTSIDE_ROOT`, `E_IMPORT_NOT_ARCH` or `E_IMPORT_TOO_LARGE` at the `import` (with `archlang3d`, under `E3D_PLAN_ERRORS`); with a core older than 1.58 the refusal reads as `E_IMPORT_NOT_FOUND`; the file is still never read. Before, it read any path an `import` named.
- `E_IMPORT_PARSE`, with any World (a virtual one included, so every host and library caller sees it), gives the module's own error code and `<path>:<line>:<col>` (`In module "lib.arch": E_PARSE at lib.arch:4:1 …`), never the module's message, which quoted the offending token.
- A `#z=` link, or a short link, that inflates past 1 MiB is refused instead of hanging the playground or the embed page: the page shows "This link is too large to open". The playground, the `<arch-plan>` element and the MCP viewer put a compiled SVG on the page through one sanitiser that parses it and drops `<script>`, `<foreignObject>`, `on*` attributes and `javascript:` links; a compiled drawing is unchanged.
- The Node `decodePlanHash` (`@chanmeng666/archlang/link`, from `src/cli/share-codec.mjs`) had no inflate cap and now throws a `RangeError` past 1 MiB by default (`opts.maxBytes` raises it).

### Added

- `--import-root <dir>` on every command that compiles a file with its imports (`compile`, `watch`, `batch`, `md`, `preview`, `validate`, `describe`, `takeoff`, `score`, `lint`, `impact`, `fix`, `finish`, `reroll`, `suggest`): the directory an `import` may read from, in place of the working directory (the plan's own directory stays readable). A path that is not a directory is a usage error (exit 3).
- A quarter-turn landing of a block `stair`, exactly `width` × `width`, may end `winders <2–8>`: that many tapered steps fanning from its inner corner instead of a level landing, drawn as tread lines, reported as `describe().verticals[].landings[].winders`, and compared across a shaft's stops by `W_SHAFT_FOOTPRINT_MISMATCH`. `W_STAIR_TOO_STEEP` credits a winder landing with the whole goings of the profile's least going that fit on the quarter arc of radius `width / 2` round its inner corner, never more than it has winders: geometry only, no standard's figure. Other refusals are `E_STAIR_PIECES`. A plan without `winders` does not move (`block-stair-winders-byte-identity`).
- The MCP registry entry (`packages/mcp/server.json`) declares the hosted server as a remote, `remotes: [{ "type": "streamable-http", "url": "https://mcp.archlang.uk/mcp" }]`, and its description is "Floor plans as code: compile, lint and repair ArchLang (.arch) floor plans to SVG, DXF and PDF." in place of the list of tool names. Both reach the registry with this release.
- `gemini-extension.json` at the repository root, written by `gen:agent-manifests`: `gemini extensions install https://github.com/ChanMeng666/archlang` installs the MCP server (`npx -y @chanmeng666/archlang-mcp`) with the Copilot instructions file as its context. It carries the core's version.
- Install links: `/mcp` on archlang.uk has a table of VS Code, VS Code Insiders and Cursor links that add the stdio package or the hosted server in one click, and the README has the VS Code ones (through `vscode.dev/redirect`, since GitHub strips custom schemes) and points to `/mcp` for Cursor.
- `llms-install.md` at the repository root: how an agent installs either MCP server, with the config blocks, one-line installs for Claude Code, Codex, Gemini CLI and VS Code, and `tools/list` to verify.
- `packages/mcp/Dockerfile`: an image that installs the published `@chanmeng666/archlang-mcp` at its `package.json` version on Node 22 Alpine and runs `archlang-mcp` on stdio, for the Docker MCP Catalog. It is not in the npm package.
- Four docs pages: `/floor-plan-tools-for-ai-agents` (what each floor-plan tool for agents takes in, exports and costs, from each tool's own pages), `/floor-plan-with-a-coding-agent`, `/text-to-dxf-floor-plan` and `/check-a-floor-plan`. Each carries a plan that compiles and lints clean and ends with a FAQ.
- The docs `/examples` page links each plan to its static page on the playground, and each static example page links back to `/examples`.
- `E_DIAGNOSTIC_LIMIT` and `W_DIAGNOSTIC_LIMIT`: `compile()` and `describe()` report at most 500 diagnostics, then one limit at the byte past the last kept; the lexer and parser stop collecting there. A budget or cap code that stopped the work (`E_STEP_LIMIT`, `E_DRAWING_LIMIT` and the other `*_LIMIT` codes) is never dropped. The limit is the error when any diagnostic, kept or dropped, is an error, and otherwise the warning, so a plan that only floods warnings still draws. A plan with 500 or fewer is reported exactly as before.
- `lint()` rejects a ruleset value that is not a finite number within the modelling range (`undefined`, a string, an object, a boolean, `NaN`, an infinite or out-of-range number; `null` only where the field allows it) with `E_RULESET_VALUE`, one error per bad value, and then runs no rule. A library caller that passes `{ doorwayLandingMm: opts.x }` with `opts.x` undefined now gets that error and no findings.
- `@chanmeng666/archlang/share`: the browser-safe share-link decoder. `decodePlanHashWeb(payload, { maxBytes })` reads a `#z=` payload with `DecompressionStream` (no Node built-ins) and returns `{ ok: true, source }` or `{ ok: false, code }` (`code` is `"bad_payload"` or `"source_too_large"`, the `PayloadFault` type), never throwing; it stops at 1 MiB of inflated source unless the caller passes a larger `maxBytes` (`SHARE_INFLATE_CAP_BYTES`). `inflateCapped`, the one bounded inflater it is built on (its 1 KiB write slices included), stops inflating at a byte cap, `toBase64Url`/`fromBase64Url` are the payload's base64url, and `PLAYGROUND_EDIT_FLAG`, `isShareId` and the hosts' caps (`SOURCE_CAP_BYTES`, `SHORT_LINK_PAYLOAD_CAP_CHARS`, `MCP_PAYLOAD_CAP_CHARS`) come with it. The playground, its short-link Worker, the hosted MCP Worker and the docs widget now read this one copy. The decoders need `DecompressionStream("deflate-raw")`: a modern browser, a Worker, or a current Node 20 or later (on Node 18 the constructor throws).

### Changed

- `describe()`'s `summarize` is split per kind (`src/describe/rooms.ts`, `openings.ts`, `furniture.ts`); output byte-identical.
- `core-no-3d` and the projector-leaf test share an AST import walk (`test/helpers/imports.ts`); `check:quick` derives its workspace list from `package.json`.
- `test/font-cjk-pins.test.ts` pins the CJK font package's version and pins on every PR (was release-time only).
- Test-duration table refreshed from the nightly; `gen-test-durations.mjs` merges an artifact map.
- Work-count table gains `joinerySplitTests` and `labelRelocations` (counts), so a joinery or label-placement algorithmic regression is pinned.
- `idSpanOf` moved to the leaf `src/id-spans.ts`; `src/ir.ts` no longer imports the parser (the projector reaches it only through `analyze.ts`'s `resolvePlan` and `import.ts`).
- Share decoding: the hosted MCP Worker's `GET /svg/<payload>` reads its payload through `@chanmeng666/archlang/share` and so has the same bomb protection as the short-link Worker. Every link decodes as before.
- The root package declares `"sideEffects": false`: no `src/` module registers into another module when it loads (the built-in functions are registered where the evaluator makes them, not on load), so a bundler may drop an unused import of the core; a consumer's bundle may tree-shake differently.
- `lint()` reuses the compile's Scene; large plans lint faster. `annotation-overlap` reads the annotated Scene of each storey from a small memo that `compile()` fills with a copy of what it drew (once a lint has asked for that Scene) and that a repeated lint of the same source reuses, instead of drawing it again. Output is byte-identical, and a caller's changes to `compile().scene` never reach lint.
- `lint()` is faster on plans with many doors and shared room edges: `leaf-across-doorway` measures a door leaf only against the doors whose approach it can reach, and `boundary-no-wall` measures a shared run only against the walls and connectors within reach of it, instead of every element. Output is byte-identical.
- The product film on archlang.uk (`/` and `/start`) and in the README is "ArchLang, from plan to 3D" (3:16, [YouTube](https://youtu.be/oCg3tBTlVvI)), in place of the 1:09 film; the home page carries it as a schema.org `VideoObject`.
- The playground (playground.archlang.uk) has one place for each function: one plan gallery in the header replaces the picker and the thumbnail strip, one **Plan | 3D** switch, and **Share ▾** and **⋯** menus hold the header's other actions. The brand is the page's h1 (its mark and wordmark open archlang.uk, its stamp the playground's front page), and the lede is small text beside the facts line. The 3D stage fills its pane, shows that it can be turned, takes touch first and says when the browser has lost its 3D context. On a phone the stage fits the screen, with one control per function and 44 px targets. A plain visit compiles nothing at boot (the default plan's drawing and facts are in the served HTML); the compiler loads on first use and every render compiles in a Web Worker, so typing and a dragged knob no longer freeze the page; the 3D preview draws only while it can be seen; the gallery's thumbnails are lean drawings cached for a day; jsPDF loads only for a PDF; and a compiler that fails to load is retried.
- The root package's description is the line every surface shares ("Floor plans as code. Your AI writes ArchLang; the compiler draws a precise, dimensioned plan and tells it what's wrong."). Its keywords drop `typst` and gain `floorplan`, `floor-plans`, `dxf`, `pdf`, `mcp`, `llm` and `ai-agents`; `@chanmeng666/archlang-mcp`'s gain `llm` and `ai-agents`. The MCP package's homepage is `https://archlang.uk/mcp` and `@chanmeng666/archlang-3d`'s is `https://archlang.uk/3d`. The README's title line is its H1.
- The sites' structured data describe one entity: the ids, the `sameAs` listings and the `disambiguatingDescription` come from `site-shared/identity.json`; the author's `sameAs` adds the ORCID; each docs article carries a `dateModified` equal to its sitemap date. The playground's application node refers to the docs author and library by id, gains `softwareVersion`, `isPartOf` and `isBasedOn`, and carries no `sameAs`.
- The playground sitemap gives each example page a `lastmod`, the date of the last commit to its `.arch` file or to the page generator, whichever is newer; `/` and `/examples/` take the newest.
- Both `robots.txt` files name `ShapBot` and `DuckDuckBot`, allowed like every other crawler. `/error-codes` redirects to `/errors` and `/language-reference` to `/reference` (301), and the docs sitemap lists `/adr` in place of `/adr/`, which redirects.
- The raw `/<page>.md` copies on archlang.uk are served with `X-Robots-Tag: noindex`, so search engines index the HTML page; `rel=alternate` still points to them, and `/llms.txt`, `/llms-full.txt` and the HTML pages are unchanged.
- The raw files on archlang.uk, `/examples/*.arch`, `/gallery/*.arch` and `/3d/*.glb`, are served with `X-Robots-Tag: noindex`, and a `.arch` file as UTF-8 text, so `/gallery/*.arch` opens in the browser instead of downloading. The hosted MCP server's `GET /` sends `X-Robots-Tag: noindex`, and the playground's `/examples` redirects to `/examples/` (301). The site copies of the docs pages and ADRs link to the page a repository-relative link names (or to GitHub for any other repository file) instead of a missing `.md` URL.
- The Claude Code plugin bundle (`plugins/archlang/`) ships the repository's `LICENSE` and `SECURITY.md`, copied byte for byte by `gen:agent-manifests`.

### Fixed

- `planFromJson` refuses a dotted declared id with a pathed `E_JSON_SCHEMA` (the parser's `E_DOTTED_DECL`, caught before any source is emitted).
- `fmt --write` and `reroll --write` report a write failure as a CLI error (exit 1) instead of crashing with a stack trace; the parent directory is created like other writers.
- Reporting diagnostics cost time quadratic in their number: `offsetToLineCol` scanned the source from byte 0 for each one, so 64 KiB of `@` took about 4 s and 64 KiB of NUL about 8.5 s to compile. It now reads a line-start table built once per source; the same inputs take about 50 ms, with the same line and column numbers.
- Plan JSON: a wrong-typed label or title field, or an unsafe identifier, is now a pathed `E_JSON` diagnostic instead of a throw or unparsable source. `planFromJson` checks that every id, category, wall, room or edge reference, `material` and `facing` is one word as the lexer reads it, that an `on.at` or `relation.at` position is exactly one position, and that `grid`, `north` and every printed number are typed; a number below 1e-6 is written without an exponent.
- `planFromJson` returns at most 500 validation diagnostics, then one `E_DIAGNOSTIC_LIMIT`, so a payload of thousands of empty rows no longer returns one error per field.
- A `scale` whose number is below 1e-6 (`scale 0.0000001:1`) is kept as written, so it reads back as its denominator (1:10,000,000) in the sheet and in `describe().scale`; it used to be stored as `1e-7:1`, which could not be read, and the scale was dropped without a word.
- The web component and playground SVG sanitiser no longer throws on a CDATA section; comments and processing instructions are dropped.
- `planFromJson` refuses a negative magnitude (a size, width, thickness or north bearing) with a pathed `E_JSON_SCHEMA` instead of emitting source the parser cannot read (`north` reads an unsigned bearing: write 330, not -30).

### Shipped alongside

- **`@chanmeng666/archlang-mcp` 0.2.41**, re-pinned to `^1.58.0`: the registry entry's `remotes` and description (above) reach the MCP registry with it, its keywords and homepage change as above, and its baked `spec.llm.md`, `llms-full.txt` and GBNF carry `winders`. `packages/mcp/Dockerfile` is not in the npm package.
- **`@chanmeng666/archlang-3d` 0.5.0** (its own `CHANGELOG.md`): `handle.resize`, `view.spin`, a compact `viewToolbar` and `storeys: false` for a host page, and the rooted `import` (Breaking and Security, above). Its core peer range stays `^1.57.0`. It builds a `winders` landing as a level landing for now.
- **VS Code extension 0.46.0** (`editors/vscode/CHANGELOG.md`): rebundles this core.
- **`@chanmeng666/arch-plan` 0.1.2**: the `<arch-plan>` element puts the compiled SVG on the page through the sanitiser (Security, above); 0.1.1 on npm set it as `innerHTML`. Its core peer range is unchanged.

## [1.57.0] - 2026-11-06

### Added

- `treadCount(length)` is exported from the package root: how many tread divisions the stair symbol draws on a flight of that run, so a downstream reader (the 3D preview) can put its treads on the plan's tread lines without a second copy of the rule. A re-export only; no output changes (ADR 0031, amendment 2026-11-06).
- The docs site (archlang.uk) shows the 3D preview beside its plan, from the same source. On the home page, a band after the hero puts `furnished-flat.arch`'s drawing beside its drafting-order replay: the poster shows first, and the MP4 loads and plays muted once the band is at least half in view and pauses when it leaves; under reduced motion or Save-Data it never starts by itself, and loads only when its play button is pressed; a gallery card whose plan has a 3D preview swaps to the preview on hover, focus or its **3D** badge; and the is/isn't table gains a row for the 3D preview. A new page, `/3d`, shows each plan `gen:3d-assets` publishes beside its drawing, with its replay where one is published (the gallery's plans have a poster and a GLB), a GLB to download and a playground link that opens it in 3D, says how to get the 3D preview of a plan of your own, and what it shows and does not. The words are the `archlang-3d` package's own (`PREVIEW_LABEL`, `PREVIEW_LIMITS`), and the playground's "What it shows" link beside the 3D preview now opens `/3d` (`PREVIEW_ABOUT_URL`). No URL changed.
- The playground's **Plan | 3D** switch: two buttons over the stage's top-left corner, in view mode, flip the drawing between the plan and its 3D preview (the same switch as Tools → 3D preview). `&3d` in the hash (`#z=…&3d`, or `#3d` alone) opens on the 3D preview; the hash keeps it while the 3D preview is on screen, and a full link copied then keeps it too, while a short link opens on the drawing. A new plan from the strip or the picker opens on its end frame, and letting a knob go rebuilds the 3D preview. **Download GLB** in the 3D view writes the same bytes as `archlang3d build` for the whole plan, in its own lazy chunk; it refuses a plan with an `import`, and since the browser does not run the glTF validator, the note under the button gives the CLI command. The startup chunks carry no 3D code.
- `README.md`'s grid of example plans opens with plans beside their 3D previews (more 2D plans follow under it), with the line "Same source, plan and 3D preview" and the 3D preview's limits under it, and a link that opens a plan on the 3D preview in the playground; this is the npm page of `@chanmeng666/archlang`. The npm page of `@chanmeng666/archlang-mcp` and the VS Code extension's listing show a plan beside its 3D preview with the same two lines. `llms.txt` has one line on the 3D preview.

### Changed

- The "Try it" block (`site-shared/doors.json`, written by `gen:doors` into the READMEs and `llms.txt`) gives the ChatGPT app an example request and links the claude.ai connector to its steps on `/start`, which lists them; the README's block opens with a link to the playground for anyone just looking. `/start` and the README say who maintains ArchLang and link `GOVERNANCE.md`.

## [1.56.0] - 2026-11-06

### Changed

- `archlang link` and the MCP `link` tool add `&edit` to the playground URL (`https://playground.archlang.uk/#z=<plan>&edit`), so the link opens the plan with its source beside the drawing. The `embed` URL is unchanged, and an older link without the flag still opens the same plan.
- The playground opens in view mode: the drawing fills the page, and the default example's drawing is in the served HTML, so it shows before any JavaScript runs. **Source** opens the editor beside it; **Tools** holds every action the header had; **Make your own** lists the ways to get a plan of your own. `&edit` in the hash opens edit mode, and a link copied from the playground opens in view mode. The compiler loads once the drawing is on screen, and the editor when Source is opened.
- The npm package's `dist/` gains `dist/cli/review.js` and the chunk it shares with `dist/cli.js`: the review sheet `arch preview --review` draws, built as its own file so the playground's Checks can call it. It is not a package export, has no declaration file, and changes no output of `arch preview --review`.
- The ways to use ArchLang (the ChatGPT app, the claude.ai connector at `https://mcp.archlang.uk/mcp`, a coding agent, the VS Code extension, the playground) are written once, in `site-shared/doors.json`, and `npm run gen:doors` writes them as a "Try it" block into `README.md`, `packages/mcp/README.md` (the npm page of `@chanmeng666/archlang-mcp`), `editors/vscode/README.md` and `llms.txt`; `check:drift` keeps each block equal to the file. The ChatGPT app and the claude.ai connector, which need no install, now lead the MCP server's npm page (its "When to prefer the CLI" section is now "If your agent has a shell"), and `llms.txt` lists the ChatGPT app. `@chanmeng666/archlang-mcp`'s package description is the one line every surface shares: "Floor plans as code. Your AI writes ArchLang; the compiler draws a precise, dimensioned plan and tells it what's wrong."
- `README.md` is one screen: the line that says what ArchLang is, the badges, a redrawn card, the Try it block, a 2×3 grid of example plans that open in the playground, three reasons to write a plan as text with its limits, the two most-asked questions (starting from an image, changing one room), the section for agents, and a link to What's new in place of the list of recent additions. The VS Code extension's listing shows a compiled plan.
- The docs site (archlang.uk): the navigation is Try it · Gallery · Docs · Playground · GitHub, with the five topic pages linked from a row in the footer. A new page, `/start`, lists the ways to get a floor plan from your AI by how much setup each needs. The home page leads with "Designs that compile.", the ChatGPT app and a prompt to copy for your own agent side by side, and a real brief, its source and its plan written out in turn; below it, three cards whose pictures are compiler output (the build fails when a card's claim stops holding), how it works in three steps, a gallery of selected examples, what ArchLang is and is not, and the number of example plans, counted at build time. `/agents` and `/mcp` open with the two ways in that need no install. `/gallery` puts each entry's brief before its plan, and `/examples` has a plain summary of each example. No URL changed.

### Added

- Playground knobs: every top-level `let` whose value is a positive number literal gets a slider, from 40 % below to 40 % above the written value on the plan's grid (a count steps by 1). Moving it rewrites that number and no other byte of the source; the drawing follows the drag, and the draft and the link are written when the slider is let go. A value that does not compile snaps back, and the sliders are off while the source does not compile. In edit mode a move is one undo step.
- `examples/knob-flat.arch`, also in the npm package's `examples/`: a one-bed flat whose three `let`s, `LIVING`, `BEDROOM` and `DEPTH`, size the whole plan. The rooms are placed by relation and the walls come from the rooms, so every combination of the three at the least, middle and greatest value of its slider compiles with no error and no lint finding. No other example changed.
- Playground thumbnail strip: in view mode, a row of the example plans under the drawing, as plain links with thumbnails in the served HTML, so it works without JavaScript. Choosing one switches the plan in place and keeps the picker in step; the strip is one tab stop, and the arrow keys, Home and End move along it. On a phone it scrolls sideways.
- Playground room facts: pointing at a room shows its name, its area (net when `describe()` computes it, else on wall centrelines, labelled either way) and its size; clicking it opens a card with its area, use, neighbouring rooms, doors and windows, and in edit mode a Jump to source (Escape or × closes it). One line under the drawing sums the plan, such as `57 lines of ArchLang → 3 rooms · 45.05 m² (net)`.
- Playground **Make your own**: a sheet that lists every way to get a plan of your own at equal weight, with the commands to copy for each coding agent and two links for the most-asked questions. Opening it sends nothing; **Start from this plan** stores the plan as a short link when clicked, and falls back to the full link when it cannot. A note beside the chat links says that opening a chat puts the plan in that site's address. After the third plan switch, or once a slider has been let go, one note that can be dismissed points to the sheet, once per browser.
- Playground **Checks**: a header toggle that draws, over the drawing, the rings `arch preview --review` draws (every warning of `compile()` and of `lint()`'s default checks), with a list of the findings, each with its code, message and fix hint. Choosing one highlights its ring and, with Source open, puts the caret on its statement. Off by default; downloads and copies are the same with it on or off. The picker's new "Try Checks" group holds a playground-only plan with one thing to fix.

## [1.55.0] - 2026-11-05

### Changed

- Arithmetic on a positioning axis in an opening's position (`door … on w at axis.2 + 500`, and under `from` or `%`, or `between … at axis.A - 1000 from start`) is refused with `E_OPENING_DATUM`. It used to be a plain distance along the wall from its start, so it stood off the axis on any wall that does not start at 0, without a word. The hint gives `at axis 2`, and the distance along this wall that reaches the plan coordinate the expression meant (`at 2500` on a wall from `(1000,0)` with axis 2 at x = 3000). The bare `at axis.2` still stands on the axis.

### Added

- L-shaped voids with a railing (#405). `void [id=] polygon (x,y) (x,y) (x,y) (x,y) …` takes a ring whose every edge is horizontal or vertical (an L, a U, a notch): it is cut into the cells of the grid its own corners make and draws one dashed outline with the diagonals of each cell, the same drawing however the void is turned or mirrored. The checks written on rectangles (the walking grid, the stair and furniture checks, `finish`) read those cells and `walls from rooms` reads the ring; none reads the ring's bounding box except the deprecated axonometric view. The 3D preview cuts a polygon void exactly out of a rectangular room's floor; inside a polygon room it cuts one cell and lists the rest as `void-not-cut-non-rect`. A slanted, crossing or degenerate ring is the new `E_VOID_POLY`. `rail` on a void draws a railing (the balcony's symbol, on the new `A-FLOR-HRAL` CAD layer) on the edges it names: side words on a rectangle (`rail top left`), edge numbers on a ring (`rail 1 2 3`, edge `n` from point `n` to `n+1`, 0-based like a wall's `segment <n>`), or `all`/`none` (a `none` among the words wins, then an `all`); leave out a stair's arrival edge. A word or number the void has no edge for is the new `E_VOID_RAIL`. `describe --json` `voids[]` adds `polygon` and `area_m2` on a ring (whose `room` is the room holding most of it) and `rail` when written. A void with no `rail` draws no railing, and a plan that writes neither form is byte-identical. The railing has no height and makes no guarding claim; `keep stacked` refuses a polygon void.
- `--expected-hash <sha256>` on `fix`, `finish`, `repair`, `fmt` and `reroll`, the commands that rewrite a `.arch` file: the command refuses with the new `E_STALE_SOURCE` and exit code `4`, writing nothing, when the input file's bytes do not hash to that SHA-256, both when it reads the file (`--dry-run` and `-o` included) and again just before it writes. The second check narrows the race with another writer; it is not a lock. The flag needs a file path: with stdin (`-`) it is refused (exit 3). Each of these commands' `--json` result now carries `source_hash` (the SHA-256 of the bytes read; a BOM and CRLF line ends count) and, after a file write, `written_hash`; a result that carries the rewritten text (`finish`, `repair`, `fmt` without `--write`, and `fix`) adds `output_hash`, the SHA-256 of that text, which equals `written_hash` when the command wrote it. Agents editing one file in parallel can chain calls without hashing. Human output is unchanged. The MCP tools add `source_hash` (the SHA-256 of the input `source`'s UTF-8 bytes) to every result of a call that passed `source`, and `repair`, `fix` and `finish` add `output_hash` for the `source` they return.
- Playground short links. The Share cell's `Link ▾` offers **Copy short link**, `https://playground.archlang.uk/s/<id>`, beside **Copy full link**, the `#z=` link as before; the note between them says a short link stores the plan on archlang.uk's server and the full link does not. The id is content-addressed (the same plan always gets the same link), `/s/<id>` carries link-preview card metadata and then opens the editor on the full link, and `embed.html#s=<id>` draws a stored plan. If a short link cannot be made, the full link is copied and the status line says so. The playground Worker runs a script for `/s/*` and `/api/*` only; every other path is served as before (ADR 0034).
- A short link's preview card shows the plan: `/s/<id>.png` is a 1200×630 PNG of the drawing with the plan's title, and `/s/<id>` names it as its `og:image` and `twitter:image`. A plan that does not compile shows the site's card.
- `W_FURNITURE_ON_VOID`: a piece standing on a `void` of its own storey, a lift shaft or an escalator, where there is no floor (a `void` on the storey above is headroom and is not read; a stair stays `W_FURNITURE_ON_STAIR`'s).
- `archlang import --from openplan3d <file.json>` and the library function `openPlan3dToArch()`: an OpenPlan3D web project (centimetres) or prepared RoomPlan interchange file (metres) becomes `.arch` source, so `lint`, `validate` and `compile` run on it. Walls, rooms (found as OpenPlan3D finds them, from closed wall loops), doors with their hand and swing, windows with sill and head, openings, straight stairs, square columns, furniture with an ArchLang fixture family, and floors as `level` blocks are carried over; everything else is listed in the `--json` report with a reason and gives `W_IMPORT_DROPPED`. A file OpenPlan3D's validators refuse gives `E_IMPORT_FORMAT`, one too large to convert `E_IMPORT_LIMIT`. `docs/import.md` § Check an OpenPlan3D plan.

### Fixed

- `arch finish` on a single-storey plan no longer stands furniture on a `void`, a lift or an escalator; it already kept off them on each storey of a plan with `level` blocks. No shipped example's or test plan's `finish` output moves.
- `arch finish` counts the rows of the NOTES table and the DOOR & WINDOW SCHEDULE when it picks a sheet. It fitted the band on the room schedule and legend alone, so a plan that already wrote `notes` or `schedule openings` could be fitted on a band shorter than the one drawn; finish's own overflow check then refused the sheet and added no `paper` or `scale`. It now picks the smallest sheet that holds the real band.
- `-o some/new/dir/plan.svg` (on `compile`, `watch`, `preview`, `md`, `repair`, `fix`, `finish` and `new`) creates the missing directory, as `batch -o <dir>` always has, instead of failing with a raw `ENOENT`; a path that cannot be a directory is one `cannot create the output directory` error (exit 1). An `-o` that names an existing directory (also a directory where a `batch` output file would go) is one `it is a directory` error instead of a raw `EISDIR`, and `-o dir/`, which used to write a file named `dir`, is refused because `-o` names a file (exit 1; `batch -o dir/` is still a directory).
- `batch` refuses (exit 3, before writing anything) two inputs that would write one output file, such as `a/plan.arch` and `b/plan.arch` under one `-o`, or one input given twice; the second used to replace the first silently. Names that differ only by case count as one file.
- A Plan JSON round trip (`-f json`, then `--from-json` or `planFromJson`) keeps a room's uses when they come from its label. `label "Hall"` used to come back as `label "Hall" uses entry`, because hall, circulation and entry share the `room_type` `Entrance` (likewise `Laundry` became `uses storage`, `WC` became `uses bath`, `Garage` became `uses storage`, and `Kitchen / Dining` lost `dining`). When the label already reads as the room's `room_type`, the way back now writes no `uses` and the label carries it, as the source did. An authored `uses`, and a `room_type` the label does not read as, are unchanged.

## [1.54.0] - 2026-11-04

### Added

- A `rendered` theme (`theme rendered`, or `CompileOptions.theme`): the presentation palette in the default sans font, with every fixture symbol filled in a soft tint of its family's material (wood, linen, ceramic, stone, foliage, water …). Every other theme draws byte-identically; ADR 0023 is amended for this theme alone. Rugs stay unfilled under it, so nothing drawn before them is hidden.
- `FIXTURE_FAMILY_MATERIALS`, `FIXTURE_MATERIALS`, `familyMaterials()` and their types: each catalogued family's primary (and optional secondary) material, frozen; the 3D package's material slots are pinned to the same vocabulary.
- Twenty fixture families, each with a drawn symbol, a catalogue row and a material for the `rendered` theme: `floor_lamp`, `side_table` (`end_table`), `console_table`, `ottoman` (`pouf`, `footstool`), `bean_bag`, `pantry` (`tall_cabinet`, `larder`), `towel_rail` (`towel_radiator`), `palm` (`palm_tree`), `flower_bed` (`planting_bed`), `boulder` (`rock`), `picnic_table`, `slide` (`playground_slide`), `bollard`, `bike_rack` (`cycle_stand`), `raised_bed` (`vegetable_bed`), `whiteboard`, `printer` (`copier`), `server_rack`, `hospital_bed` and `workstation` (`desk_pod`). They are appended to the legend order, so a plan that names none of them draws, describes and lints exactly as before.

### Changed

- The thirty-four words above were free words before, drawn as a labelled rectangle and judged by no fixture rule. A plan that already used one of them now gets the family's behaviour:
  - It draws the symbol, and a drawn symbol ignores its `label`, so `furniture rock … label "Rock"` no longer prints the word.
  - `facing` on a symmetric family (`floor_lamp`, `side_table`, `end_table`, `ottoman`, `pouf`, `footstool`, `palm`, `palm_tree`, `bollard`) is refused with `E_FACING_SYMMETRIC`.
  - The families with a front (`console_table`, `pantry`, `towel_rail`, `slide`, `whiteboard`, `printer`, `server_rack`, `hospital_bed` and their aliases) take a derived `rotate` under `anchor` and can raise `W_FIXTURE_BACK_TO_ROOM`; `console_table`, `towel_rail`, `slide`, `whiteboard` and `hospital_bed` can raise `W_FOOTPRINT_TRANSPOSED`.
  - `pantry` and `server_rack` are tall units, so they raise `W_FURNITURE_OVER_WINDOW` in front of a window.
  - A `hospital_bed` does a bed's job and a `workstation` a desk's (`W_ROOM_MISSING_DEFINING`, `archlang finish`), a `hospital_bed` is a bedspace in a bedroom's single/double reading, and a chair at a `workstation` or a `picnic_table` is read by `W_SEAT_FACING_AWAY`.
  - Sixteen of the families have a catalogued footprint, so `against` may omit `size` for them.
- The causes of `W_FIXTURE_BACK_TO_ROOM`, `W_FURNITURE_OVER_WINDOW` and `W_FOOTPRINT_TRANSPOSED` (`archlang explain`, the error-code reference) now list the families the rule reads from the catalogue's own flags, so the lists cannot fall behind it.

## [1.53.0] - 2026-11-02

### Added

- `{level}` in `-o` names each storey's file: `archlang compile house.arch -o "storey-{level}.svg"` writes `storey-1.svg`, `storey-2.svg` (issue #405). Without the word a plan writes `<stem>.L<level>.<ext>` as before, and a plan with no `level` blocks refuses it.
- A flag that takes a value takes `--flag=value` as well as `--flag value`, so `--level=-1` works (issue #405). An empty value on a number flag is a usage error, in either spelling: `--level=` and `--level ""` used to read as 0.
- `W_ROOM_OVERLAP` on two rectangles within one `grid` step of touching now says the grid may be why: it rounds each number on its own, which is how rooms that touch in the source come to overlap (issue #405).
- `floor tile|paving|deck|concrete` on a `room` lays a hatch over its floor (issue #405), on every room form and inside a `strip`. It is a pattern and not a colour: it follows the `theme`, reaches DXF as a real `HATCH`, and adds one `legend` row per word; a `tile` or `concrete` floor's row reads `tile floor`, apart from a wall's. `describe()` and `lint()` read the plan as if it were not there, and Plan JSON lists it in `dropped`. In a PDF, which has no pattern fills, a floor is a flat tint, as an `outdoor` surface is. An unknown word is `W_UNKNOWN_MATERIAL` and draws no pattern.
- `mirror` on a `furniture` statement swaps one piece's left and right, and its back stays where `rotate`, `facing`, `against` or an `anchor` put it (issue #405). A handed symbol such as `sofa_l` flips; a symbol with no hand keeps its exact bytes, so nothing gains a hand. It reads the same bit as a reflecting `place`, so the two compose. `describe()` and `lint()` do not move, except the `hand` in `--facts symmetry`. Plan JSON's `mirror: true` on a piece now converts back to source: `E_JSON_MIRROR` stays for doors, dimensions and a piece flattened out of a `place`, whose dotted id source cannot declare.
- A trailing `hidden` takes a mark off the sheet and keeps its fact (issue #405): `north 30 hidden` draws no arrow and keeps the bearing, `scale 1:20 hidden` draws no scale bar and stays the operative scale, and `title hidden` draws no title block. A band with nothing left in it is not reserved, so the fit, the auto-chosen scale and `W_SCALE_OVERFLOW` read the sheet as drawn. `describe()` moves only there: where a freed band lets the auto scale fit finer, or a plan fit at a written scale, its `scale` and `sheet` say so. Plan JSON lists the word in `dropped`, and `arch finish` adds no title to a plan that says `title hidden`. Without the word a plan draws what it drew before.
- `sheet text { … }` writes the sheet's fixed words and its decimal mark in the plan (issue #403): the schedules, the legend, the title block's captions, door and window kinds, the `net` stamp, `UP`/`DN` and the north letter, by stable keys, each keeping its English word until a key replaces it. `decimal ","` prints drawn numbers with a comma. ArchLang ships no translations and there is no `locale`: the words are the author's, and nothing is read from the machine. `describe()`, Plan JSON and DXF numeric fields keep their numbers, `lint()` messages stay English, and Plan JSON reports the block in `dropped`. A table column widens for a word the plan wrote; `W_TITLE_OVERFLOW` now also reports a written caption that crowds its value. Without the block a plan draws what it drew before.
- A wall, a column or a room can stand on the plan's `axes` by label (issue #345). `axis.3` and `axis.B` read a positioning axis as a coordinate in any statement of a plan or a storey: `wall { (axis.2, axis.A) (axis.2, axis.B) }`. One `axes` block serves every storey, and a label the plan does not declare is `E_UNKNOWN_REF`. A placed component keeps its own coordinates, so `axis.3` is refused inside one, and in a `let`, a `place … at` or a component argument, which are read before the axes exist: share a `let` with the `axes` block there.
- `keep on axis` holds a column as well as a wall, read at the column's centre: `keep on axis 3 c` and `keep on axis B c` hold it on a crossing, also through a `place` when written from the storey (`keep on axis 2 wing.c`).
- `W_AXES_DIFFER` warns when one `axes` block comes out as two grids, which a `let` inside a `level` can do without a word.

### Fixed

- A stair's drawn extent now includes its break line, which reaches 6 % of the flight's width past each side. The ink is the same. A stair that is the outermost thing on its page widens the drawing by that much, so the page frames it and its annotation sizes follow; a stair whose reach a wall covers changes nothing. `W_DRAWING_OVERFLOW` can newly fire on a plan whose stair sat within 6 % of a flight's width of the sheet fit. `describe()` and `lint()` do not move.

### Changed

- A stair whose break line alone passes the modelling range is now `E_OUT_OF_RANGE`, a behaviour change: a plan whose footprint stood inside the range with its break line outside it compiled before and is refused now.

## [1.52.0] - 2026-11-02

### Added

- `schedule rooms net` stamps each room with its net area (issue #402). The stamp reads the schedule's NET AREA figure, the one `describe()` reports as `net_area_m2`, to one decimal, followed by `net`: `10.4 m² net`. A room the schedule cannot measure, or that no wall touches, keeps its centreline stamp. The one decimal rounds the table's two, a tie up (9.45 reads 9.5). Without the word every plan draws as before. `describe()` does not change; the longer stamp is fitted like any label.
- A window can run round a corner (issue #401). `window on r.top at corner r.right width 1800` and `window on r.right at corner r.top width 1200` meet at the corner with no wall left between them: the walls' corner goes with the two cuts, and the glass, wall faces and sills mitre. `width` runs to the outer corner. They stay two windows, each with its own wall, `facing` and schedule row, and `describe --json` adds `corner_with`. What is not a true corner of two exterior walls is refused (`E_WINDOW_CORNER`).
- An L-shaped room now has sides (issue #363). On a `room polygon` whose edges are all horizontal or vertical, `right-of` and the other relational clauses, `liv.top` and the other edge datums, `window on liv.left`, `against liv.left` and `in liv anchor …` read the outline's run on that side, never the bounding box. `align` reads that run's ends. A corner anchor needs a vertex of the outline there. Refused, with the runs named: a side of two runs (the prongs of a U), a corner in the notch, `centered`, `liv.cx`, and a piece that would leave the floor.
- `archlang finish` furnishes an L-shaped room (issue #370). A piece stands only where those forms can say, on the outermost runs and the corners of the outline, and the never-worse check decides as before. A notch edge takes no piece. A circle or a slanted polygon is still reported and left as it is.
- A `window` can name its kind: `window fixed`, `casement`, `tilt`, `tilt_turn` or `sliding` (issue #369). Each draws its own small sign inside the wall, and the kind reaches `describe --json` (`windows[].kind`), the TYPE column of the DOOR & WINDOW SCHEDULE, the `legend` and Plan JSON (`window_kind`). `casement` and `tilt_turn` take `hinge left|right`. Left out, the sign stands on both jambs, because nothing supplies a side the plan did not state. `hinge` on any other window is `E_WINDOW_KIND_CLAUSE`. A window with no kind word draws, describes and lints as before.
- `door glazed_sliding` is a glazed terrace door: one fixed and one moving panel in the window's glazing ink, with a slide arrow (issue #369). It is a door in the access graph, the schedule and `describe`, and it takes `slide` and `open` as `door sliding` does. A person passes through the one panel that moves, so `W_DOOR_CLEARANCE` and the route width read half its `width`. The word is not `lift_slide`, because a plan does not show whether a door lifts.
- The language reference says what `width` means on a door: the structural opening, jamb to jamb in the wall, not the moving leaf or the clear glass.
- Plan JSON carries a wall's `arc` and the plan's `paper` (issue #366). An arc is a member of the point it arrives at, `{ "x": 0, "y": 4000, "arc": { "radius": 4000, "dir": "cw" } }`, and the sheet a `paper` member beside `scale`, with `scale_auto` when the scale was fitted. `compile -f json` then `--from-json` reproduces such a plan byte for byte, `bbox_outer` and the sheet included, so `dropped` no longer lists `arc` or `paper`. A plan with neither writes the bytes it always wrote, and an old document still loads. The document stays `version: 1`, so a core older than this one reads a curved or papered document without a word, as the chord and with no sheet: compile it with this core or newer. `dropped` gains `column order`: a `column` written before a `furniture` comes back after it, the same shapes in another order, which only the `paper` row used to cover on `museum.arch`.
- A recipe for converting Plan JSON to another format (issue #343, experimental): the language reference says what a converter has to know, and `tools/plan-to-geojson/` is one complete example, a short script that reads the document and writes GeoJSON (RFC 7946) in local metres. It is a recipe in the repository, not a plugin interface, and the core gains no dependency.
- The DXF has blocks and dimensions (backlog U.13). Each door, window and catalogued fixture is a `BLOCK` with one `INSERT`, on its AIA layer; elements that draw the same shape share a definition, named `DOOR-HINGED-900`, `WINDOW-FIXED-1500` or `FURN-SOFA-2000X900`, and `glazed_sliding` is a door like the others. `dim` and `dims auto` are `DIMENSION` entities that measure along their own line, with what the drawing drew in an anonymous block. Exploded, the file holds the same entities as before, on the same layers, and the SVG and `describe()` do not change. A reader that reads a DXF as a flat list of lines will now find fewer of them: `toDxf({ ...scene })` still writes the flat file. `npm run check:dxf` reads every example back through ezdxf.

### Fixed

- `open between … at …` says what to write (issue #401). `open between` stays centred, and the parse error now quotes the `opening between` statement that places the opening, with your position and width.
- `W_BALCONY_NO_DOOR` no longer accepts a `fixed` or `tilt` window as a way onto a balcony, whatever its sill.
- `W_STAIR_NO_LANDING` now measures a landing between a turning stair's flights (issue #362). It must run the flight's `width` along each flight that meets it, or 1200 mm in a building other than a dwelling, so 400 mm of landing between two flights in line, or a half-turn landing 500 mm deep, is reported once, on the storey the climb starts from. The walking line's length is not the measure: it would pass that half-turn at 1700 mm. A landing at a corner cannot be shorter than `width`, because each flight must meet it whole (`E_STAIR_PIECES`), so there only a wall across it or the 1200 mm can report. A wall counts on a storey the stair rises from, as far up as it stands, and one drawn on a landing's edge is half in it. `describe --facts clearances` lists these landings with `end: "turn"`, and a landing that simply stops short with `by: { kind: "landing-end" }`. A plan with no turning stair gets the same bytes as before.
- A turning stair rising from a storey is read to the height that matters, as a straight flight is (issue #362). The climb spreads over the flights with the landings level, so a wardrobe, a door's leaf or a doorway under the high end of the last flight is no longer reported, and a landing with less than 2 m beneath it is still read whole. `finish` keeps off the whole stair, as before. The coverage report no longer says `block-stair` for a stair whose stops match, because nothing of it is left unread, so `lint --json`'s `coverage` and the `lint coverage:` line change on those plans.

## [1.51.0] - 2026-11-02

### Added

- `archlang finish` furnishes a plan with `level` blocks (issue #364). Each storey is furnished by the rules of a one-storey plan, written inside its own block, so `in <room>` means that storey's room when an id repeats on another level. A piece keeps off a shaft's flights and landings, a flight that passes through the floor from the storey above or below, the storey's own `void`s and its lifts and escalators. "Never worse" is judged per storey: a new warning on one storey is refused even when another storey improved. `changes` and `unresolved` entries of such a plan carry `level`. A one-storey plan gets the same bytes as before, so `finish` can still write a piece on a `void`, a lift or an escalator there. Each gate check compiles and lints the whole building, so `finish` time grows faster than the storey count.
- The Playground has a Takeoff tab (issue #346): wall lengths by category, centreline and face, each room's perimeters and net area, and door and window counts, read from `describe --facts quantities` for the storey on screen. Waste is a box you fill in, blank unless you do, and the CSV is the whole plan in the bytes `archlang takeoff --format csv` writes. The core exports the writer as `takeoffCsv`, and `MAX_WASTE_PCT`.

### Fixed

- `W_EXTERIOR_RING_OPEN` no longer goes silent when a closed porch or garage is built off an open shell (issue #346): the gap is named as it would be without the annex. It now reads each wall's free end, so a fin off an open run no longer pairs with the shell's end, and a wall lower than a door's head, or one round a room named for a place outdoors (a roof terrace, a backyard, a carport), is no longer read as a shell. A garden or boundary wall stays silent, also where it carries a shell's own line past a closed corner.
- `describe` says what the gross internal area leaves out: `totals.gross_internal_area_leaves_out` lists the rooms no exterior ring encloses when an open shell stands beside or off the ring that closes, and `gross_internal_area_all_levels_leaves_out` does the same for the building's figure. Both keys appear on those storeys and plans alone; every other summary is unchanged.
- The `finish` note on a room of a placed component no longer says a plan body cannot name it: `furniture … in u1.bed` works, and the note says so.
- A room's label that does not fit now shrinks (issue #367). The name and area figure are drawn at the first height that clears the walls, the door swings and the fixtures, 3, 2.5 or 2 mm on the sheet, wrapped at a space where that helps, at the clear place nearest the room's centre. 2 mm is the furniture-label size; without `paper` the steps end at that drawing's furniture-label size. So `Abstellraum` in a 1.2 × 0.9 m store is 2 mm of text clear of the door, and `Abstell- raum` breaks at its space. A word is never split, a pinned label keeps its size, and a label that fits does not change. One that clears at no height is reported by `W_ANNOTATION_OVERLAP`, whose hint now says the placer did not find a clear place rather than that none exists.
- `W_ANNOTATION_OVERLAP` and the label pass read a name's width character by character, the wider of Roboto (the PNG and PDF) and Helvetica Bold (a browser's SVG, Arial Bold having the same widths). They assumed half the font size per character, which read `WC` at 0.5 em when it draws 0.77 to 0.83: a "Bathroom" running through both walls of a 1.4 m room went unreported. A CJK character counts as one em, not half. This is an estimate covering those two faces, not a promise for every font.
- `W_ANNOTATION_OVERLAP` now reads a pin in a round room against the circle. A pin in the sliver between the circle and the polygon that approximates it got neither that report nor `W_ROOM_LABEL_OUTSIDE`.
- `archlang compile plan.arch -o plan.pdf` with no `-f` now writes a PDF. It wrote SVG bytes under the `.pdf` name and reported success, and the same held for `.png`, `.dxf`, `.txt` and `.json`. `-f` still wins, and an unknown extension still means SVG.
- The Playground's PDF of a plan with a `paper` statement is now that paper's size, so its scale holds. It was a page of the raster's pixel size, about 1.4 m wide.
- `W_NO_ENTRANCE` on a storey of a building that has a way in on another storey says which storey and what is missing there: no stair joins it to another storey, its stair stops on no other storey, the stair lands on no room there, or the stair starts in a room nobody can walk to. It said "the plan has no exterior door" although another storey had one. A plan of one storey and a building with no way in at all keep that sentence, and which storeys warn has not changed.
- `W_BALCONY_NO_DOOR` no longer accepts a window that the plan says stops above the floor: a window with an authored `sill` above 0 is not a way onto a balcony. `sill 0` still counts, and so does a window with no `sill` clause, because its 900 mm is only the default.
- `W_FURNITURE_OVER_WINDOW` also reports a low piece standing against a `sill 0` window, on the wall's face. `describe --facts clearances` lists those pieces under `low_units`, and a plan with no such piece has no such key.
- `window on liv.top` now resolves on an edge that is part exterior, part partition, when the whole window lands on one exterior wall. So do `door on` and `opening on`. The position still counts along the whole room edge, and `center` is still that edge's middle. A span that crosses two walls or lands on a partition stays `E_OPENING_HOST_AMBIGUOUS`, and its hint now quotes the nearest position on each exterior wall, where one exists. An edge with no exterior wall standing on it is `E_OPENING_NO_SHARED_WALL`, whether it carries one wall or several.
- A `door` or `opening` `between` a room the plan does not have, or one that could not be placed, now says so about the name you wrote. It reported a datum, `nosuch.top`, that the line did not contain.
- `archlang batch -o <dir>` creates the directory, however deep, where it failed every file with a raw `ENOENT`. A plan that does not compile creates nothing.
- `W_SWING_OBSTRUCTED`'s hints no longer tell a door on a wall derived by `walls from rooms` to write `on <wall>`, since such a wall has no id. A door placed by rooms is told its own clause, and one placed by a point is told `at (x,y)`.
- `W_SWING_ROOM_NOT_ADJACENT` and `E_SWING_SIDE` no longer follow a door whose placement was already refused. A door that resolves still gets them.

### Changed

- `describe --json` reports where a `between` door or cased opening landed, as `centreline_at`: the centre of its span on the wall's centreline, in plan millimetres. A `from start` there counts from the shared run, which the source alone does not show. Other doors and windows are unchanged.
- The `archlang-export` skill says what to do where the CLI cannot run: stop after the first failure, then use the MCP tools and the Playground. In ChatGPT's sandbox `npx` cannot reach npm.
- The OpenAI listing's third starter prompt asks for an A3 sheet and a PDF download link, which the hosted tools can deliver. `build:openai-plugin` takes `--plugin-version=<version>`, so a listing update does not need a core release.

- The MCP `compile` tool's title is "Compile a floor plan to a drawing". The longer title listed output formats, and the OpenAI plugin directory's scan flagged it as unclear. The tool's name, description and behaviour are unchanged.

## [1.50.0] - 2026-11-01

### Added

- A quarter-turn or half-turn `stair` (issue #362): `stair id=s dir up width 1000 { flight at
  (2630,1100) size 1000x1530  landing at (2630,100) size 1000x1000  flight at (1100,100) size 1530x1000
  }` is one stair of authored rectangles in climbing order, with one UP or DN, one walking line and one
  break line, and each flight's direction comes from what it touches. The notch it wraps round stays
  floor. To draw the next storey, copy the block and change only `dir`. `E_STAIR_PIECES` refuses
  pieces that do not make one stair, and `describe` adds `flights[]`, `landings[]` and `turn` on this
  form only. `W_STAIR_TOO_STEEP` reads the sum of the flights with one going fewer per landing, so a
  stair too short is reported once, for the whole stair, as "11 goings and a landing", and it reports a
  sum that passes on flights that cannot hold those goings whole. Foot, head, door swings, side entry,
  furniture and the walk all read the pieces, never the box, and a stair's own pieces cut its landings
  short as they cut the walk. The same id on two storeys is one shaft: `W_SHAFT_FOOTPRINT_MISMATCH`
  asks for the same block on both stops, and a straight flight over or under a block always mismatches.
  A block that climbs on from a storey is stepped off at the head of the lower stop's last flight and
  boarded at its first, and where those stand in two rooms `describe` adds `steps_off` to the stop.
  Two stops of the same block that meet at one head owe one landing there. Where the stops do not
  match, the mismatch is the report: the head of the flight from below is not read, and each stop
  stands as what it says, one that comes down as a stairwell and one that rises as a stair rising
  from its floor. **Three readings are strict, and the coverage report says `block-stair`:** the
  landings between flights are not measured; on a storey a block rises from with no flight arriving,
  every piece stands whole with nothing passed under; and that head on stops that do not match is not
  read, a straight flight beside a block included. `keep stacked` compares a block's bounding box.
  There is no `shape` shortcut and no winder: draw a winder as a landing. No plan without the form
  moves: not the drawing, `describe()`, the overlay, the Scene or the step count, and `lint()` only by
  the hint below.

### Changed

- `W_STAIR_TOO_STEEP`'s fix and hint suggest a block stair with a landing again, now that a landing
  replaces one going. The hint is one string on plans that raise the code; no warning came or went.

## [1.49.0] - 2026-11-01

### Fixed

- A ring too long to check for self-intersection now stops with `E_STEP_LIMIT` instead of running for
  tens of seconds. The check tests every pair of a ring's edges and nothing counted that work,
  so a `room polygon` of 6,000 vertices compiled with no diagnostic after 18 million pairs. Each pair
  is now one evaluation step, charged before the check runs, for `room`, `outdoor` and `roof polygon`,
  `roof overhang` on a wall ring and a site `boundary`. A ring of up to about 3,000 vertices still
  fits the 5,000,000-step budget, and the largest in the corpus spends far less. No drawing,
  `describe()`, `lint()` or diagnostic of a plan under the budget moves; a plan with no such ring
  spends the same steps.
- Polygon and round rooms whose boxes overlap no longer run for minutes.
  `W_ROOM_OVERLAP`'s exact test read every edge of both rings and counted nothing, so 100 thin
  staircase rooms of 300 vertices, under the budget, spent 376 s in it with no diagnostic. The test
  now reads only what reaches the window the two boxes share, which leaves two round rooms that clip
  at a corner a few edges to read, and pays for those reads at the budget's own rate, charged before
  they run. That plan is one `E_STEP_LIMIT` in about a second, reported at the pair of rooms being
  tested. A pair a box rejects and a pile of coincident rooms stay free, and 400 packed round rooms
  spend under 1 % of the budget. `W_ROOM_OVERLAP`'s wording stays, and its answers do except in one
  case: two disjoint edges on one skew line, at full-precision coordinates, could read as crossing by
  rounding alone, so `main` warned about rooms on opposite sides of a line. That false warning is gone.
- The bound has a real edge, and this is it doing its job: several hundred polygon or round rooms
  whose boxes all overlap one another now reach `E_STEP_LIMIT`. On a stack of round rooms 380 compile
  and 400 do not, where the old test compiled 400 in about 2 s. Such a plan piles rooms on one spot. Move them apart so their boxes clear each other, draw them
  as rectangles, which need no ring test, or split the plan into separate files: storeys share one
  budget, so moving rooms to another `level` does not help.
- `W_OUTDOOR_OVERLAPS_ROOM` no longer runs unbounded in `lint`. It asks the same ring question after
  the resolution, where nothing counts, so many long ground and room outlines took tens of seconds with
  no sign of why. It now adds each surface up first, in source order: a surface that no longer fits the
  same budget is not judged, the others still are, and the lint coverage says so (`outdoor-budget`).
- `E_STEP_LIMIT`'s message and catalogue entry no longer blame "loops, calls or strings" alone. They
  name a polygon of thousands of vertices and many polygon or round rooms whose boxes overlap, which
  is what a plan with no loop has done.

### Added

- A rectilinear `room polygon` in `walls from rooms` (issue #363, first part): a polygon whose every
  edge is horizontal or vertical joins the set and stays one room, with one stamp and one area. The
  statement derives the ring round it and a partition on each edge it shares; a pair that shares
  several edges gets one partition per edge, and `between A and B thickness t` sets all of them. What
  this does not do yet: `liv.top`-style datums, `right-of` against the room and anchored furniture in
  it still refuse a polygon, and `open between` on a pair with several edges is refused
  (`E_OPENING_HOST_AMBIGUOUS`). `wall … between` and `wall … around` stay rectangle-only. A polygon with
  a slanted edge and a circle room keep `E_ROOM_NOT_RECTANGLE`, reworded to say rectangular or
  rectilinear. No other plan moves: not the drawing, `describe()`, `lint()`, the diagnostics, the Scene
  or the step count.
- `door|opening between` on a rectilinear `room polygon` (issue #363, second part). A pair that shares
  one edge works as it always did. A pair that shares several needs a position that picks one, and
  that is `at <mm> from <room>.<edge>`, with an edge that meets one of them at an end:
  `door between liv and bed at 1500 from bed.top`. `at center`, `from start|end`, `at axis` and no
  position are `E_OPENING_HOST_AMBIGUOUS`, whose hints quote the position for each edge; two polygons
  have no edge words, so there the hint quotes `at (x,y)`. A lint hint about such a door keeps the
  edge the author wrote. The refusal of `open between` on such a pair now quotes the `opening` that
  opens each edge.

### Changed

- `door between` naming a circle room or a polygon with a slanted edge says what the line needs, and
  no longer names `<room>.top`, which the line does not contain. The code stays
  `E_ROOM_NOT_RECTANGLE`; only the message and a new hint move, on those plans alone. A `door between`
  naming a room that cannot be seen or placed keeps its message.

## [1.48.0] - 2026-11-01

### Added

- `W_EXTERIOR_RING_OPEN` (lint, issues #346, #370): exterior walls that stand on a room and close
  nothing, on the reading `describe` omits the gross internal area on (`no-closed-exterior-ring`), so a
  1000 mm gap in a shell no longer passes `validate` and `lint`. The message gives each gap's two ends;
  the fix text quotes the wall that closes a straight gap. It also names a second, open building beside
  a closed one, which that reason could not. It stays silent on a storey with no room or no exterior
  wall, on a run that stands on no room (a garden wall), on runs along one straight line, on an end
  that meets a wall of any other category, and on what `W_WALL_END_SHORT` reports: every gap goes to
  exactly one of the two. A `status demolish` wall closes nothing. A closed annex built off an open
  shell (a porch, a garage) still hides it, and `describe` then gives only the annex's floor. Fires on
  the open-ring fixture and on no shipped example; of the plans written inside the tests it fires on
  eight, each an exterior wall that really is left open. No drawing and no `describe()` output moves. A
  consumer that classifies lint codes sees a new warning.

### Fixed

- `W_STAIR_TOO_STEEP` no longer advises drawing the climb as two flights with a landing (issue #362).
  Lint judges each flight against the whole storey, so that advice produced the same warning twice.
  The catalogue fix text (`arch explain`) and the per-instance hint now advise only lengthening the
  flight or correcting a wrong `height`, and say a stair split into separate flights is still judged
  flight by flight. Wording only: firing, severity and rule logic are unchanged.

- `open between` boundaries at one point (issue #368, which 1.47.0 fixed for four of them). Three open
  boundaries of a tee no longer leave a pier, and where one wall is left standing, three of four open at a
  crossing or two of three at a tee, it ends flush on the point instead of running half a thickness past it,
  across its own width whether it is thicker or thinner than the open runs. A run with a narrower `width` that
  stops short of the point, or with another opening on it, is that wall. A wall written by hand, or the ring,
  touching the point draws what it drew. The drawing alone moves: `describe()` and `lint()` do not.
- A door or window beside an `open between` boundary (issue #368). A boundary voided over its whole clear span
  no longer counts as a meeting wall for `E_OPENING_NIB` or `W_OPENING_AT_JUNCTION`, nor in what those rules
  quote, because nothing is built there, so the reported door now compiles, with no `W_SWING_ROOM_NOT_ADJACENT`
  (that warning was the refusal's follow-on: a refused door has no wall). A narrower opening keeps today's
  reading. An opening on a wall that stops at the boundary with nothing carrying on past it stays refused or warned,
  its jamb beside a free end, and the message now names the boundary and that end instead of a wall that is not
  drawn. A plan that relied on the refusal or the warning sees neither now. A relational door or window in a plan
  with such a boundary spends more evaluation steps, for the scans past its host's ends.



- Plan JSON's report of what it leaves out (`dropped`, issue #366) now reaches the two paths that
  lost it: `batch -f json` adds `dropped` to each file's `--json` row and prints the same stderr notes
  as `compile`, and the MCP `compile` tool with `format:"json"` returns `dropped` (per storey with
  `level`). The field is absent when nothing was dropped; exit codes and the Plan JSON are unchanged.
- `finish` names every room it leaves empty (issue #370). A room whose use has no row in the furnish
  table (`hall`, `circulation`, `entry`, `storage`, `garage`, `utility`), or of no known use (no `uses`,
  and a label the vocabulary does not hold), stayed empty with `unresolved: []`, although the skill and
  `llms-full.txt` say an empty room is named there. It now has a note with the use that has no row, or
  with the uses that would furnish it, so a plan labelled `"Schlafzimmer"` no longer reads as nothing
  to do. Such a room still gets no piece, and what `finish` writes is unchanged: across the tracked
  `.arch` files no `source`, `changed` or `changes[]` moved. `FinishNote` gains an optional
  `scope: "outside-table"` on these notes: `unresolved` is now non-empty on any plan with an empty hall
  or store, and such a note asks nothing unless the room should hold furniture, so a consumer that
  treats a non-empty `unresolved` as a failure should filter on `scope`. The playground does: it lists
  these rooms apart, and they count as neither unresolved nor a reason to open Lint. A no-row room whose
  only piece is declared `in` it but stands elsewhere gets the `W_FIXTURE_WRONG_ROOM` note instead.
### Changed

- `spec.llm.md` says how to enter a `stair` from the other end (issue #370), which agents did not
  find: a flight has one entry, and placing it from a `component` swaps that end, `mirror y` for a
  portrait flight (a `dir up` entered from the north) and `mirror x` for a landscape one (from the
  west). `mirror y` leaves a landscape flight's entry where it was. Paid for by 1,088 characters of
  repetition, so the spec goes from 29,999 to 29,147 of its 30,000-character cap, with room for the
  L-shaped room and block stair lines still to come. No compiler output moves; the mechanism is
  1.37's.
- Three inputs that gave a bare `E_PARSE` now carry a `= help:` line (issue #370): a hyphen in an `id=`
  name ("ids are letters, digits and `_`"), a `,` between `uses` kinds ("separate uses with spaces"),
  and a `;` at a line end ("statements end at the line break"). Code, message and span are unchanged;
  each hint fires only in the case it describes, and none of the forms is accepted.

## [1.47.0] - 2026-10-31

### Added

- `W_WALL_END_SHORT` (lint, issue #346): a wall whose free end stops up to `wallGapMm` (100 mm by default,
  `null` turns it off) short of another wall it runs straight toward, measured on the drawing (from the end cap the
  renderer draws half a thickness past the last point), so the two leave a visible slit instead of
  joining. Measured first: the other closure cases (an open exterior ring, a gap between rooms) are
  already named by `describe`'s `gross_internal_area_omitted: no-closed-exterior-ring` and the enclosure
  rules, so only the near-miss is new.
- `W_FURNITURE_ON_STAIR` (lint, issue #364): a piece on the part of a `stair` a person cannot stand
  under (a stairwell's whole footprint; a rising flight's run with under 2 m of headroom, so a wardrobe
  under its high end is fine), or (a rug and a wall cabinet aside) on the landing the flight owes,
  measured as `W_STAIR_NO_LANDING` measures it. Measured
  first: no existing code read a piece against a flight, so `finish`'s never-worse check passed one.
  Fires on no shipped example or corpus plan. A consumer that classifies lint codes sees a new warning.
- `compile -f json` now says what Plan JSON could not carry (issue #366), as it always has for keeps:
  a wall's arc edge (exported as its straight chord), `paper`, a `scale` or `angle` on a `poche` wall, a
  circular room (exported as a 48-sided polygon), a room's `label … at`, every `stair`, `elevator`,
  `escalator`, `roof`, `void`, `outdoor` and `fence`, `zone`, a storey's `level` number and name, `axes`, a
  `site` boundary, `schedule`, `legend`, `notes`, `theme`, `style`, `accTitle` and `accDescr`. One `note:`
  on stderr per clause, `dropped[]` in the `--json` envelope, and `dropped` on `planToJson()`. The exit
  code and the document are unchanged, the format gains no field, and a plan that drops nothing
  prints what it always did.
- An experimental import recipe (`docs/import.md`, preview-and-remodel card G3): `tools/mask-to-plan/`
  turns a floor-plan label mask (a PNG with one class per pixel value) into a rooms-only Plan JSON,
  room rectangles plus a `walls_from_rooms` statement, which `compile --from-json` already accepts;
  `validate` and `takeoff` then run on the result. Python with numpy, SciPy and Pillow, outside the
  npm package; the compiler gains nothing and reads no image. No doors, windows or furniture are
  recovered. The worked example's floor areas match the mask's within 1 %
  (`test/tools-mask-to-plan.test.ts`).

### Fixed

- Room labels in small rooms (issue #367). `W_ANNOTATION_OVERLAP` now also reports a room's name or area
  figure printed over a wall or a door's swing, or running off its own floor, measured on the drawn
  sheet at the width the text draws on average. And the label pass never moves a label further off
  its floor than where it started: a name wider than its room still slides along the room, but it
  is no longer walked sideways through the wall and out of the building with no warning. Plans whose
  labels used to leave their room this way draw those labels in a new place. The drawing still
  neither shrinks a label nor draws a leader to it.
- Four `open between` boundaries meeting at one point no longer leave a free-standing pier one
  partition thick at the crossing (issue #368): no wall is drawn at the crossing in the SVG, PDF, PNG or DXF, though a DXF keeps each
  opening's outline on `A-DOOR`, as it does for every opening. `describe()` and `lint()` do not
  move, and neither does a plan with three of the four open (a T keeps its square too), a `width`
  that keeps some wall at the crossing, a door on the square, or another wall on the crossing.

- `arch finish` no longer furnishes over a stair (issue #364, part 1): no piece, and no piece's front
  strip, is placed on a flight or its landing. A plan with no stair furnishes as before.
- `validate --intent`, `score --brief` and `validateIntent()` read every storey of a plan with
  `level` blocks (#365). `rooms`, `roomsInclude` (with its `areaM2` and `windows`), `totalAreaM2` and
  the advisory `adjacency` saw only the lowest storey, so a correct two-storey house could never
  pass. They now cover the building, as `grossInternalAreaM2` does; policy B allows one surplus
  circulation room per storey, so a house with a hall and a landing a brief did not list still
  passes `rooms`; a room id repeated
  on another storey stays a different room. `describe()` is unchanged, and a single-storey plan gets
  byte-identical results.
- Three more resolvers no longer read a `status demolish` wall (G8, the same defect class as the flush
  fix below; each now matches the plan with that wall deleted): a balcony's derived rail keeps the
  balustrade edge beside a demolished wall; `dim faces|clear` no longer measures to a demolished face
  (`W_DIM_NO_WALL`, as the twin says); and a category reference (`door on partition at 50%`,
  `dim radius <category>`) names only the walls that stand, so one demolished and one standing partition is
  no longer `E_ATTACH_WALL_REF`. A door on a reference that names only demolished walls is still
  `E_OPENING_ON_DEMOLISHED_WALL`. Stated behaviour change: `dim radius` on a wall that is only
  demolished used to measure it and is now `E_DIM_CURVE_REF`, whose message says why.
- `furniture … in <room> anchor <a> flush` no longer measures from a `status demolish` wall's
  face: an edge whose only wall is coming out measures from the room edge, as an unwalled edge
  does, and the turn an anchor derives reads only the walls that stay. The piece lands where the
  plan with that wall deleted puts it.
- `roof overhang <mm>` with no `wall` clause follows the one closed `exterior` wall that stays, so
  a demolished shell beside a new one is no longer ambiguous (`E_ROOF_AMBIGUOUS`), and a plan whose
  only shell is demolished says so. `roof overhang <mm> wall <id>` naming a demolished wall is
  `E_ROOF_WALL`: a demolished wall holds no roof.
- `E_FURN_AGAINST_DEMOLISHED_WALL` for `against wall <id|category>` now points at the wall
  reference, not the whole `furniture` statement.

A plan with no demolished wall draws, describes, lints and reports diagnostics to the same bytes.

### Docs

- A "What is new in 1.44 to 1.46" page (`docs/whats-new.md`, published at `/whats-new`) with one example for each of `takeoff` and `describe --facts quantities`, `impact --lock`, wall `status`, imperial lengths, `preview --review`, `--overlay circulation` and `keep stacked` with its two stair checks; the README and `docs/overview.md` link to each section (preview-and-remodel card G1). Docs only: no compiler output, `describe()` or `lint()` moves, and `spec.llm.md` is unchanged.

### Changed

- **The MCP shim's and the VS Code extension's core ranges are re-pinned to this release.**
  `@chanmeng666/archlang-mcp` 0.2.30 re-bakes its spec, `llms-full.txt`, grammar and schemas when
  it is packed; the VS Code extension 0.35.0 bundles this core. `@chanmeng666/arch-plan` is
  unchanged at 0.1.1 (its peer range `^1.42.1` admits this release).

## [1.46.0] - 2026-10-28

### Fixed

- An `open between` of a `walls from rooms … status demolish` statement, which the analysis has
  dropped with its wall since B3a, is no longer drawn (the openings pass, its DXF entity) either:
  the drawing agrees with `describe()`. The dashed outline keeps the gap it cut, the wall as it
  stands before the works. A plan with no demolished wall draws, describes and lints to the same
  bytes.
- A piece of furniture can no longer back onto a `status demolish` wall: `against wall <id>`
  naming one, or `against <room>.<edge>` where one is the only wall on the edge, is the new
  resolve-time error `E_FURN_AGAINST_DEMOLISHED_WALL` (as a door in one is
  `E_OPENING_ON_DEMOLISHED_WALL`), and `against wall <category>` names only the walls of that
  category that stay.

### Changed

- **The MCP shim's and the VS Code extension's core ranges are re-pinned to this release.**
  `@chanmeng666/archlang-mcp` 0.2.29 re-bakes its spec, `llms-full.txt`, grammar and schemas when
  it is packed; the VS Code extension 0.34.0 bundles this core. `@chanmeng666/arch-plan` is
  unchanged at 0.1.1 (its peer range `^1.42.1` admits this release).

## [1.45.0] - 2026-10-28

### Added

- Wall `status` is drawn (preview-and-remodel B3b). A `status demolish` wall is a dashed outline
  with no poché, drawn beneath the walls that stay so its dashes stop at a standing wall's face; the
  standing walls are drawn as the plan after the demolition has them (a door the analysis re-hosts
  onto a standing wall is cut through it). A `status new` wall draws as any wall. The drawn
  `schedule rooms` NET AREA and TOTAL and `--overlay circulation` now read the plan after the
  demolition, so the drawn table equals `describe().schedule` on every storey (the exception B3a
  documented is gone). The `legend` adds a `demolished` row (a dashed swatch) only when a wall is
  demolished. The DXF files a demolished wall on `A-WALL-DEMO` (dashed) and a new one on
  `A-WALL-NEWW`, declaring each only when used; `SceneWall` carries `status` when written. New
  example `examples/remodel.arch`. A plan that writes no `status` draws, describes, lints and
  exports to the same bytes.
- New exports `hatchKey` and `hatchOf` and the `HatchSpec` type: the key `joinWallSet` groups wall
  fills by, so a caller names a wall's group as `hatchKey(hatchOf(wall))` instead of rebuilding its
  format (ADR 0031, amended). No function body changes; every output is byte-identical.

### Changed

- **The MCP shim's and the VS Code extension's core ranges are re-pinned to this release.**
  `@chanmeng666/archlang-mcp` 0.2.28 re-bakes its spec, `llms-full.txt`, grammar and schemas when
  it is packed; the VS Code extension 0.33.0 bundles this core. `@chanmeng666/arch-plan` is
  unchanged at 0.1.1 (its peer range `^1.42.1` admits this release).

## [1.44.0] - 2026-10-28

### Added

- Imperial length input: `12ft`, `6in` and `12ft6in` are length literals (also in `WxH`, e.g.
  `12ftx10ft`), converted exactly (1 in = 25.4 mm) and rounded half away from zero to a whole
  millimetre per literal (`1in` = 25, `0.5in` = 13, `12ft6in` = 3810). `12'6"`, `1/2in`, `6in12ft`
  and `12ft6` are refused with the new `E_IMPERIAL_FORM`, whose message names the accepted forms.
  Input only: every output stays in millimetres, and a plan written in feet compiles to the same
  bytes as its millimetre twin. The editor grammars and the GBNF grammar read the new suffixes.
- `archlang impact … --lock <id,…>` (and `impact(before, after, { lock })`): a lock check without
  syntax. Each locked element that moved, resized, was re-hosted or re-thickened, changed its door
  swing or another resolved field, vanished or appeared is `E_LOCKED_ELEMENT_CHANGED` with its span
  on both sides (`lock.violations` in `--json`), and the command exits 2. A lock names only an
  element whose `id=` was written: a lock on an assigned id (which shifts when a statement is
  inserted ahead of it), on a name neither version carries, or above the lowest storey is refused
  with `E_LOCK_UNNAMED`. New exports `checkLocks`, `parseLockList` and the `ImpactLock`,
  `LockViolation`, `LockRefusal`, `LockSpan`, `LockSide`, `LockElement` types.
- `describe --facts quantities` and `arch takeoff --format csv|md` (preview-and-remodel B4): an
  opt-in facet of geometric quantities per storey, with each figure's convention in its field name.
  Per wall category: `length_centreline_mm`, `length_face_mm` (the outline of the union of the wall
  bands, before openings, credited to the wall whose band edge it lies on) and, only when the plan
  authors a height, `face_area_before_openings_m2`. Per room: `perimeter_centreline_mm`,
  `perimeter_net_mm` (the outline of the room less every wall band) and `area_net_m2`. The storey's
  `floor_area_net_m2`, and `floor_area_with_waste_m2` only when `--waste <pct>` is passed (never a
  default; `DescribeOptions.wastePct` in the API). Door counts by kind and width, window counts by
  width. `takeoff` writes the block as a one-figure-per-row CSV or Markdown tables, or JSON.
  Definitions in `docs/analysis.md` § Quantities. `describe()` without the fact is byte-identical;
  no diagnostic is added.
- Wall `status existing|demolish|new` (preview-and-remodel B3a), on a `wall` (after `height`)
  and on `walls from rooms` (after the thicknesses, for every wall it derives). It draws nothing
  yet: a plan marking a wall `demolish` draws exactly the bytes it draws without the clause. A
  `demolish` wall encloses nothing, hosts nothing (a door, window or opening in it is the new
  `E_OPENING_ON_DEMOLISHED_WALL`) and counts in no net area, and where it stood between two rooms
  the access graph, circulation and the reachability and enclosure rules join them across its run;
  `existing` and `new` walls are walls. `describe --json` adds `wall_status` (the count by status
  and each wall's status) only on a storey that writes one; Plan JSON carries `status` on walls
  and on `walls_from_rooms`, in the schema. A plan that writes no `status` compiles, describes and
  lints to the same bytes (`test/wall-status-byte-identity.test.ts`).
- Package-root exports for downstream consumers of a resolved plan (ADR 0031): `resolvePlan` (the
  complete parse → link → resolve path; unlike `resolveAll(compile(src).ast)` it keeps imported and
  placed content), `joinWallSet` and `loopsToPolygons` (the wall joinery, with the `split` argument
  that yields one ownership polygon per wall), `doorSwing` and `doorLeaves` (a door's leaves; a
  `double` door's two come only from `doorLeaves`), the 14 types their signatures reach
  (`AnalyzeOptions`, `JoinableWall`, `JoinedWallSet`, `JoinedCut`, `JoineryResult`, `JoinerySplit`,
  `Edge`, `EdgeLoop`, `Arc`, `Opening`, `DoorLike`, `DoorSwing`, `DoorHinge`, `DoorSwingDir`) and the
  element type names `ROpening`, `RStair`, `RElevator`, `REscalator`, `RRoof`, `RVoid`, `ROutdoor`,
  `RFence`. Append-only; the promise is recorded in ADR 0031. `test/public-surface.test.ts` now
  derives the closure of these signatures. Output byte-identical.
- `W_GARAGE_OPENING_UNDERSIZED` (card B6 of the preview-and-remodel programme), validity layer, on by
  default: a rectangular `garage` whose `door garage` is narrower than 2400 mm (one car, or none drawn),
  or, with two or more cars, has neither a door 4200 mm wide nor two doors 2400 mm wide. The figures
  are common practice for a sectional door, not a published standard, and the catalogue says so. It
  judges the opening only; `W_GARAGE_TOO_NARROW` keeps the room's width. No shipped example warns.
- `W_ACCESSIBLE_WC_SIDE_WALL` (plan card PS2.74), validity layer, on by default: a `wc` in a room
  whose label says "accessible", "wheelchair" or "disabled" (not negated: "Non-accessible" is not), with
  its centreline farther than the new ruleset field `wcAccessibleSideWallMaxMm` (500 mm in every
  profile) from the face of the straight wall on either side, so no grab rail reaches it (Approved
  Document M4(2) Diagram 2.5 and M4(3) Diagrams 3.11, 3.16, 400–500 mm; ADA 604.2's 16–18 in lies
  inside). A pan over twice the figure wide files the new `wide-wc-pan` coverage skip. Hint only, no
  fix. The `museum` and `practice-office` examples' accessible-WC pans move into the band.
- `W_EXIT_APPROACH_BLOCKED` (plan card PS2.69): furniture inside the clear floor of an exterior exit (914 mm deep, the door's width up to 1200 mm; 1220 push / 1525 pull under `accessibility-advisory`; new ruleset fields `exitApproachMm`, `exitApproachPullMm`).
- Tests only (plan card PS2.77): `test/fixtures/storeys-eaves-overflow.arch`, a two-storey plan whose
  building fits its sheet and whose upper-storey eaves alone raise the building-level
  `W_DRAWING_OVERFLOW`, restores two coverage losses since every example fits its sheet: the
  storey oracle compares that diagnostic under the group, and the overflow suite reads it off a
  multi-storey plan as authored. No shipped example, SVG, `describe()` or `lint()` moved.
- `W_BED_UNDERSIZED` (validity, `furniture`, stage `fixtures`; plan card PS2.67): a `bed`,
  `double_bed` or `bunk_bed` drawn under 1900 mm long or 750 mm wide, the smallest standard UK bed
  (Which?'s UK bed-size table, 2026: a consumer magazine, not a standard). New ruleset fields
  `bedMinLengthMm` and `bedMinWidthMm` (`null` turns either off); `crib` and `cot` are never judged.
  No shipped example moves; the first-contact clinics' examination couches drawn as `bed` warn.
- `describe --facts clearances` (plan card PS2.72): an opt-in facet printing, per storey, what
  each clearance rule measured, read through the rules' own measures under the default ruleset: a
  WC's sides, a tall unit's and a hob's cover of a window (with the hob's distance off the window
  wall's face and whether it reads as under it), a hob's nearest tall unit, a doorway's clear width
  and approach, a stair's run and landings. `describe()` without the fact is byte-identical;
  `lint()` is unchanged.
- Six stair-safety lint rules (plan cards PS2.11e's stair bullets, PS2.34, PS2.15), validity layer,
  on by default, in a new `stairs` coverage family (`W_SHAFT_FOOTPRINT_MISMATCH` in `vertical`).
  The landing is the square beyond a flight's end as wide as the flight (Approved Document K 2013
  1.20; at least 1200 mm long outside a dwelling, 1.23a), on the end the flight is entered from on
  that storey (its foot going `up`, its head coming `down`). `W_SWING_OVER_STAIR`: a hinged door's
  quarter-disc over the flight (on a storey it rises from, only the part lower than the door's
  head; a stairwell whole), over the head landing, or within 400 mm of the bottom step (AD K 1.24,
  Diagram 1.8; the whole foot landing outside a dwelling, 1.23b). `W_STAIR_NO_LANDING`: a wall, a
  door's closed leaf, a void at the foot, or the end of the floor nearer than that landing, measured
  across the middle half of the flight (a cased opening is passable). `W_STAIR_SIDE_ENTRY`: a door
  or opening in a wall along the flight, beside the part a person cannot pass under (2 m headroom,
  AD K 1.11) with less than a doorway's width past either end, nearer than `minPathClearWidthMm`.
  `W_STAIR_HEAD_VOID`: a `void` on the head landing (a void drawn as the stairwell is not one).
  `W_STAIR_TOO_STEEP`: a rising flight whose run is shorter than its storey's authored `height`
  needs at `stairMaxRiseMm`/`stairMinGoingMm` (new ruleset fields; default 220/220, AD K's private
  stair without its pitch note, the most generous of the figures read; `uk-` adds the 42° pitch as
  `stairMaxPitchRatio` 0.9004, `us-` IRC R311.7.5's 7¾ in riser and 10 in tread, `cn-` GB
  50096-2011 5.7.4's 0.20 m and 0.22 m); a plan that authors no height is not judged and files the
  new `no-storey-height` coverage skip. `W_SHAFT_FOOTPRINT_MISMATCH`: one id's runs on neighbouring
  stops whose footprints overlap by less than half of the smaller, run along different axes, or
  are different kinds; a lift car must match exactly. Examples redrawn for real stair defects:
  `garden-house` (the flight, now 800 mm wide, centred in the hall, its head 1100 mm off the north
  wall), `hillside-villa` (the stair, now 2900 mm long and 800 wide, rises in the living room to the
  gallery, whose opening onto the landing narrowed to 1600 mm; bedroom 2's door moved off the bed),
  `library` (the foot 1000 mm farther from the south wall) and `two-storey` (a 2900 mm run for its
  2700 mm storey, the void now the stairwell); their drawings and `describe()` move, and
  `hillside-villa` lints eight warnings, not seven. A landing a curved wall stands near is not judged
  (`curved-landing-wall` coverage skip); the rules' work is a count (`MAX_STAIR_WORK`, `stair-budget`
  skip). The defect corpus's stair class goes from 0/4 to 8/8, the corpus from 59/73 to 67/77.
- `arch validate --stage <brief|rooms|walls|openings|fixtures|drafting>`: authoring stages, the
  rarely-changed decisions first (plan card PS7.1). The command shows only the findings of that
  stage and earlier; errors are always shown. `ok`, `--strict`, the intent block and `next` read
  that set. Taste is a `next` tier only at `drafting`, and a `--graph` check only from `openings`
  on. `summary` opens with the stage and counts the later-stage findings it holds back, and an
  `at_stage` `{ stage, held_back, clean }` block says when to advance. Every lint rule now declares
  its `stage` (`LintRule.stage`, required like `layer`; `LINT_CODE_STAGES`). A finding's stage is
  the earliest stage at which its check can be judged: `W_ROOM_TOO_SMALL` is `rooms`,
  `W_ROOM_TOO_NARROW` (clear width) `walls`, `W_NO_ENTRANCE` `openings`, `W_FIXTURE_FLOATING`
  `fixtures`. A later stage can re-raise an earlier stage's finding, so a clean stage is not final.
  Compile warnings take their stage from their family, intent assertions from their predicate and
  `keep`s from what they measure. Without the flag, `validate --json` adds only a `stage` key, last,
  on each diagnostic and intent violation. `lint`, `lint()`, `describe()` and the drawing are
  unchanged. Library: `AUTHORING_STAGES`, `atStage`, `codeStage`, `predicateStage`, `keepStage`.
  SKILL's loop, `arch-author.md` and the spec now teach stage-ordered authoring.

- `door double`: a pair of hinged leaves, each half the door's `width`, hung on the two jambs and
  closing onto each other at the centre, both to the `swing` side (plan card PS2.11e). It takes
  `swing` (wall-relative, `inward|outward` or `into <room>`) and refuses `hinge`, `slide` and
  `open` (`E_DOOR_KIND_CLAUSE`); unlike the sliding family it is accepted on an `arc` wall, both
  leaves taken from the tangent at the doorway's centre. Every swing measure reads each leaf as
  drawn (`W_SWING_OBSTRUCTED`, `W_LEAF_ACROSS_DOORWAY`, the clear zones, `repair`, `finish`);
  `describe()` reports `kind: "double"` and Plan JSON `door_kind: "double"`. A person passes
  through one leaf (ADA 2010 404.2.3), so `W_DOOR_CLEARANCE` judges a pair's leaf and its clear
  width (`describe().access`'s `estimatedClearWidth`, and so `W_PATH_TOO_NARROW`) is one leaf's.
  A plan that writes no `double` door renders, describes and lints exactly as before.
- Three validity-layer lint rules (plan cards PS2.11e, PS2.46). `W_HOB_UNDER_WINDOW`: a `stove`,
  `hob` or `cooktop` against a window's wall across part of its span (NKBA Kitchen Planning
  Guidelines 20: a cooking surface not under an operable window). `W_HOB_FRIDGE_GAP`: a fridge or
  other tall unit beside it on its run nearer than `hobLandingMm` (305 mm, NKBA guideline 17's
  12 in landing area), a wall between them ending the measure (across an `open between` join there is
  none). `W_LEAF_TOO_WIDE`: a swinging leaf wider than `maxHingedLeafMm` (1219 mm,
  the International Building Code's 48 in nominal leaf, 2018 and earlier); a `double` door is read
  leaf by leaf. Messages id-free; hints quote an id only when the author wrote one; no fixes.
- `W_DOORWAY_BLOCKED` reads leaf-less `opening`s too, after every door, with the same approach a
  door keeps clear, up to a doorway's width (1200 mm); a wider opening, an open-plan join or the
  edge an `open between` derives, is blocked only when the pieces in its approach leave no 1200 mm
  of it clear. A counter, worktop or bar counter across an opening is a servery hatch and is not a
  blocker. `repair` clears what the rule reads; the placement check behind quoted positions and
  `finish` keep every opening's approach clear.
- `arch context --level starter`: one screen (at most 4,000 characters, 60 lines of 100 columns) for a small model, built from the
  spec's lead example and the compiler rather than retyped: the example, the statements a plan needs
  (each a line of that example, plus the sheet lines), the compile, `validate`, `lint` loop, and the five errors cold authors
  hit first, each with a bad statement that raises the code and the repaired one (`E_PARSE` clause
  order, `E_FURN_SIZE`, `E_OPENING_DATUM`, `E_OPENING_NIB`, `E_FURN_AGAINST`). `--level full` is
  the default, the whole bundle as before; `--level starter --section` is a usage error. Plan card
  PS7.2.

- `arch preview <file> --review`: the review sheet, one PNG for whoever reviews a plan (plan card
  PS5.4; D20). The plan exactly as `preview` draws it, with `describe().access` laid over it (rooms
  as nodes at their label points, an edge through each door and opening, entrances marked); every
  element a `compile()` or default-ruleset `lint()` warning names ringed and numbered with its code
  (a room by its floor outline, a door, window or opening by a circle, anything else by its drawn
  extent; a room overlap rings both rooms); a legend listing number, code and the id-free message;
  and a strip of close-ups, at one fixed scale (1 m = 250 sheet units), of the flagged openings and
  furniture pieces, at most 24. One mark per warning: a warning from a repeated statement (a `for`
  body, a component placed twice) that does not say which copy it means is listed, not ringed.
  Default output `<name>.review.png`; `--json` adds `rings`, `marks[]` (each warning's span, line
  and column, and its ringed elements with their boxes), `crops[]` and `cropsOmitted[]` (boxes in
  plan mm), and reports `compile()`'s warnings as plain `preview` does. One storey per sheet
  (`--level`, as `preview`); refused beside `--ascii`, `--view` or `--overlay` (exit 3).
  Drawing-only: it lives in the CLI
  layer, reads `compile()`, `describe()` and `lint()`, and changes none of them, nor the default
  `preview`.

- `keep`: declared invariants the compiler checks and never solves (ADR 0033; plan card PS4.3a).
  Seven forms, `keep align <d> <d> …`, `keep equal width|depth <t> <t> …`, `keep offset <x> from
  <d> <mm>`, `keep min clear <room> <mm>`, `keep on axis <label> <wall>`, `keep stacked <id> on
  levels <n> <n> …` and `keep fixed <d> at <mm>`, each with a trailing grade, `hard` (the default),
  `soft` or `advisory`. A datum is a rectangular room's edge or centre line, `axis <label>` or a
  straight wall (`<wall> segment <n>`), read grid-snapped as an expression reads it and compared
  exactly on the 0.001 mm lattice; a keep's own `<mm>` is never snapped. Every keep is measured once,
  after its storey resolves (on a `paper` plan in the drawn pass only; `stacked` after the last
  storey), on the step meter, and reports a signed residual in mm. A broken `hard` keep is the new
  compile-channel warning `W_KEEP_VIOLATED` (id-free message, the ids and measured values in the
  first hint): it fails `validate --strict` but not plain `validate`, `validate --json`'s `next`
  names it in tier `warning`, and the never-worse law of `finish`, `furnish`, `repair`, `arch fix`
  and `reroll` counts it. A broken `soft` keep is named by `next` in tier `intent`; an `advisory`
  keep is only reported. No keep caps taste or reaches `lint()`. Refusals are compile errors:
  `E_KEEP_TARGET`, `E_KEEP_MEASURE`, `E_KEEP_SELF`, `E_KEEP_PLACEMENT` (inside a component, placed or
  not; `stacked` anywhere but the root of a multi-storey plan; any other form at that root, once and
  with no level), `E_KEEP_VALUE` and `E_KEEP_LIMIT`
  (1,000 keeps, 64 targets). `describe --json` appends `keeps[]` and `validate --json` appends
  `keeps` before `next`, each only when the plan declares a keep. `keep` is the one reserved word;
  the form and grade words stay names everywhere else. A plan with no keep compiles, describes,
  lints, validates and reports impact byte for byte as before (269 files measured before the
  statement existed, step counts included); a plan whose keeps are all accepted draws, lints and
  describes exactly as the same source with its keeps blanked. The spec gains the `keep` line
  (483 UTF-16 units, saying where a keep may stand), paid for by four drawing-only passages the
  language reference keeps (the `door` line's dashed/solid sentence, its garage sentence
  shortened, the `outdoor` hatch prose, the window-sill citation): `spec.llm.md` 29,729 → 29,815
  units. Plan JSON drops keeps (and, as the next entry says, names how many).
- `arch impact` reads keeps, and `describe --facts depends` states them (ADR 0033; plan cards
  PS4.3b, PS4.11). `impact` adds a `keeps` section after `diagnostics` when either side declares a
  keep: each keep is matched across the versions by storey, text and occurrence (so a `for` loop's
  repeats pair by order) and listed under `broke`, `held` (a target moved, or its residual did,
  and it still holds), `healed`, `added` or `removed`, with its residual before and after, where
  the residual stands, which of its targets moved or resized on its own storey, its `occurrence`
  and its span; a keep whose grade an edit changed carries `grade: { before, after }` and counts
  as `broke` or `healed` when either side is a broken hard keep; the rest count in
  `unchanged_count`, and the human report gains `Keeps broke`/`held`/`healed` (and `added`/
  `removed` when non-empty). A broken hard keep is reported there once: `W_KEEP_VIOLATED` no longer
  also counts as a broken diagnostic when both sides resolve. `describe --facts depends` adds
  `depends.keeps[]` (all keeps on the top level, a storey's own on its `levels[]` entry): the
  targets, `constrains` (the names the targets' positions, the keep's value and the conditions
  around both read, through `let` chains; `locked` when none), `equations` or `bounds`, and
  `implied`, `redundant` (`redundant_by_weaker` when a weaker keep implies it) and `conflicts`
  decided from the declarations alone by a weighted union-find over relational rooms and walls
  written on a datum with `id=`, entered only where the relation survives grid snapping. A
  keep's residual is now the difference of the values it compares rounded once on the 0.001 mm
  lattice, not the difference of values rounded one by one (ADR 0033 decision 2, amended); no
  corpus residual moves. `compile -f json` prints a note on
  stderr naming how many keeps Plan JSON left out, and `planToJson()` returns the count as
  `droppedKeeps`. The `impact` and `validate` CLI help name their `keeps` keys; the spec's `keep`
  line says advisory keeps are reported by `impact` too (29,815 → 29,822 units) and the SKILL
  sentence describes the real report. A plan with no keep is unchanged byte for byte in every
  surface (the 269-file baseline).
- `arch impact` reports walls and furniture written at fixed coordinates as `held` when a room
  edge they lay on moves and they do not (plan card PS4.5). `describe --facts depends` adds
  `contacts: [{ room, edge }]` to an authored wall's or furniture piece's row: the rectangular
  rooms' edges it lies on (a straight segment's centreline, a piece's back edge, on the same
  0.001 mm lattice line and overlapping by a positive length; never a bounding box), less the rooms
  it already follows through `on`; present only when non-empty, and never on a derived wall. An
  element lists at most 64, whole rooms in room-id order; when a contact is left out (that cap, or
  the storey's search budget) `depends.contacts_truncated` is `true`. `impact` reads the before
  side's contacts: an element that is exactly unchanged and still on the line it lay on, whose
  contact edge's line moved, gains a `because` step `via: "contact"` named as the datum
  (`a.right`), with `contact: { room, edge, axis, stayed_mm, moved_to_mm, gap_mm }`; the human
  report prints one line per held row, edges that moved to the same line together:
  `wall p stayed at x 4000 while a.right / b.left moved to x 4500 (500 mm)`. A truncated before
  side adds `contacts_truncated: true` and a note under Held. An element that moved at all, even
  within `diffPlans`' 10 mm tolerance, is no longer held through any dependency. The widening drill
  now holds the shell and the partition `p`; the studio drill holds the x 4000 partition. Edges
  are spelled as the datum reads at the plan root, so they turn with a turned instance. Plain
  `describe()`, the SVG and `lint()` are unchanged.

- Brief-bound dimensions (plan card PS4.4). `describe().totals` gains the plan's **gross internal
  area**, `gross_internal_area_m2`: the floor inside the inner faces of the storey's `exterior`
  walls, joined as the drawing joins them, exact from the shape (arcs included, never a bbox),
  partitions counted, a courtyard ring's court excluded, separate buildings summed. Where the
  storey has no closed exterior ring, or an exterior wall divides the shell, or a ring stands in a
  court, the figure is absent and `gross_internal_area_omitted` names why instead. As every total
  there, the top-level figure is the lowest storey's and each `levels[i].totals` carries its own;
  the top level also carries the building's, `gross_internal_area_all_levels_m2` (the sum over
  storeys, or `gross_internal_area_all_levels_omitted` naming the first storey with none). Every
  resolving summary carries exactly one key of each pair, beside `floor_area_m2`, and nothing else
  moves; `compile()` never computes the figure. The intent
  file gains `grossInternalAreaM2` (a band, like `totalAreaM2`) and `roomDimensions[]`: a room
  bound by id or exact label to a `widthMm`/`depthMm` band or an exact `sizeMm` `{ w, h,
  tolerance }` in either orientation, on centrelines, found on any storey. On a plan with storeys
  `grossInternalAreaM2` binds the building's figure and says so. Each gates; `validate --intent --json` and
  `score --brief --json` list them under `intent.measures` with the measured value and the
  signed residual (mm or m²). A polygon or circular room, a selector that names no room or two,
  and a plan with no gross internal area are refused as the new `E_INTENT_UNMEASURED`; misses are
  `E_INTENT_GROSS_AREA` and `E_INTENT_ROOM_DIMENSION`. Adjacency and reachability stay advisory.

- Two clearance checks (plan cards PS2.11a, PS2.11b). `W_WC_SIDE_CLEARANCE`: a WC whose
  centreline is nearer than the ruleset's new `wcSideClearanceMm` to a wall face or a piece
  beside the pan, measured from the drawn shapes over the pan's depth (400 mm by default; 381 under
  `us-residential-advisory`, IRC P2705.1; 400 under `uk-residential-advisory`; 450 under
  `accessibility-advisory`). `W_FURNITURE_OVER_WINDOW`: a tall unit (fridge, wardrobe, bookcase,
  locker, never a bare `shelf`; the catalogue's new `tall` flag) standing against a window's wall across part of its
  span; a window whose sill is at or above 2100 mm is not judged, and one on a curved wall files
  the new coverage reason `curved-window-host`. Both are validity-layer warnings with a hint and no
  machine fix, and every position a lint hint quotes now respects them. `finish` stands a WC it
  writes at a corner with its centreline 450 mm off the side wall (the strictest gated figure);
  a WC room or bathroom too small for its pieces under the figure is now left empty with a note
  naming the code, where it was furnished before (PS2.45, under Fixed, furnishes most of those
  rooms again as whole sets). Twelve examples whose WC
  stood in a corner or whose fridge, wardrobe or bookcase stood across a window were fixed; their
  drawings move. `describe()` and the drawing of every other plan are unchanged.

- Two clearance lint rules (plan cards PS2.11c, PS2.11d), validity layer, on by default.
  `W_FOOTPRINT_TRANSPOSED`: a piece of a family that comes in one shape (bed, bunk bed, crib, bath,
  WC, bidet, `sofa_l`, loveseat, bar counter, TV, mirror, treadmill; the catalogue's new
  `fixedAspect` flag, each with its reason) whose symbol frame has its long side where the
  catalogue footprint has its short one, by at least 5:4, so it draws turned a quarter
  (`sofa_l … size 900x2400` with no `rotate`; `bed … size 1900x700`). The frame is the one the
  symbol is drawn in, so `rotate 90` counts. A family sold in both shapes (wardrobe, filing
  cabinet, locker, shed, sink, desk) is never judged, nor is a plain `sofa`, which has no catalogued
  footprint yet. When `size` is one literal and its swap, as drawn on the grid, is the catalogue
  footprint, a `maybe-incorrect` fix swaps it. `W_LEAF_ACROSS_DOORWAY`: a hinged door whose open
  leaf parks in another door's approach (`doorwayLandingMm` in front of its wall face, jamb to jamb)
  in the room both open onto and leaves less of that doorway clear than `minDoorWidthMm`; a pair
  whose swings collide stays `W_SWING_OBSTRUCTED`'s report, and doors on angled walls are not
  judged. Hints quote an id only when the author wrote one. Examples redrawn: `tiny-house` (a bed
  drawn 2 m wide, now turned lengthwise), `hillside-villa` (two wardrobes drawn one door wide and
  1.8 m deep, now turned) and `relational` (the front door's leaf parked across the bedroom door,
  now hung on its other jamb); the first two now raise `W_FIXTURE_BACK_TO_ROOM` for a piece whose
  side or end touches a wall (card PS2.50).

- Three residential-advisory profiles (plan card PS5.2): `cn-residential-advisory`,
  `uk-residential-advisory` and `us-residential-advisory`, each a lint profile and a taste
  profile, so `lint --profile`, `score --taste` and `validate --profile/--taste` take the same
  names. They add room areas by use, read as net floor inside the walls as the sources measure
  them, and, for a double bedroom, its own (a double is read from its
  bed: a `double_bed`, a `bed` wider than 1200 mm, or two beds; never from the label), clear room
  widths and passage widths by the rooms a passage leads to, each read from its source as advice
  (GB 50096-2011, the Nationally Described Space Standard, Approved Document M4(2), IRC R304 and
  R311.6; the table is in `docs/analysis.md`). New code `W_ROOM_TOO_NARROW`; new coverage reason
  `no-bed`; `no-dwelling` gains its first caller. The taste profiles set R7's target (`cn` 1/7,
  GB 50096-2011 7.1.5; `uk` and `us` 8 %), and a residential-advisory taste report lists its lint
  profile's own warnings under `advisory`, where they never cap. Default `lint()`, `describe()`
  and the drawing are unchanged. WC clearances and the escape window wait for their rules.

- `validate --json` ends with `next` (plan card PS5.3): the one item to fix first, `{ tier,
  code, message, span?, hint? }` or `null`, chosen by a fixed precedence: compile errors, then
  compile-channel warnings (upstream causes, such as a door off its wall), then validity-layer
  lint warnings, then drafting-layer ones, then the brief (`--intent` gating, `--graph`,
  advisory), then the lint profile, then taste; within a tier, emission order. `validate` gains `--profile <name>` (the `lint --profile` names; its diagnostics
  are the profile's) and `--taste <profile>` (feeds only the last tier, never gates). Every byte
  before `next`, `ok` and every exit code are unchanged; human mode prints one `next (<tier>):`
  line on stderr unless `--quiet`. In the library: `nextDiagnostic()`, `NEXT_TIERS`. The MCP
  `validate` tool does not return `next` yet.
- The taste score's remaining eight criteria (plan card PS5.1b): R6 (plumbing, kitchen fittings
  and beds in a room of their use), R9 (rooms no longer than 2:1, 2.5:1 for a bathroom or WC, by
  the minimum-area rectangle around the room's shape), R11 (the kitchen opens onto a living or
  dining room), R12 (habitable windows on two sides or more; a single aspect facing the pole side
  of a `site` scores 0), R15 (bedrooms off a common hall or corridor), R16 (doors into small
  rooms at a corner), R17 (room and wall edges on few shared axes) and R18 (bedrooms, bathrooms
  and kitchens that fill their enclosing rectangle). Every subscore but `facade` now has
  criteria. The minimum enclosing rectangle is computed exactly on the 0.001 mm lattice. The
  workflow skill and the language spec teach the loop compile → lint → score --taste → repair.
  The exported `TASTE_BUDGET` rises from 2,000,000 to 6,500,000 work units, re-measured as at
  least 1,000 times the largest corpus charge with the eight new criteria.
- The taste score (plan card PS5.1a, ADR 0032). `archlang score plan.arch --taste generic
  [--json]` and `taste(source, { profile })` report a separate, sourced score in [0, 1] from
  three criteria: R3 (no living, dining or kitchen room deeper from the entrance than a bedroom),
  R7 (glazing at least 8 % of each habitable room's net floor area) and R14 (a living or dining
  room among the best-integrated third of the rooms). Each criterion carries its source, an
  `A_*` advice code when below 1, a message that names rooms by label, and its evidence; one
  that cannot judge says why and is left out. The total is capped at 0.5 while a validity-layer
  lint warning stands. Taste never gates: a measurement exits 0; `--taste` with `--brief`, or an
  unknown profile, exits 3; compile errors exit 2. `lint()`, `describe()` and the SVG are
  unchanged.
- `LINT_CODE_LAYERS` maps every lint `W_*` code to its layer, `validity` or `drafting`, and
  `lintWithCoverage()` returns the map as `layers`, beside the diagnostics; `lint()` output is
  unchanged. The annotation codes (`W_DIM_INSIDE`, `W_DIM_OVERLAP`,
  `W_OPENING_NOT_DIMENSIONED`, and PS2.12's `W_ANNOTATION_OVERLAP` and `W_TITLE_OVERFLOW`) are
  drafting.
- Annotation collisions in `lint()` (plan card PS2.12), two drafting advisories that read the
  drawing and change nothing else. `W_ANNOTATION_OVERLAP`: a room's name or area figure, or a
  number `dims auto` writes (a wall-thickness figure, an `R` or `φ` call-out, a chain figure), is
  printed over a furniture, fixture or stair symbol, or a `dims auto` number over a room label. It
  reads the labels where the label placer left them and each symbol's drawn shapes, and fires when
  more than 2 % of the text's box is covered. `W_TITLE_OVERFLOW`: a title-block value wider than
  its row (about 25 characters at any scale), which prints over its caption. Neither has a machine
  fix. A new coverage skip, `annotation-budget`, covers a storey too large to measure. The
  `dims auto` wall-thickness figure now also keeps off a stair, lift or escalator, as it already
  did off furniture (`examples/townhouse` draws its "300" clear of the stair). Seven examples were
  fixed: `aquarium`, `hillside-villa`, `library`, `tiny-house` (a label moved), `two-bed` (a bed
  moved), and `museum-wings` and `transit-hall` (a shorter project title).
- Three privacy and entrance lint rules, on by default. `W_ROOM_VIA_PRIVATE`: a room that can be
  reached only through one bedroom, bathroom or WC (a bathroom or WC compartment, an ensuite, a
  wardrobe or a storage room is not reported); one warning per such room, naming each private room
  on its route and its access depth. `W_WET_ROOM_DOOR`: a bathroom or WC whose only connector is a
  leaf-less opening to a habitable room, whose door opens onto a kitchen or dining room, or that
  acts as a passage between two spaces; a bath door onto a room that is both kitchen and living
  room counts only where it opens within `wetDoorKitchenProximityMm` (1500) of a kitchen fixture.
  `W_ENTRANCE_INTO_PRIVATE`: every door from outside on a storey opens into a bedroom, bathroom or
  WC. Routes are read from the main entrance (see `describe().access.mainEntrance` below), so a
  patio door cannot mask a route through a private room. `garden-house` now swings its garage door
  into the kitchen so the rules report nothing on it.
- Three opening-versus-wall lint rules, on by default. `W_OPENING_AT_JUNCTION`: a door, window or
  cased opening whose clear span crosses another wall's body, or whose jamb is nearer to a meeting
  wall's face than the larger of `minJunctionNibMm` (100 mm) and the host's thickness times
  `junctionNibThicknessRatio` (0.5); `W_DOOR_NEAR_CORNER` keeps its output, and a cased opening
  flush with a meeting wall is exempt. `W_OPENING_OVERLAP`: two openings on one host run whose
  spans intersect, or whose pier between them is thinner than `minMullionMm` (100); the two leaves
  of a double door are exempt, and the move hints move them as a pair. `W_CONNECTOR_AMBIGUOUS`: a
  door or opening whose clear span covers more than one room on a face, by at least the larger of
  `minStraddleCoverMm` (100) and half the host's thickness, net of the meeting wall, so the rooms
  it joins are not decided. None of the three has a machine fix.
- `W_HABITABLE_NO_WINDOW` and `W_ROOM_MISSING_DEFINING`, on by default. The first extends
  `W_BEDROOM_NO_WINDOW` to a living room, dining room or kitchen with no window on its walls (a
  bedroom is still reported only by the older code; a room bounded by an arc wall whose window
  cannot be attributed is skipped, not judged). The second: a room that holds some furniture but
  lacks the piece its use is defined by, a bedroom without a bed, a dining room without a table, a
  kitchen without a sink, a hob and a worktop (`counter`), a bathroom without a bath or shower, a
  WC room without a WC. The defining pieces are read from the table `finish` furnishes by, so the
  rule and `finish` cannot contradict. `finish` now judges each use on its finished pieces and
  leaves a use out whole when it cannot complete it, so it never writes a use this rule would then
  report; a kitchen's worktop goes beside the hob in a 600 mm module (else against any wall, else
  the 400 mm module), and a kitchen where none fits is left out. An empty room is never reported
  by the rule. `W_ROOM_NO_FIXTURE`'s hint quotes the defining set.
- `lint --json` ends with a `coverage` block, and `lintWithCoverage()` and `lintCoverage()` return
  it (the latter alone, or `null` when the plan does not resolve): which rule families ran, which
  were skipped or ran only in part, with the reason (`no-uses`, `no-site`, `single-storey`,
  `arc-window-unattributed`, `non-rectangular-room`, `no-entrance`, `balcony-only-entrance`,
  `unsupported-host-geometry`, `no-kitchen-fixtures`, `enclosure-budget`, `no-main-entrance`,
  `non-dwelling`, `hint-budget`, `no-dwelling` (filed since the residential-advisory profiles), and
  the reserved `no-brief` and `no-operable-window-data`), and the rooms the vocabulary could not classify
  (`unclassifiedRooms`). A human `lint` prints one line on stderr when something was skipped,
  never under `--quiet`. `lint()` returns exactly what it did. The MCP server and the VS Code
  extension do not show `coverage` yet.
- Three space-enclosure lint rules, on by default. `W_BOUNDARY_NO_WALL`: two rooms share an edge
  run with a stretch longer than `maxBoundaryGapMm` (900) that has no wall, door, opening or fixed
  counter on it (two rooms that each have a kitchen, dining or living use are not judged).
  `W_FLOOR_UNASSIGNED`: a walled face covered by rooms, `outdoor` surfaces, voids and stairs to
  less than `minFaceCoverRatio` (0.95), leaving at least `minUnassignedM2` (0.5 m2) in no room; a
  sealed face is not reported. `W_ROOM_OUTSIDE_SHELL`: at least `minOutsideShellM2` (0.1 m2) of a
  room's floor lies outside every walled face, judged only when at least half of the room is
  inside walled faces. The face work is charged to a budget first; a storey past it files the
  coverage skip `enclosure-budget`. `aquarium`'s galleries were extended to its north wall and
  `courtyard-house`'s courtyard is drawn as an `outdoor` surface.
- The dwelling rules read whether the plan is one. A plan reads as non-residential when a room's
  label carries a cafe, restaurant, retail, clinic, consulting, servery, staff room or classroom
  word, or, on a plan with no bedroom or living room, an office use or a lobby, reception,
  waiting, shop or meeting word. On such a plan, under every profile but `residential-basic`,
  `W_HABITABLE_NO_WINDOW`'s kitchen arm, `W_WET_ROOM_DOOR`'s dining, leaf-less and passage arms and
  `W_ENTRANCE_INTO_PRIVATE` decline and file the coverage skip `non-dwelling`;
  `W_WET_ROOM_DOOR`'s kitchen arm judges every plan. `residential-basic` sets `assumeDwelling` and
  judges every plan as a home, so it now differs from the default ruleset, and the playground's
  profile selector starts on the default ruleset. A cafe audit plan, a cafe test fixture and
  four eval office plans lose their dwelling-only warnings; no example moves.
- `describe().access.mainEntrance` and `depthFromMainEntrance`, on a storey with more than one way
  in: the one door the plan is entered by, with its `basis`. A door into a bedroom, bathroom or WC
  is never a candidate, and width never decides: `entry-room` (the one door into an entry, hall or
  circulation room, when every other door opens into a service room), `street` (the one hinged
  door facing `site.street`) or `sole`. The fact refuses with `tie`, `no-candidate` or
  `upper-storey`, which `lint --json` reports as the coverage skip `no-main-entrance`.
  `W_PATH_TOO_NARROW`, `W_ROOM_VIA_PRIVATE` and `W_WET_ROOM_DOOR` judge routes from it; a garage
  door, and a door into a room the main entrance cannot reach from inside, still count as ways in.
- Rooms may be written first, and a room's edges and centre are numbers wherever a coordinate or
  length is read: `hall.top`, `hall.bottom`, `hall.left`, `hall.right`, `hall.cx`, `hall.cy`
  (`north|south|east|west` alias the first four only in the root of a plan whose `north` is `up`).
  A plan written with datums draws, describes and lints byte for byte like the same plan written
  with the numbers. Any statement that resolves after the rooms may read them; a `let`, a `place`,
  a plan setting or a room's own `at`/`size` is evaluated earlier and raises
  `E_DATUM_BEFORE_ROOMS`. New refusals: `E_DATUM_COMPASS`, `E_DATUM_NAME`, `E_ROOM_NOT_RECTANGLE`
  (a polygon or circle room exposes no datum), `E_DATUM_UNPLACED`. A plan now resolves its rooms,
  then relational placement, then walls and openings; a resolution that `E_STEP_LIMIT` stops
  reports the diagnostics raised before the crossing in that order.
- `walls from rooms exterior <mm> partition <mm>` derives every wall of a plan (or of a
  `component`) from the rooms written beside it: an exterior ring on the outline of their union
  and one partition on each edge two rooms share. The rooms must tile one connected floor exactly;
  otherwise it refuses, naming the rooms: `E_ROOMS_OVERLAP`, `E_ROOMS_NOT_TILING`,
  `E_PARTITION_TOO_SHORT`, `E_ROOM_NOT_RECTANGLE` (leave a polygon or circle room out with
  `except <room> ...`), `E_WALLS_FROM_ROOMS_DUP`, `E_WALLS_FROM_NO_ROOMS`. A statement that would
  pass the element budget is `E_ELEMENT_LIMIT` and derives nothing, and an authored wall beside it
  may not take the id `exterior` (`E_WALL_ID_RESERVED`). A hole is legal when `outdoor` surfaces
  or a `void` cover it exactly (a courtyard gets an inner ring). A derived wall has no id;
  openings reach it by a relation, by position, or by category (`wall exterior`,
  `wall partition`), and lint names it by its rooms. An authored wall exactly on a derived line takes
  over that span. `describe --json` gains `derived_walls[]` and `freedom.walls`, and Plan JSON
  carries the statement as `walls_from_rooms`, each only on a plan that uses it. `walls` is now a
  statement keyword, so a `dims auto` with the statement on the next line no longer reads it as
  its mode.
- Two clauses inside `walls from rooms { ... }`. `between <A> and <B> thickness <mm>` gives one
  partition its own thickness. `open [id=<name>] between <A> and <B> [width <mm>]` makes the two
  rooms one open-plan space: the partition stays derived and a leaf-less opening spans the clear
  run between the meeting walls' faces (centred, with `width`), joining the rooms in the access
  graph. Its id is `<A>|<B>:open` unless the clause gives one. New refusals on the clause:
  `E_WALL_BETWEEN_NOT_ADJACENT`, `E_WALL_BETWEEN_ROOM`, `E_WALL_BETWEEN_OPEN` (an authored wall,
  or a door, window or opening hosted by position, across the voided span),
  `E_WALL_BETWEEN_WIDTH`, `E_WALL_BETWEEN_DUP`. Plan JSON carries them as
  `walls_from_rooms.open[]` and `between[]`.
- Openings placed by the rooms. `door|opening [id=<name>] ... between <A> and <B> at <pos>` stands
  in the one wall on the edge the two rooms share, and `door|window|opening ... on <room>.<edge>
  [at <pos>]` in the one exterior wall on that edge, derived or authored, so it reaches a wall
  that `walls from rooms` derived. `<pos>` is `center`, `<mm> from start|end`,
  `<mm> from <room>.<edge>` or `axis <label>`, measured to the opening's centre along the run; a
  door and a cased opening must write one, a window defaults to `center`, and `window ... between`
  is a parse error. The nib is enforced, never slid: `E_OPENING_NIB` (its hint names the nearest
  legal position), `E_OPENING_NO_SHARED_WALL`, `E_OPENING_HOST_AMBIGUOUS`, `E_OPENING_DATUM` for a
  plain `at <mm>` or `at <pct>%` on these forms, and `E_WALL_BETWEEN_OPEN` across an `open` pair.
  An opening on an ordinary wall may also be placed `at <mm> from start|end|<room>.<edge>` or
  `at axis <label>`. `describe()` gains `relation` on the opening and `freedom.openings.relational`,
  and Plan JSON carries `relation`. Lint's move hints quote the relational form.
- Walls written by the rooms they stand between. `wall [id=<name>] <category> thickness <mm>
  [material ...] [height <mm>] between <A> and <B>` stands on the edge run two rectangular rooms
  share, and `... around [<A> <B> ...]` is one closed wall on the outline of the listed rooms'
  union; the clause stands where the point list would, and the result is an ordinary authored wall
  that keeps its id, category and thickness. Refusals: `E_ROOMS_OVERLAP`,
  `E_WALL_BETWEEN_NOT_ADJACENT`, `E_PARTITION_TOO_SHORT`, `E_ROOMS_NOT_TILING`,
  `E_ROOM_NOT_RECTANGLE`, `E_DATUM_UNPLACED`, and `around` refuses any hole. An opening `on` a
  refused wall, furniture `against wall` it, or a `dim radius` of it still raises its own code,
  saying the wall could not be placed (see its own error). `describe()` gains `derived_walls[]`
  rows for them and `freedom.walls.relational`; Plan JSON exports their resolved points.
- Furniture relations. `against <room>.<edge> [offset <mm>]` backs a piece onto a room's edge, on
  the face of the one wall standing on that line (a derived wall too); `facing <id>` turns a piece
  to the quarter-turn whose front ray first enters the target (furniture, a rectangular room or an
  opening in its own group, in any source order), instead of `rotate`; `clear front <mm>` and
  `clear sides <mm>` declare a clearance, measured against solid pieces, wall bodies and door
  swings, and warn `W_FURN_CLEAR_FRONT` and `W_FURN_CLEAR_SIDES` when it is not free (a bad depth
  is `E_FURN_CLEAR`). `facing` refuses with `E_FACING_TARGET`, `E_FACING_MISS`, `E_FACING_TIE`,
  `E_FACING_CONFLICT`, `E_FACING_SYMMETRIC` and `E_FACING_TRANSPOSED`; `against <room>.<edge>`
  reuses `E_FURN_AGAINST`. `describe()` gains `relation`, `facing` and `clear` on a furniture row,
  and `freedom.furniture.relational`, only when written; Plan JSON gains `against_edge`, `facing`,
  `clear_front` and `clear_sides`.
- `W_SEAT_FACING_AWAY`, on by default: a chair, office chair or outdoor chair within
  `seatTableReachMm` (600) of a table or desk in its room whose front ray enters no such table, so
  it is drawn with its back to the table. A chair that declares `facing` is not judged. The hint
  names the nearest table and the turn that faces it. Seventeen chairs on eight examples
  (`aquarium`, `corner-cafe`, `furnished-flat`, `gallery-l`, `hillside-villa`, `materials`,
  `museum`, `themed`) were turned or moved; their drawings move.
- `swing inward|outward` on a door, relative to the building: `inward` opens towards the one face
  of the host wall that has floor, `outward` away from it, whichever way the wall was drawn. It
  resolves to the `in|out` it means, so a plan using it is byte-identical to that twin. A host with
  floor on both faces or on neither is `E_SWING_SIDE`, on the word; the door keeps its default
  swing. `in` is the right of the wall's drawn direction on the page and `out` the left, which
  `spec.llm.md` now says. Plan JSON adds `swing_building` beside `swing`. The unknown-word parse
  error now lists all four words. `set door(swing: ...)` does not take the new words.
- Plan JSON carries a `place`d component that derives its walls. On a storey where an instance
  holds `walls from rooms`, and only there, the payload gains `components: [{name, body}]` and
  `instances: [{name, component, at, rotate?, mirror?}]`, and each flattened instance row gains
  `instance`; a body keeps `relation`, `facing`, `swing_building`, `against_edge` and
  `walls_from_rooms` as written, and the round trip prints a parameterless `component` per body
  and a `place` per instance. `E_JSON_DERIVED_IN_INSTANCE` refuses only what the record cannot
  hold: a nested `place`, two instances of one component with different bodies, an imported
  component. Edits to a regenerated row are ignored.
- Segment selectors (plan card PS3.5). `segment north|south|east|west` and `segment containing
  <room>.<edge>` can be written wherever `segment <n>` is, and resolve to that number:
  `against wall … segment`, and `dim radius … segment`, where a selector is refused because it
  picks a straight segment. A selector that matches no segment, or several, is the new
  `E_SEGMENT_SELECT`. Plan JSON gains an additive `segment_select` field.
- `describe --facts depends` (plan card PS4.1). Opt-in: `describe(src, { facts: ["depends"] })`
  adds `depends.elements[]`, one row per element sorted by id, with `on` (the ids it derives
  from: its reference room, the rooms of `between`, the room of `on|against <room>.<edge>`, a
  `facing` target, an anchor room, the rooms whose datums it reads, an authored host wall),
  `params` (the `let`, module `let`, parameter and loop names its expressions read), `axes` (the
  positioning axes it is placed at) and `hostWallId` (the wall it is hosted on or backed onto),
  plus `depends.derived_walls[]` for the walls `walls from rooms` derived. A derived wall is
  never named in `on`: an element hosted on or backed onto one names it as `hostWallId`, and its
  rooms are listed once, in its own row (ADR 0028 §3, amended). A summary that does not ask for
  it, `lint()`, the SVG and Plan JSON are unchanged.
- `arch impact` and `impact(before, after)` (plan card PS4.2). `archlang impact plan.arch --set
  W=4500` (or `--against old.arch`) compiles both versions and reports the top-level `let`s that
  changed, every element that moved, resized or was re-hosted with its `why` (the `depends` chain
  back to the `let` or the edited statement that moved it), the elements `held` in place although
  something they depend on changed, and the diagnostics that `broke` or `healed`, keyed by code
  and element. Derived walls are named by their rooms. `--set` overrides only a single top-level
  `let`, with a numeric literal; anything else is refused with the new `E_SET_OVERRIDE`.
  `applyLetOverride()` is exported beside `impact()`. `compile()`, `describe()`, `lint()`, the SVG
  and Plan JSON are unchanged.
- `W_DIM_TEXT_MISMATCH` (plan card PS2.10): a hand-written `dim … text "…"` whose text reads as a
  length (a number with an optional `mm`, `cm` or `m`; comma-grouped thousands when no unit is
  written) and is not the span its line measures. The text is read at its own written precision
  and compared on the 0.001 mm lattice, so `4000` covers 3999.5–4000.5 mm, `3.5 m` covers
  3450–3550 mm, and the number the drawing prints with no `text` never warns. Any other text
  (`VARIES`, `EQ`, `2300 clear`, `R9000`) is not checked. A literal text gets a `maybe-incorrect`
  fix (`archlang fix --unsafe`) that letters the measured span in the text's own unit and
  precision. `examples/gallery-l.arch` and `examples/aquarium.arch` had three such dimensions,
  drawn off the jambs they claimed to measure; their endpoints now sit on the jambs, and
  aquarium's two window dims, which state the width along the arc, now read `2.0m`. Their
  SVGs move; `describe()` and every other plan's output are unchanged.

### Changed

- **The MCP shim's and the VS Code extension's core ranges are re-pinned to this release.**
  `@chanmeng666/archlang-mcp` 0.2.27 re-bakes its spec, `llms-full.txt`, grammar and schemas when
  it is packed; the VS Code extension 0.32.0 bundles this core. `@chanmeng666/arch-plan` is
  unchanged at 0.1.1 (its peer range `^1.42.1` admits this release).

- The `archlang` skill (and the generated plugin copy) states the authoring order next to `validate --stage`: `brief → rooms → walls → openings → fixtures → drafting`, the order inside each stage, and why. Paint order is unchanged.
- `docs/language-reference.md` gains "Authoring order — the stages": the six authoring stages, which element kinds each holds, the sub-order inside a stage, and why (rooms first, exterior before interior, openings after walls, fixtures before loose furniture, drafting last); paint order is stated as separate and unchanged. Docs only.
- `W_GARAGE_TOO_NARROW` now also judges a garage's clear depth along its `door garage`: 5000 mm by
  default, a parking bay's length, and 6000 mm under `uk-residential-advisory` (new ruleset field
  `garageDepthMm`; a garage with no vehicle door files a `no-vehicle-door` coverage skip; plan card PS2.70).
- `W_ROOM_MISSING_DEFINING` now also reports a bathroom that holds a WC and no basin, unless a basin
  stands in a room a door or opening joins it to directly that is not a kitchen (Approved Document G,
  G4; plan card PS2.66). A WC room is still defined by its WC alone.
- `validate --json` `next`: a first validity finding that is a door-swing shortfall (`W_SWING_OBSTRUCTED`)
  now yields to the first stair-safety or earlier-stage finding, so a plan with a stair blocker
  is pointed at the stair first (plan card PS7.7).
- `validate --json` `next`: within the validity tier, a first finding of the `fixtures` stage now also
  yields to a stair-safety code or a door-swing shortfall standing beside it, so a 50 mm furniture
  overlap or a missing hob no longer outranks a stair blocker (plan card PS7.10). 36 of 3,017
  `next` runs over the tracked `.arch` files moved, each to a stair code or swing shortfall.
- Every shipped example now validates with no warnings under the default profile, after a design
  review fixed sheets, scales, circulation, exits, accessible-WC pans and furniture (no compiler or
  rule source changed): `garden-house` moves to A0, `hillside-villa` to A1 with its upper floor
  rebuilt, `materials` to A2, `themed` gains a front door, and `aquarium`, `library` and `museum` a
  second exit.
- A doorway's approach (`W_DOORWAY_BLOCKED`'s landing, `doorwayLandingMm` deep) is measured from
  the wall's FACE on each side, not its centreline, the datum `W_LEAF_ACROSS_DOORWAY` already read
  (plan card PS2.54); on a 100 mm partition the approach reaches 50 mm further into each room.
  Twenty-one examples were redrawn for the new rules: eight wide leaves in six examples became
  `door double` pairs (`transit-hall`'s 4000 mm entrance a `sliding` door), hobs moved off windows
  and away from fridges, `themed` cleared a doorway's approach, and three double-door entrances
  widened to 2000 mm. Three eval holdout goldens now fail the judge's physical check on it and their
  pinned judgments moved (plan-soundness D25, ratified); the offline `eval:ci` gate now fails only
  when a golden differs from the committed judge fixture, never asking for every golden to pass.

- `W_ROOM_TOO_SMALL` reads the room's use. A WC is judged against 1.1 m2 and a bathroom against
  2.0 m2 (GB 50096-2011 5.4.2, as advice), and a store, utility room, hall, circulation space or
  entry has no area floor; a room with several uses takes the highest of its floors, and a use
  with no entry keeps the generic `minRoomAreaM2` and its message. The ruleset knob is
  `minRoomAreaByUseM2`, merged per use. A profile that sets the generic floor
  (`accessibility-advisory`, 5 m2) holds every room to it. `describe()` and the drawing are
  unchanged.
- Room labels classify more rooms. `living` and `dining` were left out of the label vocabulary, so
  a label-only "Living" or "Dining Room" now reads those uses in `describe()`, as `lint()` already
  treated it, and its `room_type` is `LivingRoom` (as an authored `uses living` room already was).
  A living alias (`family`, `sitting`) yields to any other kind the label matches, so "Family
  Bathroom" is a bath and "Bed-sitting Room" a bedroom, while "Sitting / Dining" is living and
  dining. A label that no word classifies falls back to a second vocabulary, read only then, so no
  label that classified before changes: storage (store, closet, wardrobe, pantry, larder,
  dressing, linen, cellar), office (office, study, consulting), utility (utility, laundry, plant,
  boiler), bedroom (nursery, guest room, kids room, children's room, master suite, master), WC
  (water closet) and living (great room, reception room, drawing room, snug, den). `room_type`
  gains `LivingRoom`, `Storage` and `StudyRoom` for those rooms in `describe()` and Plan JSON (a
  label-only nursery reads as a bedroom, `MasterRoom`), and `finish` furnishes label-only living
  rooms, studies and nurseries. Rooms the vocabulary still
  cannot read are listed in `lint --json`'s `coverage.unclassifiedRooms`.
- The examples teach the room graph first. `spec.llm.md` and the `archlang` skill lead with a
  three-room example (rooms, `walls from rooms ... { open between living and hall }`, a front
  door `on hall.bottom`, `door between hall and bedroom`, windows `on <room>.<edge>`) in place of
  the embedded `examples/attached.arch`, and the spec is shorter by about a thousand characters.
  `examples/two-bed.arch` is redrawn with a hall that every room opens off (its three
  `W_ROOM_VIA_PRIVATE` were real; it now lints clean), and `examples/relational.arch` is redrawn
  with its walls and openings derived and a hall between the day rooms and the bedrooms (it had
  seven warnings; it now lints clean). Their drawings move.
- Examples redrawn so the new lint rules report nothing on them: `accessible`, `practice-office`,
  `two-storey`, `corner-cafe`, `terrace-row`, `courtyard-house`, `furnished-flat`,
  `hillside-villa` and `library`. Eleven examples, the gallery `two-bed` plan and the overview
  plan also gained a kitchen `counter` for the worktop rule. Their drawings move.
- `archlang ast --json` reports a `sizeSpan` on a furniture statement whose `size` is one literal
  (`900x2400`): the byte span `W_FOOTPRINT_TRANSPOSED`'s fix rewrites, beside the `rotateSpan` it
  already reports.

- The authoring loop is taught where cold authors read (plan cards PS7.4, PS7.5): `spec.llm.md`'s
  self-correction paragraph, the workflow skill's step 7 and the `arch-author` agent role now say
  the same loop, compile → `validate --json` (fix its `next` first) → lint → repair. Taste is the
  reviewer's report, not the author's step: the 2026-10-26 first-contact re-measure (plan decision
  D20) found cold authors never ran `score --taste` even when taught it, so the skill's step 7 and
  a "Review" section in the agent role name it as the reviewer's `score --taste generic`, which
  never gates; a score capped at 0.5 means a validity lint warning stands. To stay under the spec's
  30,000-character cap, the spec's "Place furniture so it's physically sound" paragraph is folded
  into the lint sentence before it (each clause restated a lint flag or the furniture row of "Common
  mistakes"), and the `score --taste` flag line is a short reviewer's-report comment. The spec is
  29,729 characters after this change (29,970 before PS7.4's cut); the keep line (PS4.3a) later took it to
  29,815.

- `finish` and its `furnish` stage hold the never-worse law under the default ruleset and the
  universal advisory profile (`accessibility-advisory`), no longer under every lint profile: the
  new residential-advisory profiles read one jurisdiction each and disagree by design, so none
  governs the default output (ADR 0024 decision 6 and ADR 0025 §7, amended). A furnished bedroom
  whose 1500 mm bed makes it a double under a profile's figures now keeps its bed, and
  `lint --profile` reports the shortfall.

- `finish`'s never-worse law no longer counts drafting-layer codes (plan card PS2.12, ADR 0024
  and ADR 0025 amended; `W_ANNOTATION_OVERLAP`, `W_TITLE_OVERFLOW`, `W_DIM_INSIDE`,
  `W_DIM_OVERLAP`, `W_OPENING_NOT_DIMENSIONED`, `W_DIM_TEXT_MISMATCH`): they report the annotation, not the plan, and
  counted, `W_ANNOTATION_OVERLAP` refused a kitchen's fridge for its room name. Placement is
  unchanged, so a finished plan can now report the overprints `finish` always drew (on the eval
  goldens, 9 across 6 plans), and the sheet stage no longer trades `dims auto all` for
  `dims auto overall` when an opening is on no chain; `W_OPENING_NOT_DIMENSIONED` reports it.
- After `segment`, a bare `north|south|east|west` is now the selector. A plan that binds a
  variable with one of those names and uses it bare as a segment number now reads the selector;
  write the variable as `segment (east)` instead. No example or corpus plan does this (checked
  by grepping `examples/` and the test corpus). `containing` is a selector only when a dotted
  `<room>.<edge>` follows it, which never parsed before, so a variable named `containing` reads
  as it did.

- `lint`, `validate` and `score --taste` (on a plan that does not compile) open with a one-line
  summary (plan card PS7.6). `--json` gains `summary` as its first key
  (`"7 warnings in 2 codes: W_SWING_OBSTRUCTED ×4, W_ANNOTATION_OVERLAP ×3"`, `"no warnings"` when
  clean, errors first as `2 errors, 3 warnings in 4 codes: …`; codes by descending count, then
  alphabetically). The head carries the number of distinct codes, so output cut short with
  `head -c 200` still names the count, how many distinct codes there are and the leading ones; every
  other key keeps its order and bytes. `validate --json` with a failing `--graph` or `--intent` and no
  diagnostics says `no diagnostics; validate failed on a later tier (see next)`, never "no warnings".
  The text report prints the same line first on stderr when there is anything to count (`--quiet`
  drops it; a display filter's `(display filter: showing n of m)` note sits right under it). It is a
  function of the whole diagnostic set, like `ok`, and lives in the CLI: `lint()`, `compile()` and
  every diagnostic are unchanged. A consumer that matches the whole `lint --json` text, or its first
  key, must skip `summary`.

### Fixed

- Every shipped example now validates with no warnings, and a design review fixed what was
  architecturally wrong. Sheets: `courtyard-house` (eaves 600 → 500 mm), `materials` (A2 at 1:50),
  `garden-house` (A0), `hillside-villa` (A1). `hillside-villa`: both upper bedrooms take the
  garden facade, each with an ensuite, back to back (the master's off its own dressing room; the
  street side is now a study and a studio), a 4800 mm double-garage door with a drive, the garage reaches the house through the
  utility rather than the study, the fridge joins the kitchen's work triangle, and 800 mm bathroom
  and linen doors. `garden-house`: the street-side upper room is a study. `themed` gains a front
  door, so no example warns `W_NO_ENTRANCE`. `furnished-flat`, `tiny-house`: the walk that pinched
  to 400 mm is clear. Beds no longer stand head-under-window (`bungalow`, `laneway-house`,
  `parametric`, `imports`); `relational` and `two-storey` gain a fridge; `studio`'s WC has 750 mm
  in front of it; accessible-WC pans move beside a grab-rail wall (`classroom-block`, `clinic`,
  `transit-hall`); `classroom-block`'s basin leaves the cubicle; `aquarium`, `library` and `museum`
  gain a second exit, and `library` and `museum` an accessible WC.
- `W_HOB_UNDER_WINDOW` no longer fires on a hob beside a window on a return wall: the hob must stand within
  30 mm of the window wall's face to count as under it (plan card PS2.64).
- `W_DOORWAY_BLOCKED` and `repair`'s doorway census skip `garage` doors: a vehicle door is not a pedestrian
  doorway, so the car it exists for no longer blocks it (plan card PS2.65).
- The CLI now waits for stdout and stderr to drain before it exits, so a large `--json` output (the
  `arch context --json` bundle, a big `ast`) is never cut off when piped; a pipe lost everything past
  its first 64 KB to the `process.exit` that followed the write.
- DXF text now lands where the SVG and PDF put it. Every `TEXT` entity carries the Scene's
  justification (group codes 72/73 with the 11/21 alignment point) and its rotation (50), so a
  CAD program no longer draws every label left-aligned on its baseline: room names sit centred
  in their rooms, schedule numbers right-align in their columns, and a vertical dimension's text
  stays turned along its line. Non-ASCII text is written as `\U+XXXX` escapes, so the file is
  pure ASCII and `Baño` / `客厅` no longer open as mojibake in a reader that assumes an ANSI code
  page (an R2000 file has no UTF-8). The DXF height is now the cap height (0.716 × the font
  size) — a DXF text height measures a capital letter, an SVG font size the em, so every label
  drew about 1.4× larger than the PDF and overran its room or column — and a STYLE table puts
  `Standard` on Arial instead of the reader's wider `txt` shape font. DXF output changes; SVG,
  PDF and PNG are unchanged.

- Lint messages no longer quote an element id (plan cards PS2.22, PS2.29; the owner's rule that a
  `message` names things as a person would and only a `hint` carries an id). A room with no label
  was named by its id in about forty rules and in `taste()`; it is now named by its use or its place
  ("the kitchen", "the bedroom on the left of the plan", "the 3.2 × 2.4 m room in the top left of the
  plan"), one builder (`src/naming.ts`) for `lint()`, `taste()` and the `W_ROOM_OVERLAP` compile
  warning, and a labelled room reads exactly as before. A wall, another door, the entrance, a
  dimension, an outdoor surface, a stair and a fixture's declared room that a message named by id
  (`W_POCKET_RUN`, `W_DOOR_NEAR_CORNER`, `W_SWING_OBSTRUCTED`, `W_CIRCUITOUS_PATH`,
  `W_OPENING_NOT_DIMENSIONED`, `W_DIM_INSIDE`, `W_DIM_OVERLAP`, `W_OUTDOOR_OVERLAPS_ROOM`,
  `W_BALCONY_NO_DOOR`, `W_STAIR_UNMATCHED`, `W_FIXTURE_WRONG_ROOM`) are named by the rooms they
  join, the wall they stand in or where they stand, and the id moves to a hint (a new one on
  `W_ALIAS_MATCH`, `W_CIRCUITOUS_PATH`, `W_SWING_OBSTRUCTED`, `W_OUTDOOR_OVERLAPS_ROOM` and
  `W_BALCONY_NO_DOOR`). `W_ROOM_OVERLAP` now names two labelled rooms by their labels, where it named
  them by their ids, and the storey only on a plan of several. `W_DIM_TEXT_MISMATCH` writes a
  coordinate as `(x, y)`. Over the shipped examples and the eval goldens no `lint()` row moves in rule
  or count, and no other rule's message changes for a labelled room; a corpus-wide test
  (`test/lint-messages-id-free.test.ts`) now fails when any message quotes an id of its own plan.

- `finish` furnishes most small bathrooms and WCs again (plan card PS2.45). Since its WC stood
  450 mm off the side wall (PS2.11a, above), a wet room whose pieces did not fit around the pan's
  first position was left empty. Such a room is now tried as whole sets: each position of the pan, with the basin and the
  bath or shower completed around it, the basin also tried against the end of a door's approach
  or of the floor in front of the pan; the first set the never-worse check accepts is written (at
  most four checked, so a run makes at most `1 + 17 × rooms` compile checks). A 1.0 m clear WC
  room 2.2 m long now takes its pan on the end wall and its basin on the side wall. A room
  furnished before keeps its pieces byte for byte, and a room no set fits stays empty with the same
  note. Over a 612-room sweep (`scripts/probe-finish-wet-rooms.ts`) 213 bathrooms and 275 WC rooms
  are furnished, none raising a clearance, overlap, doorway or swing warning: before this change
  152 and 260; in 1.43.1, 286 and 286, every one with its pan against a wall or its basin, and 133
  of the bathrooms with no bath or shower. Of the rooms 1.43.1 furnished, 73 bathrooms and 12 WC rooms
  stay empty, because no set of the stage's fits them without one of those warnings.

- `W_FIXTURE_BACK_TO_ROOM` no longer warns on a piece standing side-on or end-on to a wall: one
  that touches the wall only with a side or an end its catalogued footprint rules out as a back,
  with its drawn front off the wall too, such as a bed lengthwise along a wall or a wardrobe
  end-on to one (plan card PS2.50). That is a layout, not a back turned to the room. A piece whose
  front is on a wall still warns, as does a plumbed or vented fixture or a wall-mounted one (a
  radiator, a fireplace, a TV, an EV charger; the catalogue's new `wallMounted` flag), whose back
  must reach any wall it touches. Side-on placement now has a lint-clean spelling, `at (x,y)` or
  `in <room> anchor <edge> flush` with a `rotate`. `against` still backs a piece onto the wall, so
  a bed, crib or treadmill written there with its long side along the wall keeps its
  `W_FOOTPRINT_TRANSPOSED`, whose hint now gives the side-on spelling with the piece's numbers.
  `tiny-house` and `hillside-villa` each lose that one warning; their drawings and `describe()` are
  unchanged.

- A door or window tag no longer prints over a room name pinned with `label "…" at (x,y)`. Tags
  are placed before the label pass so that a name moves off a tag, but a pinned name never moves,
  so the two overprinted; the tag placer now treats pinned names as obstacles like furniture.
  `hexagon-pavilion.arch` D01 now clears every ink; four `terrace-row.arch` tags (W08, W16 and
  newly W04, W12) keep off its pinned names and sit on furniture or poché instead.

- A door or opening's `between` is read off both faces of its host wall, at the centre and just
  inside both jambs, so an exterior door centred on a T-junction, or within 200 mm of a
  partition's end, is no longer given to the two rooms inside and no longer raises
  `W_NO_ENTRANCE`. A connector whose span covers more than one room keeps its measured `between`,
  and `describe()` lists the rooms it straddles in an additive `straddles` field.
- A window on an arc wall edge is attributed to its room from the shape, through the face probes
  or the arc's chord, so `W_HABITABLE_NO_WINDOW` no longer skips a glazed bay it can place
  (`arc-window-unattributed` remains only where that fails).
- `W_ROOM_NO_CLEAR_PATH` reads the same under every rotation and mirror. A doorway centre that sat
  exactly on a cell line was seeded into one cell chosen by the sign of its coordinate, so
  `mirror x` could change the answer; both cells are seeded now.
- `describe()` can no longer run for minutes on one room with hundreds of vertices cut by hundreds
  of free-standing walls. Its net-area walk is charged to a count per room (`MAX_NET_PROBE_WORK`,
  20,000,000) before it runs; a room past it omits `net_area_m2`, as in the other cases where the
  figure is not defined. A 125 by 300 comb room that took 52 to 97 seconds now returns in
  milliseconds. The cap is per room, so a plan of very many such rooms is still not bounded.
- A room placed relationally (`right-of`, `below`, ...) works with everything that reads it:
  furniture `against wall ... in <room>` (it failed with `E_FURN_AGAINST`), furniture `in <room>`
  (`E_PLACE_REF`) and a door's `swing into <room>` (`W_SWING_ROOM_NOT_ADJACENT`). Relational
  rooms are now placed before anything that reads them, so a placed relational room draws byte for
  byte as its absolute twin. A room that could not be placed, including an instance's room read
  from the root, is refused naming its placement error, and the `E_FURN_AGAINST` and `E_PLACE_REF`
  messages now say it "could not be placed (see its own error)".
- `at <pct>%` resolves to the exact length (55 % of 6000 = 3300, not 3300.0000000000005); a window or door an ulp off a corner or threshold now lands on it.
- `diffPlans` (plan card PS0.4) reports three changes it missed or misnamed, additively. A room that only changed position is `moved`, with an `offset` read off its own shape (`Moved Bed 500 mm right`), where it read `resized` with `+0.0 m²`. A door, window or opening whose host wall, `between`/`on` placement or joined spaces changed is `rehosted`, naming each host by its id as written or its automatic id, or by its rooms (`door door_2 joins a and b → nothing`), where it was not reported. A new `walls` section lists authored and `walls from rooms` walls added, removed, moved, resized or re-thickened; a derived wall that moved with its rooms names them in `follows`. Existing fields and sentences keep their meaning and order; the new sentences come before the trailing `Walk to` block. Plan JSON, SVG, `describe()` and `lint()` are unchanged. For consumers with an exhaustive `switch`: two unions widen, `RoomChange.change` gains `"moved"` and `OpeningChange.change` gains `"rehosted"`.

## [1.43.1] - 2026-10-17

### Changed

- **Two lint messages name things the way a person would, and leave the element id to the hint.** A consumer may show a diagnostic's `message` to someone who never sees the source, and 1.43.0's reworded `W_PATH_TOO_NARROW` and `W_FURNITURE_WALL_COLLISION` quoted ids there. `W_PATH_TOO_NARROW` now names a bottleneck door by the rooms it joins, the room nearer where the walk starts first: `— the bottleneck is the door between "Hall" and "Bath", 640 mm clear` (was `door "d_bath"`), or `the door from outside into "Hall"` for a front door; a list of several takes a comma before its last `and`. `W_FURNITURE_WALL_COLLISION` says `penetrates the partition wall at x 4000` (was `partition wall "w_part" at x 4000`), or `a partition wall` when the wall is curved or diagonal. The ids are unchanged in the hints, which already carried them (`Widen door "d_bath" to …`, `wall "w_part"`), so an agent edits by the same handle; the clause shapes (`— the bottleneck is …, N mm clear`, `— the bottlenecks are …: widen them together`) are kept. `W_FIXTURE_BACK_TO_ROOM` and `W_ROOM_NO_FIXTURE` already quoted only a room or fixture name and are unchanged. `lint()` message text only: no SVG, `describe()`, compile diagnostic, code, span or hint moved, and no diagnostic was added or withdrawn.

- **`@chanmeng666/arch-plan` 0.1.1 is published by the release workflow.** The element is unchanged; the version exists so the package's first trusted-publishing release (OIDC, with provenance) goes through `release.yml` instead of the owner's machine, as the core and the shim already do.

- **`@chanmeng666/archlang-mcp` 0.2.26 marks every tool read-only.** Each tool declares MCP `annotations`: `readOnlyHint` true, `destructiveHint` false, `idempotentHint` true, `openWorldHint` false. Every tool computes over its arguments and returns text or an image; none writes to the caller's environment, and `link` builds its URLs locally. `tools/list` is otherwise unchanged. The hosted server already serves them.

- **The portable plugin manifest carries the OpenAI plugin directory's fields.** `npm run gen:agent-manifests` writes them, and `npm run build:openai-plugin` builds the directory's upload ZIP with the hosted MCP server; `plugins/archlang/mcp.json` keeps the local stdio server. The brief-to-plan and edit-plan skills gain a Scope section: the commands they run and the files they change.

- **The MCP shim's and the VS Code extension's core ranges are re-pinned to this release**, and the shim re-bakes its spec, `llms-full.txt`, grammar and schemas when it is packed.

### Changed — internal, output byte-identical

- **Net internal area is computed once per storey and once per room.** On a `schedule rooms` plan 1.43.0 rebuilt every storey's wall bands and redid each room's exact area on every path that reads it (the resolver's margin-table count, the drawn ROOM SCHEDULE, `describe()`'s `rooms[]` and `schedule[]`), and a multi-storey plan resolves each storey twice; `describe()` of `examples/hillside-villa.arch` built each storey's bands four times. Both are now memoised on their exact inputs (`src/analyze/net-area-memo.ts`; `clearCache()` empties it), so every figure, SVG byte, `describe()` and `lint()` result is unchanged and no byte-identity row was re-measured. On `examples/hillside-villa.arch` (best of six interleaved medians, ms) `compile()` 74 → 43, `describe()` 120 → 54, `lint()` 90 → 49.

### Security

- **The two advisories the nightly audit reported are cleared, lockfile-only** (issue #124). `npm audit --omit=dev --audit-level=high` goes from 2 vulnerabilities (1 high, 1 critical) to 0, with no manifest change and no `--force`: `@modelcontextprotocol/sdk` 1.29.0 → 1.32.1 (GHSA-6qxp-vccf-f47h, the SDK's OAuth *client* sending credentials to an authorization server the MCP server names) and `proxy-addr` 2.0.7 → 2.0.8 (GHSA-jqcg-44mw-7w3h, an IPv4-mapped IPv6 trust subnet matching every address), the latter through the SDK's `express`. Neither path is reachable in what ships: the shim and the Worker are MCP *servers* (stdio and Web-standard Streamable HTTP), which the SDK advisory names as not affected, and the only client in the repository drives the stdio server in `build:mcpb`'s proof; nothing configures an Express trust subnet, and neither the `.mcpb` bundle nor the Worker bundle contains `express` or `proxy-addr`. Both manifests keep `^1.29.0`, which already resolves to a fixed SDK on a fresh install, so no shim version bump is due.
- **The nightly secret scan is green again.** Nine `generic-api-key` findings were measured SHA-256 byte-identity baselines keyed by `accessible` (the rule's key-ish word "access"), the documented false positive; each is excluded by its one-line fingerprint in `.gitleaksignore`, and `test/import-module-lets.test.ts`, new to that file, gains a content rule in `test/opaque-literal-guard.test.ts` (digests and corpus directory names only).

## [1.43.0] - 2026-10-14

### Added

- **`describe()` reports each room's net internal area beside its centreline area.** Every room gains `net_area_m2`: the floor no wall stands on, its own shape less every part of it a wall's band covers (each band as the drawing draws it; a wall on the edge takes half of itself, a wall standing on the floor takes what it stands on), computed exactly in closed form, never from a bounding box or a sample, and absent when it cannot be computed exactly. `totals` gains `net_floor_area_m2` (absent when any room's is), and on a `schedule rooms` plan each `schedule` row gains `net_area_m2`. `area_m2` is unchanged. The drawn ROOM SCHEDULE gains a `NET AREA (m²)` column with its subtotals and TOTAL, and its centreline column is relabelled `AREA (CENTRELINE, m²)` and widened to fit; the NO. and NAME cells keep their place, and a table to its right moves right by the added width. On the agent-UX audit plan the 65.00 m² centreline total reads 59.96 m² net, and Bedroom 1 nets 11.56 m² (3450 × 3350). `lint()` is unchanged. Rule: `docs/adr/0027-net-internal-area.md`.

- **A hosted MCP server, ready to deploy (`packages/mcp-worker`).** A Cloudflare Worker, `archlang-mcp`, serves the npm server's tool set over stateless Streamable HTTP at `POST /mcp` (no sign-in, no sessions), plus a `read_me` tool, and `GET /svg/<payload>`, which compiles a playground `#z=` payload to `image/svg+xml` (fresh for five minutes, with an `ETag`; `/v/<render version>/svg/<payload>` is the immutable copy pinned to one compiler). `compile` results link an MCP App viewer (`ui://archlang/viewer`: pan and zoom, lint findings); hosts without MCP Apps get the same text as before. Any tool argument over 64 KiB is refused before compiling with the new catalogued `E_INPUT_TOO_LARGE`, and an address over its request rate with the new `E_RATE_LIMITED` (core helpers `inputTooLarge()` and `rateLimited()`, which `compile()` never calls); each request is capped at 5 s of CPU; `compile()`'s budgets stay counts and no example's SVG, `describe()` or `lint()` moved. The tool set now lives in one transport-agnostic module that the stdio server and the Worker both register; the stdio server behaves as before. A Web-standard `#z=` decoder (`share-codec.web.mjs`) sits beside the Node one and is held to it on every example. It is the only scripted Worker; the two sites keep none (ADR 0026). Its deploy job targets workers.dev only; the custom domain and the Workers plan are the owner's.

- **`archlang compile -f json` writes the plan's Plan JSON, and the MCP `compile` tool returns `json` and `png`.** `-f json` emits the document `compile --from-json` reads back (`planToJson`'s projection, no second schema); a multi-storey plan writes one document per storey (`<stem>.L<level>.json`) and `--level` picks one, as for every other format. Every example that Plan JSON can carry round-trips through the pipe to byte-identical SVG, the same `describe()` facts and the same `lint()` codes; the 22 it cannot (the sheet and style layers, curves, roofs, storeys, mirrored `place`s and accessibility metadata) are pinned by test. With `-f json`, `--view`, `--accessible`, `--overlay`, `--width` and `--scale` are usage errors (exit 3): each changes a drawing, and Plan JSON is not one. `planToJson` gains `pages` (one projection per storey) on a multi-storey plan; a single-storey result is unchanged. In the shim, `format: "json"` returns the projection as an object with `schema` naming its JSON Schema, and `format: "png"` returns the usual result as text, then MCP image content, when the core's optional renderer `@resvg/resvg-js` loads, otherwise `{ ok: false, code: "E_PNG_DEPENDENCY", error }` as data with the catalogued diagnostic, whose `fix` is that build's own sentence (the CLI catalogue's `--install` is no MCP input, and in the bundle nothing can be installed). The image is as wide as `archlang preview`'s (`PNG_PREVIEW_WIDTH`, now exported with `isOptionalDepError`) unless `width` (png only; refused with other formats) says otherwise, clamped to 256–4096 and narrowed for a tall plan so neither side exceeds 4096: at native size `examples/studio.arch` is 9,648 px wide. The `.mcpb` bundle still leaves the renderer out, and its `compile` description and png error state that in one shared sentence, which the bundle build checks.

- **`archlang link` and the MCP `link` tool: a URL that shows the plan, with nothing to install.** `archlang link plan.arch` prints a playground URL that opens the plan in the hosted editor, rendered; `--json` gives `{ ok, playground, embed, bytes }`, where `ok` says whether the plan compiles (with an `errors` count when it does not), `embed` draws the plan alone for an iframe and `bytes` is the size of the compressed plan. The plan travels in the URL fragment, which the browser never sends to a server, and the URL carries nothing else. A plan that does not compile still gets its link (the page shows the diagnostics), with one warning line on stderr and exit 0. The MCP tool returns the same object for `{ source }`, and loads the encoder on first use, so under an older core without `./link` the other tools keep working and `link` reports the core version it needs. Both mint through one encoder, shared with the README's permalinks, and published as the Node-only subpath `@chanmeng666/archlang/link`; shim 0.2.25 imports it, so it publishes only after the core release that ships that subpath.

- **The MCP server as a one-click `.mcpb` bundle** (Claude Desktop extension; the file Smithery publishes for local stdio servers). `npm run build:mcpb` bundles `packages/mcp` with the SDK and the core into one self-contained `dist-mcpb/archlang-mcp-<version>.mcpb`, with a `manifest.json` generated from the package metadata and the server's own `tools/list`; `npm run prove:mcpb` unpacks it outside the repo and drives it over stdio. A second file, `*.smithery.mcpb`, adds each tool's `inputSchema` to the manifest (Smithery requires it, `mcpb validate` rejects it). The release workflow attaches both to the GitHub Release, best-effort and last.

- **Sheet notes, a drawing number and a revision.** `notes "…" ["…" …]` (a new keyword) draws a numbered NOTES table in the margin-table row beside the room schedule and legend; repeated statements append, and each note wraps to the table's fixed column width. A plan whose notes would run past 200 lines is refused with `E_DRAWING_LIMIT` before anything is drawn. `title { … number "…" revision "…" }` adds DRAWING NO. and REVISION rows to the title block and round-trips through Plan JSON's `title`. Both are drawing-only: `describe()` and `lint()` learn nothing. New example: `examples/sheet-notes.arch`.

- **Door and window tags with a DOOR & WINDOW SCHEDULE.** `schedule openings`, a second subject of `schedule` that composes with `schedule rooms`, tags every door `D01…` and every window `W01…` and draws the schedule in the margin-table row: tag, room(s), width, type and hand. Every row is derived, never typed: the rooms as `describe()` reports `doors[].between` and `windows[].room`, and a hinged door's hand read off its drawn leaf from the side it opens into (EN 12519 / DIN 107; ANSI reads inswing the other way), so it does not flip with a wall's point order. A tag takes the first of its candidate positions beside the opening that is clear of every opening, wall, drawn element and other tag on the storey, when one is. Drawing-only: `describe()` and `lint()` learn nothing, and no plan without the statement moves.

- **An `archlang` command beside `arch`.** The package installs a second bin, `archlang`, running the same CLI: `arch` is also a coreutils command on Linux, macOS and Git Bash, and the unscoped npm name `archlang` belongs to another publisher, so `npx -y @chanmeng666/archlang <cmd>` is the no-install spelling. The help, usage lines, CLI examples, skills, `llms.txt` and docs now write `archlang <cmd>`; `arch` keeps working.

- **`<arch-plan>`, an element that draws a plan in any web page (`packages/web-component`).** It compiles a plan from `src` or its inline text into a shadow root, shows each error as `CODE line:col message` instead of throwing, and takes `level` and `theme`. The docs site serves `/arch-plan.js` (loads the core from jsDelivr, pinned to the release) and `/arch-plan.standalone.js` (core inlined), with the recipe at `/embed`. The package, `@chanmeng666/arch-plan`, is not on npm yet. The core gains no dependency.

- **Three non-dwelling examples: `examples/practice-office.arch`, `examples/corner-cafe.arch` and `examples/classroom-block.arch`**, each lint-clean under the default and accessibility-advisory profiles; the office and the classroom block use `schedule openings` and `notes`.

- **The playground gains Finish and "Open in Claude / ChatGPT".** Finish runs `finish()` on the editor text as one undo step and lists what it added and left unresolved in the Lint tab. "Open in AI" opens Claude or ChatGPT with a short prompt carrying the plan's share link in the host's `q` parameter; the panel says that this, unlike Copy link, puts the plan in the chat host's URL, and a prompt over 8,000 characters is copied to the clipboard instead. A first visit now opens a lint-clean plan, the toolbar links the agents page, the playground serves an `llms.txt` pointer, and the layout fits a narrow screen.

- **The docs site serves a Markdown copy of every page** at `/<route>.md`, each live plan replaced by its `.arch` source, and the home page says what ArchLang is and how to install it above the fold.

- **Agent-directory manifests from the one skill source.** `npm run gen:agent-manifests` writes a portable `plugin.json` (with the MCP server), a Cursor plugin manifest and rule, GitHub Copilot instructions and the `.agents/skills` copies, all drift-gated; `docs/integrations.md` lists them and the owner's hand steps.

- **The VS Code extension draws `arch` fences in the Markdown preview**; a plan with an error shows its diagnostic and source instead (the extension's own changelog has the detail).

### Changed

- **The Claude Code plugin passes the directory's checks.** The manifest pins the MCP launcher to an exact version (`npx -y @chanmeng666/archlang-mcp@<version>`, not the unpinned package), carries a `version` (the core's), and ships a 1024 px `.claude-plugin/icon.png` rendered from the plum mark on a light tile. `npm run gen:plugin` stamps the version and the pin from the package manifests and `check:drift` gates them, so a release bump cannot leave them stale.

- **The Claude Code plugin is a slim subfolder, `plugins/archlang/`.** The plugin root used to be the repo root, whose 11 MB font the plugin directory rejects (5 MiB per file). `marketplace.json` now installs `./plugins/archlang`: the manifest plus the five skills, which `npm run gen:plugin` copies from `skills/` (drift-gated).

- **The umbrella skill now lives at `skills/archlang/SKILL.md`.** `npx skills add ChanMeng666/archlang` finds all five skills without `--full-depth` (a terminal user gets a picker; `--yes` or an agent installs all). The npm tarball no longer ships a root `SKILL.md`.

- **`@chanmeng666/archlang-mcp` 0.2.25 sends `instructions` and describes its tools by behaviour.** At `initialize` the server sends the authoring loop (read `archlang://spec`, write `.arch`, `compile`/`fix`, `describe`, `validate` strict, `finish`) and the CLI spelling `archlang <cmd>` / `npx -y @chanmeng666/archlang <cmd>`; tool and resource descriptions no longer cite ADR numbers or repo file names. Release order: publish 0.2.25 only after the core release that ships the `archlang` bin (core 1.42.1 installs only `arch`).

- **Automatic wall-thickness call-outs stay off doorways and fixtures.** A `dims auto all`/`walls` call-out was stationed in the widest run clear of other walls only, so its number could land in a doorway or on a fixture. It now takes the widest run that is also clear of every opening on its wall and every furniture footprint on its side, falling back to the wall-clear run and then the midpoint; a call-out that clashed with nothing does not move. The number of call-outs is unchanged and `describe()`/`lint()` do not move; the shipped examples whose call-outs clashed are redrawn.

- **The DXF export declares millimetres and splits the wall layer.** The header carries `$INSUNITS 4` and `$MEASUREMENT 1`, and walls move from `A-WALL` to `A-WALL-EXTR` (category `exterior`) and `A-WALL-INTR` (every other wall), both colour 7: a face line is cut where it changes layer, and each material's hatch is written once per class. `Scene.walls` (type `SceneWall`) carries the walls the split reads. SVG, `describe()` and `lint()` are unchanged.

- **`finish` names a partly furnished room instead of skipping it silently.** A room that holds some furniture but lacks a piece its use requires gets one `unresolved` note naming what is missing, use by use ("living: `sofa` missing"); it is never topped up. A piece that does the job counts (a double bed for `bed`, a loveseat for `sofa`, a urinal for `wc`); whether a piece stands in a room is read off the room's shape, not its bounding box; and a room whose declared piece stands outside it is reported. No example's finished source or `changes` moved.

- **Four lint hints now carry the edit that clears them.** `W_FIXTURE_BACK_TO_ROOM` says to swap the size when the piece's aspect rules out every walled edge; `W_FURNITURE_WALL_COLLISION` names the wall crossed and quotes an `offset` checked to clear it; `W_ROOM_NO_FIXTURE` gives a pasteable built-in statement placed clear on the room's shape; `W_PATH_TOO_NARROW` names the door(s) whose widening, re-measured, clears the room, with the `width` to use, and reports one bottleneck once. Every diagnostic and catalogue text that said `arch <cmd>` says `archlang <cmd>`. `lint()` text only: no SVG, `describe()` or compile diagnostic moved.

- **The MCP shim's and the VS Code extension's core ranges are re-pinned to this release**, and the shim re-bakes its spec, `llms-full.txt`, grammar and schemas when it is packed.

## [1.42.1] - 2026-10-09

### Fixed — `arch finish` no longer leaves a plan bare when one sheet statement is refused

- **The sheet stage degrades instead of rolling everything back.** `finish` never returns a plan
  with a diagnostic code the input did not have. Until now one refused statement cost all six:
  on a plan where `dims auto all` reports `W_OPENING_NOT_DIMENSIONED` (an opening on an angled
  or curved wall, or on a face that is not the outline), no `paper`, `scale`, `title`,
  `schedule rooms` or `legend` was written either. The stage now tries `dims auto overall`, then
  no `dims auto`; if that is not enough it keeps each statement the plan passes the check with,
  in a fixed order. Each statement left out is an `unresolved` note with the `codes` it would
  have raised. The search checks at most nine candidates. Nothing is changed only when no
  statement passes on its own.
- **No other output moves.** A plan the stage did not roll back before gets the same bytes, the
  same `changes` and the same `unresolved` as in 1.42.0. The never-worse law is unchanged and is
  now also pinned by test under every lint profile.

### Added — four task skills beside the `archlang` skill

- **`skills/<name>/SKILL.md`: `archlang-brief-to-plan`, `archlang-edit-plan`, `archlang-export`
  and `archlang-review-plan`.** Each is a short workflow of CLI calls for one job. None restates
  the language: each sends the agent to `arch spec` and `arch <cmd> --help`. A test checks every
  command and flag a skill names against the CLI manifest.
- **Installing them.** `npx skills add ChanMeng666/archlang` still installs the `archlang` skill
  alone, because that tool stops at a root `SKILL.md`; add `--full-depth` for all five. The
  Claude Code plugin scans `skills/` by default. The skills ship in the npm package under
  `skills/`, and the root `SKILL.md` lists them, so `arch context` and `llms-full.txt` gain that
  short section.

### Added — a docs page of floor plans written by AI agents

- **`/gallery` on the docs site** shows eleven plans, each written by a Claude model from the
  one-paragraph brief printed above it and completed with one `arch finish`; nothing is edited
  by hand. They are selected examples, not a benchmark. The sources live in `docs/gallery/` and
  are not part of `examples/` or of any pinned corpus.

### Changed — the MCP shim is 0.2.24

- **`@chanmeng666/archlang-mcp` 0.2.24** pins the core at `^1.42.1` and re-bakes
  `llms-full.txt`, which gained the task-skills section. No tool changes.

## [1.42.0] - 2026-10-09

### Added — `arch finish` furnishes the rooms a plan left empty

- **`finish` gains a `furnish` stage: furniture by room use, in rooms that hold none.** A full
  run is now `furnish`, then `sheet`, because the legend lists the furniture; `--only furnish`
  and `--only sheet` run one stage. It is an explicit source transform
  (`docs/adr/0025-furnish-as-explicit-transform.md`, which supersedes the word "auto-furnish"
  in ADR 0005 for transforms only): `compile()` still never adds a piece, and a plan nobody runs
  `finish` on renders as before.
- **Fill only.** A room that holds any furniture is not touched, and nothing authored is moved,
  resized or deleted. A plan whose rooms are all furnished comes back byte-identical.
- **The pieces come from a public table, `FURNISH_TABLE`,** keyed by the room's `uses` (or its
  label): bedroom, living, dining, office, kitchen, bath and wc. Every word is one the fixture
  catalogue already has. `docs/furniture.md` prints the table. It describes dwelling rooms: a
  room of any other use (`utility` included) is left alone, and a room over 100 m² is reported
  and left as it is. A use's wall fixtures form one run on one wall; in a room with several
  uses the run is placed first, and a use that cannot be placed whole is left out and reported.
- **Placement is relative.** A services fixture is written `against wall <id> offset …`, a
  free-standing piece `in <room> anchor … flush size WxH rotate …`. `finish` never writes
  `at (x,y)`.
- **Never worse, room by room.** A room's pieces are kept only when the plan still compiles and
  raises no diagnostic code and no furniture conflict it did not have, under the default lint
  ruleset and under every named profile. When a required piece has
  no such position the room is left empty and reported in `unresolved` with its `room` and the
  blocking `codes`. One run makes at most `1 + 13 × rooms` compile checks.
- **Scope.** Rectangular rooms of single-storey plans. A polygon room, and every empty room of
  a plan with `level` blocks, is reported in `unresolved` and left as it is. A room placed
  relationally (`right-of`, `below`, …) gets wall fixtures only, and is reported when its use
  needs an anchored piece.
- **The MCP `finish` tool takes `only`.** New exports: `FURNISH_TABLE`, `FINISH_STAGE_ORDER`,
  and the types `FurnishItem`, `FurnishPlacement`. `FinishChange` gains `room`; `FinishNote`
  gains `room` and `codes`; `FinishStatement` gains `"furniture"`.

### Added — `arch finish` completes a plan's drawing sheet

- **`arch finish <file|->` and `finish(source, opts?)` add the sheet statements a plan lacks.**
  For each of `paper`, `scale`, `dims auto`, `title`, `schedule rooms` and `legend`, the statement
  is added only when the plan has none. Nothing is deleted, and an authored `dim`, `axes`, `north`
  or title block is never rewritten. It is an explicit source-to-source transform
  (`docs/adr/0024-finish-as-explicit-transform.md`): `compile()`, the grammar, `describe()` and
  `lint()` are unchanged, and a plan nobody runs it on renders as before.
- **The sheet is the smallest that holds the drawing.** `finish` picks the finest of 1:50, 1:100,
  1:200 and 1:500 that fits a sheet from A4 to A1 (A0 only when those hold nothing), landscape
  first, using the compiler's own fit rule on the largest storey. `dims auto` is `all`, or
  `overall` when the short facade is under 60 mm on paper. The title block is
  `title { project "<plan name>" }`; no date or author is invented.
- **An authored sheet is kept unless `--reissue` is passed.** If the drawing does not fit it,
  `finish` leaves out the tables, then `dims auto`, then the title, and reports each in
  `unresolved`. `--reissue` may replace `paper` and `scale`, and nothing else.
- **The result is checked before it is returned.** If it would not compile, or would raise a
  diagnostic code the plan did not have, the whole step is rolled back and `unresolved` says why.
  A second run changes nothing. A source that does not compile is returned untouched (exit `2`).
- **The CLI follows `arch fix`.** In place by default, a unified diff on stderr, `--dry-run`,
  `--backup`, `-o`, `--json` (`{ ok, changed, changes, unresolved, wrote, target, diff, source }`).
  `--only sheet|furnish` selects a stage.
- **The MCP shim gains a `finish` tool** (`source`, optional `reissue`), and `SKILL.md`'s loop
  gains the step "once lint is clean, run `arch finish`".
- **New exports:** `finish`, `FINISH_STAGES`, `FINISH_STAGES_AVAILABLE`, and the types
  `FinishOptions`, `FinishResult`, `FinishChange`, `FinishNote`, `FinishStage`, `FinishStatement`.

### Fixed — `W_BATH_VIA_BEDROOM` no longer flags an en-suite beside a bathroom off circulation

- **The warning is about a storey's bathroom provision, not one room.** It fired on every
  bathroom or WC reachable only through a bedroom, and its own hint offered a way out — "if it
  is an en-suite, add a second bathroom off circulation" — that the rule never checked. A plan
  with a family bathroom off the hall and an en-suite off the master bedroom, which is what a
  brief asking for an en-suite describes, was left with a warning no edit could clear. It now
  fires only when **no** bathroom or WC on the storey is reachable without passing through a
  bedroom; then every one behind a bedroom is named, as before. A WC counts as that other
  room. The check is per storey, like the rest of `lint`: a WC downstairs does not excuse a
  first floor whose only bathroom is an en-suite. `arch suggest` follows the same definition,
  and the hint now reads "add a second bathroom or WC on the same storey that is reached
  without passing through a bedroom".
  `examples/hillside-villa.arch` lints with eight warnings instead of nine.

### Fixed — `arch watch` could still miss the first save after it said it was watching

- **The readiness banner now means the watcher has its baseline.** `arch watch` used
  `fs.watchFile`, which does not take its baseline `stat` when it is called: it queues that
  `stat` on the libuv threadpool and returns. So `watching … (Ctrl+C to stop)` could be printed,
  and a save made, before the baseline existed. The baseline then already held the save, and
  no recompile came. This is the same miss that an earlier release fixed by printing the banner
  after the watcher is armed. That fix assumed the baseline was taken on the call, and it was
  not. A loaded machine widens the window: on Node 22, the end-to-end test failed 28 times in
  160 loaded runs before this fix and 0 times in 80 after it, and it failed once on `main`'s CI. The watcher now polls through a small internal
  `watchPath`, whose baseline is a synchronous `statSync` taken before the banner. It compares
  what `fs.watchFile` compared (device, inode, mode, size, and mtime and ctime in nanoseconds),
  every 300 ms as before. A file that disappears or comes back still counts as a change.
  `test/watch-arming.test.ts` builds the losing interleaving with the stat source injected,
  instead of waiting for the timing to go wrong.

### Changed — the npm package ships its release notes

- **`CHANGELOG.md` is now in the tarball.** It was never in `package.json`'s `files` list, so an
  installed copy had no release notes: an agent bumping the dependency in a sandbox reads
  `node_modules`, and for 1.41.0 had to work out from a tarball diff that a wrapped room name's
  text content runs its lines together. The whole file ships, about 537 KB unpacked and 207 KB
  gzipped (the unpacked package grows from about 8.19 MB to 8.73 MB); no other file is added or
  removed. `README.md` gains one line saying where the notes are, installed and on the web, and
  `test/npm-tarball.test.ts` pins the package-root file list from `npm pack --dry-run --json`.

### Changed — the repository installs into a coding agent, and the MCP shim is 0.2.23

- **The repository is a Claude Code plugin.** `.claude-plugin/plugin.json` and
  `.claude-plugin/marketplace.json` expose the root `SKILL.md` and the published MCP server as
  one plugin (`/plugin marketplace add ChanMeng666/archlang`, then
  `/plugin install archlang@archlang`). Neither manifest writes a version, and
  `test/claude-plugin.test.ts` pins what they point at.
- **`README.md` and the docs site's agents page open with the install block** (`npx skills add`,
  `claude mcp add`, the plugin) and three example requests. The one-line description in
  `README.md`, `llms.txt`, the docs site and the guide now reads "a deterministic DSL and
  compiler for floor plans", and `package.json`'s `homepage` is `https://archlang.uk`.
- **`@chanmeng666/archlang-mcp` 0.2.23** carries the `finish` tool, pins the core at `^1.42.0`,
  and its `server.json` description names the tools the server has.
- **`docs/backlog.md` records four open limits** found while authoring plans through an agent
  (M.20–M.23): the intent concept `dining-room`, `format()`'s string escapes, what the furnish
  stage leaves alone, and the default PNG size of a large sheet.

## [1.41.0] - 2026-10-06

### Changed — a room name too wide for its room wraps onto several lines

- **A long name in a narrow room no longer runs through the walls.** When a room's name does
  not fit between its walls on one line at the drawing's label size, and a wrapped form does,
  it is drawn on the fewest lines that fit, as balanced as possible. Breaks fall only at
  spaces, and a separator such as the `/` of `Living / Kitchen` stays with the line before it.
  The area figure stays directly under the last line, the label pass moves name and area as
  one block, and `label "…" at (x,y)` still pins it. A name that fits neither way (a single
  word wider than its room) is left on one line, as before. No new syntax and no new
  diagnostic.
- **Behaviour change: drawings whose room names did not fit will change.** In the shipped
  corpus these are `examples/clinic.arch` ("Accessible WC", and its recovery-corpus copy) and
  five eval plans; every other drawing is byte-identical. Names, facts and diagnostics do not change: `describe()`,
  `lint()`, `compile().diagnostics`, the room schedule and `annotate`'s `data-arch-label` and
  accessible name all carry the one-line name, over every shipped example, fixture, eval plan
  and docs fence.
- **For embedders.** A wrapped name is still ONE `<text>` element with the same attributes,
  now holding one `<tspan x y>` per line; its text content is the lines with no separator, so
  read the name from `data-arch-label`. The DXF draws one `TEXT` entity per line and the PDF
  one string per line, at the positions the SVG's `<tspan>`s give.

## [1.40.0] - 2026-10-05

### Fixed — `repair()` never returns a source worse than its input

- **A repaired source no longer gains a hard conflict.** `repair()` could push a piece into
  another that it may not move (overlap separation yields only to earlier pieces), or park a
  cycling piece inside a wall. On `examples/hillside-villa.arch` it moved `armchair#7` onto the
  `tv_unit` (`W_FURNITURE_OVERLAP` on level 1). The result is now checked against the input:
  no new `W_FURNITURE_OVERLAP`, `W_FURNITURE_WALL_COLLISION`, `W_DOORWAY_BLOCKED` or
  `W_SWING_OBSTRUCTED` instance. A piece whose move would add one is left in place and
  reported in `unresolved` ("moving it to (x,y) would overlap "…" … — left in place").
  `repair()` stays idempotent.
- **Behaviour change.** Only `repair()` results that used to contain such a conflict change.
  In the shipped examples these are `hillside-villa` (`armchair#7` is no longer moved) and
  `furnished-flat` (`sofa_l#3`, `coffee_table#4` and `sun_lounger#6` are no longer moved).
  `compile()`, `describe()` and `lint()` are byte-identical.

### Fixed — `dims auto` no longer reads the order walls are listed in

- **A facade's chains end where the drawn building ends.** Where two parallel walls of different
  thickness were equally near a facade's midpoint, `dims auto` offset and ended that facade's
  chains on whichever wall came first in the resolved list. A `place` changes that order, so
  placing a storey could move its chains. The tie is now decided by the outermost face, then
  the thicker wall. `examples/hillside-villa.arch` level 2 changes: its overall chains read
  14100 (the walls drawn span -150..13950), not 14000. Drawing only: `describe()`, `lint()`
  and `compile().diagnostics` are byte-identical over every shipped example, fixture, eval
  plan and docs fence, and no other example's drawing moved.

### Added — an imported component sees its own module's plan-level `let`s

- **A component imported from a module resolves names against that module.** A component
  imported from module M (by name, or called from a whole-file `import ... as` body) now
  resolves a name that no parameter, no body `let`, no root plan `let` and no built-in binds
  against M's own plan-level `let`s and value-functions, evaluated lazily in M's own scope.
  Before, such a name was `E_UNKNOWN_REF` / `E_UNKNOWN_FN`, so a component could not be moved
  into a module together with the constants it reads.
- **No plan that compiles today changes.** The fallback is consulted only by a lookup that
  would otherwise fail. The root plan's `let` still wins, and M's `let`s are not exported to
  the importer. Diagnostics raised while evaluating M's bindings carry M's file and span, and
  the work is charged to the step budget.

### Fixed — `diffPlans` pairs the right rooms after an insertion

- **An inserted room plus a newly authored `id=` no longer pairs the wrong rooms.** The
  unique-label pass only ran for rooms that were auto-id on both sides, so a positional
  `room_1` could pair the old Hall with an inserted Kitchen. An id authored on both sides now
  pairs first; every other room pairs by a label unique on each side before ids are consulted.
  Both passes read the two sides identically, so `diffPlans(a, b)` and `diffPlans(b, a)` stay
  mirror images.
- **Two circulation changes no longer read as unchanged:** a room blocked on both sides whose
  widest way in moves past the 50 mm pinch floor, and every matched room when one side has no
  circulation model (an entrance added or removed). Both are `Walk to` summary sentences; no
  new field and no new change kind.

### Fixed — `ERROR_CODES` order no longer depends on the host

- `ERROR_CODES` sorted within each severity group with `localeCompare`, which reads the host's
  ICU collation, so the order of the exported list, `docs/error-codes.md`, `llms-full.txt` and
  `arch manifest --json` was host data. It now compares UTF-16 code units, keeping the
  errors-then-warnings grouping. The generated order moves once (20 of 153 positions, a pure
  permutation); no code is added, removed or renamed.

### Fixed — PDF: sheet-table hairlines match the SVG

- A schedule or legend rule carried a paint width of half the thin pen beside the `extraThin`
  line weight. The SVG followed the weight and the PDF followed the width, so the same table
  was ruled at two thicknesses. The rule now carries the width its weight resolves to: on
  `examples/garden-house.arch` level 1 at 1:100 the PDF's table hairlines go from 0.09 mm to
  0.13 mm on the sheet. No SVG, `describe()`, `lint()` or `compile().diagnostics` moved. The
  title block's own row rules are unchanged.

### Fixed — scatter ground swatches show enough marks to read

- In a legend, the `grass`, `gravel` and `tarmac` swatches showed two to four marks at the
  plan's own tile size. Each now takes a smaller swatch zoom derived from its own tile, so a
  swatch shows six to twelve marks at 1:100, at 1:50 and off a sheet. Only the legend swatch
  framing changes: a ground surface on the plan and a wall material's swatch are drawn as
  before. Drawing only, and only `examples/garden-house.arch` level 1 moves among the shipped
  examples.

### Changed — two shipped examples

- **`examples/garden-house.arch` seats its tables once.** `dining_table` and `outdoor_table`
  draw their own chairs, and the example also placed eight separate ones; those are removed.
  Its `describe()` loses eight furniture entries and two walks change, because the chairs were
  obstacles.
- **`examples/hillside-villa.arch`: the piano faces its keyboard into the room.** It moves
  beside the bay (`at (3000,8700) size 1600x1200 rotate 270`), which also widens three
  bottlenecks from 940 to 1100 mm. The compiler did not change for either example.

### Changed — internal, output byte-identical

- `joinWalls` is about a third faster (memoised point keys, nested maps instead of joined
  string keys, a direct cut-index walk; backlog 4.1).
- `W_ROOM_OVERLAP` no longer counts pairs quadratically past its 200-pair listing cap, and
  label relocation sums each probe over a grid of the boxes it can touch (backlog M.19, M.15).
- `describe()` and `lint()` split a label once per classification instead of once per
  vocabulary word, and room adjacency asks its predicate only of pairs a broad phase cannot
  rule out.
- Each replaced pass is kept verbatim as a test oracle and compared with the new one bit for
  bit. No golden, snapshot or baseline moved for these changes.

## [1.39.0] - 2026-10-03

### Changed — the plan symbols, doors, windows and ground are redrawn

Drawings only: `describe()`, `lint()` and `compile().diagnostics` are byte-identical over every
shipped example and test fixture, and every `SEMANTIC_BASELINE` is unchanged. Walls, rooms,
dimensions, axes and the sheet chrome do not move a byte, and no room label moves.

- **One visual hierarchy.** A symbol's OUTLINE is the thin pen in a derived symbol ink —
  `furnitureStroke` mixed 3/7 toward the wall ink (`#6c6864` on the default theme, 5.29:1 on the
  room fill), so it follows every theme and a `style furniture { stroke … }` override; its DETAIL
  is the extra-thin pen, now 13/18 of the thin pen — the ISO 128 0.13 mm hairline on a sheet (was
  0.55 ×, about 0.1 mm), which also thins the sheet tables' hairlines. Curves are true arcs
  (four-centre ovals, rounded corners) rather than polygons. Stairs, lifts and escalators take
  the outline ink.
- **Doors.** A hinged leaf is a slab about 40 mm thick (at most 6% of the width) inside the swing
  sector, and the swing arc is solid at the extra-thin pen. A dash now always means above the cut
  plane or hidden: a barn door's track, a bifold's head track, a pocket's cavity and a garage
  door's projection.
- **Windows.** Double glazing — two panes centred on the wall — and a sill nose on the EXTERIOR
  face, decided by probing one wall thickness off each face for room floor; no sill where both
  or neither face has floor. A window's drawing cost is 4 → 6.
- **Every fixture family redrawn** in that language: bath (an oval WC bowl under its cistern, a
  tub with a deep tap deck and a round foot), kitchen and utility (a hob of two large and two small
  burners, drainer boards beside the sink bowls, a range at aspect 1.6, a bar counter's stools),
  bedroom (pillows, a turned-down duvet with one folded corner, a wardrobe's dashed hanging rail
  and hangers), living (cushioned seating, dining chairs tucked under the table, a grand piano of
  tangent arcs), office and misc (a desk's dashed pedestal, an office chair's dashed star base, a
  car seen from above) and outdoor (scalloped tree, shrub and hedge canopies filled with the lawn
  tint, a two-shelf barbecue). Primitive counts changed with them, so a plan close to the drawing
  budget can reach `E_DRAWING_LIMIT` sooner.
- **A rug draws under the furniture standing on it**, whatever order the statements are in: every
  `underlay` fixture renders before the rest of the furniture. A plan with no underlay is
  byte-identical.
- **Ground.** The seven ground hatches are redrawn at the finest pen (turf tufts, mulch stipple,
  staggered deck boards, a 600 mm paving grid, irregular gravel, gentle water); pattern ids and DXF
  pattern names are unchanged. A ground material's legend swatch is framed on its pattern's own
  marks; wall-material swatches and every plan surface are untouched. To frame it, the SVG
  backend now honours a `hatch` primitive's `origin` and new `zoom`, which it used to ignore (no
  shipped primitive set `origin` before); the DXF and PDF exports still ignore both. A `fence`'s
  panel corners are mitred and every style posts one tick on a shared corner, along the
  bisector; a turn sharper than about 139° keeps each run's square end. Where two railed edges of
  a `balcony` meet, each inner rail now stops on the other's line instead of crossing it.
- **`-f txt`:** a non-hinged door's panels no longer carve `·` rows into the text plan; the doorway
  is read from the opening's cover alone, so every door kind prints the same (hinged doors, and
  the ASCII goldens, are unchanged).
- **Handedness lost, so symmetry can grow.** `shoe_cabinet`, `shrub`, `hedge` (its 3:1 run),
  `bbq` and `bicycle` (stood on end) no longer have a handed detail, so a mirrored `place` of one
  draws the same bytes as the unmirrored piece, and `describe --facts symmetry` can report MORE
  symmetry for a plan that uses them. No family became handed: a pinned sweep of 19 × 19
  footprints at three positions (`test/handedness-grid-baseline.ts`) finds no cell where a family
  is handed and `main` was not.
- **Handedness is read tie-robustly.** Whether a symbol has a mirror axis is still decided at the
  0.0001 mm the DXF writes, but each coordinate is first nudged 1e-7 mm off the `x.xxxx5`
  rounding ties. Integer millimetres times a three-decimal fraction land exactly on one, and a
  mark and its mirror partner a few ulps apart could round to opposite sides — so the redrawn
  `kitchen_sink`, `dresser` and `car` read as handed at some sizes and positions (a sink at
  1800 × 555, a car at 555 × 1000), dropping a plan's mirror axis from `describe --facts
  symmetry`. Over the shipped examples and fixtures nothing moves.

## [1.38.0] - 2026-10-02

Robustness work on the numbers, the parser, the geometry predicates and multi-storey
reachability ([ADR 0022](docs/adr/0022-exact-decisions-and-bounded-input.md)). Every moved output
is named below; anything not named is byte-identical over the shipped examples and test
fixtures (`test/byte-identity-baseline.ts`, `test/while-byte-identity-baseline.ts`).

### Fixed — inputs that made `compile()` throw, overflow the stack or run out of memory

Every input below used to break `compile()` and now returns a diagnostic or a result. The
absurd finite magnitudes that remained are closed by the modelling range (see Added below).

- **New `E_NON_FINITE`.** A numeric literal too large to be finite (including past a unit
  suffix and in either half of `WxH`), an arithmetic result that overflows, and a derived
  quantity that overflows from finite dimensions (an element's extent, a room's area, the total
  area) are one catalogued error. A literal or arithmetic result is replaced by 0 so the rest of
  the plan still resolves; a derived quantity is reported at its element. A 400-digit coordinate
  used to throw `RangeError: Invalid array length`; a `NaN` index can no longer reach an array.
- **Nesting is bounded.** Blocks and parenthesised expressions nested more than 256 deep are an
  `E_PARSE` (the too-deep block is skipped), and evaluation and expansion share one stack
  budget, so a deep recursion, or a recursion whose body is itself deeply nested, is
  `E_CALL_DEPTH`/`E_RECURSION` instead of a stack overflow. `min` and `max` no longer spread
  their arguments (200,000 arguments overflowed the stack).
- **New `E_ELEMENT_LIMIT`.** One storey (or the plan, when it has no `level`) may expand at most
  5,000 elements; past that the error is raised once and expansion stops at the statement that
  crossed it.
- **`W_ROOM_OVERLAP` is capped.** The first 200 overlapping room pairs are listed in the same
  order as before, then one warning counts the rest (`…and 235 more room pairs overlap (first
  200 listed)`). A thousand coincident rooms used to produce 499,500 warnings; they now produce
  201.
- **Huge finite coordinates.** A room, wall or opening at a finite coordinate of about 1e20 mm
  or more no longer spins or throws `RangeError: Invalid array length` in the spatial index
  (cell indices from 2^52 are treated as overflow); a 10^12 mm wall with a door no longer
  exhausts memory; a plan huge on one axis and thin on the other gets a bounded nav and
  occupancy grid; symmetry facts are left out, without an error, for a layer whose coordinates
  overflow the working integers; and a very large layer no longer overflows the stack when its
  SVG is written.
- A finite value near the double limit (above about 1e305) prints as a number in a label or the
  SVG, not as `Infinity`: `let v = (377 * -(477 * 1000…0))` (a 1 and 300 zeros) interpolated
  into a label as `"{v}"` drew `-Infinity` and now draws `-1.79829e+305`.
- **New `E_STEP_LIMIT`.** One evaluation-step budget (5,000,000 steps) across the whole
  resolution, every storey, component and import together, stops loops nested in loops, a
  recursion that calls itself twice and a string that doubles. `for i in 0..100000 { for j in
  0..1000 { let x = i } }` was still running after 40 s and is now one `E_STEP_LIMIT` in about a
  second; a string doubled in a `while`, or an array of references to a long string printed with
  `str()`, threw `RangeError: Invalid string length` out of `compile()`, `describe()`, `lint()`
  and every language service, and is now the same error: a string's length is charged before it
  is built. A diagnostic raised in a runaway loop is charged too, so an unknown name in nested
  loops stops at about 16,000 reports instead of 326,000. An array nested 10,000 or 100,000 deep
  (`a = [a, 2]` in a loop) printed with `str()`, interpolated or compared with `==` threw
  `RangeError: Maximum call stack size exceeded`; it is now walked without the JS stack and
  compiles. The report is at the statement that
  crossed the budget (in the imported file, for a component's body) and the plan draws nothing.
  A step is a count, never a time, so the result is deterministic.
- **New `E_DRAWING_LIMIT`.** Before anything is drawn, `compile()` estimates the primitives every
  storey will draw: an upper bound per kind (a room 3, a door 5, a run one or two lines per tread,
  a fixture its own symbol), one per point of each outline, and what `dims auto`, the axes and the
  tables add. Past 300,000 over all storeys the plan is refused at the element that crossed it.
  500 escalators at the tread cap took 0.82 GB of memory and 105 MB of SVG, and are now refused in
  milliseconds; the densest shapes just under the budget hold under 0.2 GB and run under a 512 MB
  heap. A 24-storey tower of 200 flats a floor (about 108,000) compiles. `describe()` and `lint()`
  draw nothing and are not held by it, and neither is `toScene()` called on a resolved IR
  directly: `compile().scene` is the guarded route.
- A `lineWeight` passed through `compile()`'s options (`theme`, or a theme registered in `themes`
  that the plan selects) is held like the source's: past the drawn-pen bound it is one
  `E_OUT_OF_RANGE` at the `plan "…"` header saying the value came from the compile options, where
  1e308 used to be drawn unchecked. A value that is not a finite number is reported without being
  printed.

### Fixed — the parser no longer drops the rest of a file without saying so

- Content after the plan's closing `}` (a stray `}` mid-body, or a second `plan` block) is now an
  `E_PARSE` on the first trailing token, with a note pointing at the `}` that closed the plan in
  `arch compile`'s text output. Before, everything after it was dropped with no diagnostic. An
  imported module with trailing content raises `E_IMPORT_PARSE` at the import.
- `format()` (and so `arch fmt`) therefore refuses such a file and returns it unchanged, where it
  used to rewrite it without the tail.
- Error recovery reads the file's indentation: after a failed statement that starts its line,
  parsing resumes at the next statement keyword at or left of that statement's indentation. A bad
  point inside a wall's `{ … }`, a bad key in a `theme { … }`, a failed `for` header or a stray
  `{` no longer closes the plan and drops everything after it (a wall with one bad point used to
  lose the two rooms after it; both now survive, with one `E_PARSE`). A statement that does not
  start its line, and lines where tabs meet spaces, recover as before.
- Since a block's own `}` no longer ends the file's plan, a fragment with no `plan` header whose
  block fails to parse (the catalogue's one-line `site { … }` and `strip … { … }` examples, run
  bare) can report one or two more `E_PARSE`, ending in `Expected rcurly but found end of
  input`. Inside a plan the same statement now keeps the rest of the plan: a failed
  `strip … { room size }` used to drop the rooms after it and add `W_EMPTY_PLAN`.

### Fixed — exact decisions where the geometry is exact

- **Arc radius.** The `arc … radius` check compares endpoints and radius exactly on the
  0.001 mm lattice (integer arithmetic, not `Math.hypot`, which is not correctly rounded). Exact
  semicircles whose chord `Math.hypot` over-rounds are no longer refused (`(0,0) arc
  (3300,5600) radius 3250` raised `E_ARC_RADIUS` and now compiles), and an exact tie is built
  exactly: centre on the chord midpoint, sweep π, 24
  chords (one accepted tie used to be built ~1e-6 mm off-centre with 25). The `E_ARC_RADIUS`
  message's minimum and its fix are the smallest printed radius that passes, also for
  expression endpoints and on a snapping grid; before, it rounded half the chord to the nearest thousandth and often fell
  short (16 of 40 sampled chords still failed after the fix; none does now).
- **Door swings.** `W_SWING_OBSTRUCTED` decides with an exact separating-axis test instead of
  nine sample points per arc, so a real overlap the sampler missed now warns (two swings sharing
  about 90,000 mm² read as clear). The exact test needed a fix of its own first, hidden until
  now behind the sampler: it read a separating gap between two leaves with parallel facing
  edges as contact; a gap is now clear. The "narrow the door" hint reads the narrowed leaf as an
  independent door, so it can no longer quote a width that clears only because its far jamb
  lands on another door's latch. Single-point contact stays clear and segment contact a clash;
  no shipped example's output changes.
- **Circle rooms.** `W_ROOM_NOT_ENCLOSED` on a wet `room circle` is measured by angle against
  concentric `arc` walls (centre and centreline radius within the lint tolerance) instead of the
  room's 48-gon. A drum fully walled by arcs no longer warns from R ≈ 2294 mm (it reported one
  facet, ~392 mm at R = 3000, as open); a missing arc reports its true length R·θ (~4712 mm for
  a missing quarter at R = 3000). Straight walls never count toward a circle room's enclosure,
  so a wet circle room with no `arc` wall now warns with its whole circumference, and an arc wall
  whose centreline is more than the tolerance off the room's radius does not count.

### Fixed — relational layout names the room that actually failed

- A room placed against a room that could not be placed (an unknown reference, a polygon
  reference, or either inside a component instance) reports the new **`E_LAYOUT_UNPLACED`**
  naming the room it waits on, instead of being placed silently against `(0,0)`.
  `E_LAYOUT_CYCLE` names only the rooms on the cycle; a room that merely leads into one gets
  `E_LAYOUT_UNPLACED`. A room that ends unplaced (failed, waiting on a failure, or on a cycle)
  no longer raises a phantom `W_ROOM_OVERLAP` at its placeholder position: the catalogue's
  `E_LAYOUT_CYCLE` example (`a` right-of `b`, `b` left-of `a`) loses its "Rooms "a" and "b"
  overlap" warning. Layout errors come in declaration order. A plan without an `E_LAYOUT_*` or
  `E_PLACE_POLY` error is unchanged.

### Fixed — a stair is a way up only from a room you can reach

- Vertical reachability is a fixpoint over storeys **and rooms**: a stair, lift or escalator
  carries you on only from a room you can walk to on its own storey. A stair in a door-less
  store no longer makes the floor above reachable: `describe().vertical.reachable_levels` drops
  that storey and lint raises `W_NO_ENTRANCE` there. A stop whose footprint lies in no room keeps
  the storey-level answer. No shipped example moves.
- Intent `reachable` on a multi-storey plan fails when a storey has no exterior door and no live
  shaft (`no way into storey(s): 2 …`); it used to read the lowest storey only, so an upper floor
  with no stair passed. Per-room reachability on an upper storey is still not checked. The check
  runs only when the ground floor has an entrance, so a plan with none keeps its single-storey
  verdict and wording.

### Fixed — `diffPlans` pairs auto-id rooms by label

- Rooms with auto ids (`room_<n>`) pair by a label that is unique on both sides before pairing by
  id, so inserting, deleting or reordering a room no longer reports its neighbours as moved
  (inserting a Hall before Kitchen and Bedroom used to read "Hall … left edge −3000 mm, Kitchen
  … left edge −3000 mm, Added Bedroom"; it is now "Added Hall (9.0 m²)"). An authored `id` stays
  the key. Circulation deltas follow the room pairing. A room that becomes blocked or unmeasured
  (or the reverse) used to vanish from the diff; it is now a trailing `summary` sentence such as
  `Walk to bed: 8000 mm (pinch 740 mm) → blocked (widest way in 0 mm)` or `… → unmeasured
  (no_door_route)`. `CirculationChange` is unchanged.

### Fixed — a doorway's carve no longer stamps its width past furniture or a stair

- A connector's carve seeds come from a walk inward from its threshold to the room's first free
  cell. That walk stepped on through cells the clearance erosion had taken (past a fixture, or
  a stair's whole footprint), and an L-shaped carve from that far seed could stamp the
  doorway's width on a cell nowhere near the doorway, or bore through the wall beside it. The
  walk now stops at the room's first eroded floor cell (a halo reaching through a wall stays
  crossable); a front door's seed is read as before.
- **Behaviour change.** Furniture standing within R + δ of a doorway's face (R the 300 mm body
  radius, δ the distance from the wall face to the centre of the first free grid cell, which
  depends on where the wall falls on the walk grid, 0 < δ ≤ one cell; R + δ is 400 mm for a
  100 mm partition on the 100 mm grid and 388 mm on a plan with 108 mm cells, not a constant)
  now leaves that room `blocked` in
  `describe().circulation`, with its `widestWayInMm`, and drops its routes. A doorway straight
  along a wall already read this way; one near a room corner, or with a threshold point on a
  grid line, used to be measured through a tunnel beside the doorway with the door's width
  stamped over the pinch. Kept on review (owner decision): no one can stand in the doorway, and
  the old reading was the carve artefact. No shipped example has such a doorway.
- Moved: on `hillside-villa` level 2 the Master Suite's walk bottleneck reads 700 mm, the
  passage's own width, where this carve's artefact would have read 640; its
  `W_PATH_TOO_NARROW` is therefore for its route to the Ensuite, not its walk (see the
  shaft-storey entry below). On level 1 two `--overlay circulation` pinch markers move at the
  same clear width. Every SVG is byte-identical.

### Fixed — circulation reads every door, and only doors, at their width

- A threshold carve stamped its door's clear width on the room cell just past it, erasing a
  furniture pinch narrower than the door there, and capping a walk through a door it never
  crossed in one room source order (a room read 640 through an unused 700 mm door, or 700). A
  door's width now lives only on the cells its carve opens, and the room cell beyond keeps its
  own clearance.
- A key route starts on its room's floor, not on the doorway cells a carve opened inside it:
  `bed → bath` read 14000 mm through an 800 mm door with the bath written first, and 740 with
  the bedroom first. A room is reached on its floor, not on those doorway cells: `hillside-villa`'s
  terrace reads 840 mm (was 1140), since its sliding kitchen door opens onto a 700 mm strip behind
  two sun loungers, and `arch lint --profile accessibility-advisory` gains that walk's
  `W_PATH_TOO_NARROW`. SVG, `compile().diagnostics` and default `lint()` are unchanged
  everywhere; `--overlay circulation` moves pinch markers between equal-width cells (ADR 0008).

### Fixed — eval: `proveInfeasible` no longer sums floors

- Several at-least floors on one concept are met by the largest, not their sum; plan-wide floors
  take the maximum; concepts one room can satisfy together (bathroom and wet room) are not
  added; the tightest of several total-area ceilings is the one used and named. A satisfiable
  brief is no longer reported infeasible. The committed eval results are unchanged.

### Fixed — documented tessellation error

- The 48-gon's sagitta is R/467 (19 mm on a 9 m radius) and its area shortfall 0.29 %; the
  comments and `docs/analysis.md` said R/1400 and 0.14 %. A law test derives both from the arc
  step and pins every stated figure. Drawings unchanged.

### Changed — a storey reached only by a shaft has circulation facts

- **Behaviour change.** A storey with no exterior door that a stair, lift or escalator reaches
  is measured by `describe().levels[i].circulation` (previously `null`). Walks start where a
  person steps off, at the head of the flight they arrived by; a run counts as an arrival only if
  the storey is reached by it from elsewhere in the building, so a flight that only leaves the
  storey does not count. `entranceId` is the run's id, and `W_PATH_TOO_NARROW`,
  `W_CIRCUITOUS_PATH` and `arch repair`'s circulation guard now cover that floor.
- Whether there is a landing at the head of the flight is decided on the plan's geometry, not
  on the walk grid: floor just beyond the head that no wall, void, other run or furniture
  covers, where a door or opening opens only its own wall. So a storey on a large plan whose
  grid cell does not divide it no longer reads measured in some `place` frames and
  `unreachable` in others, and a same-id stair drawn along another axis upstairs no longer
  reads its flight length as the landing width.
- Moved: `hillside-villa` level 2, `townhouse` levels 2 and 3, and `two-storey` level 2 gain a
  circulation model in `describe()`, and `hillside-villa` level 2 gains six
  `W_PATH_TOO_NARROW` at 640 mm: the walks to Bedroom 2, Bedroom 3 and the three Ensuites,
  each through a 700 mm door (640 mm clear), and the route from the Master Suite to its Ensuite
  through `d_enm`, also 700 mm. The "Two-storey" example in the language reference now reports
  its upper floor's circulation. Under `accessibility-advisory` (900 mm) the new
  `W_PATH_TOO_NARROW` are six on `hillside-villa`, six on `townhouse` and three on
  `two-storey`. Drawings are unchanged, and `--overlay circulation` still draws nothing on such
  a storey.

### Changed — a doorway's carve no longer depends on carve order

- **Behaviour change.** Every connector's threshold seeds are read from the nav grid as it stood
  before any connector carved, so neither the order a threshold's points are visited in (which
  a turn or mirror reverses) nor the order connectors are declared changes a walk or a
  bottleneck. `hexagon-pavilion`'s two galleries behind the oblique drum portals (g_sw, g_se)
  now walk 8800 mm instead of 9800 (detour 1.68, was 1.87); no other `describe()` fact moves, and
  SVG and `lint()` are byte-identical. The opt-in `--overlay circulation` drawing moves on 14
  files with no measured fact moving outside the hexagon: a pinch marker shifts along its slit at
  the same clear width, or a walk is drawn along a different path of the same length.

### Changed — limits a runaway plan now meets

- **Behaviour change.** A plan that expands past 5,000 elements in one storey stops with
  `E_ELEMENT_LIMIT` where it used to compile, and a `while` whose body creates elements without
  ending reports `E_ELEMENT_LIMIT` instead of `E_WHILE_LIMIT` (an element-free runaway `while`
  still reports `E_WHILE_LIMIT`).
- **Behaviour change.** Recursion is bounded by the shared stack budget rather than the 512-call
  cap alone, which the stack could not actually honour: a value function such as `n + sum(n - 1)`
  is accepted to about 110 calls (`sum(200)` compiled before and is now `E_CALL_DEPTH`), and a
  component recursing through nested blocks to fewer levels. The budget is measured across
  Node, Node workers and Chromium, Firefox and WebKit workers, and is the same on every host.
- **Behaviour change.** An expression or block nested more than 256 deep is an `E_PARSE`.
- **Behaviour change.** A plan whose evaluation passes 5,000,000 steps (`E_STEP_LIMIT`) or whose
  drawing is estimated past 300,000 over all its storeys (`E_DRAWING_LIMIT`) stops with that
  error where it used to run on or exhaust memory. The largest shipped example spends under 5,000
  steps and is estimated at under 5,000; no shipped plan moves.
- **Behaviour change.** A plan-level setting out of range on a multi-storey plan (a theme
  `lineWeight`, an `axes` position, the `site` boundary, the plan `height`) is reported once
  instead of once per storey. A statement expanded on several storeys (a component placed on two
  floors) still reports on each.

### Changed — `spec.llm.md` headroom

- `spec.llm.md` is condensed to restore working headroom under its 30,000-character prompt cap
  (now ~28,840; no language fact removed, token sets compared). The keyword reference's enum
  bullet lists only the value words the page does not otherwise show.

### Changed — internal, output byte-identical

- One point-to-segment distance; lint reachability and `suggestTopology` reuse the access graph
  `describe()` builds. The joinery interner keys cells by integers and `chainLoops` computes
  each edge's key once (backlog 4.1). `arch reroll` finds a run in one linear forward pass
  instead of a cubic shrinking search, with identical suggestions (400 rooms that are not a
  progression: 7.6 s → 0.6 s on one machine). Output is byte-identical over every shipped
  example and fixture.
- `bench/gen.ts` lays generated plans out on a ⌈√n⌉-column grid on an A0 sheet, so `toScene` no
  longer measures label placement on a ~1 km drawing. Bench figures from before the change are
  not comparable, and `bench/baseline.json` is to be regenerated on an idle machine.

### Added

- **A modelling range: every coordinate and length within ±33,554,432 mm (2²⁵ mm, about
  33.5 km).** Checked: each element's bounds and the coordinates and lengths they do not carry
  (an opening's centre and width, a wall's thickness and arc radii, a dimension's offset, a
  room's label anchor), plus `axes` positions, `site` boundary vertices and `grid`; the check
  runs after `place` frames and relational placement. Past it is the new `E_OUT_OF_RANGE`,
  exactly once per element (its other diagnostics are withdrawn), and the element is dropped
  together with any opening in it.
- The settings that scale a drawn length are held by what they draw: a wall's hatch `scale` and a
  theme `lineWeight` are refused only when the pattern tile or the heaviest pen they produce on
  that drawing would pass the range (or overflow); a coarse `scale 10` on a house is fine.
  `north` and hatch `angle` stay within ±2²⁵ degrees, `grid` within the range, and a `paper`
  plan's `scale` denominator small enough that the sheet stays in range. A `lineWeight` passed
  through the API is held too (see Fixed above).
- A `stair`/`escalator` run drawn with more than 1,100 treads (about 308 m) is the new
  `E_RUN_TOO_LONG`.
- This closes the known runaways: a 10¹² mm stair no longer runs `compile` out of memory, and a
  `dim`, furniture, fence, outdoor surface, lot line, `north`, hatch scale or `lineWeight` at
  1e308 no longer prints `Infinity`/`NaN`. `arch fmt` writes every literal so it re-parses to
  the same double, and a `scale` denominator of 1e21 or more is read instead of silently dropped.
- Semver: only input whose drawing leaves the range, a run over 308 m, or a setting outside its
  domain newly errors. No shipped plan moves.
- `verticalReach(levels, grounded, roomReach?)`: an optional third argument makes the fixpoint
  room-aware; without it the result is unchanged. New exported types `StoreyRoomReach` and
  `StoreySeeds`. `RRoom` gains two optional internal fields, `_unplaced` and `_idAuthored`
  (set by the resolver, never rendered or serialised). All additive.
- New catalogued codes `E_NON_FINITE`, `E_ELEMENT_LIMIT`, `E_LAYOUT_UNPLACED`,
  `E_OUT_OF_RANGE`, `E_RUN_TOO_LONG`, `E_STEP_LIMIT` and `E_DRAWING_LIMIT`
  (`arch explain <CODE>`).
- `ElementDef.drawCost?(resolved)`: an optional plugin hook returning an upper bound on the
  drawing primitives an element's `render()` emits, read by the drawing budget (a kind without it
  is estimated at 72). `PlanNode.headerSpan` (the `plan "…"` header's span) is new and optional.
  Both additive.
- `npm run digest:engines` measures cross-engine determinism: the built core runs in Playwright
  Chromium, Firefox and WebKit and each engine's digests are compared with Node's and the pinned
  baseline. The nightly `cross-engine` job runs it as an advisory signal. Measured: all 172
  digests (86 plans × 2 payloads) identical across the three engines and Node.
- Eval: the live report and its delta show a Wilson 95 % interval beside every rate
  (`eval/stats.ts`); the offline `eval/results.md` is unchanged.

## [1.37.1] - 2026-09-30

### Fixed — a double door no longer reads as an obstructed swing

- `W_SWING_OBSTRUCTED` between two doors no longer fires on single-point contact. Two leaves
  hinged on their outer jambs and meeting at a shared closed jamb (a textbook double door)
  touch only at that point and lint clean; so does a row of leaves where one's far jamb is the
  next one's hinge. Any real overlap still warns, down to 1 mm, and so does contact along a
  segment (openings overlapping along the wall with opposite swings, or two leaves hung back to
  back on one post).
- A double door is one assembly: with a swing clearance (`accessibility-advisory`) its two
  leaves, sharing a closed jamb, are clear of each other at any clearance. The clearance still
  applies between independent doors, including two leaves whose jambs are 1 mm apart, and
  single-point contact at exactly `radius + clearance` is clear. The furniture half of the rule
  is unchanged.
- No shipped example's default lint output changes.

### Fixed — `W_SWING_OBSTRUCTED`'s "narrow the door" hint quotes a width that clears

- The quoted width ignored that narrowing a door keeps its position, so the hinge moves, and
  that a `grid` snaps a door's width; it could name the door's own width, or a width that did
  not clear. The hint now quotes the widest narrower width the plan can express whose swing,
  recomputed, is clear of everything (as the hinge-flip fix already was), and is left out when
  there is none.
- It never trades one warning for another: the minimum it measures against is the narrowest
  door the ruleset passes without `W_DOOR_CLEARANCE` or, as a route's pinch,
  `W_PATH_TOO_NARROW` (760 mm by default, 960 mm under `accessibility-advisory`). A clearing
  width under it is reported as "not a fix here".
- The message's numbers now agree: the need is rounded up, the distance available down, and the
  shortfall is their difference.
- Under `--profile accessibility-advisory`, the swing hints of `furnished-flat`,
  `hillside-villa`, `imports` and `materials` quote new widths against a 960 mm minimum (was
  850), `imports` and three others now refusing where they offered, and `hillside-villa`'s two
  `wc` warnings read 801 mm, 49 mm short, for 802 and 48; default lint output is unchanged.

### Changed — `museum-wings.arch`'s main door is a mirror pair of leaves

- The single 1800 mm leaf on the axis is now two 1000 mm leaves (`d_main_w`, `d_main_e`) meeting
  at a shared jamb on the hall's axis, each hinged on its outer jamb. With every door a mirror
  pair, `arch describe --facts symmetry` reports the whole drawing (`full`) as D1 x, not C1.
- `describe()` for that example moves accordingly: six doors, two main entrances, and a
  bottleneck clear width of 1140 mm (each leaf is its own 940 mm door to the analysis, so the
  widest way in is now a wing's 1200 mm exit).

## [1.37.0] - 2026-09-30

### Added — `describe --facts symmetry,syntax`

- **A plan's symmetry group, and its repeats.** Opt-in (`arch describe --facts symmetry`):
  per layer — shell, rooms, and the full drawing — the plan's stabiliser in the rectilinear
  isometry group, with any translational and mirror repeats it has. A plan drawn with no
  intent of symmetry usually has none to report; a wing mirrored about its own centreline,
  or a row of identical units, now says so.
- **Space syntax on the access graph.** Opt-in (`--facts syntax`): depth, mean depth, real
  relative asymmetry (RRA), integration (`1 / RRA`), control and cycle rank, read from the
  same connectivity graph `describe().access` already builds — Hillier & Hanson's
  *The Social Logic of Space* read against the plan's own door graph.
- Default `describe()` output is unchanged; both facts are opt-in and additive.

### Changed — Plan JSON: doors and dimensions inside a reflected `place` now carry `mirror: true`

- **Behaviour change.** `planToJson` (and the Plan JSON schema) now emit `mirror: true` on a door
  or dimension inside a reflecting `place` frame, with the same meaning as furniture's `mirror`:
  the frame's reflection, present only when reflected. Plans without a reflected instance are
  byte-identical; in `examples/` only `clinic` and `terrace-row` gain the key.
- `planJsonToArch` refuses `mirror: true` on a door or dimension with `E_JSON_MIRROR`, as it
  already did for furniture — source has no per-element `mirror`. `clinic` and `terrace-row`
  already refused the round trip on their mirrored fixtures, so no example newly fails; `mirror` on
  a window or cased opening is a shape error. A vertical run's entry edge
  (`_tail`) is not projected: Plan JSON has no stair, escalator or elevator members.

### Changed — `place` now composes: a component can reference the instances it places itself

- `place` now composes associatively: a component can reference the instances it places
  itself (`door … on i.shell`, `furniture … in i.main`, `room … right-of i.main`), and every
  position or category search inside it (door/window/opening hosting, `against wall
  <category>`, `dim faces|clear`, derived `outdoor` rails) sees those instances exactly as
  the plan sees its own.
- **Behaviour change.** A component that places a child can therefore resolve differently
  than before, or raise a diagnostic such as `E_FURN_AGAINST`, where it compiled clean
  before; openings now register on their wall by id rather than by endpoint coordinates. A
  plan with no `place` inside a component body is unaffected, measured byte for byte over
  the shipped examples.

### Changed — circulation measures the same building the same way however it is drawn

- **Behaviour change.** `describe().circulation` (and each storey's `levels[].circulation`) now
  breaks the nav grid's exact ties by rules a turn or a flip preserves, instead of in page
  order, so a plan placed with `rotate`/`mirror` reports exactly the circulation of the unplaced
  plan on a grid-aligned plan — every walk, bottleneck, detour, entrance and key route:
  - an entrance whose doorway lies on a grid line starts the walk on **both** sides of it, and
    a room's detour is taken from the nearer side;
  - a doorway between two rooms is opened on a symmetric set of rows (both sides of a grid
    line, along the host wall's direction), so it can no longer open in one orientation and
    stay shut in another;
  - among equally near cells a room is measured to the one the walk reaches **first**, then by
    a direction-free key — not the first in reading order; a room's measured point sits on the
    same fine lattice as every coordinate, so a curved room's centroid an ulp off a grid corner
    no longer picks the cell by rounding noise;
  - a key route (kitchen → living, bedroom → bath) is measured between the two rooms' whole
    sets of equally good cells, so no reading-order pick inside a room can move it (no shipped
    route changes).
- 24 of the 30 shipped examples report different circulation numbers (27 byte-identity rows
  move in `test/while-byte-identity-baseline.ts`: those 24 examples and three test fixtures,
  `diff-circ-a`, `diff-circ-b` and `zones-wings`; mostly 100–300 mm on a
  walk; a room whose centre furniture covers can move by metres, e.g. `courtyard-house`'s dining
  room 12900 → 11500 mm). Behind the oblique portals of `hexagon-pavilion`'s thick drum two
  galleries read 9200/9300 → 9800 mm: consistent with the new rules, but an oblique doorway is
  still carved as an L-shaped tunnel, so neither value is the opening's own (an open backlog
  item). No default drawing, lint verdict, bottleneck width or other `describe()` field changes;
  the opt-in `--overlay circulation` drawing can move on any plan, whether or not a number
  moved (the drawn cell is the pick inside a tie set, so a pinch marker can shift one cell and a
  same-length walk can be redrawn; `accessible`, `gallery-l`, `parametric` and `relational`
  change their overlay with no `describe()` fact moving).
- **Behaviour change.** A wall thinner than a nav-grid cell now blocks the walk: the grid also
  blocks every cell a wall's centreline passes through, so an 80 mm partition on the 100 mm grid
  can no longer be walked through. A wall of about 142 mm or more is unaffected (no shipped
  example moves).
- **Behaviour change.** `W_CIRCUITOUS_PATH` now names the entrance its ratio is taken from
  (`studio.arch` under `maxDetourRatio: 2`: `The walk from entrance "d_main" to "Bath" is 2.27×
  the straight-line distance from that entrance (over 2×).`), so only the message text changes.
  The ratio is the walk from the room's nearest entrance by walk over the straight line from that
  same entrance, not the least ratio over every entrance.

### Fixed — `--overlay circulation` is drawn on the grid the numbers come from

- The opt-in circulation overlay ignored floor voids while `describe()` and lint honoured them,
  so on a plan with a `void` the drawn walks and pinch markers could disagree with the reported
  numbers. It now passes the same voids. Plans without a `void` are unaffected by this fix, and
  measured on the shipped examples it changes no overlay drawing: `hillside-villa` and
  `two-storey` have voids, but none lies across a measured walk. (Overlays can still move for
  the tie-set reason above.)

### Fixed — `examples/museum-wings.arch`: the east hall door is now the mirror of the west one

- `d_east` hung on the wrong jamb, so the two wings' hall doors were not mirror images. It is
  now `hinge left` (the wing is `mirror x`, so the same word mirrors the jamb). Only that one
  door's leaf and swing arc move in the SVG; this fix on its own changes no `describe()` field
  and no `lint()` result (the circulation numbers of `museum-wings` move under the entry above). The
  single-leaf main door stays, so `describe --facts symmetry` still reports `full` as C1 (shell
  and rooms are D1 x).

### Deprecated — the axonometric view (`--view`, `compile({ view })`) is removed at 2.0

ArchLang is plan-first ([ADR 0021](docs/adr/0021-plan-first-view-deprecated.md)). Nothing
breaks: the view still works and every byte it draws is unchanged, and a plan that never asks
for it renders, `describe()`s and `lint()`s exactly as before (SHA-256 identical across the
shipped examples).

- **`arch compile|preview --view`** prints a one-line deprecation notice on stderr (silenced by
  `--quiet`); stdout, `--json` and the rendered file are untouched, and the manifest, the CLI
  reference and `llms-full.txt` say so. `SKILL.md` no longer teaches the flag.
- **Deprecated API:** `CompileOptions.view`, `toIso`, `VIEW_NAMES`, `isViewName`, `cameraFor`,
  `projectedArea2`, `VIEW_LAYERS`, `VIEW_LAYER_NAMES` and the types `ViewName`, `Camera`,
  `Point3` and `Projected` carry `@deprecated`. All are removed at 2.0, with `while` and
  reassignment.
- **The height datum stays.** `height`, `sill`, `head`, `describe().heights` and the Plan JSON
  height fields are unchanged; a future data export (IFC), not a drawing, is the path to 3D.
- The landing page's axonometric card and the docs navigation link are gone; `/axonometric`
  stays, with a deprecation banner. The four open view findings (backlog V.1 to V.4) are
  won't-fix.

### Changed — `while` and reassignment are soft-deprecated; `validate --strict` now enforces it

- **`W_WHILE_DEPRECATED` and `W_REASSIGN_DEPRECATED`**, forwarded from imported modules, flag
  the one construct in ArchLang's expand-time language that breaks referential transparency:
  a counted `while` loop with a reassignment to make it terminate. `for x in a..b` covers
  every counted loop it is used for.
- **`arch fix` offers a proven `while`→`for` rewrite.** It rewrites only after proving it
  sound for this exact file: the loop actually ran, the twin compiles with no error,
  identical SVG on every page, equal `describe()`, equal diagnostics minus the warning it
  removes, and the loop body kept byte-for-byte. A component site needs `--unsafe`, since the
  proof cannot see every instantiation.
- **Behaviour change: `arch validate --strict` now exits 2** for any plan using `while` or a
  bare reassignment, where it previously passed.
- The human-readable CLI output now prints file-qualified locations for a diagnostic whose
  span points into an imported module, rather than an offset that silently addressed the
  wrong file's bytes.

### Changed — circulation walks each room from its nearest entrance

- **Every room is measured from the entrance nearest it.** A plan with several front doors
  (a terrace of houses on one sheet, a street door and a garden door) used to measure every
  walk from the first entrance in the source, so a room another door serves was reported
  the long way round, or not at all (`unmeasured: other_entrance`). The walk now starts at
  all entrances at once; each room's `walkDistanceMm` is from its nearest one (ties to the
  one written first), its `bottleneckClearWidthMm` is the widest way in from any entrance,
  and its `detourRatio` is measured from its own entrance.
- **`circulation.rooms[].entranceId`** names that entrance. It appears only on a plan with
  more than one entrance, so a single-entrance plan's output is unchanged. The top-level
  `circulation.entranceId` is still there and means the first entrance.
- **`other_entrance` is no longer emitted**: a room any entrance reaches is measured. The
  value stays in the `UnmeasuredReason` type.
- `W_PATH_TOO_NARROW`, `W_CIRCUITOUS_PATH` and `arch compile --overlay circulation` read the
  same per-room values; the overlay draws each walk from its own entrance.
- **Behaviour change.** Circulation numbers change on every multi-entrance example:
  `bungalow`, `garden-house`, `hillside-villa`, `laneway-house`, `library`, `materials`,
  `museum`, `museum-wings`, `parametric`, `terrace-row`, `townhouse` and `transit-hall`
  (`terrace-row`'s other three houses are now measured at all). No drawing and no lint
  diagnostic of a shipped example changes.

### Changed — one answer to "which rooms does this doorway join"

- **A door or opening where three rooms meet now joins the room on each side of its own
  wall.** The edge-touch test alone cannot say which two of the three it connects, and two
  policies used to answer differently: `describe().access`, Plan JSON and circulation
  dropped the connector, while lint reachability and `suggest` joined the first two rooms
  in source order — so `describe()` could call a room unreachable that lint called
  reachable. Every surface now probes one wall thickness off each face of the host wall and
  joins the rooms whose floors it lands in; when a probe lands on a room boundary the
  connector stays `ambiguous` and joins nothing, for everyone. `describe()`, lint's
  `W_ROOM_UNREACHABLE`/`W_BATH_VIA_BEDROOM`, `suggest` and the intent channel's `reachable`
  now agree. No shipped example has such a connector, so none changes.
- **Circulation measures no walk to a room the doors do not reach.** Where no partition is
  drawn (or one is thinner than a grid cell) the navigation grid could walk straight into a
  doorless room, so `describe().circulation` reported a walk to a room `access` and lint
  call unreachable. Such a room is now `unmeasured` with reason `no_door_route`.
  **Behaviour change:** `examples/relational.arch`'s kitchen, bedroom and bath (an open plan
  with no interior walls and a single door) lose their walks and their two key routes.

### Fixed — circulation no longer changes when a plan is moved, or turned with a concave room

- **Moving a whole plan no longer changes circulation numbers.** The navigation grid
  sampled in absolute coordinates, and a curve's vertices round slightly differently 20 m
  from the origin, which could flip an exact tie. It now samples relative to the plan's own
  corner on a fine fixed lattice (1/1024 mm); only a coordinate within one float ulp of a
  lattice half-step could still round differently. Three examples move to the translation-invariant value by one grid
  step: `aquarium` (rotunda detour 1.01 → 1), `hexagon-pavilion` (rotunda walk 5800 → 5700
  mm) and `library` (reading room 25500 → 25400 mm).
- **Turning or mirroring a plan no longer measures a concave room in its other arm.** A
  U- or C-shaped room whose centre falls outside its floor is measured to the middle of its
  widest part, and when two parts are equally wide the choice depended on page order:
  `courtyard-house`'s gallery walk jumped by 7.3 m under a half-turn. It is now measured to
  the nearest of every equally wide candidate, a set the turn cannot change. No shipped
  example's numbers move.

### Fixed — lint fixes inside a turned or mirrored `place` now write in the component's own frame

- **`W_FIXTURE_BACK_TO_ROOM` and `W_DIM_OVERLAP`** used to write their suggested fix in plan
  coordinates even when the statement they were fixing lived inside a rotated or mirrored
  component, so the machine-applicable edit could rotate or mirror the wrong way once
  applied. Both now pull the value back through the instance's own frame before writing it.
- **A statement drawn by several placements of the same component keeps one fix only when
  every placement agrees on it**; when they disagree the diagnostic stays and the fix is
  declined, rather than emitting an edit that is only correct for one of the instances that
  share it. The `W_SWING_OBSTRUCTED` hint and the `W_DIM_INSIDE`/`W_DIM_OVERLAP` messages
  now quote the source values they are talking about.

### Fixed — a placed vertical run, column and mirrored fixture now follow the frame correctly

- **A stair, escalator or lift's arrow and entry edge now follow a turned or mirrored
  `place`'s frame**, and a mirrored stair's break line mirrors with it. Previously each run
  re-derived its up/down arrow from the plan's global footprint by a fixed convention, so a
  turn could point it the wrong way.
- **A column inside a turned or mirrored instance is now placed correctly**; its top-left
  corner used to be carried through the frame as if it were the shape's centre.
- **A mirrored sliding door now takes the correct track.** `examples/terrace-row.arch` is
  redrawn: its mirrored units' rear sliding doors were drawn on the wrong track, and the
  corrected example's goldens move accordingly.
- **A dimension's number is now drawn on the side its offset actually points to.** A
  negative `dim … offset` used to draw its reading inside the measured line instead of
  outside it; this is fixed at the root, not patched per drawing. A zero-offset call-out on
  a mirrored placement now carries its handedness explicitly, rather than relying on a
  signed zero that reflection can lose.
- **Behaviour change: `W_DIM_OVERLAP`'s collision band now follows the side the number is
  drawn on.** A negative-offset `dim` is tested for overlap where its number now sits, so the
  warning's verdict and its suggested bump `offset` can change for negative-offset
  dimensions written at the plan root, not only for those inside a placed instance.

### Fixed — a stair or lift now belongs to the room whose floor holds it, and a door's swing agrees with its own leaf

- **`swing into` on a door hosted by a curved (arc) wall now agrees with the leaf the door
  actually draws.** The two used to be computed from different probes and could disagree at
  the ends of an arc.
- **A stair or lift assigns to the room whose floor actually contains it**, for a polygon or
  circular room, rather than to whichever room's bounding box happens to overlap its
  footprint.

### Fixed — LSP rename and find-references now find every use of a name

- `cursor.ts`'s statement-expression walk used to miss fields it never listed, so renaming
  or finding references to a name silently skipped uses inside a `sill`/`head` clause, an
  attach position (`on w at <expr>`), an arc's radius, a wall or level's `height`, a
  relational `gap`, and a furniture statement's `rotate`/`against`/`inset` clauses, as well
  as a plan-level `height`, `axes` or site boundary. The walk is now exhaustive — checked
  against an independent reflective oracle, not just a fixed field list — so a rename can no
  longer leave a use behind.

### Changed — `diffPlans` rescues a moved room by label only when the label is unique on both sides

- A room moved between two plan revisions used to be "rescued" (matched to its old self, so
  the diff reports a move rather than a delete+add) by label alone, even when two rooms
  shared that label — silently pairing the wrong rooms. **Behaviour change:** the rescue now
  requires the label to be unique among the unmatched rooms on BOTH sides; a plan with
  duplicate labels gets a delete+add instead of a guessed match (`test/diff-laws.test.ts`).

### Fixed — a fix that rebuilds a door, window or opening statement no longer drops its authored `sill`/`head`

- Applying a machine-applicable fix to a door, window or opening statement that also
  specified a `sill` or `head` height used to silently delete that clause when the fix
  rewrote the statement's text. The fix now goes through the same printer `arch fmt` uses,
  so every clause an author wrote survives a fix.

### Fixed — `compile(src, { view: "iso" | "axon" })` no longer throws on a fully-consumed or zero-length wall

- A wall whose openings consumed its entire length, or a host with no length at all, used to
  make the axonometric or isometric view throw instead of rendering. It now draws no solid
  for that wall (its opening blocks still stand), and every remaining face is well-formed
  and painted in a total order.

### Fixed — a plugin element with no frame action inside a `place` now returns a diagnostic instead of crashing

- A third-party element registered without an `ElementDef.transform` used to make
  `compile()` throw a `TypeError` the moment it was used inside a turned or mirrored
  `place`. It now returns the ordinary `E_INSTANCE_NO_TRANSFORM` diagnostic. A plugin that
  replaces a built-in kind without its own `transform` inherits the built-in's; when its
  `resolve` returns a different shape, so the inherited action cannot read it, the element
  gets the same diagnostic instead of a throw.
- **Plan JSON furniture now carries `mirror: true`** when a `place … mirror` frame reflects
  it, alongside the `rotate` it already carried. `planJsonToArch`/`planFromJson` refuse a
  `mirror: true` piece with `E_JSON_MIRROR` rather than silently drawing the unmirrored
  symbol, since ArchLang source has no per-furniture `mirror` word to emit. A plan with no
  reflecting `place` is byte-identical (the key is absent).
- `instanceTransform()` is now exported from the public surface.

### Changed — internals: a shared algebra layer, and a permanent equivariance gate

- `src/algebra/` now states the D4 rectilinear symmetry group, the path-search semirings and
  one label-setting best-path engine exactly once; roughly fifteen independent re-encodings
  of the group action, and several independent graph/grid searches, now share these modules.
  No behaviour change; see [ADR 0020](docs/adr/0020-algebraic-core.md).
- A permanent test oracle now places every shipped example and a fuzz corpus under each of
  the eight rectilinear symmetries and checks every fact transforms correctly; violations are
  tracked as data (`test/equivariance-known.ts`) so a regression here is a specific, named
  failure rather than a vague one.

### Added — `arch reroll`: re-roll a repeated statement run into a proven-equivalent `for` loop

- **`reroll(source, opts?)`** (new public export) detects a run of ≥3 consecutive statements
  in the same statement list — the plan body, a component body, a `for`/`if`/`while` body, a
  `level`, or a `zone` — that share the same kind and structure and differ only in numeric
  literals forming an EXACT arithmetic progression (`vals[0] + j*d === vals[j]`, binary, not
  merely equal once rounded for display), with no explicit `id=` and no `#` comment inside the
  run or trailing its last statement. Each candidate is offered only after a PROOF obligation:
  compile the twin and require byte-identical SVG on every page, `describe()` facts equal
  (diagnostics compared separately, as a `{code,severity,message}` multiset, so a warning on
  the run itself does not fail the proof over a byte span that legitimately shifted), and
  matching lint/compile diagnostic multisets — plus a token-count gate (the lexer's own count)
  so a loop that would be longer than what it replaces is never offered. `opts.world`/
  `opts.plugins` mirror `compile()`'s own, so a plan whose statements come from an `import`ed
  module can still be proven. Never rewrites silently (ADR 0005): `reroll` only proposes.
- **`arch reroll <file> [--write] [--json]`** prints each candidate as `{ span, replacement,
  count, loopVar, tokensBefore, tokensAfter }`; `--write` applies every non-overlapping
  suggestion and re-verifies the COMBINED result's compiled SVG is byte-identical to the
  original (not just "still compiles") before writing — `{ ok, wrote, target, applied,
  skipped }`, the same `wrote`/`target` names `arch fix` uses. No `--dry-run`/`--backup`: every
  suggestion is already proven byte-for-byte before it is offered, so a failed re-verify simply
  writes nothing.
- **`refactorActions(source, range, opts?)`** (new public export) returns a
  `RefactorAction` — `{ title, kind: "refactor.rewrite", edits }`, with no diagnostic — for
  each `reroll` suggestion whose span touches the range. It filters candidates to the range
  BEFORE proving any of them (proving — compiling, describing and linting the twin — is the
  expensive step, and an editor asks on selection changes). The original source's own
  compile/describe/lint is memoized in one slot per source text, so repeat requests on an
  unchanged document recompute nothing; a plan with errors is never memoized, and
  `clearCache()` empties the slot. The API is additive: `codeActions` and `CodeAction` are
  unchanged and still return quick fixes only, each carrying its `diagnostic`.
- **The VS Code extension offers the re-roll as a `refactor.rewrite` code action** (never
  preferred), alongside the quick fixes. It asks for it only when code actions are invoked
  explicitly (Ctrl+. or the refactor menu) or the request names a refactor kind, never on the
  automatic lightbulb request that follows every cursor move.
- **Internals: `src/pipeline.ts`.** `compile()`'s uncached parse→link→resolve→render pipeline
  moved into this one leaf module, verbatim; `compile()`'s memo-cache wrapper and `reroll()`'s
  twin-compile proof both call the SAME function, so the two can never drift apart. No
  behaviour change — see [ADR 0020](docs/adr/0020-algebraic-core.md) §4.

### API — what the entries above add to the public surface

- **New exports:** `reroll`, `RerollOptions`, `RerollSuggestion`; `refactorActions`,
  `RefactorAction`; `DESCRIBE_FACTS` and the `DescribeOptions.facts` option; `instanceTransform`
  and the `D4`/`QuarterTurn` types; the symmetry and syntax fact types (`DescribeFact`,
  `SymmetryFacts`, `SymmetryGroup`, `SymmetryElement`, `LayerSymmetry`, `MirrorAxis`, `Repeat`,
  `TranslationRepeat`, `MirrorRepeat`, `SyntaxFacts`, `SyntaxRoom`); `TransformCtx`.
- **New optional fields:** `ElementDef.transform` (a plugin's frame action) and
  `RoomCirculation.entranceId` (present only on a plan with more than one entrance).
- **Plan JSON:** `furniture[].mirror`, `openings[].mirror` (doors only) and `dims[].mirror`
  (`true` only when a reflecting `place` frame carried the element; absent otherwise).
- **New diagnostic codes:** `E_INSTANCE_NO_TRANSFORM`, `E_JSON_MIRROR`, `W_WHILE_DEPRECATED`,
  `W_REASSIGN_DEPRECATED`.
- **Changed meaning:** `AccessEdge.ambiguous` now means the wall-face probe could not decide
  which rooms the connector joins; it used to mean the connector touched three or more rooms.
- **Retired value:** `other_entrance` stays in the `UnmeasuredReason` union but is never
  emitted.

### Changed — dependencies: zod 4 in the MCP shim, pdfkit 0.20, Vite 8 for the playground

- **The MCP shim moves to zod 4 (#114).** `@modelcontextprotocol/sdk@1.29` accepts
  `^3.25 || ^4.0`, and four `z.record(...)` schemas gained the explicit string key zod 4
  requires. One behaviour gets better: an argument object with an own `constructor` key
  used to crash the SDK's protocol layer with an INTERNAL error (-32603) before the shim ran.
  Now it gets the ordinary -32602 invalid-params result, or runs normally with the stray key
  dropped. The tool JSON Schemas hosts see change shape but not meaning: records gain
  `propertyNames: {type: string}`, integers gain safe-integer bounds, and the tool input
  objects no longer advertise `additionalProperties: false` (unknown keys are still dropped).
  This ships with the next shim release, which needs its usual pack-contents check.
- **pdfkit 0.15 → 0.20 (#89)**, the optional PDF backend. Nothing ArchLang calls changed, and
  0.16/0.18 fix font embedding and text extraction for PDFs with more than 256 distinct
  characters, which helps CJK. pdfkit 0.19 declares Node 20+ while the core supports 18;
  the PDF tests pass on the Node 18 CI leg, so this is a soft risk, not a break.
- **The playground moves to Vite 8 (#115)**, which builds with Rolldown instead of Rollup:
  `build.rollupOptions` became `build.rolldownOptions`, and both pages (the playground and the
  embed) build as before. Vite 8 needs Node `^20.19` or `>=22.12` for playground work; the
  published core and CLI still support Node 18. The docs site is unaffected, since VitePress
  brings its own Vite.

### Fixed — the `aquarium` example counted floor outside its own curved wall

- **Its `cafe` claimed 200 m² where the building holds about 169.** The cafe and the concourse
  were rectangles running into the bowed south-east corner, so part of each lay outside the
  curved wall, and the floor tint was drawn there too. Both are now `room polygon`s whose
  vertices sit on the arc, every 7.5°, snapped inward to the grid. A polygon cannot take an
  `arc` edge, and one inscribed in the curve can only err a fraction under, never over. The
  published figures move: cafe **167.97 m²**, concourse **479.8 m²**, total
  **2028.83 m²** (was 2061.06). The two windows on the curve now report that they light the
  cafe rather than no room. The compiler did not change, and the example is still lint-clean.

### Fixed — `dims auto all` dropped every opening on a stepped facade, silently (#109)

- **A stepped facade lost its whole openings chain, with no diagnostic.** Each facade's chain
  was hung on ONE wall line, probed at the middle of the rooms' bounding box. When a facade's
  two legs straddle that point, the probe finds neither leg, because the nearer one is further
  than a wall thickness away. Every opening on that side, on both legs, was then filtered out.
  Reported with three minimal plans: a door on the protruding leg, the control with no step,
  and the door moved to the other leg. The third also failed, which the "wrong leg" reading of
  the report did not predict and the probe explains. Now an opening joins a side's chain when
  its wall is the outermost wall standing at its position, read from the facade outline. Plans
  whose probe succeeded keep their bytes exactly.
- **The same fallback put chains on the wrong baseline, and two shipped numbers were wrong.**
  A side with no probed line fell back to the room bounding box for its outer face, and that
  face also supplies the neighbouring sides' corner-to-corner span. It now uses the outermost
  wall face on the facade outline. Two examples move, both corrections: `terrace-row`'s stepped
  top facade made its left overall dimension read **9725**, measured from a wall centerline to
  an outer face, where every other overall reads face to face. It now reads **9850**.
  `hexagon-pavilion`'s angled sides made its overall width read **15000**, the centerline
  vertices, with witness lines ending inside the wall. It now reads **15375**, the drawn
  mitred corners. No other example, and no `describe()` output, moves.
- **New `W_OPENING_NOT_DIMENSIONED` lint warning, as the report asked.** Under `dims auto all`,
  an opening on the outside of the building that no chain measures is now reported: one on a
  curved or angled wall, or on a face that is not the outline, such as a courtyard. It reads the
  same facade model the chains are drawn from, so it fires exactly when the drawing leaves an
  opening out. A door joining two rooms is never reported, even on a wall categorised
  `exterior`. A hand-written `dim` with an endpoint on the opening clears it, so a plan that
  follows the hint can pass `--strict`. Across the shipped examples it found three genuine
  gaps: two windows on `aquarium`'s curved facade and the angled entry door of `gallery-l`.
  Both examples now dimension those openings by hand, jamb to jamb, and stay lint-clean. Their
  `describe()` and `lint()` output is byte-identical to before.

### Added — Chinese, Japanese and Korean labels in PDF and PNG, with no setup (#107)

- **CJK labels used to come out as empty boxes, silently.** PDF and PNG draw text with embedded
  fonts so the output never depends on the host, and the bundled Roboto has no Han, kana or Hangul.
  `厨房`, `キッチン` and `주방` therefore rendered as .notdef boxes, with no diagnostic, and
  vanished from PDF text extraction. This was the gap left after the Latin fix below.
- **A new package, `@chanmeng666/archlang-font-cjk`, carries the CJK face.** It is "ArchLang CJK
  Sans", a renamed subset of Noto Sans CJK SC (OFL-1.1; renamed because *Noto* is a Google
  trademark). It covers GB 2312, Big5, JIS X 0208, KS X 1001 and all 11,172 Hangul syllables:
  11 MB, 9 MB gzipped. The core lists it **exactly** in `optionalDependencies`, the same
  mechanism as `pdfkit` and `@resvg/resvg-js`, so `npm i` and `npx` install it by default. Keeping
  it out of the core tarball keeps it out of the browser and playground, and means an SVG-only
  user can skip it with `--omit=optional`.
- **It is loaded only when a label needs it.** Each font's coverage is read from its own `cmap`
  (a small, zero-dependency reader in `src/backends/font.ts` that touches only the table
  directory and the `cmap` bytes), and the text a render will draw is planned before drawing:
  - The PDF backend collects its strings by running its own draw code against a recording stub,
    so the list cannot drift from what it draws. A string Roboto can't cover goes wholly in the
    CJK face, so a mixed "주방 Kitchen" keeps one consistent face.
  - The PNG backend appends the face to resvg's font list, and resvg falls back glyph by glyph.
  - **Every PDF and PNG of a plan without CJK text is byte-identical to before.** A SHA-256
    sweep over all 70 PDF/PNG outputs of the 30 examples, compared against `main`, showed 0
    differences.
- **Nothing is silently lost any more.** What no embedded font can draw still renders, as empty
  boxes, but the CLI (`--json` and stderr) now names it:
  - `W_CJK_FONT_MISSING`, with the install fix, when the package was left out;
  - `W_GLYPH_UNSUPPORTED` for any other script (Thai, Arabic, …).
  `toPdf` and `renderPng` take an `onDiagnostic` option for library callers. Kanji and
  Traditional characters use the Simplified Chinese glyph forms of the face.
- **Reproducible font.** `npm run gen:font-cjk` (`scripts/gen-font-cjk.py`) rebuilds the font
  from a pinned upstream commit. It verifies the SHA-256 of the TTC, the licence and the derived
  character set, pins fonttools, and records the output's SHA-256, which a test holds the
  committed file to. Two runs reproduce the committed file byte for byte. `release.yml`
  publishes the font package before the core and refuses a pin/version mismatch. **The
  package's first version must be published once by hand by the owner** (npm's Trusted
  Publisher setting needs an existing package, and this repo holds no token). See
  CONTRIBUTING.md#releasing.

### Fixed — PDF text used standard-14 Helvetica, dropping every glyph outside Windows-1252

- **`arch compile -f pdf` mangled any label the base-14 face could not encode.** The backend
  never registered a font, so pdfkit fell back to `/BaseFont /Helvetica` with
  `/Encoding /WinAnsiEncoding`: Polish `Łazienka` came out `¡-Væefl`, and Czech, Turkish, Greek
  and Cyrillic labels fared no better — while the same source rendered correctly in SVG and
  PNG. `toPdf` now registers the same bundled Roboto face the PNG backend embeds
  (`doc.registerFont` + `doc.font`), resolved through a new shared `src/backends/font.ts` so
  both Node-only backends read one copy of the asset. The PDF embeds a SUBSET
  (`/Type0` + `/Identity-H` + `/FontFile2` + `/ToUnicode`), so it stays small (≈7 KB, not the
  515 KB face) and byte-reproducible — the whole-file determinism assertion still holds.
  `test/export-pdf.test.ts` gained a Polish round-trip through the `/ToUnicode` CMap, and its
  `pdfStrings` helper now resolves glyph IDs through that CMap instead of reading the hex back
  as character codes.

### Fixed — an intent concept no longer swallows the room a later concept needs (#104)

- **`roomsInclude` passed or failed by array order.** The one-room-one-concept rule (rubric
  §2) was implemented greedily: each `room-exists` claimed EVERY still-unclaimed room that
  matched it, so the first concept ate every room of a shared `room_type`. A `Pantry`
  (`uses storage`) and a `Tech room` (`uses utility`) are both `room_type` Storage; the brief
  `[{"concept":"storage"},{"concept":"utility"}]` failed `utility` with
  `E_INTENT_ROOM_MISSING`, and swapping the two failed `storage` instead. Reported by
  @ZygmuntJakub. The rule stays; only the over-consuming implementation changed.
  `checkPredicates` now assigns rooms up front: a maximum bipartite matching (Kuhn augmenting
  paths, predicate order, each concept's own rooms first, then source order) gives every
  concept its `min` distinct rooms wherever the plan allows, and each spare room then goes to
  the first concept that matches it. When greedy already met every `min` the claims are
  byte-identical to greedy's, so `eval/judge-fixture.json` passes unchanged and
  `JUDGE_VERSION` stays `"2"`; a lone "WC" still cannot clear both `bathroom` and `wc`.
- **An intent file could not name its own schema.** `intentFromJson` rejected `$schema`
  as `/$schema: unknown key`. Optional string `$schema` and `$id` keys are now accepted at
  the top level (and declared in `schemas/intent.schema.json`); they are ignored by the check.

### Fixed — the playground's 27 static example pages had never had a layout pass, and had never loaded a font

- **Header and footer sat flush against the viewport edge.** Both were siblings of
  `main.wrap` with no container of their own, so at a 1422 px viewport `footer.site`
  measured `left: 0, width: 1405px` — its text started at x=0 while the body copy above it
  started at x≈200 — and, being the last box in the document, it had no bottom padding at
  all. Both now use the docs site's band/inner pattern (a full-bleed band carries the
  background and the vertical padding, an inner carries the 1152 px width and the gutters),
  so header, content and footer content begin on the same x at every width — measured at
  320/375/768/1152/1440 px.
- **The pages NAMED three brand faces and DECLARED none of them.** They load no stylesheet
  and carried zero `@font-face`, so for 27 releases every heading and every source listing
  rendered in the system UI stack — with a 200 on every route, a green suite and a green
  `check:drift`. Every `font-variation-settings` rule the house style depends on was a
  no-op. Nothing that reads bytes could see it; only something that renders them can, which
  is why the new gate is a `document.fonts` assertion in
  `playground/e2e/examples-static.spec.ts`. The rules are now harvested from
  `playground/dist/assets/*.css` — vite's own output, so there is one copy of each file and
  `/assets/*` is already `immutable` in `_headers` — unioned across **every** stylesheet,
  because Public Sans (the body face) lives only in the lazily loaded `panels-*.css` and a
  single-file parse would have shipped a display font and no body font. `gen-static.mjs`
  exits 1 if a family `tokens.css` names has no face.
- **The stylesheet retyped the token block, and it had already drifted:** its `--font-mono`
  had lost `"Cascadia Code"` against `tokens.css`, and nothing compared the two. A `var()`
  cannot reach across to `tokens.css`, but it resolves fine against the real block inlined
  into the page's own `<style>` — so the block is now sliced out of `tokens.css` (on the same
  content anchor `test/site-lockstep.test.ts` uses) and every colour is a `var()`. A new
  describe there fails on any colour literal, any retyped font stack, any re-declared token
  and any undeclared `var()`; all six clauses were fault-injected and shown to go red.
  `theme-color` is the one literal left — a meta attribute cannot hold a `var()` — and is
  pinned to `--src-bg` like the CodeMirror squiggle hexes.
- **`pre.source` scrolled sideways on a narrow screen with no way to reach it by keyboard**
  (WCAG 2.1.1). It now carries `tabindex="0"` and a focus ring. Present on production today;
  found by axe's reflow pass. Breadcrumb links were distinguished from the surrounding text
  by hue alone at 1.01:1 (WCAG 1.4.1) and are now underlined. `/examples/` goes from one
  automatically detectable failure to none; the detail page's remaining one is axe's
  forced-colors artifact, which production reports identically with the old CTA.

### Added — the example index is a gallery, and each page is a drawing sheet

- **`/examples/` is a responsive card grid, each card a real miniature of the compiled plan**
  (`/examples/thumbs/<name>.svg`, lazily loaded, 715 KB for all 27). The thumbnail is
  `compile(source, { width: 480 })` — so the compiler writes the pixel box from its own
  viewBox, and a `paper` plan's millimetre sheet size is overridden — with the `A-ANNO*`
  layers dropped by the layer id the renderer itself wrote. At card size the schedules and
  dimension strings are sub-pixel fuzz that reads as a dirty tile; what is left is the poché
  massing, which is legible, and it halves the bytes. Open/close parity is asserted, and a
  row that cannot produce a drawing stops the build rather than publishing a blank tile. The
  `<img>` carries the intrinsic `width`/`height` parsed off that root tag, so a lazy
  thumbnail cannot reflow the grid; it is `alt=""` with exactly one `<a>` per card, because
  the link's visible text already names the plan.
- **The footer is a drawing's title block** — the docs site's device, ported: an ident row
  and a fully ruled cell grid (Project · Drawn by · Licence · Plans · Sheet · Ecosystem),
  with `Sheet` a real per-page value. It uses flex rather than the docs' `auto-fit` grid,
  whose tracks size to the widest row and left the top rule hanging past a five-cell row.
- **The header is a product bar** echoing the editor's own toolbar (mark, `Arch`Lang
  wordmark, `Playground` chip), so arriving from the app does not feel like arriving
  somewhere else. The `h2` rules are the docs site's dimension line, witness ticks included.
  The CTA moves from plum to **REDLINE**, which `docs/agents/sites.md` has always said is the
  single attention accent for CTAs — `--src-surface` on `--redline` is 5.26:1, and the hover
  darkens to `--redline-ink` so contrast rises rather than falls.


### Fixed — the nightly secret scan was red on five false positives, excluded by fingerprint

- **The nightly `secrets` job had been RED since 2026-09-18** with every other nightly job
  green — production smoke, all four Node/OS matrices, E2E against production. All five
  gitleaks findings are rule `generic-api-key` and all five are false. Four are 64-character
  SHA-256 **byte-identity baselines**, which are digests of PUBLIC OUTPUT that anyone can
  recompute from this repository; the fifth is the **IndexNow key**, which is public by
  protocol — IndexNow authenticates a submitter by requiring the key to be fetchable at the
  domain root, and the file is committed under `docs-site/public/` and served on purpose.
- **Excluded the repo's own way: one fingerprint per finding in `.gitleaksignore`.** That
  file and its policy already existed. A fingerprint is `<commit>:<path>:<ruleID>:<line>`,
  pinned to one line of one blob in one commit, so it cannot suppress a future finding — not
  even a real secret on the next line of the same file. Each entry carries the same written
  justification the 2026-09-04 entries do, including why only two rows of each thirty-row
  digest table ever trip: the tables are keyed by example name and the first example is
  `accessible`, which contains "access", one of the rule's key-ish words. No other example
  name does.
- **A `.gitleaks.toml` was tried first and reverted, and the reason is the point.** Scoping
  an exception to a path AND a secret shape looked narrower and was catastrophically wider:
  **gitleaks 8.30.1 silently ignores `matchCondition` on a top-level `[[allowlists]]` block
  and ORs the conditions**, so the entry exempted that shape in every file in the repository.
  Measured — no allowlist, 6 findings (the 5 real plus a planted probe); path+regex+AND,
  **0**, the probe swallowed; the config was a security gate with a repo-wide hole. Found
  only by planting a credential, never by reading. A mechanism whose safe form depends on
  knowing that is a mechanism that will be got wrong again; a fingerprint cannot fail that
  way. `b33c54e` and `9a7fdb3` are left in the log rather than rewritten, because they
  document a real failure mode.
- **`test/opaque-literal-guard.test.ts` is kept, reframed as what it always was: a CONTENT
  guard, not an exclusion.** A fingerprint cannot say whether the line it excludes was
  benign, nor whether the file has since grown something that is not. This asserts the other
  direction — each excluded file holds only what it is supposed to: 64-hex digests and names
  of examples that ship, nothing opaque at all, and exactly one 32-hex string that must equal
  the key published at `docs-site/public/<key>.txt`. That last one catches an IndexNow
  rotation done in only one place, which no fingerprint could and which would otherwise break
  submissions silently. Its file list is derived from `.gitleaksignore`'s fingerprints, so
  excluding a finding in a new file fails there until someone says what that file may hold.
- **Proved non-vacuous with four planted credentials**, each on a throwaway branch scanned
  the way CI scans (full history): a GitHub PAT in a fingerprinted file → RED; a Stripe live
  key in a fingerprinted file → RED; a 64-hex generic key in a file named by no fingerprint →
  RED; a second 64-hex generic key on a different LINE of a fingerprinted file → RED, which
  is the property a path-scoped allowlist could never have. Every planted credential is
  caught, and the content guard independently goes red on three of the four.
- `docs/backlog.md` records the four findings that only a FILESYSTEM-mode scan reports (git
  commit SHAs in prose in `CHANGELOG.md` and `docs/backlog.md`) and why they must not be
  excluded: CI scans git history and never sees them.

### Fixed — three landing-page cards quoted a real number that answered a different question

These are not arithmetic errors and no re-derivation gate would have caught one of them. In each
case the figure is genuinely produced by the compiler; it just is not the figure the sentence
around it claims. **That is the class** — *the number is real but answers a different question than
the sentence asks* — and it has now produced three defects on one page from three different
mechanisms.

- **A-102 quoted a CENTRELINE as a FOOTPRINT.** The card said "a 5.2 × 10.7 m terrace footprint";
  `let W`/`let D` in `townhouse.arch` are wall centrelines and a footprint is the outer face, which
  `describe --json` reports as `bbox_outer` 5500 × 11000. Now 5.5 × 11 m, and the card says which
  convention it is using and that both numbers exist — because every plan with a `wall … thickness`
  has two legitimate "sizes" and nothing in prose says which is meant.
- **A-105 quoted PAGE-1 facts as whole-building facts**, in both halves of one sentence.
  `describe()`'s top-level block is the LOWEST STOREY, so a two-storey plan read at the top level
  loses everything above. `garden-house` has 15 outdoor surfaces across all **nine** kinds
  (the 15th is the L2 `balcony`, which is also the ninth kind) and 11 rooms over 240 m²; the card
  claimed 14 surfaces, eight kinds, 6 rooms and 136.5 m² — every one of those the ground floor
  alone. Fixed, and the card now names where to read the totals from (`levels[]`, not the top
  level), since this is the same trap the playground storey-switcher work exists to close.
- **A-101 dropped a DEFAULT-VALUED enum member from a count** (fixed earlier in `11b69fc`): `hinged`
  is the door kind you never write, so counting `door <kind>` lines gives five of six. The same
  undercount in `examples/hillside-villa.arch`'s header is fixed below.
- **A-107 had the A-102 confusion in a milder form** — "across 22.2 × 9.6 m", the centreline extent
  of the terrace row; now 22.45 × 9.85 m over the outer faces.
- `examples/aquarium.arch`'s corrected figure gains its tilde back: 60 × 40 m is exact on
  centrelines but the outer face is 60.3 × 40.3, and `~60 x 40` is true under both — which is the
  convention `library` (`~50 x 32`) and `museum` (`~100 x 60`) already use.

**The rule behind all of this is now written down**, as an untagged entry in
`docs/agents/gotchas.md`: a quoted dimension must name its convention (the qualified form, or a
tilde on a round figure true either way), settled with `arch describe --json --select
bbox,bbox_outer`. It is deliberately NOT gated — whether a number is the right one for the sentence
around it is not decidable from prose, and a guard that cannot decide would pass everything or
block honest wording.

**A sweep of every quoted dimension on both axes found no others.** Honest because they say which
convention they mean: `townhouse` "outer faces 5500 x 11000" (stated at `:55`), `courtyard-house`
16.3 × 11.8 and `tiny-house` 7.2 × 3.0 (both outer), `gallery-l` "12 × 14 m bounding box" (names it),
`garden-house` "22 × 22 m suburban lot" (the lot, not the building), and the tilde'd round figures
in `library`, `museum` and `transit-hall`. On the multi-storey axis, all four multi-storey examples
appear on the landing page and the other three are correct: A-101 gives `hillside-villa` per storey
("11 rooms and 196.54 m² on the ground floor, nine rooms and 140.76 m² above"), A-102's "4 rooms and
55.64 m² each" holds for all three `townhouse` storeys, and A-108 quotes no counts.

### Fixed — a second self-description drift, on the feature-count axis

- **A prose edit moved a byte-identity digest, which exposed a class worth naming.** The
  `hillside-villa` fix is comment-only, and it turned two byte-identity rows red. Cause,
  proved before anything was re-measured: a `lint()`/`describe()` diagnostic carries a byte
  `span` into the source, so 251 bytes of added prose shifted all three of that plan's
  diagnostics by exactly 251 — every other field unchanged, and **every storey's SVG
  byte-identical**. The two rows were re-measured with that reason recorded in
  `test/byte-identity-baseline.ts`'s header, which now states the two sanctioned causes of a
  moved digest and how to tell them apart (a non-uniform shift, a moved SVG, or a moved
  non-`span` field is a compiler change, not a prose edit). Only examples that lint
  non-clean are affected — `aquarium` and `two-storey` had prose edited in this same branch
  and did not move, because a plan with no diagnostics has no spans to shift.

- **`examples/hillside-villa.arch` claimed five door kinds; it exercises six.** The header
  listed "hinged/sliding/pocket/bifold/barn" and the file writes `door id=d_garage garage` at
  `:119`; `DOOR_KINDS` has six and `describe()` reports six on that plan. Same error and same
  cause as landing-page card A-101 (`11b69fc`): `hinged` is the kind you never write, so
  counting `door <kind>` lines gives five. The new wording names the five that must be
  written, names the default separately, and says why the naive count is wrong.
- The self-description sweep now covers **counts of language features**, not only dimensions
  and areas. Everything else it checked is correct and was left alone: `clinic` six consulting
  rooms placed six times, `bungalow` five site directions and three non-default door kinds,
  `library` eight arcs in the drum, `hillside-villa` ~30 furniture families (30),
  `hexagon-pavilion` six galleries plus a rotunda, `terrace-row` four dwellings,
  `courtyard-house` a three-segment courtyard wall, `furnished-flat` "thirty-eight of the
  eighty-three catalogued kinds" (38 used; `FIXTURE_FAMILIES` has exactly 83 drawn symbol
  families), and `materials`' "all six" materials — five written plus `poche` by omission,
  which that file's own `:23` states.

### Fixed — the v1.35 height datum now has an example, and the law that forbade one is stronger for it

- **`examples/two-storey.arch` authors the vertical datum.** v1.35 shipped `height`/`sill`/`head` and
  `--view iso|axon` as headline features and **no `.arch` file in the repository declared a height**,
  so both committed axonometric renders were drawn on the 3000 mm default and the docs described a
  datum nothing demonstrated. The plan now writes all three tiers: `height 2700` for the building,
  `height 3000` on `level 2` (so `heights.elevation` reports 2700 for the first floor — the storey
  below it, not `level x height`), a `sill 300 head 2400` window in the living room and a
  `sill 1500` bathroom window whose head still defaults to 2100.
- **`examples/two-storey.svg` is byte-identical** — `4933956f…` before and after. A plan is a
  horizontal cut, so heights move no byte of one; the only committed artifacts that moved are
  `docs-site/public/view/two-storey-axon.svg` and the two `two-storey` records in
  `test/__snapshots__/iso-snapshot.test.ts.snap`, which are pictures and are supposed to. Each was
  reviewed rather than blessed: compiling the plan's height-free derivation reproduced the previous
  bytes exactly, in all three cases, with identical element counts.
- **The byte-identity corpus is split rather than weakened** (`test/height-byte-identity.test.ts`,
  `test/iso-byte-identity.test.ts`, new `test/height-free-source.ts`). The old law asserted that
  every shipped example authors no height — right, because the law is vacuous otherwise, and also the
  reason no example could ever demonstrate the feature. It was proving the weaker of two available
  claims. The plans that author nothing keep it, with their v1.34.0 hashes untouched; the plans in
  the new `AUTHORS_HEIGHT` are held to the stronger one: **a plan that DOES author heights draws
  byte-identically to the same plan with its height clauses removed.** Both sides of that are
  computed at test time, so it carries no measured hash — it cannot go stale and cannot be
  re-blessed to green a suite.
- **No baseline row was retired.** `two-storey`'s v1.34.0 rows in both tables are still checked,
  against its mechanically-derived height-free variant, which is behaviourally the text that shipped.
  Nothing was re-measured or re-typed. The derivation is guarded in both directions (it must change
  the source, and the result must scan clean of every vertical spelling), and the guard was verified
  non-vacuous by making the derivation a no-op: six assertions went red across the two laws.
- **`examples/aquarium.arch` described itself as `~60 x 46 m`; its shell is 60 x 40 m** — the ring
  closes at `(60000,40000)` and `describe --json` reports `bbox` 60000x40000. A sweep of every
  example's header comment against `arch describe --json` found this one contradiction and no others;
  in particular `examples/townhouse.arch`'s "5.5 x 11 m" is **correct** — it is the outer-face figure
  the file's own comment states at `:55` and that `describe --json` reports as `bbox_outer`, while
  `let W = 5200` / `let D = 10700` are wall centerlines.
- README permalinks for `two-storey` and `aquarium` regenerated (`scripts/gen-permalink.mjs`), and
  the docs home page's A-108 card no longer claims the plan authors no height.

### Added — one core export, and a storey switcher in the playground preview (no language surface moves)

**Nothing about the language, the drawing or the CLI's bytes changes.** No new keyword, no new flag,
no new diagnostic; every rendered SVG is byte-identical, and `arch describe … --level N --json`
emits exactly the bytes it emitted before — proved by diffing 36 captures (four multi-storey
examples × three levels × plain / `--select` / human) taken before and after the move, which came
back with no differences at all. This is one function lifted out of the CLI into the core, plus
playground chrome built on it.

- **`describeLevel(summary, level)` is now part of the public surface** (`src/describe.ts`, exported
  from `src/index.ts` with `PER_STOREY_OPTIONAL_KEYS`). It is the narrowing that already sat behind
  `arch describe --level N` — a private `narrowToLevel` in `src/cli/commands-analyze.ts` — moved
  VERBATIM so the browser cannot grow a second copy of it. Its own comment says why that mattered:
  a per-storey optional key the selected storey does not have must be **deleted**, not left standing
  from page 1's spread, and forgetting one is silent — the narrowed read reports another floor's
  facts under its own name and says nothing. Pure and deterministic like everything else in the
  module, a DISPLAY filter throughout (`ok` and `diagnostics` stay whole-plan), and an identity when
  the plan declares no such level. `test/describe-level.test.ts` pins all of that, including the
  deletion branch driven off `PER_STOREY_OPTIONAL_KEYS` so a third key added there is covered for
  free; `test/cli-levels.test.ts` now imports the constant from the public surface.
- **The playground has a storey switcher.** `compile().pages` carries one rendered sheet per `level`
  block and the playground threw it away, showing page 1 of a three-storey house with no way to reach
  the other two. The output pane's tab strip now grows one `L<n>` button per storey (named in its
  `title`/`aria-label` — `level 1 "Ground floor"`), announced as pressed toggles in a `role="group"`
  that sits deliberately OUTSIDE the `role="tablist"` — they are not tabs. It is in the strip rather
  than the preview toolbar because every tab's contents follow it: a control you cannot see while
  reading the facts it selects does half its job. Pressing one re-renders against **that page's** SVG
  and Scene — including the circulation overlay, which picks the same storey out of its own compile
  rather than drawing page 1's routes over another floor.
- **The facts strip, Describe and Lint follow the storey on screen**, through the new
  `describeLevel()` — so the playground and `arch describe --level` cannot disagree about what one
  floor's facts are. The verdicts do not follow: `lint()` runs over the whole plan, the status dot
  and its warning count come from the unfiltered diagnostics, and the Lint tab says out loud that it
  is showing one level, because a filtered panel that went quiet and a sound building look identical
  otherwise. The panel's **clean tick is a claim about the building** — "every room is reachable,
  bedrooms have windows, the building has an entrance" — so it is printed only when nothing is
  hidden; with warnings on another storey the panel says "Nothing to report on this storey" and
  makes no claim about the rest.
- **An export is named for the page it contains** — `floorplan.L3.svg`, which is what
  `arch compile -o floorplan.svg` writes for that storey. The rule has two implementations (the
  CLI's `levelTarget` is Node-only), so `test/level-filename-lockstep.test.ts` drives both over the
  same awkward inputs — a dot in a directory name, no extension, level 0, a basement — and asserts
  they agree character for character.
- **A single-storey plan is untouched by all of it.** `compile()` emits no `pages` key for one, the
  control is hidden entirely, no narrowing runs, and every download keeps its exact name.
  `playground/e2e/levels.spec.ts` asserts the absence as well as the presence, and
  `playground/test/levels.test.ts` covers the selection arithmetic in Node — including the storey
  that stops existing when a three-level plan is edited down to two.
- **Fixed a false claim on the static example pages.** Every multi-storey page told its reader that
  "the figures below count every storey". They never did — `describe()`'s top-level totals are the
  LOWEST storey alone, and they were above, not below. The sentence now names the storey it is
  actually measuring (*"Level 1 (Ground floor) compiles to …"*) and the page prints **per-storey
  figures** for the rest, straight out of `describe().levels[]`.

### Changed — the docs home page's feature gallery is nine sheets, and the drawings are legible (site chrome only)

No language surface moves. `compile()`, `describe()` and `lint()` are byte-unmoved, and **no rendered
SVG changed**: `npm run check:drift` is green with `examples/*.svg` and both committed axonometric
renders untouched.

The landing page's gallery was six cards in two rows of three, each drawing boxed at **150 px tall**.
A 50 × 32 m library in a 150 px box is a grey smudge, and three of the six cards were not about the
language at all — two restated project principles (deterministic, zero-dependency), one
("reads its own plans") duplicated the `describe()`/`lint()` band immediately below it, and another
re-showed `laneway-house`, which is already the hero typing itself at the top of the same page.

It is now **nine sheets, A-101 — A-109**, one capability each, across five bands — two full-width
sheets, then a row of three and two rows of two — with art boxes of 400 / 230 / 300 px. The principles
moved into the bodies of the cards that actually demonstrate them. Every figure on a card is
`arch describe --json` on the file it draws.

- **A-101 Showpiece** `hillside-villa` · **A-102 Levels** `townhouse` · **A-103 The sheet** `library` ·
  **A-104 Geometry** `hexagon-pavilion` · **A-105 Site** `garden-house` · **A-106 Fixtures**
  `furnished-flat` · **A-107 Composition** `terrace-row` · **A-108 Axonometric** `two-storey` ·
  **A-109 Materials** `materials`.
- **A-102 shows three drawings, because that is what the language produces — and it takes a full-width
  band to do it.** Three A3-*portrait* sheets across a 3-column card cap at ~100 px each, narrower than
  the 150 px box this release replaces, and the card's claim is precisely that a reader can see one
  storey differing from another. The trio is **width-bound, not height-bound**, so a taller box buys
  nothing; only more horizontal room does. Full-width takes each storey to **262 × 371 px — 6.9× the
  drawn area**. On a phone the three stack instead of shrinking to ~93 px each, capped so one sheet
  cannot turn into four screens of scrolling. `sync-docs.mjs` now also
  writes each **storey** of a multi-storey example — `docs-site/public/examples/<name>.L<n>.svg`, nine
  new files across four examples — so the "one storey is one drawing" card can picture `townhouse.L1`,
  `.L2` and `.L3` rather than the ground floor three times. The name is the CLI's own: `levelTarget()`
  in `src/cli/io.ts`, the function `arch compile` uses to name the files it writes. sync-docs is a
  plain `.mjs` script and cannot import the TypeScript CLI, so it restates the law in one arrow — and
  `test/docs-level-svgs.test.ts` extracts that arrow, evaluates it and compares it with `levelTarget()`
  across levels 1/2/3/10/0/−1/−2, while `docs-site/e2e/routes.spec.ts` derives the routes it fetches
  from `levelTarget()` itself. `pages` is absent on a single-storey plan, so a multi-storey example
  added later picks all of this up for free.
- **A-108 says what it is showing.** Its art is the committed `--view axon` render, but its control
  strip opens the **plan**; the card says so and gives the command (`arch compile two-storey.arch
  --view axon`) rather than letting a reader assume the playground will draw a picture.
- **The gallery's guards grew with it.** `docs-site/e2e/homepage-links.spec.ts` now expects twelve
  per-plan playground links (hero CTA + hero sheet + nine cards + the facts band), holds every drawing
  on a card to a route derived from that card's own source file — `/examples/<stem>.svg`,
  `/examples/<stem>.L<n>.svg` or `/view/<stem>-axon.svg`, so a multi-drawing card still cannot picture
  one plan and open another — and asserts every image on the page actually **loads**
  (`naturalWidth > 0` after scrolling it in, because the art is `loading="lazy"`). `routes.spec.ts`
  fetches each new storey route and checks a plan's three storeys are three **different** drawings,
  not one page written under three names.

### Fixed — the outline stops where the article stops, and the hero draws in a second (site chrome only)

No language surface moves: `compile()`, `describe()` and `lint()` are byte-unmoved, no rendered SVG
shifts a byte, and `examples/laneway-house.arch` is untouched on disk. Both faults were in the docs
site's chrome, and both were invisible to every gate the repo had — `docs:build` proves the site
compiles, `typecheck:all` proves it types, and neither can see where a box lands at one scroll
position or how long a pane stays empty.

- **The "On this page" outline painted over the title-block footer.** VitePress ships the aside as
  `position: fixed` with `height: 100vh`, so its containing block is the viewport and it has no bottom
  bound at any scroll offset. Their own `VPFooter` survives that because it carries
  `position: relative; z-index: 10` and an opaque background — ours, injected through the
  `layout-bottom` slot and therefore OUTSIDE the `.VPDoc` flex row, carried neither. At the foot of
  `/reference` at 1280px, five outline links and the 32px curtain were painting on top of PROJECT /
  DRAWN BY / LICENSE. `doc-pages.css` §8 now re-bounds the aside with `position: sticky` against
  `.aside` (already `position: relative`, and a flex item stretched to the doc column's full height),
  with the nav clearance moved from the inner `padding-top` onto the sticky `top` so the stuck and
  unstuck states render identically. The internal scroll for a taller-than-the-viewport outline
  survives on a `max-height`; the stock `.aside-curtain` — a preceding SIBLING of the scroll box, so
  nothing can anchor it to what it is meant to soften — is replaced by a mask on the box itself. §12
  gives `.tblock` the `position: relative; z-index: 10` guard VitePress's footer always had.
  Measured: aside bottom 900px against a title block starting at 522px, five links over it → aside
  bottom 522px, zero `elementFromPoint` hits over the title block at 1280 / 1440 / 1920 on three
  pages.
- **The hero's sheet was blank for the first 5.3 seconds.** `CompileSeam.vue` types the hero example
  and only paints when a completed line compiles clean, and `examples/laneway-house.arch` opens with
  a 7-line, 458-character prose header — so the right-hand pane, which a visitor reads as a broken
  panel, stayed empty until the first compilable prefix. The hero now types the source with that
  leading comment block stripped (`stripHeaderComments`); the file on disk keeps its header, which is
  what the `#z=` permalink, the gallery, the README hero and
  `docs-site/e2e/homepage-links.spec.ts`'s byte comparison all still read. The INLINE comments stay —
  they are half of what the hero demonstrates, and by the time they type there is a drawing to read
  them against. The typing cadence also goes 90 → 140 chars/s: the metric a visitor actually waits on
  is not the first SVG (an 880-byte title block with no geometry) but the first drawn WALL, which the
  compiler does not produce until char 233. That is arithmetic on `SPEED`, so it was the only lever
  left once the header was gone — and the cadence is not a legibility budget, because the typed text
  persists and the reader's time with it is bounded by how long they stay, not by how fast it
  arrives. Measured warm, same harness throughout: **first wall 8777 ms → 2152 ms from navigation**
  (7700 ms → 1682 ms from the animation's own rewind), first ink 6462 ms → 652 ms, and the whole run
  28.4 s → 18.2 s, which matters because a visitor who leaves at 20 s never saw the plan finish. SSR
  and `prefers-reduced-motion: reduce` still render the final drawing statically.

Guarded by `test/docs-hero-source.test.ts` (the strip's edge cases, and that stripping is a no-op for
`compile()` and `describe()`) and `docs-site/e2e/page-chrome.spec.ts` (paint-level: nothing from the
aside is ever the topmost element over the title block).

### Fixed — the Examples page quotes the compiler again, and the nav fits the viewport (docs + site chrome only)

No language surface moves: `compile()`, `describe()` and `lint()` are byte-unmoved, no `.arch` file is
touched and no rendered SVG shifts a byte. Both faults are ones the repo's existing gates are
structurally unable to see.

- **`/examples` had drifted from the plans it describes, in ten places.** The page's own preamble
  promises *"Every figure quoted below comes from `arch describe --json` on the file itself, so the
  prose and the drawing cannot disagree"*, and that promise was false. Every figure on the page —
  ~27 sections' worth of room counts, areas, doors, windows, sheet sizes, scales, zone subtotals,
  warning counts and feature counts — was re-derived from the compiler and the wrong ones corrected:
  the furniture flagship claimed **twenty-six of thirty-two** catalogued furniture kinds against a
  catalogue of **83** (it places 39 pieces across 38 families) and claimed `arch validate --strict`
  was clean when the file's own header names one deliberate `W_PATH_TOO_NARROW`; the garden house
  counted **twelve** outdoor surfaces over **eight of nine** kinds where the file draws **fifteen**
  over **all nine**, and claimed **two** lint warnings where one has since been fixed away; the
  two-bedroom flat under-reported its own doors and windows by two each; the hillside villa listed
  five door kinds where it exercises all **six** (`garage` is the one it forgot — the same slip as
  the A-101 fix two commits earlier) and said its ensuite component is placed twice when it is
  placed three times; `two-storey` and `gallery-l` were quoted at a `scale` neither file writes (both
  declare only `paper`, and the sheet auto-fits); and the transit hall credited a `for` loop with
  nine gate openings where it punches eight.
- **The docs nav did not fit the viewport below 1152px, and half of that was invisible to the obvious
  measurement.** VitePress reveals the whole desktop nav row the instant the hamburger is dismissed,
  at `min-width: 768px`, and ours carries eight destinations — **684px of menu** beside a 105px title.
  The fault had two faces. Below 960 `.VPNav` is `position: relative`, so the overflowing row grew the
  document and every page scrolled sideways: **272px at 768, 240 at 800, 140 at 900**, on `/` and on
  every doc page alike. At 960 VitePress makes `.VPNav` `position: fixed` — and **a fixed element's
  overflow never grows the document**. The row did not start fitting there; it started being *clipped*
  at the viewport edge, silently, while `scrollWidth - clientWidth` read **0**. Measured by the metric
  that can see it — the last nav item's right edge against `clientWidth` — "Ecosystem" overhung by
  **+179 at 960, +139 at 1000, +115 at 1024 and +39 at 1100** on a doc page, so at ordinary laptop and
  tablet-landscape widths the last entry was severed and its dropdown, anchored `right: 0` to a button
  half off-screen, opened where it could not be read. The reveal now waits for **1152px**, the width
  at which the row clears both faces on the tight layout (a doc page, whose `.content` reserves a
  272px padding-left for the sidebar column); at exactly 1152 the last item clears by 13px there and
  64px on `/`. Below 1152 the hamburger persists and its drawer carries all 21 destinations plus the
  social links — measured 22 focusable controls over 17 distinct hrefs at 375 and at 1024 — so nothing
  becomes unreachable at any width, and no hex, token or surface changes. Rejected and recorded in the
  CSS: shrinking the row (the whole non-IA budget is 154px against a 211px deficit, and it degrades
  the bar at 1440 where nothing is wrong) and cutting the top level from seven items to five — which
  *would* reach, and is the structurally better answer, but demoting Showcase is a content-strategy
  call rather than something a CSS fix should settle on its own schedule. It is costed in
  `docs/backlog.md` § N.1.

Guarded by `test/docs-examples-figures.test.ts`, which links each `###` section to the example its own
`<ArchLive>` widget names and checks three kinds of claim against the tools: headline figures against
`describe()`, an inline-code `scale`/`paper` against the file's own source syntax, and
`lint`/`validate` claims against `lint()` and `compile().diagnostics + lint()`. The second and third
exist because of what the audit found: **only six of the eleven drifts were wrong numbers.** The rest
were right values presented as the wrong KIND of fact — an auto-fitted scale quoted as if the source
wrote it — or stale claims about tool output. A counts-only gate would have caught two of the eleven.
The nav is guarded by a third block in `docs-site/e2e/page-chrome.spec.ts` that asserts **both**
metrics at ten widths on two routes, because `scrollWidth` alone reads 0 across the entire clipped
band. Every one of them was proved non-vacuous by breaking what it guards and watching it go red.

### Docs — the SEO/GEO surface, its dashboards and the Safe Browsing incident (documentation only)

`docs/seo.md` gains the dashboards (two Search Console Domain properties, the same two in Bing, the
three sitemaps and their 34 / 29 / 18 URL counts, and the fact that Bing's Search Console import
never carries a sitemap across), the 2026-09-14 Safe Browsing "Deceptive pages" incident with the
audit that found nothing, the review requested on 2026-09-15 and what to do if it recurs, the
off-site position (five awesome-list pull requests open, Wikidata on hold for want of an independent
source) and the frozen 25-prompt panel's first baseline. `docs/hosting-and-domains.md` records what
Cloudflare's AI Crawl Control actually looks like — a 32-row per-crawler table with no Search / Agent
/ Training category switches, nothing blocked, Managed robots.txt off — and the two write classes an
agent is refused there. `docs/testing.md` picks up PR #99's guards: `smoke.mjs`'s `noHeader()`
framing assertion and the shared-notice unit and E2E specs. `AGENTS.md` gains one status row and the
`_headers` request-path law.

### Changed — a shared plan is somebody else's writing, and the playground now says so (site chrome only)

No language surface moves: `compile()`, `describe()` and `lint()` are byte-unmoved, and so is every
rendered SVG. What changes is how the playground presents a plan that arrived from **outside**.

Google Safe Browsing classified the docs apex as *"Deceptive pages"* with no sample URL, and the only
mechanism on either of our hosts that can produce a deceptive page is this: a `#z=` permalink carries
a whole plan in the URL fragment, we compile it in the visitor's browser, and a room `label` is
author text. A plan whose rooms are called `Session expired — sign in` is lint-clean and always will
be — the language cannot police the words, and should not try. Two mitigations, both cheap, neither
touching the compile path.

- **The playground shell refuses to be framed; `/embed.html` deliberately still allows it.** The
  root page now serves `X-Frame-Options: SAMEORIGIN` and `Content-Security-Policy: frame-ancestors
  'self'` from `playground/public/_headers`. What makes a drawing into a working deception is the
  full editor chrome inside someone else's page, under someone else's address bar; a chrome-less
  embed in a blog post is the thing that is *supposed* to be framed, so it carries neither header and
  the README's `<iframe src=".../embed.html#z=…">` contract is untouched. The rule is written at
  **both `/` and `/index.html`**: `_headers` matches the REQUEST path, not the file the asset layer
  resolves to — measured on a local `wrangler dev` with two probe rules carrying different values,
  where `/` came back with only the `/` rule's header, so the `/  /index.html  200` rewrite in
  `_redirects` carries nothing across.
- **A shared plan is attributed on the page.** When a load decodes a `#z=` payload that is *not*
  byte-equal to one of the bundled examples, a dismissible `role="status"` strip appears above the
  drawing: *"This plan was compiled from a shared link. Its text and labels were written by whoever
  shared it, not by ArchLang."* The embed page — the exact third-party surface — carries a one-line
  variant, *shortened* rather than truncated: an `ellipsis` cut it at "not by ArchLan…" in a 720 px
  iframe and left only the opening clause at 380 px, which is the half that does no work. Silent for
  a stock-example permalink and for a hash-less visit — a
  notice on content we wrote ourselves is how a notice becomes furniture. The dismissal is
  deliberately **not** persisted: the next shared link is a different stranger's text.
- Gates: `scripts/smoke.mjs` gains a `noHeader()` assertion and asserts the asymmetry in both
  directions — `X-Frame-Options` + the CSP present on `/` and on `/index.html`, and **absent** on
  `/embed.html`. That negative check is the contract; it was proved non-vacuous by widening the rule
  to `/*` against a local `wrangler dev`, which failed it. `playground/test/shared-notice.test.ts`
  pins the predicate (byte equality, not resemblance; an empty shared document still counts) and the
  sentence; `playground/e2e/shared-notice.spec.ts` drives both pages in Chromium — a stranger's plan
  is attributed, a real `examples/one-room.arch` permalink is not, dismissal survives no reload, and
  no console errors.

### Changed — README and npm description lead with the approved one-liner (docs only)

No code, no language surface. The repository README's display line and the package `description`
both opened with *"like Typst/LaTeX, but for architecture"* — an analogy the positioning work keeps
in **body copy** and out of every tagline, title and structured description (the same rule
`test/docs-page-meta.test.ts` already enforces for the docs site's per-page metadata). Both now lead
with the approved wording — *floor plans as code, compiled to SVG, DXF and PDF* — followed by the
25-word boilerplate. The comparison is not deleted: it moves one section down, into the
Introduction, where it explains rather than announces. The npm package page only picks this up on
the next `v*` release, because npm freezes both fields at pack time.

### Changed — the playground says what it is before its JavaScript runs (site chrome only)

No language surface moves here: this is the playground's served HTML, plus the crawler policy
around it. The playground is a Vite SPA, and no AI crawler executes JavaScript — so what every
search and answer engine has been reading at `playground.archlang.uk` is a `<body>` containing a
header, five empty mount points and no `<h1>` at all. The `#z=` permalink fragment never reaches
a server either, so the roughly fifty plan links the README and the docs emit all collapse onto
that one contentless URL.

- **A small visible intro band** sits between the header and the panes: one line of `<h1>`
  (`ArchLang Playground — write floor plans, compile them in your browser`), a three-sentence
  lede, and a row of links to the guide, the language reference, the one-page spec, the coming
  static example pages, npm and GitHub. It is folded, not hidden — a `<details open>` whose
  summary is the `<h1>`, so the heading is always on screen and only the lede and links can be
  put away. There is no `display: none` anywhere in it and nothing is painted by script; the
  bytes are in `index.html`. Tokens only, source-world colours, no new hex (ADR 0014).
- **A `<noscript>` paragraph** points a JavaScript-less reader at the reference, the static
  example pages and the npm package, instead of at a blank editor.
- **Head completion**: `rel=canonical`, `og:url`, `og:site_name`, `og:image:width/height/alt`,
  `twitter:title`/`twitter:description`/`twitter:image:alt`, and a JSON-LD `@graph`
  (`SoftwareApplication` + `WebSite`, the latter `isPartOf` the docs site's `WebSite`).
- **`/embed.html` is now `noindex, follow`** — a `<meta name="robots">` and, for the crawler that
  never parses the markup, an `X-Robots-Tag` in `public/_headers`. It is deliberately NOT
  disallowed in `robots.txt`: a `Disallow` stops the fetch, and a header nobody fetches de-indexes
  nothing. `_redirects` is untouched, so `/embed.html` stays the literal 200 third-party iframes
  depend on.
- **`robots.txt` now names the search, answer and training crawlers explicitly and allows every
  one of them**, and carries a `Sitemap:` line. The GitHub links in the header nav were pointing
  at the lowercase `chanmeng666` owner; they now match the real one, `ChanMeng666`.
- Gates: `scripts/smoke.mjs` gains a `header()` assertion (the first one in the file that reads a
  response header rather than a body — an `X-Robots-Tag` is invisible to a body check and comes
  from a `_headers` file nothing else executes) and checks `<h1`, the lede, `robots.txt` and the
  embed header. `playground/e2e/boot.spec.ts` gains a `@prod` case that navigates with
  `waitUntil: "commit"` and asserts exactly one visible `<h1>` and the lede — before hydration,
  which is the only reading that proves anything about a crawler.

### Added — the docs site says which page it is (site chrome only; no language surface)

Every one of the docs site's 34 routes shipped the same `<title>`, the same meta description
and the same social card, with no canonical URL, no structured data and no `Sitemap:` line in
`robots.txt`. To a crawler — and to an answer engine, none of which executes JavaScript — the
reference, the error catalog and the home page were indistinguishable.

- **`PAGE_META` in `docs-site/.vitepress/config.ts`** — one row per route carrying a `<title>`
  fragment and a meta description, rendered through a new `titleTemplate: ":title — ArchLang"`
  (the home page opts out; its title is fixed wording). `transformPageData` applies them,
  frontmatter always winning; `transformHead` emits the canonical URL, `og:url`/`og:site_name`,
  per-page `og:*`/`twitter:*`, `rel=alternate` links to the raw `/<page>.md` copy and to
  `/llms.txt`, and JSON-LD — `WebSite` + `SoftwareApplication` + `SoftwareSourceCode` on `/`,
  `TechArticle` + `BreadcrumbList` elsewhere. The four static `og:title`/`og:description`/
  `twitter:*` entries are **gone from `head:`**, since a static value there describes all 34
  routes identically. The lookup falls back to the site defaults rather than throwing: a
  `transformHead` exception fails `docs:build` with no page context, and the 404 reaches it.
- **Sitemap dates that are not invented.** `sync-docs.mjs` now writes
  `.vitepress/lastmod.json` — each generated page's CANONICAL source's last commit date, read
  from `git log` — and `sitemap.transformItems` stamps it. The nine synced pages and all 19 ADR
  copies are untracked build output, so VitePress could not date them from git and shipped them
  with no `<lastmod>` at all. A page git cannot date is omitted rather than stamped with the
  build time.
- **`docs-site/public/robots.txt` states the policy instead of implying it**: every search,
  answer and training crawler allowed by name, and the `Sitemap:` line.
- **The home `<h1>` gains a second line** — "A declarative language for floor plans." inside the
  same element. "Designs that compile." stays verbatim (it is the brand identity line) but on
  its own it names no category.
- **Gated** by a new `test/docs-page-meta.test.ts` (two-way route coverage against
  `docs-site/*.md` + sync-docs' `PAGES` + `docs/adr/*.md`, 80–170-character sentence-shaped
  descriptions, killed-claim and hype-word regexes, and the head wiring itself), a new `@prod`
  `head metadata` describe in `docs-site/e2e/routes.spec.ts`, and two more routes in
  `scripts/smoke.mjs`.

### Added — a URL per plan a crawler can read (site chrome only)

The playground intro band two sections above gave that site a heading; this gives every example
plan a page. Still no language surface: the compiler is unchanged and these are build outputs,
not source. A `#z=` fragment never reaches a server, so a shared plan has never been indexable
at all — the drawing, the source and the numbers existed only after JavaScript ran, which no
answer engine does.

- **27 static pages at `/examples/<name>.html`**, plus an index at `/examples/` and the site's
  first `sitemap.xml` (29 urls). Each page is self-contained — its own inline `<style>`, no
  script, no app bundle — and carries an `<h1>`, the plan's blurb, one statistics sentence built
  from `describe()` (rooms, floor area, windows, and "every room is reachable from the entrance"
  **only when `describe()` says so** — two shipped examples have no entrance at all), the
  compiled SVG inlined with `role="img"` and the compiler's own caption as its `aria-label`, the
  `.arch` source in a `<pre>`, a permalink into the editor, a canonical URL, OG/Twitter tags and
  JSON-LD (`SoftwareSourceCode` + `BreadcrumbList`).
- **New `playground/scripts/gen-static.mjs`** (zero-dep) writes them after `vite build`, so
  `playground/package.json`'s one-line `build` change is all that puts them in every deploy. It
  imports the BUILT core for `compile`/`describe` and hard-exits 1 when `dist/` is missing or any
  plan fails, collecting every failure first — a page with prose and no drawing is worse than no
  page. It reuses `encodePlanHash` from `scripts/gen-permalink.mjs` rather than adding a fourth
  implementation of the share codec.
- **`playground/src/examples.ts` is now a literal `EXAMPLE_ROWS` table** (basename, menu label,
  group, blurb) with `EXAMPLE_GROUPS` / `EXAMPLES` / `DEFAULT_EXAMPLE` derived from it, so the
  menu, the pages and the sitemap cannot disagree. The new two-way gate
  `test/playground-examples-rows.test.ts` immediately found what a one-way one could not:
  **`garden-house`, the v1.31 outdoor flagship, had no row** — it has shipped to npm, the docs
  site and the README since v1.31 while being invisible in the playground, because this file was
  last edited before the example existed. It is now the 27th preset ("Garden House (site plan)",
  appended to *Homes*); every other label and its order are byte-identical.
- Also here: the two `archcanvas.chanmeng.org` links in the header nav now point at
  `archcanvas.uk` (the old host 301s there), and `public/_redirects` gains a status-200 rewrite
  for `/examples/` — the same mechanism the site root already uses, because `html_handling:
  "none"` makes a directory URL not a file.
- Gates: the new row test (both directions, blurb length band, killed-claim regexes, and the
  generator's own shape); `scripts/smoke.mjs` checks `/examples/one-room.html` for a heading and
  an inlined `<svg>`, `/examples/` for a heading, and `/sitemap.xml` for the example URL; new
  `playground/e2e/examples-static.spec.ts` (`@prod`, read-only) asserts the page is complete
  before any script runs, with no console error and no 4xx — the case that would catch a
  `./assets/` reference resolving one directory down.

### Added — a deploy tells the search engines it happened (deploy infrastructure only)

No language surface, no site bytes: this is one step at the end of `deploy.yml`. Until now a
deployed page waited for a crawler to come back on its own schedule — days, for a site nobody links
to often. IndexNow replaces that wait with a push, and it is the only part of this repo's search
surface that a deploy can perform for itself (Search Console and Bing Webmaster are dashboards a
human signs into).

- **`scripts/indexnow.mjs`** (zero-dep, plain Node, the same `--site docs|playground --base <url>`
  shape `scripts/smoke.mjs` takes) reads the freshly-deployed site's own `sitemap.xml`, keeps the
  `<loc>` URLs that belong to that host, and POSTs one batch — `{ host, key, keyLocation, urlList }`,
  capped at the protocol's 10,000 — to `https://api.indexnow.org/IndexNow`. Nothing is hardcoded:
  the URL list is whatever the sitemap says today, so a page added tomorrow is announced tomorrow.
- **It always exits 0.** A key file that has not reached the edge yet, a site with no sitemap,
  `api.indexnow.org` down, a 429: each prints a `::warning::` annotation and returns 0. A
  search-engine ping is not part of the deploy's contract with its readers — the site is live and
  correct before this step runs, and painting that deploy red would train everyone to ignore it. The
  check that *does* gate is `scripts/smoke.mjs`, which runs immediately before. The one non-zero exit
  is `2`, for a malformed command line: a broken workflow step, which cannot be read as a ping result.
  The first live run of the script proved that claim is not free: `AbortSignal.timeout()` leaves a
  live libuv timer behind, and closing it inside `process.exit()` aborted Node with
  `Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)` and exit **127** — a correct, complete,
  exit-0 ping that would have failed the step anyway. It now uses an explicit `AbortController` with
  a `clearTimeout`, and sets `process.exitCode` instead of calling `process.exit()`.
- **The key is public on purpose.** IndexNow proves ownership by asking for the key at
  `https://<host>/<key>.txt`, so the file is committed to `docs-site/public/` and
  `playground/public/` (content exactly the key, no trailing newline) and the key itself is a
  repository **variable**, `INDEXNOW_KEY` — not a secret, which would only mask it in the log and
  make a 403 or 422 unreadable. With the variable unset the script says so and exits 0 without
  touching the network.
- Gates: `test/indexnow-script.test.ts` covers the sitemap reader (attributes, CDATA, the `&amp;` a
  query string forces, de-duplication, off-host URLs — one stray absolute link would 422 the whole
  batch) and the exit codes, by spawning the script rather than trusting a reading of it.
  `docs/hosting-and-domains.md` gains an "IndexNow" subsection.

### Docs — the SEO/GEO surface is mapped, not folklore

- New `docs/seo.md` (contributor documentation, deliberately absent from `sync-docs.mjs`'s `PAGES`):
  every crawler-facing surface with the file that owns it and the gate that catches its drift, the
  allow-everything crawler policy and the reason for it, the wording law and its killed-claim
  regexes, the blunt note that no engine is known to read `llms.txt`, what measurement exists, and
  what was deliberately not built. `docs/testing.md` gains the new guards in its map and
  `AGENTS.md` a pointer plus the three rules that get broken. No language surface, no site change.

## [1.36.0] - 2026-09-13

### Added — a compiled plan you can reach with a keyboard (`annotate` + `accessible`)

An embedder that wants a keyboard- and screen-reader-operable plan has had to decide, per
element and from the outside, which of its several drawn primitives is "the thing" and what to
call it. Every consumer that has tried has landed on the same guess — the polygon, else the
first non-`text` node, named from whatever `<text>` happens to sit nearby — which is a second
model of a drawing the compiler already knows everything about, and it drifts. The compiler now
answers both questions itself.

- **`annotate: true` stamps two more element anchors.** **`data-arch-label`** is what the plan
  *calls* the element: the authored `label` — the very string the drawing's own `<text>` prints
  — falling back to the catalogue `category` / `surface` word for an unlabelled fixture or
  ground surface, emitted **verbatim** (snake_case included; casing is a consumer's
  presentation choice). It is **absent** where the language names nothing, which is every
  `door`, `window` and `opening`. **`data-arch-primary`** (an empty attribute) marks **exactly
  one node per `data-arch-id`** — the element's first non-`text` primitive, so a room's floor
  polygon and a fixture's symbol outline, never a drawn name.
- **`accessible: true` alongside `annotate` makes that primary a control**: `role="button"`,
  `tabindex="-1"` and an `aria-label` that leads with the KIND — `Room Kitchen`,
  `Furniture Bed, Kitchen`, `Door` — because the string is read by someone who cannot see the
  drawing, and a fixture trails the room it stands in because a family plan has four beds. That
  name is a SENTENCE, so a catalogue word opens like one (`Furniture Bed`) while an authored
  label is repeated exactly as the author cased it — their words are not ours to retitle, and
  `data-arch-label` still carries the raw `bed` for a consumer that wants the token. A room the
  plan never named answers to its POSITION among the unnamed rooms — `Room 1`, `Room 2`, dense
  and in document order — so three anonymous rooms are three distinguishable controls rather
  than three called `Room`. The ordinal reaches `aria-label` only: `data-arch-label` reports
  what the plan CALLS a thing, and the plan calls these nothing. No other kind is numbered, so
  two doors still share `Door`, which is what the drawing says about them. Every
  other `<text>` carrying a `data-arch-id` is `aria-hidden`, so a name is announced once rather
  than three times. `tabindex` is always `-1`: a plan is ONE roving tab stop and which element
  holds it is the embedder's to decide. The `<svg>` root keeps `role="img"` — a drawing is one
  image until a consumer makes it something else.
- **`accessible` now takes an object.** `{ idPrefix: "plan-7" }` names the `<title>`/`<desc>`
  ids `plan-7-title`/`plan-7-desc` instead of the fixed `arch-title`/`arch-desc`, which is what
  several plans inlined in one HTML page need — otherwise every `aria-labelledby` on the page
  resolves to the FIRST drawing's title. `true` is exactly `{ idPrefix: "arch" }`, so no
  existing caller moves a byte. The prefix is reduced to `[A-Za-z0-9_-]` and an empty result
  falls back to `arch`: a rendering option must never be able to fail a compile. Also
  `arch compile --accessible --acc-id-prefix plan-7`.
- **Purely additive, as the two options have always been.** Default output is byte-identical;
  `accessible` only adds attributes to elements `annotate` already stamped, so the
  `data-arch-id` set and its document order are unmoved across all four combinations —
  `test/plan-a11y.test.ts` pins that, one-primary-per-id and never-a-`<text>`-primary over
  every shipped example.

### Fixed — an attribute stamped under `annotate` could splice markup back into itself

The annotate attributes are spliced into an already-serialized element with `String.replace`,
whose replacement **string** reads `$&`, `$'`, `` $` `` and `$1` as substitution patterns. A room
labelled `$&` put the literal `<polygon` back inside its own `data-arch-label`, and `$'` would
have spliced in the rest of the element — raw quotes included, which is an attribute breakout.
The hazard was unreachable for the whole life of `annotate`, whose stamped values were byte
offsets and identifiers; `data-arch-label` is the first that can be any string an author wrote.
Found by `test/escape-fuzz.test.ts`, which now also exercises `annotate` + `accessible`
together — the only combination that emits the composed `aria-label` — and pinned
deterministically in `test/plan-a11y.test.ts`. The splice is now a function replacement, which
substitutes nothing.

### Changed — both public sites moved from Vercel to Cloudflare Workers

Infrastructure only; this ships no version of its own. **No public URL changed**, and nothing
downstream of a URL moved — no JSON Schema `$id`, no `sitemap.hostname`, no README `#z=` permalink,
no hard-coded origin, no core or language change. `https://archlang.uk` and
`https://playground.archlang.uk` are exactly what they were.

- **Hosting.** Both sites are now **Cloudflare Workers with static assets**, in the same Cloudflare
  account that already held the `archlang.uk` DNS zone (and `archcanvas.uk`). New
  `docs-site/wrangler.jsonc` (Worker `archlang-docs`, assets from `.vitepress/dist`, custom domain
  `archlang.uk`) and `playground/wrangler.jsonc` (Worker `archlang-playground`, assets from `dist`,
  custom domain `playground.archlang.uk`). **Neither declares a `main` script**, deliberately: with
  no code to invoke, every request is a static-asset request — free, unmetered, and exempt from the
  Workers free plan's 100,000-requests/day cap. `workers_dev: false` on both, so neither site is
  also reachable and indexable at a second origin. Removed: `docs-site/vercel.json`,
  `playground/vercel.json`, both `.vercel/` directories and the gitignore lines covering them.
  Rationale, alternatives and the deferred items are in
  [ADR 0019](docs/adr/0019-cloudflare-workers-hosting.md); the operational map is
  `docs/hosting-and-domains.md`.
- **The proxy iron law INVERTED.** The DNS records are now **proxied (orange cloud)** — a Workers
  custom domain necessarily is one. The previous law ("DNS only, never proxied — proxying breaks
  Vercel's SSL") was right for a Vercel origin and is now superseded rather than deleted, so a
  reader who meets it in an archived doc knows why it existed. Universal SSL on the active zone
  already covered the apex and every first-level subdomain, so the cutover required **no
  certificate issuance at all**. A consequence worth naming: a proxied zone *can* rewrite bytes and
  challenge clients where the grey cloud never touched a response, so Bot Fight Mode, Email
  Obfuscation, Rocket Loader and Browser Integrity Check must stay **off** — each would break
  either `scripts/smoke.mjs` (a bare zero-dependency `fetch`) or the nightly raw-`.md`
  byte-equality staleness probe.
- **Three headers Vercel sent implicitly are now declared explicitly, and one of them no gate in
  this repository can see.** Cloudflare sets none of `Access-Control-Allow-Origin`,
  `Content-Disposition` or `Strict-Transport-Security`; all three are restored under `/*` on both
  sites. **The CORS header is the finding**: the JSON Schemas are fetched by browser-context
  validators at their canonical `$id` URLs and `llms.txt` advertises the whole site root as
  machine-fetchable, but `scripts/smoke.mjs` is a Node `fetch` and Playwright's `request` fixture
  are **both exempt from CORS enforcement** — so losing that header would have read as a healthy
  200 to every check here while being broken for every browser consumer. Recorded as a standing gap
  in `docs/hosting-and-domains.md`, not closed: closing it needs a response-header assertion from a
  real browser origin, a tier this repo does not have. `Strict-Transport-Security` matches the
  two-year max-age browsers already hold, **without** `includeSubDomains` — exactly as Vercel sent
  it, since adding it would newly bind every subdomain of `archlang.uk`.
- **Two more response headers are now *better* than they were, and both were measured rather than
  assumed.** New `docs-site/public/_headers` and `playground/public/_headers`. Cloudflare types
  `.md` as `text/markdown` with **no charset** where Vercel sent one — and a `text/*` response
  without a charset is latin-1 in some clients, which mojibakes every em-dash in the raw markdown
  copies — and sends **no `Content-Type` at all** for `.gbnf` where Vercel sent
  `application/octet-stream`, both of which hand a machine-readable route over as an opaque
  download. `/*.md` and `/archlang.gbnf` now carry correct UTF-8 text types. Fingerprinted
  `/assets/*` regained `Cache-Control: public, max-age=31536000, immutable` (Cloudflare's default
  revalidates every hashed bundle on every page load); every other route keeps the revalidating
  default, so a deploy stays immediately visible.
- **`/embed.html` stays a literal 200.** The playground uses `html_handling: "none"` (exact-path
  lookup) rather than any mode that drops the `.html` and 307s to `/embed`: that URL is *published*,
  pasted into third-party `<iframe>` snippets, and a redirect would cost every embed on the internet
  a round trip for nothing. The cost of `"none"` — that `/` is not itself a file — is paid by one
  line in the new `playground/public/_redirects`, `/  /index.html  200`, which is a **rewrite, not a
  redirect**: status-200 rules run before the asset lookup, so the root serves `index.html` with no
  redirect and no 404. The docs site instead uses `html_handling: "drop-trailing-slash"` (the
  equivalent of Vercel's `cleanUrls` + `trailingSlash: false`) and `not_found_handling: "404-page"`,
  because `docs-site/e2e/routes.spec.ts` and `scripts/smoke.mjs` both read a `text/html` 404 as a
  negative signal.
- **`.github/workflows/deploy.yml` rewritten as "Deploy (Cloudflare)".** Same push-to-`main`
  trigger, same two-site matrix, same welded `scripts/smoke.mjs` step: `npm ci` → `npm run
  docs:build` / `playground:build` → `wrangler deploy` (pinned `wrangler@4.108.0`) → smoke. Secrets
  are `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`. **A finding, not a precaution:
  `actions/checkout` now uses `fetch-depth: 0`** — `docs-site/.vitepress/config.ts` sets
  `lastUpdated: true`, which reads each page's git commit time **at build time**, so a depth-1
  clone silently collapses every "Last updated" stamp to the deploy commit with no error. Deploys
  stay in GitHub Actions rather than moving to Cloudflare's Git integration because the build is a
  monorepo build (the core must be built first; `docs-site/sync-docs.mjs` hard-exits without
  `dist/`) and because the smoke check belongs welded to the deploy that produced it.
- **`www.archlang.uk` → `301` → `archlang.uk` is now zone state, not repository state** — a
  Cloudflare Single Redirect Rule in the `http_request_dynamic_redirect` phase. Cloudflare's
  `_redirects` file matches on **path only** and cannot express a scheme+host source. The rule's
  target is an *expression*, `concat("https://archlang.uk", http.request.uri.path)`, with
  `preserve_query_string: true`; a static value would flatten every `www` deep link onto the home
  page. Its exact API shape is recorded in `docs/hosting-and-domains.md`, since it is the one piece
  of the setup that lives outside this repository.
- **Lost, permanently: `archlang-docs.vercel.app` and `archlang-playground.vercel.app`.** They used
  to `301` onward, and this repository's docs promised they were kept "so no external link ever
  breaks". **That promise is withdrawn** — those hostnames belong to Vercel and die with the
  projects. No `archlang.uk` link breaks. One known casualty is immutable: the MCP registry's
  first-published entry for `io.github.ChanMeng666/archlang-mcp` (`0.1.1`, 2026-07-10) still names
  `archlang-docs.vercel.app` as its website URL, and registry history cannot be edited. It was
  already stale before this move — every later version points at `archlang.uk`.
- **Verified on staging before any DNS change**, which is the order to keep: both Workers were
  deployed to `*.workers.dev` origins and driven through this repository's own production checks
  with the live sites untouched — 42/42 docs smoke checks, 3/3 playground, 46/46 docs `@prod`
  Playwright cases (including the byte-equality staleness probes) and 9/9 playground; `/guide` →
  200 `text/html`, `/guide/` → 307 to `/guide`, `/nope` → 404 with the VitePress 404 page,
  `/_headers` → 404 (never served), hashed assets immutable. Every production check here takes an
  origin as an argument, which is what makes a staging rehearsal possible at all.

Docs updated in step: `docs/hosting-and-domains.md` (rewritten), new
`docs/adr/0019-cloudflare-workers-hosting.md`, plus `AGENTS.md`, `CONTRIBUTING.md`,
`docs/testing.md`, `docs/backlog.md`, `.github/workflows/nightly.yml`, `scripts/smoke.mjs` and
`docs-site/.vitepress/config.ts` comments.

## [1.35.0] - 2026-09-04

**The third dimension, added twice — once as a number nothing draws, once as a picture nothing
measures.** A floor plan is a horizontal cut, and until now that cut was all ArchLang had: a wall
carried a thickness and no height, a window a width and no sill. This release adds the missing
datum and then, separately, the first thing that consumes it. They are deliberately independent —
the datum ships with **nothing drawing differently**, pinned over all thirty shipped examples and
every storey of each, and the view ships **taking no part in any measurement**, with `describe()`
and `lint()` structurally unable to read it.

Two new keywords (`sill`, `head`), `height` reused at three new sites rather than a fourth spelling
invented, three new `E_*` refusal codes, and one new opt-in flag (`--view iso|axon`). **No
removals.** A plan that authors no height and passes no `--view` is byte-identical in SVG,
`describe()` and `lint()` — held as a law on both digests, not asserted.

**The two findings worth carrying past this release.** No test in this repository had ever
**executed** an error-catalog example: the drift gate proves `docs/error-codes.md` reproduces the
catalog, never that the catalog is true, and `E_HEIGHT_RANGE`'s own example documented a refusal
the compiler does not make. `test/error-catalog-examples.test.ts` now runs every one, holding 95 of
139 to raising their own code and pruning the 44 excuses in **both** directions — which already
paid for itself, four entries excused on sight turning out to raise their code anyway. And the
SVG backend's per-CAD-layer `<g>` grouping **re-orders nodes within a pass**, which a painter's
algorithm cannot survive: the first axonometric render drew every floor plate after every wall and
read as an open box seen from inside.

### Added — the opt-in axonometric view

`compile(source, { view: "iso" | "axon" })`, and `arch compile|preview --view iso|axon`, draw the
**building the plan describes** instead of the plan: extruded walls with their doors and windows
cut, floor plates, and every storey stacked into one picture. It produces ordinary 2D
`SceneNode`s in the existing `Scene`, so SVG, PDF, PNG and DXF all serialize it with no backend
change at all.

**It is a picture, not a drawing, and that is the whole design.** `describe()` and `lint()` take
no view option and never learn it exists — no area, adjacency, route or diagnostic is derived from
a projection. The view carries no scale, no `sheet`, no title block, no north arrow and no
dimensions: all four would make it look issuable, and two of them would be false (an arrow points
at a compass direction on a drawing whose plan has been turned; a scale bar measures an axis the
projection foreshortens). `test/iso-describe-blind.test.ts` makes the case structurally rather than
behaviourally — it greps the five summary modules for any import of `src/view/`, because a
behavioural check would go green again the moment someone read a view number and had not yet
exposed it.

**Nothing about a compile that passes no `view` moves.** Pinned over all thirty shipped examples,
every storey of each, on both the whole-surface digest and the summary-only one
(`test/iso-byte-identity.test.ts`), against the same measured table the height law uses. That
matters because the change did not stay inside a new directory: it extracted `joinWallSet` out of
`lowerWallSet` — the path every wall in every drawing takes — added a field to `Scene`, put a
branch in the SVG backend's layer grouping and another in the PDF's chrome, and made the DXF
LAYER table conditional.

**Three decisions worth not re-litigating.**

1. **No trigonometry under `src/view/`.** `Math.sin`/`cos`/`tan`/`atan` are
   *implementation-approximated* in ECMAScript — the specification requires only a close result, so
   two engines may differ in the last bits — while `Math.sqrt` is exactly rounded by IEEE-754. CI
   spans Windows and Linux across Node 18/20/22 and the whole verification system rests on
   byte-identical output, so both cameras are written as square-root expressions and a grep test
   keeps them that way. `iso` is a yaw of −45° with a pitch of `atan(1/√2)`; `axon` the 30°/60° plan
   oblique. Two presets, no free angles.
2. **The painter's order is TOTAL, and its depth is quantised through `fmt2`** — the formatter the
   SVG coordinates themselves print at — so two faces that serialise identically are *equal* to the
   sort rather than merely close, and cannot swap on a 1e-15 difference no output byte records. The
   tie-break tail (element id, loop index, face index) is unique per face by construction. The
   reference implementation this borrows from sorts on depth alone with no tie-break; `test/iso-sort.test.ts`
   proves the difference by REVERSING and shuffling the input, not by checking that ties are broken
   (`Array.sort` is only stable with respect to the array it was given).
   **That family of laws compares the sort to a perturbation of its own input, so all of them stay
   green on an order keyed off the wrong quantity** — the general shape of backlog G.11. So
   `test/iso-painter-order.test.ts` takes its expected answer from the geometry instead: over all
   thirty examples in both presets it re-derives each drawn face's true depth RANGE from its own
   vertices and requires that no face is drawn before one it is entirely behind, with screen overlap
   over-approximated by bounding box so the gate errs strict. The shipped corpus scores **zero**,
   and the same detector run over the reversed draw order scores **10,761** — which is what makes
   the zero a measurement rather than a vacuous pass. It also covers the case the centroid key is
   weakest at: one `Face` can carry several DISJOINT solid pieces (a wall ring cut by two openings
   comes back as two separate loops on one cap), and `boundaryDepth` reads only `loops[0]`.
3. **The view computes no footprint of its own.** A wall solid is the joined wall outline — the
   very `EdgeLoop[]` the plan view lowers, consumed before `emitLoops` narrows it — so junction
   trimming, exact mitres and opening subtraction are identical in the two drawings by construction
   rather than by agreement. An opening's hole is the same `openingCut` the plan subtracts, and the
   glazing band is that same function asked for a wall 20% as thick, which is right on a curved host
   where an inset is an annular sector and not an offset rectangle. Openings get the **real
   millimetres** the v1.35 datum resolved, never a fraction of the wall.

**Two findings the work turned up, both fixed where they bit.**

- **The SVG backend's per-CAD-layer `<g>` grouping RE-ORDERS nodes within a pass.** A painter's
  algorithm cannot survive that: every floor plate was drawn after every wall, and the first render
  read as an open box seen from inside. A view now emits one group, in collection order; the plan
  view's grouping is untouched, and the DXF export keeps the per-node layer, having no order to
  lose. Any future consumer of node order must know this.
- **`V-3D-WALL` / `V-3D-FLOR` / `V-3D-GLAZ` are declared in the DXF LAYER table only on a drawing
  that uses them.** `V-` sits outside the `A-`/`L-`/`C-` NCS discipline namespace on purpose — a CAD
  user freezes by discipline, and an illustrative view is not a discipline's drawing — and making
  the rows conditional keeps the "declares no dead layer" guard that caught `A-ROOF`'s two-release
  absence a real guard, while leaving a plan-view DXF byte-identical.

**Deliberately not drawn, and named rather than half-answered:** the roof (ArchLang stores an eaves
*outline*, not a pitch, so there is no datum to build a surface from — inventing one is the move
`roof` itself refuses), furniture, **columns**, the `stair`/`elevator`/`escalator` shafts, ground,
fences, the site boundary, labels, dimensions, schedules, legends, axes and hatches. Walls and floor
plates are the whole of what is solid. The column is the nearest of the deferrals — it is already a
solid with a footprint and a resolved height, and `examples/museum.arch` draws eleven in plan and
none here. And the painter's algorithm has no answer for two interpenetrating solids.

**Surface changes.** New `CompileOptions.view` (folded into the compile cache key) and an optional
`Scene.view` read only by the two backends that draw page chrome; both additive. `CompileResult`
gains no key — and a multi-storey plan under `--view` returns **no `pages`**, because the view is
one drawing of the whole building rather than a set of sheets, so `-o house.svg` writes exactly
that file. New `--view <iso|axon>` on `compile` and `preview` only (not `watch`, not `batch`), with
**four** exit-3 refusals rather than a silent fall back to the plan: an unrecognised value, with a
did-you-mean; `--view` with `-f txt` / `preview --ascii`, since the ASCII backend draws a plan and
would print a meaningless grid from a projection; `--view` with `--level`, because there is no
per-storey page to narrow to (and the generic handler, seeing a view's empty level list, told an
author that a plan with two `level` blocks "declares no `level` blocks (it is single-storey)" — a
confident wrong answer about their own source); and `--view` with `--overlay`, because an overlay
draws a measurement and nothing measured reaches this drawing. New public exports `toIso`, `cameraFor`,
`isViewName`, `projectedArea2`, `VIEW_NAMES`, `VIEW_LAYERS`, `VIEW_LAYER_NAMES` and the `ViewName`,
`Camera`, `Point3` and `Projected` types. New page `docs/axonometric.md`. Backlog **P3-3 closes**;
P3-2 stays open, and now records what building the first consumer of the height datum discovered:
nothing was missing for a 2.5D slice, but there is still no slab thickness.


### Added — the vertical datum layer (heights, sills and heads)

A floor plan is a horizontal cut, so ArchLang has never had a third dimension: a wall had a
thickness and no height, a window a width and no sill, and a consumer asking "how tall is this?"
had nothing to read. It has one now, and it is deliberately a **datum rather than a feature**.

**Nothing draws differently.** That is the headline, not a caveat: it is what makes the layer
cheap to adopt, and it is pinned rather than asserted. `test/height-byte-identity.test.ts` covers
**all 30 shipped examples, every storey of each**, on both the whole-surface digest (SVG +
`describe()` + `lint()`) and the summary-only one, against numbers measured on `f4548db` before a
line of `src/` moved. `npm run gen:example-svgs` re-renders the twenty committed drawings and git
reports no change, which is the constructive half of the same claim.

**The language.** `height` is reused at three new sites rather than a fourth spelling being
invented for the same idea — a plan setting, a `level` header clause, and a `wall` clause — and
exactly two new keywords are added, `sill` and `head`, as trailing clauses of `window` / `door` /
`opening`. All take a full expression, as `thickness` does. The fallback chain is **wall → level →
plan → 3000**, with one implementation (`ResolveCtx.storeyHeight`, fed by `levelPlanFor` folding a
storey's height into its synthetic plan) so it cannot have two.

**Elevation ACCUMULATES the storeys below; it is not `level × storey_height`.** The two agree on a
building whose storeys share a height and disagree on exactly the plans that write `level … height`
— a 3600 mm ground floor puts the first floor at 3600 however tall the floors above it are.

**Three refusals, never clamps** (the `E_ROOF_*` precedent), each with a machine-applicable fix:
`E_HEIGHT_RANGE` (at or below zero, or above 100 m), `E_SILL_ABOVE_HEAD`, and
`E_OPENING_ABOVE_WALL` — measured against the **host wall**, not the storey, so a 2400 head is fine
in a 3000 storey and refused in a 2200 parapet, and its hint names the plan-level `height` setting
when the wall inherited its own. A window `sill` of exactly 0 is legal and means a floor-length
window, which is why the range check is two predicates rather than one `> 0` and why a sill's
refusal says "0 or greater" where every other height's says "greater than 0". What
`E_HEIGHT_RANGE` deliberately does **not** catch is a unit slip: `height 3` is three millimetres,
inside the range, and a compiler that guessed the author meant metres would be inventing a number.

### Fixed — a catalog example that documented an error the compiler does not raise

`E_HEIGHT_RANGE`'s own `arch explain` example was `wall … height 3 { … }`, commented "3 mm, not
3 m", and it **raises nothing**: three millimetres is inside the range, and the entry's prose claimed
a unit slip is caught when the paragraph above says it is not. Both are corrected.

**Nothing in the repository could have caught it, so a gate now does.** `test/explain.test.ts`
checks each catalog field is non-empty; its drift check proves `docs/error-codes.md` reproduces the
catalog, never that the catalog is true; `test/docs-fences.test.ts` skips these snippets on purpose
(`gen-error-codes.ts` emits them as `arch static`, since v1.26 when 104 of them rendered parse-error
cards on the public page); and `test/spec-forms.test.ts`'s negative corpus is hand-written in that
file and never reads `ERROR_CATALOG[code].example`. **No test had ever executed a catalog example.**

`test/error-catalog-examples.test.ts` now runs every one and requires it to raise its own code, or
to be named with a reason. **95 of the 139 are held to it**; the 44 excused are the intent-channel
codes (raised by `validateIntent`, unreachable from `.arch` source), the `import` codes (they need a
`World`), the Plan JSON codes, `E_PNG_DEPENDENCY`, and one-line fragments whose code needs a whole
building. The excuse list is pruned in **both** directions, which already paid for itself: four
entries excused on sight for containing a literal `…` turned out to raise their code anyway, and the
reverse check caught all four rather than letting them sit ungated on a guess.

**The gating decision, and why it is one boolean.** `describe()` and Plan JSON emit height keys
**only when the source authored a `height`/`sill`/`head` anywhere** — the `doors[].kind` rule
(present only when not the default) applied to a whole block. Both surfaces read the same flag,
`ResolvedPlan._heightsAuthored`, so they cannot disagree, and the flag is whole-PLAN rather than
per-storey: a height written on the second floor alone must not leave two pages disagreeing about
whether the third dimension exists. `strip … height <mm>` is excluded, because that clause shares
the keyword and means a plan extent.

`describe --json` gains a top-level `heights` block (`storey_height`, `elevation`, and `walls[]`
with each resolved height — walls have no summary array of their own) plus `head` on `doors[]` and
`openings[]` and `sill`/`head` on `windows[]`. Plan JSON gains `storey_height`, `WallJson.height`
(a **vertical** height, not a plan extent like a room's `height`) and `sill`/`head` on the
openings, all round-tripping through `compile --from-json`. `arch manifest` gains a `datum` block
carrying the six defaults, because a plan that authors none reports none and an agent still needs
to know what the compiler would have used.

**Schema compatibility, measured with ajv** (the v1.33.0 method, both directions, over all 30
shipped examples plus a plan that authors heights):

| Direction | Result |
|---|---|
| Backward — the new schema against every payload this core emits | compatible, 0 rejections |
| Forward — the **published 1.34.0** schema against the 30 shipped examples | compatible, 0 rejections |
| Forward — the published 1.34.0 schema against a plan that authors a height | **rejected** |

The zero in the middle row is the byte-identity law showing up in a second place: no shipped example
authors a height, so none emits a new key. The rejection in the third is `additionalProperties:
false` at the root and on `walls[]`/`openings[]`, on exactly the four new keys — `storey_height`,
`walls[].height`, `openings[].sill` and `openings[].head`. A consumer pinned to the published 1.34.0
schema therefore rejects payloads from a plan that uses this release's syntax, and must re-pin.

`arch fmt` round-trips every new clause, checked as a **fixed point** rather than a string match —
v1.26.1 shipped a formatter that silently returned a pocket door as a hinged one, and the same
failure here would return a 2200 mm parapet as a full-height wall.

Two things this v1 does **not** do, deferred by name rather than half-answered: there is no slab
thickness (separating structural depth from clear height needs a second number and a rule for which
one every consumer means), and nothing consumes the datum yet — the 2.5D occupancy export and the
axonometric preview it unblocks (`docs/backlog.md` P3-2 / P3-3) are their own projects.

Two rough edges accepted rather than fixed, both recorded so they are not rediscovered as bugs.
`E_OPENING_ABOVE_WALL` still fans out one diagnostic per opening when a single plan-level `height`
is the real cause; only the hint was improved, because deduplicating needs cross-element state the
resolver does not keep. And in Plan JSON, `rooms[].height` / `furniture[].height` are plan-Y extents
while `storey_height` and `walls[].height` are vertical — the same word for two dimensions. `height`
is kept on the wall because it is the `.arch` clause the payload round-trips to and the word a model
has to produce; both schema descriptions say which is which.

### Shipped alongside

- **MCP shim `@chanmeng666/archlang-mcp` 0.2.15** — a **twelfth consecutive version-bump-only
  release** (`git diff v1.34.0..main -- packages/mcp` is empty), and the sharpest instance of the
  pack-time law since 0.2.11. Measured by SHA-256 against the v1.34.0 tag, **four of the five baked
  resources moved** and one did not:

  | Baked resource | vs v1.34.0 |
  |---|---|
  | `spec.llm.md` | moved |
  | `llms-full.txt` | moved |
  | `grammars/archlang.gbnf` | moved |
  | `schemas/plan.schema.json` | moved |
  | `schemas/intent.schema.json` | unchanged |

  The grammar moving is what makes this the sharp case: `sill` and `head` are real tokens, so a
  constrained decoder pointed at published 0.2.14's GBNF **cannot derive either clause at all** —
  not mis-taught, unable to emit the syntax. `plan.schema.json` moved for the four new keys
  (`storey_height`, `walls[].height`, `openings[].sill`, `openings[].head`), so a host reading the
  published 0.2.14 schema rejects payloads this core emits. `intent.schema.json` is unchanged, and
  correctly: a height is not an intent assertion. Dep range re-pinned to `^1.35.0`.
- **VS Code extension `ChanMeng.archlang` 0.24.0** — packaged against core 1.35.0, carrying the two
  new keywords, the three new `E_*` codes and the `--view` surface in the bundled server. The
  Marketplace upload is a human web step and is **not** performed by this repository.

## [1.34.0] - 2026-09-04

**What the gates could not see.** Every item here is a check that was running, green, and
blind — or one that did not exist. The circulation model had no gate that was not relative to
itself. The sheet fit rule measured the building and nothing else the plan draws, so a page could be
issued **57% taller than its own paper** while `sheet.fits` said `true`. The nightly secret scan had
failed every night for a week over three public commit SHAs, which is a disabled gate that still
costs CI minutes. Two dependabot PRs could never have gone green individually, by construction. And
the corpus sweep this repository leans on turned out to carry **no parse- or resolve-stage
diagnostic at all**.

One new advisory code (`W_DRAWING_OVERFLOW`), one new `describe()` key (`sheet.drawing_fits`), no
removals. **One type-level breaking change to a public function**, the v1.27.0 `tableRows` shape:
`resolveSheetSpec` takes the drawn extent as a required fourth argument. Nothing changes for
`compile()` or the CLI, and the argument is positional and required deliberately — so the fit test
and auto-fit cannot reach it, and a caller that forgets it cannot compile.

**The headline is a gate, not a feature.** `test/nav-grid-residual.test.ts` and
`test/circulation-hand-derived.test.ts` close backlog G.11, the general form of v1.33.0's chord bug:
every circulation law written before them compares the model *to itself* under a perturbation, so
all of them stay green on a grid that models the wrong building. The residual compares the model to
the **drawing** — 1,186,861 cells over 35 storeys, **exact equality, no magnitude tolerance** — and
the hand-derived fixture takes its expected walk from arithmetic done outside the compiler, which is
the only thing that can catch both sides being wrong together.

**One drawing moves** (`garden-house`, both storeys, for a dimension chain that had been running
across its own terrace); three examples gain the new warning; five gain or lose an advisory of their
own. `npm audit` goes 19 → 7 and **`npm audit --omit=dev` to 0**.

### Added

- **A plan can no longer be issued on a sheet that cannot hold it while `sheet.fits` says `true`**
  (backlog 4.9). `resolveSheetSpec` decided the fit from the BUILDING's outer-face extent, and since
  v1.29 a plan draws a `roof` eaves line and since v1.31 `outdoor` ground, a `fence` and a
  `site … boundary` — none of it in that extent, so none of it could make the fit test say no. A
  4 × 3 m cottage with a 40 m yard reported `fits: true` and was issued on a page **46,600 plan mm
  tall against a 29,700 mm A4**, 57% over, with no diagnostic of any kind. This is the v1.27.0
  `tableRows` defect's shape — a band the layout draws and the rule does not reserve — one layer
  out.

  `fits` is **unchanged**, deliberately: it is what auto-fit picks a denominator against, and feeding
  ground into it would re-scale every site plan and raise `W_SCALE_OVERFLOW` on drawings that are
  perfectly issuable today. The residual is reported beside it instead — the move
  `circulation.unmeasured[]` made in v1.33.0 — as **`describe().sheet.drawing_fits`** (the same
  `fitsOnSheet` rule on the extent of everything drawn) and the advisory **`W_DRAWING_OVERFLOW`**.
  The key is emitted **only when `false`**, so every existing `describe()` payload is byte-identical;
  the warning stands down when `W_SCALE_OVERFLOW` already covers the plan, which it can do safely
  because the drawn extent contains the building by construction.

  **It does not claim the page grew, and that is measurement rather than caution.** Like `fits` it is
  measured against the area the sheet RESERVES, so a marginal overrun eats the reserved margin
  instead. Three shipped examples raise it — `garden-house` (its 22 × 22 m lot line, 4050 mm over,
  and the only one actually issued larger, at **+1.01%**), `hillside-villa` (`roof overhang 700`,
  715 mm) and `courtyard-house` (`roof overhang 600`, 90 mm, i.e. 0.9 mm of sheet) — and the last two
  come out exactly paper-sized. Naming the signal `grown` would have been wrong on two of the three,
  and `test/drawing-overflow.test.ts` pins that so it cannot be renamed later.

  **Nothing else moved, measured over a 125-artifact sweep** of all 30 examples (`describe()`,
  `lint()`, every storey's SVG, `compile().diagnostics`): 7 artifacts move, being the four
  `describe()` payloads that gain the key and the three diagnostic sets that gain the warning. **Zero
  drawings, zero `lint()` digests**, and `materials` keeps its `W_SCALE_OVERFLOW` and nothing else.
  `SheetFitInput` is unchanged and the drawn extent is a **positional** argument to `resolveSheetSpec`
  (a type-level breaking change to a public function, like v1.27.0's `tableRows`), precisely so the
  fit test and auto-fit cannot reach it.

- **Fixture-category completion, in the CORE** (backlog G.7). `completion()` now offers the 129
  catalogued fixture words in the one place they are legal — a `furniture` statement's category slot
  — so `arch complete --at <offset> --json`, the VS Code extension and the playground all gain them
  from one change, and the extension needs only a rebuild. The entry filed this as a VS Code task; the
  provider is `src/lsp.ts`, and it is corrected in place.

  This is the core's **first position-sensitive completion**, and the restriction is the feature:
  `completion()` is otherwise context-free, so offering 129 words unconditionally would flood every
  other completion in the language. The slot is detected over the **token stream** — the word directly
  after `furniture`, or after its optional `id = <name>` prefix — never a regex on the raw text, so a
  `label "furniture …"` and a comment cannot open it and an unparseable half-typed statement still
  can. The full set is returned mid-word, because both shipped clients filter by the typed prefix
  themselves. Items are `kind: "enum"` (reused rather than appending to the exported
  `COMPLETION_KINDS`, whose `enum` member had no producer until now), and each one's `detail`/`doc` is
  **derived** from `FIXTURE_FAMILIES` and the catalogue — the family an alias belongs to, the default
  footprint that lets `against wall …` omit `size`, and the `requiresWall`/`directional`/`underlay`/
  `overhead` flags. Every item also says the slot is not closed: an uncatalogued word is legal and
  draws a labelled rectangle.

  **A plan-scope completion is unchanged**, and that is pinned as a law rather than assumed — by name
  (no fixture word appears) and structurally (no `enum`-kind item exists outside the slot), alongside
  an every-offset sweep whose expected ranges are hand-derived from the source text.

- **Two circulation gates that are not RELATIVE** — the closure of backlog G.11, the general form of
  v1.33.0's chord bug. Every circulation law written before this compares the model *to itself* (the
  monotonicity property perturbs one obstacle, the resolution ladder compares two grids, the
  byte-identity digests compare today's output to yesterday's), so all of them stay green on a grid
  that models the wrong building — which is how the nav grid could rasterise every curved wall as
  its chord for nine releases while `examples/library.arch`'s walk was 800 mm out with nothing said.
  - `test/nav-grid-residual.test.ts` (+ the shared `test/wall-solid.ts`) checks the model against the
    **drawing**: over all 30 examples and all 35 storeys, the wall rasterisation run into a mask of
    its own against `loopsContain` on the same `wallBand` `EdgeLoop`s `wall-lowering.ts` lowers, as
    **exact equality with no magnitude tolerance**. Openings are deliberately not cut (the grid does
    not subtract them either), the per-wall union stands in for `joinWalls`' outline (a trim deletes
    a face line, never solid), and caps and mitres are excluded by a vertex disc of
    `MITER_LIMIT · h + cell` — derived from stated constants, not tuned. Measured as a report before
    anything was asserted: over 1,186,861 examined cells the worst residual is **0.000 mm**, with
    8,758 measure-zero boundary ties counted separately (worst offset 2.6e-13 mm). Planting the chord
    bug fires on exactly the four curved sources and none of the other 31 storeys, at **7,829 mm**.
  - `test/circulation-hand-derived.test.ts` carries the only expected numbers in the repository
    **derived by hand, outside the compiler**. The primary fixture is a closed drum whose 161-hop,
    16,100 mm walk is worked out in the file header, with a proof that no rounding can move it (every
    cell centre puts `u² + v²` at `2 (mod 8)` while both annulus bounds are `4 (mod 8)`); deleting the
    drum gives 9,900, and the same circle written as eight arcs still reads 16,100. A second fixture,
    an open arc with a free end, forces the detour on the other axis: 16,500 against 5,900 for its own
    chord.
  - `navExtent` and `rasteriseWallSegments` are extracted verbatim from `buildGrid` in
    `src/analyze/circulation.ts` and exported so the gate runs the production pass rather than a
    copy of it. Pure code motion, proved by a SHA-256 sweep of `describe()`, `lint()` and every
    storey's SVG over all 30 examples — **95 of 95 artifacts byte-identical**. **Not public
    surface** — `src/index.ts` is unchanged.
  - A residual of the same class is reported rather than gated: a `room circle` draws as a true
    circle but rasterises onto the nav grid as its inscribed 48-gon, so 32 rim cells per 8 m drum sit
    on different sides of the boundary in the two models (worst offset 13.4 mm, bounded by `r/467`
    and scaling with the radius). Detail and both possible fixes in `docs/backlog.md` G.11.

### Changed

- **Two MORE shipped examples state their deliberate warnings in their own headers** (backlog G.13,
  closed). `tiny-house.arch` carries `W_PATH_TOO_NARROW` on its Wet room — `describe --json` reports
  a **measured** `widestWayInMm` of 400 against the 700 mm minimum, and the pinch is the room
  (1700 x 2800 mm holding a shower, a WC and a basin), not the 800 mm barn door. It only became
  visible in 1.33.0, when the rule stopped going silent on a room it could not reach.
  `materials.arch` carries `W_SCALE_OVERFLOW`, and the note corrects an imprecise reading of it: the
  emitted page **is exactly A3 landscape** and nothing is clipped, so what the rule reports is a
  margin encroachment inside its own fit budget, not a page that outgrew its paper. The scale stays
  at 1:50 deliberately — the diagnostic's remedy is a coarser scale, and at 1:100 six wall materials
  stop reading side by side, which is the only thing that file exists to show. Both edits are
  comment-only: across all 30 examples the sole movement is one `span` per file, shifted by exactly
  the inserted comment's byte length, with every SVG byte-identical.

- **Two shipped examples now state their deliberate warnings in their own headers** (backlog G.6),
  the way `hillside-villa` and `garden-house` already did. `examples/themed.arch` explains its one
  `W_NO_ENTRANCE`: the file is a two-room fragment whose only door is on the partition, and it is
  the corpus’s single positive case for that rule — `test/lint.test.ts` pins it as the SOLE
  example that raises it, so cutting a front door would silence the pin as well as the warning.
  `examples/relational.arch` explains its remaining four (`W_ROOM_DISCONNECTED` x3 +
  `W_ROOM_NOT_ENCLOSED` x1), which are all one fact: **a wall cannot be derived from a resolved
  room boundary**, so a relationally-laid plan gets rooms that reflow or interior partitions, never
  both. Both edits are comment-only and change no byte of either drawing.

- **GitHub Action pins bumped, still SHA-pinned** (backlog 3.2, superseding dependabot #60 and #23):
  `actions/checkout` v7.0.0 → **v7.0.1** (`3d3c42e5aac5ba805825da76410c181273ba90b1`, 18 sites) and
  `actions/setup-node` v6.4.0 → **v7.0.0** (`820762786026740c76f36085b0efc47a31fe5020`, 16 sites).
  Each SHA was resolved from GitHub's own tag ref rather than taken from the bot; both tags are
  lightweight, so neither needed peeling. **`setup-node` is a MAJOR and nothing here is affected**:
  its `action.yml` diff is purely additive (two new cache outputs), `runs.using` stays `node24`, no
  workflow reads `NODE_AUTH_TOKEN` or uses `mirror`, and the root `package.json` declares no
  `packageManager`/`devEngines`, so v7's automatic package-manager caching cannot switch itself on
  where a step deliberately omits `cache: npm`. Its "remove dummy `NODE_AUTH_TOKEN` export" fix is a
  net positive for `release.yml`'s OIDC publish. Also `@fontsource/ibm-plex-mono` `^5.2.7` → `^5.3.0`
  in both site workspaces (dependabot #25), and a stale house-style comment in `release.yml` that
  still named `actions/checkout@v5` / `actions/setup-node@v5` now names what is pinned.

### Fixed

- **A `dims auto` chain no longer runs across the `outdoor` ground attached to the facade it
  measures** (backlog 4.8). A facade's chain band is now offset from the outermost thing that
  facade shows — its own outer wall face, **or** the furthest any `outdoor` surface reaches beyond
  it within the along-span the chain measures — instead of from the wall face alone. On
  `examples/garden-house.arch` the ground-floor overall chain and its value used to sit on the
  patio, the paving link and the deck, and the first-floor one on the balcony slab; both now land
  in clear paper.

  **The rule is the MAXIMUM over every surface in the span, not the nearest one**, because only the
  maximum is a fixed point: pushing past just the surfaces that abut the facade moves
  `garden-house`'s ground-floor chain off the patio (ending y = 17000) and onto the lawn
  (17400–21000). The reach of a surface is read off its **ring clipped to the along-span** — each
  edge cut at the span ends and its cross coordinate evaluated at the cut, exact because that
  coordinate is linear in the along one — never off a bounding box. The standoff is **per facade**
  and is 0 wherever no ground lies beyond one, so a plan that declares no `outdoor` keeps the exact
  offsets it had; it is added to **every** slot, so a `dims auto all` facade's three chains
  translate together and keep their `CHAIN_STEP` spacing.

  **Two drawings move, and nothing else does.** Across the 35 SVGs the 30 shipped examples produce,
  exactly `garden-house.L1` and `garden-house.L2` change; the other 33 are SHA-256 identical.
  Inside those two, attributed at the Scene-node level: 6 `dims` nodes per storey, plus — on L1
  only — the schedule/legend/title/scale-bar band, as a **pure 1525 mm translation** (the set of
  per-field numeric deltas across all 339 of its nodes is exactly `{0, 1525}`). L1's page grows
  past its declared A2 by 1.01% (420 → 424.25 sheet mm) and `sheet.grown` flips to `true`, which
  is the sheet layer's designed response to content taller than its paper — a drawing is never
  clipped to make a sheet fit. `describe()` and `lint()` are untouched: `dims auto` is presentation
  only.

- **`examples/imports.arch` no longer ships an obstructed door swing** (backlog G.6). The front
  door hangs its leaf on the x=2500 jamb of the south wall and needs 1000 mm of clear radius; the
  imported `sofa(300, 2800)` left the piece’s near corner 361 mm away, so `W_SWING_OBSTRUCTED`
  fired on every compile of the imports demo. The component takes a position and nothing else, so
  the piece moved rather than the leaf — `sofa(300, 2000)`, corner at 1118 mm. The example is now
  clean. It has no SVG snapshot, no PNG golden and is not in `README_SVGS`, so no committed
  artifact moved.

- **`examples/relational.arch` has its serviced fixtures and a bedroom window** (backlog G.6).
  Three of its seven warnings had nothing to do with what the file teaches — the kitchen had no
  sink, the bath no WC, the bedroom no window — so `W_ROOM_NO_FIXTURE` x2 and
  `W_BEDROOM_NO_WINDOW` x1 are repaired: a `sink` and a `stove` backed onto the kitchen’s east
  facade, a `wc`, a `basin` and a `shower` in the bath, and a 1600 mm window on the bedroom’s
  south wall. Its SVG snapshot and PNG golden move for exactly those five symbols and that one
  window opening, and nothing else.

- **The nightly secret scan can signal again** (backlog 3.1, issue #66). It had been failing on three
  findings in `paper/experiments/ecosystem/results-2026-08-22.json`, all matched by
  `sourcegraph-access-token`, which fires on a bare 40-character hex run — and a git commit SHA is
  one. Two are SHA-pinned GitHub Action references inside a third party's workflow diff (the
  recommended supply-chain practice); the third is a public npm package's `revision`. All three are
  other people's public commit SHAs and none is a credential. They cannot be deleted, because
  `paper/` moved to a separate repository on 2026-08-26 and gitleaks scans the FULL history, so they
  are allowlisted in a new `.gitleaksignore` **by commit-pinned fingerprint** — nothing else in that
  file, or anywhere else, is suppressed. Verified rather than assumed: 648 commits, 0 findings, and
  removing one fingerprint makes exactly that one reappear. A permanently red gate is a disabled
  gate that still costs CI minutes. (Backlog 3.1 also blamed the wrong job — the dependency audit is
  report-only and passes — and its advisory count was stale by 3x; both corrected in place.)

### Security

- **Twelve transitive advisories cleared, lockfile-only** (backlog 3.1 (a)) — `npm audit` goes
  **19 vulnerabilities (2 critical, 9 high, 8 moderate) → 7 (2 critical, 1 high, 4 moderate)** with
  no manifest change and no `--force`: `@hono/node-server`, `brace-expansion`, `dompurify`,
  `fast-uri`, `hono`, `ip-address`, `js-yaml`, `linkify-it`, `nanoid`, `postcss`, `qs` and `undici`,
  every one a patch or minor. **No output byte moved** — `describe()`, `lint()` and every storey's
  SVG across all 30 shipped examples (95 artifacts) are SHA-256 identical before and after, with the
  sweep proved able to fail first. `hono`/`@hono/node-server` reach the tree only through
  `@modelcontextprotocol/sdk`; `packages/mcp`'s own manifest is byte-unchanged, so **no shim version
  bump is due** — and those code paths are unreachable anyway, the shim being stdio-only.

  The seven that remain are recorded in `docs/backlog.md` 3.1 with why, and one of those reasons is a
  correction: **the `vitest` 5 major will not clear the `esbuild` advisory.** It has two nodes, and
  the one npm's `fixAvailable` does not name is **tsup's** `esbuild@0.27.7` — `tsup@8.5.1` pins
  `esbuild ^0.27.0` and cannot reach the fixed `0.28.1`. Both `esbuild` advisories are against
  `esbuild serve`, a dev server tsup never starts.

### Documentation

- **New backlog items G.12 and G.13.** G.12 is the language gap behind `relational.arch`’s four
  remaining warnings, with the two obvious workarounds measured and rejected: a cased `opening` on
  a wall-free boundary trades `W_ROOM_DISCONNECTED` for `W_OPENING_OFF_WALL`, and `let`-hoisted
  dimensions with the walls written as arithmetic fix a size change while a change to a
  *relational* clause silently moves nothing. G.13 records that G.6’s own table was stale — the
  corpus carries **five** examples with an unaddressed warning, not three: `tiny-house`
  (`W_PATH_TOO_NARROW`, which post-dates the entry, having been turned from a false clean into a
  true report by the item-5.8 fix in 1.33.0) and `materials` (`W_SCALE_OVERFLOW`).
## [1.33.0] - 2026-09-03

**Twelve silent wrong answers.** Every defect here was the compiler giving a confident, wrong
answer rather than failing visibly — a plan going clean as its obstruction grew, a round-trip
returning a different building, a symbol drawn the wrong way round with every number right, and a
nav grid measuring a building it was not drawing. One new advisory code, two new `describe()`
keys, no removals.

Twelve defects from `docs/backlog.md`. Most made a machine-readable answer quietly **wrong** rather
than visibly absent — the direction a reader never catches by eye. No language change: no new
keyword, no new `E_*`/`W_*` code, nothing removed from the public surface.

**Three drawings move in total, each for a stated reason.** All 30 shipped examples were compiled
under v1.32.0 and under this tree and SHA-256 compared: `furnished-flat` (its source gained a
`range_hood` and a `mirror`), and `clinic` and `terrace-row` (each mirrors a placed component
containing a handed fixture — three `desk`s and two `bed`s, five of the 74 fixtures drawn across the
placed plans, identified by element id rather than by eye). Every other drawing is byte-identical —
so the circulation rewrite, which corrected every furniture-derived clear width by 600 mm, moved not
one pixel of anything.

### Fixed — silent wrong answers

- **The nav grid rasterised every CURVED wall as its chord** (backlog G.5), which is not a coarser
  shape but a wall in a different place. A closed drum — two semicircular `arc` edges sharing
  endpoints — became **a bar along its own diameter**, so a route could walk through 1200 mm of
  masonry while the round room inside was severed into two caps. The corpus carried the signature:
  `hexagon-pavilion` measured its three *south* galleries and silently dropped the three *north* ones.
  **Every curved plan had a circulation model that disagreed with its own drawing**, including
  everything measured on one — and where a curve did not happen to sever a route, nothing signalled
  it at all: `library`'s `r_ref` walk moves 800 mm on this fix, with no room dropped, no diagnostic
  changed and no drawing moved. That class of defect has no gate; it is filed as backlog G.11.

  The reporting gap it surfaced through is closed too. `describe --json` omitted **23 of 185 rooms**
  from `.circulation.rooms[]` with nothing said; it now emits `circulation.unmeasured[]` —
  `{ roomId, reason }` from a closed set — so the invariant is **totality**: every room appears in
  exactly one of `rooms[]`, `blocked[]`, `unmeasured[]` whenever circulation exists. Not reported as
  `blocked`, which means *sealed by furniture*, a defect with a piece to move. 23 silent → 2, and
  those two belong to a plan with no entrance at all.

- **`anchor <corner> flush` resolved a position that depended on STATEMENT ORDER** (backlog G.1).
  Where a thin partition shares a room edge's centreline with a thicker shell, both walls cover the
  full edge, so a largest-overlap tie-break fell through to declaration order — swapping two `wall`
  lines moved the piece 75 mm and turned a clean plan into a `W_FURNITURE_WALL_COLLISION`. The
  collision check was **correct**; the position was wrong. A room edge is a *centreline* and more than
  one wall can sit on it, so the face is a property of the **solid** at that edge, not of whichever
  segment a tie-break picked.

### Added

- **`W_DOOR_NEAR_CORNER`** (backlog 4.2) — a door leaving less wall between its jamb and a corner than
  the wall is thick. The drawing was always correct, which is why it was first mis-diagnosed as a
  rendering fault; at page scale the sliver reads as a chamfer, and its returned face has nowhere to
  carry a frame and architrave. **The threshold is the wall's own thickness**, the only length
  intrinsic to the wall being measured, so it needs no new constant and self-scales. On a curve the
  nib is an **arc length**, not a chord. No machine fix is offered, and narrowing the leaf is refused
  by name as constraint-laundering.


- **A piece drawn through a CURVED wall linted clean** (backlog 3.15). `wallIntrusionDepth` measures
  in a wall segment's own frame, which has no meaning on an arc — the across-wall direction turns
  along the run — so it declined any arc-bearing segment outright. It now measures, in closed form
  and without tessellating: a `t`-thick wall on an arc of radius `R` is the **annular sector**
  restricted to the arc's own sweep, so the across-wall axis is the **radius** and the along-run axis
  the **angle**, and both questions the straight branch asks carry over unchanged. The arc's
  tessellated band is a *drawing* artifact whose facet count is a rendering decision — the same
  reason a circular room's area is exact rather than the 48-gon the grid layer draws — so the
  measurement must not depend on it. `repair` gains no push direction: a curved wall still declines,
  now naming a radius rather than a normal, which the lint rule's widening makes mandatory rather
  than optional. No shipped example changes a single diagnostic.

- **A mirrored `place` drew the wrong-handed symbol** (backlog 5.4) — a left-handed sofa in a
  right-handed wing, every number right and the picture wrong. The survey is the finding: **19 of the
  83 catalogued families are handed**, not one, and chirality is **footprint-dependent** —
  `counter`, `fridge`, `upper_cabinet`, `hedge` and `motorcycle` are handed at some aspect ratios and
  symmetric at others, because their detail is tiled and the tile count comes from the aspect. A
  per-family flag therefore *cannot express the truth*, so chirality is **derived**: the glyph is
  reflected and the reflection kept only when it is a different drawing, measured at the finest
  precision any backend serializes, so *symmetric* means exactly *would emit the same bytes*. The
  flip lives in `transformElement`, per ADR 0016, XORed so a nested reflection composes back to the
  identity; `mirror x` and `mirror y` differ only in the derived quarter-turn.

- **Plan JSON re-emitted a resolver-derived position as an authored one** (backlog G.4), which `grid`
  then re-snapped — so the plan that came back was not the plan that went in. The authored form was
  not recoverable after `resolve()` (its `inset`/`segment`/`offset` are expressions), so the clause is
  now recorded during resolution and emitted **alongside** the resolved coordinates: the round-trip
  re-*derives* the position and there is nothing left to re-snap. `against wall` was affected too and
  is fixed; relational rooms, `strip` and opening attachment are not, because those are still snapped
  at resolve time and re-emitting a snapped value is idempotent.

  **Schema compatibility, measured with ajv rather than reasoned:** backward-compatible, and
  forward-incompatible for exactly one key. `additionalProperties: false` sits on the furniture
  **item** as well as the top level, and the break is **`flush` alone** — every other placement key
  was already *declared* in the published 1.32.0 schema (declared but never emitted). A consumer
  pinned to 1.32.0 rejects payloads for plans using `anchor … flush`: 12 of the 30 shipped examples.

### Fixed — rules that refused correct drawings

- **`W_FURNITURE_OVERLAP` had no notion of a piece above the cut plane** (backlog 5.7), so two of
  v1.32's own correct drawings warned: a `range_hood` over the hob and a `mirror` over the basin.
  Both had been **removed from `examples/furnished-flat.arch` rather than nudged somewhere false** —
  the furniture flagship was missing two correct drawings because of a rule. Both are now restored.

  The rule asks one three-valued question of the catalogue — `cutPlaneLayer()` →
  `underlay | body | overhead` — instead of comparing two flags: two pieces can only collide when
  they sit on the same side of the plane the drawing is cut at. That also settles, for free, the pair
  neither flag's own documentation covered — a rug with a wall cabinet over it. The test stays on the
  **pair**, so two rugs still warn and so do two wall cabinets.

  **The consumer sets deliberately differ**, which is the point of not making this `underlay` spelled
  backwards: an overhead piece is exempt from the overlap rule but is **kept as an obstacle by both
  walkability grids**, because a rug is walked *on* while a wall cabinet is not walked *under* (a body
  is 1700 mm; a wall unit's underside is ~1400). `solidFurniture()` is therefore untouched, so the
  three `buildNav` callers cannot diverge over a per-call-site exemption. The clearance rule gets no
  new arm on purpose — every overhead family is also `requiresWall` and already skipped — and a test
  pins that premise, so a future ceiling-hung family turns it red.

- **`W_PATH_TOO_NARROW` went CLEAN as the obstruction grew** (backlog 5.8) — the failure direction
  a reader never catches by eye. Deepening one cabinet in `examples/furnished-flat.arch` took the
  plan from "squeezes to 300 mm" through "100 mm" to **clean**. Three independent defects, and the
  backlog entry named the cause of none of them:

  1. **The false clean.** An unreachable room was `continue`d out of the circulation facts, and the
     rule iterated exactly that array — so a room sealed by furniture left the rule's domain and
     warned about nothing. `W_ROOM_NO_CLEAR_PATH` did not catch it either: at 500 mm the whole plan
     returned **zero diagnostics of any code**. The rule now walks rooms in source order and reads
     `circulation.blocked`; a plan with nothing blocked emits byte-identical diagnostics in
     identical order.
  2. **The number was one body diameter short — on every plan ArchLang has ever measured.** The
     clearance distance transform is seeded on body-radius-eroded cells, so its hop count is a
     body *centre's* freedom, and that was being read as a width.
  3. **The threshold carve tried an opening's centre and stopped.** A cabinet whose halo just missed
     the midpoint left a one-cell doorway; a **deeper** cabinet fell through to a fallback that
     opened the whole threshold. *The plan with more furniture measured wider.*

  **The reported width is measured, not fabricated.** A sealed room has no widest-path reading, so
  the model re-runs the grid with a descending body radius and reports the widest way in — paid only
  when something is sealed. "Seals every way in / 0 mm" is now reserved for a genuine zero.

  **Two shipped examples gain a warning**, both true positives verified from source coordinates:
  `furnished-flat`'s Kitchen and `tiny-house`'s Wet room, each sealed at 400 mm against a 700 mm
  minimum. Nothing loses a warning; no `ok` flag or exit code moves anywhere in the corpus.

- **Plan JSON silently dropped `dims auto`** (backlog G.3). The setting lived on the resolved
  plan as `ir.autoDims` with no field in `PlanJson`, so `planJsonToArch` never re-emitted it and
  a round-tripped plan came back without its dimension chains. On a plan with no `paper` the
  drawing extent **is** the reference dimension, so losing the chains rescaled every line weight
  and moved the whole title-block band — with **no diagnostic**. Bisected to that one clause;
  three shipped examples were affected, `garden-loft`, `one-room` and **`laneway-house`, the
  signature plan**, the last previously unreported. `dims_auto` is projected **only when
  declared** (the `site` rule), so every pre-existing payload is byte-identical, and
  `AUTO_DIMS_MODES` is interpolated from `src/ast.ts` into the type, the validator and the
  schema rather than retyped into any of them.

  **Schema compatibility, measured with ajv rather than read off the text:** the change is
  backward-compatible but **not forward-compatible**. Every existing document still validates.
  A document the new `planToJson` produces *from a plan that declares `dims auto`* is rejected
  by the published 1.32.0 schema, because the top level is `additionalProperties: false` — so a
  consumer pinned to the old `schemas/plan.schema.json` will refuse payloads for exactly the
  plans this fixes. Plans without `dims auto` emit no key and stay valid under both.

- **`arch compile --json` with no `-o` wrote files nobody asked for** (backlog G.2). `--json`
  requests a structured result on stdout and no `-o` names an output file, yet `compile` still
  dropped `<stem>.svg` — and one `<stem>.L<n>.svg` per storey — beside the source. That is the
  shape of a scripted "just check it compiles" loop, and it littered this repo's own `examples/`
  during the v1.32 integration. It now writes nothing, and says so positively: **`written: false`**
  takes the slot `output`/`outputs[]` occupied, while `bytes` still reports the size of the render.

  The rule is one predicate at two call sites, applied uniformly across every branch — clean plan,
  multi-storey fan-out, and a broken plan under `--error-svg` — because a split rule would be more
  surprising than the behaviour it replaced. Everything that *names* a target is untouched:
  `-o <file>` writes, `-o -` streams, the no-flag default still writes `<stem>.svg`, and
  `preview`/`batch`/`md` are unaffected.

### Changed

- **`describe --json`'s circulation numbers move on 23 of the 30 shipped examples**, and this is a
  correction rather than a regression: every furniture-derived `bottleneckClearWidthMm` had been one
  body diameter (600 mm) short, and walk distances fall or stay equal because the threshold fix gives
  routes strictly more options. A field-level diff confirms **only** circulation fields changed — no
  room, area, adjacency, opening, freedom or totals value moves. `circulation.blockedRoomIds` did not
  exist in a release, so nothing published changes shape; the field ships as `circulation.blocked`,
  an array of `{ roomId, widestWayInMm }`.
- **`arch watch … --json` with no `-o` now re-reports on each save instead of re-writing
  `<stem>.svg`.** `cmdWatch` re-enters `cmdCompile`, so the rule above reaches a second command.
  Pinned by two live end-to-end cases rather than left to follow by construction — `watch` did
  not watch at all for twenty-five releases precisely because nothing invoked it end to end.
- **`--error-svg` is inert in exactly one combination** (`--json` with no `-o`): the card is
  rendered, so `bytes` is real, but nothing is written and the bytes are **not** smuggled into the
  payload. Emitting them there was weighed and rejected — the `--json` envelope reports facts
  about a render and has never carried content, so an unbounded content key appearing only when
  no `-o` was given would make the error path the sole exception to a deliberately bounded
  envelope. Pass `-o <file>` to get the image. The clause is declared per-command, since the
  sentence is false for `preview`/`batch`/`md`.
- Note for consumers of `compile --json`: the payload has **never** carried the drawing — `output`
  is a path and `bytes` a count — so the above removes one accidental route to the bytes. The
  deliberate routes are `-o <file> --json` and `-o -`, both now in the manifest's worked examples.
  It also makes the agent spec's long-standing `# stdin, no temp file` claim true for the first
  time.

### Tests

- `test/plan-json.test.ts` no longer **samples** the corpus, which is why a lossy clause hid for
  so long: every `examples/*.arch` either round-trips or sits in `CANNOT_ROUND_TRIP` with a reason
  **and a `proof` regex asserted to still match the file**, so an exclusion cannot rot into
  decoration. Non-vacuity is proven by reverting the emit line (7 tests fail). One exclusion is
  labelled a **defect rather than a design boundary**: `two-bed.arch`, where `planToJson` re-emits
  a resolver-derived position as an authored `at (x,y)` that `grid` then re-snaps.
- `test/cli.test.ts` gains an 8-case file-writing suite asserting **both** directions with
  `readdirSync` listings — it previously asserted nothing about side effects in either direction.

## [1.32.0] - 2026-08-28

**The furniture catalogue.** v1.28.0 gave every fixture word a symbol; this release makes every
one of those symbols a drawing. Twenty-six new families take the catalogue from 57 families and
96 words to **83 and 129**, and **fourteen symbols that already existed were redrawn** — the ones
that still read as a rectangle with a line in it, several of which were not distinguishable from
each other. No new keyword, no new `E_*`/`W_*` code, nothing removed from the public surface: a
fixture category is DATA, and this is the catalogue growing, not the grammar.

**Three behaviour statements to make plainly.** (1) **`describe()` and `lint()` do not move.**
Held SHA-256 identical, example by example, across all **30** shipped plans against the v1.31.0
release commit — 24 drawings changed, **0 summaries and 0 diagnostic sets** — so the net lint
change across the shipped examples is zero and no `arch describe --json` consumer sees a
different byte. (2) **Only the furniture layer moved.** The diff over the twenty committed
example SVGs is 825 changed lines across 18 drawings, every one attributed to a CAD layer:
**692 on `A-FURN`** and **133 on `A-ANNO`**, the latter being the legend swatches, which are
drawn from the same symbols. No `<text>` element moved, position included, so no room label,
area, dimension, schedule row or legend row shifted. (3) **`island` is no longer `symmetric`**
— a data correction, not a behaviour change, since `orientationMatters` is
`(requiresWall || directional) && !symmetric` and an island is neither, so it still derives no
rotation and still never trips `W_FIXTURE_BACK_TO_ROOM`.

### Added — twenty-six fixture families across five domains

Each is one `FIXTURE_FAMILIES` row plus one `CATALOG` entry plus a draw function — never a new
element, never a `switch` arm. All twenty-six are appended in one block at the **end** of the
table, never slotted in beside their domain neighbours, for the one reason that table has: its
order **is** the legend's order, so slotting `dresser` in beside `wardrobe` would re-order the
legend of every shipped plan that draws a robe.

- **Bath** — `bidet` (400 × 700, wet, 450 mm clearance), `urinal` (400 × 350, wet, 450 mm) and
  `mirror` (900 × 50). A bidet is a WC with no cistern: a small tap block at the back where a WC
  has a full-width tank, and a waste on the bowl centre. A urinal is the only symbol in the
  catalogue drawn as **half** a shape — a wall-hung urinal has no back, so the chord across the
  top of its bowl is the wall face and the symbol runs to the very edge of its footprint. A
  mirror is the glass with five 45° reflection ticks, the one mark that survives being eighteen
  times longer than it is deep.
- **Kitchen & utility** — `laundry_sink` · `laundry_tub` (600 × 500, wet, 600 mm clearance),
  `water_heater` · `boiler` (600 × 600), `range_hood` (900 × 500), `microwave` (500 × 400) and
  `bar_counter` (1800 × 600). A laundry tub is one deep double-rimmed bowl against the kitchen
  sink's pair. A water heater is the cylinder in plan with two pipe ticks to the wall — the pipes
  are what make it a service rather than a `fire_pit`, and are why it is not `symmetric` though
  its outline would be. A range hood is drawn **entirely dashed**. A bar counter derives **one
  stool per ~1.2 counter-depths of run**, capped at eight, so an 1800 mm bar draws four and a 4 m
  bar draws eight.
- **Bedroom** — `bunk_bed` (the lower mattress with its pillow at the head, the upper deck
  **dashed** over it, and the ladder rungs at the foot), `crib` · `cot` (carcass, mattress and
  the rail bars down both long faces, read off the footprint's own long axis), `dresser` ·
  `chest_of_drawers` (the drawer band, its splits and three handles, all on the room side) and
  `vanity` · `dressing_table` (the mirror band **dashed** at the wall side, stool in front).
- **Living & dining** — `fireplace` (the chimney breast with the firebox cut into its *room*
  face), `radiator` (fins ticked across the depth at a clamped pitch), `sideboard` · `buffet`,
  `loveseat` · `sofa_2`, `chaise` (a back down one long side and a raised head — the asymmetry
  is the symbol), `tv` (wall-mounted: a bracket and a panel), `coat_rack` and `shoe_cabinet` (a
  tilt line per door, leaning toward the room).
- **Office & misc** — `meeting_table` (the `dining_table` rule — the footprint includes its
  chairs — with an eased top and **ring** seats), `reception_desk` (an L counter with the chair
  inside the L), `filing_cabinet`, `locker`, `pool_table` (six pockets, the two middle ones found
  off the footprint's own long axis) and `treadmill`.

Five decisions worth stating rather than reading off the rows:

- **Six of the eight kitchen-and-bath families are `requiresWall`**, which is that flag's home
  ground after the outdoor tranche had to argue its way out of it:
  `bidet`/`urinal`/`laundry_sink`/`water_heater` are plumbed, and `mirror`/`range_hood` hang off
  the fabric by definition — the `upper_cabinet` case, not the plumbing one. `microwave` and
  `bar_counter` are `directional` instead: both have an unmistakable front, neither needs a pipe,
  so a bar floated in an open-plan room raises nothing.
- **`fireplace` and `radiator` are `directional`, not `requiresWall`**, even though both are
  plainly serviced. Neither can be flagged without warning on a normal drawing — a radiator is as
  often fed from the floor as from the wall and lives under a window, and a free-standing stove
  mid-room is a plan someone drew on purpose. `requiresWall` keeps its single meaning: **services
  and nothing else**. None of the eighteen living/bedroom/office families carries it.
- **`loveseat` and `chaise` are NOT `directional`**, for the reason `sofa`, `chair`, `bench` and
  `outdoor_chair` are not: seating is arranged, not installed.
- **`tv` is a separate kind from `tv_unit` rather than an alias.** 80 mm of panel and 450 mm of
  console are different amounts of floor, and a plan that draws the first where the second
  belongs has taken 370 mm of walkway away.
- **The dashed outline is now the drawing's convention, not one glyph's.** It means *above the
  cut plane*, and four fixture symbols use it — the wall cabinet, the range hood, a bunk bed's
  upper deck and a vanity's mirror band — alongside `roof`, `void` and the outdoor `pergola` and
  `shed` ridge, all through one `dashedPattern()` helper.

`clearanceMm` is set for exactly four of the new families: `dresser`, `vanity` and
`filing_cabinet` at 600 mm (a drawer or a chair) and `treadmill` at 900, the largest figure in
the catalogue and the one thing a gym plan can be wrong about in a way that matters.

`src/elements/glyph-lib.ts` gains `easedRing`, moved **verbatim** out of `glyphs-living.ts` now
that the reception counter is its second caller, and `drawSofa`'s body becomes a
`sofaBody(r, g, divisions)` in that module that `drawLoveseat` shares — also verbatim. Every
shipped sofa and the L-sofa keep their exact bytes, which is what verbatim buys.

### Changed — fourteen fixture symbols redrawn

Primitive counts are measured at three footprints (900 × 900, 2400 × 700, 1800 × 600), because
several symbols read their own aspect and draw a different piece of equipment either side of a
threshold rather than inventing one answer that is wrong for half the plans.

| Kind | Was | Now | What it gained |
|---|---|---|---|
| `island` | 2 | 7 / 9 | an eased worktop, a seating overhang with cabinet ticks under it, and **by aspect** a hob (four burners, at 1.8 or over) or a sink bowl at one end. It was a slab nosed on all four sides, which is a box inside a box |
| `upper_cabinet` | 2 | 3 / 5 / 6 | a door split per 600 mm module — guarded exactly as the counter's division ticks are, so a legend swatch degrades to the plain outline — and a hinge tick at each end of the back edge. A dashed empty rectangle on a plan is a `void`; this is now cabinetry |
| `dishwasher` | 3 | 7 | two basket lines across the tub and a door leaf with its control strip and handle, replacing a dial in the middle of a box, which is a washing machine's drawing |
| `oven` | 4 | 8 / 12 | three knobs on the back edge, a door seam, a window and a handle bar; **a footprint of aspect 1.6 or over is a range** and gains four burners |
| `fridge` | 4 | 5 | a door face line, a handle **bar** rather than a stub, and a compartment split placed by aspect — down the width of a side-by-side, across the depth of an upright |
| `washer` | 4 | 7 | a control panel across the back with two knobs and a white **porthole** at the drum's centre. `dryer` is untouched and keeps its three chords: the two are the same box at the same size and now differ by more than a circle count |
| `coffee_table` | 2 | 6 / 7 | a generous corner radius, four legs, and a tray line across it past 1.6 : 1 |
| `table` | 2 | 6 / 7 | square corners, four legs, and a board line **along** its length past 1.6 : 1 |
| `stool` | 2 | 3 | the pedestal foot, as a third **concentric** circle |
| `bench` | 3 | 7 / 8 | a clamped run of slats and a support across each end |
| `chair` | 3 | 5 | an armrest each side, and a cushion that no longer crowds its own outline |
| `tv_unit` | 3 | 6 | two drawer splits and a handle, below the shelf line, facing the room |
| `nightstand` | 3 | 6 | the lamp moved into the back third, plus a drawer front and handle at the room side |
| `desk` | 3 | 7 | a drawer pedestal with two drawer lines, and the cable grommet |

`coffee_table` and `table` used to differ only by a corner radius of 0.12 against 0.08 on the
same two primitives, which is not a difference a reader can see; `chair` was a box with a line
across it; `desk` was a `table` with a rule; `washer` and `dryer` were the same box at the same
size. Each pair is now told apart by construction rather than by decoration.

**The stool's third circle is concentric on purpose, and the obvious alternative is wrong.** A
ring of three or four foot dots maps onto itself as a *set* under a quarter-turn while each node
lands where its neighbour was — so the SVG bytes would move for a drawing nobody can tell apart,
and `test/glyphs-living.test.ts`'s byte-identical-rotation law would fail. A circle centred on
the pivot maps onto *itself*.

**The re-bless was reviewed rather than blessed.** Eighteen of the twenty committed README SVGs,
the inline snapshots, and eleven PNG goldens moved; the diff was classified by CAD layer before
it was accepted (see the behaviour statements above). That `describe()` and `lint()` did not move
is proved rather than asserted: the committed `examples/<name>.svg` files are the compiler's own
drift-gated output, so feeding each *pre-release* drawing into the byte-identity digest bodies —
with the summary and diagnostics taken from the **new** code — reproduces all thirteen previous
hexes exactly. Only the drawing moved.

The three byte-identity law suites therefore now carry a **second pin over the summary half
alone** (`semanticDigestWith`: the same payload with the SVG removed). It is blind to the
drawing, so it survives a release like this one untouched — its values are the original v1.30.0
measurement, unchanged — and the next redraw does not have to make the argument again. If one of
*those* numbers moves, the finding is real.

### Changed — the agent spec's size cap, 28,300 → 28,600

Measured, not estimated, from the quantity the test asserts on: 27,940 → **28,191**. All 251
characters are the `furniture` line's catalogued-footprint list growing by the twenty-six new
families, every one of which has a footprint and therefore joins a list the generator
**interpolates** from `CANONICAL_FIXTURES`. The arithmetic closes exactly — 8 kitchen-and-bath
names are 71 characters plus 8 separators = 79, and 18 living/bedroom/office names are 154 plus
18 = 172. Nothing else in the document moved, which is the expected shape for a release that adds
no keyword, no clause and no error code. There is still no duplication left to trim, so this is a
raise with the growth named; 28,600 buys 409 characters of headroom, in the band the last two
raises bought.

### Fixed

- **`test/cli-manifest.test.ts`'s fixture scrape skipped any category name containing a digit.**
  Its `case "([a-z_]+)"` class has no `0-9`, so `sofa_2` — the loveseat's alias, and the first
  catalogued name with a digit — was invisible to the guard, which then reported a category
  advertised by `arch manifest` and *not drawn* while it was drawn three lines away. A
  set-equality gate that under-matches fails in the direction that looks exactly like a real
  defect, which is the worst way for one to fail.
- **`test/glyphs-outdoor.test.ts` pinned the outdoor families as the TAIL of the canonical
  vocabulary.** That was true only while outdoor was the newest tranche, and the table's own
  comment asks every later tranche to append after it — so the assertion was pinning a property
  the suite does not own. It now asserts the block is **contiguous and in order**, which is the
  property that actually protects the legend. (Both furniture tracks found this independently and
  wrote the same fix.)

### Deferred by name

- **Fixture-word completion in the VS Code extension.** The LSP completes keywords and ids but
  not the 129 category words, which is now the largest closed vocabulary a plan author has to
  remember and the one most worth offering.
- **A per-category `style`.** `style <kind> { … }` reaches the fixture layer as one kind; there
  is no way to give `tree` a different pen from `sofa`. The symbols are drawn with named line
  weights already, so the seam exists — the syntax does not.
- **An `overhead` exemption in the furniture rules** — `docs/backlog.md` 5.7.
  `W_FURNITURE_OVERLAP` has no notion of a piece that hangs above the cut plane, so the two
  correct drawings of this release's own additions raise it: a `range_hood` over the hob and a
  `mirror` over the basin. Both were therefore left out of `examples/furnished-flat.arch` rather
  than nudged somewhere false. `underlay` already solves the symmetric case from below through one
  shared predicate; the flag from above wants the same discipline and a different consumer set,
  which is a semantics change and not this release's.
- **`W_PATH_TOO_NARROW`'s reported width is non-monotonic in the obstacle's depth** —
  `docs/backlog.md` 5.8. Found while placing hall furniture in the flagship: deepening one cabinet
  from 200 mm to 600 mm takes the plan from "squeezes to 300 mm" through "squeezes to 100 mm" to
  **clean**. The false clean is the half that matters. It does not reproduce at a small plan's grid
  pitch, which points at the area-scaled nav grid rather than the rule's arithmetic.
- **Angled furniture** — `docs/backlog.md` 5.6. Every symbol is still drawn upright in its
  footprint and quarter-turned; a piece at 30° needs the footprint, the overlap rule and the
  clearance rectangle to learn about rotation together, and doing one of the three is worse than
  doing none.

### Shipped alongside

- **MCP shim `@chanmeng666/archlang-mcp` 0.2.12** — version-bump-only an eighth consecutive time
  (`git diff v1.31.0..HEAD -- packages/mcp` is empty), re-pinned to `^1.32.0`. **Two of its five
  baked resources moved**, and which two is the whole point: `spec.llm.md` and `llms-full.txt`
  carry the widened `furniture` footprint list, because the generator **interpolates** it from
  `CANONICAL_FIXTURES`, while `grammars/archlang.gbnf` and both `schemas/*.json` are SHA-256
  byte-identical to 0.2.11's. That is correct, and it is the 0.2.8 shape rather than the 0.2.11
  one: a fixture category is a catalogue entry, not a grammar token, so a constrained decoder
  pointed at the published GBNF can already emit every one of the twenty-six new words. The bump
  exists because the two documents that TEACH a model which words have a symbol did move, and
  because the dep range must be re-pinned — an unbumped manifest edit silently never publishes.
- **VS Code extension `ChanMeng.archlang` 0.21.0** — dep range `^1.32.0`, rebundled against the
  1.32.0 core, so hover and the fixture lint rules know all 129 category words and the twenty-six
  new families' footprints, clearances and flags. Completion still does **not** offer fixture
  words — that is this release's first deferred item, and it is now the largest closed vocabulary
  a plan author has to remember.

## [1.31.0] - 2026-08-28

**Outside the wall line.** Every previous release drew what is inside a building; this one draws
the ground it sits on, the things that stand on that ground, and the door between the two. Two
parallel tracks: `outdoor`/`fence`/`site … boundary` as drawn, measured, non-room GROUND, and 21
outdoor fixture families plus `uses garage` and the sixth door kind, `door garage`. New flagship
`examples/garden-house.arch`.

**Three behaviour changes to state plainly.** (1) **A yard is not a room.** Ground area is real and
reported — `describe --json` gains `outdoor[]`, `fences[]`, `totals.outdoor_area_m2` and
`site.lot_area_m2` — but it never enters `totals.floor_area_m2`, `rooms[]`, `schedule rooms`, the
access graph or Plan JSON, and a consumer that wants plot coverage adds the two having decided that
is what it means. (2) **The dashed-overhead convention is now settled**, by `door garage` being the
fourth thing to want it: a dashed outline means a thing above the horizontal cut a floor plan is
taken at, and every such outline now comes from one `dashedPattern()` helper. (3)
**`examples/hillside-villa.arch` changes bytes** — its garage door is the `garage` kind and its
garage room is `uses garage`; its three deliberate lint warnings are unchanged.

### Added — ground surfaces, fences and a site lot line

Three new drawing surfaces. None of them is a room, none of them obstructs anything, and
all three are additive: a plan that uses none renders, describes and lints exactly as
before, pinned by SHA-256 over the whole agent-facing surface in
`test/outdoor-byte-identity.test.ts`.

- **`outdoor [id=] <kind> (at (x,y) size WxH | polygon (x,y) …) [label "…"] [rail <edges>]`**
  — the ground a building sits on, in nine kinds: `lawn`, `planting`, `paving`, `deck`,
  `gravel`, `water`, `driveway`, `patio`, `balcony`. Each draws a **scale-aware material
  hatch over a flat tint**, on `L-PLNT` (planting), `L-SITE` (hard landscape) or
  `A-FLOR-BALC` (a balcony slab) — three CAD layers rather than one, because a CAD user
  freezes by trade. Seven new hatch patterns join the existing wall library in one shared
  table; every dimension steps off the drawing's reference dimension, so a pattern is the
  same size **on the sheet** at 1:50 and at 1:200 (`gravel`'s scatter comes from a frozen
  table, never `Math.random()` — `compile()` is deterministic).

  **A ground surface is not a room.** It is absent from `describe().rooms`, from
  `totals.floor_area_m2`, from the drawn `schedule rooms` table, from the access graph,
  from `input_graph`, from the circulation model and from Plan JSON. Its own facts are
  `describe().outdoor[]` and `totals.outdoor_area_m2`, both appended only when a plan
  declares a surface. Area is the exact shoelace on the ring spelling, and the drawn label
  sits at the ring's pole of inaccessibility — the shape, never the bounding box.

  **It obstructs nothing**, water included; that is a stated v1 simplification, deferred by
  name in `docs/backlog.md` rather than half-answered per kind. It does join the page
  bounds, which on a plan with **no** `paper` rescales every line weight exactly as a
  far-flung `column` or a `roof overhang` already does — so a site plan wants a `paper`.

  A `balcony` rails every edge with no wall along it, derived at each edge's own midpoint;
  `rail top|bottom|left|right|all|none` overrides. Under `place … rotate`/`mirror` the edge
  names are carried by their outward normals through the frame, so a mirrored wing's
  railing lands on the mirrored edges. With `legend`, each ground material used adds a row.

- **`fence [id=] [picket|panel|post] { (x,y) … [close] }`** — a posted boundary line on
  `L-SITE`, drawn above the ground fills and below the building. The style word **leads**
  (a trailing `style` word would be ambiguous with the `style <kind> { … }` statement).
  **Not a thin wall:** no thickness, no poché, it hosts no opening, it is absent from
  `describe().walls` and it joins no graph. A gate is deferred by name rather than
  approximated by letting a door host onto a fence. `describe().fences[]` reports
  `length_mm` and `closed`.

- **`site { … boundary (x,y) … }`** — the lot line, drawn as a dash-dot property line on
  `C-PROP` and the one part of `site` that draws anything or joins the page bounds.
  `describe().site` gains `lot_area_m2` (exact shoelace) and `lot_bbox`. A `site` with only
  `street`/`hemisphere` is byte-identical to before, and that law is pinned.

Nine new codes, every one a refusal rather than an approximation: `E_OUTDOOR_SIZE`,
`E_OUTDOOR_POLY_DEGENERATE`, `E_OUTDOOR_POLY_SELF_INTERSECT`, `E_OUTDOOR_RAIL`,
`E_FENCE_CURVED`, `E_SITE_BOUNDARY_DEGENERATE`, `E_SITE_BOUNDARY_SELF_INTERSECT`, plus the
advisory `W_OUTDOOR_OVERLAPS_ROOM` and `W_BALCONY_NO_DOOR`. New Theme keys `lawn`, `water`,
`paving` and `outdoorStroke` across all four palettes, with `STYLE_KEYS` rows for both
elements. Closes backlog item **P2-9**.

### Added — twenty-one outdoor fixture families

`furniture` gains a site vocabulary: **21 families / 37 names**, taking the catalogue from 36
families and 59 names to **57 and 96**, all drawn by a sixth domain module
(`src/elements/glyphs-outdoor.ts`). `tree` (`deciduous_tree`) · `conifer` (`pine`) · `shrub`
(`bush`) · `hedge` · `bbq` (`grill`, `barbecue`) · `outdoor_table` (`patio_table`) ·
`outdoor_chair` (`patio_chair`) · `umbrella` (`parasol`) · `bicycle` (`bike`) · `motorcycle` ·
`hot_tub` (`spa`) · `swing` (`swing_set`) · `trampoline` · `bin` (`wheelie_bin`) · `mailbox`
(`letterbox`) · `ev_charger` · `pergola` · `sandpit` (`sandbox`) · `fire_pit` · `shed`
(`garden_shed`) · `clothesline` (`washing_line`).

No new keyword and no new element: a fixture family is a row in `FIXTURE_FAMILIES`, a `CATALOG`
entry and a draw function, which is exactly what this is. Two conventions are specific to outdoors
and both are decisions, not defaults:

- **Nothing here is `requiresWall`.** That flag means SERVICES, and `W_FIXTURE_FLOATING`'s own
  remedy line says so ("supply/waste/venting runs in the wall"). A `hot_tub` is plumbed and is
  still set *down* on a deck, so a tub mid-terrace is the normal arrangement; an `ev_charger` is
  wired and is as often on a bollard as on a wall. Outdoors the wall is the exception.
- **Planting draws unfilled.** A canopy overhangs ground that has to keep reading through it, so
  `tree`/`conifer`/`hedge`/`pergola` carry no fill, and the pergola outline and the shed's roof
  ridge are dashed for the `upper_cabinet` reason: above the cut plane.

Five are `directional` (`bbq`, `bin`, `mailbox`, `ev_charger`, `shed`) and those same five carry a
footprint, so `against wall` needs no `size`. `outdoor_chair` deliberately is not — seating is
arranged, not installed. Ten are `symmetric`, and that claim is proved against the real
`rotateNode` rather than asserted. `bbq` is the only one with a frontal clearance (900 mm at an
open grill); the hot tub has none, because a symmetric piece has no front to measure one from.

Existing plans are unaffected: no shipped example uses any of the new words, so every committed
SVG, snapshot and golden is byte-identical.

### Added — `uses garage` and `W_GARAGE_TOO_NARROW`

A thirteenth room use. `room … uses garage` classifies a room as a garage, and a room labelled
"Garage" classifies as one from its label alone; "Carport", "Car Port" and "Parking" classify
through an *alias*, which raises the existing advisory `W_ALIAS_MATCH` asking you to pin the tag.
`garage` is appended to `USE_KINDS` and to the label classifier's emission order, so no existing
plan's `describe().rooms[].uses` array changes.

One new warning, **`W_GARAGE_TOO_NARROW`** (advisory, no machine fix — widening a room is a
geometric decision the compiler does not make): a garage whose short side is under **2700 mm per
parked `car`** is too narrow to park in. The warning quotes the width required, the width the room
has, and the shortfall. Three calibration decisions worth stating:

- **2700 mm per bay, not 3000.** A 5500 mm double garage is a normal, buildable layout —
  `examples/hillside-villa.arch` has one — and a rule that warns about it is a false positive.
- **An empty garage is measured against one bay.** A room you could not park in does not become
  sound by having no car drawn in it. `bicycle` and `motorcycle` do not occupy a bay.
- **The rule declines a POLYGON room** rather than measuring its bounding box. A box's short side
  is not a concave floor's clear width, and a measurement taken from a shape's box instead of the
  shape is the defect class this compiler has already shipped six instances of.

In Plan JSON, `garage` maps to the RPLAN `Storage` room_type (where `utility` already goes; RPLAN
has no garage category) and an explicit `uses` tag round-trips unchanged.

### Added — `door garage …`, the sixth door kind

A sectional/roller door: `door [id=] garage (at (x,y) | on <wall> at <pos>) width <mm> [wall <id>]`.
It draws a panel in the reveal, a tick at each jamb, and a **dashed overhead projection** — a
rectangle the opening's width and half that deep, capped at 1200 mm — into the room.

**It takes no clause at all**, the first kind whose `DOOR_KIND_CLAUSES` row is entirely `false`,
and each refusal is its own argument rather than a blanket one:

- `hinge` and `slide` — the leaf travels **up**, not around a jamb and not along the wall.
- `swing` — the panel parks overhead *inside the building*, and which side that is is a fact about
  the plan rather than a choice. The resolver derives it by probing one wall thickness off each
  face and asking which side has floor (the same poly-aware rule `swing into <room>` uses, so it is
  right on a courtyard and on a concave room); when neither side is a room — a garage door in a
  garden wall — it falls back to the wall's own `+normal` side, exactly as before.
- `open` — a sectional door retracts **vertically, out of the plan's cut plane**, so there is no
  intermediate position a plan can draw. A clause that changed nothing would be silent-error
  design.

`doorSwing()` returns `null` for it (so `W_SWING_OBSTRUCTED` cannot apply, as for every non-hinged
kind), `describe().doors[].kind` reports `"garage"`, `arch fmt` round-trips it, and every rule that
measures the *doorway* rather than the leaf is unchanged: it connects the same two spaces, counts
as an entrance, and its clearances measure the same opening. Under a mirrored `place` the
projection stays inside the mirrored building, because it reads `swing`, which `frame.ts` already
flips when the frame reflects.

**This settles the dash convention — half of `docs/backlog.md` item 5.5.** That item asked that
`upper_cabinet`, `roof` and `void` "agree about what dashed means before a fourth spelling
appears"; this is the fourth, and the agreement:

> **A dashed outline means a thing above the horizontal cut a floor plan is taken at.**

Everything that draws one now derives its pattern from the single `dashedPattern()` helper and sets
`lineType: "dashed"` beside it. (The three older dashed rules in `door-panels.ts` dash for a
different reason — redrawing an edge a leaf covers — and keep their own raw pattern with no named
type.) The `todo` half of 5.5, a *syntax* for saying "draw this piece overhead", is unchanged.

### Added — `examples/garden-house.arch`, the outdoor flagship

Thirty shipped examples, up from 29. A two-storey family house on a 22 × 22 m suburban lot, drawn
the way a house is actually issued: as a **site plan**, where the building is half of it and the
other half is ground. A2 landscape at 1:100, with `site … boundary`, `dims auto overall`,
`schedule rooms`, `legend` and a title block.

Twelve ground surfaces across eight of the nine kinds (driveway, front and back paving, patio,
deck, pool, two lawns, gravel, three planting beds, and a level-2 balcony), a `panel` fence round
the pool and a `picket` one along the street, a garage with `uses garage` and a `door garage`, and
15 of the 21 outdoor fixture families at their catalogued footprints with no `label` on any of them.
`describe --json` reports `outdoor_area_m2` 220.7 beside `floor_area_m2` 136.5 — the two numbers
this release exists to keep apart.

`arch validate` is clean. `--strict` reports exactly **one** warning, named in the file header as
deliberate: `W_ROOM_NOT_EQUATOR_FACING` on Bedroom 2 — on a two-band plan one bedroom takes the
street aspect, and the rule is an advisory drafting heuristic, not a daylight measurement.

Authoring it also produced a second warning that turned out to be a **finding rather than a layout
mistake**, and it is fixed in this release rather than shipped: `W_BATH_VIA_BEDROOM` on a bathroom
that opens straight off the landing, which `describe --json`'s own `doors[].between` said all along.
See the balcony-door entry under **Fixed** below and `docs/backlog.md` item **4.6**.

Also `test/v131-cross.test.ts`, the cross-feature gate neither track could produce alone (the v1.29
precedent). A `garage` door derives which side its panel parks on by probing which face has floor,
and the other track introduced a `driveway` on exactly that face — so the same door is asserted
**geometry-identical** with and without it, with a fourth case pinning the paint difference (ground
joins the page bounds, which on a plan with no `paper` rescales every line weight) so the geometry
comparison cannot be misread as a byte-identity law. And the ASCII backend's ground skip is by
LAYER NAME, so a `tree` standing on a lawn must still print while the lawn does not — asserted as a
differential in both directions.

### Changed — `examples/hillside-villa.arch`

`r_garage` is tagged `uses garage` instead of `uses storage`. `describe --json` reports
`uses: ["garage"]` for that one room; **nothing else moves** — both storeys' SVG are byte-identical
and `arch lint` reports the same three warnings the showpiece has always carried
(`W_BATH_VIA_BEDROOM` ×1, `W_ROOM_NOT_EQUATOR_FACING` ×2). The 5500 mm double garage clears
`W_GARAGE_TOO_NARROW`'s 5400 mm by 100 mm, which is the calibration above doing its job.

`d_garage` is the `garage` kind instead of `sliding … slide left` (same 3000 mm width). Measured
before and after: `describe --json` differs in exactly two places (`doors[2].kind`, on the plan and
on level 1), `arch lint` reports the same three warnings, and the drawing changes — a sectional
panel with its overhead projection where two bypass panels on two tracks used to be. The committed
`examples/hillside-villa.svg` is re-rendered accordingly.

### Changed — the agent spec's size cap, 26,000 → 28,300

`spec.llm.md` grew from 25,911 characters to **27,940**, and `test/llm-spec-drift.test.ts`'s cap
moves to 28,300 — 360 characters of headroom, comparable to the 371 the v1.29.0 raise bought. The
whole of the growth is "this language grew", which is the argument that note requires: ~1,100 for
`outdoor` (nine kinds, four refusals, two warnings, and three behavioural facts that are invisible
from the syntax and wrong if guessed), ~470 for `fence`, ~150 for `site … boundary`, +305 for the
sixth door kind, +38 for six new catalogued footprints joining the furniture line's size-optional
list, and +17 for `uses garage`.

Both element lines were written, measured and cut back **before** the raise. The note also records
something the merge itself taught: each track measured its own growth against a document that did
not yet carry the other's, so 25,911 + 1,964 + 360 predicts 28,235 while the merged generator emits
27,940. The number in the cap is the measured one.

### Fixed

- **An `outdoor` surface's name and area now join the same obstacle-aware label pass a
  room's do**, so a `dims auto` chain run across a terrace no longer sits on top of its
  label. `garden-house`'s deck (and, it turns out, its patio, which had the identical
  collision hiding behind the same missing pass) both read clean now; the pass is a no-op
  on every plan with no `outdoor` label, and `test/outdoor-byte-identity.test.ts` stays
  green. `src/label-placement.ts`, `src/elements/outdoor.ts`, `src/scene-build.ts`.
- **A balcony door no longer GROUNDS its storey.** `verticalReach`'s `grounded()` predicate
  treated any exterior door as an arrival point, so an upper storey with only a balcony
  door was "grounded" by a door that leads onto a 7 m² slab — suppressing the stair's own
  `arrivalRooms` entry and routing `garden-house`'s reachability BFS through the main
  bedroom instead of the landing, which raised a spurious `W_BATH_VIA_BEDROOM` on a
  bathroom that in fact opens straight off the landing (`docs/backlog.md` 4.6). Fixed
  narrowly: an entrance door whose outward probe — one host-wall thickness off the door's
  own centre, on the side with no room — lands inside an `outdoor balcony` is now
  discounted from grounding; every other exterior door is unaffected. A lint sweep over
  all 30 shipped examples moved exactly one — `garden-house` loses its
  `W_BATH_VIA_BEDROOM` — and `describe()`'s per-storey `access.hasEntrance` stays the
  honest, undiscounted fact that a floor has a door. `src/analyze.ts` (`levelIsGrounded`),
  `src/lint.ts`, `src/describe.ts`.
- **`A-ROOF` has been missing from the DXF LAYER table since v1.29**, so
  `examples/bungalow.arch` exported a DXF referencing an undeclared layer for two releases.
  The closure test that was supposed to catch it stayed green throughout, because its
  fixture plan had no `roof` in it and `roof` rides a pass that was already covered — a
  gate is only as strong as its corpus. `A-ROOF` and `A-FLOR-OVHD` now have rows, the
  fixture carries one of every element that sets a `layerName`, and the layer-name rule is
  widened from a hardcoded `A-` prefix to the three NCS disciplines the tree now uses.
- **The ASCII backend read ground surfaces as rooms.** It identifies a room structurally —
  a polygon on the `floor` pass — so a lawn drawn round a house printed its own name three
  times and overwrote every room's name with it. Found by looking at `-f txt` output rather
  than by reading the code; the ground is now excluded from the room and furniture passes
  alike.
- **`repair()`'s change log recorded an unrounded float while the emitted source carried
  the rounded value.** `planWrite` promises that the source repair is about to write
  resolves back to the position it reports, but it computed that position in full float
  precision while `formatPlan` prints every number through `fmt3` — so a log could say a
  piece went to `y = 1117.9999999999982` while the plan it handed back said `y 1118`. A
  consumer diffing the change log against its own plan saw a disagreement that was not
  there. **Pre-existing since at least v1.30.0** (reproduced byte-for-byte against that
  tag's `src/`), and found by `test/fuzz.test.ts`'s round-trip property, which failed on
  roughly one run in five — a flake that would have failed `prepublishOnly`, not merely a
  CI leg. Both write forms are fixed at the one place the target is planned: an absolute
  `at` is reported as the printer will write it, and an `inset` rewrite rounds the INSET
  — the number the source actually carries — and reads the position back out of the
  placement's own linear model. No second rounding rule was added; `repair.ts` reads
  `fmt3`'s output back. `src/repair.ts`, `test/repair.test.ts`.

- **Two hand-typed copies of the `uses` value set in Plan JSON.** `src/plan-json.ts` kept its
  validator's allow-list **and** `PLAN_JSON_SCHEMA`'s `uses` enum as hand-typed twelve-name
  literals. Both are interpolated from `USE_KINDS` now. This was not theoretical: adding a
  thirteenth use kind left `planToJson` emitting a document its own `planFromJson` rejected with
  `E_JSON_SCHEMA` — a round trip failing on a plan the compiler accepts, with `check:drift` green
  throughout, which is precisely the v1.26.0 defect class.

### Infrastructure

- **`release.yml` retries the MCP registry publish**, up to 6 times 20 s apart, and only that step.
  The v1.30.0 release failed there because the registry's validation of `server.json` against the
  just-published npm package 404'd on a version the same job had published moments earlier;
  `gh run rerun --failed` then succeeded with no change, which is the signature of a race. A
  genuinely bad manifest still fails loudly, two minutes later. (`docs/backlog.md` 4.7.)
- **`README_SVGS` is 20**, up from 19, and the README gallery leads with `hillside-villa` and then
  `garden-house`.

### Deferred by name

Recorded so the next reader finds a decision rather than an omission; the full text is in
`docs/backlog.md` §4.5 and §4.8.

- **Ground in the circulation model.** An `outdoor` surface obstructs nothing — you can walk on the
  lawn, and on the `water`. A pond, a gate in a fence and a stepping-stone path all want the same
  answer, so the question is one piece of work rather than a per-kind special case.
- **A curved fence** (`E_FENCE_CURVED`) — the post pitch, the panel offset and `length_mm` are all
  measured along a straight run.
- **A polygonal balcony** (covered by `E_OUTDOOR_POLY_DEGENERATE`) — the railing is derived per
  named EDGE, and a ring has no such names.
- **`outdoor` in Plan JSON** — deliberately absent, and pinned so: `planToJson` is byte-identical
  with and without ground. Adding it is a schema change and should be argued as one.
- **`dims auto` chains cross an `outdoor` surface attached to a facade.** On `garden-house` both
  storeys' exterior chains run over the paving and the balcony that abut the walls they measure —
  legible, because a dimension line is thin and the ground is a tint, but not what a drafter would
  issue. The chain offset is computed from the BUILDING's extent, and ground is not part of it; the
  fix offsets the chain past the outdoor extent of the facade it is measuring, which is a change to
  a rule every plan uses and wants its own pass rather than a release-eve edit
  (`docs/backlog.md` **4.8**).

### Shipped alongside

- **MCP shim `@chanmeng666/archlang-mcp` 0.2.11** — version-bump-only again (`git diff
  v1.30.0..HEAD -- packages/mcp` is empty), re-pinned to `^1.31.0`. Unlike 0.2.10, this one exists
  for the reason the pack-time law describes: **four of its five baked resources moved**, because
  this release does change the language surface. `spec.llm.md`, `llms-full.txt` and
  `grammars/archlang.gbnf` all carry `outdoor`, `fence`, `site … boundary`, `door garage` and
  `uses garage`, and `schemas/plan.schema.json`'s `uses` enum gains `garage` — so published 0.2.10's
  GBNF cannot DERIVE any of the new statements, and a constrained decoder pointed at it is unable to
  emit them at all. `schemas/intent.schema.json` is byte-unchanged, correctly: none of the new
  surface enters an intent contract.
- **VS Code extension `ChanMeng.archlang` 0.20.0** — dep range `^1.31.0`, rebundled against the
  1.31.0 core, so completion, hover and the lint rules know the new keywords, the nine ground kinds,
  the twenty-one outdoor fixture families and the nine new diagnostic codes.

## [1.30.0] - 2026-08-28

**"one boundary for a set of walls, and the optional dependency a drawing no longer needs"**, a
MINOR. No language change — no new keyword, no new `E_*`/`W_*` code, nothing removed from the public
surface. What changed is how a wall becomes a drawing. The three lowering paths a plan used to be
routed between — an axis-aligned rectangle boolean for orthogonal walls, a `clipper2-wasm` polygon
boolean for angled ones *when that optional dependency happened to be installed*, and per-segment
rectangles with untrimmed face lines for anything curved — are replaced by **one closed-form pass
with no dependency**, so junctions are trimmed, corners are mitred exactly at any angle, and every
opening is cut on every host: straight, angled and curved alike. See
[ADR 0018](docs/adr/0018-zero-dep-wall-joinery.md).

**Every shipped example renders different bytes**, and `describe()` and `lint()` do not move — held
SHA-256 identical across all 29 examples and every storey, measured example by example before and
after. This is a rendering change and nothing else. One new Scene primitive, `path`, carries a wall
outline with a curve in it; `ScenePrim` stays append-only and all five backends handle it.
`clipper2-wasm` moves from `optionalDependencies` to `devDependencies`, where it remains the angled
oracle for the test suite, and the `GeometryBackend` API is kept, documented deprecated, and a no-op
for rendering. `toScene` gets about 3× slower; the cost is measured, stated plainly below, and
accepted as backlog item 4.1.

Also in the tag, with no `src/` change: the examples-and-gallery refresh — a new showpiece flagship
`examples/hillside-villa.arch` (29 shipped examples, up from 28), a repaired `two-bed.arch`, a
furnishing and eaves sweep across the corpus, a re-rendered showcase, and a 19-picture README
gallery.

### Wall joinery — one zero-dependency pass for every wall

Until now a plan's poché and wall faces came from **one of three** lowering paths chosen by the
shape of the walls: an axis-aligned rectangle boolean for orthogonal walls, a `clipper2-wasm`
polygon boolean for angled ones *when that optional dependency happened to be installed*, and
per-segment rectangles with untrimmed face lines for anything curved. There is one path now, in
closed form, with no dependency. See [ADR 0018](docs/adr/0018-zero-dep-wall-joinery.md).

**Every shipped example renders different bytes.** `describe()` and `lint()` do not move: held
SHA-256 identical across all 29 examples and every storey, measured example by example before and
after. This is a rendering change and nothing else.

#### Fixed

- **Junction lines drawn inside another wall's solid.** A partition met an exterior wall and its two
  face lines carried straight on through the poché, stopping mid-hatch. Visible at every junction in
  every multi-material plan, and at every junction with a curve.
- **Loose per-segment rectangles on angled and curved walls.** An oblique or curved wall was a row of
  separate square-capped boxes; where two segments shared a corner both drew their own cap and the
  seam showed. Corners are mitred now, exactly, at any angle, and bevelled past `MITER_LIMIT · h` so
  the fill and the stroke agree about where a spike stops.
- **Openings that did not open.** Only the rectilinear boolean subtracted anything, so on an angled
  or curved wall a "doorway" was an opaque cover painted over unbroken wall, overhanging the faces
  onto the floor. `examples/hexagon-pavilion.arch`'s 1200 mm drum drew both of its face circles
  running *through* all six of its doorways. Every opening is cut on every host now — straight,
  angled and curved — with radial jambs on a curve.
- **A drawing that depended on an optional install.** Registering `clipper2-wasm` changed an angled
  plan's bytes. It cannot any more, and `test/union.test.ts` asserts that in both directions.
- **A closed curve was capped at its seam.** `wallBand` read the `close` keyword to decide whether a
  run was a ring. That keyword is what makes `segmentsOfWall` *add* a closing segment, not a
  declaration about the result — and for a curve it is unavailable, since a closed curve is written
  as the two halves it is. The drum picked up two square caps at its seam, each standing `h` proud of
  the curving face: a 100 mm step, 1200 mm tall, at 3 o'clock only.
- **The cased opening's dashed lintel lines.** Two per opening, one at each wall face. They were a
  convention borrowed from a drawing where the wall was not severed; over a real hole they re-bridge
  the gap. Removed, with no opt-in.

#### Changed

- **New Scene primitive `path`** — a start point plus line and *minor* arc edges, carrying a wall
  outline that has a curve in it. `region` is unchanged and is still what an all-straight wall set
  emits, which is what keeps every rectilinear plan on the bytes it had. `ScenePrim` is append-only;
  all five backends handle it.
- **`RenderCtx.openingsVoided` is now always `true`.** It existed because the answer used to depend
  on the shape of the plan. The field stays (append-only) and stays optional, so a hand-built
  `RenderCtx` keeps the safe opaque default. The door's and the cased opening's covers are therefore
  emitted `fill: "none"` at the wall's own half-extent, not painted at `h + wallStroke`.
- **`Runtime.backend`, `setGeometryBackend`, `getGeometryBackend` and `loadClipperBackend` are
  no-ops for rendering.** All are kept and documented deprecated in every place a reader lands.
- **`clipper2-wasm` moves from `optionalDependencies` to `devDependencies`**, where it remains the
  angled oracle for `test/joinery-oracle.test.ts`. The `webpackIgnore`/`@vite-ignore` comments and
  every bundler `external` list are unchanged.
- **`wall.bounds` measures the band**, so a plan's extent — and on a plan with no `paper` every
  derived line weight — can move at a non-right-angled corner. `segmentRectangle` square-caps both
  ends of every segment, and at a corner those caps are phantom. The extent SHRINKS at an obtuse
  corner, GROWS at an acute one up to the bevel limit, and is exactly equal at a right angle. Exactly
  two shipped examples are affected and both shrink: `gallery-l` by 61 mm each way and
  `hexagon-pavilion` by 45 × 120 mm. No rectilinear plan moves.

#### Re-blessed, every one reviewed

33 SVG snapshots, 23 PNG goldens, the 19 committed README SVGs, and the four
`test/roof-void-byte-identity.test.ts` digests. The snapshot diff was classified by primitive and
each PNG pixel-diffed against its predecessor to confirm the changed pixels land where the geometry
changed. `test/fixture-byte-identity.test.ts` and every rectilinear `test/__ascii__/*` golden did
**not** move, and that is asserted rather than assumed.

#### Performance — a measured regression, stated plainly

`toScene` gets slower. Across all 29 shipped examples and every storey, measured
back-to-back against `main`: **57.5 ms → 162.0 ms, +182%** (mean per storey 1.98 → 5.59 ms;
slowest single plan `library`, 6.75 → 16.0 ms). On the `bench` harness: OPENING_HEAVY (400
disjoint walls, 600 openings) **5.96 → 116.3 ms**, BALANCED +53%, ROOM_HEAVY +23%.

OPENING_HEAVY is the honest worst case: it is exactly what the retired axis-aligned
rectangle sweep was fastest at, and exactly what an exact split-classify-chain algorithm
cannot match. The gap is algorithmic, not constant-factor — halving the largest single
phase would recover about 11% of `toScene`.

**Accepted 2026-08-28; tracked as backlog item 4.1.** Correctness at every junction on
every shape of wall, with no optional native dependency, is worth roughly 3× a pass that
costs 5.6 ms per storey on average and 16 ms on the slowest real plan. A rectilinear fast
path was considered and rejected — one algorithm is the point of ADR 0018. The phase
profile and the directions that stay inside the one algorithm are in backlog 4.1.

#### Deferred, by name

- The **window's** cover still paints opaque at `h + wallStroke`; it has never consulted
  `openingsVoided`, so nothing about a window's drawing changed here. Bringing it to `fill: "none"`
  at half-extent is its own change, with its own golden churn.
- **DXF `LWPOLYLINE` with bulge** for curved outlines (native `ARC` + `LINE` entities today).
- **Join styles other than mitre** (round, square). `band.ts` mitres and bevels at the limit.
- **Removing the `GeometryBackend` API** — a MAJOR.
- **A near-corner lint.** Nothing warns when a door's jamb leaves less wall between it and a corner
  than the wall is thick. The nib draws correctly; it just reads as a chamfer at page scale.
  `W_DOOR_CLEARANCE` and `W_POCKET_RUN` ask different questions.

### Examples & galleries

A source-only refresh — no `src/` change, no new keyword, no new `E_*`/`W_*` code. Four parallel
tracks landed together (`feat/example-villa`, `feat/examples-homes`, `feat/examples-public`,
`feat/showcase-129`) and merged clean onto disjoint files.

- **New flagship `examples/hillside-villa.arch`** — the SHOWPIECE: a two-storey villa with an
  attached garage on one A2 sheet at 1:50, putting the whole language in one plan — `site`
  orientation, a polygon reading nook and an L-shaped master suite, a bowed `arc` bay, all five door
  kinds, a two-level `stair` shaft, a `void` over the double-height living room, a `roof overhang`,
  and a mirrored pair of ensuite bathrooms composed from one `component` (`place … mirror x`). Every
  room is reachable and every doorway clears; three `arch lint` warnings — `W_BATH_VIA_BEDROOM` ×1,
  `W_ROOM_NOT_EQUATOR_FACING` ×2 — are left in on purpose and explained in the source, so it is NOT
  strict-clean by design. 29 shipped examples, up from 28.
- **`examples/two-bed.arch` repaired** — it shipped `arch validate` `ok:false` with six warnings
  including `W_NO_ENTRANCE` (no real front door) since it entered the README front page; it now
  compiles clean, has a proper entrance, `roof overhang 500`, and is furnished throughout.
- **Furnishing sweep across the corpus**: `laneway-house` (a `rug` under the living group),
  `furnished-flat` (now on a sheet — A3 portrait, `schedule`), `bungalow` (now on a sheet — A3
  landscape, `schedule`), and light-to-full furniture passes on `museum`, `aquarium`, `gallery-l`
  (also tried against `theme presentation`), `library`, `transit-hall`, `clinic`, `accessible`,
  `relational`, `themed`, `materials`.
- **Eaves (`roof overhang`) added** to `tiny-house`, `courtyard-house`, `townhouse` (top storey) and
  `two-storey` (L2).
- **Showcase re-rendered under v1.29.0**: all ten `docs-site/public/showcase/*.png` and
  `docs/showcase.md`'s numbers refreshed against the current compiler (e.g. `tweet-house` now 290
  bytes, `railroad-apartment` now 14 warnings) — the drawings had rotted behind the roof/void and
  furniture-glyph releases.
- **README gallery restructured**: `hillside-villa` leads as the hero drawing; `two-storey`,
  `tiny-house`, `gallery-l`, `museum` and `materials` join the picture gallery (none had an image
  before); `README_SVGS` grows from 13 to 19 entries, all pinned bidirectionally against the README's
  own `<img>` tags by `test/example-svgs-drift.test.ts`. Every changed example's playground `#z=`
  permalink was regenerated across the docs.
- **Playground**: a new leading "Showpiece" preset group (Hillside Villa) and the previously-missing
  "Furnished Flat" preset (Homes group); `DEFAULT_EXAMPLE` is now Hillside Villa, was Laneway House.
- **Docs site**: `docs-site/examples.md` opens with a new "The whole language on one sheet" section
  for the villa, ahead of "Start here"; the homepage's `SheetGrid.vue` grows a sixth sheet card
  (A-101, "The whole language on one sheet") and its "Reads its own plans" card renumbers to A-106.
- **Test-suite consequences worth reading, not just re-blessing**: `two-bed.arch` moving off
  `W_NO_ENTRANCE` and gaining a `roof` broke three pins that had quietly assumed it would never
  change — the corpus-wide `W_NO_ENTRANCE` list (`test/lint.test.ts`), the "no modeled entrance"
  fixture for the circulation-overlay suite (`test/overlay.test.ts`, now an inline door-free plan
  instead of a real example), and the Plan-JSON round-trip suite (`test/plan-json.test.ts`, moved to
  `attached.arch` — `roof`/`void` are deliberately absent from the JSON projection by design, so a
  plan using either can never round-trip byte-identically). `courtyard-house.arch` gaining its own
  `roof overhang` retired it from `test/roof-void-byte-identity.test.ts`'s baseline set (it no longer
  qualifies as "uses neither"); `gallery-l.arch` takes its slot as the CONCAVE-polygon representative.
  Furniture landing under two room names — `museum`'s cafe, `relational`'s kitchen — is a correct,
  asserted relocation in `test/label-placement.test.ts`, not a regression. `test/vocabulary-equivalence.test.ts`'s
  corpus pin gained `hillside-villa.arch`'s 20 rows (11 on the ground floor, 9 upstairs). While
  investigating the Plan-JSON round-trip fixture, found that `examples/garden-loft.arch` and
  `examples/one-room.arch` do **not** round-trip byte-identically through `planToJson`/`planFromJson`
  today — filed as a backlog item rather than silently worked around.

### Shipped alongside

- **MCP shim `@chanmeng666/archlang-mcp` 0.2.10** — version-bump-only (`git diff v1.29.0..HEAD --
  packages/mcp` is empty), re-pinned to `^1.30.0`. Of its five pack-time-baked resources **none
  moved**: `spec.llm.md`, `llms-full.txt`, `grammars/archlang.gbnf` and both schemas are
  byte-identical to v1.29.0's, correctly so, because this release changes no language surface. The
  bump exists to keep the shim's declared core range and its published version in lockstep with a
  core whose *rendering* moved, which is what a host gets when it resolves `^1.30.0`.
- **VS Code extension `ChanMeng.archlang` 0.19.0** — dep range `^1.30.0`, rebundled against the
  1.30.0 core (the extension bundles the core at build time, so a stale bundle would ship the old
  three-path lowering to every hover and diagnostic).

## [1.29.0] - 2026-08-26

**"two drawing-only elements, four furniture families, and one word for a thing you stand on"**, a
MINOR. Two independent tracks: `roof` and `void` — elements that draw and do nothing else — and four
new fixture families carrying one new piece of catalog semantics, `underlay`. Nothing is removed or
renamed, no `Theme` key is added, and **no existing plan changes bytes unless its own source gained
one of the new statements** — three of the 28 shipped examples take up the new syntax, and the other
25 render byte-identically to what `@chanmeng666/archlang@1.28.0` renders. The diagnostic catalog
grows from 74 errors to 82; the 42 warnings are unchanged.

### Added — `roof`, the eaves projection line

```
roof overhang <mm> [wall <id>]
roof polygon (x,y) (x,y) (x,y) …
```

One dashed outline of what oversails, on the `A-ROOF` CAD layer. **Drawing-only**: it adds no
`describe()` key, no lint rule and no schedule row, and `planToJson` is byte-unchanged by it — but
it *does* contribute to the drawing extent (see the bounds note below).

`overhang` offsets a **closed** wall ring outward by `thickness/2 + <mm>`, mitred in closed form
(line–line intersection, orientation from the shoelace sign), so it is exact at any angle and on
either winding. The ring is the named `wall`, else the plan's single closed `exterior` wall. It
**refuses rather than approximates**, with seven catalogued codes:

| Code | Raised when |
|---|---|
| `E_ROOF_AMBIGUOUS` | no closed `exterior` wall, or several — name one, or use `roof polygon` |
| `E_ROOF_WALL` | `wall <id>` names a wall that is unknown or not `close`d |
| `E_ROOF_OVERHANG` | the projection is zero or negative |
| `E_ROOF_CURVED` | the ring has an `arc` edge — the offset of a curve is deferred, so state the outline instead |
| `E_ROOF_SELF_INTERSECT` | the offset ring crosses itself (an overhang wider than a re-entrant notch) |
| `E_ROOF_POLY_DEGENERATE` | `roof polygon` has fewer than 3 effective vertices |
| `E_ROOF_PLACEMENT` | `roof` written inside a `component` body |

### Added — `void`, a hole in this storey's floor plate

```
void [id=<name>] at (x,y) size <W>x<H>
```

A stair well, an atrium, the gallery over a double-height room. Drawn as the conventional dashed
rectangle crossed by both diagonals, on its own `A-FLOR-OVHD` layer (AIA's overhead/open floor
layer), so a CAD user can freeze the voids without freezing the furniture. `E_VOID_SIZE` on a
non-positive size; rectangle-only in v1 — a polygonal void is deferred by name, not silently.

Three semantics worth stating, because each could have gone the other way:

- **It obstructs circulation, with its walkable halo suppressed on every edge.** You cannot walk
  across a hole, so its cells are blocked — but you can stand at the railing, so the body-radius
  halo is lifted on all four sides. That is the same `VerticalObstacle.open` mechanism a stair's
  entry edge already uses; blocking the approach too would report a landing beside an atrium as
  unreachable.
- **It does NOT subtract from the containing room's area.** A room's area is its floor area, and it
  is the one number `describe()`, `schedule rooms` and the drawn area label all report. `describe
  --json` gains a `voids[]` key (`id`, `at`, `size`, and the `room` whose floor holds the opening's
  **centre** — through the poly-aware containment test, never a bounding box) so a consumer needing
  the net figure can subtract it. **Area subtraction under a void is deferred by name.**
- **It rides the `furniture` render pass**, so the label-relocation post-pass already treats it as
  something a room name must not sit under — no new rule needed for that.

### Added — four furniture families, and the `underlay` mechanic

`rug` (`carpet`), `sofa_l` (`corner_sofa`), `piano` (`grand_piano`) and `sun_lounger` (`lounger`).
`sofa_l` is the only one with a catalogued footprint (2600 × 1600, the whole bounding rectangle of
the L); the other three carry none on purpose — a rug has no conventional size, and deriving a
`piano`'s rotation from a wall would face its keyboard into the wall.

**`underlay` is the new catalog flag**, and the rug is the whole reason for it: a piece that lies
flat on the floor, that other furniture stands on and people walk over. **One predicate,
`solidFurniture()`, is shared by all four consumers**, so the overlap rule, the clearance rule and
the two walkability grids can never disagree about what a rug is:

- `W_FURNITURE_OVERLAP` skips an underlay ⇄ non-underlay pair (a sofa on a rug is the arrangement,
  not a collision). **Two rugs overlapping each other still warn.**
- `W_FURN_CLEARANCE` never counts an underlay as blocking a fixture's frontal use-space.
- The nav grid (`analyze/circulation.ts`) and the per-room flood fill (`analyze/occupancy.ts`) both
  drop it from their obstacle list, so a rug across the only route into a room does not seal it off.
- `W_FURNITURE_WALL_COLLISION` deliberately **still** applies — a rug drawn through a wall solid is a
  drawing error whatever you can walk on.

The rug is also the only symbol drawn with **no fill at all**, so paint order cannot matter: a rug
written after the sofa standing on it still cannot hide it.

### Changed — examples whose bytes moved

Exactly three, each attributed to its own source edit before its snapshot and golden were re-blessed:

- **`examples/bungalow.arch`** gains `roof overhang 600`. Its one new element is an `A-ROOF` polygon
  at `-700,-700 12700,-700 12700,9200 -700,9200`; every other layer's element count and every
  geometry coordinate are unchanged, and the source with that single line removed renders
  **byte-identical** to the previous release.
- **`examples/two-storey.arch`** gains `void id=gallery` on level 2. **L1 is byte-identical**; L2
  gains exactly three elements on `A-FLOR-OVHD` and its A3 sheet does not re-fit.
- **`examples/furnished-flat.arch`** takes up the four new families (and `examples/lib/furniture.arch`
  grows to match): +32 elements on `A-FURN`, viewBox unchanged. Its lint goes from three
  `W_FURNITURE_OVERLAP` warnings to none — that is the `underlay` exemption working, since the three
  pieces now standing on the rug used to have no word for what they were standing on.

**Net lint change across all 25 untouched examples: zero** — swept before and after against a build
of the previous release, over `lint()`, `describe()` and the rendered SVG alike.

### Bounds growth — the one thing a `roof` can change about a plan that is not the roof

A `roof` contributes to the drawing extent, and **on a plan with no `paper` that rescales the whole
drawing's chrome**. This is the pre-existing unpapered-plan rule, not a roof behaviour: with no
sheet, `refDim = max(drawW, drawH)` and every stroke width, font size and margin is a fixed fraction
of it (`src/scene-build.ts`). `bungalow` declares `scale 1:100` and no `paper`, so its eaves grew
`refDim` from the 12200 mm wall span to the 13400 mm eaves span and every line weight scaled by that
ratio. Geometry did not move, no scale was re-fitted, and there is no `W_SCALE_OVERFLOW` — a plan
that declares `paper` sizes from the sheet instead, and a roof adds a layer there without touching
one other byte.

### Deferred by name, not silently

- The **offset of an `arc` edge** under `roof overhang` (`E_ROOF_CURVED` refuses; write `roof polygon`).
- A **polygonal `void`** — it needs the ring machinery `room polygon` has, and every consumer here
  (the nav grid, the room attribution, `frame.ts`) is written on a rectangle.
- **Area subtraction under a void** — `describe --json`'s `voids[]` gives the extent to subtract.
- **`sofa_l` chirality.** Its return is always on the LEFT and there is no right-handed twin;
  `place … mirror` will not produce one, because a reflection transforms a resolved element's
  position and not the symbol drawn inside it. A `sofa_l_r` category was rejected rather than
  forgotten — it would put the fix in the vocabulary, where every future handed symbol needs its own
  twin. The real fix is **glyph-aware mirroring in the `place` transform**.

### Notes

- **Neither new element adds a `Theme` key.** `roof` paints from the existing `annotationMuted` and
  `void` from `annotation`, reached through `STYLE_KEYS`, so `style roof { stroke … }` and `style
  void { stroke … }` work with no new palette entry. Both draw an unfilled dashed outline and
  nothing else, so `stroke` is the entire palette either one could have; `STYLE_KINDS` is derived
  from `STYLE_KEYS` rather than retyped; and `gen-llm-spec.ts` throws if the `opening` exception
  stops being exactly one word, so a silently unstyled element cannot appear.
- **`spec.llm.md`'s `## Keyword reference` loses its "Element clauses" bullet** (~475 characters of a
  hard per-request budget). It listed 48 attribute words as bare names a few lines below the element
  lines that already spell each one out. The partition guard only proved every attribute was
  *classified* as a clause, never that the classification was true; a new guard now proves each one
  is **rendered** in a code span or fence elsewhere in the document, which is what makes the bullet
  redundant rather than merely repetitive. If it goes red, render the clause in its element's
  grammar line — do not bring the bullet back.
- The diagnostic catalog grows from **74 errors to 82** (seven `E_ROOF_*` plus `E_VOID_SIZE`); the
  warning count is unchanged at 42.
- `arch describe --select voids` works, and `--level` correctly drops a storey's `voids` key. Both
  were holes found by driving the CLI: `DESCRIBE_KEYS` is now pinned by **set equality** over
  fixtures chosen to emit every conditional key, and the per-storey key list is a named list that a
  third such key joins for free.

## [1.28.0] - 2026-08-26

**"the furniture vocabulary the examples were already using, and the symbols it now draws"**, a
MINOR. `arch manifest` advertises **51 fixture categories across 32 families** where it advertised
18 across 9, and — the half that matters — **every one of the 51 has a plan symbol**. The words the
shipped examples had been writing for months (`bed`, `sofa`, `desk`, `wardrobe`, `dining_table`,
`car`…) used to fall through to "unknown category": no footprint, no wall semantics, and a labelled
rectangle where a drawing should be. They are now catalogued and drawn, across five domain modules
built on one shared drawing vocabulary (`src/elements/glyph-lib.ts`).

**Three behaviour changes to state plainly.** (1) **A drawn symbol ignores its `label`** — long-
standing for `wc` and `basin`, and now true of twenty shipped examples whose fixture labels stop
appearing in the drawing; the words remain in the source and in `describe()`. (2) **`requiresWall`
now means services, and only services** — flagging the new room furniture raised 23 spurious
floating-fixture warnings across nine shipped plans, so the flag stayed with the plumbed and vented
goods, and the derived quarter-turn moved to a **new `directional` flag** carried by the eleven
categories whose symbol has a back worth turning to a wall. Net lint change across every shipped
example, eval golden and fault fixture: **zero**, swept before and after. (3) **Every one of the 27
shipped examples that places a fixture renders different bytes** — 25 golden SVG snapshots, 21 PNG
visual goldens and eleven of the twelve committed `examples/*.svg` re-blessed in one reviewed pass
(`aquarium`, the one that places no fixture, is byte-identical), with the diff accounted for layer
by layer below. No new keyword, no new `E_*`/`W_*` code, no
`src/index.ts` removal. Also in the release: `examples/furnished-flat.arch` and
`examples/lib/furniture.arch`, a new `/showcase` docs page, and the extraction of `paper/` to a
separate repository.

### Added — the room-furniture vocabulary, and the glyph layer it will be drawn on

**Thirty-three new fixture categories in twenty-three families** — `arch manifest` now advertises
**51 categories across 32 families**, up from 18 across 9 — `bed`, `double_bed`, `nightstand`
(`bedside_table`), `wardrobe` (`robe`/`closet`), `sofa` (`couch`), `armchair`, `coffee_table`,
`tv_unit`, `table`, `dining_table`, `chair`, `stool` (`barstool`), `bench`, `desk`, `office_chair`,
`bookshelf` (`bookcase`/`shelf`), `dishwasher`, `island`, `upper_cabinet` (`wall_cabinet`), `washer`
(`washing_machine`), `dryer`, `plant` (`planter`), `car`. These are words the shipped examples
already use and that fell through to "unknown category" until now: no footprint, no wall
requirement, no lint semantics. **`oven` is the one category that is not new** — it was catalogued
as a zone-only entry (it counted as a kitchen fixture and nothing else), and it gains a footprint
and a symbol here like the rest.

**All of them are now DRAWN**, across five domain modules. Every catalogued category has a plan
symbol — `hasFixtureGlyph` is true for all 51, and `test/fixture-classifier-drift.test.ts` asserts
that as an equality with the category list rather than a name literal, so a category added without a
symbol goes red. What each family draws:

- **Bath** (`glyphs-bath.ts`) — `wc` with cistern, lid lip, flush button and the seat ring inside
  its bowl; `basin` with tap block, spout and drain, plus a **double-bowl** branch above an
  integer-guarded aspect of 2.2; `shower` as the symmetric tray (outline, both diagonals, centre
  drain); `bathtub` with an uneven rim, thicker at the tap end.
- **Kitchen / utility** (`glyphs-kitchen.ts`) — `kitchen_sink`, `counter` with its 600 mm module
  ticks (capped at 64 runs), `stove` as four burner rings, `fridge` with door split and handle, and
  the new `oven`, `dishwasher`, `island`, `washer`, `dryer`, plus `upper_cabinet` drawn **entirely
  dashed**, the convention for a carcass above the cut plane.
- **Bedroom** (`glyphs-bedroom.ts`) — `bed` / `double_bed` with headboard band, turned-down sheet
  and one or two pillows (a property of the footprint, not the category name); `nightstand`;
  `wardrobe` with true-arc hanger scallops.
- **Living / dining** (`glyphs-living.ts`) — `sofa` with back band, an arm at each end and derived
  cushion divisions; `armchair`, `coffee_table`, `table`, `dining_table` with chairs, `chair`,
  `stool`, `bench`, `tv_unit`.
- **Office / misc** (`glyphs-misc.ts`) — `desk` with modesty panel, `office_chair`, `bookshelf`,
  `plant`, `car`.

**A drawn symbol ignores its `label`** — long-standing behaviour for `wc` and `basin`, and the one
consequence of this release an author will notice first. Twenty shipped examples carry a `label` on
a category that now draws, and those words stop appearing in the drawing; `examples/library.arch`
loses the most meaning, where `"Stacks"`, `"Reference"`, `"Picture books"`, `"Reading table"` and
`"Story bench"` were doing real annotation work. The labels remain in the source and in
`describe()`; only the rendered text goes. An uncatalogued word still takes the labelled-rectangle
fallback, which is now the ONLY path that renders a furniture label —
`test/fixture-byte-identity.test.ts` pins both halves.

**Not visible in the ASCII plan.** `arch compile -f txt` marks each fixture with the first letter of
its category at the piece's centre, and always has, so none of this detail reaches the text backend
and no ASCII golden moved for it. (`test/__ascii__/two-bed.arch.txt` did move, but because that
plan's bed was repositioned — see below — not because it is drawn.)

**Known limitation: a mirrored `place` does not mirror a symbol's handedness.** A glyph is generated
from its element's already-transformed rect at render time, so a reflection cannot reach inside the
symbol. Placing a component twice, once `mirror x`, leaves a fridge's handle 84 mm from its own right
edge in **both** instances where a true mirror would move it to the left. This predates the release —
`fridge` and `basin` were handed already — but it now applies to far more pieces. The footprint,
position and door swings mirror correctly; only detail inside a symbol does not.

**`requiresWall` now means SERVICES, and only services.** Every category that carried the flag
before was a plumbing or kitchen fixture, so its two jobs — "this needs a wall behind it"
(`W_FIXTURE_FLOATING`) and, through `orientationMatters`, the derived quarter-turn and
`W_FIXTURE_BACK_TO_ROOM` — never had to be told apart. Room furniture separates them, and the
separation was measured rather than decided: flagging the furniture pieces raised **23 new warnings
across nine shipped plans**, the largest group being **twelve** floating-stack warnings on
`examples/library.arch`, whose stacks are free-standing runs mid-floor. `W_FIXTURE_FLOATING`'s own
remedy line reads "supply/waste/venting runs in the wall", which is simply false about a bookcase.
So only the plumbed and vented white goods carry the flag, plus `upper_cabinet`, which hangs off a
wall by definition. A 550 mm wardrobe clearance was dropped for the same reason: it warned on
`examples/garden-loft.arch`, whose 3200 mm bedroom **cannot** satisfy it (600 + 550 + 2000 exceeds
the 3100 mm of clear depth), and the field's own calibration rule is "tight enough that a normal
layout never trips it". **Net lint change across every shipped example, eval golden and fault
fixture: zero**, swept before and after.

**New `directional` fixture flag — "this symbol has a back worth turning toward a wall, though it
needs no services."** Splitting `requiresWall` down to services alone left the derived quarter-turn
with no owner: `orientationMatters` read that flag, so an anchored bed stopped deriving a rotation.
That was correct while a bed drew as a labelled rectangle — a box has no back, so the rotation would
have been an invisible, unverifiable claim — and it is wrong now that the symbol has a headboard. So
`orientationMatters` becomes `(requiresWall || directional) && !symmetric`, and eleven categories
carry the new flag: `bed`, `double_bed`, `nightstand`, `bedside_table`, `wardrobe`, `robe`, `closet`,
`tv_unit`, `bookshelf`, `bookcase`, `shelf`. **`sofa`, `chair`, `bench` and `desk` deliberately do
not** — seating is arranged rather than installed, and a sofa's back to the room is a room-divider
layout, not a defect. Nor does anything `symmetric`, which still outranks both flags.
`W_FIXTURE_FLOATING` stays keyed on `requiresWall` alone, since its remedy prose is about supply and
waste runs. `against wall` was never affected either way; `placeAgainst` takes its rotation from the
wall for every category.

`W_FIXTURE_BACK_TO_ROOM`'s catalogue entry described only plumbing (a cistern, a tap, a nosing); it
now also names a headboard, a wardrobe's door line and a bookshelf's open face, and says plainly
that arranged seating does not trip it.

**`src/elements/glyph-lib.ts`** — the drawing vocabulary the symbols are built from: `poly`, `seg`,
`dot`, `ring`, `arcSeg`, the `ellipsePoly`/`roundedRectPoly` helpers moved up verbatim, and
`insetRect`/`insetRectXY`. Every factory sets **both** `paint.width` and a semantic `lineWeight`,
because the backends disagree about which they read — the SVG serializer prefers the name, the PDF
backend reads `paint.width` and nothing else, so setting one alone drops a glyph's stroke width from
one export. `weightWidth` moved out of `backends/svg.ts` into `scene.ts` beside `LINE_WEIGHTS` so
both callers resolve one ramp. The eight shipped families moved verbatim onto it.
`fixtures-glyphs.ts` keeps the vocabulary table and the dispatch
switch, and `FIXTURE_CATEGORIES` + the new `CANONICAL_FIXTURES` are now **derived** from one
`FIXTURE_FAMILIES` table rather than a hand-flattened list.

The five domain modules were written in parallel, each touching only its own file, then consolidated:
four helpers that all of them had derived independently — the short side of a footprint (all five,
three of them inline), a rect's centre, a NaN-safe clamp and an uneven four-sided inset — moved into
`glyph-lib.ts`, along with a dashed-polygon factory that had been rebuilding a furniture node by
hand. The lift is **render-byte-neutral**, proven by compiling six fixture-heavy plans to
SHA-256-identical SVGs before and after rather than asserted. Two helpers stayed local on purpose:
kitchen's `insetOutline` (an appliance-drawing convention, not a shape) and misc's `polar` (the only
module that uses trigonometry at all).

### Fixed

- **`rotateNode` passed an `arc` through unrotated.** A glyph's straight linework would turn and its
  curve stay facing north, with nothing to fail. Unreachable until `glyph-lib` handed every glyph an
  `arcSeg`; the switch is now exhaustive with no `default`, the guard `pdf.ts`'s `drawNode` grew
  after poché fell through its missing one. `test/furniture-curves-backends.test.ts` proves, by
  invocation rather than by reading, that a furniture-pass `arc` and `circle` reach all four
  backends.
- **`spec.llm.md`'s size-optional fixture list was retyped into the generator**, eight names and an
  ellipsis, and had already lost `lavatory` and `oven`. It is now interpolated from
  `CANONICAL_FIXTURES` filtered by `defaultFootprint` — exactly the predicate
  `furniture.resolve()` applies — guarded by `assertVocabRendered`, and **executed**: every named
  category must resolve `against wall` with no `size`, every unnamed one must raise `E_FURN_SIZE`.
- **`legendEntries` listed a row per catalogued category present**, on the assumption that
  catalogued and drawn are the same set. They no longer are, so it filters on `hasFixtureGlyph` —
  which asks the glyph rather than reading a flag beside it, so filling a stub brings its legend row
  with it.
- **The escape fuzzer's furniture-label injection site had stopped testing anything.** It drew a
  `desk`, and once `desk` drew a symbol the hostile payload no longer reached the SVG at all. The
  property FAILED rather than passing vacuously — which is the property working — and the site now
  uses an uncatalogued word, the one path that renders a furniture label. Six other assertions
  across `import`, `schedule` and `windows-furniture` used a label the same way, as a proxy for "the
  component rendered"; each now asserts on what the furniture layer actually emits.
- `examples/courtyard-house.arch`'s washer now carries `rotate 90`, putting the machine's back —
  where its supply and waste run — on the east wall it stands against. Nothing in the drawing moves
  (it is a plain rectangle); the SVG's vertex order does.
- **Six real defects the drawing could not previously show**, surfaced by `directional` across five
  plans and every one a piece standing against a wall with its back to the room. Three took the
  machine-applicable fix (`arch fix`): `examples/tiny-house.arch`'s wardrobe and
  `examples/courtyard-house.arch`'s bookcase and wardrobe each gained `rotate 180`. The three beds
  could not, and that is the rule working rather than failing — a 1500 mm-wide head cannot back onto
  the side wall each was standing against, so no unique target existed to offer:
  - `examples/attached.arch` — `anchor right` → `anchor top-right`. The east wall is the one edge
    that bed cannot back onto and it carries the window; the corner keeps the bed clear of the
    bedroom door's swing while still deriving a unique rotation.
  - `examples/relational.arch` — moved to the south wall with `rotate 180`; the room's boundary with
    the living room carries no wall, so it was the only candidate.
  - `examples/two-bed.arch` — bedroom 2's bed moved to the south wall with `rotate 180`, matching
    what the master bed already does against the north.

  After these five edits the whole example set lints **exactly** as it did before the flag: 15
  diagnostics, none gained, none lost, `examples/studio.arch` still clean and every plan's
  `validate --strict` verdict unchanged.

### Changed — every drawing with furniture in it

**All 27 shipped examples that place a fixture render different bytes**, on purpose: 25 golden SVG
snapshots, 21 PNG visual goldens and **eleven of the twelve** committed `examples/*.svg` the README
embeds were re-blessed in one pass — the twelfth, `aquarium`, places no fixture at all and is
byte-identical to v1.27.0, which is the byte-identity law doing its job on the README's own
drawings. `furnished-flat` joins `README_SVGS` as the thirteenth. The snapshot diff was reviewed per SVG layer, per example, and only three
kinds of thing moved:

- **`A-FURN` in all 25** — the release itself.
- **`A-ANNO` in exactly the four legend-bearing plans** — `clinic`, `courtyard-house`, `library`,
  `materials`. The legend lists one row per DRAWN symbol, so newly-drawing categories earn rows:
  `courtyard-house` gains nine (`bed`, `wardrobe`, `sofa`, `table`, `bench`, `desk`, `bookcase`,
  `washer`, `planter`), `library` three (`sofa`, `table`, `desk`), `clinic` and `materials` two each
  (`table`, `desk`). Each legend frame grew to fit, and `materials`' sheet re-centred by 170 mm on an
  unchanged A3 page as v1.27's `usablePlanMm` band reservation absorbed the taller table. **No plan
  raises `W_SCALE_OVERFLOW`** and none overflows its sheet.
- **`A-ANNO-TEXT` in three** — room labels the placement post-pass moved off newly-drawn furniture:
  `attached` and `two-bed` because their beds moved, `library` because its sofas, tables and desks
  now paint something to avoid.

`A-WALL`, `A-DIM` and `A-DOOR` did not move in a single snapshot. The two permanent byte-identity
pins — a plan with no furniture, and the unknown-`widget` fallback — are byte-identical to the day
they were written, checked line-for-line rather than eyeballed.

### Added — the flagship, the library, and four documents that named the wrong things

**New `examples/furnished-flat.arch` — the FURNITURE flagship.** Twenty-six of the thirty-two
catalogued kinds in one 90.7 m² two-bedroom flat, across all five symbol domains: a fitted kitchen
run with an island and a dashed overhead cabinet, a plumbed bathroom, two furnished bedrooms, a
lounge and dining zone, and a utility room where a washer stands beside a dryer — the same box at
the same size, told apart only by the chords across its drum. Every other shipped example draws a
fixture or two in passing; none of them exercises the glyph layer, so nothing in `examples/` would
have shown a reader what this release actually did. It is also the worked example for the two
things the layer changed about AUTHORING, both readable in the source rather than the drawing: not
one piece carries a `label`, because a drawn symbol ignores it, and most carry no `size` either —
`against wall <id> … in <room>` takes the catalogued footprint and derives the rotation from the
wall, so the whole kitchen, the whole bathroom and both beds are written without a hand-computed
number. `arch validate --strict` is clean, 0 diagnostics, none waived. Wired in the way every other
example is (snapshot, PNG visual golden, `README_SVGS` + a README embed, the docs gallery, and the
vocabulary corpus pin); `UPDATE_GOLDENS=1` wrote exactly one file and `vitest -u` added lines
without removing any, so no existing drawing moved.

**`examples/lib/furniture.arch` rebuilt** — thirteen components instead of five, no `label` on any
of them (each named a kind that now draws, so each word was reaching `describe()` and nothing
else), and the pieces with a catalogued footprint use it, so a component and the equivalent
`against wall` with no `size` draw the same rectangle. `double_bed` places the `double_bed`
category rather than a `bed` widened to 1800 — identical drawing, since the second pillow is a
property of the footprint, but it says what it means. `examples/imports.arch`, the one plan that
imports the file, compiles to a byte-identical SVG.

### Fixed — documentation that named the wrong symbol

**`docs/furniture.md` carried two rows that were wrong rather than merely stale**, in a way a
reader would act on. It listed "`basin` · `sink` — bathroom basin": `sink` is an alias of
`kitchen_sink`, not of `basin`, and it draws the KITCHEN sink — a counter slab with two bowls,
drains and a tap — so anyone reaching for `sink` in a bathroom on the strength of that row got a
two-bowl kitchen run. And it listed `oven` as an alias of `stove` drawing the cooktop symbol:
`oven` has its own glyph, no catalogued footprint and no wall requirement. A third error sat in the
placement section — "`offset <mm>` slides the piece along that segment from its start", when
`placeAgainst` puts the piece's CENTRE at `offset`, which is a metre out on a two-metre run.

The page is rewritten as five tables grouped by room domain, every canonical name with its aliases,
what its symbol draws, its footprint and its facing — transcribed from `fixtureSpec` /
`defaultFootprint` / `orientationMatters` by script rather than retyped, which is how the two alias
divergences worth documenting were found (`lavatory` satisfies no wet-fixture check, `sink`
satisfies both zones). It also writes down, for the first time anywhere, the label-free contract
and why the labelled rectangle is a deliberate escape hatch; the two aspect-driven branches and why
both read the footprint instead of the category word; `upper_cabinet`'s above-the-cut-plane dashes;
that a `dining_table`'s declared footprint is the whole eating zone, chairs included; and what
`-f txt` does with a drawn piece.

**Four more documents retyped the same eight-name fixture list** — `docs/language-reference.md`,
`SKILL.md`, `llms.txt` and the README — and all four were false by twenty-four families. One of
them, `SKILL.md`, feeds `llms-full.txt`, so the stale list was being served to cold-start agents as
bundled context. Each now states the rule and NAMES the machine-readable source
(`arch manifest --json` → `fixtureCategories`) instead of spelling out members a release can add
to; `docs/furniture.md` is the one place the catalogue is written out, and it earns that by putting
a footprint and a facing beside each name. `spec.llm.md` already interpolates its own list from
`CANONICAL_FIXTURES` and needed no change. `src/elements/furniture.ts`'s dispatch comment carried
the same stale claim and is corrected in the same pass (comment only, no behaviour change).

### Deferred, by name

Named rather than silently omitted, so nobody assumes they were overlooked: **angled furniture** (a
fixture still draws on an axis-aligned footprint, so a piece against a sloped wall is not turned to
it), **`rug`**, **`sofa_l`** (an L-shaped sectional needs a footprint the rectangle cannot express),
**`piano`**, **`sun_lounger`**, and a **syntax for overhead dashes** (`upper_cabinet` is dashed
because of what it is, and there is no way for an author to say "draw this piece above the cut
plane" about anything else).

### Added — the showcase gallery

**A new `/showcase` page on the docs site** carrying eleven compiled plans: the West Wing, Villa La
Rotonda, Bag End, de_dust2, The Skeld, Tweet House, the Friends apartments, 742 Evergreen Terrace,
Dunder Mifflin Scranton, a railroad walk-up and the McCallister house. Each plate gets its rendered
drawing, a short account of what the plan exercises, an "Open in playground" `#z=` permalink that
loads the real source, and a link to that plan's directory on GitHub. The sources live in the
separate [archlang-showcase](https://github.com/ChanMeng666/archlang-showcase) repository, not in
`examples/` — which is why the drawings are self-hosted PNGs under `docs-site/public/showcase/`
rather than live `<ArchLive>` widgets (the sources run 7–18 KB apiece), and why the page is
deliberately **absent** from `test/readme-permalink.test.ts`'s list: that guard asserts a permalink
decodes to an example that still exists, which would fail here by construction. All eleven were
verified by hand instead — each decodes to its `plan.arch` byte-for-byte and compiles with zero
errors. The page joins `test/docs-flags.test.ts`'s `DOCS` list, so the `arch` flags it names must
stay flags those commands declare. The README gains a compact Showcase section after the examples
gallery, hotlinking three images from the showcase repo; it adds no `<img>` pointing at
`examples/*.svg` and no `#z=` permalink, so the `README_SVGS` pinning and the permalink drift guard
are untouched.

### Changed — repository contents only; no `src/`, no language, no published artifact

**The papers moved to a separate repository.** `paper/` (56
tracked files) plus `scripts/gen-paper-facts.ts` and `scripts/snapshot-paper-scale.ts` were
extracted on 2026-08-26 and removed here.

What that removes from this repository: the `paper:build` / `paper:check` / `paper:snapshot`
scripts, `gen:paper-facts` (also dropped from `gen:all`), the `paper/facts.{json,tex}` entry in
`scripts/check-drift.ts` — so `check:drift` now gates 22 artifacts across 9 generators, not 24
across 10 — and three `paper/`
exemptions in `biome.jsonc`. **The drift gate was not dropped, it MOVED**: it is
`scripts/check-drift.mjs` in the new repository, run first by that repo's `paper:check`, still
deriving every count from this repo's own `ERROR_CATALOG` / `KEYWORDS` / `LINT_RULES` /
`buildManifest()` through a sibling checkout. Regenerated there, `facts.json` and `facts.tex` come
out byte-identical to the copies committed here. `CITATION.cff` stays — it cites the software, not
the papers — with its `ZENODO.md` pointers re-aimed.

**Historical narrative moved to the private growth repository**, under
`archcanvas-growth/archive/archlang/`: `docs/archive/` (5 files, including
`agents-status-history-2026-07.md` and the frozen `WORK-LOG-v0.7-v1.15.md`), `docs/superpowers/` (3
design/plan documents), and the untracked `.superpowers/` agent logs. `AGENTS.md` and
`docs/adr/0013` now cite that path as inline code rather than as links — a relative link out of
`docs/adr/` breaks `docs:build`, since ADRs are copied flat onto the site.

**Seven unreferenced brand rasters removed** (`brand/archlang-icon.png`, `-black.png`, `-plum.png`,
`-app.png`, `-app-plum.png`, `archlang-wordmark-dark.png`, `-light.png`; 399 KB), archived to
`archcanvas-growth/archive/archlang/brand-rasters/`. Neither site mirrored them and
`test/brand-assets.test.ts` never named them. Each is a fill-swap render of the byte-sacred
`archlang-logo-master.svg`, so the master remains the way to produce one — restoring an archived PNG
never is.

Also deleted from the working tree, all untracked and regenerable: the 3.21 GB ecosystem-scan
package cache under `paper/experiments/ecosystem/cache/`, and 17 superseded `.vsix` builds under
`editors/vscode/` (`archlang-0.16.0.vsix` is **kept** — it is packaged and not yet uploaded to the
Marketplace).

## [1.27.0] - 2026-08-25

**One new language form, four lint rules that had been answering a narrower question than the
sentence describing them, and three sheet promises the drawing was not keeping.**
`door|window|opening … on <wall> at <pos>` now takes a full expression, which is what makes the
attachment form reachable from a `for` loop at all; and every lexer and parser refusal in the
language finally carries a code (`E_PARSE`), so the most common failure a generating model hits is
selectable by `--code` and explainable by `arch explain`. `arch repair` is idempotent by a pinned
law rather than by hope — 60 of 400 generated plans used to ping-pong forever, so which arrangement
it shipped depended on how many times you had run it. The sheet layer stopped writing
wall-thickness readings inside the poché they measure and started reserving the band its own margin
tables occupy. And the docs site can finally read the language it documents.

**Behaviour change: `arch lint` may warn on plans it previously passed.** Three of the four rule
fixes are widenings — an angled wall is now measured instead of skipped, a fixture is judged by its
footprint instead of its centre, and `W_NO_ENTRANCE` no longer stands down when a shell is drawn
without `exterior` walls. Every such warning is a real defect the rule already claimed to catch, and
one of them was hiding in a shipped example. No new `E_*`/`W_*` code for any of it.

**Type-level breaking change (advanced export, no runtime break).** `SheetFitInput.tableRows` is now
**required**, not optional. It is consumed by `resolveSheetSpec` / `fitsOnSheet` /
`chooseScaleDenominator` / `usablePlanMm`, so a TypeScript caller that constructs that object by hand
will fail to compile until it supplies the field. Nothing changes at runtime, and nothing changes for
`compile()`, the CLI, or any other public entry point. Required rather than optional is deliberate: a
caller that *can* forget the field is exactly how the margin band went unreserved for three releases.

**Output moves, on purpose, and every changed drawing is named below.** Fifteen of the 27 shipped
examples change bytes — precisely the fifteen that declare `dims auto all` — plus
`hexagon-pavilion`, `materials` and `terrace-row` from the lint and `flush`/`grid` fixes.
`examples/materials.arch` changes verdict to `fits: false` with `W_SCALE_OVERFLOW` (a true statement
about its margin, not about its page), and `clinic.arch` and `museum-wings.arch` change source.

### `arch repair` is idempotent

`repair(repair(s))` now equals `repair(s)`, byte for byte, and that is a **pinned law**
(`test/fuzz.test.ts`, a property over 300 generated plans, plus two named regression specimens).
Until now it was false and known to be false (`docs/backlog.md` 3.11): **60 of 400 generated plans
never reached a fixpoint**, ping-ponging with period 2, 3 or 4, so which arrangement `arch repair`
shipped depended on how many times you happened to have run it. Now: 0 of 400, and 0 of 2000 across
four seeds.

**Two causes, and only one of them is a cycle.**

The first is not: a `in <room> …` placement is resolver-derived and so is *not* grid-snapped, while
an absolute `at` **is**. When a move could not be expressed as an `inset` and the placement became an
absolute `at`, the coordinate repair had computed was snapped somewhere it had never evaluated — so
the change log reported a `to` the output did not contain (**37 of 400 plans**), and the next call
began from a piece nobody had looked at. The rewrite is now planned *before* anything downstream
reads a position, and repair adopts the point that write will land on — the forward check
`insetForTarget` had always performed for the `inset` branch, finally applied to the `at` one.

The second has no closed-form cause fix, because nothing is miscomputed: the two remedies are each
individually right and jointly unsatisfiable. A 300 mm shell leaves an interior exactly 1800 mm wide
holding an 1800 mm piece, so the only position that clears both walls is x = 150 — a coordinate
`grid 100` does not have. Push off the left wall and it snaps 50 mm into the right; push off the
right and it snaps 50 mm into the left. What *can* be fixed is the arbitrariness of where the pass
banked, and the same trick works at both levels: park on the **canonical member of the cycle**, by a
key that reads only the members and never the order they were reached in. A piece that returns to a
position it has held is parked on the lowest `(x,y)` of its cycle; the pass is then run until the
emitted source repeats, and the lexicographically smallest source of *that* cycle is what ships.
Every member of a cycle has that same cycle as its orbit, so re-running from the canonical member
returns it unchanged.

**Output changes for 17 of 400 generated plans, and for none of the 27 shipped examples.** Every one
of the 17 is the first cause: the written coordinate becomes the one the resolver was already using,
and all 17 re-render **byte-identically** — the drawing never moved, only the number in the source
became honest. Plans that already reached a fixpoint are byte-identical by construction (their cycle
has one member).

Repair stays as honest as before about what it could not do: a piece parked mid-cycle gets an
`unresolved` entry naming every position it alternates between, and a change entry whose net effect
is nothing is dropped rather than reported.

### An opening's position along a wall is an expression — and every refusal in the language is now coded

Two recorded defects (`docs/backlog.md` S.2 and 3.14) that share nothing except being invisible from
inside the repo.

**`door|window|opening … on <wall> at <pos>` now takes a full expression.** `<pos>` used to be a
single `number` token, so neither a `let` binding nor any arithmetic was legal there. That is not a
cosmetic gap: it made the attachment form **unreachable from a `for` loop**, which is the case it
exists to serve — a generated run of openings had to fall back to the absolute
`at (x,y) … wall <id>` form and hand-compute the very coordinate `on … at` removes.
`examples/transit-hall.arch` is the shipped instance. It is parsed by the same
`ctx.parseExpr` every other numeric slot uses, so there is no second expression grammar, and `let`
bindings are in scope exactly as they are for `width`:

```arch
let bay = 900
for i in 0..4 {
  window on w1 at bay * i + 600 width 700
}
```

**The byte-identity law holds:** a plan that does not use an expression there compiles, describes,
lints and formats exactly as before, because a literal `1200` parses to `{ t: "num", value: 1200 }`
and evaluates to the number it always did. A SHA-256 sweep over all 27 shipped examples across all
four surfaces shows zero changes, and a literal-versus-expression twin pins it directly. `arch fmt`
re-emits the **authored** expression rather than the resolved number — printing `1500` would silently
constant-fold a plan's source, and inside a `for` would collapse the whole run onto one coordinate.

One grammar consequence, decided rather than left to fall out: inside `<pos>` a `%` is the percent
**suffix**, so it always ends the expression and never means modulo. `at 5000 % 3000` is refused;
`at (5000 % 3000)` is fine, because a parenthesised sub-expression re-enters the full grammar — which
is exactly what the parser does when it recurses with no options. `grammars/archlang.gbnf` mirrors it
with an `attach-expr` cascade instead of pinning the divergence, so a constrained decoder cannot emit
the one shape the parser rejects, and fourteen agreement-corpus rows hold the two to it.

**Every parse and lex refusal now carries `E_PARSE`.** The backlog entry noted in passing that the
two failures above came back with no `E_*` code. That was true of *every* parse and lex error in the
language, not just these — so `arch lint --code`/`--severity` could not select the most common
failure a generating model hits, and `arch explain` had nothing to say about it. `E_PARSE` is
catalogued, and its entry says what makes it unlike every other code: resolution never ran, so there
is never a `fix` to apply and nothing about what the plan *means* has been judged. The distinction
the project cares about is parse-versus-resolve, and this names it rather than erasing it —
`test/spec-forms.test.ts` still holds the spec's documented illegalities to being shape refusals,
now by code instead of by absence of one.

That also retired a heuristic. `test/gbnf-drift.test.ts` defined "the compiler parses this" as *no
error diagnostic lacking a code* — which worked only because parse errors happened to be the one
uncoded kind, a property nothing asserted and any new uncoded `diag()` call would have quietly
broken, turning a refusal into a "parses". `test/explain.test.ts` now asserts the invariant
generically over a corpus chosen to fail in each layer (lexer, header, statement, block, evaluator,
resolve, analysis): every diagnostic the compiler emits carries a catalogued code and a byte span,
with a pruned allowlist for the whole-plan verdicts that legitimately have no span.

Two things the audit turned up that the entry did not mention:

- **`E_DIV_ZERO` and `E_TYPE` from a binary expression were unlocatable.** `parseBin` took the node's
  span from `spanOf(left)`, and a `num` (or `bool`) atom carries no span — so every `bin`/`range`
  built over a literal had `span: undefined`, and the evaluator's diagnostics came back with a real
  code, a real message and nothing for an editor or `arch fix` to point at. `1200 / 0` in a `width`
  had the same hole. The span is now taken from the token stream, first token to last, which also
  makes it the whole expression rather than its left half. **Observable change:** these diagnostics
  gain a span, and `arch ast --json` reports spans on `bin`/`range` nodes that previously had none.
- **A non-finite position would have reached the drawing.** `mm < 0 || mm > total` is false on *both*
  sides for `NaN`, so it walks past the range check into `segmentPointAlong`. Only an expression can
  produce one — a literal never could — so the finiteness guard arrives with the feature, reported as
  `E_ATTACH_POS_RANGE` with no fix, since there is no nearest legal value to clamp `NaN` to.

**Also observable:** `arch ast --json` reports an attached opening's position as an expression node
(`{"t":"num","value":40}`) rather than a bare number, which is how `width` and `at (x,y)` have always
appeared there.

**The VS Code build now refuses to bundle another checkout's core.** Running `vscode:build:only` or
`npm run package` from a `.claude/worktrees/*` checkout resolved `@chanmeng666/archlang` by walking
**up** to the shared repo's `node_modules` and inlined *that* checkout's language — and the
`__CORE_VERSION__` freshness stamp passed throughout, correctly by its own contract, because both
checkouts stamp the same version. Every visible signal agreed while the artifact was wrong. The walk
moved to `editors/vscode/resolve-core.mjs`, which now reports *where* the core resolved as well as
its version; `assertCoreIsOurs` throws unless that real path lies inside the repo root of the tree
being built (derived by walking up to the manifest whose `name` is the core's, not assumed to be
`../..`), naming both paths. It fires for a **junctioned** worktree too, and that is right rather
than over-strict: npm links a workspace package by absolute path to the main tree's root, so a
junction moves the walk one step and changes nothing about which core is bundled.
`editors/vscode/test/wrong-core.test.ts` builds two throwaway checkouts on disk **at the same
version** — reproducing the exact configuration the stamp cannot discriminate — and asserts the guard
does; its non-vacuity is the other direction, that the real checkout still passes.

### Three sheet-layer promises the drawing was not keeping

Three recorded defects (`docs/backlog.md` S.4, S.5, S.1), each one a place where the *sheet* — the
drawing's furniture, as opposed to its geometry — did something other than what it said. All three
change output on purpose, and every changed example is named below.

**A wall-thickness reading was drawn inside the poché it measures.** `dims auto walls` (and so
`dims auto all`) emits one call-out per distinct wall thickness: a dimension line running face to
face across the wall, at zero offset, with the thickness as its text. The number is far wider than
the thing it measures — "100" needs about 4.6 mm of paper at a 2.5 mm dimension font and has 0.5 mm
of wall to sit in — so it was drawn straight through the hatch, rotated, illegible. Not on some
plans: on **every** plan that asked for wall dimensions. A region-level probe over the 27 shipped
examples found **29 readings in poché across 13 of them**; the backlog entry, written by eye, had
recorded eight across three. `arch lint` says nothing about any of it, because where a number is
printed is a drawing fact and not a measured one.

The remedy is ISO 129-1's and GB/T 50001's: **where the value cannot fit between the stations, it is
written outside them.** Three closed-form pieces, each deriving its position from the shape rather
than from a box:

- `outsideStations` (`src/elements/dim.ts`) pushes the number past a station — but only for a
  **zero-offset** dim (a chain span's remedy is the stagger, and the space outside its stations
  belongs to its neighbour), and only when the number plus a clear `DIM_TEXT_GAP` at each end really
  does exceed the measured length. Strict `>`, so a dimension that already fitted is byte-identical.
- `thicknessStation` (`src/scene-build.ts`) picks **where along the wall** the call-out is taken: the
  middle of the widest run no other wall crosses. This is the case the report named — "where a
  partition meets the shell" — and the segment midpoint is very often exactly there.
- `thicknessSideFlipped` picks **which side**, by probing one wall thickness clear of each face at
  three stations and asking which has floor. On an exterior wall the other side is the band the
  `dims auto` chains occupy, and a call-out dropped into it lands on a chain's numbers.

The side is carried as `RDim.calloutFrom`, **never** by swapping the dim's endpoints: endpoint order
also decides whether a vertical number reads bottom-to-top or top-to-bottom, and only the first is
the convention. `DIM_TEXT_GAP` moves from `sheet.ts` to `text-metrics.ts` (re-exported, so no
importer changes) because an element module cannot reach the sheet layer without closing a load-time
cycle through the element registry — a cycle that left `BUILTIN_DEFS` undefined for whichever test
file entered the graph first. `test/dim-thickness-callout.test.ts` states the invariant over every
shipped example and guards the cycle at source level.

**The margin tables were invisible to the sheet fit rule.** `schedule rooms` and `legend` lay out in
a band below the bottom chrome, and `usablePlanMm` reserved not a millimetre of it — so a plan could
be issued on a page **taller than the paper it declares** while `describe().sheet.fits` said `true`
and `validate --strict` was silent. The fit rule measured the drawing, and the drawing was never
what overflowed. `SheetFitInput` now carries a **required** `tableRows`, `tableBandDepth`
(`src/chrome-layout.ts`) turns it into a depth, and the row count comes from `scheduleRowCount` /
`legendRowCount` — the same two expressions `layoutSheetTables` sizes the drawn boxes with, so the
reservation and the layout cannot drift apart again. `resolve()` derives it through `planTableRows`
before any Scene exists; a multi-storey plan reserves the deepest storey's, as it already does for
the extent. **`SheetFitInput` gaining a required field is a type-level breaking change** on an
advanced export (`resolveSheetSpec` / `fitsOnSheet` / `chooseScaleDenominator` / `usablePlanMm`);
required rather than optional on purpose, since a caller that can forget the field is how the band
went unreserved for three releases. One shipped example changes verdict: **`materials.arch`** (A3
landscape at 1:50, schedule + legend) now reports `fits: false` and raises `W_SCALE_OVERFLOW`. Its
bytes do not move — the page is still exactly A3 — but its legend reaches to **14.3 mm** of the
trimmed edge against the 15 mm sheet margin the rule reserves, so the warning is a true statement
about the margin rather than about the page. Every other paper example keeps 23 mm or more.

**Every `place`d instance was a schedule group.** An instance is implicitly a zone, which is how
`describe --zone c4` addresses its contents — and `schedule rooms` groups by the innermost zone, so
a plan that placed one component six times printed **six one-row groups with six subtotals**.
`examples/clinic.arch` shipped a `legend` and no `schedule` for exactly that reason, and said so in
a comment. An instance's zone is now **transparent to schedule grouping**: rows group by the
innermost zone the author *wrote*, an instance inside one inherits it, and an instance inside none
falls to the un-zoned tail. `describe().zones` and `--zone` are untouched — an instance is still a
zone, still rolls up, still addressable; it is simply not a heading. `RZone.instance` carries the
distinction and is absent on a written `zone`, so an unplaced plan's IR is byte-identical. Grouped
subtotals still partition the total.

**Two examples change source, both to say what they mean.** `examples/clinic.arch` gains the
`schedule rooms` it could not have — seven rooms under **Public** and **Clinical**, the six placed
consult rooms among them — and its comment now records the limitation as history. `examples/museum-
wings.arch` had relied on instance zones to group its schedule by wing, so it now declares them:
`zone west "West wing" { place wing() as west … }`. That changes nothing else — a zone has no
geometric semantics, and ids namespace by the *instance* path, so `west.shell` is still
`west.shell` — and the headings improve from `west`/`east` to the labels.

**Fifteen of the 27 shipped examples change bytes, and they are exactly the fifteen that declare
`dims auto all`** (aquarium, bungalow, clinic, courtyard-house, gallery-l, garden-loft,
laneway-house, library, materials, museum, museum-wing, museum-wings, townhouse, transit-hall,
two-storey). Every `dims auto overall` / `dims auto rooms` / undimensioned example is byte-identical,
which is the compatibility half of the first fix. Inside the changed fifteen the diff is confined to
the thickness call-outs' text, line and ticks — plus, in five of them, one room label that
`relocateRoomLabels` moves because the call-out is now where the label was, and plus the two source
edits above. No wall, opening, fixture, chrome, page or margin geometry moves. Snapshots, visual
goldens and the twelve committed `examples/*.svg` are regenerated after review.

### Four lint blind spots, and the one thing they had in common

Every rule below was **shipped, documented and tested**, and every one of them answered a narrower
question than the sentence describing it. None was found by a failing test, because a test written
against a narrower question passes. They were found by asking each rule what it would say about a
plan slightly unlike the fixtures it was born with.

**Behaviour change: `arch lint` may now warn on plans it silently passed.** Three of the four are
widenings, so a plan that lint called clean can now carry a `W_FURNITURE_WALL_COLLISION`,
`W_FIXTURE_WRONG_ROOM` or `W_NO_ENTRANCE`. Every such warning is a real defect the rule was already
supposed to catch — one of them was hiding in a shipped example (below). No new `E_*`/`W_*` code, no
new syntax, no change to `src/index.ts`'s surface.

**`W_FURNITURE_WALL_COLLISION` could not see a wall that was not axis-aligned.** The measurement
opened with `if (horiz === vert) return 0; // diagonal or degenerate — skip`, so a sofa drawn
straight through a 45° wall linted clean. The across-wall depth is now taken in the **wall segment's
own frame** — its direction and its normal — with the plan's x/y axes completing a four-axis
separating-axis test, so an angled wall is measured exactly and an axis-aligned one reduces to the
identical arithmetic (which is why no orthogonal plan moved a byte). A **curved** segment is now
declined outright rather than measured, which is a correction and not just a gap: an arc carries its
CHORD in `a`/`b`, so a curve whose chord happened to be axis-aligned was being measured against a
straight line the wall is not on. Both branches are pinned; the radial fix an arc actually wants is
`docs/backlog.md` 3.15.

This found a real error in `examples/hexagon-pavilion.arch`, where nothing had ever checked: two
benches in the wedge galleries sat **100 mm and 130 mm inside a wall solid** — an axis-aligned piece
in a wedge reaches a sloped wall by its far corner, not its edge. Both are moved west, and the
example's drawing is regenerated.

`repair` is widened in step, because `test/repair-coverage.test.ts` requires that every piece lint
flags gets a change entry or an `unresolved` entry and never nothing. It pushes only along x and y,
and clearing an angled wall is a move along that wall's normal — off-axis and, on any real grid, off
grid — so it **reports** the piece by name and leaves it alone (ADR 0005: never guess).

**`W_FIXTURE_WRONG_ROOM` asked only where the fixture's centre was.** That is a far weaker question
than it looks at a corner: crossing both the x and the y edge of a room leaves as little as a
quarter of the footprint inside while the centre stays comfortably in. A bed with **72% of itself in
three other rooms** passed. The rule now measures the footprint against the room's own floor
(`rectInRoomBox`, poly-aware, so a `polygon` or `circle` room is judged by its shape and not a
bounding box), allowing a named 100 mm of overhang — half the 200 mm shell every shipped example
draws, because a room's outline runs down wall centrelines and a piece pushed against a room edge
legitimately shares that band. `repair` uses the same predicate, so what it clears is exactly what
lint flags.

**`W_NO_ENTRANCE` stood down whenever no wall was categorised `exterior`.** A closed shell drawn
entirely from `partition` walls — or a plan with rooms and no walls at all — was never asked whether
you could get in, while `describe().access.hasEntrance` reported plainly that you could not. The
rule now reads the **same access graph `describe()` reads**, shared once per run on the lint context
(`LintContext.access`, which `circulation-facts.ts` now consumes too, so there is one graph and one
answer). Component libraries — the case the wall test was standing in for — are covered by
`rooms.length > 0` on its own: a library file declares no rooms. Pinned corpus-wide: across all 27
shipped examples exactly `themed` and `two-bed` report it, the same two as before.

### `flush` and `grid` no longer fight (backlog 3.12)

A fixture placed `flush` against a 100 mm partition lands on a `…50` coordinate, and `grid 100`
rounded it straight back **into** the wall — raising `W_FURNITURE_WALL_COLLISION` on a correct plan,
and making the one clause that exists so nobody writes a half-thickness by hand useless at the most
ordinary grid there is.

The cause was neither `flush` nor the diagnostic. `resolve` was grid-snapping a coordinate **it had
derived itself** from wall geometry. The grid is a drafting aid for the numbers an author writes,
and a `flush` / `against wall` position is not one of them — `describe().freedom` already draws that
exact line between authored-absolute and resolver-derived placement. The `against` and `place`
branches of `elements/furniture.ts` no longer snap; the absolute `at (x,y)` branch still does, and
so does everything else the grid governs (including a wall's own `thickness`).

**Two shipped examples move, both toward correctness**, and both are regenerated:
`examples/materials.arch` (`grid 10`) had two `flush` fixtures sitting 5 mm *inside* the wall face,
and `examples/terrace-row.arch` (`grid 50`) had every `flush` fixture 25 mm *off* it.
`examples/bungalow.arch` keeps its `grid 50` and is byte-identical — its numbers were already on
that grid — and its comment now records the workaround as history.

### `arch watch` announced itself before it was watching

v1.26.1 found that `arch watch` had not watched for twenty-five minor releases. It fixed the
command and left a window in it.

`watchFile` takes its baseline `stat` at the moment it is called, and the readiness banner —
`watching … (Ctrl+C to stop)` — was written on the line **above** that call. Any save landing in
between is folded into the baseline and never produces a change event. Silently, and only for the
very first save: start `arch watch`, save immediately, watch nothing happen once, and then have it
work forever after. **The readiness signal was true a moment before the thing it announced was.**

Fixed by arming the watcher first and announcing second — one reordering, no behaviour change for
anyone who does not hit the window.

**How it surfaced is the part worth keeping.** The end-to-end case in `test/cli-commands.test.ts`
uses that banner as its "ready" signal, so it was *probabilistically* sensitive to the race: it
went red on one CI leg of one run and green on a re-run, which reads as flakiness. It is not.
Inserting a 1.5 s delay between the two lines makes it fail every time; moving the delay to the
other side of the reordered pair makes it pass. That pair of runs is the proof, and neither the
red run nor the green one was.

`test/watch-arming.test.ts` pins the ordering, and pins that nothing `await`s between the two —
correct order alone is not enough, since a suspension point reopens the same window. It is a
structural test and says so: a timing test for a race is a test that reports the race as
flakiness.

### The docs site can read the language it documents

ArchLang source rendered in **one flat colour** everywhere the documentation site showed it —
which is nearly everywhere, since every plain ```` ```arch ```` fence becomes a live `<ArchLive>`
editor. The cause was a hand-typed keyword `Set` of about two hundred words inside
`CompileSeam.vue`, carrying a comment asking the next person to keep it in step with
`src/grammar/tokens.ts`. It was already behind it, and nothing could have said so: a highlighter
that misses a word does not fail, it just draws that word as an identifier.

`docs-site/.vitepress/theme/arch-highlight.js` replaces it, **generated by
`scripts/gen-grammars.ts` from the same `KEYWORDS`/`RULES` tables as the TextMate grammar and the
playground's CodeMirror mode** — a third renderer off one source rather than a fourth hand-typed
copy. It deliberately adds no fifth copy of the palette either: it emits `ahl-<name>` classes
whose suffix *is* a token category, coloured once by `.ahl-*` rules at the foot of `style.css`.

Two tests hold it there. `test/arch-highlight.test.ts` welds the generator's vocabulary to
`KEYWORDS` and its class list to those CSS rules, and pins the three properties its `v-html` call
sites depend on. `test/grammar-drift.test.ts` welds the committed artifact to the generator.

**And the vocabulary gate found something.** `test/closed-vocabularies.test.ts` asserts that every
member of every closed value set — `AUTO_DIMS_MODES`, `NORTH_DIRS`, `PAPER_SIZES`, `DOOR_KINDS`
and the rest, which have lived once in `src/ast.ts` since v1.26.0 — also appears in `KEYWORDS`.
`street` and `hemisphere` did not. They shipped in **v1.25.0**, are documented in the spec's own
`site` grammar line, and are accepted by the parser — and every renderer had been drawing them as
bare identifiers ever since, because a word that leads a clause is a setting keyword and nobody
had put them in the table. Adding them moves `KEYWORDS` from 136 entries to 142 and changes no
behaviour beyond how the three grammars colour them.

**The home page's drawings are now doors.** Each plan pictured on the landing page carries an
"Open in Playground" link whose `#z=` payload is minted at build time by `sync-docs.mjs`, reusing
`gen-permalink.mjs`'s `encodePlanHash` — so they are real `<a href>`s: middle-clickable,
crawlable, no async handler. That also means nothing in a browser would ever notice the map going
stale, or a card pointing at a plan it is not showing. `docs-site/e2e/homepage-links.spec.ts`
decodes each real href through the **playground's own** decoder and byte-compares the result
against `examples/<name>.arch` on disk.

No `src/` behaviour change beyond the two table entries; no golden, snapshot or example SVG moved.

### `paper/` — three papers, and the numbers in them are generated

Adds `CITATION.cff` and a `paper/` working set: three papers (a full-length paper, a
4-page short paper, and a tool paper), a 136-entry bibliography, the harnesses and
datasets behind every empirical claim, and three checkers that gate them. **No `src/` change, no
language change, and nothing in the npm tarball moves** — `package.json`'s `files` field does not
include any of it.

The reason it lives in the repository rather than beside it is the papers' own argument. Every
structural number they cite — error-code counts, keyword counts, lint rules, CLI commands — is
interpolated from the compiler's own tables by `npm run gen:paper-facts` and **drift-gated by
`npm run check:drift`**, so a `.tex` file cannot state a count the compiler disagrees with. A
paper claiming that hand-copied facts rot, whose own facts were hand-copied, would be the defect
it documents. It earned that twice within a day. An audit written before the generator existed
reported "136 keywords" alongside component counts summing to 142 — not a miscount, but a file
sampled twice while a change to the keyword table was in flight, so the total described the
committed source and the components described the working tree. The generator then made the
same mistake in the other direction: it was run against that same uncommitted tree, so the
committed facts claimed 142 while the committed source said 136, and **the drift gate this
working set adds failed CI on the very next push**. A description taken by hand from a moving
subject can be wrong about which version of the subject it describes.

Scale facts (lines of code, commit counts, test counts) deliberately go the other way. They move
on every commit, so gating them would fail `check:drift` on unrelated work and train people to
regenerate without looking. They live in `paper/scale-snapshot.json`, written on purpose by
`npm run paper:snapshot -- --date YYYY-MM-DD`, with the date an argument rather than a clock read.

- **`npm run paper:check`** — one command over all three papers: banned claims and retracted
  figures, and the build with its page limits and citation
  closure. **All three checkers are proven non-vacuous by planting a fault and watching them
  fail**, and each records in its source what it missed before that proof: a page counter that
  scraped compressed object streams and reported a one-page paper as 47; a citation check that
  short-circuited on `\nocite{*}` and waved a misspelled key through; and a banned-claim check
  that matched against unwrapped source, so a phrase split across a newline evaded it.
- **`paper/experiments/`** — the corroboration scripts (each takes a clone path, exits non-zero
  when its evidence is absent), the mutation harness with a `--check`/`--recover` pair and a
  `SAFETY.md`, the ecosystem scan, and `verify-findings.mjs`, which recomputes every figure in the
  ecosystem write-up and asserts eight identities between the tally and the per-package rows.
- **`CITATION.cff`** — validated against CFF 1.2.0 with `cffconvert`. `.zenodo.json` is
  deliberately **absent**: Zenodo ignores `CITATION.cff` entirely when both are present, and
  adding it would leave two descriptions of one artifact with one silently unread.

### The showcase, redrawn

Twenty-seven examples where there were fifteen, every drawing in the README generated rather than
hand-committed, and a gate so the pictures cannot drift from the compiler again. No language change:
**no new keyword, no new `E_*`/`W_*` code, no `src/index.ts` change**, and every existing example is
byte-unchanged.

The finding that made this more than an authoring exercise: **the three example SVGs the README had
always shown were hand-committed and never re-rendered.** Nothing regenerated them, nothing compared
them to the compiler, and the only way to notice was to look at the picture — so for months the
project's front page showed `studio`, `two-bed` and `attached` as they compiled *before* the
opening-void fix, the fixture-orientation fix, the miter-limit cap and the label-placement pass. Four
separate rendering changes, invisible. Every other artifact in this repo derived from `src/` has a
generator and a drift gate; these did not, purely because nobody thought of an SVG as generated.

#### Added

- **Twelve new examples**, each the flagship of exactly one thing:
  - `laneway-house` — the SIGNATURE plan, and the new README hero. 49 m² in which **nothing is
    positioned by hand**: every opening is pinned to a run distance along a named wall, every fixture
    resolves against a room or a wall, the bath/bedroom pair is laid out by `strip`, and `site`
    names the two facades the plan turns on.
  - `one-room` — the smallest plan that draws anything at all. One room, one door, one window; the
    plan you read first, and the golden that has nothing else to blame when the common path moves.
  - `tiny-house` — a dwelling on a trailer footprint: one wet room, one everything-else.
  - `garden-loft` — a studio over a garage: `strip`, an on-wall run, and a single stair.
  - `courtyard-house` — a ring of rooms round an open court, and the first shipped plan whose room
    centroid lands **off its own floor**. The case where a window's outward face is not the side its
    bounding box suggests.
  - `townhouse` — three storeys in one file (A3 portrait at 1:50), one stair shaft, one drawing per
    page. The first example with a *middle* storey, where a per-level fault has a page above and
    below it to hide between.
  - `terrace-row` — one inline `component`, `place`d four times with alternating `mirror x`, unit widths from a `let` array, `theme blueprint`; the whole row is written once.
  - `hexagon-pavilion` — six wedge-shaped `room … polygon` galleries round a hexagonal core: oblique
    mitres, and every room labelled by hand because a wedge's centroid is the worst place available.
  - `library` — a public building on a real sheet (A2 at 1:200) with axes, a room schedule and a
    legend, wrapped round a circular reading room.
  - `transit-hall` — a station concourse: paid and unpaid sides, a generated run of gates, kiosks
    and WCs (A2 at 1:200).
  - `clinic` — six consult rooms as `place`d instances off one corridor, grouped by `zone`.
  - `materials` — the first and only shipped example to use `style <kind> { … }` and wall
    `material`, which is how the formatter bug below was found.
- **`npm run gen:example-svgs`** (`scripts/gen-example-svgs.ts`) — the ninth drift generator. It
  renders the twelve `examples/*.svg` the README embeds from their `.arch` sources, and its curated
  `README_SVGS` list is **imported** by `scripts/check-drift.ts` rather than retyped, so a name added
  in one place is gated in the other with no second edit. Added to `gen:all` and to CI's
  `check:drift`; the artifact count goes from nine to twenty-one.
- **`test/example-svgs-drift.test.ts`** — the gate, with two laws. Every `README_SVGS` file on disk
  must equal an in-memory `compile()` of its source; and the curated list and the README's `<img>`
  tags must agree **in both directions** — a drawing the README embeds with no generator entry is
  one that will rot, and a listed name the page never shows is dead weight. The second law is what
  keeps a *curated* list honest, which is the only reason a curated list is acceptable here (an SVG
  per `.arch` would put ~27 large blobs in every diff for no reader).
- Nine new visual goldens plus three per-page `townhouse` goldens, and fourteen new SVG snapshots.
  No existing golden or snapshot moved.

#### Changed

- **README hero and gallery, rewritten around the new corpus.** The hero fence is
  `examples/laneway-house.arch` verbatim, its prose re-cut to what that plan actually demonstrates,
  and both of its permalinks re-minted with `scripts/gen-permalink.mjs`. The gallery is a nine-cell
  table chosen for what reads at 270 px, plus a two-cell row for the A3 sheet drawings, and the
  "Also in `examples/`" paragraph is now the whole corpus grouped by what each plan is there to show.
  Every drawing on the page is now generated, so the README and the compiler cannot disagree.
- **`examples/studio.svg`, `two-bed.svg` and `attached.svg` re-rendered** — the first time since they
  were committed. They now show what the current compiler produces: opening voids that cut the wall
  instead of painting over it, correctly oriented fixtures, mitre-capped wall joints, and room labels
  relocated off the furniture and dimension text they used to sit under.
- **`test/levels.test.ts`'s corpus sweep is now derived, not listed.** It excluded `two-storey.arch`
  **by filename**, which meant a second multi-storey example could silently join the level-free sweep
  or silently dodge it. The predicate is now `HAS_LEVEL = /^\s*level\s+-?\d+/m` read from the source,
  both sides are asserted non-empty, and a companion case requires every multi-storey example to
  compile to more than one page. `townhouse.arch` joined both with no edit to the test.
- **`test/schedule.test.ts`'s `TABLE_EXAMPLES` allow-list is now derived too**, for the same reason:
  a hand-written two-name list was fine while the answer was two names, and six examples opt into
  `schedule`/`legend` now. The replacement asserts something the old comment could only *state* —
  that an example may opt in only together with a golden rendered from it.
- **Docs site and playground rewired** to the new corpus (docs home hero, cards, facts band and
  guide; playground grouped presets, a new default plan, and the embed fallback).
- `test/fixtures/vocabulary-equivalence.json` gains a pinned row set per new example (additions
  only — no existing row changed).

#### Fixed

- **`arch fmt` silently rewrote every `style <kind> { … }` block into one the parser rejects.** The parser resolves a friendly attribute (`stroke`, `fill`, `label`, `hatch`, `leaf`, `pane`, `opening`, `area`) to a canonical `Theme` key and stores *that*; the formatter printed the canonical key straight back out (`style wall { wallStroke: "#…" }`), which the next parse refuses with `W_UNKNOWN_STYLE_KEY` — so `format(format(src))` emitted an **empty** style block and a formatted file rendered in different colours than the file it came from. `src/theme.ts` now exports `styleKeyFor()`, the inverse of `resolveStyleKey()` derived from `STYLE_KEYS` itself, and the formatter prints the friendly key (falling back to the raw key if a kind exposes none, so nothing is dropped unseen). Same defect class as v1.26.1's door-kind fix: *the one operation a user assumes is safe, quietly changing the drawing.* Pinned by a round-trip law over every `(kind, attribute)` pair in `STYLE_KEYS`, so a new kind or attribute joins it with no edit to the test. `theme { … }` was audited for the same shape and is **not** affected — `resolveThemeKey` accepts the canonical key the formatter prints — and that is now pinned rather than assumed. Found by `examples/materials.arch`, the first shipped example to use `style`.

#### Documented, not fixed

Five findings the new examples ran into are recorded in `docs/backlog.md` → "Found while redrawing
the showcase", each with its reproduction: `schedule rooms` and `place` are effectively unusable
together (every instance is an implicit zone, so N components print N one-row groups); `on <wall> at
<pos>` takes a literal, so a generated run of openings must fall back to absolute coordinates;
`strip` cannot nest inside `zone`, so strip rooms fall into the schedule's `(no zone)` group;
`dims auto all` prints wall-thickness readings inside the poché; and the margin tables can push a
page **past its own declared paper** while `describe().sheet.fits` stays `true` and no
`W_SCALE_OVERFLOW` is raised — the same "a promise quietly not kept" class v1.26.1 closed.

### A mutation survivor that turned out not to be a bug

**`transformArc` is correct. Nothing was checking that it was.** Two hand-authored mutations of
`src/frame.ts` — drop the sweep flip a reflection owes a curve, and swap `atan2`'s arguments when
re-deriving `start` — both change rendered SVG bytes on a plan a user can write, so neither is an
equivalent mutant. The second survived **all 2709 tests in the repo**. The verdict is the one worth
writing down: the shipped code was right, and no test could have told you.

Why it hid. `place` carries a resolved element into plan coordinates through one exact isometry, and
for a straight edge "exact" is the whole story — integer arithmetic, asserted bit-for-bit in
`test/frame.test.ts`. A curve is the one thing a frame touches that is not a point: an `Arc` carries
`start` as an **angle**, so the transform has to re-derive it from the transformed centre and
endpoint, and the sweep's rotational sense has to reverse when the frame reflects. The suite's only
assertion about any of that compared two `Math.sign`s — enough to say a mirrored counter-clockwise
curve reads clockwise, not enough to say **where the curve went**. Nothing anywhere asserted where a
transformed arc's points actually land, and `start` — the angle every point of the drawn curve is
measured from — had no assertion at all. Nor is it reflection-only: a component `place`d with a plain
translation goes through the same re-derivation, which is why its mutant survives a suite that
renders a curved flagship (`examples/aquarium.arch`) on every run.

- **Seven tests added to `test/frame.test.ts`**, pinning the law rather than the bytes. A snapshot
  here would have pinned whatever the code did, right or wrong; what is asserted instead is that **a
  frame carries a curve pointwise** — `arcPointAt(t) ∘ transform === transform ∘ arcPointAt(t)`,
  which is what "a frame is an isometry" *means* for an arc, and which endpoints alone cannot say
  (the two arcs of a circle through the same pair of points differ only in which way round they go,
  and that is exactly what a reflection changes). Alongside it: the radius, centre and both endpoints
  ride the frame exactly; the sweep is exactly negated under `det < 0` and exactly preserved
  otherwise; and `start` is checked non-tautologically — walking `r` out of the transformed centre
  along it must arrive at the transformed endpoint, rather than reading the angle back with the same
  `atan2` the implementation used. All twelve frames a `place` can spell, on a deliberately lopsided
  arc, because a symmetric fixture lets a swapped `atan2` pass by accident.
- **One end-to-end case on the drawn primitives**, in the units a reader can check by eye: a
  semicircular bay bulging 2000 mm left of its own origin, placed twice with the second mirrored
  about `x = 10000`, must span `[10000, 12100]` and carry the clockwise SVG sweep flag. Keep the
  sweep and it spans `[7900, 10000]` instead — the same two endpoints, the same radius, and a bay
  curving into the building.
- **`test/frame.test.ts`'s "no epsilon anywhere" header is now "no epsilon, with one bounded
  exception", and says which.** Everything a frame's integer arithmetic touches stays exact; the
  tolerance appears only on the two laws that sample a curve through `cos`/`sin`, at ~1e-12 relative
  — twelve orders below `fmt()`'s output quantum, against mutants that miss by hundreds of
  millimetres.

**No `src/` change, and no golden, snapshot or example SVG moved** — the byte-identity law is
satisfied structurally here, not measured, because the compiler was already right. One process note
worth carrying: the sweep mutant read as a survivor only against the suite list the experiment
declares for `src/frame.ts`; the full run does kill it, from `test/curves.test.ts`. A mutation score
is only ever a statement about the suites you pointed at.

## [1.26.1] - 2026-08-13

**Five shipped surfaces that no test ever executed.** v1.26.0 made the language's *descriptions* of
itself agree with the parser. This release does the same thing one layer out, for the language's
*behaviour*: every fix below is a documented promise that the code had quietly stopped keeping, and
every one was found by **running** the surface rather than reading it. `arch watch` had not watched
since v1.1.0 — twenty-five minor releases — while the manifest and `docs/cli-reference.md` both
advertised "recompile on save". Poché was dropped from **every PDF ArchLang has ever exported**.
`arch fmt`, the one operation a user is entitled to assume is safe, silently turned a pocket door
into a hinged one. `W_DIM_INSIDE` offered a machine-applicable fix that 2-cycled forever. And
`toPdf` was the single shipped output format without the byte-determinism this project treats as an
iron law.

None of these are subtle once executed, and that is the finding: the gap was never analysis, it was
**invocation**. `arch watch`, `arch fmt` and `arch manifest` had zero end-to-end execution in the
suite; `src/lint/measure.ts` and `src/frame.ts` had no direct caller in any test; the flagship
determinism property fed `fc.string()` into a plan body and produced **zero** walls, rooms, openings
or fixtures across 5000 samples; and three separate gates opened with an `if (…) return;` that
reported a pass having asserted nothing. Those are all closed here too, which is why a patch release
carries +4900 lines.

Everything here is a bug fix restoring documented behaviour: **no new keyword, no new `E_*`/`W_*`
code, no new public export** (the new `dimLineMid`/`dimSwapped`/`dimReadsInside` in `src/geometry.ts`
and `RESIDENT`/`CommandResult` in `src/cli/io.ts` are internal — `src/index.ts` is unchanged).

> **Three of these fixes change observable output or behaviour, on purpose.** A PDF exported by
> 1.26.1 differs from one exported by 1.26.0 — it gains one filled path per hatch primitive
> (+31 B on `studio.arch`) and its `/CreationDate` and trailer `/ID` become constants. `arch fmt`
> now emits door-kind clauses it previously dropped, so a formatted file can differ. And `arch
> watch` no longer exits after its first compile, so a script that relied on it terminating will
> now block. Each restores what the docs already promised, which is why these are patches and not
> breaking changes — but if you diff PDF bytes across the upgrade, you will see a change.

### Fixed

- **`arch watch` did not watch, and had not since v1.1.0.** `src/cli.ts` dispatched
  `process.exit(await cmdWatch(args))` while `cmdWatch` returned `EXIT.OK` immediately after
  installing `watchFile` — so the exit killed the process the watcher had just armed. It compiled
  exactly once, printed `watching <file> … (Ctrl+C to stop)`, and died at ~622 ms. It regressed in
  `3a368eb`, the refactor that turned an if/else chain into `switch` + `process.exit(await
  cmdX())`; the pre-refactor branch had no exit and stayed alive on the handle.

  The real defect is that `number` cannot express *"this command does not return"*, so `EXIT.OK`
  and "finished" had been silently identified. Fixed with a `RESIDENT` sentinel
  (`CommandResult = number | typeof RESIDENT`) that `cmdWatch` returns after installing the
  watcher, and one `finish()` helper in `cli.ts` that every dispatch arm routes through — chosen
  over a local `if (code !== EXIT.OK) exit(code)`, which reproduces the exact conflation that caused
  this, and over a `resident: true` manifest flag, because a resident command can still fail before
  becoming resident (`watch -` exits 3), making residency a property of the *run*, not the verb.
  A second latent bug fixed inside `cmdWatch`: the recompile promise was not caught, and an
  unhandled rejection is a hard process exit in Node ≥ 15 — so a single unwritable output would
  have killed the watcher that exists to survive exactly that. A failing *initial* compile still
  deliberately does not stop the watch.
- **Poché was dropped from every PDF ArchLang has ever exported.** `drawNode`'s switch had no
  `hatch` case and no `default`, and the `wallFill` layer is exactly one hatch primitive — so every
  wall printed as a hollow outline. Poché is how a floor plan distinguishes structure from space,
  so this was an incomplete drawing rather than a variant rendering. Nobody chose it: the module
  header already documented the intended behaviour and `fillColor`'s `url(…) → theme.pocheBase`
  branch already existed, dead purely because the primitive never reached the switch. A hatch *is*
  the same multi-loop nonzero path a region is, so the two now share one case. The absent `default`
  was half the finding, so there is now an exhaustiveness guard (`const unhandled: never = prim`):
  a new `ScenePrim` fails the typecheck at that line instead of being dropped the same silent way.
- **`toPdf` was not byte-deterministic.** pdfkit defaults `info.CreationDate` to `new Date()` and
  derives the trailer `/ID` as an MD5 over the info dict, so two renders of the same Scene differed
  — leaving PDF the one shipped format without the guarantee this project treats as an iron law.
  Fixed by passing the Unix epoch, `(D:19700101000000Z)`: a sentinel two decades older than the PDF
  format reads correctly as "this is not a timestamp", where a plausible date would be worse than
  useless because it would be believed. `SOURCE_DATE_EPOCH` is deliberately **not** honoured —
  reading `process.env` in `src/` outside the CLI would violate the purity law, and the `World` seam
  exists for that. Both fields are fixed-width, so no offset, xref entry or `startxref` shifts.
- **`arch fmt` silently turned a pocket door into a hinged one.** `format()` printed neither a
  door's leading kind word nor its `slide`/`open` clauses, so
  `door id=d1 pocket on w1 at 50% width 900 slide left` came back as
  `door id=d1 on w1 at 50% width 900` — a swing arc that should not exist, a different SVG,
  `describe().doors[].kind` gone, and `W_POCKET_RUN` no longer applying to a panel that still has
  nowhere to slide. Shipped in v1.25.0 alongside the door kinds and live through v1.26.0, in the
  CLI, in `arch fix`'s write path, and behind the playground's Format button. The suite could not
  see it because every hand-written fixture that formats a door uses `hinged`, which the resolver
  drops anyway, so it round-tripped by accident. Note that `open 0` is legal *and falsy*: the
  printer tests for **presence**, so a shut panel is not re-formatted to the default.
- **`W_DIM_INSIDE` offered a machine-applicable fix that never converged.** The fix swapped a
  dimension's endpoints, which flips which side the offset falls on — but on a dimension running
  *through* the building the line reads inside either way, so the warning fired again next pass, the
  same fix was offered again, and it swapped back. Forever. `arch fix` therefore burned its whole
  bounded pass budget on such a plan and the output depended on the **parity** of the budget, which
  is worse than offering no fix at all (ADR 0011's premise is that a machine-applicable fix moves
  the plan toward correctness). Root cause was structural: the detection logic lived inline in the
  lint rule, so the fix producer had no way to ask it anything and offered a swap it had never
  evaluated. Extracted to `src/geometry.ts` as `dimLineMid` / `dimSwapped` / `dimReadsInside`,
  beside `doorSwing` for the same reason — derived geometry shared by a rule and a producer.
  `dimSwapFix` now re-asks that predicate of the *swapped* dimension and returns `null` when the
  answer is still "inside". **No offset is invented in its place** — guessing one would be the
  invisible architect ADR 0005 rejects. The hint and the catalog's fix prose follow the same
  predicate, so neither promises an automatic fix that does not exist.
- **The playground's status flash could be wiped by its own predecessor.** `flash()` never cleared
  the previous restore timer, so two flashes inside 1200 ms let the first one's timer erase the
  second; and it captured `prev` on every call, so that timer restored a stale flash message as if
  it were the resting status.

### Added

- **`examples/bungalow.arch` — the orientation-and-openings flagship.** Zero of the 18 shipped
  examples used `site`, `street`, `hemisphere`, `pocket`, `sliding`, `barn`, `bifold` or `slide` —
  the entire v1.25 language surface was invisible to readers and to models, which learn far more
  from a worked plan than from a grammar line. A single-storey suburban house, 102 m², 8 rooms,
  whose plot fronts the street on the **south in the southern hemisphere**; that one declared fact
  drives the layout, because `back` and `equator_side` are then the same side, so the house turns
  away from the road — living room and both bedrooms on the north facade, service band along the
  street. The three non-default door kinds are each where a builder would put one (a garden slider,
  a pocket off a 1500 mm corridor, a bifold into the laundry). Both orientation claims were verified
  by **counterfactual**: reversing the pocket's `slide right` produces *"needs 850 mm, only 500 mm
  available, 350 mm short"*, and deleting Bedroom 2's north window produces
  `W_ROOM_NOT_EQUATOR_FACING`. It immediately earned its keep — `test/format.test.ts` already
  compared `compile(src)` to `compile(format(src))` across `examples/`, so the gate was real and its
  corpus was empty of every form that could fail it; adding this file turned it red against the
  unfixed formatter. A SHA-256 sweep over all 14 pre-existing examples on four artifacts (SVG
  including `pages[]`, ASCII, `describe()`, `lint()`) shows every hash identical.
- **`test/arbitrary-plan.ts` — a generator that emits valid plans by construction.** The flagship
  determinism property fed `fc.string()` into a plan body: of 5000 samples, 523 compiled clean —
  every one an empty or whitespace body — and **zero** produced a single wall, room, opening or
  fixture, so the property that reads as "compile is deterministic" was asserting almost nothing
  about the rendering path. The new generator builds a small grid inside one closed shell with
  everything the grid cannot express (polygon and circular rooms, arc walls, relational placement)
  in an annex clear of it; all 3000 samples render, ~158 geometry elements each. Every closed value
  set is imported from its owner, so a new door kind or anchor joins the corpus with no edit.
  Proof it was worth doing, via a planted iteration-order bug in `lowerWalls`: the old property
  passed 300 runs, the new one failed after 5 tests and shrank to 6 readable lines. Both
  `fc.string()` properties are **kept** — hostile input is the right corpus for "never throws". New
  properties cover determinism over `svg` *and* diagnostics, cache transparency, byte-identity under
  adding `site` and under wrapping in `zone` (the law every feature currently pins with a
  hand-written fixture pair, now generalised), format idempotence, format-preserves-the-drawing,
  `repair` determinism / never-breaks / moves-no-room, and `applyFixes` convergence.
- **End-to-end coverage for the three commands no test had ever invoked** — `arch watch`, `arch fmt`
  and `arch manifest`, plus `serialize.ts`'s `runPool` / `aggregateExit` / `perFileJson`, the
  concurrency and exit-code aggregation behind `arch batch`, which had zero references anywhere in
  the suite. Exit codes are the agent contract, so a wrong one ships silently — the batch tests pin
  the documented contract against real mixed inputs including the precedence rule (a missing file
  alongside a bad plan must report `2`, user-source outranking IO), and `runPool`'s bounded
  concurrency is proven with hand-controlled deferreds rather than timers.
- **Direct coverage for `src/lint/measure.ts` and `src/frame.ts`,** neither of which any test
  imported. 36 tests for the measurement arithmetic that decides both the numbers a reader is told
  and, through `shortfall()`, whether a deficit is reported at all — the strongest being
  cross-module and unreadable from either side alone: `frontGapMm` agrees with `frontClearanceRect`
  about which way a fixture faces for all four quarter-turns. 43 tests for the exact-isometry layer
  behind `level` and `place`, with no epsilon anywhere: `compose ∘ inverse` exact both ways,
  `det` negative *exactly* for reflections, and the handed rules asserted on the fields — `swing`
  flips for all eight reflecting frames and none of the four rotations, `hinge` deliberately does
  not. 27 of 28 planted faults were killed; the survivor is provably an equivalent mutant.
- **`editors/vscode/test/lockstep.test.ts`** — the extension's core dep range must now be a
  **string** equal to `^` + the root version, mirroring the MCP shim's guard, so every core release
  reddens it on purpose until someone consciously re-pins. The range had sat two releases stale at
  `^1.24.0` precisely because nothing checked it. It is not redundant with `stdio.test.ts`: the
  `__CORE_VERSION__` stamp asserts the *bundle* is fresh and stayed green the whole time, because
  esbuild resolves the workspace symlink regardless of what the manifest declares. Only the manifest
  had rotted.
- **`scripts/coverage-zero-report.mjs`** — names modules sitting at zero coverage in the Node-22 CI
  step summary, which a four-line total cannot show. Advisory in the strongest sense: it catches its
  own errors and forces exit 0, so it cannot turn a green run red, and it adds no thresholds and no
  allowlist.

### Changed

- **Three gates that could not fail now fail visibly.** `test/png.test.ts` opened each case with
  `if (!(await hasResvg())) return;`, so on any machine without the raster dep all three reported
  **passing** having asserted nothing about the PNG backend — including a CI run whose install had
  quietly stopped pulling `optionalDependencies`, which is the one situation where the silence
  matters. Both pdfkit gates (`test/export-pdf.test.ts`, `test/sheet.test.ts`) used `skipIf`, honest
  in the reporter but never hard-failing, so the same broken install would silently stop testing a
  **published** output format. All are now required in CI and skip visibly by name locally, proven
  against copies with the specifier mangled. `test/readme-permalink.test.ts`'s `deflate-raw` gate
  becomes `it.skipIf` — deliberately **not** a CI throw, since the Node 18/20 matrix legs
  legitimately lack the capability and a hard fail would redden two thirds of the matrix for a
  supported runtime. PDF backend coverage went 4 → 16 tests, `src/export/pdf.ts` 83.79% → 95.83%
  lines.
- **A flaky playground E2E spec was reproduced rather than guessed at** — 6 failures in 20
  full-suite runs, all `Received: "ready"`, i.e. the poll never saw the flash at all.
  `loadSource()` restarts the 250 ms debounce whose `render()` paints over the status, so the
  assertion was polling a value with a ~250 ms lifetime and a longer timeout only widens the window
  it is already inside. Replaced with a causal witness: a `MutationObserver` installed before the
  action records every value painted, so a paint that survived 5 ms is as assertable as one that
  survived 5 s. Six assertions had the defect, not one. Result: 0 failures across the reproduction
  command and 500 consecutive passes.
- **`W_DIM_INSIDE`'s catalog remedy prose** no longer promises a machine-applicable fix
  unconditionally; it states when there is one and what to do when there is not.
  `docs/error-codes.md` and `llms-full.txt` regenerated.
- **MCP shim 0.2.6** and **VS Code extension 0.15.1**, both re-pinned to `^1.26.1`. The shim's bump
  is mandatory and version-bump-only for the familiar reason: `llms-full.txt` is one of its five
  **pack-time-baked** resources and it changed, so under the pack-time law only a version bump ships
  the refreshed text — published 0.2.5 would keep handing hosts the old `W_DIM_INSIDE` prose. (It is
  the only one of the five that moved this release.) The extension bundles the core at build time,
  and nine core `src/` files changed including `format.ts`, `fix-producers.ts`,
  `lint/rules/dims.ts` and `geometry.ts`, all of which reach the bundled LSP server — so its
  diagnostics and quick fixes differ.

## [1.26.0] - 2026-08-12

**The language's descriptions of itself, made honest.** No new syntax — instead, the four artifacts
that *tell a model what ArchLang is* were checked against the parser for the first time, and every
one of them was wrong. `spec.llm.md` taught seven incorrect grammar lines, four of which do not
compile. `grammars/archlang.gbnf` — a constrained-decoding grammar whose entire job is to make
invalid output impossible — derived eleven forms the parser rejects. `src/index.ts` withheld seven
types that `describe()` hands you at runtime, leaving them readable but unnameable. And `room …
align <word>` accepted any word at all, silently drawing the plan as if the clause were absent.

The root cause is one shape repeated: **a fact about the language, retyped by hand into something
that describes the language.** `check:drift` cannot see it — it proves a generator reproduces its
own output, never that the output is true, and the proof is that the two hand-typed generators had
the *same* forms right and wrong in different places while both stayed green. So the fix is
structural rather than textual: the value sets now live once in `src/ast.ts` and interpolate into
every description of them, and `test/spec-forms.test.ts` **executes** the reference — 44 documented
forms must compile, 19 documented illegalities must be refused with their catalogued code. A
grammar line that is wrong no longer merely reads wrong; it fails.

Measured downstream in ArchCanvas before the fix: **11 of 18 generations failed to compile**,
dominated by the furniture forms the reference taught.

### Added

- **`E_ROOM_ALIGN` and `E_ROOM_ALIGN_AXIS`** — two catalogued codes for a relational room's `align`
  clause, both replacing a silent wrong position. They are deliberately separate codes, not one
  with two messages: "unknown edge" is literally false when the word *is* a known edge, and
  `arch lint --code` can now separate "I typo'd" from "I used the wrong axis". Both carry a
  machine-applicable fix that rewrites the offending word alone, so labels, `gap` and expressions
  survive and two bad rooms fix in one pass.
- **`test/spec-forms.test.ts` — the agent reference is now executable.** 44 positive snippets assert
  every documented form compiles with zero errors; 19 negative snippets assert every illegality the
  page names is refused *with its catalogued code*, distinguishing a code-less parse error from a
  resolve-time `E_*` and routing the soundness codes through `lint()` rather than `compile()`. What
  makes it permanent is the binding: keyword set-equality catches a new keyword, a new pure
  `clauseAtoms()` catches a new clause, and the positive corpus catches a wrong *order* — a snippet
  written by copying a grammar line will not compile if the line is wrong. `clauseAtoms` is the exact
  inverse of `assertDoorEnumsRendered`: that asserts a table entry has a rendering, this asserts a
  rendering has an exercise. Non-vacuity is proven rather than asserted — a planted clause with no
  snippet is shown to be caught while the unplanted line is shown clean, so the miss is the plant.
  The eight whole-plan spatial codes it cannot reproduce live in a `NOT_REPRODUCED_HERE` map, each
  naming its owning suite, with a second assertion that deletes stale entries.
- **An agreement corpus in `test/gbnf-drift.test.ts`** — 71 plans run through both the bundled GBNF
  recognizer and the real `compile()`, asserting the two verdicts match. The expected verdict is
  taken from the compiler on every run, so there is no column to edit: it can only be greened by
  fixing the grammar or changing the language. Against the previous grammar it fails 24 agreement
  cases; against this one, 113/113.
- **Seven public type exports that were missing from `src/index.ts`** (issue #61 item 3). Types
  reachable from `describe()`'s `SceneSummary` were readable but **unnameable** by a TypeScript
  consumer — you could read `summary.access.rooms[0].reachable` and never annotate, wrap or narrow
  it in a signature. Now exported: `OpeningSummary`, `InstanceSummary`, `AccessGraph`,
  `AccessRoomNode`, `AccessEdge` (the three the agent self-correction loop tells models to read),
  plus `DoorKind` and `RelatedSpan`, which the new guard found on its first run. The `Access*` trio
  is declared in `analyze.ts` but leaves through `describe.ts`, because `describe()` is the only
  public value that surfaces them — the export path matches the consumption path. Exports only:
  no behaviour, no output byte, and `CompileResult` stays append-only.
- **`test/public-surface.test.ts`** — the guard that makes the above non-recurring. It runs the
  TypeScript compiler over `src/index.ts`, walks `SceneSummary`'s declaration **transitively**
  through every type reference into whatever `src/` module declares it, and asserts each name is in
  the index's export set. The requirement list is **derived, never retyped**: add a field whose type
  lives in an unexported module and it goes red with no edit to the test. Documented in
  `docs/testing.md`.

### Fixed

- **`room … align <word>` accepted any identifier and silently drew the leading edge.** `align
  sideways` compiled clean and laid out exactly as `align top` — a typo produced a wrong plan and
  reported nothing, while every other closed value set in that statement refuses. This is the
  project's own silent-wrong-position family, one level up from geometry. Parse now checks membership
  against `REL_ALIGNS` and records the offending word and its span; resolve raises **`E_ROOM_ALIGN`**,
  which is what buys a catalogued code, a fix and `file` provenance. `botom` and `centre` get
  did-you-mean fixes; `sideways` gets hints but no fix, because it is beyond `closest()`'s two-edit
  limit and guessing would be worse than declining. `arch fmt` re-emits an invalid word verbatim
  rather than silently deleting it. Nothing was relying on the fallback: a sweep of the examples,
  fixtures, eval corpus and dataset templates found only axis-correct words, and no snapshot, golden
  or example moved.
- **An in-set `align` word on the wrong axis still fell through.** `right-of a align left` drew
  exactly as `align top`, with zero diagnostics, because `alignOffset` falls back to the leading edge
  on any axis mismatch — the same class as the word check, one level down. It now raises
  **`E_ROOM_ALIGN_AXIS`**. The mapping is *not* the clean 3/3 split it looks like: `alignOffset` tests
  for centring before anything axis-specific, so `middle` and `center` are honoured on **both** axes.
  The per-direction accept sets are therefore 4/4 with 8 mismatches, not 12 — refusing all three
  off-axis words would have broken `right-of a align center` and `below a align middle`, which draw
  correctly today. That also makes the fix a translation rather than a guess: every mismatched word is
  the other axis's leading or trailing edge, so `relAlignCounterpart()` names the counterpart directly
  and never declines (`closest()` is the wrong tool here — it would rank the refused word nearest to
  itself). `AXIS_ALIGNS` owns the two per-axis tables and `REL_ALIGNS` is concatenated from it,
  preserving the six-word union byte-for-byte. The sweep found no shipped drawing relying on the
  fallback, but it did find the repo's one cross-axis specimen **inside the fixture added by the
  previous fix**: it pinned all six edges to `right-of`, so two rows were cross-axis and passed only
  *because* the fallback was silent — a test written to prove the accept-set was asserting that the
  silence was fine.
- **`grammars/archlang.gbnf` derived eleven forms the parser rejects.** It is a constrained-decoding
  grammar shipped in the repo, served at archlang.uk and baked into the MCP shim; accepting token
  sequences the parser refuses defeats the one job it exists to do. The dominant defect is a **class,
  not an instance**: every element's optional clauses were rendered `( clause )*`, but the parser
  reads them as a fixed sequence of `if` tests, so both re-ordering and repetition are parse errors —
  `door … swing in hinge left` and `furniture … label "b" size 1000x2000` both derived and both fail
  to compile. Runs of optionals now render in the parser's own order, with `DOOR_ENUMS` key order
  injected rather than retyped and a build-time guard that the order still matches. Also fixed: the
  trailing `wall` clause on `door`/`window`/`opening` (it is `at`-form-only; after `on <wall>` it is a
  parse error — the same defect found while correcting `spec.llm.md`, now consistent between the two
  generators), an empty or single-point wall body, an `arc` as a wall body's first vertex, a two-point
  `room polygon`, `strip`'s cross keyword (which is chosen *by* the direction), `at` inside a strip
  room, and a non-string `style` value. Three **under**-permissive defects — valid forms a decoder
  simply could not express — are fixed too: `paper a4` (the parser upper-cases the size but compares
  the orientation exactly; the asymmetry is now derived from `PAPER_SIZES`), a bare `theme`, and a
  leading-dot number. `ref ::=` was also defined twice, which some GBNF loaders reject outright.
  Three known divergences are **pinned rather than fixed**, each with its recipe: `theme { wall 5 }`
  needs `theme.ts`'s private alias map exported; `place … rotate 45` needs a `PLACE_ROTATIONS` table
  (typing the set into the generator would be the third-copy sin these guards exist to prevent); and
  `level 1.5` is not expressible, because integrality is a property of the value after unit folding.
- **Two structural holes in the spec generator's own guards.** `dims` was a `KEYWORDS.attribute`
  entry that is a *statement*, so it fell between the element-table and control-table set-equality
  guards and was documented nowhere — the same hole that once let `strip` ship unspecced. It was
  wider than diagnosed: `accTitle` and `accDescr` sat in exactly that position too, appearing only as
  bare words in a keyword bullet. A third table now partitions `KEYWORDS.attribute` between statements
  and element clauses, and the five pre-existing setting lines render byte-identically from it.
  Separately, `SCRIPTING_KEYWORDS` carried an unfalsifiable claim — "the prose covers these" — that
  was false for `theme` and `style`; it is now a check that each keyword appears in a code context in
  the *rendered* body, with the generated keyword reference cut first so the check cannot test its own
  input. It failed on exactly those two, which is what forced the missing bullet to be written.
- **Eight closed value sets that existed only as a TypeScript union plus a literal conditional** now
  live in `src/ast.ts` with two real consumers each (a parser accept-list *and* a diagnostic, or an
  element parse *and* its params doc): the relational directions and alignments, the `dims auto`
  modes, the north cardinals, the `strip` directions, the vertical directions, the dim refs and the
  arc directions. Fifteen sets now interpolate into the grammar strings instead of being retyped,
  every one rendering byte-identically — they matched today, and `assertVocabRendered` is what keeps
  them matching: add a value with no rendering and `gen:spec` throws. Two silent documentation gaps
  close alongside them — the wall material list (a wrong guess degrades the drawing with only a
  warning) and the fact that `dims auto`'s mode set is closed at four.
- **Seven of the nineteen grammar lines in `spec.llm.md` were factually wrong, and four taught forms
  that do not compile** (issue #61). The spec is injected verbatim into agent system prompts, shipped
  in the npm tarball, baked into the MCP shim and served at archlang.uk, so a wrong line is a wrong
  model. Measured downstream in ArchCanvas: **11 of 18 generations failed to compile**, dominated by
  the furniture forms the reference taught.
  - `furniture` printed `<category> [id=…]`; the parser takes `id=` **first**, so every id-bearing
    furniture form on the page raised `Expected "at" but found "id"`.
  - The `wall` line **omitted `[id=<name>]` entirely** — the reference never taught how to name a
    wall, while four other lines (`door on`, `window on`, `furniture against wall`, `dim radius`)
    require a wall id. Arguably worse than the reported bug: an agent could not write a valid door
    from the reference alone.
  - `door`/`window`/`opening` read as if the trailing `wall <id|category>` clause pairs with either
    placement form. It is `at`-form-only; after `on <wall>` it is a parse error.
  - `furniture` showed `rotate` on all four position forms, but an `against` piece takes its rotation
    from the wall (`E_FURN_AGAINST`).
  - The **Common-mistakes** table — the most-copied section on the page — taught
    `label "{aream2(W,H)}"` as though `aream2` were a builtin. It is a `let` in
    `examples/parametric.arch`, so the row raised `E_UNKNOWN_FN`.
  - Also: `dim`'s `offset` printed as required (it is optional, default 300), the curve call-outs'
    `[offset]`/`[text]`, `wall`'s `[material … scale/angle]` sub-clauses, and `align center`.

  Rule 6 now leads with **"`id=` comes FIRST"**, correcting the teaching for all ten id-bearing lines
  at once. Root cause: the lines are hand-typed in `scripts/gen-llm-spec.ts`, so `check:drift` — which
  proves *reproducibility*, never correctness — stayed green while the generator reproduced the same
  wrong text every run. The proof that no text-level guard can close this: `grammars/archlang.gbnf`,
  produced by a *different* hand-typed generator, had `wall` and `furniture` **right** the whole
  time. Two generators, the same shapes, disagreeing, both passing drift.
- **A runtime error message promised a release that shipped without the feature.** `room polygon`
  with an `arc` edge said "planned for v1.25" — so a user running 1.25.0 was told to wait for the
  release they were already on. The message (and the matching prose in
  `docs/language-reference.md`) now points at the roadmap and promises no release; the test that
  pinned the version string now pins its **absence** alongside the guidance that must survive.
- **`column`'s `at` was documented as a centre and implemented as a top-left corner.** `resolve`,
  `bounds` and `render` all lay it out with `rectCorners(at.x, at.y, w, h)`, whose first corner *is*
  `at` — consistent with a room's `at` and with every other rectangle in the language (the opening
  elements are the ones that centre on `at`, because they sit on a wall). The **doc** was wrong, not
  the code: the param doc — which surfaces in LSP hover — and the language reference now say
  top-left. No behaviour change.
- **`package-lock.json` recorded the pre-release versions from before v1.25.0 shipped** — root
  1.24.0, vscode 0.13.0, mcp 0.2.3 with range `^1.24.0` — while every `package.json` carried the
  released ones. A plain `npm install` therefore dirtied any clean tree, and CI's `npm ci` installed
  against version metadata that disagreed with the packages.
- **ADR 0010 showed markup two other documents forbid.** Its §9 cited `<meta name="color-scheme"
  content="light dark">` while what ships is `content="light"`, and both ADR 0014 and `CLAUDE.md`
  forbid restoring the two-value form (it re-arms Chromium's Auto Dark Mode, which has inverted this
  site before). The header's binding/superseded split now carves out that clause by name and the line
  is struck with a dated note.
- **`npm run typecheck:all` fails in a fresh worktree with ~67 spurious errors**, and `AGENTS.md` now
  says so. `playground/tsconfig.json` maps the bare `archlang` specifier to `../dist/index.d.ts`; with
  no `dist/` that path misses and TS falls back to the repo-root `node_modules/archlang` symlink,
  which points at `editors/vscode` rather than the core. The 46 `TS2305 "has no exported member"`
  plus 21 knock-on implicit-anys read exactly like a broken public surface, which is maximally
  misleading for anyone working on one. Build first.

### Added — docs

- **`docs/backlog.md`**, the forward-looking work queue: what is deliberately not being done yet, in
  waves, with the trigger that would promote each item.

### MCP shim (`@chanmeng666/archlang-mcp` 0.2.5)

- **Version-bump-only, and the bump is the point.** The shipped sources did not change; `spec.llm.md`,
  `llms-full.txt` **and** `grammars/archlang.gbnf` all did, and all three are copied into the tarball
  at **pack time**, so published 0.2.4 hands hosts the wrong furniture syntax *and* a grammar that
  lets a constrained decoder emit uncompilable output. Only a version bump ships the refreshed
  resources. The core dependency range is re-pinned to `^1.26.0`.

### VS Code extension (`ChanMeng.archlang` 0.15.0)

- Rebundled against core 1.26.0, so the bundled language services learn `E_ROOM_ALIGN` and
  `E_ROOM_ALIGN_AXIS` with their quick fixes. Its `@chanmeng666/archlang` devDependency was pinned at
  `^1.24.0` — **two releases stale**, because unlike the shim's, that range has no lockstep test; it
  is re-pinned to `^1.26.0`. Marketplace upload remains a human web step. Details in
  [`editors/vscode/CHANGELOG.md`](editors/vscode/CHANGELOG.md).

## [1.25.0] - 2026-08-11

**Orientation, openings, and the end of a defect class.** Two new language surfaces — a `site`
block that names the four compass directions a brief actually speaks in, and four door kinds
beside the default `hinged` — plus the closure of a whole family of silent bugs: a position
derived from a shape's *bounding box or centroid* rather than from the shape itself. Six
instances of that class were found and fixed this cycle; the search that locates them is
recorded in `docs/research/2026-08-06-competitor-borrowing-roadmap.md` §9.1.

Every new form obeys a byte-identity law: a plan that does not use it renders, describes and
lints exactly as before. `site`, `door hinged …`, and every unchanged plan are byte-identical,
verified by SHA-256 sweeps over all fourteen shipped examples.

### Added (the two P2 language features)

- **Site & orientation** — `site { street north|south|east|west [hemisphere north|south] }`, a
  plan-level setting that **draws nothing** and names five directions on `describe --json`'s new
  `site` key: `street`, `back`, `equator_side`, `sunrise_side`, `sunset_side`. Those names are
  assertable by name in an intent's `windows.facing` (with `E_INTENT_NO_SITE` when the plan declares
  no site — never a silent pass), and read by one advisory rule, `W_ROOM_NOT_EQUATOR_FACING`.
  **The `_side` names are a drafting heuristic for an aspect, not a daylight measurement** —
  ArchLang still has no sun model, no latitude and no date, and every surface that emits them says
  so. A plan with no `site` is byte-identical everywhere.
- **Door vocabulary** — a bare kind word may lead a `door` statement
  (`door pocket on w1 at 40% width 900 slide left`): `sliding`, `barn`, `bifold` and `pocket` beside
  the default `hinged`, plus `slide left|right` and a drawing-only `open <0..1>`. A non-hinged leaf
  sweeps nothing, so `doorSwing()` returns `null` for it and `W_SWING_OBSTRUCTED` stops applying —
  its remedy set now names the kinds that solve it — while every doorway rule (adjacency, landing,
  clear width) is unchanged. New codes `E_DOOR_KIND_CLAUSE`, `E_DOOR_OPEN_RANGE` and
  `E_DOOR_KIND_CURVED` **refuse** a wrong pairing rather than draw it as if the clause were absent,
  and the new `W_POCKET_RUN` measures the wall a pocket panel must slide into — truncated at any
  intervening opening — against `width + max(50 mm, width × 5%)`, carrying the reverse-slide rewrite
  as its only applicable fix. A plan naming no kind is byte-identical, and `door hinged …` is
  identical to omitting the word.

### Fixed (follow-ups opened by the Batch-3 pass)

- **`describe().windows[].facing` found a window's outward side by comparing it to the bounding-box
  midpoint of the room union.** A **courtyard** plan puts that midpoint *inside the courtyard*, so
  every window on a courtyard wall was silently reported facing backwards — as was every window on a
  `polygon` or `circle` host room's wall, which takes the same branch because such a room has no four
  sides to pick the nearest of. The outward side is now found by **probing one wall thickness off
  each face of the window's own host segment and taking the side with no room on it**, which is exact
  at any wall angle (an `arc` wall is probed along its true normal, not its chord's). The old rule
  remains as the stated tie-break for the two cases a probe cannot decide — rooms on both sides, or
  on neither. Every shipped example is byte-identical.

- **Lint fixes now carry the file their spans belong to.** A lint diagnostic raised on an element
  written in an `import`ed module — and every machine-applicable fix on it — now carries `file`, so
  `applyFixes` **refuses** it instead of splicing that module's byte offsets into the middle of the
  importing source. Reproduced on an unmodified `W_DIM_INSIDE`, which rewrote a `room … size` statement
  into gibberish. Resolve-raised fixes already had this via `stampProvenance`; lint runs after resolve
  and `RBase` carried no `file`, so the guard could never fire. `--json` now projects `file` and
  **drops the `line`/`col` it could only guess at** (they were being computed against the compiled
  source for a span belonging to another file), and `arch fix` reports the skip reason on a pass where
  every fix is declined. A plan with no `import` is unchanged, byte for byte.
- **`swing into <room>` and `furniture … against wall <w> in <room>` now ask the room's floor rather
  than its bounding box.** On a `polygon` or `circle` room the bbox test silently gave a door a swing
  into a wall the room does not border (and raised a false `W_SWING_ROOM_NOT_ADJACENT` on an edge it
  genuinely does), and backed a fixture onto a wall outside the room while `describe()` still reported
  it as inside. Rectangular rooms are byte-identical.
- **A rectangular room's `label "…" at (x,y)` is no longer parsed and then silently dropped.** The
  anchor now reaches the IR from both rect paths, so it is honoured in the drawing (area text
  included), is exempt from the label-placement post-pass like every other explicit anchor, and can
  raise `W_ROOM_LABEL_OUTSIDE` — checked at resolve on the absolute path, and deferred to
  `placeRelational` on the relational one, where a room first knows its own floor. Present since
  v1.23, so "an explicit `label at` always wins" had been true only for `polygon` and `circle` rooms.
  A rect room with no `label at` is byte-identical and `describe()` is untouched.

### Added

- **`W_DIM_OVERLAP`** — an advisory lint warning when two hand-written `dim` statements measuring
  parallel runs land in the same chain tier and draw over each other, with a machine-applicable fix
  that moves one out by the smallest whole number of `CHAIN_STEP` tiers that clears the other's line
  and text. Adjacent members of one chain sharing a station tick, dims crossing at a corner, and
  repeated instances of a single `for`-generated statement are all deliberately **not** flagged, and
  nothing in the compiler ever re-stages an author's dimension on its own — the `offset` is the tier
  control, and this only ever advises.
- **The eval gains an intent-fidelity slice** (`npm run eval:fidelity`): deliberately infeasible
  briefs where *declaring infeasibility* is the scored-correct answer, plus a deterministic,
  **judge-free** measure of a plan and of a presented contract against a brief's *stated* numbers — so
  a repair loop can never buy points by silently rewriting the requirement it could not meet. It ships
  as a separately-reported slice in its own corpus file: `eval/corpus.json`, `eval/judge-fixture.json`,
  `eval/live-baseline.json`, `eval/results.md` and `JUDGE_VERSION` are all **untouched**, so the
  26-brief authorability rate keeps its ruler and stays comparable to every historical run. The
  refusal protocol lives only in the new slice's prompt, for the same reason.

### Fixed

- **Room labels no longer print on top of the drawing.** A post-pass over the lowered Scene
  (`src/label-placement.ts`, run inside `toScene` after the walls are lowered and after `dims auto` —
  the only place a dimension number is visible at all) moves a room's name and its area text off
  furniture, door swings, stair symbols and dimension text, but **only when more than 2% of the
  label's own box is genuinely buried**, so a plan whose labels are already clear keeps its exact
  previous bytes. An explicit `label "…" at (x,y)` is never relocated, and `describe()` is untouched —
  a label is a drawing fact, not a measured one.
- **`dims auto` extension (witness) lines now terminate on the facade they point at** rather than on
  the chain's straight baseline. A stepped or angled exterior — such as `examples/gallery-l.arch`'s
  40° south-west run — used to draw witness lines beginning metres away over blank page, with no
  diagnostic of any kind. A tick standing over a *curved* facade keeps the previous flat terminus
  (arcs deferred by name; `examples/aquarium.arch` is byte-identical), and no dimension's measured
  value, `describe()` output, or rectilinear plan's bytes change.
- **`dims auto` staggers a crowded chain's numbers.** A run of narrow bays tiered correctly but
  overprinted its own values (twelve 200 mm bays cannot each hold a ~309 mm-wide "200"). The
  GB/T 50104 · ISO 129 remedy now alternates every other value across its dimension line, decided per
  chain from one shared closed-form width estimate (`src/text-metrics.ts`, which the `W_DIM_OVERLAP`
  rule and the error card now share) and applied **only when the numbers actually collide** — a plan
  whose dimensions already fit is byte-identical. Because a staggered number flips *inward*, the
  annotation band `DIM_BAND_FONTS` reserves is unchanged, so no papered plan was re-fit.
- **Circulation on a concave floor.** A room's routing anchor is now seeded from its label point (the
  centroid whenever the centroid is on the floor, the ring's pole of inaccessibility only when it is
  not) instead of the raw centroid. The nearest legal cell to an off-floor point is the **lip of the
  notch**, so an L/U/C room's walk, detour ratio, route targets and drawn overlay path were measured
  from the wrong end of the room — on a test U, a 10.9 m walk was reported as 5.6 m. Output is
  unchanged wherever the centroid was already legal, which is every shipped example.
- **DXF export declares every layer its entities reference.** `stair`/`elevator`/`escalator` draw on
  the `A-FLOR-STRS` / `A-FLOR-EVTR` sublayers, which the LAYER table did not declare, so a plan with a
  shaft shipped entities on layers a CAD reader had to invent. The only output change is two extra
  LAYER records in the header.

### Changed

- **`W_SWING_OBSTRUCTED`, `W_DOORWAY_BLOCKED`, `W_FURN_CLEARANCE` and `W_PATH_TOO_NARROW` now state
  the value required, the value measured, and the shortfall**, and carry the closed remedy set in
  `hints` — with a machine-applicable `hinge` flip on an obstructed swing *when the flipped
  quarter-disc is proved clear*. Remedies that need a choice of geometry stay hints (no invisible
  architect), and "narrow the door" **refuses itself** below the minimum passable width rather than
  relocating the violation into `W_DOOR_CLEARANCE`. The `W_SWING_OBSTRUCTED` hint no longer suggests a
  sliding door — the language has no way to express one.

- **`describe().windows[].facing` ignored the plan's `north` — it was a PAGE direction wearing
  compass letters.** A plan declaring `north right` still reported a window on the top edge as
  `"N"`, so an intent assertion `windows: { facing: "S" }` silently meant "toward the bottom of the
  drawing", not compass south — the one place the language already knows where north is
  (`north`, which the SVG/PDF north arrow is drawn from) was never consulted. `facing` is now a
  **true compass direction**: the page-relative answer turned by the declared north, which under
  the default `north up` is the same answer as before. A `north <deg>` bearing snaps to the nearest
  cardinal, with an exact 45° tie rounding **clockwise** (`north 45` reads as `right`); the arrow
  keeps being drawn at the exact bearing. The page-relative direction is not lost — it comes back as
  the new append-only `windows[].facingPage`, emitted **only when north actually turns the answer**,
  so a plan on the default north (which is every plan that declares no `north`) has a
  byte-identical summary. `examples/two-bed.arch` (`north right`) is the visible case: its
  top-edge windows now read `facing: "W"`, `facingPage: "N"`. Rendering is untouched.
- **A concave room's label could be drawn off its own floor.** Since v1.23 a `room … polygon` ring
  was labelled at its exact area centroid, and a deep C, a U or an L with thin legs puts that
  centroid in its own notch — outside the floor, on top of whatever is drawn there. The automatic
  anchor now falls back to the ring's **pole of inaccessibility** (`polygonLabelPoint` in
  `src/geometry/polygon.ts`): the interior point furthest from any edge, i.e. the middle of the
  widest place the text can sit. **The centroid is returned unchanged whenever it is legal**, so the
  fallback is unreachable for a rectangle, a circle, any convex ring and most concave ones, and no
  existing drawing moves by a byte (`examples/gallery-l.arch` included — pinned by a test). The
  search is a fixed lattice plus a fixed number of halving rounds, all pinned in source, with ties
  settled by visit order: a pure, deterministic function of the vertex ring, not a loop with a stop
  condition. An explicit `label "…" at (x,y)` still wins, and `W_ROOM_LABEL_OUTSIDE` still fires on
  it — it was always a diagnostic about the *author's* anchor, never about the automatic one — but
  its catalog fix text no longer tells you the centroid is the only alternative.
- **Control characters and unpaired surrogates in string literals reached every backend.** A label
  containing a raw control char or a lone surrogate produced SVG that is not well-formed XML, an
  ASCII plan with control bytes in it, and DXF whose group-code pairing could be broken. New
  `src/text-safe.ts` (`xmlText` / `plainText`) is wired into the SVG, ASCII, DXF, theme and PDF
  paths. It is the **identity on well-formed text**, so every existing snapshot and golden is
  byte-unchanged.
- **`RoomSummary.floor_circle` was emitted at runtime but missing from the public type** since
  v1.24.0 — a consumer typing `describe()`'s output could not see a circular room's exact centre
  and radius. Append-only type fix.
- **Playground: click-to-source never fired with a real mouse.** The pan/zoom controller's
  `setPointerCapture` retargets the click away from the drawn element, so reading `e.target` always
  missed; `interact.ts` now hit-tests the POINT via `elementFromPoint`. Invisible to the type
  checker, the unit suite and `vite build` alike — found by the first Playwright run.
- **Docs site: live `arch` fences that could not compile.** A plain ```` ```arch ```` fence becomes
  a running `<ArchLive>` widget in the reader's browser, so `/relational`'s opening fragment
  rendered a red error card and `/errors` rendered 104 widgets of which 103 showed a generic
  parse error instead of the code each section documents. Fixed at the source
  (`scripts/gen-error-codes.ts` emits `arch static`) and gated by `test/docs-fences.test.ts`.

### Changed (infrastructure — no language or output change)

- **Door enum single-sourcing.** `hinge`/`swing` (and the `hinge near start|end` spelling) now come
  from one `DOOR_ENUMS` table in `src/grammar/tokens.ts` instead of seven hand-kept copies — parser,
  resolver, Plan-JSON validator, Plan-JSON schema, the LSP hover type, and the two **generators**.
  `gen:gbnf` and `gen:spec` now **fail the build** when a door clause has no rendering, closing the
  class of bug where a literal typed inside a generator ships a stale grammar while `check:drift`
  stays green (a v1.19 GBNF that could not decode `arc`/`polygon`/`zone` was exactly this). No
  language change and no output change: every generated artifact regenerates byte-identically.
- **`npm run check:test-wiring`** — a new zero-dep guard (`scripts/check-test-wiring.mjs`, in
  `npm run check` and CI's `builds` job) that fails if any tracked `*.test.ts` falls outside
  `vitest.config.ts`'s `test.include` globs, **or if any include glob matches nothing**. A test file
  outside that list is never collected, never skipped and never reported, so it reads as coverage
  while `npm test` stays green; a dead glob is the same fault from the other end. The guard *parses*
  the globs out of the config rather than carrying a copy that could go stale.
- **`test/axes.test.ts` spawns the CLI the worktree-safe way** — the house `process.execPath` +
  `--import tsx` idiom with repo-relative paths, instead of reaching into an absolute
  `node_modules/tsx/dist/cli.mjs`. The suite no longer fails in a git worktree that has no
  `node_modules` of its own, which is now the normal way work happens in this repo.

- **Automated testing buildout.** The verification system is now mapped end to end in the new
  **`docs/testing.md`**: the three tiers (local, PR, nightly), every guard with the law it enforces
  and what to do when it goes red, and the house patterns for adding tests.
  - **PR CI** gained a `builds` job (all four workspaces compile, `typecheck:all`, MCP baked-resource
    freshness, VS Code bundle tests), a Windows leg (tests + drift at runner-default line endings),
    two Playwright E2E jobs (playground, docs) and CodeQL; the Node 22 leg now also collects
    report-only coverage over `src/` (no thresholds — `npm test` stays the single pass/fail signal).
  - **New `nightly.yml`**: production smoke, a report-only dependency audit into a pinned issue,
    a full-history secret scan, a wider OS×Node matrix, and the read-only `@prod` Playwright subset
    against the live sites (also a deploy-staleness probe).
  - **Three by-hand release probes became gates**: MCP pack-time resource staleness
    (`packages/mcp/scripts/check-dist-resources.mjs` + the string-equality dep-range pin in
    `packages/mcp/test/lockstep.test.ts`), the MCP `server.json` ↔ `package.json` version lockstep,
    and the VS Code "did the rebundle take" symbol count (now the `__CORE_VERSION__` bundle stamp).
    Post-deploy verification moved from a root-URL `curl` to `scripts/smoke.mjs`, which checks every
    machine route and asset, parsed from `sync-docs.mjs`'s own tables.
  - **New suites**: site/brand/share-codec/docs-sync lockstep guards, the GFM `\|`-in-table and
    live-`arch`-fence docs tripwires, output-escaping fuzz over SVG/ASCII/DXF, full MCP
    tool/resource/lockstep/fuzz coverage, VS Code LSP handler + stdio + bundle-freshness tests, and
    Playwright suites for both sites. `test/visual.test.ts`'s missing-`@resvg/resvg-js` case is now
    a hard failure in CI instead of a silent vacuous pass.
  - **New scripts**: `typecheck:all`, `test:coverage`, `e2e:playground`, `e2e:docs`,
    `build:workspaces` and the four `*:only` workspace builds.

## [1.24.0] - 2026-07-26

### Added

- **`arc (x,y) radius R [cw|ccw] [major]` — curved wall edges.** Written where a vertex goes
  inside a `wall` body, an `arc` clause makes **that edge** a circular arc from the previous
  vertex instead of a straight run, so a bowed facade or a cylindrical drum is one statement.
  Two endpoints and a radius describe four arcs; the defaults pick the common one (the **minor**
  arc turning **`ccw` as drawn**, bulging left of travel) and `cw` / `major` select the other
  circle / the long way round. A closed curve is written as its halves — there is no
  "arc back to the start" form, so every edge's radius stays visible in the source.

  - **The visible faces are TRUE arcs** at `r ± t/2` — SVG `A` commands, native DXF `ARC`
    entities — so a curve is never drawn faceted at any zoom. Only the poché *fill* is
    tessellated, at a fixed 7.5° step (48 chords to the full circle).
  - **Openings work on a curve.** `on <wall> at <pos>` walks the wall by **run length**, and an
    arc contributes its arc length `R·θ` rather than its chord, so `at 50%` lands halfway along
    the wall *as walked*; an absolute `at (x,y)` is attributed by distance to the arc itself. A
    door's leaf and swing, and a window's pane and jambs, are taken from the **tangent at the
    opening**, so `hinge left|right` keeps its traversal-relative meaning.
  - **A `place`d component's curve is mapped exactly** — a frame is an integer isometry, so the
    radius and the swept angle survive a quarter turn, and a reflection reverses the arc's
    rotational sense.

- **`room [id=…] circle at (cx,cy) radius R` — circular floors.** The area is **exact πR²**,
  in closed form, through the one shared expression that feeds the drawn label,
  `describe().rooms[].area_m2`, the `schedule rooms` row and Plan JSON — never the tessellation
  the grid layer uses (a 48-gon is 0.14% short, enough to move the label). `describe()` reports
  the exact centre and radius as **`floor_circle`** (append-only) and leaves `floor_polygon`
  empty; `at`/`size` remain the enclosing square, so rectangle-shaped readers stay truthful. The
  floor is drawn as a real `<circle>`.

- **GB/T dimensioning for curves.** A linear chain cannot describe an arc, so `dims auto` now
  emits the round-geometry forms: one **`R<r>` leader** per distinct arc (deduplicated by centre
  and radius, so a circle written as two semicircles gets one call-out) and one **`φ<d>`**
  call-out across every circular room, while the exterior chains stay on the straight facades —
  a curved facade carries no chain and no tick. The manual forms **`dim radius <wallId>
  [segment <n>]`** and **`dim diameter <roomId>`** derive both geometry and text from the element
  they name, so the number can never disagree with the drawing.

- **`examples/aquarium.arch`** — a ~60 × 46 m public aquarium, the curved-geometry flagship and
  the first non-rectilinear example in the corpus: a cylindrical tank as a `room circle` inside a
  drum wall of two arcs, a south-east frontage turned as a quarter circle of R12000, doors **on**
  the curve, straight service wings, A2 at 1:200 with `dims auto all` + `schedule rooms` and
  positioning axes on the straight structural grid only. `validate --strict` clean.

### Changed

- **A wall carrying an `arc` is lowered per segment, never through the polygon boolean.** That is
  what keeps a curved plan's bytes independent of the **optional** `clipper2-wasm` dependency
  (the determinism suite compiles with the backend both registered and cleared), and what keeps
  the faces true arcs rather than a unioned 48-gon path. The split is **per wall**, so a plan
  mixing a curved facade with straight service wings keeps the straight walls' existing union —
  and therefore their bytes. A plan with no `arc` is **byte-identical**.
- Like any non-orthogonal wall, a curved wall's openings are drawn with an opaque cover rather
  than a real hole punched in the solid, so a doorway on a curve paints over the floor
  immediately either side of it. `WallSegment.arcWall` now marks **every** segment of an
  arc-bearing wall — including its straight ones — so an opening on such a wall no longer
  wrongly believes the boolean voided it.
- `docs/analysis.md` documents the deliberate **exact-vs-chordal** split: areas, call-outs, the
  drawing extent and opening attribution are exact; the occupancy/circulation grids, room overlap
  and the poché fill are chordal on an inscribed 48-gon. It also records why a circular room
  legitimately reports no **`adjacent`** rooms (a circle meets a straight wall at a point, and
  `adjacent` has always meant a shared *run*) and carries its connectivity through its doors.

### MCP shim (`@chanmeng666/archlang-mcp` 0.2.3)

- **Its shipped context resources were five releases stale.** `archlang://spec`,
  `archlang://context` and `archlang://grammar` are copied into the package at pack time, so the
  published 0.2.2 described the **v1.19** language while its dependency range resolved to a current
  core — an MCP-native agent was told nothing about `paper`/`scale`, `level`, `place`, `zone`,
  `room polygon` or `arc`, and the GBNF grammar it was handed could not *decode* them at all. This
  republish refreshes all five resources; the dependency range is now `^1.24.0`, so the range can
  no longer promise a surface the installed core lacks.
- **`compile` no longer answers a multi-storey plan with the ground floor alone.** It returns every
  storey in `pages[]` (`{ level, name, output }`) and takes a `level` selector; `output` still holds
  the lowest storey, so a level-unaware caller is unchanged, and a single-storey result carries no
  `pages` key. An undeclared `level` comes back as an error naming the real `levels` — never a
  silent substitution that would read as a successful render of the storey you asked for.
- **The handshake reports the shim's real version.** It was a hardcoded `"0.2.0"` from 0.2.1 on, so
  the server misintroduced itself to every host; it is now derived from `package.json` the way the
  core CLI derives its own, and a test pins the two together.
- Tool descriptions now name the current surface (the shape facts `floor_polygon` / `floor_circle`,
  `zones`, `levels`, `vertical`, `bbox_outer`, `freedom`) instead of the v1.14 one.

### Diagnostics

- **`E_ARC_RADIUS`** — a radius under half the chord describes no circle through the two
  endpoints. Carries a **machine-applicable fix** substituting the minimum radius; the offending
  edge stays straight so the rest of the plan still draws.
- **`E_ROOM_RADIUS`** — a `room circle` with a non-positive radius.
- **`E_DIM_CURVE_REF`** — a `dim radius`/`dim diameter` naming a missing, ambiguous or
  wrong-shaped element (a `diameter` on a rectangular room, a `radius` on a wall with no arc, or
  a multi-arc wall with no `segment <n>`). Never a guess.
- **`E_FURN_AGAINST`** now covers `furniture … against wall <id>` on an **arc** segment: a curve
  has no single back direction, so the message points at `at (x,y)` + `rotate`. Relatedly, an arc
  segment never "backs" a fixture edge — its chord can be collinear with a room side while the
  wall bows metres away — so `W_FIXTURE_BACK_TO_ROOM` declines instead of deriving a wrong
  rotation.

### Deferred (named, not silent)

- An `arc` edge **inside a `room polygon` ring** is refused at parse time, naming **v1.25**: the
  ring's whole analysis layer (effective-vertex count, self-intersection, centroid, adjacency) is
  written on literal vertices. Use `room circle`, or a curved wall with a straight-edged room.
- **No annulus form** (a ring-shaped gallery is two rooms and two walls) and **no arc-length
  dimensions**.

## [1.23.0] - 2026-07-26

### Added

- **`room [id=…] polygon (x,y) (x,y) (x,y) …` — rooms that are not rectangles.** An
  implicitly-closed **simple polygon** of three or more grid-snapped vertices replaces `at` +
  `size`, so an L-shaped gallery, a trapezoid lobby with an angled facade or a chamfered corner is
  one statement. The resolved room still carries `at`/`size` as the ring's **bounding box**, so
  every reader written for rectangles sees a truthful extent — but nothing measures the room by it:

  - **area is the exact shoelace area** (an L reports 132 m², not the 168 m² its box would claim),
    through one shared expression feeding the drawn label, `describe().rooms[].area_m2`, the
    `schedule rooms` row and Plan JSON's `area`;
  - **the label sits at the polygon's area centroid** (closed-form), overridable for a concave room
    with `label "…" at (x,y)` — advisory `W_ROOM_LABEL_OUTSIDE` when that point is off the floor;
  - **adjacency is a shared boundary run** between two rooms' edges at any angle, **doors and
    windows attribute by distance to the room's own edges** (so an entrance on an angled facade
    connects the room behind it), and the **occupancy / nav grids** drop every cell whose centre
    falls outside the ring, so an L's notch is never counted as floor;
  - **`W_ROOM_OVERLAP` became exact** — a room tucked into an L's notch has an overlapping bounding
    box and a disjoint floor, and no longer warns; two floors that really intersect still do;
  - `dims auto`'s room chain takes polygon **vertex** coordinates, and a `place`d instance
    transforms the ring vertex-by-vertex (a frame is an integer isometry, so the turn is exact).

  **Rectangle-only clauses refuse rather than approximate** — the discipline of the feature. New
  `E_PLACE_POLY` covers relational placement against a polygon reference and
  `furniture … in <poly> anchor|centered`, each naming the way out (`at (x,y)`, plus `rotate`);
  `against wall` and absolute `at` are unaffected. `W_FIXTURE_BACK_TO_ROOM` does not fire inside a
  polygon room (there is no north/south/east/west side to be a fixture's back), `arch repair`
  declines and says so in `unresolved`, and `arch suggest` proposes no opening on an edge the room
  does not have. A crossing ring is `E_ROOM_POLY_SELF_INTERSECT`, one with fewer than three
  effective vertices `E_ROOM_POLY_DEGENERATE`.

  New flagship `examples/gallery-l.arch` (lint-clean under `--strict`). **An all-rectangle plan is
  byte-identical**, `poly` being simply absent from its IR.

### Fixed

- **Acute wall joints can no longer grow a mitre spike.** A mitred join's point grows as
  `1 / sin(θ/2)` — 1.41 × the line weight at the 90° corners the rectilinear boolean produces,
  23 × at 5°. The cap now rides on the Scene `Paint` (`miterLimit`) instead of being left to each
  backend, because the backends' defaults **disagree**: SVG's is 4, PDF's is 10, so the same
  drawing spiked in the PDF export and not in the SVG. SVG now emits `stroke-miterlimit="4"`
  (the spec default — rendered output is unchanged), the PDF export emits `4 M`, and the clipper2
  offset uses the same limit.

## [1.22.0] - 2026-07-26

### Added

- **`zone <id> ["Label"] { … }` — declarative wing / department / phase grouping.** A large brief
  does not talk about rooms, it talks about *the west wing*, *the clinical block*, *phase 2* — and
  until now the language had no word for that. `zone` is a purely **lexical** container with **zero
  geometric semantics**: everything inside resolves exactly as if the wrapper were deleted (same
  coordinates, same ids, same auto-id numbering, same `let`/`set` visibility — a zone is
  deliberately **not** a scope), so **wrapping a plan in zones compiles to byte-identical SVG**.

  ```
  zone west "West Wing" {
    room main at (0,0) size 12000x9000 uses gallery
  }
  ```

  - **Membership is by DECLARATION, never inferred from position** (ADR 0005): a room is in the
    west wing because it was written there, not because a solver decided it looks western.
  - Zones **nest** (`west.galleries`, innermost wins) and are legal wherever a statement is,
    including inside a `level` block and a `component` body.
  - **`describe().zones[]`** — id/label/path/level/rooms/room_count/floor_area_m2, present only when
    the plan declares a zone. Nesting **rolls up**, so a parent zone's area deliberately overlaps
    its children's and is not the plan total.
  - **`arch describe --zone <path[,…]>`** — a DISPLAY filter over the zone's member rooms, composing
    with `--level`/`--room`/`--select`. As with every other filter, `ok`, the diagnostics and the
    exit code still come from the whole plan.
  - **`schedule rooms` groups by zone**: the drawn table groups rows by innermost zone with a
    per-group **subtotal** (a partition, so the subtotals add to the TOTAL). An unzoned plan draws
    the flat table byte for byte as before.
  - No new lint rules — zones are declarative metadata with no geometry, so no soundness rule can
    key off them without inventing spatial meaning.

- **`place <component>(…) as <name> at (x,y) [rotate 0|90|180|270] [mirror x|y]` — component v2:
  a component becomes an addressable, transformable INSTANCE.** Until now a component was a text
  macro: it spliced its body into the caller's coordinate system and the caller's id space, so
  drawing the same wing twice meant re-deriving every coordinate and every id by hand. `place`
  makes one `.arch` body — authored in **local coordinates from `(0,0)`** — into a piece of
  building you compose:

  ```
  place wing() as west at (0,0)
  place wing() as east at (42000,0) mirror x
  ```

  If you know React, you already know the shape: `component` is the component, `place … as` is the
  element, `at`/`rotate`/`mirror` are its props, and `west.main` is how the parent reaches a child.

  - **`as` and `at` are required.** An instance that cannot be addressed is not a component, and
    one that lands wherever its literals point is the old macro (still spelled `wing()`, semantics
    untouched). The grammar refuses to blur the two.
  - **Ids are namespaced per instance** (`west.main`, `east.main`) with auto-id counters restarting
    per instance, so two instances are **order-independent**. Dotted names work in every REFERENCE
    position — `door … wall west.shell`, `furniture … in west.main`, `arch describe --room west.main`
    — and are rejected in DECLARATION positions (**`E_DOTTED_DECL`**). A repeated instance name is
    **`E_DUP_INSTANCE`**.
  - **`rotate`/`mirror` are exact integer isometries** (a 2×2 signed-permutation matrix in the new
    `src/frame.ts`; no trigonometry, no float drift) and they **compose**, so a `place` inside a
    component body just multiplies frames. A mirror is real physics: door swings, fire exits and
    fixture facings all come out mirror-image.
  - **An instance is a closed world going out.** It resolves entirely in its own frame, against its
    own walls and rooms, and one rigid transform carries the result into the plan — which is what
    makes `anchor top-left`, `against wall … side`, `swing into`, `right-of` and `hinge left` mean
    inside a rotated instance exactly what they mean when the component is drawn alone. The plan can
    reach into an instance; a component cannot reach out of itself.
  - **Analysis still sees one building.** Flattening happens before `lint`, `describe()` and the wall
    union, so cross-instance room overlap fires, `dims auto` measures the composed facade, and the
    positioning axes pick up instance openings.
  - **A `place`d instance is implicitly a `zone`** named after the instance, so
    `describe().zones`, `arch describe --zone west` and the grouped `schedule rooms` table all work
    with no `zone` declaration.

- **`import "wing.arch" as wing` — a whole FILE is a component.** With `as` instead of an item list,
  `import` binds the module's own top-level drawable statements as an implicit zero-parameter
  component: one `.arch` file authors one room, one wing, one unit. The module's plan-level settings
  (`units`/`grid`/`paper`/`scale`/`north`/`title`/`axes`/`schedule`/`legend`) are deliberately
  **ignored** — one drawing is issued on one sheet at one scale, and the root plan owns it — and its
  `level` blocks are dropped (a storey is a page). A module with no drawable body warns with
  **`W_IMPORT_EMPTY_FILE`** rather than binding silence. A module's own `component`s stay available
  to its body, so a file may call its private helpers.

- **`describe()` reports the composition.** New append-only `instances[]` (name, component, origin,
  transform); `instance`/`component` on rooms and fixtures, `instance` on doors, and `instance` on
  every `freedom.elements` row; `rotate` on `FurnitureSummary`. `--select instances` reads it alone.

- **`examples/museum-wing.arch` + `examples/museum-wings.arch`** — the multi-file flagship: a
  gallery wing that is a complete plan in its own right, and the 42 × 12 m building that imports
  that FILE and places it on both sides of a shared entrance hall, the east one mirrored. Both are
  `validate --strict` clean; both carry SVG snapshots and visual goldens.

### Fixed

- **A diagnostic raised inside an `import`ed component body no longer points at the wrong file — and
  `arch fix` no longer corrupts the importer.** A component's statements carry spans into the file
  they were *written* in, while the diagnostic is reported against the file being *compiled*, so
  those offsets silently addressed unrelated bytes of the importer. Worse, the offsets rode along in
  `diagnostics[].fixes`, and `applyFixes` spliced them in: an off-wall door inside an imported
  component rewrote the middle of the importer's `wall` statement. `Diagnostic` now carries
  append-only **`file`** (the module the span is measured in) plus **`instance`**/**`component`**,
  `FixSuggestion` carries **`file`**, and **`applyFixes` skips any suggestion carrying one**, with a
  reason naming the file the edit belongs to. Present since imports shipped in v0.10.

### Changed

- Identifiers may now contain a **dotted tail** (`west.perimeter`). Only a dot followed by an
  identifier start continues the word, so the `1..5` range operator is untouched.
- `arch repair` walks into a `place`d component body and reports each site as `unresolved`, naming
  the component and the instance, rather than rewriting a body whose local coordinates are not the
  plan coordinates the move was computed in. The v1.19 postcondition — every flagged piece gets a
  change entry or an `unresolved` entry, never nothing — holds for a twice-placed component.

## [1.21.0] - 2026-07-26

**"Vertical"** — the second sub-release of the large-building batch. v1.20.0 gave a plan a sheet; a
building still had exactly one floor. This release makes a plan a **set of drawings**: `level` blocks
render one complete sheet per storey, `stair` / `elevator` / `escalator` draw the conventional plan
symbols and carry the only rule in the language that joins two floors, and the circulation analysis
stops being scale-relative so a 100 m building's clear widths mean what they say.

`compile()` stays pure, synchronous and deterministic, and a single-storey plan with no vertical
element is **byte-for-byte unchanged**. The language gains four statement keywords (`level`, `stair`,
`elevator`, `escalator`) plus the `dir up|down` clause, six catalogued codes (**`E_LEVEL_MIX`**,
**`E_LEVEL_DUP`**, **`E_LEVEL_NEST`**, **`E_VERT_SIZE`**, **`E_STAIR_WIDTH`**, **`W_STAIR_UNMATCHED`**);
`compile()` gains the append-only `pages`, `describe()` the append-only `levels` / `vertical`, and
`Diagnostic` an append-only `level`.

### Added

- **`level <n> ["Name"] { … }` — multi-storey plans: one drawing per storey.** A building is not one
  drawing; it is a drawing per floor. A plan can now be written as `level` blocks, each of which
  resolves and renders as its **own complete sheet** — its own walls, rooms, dimension chains, axes,
  schedule and title block:

  ```arch
  plan "Two-storey house" {
    paper A3 landscape        # settings are SHARED: one building, one sheet, one scale
    let W = 8000
    level 1 "Ground floor" { … }
    level 2 "First floor"  { … }
  }
  ```

  - **Either/or, never mixed.** A plan is single-storey (no `level` block anywhere — the historical
    shape, byte-for-byte unchanged) or entirely levels. A drawable statement beside a `level` block
    has no floor to belong to: new catalogued **`E_LEVEL_MIX`**, spanned on the offender. Settings
    (`units`/`grid`/`paper`/`scale`/`north`/`dims`/`title`/`axes`/`schedule`/`legend`/`theme`),
    `component`/`import` declarations, and the plan-global `let`/`set` stay OUTSIDE and apply to
    **every** level.
  - **Numbering.** Integers, unique (**`E_LEVEL_DUP`**), `0`/negative legal (`level -1 "Basement"`),
    drawn ascending — the lowest storey is page 1. A nested `level` is **`E_LEVEL_NEST`**.
  - **Ids are unique WITHIN a level**, so the same id on two storeys is legal and means vertical
    identity (a stair, a riser, a column). Auto-id counters restart per storey.
  - **One building, one sheet.** `paper`/`scale` resolve once for the whole building, measured on the
    largest storey, so auto-fit cannot draw the small top floor at a finer scale than the ground
    floor; `W_SCALE_OVERFLOW` is raised once for the building, not once per page.
  - Every page's title block carries a **`LEVEL` row** (`1 — Ground floor`), so a set is readable.
- **`compile().pages`** (append-only): `{ level, name?, svg, scene }` per storey, ascending. `svg`,
  `scene` and `ast` keep meaning **page 1** (the lowest storey), so a level-unaware consumer still
  gets a complete drawing.
- **`describe().levels`** (append-only): one full single-plan summary per storey. The top-level facts
  describe the lowest storey (rooms and adjacency only mean something within a floor); `levels[0]`
  repeats them. `lint()` runs the rules per storey and concatenates.
- **`Diagnostic.level`** (append-only, also in `--json`): which storey raised it. Diagnostics
  aggregate across storeys, so a fault on the top floor can never slip past a gate.
- **CLI.** `arch compile house.arch` writes one file per storey — `<stem>.L<level>.<ext>`
  (`house.L1.svg`, `house.L2.svg`, …) — and reports `outputs[]` + `pages[]` in `--json`, for every
  format. New **`--level <n>`** (compile/watch/preview/describe) renders or reads a single storey;
  `-o -` on a multi-storey plan is a usage error (exit 3) unless `--level` picks one, and an unknown
  `--level` (or `--level` on a single-storey plan) exits 3 naming the levels the plan has.
  `describe --level` is a DISPLAY filter: `ok` and the exit code still weigh the whole building.
- **`examples/two-storey.arch`** — a lint-clean two-storey house (A3, `dims auto all`, a real `stair`
  on both floors), with a golden + snapshot per page.
- Library exports `resolveAll` / `levelBlocks` and the `CompilePage`, `LevelSummary`, `ResolvedLevel`,
  `PlanResolution` types.
- **`stair` / `elevator` / `escalator` — vertical circulation, as access-graph facts.** Three new
  elements (one module each in `src/elements/`, registered in `defs.ts` — no switch anywhere) that
  draw the conventional plan symbols AND carry the only rule in the language that joins two floors:

  ```arch
  stair     [id=<id>] at (x,y) size <w>x<h> dir up|down [width <mm>]
  elevator  [id=<id>] at (x,y) size <w>x<h>
  escalator [id=<id>] at (x,y) size <w>x<h> dir up|down
  ```

  - **The symbols.** A stair draws tread lines at a 280 mm nominal going, a mid-flight **break line**
    (the paired-diagonal cut, with the treads it crosses omitted) and an `UP`/`DN` direction arrow; an
    elevator the car rectangle with crossed diagonals; an escalator parallel chevrons plus the same
    arrow. They draw on the furniture pass, on CAD layers `A-FLOR-STRS` (stair, escalator) and
    `A-FLOR-EVTR` (elevator).
  - **Which way a run reads** is closed-form and shared by the renderer and the analysis layer
    (`src/vertical.ts`): the flight lies along the footprint's LONG axis; a *rising* flight starts at
    that axis's larger-coordinate end (so `dir up` points north/west) and a *descending* one is met at
    its head, so `dir down` is entered from the opposite end with its arrow reversed. One shaft
    therefore reads correctly on both storeys — `UP` below, `DN` above, pointing opposite ways — with
    no cross-level inference beyond the shared id (ADR 0005). `dir` is declared **per storey**.
  - **`width`** (stairs) is the FLIGHT width across the run, defaulting to the footprint's cross
    extent; wider is the new **`E_STAIR_WIDTH`**. v1 always draws one straight flight — a narrower
    `width` centres the band and leaves the rest as an un-drawn return/void. A non-positive footprint
    is **`E_VERT_SIZE`**.
  - **Circulation.** A footprint obstructs the nav grid exactly like furniture, EXCEPT that the
    body-radius halo is lifted outside its entry edge(s), so the landing you cross to reach the run
    stays walkable. A stair has one entry edge, an escalator both narrow ends, a lift car its south
    edge.
  - **Vertical identity.** In a multi-storey plan the SAME id on two `level` blocks is **one shaft**.
    `describe()` gains an append-only **`vertical`** block at the top level —
    `{ connections: [{ id, kind, levels[], stops[] }], reachable_levels }` — present only when a run
    actually spans two storeys, plus a per-storey **`levels[i].verticals`** list. Both are selectable
    through `describe --select`.
  - **Reachability through a shaft.** A storey with no exterior door of its own is reachable when a
    shaft joins it to one that has: `W_NO_ENTRANCE` stands down there and `W_ROOM_UNREACHABLE` treats
    the room the shaft lands in as an arrival point. Each storey's own `access.hasEntrance` stays
    honest (it reports that floor's doors); the cross-storey answer is `vertical.reachable_levels`.
    `examples/two-storey.arch` no longer needs its invented balcony door.
  - **New `W_STAIR_UNMATCHED`**: a run whose id appears on exactly one storey of a multi-storey plan
    connects nothing. Advisory and deliberately simple — a top-floor flight to a roof hatch, and a
    lift that stops short of a storey, both carry it (documented in the catalog entry).
  - **`validate --graph` spans floors.** For a multi-storey plan the intended-graph check is the whole
    building's: storeys are pooled in ascending order (a repeated room id resolves to the lower
    storey), and a shaft contributes one undirected edge per ADJACENT pair of its storeys, between the
    rooms it lands in on each.

### Changed

- **The circulation and occupancy grids now scale with the plan's area, so a big building's numbers
  discriminate.** Both grids picked their cell from a fixed cell COUNT (10k whole-plan, 2500 per room,
  clamped per axis), which made every grid measurement scale-relative: on a 100 × 60 m plan the nav
  cell reached 775 mm, so a 900 mm door was one cell, the 300 mm body-radius erosion was a third of
  one, and clear width quantised in ~775 mm steps — all 14 rooms of the museum fixture reported an
  identical 1940 mm bottleneck and a compliant 1.8 m corridor read the same as an illegal 1.0 m one.
  The count is replaced by a target cell SIZE bounded by a total cell BUDGET —
  `cell = max(100 mm, ceil(sqrt(area / 250_000)))` for the nav grid and `/ 25_000` for per-room
  occupancy — and the per-axis clamp is **dropped**, not re-tuned (the budget alone bounds the grid;
  a per-axis cap would re-introduce exactly this quantisation on a long, thin building). `MIN_CELL_MM`
  is unchanged, so the floor holds to 2500 m² (nav) / 250 m² (room) and **every dwelling-scale plan is
  byte-for-byte unaffected** — verified across all of `examples/`; the museum drops to a 155 mm cell
  and its bottlenecks separate (1140 vs 1940 mm). The ~25× extra cells are paid for by turning the two
  O(cells × rects) scans into per-rect bbox scans and dropping a per-swap allocation in the
  widest-path heap. `describe()` reports the cell actually used as `cellSizeMm`; both formulas are
  closed-form, integral and monotonic in the area, so determinism is preserved. See `docs/analysis.md`
  → "Grid resolution" and the ADR 0008 addendum.
- **The threshold carve tries the connector's centre first, then only the walkable part of the
  opening.** A finer cell exposed a latent assumption: a connector was modelled as the single cell at
  its centre point, which is fine while an opening is about one cell wide. At 155 mm a 4 m opening
  spans two dozen cells, and a 6 m servery parked across half of a 4 m threshold read as SEALED. Any
  plan that already carves is untouched, and a fully covered opening still reports the room
  unreachable — no room is connected by fiat.

### Notes

- A multi-page PDF is deliberately not built — `-f pdf` writes one file per storey, one drawing per
  sheet. `md` and `batch` render the lowest storey.
- Vertical circulation's entry edge is a **fixed drafting convention**, not a search for the nearest
  door — the same answer in the renderer and in the analysis layer, on every storey. A flight
  genuinely approached from the north or the west draws its arrow the wrong way round in v1; swap the
  authored coordinates, or wait for an `entry <edge>` clause. The three elements are deliberately NOT
  in Plan JSON yet (`compile --from-json` covers rooms/walls/openings/furniture/dims/columns).
- The `spec.llm.md` size budget was raised 18.5k → 19.5k chars for the three new element lines (they
  were trimmed from 1,230 to 800 chars first); see the comment in `test/llm-spec-drift.test.ts`.

## [1.20.0] - 2026-07-26

**"Sheet & datum"** — the first sub-release of the large-building batch. Until now a plan was a
drawing with no paper and no datum: every annotation size was a fixed fraction of the drawing's own
extent (self-similar, so a dwelling looked right at any zoom but a 100 m museum got 3 m room labels),
dimensions ran from the building's own faces rather than a structural grid, and nothing in the margin
let a reader audit the rooms without measuring them. This release adds the three things a real sheet
has: a **paper size with an operative scale**, a **GB/T 50001 positioning-axis grid**, and **tabular
margin blocks** (room schedule + legend). Every one of them is opt-in, and a plan that declares none
of `paper` / `axes` / `schedule` / `legend` is **byte-for-byte unchanged**.

`compile()` stays pure, synchronous and deterministic. The language gains four statement keywords
(`paper`, `axes`, `schedule`, `legend`) plus the `A4`…`A0` / `landscape` / `portrait` value
vocabulary, and one catalogued code (**`W_SCALE_OVERFLOW`**); `describe()` gains three append-only
keys (`axes`, `sheet`, `schedule`).

### Added

- **`axes { … }` — GB/T 50001 positioning axes (定位轴线).** An architectural drawing is not
  dimensioned from the paper edge; it is dimensioned from a named grid of structural datum lines.
  A plan can now declare that grid:

  ```arch
  axes {
    x at 0, 6000, 12000, 18000
    y at 0, 8000, 16000
  }
  ```

  Positions are ordinary expressions (`let BAY = 6000` … `x at 0, BAY, 2 * BAY`), grid-snapped like
  every other coordinate, and **sorted + deduped** — declaring the same datum twice collapses
  silently, which is declarative idempotence rather than an error. Rows may repeat, appear in either
  order, and repeated `axes` blocks merge, like `theme`.

  **Positions are author-declared; labels are always derived.** Per GB/T 50001, `x` axes are numbered
  `1 2 3 …` **left to right** and `y` axes lettered `A B C …` **bottom to top** — and since ArchLang's
  `+y` points DOWN, bottom-to-top means descending `y`, so the axis with the largest `y` is `A`. The
  letter sequence **skips `I`, `O` and `Z`** (they misread as `1`, `0`, `2` at drawing scale), giving
  23 letters, and continues `AA`, `AB`, … `BA` past them (the standard permits a doubled letter or a
  subscript; we take the doubled form so no drawing font needs a subscript glyph). There is
  deliberately no label syntax: inserting an axis renumbers everything after it exactly as a
  draughtsman would. Which axes exist is never inferred from the walls
  ([ADR 0005](docs/adr/0005-no-invisible-architect.md)).
- **The axes render as a real drawing convention.** Each is a thin **dash-dot** line spanning the
  drawing with a short protrusion past each end, tagged with a **circle bubble + label** at the bottom
  end (`x`) or the left end (`y`), placed *outside* whatever dimension chains that side already
  carries. The label is a plain glyph inside a drawn circle, never a `①`/`Ⓐ` codepoint, so it survives
  the PNG backend's bundled font and a CAD backend that has no such glyph. Nodes go on a new `axes`
  render pass and land on the AIA layer **`A-GRID`** (declared in the DXF layer table, so a CAD user can
  freeze the datum grid on its own); the page margins grow so no bubble clips. The Scene IR gains a
  `circle` primitive — the DXF backend emits one native `CIRCLE` entity for it rather than two arcs.
- **`dims auto` chain 2 becomes the true axis chain.** With `dims auto rooms` or `all`, the middle
  chain's ticks are the declared axis positions on that facade's direction (轴线间距) instead of the
  room-boundary coordinates. The switch is **per direction** — declaring only `x` axes leaves the
  vertical facades' chains on room boundaries — and the chain stays outside the building at the same
  slot offset, measured from the same outer faces: only the ticks move.
- **`describe().axes`** reports the grid as facts (`{ x: [{ pos, label }…], y: […] }`, in label order),
  absent entirely on a plan that declares none, and selectable via `describe --select axes`. Also
  exported: `numberAxes` / `axisLetter` / `AXIS_LETTERS` and the `RAxis` / `AxesSummary` types.

A plan that declares no `axes` block is **byte-identical** to before — no node on the new pass, no
`axes` key in `describe()`, no change to any dimension chain.

- **`paper <size> [orientation]` — a real sheet, and an OPERATIVE drawing scale.** Until now every
  drawn size was a fixed fraction of the drawing's own reference dimension (`max(width, height)`), and
  `scale` was annotation only — a title-block row that drove nothing. That is self-similar, so a
  dwelling looks right at any zoom, but it does not scale to a building: a 100 × 60 m museum got 3 m
  room labels, 280 mm wall strokes (wider than the partition they outline), 1.3 m hatch pitch and 17 m
  page margins, and its labels physically collided. `paper A1 landscape` + `scale 1:200` inverts the
  rule the way a drawing board does — **every annotation size becomes a constant number of millimetres
  ON THE SHEET × the scale denominator**: 3.5 mm room names, 2.5 mm area and dimension text, 2 mm
  fixture labels, a 0.5 mm / 0.18 mm heavy-thin pen pair, 1.2 mm poché pitch, 15 mm margins (GB/T
  50001 practice, one table in `src/sheet.ts`). A 3.5 mm label is 3.5 mm of ink whether the building is
  7 m or 100 m across. Sizes are the ISO 216 series `A4`…`A0`; orientation defaults to **`landscape`**
  (floor plans are wide).
- **Auto-fit.** Declare `paper` and omit `scale`, and the sheet picks the **finest** scale that still
  fits from a fixed candidate list — 1:50, 1:100, 1:200, 1:500 — and stamps it into the title block,
  the scale bar and `describe()`. Closed form: four fit tests, no search. The fit rule is one
  function of the building's **outer-face** extent versus the sheet minus its margins, the `dims auto`
  chain bands and the bottom chrome band, and it lives in exactly one place, so `resolve()`,
  `describe()` and the drawing can never disagree about the scale in force.
- **`W_SCALE_OVERFLOW`** — a declared `paper` + `scale` the building does not fit. Your scale is
  **never** silently overridden (a drawing is issued at the scale printed in its own title block):
  the warning is advisory and the page grows past the sheet so nothing is clipped.
- **`describe().sheet`** — `{ paper, orientation, scale_denominator, scale_auto, fits }`, and
  `describe().scale` now reports the *effective* scale (auto-fit's choice included). Append-only: the
  whole `sheet` key is absent for a plan with no `paper`, and it is selectable via `describe --select`.
- **True-size output in paper mode.** The SVG root carries the real paper size
  (`width="841mm" height="594mm"`) over a viewBox that is the whole sheet in plan mm, with the drawing
  centred and the scale bar / title block moved to the sheet's bottom corners; PDF export emits the
  true ISO page in PostScript points. So an A1 1:200 file opens, prints and measures at 1:200. (A
  side-effect worth knowing: a 100 m plan without `paper` has no intrinsic size, so rasterising it
  needed an explicit `--width`; on a sheet, `-f png` just works.)
- **`examples/museum.arch`** — a ~100 × 60 m, 14-room, 6000 m² single-level museum on `paper A1` at
  1:200: a full-width concourse spine, five galleries with `for`-generated column bays, a service wing,
  a WC stack whose fixture rows are placed by `against wall <id> offset …`, and `dims auto all`.
  Lint-clean under `arch validate --strict`.

- **`schedule rooms` — the ROOM SCHEDULE table.** A finished sheet carries tabular blocks in the
  margin that let a reader audit the plan without measuring it (GB/T's 房间明细表). A plan can now ask
  for one:

  ```arch
  schedule rooms
  ```

  Columns are `NO.` (1-based **source order**, zero-padded to one uniform width across the table —
  `01`…`09`, `001`…`100`), `NAME` (the room's `label`, falling back to its `id`) and `AREA (m²)` to two
  decimals, closed by a **`TOTAL`** row. Every row is **derived from the rooms, never authored**, by the
  one `roomSchedule()` that both the renderer and `describe()` call — so the drawn areas are literally
  `describe().rooms[].area_m2` and the drawn total is literally `totals.floor_area_m2`; the table and
  the JSON cannot disagree by a rounding step. `rooms` is the only subject, but the keyword takes one
  anyway so `doors`/`windows`/`finishes` can arrive later without a respelling — anything else is a
  parse error carrying a `closest()` did-you-mean and the available list, spanned on the offending
  word, never a silently ignored setting.
- **`legend` — a legend that cannot drift from the drawing.** One row per wall hatch spec actually in
  use, its swatch filled with the very `<pattern>` the walls are filled with; one row per placed
  fixture category that has a plan symbol, its swatch drawn with the real glyph from
  `elements/fixtures-glyphs.ts`, in catalog order. Nothing is listed that is not drawn, a category that
  renders as a plain labelled rectangle gets no row, and there is **nothing to configure** — which is
  the point.
- **Both tables are Scene primitives, not per-backend chrome.** They lay out in `layoutChrome` in a row
  **below** the scale bar / title block band (so they never cross a dimension chain or an axis bubble),
  and lower to ordinary `annotations`-pass nodes on the AIA layer **`A-ANNO`** — so SVG, PNG, PDF and DXF
  all draw them from the one `src/sheet-tables.ts`, rather than each redrawing the geometry as they
  still do for the title block. The page margins grow to contain them. On a `paper` sheet they
  re-anchor with the bottom chrome to the sheet's margin, in the row just **above** the corner band,
  and every size reads from `RenderSizes`, so a 1:50 A1 gets 3.4 mm rows on the sheet automatically.
- **`describe().schedule`** reports the drawn table as data (`[{ no, id, name, area_m2 }…]`) so an agent
  can read the schedule it just rendered without OCR'ing the image — present only when the plan opts
  in, and selectable via `describe --select schedule`. Also exported: `roomSchedule` / `legendEntries`
  and the `ScheduleRow` / `RoomSchedule` / `LegendEntry` types. `legend` deliberately gets **no**
  `describe()` field: it is pure rendering, and every fact it shows is already in `furniture`.

### Compatibility

- **A plan with no `paper` is byte-for-byte unchanged** — `scale` included. The reference-dimension
  size formulas are untouched (and now pinned by their own test), no `sheet` appears on the Scene or
  in `describe()`, and the SVG root emits no `width`/`height`. Adding the museum example touched no
  existing golden, snapshot or vocabulary-pin row.
- **A plan with no `schedule`/`legend` is byte-for-byte unchanged** — no node on the `annotations`
  pass, no `tables` key on the chrome layout, and every `layoutChrome` margin expression reduces to
  exactly the previous arithmetic. No shipped example opts in (asserted by a test, not assumed), so no
  golden or snapshot churned; the ASCII plan (`-f txt`) reads only the fabric layers and stays
  chrome-free. Table text is ASCII + `m²` only rather than 编号/名称/面积, because the PNG backend
  rasterizes with a bundled Roboto that carries no Han glyphs — the same portability constraint that
  keeps the axis bubbles off `①`/`Ⓐ`. No `area`/`m2` token enters the grammar: printing a computed area
  in the sheet chrome is rendering, which the parked area-syntax decision never covered.

### Meta

- **VS Code extension 0.8.0** was packaged and published to the Marketplace in this window,
  rebundling core 1.19.0 (`flush`, `dim faces`/`clear`, the three new warnings) — see
  [`editors/vscode/CHANGELOG.md`](editors/vscode/CHANGELOG.md). The extension bundles the core at
  build time, so this release's grammar surface needs its own republish.
- **The `release-check` skill now opens with a mandatory true-latest-version probe** (`npm view` +
  `git tag` + `gh release list` + the `CHANGELOG.md` headings) and requires the target to be strictly
  greater than all four with a semver class matched against the real diff — after a stale AGENTS.md
  status table caused an approved plan to target a version that was already published.

## [1.19.0] - 2026-07-25

Professional-drawing-quality round: six independent defects and gaps found by reading the rendered
output against how the drawings are actually produced and read — GB/T 50104 dimensioning, wall-face
referencing, fixture orientation — rather than against the test suite, which was green throughout.
`compile()` stays pure, synchronous and deterministic; the language gains one keyword (`flush`) and
one statement form (`dim faces` / `dim clear`).

**Rendering output changes for two existing inputs** (no API break, but regenerate any golden you
keep): `dims auto` now emits GB/T exterior dimension chains instead of per-room centerline dims, and
cased openings / interior doorways no longer paint an opaque band across the floor.

### Added

- **`flush` — wall-face-referenced in-room placement.** A room's rectangle is drawn on wall
  *centerlines*, so `furniture wc in r_bath anchor bottom` put the piece half a wall thickness inside
  the solid (a built-in `W_FURNITURE_WALL_COLLISION`); the workaround was to hand-compute the
  half-thickness of a wall you never named. `flush` changes what `inset` is measured **from** — for each
  anchored edge that has a wall behind it, the reference becomes that wall's **inner face** instead of
  the room rectangle's edge — not what `inset` means (it still defaults to `0`, so
  `anchor bottom flush inset 50` is 50 mm off the face). It applies per edge independently, so a corner
  anchor can be flush on one edge and room-referenced on the other, and an anchored edge with no wall
  behind it simply keeps the room reference (a no-op, not an error). It composes with the derived
  rotation below — both ask the same "is there a wall behind this edge?" question, so they can never
  disagree about which wall the piece is on. Needs an anchored edge: `centered` touches none, which is
  the new catalogued **`E_FURN_FLUSH`**, reported on the `flush` keyword's own span.
- **`dim faces` / `dim clear` — let the walls place the endpoints.** Each endpoint is pushed along the
  measurement axis, away from the other, onto the outer (`faces`) or inner (`clear`) face of the wall it
  runs into, so `dim faces (0,4000)->(5000,4000)` prints the outside-to-outside 5200 and `dim clear`
  the 4800 clear width, with no hand arithmetic. Only segments *perpendicular* to the measurement are
  candidates; closed-form and idempotent. An endpoint with no wall across the axis keeps its written
  coordinate and raises the new advisory **`W_DIM_NO_WALL`**.
- **Fixture orientation is derived for room-anchored placement, and `W_FIXTURE_BACK_TO_ROOM` flags what
  isn't.** Fixture glyphs draw with their back on the top edge of the footprint, so which way a WC's
  cistern (or a basin's tap, or a counter's nosing) faces is entirely its quarter-turn `rotate` — and
  only `against wall` ever derived one. `in <room> anchor <edge>` now derives it too, closed-form and
  only when the answer is **unique** ([ADR 0005](docs/adr/0005-facts-and-lint-not-an-architect.md)):
  the anchored edge must be walled *and* the footprint's aspect must allow that edge as a back (a
  400 × 700 WC is 400 along the wall and 700 deep, so only a horizontal edge can be its back). An
  explicit `rotate` always wins. `W_FIXTURE_BACK_TO_ROOM` is the new advisory for a fixture that *is*
  against a wall but faces its back into the room — distinct from `W_FIXTURE_FLOATING`, which still owns
  "touches no wall at all" — and carries a machine-applicable `rotate <n>` fix that rewrites an
  authored clause or inserts one before the trailing `in <room>`. A rotation-symmetric symbol
  (`shower`) never fires and is never turned. The back-edge ⇄ quarter-turn mapping, per-edge wall
  backing and the footprint-aspect constraint now live once, in `src/fixture-orientation.ts`.
- **`W_DIM_INSIDE`** — a hand dim whose line lands inside the room-extents box, almost always reversed
  endpoints (the offset runs along the left normal of from→to). The machine-applicable fix **swaps
  them**, re-emitted from the AST so authored expressions and interpolated `text` survive. One warning
  per source statement. Zero hits across `examples/` and `eval/goldens/`.
- **`describe()` appends `bbox_outer`** — the outer-face extent (studio: 7200 × 6200). `bbox` stays
  centerline and normative; both are documented in [`docs/analysis.md`](docs/analysis.md).
- **`arch repair` gains an orientation pass** and `RepairChange.kind: "rotated"` (append-only, with
  `fromRotate`/`toRotate`), rendered as `rotated wc#1 0° → 180°` in the change log. It runs after every
  position is final, reports instead of guessing when no single wall is the back, and moves nothing —
  so the circulation guard has nothing to re-check.

### Changed

- **`dims auto` is now GB/T 50104 exterior dimensioning.** It measured the wrong thing in the wrong
  place: per-room dims measured room *rectangles* (wall centerlines), so every number was short by half
  a thickness at each end and the witness lines started inside the wall poché. It now emits parallel
  **chains** per facade — all outside the building, all measured from the **outer wall faces**, stepping
  outward in fixed `dimFont` slots: openings (every opening edge between the two outer corners →
  corner · pier · opening · pier · corner) innermost, then the centerline/axis chain (the sorted unique
  room-boundary coordinates — the classic `4000 · 3000` chain, which **replaces the per-room dims**;
  `dims auto rooms` emits exactly this), then one overall span outer-face to outer-face. Bottom and left
  always; top and right when `all` finds openings of their own to chain there. The per-side outer face
  comes from the nearest wall segment *parallel* to that facade, so per-side thicknesses dimension
  correctly and a side with no wall falls back to the room extent. Presentation only — the chains never
  touch the IR, `describe()` or `lint()`.
- **A cased opening is a door-family void, not glazing, and no longer repaints the floor.** The wall
  boolean union already severs the wall solid at every registered opening, but `opening.render()` and
  `door.render()` then painted an **opaque cover polygon** over that gap filled with the page
  background — a bright white band across the floor either side of every cased opening and every
  interior doorway (on `examples/themed.arch` the cover stayed `#ffffff` against a `#1e2127` page, so
  the doorway read as a glowing white slab). The cover is now painted **only when nothing else voided
  the wall** — a plan with an angled wall drops out of the boolean and falls back to per-segment
  rectangles that subtract nothing, where the cover is still the sole void mechanism — and is otherwise
  `fill: "none"` and shrunk to `thickness/2`, kept because the ASCII and DXF backends *locate* the
  passage by it. Alongside: a new **`openings` render pass** mapped to DXF layer **`A-DOOR`** (it used
  to ride the `windows` pass, so a passage was filed under `A-GLAZ` and drawn by ASCII as the window
  glyph `=`; it is now the door-style `·`), and the opening's two solid full-length face lines — which
  visually re-bridged the very gap the union had opened — become **dashed lintels**, the professional
  cased-opening convention. Door leaf, swing arc, and `window.ts` are untouched. All five visual
  goldens move, confined to the door/opening cover bands.
- **`-o -` combined with `--json` is a usage error (exit 3)** on `compile`, `preview` and `md`. It used
  to be resolved *silently* in favour of `--json`, so `arch compile - -o - --json` wrote `./out.svg` — a
  file the caller never named and is never told about. The guards run before any read or render, so
  nothing is compiled, rasterized or written on the way to the error. `batch -o -` is now rejected with
  or without `--json` (`batch -o` is an output *directory*; `-o -` used to be dropped on the floor and
  every render landed next to its input) — a behaviour change for anyone who passed it and relied on
  that. The non-JSON stream `arch compile plan.arch -o -` is unchanged. One shared `usageErrorFor()` in
  `src/cli/io.ts` now backs both this and the unknown-flag path.
- **Dim endpoints are no longer grid-snapped.** A dimension annotates; it is not built, and half a wall
  thickness is legitimately off-grid. This also makes the Plan JSON round-trip exact (the emitted source
  is re-resolved with the same grid).
- **Both public sites moved to the `archlang.uk` custom domain** (Cloudflare DNS + Vercel), live
  2026-07-15. Docs → `https://archlang.uk` (apex), playground → `https://playground.archlang.uk`. All
  hard-coded `*.vercel.app` URLs across the site configs, cross-links, OG/Twitter images, agent-context
  files (`SKILL.md`, `llms.txt`), README permalinks, and CI were swapped; the plan/intent JSON Schema
  `$id`s moved to `archlang.uk` (edited in `src/plan-json.ts` / `src/intent.ts`, `schemas/*.json`
  regenerated). Added a VitePress `sitemap.hostname`. The old `*.vercel.app` hosts are kept and
  **301**-redirect to the new ones (no broken links); the Vercel project and npm workspace names
  (`archlang-docs`, `archlang-playground`) are unchanged. No change to the published core package's
  runtime behaviour. Operational recipe: [`docs/hosting-and-domains.md`](docs/hosting-and-domains.md).

### Fixed

- **`repair()` no longer returns a silent no-op for furniture it cannot see.** Its statement scan read
  only *top-level* `furniture … at (x,y)` statements with literal coordinates, so a plan whose pieces
  came out of a `for`/`while`/`if` body, a component, or an `in <room> anchor …` placement got back
  `{ changed: false, changes: [], unresolved: [] }` — a clean-looking run while `lint` reported real
  collisions (verified: three heavily-overlapping benches from one `for` statement → 3 ×
  `W_FURNITURE_OVERLAP`, repair reported nothing). The scan now walks into every nested body and reads
  each statement's *resolved instances*, and the postcondition is a test: **every piece the
  wall/room/overlap/landing/swing/floating/orientation passes flag ends up with a change entry or an
  `unresolved` entry — never nothing.**
  - A statement with exactly one resolved instance and literal coordinates is rewritten (so a
    component instantiated once, or a taken `if` branch, is repaired in place).
  - `in <room> anchor <a> [flush] [inset N]` is repaired **in its own form**: a minimal `inset` edit
    when the move runs along the anchored axis — computed in the wall-face reference frame when the
    placement is `flush` — else the whole placement becomes an absolute `at`, which now also writes out
    the `rotate` the anchor had *derived* (dropping it would have silently spun the fixture).
  - A statement repair may not rewrite — more than one resolved instance, expression coordinates or
    `inset`, an `against wall` anchor — is left byte-identical and **reported**, with the fault and the
    reason it was left alone (naming the `for`/component and the resolved piece ids for a scripted
    statement). A plan that does not parse or resolve is reported too, instead of a quiet no-op.
  - A wall-anchored (`against wall`) fixture is now an **obstacle** the mover respects: a movable piece
    placed after it is separated off it (previously it was invisible to overlap separation).
  - `RepairChange`/`RepairNote` gain (append-only) `via` — which clause was rewritten (`at` \| `inset`
    \| `placement` \| `rotate`) — and `span`, the statement's byte range. `arch repair`'s human change
    log shows the clause and, on a no-op with a non-empty `unresolved`, says how many problems it
    declined to guess at.
  - `ANCHOR_BACK_EDGES` moved into `src/fixture-orientation.ts`, so resolve's placement arithmetic and
    repair's inverse read one table — the `flush` inset reference frame cannot drift from the derivation.
- **`dims auto` drew interior dimensions inside the building.** Any room touching no perimeter fell
  through to a fallback that placed its dimension *on top of the plan*, contradicting the documented
  "placed in the page margin" promise (reproducible on `eval/goldens/bungalow.arch`, where the hall and
  bath numbers landed over the rooms). The GB/T chains above are all exterior by construction.
- **A zero-offset dim no longer emits two zero-length witness lines** (wall-thickness call-outs at
  `offset 0` emitted one pair each).
- **Four shipped examples printed dimension text the building is not.** `examples/two-bed.arch` said
  `10000` where its walls measure `10300`; `two-bed`, `relational`, `themed` and `imports` are converted
  to `dim faces` with the hardcoded `text` deleted, so the numbers are now derived → `10300 × 8300`,
  `8200`, `6250`, `5200`. `studio.arch` and `parametric.arch` keep their hand dims deliberately (already
  correct, deliberately centerline, or carrying computed text).
- **`examples/studio.arch`'s WC faced the wrong way and linted clean.** Line 52 read
  `furniture wc at (5200,5200) size 400x700   # back to the south wall` while drawing the cistern *into*
  the room — and because `frontClearanceRect` is rotation-aware, the WC's activity clearance was being
  computed inside the wall. It is now `in r_bath anchor bottom flush`, so `rotate 180` is derived and the
  position is byte-identical to the hand-computed one it replaces. The flagship stays lint-clean and
  import-free.

### Internal

- `eval/results.md` regenerated (offline, no API call) after `W_FIXTURE_BACK_TO_ROOM`: **sound 25/26
  (96%) → 8/26 (31%)**, valid and intent unchanged at 100%, header still judge v2 · synonyms v1, so the
  rates stay comparable. The drop is the new advisory rule surfacing a **real systematic model failure**,
  not a regression — of the 39 warnings the goldens now raise, 38 are `W_FIXTURE_BACK_TO_ROOM`
  (model-authored plans put a WC's cistern or a basin's tap facing the room). No golden `.arch`,
  `JUDGE_VERSION`, rubric or corpus entry was touched; `eval/judge-fixture.json` was re-pinned in its own
  commit after verifying field-by-field that **only `Score.lintWarnings` moved**.
- `mergedLength` moved to `geometry/rect.ts` so both edge-coverage scans share it; new
  `RenderCtx.openingsVoided` (optional, derived from wall geometry only — never from backend presence,
  so output stays byte-identical with and without a registered geometry backend).
- Suite: **1269 tests across 113 files** (was 1159), including `test/fixture-orientation.test.ts`,
  `test/furniture-flush.test.ts`, `test/opening.test.ts` and `test/repair-coverage.test.ts`.
- **`@chanmeng666/archlang-mcp` 0.2.1 → 0.2.2** — no code change; the shim carries two unpublished
  prose/metadata edits from the 1.18.0 → 1.19.0 window (the npm README's `suggest` row rewritten for
  the stable-ref emission, and `server.json`'s `websiteUrl` moved to `https://archlang.uk`), and the
  release workflow `npm view`-skips a version that already exists — so an unbumped edit would never
  have reached npm or the MCP registry. Its `^1.14.0` core range already covers 1.19.0.

## [1.18.0] - 2026-07-15

Two behaviour improvements to `arch suggest` (`suggestTopology`), requested by the downstream
ArchCanvas product, which persists a chosen candidate's `insertText` back into `.arch` source. Both
are **unconditional** — per [ADR 0005](docs/adr/0005-facts-and-lint-not-an-architect.md) suggestions
are deterministic data, and the new behaviour is strictly more correct, so there is no opt-in flag.
The public `Suggestion` / `SuggestionCandidate` types are **unchanged**; only the string a candidate
carries (and, for one fault, candidate order) changes.

### Changed

- **Candidates reference walls only by a STABLE ref.** A candidate's `insertText` used to be able to
  name a wall by its *positional* auto-id (e.g. `door on partition_3 at 50%`), which re-indexes
  silently when a later edit inserts an earlier same-category wall — corrupting any persisted
  suggestion. Each candidate now composes its placement as the first available of: an **author-declared
  wall id** (`on <id>`), a **unique wall category** (`on <category>`, valid iff exactly one wall carries
  it), or **absolute coordinates** (`at (x, y)`, which name no wall — the compiler's nearest-wall
  hosting binds the intended one). A positional auto-id is never emitted. Applies to all four
  builders (entrance, unreachable-room, bedroom-window, bath-via-bedroom).
- **A private unreachable room prefers reconnecting inward.** For `W_ROOM_UNREACHABLE` on a **private**
  room (bedroom or wet room), interior candidates that reconnect to a space already reaching the
  entrance now rank **above** exterior (new-outside-door) candidates, regardless of run length; within
  each group the existing longest-free-run order is kept. Non-private rooms keep the pure geometric
  order. `W_NO_ENTRANCE` (exterior-first by design), `W_BATH_VIA_BEDROOM` (already interior-preferred),
  and `W_BEDROOM_NO_WINDOW` (windows are exterior-only) are unchanged.

### Internal

- `RWall` carries an internal `_idAuthored` marker (set in `resolve` from `assignIds`' knowledge of
  whether the id was author-declared; `_`-prefixed, never serialized into the Scene/exports), so
  `suggestTopology` can tell an authored id from an assigned positional one.

## [1.17.0] - 2026-07-14

Agent-CLI round: the `arch` CLI audited against the **[7 Principles for Agent-Friendly
CLIs](https://x.com/trevin/status/2037250000821059933)** rubric and hardened where it fell short.
The audit's good news is that the foundations already held — zero interactive prompts, zero ANSI
colour, `--json` almost everywhere, a documented `0/2/1/3` exit contract, a uniform stdin `-` seam,
and JSON diagnostics that already carry their own fixes. What it found was **one blocker** (a CLI an
agent literally could not ask for help), a parser that **silently swallowed typo'd flags as
filenames**, a `fix` that **clobbered your source with no preview and no recovery**, and reads that
had **no way to be narrowed**. All four are closed here. The language is untouched; `compile()` stays
pure and its default output byte-identical.

### Added

- **Per-command help — the blocker.** `arch <cmd> --help` and `arch help <cmd>` now print help.
  Before this, `--help` after a verb fell through `parseArgs` into the positionals and was read as a
  *filename* (`cannot read --help`), so the standard two-hop probe an agent uses to learn a CLI —
  top-level help, then subcommand help — was broken at the second hop.
- **The manifest now carries worked `examples[]` per command** (a required field), and a new
  `src/cli/help.ts` renders **both** the top-level and the per-command help **from the manifest**.
  The hand-maintained `HELP` string — a second, un-drift-tested source of truth for the command list
  — is gone, so help can no longer advertise a flag a command doesn't take.
- **`arch --version`.**
- **`arch fix --backup`** — saves the original bytes to `<file>.bak` before rewriting in place
  (opt-in, so no `.bak` litter by default), and `fix` now prints the **unified diff it would write**
  to stderr, `--dry-run` included. `fix` rewrites your *source*; it should be previewable and
  reversible.
- **Bounded reads** (so one big plan can't blow an agent's context window):
  `arch describe --select <keys>` / `--room <ids>`, `arch lint|validate --code <CODE>` /
  `--severity <sev>`, and `arch context --section <spec|workflow|cli|errors>` — the error catalog
  alone drops the bundle from **60,187 → 13,161 bytes**.
- `unifiedDiff` moves from `dataset/` into the pure core as `src/unified-diff.ts` (zero-dep,
  deterministic); `dataset/diff.ts` re-exports it.

### Changed

- **An unrecognized flag or verb is now a usage error (exit 3), not a silently-swallowed filename.**
  A `FLAG_KEYS` parse table replaces the old if/else chain and is **bidirectionally drift-tested
  against the manifest**, so the parser, the help, and the docs cannot disagree about what a command
  accepts. `arch lint --jsn` now exits 3 with `did you mean \`--json\`?` and a `usage:` echo;
  `arch comple` suggests `compile`.
- **Human-mode diagnostics print the catalog's `= fix:` line.** JSON mode already carried it; a
  human (or an agent reading stderr) previously had to make a second call to `arch explain <CODE>`.
- `arch lint --profile <bogus>` routes through `usageError` like every other bad-usage path (it used
  to return a bare `3` with an ad-hoc, prefix-less message).
- `arch md` validates `-f` through the shared `parseFormat` instead of a hand-rolled check, so an
  unknown format gives the same error everywhere.
- Bare `arch` prints its help to **stderr** (exit code 3, unchanged) rather than stdout — a missing
  command is a usage error, and its output shouldn't pollute a pipe.
- Previously-ignored misplaced flags (e.g. `arch describe --strict`, on a command that takes no such
  flag) now exit 3 instead of being ignored.

### Invariants pinned by tests

- **A display filter never changes gating.** `--code` / `--severity` / `--select` / `--room` filter
  what is *shown*; the exit code and `ok` are computed from the **unfiltered** diagnostic set, so
  `lint --code W_FOO` on a plan failing for a different reason still fails.
- **The `context --section` splitter is welded to its generator** by a test that regenerates
  `llms-full.txt` in memory and asserts the split — a format change breaks loudly instead of
  silently slicing garbage.

## [1.16.0] - 2026-07-14

Downstream-driven round: ArchCanvas's archlang-1.15 adoption surfaced two upstream gaps its own
ship gate + topology fixer had already filled locally, so those capabilities move **upstream as
advisory data** and the generated agent docs are re-pointed to teach the v1.13 placement sugar
where models actually imitate it — the worked examples. Core stays zero runtime dependencies; the
default SVG output is byte-identical throughout.

### Added

- **`suggestTopology` gains two connectivity-fault kinds** — `Suggestion.code` widens 2 → 4 to
  `W_ROOM_UNREACHABLE | W_BEDROOM_NO_WINDOW | W_NO_ENTRANCE | W_BATH_VIA_BEDROOM`. Both new builders
  are ported from capabilities proven in ArchCanvas's production topology fixer and each mirrors the
  semantics of the matching `arch lint` rule so a suggestion fires iff the lint fires:
  - **`W_NO_ENTRANCE`** — fires when the plan has an exterior wall but no entrance
    (`access.hasEntrance === false`). Emits `door on <wall> at <pct>% width 900` candidates on the
    longest opening-free exterior run of an entrance-suitable room (not a bedroom, not a wet room),
    falling back to the remaining rooms only when no suitable room touches an exterior wall; the
    rationale names the room and that this creates the building's entrance.
  - **`W_BATH_VIA_BEDROOM`** — reuses the two-BFS pattern from the reachability lint (reach-all vs
    reach-excluding-bedrooms) to find a wet room reachable only through a bedroom, and suggests a
    door onto a neighbour that itself has a bedroom-free route (non-bedroom neighbours preferred over
    an exterior-wall fallback regardless of run length — reconnecting to circulation is the real fix).
    One suggestion per affected wet room.

  Both stay ADR 0005-compliant ([facts and lint, not an architect](docs/adr/0005-facts-and-lint-not-an-architect.md)):
  deterministic, closed-form, data-only, fail-open (`[]` on ambiguity or a resolve error), ordered by
  the existing free-run-length → wall-id → position tie-break, top 3 — never applied.
- **Furniture-aware door candidates.** For **door** candidates only, the blocked-span computation now
  also subtracts wall runs where a furniture footprint intrudes into the door's approach corridor — the
  strip inside the target room along that wall, `APPROACH_DEPTH = 900` mm deep — so a suggested door
  never opens straight onto a piece. Windows are exempt (furniture under a window is normal). The three
  door builders (`W_NO_ENTRANCE`, `W_ROOM_UNREACHABLE`, `W_BATH_VIA_BEDROOM`) feed the furniture-blocked
  runs into `longestFreeRun`; the window builder is unchanged. Fail-open — a furniture-free plan yields
  no blocked runs, so every pinned golden (all furniture-free fixtures) stays byte-identical.

### Changed

- **The generated agent spec now teaches attachment-first through its worked example.**
  `scripts/gen-llm-spec.ts`'s `SPEC_EXAMPLES` swaps the coordinate-math `studio.arch` for the
  attachment/strip/anchor `attached.arch` as the flagship worked example (`parametric.arch` stays second
  as the sanctioned computed-`at` idiom); neither `examples/*.arch` file changed. The `## Common
  mistakes` table is rewritten from coordinate fixes to attachment-first guidance (off-wall opening →
  `on <wall> at <pos>`, hosted by construction; hand-summed room offsets → `strip`; a guessed furniture
  `at` → `in <room> anchor <9-point>`), keeping the genuinely universal rows (mm units, +y down, unique
  ids). The fix-topology prose now names all four suggest kinds and leads with `arch suggest --json`.
  `spec.llm.md` regenerated (~15.9 → ~14.8 KB; `llms-full.txt` regenerated in the same chain).
- **`SKILL.md` anchor grammar corrected.** The stale `anchor <corner|edge>` placeholder becomes the real
  nine-point token list (`top-left, top, top-right, left, center, right, bottom-left, bottom, bottom-right`),
  and the topology section names all four suggest faults and notes the candidates are furniture-aware.
- **CLI / MCP prose lists all four suggest kinds.** The `arch suggest` usage line (`src/cli.ts`), the
  `cmdSuggest` doc comment (`src/cli/commands-author.ts`), and the MCP `suggest` tool description
  (`packages/mcp/src/server.ts`) now name unreachable / no-entrance / bath-via-bedroom / windowless-bedroom
  and note the attachment form + furniture-awareness. No wiring change — the raw `Suggestion[]` passes
  through untouched. The MCP shim republishes as **`@chanmeng666/archlang-mcp@0.2.1`** (version-bump-only
  release so the refreshed tool description actually reaches npm and the MCP registry — the release
  workflow's idempotency guard would have skipped an unbumped 0.2.0).
- **`suggestTopology`'s pre-existing `W_ROOM_UNREACHABLE` builder is now gated on the plan having an
  entrance.** An entrance-less plan previously produced per-room `W_ROOM_UNREACHABLE` suggestions; it now
  yields the single `W_NO_ENTRANCE` suggestion instead, matching the lint's own suppression behavior (the
  reachability rule reports no-entrance, not per-room unreachability, when there is no way in). No pinned
  golden is affected — the existing `faulty` fixture has an entrance.
- **Note (eval baseline):** `spec.llm.md` is the eval's author prompt, and this change replaces a worked
  example in it, so it now differs from the prompt behind the calibrated live baseline. No scoring/judge/fixture
  code changed; re-running the paid live baseline under the new prompt stays a separate, owner-approved action
  (default: not run).

## [Unversioned] - 2026-07-13

Repo tooling only — **no core code change; the published core stays at 1.15.0** (no new tag, no
release). Roadmap Tranche 5.

### Added

- **`dataset/` — the repair-trajectory + authoring dataset generator** (`npm run dataset:gen`;
  tsx, no new dependency). Produces two fully synthetic, self-verifying splits, deterministic from
  a pinned seed (default `20260712`), with `archlang_version` pinned to 1.15.0:
  - `repair` — a procedurally generated base plan, one injected fault (mirroring the six classes of
    the repository's fault-injection gate), the machine-readable diagnostics it raises, the source
    healed by the deterministic `fix` → `repair` pipeline, a unified diff, per-stage healing steps,
    and a `fix_kind` (`fix`/`repair`/`both`) that preserves the ADR 0011/0006 boundary in the data;
  - `authoring` — an NL brief, its golden `.arch`, the `describe()` facts, and a machine-checkable
    intent contract, all descending from one ground truth.

  Every row is constructed and re-checked by the deterministic compiler at generation time; a
  candidate that fails any gate is rejected and counted in `report.json`, never silently emitted.
  The generator imports only the pure core surface and nothing from `eval/`.
- **`test/dataset.test.ts` — the permanent contamination CI guard.** Generates a small fixed-seed
  corpus and asserts zero leakage against the private 26-brief eval holdout (dual dedup: normalized
  text Jaccard + 8-word n-gram, and structural `describe()` fingerprint), that the canary appears in
  every row's field and source comment, that generation is deterministic, and that a sample of rows
  replays its own verification. The private holdout is never published.

Consistent with the permanently-declined T3 experiment, the dataset and its card make **no claim
that a diagnostic-feedback loop does or does not beat equal-token-budget resampling** — only
structural facts. Published to HF as `ChanMeng666/archlang-repair-trajectories` (CC0-1.0) on
2026-07-13 — repair 1200 + authoring 400 rows.

## [1.15.0] - 2026-07-12

Roadmap Tranche 6 resolved (2026-07-12): **Gate G2 closed with residual area failures = 0/8**
on the calibrated baseline (`docs/research/2026-07-g2-verdict.md`) — the T6 area-syntax sugar
is **parked** behind frozen reversal triggers, and only the tranche's unconditional Track B
items ship below.

### Added

- **`matchVocabulary` — one shared closed-vocabulary matcher, and the advisory `W_ALIAS_MATCH`.**
  The token-bounded matcher core (`normalizeLabel`/`synonymMatchesLabel`) moved from
  `src/intent-concepts.ts` into new `src/vocabulary.ts`, and the scattered room-label regexes in
  `analyze.ts`/`analyze/circulation.ts` are re-expressed as its data-driven `USE_VOCABULARY`
  (canonical vs alias words per use kind). One matcher core, two vocabularies at two layers — the
  brief-level `CONCEPTS` table and `SYNONYMS_VERSION` are untouched (judge fixture byte-green; no
  second concept table). New advisory **`W_ALIAS_MATCH`** fires when a room with no authored
  `uses` classifies only via an indirect alias ("Powder" → WC, "Foyer" → entry), carrying a
  machine-applicable fix that inserts the explicit `uses …`; corpus classification is pinned
  byte-identical by `test/vocabulary-equivalence.test.ts` over every example and eval golden.
- **`rankFixes` — deterministic cost ordering for a diagnostic's fix alternatives** (exported).
  Orders the mutually-exclusive `fixes` on one diagnostic by applicability rank → total edit
  magnitude (smallest change wins) → earliest offset → stable index. `arch fix` now applies only
  the top-ranked alternative per diagnostic; LSP code actions present alternatives in the same
  canonical order. Identity on today's singleton arrays, so existing behavior is byte-identical.
- **`describe().freedom` — a degrees-of-freedom placement report** (append-only). Per placed
  element, whether its position was authored absolutely or derived by the resolver — rooms
  `absolute`/`relational`/`strip`, openings `attached`/`absolute`, furniture
  `anchored`/`against-wall`/`absolute` — as per-family counts plus one `elements` row each.
  Facts only (ADR 0005); the internal marker never reaches the Scene, so rendered output is
  unchanged.
- **Optional metric unit suffixes on numeric literals** (roadmap Tranche 6 Track B). A number may
  carry a `mm`/`cm`/`m` suffix, folded to millimetres at lex time: `3m` → `3000`, `3.5m` → `3500`,
  `3cm` → `30`, `3mm` → `3` (an explicit no-op). Bare numbers still mean millimetres, so **every
  existing plan's output is byte-identical** (a determinism/byte-equality test compiles a suffixed
  plan and its bare-mm twin and asserts equal SVG). The conversion is exact — decimal-point
  shifting on the digit string, never a floating-point multiply — so `3.333m` is exactly `3333` and
  `0.0005m` is exactly `0.5` mm. The suffix must sit immediately after the digits (no space) and
  does not fire when a letter follows (`3meters` = number `3` + ident `meters`); each component of a
  `WxH` literal may carry its own suffix (`3mx4m`, `3.5mx4200`). Deliberately **no area unit**
  (`m²`) — that belongs to the parked T6 area syntax (Gate G2 closed; see
  `docs/research/2026-07-g2-verdict.md`). The formatter normalises a suffixed literal to its mm
  value (`3.5m` → `3500`). Folded in the lexer (`src/lexer.ts`); the grammar source of truth
  (`src/grammar/tokens.ts`) and every generated artifact — editor grammars, `grammars/archlang.gbnf`,
  `spec.llm.md`, `llms-full.txt` — carry the optional suffix.
- **Note (eval baseline):** `spec.llm.md` is the eval's author prompt, and this change adds a line
  to it, so it now differs from the prompt behind the 2026-07-11/12 calibrated live baseline. No
  scoring/judge/fixture code changed; re-running the paid live baseline under the new prompt stays a
  separate, owner-approved action (default: not run).

### Changed

- **`arch fix` now collects fixes from lint diagnostics too** (previously compile-stage
  diagnostics only). `W_ALIAS_MATCH` is the first lint rule to carry a fix; the L1 gate's
  `l1Pipeline` remains the compile-stage-fix + `repair` reference pipeline and is unaffected.
- **A room labelled with a WC-only alias (e.g. "Powder") now classifies as a WC.** The word was
  dead in the old regex cascade (`WC_RE` was only consulted after `WET_RE`, which never matched
  it); the vocabulary form resolves it, flagged by `W_ALIAS_MATCH`. The one deliberate
  reclassification — every other label classifies exactly as before (pinned by test).

## [1.14.0] - 2026-07-12

v1.14 Tranches 1–2 + 4 — **the measurement foundation, then the intent channel it licensed**
(roadmap `docs/research/2026-07-roadmap-proposal.md`). Tranches 1–2 were repo-internal (eval/ and
CI only; the one core exception is the `repair()` purity fix under _Fixed_): **fix the ruler before
measuring capability**. Gate G1's PASS then cleared **Tranche 4**, which DOES extend the published
surface — the intent channel below.

### Added — Tranche 4: the intent channel (2026-07-12; core + CLI, zero new runtime deps)

- **`src/intent.ts` — the judge-v2 scoring core, lifted into the core package.** A brief's
  checkable expectations as data (`Intent`), lowered to the shallow predicate kinds
  (`room-count` / `room-exists` / `room-area` / `total-area` / `adjacent` / `reachable`, plus a
  new gating `room-windows`), checked against `describe()` facts.
  **`validateIntent(source, intent)`** → `{ ok, satisfied, total, violations, subscores,
  assertions, diagnostics }` with typed, catalogued violations and Nickel-style spanless blame
  messages (`intent /roomsInclude/1: no room matching concept "bathroom" …`);
  **`intentFromJson`** (zero-dep pathed shape walker); **`feedbackForResult`** (deterministic
  per-violation correction prompts — advisory data, ADR 0005, never auto-applied).
- **`src/intent-concepts.ts` — the concept vocabulary, now production name resolution.** Byte-
  mirrors the eval's table; a known concept resolves exactly as the eval judges (label →
  `room_type` → `uses`, token-bounded), an unknown one falls back to a literal
  id → label → uses → room_type match.
- **Eight catalogued codes**: `E_INTENT_ROOM_MISSING` / `_ROOM_COUNT` / `_ROOM_AREA` /
  `_TOTAL_AREA` / `_NO_WINDOW` gate; `E_INTENT_NOT_ADJACENT` / `_NO_DOOR` / `_UNREACHABLE` are
  advisory (`gate: false` — scored, never failing `ok`; `reachable` blames by cause: no entrance
  → `NO_DOOR`, cut-off rooms → `UNREACHABLE`). Promoting adjacency/reachability to gating stays
  parked on T3's still-open loop-vs-resampling question.
- **`schemas/intent.schema.json`** (`npm run gen:intent-schema`, drift-tested, served by the docs
  site). Its field docs make Gate G1's two lessons **normative**: the area **band conventions**
  ("about/~/bare N m²" → ±10%; "at least N" → `min` only; qualitative words → no assertion) and
  the **count discipline** ("assert a room count only when the brief enumerates it").
- **CLI**: `arch validate --intent <intent.json>` (the gate — exit 2 on a gating violation;
  composes with `--graph`/`--strict`; `--feedback` appends the correction prompts) and
  **`arch score <file> --brief <intent.json>`** (the continuous meter — `satisfied/total` +
  subscores, exit 0 on any successful measurement).
- **`describe()` windows gain `facing: "N"|"S"|"E"|"W"`** (append-only; the outward normal of the
  window's host wall), and intent `windows` assertions take an optional `facing`.
- **The eval now consumes the same implementation** (`eval/assertions.ts`/`synonyms.ts` are thin
  re-export shims; run.ts's `Expect` *is* the production `Intent`) — one judge, zero eval↔prod
  skew. **`JUDGE_VERSION` stays "2"**, proven by a pinned fixture (`eval/judge-fixture.json` +
  `test/eval-fixture.test.ts`) that every corpus per-assertion judgment is byte-identical across
  the lift; the fixture is regenerated only to record an approved bump, never to green a red suite.

### Added — release engineering: tokenless OIDC publishing (npm + MCP registry)

- **`.github/workflows/release.yml`** — a `v*` tag push (or manual dispatch) publishes the core,
  then the MCP shim, to npm via **OIDC trusted publishing with provenance** (no npm token exists
  anywhere; each package carries a one-time Trusted Publisher registration on npmjs.com pointing
  at this workflow), then syncs the **MCP registry** with `mcp-publisher login github-oidc` —
  also tokenless. Every step is idempotent (versions already on a registry are skipped, and the
  registry sync is guarded by the registry's own state), so partial failures re-run safely.
  Replaces the local granular-token publish flow that npm is deprecating through 2026–2027.
- **MCP shim 0.2.0** (`@chanmeng666/archlang-mcp`, registry entry updated): the `validate` tool
  takes an optional `intent` (gating assertions fail it; advisory ones score), a new **`score`**
  tool is the continuous satisfaction meter, and `intent.schema.json` ships as the
  `intent-schema` resource — the same `intentFromJson`/`validateIntent`/`feedbackForResult` path
  the CLI uses.
- Provenance gotcha, recorded: npm E422-rejects a publish whose `package.json`
  `repository.url` casing differs from the OIDC-attested repo (`ChanMeng666`, not
  `chanmeng666`) — fixed in both package.json files + server.json.

### Added — Gate G1 verdict + the L2 experiment harness (2026-07-12; still repo-internal)

- **Gate G1: PASS** (`eval/g1/` — generator harness, generated intents, double-blind scores,
  report). NL→intent-JSON per-assertion faithfulness on all 26 briefs: **154/157 (98.1%)** vs
  93.4% per-assertion accuracy of direct `.arch` generation (one-tailed z = 2.08, p = .019;
  valid-only sensitivity variant below resolution — recorded). The intent channel (roadmap T4:
  `src/intent.ts`, `arch validate --intent`, `intent.schema.json`) is **cleared** for a future
  release. The generation prompt is oracle-isolated and `test/g1.test.ts` enforces it.
- **T3 harness: the L2 tier** (`eval/l2.ts` + `eval/l2-run.ts` + `.github/workflows/eval-l2.yml`,
  `npm run eval:l2`). Diagnostic feedback loop (≤2 rounds, fed only compile/lint diagnostics +
  `fix --dry-run` previews + trimmed `describe()` — oracle-isolated) against an **equal-token-budget
  i.i.d. resampling control** (Olausson accounting, round-up favours the control), per-metric
  best-of, mean±σ across trials, `pass@n`/`pass^n`, retrying author + per-brief error isolation.
  Offline-tested (14 tests). **The live experiment has not been run** (cost declined) — the
  loop-vs-resampling question remains open and no loop-gain claim is made.

### Added — judge v2: brief-grounded intent scoring

- **Intent-assertion scoring core** (`eval/assertions.ts`, `JUDGE_VERSION = "2"`). `scoreSource` no
  longer greps the goldens for label substrings and golden-derived area bands; it lowers each brief
  to a small **intent-assertion data structure** — the shallow five kinds `room-count` /
  `room-exists` / `room-area` / `total-area` / `adjacent` / `reachable` — and checks the model's
  plan against *those*. The five-kind boundary is deliberately the one a future `src/intent.ts` can
  lift wholesale (Tranche 4 hook). `Score` gains append-only `subscores` / `assertions` /
  `judgeVersion` fields.
- **Oracle-isolated synonym table** (`eval/synonyms.ts`, `SYNONYMS_VERSION = 1`). Room-label matching
  runs through a versioned, **never-shown-to-the-model** concept table with token-bounded,
  one-room-one-concept greedy assignment — so "wc"/"toilet"/"bath" resolve to one concept without
  leaking the answer into the prompt.
- **Brief-grounded area checks.** Area is verified **only where the brief states a number**, in a
  ±10–15% band around *the brief's* number; all 20 golden-derived bands were deleted. Qualitative
  size words ("compact", "generous") carry **no** cap yet (a documented tier-b hook, added the day a
  real "oversized compact" instance appears).
- **Frozen corpus-review rubric** (`eval/rubric.md`). Blind-drafted by an isolated agent, then frozen
  with the approver's decisions: **room-count policy B** (a ±1 surplus passes the gate *only* when the
  extra room is pure circulation, operationalized as `planCirc >= expectedCirc + 1`); one-room-one-concept
  greedy assignment; qualitative size words carry no cap. Adjacency and reachability score as
  **subscores only, never a gate** (Tranche 4 hook).
- **Corpus 22 → 26.** Three prompts amended so every room count is brief-derivable
  (`two-bath-flat`, `against-wall-bath`, `accessible-bath`), plus a new **per-room-area slice**
  (`sized-kitchen-flat`, `sized-bedrooms`, `sized-wet-room`, `sized-office-mix`) so the area dimension
  is no longer total-only (H5) — every band carries the brief-source quote it came from.
- **L1 deterministic-tool gate** (`eval/faults/`, `eval/l1.ts`, `test/fault-injection.test.ts`, in CI
  via `npm test`). Six single-defect fixtures (off-wall door/window/opening, furniture-through-wall,
  blocked-doorway, and a combined case) prove the `l1Pipeline` — a bounded machine-applicable-`fix`
  fixpoint (mirroring `arch fix`) followed by `repair()`, in the ADR 0011 → ADR 0006 order — **heals
  every defect class deterministically and idempotently**, and is a byte no-op on a clean golden.
- **`--l1` live overlay** (`eval/run.ts`, live runs only). Reports the **deterministic dividend**
  ΔL0→L1 (what `fix`+`repair` recover for free, **zero extra API calls**) with a per-row heal column;
  the committed baseline delta stays L0-only so cross-run comparisons don't silently fold the tool
  tier into a model score.
- **eval-live workflow inputs** (`.github/workflows/eval-live.yml`): a `--l1` toggle (default on) and
  the corpus-covering `max` default of 26.

### Changed — live-harness integrity

- **Token budget & determinism.** Anthropic `max_tokens` 2048 → **16384** (reasoning models spend
  thinking tokens out of the completion cap — the 2048 ceiling truncated output into false
  invalidity) with `temperature: 0` and ephemeral **prompt caching**; the OpenAI path pins
  `seed = 20260711` and records `system_fingerprint` (temperature deliberately not sent).
- **`--budget <n>tok|<n>usd` circuit breaker** — a pre-call estimate halts the run before it
  overspends; skipped briefs are excluded from the denominators (over-estimating direction, verified
  price map).
- **Cross-judge guard.** `Baseline` now carries a `judge` field and `renderDelta` flags any delta
  taken across a judge-version change as **non-comparable** — a judge change is never a capability
  result.
- **Calibrated judge-v2 baseline** (`eval/live-baseline.json`; 26 briefs, `gpt-5.5-2026-04-23`,
  seed-pinned, GitHub Actions): **L0 valid 25/26 (96%) · intent 13/26 (50%) · sound 4/26 (15%)**;
  the `--l1` overlay lifts it to **intent 18/26 (69%, ΔL0→L1 +5) · sound 6/26 (+2)** — 7 briefs
  healed by 47 repair moves, 0 `fix` edits. The old 9% one-shot intent was ~55–65% **measurement
  artifact** (deep-dive H2); the calibrated 50% sits inside the roadmap's predicted 45–60% band.
  Residual true failures are dominated by physical violations (which L1 clears), with a few
  room-count and placeholder-label misses and one compile failure (the model inventing a `label`
  statement). Judge-v1 numbers are kept only as history.

### Fixed

- **`repair()` is pure again across repeated calls.** It mutated the shared parse-stage
  memo's AST in place (moving furniture `at` nodes), so a second `repair()` of the
  byte-identical source saw already-moved pieces and reported zero changes — same input,
  history-dependent output, violating ADR 0006's determinism promise. `repair` now works
  on a private deep clone of the parsed plan; `compile()` output was never affected
  (regression-tested in `test/repair.test.ts`). Found by the new fault-injection L1 gate.

## [1.13.0] - 2026-07-11

AI-native authoring release: make ArchLang **easier to write correctly the first time**
(placement sugar), **self-correcting as data** (machine-applicable fixes), **structured
in and out** (Plan JSON + a constrained-decoding grammar), **visible without a raster**
(ASCII), and **discoverable** where MCP hosts look (an optional server). The core stays
zero runtime dependencies; the default SVG output is byte-identical throughout.

### Added — placement sugar: write plans without hand-computed coordinates

- **Opening attachment.** `door` / `window` / `opening` can attach to a wall **by
  position** instead of absolute coordinates: `door on <wall> at <pos> …`, where `<pos>`
  is millimetres along the wall or a percentage (`50%`). `swing into <room>` picks the
  hinge/swing direction toward a named room; `hinge near start|end` hinges at the
  segment end nearer a wall end. Off-wall or ambiguous references are the catalogued
  `E_ATTACH_WALL_REF`; a position past the wall is `E_ATTACH_POS_RANGE`.
- **`strip` layout.** `strip <right|left|down|up> at (x,y) gap <mm> [height|width <mm>] {
  room … room … }` lays a row/column of rooms end to end, each sized on the run axis and
  sharing the strip's cross dimension. Pure sugar — it expands to ordinary absolute-placed
  rooms during resolve, so walls, doors, and relational references downstream are
  unchanged (`E_STRIP_NEST`, `E_STRIP_SIZE`).
- **Furniture by anchor.** `furniture <kind> in <room> anchor <corner|edge> [inset <mm>]
  …` snaps a piece to a room corner/edge with an optional inset, so furniture never needs
  a raw coordinate. New flagship example `examples/attached.arch` authors a full 1-BR with
  no hand-computed openings or furniture. See the [language reference](docs/language-reference.md).

### Added — machine-applicable fixes ([ADR 0011](docs/adr/0011-machine-applicable-fixes.md))

- **Structured `Diagnostic.fixes`.** Alongside the prose `fix`, a diagnostic can carry
  `FixSuggestion[]` — each a `title` plus byte-span edits and one of four rustc-style
  applicability tiers (`machine-applicable` · `maybe-incorrect` · `has-placeholders` ·
  `unspecified`). `diagnosticToJson` projects them; producers attach them (e.g. an
  off-wall opening → the attachment form, `machine-applicable` only when the nearest wall
  is unambiguous, else `maybe-incorrect`).
- **`applyFixes`** (exported): a pure piece-table replacer ported from rustfix — applies
  each suggestion atomically, rejects (never half-applies) any that overlaps an earlier
  edit, and reports what it skipped.
- **`arch fix`**: a bounded, self-checking fixpoint (compile → collect fixes → apply →
  recompile, ≤4 passes) that applies **only `machine-applicable`** by default; `--unsafe`
  widens to `maybe-incorrect`, `--dry-run` previews, `--force` keeps a pass that would
  otherwise be rolled back for raising the error count. Distinct from `arch repair`, which
  stays the geometric furniture solver ([ADR 0006](docs/adr/0006-solver-as-explicit-transform.md)).
- **`arch suggest`**: advisory topology suggestions as data (`suggestTopology`, exported)
  — ready-to-paste `door`/`window` statements (attachment form) that resolve an
  unreachable room or a windowless bedroom, never applied (ADR 0005).
- **LSP quick-fixes**: `codeActions` surfaces the same suggestions in-editor; a lone
  `machine-applicable` fix is marked the preferred action.

### Added — structured Plan JSON in & out, and a constrained-decoding grammar

- **Plan JSON** (RPLAN / DStruct2Design shape): `planFromJson` builds a plan from a JSON
  object, `planToJson`/`resolvedToJson` project a resolved plan out with enrichments
  (area, floor polygon, `input_graph`, edges), and `astToJson` is a span-bearing AST
  projection — all pure, deterministic, zero-dep, exported. Surfaced as **`arch compile
  --from-json`** and **`arch ast`**. Bad shapes are catalogued `E_JSON_SCHEMA` /
  `E_JSON_KIND`.
- **`schemas/plan.schema.json`** — the Plan-JSON JSON Schema (2020-12), generated from the
  `PLAN_JSON_SCHEMA` source (`npm run gen:plan-schema`, drift-tested).
- **Intent-graph check.** `checkGraph(source, intent)` compares a plan's interior-door
  adjacency to an intended `{ room: [neighbours] }` graph; surfaced as **`arch validate
  --graph <g.json>`** (a mismatch is a user-source error).
- **`grammars/archlang.gbnf`** — a GBNF constrained-decoding grammar generated from the
  token source (`npm run gen:gbnf`, drift-tested), so a local model can be constrained to
  emit only parseable ArchLang.
- **`arch complete --at <offset>`** — the LSP `completion()` core as a CLI command.

### Added — zero-dependency ASCII rendering

- **`renderAscii(scene)`** (exported): serializes a Scene to a fixed-width text floor
  plan — the channel a sandboxed, text-only agent uses to *see* its plan with no raster
  binary. Surfaced as **`arch compile -f txt`** and **`arch preview --ascii`**, with
  `--cols` (grid width) and `--charset unicode|ascii`. Deterministic; default output of
  every other format is unchanged.

### Added — MCP server ([ADR 0012](docs/adr/0012-mcp-shim-discoverability.md))

- **`@chanmeng666/archlang-mcp`** (new `packages/mcp/` workspace, published `0.1.1`): an optional
  stdio Model Context Protocol server that wraps the **library** (never a CLI subprocess)
  — tools `compile` / `describe` / `lint` / `validate` (with the optional intent-graph
  check) / `repair` / `fix` / `suggest` / `complete`, and resources `archlang://spec`,
  `archlang://context`, `archlang://schema`, `archlang://grammar`. **The core stays
  zero-dependency — the MCP SDK lives only in this package.** The CLI remains the primary,
  token-cheaper interface; the server is the *discoverability* channel (registry),
  amending [ADR 0009](docs/adr/0009-ai-first-context-and-distribution.md)'s
  distribution-over-protocol stance. Published to the official MCP registry as
  **`io.github.ChanMeng666/archlang-mcp`** (live on registry.modelcontextprotocol.io).
  `0.1.0` was published then superseded the same day by `0.1.1`: the registry namespace is
  case-sensitive and exact-matches the npm package's `mcpName` against `server.json`'s `name`,
  and caps the server description at 100 chars — `0.1.1` fixed the casing
  (`io.github.ChanMeng666/…`) and shortened the description.
- **Docs site**: every generated doc page is now also served as **raw markdown at
  `/<route>.md`** (e.g. `/spec.md`, `/reference.md`), and the machine-native
  **`/plan.schema.json`** and **`/archlang.gbnf`** artifacts are served at the site root
  (advertised in `llms.txt`).
- **VS Code extension** repacked and published as **`ChanMeng.archlang@0.5.0`** (bundles core
  1.13.0, so the language-surface additions — the attachment / `strip` / `anchor` grammar and the
  new codes — and the LSP quick-fix `codeActions` reach extension users). Marketplace upload stays a
  manual web step.

## [1.12.1] - 2026-07-07

### Fixed

- The PNG backend's lazy `import("node:fs")` / `import("node:url")` (font lookup) now carry
  `/* webpackIgnore: true */ /* @vite-ignore */` like every other Node-only lazy import, so a
  webpack/Next.js consumer importing the core **client-side** no longer fails its build trying to
  resolve `fs` for the browser (the code path never runs in a browser; same class of bug as the
  1.0.0 → 1.0.1 fix). Found by ArchCanvas's first in-browser use of the core.

## [1.12.0] - 2026-07-06

AI-first release (Mermaid-inspired): make ArchLang maximally discoverable, self-describing and
distributable for AI agents. Default SVG output stays byte-identical throughout; every new output
behavior is opt-in (ADR 0007 discipline).

### Added — agent context & diagnostics

- **`llms-full.txt`** (generated, drift-tested via `npm run gen:llms` / `scripts/gen-llms-full.ts`):
  the full language spec, the `SKILL.md` agent workflow, a manifest-derived CLI reference and the
  complete diagnostic catalog bundled into one system-prompt-ready document (~40 KB). Ships in the
  npm package; the docs site now serves **`/llms.txt`** and **`/llms-full.txt`** at its root
  (copied into `docs-site/public/` by `sync-docs.mjs`, per llmstxt.org convention).
- **`arch context`**: prints the bundle — one command gives a cold-start agent everything
  (`arch spec` remains the language-only view).
- **`diagnosticToJson(source, d)` + `DiagnosticJson`** (new `src/diagnostic-json.ts`, exported):
  the CLI's agent-facing diagnostic projection (line/col from byte spans + catalogued `fix`) is now
  public API for SDK/playground/LSP consumers. CLI JSON output is byte-identical.

### Added — always-visible errors & eval spine

- **Opt-in error-card SVG**: `compile(src, { onError: "svg" })` / `--error-svg` on
  `compile`/`preview`/`md` — a plan that fails to compile still renders a deterministic,
  self-describing SVG card (severity, code chip, line:col, message, catalogued fix; new
  `src/backends/error-svg.ts`, exported `renderErrorSvg`). Errors/diagnostics/exit codes are
  unchanged; without the opt-in, a broken plan still produces no bytes. `arch md --error-svg`
  renders failing fenced blocks as error cards instead of skipping them. Also exported:
  `renderPngFromSvg` (raster core extracted from the PNG backend).
- **Authorability eval hardened**: corpus grown 3 → **18 briefs** with hand-verified goldens
  (relational placement, `dims auto`, `against wall`, multi-bath topology, open-plan `opening`,
  accessibility briefs, scripting, an intentional-warning shell, 30–126 m²); offline golden
  regression gate wired into CI (**`npm run eval:ci`**, no API key); default live-eval model id
  updated.

### Added — distribution

- **Docs site**: plain ```` ```arch ```` fences in any docs page now render as live, editable
  `<ArchLive>` widgets (markdown-it fence transform; SSR/no-JS keeps the highlighted block;
  ```` ```arch static ```` opts out). Explicit `<ArchLive>` usage is untouched.
- **GitHub Action** `.github/actions/arch-render` (composite, in-repo): render every fenced
  ` ```arch ` block in a repo's Markdown via `arch md` — inputs `files`/`format`/`out-dir`/
  `error-svg`/`version`, with a self-test workflow. With `error-svg: true` (default) broken blocks
  become error-card images and the job stays green.
- **Playground**: **Copy-for-LLM** button (current source + `describe()` facts + diagnostics with
  fixes + spec pointer as one paste-ready prompt; pure `buildLlmPrompt` helper) and diagnostics
  now show their catalogued fix inline (full cause/example still behind the disclosure).

### Added — accessibility as a language feature

- **`compile(src, { accessible: true })` / `arch compile --accessible`**: the SVG carries
  `<title>` (plan name), `<desc>` (a derived one-sentence caption) and `role="img"` +
  `aria-labelledby`. The caption is also exposed as **`describe().caption`** (same sentence,
  guaranteed identical). Default output byte-identical without the flag.
- **`accTitle` / `accDescr`** plan-level keywords (the release's one language-surface change):
  explicit accessible metadata overriding the derived title/caption. Duplicate → new
  `W_DUP_ACC_METADATA` (last wins); misplaced → new `E_ACC_PLACEMENT`. Grammar/spec/editor
  artifacts regenerated; new `examples/accessible.arch`; `arch fmt` prints and preserves both.
  **VS Code extension repack required** (it bundles the core).

## [1.11.0] - 2026-07-03

### Added

- Annotate mode now stamps `data-arch-id` / `data-arch-kind` on element primitives.
  `data-arch-kind` is stamped for **every element kind except `wall`** — currently `room`,
  `door`, `window`, `opening`, `furniture`, `dim`, and `column` (the non-wall members of
  `ElementKind`; the set is open-ended and grows as kinds are added). Walls are excluded —
  their SVG is unioned geometry stitched across many statements, so per-element attribution
  is ambiguous. Default (non-annotate) output remains byte-identical.
- `diffPlans(sourceA, sourceB, opts?)`: deterministic semantic diff of two plans built on
  `describe()` — room/opening/furniture changes, per-room bbox edge deltas, circulation deltas,
  and human-readable summary sentences.

## [1.10.0] - 2026-07-02

### Added — human circulation: facts, lint, overlay & repair guard (ADR 0008)

Circulation analysis grows from "is every room reachable?" to "how far, how wide, how direct is
the walk?" — strictly as **facts + advisory + explicit transform** (ADR 0005/0006 discipline; no
generative layout). The authoring language is untouched and **default output stays byte-identical**
(pinned by tests).

- **Facts** (`describe().circulation`, new `src/analyze/circulation.ts`): a whole-plan navigation
  grid — walls rasterised, rooms stitched through door/opening portals, obstacles inflated by a
  300 mm body radius — yields per-room `walkDistanceMm`, `bottleneckClearWidthMm` (widest-path
  pinch) and `detourRatio` from the entrance, plus key-pair routes (kitchen↔living/dining,
  bedroom↔bath). `null` when the plan has no entrance. Deterministic BFS; pure; zero-dep.
- **Lint**: `W_PATH_TOO_NARROW` (a walk's unavoidable pinch below `minPathClearWidthMm`, default
  700 mm = a standard door's clear opening; the `accessibility-advisory` profile raises it to
  900 mm) and `W_CIRCUITOUS_PATH` (entrance walk > `maxDetourRatio` × straight-line, default 3.0).
  Appended after all existing rules, so prior lint output order is unchanged; `examples/studio.arch`
  stays lint-clean at defaults.
- **Overlay** (opt-in, ADR 0007 pattern): `compile(src, { overlays: ["circulation"] })` /
  `arch compile --overlay circulation` draws the entrance walks (dashed), key routes, and a
  bottleneck marker + clear-width label per room on the annotations layer — appended after all
  existing nodes, folded into the compile cache key; without the option the SVG is byte-equal to
  the default (tested). The playground gains an off-by-default **Paths** toggle; exports stay
  overlay-free.
- **Repair guard**: `arch repair` now rejects a candidate furniture move that would *newly* pinch
  any entrance walk or key route below `minPathClearWidthMm`, leaving the piece in place and
  reporting it in `unresolved` (report-don't-guess; fixpoint convergence and all pre-existing
  repair outputs verified byte-identical).

### Changed — foundation refactor: perf, architecture & tooling (default output byte-identical)

A ground-up hardening pass. **Every default artifact is byte-identical** — SVG/PNG goldens, scene
snapshots, DXF, the formatter and all `--json` outputs are unchanged (`UPDATE_GOLDENS` was never
used); the public API only grew (`COMPLETION_KINDS`, `EXPORT_FORMATS`, `Scene.chrome`).

- **Perf — wall union rewritten** (`src/geometry/union.ts`): coverage is rasterized once into a flat
  cell grid with packed-integer edge keys instead of per-cell centre-in-rect scans over every
  rectangle. Opening-heavy plans: `toScene` ~19.5 → ~2.6 ms (full compile ~42 → ~24 ms).
  `toScene` also computes `hatchesUsed`/`layoutChrome` once and carries the chrome on the Scene
  (new optional `Scene.chrome`; backends fall back for hand-built Scenes).
- **Perf — `arch validate`/`arch lint` no longer render the SVG they discard**: both use the
  internal resolve pipeline (diagnostics verified byte-identical), so the ship-gate path skips the
  most expensive compile stage entirely.
- **Bench told the truth for the first time**: stage rows had measured memo-cache hits (~0.08 ms)
  and the generated BALANCED plan had 100 furniture parse errors from a stale `id=` slot. Timed
  closures now clear the stage caches, `render` split into `toScene`/`renderSvg`, new `lint`/
  `describe` rows, baseline regenerated (old numbers not comparable).
- **Architecture**: `lint()`'s 290-line body is now one module per rule (`src/lint/rules/*`) over a
  shared precomputed `LintContext`, with the emission order documented as contract; the duplicated
  rect/wall-intrusion/door-landing math lives once in `src/geometry/rect.ts`; the deterministic
  number formatter lives once in `src/num-format.ts` (per-site precisions preserved); the three
  long orchestrators (`parsePlan`, `resolveImpl`, `synthDims`) are decomposed; the legacy
  `render.ts` shim is gone.
- **Drift joints pinned by tests**: `KEYWORDS.element` ↔ `BUILTIN_DEFS` (both directions + order),
  fixture zone classification derived from the catalog (`zones` field; membership pinned to the
  historical lint literals), glyph categories ⊆ catalog, and the VS Code completion-icon map is now
  compile-time exhaustive over the new `COMPLETION_KINDS` core export. Export formats single-source
  from `EXPORT_FORMATS` (deliberately not a public registry seam — documented in AGENTS.md).
- **Tooling**: Biome adopted repo-wide (format + lint, CI-gated); `noUncheckedIndexedAccess`
  enabled and fixed across `src/`; CI matrix gains Node 22 and an explicit `gen:spec` drift step.
- **Playground is TypeScript**: all hand-written modules migrated under `strict` (the generated
  `arch-language.js` stays JS), `main` split into focused modules (~695 → ~290 lines), and the
  share codec / storage / snapshots / completion map gained 22 vitest tests wired into the root
  suite. Suite: 488 → **515 tests**.
- **Docs**: completed build plans archived under `docs/archive/`; AGENTS.md's headline no longer
  embeds a version.

### Added — embeddable playground viewer + live docs examples (sites only; core untouched)

Two ZenUML-inspired distribution/UX wins, both entirely in the deployed sites — **no change to the
published `@chanmeng666/archlang` core** (its `src/`, output, goldens, and 488-test suite are
untouched):

- **Playground — embeddable widget.** A new chrome-less `embed.html` page renders any plan from the
  existing `#z=` share hash, so a floor plan can be dropped into a blog / Confluence / GitHub-Pages
  via a single `<iframe>`. A new **Embed** button generates the iframe + Markdown snippet; the embed
  supports `&editable=1` (live editor), `&theme=`, pan/zoom, and an attribution chip. The share codec
  moved to `playground/src/share.js` (one scheme for both pages); SVG-sizing to `playground/src/viewer.js`.
- **Playground — IDE-parity actions** wiring already-shipped core APIs into the UI: a **Format**
  button (`format()`), a **Repair furniture** panel (`repair()`) that shows the change log with an
  **Apply fixes** action (opt-in, reviewable — ADR 0006 preserved), and **clickable diagnostics** that
  jump the caret to the source span and reveal the error-catalog cause/fix/example (`ERROR_CATALOG`).
- **Docs — live, editable examples.** A new `<ArchLive>` VitePress component compiles a plan in the
  browser (SSR-safe, so no-JS visitors still get the SVG) with a live editor, a `describe()` facts
  strip, and an **Open in Playground** link. The examples gallery and the guide hero are now live;
  example sources are generated into `examples-data.js` from `examples/*.arch` by `sync-docs.mjs`.

## [1.9.0] - 2026-07-01

### Added — opt-in source annotation (`compile(src, { annotate: true })`)

An additive, opt-in compile option that stamps `data-span="start:end"` (the source byte range) on
each drawn SVG primitive that carries a span, so a tool can map a clicked element back to the source
that produced it. **Default output is byte-identical** — with the flag off, the Scene IR and the SVG
string are unchanged (existing goldens/snapshots untouched; exported files stay clean). `toScene`
copies the resolved element's span onto its nodes only in this mode; walls are unioned across
statements, so their per-node span is intentionally left unset. The option is folded into the compile
cache key. The core stays zero-dependency and deterministic (the annotated output is itself stable).
See **[ADR 0007](docs/adr/0007-opt-in-source-annotation.md)**. Programmatic only — not a CLI flag.

### Changed — playground: mermaid-live-editor–grade editing + click-to-source

The deployed playground (the Vite app, not the published package) was brought to
mermaid-live-editor parity and given two floor-plan-specific affordances:

- Preview **pan / zoom / fit** with a floating toolbar (zero-dep CSS-transform controller);
- **Editor autocomplete**, reusing the core `completion()` language service;
- **Compressed share links** (`#z=` deflate-raw via native `CompressionStream`; still reads the
  legacy `#src=` form);
- **Autosave + named snapshot history** in `localStorage`;
- **Copy SVG / Copy PNG** to the clipboard, and **draggable resizable panes**;
- An always-visible **facts strip** (`describe()` totals: rooms/doors/windows/area/entrance);
- **Click any element → jump the editor caret to its source** (via the new `annotate` `data-span`);
- **Hover a room → area/size tooltip** (geometric hit-test against `describe()` bboxes).

Every export/copy strips the `data-span` annotations, so downloaded SVG/PNG/PDF stay clean.

## [1.8.0] - 2026-07-01

### Added — agent CLI ergonomics (mermaid-cli-inspired): preview · batch · md · manifest

Four additive commands close the gaps between the `arch` CLI and a frictionless agent workflow,
without touching the zero-runtime-dependency, deterministic core:

- **`arch preview <plan> -o out.png`** — render a PNG an agent can *look at*, PNG-first at `scale 2`.
  Zero-install where the optional `@resvg/resvg-js` binary is present (a normal `npm i`/`npx`
  installs it); when it is genuinely absent the failure is the catalogued, self-correcting
  **`E_PNG_DEPENDENCY`** (with a `fix`) instead of an opaque thrown error, and `--install` fetches
  the dep (detecting npm/pnpm/yarn) and retries. The auto-install is the one opt-in, networked CLI
  action — confined to the CLI seam, never the core.
- **`arch batch <a.arch> <b.arch> …`** — render many files concurrently (`-j` jobs, default CPU
  count; `-o <dir>`), with a stable `{ ok, results: [...] }` JSON shape for exploring design variants.
- **`arch md <doc.md> -o out.md`** — render every ` ```arch ` block in a Markdown file and rewrite
  each to an image link (mermaid-cli's markdown mode). Pure `extractArchBlocks`/`rewriteMarkdown`
  helpers back it.
- **`arch manifest --json`** (alias `capabilities`) — the whole CLI API as one structured document
  (commands, flags, formats + their optional deps, elements, keywords, lint profiles, fixture
  categories, error codes) so an agent discovers the surface without parsing prose. A drift test
  keeps it in lockstep with the command dispatch and the fixture glyphs.

`spec.llm.md` (`arch spec`), `SKILL.md`, and the README agent section document the new commands;
`--install` is opt-in and the core stays zero-dependency.

## [1.7.1] - 2026-06-30

### Added — agent guidance: repair topology (doors/windows) from the access graph

`SKILL.md` (and a pointer in the generated `spec.llm.md` / `arch spec`) now documents a concrete,
verified procedure for the agent layer to make every room reachable and every bedroom lit by **adding
doors/windows** — the design choice the core deliberately won't make (ADR 0005). It drives off
`describe --json` (access graph, room bboxes/adjacency, building extent), with exact on-centerline
coordinate arithmetic, a priority that gives a cut-off living space its own exterior entrance rather
than routing circulation through a bedroom, and a re-`repair` → `validate --strict` loop. Verified
end-to-end on two ArchCanvas plans (broken AI plan → `repair` + this procedure → fully clean). No core
code change.

## [1.7.0] - 2026-06-30

### Changed — `arch repair` also clears door-swing arcs

`arch repair` now fixes six furniture-placement faults (was five): a piece sitting in a
door's **swing arc** (`W_SWING_OBSTRUCTED`) is moved out of the quarter-disc the leaf
sweeps. Because the swing is a 90° sector (not a box), the minimal clearing shift along
each axis is found by grid-stepping against the *same* predicate the lint uses
(`sectorIntersectsRect`), so repair clears exactly what the warning flags — preferring a
shift that doesn't drive the piece into a wall, reporting an exact tie. Priority is now
wall → wrong-room → overlap → doorway → **swing** → floating. On the three motivating
ArchCanvas plans, repair now drives every furniture-placement *and* swing warning to zero.

## [1.6.0] - 2026-06-30

### Changed — `arch repair` also separates overlaps and relocates wrong-room fixtures

`arch repair` now fixes five furniture-placement faults (was three), via a global
fixpoint that iterates every piece to a stable arrangement:

- **Separates overlapping pieces** (`W_FURNITURE_OVERLAP`) — the later piece in source
  order yields, pushed along the axis of least overlap (a deterministic mover order, so
  a pair never chases itself).
- **Relocates a fixture to its declared room** (`W_FIXTURE_WRONG_ROOM`) — a piece placed
  `in <room>` but drawn outside it is moved back inside (fully inside when it fits).

These compose with the existing wall / doorway / floating fixes (priority: wall →
wrong-room → overlap → doorway → floating), so e.g. a wrongly-placed fixture is moved
into its room *and then* snapped to that room's wall in one repair. Still deterministic,
closed-form, and report-don't-guess (cycling / ambiguous / too-far pieces go to
`unresolved`).

## [1.5.0] - 2026-06-30

### Changed — `arch repair` now fixes all three furniture-placement faults

`arch repair` previously only pushed furniture out of walls. It now iterates each piece
to a stable position across three closed-form fixes (priority wall → doorway → floating):

- **Clears door landings** — a piece in a door's clear approach is pushed out, preferring
  an exit that doesn't drive it into a wall (so a fixture by a doorway moves into the room,
  not into the wall behind it).
- **Snaps floating fixtures** — a wall-requiring fixture floating mid-room is snapped onto
  its nearest wall (within a sane distance; farther pieces are reported, not dragged).
- **Convergence + honest reporting** — a piece that would cycle, sits with no majority
  side, or floats too far is left at its best position and reported in `unresolved`.

On the three motivating ArchCanvas plans, `arch repair` now drives every furniture
placement warning (`W_FURNITURE_WALL_COLLISION` / `W_DOORWAY_BLOCKED` /
`W_FIXTURE_FLOATING`) to **zero**, and is idempotent.

`RepairChange.kind` is now `"moved"` (a single move may combine fixes); the per-piece
`reason` string summarises every fix applied.

## [1.4.0] - 2026-06-30

### Added — physical-correctness & circulation (Claude × Codex adversarial pass)

A second Claude Code × Codex review (prompted by AI-generated plans that rendered with furniture
through walls, fixtures piled in doorways, and rooms with no door) hardened the renderer and the
soundness layer, **without** turning `compile()` into an arranger. See the new
[ADR 0006](docs/adr/0006-solver-as-explicit-transform.md): a solver may exist only as an explicit
source-to-source transform, never as invisible render behavior.

- **Render fidelity:** `dims auto walls` annotates each distinct wall thickness once (deduped); the
  new mode is also included in `dims auto all`. Per-room dimensions (`dims auto rooms`) now sit in the
  page margin on the side each room faces, instead of overlapping the room label/area inside the room.
- **New lint rules (advisory, deterministic facts — ADR 0005-compliant):**
  `W_FURNITURE_WALL_COLLISION` (a piece drawn through a wall solid, via AABB intrusion over
  `segmentRectangle`, opening-aware), `W_DOORWAY_BLOCKED` (furniture in a door's clear landing — the
  walk-through path, distinct from the swing arc), and `W_ROOM_NO_CLEAR_PATH` (a grid flood-fill in
  `analyze/occupancy.ts` finds a room whose doorways can't reach a usable patch of floor). New ruleset
  knobs `doorwayLandingMm` and `minClearAreaM2`; the accessibility profile tightens the landing depth.
- **Strict gating:** `arch validate --strict` (alias `--fail-on-warning`) makes advisory warnings
  fail too (exit `2`) — the gate a generation pipeline runs so it can't ship a plan lint flagged. The
  agent contract (`SKILL.md`, `spec.llm.md`) now mandates this gate and an explicit furniture-placement
  discipline (back fixtures to walls with `against wall`, keep every room reachable, keep doorways
  clear).
- **Catalogued footprints:** a known fixture placed `against wall` may omit `size` and take its
  conventional footprint from `fixtures-catalog.ts` (closed-form, never a guess).
- **`arch repair`:** a new opt-in, source-to-source corrector. It pushes furniture out of walls and
  emits **new `.arch` source plus a change log** (never an invisible edit); ambiguous, scripted, or
  `against wall` pieces are reported, not guessed. Exported as `repair()` from the public API.
- **eval:** the offline harness now fails any golden that has a physical-correctness violation (the
  three new codes), guarding authorability regressions.

### Fixed

- The formatter (`arch fmt`) silently dropped the `dims auto` directive; it is now preserved.

## [1.3.2] - 2026-06-28

### Changed — docs site & playground brought up to v1.3 (no compiler changes)

A documentation/UX patch: the compiled core (`dist/`) is **byte-identical** to 1.3.0/1.3.1 — only the
two visitor-facing surfaces changed. They had fallen a release behind the language and didn't show
the v1.3 features (`opening`, room `uses`, wall-anchored furniture, the access graph, lint profiles).

**Docs site (`docs/`, `docs-site/`):**

- **`docs/language-reference.md` rewritten to v1.3** (synced verbatim to the site's `/reference`):
  documents the cased **`opening`** element, room **`uses`** tags, the v1.3 furniture grammar
  (`against wall [segment|offset|side]`, `rotate`, `in <room>`), lint **profiles**, and an Analysis
  pointer.
- **Two new pages**: `docs/furniture.md` (absolute vs wall-anchored placement, the fixture-symbol
  catalogue, the importable fixture library, fixture lint rules) and `docs/analysis.md`
  (`describe` schema, the modelled **access graph**, the lint rule families + profiles, the ADR-0005
  "facts not an architect" framing). The JSON in both is pasted **verbatim from real
  `arch describe` / `arch lint` output**.
- **Wiring**: `sync-docs.mjs` copies the two pages; the VitePress sidebar/nav add them and surface
  the previously-missing **ADR 0005**. The home/guide/agents/examples pages were refreshed (and the
  agents page's stale `describe` example — wrong areas/adjacencies/room count — corrected).

**Playground (`playground/`):**

- **All canonical examples** in the picker as a learning progression (Single room → Studio →
  Two-bed → Relational → Themed → Parametric), imported via Vite `?raw` so they can't drift.
- **Theme switcher** (re-render in blueprint/dark/mono/presentation via `CompileOptions.theme`),
  **lint-profile toggle** (`residential-basic` ↔ `accessibility-advisory`), an **access-graph
  visual** in the Describe tab (rooms bucketed by depth-from-entrance with clear-width + reachability,
  raw JSON kept in a `<details>`), and a backend-free **shareable permalink** (`#src=` base64url) with
  a Copy-link button. No new dependencies.

439 tests pass; typecheck, `docs:build`, and `playground:build` all clean; no codegen drift. Verified
in-browser: every example renders, all four playground controls work, and the permalink round-trips.

## [1.3.1] - 2026-06-28

### Fixed — bundled examples & agent spec (no compiler changes)

A content/documentation patch: the compiled core (`dist/`) is **byte-identical** to 1.3.0 — only the
shipped example sources and the generated agent spec changed. The flagship examples are embedded
verbatim in `spec.llm.md` (what an agent ingests via `arch spec`) and consumed by the playground and
docs gallery, and they taught a few unprofessional patterns. Fixed at the source:

- **`examples/studio.arch`** — the bath door's inside entry path was blocked by the shower
  (re-laid the fixtures: shower to the far corner, basin/WC against the walls, so the entry stays
  clear); replaced the redundant living↔hall swing door with a leaf-less **`opening`** (circulation
  stays sound — the bath is reached via the hall, never the bedroom); and referenced the perimeter
  dimensions to the building's **outer faces** so the extension lines start at the wall and read
  outward instead of denting back into it (spans unchanged: 4000 · 3000 · 7000 · 6000).
- **`examples/parametric.arch`** — the overall "units" dimension ran left-to-right and landed
  *inside* the building; reversed it and referenced the outer face so it sits above the row.
- **`spec.llm.md`** regenerated from the corrected examples; SVG/scene snapshots and visual goldens
  updated.
- **Playground** now imports the canonical `examples/*.arch` via Vite `?raw` instead of a
  hand-copied duplicate, so the live demo can no longer drift from the shipped source.

439 tests pass; `arch lint examples/studio.arch` is clean; no codegen drift.

## [1.3.0] - 2026-06-28

### Added — architectural soundness, circulation facts & professional placement

A Claude × Codex adversarial design pass. The compiler stays a faithful, deterministic renderer; the
new "design intelligence" ships as **facts** (`describe`) and **advisory `lint`** — never as an
auto-arranger (codified in `docs/adr/0005-no-invisible-architect.md`).

- **Room `uses` tags** — `room … uses living|kitchen|bedroom|bath|wc|hall|…` makes room
  classification authored intent instead of a label-regex guess. A central `roomUses()` classifier
  (`src/analyze.ts`) wins over the regex; untagged plans behave identically. Surfaced as
  `describe().rooms[].uses`.
- **Modeled door/opening access graph** (`buildDoorAccessGraph`) — entrances, per-room
  reachability + depth from a synthetic exterior node, and a widest-path clear-width bottleneck
  (nominal vs estimated clear width). Surfaced append-only as `describe().access`.
- **Cased `opening` element** — `opening at (x,y) width N [wall …]`, a leaf-less gap that voids the
  wall and connects two spaces, so open-plan layouts read as connected in the access graph.
- **`furniture rotate 0|90|180|270`** — quarter-turn the drawn symbol (exact integer rotation,
  byte-stable), and **`furniture … against wall <id> [segment <n>] [offset <d>] [side left|right]
  size <along>×<depth>`** — closed-form wall-anchored placement that derives position + rotation so
  the symbol's back sits flush; `side` is inferred from `in <room>` when omitted.
- **Furniture ownership** — `furniture … in <roomId>` declares the owning room.
- **New lint rules**: `W_ROOM_UNREACHABLE`, `W_FURNITURE_OVERLAP`, `W_FIXTURE_FLOATING`,
  `W_FIXTURE_WRONG_ROOM`, `W_FURN_CLEARANCE` (a fixture's use-space blocked by free-standing
  furniture). New errors `E_OPENING_WIDTH`, `E_FURN_ROOM`, `E_FURN_ROTATE`, `E_FURN_AGAINST`.
- **Advisory lint profiles** — `arch lint --profile residential-basic|accessibility-advisory`.
  Honestly named (never `ada`/`iso`): an advisory check, not a compliance guarantee.

### Fixed

- **Door swing arcs were concave.** The SVG sweep flag in `doorSwing` was inverted, selecting the
  wrong candidate circle; arcs are now convex quarter-discs centred on the hinge (SVG + PDF; DXF was
  already correct).
- **Overall/right-edge dimensions were drawn into the building.** Corrected the `synthDims` endpoint
  order and the studio example so a positive `offset` always lands outside the footprint.
- **The title block was crossed by the bottom dimension.** A new shared `src/chrome-layout.ts` stacks
  the scale bar + title block below the dimension band and grows per-side page margins; the SVG and
  PDF backends now build chrome from the one source.

### Changed

- `examples/studio.arch` now demonstrates `uses` tags and stays lint-clean. Snapshots, visual
  goldens, the editor grammars, the embedded spec, and `docs/error-codes.md` were regenerated.
- `WallSegment` carries `wallId` + `index`, so every opening host knows which wall (`AccessEdge.hostWallId`).

## [1.2.0] - 2026-06-27

### Added — architectural soundness, fixtures, auto-dimensioning

The mechanical compiler was sound but blind to tacit architectural knowledge: the canonical studio
passed `arch lint` despite a bathroom open to the living room and reachable only through the bedroom.
This release makes wrong plans hard to ship and easy to detect, and makes wet rooms read
professionally. Existing rendered output is unchanged except where a fixture symbol now draws.

- **Four architectural lint rules** (`src/lint.ts`), tunable via the existing `LintRuleset`:
  `W_BATH_VIA_BEDROOM` (a bath reachable from the entrance only by passing through a bedroom —
  door-graph BFS), `W_ROOM_NOT_ENCLOSED` (a wet room with an unwalled perimeter run),
  `W_SWING_OBSTRUCTED` (a door leaf sweeping onto furniture or another door's swing), and
  `W_ROOM_NO_FIXTURE` (a bath/kitchen with no fixtures). Documented in the catalog (`arch explain`).
- **Drawn fixture symbols** (`src/elements/fixtures-glyphs.ts`). `furniture wc|basin|shower|bathtub|
  kitchen_sink|counter|fridge|stove …` draws a real plan symbol instead of an empty labelled box,
  with a safe fallback to the rectangle for any other kind. Standard fixtures also ship as a
  component library (`examples/lib/fixtures.arch`).
- **`dims auto [overall|rooms|all]`** — synthesize dimension strings without hand-placing each `dim`.
  Presentation-only (lowered in `scene-build.ts`), so `describe`/`lint` and the resolve cache are
  unaffected.
- Shared geometry — the door-swing quarter-disc, the room-connectivity graph, and perimeter
  enclosure — is factored into `src/geometry.ts` / `src/analyze.ts` and reused by both the renderer
  and the linter (no duplicated geometry).

### Changed

- **`examples/studio.arch`** rewritten to be architecturally sound: an enclosed bath off a central
  hall (no longer reached through the bedroom), a fitted kitchen and bath, non-colliding door swings,
  and dimension strings. It now lints clean. Snapshots, the visual golden, and the embedded spec were
  regenerated; the editor grammars gained the `dims`/`auto` keywords.

## [1.1.0] - 2026-06-27

### Added — AI-agent-native interface (CLI-first)

ArchLang's interface for AI agents is its **CLI** — token-cheap, harness-agnostic, and
self-correcting — not an MCP server (a CLI costs nothing in context until called, where an MCP
schema sits in the window permanently). All additions are pure and keep existing rendered output
byte-identical.

- **`describe(source)` → semantic JSON** (`src/describe.ts`). A text-only verification channel:
  rooms (areas, bounding boxes, edge-touch adjacency), doors (what spaces they connect), windows
  (the room they serve), and totals. Exported from the public surface and surfaced as
  `arch describe --json`.
- **`lint(source)` → architectural soundness** (`src/lint.ts`). Habitability rules as `W_*`
  diagnostics: `W_ROOM_TOO_SMALL`, `W_ROOM_DISCONNECTED`, `W_BEDROOM_NO_WINDOW`, `W_DOOR_CLEARANCE`,
  `W_NO_ENTRANCE`. Configurable ruleset; surfaced as `arch lint --json`. Codes documented in the
  catalog (`arch explain`).
- **Agent-native CLI** (`src/cli.ts`). Every command takes `--json` (result on stdout, messages on
  stderr) with deterministic exit codes (`0` ok · `2` user-source error · `1` IO · `3` usage); each
  JSON diagnostic carries the catalog `fix`. Source reads from stdin (`-`); artifacts write to
  stdout (`-o -`). New verbs: `validate`, `describe`, `lint`, `spec`, `new`/`init`.
- **`arch spec` / `spec.llm.md`** — the whole language in one page (~2k tokens), generated from
  `src/grammar/tokens.ts` + `examples/` by `npm run gen:spec` (drift-guarded in CI).
- **`SKILL.md`** — a filesystem agent Skill that teaches the `spec → write → compile/describe/lint`
  loop. `llms.txt`, `AGENTS.md`, and the README now document the zero-install CLI loop
  (`npx @chanmeng666/archlang …`).
- **NL→ArchLang eval harness** (`eval/`). Scores natural-language prompts against semantic
  expectations; offline mode (`npm run eval`) is a CI authorability-regression guard, live mode
  (`--live`, needs `ANTHROPIC_API_KEY`) produces the headline number.
- Shared pure analysis layer (`src/analyze.ts`) backs `describe` and `lint` (resolve pipeline +
  rectilinear geometry, no duplication).

## [1.0.1] - 2026-06-26

### Fixed

- **Bundler builds in downstream consumers (webpack / Next.js).** The lazy
  `import()`s of the optional native/wasm dependencies (`@resvg/resvg-js`,
  `pdfkit`, `clipper2-wasm`) are now annotated with `/* webpackIgnore: true */`
  and `/* @vite-ignore */`, so a consumer's bundler no longer follows them into a
  native `.node` binary at build time (which failed with *"Module parse failed:
  Unexpected character"*). These dependencies are still loaded lazily at runtime
  under Node when the relevant export (`renderPng`/`toPdf`/angled-wall geometry)
  is used; nothing changes for the zero-dependency SVG/DXF path.

## [1.0.0] - 2026-06-26

### Added — Polish, ecosystem & launch (v1.0)

The 1.0 release rounds out the language and ships the public surface that makes
ArchLang adoptable: relational placement, a PNG backend, a visual-regression
safety net, a multi-format playground, a docs site, and a workspaces monorepo.
The core stays pure, deterministic, and zero-runtime-dependency, and **every
existing rendered output (the absolute/manual coordinate path) is byte-identical**
to v0.11.

- **Relational placement (`right-of` / `left-of` / `below` / `above`).** A room
  can be positioned relative to another with an optional `align` (`top|middle|
  bottom` or `left|center|right`) and `gap`, instead of absolute `at (x,y)`.
  Positions resolve to absolute coordinates by **pure arithmetic in dependency
  order** (a topological pass in `src/layout.ts`) — deterministic sugar, not an
  optimizer. Reference cycles raise `E_LAYOUT_CYCLE`; unknown references raise
  `E_LAYOUT_REF`. The absolute path is unchanged and remains the default. The
  lexer learns `right-of`/`left-of` as compound keywords; the formatter, error
  catalog, and editor grammars are updated; new `examples/relational.arch`.
- **PNG export backend.** `renderPng(scene)` (exported) and `arch compile -f png`
  rasterize the Scene's SVG with the **optional, lazily-loaded** `@resvg/resvg-js`
  and a **bundled font** (system fonts disabled), so output is deterministic and
  byte-identical across machines. The dependency is absent from the default
  bundle (`optionalDependencies`, external to the build, font read lazily).
- **Visual-regression suite.** Golden PNGs are pixel-diffed with `pixelmatch`
  (strict threshold) so geometry changes are caught visually; refresh with
  `UPDATE_GOLDENS=1`. Skips when the optional raster dep is absent.
- **Playground multi-format download.** The Vite + CodeMirror playground now
  downloads **SVG, PNG, DXF, and PDF** (PNG/PDF via canvas + lazily-loaded jsPDF,
  bounded so large plans don't overflow the canvas limit).
- **Documentation site.** A VitePress site (`docs-site/`) with a guide, the
  language reference, the error catalog, a relational-placement page, an examples
  gallery, and the ADRs — all generated from the canonical repo sources so it
  cannot drift.
- **Workspaces monorepo.** The core stays the published root package; `editors/
  vscode`, `playground`, and `docs-site` are npm-workspace members sharing one
  root lockfile, so a single `npm install` bootstraps everything.
- **Architecture Decision Records** (`docs/adr/`): hand-written parser vs Lezer;
  optional-dependency geometry; expand-time scripting; relational placement is
  not an optimizer.
- **Benchmarks in CI.** `bench/run.ts --json` + `bench/compare.mjs` post an
  informational per-stage regression comment on PRs (never gates the build).

### Changed

- `CompileResult` is unchanged in shape (append-only); the PNG output is produced
  on demand from `scene`, not added as a field.
- `docs/language-reference.md` folded forward to v1.0 (relational placement, the
  four export formats); `AGENTS.md` and `README.md` refreshed to the current
  Scene-IR / registry / World architecture and the v1.0 surface.
- Repo-wide LF line endings enforced via `.gitattributes` (determinism hygiene).

## [0.11.0] - 2026-06-26

### Added — IDE-grade tooling & DX

The compiler grows a proper toolchain: a comment-preserving formatter, a full
language server, one grammar source of truth, and a documented error catalog.
The parser becomes lossless and never throws. All of this is tooling/internal —
the core stays pure, deterministic, and zero-runtime-dependency, and **every
existing rendered output (SVG/DXF/PDF) is byte-identical**.

- **Lossless, error-recovering parse tree.** The lexer captures comments as
  trivia (`LexResult.comments`); the AST gains an `ErrorNode` statement variant,
  `PlanNode.comments`, and a `bodyStart` offset. The parser never throws on user
  source: a malformed header recovers (so `CompileResult.ast` is present even on
  partial input), and a broken line emits an `Error` node + diagnostic and keeps
  the rest of the tree instead of dropping it (progress-aware `synchronize`; the
  expression parser refuses to swallow a new-line statement keyword). New
  read-only AST cursor (`src/cursor.ts`).
- **`arch fmt` formatter.** A ~150-line zero-dep Wadler/Prettier `Doc` IR
  (`src/doc.ts`) + `format(source)` (`src/format.ts`, exported): deterministic,
  idempotent, comment-preserving, and semantics-preserving (`compile(x) ===
  compile(format(x))`). Precedence-correct expressions, `WxH` vs `<expr> x
  <expr>` sizing, and long wall point-lists that wrap one-per-line. CLI: `arch
  fmt <in.arch> [--write]`. Returns source unchanged on parse error.
- **Full LSP.** Promoted from diagnostics-only to hover, completion,
  go-to-definition, scope-aware rename, and signature help — a pure, isomorphic,
  unit-tested core (`src/lsp.ts`, exported) driven by an append-only `params`
  schema on `ElementDef` (one source for the LSP and the docs). The VS Code
  server advertises and delegates to it.
- **One grammar source of truth.** `src/grammar/tokens.ts` is the single source
  for keyword categories, operators, and statement-start keywords; the parser
  derives its statement set from it, and `scripts/gen-grammars.ts`
  (`npm run gen:grammars`) generates the TextMate grammar and the playground
  StreamLanguage. A drift test + CI step keep them in sync.
- **Error-code catalog + richer diagnostics.** `src/error-catalog.ts` documents
  every `E_*`/`W_*` code (cause/fix/example); `arch explain <CODE>` prints an
  entry; `scripts/gen-error-codes.ts` (`npm run gen:errors`) generates
  `docs/error-codes.md` (drift-checked). `Diagnostic` gains `relatedSpans`, and a
  door/window off every wall now points at the nearest wall.

## [0.10.0] - 2026-06-26

### Added — extensible platform

ArchLang becomes a platform: third-party elements, a clean environment seam, an
import system for `.arch` libraries, a richer theming cascade, and config
sanitization with per-stage memoization. All additive and infrastructural — the
core stays pure, deterministic, and zero-runtime-dependency, and **every existing
rendered output is byte-identical**.

- **Open, per-call plugin registry.** `compile(src, { plugins })` merges
  third-party `ElementDef`s into a registry built fresh **per call** — no global
  mutation, so the compile cache stays correct. A new element type now compiles
  with zero core edits. `register{Element,Theme,Hatch,Backend}` validate/construct
  extensions; `createRegistry`/`BUILTIN_REGISTRY` are exported. Plugin, theme,
  backend, hatch, and World **identity is folded into the compile cache key** (via
  stable process-local id tokens), so distinct extension sets never bleed across
  compiles. `CompileOptions` gains `plugins`, `backend`, `hatches`, `themes`.
- **`World` seam.** New `World { read(path): string | null; now?(): Date }` is the
  compiler's single, injectable window onto its environment, keeping `compile()`
  pure/synchronous/isomorphic. `NULL_WORLD` (default) and `makeVirtualWorld(files)`
  ship for browser/test use; the CLI builds a real-fs World. `now` makes
  time-dependent output injectable (never a hidden `Date.now()`). An import-free
  plan compiles byte-identically with or without a World.
- **Import system.** `import "<spec>": a, b as c` (named items, `as`, `*`) brings a
  module's components into a plan. A new `link` phase — the compiler's only I/O,
  behind `World.read` — resolves specs (relative `.arch` paths and namespaced
  `@local/name:1.0.0`), parses each module, and merges components. Cyclic imports
  yield `E_IMPORT_CYCLE` (no hang); missing/unexported/conflicting/bad-spec each get
  a diagnostic. Seeded standard libraries under `examples/lib/` (`furniture.arch`,
  `doors.arch`) + an `examples/imports.arch` demo. Works in Node and the browser.
- **Theming cascade.** Built-in named themes (`THEMES`: `blueprint`, `mono`, `dark`,
  `presentation`) via `theme <name> { … }` (named base + overrides; one-liner
  `theme <name>` works too). Per-element `style <kind> { fill … }` overrides resolve
  element → theme → default. Opt-in `theme from "#color"` derives a finished poché
  from one wall colour (deterministic, zero-dep HSL). `registerTheme` adds named
  themes per call. Theme stays **out of the IR** (re-theming never re-resolves);
  cascade order is default → named base → `theme{}` → `theme from` → per-element
  `style` → `CompileOptions.theme` (always wins). Opt-in derivation keeps all golden
  snapshots byte-identical.
- **Config sanitization.** `sanitizeConfig()` denylist for **untrusted** `.arch`
  config: drops prototype-polluting keys (`__proto__`/`constructor`/`prototype`) and
  blanks string values carrying markup (`<`/`>`) or a `data:` URL. Applied to source
  theme/style values; trusted `CompileOptions` skip it. Theme/style key resolution
  hardened to own-property checks.
- **Per-stage memoization.** Content-hash/identity caches for `lex → tokens`,
  `parse → ast`, and `resolve → ir` (FNV-1a; registry/World identity in the keys),
  bounded and cleared by `clearCache()`. ~22× faster re-render on reparse (e.g.
  re-theming or resizing the same source). Stages are pure, so cached objects are
  shared transparently — determinism intact.

## [0.9.0] - 2026-06-26

### Added — professional CAD fidelity

Output that reads as a real drawing: line-weight hierarchy and line types, CAD
layers, openings that truly cut walls, clean angled joinery, data-driven hatches,
self-consistent dimensions, and sub-linear geometry. Everything stays pure and
deterministic; the core remains zero-runtime-dependency.

- **Style metadata on the Scene.** `SceneNode` gains optional `lineWeight`
  (`heavy|medium|thin|extraThin`), `lineType` (`continuous|dashed|center|hidden`),
  and `layerName`. SVG maps weight → `stroke-width` and type → `stroke-dasharray`;
  DXF emits an `LTYPE` table (before `LAYER`) with group codes `6`/`8`. Additive —
  nodes that set none render as before.
- **AIA CAD layers.** Element kinds map to standard layer names (`A-WALL`,
  `A-FLOR`, `A-DOOR`, `A-GLAZ`, `A-FURN`, `A-COLS`, `A-ANNO-TEXT`, `A-ANNO-DIMS`).
  SVG wraps each layer in an Inkscape `<g>`; DXF declares the layers with colours.
- **Openings void walls (IFC-style).** A hosted door/window registers an opening
  on its wall; the wall solid is the boolean difference of its offset segments and
  the opening rectangles, so an opening genuinely cuts the wall. Orthogonal case is
  fully zero-dependency.
- **Optional angled-wall geometry engine.** A new `GeometryBackend` seam unions
  angled (non-axis-aligned) walls into one seamless outline. The optional
  `clipper2-wasm` adapter (declared in `optionalDependencies`, lazily `import()`ed
  only for angled geometry) is registered by the CLI when present; otherwise angled
  walls fall back to per-segment rendering. The default build pulls no new
  dependency, and **orthogonal output is byte-identical with or without** the engine.
- **Data-driven hatches.** Wall poché is now a backend-neutral `hatch` Scene
  primitive. SVG emits a tiled `<pattern>` and DXF a real `HATCH` entity. Tune with
  `material <name> [scale <n>] [angle <deg>]`.
- **Computed dimensions.** A `dim` with no explicit `text` shows its measured
  length `|to−from|`, formatted via a shared formatter so SVG and DXF agree.
- **Spatial grid index.** Host lookup and room-overlap detection are backed by a
  uniform-grid index (~O(n) for distributed plans), provably byte-identical to the
  former O(n²) scans (fast-check equivalence tests).

### Changed

- **Rendered output intentionally changed** (per-layer `<g>` grouping, line
  weights/types, walls cut by openings, hatch fills). SVG goldens for the orthogonal
  examples remain byte-identical; the Scene-IR golden was updated deliberately.
- **DXF version bumped `AC1009` → `AC1015`** (AutoCAD 2000) so the new `HATCH`
  entity is supported; `LINE`/`ARC`/`TEXT` entities stay R12-style.

## [0.8.0] - 2026-06-25

### Added — a full (pure, expand-time) scripting language

The expression calculator (`Value === number`) is promoted to a small scripting
language. Everything stays **expand-time and deterministic**: loops,
conditionals, and function calls are evaluated while the drawing is built — no
runtime, no I/O, no clock — so the same source still produces byte-identical
output. Numbers remain unitless millimetres.

- **Generalized values.** `Value` is now `number | boolean | string | array |
  function` (`src/expr.ts`). Using a non-number where a number is required is a
  typed diagnostic (`E_TYPE`) with a safe default — never a throw.
- **Richer expressions.** Comparisons (`< > <= >= == !=`), logical operators
  (`&& ||`, short-circuiting), `!`, array literals `[a, b]`, half-open ranges
  `a..b`, indexing `arr[i]` (bounds-checked), function calls, and `if … else`
  **as an expression**.
- **Control flow** that expands into the element stream: `for x in <array|range>
  { … }`, `if <cond> { … } else { … }`, and bounded `while` (10k-iteration cap).
  `name = <expr>` reassigns an existing binding (so `while` loops can progress).
- **Value-functions / closures.** `let area(w, h) = w * h` defines a pure
  closure (recursion bounded; arity checked). Distinct from `component`, which
  emits elements.
- **Built-in functions** (a frozen, pure set): `min, max, abs, sqrt, floor,
  ceil, round, len, str`. Shadowable by a user `let`.
- **Scoped `set` rules.** `set door(swing: out)` overrides defaults for
  subsequent doors in scope; an explicit attribute still wins.
- **String interpolation.** `label "Studio {i}"` interpolates expressions into
  labels/dimension text; interpolated content is escaped at the serialization
  boundary (XSS-safe).
- **Lexical scope chain** with shadowing; `ResolveCtx` gains `evalStr`, and
  `ParseCtx` gains `parseStringExpr`.

### Changed
- `examples/parametric.arch` is rewritten to showcase the new language (a
  `for`-loop row, a value-function, an array, a scoped `set`, an `if`, and
  interpolated labels). Its golden snapshot updates accordingly.
- Existing non-scripting examples (`studio`, `two-bed`, `themed`) render
  **byte-identically** — the value generalization changes nothing for plans that
  use no new constructs.
- `docs/language-reference.md` documents values, operators, arrays/ranges,
  conditional expressions, interpolation, reassignment, functions, control flow,
  built-ins, and `set` rules.

## [0.7.0] - 2026-06-25

### Added
- **Backend-neutral Scene IR.** A new positioned-primitive drawing IR
  (`src/scene.ts`: `Scene`, `SceneNode`, `ScenePrim`, `Paint`) sits between
  `resolve` and the backends, so geometry is defined **exactly once** and every
  backend is a thin, pure serializer. Inspired by Typst's `Frame` and D2's
  `d2target`.
  - `toScene(ir, opts)` (`src/scene-build.ts`) lowers the resolved IR to a Scene
    (elements emit primitives; orthogonal walls union into clean multi-loop
    regions). Exported, plus the Scene types.
  - `compile().scene` exposes the Scene (append-only `CompileResult` field) so
    consumers can target alternate backends without re-resolving.
- **Vector PDF.** `toPdf(scene)` now emits **true vector** PDF via `pdfkit`
  (strokes are real paths, text is selectable) instead of rasterizing the SVG.

### Changed
- **SVG rendering is now a pure serializer** of the Scene (`src/backends/svg.ts`);
  `render(ir)` is a thin composition. Output is **byte-identical** to v0.6 (golden
  snapshots unchanged).
- **DXF backend (`toDxf`) is now a pure Scene serializer** and no longer
  re-derives door arcs / window panes / dimension geometry (the duplicated
  `emitDoor`/`emitWindow`/`emitDim` are deleted). DXF output is correspondingly
  richer (full dimension geometry + computed room areas).
- **API:** `toDxf` and `toPdf` now take a `Scene` (was the IR / an SVG string);
  build one with `toScene(ir)` or read `compile().scene`.

### Removed
- The `svg-to-pdfkit` optional dependency (the PDF backend no longer round-trips
  through SVG). `pdfkit` remains the only optional, lazy-loaded dependency; the
  default SVG/DXF path stays zero-dependency.

## [0.6.0] - 2026-06-25

### Added
- **Export backends.** `arch compile … --format svg|dxf|pdf` (default `svg`), plus
  programmatic `toDxf(ir)` / `toPdf(svg)`:
  - **DXF** — a pure, synchronous, **zero-dependency** ASCII DXF (R12) writer from
    the resolved IR (wall faces, room/furniture/column rectangles, door swing
    arcs, window glazing, dimension lines + labels; Y-flipped for CAD).
    Deterministic.
  - **PDF** — `pdfkit` + `svg-to-pdfkit` lazy-loaded under `optionalDependencies`,
    so the core never hard-requires them (clear error if absent).
- **Public IR access.** `resolve(ast)` and the IR types (`ResolvedPlan`,
  `ResolvedElement`, `RWall`, `RRoom`, `RDoor`, `RWindow`, `RFurniture`, `RDim`,
  `RColumn`) are now exported for consumers that want resolved geometry or custom
  backends.
- **Editor tooling** (in-repo, not shipped in the package; the published core
  stays zero-dependency):
  - A **TextMate grammar** (`editors/archlang.tmLanguage.json`) for `.arch`
    highlighting, TextMate-engine verified.
  - The **playground** rebuilt as a Vite + CodeMirror 6 app with syntax
    highlighting and live inline lint fed by `compile().diagnostics`.
  - A minimal **VS Code extension + LSP server** (`editors/vscode`) that
    publishes the compiler's diagnostics for open `.arch` documents.
- **Benchmark harness** (`npm run bench`): a deterministic ~1000-element plan with
  per-stage timings.
- **CI** (`.github/workflows/ci.yml`): `npm ci → typecheck → test` on Node 18 + 20.

### Changed
- **Performance**: each opening's `isOnWall` + `hostSegment` checks are fused into
  a single wall scan (`hostInfoForWalls`), roughly halving the dominant resolve
  cost. Output is byte-identical (golden snapshots + a fast-check equivalence
  property guard).

### Fixed / Security
- **SVG output XSS hardening.** Theme strings (colours/font) from the `theme { … }`
  directive or `CompileOptions.theme` are now escaped once at the render boundary
  (`sanitizeTheme`), closing an attribute-breakout vector introduced with v0.5
  theming. Output is byte-identical for well-formed themes; the XSS-safety
  guarantee (fixed element allowlist, escaped user text) is documented in
  `SECURITY.md` and covered by `test/security.test.ts`.

## [0.5.0] - 2026-06-25

### Added
- **Clean wall joins**: orthogonal walls are boolean-unioned into a single
  poché fill + mitred outline, so corners and T-junctions render with no
  internal seams (zero-dep, deterministic). Angled walls fall back to
  per-segment outlines.
- **Material hatches**: `wall <kind> thickness N material <name> { … }` with
  `poche` (default), `concrete`, `brick`, `insulation`, `tile`, `none`. Unknown
  materials warn and fall back to the default hatch.
- **Theming**: a `theme { … }` plan directive and `CompileOptions.theme` control
  colours, `lineWeight`, and `font`. Resolution: defaults < directive < options.
  Friendly directive aliases (`wall`, `room`, `wallFill`, …) map to theme fields.
- New diagnostics: `W_UNKNOWN_MATERIAL`, `W_UNKNOWN_THEME_KEY`.
- `examples/themed.arch` — a dark, brick-walled themed plan.

### Changed
- Walls are rendered centrally (unioned by material) rather than per element.
  Default-material, default-theme output is unchanged for non-wall-seam content;
  wall rendering is cleaner (golden snapshots updated + visually verified).
- The memoization cache key now includes `CompileOptions.theme`.

## [0.4.0] - 2026-06-25

### Added
- **Arithmetic expressions** anywhere a number appears (coordinates, sizes,
  widths, thickness, offsets): `+ - * / %`, unary minus, and parentheses with
  the usual precedence. Sizes accept `WxH` or `<expr> x <expr>`. Division by
  zero is a compile error.
- **`let` bindings**: `let NAME = <expr>`, evaluated top-to-bottom (no forward
  references); unknown names get a `did you mean …?` hint.
- **Components**: `component NAME(params) { … }` plus `NAME(args)` instantiation
  — reusable, parameterised sub-plans that compose. Component bodies see their
  params, own `let`s, and plan-level `let`s. Auto-ids stay unique across
  instantiations; infinite recursion is bounded and reported.
- New diagnostics: `E_UNKNOWN_REF`, `E_REDEF`, `E_DIV_ZERO`, `E_ARGCOUNT`,
  `E_UNKNOWN_COMPONENT`, `E_RECURSION`.
- `examples/parametric.arch` — a parametric studio row built from one component.

### Changed
- Lexer: added `+ - * / %` operator tokens; bare numbers are non-negative
  (negation is a unary operator). The `WxH` dimension literal still works.
- AST: element numeric fields are expressions evaluated during `resolve`; the
  plan body is a statement stream (`elements` + `let`s + component instances).
  SVG output is byte-identical for non-parametric plans (golden-snapshot
  verified for `studio.arch` and `two-bed.arch`).

## [0.3.0] - 2026-06-25

### Added
- **Element registry + AST→IR layering.** Each element type (wall, room, door,
  window, furniture, dim) is now a single self-contained module in
  `src/elements/` implementing a common `ElementDef`; parse/resolve/render
  iterate the registry instead of hard-coded switches. Adding an element type is
  one new module + one `register()` line.
- **`column`** element: `column [id=] at (x,y) size WxH` — a solid structural
  column, and the worked example of the new one-file extensibility.
- Pure `resolve(ast) → IR` (`src/ir.ts`): grid-snap, id assignment, opening
  hosting, and semantic checks now produce a new immutable IR — the input AST is
  no longer mutated. `render()` consumes the IR only (backend-ready).

### Changed
- `compile()` pipeline is now `parse → resolve → render`. `CompileResult.ast`
  is the raw parsed AST (unmutated); snapped/resolved geometry lives in the IR.
- AST: elements live in a single discriminated `PlanNode.elements` array (each
  node carries a `kind`); wall/furniture's category field renamed `kind` →
  `category`. SVG output is byte-identical to v0.2 (golden-snapshot verified).

## [0.2.0] - 2026-06-25

### Added
- **Resilient parsing + professional diagnostics.** The compiler now recovers from syntax
  errors and reports **all** problems in a single pass instead of throwing on the first one.
- `CompileResult.diagnostics: Diagnostic[]` — every problem with a byte-offset `span`, a
  stable `code` (e.g. `E_ROOM_SIZE`), and optional `hints`. `errors`/`warnings` are now
  derived projections of this list (back-compatible).
- New `diagnostics` module: `Diagnostic`/`Span`/`Severity` types, `offsetToLineCol()`, and
  `formatDiagnostic()` which renders a zero-dependency, caret-framed source snippet.
- Tokens now carry `start`/`end` byte offsets; the lexer collects every lexical error.
- AST element nodes carry an optional `span`.
- `arch` CLI prints framed diagnostics for every problem.
- Tests: error-recovery, span accuracy, `formatDiagnostic` snapshots, golden-SVG snapshots
  for the example plans, and `fast-check` fuzz properties (never throws, deterministic).

### Changed
- `validate()` now returns `Diagnostic[]` (was `{ errors, warnings }`).

## [0.1.0] - 2026-06-25

### Added
- Initial release of **ArchLang** — a declarative language that compiles `.arch` source to
  professional SVG floor plans.
- Compiler pipeline (lexer → parser → validate → geometry → render) in pure TypeScript with
  **zero runtime dependencies**; runs in Node and the browser.
- Public `compile(source, opts)` API returning `{ svg, errors, warnings, ast }` (errors are
  returned, never thrown), with source-keyed memoization.
- Language elements: `wall` (poché-hatched, thickness), `room` (label + computed area),
  `door` (opening + leaf + swing arc), `window` (glazing), `furniture`, `dim` (dimension
  lines), `title`; plan settings `units`, `grid` (snap), `scale`, `north`.
- Drawing features: north arrow, scale bar, title block, grid snapping, auto-assigned ids,
  XML-escaped labels.
- `arch` CLI (`compile`, `watch`) and a fully client-side web playground.
- Documentation: language reference, examples (`studio.arch`, `two-bed.arch`), and a test
  suite covering validity, determinism, grid-snap, escaping, and error/warning cases.
