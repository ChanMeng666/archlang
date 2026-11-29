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
  ["ebc5789b62289202ebec226bb2b20c8e1d1baa13e4f04475228b376d3de31b0f", "generic", "examples/accessible.arch"],
  // RM9.21 (was 921bfeb2)
  ["c89974512e41f625adef56d73540230806b76cdf3bf4b7ee055a86734f440823", "generic", "examples/aquarium.arch"],
  // RM9.21 (was a27b184d)
  ["3821ff185f284a9c247ae8a23a57cb324acc769f502b5ccd5d2cf98716d29474", "generic", "examples/attached.arch"],
  // RM9.21 (was cdef3b5d)
  ["a3a5745c6b9a2bf7a74a1fdcfc5c8bdb4515f6da4353b8db78778da025ca384d", "generic", "examples/bungalow.arch"],
  // RM9.21 (was 93695190)
  ["f7603b8bf981ebf48b79cd11fcd62378fee72b5ec167d739903a1226985857bb", "generic", "examples/classroom-block.arch"],
  // RM9.21 (was 3bd8e2b6)
  ["046723616b5856d81712a300ec3ebcdd0b627f6e46baa7a7f8f44eda16554875", "generic", "examples/clinic.arch"],
  // RM9.21 (was b4f029cb)
  ["49a7481e2b142dbafd9cd616d11917ad35c7d0031517de5e25600c06b9bc6bff", "generic", "examples/corner-cafe.arch"],
  // RM9.21 (was 4608a8e2)
  ["d99948418f7e93b38edd45ad5528aaaf0661b4b12e3349413a1fd9f615772eca", "generic", "examples/courtyard-family.arch"],
  // RM9.21 (was bf7e7dcc)
  ["c3e3d1f9730013c111d9c29f308bb8f16eb9ff478fe7ff936a4c6ef7ec715c43", "generic", "examples/courtyard-house.arch"],
  // RM9.21 (was 4129a5ea)
  ["b6f8c8314bbdaed0d52606007d03b7fc93c186fc160cd2c9b2569ad608aa10ae", "generic", "examples/furnished-flat.arch"],
  // RM9.21 (was a990cccb)
  ["f0d2761bbe9176db6e8b65f90d61cbe519aefbf6e5c178e9669556f2afeceb8e", "generic", "examples/gallery-l.arch"],
  // RM9.21 (was a68e8620)
  ["34baab050964660a71b2ae2d32ef90a6b844a7035d7d610d943f3bf6d2bfe9ac", "generic", "examples/garden-house.arch"],
  // RM9.21 (was d4a2e590)
  ["27ac2c689a29ed9cd5936038ffda2c83ac790bdc9b85107667d08510bea44b8b", "generic", "examples/garden-loft.arch"],
  // RM9.21 (was c5be8c8f)
  ["6f4424897c5952d6d954c08c7e88a4eb5591e22cf8c1ed6c0b52e6b4bd7bb12d", "generic", "examples/hexagon-pavilion.arch"],
  // RM9.21 (was bf52c1d6)
  ["c3ff287c23e33f39bc24b926b3b8e24904cd447fd7133654019b30d3b9bec8cf", "generic", "examples/hillside-villa.arch"],
  // RM9.21 (was c3ef0fdc)
  ["14b8ea822c92c73899413b5c44379ae3ccf77c6c6c39b781f982efd99625c42d", "generic", "examples/imports.arch"],
  // RM9.21 (was 6773eab8)
  ["27da702d83235da469f42946790c15b0d9e99649f1974c74c5257c7438cefb99", "generic", "examples/knob-flat.arch"],
  // RM9.21 (was c523d09f)
  ["3ced2efe7f5655b6270ed145423debacf80eaeb58d590414c969f36ddac3681d", "generic", "examples/laneway-house.arch"],
  // RM9.21 (was 7f671ad4)
  ["a6d569bffe25e15b04cd13570a60c4f040470d902d7e30b0843d3642a9ccfb53", "generic", "examples/library.arch"],
  // RM9.21 (was 9c4a6d64)
  ["4c3bb6ad9566c33399798a77b70806b03326e18654ff5541fbeb21d7ea140c8c", "generic", "examples/materials.arch"],
  // RM9.21 (was 1213255e)
  ["f2868860f17f4e45696f2411bfd766c7f4c2656d0673e373e58119fb452483bd", "generic", "examples/museum-wing.arch"],
  // RM9.21 (was 58b3149e)
  ["ba29e1c3b250f038b55dae5c7f149c54bef0ab7d8e010a1252c162415955c7d4", "generic", "examples/museum-wings.arch"],
  // RM9.21 (was 74039a4c)
  ["af138f2bca5633bb7747264163c2ccf542b87ca7ed729f1f9ffb4980d28ead65", "generic", "examples/museum.arch"],
  // RM9.21 (was 40d6ca43)
  ["c582d6573927bd71f75856e0f953646c202c111d75c71d2deee9d2c67b03dbdd", "generic", "examples/one-room.arch"],
  // RM9.21 (was 8df92ca4)
  ["034dc2510d5e364612dd951215f3b79b395dec64357c93fdc821e10347b7dea2", "generic", "examples/parametric.arch"],
  // RM9.21 (was d97f27e0)
  ["4b97155506807fc1151ab9911589792ed9e8bd42af9485f2728bdb65c5150dcf", "generic", "examples/practice-office.arch"],
  // RM9.21 (was d1802018)
  ["ea0a334343529240bea1a4dd71831fae57e328c7482f4f42cd5b3f81cbcd399d", "generic", "examples/relational.arch"],
  // RM9.21 (was 71d768f5)
  ["c732e87a5ee9e40a09e39db6787adc5392eae0911b6311b3227fadc4f400a825", "generic", "examples/remodel.arch"],
  // RM9.21 (was 34a0e504)
  ["d8feaca39d7cf6a7c2ba480777cefc84e156ff5101c39b654c09f2740f92178c", "generic", "examples/sheet-notes.arch"],
  // RM9.21 (was 72e115c8)
  ["6eb6e1827d812f1fea165acbb17139f372e9f61e4c41b6f7ba4f5fa39359f4de", "generic", "examples/studio.arch"],
  // RM9.21 (was c38f8ffd)
  ["463312ffda0802e1f71bc373506979fa6c17e7e2a8dbf6d4f3219303111ee7ba", "generic", "examples/terrace-row.arch"],
  // RM9.21 (was 03ec1281)
  ["f349da61398ce622bf1754c3195f7471df59884b2b18e18a9122c7bd43137a8f", "generic", "examples/themed.arch"],
  // RM9.21 (was bdafc35d)
  ["23f59fe299ad73f65c06cd7bfedad4df91c6860bcecea00d40fcb1d1caba9bdc", "generic", "examples/tiny-house.arch"],
  // RM9.21 (was 5bf67724)
  ["ec5414f74eac5db15aa3fb4567de8b437f6afef3fd7830e8a2b4658586903f82", "generic", "examples/townhouse.arch"],
  // RM9.21 (was 57d4252e)
  ["dcf95bfb99c77c75b778cb360f458dcf1fc0a4e7aed16d82851ee09ae599e6ee", "generic", "examples/transit-hall.arch"],
  // RM9.21 (was 3ebe7fa8)
  ["d7e5112edd9e60ebe7f1e013af9942bc7a4cb1d94c86bfcd8a62fe1189f1daf5", "generic", "examples/turning-stair.arch"],
  // RM9.21 (was d3820350)
  ["281e0c42b6f8dabd3326ccd85c396ca2aef513beb202c6331c634c0e321a8e83", "generic", "examples/two-bed.arch"],
  // RM9.21 (was 0dbc6947)
  ["bdace5e50eedad927518f0f59ab0fe3c67ae235a4c730a3f7f340afca61b0c84", "generic", "examples/two-storey.arch"],
  // RM9.21 (was 31a8c7d9)
  [
    "45df08fface92cfc71fc6c035257ee18c4d4bf15a3893ef2bd6a9e91169a5aba",
    "generic",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.arch",
  ],
  // RM9.21 (was 31a8c7d9)
  [
    "45df08fface92cfc71fc6c035257ee18c4d4bf15a3893ef2bd6a9e91169a5aba",
    "generic",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.clean.arch",
  ],
  // RM9.21 (was 129ecb13)
  [
    "78e520cc52bb943953575b2bed96d1cadf28e08d3056cfe20656fa85fb03430e",
    "generic",
    "test/defect-corpus/annotation-collisions/dim-text-lies.arch",
  ],
  // RM9.21 (was cead7564)
  [
    "41f785c385d23be06a7f1cd62c75f61bd4bb933e7670b9e050de01f4b745b824",
    "generic",
    "test/defect-corpus/annotation-collisions/dim-text-lies.clean.arch",
  ],
  // RM9.21 (was 8498d3cb)
  [
    "a5007a6cb7946e735795c1bca49bc8a0e920eeb1f43c34d3967f23088fb9d5c0",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-bed.arch",
  ],
  // RM9.21 (was f402eb40)
  [
    "5cd2df310a4898c710c4b93d02034fed190e521f63556fdeaa91edca404aaf0c",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-bed.clean.arch",
  ],
  // RM9.21 (was cbdb5ff8)
  [
    "7c1dcea185abdeb72b6ab3511d564390ded357000937c4d7d5639c32f16d27e9",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-wc.arch",
  ],
  // RM9.21 (was 6f02eccd)
  [
    "77ec7ba47fe73b8e0900067ba0e401c0475d26cae087cce9a4baab0be5800375",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-wc.clean.arch",
  ],
  // RM9.21 (was a132874f)
  [
    "45e289d932f482bcf40356f79389ae063c6716439c1e46d209310857bd7bc272",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-label.arch",
  ],
  // RM9.21 (was d1e35574)
  [
    "11060b238c665a6f67ac4ed269cb14909a0914ad7085f8db24de90599c0e4b7e",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-label.clean.arch",
  ],
  // RM9.21 (was abbfe6f6)
  [
    "19b4a066a7dad88675c8deeeb880c4587544c2f9466365e2982b8c52a73cda08",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-piece.arch",
  ],
  // RM9.21 (was bd3de665)
  [
    "4959391e661e509a85401b05390ebaed660c807aad52e835ad50cdf5ae4688cf",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-piece.clean.arch",
  ],
  // RM9.21 (was 63049502)
  [
    "02b84d61e4b23861d73c7a4ed9fbc90d0f13dfa5783a5a7cc9b2bd79e7c41e77",
    "generic",
    "test/defect-corpus/annotation-collisions/title-overflow.arch",
  ],
  // RM9.21 (was e65aa1cb)
  [
    "c1aba37be399870e930f5ea7817f20a4e49fd19e8836f87579b3db93e9b918ea",
    "generic",
    "test/defect-corpus/annotation-collisions/title-overflow.clean.arch",
  ],
  // RM9.21 (was 675f6103)
  [
    "71f04f0bac8d7f13b54562ebcc68dd08057f9e52b0fa78976be1986d8b46cc48",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.arch",
  ],
  // RM9.21 (was 199cc1e6)
  [
    "cd18087985e978e583c34f2628cd6025dd1988a9954b817997220bf9ae3f9b6d",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.clean.arch",
  ],
  // RM9.21 (was 3088a43e)
  [
    "f52b95f1ee4c6f1e8a2b3ae3d13459d19c87bb729e3cdd470585a572eeb9cbb4",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.arch",
  ],
  // RM9.21 (was 2c4668e9)
  [
    "5083b8bff67ab114582628744415f1ea2ad731111c125db01fa84bfa57b8553d",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.clean.arch",
  ],
  // RM9.21 (was 9f9328c9)
  [
    "6780c36ae35655a6ab6b35b2a89bcd97d2d73b9d9e683a30fb24fa436bf44c6f",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.arch",
  ],
  // RM9.21 (was 510dc4e5)
  [
    "53b1f9c79c059b80a11c59d37a94b1eee4309bec6452f6acd4468b4a50ca2395",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.clean.arch",
  ],
  // RM9.21 (was 7b383a2d)
  [
    "8c2e4b40e9d7f3420dd55e718198edd4ba1e712b10d654f060152a6bdf7d2fac",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.arch",
  ],
  // RM9.21 (was 9c61d555)
  [
    "6acb260724f1f1b962deca580b8cf4edbed96659844dc0ba82bfa02a7e39d7ed",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.clean.arch",
  ],
  // RM9.21 (was 6182139f)
  [
    "e91517be1bb180b6130b11c85024024cd80b2eebb0cbb12932ea6f5d9cb8c371",
    "generic",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.arch",
  ],
  // RM9.21 (was 119fbfb3)
  [
    "905bef5e2b30a1bd41b5fcd8c325241caa49bcd2a80d15d2d1109e405c5794c1",
    "generic",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.clean.arch",
  ],
  // RM9.21 (was 4e563646)
  [
    "c2946b15ecca5721d1f05d4720c688672a4649a5f112a01efe273af937337e7f",
    "generic",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.arch",
  ],
  // RM9.21 (was eb973b3b)
  [
    "2a9d37923d6445b65343d3a596bf6efb21f3b92faf106e43f8a6848eae115313",
    "generic",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.clean.arch",
  ],
  // RM9.21 (was f9c8580f)
  [
    "3166bdd69af42a5daf3cc45ea5c573f940d2c259b9a01fa60583b5f9f4f34344",
    "generic",
    "test/defect-corpus/circulation-privacy/door-onto-roof.arch",
  ],
  // RM9.21 (was a11eac23)
  [
    "173e89b7a309a26d6765335ffef5c8a9735639c2292b71c9b5b89e8eb74aa85b",
    "generic",
    "test/defect-corpus/circulation-privacy/door-onto-roof.clean.arch",
  ],
  // RM9.21 (was 28ef546f)
  [
    "fbb88a179de8802b447167434bdb1d31e3715111d950d56293b17b3feb217663",
    "generic",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.arch",
  ],
  // RM9.21 (was ff39ba86)
  [
    "848fe53e48b3e6c64f8e6467d71fb5e1dc596510b2fe2c5b93105a1e06567f0a",
    "generic",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.clean.arch",
  ],
  // RM9.21 (was 25002080)
  [
    "efb16c8fda347aee7a8e03547b713054878977bcce7a282927eb6c36fa0e2460",
    "generic",
    "test/defect-corpus/circulation-privacy/fire-door-inward.arch",
  ],
  // RM9.21 (was 25002080)
  [
    "efb16c8fda347aee7a8e03547b713054878977bcce7a282927eb6c36fa0e2460",
    "generic",
    "test/defect-corpus/circulation-privacy/fire-door-inward.clean.arch",
  ],
  // RM9.21 (was 04fbafd9)
  [
    "080bbbbfb2a26cb7622ea0e46d3371225b4d435312e42140c4be1c6e52965fb5",
    "generic",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.arch",
  ],
  // RM9.21 (was 624a1477)
  [
    "88edf1c8453611f6327284d9be7f88a526d2173db9e70a7dce052043c08b10d2",
    "generic",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.clean.arch",
  ],
  // RM9.21 (was 9a8916bb)
  [
    "3a2d4ad2c8a07d4c6f2ca86a65490e5cf0706da4df5ef3c8f2c6da497ec998e0",
    "generic",
    "test/defect-corpus/circulation-privacy/two-bed-chain.arch",
  ],
  // RM9.21 (was 866bad3a)
  [
    "702db75d278aafff898d3d48fe5000a9808770ab720ad2eb64b1fd847de58556",
    "generic",
    "test/defect-corpus/circulation-privacy/two-bed-chain.clean.arch",
  ],
  // RM9.21 (was 3d411e2e)
  [
    "751238efcd45347098baba020f6048e4a68a28d227cdb66123d91c24d4983eb4",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-dining.arch",
  ],
  // RM9.21 (was 981e0590)
  [
    "b93903b886eb816152b98ede78086b0441afd0b18909d5860e77df776595959f",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-dining.clean.arch",
  ],
  // RM9.21 (was fd6ef320)
  [
    "1e4f18022cb7e32c509e61aa58a30b7e2dd80e075c5eb9935165a550dcc35fa8",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-servery.arch",
  ],
  // RM9.21 (was 68473bc2)
  [
    "1d800817be8e2f77197010be18f70cc01f177010cebc0ab4779523f57cbd7155",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-servery.clean.arch",
  ],
  // RM9.21 (was 981be657)
  [
    "babfc1ea53c49a360046099d4a57fb4cf235fe9f97d51224efb387808b9c1362",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.arch",
  ],
  // RM9.21 (was f4ac6063)
  [
    "84a4b113342b038006f7e9cdde677561ba3d5d27cb3118873ec14ef6cc7feef5",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.clean.arch",
  ],
  // RM9.21 (was 71213904)
  [
    "642926055c10167b979a59081d970995ec07b8942294e7c492060462e681aa1b",
    "generic",
    "test/defect-corpus/clearances/accessible-wc-pan-far.arch",
  ],
  // RM9.21 (was 7d7b5e73)
  [
    "88cef00a26cbccd81d8dc95785b917bb20673ef385372caada71a3bac203989c",
    "generic",
    "test/defect-corpus/clearances/accessible-wc-pan-far.clean.arch",
  ],
  // RM9.21 (was 66100a9d)
  [
    "84d057334ff625b5cf19cbe2c66ee49ec8b75db9538f6a8a7c62be96bfe2836e",
    "generic",
    "test/defect-corpus/clearances/bed-before-door-face.arch",
  ],
  // RM9.21 (was 713b26c8)
  [
    "98fa570f93579ab186e6c3873fdfe2f691d94cdcaa14bc54c3b5450da2ffcfb0",
    "generic",
    "test/defect-corpus/clearances/bed-before-door-face.clean.arch",
  ],
  // RM9.21 (was 4b2cf511)
  [
    "dfb75874ca9674f10f87b518cabea61e857fb4b8fee53c4e9b4cf7dab3414075",
    "generic",
    "test/defect-corpus/clearances/bed-blocks-alcove.arch",
  ],
  // RM9.21 (was d5b29a21)
  [
    "2bbb35e36e99ab4d98bb1dc7ea15e758b43049fb837a413238207574cadd52b9",
    "generic",
    "test/defect-corpus/clearances/bed-blocks-alcove.clean.arch",
  ],
  // RM9.21 (was 00775ce7)
  [
    "fe3cf006ba2eec3cf2fee25eb41bb5bd13d260f6d4d6682d21c9b737c9a87692",
    "generic",
    "test/defect-corpus/clearances/bed-undersized.arch",
  ],
  // RM9.21 (was f3a2277d)
  [
    "7a43fe32034dec7484ddd2dd7237891311257afe9be5c947d81e928099c7847d",
    "generic",
    "test/defect-corpus/clearances/bed-undersized.clean.arch",
  ],
  // RM9.21 (was 0ccde192)
  [
    "2f666f21ca2e7110790d885a46faaddab5d12a0809e41bb549e7e6d3727e40cf",
    "generic",
    "test/defect-corpus/clearances/bench-across-opening.arch",
  ],
  // RM9.21 (was e45581ab)
  [
    "4d7fd0089d24327497aa8ae3ec5691eadc1bb23e0975ad28f8c6e3472ff06b58",
    "generic",
    "test/defect-corpus/clearances/bench-across-opening.clean.arch",
  ],
  // RM9.21 (was e45581ab)
  [
    "4d7fd0089d24327497aa8ae3ec5691eadc1bb23e0975ad28f8c6e3472ff06b58",
    "generic",
    "test/defect-corpus/clearances/bench-diagonal-pinch.arch",
  ],
  // RM9.21 (was e45581ab)
  [
    "4d7fd0089d24327497aa8ae3ec5691eadc1bb23e0975ad28f8c6e3472ff06b58",
    "generic",
    "test/defect-corpus/clearances/bench-diagonal-pinch.clean.arch",
  ],
  // RM9.21 (was cc9ffc83)
  [
    "bac5c036cce9032210d67249b4743af1ad7c0db5ed5cac5e5bf3ee7af6b934fe",
    "generic",
    "test/defect-corpus/clearances/desk-in-opening.arch",
  ],
  // RM9.21 (was 54d7eff4)
  [
    "ccd46a824db3312b43dbdec309d7477e0772196b126ed526b3824cf3e2160878",
    "generic",
    "test/defect-corpus/clearances/desk-in-opening.clean.arch",
  ],
  // RM9.21 (was 2321f8d4)
  [
    "1fceb3019eaa30cc06ae1743fea7f3377fdb8459cf3e135667d01753dbf0ebad",
    "generic",
    "test/defect-corpus/clearances/exit-approach-blocked.arch",
  ],
  // RM9.21 (was 73c34892)
  [
    "ef44d7692ee2e2f776344addb9ce0097c1b0fefd9ab1dd823ca7e18fc24bc85b",
    "generic",
    "test/defect-corpus/clearances/exit-approach-blocked.clean.arch",
  ],
  // RM9.21 (was 2600a7cb)
  [
    "81ae41efc35368b92d38bd1288a0a397d02a6d8dd993105fcb01b69f6c7b1c15",
    "generic",
    "test/defect-corpus/clearances/fridge-in-swing.arch",
  ],
  // RM9.21 (was 483e1d58)
  [
    "f38d66420552cd0e1237ffbc3079b4db96e7be020ad5068d058d810b4364fa7b",
    "generic",
    "test/defect-corpus/clearances/fridge-in-swing.clean.arch",
  ],
  // RM9.21 (was ad1ca623)
  [
    "a978be9157edf0c35c7028608a430c41109bfbd9fc9ec3c2960494953ef5f373",
    "generic",
    "test/defect-corpus/clearances/fridge-over-window-end.arch",
  ],
  // RM9.21 (was 32de0de5)
  [
    "8e5ba4f44e683b9642ad9158da1aa40dc4a5bd87607b3b06823a0214b63a7242",
    "generic",
    "test/defect-corpus/clearances/fridge-over-window-end.clean.arch",
  ],
  // RM9.21 (was 0fbc4ff1)
  [
    "ff43f80cf67ea9f9840fe658cd3ae3edf40a1792fe071d86b428991196b9426d",
    "generic",
    "test/defect-corpus/clearances/fridge-over-window.arch",
  ],
  // RM9.21 (was ce9d8899)
  [
    "24f2fe09ede77693edd1ee498b06aa3ab8c2dc010f7fe3fd8454cfab19f86471",
    "generic",
    "test/defect-corpus/clearances/fridge-over-window.clean.arch",
  ],
  // RM9.21 (was 88d8d146)
  [
    "bc4108b449a4866601ee2b7bce91fe9e2a99e9e9907b6631762cf9d1a0240c5b",
    "generic",
    "test/defect-corpus/clearances/garage-door-undersized.arch",
  ],
  // RM9.21 (was b40d734b)
  [
    "dbc91cc849c887e3bbf6db7eea1e28e6cfdbc9ac056bb4fc1b804c877a61ae01",
    "generic",
    "test/defect-corpus/clearances/garage-door-undersized.clean.arch",
  ],
  // RM9.21 (was 877eed34)
  [
    "86fa7585ada6b3a38f5e2063b4722f734e32480259bf6dd7f5de4aeacfd50135",
    "generic",
    "test/defect-corpus/clearances/garage-too-shallow.arch",
  ],
  // RM9.21 (was b40d734b)
  [
    "dbc91cc849c887e3bbf6db7eea1e28e6cfdbc9ac056bb4fc1b804c877a61ae01",
    "generic",
    "test/defect-corpus/clearances/garage-too-shallow.clean.arch",
  ],
  // RM9.21 (was 6570f670)
  [
    "91aecdbe909aa1092edaddb3f6d85935be3d8a5738620b4e08f5cba67e206909",
    "generic",
    "test/defect-corpus/clearances/hob-against-fridge.arch",
  ],
  // RM9.21 (was 9b73842f)
  [
    "a6f89ab517e8cdb97599cedc9b7d8041530e7d1794a08c2b40c2ba53cef7d48b",
    "generic",
    "test/defect-corpus/clearances/hob-against-fridge.clean.arch",
  ],
  // RM9.21 (was beedc9e0)
  [
    "3d560446f3fcb56d341eb25554d71da47b3828ef63522b8d2c17ab4ac29a794b",
    "generic",
    "test/defect-corpus/clearances/hob-under-window.arch",
  ],
  // RM9.21 (was 147ee092)
  [
    "99b05ca1849130eb25dacf9e45fdb6aa40b60025b3e0c795e31d2d1f03da7fdf",
    "generic",
    "test/defect-corpus/clearances/hob-under-window.clean.arch",
  ],
  // RM9.21 (was 6273d33e)
  [
    "c0d21068a970f39cd3cd4850a4c23e9da9832daac073a91aba1243f9368860e3",
    "generic",
    "test/defect-corpus/clearances/leaf-across-doorway.arch",
  ],
  // RM9.21 (was 965a0031)
  [
    "be334def28a5191c16a7625d924d4a8d7e7ec19d5d9e5dcb4ba763d63034a029",
    "generic",
    "test/defect-corpus/clearances/leaf-across-doorway.clean.arch",
  ],
  // RM9.21 (was 287f71ec)
  [
    "50432a6c3272ad395f7cf3c1923daebec2800f077b9c06038ccf413944adeeda",
    "generic",
    "test/defect-corpus/clearances/masked-route-balcony-door.arch",
  ],
  // RM9.21 (was 6352105a)
  [
    "09296a4c7e4c23e60d91b192d9d8a97323c807ab88db3c9b57568fb466dd72f8",
    "generic",
    "test/defect-corpus/clearances/masked-route-balcony-door.clean.arch",
  ],
  // RM9.21 (was 7569383b)
  [
    "64d461e1390203520601cab375e8ee9ccce205e182242b11eaccb0535f244858",
    "generic",
    "test/defect-corpus/clearances/masked-route-patio-door.arch",
  ],
  // RM9.21 (was 385c8c98)
  [
    "6891fdc72921a478f5ed9d3d532994abf06924f24d168c81c9c9d7df277cc56e",
    "generic",
    "test/defect-corpus/clearances/masked-route-patio-door.clean.arch",
  ],
  // RM9.21 (was 264f2db3)
  [
    "becf272de6e5067f5e4f333c92b69b266785ed18a915de3462a7e0634277be51",
    "generic",
    "test/defect-corpus/clearances/seat-faces-wall.arch",
  ],
  // RM9.21 (was 846e3836)
  [
    "c625ffb93ae76d09eec5ba7ff4e8cfc62dc15d340fbdf3643fc4816a773c3e15",
    "generic",
    "test/defect-corpus/clearances/seat-faces-wall.clean.arch",
  ],
  // RM9.21 (was a6de25b3)
  [
    "c06b6833a07a9cdc04a6b697f9e44ddc526ee873a11958434d9070ca520aa356",
    "generic",
    "test/defect-corpus/clearances/seat-facing-away.arch",
  ],
  // RM9.21 (was f34aacb7)
  [
    "383987db3d46e585ee9c49c0885762cd61843b08ff1733a94ff35cad1c753581",
    "generic",
    "test/defect-corpus/clearances/seat-facing-away.clean.arch",
  ],
  // RM9.21 (was 9acb1892)
  [
    "97ac0b1b160223ad667a98981fd9c2db661cd5efae36a3dd01d19de4d1e87f27",
    "generic",
    "test/defect-corpus/clearances/single-leaf-2400.arch",
  ],
  // RM9.21 (was b40d734b)
  [
    "dbc91cc849c887e3bbf6db7eea1e28e6cfdbc9ac056bb4fc1b804c877a61ae01",
    "generic",
    "test/defect-corpus/clearances/single-leaf-2400.clean.arch",
  ],
  // RM9.21 (was f164d438)
  [
    "a07c34638bb109aaf33433286e2630e07a343e02f0296f082ffc0b92206dd177",
    "generic",
    "test/defect-corpus/clearances/sofa-l-transposed.arch",
  ],
  // RM9.21 (was 6e17a0d3)
  [
    "c7da36c8c6191fa7199928361599b1ed4e6e722ca2e57a777d288492f921bf68",
    "generic",
    "test/defect-corpus/clearances/sofa-l-transposed.clean.arch",
  ],
  // RM9.21 (was fa272c30)
  [
    "0ae049a98f7259bf46f189dcfa8c319d90d7e17a27b51448c342b6e36c615b25",
    "generic",
    "test/defect-corpus/clearances/sofa-transposed.arch",
  ],
  // RM9.21 (was fa272c30)
  [
    "0ae049a98f7259bf46f189dcfa8c319d90d7e17a27b51448c342b6e36c615b25",
    "generic",
    "test/defect-corpus/clearances/sofa-transposed.clean.arch",
  ],
  // RM9.21 (was 17f65dcb)
  [
    "9f65ce8de28fa2c95703bec1504a6abac4f1e9513d3deceac78bf5bed7c3d4c3",
    "generic",
    "test/defect-corpus/clearances/wardrobe-faces-bed.arch",
  ],
  // RM9.21 (was 17f65dcb)
  [
    "9f65ce8de28fa2c95703bec1504a6abac4f1e9513d3deceac78bf5bed7c3d4c3",
    "generic",
    "test/defect-corpus/clearances/wardrobe-faces-bed.clean.arch",
  ],
  // RM9.21 (was a18a6d60)
  [
    "f4320b057234aaedb6801327c7d0c6ea39bb3d3ef55f5ff63ace754507627172",
    "generic",
    "test/defect-corpus/clearances/wardrobe-front-550.arch",
  ],
  // RM9.21 (was a18a6d60)
  [
    "f4320b057234aaedb6801327c7d0c6ea39bb3d3ef55f5ff63ace754507627172",
    "generic",
    "test/defect-corpus/clearances/wardrobe-front-550.clean.arch",
  ],
  // RM9.21 (was cb3c8c95)
  [
    "a2b581c068a710e106e38d4385833ecf64b1e6c56b5fe6fd320af3280616f4b0",
    "generic",
    "test/defect-corpus/clearances/wc-centre-to-basin.arch",
  ],
  // RM9.21 (was cb22bbc9)
  [
    "abe202b5dfdaa445476ad0780ea91fbd5f1b04cfbf0dff4d33dccf5c0a26b293",
    "generic",
    "test/defect-corpus/clearances/wc-centre-to-basin.clean.arch",
  ],
  // RM9.21 (was 8210e5ba)
  [
    "748569d80fc09147a0f7f4f90f9684b8e314e5bdcf2c6486526e51ad9bd18403",
    "generic",
    "test/defect-corpus/clearances/wc-side-clearance.arch",
  ],
  // RM9.21 (was cf89ed83)
  [
    "c14f7009341f7f93b9bea1410c2c523c3c6431e19b77bf1aa575af5340df0e1b",
    "generic",
    "test/defect-corpus/clearances/wc-side-clearance.clean.arch",
  ],
  // RM9.21 (was 213cca27)
  [
    "1f6d4e4fc5f063946940f8cfb6e7c7ec684af21fc37d1acc5b10421f54918122",
    "generic",
    "test/defect-corpus/daylight/accessible-living-no-window.arch",
  ],
  // RM9.21 (was 7e9086c0)
  [
    "3791e96cd4af3f3f1328e972b7097d9aa97749d6e5c55e01056eda537db68b47",
    "generic",
    "test/defect-corpus/daylight/accessible-living-no-window.clean.arch",
  ],
  // RM9.21 (was 7466f4ed)
  [
    "4780d07db89e53bcf7086ff76d15ab9735ae4245283cdc76bc3c51b0e989b64f",
    "generic",
    "test/defect-corpus/daylight/bedroom-no-window.arch",
  ],
  // RM9.21 (was 8cf3b6a3)
  [
    "8e2fa4745f59e9d7879010dd836641e55a71a1627404ce55d73a3f8043adcae4",
    "generic",
    "test/defect-corpus/daylight/bedroom-no-window.clean.arch",
  ],
  // RM9.21 (was 3ee65565)
  [
    "bb387f0fa901de9d832c01a8ba72e8fadc80aa17ad508b79e5ebe27e42cf34a5",
    "generic",
    "test/defect-corpus/daylight/living-bay-no-window.arch",
  ],
  // RM9.21 (was 9ba5c321)
  [
    "dce22884443ddba829e807dbfd3c2662319ce657a4af15ac48b8ac76a81e63b3",
    "generic",
    "test/defect-corpus/daylight/living-bay-no-window.clean.arch",
  ],
  // RM9.21 (was 127537d7)
  [
    "e646b47c91bf4fac3d7ad4a07b3c162455b30a438214b44f524005a18782ed32",
    "generic",
    "test/defect-corpus/daylight/living-label-no-window.arch",
  ],
  // RM9.21 (was 57eb76f5)
  [
    "2753471d126d77eb7d05a5e9d66744558f538c6a6621d5fb0e77f29ecc8c72f8",
    "generic",
    "test/defect-corpus/daylight/living-label-no-window.clean.arch",
  ],
  // RM9.21 (was ef64f589)
  [
    "e3403de396188d10a52a69837f1c1262d6c4532b31205099da2ef54143692574",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.arch",
  ],
  // RM9.21 (was f9ca45b5)
  [
    "8a3d6d29ad0e7b216601e97e4796ba041cbd62ee0d367b2668647d7303700dc4",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.clean.arch",
  ],
  // RM9.21 (was 34c69121)
  [
    "2c18cec3b2c1f96886ea05d0037c34c03b756764e1b01e4058a34efa6171ff89",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.arch",
  ],
  // RM9.21 (was f263927e)
  [
    "0f77e916e4aaf03d073fcdd89a56c03607c93d1b5653a0e3aa3f09416b582976",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.clean.arch",
  ],
  // RM9.21 (was 1824bc28)
  [
    "19f007cab9f7c6bf8db6c9450d0641093f51e0a08a6c65cef335892adbd1b4ec",
    "generic",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.arch",
  ],
  // RM9.21 (was 5b46fb2b)
  [
    "cbacbfd134a87136f78213bba606ad49746d2dc4e7c71d4f4c73186e92dfbd5a",
    "generic",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.clean.arch",
  ],
  // RM9.21 (was 8f324d31)
  [
    "ffc35db3459b222f5aa26d317bea44a1006cf43c5d25b208e8552ffa55360b1c",
    "generic",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.arch",
  ],
  // RM9.21 (was 34e8a8b8)
  [
    "5c83c945e05fa1faa052b5a737e6f7f350aa85f916d9ae272e985723e442981c",
    "generic",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.clean.arch",
  ],
  // RM9.21 (was 59fbff05)
  [
    "0f3c522661c0a9b2861eed3f1b7e25f0f3e1b6b620e61f28729d48fb43cbff5c",
    "generic",
    "test/defect-corpus/missing-defining-contents/dining-no-table.arch",
  ],
  // RM9.21 (was 6a8ff9a8)
  [
    "354b95c894a3dc1ab9836f1a2a948abaeddf26f2dded6e50c50d87993eaee4c6",
    "generic",
    "test/defect-corpus/missing-defining-contents/dining-no-table.clean.arch",
  ],
  // RM9.21 (was 734acc7b)
  [
    "e02bf13d90f6a7d21a879e9f262b3172cfbc619aa8164455be7590b81e58b294",
    "generic",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.arch",
  ],
  // RM9.21 (was 338dbfee)
  [
    "3bf10ba9859cbbf97804a9e9650050047ffe931bef92eefa740ee3d3583eeb42",
    "generic",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.clean.arch",
  ],
  // RM9.21 (was bdafc60c)
  [
    "022fb1d21d103c72e42bfee95240adf0175e572474ca8004d977b155bba10dc5",
    "generic",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.arch",
  ],
  // RM9.21 (was bf1993e2)
  [
    "835434f47f4f946276ceae2dafc4e41958c7adcda60fa7f48ba57169a28f9c18",
    "generic",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.clean.arch",
  ],
  // RM9.21 (was 1b393dac)
  [
    "8ea50185427ea07549c889827a4fbaa99beeaf7f54e111573073b95dd45ae72b",
    "generic",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.arch",
  ],
  // RM9.21 (was c5b86d0f)
  [
    "94f9ce844dc10915d0011fa96ea1b4fbb4bc458a94e659838dfdb2917336a0ec",
    "generic",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.clean.arch",
  ],
  // RM9.21 (was a5e12fa1)
  [
    "09429bafe864a60749ebccc091309c517f6062bcc5456cb6d24c06de56e3fc60",
    "generic",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.arch",
  ],
  // RM9.21 (was e14edb23)
  [
    "d8fde50c549648bb54cd960f1230b3b99910ab075ba46b6371cd685366bc7c52",
    "generic",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.clean.arch",
  ],
  // RM9.21 (was 31a8c7d9)
  [
    "45df08fface92cfc71fc6c035257ee18c4d4bf15a3893ef2bd6a9e91169a5aba",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.arch",
  ],
  // RM9.21 (was 85a668a3)
  [
    "a40dc5f47f54f4df8d05ebc03e4cefe1b974ce820ad7dc62a204e87084076a86",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.clean.arch",
  ],
  // RM9.21 (was 42676cc5)
  [
    "c28667b231be5e199beaad6ff3cbbd17355a0420f0305f90dc6b7d1a5719c65d",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.arch",
  ],
  // RM9.21 (was c468863a)
  [
    "88fbb36dbae38969bcaf72caaf4d3b1eda1eaff62ac5efa142533e9a0202ccae",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.clean.arch",
  ],
  // RM9.21 (was 9deb641d)
  [
    "cd2bd494b43842a67e2cb6f797027bd4ba310561834a6b0000d853033236f72d",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.arch",
  ],
  // RM9.21 (was b77b5045)
  [
    "0da57807a3716f5220408b3b0fa86bea43fc5208c48d7365eadec4a86401c738",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.clean.arch",
  ],
  // RM9.21 (was 39b7e463)
  [
    "375607abea06178da54b196013ee83812836f3103aaccd9c182cd0471f085f98",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.arch",
  ],
  // RM9.21 (was 78803846)
  [
    "720c38a5bdbef9033f1a2598a15454d0dde4f2e43f1f417b180034d6ebe59967",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.clean.arch",
  ],
  // RM9.21 (was 6fbdcef6)
  [
    "ea383567edeae5d8c1177338531c5a9290ebe910a1ea8f3487fb245f1b11dd6b",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.arch",
  ],
  // RM9.21 (was d596aa76)
  [
    "c32a3e363c48a07cf8ba25045719f72e6f600a5bb7f756902591cae166cbc48b",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.clean.arch",
  ],
  // RM9.21 (was cfa3ced0)
  [
    "7a316c6bbebd69572d33adb7e6a947e61ca91f753793624c6ae72b77f231a672",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.arch",
  ],
  // RM9.21 (was 3f09b784)
  [
    "f9d76294a43dfe4bc13693973ceadfc3f1f271d378d10a667ab88864fccb9511",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.clean.arch",
  ],
  // RM9.21 (was 344d20b5)
  [
    "f20e7c2433a562485c7ab1408df6385db2489cd03d5ea099c71bf1adf73eda79",
    "generic",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.arch",
  ],
  // RM9.21 (was 2c8dbc7b)
  [
    "027dff840ea31bb337998437b333073c2a56dfc527d0b0a5106bd5d92419051d",
    "generic",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.clean.arch",
  ],
  // RM9.21 (was 43821453)
  [
    "78e3a1f38edb32916b0d20fb4c7b6f95188165c8f54a67ab12d7963705cff051",
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.arch",
  ],
  // RM9.21 (was 66b64b5e)
  [
    "80073b6047672bc55701911170bd82603005634d0d1ebc784f91b0d4fc8b3bd9",
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.clean.arch",
  ],
  // RM9.21 (was b9bbca24)
  [
    "4642f3303bd6c2052419eae45154461db02b9ef8e117be962a6c43cba32b6167",
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.arch",
  ],
  // RM9.21 (was b5e8855c)
  [
    "833e8775cb063fd6314b85b7bfa305c4e48dec4288a294610fe8b87d6c71a6b1",
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.clean.arch",
  ],
  // RM9.21 (was d47b8034)
  [
    "003433046a9ba9b36a7654e2b5ca2a3c7e128871f7452dfbefbd31c2b62f5a99",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.arch",
  ],
  // RM9.21 (was e7e5e98f)
  [
    "0f3e2ef8c6afac961791aff1c97260b386a39935eec935ec14aa8c1b34c56c28",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.clean.arch",
  ],
  // RM9.21 (was 368d0ef8)
  [
    "42f557e52d1270dd4eeac4591951abf3c9c3be73e7f829b808e3222775cb38ec",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.arch",
  ],
  // RM9.21 (was 6280dcf4)
  [
    "b34c3f0ffaed5a0048e83b726a918b067e7e27ab90b29046db1406895ba9bfe2",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was 58c07ae2)
  [
    "5adb13db13b48293a647b4838d0f34dfc841a98b29b48316a7029fe701afe01b",
    "generic",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.arch",
  ],
  // RM9.21 (was 920ea0f6)
  [
    "0ccee541c7d2da9c67dbb4781a86136698888aca02dc5ab55cdc0a781fd54abb",
    "generic",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was aa32368c)
  [
    "b4661468d07e8caa7651f4b248b22c9be80d0290c52bc7bbcc00fd7353f2acbf",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.arch",
  ],
  // RM9.21 (was 84df7a61)
  [
    "c9583b5032bccc6be64d01e428d8c583857d2d28303b8f6dfe57f6a62e728394",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.clean.arch",
  ],
  // RM9.21 (was 047cab51)
  [
    "3a511b99f92105ee6e0c5d7b75ca0613894d3867447465193e54b1443ac70ea2",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.arch",
  ],
  // RM9.21 (was 2ace1265)
  [
    "6804b9dedc4db7632b5d690f083f981c0d2c09f5549728281f41f3c034617528",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.clean.arch",
  ],
  // RM9.21 (was 4bd59a97)
  [
    "c1598084eb6a38e82ac96b956be17ae354de998d0d44e9d5ae2df300ca733dc5",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.arch",
  ],
  // RM9.21 (was e42815f8)
  [
    "92eb74b48ed1483b2aba5312d8b87af6dfdafa6dd0dc6b7bc266929bd2e445ae",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.clean.arch",
  ],
  // RM9.21 (was 0de991b3)
  [
    "b177365c81863be93c101fd314d2889426e873bc75d731aded00d303c77dc203",
    "generic",
    "test/defect-corpus/space-not-enclosed/bath-open-side.arch",
  ],
  // RM9.21 (was b65011c1)
  [
    "f127bfba432121dfa875b78ba14b055e712878781e59a5b7d1da96fef11536a0",
    "generic",
    "test/defect-corpus/space-not-enclosed/bath-open-side.clean.arch",
  ],
  // RM9.21 (was e0a33359)
  [
    "cf56e2bbbbb01cb84e716727a225da965365d7f8735b5cf90b378d9d42d2c2eb",
    "generic",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.arch",
  ],
  // RM9.21 (was e1fab8c1)
  [
    "7e45a65b4a5c17b01fe11e970ab43e1133e81a8d6eec6f0413d3c67430829d34",
    "generic",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.clean.arch",
  ],
  // RM9.21 (was 1b49a8ad)
  [
    "9aa50826958e03b297f3787c67b15f657b3199e20d8a54b01e89953c2ebe0e49",
    "generic",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.arch",
  ],
  // RM9.21 (was 5599fbc8)
  [
    "0bec3dd6d5378634e6a50a5ecc2dfe0b36182629e6ab5aa5b6d7dd047d1db44c",
    "generic",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.clean.arch",
  ],
  // RM9.21 (was 54d3a530)
  [
    "f54b82493cae0ed9123484a3084f9e9dd4a8b092495d0ab50cdc5e53d1327630",
    "generic",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.arch",
  ],
  // RM9.21 (was 6446574a)
  [
    "84ceda39afa7bc1c43a5a9d89ca4a0e9b6c14ad441e3a00218eddd587c964330",
    "generic",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.clean.arch",
  ],
  // RM9.21 (was 9fba4e08)
  [
    "7e7957950a47d3c8132b0563abfcffe08215fda8f037b033e3ca46eb72a025ae",
    "generic",
    "test/defect-corpus/space-not-enclosed/room-past-shell.arch",
  ],
  // RM9.21 (was 5599fbc8)
  [
    "0bec3dd6d5378634e6a50a5ecc2dfe0b36182629e6ab5aa5b6d7dd047d1db44c",
    "generic",
    "test/defect-corpus/space-not-enclosed/room-past-shell.clean.arch",
  ],
  // RM9.21 (was 73b0548f)
  [
    "1d3a7527e2b4fb8b7c5d6cdcf4a9ad3134e485860f6681357a4ab7d2def1cda4",
    "generic",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.arch",
  ],
  // RM9.21 (was 9db07da3)
  [
    "49a09622e594838a07bd2ad77c8214ce23578dbe1f66f75be13e767c8492ec80",
    "generic",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.clean.arch",
  ],
  // RM9.21 (was 9cd1a55c)
  [
    "d38bc2dd511c884c8c31c85b74321beb59c9ab4f0a4d94d7b5cddeb425ff58f3",
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.arch",
  ],
  // RM9.21 (was 75122d90)
  [
    "261b6526a6ebfd3718ed38ef8e4d8896b97b1a194a8548ba357ffaa8926b18bb",
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.clean.arch",
  ],
  // RM9.21 (was ffb6de62)
  [
    "48a425819f51cea5c711c7b5376d11348b905097f98d3ad794b1a40cf725ac84",
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short.arch",
  ],
  // RM9.21 (was 5599fbc8)
  [
    "0bec3dd6d5378634e6a50a5ecc2dfe0b36182629e6ab5aa5b6d7dd047d1db44c",
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short.clean.arch",
  ],
  // RM9.21 (was cde57022)
  [
    "0fa3fc38b1820260295930a9765c11281a188c8b6fb33a019e2a040d04ab9799",
    "generic",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.arch",
  ],
  // RM9.21 (was 0aa06415)
  [
    "cfcb0be5e6db17cd9b8fd2142aa000c10b30e8229d2c155419951abe8d9b9a18",
    "generic",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.clean.arch",
  ],
  // RM9.21 (was fb9d9fd7)
  [
    "8963150410c850919a2a54ff1f36baa9b457027beb61c49a0b9adc50a0956c87",
    "generic",
    "test/defect-corpus/stair-safety/door-onto-flank.arch",
  ],
  // RM9.21 (was 0829dfe6)
  [
    "e3f1729943c8c3285901fb4d36931761cd07cc98686d440509e298dde412440f",
    "generic",
    "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  ],
  // RM9.21 (was d6e32d3a)
  [
    "55b37ecc409bce6be65ecf553093fa494226baefbe0ae6c66f9c416f18f01ede",
    "generic",
    "test/defect-corpus/stair-safety/foot-against-partition.arch",
  ],
  // RM9.21 (was 1d723607)
  [
    "43ca4225be04d5ecb1fb7e8724d0f5d60c056e06e622fb1f0547f5afc929f9e3",
    "generic",
    "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  ],
  // RM9.21 (was 5c53f1b2)
  [
    "807d94f423f6f55980c8524962fb34348674c4c55cc0c05a0619cae5fdd1a25b",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  ],
  // RM9.21 (was 953654d3)
  [
    "a2029cd15f1b04c43b41b31a732414ebafc3f0a34435a47c4358efefa2e6fe16",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-flight.clean.arch",
  ],
  // RM9.21 (was 976fa98b)
  [
    "17bcb59d68578ebe20f65a39f5372adc3edd0bb496ba6f1ba144c690a405fabe",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-landing.arch",
  ],
  // RM9.21 (was b40d734b)
  [
    "dbc91cc849c887e3bbf6db7eea1e28e6cfdbc9ac056bb4fc1b804c877a61ae01",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-landing.clean.arch",
  ],
  // RM9.21 (was 3293bac9)
  [
    "92c0b5e6fa0e7e4e77e1aa702ae7b294ababd14d0fa8542b399c5e3777306ca1",
    "generic",
    "test/defect-corpus/stair-safety/head-against-wall.arch",
  ],
  // RM9.21 (was faa418f7)
  [
    "9c663d4ba7b4cf31862e888cb51649dbcd65746eaf7fa56acfaa7c413a11cfcc",
    "generic",
    "test/defect-corpus/stair-safety/head-against-wall.clean.arch",
  ],
  // RM9.21 (was af2717f3)
  [
    "ea863d45d5fefd800b5ca5f1bd7c247aee35cb7d42c41f8a2f13d14835f21a51",
    "generic",
    "test/defect-corpus/stair-safety/no-void-at-head.arch",
  ],
  // RM9.21 (was d74dfc8f)
  [
    "67c61a3839e9c77c1b5094b436e2d01666e8367006d008b325bee25203826329",
    "generic",
    "test/defect-corpus/stair-safety/no-void-at-head.clean.arch",
  ],
  // RM9.21 (was 8f181586)
  [
    "2d47bd6b9fb1941cf45761143f17ada6fb4147c38499497eba47a4587b3a9f7d",
    "generic",
    "test/defect-corpus/stair-safety/riser-too-high.arch",
  ],
  // RM9.21 (was 776b1862)
  [
    "e155de0a3a77e1b09457d7cc9e6cff21cb5e45d7e580d43df1eac9d3e642502c",
    "generic",
    "test/defect-corpus/stair-safety/riser-too-high.clean.arch",
  ],
  // RM9.21 (was 3af72f3e)
  [
    "cbd1b4b18113f1e404e868153d0fdc225e0d4d61198e8ae9fa698fbcdadb6ecc",
    "generic",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch",
  ],
  // RM9.21 (was faa418f7)
  [
    "9c663d4ba7b4cf31862e888cb51649dbcd65746eaf7fa56acfaa7c413a11cfcc",
    "generic",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch",
  ],
  // RM9.21 (was 36253ee0)
  [
    "0aed03c25a0e9e3cad97c09fabc32325a237ee2c1b2e1ee82c540e65dc61ae95",
    "generic",
    "test/defect-corpus/stair-safety/stair-too-steep.arch",
  ],
  // RM9.21 (was 776b1862)
  [
    "e155de0a3a77e1b09457d7cc9e6cff21cb5e45d7e580d43df1eac9d3e642502c",
    "generic",
    "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  ],
  // RM9.21 (was cbef4102)
  [
    "43b78d0f578094208c3e66af8018daee6058fc8a0e9458c81fa1a0cf9820c099",
    "generic",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  ],
  // RM9.21 (was 9f25e363)
  [
    "17a989f235d151da6e8b4599018b2a668b24ffd9e93a73a49115c657ee0b1fb2",
    "generic",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  ],
  // RM9.21 (was cc2e0ba2)
  [
    "8189c9e1e3a9b0974879aaacb790be828106b619919279e780b336118ab80569",
    "generic",
    "test/defect-corpus/stair-safety/swing-over-stair.arch",
  ],
  // RM9.21 (was 9e06d57c)
  [
    "38047bb0dde9e0059166b14212cade052c8c7cd33f1ed1eded3b435d552c5b1c",
    "generic",
    "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  ],
  // RM9.21 (was e42b6356)
  [
    "b24b357c98c16029b850e479e6be1d70276d163b13a2084b28a93fe97e9d08e0",
    "generic",
    "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  ],
  // RM9.21 (was 7af76228)
  [
    "6dcaffa73beff850522567ac44b9514a5f78ce4844343d6e3eeb067763da70c8",
    "generic",
    "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  ],
  // RM9.21 (was ee4f8588)
  [
    "51598ed030021565a45a1e5ac4622dad5f7065b8c79bc1ea52da0804829981ad",
    "generic",
    "test/taste-corpus/r11-kitchen-off-hall.arch",
  ],
  // RM9.21 (was 531b0458)
  [
    "7fbf2261f9690ff1ea82642f70a02a1f677ecd03c2e7f9b9b3ed7ad31a993d06",
    "generic",
    "test/taste-corpus/r11-kitchen-off-hall.good.arch",
  ],
  // RM9.21 (was 0c611322)
  [
    "6e751ac01e0a383052d8b073e638c7411eeb162337efc0764be97d5965a9fc2e",
    "generic",
    "test/taste-corpus/r12-single-aspect.arch",
  ],
  // RM9.21 (was 457fec73)
  [
    "657dc95dfa2e4fb26ff4f9c621153b01efe1545d994df83a35ec5c1753e0ffb8",
    "generic",
    "test/taste-corpus/r12-single-aspect.good.arch",
  ],
  // RM9.21 (was 322f992f)
  [
    "fcd3c552730a42477e78f5f2772e94f349b07114a38532e139e8b36768e2a3f4",
    "generic",
    "test/taste-corpus/r14-living-off-to-one-side.arch",
  ],
  // RM9.21 (was a5c07213)
  [
    "a4fe3402aa86c9875a8679e9f5bdc0e809bb1d9c4e29b92332762911a9bb1af5",
    "generic",
    "test/taste-corpus/r14-living-off-to-one-side.good.arch",
  ],
  // RM9.21 (was bc4731b4)
  [
    "705485f16cf7232873e5cd6210c70a205c889779be4b529babe19d1328583e7f",
    "generic",
    "test/taste-corpus/r15-bedroom-off-living.arch",
  ],
  // RM9.21 (was e5960d7d)
  [
    "93b1dae964f3c70d15fd508a1c42a673f19c4507c390e5a02fc40151d79f121b",
    "generic",
    "test/taste-corpus/r15-bedroom-off-living.good.arch",
  ],
  // RM9.21 (was f628c9a0)
  [
    "43746502d3bf579a04738a2698c8ef4270b91baff787907fa896f6d47402e502",
    "generic",
    "test/taste-corpus/r16-door-mid-wall.arch",
  ],
  // RM9.21 (was d75683a5)
  [
    "8fcf7cf4cd13ffeff48abb2be6680b4b5c26a1507897b75300d5e081321a6be8",
    "generic",
    "test/taste-corpus/r16-door-mid-wall.good.arch",
  ],
  // RM9.21 (was 37be4372)
  [
    "bba2f11dd91abe3dc20e39691f1dc12872d6f01d3607e56e4b4962bdf900c203",
    "generic",
    "test/taste-corpus/r17-staggered-partition.arch",
  ],
  // RM9.21 (was 4d04a7c6)
  [
    "c86916b9c9ab117550d20ccf74d37122f5744f014ad84399050c71af96364b24",
    "generic",
    "test/taste-corpus/r17-staggered-partition.good.arch",
  ],
  // RM9.21 (was a2fcc8e8)
  [
    "9ca8380d29b7d357220539283733f50fb19a371d98a6bc54d890ec2a71c52b11",
    "generic",
    "test/taste-corpus/r18-l-shaped-bedroom.arch",
  ],
  // RM9.21 (was e4b12b17)
  [
    "e820f3800fd543a7c49c7cbecb8a6f852f929d7aa9b26a31e86e093f98a4b7d1",
    "generic",
    "test/taste-corpus/r18-l-shaped-bedroom.good.arch",
  ],
  // RM9.21 (was ef88e307)
  [
    "239f8715eeb68653bfc4b5fbd36384a7c7c5023e835a595312512f7c0ac35281",
    "generic",
    "test/taste-corpus/r20-bath-off-the-stack.arch",
  ],
  // RM9.21 (was 6c7dbbbc)
  [
    "f546855dc127942dc63f3541a613239a4b5b5b0dab1bd47b8f88bb78f1daca11",
    "generic",
    "test/taste-corpus/r20-bath-off-the-stack.good.arch",
  ],
  // RM9.21 (was 61558308)
  [
    "5b9bd554bf7f5f81160cb31ff5f3439d86bc4c54d0ddf0203febad08d6b5b5f8",
    "generic",
    "test/taste-corpus/r3-living-behind-corridor.arch",
  ],
  // RM9.21 (was 7345e82a)
  [
    "62f94f363b5b1afcc18601946977aedcb9ab3e23dd933eb05d7ca0ddfb572d90",
    "generic",
    "test/taste-corpus/r3-living-behind-corridor.good.arch",
  ],
  // RM9.21 (was be7a935f)
  [
    "075c5585af033a2e2fa344c09e60fa317084cda60ee58f46c02c44939f71ebe4",
    "generic",
    "test/taste-corpus/r38-door-into-kitchen.arch",
  ],
  // RM9.21 (was ab2a3255)
  [
    "fd543c13ef26ec37fe59881fbb2325403e7bfffd37bd04781af2eb20d4aeceb3",
    "generic",
    "test/taste-corpus/r38-door-into-kitchen.good.arch",
  ],
  // RM9.21 (was 7b28cef2)
  [
    "9066340ee395b019334ef97e290485ebf47663c8e121422420c443ab2c4e4961",
    "generic",
    "test/taste-corpus/r38-door-into-living.arch",
  ],
  // RM9.21 (was 976b723a)
  [
    "2c0fdc43e1151921fdac84369753475a919c7eeca6643aa2e7a73d2aca65e700",
    "generic",
    "test/taste-corpus/r38-door-into-living.good.arch",
  ],
  // RM9.21 (new row)
  [
    "fd543c13ef26ec37fe59881fbb2325403e7bfffd37bd04781af2eb20d4aeceb3",
    "generic",
    "test/taste-corpus/r39-equal-bedrooms.arch",
  ],
  // RM9.21 (new row)
  [
    "68786395f03729eb216acc5440ab3e93026db9e3203b4bbc6f684b799e7b9c33",
    "generic",
    "test/taste-corpus/r39-equal-bedrooms.good.arch",
  ],
  // RM9.21 (new row)
  [
    "2508a3cdabb613e982dcdbcc3c0bc6b0edfcaf3ff896a9e56271feaf7d60f1fc",
    "generic",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.arch",
  ],
  // RM9.21 (new row)
  [
    "8edb98e250c8b6b56298dea906182b72888663a18731ca0f5777364af20aca71",
    "generic",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.good.arch",
  ],
  // RM9.21 (was 78277677)
  [
    "9cf4f918fd556dbecc19b18e7d480c49e96f4cef64d2d9f376c27f796810faf4",
    "generic",
    "test/taste-corpus/r6-bed-in-kitchen.arch",
  ],
  // RM9.21 (was 3200a9c0)
  [
    "128da5f0ec7c7b556a55fe5aff9598074ad7bff1d6deffced391d6e3acd23a13",
    "generic",
    "test/taste-corpus/r6-bed-in-kitchen.good.arch",
  ],
  // RM9.21 (was 7d73c4d9)
  [
    "5137c989be8856dd9d2f474c3f4166f3307029d85f8abd66186e870fbebafcad",
    "generic",
    "test/taste-corpus/r7-small-window.arch",
  ],
  // RM9.21 (was 9473aa69)
  [
    "48424d87c5d6153753715b8e343fabe895165e610766fef5bcab5d0216b1dc9d",
    "generic",
    "test/taste-corpus/r7-small-window.good.arch",
  ],
  // RM9.21 (was 379e924e)
  [
    "3ad5cda1783571c72457c9a69b13215228d01ceeabfb76c2b570a1dc82303eec",
    "generic",
    "test/taste-corpus/r9-long-bedroom.arch",
  ],
  // RM9.21 (was 57f3b9b3)
  [
    "f48c3723c2849eba6766a6ad27bb433f15d5d52cbbfec006510e58e391b27acb",
    "generic",
    "test/taste-corpus/r9-long-bedroom.good.arch",
  ],
  // RM9.21 (was 8236b731)
  [
    "1b7774d7e069a4b7a3f797c6648bf97f65869f0ca62da47492d30c9852c55c91",
    "cn-residential-advisory",
    "examples/accessible.arch",
  ],
  // RM9.21 (was b90ea467)
  [
    "88f19bc58e7ae618dd55ec532f2ddd1070daa2f74b233bd5acfdd668408fe364",
    "cn-residential-advisory",
    "examples/aquarium.arch",
  ],
  // RM9.21 (was cd9d4c2c)
  [
    "5ad75e12ee50896c455151c0e529821e7fbab7a696ca80ea819bf281742148d5",
    "cn-residential-advisory",
    "examples/attached.arch",
  ],
  // RM9.21 (was b9346c33)
  [
    "8316f9198ac03b35e9f109b18c4e5ed8f53df5faf3d0f9728705eb8330cecd7e",
    "cn-residential-advisory",
    "examples/bungalow.arch",
  ],
  // RM9.21 (was 77a5be71)
  [
    "7b5f442f85ebf75140a33707aed72eaf347d23a08311fc8d7348b7d08d85134d",
    "cn-residential-advisory",
    "examples/classroom-block.arch",
  ],
  // RM9.21 (was 9771cbf0)
  [
    "fde5711b270b2ed5e8717348cdd4d55370d99c36bfc99b397544573ee55e8fab",
    "cn-residential-advisory",
    "examples/clinic.arch",
  ],
  // RM9.21 (was ec14d7d2)
  [
    "c5f87a9090bb2e79fa631d600efe4d36c9a1ece8d27874ab8a0bf2781f514326",
    "cn-residential-advisory",
    "examples/corner-cafe.arch",
  ],
  // RM9.21 (was 685ec467)
  [
    "48076017392a10db0e67476e3a64ab730fada2519180ce42f795e8cf044e6580",
    "cn-residential-advisory",
    "examples/courtyard-family.arch",
  ],
  // RM9.21 (was 8617a667)
  [
    "cefc61603ebfb9758c6452c2eee8f1da96941d326da6262a38cc4d75bba869eb",
    "cn-residential-advisory",
    "examples/courtyard-house.arch",
  ],
  // RM9.21 (was 23383644)
  [
    "e64bc219cad765fb74e778a577adfe7538b8608dcd5e8d218315e5486d1a3e75",
    "cn-residential-advisory",
    "examples/furnished-flat.arch",
  ],
  // RM9.21 (was 5c0fe6af)
  [
    "a47055b9ebbdfa326bd1d6c9c67cdd572b66828a02989044f367aaa78ccfc76c",
    "cn-residential-advisory",
    "examples/gallery-l.arch",
  ],
  // RM9.21 (was 1590afa3)
  [
    "08115d44e674e4da659e57e09ccbae0f6e6f239bc1345c542dbe1985c2bb2beb",
    "cn-residential-advisory",
    "examples/garden-house.arch",
  ],
  // RM9.21 (was e81c5691)
  [
    "eb6dd67ca672a158a39948a8013ebb24caf1a0fb23b0a3e38b7aa6c1408c6565",
    "cn-residential-advisory",
    "examples/garden-loft.arch",
  ],
  // RM9.21 (was 15bef8cf)
  [
    "f09b6f61dce4cbecb4d1e6c3ae2bd03660d08e6510a5cae7e05dedf7b786ba58",
    "cn-residential-advisory",
    "examples/hexagon-pavilion.arch",
  ],
  // RM9.21 (was bc1c7715)
  [
    "4967dc542db6259d74a222031cc361e146c6b27075c713583e81a5411bdc23df",
    "cn-residential-advisory",
    "examples/hillside-villa.arch",
  ],
  // RM9.21 (was b192f29b)
  [
    "7d721b8592158b34770c151e9a81a841dc0f4afde42a4c312c1af796bc52cd40",
    "cn-residential-advisory",
    "examples/imports.arch",
  ],
  // RM9.21 (was 189afe25)
  [
    "9226452f3f5bbf86393f8b0c908d8f4cf24546288eb7acd7107c1031c05bb9c4",
    "cn-residential-advisory",
    "examples/knob-flat.arch",
  ],
  // RM9.21 (was 306ec05c)
  [
    "de0e6c1c36bea2382851539dc591ad7d2b01c2e485170fb849932450030017f0",
    "cn-residential-advisory",
    "examples/laneway-house.arch",
  ],
  // RM9.21 (was 044f9cc1)
  [
    "ab39dc7ccd2208f413c42d7baa218c65090e306431eb7150b88ff15b203c1872",
    "cn-residential-advisory",
    "examples/library.arch",
  ],
  // RM9.21 (was 19b7733d)
  [
    "f4da4546f0610be6a1b8b477bc3055789ee48c69750dced2ccc753a882f8b63a",
    "cn-residential-advisory",
    "examples/materials.arch",
  ],
  // RM9.21 (was 5ee52dd0)
  [
    "9bf92e908c64bca4a0dfc1d16f322153e1d837ccb9c73b1db06d6ca8575ad012",
    "cn-residential-advisory",
    "examples/museum-wing.arch",
  ],
  // RM9.21 (was d34b3e83)
  [
    "7dcccf4dfd85f5658896d28f2f156ea9b3c48654a64d9d377ac551a6a00d8841",
    "cn-residential-advisory",
    "examples/museum-wings.arch",
  ],
  // RM9.21 (was 9344dfc2)
  [
    "c5d38507b35372b0cae7185f837bb55b931bf15b48a126d2123ac7eaf1fd2349",
    "cn-residential-advisory",
    "examples/museum.arch",
  ],
  // RM9.21 (was 8667701d)
  [
    "ce32071c1745102fb99a6f24fd38f32e396d14db727e2878c60057e95898ef0f",
    "cn-residential-advisory",
    "examples/one-room.arch",
  ],
  // RM9.21 (was 0eef3566)
  [
    "ca7cb93ec7bd3e13213ca42b872f2d0e1ec6dfaa7f36e9079a989376a46467df",
    "cn-residential-advisory",
    "examples/parametric.arch",
  ],
  // RM9.21 (was 80225990)
  [
    "c679d9c9ef15e449efd0dc84231dbf320b7af87d52a7f22508ef8007e5357594",
    "cn-residential-advisory",
    "examples/practice-office.arch",
  ],
  // RM9.21 (was 5a4ebfc6)
  [
    "04265913dd50589a39233fa3f3d1f24d8f90d4614d3473d7ebbd6d30552c8290",
    "cn-residential-advisory",
    "examples/relational.arch",
  ],
  // RM9.21 (was 6394b2c1)
  [
    "0769f0efbfc3d0015667895025a2fb8316b7e0b5bf1c95a73bc9f9308409b9c2",
    "cn-residential-advisory",
    "examples/remodel.arch",
  ],
  // RM9.21 (was 7d70296a)
  [
    "15fc8d9c415dafd913e8dc118de93d1a52a01af5c0d524d832656563a05c02a7",
    "cn-residential-advisory",
    "examples/sheet-notes.arch",
  ],
  // RM9.21 (was c76c8b9b)
  [
    "976c1de6bd2daaa4a271b6f436e5b2d40c7b2b59e3c88e6eef1c73f0ef88305a",
    "cn-residential-advisory",
    "examples/studio.arch",
  ],
  // RM9.21 (was 3103d61d)
  [
    "a1ec3d0bc5f6fe0338b4b9f83667a19b8fbf3e7e6b75d0a8799e34c37258495d",
    "cn-residential-advisory",
    "examples/terrace-row.arch",
  ],
  // RM9.21 (was 8b8eebe5)
  [
    "472109f8c1506f971515e81559a0e7bc78e7958c127d71c7548c783ceb761b49",
    "cn-residential-advisory",
    "examples/themed.arch",
  ],
  // RM9.21 (was 5dbe796f)
  [
    "8b051109b950f5ed67430d41843334f981f3b7e8479c06b97cb011c9a204376b",
    "cn-residential-advisory",
    "examples/tiny-house.arch",
  ],
  // RM9.21 (was 8b1daf2f)
  [
    "be530d4d1b24395252a564074449fcdd598ee8ff73ed47e811eaa783d8e9258b",
    "cn-residential-advisory",
    "examples/townhouse.arch",
  ],
  // RM9.21 (was f417439d)
  [
    "228233b1dfaa4c2f559e3df53700a0a741605a890ffde3896efd0c892512d594",
    "cn-residential-advisory",
    "examples/transit-hall.arch",
  ],
  // RM9.21 (was fe22df50)
  [
    "4c9bcb27e4f735cf44c7bfa4cdf928ff3feb6bdcc6daa685103d50ad28730c57",
    "cn-residential-advisory",
    "examples/turning-stair.arch",
  ],
  // RM9.21 (was f6d70f74)
  [
    "57f70a76c0743a155c850a81c5e5e6d256e17dc02cfa05e6c8bbd948bdca3029",
    "cn-residential-advisory",
    "examples/two-bed.arch",
  ],
  // RM9.21 (was 723b42d2)
  [
    "0a55480c30331f04c9231f21b4f9e2aa79fc4c052d274d34dc0e6c2698acf924",
    "cn-residential-advisory",
    "examples/two-storey.arch",
  ],
  // RM9.21 (was f4bbbcbb)
  [
    "756e28258555d598be747101db0948941a1b7eb4c17c976e8d079371e97ef87a",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.arch",
  ],
  // RM9.21 (was f4bbbcbb)
  [
    "756e28258555d598be747101db0948941a1b7eb4c17c976e8d079371e97ef87a",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.clean.arch",
  ],
  // RM9.21 (was 59bdc8f7)
  [
    "a8c8be2969bcd41dd22eabc5e3516bfca831ce7aeaaa36a3f7cae2c0874f5c5b",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.arch",
  ],
  // RM9.21 (was 7fb4911a)
  [
    "2193bcd68f8955b1290f47116979f12811a4e819ed47e3b59e8727b6619c3486",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.clean.arch",
  ],
  // RM9.21 (was b1e1b7a8)
  [
    "d1563bda4c06edce395d264cfedf372f6415c840030d9fbae57c89e1699838d5",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.arch",
  ],
  // RM9.21 (was 814dd3c8)
  [
    "308975cd0ddb865ba7241051a28551dae8f8e398ce8f91a6de47ab9d0ab7f33c",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.clean.arch",
  ],
  // RM9.21 (was 19a9ffbd)
  [
    "c9bb16b05f364507b07bd84d7d1e9cbe36fe8a11328e1526f6629404413f5235",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.arch",
  ],
  // RM9.21 (was 251a9709)
  [
    "cab08143166553487a3ec7e1ee11ebe71e0e92f4f9598629955e9875ea19a371",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.clean.arch",
  ],
  // RM9.21 (was e0631a5d)
  [
    "ea0f4a5818d8699baa68a9e6aaf6f7748894a9584b76a720a319ac156115b2b1",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.arch",
  ],
  // RM9.21 (was 34e0607b)
  [
    "127efde3ec36ab54eccfd85021adb9770b66dbc0247931ac68a1e902eea5b2e3",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.clean.arch",
  ],
  // RM9.21 (was ae57e6f6)
  [
    "802ed54fcc4be0f84feb650702c825ea07a452f8471882cb239bedb7f05fcbcd",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.arch",
  ],
  // RM9.21 (was d6ae9b52)
  [
    "86b096474d205b255f26fd1d0e41c3e30da497958262f60f1aebbfb261b7e786",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.clean.arch",
  ],
  // RM9.21 (was d48d001b)
  [
    "94e44f45c8772e9957b1e8e67fab3afb8d8e6a12e70d8797dca8b93a27c8f2cf",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.arch",
  ],
  // RM9.21 (was ce29b33c)
  [
    "4a7109a9a42e96b02b962954eb0ad21703d0d160cfe12725fd3e48bf87a5e227",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.clean.arch",
  ],
  // RM9.21 (was d01ce4e5)
  [
    "7f5af2f644ced366ff3570d4dc1410dccd1f893259b8b9cd7316c47a2f2545ea",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.arch",
  ],
  // RM9.21 (was d3f23b4a)
  [
    "0d52cb2336e236f1ba07e29c78ff5364894d5def3ada3a931f3db0d1f24f2e2f",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.clean.arch",
  ],
  // RM9.21 (was 5d24b6c6)
  [
    "35c28be5f1e8be38f489981a5fdc831f2f90ad81a522cdab1afedfa49a7bfa5b",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.arch",
  ],
  // RM9.21 (was e4e79ac4)
  [
    "1d99be85ac50fe77c71250da0a826bcdc465d6b936156ff150c76cc7fad844a0",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.clean.arch",
  ],
  // RM9.21 (was 66e1e919)
  [
    "f1dfc4a1c112b7bdce380eff38708ee8e75eaaa90a0259bb9e6b977478e79c23",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.arch",
  ],
  // RM9.21 (was 67746d0f)
  [
    "6f3a4048dd7923b1a36296df1c581a60ccc52012b1b81c28ef872fd012f4ad91",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.clean.arch",
  ],
  // RM9.21 (was d6c43bb5)
  [
    "d8b5ce34123bc21ff0298eb63f89a8727eba6f571296c955885ff80a33516d92",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.arch",
  ],
  // RM9.21 (was e59ec7ba)
  [
    "560fa1dd084054cd72d3f93dd4ec6c7a81c9e57ac9b2462a2db3012db2842e0c",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.clean.arch",
  ],
  // RM9.21 (was 5f881f91)
  [
    "4f0c2e67b5b3c9b6c288bb6c535fe409cb432aa01879a4898b1534470b17b418",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.arch",
  ],
  // RM9.21 (was a5d85c70)
  [
    "9339d8e317e8e643fa4417e5d221474e488491925ffd244ee79fb6f694cf3e24",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.clean.arch",
  ],
  // RM9.21 (was b844f8a4)
  [
    "a793711e3b35b1214ccb1e4482b38a6d094192fa86238a7e3310e8920f2360c0",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.arch",
  ],
  // RM9.21 (was 0dd41257)
  [
    "7dcbc6e0d85b1b1a8262e076915801baeed1000c846178a7312503dc282efb8a",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.clean.arch",
  ],
  // RM9.21 (was 7ed2ace9)
  [
    "46cb794b8ee8144582509bb58839ff6111aaf68911240cc6f2c9a22a047417df",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.arch",
  ],
  // RM9.21 (was 48e3edcc)
  [
    "46d6fc5ff074b842036b87a948cd9cf494689b22448f7c0c146691bf51a2d9e6",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.clean.arch",
  ],
  // RM9.21 (was 6dbd1b2b)
  [
    "4eba5b16d79723186293a904c79fb486cba2e4891894d562b811e17707431d4f",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.arch",
  ],
  // RM9.21 (was 26fe0b81)
  [
    "8afd4c995a1cac818d0273fac40d82aba297f3c9a7daa2dbeee58e961a6ae554",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.clean.arch",
  ],
  // RM9.21 (was 91a654ad)
  [
    "36072f5681e13a85cd4e9b525f410ff0f85eece758ac02fcd9f6f392de6d4e99",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.arch",
  ],
  // RM9.21 (was 91a654ad)
  [
    "36072f5681e13a85cd4e9b525f410ff0f85eece758ac02fcd9f6f392de6d4e99",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.clean.arch",
  ],
  // RM9.21 (was d8714bea)
  [
    "baeec19b2567407628e05bc8a1c0fb0df063130057edd414c68d7f6162de8876",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.arch",
  ],
  // RM9.21 (was 069726bd)
  [
    "31666c540c0d62c12d6f656fcd040955a618ea2e001f4eb7d885efd6f7234d06",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.clean.arch",
  ],
  // RM9.21 (was a1e64b2c)
  [
    "275eb27b82f2a03d108cccee5852af3b7538c7d321d10e159713098ee110025e",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.arch",
  ],
  // RM9.21 (was 658375c4)
  [
    "8595139c350a608b74a31c472026509c2f938d5bbe95e55649a7d0be332d989c",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.clean.arch",
  ],
  // RM9.21 (was 6eade615)
  [
    "cc629d00d63790cff9f9463f53c7de8431b984632e36acb289e44f883b06f133",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.arch",
  ],
  // RM9.21 (was 713e13d1)
  [
    "14e9bb241e3dd6f33c14141913db5b37bfb4ef7de9a8860d066d3c5e0342d80d",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.clean.arch",
  ],
  // RM9.21 (was 17dc6ddd)
  [
    "de49cd2653b11263824d3508297e213c89c599d2fff6728e334fb3bdcb3cd4d4",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.arch",
  ],
  // RM9.21 (was c22341c6)
  [
    "ff26c39acf78212c68bf3f25201a935c6fd9d27a8e855b5ecc148f03f22a7d95",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.clean.arch",
  ],
  // RM9.21 (was 118fbe05)
  [
    "b16a4548944834b1a1a092f1d23f71e342a5bd5f74ae3cbf131f41d75784a154",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.arch",
  ],
  // RM9.21 (was a468abf3)
  [
    "384361ff64954ae0b913d3bfc45cdb75c8965326a65e1e6bdd76f7563dea7645",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.clean.arch",
  ],
  // RM9.21 (was 89d64df2)
  [
    "09be9a8bbbda9f326bd1097074fd55c9ea9d8bb5b1e0f76b2ce9bbcde9b0992c",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.arch",
  ],
  // RM9.21 (was c36015aa)
  [
    "f45edc1afa607cae6d510a8851af9450e9a3d7d01b805dac0d6c6e7e45effd88",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.clean.arch",
  ],
  // RM9.21 (was d8b7495e)
  [
    "b23b0ae63f6bc58ce38607beda6f75dd070287a6c6cd08034cda6f44bef76187",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.arch",
  ],
  // RM9.21 (was d09b4254)
  [
    "9aadb9e8cc0b00b36b1b1832c91535699b5aceb550d0ebcd41f44f60db036ac6",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.clean.arch",
  ],
  // RM9.21 (was f0d081b3)
  [
    "c6db2a8e278ac1327dbeb70123801e227e07b4b4d7234c7b847533204d78ab71",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.arch",
  ],
  // RM9.21 (was 841d431a)
  [
    "560c65964e4a7d96ca18dbdb14fa5e4589ce7fcd7e0253c5d4ecca74b5ccfd0c",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.clean.arch",
  ],
  // RM9.21 (was a7c4f741)
  [
    "659d4c3a3bec5feb40fab3109fa3dfb3942bb9e2995625d93fb44041e1a586bb",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.arch",
  ],
  // RM9.21 (was bedc1497)
  [
    "ffa32b1bdb696adcc7e7fb325b624161dfde5ffb855a8b0ceccf2b0e6af4520b",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.clean.arch",
  ],
  // RM9.21 (was 948fa9c5)
  [
    "7ae06cc0b35f146d550239a6ed4ce11d81fe8b275b176b21db67d723a130f417",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.arch",
  ],
  // RM9.21 (was 705d93c0)
  [
    "d5f163887c94bf607c5dc7f01f73a15b3b961931cd8002be34eb483cf12f8ff5",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.clean.arch",
  ],
  // RM9.21 (was 705d93c0)
  [
    "d5f163887c94bf607c5dc7f01f73a15b3b961931cd8002be34eb483cf12f8ff5",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.arch",
  ],
  // RM9.21 (was 705d93c0)
  [
    "d5f163887c94bf607c5dc7f01f73a15b3b961931cd8002be34eb483cf12f8ff5",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.clean.arch",
  ],
  // RM9.21 (was 4df3ae60)
  [
    "f656be187b101c0f9e747e11a9fd4c67930bfad3c1da17183da80636aa9043e1",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.arch",
  ],
  // RM9.21 (was 283b86b1)
  [
    "f799a753665f45ccc8d6e2cd960c0e3735cdce2d0c4e275f4f7c3865e069d68b",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.clean.arch",
  ],
  // RM9.21 (was 1b0487f7)
  [
    "d44edbc086179221a392aacfbe1de8b2ae8bd15f7d9006a202c34cbb99425e5b",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.arch",
  ],
  // RM9.21 (was bf4b28de)
  [
    "ac3f21961ccbd7a642fc138b63d2c117ccc6cecfb792c738286aea75f66f8c3b",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.clean.arch",
  ],
  // RM9.21 (was 59f2dd11)
  [
    "109aaa056d36d74fb251810727d28def432bf29b57246123422aa822ceb7081e",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.arch",
  ],
  // RM9.21 (was 6e08a556)
  [
    "18a0abc1f8d4ad3faf49a058204754a09e2c579b738e8e43603544552afdfd87",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.clean.arch",
  ],
  // RM9.21 (was a3ba4e28)
  [
    "12386c1b645b76d892348e4270c33962617315d3cf88c46f35d25d546c828744",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.arch",
  ],
  // RM9.21 (was 0550c7a8)
  [
    "6374bd95d58f33335e03ae2cf84aad4c5bc069e2da2f06e1c1737b8bbdd37b02",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.clean.arch",
  ],
  // RM9.21 (was a43bf6df)
  [
    "e4be9b20caa89433e090081dd5a3238945d7b94f4b2eef4b64f56ab0a6619a85",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.arch",
  ],
  // RM9.21 (was cb230d77)
  [
    "222fcccd1feb10c0f3fe13b351de07119d62ef58e989fdffabce085e15bf06ca",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.clean.arch",
  ],
  // RM9.21 (was f766e31d)
  [
    "d7f1efd9b6be7da572e4fd2e8ef3d96305ed679cb95755bd9e0aae8aeddd427d",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.arch",
  ],
  // RM9.21 (was faae6141)
  [
    "4b3aeda5f507807e575e1250cad448c3c3cfbe8dab2d4a91ff01cfc98544d25f",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.clean.arch",
  ],
  // RM9.21 (was 1f75b5ca)
  [
    "8d536834d5eea638c495ae71a536d55e09fe98772abf04943bcd79d3b9cfb88b",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.arch",
  ],
  // RM9.21 (was faae6141)
  [
    "4b3aeda5f507807e575e1250cad448c3c3cfbe8dab2d4a91ff01cfc98544d25f",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.clean.arch",
  ],
  // RM9.21 (was 24dfa761)
  [
    "9c95096b8f043a42fb28f175f073d1392296aabe63ec9ec20d43dc5ce25a13c8",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.arch",
  ],
  // RM9.21 (was 254a5b79)
  [
    "45a8bd5d8f9aa120f713998af1f35e6888d881b0eb3162d147d685785cc603dd",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.clean.arch",
  ],
  // RM9.21 (was b279d9b8)
  [
    "37f1027dc8a928c96188778157bcfcbaa81ada8364a3691ee29d0d87c7bd3b95",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.arch",
  ],
  // RM9.21 (was ee108743)
  [
    "4ac5ddfe2f3e08989a4db132d6a08726eb5c4835e0d3eb2e728a4dde5b805a92",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.clean.arch",
  ],
  // RM9.21 (was 9a3c25e5)
  [
    "c1f7b4f5b3c04d7c0f6c117857b747f3a07566ef4ff27c35a25c59a788d78cb3",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.arch",
  ],
  // RM9.21 (was 05c95131)
  [
    "a0364affa704085f5e65adaeb27b4828a72d059df3fb2eccd89d35d8c4a27371",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.clean.arch",
  ],
  // RM9.21 (was 54a8af35)
  [
    "dcdd6e4175643930741b265eb52e4e6a5ba872774c92ca1304f4ee3bf25660c3",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.arch",
  ],
  // RM9.21 (was bcd752ba)
  [
    "9971488485082275166ebb0eb3d7c22ae9dc7fe989f93fea25e1fdf757593d09",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.clean.arch",
  ],
  // RM9.21 (was cf8accfb)
  [
    "83d6af67af79444453c9d0d994768950f5cb0f545e9c72299918736c913dc347",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.arch",
  ],
  // RM9.21 (was 592fdb73)
  [
    "84a9c2282c1b7f94ee3660dd675ef0f6cfe33e6d60132f33f0c1337eb5ff675f",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.clean.arch",
  ],
  // RM9.21 (was e37fedf8)
  [
    "de1e6a2195560566cd323fbba487c2fce5044d9fbbffce4912807bfcb2521703",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.arch",
  ],
  // RM9.21 (was 6bc7cb95)
  [
    "cc0d7966e2b8c651d95c216c795cb20c075b50dad4a805e6987fd34fd7c07d05",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.clean.arch",
  ],
  // RM9.21 (was 87fda744)
  [
    "d24d43a83272d4e780c765d22826e056fa58c9b5d3e386923f615ac1a81ce7cb",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.arch",
  ],
  // RM9.21 (was 534b6266)
  [
    "d923a6133543b3276075c67c2014289623107692c340ef16d6f7116c37bd3acb",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.clean.arch",
  ],
  // RM9.21 (was 381c380f)
  [
    "1532157aebec455d9d51717b599a7e3b8fdfad0c029b4105bb39efa1d8ebb5b1",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.arch",
  ],
  // RM9.21 (was faae6141)
  [
    "4b3aeda5f507807e575e1250cad448c3c3cfbe8dab2d4a91ff01cfc98544d25f",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.clean.arch",
  ],
  // RM9.21 (was c87bb254)
  [
    "614140de92f73bc6e362ac79e79d42e56dbed6fa5ca2527732b510a356a2bf13",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.arch",
  ],
  // RM9.21 (was 5f28dce7)
  [
    "8c0660e624d646358d92bf46935b7297d9f6ff9aa069ab296c6231b8bf42abb1",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.clean.arch",
  ],
  // RM9.21 (was 9508bdde)
  [
    "3a2e4c0635fd1c3f6ce806c8ed5564bcff51888d3ee6475b4263c76414848c1b",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.arch",
  ],
  // RM9.21 (was 9508bdde)
  [
    "3a2e4c0635fd1c3f6ce806c8ed5564bcff51888d3ee6475b4263c76414848c1b",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.clean.arch",
  ],
  // RM9.21 (was acdeb0b1)
  [
    "c0e7bbb5c6c2a3909091c93ff60b74a1b8a91b9f31f893ff2281acf85ed60157",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.arch",
  ],
  // RM9.21 (was acdeb0b1)
  [
    "c0e7bbb5c6c2a3909091c93ff60b74a1b8a91b9f31f893ff2281acf85ed60157",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.clean.arch",
  ],
  // RM9.21 (was f54f4ee6)
  [
    "167a62d900255fe574b22512e066589e5317c888fb917391a76655ceb15a1809",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.arch",
  ],
  // RM9.21 (was f54f4ee6)
  [
    "167a62d900255fe574b22512e066589e5317c888fb917391a76655ceb15a1809",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.clean.arch",
  ],
  // RM9.21 (was 056b7521)
  [
    "3e981af1406f360860c2f65edbdf7c0b4334bc8b46985d39710706970fb6bdcb",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.arch",
  ],
  // RM9.21 (was d4c54070)
  [
    "22ad813aa3da521c4d4b49e926bf7575435bff20bc9aef042237286280b90f0d",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.clean.arch",
  ],
  // RM9.21 (was 746adbf9)
  [
    "58458222b7b2c3170e5a627f696919055f2812552ffe832d7b1de4c40ca724c6",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.arch",
  ],
  // RM9.21 (was 102621b3)
  [
    "a32e4484376e5230cb5ef7b2b7d36ce3ad9782b19549a130558d1bf965f5c815",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.clean.arch",
  ],
  // RM9.21 (was 53c0929c)
  [
    "e03b69746f15d6c798c010ada5c4d3c7ce76c040516f3b6d3b79df9e187f5d38",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.arch",
  ],
  // RM9.21 (was 1f1c00aa)
  [
    "d7f6ec008958c9c6ff0409d08925a0a976202fa3b61cd053f06b26586ed21d89",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.clean.arch",
  ],
  // RM9.21 (was 53a63beb)
  [
    "2d71f2c167857fad15fe4bcfe7dab36c077551d0d0d032ba3c7fd1e3b3132aaf",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.arch",
  ],
  // RM9.21 (was 85d7be32)
  [
    "c4370068ead2ba5ebabfc0becbb1cd2c2b660ff89decec62f92e7a8f784533bd",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.clean.arch",
  ],
  // RM9.21 (was 43c63e71)
  [
    "4a917c1866b1409f274835c52142a76d6216f147a7e8eccdb58435446de368ce",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.arch",
  ],
  // RM9.21 (was 8f220004)
  [
    "53a069e3ebc14c5a8bbbed44c5a828fe0736363ded1e02c9597a27a194d57d9f",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.clean.arch",
  ],
  // RM9.21 (was b57c7550)
  [
    "8a0215626d7bf0dee81667f5b6323b42003dd595968e062ec8a13d713ede21d3",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.arch",
  ],
  // RM9.21 (was 134c3c35)
  [
    "5b08dd32476bbe5d06a34e4771be1d028087d587b0fc1f7391658687557042d5",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.clean.arch",
  ],
  // RM9.21 (was d8440afa)
  [
    "4bdd370fc70a092216016f53f0457f1bf499aa2972e11ee5253a920859b182e3",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.arch",
  ],
  // RM9.21 (was 7812a839)
  [
    "0ddeb590fa21408d1988e68d28dac4908a7554c32868b7604a3e5d32699e121c",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.clean.arch",
  ],
  // RM9.21 (was c276d52e)
  [
    "d0d35f0dd0ad43ec92930a3b6db5b4804f7f39e44767d9393777da3ce2ff1a5e",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.arch",
  ],
  // RM9.21 (was 3e6ed5d3)
  [
    "babf03b4e5fcbe5329d875e1484dd321383a8f5e4480f055b2cf7b5da7f4f61c",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.clean.arch",
  ],
  // RM9.21 (was 18ed27ea)
  [
    "e1844645d936ef00184b001884f881b2eaba9d4c8bb9b1252642de0c8cef4e90",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.arch",
  ],
  // RM9.21 (was 3165e5e6)
  [
    "641995f4f398d6c5d136b3a5f9a48a4f2368931deb767aa444f938a00df9f993",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.clean.arch",
  ],
  // RM9.21 (was 67281a82)
  [
    "938c670b8a3eb4b8211d482e0ee4de372ce98ea9a14f4b91bddabd2f850e720f",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.arch",
  ],
  // RM9.21 (was af78ed4c)
  [
    "76323d9f48ed2441aa0f2fedf6e32e1f0df67fe3e199dc3094c718e94275fe07",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.clean.arch",
  ],
  // RM9.21 (was 527a8f70)
  [
    "0ada5d9178d3945c5a5627c7baa09430453d980a4a37d07863e7319e3835af48",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.arch",
  ],
  // RM9.21 (was 6d8573b3)
  [
    "18bf3d75fd03a8e9d1eafd940ce589657134b405d1b152031c0bf4b679d23d0b",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.clean.arch",
  ],
  // RM9.21 (was 6c1ba2ac)
  [
    "602abc541787d590a63c2d9370420b6579c37af51d7981a2252a5445453495bc",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.arch",
  ],
  // RM9.21 (was 27f324e0)
  [
    "86291b178a381eb99c4f98d58ff72298b24adcc99783e6b0decae9fd694bfb51",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.clean.arch",
  ],
  // RM9.21 (was 381fca59)
  [
    "ec8cb43b14251a350a43b7551d7bb7b74d19d428b8d97b843aa552badacb6f47",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.arch",
  ],
  // RM9.21 (was c80b0b63)
  [
    "bedf2e22c2c4f4f3828c534811a4e8c0abe01fedf83ca47fbf297a37cca6b679",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.clean.arch",
  ],
  // RM9.21 (was bd17348b)
  [
    "4bed15b3294911d711e31090e67dc053de0bd3221f42b10a761f30267514cc4e",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.arch",
  ],
  // RM9.21 (was e9113a52)
  [
    "57f6cacba01e109a86e5c436574ff22b094178fc0853a2d981bf9e40e8771c26",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.clean.arch",
  ],
  // RM9.21 (was 72f21165)
  [
    "a488de46a0b10e3515af88f1f91983029079d0902a5735a239e2349e5ab2199e",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.arch",
  ],
  // RM9.21 (was e157b51a)
  [
    "04afa226c55cf2a4160cad2f9cf2b9f396f38c333bf37bcf53056a75e8ba30e6",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.clean.arch",
  ],
  // RM9.21 (was f4bbbcbb)
  [
    "756e28258555d598be747101db0948941a1b7eb4c17c976e8d079371e97ef87a",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.arch",
  ],
  // RM9.21 (was 7bfdeb0e)
  [
    "e290a572f79a58289fe83afa71d1e4217f58a3fb5ae0790932243ea0e9736a24",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.clean.arch",
  ],
  // RM9.21 (was 33a1f00e)
  [
    "8490194de40f27c7825cd4fe169489681958312adec4d2be4dd002f27227b323",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.arch",
  ],
  // RM9.21 (was 3ae39669)
  [
    "6ae97276dc54510327e450fbe52c30a5d5c686cd0bb3d6762f2d7b91757dc783",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.clean.arch",
  ],
  // RM9.21 (was 923faeec)
  [
    "d489544261a877932b3ff5c6ee5bdbfbd0874a0eb85593858a2cc294fcbebcc8",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.arch",
  ],
  // RM9.21 (was c8122259)
  [
    "cc4aa9c8f0c086a8a90ddafec1e16234bd1f30f4953a7b6d9b80b387fc0fbc1d",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.clean.arch",
  ],
  // RM9.21 (was d9b63cde)
  [
    "a75d6539c53c0ec9107ce41dfbac1bd1a64c0024f8665fc56a15c8251dda1df2",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.arch",
  ],
  // RM9.21 (was 56d1767a)
  [
    "d78cc19d199acbf2e1884cbaf8e37bd50ada90446322ba4279bd5a3397818893",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.clean.arch",
  ],
  // RM9.21 (was 04a1c49d)
  [
    "b7a4b96a3b31354efc567c6368f93ecb8b748c64b3ab8730b81eaeb8482d3bb4",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.arch",
  ],
  // RM9.21 (was 4cbfbb01)
  [
    "34979434359a3db57377d998d1e9c7a5838e213d157059b371f0a307d533f42e",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.clean.arch",
  ],
  // RM9.21 (was 78254565)
  [
    "4a7d4c0c5910880e7094f7e7554299d843fc0499a61546d47d70f09d083292c5",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.arch",
  ],
  // RM9.21 (was e02cc44c)
  [
    "9a5f375414b912cc1a1e75d2563fb0ab5fa8958480ae3256ecc2736d42d249a6",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.clean.arch",
  ],
  // RM9.21 (was bf872c26)
  [
    "c557ddb8561fd84da01d4f61464b6beb284a0cbf2ac0d0e15d8fcc14b289c944",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.arch",
  ],
  // RM9.21 (was 01287fca)
  [
    "fc9d386275b47853e311d483b278665256cfe6df2ea18642757b0f117e749f20",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.clean.arch",
  ],
  // RM9.21 (was 192fdcf2)
  [
    "43c5ae8a886732481d9303423856413d933c4cf4a0925a0b30e6644669bb8c2f",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.arch",
  ],
  // RM9.21 (was 2d668e25)
  [
    "b43201dea6a303caf54c8db3839ae471c5d79dace991dc1bb353e21f9bc6dca4",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.clean.arch",
  ],
  // RM9.21 (was 5289c925)
  [
    "e84e8dfb4fe0f00bc14ad926281ac55f0299dc2bb5c515e64e9039caa5cb2d9f",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.arch",
  ],
  // RM9.21 (was 7ce5a4c3)
  [
    "14e7fa74f1dd53d44e1fb449912459eae06d637ee9789ecd48be4680e20a5c16",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.clean.arch",
  ],
  // RM9.21 (was f9fd5c1e)
  [
    "1fc588d269b8c5d9092cfa32e1d3b1954c6f3d81d83a09721c8ab6721eb9fb3b",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.arch",
  ],
  // RM9.21 (was 02e0eaf2)
  [
    "725766fbf13e8379e45cc62f9f72ad802d8109a9a54531f1299bcd9c7af01e60",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.clean.arch",
  ],
  // RM9.21 (was 51eb8464)
  [
    "32079c929838c2a326461116c0b586f377eaa8067c921307e83c9d3b3921473d",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.arch",
  ],
  // RM9.21 (was 7548d17a)
  [
    "dc11e7da0e7095d0dd18bb5138c6d184f6e2ee0d3061e1897767b722cd215fa0",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was f2211d86)
  [
    "0575b0fb7a5a078c9374ffb5e373e5b962bb4f484af0fde1d7f8d9e34c7cefd4",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.arch",
  ],
  // RM9.21 (was 4b99dd9b)
  [
    "cdca2c108224a23d19d3b65fa825fe2e9e297549c2a0989b233e022e0d270c0f",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was 8dfa748c)
  [
    "2fd500aa2985759de19234284b4f1a3e5666407b874eb26d9293ea45d6509ae5",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.arch",
  ],
  // RM9.21 (was 5b23e41d)
  [
    "cfd038df0435bfbb3d4dca8e91cb63a97a8373a8cbd3625f3de5a8bb7c0b7b4b",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.clean.arch",
  ],
  // RM9.21 (was dfdaf67b)
  [
    "90e1bfecc2ad530dba6a5cc9e68a818b6db32e9d671bdf24c836f42b1c100e84",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.arch",
  ],
  // RM9.21 (was 68750297)
  [
    "b6541a53a33cc4d7f27ed19c72128e483e56225354e0a0f75dc8fe2d95a93fc3",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.clean.arch",
  ],
  // RM9.21 (was a3662f99)
  [
    "fc226d62f52a339608a1d2de7f6f7657d91ca41fda3edba1d57d5ca718e55269",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.arch",
  ],
  // RM9.21 (was b9552d92)
  [
    "5313675c9490b61b1314db3dab8c8fdaef7109379a76fcab1c9e16b806330252",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.clean.arch",
  ],
  // RM9.21 (was 15f0690e)
  [
    "8dd24b7565e14498536204610c84ee9dd7b27fc97be3947134d67799a79ed21b",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.arch",
  ],
  // RM9.21 (was 932ac5ed)
  [
    "10d73ead22ca247e320cf3634d786ce9c5ae92243fc42fb44a275aa56395e7b7",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.clean.arch",
  ],
  // RM9.21 (was b822b90d)
  [
    "4de5156d204c48e3b1f114bb417740d11dcf98b9d7bca677cd084b02b3cd8a4f",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.arch",
  ],
  // RM9.21 (was 4a3ac8a3)
  [
    "09c9f06d050a76d91b028bc9ebea21f747b214eb32bb4fb4f638617d198795a7",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.clean.arch",
  ],
  // RM9.21 (was 59dd1b1f)
  [
    "9d6626097af49f2dad5544016fca63b087ab845faf68a4b6a287d6bcc4b523c0",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.arch",
  ],
  // RM9.21 (was 056c2aec)
  [
    "b43fd6fd76e3d208295e3098a09556d82e751e4771d41471d5c54c1ffb2d47db",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.clean.arch",
  ],
  // RM9.21 (was 8c507502)
  [
    "dbaa785c2388fda1dc53bdc4c92afb7f44307699c651095bd48c13b8fde64755",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.arch",
  ],
  // RM9.21 (was 10a535b5)
  [
    "de470c5bf4f3d20ea903aaf1cacca630d28ecf9d07f10183b3d4bb8d045b7306",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.clean.arch",
  ],
  // RM9.21 (was 578ee7fc)
  [
    "1df960def780c9bab86039775e96c3677a79a4ea7ca1d89f3a4fa77b8d0b135c",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.arch",
  ],
  // RM9.21 (was 056c2aec)
  [
    "b43fd6fd76e3d208295e3098a09556d82e751e4771d41471d5c54c1ffb2d47db",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.clean.arch",
  ],
  // RM9.21 (was ff652e3a)
  [
    "35924bac5a7621be938b66cdb2bd5cba2bc085454079889b62c24434677b8856",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.arch",
  ],
  // RM9.21 (was 9816fd98)
  [
    "d4454a0627b2f6071a3eac7d92a3cc62db266d4c88c9a61b7174f35e44ea48bc",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.clean.arch",
  ],
  // RM9.21 (was 64dfc962)
  [
    "19d442c072b291acffc20a3fe99c83784805a14b771d91aabc3e0bac55308776",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.arch",
  ],
  // RM9.21 (was cfb28bf9)
  [
    "c7d58555dad7f5c4096e54f55904998ede0622d78926f33c6aa7786e4417bf5f",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.clean.arch",
  ],
  // RM9.21 (was 300411a3)
  [
    "97871faa7af4322a958b2d99c8199ec8c886cb5ec0e0b821734e68196baa5517",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.arch",
  ],
  // RM9.21 (was 056c2aec)
  [
    "b43fd6fd76e3d208295e3098a09556d82e751e4771d41471d5c54c1ffb2d47db",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.clean.arch",
  ],
  // RM9.21 (was 5549b446)
  [
    "5c0ff35ecd95df7e25bd330c9bc748e53ed0eab77210f56847eafa56c518e484",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.arch",
  ],
  // RM9.21 (was 673cab33)
  [
    "b5b2a2ee6cef1311fab0536441eb356e2d50500b4eb462263e71078260ea8c10",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.clean.arch",
  ],
  // RM9.21 (was 27bd6a64)
  [
    "29834f4331ac816d92bbd5ed7e9d3bc4efb11285b316b932d17b073c79bc45fd",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.arch",
  ],
  // RM9.21 (was 682c7b60)
  [
    "1bf306ae4fa4e90497727c75e9e17e13dc94ca590d1564aff2293e98addce169",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  ],
  // RM9.21 (was a3f5b38a)
  [
    "f0fd8287daff8a07bd7d333d58d82504763ff03d76ce1cd814cf3dead4bb24a8",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.arch",
  ],
  // RM9.21 (was 86fa1c41)
  [
    "494ab0d7b4a895ad3ca2887edde66939cc48acc8c21ce27deae65f1eb4da9917",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  ],
  // RM9.21 (was 91f8ea0d)
  [
    "6d4485d240673e05a385c2ca5f7b595f053e730441709084614e7c61a3844030",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  ],
  // RM9.21 (was c3814d5b)
  [
    "9c70bd49e1b0e636f9de30701db21a07a11d6f3b0badc76e5491919ae9afe8cd",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.clean.arch",
  ],
  // RM9.21 (was ad356ca2)
  [
    "fc634081f2741ea83578ef48942ec99ffea1873aca684fe9d53b401ce99376d1",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.arch",
  ],
  // RM9.21 (was faae6141)
  [
    "4b3aeda5f507807e575e1250cad448c3c3cfbe8dab2d4a91ff01cfc98544d25f",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.clean.arch",
  ],
  // RM9.21 (was 837bbfd6)
  [
    "086b4b8c289595667866313658974ad50c8db7dbec02c04f6d931a93d2ef320d",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.arch",
  ],
  // RM9.21 (was 02932ee7)
  [
    "71bb14a8760104ec343db8be2e6cd1bfd6f6e0139a98bf4fca746570f7052c1c",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.clean.arch",
  ],
  // RM9.21 (was 6b38c9f2)
  [
    "68dbb0dc42c3fe687a4810ef18f86b7a04f4d5324524d710c6edd62a6e60af43",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.arch",
  ],
  // RM9.21 (was 678dc612)
  [
    "80c5c9e60e5df48513067e434340157e518e2056a1f52c75fdfc5b973ef727c2",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.clean.arch",
  ],
  // RM9.21 (was 414de38a)
  [
    "d534ba0e4c2ac66f565133a358d52467160b3b5129c752219d72f9ada8136775",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.arch",
  ],
  // RM9.21 (was fca79ed5)
  [
    "1914fe91ec47f3dead427f926fe19cf4f2de0350252cf49873b4a0b7e4673de2",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.clean.arch",
  ],
  // RM9.21 (was d2fc8212)
  [
    "eb9ea007f228df876fd698ae007a42706a190b0474a692d7594f652eb5bbfe82",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch",
  ],
  // RM9.21 (was 02932ee7)
  [
    "71bb14a8760104ec343db8be2e6cd1bfd6f6e0139a98bf4fca746570f7052c1c",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch",
  ],
  // RM9.21 (was 5a4dddbb)
  [
    "9634f6ebc58e86c18b693747630c200e015ed1ed6c2d91535f2c210c293afb1e",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.arch",
  ],
  // RM9.21 (was fca79ed5)
  [
    "1914fe91ec47f3dead427f926fe19cf4f2de0350252cf49873b4a0b7e4673de2",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  ],
  // RM9.21 (was 9780a63c)
  [
    "c097c73d27bc4f26c1ead7e4127d4db786bb3ca8f28cfd3f7a29251be4a64986",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  ],
  // RM9.21 (was 3a716ce2)
  [
    "8a021a232be086229c5c2f11e592064d2db7a0db61c96918d68b50a7c3a637fe",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  ],
  // RM9.21 (was 8201953b)
  [
    "ee1ee019c5a5d2dba964017a531dc8e4551db5d625279e6d879427f26e7281af",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.arch",
  ],
  // RM9.21 (was a66a69f2)
  [
    "7cb538b5ec670a231b2dfcb4db8556b60e2d571632ca2094681771e2fabf38db",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  ],
  // RM9.21 (was ea12e662)
  [
    "bdc12f6a83d1cce61a2f80bdc8b9bc69b8a44adbeeea3058ab82814ae764dfcf",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  ],
  // RM9.21 (was 27d92477)
  [
    "f1b6e9def6e86b93cf79b6345a21bbf09c2df33c618e30f77c6c80a505dff94f",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  ],
  // RM9.21 (was 853e59c0)
  [
    "57b681643eca91daafbccb5049ee883ec6b2e46ca88d71a7e069f21483550282",
    "cn-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.arch",
  ],
  // RM9.21 (was 9a317fde)
  [
    "608fd7d30ba2c37eb915a325d94ec3e890bed43a40bbf83a88ef708d90ccec4b",
    "cn-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.good.arch",
  ],
  // RM9.21 (was 2f07bb62)
  [
    "df36ba1f7086241847a5dd7bb36ed86befc191b7582eaeeb9573dcf2d931577d",
    "cn-residential-advisory",
    "test/taste-corpus/r12-single-aspect.arch",
  ],
  // RM9.21 (was 0aec0340)
  [
    "0bf7de9b2bfff2cfc1af9408febce6e5d6cfdfa714b1ba0b0f9988623f274119",
    "cn-residential-advisory",
    "test/taste-corpus/r12-single-aspect.good.arch",
  ],
  // RM9.21 (was 32504eab)
  [
    "1e5fee1180c55239280b092d579cb4f91611adddbe240d3f7b603f7f4e6921a4",
    "cn-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.arch",
  ],
  // RM9.21 (was 47171f99)
  [
    "f0dcae110bba2579a3cdafe44cae0edd848f90b12c7fe5a194db55d9cb7ef390",
    "cn-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.good.arch",
  ],
  // RM9.21 (was 831205c4)
  [
    "196b8943a952da6a86547eb2fd6b3c1fc925b53909335d52642aed9474ca6a5f",
    "cn-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.arch",
  ],
  // RM9.21 (was a3c45037)
  [
    "84c5d28a89667de2e6812592bdf914e0e4bf837e02fdeb4b925ad876a0e7ed10",
    "cn-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.good.arch",
  ],
  // RM9.21 (was 89bd19f7)
  [
    "e2ea65a871b6a76ecfcfeda2d8a259896a1a9a1d701faaf82d8ef64fc3f68014",
    "cn-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.arch",
  ],
  // RM9.21 (was 9c7871ff)
  [
    "051eaaf277b969daa7c36f7302743b1ffda51b4b0796712ec6bb7c06f6a68643",
    "cn-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.good.arch",
  ],
  // RM9.21 (was 7180ed49)
  [
    "77d2b2361e657698b3608e2bd84fa2edb8dbc0042f8ab0c9e1e1d735f8a01567",
    "cn-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.arch",
  ],
  // RM9.21 (was 5952ddc3)
  [
    "095b9089ea98a1edd95e9008f6f6868ce12477bff7923c6a0d911a963a2a3053",
    "cn-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.good.arch",
  ],
  // RM9.21 (was fa636d67)
  [
    "da6c9c7d86a9dd344c9f2bc2f006ce4dd56f682fb3ed50b17395eb377cb3c6d7",
    "cn-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.arch",
  ],
  // RM9.21 (was e348785b)
  [
    "37e7b4fe6c81447836048ac3525eafb01a8ce7c99e9b17e1c08ec5e1a4bcc292",
    "cn-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.good.arch",
  ],
  // RM9.21 (was 24a5ad7b)
  [
    "e1e105798e531a6cac29e3e76a2da1081119f47e8939ee2f80119c17004285ed",
    "cn-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.arch",
  ],
  // RM9.21 (was 3d4f1822)
  [
    "f80071f6bf50f8405b8d15d0968d2779eb40dd50c2b918f2b8b9092976aaac29",
    "cn-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.good.arch",
  ],
  // RM9.21 (was e187d420)
  [
    "b8a98aa580d307eb214b81838fcb7f8c778bc03086c23745b3a6bfe13d34d775",
    "cn-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.arch",
  ],
  // RM9.21 (was 490c7ae6)
  [
    "77fc6bcc00b0a5c5665849756639ed92142f6210f143dea1cc0b643b65663d7c",
    "cn-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.good.arch",
  ],
  // RM9.21 (was 2380d84e)
  [
    "86f64d8a230223d9380cea0676ca8facc3cd92c5d73c55a41a4634ed838ca19f",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.arch",
  ],
  // RM9.21 (was 8ac97e15)
  [
    "8b324de186de9dce490d9d96e17faf8cfa725b71bb3a2b0461561388bf0565c5",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.good.arch",
  ],
  // RM9.21 (was 31792029)
  [
    "c0408dfbee547757982aaa7160b9c5e6a5fb4efe13896cda8d41caa68a1d88c9",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-living.arch",
  ],
  // RM9.21 (was e6e259ec)
  [
    "2d24089596b392cf27c8a5b490d9c609318faad98d0f54e9bb102a3d602619f3",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-living.good.arch",
  ],
  // RM9.21 (new row)
  [
    "8b324de186de9dce490d9d96e17faf8cfa725b71bb3a2b0461561388bf0565c5",
    "cn-residential-advisory",
    "test/taste-corpus/r39-equal-bedrooms.arch",
  ],
  // RM9.21 (new row)
  [
    "3e65d28d21d5a3e303bdcda89e2b4ab18877280006c7916cf17beba3052c9ef8",
    "cn-residential-advisory",
    "test/taste-corpus/r39-equal-bedrooms.good.arch",
  ],
  // RM9.21 (new row)
  [
    "db2aaaef94f20c5b25840076b0e569d1ece1934474ff5b4a0f44e748f83b6e35",
    "cn-residential-advisory",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.arch",
  ],
  // RM9.21 (new row)
  [
    "b40a92b1c2c7867aa6cc3439a66e7fb38a1bdceadcba585082da60c4a862db9d",
    "cn-residential-advisory",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.good.arch",
  ],
  // RM9.21 (was e14bff27)
  [
    "0ac3d9017f7c1404bbd5337da03bead2de803b4d140ed3a081296a14cee67950",
    "cn-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.arch",
  ],
  // RM9.21 (was e94e608a)
  [
    "038ef174a94e4a933e670a146b56e99180ce89230ec002cd8fd53588c66162ee",
    "cn-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.good.arch",
  ],
  // RM9.21 (was 503f5ce1)
  [
    "796efa5af85c02d776ae8fc4635098fb0385b6cc7631d325a1c2af219101846c",
    "cn-residential-advisory",
    "test/taste-corpus/r7-small-window.arch",
  ],
  // RM9.21 (was ff3e6ee9)
  [
    "7a535d6d6a13fa4cccaeab4e971adb7b55681d7ff8afb2887c232de3a4a5ac6e",
    "cn-residential-advisory",
    "test/taste-corpus/r7-small-window.good.arch",
  ],
  // RM9.21 (was ec9108fb)
  [
    "d1a7fb1290b5f01990262a7a79f9cb26c1d8451c5b0c08f5aa2a119bf9525a86",
    "cn-residential-advisory",
    "test/taste-corpus/r9-long-bedroom.arch",
  ],
  // RM9.21 (was 1e122575)
  [
    "f1c3a7e34ae4b8e10057b744d370bb62b1947c550b2899cadee7784df39ab18c",
    "cn-residential-advisory",
    "test/taste-corpus/r9-long-bedroom.good.arch",
  ],
  // RM9.21 (was d1915d4d)
  [
    "9cefd0b575cc903f3969bf0108ec0baef5fd65c13ebdb947ba20d49253779571",
    "us-residential-advisory",
    "examples/accessible.arch",
  ],
  // RM9.21 (was e341b0ea)
  [
    "4691d0328be722739a136003bf5fc9f11d0858adb6d3961af2e7a9eaf6600bbc",
    "us-residential-advisory",
    "examples/aquarium.arch",
  ],
  // RM9.21 (was 56eb76ef)
  [
    "85fcbde33fe7332b0de69d372dab46fd91df60ae9977229897939b1bba677263",
    "us-residential-advisory",
    "examples/attached.arch",
  ],
  // RM9.21 (was 081f3df5)
  [
    "481d7513a4b0c412db626b323db614da7b2379aaa91c79557a0b1d7ecf9deb2b",
    "us-residential-advisory",
    "examples/bungalow.arch",
  ],
  // RM9.21 (was c6ecfca6)
  [
    "6f185cfc8c1bb42597ec2a3339aeed50b9a7c2dce578eddbfcd2b01e85131bb2",
    "us-residential-advisory",
    "examples/classroom-block.arch",
  ],
  // RM9.21 (was c1f68cf8)
  [
    "f8af21a9c43af40543f04cd70674e1f5c3d6171f9461f8abbaa3badd3ce40d41",
    "us-residential-advisory",
    "examples/clinic.arch",
  ],
  // RM9.21 (was a828c547)
  [
    "e4b8b8e0441c7d29f6bb704beaef44fd75a58aae579f86f67d85523e060939bb",
    "us-residential-advisory",
    "examples/corner-cafe.arch",
  ],
  // RM9.21 (was 391d7309)
  [
    "aa4eabe627338f2095604bc33380e1eb23f236d79f64f1012a6572b8a5e65795",
    "us-residential-advisory",
    "examples/courtyard-family.arch",
  ],
  // RM9.21 (was 024055c8)
  [
    "3bbf07f18809478436ce68dc8bde295614246ad3705b1507a3df6de852c3cbeb",
    "us-residential-advisory",
    "examples/courtyard-house.arch",
  ],
  // RM9.21 (was 700681e7)
  [
    "1e5bf56016e389ae60dc4ccb8585ba306c191c91fff015dd7bcbd63f2e233461",
    "us-residential-advisory",
    "examples/furnished-flat.arch",
  ],
  // RM9.21 (was 84e9a2ca)
  [
    "6689f711560000ffeb6d3ab2efd42ba16267e3fd3ea23707ef134144ec85cdc6",
    "us-residential-advisory",
    "examples/gallery-l.arch",
  ],
  // RM9.21 (was 9f3c13e8)
  [
    "d69d4d9a02e9ab5c3eaf0e876f4fa7efe52a99f9c7f612c8ffe29917ba3a1ad4",
    "us-residential-advisory",
    "examples/garden-house.arch",
  ],
  // RM9.21 (was 5f34f864)
  [
    "f7705c9f5d2601c297f216ce482fe52561f3adb619c728f95ef0c06fa2aa8ff6",
    "us-residential-advisory",
    "examples/garden-loft.arch",
  ],
  // RM9.21 (was 79092026)
  [
    "260a992115912544b4017ae3251e574a836119639e292ac33df316cd554124d2",
    "us-residential-advisory",
    "examples/hexagon-pavilion.arch",
  ],
  // RM9.21 (was d4fc52d5)
  [
    "bfda4d0e56fa9dc04cbc42c456729c40fbd56a86e130c44a687039c66b35690f",
    "us-residential-advisory",
    "examples/hillside-villa.arch",
  ],
  // RM9.21 (was 654d7819)
  [
    "dc711fe7e709b48c69a5d228471339f1510e26cdc0a3b44e28a2becd5379fe45",
    "us-residential-advisory",
    "examples/imports.arch",
  ],
  // RM9.21 (was ae693f2a)
  [
    "0992023873c657d7e2a1aeb95050f9d78f2aea15f8258303f12e13535526ef42",
    "us-residential-advisory",
    "examples/knob-flat.arch",
  ],
  // RM9.21 (was 6136374f)
  [
    "23a8b247e78958e571049f3fbbd28a0d3cfe12d981fc3eb271e55d72fe58601f",
    "us-residential-advisory",
    "examples/laneway-house.arch",
  ],
  // RM9.21 (was d2d11a3d)
  [
    "a67cc093c003a4efc2420bc0b2ddc8617fee9502c458198b25d323aa51d27efa",
    "us-residential-advisory",
    "examples/library.arch",
  ],
  // RM9.21 (was 809da29a)
  [
    "c23985aae7da81f91993a2f0b369bd3975cc38a51861940ea1d8041972a8df87",
    "us-residential-advisory",
    "examples/materials.arch",
  ],
  // RM9.21 (was 47264806)
  [
    "e5ff906ff6ce424e3a7da731a4612cb8fb96781499444447feba0b3675084a09",
    "us-residential-advisory",
    "examples/museum-wing.arch",
  ],
  // RM9.21 (was 978a87af)
  [
    "27f82c67282800dd1a934edbc22a9418618f594674d2cdaa95566a7a98745360",
    "us-residential-advisory",
    "examples/museum-wings.arch",
  ],
  // RM9.21 (was b6598627)
  [
    "30aacdfc484c7dd6af4f22ed776cfdcb87699caab79b05b77da04d571fc120a1",
    "us-residential-advisory",
    "examples/museum.arch",
  ],
  // RM9.21 (was 5391b9cf)
  [
    "ac07efd879afad9e3c0e03ea9dcfed5f81645cb873971f56d54c34071858ca5e",
    "us-residential-advisory",
    "examples/one-room.arch",
  ],
  // RM9.21 (was 77b7eb09)
  [
    "b9c3e440c7c6c4eeffdb7c3992986ddadd29182da1dd6f60a9fa7e3f8ef52fce",
    "us-residential-advisory",
    "examples/parametric.arch",
  ],
  // RM9.21 (was 9af9e4ea)
  [
    "9129f8fb81079f35aed26e28fded1364a2483399667dc2ed898805c37fcb5b73",
    "us-residential-advisory",
    "examples/practice-office.arch",
  ],
  // RM9.21 (was c5f97696)
  [
    "dc9c82814cf77b41db9a9ccd994a6b31dc2228c7e07e95ffecaae79c286c3908",
    "us-residential-advisory",
    "examples/relational.arch",
  ],
  // RM9.21 (was ebec5ed9)
  [
    "d55c018a59852a2bda42cd4e079f9617d63d53fcdfb6af878d129e25d24e3fe6",
    "us-residential-advisory",
    "examples/remodel.arch",
  ],
  // RM9.21 (was 4db392d6)
  [
    "91a4f1f593d3cb4f712fcd65eba63f757dfdd198b4e540145dbd304c1feb730e",
    "us-residential-advisory",
    "examples/sheet-notes.arch",
  ],
  // RM9.21 (was 89968279)
  [
    "d7af38550083cc45556d2fffb849e619c13360a02d60b8c96165e954886cc672",
    "us-residential-advisory",
    "examples/studio.arch",
  ],
  // RM9.21 (was f2c7e6c9)
  [
    "aafe545193fe4941957387f202cc7d03150aa8208546f1161cb901ae8912b0ff",
    "us-residential-advisory",
    "examples/terrace-row.arch",
  ],
  // RM9.21 (was 8bfa7af5)
  [
    "89a28d77866fd7330b2108632ea7ab1737624d2edd6abe6945dbd3b295920a52",
    "us-residential-advisory",
    "examples/themed.arch",
  ],
  // RM9.21 (was 61fe9c09)
  [
    "1267e8d1e4d8845265a61c872f2255d8a080935368d66c4b1320e058c756bc26",
    "us-residential-advisory",
    "examples/tiny-house.arch",
  ],
  // RM9.21 (was 18e09f9c)
  [
    "833b20f51352010be61dc380d7cc021cfc5d49e3a58d2cbea32268e80e3f4d81",
    "us-residential-advisory",
    "examples/townhouse.arch",
  ],
  // RM9.21 (was ffe990c0)
  [
    "5ad03b90c848fedd7e243d13a1553bc74f352d1c131de452b87511c48e70c2d1",
    "us-residential-advisory",
    "examples/transit-hall.arch",
  ],
  // RM9.21 (was 2150b261)
  [
    "93ac2e0f3d6d9671cdbb513f2313c739954cf063db9032cbafa064220cbfc2fa",
    "us-residential-advisory",
    "examples/turning-stair.arch",
  ],
  // RM9.21 (was e27e1feb)
  [
    "e64e490c14c87bcd374e199bfbcb5125dedc0e1081f8a36e2df216d0658bf720",
    "us-residential-advisory",
    "examples/two-bed.arch",
  ],
  // RM9.21 (was 3b47ce16)
  [
    "a01fab57b55185525279da440e81db967ce0f03a56b26886d9024345bf0c25bd",
    "us-residential-advisory",
    "examples/two-storey.arch",
  ],
  // RM9.21 (was 363ac596)
  [
    "73e781381a4d77e288de2ec13b84010eef40e01bb3ac4f784b9b96b802403938",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.arch",
  ],
  // RM9.21 (was 363ac596)
  [
    "73e781381a4d77e288de2ec13b84010eef40e01bb3ac4f784b9b96b802403938",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.clean.arch",
  ],
  // RM9.21 (was ef041738)
  [
    "c34a6cd2734c2c9da3766e7437ffe3f5ef87c2cbd0d55122219679c16c0bcc6c",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.arch",
  ],
  // RM9.21 (was 797da74a)
  [
    "40ff96c48f7e78b2aee33e04c21803559b04a0336ea4b1bdc9c35397d0688c1f",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.clean.arch",
  ],
  // RM9.21 (was 41f00f74)
  [
    "00a1384ec9a94e311181b87946740ce60d4d9c9f0fe40d363492c21fd1a8655c",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.arch",
  ],
  // RM9.21 (was 324b990d)
  [
    "b642e061a88539de5ecac90d39fa50647949252082763bed0c27c5caf4492736",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.clean.arch",
  ],
  // RM9.21 (was 29608b2a)
  [
    "d2b87bc4dc5df4ede77399eb78da90c38b8ac3fcdc586cbff88b3332ce8926d0",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.arch",
  ],
  // RM9.21 (was f14a87b0)
  [
    "0289dc5395e937fec7114da73d5d14cb975cafc3a649be54d71c6e9e98c15522",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.clean.arch",
  ],
  // RM9.21 (was 02a64bc8)
  [
    "a90daf44e2d934696db4b80c5294d0b8a31cc0a86ab0b122ac3c6915b8f2eaa4",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.arch",
  ],
  // RM9.21 (was 934b57c1)
  [
    "39c2b556f4e8fbb976fe91e5d2482fae7e88751260fcf9dc1341a1a2ef5b3ce6",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.clean.arch",
  ],
  // RM9.21 (was 303844b1)
  [
    "47e9ee65b43175ff2644424f36596bfe65bd77b8e636e797d3c08da077601f8a",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.arch",
  ],
  // RM9.21 (was f783ebfd)
  [
    "30b77997002e708c152fd5ab66e4e9f6efeaf27d59cb7870bb755a13255820de",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.clean.arch",
  ],
  // RM9.21 (was 9674edcd)
  [
    "cd52e270964ed0f14c59efe776d57d53616f290452ace4c0dfde3023e5e22a89",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.arch",
  ],
  // RM9.21 (was 049510ef)
  [
    "89cb19afb8b08b09dd7c103e1e21abc282073ede46cabc230f76c0c2f520589b",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.clean.arch",
  ],
  // RM9.21 (was afabc13f)
  [
    "865cd3897cd400ff8f15891fef7cf4e5eb9f810d000a11ca6517e775e0d83c47",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.arch",
  ],
  // RM9.21 (was e9b667fe)
  [
    "1052ad9f5c74c6c78d4a85a6dddb3d24d8a711cff70cd92ae87b08d44ee03581",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.clean.arch",
  ],
  // RM9.21 (was b1ce3b09)
  [
    "15ccf6754ca721ef02631820199b2d984ed68098b5ab0a8fb339525c39dc3a19",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.arch",
  ],
  // RM9.21 (was 3a205103)
  [
    "766bdc9ed5d31e1cc140769fc14fda58c11f2ab2d69919a65b0c437b86f2dd14",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.clean.arch",
  ],
  // RM9.21 (was 28ea5b68)
  [
    "d6700478cbe1188345f07b34231c01862a2741922b0b25972e8b608da68489c7",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.arch",
  ],
  // RM9.21 (was 1c63e58e)
  [
    "538c3d424c23047f779c5643277541e723a2e4510b6c3c06e216ea27e8da7808",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.clean.arch",
  ],
  // RM9.21 (was 8248a06a)
  [
    "811769602e32d1247a201a825d45bfc295e973a5aa818900163981f8ef9c51ba",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.arch",
  ],
  // RM9.21 (was dd736e9e)
  [
    "4170e12e519d8c9c835186e289c5396c8750fe126309aa170f6b9428015c958e",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.clean.arch",
  ],
  // RM9.21 (was ee2a5c56)
  [
    "a73109af18e8584bc0b5a2a8313eff32da0553e4722d968971a9680045009402",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.arch",
  ],
  // RM9.21 (was 76ef0497)
  [
    "97a15c72b2999d48b206d8df89827a3d27748625b1c0afbd12ec4ed6d157518b",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.clean.arch",
  ],
  // RM9.21 (was 0a5f32f5)
  [
    "f1e011b643c95a62df7d46a274aef7ad6af90d987c0e3279fdbc035e8a17f904",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.arch",
  ],
  // RM9.21 (was 2d79b97d)
  [
    "af77269e6f1ef72dbbe3d2642e15afe0ecdf59dacc17e6bb1314e8d605a048b1",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.clean.arch",
  ],
  // RM9.21 (was 87f482ac)
  [
    "f626611ffe6d80c4196fbd32ffd61b5b1cc6c841d5a14342afaa8a3625be5caf",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.arch",
  ],
  // RM9.21 (was de8e0010)
  [
    "6b66fa88e3e8d0e9f6558904aef420fb55c1a1c2ea70b1a3d331bfd95d638751",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.clean.arch",
  ],
  // RM9.21 (was c5627569)
  [
    "b7bbf642eb4385108202a4bdaddb04e5c39417aec52dd1a609854828b5e574bc",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.arch",
  ],
  // RM9.21 (was 0dffff89)
  [
    "da5f00937bc388c0b789ea89b6ef3f257b1c675e86427c2cc097ac3a8e458760",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.clean.arch",
  ],
  // RM9.21 (was b459354b)
  [
    "b8f1b6207ea3c491edb94cbf66a4dba580f4ff0c7ad6e0047c7dc848e9a42171",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.arch",
  ],
  // RM9.21 (was b459354b)
  [
    "b8f1b6207ea3c491edb94cbf66a4dba580f4ff0c7ad6e0047c7dc848e9a42171",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.clean.arch",
  ],
  // RM9.21 (was 44efc9f5)
  [
    "9bf4887d9ce7de9ef964405be2f86bc0e80397b62cd2ab850574e919a41c0930",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.arch",
  ],
  // RM9.21 (was 5770282b)
  [
    "f6a0aa68dea4be14479dc6fb2e4a622085fd2194361feceef86c4330999b4226",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.clean.arch",
  ],
  // RM9.21 (was d64126ca)
  [
    "4ea2a8e114bc00f84fea1f8a0d80df41f0825f83388f488c6bd8b09700d919aa",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.arch",
  ],
  // RM9.21 (was 4e954258)
  [
    "6f0607a83d88d4cdebb61b82541f71125bdbcabd35ec2ce10d5bc10d82a4cbf7",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.clean.arch",
  ],
  // RM9.21 (was 0107496d)
  [
    "cbd2e153cc95a6b0c8b5fe8b0280fdeb893e5a6d2a7fd38f0668141812e3b8fb",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.arch",
  ],
  // RM9.21 (was 72c269c4)
  [
    "1db4c8e06a879e721da9f0aca75e1598da4c135d9bbfdee443b1b218c1485bf5",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.clean.arch",
  ],
  // RM9.21 (was 07f951c5)
  [
    "35c44aec22b5c8634139ca2722040fdc05beed0344afb260e2e5fbbd401a934e",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.arch",
  ],
  // RM9.21 (was 455caa18)
  [
    "ac032c4053416724e854823e752aa00954976b1d0d545e9291df09547e3ef502",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.clean.arch",
  ],
  // RM9.21 (was d1ffec7c)
  [
    "111942cdcfd99a950b04c93262e014efa8451814b9f08525ca113db1a5b6515c",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.arch",
  ],
  // RM9.21 (was 933e9126)
  [
    "8573fe6e4dfdb0e58cf53e933620d463f6ff97d1c8868151fdce4e155b7cb6b6",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.clean.arch",
  ],
  // RM9.21 (was 6e99a8ef)
  [
    "1a9a451f5ad40b2a228f6f25f45e532cb8bb3931da278050e221628d66602a7a",
    "us-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.arch",
  ],
  // RM9.21 (was f4164964)
  [
    "a21608e3358842b1121100bdaadfca7ecfbbfa16a3494e82e340209b2a37f930",
    "us-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.clean.arch",
  ],
  // RM9.21 (was ad1ee0cd)
  [
    "fbb85bd3451d0144227f581dbdb2703127053bb3f1bd7e707c2bce75a3d8329a",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.arch",
  ],
  // RM9.21 (was effde93e)
  [
    "6a55df7816e4540acede28df31f96c27d2bdca6ce8774572a1fa018bd87faa3f",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.clean.arch",
  ],
  // RM9.21 (was 1f349561)
  [
    "b8eb8ce99ab3dc7b0743f0bc622fcef711183f49bfa633ab5d2490135833ed73",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.arch",
  ],
  // RM9.21 (was c7bd97e5)
  [
    "95f4578aaaecace8b5795cf39d8d2adc4708f1bac0e99596a02e6be2e4ef6320",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.clean.arch",
  ],
  // RM9.21 (was 8cdce8ef)
  [
    "0c9074371dc7f17d9d688091bd71d00aa7f6744f5e489e5d6249a3aeb2774b34",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.arch",
  ],
  // RM9.21 (was 55634915)
  [
    "5a15844bf5afdfed6e49a74df774b463c628395c388c0e5451dfe60034d5505b",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.clean.arch",
  ],
  // RM9.21 (was 93ac43e2)
  [
    "6664927465eb44e8621929bdf9a5497bda3670ad0baf4f3b6922ba8b916f0849",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.arch",
  ],
  // RM9.21 (was af442aea)
  [
    "de8fd56a72eabb4380718a7f5cb80ac22f59fa5524e32c1ba6fe295b4e1b96a4",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.clean.arch",
  ],
  // RM9.21 (was af442aea)
  [
    "de8fd56a72eabb4380718a7f5cb80ac22f59fa5524e32c1ba6fe295b4e1b96a4",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.arch",
  ],
  // RM9.21 (was af442aea)
  [
    "de8fd56a72eabb4380718a7f5cb80ac22f59fa5524e32c1ba6fe295b4e1b96a4",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.clean.arch",
  ],
  // RM9.21 (was b2b6a3cb)
  [
    "1a046e0f636d6909cf66e6f693d69107a9ba971175dec5d03445e42c9b886bc9",
    "us-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.arch",
  ],
  // RM9.21 (was 5efcd7bd)
  [
    "2ff004ed7739902504ab5b61d1b497940bcbf1285cdc083fb94988a4a7c36121",
    "us-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.clean.arch",
  ],
  // RM9.21 (was bab233ba)
  [
    "cb1a6b5744b4b96f9f96bb564c6c269cfdc2aeadbfb4251898f612256b446713",
    "us-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.arch",
  ],
  // RM9.21 (was 2a7ae8ec)
  [
    "3e9c9b9f771402bb91e4a80a06a6c5f3e2a5b275b9651d8abbeccd35b5fab102",
    "us-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.clean.arch",
  ],
  // RM9.21 (was 9b4c4718)
  [
    "d47a4a625b553b9d2b747503ba31a05d8bf7bfb186b51a9921ef2b7e43709f4c",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.arch",
  ],
  // RM9.21 (was c0675038)
  [
    "681f10304e306967612f765ae7723d3ba49da05fd50b64157288dfdb32ab1b95",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.clean.arch",
  ],
  // RM9.21 (was ee6cfb55)
  [
    "a8e182d16f9a104b54397fb9fe9f58cb73cb9251da8a481fa675bdc7c5f285fa",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.arch",
  ],
  // RM9.21 (was 3aec9214)
  [
    "43375f842a70aba5ee46e63f84676e99f358688bba7f8eaf6f6c894ba7102d86",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.clean.arch",
  ],
  // RM9.21 (was 088fdf79)
  [
    "a0491753b577da6832a46675e8f1bdcda95d5d274aae94b5e181f3fc5880bcd9",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.arch",
  ],
  // RM9.21 (was ca4625fe)
  [
    "d75e305981df86b8333184b1758e9cf89724ad7c8201a215e2096782a56be560",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.clean.arch",
  ],
  // RM9.21 (was f5cb7524)
  [
    "322271f6fd6f1a5d2844d90b1b6edbd7181b90a2be451f031ebfed7f38357e05",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.arch",
  ],
  // RM9.21 (was 59dc47d4)
  [
    "e3b8169f08b4b251eb146fbbf02da3e774ebb2a29e1892052f90ad15fa808c59",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.clean.arch",
  ],
  // RM9.21 (was c1fec755)
  [
    "7a2a359b7fd54c221159a8f4a5fbc709a7c7c4d38365832214162ab0d9804c08",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.arch",
  ],
  // RM9.21 (was 59dc47d4)
  [
    "e3b8169f08b4b251eb146fbbf02da3e774ebb2a29e1892052f90ad15fa808c59",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.clean.arch",
  ],
  // RM9.21 (was 5b5d1d04)
  [
    "5c66e959436897ec5af3cc827ef7f292efca5df587d5a0334cd3b60abc024d0b",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.arch",
  ],
  // RM9.21 (was 59bb526a)
  [
    "ccc9c3f7a14ab599b0f469cc36b71868ea71a6d0964bd83dd4f1490fae45c9ff",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.clean.arch",
  ],
  // RM9.21 (was 783b758f)
  [
    "6f42d387d0a02fd0aec2f610657c59343d7e1da031cdbb3cfeca4bf56b7592c2",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.arch",
  ],
  // RM9.21 (was 9e9a55df)
  [
    "1f89048f3ce37b6fae1abc1b5fdf9e5881958233702452c23e783471eb5e41d4",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.clean.arch",
  ],
  // RM9.21 (was 7da5a523)
  [
    "e8ea1104c4c6b05fa8c46335d4ba5bd6539a40fac4c822a253a61e05f5b47214",
    "us-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.arch",
  ],
  // RM9.21 (was 3d3617de)
  [
    "1cc03b517baa48f837bd74427dfa1ec7ed59c5a191dbe44fa489455973fa6705",
    "us-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.clean.arch",
  ],
  // RM9.21 (was 44fb6529)
  [
    "6fac424558550883ab0f635db2acd61d127b271f43dfa5b928e1c305ce800208",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.arch",
  ],
  // RM9.21 (was 4056a0d1)
  [
    "4016a20c258b6eccec256e52abdce6773619a60a5f8c4ce9f94d1158bcc6ec02",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.clean.arch",
  ],
  // RM9.21 (was f53bdc44)
  [
    "f35153e75dcab726235ace319f3c2339dd828285e233eec685e4f8c033398971",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.arch",
  ],
  // RM9.21 (was 7df664c1)
  [
    "61d3fe148dbdcf36453789b67b2a3c553ae3f1fbe50d2e1a742da7cf1ef69bf8",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.clean.arch",
  ],
  // RM9.21 (was 2606a1a1)
  [
    "25fae1612fd2763b25e8717038b8c8a5dfb815cf37ca6790eb15bb890f35a22f",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.arch",
  ],
  // RM9.21 (was 41aa62ea)
  [
    "843d0c5de6e4b31e14619f774454e75858994784f1fa28d37cf2524cd4baaeed",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.clean.arch",
  ],
  // RM9.21 (was 574b22d1)
  [
    "4484e4e810af5fb24eee34b1930632b4830add0edb38accfdf311433dedc2820",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.arch",
  ],
  // RM9.21 (was 64c08fc5)
  [
    "c5f0744e48dee3532ebb81010d15537cb4470c253af4d86a5c9f45fa510f9292",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.clean.arch",
  ],
  // RM9.21 (was b02a2553)
  [
    "dedbebeee81f80b17bdb9191093f23a5fe935eeb0ea106cd38f9f66f54c4a9e3",
    "us-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.arch",
  ],
  // RM9.21 (was 59dc47d4)
  [
    "e3b8169f08b4b251eb146fbbf02da3e774ebb2a29e1892052f90ad15fa808c59",
    "us-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.clean.arch",
  ],
  // RM9.21 (was d32159b6)
  [
    "612d18d7d71b0412712fc1527b435658075c3299dabe3bf8693c00b5d0d5c2c4",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.arch",
  ],
  // RM9.21 (was b6cf8b29)
  [
    "259c9f12260e0c8703d427db8cbb8a2e2d5f019cca791ce82d0c1aa08e32cd28",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.clean.arch",
  ],
  // RM9.21 (was 23ed9291)
  [
    "238eb5c4ffeab315102e566a84d41475ace56a244716b4841ab83766bcd23393",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.arch",
  ],
  // RM9.21 (was 23ed9291)
  [
    "238eb5c4ffeab315102e566a84d41475ace56a244716b4841ab83766bcd23393",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.clean.arch",
  ],
  // RM9.21 (was ac915b0d)
  [
    "8eb34b421a0eb86a6721827bcee35aadecbf14d8c5d093862c3e6e51fafd7cf4",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.arch",
  ],
  // RM9.21 (was ac915b0d)
  [
    "8eb34b421a0eb86a6721827bcee35aadecbf14d8c5d093862c3e6e51fafd7cf4",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.clean.arch",
  ],
  // RM9.21 (was 9740e741)
  [
    "d4e54601277089f1a0205a5a0022666cc1d2b1e74a6821bc5dc14e1db887b2ff",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.arch",
  ],
  // RM9.21 (was 9740e741)
  [
    "d4e54601277089f1a0205a5a0022666cc1d2b1e74a6821bc5dc14e1db887b2ff",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.clean.arch",
  ],
  // RM9.21 (was 1957a613)
  [
    "aced8e86ef83bf36ff95739000c537fa5bd2bec4a1e0830f34efe10bff73faca",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.arch",
  ],
  // RM9.21 (was 6da54ff5)
  [
    "0052c5d60a591d02c5bba1b5be1fef9a2475723130482f0924619f5dc12b0de6",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.clean.arch",
  ],
  // RM9.21 (was f298146b)
  [
    "33e07a43b2a2e0dd2cc4ea6f99e7363de951292fd66ac4f6da1d3353726c1dd9",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.arch",
  ],
  // RM9.21 (was 0746524d)
  [
    "d09dfa318f81faa1ff3b14f8357e5e5c9b62d3c8f3f9a42c85745050b2c99571",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.clean.arch",
  ],
  // RM9.21 (was 5bc56890)
  [
    "3078b63a728faf7aabf15d840b11e34121e022b786a11f2e52ff4247b1b663fb",
    "us-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.arch",
  ],
  // RM9.21 (was 80d765ce)
  [
    "16140cf9dc455609f0950f28b7ff58bb21fa0b3c232be3f45ab610ef6fe92934",
    "us-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.clean.arch",
  ],
  // RM9.21 (was 70298496)
  [
    "cb6a9ab628182997338c8ac5427488c073e168a4e375f5bdab8d4bdc38ab269c",
    "us-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.arch",
  ],
  // RM9.21 (was 0dc14b90)
  [
    "e73d08db3394502a60cba80d390842425b2c5d1a063e40546c75a6b5b9b9ed4b",
    "us-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.clean.arch",
  ],
  // RM9.21 (was 6760fde6)
  [
    "8213fdde2a77d08a24bb66cae65dfe26d0278abccbec3870a536fe08f0253fbf",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.arch",
  ],
  // RM9.21 (was b119a116)
  [
    "4d8108983e3eaa5aa9a3dd5fdf87952d70e947dd0a71b155ab5f2a69fce9b07f",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.clean.arch",
  ],
  // RM9.21 (was a9d75c96)
  [
    "a5f930f8e0f5fa09f5cee3b2e9278f8a7007524322a04b310cf6d53a94b2b860",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.arch",
  ],
  // RM9.21 (was 802b7a3c)
  [
    "b53681a1a265981e71d17387bdafb2db5d5c3c81ebda7c130ceca1803bef1b1a",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.clean.arch",
  ],
  // RM9.21 (was b9f74580)
  [
    "dd907eefa7c1685c7bd589967f56fcea24834fadaf058d1e8f8fc7a10df09118",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.arch",
  ],
  // RM9.21 (was 881732bf)
  [
    "ccd53c24e52617b79ffd76371907ca1f6e3dd82fd2a44ae15604fa3e63db8b4b",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.clean.arch",
  ],
  // RM9.21 (was ce132198)
  [
    "25c4fee0df577965326ca5c57eb24878a7855db772c26137d4e4b8de76c1beff",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.arch",
  ],
  // RM9.21 (was b5cb22dd)
  [
    "481f0e4325a9cca863c519e1d0f6b4dc01713ed826a719c9c71d57496970cfe2",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.clean.arch",
  ],
  // RM9.21 (was a3be1d73)
  [
    "37f66a13132cd6bb9e3d718ab8eff3311ac564d9540884f7e746dca46a6ebade",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.arch",
  ],
  // RM9.21 (was f59f585f)
  [
    "8910f5f921db876781294cfe7e518a1c0ff55e475edaa78adcc900b99353d3ad",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.clean.arch",
  ],
  // RM9.21 (was 81e8ad54)
  [
    "f4bf9a84a1538ae0136eb08076458a6599378e3cb2dc298414e285862ff4db5b",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.arch",
  ],
  // RM9.21 (was fdcb9bf7)
  [
    "624d9213ab96c95e73e1ae92084074dcaa1067b3f09c72ec8e3438816f8bd999",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.clean.arch",
  ],
  // RM9.21 (was a71fada0)
  [
    "39cb43c4e87fb899f7c38fffded69580b96a242e551addf4fff7d28452c93e42",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.arch",
  ],
  // RM9.21 (was 021174d7)
  [
    "f563c0bbfb35ebf1237f2b0fad429c17dc2139ef598afeadc63a03de00b9d408",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.clean.arch",
  ],
  // RM9.21 (was 2ed86701)
  [
    "7c16ce470fc79b7fc3c61f677e3361dd1fa43787051b847073f05831cf70c4ca",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.arch",
  ],
  // RM9.21 (was f4d5e8e3)
  [
    "e9f75ed8ffda20de28c92b74662398e52cc6814f03cbf65ea0924c3b3a490a2b",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.clean.arch",
  ],
  // RM9.21 (was c13c3cc9)
  [
    "de9cba5791f5387ca051b8b3c16bb2e193d6973b1cfbccbed76b7ee2c35f3f06",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.arch",
  ],
  // RM9.21 (was 56b73cf8)
  [
    "e712ffef8f3b51eb09fa0ef1adcca01bd640130ef1f202d9c40d71b0c3f1a8c6",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.clean.arch",
  ],
  // RM9.21 (was 0039c2da)
  [
    "b7b514a4470c1a9baab2388643e839fbad72300d8f9609d283394336649801a2",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.arch",
  ],
  // RM9.21 (was 906e4a85)
  [
    "a083e98054191927d12242c841fd6183adb3621b742cf4e8b3b9de02079486fb",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.clean.arch",
  ],
  // RM9.21 (was f285c68d)
  [
    "a5ecf6805f6f4bcd83920c80b1a4b0dec3862d01c44fb62f0f81cbc6cab11eb8",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.arch",
  ],
  // RM9.21 (was d5e0d623)
  [
    "08b776487cbcf02872c28cbddff2992441927d26740c8af1275b6f1bee8cff97",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.clean.arch",
  ],
  // RM9.21 (was 363ac596)
  [
    "73e781381a4d77e288de2ec13b84010eef40e01bb3ac4f784b9b96b802403938",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.arch",
  ],
  // RM9.21 (was f64730a0)
  [
    "61bb0b6bbf4b59f8c6bf9d20613662a2fd6aeee8615b848320d17a0beef5e659",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.clean.arch",
  ],
  // RM9.21 (was 0bc98ede)
  [
    "96363c8e95571af3992e0a408b0d731f42b726c3414a1e76e55ef453b0aeb750",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.arch",
  ],
  // RM9.21 (was 05dd7403)
  [
    "69d2f2ccdaf0fd6ff581a49571af64c18968e1bcaca5da6ee0ecd89dd3b7ad17",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.clean.arch",
  ],
  // RM9.21 (was 0d98b108)
  [
    "85c20dd017ae41b47dd5386ede8b7a35393e1aa94c2c9526b797825fb7dbc16e",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.arch",
  ],
  // RM9.21 (was a28cb4ee)
  [
    "b15d2b72b03d5afc3214606fb83625258ae0bd095e21b914e431eaec94c837d7",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.clean.arch",
  ],
  // RM9.21 (was aba0c203)
  [
    "d2729ecfd571340e6d3447fc9d1817fce83a08419209df6d2809ad51c5f95249",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.arch",
  ],
  // RM9.21 (was 444131d4)
  [
    "b0df9bf9f4e4f3bd16c0c291b5d66fa677f3148de26fa0b433af782adca1d713",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.clean.arch",
  ],
  // RM9.21 (was a9a6da85)
  [
    "d55e19542c53e25ceb332c53353439ec316c06fc8ab627a863c60a07a1894f16",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.arch",
  ],
  // RM9.21 (was 173fc286)
  [
    "78e72ea7a9765b3af776bb617734f9e6f744c125fe26ee4a497e7c1f1f4294a3",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.clean.arch",
  ],
  // RM9.21 (was b2c0b026)
  [
    "d49f5eb3c05fcb2b640fd0f6cffe60cdc799ff537bd88b254a0a9239a8987470",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.arch",
  ],
  // RM9.21 (was e43b4379)
  [
    "f71323e35221f7f7ace4249d625a1b756bfdca58d6da9b6568608b3ce8116b53",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.clean.arch",
  ],
  // RM9.21 (was a4b45ca5)
  [
    "2cfa18ef64519dfd56bdb0994fe252e46af54be184a71b74bbf3f19e32b61213",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.arch",
  ],
  // RM9.21 (was 619f08d9)
  [
    "fb5f577a58a42fd37644c2eda2b624e1edac91b4bf355f1a9c228ba4f3e3f706",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.clean.arch",
  ],
  // RM9.21 (was 6d4d8dd6)
  [
    "a9c5b4360e6f1b916c09ef24b65814f013645fe0baf70db02806ff40b0bc8ccb",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.arch",
  ],
  // RM9.21 (was aa75da7f)
  [
    "b6c26a43053d7d7d4226d125198f009a1ab2f440f27ffae191454f7e06c4a3bf",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.clean.arch",
  ],
  // RM9.21 (was 494697d1)
  [
    "5b2866717863449198a40e45e448955a73d9a30fca11acf7c8b885e001a7c7b6",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.arch",
  ],
  // RM9.21 (was 532441e2)
  [
    "6db43d56c4c27e3a8a08031cb1ad142f13f8d05aad1b2135d5d32ee328437c5b",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.clean.arch",
  ],
  // RM9.21 (was 9bdb2831)
  [
    "4a4335e7c3eb1b39b9a113ed40927ae80f1b2caecd1a2f102877bd3897daa465",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.arch",
  ],
  // RM9.21 (was 8ccd42b1)
  [
    "12e95c9b41a6cca787ff5c6c9d5038435de7361e8e355173a2c9999bb8c2a3ed",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.clean.arch",
  ],
  // RM9.21 (was a031f4ab)
  [
    "26d67cfd7c05a3b97953ec9f2d7094e324cc48c711626e81268f17516cd187d1",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.arch",
  ],
  // RM9.21 (was 59e3a74f)
  [
    "dcacc4a3ca31aacda648c8887bc8f7d86cfb3c7ab42976e6eafc60880ba64261",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was 6db50984)
  [
    "a6b3aa4eac2f2a2e6443769e8ddc0454f8822790cc9d1880bea365de6540e561",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.arch",
  ],
  // RM9.21 (was c4376de7)
  [
    "262090a7f837c47d6fe281793c512c57fec6c4766036d2c51ac897ea72acfea9",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.clean.arch",
  ],
  // RM9.21 (was 19f26a5a)
  [
    "96c89f1d81e6e8f17c58d030514965cb93ff5809d7ae4c4445b27cdb478af211",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.arch",
  ],
  // RM9.21 (was 1a2b7cb0)
  [
    "676c8f5337bcc18b7758c0e7191f1a3319342100135ccaf75b966db45ce5168b",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.clean.arch",
  ],
  // RM9.21 (was 0272a4c7)
  [
    "7f6da0cd6f0954f8938ff17c23d6600e83880b0b9a7479233429b858e01f83f6",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.arch",
  ],
  // RM9.21 (was 0fd5031f)
  [
    "ff52f87ba0ce659c4d4cb1963cf69937e4fea67618f08c0ac4d370fcfb02c700",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.clean.arch",
  ],
  // RM9.21 (was 8d53abb7)
  [
    "08df53aee1aed7f25e717387ca6a4c771ec83e28b96cc85a774cb27d38c87488",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.arch",
  ],
  // RM9.21 (was b8386d00)
  [
    "8255f2da095dda386774d98b584fada50c6b68a1847ec460c7c00f3f2eba48da",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.clean.arch",
  ],
  // RM9.21 (was 74b3c2f3)
  [
    "45a96ecb95bf1b98c1a571af925af9b332f2bf0cd9b9d1e1e99abc00d9d04bf1",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.arch",
  ],
  // RM9.21 (was 740e25d3)
  [
    "6bba33d294737fed89f4fdcec3e204120d6d0c6c3eefd3d669aa96ff1f7a9fda",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.clean.arch",
  ],
  // RM9.21 (was be1496e5)
  [
    "e3bf044430c24f722e7a318dfbae07248c2455a5c93aa43866fd3a25f4c93b2b",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.arch",
  ],
  // RM9.21 (was d5cde367)
  [
    "7f6faddd1339045e8daa11fee7fc51cf24aebdc225cd108bb388aa8b0a2b6fb3",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.clean.arch",
  ],
  // RM9.21 (was 38c8390b)
  [
    "f4dfdb805253bdfac99673aa0e46340cc88ac6c9bcce5707a56686f220db8829",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.arch",
  ],
  // RM9.21 (was f8907743)
  [
    "e1baa6f981f38921765a10ae66459a431b64567849d70e1f4e8a14f8a67c2cfa",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.clean.arch",
  ],
  // RM9.21 (was e6b1e074)
  [
    "7f384abeded4fa3329f88de31549e22f76e63c0dc853aad131f7426a9dfc7d15",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.arch",
  ],
  // RM9.21 (was 95d6b27e)
  [
    "c597120d31396d35d5cc3710ef36b671396352bdcf651313f6b1aa9087a0f8d7",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.clean.arch",
  ],
  // RM9.21 (was 093a4b25)
  [
    "014392916572efc6f1b88a904984830b766649f723723cf07ecb5a10806aa76f",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.arch",
  ],
  // RM9.21 (was f8907743)
  [
    "e1baa6f981f38921765a10ae66459a431b64567849d70e1f4e8a14f8a67c2cfa",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.clean.arch",
  ],
  // RM9.21 (was 5aa8ab9e)
  [
    "0b91767a8916cc3b0bf8308208cea81660acb0cabdf667a745bf0343b5441ef0",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.arch",
  ],
  // RM9.21 (was c207a369)
  [
    "4c2776fc1ada14af3d46c5e23198d9dcd599cb2fbad403bac42837fa08e2adef",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.clean.arch",
  ],
  // RM9.21 (was c9934a89)
  [
    "4b96c6d5b002cdf27775e66e87db97f02acfd273c4043f8ab3cd913ce29e8f5d",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.arch",
  ],
  // RM9.21 (was de5e6dc6)
  [
    "71cfd7d55b8186696f1a0d02256465e169c2d75c9fb0fc85257d5a867274f577",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.clean.arch",
  ],
  // RM9.21 (was 5b88cd74)
  [
    "f73016ef43892d71a44d0429de637ea77b4d5369a5b740405623e3d77cc94a0d",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.arch",
  ],
  // RM9.21 (was f8907743)
  [
    "e1baa6f981f38921765a10ae66459a431b64567849d70e1f4e8a14f8a67c2cfa",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.clean.arch",
  ],
  // RM9.21 (was c61a3768)
  [
    "06da73aab2eb08b037e32086cc1dcf8ecea334e0c424d29abb842ce74c0191dd",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.arch",
  ],
  // RM9.21 (was 0210424c)
  [
    "d5ab43d1b1a60247bafecd9a51438c3de67dbe4200e344eff940de02e6e2393d",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.clean.arch",
  ],
  // RM9.21 (was 0b0366c3)
  [
    "72a3d6c3a221834a647ece14e42ff0a363c85e82dd533c8be58f6a8d9c55a90a",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.arch",
  ],
  // RM9.21 (was 57f97bf7)
  [
    "64d979bf4385b2b033b81828ce842177eddc36ac4866d21845150664896f773d",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  ],
  // RM9.21 (was 99bab858)
  [
    "27e78289b6cdc464292db3a8659a8432a291fe7a150d366a80b7c274a9559bce",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.arch",
  ],
  // RM9.21 (was d5350ae3)
  [
    "f2447089ef7eb44655f7061bf018d0e9745fb87fde8ae658791d1851cec7e7a5",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  ],
  // RM9.21 (was 01e6a1ac)
  [
    "f1ca566ad9b16d94d0bdda19348591b7e8faaf1ff80f1b5f35b965f3ad195a6e",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  ],
  // RM9.21 (was 02bd3c0b)
  [
    "abdf9390453269dd2a96e420f48b7f58f9ba715eb2b63d0d2658210fed8a491f",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.clean.arch",
  ],
  // RM9.21 (was e7666da1)
  [
    "1cc365f587cedb3d2e33de8605d88c47909f8a2599f80eb05d320149b9a4b54a",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.arch",
  ],
  // RM9.21 (was 59dc47d4)
  [
    "e3b8169f08b4b251eb146fbbf02da3e774ebb2a29e1892052f90ad15fa808c59",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.clean.arch",
  ],
  // RM9.21 (was 1b488912)
  [
    "39d28c16edddfe5366f23818a8535a7c2404da6a4ac934d551a747f9d73ccaf1",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.arch",
  ],
  // RM9.21 (was b3bf9b08)
  [
    "2672cb8b50af8225e1db0092257b9060fbdad93453e0c7bdff7dc7831ad0a8c3",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.clean.arch",
  ],
  // RM9.21 (was a7570171)
  [
    "9771d64f1713e4463437d2d2779c9241bc280f49432077e83b472167e75bbfbe",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.arch",
  ],
  // RM9.21 (was 816609de)
  [
    "6f84fc9e36081645f3fee1b8f8c1b67f13bf9d7e87f49e58dac07a34c8bbb66d",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.clean.arch",
  ],
  // RM9.21 (was 27345e0e)
  [
    "ccf08d6797cbf1cb5494c31ed9ad8f0e4c569d39a8bd46c5faf5b92007ebc20a",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.arch",
  ],
  // RM9.21 (was b5636705)
  [
    "66fc84645db559ebb54e86cf83701a132e259b8c0dbdbafd4353fd31d040277f",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.clean.arch",
  ],
  // RM9.21 (was 50ea42fa)
  [
    "fbcd21933830310f0989d72b7419d63616874c037b46c535f0e33efabfa82cc6",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch",
  ],
  // RM9.21 (was b3bf9b08)
  [
    "2672cb8b50af8225e1db0092257b9060fbdad93453e0c7bdff7dc7831ad0a8c3",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch",
  ],
  // RM9.21 (was c75b5273)
  [
    "f7868b2a12d53f6be86f9c2207ef901e99d01f9ff7547535fe132293cfe8a998",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.arch",
  ],
  // RM9.21 (was b9e6d5fb)
  [
    "3f2d7749f6b338d8e5d9b2efc88d02c8b914a8106aa958c5718f50939d6ef4e2",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  ],
  // RM9.21 (was a027688f)
  [
    "10c1489e690d5d03bc89c1346424e6416556a3328e02b055429086f7e1d2ce89",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  ],
  // RM9.21 (was 675efb6c)
  [
    "49361238be933d6d5a9457e63e96d257cffe0b4a8dd1864b2d47841eee3bbbc8",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  ],
  // RM9.21 (was 6400bab0)
  [
    "24b139b5df5fce6f8186f113e5987f7f33c4e6eb66e5b3e7234881d82a239b7f",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.arch",
  ],
  // RM9.21 (was 8147c38a)
  [
    "b2d14eb898d57b44c960218ac0cf89f9ad71f194dadd8de4c3e25f1dc996b45b",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  ],
  // RM9.21 (was 0a12fcd9)
  [
    "bd5241cd2b757924822a3c6a87ca3befc944324c339a2d9a6635c24596a72e8b",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  ],
  // RM9.21 (was 84115946)
  [
    "a3de2b70708b88aa69d8f2db450d3d00ca4803eb7d6eff1c0af87c702380c203",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  ],
  // RM9.21 (was e9318466)
  [
    "8976578bf11aa6840c7ebab4af8dccffd2fc1864b4cea338058f08fba51819a2",
    "us-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.arch",
  ],
  // RM9.21 (was eaf96e97)
  [
    "cee704e33c522b37e9dc39b5aeb9542b06f77b0c8af33eb2421ad7bbf63becf6",
    "us-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.good.arch",
  ],
  // RM9.21 (was 98cd4935)
  [
    "037ca75a917f0ac5175a1fb1fc6e5793e067024f9dfbd5646d0df0f308fd86fd",
    "us-residential-advisory",
    "test/taste-corpus/r12-single-aspect.arch",
  ],
  // RM9.21 (was fc9b0b0e)
  [
    "ee106fb4d123090b821db3fa2b84b5d5dc7e444b91f4936799874e06e2890c0c",
    "us-residential-advisory",
    "test/taste-corpus/r12-single-aspect.good.arch",
  ],
  // RM9.21 (was a684d90f)
  [
    "3ad8732c82470342858350bdc694980e24d39087f1a1106c0cf4d82024783544",
    "us-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.arch",
  ],
  // RM9.21 (was f26e2381)
  [
    "1eab21aadc46c61ec253eda780ee0e401d0989beecac25761a371e090a7dc5e0",
    "us-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.good.arch",
  ],
  // RM9.21 (was 79cbc113)
  [
    "09045a4295259ff930371d183cf0b78b3753b9dafdde96c953a12c9aac8b7531",
    "us-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.arch",
  ],
  // RM9.21 (was 35722c61)
  [
    "213b813e6a13b325ff7960c6bc8be5a04aace69117efb646efb69bdc7d1f1644",
    "us-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.good.arch",
  ],
  // RM9.21 (was c05ba9f8)
  [
    "7f39eb6d89575f1879ba93c76b7d6c37cc9f2194d2ca22f99ffd16634f4833df",
    "us-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.arch",
  ],
  // RM9.21 (was 8007cfe2)
  [
    "382e0bd0a4dcbaed6a1938cf3a94540272e77743e9f5469e52c77c0ea61811df",
    "us-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.good.arch",
  ],
  // RM9.21 (was d81c23ac)
  [
    "83cdd56c186f53f3ee7126307d8d72a46956882d3cd39491f87d2976432765dc",
    "us-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.arch",
  ],
  // RM9.21 (was ba6f1d02)
  [
    "3934c23153843356ccad9ee851592b5f12073c153752a58d2aa138c00645283d",
    "us-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.good.arch",
  ],
  // RM9.21 (was 1649bb9e)
  [
    "4026b67a536d393a5d9da9bd6137ca9ad336a723cd9f4e34dd4e16baf5193feb",
    "us-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.arch",
  ],
  // RM9.21 (was b1e8ff42)
  [
    "79b75adc440d0beb80a281e4e1df46dc79fc734ebe144566347ea60d1d7da15a",
    "us-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.good.arch",
  ],
  // RM9.21 (was 99219aa6)
  [
    "ed14a4ac59c2f4a3c321f6873e7f9379aefb3789bbd09c6b441073489706d7c3",
    "us-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.arch",
  ],
  // RM9.21 (was 142d8db1)
  [
    "720f029a1445e7ddb9d9ec688ef16224d10056926adf4105798cad79e33e60b1",
    "us-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.good.arch",
  ],
  // RM9.21 (was b2bbc27f)
  [
    "9fe96818eddaf3b828eb84ee1d26fd5cf44429f1f99dfb70d15cad12bfcdadb5",
    "us-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.arch",
  ],
  // RM9.21 (was 386793c4)
  [
    "bb54ebb6e41a3f1c7063e881cb5320e840fb169145b649ca1c9355d12f9c3291",
    "us-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.good.arch",
  ],
  // RM9.21 (was 2e477f55)
  [
    "e22e2100b26b085b3f665a95e7c090c7091178d8efb14482c1a2cfdf81c97485",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.arch",
  ],
  // RM9.21 (was 4e141605)
  [
    "26c4fb03554500556835aea6b8f22d2627a82e3319ed631a096f3602950bf10d",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.good.arch",
  ],
  // RM9.21 (was 95389045)
  [
    "fb3540296c7bad2a528804c9bc6920ca13c9daad73d448667bc1443c4f56018a",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-living.arch",
  ],
  // RM9.21 (was e1846187)
  [
    "a36f522eab8cac5de7d1024977cfd28d5bede70c6602f9a1b0b801fb503d98f5",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-living.good.arch",
  ],
  // RM9.21 (new row)
  [
    "26c4fb03554500556835aea6b8f22d2627a82e3319ed631a096f3602950bf10d",
    "us-residential-advisory",
    "test/taste-corpus/r39-equal-bedrooms.arch",
  ],
  // RM9.21 (new row)
  [
    "c26d0ef27cc8c5b6eb92e97ad98ebc6f46379c06da0d58cf7922394569845052",
    "us-residential-advisory",
    "test/taste-corpus/r39-equal-bedrooms.good.arch",
  ],
  // RM9.21 (new row)
  [
    "5fe6c037ca3df9c349a75c65f793cc5205b605d293123fce87dc256dd2cfdc2a",
    "us-residential-advisory",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.arch",
  ],
  // RM9.21 (new row)
  [
    "a6201a6df080edfa86d90d4ae8910fccf8b96f184448b1dfc9318af7770ce9b8",
    "us-residential-advisory",
    "test/taste-corpus/r39-two-largest-bedrooms-equal.good.arch",
  ],
  // RM9.21 (was ec1272a1)
  [
    "743ddbb9f14d2a18ba19060ca7433e2bfe83ab22f4513fa811235725c75efd72",
    "us-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.arch",
  ],
  // RM9.21 (was 52753db0)
  [
    "7955568c88996ece9553ab98739a095a1794f9baf11e6aae22aeef4274503b83",
    "us-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.good.arch",
  ],
  // RM9.21 (was 87215ea2)
  [
    "2454fb2efdc5e5308b5f0bcafceb8ba03cc41c60b527d7120909d0c2c7f12cb9",
    "us-residential-advisory",
    "test/taste-corpus/r7-small-window.arch",
  ],
  // RM9.21 (was 2c77b8fe)
  [
    "2ad0287fac391878f53505245469cd73db26da8e92051cc30d37dd19d8b9bc57",
    "us-residential-advisory",
    "test/taste-corpus/r7-small-window.good.arch",
  ],
  // RM9.21 (was 411bb0a0)
  [
    "df2c64ba88d06a4b9d6abd2af17f654810317c1e5a5ce5e45b84178e0e8fe2e5",
    "us-residential-advisory",
    "test/taste-corpus/r9-long-bedroom.arch",
  ],
  // RM9.21 (was a5e84691)
  [
    "9c54487e870b6f28f22fcfc7fca74c04a8b04821435bf804949826878530aaa8",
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
