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
 * it byte for byte. Where R39 judged, no subscore but `geometry` moved. R39 judges 90 of the old rows
 * (48 of them 0) and the uncapped total moves in 75. Under `generic` it reports
 * `A_BEDROOMS_EQUAL_SIZE` on two shipped plans, each with two bedrooms drawn alike: `bungalow` (3000 x
 * 4800 each; total 0.9221 → 0.8776) and `courtyard-house` (5500 x 3000 each; 0.963 → 0.9139); and on
 * the `circulation-privacy/bedroom-via-bedroom` and `living-via-bedrooms`,
 * `space-not-enclosed/fa-no-wall-living-bedrooms` and taste-corpus `r14`, `r15`, `r20` and `r38-door-into-kitchen`
 * pairs, on both twins alike. Where it scores 1 it lifts a geometry subscore below 1 (`two-bed`
 * 0.9667 → 0.975, `courtyard-family`, `furnished-flat`, `garden-house`, `hillside-villa`; `two-storey`
 * is 1 already). Twelve rows are new: the `test/taste-corpus/r39-equal-bedrooms` and
 * `r39-two-largest-bedrooms-equal` pairs under each profile.
 */

import { describe, expect, it } from "vitest";
import { LINT_PROFILES, lint, TASTE_PROFILE_NAMES, TASTE_PROFILES, taste } from "../src/index.js";
import { TASTE_SOURCES, TASTE_WORLD, tasteDigest } from "./helpers/taste-sources.js";

/** The taste profile pinned by an equivalence law instead of a block (see the header). */
const UK_INHERITS = "uk-residential-advisory";

