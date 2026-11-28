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
 */

import { describe, expect, it } from "vitest";
import { LINT_PROFILES, lint, TASTE_PROFILE_NAMES, TASTE_PROFILES, taste } from "../src/index.js";
import { TASTE_SOURCES, TASTE_WORLD, tasteDigest } from "./helpers/taste-sources.js";

/** The taste profile pinned by an equivalence law instead of a block (see the header). */
const UK_INHERITS = "uk-residential-advisory";

const TABLE: ReadonlyArray<[string, string, string]> = [
  // RM9.20 (was bd7fb87d)
  ["ad7bcafd8a6427d06434bebb2c799796204a31103b7b042cd53a43f5f06f8a00", "generic", "examples/accessible.arch"],
  // RM9.20 (was d9e94e09)
  ["0944abd8a0333da52017790f5bc0b43e1cc2cea42e6eb62f5a6bc1e79b7d23e8", "generic", "examples/aquarium.arch"],
  // RM9.20 (was c1d3b5ed)
  ["e20294a0112881b1bc75163221414c554a313ec4f8d758110bee4d9695bb0c4e", "generic", "examples/attached.arch"],
  // RM9.20 (was de4cb2f5)
  ["cf54e7ac85b9e5a631dfcfdb5c4f092ab920808a7f7b1cfc256a73a850435b72", "generic", "examples/bungalow.arch"],
  // RM9.20 (was 8cf4e3be)
  ["9d611f2f70041ddabfa5d81bd0e307d59e44896a1359ea4b8103a73c8816c9bf", "generic", "examples/classroom-block.arch"],
  // RM9.20 (was bf048e17)
  ["1952b4783ec5a534196def20ffef6917369202684fab29d50c43f3d224905b14", "generic", "examples/clinic.arch"],
  // RM9.20 (was eaf43630)
  ["61df2a0a14c33eaedf3cd8c36ddbccd5a249fe76ad7521748dfac687d50dff53", "generic", "examples/corner-cafe.arch"],
  // RM9.20 (was a5a0949f)
  ["4367a60e84523e565579b1af826c9e00e5238f66ae49e72053fe49b3ab817877", "generic", "examples/courtyard-family.arch"],
  // RM9.20 (was 9cdb8f33)
  ["d693fb08bf95044f63cb515ddf27470b9da194d2ed04fd4cfdd5acc777a702eb", "generic", "examples/courtyard-house.arch"],
  // RM9.20 (was 0aa2beb6)
  ["658635b2af90173237293f865a7de893f4628956c32bade0e7c01efab4b3e7ae", "generic", "examples/furnished-flat.arch"],
  // RM9.20 (was cc6ee1c6)
  ["ca0b3ff3d94d63f5d9f503be3a40ff7fb40481862a22f21cbd4332d7b27b1ed4", "generic", "examples/gallery-l.arch"],
  // RM9.20 (was 0f105e30)
  ["b4ebd9f4c48b45d441cc72d7f748aad42fa2a995d64cd29c81b464bbe25da98d", "generic", "examples/garden-house.arch"],
  // RM9.20 (was b4f76de2)
  ["a8a2f1ae9e0dc3e5859212d51bbf9e3470695474b865f11e36fd49199fc2e855", "generic", "examples/garden-loft.arch"],
  // RM9.20 (was 67ba40b4)
  ["3d563fbb6758f77ac2f1416b808479da976adefb564711ce7143f2c516a3ee11", "generic", "examples/hexagon-pavilion.arch"],
  // RM9.20 (was e15f6aa5)
  ["6c86bf9b16f97a6f559417180cfaa21190150513ca157191643467013145890a", "generic", "examples/hillside-villa.arch"],
  // RM9.20 (was ea7fb2fd)
  ["e65e24642f9b9dcce7eca11e623f26b01c38e80078aef6e4f25a62b844181f6c", "generic", "examples/imports.arch"],
  // RM9.20 (was 7029e5fb)
  ["38de080a12df40c959aa50fd6d74ee706f3f92b5b64a36da8e14c2f3ecc97ef9", "generic", "examples/knob-flat.arch"],
  // RM9.20 (was 286b0e8c)
  ["8c5076281c742f581f5b26e686a59bdcbacd93767e2fe7cc3da76f105b8e6f23", "generic", "examples/laneway-house.arch"],
  // RM9.20 (was 0f6f7d73)
  ["3422a9b7ae67bf8ef6e3535ad4d55891024d684da24f77ca4d6e8b1dbf4cdf6b", "generic", "examples/library.arch"],
  // RM9.20 (was dd7bc097)
  ["0903017e4674e8af28bf12369df3ccbe61b4f299dd7cafc9d019faaae6630bac", "generic", "examples/materials.arch"],
  // RM9.20 (was d4939dcb)
  ["d9e0c7d1c67e28371d87f7ad15f7a8dc9a36b0fd04192d4fd2da7dff231e9f03", "generic", "examples/museum-wing.arch"],
  // RM9.20 (was 156949f7)
  ["6ffb2128923c65eb4613348f60b7a1236ef2388bfb9a141cd95fcb522cf271e9", "generic", "examples/museum-wings.arch"],
  // RM9.20 (was 118dd711)
  ["4343c6a55e2d1c6ac5e69c21225dfff70437211db225a815acca1946ce430fa3", "generic", "examples/museum.arch"],
  // RM9.20 (was 5af3c84f)
  ["6b1d8efec23ed6dce242d8bdcaa036b17d699f19f09fc1038937b6d2c2687158", "generic", "examples/one-room.arch"],
  // RM9.20 (was b1abede6)
  ["c7086cab1a1751f7ee464ca85f4b134958a181a825793119f7601d55d8d0cd23", "generic", "examples/parametric.arch"],
  // RM9.20 (was 2e4231eb)
  ["83da6dfc93d30e1dac4771c810ee8166ccc9b371cc31f58c2afb9d1787094740", "generic", "examples/practice-office.arch"],
  // RM9.20 (was 23f62645)
  ["faba30970cb4cbe641142ae872c9046d6da3e1d0c361fcf5437d03acb8fc05db", "generic", "examples/relational.arch"],
  // RM9.20 (was 7d342c43)
  ["f09aee75b4f4b40c5b3a59929f78a6b1309eb653ebbbb597070e7e98782e488d", "generic", "examples/remodel.arch"],
  // RM9.20 (was 65b7880a)
  ["5a1e0b086b0b5c3c54fbfd9e2c1c2bb5633f025630b58cfd290199dff397f53b", "generic", "examples/sheet-notes.arch"],
  // RM9.20 (was b9c27bab)
  ["4ae92701607c0a5af2a850c64974413c780a0e1a651cffedbbd733f6088acecf", "generic", "examples/studio.arch"],
  // RM9.20 (was 7df6fc2a)
  ["9b0e5d8cef0ca7d725df94ede1b4aba5f9a1e98014cab33d59857db4248d1756", "generic", "examples/terrace-row.arch"],
  // RM9.20 (was a8749ba1)
  ["d907fc7f469b650880aedbe55dd62ee042a862f4aedf70e48ec0e9a57937c1ce", "generic", "examples/themed.arch"],
  // RM9.20 (was 3d1b451d)
  ["ffa7f243d861a76c6113767483e1c47e0b99b643067e1d269555b18f70afb831", "generic", "examples/tiny-house.arch"],
  // RM9.20 (was ec9af434)
  ["e158bb128e8d508c2139b468c88714c0fde08c287ba85c25a89f55a8cd714936", "generic", "examples/townhouse.arch"],
  // RM9.20 (was 6e4a3a92)
  ["30ac0c14ef8b40c57c25468adf59e6097553ed68fb5232254eca488cbdb72e4f", "generic", "examples/transit-hall.arch"],
  // RM9.20 (was b626092f)
  ["e96973bb8e929fea7ff2c51c7ab4ba04efe1bd895b7f3608ecd9ad49b975a57a", "generic", "examples/turning-stair.arch"],
  // RM9.20 (was 53c33f50)
  ["ac909dcc768c2f841ebb99af50bc2cedb7eec783bba65f4b8d2b83fb0b0e1a13", "generic", "examples/two-bed.arch"],
  // RM9.20 (was 5a568506)
  ["ce5c99c15ee3654ada5fc0002ecfb7b0e57935ee0276c72cee6fef609610742a", "generic", "examples/two-storey.arch"],
  // RM9.20 (was 5c425587)
  [
    "a44d4d049f6499cc16f908b2748af40aabadf1998562d427f3ee309d29b7d385",
    "generic",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.arch",
  ],
  // RM9.20 (was 5c425587)
  [
    "a44d4d049f6499cc16f908b2748af40aabadf1998562d427f3ee309d29b7d385",
    "generic",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.clean.arch",
  ],
  // RM9.20 (was 824d983c)
  [
    "c271c7c43b118bf7be0cc2c214adc328ddb083eb65e475305669560d46acc3d0",
    "generic",
    "test/defect-corpus/annotation-collisions/dim-text-lies.arch",
  ],
  // RM9.20 (was 6ba6238f)
  [
    "acfbb3179204eab53d95902e7ca66884ef8098e0a390c720851e4c1bb3e7aa9b",
    "generic",
    "test/defect-corpus/annotation-collisions/dim-text-lies.clean.arch",
  ],
  // RM9.20 (was eb469609)
  [
    "6dc2903af18135fb7a72022ebb3761a1e8a367199f59c2a3ba60d72c40aee459",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-bed.arch",
  ],
  // RM9.20 (was b9b2312c)
  [
    "2092041240ba5fee8e254b775eb64c506392b34ab0c92d85045a1b32c3c3d400",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-bed.clean.arch",
  ],
  // RM9.20 (was 68549ee2)
  [
    "65777820d3127b62ee67853e6c73530d1526dadbe7c542354405ea82945d1eb7",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-wc.arch",
  ],
  // RM9.20 (was df19af07)
  [
    "a899d84bceecd6fc8164d83468b1928d56a08979d4fd3a9e61d0961c822a83bf",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-wc.clean.arch",
  ],
  // RM9.20 (was eb9da4e4)
  [
    "3674c62f15255c591d13114e5b07a23987190931732544618a460c96260cff43",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-label.arch",
  ],
  // RM9.20 (was ce7e1f1d)
  [
    "47a28fe81a37c693e302bc7efdb532e913b00275bbd73676b8463a833422919e",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-label.clean.arch",
  ],
  // RM9.20 (was 75fa1717)
  [
    "05d74f34486a1f27e3f3491f82c5e2571a945f528fae24362d93df888b6fd5cd",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-piece.arch",
  ],
  // RM9.20 (was 74f71ab1)
  [
    "acdbf95e0e6a14b4eb4f2fd663bd12a5e2d9a2ebdfab9de2371e377a1062ab33",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-piece.clean.arch",
  ],
  // RM9.20 (was c54f0ef7)
  [
    "8df0da9a510e1f21bb9f99333752045aa04e7325e468b24226dfa59498896951",
    "generic",
    "test/defect-corpus/annotation-collisions/title-overflow.arch",
  ],
  // RM9.20 (was 1d608ee1)
  [
    "55fc1fc0e00f7b1b9ebef0b143b9fb061e1bce2414d377ba5de79dceca050cab",
    "generic",
    "test/defect-corpus/annotation-collisions/title-overflow.clean.arch",
  ],
  // RM9.20 (was d2625350)
  [
    "af284a9f71e7d054b6d101b7171a9ea3102de45e35357f5612929d6ecd3b562d",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.arch",
  ],
  // RM9.20 (was fa5ff196)
  [
    "3a6e6d5a9fe4a6291ec1aeb6c8dffef64002b2cf19d0f327765643066b87acad",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.clean.arch",
  ],
  // RM9.20 (was 6e4cf8c4)
  [
    "ef67731747cb51993278a5409266033ef8caa326b1176685ac2b64bfb49b339f",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.arch",
  ],
  // RM9.20 (was 2665f4fe)
  [
    "3baa0e7fdbf6d9060783f1fccf6accc7064499da490a988e7b984239bfa96ec7",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.clean.arch",
  ],
  // RM9.20 (was 64df58d4)
  [
    "9be8c4cb86c9f423714c69c2f16a1db61bedc4354d623bdba38fed7c323a9db0",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.arch",
  ],
  // RM9.20 (was ef19257d)
  [
    "f4b591c375631f5960e35d00ad4d5a935b8ecdfc09a1b732e06d0e03853ef915",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.clean.arch",
  ],
  // RM9.20 (was fc95a80f)
  [
    "bf47a36426705f8df338d7b54ec769a8238534ffdc4bed8da531692e7a43cf5c",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.arch",
  ],
  // RM9.20 (was 0873e6d6)
  [
    "27def3328e5f3a1ffdf348d0cad18f9d151ebe6ab6c86b348c97054ac4452315",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.clean.arch",
  ],
  // RM9.20 (was 97c65b14)
  [
    "c9ece8a7874264966461bc32de5b20bb2dc2777dfc53ebefd1ffe5d4cacc86c4",
    "generic",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.arch",
  ],
  // RM9.20 (was 461f687a)
  [
    "f2a4be8fe482429c857c002235ce7960ef40b23f684b45745792c80a26427808",
    "generic",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.clean.arch",
  ],
  // RM9.20 (was c7969ff4)
  [
    "8b82b7abf1c949bd2aab4b71f530615827d39b109896ccad9fde1fc902149533",
    "generic",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.arch",
  ],
  // RM9.20 (was 040dabca)
  [
    "fae73f2a85c3dcd2613ebf184d6727843b23a4b1e8529060da0ac23b559ff006",
    "generic",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.clean.arch",
  ],
  // RM9.20 (was 3d3b4832)
  [
    "accb69e94a25ed9ca76a457ae49997a6461b23bfcd84ee6e269a88f1d9085abf",
    "generic",
    "test/defect-corpus/circulation-privacy/door-onto-roof.arch",
  ],
  // RM9.20 (was baa18eb7)
  [
    "0e5aa17ce46efe9a1ddbfcdb58eca15c4cccbf1d187321ad57f325be2bcbcbaa",
    "generic",
    "test/defect-corpus/circulation-privacy/door-onto-roof.clean.arch",
  ],
  // RM9.20 (was 921e42fd)
  [
    "fe37c1b6d52b9916e135db243bf59a3ef94466c937d30169979e70560b2f4ae3",
    "generic",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.arch",
  ],
  // RM9.20 (was 1ce5f0eb)
  [
    "b52270380e804231df13f991b43b1de14fd77aed19497ef996f0cfa3b5624724",
    "generic",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.clean.arch",
  ],
  // RM9.20 (was 8d38d032)
  [
    "188a58557b976f6cb91ea138b83713013f6a4d3c849fd34fd72fc712e094e4ac",
    "generic",
    "test/defect-corpus/circulation-privacy/fire-door-inward.arch",
  ],
  // RM9.20 (was 8d38d032)
  [
    "188a58557b976f6cb91ea138b83713013f6a4d3c849fd34fd72fc712e094e4ac",
    "generic",
    "test/defect-corpus/circulation-privacy/fire-door-inward.clean.arch",
  ],
  // RM9.20 (was 2d766a5a)
  [
    "8281629d6254240378a89741e9e185c2d7f6c0652cc561c9b87294d33bf87af3",
    "generic",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.arch",
  ],
  // RM9.20 (was e9729074)
  [
    "e0cb80eb97f6be65685f944c71777ac9b51d71170cf987a3a64895d02bdd9223",
    "generic",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.clean.arch",
  ],
  // RM9.20 (was e9249376)
  [
    "960f49a5ef075dfb1828b3b5d078e6b01a2889779e1b31ef6f5cf75235f8232d",
    "generic",
    "test/defect-corpus/circulation-privacy/two-bed-chain.arch",
  ],
  // RM9.20 (was 0712e64d)
  [
    "ed5b0a21dca50373571cc6fcf49ac154ffec8eaec53ceb8cef82080ca9964104",
    "generic",
    "test/defect-corpus/circulation-privacy/two-bed-chain.clean.arch",
  ],
  // RM9.20 (was 9027838e)
  [
    "057acf9b97ae1fb2d7489737e509ba0b5d4b8e9ccc0ca318c9c27abfd55bf71d",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-dining.arch",
  ],
  // RM9.20 (was 06b12ddb)
  [
    "310d01e5499ee63f1a26e5f2f35c9cab06f811d6e1e71598f7cbf7ca2dd7d79c",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-dining.clean.arch",
  ],
  // RM9.20 (was 99bd61a1)
  [
    "9090c22d0aff7547e03abce7eba2b1762b8a8b3512373ba8c089c98a16b32719",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-servery.arch",
  ],
  // RM9.20 (was 1f1a5c9b)
  [
    "3b7aee85b7e37680bbc732d09b07a58d4458f3ac6a9cdc161b6cc66c472552a1",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-servery.clean.arch",
  ],
  // RM9.20 (was 36633cb5)
  [
    "99a2cbfd684c4561138f25fe950c6e3851738b716bc4045af3c67384d71c6f6a",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.arch",
  ],
  // RM9.20 (was 76824af7)
  [
    "fb31ac0897a4a431df7e79ca98e073e7ea2f68ff21fd4a80548e5121d58776ba",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.clean.arch",
  ],
  // RM9.20 (was 76906dcc)
  [
    "eaaabe0c1097895a0814efee703af25e93979c8b8e6ecf891592edb4913e0cff",
    "generic",
    "test/defect-corpus/clearances/accessible-wc-pan-far.arch",
  ],
  // RM9.20 (was e1a60b17)
  [
    "ef2dc644ddf257d22cae58a9d0ce18c6982186a277f20d674207252874587ca9",
    "generic",
    "test/defect-corpus/clearances/accessible-wc-pan-far.clean.arch",
  ],
  // RM9.20 (was 81566a23)
  [
    "d37aa03675d09387665547345026bb17f5f825f2bd81be714cb17b8c272b0df2",
    "generic",
    "test/defect-corpus/clearances/bed-before-door-face.arch",
  ],
  // RM9.20 (was 18d08c0f)
  [
    "0c3980a5728a80da87a9a0c5ce5a2d14bb01b8d6e41528d126cb5d09066e4a5f",
    "generic",
    "test/defect-corpus/clearances/bed-before-door-face.clean.arch",
  ],
  // RM9.20 (was 4f547d46)
  [
    "897d3a8209dba5c07468ecde2e1a02959da35a1ab7eba4634d7789c80e85fd82",
    "generic",
    "test/defect-corpus/clearances/bed-blocks-alcove.arch",
  ],
  // RM9.20 (was bef8d31a)
  [
    "1b097a9ffc6218c5c0a7cd6d15d772fd9f4e8bc2565f8d59e063624ee26ffa05",
    "generic",
    "test/defect-corpus/clearances/bed-blocks-alcove.clean.arch",
  ],
  // RM9.20 (was af29801c)
  [
    "a3712f3584d0219db85d424d1d36d8f6e0692b7f41aaec5f8d4e099ebb2e4cb5",
    "generic",
    "test/defect-corpus/clearances/bed-undersized.arch",
  ],
  // RM9.20 (was 9c5d7106)
  [
    "d8cee67233c308b3d4753749d765b0b0b000522eb0c91b22f1910279f7e495cc",
    "generic",
    "test/defect-corpus/clearances/bed-undersized.clean.arch",
  ],
  // RM9.20 (was e77fca9c)
  [
    "644600a2f91ed2eed889830d57cd95b72dd0fe67a2ebb32e6f9061901906453b",
    "generic",
    "test/defect-corpus/clearances/bench-across-opening.arch",
  ],
  // RM9.20 (was ea4a7eeb)
  [
    "d3e5a496d03ba14a57f62d78eaafba6a6194947698f7a5700fd2d933d29aa02f",
    "generic",
    "test/defect-corpus/clearances/bench-across-opening.clean.arch",
  ],
  // RM9.20 (was ea4a7eeb)
  [
    "d3e5a496d03ba14a57f62d78eaafba6a6194947698f7a5700fd2d933d29aa02f",
    "generic",
    "test/defect-corpus/clearances/bench-diagonal-pinch.arch",
  ],
  // RM9.20 (was ea4a7eeb)
  [
    "d3e5a496d03ba14a57f62d78eaafba6a6194947698f7a5700fd2d933d29aa02f",
    "generic",
    "test/defect-corpus/clearances/bench-diagonal-pinch.clean.arch",
  ],
  // RM9.20 (was f182a230)
  [
    "317289e588bd439d51f664cf99117ee873b3f9692fde4962203221353884b16b",
    "generic",
    "test/defect-corpus/clearances/desk-in-opening.arch",
  ],
  // RM9.20 (was c57b36b1)
  [
    "ff33629d6a7f099c49c72a022b25e62afc91cc8bdf4f05dff276ad612e6aa690",
    "generic",
    "test/defect-corpus/clearances/desk-in-opening.clean.arch",
  ],
  // RM9.20 (was 6693db49)
  [
    "7d3f325d1d694ba3e5c2352adb87ede84d877bb96505bb201042dfcb6c0d6720",
    "generic",
    "test/defect-corpus/clearances/exit-approach-blocked.arch",
  ],
  // RM9.20 (was e7ecc052)
  [
    "d9d791ae89717a7dd05a634a771106774bbe4afb4bb8d79cc1250e7751720510",
    "generic",
    "test/defect-corpus/clearances/exit-approach-blocked.clean.arch",
  ],
  // RM9.20 (was e8ffb619)
  [
    "804dc85b98f5a0c2d89bdeca24117ea5e5fb09e5796a58263cd895a9d16bfd6b",
    "generic",
    "test/defect-corpus/clearances/fridge-in-swing.arch",
  ],
  // RM9.20 (was cedce5da)
  [
    "2bf87385aa39ae87b75e34301ac3fd9a0d72239119b996d3982cb558504dd9b9",
    "generic",
    "test/defect-corpus/clearances/fridge-in-swing.clean.arch",
  ],
  // RM9.20 (was 307def47)
  [
    "fff63a4699e2a56bb5899bc34f3e040c2214fdadc2106fbf635c11c167d56db8",
    "generic",
    "test/defect-corpus/clearances/fridge-over-window-end.arch",
  ],
  // RM9.20 (was 8e6bd041)
  [
    "ce39a03d651b5588a2276c6ea6264f3542fcd5b6364d73f182efc1ed4b7f519a",
    "generic",
    "test/defect-corpus/clearances/fridge-over-window-end.clean.arch",
  ],
  // RM9.20 (was 25eba315)
  [
    "5e4b790992814ee71eca666981b5e1217ada7f638a950102fcb4ea458829ec9c",
    "generic",
    "test/defect-corpus/clearances/fridge-over-window.arch",
  ],
  // RM9.20 (was 030e8122)
  [
    "b22fe4be4b9d79a3207e061b9da902340ed08f48b96f03070020c35d755f5014",
    "generic",
    "test/defect-corpus/clearances/fridge-over-window.clean.arch",
  ],
  // RM9.20 (was 3f9c5815)
  [
    "678aa1b092479acd23c4d5f05658a2b992bf50e74e89b0a027464a986e4954e4",
    "generic",
    "test/defect-corpus/clearances/garage-door-undersized.arch",
  ],
  // RM9.20 (was 63980ef2)
  [
    "7d187a2246d197f4e0d64205aa8a57d535dfcd5abf7e8dc4e6f29c830ef40223",
    "generic",
    "test/defect-corpus/clearances/garage-door-undersized.clean.arch",
  ],
  // RM9.20 (was 3fe21082)
  [
    "7fa7ff04eb7f47cc3c03b2431c8d0434213eeff45c49b0e9ec52958bb9200052",
    "generic",
    "test/defect-corpus/clearances/garage-too-shallow.arch",
  ],
  // RM9.20 (was 63980ef2)
  [
    "7d187a2246d197f4e0d64205aa8a57d535dfcd5abf7e8dc4e6f29c830ef40223",
    "generic",
    "test/defect-corpus/clearances/garage-too-shallow.clean.arch",
  ],
  // RM9.20 (was 7887b37b)
  [
    "2beaab8d7833a237472ac99571e8a3d6b81a8e50e03376394faf771e1d9bd3f7",
    "generic",
    "test/defect-corpus/clearances/hob-against-fridge.arch",
  ],
  // RM9.20 (was 60e93d4e)
  [
    "346f060e81588ac59ee2fed1ac8a174d7988643b1820d4a5b9b8f922df3b1a4d",
    "generic",
    "test/defect-corpus/clearances/hob-against-fridge.clean.arch",
  ],
  // RM9.20 (was fe98d6e3)
  [
    "873c922db64134135df28af071d0c00b8f2fef28fabeb3912324643b77d73519",
    "generic",
    "test/defect-corpus/clearances/hob-under-window.arch",
  ],
  // RM9.20 (was 0f016261)
  [
    "bd56e59acf9d7b4eb7900dd544a8cdb6904f9ba93f0d176208726dbc34996c54",
    "generic",
    "test/defect-corpus/clearances/hob-under-window.clean.arch",
  ],
  // RM9.20 (was cadf2c20)
  [
    "ac5088faa48c7a4bfc20f61067398d83071d80967ad47089037b4e38bad0aa6f",
    "generic",
    "test/defect-corpus/clearances/leaf-across-doorway.arch",
  ],
  // RM9.20 (was 77b073d2)
  [
    "3e7635bf874119e7fa7f285b86d051842c0ceaa9663b0eded3aa33f443084534",
    "generic",
    "test/defect-corpus/clearances/leaf-across-doorway.clean.arch",
  ],
  // RM9.20 (was fa7a3ddc)
  [
    "88da628ad009973ac111fa3d822e597b2125078669e16273c13401f836837258",
    "generic",
    "test/defect-corpus/clearances/masked-route-balcony-door.arch",
  ],
  // RM9.20 (was a93d2386)
  [
    "6688646bc43bc1f25ffb829eb4220fba52d2c64b0a65b0bacb8fe8a8e3c915dc",
    "generic",
    "test/defect-corpus/clearances/masked-route-balcony-door.clean.arch",
  ],
  // RM9.20 (was f9f5711f)
  [
    "677e73ede58c24cd6d9bbe9beb3137dac18502501544d99f557b68ee3893da3c",
    "generic",
    "test/defect-corpus/clearances/masked-route-patio-door.arch",
  ],
  // RM9.20 (was 645d001a)
  [
    "08e71e58e3d55bcef7fb682f6ccf6cdb74e78975adbe88dae74e0554d07d0b9a",
    "generic",
    "test/defect-corpus/clearances/masked-route-patio-door.clean.arch",
  ],
  // RM9.20 (was f6db0c4a)
  [
    "621ddb4c2e90f0a717bb7e7f2650a4b829f4e62d9d4b684b2f353eae1635bc7f",
    "generic",
    "test/defect-corpus/clearances/seat-faces-wall.arch",
  ],
  // RM9.20 (was b5d0028a)
  [
    "11f57f1200bae4b508feb1d04c21c3e9a81a7ed835c712ba9cc34f1ecaa33a99",
    "generic",
    "test/defect-corpus/clearances/seat-faces-wall.clean.arch",
  ],
  // RM9.20 (was 6a814cd1)
  [
    "362be3508392e2fdcd7aa909708e0bbd28ee03f42bd43b0c2938ddf9cf09c642",
    "generic",
    "test/defect-corpus/clearances/seat-facing-away.arch",
  ],
  // RM9.20 (was b3d463af)
  [
    "b236646646c22b2b1b86c722e25b93ccaa1776cca19c315362a6e5cc510e1480",
    "generic",
    "test/defect-corpus/clearances/seat-facing-away.clean.arch",
  ],
  // RM9.20 (was 58574fa8)
  [
    "e66577abdb586b3edec419fff15e2d3a0b063d722c97b36536b2ce4d712e9184",
    "generic",
    "test/defect-corpus/clearances/single-leaf-2400.arch",
  ],
  // RM9.20 (was 63980ef2)
  [
    "547946093d3acd51586e496b4874abd5b5d1fb2229325585d18ae4c3fda6d39e",
    "generic",
    "test/defect-corpus/clearances/single-leaf-2400.clean.arch",
  ],
  // RM9.20 (was 32e765c7)
  [
    "ed34423efd44b445a919fd74f1d738c6fde802bd7f037f781aabd94e392345ce",
    "generic",
    "test/defect-corpus/clearances/sofa-l-transposed.arch",
  ],
  // RM9.20 (was f46092eb)
  [
    "8941928bfe1bbd07ad021755b9f339615f9066ca08b77b8a508fce2127841df1",
    "generic",
    "test/defect-corpus/clearances/sofa-l-transposed.clean.arch",
  ],
  // RM9.20 (was 129d710c)
  [
    "c5dfa5dbc3bdf53f9677be5ac58ef5b13fb5f920b6eea7e0abfa8557bc6f2aab",
    "generic",
    "test/defect-corpus/clearances/sofa-transposed.arch",
  ],
  // RM9.20 (was 129d710c)
  [
    "c5dfa5dbc3bdf53f9677be5ac58ef5b13fb5f920b6eea7e0abfa8557bc6f2aab",
    "generic",
    "test/defect-corpus/clearances/sofa-transposed.clean.arch",
  ],
  // RM9.20 (was f3ec6313)
  [
    "69f535a7b109a655da5e0926ec0491404234e46c8193048579693c32add3d16a",
    "generic",
    "test/defect-corpus/clearances/wardrobe-faces-bed.arch",
  ],
  // RM9.20 (was f3ec6313)
  [
    "69f535a7b109a655da5e0926ec0491404234e46c8193048579693c32add3d16a",
    "generic",
    "test/defect-corpus/clearances/wardrobe-faces-bed.clean.arch",
  ],
  // RM9.20 (was 988b0f72)
  [
    "0932e856b0a214c859377b982ce6fd9b20f5205b89333f04d2c25bbada300606",
    "generic",
    "test/defect-corpus/clearances/wardrobe-front-550.arch",
  ],
  // RM9.20 (was 988b0f72)
  [
    "0932e856b0a214c859377b982ce6fd9b20f5205b89333f04d2c25bbada300606",
    "generic",
    "test/defect-corpus/clearances/wardrobe-front-550.clean.arch",
  ],
  // RM9.20 (was 16c03092)
  [
    "80912a837af39ff26999261a67b4ed4d579837a718bb5f714f9ff15b6055e74e",
    "generic",
    "test/defect-corpus/clearances/wc-centre-to-basin.arch",
  ],
  // RM9.20 (was 8fb97325)
  [
    "011776b1a83baea2ba8327bb56f012e17465199e4be8af16ce7f798ad5334e56",
    "generic",
    "test/defect-corpus/clearances/wc-centre-to-basin.clean.arch",
  ],
  // RM9.20 (was 9c5a2092)
  [
    "d5a52cc90a0fdad39a09fd20bc09f67b9b3fab66060a3f58fa0896be59ca818c",
    "generic",
    "test/defect-corpus/clearances/wc-side-clearance.arch",
  ],
  // RM9.20 (was cbddce88)
  [
    "a4735cd29ed48c609db52e09c73da1e818f1852413538126bc72fa5e3f22045b",
    "generic",
    "test/defect-corpus/clearances/wc-side-clearance.clean.arch",
  ],
  // RM9.20 (was f33bb24d)
  [
    "6e59cabbd54bdbf5b6cb03b1c01948bec84bba27d989af6dde1163de3a0e015e",
    "generic",
    "test/defect-corpus/daylight/accessible-living-no-window.arch",
  ],
  // RM9.20 (was 9d46b615)
  [
    "cb89cf04ccf8487dea1f3832eabff2edc3ab57ef595f4d552bb26b7a59574733",
    "generic",
    "test/defect-corpus/daylight/accessible-living-no-window.clean.arch",
  ],
  // RM9.20 (was 36f43697)
  [
    "5c55b7733068bf428a8d853cd16fb041a56f8b427a3877e3d37e10e7514af772",
    "generic",
    "test/defect-corpus/daylight/bedroom-no-window.arch",
  ],
  // RM9.20 (was 79cc03ce)
  [
    "e45c42e79b69e896332b6f873c6ac46c813a7043aecbf033af0c9c914b0c47db",
    "generic",
    "test/defect-corpus/daylight/bedroom-no-window.clean.arch",
  ],
  // RM9.20 (was c3034759)
  [
    "f114701751ae68b7e30cb62580c0d3e1b5675346000b7a573989fbd7a5234528",
    "generic",
    "test/defect-corpus/daylight/living-bay-no-window.arch",
  ],
  // RM9.20 (was d9370975)
  [
    "dd692fff6aff7c9d78d5cfc92a5317fd415297ede2898d7d153ad1a7512a6f01",
    "generic",
    "test/defect-corpus/daylight/living-bay-no-window.clean.arch",
  ],
  // RM9.20 (was 3dd631ef)
  [
    "85d2577e5cc6595ffd02a4d86c366a49ae3993f5c7dd80caf752fdd65b54a9fd",
    "generic",
    "test/defect-corpus/daylight/living-label-no-window.arch",
  ],
  // RM9.20 (was f788c43f)
  [
    "21907ba4a5c28b798dede481f66122a56191cf484ad759f811f47b90b0cc0174",
    "generic",
    "test/defect-corpus/daylight/living-label-no-window.clean.arch",
  ],
  // RM9.20 (was 26894ff7)
  [
    "0f8f244d32fa2d14f7b72f0c6907b1afe67e2559bf08889e7efd7180373b2f20",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.arch",
  ],
  // RM9.20 (was a2a161b7)
  [
    "b6b7f04671345334f73bf6b37cdf6411ef7ac15a04634148bbb5952ad1b9ce8b",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.clean.arch",
  ],
  // RM9.20 (was fa27753d)
  [
    "40c088e566216dd691a6875f6bf5b11823204b88de81f0cab261a6f157d83793",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.arch",
  ],
  // RM9.20 (was 1100073e)
  [
    "cdc81083477238835a684fc8b5737a90bdde010abb8a1a14cedcdbae32f72b28",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.clean.arch",
  ],
  // RM9.20 (was c0242579)
  [
    "c428315a91af82a8c00c40367d556e9ab85764d01db04eeff236e6353490f769",
    "generic",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.arch",
  ],
  // RM9.20 (was 946e1ef6)
  [
    "ed8bcd717d12978c859bec73db354993cad9541f0f4ce57633879c0d2820cfba",
    "generic",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.clean.arch",
  ],
  // RM9.20 (was d0a63dc4)
  [
    "8d83a75ceb91ef4f7e253a4f158813a76a7a218c091ea38bcd328747745e4750",
    "generic",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.arch",
  ],
  // RM9.20 (was 2145ca87)
  [
    "cbaaadb8881114190ab2ad35d4b125293d065ad11d1920bf0754ad79e559fd25",
    "generic",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.clean.arch",
  ],
  // RM9.20 (was 57584111)
  [
    "db7be766ee80d2115e8e970302fead97773423adf1a669e830eb49789ca39e59",
    "generic",
    "test/defect-corpus/missing-defining-contents/dining-no-table.arch",
  ],
  // RM9.20 (was b173667d)
  [
    "4676e4e05509c5baccdc2c48a1c5ffe0f867425e3644327961119e38fbd211e9",
    "generic",
    "test/defect-corpus/missing-defining-contents/dining-no-table.clean.arch",
  ],
  // RM9.20 (was 7ef707db)
  [
    "ee195bddd9784b9e8fdef57e9ff111f4e20556a3f0284efb50c97a0ad4e23a36",
    "generic",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.arch",
  ],
  // RM9.20 (was 5b677870)
  [
    "92b834bb3e2367fdc705d126d1134d6974881705cbc4b6e48cfd924d58b83570",
    "generic",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.clean.arch",
  ],
  // RM9.20 (was 68a1bc39)
  [
    "d8e94c22bf8d557cb092a3ac55c1b75ae107d44de8bc64233fc05c3983fa41f4",
    "generic",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.arch",
  ],
  // RM9.20 (was 874889d8)
  [
    "2e87a1352860d37f64af905909fdb3aa19540ca6dc51ba052d38a1f445e55a21",
    "generic",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.clean.arch",
  ],
  // RM9.20 (was 1b12c1be)
  [
    "118a5ba7191dcfc23bfc982cda73683a4706a5c5878eef27aa2af084be98992a",
    "generic",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.arch",
  ],
  // RM9.20 (was 4ed72e5d)
  [
    "942a037076372ed60db7e5b9c22b6d3547aa3b5ddc4f46b6265aee7ba988ca97",
    "generic",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.clean.arch",
  ],
  // RM9.20 (was b7ff48be)
  [
    "4780b9bcfef7a6d31e6c75d9fbf1ffaa3f71af83165460f553fe0d480e700dec",
    "generic",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.arch",
  ],
  // RM9.20 (was d2b84994)
  [
    "f9b0938e3f4c4db8b271b5f22ea1f6e2a6a4eb315e03ae9aa18bfe051bf7ba92",
    "generic",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.clean.arch",
  ],
  // RM9.20 (was 5c425587)
  [
    "a44d4d049f6499cc16f908b2748af40aabadf1998562d427f3ee309d29b7d385",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.arch",
  ],
  // RM9.20 (was edbbdca0)
  [
    "03f22ee229b3c4966ac95165a1a96214f89fd0a2b7b83d8f54c031456b8d5c13",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.clean.arch",
  ],
  // RM9.20 (was 25bdbe21)
  [
    "e5e4d39115158f61bbfa19aff4831f210dfa9ecc10f32a7738dfb7133a890ba8",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.arch",
  ],
  // RM9.20 (was ee748855)
  [
    "9a6e4b7a6728ea9c8fba65b528eeaae5bcbece6e0793831de8d1abfc49595adf",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.clean.arch",
  ],
  // RM9.20 (was c2793762)
  [
    "9aca86c05fee96b7f327276d962e6d84d8b676de774be20240e581f9f49a8488",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.arch",
  ],
  // RM9.20 (was 361cf87d)
  [
    "fb06a3a854e8cbe6abd23beab095d54388d3010b5a6c005ff60d6d73ea09d507",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.clean.arch",
  ],
  // RM9.20 (was 8edea58e)
  [
    "79fd711fe50df2b637647e2933d94165e00feddf98548d2824b7bdfd3f03784c",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.arch",
  ],
  // RM9.20 (was 697ac7d5)
  [
    "b1e6c15119ba812182701626f745eec028c154a3c36df01a77cb64d3aad0ff70",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.clean.arch",
  ],
  // RM9.20 (was d6d30530)
  [
    "a5a154b7737e1d7b3803b5969470270191afd0e9a8bd0f8487b5855961bc745c",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.arch",
  ],
  // RM9.20 (was 5edb5947)
  [
    "795caf6e2bb5dbf5fe7a3a89c450de77fafa7bc6796fcb02826499a5b37e31ec",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.clean.arch",
  ],
  // RM9.20 (was 46ad841f)
  [
    "85a6a94867c6d216e30a7de27180695e34fcd9814445ccf8691f8e4b9d6e468d",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.arch",
  ],
  // RM9.20 (was 09a46031)
  [
    "3275c02dcdd2fa99299aa0cd8d6045e0e0ca4cd92d40ee59b40b586a9780ecd0",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.clean.arch",
  ],
  // RM9.20 (was 54207afe)
  [
    "2b1aa675d82d4a70e92b9997ed6b6d18fe0dc142d0d1e1d8c23657735bf01a97",
    "generic",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.arch",
  ],
  // RM9.20 (was 9722e924)
  [
    "65eebf87a4838050565c9be42c53a5e649d74eb0bb74b6f05a54a88b19f68e60",
    "generic",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.clean.arch",
  ],
  // RM9.20 (was 55b846c2)
  [
    "ecb861052195ba59cb9962e9a59f568e45985d40b15e7ffe75f83f251879e9b1",
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.arch",
  ],
  // RM9.20 (was 5d1e604f)
  [
    "8edd4923adb15cb332d060015813df12595ef1b8caffba031a2e053cf235bb66",
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.clean.arch",
  ],
  // RM9.20 (was a17c2493)
  [
    "c32162443261a71212cd9226d7fb16746d7d90a93ce4ccf19d212201ea4ccd1d",
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.arch",
  ],
  // RM9.20 (was 9e53c770)
  [
    "2855a5cc726466037d93604ca6f9ffcae76df0b89661dd6ad6ee6dee61f4ebce",
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.clean.arch",
  ],
  // RM9.20 (was 72a6fa1e)
  [
    "00fedef19df882da26aba58aa92dd5f95dd2f0ddeacfaac32403c544f5d9510d",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.arch",
  ],
  // RM9.20 (was 2bd70253)
  [
    "d386e4e012bf3f28a6edcc72f63a71cc3f736460d18cd3e9ca8addc6d4564806",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.clean.arch",
  ],
  // RM9.20 (was 4af67354)
  [
    "786455267bbd0786005d1c1f8577443b8e9a9e025869d4631226c22b3b3f8f00",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.arch",
  ],
  // RM9.20 (was 590caf60)
  [
    "76bf22fe348cab74e73da693b79caa0bd19388e254be6abcb00e0cf6b9ab063a",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.clean.arch",
  ],
  // RM9.20 (was b4c4c454)
  [
    "c1f7a10e77ce444a812a6e9a1d0a4f010580ea180861e558cc2f6d488774eef6",
    "generic",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.arch",
  ],
  // RM9.20 (was fccd7f62)
  [
    "ab77e1b64a751f9d82c8d1b42bd317def9723f39e7e4224def4ed0a65c776475",
    "generic",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.clean.arch",
  ],
  // RM9.20 (was 086f6d18)
  [
    "c73f9b61dd0022aab84ead63105fb2c77e9e8afb8f0babef4c46dc691f06c132",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.arch",
  ],
  // RM9.20 (was adeab5c4)
  [
    "0ec9ab9aa9b0650fe78f5c8f1eb4598db1d7f792a4ee4f8d8d5cfdc4c42dc562",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.clean.arch",
  ],
  // RM9.20 (was 61f05301)
  [
    "889adf3b1ab09a39e24d58dc1027202768a489c72a6d1bd6b204b9426cc10dbf",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.arch",
  ],
  // RM9.20 (was 5ccde579)
  [
    "0aeff91117d4506b0194f7b0b471d49a884b68dc754aa132e9acf384ed8f93dd",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.clean.arch",
  ],
  // RM9.20 (was 16e17c18)
  [
    "d2e1001aa07aafadff59fffd4454df0a5a005e2f203c2c03c9fd6aa8385b6260",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.arch",
  ],
  // RM9.20 (was 5d2cbca2)
  [
    "35cc399f8540a75fb4ee284ea4915e71717c9963b9d6d8f6f07e8ed5b9fd65de",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.clean.arch",
  ],
  // RM9.20 (was 5e6f22a4)
  [
    "f6fc05084a692d50fceab0e1d59ad950daaba88c53fe1816d597cdedf33ddeab",
    "generic",
    "test/defect-corpus/space-not-enclosed/bath-open-side.arch",
  ],
  // RM9.20 (was 236d48f9)
  [
    "a2879672af2c9213cc22c0c6671fb69b1e2695b5381283c0157d871cdbd53090",
    "generic",
    "test/defect-corpus/space-not-enclosed/bath-open-side.clean.arch",
  ],
  // RM9.20 (was f4491b01)
  [
    "1c168500b484417fcc68fe7cb106bb0bcd137b0ef76605c31caff0f720d99a94",
    "generic",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.arch",
  ],
  // RM9.20 (was 6fa02cf1)
  [
    "2da6030a81e422e7a531261fc56872b0f0a668ef38177d201db4990b31b3de60",
    "generic",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.clean.arch",
  ],
  // RM9.20 (was 45957d7c)
  [
    "9ced24afd848bbff6e744a742644f1629a53668cdb0ebb4c6de7b24bc66954df",
    "generic",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.arch",
  ],
  // RM9.20 (was c77ecea0)
  [
    "e6a09a267b4c46407c22f5247fdb30861c5b65140d4a2fd82886625123228f3d",
    "generic",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.clean.arch",
  ],
  // RM9.20 (was ad644118)
  [
    "643558318c6bc76b2fa6a51ba0cde3311c2e5ed5cd492126a4ee8298ef50feac",
    "generic",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.arch",
  ],
  // RM9.20 (was 34cb6be6)
  [
    "fc905b795cd079cf334721c8cc4f289585173d3e59d5b5abb9659f7f5e12a3ee",
    "generic",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.clean.arch",
  ],
  // RM9.20 (was 81d284f0)
  [
    "eacbd30c2af3d2ef6f4d50b4ca1f2f6ee0a989df928df59bd3e2e12bdd6925d7",
    "generic",
    "test/defect-corpus/space-not-enclosed/room-past-shell.arch",
  ],
  // RM9.20 (was c77ecea0)
  [
    "e6a09a267b4c46407c22f5247fdb30861c5b65140d4a2fd82886625123228f3d",
    "generic",
    "test/defect-corpus/space-not-enclosed/room-past-shell.clean.arch",
  ],
  // RM9.20 (was f14b04fa)
  [
    "d885422e34c5f3686a8c7201272970a705852ec50ceabff1490d5de0d9d699d8",
    "generic",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.arch",
  ],
  // RM9.20 (was d49df168)
  [
    "88203008084c4a35a52d419ec1ba137b90c06dc5f287cf61efb0b542ea03c138",
    "generic",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.clean.arch",
  ],
  // RM9.20 (was 38d6509a)
  [
    "9674a8a3b97e107d398edbf3a578e01eddb27fbfb20bc475986f8f9d86abf1c7",
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.arch",
  ],
  // RM9.20 (was ea6d8f24)
  [
    "12c0922a3a090bbeaebf3ade423cbaa6bb32d39fd670b641bd65d6edbd201fcd",
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.clean.arch",
  ],
  // RM9.20 (was 0cea4799)
  [
    "a6fa1df72805c43e5f1656095d77e647e6b1c0f460bdda6ecf7e696f94c7945e",
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short.arch",
  ],
  // RM9.20 (was c77ecea0)
  [
    "e6a09a267b4c46407c22f5247fdb30861c5b65140d4a2fd82886625123228f3d",
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short.clean.arch",
  ],
  // RM9.20 (was c5c2780f)
  [
    "29742fe90cfff695f443530f39b26c5c72a47e7f1633cc2f59751c1f4826685c",
    "generic",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.arch",
  ],
  // RM9.20 (was ddf479a5)
  [
    "b99184b8b13a826b7b74eeebf18f1835759d8bb401a54cff971e1b0677bb59bc",
    "generic",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.clean.arch",
  ],
  // RM9.20 (was ff55a994)
  [
    "7ade56f3e06fb8cafd3a0578c24ba5c5a0f4c29dde1e26d11d52a43a92d14047",
    "generic",
    "test/defect-corpus/stair-safety/door-onto-flank.arch",
  ],
  // RM9.20 (was 0a345247)
  [
    "82c986989419b98d2d52521d4abb09dca6ccc11cc34ade19d061740e53bcdb5f",
    "generic",
    "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  ],
  // RM9.20 (was 59ad9f70)
  [
    "53dcf7feb4954a273a87007f5755414be255e8636f2d5dc09d666f200726fde7",
    "generic",
    "test/defect-corpus/stair-safety/foot-against-partition.arch",
  ],
  // RM9.20 (was ae58e288)
  [
    "c00a397405c950eadcea92a85a4ed5dea3452d93ff77ee6e988928c14721a434",
    "generic",
    "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  ],
  // RM9.20 (was f807f792)
  [
    "0c03a3bfac1683c801afd1fbbd16134f078bfc722c813b982a2adf2d19a77313",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  ],
  // RM9.20 (was 70732362)
  [
    "17c2b9308661a56544650f4fc50fa90bbf9eb21f851d0dead5161d39fd486c31",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-flight.clean.arch",
  ],
  // RM9.20 (was ea7917ed)
  [
    "8be8088e8962e9ed03030c3781ddb86a2914873e7d2cfcab6f6f36aa43c01679",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-landing.arch",
  ],
  // RM9.20 (was 63980ef2)
  [
    "547946093d3acd51586e496b4874abd5b5d1fb2229325585d18ae4c3fda6d39e",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-landing.clean.arch",
  ],
  // RM9.20 (was 6cf9f707)
  [
    "688f721466315eda908a88dc710fa959ba907cb2e621b10faf6bb54cb27c77c5",
    "generic",
    "test/defect-corpus/stair-safety/head-against-wall.arch",
  ],
  // RM9.20 (was c37e13c9)
  [
    "51439b5f02c9fbd4720c4110aa873be72247fbe39704ff8549c02c159361d88a",
    "generic",
    "test/defect-corpus/stair-safety/head-against-wall.clean.arch",
  ],
  // RM9.20 (was 9551f36e)
  [
    "2a68de09430dcf8acd5a1d4cb7189fd5587b0792ef2a9a61cea4b8b1902ae352",
    "generic",
    "test/defect-corpus/stair-safety/no-void-at-head.arch",
  ],
  // RM9.20 (was 62cd2002)
  [
    "02bf0485ea4ae84480e2ae894a371e9f62746cc7c49f815671c3e2e4fcd3b942",
    "generic",
    "test/defect-corpus/stair-safety/no-void-at-head.clean.arch",
  ],
  // RM9.20 (was 19a3bc9e)
  [
    "6bec7b55b89b49dcf9ceace98af104a8cbf298c877ce6503b2255a8fe60ae923",
    "generic",
    "test/defect-corpus/stair-safety/riser-too-high.arch",
  ],
  // RM9.20 (was 06901062)
  [
    "b997303d3e9b85afd6cf1be9fa29e9399b8cb7c51d2152e52aba6ed87941908d",
    "generic",
    "test/defect-corpus/stair-safety/riser-too-high.clean.arch",
  ],
  // RM9.20 (was de1d548e)
  [
    "6c4feaca11c138b562fdab6658d921cf2de49c6e247bd927d0c6f104fa6e00ca",
    "generic",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch",
  ],
  // RM9.20 (was c37e13c9)
  [
    "51439b5f02c9fbd4720c4110aa873be72247fbe39704ff8549c02c159361d88a",
    "generic",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch",
  ],
  // RM9.20 (was b7e10f09)
  [
    "a4fcbac90e7268a05c4170bd91c33c55c85608e4f496b56263f54757e0ddf70d",
    "generic",
    "test/defect-corpus/stair-safety/stair-too-steep.arch",
  ],
  // RM9.20 (was 06901062)
  [
    "b997303d3e9b85afd6cf1be9fa29e9399b8cb7c51d2152e52aba6ed87941908d",
    "generic",
    "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  ],
  // RM9.20 (was 277ed36e)
  [
    "3d1fbe1cf731097c52206a9d978d3b5e58b5417888f790b74f10982b097c6a4f",
    "generic",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  ],
  // RM9.20 (was 5b4462b7)
  [
    "32923f2f6d99f70a4799c5f46a4dd46d1d2b1fb683b7644c6dbb68a17746efee",
    "generic",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  ],
  // RM9.20 (was 6d2d94fd)
  [
    "897a6b268acb72db9e1d1ac93aae846c3205ba0a9934db5c9a624f5d049553da",
    "generic",
    "test/defect-corpus/stair-safety/swing-over-stair.arch",
  ],
  // RM9.20 (was 6b9fb315)
  [
    "674eb1c3a530d27e7f8f6edf8d48430abb5e87e99d5bd24e449aed944942f29b",
    "generic",
    "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  ],
  // RM9.20 (was bb476404)
  [
    "5031a61f59da3c0f71d18cb662ed1613e489a73e77da54b720c1a2747b4dd50b",
    "generic",
    "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  ],
  // RM9.20 (was e7f869fd)
  [
    "27fc520b2db5ae910f1f407d0c20733861677b423c0470c306d461eae5cd0a4f",
    "generic",
    "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  ],
  // RM9.20 (was 08b2c46d)
  [
    "feba3d53f05098ed5120f1a4e547c7115027d449f1c10a4c5bf2ce549678dab7",
    "generic",
    "test/taste-corpus/r11-kitchen-off-hall.arch",
  ],
  // RM9.20 (was 5088cf52)
  [
    "ae3130ddd60a1592ddc84fee584622df66523616c0a7f6b55b4c49423fadd856",
    "generic",
    "test/taste-corpus/r11-kitchen-off-hall.good.arch",
  ],
  // RM9.20 (was d6e51da2)
  [
    "6e00476fd9100a39a53a4c35f9999abfdf499a9f57fd716a670b69de896c2a97",
    "generic",
    "test/taste-corpus/r12-single-aspect.arch",
  ],
  // RM9.20 (was 4c664f15)
  [
    "b5cceb6a9ff3655db6a33343c5e05fbbee926f44a8018516e854fb39efd09e2e",
    "generic",
    "test/taste-corpus/r12-single-aspect.good.arch",
  ],
  // RM9.20 (was 2b36fffc)
  [
    "dc1ba637fcec439e94f32b9abd8142aa8f9313cb1aa321281dcfb22e2354c9a2",
    "generic",
    "test/taste-corpus/r14-living-off-to-one-side.arch",
  ],
  // RM9.20 (was 9c50f7be)
  [
    "451f13689785deec3cb153d5ac70927be2d4c9524d9b7c96d8097f946e7a202a",
    "generic",
    "test/taste-corpus/r14-living-off-to-one-side.good.arch",
  ],
  // RM9.20 (was e7d238dd)
  [
    "5bc6a3f747b09d86799e066826481c05497d48ceb4fc7b07898e122a3e4f7397",
    "generic",
    "test/taste-corpus/r15-bedroom-off-living.arch",
  ],
  // RM9.20 (was 6e631463)
  [
    "df617d6b30ce357d24d1d56dca77386e9c4ea30a4deb0c58c6bf0ec7b009aeba",
    "generic",
    "test/taste-corpus/r15-bedroom-off-living.good.arch",
  ],
  // RM9.20 (was 1e30dbd9)
  [
    "2bfcaf18c71dfe1cff25e6394613ec857da42bb7e8833379f61f2463b7e90598",
    "generic",
    "test/taste-corpus/r16-door-mid-wall.arch",
  ],
  // RM9.20 (was d84539c5)
  [
    "3491980bc1b78c2fd4930bc8555ce651e602342a2f9a7ffce056289a5da30dda",
    "generic",
    "test/taste-corpus/r16-door-mid-wall.good.arch",
  ],
  // RM9.20 (was 1ec0e590)
  [
    "fe450705b7851f17edaee02f099f78016bfb10c44a7bd99f9c148efff293c502",
    "generic",
    "test/taste-corpus/r17-staggered-partition.arch",
  ],
  // RM9.20 (was 6055b079)
  [
    "87eec54c95f86e1512929572a19db909943457ad44eafa2269e361ac4aeeb3a3",
    "generic",
    "test/taste-corpus/r17-staggered-partition.good.arch",
  ],
  // RM9.20 (was b29da10d)
  [
    "d877aeb0dff667735da93f46e1815fa3c18b3ac163b6a9cd22d1a38775298615",
    "generic",
    "test/taste-corpus/r18-l-shaped-bedroom.arch",
  ],
  // RM9.20 (was 44a5369d)
  [
    "8e58b5cb8b982d80ad8120c5d0a6f90b80a502e86d24c22a9858a31f9e16fd41",
    "generic",
    "test/taste-corpus/r18-l-shaped-bedroom.good.arch",
  ],
  // RM9.20 (was 0353048e)
  [
    "bbb258a25314e37f7fff505c54b8c52abac46f2a2bad03d40b40f12bae383200",
    "generic",
    "test/taste-corpus/r20-bath-off-the-stack.arch",
  ],
  // RM9.20 (was 70a6102f)
  [
    "fd401fadce2b4271076674aabc4c078339966c7722ef3cdcbc04493a57096ec9",
    "generic",
    "test/taste-corpus/r20-bath-off-the-stack.good.arch",
  ],
  // RM9.20 (was 0240447c)
  [
    "ef2e2e41058972dfa5d9e068b6b7eac32b8809d50a2512584d137af3273a659e",
    "generic",
    "test/taste-corpus/r3-living-behind-corridor.arch",
  ],
  // RM9.20 (was 938bdf9f)
  [
    "3116c609ed92991d1d967d1a4643cde8a6c66f6a5cfd2526ed5f4eb817393ddb",
    "generic",
    "test/taste-corpus/r3-living-behind-corridor.good.arch",
  ],
  // RM9.20 (new row)
  [
    "86b93bbaec13b81557161af7e3a84de899f7312832ff3b71e4438dc80e292683",
    "generic",
    "test/taste-corpus/r38-door-into-kitchen.arch",
  ],
  // RM9.20 (new row)
  [
    "ac2e814317fc74b4dd529ad897e8014a6e477f7886384508f3a2cc6638505994",
    "generic",
    "test/taste-corpus/r38-door-into-kitchen.good.arch",
  ],
  // RM9.20 (new row)
  [
    "45de38e2bdb6de94221e1cfbfe12f1b3309d7d181166d3f69e4d348e4a1fe00b",
    "generic",
    "test/taste-corpus/r38-door-into-living.arch",
  ],
  // RM9.20 (new row)
  [
    "0a6b3a665b763d36a065f82c2cc0b8ffcb6eaa21e1599d97e9bd525365a927da",
    "generic",
    "test/taste-corpus/r38-door-into-living.good.arch",
  ],
  // RM9.20 (was 139bc6e1)
  [
    "4c91c4b272ac13e3af85ab220fdbf6ac6ed56a8b526eacfe3ab0b7aa4c6d9e64",
    "generic",
    "test/taste-corpus/r6-bed-in-kitchen.arch",
  ],
  // RM9.20 (was 96864a7a)
  [
    "ec77a3531caedfa9a7fe660e58e04e67000752f9b2abc1adbf244daa9ddc6831",
    "generic",
    "test/taste-corpus/r6-bed-in-kitchen.good.arch",
  ],
  // RM9.20 (was 95081dcf)
  [
    "24c7d8d66dd15412a3b01c173eeb0b8fb3890f54b29e80ba42eef0faa10c2d69",
    "generic",
    "test/taste-corpus/r7-small-window.arch",
  ],
  // RM9.20 (was 2a394070)
  [
    "49967e897018e238803ef00627dfd019e1105e7e99f68d77639726590437483f",
    "generic",
    "test/taste-corpus/r7-small-window.good.arch",
  ],
  // RM9.20 (was 4a17794d)
  [
    "fc9d5d0c3adf3bf594bfa832debe5b6f7239a5aad69e1549bc782cf75fa55a21",
    "generic",
    "test/taste-corpus/r9-long-bedroom.arch",
  ],
  // RM9.20 (was 37d20837)
  [
    "b80aab6264a395a70083152515d2cf3a9c44e685cd1252d136e2f3a2bc06dea2",
    "generic",
    "test/taste-corpus/r9-long-bedroom.good.arch",
  ],
  // RM9.20 (was f7d02864)
  [
    "620bc0bf0c84f80d4f6c0158fa603ad9b5db332955b3bf46ebf75c020c55a242",
    "cn-residential-advisory",
    "examples/accessible.arch",
  ],
  // RM9.20 (was b81fcb9a)
  [
    "4ead8da80f15a83d0f67fa450b341735b11b580d3433b324e61b586b9177c6dc",
    "cn-residential-advisory",
    "examples/aquarium.arch",
  ],
  // RM9.20 (was 77a45a8b)
  [
    "ce08e6675ec309477530995c535e169ec650414df4d208fd0d9908441f474c34",
    "cn-residential-advisory",
    "examples/attached.arch",
  ],
  // RM9.20 (was 6f2e852b)
  [
    "4a39cc04b189f1a3a9397dbf68702bcd95e8c14da9a7010c9ff730d3899576bc",
    "cn-residential-advisory",
    "examples/bungalow.arch",
  ],
  // RM9.20 (was 071c04dd)
  [
    "b53b604e9872574e4850cc15110647e5a2ea8eaec7ed64b258353f3914bcd675",
    "cn-residential-advisory",
    "examples/classroom-block.arch",
  ],
  // RM9.20 (was 3da01b55)
  [
    "7cb49b460b4bd9dc95a706bb8c7ca6a692c8ca20d6593c11e33d0bad003f9336",
    "cn-residential-advisory",
    "examples/clinic.arch",
  ],
  // RM9.20 (was fd55323d)
  [
    "2c3d88be5cf6dcf1a6a4a80743814111c2c3efce6112d598b8691fd9190390e7",
    "cn-residential-advisory",
    "examples/corner-cafe.arch",
  ],
  // RM9.20 (was 9d003732)
  [
    "ae55a2b1d05d0d5179fce8449b70f9086747efdf62f002f9b8f7c4f9490adab0",
    "cn-residential-advisory",
    "examples/courtyard-family.arch",
  ],
  // RM9.20 (was 71c12dd8)
  [
    "2459b0f2bd279425c8bc5a439b778c1363378c94ec5503a253dab22167162b12",
    "cn-residential-advisory",
    "examples/courtyard-house.arch",
  ],
  // RM9.20 (was cf1120b5)
  [
    "79ce836b04256b2971b518d3925e3eed3c71239c9768172ed9983e0a46bba333",
    "cn-residential-advisory",
    "examples/furnished-flat.arch",
  ],
  // RM9.20 (was d8cbfcaf)
  [
    "fff62c2b1c9172a953a33acb04e7cccbd89ece10ac1d60ad0f266541daa011e1",
    "cn-residential-advisory",
    "examples/gallery-l.arch",
  ],
  // RM9.20 (was def56eca)
  [
    "93f05dc5f13ebee0e01aa4d1e2b44fc9b4bb516063bf970cd527cb50e455d79c",
    "cn-residential-advisory",
    "examples/garden-house.arch",
  ],
  // RM9.20 (was 0ea35fba)
  [
    "c39a00a4fc55aaa28b5d97f47508ecedf7fb6c3d0fbf2a9d25c461f5a312899e",
    "cn-residential-advisory",
    "examples/garden-loft.arch",
  ],
  // RM9.20 (was 2b42a8c2)
  [
    "40aa20d652283b0b5abc5dea3b0bac029594295edd3e84cdd90351d078d83ca2",
    "cn-residential-advisory",
    "examples/hexagon-pavilion.arch",
  ],
  // RM9.20 (was 83d2dc6e)
  [
    "f2669bcb5c56fe92fa4c844fb87c1b3c1716e61ac88882aa59267f78de0e14ba",
    "cn-residential-advisory",
    "examples/hillside-villa.arch",
  ],
  // RM9.20 (was 0e73353c)
  [
    "f12c192f0ec21c0660ca9cc1eabd896ad1e42731158f967e7533613644abe20a",
    "cn-residential-advisory",
    "examples/imports.arch",
  ],
  // RM9.20 (was d224f47a)
  [
    "7e6068db68e4e2890d87f35a996bb7569c27f6f21d6de6427e23973405ef04c6",
    "cn-residential-advisory",
    "examples/knob-flat.arch",
  ],
  // RM9.20 (was 8d7699f8)
  [
    "65bef0723c6895b028cc09ab84c1bec6b7921f0eb4270c306f40e55530368ede",
    "cn-residential-advisory",
    "examples/laneway-house.arch",
  ],
  // RM9.20 (was 28e9d0ce)
  [
    "bb0c0e76a1a1ef1e71aa66af5a1e5ba2218f28bafda398cf94b41d7376c3e2bd",
    "cn-residential-advisory",
    "examples/library.arch",
  ],
  // RM9.20 (was 1a40fca7)
  [
    "e2321b1ce0ac19042d14bc2b4f26e7bb60493ab9e83f8662a4fc218f8dfbe673",
    "cn-residential-advisory",
    "examples/materials.arch",
  ],
  // RM9.20 (was cd41432a)
  [
    "bed2530f8f572874fb2b3f26f68c8258c82b5609621e77163cb2784f28d8e7a6",
    "cn-residential-advisory",
    "examples/museum-wing.arch",
  ],
  // RM9.20 (was 1a8f5e91)
  [
    "99ed7911d4d8076b00c9a01076f8ca2cf01e3ef200d6c4701c587aa3761e61a4",
    "cn-residential-advisory",
    "examples/museum-wings.arch",
  ],
  // RM9.20 (was 9ee28984)
  [
    "c095b29c2e88219b7465a0395156b64be78da15a0c075af378fd54b66feafe04",
    "cn-residential-advisory",
    "examples/museum.arch",
  ],
  // RM9.20 (was 264f303c)
  [
    "6d846e5c9afd9c039e14222950304800de1269e43ffe1a1b3f5bc33e7d16472e",
    "cn-residential-advisory",
    "examples/one-room.arch",
  ],
  // RM9.20 (was d6577831)
  [
    "b786d08a183ae6026282bd9fd4b94315eb8e73cdf3cf42e7de2bc149909011df",
    "cn-residential-advisory",
    "examples/parametric.arch",
  ],
  // RM9.20 (was f215edc9)
  [
    "c3cf3bfd2fa020d13dd198ad3f60d8943a6f20700603bac30156f232ae7fcccc",
    "cn-residential-advisory",
    "examples/practice-office.arch",
  ],
  // RM9.20 (was df3018b4)
  [
    "7a9e1624d5f5e69bdae2ea0b7e0b94a6b3c42df2261a4ffafd72eb23c2a0fc03",
    "cn-residential-advisory",
    "examples/relational.arch",
  ],
  // RM9.20 (was 9a058d52)
  [
    "43522d1f675895424eeefa7b3914daafbe31b08fbf051e7d0ace94c92021e437",
    "cn-residential-advisory",
    "examples/remodel.arch",
  ],
  // RM9.20 (was 147dde30)
  [
    "5a0f24ad6a4980556bb42460561649d0eb831173a35f4ec78e7b3d5615adb93c",
    "cn-residential-advisory",
    "examples/sheet-notes.arch",
  ],
  // RM9.20 (was d56b7a95)
  [
    "5cd1dd596e8064bbcc53b23cb25e093acdb033fa3cc5e9c5e6eaf9f9f53bf208",
    "cn-residential-advisory",
    "examples/studio.arch",
  ],
  // RM9.20 (was 9fb65782)
  [
    "626718a17ebb5fa93e59c9254f5523de2d9430a2ced61d350b8f3fecc3f8c842",
    "cn-residential-advisory",
    "examples/terrace-row.arch",
  ],
  // RM9.20 (was e52a7818)
  [
    "3085cbf9429b157d702032e4472756874768563443a338585e60700fae025fe9",
    "cn-residential-advisory",
    "examples/themed.arch",
  ],
  // RM9.20 (was 7d2eb181)
  [
    "913d5d15882ffd6c593ad11bdbdecfafdd94b5252a5eb7af6fbbf41bd105ef94",
    "cn-residential-advisory",
    "examples/tiny-house.arch",
  ],
  // RM9.20 (was c1ffe1a9)
  [
    "f58e01a86b102109c520e0e742ee6b1eedcce636c6321d9e0ecdce84ebadaf7c",
    "cn-residential-advisory",
    "examples/townhouse.arch",
  ],
  // RM9.20 (was d11a4960)
  [
    "59ca8974ebda6b2db1f48ece4d64a3fcc85efbb29608f19ea01aba67e775d489",
    "cn-residential-advisory",
    "examples/transit-hall.arch",
  ],
  // RM9.20 (was a767fb38)
  [
    "f67ce2ed67e61c6bb2e13862f2f6eabbaafec7e34a2aeb58acc88fa51ea6dfe0",
    "cn-residential-advisory",
    "examples/turning-stair.arch",
  ],
  // RM9.20 (was cd336d92)
  [
    "bf8e7e4b96fbcdc2bab50a8cdd891508ffac72b372eb7534cde3dcbff6526769",
    "cn-residential-advisory",
    "examples/two-bed.arch",
  ],
  // RM9.20 (was 6f113e2b)
  [
    "763e6d4da794c9d1d13e0903d28a2796bb0629222afb7a693b3d7a852681c03d",
    "cn-residential-advisory",
    "examples/two-storey.arch",
  ],
  // RM9.20 (was e46b579d)
  [
    "37e9914b45749a6c185ff7337ba6b6eb0ea6755b846560c99296188e4f18ddca",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.arch",
  ],
  // RM9.20 (was e46b579d)
  [
    "37e9914b45749a6c185ff7337ba6b6eb0ea6755b846560c99296188e4f18ddca",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.clean.arch",
  ],
  // RM9.20 (was 9ceeeea6)
  [
    "e8268cb26819a836c51f23b51e946edf5c5cc7a0a52e8cf29ee266cd1059c922",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.arch",
  ],
  // RM9.20 (was 1a323e3d)
  [
    "3eced7cec787a4994d5ae7b15cdda4f6179a68dcd8ed55d31dbb68141a269fe7",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.clean.arch",
  ],
  // RM9.20 (was 69147107)
  [
    "d0c6bb4f2bfe729fb8bb06675ff73222dc80880ca7ac2f239ec85fb4c7463ad3",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.arch",
  ],
  // RM9.20 (was ec3007c1)
  [
    "eb01356024a9095b614ee27d94462e80c923d7f758c2ee42b70e4c7c5416aabb",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.clean.arch",
  ],
  // RM9.20 (was 922688ed)
  [
    "c9890f066b29306ca033111496b4b35fd522936be90bbb3eb52321171af32d22",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.arch",
  ],
  // RM9.20 (was 70ac7ecd)
  [
    "70c900476e6869fbd60ddd4b4560f7a2ecadb45c2d704a39528739afea653512",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.clean.arch",
  ],
  // RM9.20 (was 926ecca2)
  [
    "f1293b8fc8759b09b8c0894a53107c4449e71c4e0c250dda22108cfffc360776",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.arch",
  ],
  // RM9.20 (was 2b61f8da)
  [
    "1cf1a2b4ac1324965ea524bccabe71a4ba5528cad75e5dc3b81e16b3696c9eab",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.clean.arch",
  ],
  // RM9.20 (was 8e0ba09a)
  [
    "c044e453aeacd23cfa28b5c999d30f8f5faf1392355339a245471045c2a24ca8",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.arch",
  ],
  // RM9.20 (was f7c299cb)
  [
    "be0c0a2f23760d3523cea45c9dd79f59d6b9bc8b866f7458e962a0e9a83a1d8c",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.clean.arch",
  ],
  // RM9.20 (was aec885f2)
  [
    "e530ac6267406c3eeeedcbaf9afa5bfcee0c367665d90c1eb72984d3e5fbb533",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.arch",
  ],
  // RM9.20 (was f2cd2289)
  [
    "505b1004aea41d73cedd9b3514f55754323ba82d39f9e55ff0f7dd2650edc135",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.clean.arch",
  ],
  // RM9.20 (was 55241277)
  [
    "b530c80f2820d9ba2cfb29cf26d5717606ae93cf6256470e6c715533a827c0c3",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.arch",
  ],
  // RM9.20 (was 9defd7ec)
  [
    "99c18927f93763794847fe37f7f8daa2e3d50fd9be450e4cf4eb1e0fcbbbca91",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.clean.arch",
  ],
  // RM9.20 (was bf8ed656)
  [
    "9d5ce6b9104088e09c1455dc7acc77beed20b74142c6f3c2d6a3a3054a06d426",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.arch",
  ],
  // RM9.20 (was 8fc270c6)
  [
    "89d10a0bc17f779a5e70588a136dadccf979a21aa40871362cb1a84491a25e47",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.clean.arch",
  ],
  // RM9.20 (was 171f63c0)
  [
    "d7606c5230f628f984325050362843dfdcc0517535c39f473e4804eb60fc1a73",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.arch",
  ],
  // RM9.20 (was 3f76d5d2)
  [
    "af232707bed9fbb88bf8a1d5a361c89dad90fe8f9006425da07367e439bb79f0",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.clean.arch",
  ],
  // RM9.20 (was a75f8467)
  [
    "21e41ce65b3d69843c473223837c35d5d6b6c33f7f98d7524f4464142a3554f3",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.arch",
  ],
  // RM9.20 (was eba93d29)
  [
    "9bddd618ea50dcac79bc73490ce0ed0b8c86ed33ab254fd5e3e1c2cf6fcc3719",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.clean.arch",
  ],
  // RM9.20 (was e7abd3e7)
  [
    "08601050631bd66305184a8cd93586c68dba8b7b0048b72d0a858dfdfc71e090",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.arch",
  ],
  // RM9.20 (was 8db60847)
  [
    "4ce4bb25879c799c5dd574aae54c028fa8d08c2d66fcbee08d59535a2bb6cb24",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.clean.arch",
  ],
  // RM9.20 (was 297d2a3d)
  [
    "f9dbd72d4c1e68c1e599ac99e04a0ac4342f868ee538f48e1b9041c3a65b5c93",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.arch",
  ],
  // RM9.20 (was 6b302cea)
  [
    "0c6f5332c3fff969afeac6aa7cb6f69fe7216298ebb77e4dabce9fdb71494b17",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.clean.arch",
  ],
  // RM9.20 (was 32d41f92)
  [
    "4fd3a7d8c734d9bc1fc12224ea840b2749f9d04336f4bdf0f553697616edf243",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.arch",
  ],
  // RM9.20 (was 9560b531)
  [
    "9aadf135356a59ed5b2f0085b8d80c78d4e950cbde254d5a0ea0b5a64c890960",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.clean.arch",
  ],
  // RM9.20 (was 0cd9037f)
  [
    "92b656a1276c53a0ad3f9fad4f2b3dcd11ec746bafe4cfd7e5d2394a9a95d688",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.arch",
  ],
  // RM9.20 (was 26b3b4f1)
  [
    "6c3d06fdb14315460ff1206ddb1ae751dd4ff65c0715600ae8d70794b6dec14b",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.clean.arch",
  ],
  // RM9.20 (was 5ef82dfd)
  [
    "658d25af82dede25e41286efb1a0667cc5421b96b917d8613c760ef07cec1c84",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.arch",
  ],
  // RM9.20 (was 5ef82dfd)
  [
    "658d25af82dede25e41286efb1a0667cc5421b96b917d8613c760ef07cec1c84",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.clean.arch",
  ],
  // RM9.20 (was b315b10f)
  [
    "f7948a7ff86bfe213d519f0c76cb84d24f4b1146a28bb93077681ddf6ab80a96",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.arch",
  ],
  // RM9.20 (was 1f976da8)
  [
    "2e70296b4875ba0fc2cc879810117582d75e988cdb25392182245168d363b8a0",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.clean.arch",
  ],
  // RM9.20 (was e46d10a5)
  [
    "96919f812afb14f011d14d057282162dadb1666c4bce9bd6e2c6f9247113e342",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.arch",
  ],
  // RM9.20 (was 7892cc32)
  [
    "4a2a578028e7ef06b25972e7517cdddd40a621249910b2dbaa492bb8c270c116",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.clean.arch",
  ],
  // RM9.20 (was 2499c628)
  [
    "d68b986d603910ecf625e348d10a4b91f455a0d51efd45434e8a1a71f58e8a08",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.arch",
  ],
  // RM9.20 (was 6f6ff943)
  [
    "323907378bc507a5899c9441838d47260a4372246aa9e3907fd353bdf5bb25d1",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.clean.arch",
  ],
  // RM9.20 (was 90d8e501)
  [
    "757f5becc9cd03e9821176cc43c2621237f4186947f97a7c4ddd4cf3f290ee1a",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.arch",
  ],
  // RM9.20 (was 70f4db48)
  [
    "7be1b4b90da05f581ced227afb3ece2306fe71d5c61781a18674a47ddf3ea8e2",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.clean.arch",
  ],
  // RM9.20 (was 12a2041b)
  [
    "415bee42eeabb3b422037c8628aecf87d8f6d311075e4d37d3f534d90f2d659c",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.arch",
  ],
  // RM9.20 (was bc238666)
  [
    "b85bfc6c459530a6b02e434fd5bba381a859090572f8237e36cc59e9899f5f8d",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.clean.arch",
  ],
  // RM9.20 (was aff4742c)
  [
    "b97a236194e7dc3607cadf12ca6dc381977ed87e939d48380334f38b766129bc",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.arch",
  ],
  // RM9.20 (was d5747885)
  [
    "8a06ca5f72be86a2182af17227faab73e3f1734c46e2939cf4f1f8ddac7d7a3f",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.clean.arch",
  ],
  // RM9.20 (was 5f315bc7)
  [
    "636e44b304c15572c20121697d7cec0a831f870195b4ac08e778115272ac84f6",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.arch",
  ],
  // RM9.20 (was c0480cca)
  [
    "9d17e4399c77aac17c2dccaf4b57a1b65347db0691007b010ab499ba369e8696",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.clean.arch",
  ],
  // RM9.20 (was 5dfb14b6)
  [
    "b5eac5e2b3f54228506ed04760053ec3ca10a21232e0385d59a363f49c81035c",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.arch",
  ],
  // RM9.20 (was debd9d14)
  [
    "fdd526666587090cc24c552a46be80ea12c5544681ad7d467a725b383bd6a0ac",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.clean.arch",
  ],
  // RM9.20 (was c6715296)
  [
    "cf4374ced520515df56800415ff1463922749986c4d84f79a4f1af4e22dc2201",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.arch",
  ],
  // RM9.20 (was 9eeec2e8)
  [
    "3c0078080c74ad0bbe5a2596bc62f61f84f0bf2f19448ac9fbb94eb1e67f7e9c",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.clean.arch",
  ],
  // RM9.20 (was c40f3f15)
  [
    "2f2d26362343f84bd86584aa5afc33e04de1d4cea4aa9be5eca36ec8fe466774",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.arch",
  ],
  // RM9.20 (was 56efd7dd)
  [
    "3cc59d0613b067f27fb95198b42107cd72a60489905355b3c1458580985fe4ba",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.clean.arch",
  ],
  // RM9.20 (was 56efd7dd)
  [
    "3cc59d0613b067f27fb95198b42107cd72a60489905355b3c1458580985fe4ba",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.arch",
  ],
  // RM9.20 (was 56efd7dd)
  [
    "3cc59d0613b067f27fb95198b42107cd72a60489905355b3c1458580985fe4ba",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.clean.arch",
  ],
  // RM9.20 (was 162926ed)
  [
    "67d4d43b78056ff96e6bd27b3fa9fce828c88b4d53d415a296c6389427431367",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.arch",
  ],
  // RM9.20 (was e3c79c29)
  [
    "db4227f61aa8080881554143b8e474a9b94dcbddf0259951ba44c17074be5209",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.clean.arch",
  ],
  // RM9.20 (was 86d4484a)
  [
    "89fb2cec3931646d642174617b3dc51d6d8f743702caa7344a1189d8c5a46949",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.arch",
  ],
  // RM9.20 (was a46b447d)
  [
    "970394fd523da663603fa9ba995e161b5a94da9970cc73cb1a566259cd6fba12",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.clean.arch",
  ],
  // RM9.20 (was 7e8ca853)
  [
    "f8c113212698ec9882ae521e761e43411130c75752ae2c3afe2cb9af16e59207",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.arch",
  ],
  // RM9.20 (was 49efe156)
  [
    "f228cffbde5a6b1290c08363ad03c7d9068962dda1e65b7474b72a27d74337b8",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.clean.arch",
  ],
  // RM9.20 (was e80fc628)
  [
    "4c15717e503e3f7d1e0b3df05c4731c92ec59c69f4eb4f9e3483dc62999bf388",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.arch",
  ],
  // RM9.20 (was 03ae94ba)
  [
    "1237a5324fd9e3819cb7857c375cf68c333ed90b3f85b831c0c460246b46069a",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.clean.arch",
  ],
  // RM9.20 (was 58528c35)
  [
    "c1efed3de0701109886aa64c3c0a498e48e1f9bd08d455f4eed23a701b90e798",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.arch",
  ],
  // RM9.20 (was 2f7539c7)
  [
    "48d590c67cb1cceb3ac641386202f1505c492b61214dc3c71500f14979ff9710",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.clean.arch",
  ],
  // RM9.20 (was ae417aea)
  [
    "a79a39c4cdc34a22b83b41be30974c2fb38b2286e02a4b58951392920d4721de",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.arch",
  ],
  // RM9.20 (was 1546affe)
  [
    "17e0348dc70fd522f41261bb5d98450b3df1bb2cba5aa579ad116a15803c0652",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.clean.arch",
  ],
  // RM9.20 (was 81dfc5cc)
  [
    "da45a2c87db6060a21346145e51a1ab280c302192da9f53c1150f7cc97d4c57d",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.arch",
  ],
  // RM9.20 (was 1546affe)
  [
    "17e0348dc70fd522f41261bb5d98450b3df1bb2cba5aa579ad116a15803c0652",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.clean.arch",
  ],
  // RM9.20 (was 282992e2)
  [
    "bca7c2a9a23aa2cbd6f9e836ae4a35218f136d876fda6fedc7d74bac3f711e0a",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.arch",
  ],
  // RM9.20 (was 547b18a5)
  [
    "5f765093750280a55291964e29c8e04e926a9fbdcba251639989085b1e0731dc",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.clean.arch",
  ],
  // RM9.20 (was 8e4666e6)
  [
    "1c2e44f2758d6af21ebf98bac6fd603aa4fc4ce25e08ec76cb32beb2f1e6b5c2",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.arch",
  ],
  // RM9.20 (was d8441eca)
  [
    "971a8c310c9544b1d94dd1ccc0381d65e6468a12d49863caab094e7d811a155e",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.clean.arch",
  ],
  // RM9.20 (was dc57b2b6)
  [
    "ad1d69e0c1ef790541a60a5caa1f278d4f1c78957abb3c926e9a2a0d6ab6b9a8",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.arch",
  ],
  // RM9.20 (was 9ccf1149)
  [
    "aed14826784941ad76ac2498d9617f6998248ddf7b7625ee4ace542cfe8fe0c4",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.clean.arch",
  ],
  // RM9.20 (was a0dce32b)
  [
    "6d3711d3134cb53d577bf84bddf1cb044f9893497b8d8b487837517136001bd6",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.arch",
  ],
  // RM9.20 (was ae2e2c02)
  [
    "7125c30c592c286d9e7a3d3b0beb380676c63201aae179763cdf9e3f28eaffa2",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.clean.arch",
  ],
  // RM9.20 (was 2b7b070d)
  [
    "cb47b11abeff129df034317cca79ed886031f4b59c87f6b8705ee6da6f2209f3",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.arch",
  ],
  // RM9.20 (was ca9e345f)
  [
    "b4bc82df8af2cd6ac51168334583561a28b891ea6f1bc4622f32987b8c884236",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.clean.arch",
  ],
  // RM9.20 (was 315c3ac2)
  [
    "71242a17799e2dbd88526e96ec60d2963d8d4410906a95dda8e238408f949dc8",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.arch",
  ],
  // RM9.20 (was 09136a00)
  [
    "2ca3e2fc0ce64684d7cef7faf6a24cdd6136babcb8fc75707a78bb62188e537e",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.clean.arch",
  ],
  // RM9.20 (was b0deb742)
  [
    "01a97056ec894f33664f30390983822d97d527a6505175efa43dcb7b686e8b9c",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.arch",
  ],
  // RM9.20 (was 416e4274)
  [
    "ad4aef8f064941cd34f12b3778bed0831cffd9377d676da6040f46490ebeac25",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.clean.arch",
  ],
  // RM9.20 (was b89de811)
  [
    "96f0f7c1a4b8e476db715ea4aa30a2cdbce6a7ffb8b7a934be7044ad8965355d",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.arch",
  ],
  // RM9.20 (was 1546affe)
  [
    "850671c414ce1b0b174facc3f0feb3fd2eab88de86ee015e22a8fbb163638c26",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.clean.arch",
  ],
  // RM9.20 (was 33e2dc22)
  [
    "a22beb58a647163659a429dca379b97a265f2046f55afa5e08951bd420102ccb",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.arch",
  ],
  // RM9.20 (was b65c21a9)
  [
    "0923536b583c19bf0577e06ea4eb33d745e1f7b4705ddea555e4acd6656f3963",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.clean.arch",
  ],
  // RM9.20 (was f414cf0e)
  [
    "5dd36bb1b10e047377250a6745565ea82e3f4517972b6c7538a67b4b77cb3395",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.arch",
  ],
  // RM9.20 (was f414cf0e)
  [
    "5dd36bb1b10e047377250a6745565ea82e3f4517972b6c7538a67b4b77cb3395",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.clean.arch",
  ],
  // RM9.20 (was b3298463)
  [
    "259370c66047c60936b99d57968ece8533aa9f13a4d44216ff7c1370b2f699bf",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.arch",
  ],
  // RM9.20 (was b3298463)
  [
    "259370c66047c60936b99d57968ece8533aa9f13a4d44216ff7c1370b2f699bf",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.clean.arch",
  ],
  // RM9.20 (was abcecaa8)
  [
    "9632c2a7c818be562aca88269d6f7938ad2286494083913dbaf61bce41dabb51",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.arch",
  ],
  // RM9.20 (was abcecaa8)
  [
    "9632c2a7c818be562aca88269d6f7938ad2286494083913dbaf61bce41dabb51",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.clean.arch",
  ],
  // RM9.20 (was f49fdd31)
  [
    "81bfcd8add2e53c1cd1b5d7fc0b041e102745e9214a382ea38beef4f27747503",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.arch",
  ],
  // RM9.20 (was d4300d0e)
  [
    "c92f34887afa757b5119bace85a31ad26de8f83973aa7a07af5cdcab184ded1c",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.clean.arch",
  ],
  // RM9.20 (was 8056d582)
  [
    "d0336dfe616911404681767fa3fc0bdf0779f35085bae80f72cb3a3b1572f2a2",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.arch",
  ],
  // RM9.20 (was d13da3cc)
  [
    "c14aea5845504173fd5f9b94ef89c57c0b8b4eb4e86b62aeb144f79e997ea2bd",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.clean.arch",
  ],
  // RM9.20 (was ced7260f)
  [
    "09605c32f0504d0da80946a99f37006ac58ddd6d75d46928ea32bdd03bb69dd5",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.arch",
  ],
  // RM9.20 (was 4b35471a)
  [
    "b19bf612db70459287f7b8e0ef054ce89de14c88baa0829451dabb16e52f9748",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.clean.arch",
  ],
  // RM9.20 (was 5f9b32d1)
  [
    "a2268cbd6e939fec4228baff37d1a0048eb8dee8584a91218e2e32ac10d91cbb",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.arch",
  ],
  // RM9.20 (was 18a64d59)
  [
    "53bfebdc0186f30c5e26d3fc12ff16568db21797e5950f5ccd84a335c8a1db75",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.clean.arch",
  ],
  // RM9.20 (was a4e641ac)
  [
    "8a21d3b2dd5a83b1f07379bd3e12c9161c3b1cfc30e7e00c8159450115a4ea61",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.arch",
  ],
  // RM9.20 (was bf6c9256)
  [
    "3e1241b1616021e1074fac097ee1313836941f04e7d785869668818ccc2a44a4",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.clean.arch",
  ],
  // RM9.20 (was a6859697)
  [
    "cbf4ae9069df908660f175134e8961620275428324ae35438f0631aa9c98d1e8",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.arch",
  ],
  // RM9.20 (was abf5bea0)
  [
    "f8abe171dd12e6e72d6effd792c244a427071b0541724f0ea030e05c5ff67104",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.clean.arch",
  ],
  // RM9.20 (was 9c56649f)
  [
    "71dd3927fc86297376fcb01a28ba782c545872e84732d3a7ffc0c5e361fe278b",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.arch",
  ],
  // RM9.20 (was e66cedd7)
  [
    "f178e68c9da7394e392becee6f6a209a5a88947520de32487b2eacde857dde30",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.clean.arch",
  ],
  // RM9.20 (was 0dc67a52)
  [
    "e43575d4e26c5b39d71d4987152027aebfc68edbe9d2be8df504763a896e3efd",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.arch",
  ],
  // RM9.20 (was bb2aa72d)
  [
    "58c0a142f13e372dad85f1c3138b276e71600128b59658d765c05aeb16422d96",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.clean.arch",
  ],
  // RM9.20 (was 6b35f36b)
  [
    "d876cc332f56ad0912dd4052e729538bd26343934c63af337e41fdae624a020c",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.arch",
  ],
  // RM9.20 (was 06a33f65)
  [
    "29b5c10ede461caaa26cb8e872f5a930bddcab48b855f367560b570acdf44e4f",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.clean.arch",
  ],
  // RM9.20 (was 5aa938ce)
  [
    "d68bdf83ea19c447d6a5201202a778936ccf2249a74a19f6e8992334ec9946e3",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.arch",
  ],
  // RM9.20 (was 22a91704)
  [
    "86a09af2e025de80f16467d01d87dc0eaeed91237d66c3dc876491300cf6c9ff",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.clean.arch",
  ],
  // RM9.20 (was 56590a69)
  [
    "749263afe37bc95277df88227146fcd84fc0bc0dbd3660c62b90ced4e48208c0",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.arch",
  ],
  // RM9.20 (was 9feee94c)
  [
    "b6c576a49bce14bb76b5fed39ea205e02cf1dad47bc6d74f226503e40b4d0bea",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.clean.arch",
  ],
  // RM9.20 (was acbe5618)
  [
    "96a12fa9be3bf2800ef3d11a535a46849eae6e7922e49c2929fdf36c39ced12d",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.arch",
  ],
  // RM9.20 (was 8353c58d)
  [
    "068c98cb208c02b9c873595800fcd75a7065944d99c627ca0b9442ca983f43d1",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.clean.arch",
  ],
  // RM9.20 (was ad44dff7)
  [
    "f8dee90b9d0b3452230104755a3560c6aacb3ca04b9533a7479901dd84a9d1a5",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.arch",
  ],
  // RM9.20 (was f8d69424)
  [
    "819bbd0151be67d4c842a5429c42e395cacd98513f46d2cb49fb2ce0397edce2",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.clean.arch",
  ],
  // RM9.20 (was 543af7d8)
  [
    "6e7ba8c0de8dddc8387301081e19b65e7b9c7b6ca2a980428646ba48f22a9ff3",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.arch",
  ],
  // RM9.20 (was 74071d31)
  [
    "d3f2a3d7cecfd77d30406516cd2b60823dc80a127d3a94190f5a393c26a1428a",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.clean.arch",
  ],
  // RM9.20 (was 72362517)
  [
    "087c31284cbb184439cdb89b72db0e37e3e964be211391302d3b103b8671248d",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.arch",
  ],
  // RM9.20 (was d8b3b9c8)
  [
    "d54d9772869d97732247ef07cd02d014b22144d8161e9a13dc60a8febfca11bf",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.clean.arch",
  ],
  // RM9.20 (was e46b579d)
  [
    "37e9914b45749a6c185ff7337ba6b6eb0ea6755b846560c99296188e4f18ddca",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.arch",
  ],
  // RM9.20 (was df1add60)
  [
    "74a64679209b6b8ba1aff00da25b5feb38e1fd4e5d6c390b144c3720c5c4e813",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.clean.arch",
  ],
  // RM9.20 (was 65b50b5f)
  [
    "39c87528dd7f0e6427c9a69452384c24cda7259d6bf2f49d77ea4cac5401ec7e",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.arch",
  ],
  // RM9.20 (was 1320b3b4)
  [
    "423a21fe04b79824a46db400a827d501fcb2907430f635844643ca60c8558733",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.clean.arch",
  ],
  // RM9.20 (was 40b877ae)
  [
    "c306143fb6e18855e94171f35ce291742102b3de813a9a7d8b53c4c06d2c80be",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.arch",
  ],
  // RM9.20 (was 5632388c)
  [
    "48dac9e521267410a80f359d23694032be8e552c6627ac853c991c871e2f314a",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.clean.arch",
  ],
  // RM9.20 (was b7046730)
  [
    "0856fdd3d2b4657a9b2a38f36799524a385857a2c8922f22807bc49381ec2324",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.arch",
  ],
  // RM9.20 (was 2161e7c5)
  [
    "979b275cb531194620d8b8e5d80e06e9a3623ec1ef298ae7ec777f875d754194",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.clean.arch",
  ],
  // RM9.20 (was f9d24c22)
  [
    "ff6e64918e148f79a80a2813785f4085c0bdf389a0fd7c4346d563ddae9a2cc9",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.arch",
  ],
  // RM9.20 (was f4a82035)
  [
    "725865e79a2bf6d82297f2dac073c3e84d1605f0f0775b43d0453c4f2be6d80b",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.clean.arch",
  ],
  // RM9.20 (was 556bb2bc)
  [
    "eedc243182e1b5db4c15a6651436f11b9e7498173a63368154af479357adea3f",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.arch",
  ],
  // RM9.20 (was b3b8b42d)
  [
    "6684e73d0ff8cf965f19fe13c20ca9c07221116baa50ce8768d1b692ade196e1",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.clean.arch",
  ],
  // RM9.20 (was e6fa0706)
  [
    "8a462cb668f006f460f558b3aeea7d4a16978be00cac9aafedca4293dcfafb55",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.arch",
  ],
  // RM9.20 (was 1e45a057)
  [
    "0e8458f24efb4f69cb57d09f526f3c3e90263ee0cf4237db959509c1ff54246f",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.clean.arch",
  ],
  // RM9.20 (was f50d7eb8)
  [
    "c0d05e794c86a28785412cf819839b420982aeef1c733af2c4a948658561a1c5",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.arch",
  ],
  // RM9.20 (was 57245815)
  [
    "c5f42ffffe59c56b9bf41fb92464bb2284940fa74881fcb1f261ee66bbf358c4",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.clean.arch",
  ],
  // RM9.20 (was e0b97edc)
  [
    "9e9277c45c5f5f33ab80506ede6be6e853a8fdbb9bc19191b6c666a1d1f3cd9e",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.arch",
  ],
  // RM9.20 (was bfe2e0f7)
  [
    "47cd9fd9fe7b4c316daa1b1b79591a23b41cb6040e3364963c90898f4902306c",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.clean.arch",
  ],
  // RM9.20 (was 02e55df0)
  [
    "585cec8c694e9a3ec4f20d5ec9680fd5daf62697ad0570a2acfd724acaf898ec",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.arch",
  ],
  // RM9.20 (was 5614781b)
  [
    "2a383ada9e514658b69b0b10308bb6d5e3a0b94f00f8b094d54d0b95576cba55",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.clean.arch",
  ],
  // RM9.20 (was 8e08c987)
  [
    "b62f7703fbf1db3c4f9e62a2cafcb162155a3e4e9d8952a6fb51a45f76c0ebf0",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.arch",
  ],
  // RM9.20 (was ded55c9d)
  [
    "b5dc7499d3ef723540e718bc67e550246be3829bcbc38c39ab618f83320650d2",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.clean.arch",
  ],
  // RM9.20 (was 9fbbe8ad)
  [
    "742eb1fd2dd44843f825a0a001afe00624d7c40869b23d1d168dd715a1970ee0",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.arch",
  ],
  // RM9.20 (was 11fc70d2)
  [
    "709166398ae602f7feca385396bf0dee6dc592c12b676deb6abde731298fc76d",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.clean.arch",
  ],
  // RM9.20 (was ae461abc)
  [
    "ba64a2502345e797e7a82c54269dbfd0f43c968ae43a72cb801c2d6981750355",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.arch",
  ],
  // RM9.20 (was 06c14404)
  [
    "3f8c42804d59c0468ea96081eab7d8efc557f76def7cf40d6d9b8aefee7ca593",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.clean.arch",
  ],
  // RM9.20 (was 1b72f9f7)
  [
    "4fa0127724f04cf6bdc044ba5389efd940f1499ff966256273164bf65a18aa4d",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.arch",
  ],
  // RM9.20 (was 979eb44d)
  [
    "35507b6f23511b0cdd5593a8ae649f3f3d63cdf2910df9629ebcb16663a14bc2",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.clean.arch",
  ],
  // RM9.20 (was 7d9882f3)
  [
    "1db057ffb87b451577efdc9c1cc28045480f638d05c6c98957ad3e86bf1ec9f9",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.arch",
  ],
  // RM9.20 (was 2f4a6fe6)
  [
    "e3bc4cdebda63daea859cb58c738c4cd3f1efa06bb55d0f0cfa79d2863141e50",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.clean.arch",
  ],
  // RM9.20 (was 11c5fadb)
  [
    "2af58295c74ba2e8e89f22c794265a52d0504264ffa809eb6288ba1c1b3710ee",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.arch",
  ],
  // RM9.20 (was cd0294ee)
  [
    "38e4e58cc48da80620e26aa3b37ad3ef1b72f11c2b0d1592437851b5137f4017",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.clean.arch",
  ],
  // RM9.20 (was caa3ba53)
  [
    "80968e3030191ec3eb6e5cc3f417457a2e556050a6c7b5e8af6b261e1e1d9c92",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.arch",
  ],
  // RM9.20 (was 6fca7737)
  [
    "08660759c13e9ab75744cc7c762766fbb5df9e6cf30886fff977eb7c68aa5d1c",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.clean.arch",
  ],
  // RM9.20 (was d521b91d)
  [
    "cd2cca0b1eb579a6c4f07c81bd51a2acd3867631f22da5304be4164df519fdcb",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.arch",
  ],
  // RM9.20 (was 4095117c)
  [
    "0a3bd6c9b8f1050568063898e146588bb005393dd7a5be1dc020d675598ea62e",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.clean.arch",
  ],
  // RM9.20 (was 1ac91695)
  [
    "bdb37d151f7f0dc83ed1ece22cdca2913167bb26f9471bbfae70a7786d9ebd78",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.arch",
  ],
  // RM9.20 (was 31d3905c)
  [
    "2bf2bb573c3a575fdd4a5e952bb66827348d0b829ad375709b9e11587fd11f05",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.clean.arch",
  ],
  // RM9.20 (was 01ef9c50)
  [
    "7f35e9e8754f0e9e59158d1903c0362d7ac09dcd6f89dde1c205c0e16e37eef5",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.arch",
  ],
  // RM9.20 (was 4095117c)
  [
    "0a3bd6c9b8f1050568063898e146588bb005393dd7a5be1dc020d675598ea62e",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.clean.arch",
  ],
  // RM9.20 (was 498b1bee)
  [
    "843b093f5299d05606d947a4b5f5cfdf660e497dfd99662c8db1bcf4687abf8a",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.arch",
  ],
  // RM9.20 (was ddf42eed)
  [
    "5a00307584c7da29223b5c806d7be4cd8576b5e9049aabb2fc522246f74b428e",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.clean.arch",
  ],
  // RM9.20 (was 678ddcdf)
  [
    "d6718a8e8edba809b7712ce69888b3592ed5ea10d165fe37a536e6dc78884b59",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.arch",
  ],
  // RM9.20 (was a9a5d7c1)
  [
    "f8ce113c6963de6821804340e7f76dccbdf81841fba1f4ba788bf4597a407555",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.clean.arch",
  ],
  // RM9.20 (was bac216e9)
  [
    "7a44ecb2e1d5057cb9c8bb938154967db74d520187c4d7de8edb18be0e8d7e8d",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.arch",
  ],
  // RM9.20 (was 4095117c)
  [
    "0a3bd6c9b8f1050568063898e146588bb005393dd7a5be1dc020d675598ea62e",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.clean.arch",
  ],
  // RM9.20 (was 06a0fd44)
  [
    "07bc1318be939cab8b097c8738718dd515cd5f65f41c624c90594084b5939fbc",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.arch",
  ],
  // RM9.20 (was 722fcf7c)
  [
    "a8924b224f64c181774e70384bb0c59688e81bf9326784e5b7452224e690604d",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.clean.arch",
  ],
  // RM9.20 (was 13f15c02)
  [
    "8359c6bb18c29d5c8889eec4c9f77e42c9631cf49b973258a72db826797f4af7",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.arch",
  ],
  // RM9.20 (was 9115ac2c)
  [
    "e85a1eaf1cc30b8d0f88924641d1d5bc69ea8319bce307b3201491ffb3b1762e",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  ],
  // RM9.20 (was 06e7f71a)
  [
    "a2c6857f23b03be447bb0febcd208b01b456d79f1a6046090cdd229f00dfd2ab",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.arch",
  ],
  // RM9.20 (was 5073de43)
  [
    "d07ea394ca11f7c3bb6292015aa7e279214aaba6883913d526879bf74e907d24",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  ],
  // RM9.20 (was e9d5ecde)
  [
    "6aa80bea7b4b2d4e20d13b6563e0ad90caf4765741964788e88c8b7ca34dc9d4",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  ],
  // RM9.20 (was 0b212e15)
  [
    "917c1ae42148520e638038792376b4e40d20660cdc62d55aae24ed0846658eb9",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.clean.arch",
  ],
  // RM9.20 (was 05b81c86)
  [
    "e19fc59861d4b8769ffac9f93c33ffdd8e246e230bf22f4f61ebac36db56ad5b",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.arch",
  ],
  // RM9.20 (was 1546affe)
  [
    "850671c414ce1b0b174facc3f0feb3fd2eab88de86ee015e22a8fbb163638c26",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.clean.arch",
  ],
  // RM9.20 (was e032a301)
  [
    "c0dd697f5b9a7ea46ea900dc8f90360503e3119778efe7b6a059a3274feb27b6",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.arch",
  ],
  // RM9.20 (was 2dd2ce06)
  [
    "571a99fdc45e92520ca2c51512b528dd4681deac355c37f795b6ed144d4946a8",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.clean.arch",
  ],
  // RM9.20 (was 7a1c8a6f)
  [
    "ce66d9930966d084c18891f38f16fc5f53f229cade5d98debd3833065c3f5ff6",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.arch",
  ],
  // RM9.20 (was 71e7ed6b)
  [
    "318bd4a3a2bdb8a0d5ab82fabc75cf002eb66e6b9e45a318113dd2ef89e2ae20",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.clean.arch",
  ],
  // RM9.20 (was f7e2dc5d)
  [
    "d0bdeba12b5eb88155e6949b80111d508556a1769029c0b522f62e76abf5b7f0",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.arch",
  ],
  // RM9.20 (was f2ff81a6)
  [
    "0a45ffd2888d8b25636a911a5d38828ecce9329cf160d4acdd7cd15888fbfc14",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.clean.arch",
  ],
  // RM9.20 (was de0964b1)
  [
    "a4878cd176f7d78b8826a265f4d8c62e9f471556d0a1a9e693f52662eb7f6daa",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch",
  ],
  // RM9.20 (was 2dd2ce06)
  [
    "571a99fdc45e92520ca2c51512b528dd4681deac355c37f795b6ed144d4946a8",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch",
  ],
  // RM9.20 (was 0c915368)
  [
    "90e7f73889d139c49dfb52c3e5e41d91e7d210a608d5955f1c4658c371935651",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.arch",
  ],
  // RM9.20 (was f2ff81a6)
  [
    "0a45ffd2888d8b25636a911a5d38828ecce9329cf160d4acdd7cd15888fbfc14",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  ],
  // RM9.20 (was 8b6131be)
  [
    "3b8924e8997452204b76108297f1d1de0f35f362e80e40b3c1cf9f314e9de03d",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  ],
  // RM9.20 (was 1d4cf770)
  [
    "a7a93bd7e79f52a279dc5ab3d6093445f6d96dd5985e1c362f9db325e79f12a5",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  ],
  // RM9.20 (was 33b65b9d)
  [
    "3592bdef7ae63c871ae15bdd4e1983dd8dcb740b99593d7a2c71136d731bdc55",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.arch",
  ],
  // RM9.20 (was bfe12856)
  [
    "7f3e56df37818cbdbde77ee242ab826e3ea66ab5f169bc91338b219e3d29a285",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  ],
  // RM9.20 (was e03e33ba)
  [
    "85621249d5fe05d81f5499acf3dfcb68c8d8cf5d6907b194de360c541424a697",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  ],
  // RM9.20 (was 1eb945aa)
  [
    "49610f06b76bee44159906c530dd4c358dcf435aa9aa1520e9cba5eca2e361fd",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  ],
  // RM9.20 (was 345610a9)
  [
    "8e92e1ab4d029a76db87661b2e9dddbb3ad18124972beafd1f961b1a82f72a2e",
    "cn-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.arch",
  ],
  // RM9.20 (was 3ed1b341)
  [
    "265e97d323f8bc258541675f63c1ca42de7a21fef0c2b348f9c27a5c9930fb48",
    "cn-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.good.arch",
  ],
  // RM9.20 (was edb3f2fa)
  [
    "7dd2185228eed3c4d34a05908a909c0aba2dc40a8a723e7ca17ae99271d5216d",
    "cn-residential-advisory",
    "test/taste-corpus/r12-single-aspect.arch",
  ],
  // RM9.20 (was 815d2e5d)
  [
    "5608728808d8d38f60aef0a1f985028248efa266d3b9d7fc78f83e2ca44e2bf6",
    "cn-residential-advisory",
    "test/taste-corpus/r12-single-aspect.good.arch",
  ],
  // RM9.20 (was 9635af42)
  [
    "ecc6cd203b372dd86e51ccc3dd1c07559b545528d9e5bdc97197918b15ea35db",
    "cn-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.arch",
  ],
  // RM9.20 (was bc66f60a)
  [
    "a0b3bc97f3e2bf2838f1c340446ac0e84712688350aa3cbfa148121c4bedb9a5",
    "cn-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.good.arch",
  ],
  // RM9.20 (was 7638d04c)
  [
    "05fef30275e4017bc861d05fee99e7eb1ea4a7fc06e0e5e8bbff3bad93684ed6",
    "cn-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.arch",
  ],
  // RM9.20 (was b0e37012)
  [
    "2b76d576ec2932ed09f4f5b9eb118f826de72de66f1c1b41f2c7b196487d1acd",
    "cn-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.good.arch",
  ],
  // RM9.20 (was fc629a08)
  [
    "a07ad5635d8469c4a36cdea367727e556ed5fa5581e83138d230c4531d23317d",
    "cn-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.arch",
  ],
  // RM9.20 (was 8beb8b7a)
  [
    "fca2deb21c0eef420e10dbc4cb3b84a14fbc528aaeac5ff68b1ed7b03520de17",
    "cn-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.good.arch",
  ],
  // RM9.20 (was a2fe9a0e)
  [
    "a99006480fdee180dc868b4ea86e14e2b2585e64ed984c26d71c33f9c0c907fc",
    "cn-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.arch",
  ],
  // RM9.20 (was 18f457ec)
  [
    "9404bf149a63a6c4d9347a99ef66af167370dadd601035c0436fb37426ef5b55",
    "cn-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.good.arch",
  ],
  // RM9.20 (was e3671427)
  [
    "f26b06fcd3cbce27a92c97b8bb643f85ca3374e771e6da4ea541e5bd6002beb9",
    "cn-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.arch",
  ],
  // RM9.20 (was 9266fa83)
  [
    "78ba63dc53c8a74dd745cacbe69b31b5b1ccf4f86de9e7a10b1398356b145ccb",
    "cn-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.good.arch",
  ],
  // RM9.20 (was 1bc80e80)
  [
    "89ac802b1daf0922e82fb94e2ac8e8e9c26d59f28a1ad49ed700a761529e872c",
    "cn-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.arch",
  ],
  // RM9.20 (was cc840233)
  [
    "f5ebc9fa0c3ed9b9e5596163162d8d9a3a8302ecb5ec2325c3babbd8f50e83d4",
    "cn-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.good.arch",
  ],
  // RM9.20 (was ee64301d)
  [
    "995f2adeb8c14849c982f2b7cef793bb9f5d2361169faa7c8e535bf7589a9c72",
    "cn-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.arch",
  ],
  // RM9.20 (was ec59bb6f)
  [
    "2a1ee6de041272370aa3112abfeed2e98922bb99622ff2c5c9fd8560298900f9",
    "cn-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.good.arch",
  ],
  // RM9.20 (new row)
  [
    "19bb7352c8690188e368a1476c0b4d06bd4668a75e3054ca9ddfc24bbe741708",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.arch",
  ],
  // RM9.20 (new row)
  [
    "0b15ea56ea02da828ca662d12aca13edb158fe35029c84120ff5b636df0f379f",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.good.arch",
  ],
  // RM9.20 (new row)
  [
    "38c2297ebd3117d5a95cd52c5c9c9d6956d2f904e7b1a2bddda5026516356bb5",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-living.arch",
  ],
  // RM9.20 (new row)
  [
    "497997d6f1dba5aac0f02a9afef315781d8fc45f2d3ae39e76eab1c287dcb52d",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-living.good.arch",
  ],
  // RM9.20 (was cd1ec30b)
  [
    "9f36bc26c7b17b96b91342ff5fe6ba3ca891fce7e07023085deee940c8cdb8ca",
    "cn-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.arch",
  ],
  // RM9.20 (was 274a87df)
  [
    "92a06ee5d00e4128093e1fdc77bb5e13443361a5f4070776acbfa5fe5031e976",
    "cn-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.good.arch",
  ],
  // RM9.20 (was 1542e1d9)
  [
    "0be12d176d6e5597a74e92d3b086af3181226d9185aa3f66382c38b017f48530",
    "cn-residential-advisory",
    "test/taste-corpus/r7-small-window.arch",
  ],
  // RM9.20 (was d7c86817)
  [
    "c5b6778dd5ece530f163a4f631e52c40413b68b48777a44e4bb2e3e7d039e974",
    "cn-residential-advisory",
    "test/taste-corpus/r7-small-window.good.arch",
  ],
  // RM9.20 (was acec9966)
  [
    "9b21546e59001e3c3e725c67b9ca175d3db952ff25d080ec2d9c6430c82345bb",
    "cn-residential-advisory",
    "test/taste-corpus/r9-long-bedroom.arch",
  ],
  // RM9.20 (was 12ddeffb)
  [
    "0aba0ac028f9f7eea7aeb34fd16752eed40654201bfde306098804918fac5880",
    "cn-residential-advisory",
    "test/taste-corpus/r9-long-bedroom.good.arch",
  ],
  // RM9.20 (was 03630028)
  [
    "a19b86596824de8497e86954e45d2316ab5eb518aa79bd1b975c750ed9a644ff",
    "us-residential-advisory",
    "examples/accessible.arch",
  ],
  // RM9.20 (was 784461f2)
  [
    "974cbf904c1dc6249f4a6029d32d96789626c276cd43aee009aabe4ab4b7e8ab",
    "us-residential-advisory",
    "examples/aquarium.arch",
  ],
  // RM9.20 (was dbc8af54)
  [
    "a6e7d1c3ae5be1ce00bd4d9c5f5dff28554b64f16cd5aba83305c27e2b197884",
    "us-residential-advisory",
    "examples/attached.arch",
  ],
  // RM9.20 (was 74575a85)
  [
    "127f885b6020386e8d723e98305f75fcdd719281fa388f7c0e3a0cbc8f44cb89",
    "us-residential-advisory",
    "examples/bungalow.arch",
  ],
  // RM9.20 (was feab8eac)
  [
    "fc92ef7169a5233c83bbd56eaccd17ee0d61a5fdd77f8a74707f855e34669990",
    "us-residential-advisory",
    "examples/classroom-block.arch",
  ],
  // RM9.20 (was 15d09380)
  [
    "94b1db6093ec8e6162e630650a5ab6d7418c95f2d1991e96eac0142eadad2946",
    "us-residential-advisory",
    "examples/clinic.arch",
  ],
  // RM9.20 (was 49ca1147)
  [
    "39030f873f75ef7eaf1748d9fe6cf7c83a07242457d93c2975e491ab5f6a00e1",
    "us-residential-advisory",
    "examples/corner-cafe.arch",
  ],
  // RM9.20 (was 128a7452)
  [
    "98c550c5aa874969a0986c4784a58e7bdda7df5ab9f46ef699fbcfcc217bca16",
    "us-residential-advisory",
    "examples/courtyard-family.arch",
  ],
  // RM9.20 (was bf1c79f4)
  [
    "c183295035b49309a6388dfd98efec1d2e9c31e55c31f9345ef3295552a4ce6f",
    "us-residential-advisory",
    "examples/courtyard-house.arch",
  ],
  // RM9.20 (was 809fc320)
  [
    "86a9af56e47150589060f71f7f569c610cef047119d460cc6aa0b72d00b9c966",
    "us-residential-advisory",
    "examples/furnished-flat.arch",
  ],
  // RM9.20 (was c0b70502)
  [
    "94ecffcda0b396b6e06b873e1726364e9a34bc5dd128384f7c6717c2e4024146",
    "us-residential-advisory",
    "examples/gallery-l.arch",
  ],
  // RM9.20 (was 8b07dcd8)
  [
    "5d638ba0b2e8875a269bab3803c15c80fa3ae8f071f138376a526ee41a70d8c4",
    "us-residential-advisory",
    "examples/garden-house.arch",
  ],
  // RM9.20 (was 970945dc)
  [
    "4e631fae29814ff377c58a8fa3803ac256e65acef1c124c4a0251453a6d95696",
    "us-residential-advisory",
    "examples/garden-loft.arch",
  ],
  // RM9.20 (was f4fc2a31)
  [
    "c2a89f016e8fd82e48679516ddeaf838ba824edc6ce6ff935759db3307032456",
    "us-residential-advisory",
    "examples/hexagon-pavilion.arch",
  ],
  // RM9.20 (was 8c65a254)
  [
    "6b15700fefd086ea7223bbcc81dfde60f22a8e425e9397611aa5a5085c1a72f2",
    "us-residential-advisory",
    "examples/hillside-villa.arch",
  ],
  // RM9.20 (was 44b01ada)
  [
    "5e6bf8d8a40c9643cb4c7e6f29f5519a4aa0b72f0f6e34f6d2e1edf6c5f34afe",
    "us-residential-advisory",
    "examples/imports.arch",
  ],
  // RM9.20 (was bd564147)
  [
    "1ca4da3aeedb4b801833d75a6d62fbdd8dd17e4b6636b2241179f7656962eaa4",
    "us-residential-advisory",
    "examples/knob-flat.arch",
  ],
  // RM9.20 (was af7dbfc7)
  [
    "4224b6b7ad654a664ed1858bd7a29332d4f6c3579c8e5249f66ff77f7eae8219",
    "us-residential-advisory",
    "examples/laneway-house.arch",
  ],
  // RM9.20 (was 06183ddb)
  [
    "e1c33491eb2e5293ec7c8e0c0892ed030afabae28ae33803911bd82c29bdf4ef",
    "us-residential-advisory",
    "examples/library.arch",
  ],
  // RM9.20 (was 181f2ce3)
  [
    "7895dcced099fdf3886416e9c3f4d5a4916153f5d4d5c32caa4947b8ddbe4d02",
    "us-residential-advisory",
    "examples/materials.arch",
  ],
  // RM9.20 (was e545bd57)
  [
    "d56d7565fc4d96300b2e3397c9296bea0df84ef86e17e5bca3f59fb3ebbe6faf",
    "us-residential-advisory",
    "examples/museum-wing.arch",
  ],
  // RM9.20 (was a7f558b1)
  [
    "591d90596dd443ff95e961e21a65020ba9a3d1f1c70849cdbe2877b2a81a4595",
    "us-residential-advisory",
    "examples/museum-wings.arch",
  ],
  // RM9.20 (was b66bc271)
  [
    "d5bada42bfbc6cbd8b15897f1fdc41e6af919fccc7936eae79a8433eaa5ac1e0",
    "us-residential-advisory",
    "examples/museum.arch",
  ],
  // RM9.20 (was 36292d93)
  [
    "eb42f4cc92a7e36b544cd22ba90a5eee44a8112e7625d241592d125aba9f1182",
    "us-residential-advisory",
    "examples/one-room.arch",
  ],
  // RM9.20 (was dea523c1)
  [
    "9d1d29caa4cdcdfaa5b84991a05597c6589b4b4ff7885b39236f8cdbfd86f3cd",
    "us-residential-advisory",
    "examples/parametric.arch",
  ],
  // RM9.20 (was 059b5c85)
  [
    "215e9c3f5feb6eedef91f6ccc35be9f0ee343e065a445041e1d0b31d5127f50f",
    "us-residential-advisory",
    "examples/practice-office.arch",
  ],
  // RM9.20 (was 01083079)
  [
    "1f3fc86490d53b886a2819ef189f3382210ab57b2e2325b1ea1b29fd5be3966e",
    "us-residential-advisory",
    "examples/relational.arch",
  ],
  // RM9.20 (was 2424348b)
  [
    "df145656b0cf023bce2a9ff9e75f7c03d7b92a725a55775aa8e38f22ffc9f948",
    "us-residential-advisory",
    "examples/remodel.arch",
  ],
  // RM9.20 (was edd7619d)
  [
    "b5cf6a053465f1ee89a0ea44f847805612eb167fbe9035bf5e2b6d4134c91c2f",
    "us-residential-advisory",
    "examples/sheet-notes.arch",
  ],
  // RM9.20 (was bd7a6d85)
  [
    "d516e9c9bd4a9dac6f0b7b6f30e70276ce069535e604c92c5b76b9d96aeaeb44",
    "us-residential-advisory",
    "examples/studio.arch",
  ],
  // RM9.20 (was e5a23f1d)
  [
    "c6b55c18f2823e3d180b79894bd41a50d1305d7ab3ded697b8f7c753a2efe46e",
    "us-residential-advisory",
    "examples/terrace-row.arch",
  ],
  // RM9.20 (was 2cbf7209)
  [
    "e4a2bd12eb86c4b69cbfa65aeba7ed2a05f5712968d54bdb01fa307db7b43f4f",
    "us-residential-advisory",
    "examples/themed.arch",
  ],
  // RM9.20 (was ee20c7c6)
  [
    "530c314577ea451ecf265001208095f51bb20e3c923393ee0b4d2acb2ce644b0",
    "us-residential-advisory",
    "examples/tiny-house.arch",
  ],
  // RM9.20 (was ed55e20c)
  [
    "e0ad2570fa9d16f998ff2c22373d58f6cf3f7b1e2ce1651a20940e7977d7f620",
    "us-residential-advisory",
    "examples/townhouse.arch",
  ],
  // RM9.20 (was 82794b2c)
  [
    "7a913ec1f56fd11edea5530e8fb0a5aef25c1d832a9fd2dd43d1b71e30400ac4",
    "us-residential-advisory",
    "examples/transit-hall.arch",
  ],
  // RM9.20 (was b28e5b6c)
  [
    "f5fecf437e75bc9a424a1ee1c332bd3e34618ced37e50b4db20afcf1417c743c",
    "us-residential-advisory",
    "examples/turning-stair.arch",
  ],
  // RM9.20 (was 54a95138)
  [
    "45dee7bd9f01f44d11091cd58bdef38354ed033a3c9826e08d876bf37ca0927f",
    "us-residential-advisory",
    "examples/two-bed.arch",
  ],
  // RM9.20 (was f7a94da5)
  [
    "30002067f5298668a735f373de970dde6a673db9fe2f058134a862148e6d136f",
    "us-residential-advisory",
    "examples/two-storey.arch",
  ],
  // RM9.20 (was 8c8dd094)
  [
    "aaa0e9fa0eeb14bd9f93ff8f2682ac5e7a8f09b800789ee470c194a7b3b61038",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.arch",
  ],
  // RM9.20 (was 8c8dd094)
  [
    "aaa0e9fa0eeb14bd9f93ff8f2682ac5e7a8f09b800789ee470c194a7b3b61038",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.clean.arch",
  ],
  // RM9.20 (was 29c47c69)
  [
    "ad9a4cb50ca090f40f0065beaca0edc870937240942d9869fe577bea2081625b",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.arch",
  ],
  // RM9.20 (was 10e4dfe8)
  [
    "b5e5393d68073735c115e728885c0289d95926f947bbaf787ad0ff37120b7408",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.clean.arch",
  ],
  // RM9.20 (was 20f039ef)
  [
    "c33bf8464f1364a34cd141f03b6e7196796f9e9559b35bd2b4c09d06ba24815b",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.arch",
  ],
  // RM9.20 (was a5ff10ab)
  [
    "45744603c048a9b83baff3597e37c95e83b7b872a753b474c250c2cdadcf2595",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.clean.arch",
  ],
  // RM9.20 (was 031697d4)
  [
    "84929bc0df23009a31885255223656db071df89ab958344fd35217dd54653c3e",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.arch",
  ],
  // RM9.20 (was 238a9f00)
  [
    "9fe23935ca5e542191b2965fd07cd5eeb994b51c80119cbfdd908d53977e955b",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.clean.arch",
  ],
  // RM9.20 (was 3d04619e)
  [
    "f05a3185064db5c91e4fd7e039cc1c6bf37cabcec84a99f98a634938a3764c07",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.arch",
  ],
  // RM9.20 (was e196b272)
  [
    "02eebb1bf44534ddafd58f220e9a5153ece6e75b31748fbf6321b966c2380b8d",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.clean.arch",
  ],
  // RM9.20 (was 4bdc948b)
  [
    "c93ec7417924f6e4fb4285381a8298b97e4c353f1bfbf8be7e5cabbb45e4d77a",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.arch",
  ],
  // RM9.20 (was bb1711bf)
  [
    "44a50b3a727b85155568280b5d6fb1e9fe13888b090c04c91d121a1416ca1083",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.clean.arch",
  ],
  // RM9.20 (was 8afb10b3)
  [
    "642d2d34469015c1a441d0919a1be35d25bccdab721d58ff4b30fc5dda38f827",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.arch",
  ],
  // RM9.20 (was 8fc1d5ac)
  [
    "6ccf0d5d3b0a4df88f30f4ee1569e850a8fe3b3b1b72dcd07370829b92b293ce",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.clean.arch",
  ],
  // RM9.20 (was 29492ab3)
  [
    "d52ec61c95694033c5248ef2c28dc70bbb2fbca50083a8181390a784fc1cfb3d",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.arch",
  ],
  // RM9.20 (was baef304e)
  [
    "cab01bc7a62b7310611b6caae8010c10651ff60dfc70996db539fdcbb916b185",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.clean.arch",
  ],
  // RM9.20 (was 844049ee)
  [
    "a31ca78f3f6e33fe483c768e5e7f0c588ffe092df60db5eca0a2dee1bb8cdaba",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.arch",
  ],
  // RM9.20 (was 19954774)
  [
    "da793b98cd1f8d5620e4ab19adda10ff4f6bfc00c558dcc86e82a12eabf09827",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.clean.arch",
  ],
  // RM9.20 (was 631f1e25)
  [
    "b30dbad7d90e822652f213f545873a661acb8342e638cfca7251c55db57ce70e",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.arch",
  ],
  // RM9.20 (was 0e9053cd)
  [
    "0a34a92355254e7c69c21d62bda9daec910e567dff470bee6cfdd60257eea5ff",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.clean.arch",
  ],
  // RM9.20 (was dce41b7a)
  [
    "e7e8c112e138a6cfbd1893f4018be2a1da87f6509dda95acb130e79b25be3338",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.arch",
  ],
  // RM9.20 (was d3b2a0d8)
  [
    "b3d844fe01131dbdfe3fc1368cc4a72da7e94aa14e82d50fbffdc0072065916a",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.clean.arch",
  ],
  // RM9.20 (was 77295c98)
  [
    "bb78af8834dc3d29469e0549c14279b98e5891267dc7eebc6ecc2ff38c703f51",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.arch",
  ],
  // RM9.20 (was c8cde020)
  [
    "2c6cfd111ccf714a94630803c5f881dff2eeee92ea80d2994ed6e4a454eed720",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.clean.arch",
  ],
  // RM9.20 (was a5c0ec9d)
  [
    "ef9d3eff579ba7ff086c1f4d1b4dbe94c67006b2d7f3c7b3364fe6e83ec698f4",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.arch",
  ],
  // RM9.20 (was 5cc3275a)
  [
    "54e8d51bd9716e7497fc90d6c130587627dbbf9f6133c97ed80fdd9b23cea403",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.clean.arch",
  ],
  // RM9.20 (was e16ae97d)
  [
    "81c8b7366c8c1d9f339f43653ad60dfac737f1555a057898e0817db40dfb0118",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.arch",
  ],
  // RM9.20 (was a921a174)
  [
    "afac2dd0820dbcac9b1d33043c370700cc156ac6f13e1b37f878c29b1a02a86c",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.clean.arch",
  ],
  // RM9.20 (was 50045b08)
  [
    "2899f466fe99f3d547bcd804eec1c46f95c710b38aa2bdc960f961854f16f556",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.arch",
  ],
  // RM9.20 (was 5cfba7ce)
  [
    "e6031790a36a15bef816b36fe3fe62a600779d903addceaedf82eb318a89757e",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.clean.arch",
  ],
  // RM9.20 (was c89452c2)
  [
    "e4d6639266deef2c680c67085e68e5655fff015a396de470abb14aa4d61e09e5",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.arch",
  ],
  // RM9.20 (was c89452c2)
  [
    "e4d6639266deef2c680c67085e68e5655fff015a396de470abb14aa4d61e09e5",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.clean.arch",
  ],
  // RM9.20 (was 4310e294)
  [
    "c773f770f3d9ff84d19c639f674fa93b4fec15f852fd29eeb10463126e3754cb",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.arch",
  ],
  // RM9.20 (was 1069d577)
  [
    "a73344efc11d47f49bbc18af856af2a06ac797309eba86fad027e43a6fc1a632",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.clean.arch",
  ],
  // RM9.20 (was 8614c206)
  [
    "6d9e8a14ef4c5aa561995689f0b0151823f4ad96a8ffb2df2174f2bceb0399c9",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.arch",
  ],
  // RM9.20 (was 4204c801)
  [
    "13823867424dcad59d6c2a01391a43d4ac66633ede562d459d55c5e4bf427c69",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.clean.arch",
  ],
  // RM9.20 (was c88640be)
  [
    "19e9d1fe80ece8c06e28277eacb5266324516f26a6024c09a9badd207c9b13d0",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.arch",
  ],
  // RM9.20 (was dd764cb3)
  [
    "815c6ecfd3e8372d21f183ffea8e66177e950a7f1bb668a9dbf31230c64e6c4b",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.clean.arch",
  ],
  // RM9.20 (was cdf4e8ec)
  [
    "636401aac3f64733e8d7e76d812bfda26724f194f426442adbea1d58ddb501f6",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.arch",
  ],
  // RM9.20 (was 7012fdb9)
  [
    "80824c0fe509fb2b0f94b872a96870640d7d9c7370f76b3f5194ed5da5df72e7",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.clean.arch",
  ],
  // RM9.20 (was 38bbac79)
  [
    "b04febe792160356ecc511561b13fc88b0b356eca6d155aa6a890f87f273f569",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.arch",
  ],
  // RM9.20 (was 107ee11a)
  [
    "d08a25b5637b090600a4d642cabf5c2446d605c132939be93bb6685e6f7dccd9",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.clean.arch",
  ],
  // RM9.20 (was 50181151)
  [
    "5a1528483daa651eea36950e8573f34812d22ca65907fce6849b52397bb188a1",
    "us-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.arch",
  ],
  // RM9.20 (was 71ae329c)
  [
    "a42a4cdd9b9bfa508acdda058fbc52bcedcf5dcb5650b31eaca8b438649a4f9d",
    "us-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.clean.arch",
  ],
  // RM9.20 (was 34a43037)
  [
    "c99eaa9643c9176b86395b3609a0a217c2f463e69ed1d23348aa60255977c56a",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.arch",
  ],
  // RM9.20 (was 672ee60b)
  [
    "72b3074ec62cde2447692e4fe0c3195fbb0bae9c6b869c63d977ae8eb276ad06",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.clean.arch",
  ],
  // RM9.20 (was 20b32043)
  [
    "c4b5bdfba2fca2506dc1d72f0aeb6d3574f52154b78d8d46a19c8579d3987349",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.arch",
  ],
  // RM9.20 (was 0355fc48)
  [
    "d9fc064020211cc7184094d7fdc17456d2592b74bed0256d9eeeb58a1b7e59d2",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.clean.arch",
  ],
  // RM9.20 (was f224ba34)
  [
    "bc4f6b4a2b28809a9b0b839608ef83f0e74c94ce1719a29fa005f7864ddbc3e0",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.arch",
  ],
  // RM9.20 (was 1405a742)
  [
    "bab1aaf57608d3142db29f9b53a24821820f1a16994c5555a1fc07afb726c5c3",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.clean.arch",
  ],
  // RM9.20 (was cade7bf9)
  [
    "99bdd87a022d544f235efcb4d034a3e7b5234ad3ead8999256bc9484f25eabfd",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.arch",
  ],
  // RM9.20 (was fe69fcca)
  [
    "298ee4c73524767038faba0034bb1d5195fc1e2caba9f157ff2a20d1ccc4ba5d",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.clean.arch",
  ],
  // RM9.20 (was fe69fcca)
  [
    "298ee4c73524767038faba0034bb1d5195fc1e2caba9f157ff2a20d1ccc4ba5d",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.arch",
  ],
  // RM9.20 (was fe69fcca)
  [
    "298ee4c73524767038faba0034bb1d5195fc1e2caba9f157ff2a20d1ccc4ba5d",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.clean.arch",
  ],
  // RM9.20 (was 97ef6f59)
  [
    "b98e568a626d1d35a4686f666a4cf48eabb7a30987bdf7ca22cea162387d5cec",
    "us-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.arch",
  ],
  // RM9.20 (was 2828b196)
  [
    "a068ed742cfea8baafa1dc3a9128a28a57e29661c5c1fbb8611cc1b225c432e4",
    "us-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.clean.arch",
  ],
  // RM9.20 (was b5b1903d)
  [
    "1c55e7aba03458299d8e9af065aa5da0b5b09baf370cbe6f8f114d27350a0236",
    "us-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.arch",
  ],
  // RM9.20 (was ef903852)
  [
    "c437a706c4b5c996361580888b93886d6c1905eaba42b52e2e7d9799356d8a51",
    "us-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.clean.arch",
  ],
  // RM9.20 (was c57a0d88)
  [
    "83b718220ef7ac1578aa60916c4ef0417c06693e0a60c49c4c8f8a23e9507b62",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.arch",
  ],
  // RM9.20 (was 3a0facef)
  [
    "818f491a6c2e696f807a41b7cf49aac9994cbbbe453653fa4f89e41900b804c1",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.clean.arch",
  ],
  // RM9.20 (was f97a9702)
  [
    "2495b423ea764b9bf3a487e5326632cf8f6547719ebca90b739256f063b9de1c",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.arch",
  ],
  // RM9.20 (was b17542e5)
  [
    "844866dd7eb9291fcda1aa63e5d63e3ac0fb86c7e11b4de73e0f09fc7f0b30da",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.clean.arch",
  ],
  // RM9.20 (was a1b0ae88)
  [
    "4849a002772bf7bd54496cf226a2ac967884250eb115b403a19dbef3f9bda907",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.arch",
  ],
  // RM9.20 (was 8177f895)
  [
    "f58f331a3f7ff31f337a5001abdb65e81e107e87eb0916c42ec533eb4d0c27ba",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.clean.arch",
  ],
  // RM9.20 (was fbf50a23)
  [
    "e5dc51a50b41585f9c6f52579d9af34cb172ff07b11e9c9419219ce15407019c",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.arch",
  ],
  // RM9.20 (was 4d9aa2f3)
  [
    "58ea0dced563c476cb90dddf3e5d9a1bd28ee097c6dd9fb7b4f5f766ec1288c2",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.clean.arch",
  ],
  // RM9.20 (was 8495ce29)
  [
    "8b6ab04807d9b0ca269499b67c2bccdeb098b34595d73b250e78f47ca572aa00",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.arch",
  ],
  // RM9.20 (was 4d9aa2f3)
  [
    "58ea0dced563c476cb90dddf3e5d9a1bd28ee097c6dd9fb7b4f5f766ec1288c2",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.clean.arch",
  ],
  // RM9.20 (was f5d0de29)
  [
    "d01c00cc31ecc75bb9f5b7f7000d7071115960dd68e213008e526804d2e228a6",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.arch",
  ],
  // RM9.20 (was c85e37aa)
  [
    "9ea676b617392665300d5ab74df10dcea8b31cb97e19207cb25142c0fa8ae907",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.clean.arch",
  ],
  // RM9.20 (was 8dcd41a2)
  [
    "62d12fc09943517a5e8bfe1468bcc0b8c1b283615e465f170437098d3e39b24d",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.arch",
  ],
  // RM9.20 (was ce3cce04)
  [
    "0f2c71d5944d8daa08b73b1877a96b5c130927e60bbccedf9513e7299ddd8091",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.clean.arch",
  ],
  // RM9.20 (was bc568a0a)
  [
    "7761de896ed458d4cce7bbd2fc622994d6dd8ab330f4f4815c6222e937727a7f",
    "us-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.arch",
  ],
  // RM9.20 (was d82c1a20)
  [
    "8be28128c9bbca67cf652faac0ff6aea32b09ac73d3f177ca63993f6dff05f7e",
    "us-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.clean.arch",
  ],
  // RM9.20 (was 980bc789)
  [
    "fbb18eacba93c3e0f4a21ee3f88ec02674dbc1000baa3eda7b50eedbbafaea6c",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.arch",
  ],
  // RM9.20 (was 8c79df44)
  [
    "10419ebfb5663c51c75141968991b843bad4060aaf3c73c31dbad932c7902ae5",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.clean.arch",
  ],
  // RM9.20 (was c028ee44)
  [
    "48a056a41655a634770e0b016e44a57d88306d7395529623b8c2b9d80ef9d99e",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.arch",
  ],
  // RM9.20 (was 5651a4e3)
  [
    "9b0c9dcb1c6512fbf2ddd7f56699aedbfdda5244beec10cc8834ff1095523259",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.clean.arch",
  ],
  // RM9.20 (was dd48c02d)
  [
    "2e93566b3a15709ce0496cfa82c9a4891a05f31e26ae1b2814fd534d0587d619",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.arch",
  ],
  // RM9.20 (was 52f1b7e6)
  [
    "f4cf94073abe7ef5e9657da43c0afdd858e2d30625b76b7292e987959069b332",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.clean.arch",
  ],
  // RM9.20 (was adcb5603)
  [
    "4efec3aeaad65038f33bea22ccad30100edb9f2f66fdb6f27d3fceda0e95653e",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.arch",
  ],
  // RM9.20 (was 8d80fa6a)
  [
    "c781f3a077b9d3fa247717b2fe79db9cd4475c848a7b314030cfe31d26f7e434",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.clean.arch",
  ],
  // RM9.20 (was 2510f367)
  [
    "6a7ddce9b086327fcbfd091a7c4dbafeafebe44096ade63ab4c7b49b1c94e632",
    "us-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.arch",
  ],
  // RM9.20 (was 4d9aa2f3)
  [
    "954bad7097ecbc3631e9d7ed7e41549381675b41ce26a8c942d468644beab730",
    "us-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.clean.arch",
  ],
  // RM9.20 (was da86c065)
  [
    "26143d139333c8875d77feff7e5b2f4b0b3b08676305535cbca936b3e189b74a",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.arch",
  ],
  // RM9.20 (was e02ccfb2)
  [
    "67012da3438c2fe9c2a60d2fb9fac276ff3f25aa53acd9d166200a833bfa778e",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.clean.arch",
  ],
  // RM9.20 (was c49bfb57)
  [
    "c549dc864a07a379f3bb35eb245f06cc55e7f35204324be6e1a8a41a19a37b7d",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.arch",
  ],
  // RM9.20 (was c49bfb57)
  [
    "c549dc864a07a379f3bb35eb245f06cc55e7f35204324be6e1a8a41a19a37b7d",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.clean.arch",
  ],
  // RM9.20 (was 04f3da7e)
  [
    "f9eb7dad24e52bd480374ae027cdef73deb19577db4d98d6a9ceac1c46688137",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.arch",
  ],
  // RM9.20 (was 04f3da7e)
  [
    "f9eb7dad24e52bd480374ae027cdef73deb19577db4d98d6a9ceac1c46688137",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.clean.arch",
  ],
  // RM9.20 (was 95cb77d3)
  [
    "0aded18058e0aa243fa72d16537b1753ca1ab64dae8c2b2ddd2fabff0a46b762",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.arch",
  ],
  // RM9.20 (was 95cb77d3)
  [
    "0aded18058e0aa243fa72d16537b1753ca1ab64dae8c2b2ddd2fabff0a46b762",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.clean.arch",
  ],
  // RM9.20 (was e1a3ab03)
  [
    "ff5836df5728ae8ff5afe5280922579f7bdc8cadb699e97422fb7e2d097dd280",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.arch",
  ],
  // RM9.20 (was ab74c445)
  [
    "10a70673a0ae0a87b65e3c5694cebf813b83eb8532f337755c4aa00e7e5a1323",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.clean.arch",
  ],
  // RM9.20 (was 5eccb37c)
  [
    "d2115e4a2a145572668ffaa96155d582cdcd0f364e68a19c2ce893ed2eb9c795",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.arch",
  ],
  // RM9.20 (was de50984f)
  [
    "ed7cf484b98ac62c96e37685c8d0507e4f306709d90d8e7955cddb6b4b0daf7f",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.clean.arch",
  ],
  // RM9.20 (was b8045c17)
  [
    "df43a10b79208a49a9054f2af41696ee26e456d0470de9f405edaa20676f28b0",
    "us-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.arch",
  ],
  // RM9.20 (was 1b20e294)
  [
    "67eaf2e6a5faae7ae3dc55d20b055d08e657ea0c4371194013d12f62a9f904d1",
    "us-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.clean.arch",
  ],
  // RM9.20 (was a10ff8f4)
  [
    "cd63adb314a665ceff8e07f2d0f1cb004648ee74e988fd41564797f8a5dead14",
    "us-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.arch",
  ],
  // RM9.20 (was 984cb3de)
  [
    "d80abfc35523d4a81c804bb76acef884e49fb853a74580bbdc93dda31455b56e",
    "us-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.clean.arch",
  ],
  // RM9.20 (was 48e0dfd3)
  [
    "54d3aeea0dfa03c4a9338b9cdb397d329a507a06551363e3873f8ba4a2610870",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.arch",
  ],
  // RM9.20 (was 60426018)
  [
    "d999924fd9a59bd58c3e472261c4eeb7e7df6a02da79cc1dba6135775f8eb8b0",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.clean.arch",
  ],
  // RM9.20 (was 8925873f)
  [
    "89af9b309ef20add28989668aa9de6da3e7e11e3cb5b5f5aed56657c727da904",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.arch",
  ],
  // RM9.20 (was 9c53228f)
  [
    "2e5b828c33ddd261d01d78e788994e496decc077c4501311d43f8a8e39c01f8f",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.clean.arch",
  ],
  // RM9.20 (was 7be438e6)
  [
    "15cae7f9888baf14787ff239df848df9691a1ece25d3c6ad99b42546168ed767",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.arch",
  ],
  // RM9.20 (was 1d9a9a58)
  [
    "a076442d4dadf812f2d1c2564050598f1d1eb1251483cdf7a633bcab76004aa6",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.clean.arch",
  ],
  // RM9.20 (was c4bcb15f)
  [
    "c9b06db0d2803f44e92c350bbecf1cbfd725c156a634cc5fbe9a4d8697fb7228",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.arch",
  ],
  // RM9.20 (was 1ef43485)
  [
    "b40089e9fe5d828daf40f39141e77f5a9ba8805d9a68295d0fb7881d5f75afb4",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.clean.arch",
  ],
  // RM9.20 (was d68df738)
  [
    "e746f0dfecaaef2cc7e028c1a5f0b6152ede840e2ef2f8e90a097f653a593348",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.arch",
  ],
  // RM9.20 (was 7ff3ccaf)
  [
    "6c6f3bb147766e3ce15003151e4b2e945bbae8f4009abfc0791d776d9d61694e",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.clean.arch",
  ],
  // RM9.20 (was 86bb8f87)
  [
    "9f9657c8d05635bf5e1b66efb1afd7f921e9212258edb0e2fe75d5623281f218",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.arch",
  ],
  // RM9.20 (was 3d03c939)
  [
    "14d8823a776f040cfd0993fd492786709181c541ee102b31657f583030e2b271",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.clean.arch",
  ],
  // RM9.20 (was 8874622c)
  [
    "6f3a4c55208dbc3fb454a7567cb5c21ee79fe415123c355ce149840c2fc519aa",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.arch",
  ],
  // RM9.20 (was 44b957d6)
  [
    "98568e9b869e175e35140bef7c0de800109a7b3d5d7d2a2f098bc00b9ee9908b",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.clean.arch",
  ],
  // RM9.20 (was 75da9b74)
  [
    "7725fdb6522a39623d01228301ba75b65273553b913247e07145bc65f2bee45a",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.arch",
  ],
  // RM9.20 (was 1de91ef3)
  [
    "2244decea165e3136561df61f42859d32f3cedb9a6d18c9e7b0952d60e9afcfd",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.clean.arch",
  ],
  // RM9.20 (was 4c02f24f)
  [
    "7c52c666f293930b1bc7dae096258650a2a52559674adb0511df110cf4292343",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.arch",
  ],
  // RM9.20 (was 619563f2)
  [
    "d4121e751fefca27843ee9d54599168633e8addf180e79a820a8c6f8eadcfcd6",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.clean.arch",
  ],
  // RM9.20 (was b5f0fb66)
  [
    "ebbd2de0fe8629795bf8e8ba536a5fb52a1fa9134e31d6f1c1b64ba19e2dbcbf",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.arch",
  ],
  // RM9.20 (was 04ef649d)
  [
    "c554da6c59414c2bf5659254fea6499c6187edee1358374db18768520b47cda5",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.clean.arch",
  ],
  // RM9.20 (was 614412be)
  [
    "ce09b9d5aeb773f657f8098aa4d7490c3e40943e4f4cb054f17d057f5bf3bca8",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.arch",
  ],
  // RM9.20 (was 6ab45ffd)
  [
    "0f19a940b3896706488b53bd26910e5e870af19c4aeface08d709dbc21f391b6",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.clean.arch",
  ],
  // RM9.20 (was 8c8dd094)
  [
    "aaa0e9fa0eeb14bd9f93ff8f2682ac5e7a8f09b800789ee470c194a7b3b61038",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.arch",
  ],
  // RM9.20 (was a605b99e)
  [
    "48bec8f4d1e6fc5b5bf1c74db7f8c93c7d358f4ad0d646bb4c12d3ae61e54d0b",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.clean.arch",
  ],
  // RM9.20 (was 93b14667)
  [
    "a3f272b4d22de252a147fa7e2ec1fc8f66e71c12c45e8a28e7e4983aa10cb75d",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.arch",
  ],
  // RM9.20 (was e1a7a425)
  [
    "ccfc8c01947fcc1106418a9ace9f19fcc2e80500faf4f0d53436cd5c0ef67a4c",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.clean.arch",
  ],
  // RM9.20 (was 59cf0fb7)
  [
    "51f0edf2de1ab328fcaad756807fe72698e33334fa61b378089a32bbf7c30857",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.arch",
  ],
  // RM9.20 (was 5a94d46d)
  [
    "3a485cc2ccf9a7dfc62ed77fe22496c1d1ecdaefd6a2ec00fec64873eb8880da",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.clean.arch",
  ],
  // RM9.20 (was bc384d7a)
  [
    "8214939567867605f140a926ec2bf38e058af79a340113778b68270cc3383a92",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.arch",
  ],
  // RM9.20 (was 81de9b3c)
  [
    "d2a450bc8ec281c7a674c2303aa1f7d48dfb1506e0278f9f75595092e9c48120",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.clean.arch",
  ],
  // RM9.20 (was 7a759fb6)
  [
    "609cb8050f118e5326ec09a8b61aab0ca873c805aab11b64fb7294a41011c997",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.arch",
  ],
  // RM9.20 (was a3bdc89c)
  [
    "f809073faeb671e8d7842260776caf5da65b8f03f4cadc546d84a60f98e5c592",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.clean.arch",
  ],
  // RM9.20 (was c37b6147)
  [
    "08fd9578ef1c9e127d1f78d1390b5bd24e84dd27be8d8762b044e96788471c12",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.arch",
  ],
  // RM9.20 (was 9001e1ff)
  [
    "37495c87d110df349cd8acf35fdb25e9b2570ba58345f9aa7b662c02d3be80c2",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.clean.arch",
  ],
  // RM9.20 (was 56205090)
  [
    "18da480a6b1939322672fd94b8f4a025b39a1bc66598c2b7744c71272f863141",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.arch",
  ],
  // RM9.20 (was 7d3f97ed)
  [
    "3ba8149ccef4849ee8bd310d24623460692521898366621840a59c6625200c11",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.clean.arch",
  ],
  // RM9.20 (was ab851fa6)
  [
    "98b677919508dc83ee7ff3f6f17ce9f8cf21f16ab77d50da9984e1190dedd62b",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.arch",
  ],
  // RM9.20 (was 81c3b15c)
  [
    "16c07145940ddff2202bc47231527fa3450513eeeb790df38a43519fd2972c64",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.clean.arch",
  ],
  // RM9.20 (was 34199641)
  [
    "7bfb9ecd23f343b8785c01667cd4362e5f37a434e564cf3d80d011cbbd938bdd",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.arch",
  ],
  // RM9.20 (was be52c2d8)
  [
    "2e7fb75f442c577e742457039a962ce0b07d2ac0353d7205daa5d00590df010e",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.clean.arch",
  ],
  // RM9.20 (was 27212222)
  [
    "83d809704bdbcfd04f6e7e5c5ba4dd4c9feda188d35b3dc52c2ed470f2a0c4c7",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.arch",
  ],
  // RM9.20 (was 63ad9796)
  [
    "2ed8049917e552c23803095d270f38abbebc4a8392ea156c46fd6502f26559a9",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.clean.arch",
  ],
  // RM9.20 (was 036676ee)
  [
    "7c1bb66ce3130a6d523a5a0fde395746e57c55730371dc7f06c0f377ec8dd6b8",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.arch",
  ],
  // RM9.20 (was cf92ee94)
  [
    "6a147614a5c072bb3beae7193a4dbb536eee72edab443b169c13530e6ba98789",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.clean.arch",
  ],
  // RM9.20 (was 8aa53bff)
  [
    "597f736f078899d0f1ac1c4c2b2b3f9e39e01047b53b03d12da10a8be65be618",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.arch",
  ],
  // RM9.20 (was d1f418ad)
  [
    "2b7a8e1e46160278fef99c4aa7c573bcb0e250a04b55ebccb5aab0f23104b8f1",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.clean.arch",
  ],
  // RM9.20 (was 84454dce)
  [
    "03848cb5140f25e49d9d81cff00a01b0702dab53c426659c20206832a53aed80",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.arch",
  ],
  // RM9.20 (was 7afc8d8c)
  [
    "d0499439c500630935e95fdfb283c426a96c50ef4ebd443cd694cc0c41afa51f",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.clean.arch",
  ],
  // RM9.20 (was b5624553)
  [
    "c5bf5cc225249af512de1df07ac70b1a75123ae4f6e0e7bbe16916711201e24c",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.arch",
  ],
  // RM9.20 (was 3ca9f62d)
  [
    "a98aa08de578dddba36cf3bfddbe9880c31453ecb8b099e7bc5f167b8baddd5f",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.clean.arch",
  ],
  // RM9.20 (was b7b21792)
  [
    "540563a0112c0777ccad5d03c61aba1e5c78ab74e5b69a6f66296439119b98ac",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.arch",
  ],
  // RM9.20 (was 6143a67a)
  [
    "91ec52910ac93fef6064ae8b8a4b862b9e524d1fff7d02c076f1d9e45cb502e9",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.clean.arch",
  ],
  // RM9.20 (was d46a37d5)
  [
    "2bcd3c63994d21efc3f40aff67f780600bea2c242028448fcc67b85db8db681e",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.arch",
  ],
  // RM9.20 (was d060eebd)
  [
    "fabe4f316118ed4d0eac45d7e745d3aecc13c6c0391e4ecdea54302481e3c898",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.clean.arch",
  ],
  // RM9.20 (was 3253c464)
  [
    "4827be4964606b07a55d90c32bda201049c924edbdb30fb287e851b53ad3e1cd",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.arch",
  ],
  // RM9.20 (was 4be87ffb)
  [
    "970c36f82b051935530d1ebe5e9c14b7e9c23b5d7b66550b1dbe57dacb0601a6",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.clean.arch",
  ],
  // RM9.20 (was cac52958)
  [
    "c22e485d089097cc57c4d3fd37399562a9acfd10e11aef94fd2ad232cb6ea29f",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.arch",
  ],
  // RM9.20 (was 74f15922)
  [
    "11f38a05612c6178f91918f9f0e8c4956bd89409103ff7a7c8fa1d00fc430e6d",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.clean.arch",
  ],
  // RM9.20 (was ae61045a)
  [
    "dffd20c475ae47cb538c647703014b0edf3db3349348a9509cff5f99fc7090fc",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.arch",
  ],
  // RM9.20 (was 90db38ff)
  [
    "adfbddff84e299676e4329120fc9b32601e30be731784043cb96bc3813142671",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.clean.arch",
  ],
  // RM9.20 (was da10a3b1)
  [
    "da8c24566e0b0132675a114ce99c1255137d99f9fd4a64235825164ee6739c4d",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.arch",
  ],
  // RM9.20 (was 74f15922)
  [
    "11f38a05612c6178f91918f9f0e8c4956bd89409103ff7a7c8fa1d00fc430e6d",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.clean.arch",
  ],
  // RM9.20 (was 181b135b)
  [
    "0247c9c47034ac5df98397d7f19dd4e65b2ca8b52ecc94bcddc38115125d33b9",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.arch",
  ],
  // RM9.20 (was 18c180e4)
  [
    "870bd6a4be66330b6946e9ce41137b9440277ef9dd9a05f5c2fe307e920b6e23",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.clean.arch",
  ],
  // RM9.20 (was 96a7d4a5)
  [
    "e82dbcb0b7a719e3d9fab463244a52d768dff6d64ac39fba874fe1bdf83b98e7",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.arch",
  ],
  // RM9.20 (was d2c90cd7)
  [
    "ca9e38e700b34008fa3dbcba4944517cd707914e0213be385d157f6866773320",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.clean.arch",
  ],
  // RM9.20 (was 74ed99be)
  [
    "049c54bf78fd474366011b938e79190ff7c9cb57fb50d1e3b3baab29e80cc3eb",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.arch",
  ],
  // RM9.20 (was 74f15922)
  [
    "11f38a05612c6178f91918f9f0e8c4956bd89409103ff7a7c8fa1d00fc430e6d",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.clean.arch",
  ],
  // RM9.20 (was 2c1e6cfe)
  [
    "220658624cf62e51a566c4b28acef4ab5f16424e5004c82d5dec3e3ca93a3972",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.arch",
  ],
  // RM9.20 (was 653a133a)
  [
    "a090be5973d55cb31afa7609df6393fe295802bec64957d48bb9ae417595b411",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.clean.arch",
  ],
  // RM9.20 (was 9c4291f8)
  [
    "5dc1c3b4eb83070a2100f94946eb673a0db680e8b8cb95a09f3dfec5d7710139",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.arch",
  ],
  // RM9.20 (was a6e49283)
  [
    "9b091759e72d8aeec4c2ebba358091dfb1256a37e215132e779caa79a0be48f2",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  ],
  // RM9.20 (was 78ace837)
  [
    "a0ac6aa462042723594b559ff7a92b60cf8de881c4dec118a6feee1d76f1e44b",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.arch",
  ],
  // RM9.20 (was 4d581063)
  [
    "496f1c24e6ca5364c76218bfd3c32faa71f33e9236669df879fbd7600d0ebc9d",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  ],
  // RM9.20 (was 13cd1b27)
  [
    "0966735014c0021658d2ac55badc6109af0536ea091f7c8943f115922c290102",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  ],
  // RM9.20 (was 23b09bcb)
  [
    "f845ad156b29ac53f5bd09990f7928eae9766d00668d2981baef46ab0d6e9d79",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.clean.arch",
  ],
  // RM9.20 (was 40a1622c)
  [
    "dc6c4583ae1115fc813c38f970bb9c8c823da0cfb34c5ae91ca4f72c3b4a457e",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.arch",
  ],
  // RM9.20 (was 4d9aa2f3)
  [
    "954bad7097ecbc3631e9d7ed7e41549381675b41ce26a8c942d468644beab730",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.clean.arch",
  ],
  // RM9.20 (was 39c9c081)
  [
    "f79695712cc82036993ee6f3f8ece7f2199407ecf71a9ffca5159dee7d253274",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.arch",
  ],
  // RM9.20 (was dd612852)
  [
    "2467bda32063df4d3c840a84fbbd23ee8beaef46337ba87a36df280b5ec6cc17",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.clean.arch",
  ],
  // RM9.20 (was 58b5f7e0)
  [
    "10846d120f64d8e62ae51e67fa0cd7e7674a37c0cc8b1b3f47eeab9bdf2d5b41",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.arch",
  ],
  // RM9.20 (was 47b77206)
  [
    "37266e0bf772651e89cc85a11b39c2a0ca705c31580ccf81d2ac520267c1ff98",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.clean.arch",
  ],
  // RM9.20 (was d9e8ce5b)
  [
    "601dac202997b2a35c2076df12259575f9aabefb1bd92b045c14173cf06d6c64",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.arch",
  ],
  // RM9.20 (was 8bd9f56c)
  [
    "9f978c9d94cf3dca8e4a0640716291c1607740290fb01adf2b933d516ef6f858",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.clean.arch",
  ],
  // RM9.20 (was 19635c18)
  [
    "cb0aebec50a75ca5118ddb0c25860bfc9120766a7e269af8f81f5793c5c36d6e",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch",
  ],
  // RM9.20 (was dd612852)
  [
    "2467bda32063df4d3c840a84fbbd23ee8beaef46337ba87a36df280b5ec6cc17",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch",
  ],
  // RM9.20 (was f7c62b06)
  [
    "e993b392790fd1f28bb297c149738045a50dc10492de0bf31664bf1f4e01c286",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.arch",
  ],
  // RM9.20 (was b69fb81d)
  [
    "fa55490b3c42ab0a635fe9eb0406b4cb7bef39b1a7e5301af2540827c1bbf3a8",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  ],
  // RM9.20 (was 82e91186)
  [
    "925cc9cdff47fb6189d459df04fb2fad93889beb5c23399a750a0abb9b996e49",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  ],
  // RM9.20 (was 55cccf0f)
  [
    "02c7340b80f6e67fa096012f3c398f39a764c8a4781494fb2079ed09656fb53f",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  ],
  // RM9.20 (was 86ae3357)
  [
    "ca80d8a7574b872bcab6d6520c3a9e43102cbf770be841d5d52c85f7ee786d11",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.arch",
  ],
  // RM9.20 (was a96db54a)
  [
    "103948287c06a3252e6cfc3ce8f36b2c18f9d7e494880725e57c7968f27bd85d",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  ],
  // RM9.20 (was 4e338e7e)
  [
    "039173634f7251d570888ce9c5b39a8592d278a092640940073c172f324a35e4",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  ],
  // RM9.20 (was 0d4cf14c)
  [
    "c743fcf8a81eb1a1ab989b6e36ae93bccd41cbf796dc9f56281004e54fa38022",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  ],
  // RM9.20 (was 2e3d20cd)
  [
    "48db517b84133e4e4ac20d9ce6831fbe2e9cf1d4d091b790e54e792c1cd7edd8",
    "us-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.arch",
  ],
  // RM9.20 (was a294f658)
  [
    "770ef45d471573fa291aba6b9767432ff7a901c81a2a7b0e3844e46f10778867",
    "us-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.good.arch",
  ],
  // RM9.20 (was 4dc4b7c7)
  [
    "8a5ec4e4f1f4c2f0e07ecaf718fb29455e1b6c081e76064832b0fb43b2747eda",
    "us-residential-advisory",
    "test/taste-corpus/r12-single-aspect.arch",
  ],
  // RM9.20 (was ed1df0c5)
  [
    "0416f0a89012b54bef4d5cda06e47f1bedaae904310837494b3c805fd8a3edb2",
    "us-residential-advisory",
    "test/taste-corpus/r12-single-aspect.good.arch",
  ],
  // RM9.20 (was 1d0cbf81)
  [
    "54db306a23edecf8cf65a53168ef928121b94fa7e49c9f39049c0f013c1cc9e6",
    "us-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.arch",
  ],
  // RM9.20 (was 93f207f9)
  [
    "ede8ea7c4e1935bf00ed2502b6195b5cf6fe3648dc88ba21e54e0d42cea973f9",
    "us-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.good.arch",
  ],
  // RM9.20 (was 8b06514b)
  [
    "6d363311320504de43b3b6e9e2542667d11d594e94a3927efa6069f235b8b3b4",
    "us-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.arch",
  ],
  // RM9.20 (was b8d8f30a)
  [
    "2be8599ab83ed4bf06bbabf500f2105c827f61775d6e5b5a82edf637fb244aec",
    "us-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.good.arch",
  ],
  // RM9.20 (was 92af4c27)
  [
    "95f22d076063c3ad7a08df07e7db075e4f564b2b1cc97f1afa9c928c53535ee1",
    "us-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.arch",
  ],
  // RM9.20 (was 258085ce)
  [
    "0aa45cc052631b5933fb7fea43751810876fd9ee7780b46b8d98abddfef3338a",
    "us-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.good.arch",
  ],
  // RM9.20 (was eb2ef104)
  [
    "aad11df4d160d268dd333a7c1942e429f385650926c165606cf7dc19f161904b",
    "us-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.arch",
  ],
  // RM9.20 (was 847de4eb)
  [
    "a8970a5a13d12b4ad0c8cb7d8c6280a832314d1e79319a2b0498ce91b4a73826",
    "us-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.good.arch",
  ],
  // RM9.20 (was 152cee13)
  [
    "9c273f728ae04e9e2944818763f734b65bbe8a69eeb7855dd77b4ba8b175b368",
    "us-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.arch",
  ],
  // RM9.20 (was 0edb86af)
  [
    "6c0dda35173376e176ffe73450881ca0826f4196539b6a8ceadcfebb3ca06e72",
    "us-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.good.arch",
  ],
  // RM9.20 (was 668e4cb7)
  [
    "61dbda0c97040e195debb55ee3121f5caacbab4f7988a5f1aef02c864e516470",
    "us-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.arch",
  ],
  // RM9.20 (was c852c943)
  [
    "e2bf939d909b491de1e265ba0f4dd4265851584b7ab3febd999ac7b2860c26c1",
    "us-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.good.arch",
  ],
  // RM9.20 (was b62e511b)
  [
    "96c367c32f9c1a3903864c12c7609a37a68aaad624b36202d2bf8ab96ccf1be7",
    "us-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.arch",
  ],
  // RM9.20 (was 0dfd37e5)
  [
    "52e784d22af4650afac1bb3aca6ef91d14be4df4de4a7d80a36ce5aeb38a2450",
    "us-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.good.arch",
  ],
  // RM9.20 (new row)
  [
    "aa84ec21904c7015e03f924c0b116e2eb250a8f9a6b7d14357fd237d380a9801",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.arch",
  ],
  // RM9.20 (new row)
  [
    "6976987c9789b41e74880eabd07591bc1a6ce787378614627c7d10c8aafe1d4f",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.good.arch",
  ],
  // RM9.20 (new row)
  [
    "6a6ba06da2de3717842779b7fbcdccea0ba554fa91c02e1a422d9870bb8498b5",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-living.arch",
  ],
  // RM9.20 (new row)
  [
    "2dbc5460cc14efe908be9fb866c8c311b8c888c747995581aefb222494897cab",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-living.good.arch",
  ],
  // RM9.20 (was 8cbbe092)
  [
    "60d14290643d07533e66a832a20801bfb5e7f39c7063eafe48c3158ae7d67c17",
    "us-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.arch",
  ],
  // RM9.20 (was 88fc2369)
  [
    "8698a8e6c1cb9e57bc4ac91eb9f64815964a4a6024746a129e2bc6c3792caeae",
    "us-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.good.arch",
  ],
  // RM9.20 (was 21bee406)
  [
    "bf07a196f1fbc96bf4bf8463a648021b6ddcb665513cf68ecbfbefa1d889f089",
    "us-residential-advisory",
    "test/taste-corpus/r7-small-window.arch",
  ],
  // RM9.20 (was 4df31c3c)
  [
    "2669163f12fb72cca370a21b7a6d1701381a3f2c948e101514988ce4ff943240",
    "us-residential-advisory",
    "test/taste-corpus/r7-small-window.good.arch",
  ],
  // RM9.20 (was 0d28c15a)
  [
    "550e8c60e4cbb7954041b19334d7921468159a8c6c66d5874e862a36672f00f8",
    "us-residential-advisory",
    "test/taste-corpus/r9-long-bedroom.arch",
  ],
  // RM9.20 (was 17109dcb)
  [
    "4a095fc8aec10f74f8044acb5ad093ebba483fa8b9608c1982d46f8fea29ab2e",
    "us-residential-advisory",
    "test/taste-corpus/r9-long-bedroom.good.arch",
  ],
];

describe("taste digests", () => {
  it("the table covers every source under every profile but the inheriting one, and nothing else", () => {
    const want = TASTE_PROFILE_NAMES.filter((p) => p !== UK_INHERITS).flatMap((p) =>
      TASTE_SOURCES.map((s) => `${p} ${s.name}`),
    );
    expect(TABLE.map(([, p, n]) => `${p} ${n}`)).toEqual(want);
    expect(want.length).toBeGreaterThan(450);
  });

  it(`${UK_INHERITS} declares generic's numbers and reports generic's report but for profile and advisory`, () => {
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
      const base = lint(s.src, { world: TASTE_WORLD });
      const extra = lint(s.src, {
        world: TASTE_WORLD,
        profile: UK_INHERITS,
      }).filter((d) => d.severity === "warning" && !base.some((b) => same(b, d)));
      const counts: Array<{ code: string; warnings: number }> = [];
      for (const d of extra) {
        const row = counts.find((c) => c.code === d.code);
        if (row) row.warnings++;
        else counts.push({ code: d.code!, warnings: 1 });
      }
      expect(u.advisory, s.name).toEqual(counts);
    }
  }, 300000);

  for (const [sha, profile, name] of TABLE) {
    it(`${profile} · ${name}`, () => {
      const s = TASTE_SOURCES.find((x) => x.name === name);
      expect(s, `${name} is no longer in the corpus`).toBeDefined();
      expect(tasteDigest(s!.src, profile)).toBe(sha);
    });
  }
});
