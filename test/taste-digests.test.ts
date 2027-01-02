/**
 * The taste digest table (ADR 0032; design §4): SHA-256 of `JSON.stringify(taste(src, { profile
 * }))` for every shipped example, every defect-corpus file and every taste-corpus file, under
 * every profile, pinned below.
 *
 * Measured on the PS5.1b tree (all eleven criteria under `generic`) with this file's own digest body,
 * `tasteDigest` in `test/helpers/taste-sources.ts`, never a lookalike. Each row is `[digest, profile, file]`
 * (digest first, so no file name that contains a key-like word sits before an opaque literal).
 *
 * A moved row is a finding: the PR that moves it explains the move per criterion (the criterion
 * values before and after, not just the hashes) and never re-pins to green (AGENTS.md). A new
 * criterion moves every row it assesses; a new corpus file adds a row; a new profile adds a block.
 * The table is checked both ways: a row whose file is gone and a file with no row both fail.
 *
 * Re-measured once, in PR #244's review round 1: R7's evidence now says `heights default` per
 * room (only when that room's own windows stand at 900/2100), where the first table said it for
 * every room of a plan that authored no heights. 21 rows moved, and in every one the only change
 * is that suffix: dropped from a windowless room, or added to a room whose windows stand at the
 * defaults in a plan that authors heights elsewhere (checked by stripping it from both reports
 * and comparing the rest byte for byte); no score, message or skip moved.
 *
 * Re-measured in PR #243 (plan-soundness PS2.10, `W_DIM_TEXT_MISMATCH`, a drafting-layer rule):
 * one row, `generic · defect-corpus/annotation-collisions/dim-text-lies.arch`. Its report gains
 * `validity.drafting` = `{ warnings: 1, codes: ["W_DIM_TEXT_MISMATCH"] }` (was `{ warnings: 0,
 * codes: [] }`); with that block emptied again the report equals its clean twin's byte for byte,
 * which is the row's previous digest (`04f26bd5…`, the twin's row). `score` (0.5, capped by the
 * validity-layer `W_ROOM_NO_FIXTURE`), `uncapped`, every criterion and skip are unchanged: a
 * drafting code never caps. No other row moved; the two examples PS2.10 fixed (`aquarium`,
 * `gallery-l`) changed only their drawing, which no taste criterion reads.
 *
 * PS2.12 (PR #245) moved three defect-corpus rows and added four. `label-over-bed`,
 * `label-over-wc` and `title-overflow` now carry their new drafting-layer warning
 * (`W_ANNOTATION_OVERLAP`, `W_ANNOTATION_OVERLAP`, `W_TITLE_OVERFLOW`) in `validity.drafting`:
 * warnings 0 → 1 and the code listed. Removing that one warning and code from each report
 * reproduces the old digest exactly, so no criterion, score, cap or message moved (drafting never
 * caps). The four new rows are the radius pairs; each defect case lists one
 * `W_ANNOTATION_OVERLAP` under `validity.drafting`, each twin none.
 *
 * PS2.11a/b (2026-10-25) moved 15 rows, under `generic`, `cn-` and `us-residential-advisory`
 * alike, each checked key by key against the report on `origin/main`. Three defect-corpus cases
 * gained one validity warning (`W_WC_SIDE_CLEARANCE` or `W_FURNITURE_OVER_WINDOW`) in
 * `validity.warnings`/`codes` and nothing else, being capped already (`fridge-over-window`,
 * `fridge-over-window-end`, `wc-side-clearance`); `wc-centre-to-basin` was uncapped and is now
 * capped (`score` 0.9375 → 0.5, `validity.pass` false), the one new cap. `wc-off-servery` and
 * `bath-open-side` (both twins) had the defect too and were fixed in their source (the basin, or
 * the pan, moved clear), so their rows read as on `origin/main` again. `examples/hillside-villa` moved in its criteria: its
 * east kitchen window was narrowed (1200 → 1000 mm) and moved clear of the fridge, so R7's
 * daylight ratio for the kitchen falls (`light` 0.9091 → 0.9035 under `cn`); its WCs moved, which no
 * criterion reads. No other example's report moved: the other eleven fixes move a fixture or a
 * window that no criterion of these rows reads at the precision it changed.
 *
 * Re-measured in PS5.1b (the eight remaining criteria: R6, R9, R11, R12, R15, R16, R17, R18):
 * EVERY row moved, because every report gains eight `criteria` entries, and with them its
 * `subscores`, `score`, `uncapped`, `coverage.weight` and `coverage.skipped` (the new criteria's
 * skips). Checked row by row against the PS5.1a code on `origin/main` (a script over every file
 * of this table, not a lookalike): the R3, R7 and R14 entries, `validity` and the PS5.1a skips are
 * byte-identical in all 200 reports; only what the new criteria add or feed moved. The PR lists
 * each file's per-criterion values and its total before and after. Sixteen rows are new: the
 * `test/taste-corpus/` pairs of the eight criteria (`r6-…` to `r18-…`). The per-row notes of the
 * earlier re-measures are folded into this header.
 *
 * Re-measured in PS5.1b's red-team round 1: R9's and R17's `source` now cite where the [S] mark
 * was checked (Palladio I.xxi via Wittkower part IV; Ching ch. 7 § Datum). Every row moved, and
 * only by those two strings: with R9's and R17's `source` emptied, all 200 reports equal the
 * previous head's byte for byte (a script over every file of this table).
 *
 * Re-measured in round 2, by the lead's ruling that a source ships only when someone read it:
 * R9's `source` now names the article actually read (Mitrović, Nexus Network Journal 6(2), 2004,
 * on Palladio I.xxi) and R17's names Brandão 2008 alone (Ching is kept in the doc comment as
 * "[M] not shipped"). Every row moved, again only by those two strings: with R9's and R17's
 * `source` emptied, all 200 reports equal round 1's head (0ea92298) byte for byte.
 *
 * PS5.2 added two blocks, `cn-residential-advisory` and `us-residential-advisory`, the profiles
 * that declare a taste number of their own (R7's target); no `generic` row moved. Against the
 * `generic` report of the same file (a script over every file, field by field):
 *  - `cn` (R7 target 1/7, GB 50096-2011 7.1.5 [V], against generic's 8 %): every row differs in
 *    `profile` and in R7's `source`/`verified`; R7's message and evidence quote the 14.29 %
 *    target in the 173 rows where R7 judges a room; R7's score falls in 124 rows (a ratio between
 *    8 % and 1/7 met the generic target and no longer does; e.g. `examples/one-room.arch`
 *    1 → 0.6908), which moves `subscores.light` and `uncapped`, and `score` in 78 rows.
 *    `advisory` lists the profile's own warnings in 20 rows (`W_ROOM_TOO_SMALL`,
 *    `W_ROOM_TOO_NARROW`), and none caps: `capped` and `validity` equal generic's in every row.
 *    No criterion but R7 moves.
 *  - `us` (R7 target 8 %, IRC R303.1 [S], the same number and source as generic): every report
 *    equals generic's except `profile` and, in 12 rows, `advisory`.
 * `uk-residential-advisory` declares no taste number (no English glazing ratio was read, so it
 * keeps generic's 8 %) and has no block: `UK_INHERITS` below proves its report is generic's with
 * only `profile` and `advisory` changed (24 rows list an advisory), and that `advisory` is the
 * profile-only lint warnings.
 *
 * Re-measured in PS5.2's red-team round 1, when the profiles' areas became net floor (ADR 0027):
 * five `cn` rows moved, each only by one more `W_ROOM_TOO_SMALL` in `advisory` (a double bedroom
 * or a living room over its figure as drawn and under it net): `examples/accessible.arch`
 * (bedroom 8.93 m² net), `examples/studio.arch` (8.12), `annotation-collisions/label-over-bed`
 * ("Bedroom 4", 8.54) and both `clearances/wc-side-clearance` twins (living room 8.86 of 10).
 * No `us` row moved (no habitable room crosses 6.5 m² between drawn and net). `uk` gained 7
 * advisory rows, pinned by the law below.
 *
 * Re-measured in PS2.11c/d (`W_FOOTPRINT_TRANSPOSED`, `W_LEAF_ACROSS_DOORWAY`, validity layer):
 * `clearances/leaf-across-doorway` now carries its validity warning, so its three rows are capped
 * (generic 0.875 → 0.5); its clean twin did not move. `examples/tiny-house.arch`'s three rows
 * moved with its bed fix (turned lengthwise): the validity list gains `W_FIXTURE_BACK_TO_ROOM`
 * (card PS2.50) beside its `W_PATH_TOO_NARROW`, and the score stays capped at 0.5 (uncapped
 * 0.7714 before and after). `examples/hillside-villa.arch`'s three rows moved with its wardrobe
 * turns: the validity list gains `W_FIXTURE_BACK_TO_ROOM` (PS2.50) on a plan already capped by its
 * `W_PATH_TOO_NARROW`s.
 * Six rows added for the new pair `clearances/sofa-l-transposed`. No other row moved.
 *
 * Re-measured in PS2.50 (`W_FIXTURE_BACK_TO_ROOM` declines a piece side-on or end-on to a wall):
 * the three rows each of `examples/tiny-house.arch` and `examples/hillside-villa.arch` lose that
 * code from their validity lists and return byte for byte to their values before PS2.11c/d, the
 * bed and wardrobe turns having moved nothing else; both stay capped by their `W_PATH_TOO_NARROW`.
 * No other row moved.
 *
 * Re-measured in PS2.11e/PS2.46/PS2.54 (`W_HOB_UNDER_WINDOW`, `W_HOB_FRIDGE_GAP`,
 * `W_LEAF_TOO_WIDE`, `W_DOORWAY_BLOCKED` read from the wall's face and for cased openings),
 * measured criterion by criterion against the HEAD source under `8c2d6150`'s `src/`:
 * `examples/hillside-villa.arch` (R7's kitchen glazing 2.64 → 2.16 m², the second kitchen window
 * narrowed off the hob) and `examples/tiny-house.arch` (R7's glazing 5.04 → 4.68 m², the galley
 * window narrowed off the hob) move only in that evidence line; `examples/themed.arch`'s bedroom
 * door moved off the bed to a corner, so R8 (doors at corners) scores 1 for 0 and the uncapped
 * score rises 0.6875 → 0.9375. The defect cases now caught gain their validity code:
 * `clearances/desk-in-opening`, `bench-across-opening`, `bed-blocks-alcove` and
 * `masked-route-patio-door` (`W_DOORWAY_BLOCKED` on a cased opening), `hob-against-fridge`
 * (`W_HOB_FRIDGE_GAP`) and `single-leaf-2400` (`W_LEAF_TOO_WIDE`); their twins did not move.
 * Twelve rows added for the new pairs `clearances/hob-under-window` and `bed-before-door-face`. The
 * corpus twins edited so as not to carry a code their case is not about (`kitchen-no-worktop`
 * and its twin, `bath-off-open-plan.clean`, `servery-no-sink.clean`, both
 * `door-window-overlap-chamfer` files) return their rows unchanged. No other row moved.
 *
 * Red-team round 1 of PR #283 restored the two kitchen windows and moved the hobs instead, so
 * `hillside-villa`'s and `tiny-house`'s six rows are `main`'s again, digit for digit (R7's glazing
 * back to 2.64 and 5.04 m²); the moved stove, fridge and dishwasher score in no criterion.
 * PS2.11e/PS2.34/PS2.15 (PR #280, six stair-safety validity codes, and its red-team round 1) moved 22
 * rows and added 24, each checked key by key against `origin/main` with a script over this table's
 * files. Added: the four new stair-safety pairs under each of the three profiles; every case is capped
 * by its own code, every twin lints clean and scores above its case. Moved, under each profile:
 *  - the seven older stair-safety files. Each case carries its one code in `validity` (`void-at-stair-
 *    head` and `swing-at-stair-foot` newly capped, 0.7861/0.7152 and 0.6667 → 0.5). Every twin was made
 *    to lint clean (the rulings on PR #280): `stair-too-steep` both sides gain a store with a corner door
 *    on level 2 and a 900-mm flight 500 mm farther east (its head had no landing; `W_ROOM_DISCONNECTED`
 *    gone: score null → 0.5 capped / 1; the twin's run is 3900 mm, past even the `us-` 3810);
 *    `swing-at-stair-foot`'s flight is 800 × 2700 on both sides, so T1's missing landing is not a second
 *    defect of the case (the twin's row is as on `origin/main`); `swing-over-stair.clean`'s door moved off the well,
 *    widened, and the ensuite furnished (0.5 capped → 0.8125); `swing-over-stair` gains
 *    `W_SWING_OVER_STAIR` and `W_STAIR_SIDE_ENTRY` (one door), already capped.
 *  - `examples/hillside-villa` (stair moved and lengthened, bedroom 2's door moved): `validity.warnings`
 *    7 → 8, R16's corner doors 4 → 5 of 14 (bedroom 2's door now stands 250 mm from its corner),
 *    `uncapped` 0.9072 → 0.9144 under `generic` (0.8932 → 0.9004 under `cn`); still capped.
 *  - `examples/two-storey` under `us-`: `advisory` gains `W_STAIR_TOO_STEEP` (its 2900 mm run clears
 *    220/220, GB 50096 and AD K's 42°, not the IRC's 3302 mm); nothing else. Under `generic` and `cn-`
 *    it did not move: no criterion reads where its stair or void stands.
 * `garden-house` and `library` did not move: no criterion reads their stairs.
 *
 * PS2.66 (`W_ROOM_MISSING_DEFINING` for a bath with a WC and no basin) added six rows, the new
 * `bath-wc-no-basin` pair under each of the three profiles, measured with `tasteDigest`; no existing
 * row moved (the defect case lists the code under `validity`, its twin none).
 *
 * PS2.70 (`W_GARAGE_TOO_NARROW` judges a garage's depth along its vehicle door) added six rows, the
 * new `clearances/garage-too-shallow` pair under each of the three profiles, measured with
 * `tasteDigest`: the case lists the code under `validity` (`pass` false), its twin none. No existing
 * row moved: `circulation-privacy/wc-utility-passage`'s garage was 4850 mm deep along its south
 * vehicle door, so both of its files moved that door to the east wall (5800 mm deep), and their
 * reports are byte for byte as before (checked against the same files linted with the depth off).
 *
 * PS2.67 (`W_BED_UNDERSIZED`, a bed under 1900 × 750 mm) added six rows, the new
 * `clearances/bed-undersized` pair under each of the three profiles, measured with `tasteDigest`:
 * the case lists the code under `validity`, its twin none. No existing row moved (no example or
 * corpus bed is under the figures).
 *
 * S2 added three rows, `examples/turning-stair.arch` (the block stair's example) under each of the
 * three profiles, measured with `tasteDigest` when the example was added. No existing row moved.
 *
 * B3b added three rows, `examples/remodel.arch` (the wall-status drawing example) under each of the
 * three profiles, measured with `tasteDigest` when the example was added. No existing row moved.
 *
 * RM8.5 added three rows, `examples/courtyard-family.arch` (the vocabulary showcase) under each of the
 * three profiles, measured with `tasteDigest` when the example was added. No existing row moved. Its
 * review changed the example's source before it merged (a deeper garage, a gym with no `uses`), and
 * the three rows were re-measured with `tasteDigest`, which first reproduced the old three exactly.
 *
 * B6 (`W_GARAGE_OPENING_UNDERSIZED`, a garage's vehicle door under 2400/4200 mm) added six rows, the
 * new `clearances/garage-door-undersized` pair under each of the three profiles, measured with
 * `tasteDigest`: the case lists the code under `validity` (`pass` false), its twin none; no criterion
 * scores either (one garage). No existing row moved (no example or corpus garage door is under the
 * figures; `examples/garden-house`'s is 3000 mm, `hillside-villa`'s 4800 mm).
 *
 * G5 (`W_WALL_END_SHORT`, a wall stopping up to 100 mm short of the wall it runs toward) added twelve
 * rows, the new `space-not-enclosed/wall-end-short` and `wall-end-short-derived` pairs under each of the
 * three profiles, measured with `tasteDigest`. No existing row moved (no example or corpus wall ends
 * within 100 mm of another).
 *
 * #367 moved no row. `W_ANNOTATION_OVERLAP` would have fired on `examples/remodel` and on the two
 * r14 twins, so those plans pin the labels clear, and no criterion reads where a label stands. The two `r14-living-off-to-one-side` twins pin "Bedroom 1" and
 * "Bedroom 2" clear of their door swings, since the arc ran through both names and set C needs the
 * twins lint clean; no criterion reads where a label stands, so their rows did not move.
 * G9 (`W_FURNITURE_ON_STAIR`, a piece on a flight or its landing) added twelve rows, the new
 * `stair-safety/furniture-on-flight` and `furniture-on-landing` pairs under each of the three
 * profiles, measured with `tasteDigest`. No existing row moved (no example or corpus piece stands on a
 * flight or a landing).
 *
 * H1 (`W_EXTERIOR_RING_OPEN`, exterior walls that stand on a room and close nothing) added six rows,
 * the new `space-not-enclosed/exterior-ring-open` pair under each of the three profiles, measured with
 * `tasteDigest`. No existing row moved: of every source here the rule fires only on that case
 * (`test/fixtures/wall-closure/open-ring.arch`, its one other hit, is no taste source).
 *
 * RM1.2a added six rows, the new `missing-defining-contents/desk-nook-no-desk` pair (a `todo` case)
 * under each of the three profiles, measured with `tasteDigest`. The case and its twin share a digest
 * under each profile: the twin differs only in a desk in a room that reads no use, which no criterion
 * and no lint rule reads. No existing row moved.
 *
 * RM1.2a (`W_STAIR_RISER_TOO_HIGH`, the riser a stair's drawn treads imply) added six rows, the new
 * `stair-safety/riser-too-high` pair under each of the three profiles, measured with `tasteDigest`.
 * No existing row moved: `examples/two-storey` and `examples/turning-stair` drew longer flights in the
 * same PR, which no criterion reads, and on `origin/main` neither raised the new code (it did not exist).
 *
 * RM1.2c (`W_LABEL_PIECE_MISSING`, a label naming a piece its room lacks) moved three rows, the
 * `missing-defining-contents/desk-nook-no-desk` case under each profile: the new validity warning caps
 * its score. Measured with `tasteDigest`; with the rule taken out of `LINT_RULES` each reproduces the
 * value it replaces, on the case's old source and on its new header. Its twin, and every other row, held:
 * the rule fires on no other source here.
 *
 * RM9.10 (`W_EXTERIOR_DOOR_ONTO_ROOF`, a door onto the roof of a storey below, which grounds
 * nothing) added six rows, the new `circulation-privacy/door-onto-roof` pair under each of the three
 * profiles, measured with `tasteDigest`. No existing row moved: no other source here has a door onto
 * a roof.
 *
 * RM9.6 (`W_TABLE_NO_SEAT`, a dining table in a home's day room with nothing to sit on, PR #993) added
 * six rows, the new `missing-defining-contents/table-no-chairs` pair under each of the three profiles,
 * and moved eighteen: `annotation-collisions/radius-over-piece`, `circulation-privacy/bath-off-open-plan`
 * and `clearances/masked-route-balcony-door`, case and twin, under each profile, each of whose plans has
 * a `table` in a living room with no seat. In each the only change is `validity`: one more warning and
 * `W_TABLE_NO_SEAT` in its codes. Where that was the report's first validity warning (radius-over-piece
 * and its twin, masked-route's twin, and the new case) the score is capped: generic 0.7954, 0.6939 and
 * 0.875 → 0.5, cn 0.7204, 0.6452 and 0.7777 → 0.5, us as generic. Every criterion, subscore and skip is
 * unchanged. With the rule taken out of `LINT_RULES` each moved row reproduces the value it replaces,
 * and the new case's digest equals its twin's. `radius-over-label` shares radius-over-piece's old values
 * and did not move. The rows carried `RM9.6 CV13` notes until RM1.2b item 2 re-took the table (below).
 *
 * RM9.6 (`W_STAIR_NO_VOID`, a flight from the storey below whose head the upper storey's floor covers,
 * coverage class CV14) added six rows, the new `stair-safety/no-void-at-head` pair under each of the
 * three profiles, and moved thirty-three: `circulation-privacy/door-onto-roof` and the stair-safety pairs
 * `head-against-wall`, `riser-too-high`, `shaft-footprint-mismatch` and `stair-too-steep`, case and twin,
 * and the case `void-at-stair-head`, under each profile, each of whose plans climbs to an upper storey
 * whose floor covers the flight's head. In each the only change is `validity`: one more warning (0 → 1
 * on the five twins, 1 → 2 on the six cases) and `W_STAIR_NO_VOID` in its codes. On the twins, where it
 * is the first validity warning, `validity.pass` turns false and the score is capped at 0.5: generic
 * door-onto-roof 1, head-against-wall 0.75, riser-too-high 1, shaft-footprint-mismatch 0.75,
 * stair-too-steep 1; cn 0.8104, 0.7399, 1, 0.7399, 1; us as generic. Every criterion, subscore and skip
 * is unchanged. The `void-at-stair-head` twin now draws its void as the stairwell and reads as on `main`
 * (taste reads no void). With the rule taken out of `LINT_RULES` each moved row reproduces the value it
 * replaces, and the new case's digest equals its twin's. The moved rows carried `RM9.6 CV14` notes until RM1.2b.
 *
 * RM9.6 CV16 (`W_CORRIDOR_DRAWN_INSIDE`, the building's corridor drawn inside the dwelling) added six
 * rows, the new `circulation-privacy/corridor-drawn-inside` pair under each of the three profiles,
 * measured with `tasteDigest`, and moved none: no other source here draws a storey whose only doors out
 * open onto a balcony. The case carries the warning in `validity` and is capped at 0.5 (uncapped 1
 * under generic and us, 0.968 under cn: R3's depths have no entrance to start from); the twin is not
 * capped (0.875 under generic and us, 0.8441 under cn).
 *
 * RM9.6 CV08 (`W_SEAT_FACING_WALL`, a sofa or armchair whose front is on a wall face) added six rows,
 * the new `clearances/seat-faces-wall` pair under each of the three profiles, measured with
 * `tasteDigest`, and moved none: no other source here has a lounge seat whose front is on a wall (the
 * two shipped examples that had one were turned first, ruling RM-D73). The rows carried `RM9.6 CV08` notes until RM1.2b.
 *
 * Re-measured in RM1.2b item 2 (R20, wet-room stacking, `A_WET_UNSTACKED`): EVERY row moved, because
 * every report gains R20's `criteria` entry and its weight (`coverage.weight.total` 11 → 12). Each old
 * row was proved by swap-back with a script over every row of this table: the new report with R20's
 * entry, its `coverage.skipped` row and its weight taken out (and, where R20 judged, the base tree's
 * `score`, `uncapped` and `subscores` put back) hashes to the row's old pin, on all 756 rows; the base
 * tree's own reports hash to the old pins too. R20 judges three shipped plans only, those of two
 * storeys or more with a bath or WC on two of them: `garden-house` (2 of 2 stacked) and `townhouse` (3 of
 * 3) score 1, which leaves their `zoning` subscore and total as they were; `hillside-villa` scores 0
 * (0 of 4: its powder room under no bath or WC, its three en-suites over none; its utility room is
 * not read) and is the one shipped plan that gains `A_WET_UNSTACKED`: `zoning` 1 → 0.5, the total
 * 0.926 → 0.826 under `generic`
 * and `us`, 0.9147 → 0.8147 under `cn`. Every other row reports R20 not judged (`too-few-items`: one
 * storey, or baths and WCs on one storey only), with that skip in `coverage.skipped`. Six rows are new: the
 * `test/taste-corpus/r20-bath-off-the-stack` pair under each profile. The per-row notes of the earlier
 * re-measures (RM9.6 CV08, CV13, CV14) are folded into the paragraphs above. Re-taken in #1007's red-team
 * round 1 (R20's overlap decided exactly on the lattice; a utility room no longer read; its messages
 * name baths and WCs), swap-back proved again against `origin/main`'s pins: the counts above are that
 * round's.
 *
 * Re-measured in RM9.20 (R38, the entrance room, `A_NO_ENTRANCE_ROOM`): EVERY row moved, because
 * every report gains R38's `criteria` entry and its weight (`coverage.weight.total` 12 → 13); each
 * moved row carries an `RM9.20 (was <first 8 hex of its old pin>)` note. Each old row was proved by
 * swap-back with a script over every row of this table: the report with R38 taken out of
 * `TASTE_CRITERIA` hashes to the row's old pin, on all 768 rows, and the new report with R38's entry,
 * its `coverage.skipped` row and its weight taken out (and, where R38 judged, that report's `score`,
 * `uncapped`, `capped` and `subscores` put back) equals it byte for byte. Where R38 judged, no
 * subscore but `circulation` moved. R38 judges 339 of the old rows (165 of them 0) and the uncapped
 * total moves in 267. Under `generic` it reports `A_NO_ENTRANCE_ROOM` on eight shipped plans:
 * `accessible` (its first circulation reading: total 1 → 0.8), `attached` (circulation 0 → 0, total
 * 0.8 unchanged), `garden-loft` (0.95 → 0.9), `laneway-house` (1 → 0.9333), `sheet-notes`
 * (0.8733 → 0.8317), `studio` (1 → 0.9333), `terrace-row` (0.9983 → 0.9317) and `themed`
 * (0.95 → 0.85). Where it scores 1 it lifts a circulation subscore below 1 (`bungalow` 0.8971 →
 * 0.9221, `two-storey` 0.649 → 0.699, and others). Twelve rows are new: the
 * `test/taste-corpus/r38-door-into-living` and `r38-door-into-kitchen` pairs under each profile.
 *
 * Re-measured in RM9.20's red-team round 1 (PR #1076): EVERY row moved again, and only inside R38,
 * checked by a script over every row against the PR's previous head (`d7596ff2`, whose reports hash
 * to the previous pins on all 780 rows). Three classes of move, and no other:
 *  - on all 780 rows, R38's `source`, which now quotes the pattern's "a hall or sitting room";
 *  - on 30 rows (the `annotation-collisions/label-over-bed` and `label-over-wc`,
 *    `clearances/bed-undersized`, `garage-door-undersized` and `garage-too-shallow` pairs, under each
 *    profile), R38's skip reads `too-few-items` (no living, dining or kitchen room, now asked first),
 *    with its message, where it read `no-main-entrance`;
 *  - on 63 rows (the multi-storey plans: `examples/garden-house`, `hillside-villa`, `townhouse`,
 *    `turning-stair` and `two-storey`; `circulation-privacy/door-onto-roof`; the stair-safety pairs
 *    `head-against-wall`, `no-void-at-head`, `riser-too-high`, `shaft-footprint-mismatch`,
 *    `stair-too-steep` and `void-at-stair-head`; the `r20-bath-off-the-stack` pair; under each profile),
 *    `coverage.skipped` loses R38's `upper-storey` rows: R38 no longer reads the lowest storey alone,
 *    so it files no storey as skipped.
 * No score, total, subscore, R38 verdict or other criterion moved. The swap-back above still holds on
 * all 768 old rows: with R38 taken out, each report hashes to the `RM9.20 (was …)` pin it names.
 *
 * Red-team round 2 of PR #1076 changed which doors R38 reads (the ruling: the door `describe()`
 * names on the lowest storey that names one, else the candidates of storeys whose basis is not
 * `upper-storey`, never a door onto the roof below or onto a balcony, and nothing where a storey read
 * is entered by a cased opening). No row moved: the reports of every row equal round 1's head
 * (`d470f8dd`) byte for byte, checked by the same script.
 *
 * Re-measured in RM9.21 (R39, the bedroom hierarchy, `A_BEDROOMS_EQUAL_SIZE`): EVERY row moved,
 * because every report gains R39's `criteria` entry and its weight (`coverage.weight.total` 13 → 14);
 * each moved row carries an `RM9.21 (was <first 8 hex of its old pin>)` note (the `RM9.20` notes are
 * folded into the paragraph above). Each old row was proved by swap-back with a script over every row
 * of this table: the report with R39 taken out of `TASTE_CRITERIA` hashes to the row's old pin, on all
 * 780 rows, and the new report with R39's entry, its `coverage.skipped` rows and its weight taken out
 * (and, where R39 judged, that report's `score`, `uncapped`, `capped` and `subscores` put back) equals
 * it byte for byte. Where R39 judged, no subscore but `geometry` moved. R39 judges 75 of the old rows
 * (45 of them 0) and the uncapped total moves in 72. Under `generic` it reports
 * `A_BEDROOMS_EQUAL_SIZE` on two shipped plans, each with two bedrooms drawn alike: `bungalow` (3000 x
 * 4800 each; total 0.9221 → 0.8776) and `courtyard-house` (5500 x 3000 each; 0.963 → 0.9139); and on
 * the `circulation-privacy/bedroom-via-bedroom` and `living-via-bedrooms` pairs, the
 * `space-not-enclosed/fa-no-wall-living-bedrooms` twin (its case, whose bedrooms reach no living room,
 * is `home-unclear`) and the taste-corpus `r14`, `r15`, `r20` and `r38-door-into-kitchen` pairs, on both
 * twins alike. Where it scores 1 it lifts a geometry subscore below 1 (`two-bed` 0.9667 → 0.975,
 * `courtyard-family`, `furnished-flat`, `garden-house`, `hillside-villa`; `two-storey` is 1 already).
 * Twelve rows are new: the `test/taste-corpus/r39-equal-bedrooms` and `r39-two-largest-bedrooms-equal`
 * pairs under each profile.
 *
 * SR7.74 (`W_ANNOTATION_OVERLAP` reads a `dims auto` chain's dimension line, a drafting-layer rule)
 * moved six rows: `examples/courtyard-family` and `examples/garden-house` under each of the three
 * profiles. Each report gains one `W_ANNOTATION_OVERLAP` in `validity.drafting` (`{ warnings: 0,
 * codes: [] }` → `{ warnings: 1, codes: ["W_ANNOTATION_OVERLAP"] }`); with that warning and code taken
 * out again, each of the six reports hashes to its row's old pin (checked by script), so no criterion,
 * score, cap or message moved (drafting never caps).
 *
 * SR7.74a (the two plans move their garden pieces off their overall chains) moved the same six rows
 * back: each now hashes to its pin from before SR7.74, the `was` its SR7.74 note names, so the moves
 * changed nothing else a report reads.
 *
 * RM9.6 CV11 (`W_HOB_NO_LANDING`, a hob without the worktop NKBA guideline 17 asks either side, PR
 * #1092) added six rows, the new `clearances/hob-no-landing` pair under each of the three profiles,
 * measured with `tasteDigest`, and moved twenty-four: under each profile, the defect-corpus sources
 * whose kitchen stands its hob with no landing (`circulation-privacy/bath-off-open-plan`,
 * `clearances/fridge-over-window-end` and `openings-ignore-walls/fa-window-overlaps-entry`, case and
 * twin, and the cases `clearances/hob-under-window` and `missing-defining-contents/kitchen-no-worktop`).
 * Each gains the warning in `validity`. With the rule taken out of `LINT_RULES` (`npm run
 * digest:preview` on the branch) every moved row gives back the value it replaces. The edited twins
 * of the last two cases and of `clearances/hob-against-fridge`, which now stand a worktop each side of
 * the hob, and the edited r6, r11, r20, r38 and r39 taste-corpus kitchens kept their rows. The moved
 * rows carry `CV11 (was …)` notes.
 */