const TABLE: ReadonlyArray<[string, string, string]> = [
  // RM9.21 (was 68bec9ae)
  ["6df45ddaf11056521ee53b105c7d8f1ea752a98254acc77be458d753cdad0c88", "generic", "examples/accessible.arch"],
  // RM9.21 (was 921bfeb2)
  ["70441eeeb109ca823fab05fe8b62b6bf05f05b610e81f56c42a2a4ecf438e97e", "generic", "examples/aquarium.arch"],
  // RM9.21 (was a27b184d)
  ["65b7ca8195386d25955a5fd3f04d8b85109734350c2688ec35facc3db72c4b6e", "generic", "examples/attached.arch"],
  // RM9.21 (was cdef3b5d)
  ["85bcb963ce51e644fd80b9272ccd9bed8cff40212f8f10bcbcab1f433fa83820", "generic", "examples/bungalow.arch"],
  // RM9.21 (was 93695190)
  ["c02d3364a66a2bbe1824ee4f8f55054dc0cc3c6cfbd22e44bc18aa1438abbd22", "generic", "examples/classroom-block.arch"],
  // RM9.21 (was 3bd8e2b6)
  ["8853ac0ee60d9d508352142dd935a3317ece8e705be75d271b963d9df4ccc29f", "generic", "examples/clinic.arch"],
  // RM9.21 (was b4f029cb)
  ["5d1cee168d4ac39acbbde52f5efbdef180312a8d01e860443a9dce38b03b9287", "generic", "examples/corner-cafe.arch"],
  // RM9.21 (was 4608a8e2)
  ["3050537e323f2cec133a723aa1f0aa48e314662155020c382306261f43fcf080", "generic", "examples/courtyard-family.arch"],
  // RM9.21 (was bf7e7dcc)
  ["a93d6cc8cbb708abd35756ebb80926daa65b8c6e9cc983b803e4640ff70104de", "generic", "examples/courtyard-house.arch"],
  // RM9.21 (was 4129a5ea)
  ["6a5bff549c06200a057c18db124482adf1fee573f4dc6abb60d94903972919be", "generic", "examples/furnished-flat.arch"],
  // RM9.21 (was a990cccb)
  ["aead52145534724c0ffa9b33cc1e5cb377b3e279bfb722731001970406357fe8", "generic", "examples/gallery-l.arch"],
  // RM9.21 (was a68e8620)
  ["0ba43b8d0a697e3dd4eea85dc49b7f35b2b7e09f1bdf4c1e379814e2f23ac3d3", "generic", "examples/garden-house.arch"],
  // RM9.21 (was d4a2e590)
  ["321127d9f48c738de91a968833d23286fbb4bc10b6f1b3eb534e42c421f3263f", "generic", "examples/garden-loft.arch"],
  // RM9.21 (was c5be8c8f)
  ["3ea4b6aab40225fb249a7c68730e6f8b07807297f2121fca0df07c7f257b4423", "generic", "examples/hexagon-pavilion.arch"],
  // RM9.21 (was bf52c1d6)
  ["4224841d5a2d3f25c9c8507907cb8aaa0ec86019e7a17293395f6967cc2227c9", "generic", "examples/hillside-villa.arch"],
  // RM9.21 (was c3ef0fdc)
  ["f4703ef117cd55a8aec762719df97f854fc890c7fa1f4f5db799f5de5661f63e", "generic", "examples/imports.arch"],
  // RM9.21 (was 6773eab8)
  ["22a1ab9a0d77b625a56b52f90517e45ba70ec504ec85d3710f6c1fee24d792b8", "generic", "examples/knob-flat.arch"],
  // RM9.21 (was c523d09f)
  ["a3c0afeb9fba57e60811cc8c5cde4a74316b2121c07f8bb96f56b7fe93b22a32", "generic", "examples/laneway-house.arch"],
  // RM9.21 (was 7f671ad4)
  ["e7928da79d82939828c215a40bdd7a8d48fcca7c6b9924462dd701e46c73cc70", "generic", "examples/library.arch"],
  // RM9.21 (was 9c4a6d64)
  ["009e3fab8ab4c12791e467c1d18dbc4982e21e4daee0fb994bd0fc2c541b8e40", "generic", "examples/materials.arch"],
  // RM9.21 (was 1213255e)
  ["4892770f4e7a5b6726a4dbb349e6d98c2a074fc045012899985ea7fb69e60c37", "generic", "examples/museum-wing.arch"],
  // RM9.21 (was 58b3149e)
  ["642caabbe501a56a24bb8bf55296f76cbb070bf424dc0f24be614a87601949db", "generic", "examples/museum-wings.arch"],
  // RM9.21 (was 74039a4c)
  ["b1b5600c2ecf3ba56973c4754b59201b30718600f52f400ca8fb44dbbfc88026", "generic", "examples/museum.arch"],
  // RM9.21 (was 40d6ca43)
  ["0b1075c3f8986203766b6461bb7c831af4fe0b673bfb43a5cf2dc90cd159f045", "generic", "examples/one-room.arch"],
  // RM9.21 (was 8df92ca4)
  ["a28dd46b4fb9248fb46b2f422d9b13bd3586d59e59c090014ef45650d2b0b320", "generic", "examples/parametric.arch"],
  // RM9.21 (was d97f27e0)
  ["60bbb276b33d9fbeadd56137aa21a5344203c58d094d66e2dff3cba40c8b5007", "generic", "examples/practice-office.arch"],
  // RM9.21 (was d1802018)
  ["5d0d2f4f481c3102b00160b0611317d8ffa794830b81c80605d4ba34dc26dccb", "generic", "examples/relational.arch"],
  // RM9.21 (was 71d768f5)
  ["a9d1a9a078500f077e88fdadf30706d084e72d8165dfd98081e7814931564a41", "generic", "examples/remodel.arch"],
  // RM9.21 (was 34a0e504)
  ["26eecd45669b46aba5f97f657ceefeac67e4a504c29ed5d65bd8f5bb0f256f94", "generic", "examples/sheet-notes.arch"],
  // RM9.21 (was 72e115c8)
  ["683d0fbf731bdd48c3da742b448f831345bc17f67719d0ad650dbfd60eb7cdea", "generic", "examples/studio.arch"],
  // RM9.21 (was c38f8ffd)
  ["0675d773a887985cb8b22e4aab752fb16a6de56069869db8c7467a5a97a45547", "generic", "examples/terrace-row.arch"],
  // RM9.21 (was 03ec1281)
  ["23daa112337e66103ac4c2640d781a58cd8019ece09cdaa3ce4e61f4091c85d7", "generic", "examples/themed.arch"],
  // RM9.21 (was bdafc35d)
  ["59ea6daee6206cd24345d87fd5184886bb9bda8671d69102ae43ba1d23743475", "generic", "examples/tiny-house.arch"],
  // RM9.21 (was 5bf67724)
  ["03759ccb8113a03e5e4e23cb3fc5b5088febf45d2643cfd02b46dd4d89d8b4a4", "generic", "examples/townhouse.arch"],
  // RM9.21 (was 57d4252e)
  ["5fc728767eb1921a472e334d963b248fdeb98e70e9cf5fc6725eac27c9973eb0", "generic", "examples/transit-hall.arch"],
  // RM9.21 (was 3ebe7fa8)
  ["745783bf56f2f19723b6140c614ca2c1764283d6c0d81cca5aabb97735ddecd5", "generic", "examples/turning-stair.arch"],
  // RM9.21 (was d3820350)
  ["a30b392b404089fdb38a74e0d654a8e4ff3534dad75dcfd57f1c8fb8398b15f9", "generic", "examples/two-bed.arch"],
  // RM9.21 (was 0dbc6947)
  ["bcae4585523fa8fd27fe2b0a746ca015482a6c46e7ca29ce839be520d56eaa29", "generic", "examples/two-storey.arch"],
  // RM9.21 (was 31a8c7d9)
  [
    "1d5d87385c623435bdf7644b9266f07a3ad5ef563626499d2884efae29855d55",
    "generic",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.arch",
  ],
  // RM9.21 (was 31a8c7d9)
  [
    "1d5d87385c623435bdf7644b9266f07a3ad5ef563626499d2884efae29855d55",
    "generic",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.clean.arch",
  ],
  // RM9.21 (was 129ecb13)
  [
    "1f8a09d18f6e3511401e5a58f5492d0ef0a0a3102dfeaaa0a64d329d43234c6b",
    "generic",
    "test/defect-corpus/annotation-collisions/dim-text-lies.arch",
  ],
  // RM9.21 (was cead7564)
  [
    "c394e2673f1c3005d684576af4465a78bf99b972b9795ef40ad7409fa2d45637",
    "generic",
    "test/defect-corpus/annotation-collisions/dim-text-lies.clean.arch",
  ],
  // RM9.21 (was 8498d3cb)
  [
    "6a235bbe3cbd7ec249700d4188231892e6bbed1ce8075e6d1f5f7d0b829e11bd",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-bed.arch",
  ],
  // RM9.21 (was f402eb40)
  [
    "749243777364e3f5931f6d8afa56c5747e7b86ea3b5b1ed2745e84f37cbe26ae",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-bed.clean.arch",
  ],
  // RM9.21 (was cbdb5ff8)
  [
    "5544ef6af12b5cb89ab5af231f5de986983c6a2eaec12a20bb38fcdbf7fbd367",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-wc.arch",
  ],
  // RM9.21 (was 6f02eccd)
  [
    "252f21a3f5722d892d3171676d20dae2f02d2fae059cedc8afd39fbc7faa2334",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-wc.clean.arch",
  ],
  // RM9.21 (was a132874f)
  [
    "dd904e1204003a4af0e0d897998227a26163d9d5b8b49975ebc21dd54ab03c8e",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-label.arch",
  ],
  // RM9.21 (was d1e35574)
  [
    "d9ae1ab4bc338ec717e4970e82669c7b377cebf66d86279e67c6f42f3e2b85a7",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-label.clean.arch",
  ],
  // RM9.21 (was abbfe6f6)
  [
    "229139501913fe3ea782fe390a23c2502039567a3efe34cd6839d9d30d8d05a6",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-piece.arch",
  ],
  // RM9.21 (was bd3de665)
  [
    "4a60d55240727451c37220bacbf4f4c62d11a1e7a1412dca18a1df04aab248fd",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-piece.clean.arch",
  ],
  // RM9.21 (was 63049502)
  [
    "373515975ed2b2ccbf8e977e6e0422193ec51ba596f00813c49492349b828ccb",
    "generic",
    "test/defect-corpus/annotation-collisions/title-overflow.arch",
  ],
  // RM9.21 (was e65aa1cb)
  [
    "2e64aedb96d4ace0a378cc6eeecaa63fb9299479d6e6addec9459b3980d93003",
    "generic",
    "test/defect-corpus/annotation-collisions/title-overflow.clean.arch",
  ],
  // RM9.21 (was 675f6103)
  [
    "05bf34741bac5fa7d5fafd9a66982c0dbca7a4fc421a08ccb4f2cc5f25b577d5",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.arch",
  ],
  // RM9.21 (was 199cc1e6)
  [
    "aa6a157abdff4b1fff7d3ddd9fdf3c71cb515f9b7195706a41f3c07b11507373",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.clean.arch",
  ],
  // RM9.21 (was 3088a43e)
  [
    "cd60a31e27c65a0b5d3f66d9cf8bead204e3844d381524f56eccb20b6c8191df",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.arch",
  ],
  // RM9.21 (was 2c4668e9)
  [
    "e20ddb99531bde4e3b00024fcbf10097003603976cea4076346145c6300130c1",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.clean.arch",
  ],
  // RM9.21 (was 9f9328c9)
  [
    "5bfa63d34be2cbdf61ed23ef282714e01feb289134b4b5324ebe0cb4e30fc4f4",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.arch",
  ],
  // RM9.21 (was 510dc4e5)
  [
    "a955c1970dedcf749e6eff66a0ae714874d60e059ad42698ad20687d141b529d",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.clean.arch",
  ],
  // RM9.21 (was 7b383a2d)
  [
    "a9fa976564f11b1978f5eb06282284905364cf6b801d984af67b4ac7e303d10c",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.arch",
  ],
  // RM9.21 (was 9c61d555)
  [
    "2ab44247cd7b28838ecf4a99b001edec67c88b90e75ce3325108b0a301ca016f",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.clean.arch",
  ],
  // RM9.21 (was 6182139f)
  [
    "bfd2815ed76c49f6ffec8045ee3e7751e6e65fb4212aa3430df1677f94f507c5",
    "generic",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.arch",
  ],
  // RM9.21 (was 119fbfb3)
  [
    "72af395f9b010a0c8f77d50877204a1fdada0533fa1bc3b23a257e07dfb41b46",
    "generic",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.clean.arch",
  ],
  // RM9.21 (was 4e563646)
  [
    "ed74ce180e3034291724a3fe1a791261528bf8fe315f7e0ca58dfaf39fd136c5",
    "generic",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.arch",
  ],
  // RM9.21 (was eb973b3b)
  [
    "2c1a5a933b31eb29f87ac08adf7e59f2631b451699a2d31733bc15a7dcc609a1",
    "generic",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.clean.arch",
  ],
  // RM9.21 (was f9c8580f)
  [
    "f6ac5b937f27cb0aa658eb5d99c9788bec0b280b3f2323523e527004ab57d24d",
    "generic",
    "test/defect-corpus/circulation-privacy/door-onto-roof.arch",
  ],
  // RM9.21 (was a11eac23)
  [
    "fbd5b0d205dfdf82aac967c9226ec360f224cc8d4ea9bd761a0e880aa6c31718",
    "generic",
    "test/defect-corpus/circulation-privacy/door-onto-roof.clean.arch",
  ],
  // RM9.21 (was 28ef546f)
  [
    "cf456a9ac02df7150acecaa4fe878602a30dad6811dacf5f5490a676bc3a05f6",
    "generic",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.arch",
  ],
  // RM9.21 (was ff39ba86)
  [
    "e58620ebc1e1b10e873e475517cc1a1260ad6fa5af07e05a836ad7bea911b705",
    "generic",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.clean.arch",
  ],
  // RM9.21 (was 25002080)
  [
    "e99d93302969fe5b2eb3f375968fa471bcf4889ebcade41f9988b2e1d85a24ba",
    "generic",
    "test/defect-corpus/circulation-privacy/fire-door-inward.arch",
  ],
  // RM9.21 (was 25002080)
  [
    "e99d93302969fe5b2eb3f375968fa471bcf4889ebcade41f9988b2e1d85a24ba",
    "generic",
    "test/defect-corpus/circulation-privacy/fire-door-inward.clean.arch",
  ],
  // RM9.21 (was 04fbafd9)
  [
    "48c874d2a27db2d9e65fd9e25a85df14a95f425d6c1659e45fc49c72e33cf65b",
    "generic",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.arch",
  ],
  // RM9.21 (was 624a1477)
  [
    "9fe5979ed145efcddce1b427094f35ae9ac89f3c7247792d774a1a2e229df6d3",
    "generic",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.clean.arch",
  ],
  // RM9.21 (was 9a8916bb)
  [
    "08b33889563b341145c1b376f6e94b71d03c357421c7ce18da1b5a887f2a2a0a",
    "generic",
    "test/defect-corpus/circulation-privacy/two-bed-chain.arch",
  ],
  // RM9.21 (was 866bad3a)
  [
    "f1eba23155af9804dab3a1a16490111d7203df5b1092658e4edb058d5d11befe",
    "generic",
    "test/defect-corpus/circulation-privacy/two-bed-chain.clean.arch",
  ],
  // RM9.21 (was 3d411e2e)
  [
    "27a574e02b7f730520f82a632f90c8cf0db590346d61e950cbdf11c42e11e906",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-dining.arch",
  ],
  // RM9.21 (was 981e0590)
  [
    "6ea28d5c94da9306f8317e1508a6ebe034673a8c803a5ce18a55dcdec771f3fc",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-dining.clean.arch",
  ],
  // RM9.21 (was fd6ef320)
  [
    "e1521605c5000af64cf2ce222813fbfc15621329ae049be3367d84e59d5cd6f6",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-servery.arch",
  ],
  // RM9.21 (was 68473bc2)
  [
    "8ebf70920711c56cd7680d146b39de5bd880a3ff97894138f2c573ce031217d4",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-servery.clean.arch",
  ],
  // RM9.21 (was 981be657)
  [
    "d0ef32cc4312bdc2beb47405586d080fc0852315bb84a82007f6e32eaef38ce0",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.arch",
  ],
  // RM9.21 (was f4ac6063)
  [
    "aaa14afb2d18285e2553c4677e5649f2c5b49a77ca2f99e9ba3a747dee5ef8a9",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.clean.arch",
  ],
  // RM9.21 (was 71213904)
  [
    "de730c85957bc5cd2d4f0cdf005b451f15f00828fa89d8b4e9e4898ab6023909",
    "generic",
    "test/defect-corpus/clearances/accessible-wc-pan-far.arch",
  ],
  // RM9.21 (was 7d7b5e73)
  [
    "b7ab3fa6a7800ffcd957a1060a8b26fea8b26e0bc62e7c0099f622938ee3e624",
    "generic",
    "test/defect-corpus/clearances/accessible-wc-pan-far.clean.arch",
  ],
  // RM9.21 (was 66100a9d)
  [
    "4c4e72d6cebb43f9419fd4cafeb96cc3ffda1bfa0e8fd6b4bedaa3dadc10b592",
    "generic",
    "test/defect-corpus/clearances/bed-before-door-face.arch",
  ],
  // RM9.21 (was 713b26c8)
  [
    "56df8fb8b8a1a3d17bad338346e753f15260f403501c6002f7ad8c2723cc40e5",
    "generic",
    "test/defect-corpus/clearances/bed-before-door-face.clean.arch",
  ],
  // RM9.21 (was 4b2cf511)
  [
    "d6ee75c485d07fd4e2866a16e1a072b596164a9bcab2fcb32021e29ec36acd55",
    "generic",
    "test/defect-corpus/clearances/bed-blocks-alcove.arch",
  ],
  // RM9.21 (was d5b29a21)
  [
    "223266070087d3fdc4544f91fc6a21ecee5ba33faa97529f18d9ff1c3204d1a8",
    "generic",
    "test/defect-corpus/clearances/bed-blocks-alcove.clean.arch",
  ],
  // RM9.21 (was 00775ce7)
  [
    "0fe7f9f9bd25917dfe2cde65335e3cc7d029f7ab9c4c493430be52b16255ee84",
    "generic",
    "test/defect-corpus/clearances/bed-undersized.arch",
  ],
  // RM9.21 (was f3a2277d)
  [
    "dddb4463ef48a5259716e570aecbb39da33878d74064ccc862c1a3fcc9df852f",
    "generic",
    "test/defect-corpus/clearances/bed-undersized.clean.arch",
  ],
  // RM9.21 (was 0ccde192)
  [
    "9e09880ec7ea9ff7d28ad9633586731a03eb047bd932055a6588f5f3e45a8f8d",
    "generic",
    "test/defect-corpus/clearances/bench-across-opening.arch",
  ],
  // RM9.21 (was e45581ab)
  [
    "ffd4c09e00056fcbbe06846141acbe27563f80c102021f3d81f48965dcc84f14",
    "generic",
    "test/defect-corpus/clearances/bench-across-opening.clean.arch",
  ],
  // RM9.21 (was e45581ab)
  [
    "ffd4c09e00056fcbbe06846141acbe27563f80c102021f3d81f48965dcc84f14",
    "generic",
    "test/defect-corpus/clearances/bench-diagonal-pinch.arch",
  ],
  // RM9.21 (was e45581ab)
  [
    "ffd4c09e00056fcbbe06846141acbe27563f80c102021f3d81f48965dcc84f14",
    "generic",
    "test/defect-corpus/clearances/bench-diagonal-pinch.clean.arch",
  ],
  // RM9.21 (was cc9ffc83)
  [
    "acd37694c7ee648ee3481759d15bc9196002ecde7ab779f61d9095d550252ef0",
    "generic",
    "test/defect-corpus/clearances/desk-in-opening.arch",
  ],
  // RM9.21 (was 54d7eff4)
  [
    "8b553c872523099601ec9879d907adf51b67bd80f65ee06ac823f24505a38128",
    "generic",
    "test/defect-corpus/clearances/desk-in-opening.clean.arch",
  ],
  // RM9.21 (was 2321f8d4)
  [
    "6189e259a1c1ca4e5b7414d6d5f6f5da14f2eefc29ebd092e26e6dd96c2212ad",
    "generic",
    "test/defect-corpus/clearances/exit-approach-blocked.arch",
  ],
  // RM9.21 (was 73c34892)
  [
    "b8aea26aebf85436df2143654daa51fc0887e5ebc9405b784c27d3ca9d31c266",
    "generic",
    "test/defect-corpus/clearances/exit-approach-blocked.clean.arch",
  ],
  // RM9.21 (was 2600a7cb)
  [
    "7fe32713d23775c8f7b2a3c00161d6471c1583c7876b058e250f2aa59951ad73",
    "generic",
    "test/defect-corpus/clearances/fridge-in-swing.arch",
  ],
  // RM9.21 (was 483e1d58)
  [
    "d0317bed979a54cd0f0c6e76d122c7cc26bd2e6610c8fcf806ec49dd531f72dd",
    "generic",
    "test/defect-corpus/clearances/fridge-in-swing.clean.arch",
  ],
  // RM9.21 (was ad1ca623)
  [
    "4b2edbac5ab8f54a73e9787d331fed91ec3f0b295ee37f6aa4be123969975a80",
    "generic",
    "test/defect-corpus/clearances/fridge-over-window-end.arch",
  ],
  // RM9.21 (was 32de0de5)
  [
    "5232fb33811cf6f3288598d03e433fb56706f103a9d42a4ea765c5a1d413b06c",
    "generic",
    "test/defect-corpus/clearances/fridge-over-window-end.clean.arch",
  ],
  // RM9.21 (was 0fbc4ff1)
  [
    "1fe4a36b8e6f352a750637e80b267ce57ee5413a7d10e1178315e3152491fed4",
    "generic",
    "test/defect-corpus/clearances/fridge-over-window.arch",
  ],
  // RM9.21 (was ce9d8899)
  [
    "12c5f18165216232a4b7feb1873341bbe4ffeb0eb74f9d86fbb2484b4e0d2cff",
    "generic",
    "test/defect-corpus/clearances/fridge-over-window.clean.arch",
  ],
  // RM9.21 (was 88d8d146)
  [
    "b4ad4f67e6b4cf192bd3b61ba136c41d58ce0c37cf55dae0db6fc5210a19378e",
    "generic",
    "test/defect-corpus/clearances/garage-door-undersized.arch",
  ],
  // RM9.21 (was b40d734b)
  [
    "6f3d16984da5972fc0f7d6785efbba5190184acfa42879fcfe2b2fc2a8ddb415",
    "generic",
    "test/defect-corpus/clearances/garage-door-undersized.clean.arch",
  ],
  // RM9.21 (was 877eed34)
  [
    "4736a3dd708e714ed83fa116079cde5c3a074a2bb4a0acd05b2f62223ccb0a65",
    "generic",
    "test/defect-corpus/clearances/garage-too-shallow.arch",
  ],
  // RM9.21 (was b40d734b)
  [
    "6f3d16984da5972fc0f7d6785efbba5190184acfa42879fcfe2b2fc2a8ddb415",
    "generic",
    "test/defect-corpus/clearances/garage-too-shallow.clean.arch",
  ],
  // RM9.21 (was 6570f670)
  [
    "211452c1758738bcdb7deb87e8af4d72904f944d013bdd6a2def070d45392b7c",
    "generic",
    "test/defect-corpus/clearances/hob-against-fridge.arch",
  ],
  // RM9.21 (was 9b73842f)
  [
    "71a4fcec673c729c38640f02efc1f86cd5209e5051bf0478b499519c3a27e4a4",
    "generic",
    "test/defect-corpus/clearances/hob-against-fridge.clean.arch",
  ],
  // RM9.21 (was beedc9e0)
  [
    "148b42a125884c4273b6a736cc8cf91f0c018be2ddf4ff904e38564c6e37b2bc",
    "generic",
    "test/defect-corpus/clearances/hob-under-window.arch",
  ],
  // RM9.21 (was 147ee092)
  [
    "8ab990b54328671938343524145f10ce30a2f234cfa9d3757deff40649a28232",
    "generic",
    "test/defect-corpus/clearances/hob-under-window.clean.arch",
  ],
  // RM9.21 (was 6273d33e)
  [
    "886c532fb8c3ba2b3bda0f6faabfe568e3f6ad5709205cd3a523342eb843b026",
    "generic",
    "test/defect-corpus/clearances/leaf-across-doorway.arch",
  ],
  // RM9.21 (was 965a0031)
  [
    "a6b9bd2e6b3ec14a2353ccea91e56069b5386aad7efb0625bef79bf3f1657296",
    "generic",
    "test/defect-corpus/clearances/leaf-across-doorway.clean.arch",
  ],
  // RM9.21 (was 287f71ec)
  [
    "e9e081b6b658f6df347d4b977cddd12d71bb829bed61157b4a416d68c801a5c1",
    "generic",
    "test/defect-corpus/clearances/masked-route-balcony-door.arch",
  ],
  // RM9.21 (was 6352105a)
  [
    "9fae7570429ce28933ec56d54c21dd73a48e9f07df945445d6b892a3a0f91e23",
    "generic",
    "test/defect-corpus/clearances/masked-route-balcony-door.clean.arch",
  ],
  // RM9.21 (was 7569383b)
  [
    "581247248df1e5bf550ef1e713be6ddd815533c19f19585ce1ef60f28444f3a2",
    "generic",
    "test/defect-corpus/clearances/masked-route-patio-door.arch",
  ],
  // RM9.21 (was 385c8c98)
  [
    "04c7ab08531bb0075af75fb5685474fc0d208c80abb7cd9ebf4b0ac84bd0595a",
    "generic",
    "test/defect-corpus/clearances/masked-route-patio-door.clean.arch",
  ],
  // RM9.21 (was 264f2db3)
  [
    "a15896767396a6d27d23d93f0f27baef91e5bb93cb2323a77a3ed6108a06d93a",
    "generic",
    "test/defect-corpus/clearances/seat-faces-wall.arch",
  ],
  // RM9.21 (was 846e3836)
  [
    "7c60b3f4f49e2a69fa62fd682d988451a3bbb1792a96c9eb10fe542f753b00e0",
    "generic",
    "test/defect-corpus/clearances/seat-faces-wall.clean.arch",
  ],
  // RM9.21 (was a6de25b3)
  [
    "7f6a67ee12accb763a103aeacdfa52d6ef8912c910f56c87df74bee3c3da8149",
    "generic",
    "test/defect-corpus/clearances/seat-facing-away.arch",
  ],
  // RM9.21 (was f34aacb7)
  [
    "61044733631642c343a130a368f5b6907d17e43dadc52ccb5b9e9e5ca30cf71f",
    "generic",
    "test/defect-corpus/clearances/seat-facing-away.clean.arch",
  ],
  // RM9.21 (was 9acb1892)
  [
    "356767b9a2189bceace96cddb3c387bbe06bb8d23d879997021f7bdebcff8d65",
    "generic",
    "test/defect-corpus/clearances/single-leaf-2400.arch",
  ],
  // RM9.21 (was b40d734b)
  [
    "6f3d16984da5972fc0f7d6785efbba5190184acfa42879fcfe2b2fc2a8ddb415",
    "generic",
    "test/defect-corpus/clearances/single-leaf-2400.clean.arch",
  ],
  // RM9.21 (was f164d438)
  [
    "994101221653d4fdb4d3c04b8fc7d4733b14c53e6fb0fa869e4b38fc669c5e33",
    "generic",
    "test/defect-corpus/clearances/sofa-l-transposed.arch",
  ],
  // RM9.21 (was 6e17a0d3)
  [
    "726535d5561386c2ee531e9ce325ef6a6f222fe221a51f92662b03fb5858f009",
    "generic",
    "test/defect-corpus/clearances/sofa-l-transposed.clean.arch",
  ],
  // RM9.21 (was fa272c30)
  [
    "65f3b512d1e62d963f5f671dfdd6ea918067435a05ec4edcd0bd5a71bdfe6fe7",
    "generic",
    "test/defect-corpus/clearances/sofa-transposed.arch",
  ],
  // RM9.21 (was fa272c30)
  [
    "65f3b512d1e62d963f5f671dfdd6ea918067435a05ec4edcd0bd5a71bdfe6fe7",
    "generic",
    "test/defect-corpus/clearances/sofa-transposed.clean.arch",
  ],
  // RM9.21 (was 17f65dcb)
  [
    "36e4e9151516ac74d42f7a342bb638fe7d5eba141e885b1cce46acf4db037d80",
    "generic",
    "test/defect-corpus/clearances/wardrobe-faces-bed.arch",
  ],
  // RM9.21 (was 17f65dcb)
  [
    "36e4e9151516ac74d42f7a342bb638fe7d5eba141e885b1cce46acf4db037d80",
    "generic",
    "test/defect-corpus/clearances/wardrobe-faces-bed.clean.arch",
  ],
  // RM9.21 (was a18a6d60)
  [
    "b432b362062e6321bf112ed72528e45f8ace8e7b1784c4dc08289558faf5c9e7",
    "generic",
    "test/defect-corpus/clearances/wardrobe-front-550.arch",
  ],
  // RM9.21 (was a18a6d60)
  [
    "b432b362062e6321bf112ed72528e45f8ace8e7b1784c4dc08289558faf5c9e7",
    "generic",
    "test/defect-corpus/clearances/wardrobe-front-550.clean.arch",
  ],
  // RM9.21 (was cb3c8c95)
  [
    "3e8cc13a508d3fdd4d2b2ec116b17816f2e812acb30357bf7317ddabd8354e44",
    "generic",
    "test/defect-corpus/clearances/wc-centre-to-basin.arch",
  ],
  // RM9.21 (was cb22bbc9)
  [
    "96dd60ba53e823c2e542340148819685da63ca600ccbba7d26c29bf0464b9a4b",
    "generic",
    "test/defect-corpus/clearances/wc-centre-to-basin.clean.arch",
  ],
  // RM9.21 (was 8210e5ba)
  [
    "6a03e88018a42826bd4d2facf9b3b012275407b899f8a4c373286ee0129a5a0e",
    "generic",
    "test/defect-corpus/clearances/wc-side-clearance.arch",
  ],
  // RM9.21 (was cf89ed83)
  [
    "7c6988bcdac688b4f3f02fb64842f7585a30f26c9b8bebf9165f7a2c5148f110",
    "generic",
    "test/defect-corpus/clearances/wc-side-clearance.clean.arch",
  ],
  // RM9.21 (was 213cca27)
  [
    "3c3ffd6fbd4f58414098805085ddba6d794eacc5cc1dd6f38a048d534d0c8328",
    "generic",
    "test/defect-corpus/daylight/accessible-living-no-window.arch",
  ],
  // RM9.21 (was 7e9086c0)
  [
    "55b58dfbe4c36dd2042ec6a3cc71127ca939822514410e6a5759cd92a7dcaeab",
    "generic",
    "test/defect-corpus/daylight/accessible-living-no-window.clean.arch",
  ],
  // RM9.21 (was 7466f4ed)
  [
    "66a22d08ab28ba615fec98e906df096e90512a0326333b34cb071fc25445da30",
    "generic",
    "test/defect-corpus/daylight/bedroom-no-window.arch",
  ],
  // RM9.21 (was 8cf3b6a3)
  [
    "a1acdccdad7572f2422e59a88d7698382e5a62935995d12bd5d5a11949a84148",
    "generic",
    "test/defect-corpus/daylight/bedroom-no-window.clean.arch",
  ],
  // RM9.21 (was 3ee65565)
  [
    "20edd60edb4eccafb58740c91e25708a3f37ab3a16028ec5aebe7490ad4b4c6a",
    "generic",
    "test/defect-corpus/daylight/living-bay-no-window.arch",
  ],
  // RM9.21 (was 9ba5c321)
  [
    "5288f352f3779f86530f8013f54d3a130b571b8d69a96e09243e1b4f54cb38ea",
    "generic",
    "test/defect-corpus/daylight/living-bay-no-window.clean.arch",
  ],
  // RM9.21 (was 127537d7)
  [
    "8df4402a70c81e54f50c1b2e11b0784562e316dbd39a190311f2da6f8d7c2b35",
    "generic",
    "test/defect-corpus/daylight/living-label-no-window.arch",
  ],
  // RM9.21 (was 57eb76f5)
  [
    "41f3dc90e4d30700e5fd320970968333e6a5d0601cbe1c879f4619dd9f7a2422",
    "generic",
    "test/defect-corpus/daylight/living-label-no-window.clean.arch",
  ],
  // RM9.21 (was ef64f589)
  [
    "d6fb267e0381148675f45dfa9b6c4f15374287afc6072deed5ec6ab2657d17a8",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.arch",
  ],
  // RM9.21 (was f9ca45b5)
  [
    "eda78baf41f4a9e5390820453287a5af42dd5ff15bd87c7e7eca548075405b95",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.clean.arch",
  ],
  // RM9.21 (was 34c69121)
  [
    "5b06dee7f5c6676ac8191ce0995a72ac77193fae6191975772a1d3bf48c0f044",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.arch",
  ],
  // RM9.21 (was f263927e)
  [
    "d31e415587c7b0a553e5659490a4df0f0b7d017b1a273efdf0797fe73f767820",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.clean.arch",
  ],
  // RM9.21 (was 1824bc28)
  [
    "01eea7095add529f4320eda97d709fe11e62d4a574755a1d4e043e7b896985bf",
    "generic",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.arch",
  ],
  // RM9.21 (was 5b46fb2b)
  [
    "bd222a941b58c1417bb3c9d0a8ca44e058fc540f703f03c3f69496c067f63773",
    "generic",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.clean.arch",
  ],
  // RM9.21 (was 8f324d31)
  [
    "7fe73ea4f4de7d6f4e622c4f9270a2df386aa5e5a4fb22a9d59375edf35de5df",
    "generic",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.arch",
  ],
  // RM9.21 (was 34e8a8b8)
  [
    "9bb123cf1665f16a983a2ab3ad153cd08eea3f93b8fe903db4e7f7e4cc583f52",
    "generic",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.clean.arch",
  ],
  // RM9.21 (was 59fbff05)
  [
    "20d9df81cbda55547bcb421eb145be6c16b600553fba14240eb10b224d92b236",
    "generic",
    "test/defect-corpus/missing-defining-contents/dining-no-table.arch",
  ],
  // RM9.21 (was 6a8ff9a8)
  [
    "ffecada9788f934e28d5d51fcadd6cd84443485099ed9caf258ff19bd9731bf7",
    "generic",
    "test/defect-corpus/missing-defining-contents/dining-no-table.clean.arch",
  ],
  // RM9.21 (was 734acc7b)
  [
    "3f572c352e47ec312e057d33219fb7b7eb74988d67d12eefaa3308f4d5f0f75e",
    "generic",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.arch",
  ],
  // RM9.21 (was 338dbfee)
  [
    "50f755ee3fb5abe08464a2ccf3cf23cfad47938be2dcc4c3f52bc1ef65d4ee63",
    "generic",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.clean.arch",
  ],
  // RM9.21 (was bdafc60c)
  [
    "4ee49a561758829974c72151151da98631fc4c9261ff55f1ee14968c5d13110d",
    "generic",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.arch",
  ],
  // RM9.21 (was bf1993e2)
  [
    "5157f278452b2802cc60b2fe9d858b0ee71df673aaa78e09145bc9af6fbcbffd",
    "generic",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.clean.arch",
  ],
  // RM9.21 (was 1b393dac)
  [
    "7ece2656163bece39f7aadb82bcfc7f9849280241963ce73f65765f46223c2af",
    "generic",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.arch",
  ],
  // RM9.21 (was c5b86d0f)
  [
    "caf172fb7c3594a76dcc3890425f37874b43beaf791bd9b66f674736129dd5ee",
    "generic",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.clean.arch",
  ],
  // RM9.21 (was a5e12fa1)
  [
    "2b2a547769b51f2df8b179353ce29bfd6df7aa0e49456973330f88447bc0136e",
    "generic",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.arch",
  ],
  // RM9.21 (was e14edb23)
  [
    "a1477b16f047c52a869d177d9cba31bc001919829baef13ae5a7da94993d9a8e",
    "generic",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.clean.arch",
  ],
  // RM9.21 (was 31a8c7d9)
  [
    "1d5d87385c623435bdf7644b9266f07a3ad5ef563626499d2884efae29855d55",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.arch",
  ],
  // RM9.21 (was 85a668a3)
  [
    "130f60264b95f9cce3ffb9a5d075c01f0f26eee013bb81e43d507fc54d856277",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.clean.arch",
  ],
  // RM9.21 (was 42676cc5)
  [
    "420267b5958abb3b24069422cb9c42de19f362611bd01ce98b82d54d76a3e8cd",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.arch",
  ],
  // RM9.21 (was c468863a)
  [
    "125861c96d54d388171c63001dbc42b5685c58b075c828fd7c88c1b22f882e80",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.clean.arch",
  ],
  // RM9.21 (was 9deb641d)
  [
    "7b52e1eb9ce57adc7c7c818e63da549ca97c8931fb12127d8a0bf1d7abc4ecd7",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.arch",
  ],
  // RM9.21 (was b77b5045)
  [
    "f49193cd8f3ecf2dcb2c91ffd7592ebee307bb121d1ee42ea626456d85684dd1",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.clean.arch",
  ],
  // RM9.21 (was 39b7e463)
  [
    "d4a8c8af60154a05e048c9d91532733a1e238d8c029d51c03b27edb383747295",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.arch",
  ],
  // RM9.21 (was 78803846)
  [
    "0279a6fe424204ae433e18a22dc4ece4be8ce300f5239dcf530525cd983c0577",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.clean.arch",
  ],
  // RM9.21 (was 6fbdcef6)
  [
    "c92e9287b0a7febaed70bff7a37e4ecb81f0d8693603057a4b2a7808b56d4398",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.arch",
  ],
  // RM9.21 (was d596aa76)
  [
    "f9fa14df66bd8fa23e6c8c057af7e7ce6160bc11e9a5e88c0e412943a99e16bd",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.clean.arch",
  ],
  // RM9.21 (was cfa3ced0)
  [
    "7ea29b3a72eeb9e01f9da0e1fcf8da3ec9ef16b9d5af8312145e0f55dd810713",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.arch",
  ],
  // RM9.21 (was 3f09b784)
  [
    "cc92ffeb5e393be2e3c4015e54bd8dc7f5c1d47a7bb5c5da47e05d204b935050",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.clean.arch",
  ],
  // RM9.21 (was 344d20b5)
  [
    "678b4ae15018013abdda08d70ad38471ea5d69681fa73a77478ef02b6b975f1b",
    "generic",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.arch",
  ],
  // RM9.21 (was 2c8dbc7b)
  [
    "f84bd0e2293ede925971b89a6eb1a600fff536497decb692e3d05bf5b9d08516",
    "generic",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.clean.arch",
  ],
  // RM9.21 (was 43821453)
  [
    "70fa88f86dbe015a107f59f0ea99b8488931dd9d066508a314c678dfbc737070",
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.arch",
  ],
  // RM9.21 (was 66b64b5e)
  [
    "e042cbf1385af5ad877680e54d989b4c541cc3124cd9260ef80bc4796a4c35e5",
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.clean.arch",
  ],
  // RM9.21 (was b9bbca24)
  [
    "e9f8e9c84de68d61fab62ddf97c54cf2b6b597deb46ccdacc8f9cfb5cf9b0c22",
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.arch",
  ],
  // RM9.21 (was b5e8855c)
  [
    "2072e0c6fae3dc934a776e27c870390a7b6675c7b4d506db9a756d776c48bc71",
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.clean.arch",
  ],
  // RM9.21 (was d47b8034)
  [
    "1842073f275ab6d1ef143fb098ddfbde6fc4581385c97e028b93f2a2876b23c6",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.arch",
  ],
  // RM9.21 (was e7e5e98f)
  [
    "eb0ce7b3fccaa8ae54f97c0cea304096a626d06e48f1fdb4c5386cc7de2c425a",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.clean.arch",
  ],
  // RM9.21 (was 368d0ef8)
  [
    "6f2a886838e51e87121bbc41898b31f281a0fab93bb6b1d5bd9a9a7c631d13d0",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.arch",
  ],
  // RM9.21 (was 6280dcf4)
  [
    "94b30265b075015bf539e8e35c583565fffe40ff1124cc932ec55257df03375f",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was 58c07ae2)
  [
    "a990b3cc71fb550fcfd84612e27f35a10bd9f2999e73a32e5579bbb1ed64e92f",
    "generic",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.arch",
  ],
  // RM9.21 (was 920ea0f6)
  [
    "22648904d1c55c741c427cebe9f874509cd0dcd6e5f70a1c9df1b156d1be8a80",
    "generic",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was aa32368c)
  [
    "75af9f1ca660c951ecc8b1690c248a7ceb8e50043ba1b598b8569264bac170b9",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.arch",
  ],
  // RM9.21 (was 84df7a61)
  [
    "114aec6f1d334273f0097d476fa6f9a45cecd0b0918441a76b7c994a11cbf9ca",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.clean.arch",
  ],
  // RM9.21 (was 047cab51)
  [
    "67400de2ee0c42d0e8ea2b8013edbc3cbbacb5a7018caccaf57afaab5668279a",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.arch",
  ],
  // RM9.21 (was 2ace1265)
  [
    "94b2cec9db8b4f769638ecab4fa792d0b51459b2ac9165de3e992a97f5b9ebb7",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.clean.arch",
  ],
  // RM9.21 (was 4bd59a97)
  [
    "0a5e8e816a73d6f6f8effa73d2504e2bf96f20610ae9d76834f97a193a7fb1a7",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.arch",
  ],
  // RM9.21 (was e42815f8)
  [
    "1b1d6e0ff6604d3c124768b82bba1980751c20205d64b215d11701ada7d373be",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.clean.arch",
  ],
  // RM9.21 (was 0de991b3)
  [
    "3797c5b45882197f8b0d0677a85f3a6966cbaedf6fe7d70d9ca28df906db36b5",
    "generic",
    "test/defect-corpus/space-not-enclosed/bath-open-side.arch",
  ],
  // RM9.21 (was b65011c1)
  [
    "63def59442993fda2c29e33a0e2e5f873303ee7cb06ebf930e80b6f06f88c7be",
    "generic",
    "test/defect-corpus/space-not-enclosed/bath-open-side.clean.arch",
  ],
  // RM9.21 (was e0a33359)
  [
    "1fd055e95b33f000613d5eb22e0b579881d86b8d59f206f40027fceda9fb7409",
    "generic",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.arch",
  ],
  // RM9.21 (was e1fab8c1)
  [
    "4d7d532060b37d22e7d9761bbc06b0cc4c32b97d13d5572985e54a363d6c759f",
    "generic",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.clean.arch",
  ],
  // RM9.21 (was 1b49a8ad)
  [
    "6608ff37eab97eae9281f17210eac03df796ad6a450eecb8562af1bdcbc06f77",
    "generic",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.arch",
  ],
  // RM9.21 (was 5599fbc8)
  [
    "be37d79c2df46c55e10b26a884483ffbee805b79db5d5f85e3d211c7c3fafa72",
    "generic",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.clean.arch",
  ],
  // RM9.21 (was 54d3a530)
  [
    "b6ad827984222829dd1efb240aa2fd9970c520808aa300f4b332d4def357681f",
    "generic",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.arch",
  ],
  // RM9.21 (was 6446574a)
  [
    "3c702cc7dde5a1e759ecc250143742fe6cfb96ccebf28dd851be826986e8ce34",
    "generic",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.clean.arch",
  ],
  // RM9.21 (was 9fba4e08)
  [
    "c1038214df1221b93f131c96e6f888db91c2ea9143866d824eb90badcbb7c435",
    "generic",
    "test/defect-corpus/space-not-enclosed/room-past-shell.arch",
  ],
  // RM9.21 (was 5599fbc8)
  [
    "be37d79c2df46c55e10b26a884483ffbee805b79db5d5f85e3d211c7c3fafa72",
    "generic",
    "test/defect-corpus/space-not-enclosed/room-past-shell.clean.arch",
  ],
  // RM9.21 (was 73b0548f)
  [
    "40edd16a348afda1d2c6776beb29c91826eab62a37fa1363d919351b2a553d57",
    "generic",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.arch",
  ],
  // RM9.21 (was 9db07da3)
  [
    "7976611f0ca05100b368e072ba539fcb1d5a1717a24deb143a9d4f7295a19bbf",
    "generic",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.clean.arch",
  ],
  // RM9.21 (was 9cd1a55c)
  [
    "74fb13ecb2ad8db57e225a11d18396b85e2644979072d53dc8c8947b429ec7ba",
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.arch",
  ],
  // RM9.21 (was 75122d90)
  [
    "0b2b76a91202a05a167f8d9b0e7725bf4055f7f23733b5d377479c3820ab7032",
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.clean.arch",
  ],
  // RM9.21 (was ffb6de62)
  [
    "0de3544748279a74be07b5f36c8e3b49cf290fd74af039beca8dc37d8e3e5f07",
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short.arch",
  ],
  // RM9.21 (was 5599fbc8)
  [
    "be37d79c2df46c55e10b26a884483ffbee805b79db5d5f85e3d211c7c3fafa72",
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short.clean.arch",
  ],
  // RM9.21 (was cde57022)
  [
    "3beaa8cad661f8be06d35d03dd6ca94c38df70c2d4c637163c6e250f915a2e61",
    "generic",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.arch",
  ],
  // RM9.21 (was 0aa06415)
  [
    "0464d7c8773052b9b8dcdc4c34520253b73b3a5f561301c92944abb2e6e5e15e",
    "generic",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.clean.arch",
  ],
  // RM9.21 (was fb9d9fd7)
  [
    "8865515142fbc103d4f4f77eaba2a6aa753ffe9512e92333874fbe10772f1b02",
    "generic",
    "test/defect-corpus/stair-safety/door-onto-flank.arch",
  ],
  // RM9.21 (was 0829dfe6)
  [
    "c49fb24e6aaf7d9f2b47559542d23b5e82e3793a04c90a8548a8b0e85d0006c7",
    "generic",
    "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  ],
  // RM9.21 (was d6e32d3a)
  [
    "931c29814ebcf724ed2761e552c62542ad866e3529f6e74fed4d5662bb282e32",
    "generic",
    "test/defect-corpus/stair-safety/foot-against-partition.arch",
  ],
  // RM9.21 (was 1d723607)
  [
    "6184de18b38abd960da9b7699196d3028c4c4b78437b42cb57497676311a8ee1",
    "generic",
    "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  ],
  // RM9.21 (was 5c53f1b2)
  [
    "449501fed3ec774724a6c8ee8cd0a212add6cda13367fb71d7b7b3e06fbed825",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  ],
  // RM9.21 (was 953654d3)
  [
    "b69a0f103f67ba4bf2aa1d011bb1ccb0df13d6d6a6d7bb8c862c6a8c005e0625",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-flight.clean.arch",
  ],
  // RM9.21 (was 976fa98b)
  [
    "59963b385af102b29d79d0e6de35734baa2e7baaa5f9cc95c207902d628575c7",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-landing.arch",
  ],
  // RM9.21 (was b40d734b)
  [
    "6f3d16984da5972fc0f7d6785efbba5190184acfa42879fcfe2b2fc2a8ddb415",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-landing.clean.arch",
  ],
  // RM9.21 (was 3293bac9)
  [
    "b47f5d49243a963e003c3efcb64b3ef9e7d9b6e245c9c0c031247e4decad1084",
    "generic",
    "test/defect-corpus/stair-safety/head-against-wall.arch",
  ],
  // RM9.21 (was faa418f7)
  [
    "0fbeb0148493bae9a11bb46d82103ff4cdcd25e1073fdc99f821ec5c8f6fbced",
    "generic",
    "test/defect-corpus/stair-safety/head-against-wall.clean.arch",
  ],
  // RM9.21 (was af2717f3)
  [
    "b6142f1a3c2457158989f04c8600b28a532b2cdd4d4854218eb22c0c17f01b34",
    "generic",
    "test/defect-corpus/stair-safety/no-void-at-head.arch",
  ],
  // RM9.21 (was d74dfc8f)
  [
    "ff2c1e990f335e342d931d51ec48da48565b4128515fadbf91d85312922c3aaf",
    "generic",
    "test/defect-corpus/stair-safety/no-void-at-head.clean.arch",
  ],
  // RM9.21 (was 8f181586)
  [
    "e86619967a2a6d64b570b4f5f76b85b02841fcaa85ba3863e0c7fe8ffbb6a8ea",
    "generic",
    "test/defect-corpus/stair-safety/riser-too-high.arch",
  ],
  // RM9.21 (was 776b1862)
  [
    "203ee32a9ce7513d5a6abd0c2941029a872e8eb2954572d1f4eac1d191c0cf52",
    "generic",
    "test/defect-corpus/stair-safety/riser-too-high.clean.arch",
  ],
  // RM9.21 (was 3af72f3e)
  [
    "f2c026018faced390af52e01ec528432d80beaa50425f9f200c74b6cc62dfc80",
    "generic",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch",
  ],
  // RM9.21 (was faa418f7)
  [
    "0fbeb0148493bae9a11bb46d82103ff4cdcd25e1073fdc99f821ec5c8f6fbced",
    "generic",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch",
  ],
  // RM9.21 (was 36253ee0)
  [
    "5236ac776c0126a12d15364cb7bd3cec7f904c2663865e5fd5ba59763d70fd67",
    "generic",
    "test/defect-corpus/stair-safety/stair-too-steep.arch",
  ],
  // RM9.21 (was 776b1862)
  [
    "203ee32a9ce7513d5a6abd0c2941029a872e8eb2954572d1f4eac1d191c0cf52",
    "generic",
    "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  ],
  // RM9.21 (was cbef4102)
  [
    "e791ae7c26c7df7ddd89683cff5cd01d959f86387130656a956c66a40d33b52c",
    "generic",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  ],
  // RM9.21 (was 9f25e363)
  [
    "43ce2ee102dfe9010c64b69812c6c19be70ea1826875a199b0b1b5349ea26cbe",
    "generic",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  ],
  // RM9.21 (was cc2e0ba2)
  [
    "25605b5d861a8121511bdaea49769a7357301427a537fe33f584386016233cbf",
    "generic",
    "test/defect-corpus/stair-safety/swing-over-stair.arch",
  ],
  // RM9.21 (was 9e06d57c)
  [
    "42d166abeaa2210434e8d4c984e4a60402b4142bd8c7f8bfdfadeb5682df3fa4",
    "generic",
    "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  ],
  // RM9.21 (was e42b6356)
  [
    "be4cef5dd4b7338208d771c5b59e5153affa660ff9ee06dd22ba6f0ddd243496",
    "generic",
    "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  ],
  // RM9.21 (was 7af76228)
  [
    "b368a07482e3315161808acc7403fa61f4a8589d4c4a891a58908c7d49f9de80",
    "generic",
    "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  ],
  // RM9.21 (was ee4f8588)
  [
    "a0ddb0c6d21433525f02d96760405fc326b9a28c88ba94bb9cc3745e089d2067",
    "generic",
    "test/taste-corpus/r11-kitchen-off-hall.arch",
  ],
  // RM9.21 (was 531b0458)
  [
    "89d01cc013e888f2bb3647f5568f399e235a213f81c40745bd39bf3d6a4470d3",
    "generic",
    "test/taste-corpus/r11-kitchen-off-hall.good.arch",
  ],
  // RM9.21 (was 0c611322)
  [
    "182ca3d6f6ca92616be76983c656aca06326beda06f5fb54c4143b26c0f55c6d",
    "generic",
    "test/taste-corpus/r12-single-aspect.arch",
  ],
  // RM9.21 (was 457fec73)
  [
    "39d2437adb0d679aae7b9d186619a304f80d9d5968f640e12e6fd6855577ed99",
    "generic",
    "test/taste-corpus/r12-single-aspect.good.arch",
  ],
  // RM9.21 (was 322f992f)
  [
    "5fd0eb815c28d5d97a0e8218af68fff1b1d8f4a7c95368057468d19b8061980f",
    "generic",
    "test/taste-corpus/r14-living-off-to-one-side.arch",
  ],
  // RM9.21 (was a5c07213)
  [
    "ead46f0058406b1b1ed9aa571e8f8926f1aafde98fb0899abf2708684c4432cd",
    "generic",
    "test/taste-corpus/r14-living-off-to-one-side.good.arch",
  ],
  // RM9.21 (was bc4731b4)
  [
    "b221ef4e44846d40e6a1976ea499ee8fadf4319db9fe58690260408dae1c74eb",
    "generic",
    "test/taste-corpus/r15-bedroom-off-living.arch",
  ],
  // RM9.21 (was e5960d7d)
  [
    "13105b4052c6f1dc1410a25e125ee0de8b79bc46de5b338a8db62e1e7f1aa88c",
    "generic",
    "test/taste-corpus/r15-bedroom-off-living.good.arch",
  ],
  // RM9.21 (was f628c9a0)
  [
    "68c7997f79a5f55b3dcb03e0687d16bbcdee813b2545d664ce7481f8fe790187",
    "generic",
    "test/taste-corpus/r16-door-mid-wall.arch",
  ],
  // RM9.21 (was d75683a5)
  [
    "46e5029d56dc76de2d9ce195f8fe0ac40166001f5847be10d937be743f370685",
    "generic",
    "test/taste-corpus/r16-door-mid-wall.good.arch",
  ],
  // RM9.21 (was 37be4372)
  [
    "2ae0a4f8d8ebfb7dd7a1e77bec9ed44e72175e3ca6b33045e4e6679b220b1675",
    "generic",
    "test/taste-corpus/r17-staggered-partition.arch",
  ],
  // RM9.21 (was 4d04a7c6)
  [
    "19412524e9070fd52272ad4b90111de1253596cbb4db42baab0640058371a7a6",
    "generic",
    "test/taste-corpus/r17-staggered-partition.good.arch",
  ],
  // RM9.21 (was a2fcc8e8)
  [
    "32c44c28fa007124f25e277e66bf27f881e417feb476725cfe828722d57b17c5",
    "generic",
    "test/taste-corpus/r18-l-shaped-bedroom.arch",
  ],
  // RM9.21 (was e4b12b17)
  [
    "40cc2c74b03c6e453bc9569d3e506f7a54052bce277e19a0a8c833a375a416c4",
    "generic",
    "test/taste-corpus/r18-l-shaped-bedroom.good.arch",
  ],
  // RM9.21 (was ef88e307)
  [
    "f891cec6e802d5eff67f7158a857926640a0798415d8b7f6dbb8562a811da17a",
    "generic",
    "test/taste-corpus/r20-bath-off-the-stack.arch",
  ],
  // RM9.21 (was 6c7dbbbc)
  [
    "62df24b5c1e0e55dc1dab03a9b9c6048a5bafd44d61dc90394e2bb1bdaee0759",
    "generic",
    "test/taste-corpus/r20-bath-off-the-stack.good.arch",
  ],
  // RM9.21 (was 61558308)
  [
    "3ff0a2acbfb0b2455382027d8c70797aa20cd04e59a1e5174aa48d0fe330ca5a",
    "generic",
    "test/taste-corpus/r3-living-behind-corridor.arch",
  ],
  // RM9.21 (was 7345e82a)
  [
    "92e3fc107b7a822735cc9b14c05fee653b579851ab975fb2bd61f4c22b338c37",
    "generic",
    "test/taste-corpus/r3-living-behind-corridor.good.arch",
  ],
  // RM9.21 (was be7a935f)
  [
    "e52953a2263fcf9e70f4be4578951bbdf69727fb6740e95b1ffc8abb01cea58b",
    "generic",
    "test/taste-corpus/r38-door-into-kitchen.arch",
  ],
  // RM9.21 (was ab2a3255)
  [
    "6255efb30fff738160b9a2cce86db1bc2a4eec90f2e3d00efa36b7945c42a1f9",
    "generic",
    "test/taste-corpus/r38-door-into-kitchen.good.arch",
  ],
  // RM9.21 (was 7b28cef2)
  [
    "24a248c02274cb9e18459eb29796bd40289908c601860c2ef3778c26f29ed42c",
    "generic",
    "test/taste-corpus/r38-door-into-living.arch",
  ],
  // RM9.21 (was 976b723a)
  [
    "3ecbf220aded8545010735620b1d1e323bcf8ea85051db7cbbfef19614420c4e",
    "generic",
    "test/taste-corpus/r38-door-into-living.good.arch",
  ],
  // RM9.21 (new row)
  [
    "6255efb30fff738160b9a2cce86db1bc2a4eec90f2e3d00efa36b7945c42a1f9",
    "generic",
    "test/taste-corpus/r39-equal-bedrooms.arch",
  ],
  // RM9.21 (new row)
  [
    "3e8f66ede771c6c816015264f958c5919c435d63d13b6076779eae81939f637f",
    "generic",
    "test/taste-corpus/r39-equal-bedrooms.good.arch",
  ],
  // RM9.21 (new row)
  [
    "ddca088c6c80152625ddd862477f363c0473bfcf478b4ef14dfba5e57752c536",
    "generic",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.arch",
  ],
  // RM9.21 (new row)
  [
    "dd3b0a85d614334d65450f4f3b6b87fd157581b793d541e569b9fe6c95a8dc5e",
    "generic",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.good.arch",
  ],
  // RM9.21 (was 78277677)
  [
    "da878d6d2fc0d91a4a2edb7cf7a074f7027bda057616738db42f406b8aa8113c",
    "generic",
    "test/taste-corpus/r6-bed-in-kitchen.arch",
  ],
  // RM9.21 (was 3200a9c0)
  [
    "96b8c9c53c122854598b4a8f0508f27bc86bce787608fd9e07e5a5394119d7ba",
    "generic",
    "test/taste-corpus/r6-bed-in-kitchen.good.arch",
  ],
  // RM9.21 (was 7d73c4d9)
  [
    "cfc8df108dabd973667e0120e51da211ed7a712d6ad2e9128b5cd06e3b94a716",
    "generic",
    "test/taste-corpus/r7-small-window.arch",
  ],
  // RM9.21 (was 9473aa69)
  [
    "d1234ba57066f85786b9f90d5b4a70c5fc7c2b812dffda702711f2099b5415a1",
    "generic",
    "test/taste-corpus/r7-small-window.good.arch",
  ],
  // RM9.21 (was 379e924e)
  [
    "b2a3e24dbd37f09e9dc4338376cb939fc23dd21ef79cf47d5097dc1ccbfbba07",
    "generic",
    "test/taste-corpus/r9-long-bedroom.arch",
  ],
  // RM9.21 (was 57f3b9b3)
  [
    "15be474df9dca70122ceddc11b0146a2efbd886be65c7a3c09d0a4d5be4e7f20",
    "generic",
    "test/taste-corpus/r9-long-bedroom.good.arch",
  ],
  // RM9.21 (was 8236b731)
  [
    "76ba30dd21584f887f251fbde95704df25eb735d91ad812a4344d39602dfd681",
    "cn-residential-advisory",
    "examples/accessible.arch",
  ],
  // RM9.21 (was b90ea467)
  [
    "4cff59d2a652c76d3039cc811c29f1d6185a5902bae271f294c309e7d208ef8f",
    "cn-residential-advisory",
    "examples/aquarium.arch",
  ],
  // RM9.21 (was cd9d4c2c)
  [
    "42e2a8166bee60d2d6549677df97a83315a89a8f749592c720896453e37f0a2b",
    "cn-residential-advisory",
    "examples/attached.arch",
  ],
  // RM9.21 (was b9346c33)
  [
    "e0082e11fc2e02d8febe8c534339c1f852f010a73773ac018abc5e365890fa7c",
    "cn-residential-advisory",
    "examples/bungalow.arch",
  ],
  // RM9.21 (was 77a5be71)
  [
    "ad53586fbda7c055f83b24414945f7445a0e8cf3856466c3b01cfb5cd9eae454",
    "cn-residential-advisory",
    "examples/classroom-block.arch",
  ],
  // RM9.21 (was 9771cbf0)
  [
    "dde9a7df361c35f5ec0d030dd3084184ce9e14b280e1529a459ead1457510bfb",
    "cn-residential-advisory",
    "examples/clinic.arch",
  ],
  // RM9.21 (was ec14d7d2)
  [
    "3fedfcaf28b63c9fa118afb0e04ae74518fab27d28550edb4f07187e6a41455b",
    "cn-residential-advisory",
    "examples/corner-cafe.arch",
  ],
  // RM9.21 (was 685ec467)
  [
    "ce95bdc5ae984fe9b77faf3ea7ecd5625396eb0e00705af291d6e67a7ec560f8",
    "cn-residential-advisory",
    "examples/courtyard-family.arch",
  ],
  // RM9.21 (was 8617a667)
  [
    "121043651c64c346d740adb9b87ba3285001976ec3201c8e1976e77eff49b349",
    "cn-residential-advisory",
    "examples/courtyard-house.arch",
  ],
  // RM9.21 (was 23383644)
  [
    "796475e51a4f962e80d91134c709e5e20238008f4abbee265e03583b54184605",
    "cn-residential-advisory",
    "examples/furnished-flat.arch",
  ],
  // RM9.21 (was 5c0fe6af)
  [
    "de8ca5c4e8267a6c7af5701f181f9e12634985649b60c997c46775774228c215",
    "cn-residential-advisory",
    "examples/gallery-l.arch",
  ],
  // RM9.21 (was 1590afa3)
  [
    "5ec7bf28c4cb802d0c4c3e3f262a95ae8b607eb425e9a80368ac6a699cf546d3",
    "cn-residential-advisory",
    "examples/garden-house.arch",
  ],
  // RM9.21 (was e81c5691)
  [
    "68f0696dde1de9a396624451ff43bf04cacdc2951b2d5d5d4c7bd10d161a72c1",
    "cn-residential-advisory",
    "examples/garden-loft.arch",
  ],
  // RM9.21 (was 15bef8cf)
  [
    "797a588b23d29867a1f362ec756643e2570a234001b69375871c5c529c12f33f",
    "cn-residential-advisory",
    "examples/hexagon-pavilion.arch",
  ],
  // RM9.21 (was bc1c7715)
  [
    "23c2f831c7797fcf572e4cffc1a9a684846113006dba4d9acffcc2c66f413ccb",
    "cn-residential-advisory",
    "examples/hillside-villa.arch",
  ],
  // RM9.21 (was b192f29b)
  [
    "22e1f3539c3d02491004be7d48128d593c7f1a6c6a73cf82b598b16ca2950afb",
    "cn-residential-advisory",
    "examples/imports.arch",
  ],
  // RM9.21 (was 189afe25)
  [
    "8d17e529cc8cbf7ed1d603811e34ac23ef9bfcc100ebe6c18e058c6fe0eaca86",
    "cn-residential-advisory",
    "examples/knob-flat.arch",
  ],
  // RM9.21 (was 306ec05c)
  [
    "547d45523f6c19945e97efd646a972f6f1550c273678e1ff20b2dcf72d63a8f1",
    "cn-residential-advisory",
    "examples/laneway-house.arch",
  ],
  // RM9.21 (was 044f9cc1)
  [
    "15e4ed074cf314ae15357399cf1e945809ffa81d6dcbe6d91b5c1a136882f0b0",
    "cn-residential-advisory",
    "examples/library.arch",
  ],
  // RM9.21 (was 19b7733d)
  [
    "0c44ef29cc4762d1a094d632e8014af243c6e675e36c034d7f308492c46c5d04",
    "cn-residential-advisory",
    "examples/materials.arch",
  ],
  // RM9.21 (was 5ee52dd0)
  [
    "691b2b362c9f139c5b52a11e2393d60f6d04a08b3392b4367adf87897ac0f064",
    "cn-residential-advisory",
    "examples/museum-wing.arch",
  ],
  // RM9.21 (was d34b3e83)
  [
    "e8b475ca678fb54c43b5fa06300472750f9bcc74b108189f0b6ac666649524b7",
    "cn-residential-advisory",
    "examples/museum-wings.arch",
  ],
  // RM9.21 (was 9344dfc2)
  [
    "ccab123ac39583b1bded3a08ad4c63813a0f95ca5fc349bec34cdee939a36e74",
    "cn-residential-advisory",
    "examples/museum.arch",
  ],
  // RM9.21 (was 8667701d)
  [
    "fd1536218ee827ebbfa491d244dc57cb0aab96fda76e57b8785449801234ddc8",
    "cn-residential-advisory",
    "examples/one-room.arch",
  ],
  // RM9.21 (was 0eef3566)
  [
    "9491871657c2e3de7b087306ce38776c93b4a60959ef63de185bca1622e3f86b",
    "cn-residential-advisory",
    "examples/parametric.arch",
  ],
  // RM9.21 (was 80225990)
  [
    "ccd775a02e2b9bc4c1f898d8a64ad826134eb596ac863698e544df349573cf75",
    "cn-residential-advisory",
    "examples/practice-office.arch",
  ],
  // RM9.21 (was 5a4ebfc6)
  [
    "e966069f6cb7be19acc80d83fc276fccf0d3ffbf3d9d9bac98633f1d0c191556",
    "cn-residential-advisory",
    "examples/relational.arch",
  ],
  // RM9.21 (was 6394b2c1)
  [
    "6b53c68e53d69747a59b4c0383324e1793602f971fae3dce09c69dd638cfa590",
    "cn-residential-advisory",
    "examples/remodel.arch",
  ],
  // RM9.21 (was 7d70296a)
  [
    "d54c6ddbb882a8fd77e343eb898c95c25b1ea9abf1a05343e76c9aaacd6a3c39",
    "cn-residential-advisory",
    "examples/sheet-notes.arch",
  ],
  // RM9.21 (was c76c8b9b)
  [
    "06b3adabe9cc8bcaf751924fd1a4d18b9f0446ab33e5821225de2bcb51658276",
    "cn-residential-advisory",
    "examples/studio.arch",
  ],
  // RM9.21 (was 3103d61d)
  [
    "986853d7ae3fa7a9caec4b10901ae6a553e0b6117b81197e64ba3f4f292c2e0f",
    "cn-residential-advisory",
    "examples/terrace-row.arch",
  ],
  // RM9.21 (was 8b8eebe5)
  [
    "836640f335a7c0d747311abc8c5e3f757359a30d05a5d04e56292a6bc7ff1779",
    "cn-residential-advisory",
    "examples/themed.arch",
  ],
  // RM9.21 (was 5dbe796f)
  [
    "99b948ebe31345c769d3ae79101034be2b3dc364978ed7f7d4019773f2591623",
    "cn-residential-advisory",
    "examples/tiny-house.arch",
  ],
  // RM9.21 (was 8b1daf2f)
  [
    "47921f8893d62c7b3b41929b7c0c434be5465c4e7f5e15db20ecde785cd339f2",
    "cn-residential-advisory",
    "examples/townhouse.arch",
  ],
  // RM9.21 (was f417439d)
  [
    "aca252c2a6af65c6efab6a2e295270697111394db99ba68784f8f5c46fcf464e",
    "cn-residential-advisory",
    "examples/transit-hall.arch",
  ],
  // RM9.21 (was fe22df50)
  [
    "2545978070f4fe1c01dc8b30e5cfb8e20e797e95157adb8cbeb42c079e11cbee",
    "cn-residential-advisory",
    "examples/turning-stair.arch",
  ],
  // RM9.21 (was f6d70f74)
  [
    "bebb0c1975bad868438fe270036afbfa36afe236f80a153679a9c530f0844f51",
    "cn-residential-advisory",
    "examples/two-bed.arch",
  ],
  // RM9.21 (was 723b42d2)
  [
    "a3a264fbddf49159a13b590ee8321cd56eab227b67f4e4878ca3a0607ad4f9d2",
    "cn-residential-advisory",
    "examples/two-storey.arch",
  ],
  // RM9.21 (was f4bbbcbb)
  [
    "89847a13f0c4432b6af6b34e2735227a718cb0e8e6dce617ad5678feb314ac90",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.arch",
  ],
  // RM9.21 (was f4bbbcbb)
  [
    "89847a13f0c4432b6af6b34e2735227a718cb0e8e6dce617ad5678feb314ac90",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.clean.arch",
  ],
  // RM9.21 (was 59bdc8f7)
  [
    "13c6a62bf0b6e463b3e75f5aaf72659b1939a74f8a1952d8eb35d46331cf50f3",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.arch",
  ],
  // RM9.21 (was 7fb4911a)
  [
    "09a791578160658c8e8cf188ad2742b7665f77ae2bcfa2e2f646c9c4d0992b5b",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.clean.arch",
  ],
  // RM9.21 (was b1e1b7a8)
  [
    "76f5606be8c0a53fd010a9e2c6d03dd2907b8438415edcae3050363b562c22c1",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.arch",
  ],
  // RM9.21 (was 814dd3c8)
  [
    "c4eb8261d0bd6b62170e277e4e7335f38e482b46649ded8cf0c4a17d8587fb4c",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.clean.arch",
  ],
  // RM9.21 (was 19a9ffbd)
  [
    "7685dc0bc39514f07c8bfa2a640555b9105c4e9add5b6ca300405d20f437f9cd",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.arch",
  ],
  // RM9.21 (was 251a9709)
  [
    "eb9986a0f647e45fbe5614d9758416fefc6258ebba111ace799791f4881c9154",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.clean.arch",
  ],
  // RM9.21 (was e0631a5d)
  [
    "ae4f76e018895dc3f887b4a0c86fdabf3aa6d219e0365260fa38f3fe16053793",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.arch",
  ],
  // RM9.21 (was 34e0607b)
  [
    "9f5bea80096ae0d093cde843b4a0f69da8ac5ede68fdae15070bf2c6bcd83b58",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.clean.arch",
  ],
  // RM9.21 (was ae57e6f6)
  [
    "facb11670140f79e9a7728d77432298caca6f0b5a8415405c5abcbb158fccf91",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.arch",
  ],
  // RM9.21 (was d6ae9b52)
  [
    "2af528416841da17f05c261862df121f1258edc5782a4fd9915a34bea60b081b",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.clean.arch",
  ],
  // RM9.21 (was d48d001b)
  [
    "ab316b51746869db7993f7cabca2b5425f378642c1be472a2d19586a9eb465ad",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.arch",
  ],
  // RM9.21 (was ce29b33c)
  [
    "520c93e40ef89a630416e933a2fb02362f806ed722d3c0177974e0d9138b1765",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.clean.arch",
  ],
  // RM9.21 (was d01ce4e5)
  [
    "8fa0ff0a5d642211d8ab90bd963863a294fc2305da54ddc79d5a155b79bbff39",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.arch",
  ],
  // RM9.21 (was d3f23b4a)
  [
    "3cd52e10c2a1edff95d82056dc1b6630e80c9b9e8fad1f771661694355da4a9b",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.clean.arch",
  ],
  // RM9.21 (was 5d24b6c6)
  [
    "ca281579b81405fe03194d0236c39061889222acfee5ed8d9c12586adf494022",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.arch",
  ],
  // RM9.21 (was e4e79ac4)
  [
    "e358a49c5f40843cba764b9707f8680924c6cbc0960f8565d94168cfc0d5a7bb",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.clean.arch",
  ],
  // RM9.21 (was 66e1e919)
  [
    "ab6ef10db518f41df16c311415495ad896132aa9084a4908b57c47b05826005d",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.arch",
  ],
  // RM9.21 (was 67746d0f)
  [
    "a66f9cafb72c0871088fbd4f1b2c98f8c7caf6bb593bb0639e85b9c4fa464df7",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.clean.arch",
  ],
  // RM9.21 (was d6c43bb5)
  [
    "0f28af5605469c62cd267025731f8cc0deb8d2b915b878ab1fc9f0e4149bf9bd",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.arch",
  ],
  // RM9.21 (was e59ec7ba)
  [
    "ef7642fbfbb9b9eab246ef1b31b2895bc98a97c6617b3f1fdac9bc30904344b8",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.clean.arch",
  ],
  // RM9.21 (was 5f881f91)
  [
    "6e224db137f6f0eeca888c16d2b1dd37c9c93afcb86b87f924e54fc74c52dc9f",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.arch",
  ],
  // RM9.21 (was a5d85c70)
  [
    "c370ed59a6a6865dc7aa70a4c2299b157d69e00127f0ff2dabb7d0d200219ec4",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.clean.arch",
  ],
  // RM9.21 (was b844f8a4)
  [
    "9eca8f67c613d2a1abe10b565b50ffca04c5acef5ba94120e73d682d3d996132",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.arch",
  ],
  // RM9.21 (was 0dd41257)
  [
    "e96654058dfb8ecf57531676b81a281e34f36987ba6a05e6936b0ee7d99f234a",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.clean.arch",
  ],
  // RM9.21 (was 7ed2ace9)
  [
    "9b649f056709da5b47d3a827495fd97a67fdbf1957c43d02224fc507fdc0b184",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.arch",
  ],
  // RM9.21 (was 48e3edcc)
  [
    "569a825471aa75806f00f01ce93f92415afa744b6756c5783bc5b3ff5c460c91",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.clean.arch",
  ],
  // RM9.21 (was 6dbd1b2b)
  [
    "9d542085d53401acf1d4f05bd9412811f4b6015beff4f26823e52ec2fb8fce69",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.arch",
  ],
  // RM9.21 (was 26fe0b81)
  [
    "76b76bf2459d275ec9655848d923d003b31f05e38b9f28b8aef378cd5a7f1905",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.clean.arch",
  ],
  // RM9.21 (was 91a654ad)
  [
    "6f6181778a4f8ca58bdcdde59b6c295e52e51660436211195c9b035bdaf5119d",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.arch",
  ],
  // RM9.21 (was 91a654ad)
  [
    "6f6181778a4f8ca58bdcdde59b6c295e52e51660436211195c9b035bdaf5119d",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.clean.arch",
  ],
  // RM9.21 (was d8714bea)
  [
    "5f651942f828586a60f78250ea49bf27555dd4b8a4f9ea1788e4eeb14cb79d67",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.arch",
  ],
  // RM9.21 (was 069726bd)
  [
    "3bccc3a502495f9858f73a2cfb9e7ae954fc9d17e654fd2874153993419cb7a8",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.clean.arch",
  ],
  // RM9.21 (was a1e64b2c)
  [
    "3c12620c491a48d4414c63f7276283e4ea3adccb5091575c7ee9f9a6e3e1a995",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.arch",
  ],
  // RM9.21 (was 658375c4)
  [
    "46a12d96fdc33f38493ffb4a197f1fec024d82dcea44c5b75207c52eeae61195",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.clean.arch",
  ],
  // RM9.21 (was 6eade615)
  [
    "4d8193520bc02690fea5e867b3905e9cac0221e0a9adce21b1b44603fdc35a9c",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.arch",
  ],
  // RM9.21 (was 713e13d1)
  [
    "02ca2cc409f8bed60fa6aa4e003f9cd3468d4fe0b3e6dace87104ef67ff262f8",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.clean.arch",
  ],
  // RM9.21 (was 17dc6ddd)
  [
    "94a0a7d275f23a3008f76b77e1a91593f69a28463696a15b81f9efdc817edc04",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.arch",
  ],
  // RM9.21 (was c22341c6)
  [
    "2756e25d4ca20908fdbf3dfe0939b4041912f6c8eb4bcbee7395e9bd779cb695",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.clean.arch",
  ],
  // RM9.21 (was 118fbe05)
  [
    "c90da3b75ee3de9cb711c955c59bacd04b41513c0001e5e687f017e1d4a22341",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.arch",
  ],
  // RM9.21 (was a468abf3)
  [
    "db37e0087b74ca3e12512f56c55da22b597c7262f3eeb6e3b349c84589a16f71",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.clean.arch",
  ],
  // RM9.21 (was 89d64df2)
  [
    "1042037a337991dce887554ef7b17925267458d62531bd1c061781d0b6e5ab84",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.arch",
  ],
  // RM9.21 (was c36015aa)
  [
    "f00a5de592915043e0dd31bb50f036c54c7312865b6bc0a884086a3ab8803e1f",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.clean.arch",
  ],
  // RM9.21 (was d8b7495e)
  [
    "5f8f94307de3e83982bbcb3a4dc4825d7d96dfa8e9d899d351f8a66a5bf148bb",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.arch",
  ],
  // RM9.21 (was d09b4254)
  [
    "d7d2d391d197edb6e330e27a29b64ba3c8c89170f26adffb56b6776040701b35",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.clean.arch",
  ],
  // RM9.21 (was f0d081b3)
  [
    "13eadc2f2240ea170a10e53259f8809cb291f48b5be48b1db24d0fa4ce1e5ce7",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.arch",
  ],
  // RM9.21 (was 841d431a)
  [
    "decf40aa5a6847659edbac3c703f2b127c87e8e2f093d0f9d18cf4d591bb16e8",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.clean.arch",
  ],
  // RM9.21 (was a7c4f741)
  [
    "50e1d945a537cd1944e74c4b9d6f898d3e447a81a588da5b53b61cf894521e76",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.arch",
  ],
  // RM9.21 (was bedc1497)
  [
    "2a5f0e4c6bce868db76ea87ee1146227c38a0f03d953f6441c772aa2fe68b8cb",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.clean.arch",
  ],
  // RM9.21 (was 948fa9c5)
  [
    "6ad02a5c1a4e6b30bafa3a85d3ae3083b195e9a006ba195816f7c37c4116ec29",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.arch",
  ],
  // RM9.21 (was 705d93c0)
  [
    "2964629f4d89e8ba24513d64a8d1fc513f140f66c637e534f5ad28891a90557f",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.clean.arch",
  ],
  // RM9.21 (was 705d93c0)
  [
    "2964629f4d89e8ba24513d64a8d1fc513f140f66c637e534f5ad28891a90557f",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.arch",
  ],
  // RM9.21 (was 705d93c0)
  [
    "2964629f4d89e8ba24513d64a8d1fc513f140f66c637e534f5ad28891a90557f",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.clean.arch",
  ],
  // RM9.21 (was 4df3ae60)
  [
    "84f2a707909c30a0d203e5d7755b52c35d4c43d4c16a970d7ce85815101b0100",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.arch",
  ],
  // RM9.21 (was 283b86b1)
  [
    "2008c6a820b3e63813a1155debd55c53a7df2c02a1e8640a3f1834c010d5cc57",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.clean.arch",
  ],
  // RM9.21 (was 1b0487f7)
  [
    "83c5b96beb6cc69b51a306b73b9ec37163fe1facdccbb788da139fbfb7254808",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.arch",
  ],
  // RM9.21 (was bf4b28de)
  [
    "0a903db9d7157842500b91b07d3e0f282cd8734d2fedd23b9d72c0b1336a4441",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.clean.arch",
  ],
  // RM9.21 (was 59f2dd11)
  [
    "d68dafd612c5b664ef7f8cac9a36edd68a9a31c78f76d1ab2bfe81cfd21b407c",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.arch",
  ],
  // RM9.21 (was 6e08a556)
  [
    "87e2115e9f054d8455f54842d57dac2529cbe1e2e22ea27727529824a66f06f4",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.clean.arch",
  ],
  // RM9.21 (was a3ba4e28)
  [
    "72b0f24046e7c1da8a2d436b9f439802695f8861e1843ec09cfbbb73c9ce0b11",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.arch",
  ],
  // RM9.21 (was 0550c7a8)
  [
    "da3fb00540718177407a9dc004b455dbd724cf5f85a4b15131b3b1599be0ea26",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.clean.arch",
  ],
  // RM9.21 (was a43bf6df)
  [
    "1e74ed1ec7df81968d74c14f83f5f39f4e258e17f1fc1e0af5cac5ae1a4ffe24",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.arch",
  ],
  // RM9.21 (was cb230d77)
  [
    "2e3286142d44d87ce018bb8022ec8a68049562c5b2622361b8ce8ca7ae5f6169",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.clean.arch",
  ],
  // RM9.21 (was f766e31d)
  [
    "920619e1bb0c88710c45ca7003a93934d9a6c3ef119ee2974812d73162466f70",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.arch",
  ],
  // RM9.21 (was faae6141)
  [
    "c1dc1e0eeb91113ae00fa271505755e716d82081dd4a58e1c3f6270ad3d3e0ed",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.clean.arch",
  ],
  // RM9.21 (was 1f75b5ca)
  [
    "c000c08d8e60891446710233095f755732b9d4b19e6dfd9ba72e067ba37bbbe1",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.arch",
  ],
  // RM9.21 (was faae6141)
  [
    "c1dc1e0eeb91113ae00fa271505755e716d82081dd4a58e1c3f6270ad3d3e0ed",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.clean.arch",
  ],
  // RM9.21 (was 24dfa761)
  [
    "082fc8d48f40835c7d530571e39c9c1dca2a4763a83492a0207aeeaa1aa2acf3",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.arch",
  ],
  // RM9.21 (was 254a5b79)
  [
    "f444d23fcf116642a32109ea9a6aaaa848969dd46c6174197ed1652e4659405f",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.clean.arch",
  ],
  // RM9.21 (was b279d9b8)
  [
    "7a732daebadc18a9298eb17655b6a3b8fb8ad65a9ea98f8894e897d5957df89d",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.arch",
  ],
  // RM9.21 (was ee108743)
  [
    "7933cdcf74ec7137093ea57cfda6bf6616e7bb28e1e7f10af37f580205c44b39",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.clean.arch",
  ],
  // RM9.21 (was 9a3c25e5)
  [
    "deb1bf5871295201d791f9c06b919559304f0c6852f5cdf533e881d98030b1eb",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.arch",
  ],
  // RM9.21 (was 05c95131)
  [
    "e59b7cdea46c7396f2a5cb5b6fef038e6344192c2d74d5ba985574f652ea59f4",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.clean.arch",
  ],
  // RM9.21 (was 54a8af35)
  [
    "f3134104e2bc0cd9918a300e22ece3a460f5af9551b86de7ef9cbf87f081e346",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.arch",
  ],
  // RM9.21 (was bcd752ba)
  [
    "417235ad6364ddbe7de738e87a25a5b06d0a00c5b79053731e0b0f2d28082209",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.clean.arch",
  ],
  // RM9.21 (was cf8accfb)
  [
    "987bb4c57c783e3009bb6f1809e7f673cde3f71b5397a025ac28763cea649b5f",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.arch",
  ],
  // RM9.21 (was 592fdb73)
  [
    "8f9be951d0d7f46f8ecd807d583ea69b5a1c46de5851b071166386ebc716ce06",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.clean.arch",
  ],
  // RM9.21 (was e37fedf8)
  [
    "e50f39a9aeae3d59fe52195dc241b800d4198c9a682c2e353e7eacfe61199149",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.arch",
  ],
  // RM9.21 (was 6bc7cb95)
  [
    "0af415ceefa569570484d2326a00ef6d0e100e51aaa4c2dd2e82a9a37eb50959",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.clean.arch",
  ],
  // RM9.21 (was 87fda744)
  [
    "0e2d0ff996841178fd0f34faee4397f96b1aa05460e87fa83b100e2aef191e96",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.arch",
  ],
  // RM9.21 (was 534b6266)
  [
    "decbeddb271fbf96727e6aadd42380f81f99e026006dd47367c61942765ba3ba",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.clean.arch",
  ],
  // RM9.21 (was 381c380f)
  [
    "df82916fe9e70e88000638e301fef072017fd189a7c1491037af07d94326a30d",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.arch",
  ],
  // RM9.21 (was faae6141)
  [
    "c1dc1e0eeb91113ae00fa271505755e716d82081dd4a58e1c3f6270ad3d3e0ed",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.clean.arch",
  ],
  // RM9.21 (was c87bb254)
  [
    "4239cf76f6eeb8e615f053a3b42cae6b121118aceb5a61ceb9628efd126bbfe2",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.arch",
  ],
  // RM9.21 (was 5f28dce7)
  [
    "8be0645ca4739027674536f7c2da53c3ac5f46762a13a9c53bf1f954f488fa1d",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.clean.arch",
  ],
  // RM9.21 (was 9508bdde)
  [
    "363d19005ef4d964b769dfe4f3b014c5de0060c0e20a6040b899f72b2ca1a2a2",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.arch",
  ],
  // RM9.21 (was 9508bdde)
  [
    "363d19005ef4d964b769dfe4f3b014c5de0060c0e20a6040b899f72b2ca1a2a2",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.clean.arch",
  ],
  // RM9.21 (was acdeb0b1)
  [
    "2d30cbea1821645323ad8c663f2c05c815693b476fc97400abdf12412eb5b21f",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.arch",
  ],
  // RM9.21 (was acdeb0b1)
  [
    "2d30cbea1821645323ad8c663f2c05c815693b476fc97400abdf12412eb5b21f",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.clean.arch",
  ],
  // RM9.21 (was f54f4ee6)
  [
    "037078f58018df6ae1d60d40d12986f4227436a8907e6ee989307ef073a32ca9",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.arch",
  ],
  // RM9.21 (was f54f4ee6)
  [
    "037078f58018df6ae1d60d40d12986f4227436a8907e6ee989307ef073a32ca9",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.clean.arch",
  ],
  // RM9.21 (was 056b7521)
  [
    "e4e7aa98460a2972a8d1b2f3286f105013d34bc98faf00867e1b7d50e56362a9",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.arch",
  ],
  // RM9.21 (was d4c54070)
  [
    "3b9f5169885c20287bde7844803378decef3919630df20d77788af89fff84bc7",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.clean.arch",
  ],
  // RM9.21 (was 746adbf9)
  [
    "969bbd0f7ead9f388872e92192e0e9d25519d1e49a42338f0b9a3fd1a3cc5afc",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.arch",
  ],
  // RM9.21 (was 102621b3)
  [
    "f6295727afcfa68caa68090f3f316087e074e2080f7a23a5332dd67052cb1fec",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.clean.arch",
  ],
  // RM9.21 (was 53c0929c)
  [
    "1413f6032a45110db8c98e6cc79ab58b625f35e177d0261f927de0d36884bb51",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.arch",
  ],
  // RM9.21 (was 1f1c00aa)
  [
    "c7e05d3194c2b938d7c760f7372a973cf8bbd1329eca01d578805f20020d6800",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.clean.arch",
  ],
  // RM9.21 (was 53a63beb)
  [
    "b2b445e9aa65e66c51db36dcd59173e9e1284708d620f566e759f1b1ca567d06",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.arch",
  ],
  // RM9.21 (was 85d7be32)
  [
    "df38667afebc3c6e9c658834495c39351cde608e080fabe5902e5778dcdb891e",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.clean.arch",
  ],
  // RM9.21 (was 43c63e71)
  [
    "bfbbce06d4da4461ff50430fe28d4356d216781ed06c28bef432287e7a5071af",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.arch",
  ],
  // RM9.21 (was 8f220004)
  [
    "bc1f3405b0fddc0784e257a583f82c252ae90d9d79948da7ce6d574867cfc74f",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.clean.arch",
  ],
  // RM9.21 (was b57c7550)
  [
    "cb690ec4c9f7017f2af18ca5bea48a9ef2ba96673ee749db020bf0a853e48b32",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.arch",
  ],
  // RM9.21 (was 134c3c35)
  [
    "a5deea0c9c30e8416a13e0a469edaa253c4ca321b963dc4d68b420b2d265222c",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.clean.arch",
  ],
  // RM9.21 (was d8440afa)
  [
    "a776406c9cffbc5bd904e4dafe0532c420f12dce25bfb1416d0e22e507e8b1d2",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.arch",
  ],
  // RM9.21 (was 7812a839)
  [
    "173e051253097a7fb4312c37efb08ad44600d983267013561de45a2525f71a79",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.clean.arch",
  ],
  // RM9.21 (was c276d52e)
  [
    "1857b5e5e8e35e3bb6c82c5e53470233ccddc56f75f7928599017085e561e52c",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.arch",
  ],
  // RM9.21 (was 3e6ed5d3)
  [
    "c87381d3edb17562f09bffecf63bff1d16835a82c3646ca5ce9b063b7d58983c",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.clean.arch",
  ],
  // RM9.21 (was 18ed27ea)
  [
    "d5130fb43090329152e17c3ea8722323066150fc58885f239cbcc16a0ffe590f",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.arch",
  ],
  // RM9.21 (was 3165e5e6)
  [
    "51f834dd0ba2087a863abbfd5734abc7fd66d40b472b78a39ea09a703cf6e1b2",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.clean.arch",
  ],
  // RM9.21 (was 67281a82)
  [
    "62a5876b37342e16491cbcc9be9cb63a57f2d4ccce8b4aaa5c3e8d748beec20e",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.arch",
  ],
  // RM9.21 (was af78ed4c)
  [
    "8cf066845c197eb98f36201c2be3d80993436fa020ebfc24ed5b28fecf1ee344",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.clean.arch",
  ],
  // RM9.21 (was 527a8f70)
  [
    "6d072dc335228dc19f26fe5a257710625541f43bc52109893efcd9c3d4bbc46f",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.arch",
  ],
  // RM9.21 (was 6d8573b3)
  [
    "30e28f3f0b9abdd267e0d76516ddda40c2b502398a13e73ffbc4ea396d6c657a",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.clean.arch",
  ],
  // RM9.21 (was 6c1ba2ac)
  [
    "70ba805aa8d6a61313c041250aa59778a911a781f160950f3c3e2af56580ba26",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.arch",
  ],
  // RM9.21 (was 27f324e0)
  [
    "a23230dfc8c0a43a833d6e9311aeffb9b25e3ea88b3044c225eda4d566b4dc43",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.clean.arch",
  ],
  // RM9.21 (was 381fca59)
  [
    "3f8d142d4184bed4654ac10c2cec429e03c45eb1f8e61ceb0074c95cf680da3b",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.arch",
  ],
  // RM9.21 (was c80b0b63)
  [
    "48ab71212094bfb59dfc1c95aacc1813dbf1fd40137e44faf52c2568175c77b1",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.clean.arch",
  ],
  // RM9.21 (was bd17348b)
  [
    "4abfa56335d07529fee016cf9a73e3526f446805f0c81085439afb787dc91968",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.arch",
  ],
  // RM9.21 (was e9113a52)
  [
    "7a011fce09f05a22f415481e17e45f7e9329e7c3bd00e2bef9360f0505e27ff5",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.clean.arch",
  ],
  // RM9.21 (was 72f21165)
  [
    "f6fb9dc07b9373d22bc64bed62f395190d4e13fb8d6535d0bde324c0d524b584",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.arch",
  ],
  // RM9.21 (was e157b51a)
  [
    "7f920f192c8c60c3bedb2dc146b9093ca358d8f8cf249c414713488618a2a601",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.clean.arch",
  ],
  // RM9.21 (was f4bbbcbb)
  [
    "89847a13f0c4432b6af6b34e2735227a718cb0e8e6dce617ad5678feb314ac90",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.arch",
  ],
  // RM9.21 (was 7bfdeb0e)
  [
    "c4a84bc6d712ac9d0575f49b1deede2c775723a0a6cbd0a87b03829748d455d9",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.clean.arch",
  ],
  // RM9.21 (was 33a1f00e)
  [
    "b0f68b0cc913f94d9fa9816a1e968753ba5b0738d9498ac6254dba1bb39270eb",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.arch",
  ],
  // RM9.21 (was 3ae39669)
  [
    "a53a91944cfc497dc0bb79a4a123c5a126e93e6a41a073dc2d4742997fb915c8",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.clean.arch",
  ],
  // RM9.21 (was 923faeec)
  [
    "fdee4d6ca6e75ca6246edb4e38fb337a01b02bcd303199ab11e148116da6f68c",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.arch",
  ],
  // RM9.21 (was c8122259)
  [
    "4de1db82c167eeef75b4e8cab05360e8ed8673c7a36e0315c4abae40bde0ec84",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.clean.arch",
  ],
  // RM9.21 (was d9b63cde)
  [
    "86ae81e6140cf0de557e58c6eea9490eab5f23673816c6e95c159a1b12108018",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.arch",
  ],
  // RM9.21 (was 56d1767a)
  [
    "c640007c315737a8c1bc250ae5bc4f95a917bba2e9e7cf315ed06ea2719041e5",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.clean.arch",
  ],
  // RM9.21 (was 04a1c49d)
  [
    "313793246243408d5f3704293018ba6379c4ed701b18e09ca3ac6c4682d78283",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.arch",
  ],
  // RM9.21 (was 4cbfbb01)
  [
    "9c3e377c5bd48f54b67eb2b4b9766e7ad4de22ab21fa19cf51ec5b82db57472f",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.clean.arch",
  ],
  // RM9.21 (was 78254565)
  [
    "e5ebf11a9705d9099b2d2b6bb246b5d85dd8af52bc4e2a868cf0a2fc7f077a20",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.arch",
  ],
  // RM9.21 (was e02cc44c)
  [
    "ef4a84d88bfca8d909698fec6a76bef5c68de2a49c9ba3eaa936ca142f2a6b36",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.clean.arch",
  ],
  // RM9.21 (was bf872c26)
  [
    "e50c878ee241f7b95b0e8d43272e6b525ec4e27d0b22f0d05f19c0a2b14bd826",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.arch",
  ],
  // RM9.21 (was 01287fca)
  [
    "d989d94e545eb2918727c38e5d2a3426c88e9196d91cb90e715d00a5a28901d2",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.clean.arch",
  ],
  // RM9.21 (was 192fdcf2)
  [
    "ea571a17931a213a133e4cea087a8ba914478a768d7d0757ffa9601d67d6280c",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.arch",
  ],
  // RM9.21 (was 2d668e25)
  [
    "651987eb18cbd87d57198a7b2d8f4d8c121ea6dd456e85fa9a14a2d17a6ce956",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.clean.arch",
  ],
  // RM9.21 (was 5289c925)
  [
    "ceb37e1b90b8df84c2ddfcf5e83a057c7499513abdd85a0276ebc483ceb52a17",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.arch",
  ],
  // RM9.21 (was 7ce5a4c3)
  [
    "2f5330fb3b65f02749de8490d8a76940a852867c03ff870ecd92ae7ec7d78f6c",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.clean.arch",
  ],
  // RM9.21 (was f9fd5c1e)
  [
    "4c752ee45162343db4c4a324bea4be29a92f511022780c89f008152951232565",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.arch",
  ],
  // RM9.21 (was 02e0eaf2)
  [
    "fbec53ed56830532d1404754fc4df46ea82c7e83342761f851de14bc7048368f",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.clean.arch",
  ],
  // RM9.21 (was 51eb8464)
  [
    "c63ba24d5c3056118d73f524a71facdb0f92cadea8daf38e9367bf184e10ed50",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.arch",
  ],
  // RM9.21 (was 7548d17a)
  [
    "6d44487d541d27d6ab3de9b4ceac29d376343d7f28bd30b7c492632dd50c41c2",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was f2211d86)
  [
    "87aa1a7c525d016bf145c956d2f94499f6f381a5998fb60106837156c7eed4e4",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.arch",
  ],
  // RM9.21 (was 4b99dd9b)
  [
    "f93399d691ce3144874351b23f36371bf470791127b1ecc9822a0af037d2afa8",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was 8dfa748c)
  [
    "4d7d03b9c2f242b586a5779bcba93bca5dbac985fb1d54844b63a11e7ffd10ab",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.arch",
  ],
  // RM9.21 (was 5b23e41d)
  [
    "fdf78a31ae7d487c305c767f9a589733303f636f14cdb17a2b1581bf6c87a082",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.clean.arch",
  ],
  // RM9.21 (was dfdaf67b)
  [
    "44d87e75062e1441d0010be3c66bc56c1b92eb64677e911841b6239a00604401",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.arch",
  ],
  // RM9.21 (was 68750297)
  [
    "fbd888290ef7e26653ddd85942587a0bb6f0d841c5399f0db2881d47061bafa6",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.clean.arch",
  ],
  // RM9.21 (was a3662f99)
  [
    "e74f3f96f77f6e4292cbba62899f6078d6921e32f272cce996d79ebfa9e97bd0",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.arch",
  ],
  // RM9.21 (was b9552d92)
  [
    "ae25c073f6aa84a7d60babfa15f05a5950e6fa3d503984a01479b451f01aa43b",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.clean.arch",
  ],
  // RM9.21 (was 15f0690e)
  [
    "b518986d00c4447aca6437c3a9ad9bcb4bbabfb1f4fec2b90a92f216a4902446",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.arch",
  ],
  // RM9.21 (was 932ac5ed)
  [
    "c6dd94f293ef02e9c29bfb1d5d725babe9e2c7470b35005ba952c85ff54f8fac",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.clean.arch",
  ],
  // RM9.21 (was b822b90d)
  [
    "862a9df2e6a82606e01f107c5e2706f29113b70b3f1f65df574c9cab534a0f03",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.arch",
  ],
  // RM9.21 (was 4a3ac8a3)
  [
    "39e2f58c5ff4de98a387834c7e78403e52955de664c77ed162062e05f6402061",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.clean.arch",
  ],
  // RM9.21 (was 59dd1b1f)
  [
    "65a6cc56320c7c935435107f61be503aba8d6393390b16fecf5c7ffd8de3cfc4",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.arch",
  ],
  // RM9.21 (was 056c2aec)
  [
    "bd3c4f0a6d6fa69f72c251b3e6db85ed4f6218ff7199c6287c39585b432f4766",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.clean.arch",
  ],
  // RM9.21 (was 8c507502)
  [
    "4d15a2b53c0b640a3ad8e2f5946d9fee2a100368ed621450d199f14afcb61f33",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.arch",
  ],
  // RM9.21 (was 10a535b5)
  [
    "2205c34b3728771309cdebabd8b7022fa56d00a5787611a7717f9c16384db0fd",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.clean.arch",
  ],
  // RM9.21 (was 578ee7fc)
  [
    "69e4b1efc87e49455abb364a83d4560170771777b29d8a3e66ad8d699dd6b72d",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.arch",
  ],
  // RM9.21 (was 056c2aec)
  [
    "bd3c4f0a6d6fa69f72c251b3e6db85ed4f6218ff7199c6287c39585b432f4766",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.clean.arch",
  ],
  // RM9.21 (was ff652e3a)
  [
    "f2d244ff605cf932be72521bee5ea2ff9fba8323435faeef6ce14d18961a3a60",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.arch",
  ],
  // RM9.21 (was 9816fd98)
  [
    "dedfa6a169ed4f765f082cc0ca0e2d94a99b110c58d25ae92f120fc7fa48b332",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.clean.arch",
  ],
  // RM9.21 (was 64dfc962)
  [
    "3fe75afa5b21427f0a89c427c189aca7f00e4c5535a861b9bfd7db0e8140f517",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.arch",
  ],
  // RM9.21 (was cfb28bf9)
  [
    "fce0295f3a05965865cc9086e5eb48caf956617056939e1809044d6ef1727bca",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.clean.arch",
  ],
  // RM9.21 (was 300411a3)
  [
    "d9bd24712599a47e20e6149aaecfb72a849ddb97c511101f88e260baa4488aa6",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.arch",
  ],
  // RM9.21 (was 056c2aec)
  [
    "bd3c4f0a6d6fa69f72c251b3e6db85ed4f6218ff7199c6287c39585b432f4766",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.clean.arch",
  ],
  // RM9.21 (was 5549b446)
  [
    "b6e6c4069277ff3a718cd2ba2617713772b7c5c5f8833ceaed7a62da2df80794",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.arch",
  ],
  // RM9.21 (was 673cab33)
  [
    "38aa9c94c4f1d3086b6fcf502aa032501b4a094312ef5659aa95225d10a28770",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.clean.arch",
  ],
  // RM9.21 (was 27bd6a64)
  [
    "646884abe17346e12e11369b7b6468c449d727c8bc1cdc04c68c54d195a02202",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.arch",
  ],
  // RM9.21 (was 682c7b60)
  [
    "b4d13bdd3e4adc505be782b4c636892f3ba03a5e919519f092c44b5a01c1a15e",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  ],
  // RM9.21 (was a3f5b38a)
  [
    "48ed57c837ee29fae33c6626e5afdfc26253609672b9fb6aea4bf18590710e74",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.arch",
  ],
  // RM9.21 (was 86fa1c41)
  [
    "e01b4d405b2d9521632a15c48e9abff88ed718ef2a06c96c7418feeaebadc27a",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  ],
  // RM9.21 (was 91f8ea0d)
  [
    "55031c781343d2d9167e8a69ef8f806e69c7796ee5717e88a91be0f55ba9e40f",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  ],
  // RM9.21 (was c3814d5b)
  [
    "ff757a451689a0ae22ae19ec13544ba914e61d2a8e9667766a97a99c6b11198a",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.clean.arch",
  ],
  // RM9.21 (was ad356ca2)
  [
    "9678e1bfd700657c9119d2f38b028bd007b24394e05343909a66db84635e05fd",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.arch",
  ],
  // RM9.21 (was faae6141)
  [
    "c1dc1e0eeb91113ae00fa271505755e716d82081dd4a58e1c3f6270ad3d3e0ed",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.clean.arch",
  ],
  // RM9.21 (was 837bbfd6)
  [
    "cb8454c19a588462b467fc7705d7f58a883217d237a84d35266f4f257ba1014c",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.arch",
  ],
  // RM9.21 (was 02932ee7)
  [
    "3b6eeef22be62bc72e2d1c6ef073bec5455b0f72b9cd009aa8899ce050fcd06b",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.clean.arch",
  ],
  // RM9.21 (was 6b38c9f2)
  [
    "7fcef5a6efd4fc6c998342be9c3b4fc7c67216dede48ec759e3127b5fd012e74",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.arch",
  ],
  // RM9.21 (was 678dc612)
  [
    "76a1815a869d66ea2af3e0570bf77ef3c0fcfdae91d365f2e0cad848b2ebe023",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.clean.arch",
  ],
  // RM9.21 (was 414de38a)
  [
    "c0c649c962baba80ca3b4832d68a3210c8f59986e5c8831de6e16ccfd3c70c26",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.arch",
  ],
  // RM9.21 (was fca79ed5)
  [
    "258ca3db0ce656a41aa896a79c010f121c345b50ff58ddc7d5c0979f54ca14ef",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.clean.arch",
  ],
  // RM9.21 (was d2fc8212)
  [
    "834d71d75c1cc995b1c97387effa8bfe994a668b82e0fd4e616957498614a81e",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch",
  ],
  // RM9.21 (was 02932ee7)
  [
    "3b6eeef22be62bc72e2d1c6ef073bec5455b0f72b9cd009aa8899ce050fcd06b",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch",
  ],
  // RM9.21 (was 5a4dddbb)
  [
    "881b41b644021a324f8fde66dcdbbd01ee796f7dcede2c7c8798c81d0a5f5004",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.arch",
  ],
  // RM9.21 (was fca79ed5)
  [
    "258ca3db0ce656a41aa896a79c010f121c345b50ff58ddc7d5c0979f54ca14ef",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  ],
  // RM9.21 (was 9780a63c)
  [
    "136d7bbee9cba07d4e265b8c17b4666a205780215ad776a583a3063f42a3203f",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  ],
  // RM9.21 (was 3a716ce2)
  [
    "53fedc0bc7a7ef8c491d8b0b38ca1498af943bcc08a6ec40475badc04816185c",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  ],
  // RM9.21 (was 8201953b)
  [
    "636f35917f05716b454b4b0308dedb69c65bb8df2aff15664f45bf089c229d60",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.arch",
  ],
  // RM9.21 (was a66a69f2)
  [
    "a78f77bebd0cf3090981056c232bd4e56f8c13ba4fa5123c4f680f0b9f49014f",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  ],
  // RM9.21 (was ea12e662)
  [
    "bc0dd820b9a4464d3f0c5d2d6ceeee1f2627da420824c8c5aa5d33617d692456",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  ],
  // RM9.21 (was 27d92477)
  [
    "fc8e9bf4401066f61b80967d8ba7c435b6f37a1df24220f8a00e030263bc2fb2",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  ],
  // RM9.21 (was 853e59c0)
  [
    "47bc5657559889faa5e3b6df84fac2efbf9e9a3166e9dfb839ad06a1aac00776",
    "cn-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.arch",
  ],
  // RM9.21 (was 9a317fde)
  [
    "d3f7e0e2cf7104620cc7aa138031e3f6aea00c0675568fdf4f99077f19aab2e4",
    "cn-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.good.arch",
  ],
  // RM9.21 (was 2f07bb62)
  [
    "89bce67e2966bfe23fc95e7007e51ba38a879bfa476a637ed3fc5709ad218b12",
    "cn-residential-advisory",
    "test/taste-corpus/r12-single-aspect.arch",
  ],
  // RM9.21 (was 0aec0340)
  [
    "d6c1b0e26927814fad38aa5355e67ab34ca7303ed64b149897b3ce4b06b359a7",
    "cn-residential-advisory",
    "test/taste-corpus/r12-single-aspect.good.arch",
  ],
  // RM9.21 (was 32504eab)
  [
    "c39401ac4ded35b1856e44ea70784a78af1351a4ff38bf2adf032536dd86a2ce",
    "cn-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.arch",
  ],
  // RM9.21 (was 47171f99)
  [
    "17e4cf6e67d532f0ec1ff4197ad0b1c3efbd601e929c363ad3602d7c901e8bc8",
    "cn-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.good.arch",
  ],
  // RM9.21 (was 831205c4)
  [
    "501a1941bcd5302c18b063a6dcb94b192b5cad471785937fe7305923c3e932d0",
    "cn-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.arch",
  ],
  // RM9.21 (was a3c45037)
  [
    "11624196527b2bb91040bfd8816bff392d15e7cf000986be54ef361c14c4e71c",
    "cn-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.good.arch",
  ],
  // RM9.21 (was 89bd19f7)
  [
    "831598a8cd0b1069eb9df23c18f0538202cd370b97e21bf09bcf84252a04c56b",
    "cn-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.arch",
  ],
  // RM9.21 (was 9c7871ff)
  [
    "23641bd884500329c9003c923e1d5068b79c98f2d73069a47eddb371e51ea29d",
    "cn-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.good.arch",
  ],
  // RM9.21 (was 7180ed49)
  [
    "f21bac4c064317120c6bde528085cbb0d22fb6bdd0400185cc736fe7865d1aca",
    "cn-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.arch",
  ],
  // RM9.21 (was 5952ddc3)
  [
    "37fb2d4ff0796b867e4a64a04301a1ddf4b70cd80b57d03140aad954d38d6c5f",
    "cn-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.good.arch",
  ],
  // RM9.21 (was fa636d67)
  [
    "97ca5bd28efdc2207996f25ddc18a985f64fc97e2202dda55dc011133a1d79cb",
    "cn-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.arch",
  ],
  // RM9.21 (was e348785b)
  [
    "6afddf58ff574f94f65d5ac501c86c388e5582ade20a75dd3ad2ef123860854a",
    "cn-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.good.arch",
  ],
  // RM9.21 (was 24a5ad7b)
  [
    "79aabcae42eeb2b6851b3a29972a12044882e231b94ccbd905779720b9ddb536",
    "cn-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.arch",
  ],
  // RM9.21 (was 3d4f1822)
  [
    "32e71528320253722a95105f5a628106d945a0529e4c1a44d6f709bd93c4e0a8",
    "cn-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.good.arch",
  ],
  // RM9.21 (was e187d420)
  [
    "5f9f1cbd366f82cfdb42fc22bcbbc067bcf957b4b9f7cccebe729a1fbe83b11c",
    "cn-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.arch",
  ],
  // RM9.21 (was 490c7ae6)
  [
    "43d26a7a65dae4b67a857ac275825441853a001b4177aee345be7c9143120b0e",
    "cn-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.good.arch",
  ],
  // RM9.21 (was 2380d84e)
  [
    "7ba51c2aec9e6e6db890ac0dd7c416f1ab6a136609717dc953ea513ee724643d",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.arch",
  ],
  // RM9.21 (was 8ac97e15)
  [
    "e6f1db22b404e7fb06afe5b55289daffa52b84d8024f09bcbc773f4a20577293",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.good.arch",
  ],
  // RM9.21 (was 31792029)
  [
    "d7e49094d31739d38134616c784dc36bfbfcdc7d4226517d36957b874d5c153d",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-living.arch",
  ],
  // RM9.21 (was e6e259ec)
  [
    "9b5803006b4072f18afeb17343fe686ae62990ceddad622af09a9261762a2bff",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-living.good.arch",
  ],
  // RM9.21 (new row)
  [
    "e6f1db22b404e7fb06afe5b55289daffa52b84d8024f09bcbc773f4a20577293",
    "cn-residential-advisory",
    "test/taste-corpus/r39-equal-bedrooms.arch",
  ],
  // RM9.21 (new row)
  [
    "0adff9d559426a07ab7d2bbe0eff67a8bdc68737e1488da6595c5920c975caa3",
    "cn-residential-advisory",
    "test/taste-corpus/r39-equal-bedrooms.good.arch",
  ],
  // RM9.21 (new row)
  [
    "14dbebba1882d4ecf0772a963e2422afc64d842509f74bb84d6444e6fde38c6b",
    "cn-residential-advisory",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.arch",
  ],
  // RM9.21 (new row)
  [
    "7a9a4da653cba2cd8b8cad1ee7da418813555e6c9e5c69b3a2a622c16be1aff5",
    "cn-residential-advisory",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.good.arch",
  ],
  // RM9.21 (was e14bff27)
  [
    "bf33b5b698646da5c7aba1ca90abf91583ed4b69b7a1b8f072de58ba6dc63fb8",
    "cn-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.arch",
  ],
  // RM9.21 (was e94e608a)
  [
    "84678e0445fb860b96768be686a055d2952c9b9a55634bb2a131fb99346826fa",
    "cn-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.good.arch",
  ],
  // RM9.21 (was 503f5ce1)
  [
    "d404e1522f2aa84c3ff450d5305d2e524d2ab667f08f01102f440ecc219cb403",
    "cn-residential-advisory",
    "test/taste-corpus/r7-small-window.arch",
  ],
  // RM9.21 (was ff3e6ee9)
  [
    "1b66586ea3af32026353eb385e7238171eaf0c2e18857ef4d432028b1f45e3be",
    "cn-residential-advisory",
    "test/taste-corpus/r7-small-window.good.arch",
  ],
  // RM9.21 (was ec9108fb)
  [
    "7d5011fa84e4b9a11138b76f8a9c57bb3882ed5fc408809fbe969337f7cdbeba",
    "cn-residential-advisory",
    "test/taste-corpus/r9-long-bedroom.arch",
  ],
  // RM9.21 (was 1e122575)
  [
    "9c7d8581f0273f9f91e952612f089c419c50adc7cb693227c46f597263e65500",
    "cn-residential-advisory",
    "test/taste-corpus/r9-long-bedroom.good.arch",
  ],
  // RM9.21 (was d1915d4d)
  [
    "e7f7562496f4d2a93258dcaebc9055c940539699db7bf173fbd45e4f540ccd39",
    "us-residential-advisory",
    "examples/accessible.arch",
  ],
  // RM9.21 (was e341b0ea)
  [
    "7e20c20f9607579af2ba57715c9bd1367c39fcbd771e1bed1543d46681ab4f92",
    "us-residential-advisory",
    "examples/aquarium.arch",
  ],
  // RM9.21 (was 56eb76ef)
  [
    "b3e9cec9042dafcc340b09150c6110bb2b433e6e0fdd483f17287018cc801434",
    "us-residential-advisory",
    "examples/attached.arch",
  ],
  // RM9.21 (was 081f3df5)
  [
    "bf23198bf5931bae712bf0f1f26d2697300e0f1b2c497941220b3ad3379e0fd2",
    "us-residential-advisory",
    "examples/bungalow.arch",
  ],
  // RM9.21 (was c6ecfca6)
  [
    "9fefc64d4c7153cc9241068088db4805a31c6037bc2d1226c8b079f7512ef884",
    "us-residential-advisory",
    "examples/classroom-block.arch",
  ],
  // RM9.21 (was c1f68cf8)
  [
    "279465a194a14e0d2c74ab77de8faadfd8f2be0b8753ac6b8c6e33492ed255f1",
    "us-residential-advisory",
    "examples/clinic.arch",
  ],
  // RM9.21 (was a828c547)
  [
    "1ee084c8cb9abf5c8e6ab54b61430b165a7fff2b8d5f739085069c03d7821476",
    "us-residential-advisory",
    "examples/corner-cafe.arch",
  ],
  // RM9.21 (was 391d7309)
  [
    "ab33af7470980cf8809fd88432a76eedc3c3c36e3377cd4833d449df9a157337",
    "us-residential-advisory",
    "examples/courtyard-family.arch",
  ],
  // RM9.21 (was 024055c8)
  [
    "2162d9f22645bf31919753fe87bf974a6e2c23bea7dbbc6233dc6d059cfa578e",
    "us-residential-advisory",
    "examples/courtyard-house.arch",
  ],
  // RM9.21 (was 700681e7)
  [
    "818ee39c4a1b4d9ade25492efd5cf91536c84fe19f8fa271f6b4fe938a6ccb5f",
    "us-residential-advisory",
    "examples/furnished-flat.arch",
  ],
  // RM9.21 (was 84e9a2ca)
  [
    "42d4fc06d916044ce29add6cb4d3d61badcfcdbdc41bc971a23a8f434ba93e54",
    "us-residential-advisory",
    "examples/gallery-l.arch",
  ],
  // RM9.21 (was 9f3c13e8)
  [
    "9fd70596df97939c65a6df17d0af3c94caa8b5573a90f005cd01027ecbb8780d",
    "us-residential-advisory",
    "examples/garden-house.arch",
  ],
  // RM9.21 (was 5f34f864)
  [
    "744750c5fcfde374edc4f7978b3f89543996fe6f53fda50a4b78212f05c6cfe2",
    "us-residential-advisory",
    "examples/garden-loft.arch",
  ],
  // RM9.21 (was 79092026)
  [
    "b3a6ba7366a40f8aee26e7313180096be8ec5a23e26329f68376ba509e96df4f",
    "us-residential-advisory",
    "examples/hexagon-pavilion.arch",
  ],
  // RM9.21 (was d4fc52d5)
  [
    "ec929cb6d25b7dd5a50693a7476e38459235c3b5607bcdb1b234dbc55a927051",
    "us-residential-advisory",
    "examples/hillside-villa.arch",
  ],
  // RM9.21 (was 654d7819)
  [
    "65f70f529c4ebee33c2fe68f92170c195651cc8625c629a4a11628471feb5dc7",
    "us-residential-advisory",
    "examples/imports.arch",
  ],
  // RM9.21 (was ae693f2a)
  [
    "1619bcf2fbc5adb7967469f568ea47a9809c17e9f84cb907af5c6a605eb8b5eb",
    "us-residential-advisory",
    "examples/knob-flat.arch",
  ],
  // RM9.21 (was 6136374f)
  [
    "cdd6b90d3c67d7d9b751bb451733386e572ee692a2fac9aca0c800a5346c50ae",
    "us-residential-advisory",
    "examples/laneway-house.arch",
  ],
  // RM9.21 (was d2d11a3d)
  [
    "15644deadfd739940de2ab9e3c70830c4aa13aa25ffcc36521c37a0ed6bcecce",
    "us-residential-advisory",
    "examples/library.arch",
  ],
  // RM9.21 (was 809da29a)
  [
    "7a4d6f540605ea0b5af35ba0d5795825e179176a31005a3efb54503e9da76c9e",
    "us-residential-advisory",
    "examples/materials.arch",
  ],
  // RM9.21 (was 47264806)
  [
    "450095412a0158470f7b0333f82b3333c6144ed48b755408b160c371157bbbf2",
    "us-residential-advisory",
    "examples/museum-wing.arch",
  ],
  // RM9.21 (was 978a87af)
  [
    "a35efa2b55a3cc52c9a291c01534fa6d2db40a78ad485cd0b9d9c9410bedb643",
    "us-residential-advisory",
    "examples/museum-wings.arch",
  ],
  // RM9.21 (was b6598627)
  [
    "56e1b0778bd04b8be50d3b644ab4dc925b42902eaf04803e85279e763e25a428",
    "us-residential-advisory",
    "examples/museum.arch",
  ],
  // RM9.21 (was 5391b9cf)
  [
    "cd60537b400617ea79f8cb1ac8793e14e7d70c5a430e8f3b75c3ce6e406eade8",
    "us-residential-advisory",
    "examples/one-room.arch",
  ],
  // RM9.21 (was 77b7eb09)
  [
    "ded01bab4d61fa58b2d2fe969295575a4d00231463fc74abb93958face49eb1e",
    "us-residential-advisory",
    "examples/parametric.arch",
  ],
  // RM9.21 (was 9af9e4ea)
  [
    "7775b0ee108c41d56f55da83635dcdef4804dcc71f40393f01c1da163f5ee8df",
    "us-residential-advisory",
    "examples/practice-office.arch",
  ],
  // RM9.21 (was c5f97696)
  [
    "b0120d167a8a7c5c03b862f5260c1e92598a3e32e08ea09ed5eafcacc366ec2a",
    "us-residential-advisory",
    "examples/relational.arch",
  ],
  // RM9.21 (was ebec5ed9)
  [
    "6608acfafe7b2e3244fef2bac1f62f6e589c130dcd676ceb5defe7ee75d6962c",
    "us-residential-advisory",
    "examples/remodel.arch",
  ],
  // RM9.21 (was 4db392d6)
  [
    "1719e40256721e4306bbccf89e227167f5a4864ecf6d141acd4ede0c67d15891",
    "us-residential-advisory",
    "examples/sheet-notes.arch",
  ],
  // RM9.21 (was 89968279)
  [
    "234bed39b52e976540d0aeea484333cd880c01eeb612e7db931aff89831020b8",
    "us-residential-advisory",
    "examples/studio.arch",
  ],
  // RM9.21 (was f2c7e6c9)
  [
    "06531cc7b94a972a24b69b845662d5defbb7f317702bb00c153b59a97a9bacc4",
    "us-residential-advisory",
    "examples/terrace-row.arch",
  ],
  // RM9.21 (was 8bfa7af5)
  [
    "f41bb298bcec2152ddb128de06fcc9ae506ea7fdc87618c1a8e24b26f2e4fbc2",
    "us-residential-advisory",
    "examples/themed.arch",
  ],
  // RM9.21 (was 61fe9c09)
  [
    "0c62c97928dc1e33072e276365187fafce09a3693a5211f1b9ee278d700a6b57",
    "us-residential-advisory",
    "examples/tiny-house.arch",
  ],
  // RM9.21 (was 18e09f9c)
  [
    "343def69004d9e9c2c1ca39aca76c66f4b324df11dd19d56d5d2c7175a86253b",
    "us-residential-advisory",
    "examples/townhouse.arch",
  ],
  // RM9.21 (was ffe990c0)
  [
    "cef3fc393c919ae9f10bc367cdac013699f9ae0b8de6a95929f4e87f04ec25bf",
    "us-residential-advisory",
    "examples/transit-hall.arch",
  ],
  // RM9.21 (was 2150b261)
  [
    "83e1e3231f59d28f15fb90808a4bdfe40eeadff2bc89fd781d4ed2e91b45839d",
    "us-residential-advisory",
    "examples/turning-stair.arch",
  ],
  // RM9.21 (was e27e1feb)
  [
    "bb9bd4e4e48d3276e0dde8f1cb5628ec52a220cef4f24c3eeb4c83f4d595113f",
    "us-residential-advisory",
    "examples/two-bed.arch",
  ],
  // RM9.21 (was 3b47ce16)
  [
    "73a22cd3435cec0498b8289c356e9569ae1974060135385bb75126870d0afa72",
    "us-residential-advisory",
    "examples/two-storey.arch",
  ],
  // RM9.21 (was 363ac596)
  [
    "fb9fee7da9029dca02ce3bc4b0ed5ab6f960dbc5c28298e01d77c9c486594d22",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.arch",
  ],
  // RM9.21 (was 363ac596)
  [
    "fb9fee7da9029dca02ce3bc4b0ed5ab6f960dbc5c28298e01d77c9c486594d22",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.clean.arch",
  ],
  // RM9.21 (was ef041738)
  [
    "446dbd65a88af69cafd7f9cf34f0e4af500db76f5c181270207324e51b0d47a3",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.arch",
  ],
  // RM9.21 (was 797da74a)
  [
    "02c0031451a31147b0547357f3c5397975af5be32749e3d7ded8a1f354da0d1a",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.clean.arch",
  ],
  // RM9.21 (was 41f00f74)
  [
    "6f823c008f39552f9289847d333fbfd6972541a9c463406dd8a65bc7cf279a1e",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.arch",
  ],
  // RM9.21 (was 324b990d)
  [
    "e241a1d5573653027b3423154d37771f752cbd0c246db660454e1ba245987adb",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.clean.arch",
  ],
  // RM9.21 (was 29608b2a)
  [
    "191fbef7df2c61d9b1ad1a4116ae3ef6c4915d63642f4287675344c88f65663e",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.arch",
  ],
  // RM9.21 (was f14a87b0)
  [
    "12823589f9de7896bcd9264d9d045052f4da7c976cddc8cf32b527066c6fccfe",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.clean.arch",
  ],
  // RM9.21 (was 02a64bc8)
  [
    "629b84c9a5478bcdef83175bf9222ca5592c194a7fc4823d83c90d8062cd7ecb",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.arch",
  ],
  // RM9.21 (was 934b57c1)
  [
    "a99e1eb61b74d84232a6418a0fad57475494b052d31e92cba334ebc399e6e645",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.clean.arch",
  ],
  // RM9.21 (was 303844b1)
  [
    "69858969ad6054641a5cfdb60ae0f161292ff51bea9322187d782e08ddb06e55",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.arch",
  ],
  // RM9.21 (was f783ebfd)
  [
    "fc7ca961af154f5bbd059a26fd1c7501fb42f5850dce922f6ea2479eb57c7954",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.clean.arch",
  ],
  // RM9.21 (was 9674edcd)
  [
    "73c3be21259a4f2b8dafbf63dc8f577342311e9bec8b87d37ad26494fc9e9a32",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.arch",
  ],
  // RM9.21 (was 049510ef)
  [
    "1d2fc7b4fe14a7cc588d6f7a09dee31bda0b36d4fbf695e5964c59ef9171afd6",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.clean.arch",
  ],
  // RM9.21 (was afabc13f)
  [
    "57aa3f60a4ad1251ace7af10a78f5053f7f35b99ae2e914658df83a393f4c143",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.arch",
  ],
  // RM9.21 (was e9b667fe)
  [
    "b59b2490ea61f9a83bb139209945fa272895745698de90301ebd9e460be65502",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.clean.arch",
  ],
  // RM9.21 (was b1ce3b09)
  [
    "05bb2fb93b6bde3d33eaf65832c0bf05c38e4bc0f4259b761486ea09ed3c8113",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.arch",
  ],
  // RM9.21 (was 3a205103)
  [
    "04ed57bc143700a8a5281929cf78e8ac8d62ca4aacaf516da6b2084bda30a401",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.clean.arch",
  ],
  // RM9.21 (was 28ea5b68)
  [
    "b30ba6a39b177ee43f0deabb9c71c4828a79182e108e59fb0db7955b9edcc343",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.arch",
  ],
  // RM9.21 (was 1c63e58e)
  [
    "9f149ac9b36db2e3b669c2cf10165478fef60543315d0f85ce84864fa8effbd6",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.clean.arch",
  ],
  // RM9.21 (was 8248a06a)
  [
    "7cca853136fb07af83ded994979c16ab8b3284510c4c20286e41d29295a64bab",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.arch",
  ],
  // RM9.21 (was dd736e9e)
  [
    "d4562740025177675ba8030694743fb12c46cf968f4a4d3c49e8a1aa82c57de7",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.clean.arch",
  ],
  // RM9.21 (was ee2a5c56)
  [
    "4f126034be5183a99c446ce82872660c638ad83b6785de1cef347da065c3a1e4",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.arch",
  ],
  // RM9.21 (was 76ef0497)
  [
    "dc33f6da2dd0cf9133684ef6ccb6c45e7ec3fce700d9e243552d009f3dc6e20d",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.clean.arch",
  ],
  // RM9.21 (was 0a5f32f5)
  [
    "c8443115aa7a442d34b755b3706c84e3a28c1682a2ade33e494fcf5c3045b5c7",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.arch",
  ],
  // RM9.21 (was 2d79b97d)
  [
    "df7c314c28a9faa33476fc56a36d545aab14c476c6463346446199f1db9ff356",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.clean.arch",
  ],
  // RM9.21 (was 87f482ac)
  [
    "69e9cf2d1a205a90914cb69c97c8ad02d37ef9f414fab32a60e2fe36b476b805",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.arch",
  ],
  // RM9.21 (was de8e0010)
  [
    "153eb3b2ba15c41d10d0444f416e5cb5d8a01599dd3240597d4dab0cf7cb3b98",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.clean.arch",
  ],
  // RM9.21 (was c5627569)
  [
    "40fd013626d8ec0c001897d2f71c4819d4b883b29c1e55ac3d60a12b3ae312bd",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.arch",
  ],
  // RM9.21 (was 0dffff89)
  [
    "e0b8d262c7988e306613eed432a0586f53007f27992e79336a6e6d86271d0019",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.clean.arch",
  ],
  // RM9.21 (was b459354b)
  [
    "1d5d0cc1f95f2ea3c64c166e0e893d7b7892afecd2db45e4fac3c42cfeac34d5",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.arch",
  ],
  // RM9.21 (was b459354b)
  [
    "1d5d0cc1f95f2ea3c64c166e0e893d7b7892afecd2db45e4fac3c42cfeac34d5",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.clean.arch",
  ],
  // RM9.21 (was 44efc9f5)
  [
    "3b41510bec1066f0526afc0df8a75976b96630cff56d1b5c3065ae5dff6d241e",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.arch",
  ],
  // RM9.21 (was 5770282b)
  [
    "c2ac46bff6d12f23fadbfd5dea23ec83a9324f7c8ab762b5c8fc0d03671ce6be",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.clean.arch",
  ],
  // RM9.21 (was d64126ca)
  [
    "7d351019175fa212ac0f9658d79090cfca4358f676f1b4077ef353db713e895f",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.arch",
  ],
  // RM9.21 (was 4e954258)
  [
    "110736dce5d2227700a8fceda65f3bcda90ea308fe39603a484ca1bf26d4a661",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.clean.arch",
  ],
  // RM9.21 (was 0107496d)
  [
    "94258d7a84cda757a44bdf1025c06103627a22770267051c5dfd1e53e58d72be",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.arch",
  ],
  // RM9.21 (was 72c269c4)
  [
    "d1cf2fe66e4e26b47ab61e150053d1b12c018767c16c76387c4d15ca5251ad8d",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.clean.arch",
  ],
  // RM9.21 (was 07f951c5)
  [
    "0073e218da8d6435d2601f431e65cfc33bbbf958435be232f7a6cf6d70140fab",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.arch",
  ],
  // RM9.21 (was 455caa18)
  [
    "56972ca21a0c4b7516690a0372408004aceee763da780b1d6f63b97c4cbc47f9",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.clean.arch",
  ],
  // RM9.21 (was d1ffec7c)
  [
    "b5bd2fffa3613c68cfd312a7796f2784f69dcdf5f5d3b999be89b3f7c6971a42",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.arch",
  ],
  // RM9.21 (was 933e9126)
  [
    "e14118fedb8aefe177920389118ccb2546cf915b6ec74a9c6d1e4e7ce5d23ed7",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.clean.arch",
  ],
  // RM9.21 (was 6e99a8ef)
  [
    "9301f5ff48878da709ac1b03d89473362ff0061c5ad5daa02b3a25b15a349137",
    "us-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.arch",
  ],
  // RM9.21 (was f4164964)
  [
    "6db753de3f70840cfb3c00ab0a923afd8b786588a7bd2ac68c7a02e7e829cc58",
    "us-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.clean.arch",
  ],
  // RM9.21 (was ad1ee0cd)
  [
    "dd48fd9a0de19d99968332eecac2132f28ba60d82c33583cf8d386baabaea2a5",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.arch",
  ],
  // RM9.21 (was effde93e)
  [
    "d42896d54dc7d2cdab3579d0267a9944f53aa53d0770bf10f7fbc6c2b2ac71d3",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.clean.arch",
  ],
  // RM9.21 (was 1f349561)
  [
    "fc18a13d9bb177bba08f5b0110f0af3f36786831675bb9ee80277eabd826f911",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.arch",
  ],
  // RM9.21 (was c7bd97e5)
  [
    "5dda55f20be773f5e11e063d23f56ee82b65c4d4964341c990f17e89e6eb101b",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.clean.arch",
  ],
  // RM9.21 (was 8cdce8ef)
  [
    "2ddfedb2b16ec14f661f6b913a29ecc6a098224ea068abb69a51e208839fa668",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.arch",
  ],
  // RM9.21 (was 55634915)
  [
    "029068be2d5f4556db45b72e105f88f12654e1155a2d584a9831ce20fc06f0ba",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.clean.arch",
  ],
  // RM9.21 (was 93ac43e2)
  [
    "a42cf3e496265a7828fb42a44933c9ad825ffabbfa7674ccfffd62f7dca626cc",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.arch",
  ],
  // RM9.21 (was af442aea)
  [
    "6f3a442b6d533ee71f58dde8aca98c7fa5297371c7afcd260a1dcb6b9dda9ea2",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.clean.arch",
  ],
  // RM9.21 (was af442aea)
  [
    "6f3a442b6d533ee71f58dde8aca98c7fa5297371c7afcd260a1dcb6b9dda9ea2",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.arch",
  ],
  // RM9.21 (was af442aea)
  [
    "6f3a442b6d533ee71f58dde8aca98c7fa5297371c7afcd260a1dcb6b9dda9ea2",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.clean.arch",
  ],
  // RM9.21 (was b2b6a3cb)
  [
    "dffcecb532401cd05afb4e0b87aef588b5971c906fe561a06fd3a5d8d9abc8eb",
    "us-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.arch",
  ],
  // RM9.21 (was 5efcd7bd)
  [
    "4e66bcbea425dcb59d098791a7bfc76536d70cd39679c4d131240054c767bdbe",
    "us-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.clean.arch",
  ],
  // RM9.21 (was bab233ba)
  [
    "262fb6d68a4cb092673b2a538de3bf6e8b83cee0ebf366f99b12426d811f020f",
    "us-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.arch",
  ],
  // RM9.21 (was 2a7ae8ec)
  [
    "5be8edf396e9da2f8a77742a23390da3ecae41a544084cfe69e9cde97464427a",
    "us-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.clean.arch",
  ],
  // RM9.21 (was 9b4c4718)
  [
    "2e6741cb2b0d069ec7f52d7684fdfcc1307bd2cd5bfb722a39c8a629f8377090",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.arch",
  ],
  // RM9.21 (was c0675038)
  [
    "dfa09f77cbb3b3fa11fec472e469670798de7c61feaea07da43bd18f78d34729",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.clean.arch",
  ],
  // RM9.21 (was ee6cfb55)
  [
    "b3b6f08377c6296b1535bd0fbea349713ed51a2f340ef8a6571f8d512a48a8cd",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.arch",
  ],
  // RM9.21 (was 3aec9214)
  [
    "d950d758355f0f7356bd059c77698ad996a8b84ddba2d65a7de4e98e5639e7a3",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.clean.arch",
  ],
  // RM9.21 (was 088fdf79)
  [
    "176918d980e98910cfad266aecddcb490513aac7f4d50b13863d880f7c6effb1",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.arch",
  ],
  // RM9.21 (was ca4625fe)
  [
    "9a874978d77778566e2bc3918b1bf676a4702333d0253cebd3b5741ca5f6145f",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.clean.arch",
  ],
  // RM9.21 (was f5cb7524)
  [
    "ddf3ebbdef5afa8dc7d7266a19cb770a146f82d03449d841e138ca2db93a119b",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.arch",
  ],
  // RM9.21 (was 59dc47d4)
  [
    "39c56de71ed06db48a931cf4f4dc2ac5b7147768d3ff35816b4ddf5f10501942",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.clean.arch",
  ],
  // RM9.21 (was c1fec755)
  [
    "662711d289a9d89f60e4a4a6e18f47a593ca63c8219f99a10f5a194c2aeec4aa",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.arch",
  ],
  // RM9.21 (was 59dc47d4)
  [
    "39c56de71ed06db48a931cf4f4dc2ac5b7147768d3ff35816b4ddf5f10501942",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.clean.arch",
  ],
  // RM9.21 (was 5b5d1d04)
  [
    "97633da92b6d560f02dd8bf4a18d25635fbc7c5871039c756a10225c365101a3",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.arch",
  ],
  // RM9.21 (was 59bb526a)
  [
    "43e9325e7841c965468ca220b29d93a06e0ae4b213767e578a9f3fa7e68d6655",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.clean.arch",
  ],
  // RM9.21 (was 783b758f)
  [
    "359f16ecaf4ec673e82fbebf451d4ed6ddc20c949be67e8428e6fef1f8bbc93e",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.arch",
  ],
  // RM9.21 (was 9e9a55df)
  [
    "50ec3145b0c79c6c2b1d1648b2df656add93996692c90cc4f3689971f53c15aa",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.clean.arch",
  ],
  // RM9.21 (was 7da5a523)
  [
    "007a5531ef4962eb564554d66dadce48e7a580c58d3e532fb981d7c98cfacb61",
    "us-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.arch",
  ],
  // RM9.21 (was 3d3617de)
  [
    "1ad02cfaf2fb912098ac96060f79908e7271c6a26dd9a29ec66e74d24672ad4b",
    "us-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.clean.arch",
  ],
  // RM9.21 (was 44fb6529)
  [
    "f98c7ee769c024a1b980613b5db2ed602181c9ea35d8c717d6e46cac1238adfa",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.arch",
  ],
  // RM9.21 (was 4056a0d1)
  [
    "cf4774f514f8dccb6ba8cfc7b02194033e72dd22a0b728dee73123790790037c",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.clean.arch",
  ],
  // RM9.21 (was f53bdc44)
  [
    "fbd61e6b346208835b508387f4bceb3e284edef0c39c4308ef7c2098ddeb0a97",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.arch",
  ],
  // RM9.21 (was 7df664c1)
  [
    "8f4aef2f20a366e3532346152cefdb613b5e176436749ddedc147066587d076b",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.clean.arch",
  ],
  // RM9.21 (was 2606a1a1)
  [
    "dbc9be36f6cae0fd4a41629857534b88e8ffde7ab81faf3e4ea048b8c80cf371",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.arch",
  ],
  // RM9.21 (was 41aa62ea)
  [
    "59a7a6393e796cdd1939c8d4a3eefdae222affee03771ae0a14a8ba886fd7cef",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.clean.arch",
  ],
  // RM9.21 (was 574b22d1)
  [
    "08345a4796c7af9794160398c07995929a2b489fd84138768485c16d1eec16bb",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.arch",
  ],
  // RM9.21 (was 64c08fc5)
  [
    "972ffa80ff5ff2e6697032a730f43d7f7e5b274c3a6724f8d754a28940fb742f",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.clean.arch",
  ],
  // RM9.21 (was b02a2553)
  [
    "18cde0ef59dc7f32049e2b7d3cbbe1816d4d77bb33958ea487f229fed7c07f20",
    "us-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.arch",
  ],
  // RM9.21 (was 59dc47d4)
  [
    "39c56de71ed06db48a931cf4f4dc2ac5b7147768d3ff35816b4ddf5f10501942",
    "us-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.clean.arch",
  ],
  // RM9.21 (was d32159b6)
  [
    "e7813e176d30047ff6bc53d2d1d5985e22a0bf8923834562e0024196358aa07d",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.arch",
  ],
  // RM9.21 (was b6cf8b29)
  [
    "50641e154ea2162b3420b19c0df3e53e01b1952aa9c5c3245044d4241659c663",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.clean.arch",
  ],
  // RM9.21 (was 23ed9291)
  [
    "83502c871f033b357c62f1cf263e8168aa6061b8a8a070a9077fe7a29c6f5cc6",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.arch",
  ],
  // RM9.21 (was 23ed9291)
  [
    "83502c871f033b357c62f1cf263e8168aa6061b8a8a070a9077fe7a29c6f5cc6",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.clean.arch",
  ],
  // RM9.21 (was ac915b0d)
  [
    "8c309a9867203b8d8cdf5a6c259fe17d26a81ae50fdd7304bec272383a942e74",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.arch",
  ],
  // RM9.21 (was ac915b0d)
  [
    "8c309a9867203b8d8cdf5a6c259fe17d26a81ae50fdd7304bec272383a942e74",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.clean.arch",
  ],
  // RM9.21 (was 9740e741)
  [
    "acbd89c1b6a82236d315b2be701c7090b79d927884ae842451a5ef942ccfe909",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.arch",
  ],
  // RM9.21 (was 9740e741)
  [
    "acbd89c1b6a82236d315b2be701c7090b79d927884ae842451a5ef942ccfe909",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.clean.arch",
  ],
  // RM9.21 (was 1957a613)
  [
    "2310814c8185d8f03603e4242d7515e650dba4d42cfd094fa2ddd5564def6ebe",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.arch",
  ],
  // RM9.21 (was 6da54ff5)
  [
    "16e653103f2b3f6ed2c2320c7b3a922d33a825d8b41d822d8ac4209db6405468",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.clean.arch",
  ],
  // RM9.21 (was f298146b)
  [
    "e7daa0254fe364ced8e5e5441e28fc46e41617bb88889da7e46dee4f92dfe30b",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.arch",
  ],
  // RM9.21 (was 0746524d)
  [
    "d489637f91a35201299ebbda904ef6af6817399247cde6c7b11eda3b09b399d1",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.clean.arch",
  ],
  // RM9.21 (was 5bc56890)
  [
    "a64fcf8c9f13bb4246400f1b8b814d15435c7af53c9a155c7cb7622220a884dc",
    "us-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.arch",
  ],
  // RM9.21 (was 80d765ce)
  [
    "447bb4aa6c202c54086a09284c301d7fd441d9a224f284714b3f15aab7969453",
    "us-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.clean.arch",
  ],
  // RM9.21 (was 70298496)
  [
    "566d9731bdd0bf6b00bcba248de4b32b939d932705397322be513d745d735332",
    "us-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.arch",
  ],
  // RM9.21 (was 0dc14b90)
  [
    "442aa6347b0098d8d9151fa5475410a0e109eb99115481b841a527849d75fd9d",
    "us-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.clean.arch",
  ],
  // RM9.21 (was 6760fde6)
  [
    "3276a9712e85b486a5c421e14bddb7b11ec0fac59dce7a14aa3fe109b393a30d",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.arch",
  ],
  // RM9.21 (was b119a116)
  [
    "6e48476ba3ba00829ca8e2c985b7f20ee4b33972ca1787d167206c58c3c37014",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.clean.arch",
  ],
  // RM9.21 (was a9d75c96)
  [
    "f64e92ac18fd7f690e8d7b5e15c9d807a63bc78d371d932ce2e2d8b4fc7ba034",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.arch",
  ],
  // RM9.21 (was 802b7a3c)
  [
    "1094f9b1e87144c78781e15508d27f82cb6c7c652ff1b0e5d008090ba2b92e6c",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.clean.arch",
  ],
  // RM9.21 (was b9f74580)
  [
    "f75705e5f9a609106c9347300f010c373fc45632ae79d33c438bbc7972b64f26",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.arch",
  ],
  // RM9.21 (was 881732bf)
  [
    "404926e1aa8bb6530795f30fc546d91435197cf94944163920980dd810465937",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.clean.arch",
  ],
  // RM9.21 (was ce132198)
  [
    "aadfec419ac9f9a215f7eedbfdaf949fef3a9cb216ea23582fdc0303ede06704",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.arch",
  ],
  // RM9.21 (was b5cb22dd)
  [
    "eb077b8792966799dc5395a9b6ee428c6c928580b1060a7b8e650f34d31da647",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.clean.arch",
  ],
  // RM9.21 (was a3be1d73)
  [
    "90adaa348431163001cca2df90dca437baf766cd8ec74ff266555583a9a9b06d",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.arch",
  ],
  // RM9.21 (was f59f585f)
  [
    "ba170da74919daa55f98bb63ebb1e6b1c22ffb85dc7ff0d120ccf07a6daf8e87",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.clean.arch",
  ],
  // RM9.21 (was 81e8ad54)
  [
    "3a270d0b4dd28d429a7892bc43f37f91470296121ce718b35fb43dfd3a8ead1d",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.arch",
  ],
  // RM9.21 (was fdcb9bf7)
  [
    "8be4ea8c61dd0b481a283fed77e7efc06fd9b69cb17ebbca834d731f6b72a59c",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.clean.arch",
  ],
  // RM9.21 (was a71fada0)
  [
    "9d61ceedbb5cdd34d5b6541a8337b8f46b1c36f8ec84e68c04b187d0111ddf55",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.arch",
  ],
  // RM9.21 (was 021174d7)
  [
    "cc55df1140de2b5439e5b3d48bae77b089cb91975b91ae7ec7b9630d8643f6f0",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.clean.arch",
  ],
  // RM9.21 (was 2ed86701)
  [
    "21b711b3363b30d861bad944ef95ad0312d2ae5124b06361668a3440141756b7",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.arch",
  ],
  // RM9.21 (was f4d5e8e3)
  [
    "8836317e14f8e15b160cbe76fa998aed55a0722eb76470ac874e602d14031597",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.clean.arch",
  ],
  // RM9.21 (was c13c3cc9)
  [
    "4662d152e0bc9f59eef02e018ff40db6adf7195b59e931b93cee0876e206a520",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.arch",
  ],
  // RM9.21 (was 56b73cf8)
  [
    "ffe9f3cfdc5e30069a0811f31c6c01cdc94b26272ddeba20cd6e03c830dcc15a",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.clean.arch",
  ],
  // RM9.21 (was 0039c2da)
  [
    "35d418cac4d9f32f2bd95b4814c608a67b612ff85bd27180d98bba6266bfa2a2",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.arch",
  ],
  // RM9.21 (was 906e4a85)
  [
    "5ae8028c2716f0882da254fe159661a56e0e7b5341772b55fbd4e8dd5d3c11a8",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.clean.arch",
  ],
  // RM9.21 (was f285c68d)
  [
    "e34576012b13b69e0a00162302a832d7082180d213bcf9de9322d5328974253b",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.arch",
  ],
  // RM9.21 (was d5e0d623)
  [
    "f2163110715a54062036ca5452cfdde18199e76e8a725721bed6e4a76ac63477",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.clean.arch",
  ],
  // RM9.21 (was 363ac596)
  [
    "fb9fee7da9029dca02ce3bc4b0ed5ab6f960dbc5c28298e01d77c9c486594d22",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.arch",
  ],
  // RM9.21 (was f64730a0)
  [
    "07ddcbe3b1d402c6d9f66b4a7ea913d2d198b92676ab9e2b520827e219ce39c8",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.clean.arch",
  ],
  // RM9.21 (was 0bc98ede)
  [
    "80e1841631ed8631430bdcf888f6cd48c7b5abee77a954378d35478732b6565e",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.arch",
  ],
  // RM9.21 (was 05dd7403)
  [
    "fc8acb7d12a7c5ef2b146ff31089cec1f448989fcb662c784b8cd65cd73e8af5",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.clean.arch",
  ],
  // RM9.21 (was 0d98b108)
  [
    "b504814e3c59df37bd3b02df6f39cf505f5ede8e70ce72af751b9766b6e09b83",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.arch",
  ],
  // RM9.21 (was a28cb4ee)
  [
    "ca2962ad2069900c115c56e38d175eccf73b2e659d418d7490eb8784914ac63f",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.clean.arch",
  ],
  // RM9.21 (was aba0c203)
  [
    "4097fdb57861249f4ae81737ac4415edc06b4bfec88b13c7e09b59fe92179d42",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.arch",
  ],
  // RM9.21 (was 444131d4)
  [
    "0e43c951d8325e072dc8b2eea1373d81bf2952186804f7ce932b7efa059baae3",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.clean.arch",
  ],
  // RM9.21 (was a9a6da85)
  [
    "95f6bd597f35f90fbc4b4f9cc23b30bcd34052434529d9f49a607241b9efdd5e",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.arch",
  ],
  // RM9.21 (was 173fc286)
  [
    "737caa940804ec027803dda77ea66787705684d98e878a601382639f6509f0dc",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.clean.arch",
  ],
  // RM9.21 (was b2c0b026)
  [
    "35641a09bafa8b9c44c9a54105e0507c9896fb7a522399ac7b4baf223c7e1a1f",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.arch",
  ],
  // RM9.21 (was e43b4379)
  [
    "f95dfd5266c77cc11c9056dab99c256d6a8acc8ab867ea067f727e9c0d17ed14",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.clean.arch",
  ],
  // RM9.21 (was a4b45ca5)
  [
    "f08ac8c9746ec7aad05592cb6e59cd1eea436407bfc770a8e77e3176a5325464",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.arch",
  ],
  // RM9.21 (was 619f08d9)
  [
    "0636f83a097e3995da2089b1e0feecddfc3e2e93c73899bb13e4a740d2f0d84f",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.clean.arch",
  ],
  // RM9.21 (was 6d4d8dd6)
  [
    "1dd43f6b9f7873a44f643c8394660f9b9944e7de15e2179c9261e2f7b9a0af53",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.arch",
  ],
  // RM9.21 (was aa75da7f)
  [
    "de901f2f45383c41d563317e45d3400dc30262befbeed054acbb0eaef42b7e49",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.clean.arch",
  ],
  // RM9.21 (was 494697d1)
  [
    "e6e8aca5e9cced1435fa4cf2ea2d5dd1f9a2066a8764a2944cb719697eb8eb6c",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.arch",
  ],
  // RM9.21 (was 532441e2)
  [
    "71550b34a288ef379ae37a91bf7995e1b19af2b5d279de7659204849d13b11b6",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.clean.arch",
  ],
  // RM9.21 (was 9bdb2831)
  [
    "c6095fee9bec731e2c55d7986c88e437fe9e1b0e0fa074d3954241d952bdc5ba",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.arch",
  ],
  // RM9.21 (was 8ccd42b1)
  [
    "a637b41d029257e1df56bee8ebd1386532219841cfa9f598fb237f22aaa6b275",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.clean.arch",
  ],
  // RM9.21 (was a031f4ab)
  [
    "75619a98b32dd034ffaab43a0798b21aeea9c7cc36954a3fefa01d4150f1c272",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.arch",
  ],
  // RM9.21 (was 59e3a74f)
  [
    "114ecc124fe3ef62eb7c38f6f819089d1c4847a0305c0811087f0ebdf850bb9b",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was 6db50984)
  [
    "9711b066c064d2b244b7b3720c75352b921c7e62de10ececba03413dc8e3ae89",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.arch",
  ],
  // RM9.21 (was c4376de7)
  [
    "f2a608313ecf2745d561dea05a98e3a2309d7bd9cfcaa082b6f45f2f8094688e",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was 19f26a5a)
  [
    "558435b6f8bada45517896a1040ad73fea957ba50dbc271cdba6860dd6aa8dd4",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.arch",
  ],
  // RM9.21 (was 1a2b7cb0)
  [
    "e99196dd8bfc6ab4cfac076de9bac2bb4c34eecace6d5d138c148932f6c00376",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.clean.arch",
  ],
  // RM9.21 (was 0272a4c7)
  [
    "e92eb217cdc551cb6ee66256c671183db4ab1b3f95f02c9415eef32ec0406d34",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.arch",
  ],
  // RM9.21 (was 0fd5031f)
  [
    "159744c122d39726ada9e75dfb4db18b091603eefaa92badeb8d9ec3352fd775",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.clean.arch",
  ],
  // RM9.21 (was 8d53abb7)
  [
    "70aa18520b535d591f762e36192e40061122c44a8f7eaddbed0ba811c5f21f49",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.arch",
  ],
  // RM9.21 (was b8386d00)
  [
    "fed24d8e7f5a8a36f271da2954336cf17f7d57292352e519b4e0b8d1461647dd",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.clean.arch",
  ],
  // RM9.21 (was 74b3c2f3)
  [
    "9e48e6a03ae9785fe9e4e1e803f9bf4c38360a3b2b5b5d45c00e73dfef37e274",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.arch",
  ],
  // RM9.21 (was 740e25d3)
  [
    "63942d6aae697c3467ebadcf74146e7513d5a90ea4fd235849982c3ff123d2e4",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.clean.arch",
  ],
  // RM9.21 (was be1496e5)
  [
    "0cda32c638b213a4bfac1fb3a8d6929cd7426ea4bb21b4dba42313fd49aa2c3a",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.arch",
  ],
  // RM9.21 (was d5cde367)
  [
    "3ac47baf3af55a0b6c55942698e53a2f2e0f0e035367c6fb33ff46a7fd68d980",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.clean.arch",
  ],
  // RM9.21 (was 38c8390b)
  [
    "f9fc9ec4b2f2c715afae32902e41b61f5f3b49b44131f588291e8a7572f568eb",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.arch",
  ],
  // RM9.21 (was f8907743)
  [
    "7a60b2beb2d76691193c6156b55315720e449a17c1080ba43aa884c6a72a9b97",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.clean.arch",
  ],
  // RM9.21 (was e6b1e074)
  [
    "7f4b70171f2a33c64ad196960a7e6a99ed1aa40b09a82911be0b9956890cb787",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.arch",
  ],
  // RM9.21 (was 95d6b27e)
  [
    "3502ad3a06917e4b23218347f38404a4becdaa47d300ee5c3db03a25b9e748f7",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.clean.arch",
  ],
  // RM9.21 (was 093a4b25)
  [
    "79d09344e0354b72dd04f35694a58b983d854744c89e44aca9aa85e641cae913",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.arch",
  ],
  // RM9.21 (was f8907743)
  [
    "7a60b2beb2d76691193c6156b55315720e449a17c1080ba43aa884c6a72a9b97",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.clean.arch",
  ],
  // RM9.21 (was 5aa8ab9e)
  [
    "779d11310abd06f745e671656e36a107dc81c1b2bec7474175d546f93ed18579",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.arch",
  ],
  // RM9.21 (was c207a369)
  [
    "cc1bd39a042ec9e18ce92c8a31f3b932b26360edef4a3d5a15fd730fc81b1286",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.clean.arch",
  ],
  // RM9.21 (was c9934a89)
  [
    "03bbc9c64c0fa104f3c3eb14c5b97acf5f9bd5d22126d2ab87f9d9d9aac1782c",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.arch",
  ],
  // RM9.21 (was de5e6dc6)
  [
    "37e90553d1d7c48989743b13f6cb612fc93326a37253701561b172fea6be9701",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.clean.arch",
  ],
  // RM9.21 (was 5b88cd74)
  [
    "8501d91adbc1a463c1e18ae6f309ab986c0baa50d4866d7cbe29534d2073e97d",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.arch",
  ],
  // RM9.21 (was f8907743)
  [
    "7a60b2beb2d76691193c6156b55315720e449a17c1080ba43aa884c6a72a9b97",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.clean.arch",
  ],
  // RM9.21 (was c61a3768)
  [
    "7cc6cd8897db8e671ac9ef9cb6e981125365353713d3d75ea921139ac756e6d6",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.arch",
  ],
  // RM9.21 (was 0210424c)
  [
    "87757217d2d73ef302de79025e2f66f31a6b93c35d53d0f12576c819b08799bc",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.clean.arch",
  ],
  // RM9.21 (was 0b0366c3)
  [
    "56e99912e7a3dbbb35890259d357b6eedefaea6da5a619dd03ac9fa399006d76",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.arch",
  ],
  // RM9.21 (was 57f97bf7)
  [
    "a3a1c7d81f048630c743432c87a223c75adb45c7ab137694f6df36446bd2a181",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  ],
  // RM9.21 (was 99bab858)
  [
    "893520a2e2d1fe83df73a75478bbd2a41e679d210e640bae48cce2b1597ee08d",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.arch",
  ],
  // RM9.21 (was d5350ae3)
  [
    "f1358e3e06c147824c917696f8f896b494613b9bcc269717298c527e59932ff5",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  ],
  // RM9.21 (was 01e6a1ac)
  [
    "3d6137245ad2d5f2886fda8611a5f3a4373315410f2bc0fee758918969d44f8a",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  ],
  // RM9.21 (was 02bd3c0b)
  [
    "08f9ad9f439e56acda9f467d6f4d9fcfaa50ae378a81d214a7f91f120cb2db09",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.clean.arch",
  ],
  // RM9.21 (was e7666da1)
  [
    "9ca0ba349de7bcbf6deead43673482ccc1f05a8a4a2e6803af4d3cf2051fce6e",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.arch",
  ],
  // RM9.21 (was 59dc47d4)
  [
    "39c56de71ed06db48a931cf4f4dc2ac5b7147768d3ff35816b4ddf5f10501942",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.clean.arch",
  ],
  // RM9.21 (was 1b488912)
  [
    "200afc561951c78c9e4289dfe12888909ef695021d28702841d89a5371652884",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.arch",
  ],
  // RM9.21 (was b3bf9b08)
  [
    "df1293797b6e17dd7ec2fb9fccf732c2d2e018d01afc69bc19ff6b4c1ffbdc75",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.clean.arch",
  ],
  // RM9.21 (was a7570171)
  [
    "1a2310c177ddb9f736b81fa65f7df15c876efb49c249dda924a3af4685f794fd",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.arch",
  ],
  // RM9.21 (was 816609de)
  [
    "84ae102498a1513a47690032732993a91ecd7e5b793ce305c18b996cc6a2f5e2",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.clean.arch",
  ],
  // RM9.21 (was 27345e0e)
  [
    "e2a956686672ad37e47bf1a007ad5f5091ad885ebca94c913f07f946412be51f",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.arch",
  ],
  // RM9.21 (was b5636705)
  [
    "029d23ab5bfd10ce5075620fb80aaff9097f2d448071df458e1079b42aec7b3c",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.clean.arch",
  ],
  // RM9.21 (was 50ea42fa)
  [
    "e23ce7012043f6d4dca43940b744601c345d04fe4b9c1e215dd4d5d4cf3ed6b3",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch",
  ],
  // RM9.21 (was b3bf9b08)
  [
    "df1293797b6e17dd7ec2fb9fccf732c2d2e018d01afc69bc19ff6b4c1ffbdc75",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch",
  ],
  // RM9.21 (was c75b5273)
  [
    "5e6df929ff1cc68ac6ef0caf2f4a19995051442b00ff632a9f5c10c1734f4de9",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.arch",
  ],
  // RM9.21 (was b9e6d5fb)
  [
    "068d370ec307dc2e0e2f980fa708ca79b39be5303bac05245b60193c286982ea",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  ],
  // RM9.21 (was a027688f)
  [
    "50f247d33224e4ce32f86fc8d33d7ab1038c23224c93bef5268e1797c1baf879",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  ],
  // RM9.21 (was 675efb6c)
  [
    "8c85c273005c195ddd00dc5c2560716cd72d68c2b47054e4c3e757fefd8d4190",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  ],
  // RM9.21 (was 6400bab0)
  [
    "f7856ba4a7fff2844fba8c47b864ca4aa9625267da2e4f6d9a1acf474fa9c3f6",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.arch",
  ],
  // RM9.21 (was 8147c38a)
  [
    "3c45528a23c1255009dfbed26ac4c5b7f7785b3959b3eb322e6256a5b0275c80",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  ],
  // RM9.21 (was 0a12fcd9)
  [
    "6f1c72108d7e255359dbf5a16579a9db3d4b6462b30889253e7306267f7700ac",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  ],
  // RM9.21 (was 84115946)
  [
    "4d0a27c021415e75255a05171fd3975aee477de0653dd557b47c2ac8794a590b",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  ],
  // RM9.21 (was e9318466)
  [
    "c5a032e4f6c29cab86f96e7d12e93737286f495351ae842fa4a95e6ed9d4afc6",
    "us-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.arch",
  ],
  // RM9.21 (was eaf96e97)
  [
    "40356fa228cf888092f2a61983bdbe4173141d253a0c99bbc1dd2c760772b833",
    "us-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.good.arch",
  ],
  // RM9.21 (was 98cd4935)
  [
    "c2a05bc41ed0878a1e1b33c278a1c96f06aa83c502fd453386964a2a14782960",
    "us-residential-advisory",
    "test/taste-corpus/r12-single-aspect.arch",
  ],
  // RM9.21 (was fc9b0b0e)
  [
    "54dd889ba196f1c244f407dc54e80c38baf146397f24820a508dbd95c53dbfd3",
    "us-residential-advisory",
    "test/taste-corpus/r12-single-aspect.good.arch",
  ],
  // RM9.21 (was a684d90f)
  [
    "ed9dae113c06b24a564ae0e2af454b5f055085fa8c66f6fc5d4021468753f827",
    "us-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.arch",
  ],
  // RM9.21 (was f26e2381)
  [
    "e269297ae79623ede077ddf41437232d16e7c518ff75a0a0a4314d36b198847b",
    "us-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.good.arch",
  ],
  // RM9.21 (was 79cbc113)
  [
    "b958e6da73a06a5d6c060d06a939f5cd9f635e0bac009904582bf0fcd3ede728",
    "us-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.arch",
  ],
  // RM9.21 (was 35722c61)
  [
    "60a382eda9c582c2152441f970151821d70ceef59d5355d52558486fbb15e324",
    "us-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.good.arch",
  ],
  // RM9.21 (was c05ba9f8)
  [
    "6d8a542d5c640c59296dffd589661c39901b4086ed7ea3c9e3242e98dae1eaeb",
    "us-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.arch",
  ],
  // RM9.21 (was 8007cfe2)
  [
    "16057e311fcd585e7c55aeab4decf389e19420b5319df3f4cf7ac73c569ba6f8",
    "us-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.good.arch",
  ],
  // RM9.21 (was d81c23ac)
  [
    "aa6b667e5c3b5e15aedb9fbfc3e5a308443ea5619250c04eb88356f15b8afc80",
    "us-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.arch",
  ],
  // RM9.21 (was ba6f1d02)
  [
    "62c141d62e10a9101cfd469b9b6b3ea50a4a1309e28180c6ef08181c83689630",
    "us-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.good.arch",
  ],
  // RM9.21 (was 1649bb9e)
  [
    "50456aba8d76c7b6a3e56ff007d66695de3328050e61ea925556dcf47d445d0e",
    "us-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.arch",
  ],
  // RM9.21 (was b1e8ff42)
  [
    "23be29986a3eb35ef6c7270c8cf7ed2c9d4815361afabab003699cea6a6df05b",
    "us-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.good.arch",
  ],
  // RM9.21 (was 99219aa6)
  [
    "b461f8762ba339b3c7629a7d4e63ef4baa1efe9322a82f685a207e3c6c56c6db",
    "us-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.arch",
  ],
  // RM9.21 (was 142d8db1)
  [
    "683ae92ecd0519c8c114f171c31fa9f52bdc8dd5889efca3f06aadc6f63bc410",
    "us-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.good.arch",
  ],
  // RM9.21 (was b2bbc27f)
  [
    "75a35cf40aefe82caae35a4e45b5c3398fa0f5849318cae03ab7595fce4abfd6",
    "us-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.arch",
  ],
  // RM9.21 (was 386793c4)
  [
    "c4852f6695ff280efdb1c8ef06daba49797fe5200bf269cbe11045471756f015",
    "us-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.good.arch",
  ],
  // RM9.21 (was 2e477f55)
  [
    "12653498c8bba4e5ce2227e5944297853022329bd5dc02bda9f9f38520a8e6d7",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.arch",
  ],
  // RM9.21 (was 4e141605)
  [
    "621cbaec67f5f7fe2248b5cf6847a517ceaacd72e1a4da8a52553f4318e24ce0",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.good.arch",
  ],
  // RM9.21 (was 95389045)
  [
    "274c760e07465f89fefbd50dd448d27ae6ddcaa2145b3ea778be6a1955a6d24e",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-living.arch",
  ],
  // RM9.21 (was e1846187)
  [
    "df9a47032290f33af73ce580fb5092324f275429f462bc7f84b5c2ed7fbb261d",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-living.good.arch",
  ],
  // RM9.21 (new row)
  [
    "621cbaec67f5f7fe2248b5cf6847a517ceaacd72e1a4da8a52553f4318e24ce0",
    "us-residential-advisory",
    "test/taste-corpus/r39-equal-bedrooms.arch",
  ],
  // RM9.21 (new row)
  [
    "a72380164252c1973f8d359b12f50a542050c1fdf545f890e9d9909c81bd70f2",
    "us-residential-advisory",
    "test/taste-corpus/r39-equal-bedrooms.good.arch",
  ],
  // RM9.21 (new row)
  [
    "812ddb335c718fbcbdd6306d6e3ab16c1ca97dcb35583fd8c176f90be8f5fa64",
    "us-residential-advisory",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.arch",
  ],
  // RM9.21 (new row)
  [
    "2e58a150fe69e9702ba475945b3d47bdd970829661341758702cf807a27e506c",
    "us-residential-advisory",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.good.arch",
  ],
  // RM9.21 (was ec1272a1)
  [
    "f1e7dfb660daeffb7792be8818b2c312f696f5766377c10c6a6ca1cfe6a2640e",
    "us-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.arch",
  ],
  // RM9.21 (was 52753db0)
  [
    "d0b3266d38e5a20c5fad613cd77974ecc502f5c3e6cc05e25f2e5b1cc1e2911f",
    "us-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.good.arch",
  ],
  // RM9.21 (was 87215ea2)
  [
    "d529ab2c544cb9cddd0fd4073a54837f8b4ee1bf73936e164ee2bec8c546d12c",
    "us-residential-advisory",
    "test/taste-corpus/r7-small-window.arch",
  ],
  // RM9.21 (was 2c77b8fe)
  [
    "03316d1117409a42c96ee8f198038ad81a5dfbc951c2b5e0e33c47b37eeb1512",
    "us-residential-advisory",
    "test/taste-corpus/r7-small-window.good.arch",
  ],
  // RM9.21 (was 411bb0a0)
  [
    "23a56629f873958deb22ecfac5aa09bd72825e7cb474f8feb32c4c42d8de0dd4",
    "us-residential-advisory",
    "test/taste-corpus/r9-long-bedroom.arch",
  ],
  // RM9.21 (was a5e84691)
  [
    "631b18f75e20824a7addae429bb4777ef38568f9832cacf6860e7f5dada0ee0c",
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
