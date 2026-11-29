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
 */

import { describe, expect, it } from "vitest";
import { LINT_PROFILES, lint, TASTE_PROFILE_NAMES, TASTE_PROFILES, taste } from "../src/index.js";
import { TASTE_SOURCES, TASTE_WORLD, tasteDigest } from "./helpers/taste-sources.js";

/** The taste profile pinned by an equivalence law instead of a block (see the header). */
const UK_INHERITS = "uk-residential-advisory";

const TABLE: ReadonlyArray<[string, string, string]> = [
  // RM9.21 (was 68bec9ae)
  ["5274ffa44415a985005d75d929a8aa185798fe0704772f2ccce68f010dce5679", "generic", "examples/accessible.arch"],
  // RM9.21 (was 921bfeb2)
  ["9af6098473db203bcac109aa46e74f286373a81e15194791cce03ca5272ab3ab", "generic", "examples/aquarium.arch"],
  // RM9.21 (was a27b184d)
  ["ffa13c5d55a12a56644461e612ee0982b8c91fbd1a190a5a3e169c7f386e2c83", "generic", "examples/attached.arch"],
  // RM9.21 (was cdef3b5d)
  ["acc3d9dca11522989b2837dba4d8ed837efc377a4ed3749e7cad33c080c663b6", "generic", "examples/bungalow.arch"],
  // RM9.21 (was 93695190)
  ["334f2a52cf4555432b669cfda829a7c918aacae8a175be99780dae7261d4ded8", "generic", "examples/classroom-block.arch"],
  // RM9.21 (was 3bd8e2b6)
  ["0ce0a20a28bb597f5b33b36ae2aa689b66b0a50134c0c3e79f332ebcfa928125", "generic", "examples/clinic.arch"],
  // RM9.21 (was b4f029cb)
  ["69fb362e0f5b1ccc7e3941a59dea18eac6907f491267174de62d17f4853a4d40", "generic", "examples/corner-cafe.arch"],
  // RM9.21 (was 4608a8e2)
  ["a422b19e8f1503fb9c9ce28d97212d2696accc1dfb8a47fc41400f0519cce4d7", "generic", "examples/courtyard-family.arch"],
  // RM9.21 (was bf7e7dcc)
  ["616455fb96faa912fe29fd4ed9ffc929fbcf1ae75ddde41052dea399fe5977da", "generic", "examples/courtyard-house.arch"],
  // RM9.21 (was 4129a5ea)
  ["606c10b0253ffe6c9d9682dd7f14a8df40d5b711f85729b07305d9b45adc5663", "generic", "examples/furnished-flat.arch"],
  // RM9.21 (was a990cccb)
  ["16e332ef7a809564115412c8bfd9f737c9f6e18bfce478133acfd918b318e770", "generic", "examples/gallery-l.arch"],
  // RM9.21 (was a68e8620)
  ["c3b651592d374b5b2522af9086ee3431a42a9fbd87a03707b11d9962c8d747c6", "generic", "examples/garden-house.arch"],
  // RM9.21 (was d4a2e590)
  ["04cd7a59e5d91aa216fe01108ada4650a75ba3b1ded4e8492b9dd0fa7934e326", "generic", "examples/garden-loft.arch"],
  // RM9.21 (was c5be8c8f)
  ["bf839927755b3bcb5da1fe44eac24c4028e195dd5b80d7fc38e45439ce052fc4", "generic", "examples/hexagon-pavilion.arch"],
  // RM9.21 (was bf52c1d6)
  ["09c983f0c2b1066dd4b47a7cdf9278b6b3040f1c8f66cff089b40c9fe1ce0259", "generic", "examples/hillside-villa.arch"],
  // RM9.21 (was c3ef0fdc)
  ["443aa54ab01ff28ecb18c71d18d72b0197fb795bb64dab655153cb9e61b613cc", "generic", "examples/imports.arch"],
  // RM9.21 (was 6773eab8)
  ["2d49d13c6c9915d0892844fdac3d13177af59cf0252cb547028cf0ae3e347369", "generic", "examples/knob-flat.arch"],
  // RM9.21 (was c523d09f)
  ["12156290c2cf68ae2030511886a2876a8345e4461e2b4a91547ad121ace81975", "generic", "examples/laneway-house.arch"],
  // RM9.21 (was 7f671ad4)
  ["ff7a4a82d28c319ad9c3c46997d56b595cb5d116a0c49394205296e407a63551", "generic", "examples/library.arch"],
  // RM9.21 (was 9c4a6d64)
  ["413efa211e103b0b10539f8468d97b9402c34482e1db56fa28407d0ee4ed1532", "generic", "examples/materials.arch"],
  // RM9.21 (was 1213255e)
  ["ac4e8829d128f296b42885334a3f95a3785669214bb9285ec20ad5bb2786ac15", "generic", "examples/museum-wing.arch"],
  // RM9.21 (was 58b3149e)
  ["4a48f752dfd9104df40bdf5f2170d7ff0bc9a808c5a9760b4cab8586f649815b", "generic", "examples/museum-wings.arch"],
  // RM9.21 (was 74039a4c)
  ["a52fd467a50b3ce2b0e890bab7f97082fea6c44fcf080ba19a3eab9c207fb8ff", "generic", "examples/museum.arch"],
  // RM9.21 (was 40d6ca43)
  ["a4a92fcda874b3e0b16b5abf4f97138c6718e293c35b7bfbe19c074cc1e30df2", "generic", "examples/one-room.arch"],
  // RM9.21 (was 8df92ca4)
  ["651eb88f1a628266de8f8b9f92bbcd2ef66d920e8d56994d050c3d661fee3095", "generic", "examples/parametric.arch"],
  // RM9.21 (was d97f27e0)
  ["2a9c13ffcea7e8db84d4baa359394345fec79aac89eedf7f0f912c95b6857dba", "generic", "examples/practice-office.arch"],
  // RM9.21 (was d1802018)
  ["5cc1c5b9aa780eb12a937f42376f1b096f75f9f1cd520792a8ae87b1a05d1964", "generic", "examples/relational.arch"],
  // RM9.21 (was 71d768f5)
  ["c334db04fd60e67a85c5dbfb0d156d9caeedf3c0e487b513e50e7526b1ec0cb2", "generic", "examples/remodel.arch"],
  // RM9.21 (was 34a0e504)
  ["f8e71bddab250ccb3eae8e2e09d2796b5ba11b85d56c39dd4bbbf190d41dbed3", "generic", "examples/sheet-notes.arch"],
  // RM9.21 (was 72e115c8)
  ["1b84708b016467aa4917ab7f6cb657ff2cd5b6b1848ca581b77eb48d26894e1d", "generic", "examples/studio.arch"],
  // RM9.21 (was c38f8ffd)
  ["dcae913d2a020c0322d95b1f0b8a225c13d1c7a3eb62fcf9e0b5cbd9e45949a4", "generic", "examples/terrace-row.arch"],
  // RM9.21 (was 03ec1281)
  ["34694e3f553bdde0f83cbf2808932fc5475132c40986f0bbbd530d3ec5e09767", "generic", "examples/themed.arch"],
  // RM9.21 (was bdafc35d)
  ["7262b543fd8b981fae2fc4a424266ba2c813971f23da4d1e9b15dbe9b12a9a17", "generic", "examples/tiny-house.arch"],
  // RM9.21 (was 5bf67724)
  ["22603ae5b977835023c184cfa878a6170463817fb5272eb233ef558b3b1fca2e", "generic", "examples/townhouse.arch"],
  // RM9.21 (was 57d4252e)
  ["f6b9b7883c018ea67a476780f9ca0928b1a8505cbef8a21b26c75e83af82c13e", "generic", "examples/transit-hall.arch"],
  // RM9.21 (was 3ebe7fa8)
  ["f9d2c3b84e75b4edeeadd9574b2761887076692338ef5435d925cd3f2c134160", "generic", "examples/turning-stair.arch"],
  // RM9.21 (was d3820350)
  ["a12b574f8f810dd5e819c7766c0680250c13165534cd61264b3852492c597a43", "generic", "examples/two-bed.arch"],
  // RM9.21 (was 0dbc6947)
  ["4496423f08a8b17fd74ed02392f6dbf708b2112c7eab5cabf0f851328f4c1cb8", "generic", "examples/two-storey.arch"],
  // RM9.21 (was 31a8c7d9)
  [
    "35186d989b69bc1ddc0ec3e457b70bc7d954dad2c9f737a159697d98245b9d6c",
    "generic",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.arch",
  ],
  // RM9.21 (was 31a8c7d9)
  [
    "35186d989b69bc1ddc0ec3e457b70bc7d954dad2c9f737a159697d98245b9d6c",
    "generic",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.clean.arch",
  ],
  // RM9.21 (was 129ecb13)
  [
    "d29165c30b1eab80922417cb359e7d089c80afcf9497fc6b168b32f56109e81b",
    "generic",
    "test/defect-corpus/annotation-collisions/dim-text-lies.arch",
  ],
  // RM9.21 (was cead7564)
  [
    "da9410875c65d042d389dd1802628583d324e760672c25297526651be08fc670",
    "generic",
    "test/defect-corpus/annotation-collisions/dim-text-lies.clean.arch",
  ],
  // RM9.21 (was 8498d3cb)
  [
    "9e435ee7029f9b4b81a0aba99d526b5ae3862cd5e915e705d8413a5200d869a4",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-bed.arch",
  ],
  // RM9.21 (was f402eb40)
  [
    "a9e80c70167d6b62e7bb46a42a83851aeb3711ada6702eb9dddd14e05f7f28cc",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-bed.clean.arch",
  ],
  // RM9.21 (was cbdb5ff8)
  [
    "f381f34e397801b8524858a07b5dfed0a774f3e10d3c4b4c2859a92f4bc4b059",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-wc.arch",
  ],
  // RM9.21 (was 6f02eccd)
  [
    "9887504b053dfc622e84ff1e904a7cea42872061fc192a004f0fbf62a463475e",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-wc.clean.arch",
  ],
  // RM9.21 (was a132874f)
  [
    "96016157ee6a3b9bbd93f976817a006376d06de77dfb5627a2ccedd1b9dd35bc",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-label.arch",
  ],
  // RM9.21 (was d1e35574)
  [
    "64178721971a0bb9968cdde3f6e18cf320ce3c7a27347b8b12ebd22ebd19ea6f",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-label.clean.arch",
  ],
  // RM9.21 (was abbfe6f6)
  [
    "d1915a4d0704a6350930899031292c8443a140ee17df0b0c9b3cd4245e2149a5",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-piece.arch",
  ],
  // RM9.21 (was bd3de665)
  [
    "4542262af75199cfb8f6b5b61b798373767ec0014bdd2adcd286cb540299165a",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-piece.clean.arch",
  ],
  // RM9.21 (was 63049502)
  [
    "e6d25a4e9ddbb91507b1be00c51df515e89ab66f6228530251672174e678842b",
    "generic",
    "test/defect-corpus/annotation-collisions/title-overflow.arch",
  ],
  // RM9.21 (was e65aa1cb)
  [
    "64a4b92c7b47dae43bc4e5832fa835560d9524bf772a8128f949e523c992b68e",
    "generic",
    "test/defect-corpus/annotation-collisions/title-overflow.clean.arch",
  ],
  // RM9.21 (was 675f6103)
  [
    "c317bb3ee6d2b22ea8e26dfd851144d9493bfad236b1ba08a532a40f56f6f71c",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.arch",
  ],
  // RM9.21 (was 199cc1e6)
  [
    "c9c9a0b968365eef1155727db18be80dea99ae7e40462b72ce4ebc98b55dae59",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.clean.arch",
  ],
  // RM9.21 (was 3088a43e)
  [
    "5a8bccb40a82a72031332186dfa34a168e36d29234bc0c3825115c4165bfa57f",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.arch",
  ],
  // RM9.21 (was 2c4668e9)
  [
    "daec3e8ac07152fe9bb8f6254c43724944513a48c90721e995c49486b7e007f6",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.clean.arch",
  ],
  // RM9.21 (was 9f9328c9)
  [
    "69cffa9936f14f1b7997d6c4dae3e4d1dc0c05f2af01bb21491e07234cd64125",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.arch",
  ],
  // RM9.21 (was 510dc4e5)
  [
    "d231830192ff092804697ab75ee98957713a0b79538937dcf52d407b381b41bf",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.clean.arch",
  ],
  // RM9.21 (was 7b383a2d)
  [
    "07886d9823eba7747f26b7b206056c8f785d3042612bf02f877230c93108361a",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.arch",
  ],
  // RM9.21 (was 9c61d555)
  [
    "a8ee4de521421c7988f08da4ac8627e4ac0ce6b8eac1c7fe2647e9ff99090aad",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.clean.arch",
  ],
  // RM9.21 (was 6182139f)
  [
    "0b280328b59d0dc61c275dcab2ea6fe39dea74d9c0ae8a00eda35c39281cab72",
    "generic",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.arch",
  ],
  // RM9.21 (was 119fbfb3)
  [
    "dd728ca361f79d031ad3a0196a86bf4e598f2368d1eb14a3fa26eae2466f9458",
    "generic",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.clean.arch",
  ],
  // RM9.21 (was 4e563646)
  [
    "86dc310fe7dbe18963560612503585862671c8ec42a83730da6e6b0b3d3caa15",
    "generic",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.arch",
  ],
  // RM9.21 (was eb973b3b)
  [
    "8b2d76effa09e3cab0ed7997c296bb754cb339f06c19e6d767c56abd5bce5f2c",
    "generic",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.clean.arch",
  ],
  // RM9.21 (was f9c8580f)
  [
    "6d60243e7bc288be3cd0ef155be45f26ba1fd2b24c0e58f239b16bccacf8c454",
    "generic",
    "test/defect-corpus/circulation-privacy/door-onto-roof.arch",
  ],
  // RM9.21 (was a11eac23)
  [
    "9458a507abb4b045978f7cb4560c409ecad133e91104d6a897c544ce28f6ac58",
    "generic",
    "test/defect-corpus/circulation-privacy/door-onto-roof.clean.arch",
  ],
  // RM9.21 (was 28ef546f)
  [
    "017588be6342694b030dff67fea0651858e6676c532560a296f5e7515f821427",
    "generic",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.arch",
  ],
  // RM9.21 (was ff39ba86)
  [
    "51a65072579c60b392c01797f2caa38e20b8d0f7d9ebf2f4f365957e2a53cea1",
    "generic",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.clean.arch",
  ],
  // RM9.21 (was 25002080)
  [
    "c5d1874b727a23e45578031eef4e66f87fdd0070cf933388afe0880c0f616772",
    "generic",
    "test/defect-corpus/circulation-privacy/fire-door-inward.arch",
  ],
  // RM9.21 (was 25002080)
  [
    "c5d1874b727a23e45578031eef4e66f87fdd0070cf933388afe0880c0f616772",
    "generic",
    "test/defect-corpus/circulation-privacy/fire-door-inward.clean.arch",
  ],
  // RM9.21 (was 04fbafd9)
  [
    "5273323df1466a96232390dee056c0dbbac6f12e2ee01210f444db7623071a8c",
    "generic",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.arch",
  ],
  // RM9.21 (was 624a1477)
  [
    "f37aefa08a939cf9c5c9a64085fdfb5e70663414343aad843eeb8302e57b2b82",
    "generic",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.clean.arch",
  ],
  // RM9.21 (was 9a8916bb)
  [
    "48f3d4e886972c63c3fdd2b5546822f15f6c55da6907c4d3951b4135b86eb4a1",
    "generic",
    "test/defect-corpus/circulation-privacy/two-bed-chain.arch",
  ],
  // RM9.21 (was 866bad3a)
  [
    "fe4ba66c9bfc1db1fd8da9b31f191f5214aa1dbb70bb59e634675c5e8cac97cf",
    "generic",
    "test/defect-corpus/circulation-privacy/two-bed-chain.clean.arch",
  ],
  // RM9.21 (was 3d411e2e)
  [
    "2f71d56c06fdcc4000fa051e61599b7477c4cf740e9f59941c984705fde767c6",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-dining.arch",
  ],
  // RM9.21 (was 981e0590)
  [
    "e0cca1c78ab15fcf4e6c744a5c4792878da41ea66e9d73cca99ed24f37cc4370",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-dining.clean.arch",
  ],
  // RM9.21 (was fd6ef320)
  [
    "e383f5a0a3cefefd68d010a931ebc030ed59196cf6ec00fcce1bdb680820e8ce",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-servery.arch",
  ],
  // RM9.21 (was 68473bc2)
  [
    "a599da4e9eb491279ea11dbb17291e6659a5cd435680b290d9d9f3d50ea3f0a5",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-servery.clean.arch",
  ],
  // RM9.21 (was 981be657)
  [
    "b37d90c146be593765a75dd1fd8e49558a5aadc60c1be0a7e5d48df1e6ce318c",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.arch",
  ],
  // RM9.21 (was f4ac6063)
  [
    "6a4dd55eda3e408db04acc9ecc96a15ef75cd276c6bcb137d4ba6a406d64fda7",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.clean.arch",
  ],
  // RM9.21 (was 71213904)
  [
    "d6d9dcc0f09a582af9d27b7fa6cab9bfc8f7d782c66004bea17ac976cf11264f",
    "generic",
    "test/defect-corpus/clearances/accessible-wc-pan-far.arch",
  ],
  // RM9.21 (was 7d7b5e73)
  [
    "fc93122b1304c137376b7a04823a1c7dce1ef803bb31299ae6dfff0e3f9c85dd",
    "generic",
    "test/defect-corpus/clearances/accessible-wc-pan-far.clean.arch",
  ],
  // RM9.21 (was 66100a9d)
  [
    "56f1ec47f097f6e7e4695aeac84ce0c707229c091c7ca05839bb20745421d4c0",
    "generic",
    "test/defect-corpus/clearances/bed-before-door-face.arch",
  ],
  // RM9.21 (was 713b26c8)
  [
    "c1a4726c762a0d89107f8c19ceae896aca867212e3e5835aae49d7ec8f234d8f",
    "generic",
    "test/defect-corpus/clearances/bed-before-door-face.clean.arch",
  ],
  // RM9.21 (was 4b2cf511)
  [
    "d8a8e04d6590c1badc74881122ca8f3fa1e89d8fa225e66ce9065a76a82e223b",
    "generic",
    "test/defect-corpus/clearances/bed-blocks-alcove.arch",
  ],
  // RM9.21 (was d5b29a21)
  [
    "c596356ff9494dae4b372f302503399ab4e5abe68362a96834902099e0d7e1ac",
    "generic",
    "test/defect-corpus/clearances/bed-blocks-alcove.clean.arch",
  ],
  // RM9.21 (was 00775ce7)
  [
    "07c1206ec64ba76709b2ac621797dd6d46fa6af1c45c20ac029292dcac413678",
    "generic",
    "test/defect-corpus/clearances/bed-undersized.arch",
  ],
  // RM9.21 (was f3a2277d)
  [
    "62f2a77b76435915e95f80450f0bbe71073d17d6b366dc96baef66e402607c0f",
    "generic",
    "test/defect-corpus/clearances/bed-undersized.clean.arch",
  ],
  // RM9.21 (was 0ccde192)
  [
    "42fea12242b3e3cc1788d94c367549c0b32a55f22405813b0650323b48f681d4",
    "generic",
    "test/defect-corpus/clearances/bench-across-opening.arch",
  ],
  // RM9.21 (was e45581ab)
  [
    "d18ea3c3df71f2b4a04376889603e20f4468e6a433807d5f379746af79c63eff",
    "generic",
    "test/defect-corpus/clearances/bench-across-opening.clean.arch",
  ],
  // RM9.21 (was e45581ab)
  [
    "d18ea3c3df71f2b4a04376889603e20f4468e6a433807d5f379746af79c63eff",
    "generic",
    "test/defect-corpus/clearances/bench-diagonal-pinch.arch",
  ],
  // RM9.21 (was e45581ab)
  [
    "d18ea3c3df71f2b4a04376889603e20f4468e6a433807d5f379746af79c63eff",
    "generic",
    "test/defect-corpus/clearances/bench-diagonal-pinch.clean.arch",
  ],
  // RM9.21 (was cc9ffc83)
  [
    "955b48b4a251d4e196e6f0241e1aa5f42b766390b09a5da490f3641091238c8e",
    "generic",
    "test/defect-corpus/clearances/desk-in-opening.arch",
  ],
  // RM9.21 (was 54d7eff4)
  [
    "ca95289c934caff569682b366cf9a03bd71e16951f9877e229a375240ee745ad",
    "generic",
    "test/defect-corpus/clearances/desk-in-opening.clean.arch",
  ],
  // RM9.21 (was 2321f8d4)
  [
    "4399c52c71959529a4904ee3e64a00e0dc43f6f1243902d035b17fcd32368e55",
    "generic",
    "test/defect-corpus/clearances/exit-approach-blocked.arch",
  ],
  // RM9.21 (was 73c34892)
  [
    "ae27ef4efe6719e31343eaeb172f5f7986e0bf5923ff2c7109dea94080919e55",
    "generic",
    "test/defect-corpus/clearances/exit-approach-blocked.clean.arch",
  ],
  // RM9.21 (was 2600a7cb)
  [
    "c2cfa2a8d58360a3d7d809518b634d765810ac66be3c2b67e9be6c96cd8cdcfe",
    "generic",
    "test/defect-corpus/clearances/fridge-in-swing.arch",
  ],
  // RM9.21 (was 483e1d58)
  [
    "1c0ce313ec3d16af6100a6e2259a5c06012dec73c6f0f17e191d408472a72a35",
    "generic",
    "test/defect-corpus/clearances/fridge-in-swing.clean.arch",
  ],
  // RM9.21 (was ad1ca623)
  [
    "646477c1dd28fc07f50dbc3482268f7fd867a848c9200fe2a6a1608e01a85d93",
    "generic",
    "test/defect-corpus/clearances/fridge-over-window-end.arch",
  ],
  // RM9.21 (was 32de0de5)
  [
    "a933fa7cda57244c02f58bacf47eb0598fd0d59aaefddb70ca5866eafc40e5bc",
    "generic",
    "test/defect-corpus/clearances/fridge-over-window-end.clean.arch",
  ],
  // RM9.21 (was 0fbc4ff1)
  [
    "665a77d76ecdf92bdd48c92c7ac1f20dea145a07992b763f95c0b2cf5c9214b8",
    "generic",
    "test/defect-corpus/clearances/fridge-over-window.arch",
  ],
  // RM9.21 (was ce9d8899)
  [
    "973d6ccf670da3aa8a39146cfad26b0c47a89611f22afd7f353b9dad2400660f",
    "generic",
    "test/defect-corpus/clearances/fridge-over-window.clean.arch",
  ],
  // RM9.21 (was 88d8d146)
  [
    "5d098113cf517c3a337b8fc505c8e92c82ae184a0d709b963c40be4860fbb183",
    "generic",
    "test/defect-corpus/clearances/garage-door-undersized.arch",
  ],
  // RM9.21 (was b40d734b)
  [
    "3e8704e8b3bd6843687958e73f4077cacafb0cefff44a019fc650661e38b161e",
    "generic",
    "test/defect-corpus/clearances/garage-door-undersized.clean.arch",
  ],
  // RM9.21 (was 877eed34)
  [
    "a9aecc468ccc6c560a502778bbd116f2bafdbdac73ce2e29d98441d9a895bec2",
    "generic",
    "test/defect-corpus/clearances/garage-too-shallow.arch",
  ],
  // RM9.21 (was b40d734b)
  [
    "3e8704e8b3bd6843687958e73f4077cacafb0cefff44a019fc650661e38b161e",
    "generic",
    "test/defect-corpus/clearances/garage-too-shallow.clean.arch",
  ],
  // RM9.21 (was 6570f670)
  [
    "b7440ef30ebba221a9aa965d512eba2bf0501f687c49ca062d80bbc97c049e23",
    "generic",
    "test/defect-corpus/clearances/hob-against-fridge.arch",
  ],
  // RM9.21 (was 9b73842f)
  [
    "3e7b237c51557517ddecd8a843adf87417582f24fdf2808d24278c12556ada7c",
    "generic",
    "test/defect-corpus/clearances/hob-against-fridge.clean.arch",
  ],
  // RM9.21 (was beedc9e0)
  [
    "06aaaf2f01c86ed3a9799c28fd91a49e63567430294af91213ffe76528b78c70",
    "generic",
    "test/defect-corpus/clearances/hob-under-window.arch",
  ],
  // RM9.21 (was 147ee092)
  [
    "540990ab899e2cd4d8b90d13103b95d2c5f3eadc64467d59d6358a00d3a9f161",
    "generic",
    "test/defect-corpus/clearances/hob-under-window.clean.arch",
  ],
  // RM9.21 (was 6273d33e)
  [
    "aa182ad282fa571dfeea8fd1d12c9090f4775c39f862077469caf82d2b830126",
    "generic",
    "test/defect-corpus/clearances/leaf-across-doorway.arch",
  ],
  // RM9.21 (was 965a0031)
  [
    "d49b38ed42518dce74a9ff76a2e6176a269428cd3a1911e5851fab1884682851",
    "generic",
    "test/defect-corpus/clearances/leaf-across-doorway.clean.arch",
  ],
  // RM9.21 (was 287f71ec)
  [
    "be29d938aeba28e04f6c6d8570da911ecc386ed004b22eeb2252cd0815109e59",
    "generic",
    "test/defect-corpus/clearances/masked-route-balcony-door.arch",
  ],
  // RM9.21 (was 6352105a)
  [
    "a9cc554e1fa9f0c4ed4b6f1d3f155a74f03cc14b8ae57bf5e1d0b427778ebfa2",
    "generic",
    "test/defect-corpus/clearances/masked-route-balcony-door.clean.arch",
  ],
  // RM9.21 (was 7569383b)
  [
    "c02d15955adafc15b965a7b8bebc80e4246dcdec3d36a82b57324a89cf43d3cb",
    "generic",
    "test/defect-corpus/clearances/masked-route-patio-door.arch",
  ],
  // RM9.21 (was 385c8c98)
  [
    "8f874a4db5b0dd52d9db89f79f3875df0de1a84aa397af83d37229dad5d03bf9",
    "generic",
    "test/defect-corpus/clearances/masked-route-patio-door.clean.arch",
  ],
  // RM9.21 (was 264f2db3)
  [
    "f84f3368c8448c064038acd955bbf2327145548f30bf41c8f89a84869ebe5f66",
    "generic",
    "test/defect-corpus/clearances/seat-faces-wall.arch",
  ],
  // RM9.21 (was 846e3836)
  [
    "f86d63a451615dafdad172565478f398b863c52d5611d4cbf9c3ddc3128cfc0c",
    "generic",
    "test/defect-corpus/clearances/seat-faces-wall.clean.arch",
  ],
  // RM9.21 (was a6de25b3)
  [
    "af15f827ea41f0f9f7c0c3d14556992604842653b3c08e0c7df8e72e9c1f6bb9",
    "generic",
    "test/defect-corpus/clearances/seat-facing-away.arch",
  ],
  // RM9.21 (was f34aacb7)
  [
    "911d5d358fd0aae7d3d73f3a3f798edf3375d3c61ebd8e7b116de60bf2921610",
    "generic",
    "test/defect-corpus/clearances/seat-facing-away.clean.arch",
  ],
  // RM9.21 (was 9acb1892)
  [
    "6fb6fe91cc2fd8b8328ee7d8f90da8a2e340a0d09d27a6b835f49149f991b398",
    "generic",
    "test/defect-corpus/clearances/single-leaf-2400.arch",
  ],
  // RM9.21 (was b40d734b)
  [
    "3e8704e8b3bd6843687958e73f4077cacafb0cefff44a019fc650661e38b161e",
    "generic",
    "test/defect-corpus/clearances/single-leaf-2400.clean.arch",
  ],
  // RM9.21 (was f164d438)
  [
    "9617cb7c74c656dfa82c64bd7ea9918173a4d4332678e9d145aa5aa82d057eb9",
    "generic",
    "test/defect-corpus/clearances/sofa-l-transposed.arch",
  ],
  // RM9.21 (was 6e17a0d3)
  [
    "4e8498dbce3de7c0ac5feda0bf99dbe52f3a33f369630d22baa7fd166e55b3d2",
    "generic",
    "test/defect-corpus/clearances/sofa-l-transposed.clean.arch",
  ],
  // RM9.21 (was fa272c30)
  [
    "44ea4e14a9a9ad40b7f0b1c9b305c7a10ad90f268d5ee77103b2de3ff58e9f55",
    "generic",
    "test/defect-corpus/clearances/sofa-transposed.arch",
  ],
  // RM9.21 (was fa272c30)
  [
    "44ea4e14a9a9ad40b7f0b1c9b305c7a10ad90f268d5ee77103b2de3ff58e9f55",
    "generic",
    "test/defect-corpus/clearances/sofa-transposed.clean.arch",
  ],
  // RM9.21 (was 17f65dcb)
  [
    "1668f2483dea5cd222d4de64cc7f9f93945f94b05f0a7d41843f8280c9a3e810",
    "generic",
    "test/defect-corpus/clearances/wardrobe-faces-bed.arch",
  ],
  // RM9.21 (was 17f65dcb)
  [
    "1668f2483dea5cd222d4de64cc7f9f93945f94b05f0a7d41843f8280c9a3e810",
    "generic",
    "test/defect-corpus/clearances/wardrobe-faces-bed.clean.arch",
  ],
  // RM9.21 (was a18a6d60)
  [
    "6df99db67e35e10a8c2f47d1419002a4d51cd28d34e542830735943fcbe78796",
    "generic",
    "test/defect-corpus/clearances/wardrobe-front-550.arch",
  ],
  // RM9.21 (was a18a6d60)
  [
    "6df99db67e35e10a8c2f47d1419002a4d51cd28d34e542830735943fcbe78796",
    "generic",
    "test/defect-corpus/clearances/wardrobe-front-550.clean.arch",
  ],
  // RM9.21 (was cb3c8c95)
  [
    "c3b98fc906c752fae6c86142ac9853737d012c41c6b95e283ba9c3627192a5a4",
    "generic",
    "test/defect-corpus/clearances/wc-centre-to-basin.arch",
  ],
  // RM9.21 (was cb22bbc9)
  [
    "e25974e32da49aa5508cfb5025742a1211e91d8eb5e1e6a4ba9b28c57c3e168c",
    "generic",
    "test/defect-corpus/clearances/wc-centre-to-basin.clean.arch",
  ],
  // RM9.21 (was 8210e5ba)
  [
    "fb0e824f17d57813590c7839a48cd722b24e428db6b828316b360f7577552546",
    "generic",
    "test/defect-corpus/clearances/wc-side-clearance.arch",
  ],
  // RM9.21 (was cf89ed83)
  [
    "9d8e9ee6a894db422df9f898caeda043235db801ca205648d1680b75b585a608",
    "generic",
    "test/defect-corpus/clearances/wc-side-clearance.clean.arch",
  ],
  // RM9.21 (was 213cca27)
  [
    "d9f50753873474dadbab65339cec5509b8ac0d94d31aee9866e03d12edd2883c",
    "generic",
    "test/defect-corpus/daylight/accessible-living-no-window.arch",
  ],
  // RM9.21 (was 7e9086c0)
  [
    "8fce943e1027d00341b9b9eaf7c47febb8595007c76044554adaf33f74689b5e",
    "generic",
    "test/defect-corpus/daylight/accessible-living-no-window.clean.arch",
  ],
  // RM9.21 (was 7466f4ed)
  [
    "92cac9d33af0ec73f6d625b4f62127b0244939475f25b6167aa343db04e0a496",
    "generic",
    "test/defect-corpus/daylight/bedroom-no-window.arch",
  ],
  // RM9.21 (was 8cf3b6a3)
  [
    "f052ccabcb4e797215fee15e154950cfdd128a5e7a49cd12f68dc05e8f3e27a4",
    "generic",
    "test/defect-corpus/daylight/bedroom-no-window.clean.arch",
  ],
  // RM9.21 (was 3ee65565)
  [
    "e319317600b6a6b2da2c0931d12d37f69779259e59267351286ece5e835e3955",
    "generic",
    "test/defect-corpus/daylight/living-bay-no-window.arch",
  ],
  // RM9.21 (was 9ba5c321)
  [
    "1102b9380cde0b0d7a678188b29864dca52ba869afc2c5bc0fa43582b145ab5e",
    "generic",
    "test/defect-corpus/daylight/living-bay-no-window.clean.arch",
  ],
  // RM9.21 (was 127537d7)
  [
    "9ab7b8c442380803902f4c682be4c2d5457b8390c676578e07d230926bf40a04",
    "generic",
    "test/defect-corpus/daylight/living-label-no-window.arch",
  ],
  // RM9.21 (was 57eb76f5)
  [
    "7aaf4c7879a780f9c7b7ca19df687ef22370c51c80ffee5f398361ac87e98d80",
    "generic",
    "test/defect-corpus/daylight/living-label-no-window.clean.arch",
  ],
  // RM9.21 (was ef64f589)
  [
    "8838c4ffeb9d38ba62126f104f206590eeac6101cd5f54609a67dd6193941f9c",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.arch",
  ],
  // RM9.21 (was f9ca45b5)
  [
    "9e3e088ac665252827fc7f94f5d9d7e013bf2e5e2008706f6cfb2c9290cb8840",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.clean.arch",
  ],
  // RM9.21 (was 34c69121)
  [
    "ab29dacb27bf2e66ffc206cfb6b1d8efac597955303f8b55ac756dba41f6f82e",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.arch",
  ],
  // RM9.21 (was f263927e)
  [
    "9bdd7f5fed429b7194d324e365e1a417b262fa49639cd71e9cbd993df711f371",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.clean.arch",
  ],
  // RM9.21 (was 1824bc28)
  [
    "c67c8014c5d2dcae9b3cb8d139eca63130ed863521f697469712669be236fc7b",
    "generic",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.arch",
  ],
  // RM9.21 (was 5b46fb2b)
  [
    "b5680e822e864ffbd968cc21edaca177d30b02540b2be24c482dc0c8b16ad1c3",
    "generic",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.clean.arch",
  ],
  // RM9.21 (was 8f324d31)
  [
    "fea5704bff77309cfc4b6afdd242f4fed141905a9114c19bac5ccba7718c10b2",
    "generic",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.arch",
  ],
  // RM9.21 (was 34e8a8b8)
  [
    "938ef13ab6fe62cb20b59be636e86748cef790d3ecc159a7fc5ba76940a80d55",
    "generic",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.clean.arch",
  ],
  // RM9.21 (was 59fbff05)
  [
    "95ad0d1f8b872881e354c2f740446099cffcd696875f639b26e3bade18405b6a",
    "generic",
    "test/defect-corpus/missing-defining-contents/dining-no-table.arch",
  ],
  // RM9.21 (was 6a8ff9a8)
  [
    "ef0c91868b61d2f4977230c26b8ffc3a80be7d047d628d407c895727235fdf0e",
    "generic",
    "test/defect-corpus/missing-defining-contents/dining-no-table.clean.arch",
  ],
  // RM9.21 (was 734acc7b)
  [
    "915387c70b2720992cca8b93f1a81c486729e6c79505319bc8295ad251fb4ea3",
    "generic",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.arch",
  ],
  // RM9.21 (was 338dbfee)
  [
    "aa58afc31bfaa33bafc19bb50c1eece7dc40270e5cfa31c246f526d208a22344",
    "generic",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.clean.arch",
  ],
  // RM9.21 (was bdafc60c)
  [
    "8b1c991c12195c39dc4175bc1f185d02092a16b2fe08dcf2a46c0b92579239e8",
    "generic",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.arch",
  ],
  // RM9.21 (was bf1993e2)
  [
    "978df4188ea564c9c3c112b430216792d18d5cdd7e79117499e25c616c058762",
    "generic",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.clean.arch",
  ],
  // RM9.21 (was 1b393dac)
  [
    "c680235347cb60c422578c665645b9d43993a1dea2b82ecc1d305d0e96c054ac",
    "generic",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.arch",
  ],
  // RM9.21 (was c5b86d0f)
  [
    "20340a0edbefab1929d0fd334d0c1a775849c184234634c0025bf958d8aca95d",
    "generic",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.clean.arch",
  ],
  // RM9.21 (was a5e12fa1)
  [
    "29ca6e452e2b9d8153948ec3991b899d60fee5d0cfb67b5c71d8a92b9b0cb6bd",
    "generic",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.arch",
  ],
  // RM9.21 (was e14edb23)
  [
    "1ef714a3d84f67d8e3149f7d2386e13d98edf94901f6d2d6963f30aaf75f78fb",
    "generic",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.clean.arch",
  ],
  // RM9.21 (was 31a8c7d9)
  [
    "35186d989b69bc1ddc0ec3e457b70bc7d954dad2c9f737a159697d98245b9d6c",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.arch",
  ],
  // RM9.21 (was 85a668a3)
  [
    "1ba140ed12890c6964cc51b3bb1b904bcf220b63ee9306629ec670f0135aed94",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.clean.arch",
  ],
  // RM9.21 (was 42676cc5)
  [
    "cda583eee1b689aad5891655f8312fba5bf5f032cf4a2efe78ca5854da680284",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.arch",
  ],
  // RM9.21 (was c468863a)
  [
    "6fe2fa149a5e6df11868a7668a7ee8ae9d7ec5c50e0a1930f3e6f7f86548a644",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.clean.arch",
  ],
  // RM9.21 (was 9deb641d)
  [
    "d3f0351974b81824b6df4ab854fad2cf79be32c9f7bbd8f537e7543fe0cd80d1",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.arch",
  ],
  // RM9.21 (was b77b5045)
  [
    "6faa5a68aa7064cfe0aedb0a567c657eea3e9052b54844c0761669247fb9990f",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.clean.arch",
  ],
  // RM9.21 (was 39b7e463)
  [
    "235664a2440b7eee18125c91791ce01c3088118d6584c8a516b6b8e82633a0fb",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.arch",
  ],
  // RM9.21 (was 78803846)
  [
    "273125fffe4ccb513012b00e90d7a4a1fbea3a8a463771b09fdf02de8b3a157b",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.clean.arch",
  ],
  // RM9.21 (was 6fbdcef6)
  [
    "5252f3aa3cb6cddcc6f465300689f75716b06754d12685d91b00aa15adec4fe9",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.arch",
  ],
  // RM9.21 (was d596aa76)
  [
    "0b4cfbf7a28d6f2ced00a640d1c971038433cd3f1ca0f02a8fb300dff93e4ab5",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.clean.arch",
  ],
  // RM9.21 (was cfa3ced0)
  [
    "3a072752bd547d7148b080a7cb3e65ed92ae4179b2ae9c6f161ffd5a0cf272a0",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.arch",
  ],
  // RM9.21 (was 3f09b784)
  [
    "4872ffadb5df49549ac795023e6c2e77ad874ff6a0b677efa43bb1fc6803b178",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.clean.arch",
  ],
  // RM9.21 (was 344d20b5)
  [
    "f6ce3a6a0959b945fbb5764864307f67143265b7d3fc26eb79e2982051890afc",
    "generic",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.arch",
  ],
  // RM9.21 (was 2c8dbc7b)
  [
    "e43afbaced52c5579bb2a357370b8e1feeefcafc9e4ca4fc1c4c4505f7757562",
    "generic",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.clean.arch",
  ],
  // RM9.21 (was 43821453)
  [
    "654845b5634b6839c4ac5060d77195f0fbcd22344cdf8464c36b41040b5e10e0",
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.arch",
  ],
  // RM9.21 (was 66b64b5e)
  [
    "ae76941351fe8b85b4a1258fd5f98efe58107696a27f64e3115ad5e6baea9888",
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.clean.arch",
  ],
  // RM9.21 (was b9bbca24)
  [
    "d5752ea9ee013fe8d2b020f1100b867de452c374b2b9395ca327aebcce5ef56c",
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.arch",
  ],
  // RM9.21 (was b5e8855c)
  [
    "103c719e28969c6e8986a4f9bb100d97e9e47a8544ec06b07a346e5273bed26c",
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.clean.arch",
  ],
  // RM9.21 (was d47b8034)
  [
    "762a3c73af0f2a14b5a24bc6e462b74f13e1183c6bc8ef1e338583a4838b3af9",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.arch",
  ],
  // RM9.21 (was e7e5e98f)
  [
    "dae01c3da07673da1d63d4acf02ea88575e170eee0bfd3d6bcf526369a4e5261",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.clean.arch",
  ],
  // RM9.21 (was 368d0ef8)
  [
    "85b9a2a89b6c765d868e9323c19814d2ca40a6a4a53cc662e62a08712d002b78",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.arch",
  ],
  // RM9.21 (was 6280dcf4)
  [
    "b2ce0250ee819854efcdf357951b5dd049276feaaf90d225f98ed3ff2b985cf3",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was 58c07ae2)
  [
    "ca8926d14d2a0e0866955dc9f9a710dd31073b1aed1825b5811fae4201354c46",
    "generic",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.arch",
  ],
  // RM9.21 (was 920ea0f6)
  [
    "0e4dbe7cbe657c197e6bf424a3bde6d89caf74625af06ec8d8976382ef42049b",
    "generic",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was aa32368c)
  [
    "30e35f31c7862c060608f4e76e1bfa6c833c2cc9a67e1a97ef1f3cdc6ac40adc",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.arch",
  ],
  // RM9.21 (was 84df7a61)
  [
    "88959d3c906251f89eab8ef66258b7465bfe682e7501c628debb0b50aec7041e",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.clean.arch",
  ],
  // RM9.21 (was 047cab51)
  [
    "0bd822c7f9e2d43e00d2f6ca9bbf651711308c1d42290a805aea396b9f6e778e",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.arch",
  ],
  // RM9.21 (was 2ace1265)
  [
    "59d22445ae6eb78308c5233314c61378620889b149554a5627839ba0a635c72b",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.clean.arch",
  ],
  // RM9.21 (was 4bd59a97)
  [
    "4cf5b498b3ae76d7e59ad825032393befb144ed47dbd9cc42998235680d08833",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.arch",
  ],
  // RM9.21 (was e42815f8)
  [
    "0083b3b19f9147c7274009c7b7e2a8c40431d96586b96e296aac50f038144095",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.clean.arch",
  ],
  // RM9.21 (was 0de991b3)
  [
    "015059686ce37ca998c45cb0200c5c93af738f13b65feb23672f80f8c9e829a7",
    "generic",
    "test/defect-corpus/space-not-enclosed/bath-open-side.arch",
  ],
  // RM9.21 (was b65011c1)
  [
    "6a89cf7d91c9acbe7b3a9275c81fce4186e95bed471492f92bfffa652d463216",
    "generic",
    "test/defect-corpus/space-not-enclosed/bath-open-side.clean.arch",
  ],
  // RM9.21 (was e0a33359)
  [
    "571098cbc30a9c2eaf60b0c02936413f294c91a791640ddb33310bb0393489d7",
    "generic",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.arch",
  ],
  // RM9.21 (was e1fab8c1)
  [
    "8a0914178d4b7fc7f56144672938349deef8a026a12fb162415a0f306b5cf03d",
    "generic",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.clean.arch",
  ],
  // RM9.21 (was 1b49a8ad)
  [
    "8e4681308aad98e91434dd9b0bf7d8438e8af37a33cdc3f238baba8e9703a144",
    "generic",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.arch",
  ],
  // RM9.21 (was 5599fbc8)
  [
    "ebb11891ab37d809ac0abb86acb3b2a5c8a7db5554f731bab4701b350fd7eff0",
    "generic",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.clean.arch",
  ],
  // RM9.21 (was 54d3a530)
  [
    "101825ba931651b7ef884846f71c152953817ce38b7c11c15d23268f174f0bd5",
    "generic",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.arch",
  ],
  // RM9.21 (was 6446574a)
  [
    "3f550e7cda51f4a770beb8b4e4f4f5f30c86894a78018e7687e7b9e6e6233bb8",
    "generic",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.clean.arch",
  ],
  // RM9.21 (was 9fba4e08)
  [
    "8f1dc8bb96b69faf501ec796b982af01a88a5a7c9610c909fb5d587e4495afcd",
    "generic",
    "test/defect-corpus/space-not-enclosed/room-past-shell.arch",
  ],
  // RM9.21 (was 5599fbc8)
  [
    "ebb11891ab37d809ac0abb86acb3b2a5c8a7db5554f731bab4701b350fd7eff0",
    "generic",
    "test/defect-corpus/space-not-enclosed/room-past-shell.clean.arch",
  ],
  // RM9.21 (was 73b0548f)
  [
    "c9f940a0056543e3c259014ab8601768b1118e8c4ac7bed6c8d03929ceb78d36",
    "generic",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.arch",
  ],
  // RM9.21 (was 9db07da3)
  [
    "54d5145f6e9a48c96e13d8c40b91b07062ea7dba38569dab3476698379bc6994",
    "generic",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.clean.arch",
  ],
  // RM9.21 (was 9cd1a55c)
  [
    "3784916ac6d34dce3798d1e44b97707fa27b97542a1734f893da10ff65d4f496",
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.arch",
  ],
  // RM9.21 (was 75122d90)
  [
    "b3b18e7ea2098a62ccde79ba9dc8be93c55e63fba7c7720e57bde525c9707783",
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.clean.arch",
  ],
  // RM9.21 (was ffb6de62)
  [
    "42f73e7fd701968255ac9e92f9fcf4324d06d5e893e4e2a3f6b231be101eda3d",
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short.arch",
  ],
  // RM9.21 (was 5599fbc8)
  [
    "ebb11891ab37d809ac0abb86acb3b2a5c8a7db5554f731bab4701b350fd7eff0",
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short.clean.arch",
  ],
  // RM9.21 (was cde57022)
  [
    "865842b10025379d945af0d1b066e85418294d7e96061d219a7520dfdf531c15",
    "generic",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.arch",
  ],
  // RM9.21 (was 0aa06415)
  [
    "928e7996d3261584538f642e48fbe7916c1ae023af08fce79b2b321172fa2449",
    "generic",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.clean.arch",
  ],
  // RM9.21 (was fb9d9fd7)
  [
    "bfa6c294b00b9317b6ef19fc3a28814ef55705762dcfb70a6da642be3a14d3e1",
    "generic",
    "test/defect-corpus/stair-safety/door-onto-flank.arch",
  ],
  // RM9.21 (was 0829dfe6)
  [
    "596c07827b4e6c330b8e465a23b7e6748e04f6663fe8413aaf828be23d7b0bc6",
    "generic",
    "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  ],
  // RM9.21 (was d6e32d3a)
  [
    "473edd44c3a3885cfd0e6580d601b1b951883d63902f501ab7ffd34a390e66da",
    "generic",
    "test/defect-corpus/stair-safety/foot-against-partition.arch",
  ],
  // RM9.21 (was 1d723607)
  [
    "cd54db3a12362bc2d4de7732ffc51aec031ad48e9424d9d33ab86bab387cecc3",
    "generic",
    "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  ],
  // RM9.21 (was 5c53f1b2)
  [
    "541353d66b487aaca07ba1bfcf1a5e43753ddefa405f2ac6e4e3e483c97a30af",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  ],
  // RM9.21 (was 953654d3)
  [
    "95b8ea363df5eb894c7e6059d34f3b2b38c66593df69838e6fabd9761af61b1a",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-flight.clean.arch",
  ],
  // RM9.21 (was 976fa98b)
  [
    "51345050b950cd3b76dbcc2e7092cacf2bd4390f2abe7b0449a5875a163702db",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-landing.arch",
  ],
  // RM9.21 (was b40d734b)
  [
    "3e8704e8b3bd6843687958e73f4077cacafb0cefff44a019fc650661e38b161e",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-landing.clean.arch",
  ],
  // RM9.21 (was 3293bac9)
  [
    "ff80784ee657ca9a03b22c2a957cab4428f06c804890c6170402c0cc8cd72cb8",
    "generic",
    "test/defect-corpus/stair-safety/head-against-wall.arch",
  ],
  // RM9.21 (was faa418f7)
  [
    "5a5d92e664b2c6e63f8bbc8f5bca9760ec962dbf833b00331deb8041775f57ae",
    "generic",
    "test/defect-corpus/stair-safety/head-against-wall.clean.arch",
  ],
  // RM9.21 (was af2717f3)
  [
    "0cff6b4a10fddba3e89a9a71805aad63568ccd80c33573cd47918506e252b549",
    "generic",
    "test/defect-corpus/stair-safety/no-void-at-head.arch",
  ],
  // RM9.21 (was d74dfc8f)
  [
    "b50f7c9c880e5ee847004035f8fdb53207c6a59fd3b91e9bae5180df1612ccd4",
    "generic",
    "test/defect-corpus/stair-safety/no-void-at-head.clean.arch",
  ],
  // RM9.21 (was 8f181586)
  [
    "60f794df1f53658c2c11bb6dacf593e3d1fe00c02d71b85fd66365e650c81894",
    "generic",
    "test/defect-corpus/stair-safety/riser-too-high.arch",
  ],
  // RM9.21 (was 776b1862)
  [
    "d1ebb7a9c96e6e6bdaa3cc382e16aee998d978a80bdb205864c92ea39a547b12",
    "generic",
    "test/defect-corpus/stair-safety/riser-too-high.clean.arch",
  ],
  // RM9.21 (was 3af72f3e)
  [
    "bcec11234d8fc42f7f5f82462c1115836c098dfed2289451b35528815d51416a",
    "generic",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch",
  ],
  // RM9.21 (was faa418f7)
  [
    "5a5d92e664b2c6e63f8bbc8f5bca9760ec962dbf833b00331deb8041775f57ae",
    "generic",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch",
  ],
  // RM9.21 (was 36253ee0)
  [
    "bf82ebaa29253929dfdb55a0d61dae2ab9fd33aeab1ae5e9da8638efd7130906",
    "generic",
    "test/defect-corpus/stair-safety/stair-too-steep.arch",
  ],
  // RM9.21 (was 776b1862)
  [
    "d1ebb7a9c96e6e6bdaa3cc382e16aee998d978a80bdb205864c92ea39a547b12",
    "generic",
    "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  ],
  // RM9.21 (was cbef4102)
  [
    "153bc4d012acfbce2c48f4bdd633819b6a34a4330076bcae274f01cc47f40315",
    "generic",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  ],
  // RM9.21 (was 9f25e363)
  [
    "e7ab3ae91b2dc310149ecda92431ce18dc1491295a53866966fe892dd5f9cc30",
    "generic",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  ],
  // RM9.21 (was cc2e0ba2)
  [
    "633e83e1047abe8d497a909ea013d0855d6f1fd9153f8135297a3520bbeba919",
    "generic",
    "test/defect-corpus/stair-safety/swing-over-stair.arch",
  ],
  // RM9.21 (was 9e06d57c)
  [
    "6ed57a27445ca0c991fb8ae9135174d51ac1c67a6a0372491fd6dbdb9f1577b1",
    "generic",
    "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  ],
  // RM9.21 (was e42b6356)
  [
    "77df213c734a33c938f5ab0c113457a258e57977edc07795d348c165d3288652",
    "generic",
    "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  ],
  // RM9.21 (was 7af76228)
  [
    "1e42dc375ee5f8fb65fd0c789c361b6d92e2de9684d4309c8f0bb1ac124f6a05",
    "generic",
    "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  ],
  // RM9.21 (was ee4f8588)
  [
    "a0301b2ccc459bd5f25b17875b8af339a850cbf9fc78764c04e0cfacc59d1e16",
    "generic",
    "test/taste-corpus/r11-kitchen-off-hall.arch",
  ],
  // RM9.21 (was 531b0458)
  [
    "f02e65aafe9dd0e73a3d843ca7ee5e1c2300c14ddb9acb989aa4ffb9e1cd08ad",
    "generic",
    "test/taste-corpus/r11-kitchen-off-hall.good.arch",
  ],
  // RM9.21 (was 0c611322)
  [
    "799fd51bde145c2472019fb64f52e030bf2f4542fcb126e3d4795c5ec97a5959",
    "generic",
    "test/taste-corpus/r12-single-aspect.arch",
  ],
  // RM9.21 (was 457fec73)
  [
    "be934683b711ef4ec2c88099845a2657e7770274f8f55115bccf64cd16ffa068",
    "generic",
    "test/taste-corpus/r12-single-aspect.good.arch",
  ],
  // RM9.21 (was 322f992f)
  [
    "b08c47e73d7b84ddfcdea050a3e19c480327006467724918e162dcdaa12dfd73",
    "generic",
    "test/taste-corpus/r14-living-off-to-one-side.arch",
  ],
  // RM9.21 (was a5c07213)
  [
    "67bae7cd8fd79715032e1c715a1eaaac5a8a94dfbcc741935ef83af5047c38c2",
    "generic",
    "test/taste-corpus/r14-living-off-to-one-side.good.arch",
  ],
  // RM9.21 (was bc4731b4)
  [
    "8ba1b7c288e24f7afab20f3ae2fec3d7659b46da192566d91e8c5d9f44b9b34e",
    "generic",
    "test/taste-corpus/r15-bedroom-off-living.arch",
  ],
  // RM9.21 (was e5960d7d)
  [
    "0f8785415b4c93200d88dc35cf4c3093e9c91d00b5d93b760934d9219d2cecfa",
    "generic",
    "test/taste-corpus/r15-bedroom-off-living.good.arch",
  ],
  // RM9.21 (was f628c9a0)
  [
    "c41b42b579e1f10928700ababd7e45e6baa8ad8c8320dccca38dcde1edef6931",
    "generic",
    "test/taste-corpus/r16-door-mid-wall.arch",
  ],
  // RM9.21 (was d75683a5)
  [
    "0c779276de250033810870e095b9a6c545e0bad7bf472cbd63936532bbb04ea2",
    "generic",
    "test/taste-corpus/r16-door-mid-wall.good.arch",
  ],
  // RM9.21 (was 37be4372)
  [
    "d6c0126e390b90e9dedfc2a977a27c5da05bf013f8f31956e6af19914a55d91f",
    "generic",
    "test/taste-corpus/r17-staggered-partition.arch",
  ],
  // RM9.21 (was 4d04a7c6)
  [
    "97588ffa00f715e8b72aaeafafe6daf892c3ebeba7392df147524042c936e769",
    "generic",
    "test/taste-corpus/r17-staggered-partition.good.arch",
  ],
  // RM9.21 (was a2fcc8e8)
  [
    "672e6ac06b717a3815757d6af4a677d31bcc19c2bfea084aedd4acbf6bb31c62",
    "generic",
    "test/taste-corpus/r18-l-shaped-bedroom.arch",
  ],
  // RM9.21 (was e4b12b17)
  [
    "34b85de4d71d9057ce9f422b1168700d1b8c053aa166b1c8689e09ce9a7e65f8",
    "generic",
    "test/taste-corpus/r18-l-shaped-bedroom.good.arch",
  ],
  // RM9.21 (was ef88e307)
  [
    "ef18cb1655a30b236e04c825b7a358ff321ed7191c041ad80bf153821399791e",
    "generic",
    "test/taste-corpus/r20-bath-off-the-stack.arch",
  ],
  // RM9.21 (was 6c7dbbbc)
  [
    "be31f00d8596c5fc8afafc9b57f625b70f1c58bc50673dd092bc5201c76cb4ff",
    "generic",
    "test/taste-corpus/r20-bath-off-the-stack.good.arch",
  ],
  // RM9.21 (was 61558308)
  [
    "842bd5c0ae12874d08b794733e2760749f2fd5b63feaaefb93c77f6f0bed4092",
    "generic",
    "test/taste-corpus/r3-living-behind-corridor.arch",
  ],
  // RM9.21 (was 7345e82a)
  [
    "04c6277a3c31c48009d4f38e3cb6442947ec4e9c2936ff3853892b2eb0d5df65",
    "generic",
    "test/taste-corpus/r3-living-behind-corridor.good.arch",
  ],
  // RM9.21 (was be7a935f)
  [
    "20d3de378240898bea413ac5742c7c42be57141e9377674bb5b3816e013520d2",
    "generic",
    "test/taste-corpus/r38-door-into-kitchen.arch",
  ],
  // RM9.21 (was ab2a3255)
  [
    "fba14ef9d0b0d799e49f09cb6c1a9fb799de558144212c2f2613f366f092aeb7",
    "generic",
    "test/taste-corpus/r38-door-into-kitchen.good.arch",
  ],
  // RM9.21 (was 7b28cef2)
  [
    "18112d191ace57179a451e75e891c4b5fff5210acfa1aaa54cf73c4290db7545",
    "generic",
    "test/taste-corpus/r38-door-into-living.arch",
  ],
  // RM9.21 (was 976b723a)
  [
    "f4d455f828ab57b7164efb3b6bda5a7f98754efdee78a49c4497d651d1dfd022",
    "generic",
    "test/taste-corpus/r38-door-into-living.good.arch",
  ],
  // RM9.21 (new row)
  [
    "fba14ef9d0b0d799e49f09cb6c1a9fb799de558144212c2f2613f366f092aeb7",
    "generic",
    "test/taste-corpus/r39-equal-bedrooms.arch",
  ],
  // RM9.21 (new row)
  [
    "bd7ec8666c0891debd153cb1c8ebe6ac5dbbb9b2e1649a6f39bb09b248e21fa2",
    "generic",
    "test/taste-corpus/r39-equal-bedrooms.good.arch",
  ],
  // RM9.21 (new row)
  [
    "f624fe3029ebedf24964e727c79065305a3f7a9d550b68a3dc2eab5abc075926",
    "generic",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.arch",
  ],
  // RM9.21 (new row)
  [
    "b524ff2ab24ce62907836d3a64f8773d637629cb2e1d7a7bf31c438704f46e85",
    "generic",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.good.arch",
  ],
  // RM9.21 (was 78277677)
  [
    "80c901f578296dd5c07e07b69f122076242f4778cb1003c126661d0b78130a07",
    "generic",
    "test/taste-corpus/r6-bed-in-kitchen.arch",
  ],
  // RM9.21 (was 3200a9c0)
  [
    "a2e273dbafa1b60e055d9ac1b782a26d0bb3c1d1f07efc2a9dc761c07c2e21c6",
    "generic",
    "test/taste-corpus/r6-bed-in-kitchen.good.arch",
  ],
  // RM9.21 (was 7d73c4d9)
  [
    "7bc6201b8bed88f80b77c21296e027eedaf12dd2fe633589a374d3a9b1c76f62",
    "generic",
    "test/taste-corpus/r7-small-window.arch",
  ],
  // RM9.21 (was 9473aa69)
  [
    "936a6f3e786630a62db94c285f44aabd89f154385bc5232d0906dd91a6e921b5",
    "generic",
    "test/taste-corpus/r7-small-window.good.arch",
  ],
  // RM9.21 (was 379e924e)
  [
    "dd1750177a3341a9e61643b8dc76a404e095cf6e2dd819bd4d04dbaf2f9f2e6c",
    "generic",
    "test/taste-corpus/r9-long-bedroom.arch",
  ],
  // RM9.21 (was 57f3b9b3)
  [
    "364218d8a074be42f32c0b09825c88522faf4e35efcad5f3f0eee1dbc1ff60eb",
    "generic",
    "test/taste-corpus/r9-long-bedroom.good.arch",
  ],
  // RM9.21 (was 8236b731)
  [
    "75d69baa7bcbf595a0394963d56a8870cd9f8c5f27dfd69484c48b17c49e6bb8",
    "cn-residential-advisory",
    "examples/accessible.arch",
  ],
  // RM9.21 (was b90ea467)
  [
    "4d68faa36abbfd179d141bf158c35ed59a2e6edd3edf0d59bb45e83c8d25b03e",
    "cn-residential-advisory",
    "examples/aquarium.arch",
  ],
  // RM9.21 (was cd9d4c2c)
  [
    "411d146c154d0862ba7a394c938259c0b9e673648a977fa9c2ce9b1654c783bb",
    "cn-residential-advisory",
    "examples/attached.arch",
  ],
  // RM9.21 (was b9346c33)
  [
    "0764a6b41c954ddfbdda4cf7aeed4babb2671f95067f1db8daca206b59b4a891",
    "cn-residential-advisory",
    "examples/bungalow.arch",
  ],
  // RM9.21 (was 77a5be71)
  [
    "b870adf93ed16db98aaadf7bb40b358f66d8bc9aa6e1e454b30dab87fbe3889f",
    "cn-residential-advisory",
    "examples/classroom-block.arch",
  ],
  // RM9.21 (was 9771cbf0)
  [
    "01292d14013c1e0d9847de1b45b2316c683e9146c6ccefaae5539bd6cae0f886",
    "cn-residential-advisory",
    "examples/clinic.arch",
  ],
  // RM9.21 (was ec14d7d2)
  [
    "2a096fcd329b28f8d928e16a61267e43768e2b7aeae97a235b9395cfde8ca6a5",
    "cn-residential-advisory",
    "examples/corner-cafe.arch",
  ],
  // RM9.21 (was 685ec467)
  [
    "c0d63d99a9d991c758eb14f34d19efe616028300d5d55c93befe773a2f1764f1",
    "cn-residential-advisory",
    "examples/courtyard-family.arch",
  ],
  // RM9.21 (was 8617a667)
  [
    "4ebb2de00f8be1a5607da5919ecdf4549bf1c92fd204f9464c6fb9c5662e0b62",
    "cn-residential-advisory",
    "examples/courtyard-house.arch",
  ],
  // RM9.21 (was 23383644)
  [
    "d430cbbad1fe631386ec4fda0f43f752250652683c1d5345da12384dc89a5e00",
    "cn-residential-advisory",
    "examples/furnished-flat.arch",
  ],
  // RM9.21 (was 5c0fe6af)
  [
    "654aef0443302a1c70a263323926f4c488dfde4890f6e346d0f119d331ccc093",
    "cn-residential-advisory",
    "examples/gallery-l.arch",
  ],
  // RM9.21 (was 1590afa3)
  [
    "3657e88821f085613956c94527440c5f899a2713976eef9c3ad8f3bc60f274a4",
    "cn-residential-advisory",
    "examples/garden-house.arch",
  ],
  // RM9.21 (was e81c5691)
  [
    "6a06b3595f3a24b6e51d08b786a0f5642ed221406f325cbe7eb8ad867adfc545",
    "cn-residential-advisory",
    "examples/garden-loft.arch",
  ],
  // RM9.21 (was 15bef8cf)
  [
    "972431505e6fcaadc4e4d3f1e0db14bc857bbb1b1bb5123f719de70f5c970872",
    "cn-residential-advisory",
    "examples/hexagon-pavilion.arch",
  ],
  // RM9.21 (was bc1c7715)
  [
    "09c059aff262ce1d32cd5bfd88f940a470cd6a3932caf0d153d07391d9cd2b19",
    "cn-residential-advisory",
    "examples/hillside-villa.arch",
  ],
  // RM9.21 (was b192f29b)
  [
    "87c63785b44613662d83f04c6055872feaf16d6f4f236dc73aed31d3bd59d38d",
    "cn-residential-advisory",
    "examples/imports.arch",
  ],
  // RM9.21 (was 189afe25)
  [
    "cb9fc3485c09dfa633d4adef6facdc67ceefb8c054e8203029d4be8f41303d60",
    "cn-residential-advisory",
    "examples/knob-flat.arch",
  ],
  // RM9.21 (was 306ec05c)
  [
    "76d97af45ac5fceedc5c2b32cf622ac410ed8f39577514381f7fa592f6e25595",
    "cn-residential-advisory",
    "examples/laneway-house.arch",
  ],
  // RM9.21 (was 044f9cc1)
  [
    "35a46584580e5b7ad007acc2a6778ff62e6f1d026031868632b2f2dff90f8165",
    "cn-residential-advisory",
    "examples/library.arch",
  ],
  // RM9.21 (was 19b7733d)
  [
    "aae9d93a9215ef85e34db319b89dc28c4cb7bfbb3093117fe4251b0b77e6ff8e",
    "cn-residential-advisory",
    "examples/materials.arch",
  ],
  // RM9.21 (was 5ee52dd0)
  [
    "790dcae92ceeca14f82b9c45583a47e3d0a6b25970783d31121fb18af6bc41d8",
    "cn-residential-advisory",
    "examples/museum-wing.arch",
  ],
  // RM9.21 (was d34b3e83)
  [
    "e0ce5010861ed5ae71f69eb4d8f275172cf34661014cd30adb8b3997a7021b3d",
    "cn-residential-advisory",
    "examples/museum-wings.arch",
  ],
  // RM9.21 (was 9344dfc2)
  [
    "1f949b97724a55761a64e9caa28172505d9a1fc585176616853244aee0db9f13",
    "cn-residential-advisory",
    "examples/museum.arch",
  ],
  // RM9.21 (was 8667701d)
  [
    "6ab1f0f268b2bf03a521c0c4f234907e90a70673593a941704661d318dbecd2b",
    "cn-residential-advisory",
    "examples/one-room.arch",
  ],
  // RM9.21 (was 0eef3566)
  [
    "53af88dbf53412a5f28f338637e36cb5351e9f0fb559ba6074621c8c3a46318f",
    "cn-residential-advisory",
    "examples/parametric.arch",
  ],
  // RM9.21 (was 80225990)
  [
    "6a64362b895f8d6ba1a39bfa6a94240b019b832b9bcf80799f5c230eec788e6c",
    "cn-residential-advisory",
    "examples/practice-office.arch",
  ],
  // RM9.21 (was 5a4ebfc6)
  [
    "d6be5a0d9c23fd2bc3919ee4b03ce6e5b8dd178932f852a0b7abcc588b286e0f",
    "cn-residential-advisory",
    "examples/relational.arch",
  ],
  // RM9.21 (was 6394b2c1)
  [
    "b19a268fcd957f45e966167581754ffcda43ae478ffc24c43cf293484cd17cd5",
    "cn-residential-advisory",
    "examples/remodel.arch",
  ],
  // RM9.21 (was 7d70296a)
  [
    "38581b9c272bd7d9cc4fa145a3cbadb0564c4826982e26cf4f87e43620ec32d4",
    "cn-residential-advisory",
    "examples/sheet-notes.arch",
  ],
  // RM9.21 (was c76c8b9b)
  [
    "afd9f08bd0d0fdb05a09c2316190270c1aacd5d23de89e4b3187627248bb9908",
    "cn-residential-advisory",
    "examples/studio.arch",
  ],
  // RM9.21 (was 3103d61d)
  [
    "748136c37ac83b2d063d6364fd92284cc4bfa1f1bf44ab7c60f9d1adb2ef24b9",
    "cn-residential-advisory",
    "examples/terrace-row.arch",
  ],
  // RM9.21 (was 8b8eebe5)
  [
    "159667092ff1c5f3c04853478ac2c44ad9d3cbaec9268e147f5728537f576712",
    "cn-residential-advisory",
    "examples/themed.arch",
  ],
  // RM9.21 (was 5dbe796f)
  [
    "8b0c783670a680fc8d2a507d61bc25193f866f82a55690051fcec84f2430959b",
    "cn-residential-advisory",
    "examples/tiny-house.arch",
  ],
  // RM9.21 (was 8b1daf2f)
  [
    "c0fc124de4b5ee54484baabb529ed06abe126d44d388db0485ff780531b9475d",
    "cn-residential-advisory",
    "examples/townhouse.arch",
  ],
  // RM9.21 (was f417439d)
  [
    "f785e9cc1f151b23b9ae64fd2c62773ced3d0a252b9beab86e03d198ddc53615",
    "cn-residential-advisory",
    "examples/transit-hall.arch",
  ],
  // RM9.21 (was fe22df50)
  [
    "4db0abf38d0520e4a6989048881a1b6a5c3121ad91d90a45024e264f50f127fc",
    "cn-residential-advisory",
    "examples/turning-stair.arch",
  ],
  // RM9.21 (was f6d70f74)
  [
    "83e93302dce20fc52612ba3fc08c9c73fba9d66a425dd2f56fe68e4d20c6b573",
    "cn-residential-advisory",
    "examples/two-bed.arch",
  ],
  // RM9.21 (was 723b42d2)
  [
    "34da318283a0269cf5e138d59571c3aee0fad72baeb90245be0da706c4036fce",
    "cn-residential-advisory",
    "examples/two-storey.arch",
  ],
  // RM9.21 (was f4bbbcbb)
  [
    "7731f3853aa9df1f22851277b8de09e8b0c8a1659b81a0a8497b89e4a39b213c",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.arch",
  ],
  // RM9.21 (was f4bbbcbb)
  [
    "7731f3853aa9df1f22851277b8de09e8b0c8a1659b81a0a8497b89e4a39b213c",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.clean.arch",
  ],
  // RM9.21 (was 59bdc8f7)
  [
    "b08303aad213b2c32b038ec6c19ee955d36f066c2b7024bab6c83b13d4926fe9",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.arch",
  ],
  // RM9.21 (was 7fb4911a)
  [
    "11b45f5bdf0cc977a7444d23b04c8f88749085c7b8aacb872388edec8ea5b439",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.clean.arch",
  ],
  // RM9.21 (was b1e1b7a8)
  [
    "0e046dda50037ce12e844463896583a7d66335433cb24ac929f90d513694a7f7",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.arch",
  ],
  // RM9.21 (was 814dd3c8)
  [
    "0a22e3964df6df9688451c11252229429a2a9d1d0d957bcb6aaf2a4359115e64",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.clean.arch",
  ],
  // RM9.21 (was 19a9ffbd)
  [
    "63b7c19d5fcc25e3b7eab77304626c09fd3b64649148a4e7acda18d402678339",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.arch",
  ],
  // RM9.21 (was 251a9709)
  [
    "13e6da6fdc83ade8c7819ac221316e3e9cde765e03b6a73532e521ce49b3b7ea",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.clean.arch",
  ],
  // RM9.21 (was e0631a5d)
  [
    "0dd1ffbab66d24baa0f973620ba0269b68512b1f9804e099cfa23374f2be1a94",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.arch",
  ],
  // RM9.21 (was 34e0607b)
  [
    "51f5dd42af20bb0e1f63e3ec8ee87f1e96e858d0a8a84e29dfec801714ceb835",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.clean.arch",
  ],
  // RM9.21 (was ae57e6f6)
  [
    "f40c0d4395874f4a16d1fdba87f69ce677eb3119e24a3448e13a148cb9e449dc",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.arch",
  ],
  // RM9.21 (was d6ae9b52)
  [
    "ce93b9d6a4b50891437e458b213b2cfb333d799549c8fbe14e4e978009a8192a",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.clean.arch",
  ],
  // RM9.21 (was d48d001b)
  [
    "4ee48c67cedb14e81b7a419fe4736d801abe87f0d3df3d772bccbe028b656118",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.arch",
  ],
  // RM9.21 (was ce29b33c)
  [
    "1df2477ddf9b9eece9ab263e50c2669d60897ef9a4e427bb4436de64b8b749c8",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.clean.arch",
  ],
  // RM9.21 (was d01ce4e5)
  [
    "fedfd0621da09e04c53dc4815b284516206902ace1c0241d0ac5049b4ccf7ca1",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.arch",
  ],
  // RM9.21 (was d3f23b4a)
  [
    "301186e2e0ef425b125d20e26dcf071be3e91d4c184a71014ad3fd14daaaef63",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.clean.arch",
  ],
  // RM9.21 (was 5d24b6c6)
  [
    "03b5811b45b67c42fd021f63b3f177e0a42d0fa5db0a94e1e16e117067b3b41c",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.arch",
  ],
  // RM9.21 (was e4e79ac4)
  [
    "6ba69144f0f6c9e09d70480672e3505ad8875353625a784f7ac938734f42733a",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.clean.arch",
  ],
  // RM9.21 (was 66e1e919)
  [
    "32bc293924a83801363a6a1cc1cdeb2c44917116cd5405eede09a4e199546b86",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.arch",
  ],
  // RM9.21 (was 67746d0f)
  [
    "0a854980c7384a12e6f2ec531283a6b4fec0450f5c6dca93bb67fa926df65bfd",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.clean.arch",
  ],
  // RM9.21 (was d6c43bb5)
  [
    "02e16cdc9db555c1b08c2fa469bd52451637ca7ca802dc56583530ea5b8eab58",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.arch",
  ],
  // RM9.21 (was e59ec7ba)
  [
    "33a28f7aafc2c00db80111b83dabb9158715f0c0143b0439dc097bd65704f315",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.clean.arch",
  ],
  // RM9.21 (was 5f881f91)
  [
    "1dfad8ed915f21ef55c48c25332e875bb71d0e48e93ef7caedaeaa781d85d078",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.arch",
  ],
  // RM9.21 (was a5d85c70)
  [
    "4aced2a53e35ccf4d3ad1168615622d58a7ec010b45fc36657b4ed9413bc6054",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.clean.arch",
  ],
  // RM9.21 (was b844f8a4)
  [
    "94db4ebb7db401fa3303c6806270f6b91e1fa53e48fe2237f93bfcb2bab0991f",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.arch",
  ],
  // RM9.21 (was 0dd41257)
  [
    "c660cff05cc7b9ed092d2f5dccf998dec6a6efe45d4475230e8cd201efa542ef",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.clean.arch",
  ],
  // RM9.21 (was 7ed2ace9)
  [
    "04f0821a7c03e5c17cdc4273164a98a15ebda95e78eee20c659bc3e6ea9354f5",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.arch",
  ],
  // RM9.21 (was 48e3edcc)
  [
    "b9bab4a67df81bf170bce7dbf227803ced26b4e711cd791808815e6e39e42248",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.clean.arch",
  ],
  // RM9.21 (was 6dbd1b2b)
  [
    "4d6ae2c0ce7f7d422241adfbc74c44384ce073be6f9e70087b4de768a9c20eea",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.arch",
  ],
  // RM9.21 (was 26fe0b81)
  [
    "24ee6537aeb12284a470c888c7bff28f18ef14912d7026dea4ad1d55f85bd34f",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.clean.arch",
  ],
  // RM9.21 (was 91a654ad)
  [
    "c25c011152584db76bd480102a7cd0514cf97ccb90ba68d7c4591db6b141ef27",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.arch",
  ],
  // RM9.21 (was 91a654ad)
  [
    "c25c011152584db76bd480102a7cd0514cf97ccb90ba68d7c4591db6b141ef27",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.clean.arch",
  ],
  // RM9.21 (was d8714bea)
  [
    "b2dbfacd3ff05e73cb6c588709257d9d1ab785c40091356408403d11a8aabc73",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.arch",
  ],
  // RM9.21 (was 069726bd)
  [
    "e0ba88e62769edba6ed0fd5d9fe702ce8dc0fbce3f868ea30ade535e29be9ba4",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.clean.arch",
  ],
  // RM9.21 (was a1e64b2c)
  [
    "ac0a9012f8c4f74c0e64c4a14e615974afdef3c1b2196c88d76716ae37459ec5",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.arch",
  ],
  // RM9.21 (was 658375c4)
  [
    "b3da56e3f85ec636280d1da1c4aea9429390935200cd994d3a3f7fd84880e741",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.clean.arch",
  ],
  // RM9.21 (was 6eade615)
  [
    "ca5520e6e76e1cc509de9d19cf8d56ed07843861c610ec0ea2d3ea3ac7bd8150",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.arch",
  ],
  // RM9.21 (was 713e13d1)
  [
    "8c4af810b858e0ba0d44b997198c509bfee9933c6d9097e925c7bf0919f9ed69",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.clean.arch",
  ],
  // RM9.21 (was 17dc6ddd)
  [
    "cc9dac55b7ccbc047369b139d47474d403387d45048c4cab61265a22b4cb2d30",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.arch",
  ],
  // RM9.21 (was c22341c6)
  [
    "b74e7cbcc7e7ca9f39321b182eaea494031ecb414116d2d4fb7f7a04d811d2e2",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.clean.arch",
  ],
  // RM9.21 (was 118fbe05)
  [
    "ee412e56bf8bf9ae77f63f6ce5c0b87ac09293866cd79146e951744bd820c9c1",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.arch",
  ],
  // RM9.21 (was a468abf3)
  [
    "0426adf71e89ef07eebc0e9f70b863c2d84afd244cc0033775d8f6b9be4cc234",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.clean.arch",
  ],
  // RM9.21 (was 89d64df2)
  [
    "86ed9f886ed0be7933d26bf57c0a30704f61811aa1fd705c69e1f8e6bed008ac",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.arch",
  ],
  // RM9.21 (was c36015aa)
  [
    "1dc8268189ffc61ceac50c23ffcb2171840d122783d3e2796ce80cf621fead90",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.clean.arch",
  ],
  // RM9.21 (was d8b7495e)
  [
    "d248bd540eec63f9efe4d4cd624a76a42d0db7f5ae04fc69e294cb9dc59a574c",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.arch",
  ],
  // RM9.21 (was d09b4254)
  [
    "b48f114964d8c767a367b58fb602c930a90947fbf50d8ef57b81df7c15d41ba6",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.clean.arch",
  ],
  // RM9.21 (was f0d081b3)
  [
    "aa7a9756cb03e2f8c9bdb0dce3402ef17b4ac4e4ed6a1a5a19b4446d29036790",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.arch",
  ],
  // RM9.21 (was 841d431a)
  [
    "ea3387116509fd93f07cdfc66780071cee52243a00c4286a4b29684e33d29926",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.clean.arch",
  ],
  // RM9.21 (was a7c4f741)
  [
    "4f4af7aa4fe0f4bbc85c63e668b2f3d262301d73164769b61382fcfcee920a79",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.arch",
  ],
  // RM9.21 (was bedc1497)
  [
    "baf79bed429945b4abadb31f7c956fe783676190564862d29fee4f0bd107a6ac",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.clean.arch",
  ],
  // RM9.21 (was 948fa9c5)
  [
    "b829865a55aca7ad876ad46644265ffb91504e527371c16633844ee0e730d577",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.arch",
  ],
  // RM9.21 (was 705d93c0)
  [
    "aa589d952a6e95a4593ab6d6df1bbf729998a64bbe85e5f49447888633d20f6a",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.clean.arch",
  ],
  // RM9.21 (was 705d93c0)
  [
    "aa589d952a6e95a4593ab6d6df1bbf729998a64bbe85e5f49447888633d20f6a",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.arch",
  ],
  // RM9.21 (was 705d93c0)
  [
    "aa589d952a6e95a4593ab6d6df1bbf729998a64bbe85e5f49447888633d20f6a",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.clean.arch",
  ],
  // RM9.21 (was 4df3ae60)
  [
    "93754a7b33f0fc25952a877362714a766013d779585234ee61f1f9e0660480bb",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.arch",
  ],
  // RM9.21 (was 283b86b1)
  [
    "bf7998e397dfd21b80fa7ef3d708441f170aa1913a92d22bed919fcb7c1bd3b1",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.clean.arch",
  ],
  // RM9.21 (was 1b0487f7)
  [
    "823b077daeec26d161ad6be655fa42dea58eadbcf77e616cc0523628e5059b47",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.arch",
  ],
  // RM9.21 (was bf4b28de)
  [
    "221fca3dc98ad1adb5a3066cca5bfd6ac903f904f89e21d541e35745745ca81b",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.clean.arch",
  ],
  // RM9.21 (was 59f2dd11)
  [
    "a9cdd33eab3c0e0a2778f9e2885212ba4a4edbc4a2398c115dc04f5e6055dab2",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.arch",
  ],
  // RM9.21 (was 6e08a556)
  [
    "d1ec58d0b29de3e59f79b38eff44114c52d6f414c55889818b1fbe5c8f5f5bba",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.clean.arch",
  ],
  // RM9.21 (was a3ba4e28)
  [
    "7993c13b068ca618ca0d691c51507c9d296dc01243bb21241b75270d54c1227b",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.arch",
  ],
  // RM9.21 (was 0550c7a8)
  [
    "d48cdfd1aecb2b55704be45162a024c918469a922dec336db890fca0aa82d9e7",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.clean.arch",
  ],
  // RM9.21 (was a43bf6df)
  [
    "96e7852474e4704e963ba7437bcf4fb1057bf43cccbc4a53cfee83254e699b42",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.arch",
  ],
  // RM9.21 (was cb230d77)
  [
    "bb35dd9e6170952ed3577f31a75b094bb4a5e1e93c80eddefcadc97f6c94bd39",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.clean.arch",
  ],
  // RM9.21 (was f766e31d)
  [
    "aee5dc4ede51b929d57eea5d9702b685255860954d1c576acef5e2baff199f0a",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.arch",
  ],
  // RM9.21 (was faae6141)
  [
    "d17b2583cd8a94781ff3ddd253545b5d0219d913a16a5057f73283320f962fa0",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.clean.arch",
  ],
  // RM9.21 (was 1f75b5ca)
  [
    "b537ce5bde81b6d0094630c8030e3f60fa308519e57fe7a3a74e6fc59715e098",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.arch",
  ],
  // RM9.21 (was faae6141)
  [
    "d17b2583cd8a94781ff3ddd253545b5d0219d913a16a5057f73283320f962fa0",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.clean.arch",
  ],
  // RM9.21 (was 24dfa761)
  [
    "f8bda2f730658c08aed5106a081659222d0f61f10b0d3a26a72530f08e3ae5bb",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.arch",
  ],
  // RM9.21 (was 254a5b79)
  [
    "a323d11ed10096bafc80c8f0d6391991c4e6d10b21ebbae048f8a8051f0bff77",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.clean.arch",
  ],
  // RM9.21 (was b279d9b8)
  [
    "085b0d46984112e9cceaf4cbbd68cd2a3862e541479712eaaf2e69cc741ac2c0",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.arch",
  ],
  // RM9.21 (was ee108743)
  [
    "68de08035f0521999ef0d3a7d4ffd2147f777197fb733ced448c56f29684b4f2",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.clean.arch",
  ],
  // RM9.21 (was 9a3c25e5)
  [
    "171d439a24fc69f8de255f3a3734f5ef524290975c4f55d64abafde26ca3cd65",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.arch",
  ],
  // RM9.21 (was 05c95131)
  [
    "e93f1d85209013bcb5220aed02fa5231d962f2d8a3aea9f04a88fd98f7221fa0",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.clean.arch",
  ],
  // RM9.21 (was 54a8af35)
  [
    "fa265c5f30c312b53d28c0ccbd0fcf1881f8c886da6fc6c82051968cae9be6df",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.arch",
  ],
  // RM9.21 (was bcd752ba)
  [
    "a4d549e06241c9445c91fb54791356c1ed17b23605a95c22a5f7e06c8028e6fd",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.clean.arch",
  ],
  // RM9.21 (was cf8accfb)
  [
    "bc306ebcd5899f4e070eaeb5a6c18328e4da8993b10577bc308cd49a54683c2b",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.arch",
  ],
  // RM9.21 (was 592fdb73)
  [
    "73b5ddbf6b7ae4256ede032357487d3ebb4b907da4910681019e0f5acb618b61",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.clean.arch",
  ],
  // RM9.21 (was e37fedf8)
  [
    "4905376fd7366826b74de24f6262ed565011f4f60a17d224f90c6cc86e5942e1",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.arch",
  ],
  // RM9.21 (was 6bc7cb95)
  [
    "cc213f6e98ecb697e2ae985eeba13d7fc5ad507f81f281f5a718574abc11d3d5",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.clean.arch",
  ],
  // RM9.21 (was 87fda744)
  [
    "075d8f44d144fb6bb433d5289cabf0954df0b4ba439f459787fe27bdc95385d0",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.arch",
  ],
  // RM9.21 (was 534b6266)
  [
    "8e07c10e38d91bba82566d5340c9da6db7a2d092219e3d93d91ae815394c7c9c",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.clean.arch",
  ],
  // RM9.21 (was 381c380f)
  [
    "a7124a786849b06ba392a01e6cd1ae1beeba8dfc789666bd8d86c5efcba474fc",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.arch",
  ],
  // RM9.21 (was faae6141)
  [
    "d17b2583cd8a94781ff3ddd253545b5d0219d913a16a5057f73283320f962fa0",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.clean.arch",
  ],
  // RM9.21 (was c87bb254)
  [
    "489c5f06846f00380dc8394716d1c3d8ebc5e4022470568d548f2be85953043a",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.arch",
  ],
  // RM9.21 (was 5f28dce7)
  [
    "bc09d69685f5c6536e571b8dac7695b1f066c3419c7489412f6e5316cc959564",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.clean.arch",
  ],
  // RM9.21 (was 9508bdde)
  [
    "5667d51c86f62b0e4ec954dea45bb8a536eeaf4984c8a95b80834f6620e5195d",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.arch",
  ],
  // RM9.21 (was 9508bdde)
  [
    "5667d51c86f62b0e4ec954dea45bb8a536eeaf4984c8a95b80834f6620e5195d",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.clean.arch",
  ],
  // RM9.21 (was acdeb0b1)
  [
    "ec19bcee5c762b9a91e073e895c7021c562d728a27110c3c363c72eea688fb04",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.arch",
  ],
  // RM9.21 (was acdeb0b1)
  [
    "ec19bcee5c762b9a91e073e895c7021c562d728a27110c3c363c72eea688fb04",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.clean.arch",
  ],
  // RM9.21 (was f54f4ee6)
  [
    "9faa5318ecbf01afab93606f8ffeab81ed432463c878099ec90f55c2360577bb",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.arch",
  ],
  // RM9.21 (was f54f4ee6)
  [
    "9faa5318ecbf01afab93606f8ffeab81ed432463c878099ec90f55c2360577bb",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.clean.arch",
  ],
  // RM9.21 (was 056b7521)
  [
    "698034be2e3967abe3c4d6cef7f60e1c6fb8e322160fc216668a868e907f0a7a",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.arch",
  ],
  // RM9.21 (was d4c54070)
  [
    "acc92c5b7af0187f3fc0e73be600c5bbc352336d1a074b01797a8a9c30331ce9",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.clean.arch",
  ],
  // RM9.21 (was 746adbf9)
  [
    "2f40a2867effef04b6dc37045528c291a1b01823490d9ec41993c10317e58a1e",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.arch",
  ],
  // RM9.21 (was 102621b3)
  [
    "b86d7aca0b380144cf6ddbadd23d392d28bd302d785f3af882e61870d3cac711",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.clean.arch",
  ],
  // RM9.21 (was 53c0929c)
  [
    "6ca5d10300d7ab1214e3892d854e8373589db5f8d1b2a6d8aa49885a2c9b6b8f",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.arch",
  ],
  // RM9.21 (was 1f1c00aa)
  [
    "4a8f9b476f572c24b4245625cd8c521cc01ef82eb0e2a709f06214c473828f5e",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.clean.arch",
  ],
  // RM9.21 (was 53a63beb)
  [
    "c19aaf25586d0ce7ae034b760f6e7286120853e79902a9b124f222e337cdecc2",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.arch",
  ],
  // RM9.21 (was 85d7be32)
  [
    "adc6e3e42df771397461ddbcb010fcc493c941a2b9e6e239e9c79b83d69e78c7",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.clean.arch",
  ],
  // RM9.21 (was 43c63e71)
  [
    "ba45fdcf5f226f54043995acd67d5f12e1f42a5d7fc90297a34e4306c7ac467d",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.arch",
  ],
  // RM9.21 (was 8f220004)
  [
    "8df1c67c6f054940a674d8c927acace13cf279734029dab72a0c2fbf23e1c5b5",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.clean.arch",
  ],
  // RM9.21 (was b57c7550)
  [
    "726e4123bfcdb095d4e0b818d246d78af728b18d4eca95c70b62d0893f3c7f1d",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.arch",
  ],
  // RM9.21 (was 134c3c35)
  [
    "a538c5489d73706050584c168bc7f07768beffcbb7a14bb9102141d8beda59e6",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.clean.arch",
  ],
  // RM9.21 (was d8440afa)
  [
    "b347ef108586c5e1a85dbe1d4ba23b70e98b4ecbe1846948fcfe18254de4fabf",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.arch",
  ],
  // RM9.21 (was 7812a839)
  [
    "ef82ea9b2388036c785365a387c5c02857a835175a78bf23335747a3eea9a38b",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.clean.arch",
  ],
  // RM9.21 (was c276d52e)
  [
    "6cb025c96923351068751cec573628bb1707de99b1cb14ceff98ac717d54a960",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.arch",
  ],
  // RM9.21 (was 3e6ed5d3)
  [
    "d29d5bdec3d74aa5a6d12c4d67708988f741b61a26421ee7ac98630b993f9c36",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.clean.arch",
  ],
  // RM9.21 (was 18ed27ea)
  [
    "a5bd25593c134018393dc932796c4ae97832822bb02cc696edf7639766df997b",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.arch",
  ],
  // RM9.21 (was 3165e5e6)
  [
    "6e596ec25362bd6ce95153d663e40f04ed3518210169954f33fae966d37fa669",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.clean.arch",
  ],
  // RM9.21 (was 67281a82)
  [
    "46df9d7be354a028cbc042a90cccb36ecc55d3f2b42b149988a816df3ccf2329",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.arch",
  ],
  // RM9.21 (was af78ed4c)
  [
    "9deaecbc2e49273e85f84889c59f13059b446ac03e682a301056f614b060cb48",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.clean.arch",
  ],
  // RM9.21 (was 527a8f70)
  [
    "dd5c93b54abe39f7af647f27d0b5b2fd5f67d85a142406bcaebd2784df2e4f5a",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.arch",
  ],
  // RM9.21 (was 6d8573b3)
  [
    "a95d7df4029a837fc9735d49ccdb656621748a42f3d4ec886e317d224829ca47",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.clean.arch",
  ],
  // RM9.21 (was 6c1ba2ac)
  [
    "a882ff9a08a8cb98d8349a1aba24b69e49a674cda4f2c0af521a1e631690bc11",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.arch",
  ],
  // RM9.21 (was 27f324e0)
  [
    "76f1bdb06936d9b96da33727d0293aa804446eb4374f3cd53b0c8a22ab0af901",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.clean.arch",
  ],
  // RM9.21 (was 381fca59)
  [
    "f35f93fafdc2389eed72560b7130fb4165db24762d98d9d5d0bf55eb1abc1eb4",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.arch",
  ],
  // RM9.21 (was c80b0b63)
  [
    "47407b56208be1ce42b62004a20d8a2c5cde518b307a88eea4941e0ed5199048",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.clean.arch",
  ],
  // RM9.21 (was bd17348b)
  [
    "e34331665616d0b1dba6ecaf6a47b12b83a235bdcaafbd3854e8c7f6a4307d60",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.arch",
  ],
  // RM9.21 (was e9113a52)
  [
    "522ad933576e0f21066cb5a767306a8c227bab7c74931bb362405970bbfca702",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.clean.arch",
  ],
  // RM9.21 (was 72f21165)
  [
    "f961e6175fa8efc2840ed1911aea2413b116b72ec223bdf610f4a3c60e870b2b",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.arch",
  ],
  // RM9.21 (was e157b51a)
  [
    "cdeef61dffe8ff5673aab68940bdc168658db7106953062f4a29a88a4353df79",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.clean.arch",
  ],
  // RM9.21 (was f4bbbcbb)
  [
    "7731f3853aa9df1f22851277b8de09e8b0c8a1659b81a0a8497b89e4a39b213c",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.arch",
  ],
  // RM9.21 (was 7bfdeb0e)
  [
    "6e1131355938237ba99d9ff299b13d42634d8b64dbc97f56747c0bf1c888b4e9",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.clean.arch",
  ],
  // RM9.21 (was 33a1f00e)
  [
    "fd3b8c698695bcb7e4ac60a508a7fc1a4831ebd3892ea3ef7fb43dfa14427644",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.arch",
  ],
  // RM9.21 (was 3ae39669)
  [
    "c4b251940e011da886695a8da01cf1e3ae6512e98ddd60df90e902bf58480397",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.clean.arch",
  ],
  // RM9.21 (was 923faeec)
  [
    "a4ede69e8bfa167e5f60082dc7306eefcface8a24de1b33a3bcfc3ec6f19006c",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.arch",
  ],
  // RM9.21 (was c8122259)
  [
    "45c8ec5d57f465a6d1025e465c65ff92b473c630158a5d5b9e9629c63f221a5c",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.clean.arch",
  ],
  // RM9.21 (was d9b63cde)
  [
    "6dd4a53913aa60e503bdede7a18a2128d281d505ed21b0ffcadda54a44516fcd",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.arch",
  ],
  // RM9.21 (was 56d1767a)
  [
    "3c380277e5ce0b5e31399cbe09d19dec6da24204a6fb2e5e658d04c8c3c08578",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.clean.arch",
  ],
  // RM9.21 (was 04a1c49d)
  [
    "4e35d040deb9ec2b7821c2e5999af60f425449955df5d7f6903b263779b9767e",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.arch",
  ],
  // RM9.21 (was 4cbfbb01)
  [
    "0242e2cebd3808a0dbe8c27d9f683f7b6788c8b6332f7921fdc60e5516900413",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.clean.arch",
  ],
  // RM9.21 (was 78254565)
  [
    "09ae59421969bc7bf4cc457e6e019cb66b987a70cad3e8e262198ba94b8c41ca",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.arch",
  ],
  // RM9.21 (was e02cc44c)
  [
    "455547c3dea137c83897b09a04778cb0652b13088a1854468587265918b8f6c3",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.clean.arch",
  ],
  // RM9.21 (was bf872c26)
  [
    "d3091cdf28d164460bed2035f37ae87d98e328a3cff4f801ec28a0f88b4170b4",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.arch",
  ],
  // RM9.21 (was 01287fca)
  [
    "e9528792aefbbf59071950fc411341478a1513ac4fdebad150ec950b7342ecd0",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.clean.arch",
  ],
  // RM9.21 (was 192fdcf2)
  [
    "8c7756076b24c832555fcef9c3ddf18995cc067d248067854f6a4878ba803f94",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.arch",
  ],
  // RM9.21 (was 2d668e25)
  [
    "92f4873a5b8cbf1b75036345e8afa822f7695172b8a120d11cc480071900a618",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.clean.arch",
  ],
  // RM9.21 (was 5289c925)
  [
    "7486d9999507cef4bd40f7ce2fd6278b55c5d0f8810b535f49c44fe6960aeaa4",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.arch",
  ],
  // RM9.21 (was 7ce5a4c3)
  [
    "90d06a0167b3d0381184e5675b2e57a812bf662c4dc127b742babd37c16d7075",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.clean.arch",
  ],
  // RM9.21 (was f9fd5c1e)
  [
    "af8179df545bada94580209a0c4f926ef317dc3e2074831bbe2ccbf55a800780",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.arch",
  ],
  // RM9.21 (was 02e0eaf2)
  [
    "79c0547f1ffc87a0b603b3cdcc5e88bae1a422d2a1e4b363f55033c31321ee63",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.clean.arch",
  ],
  // RM9.21 (was 51eb8464)
  [
    "ae18a6b5aab34dfcd1f3cfdb801c99526d9a2472b71140926a86e1539c04125c",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.arch",
  ],
  // RM9.21 (was 7548d17a)
  [
    "075d6026aea02129ca7ddb98d40fc4ba5c5cc9012d8e7a107b4cfcf65ef9d3b8",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was f2211d86)
  [
    "a3533959620aa00c20e3478cc48f57f575b0e57e5811117572ac13f6238cbd23",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.arch",
  ],
  // RM9.21 (was 4b99dd9b)
  [
    "5c291062aefe254941edb327c24c89cd31de6f28a5d8c2babac332da59f85f58",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was 8dfa748c)
  [
    "e52ec57dff6e9120013a297fc1347a1771f9734c859a4615e4e35ebc55518dcf",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.arch",
  ],
  // RM9.21 (was 5b23e41d)
  [
    "6336469b14cd9476282f0a91ca1106560f23bb0ae8fe893513d30bbeb12262b6",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.clean.arch",
  ],
  // RM9.21 (was dfdaf67b)
  [
    "b85f4b13114f800f10baf5aa0ec96220528aeb00d9a0c1c26fc8bd63274ac601",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.arch",
  ],
  // RM9.21 (was 68750297)
  [
    "b866754328848b5587327540d0fd2cf663775515f704817a54b407089d062b3d",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.clean.arch",
  ],
  // RM9.21 (was a3662f99)
  [
    "53d68e97aee2b8054707a527702dd6bbeb17d161047b29595ece75468595e9f1",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.arch",
  ],
  // RM9.21 (was b9552d92)
  [
    "071d493fedd2ba7474fe989e5da4f07c8657eb123f4735ea026e1f7821020d5b",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.clean.arch",
  ],
  // RM9.21 (was 15f0690e)
  [
    "b32d4463efcfe19e3f1b2ab4762ec3f34f4e88b8b0eee42541d89c3c2b2aa2cb",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.arch",
  ],
  // RM9.21 (was 932ac5ed)
  [
    "d77d0dbab44319f102973215e3e1a34561ab3ba00f95201de77103e1ee00876d",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.clean.arch",
  ],
  // RM9.21 (was b822b90d)
  [
    "0d40b6f54c9669b66800f9f3b61a443230dcdc18146b46ef92bfe4b7d6e531a9",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.arch",
  ],
  // RM9.21 (was 4a3ac8a3)
  [
    "62798bf8a50097cdab6cb923fcbbf1e31684ed794de5e1a725db3451c4449b92",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.clean.arch",
  ],
  // RM9.21 (was 59dd1b1f)
  [
    "bcae0b1a74a7b460bfd5d8da8628e54f932b94588a7fefb09ea1aa4a2f51572d",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.arch",
  ],
  // RM9.21 (was 056c2aec)
  [
    "b7ebc40d1879a39105ef9249b42ba0010bfb52abb83b5ee57fb437cdc8f140ca",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.clean.arch",
  ],
  // RM9.21 (was 8c507502)
  [
    "fc2ea6273a534b7500ff1d502a9995ea0f2abe87b46b17e1809e9f1f4920e048",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.arch",
  ],
  // RM9.21 (was 10a535b5)
  [
    "b958a6453a6f93b150d45afe4899eea55d00800f2a199baf8adc175c95bce986",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.clean.arch",
  ],
  // RM9.21 (was 578ee7fc)
  [
    "87d225ce5f71d789211bfb120bf306875e065122557a7046ff4dcd700037a8eb",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.arch",
  ],
  // RM9.21 (was 056c2aec)
  [
    "b7ebc40d1879a39105ef9249b42ba0010bfb52abb83b5ee57fb437cdc8f140ca",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.clean.arch",
  ],
  // RM9.21 (was ff652e3a)
  [
    "aeb3d92a7b4e0887128d4878166130b452c4c6e0ae2f8c2c6c8774b8f3910bcb",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.arch",
  ],
  // RM9.21 (was 9816fd98)
  [
    "e5d21a1812aae6e26d07a0e4426fa41da7a47981b4bbf99be63c36a8129389ac",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.clean.arch",
  ],
  // RM9.21 (was 64dfc962)
  [
    "26af027e3c58ca74f29f5f9018b5341a5393ba823d434ef291be155d6d3e5bed",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.arch",
  ],
  // RM9.21 (was cfb28bf9)
  [
    "2e3e63d550abd103e2e97a26e50a4ad7d03014f7919d4f6e4fa0162e0b616f2b",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.clean.arch",
  ],
  // RM9.21 (was 300411a3)
  [
    "14e93f92393d99c34694613b379e7c8c83291cfadbb5b36e7f74a63e68f0fb15",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.arch",
  ],
  // RM9.21 (was 056c2aec)
  [
    "b7ebc40d1879a39105ef9249b42ba0010bfb52abb83b5ee57fb437cdc8f140ca",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.clean.arch",
  ],
  // RM9.21 (was 5549b446)
  [
    "67195d492caeb9d885435ae6b0c6cb293bcedfd684b66bf0ebacf636084cc270",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.arch",
  ],
  // RM9.21 (was 673cab33)
  [
    "606bd97acf57f25f44d888098f2edb3b336fe75534e8e2749388224cf9220945",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.clean.arch",
  ],
  // RM9.21 (was 27bd6a64)
  [
    "d864c5bc6a0ce5e91478559a0e30c60a24c2631e2b2035ccc19aa13e3f286b64",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.arch",
  ],
  // RM9.21 (was 682c7b60)
  [
    "c91242163fc3ae78e1a1aac766c5fa9cc737ad164c48b3548cfe91cb40873936",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  ],
  // RM9.21 (was a3f5b38a)
  [
    "4aa7251f5f97330c196a4f94d32405a7da24b8c3d8daec04f426b1e0f370de8e",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.arch",
  ],
  // RM9.21 (was 86fa1c41)
  [
    "d97c8e716adfb5411a3dfbad403c7441dee2559854c4b1d4083b6d409f60df8e",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  ],
  // RM9.21 (was 91f8ea0d)
  [
    "9fa2b7b2d84365a7aabbd1abdadac9f299123598b6425db11dd821ef8b95315c",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  ],
  // RM9.21 (was c3814d5b)
  [
    "85bfe82e8df381e5b37c2572a8f2144f9676956ddd01624c28dbc64244e4fc39",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.clean.arch",
  ],
  // RM9.21 (was ad356ca2)
  [
    "b3cb90fece8ae690d02d720dd96520ae85ab1934e8ad610d07675f996ac5dfc1",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.arch",
  ],
  // RM9.21 (was faae6141)
  [
    "d17b2583cd8a94781ff3ddd253545b5d0219d913a16a5057f73283320f962fa0",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.clean.arch",
  ],
  // RM9.21 (was 837bbfd6)
  [
    "85d545ff1fcf9fdd96655cf7de3db01f685b0e36426b119d9ab8d85a8525c9e4",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.arch",
  ],
  // RM9.21 (was 02932ee7)
  [
    "318a267a0546a5a4351b3878f39da5100bbd4e6ead8a5280bbe5d309b5baf17b",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.clean.arch",
  ],
  // RM9.21 (was 6b38c9f2)
  [
    "5ba28350ee0b5727fafc5efe193353877d6eaaeee1244313b24470dc31216595",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.arch",
  ],
  // RM9.21 (was 678dc612)
  [
    "e4ddd2fcf1616010368d49f76e2750d37677335b7ca599da6c8541e2ca25c48f",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.clean.arch",
  ],
  // RM9.21 (was 414de38a)
  [
    "e58a716d027da99509a8f27e796e34ce99f598f0f06448480530eb4f23f3d2a0",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.arch",
  ],
  // RM9.21 (was fca79ed5)
  [
    "1a0c0d62fc8c37b2807ce81b84f78322b640cc710f7f2232642c935ea8988a41",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.clean.arch",
  ],
  // RM9.21 (was d2fc8212)
  [
    "e82817f9dc8bd11b0156a84056c8bac2d484f195d561925c4d71164a4d539003",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch",
  ],
  // RM9.21 (was 02932ee7)
  [
    "318a267a0546a5a4351b3878f39da5100bbd4e6ead8a5280bbe5d309b5baf17b",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch",
  ],
  // RM9.21 (was 5a4dddbb)
  [
    "a9d353f42523ce587ae392b52a0a7f57cfb55e3d117de4970bcc336813ea531f",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.arch",
  ],
  // RM9.21 (was fca79ed5)
  [
    "1a0c0d62fc8c37b2807ce81b84f78322b640cc710f7f2232642c935ea8988a41",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  ],
  // RM9.21 (was 9780a63c)
  [
    "81479c71d64fbc7f558ca0bdd9cc0a59538c6b4e89432602c7a7eb65510877f4",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  ],
  // RM9.21 (was 3a716ce2)
  [
    "b2991f22f2c757402b927995b52e322ba2dfd2c70306a9911a052c63c963729b",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  ],
  // RM9.21 (was 8201953b)
  [
    "7789aa934aa1fe5c1ae41dc4ebd3149ee3689ac8a1537f56ce1584b2b0a241e6",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.arch",
  ],
  // RM9.21 (was a66a69f2)
  [
    "774b238953cd4819b5ea2fcbb0e60a43dd7934545f69a5d4e4827d2d5ac2f442",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  ],
  // RM9.21 (was ea12e662)
  [
    "d2e2441e587b965d8e10c6802b7fc641404e5cdebf29a9e9203533c30ac073fc",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  ],
  // RM9.21 (was 27d92477)
  [
    "ae4c924ab188edfeeaf3f8f38e4fd335009b3b3be87338b2f45cd878507fb376",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  ],
  // RM9.21 (was 853e59c0)
  [
    "af2ee24669c4bea547507b76ff11ca098c0d560067fb7b99d9bf44acf7d5c0ae",
    "cn-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.arch",
  ],
  // RM9.21 (was 9a317fde)
  [
    "a00575e9438cea9f03d3b6bb72a060ac73818741775edb0c905d962b0f26fe93",
    "cn-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.good.arch",
  ],
  // RM9.21 (was 2f07bb62)
  [
    "138537811169ae039c2b820fc4222c55e533eb0da00043de51e8581890f32b00",
    "cn-residential-advisory",
    "test/taste-corpus/r12-single-aspect.arch",
  ],
  // RM9.21 (was 0aec0340)
  [
    "ea927cf88520a268e9850330171e00dee1a384b3d0763a1f93dd10f5a94e35bb",
    "cn-residential-advisory",
    "test/taste-corpus/r12-single-aspect.good.arch",
  ],
  // RM9.21 (was 32504eab)
  [
    "b7406538994d45ac7ecc170c39d053a1a7d053a3b38399070d2341b18fd15cc0",
    "cn-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.arch",
  ],
  // RM9.21 (was 47171f99)
  [
    "158d32aaab059c3a74efff53b28ce7a3823ecb8ca3ee3b9bd2b70468ce697b27",
    "cn-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.good.arch",
  ],
  // RM9.21 (was 831205c4)
  [
    "182bab3fb274a24b78f242c0e3cbb042698a1290b90b645a7e58b1df8f2c5b15",
    "cn-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.arch",
  ],
  // RM9.21 (was a3c45037)
  [
    "010b18206dd02f5c2ef4e5963cb7b430e9c435db135a28de2ca1795f3dd610bf",
    "cn-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.good.arch",
  ],
  // RM9.21 (was 89bd19f7)
  [
    "f509fe0725846ef4c39acbdb4a7e2c0e617adb1c68b59ef184a199c9551bee4e",
    "cn-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.arch",
  ],
  // RM9.21 (was 9c7871ff)
  [
    "73dddcdcd45c0aab2e74371413b534e18eeaa63c3a542e21891492ce89849e14",
    "cn-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.good.arch",
  ],
  // RM9.21 (was 7180ed49)
  [
    "81aa586d79f06705abe47b13a4d7fcc80ab0b187943cafeee1eb6c855afae1b3",
    "cn-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.arch",
  ],
  // RM9.21 (was 5952ddc3)
  [
    "0ec2bd8489ac07b996230b471f963a7f5f8891bd271b7a39f9f03e28ebef854f",
    "cn-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.good.arch",
  ],
  // RM9.21 (was fa636d67)
  [
    "631a0fbfc5386219742f3fed9e95486163b7c33c5d217de62ec372d93e49c15a",
    "cn-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.arch",
  ],
  // RM9.21 (was e348785b)
  [
    "bbe0ef93da72e4e751d3867aca48084b1639ee3155aca0f507f61c927bee4454",
    "cn-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.good.arch",
  ],
  // RM9.21 (was 24a5ad7b)
  [
    "d80b07c522d1433550ccb1cb8f9bfc48cffce0ddaadfa999babff23b7df537c6",
    "cn-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.arch",
  ],
  // RM9.21 (was 3d4f1822)
  [
    "675920b89f5d7a7686f27d3bb780bd824bcc06e0afaa9c822f3563c99ed453a9",
    "cn-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.good.arch",
  ],
  // RM9.21 (was e187d420)
  [
    "2eb716a9dfe578f42bec5758048ce289f5f81519a8fad7de907fc07ef06fd0b2",
    "cn-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.arch",
  ],
  // RM9.21 (was 490c7ae6)
  [
    "92582ad4c571d7bd162bea66ce7236bb0790188dbb20d98aee76e93c6969a7c1",
    "cn-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.good.arch",
  ],
  // RM9.21 (was 2380d84e)
  [
    "a6add2f88630218b098aa999d7b78b883eda1a596604a9948e7e73185af60eb4",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.arch",
  ],
  // RM9.21 (was 8ac97e15)
  [
    "eb08dbefa0531aad913da8eecdcd8be425f5e07868b9c09c67f8264a54c36f3e",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.good.arch",
  ],
  // RM9.21 (was 31792029)
  [
    "795fb533feb66ec7e02ea2806b6b4f9c49f68d53c1c54bdf950e3ea3d8a63059",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-living.arch",
  ],
  // RM9.21 (was e6e259ec)
  [
    "0ea73a525287ccc74a31cc75a222e891d1bf5e85d2a83cb689e68a381cf8c4aa",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-living.good.arch",
  ],
  // RM9.21 (new row)
  [
    "eb08dbefa0531aad913da8eecdcd8be425f5e07868b9c09c67f8264a54c36f3e",
    "cn-residential-advisory",
    "test/taste-corpus/r39-equal-bedrooms.arch",
  ],
  // RM9.21 (new row)
  [
    "eb22b6ee125c87df010ee460412d78d2bcf7166aa2647069cac859bb45cf2f7c",
    "cn-residential-advisory",
    "test/taste-corpus/r39-equal-bedrooms.good.arch",
  ],
  // RM9.21 (new row)
  [
    "57eed0aef01a19f67055173064dcc894d4ae62fd8851932c29d04cf7c5ea16ff",
    "cn-residential-advisory",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.arch",
  ],
  // RM9.21 (new row)
  [
    "ceec4f1c93881f88b8f6f1dac0ddc9d4555e9f21f6e1be2d3952a3d0e8171dc9",
    "cn-residential-advisory",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.good.arch",
  ],
  // RM9.21 (was e14bff27)
  [
    "55019a5b8176db3ba6b5322ad6474f41cc6a770be409db5441957513889ab99b",
    "cn-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.arch",
  ],
  // RM9.21 (was e94e608a)
  [
    "589fb9a2265dc65647a9d1cb4622abc284694d68f355511d833f78335260fc99",
    "cn-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.good.arch",
  ],
  // RM9.21 (was 503f5ce1)
  [
    "1ec7ec84a203682129813753853956ee01031d82c5ccadc5d4db7253836ed158",
    "cn-residential-advisory",
    "test/taste-corpus/r7-small-window.arch",
  ],
  // RM9.21 (was ff3e6ee9)
  [
    "67ff316316580761077a3c6800336e47743d82e99f133cdc492795c4d1f67e2b",
    "cn-residential-advisory",
    "test/taste-corpus/r7-small-window.good.arch",
  ],
  // RM9.21 (was ec9108fb)
  [
    "9247a79748d0d6de13580b2aa5749ba5c79ab8c71b7b20b5ad57a88e58e80b68",
    "cn-residential-advisory",
    "test/taste-corpus/r9-long-bedroom.arch",
  ],
  // RM9.21 (was 1e122575)
  [
    "5c4964820ea46dc0c92b205df9e3d4d025c450785b34efde9fae294865672d97",
    "cn-residential-advisory",
    "test/taste-corpus/r9-long-bedroom.good.arch",
  ],
  // RM9.21 (was d1915d4d)
  [
    "cb3f31741b8f47a83a3a827aaa85a3affff835cd3209e4f0bde7b9211576d86a",
    "us-residential-advisory",
    "examples/accessible.arch",
  ],
  // RM9.21 (was e341b0ea)
  [
    "0a96b4baf8a3fb008ddc28f3f7e7258f36513b911890a5b3876f6fd27793fb3b",
    "us-residential-advisory",
    "examples/aquarium.arch",
  ],
  // RM9.21 (was 56eb76ef)
  [
    "03d8623eac379d737c10fa4c29d73ee1a6adda2a6b7e2e2345b64bef9d6194d3",
    "us-residential-advisory",
    "examples/attached.arch",
  ],
  // RM9.21 (was 081f3df5)
  [
    "efcb6e97232ef5f42e79ce67091e3945ff830b07f8dc304aedf2149783c788d1",
    "us-residential-advisory",
    "examples/bungalow.arch",
  ],
  // RM9.21 (was c6ecfca6)
  [
    "83572326bcefd9df763b955e7fd68f68f193ef68cddb97a022fb457744157006",
    "us-residential-advisory",
    "examples/classroom-block.arch",
  ],
  // RM9.21 (was c1f68cf8)
  [
    "35e4904a9ac37d2246679285926ef085b1f8b31a7ad48993eba880ca8df1ce4d",
    "us-residential-advisory",
    "examples/clinic.arch",
  ],
  // RM9.21 (was a828c547)
  [
    "a41636b44d19a6f00a76d983ab0200f1003754a89c5b01fb53720cfd31e272c0",
    "us-residential-advisory",
    "examples/corner-cafe.arch",
  ],
  // RM9.21 (was 391d7309)
  [
    "b2100c45072eee2662bd3678edb94a3d41e00cae16c235bea669e45c99c2c38f",
    "us-residential-advisory",
    "examples/courtyard-family.arch",
  ],
  // RM9.21 (was 024055c8)
  [
    "ff49e3878ef157d71ce53bece56bef60cbadc8de63ee6269564bdd3bce9c8d84",
    "us-residential-advisory",
    "examples/courtyard-house.arch",
  ],
  // RM9.21 (was 700681e7)
  [
    "ba947cad3115c3ba7f7b428935cc09d3f3b51af0cc57a4ca3db98e5166522dab",
    "us-residential-advisory",
    "examples/furnished-flat.arch",
  ],
  // RM9.21 (was 84e9a2ca)
  [
    "bd997eea8835cadd320ba30e9f95a1c878fa9c5c75648b8e84076c84247a028e",
    "us-residential-advisory",
    "examples/gallery-l.arch",
  ],
  // RM9.21 (was 9f3c13e8)
  [
    "d51155ddd307bb217c49cbbd241eae7636f38e019ffcd3362e764a5ab19f7152",
    "us-residential-advisory",
    "examples/garden-house.arch",
  ],
  // RM9.21 (was 5f34f864)
  [
    "be5dcec56c5c906473cf6f2605b40a61707431389ab5a2acbf1695e6b85dac8b",
    "us-residential-advisory",
    "examples/garden-loft.arch",
  ],
  // RM9.21 (was 79092026)
  [
    "2f6f4fcb5d1e32186570f1b4789f3112033c668af92cf86de80ade9326e4e26a",
    "us-residential-advisory",
    "examples/hexagon-pavilion.arch",
  ],
  // RM9.21 (was d4fc52d5)
  [
    "2ab2057dcc020ebc12cb9a2026ee65f715fe61dc94784ad56b791b6b2a1ecbf7",
    "us-residential-advisory",
    "examples/hillside-villa.arch",
  ],
  // RM9.21 (was 654d7819)
  [
    "de6c61a7e890451e7cf627cd10575eb97d430c1789271bb5532b87701254a734",
    "us-residential-advisory",
    "examples/imports.arch",
  ],
  // RM9.21 (was ae693f2a)
  [
    "085e059f86c1dcc6d05b0f4351f51fd49a21d5010f1be6ead3bb9f789f4c19f0",
    "us-residential-advisory",
    "examples/knob-flat.arch",
  ],
  // RM9.21 (was 6136374f)
  [
    "64ce71703c419272ca8e9a0ff76a648f22b0928f96873162fbb23ac77e0c424a",
    "us-residential-advisory",
    "examples/laneway-house.arch",
  ],
  // RM9.21 (was d2d11a3d)
  [
    "e40b64d71b50aaa6e75db06d47d2b5edae6dc9dd8587347b48e6ee90579471f3",
    "us-residential-advisory",
    "examples/library.arch",
  ],
  // RM9.21 (was 809da29a)
  [
    "88dd089e6cad5192d666d5fa1da83329f14f0df13a27bf6347511116a7ddbb4b",
    "us-residential-advisory",
    "examples/materials.arch",
  ],
  // RM9.21 (was 47264806)
  [
    "2616028c396d466c818efc7570f253a8cf9927edda049b6ef54a7d3835fb9925",
    "us-residential-advisory",
    "examples/museum-wing.arch",
  ],
  // RM9.21 (was 978a87af)
  [
    "d66cbf14258491fc82d73a819a1a58815e9108f8073686c4045bcfddb62f3875",
    "us-residential-advisory",
    "examples/museum-wings.arch",
  ],
  // RM9.21 (was b6598627)
  [
    "9270acb61c2c4050c480c6f332fc1779c96c9f76cedb3d3ee06f69422cf367d5",
    "us-residential-advisory",
    "examples/museum.arch",
  ],
  // RM9.21 (was 5391b9cf)
  [
    "cf9cdebee09393b620dde58f05afa4db2ea5b2a4cd785e13a197676aafac5e4a",
    "us-residential-advisory",
    "examples/one-room.arch",
  ],
  // RM9.21 (was 77b7eb09)
  [
    "8dc70d7e4b2e26663b4a7953c82e96048d114143b2b1118c36124788125e7256",
    "us-residential-advisory",
    "examples/parametric.arch",
  ],
  // RM9.21 (was 9af9e4ea)
  [
    "f493aeb093fe487c56acba7239261eb9383b812d35ace1bce5596f5c7cbf80a1",
    "us-residential-advisory",
    "examples/practice-office.arch",
  ],
  // RM9.21 (was c5f97696)
  [
    "7220cf0c8fb1237a7053777bdcf9b69b9c30c79cb3df850e3ad683485acf5c3e",
    "us-residential-advisory",
    "examples/relational.arch",
  ],
  // RM9.21 (was ebec5ed9)
  [
    "254b22eab6b50848a40db260425fdc3ddea2ce39211279a32b20d137061c22ed",
    "us-residential-advisory",
    "examples/remodel.arch",
  ],
  // RM9.21 (was 4db392d6)
  [
    "8eeb10ae1809b7169b01bfd1f9ebcd01e6c10d8ee1df0ab0dd04130b78d73039",
    "us-residential-advisory",
    "examples/sheet-notes.arch",
  ],
  // RM9.21 (was 89968279)
  [
    "81a56d22095536313eff0e0b7bb58ef17a1d1d771dd16f5e1def48de73095726",
    "us-residential-advisory",
    "examples/studio.arch",
  ],
  // RM9.21 (was f2c7e6c9)
  [
    "681aa4867db49f5a2adc30b9764f7cc1b44737520024a9a91cee10e5d26b167d",
    "us-residential-advisory",
    "examples/terrace-row.arch",
  ],
  // RM9.21 (was 8bfa7af5)
  [
    "dcb14fd209bea8b14100e0a16710a4ab6cebe4ef4f22e47744ab99dba8fc1f7b",
    "us-residential-advisory",
    "examples/themed.arch",
  ],
  // RM9.21 (was 61fe9c09)
  [
    "c22aa4b5f9d9b9f3cdba646a579e2cfa32ecbcdc2008727594384bdacdbc67e8",
    "us-residential-advisory",
    "examples/tiny-house.arch",
  ],
  // RM9.21 (was 18e09f9c)
  [
    "78dba37263f354b3e85585e1eb01dbd7ca5d5937753f636fc3b7be9285e4dd3e",
    "us-residential-advisory",
    "examples/townhouse.arch",
  ],
  // RM9.21 (was ffe990c0)
  [
    "03fb105d2ac84a0e4be74846bb972fff8ffd7fd7e6f4a3d8901e88988372cacb",
    "us-residential-advisory",
    "examples/transit-hall.arch",
  ],
  // RM9.21 (was 2150b261)
  [
    "7e8476fc10c8a82f7db28bd942452553945abfb0777ad382674ec390089b82ac",
    "us-residential-advisory",
    "examples/turning-stair.arch",
  ],
  // RM9.21 (was e27e1feb)
  [
    "c674f6fd525ae142bf7eef9e9bb908dd48304e5041a46c5210034b6e66acb72f",
    "us-residential-advisory",
    "examples/two-bed.arch",
  ],
  // RM9.21 (was 3b47ce16)
  [
    "35e83dcc2286ebc713508f8ec670ef307c083619d25016b3d4cdb751bf33a784",
    "us-residential-advisory",
    "examples/two-storey.arch",
  ],
  // RM9.21 (was 363ac596)
  [
    "9e680e03dee76e4714a3fbeb072e32bb592c9e27beef219778bd086afb477946",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.arch",
  ],
  // RM9.21 (was 363ac596)
  [
    "9e680e03dee76e4714a3fbeb072e32bb592c9e27beef219778bd086afb477946",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.clean.arch",
  ],
  // RM9.21 (was ef041738)
  [
    "f1c88949f4c5c7581d822de812b31d0db7a208fdfdf73e55b9c233c32f921958",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.arch",
  ],
  // RM9.21 (was 797da74a)
  [
    "55594666191b7c5a534f29f3b3eaefadf59edad23fdaaf6ca1bbcdcc0d035d72",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.clean.arch",
  ],
  // RM9.21 (was 41f00f74)
  [
    "c7b6c8cdbb8c39cf4d2eee1813d71c3e762a9a3ea566d6a2d5889a232feebec0",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.arch",
  ],
  // RM9.21 (was 324b990d)
  [
    "551321b1e51001d27cb0ba8a1fb8be9e7453ecc9ae21db4b4c2c1b0e46741455",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.clean.arch",
  ],
  // RM9.21 (was 29608b2a)
  [
    "49b532dde095adbbd7c1ca5234c504cc08c6f7788ce674c5f39ee635ff511f8b",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.arch",
  ],
  // RM9.21 (was f14a87b0)
  [
    "835417df0a5c65514ab69ea9b4225613597f29680dfc7ac38b16f1a534cdcd3a",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.clean.arch",
  ],
  // RM9.21 (was 02a64bc8)
  [
    "5daf6596d8b32a56c1aa0cfb366cfbeb8b413a9340f5df83e2f14b734de431af",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.arch",
  ],
  // RM9.21 (was 934b57c1)
  [
    "a0491638b404976cfaf69965a96133e8fdcc312bef9d630b6f8c4a509badc7b5",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.clean.arch",
  ],
  // RM9.21 (was 303844b1)
  [
    "0d2d170b49fccf9733af647bdad52061d2f541041747bb37f4498d42437dcf28",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.arch",
  ],
  // RM9.21 (was f783ebfd)
  [
    "b35ffda9ed3aa7047ad7262ef5a5106805bb874b90f141b8a7187e3355c2de59",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.clean.arch",
  ],
  // RM9.21 (was 9674edcd)
  [
    "c807c572cc9b4f2b1a2590f219ff6bb3db058f4975aae7121776096f1f18e0a5",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.arch",
  ],
  // RM9.21 (was 049510ef)
  [
    "f7b5cba9ab794945a25d46549f976bd99b449e381bcfd4dd8c2d6ba2f7d85fce",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.clean.arch",
  ],
  // RM9.21 (was afabc13f)
  [
    "1298b932ba0fd924f185874df013c7bc25b99c4c386269b1e2168349c5318463",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.arch",
  ],
  // RM9.21 (was e9b667fe)
  [
    "2e43210e3ffcf579c9ad5bdb7929b93b74b1f4220b355fa2f77aa46f35167651",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.clean.arch",
  ],
  // RM9.21 (was b1ce3b09)
  [
    "56eb8bf1ad8801f2f7db908c618501f2c4b1d1b44c94432f48418cf3852ef646",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.arch",
  ],
  // RM9.21 (was 3a205103)
  [
    "aad126149c46ddc2d1f9dbbb4e01327aaaf03a5e52d8b5e01e187e088a54f0ba",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.clean.arch",
  ],
  // RM9.21 (was 28ea5b68)
  [
    "9f6693e983ed59fc01725f6b3500ef75f4e7ed6d0441621d57c2711c262c5ca6",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.arch",
  ],
  // RM9.21 (was 1c63e58e)
  [
    "201d52ae7de6334bccbbcee14ee1afaadefc37eeb81217a84d444c8cdef4fe8b",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.clean.arch",
  ],
  // RM9.21 (was 8248a06a)
  [
    "ed6724028fe2a3636f1cca195c087268027d55dd57acef0a5b8be845f2d2a611",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.arch",
  ],
  // RM9.21 (was dd736e9e)
  [
    "0d0e52646337c8f922969be785888d55deda2284cded7a6a454df6f8425d0fdc",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.clean.arch",
  ],
  // RM9.21 (was ee2a5c56)
  [
    "e7730ac07aba3fee85954f0e3ffe072dbc17f19b30371f9c69b6c90074d01244",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.arch",
  ],
  // RM9.21 (was 76ef0497)
  [
    "69d37691dfedf86dbbd9ae989f872971243cc33c35f2992f4f0ddc2ab4605ce8",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.clean.arch",
  ],
  // RM9.21 (was 0a5f32f5)
  [
    "9a327c00698517e42c8a4c0a18b3aaa4262e2a955363c7ac93824cfbc8ea27e4",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.arch",
  ],
  // RM9.21 (was 2d79b97d)
  [
    "7ab087a747006290cb76f6bc0d6eaf7fa180f235cc031887c0926b216e5a69a0",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.clean.arch",
  ],
  // RM9.21 (was 87f482ac)
  [
    "7232f7e38f310f91bf291a8235111a41cd73ba1a18b6430b7581440a00d06572",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.arch",
  ],
  // RM9.21 (was de8e0010)
  [
    "8470cab1803a3f07252cd797b7ec8d136bf591945bd87ce76b96d8ec3d313d60",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.clean.arch",
  ],
  // RM9.21 (was c5627569)
  [
    "e17662d3723ce2a3e7dc6f27066d113ebb57c9b813bd40f40c5918d17d225481",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.arch",
  ],
  // RM9.21 (was 0dffff89)
  [
    "4d0ef02ccd225aea4e90f51fae0bd6e4592b92594598fd9426fd7e1e86b2050a",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.clean.arch",
  ],
  // RM9.21 (was b459354b)
  [
    "eb2b8dca56e4c054a3a550b293abd422430c710f29658cd4dfc3c30fe20171f9",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.arch",
  ],
  // RM9.21 (was b459354b)
  [
    "eb2b8dca56e4c054a3a550b293abd422430c710f29658cd4dfc3c30fe20171f9",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.clean.arch",
  ],
  // RM9.21 (was 44efc9f5)
  [
    "9984c26a936d78d9b8c12a538dc051ddff1625682dca8f71ed46d1b1311f0439",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.arch",
  ],
  // RM9.21 (was 5770282b)
  [
    "3b0ea9945e41669a0f126db1e9c8d74b1d68be27aeeb35db7f7992be1adf2253",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.clean.arch",
  ],
  // RM9.21 (was d64126ca)
  [
    "0e1d8f357966e13c4756822201c87787a56f7c654bff908b063c1e07e5c4e893",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.arch",
  ],
  // RM9.21 (was 4e954258)
  [
    "b70dae6382258f5c0fa8469de61656dbe46a04e19bd84484a57fdda1c7a79812",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.clean.arch",
  ],
  // RM9.21 (was 0107496d)
  [
    "c04b1ae0daeb5812ecc2540728b468cd4e87c01e0b0b16a7a3306f008b70a84a",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.arch",
  ],
  // RM9.21 (was 72c269c4)
  [
    "15663e3c0741df0322257a3645a79624ee38f287d4010257a317f332459d0252",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.clean.arch",
  ],
  // RM9.21 (was 07f951c5)
  [
    "a225bbc37a4051ec276425b7cb9f91e44145bb7ecac5183e947f3b7ff9c7caea",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.arch",
  ],
  // RM9.21 (was 455caa18)
  [
    "dcaeaa5cebf13886fa831d3b5ed947e680f907b77b715cfab0e7596fbf778170",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.clean.arch",
  ],
  // RM9.21 (was d1ffec7c)
  [
    "09a841be58596a050fe31aef56f0a8a469243aa755329693130222add30b69cb",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.arch",
  ],
  // RM9.21 (was 933e9126)
  [
    "e7a6594bd3ce370db95a76e90b3c4542e2642d551f1096ecc4b87d1125ad003e",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.clean.arch",
  ],
  // RM9.21 (was 6e99a8ef)
  [
    "530afeda4b35589e7fca221ad6def216a873e08efc811cc53f3d23f949bd7124",
    "us-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.arch",
  ],
  // RM9.21 (was f4164964)
  [
    "db60b2595b7718e3ce1b5303ae88d606a98cc4e5a8642980423658db4928ac0d",
    "us-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.clean.arch",
  ],
  // RM9.21 (was ad1ee0cd)
  [
    "def194c17ec46872259faeeba19f0864040ff6f1be879e299a884751ba34f75b",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.arch",
  ],
  // RM9.21 (was effde93e)
  [
    "67fb96b203fe6b762dcc60842512d1bbab3b576ab68e5daa4a37b4002a88fda3",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.clean.arch",
  ],
  // RM9.21 (was 1f349561)
  [
    "19a28b5ec7d8a42267dfab8be8a9ce9bfee731d8e1d4ead63c1e077b45a28ab9",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.arch",
  ],
  // RM9.21 (was c7bd97e5)
  [
    "1cfc46d386a8fd4714cce1a2c06e7dc3474301b5c5d537777a391fc37836fa8d",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.clean.arch",
  ],
  // RM9.21 (was 8cdce8ef)
  [
    "cf7cd4a956ead2a3fd0fb18c37b45931327a946bfedc87a00b851cab5da94628",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.arch",
  ],
  // RM9.21 (was 55634915)
  [
    "cf7eb8666ad63697345fda218d6f35d938c6aaf0792abc2222220bfcd26aba9f",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.clean.arch",
  ],
  // RM9.21 (was 93ac43e2)
  [
    "c2073be7efa47bee8dfa8ce630cb7d25f7accc04da6dc8edfbae6705d1079cd1",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.arch",
  ],
  // RM9.21 (was af442aea)
  [
    "50f067507de0482ba1151a283045a147244a5d39f1381ccb821c60d64e72f3bd",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.clean.arch",
  ],
  // RM9.21 (was af442aea)
  [
    "50f067507de0482ba1151a283045a147244a5d39f1381ccb821c60d64e72f3bd",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.arch",
  ],
  // RM9.21 (was af442aea)
  [
    "50f067507de0482ba1151a283045a147244a5d39f1381ccb821c60d64e72f3bd",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.clean.arch",
  ],
  // RM9.21 (was b2b6a3cb)
  [
    "77f34b0b3d6ce4e5315c9d98ba4262e9419ba20885a148fc032ddd59981b3d56",
    "us-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.arch",
  ],
  // RM9.21 (was 5efcd7bd)
  [
    "459366bfa5308ad4771fcdde1893f1c092f1fd1643939c2dfbeecc42a22e1096",
    "us-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.clean.arch",
  ],
  // RM9.21 (was bab233ba)
  [
    "fb16ed44dab55f18cfe6a67a44cec682ece8a4fe27d5268d39e4d2dd010c1338",
    "us-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.arch",
  ],
  // RM9.21 (was 2a7ae8ec)
  [
    "370e93f4a79174a2104da7d190bcc743b2751e2a956b35657091be3f1f945488",
    "us-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.clean.arch",
  ],
  // RM9.21 (was 9b4c4718)
  [
    "cbd89d2e3b1bea5367cee3be598691dd81b829ecabb851b38efd2e88a714f171",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.arch",
  ],
  // RM9.21 (was c0675038)
  [
    "d22b3145db096a6c93f109de0379e538cfcd8a18920ab6f8423ddfc016523297",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.clean.arch",
  ],
  // RM9.21 (was ee6cfb55)
  [
    "5f092c4fbd19e221cdc8c2f3432d1509a34d497af0a3edef1e394585c217c887",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.arch",
  ],
  // RM9.21 (was 3aec9214)
  [
    "51dab62a64c9668f9d10e846685051c652232dc42706fb619071a2dc155e611d",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.clean.arch",
  ],
  // RM9.21 (was 088fdf79)
  [
    "29eb073925e9a34164fab42b036da31411663756686e131b13bc8f0f260c0acb",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.arch",
  ],
  // RM9.21 (was ca4625fe)
  [
    "97ca4227a57679dbfe720fc4d5e59c66af62fb5d857c8450a539a3a643dae326",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.clean.arch",
  ],
  // RM9.21 (was f5cb7524)
  [
    "9b0e49941913b882754b614db78c61aa6f1f043c5a6ebdee46d9909a150284d0",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.arch",
  ],
  // RM9.21 (was 59dc47d4)
  [
    "18ba49308568004d8f782c2f5271c45b9e86661126e43c1e9fef8c5e092b425c",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.clean.arch",
  ],
  // RM9.21 (was c1fec755)
  [
    "470ea5e9eddda63deadc2ce6154a7b2c8069b6526a1dbb436f0b5c36aa03b2f2",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.arch",
  ],
  // RM9.21 (was 59dc47d4)
  [
    "18ba49308568004d8f782c2f5271c45b9e86661126e43c1e9fef8c5e092b425c",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.clean.arch",
  ],
  // RM9.21 (was 5b5d1d04)
  [
    "130d58a03b66c42f17904a98c14212b363bceb2ec5d8db66682d5c8559c249ae",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.arch",
  ],
  // RM9.21 (was 59bb526a)
  [
    "9cadd8eb76041ebd6ee3d5421f4223d1b9bbb6ae95acd3bf09bfd5256adb58e8",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.clean.arch",
  ],
  // RM9.21 (was 783b758f)
  [
    "86114f4b34624d8e7a09a2d25cba930e703b6d02292b607fd3e0e42d701014ed",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.arch",
  ],
  // RM9.21 (was 9e9a55df)
  [
    "b93af235c509981f07999a16b0c788d0583ae568c75305986fb4b96f6a7b87fd",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.clean.arch",
  ],
  // RM9.21 (was 7da5a523)
  [
    "e507b273f72b3e3f66805a6a8f59259c735e373b737eba7d927e60cb250e35ac",
    "us-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.arch",
  ],
  // RM9.21 (was 3d3617de)
  [
    "ad983664e64ebab74aa993fe4aaf9f0ac8aba6492dcc4436efb4a8dcfc589b37",
    "us-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.clean.arch",
  ],
  // RM9.21 (was 44fb6529)
  [
    "c8f6c8e299d1904bfbdedc7e5b21da5a647e1f28ac5d815218c1a85542d45052",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.arch",
  ],
  // RM9.21 (was 4056a0d1)
  [
    "319d12eeab63711b984a9369ca963aff7ff29e7b2e11f2c86c1b8449045c0461",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.clean.arch",
  ],
  // RM9.21 (was f53bdc44)
  [
    "d9d6ee7ae26321385933d3c8ac7fa6c86539c6944e719163f47cc828cd573df0",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.arch",
  ],
  // RM9.21 (was 7df664c1)
  [
    "e3a434d024672d56bbaf722dca0122a2f1c508d49e2ad933e8da1c76ea12ff80",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.clean.arch",
  ],
  // RM9.21 (was 2606a1a1)
  [
    "a0cd7c851d09fccf97952704d9dfa842496452008698c211bc7f4aed077d131a",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.arch",
  ],
  // RM9.21 (was 41aa62ea)
  [
    "ec8eb613db1eb4e165a1f912e7c3c9299e1be5f51adb53fbc567aa4518ebfbbe",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.clean.arch",
  ],
  // RM9.21 (was 574b22d1)
  [
    "f02326646e75126652bfa5271836b33baa7601a910875110139e5b24eb418a93",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.arch",
  ],
  // RM9.21 (was 64c08fc5)
  [
    "18abc675eca6a743aa3ca9c206749b982c16d68536a58abb83600057b01790a6",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.clean.arch",
  ],
  // RM9.21 (was b02a2553)
  [
    "8215383b89c359d02514705cb3be8223f5ab4093c83d0563fccb510203aa300b",
    "us-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.arch",
  ],
  // RM9.21 (was 59dc47d4)
  [
    "18ba49308568004d8f782c2f5271c45b9e86661126e43c1e9fef8c5e092b425c",
    "us-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.clean.arch",
  ],
  // RM9.21 (was d32159b6)
  [
    "e483cdf0886424956e056412fc6ccdb69ee5c88d11ede94ffb1ed706f85536cb",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.arch",
  ],
  // RM9.21 (was b6cf8b29)
  [
    "edf5594095f4e1c4558029ece8babfd24fbe298b19c9467332383a6f841a9205",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.clean.arch",
  ],
  // RM9.21 (was 23ed9291)
  [
    "03572926affeee19bd139aac685a176e0badda8f56bd6a1ad4533100d7db15d0",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.arch",
  ],
  // RM9.21 (was 23ed9291)
  [
    "03572926affeee19bd139aac685a176e0badda8f56bd6a1ad4533100d7db15d0",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.clean.arch",
  ],
  // RM9.21 (was ac915b0d)
  [
    "1eceb81677cfd3bd217f5390e4e270c1fb7bfa85e5700874c0bc58f703a4e6d7",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.arch",
  ],
  // RM9.21 (was ac915b0d)
  [
    "1eceb81677cfd3bd217f5390e4e270c1fb7bfa85e5700874c0bc58f703a4e6d7",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.clean.arch",
  ],
  // RM9.21 (was 9740e741)
  [
    "51325ba5f051e9eeaddffcc4fcf9923ff81db469cf9270e86484c3ada3f7a730",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.arch",
  ],
  // RM9.21 (was 9740e741)
  [
    "51325ba5f051e9eeaddffcc4fcf9923ff81db469cf9270e86484c3ada3f7a730",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.clean.arch",
  ],
  // RM9.21 (was 1957a613)
  [
    "8e8bf10bc860ddb75fd11ea6c4c37bc6060ddfc78c672e81edeb3a4ed1410ae1",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.arch",
  ],
  // RM9.21 (was 6da54ff5)
  [
    "d7f84d4ae5412fdba80b00b2bb843f12a3711834a00e358b17ae9ec6aba95d96",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.clean.arch",
  ],
  // RM9.21 (was f298146b)
  [
    "22ef70a8310e0143923cfd08704fbff19a15d936fc186ba773c0f873145565a7",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.arch",
  ],
  // RM9.21 (was 0746524d)
  [
    "6a3f94ae1391fc6f99e5272e84433545f33603fd6ab63311ee9a51ef766640d7",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.clean.arch",
  ],
  // RM9.21 (was 5bc56890)
  [
    "b2e0792a92909f3a1f73b01a3e15ccb85b86c97c9cb4e0b1b2ac12f4ba53c71f",
    "us-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.arch",
  ],
  // RM9.21 (was 80d765ce)
  [
    "8b48e796da80af2755622cb5bfcd7c95774ddc3a8e6285a10ba7243327cf8680",
    "us-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.clean.arch",
  ],
  // RM9.21 (was 70298496)
  [
    "cb76a9e73270597ae837970eb21942223b2eae1fcf0a37b47942463f0e67ca71",
    "us-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.arch",
  ],
  // RM9.21 (was 0dc14b90)
  [
    "321d3c5991a53d00ac27ded77cf193ba79ac959a9894bf030684e296380cafec",
    "us-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.clean.arch",
  ],
  // RM9.21 (was 6760fde6)
  [
    "ec8968a89c7249b8ee3de80ba98f252792e4215cd3ed5d3bed276b41e1cdec32",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.arch",
  ],
  // RM9.21 (was b119a116)
  [
    "09ce29b547c2ba29a68ec3f2652c0fb96a7de6aee4cc6811bf302c2b573c629b",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.clean.arch",
  ],
  // RM9.21 (was a9d75c96)
  [
    "d42150193a1b2340a6cc2c6e60fd48247c90a834fa93ad2f6a8e09913a4f7c1d",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.arch",
  ],
  // RM9.21 (was 802b7a3c)
  [
    "89757571a82bcca5f1658a53777dcabd8bc47534151a96034208038386c1b4f3",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.clean.arch",
  ],
  // RM9.21 (was b9f74580)
  [
    "7ac6a32e6044dcab277f50ebc1de058ef37bd4e62807fac18096cd6ba253610e",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.arch",
  ],
  // RM9.21 (was 881732bf)
  [
    "7d38238c4a7ab158befa03b897998ff20909612480519877e300f3a865ef2522",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.clean.arch",
  ],
  // RM9.21 (was ce132198)
  [
    "b96fae4efd3e4966565b85182b761ef87f520abf65633dc0f8a1b03cfeef8786",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.arch",
  ],
  // RM9.21 (was b5cb22dd)
  [
    "4386e3d5ecf87f138333a4eb766aed68595f3b3ea5d19478a8a438481c304337",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.clean.arch",
  ],
  // RM9.21 (was a3be1d73)
  [
    "88fece1cd3e8806742a286ec05ba0c4649dd66b95ebebc963d5abc55dc8daab0",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.arch",
  ],
  // RM9.21 (was f59f585f)
  [
    "14a37e3aef2e89af70622a916bf194b7bd2ff4cada6b0af8a0ee3f6fffecea74",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.clean.arch",
  ],
  // RM9.21 (was 81e8ad54)
  [
    "821d86aea82e2bc36f94f60c04fdd6a44f495ddb0794bb54aa5e2788f4cc5722",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.arch",
  ],
  // RM9.21 (was fdcb9bf7)
  [
    "b53d770ccf2cca723cbe5e50edfa74bdfb28daf636d0cd277a84bcd72917c860",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.clean.arch",
  ],
  // RM9.21 (was a71fada0)
  [
    "2aa445a700c0f6624ac14604ae694919335bccb16785e99a20bfc50053357a12",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.arch",
  ],
  // RM9.21 (was 021174d7)
  [
    "da6a7aa58c6b95494259cdece17e5c9fe1110aea32bda76f132fde8f6e294e8d",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.clean.arch",
  ],
  // RM9.21 (was 2ed86701)
  [
    "ecfb6fea9ef9bed72ae369b3c4ca74b07c8daea85e16758c45a46f04e8ed62ee",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.arch",
  ],
  // RM9.21 (was f4d5e8e3)
  [
    "afdfc581254f871c6c956b93ae3e4ef30a418cdc31732ffde8cf0f98646e5adf",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.clean.arch",
  ],
  // RM9.21 (was c13c3cc9)
  [
    "6949809d9cba62f6ae24fc8665ac0b71f2511d37221ab26d6584cc034c710471",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.arch",
  ],
  // RM9.21 (was 56b73cf8)
  [
    "f45909ea8a33f1e3672cb8484af8f30b1c6a2f46599af5638d61f368ac8c8e9b",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.clean.arch",
  ],
  // RM9.21 (was 0039c2da)
  [
    "ef235c0aa76d1bf40beb329716246b69bdb9d5955b78739729c7c40c9b12f4e6",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.arch",
  ],
  // RM9.21 (was 906e4a85)
  [
    "91a856bf3dedc8fa653c18e4501f071402c885a2d4f69192f0c093ae619e5415",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.clean.arch",
  ],
  // RM9.21 (was f285c68d)
  [
    "3859cfaf6929da583e33fb58bee73b706e58085b6566062c0e027ce5506bdb62",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.arch",
  ],
  // RM9.21 (was d5e0d623)
  [
    "a12cdf7d32447f34fa5de366d7845781676c03b0b039933fd1d07e5616d3cc39",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.clean.arch",
  ],
  // RM9.21 (was 363ac596)
  [
    "9e680e03dee76e4714a3fbeb072e32bb592c9e27beef219778bd086afb477946",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.arch",
  ],
  // RM9.21 (was f64730a0)
  [
    "fedbf7208d64617743c1d8ae447a15f825d2a6d9e81a2c6abc7b3f9d9f24217e",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.clean.arch",
  ],
  // RM9.21 (was 0bc98ede)
  [
    "bbd8ae4f84d8973a0f71a4624e0c603a15dcc825c51c2f1c021b51b99e4c8d23",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.arch",
  ],
  // RM9.21 (was 05dd7403)
  [
    "eb4aa7edc013ccbefa200803529c2870979b2b79a051b6c38862df4b8b07e311",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.clean.arch",
  ],
  // RM9.21 (was 0d98b108)
  [
    "2379f8e7921518b6857701fc278c23fc0995c36d7e82cdc0920cf7f14dee09ed",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.arch",
  ],
  // RM9.21 (was a28cb4ee)
  [
    "c9493dab328c95ae5f30d12b687b626161d5a91d82ca4e8cb98b0c99b3e62c18",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.clean.arch",
  ],
  // RM9.21 (was aba0c203)
  [
    "772cd48623be086d3236a8a48b6df45ddd1413ed63a5ba027409bc18f5338d85",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.arch",
  ],
  // RM9.21 (was 444131d4)
  [
    "a7f0071c58a6d163f1692dd2218d5b7fd440eb92249d738e838dafcd7495288b",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.clean.arch",
  ],
  // RM9.21 (was a9a6da85)
  [
    "b79b07042bec2a1ae9c900f40afb145f8bde4e856b3280f85fa8e78e4536285b",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.arch",
  ],
  // RM9.21 (was 173fc286)
  [
    "b52542478d47218bed224eaa4d8d9ddfc4375cc2719c24a73f2b25a357236a0e",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.clean.arch",
  ],
  // RM9.21 (was b2c0b026)
  [
    "467d3e268c671d135ca2bc31a3d887af73951843dd12c06ff2e9cd776ed879bb",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.arch",
  ],
  // RM9.21 (was e43b4379)
  [
    "b77f477a6fc105e83ed55ac92f4db1f17cbc3a9f0b8c92535b5727dc72802311",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.clean.arch",
  ],
  // RM9.21 (was a4b45ca5)
  [
    "d6b5892a393c9e2fdb43987e65fa7694afc582d3c3422e5396b19e566b6ea8fe",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.arch",
  ],
  // RM9.21 (was 619f08d9)
  [
    "8e6c2dce86b475ba4056d049b04304fd8e7365cfe4dd9dece60be455aa135dea",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.clean.arch",
  ],
  // RM9.21 (was 6d4d8dd6)
  [
    "58debf949f45992444e594aedbf93ff79fa6100df20d2abfbde337965f8756f7",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.arch",
  ],
  // RM9.21 (was aa75da7f)
  [
    "f381447927e7a3314ef585917a981f6002b2b64da598774fa8d9c56d27aef983",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.clean.arch",
  ],
  // RM9.21 (was 494697d1)
  [
    "2c6565930a1923baaad4223781fb9a4a3a60ac215234f69bfbe2b03532493bee",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.arch",
  ],
  // RM9.21 (was 532441e2)
  [
    "ca045f28c46cb1f25f41fb1bfef7e3e2048e5b3828005bc1e44dcca0709d9849",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.clean.arch",
  ],
  // RM9.21 (was 9bdb2831)
  [
    "4681642174235220feb556fe7c6e72833ff14787894da55bd048ac9c24f8d494",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.arch",
  ],
  // RM9.21 (was 8ccd42b1)
  [
    "e6e7712d66f2d307544af257f79e0e0305665f0f9b03c231ee1fd6362fc41677",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.clean.arch",
  ],
  // RM9.21 (was a031f4ab)
  [
    "a4a3017d8ccbe724b91ef60647be4d5c1bfb75873d35bf8874166fbe976f58c5",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.arch",
  ],
  // RM9.21 (was 59e3a74f)
  [
    "0d0605da850b6d6c1921581675d4a6709bff293283295f5a401f057806de6b4a",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was 6db50984)
  [
    "0801cf8e5ddb10f8b0c06a75647ed40381946cf815806b099d5d400922af1a22",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.arch",
  ],
  // RM9.21 (was c4376de7)
  [
    "88f22bcefc3c8f1f542aa5be52bbb191b3201c15dc1f7220518366513573a63e",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was 19f26a5a)
  [
    "abe303230d57e73f1c7a9dea8f8bb91150c2480a4f57d2921a6bf9ec5ed3f81f",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.arch",
  ],
  // RM9.21 (was 1a2b7cb0)
  [
    "b3432959545e0e921e6c992df442c3afeadf362f71205b2804181e8ce87b029c",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.clean.arch",
  ],
  // RM9.21 (was 0272a4c7)
  [
    "9318bea4a07edfb63b8ec2c98e01fda618bf6db9a6c0d91d205abc65e00c6490",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.arch",
  ],
  // RM9.21 (was 0fd5031f)
  [
    "a3b5cba9ce9ef705503cf7789c45f6ea3572248ae23088f0c60a52d5b7ece07b",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.clean.arch",
  ],
  // RM9.21 (was 8d53abb7)
  [
    "8bf5f19315e17641b148a4ec40c01a4a459e034a304bc24751ea4341892e9ead",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.arch",
  ],
  // RM9.21 (was b8386d00)
  [
    "a987d1509cf1321b5134eb5726a1307568cea10cfafd3c9a49668ac777ddccbe",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.clean.arch",
  ],
  // RM9.21 (was 74b3c2f3)
  [
    "09047b8cf4f3fdae0bfc346c413a3d405865693d108e494fa77c801ffbcbc5a4",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.arch",
  ],
  // RM9.21 (was 740e25d3)
  [
    "a2a181e9498245c04ff36e7578204fdec42c0d93d53935e5372c92064c97cf80",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.clean.arch",
  ],
  // RM9.21 (was be1496e5)
  [
    "b7d30620fa2b8d95a18804944d3cb6b246a5fd8278694fa25fc93f39dfb6beba",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.arch",
  ],
  // RM9.21 (was d5cde367)
  [
    "d75b3274188cb37e4b3df967ee556aea3972634a46a4941e005a576c821a29ac",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.clean.arch",
  ],
  // RM9.21 (was 38c8390b)
  [
    "800878f617527ff6a990317a2ba0763f0e11d87b7f6e48664d8b9951a820ed35",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.arch",
  ],
  // RM9.21 (was f8907743)
  [
    "acf10406750ef2095cd6aa09f504596e2dfa841a6884e50059c738055360e0ff",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.clean.arch",
  ],
  // RM9.21 (was e6b1e074)
  [
    "79c3611c92e2382ef5a51e648755daced0c5de4fe22b06b758ba925fd14da9c1",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.arch",
  ],
  // RM9.21 (was 95d6b27e)
  [
    "36ad442c110aa7f24eb01901cb3ee45d55e2b088306631d1d1de7e39ca7e94b1",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.clean.arch",
  ],
  // RM9.21 (was 093a4b25)
  [
    "557e5ace6992f2fe15d396eb540eb4fae5791a0f6126cf2a1d0fbf697e321057",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.arch",
  ],
  // RM9.21 (was f8907743)
  [
    "acf10406750ef2095cd6aa09f504596e2dfa841a6884e50059c738055360e0ff",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.clean.arch",
  ],
  // RM9.21 (was 5aa8ab9e)
  [
    "78f7de7bd304b2f979f390310e47c3a1d49263084f9ddd3c2b888d6d12837e67",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.arch",
  ],
  // RM9.21 (was c207a369)
  [
    "94ca2af1d7c56021343979098dc731322bb376857cc63c40736ed08b83d3af53",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.clean.arch",
  ],
  // RM9.21 (was c9934a89)
  [
    "dbf8f7cab2d1af1b7974c13eb24ffbdf0bbbc697880af7c0561a95c79ecd62ad",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.arch",
  ],
  // RM9.21 (was de5e6dc6)
  [
    "2cc5c4eb50be61b4cc4ddb758e0c6b63463527940f16cbc15dafbdd05bcfe650",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.clean.arch",
  ],
  // RM9.21 (was 5b88cd74)
  [
    "63edd8a0dc0099acc818bdf317e506c37aa65655549a9ef4047fbee8498a7f81",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.arch",
  ],
  // RM9.21 (was f8907743)
  [
    "acf10406750ef2095cd6aa09f504596e2dfa841a6884e50059c738055360e0ff",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.clean.arch",
  ],
  // RM9.21 (was c61a3768)
  [
    "8cc3c06b8d4f9b3f63470c1272599207c61e0ad76dbc84d002d584d935c76c02",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.arch",
  ],
  // RM9.21 (was 0210424c)
  [
    "e62cc2748750c0ee7845f363bcb9d1c4915512b1f53536c8c0cc51fdf4bee20e",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.clean.arch",
  ],
  // RM9.21 (was 0b0366c3)
  [
    "3d7125b26eed2da99ba0481c488a5e1a516326bd87b95eb77bf670096c97da3e",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.arch",
  ],
  // RM9.21 (was 57f97bf7)
  [
    "5c79288a5ed273cc88627a8b8fbb426cb72f8f25790b8b987f4055773b8f157b",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  ],
  // RM9.21 (was 99bab858)
  [
    "5ece7fe72b58213449967538cd28ec88b87381a55e9d686594af9eb7dab458a2",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.arch",
  ],
  // RM9.21 (was d5350ae3)
  [
    "2f9f80732a2f8e9a7a288521e775b946d347758df5bab85e65e8111c8b7e206e",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  ],
  // RM9.21 (was 01e6a1ac)
  [
    "39e2aeeb4cac0bb1cc44066b831e74a910a84cceec62016553e5dbf2d2e03823",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  ],
  // RM9.21 (was 02bd3c0b)
  [
    "a90d9df843df8175bb0f695dc678101d8b0d00b52744a538dbdc6fadae6b5aa4",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.clean.arch",
  ],
  // RM9.21 (was e7666da1)
  [
    "851b03a8396364f3fbe9fcaf77cf309bfd85ab5b44f63d221f0e1a90e77fb910",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.arch",
  ],
  // RM9.21 (was 59dc47d4)
  [
    "18ba49308568004d8f782c2f5271c45b9e86661126e43c1e9fef8c5e092b425c",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.clean.arch",
  ],
  // RM9.21 (was 1b488912)
  [
    "29facb784d3615c75598eb155857756adbefd32ca4715a81b7e4b569cf514910",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.arch",
  ],
  // RM9.21 (was b3bf9b08)
  [
    "5cffecc83f10a370f68679e71d9f0458668a01795bae797cc8397fe6115eacbe",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.clean.arch",
  ],
  // RM9.21 (was a7570171)
  [
    "53989e42fc05d84650b3c890af71c511f9c2752ee027987db00bd44f18b19a25",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.arch",
  ],
  // RM9.21 (was 816609de)
  [
    "7a7e66fb4bd511370529790c20b5b4b3751181d101fe4a56e78c18eaa3da667f",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.clean.arch",
  ],
  // RM9.21 (was 27345e0e)
  [
    "68b2911e024fe62f595f6d8ecc697fdbf750e31134a8dabb58afcaef38acffc7",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.arch",
  ],
  // RM9.21 (was b5636705)
  [
    "d0a2aa2f8687570b3f0d777879eb611c745f758c2202aa813aa137d958c0ea4d",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.clean.arch",
  ],
  // RM9.21 (was 50ea42fa)
  [
    "90152f6915875791d7b7f10d3ff0488a28130e15e1525d4c695ed7c5a3f7bd80",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch",
  ],
  // RM9.21 (was b3bf9b08)
  [
    "5cffecc83f10a370f68679e71d9f0458668a01795bae797cc8397fe6115eacbe",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch",
  ],
  // RM9.21 (was c75b5273)
  [
    "9c8d73f8b8286998908be7bd3153928f5e3bd391fdc6ad0ee55979b9a35b81eb",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.arch",
  ],
  // RM9.21 (was b9e6d5fb)
  [
    "3b87c95d18efb4c36fe103c49e299bce66ff8d4de348faffcc1bd9ec6c6d81a7",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  ],
  // RM9.21 (was a027688f)
  [
    "53d061c021006e4faec9bdbe3eaba923276a328e2373388015ee4a06e4dc8226",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  ],
  // RM9.21 (was 675efb6c)
  [
    "889c4a09f7e9874fdf2240c0fe5a2513bf060daad8d36a14a1ef0f058745b9eb",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  ],
  // RM9.21 (was 6400bab0)
  [
    "f3503cb525d690c899c92351acaae31b88955fda7c92dea9424aec0444fbd126",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.arch",
  ],
  // RM9.21 (was 8147c38a)
  [
    "af7dc6e3b0a6463fa4edd4130b7bd097ce469cb74752dcb94ef9e867356e052b",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  ],
  // RM9.21 (was 0a12fcd9)
  [
    "5c8c2e9a5454e427255019f0a6d9a992a041fd81035ad5b1a72bba5e9438f9d1",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  ],
  // RM9.21 (was 84115946)
  [
    "e7ac062b12e9f7d9e88637ce89f74a6716b4b6c2988c13c0d31734a55368ad58",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  ],
  // RM9.21 (was e9318466)
  [
    "66dced388ed378b3ee85a41623601c106232c86481b8c4ef3f2f285d9ceb6a4a",
    "us-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.arch",
  ],
  // RM9.21 (was eaf96e97)
  [
    "d61559aef357985b22b292e991870935b00034d69a3de2785ac1cc7becf0fbf2",
    "us-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.good.arch",
  ],
  // RM9.21 (was 98cd4935)
  [
    "473cf9e6546ee2f2eec9f25ad7c937593c040b17ea3d0d63a6f786f517d21cf2",
    "us-residential-advisory",
    "test/taste-corpus/r12-single-aspect.arch",
  ],
  // RM9.21 (was fc9b0b0e)
  [
    "c81f4572cc9bcac49eb9c95caae22cd887f3de3a792536b62a3d40a9fcac2eb4",
    "us-residential-advisory",
    "test/taste-corpus/r12-single-aspect.good.arch",
  ],
  // RM9.21 (was a684d90f)
  [
    "63af8ff1db525d9007b4c79256682073b63fac236fbde8bb0ee7ba1455dc6798",
    "us-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.arch",
  ],
  // RM9.21 (was f26e2381)
  [
    "a567783830351061d04fd2f0bcdf0ab398a4aeab8bc792f2c38570b2f2909191",
    "us-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.good.arch",
  ],
  // RM9.21 (was 79cbc113)
  [
    "198e0769f2700ce74f44e7b383d518a8c86fff331b49ee500d7f15a3b636f87b",
    "us-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.arch",
  ],
  // RM9.21 (was 35722c61)
  [
    "5941ffe8ea52efaef4ed22d1eb6ee3e8fd7ee40453b7df26477e807f8fe9de9e",
    "us-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.good.arch",
  ],
  // RM9.21 (was c05ba9f8)
  [
    "394a174edc88af1eef3acad2a0b1331701de64dc0544050cb9dc80bbeebd377f",
    "us-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.arch",
  ],
  // RM9.21 (was 8007cfe2)
  [
    "4fb461c62d967e8cb49e16236b01333d998d64744bc451fcda85f79347cddee5",
    "us-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.good.arch",
  ],
  // RM9.21 (was d81c23ac)
  [
    "9c58bc265463e7ff9564df21a5ba10de0e3f9d9e9ed3df27ab4c5287ed9350d0",
    "us-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.arch",
  ],
  // RM9.21 (was ba6f1d02)
  [
    "0da97129c88372309dfe907845e448097b5a4f65b72a503b51559e4179ebf657",
    "us-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.good.arch",
  ],
  // RM9.21 (was 1649bb9e)
  [
    "ee0a37e8a2100e14dea6d00849c3b4a081f7f9edea764424fccd2c4a8766c7fe",
    "us-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.arch",
  ],
  // RM9.21 (was b1e8ff42)
  [
    "f2cfd742435a68dd458528fa94f1f4b6dcc2cad2a29cc123bb8197b961704fd8",
    "us-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.good.arch",
  ],
  // RM9.21 (was 99219aa6)
  [
    "60ba229533ae84ecece3631dac8132aa161e54b7646d892ee08fc4f80f521217",
    "us-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.arch",
  ],
  // RM9.21 (was 142d8db1)
  [
    "bef93ef40173e80a7c125f95f37f85c659ac7ea3e4c18c37955b643a828bcc71",
    "us-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.good.arch",
  ],
  // RM9.21 (was b2bbc27f)
  [
    "5f0b2089c2be51f554e9cb5c025d1e067d50082401426921389dbd045c1c3e6c",
    "us-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.arch",
  ],
  // RM9.21 (was 386793c4)
  [
    "658930b742a476cd1aeb3064bfa2bafb708c4797227dd040f364cdd67a0aa004",
    "us-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.good.arch",
  ],
  // RM9.21 (was 2e477f55)
  [
    "5805c11c6053368d614d975e525119881b049a0de8b943fe77faa3dda2280834",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.arch",
  ],
  // RM9.21 (was 4e141605)
  [
    "0d30207e9590f48b5bf2020e01698719953dd7a3986ba431c19a5db627051494",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.good.arch",
  ],
  // RM9.21 (was 95389045)
  [
    "c7d6238f6220e68d031aeb1edef97835caaf35df5351f8089a4e80b40a3f6944",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-living.arch",
  ],
  // RM9.21 (was e1846187)
  [
    "ac70b4eba1d55bd78fa7409109c5d4828c6afb1aa0a73841a50db170dca0bdd5",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-living.good.arch",
  ],
  // RM9.21 (new row)
  [
    "0d30207e9590f48b5bf2020e01698719953dd7a3986ba431c19a5db627051494",
    "us-residential-advisory",
    "test/taste-corpus/r39-equal-bedrooms.arch",
  ],
  // RM9.21 (new row)
  [
    "a722c91e7e4d60b4a1f4eb1daf70047e0469b7c3635894dfca62ed1aae85a9cf",
    "us-residential-advisory",
    "test/taste-corpus/r39-equal-bedrooms.good.arch",
  ],
  // RM9.21 (new row)
  [
    "0a06bbb2cf3b28c24aae5e6fdad0e96e27bb55558cdc8539872199b698a9742b",
    "us-residential-advisory",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.arch",
  ],
  // RM9.21 (new row)
  [
    "c8e97de2a5b08aca2b0db7155e2379b553686dfd79fa09f5f258efe8f4268ae5",
    "us-residential-advisory",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.good.arch",
  ],
  // RM9.21 (was ec1272a1)
  [
    "df8329b88a9261fd69cc7c16f5b4ab7b7f8951eead8cc87d734a578af0f302fa",
    "us-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.arch",
  ],
  // RM9.21 (was 52753db0)
  [
    "f913cdac18a2535711195d3f88866d30e5436113a722bddb41ea7c5196cee262",
    "us-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.good.arch",
  ],
  // RM9.21 (was 87215ea2)
  [
    "c7c2d880ddb37d5bf5cb09f1c8460499fc5f202f1ec843285538db3390f9278c",
    "us-residential-advisory",
    "test/taste-corpus/r7-small-window.arch",
  ],
  // RM9.21 (was 2c77b8fe)
  [
    "4d6d3bf955e88563568347a21f29dc780acc4a2e1a33c354526208467dfdffec",
    "us-residential-advisory",
    "test/taste-corpus/r7-small-window.good.arch",
  ],
  // RM9.21 (was 411bb0a0)
  [
    "a207b15f46ffa7c02ef102630e61711557419cc875eba4fc7a08e56edcc884a5",
    "us-residential-advisory",
    "test/taste-corpus/r9-long-bedroom.arch",
  ],
  // RM9.21 (was a5e84691)
  [
    "cc5239e1958aac38ef0806e95dadd9e2c4a37a1df1ee25f523be72d59eb58e03",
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