import { describe, expect, it } from "vitest";
import { type ByteRow, expectByteRows } from "./helpers/byte-rows.js";
import { LINT_PROFILES, lint, TASTE_PROFILE_NAMES, TASTE_PROFILES, taste } from "../src/index.js";
import { sha256 } from "./helpers/digest.js";
import { TASTE_SOURCES, TASTE_WORLD, tasteDigest } from "./helpers/taste-sources.js";
import { settleWorkerRpc, yieldToEventLoop } from "./helpers/event-loop.js";

/** The taste profile pinned by an equivalence law instead of a block (see the header). */
const UK_INHERITS = "uk-residential-advisory";

/** The two new stair-safety files, in the profile and path order of TABLE. */
function transferRows(profile: string, pins: [string, string][]): [string, string, string][] {
  return pins.map(([file, digest]) => [digest, profile, "test/defect-corpus/stair-safety/" + file]);
}

const TABLE: ReadonlyArray<[string, string, string]> = [
  // RM9.21 (was 68bec9ae)
  ["92997f4d2cb1e69baacfd4080f895f2ce77025d5d2c19521cafccef25941ed1b", "generic", "examples/accessible.arch"],
  // RM9.21 (was 921bfeb2)
  ["34c769517a888fc5894b96fc3a6ecd93a647ec3fd3ce301807e1b2fed062228c", "generic", "examples/aquarium.arch"],
  // RM9.21 (was a27b184d)
  ["552a2370de1bd45ff424d540d03f77236f2d74159b8997fbfac4d60e9bdcbdb7", "generic", "examples/attached.arch"],
  // RM9.21 (was cdef3b5d)
  ["6776e27c7e219cf10380cf4e4addb68b32f3d40db66604f8dbc9f79832300940", "generic", "examples/bungalow.arch"],
  // RM9.21 (was 93695190)
  ["db018c4f310a520f26f2aca1995b86bb9c92c11f3b17c650f04a54d7f29352fd", "generic", "examples/classroom-block.arch"],
  // RM9.21 (was 3bd8e2b6)
  ["a56d7e8721373dfcc0d294f98b400d2df4b9df13aae20f359447e33b31d79b90", "generic", "examples/clinic.arch"],
  // RM9.21 (was b4f029cb)
  ["fe622b2529d756202f873d47876ec9a00c80b7a2581fa0440646550fd9da84e1", "generic", "examples/corner-cafe.arch"],
  // RM9.21 (was 4608a8e2)
  // RM9.659: R3, R14 and R38 only add the courtyard inference note. Scores are unchanged.
  ["b2435c5522d2297172231e18c45f3d88437e897d3a64da264a8979de9cbadea4", "generic", "examples/courtyard-family.arch"], // SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 35e88fb3); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 0f269c26); RM9.613: a door onto a walled-in court is no entrance (was 0f269c26)
  // RM9.21 (was bf7e7dcc)
  ["c969c4080283f6ad2aa3950bbed15255885ebae47f91229235d52fabf1d57f92", "generic", "examples/courtyard-house.arch"],
  // RM9.21 (was 4129a5ea)
  ["4311c9796fc178547bbde80034d2e30c006e2ed990fd527f2141b3928a0bdc87", "generic", "examples/furnished-flat.arch"],
  // RM9.21 (was a990cccb)
  ["abb298925dcad33e747b632cc8b73db1bc1918a3e8885c9634fe6011a91d940f", "generic", "examples/gallery-l.arch"],
  // RM9.21 (was a68e8620)
  ["20ea79ba47e194adfbe0f6cdeec2c3705611fa6d4021e046a8fc6b762dde97f4", "generic", "examples/garden-house.arch"], // SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was 4f5322cb); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 4fe76eed); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 4f5322cb); SR7.1 (was 4fe76eed; chains stand off the building, not the ground)
  // RM9.21 (was d4a2e590)
  ["6e6656b4270723c9e58244e94febf10e2959888f66b9993b89baf761d3221952", "generic", "examples/garden-loft.arch"], // RM9.41 (was 11e119d3): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
  // RM9.21 (was c5be8c8f)
  ["11e16cdb7f4d85079013653615f7feb67201ff5157b69fc071735766550b0fa1", "generic", "examples/hexagon-pavilion.arch"], // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was cad9d8ca). RM9.510: a free wall end stops on its last point (was 11e16cdb). RM9.41 (was 4177b958): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
  // RM9.21 (was bf52c1d6)
  // RM9.936 (RM-D487, was 11b8df0e): hillside-villa's garage is 200 mm short of two bays and says `expect`.
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 7c05b402).
  ["9bfd895154dc8e7e6ffd80cd8ac35c9f5b175e3fce55841ca20eeae6101930a2", "generic", "examples/hillside-villa.arch"],
  // RM9.21 (was c3ef0fdc)
  ["d525950a34a14c27adb4f040e340d555ba81863b9d8dc95079ec0cdd10319213", "generic", "examples/imports.arch"], // RM9.41 (was d1e9e2ae): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
  // RM9.21 (was 6773eab8)
  // RM9.347: knob-flat bedroom window moved to the right wall (was e1ac652c).
  ["6c419fd28eeb50ef09281b50b1272a3206bf9807601824a48bebc039bde99520", "generic", "examples/knob-flat.arch"],
  // RM9.21 (was c523d09f)
  ["76c46d82f683880455e0fa139ce7e1e954bb5152b426028776a9c9a8f8c20b28", "generic", "examples/laneway-house.arch"],
  // RM9.21 (was 7f671ad4)
  ["80848f71578ebb9e770a803f62f022c3e97bdb8c3aaeee940a6de74d8bab07ad", "generic", "examples/library.arch"],
  // RM9.21 (was 9c4a6d64)
  ["d4c9c8a64413d07e9efb855e54f8fe974aad756fe0a108077a8a822817018adf", "generic", "examples/materials.arch"],
  // RM9.21 (was 1213255e)
  ["57ec7655f094d6b6229d3ebd3ff81421e3f77949a6dee7443343f1ffa5f8d59b", "generic", "examples/museum-wing.arch"],
  // RM9.21 (was 58b3149e)
  ["0e15831ec55cc89f9d6a335c4f5508489dca409460d645342c81d94f50f1dd31", "generic", "examples/museum-wings.arch"], // RM1.3c: museum-wings' two main leaves are one doorway (was 9025c50b)
  // RM9.21 (was 74039a4c)
  ["de5b6bf3102db3c4c4f740ece375f9d6adca27b247f7a21a4a3db3472040758b", "generic", "examples/museum.arch"],
  // RM9.21 (was 40d6ca43)
  ["9374a97402624f6dce7b6255fe4fc7fab8803839c17015e3a3fee2c30ff6af47", "generic", "examples/one-room.arch"],
  // RM9.21 (was 8df92ca4)
  ["9ef5d7772ebbb14bf47105fc552e6ba8b70b4daf66178785be3c0bcde23338bd", "generic", "examples/parametric.arch"], // RM9.41 (was 9ef5d777): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE); RM-D228, RM9.124 (4) B (was b7592fc1): the example declares `paper A4 landscape`
  // RM9.21 (was d97f27e0)
  ["9d10fc25f84e7cfee68429cc4febf57c86709c2967bd4a53eb1c5703fc3bc8bf", "generic", "examples/practice-office.arch"],
  // RM9.21 (was d1802018)
  ["46570fce3aac01222496f56e127c2ea572150c063ecc838228bccf50abcedca6", "generic", "examples/relational.arch"], // RM9.41 (was e026137b): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
  // RM9.21 (was 71d768f5)
  ["b9cc2970f4a7093943f03c13b6d4fa200cf2c0d159b1663faaad5ddc82183193", "generic", "examples/remodel.arch"], // RM9.41 (was f49ddf8f): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
  // RM9.21 (was 34a0e504)
  ["ad46e60d1fb5fc9b8b9b9f172527dcbf9061c29273d23b7e3ce26dbbbdd20e82", "generic", "examples/sheet-notes.arch"], // RM9.949 (was fc7f1e8b)
  // RM9.21 (was 72e115c8)
  ["1c93cd6e33e796bb8e00ed7fcc4007df53e1280666d95c5357cce3e85e8db08d", "generic", "examples/studio.arch"], // RM9.41 (was 1bb2e70e): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
  // RM9.21 (was c38f8ffd)
  ["886c96e8c5095db9ea7827d1e89a6cacaa1bf93b2803db9055c7bcf6e43adc8b", "generic", "examples/terrace-row.arch"],
  // RM9.21 (was 03ec1281)
  ["cb81408a855cebad626d18d0ef8c7d50de21af65ffaeb8d55a3c63f4873a5036", "generic", "examples/themed.arch"], // RM9.41 (was 39b2c11a): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
  // RM9.21 (was bdafc35d)
  ["629852ced132fa5e9c190ce463f2d71343ffbcfa97fbb69fb508c66cc70fdda3", "generic", "examples/tiny-house.arch"],
  // RM9.21 (was 5bf67724)
  ["f169da68c9ddaf7f1fced2bacbb53fed9b69110819d5b4ec3c3a38bcaf2b3d32", "generic", "examples/townhouse.arch"],
  // RM9.21 (was 57d4252e)
  ["25cd86c3b006428a57658dc6c4a69fe8f1b1264af5c5199172c1702716b96d39", "generic", "examples/transit-hall.arch"],
  // RM9.21 (was 3ebe7fa8)
  ["9ec148e41a3099bc36c4129f55c58de4084225d27e41e94c99dc0ab3f2fba55b", "generic", "examples/turning-stair.arch"],
  // RM9.21 (was d3820350)
  ["516a7e0e30607b4ad2d6ccd8b3b91df2cfed3f7724d3949200877925981bc0a6", "generic", "examples/two-bed.arch"], // RM9.41 (was 6cedfc13): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
  // RM9.21 (was 0dbc6947)
  ["c415f5d8e1e96c31d9e116fa54bf570283ec779249f6e9564a37751e804d34e4", "generic", "examples/two-storey.arch"],
  // RM9.21 (was 31a8c7d9)
  [
    "c19c0be37b07b9af7dc1d5cfa19e84d99bcb2fedc6b2b81a9eb2579ce6ef025c",
    "generic",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.arch",
  ],
  // RM9.21 (was 31a8c7d9)
  [
    "c19c0be37b07b9af7dc1d5cfa19e84d99bcb2fedc6b2b81a9eb2579ce6ef025c",
    "generic",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.clean.arch",
  ],
  // RM9.21 (was 129ecb13)
  [
    "95a7a41f15a640fe2ede0997f2f5e5e9761dec7fb375a98459b37493532bb0c2",
    "generic",
    "test/defect-corpus/annotation-collisions/dim-text-lies.arch",
  ],
  // RM9.21 (was cead7564)
  [
    "0a96343d140de83f79aae613be602787413291ecce5db6c607c835b09063fdec",
    "generic",
    "test/defect-corpus/annotation-collisions/dim-text-lies.clean.arch",
  ],
  // RM9.21 (was 8498d3cb)
  [
    "fee4045301b33d73841577646eb58fd8f631f2251de7060268bb94ed7616acd6",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-bed.arch",
  ],
  // RM9.21 (was f402eb40)
  [
    "f3000830e7bd9f24d741e5df862893cb02e56190f841a2e34a2442d693ec6f53",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-bed.clean.arch",
  ],
  // RM9.21 (was cbdb5ff8)
  [
    "f0f3b6a21dd1a7e86bf5d6a27d1d1b7d6a284b575c75e923b3afb7006e1a3ca0",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-wc.arch",
  ],
  // RM9.21 (was 6f02eccd)
  [
    "55f13fbe84a2a131eaf9d0a39f4bdecf59f7efe3945c63939860734dec0c326b",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-wc.clean.arch",
  ],
  // RM9.21 (was a132874f)
  [
    "298032178375847d14c0c7507bc619d32b3acd5c486aaa1a0a7650c5709793a2", // SR7.74c: lint() reads the `R` call-out's line through the label (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 01889162)
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-label.arch",
  ],
  // RM9.21 (was d1e35574)
  [
    "3d88dfdeeaa40a155ce431386de08b9139068377cbfbc0e59be908394842f643",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-label.clean.arch",
  ],
  // RM9.21 (was abbfe6f6)
  [
    "def576c85570594f2c4a48668b8d0bdec7d81d25b9eb14b7ae77e38b088b0b02",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-piece.arch",
  ],
  // RM9.21 (was bd3de665)
  [
    "e10ac28d03fcbdbfe46e20c373cb4935524cf209527f66566fc0a87411bd66e8",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-piece.clean.arch",
  ],
  // RM9.21 (was 63049502)
  [
    "2f1f4c32d1bb1830591ad143bf8c3397d4549db9be02963254a63f509e10261a",
    "generic",
    "test/defect-corpus/annotation-collisions/title-overflow.arch",
  ],
  // RM9.21 (was e65aa1cb)
  [
    "1c31ae39e0b2438e3be8a914063e9c5d4578d959203e088ff915a91950db9304",
    "generic",
    "test/defect-corpus/annotation-collisions/title-overflow.clean.arch",
  ],
  // RM9.21 (was 675f6103)
  [
    "39df2599b437e9bf0e91ebe16badf2b5f249bca4539678f30fee50ac018031a4",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.arch",
  ],
  // RM9.21 (was 199cc1e6)
  [
    "e2c7333bc52b130cdd8d6429b7e5b899bd5c688fb0bd2050ab9276cdeb0c244a",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.clean.arch",
  ],
  // RM9.21 (was 3088a43e)
  [
    "44cc9fc52368885b9ca6f08339d56564963c18deae33921d4ceb76677aaf5651",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.arch",
  ],
  // RM9.21 (was 2c4668e9)
  [
    "67764ce088f8937dfcc2a6f8e9469bc788c3d3de56a5a1c3545ab524b5f2c4c5",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.clean.arch",
  ],
  // RM9.21 (was 9f9328c9)
  [
    "fcd5a4a4b29fb136d90e5cb73977eb57de6ffa88d8b118c093113faaa9e4925f", // CV11 (was 2ffe667f): W_HOB_NO_LANDING registered
    "generic",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.arch",
  ],
  // RM9.21 (was 510dc4e5)
  [
    "7c3f66eb5c621dfa18c36ca420891edc1843868ed68062cf94d66948a78c75fe", // CV11 (was 246f8748): W_HOB_NO_LANDING registered
    "generic",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.clean.arch",
  ],
  // RM9.21 (was 7b383a2d)
  [
    "aa1a1d0d5d8184c4335e1583af3ba77b4d90002164c0fff4bd8e5063d8e39b67",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.arch",
  ],
  // RM9.21 (was 9c61d555)
  [
    "af04c214c759a0df4a77a4c33b8cb2d2523f9fc0d8784e1b1bfefa0d7286557d",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.clean.arch",
  ],
  // RM9.21 (was 6182139f)
  [
    "9c377d4be452ee5d360f4994a0bd650a10e0957652be672b137005c51a5edbce",
    "generic",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.arch",
  ],
  // RM9.21 (was 119fbfb3)
  [
    "b6cad7e87ae0d769aa4160bf7609b18f303f476b31bb24fbc548bcbf6f6a7813",
    "generic",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.clean.arch",
  ],
  // RM9.21 (was 4e563646)
  [
    "634d42690cc7c1b8843fa68591f54c05569bc3e30af21fb2287c78c75738e8cb",
    "generic",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.arch",
  ],
  // RM9.21 (was eb973b3b)
  [
    "3b7ae84c7ab39100fe3147a05ad5a55d4b8ef0685557cfed97736c1c3dd898f7",
    "generic",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.clean.arch",
  ],
  // RM9.21 (was f9c8580f)
  [
    "441557273c40cd95e5e40a3a60dadfb29031cb70ac519338a6b41b6af24e0448",
    "generic",
    "test/defect-corpus/circulation-privacy/door-onto-roof.arch",
  ],
  // RM9.21 (was a11eac23)
  [
    "9eef6046a36800f34fddc4b710326d2ee11440390a5c66214a7fe9418549a579",
    "generic",
    "test/defect-corpus/circulation-privacy/door-onto-roof.clean.arch",
  ],
  // RM9.21 (was 28ef546f)
  [
    "8ab5a524ea8afb399a14b70ca404cc785df0aaa3ebed697025b285e7d4ed9bce",
    "generic",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.arch",
  ],
  // RM9.21 (was ff39ba86)
  [
    "877b002c7ba7632b5787d7142e54f30b87451b7ead720d0de0f2a9a50c58c3cc",
    "generic",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.clean.arch",
  ],
  // RM9.21 (was 25002080)
  [
    "453b7488159d3295bb82bd2e18d5c84380720e9d02b46d4d7d6945dbcb6b8adf", // RM9.949 (was e40c8a14)
    "generic",
    "test/defect-corpus/circulation-privacy/fire-door-inward.arch",
  ],
  // RM9.21 (was 25002080)
  [
    "453b7488159d3295bb82bd2e18d5c84380720e9d02b46d4d7d6945dbcb6b8adf", // RM9.949 (was e40c8a14)
    "generic",
    "test/defect-corpus/circulation-privacy/fire-door-inward.clean.arch",
  ],
  // RM9.21 (was 04fbafd9)
  [
    "ddd96eb4fb5c310e93863cab6ee54547533eded9e3c0dd060f7ef35bf67fcf20",
    "generic",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.arch",
  ],
  // RM9.21 (was 624a1477)
  [
    "464c2f67f319028b840be81402a44f32a902af7b395f77dcf7e27a4ee0b10192",
    "generic",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.clean.arch",
  ],
  // RM9.21 (was 9a8916bb)
  [
    "b98c332bba1ffa396fdbaeedd75f34a3e30d25453eb5db23fc932d7c61ae435a",
    "generic",
    "test/defect-corpus/circulation-privacy/two-bed-chain.arch",
  ],
  // RM9.21 (was 866bad3a)
  [
    "cbcb924254b446d665554c56715fc78608f96eda005f345b9c4865f945a5bae7",
    "generic",
    "test/defect-corpus/circulation-privacy/two-bed-chain.clean.arch",
  ],
  // RM9.21 (was 3d411e2e)
  [
    "f581b475790aaac867727b70004998a5b89af4b44cd96686462754063a904a8b",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-dining.arch",
  ],
  // RM9.21 (was 981e0590)
  [
    "400569397fab3e27352087ff7c473044c8a6cb7946657e70cd2bec4e2d3e25df",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-dining.clean.arch",
  ],
  // RM9.21 (was fd6ef320)
  [
    "800b50a9b6271732bed5181bee0abe48d35e7d66b4fdcdbfc16d96a5de926f53",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-servery.arch",
  ],
  // RM9.21 (was 68473bc2)
  [
    "7563b3da9d2676c1cb3c712f28ca04d918ad3f08a10538d1f106049aa4de48d0",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-servery.clean.arch",
  ],
  // RM9.21 (was 981be657)
  [
    "234f02e157a1a0105c2829db2bd7d33621bc85e9e855a12ed1dccad3ac8527a7",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.arch",
  ],
  // RM9.21 (was f4ac6063)
  [
    "e635cff35af77ac6e5315f8ec3dc3ef8f1f89713f456132935a0965325a5a846",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.clean.arch",
  ],
  // RM9.21 (was 71213904)
  [
    "a201b7f3b18be6b7c475acb0b92a6d437606bab388be84d17a3d6e324ba9457d",
    "generic",
    "test/defect-corpus/clearances/accessible-wc-pan-far.arch",
  ],
  // RM9.21 (was 7d7b5e73)
  [
    "94ffc227239bdc28b8c2d7ee19e575d5250f61a49caef3809ea3a78479f3487b",
    "generic",
    "test/defect-corpus/clearances/accessible-wc-pan-far.clean.arch",
  ],
  // RM9.21 (was 66100a9d)
  [
    "0631a041ccae5bd80a8b3c4d25af027ac11eddd099565b68f08705e7e05f4e07",
    "generic",
    "test/defect-corpus/clearances/bed-before-door-face.arch",
  ],
  // RM9.21 (was 713b26c8)
  [
    "00041eff386640cd37a10bedcc72ebbf03f21b090daa918f9f4658d302d6a471",
    "generic",
    "test/defect-corpus/clearances/bed-before-door-face.clean.arch",
  ],
  // RM9.21 (was 4b2cf511)
  // RM9.923 F5, a doorway is read across its whole width (was 5e1d3527).
  [
    "5f81dc6eece28b36bcf78c6a2ff579e94998e391bfa470d4b4f1f443f6fcef8b",
    "generic",
    "test/defect-corpus/clearances/bed-blocks-alcove.arch",
  ],
  // RM9.21 (was d5b29a21)
  [
    "41c008166848d833861a30fb938c131bb60997724aaac457c58a68139c027c47",
    "generic",
    "test/defect-corpus/clearances/bed-blocks-alcove.clean.arch",
  ],
  // RM9.347 adds the low window and solid backing pair.
  [
    "391f81943d23f0bbef8f2a43d35e8fc00d2ca9cb88f0867e0e5369286dd89ee9",
    "generic",
    "test/defect-corpus/clearances/bed-head-at-window.arch",
  ],
  [
    "83b6dbd91f4dd02fbe7d85e703264757c733b9e5ad1e79a1c03f03b5da61c86d",
    "generic",
    "test/defect-corpus/clearances/bed-head-at-window.clean.arch",
  ],
  // RM9.21 (was 00775ce7)
  [
    "e55084d039df3c8320d2d497f36e18e51186d2ac2ee7fdfc9fff56560b0727aa",
    "generic",
    "test/defect-corpus/clearances/bed-undersized.arch",
  ],
  // RM9.21 (was f3a2277d)
  [
    "13d78cf765be23df8fd0655d14d30592f4c05a87becf24348a40319eb7a81faa",
    "generic",
    "test/defect-corpus/clearances/bed-undersized.clean.arch",
  ],
  // RM9.21 (was 0ccde192)
  // RM9.923 F5, a doorway is read across its whole width (was 110b8fe0).
  [
    "d8e7ba60c5e6f7201dd3e2901e12c28a4a952905c360e3fa87a4e862ac2f619a",
    "generic",
    "test/defect-corpus/clearances/bench-across-opening.arch",
  ],
  // RM9.21 (was e45581ab)
  [
    "2feb053b1c992e51761936b3d871417d05276f294c6e7756b774eb15223c41a0",
    "generic",
    "test/defect-corpus/clearances/bench-across-opening.clean.arch",
  ],
  // RM9.21 (was e45581ab)
  [
    "2feb053b1c992e51761936b3d871417d05276f294c6e7756b774eb15223c41a0",
    "generic",
    "test/defect-corpus/clearances/bench-diagonal-pinch.arch",
  ],
  // RM9.21 (was e45581ab)
  [
    "2feb053b1c992e51761936b3d871417d05276f294c6e7756b774eb15223c41a0",
    "generic",
    "test/defect-corpus/clearances/bench-diagonal-pinch.clean.arch",
  ],
  // RM9.21 (was cc9ffc83)
  [
    "60345237285ec0b18619d524478e5ecee10592f2c825f07c93acccc6b5dfdcea",
    "generic",
    "test/defect-corpus/clearances/desk-in-opening.arch",
  ],
  // RM9.21 (was 54d7eff4)
  [
    "e66d21beaa3bb79aeadb03a689b508c3ed5dd9d517a7f50161663e64731e85ed",
    "generic",
    "test/defect-corpus/clearances/desk-in-opening.clean.arch",
  ],
  // RM9.21 (was 2321f8d4)
  [
    "b9c58e46a326e52ae2a7fb1c67af84230e83e9bd3bc73e7640c6ce270962d4b1",
    "generic",
    "test/defect-corpus/clearances/exit-approach-blocked.arch",
  ],
  // RM9.21 (was 73c34892)
  [
    "39ab91f5428f4a5c1aa9f1a6aa88ee358e8a1aeba080504909825a66ffb35de4",
    "generic",
    "test/defect-corpus/clearances/exit-approach-blocked.clean.arch",
  ],
  // RM9.21 (was 2600a7cb)
  [
    "87e51c139b8dd02842d1dfde1233f73c4886a1706200437375b58fc6802db603",
    "generic",
    "test/defect-corpus/clearances/fridge-in-swing.arch",
  ],
  // RM9.21 (was 483e1d58)
  [
    "0360312a98e18186a4e736b14986c9d2ba5033229919949f5e9c585ba3b3eba2",
    "generic",
    "test/defect-corpus/clearances/fridge-in-swing.clean.arch",
  ],
  // RM9.21 (was ad1ca623)
  [
    "fc7d159730eab98875f7853204cc30a05b9a3e2b42e21e6889438dcc16e16cea", // CV11 (was b3695eb4): W_HOB_NO_LANDING registered
    "generic",
    "test/defect-corpus/clearances/fridge-over-window-end.arch",
  ],
  // RM9.21 (was 32de0de5)
  [
    "9278254706ac6f99e2b79f954b8d2163c5fd1d98965f97a7b38b62b3d55f7d67", // CV11 (was 83702595): W_HOB_NO_LANDING registered
    "generic",
    "test/defect-corpus/clearances/fridge-over-window-end.clean.arch",
  ],
  // RM9.21 (was 0fbc4ff1)
  [
    "faeb90a57d38865f1c90dfec7fbb8db36bd745af73e36ac835dddef54ae0ede9",
    "generic",
    "test/defect-corpus/clearances/fridge-over-window.arch",
  ],
  // RM9.21 (was ce9d8899)
  [
    "7dc17418dfb089f851bc19c303b9859e0534b53dbbcde676d8beac7633953bdc",
    "generic",
    "test/defect-corpus/clearances/fridge-over-window.clean.arch",
  ],
  // RM9.21 (was 88d8d146)
  [
    "aade7a1510cde739831ba95b7c7713a92007cbe6dc7e377131c100f70da74bab",
    "generic",
    "test/defect-corpus/clearances/garage-door-undersized.arch",
  ],
  // RM9.21 (was b40d734b)
  [
    "5a3f0562778c8bc9f46bd510f8bf88ba63766a874ced82338a9ebe55368f2b26",
    "generic",
    "test/defect-corpus/clearances/garage-door-undersized.clean.arch",
  ],
  // RM9.21 (was 877eed34)
  [
    "98614982175eda219bd200e62cb53fa7e98a1895438af2d387466b07c9d44528",
    "generic",
    "test/defect-corpus/clearances/garage-too-shallow.arch",
  ],
  // RM9.21 (was b40d734b)
  [
    "5a3f0562778c8bc9f46bd510f8bf88ba63766a874ced82338a9ebe55368f2b26",
    "generic",
    "test/defect-corpus/clearances/garage-too-shallow.clean.arch",
  ],
  // RM9.21 (was 6570f670); RM9.572: a hob next to a fridge has no landing, so lint gains W_HOB_NO_LANDING and W_HOB_FRIDGE_GAP's hint names the move that clears both (was 748fa2bc)
  [
    "ecce4fa26920245355204e88ffe5d3d45de47eb4943e093d205325fcc9d62eda",
    "generic",
    "test/defect-corpus/clearances/hob-against-fridge.arch",
  ],
  // RM9.21 (was 9b73842f)
  [
    "beb0829dc2d6f32b585c9a2d86d74dfe151193010c3fd59663bb489bc0c8db35",
    "generic",
    "test/defect-corpus/clearances/hob-against-fridge.clean.arch",
  ],
  // RM9.6 CV11: new source
  [
    "18c223a0b48cf7db3a111615aff988a509248c54b9f568b9f75a0d230ce35210",
    "generic",
    "test/defect-corpus/clearances/hob-no-landing.arch",
  ],
  // RM9.6 CV11: new source
  [
    "7820cf19a7522f0e718b88e4e9219d5c272a5b46c284f0f3f991fe2f57e432b6",
    "generic",
    "test/defect-corpus/clearances/hob-no-landing.clean.arch",
  ],
  // RM9.21 (was beedc9e0)
  [
    "50c62823035ec83fbd624c4bb64e26a4f684f2294d122fef2e54f3e8db9c77d4", // CV11 (was ac674ca3): W_HOB_NO_LANDING registered
    "generic",
    "test/defect-corpus/clearances/hob-under-window.arch",
  ],
  // RM9.21 (was 147ee092)
  [
    "44306d6a5f131fbf550370b836aef6a0a962388db4f8ba259b039be292f0fbd3",
    "generic",
    "test/defect-corpus/clearances/hob-under-window.clean.arch",
  ],
  // RM9.21 (was 6273d33e)
  [
    "f0a49919065a2b7e4ac0cb81f76409fbe3620d3dde6be162bd1074e28cb5ddf1",
    "generic",
    "test/defect-corpus/clearances/leaf-across-doorway.arch",
  ],
  // RM9.21 (was 965a0031)
  [
    "e1d238ccf5aca9813ceab029cfcc3bbf9ab0c8213fe45f0e34cfb08288b21148",
    "generic",
    "test/defect-corpus/clearances/leaf-across-doorway.clean.arch",
  ],
  // RM9.21 (was 287f71ec)
  [
    "bb54c473e199c08084e111d909d6d4fb51e9cbbc17aea4fc2daa694f977f6a11",
    "generic",
    "test/defect-corpus/clearances/masked-route-balcony-door.arch",
  ],
  // RM9.21 (was 6352105a)
  [
    "4b5ad24e0a0676f67a7a077453b726f9494360574fd7b9f16f0cc4b3d3826879",
    "generic",
    "test/defect-corpus/clearances/masked-route-balcony-door.clean.arch",
  ],
  // RM9.21 (was 7569383b)
  [
    "499390cdb9984ab83bfb8cff003b196f9087bb4d37cb117a7f0b970bce79d6d8",
    "generic",
    "test/defect-corpus/clearances/masked-route-patio-door.arch",
  ],
  // RM9.21 (was 385c8c98)
  [
    "80312ae99fb12e32328493cf6ac992013d9fae5532baf56c4583a5760cf48d54",
    "generic",
    "test/defect-corpus/clearances/masked-route-patio-door.clean.arch",
  ],
  // RM9.21 (was 264f2db3)
  [
    "50926669ec76478359e4c6b67b04231920cad56649df4b010b13d5b9e137f00e",
    "generic",
    "test/defect-corpus/clearances/seat-faces-wall.arch",
  ],
  // RM9.21 (was 846e3836)
  [
    "1f52c299b19669ef0e7249d3c8c836da094a0f5009013f957255c48520d3c0ca",
    "generic",
    "test/defect-corpus/clearances/seat-faces-wall.clean.arch",
  ],
  // RM9.21 (was a6de25b3)
  [
    "317e7d0a8f78b850d1e4b466e0e8ae25f497773a7c7ee24516124ba60f320043",
    "generic",
    "test/defect-corpus/clearances/seat-facing-away.arch",
  ],
  // RM9.21 (was f34aacb7)
  [
    "49bee256c3b1c433f2f00b881cba357018c30a7d149d72da99994f382d4f8f47",
    "generic",
    "test/defect-corpus/clearances/seat-facing-away.clean.arch",
  ],
  // RM9.21 (was 9acb1892)
  [
    "3b000f0ea159043eb3b330e71307e4ab3dd688867c5351f01c2ecfdbd924ebdd",
    "generic",
    "test/defect-corpus/clearances/single-leaf-2400.arch",
  ],
  // RM9.21 (was b40d734b)
  [
    "5a3f0562778c8bc9f46bd510f8bf88ba63766a874ced82338a9ebe55368f2b26",
    "generic",
    "test/defect-corpus/clearances/single-leaf-2400.clean.arch",
  ],
  [
    "c613ff6fd6fac685575d7caa8474baf29c1bf1c60cc05ebcec90ba9008e6ec90",
    "generic",
    "test/defect-corpus/clearances/sink-opposite-dishwasher.arch",
  ],
  [
    "9c294c7caa9e229499442e15ba6cf7f82fff86c2a92b03a059fa6b202e8fc933",
    "generic",
    "test/defect-corpus/clearances/sink-opposite-dishwasher.clean.arch",
  ],
  // RM9.21 (was f164d438)
  [
    "69d7993f01ec43f4553ce47a9af4448739de2c2ff98fb6136dd3cb0ccf7b2e7e",
    "generic",
    "test/defect-corpus/clearances/sofa-l-transposed.arch",
  ],
  // RM9.21 (was 6e17a0d3)
  [
    "1b9c764492d29db51e9402043c91727f6ed021de86b7416936f0fcf67f1f1b38",
    "generic",
    "test/defect-corpus/clearances/sofa-l-transposed.clean.arch",
  ],
  // RM9.21 (was fa272c30)
  [
    "6c952880031e8f74a23aa820a25d88c68db8978f09727753b232d4fa333bbcd7",
    "generic",
    "test/defect-corpus/clearances/sofa-transposed.arch",
  ],
  // RM9.21 (was fa272c30)
  [
    "6c952880031e8f74a23aa820a25d88c68db8978f09727753b232d4fa333bbcd7",
    "generic",
    "test/defect-corpus/clearances/sofa-transposed.clean.arch",
  ],
  // RM9.21 (was 17f65dcb)
  [
    "3c01dd31588ec86f23b4845bbbb8da480a4c522cfc477021cfea4c76f37e7a98",
    "generic",
    "test/defect-corpus/clearances/wardrobe-faces-bed.arch",
  ],
  // RM9.21 (was 17f65dcb)
  [
    "3c01dd31588ec86f23b4845bbbb8da480a4c522cfc477021cfea4c76f37e7a98",
    "generic",
    "test/defect-corpus/clearances/wardrobe-faces-bed.clean.arch",
  ],
  // RM9.21 (was a18a6d60)
  [
    "9fb228cc492542c039db3b21029d750b6012c161ab944ee49bac5e9a75aa5d99",
    "generic",
    "test/defect-corpus/clearances/wardrobe-front-550.arch",
  ],
  // RM9.21 (was a18a6d60)
  [
    "9fb228cc492542c039db3b21029d750b6012c161ab944ee49bac5e9a75aa5d99",
    "generic",
    "test/defect-corpus/clearances/wardrobe-front-550.clean.arch",
  ],
  // RM9.21 (was cb3c8c95)
  [
    "2f2ab0e0bd8de6559eb6cfe6732944aa822638e0708a81361d21b1b2ac8dcc39",
    "generic",
    "test/defect-corpus/clearances/wc-centre-to-basin.arch",
  ],
  // RM9.21 (was cb22bbc9)
  [
    "c3d37d11d374775d096d527e301c971ad3b0b02aab000421d79f8d3504039cac",
    "generic",
    "test/defect-corpus/clearances/wc-centre-to-basin.clean.arch",
  ],
  [
    "c145ff6e6acc6cb3504228261738a36ccd4c426774e3af2aa241023b88b28811",
    "generic",
    "test/defect-corpus/clearances/wc-opposite-washer.arch",
  ],
  [
    "71fcdc07117424e1004af0edebb760695ece5b53179f966b074a022e0e417125",
    "generic",
    "test/defect-corpus/clearances/wc-opposite-washer.clean.arch",
  ],
  // RM9.21 (was 8210e5ba)
  [
    "516a3cce2d55589b787fc9a301167dd27344b3066396d2d7421080ff696718bc",
    "generic",
    "test/defect-corpus/clearances/wc-side-clearance.arch",
  ],
  // RM9.21 (was cf89ed83)
  [
    "58ed7c1ec8d5494d16442f4d39920fb72876e09d69806d276f486eb7d5c6dcf5",
    "generic",
    "test/defect-corpus/clearances/wc-side-clearance.clean.arch",
  ],
  // RM9.21 (was 213cca27)
  [
    "8affbeea32ff567b98676792dac4758bfbabac293acc1f8a96b34ece135d5bcc",
    "generic",
    "test/defect-corpus/daylight/accessible-living-no-window.arch",
  ],
  // RM9.21 (was 7e9086c0)
  [
    "e5073e8c28f87b4fa6da5e4b23dc4b5cb62200a123c6101d3561127aa347021f",
    "generic",
    "test/defect-corpus/daylight/accessible-living-no-window.clean.arch",
  ],
  // RM9.21 (was 7466f4ed)
  [
    "98051078459f16283f244fa51a75c197f27e6baf93228d4954cea012221f3290",
    "generic",
    "test/defect-corpus/daylight/bedroom-no-window.arch",
  ],
  // RM9.21 (was 8cf3b6a3)
  [
    "51c3f4ca1efa1c9e23b4c1364c246ab46222d81cefd6e96a5fc58c32247b243c",
    "generic",
    "test/defect-corpus/daylight/bedroom-no-window.clean.arch",
  ],
  // RM9.21 (was 3ee65565)
  [
    "84ce5b4009964ed2af0065edd3b1c78cba9db0c7c07353537844454faad6eaec",
    "generic",
    "test/defect-corpus/daylight/living-bay-no-window.arch",
  ],
  // RM9.21 (was 9ba5c321)
  [
    "f78e4f04a4bdc57d1b397f6808835584edfc47b5152b3bdff12c3d51e140b0ad",
    "generic",
    "test/defect-corpus/daylight/living-bay-no-window.clean.arch",
  ],
  // RM9.21 (was 127537d7)
  [
    "674bf7dccfd0be73ed3539483228cac20b8ba01922ecb503d9239dae79fc55c6",
    "generic",
    "test/defect-corpus/daylight/living-label-no-window.arch",
  ],
  // RM9.21 (was 57eb76f5)
  [
    "0b2eac5587a0de090c57e2eedf22f13a8a90c74fef5ab251dd398c97605cda68",
    "generic",
    "test/defect-corpus/daylight/living-label-no-window.clean.arch",
  ],
  // RM9.21 (was ef64f589)
  [
    "1713b9252a29d88fe7359111d34bf8702bfe5fcfcbd44598e7a30ddfe945efe1",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.arch",
  ],
  // RM9.21 (was f9ca45b5)
  [
    "ecd2125acf07d00578383c95abaa3e62b875b4a2120b007421fffe80d64916de",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.clean.arch",
  ],
  // RM9.21 (was 34c69121)
  [
    "e4a673ae3d0f4ac75de3ffb1861cf09bb9459ab9f40ac7df500bed6f48349bcf",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.arch",
  ],
  // RM9.21 (was f263927e)
  [
    "ba2f3d30ed7539e9c5a2429f10ef3cac91ff9da522fbc365468ba3749c67bed8",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.clean.arch",
  ],
  // RM9.21 (was 1824bc28)
  [
    "9c697e61e1c375bd858505bcd0a84c293a7fb24b11198be2bf5f63fd51ad7cdc",
    "generic",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.arch",
  ],
  // RM9.21 (was 5b46fb2b)
  [
    "28456c5fbf329640fdebe2adb6f4820b5fe23f36b2e8ef52e6bae4818f696ef8",
    "generic",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.clean.arch",
  ],
  // RM9.21 (was 8f324d31)
  [
    "3418ccfc2b6c5d6373b5f009c5a6e95437c392bc04cfecab65e9dcbae39bdec4",
    "generic",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.arch",
  ],
  // RM9.21 (was 34e8a8b8)
  [
    "ce750157b4a38706f48d8b773583ce25396b604ac5a490fb470e204f3ddba106",
    "generic",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.clean.arch",
  ],
  // RM9.21 (was 59fbff05)
  [
    "7438b50277f31dd43aff603525c077443997c57f90e82a5d737282f313f22749",
    "generic",
    "test/defect-corpus/missing-defining-contents/dining-no-table.arch",
  ],
  // RM9.21 (was 6a8ff9a8)
  [
    "d07889eadb109ef889ca69f887433fe97b34de26e6e9ae87842d3df981dc1368",
    "generic",
    "test/defect-corpus/missing-defining-contents/dining-no-table.clean.arch",
  ],
  // RM9.21 (was 734acc7b)
  [
    "dd2288e466fcde903775542e60454717e39d06eeb0f61f83d419563e16df73ba", // CV11 (was 335c08ca): W_HOB_NO_LANDING registered
    "generic",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.arch",
  ],
  // RM9.21 (was 338dbfee)
  [
    "9166ccb93c3fc230a4fd097f979370a868945c223c0e6c4a46696d612d556809",
    "generic",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.clean.arch",
  ],
  // RM9.21 (was bdafc60c)
  [
    "0729671f17a1d8d1fccd6730b66841bba2c499c4b3227687076c04a9eb5ee848",
    "generic",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.arch",
  ],
  // RM9.21 (was bf1993e2)
  [
    "c357de92d49f76e01ce538279397510479afa8037ca3ab11c7b698ef8e999994",
    "generic",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.clean.arch",
  ],
  // RM9.21 (was 1b393dac)
  [
    "55d1e478b417baca0d4015c8a6875f174bf1f4c101a4c62c1ba3c494a76c4bd3",
    "generic",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.arch",
  ],
  // RM9.21 (was c5b86d0f)
  [
    "f35c79eb4956ac1db7128acc1785c3e1a8190ae4a9bd2d147e4a6fc7ac9cb869",
    "generic",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.clean.arch",
  ],
  // RM9.21 (was a5e12fa1)
  [
    "40e706ccdf3f568b591bba4dc6b4135ac4476e26e073e383aea5fa9c423858bb",
    "generic",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.arch",
  ],
  // RM9.21 (was e14edb23)
  [
    "bf2e9efb60f716d7e388827f3eb6e1d2f9523a5f3ea38d006d3e64c474610333",
    "generic",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.clean.arch",
  ],
  // RM9.21 (was 31a8c7d9)
  [
    "c19c0be37b07b9af7dc1d5cfa19e84d99bcb2fedc6b2b81a9eb2579ce6ef025c",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.arch",
  ],
  // RM9.21 (was 85a668a3)
  [
    "30516b95b7815ecbd534a166973dc88cbe9d085fb245c6bc196371ceee3a3c94",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.clean.arch",
  ],
  // RM9.21 (was 42676cc5)
  [
    "efebc7dd46b7bc1edd76032fbec4e3e21226bee57ed2c586d13c5b91fa06ebf0",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.arch",
  ],
  // RM9.21 (was c468863a)
  [
    "583b7c944b175aa3bb736094ef4aa45450a684c1f61b69bcedb64de3a2e45056",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.clean.arch",
  ],
  // RM9.21 (was 9deb641d)
  [
    "cfbc45c05a6517c18c3ba4b2a2935a90cc6c808601e13645fc2974ce644ee09d",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.arch",
  ],
  // RM9.21 (was b77b5045)
  [
    "b995526267b6ad37d17b003107a65aa04f3be676f4019ef9a5f415150799c48f",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.clean.arch",
  ],
  // RM9.21 (was 39b7e463)
  [
    "f836015ab6e4c77e3b0c7b9b5663940f8557dd6edbc23fb01e0d0a24b3a6223a",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.arch",
  ],
  // RM9.21 (was 78803846)
  [
    "24b6a94cfbc748d97f9432597e25ca7d4b977213149c499ee0a7da32b032bc79",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.clean.arch",
  ],
  // RM9.21 (was 6fbdcef6)
  [
    "6e4306ceb7bdd7514d296a600562308901a53230063bcaa5679111f6eab36aad",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.arch",
  ],
  // RM9.21 (was d596aa76)
  [
    "7e7b546135fe768501d111b986647cf707dc4e1fdc281eb19e1cd354890be49d",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.clean.arch",
  ],
  // RM9.21 (was cfa3ced0)
  [
    "765db53fa8c91f6b3e69f9d68f072f773399a10e32730c43786b4ca27a8d0e70",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.arch",
  ],
  // RM9.21 (was 3f09b784)
  [
    "b67174c9033f9a841637d0ae1c2acc1247cc1ee23bd3c4d23502fe70b14f4031",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.clean.arch",
  ],
  // RM9.21 (was 344d20b5)
  [
    "acdf468e471b487882f5405cedbb12a7592ddfc3ee23c63b07bf7416e0e4bbe5",
    "generic",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.arch",
  ],
  // RM9.21 (was 2c8dbc7b)
  [
    "1b4d60a5914fe01b24f9e40215bb40aaec088b26ab792687a041cce57b1ed7e6",
    "generic",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.clean.arch",
  ],
  // RM9.21 (was 43821453)
  [
    "2b38a7d006fa6b6ff33d5f6f89262d78bdbf7f3c63af872b89ea8fb33cc81366",
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.arch",
  ],
  // RM9.21 (was 66b64b5e)
  [
    "70cdd1fb2787dcf031d9a04151f3ed59ab6c166e5c148a06b32c1cf55aa2588a",
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.clean.arch",
  ],
  // RM9.21 (was b9bbca24)
  [
    "2683778c2768441a329783707609d8d12376c71f7dec1352f677945bd2ffbd1f", // CV11 (was f97dcb69): W_HOB_NO_LANDING registered
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.arch",
  ],
  // RM9.21 (was b5e8855c)
  [
    "f58fe54779d8f2e0ca2358adabe530437d2212fa01e9b487790807af477ab370", // CV11 (was 503c11bc): W_HOB_NO_LANDING registered
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.clean.arch",
  ],
  // RM9.21 (was d47b8034)
  [
    "8a7c6f4f29fc126ed4db4f474f626f2cc58e548428b3779db5ce0db71ec4e6ea",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.arch",
  ],
  // RM9.21 (was e7e5e98f)
  [
    "e3223c83c15a22f46c400ecee6f008aa22015d88114be6c0a143f0447a2e7248",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.clean.arch",
  ],
  // RM9.21 (was 368d0ef8)
  [
    "e3cf93455e9a79214dd7fa1a605dc0451852fe12e2577489aa515d58f9871bb0",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.arch",
  ],
  // RM9.21 (was 6280dcf4)
  [
    "b3ecca7503c1dc440fb3e5fcb0c2df2e736a4f7d9461a3ff9ba0a2d41ad931b2",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was 58c07ae2)
  [
    "6ed116362f66e8433e73da979735048440e429b9d7d6e1b5a53ef3c3cacd60cf",
    "generic",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.arch",
  ],
  // RM9.21 (was 920ea0f6)
  [
    "64b49e1ce87da5cd5122408f9cf9a4f0d506f65618cc97ad74637ba20110785a",
    "generic",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was aa32368c)
  [
    "17dcf5682e4d29f3abb7c5a12d235f54a9ec739ecf0f2fad02c7779d1fcd42f3",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.arch",
  ],
  // RM9.21 (was 84df7a61)
  [
    "9fc190191ac70d126f3e23a8c856ff89b95e80aff5393f54ece5e55fce3a7002",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.clean.arch",
  ],
  // RM9.21 (was 047cab51)
  [
    "7cfceec3bbd493ef277a113f661c019a9c9f4eb2ce3aee58fe01ecd917f28d23",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.arch",
  ],
  // RM9.21 (was 2ace1265)
  [
    "d3f0f388f544b27171cdc672d4a1c39c0d19029b7e32f6463b315c872f10ea24",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.clean.arch",
  ],
  // RM9.21 (was 4bd59a97)
  [
    "1f7bfeb0a1d2c1ad7da5b03418ad97f48b74319432259e1565aa5f9c96d49c83",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.arch",
  ],
  // RM9.21 (was e42815f8)
  [
    "1ebbd2e40a7ed840a20a9f766abe53a50b6b6d336af9ac2556fe3d3fec27e3be",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.clean.arch",
  ],
  // RM9.21 (was 0de991b3)
  [
    "2bbbc0ac72da2cc2cebebf311cacf5742ee4a69ab80e434dcbc7c1c1e758f955",
    "generic",
    "test/defect-corpus/space-not-enclosed/bath-open-side.arch",
  ],
  // RM9.21 (was b65011c1)
  [
    "a41a935701b570543dd413b3d29214eda1b1ae052bd3f98e3529f01e2b67d02f",
    "generic",
    "test/defect-corpus/space-not-enclosed/bath-open-side.clean.arch",
  ],
  // RM9.21 (was e0a33359)
  [
    "d9ec9f0b8bcbfb591fd95a2bea65c8e76c8c553e2f47979d106c7d9dbddd2af3",
    "generic",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.arch",
  ],
  // RM9.21 (was e1fab8c1)
  [
    "82be83d4e3f96d83a0cd8d9aec9bea6cc0654ce004f37d9f32f10b6e04d90623",
    "generic",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.clean.arch",
  ],
  // RM9.21 (was 1b49a8ad)
  [
    "dac88341c46db53d0af7677e582faa5c6b4fe5cf61825435586ac48a349c9887", // RM9.510: a free wall end stops on its last point (was c00b0e68).
    "generic",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.arch",
  ],
  // RM9.21 (was 5599fbc8)
  [
    "50c546cf3e68bebfc588a9a32202e513bb11889018f11bc1bbc206c5fac2723c",
    "generic",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.clean.arch",
  ],
  // RM9.21 (was 54d3a530)
  [
    "40361273172af8a148dac926b75e1491ad679ecb6243e7df9b22c1bc2ff30463",
    "generic",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.arch",
  ],
  // RM9.21 (was 6446574a)
  [
    "79d9e10fd39649ea9ee8745d91acc20800fa9daac5cd0c361ea943acb25bf3e0",
    "generic",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.clean.arch",
  ],
  // RM9.21 (was 9fba4e08)
  [
    "84088cffca9fb09a556b40e831ce362470a799923fbf6c7b5faff24e921179ec",
    "generic",
    "test/defect-corpus/space-not-enclosed/room-past-shell.arch",
  ],
  // RM9.21 (was 5599fbc8)
  [
    "50c546cf3e68bebfc588a9a32202e513bb11889018f11bc1bbc206c5fac2723c",
    "generic",
    "test/defect-corpus/space-not-enclosed/room-past-shell.clean.arch",
  ],
  // RM9.21 (was 73b0548f)
  [
    "e49c9533aa7d2c90fa33d39ee9b75479122a17cbe90fb0e35cc3fb5fad99c73f",
    "generic",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.arch",
  ],
  // RM9.21 (was 9db07da3)
  [
    "0c8c21762e8000020924694ac61f3099581b9e4aaa1d9ef3353a3a00501def83",
    "generic",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.clean.arch",
  ],
  // RM9.21 (was 9cd1a55c)
  [
    "6bef1f84936755879ca8bf801343af8e6904d537d52f725642f15d580d152911", // RM9.510: a free wall end stops on its last point (was 143379e4).
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.arch",
  ],
  // RM9.21 (was 75122d90)
  [
    "deb736d629aeff16a03cc4a8bb14f2f0714a8df0163e86be3368761b41f4936e",
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.clean.arch",
  ],
  // RM9.21 (was ffb6de62)
  [
    "f43f4d45578537294c65ba338d1dae902b15a3c3b7d7c45bce1a32bb2f6bde33", // RM9.510: a free wall end stops on its last point (was fac529b9).
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short.arch",
  ],
  // RM9.21 (was 5599fbc8)
  [
    "50c546cf3e68bebfc588a9a32202e513bb11889018f11bc1bbc206c5fac2723c",
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short.clean.arch",
  ],
  // RM9.21 (was cde57022)
  // RM9.347: bed-head warning added (was 125bc09e).
  [
    "251024d9fa5d34fa75b8d74b1add920e5f2f6b8acb2217fc5c3ec85f0afc3b2f",
    "generic",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.arch",
  ],
  // RM9.21 (was 0aa06415)
  // RM9.347: bed-head warning added (was 794a5357).
  [
    "2e7b9127cfdca6d0cefed53a475310452f57e88df47d1e4f5ca1821b57a17a46",
    "generic",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.clean.arch",
  ],
  // RM9.21 (was fb9d9fd7)
  [
    "fcf0995cda3e72d2a986facc1d665d5c6f338514a4a965acf05172f08711d0e9",
    "generic",
    "test/defect-corpus/stair-safety/door-onto-flank.arch",
  ],
  // RM9.21 (was 0829dfe6)
  [
    "6c011d76ef920805ce99ae860f568bd2118c93fc12ad077b27af78681e885c80",
    "generic",
    "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  ],
  // RM9.21 (was d6e32d3a)
  [
    "44fa8b5a499c973655a2a875f8101b67b9074abaabd0602dadf91230a1651ab9",
    "generic",
    "test/defect-corpus/stair-safety/foot-against-partition.arch",
  ],
  // RM9.21 (was 1d723607)
  [
    "92d673de92fd608587400d76c7d5615a02c15605d105a6fa03cf9e758c853358",
    "generic",
    "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  ],
  // RM9.21 (was 5c53f1b2)
  [
    "f3a7088a0570ccd50c09f0eae44851b383d1b15690791e9e98087000191b7e9c",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  ],
  // RM9.21 (was 953654d3)
  [
    "3b2cdc091158cd22dcfdba62653be7d871a8fd909d1aa6b07cab57abf09e5d94",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-flight.clean.arch",
  ],
  // RM9.21 (was 976fa98b)
  [
    "30530bf8b8506dcfc00cab684bd3355942bd273e4cede058b2654a0d4716b66c",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-landing.arch",
  ],
  // RM9.21 (was b40d734b)
  [
    "5a3f0562778c8bc9f46bd510f8bf88ba63766a874ced82338a9ebe55368f2b26",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-landing.clean.arch",
  ],
  // RM9.21 (was 3293bac9)
  [
    "e7edbf89d9a183feda4b3573119aab9850d38e16d1ab9d2f741b459f8f33e577",
    "generic",
    "test/defect-corpus/stair-safety/head-against-wall.arch",
  ],
  // RM9.21 (was faa418f7)
  [
    "3198202c55acff7619d86ad66e0c73980d75f9befc9d28097290222e63dcf2db",
    "generic",
    "test/defect-corpus/stair-safety/head-against-wall.clean.arch",
  ],
  ...transferRows("generic", [
    ["next-flight.arch", "d655c5f42d159edc20772404a6a798b920473c341ce30527fb08785a043407a9"],
    ["next-flight.clean.arch", "fc3280cc2a74708b521cfb953025e7fe12d1d7cbac8ce0aa7409de4d5de05fdb"],
  ]),
  // RM9.21 (was af2717f3)
  [
    "7c2a5da3ebba2817eb519a0be62955bed536cb1f3bd5ffc607cca225030028c9",
    "generic",
    "test/defect-corpus/stair-safety/no-void-at-head.arch",
  ],
  // RM9.21 (was d74dfc8f)
  [
    "f9d97c535c03d6006c9f72ff2d6d59345e524eb82b232d23f5b023fe303be982",
    "generic",
    "test/defect-corpus/stair-safety/no-void-at-head.clean.arch",
  ],
  // RM9.21 (was 8f181586)
  [
    "6a117579087ad2c1dd572eb044b4e4869cc6d1c336fb12262c0e901b36d56a74",
    "generic",
    "test/defect-corpus/stair-safety/riser-too-high.arch",
  ],
  // RM9.21 (was 776b1862)
  [
    "1b9d1440b341b72f1ef8debf0d0d688bf3947fcae8f4ce35e0f9a20e49477a66",
    "generic",
    "test/defect-corpus/stair-safety/riser-too-high.clean.arch",
  ],
  // RM9.21 (was 3af72f3e)
  [
    "f8f7176db41de1dcf655debd210c71d62bceb4e3851e80d05e621b0a831e7584",
    "generic",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch",
  ],
  // RM9.21 (was faa418f7)
  [
    "3198202c55acff7619d86ad66e0c73980d75f9befc9d28097290222e63dcf2db",
    "generic",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch",
  ],
  // RM9.21 (was 36253ee0)
  [
    "8637348c537130ec0a7684f1349879148dedbb8d6b0f764af91103ccc60ca97e",
    "generic",
    "test/defect-corpus/stair-safety/stair-too-steep.arch",
  ],
  // RM9.21 (was 776b1862)
  [
    "1b9d1440b341b72f1ef8debf0d0d688bf3947fcae8f4ce35e0f9a20e49477a66",
    "generic",
    "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  ],
  // RM9.21 (was cbef4102)
  [
    "5648e29059e3a1db38c6239ff7d013989eacc727f046879649abd4899c51da8b",
    "generic",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  ],
  // RM9.21 (was 9f25e363)
  [
    "ce847623e74016f014dcdeb9f98c614449dd0316823bf451af5ad8205f140c55",
    "generic",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  ],
  // RM9.21 (was cc2e0ba2)
  [
    "aef8ddebc503ab4d8bd42b6d51e63565074cfbf44feb2e2b770d3dd229157f42",
    "generic",
    "test/defect-corpus/stair-safety/swing-over-stair.arch",
  ],
  // RM9.21 (was 9e06d57c)
  [
    "c76b57e9f3ee41863d65225e1032a144be3ed75bc548f2a91fcf0862a6650043",
    "generic",
    "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  ],
  // RM9.21 (was e42b6356)
  [
    "3619044898b114ea45e40de23d3dc571b7da464704b31de6795bb143dfbab753",
    "generic",
    "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  ],
  // RM9.21 (was 7af76228)
  [
    "0e7fa04092e60a4dc97c7045cf16757ad02e515acc91b77f1c45051744975525",
    "generic",
    "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  ],
  // RM9.21 (was ee4f8588)
  [
    "2ad1a0356fa316fe6dede3223339f2f4768193022f108f4efa1380ddef23d3ad",
    "generic",
    "test/taste-corpus/r11-kitchen-off-hall.arch",
  ],
  // RM9.21 (was 531b0458)
  [
    "ffda7c8bfd81ddb9f8b225d68615be1dea0500949c8ec0bf82034f9ac6c41b93",
    "generic",
    "test/taste-corpus/r11-kitchen-off-hall.good.arch",
  ],
  // RM9.21 (was 0c611322)
  [
    "15a20da3bd3f4bce838155463484623ce64b929e41faf8462499d9920381fb22",
    "generic",
    "test/taste-corpus/r12-single-aspect.arch",
  ],
  // RM9.21 (was 457fec73)
  [
    "cd8c87c6ee5ec680470ffbca7dc8f9bbaf8e871e08a69fd0b38fe07d43bc1c4c",
    "generic",
    "test/taste-corpus/r12-single-aspect.good.arch",
  ],
  // RM9.21 (was 322f992f)
  [
    "e06d7b4282b4a623f5c8125c46888b2c6a18bfcef72cccd4c437de28f4d33cd3",
    "generic",
    "test/taste-corpus/r14-living-off-to-one-side.arch",
  ],
  // RM9.21 (was a5c07213)
  [
    "20755fdc0ba3dd0a10847e71811930ed5e172bcde6d81562cb8595e7ca670189",
    "generic",
    "test/taste-corpus/r14-living-off-to-one-side.good.arch",
  ],
  // RM9.21 (was bc4731b4)
  [
    "feb0b50b7820f3fef08df13cf1696ea4637dc61e1c9cf1bc727e4633c7ba24a7",
    "generic",
    "test/taste-corpus/r15-bedroom-off-living.arch",
  ],
  // RM9.21 (was e5960d7d)
  [
    "e2875543e1475866d63e11117bd13dcf05295645fcd70cc3d382d36c48bfe236",
    "generic",
    "test/taste-corpus/r15-bedroom-off-living.good.arch",
  ],
  // RM9.21 (was f628c9a0)
  [
    "3a0ff2a448bf7b1d204199036332036dc23ca7d9439458ed0d8a719cea60eae9",
    "generic",
    "test/taste-corpus/r16-door-mid-wall.arch",
  ],
  // RM9.21 (was d75683a5)
  [
    "51bae0b08365c413e8c25737465cc25327b0221cfe0a6728e0e9d280b99d4bfb",
    "generic",
    "test/taste-corpus/r16-door-mid-wall.good.arch",
  ],
  // RM9.21 (was 37be4372)
  [
    "48b57dc919aa06c3882dfdc2d0770fdc5cdc539b92e6babb09cf8dcd8312dfa6",
    "generic",
    "test/taste-corpus/r17-staggered-partition.arch",
  ],
  // RM9.21 (was 4d04a7c6)
  [
    "1e77f36d0faa0d49d56610e291506dfd729abc331673c3087153ec039c2f624f",
    "generic",
    "test/taste-corpus/r17-staggered-partition.good.arch",
  ],
  // RM9.21 (was a2fcc8e8)
  [
    "636aa0a725583dd3ab1802f0124c698fe7253f18da5530500588b86b872f30f8",
    "generic",
    "test/taste-corpus/r18-l-shaped-bedroom.arch",
  ],
  // RM9.21 (was e4b12b17)
  [
    "d8b1b651dc95b3af2792a264c40290da18bb619788f424282f0160e85138a67e",
    "generic",
    "test/taste-corpus/r18-l-shaped-bedroom.good.arch",
  ],
  // RM9.21 (was ef88e307)
  [
    "d7e32bdb09436b165949c4b7006263e7fd1274f5ca68f6795d124760521d19af",
    "generic",
    "test/taste-corpus/r20-bath-off-the-stack.arch",
  ],
  // RM9.21 (was 6c7dbbbc)
  [
    "741b064d3837e5c4b54e9d5be5f61a4d18c4ab336060d6eb8a9a38b88445fe0f",
    "generic",
    "test/taste-corpus/r20-bath-off-the-stack.good.arch",
  ],
  // RM9.21 (was 61558308)
  [
    "cdabd7814a1f62fb6f18a461eb5cef105df94b091cf996a5b435a2f8332265da",
    "generic",
    "test/taste-corpus/r3-living-behind-corridor.arch",
  ],
  // RM9.21 (was 7345e82a)
  [
    "52b1de3e7785c173a64d244a095915df2037761618e2e72bcb0c1ba3675a14b7",
    "generic",
    "test/taste-corpus/r3-living-behind-corridor.good.arch",
  ],
  // RM9.21 (was be7a935f)
  [
    "fcfc9d854a845dd51f509f142e759b2e1823b803c2482a2b0b944bd74a3097f9",
    "generic",
    "test/taste-corpus/r38-door-into-kitchen.arch",
  ],
  // RM9.21 (was ab2a3255)
  [
    "d6341decc52d9d5448d8d912387bb729d6ea40e12dc03ce84e8d0f4df0c1fd1d",
    "generic",
    "test/taste-corpus/r38-door-into-kitchen.good.arch",
  ],
  // RM9.21 (was 7b28cef2)
  [
    "d9d6a73c204eb842d4703fafe92032b42e604f534f9ba1f9ab55616d3dcdc78d",
    "generic",
    "test/taste-corpus/r38-door-into-living.arch",
  ],
  // RM9.21 (was 976b723a)
  [
    "64c0502f9d98f379dccb274ad9c2804c6596c59eb9508f9e02ee1ff95b45fb15",
    "generic",
    "test/taste-corpus/r38-door-into-living.good.arch",
  ],
  // RM9.21 (new row)
  [
    "d6341decc52d9d5448d8d912387bb729d6ea40e12dc03ce84e8d0f4df0c1fd1d",
    "generic",
    "test/taste-corpus/r39-equal-bedrooms.arch",
  ],
  // RM9.21 (new row)
  [
    "941e1fc2c5a3a40e11469227695c3411d4360cdd32bb7c1aeddca4420fe64507",
    "generic",
    "test/taste-corpus/r39-equal-bedrooms.good.arch",
  ],
  // RM9.21 (new row)
  [
    "44c6611ea5745958288244baf14d35b5575d4426c87f1fd34e832a78f0d98efe",
    "generic",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.arch",
  ],
  // RM9.21 (new row)
  [
    "d62390744889209ab1be24d88dc60d6e099ae49553fccaba505fa19485531357",
    "generic",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.good.arch",
  ],
  // RM9.21 (was 78277677)
  [
    "c3aa1fe551e44db168660e34fef9e19b0e929d7b1b94b85dac52a5805272b2ef",
    "generic",
    "test/taste-corpus/r6-bed-in-kitchen.arch",
  ],
  // RM9.21 (was 3200a9c0)
  [
    "5b6dcd833c576dcbd0e02aeec1343bc01efcc55ec28713a514f7b7dafaf0124b",
    "generic",
    "test/taste-corpus/r6-bed-in-kitchen.good.arch",
  ],
  // RM9.21 (was 7d73c4d9)
  [
    "214cc52008c9d770801f48b4f0ec5d4213192a780f1d6d6fe1b23bb8e652b6a6",
    "generic",
    "test/taste-corpus/r7-small-window.arch",
  ],
  // RM9.21 (was 9473aa69)
  [
    "5541261cb151cbf5b731495d1e426bf0078218ddda459c7a47d8cf73b3e33047",
    "generic",
    "test/taste-corpus/r7-small-window.good.arch",
  ],
  // RM9.21 (was 379e924e)
  [
    "0a1c47d010370489b9dbfd2155b5c28b0f61df6501aa15aabde8402e6b09e384",
    "generic",
    "test/taste-corpus/r9-long-bedroom.arch",
  ],
  // RM9.21 (was 57f3b9b3)
  [
    "25d8b182b0b4fe32e7066e293649bec532129dc77704663e178f3afb71abeaa3",
    "generic",
    "test/taste-corpus/r9-long-bedroom.good.arch",
  ],
  // RM9.21 (was 8236b731)
  [
    "bbdc28ddbd61e4cf537460b645b19dcdf409b029f400d581c545003a6060ac82",
    "cn-residential-advisory",
    "examples/accessible.arch",
  ],
  // RM9.21 (was b90ea467)
  [
    "ca66d21241346f70a11c4aea8bd4500caa9bf4549e232d2460c70e40d97f3e0e",
    "cn-residential-advisory",
    "examples/aquarium.arch",
  ],
  // RM9.21 (was cd9d4c2c)
  [
    "3b79fcff87f506890befef2eb54e30e39bd64f345bdabb14af1a1ca6d9feb519",
    "cn-residential-advisory",
    "examples/attached.arch",
  ],
  // RM9.21 (was b9346c33)
  [
    "aefb341b2ad97357e7a1840b86e1188191830758177c263335ce61e8d40e6acb",
    "cn-residential-advisory",
    "examples/bungalow.arch",
  ],
  // RM9.21 (was 77a5be71)
  [
    "68d7c5154809cbe4cecdaa7097d2418544b90ad6c23b48016048b57d17f9e10e",
    "cn-residential-advisory",
    "examples/classroom-block.arch",
  ],
  // RM9.21 (was 9771cbf0)
  [
    "cc8647032de248d83ba49332d8c18d854ff4fdd1cb1b42e59209d3ba85d55acb",
    "cn-residential-advisory",
    "examples/clinic.arch",
  ],
  // RM9.21 (was ec14d7d2)
  [
    "19a7f2f183970211d2fca1582aa745ee1d37513ef078d705c099d6a5519e9d03",
    "cn-residential-advisory",
    "examples/corner-cafe.arch",
  ],
  // RM9.21 (was 685ec467)
  // RM9.659: R3, R14 and R38 only add the courtyard inference note. Scores are unchanged.
  [
    "6a531b6a8805a05d8bd8d490bc71c2a2800cb0419dc2d20c2ed79b4d924a5e83", // SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 4965f56b); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was f4579c0d); RM9.613: a door onto a walled-in court is no entrance (was f4579c0d)
    "cn-residential-advisory",
    "examples/courtyard-family.arch",
  ],
  // RM9.21 (was 8617a667)
  [
    "7e130ce28b3bde5083dcda79618bc9ec1bab1ecb3c2a1c59c952620e6efe3ba3",
    "cn-residential-advisory",
    "examples/courtyard-house.arch",
  ],
  // RM9.21 (was 23383644)
  [
    "02e8641665d9f638a11a826391757e95fd9dbf91abd73fcb64be3c0bfe4bebd5",
    "cn-residential-advisory",
    "examples/furnished-flat.arch",
  ],
  // RM9.21 (was 5c0fe6af)
  [
    "25d6e760febce57f7342e176dbb8c4781aa95a95b720d1698eff9dec1d6d5073",
    "cn-residential-advisory",
    "examples/gallery-l.arch",
  ],
  // RM9.21 (was 1590afa3)
  [
    "38ff0f2ed27a0f246b5dc8674bfc4c02da4bc786473569acf06c9c3c44a5db0a", // SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was 5f0bee61); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was e062d4a1); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 5f0bee61); SR7.1 (was e062d4a1; chains stand off the building, not the ground)
    "cn-residential-advisory",
    "examples/garden-house.arch",
  ],
  // RM9.21 (was e81c5691)
  [
    "b19886ecf981e1622a32143f884d517f0ab69d2a95346a028187cde3a12705ea", // RM9.41 (was 97d75063): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
    "cn-residential-advisory",
    "examples/garden-loft.arch",
  ],
  // RM9.21 (was 15bef8cf)
  [
    "b98bfd2267af1af16d3f103f609cda212d014ddb8a81faf9d5b27abaccb9f194", // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 8515dd7a). RM9.510: a free wall end stops on its last point (was b98bfd22). RM9.41 (was 780145f6): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
    "cn-residential-advisory",
    "examples/hexagon-pavilion.arch",
  ],
  // RM9.21 (was bc1c7715)
  [
    // RM9.936 (RM-D487, was 96be813b): hillside-villa's garage is 200 mm short of two bays and says `expect`.
    // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was fcf0eb53).
    "92187c44dd533dbf17558364a7477f9e3ecc26a8cfb76d6804f88eed56cd0030",
    "cn-residential-advisory",
    "examples/hillside-villa.arch",
  ],
  // RM9.21 (was b192f29b)
  [
    "4abef3124030f776a579e9654e2461537e0bb6af30dfd18a7662c8afa1cf6ea2", // RM9.41 (was 19b05a9b): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
    "cn-residential-advisory",
    "examples/imports.arch",
  ],
  // RM9.21 (was 189afe25)
  // RM9.347: knob-flat bedroom window moved to the right wall (was ffdc5a04).
  [
    "ea2dabe7227cfed364dacee3a18cf7d3a5b3f61da9b46b6188790904fe89af5b",
    "cn-residential-advisory",
    "examples/knob-flat.arch",
  ],
  // RM9.21 (was 306ec05c)
  [
    "a29e9a5b5b70754bcfb79ea16ada3e6af81d17ee164c3b970119abe9b1050856",
    "cn-residential-advisory",
    "examples/laneway-house.arch",
  ],
  // RM9.21 (was 044f9cc1)
  [
    "cc7e1f53c52b16c69d31cbf7170612d7feb6a24f1b15e342d3da75a94a647769",
    "cn-residential-advisory",
    "examples/library.arch",
  ],
  // RM9.21 (was 19b7733d)
  [
    "dfe94284b8712a6c37fe35896516fa7a06a368cf1718f37644cc6ec3980c2e89",
    "cn-residential-advisory",
    "examples/materials.arch",
  ],
  // RM9.21 (was 5ee52dd0)
  [
    "ce5fcfff2260abfb70cc0f8bb65a6ebc18a0f60d8659b42db87c87aa5657fa1e",
    "cn-residential-advisory",
    "examples/museum-wing.arch",
  ],
  // RM9.21 (was d34b3e83)
  [
    "fb10565a99eb1b4f1fe76141cde3daf7a5295e9155b77ae45cc26a7087c9b7dc", // RM1.3c: museum-wings' two main leaves are one doorway (was c993ef57)
    "cn-residential-advisory",
    "examples/museum-wings.arch",
  ],
  // RM9.21 (was 9344dfc2)
  [
    "62bc4ddba3654871022d6fc226926cc52388eac2d32210efd1d391ebdec23b67",
    "cn-residential-advisory",
    "examples/museum.arch",
  ],
  // RM9.21 (was 8667701d)
  [
    "b30089e04ffc62f510ccbd5f680433fa87e3c6b371cc69a442652c2255bacc0b",
    "cn-residential-advisory",
    "examples/one-room.arch",
  ],
  // RM9.21 (was 0eef3566)
  [
    "4f61be59610f1131f24657623eff889d6746953cec9d0e35920c403b95800393", // RM9.41 (was 75ebe1ac): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE); RM-D228, RM9.124 (4) B (was d976f4aa): the example declares `paper A4 landscape`
    "cn-residential-advisory",
    "examples/parametric.arch",
  ],
  // RM9.21 (was 80225990)
  [
    "3d205acd146598d3ec5c82426f10664dd35c46c8bdf72e3eb8e83490b94f8b90",
    "cn-residential-advisory",
    "examples/practice-office.arch",
  ],
  // RM9.21 (was 5a4ebfc6)
  [
    "f65d69f2c1bbab15e2bcaba17f011b1dafb0a95468d86493670a172e8917e677", // RM9.41 (was 83cf6100): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
    "cn-residential-advisory",
    "examples/relational.arch",
  ],
  // RM9.21 (was 6394b2c1)
  [
    "60b935dcb3ba3ee15326b706d34165568bddd22efd793e520080af9475842bc7", // RM9.41 (was 5c0226d5): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
    "cn-residential-advisory",
    "examples/remodel.arch",
  ],
  // RM9.21 (was 7d70296a)
  [
    "32f3e2010c3c24903b71a7dd4ab1bfd8ac09855217236a2cab67b309239a21f6", // RM9.949 (was e66101c9)
    "cn-residential-advisory",
    "examples/sheet-notes.arch",
  ],
  // RM9.21 (was c76c8b9b)
  [
    "7ad08d16695638e85f58349c11d4441f1d8f948c33dc9dc5839aaff7fcb37d11", // RM9.41 (was 391fadbd): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
    "cn-residential-advisory",
    "examples/studio.arch",
  ],
  // RM9.21 (was 3103d61d)
  [
    "762967d2c573f8a4de7ac4dd19deb5d735c621d7cefdc7ab8bb87d9b441c1096",
    "cn-residential-advisory",
    "examples/terrace-row.arch",
  ],
  // RM9.21 (was 8b8eebe5)
  [
    "1442e6bb7fc2431d17594ddb60ed457532d9db7e096e1ad5cbfd07240e184ccc", // RM9.41 (was 8a9e8b6c): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
    "cn-residential-advisory",
    "examples/themed.arch",
  ],
  // RM9.21 (was 5dbe796f)
  [
    "d5824c1ebcd230fd17d9711f5706c516e87c27e3137ea85a4290dd512506162b",
    "cn-residential-advisory",
    "examples/tiny-house.arch",
  ],
  // RM9.21 (was 8b1daf2f)
  [
    "0cab279ed54dbf4fde7bc3de193394b7f305752f1ac58170e611828b3a18ffc8",
    "cn-residential-advisory",
    "examples/townhouse.arch",
  ],
  // RM9.21 (was f417439d)
  [
    "108fdd1d7d78db1b49fb7af2855c66bb320e94023caa5d06708c5eb0b982b9b7",
    "cn-residential-advisory",
    "examples/transit-hall.arch",
  ],
  // RM9.21 (was fe22df50)
  [
    "e39b9ec699aab06d0b2311bf41fed8e6c9f214fe9a4a4f1e89732131f116423b",
    "cn-residential-advisory",
    "examples/turning-stair.arch",
  ],
  // RM9.21 (was f6d70f74)
  [
    "97afd44a5cfee1db5c1b4370e68e5df977e2fc25848faf583e0427048cfb2a86", // RM9.41 (was 426f74e2): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
    "cn-residential-advisory",
    "examples/two-bed.arch",
  ],
  // RM9.21 (was 723b42d2)
  [
    "95c83421e4542e606d65655e8c341688ecddb519e4bce86bc70c49e36dcd43c4",
    "cn-residential-advisory",
    "examples/two-storey.arch",
  ],
  // RM9.21 (was f4bbbcbb)
  [
    "7e057c9d43ff3fb3cd4b79ec3bc808ce00ded014dddaf173febe53ab9dec7ea8",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.arch",
  ],
  // RM9.21 (was f4bbbcbb)
  [
    "7e057c9d43ff3fb3cd4b79ec3bc808ce00ded014dddaf173febe53ab9dec7ea8",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.clean.arch",
  ],
  // RM9.21 (was 59bdc8f7)
  [
    "3ff2c61a25b106dd8f34d082a379cb6abb6acb9668cea83a208a3371f4b56be2",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.arch",
  ],
  // RM9.21 (was 7fb4911a)
  [
    "4d5917335e25a1479f29d8a36279294e5fdd7d34bc9af7237af0c8d2660c9a78",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.clean.arch",
  ],
  // RM9.21 (was b1e1b7a8)
  [
    "f11e213bd2a66105148779a6ef4f498af652fcf8bc5bb94289d62874a04d8df1",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.arch",
  ],
  // RM9.21 (was 814dd3c8)
  [
    "e0752f6385fac701fc0d6107ceda6bc25d4925d9b684e63eff68ca180735bcfb",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.clean.arch",
  ],
  // RM9.21 (was 19a9ffbd)
  [
    "6dfe68fede62a0987d738dc5969f728428baab7ef3f579d5b5d1f0260a3dcdc5",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.arch",
  ],
  // RM9.21 (was 251a9709)
  [
    "6a925c9759f80e4a331f04b1072309b819af0a1e0284997b427f1e7b3e3fa4af",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.clean.arch",
  ],
  // RM9.21 (was e0631a5d)
  [
    "5e5a54e004de3c39ff095fc5c947d95093705439d7f5899e3ccb8403d0ad6f8e", // SR7.74c: lint() reads the `R` call-out's line through the label (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was caa2f5a6)
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.arch",
  ],
  // RM9.21 (was 34e0607b)
  [
    "62d453997647dc0761b107db3250b1964abc0e2b78680e750232fd0e4886ac07",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.clean.arch",
  ],
  // RM9.21 (was ae57e6f6)
  [
    "71efe390c57123354200cc1babe7e392923cd7252f51c399c2e721db32183a03",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.arch",
  ],
  // RM9.21 (was d6ae9b52)
  [
    "10d850a5f0c6333b6c472a9278c256a49ad50fac24939ca463a1067e054e0ed0",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.clean.arch",
  ],
  // RM9.21 (was d48d001b)
  [
    "94e7b2c9b7314d2eba80150ab9818fc66ab2e0f0e1c5997135feb974a1d1e572",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.arch",
  ],
  // RM9.21 (was ce29b33c)
  [
    "d7d00edfcc102cbdf0633f8d92bd816b36f627b3763174cc1ca8c5c57814fe40",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.clean.arch",
  ],
  // RM9.21 (was d01ce4e5)
  [
    "d3ce38a7e6c3fbe6064c49dd55c69d5b9277562164ece53f7507cddf5167d68b",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.arch",
  ],
  // RM9.21 (was d3f23b4a)
  [
    "9a8c38330d6d21a1afb918f8793c32980dd1c6bd50de02d00d70ac25d2e4d440",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.clean.arch",
  ],
  // RM9.21 (was 5d24b6c6)
  [
    "97aac76c9796760d8d8bb70ad9efbb7760ceb407f06fa74e719749d5727ec66d",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.arch",
  ],
  // RM9.21 (was e4e79ac4)
  [
    "45bd3a993b70817d01140db3b320152a4953d0b178380be4b927d74e9aa9ab7a",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.clean.arch",
  ],
  // RM9.21 (was 66e1e919)
  [
    "2429bd3318dbe4bae504a5a0a2201906fa2df5cb8bd4252c6d6f9be0ca943540", // CV11 (was 5d5fbaf4): W_HOB_NO_LANDING registered
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.arch",
  ],
  // RM9.21 (was 67746d0f)
  [
    "22957ee8e5799b8b9a1a505da93c2ede4bc67b3c0d00cee82f30ad0699e48cc3", // CV11 (was eb818d72): W_HOB_NO_LANDING registered
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.clean.arch",
  ],
  // RM9.21 (was d6c43bb5)
  [
    "00c9124380e67020f079ab93e402a733ba14e92cbb64fbe114daf20d4689239c",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.arch",
  ],
  // RM9.21 (was e59ec7ba)
  [
    "42f761cf3bb745f8d12c51c325b39d3a3de27d8e0fb860940f869389208cbf77",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.clean.arch",
  ],
  // RM9.21 (was 5f881f91)
  [
    "061602e0c642a3b1153e44b21dd03fa51e782c0ee1c6d7f65a2b690e1cae3ff7",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.arch",
  ],
  // RM9.21 (was a5d85c70)
  [
    "6efb355277f8640080f79ada259706818d2aefb18750877e91ac2031a3ee86dc",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.clean.arch",
  ],
  // RM9.21 (was b844f8a4)
  [
    "275c61b9a266a25052af1b32b09e4c5d05d1963169adbbc03a0b24221d7c2041",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.arch",
  ],
  // RM9.21 (was 0dd41257)
  [
    "1d249066eb7dc2b1eb102746ec67fce65421b3387d30c4eab3cc618e3ec9ea3c",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.clean.arch",
  ],
  // RM9.21 (was 7ed2ace9)
  [
    "84f6777b4ea36e30f7841c4b01ea1c70d3103100a8b5bbb18b4bfdf2cfe228d8",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.arch",
  ],
  // RM9.21 (was 48e3edcc)
  [
    "33d68c4a476ce7e750e54b74339e1e95aa29acbfa8aab5f794bdbef76927d00d",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.clean.arch",
  ],
  // RM9.21 (was 6dbd1b2b)
  [
    "65cf8157c8def466b70d77882e58974465fc6cb6cb1e713745794bd42c5d889e",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.arch",
  ],
  // RM9.21 (was 26fe0b81)
  [
    "0d002a574d4e93638fe37f3351a029ed80a105fe90e255ae5defd68ad4c2a95d",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.clean.arch",
  ],
  // RM9.21 (was 91a654ad)
  [
    "2a839ad78c1e4680747eca32fc86430b86a8dd9e4f75da3d0dc5fc3ccf198bb4", // RM9.949 (was 7ae69cad)
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.arch",
  ],
  // RM9.21 (was 91a654ad)
  [
    "2a839ad78c1e4680747eca32fc86430b86a8dd9e4f75da3d0dc5fc3ccf198bb4", // RM9.949 (was 7ae69cad)
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.clean.arch",
  ],
  // RM9.21 (was d8714bea)
  [
    "69fb63022adb2f66bad70f0694742b2e6ee9a9379d085f95c034e9a58a5fe39a",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.arch",
  ],
  // RM9.21 (was 069726bd)
  [
    "bd99f65b7312ef2fe9dc851272c1f52881dc45d857230df8f3d2d1dbbb52c4a8",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.clean.arch",
  ],
  // RM9.21 (was a1e64b2c)
  [
    "89a594a5cfbfa33558bd55c34ea58f3e5ff1ed5957fb9a208eb54a0f669c8443",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.arch",
  ],
  // RM9.21 (was 658375c4)
  [
    "4cb35f9243ec0ac57b11d65fb9e6c6ea9ac9eacb20f7ea1e05a02e8f86de6c28",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.clean.arch",
  ],
  // RM9.21 (was 6eade615)
  [
    "0be75c60d5d66927699943367b0ea03c8de7a29563c7b65c813db94bba789fbe",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.arch",
  ],
  // RM9.21 (was 713e13d1)
  [
    "48d684ac2d7076de049d66894959b150b8a3d162828b5db1a3b7b1310fc81f51",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.clean.arch",
  ],
  // RM9.21 (was 17dc6ddd)
  [
    "57adbebde0eb17e52b0ad0bd618136b74f4de169e8863a74ec2b6dc4e7404998",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.arch",
  ],
  // RM9.21 (was c22341c6)
  [
    "3506922a61ac465285921036f74fc260a6cf4cbf90ae5f06c59ae5f6205c54e5",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.clean.arch",
  ],
  // RM9.21 (was 118fbe05)
  [
    "29dee0a8e33fca9830ed8a3baf442ff1bb17158ce09bae752a0621c2fcb23f6f",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.arch",
  ],
  // RM9.21 (was a468abf3)
  [
    "2b540579dc641cafc565fb6233881b8f561b293a2aecc1f8a0e723ee7223f4b0",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.clean.arch",
  ],
  // RM9.21 (was 89d64df2)
  [
    "6b60303300bd06079b297afc02cec45c2bd43594eb1dc14674525407a0e680b7",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.arch",
  ],
  // RM9.21 (was c36015aa)
  [
    "a495cff61d3f8d173c49f454886349357bf80b635745aa2c7a056d26084a5f7e",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.clean.arch",
  ],
  // RM9.21 (was d8b7495e)
  [
    "a6bf40f4056030fd5df978648d8859dddf7b10db3f598d96df6b613234f4e999",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.arch",
  ],
  // RM9.21 (was d09b4254)
  [
    "a90691496896c646863ae3ecf1f63176ce1587d9bf6b2c8ff284fa72b61f8b41",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.clean.arch",
  ],
  // RM9.21 (was f0d081b3)
  // RM9.923 F5, a doorway is read across its whole width (was 7fece31d).
  [
    "203461255adf22a3cb8385a7615e450cf0d6ce75e1c0d02d3529f2f5b91bf830",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.arch",
  ],
  // RM9.21 (was 841d431a)
  [
    "2bd8c080d5d04024e1248b3b69a088485e21c9ae8abbfe120fb1ab083ff03c08",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.clean.arch",
  ],
  // RM9.347 adds the low window and solid backing pair.
  [
    "dcbf01e642e7e2a6564bf99b908fb60513065e9fa55aec6270b5700256eba77c",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-head-at-window.arch",
  ],
  [
    "53cad9fe718ee8e33b70bc03df20230ee14edb13836e03a4a1ffcc8613cf6e09",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-head-at-window.clean.arch",
  ],
  // RM9.21 (was a7c4f741)
  [
    "ed94a81a21dcfcfc1301908caa19ea264226a56a16e86744d1a4763b1c069742",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.arch",
  ],
  // RM9.21 (was bedc1497)
  [
    "43756791d246bf8669716a678407c8580b3e61fc89f7d4e463647b055448ca0a",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.clean.arch",
  ],
  // RM9.21 (was 948fa9c5)
  // RM9.923 F5, a doorway is read across its whole width (was e8b5affa).
  [
    "39aecc41c6e92c9e0cfb62089642976b98c495a239a5ea046fca47e4558b2b98",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.arch",
  ],
  // RM9.21 (was 705d93c0)
  [
    "d3b07ef5f74c6e7c15ccb32703ab5b889a26e7b91cfb87f764ccde83c0e905c7",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.clean.arch",
  ],
  // RM9.21 (was 705d93c0)
  [
    "d3b07ef5f74c6e7c15ccb32703ab5b889a26e7b91cfb87f764ccde83c0e905c7",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.arch",
  ],
  // RM9.21 (was 705d93c0)
  [
    "d3b07ef5f74c6e7c15ccb32703ab5b889a26e7b91cfb87f764ccde83c0e905c7",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.clean.arch",
  ],
  // RM9.21 (was 4df3ae60)
  [
    "f9f705b9d19f01163ddcc33bedf956f5cd8fe1346314aa88b0c42b31ca6e39df",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.arch",
  ],
  // RM9.21 (was 283b86b1)
  [
    "6cc23e6b398b2b60cca2b206f706623a32e7040385d5136d899f31480be08852",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.clean.arch",
  ],
  // RM9.21 (was 1b0487f7)
  [
    "463ffea7402d48d0628c86d7ec1e330f7b44d5330ddea8d436626e249b0129bf",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.arch",
  ],
  // RM9.21 (was bf4b28de)
  [
    "b21d64585e586ef36835761c9927270b39c83370f6e5004b7e48cb526d12f1ef",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.clean.arch",
  ],
  // RM9.21 (was 59f2dd11)
  [
    "bc2faff623616f1dfa514e9bffad9bf5516957cfa44728e74344d7f1cfa45977",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.arch",
  ],
  // RM9.21 (was 6e08a556)
  [
    "a599112b4a2647f1cb10d66fe5f45c4626d59b2ba8bae5a7f7e62e80517364e4",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.clean.arch",
  ],
  // RM9.21 (was a3ba4e28)
  [
    "9245968e0d249eea5b7e6363413cef96916ce930d89a70ff242bcc5ed1cb0bb7", // CV11 (was fde302a8): W_HOB_NO_LANDING registered
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.arch",
  ],
  // RM9.21 (was 0550c7a8)
  [
    "28e10033456484dc71f760465adb1066b6a9d6e8e7111e035831373c9542a2d1", // CV11 (was 7b43db2f): W_HOB_NO_LANDING registered
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.clean.arch",
  ],
  // RM9.21 (was a43bf6df)
  [
    "426ec6b56e6a979602a9c756f530ee6b034703f9a71fd64394d9c84ac4105876",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.arch",
  ],
  // RM9.21 (was cb230d77)
  [
    "9027da2e497c175922015dfd3b25470f0e61624ab3b389b09394e0316f4032d7",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.clean.arch",
  ],
  // RM9.21 (was f766e31d)
  [
    "2248a6720d8d331bb89484ac84997dd3f050e92065465e00842865426a41a0bb",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.arch",
  ],
  // RM9.21 (was faae6141)
  [
    "81f8b1d5a364e253d0fc9ad419ec6771c6059de8f7de99d67949fb54819dcbba",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.clean.arch",
  ],
  // RM9.21 (was 1f75b5ca)
  [
    "9cb88f481379a110edffdc4688f4ee7efc6af6ac90b136c8446d98a72e06a017",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.arch",
  ],
  // RM9.21 (was faae6141)
  [
    "81f8b1d5a364e253d0fc9ad419ec6771c6059de8f7de99d67949fb54819dcbba",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.clean.arch",
  ],
  // RM9.21 (was 24dfa761); RM9.572: a hob next to a fridge has no landing, so lint gains W_HOB_NO_LANDING and W_HOB_FRIDGE_GAP's hint names the move that clears both (was 057324cc)
  [
    "f1b631a30db843a21901f4b7beeed5ddf19bffa56b1a256f13643fb75c4d8d86",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.arch",
  ],
  // RM9.21 (was 254a5b79)
  [
    "228149c1ae83d666fba62e877081b8961c568cf641923e31bdf5d3245f367292",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.clean.arch",
  ],
  // RM9.6 CV11: new source
  [
    "7ac52be0014a464838e47d6856029c1f726722ac342c6e884884bac988adc398",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-no-landing.arch",
  ],
  // RM9.6 CV11: new source
  [
    "5cff4fe4959a720e073bd37ec28478554cc93e6a022c12481d57bbb204ef2cf4",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-no-landing.clean.arch",
  ],
  // RM9.21 (was b279d9b8)
  [
    "1da723878eed2f71ae76799988422f606d65a691ebc822dc7f7487803a06b9d6", // CV11 (was 36d45bbb): W_HOB_NO_LANDING registered
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.arch",
  ],
  // RM9.21 (was ee108743)
  [
    "a3d3fc9e52920a48dd8e8008dab0bb0be9f7183cc8879e785edd9814d4153bce",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.clean.arch",
  ],
  // RM9.21 (was 9a3c25e5)
  [
    "73252fdc38416a7893c3e62085142ae35580cc7d50a3d4f763145473a994f566",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.arch",
  ],
  // RM9.21 (was 05c95131)
  [
    "de69855c758fac8481152e8d5b4d658f3e6635dd2456e70413467edec245aa97",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.clean.arch",
  ],
  // RM9.21 (was 54a8af35)
  [
    "3418a7a3b300d178dc5773bef558a376ef8530415c8605ed2ec5c009a72d42c9",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.arch",
  ],
  // RM9.21 (was bcd752ba)
  [
    "6f62ecd166ca618d07d99602d97dfd6882b71da2711f548effc03f789b68957c",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.clean.arch",
  ],
  // RM9.21 (was cf8accfb)
  [
    "6fcb829e2f90432d806acdd108c6dfeb35c78b9486f212f480f729373e11e342",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.arch",
  ],
  // RM9.21 (was 592fdb73)
  [
    "101f9c3875e0f23c1077c3da62feb8e2910c5f68ebf0b7dbb70459678ac7534f",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.clean.arch",
  ],
  // RM9.21 (was e37fedf8)
  [
    "15bf67effd0ddc43be3ca6051476dc35b719533ac0ba5c6d0afe26868f3adf13",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.arch",
  ],
  // RM9.21 (was 6bc7cb95)
  [
    "8ccce5c71196d90f190242ad67382100094f66f888a8c77d6ac992fa79f2a1bc",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.clean.arch",
  ],
  // RM9.21 (was 87fda744)
  [
    "0e09fa2a98b7c6954339531fd56a5bfe21df2f0219052f0e5047973f607f70c4",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.arch",
  ],
  // RM9.21 (was 534b6266)
  [
    "49f9c647fdc5f7a59e5adb33fd79dc728b06f3bda923c5fbe5ae0b6b2619562a",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.clean.arch",
  ],
  // RM9.21 (was 381c380f)
  [
    "e79e1c726c553b8c29611a96a539b14487963417b48a749ed493ff00067369cc",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.arch",
  ],
  // RM9.21 (was faae6141)
  [
    "81f8b1d5a364e253d0fc9ad419ec6771c6059de8f7de99d67949fb54819dcbba",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.clean.arch",
  ],
  [
    "b6ad848d1f0c756f8b15983bce13fb29d3f8ddfb740c9e266377e52cf69f23d5",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sink-opposite-dishwasher.arch",
  ],
  [
    "88b41e29b0722bcc5a7c8079e3a283afb539d039c34c4f856f7e9cfe2eaf20e1",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sink-opposite-dishwasher.clean.arch",
  ],
  // RM9.21 (was c87bb254)
  [
    "d4c79772d65d47eb80b0dd226f9174a38d3dc6e2280b08ba3141475ea19284a7",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.arch",
  ],
  // RM9.21 (was 5f28dce7)
  [
    "ce97a5874149fb34b1b14cfd306cb77bb2dd8a3a4399a4234a1fb18ecf376cda",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.clean.arch",
  ],
  // RM9.21 (was 9508bdde)
  [
    "6c550f68184dca696dca2d547487e9992fe8e8541dad387d2cf4b6a8b0b80491",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.arch",
  ],
  // RM9.21 (was 9508bdde)
  [
    "6c550f68184dca696dca2d547487e9992fe8e8541dad387d2cf4b6a8b0b80491",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.clean.arch",
  ],
  // RM9.21 (was acdeb0b1)
  [
    "69b9a9e2c7419daf78fedccbc383677f70f9a8f80bbdc47fbec0363fc3cf61d8",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.arch",
  ],
  // RM9.21 (was acdeb0b1)
  [
    "69b9a9e2c7419daf78fedccbc383677f70f9a8f80bbdc47fbec0363fc3cf61d8",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.clean.arch",
  ],
  // RM9.21 (was f54f4ee6)
  [
    "3eff231ba5cc808c492f7e5aacf26fdb68eb21972d2ec0fc23be802166700035",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.arch",
  ],
  // RM9.21 (was f54f4ee6)
  [
    "3eff231ba5cc808c492f7e5aacf26fdb68eb21972d2ec0fc23be802166700035",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.clean.arch",
  ],
  // RM9.21 (was 056b7521)
  [
    "af3323bb7564a490d1598267d5babf005a548ff8b74780a0b0ec61b2f5a6556c",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.arch",
  ],
  // RM9.21 (was d4c54070)
  [
    "43816629d43c2220cebef68af9bb055f1faa1af956a22716e08d4216d96db133",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.clean.arch",
  ],
  [
    "a1e000f312fa1ff94e924fceec7451a996f3b64c8fc143d2a58461f197e8251d",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-opposite-washer.arch",
  ],
  [
    "9adb7e57776beb8583a2698ce1349160297d65a366c7e885db32f249714055d6",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-opposite-washer.clean.arch",
  ],
  // RM9.21 (was 746adbf9)
  [
    "891a4d29e83adb0fc7a9f24cf4f06535e1868c5bb2c39761f25245875441ea36",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.arch",
  ],
  // RM9.21 (was 102621b3)
  [
    "72c8c7612cb67815af66b6be5a45e0f78b76873da302a03969d631a263e9b37c",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.clean.arch",
  ],
  // RM9.21 (was 53c0929c)
  [
    "7608ccb6e00eff961e93d507c9348e8716ee028cd443ce0274efc6156b3ebe74",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.arch",
  ],
  // RM9.21 (was 1f1c00aa)
  [
    "1486c20fbf4d91e6d37e718d6a96a102a8a235f8c9f0705845f7a95c70acd0bd",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.clean.arch",
  ],
  // RM9.21 (was 53a63beb)
  [
    "aede320957f64ea118b5ca01b6d7d4c9724706dde44a473b860bb6d09b9a9240",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.arch",
  ],
  // RM9.21 (was 85d7be32)
  [
    "d77a12684cefedf168abbebdd04162b4daea153c41d904def54ff8d5820185e8",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.clean.arch",
  ],
  // RM9.21 (was 43c63e71)
  [
    "b19d5ca34f4eb7c26b3cff4f335abab3d120a0e9e002efe109e3d14230299eb3",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.arch",
  ],
  // RM9.21 (was 8f220004)
  [
    "34f9a396861da39a730071d0fee52be96b4423f3ac2b45878c0976f4a84d63ef",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.clean.arch",
  ],
  // RM9.21 (was b57c7550)
  [
    "a6dda1e533ec47e8ef0a5d2adc807b15ce9cb1ece5de59ec1453fc2b4df994f7",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.arch",
  ],
  // RM9.21 (was 134c3c35)
  [
    "0f8b2b432e67793642fe3adfa22bcccefcf16684424710fc22b3efcef5e4f061",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.clean.arch",
  ],
  // RM9.21 (was d8440afa)
  [
    "811263dff6e287ea88a9bbcdb819afb57ec784d01ddf67b6ace3f9db67469ec3",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.arch",
  ],
  // RM9.21 (was 7812a839)
  [
    "783bc5162bd5f9d9f756e286e7b852187de4390bbf592870b880a44152807492",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.clean.arch",
  ],
  // RM9.21 (was c276d52e)
  [
    "7ca457b90948af01dc428cb97dca3c4375fd257a2b96abea1614423ab70b7aa1",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.arch",
  ],
  // RM9.21 (was 3e6ed5d3)
  [
    "e9abc4c400a52e26673291d6652636118803adb1dba8523b353280bf59bdecce",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.clean.arch",
  ],
  // RM9.21 (was 18ed27ea)
  [
    "d987c5db2121ae30b32f1e0f799f9f4ab2240d9300ab3e7f21ce6ffdd14e976d",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.arch",
  ],
  // RM9.21 (was 3165e5e6)
  [
    "8c7cd66c683ffd68b3be740ecd9f80830f71314e79ba14995c9caa6d74814211",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.clean.arch",
  ],
  // RM9.21 (was 67281a82)
  [
    "a28dc666d7a06f0801cdf109ac4574b60aa6749f623fd00bbb2c1b87c314bc0b",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.arch",
  ],
  // RM9.21 (was af78ed4c)
  [
    "b76104b0d7134c951f489861e0faaa18fabe9f084fb874c1b8f3ffef286f7c5a",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.clean.arch",
  ],
  // RM9.21 (was 527a8f70)
  [
    "f8dd19fb9016188912355ce07235643bd3ec521197012407c8698957b8100557",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.arch",
  ],
  // RM9.21 (was 6d8573b3)
  [
    "e2103382a999487391183ff1ceeb5ee6ec333c548f468aa928c353ee88992fa9",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.clean.arch",
  ],
  // RM9.21 (was 6c1ba2ac)
  [
    "90f99876f8f288a982075fa25ed08c8db6a84d7f856245f6687cf4f6994bcc27", // CV11 (was dfd5957f): W_HOB_NO_LANDING registered
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.arch",
  ],
  // RM9.21 (was 27f324e0)
  [
    "208ebe64f4e26a3a8e8f908877b284f37c2f99eaf336fde841ea7002e99c59d7",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.clean.arch",
  ],
  // RM9.21 (was 381fca59)
  [
    "e62b87e3f44a8550beba24e778286cdf3b51499554436012dc4a2ca20b26722b",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.arch",
  ],
  // RM9.21 (was c80b0b63)
  [
    "19f9713538477f7a50c3af42380be628bafe6770a3b450f6730043dbe3a86b62",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.clean.arch",
  ],
  // RM9.21 (was bd17348b)
  [
    "f51bd05a75db67fc87c91618c90ab3ad60d51b737bd7d69ed05e5b89a574d9c4",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.arch",
  ],
  // RM9.21 (was e9113a52)
  [
    "d0370b81e9c68a618a97fe62104def7efd3eb0bc05fd863da2a7fdfe94a65776",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.clean.arch",
  ],
  // RM9.21 (was 72f21165)
  [
    "11c8e9c5724684c794218fef5a0c1affbd8a9bbc73eb1a00ce44179a419281be",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.arch",
  ],
  // RM9.21 (was e157b51a)
  [
    "50f23d547bc35855d8cd15d38fb6e3ab651627cd5c5d73026b0fbc82ecea8e54",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.clean.arch",
  ],
  // RM9.21 (was f4bbbcbb)
  [
    "7e057c9d43ff3fb3cd4b79ec3bc808ce00ded014dddaf173febe53ab9dec7ea8",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.arch",
  ],
  // RM9.21 (was 7bfdeb0e)
  [
    "98ee9934461164438a1676461c1d971e17428ac68b9bf74409f0824beea7b6fc",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.clean.arch",
  ],
  // RM9.21 (was 33a1f00e)
  [
    "3b2acd29c534e17ecc8edddfa30a66788ff9a11860ff71a9cb75ee7b20f01984",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.arch",
  ],
  // RM9.21 (was 3ae39669)
  [
    "c116520d6a9ed030ddf158878304cff41e74eb8024deddcd90c6b08d028afac1",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.clean.arch",
  ],
  // RM9.21 (was 923faeec)
  [
    "270c221a4b850c24e75a9cc230bd26bf2076767cf90534d520dcd7883ef5312b",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.arch",
  ],
  // RM9.21 (was c8122259)
  [
    "1f2c6554a2eaaa220532d4a2d7876f63302142539b458b28066992ddea278f42",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.clean.arch",
  ],
  // RM9.21 (was d9b63cde)
  [
    "920d075c29b347d7aa2c2946945d10018943bd80bff0583cbbca69912f7855cd",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.arch",
  ],
  // RM9.21 (was 56d1767a)
  [
    "0d55835a2d3c628b5d46deab5b49c703468cd9f4a72c9f66e9591025a0e3335a",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.clean.arch",
  ],
  // RM9.21 (was 04a1c49d)
  [
    "4d2e6e669e07b97b17c911bfc52954da663a1005718f818553be46aa98809bf4",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.arch",
  ],
  // RM9.21 (was 4cbfbb01)
  [
    "0cf883a2b59f3c2350294c46bb8ff1287e76e1b6f1543a5f8dd342e9f71658ac",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.clean.arch",
  ],
  // RM9.21 (was 78254565)
  [
    "49e3bcf996995c75b7c9a304cce1d08b345057292324c76363818c8d90355674",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.arch",
  ],
  // RM9.21 (was e02cc44c)
  [
    "26424c90ed7fae594d1c2e1e9e1deaa4421e7aad81ad1845f8e32c9ee1e6a125",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.clean.arch",
  ],
  // RM9.21 (was bf872c26)
  [
    "295f44bd78ab0c68647e7d8a54026934e1b542a53ad38b62aee1d73a8a82b9c9",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.arch",
  ],
  // RM9.21 (was 01287fca)
  [
    "47915efeda2f82847fc2b931f1d47297d4261590b702685e871837af11d8dc1a",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.clean.arch",
  ],
  // RM9.21 (was 192fdcf2)
  [
    "578e2dd8e4dec22970f1dc376bce94c7a7867c397dc378869a032a787466df40",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.arch",
  ],
  // RM9.21 (was 2d668e25)
  [
    "4a7b496a014205b79352297634e4c634b510019332b457732e7d4618773f0546",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.clean.arch",
  ],
  // RM9.21 (was 5289c925)
  [
    "74fa0a803629bf983ce46871e3b6ab3636706c610c624fe118eabde0a400f446", // CV11 (was f3fb0ebf): W_HOB_NO_LANDING registered
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.arch",
  ],
  // RM9.21 (was 7ce5a4c3)
  [
    "d8d432c26707af7ae11355e50572a0df8f4700652ccd4717537ae713a0b6bd14", // CV11 (was c330c1dd): W_HOB_NO_LANDING registered
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.clean.arch",
  ],
  // RM9.21 (was f9fd5c1e)
  [
    "34f3b814351ccd5035aa256a815e88c31b6f6d08508139eafa56d1f29356ebc3",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.arch",
  ],
  // RM9.21 (was 02e0eaf2)
  [
    "dd5ff7a0496ec04370612f97539ec9df0c448de26d930b36398e6b5588289933",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.clean.arch",
  ],
  // RM9.21 (was 51eb8464)
  [
    "240f1cc452a11a7c612ed2e0c96e511a14d17e48a2aa37ce9768938b55e8203f",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.arch",
  ],
  // RM9.21 (was 7548d17a)
  [
    "6a5a75fb99ace33e87d3cb4bcb38f6dce5f7d5f0cce5f95851602a425f3f7a14",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was f2211d86)
  [
    "2547bfe676058250e406df5beb9b7d055ad417eaa0e952df80c9bdc28bd2fcdb",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.arch",
  ],
  // RM9.21 (was 4b99dd9b)
  [
    "936044bb2edcec34b7e34675c29c4c711f8d5c7546c1fc1ab3f04285272e160e",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was 8dfa748c)
  [
    "7f7c35cc72cdfdcd1c276520d0254418894a798999d5b740ea4ecf057217c010",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.arch",
  ],
  // RM9.21 (was 5b23e41d)
  [
    "606d184e69f89f10743f03b5d395ddecfc1d8ba2a1df289a2e766f381ffa3b1f",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.clean.arch",
  ],
  // RM9.21 (was dfdaf67b)
  [
    "49adc13ebfcdbd628f332821a8c02d67974f04638e46f74fe11ca8a3615a5a78",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.arch",
  ],
  // RM9.21 (was 68750297)
  [
    "6f61a6056917de3c9fc6f00ba570e4b4fc3dda66a52140ff2142508f89baef4c",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.clean.arch",
  ],
  // RM9.21 (was a3662f99)
  [
    "9ce3462d20e214863f9dc6f0cc550fe602605dcb31ecf13f990ca99fd18d5660",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.arch",
  ],
  // RM9.21 (was b9552d92)
  [
    "fc3f579d3bd4e96d4430291da66dda88a492148a3eb10a91d83b71eb683f47bd",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.clean.arch",
  ],
  // RM9.21 (was 15f0690e)
  [
    "3ac282a286686895129291744fcc4cafa23efa54f4be1021a924122d45ab6a19",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.arch",
  ],
  // RM9.21 (was 932ac5ed)
  [
    "ff2d671b671bbba44d6173933b0c9b3fbffa38f06ef46298f7f4899fec6a2aca",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.clean.arch",
  ],
  // RM9.21 (was b822b90d)
  [
    "89f4356eabb3d918785d3fe3ee280218f173bd8e057ffa750576cb0492e8d267",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.arch",
  ],
  // RM9.21 (was 4a3ac8a3)
  [
    "de01c900270a3701e98fe488c5ad7d671b4ed946fa16ae0f1222950a92171c7c",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.clean.arch",
  ],
  // RM9.21 (was 59dd1b1f)
  [
    "248d43691672ce107adc8287e0b5dd1821f350f2e1d5030c3c553f1516ae9bd9", // RM9.510: a free wall end stops on its last point (was 004f2d15).
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.arch",
  ],
  // RM9.21 (was 056c2aec)
  [
    "361dc5c538a36aba5e6c68e6c3fb53287c8d27124b70a836fae5f33427baac67",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.clean.arch",
  ],
  // RM9.21 (was 8c507502)
  [
    "bdaad5aa9956be23903ec9e1123d38661bbed220a6b6fc69b3ccb1f090717bdd",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.arch",
  ],
  // RM9.21 (was 10a535b5)
  [
    "d5b30c4f02d685f4f83c6aa9a4c085e38c6fecb5a5755b02d9de771e6e94ec36",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.clean.arch",
  ],
  // RM9.21 (was 578ee7fc)
  [
    "a39d2c7863f6c26158c7ee4336632c1112ed348597a800af0e028b00e5e559fd",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.arch",
  ],
  // RM9.21 (was 056c2aec)
  [
    "361dc5c538a36aba5e6c68e6c3fb53287c8d27124b70a836fae5f33427baac67",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.clean.arch",
  ],
  // RM9.21 (was ff652e3a)
  [
    "a7cec40f222661e5c6ce4d14a99367cfb11777cd63adc7b737b7d9f7c8ac56b5",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.arch",
  ],
  // RM9.21 (was 9816fd98)
  [
    "edc5f8d21aaae36f83a0e498c953f0ae6ac4a08ef1828acf064e180c68dcb93d",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.clean.arch",
  ],
  // RM9.21 (was 64dfc962)
  [
    "4d4979f8997f034efab55ee36ecdb121aa80cc8e35eedaa33939be9f3cc4820c", // RM9.510: a free wall end stops on its last point (was 0f506335).
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.arch",
  ],
  // RM9.21 (was cfb28bf9)
  [
    "49eb546c715cafa8546aa907a5e83bc638075ca42da3724d657c77ddd30029c1",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.clean.arch",
  ],
  // RM9.21 (was 300411a3)
  [
    "2fe6806a549f387743c10c34e40a9b988d61973e4fc035a11a7bf1286716091f", // RM9.510: a free wall end stops on its last point (was 63f5f8d0).
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.arch",
  ],
  // RM9.21 (was 056c2aec)
  [
    "361dc5c538a36aba5e6c68e6c3fb53287c8d27124b70a836fae5f33427baac67",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.clean.arch",
  ],
  // RM9.21 (was 5549b446)
  // RM9.347: bed-head warning added (was da73bf9c).
  [
    "a3adb0e92548bdb7d6115c3d475c7e19b797455469bd576c5f0be3639314fbb2",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.arch",
  ],
  // RM9.21 (was 673cab33)
  // RM9.347: bed-head warning added (was 275715ce).
  [
    "eae9750c06101130de55cf57ccf7fd5fefc5f85f1d8e273113b6980de744922f",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.clean.arch",
  ],
  // RM9.21 (was 27bd6a64)
  [
    "52623003b3bc271342616c538c608756606b737634556ea3dbc9e98aea7947e5",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.arch",
  ],
  // RM9.21 (was 682c7b60)
  [
    "0d0a452e90d00272d34e874d089cf1c28e63028a1bc3a17f24593741fe63906d",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  ],
  // RM9.21 (was a3f5b38a)
  [
    "3ed687d11ec9c975587946f53d1beeb0a97805656236b08320a6efbba2895f66",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.arch",
  ],
  // RM9.21 (was 86fa1c41)
  [
    "a0902e1d633d60d6336432c9ae3c9918d53f8e67907d9276cc572724df408e8e",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  ],
  // RM9.21 (was 91f8ea0d)
  [
    "1c66e5398ea63e9fda5015152ce82dd782f8ed0844e73ee3eaaa869f2f13a483",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  ],
  // RM9.21 (was c3814d5b)
  [
    "4ee32b88bade417068da21fad7bf4efce59fe80b9dc1908cc3da227568801a3a",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.clean.arch",
  ],
  // RM9.21 (was ad356ca2)
  [
    "50f5e2bebde0009b76182d9d95d12d1865a7c58aebd7dc441ae2d49f46d376c4",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.arch",
  ],
  // RM9.21 (was faae6141)
  [
    "81f8b1d5a364e253d0fc9ad419ec6771c6059de8f7de99d67949fb54819dcbba",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.clean.arch",
  ],
  // RM9.21 (was 837bbfd6)
  [
    "e850fb1565766e9fca3bad8027630c88e42dadf272839809cc4f1b3b936bfce9",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.arch",
  ],
  // RM9.21 (was 02932ee7)
  [
    "c1ffcb3da746f993d3e5f0b99e7bc6393bd1362207d6f1f5838485845377b61e",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.clean.arch",
  ],
  ...transferRows("cn-residential-advisory", [
    ["next-flight.arch", "79ea83d969d741207b07063a2b3dad45a3cddbd1182d574aa5b559de8360c3b8"],
    ["next-flight.clean.arch", "4dca967d54860462a84148afccf052342e55d50766989c52780a9d4656a926ec"],
  ]),
  // RM9.21 (was 6b38c9f2)
  [
    "247c63a63a8f5bb7b53f9501767ea9d8393009f2ada6678d8c71d058fc7c0a3c",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.arch",
  ],
  // RM9.21 (was 678dc612)
  [
    "24b94b6592ba2469d118ac1c39cf45a00c6d1fae37e3cee1a61bd21f61a0104e",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.clean.arch",
  ],
  // RM9.21 (was 414de38a)
  [
    "81ed2ded9df59d0793c25ba1fa097ea0d95b922ab345fb6ea93adf89492a6792",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.arch",
  ],
  // RM9.21 (was fca79ed5)
  [
    "8a503dd1fcd4b471d9c152945e86b972b725550d77c3f121a374dc114e35b7e8",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.clean.arch",
  ],
  // RM9.21 (was d2fc8212)
  [
    "81128435cb1eeace98a45d08a726876498bd47b71e7cb9480e9341033d257484",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch",
  ],
  // RM9.21 (was 02932ee7)
  [
    "c1ffcb3da746f993d3e5f0b99e7bc6393bd1362207d6f1f5838485845377b61e",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch",
  ],
  // RM9.21 (was 5a4dddbb)
  [
    "73907fad2d6d9b75dcef626c8c13e92c33e7cfffc23d68c9233100a540cda3ea",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.arch",
  ],
  // RM9.21 (was fca79ed5)
  [
    "8a503dd1fcd4b471d9c152945e86b972b725550d77c3f121a374dc114e35b7e8",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  ],
  // RM9.21 (was 9780a63c)
  [
    "72a2fe25d94691f312021e8b98b97608c31e7ecb3e271fb13cba75f21b69c633",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  ],
  // RM9.21 (was 3a716ce2)
  [
    "681c156e612e87a705404f8ae084363a5a06262c3d129ffb4591f412af90b1ac",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  ],
  // RM9.21 (was 8201953b)
  [
    "dfb7c712b97992d30d286791be299a8c80730d05dd1b8653325e943f6e7a079e",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.arch",
  ],
  // RM9.21 (was a66a69f2)
  [
    "0cc96a7bb2e062671d84057f800a3806fb7a1cc14a9ee5906e9059226feb9e7b",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  ],
  // RM9.21 (was ea12e662)
  [
    "994e627d65db3584423d5d493df0451a85fd098ee67d25d80770060380cdd7bf",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  ],
  // RM9.21 (was 27d92477)
  [
    "7cfdf41703e4deadf26ccc784b8d76665427fce68800c772032b8dae9de5173b",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  ],
  // RM9.21 (was 853e59c0)
  [
    "103997f61a4c92473f166fd1cf4b84608e6c5dfaeab0fd16b0eec7eff33d5918",
    "cn-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.arch",
  ],
  // RM9.21 (was 9a317fde)
  [
    "0aae276730a09edf46937667cffd839e9571181312c97e3ffefb71c3d05992fd",
    "cn-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.good.arch",
  ],
  // RM9.21 (was 2f07bb62)
  [
    "8bdca95208f4de6466568f1096b78e6f4da89e4f51787036c086f9e2edf5b2df",
    "cn-residential-advisory",
    "test/taste-corpus/r12-single-aspect.arch",
  ],
  // RM9.21 (was 0aec0340)
  [
    "05e536431584b7973f7fd5b52b0de80d3734e0d42705af48396c463ece7ab216",
    "cn-residential-advisory",
    "test/taste-corpus/r12-single-aspect.good.arch",
  ],
  // RM9.21 (was 32504eab)
  [
    "4d5634d8439f70d2838bc0c2a05bddb7bd5fa81434834bda44ab0b3ea2d256bf",
    "cn-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.arch",
  ],
  // RM9.21 (was 47171f99)
  [
    "26876bfbff564348a2aa92e183cf18e2fe33b0ac8af7adb43c2e1a3fad37594c",
    "cn-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.good.arch",
  ],
  // RM9.21 (was 831205c4)
  [
    "b32034a63c09fa33c03172f585179cfe2fa9dbc7eeea29259b142ef240149c16",
    "cn-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.arch",
  ],
  // RM9.21 (was a3c45037)
  [
    "328a880dc4f7f734c7bc67bccaa92a3777db0fb14de4480cbe1df83a511c7c10",
    "cn-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.good.arch",
  ],
  // RM9.21 (was 89bd19f7)
  [
    "6c675d893dd36128724aa5b29f1c3ef0f2d6027f6ab6969916bc9dc5eb58e2b3",
    "cn-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.arch",
  ],
  // RM9.21 (was 9c7871ff)
  [
    "15d386168bbb116e4bd4b8229d88fa1872b473159484b759631a69fb38e2ffdc",
    "cn-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.good.arch",
  ],
  // RM9.21 (was 7180ed49)
  [
    "d78dc15225597d6eff03714480344635349351f13958af1d41c0648ba014c1ea",
    "cn-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.arch",
  ],
  // RM9.21 (was 5952ddc3)
  [
    "eff9b5ce0d7cc8305f22dadeaf866667c0471dd344287b7b423f10ce15bbe4c1",
    "cn-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.good.arch",
  ],
  // RM9.21 (was fa636d67)
  [
    "822239c7a71d3340cbf55e696b79761d3fde5ddd8018a2e222331284fa136718",
    "cn-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.arch",
  ],
  // RM9.21 (was e348785b)
  [
    "7556402d2922789bdb1cb98913702486ae3c2033b5174cb8b8f52bb5433bf5b2",
    "cn-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.good.arch",
  ],
  // RM9.21 (was 24a5ad7b)
  [
    "f2bc3bc7e3db7ac436a7c651ad5c81c2e31e47ef24d14c6214b79d6e66db6ea4",
    "cn-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.arch",
  ],
  // RM9.21 (was 3d4f1822)
  [
    "1240260e66f0b0d8f1c4a690fe89249f218423c1dd25a4a0f62b0806b01a9ad8",
    "cn-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.good.arch",
  ],
  // RM9.21 (was e187d420)
  [
    "a2c8d7143f3a8504db0fe81c6e24d1cb61fbe37102dacd358744408299138e10",
    "cn-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.arch",
  ],
  // RM9.21 (was 490c7ae6)
  [
    "fb06d21682dc7b659d7408e6794c86cf40df5cbddb6ec5b04d17791a7745f528",
    "cn-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.good.arch",
  ],
  // RM9.21 (was 2380d84e)
  [
    "4568e89eb25226724bd283208f76e56d4022c5da57aecfd54cb112ec8e2fc2aa",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.arch",
  ],
  // RM9.21 (was 8ac97e15)
  [
    "4223d24a55867ed7cd7cfe18eb87d7796203bafdc4f54cdbb2c091c709e74dcd",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.good.arch",
  ],
  // RM9.21 (was 31792029)
  [
    "6a654c125931071019247622c1fd94e13d3ae60cbb3dee9297246f82af3ec52a",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-living.arch",
  ],
  // RM9.21 (was e6e259ec)
  [
    "dbba6381bacb03099e9585df9fae140d8714c6d77197f1c32f1ba1c193df97eb",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-living.good.arch",
  ],
  // RM9.21 (new row)
  [
    "4223d24a55867ed7cd7cfe18eb87d7796203bafdc4f54cdbb2c091c709e74dcd",
    "cn-residential-advisory",
    "test/taste-corpus/r39-equal-bedrooms.arch",
  ],
  // RM9.21 (new row)
  [
    "62daa8def5110df5f3d23996d0d6cd757c01b617a31b9457fc19bb9b663df1bb",
    "cn-residential-advisory",
    "test/taste-corpus/r39-equal-bedrooms.good.arch",
  ],
  // RM9.21 (new row)
  [
    "185be74a97882ca7342a43bd5286da3bf795839f0c6efd08d32a5cd12e284293",
    "cn-residential-advisory",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.arch",
  ],
  // RM9.21 (new row)
  [
    "68a67ce14ffb93ac7de72639edc1b1014560bf486384d068b340d2b6dfadf8b9",
    "cn-residential-advisory",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.good.arch",
  ],
  // RM9.21 (was e14bff27)
  [
    "90fc428cb51a48aa20fa7eb731bceb3640a3ec33e8c48b753139bcbfa16148c0",
    "cn-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.arch",
  ],
  // RM9.21 (was e94e608a)
  [
    "94838ce07ac2ba6bc8d91957b3918dfac0e8e6040b6683a932f943955d09664b",
    "cn-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.good.arch",
  ],
  // RM9.21 (was 503f5ce1)
  [
    "df01d903ab17faa770266a5a26f2f0075f212e8758eee8aa8f889b845c38b659",
    "cn-residential-advisory",
    "test/taste-corpus/r7-small-window.arch",
  ],
  // RM9.21 (was ff3e6ee9)
  [
    "ad43cfb3df004986655fcedc6442738700eb4886acaa8a206327a9cbf13be1bc",
    "cn-residential-advisory",
    "test/taste-corpus/r7-small-window.good.arch",
  ],
  // RM9.21 (was ec9108fb)
  [
    "c45ab621cc99b04a6c20f63af7ea994936255c32ad522e7ced9f567bf5ff27a2",
    "cn-residential-advisory",
    "test/taste-corpus/r9-long-bedroom.arch",
  ],
  // RM9.21 (was 1e122575)
  [
    "e980b036cbc2b7b08cf96b5347b57d4e84d84548662a5306d46909242ad597a0",
    "cn-residential-advisory",
    "test/taste-corpus/r9-long-bedroom.good.arch",
  ],
  // RM9.21 (was d1915d4d)
  [
    "7155e0ab03eab260ef901e9cd59dee993f9d4ec6522495d0da5247257f173289",
    "us-residential-advisory",
    "examples/accessible.arch",
  ],
  // RM9.21 (was e341b0ea)
  [
    "0deae72f0be1d6368980084ab920ac90232be71a008da98114b9650afa710faf",
    "us-residential-advisory",
    "examples/aquarium.arch",
  ],
  // RM9.21 (was 56eb76ef)
  [
    "775ee4f61243eca7af9b917fcb821032f27f14a6d144e73babec8ff4f2bc2f37",
    "us-residential-advisory",
    "examples/attached.arch",
  ],
  // RM9.21 (was 081f3df5)
  [
    "410c93ed3f2a18b2c6e90a32548309f528d1c0a5ac98838bba925a18e9b1ba1a",
    "us-residential-advisory",
    "examples/bungalow.arch",
  ],
  // RM9.21 (was c6ecfca6)
  [
    "7ca0b52dc8dd10c4cfbddd03a5fec745e21950a964f2d72f0a2b1606af01e138",
    "us-residential-advisory",
    "examples/classroom-block.arch",
  ],
  // RM9.21 (was c1f68cf8)
  [
    "c8a8a2407fdc32aa2f5d6edac5c7dd46f982479cd703e63802a146a1159452bc",
    "us-residential-advisory",
    "examples/clinic.arch",
  ],
  // RM9.21 (was a828c547)
  [
    "dab8e5c043d30b17238e1e0084466cded46ee24593e2bf7139416527fd77f107",
    "us-residential-advisory",
    "examples/corner-cafe.arch",
  ],
  // RM9.21 (was 391d7309)
  // RM9.659: R3, R14 and R38 only add the courtyard inference note. Scores are unchanged.
  [
    "4cd882145d9019b4da86422c13fa1e57cce2c543a2aaa509d3ef0d2b140f7a64", // SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 71df2343); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 38446787); RM9.613: a door onto a walled-in court is no entrance (was 38446787)
    "us-residential-advisory",
    "examples/courtyard-family.arch",
  ],
  // RM9.21 (was 024055c8)
  [
    "e77210099f5d25f49ef3574ae7396b9af19ab858e1d02ac0b36682d9abd69b0d",
    "us-residential-advisory",
    "examples/courtyard-house.arch",
  ],
  // RM9.21 (was 700681e7)
  [
    "0b3d04470fcbbad02f5dc0151084a735cf0fb38038361a90571dc2bb29b3dc0a",
    "us-residential-advisory",
    "examples/furnished-flat.arch",
  ],
  // RM9.21 (was 84e9a2ca)
  [
    "d6caf12fe71e375d6f97a9ca0b7693f2cacbe714bea725a0cdfb08aca0728854",
    "us-residential-advisory",
    "examples/gallery-l.arch",
  ],
  // RM9.21 (was 9f3c13e8)
  [
    "59dc64ed4b0c44472b70ab394c083bdcf9709641b1671aed64253a5aebe55ea9", // SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was a28da558); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was f76a4e8c); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was a28da558); SR7.1 (was f76a4e8c; chains stand off the building, not the ground)
    "us-residential-advisory",
    "examples/garden-house.arch",
  ],
  // RM9.21 (was 5f34f864)
  [
    "a563739de90e8408c59dd41f00b6446c073586137eecebeccabb8160ca7d6fc7", // RM9.41 (was f566834a): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
    "us-residential-advisory",
    "examples/garden-loft.arch",
  ],
  // RM9.21 (was 79092026)
  [
    "941474d242be1c77cf31525ff208e06206eb97b40e071b4c0989c5c8d41ea196", // RM9.609: hexagon-pavilion's east and west partitions run into the drum (was 027db35d). RM9.510: a free wall end stops on its last point (was 941474d2). RM9.41 (was 530a830d): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
    "us-residential-advisory",
    "examples/hexagon-pavilion.arch",
  ],
  // RM9.21 (was d4fc52d5)
  [
    // RM9.936 (RM-D487, was e76d1df0): hillside-villa's garage is 200 mm short of two bays and says `expect`.
    // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was cadc22bc).
    "5b5e1300050eda3c3567015ebfdd7797c8a1c97f6dbf08e37a208a480d56067c",
    "us-residential-advisory",
    "examples/hillside-villa.arch",
  ],
  // RM9.21 (was 654d7819)
  [
    "ebcaf93dadaa432f430c2f23a0126473d6aee8f6dfa7e4c149ab6c419a431255", // RM9.41 (was 21e5d6d2): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
    "us-residential-advisory",
    "examples/imports.arch",
  ],
  // RM9.21 (was ae693f2a)
  // RM9.347: knob-flat bedroom window moved to the right wall (was ee15100f).
  [
    "1fa2e8e9795fab98708c4487a79a1753c47de5dada6d33ef858c55e2114aab9f",
    "us-residential-advisory",
    "examples/knob-flat.arch",
  ],
  // RM9.21 (was 6136374f)
  [
    "4b1b4ae0f08aba83a47aa7e9976f55d4b58ef40330438cbc5b3c01f74b68caac",
    "us-residential-advisory",
    "examples/laneway-house.arch",
  ],
  // RM9.21 (was d2d11a3d)
  [
    "96b355a9e5e04fb8ba99010dc0731d3c3bee54dd3b43fbfd8e679bc9544aa8af",
    "us-residential-advisory",
    "examples/library.arch",
  ],
  // RM9.21 (was 809da29a)
  [
    "de133d4ded642fc1f323d46ee79f37201ca0536d71fc5d4c7fa2a1cbaa1763b2",
    "us-residential-advisory",
    "examples/materials.arch",
  ],
  // RM9.21 (was 47264806)
  [
    "bfb78a8145ad4fde93790bb6e26c72db77d3114976759746adce995909dd6fd1",
    "us-residential-advisory",
    "examples/museum-wing.arch",
  ],
  // RM9.21 (was 978a87af)
  [
    "2992bcb542bc1a1b88a6cfb164da82378ceada41e2ab2d3e13828619e6e8fc26", // RM1.3c: museum-wings' two main leaves are one doorway (was ab5c601e)
    "us-residential-advisory",
    "examples/museum-wings.arch",
  ],
  // RM9.21 (was b6598627)
  [
    "2d73cb856a35c2dcbc140ba4e17387faee118ff9ba3f25577bc88ae6d167fa88",
    "us-residential-advisory",
    "examples/museum.arch",
  ],
  // RM9.21 (was 5391b9cf)
  [
    "022c99d98a74a3c3b02a907e051bcbef35c05b3570f13f70953cf94c8dad5645",
    "us-residential-advisory",
    "examples/one-room.arch",
  ],
  // RM9.21 (was 77b7eb09)
  [
    "a813a81b75e75c3bbfb4cee5ae4e98d2049a5ab37c41bf1a0793cf7881abddf4", // RM9.41 (was a813a81b): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE); RM-D228, RM9.124 (4) B (was d99da656): the example declares `paper A4 landscape`
    "us-residential-advisory",
    "examples/parametric.arch",
  ],
  // RM9.21 (was 9af9e4ea)
  [
    "27e4ea2d51238a6e1210d68ab2c4df63a6d965efc16517ff8f87f8ae5e73c2bf",
    "us-residential-advisory",
    "examples/practice-office.arch",
  ],
  // RM9.21 (was c5f97696)
  [
    "a5f11fe0e73a6a5fe55579c36c6fef0650f56465c08ba9adefe5424fb0d9f9b1", // RM9.41 (was 57afdb11): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
    "us-residential-advisory",
    "examples/relational.arch",
  ],
  // RM9.21 (was ebec5ed9)
  [
    "1553efc8c82b985945e255991ce578be7ff7e49bef6c33317c3546acd9bdd5e8", // RM9.41 (was e2362abc): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
    "us-residential-advisory",
    "examples/remodel.arch",
  ],
  // RM9.21 (was 4db392d6)
  [
    "668b37168bc17de9ad39679b008605d875a567a630ec0dd3724b048b07cb0070", // RM9.949 (was e511fc35)
    "us-residential-advisory",
    "examples/sheet-notes.arch",
  ],
  // RM9.21 (was 89968279)
  [
    "3fc243d040f36f6913cb051f05b2cd5812414a3c58fc2cef09a1cea6de91266b", // RM9.41 (was 68fee999): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
    "us-residential-advisory",
    "examples/studio.arch",
  ],
  // RM9.21 (was f2c7e6c9)
  [
    "57e720512a5ceb307b37bde6953fce9d488a762c9b66cf157d5f66a227da826c",
    "us-residential-advisory",
    "examples/terrace-row.arch",
  ],
  // RM9.21 (was 8bfa7af5)
  [
    "c726b5792288bc048c5620d92a91a1cf0f48143b52e8f9bfde8c41a2f2e4185c", // RM9.41 (was 05405eb0): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
    "us-residential-advisory",
    "examples/themed.arch",
  ],
  // RM9.21 (was 61fe9c09)
  [
    "3e8ffa53e6d53f40d1a91927ddd2d72e54d0db25b4413e612d2f729d30d6e5fc",
    "us-residential-advisory",
    "examples/tiny-house.arch",
  ],
  // RM9.21 (was 18e09f9c)
  [
    "1b8d22649fed287c126dd293b4752dac6980c0944d3d4a75b32d49391d87dede",
    "us-residential-advisory",
    "examples/townhouse.arch",
  ],
  // RM9.21 (was ffe990c0)
  [
    "b8ddcab95ee569e2e7d86f255f0a06e2a18213ac9b67fd521ab96171dfeb699b",
    "us-residential-advisory",
    "examples/transit-hall.arch",
  ],
  // RM9.21 (was 2150b261)
  [
    "08512733e5007587112bedbcc7e33783624efffb04366ad4688857071e56cd58",
    "us-residential-advisory",
    "examples/turning-stair.arch",
  ],
  // RM9.21 (was e27e1feb)
  [
    "9eaf5b7b827c1f3cb260aa6064cf21001b26a34a32060965bc8c0f5c8f7af635", // RM9.41 (was 378d228b): the plan declares scale without paper (W_SCALE_WITHOUT_PAPER; its SCALE row reads NOT TO SCALE)
    "us-residential-advisory",
    "examples/two-bed.arch",
  ],
  // RM9.21 (was 3b47ce16)
  [
    "58370a917da9519c657b4193eab4fe8b1b6640765b99dea99d8948ba997c13b4",
    "us-residential-advisory",
    "examples/two-storey.arch",
  ],
  // RM9.21 (was 363ac596)
  [
    "19fd1703cb0c098489dfe256a97d5f260214d462c3785e9c6cbc22b3179da351",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.arch",
  ],
  // RM9.21 (was 363ac596)
  [
    "19fd1703cb0c098489dfe256a97d5f260214d462c3785e9c6cbc22b3179da351",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.clean.arch",
  ],
  // RM9.21 (was ef041738)
  [
    "ddf4d4c843d4a1945c883ec942615aac4ddca949f9464d3c5e4c8bef1944a8cb",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.arch",
  ],
  // RM9.21 (was 797da74a)
  [
    "cf82d3c54f8523c773ea1a8d537eb03c64e4f46225a28ade0bb83caf354b5ee6",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.clean.arch",
  ],
  // RM9.21 (was 41f00f74)
  [
    "b6dfde4d13e5f4f45dd41b54a0cc96ff43fbb79ef91dfb7fe2939eca8e87b9b4",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.arch",
  ],
  // RM9.21 (was 324b990d)
  [
    "9d43b2dede1dfef7bd9f45fa8e40b09cfdf40b218c55c1990dab1b38c406f76d",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.clean.arch",
  ],
  // RM9.21 (was 29608b2a)
  [
    "9cd853c18a451f73f1bf6189e65638bf83367fb306feaa12c56751380ecc7f0d",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.arch",
  ],
  // RM9.21 (was f14a87b0)
  [
    "80218e18df3fdd4890f277da5b5220d5102cd3c80e1e0288c7ac0a6d73c252e6",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.clean.arch",
  ],
  // RM9.21 (was 02a64bc8)
  [
    "8235aacc77040a4e3aebb66348da4a7fa7c3100cc7754830e04542ca2e7adee9", // SR7.74c: lint() reads the `R` call-out's line through the label (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 276503a9)
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.arch",
  ],
  // RM9.21 (was 934b57c1)
  [
    "f4d4ede3166f53c00139ea2fd8b105a19692510fde1ef5499a566382c054f6d2",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.clean.arch",
  ],
  // RM9.21 (was 303844b1)
  [
    "206cc5ffac02f2b3d960b7ffef16cc2b15aed1d95fa31e2080770a03776c6a20",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.arch",
  ],
  // RM9.21 (was f783ebfd)
  [
    "518af813a5fb19119afa7ac28578b8f5d59411e77d6e992f98293c342aa56048",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.clean.arch",
  ],
  // RM9.21 (was 9674edcd)
  [
    "3166c631fc168c13de47f69856fce2b9ebf00b9a5568621c3f2b5edcd8e5a427",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.arch",
  ],
  // RM9.21 (was 049510ef)
  [
    "1de3334d5b2d411ab7f430587269734d087cd6204b025ba86f8a1bbb9185920e",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.clean.arch",
  ],
  // RM9.21 (was afabc13f)
  [
    "f80dee84e1a9d29c856780832dad2d038e94e377d8f72d1544555bf4a63d3e66",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.arch",
  ],
  // RM9.21 (was e9b667fe)
  [
    "125101218037ac316ba94baaf59dbb951e6155d3994a4735f04da37401ad8392",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.clean.arch",
  ],
  // RM9.21 (was b1ce3b09)
  [
    "354abe0f3ba11aa7298e588dec000abfa1cc98d3c4a99f60ee6ae74bbe8d7370",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.arch",
  ],
  // RM9.21 (was 3a205103)
  [
    "4c086397cd47b1cb18c721102fffb5ad7048dfdc390adf0a395eed7d902e6426",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.clean.arch",
  ],
  // RM9.21 (was 28ea5b68)
  [
    "9db8185702a4e843e8e9c205df7a67ddcaf9bd1fc20c642fea75bad756595dc5", // CV11 (was 12bc6489): W_HOB_NO_LANDING registered
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.arch",
  ],
  // RM9.21 (was 1c63e58e)
  [
    "fe3e824eb74b66e38a22418f43d0aa0bbcd135d62d9464ef6686e28baf063148", // CV11 (was d2c4aa6a): W_HOB_NO_LANDING registered
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.clean.arch",
  ],
  // RM9.21 (was 8248a06a)
  [
    "16614535bc9ac897467de8f73bd74f67700c0695b8667e733b54fa27664e90d3",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.arch",
  ],
  // RM9.21 (was dd736e9e)
  [
    "1a2dc4f2b7985def1455144f50bd68588c3d3f15facd907e7e8a260a305a8485",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.clean.arch",
  ],
  // RM9.21 (was ee2a5c56)
  [
    "4997968fe1291f8a3a60d77fc6c35cb11f328a811b48e220d7d3ce1cc645d2af",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.arch",
  ],
  // RM9.21 (was 76ef0497)
  [
    "6893d42e825db1ad8babccf1140bc703b982c8b4531bb0c23069dbb4b8aab05f",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.clean.arch",
  ],
  // RM9.21 (was 0a5f32f5)
  [
    "766902ca637eca0206bcaab4db4689dfcb5b1d461b038499ab5728d0d7c7e7d0",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.arch",
  ],
  // RM9.21 (was 2d79b97d)
  [
    "029fa50d4e4636e23690674de6fb325b7ee285c0d17e83d3bc63fc12c175c95e",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.clean.arch",
  ],
  // RM9.21 (was 87f482ac)
  [
    "8b2465e06461388fd0cb848520fa14c432ed6882ee36b6ae1c330890d5131624",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.arch",
  ],
  // RM9.21 (was de8e0010)
  [
    "2fe8a1f070c3605ab2d8f3b3d4e54b2c0d0bb8e83048bba51d5ab8311229196b",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.clean.arch",
  ],
  // RM9.21 (was c5627569)
  [
    "546c7ffccb03bc1106e53eb85f75f6151b1c31da5d16cddcba4c277e1be4cea2",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.arch",
  ],
  // RM9.21 (was 0dffff89)
  [
    "71e4668acc278bc030ec809034a425ea159b43a600742772ceb83c7167cb8464",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.clean.arch",
  ],
  // RM9.21 (was b459354b)
  [
    "acfb75b57431cbc18069ccebebfb5922a1c40c79ec38ae4ccbfc0a4bd5926060", // RM9.949 (was 94d2a725)
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.arch",
  ],
  // RM9.21 (was b459354b)
  [
    "acfb75b57431cbc18069ccebebfb5922a1c40c79ec38ae4ccbfc0a4bd5926060", // RM9.949 (was 94d2a725)
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.clean.arch",
  ],
  // RM9.21 (was 44efc9f5)
  [
    "e6e6194ce88518234e896a3853eaab255ae9f34a6c6b787eb93d1a856bef1517",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.arch",
  ],
  // RM9.21 (was 5770282b)
  [
    "364d7f2c61430269f1b83393ed3ac6c9a284d9d100bcc6376db4f6918f0fea66",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.clean.arch",
  ],
  // RM9.21 (was d64126ca)
  [
    "d449900921e8cebaa5520844af67e07ed4ab4d29b08bc4b9043dee4421121630",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.arch",
  ],
  // RM9.21 (was 4e954258)
  [
    "a495497eb026d68a0836053b2cd3b63fc3a5e3222180d71a7a2584f0f0722c25",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.clean.arch",
  ],
  // RM9.21 (was 0107496d)
  [
    "f4c0dee90d77c106d0f3ca87f3fa46101e03da4b384e813de5d39c1d109e2d5a",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.arch",
  ],
  // RM9.21 (was 72c269c4)
  [
    "740606527c2e34fa388b2051b7b0fe50e1af0b8ad8b4a1b54789e8fd9258bf50",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.clean.arch",
  ],
  // RM9.21 (was 07f951c5)
  [
    "dbe4fc088b7827f4e175c30b531b4cb403b3f75f1ffd08b184c2379f052cf0c1",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.arch",
  ],
  // RM9.21 (was 455caa18)
  [
    "210b0379930c27a63a87a7d77a1b22d2236c98b6e23d51608135de121c6bbe6a",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.clean.arch",
  ],
  // RM9.21 (was d1ffec7c)
  [
    "a847c011c46612d08adef2e16ad85abbdb2791847905471674a73cdeb1041f46",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.arch",
  ],
  // RM9.21 (was 933e9126)
  [
    "90b89f58cc448e1bad3ea5dfa61906ff4dafd8f86f7ca83d4a58ee8df8a19571",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.clean.arch",
  ],
  // RM9.21 (was 6e99a8ef)
  [
    "b64a222aabcb9e85b6e13a9a217522f0709d0d534565151dca96bc3d90921a1f",
    "us-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.arch",
  ],
  // RM9.21 (was f4164964)
  [
    "93fa9f400332d283dd04661c0e80908088637abc97ba246b2cbbff7511747210",
    "us-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.clean.arch",
  ],
  // RM9.21 (was ad1ee0cd)
  [
    "b92692e1816364049daa5c47a5d823932a877626ca03f2cde0b22d2455ba52a2",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.arch",
  ],
  // RM9.21 (was effde93e)
  [
    "54af4f442ec936d0e9cfda5c85e4905049c6bfad4be178c68576ddcddb8fcf58",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.clean.arch",
  ],
  // RM9.21 (was 1f349561)
  // RM9.923 F5, a doorway is read across its whole width (was 3d0b1e24).
  [
    "7884b0c488b626c8401fe352ddd743a5543d6c673129ad519ad457fa0dbfd067",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.arch",
  ],
  // RM9.21 (was c7bd97e5)
  [
    "e319040e0eed9979309711d5b2139e6757f44c5441783538fc79f3a005b6b2fa",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.clean.arch",
  ],
  // RM9.347 adds the low window and solid backing pair.
  [
    "afb6ab7ecfeaef87307521376020c0709ca59cc5d169993150f470d20423d6e8",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-head-at-window.arch",
  ],
  [
    "10bc2c35a83629a65df73e4a4b764217831471a3aed23872d691fbc22ecfb76f",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-head-at-window.clean.arch",
  ],
  // RM9.21 (was 8cdce8ef)
  [
    "2f866c3456a7a7a70e15aee3128581f80a81eaf2c2cb12eb61ecb71c552c4e03",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.arch",
  ],
  // RM9.21 (was 55634915)
  [
    "38e19ce18da30d8caf902c95045882dc886f2332cdebf9487b16dc138d545ab4",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.clean.arch",
  ],
  // RM9.21 (was 93ac43e2)
  // RM9.923 F5, a doorway is read across its whole width (was c93da547).
  [
    "74638f9e2fe5492c7908331e404d756af4f1f50eb473077782fc068a7a2015e4",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.arch",
  ],
  // RM9.21 (was af442aea)
  [
    "faec0c4792d7eecd4d720b2f11ed63882f4425c62a6401b1e939fb9ac057b1c3",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.clean.arch",
  ],
  // RM9.21 (was af442aea)
  [
    "faec0c4792d7eecd4d720b2f11ed63882f4425c62a6401b1e939fb9ac057b1c3",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.arch",
  ],
  // RM9.21 (was af442aea)
  [
    "faec0c4792d7eecd4d720b2f11ed63882f4425c62a6401b1e939fb9ac057b1c3",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.clean.arch",
  ],
  // RM9.21 (was b2b6a3cb)
  [
    "333adb5c9f2a751a9cab24a014728346e54ea07cf611b919babdbf0d60f9e9a0",
    "us-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.arch",
  ],
  // RM9.21 (was 5efcd7bd)
  [
    "1034e01395a3193aff7c2deca5b76d7115867a5621437a559b5c247d335afb43",
    "us-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.clean.arch",
  ],
  // RM9.21 (was bab233ba)
  [
    "4f4b5075da4e4ba284d191edbb1d9b3e21fc639e9ec71fa3e8029c98fe581bb2",
    "us-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.arch",
  ],
  // RM9.21 (was 2a7ae8ec)
  [
    "95023fdc4986ebb291470642572e9f022df32a60da3768b4e2716d30f739f75d",
    "us-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.clean.arch",
  ],
  // RM9.21 (was 9b4c4718)
  [
    "27e599bb5ce12cb22fd92cc59bfde89c7cb26ce61f626d5bfd4796af84d1d49b",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.arch",
  ],
  // RM9.21 (was c0675038)
  [
    "60c0a9ec2cb5bc277c953d43829f21633ca9f0be9ab423eb6527099c789ac0ba",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.clean.arch",
  ],
  // RM9.21 (was ee6cfb55)
  [
    "193c1ecfadfea8b8aa1f76f70109227d1d80a9a1b9d3df9a06ce6500caa1b621", // CV11 (was ca74e692): W_HOB_NO_LANDING registered
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.arch",
  ],
  // RM9.21 (was 3aec9214)
  [
    "721db85ca1961ebf06a65b6aee8e3b41db59c7d642b81bfd0371a65af6034179", // CV11 (was 76c94bd0): W_HOB_NO_LANDING registered
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.clean.arch",
  ],
  // RM9.21 (was 088fdf79)
  [
    "ceb38d758ad4566be473ab2080178ff83cb63a665fa84ecbd4281cb98ad1365a",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.arch",
  ],
  // RM9.21 (was ca4625fe)
  [
    "99a44b3ecc9914c92cf27724a625d0652caad66cee798ba56c250d57e6993b8d",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.clean.arch",
  ],
  // RM9.21 (was f5cb7524)
  [
    "da44f0307a1357d21b8f7ba6d57bd8f3200ea3614c643fe9c11138134eceeb81",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.arch",
  ],
  // RM9.21 (was 59dc47d4)
  [
    "f87699a78fe354283af6e323f63451b4f1284c786d01c6fcd153c5ff07443fa7",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.clean.arch",
  ],
  // RM9.21 (was c1fec755)
  [
    "9df1072bed85b160c695ec3b3cab7e628b70193ecd0f035a48d0435d11b9e231",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.arch",
  ],
  // RM9.21 (was 59dc47d4)
  [
    "f87699a78fe354283af6e323f63451b4f1284c786d01c6fcd153c5ff07443fa7",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.clean.arch",
  ],
  // RM9.21 (was 5b5d1d04); RM9.572: a hob next to a fridge has no landing, so lint gains W_HOB_NO_LANDING and W_HOB_FRIDGE_GAP's hint names the move that clears both (was 79d63fc8)
  [
    "2c94f34db449985ef709adc3309e1db6b807c04d15927d6ce0c4201c8a5343a5",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.arch",
  ],
  // RM9.21 (was 59bb526a)
  [
    "9dbe86dfccb74c1dba0ba27719ff28b4dd87ee85c088beebf7c73d73403753c9",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.clean.arch",
  ],
  // RM9.6 CV11: new source
  [
    "03b5ddb4420ea0856c29abf877ae98ff70160de5ae1067834f4b23522c543ce0",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-no-landing.arch",
  ],
  // RM9.6 CV11: new source
  [
    "d75c1482fbd527c491ab7a71bcf81385ed4d9e8a26df220ad88f9b9d76c765da",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-no-landing.clean.arch",
  ],
  // RM9.21 (was 783b758f)
  [
    "c2c1e37d30fd681000cc6aa64c24ed13fc062facbe309046d5a1cc8bb89d995c", // CV11 (was 9622ec22): W_HOB_NO_LANDING registered
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.arch",
  ],
  // RM9.21 (was 9e9a55df)
  [
    "6b4f15ed9b865b714c48443f6bfb222bcacf6f1ba6dde250fc7b8ed303121aa2",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.clean.arch",
  ],
  // RM9.21 (was 7da5a523)
  [
    "36d7a273a6fff04674483648da6d0e7421a64e18d233c2cf4b99421594351059",
    "us-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.arch",
  ],
  // RM9.21 (was 3d3617de)
  [
    "3929c3e2f197d6fa35ec213ffff0de3fd56b98211dde16091e98e7ca0f0e2599",
    "us-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.clean.arch",
  ],
  // RM9.21 (was 44fb6529)
  [
    "60708eae15844120bdba746e87e8481ac73493a814907ea3e9f3eb5add9f0043",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.arch",
  ],
  // RM9.21 (was 4056a0d1)
  [
    "1df86c7f2d75aa9c5cb33dd7d22a1a9ff4fb13f081b1c97bc0d9cee2e58adf5f",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.clean.arch",
  ],
  // RM9.21 (was f53bdc44)
  [
    "ba501f24804accece1a52b197785c2700967c5f9c1774d682ba519f5d6b9aa96",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.arch",
  ],
  // RM9.21 (was 7df664c1)
  [
    "3ff93c56e165a1ccab4f03d9f3b62c3a7ed3ca2e1ea2c5eafa05754ed27968ce",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.clean.arch",
  ],
  // RM9.21 (was 2606a1a1)
  [
    "f872024bfab33548bba537b3d305812cd083b72196a90e1b4b529fb8f9e0043c",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.arch",
  ],
  // RM9.21 (was 41aa62ea)
  [
    "cd211ba1fd3d8b55cc29c1f82e9399d37c79c32a92837d579b24dc6d7d65172e",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.clean.arch",
  ],
  // RM9.21 (was 574b22d1)
  [
    "3f54480938bccea4443ba8fc62dbfbd9574380571e9851999225e1efcbd594ff",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.arch",
  ],
  // RM9.21 (was 64c08fc5)
  [
    "7d0e1cbb8677bcec47e005a0f80b08e9e730b0a5615bb3a3fc7f5bc3d1fb7e69",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.clean.arch",
  ],
  // RM9.21 (was b02a2553)
  [
    "188a65d47db87aeefe5ea17d5c97e218a9318a204a92fdb9a5787651e90af0fe",
    "us-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.arch",
  ],
  // RM9.21 (was 59dc47d4)
  [
    "f87699a78fe354283af6e323f63451b4f1284c786d01c6fcd153c5ff07443fa7",
    "us-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.clean.arch",
  ],
  [
    "760806b13b84af16932e2e6cc8b7bc6282529c0731c8e80646854df2e1671f2f",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sink-opposite-dishwasher.arch",
  ],
  [
    "a234abd31749ad53b9d031e0f135b1fbef8394a82249b6d60e139e5cde69f239",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sink-opposite-dishwasher.clean.arch",
  ],
  // RM9.21 (was d32159b6)
  [
    "1e898c4662ba5347a09bccb5815642bd6edb041bf6c38862c9d9a5aba457888c",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.arch",
  ],
  // RM9.21 (was b6cf8b29)
  [
    "dd57478abaf015913457cd8d067d946adcf1753e673d434af03c97265e6b0a16",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.clean.arch",
  ],
  // RM9.21 (was 23ed9291)
  [
    "cf935432dba8a03cb85726f6c527dde25c6a0a7865d147f806234ffbebe486ee",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.arch",
  ],
  // RM9.21 (was 23ed9291)
  [
    "cf935432dba8a03cb85726f6c527dde25c6a0a7865d147f806234ffbebe486ee",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.clean.arch",
  ],
  // RM9.21 (was ac915b0d)
  [
    "e89e0d43e87d9ddf3605de4c9664360c5dd043d5cf00925f99ba51b4c73f34b6",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.arch",
  ],
  // RM9.21 (was ac915b0d)
  [
    "e89e0d43e87d9ddf3605de4c9664360c5dd043d5cf00925f99ba51b4c73f34b6",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.clean.arch",
  ],
  // RM9.21 (was 9740e741)
  [
    "5bf2590a320abd34f874ec927314c0065d5c4c05b6b20ffc2423334f0cd71169",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.arch",
  ],
  // RM9.21 (was 9740e741)
  [
    "5bf2590a320abd34f874ec927314c0065d5c4c05b6b20ffc2423334f0cd71169",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.clean.arch",
  ],
  // RM9.21 (was 1957a613)
  [
    "a8cfa74090b4563dc8be8f9d16e63224032147ea4b49b7fe9f18abaf0da04ce5",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.arch",
  ],
  // RM9.21 (was 6da54ff5)
  [
    "f876b7109ccfdf7b46c1f8d578a2f7cc3b429b7e331a4ad84fdedb18c60aeb98",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.clean.arch",
  ],
  [
    "9554b9d5213ae72f022c864baafcb873dc84b1877b70bba9c8f4743543c7c980",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-opposite-washer.arch",
  ],
  [
    "9d6474ffe7ab51764aab583c84a6c5e6259fa727820678f36cbed0fa3c2235d1",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-opposite-washer.clean.arch",
  ],
  // RM9.21 (was f298146b)
  [
    "557156cccbddf224d4254cfd7efc28fabc40cc6d052397f9bcd85d86bdfcb14a",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.arch",
  ],
  // RM9.21 (was 0746524d)
  [
    "ccd02cad084ca40dfea02376c03c8891be0a6e3e81446a2aad1e70f23e7a42ea",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.clean.arch",
  ],
  // RM9.21 (was 5bc56890)
  [
    "17602f8b2ab3fc153b00e534c5b5d3f3b9444d4e16cc3f42ceb38915a7b1a9d3",
    "us-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.arch",
  ],
  // RM9.21 (was 80d765ce)
  [
    "d3662b43c0465d6b646be43462c2531d323936f401ca03ad99274db95906eebc",
    "us-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.clean.arch",
  ],
  // RM9.21 (was 70298496)
  [
    "85048baa82620be865db10fc7cee3c1ae9b5a6ed8ac6e1a3d66911fe852d22cb",
    "us-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.arch",
  ],
  // RM9.21 (was 0dc14b90)
  [
    "08de5a31967e830d35cfee2e4355449ae7ad416cef2bd8a589f313e4ed39d1cb",
    "us-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.clean.arch",
  ],
  // RM9.21 (was 6760fde6)
  [
    "ab07d19d293464869c9212bcce6669433f1263236947642c3d0dd8896401217a",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.arch",
  ],
  // RM9.21 (was b119a116)
  [
    "feae9f548f4cf71289404e278a11c26d6318d63ecdc4fd4b67944c20e7e60073",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.clean.arch",
  ],
  // RM9.21 (was a9d75c96)
  [
    "ae0cad67b64a4ac248f0aa53473c9361dd761d5a02e53bc2a4aa51960b67c795",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.arch",
  ],
  // RM9.21 (was 802b7a3c)
  [
    "13f4b0623f63df4261085eb7805b9408cecafda9a43768aab432082e6a877759",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.clean.arch",
  ],
  // RM9.21 (was b9f74580)
  [
    "63052c1b39370b6a7439e24ae12331c12e395b2b00ac81ffa2b656e7a9057389",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.arch",
  ],
  // RM9.21 (was 881732bf)
  [
    "fd650667f807c65e11b87211f71ae2cdcc39ee7084910cce339bccf5a2f52b5b",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.clean.arch",
  ],
  // RM9.21 (was ce132198)
  [
    "17f57b18139607926ec90898eebf670db3b2c1aa14f2819a183985b5c0ac7bdf",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.arch",
  ],
  // RM9.21 (was b5cb22dd)
  [
    "e20fb432d8963bf941efa27cab3c5f06d532b54d615a040825ea59f76a0160d2",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.clean.arch",
  ],
  // RM9.21 (was a3be1d73)
  [
    "d90f51fbb87ef82ce88d5b3d60429b6333092da0b36e5c3a49915a88563f2f48",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.arch",
  ],
  // RM9.21 (was f59f585f)
  [
    "65bb0ef7d541c72041b2b5c40f486e6e07319ce1f2c2cf3c82bd05c88fc6f0c6",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.clean.arch",
  ],
  // RM9.21 (was 81e8ad54)
  [
    "f6f1a718c4836d966ead604f522a0f07515af000ab2e5da77203b1405ed610a2",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.arch",
  ],
  // RM9.21 (was fdcb9bf7)
  [
    "b8351d9033fc7dc10ce5d9105273741ee4857b15ae67ac424ace2394642bd56a",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.clean.arch",
  ],
  // RM9.21 (was a71fada0)
  [
    "83410005ad3f66ebd878bfd71bc43681f8f30100134178299064ad6ff478589b",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.arch",
  ],
  // RM9.21 (was 021174d7)
  [
    "77c712f66ad79eeaf4258406cc02e81f01ab26770355b9d62b3deb707867f5ac",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.clean.arch",
  ],
  // RM9.21 (was 2ed86701)
  [
    "d92ab689eba86b4727f3344c8ae92f865155d049ee928977b5bd3c0b9eed7699", // CV11 (was 601e2c09): W_HOB_NO_LANDING registered
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.arch",
  ],
  // RM9.21 (was f4d5e8e3)
  [
    "46eff692677ed51c5e41c3cb7794eb5b5e6b5b1e16002804d192ed9b12aa1e04",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.clean.arch",
  ],
  // RM9.21 (was c13c3cc9)
  [
    "55e4ad59bbb0c1d65468c62a3fa39b36ab26acc5781323b9c8ff033e9d2985fe",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.arch",
  ],
  // RM9.21 (was 56b73cf8)
  [
    "3b353184aa34ebaa8062b1e6e6c75407f1538148184b689e7c1680c185c232d1",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.clean.arch",
  ],
  // RM9.21 (was 0039c2da)
  [
    "3c2aae61464f1a2184445f9afe069575e8537b77fa689b10129bb546d17009a5",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.arch",
  ],
  // RM9.21 (was 906e4a85)
  [
    "10ed8cf7355fcc96ef07be78c6e4f769572655b119a3d253e5c78e14b00fca08",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.clean.arch",
  ],
  // RM9.21 (was f285c68d)
  [
    "c760b922ffa527302d4fcd526fa6bae8de78ef8171e18ff62151bca12201062d",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.arch",
  ],
  // RM9.21 (was d5e0d623)
  [
    "5d788fb3eaa2ae273c3677dcb3c04906363d6e78cbc33385afc794d4af4e844f",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.clean.arch",
  ],
  // RM9.21 (was 363ac596)
  [
    "19fd1703cb0c098489dfe256a97d5f260214d462c3785e9c6cbc22b3179da351",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.arch",
  ],
  // RM9.21 (was f64730a0)
  [
    "4245d6f32399930bbfd92ad9b684dba30c7300bf177ebe9e1a55274d3b77dfdc",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.clean.arch",
  ],
  // RM9.21 (was 0bc98ede)
  [
    "1688fe7bdb9d8e851b5be2152c3a469b0e1634ca5ee18e2d7e705a34fd48bbb8",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.arch",
  ],
  // RM9.21 (was 05dd7403)
  [
    "59708f23bd0e3133219765b74b33f3a1391f0a27683ac3228399886847dd3a75",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.clean.arch",
  ],
  // RM9.21 (was 0d98b108)
  [
    "5433842d231011b02350aa4029ea308edda6627805a8dcc3233e7c9769b2a9a4",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.arch",
  ],
  // RM9.21 (was a28cb4ee)
  [
    "c34309a37f14a8bf308f061b8fe9d8658a1e7e4120e6ae6f700f5b1e09acf2c1",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.clean.arch",
  ],
  // RM9.21 (was aba0c203)
  [
    "c1b6bead3f811d835b7c36f00bc080c79b9e79573f1693118186482b52c8220c",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.arch",
  ],
  // RM9.21 (was 444131d4)
  [
    "d943fca76aaa15da4905f99a3df385312c01c7254c155dd7cda3ae6be390b05d",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.clean.arch",
  ],
  // RM9.21 (was a9a6da85)
  [
    "28a67be4f54925d68b6683fd5de86632f3e79732c206fddee4d0ac3fd5a929e2",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.arch",
  ],
  // RM9.21 (was 173fc286)
  [
    "58324f6e95588740da9cdebfa9ce81df5f7ecb47d02e0e1e49ffafb527a8d974",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.clean.arch",
  ],
  // RM9.21 (was b2c0b026)
  [
    "815d2a01c04ca8be4dc1863ee20296b9364bd05ea2ee790714efb03a1afb8d14",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.arch",
  ],
  // RM9.21 (was e43b4379)
  [
    "9faede014437aeaed0f800664dfe2f349ee88dd3c3d8455c391b00a903b79d7c",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.clean.arch",
  ],
  // RM9.21 (was a4b45ca5)
  [
    "c371e8807c5d9d9a361d1035fa9ceb4b5b332350e7fdda33d01babd1c12e37c0",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.arch",
  ],
  // RM9.21 (was 619f08d9)
  [
    "be8a3b4b61f8cfd81016d5a6092afc2e681feb95414ff0bc5f463013b9c9bf1a",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.clean.arch",
  ],
  // RM9.21 (was 6d4d8dd6)
  [
    "04df89532acf3069c808e621fffed949df0480f867713a21b695c8bbff18cf64",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.arch",
  ],
  // RM9.21 (was aa75da7f)
  [
    "d11d7465606ec8b582d2af5d8870ebffb8c331051e86cf21405dc4a2414e5ee1",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.clean.arch",
  ],
  // RM9.21 (was 494697d1)
  [
    "6178d7d7ab9b4f3296e3af764c7dd7c18714ca947670fc041e21aef9a0317604", // CV11 (was 79379547): W_HOB_NO_LANDING registered
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.arch",
  ],
  // RM9.21 (was 532441e2)
  [
    "46cad5c9f43c16b9d2d01fbd65f049f876d9d69a09378b7753bd100055c5ae7c", // CV11 (was 1b5904be): W_HOB_NO_LANDING registered
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.clean.arch",
  ],
  // RM9.21 (was 9bdb2831)
  [
    "d29aa1c39c622c4a514069a7d6273c220424c9305dc9a5638190308a1463159c",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.arch",
  ],
  // RM9.21 (was 8ccd42b1)
  [
    "7d1979b433f6ca92ae4d1d2f97d91b894e4f21f0067ac6d7c255ff56742ae0ba",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.clean.arch",
  ],
  // RM9.21 (was a031f4ab)
  [
    "2160d887023767eab878fb50e104aa355066d38f0c1f58cebf132b3b150b6d26",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.arch",
  ],
  // RM9.21 (was 59e3a74f)
  [
    "0aa9c3dca1a286a869da494a0a6bdd5a9c85b74599f707735b1b552e1cd72e76",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was 6db50984)
  [
    "5cf22aeafb7b506e19da27b03fcbaa9c264976034c3fc64fd0f089d02416bf55",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.arch",
  ],
  // RM9.21 (was c4376de7)
  [
    "6efc8d832091e8210e2c16fa239418fe6a5178d45f426bbae60e72a6a60c4fbe",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was 19f26a5a)
  [
    "8b177783ebc3d3e61e3b6152cc249fdaa09600817a4ce3b6a9f9ed6555f6c8db",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.arch",
  ],
  // RM9.21 (was 1a2b7cb0)
  [
    "dbe039fbbea4d5c6402dd327841de76fc66125f6d48be43ea5def2990a6a04ec",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.clean.arch",
  ],
  // RM9.21 (was 0272a4c7)
  [
    "59169c8f146d2ccd1ef540a15fb434060486939b0ceda7b660a3ea16aa036106",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.arch",
  ],
  // RM9.21 (was 0fd5031f)
  [
    "a5b0771b852d5cc1b93035caaeb184832885ec6106bd74a66debabdfcf6b8b2c",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.clean.arch",
  ],
  // RM9.21 (was 8d53abb7)
  [
    "3c1d7f59c25a4519286b4a1cfb576e99a7a828e1ba36d44bbe1ef2c2639a6110",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.arch",
  ],
  // RM9.21 (was b8386d00)
  [
    "af67cda1ec294da4fbe3ec5079f6722aa300bae362fe6600378cf224e6dd7201",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.clean.arch",
  ],
  // RM9.21 (was 74b3c2f3)
  [
    "2a3df6bf646eb0bb1d82c9bc1464a9c6ab59d8f3be3b2ee013f34838ad8a9329",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.arch",
  ],
  // RM9.21 (was 740e25d3)
  [
    "a53c32704cc7b65ff1d2171aa0d31a44e3fa9f05c159d66b292cfe1e1d6d2b65",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.clean.arch",
  ],
  // RM9.21 (was be1496e5)
  [
    "dfbc13df0a33fdfcbbaa7c0f92895946edb9550b20c0600844a7e5b574878e43",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.arch",
  ],
  // RM9.21 (was d5cde367)
  [
    "9a94491d7ea4f13f0139291be8c35e5b22917d71336dde31ab22b7f81c3c4f4f",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.clean.arch",
  ],
  // RM9.21 (was 38c8390b)
  [
    "c62868696ce5a91f4e9a4923edd39208910967668e2cf88d8cecedfbc6d744cd", // RM9.510: a free wall end stops on its last point (was 3d9af470).
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.arch",
  ],
  // RM9.21 (was f8907743)
  [
    "49f5324e64022c1c96f7730846e089badd73803fcfcef81ec13cda8c98c5f95d",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.clean.arch",
  ],
  // RM9.21 (was e6b1e074)
  [
    "885f5623996c6a6804762a36669fbcd687793f17873055aa1cadfcf0d95b8080",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.arch",
  ],
  // RM9.21 (was 95d6b27e)
  [
    "f23f3944566bc78132b6cece1f990a3bd11063d4b2555e0e86cde6db8724daaf",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.clean.arch",
  ],
  // RM9.21 (was 093a4b25)
  [
    "5103dac01ca5e4fbede9d263863272053acb62cd11768c8727adc91d2d1c914b",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.arch",
  ],
  // RM9.21 (was f8907743)
  [
    "49f5324e64022c1c96f7730846e089badd73803fcfcef81ec13cda8c98c5f95d",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.clean.arch",
  ],
  // RM9.21 (was 5aa8ab9e)
  [
    "182d07f8b82a916bcf7854a889eee083acffa609b4ad5fdb194f3479c8a84b25",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.arch",
  ],
  // RM9.21 (was c207a369)
  [
    "a34365049ab208a78104df23e5462c5428f936961b6da1ecb1ca9a892d4b02d6",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.clean.arch",
  ],
  // RM9.21 (was c9934a89)
  [
    "2cee211c47604e304465ca34a9fd455d9ea4485b4f413e251971728609879642", // RM9.510: a free wall end stops on its last point (was a167c80f).
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.arch",
  ],
  // RM9.21 (was de5e6dc6)
  [
    "7ca972fbb1f39fe206ab9f88aa2a4a2a7624ad884dc33a4728d74c9273e0f3ef",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.clean.arch",
  ],
  // RM9.21 (was 5b88cd74)
  [
    "d61dab24b35f23c4dbd7d7dcd6c222b1cb9270c5526701c3dd5d8bf368ead594", // RM9.510: a free wall end stops on its last point (was d84864c7).
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.arch",
  ],
  // RM9.21 (was f8907743)
  [
    "49f5324e64022c1c96f7730846e089badd73803fcfcef81ec13cda8c98c5f95d",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.clean.arch",
  ],
  // RM9.21 (was c61a3768)
  // RM9.347: bed-head warning added (was 688fdecc).
  [
    "ef1ac52f18c67d0a562bbc390e97e2f2a33766b488a46230b4818e0e04e3488c",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.arch",
  ],
  // RM9.21 (was 0210424c)
  // RM9.347: bed-head warning added (was a8b2ffc1).
  [
    "aacf651331963a8bf09fe7d494152c4e782fbbbb60968e829b0f2725e3eb0cc6",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.clean.arch",
  ],
  // RM9.21 (was 0b0366c3)
  [
    "ac7055d7c26d60a48e469d40bcb6c586af40429d0a459559c7313026f64420af",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.arch",
  ],
  // RM9.21 (was 57f97bf7)
  [
    "f951f293a12fdafcd8e2d27de86dfb23be13f6e0d1b1a217c8dc775da48c21b3",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  ],
  // RM9.21 (was 99bab858)
  [
    "d896040b74d707126e71b54317c7ef663ad73d68d6b68d714f604cad177feffa",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.arch",
  ],
  // RM9.21 (was d5350ae3)
  [
    "36be00788696ee5132505d6ab8789ab81e0c8dadd93ea18426aa7110d9ac0afb",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  ],
  // RM9.21 (was 01e6a1ac)
  [
    "fcf911bdd75700ae2715a3fb3f6eacd6a9e8ba74963e0642f20b596701e2c272",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  ],
  // RM9.21 (was 02bd3c0b)
  [
    "fea9cec17b88445e8962de3b854f67d9d4a7539adecaa63222d30449b944fcee",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.clean.arch",
  ],
  // RM9.21 (was e7666da1)
  [
    "f435b12ebe880f41fe458e8a03564b6a03fb960cd938044b55bcdb84aa81e161",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.arch",
  ],
  // RM9.21 (was 59dc47d4)
  [
    "f87699a78fe354283af6e323f63451b4f1284c786d01c6fcd153c5ff07443fa7",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.clean.arch",
  ],
  // RM9.21 (was 1b488912)
  [
    "e66e3e4d8a0f2471182f77a5fe7005af572110f2e47c28a7f9b395933a0f5eba",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.arch",
  ],
  // RM9.21 (was b3bf9b08)
  [
    "c630ea0c255432167b04b4e9eae9b0943f3cc2774a0f1e6ecf0a107064cdbf0f",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.clean.arch",
  ],
  ...transferRows("us-residential-advisory", [
    ["next-flight.arch", "ba40d3852dcf2ae0964457ddb5a222dfae095255ccc1891668324e28ce3292a0"],
    ["next-flight.clean.arch", "f576b15304df9c266fc4b217cb7e666e60cd987093589fe6f1bee0ed2ce2bcde"],
  ]),
  // RM9.21 (was a7570171)
  [
    "c4f0f59b1572b7f512557b37ec1968baf356826e1c20ed0ca554e22088bee671",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.arch",
  ],
  // RM9.21 (was 816609de)
  [
    "2d57ced8d791f9a3b5a8dc4ff49ba64995f4aa0e46ef6d1023fbd154a6bf0f17",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.clean.arch",
  ],
  // RM9.21 (was 27345e0e)
  [
    "3a315790161f1799d7c3385a2bc9f618190bdf43bce9fcb5ca3d6ad03a7ec53e",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.arch",
  ],
  // RM9.21 (was b5636705)
  [
    "7ef37f44dc5fe44406b9a212bec479f49f2712cf434d2c1281337774cb57bade",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.clean.arch",
  ],
  // RM9.21 (was 50ea42fa)
  [
    "d0fc959ed8d07f948998a9b875b75e33c398dd52defb314a6fd8e3efc495f584",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch",
  ],
  // RM9.21 (was b3bf9b08)
  [
    "c630ea0c255432167b04b4e9eae9b0943f3cc2774a0f1e6ecf0a107064cdbf0f",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch",
  ],
  // RM9.21 (was c75b5273)
  [
    "44e489d1c4f204496f8b9e35fd083be3a3442fd1b31e9c323552bfe8117d54fb",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.arch",
  ],
  // RM9.21 (was b9e6d5fb)
  [
    "af60ab0fa329b4f519bd344309cf3a03bdc68f41b02a83742bcbd0bc1d90f83c",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  ],
  // RM9.21 (was a027688f)
  [
    "fa2ab62643ebe87e57329190d74ca7dd0b08e2f8f1581a6fa5feaa9a6c46a469",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  ],
  // RM9.21 (was 675efb6c)
  [
    "e60bd4aea2dd6e2b011a0cf7837c477b940cca6da14455ec5cfc1d07a187671c",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  ],
  // RM9.21 (was 6400bab0)
  [
    "0888fa98c34b14be272a620304ade975a77c1433f7f61577ce2a1052f38ce715",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.arch",
  ],
  // RM9.21 (was 8147c38a)
  [
    "cef03bfc3d465332c90db8ef69d7f292c3625eda3eedea1f9f10137ac1a21674",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  ],
  // RM9.21 (was 0a12fcd9)
  [
    "ceeb097d5cba29a9213c4233f9f462e4e03e14955c8671f5b285cea9e12c25b8",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  ],
  // RM9.21 (was 84115946)
  [
    "66ebd30dc682f352980e137dd493c31c44997aa2cba29fa05b0babe2161a5ec0",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  ],
  // RM9.21 (was e9318466)
  [
    "fee3bec74d0f599543c55d8034f1fe6173eb69de0198fc7d6e40bcc0287005b0",
    "us-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.arch",
  ],
  // RM9.21 (was eaf96e97)
  [
    "d25a415fd5873d49892c9d08c8db89e2c688419a328fc733f3b9f99394bf1087",
    "us-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.good.arch",
  ],
  // RM9.21 (was 98cd4935)
  [
    "70b88f0be857d83d488a08eb4ad89366f623802bf7e8ef620316f7ec4f40b664",
    "us-residential-advisory",
    "test/taste-corpus/r12-single-aspect.arch",
  ],
  // RM9.21 (was fc9b0b0e)
  [
    "7e3c62ab3b240440807b02071748a09204db949e4ec5fc288f5e3d3d35607580",
    "us-residential-advisory",
    "test/taste-corpus/r12-single-aspect.good.arch",
  ],
  // RM9.21 (was a684d90f)
  [
    "14e34fe23f41b9ba18b3fb75840294b5a0929ff1af94b6379c47cd27d3012915",
    "us-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.arch",
  ],
  // RM9.21 (was f26e2381)
  [
    "c5ae117974c11dcd55a1be3e5b4d63820819dc7de83ac2e14696954414ab9724",
    "us-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.good.arch",
  ],
  // RM9.21 (was 79cbc113)
  [
    "b93cec42b3bd5f4ddbed30bfc699e8ba8ac876bb80cc47df50dbdd9b12d0182f",
    "us-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.arch",
  ],
  // RM9.21 (was 35722c61)
  [
    "88562c02fce724242d8dcfd19a5020187425f1274e1a2069ff617ab8aee5acc3",
    "us-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.good.arch",
  ],
  // RM9.21 (was c05ba9f8)
  [
    "60154d47750a5a1c72652519a243ee81521cf26703a6e49a696ffa39efff8396",
    "us-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.arch",
  ],
  // RM9.21 (was 8007cfe2)
  [
    "b9fe80fdaceb3b092e1aae7e7237c5303af57b32fc5432d847d4cd9c460bd625",
    "us-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.good.arch",
  ],
  // RM9.21 (was d81c23ac)
  [
    "aab683b0f28313175118d904f6af4d6c2bac836c2f45264dfdcedf1ab89200cd",
    "us-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.arch",
  ],
  // RM9.21 (was ba6f1d02)
  [
    "e0463d0bd2680ab29ecda0ebcac70901a23cc5e01715dc1aa9d05062ed1b6f57",
    "us-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.good.arch",
  ],
  // RM9.21 (was 1649bb9e)
  [
    "dfe1687d6f66252ee8179a8584275785bd772732d453129a73de3b8636bdc738",
    "us-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.arch",
  ],
  // RM9.21 (was b1e8ff42)
  [
    "27935597dccf51b6e210fe51604771bb83b76ae7a411492da3ccaa2375e8578f",
    "us-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.good.arch",
  ],
  // RM9.21 (was 99219aa6)
  [
    "31c85ad7f74cd8381c122b82a6c3e4a898029e5848d4ce2f77092952adc3384e",
    "us-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.arch",
  ],
  // RM9.21 (was 142d8db1)
  [
    "b4555c537d718df3f932ed7a4eab5a8cd02d9e2087b241c083891b1477092512",
    "us-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.good.arch",
  ],
  // RM9.21 (was b2bbc27f)
  [
    "cb64fcf2fab4ded60de72d5b9c5abcc42e5c113299451b431a80e15e929ba8c5",
    "us-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.arch",
  ],
  // RM9.21 (was 386793c4)
  [
    "c127fb7879487505f5dff518da54279b503b4128a8a41c75ea4ae7e44f721db6",
    "us-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.good.arch",
  ],
  // RM9.21 (was 2e477f55)
  [
    "124ece13cbe7cebf4f4473eaee0f64f48272bf29b6ad8492044d12653af225e2",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.arch",
  ],
  // RM9.21 (was 4e141605)
  [
    "9b8934f22b2e18d0204668c73a796b2e0e9e7ae8a0ac476f4e7066fe530a862c",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.good.arch",
  ],
  // RM9.21 (was 95389045)
  [
    "95ac51813b326ccad6fb4ceb6daae8bc35eabcfb275a6499159f17e875126edd",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-living.arch",
  ],
  // RM9.21 (was e1846187)
  [
    "282bffbdceb61c63e1041879e886918b2fb3b89119ed06e7c0e68f5a534d3810",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-living.good.arch",
  ],
  // RM9.21 (new row)
  [
    "9b8934f22b2e18d0204668c73a796b2e0e9e7ae8a0ac476f4e7066fe530a862c",
    "us-residential-advisory",
    "test/taste-corpus/r39-equal-bedrooms.arch",
  ],
  // RM9.21 (new row)
  [
    "2d37783590906b7b01ae436c72bdbf3cd40c59a0423cbd823fb7dc0dc41a331f",
    "us-residential-advisory",
    "test/taste-corpus/r39-equal-bedrooms.good.arch",
  ],
  // RM9.21 (new row)
  [
    "53f8f3e6dcfde4e717ca82817d407f1411c33fa292a27352869054163376929c",
    "us-residential-advisory",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.arch",
  ],
  // RM9.21 (new row)
  [
    "28dd25722e325179f8ec0a6bb2ffcf41a9a2e76e469dd112d6f545c87a51ed8c",
    "us-residential-advisory",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.good.arch",
  ],
  // RM9.21 (was ec1272a1)
  [
    "ff9979a25ceaec8fd412c40367de98e03b50288e33c276d17804ede3ddd88c27",
    "us-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.arch",
  ],
  // RM9.21 (was 52753db0)
  [
    "9b868442c18b85ea94169d2d7c173cf914c305756937b45ab72c06c8203e98fd",
    "us-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.good.arch",
  ],
  // RM9.21 (was 87215ea2)
  [
    "3345126c1122bf75dae6119e3786053160605561b74c96d349e47c0d6ec28d7c",
    "us-residential-advisory",
    "test/taste-corpus/r7-small-window.arch",
  ],
  // RM9.21 (was 2c77b8fe)
  [
    "acbee3732d5dc8aa805f45665a640791f65530b8d1e496c184373b833cbd44a6",
    "us-residential-advisory",
    "test/taste-corpus/r7-small-window.good.arch",
  ],
  // RM9.21 (was 411bb0a0)
  [
    "17b2803841a2a5de5e809beaf7acdc19273dfb04f5b56c1daf79c3ed84f5c0e9",
    "us-residential-advisory",
    "test/taste-corpus/r9-long-bedroom.arch",
  ],
  // RM9.21 (was a5e84691)
  [
    "67fa63d31de0656d85539bc9705f732ee01d6cdeefc8fad6a6ee359ab4386f3a",
    "us-residential-advisory",
    "test/taste-corpus/r9-long-bedroom.good.arch",
  ],
];

describe("taste digests", () => {
  it("recovers all three courtyard-family digests by removing only the R3, R14 and R38 inference note", {
    timeout: 60_000,
  }, () => {
    const source = TASTE_SOURCES.find((s) => s.name === "examples/courtyard-family.arch")!;
    const note =
      " Access: courtyard closure inferred from walls because no street or path is drawn. " +
      "Doors into a closed courtyard are excluded from entrances.";
    const previous = [
      ["540f143d1530c4d5865f967c72e37508eb64eca7a3e70294fe0b8a176eda5d86", "generic"],
      ["369df2d32469b9ec5bc80369b42d638b2be05a7922c171f9c7124736be8a8629", "cn-residential-advisory"],
      ["85cd20fadbf3b914ddff8bb7c5b580a7e0b92b00bf7911a0e2200c66728ee4e7", "us-residential-advisory"],
    ] as const;
    const rows: ByteRow[] = [];
    for (const [digest, profile] of previous) {
      const report = taste(source.src, { profile, world: TASTE_WORLD });
      const annotated = report.criteria.filter((c) => c.message.endsWith(note));
      expect(
        annotated.map((c) => c.id),
        profile,
      ).toEqual(["R3", "R14", "R38"]);
      for (const c of annotated) c.message = c.message.slice(0, -note.length);
      rows.push([profile, digest, sha256(JSON.stringify(report))]);
    }
    expectByteRows(rows);
  });

  it("the table covers every source under every profile but the inheriting one, and nothing else", () => {
    const want = TASTE_PROFILE_NAMES.filter((p) => p !== UK_INHERITS).flatMap((p) =>
      TASTE_SOURCES.map((s) => `${p} ${s.name}`),
    );
    expect(TABLE.map(([, p, n]) => `${p} ${n}`)).toEqual(want);
    expect(want.length).toBeGreaterThan(450);
  });

  it(`${UK_INHERITS} declares generic's numbers and reports generic's report but for profile and advisory`, async () => {
    await settleWorkerRpc();
    expect(TASTE_PROFILES[UK_INHERITS]).toEqual(TASTE_PROFILES.generic);
    expect(LINT_PROFILES[UK_INHERITS]).toBeDefined();
    const same = (
      a: {
        code?: string;
        level?: number;
        span?: { start: number; end: number };
      },
      b: typeof a,
    ) => a.code === b.code && a.level === b.level && a.span?.start === b.span?.start && a.span?.end === b.span?.end;
    for (const s of TASTE_SOURCES) {
      const g = taste(s.src, { world: TASTE_WORLD });
      const u = taste(s.src, { world: TASTE_WORLD, profile: UK_INHERITS });
      expect({ ...u, profile: g.profile, advisory: g.advisory }, s.name).toEqual(g);
      // Each default warning cancels one: a profile can judge one garage twice, for width and for depth.
      const left = lint(s.src, { world: TASTE_WORLD });
      const extra = lint(s.src, {
        world: TASTE_WORLD,
        profile: UK_INHERITS,
      }).filter((d) => {
        const at = left.findIndex((b) => same(b, d));
        if (at >= 0) left.splice(at, 1);
        return d.severity === "warning" && at < 0;
      });
      const counts: Array<{ code: string; warnings: number }> = [];
      for (const d of extra) {
        const row = counts.find((c) => c.code === d.code);
        if (row) row.warnings++;
        else counts.push({ code: d.code!, warnings: 1 });
      }
      expect(u.advisory, s.name).toEqual(counts);
      await yieldToEventLoop();
    }
  }, 300000);

  for (const [sha, profile, name] of TABLE) {
    it(`${profile} · ${name}`, () => {
      const s = TASTE_SOURCES.find((x) => x.name === name);
      expect(s, `${name} is no longer in the corpus`).toBeDefined();
      expect(tasteDigest(s!.src, profile)).toBe(sha);
    }, 30_000);
  }
});
