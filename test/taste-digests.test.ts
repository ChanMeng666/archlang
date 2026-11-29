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
 */

import { describe, expect, it } from "vitest";
import { LINT_PROFILES, lint, TASTE_PROFILE_NAMES, TASTE_PROFILES, taste } from "../src/index.js";
import { TASTE_SOURCES, TASTE_WORLD, tasteDigest } from "./helpers/taste-sources.js";

/** The taste profile pinned by an equivalence law instead of a block (see the header). */
const UK_INHERITS = "uk-residential-advisory";

const TABLE: ReadonlyArray<[string, string, string]> = [
  // RM9.20 (was bd7fb87d)
  ["68bec9aea9671006b1f61a0c29c64feb41a83e6c93ea3607e20155ec313df080", "generic", "examples/accessible.arch"],
  // RM9.20 (was d9e94e09)
  ["921bfeb2eeddfef398e0720020acb794508b32bbbe483e4060ef9a2d15efad05", "generic", "examples/aquarium.arch"],
  // RM9.20 (was c1d3b5ed)
  ["a27b184dae4a33f41101d4a54b5e519639900fad8dfe53ee7fc8d3f0a1c8775b", "generic", "examples/attached.arch"],
  // RM9.20 (was de4cb2f5)
  ["cdef3b5dccdfec2405eb35d160bb9ea41a97988b333efab338bd6df799e2663d", "generic", "examples/bungalow.arch"],
  // RM9.20 (was 8cf4e3be)
  ["93695190d50e56005fc6aaba0d791fc45e21bc44b0c99d6357304944306be2d4", "generic", "examples/classroom-block.arch"],
  // RM9.20 (was bf048e17)
  ["3bd8e2b6328ef6520aa1d5d79f5b8d616214c32eedce5287d0bf653cda96a4d7", "generic", "examples/clinic.arch"],
  // RM9.20 (was eaf43630)
  ["b4f029cbc644b5ad8aafb1eb19cf8db8e49235876a7b72bdcb87e9a7e4481a3e", "generic", "examples/corner-cafe.arch"],
  // RM9.20 (was a5a0949f)
  ["4608a8e2cc02bd9feb6d10a28424efca020cbce6e12cc226b7f055ce22629978", "generic", "examples/courtyard-family.arch"],
  // RM9.20 (was 9cdb8f33)
  ["bf7e7dccd1434c98843111f9db5f034fed79e4606c7308f12f06f1eff71d0635", "generic", "examples/courtyard-house.arch"],
  // RM9.20 (was 0aa2beb6)
  ["4129a5ea430934b8bb51def738557956236e1ba3d374373b5eaf30c6ee01a86a", "generic", "examples/furnished-flat.arch"],
  // RM9.20 (was cc6ee1c6)
  ["a990cccbef36b852ecd9a45f6cd655329ec9465e62ccb3ad553ec23683d786de", "generic", "examples/gallery-l.arch"],
  // RM9.20 (was 0f105e30)
  ["a68e8620ef521eb3bd8c2167aa2cec15c415b057dc2db3f73a33b95fb961f733", "generic", "examples/garden-house.arch"],
  // RM9.20 (was b4f76de2)
  ["d4a2e59032c1f8777b2bc57af580a71f7f53fb0ecfb9a86301e224c5631903fc", "generic", "examples/garden-loft.arch"],
  // RM9.20 (was 67ba40b4)
  ["c5be8c8f0f0a8890b22bcc141a51e39df3507ddf9cd38522b921a476ca100c8c", "generic", "examples/hexagon-pavilion.arch"],
  // RM9.20 (was e15f6aa5)
  ["bf52c1d6f5da1b6446bd4f74ccfe6c4d37fa51fcec034e310382979f40819f67", "generic", "examples/hillside-villa.arch"],
  // RM9.20 (was ea7fb2fd)
  ["c3ef0fdc542df4bc3966cb288b39f459a13bda89708d861864c544e96cd8f652", "generic", "examples/imports.arch"],
  // RM9.20 (was 7029e5fb)
  ["6773eab898616cb26f2a7f96f8f35631fbeb83a78fd9360e05be456b17c93dbf", "generic", "examples/knob-flat.arch"],
  // RM9.20 (was 286b0e8c)
  ["c523d09f455047bc3a1b1de9d64e5d2c1fb8a6038cfa496b22feb1ea30b262bc", "generic", "examples/laneway-house.arch"],
  // RM9.20 (was 0f6f7d73)
  ["7f671ad42def461e27b1c47f48914ff6e2f977af6e3be6593fa0101b9161383e", "generic", "examples/library.arch"],
  // RM9.20 (was dd7bc097)
  ["9c4a6d647e230d1f4628c8606c6eedb0f0ece795c77547909d0ad214433f8b3d", "generic", "examples/materials.arch"],
  // RM9.20 (was d4939dcb)
  ["1213255e090f6d16d711e46aa14762042cd4ef8185878c8b6658de32e808b7a0", "generic", "examples/museum-wing.arch"],
  // RM9.20 (was 156949f7)
  ["58b3149e1ba63d5f6fbbdc4eabcb4ff25bfee8bf257652455e2751450c2364fe", "generic", "examples/museum-wings.arch"],
  // RM9.20 (was 118dd711)
  ["74039a4c16909047468c8ede9f9f87b00097946d6f394ca9615f3b95701f60c8", "generic", "examples/museum.arch"],
  // RM9.20 (was 5af3c84f)
  ["40d6ca43735570ca398dbe66f22f2aef6ef2758e7182e1b6c64f31d84578b13a", "generic", "examples/one-room.arch"],
  // RM9.20 (was b1abede6)
  ["8df92ca434b7faf8f30c3dffbac2b717377501390a086f6577d6db56677ded80", "generic", "examples/parametric.arch"],
  // RM9.20 (was 2e4231eb)
  ["d97f27e02bbd169575c0222503d3cbb0991a94d4812b60fb8f523694ff642ff1", "generic", "examples/practice-office.arch"],
  // RM9.20 (was 23f62645)
  ["d18020182e7a5423ec1d7010c8520aa61afcdfbc00c694cade6f220e095bfbed", "generic", "examples/relational.arch"],
  // RM9.20 (was 7d342c43)
  ["71d768f588556e7e1f029ac6597d5504eda6cae280646e2f0168aeba486d755a", "generic", "examples/remodel.arch"],
  // RM9.20 (was 65b7880a)
  ["34a0e5046929ada57fb0af8e6dd80e040b14689a73d80270277ae3392d1fd5c5", "generic", "examples/sheet-notes.arch"],
  // RM9.20 (was b9c27bab)
  ["72e115c88d416a5dd32e0bc5979a37074a74ce5545dbb2a641862f7f94e45043", "generic", "examples/studio.arch"],
  // RM9.20 (was 7df6fc2a)
  ["c38f8ffddf55e5fc3085ee20f0a7fd38d7f8a0647fd04d8f42697524fcabdddd", "generic", "examples/terrace-row.arch"],
  // RM9.20 (was a8749ba1)
  ["03ec128127a59dad23094b3ce712cecd042ef8cf0f5961f85a7b6ca6d8389fb0", "generic", "examples/themed.arch"],
  // RM9.20 (was 3d1b451d)
  ["bdafc35dda3e634454e27d673b1fc14638766c36f40b7427bd3ba28cdf3e6de3", "generic", "examples/tiny-house.arch"],
  // RM9.20 (was ec9af434)
  ["5bf67724d1ff752e99407454cbea1a89f67e2e77bad7997496edb8a809bb3549", "generic", "examples/townhouse.arch"],
  // RM9.20 (was 6e4a3a92)
  ["57d4252e19be832099755f4363c7706e748e53693f783e064fd9135bb5164a3a", "generic", "examples/transit-hall.arch"],
  // RM9.20 (was b626092f)
  ["3ebe7fa8b7528ef0e25ac2e7ac9504d43d4b933e61f4a9b7bbcb983435875e31", "generic", "examples/turning-stair.arch"],
  // RM9.20 (was 53c33f50)
  ["d3820350069ffcf432e503bf31df344c77aa0efc190cc026a5dd713e8187401a", "generic", "examples/two-bed.arch"],
  // RM9.20 (was 5a568506)
  ["0dbc6947528c5051add72e0e9ea3ddaf6247969b3e696381b3c2e847ba4fed1b", "generic", "examples/two-storey.arch"],
  // RM9.20 (was 5c425587)
  [
    "31a8c7d988617f2a8f82473bf938751eaedc55043e0db9924b60ed3aaf34b5ca",
    "generic",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.arch",
  ],
  // RM9.20 (was 5c425587)
  [
    "31a8c7d988617f2a8f82473bf938751eaedc55043e0db9924b60ed3aaf34b5ca",
    "generic",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.clean.arch",
  ],
  // RM9.20 (was 824d983c)
  [
    "129ecb13a364e233ce7195b4cfa89e89e22b2856f268179bea959dbc770f83af",
    "generic",
    "test/defect-corpus/annotation-collisions/dim-text-lies.arch",
  ],
  // RM9.20 (was 6ba6238f)
  [
    "cead75648f84d673b5466cc5583e03881d6dcf55de394d1d0c59d88ec3af1cca",
    "generic",
    "test/defect-corpus/annotation-collisions/dim-text-lies.clean.arch",
  ],
  // RM9.20 (was eb469609)
  [
    "8498d3cb2b0e556cb0a22a4e4c9f0fe85e1156fceb7c34e01f0a8c77ba65f96e",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-bed.arch",
  ],
  // RM9.20 (was b9b2312c)
  [
    "f402eb4027fe52920d2f8d99edee30d8cf431ff20c18ddab95b18bd4e4280237",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-bed.clean.arch",
  ],
  // RM9.20 (was 68549ee2)
  [
    "cbdb5ff8396d755cced18e441fee8010ff78d171e7a96b59b5ddae41aa5e7a2e",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-wc.arch",
  ],
  // RM9.20 (was df19af07)
  [
    "6f02eccd11b6f3eb4df2918d65418ba60a2c3bf392c6730ba491300bdc955952",
    "generic",
    "test/defect-corpus/annotation-collisions/label-over-wc.clean.arch",
  ],
  // RM9.20 (was eb9da4e4)
  [
    "a132874f7621e269b717daecf7afa7e2178df5ee4fb2649a180bccd7cd2fcb68",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-label.arch",
  ],
  // RM9.20 (was ce7e1f1d)
  [
    "d1e35574e276649bc48c91179235b226e9bdabf2d12213eb8b42d16091037008",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-label.clean.arch",
  ],
  // RM9.20 (was 75fa1717)
  [
    "abbfe6f63f6e1e7067531302eea6ee7280cd6375f8454a16352b5085655d13bd",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-piece.arch",
  ],
  // RM9.20 (was 74f71ab1)
  [
    "bd3de665b700d53fa1ebb1e549dc8c64acf18b79f921a7abc31acdb9d4a0e6b7",
    "generic",
    "test/defect-corpus/annotation-collisions/radius-over-piece.clean.arch",
  ],
  // RM9.20 (was c54f0ef7)
  [
    "630495027fbb976ab767212d4cecd162699be995881db7d657ce95466257bc77",
    "generic",
    "test/defect-corpus/annotation-collisions/title-overflow.arch",
  ],
  // RM9.20 (was 1d608ee1)
  [
    "e65aa1cb4c6405c968cb29e27cc37f46a982b9422fdb231d4c8a92b1bd8a90cf",
    "generic",
    "test/defect-corpus/annotation-collisions/title-overflow.clean.arch",
  ],
  // RM9.20 (was d2625350)
  [
    "675f610339f25a74dcc30a9a731aa534d3f89049728eba149537711d7e6d245a",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.arch",
  ],
  // RM9.20 (was fa5ff196)
  [
    "199cc1e6d726e8329203483a70d5299176c758dfa579d843bf293cc156874ff9",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.clean.arch",
  ],
  // RM9.20 (was 6e4cf8c4)
  [
    "3088a43e086f7935d376a80556bfbd739fcd41ab55cc4370566ea16b02808f16",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.arch",
  ],
  // RM9.20 (was 2665f4fe)
  [
    "2c4668e98605bdfe6de9850526a8f02e2c7e3812398796cd729bd4ca51c5e0d5",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.clean.arch",
  ],
  // RM9.20 (was 64df58d4)
  [
    "75cfa45b3c145fe9386e2bcf4a9acba976c38dafa74d205d078a15aea7e916cf", // CV11 (was 9f9328c9): W_HOB_NO_LANDING registered
    "generic",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.arch",
  ],
  // RM9.20 (was ef19257d)
  [
    "b869cbef20dd88973ecfe6ece434c1675d32afd34def3a457612fea782d22317", // CV11 (was 510dc4e5): W_HOB_NO_LANDING registered
    "generic",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.clean.arch",
  ],
  // RM9.20 (was fc95a80f)
  [
    "7b383a2d10482a58f4314c15442657c671bb059fe5d066613e9f01acb3c41732",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.arch",
  ],
  // RM9.20 (was 0873e6d6)
  [
    "9c61d555780fc54cced1be4348c78170f329c598c6ae1dfdb2ae2051055bba30",
    "generic",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.clean.arch",
  ],
  // RM9.20 (was 97c65b14)
  [
    "6182139fd47f24b7e3814cfb94d93bd1b3c515bca92e3798c3faa9188dd2c294",
    "generic",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.arch",
  ],
  // RM9.20 (was 461f687a)
  [
    "119fbfb3fe762d8037c48675a85610225b3c6a5969bac20833512516681f2c65",
    "generic",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.clean.arch",
  ],
  // RM9.20 (was c7969ff4)
  [
    "4e563646b9a67aac0dd4d2f5a9ad90e0940c18028d1d78ee3dfad3ae60d16b9b",
    "generic",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.arch",
  ],
  // RM9.20 (was 040dabca)
  [
    "eb973b3bd066da46c6409406cca5a566ee0aaca33581ee2347d29574c7c6d2fd",
    "generic",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.clean.arch",
  ],
  // RM9.20 (was 3d3b4832)
  [
    "f9c8580f5963a566c39d1172a093217ac336760bbeacebe9d2221d995be98175",
    "generic",
    "test/defect-corpus/circulation-privacy/door-onto-roof.arch",
  ],
  // RM9.20 (was baa18eb7)
  [
    "a11eac23e40852035f521437b986d2950671525e2a6032b82a44b01a9958f3c5",
    "generic",
    "test/defect-corpus/circulation-privacy/door-onto-roof.clean.arch",
  ],
  // RM9.20 (was 921e42fd)
  [
    "28ef546f2d3ffc939ae7ab62f3cf900864f21ef0959eed4d200ffa9e7c49c189",
    "generic",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.arch",
  ],
  // RM9.20 (was 1ce5f0eb)
  [
    "ff39ba86c75e4a29fab1e6f93676c0d4398972402672d2e72cefccd7c91974e8",
    "generic",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.clean.arch",
  ],
  // RM9.20 (was 8d38d032)
  [
    "2500208026ce084108f0988ccc9b041152856e6e254bce2925c7edc0e35d3a36",
    "generic",
    "test/defect-corpus/circulation-privacy/fire-door-inward.arch",
  ],
  // RM9.20 (was 8d38d032)
  [
    "2500208026ce084108f0988ccc9b041152856e6e254bce2925c7edc0e35d3a36",
    "generic",
    "test/defect-corpus/circulation-privacy/fire-door-inward.clean.arch",
  ],
  // RM9.20 (was 2d766a5a)
  [
    "04fbafd997b52ddf3a908afd16e655048c0aa3a9c8a178995eab82a1256025e1",
    "generic",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.arch",
  ],
  // RM9.20 (was e9729074)
  [
    "624a147783fdf7074f6353c59c7ff025c9466f7a8b9506ede806bfaa2c52c299",
    "generic",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.clean.arch",
  ],
  // RM9.20 (was e9249376)
  [
    "9a8916bb75c3234a33b68c6cc6b7174f9b4f61c93e5cf2883be592b99c9136a7",
    "generic",
    "test/defect-corpus/circulation-privacy/two-bed-chain.arch",
  ],
  // RM9.20 (was 0712e64d)
  [
    "866bad3a672f655991c34cd9c0e4348c0e9c17f541085cac728aa31ce39a4f35",
    "generic",
    "test/defect-corpus/circulation-privacy/two-bed-chain.clean.arch",
  ],
  // RM9.20 (was 9027838e)
  [
    "3d411e2e740268ba6fc1523022b801abc78ffcb33727abdae8e8f205cf566b31",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-dining.arch",
  ],
  // RM9.20 (was 06b12ddb)
  [
    "981e0590be7f32667fd1c4e572b95f063a0afef549467822467b0ee59c0bfdbb",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-dining.clean.arch",
  ],
  // RM9.20 (was 99bd61a1)
  [
    "fd6ef320ed0373fd4266b68b54fbbd17ccf2beea58c010dfc08a3d6e22d5fc91",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-servery.arch",
  ],
  // RM9.20 (was 1f1a5c9b)
  [
    "68473bc2e4f35e9f6fa6d7b7ea565a9f71c0901d9ceba7502ff6e8cf31c5fd0e",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-off-servery.clean.arch",
  ],
  // RM9.20 (was 36633cb5)
  [
    "981be657fca0e2ece6df7694942d182aa8ae0514361547390193ab12138d4917",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.arch",
  ],
  // RM9.20 (was 76824af7)
  [
    "f4ac6063f93d2ddfcea6235a1e3265946f62cc1aec269a25d9afb21dacc6dafd",
    "generic",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.clean.arch",
  ],
  // RM9.20 (was 76906dcc)
  [
    "7121390458747c77d225e86dfc1100a89a5d60bc670b2c9074b66fbc64abf3ee",
    "generic",
    "test/defect-corpus/clearances/accessible-wc-pan-far.arch",
  ],
  // RM9.20 (was e1a60b17)
  [
    "7d7b5e73335ebc4c05cdfe6a515abebbf105b54ecc890a27496af0b31d7019a3",
    "generic",
    "test/defect-corpus/clearances/accessible-wc-pan-far.clean.arch",
  ],
  // RM9.20 (was 81566a23)
  [
    "66100a9d80006d7af66825831dd15042eb4f80948107e64521b6833f9bc8bc6c",
    "generic",
    "test/defect-corpus/clearances/bed-before-door-face.arch",
  ],
  // RM9.20 (was 18d08c0f)
  [
    "713b26c8f6ac6a727071ba195e0e89e0823d2145b0ec88e0929dd653aefbfba4",
    "generic",
    "test/defect-corpus/clearances/bed-before-door-face.clean.arch",
  ],
  // RM9.20 (was 4f547d46)
  [
    "4b2cf51126f8ee3b58033b78f4febfaf900d5f5862317a08dfc53f9a4a7ceddb",
    "generic",
    "test/defect-corpus/clearances/bed-blocks-alcove.arch",
  ],
  // RM9.20 (was bef8d31a)
  [
    "d5b29a21b336a0c5fa512c647dabc2927cd3fba6dab1b33fc9af6d84b14f404a",
    "generic",
    "test/defect-corpus/clearances/bed-blocks-alcove.clean.arch",
  ],
  // RM9.20 (was af29801c)
  [
    "00775ce775b83b369ea314439aed94dd68cdae418d240003c69fe6f5a93d8b3c",
    "generic",
    "test/defect-corpus/clearances/bed-undersized.arch",
  ],
  // RM9.20 (was 9c5d7106)
  [
    "f3a2277d082465ae7dec5cf1a7108be573527592878b58b141a491515750bc1c",
    "generic",
    "test/defect-corpus/clearances/bed-undersized.clean.arch",
  ],
  // RM9.20 (was e77fca9c)
  [
    "0ccde192c8549ff7473c824e201c66ecc2cfb794bdd3d049163f7b5bbd2fe238",
    "generic",
    "test/defect-corpus/clearances/bench-across-opening.arch",
  ],
  // RM9.20 (was ea4a7eeb)
  [
    "e45581aba748ef5004466e31c95fbf45bf6e5618f00c9631424a8961d3e48457",
    "generic",
    "test/defect-corpus/clearances/bench-across-opening.clean.arch",
  ],
  // RM9.20 (was ea4a7eeb)
  [
    "e45581aba748ef5004466e31c95fbf45bf6e5618f00c9631424a8961d3e48457",
    "generic",
    "test/defect-corpus/clearances/bench-diagonal-pinch.arch",
  ],
  // RM9.20 (was ea4a7eeb)
  [
    "e45581aba748ef5004466e31c95fbf45bf6e5618f00c9631424a8961d3e48457",
    "generic",
    "test/defect-corpus/clearances/bench-diagonal-pinch.clean.arch",
  ],
  // RM9.20 (was f182a230)
  [
    "cc9ffc83683bd5141714511c6d5bfcee8be2332b4cf75b969d6e8ab60f48bbae",
    "generic",
    "test/defect-corpus/clearances/desk-in-opening.arch",
  ],
  // RM9.20 (was c57b36b1)
  [
    "54d7eff4c96891ec29b5c42a2fb4381b119d76c7e2de024a31199655134adca4",
    "generic",
    "test/defect-corpus/clearances/desk-in-opening.clean.arch",
  ],
  // RM9.20 (was 6693db49)
  [
    "2321f8d450c309c6baf56237ce57cc4172aecc587663ec632b31fb47b5a02e86",
    "generic",
    "test/defect-corpus/clearances/exit-approach-blocked.arch",
  ],
  // RM9.20 (was e7ecc052)
  [
    "73c34892e90ed639312ff38a94e754e205fc4e6f2f75df4ab76e9922c9294614",
    "generic",
    "test/defect-corpus/clearances/exit-approach-blocked.clean.arch",
  ],
  // RM9.20 (was e8ffb619)
  [
    "2600a7cbeac05ef4f5f2aca49a55c347a2f4b1938d60779572dcc3bc0ff8bb41",
    "generic",
    "test/defect-corpus/clearances/fridge-in-swing.arch",
  ],
  // RM9.20 (was cedce5da)
  [
    "483e1d58657c378bd05374c667b414833953045991f91433a41ca13828995f16",
    "generic",
    "test/defect-corpus/clearances/fridge-in-swing.clean.arch",
  ],
  // RM9.20 (was 307def47)
  [
    "967fbdf234273ef0bc3471eb85f142c5f4b47d366002aa8a1da1334d704ba007", // CV11 (was ad1ca623): W_HOB_NO_LANDING registered
    "generic",
    "test/defect-corpus/clearances/fridge-over-window-end.arch",
  ],
  // RM9.20 (was 8e6bd041)
  [
    "d11e664b863a98a3718f6349e863461af48c5cfcbdaf9b9d93ed1330f8c24276", // CV11 (was 32de0de5): W_HOB_NO_LANDING registered
    "generic",
    "test/defect-corpus/clearances/fridge-over-window-end.clean.arch",
  ],
  // RM9.20 (was 25eba315)
  [
    "0fbc4ff1242ec7d50bc8da6c370bcdb250812e78374badb80705f21da748dd9c",
    "generic",
    "test/defect-corpus/clearances/fridge-over-window.arch",
  ],
  // RM9.20 (was 030e8122)
  [
    "ce9d88992863eeb2eabcf18b6ea44c91b6ad9b0e513abf7392d9d41bbf1d7f80",
    "generic",
    "test/defect-corpus/clearances/fridge-over-window.clean.arch",
  ],
  // RM9.20 (was 3f9c5815)
  [
    "88d8d146a3849a96900c3f0e14fa0b22afcd0bd9065831dde735e1d6373a4399",
    "generic",
    "test/defect-corpus/clearances/garage-door-undersized.arch",
  ],
  // RM9.20 (was 63980ef2)
  [
    "b40d734b834eb9f7386e2c6dec02793537dad600126f66680c9dbd855504c995",
    "generic",
    "test/defect-corpus/clearances/garage-door-undersized.clean.arch",
  ],
  // RM9.20 (was 3fe21082)
  [
    "877eed341a808e44c46b7025a21ce82d2712a4a14c60f82e7e10557f7ec051ff",
    "generic",
    "test/defect-corpus/clearances/garage-too-shallow.arch",
  ],
  // RM9.20 (was 63980ef2)
  [
    "b40d734b834eb9f7386e2c6dec02793537dad600126f66680c9dbd855504c995",
    "generic",
    "test/defect-corpus/clearances/garage-too-shallow.clean.arch",
  ],
  // RM9.20 (was 7887b37b)
  [
    "6570f6704eacf3d84ff90f27c97f1751b2a004e331dcab96ee551a8aa8eb7c9a",
    "generic",
    "test/defect-corpus/clearances/hob-against-fridge.arch",
  ],
  // RM9.20 (was 60e93d4e)
  [
    "5ecf78316007b98439a94c8103ed416ac3de535d783a2572d2b6dbc6ea2ca270", // CV11 (was 9b73842f): W_HOB_NO_LANDING registered
    "generic",
    "test/defect-corpus/clearances/hob-against-fridge.clean.arch",
  ],
  // RM9.6 CV11: new source
  [
    "c1d10aeb04a4664cca4a3e2719274aeaa11e10f313f32d6a9afd2b62eec749ab",
    "generic",
    "test/defect-corpus/clearances/hob-no-landing.arch",
  ],
  // RM9.6 CV11: new source
  [
    "72a7500b92fe991c0eee7ef4e5f5e04e5072fd19396ed8d8e626e25a5f83fbc1",
    "generic",
    "test/defect-corpus/clearances/hob-no-landing.clean.arch",
  ],
  // RM9.20 (was fe98d6e3)
  [
    "953d31244a6a5fa228514d3763782377e380c329a82b4fe910622905f7b4735d", // CV11 (was beedc9e0): W_HOB_NO_LANDING registered
    "generic",
    "test/defect-corpus/clearances/hob-under-window.arch",
  ],
  // RM9.20 (was 0f016261)
  [
    "a2b6fabb88bda3987f08841e35a31d066eecee10333c93d3fe7b08c81657d2fa", // CV11 (was 147ee092): W_HOB_NO_LANDING registered
    "generic",
    "test/defect-corpus/clearances/hob-under-window.clean.arch",
  ],
  // RM9.20 (was cadf2c20)
  [
    "6273d33e613cd385c251651afdf149ea41a6e0abba450b36ad0dec38e9f3b4e5",
    "generic",
    "test/defect-corpus/clearances/leaf-across-doorway.arch",
  ],
  // RM9.20 (was 77b073d2)
  [
    "965a0031c64df2ad899fe6780374eb5d1c71a71615ef59413de089cbd165996e",
    "generic",
    "test/defect-corpus/clearances/leaf-across-doorway.clean.arch",
  ],
  // RM9.20 (was fa7a3ddc)
  [
    "287f71ec5843e12b5e0b8db47ed9bcff3d2e25a46f722545521bbe54c0377ec8",
    "generic",
    "test/defect-corpus/clearances/masked-route-balcony-door.arch",
  ],
  // RM9.20 (was a93d2386)
  [
    "6352105a1cb232d809cafc71c2b1229723a943d3428210dd8d197fe31355cae0",
    "generic",
    "test/defect-corpus/clearances/masked-route-balcony-door.clean.arch",
  ],
  // RM9.20 (was f9f5711f)
  [
    "7569383b67c81125708f9716fd0b72cbd2aaf963e19513dfc31f29ea38836600",
    "generic",
    "test/defect-corpus/clearances/masked-route-patio-door.arch",
  ],
  // RM9.20 (was 645d001a)
  [
    "385c8c9899be91ce3e0f3a853cba142f7100b28137d9975e6e1a6804ae64ef50",
    "generic",
    "test/defect-corpus/clearances/masked-route-patio-door.clean.arch",
  ],
  // RM9.20 (was f6db0c4a)
  [
    "264f2db36dbc3c098526df0010dbae0cab7c70a0192c9729990b0cf25555e298",
    "generic",
    "test/defect-corpus/clearances/seat-faces-wall.arch",
  ],
  // RM9.20 (was b5d0028a)
  [
    "846e3836924679d170701a74661cb17873ad3f9286b74586a627425606718dec",
    "generic",
    "test/defect-corpus/clearances/seat-faces-wall.clean.arch",
  ],
  // RM9.20 (was 6a814cd1)
  [
    "a6de25b371e9479b3478a3c76eb44e8068eb52c6964760247e97ccf14b930238",
    "generic",
    "test/defect-corpus/clearances/seat-facing-away.arch",
  ],
  // RM9.20 (was b3d463af)
  [
    "f34aacb7e27de2e43934fc12f7b9182a936d68b48ec9507895c8a5d0bab53207",
    "generic",
    "test/defect-corpus/clearances/seat-facing-away.clean.arch",
  ],
  // RM9.20 (was 58574fa8)
  [
    "9acb18928aa04e622e134739156b571748bf62b42e5427770aca16254f566d18",
    "generic",
    "test/defect-corpus/clearances/single-leaf-2400.arch",
  ],
  // RM9.20 (was 63980ef2)
  [
    "b40d734b834eb9f7386e2c6dec02793537dad600126f66680c9dbd855504c995",
    "generic",
    "test/defect-corpus/clearances/single-leaf-2400.clean.arch",
  ],
  // RM9.20 (was 32e765c7)
  [
    "f164d438d0e8849fef04aae3e1bbd525c8d2c1fa43562c62782edd322ac7ca3d",
    "generic",
    "test/defect-corpus/clearances/sofa-l-transposed.arch",
  ],
  // RM9.20 (was f46092eb)
  [
    "6e17a0d3f2a9152cb557ea024d45d5a403924494c7aa493ac7cddc6ec7dd9b53",
    "generic",
    "test/defect-corpus/clearances/sofa-l-transposed.clean.arch",
  ],
  // RM9.20 (was 129d710c)
  [
    "fa272c30b79ac9b8d5b6d715d674dd44d7e232bf3234d59c9c09ce76221eacfe",
    "generic",
    "test/defect-corpus/clearances/sofa-transposed.arch",
  ],
  // RM9.20 (was 129d710c)
  [
    "fa272c30b79ac9b8d5b6d715d674dd44d7e232bf3234d59c9c09ce76221eacfe",
    "generic",
    "test/defect-corpus/clearances/sofa-transposed.clean.arch",
  ],
  // RM9.20 (was f3ec6313)
  [
    "17f65dcbd25e292c93cd7d32306d486eb0f67e366b8bbfc1569d3666d138a84a",
    "generic",
    "test/defect-corpus/clearances/wardrobe-faces-bed.arch",
  ],
  // RM9.20 (was f3ec6313)
  [
    "17f65dcbd25e292c93cd7d32306d486eb0f67e366b8bbfc1569d3666d138a84a",
    "generic",
    "test/defect-corpus/clearances/wardrobe-faces-bed.clean.arch",
  ],
  // RM9.20 (was 988b0f72)
  [
    "a18a6d6001736f77678be75826e82401d0caf06d0da991062293d828e1684b11",
    "generic",
    "test/defect-corpus/clearances/wardrobe-front-550.arch",
  ],
  // RM9.20 (was 988b0f72)
  [
    "a18a6d6001736f77678be75826e82401d0caf06d0da991062293d828e1684b11",
    "generic",
    "test/defect-corpus/clearances/wardrobe-front-550.clean.arch",
  ],
  // RM9.20 (was 16c03092)
  [
    "cb3c8c9594b0eb1ddbf8ae9729d44bad945bf6e42921af5a69e02172cc0ec9a5",
    "generic",
    "test/defect-corpus/clearances/wc-centre-to-basin.arch",
  ],
  // RM9.20 (was 8fb97325)
  [
    "cb22bbc95c3b1f4858b9e00ff3131ba432e8264179ef633855859d4275921ee6",
    "generic",
    "test/defect-corpus/clearances/wc-centre-to-basin.clean.arch",
  ],
  // RM9.20 (was 9c5a2092)
  [
    "8210e5ba8cb9cf28ca12b7aa98d80bf01b0cf52269b04d9bf9d504d3971bac27",
    "generic",
    "test/defect-corpus/clearances/wc-side-clearance.arch",
  ],
  // RM9.20 (was cbddce88)
  [
    "cf89ed83c7c163c91a404894ae046b997bab439183db8dbc5ceaf414cfa75378",
    "generic",
    "test/defect-corpus/clearances/wc-side-clearance.clean.arch",
  ],
  // RM9.20 (was f33bb24d)
  [
    "213cca2789f05d9acdb388ebf83b8bd8224188e52620ed16a69f7793ff476dd2",
    "generic",
    "test/defect-corpus/daylight/accessible-living-no-window.arch",
  ],
  // RM9.20 (was 9d46b615)
  [
    "7e9086c0e9514ef28bda700cfbf79793c6ac9f32ff9bd41ff9bcbf7fe969041f",
    "generic",
    "test/defect-corpus/daylight/accessible-living-no-window.clean.arch",
  ],
  // RM9.20 (was 36f43697)
  [
    "7466f4ed67558536d05636dd300fca9770ceaacaa511be99555fc3eb7d17bf1a",
    "generic",
    "test/defect-corpus/daylight/bedroom-no-window.arch",
  ],
  // RM9.20 (was 79cc03ce)
  [
    "8cf3b6a3ec612a5e3bf6ab041b9c9cd4286f19b9bc1ae0bf1ab2e28982550d57",
    "generic",
    "test/defect-corpus/daylight/bedroom-no-window.clean.arch",
  ],
  // RM9.20 (was c3034759)
  [
    "3ee65565483218d883921b70dcfc1eecb75552b519119738486e1adba1b4d532",
    "generic",
    "test/defect-corpus/daylight/living-bay-no-window.arch",
  ],
  // RM9.20 (was d9370975)
  [
    "9ba5c3217bce946d43d85a6b09bb4268f06b49c47c2ad48292a5dde1aca72fae",
    "generic",
    "test/defect-corpus/daylight/living-bay-no-window.clean.arch",
  ],
  // RM9.20 (was 3dd631ef)
  [
    "127537d7300ef1040d3f3893bd69313824eca33e5c39452598ad2c3671614960",
    "generic",
    "test/defect-corpus/daylight/living-label-no-window.arch",
  ],
  // RM9.20 (was f788c43f)
  [
    "57eb76f5ed8a99c9f731a45db87aceff710b14a49665d1d85be8ece7c8f32ec4",
    "generic",
    "test/defect-corpus/daylight/living-label-no-window.clean.arch",
  ],
  // RM9.20 (was 26894ff7)
  [
    "ef64f589c056b8a406a81d13857574f03acfb7d51e6fe82cd19d8600b41a1eed",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.arch",
  ],
  // RM9.20 (was a2a161b7)
  [
    "f9ca45b508d3ba325aecfb38832e48d348aaabf8540dbac0c837e6e7ec9a3dab",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.clean.arch",
  ],
  // RM9.20 (was fa27753d)
  [
    "34c691214f610447730941106720221e38744c29e6b039c7a7414fdaa0018c08",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.arch",
  ],
  // RM9.20 (was 1100073e)
  [
    "f263927eb0515a39a8629330d93a47ce5748635addeeee7dddd06623214e9ac2",
    "generic",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.clean.arch",
  ],
  // RM9.20 (was c0242579)
  [
    "1824bc283c5c11f10a43aaf6155faa23190affb0f35b1c3545cac97eed68531f",
    "generic",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.arch",
  ],
  // RM9.20 (was 946e1ef6)
  [
    "5b46fb2bf372c6d4bdd946a6569573bef07a7fade82c81c8b2fbb578c201a643",
    "generic",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.clean.arch",
  ],
  // RM9.20 (was d0a63dc4)
  [
    "8f324d317d467a3a09ad6673deb2e13671be8d6d05ec114fd38bfc40f8d29f43",
    "generic",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.arch",
  ],
  // RM9.20 (was 2145ca87)
  [
    "34e8a8b873947fccaa105ac4180d4b730a5ef34cb57be66d4104ec6ed3fe1e54",
    "generic",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.clean.arch",
  ],
  // RM9.20 (was 57584111)
  [
    "59fbff05a05cf83513fce3900a632077e123748da60578ac4a8fb13720939acf",
    "generic",
    "test/defect-corpus/missing-defining-contents/dining-no-table.arch",
  ],
  // RM9.20 (was b173667d)
  [
    "6a8ff9a8f6d52952d1db76fb64e8829ed4c4e2c1352f90ffd202da7c6d628f4d",
    "generic",
    "test/defect-corpus/missing-defining-contents/dining-no-table.clean.arch",
  ],
  // RM9.20 (was 7ef707db)
  [
    "539b7bffc3d41f46f8af72b3beb398516c822a51d6bb562ad57c953c7be497df", // CV11 (was 734acc7b): W_HOB_NO_LANDING registered
    "generic",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.arch",
  ],
  // RM9.20 (was 5b677870)
  [
    "507c37222571dcfedfc5b16329820ef76e17e152196c7c617863c48717009723", // CV11 (was 338dbfee): W_HOB_NO_LANDING registered
    "generic",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.clean.arch",
  ],
  // RM9.20 (was 68a1bc39)
  [
    "bdafc60c5f8e3b44b3f157a33a879915e93700f239405aab6d8b6ef258588008",
    "generic",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.arch",
  ],
  // RM9.20 (was 874889d8)
  [
    "bf1993e27157ceb05349928aee12ad80cce87361ed8a0f7973fc30234b5e670b",
    "generic",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.clean.arch",
  ],
  // RM9.20 (was 1b12c1be)
  [
    "1b393dac4613443458c9951ed395df9f8d908c981ac76bb234ec5ef3ec20bd2a",
    "generic",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.arch",
  ],
  // RM9.20 (was 4ed72e5d)
  [
    "c5b86d0f41320b64fbc6cb076eb89ea738cced32d03421e897937c396d8dd90e",
    "generic",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.clean.arch",
  ],
  // RM9.20 (was b7ff48be)
  [
    "a5e12fa104fd99327af30fa3a2d95a7d190753569e9031a9e648564c723673c0",
    "generic",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.arch",
  ],
  // RM9.20 (was d2b84994)
  [
    "e14edb23f82045eba7d6e3f4813d5b1819bb0f227a2749146735b41e5e2fcf4c",
    "generic",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.clean.arch",
  ],
  // RM9.20 (was 5c425587)
  [
    "31a8c7d988617f2a8f82473bf938751eaedc55043e0db9924b60ed3aaf34b5ca",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.arch",
  ],
  // RM9.20 (was edbbdca0)
  [
    "85a668a35856620c8d9e8c0ba3c780bcede610b4ce1ce3e387ab6fda37c781f0",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.clean.arch",
  ],
  // RM9.20 (was 25bdbe21)
  [
    "42676cc50ef9657f6e1741de243b632cae3498391aebd4c6cb81d9a0baddd7af",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.arch",
  ],
  // RM9.20 (was ee748855)
  [
    "c468863ac6f375e57288eb7c7f61c486cd14b4c476604cfd004830771aa608d8",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.clean.arch",
  ],
  // RM9.20 (was c2793762)
  [
    "9deb641d8064a5d310157dee9b7226bc23b5d1610275088d2dd4e60d239d44d3",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.arch",
  ],
  // RM9.20 (was 361cf87d)
  [
    "b77b50455dad59eb73f2653363fa024dc01953097c6e707c5bda8c15f183fa0e",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.clean.arch",
  ],
  // RM9.20 (was 8edea58e)
  [
    "39b7e463a4c3b9c0a6998425ff5e35d5229fb6a8f4b0ddfcea24e1d867d11fc1",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.arch",
  ],
  // RM9.20 (was 697ac7d5)
  [
    "78803846f24cd207f4a271b1e3f1fc880d89501c8d04ac08e93d13117329c3b3",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.clean.arch",
  ],
  // RM9.20 (was d6d30530)
  [
    "6fbdcef61f58d06e82e19dfb5923e2ff0f3daf4fb8c443ca3bd8e8c2ce615d8c",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.arch",
  ],
  // RM9.20 (was 5edb5947)
  [
    "d596aa76ee977667c201aa6221782eddb1955c3093cd1f486a38312d31afec1e",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.clean.arch",
  ],
  // RM9.20 (was 46ad841f)
  [
    "cfa3ced0388b8bbdb827b4549ad1e6bde63f994c35743b642223819ee2178b36",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.arch",
  ],
  // RM9.20 (was 09a46031)
  [
    "3f09b784d5f32d9aa507b8a9f941561771567ce60137af5fe06e8c55bb9bee5f",
    "generic",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.clean.arch",
  ],
  // RM9.20 (was 54207afe)
  [
    "344d20b5b6a3c2addbdda3a3732e0914f225804a27ef843eacd667719defdd50",
    "generic",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.arch",
  ],
  // RM9.20 (was 9722e924)
  [
    "2c8dbc7b5314bf839abbd27575614ef16fec73b561e9cf5ac761d829b67156a7",
    "generic",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.clean.arch",
  ],
  // RM9.20 (was 55b846c2)
  [
    "43821453ab230418e0fbdc4835a640ae7e814049aa9daf6df1dc1d08730e1c8a",
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.arch",
  ],
  // RM9.20 (was 5d1e604f)
  [
    "66b64b5e91b91edbd3c7d95047a5d07fdd3c5d3cf5a2cd5144a643ded37631ec",
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.clean.arch",
  ],
  // RM9.20 (was a17c2493)
  [
    "324922e03098b3afc079826fd9517570fead15a15139e9cb6c430215ebed3aac", // CV11 (was b9bbca24): W_HOB_NO_LANDING registered
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.arch",
  ],
  // RM9.20 (was 9e53c770)
  [
    "f59dd574938bd6426335197ccd6039ecf939bf11477ea54af2c5418c0389f8e9", // CV11 (was b5e8855c): W_HOB_NO_LANDING registered
    "generic",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.clean.arch",
  ],
  // RM9.20 (was 72a6fa1e)
  [
    "d47b8034b0f4e8e2651c16fdc0a1df06d20768f95d0f5b324e0ec5adaf11b314",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.arch",
  ],
  // RM9.20 (was 2bd70253)
  [
    "e7e5e98fabba9ab3151f626015cbe2af3497b7c0ed6ff0c3397561f9f3c4745b",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.clean.arch",
  ],
  // RM9.20 (was 4af67354)
  [
    "368d0ef87a4d6bd378cd0516a7e3bc43449798cf4b8dc9ab33a6f357298891fb",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.arch",
  ],
  // RM9.20 (was 590caf60)
  [
    "6280dcf4751fe16b5e6c0c68a7f12c28c08496f4b489cad963d5a06c9c16a173",
    "generic",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.clean.arch",
  ],
  // RM9.20 (was b4c4c454)
  [
    "58c07ae205d7cfe23d7db49021aa0da3a90963107b4e935fde9ead6cf8d54487",
    "generic",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.arch",
  ],
  // RM9.20 (was fccd7f62)
  [
    "920ea0f6aa6f02fb8acbc8c29014d73e2efe4a852ae1a26fdeea9929b6c37d74",
    "generic",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.clean.arch",
  ],
  // RM9.20 (was 086f6d18)
  [
    "aa32368c6760831d0f41516320d48d49d8a4febdf78f947a2fd8abdcc811a4c0",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.arch",
  ],
  // RM9.20 (was adeab5c4)
  [
    "84df7a61c0d9297cf1e5751afdc103cf595de0ae83529be8aba482ff9e39cd3e",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.clean.arch",
  ],
  // RM9.20 (was 61f05301)
  [
    "047cab5161d232e282045b94c23b021cd7ad9316e81fd2d9c64a63d864351711",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.arch",
  ],
  // RM9.20 (was 5ccde579)
  [
    "2ace1265b9a9108cb67652ed19842e38485d82346193ea450b75ef4ce37249ff",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.clean.arch",
  ],
  // RM9.20 (was 16e17c18)
  [
    "4bd59a9712e0c9822ac38046ac14b5234fc99c011181c046e6c890f7a9720ccb",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.arch",
  ],
  // RM9.20 (was 5d2cbca2)
  [
    "e42815f8db0930d822bb31b9141a6634748ab212d71458291764751c425947fb",
    "generic",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.clean.arch",
  ],
  // RM9.20 (was 5e6f22a4)
  [
    "0de991b37c246fdbe867a237aac92b34e4cdc38f6f267215527e6b4987a73623",
    "generic",
    "test/defect-corpus/space-not-enclosed/bath-open-side.arch",
  ],
  // RM9.20 (was 236d48f9)
  [
    "b65011c1d1c6eefa4368dc1c06f9a423a9b68ea655b01006c202c9178f6dc63b",
    "generic",
    "test/defect-corpus/space-not-enclosed/bath-open-side.clean.arch",
  ],
  // RM9.20 (was f4491b01)
  [
    "e0a333599bb642d42104fcfa620affff5b4ed53e4837750519dc514cbf5040c2",
    "generic",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.arch",
  ],
  // RM9.20 (was 6fa02cf1)
  [
    "e1fab8c1eef39b2efeb4b8acc9456c4c9404db2a90f5fe06bb96d4d76dcbd142",
    "generic",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.clean.arch",
  ],
  // RM9.20 (was 45957d7c)
  [
    "1b49a8ade1239ed4ef875d429931456c6098f8429cb8b57efca24e1105817f90",
    "generic",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.arch",
  ],
  // RM9.20 (was c77ecea0)
  [
    "5599fbc89fc43181dfa78628711b2ef2ad2f792dd3221d03628e5e64656faa10",
    "generic",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.clean.arch",
  ],
  // RM9.20 (was ad644118)
  [
    "54d3a53061273b0454adf779d224bcd3b2bead52cea7ff6a53d710627aa576fe",
    "generic",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.arch",
  ],
  // RM9.20 (was 34cb6be6)
  [
    "6446574a71a6d9de936b2a81af145650e77dd0548b3ce77ad1a5191a9311039e",
    "generic",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.clean.arch",
  ],
  // RM9.20 (was 81d284f0)
  [
    "9fba4e0842604eb421be5f146b9f211b03bda9a5abaa0c88dd605b2c1cda3011",
    "generic",
    "test/defect-corpus/space-not-enclosed/room-past-shell.arch",
  ],
  // RM9.20 (was c77ecea0)
  [
    "5599fbc89fc43181dfa78628711b2ef2ad2f792dd3221d03628e5e64656faa10",
    "generic",
    "test/defect-corpus/space-not-enclosed/room-past-shell.clean.arch",
  ],
  // RM9.20 (was f14b04fa)
  [
    "73b0548f5f0a50e539b89f659d4aefa87694436596f5edc118a8c5e517e1acc4",
    "generic",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.arch",
  ],
  // RM9.20 (was d49df168)
  [
    "9db07da3c723c6ebe5d7e23dbd8cfac166413bf4c53580ddf6b8ba51f31aaafc",
    "generic",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.clean.arch",
  ],
  // RM9.20 (was 38d6509a)
  [
    "9cd1a55c06af70fce14bd4d94c84bca854ffc31b2acb643a8b788f72edfb3e7b",
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.arch",
  ],
  // RM9.20 (was ea6d8f24)
  [
    "75122d90bbd5b601b68c0fec1f87527cf066c360993e1bc73e556908bac6409d",
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.clean.arch",
  ],
  // RM9.20 (was 0cea4799)
  [
    "ffb6de62acb48a971efa44051913d963603c65c55730e55753e282160484dd91",
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short.arch",
  ],
  // RM9.20 (was c77ecea0)
  [
    "5599fbc89fc43181dfa78628711b2ef2ad2f792dd3221d03628e5e64656faa10",
    "generic",
    "test/defect-corpus/space-not-enclosed/wall-end-short.clean.arch",
  ],
  // RM9.20 (was c5c2780f)
  [
    "cde570224be0455064f4e9e344f922d7b5746c5179e3a3cbd4ef805c81146c62",
    "generic",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.arch",
  ],
  // RM9.20 (was ddf479a5)
  [
    "0aa0641529a8b0ae99b19fa305c1141e4b81154cd83f983665802c730b157b42",
    "generic",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.clean.arch",
  ],
  // RM9.20 (was ff55a994)
  [
    "fb9d9fd7cd5049be4685814c7b38669708f96bef8b932e2e6225f22975d0a06c",
    "generic",
    "test/defect-corpus/stair-safety/door-onto-flank.arch",
  ],
  // RM9.20 (was 0a345247)
  [
    "0829dfe68ed5723ec22ef296b29812acbedf4e3acde6456abd0cd61a59127b0c",
    "generic",
    "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  ],
  // RM9.20 (was 59ad9f70)
  [
    "d6e32d3aea23c91263a5674140c60aa8ce92956e1acc22b299e22f71c8e3c469",
    "generic",
    "test/defect-corpus/stair-safety/foot-against-partition.arch",
  ],
  // RM9.20 (was ae58e288)
  [
    "1d72360790a7b80c1df8beeeccab14c865a12c251d85caf04533c092bad66ba2",
    "generic",
    "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  ],
  // RM9.20 (was f807f792)
  [
    "5c53f1b2607262163028012334444897cfaa6e0e48743fc1585549f105ea54d5",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  ],
  // RM9.20 (was 70732362)
  [
    "953654d31457c59b026df20771188c8fa7b4cb196c5b51014772a0ee8dc34a4d",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-flight.clean.arch",
  ],
  // RM9.20 (was ea7917ed)
  [
    "976fa98b0a58827fcbcdd97396c4d415b44ea44eb156795b0df0a7d331a17dea",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-landing.arch",
  ],
  // RM9.20 (was 63980ef2)
  [
    "b40d734b834eb9f7386e2c6dec02793537dad600126f66680c9dbd855504c995",
    "generic",
    "test/defect-corpus/stair-safety/furniture-on-landing.clean.arch",
  ],
  // RM9.20 (was 6cf9f707)
  [
    "3293bac9ad2c090459f532a4ede266c919fe4580fd2395e3283e19b93b51fb45",
    "generic",
    "test/defect-corpus/stair-safety/head-against-wall.arch",
  ],
  // RM9.20 (was c37e13c9)
  [
    "faa418f7f7d602b306477c09b26d5e74f405f8c96964faaa2c71224f333bd737",
    "generic",
    "test/defect-corpus/stair-safety/head-against-wall.clean.arch",
  ],
  // RM9.20 (was 9551f36e)
  [
    "af2717f3a439d9da2a2857a253d0f4050c3bdcc4a88bc9f03e9310e40ee9953f",
    "generic",
    "test/defect-corpus/stair-safety/no-void-at-head.arch",
  ],
  // RM9.20 (was 62cd2002)
  [
    "d74dfc8f77e09fdd23cc9d979ace713dfbc8fc45501aab38bf876fe97e1ebdfc",
    "generic",
    "test/defect-corpus/stair-safety/no-void-at-head.clean.arch",
  ],
  // RM9.20 (was 19a3bc9e)
  [
    "8f1815861ae7186b9eac0af8490f23fb5b80535d7533071fe157a948446eb944",
    "generic",
    "test/defect-corpus/stair-safety/riser-too-high.arch",
  ],
  // RM9.20 (was 06901062)
  [
    "776b186295263257a3b2c80d221aa9bc5f1b929a093d383a86f7547de41918f2",
    "generic",
    "test/defect-corpus/stair-safety/riser-too-high.clean.arch",
  ],
  // RM9.20 (was de1d548e)
  [
    "3af72f3edf2f4269b215db1536b776054428bad5cd0a11c3d626f51b9050cfe1",
    "generic",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch",
  ],
  // RM9.20 (was c37e13c9)
  [
    "faa418f7f7d602b306477c09b26d5e74f405f8c96964faaa2c71224f333bd737",
    "generic",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch",
  ],
  // RM9.20 (was b7e10f09)
  [
    "36253ee04fdbd8ee7bb105971d2b704078d0f99383824c6e3a149e77ae6a60b9",
    "generic",
    "test/defect-corpus/stair-safety/stair-too-steep.arch",
  ],
  // RM9.20 (was 06901062)
  [
    "776b186295263257a3b2c80d221aa9bc5f1b929a093d383a86f7547de41918f2",
    "generic",
    "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  ],
  // RM9.20 (was 277ed36e)
  [
    "cbef4102823650bab198d6692ffa7b81cca3266b3b466f309c9cc7d1c28415d4",
    "generic",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  ],
  // RM9.20 (was 5b4462b7)
  [
    "9f25e363018052c4455bf0b31605188e624f995a1d8cd13e114a1fe07493e608",
    "generic",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  ],
  // RM9.20 (was 6d2d94fd)
  [
    "cc2e0ba2003c60276871be1445803d4c5a6dded384255272cb053b9b02f0e060",
    "generic",
    "test/defect-corpus/stair-safety/swing-over-stair.arch",
  ],
  // RM9.20 (was 6b9fb315)
  [
    "9e06d57c92cd691f53ce87f67fea3ab497e4da01850d474ff44f417c74db33cb",
    "generic",
    "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  ],
  // RM9.20 (was bb476404)
  [
    "e42b6356bbf380878a5762572456655bc68ef884c4a8576a612d46ef9173fbf7",
    "generic",
    "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  ],
  // RM9.20 (was e7f869fd)
  [
    "7af762286a5f4c3f4aba2ec31568da7259fc54f53ae8473cd289815b2b0eb5af",
    "generic",
    "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  ],
  // RM9.20 (was 08b2c46d)
  [
    "ee4f85889624bc215d29eea52709c9e17b8b88900e1e7b494f7acb83428443cd",
    "generic",
    "test/taste-corpus/r11-kitchen-off-hall.arch",
  ],
  // RM9.20 (was 5088cf52)
  [
    "531b0458a70e39b24c665abd6d9f9bbb736c02af0ec39786dfe5070d9d9ac356",
    "generic",
    "test/taste-corpus/r11-kitchen-off-hall.good.arch",
  ],
  // RM9.20 (was d6e51da2)
  [
    "0c6113223814c48cc6ae15f0352ee5727b6d8a1b8da2506f1c995d22f6f48c96",
    "generic",
    "test/taste-corpus/r12-single-aspect.arch",
  ],
  // RM9.20 (was 4c664f15)
  [
    "457fec73bfb414c96b5e9e5ffa0b7dc5ea659c1467f10dc1806c82b70d835144",
    "generic",
    "test/taste-corpus/r12-single-aspect.good.arch",
  ],
  // RM9.20 (was 2b36fffc)
  [
    "322f992f1ee5440ac2fbd265e0e5609f5999a0480e7c604bd0ba1ffe1c163a5c",
    "generic",
    "test/taste-corpus/r14-living-off-to-one-side.arch",
  ],
  // RM9.20 (was 9c50f7be)
  [
    "a5c07213142d9e909d7b3ee55da29c9cfae92a81baba7da25a483c5c1d16083d",
    "generic",
    "test/taste-corpus/r14-living-off-to-one-side.good.arch",
  ],
  // RM9.20 (was e7d238dd)
  [
    "bc4731b4da766082409db79f09ea12a7014bb48046d0ffc2ff781b16151355f7",
    "generic",
    "test/taste-corpus/r15-bedroom-off-living.arch",
  ],
  // RM9.20 (was 6e631463)
  [
    "e5960d7d9b19f4fce691c40906ed81be3f380da0a19af0ffe966e3508b57d485",
    "generic",
    "test/taste-corpus/r15-bedroom-off-living.good.arch",
  ],
  // RM9.20 (was 1e30dbd9)
  [
    "f628c9a0eabc4f398826091504ad750a479448a78d2244af12c4153271e18e82",
    "generic",
    "test/taste-corpus/r16-door-mid-wall.arch",
  ],
  // RM9.20 (was d84539c5)
  [
    "d75683a5dae34f54dcf3537e0ba09f6ddcc40204b7c42daabc0b9191cb3b059f",
    "generic",
    "test/taste-corpus/r16-door-mid-wall.good.arch",
  ],
  // RM9.20 (was 1ec0e590)
  [
    "37be43727bda27eb854fca81bb7a087efd80602329221a268016e06b9cba37c2",
    "generic",
    "test/taste-corpus/r17-staggered-partition.arch",
  ],
  // RM9.20 (was 6055b079)
  [
    "4d04a7c646743197c1c1cd29c2f951f8b4b28088e3957bba5a44c4548cf804c9",
    "generic",
    "test/taste-corpus/r17-staggered-partition.good.arch",
  ],
  // RM9.20 (was b29da10d)
  [
    "a2fcc8e8b7d2bc5535d88de2be27aa2f3d9271cd1041fe011c343e7fd25317d3",
    "generic",
    "test/taste-corpus/r18-l-shaped-bedroom.arch",
  ],
  // RM9.20 (was 44a5369d)
  [
    "e4b12b1766e395f10d16a4f40655c33fea2e4170e8501ff06cb6b3046fc505cc",
    "generic",
    "test/taste-corpus/r18-l-shaped-bedroom.good.arch",
  ],
  // RM9.20 (was 0353048e)
  [
    "ef88e3071a02406dc7c5ae5f76cdc66fa62b8f1f885cf7df6327b83e0d650548",
    "generic",
    "test/taste-corpus/r20-bath-off-the-stack.arch",
  ],
  // RM9.20 (was 70a6102f)
  [
    "6c7dbbbc1dfb7a037d979a77136d551c7736be35c90d54063bde5078e10681c2",
    "generic",
    "test/taste-corpus/r20-bath-off-the-stack.good.arch",
  ],
  // RM9.20 (was 0240447c)
  [
    "615583085678f46cc1247c6c960314e5dcada7b7b2b82400f9eba9ee28efaefb",
    "generic",
    "test/taste-corpus/r3-living-behind-corridor.arch",
  ],
  // RM9.20 (was 938bdf9f)
  [
    "7345e82a7c0710e3a4286e9be37b3e66031e6a651124cfa283ec9d0755e31fac",
    "generic",
    "test/taste-corpus/r3-living-behind-corridor.good.arch",
  ],
  // RM9.20 (new row)
  [
    "be7a935f699ce820bc2212f32a68af66023097919820231dc37443b3055ea1e7",
    "generic",
    "test/taste-corpus/r38-door-into-kitchen.arch",
  ],
  // RM9.20 (new row)
  [
    "ab2a3255f5d48c94c25aa8e1b20a04259515bd57ff41d536558376136fb06d94",
    "generic",
    "test/taste-corpus/r38-door-into-kitchen.good.arch",
  ],
  // RM9.20 (new row)
  [
    "7b28cef23ba2c19d77fb9531b56bd2e8f7bf072c66c9375ae949e45cf884a896",
    "generic",
    "test/taste-corpus/r38-door-into-living.arch",
  ],
  // RM9.20 (new row)
  [
    "976b723ac934d396b35c555d47c4d078e22bd2a17b0e5512c9196bc6f0d0b808",
    "generic",
    "test/taste-corpus/r38-door-into-living.good.arch",
  ],
  // RM9.20 (was 139bc6e1)
  [
    "7827767704f899441b5dddd8b82558c803e00824d8bcf63ba9a2e4d8316162c0",
    "generic",
    "test/taste-corpus/r6-bed-in-kitchen.arch",
  ],
  // RM9.20 (was 96864a7a)
  [
    "3200a9c087116e8dbd6cfc71cf032d5ecb9f2f0b4628051fae6a3fe7f811c161",
    "generic",
    "test/taste-corpus/r6-bed-in-kitchen.good.arch",
  ],
  // RM9.20 (was 95081dcf)
  [
    "7d73c4d96b498371c1a079c4716c2642520b2189fff44546e5bf4f905f2d7daa",
    "generic",
    "test/taste-corpus/r7-small-window.arch",
  ],
  // RM9.20 (was 2a394070)
  [
    "9473aa6949382ee18e71c23d8b41e0d68fd6e43e292351825b3ba20a801e80d7",
    "generic",
    "test/taste-corpus/r7-small-window.good.arch",
  ],
  // RM9.20 (was 4a17794d)
  [
    "379e924ea026c2729b737117d746b75da73893d4f4d0784d82c48ccf3161ea1c",
    "generic",
    "test/taste-corpus/r9-long-bedroom.arch",
  ],
  // RM9.20 (was 37d20837)
  [
    "57f3b9b39b5507f99a19b045cc0f9eea0d734cd4790a523af150c9840a270d39",
    "generic",
    "test/taste-corpus/r9-long-bedroom.good.arch",
  ],
  // RM9.20 (was f7d02864)
  [
    "8236b731f35b8a169f79fd4c25c4d75e7825f4911faafe3b2080796e63f7459c",
    "cn-residential-advisory",
    "examples/accessible.arch",
  ],
  // RM9.20 (was b81fcb9a)
  [
    "b90ea467d6b7ed24d8371ad32fba8c6147f3b015882261a3b213085ea3fd8599",
    "cn-residential-advisory",
    "examples/aquarium.arch",
  ],
  // RM9.20 (was 77a45a8b)
  [
    "cd9d4c2c6a312e18ebfff311ba003d398e5a523d0be6644b20d8dc98a30cb9e8",
    "cn-residential-advisory",
    "examples/attached.arch",
  ],
  // RM9.20 (was 6f2e852b)
  [
    "b9346c3338c822853b663947447f5a4207c850234d5112cbb754f72e273b8a2e",
    "cn-residential-advisory",
    "examples/bungalow.arch",
  ],
  // RM9.20 (was 071c04dd)
  [
    "77a5be710c632f522e1b76d088eb0fd940e2dd5cf8dbfdb80ae264aa9d8cde85",
    "cn-residential-advisory",
    "examples/classroom-block.arch",
  ],
  // RM9.20 (was 3da01b55)
  [
    "9771cbf040090637cae6849410ba2abf948edffd5f2d45538a3ba97fb84144d6",
    "cn-residential-advisory",
    "examples/clinic.arch",
  ],
  // RM9.20 (was fd55323d)
  [
    "ec14d7d2ea6c4776b7bd873c37083708f1f3af4c6ac69a042f0f3afcd2a5d592",
    "cn-residential-advisory",
    "examples/corner-cafe.arch",
  ],
  // RM9.20 (was 9d003732)
  [
    "685ec4676dd560a02084f30026e28a436c8e319f3688a404f216c846c9dbb961",
    "cn-residential-advisory",
    "examples/courtyard-family.arch",
  ],
  // RM9.20 (was 71c12dd8)
  [
    "8617a6678af29e906094943dfbff5651bb30c776fac028f60cefee2736808913",
    "cn-residential-advisory",
    "examples/courtyard-house.arch",
  ],
  // RM9.20 (was cf1120b5)
  [
    "23383644f6afbdac89c9df45ef57d7452a46a31bfcdbf71c3dc9d62e3fa48946",
    "cn-residential-advisory",
    "examples/furnished-flat.arch",
  ],
  // RM9.20 (was d8cbfcaf)
  [
    "5c0fe6afbbf2594c3297d32de1de1ded838fd9fa47edb7a383a6133f1f11790f",
    "cn-residential-advisory",
    "examples/gallery-l.arch",
  ],
  // RM9.20 (was def56eca)
  [
    "1590afa3c8ecbac9e18f73e45d5740a3b26170c72513ca4924b4148d8debec0e",
    "cn-residential-advisory",
    "examples/garden-house.arch",
  ],
  // RM9.20 (was 0ea35fba)
  [
    "e81c569176231caacb43881d3c80ad7c9e5ecce375a0ee51cd200ad8e7cd78fa",
    "cn-residential-advisory",
    "examples/garden-loft.arch",
  ],
  // RM9.20 (was 2b42a8c2)
  [
    "15bef8cf827713c840a25ab82c97b4d324634ba026f250a2ee06ce24c6b0d376",
    "cn-residential-advisory",
    "examples/hexagon-pavilion.arch",
  ],
  // RM9.20 (was 83d2dc6e)
  [
    "bc1c7715eb9ce380b75ec2573a299b3d4bc561be12d0de97ede6e820a5ece0b7",
    "cn-residential-advisory",
    "examples/hillside-villa.arch",
  ],
  // RM9.20 (was 0e73353c)
  [
    "b192f29b99c2ee0df047c58cc34d340d50ab00dfe4bf4c489cae7be580e36fa8",
    "cn-residential-advisory",
    "examples/imports.arch",
  ],
  // RM9.20 (was d224f47a)
  [
    "189afe25c6c321b867dffd92739e99edc83c879498bebe11219feac25aa73d3d",
    "cn-residential-advisory",
    "examples/knob-flat.arch",
  ],
  // RM9.20 (was 8d7699f8)
  [
    "306ec05ce4bdd2f6904a39d207507447edc0bc4d9ce0945c7ecaeffb549a2252",
    "cn-residential-advisory",
    "examples/laneway-house.arch",
  ],
  // RM9.20 (was 28e9d0ce)
  [
    "044f9cc129e0e119c88969618ceb4aafa3f0ffca9f44c032ea6850ee3a76f047",
    "cn-residential-advisory",
    "examples/library.arch",
  ],
  // RM9.20 (was 1a40fca7)
  [
    "19b7733dd41afdbed7a199c92f8f83322a5654b34b791d88a266fa73e2597d69",
    "cn-residential-advisory",
    "examples/materials.arch",
  ],
  // RM9.20 (was cd41432a)
  [
    "5ee52dd0eba6846fc58a5eec63edc277f587b4afd5d735db20408f8f731cb030",
    "cn-residential-advisory",
    "examples/museum-wing.arch",
  ],
  // RM9.20 (was 1a8f5e91)
  [
    "d34b3e835cf08ab51495ca07d0e808caec04dd9797ab722035b138fcf472f6cb",
    "cn-residential-advisory",
    "examples/museum-wings.arch",
  ],
  // RM9.20 (was 9ee28984)
  [
    "9344dfc2ae9f6409b6dacc1e42b4b410b2ef09ed37bdc93faf1454486bc7aad0",
    "cn-residential-advisory",
    "examples/museum.arch",
  ],
  // RM9.20 (was 264f303c)
  [
    "8667701dcd03721450b4552750212b2d25518d99e1422914ffe108c7841246ac",
    "cn-residential-advisory",
    "examples/one-room.arch",
  ],
  // RM9.20 (was d6577831)
  [
    "0eef3566fdf6e0efd84c502bf426301f44c6b8c2ef838ec82b7f176e0d734917",
    "cn-residential-advisory",
    "examples/parametric.arch",
  ],
  // RM9.20 (was f215edc9)
  [
    "8022599063970355c9a3f83c3b7af0c6ac50aefb37a9a9aa78e5412e9eb8c865",
    "cn-residential-advisory",
    "examples/practice-office.arch",
  ],
  // RM9.20 (was df3018b4)
  [
    "5a4ebfc69260da42b7bba82fb1fd8833c7c0453393c590c57346209bf3b1cc1d",
    "cn-residential-advisory",
    "examples/relational.arch",
  ],
  // RM9.20 (was 9a058d52)
  [
    "6394b2c1a7f9d3389b6aef8b71b45fb69cb2aa3d6c4b8853a723651b9e37c8e1",
    "cn-residential-advisory",
    "examples/remodel.arch",
  ],
  // RM9.20 (was 147dde30)
  [
    "7d70296a39719bbbb8b81b2bf3716f218a9645a64526b71ea33a80a01294d250",
    "cn-residential-advisory",
    "examples/sheet-notes.arch",
  ],
  // RM9.20 (was d56b7a95)
  [
    "c76c8b9b007cd99ff6cc1fe1b6b8f97593cc89190063750336b00e6e890213b9",
    "cn-residential-advisory",
    "examples/studio.arch",
  ],
  // RM9.20 (was 9fb65782)
  [
    "3103d61d055d220d4f64d9aa3639cec8fbdeda6a3d9430126ea82c5875fa1cc0",
    "cn-residential-advisory",
    "examples/terrace-row.arch",
  ],
  // RM9.20 (was e52a7818)
  [
    "8b8eebe5aa1bd571648bc85f041872a72532340bb876f7ebccd15e2fdb62975a",
    "cn-residential-advisory",
    "examples/themed.arch",
  ],
  // RM9.20 (was 7d2eb181)
  [
    "5dbe796f0e0146f4d1a8d0b2ab3dced7f87c458d04bc848a89b525d35b91a34d",
    "cn-residential-advisory",
    "examples/tiny-house.arch",
  ],
  // RM9.20 (was c1ffe1a9)
  [
    "8b1daf2f77754b47e6ab71e80c5af0efbe59f1b26ff1705c4f144996f78765a1",
    "cn-residential-advisory",
    "examples/townhouse.arch",
  ],
  // RM9.20 (was d11a4960)
  [
    "f417439d4f45c69f5c760bb186f7c319d31bc5b11f631b69e4c800904b1617e1",
    "cn-residential-advisory",
    "examples/transit-hall.arch",
  ],
  // RM9.20 (was a767fb38)
  [
    "fe22df5068c96f6a4e286e0ac9658b1486cc2306c7846632ee8b5618973f6a1a",
    "cn-residential-advisory",
    "examples/turning-stair.arch",
  ],
  // RM9.20 (was cd336d92)
  [
    "f6d70f741309159a8fd02847811c3d16e51cfd2399d58da97b315e298441a192",
    "cn-residential-advisory",
    "examples/two-bed.arch",
  ],
  // RM9.20 (was 6f113e2b)
  [
    "723b42d28cd73507298869244f8c720d42fc51b83a698a560f5037fe3fe3d9ae",
    "cn-residential-advisory",
    "examples/two-storey.arch",
  ],
  // RM9.20 (was e46b579d)
  [
    "f4bbbcbb06c2a4c1bc313901d3cd2381ec1d0c639ca6f53b4831876cee45892c",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.arch",
  ],
  // RM9.20 (was e46b579d)
  [
    "f4bbbcbb06c2a4c1bc313901d3cd2381ec1d0c639ca6f53b4831876cee45892c",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.clean.arch",
  ],
  // RM9.20 (was 9ceeeea6)
  [
    "59bdc8f7af1e391347073191842fa0790401ca78db90dc5184c6bdeafd20fe22",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.arch",
  ],
  // RM9.20 (was 1a323e3d)
  [
    "7fb4911acf640efa468280a5b8e54486a4cf0ba48da363ba29f308b3031a1526",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.clean.arch",
  ],
  // RM9.20 (was 69147107)
  [
    "b1e1b7a8d814bdf031194316c517bc2e9c0f27106d54c85df542bba446783934",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.arch",
  ],
  // RM9.20 (was ec3007c1)
  [
    "814dd3c82112eabb4a9d383ceea0ab2be3971f95dd48096184e01296d1506396",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.clean.arch",
  ],
  // RM9.20 (was 922688ed)
  [
    "19a9ffbd09a896ebfd69da84bd9f74544abf768bf10f3886bd23a1c215c6c6e2",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.arch",
  ],
  // RM9.20 (was 70ac7ecd)
  [
    "251a9709f0209af987d7e9cd3ec0aaa30fb162813c3490345bdc46250885afbb",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.clean.arch",
  ],
  // RM9.20 (was 926ecca2)
  [
    "e0631a5dd41fc97defc3a2dd68f1b975aaa715a18815bf87fdf87976e162a543",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.arch",
  ],
  // RM9.20 (was 2b61f8da)
  [
    "34e0607b007819556d6e664e879e990fe440ef6b3fbca12c28b389e26dd78ef2",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.clean.arch",
  ],
  // RM9.20 (was 8e0ba09a)
  [
    "ae57e6f60fff38f9c7a96e38d7c845c7837d58dbadb2c45b3ba78491b3ba456b",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.arch",
  ],
  // RM9.20 (was f7c299cb)
  [
    "d6ae9b52cab7205177e660dc32d61b3c107a1bd01404a7bb05a53bafafa3b7f7",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.clean.arch",
  ],
  // RM9.20 (was aec885f2)
  [
    "d48d001ba405282d0f44ab1526b8ecd1914947be913756cf05d8e29bd478c9be",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.arch",
  ],
  // RM9.20 (was f2cd2289)
  [
    "ce29b33c80f4a9244d958aec5ab2089fafae306e219501be52d24a7f97d03252",
    "cn-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.clean.arch",
  ],
  // RM9.20 (was 55241277)
  [
    "d01ce4e5394eb3a8ebfc6c9cdce4f82ed8a3d152bc20b0fd7157410f899922ad",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.arch",
  ],
  // RM9.20 (was 9defd7ec)
  [
    "d3f23b4a56aaf5f5c76a491c13286cda0acc202e18a7028f07dffe63a377b7fd",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.clean.arch",
  ],
  // RM9.20 (was bf8ed656)
  [
    "5d24b6c635837494716cae6aa53e9ff5434baeb30bf7dd6ebbfd3851bcc87963",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.arch",
  ],
  // RM9.20 (was 8fc270c6)
  [
    "e4e79ac402641af8ffc63b4b7bb7049c0e93a3beb0f52fb1daeb7a1b37049b85",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.clean.arch",
  ],
  // RM9.20 (was 171f63c0)
  [
    "4dcf06103ef3615000a3617853f791f836806555b0679b399ec520610c709fe0", // CV11 (was 66e1e919): W_HOB_NO_LANDING registered
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.arch",
  ],
  // RM9.20 (was 3f76d5d2)
  [
    "2137d5ba4484366960ab758d1f5a1a8242b75ead408a425085e2a45a5d16036c", // CV11 (was 67746d0f): W_HOB_NO_LANDING registered
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.clean.arch",
  ],
  // RM9.20 (was a75f8467)
  [
    "d6c43bb5228180121934ff353d8cfce21ac587768d4a692e1035d6df42070ab7",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.arch",
  ],
  // RM9.20 (was eba93d29)
  [
    "e59ec7ba72ee33cdb687c33b35f7c4595796f6e988c7beb2a01cd5015933b69a",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.clean.arch",
  ],
  // RM9.20 (was e7abd3e7)
  [
    "5f881f91ee6151745b89e9bce3a54e6e7971521f3de3bfd7928477d297e70bf8",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.arch",
  ],
  // RM9.20 (was 8db60847)
  [
    "a5d85c70bb13dee94c47c1d02dd5dd15331aeffc0522a81d49ba51b66999d3c3",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.clean.arch",
  ],
  // RM9.20 (was 297d2a3d)
  [
    "b844f8a44ea810e8479207ebe65c4091d27d61c404e97edd69ddf06518f05a30",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.arch",
  ],
  // RM9.20 (was 6b302cea)
  [
    "0dd41257c9673153e5afff38aac53e21ad0bd3197aaa750e24cfe813c8768d7c",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.clean.arch",
  ],
  // RM9.20 (was 32d41f92)
  [
    "7ed2ace986e0671583dd16cf3230e671e852c898194cd48bfff235997c29f9e2",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.arch",
  ],
  // RM9.20 (was 9560b531)
  [
    "48e3edccf1bb1ccc0cdd8f99938203f2d396433f7158819c5294b857bbabedfd",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.clean.arch",
  ],
  // RM9.20 (was 0cd9037f)
  [
    "6dbd1b2b1028b9bf7bfcc01ac141c083cad9a265b0ce21071d082382a18871fb",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.arch",
  ],
  // RM9.20 (was 26b3b4f1)
  [
    "26fe0b81f694614a4b3101eb204f27e238600ff9f340a30ed2b27ab052147dd9",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.clean.arch",
  ],
  // RM9.20 (was 5ef82dfd)
  [
    "91a654ad1c71a86a582bb9ebcd25f7b781f7c577e21aace488d3d2d40e7f5155",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.arch",
  ],
  // RM9.20 (was 5ef82dfd)
  [
    "91a654ad1c71a86a582bb9ebcd25f7b781f7c577e21aace488d3d2d40e7f5155",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.clean.arch",
  ],
  // RM9.20 (was b315b10f)
  [
    "d8714beae14f62b1ed557ee6d3a3007bd97e83c34765bcba6f3eafd64c4b2c3c",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.arch",
  ],
  // RM9.20 (was 1f976da8)
  [
    "069726bdf5350c5962c69e99f81b2c2450fdfd05ccc3663db7734554baf17a22",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.clean.arch",
  ],
  // RM9.20 (was e46d10a5)
  [
    "a1e64b2cd07d03b770905e00195997dd8c9868272641c1d1df2b3dad08a2b667",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.arch",
  ],
  // RM9.20 (was 7892cc32)
  [
    "658375c49897fc1d566bb1d1202540db6ce59b8d35e421cd058714b3dcf29157",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.clean.arch",
  ],
  // RM9.20 (was 2499c628)
  [
    "6eade61503c1efff6691d85c85cb8b0e5319e899500af372b51076896d8406be",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.arch",
  ],
  // RM9.20 (was 6f6ff943)
  [
    "713e13d1602cbc67405d8f8fcbfd5993d73f2e92fd6e615fb545ca651e3b0ddd",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.clean.arch",
  ],
  // RM9.20 (was 90d8e501)
  [
    "17dc6dddbd6902963b75851ad99ad6a4e50b057d6080caedcfb6e8fc869f0c00",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.arch",
  ],
  // RM9.20 (was 70f4db48)
  [
    "c22341c65c394e8053514290c6b6a20acd156800f102f57ba8c9cd3cfc078cf3",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.clean.arch",
  ],
  // RM9.20 (was 12a2041b)
  [
    "118fbe057100fbc3ad3e1e1ce84dde30e55b1069a0384ead1c6fc61baa84e5d5",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.arch",
  ],
  // RM9.20 (was bc238666)
  [
    "a468abf3085bea5aacd02dfeb8d7d248bf95a4c46632109802840a03a4b33e49",
    "cn-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.clean.arch",
  ],
  // RM9.20 (was aff4742c)
  [
    "89d64df2068fc8beaf2e405cff82329bbbca5ff8101abf2c665a8332b4316699",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.arch",
  ],
  // RM9.20 (was d5747885)
  [
    "c36015aa01b72a0178f6ef3fb67f731f50bf3617800f527d94eda695849edef0",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.clean.arch",
  ],
  // RM9.20 (was 5f315bc7)
  [
    "d8b7495e7d727dfc1717c3b72d82831edae5629537db9bc0af124380e11a8937",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.arch",
  ],
  // RM9.20 (was c0480cca)
  [
    "d09b425492eedc0519fc54a81a936e3b77134bd7c76f72154ec569289f1ba0f6",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.clean.arch",
  ],
  // RM9.20 (was 5dfb14b6)
  [
    "f0d081b3acad45cc0e94983ca9dc237e9504cdf7a11c9d82a9b3d4b0f45a0052",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.arch",
  ],
  // RM9.20 (was debd9d14)
  [
    "841d431a69d294b3ebd7550b972a4d00b4aa24e019f67a6469dccffdd6d032b1",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.clean.arch",
  ],
  // RM9.20 (was c6715296)
  [
    "a7c4f74124bb0ecfc76ce904cf6bb3ab0384ea4f5376c0def3097c4ea33db5a1",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.arch",
  ],
  // RM9.20 (was 9eeec2e8)
  [
    "bedc14976ce5424b9d052f7b8ecdc1d331eaf83fe830d266f8e38718e5828e83",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.clean.arch",
  ],
  // RM9.20 (was c40f3f15)
  [
    "948fa9c5d0fbee1345af07bd0e37d94bd45ddcc8a899ca2ca9b2dbd43caa6c8e",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.arch",
  ],
  // RM9.20 (was 56efd7dd)
  [
    "705d93c0da166e70eeded788da0006d2c91222df5f37edc1babb9e7008c76886",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.clean.arch",
  ],
  // RM9.20 (was 56efd7dd)
  [
    "705d93c0da166e70eeded788da0006d2c91222df5f37edc1babb9e7008c76886",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.arch",
  ],
  // RM9.20 (was 56efd7dd)
  [
    "705d93c0da166e70eeded788da0006d2c91222df5f37edc1babb9e7008c76886",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.clean.arch",
  ],
  // RM9.20 (was 162926ed)
  [
    "4df3ae604b5ebea08b8ab3b32bdcdd4aa8c7f3e04a931434499e837ce0d33188",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.arch",
  ],
  // RM9.20 (was e3c79c29)
  [
    "283b86b1cded74f67ecca2d94d88e9322b772b414d2b7dffd4865cf38f88823c",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.clean.arch",
  ],
  // RM9.20 (was 86d4484a)
  [
    "1b0487f72b1975a5078025aea11d60204d85ef346718b712f9c28d79f6cec4cd",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.arch",
  ],
  // RM9.20 (was a46b447d)
  [
    "bf4b28ded9dc00d6f8542e56c934eca822efc3437fe96540125327e76b349bdd",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.clean.arch",
  ],
  // RM9.20 (was 7e8ca853)
  [
    "59f2dd1192be2e53f5ea5b0eebb4af2a3082b7ef574ea976dad46f1ffe766e1e",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.arch",
  ],
  // RM9.20 (was 49efe156)
  [
    "6e08a556b0c8570b8f9bdcdf47a22b74da9d8c9454b2b5da15ba4f3aa47ed47d",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.clean.arch",
  ],
  // RM9.20 (was e80fc628)
  [
    "e100ab7f8d28d263512fe1f07c759aa5e7594c76639932209197f44811671c88", // CV11 (was a3ba4e28): W_HOB_NO_LANDING registered
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.arch",
  ],
  // RM9.20 (was 03ae94ba)
  [
    "f8212bbddf9aec27d0e5f63c5850d8556fd137db85106af8cc6f422f0b44e7b3", // CV11 (was 0550c7a8): W_HOB_NO_LANDING registered
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.clean.arch",
  ],
  // RM9.20 (was 58528c35)
  [
    "a43bf6dfe2bbeb9bb9622a4774693394053f0dea63459da2a0f3660e09b7e80a",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.arch",
  ],
  // RM9.20 (was 2f7539c7)
  [
    "cb230d77c5756ec1b38c35ae9a3a7485992b915b184fe203aaa6b41ee285e23d",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.clean.arch",
  ],
  // RM9.20 (was ae417aea)
  [
    "f766e31d01643b8e2711c47b2ecce14c2e2e44aeb0fd63c24f98aa7491d8e118",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.arch",
  ],
  // RM9.20 (was 1546affe)
  [
    "faae6141068041f499925803019ef062793031050b7a5702b15e189835b4a6e8",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.clean.arch",
  ],
  // RM9.20 (was 81dfc5cc)
  [
    "1f75b5ca3b4d93c3feea6d59d90f4b98362581a560d23dc0eb4f47ceedf4bd41",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.arch",
  ],
  // RM9.20 (was 1546affe)
  [
    "faae6141068041f499925803019ef062793031050b7a5702b15e189835b4a6e8",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.clean.arch",
  ],
  // RM9.20 (was 282992e2)
  [
    "24dfa761701cc797b6a3f0fe82e4741261a86b72b42535d8511961d449f5f394",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.arch",
  ],
  // RM9.20 (was 547b18a5)
  [
    "a63cd9365a1f088f61205fb079d699fd7259968c6e8b642bcb7b5a8dfc24bced", // CV11 (was 254a5b79): W_HOB_NO_LANDING registered
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.clean.arch",
  ],
  // RM9.6 CV11: new source
  [
    "02723676b010f39cea541da466243055cc682e6eeef35105f1b1752de7016fb5",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-no-landing.arch",
  ],
  // RM9.6 CV11: new source
  [
    "8505dfc9048d15c956cfc8068aa40874db7cc7c812f5f07cd98ccdd655eac55a",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-no-landing.clean.arch",
  ],
  // RM9.20 (was 8e4666e6)
  [
    "15147ee65f446aaacd1cd410a38f2de80be6e8049db9bd578f103b70578375ea", // CV11 (was b279d9b8): W_HOB_NO_LANDING registered
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.arch",
  ],
  // RM9.20 (was d8441eca)
  [
    "8739c920adde3707e7e2536d37caf548f729e6662ba00a045f1607d3586751a5", // CV11 (was ee108743): W_HOB_NO_LANDING registered
    "cn-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.clean.arch",
  ],
  // RM9.20 (was dc57b2b6)
  [
    "9a3c25e5f9421ef81372cced1c6e6bbd50c57b9e3657d31745f4ec51e9ead11f",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.arch",
  ],
  // RM9.20 (was 9ccf1149)
  [
    "05c95131ad1163178a13b8928b672d2d60711ed630655668374a0020b3e98b0f",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.clean.arch",
  ],
  // RM9.20 (was a0dce32b)
  [
    "54a8af35a8845e0d96a1b534add92eeb89e81c4590fcf9a0d502d8bd767f8f1e",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.arch",
  ],
  // RM9.20 (was ae2e2c02)
  [
    "bcd752baf0055bd0dab34677601a29ebc1b10fa9a6a020fdba11d2bda68e2091",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.clean.arch",
  ],
  // RM9.20 (was 2b7b070d)
  [
    "cf8accfb702fa041b54be85e614bc42a665c7e8b8e30ea9a381daddb131b2ba0",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.arch",
  ],
  // RM9.20 (was ca9e345f)
  [
    "592fdb7360d93db2092d89d0c691121a3100b48febe6fdb23e702d4f7837e6dc",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.clean.arch",
  ],
  // RM9.20 (was 315c3ac2)
  [
    "e37fedf8185e2023dc0e824e229b0089bfabae00308ce3c0cb35059c11cd99b9",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.arch",
  ],
  // RM9.20 (was 09136a00)
  [
    "6bc7cb9523405a85a2a3478880e5c8262b05fb1524a50ad56eea08eacc943676",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.clean.arch",
  ],
  // RM9.20 (was b0deb742)
  [
    "87fda744715a2820255a5f9ed3f02bd473d8df5b4b050cc0bae039dc12a6209e",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.arch",
  ],
  // RM9.20 (was 416e4274)
  [
    "534b62661dc987e914a2f6ac6f47ede65c6889b2a55d087936b25eb02eca6835",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.clean.arch",
  ],
  // RM9.20 (was b89de811)
  [
    "381c380fbc2b07ed6029b57b3a7c832081f37d60e3a4ce83fd129b3affb498b0",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.arch",
  ],
  // RM9.20 (was 1546affe)
  [
    "faae6141068041f499925803019ef062793031050b7a5702b15e189835b4a6e8",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.clean.arch",
  ],
  // RM9.20 (was 33e2dc22)
  [
    "c87bb2543c663188d9f40d407073a497f5b263c74502370e827f480ae5d60557",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.arch",
  ],
  // RM9.20 (was b65c21a9)
  [
    "5f28dce7d0a22d96e543a7b19e8d8ed041762f47306c2397fb061e682a598da4",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.clean.arch",
  ],
  // RM9.20 (was f414cf0e)
  [
    "9508bdde390639fc2fa2771006e8eb215cefdc150ef8654b4ef10d822f7d962f",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.arch",
  ],
  // RM9.20 (was f414cf0e)
  [
    "9508bdde390639fc2fa2771006e8eb215cefdc150ef8654b4ef10d822f7d962f",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.clean.arch",
  ],
  // RM9.20 (was b3298463)
  [
    "acdeb0b1280f16c079fc5f340128b59f7bd1a39c71c2bed4f84b189c0f027635",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.arch",
  ],
  // RM9.20 (was b3298463)
  [
    "acdeb0b1280f16c079fc5f340128b59f7bd1a39c71c2bed4f84b189c0f027635",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.clean.arch",
  ],
  // RM9.20 (was abcecaa8)
  [
    "f54f4ee6adf826f82b9b524638346a77d5354e6efdb3233eb50fea9f2c8f5abd",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.arch",
  ],
  // RM9.20 (was abcecaa8)
  [
    "f54f4ee6adf826f82b9b524638346a77d5354e6efdb3233eb50fea9f2c8f5abd",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.clean.arch",
  ],
  // RM9.20 (was f49fdd31)
  [
    "056b7521f070a76edd2b3d5e4a94402372dd5d83f7328175bdda30e9250247eb",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.arch",
  ],
  // RM9.20 (was d4300d0e)
  [
    "d4c540709a492babf6dd19103d939009e460b522b725d2ad5d80928df47bd71b",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.clean.arch",
  ],
  // RM9.20 (was 8056d582)
  [
    "746adbf9c4e00d49cc8fc143ea8d16e378d400e76502dcdb334e5cc293235374",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.arch",
  ],
  // RM9.20 (was d13da3cc)
  [
    "102621b38571c36b46491324dca6547c6b649eb9e5c909b9296f6d833adfc909",
    "cn-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.clean.arch",
  ],
  // RM9.20 (was ced7260f)
  [
    "53c0929c1ccfab91b58364bf057ffe2097595a086204e00346a8050fa660af3f",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.arch",
  ],
  // RM9.20 (was 4b35471a)
  [
    "1f1c00aabad03c21fc82d5351caf91dccd47b3872282ce422e2c060e91410b0f",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.clean.arch",
  ],
  // RM9.20 (was 5f9b32d1)
  [
    "53a63beb108464f97bdef385776411cd90510b66e39c3cc262d36f4cf20be543",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.arch",
  ],
  // RM9.20 (was 18a64d59)
  [
    "85d7be3254cdde2ee3572142eff80c149ff007a6fe18af0cef09f313c8f35ef8",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.clean.arch",
  ],
  // RM9.20 (was a4e641ac)
  [
    "43c63e711d5c0b0543d65babd8f56bef3a3ff4525110f7f5beb48d6ea7cb27ed",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.arch",
  ],
  // RM9.20 (was bf6c9256)
  [
    "8f22000496479262dd6fb26a2ce0b92f6ca50e46ce9e6c07781683192bb67937",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.clean.arch",
  ],
  // RM9.20 (was a6859697)
  [
    "b57c7550308404428432e21fe6a54ddec04cce15abc87e99d8bc40741c25e30e",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.arch",
  ],
  // RM9.20 (was abf5bea0)
  [
    "134c3c35d3e6e9ade49149f41891696c1d5a4d1024a9db60cd8fd5c3acec2606",
    "cn-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.clean.arch",
  ],
  // RM9.20 (was 9c56649f)
  [
    "d8440afadf0efb794c7483a0bb6bdc1f8b0bf179402158f6b5bcd7acdb3a1d84",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.arch",
  ],
  // RM9.20 (was e66cedd7)
  [
    "7812a83955f5962d2119bf9fa5ea465cd8b60f36ad716c29059bd7a19b0d4fee",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.clean.arch",
  ],
  // RM9.20 (was 0dc67a52)
  [
    "c276d52e9d7db58f10522b07b2949e25773056244e240acef2e530b2f389a419",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.arch",
  ],
  // RM9.20 (was bb2aa72d)
  [
    "3e6ed5d3bcb08de00f127ce78c76f700fee7053f72146bb1bd6c944f8e927232",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.clean.arch",
  ],
  // RM9.20 (was 6b35f36b)
  [
    "18ed27ea43a213b5c2105e7e5d3c727fa7c7412eb9c98cd37ced46ef8ca4a744",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.arch",
  ],
  // RM9.20 (was 06a33f65)
  [
    "3165e5e6c46c20fea2a85b1d49c168564ed90fba1bd812f18f888098284e802b",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.clean.arch",
  ],
  // RM9.20 (was 5aa938ce)
  [
    "67281a822c9c67dd6bfbe64b03c625efb22fe955692f901156c4c3077fe17a26",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.arch",
  ],
  // RM9.20 (was 22a91704)
  [
    "af78ed4c6ec62eccc375c7b9ef7269e7ed9dc6377f46b0bc28ce3a41c93ef942",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.clean.arch",
  ],
  // RM9.20 (was 56590a69)
  [
    "527a8f70c65a5274acf592adba43c5d50297e8b565dce8cde1e93ee8190d50bc",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.arch",
  ],
  // RM9.20 (was 9feee94c)
  [
    "6d8573b39c0e1c5c2ae4f64db6d9b14d9c94459b4a13196af8894bfa3d7eeff6",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.clean.arch",
  ],
  // RM9.20 (was acbe5618)
  [
    "178fb7816390c6e6224ef50dacf353b6cc9951471353890a45b16aeffe406666", // CV11 (was 6c1ba2ac): W_HOB_NO_LANDING registered
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.arch",
  ],
  // RM9.20 (was 8353c58d)
  [
    "9d3f35328cc3fdb10d82d2be7937493f9efe20bee181bc6de66141358cbe9a1e", // CV11 (was 27f324e0): W_HOB_NO_LANDING registered
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.clean.arch",
  ],
  // RM9.20 (was ad44dff7)
  [
    "381fca59f690ee12b8b4eadd2a52d0d7259721ef50f0b05ade18e55778f214cf",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.arch",
  ],
  // RM9.20 (was f8d69424)
  [
    "c80b0b63fe65c8d3696d30e231cfaccf17b84f6b9d4709ee3b50f5ecb16219f1",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.clean.arch",
  ],
  // RM9.20 (was 543af7d8)
  [
    "bd17348bee4bc55e6a80b8d72d34aa10e5bcd270ecaace882ec0997103eaa628",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.arch",
  ],
  // RM9.20 (was 74071d31)
  [
    "e9113a524b17482398f6b8946c96a5b007a4ae649cf0e13ce6d396155a7ba3dd",
    "cn-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.clean.arch",
  ],
  // RM9.20 (was 72362517)
  [
    "72f211658285b95525f97f1a37e2b62a4b8b7c5785eac12a7dc2f9ad98db308c",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.arch",
  ],
  // RM9.20 (was d8b3b9c8)
  [
    "e157b51ade630f21dfaf8004e5581f2554fa5ef21ed40ec0825c2f0e0f38e128",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.clean.arch",
  ],
  // RM9.20 (was e46b579d)
  [
    "f4bbbcbb06c2a4c1bc313901d3cd2381ec1d0c639ca6f53b4831876cee45892c",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.arch",
  ],
  // RM9.20 (was df1add60)
  [
    "7bfdeb0e9da7ed4c2fff1934238019296799e19c73f8c51f78efc241f7ae8f9a",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.clean.arch",
  ],
  // RM9.20 (was 65b50b5f)
  [
    "33a1f00ed793152e9d38950c7aca2d3480fcbeafd63c01e4db0693e26ab47ab3",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.arch",
  ],
  // RM9.20 (was 1320b3b4)
  [
    "3ae3966911e7b18232d897077e815438a4ae5d7565842223af1fe4c55a2cd71e",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.clean.arch",
  ],
  // RM9.20 (was 40b877ae)
  [
    "923faeec508b796ebeee7ddaf13f88f8ee03d3d32e30d364d9b7173d4962adc4",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.arch",
  ],
  // RM9.20 (was 5632388c)
  [
    "c81222590155a62a0f28bd6dc88ae8133bba3f9df592364f4695e37de00915a6",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.clean.arch",
  ],
  // RM9.20 (was b7046730)
  [
    "d9b63cdef38458d81cde3342439357af8640b675e454bbc8ae12546699d1a57e",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.arch",
  ],
  // RM9.20 (was 2161e7c5)
  [
    "56d1767a37c5307386113d7998407cc3e09e76abc8368d44e49fc048836d840f",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.clean.arch",
  ],
  // RM9.20 (was f9d24c22)
  [
    "04a1c49dc7284583c913d2c974000b2cdc2db7df88c24a83afa893d0100056f8",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.arch",
  ],
  // RM9.20 (was f4a82035)
  [
    "4cbfbb0142318ed196e09d64dcfc8be8ec884800b0e5a3187e298073b8dff53b",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.clean.arch",
  ],
  // RM9.20 (was 556bb2bc)
  [
    "78254565ed7e1ca106b9cac8a3d9e81fe735fdeae9646695ece93b90615c9dac",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.arch",
  ],
  // RM9.20 (was b3b8b42d)
  [
    "e02cc44c1e4548871b74684e5c56e3899b927d4b2381ca82619446a96c4f0655",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.clean.arch",
  ],
  // RM9.20 (was e6fa0706)
  [
    "bf872c261f2433a15224fbcb4bdb5dca06f2a6e7dda48aa8963f6f6af2651a2e",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.arch",
  ],
  // RM9.20 (was 1e45a057)
  [
    "01287fcaaf8e7877beb03185c802832b272f67959f04faf718f68d2533b4c0b0",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.clean.arch",
  ],
  // RM9.20 (was f50d7eb8)
  [
    "192fdcf2e001de43e45549e0a3a8f53b805c5a5440eab606a3a3ae202bce8152",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.arch",
  ],
  // RM9.20 (was 57245815)
  [
    "2d668e2539fbf03308c336cf780bbb4f0ea1aa7c0b47165a4e744c7113a9220a",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.clean.arch",
  ],
  // RM9.20 (was e0b97edc)
  [
    "85888fe4326ab1f0a4e03b62c5cb6ec9571805f6c1704711c75a99a5589884e1", // CV11 (was 5289c925): W_HOB_NO_LANDING registered
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.arch",
  ],
  // RM9.20 (was bfe2e0f7)
  [
    "f6f4c34daa6a84ec5b5c8bd9ab16ab5d490426b8da4567430f11dd6ff3723bb0", // CV11 (was 7ce5a4c3): W_HOB_NO_LANDING registered
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.clean.arch",
  ],
  // RM9.20 (was 02e55df0)
  [
    "f9fd5c1e1114cdad4003f5b1bf46d662c42fed900c596bcdbb80287e4e59c9e3",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.arch",
  ],
  // RM9.20 (was 5614781b)
  [
    "02e0eaf2ac689ac44c8030275a8f51a32d9e32a801473e0e8ed4c51d939006ff",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.clean.arch",
  ],
  // RM9.20 (was 8e08c987)
  [
    "51eb8464f34f29c867eb9a0a28fb3bba383b25d6c9db40def5514ec72962ef2d",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.arch",
  ],
  // RM9.20 (was ded55c9d)
  [
    "7548d17a320235f8ecc1e068ac50c8e719b99b1ab6a49fdfa12e0b816b7316cb",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.clean.arch",
  ],
  // RM9.20 (was 9fbbe8ad)
  [
    "f2211d868578268ee928b7224768aa3c767f12955a6730ef7bc24ff1eae22d75",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.arch",
  ],
  // RM9.20 (was 11fc70d2)
  [
    "4b99dd9beb2d7a8cb2a96ce2e68132aabe61cdbe732fc8564ae4c915b59e4492",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.clean.arch",
  ],
  // RM9.20 (was ae461abc)
  [
    "8dfa748c69a45c868c539b44ece66330e3c363f052a83eb50ede2bbf52e194e0",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.arch",
  ],
  // RM9.20 (was 06c14404)
  [
    "5b23e41d7bd5d25e97482a7bb792c87822666dcf0677a9d6823ad02ec9b1b9e1",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.clean.arch",
  ],
  // RM9.20 (was 1b72f9f7)
  [
    "dfdaf67b5b111d1e15171889e2ed30d3d2254be94341a7fdc246b2ec9cc1d104",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.arch",
  ],
  // RM9.20 (was 979eb44d)
  [
    "687502978d812537715b8a8bb5bc2775b9c26de14b94d144d72fcafaad9fc55d",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.clean.arch",
  ],
  // RM9.20 (was 7d9882f3)
  [
    "a3662f993584f73d88090d30d6acf243d457bc07961b25a57b05b4fa95e13210",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.arch",
  ],
  // RM9.20 (was 2f4a6fe6)
  [
    "b9552d924857e0b16ee8c77f1635235e154fbb4fdb3eb446f47911e5e4427259",
    "cn-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.clean.arch",
  ],
  // RM9.20 (was 11c5fadb)
  [
    "15f0690ed054080a7443b23614fa265cefd42d9501b96532d8c6a4fca4260c4f",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.arch",
  ],
  // RM9.20 (was cd0294ee)
  [
    "932ac5edae77a248c7de3b99af894f8f5151f667bbf80b4de384de417f136642",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.clean.arch",
  ],
  // RM9.20 (was caa3ba53)
  [
    "b822b90decc08972fd85c8bda1339743b760804b6340e558fc43828f4b917e2f",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.arch",
  ],
  // RM9.20 (was 6fca7737)
  [
    "4a3ac8a3a640fcaba544b4d121b61706a7b59d10cb59458e808457139bb374db",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.clean.arch",
  ],
  // RM9.20 (was d521b91d)
  [
    "59dd1b1fc5a4f2ab8c3d72870e63df510d3992501c1eebd65a49074bd6bcc864",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.arch",
  ],
  // RM9.20 (was 4095117c)
  [
    "056c2aec576b63443cf330ef95bad3518a14d20d365c873732a2df34fd1e2217",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.clean.arch",
  ],
  // RM9.20 (was 1ac91695)
  [
    "8c50750225ca865e7b81b06e8002335c51626afdcc01fbb5fe4d91245b966254",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.arch",
  ],
  // RM9.20 (was 31d3905c)
  [
    "10a535b547b6557aa4c593c5104a8b31cdfd5413deb151f49310ddfcb52113f9",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.clean.arch",
  ],
  // RM9.20 (was 01ef9c50)
  [
    "578ee7fcbbfecaed1311427bc195055b4c8003f1900ee4b517ab9b8846f1495d",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.arch",
  ],
  // RM9.20 (was 4095117c)
  [
    "056c2aec576b63443cf330ef95bad3518a14d20d365c873732a2df34fd1e2217",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.clean.arch",
  ],
  // RM9.20 (was 498b1bee)
  [
    "ff652e3ab72ff088a9419e43ad8dce0ed65f805d07359eb51e372cc0effaf989",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.arch",
  ],
  // RM9.20 (was ddf42eed)
  [
    "9816fd989f1899aedd0080f91cfdce79b2212c1e334e51be75dd8cc758ea3569",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.clean.arch",
  ],
  // RM9.20 (was 678ddcdf)
  [
    "64dfc9623f717a9aa99a61d4053e27eb82bba81b114ff9d2b97df35d61bbae04",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.arch",
  ],
  // RM9.20 (was a9a5d7c1)
  [
    "cfb28bf9997e7c34eb5818a4696004d5fd2d41f96fbd1628e366d5a67369d9b0",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.clean.arch",
  ],
  // RM9.20 (was bac216e9)
  [
    "300411a36e3c9360c386b3590a7c308c5ed7ff2dba50661031dcbf4b492b4429",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.arch",
  ],
  // RM9.20 (was 4095117c)
  [
    "056c2aec576b63443cf330ef95bad3518a14d20d365c873732a2df34fd1e2217",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.clean.arch",
  ],
  // RM9.20 (was 06a0fd44)
  [
    "5549b44693e67d807e496fcfc5dad4776c78c5fe1404e31a15a3ad8a85e2bc3c",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.arch",
  ],
  // RM9.20 (was 722fcf7c)
  [
    "673cab33d1406262966087e831f77d3a13d2c4b9b19762abe00a7036f6667d26",
    "cn-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.clean.arch",
  ],
  // RM9.20 (was 13f15c02)
  [
    "27bd6a6439f93d189674f0335436fa6e08c76eeb78537999a1c875bbb25905bd",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.arch",
  ],
  // RM9.20 (was 9115ac2c)
  [
    "682c7b60d7f61a8b5831b727880afd75f081f4edaa8fd2ba89656bd3eb7a8fb7",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  ],
  // RM9.20 (was 06e7f71a)
  [
    "a3f5b38a1a6ea9e68cb6ee5da4fcebe808eb71953899ace57b440d415c750a8c",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.arch",
  ],
  // RM9.20 (was 5073de43)
  [
    "86fa1c415a23f5076e712f9d401d35b94b3f08baf5ffb1b7ec1dd1cbefbb6906",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  ],
  // RM9.20 (was e9d5ecde)
  [
    "91f8ea0d3c0620c0a0337fab051bb099dd8dea5143d98bdb7d06ea242b507d3c",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  ],
  // RM9.20 (was 0b212e15)
  [
    "c3814d5b54fe1c679d568f0a35a9638e511a3b45a24d4b4620dab914549af6ef",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.clean.arch",
  ],
  // RM9.20 (was 05b81c86)
  [
    "ad356ca20f7d1232fcde944cd6cf3702e3f36dd8417dc363923c343d8c0e393d",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.arch",
  ],
  // RM9.20 (was 1546affe)
  [
    "faae6141068041f499925803019ef062793031050b7a5702b15e189835b4a6e8",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.clean.arch",
  ],
  // RM9.20 (was e032a301)
  [
    "837bbfd6b6d184f2a69b6ef0e9c39828967bb0f0874709d7e2843f84562b31f6",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.arch",
  ],
  // RM9.20 (was 2dd2ce06)
  [
    "02932ee75f5fd8a7307296d64b89385a550445c585d49373443fdeab77c82bd0",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.clean.arch",
  ],
  // RM9.20 (was 7a1c8a6f)
  [
    "6b38c9f258cc4c164b0bdf8c7ac11bd4d17e763ab425ee655265efe037af3854",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.arch",
  ],
  // RM9.20 (was 71e7ed6b)
  [
    "678dc612725432b903f10c6ddafb45a8eefa726b6b03b0299ec5f43b4fc0aefe",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.clean.arch",
  ],
  // RM9.20 (was f7e2dc5d)
  [
    "414de38a6cafe0c899baa35d1ac7e122300440271f42d45e7a81ef8cb3bf035b",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.arch",
  ],
  // RM9.20 (was f2ff81a6)
  [
    "fca79ed51163b2579bb61bb6669d73c56cf1eb6c7bce9d0f1cccb54376d90701",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.clean.arch",
  ],
  // RM9.20 (was de0964b1)
  [
    "d2fc821276c96dc8557d909611beee03abb0ee024ef16ae5fe8762e5c25d7957",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch",
  ],
  // RM9.20 (was 2dd2ce06)
  [
    "02932ee75f5fd8a7307296d64b89385a550445c585d49373443fdeab77c82bd0",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch",
  ],
  // RM9.20 (was 0c915368)
  [
    "5a4dddbb0d4949eb553ae62c93c0fd9482895a61fd30065ddec941a7e72dc1ac",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.arch",
  ],
  // RM9.20 (was f2ff81a6)
  [
    "fca79ed51163b2579bb61bb6669d73c56cf1eb6c7bce9d0f1cccb54376d90701",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  ],
  // RM9.20 (was 8b6131be)
  [
    "9780a63c5a59117ce376db6a9a0ef02ddf824a25f5a08da51651a7e0d87b98da",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  ],
  // RM9.20 (was 1d4cf770)
  [
    "3a716ce29203bbaacdeaaf1cd7687cecd3af4bdb2966a532431e57a2959baa25",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  ],
  // RM9.20 (was 33b65b9d)
  [
    "8201953bfaa549ccd8fd4d83100b76f82045e545651ad017b1586d2611e0d0cf",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.arch",
  ],
  // RM9.20 (was bfe12856)
  [
    "a66a69f27862c023a189dd0827623b75e7548560b2c18bd7ab2a8af3b34381c0",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  ],
  // RM9.20 (was e03e33ba)
  [
    "ea12e6621a250ce308ef7845b025ec02287613570d6f718b93662edcf1cbf436",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  ],
  // RM9.20 (was 1eb945aa)
  [
    "27d924773707cfc3fed09002a87316b95a84dec71cde0a42291e2d606f23bc46",
    "cn-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  ],
  // RM9.20 (was 345610a9)
  [
    "853e59c083ae0a0342c32bc7aa37dc52f9ac8cad511acd2a8760e29f2aa3331b",
    "cn-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.arch",
  ],
  // RM9.20 (was 3ed1b341)
  [
    "9a317fde391ac4cbc2eefccf5288008780e9bd7f8beb56c6938e209bfad57c75",
    "cn-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.good.arch",
  ],
  // RM9.20 (was edb3f2fa)
  [
    "2f07bb62a93444bc518a2b8fd349f075efe2f62a8f593126958ca01cba82293d",
    "cn-residential-advisory",
    "test/taste-corpus/r12-single-aspect.arch",
  ],
  // RM9.20 (was 815d2e5d)
  [
    "0aec0340e650557eb2b1851c7be37de2522205f3b22245ade3168957d5deecaa",
    "cn-residential-advisory",
    "test/taste-corpus/r12-single-aspect.good.arch",
  ],
  // RM9.20 (was 9635af42)
  [
    "32504eab4b3b95e238e30449369a8b7a9ff50dfc22fd04fe36fa0769d3ccb4fa",
    "cn-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.arch",
  ],
  // RM9.20 (was bc66f60a)
  [
    "47171f9977e1e5330c801e86f57e169f82d15adfba05ca8c1b3f75ef4ea912d0",
    "cn-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.good.arch",
  ],
  // RM9.20 (was 7638d04c)
  [
    "831205c4c147aae6e7e9bbc36348d9da65915a13ea6592540748dd920493dcae",
    "cn-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.arch",
  ],
  // RM9.20 (was b0e37012)
  [
    "a3c45037b4418ab83ad1d487d879b78e59029f7a62ce5d23d8109c68363bb617",
    "cn-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.good.arch",
  ],
  // RM9.20 (was fc629a08)
  [
    "89bd19f7b2bf22d483343ebce78424e5c89cd412746b063467efa8547f907cf8",
    "cn-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.arch",
  ],
  // RM9.20 (was 8beb8b7a)
  [
    "9c7871ff58fcf4ce025dbd3cc9a363ca87502cefe42cfa4465604b4852b531b4",
    "cn-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.good.arch",
  ],
  // RM9.20 (was a2fe9a0e)
  [
    "7180ed490d61761fd64b9550c3f47580cec8e464a18937375329b1c82ea272ff",
    "cn-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.arch",
  ],
  // RM9.20 (was 18f457ec)
  [
    "5952ddc3aa8d617f356e19bb9a96895ee8c654695a1906362cc4f11efac4b261",
    "cn-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.good.arch",
  ],
  // RM9.20 (was e3671427)
  [
    "fa636d67535bc3cf19070d8d330e76a94d117eb4cc58e3326cc3e2a5408f3676",
    "cn-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.arch",
  ],
  // RM9.20 (was 9266fa83)
  [
    "e348785b82a5c3fcd9e7b34ba609bf6ebf35942c4723ebcdeea33b5ec34cf13e",
    "cn-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.good.arch",
  ],
  // RM9.20 (was 1bc80e80)
  [
    "24a5ad7becf763ac9852a1ce3665f0ef5f2412cb62de3e10be8ed596aaa14d27",
    "cn-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.arch",
  ],
  // RM9.20 (was cc840233)
  [
    "3d4f1822efcc945368f7ef552734670b756e4788c0067f241b6c49fab00cdf96",
    "cn-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.good.arch",
  ],
  // RM9.20 (was ee64301d)
  [
    "e187d420538bc7e24b4288603580173d64b7d832eac8d47442a76d845b86e9c3",
    "cn-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.arch",
  ],
  // RM9.20 (was ec59bb6f)
  [
    "490c7ae64a1828660ea5488d10acb2b3d76bf707596f891808e4b1a5cbd91428",
    "cn-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.good.arch",
  ],
  // RM9.20 (new row)
  [
    "2380d84e4c2afa9ab1ffc968eb1f91a525825629d5eab8208cac96d36110edb8",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.arch",
  ],
  // RM9.20 (new row)
  [
    "8ac97e15a4f781e1a5f04b269a40e56fe048aabbaec4bf35f33d76e7e5c0c5e7",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.good.arch",
  ],
  // RM9.20 (new row)
  [
    "317920296293ab95560046fefb268661fe27a87607c3373d46131fd508434f4a",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-living.arch",
  ],
  // RM9.20 (new row)
  [
    "e6e259ec946cc770569eee473bedbc627224252288f7ecf7b4a72396fc2ec7bb",
    "cn-residential-advisory",
    "test/taste-corpus/r38-door-into-living.good.arch",
  ],
  // RM9.20 (was cd1ec30b)
  [
    "e14bff271a03ac98917a010d0f51918acbecefc8e3d55cdda8e37609a43ee9a9",
    "cn-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.arch",
  ],
  // RM9.20 (was 274a87df)
  [
    "e94e608aac168c3110611ae6187c54eac528ea15cce3aa29dac2058a31578c32",
    "cn-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.good.arch",
  ],
  // RM9.20 (was 1542e1d9)
  [
    "503f5ce1aafe22437d1b973f0b384b24fa30b3b03462e0c3d74091c9258da2de",
    "cn-residential-advisory",
    "test/taste-corpus/r7-small-window.arch",
  ],
  // RM9.20 (was d7c86817)
  [
    "ff3e6ee9fa11c01dce51d4911a778b01ea61ffda6ff4ceb40474fa1d05d4e770",
    "cn-residential-advisory",
    "test/taste-corpus/r7-small-window.good.arch",
  ],
  // RM9.20 (was acec9966)
  [
    "ec9108fbe9ecdf470c191f4eb7877b8e9cb49c80687111957aef6c0d0b1f36f6",
    "cn-residential-advisory",
    "test/taste-corpus/r9-long-bedroom.arch",
  ],
  // RM9.20 (was 12ddeffb)
  [
    "1e1225757eba2e822a7b122d77bf4ea90597a7b313fa6eee7f37f937ea7ea1c1",
    "cn-residential-advisory",
    "test/taste-corpus/r9-long-bedroom.good.arch",
  ],
  // RM9.20 (was 03630028)
  [
    "d1915d4d613b192ccff2bcfe4123179d7ed9ace71bc8a8592ce19da018074fbf",
    "us-residential-advisory",
    "examples/accessible.arch",
  ],
  // RM9.20 (was 784461f2)
  [
    "e341b0ea7581c6f5ee592fb7ad4fee78a0cc6231b9e84e090e06239a790bb734",
    "us-residential-advisory",
    "examples/aquarium.arch",
  ],
  // RM9.20 (was dbc8af54)
  [
    "56eb76ef73ad9074ff5f22c8bad2c13b855c2d380ddec6eb5e543af89b5b2ef0",
    "us-residential-advisory",
    "examples/attached.arch",
  ],
  // RM9.20 (was 74575a85)
  [
    "081f3df5dda63c155a5c50b0bb13a5566742f51a5b7136d177c5a2a565990659",
    "us-residential-advisory",
    "examples/bungalow.arch",
  ],
  // RM9.20 (was feab8eac)
  [
    "c6ecfca6f0c0e1e1939e61eb99677b2df7a638c92b53a5d8b48ead6edad56613",
    "us-residential-advisory",
    "examples/classroom-block.arch",
  ],
  // RM9.20 (was 15d09380)
  [
    "c1f68cf8d8759309b0e34ffc1a42c2bf33b84e5475622dbeb240e180a336df62",
    "us-residential-advisory",
    "examples/clinic.arch",
  ],
  // RM9.20 (was 49ca1147)
  [
    "a828c547d28729377cb7dadc39321f6b36c1c89adf9011846f8d2722bd67e08c",
    "us-residential-advisory",
    "examples/corner-cafe.arch",
  ],
  // RM9.20 (was 128a7452)
  [
    "391d73096b00c6554313f8bf14d0417067bdeadbff7b4bab3daa6d94e6133640",
    "us-residential-advisory",
    "examples/courtyard-family.arch",
  ],
  // RM9.20 (was bf1c79f4)
  [
    "024055c8b720d033156bb8db4d14b7bcc8b5616f65d3882e904f5e84da2a0119",
    "us-residential-advisory",
    "examples/courtyard-house.arch",
  ],
  // RM9.20 (was 809fc320)
  [
    "700681e7592b32b02ccceb4ad08a7622ded2014438b37bbaa470afe0c2a341a0",
    "us-residential-advisory",
    "examples/furnished-flat.arch",
  ],
  // RM9.20 (was c0b70502)
  [
    "84e9a2caf5a0c03c8acc51c7dc69a524f8788710f6556435e1e6643fb6d6a135",
    "us-residential-advisory",
    "examples/gallery-l.arch",
  ],
  // RM9.20 (was 8b07dcd8)
  [
    "9f3c13e826828a751c2692f921a82abc738cdca91ca60612b64fc4a5440a4731",
    "us-residential-advisory",
    "examples/garden-house.arch",
  ],
  // RM9.20 (was 970945dc)
  [
    "5f34f864c3f9efb6876aecca7ef41f0564b26c0c077ab9c9b933b929f25ec9ec",
    "us-residential-advisory",
    "examples/garden-loft.arch",
  ],
  // RM9.20 (was f4fc2a31)
  [
    "79092026e7be36ce818dfa43dd306a1e29b80115cc81081ee892a21f1378caf3",
    "us-residential-advisory",
    "examples/hexagon-pavilion.arch",
  ],
  // RM9.20 (was 8c65a254)
  [
    "d4fc52d581e687fe526c54dbd68468aae33ebb203b6311e66f1a92c135396c61",
    "us-residential-advisory",
    "examples/hillside-villa.arch",
  ],
  // RM9.20 (was 44b01ada)
  [
    "654d7819c4e8a18edb116f9a9637d66d9108d82f40699f849bf4eaab57e712a7",
    "us-residential-advisory",
    "examples/imports.arch",
  ],
  // RM9.20 (was bd564147)
  [
    "ae693f2a9db3b0b0a8f4960e52a9c516591b063db2620b30a937a0f2a2e064d9",
    "us-residential-advisory",
    "examples/knob-flat.arch",
  ],
  // RM9.20 (was af7dbfc7)
  [
    "6136374f818e566b20f29d1285439d67cebedcb9a863895289e23147fd9657c5",
    "us-residential-advisory",
    "examples/laneway-house.arch",
  ],
  // RM9.20 (was 06183ddb)
  [
    "d2d11a3d4ac1f26cbbb5bf8a291021300b19f70819588cedfcb55ae7c944bc28",
    "us-residential-advisory",
    "examples/library.arch",
  ],
  // RM9.20 (was 181f2ce3)
  [
    "809da29a842497ca8db390e245a06740bdc94af0a60a3cca8f03f10a283f44cd",
    "us-residential-advisory",
    "examples/materials.arch",
  ],
  // RM9.20 (was e545bd57)
  [
    "472648067ee8dc396d33a264e456474be653fc72d723aa18d7c1dd753eb2da50",
    "us-residential-advisory",
    "examples/museum-wing.arch",
  ],
  // RM9.20 (was a7f558b1)
  [
    "978a87affaa017ee82a279454552ee06c5c80209fb23a09ab39af74c61027e77",
    "us-residential-advisory",
    "examples/museum-wings.arch",
  ],
  // RM9.20 (was b66bc271)
  [
    "b6598627e7dd0bae5da36bb92c9bf744f89c7e5adfc18d792eb8f4427b6f664a",
    "us-residential-advisory",
    "examples/museum.arch",
  ],
  // RM9.20 (was 36292d93)
  [
    "5391b9cf4bcddd1820629777b82719eac9e6db14e09549b87ab624aca0f4bb02",
    "us-residential-advisory",
    "examples/one-room.arch",
  ],
  // RM9.20 (was dea523c1)
  [
    "77b7eb09b63850e45639c1fbab7be1f1c9a7e4970de30b7c26b4a0995554c224",
    "us-residential-advisory",
    "examples/parametric.arch",
  ],
  // RM9.20 (was 059b5c85)
  [
    "9af9e4ea7dceb5e61221de974aa41324776127d7305a380a38cfd14f4c816941",
    "us-residential-advisory",
    "examples/practice-office.arch",
  ],
  // RM9.20 (was 01083079)
  [
    "c5f97696af2577d152e0865102551a543dd12e333eeff5da79490c483053b519",
    "us-residential-advisory",
    "examples/relational.arch",
  ],
  // RM9.20 (was 2424348b)
  [
    "ebec5ed98fc878203d2db6c6fd94a54865787ce79a7fbbd6b279f4ad8650b638",
    "us-residential-advisory",
    "examples/remodel.arch",
  ],
  // RM9.20 (was edd7619d)
  [
    "4db392d613650d3937784a58be659cbda72bb9acfad38a35ba80147e7efb987d",
    "us-residential-advisory",
    "examples/sheet-notes.arch",
  ],
  // RM9.20 (was bd7a6d85)
  [
    "8996827978c839d56933ea37b7a0d9501ec521011af0230e98000fc6c4beec18",
    "us-residential-advisory",
    "examples/studio.arch",
  ],
  // RM9.20 (was e5a23f1d)
  [
    "f2c7e6c980cbf9eed6e85460c1fb5d62a322eb1c13c82384c1a9caa4faad83bd",
    "us-residential-advisory",
    "examples/terrace-row.arch",
  ],
  // RM9.20 (was 2cbf7209)
  [
    "8bfa7af5fb3b23f38b44dbaa5045cc2d32644f11dcf9ebeaeeebc4b0d8259ddc",
    "us-residential-advisory",
    "examples/themed.arch",
  ],
  // RM9.20 (was ee20c7c6)
  [
    "61fe9c0913d6bc203ec418e0ccea0c61af6385bef4185968800e141a62a006b3",
    "us-residential-advisory",
    "examples/tiny-house.arch",
  ],
  // RM9.20 (was ed55e20c)
  [
    "18e09f9cea33ddb8a949baad00b91c1f734643d987eeaa8946c77c83136cc533",
    "us-residential-advisory",
    "examples/townhouse.arch",
  ],
  // RM9.20 (was 82794b2c)
  [
    "ffe990c0ca31e438c4fdb121e08f89745cfccb30eb4cfee6ee23a56a71ae6136",
    "us-residential-advisory",
    "examples/transit-hall.arch",
  ],
  // RM9.20 (was b28e5b6c)
  [
    "2150b261bd8c04f234b84e8fa9c0d89f167afb523ac52531db955e9b9b2d32b2",
    "us-residential-advisory",
    "examples/turning-stair.arch",
  ],
  // RM9.20 (was 54a95138)
  [
    "e27e1feb00ecf14be7fc7ba73586fc83184ebb20d07635326b254031fff7dfee",
    "us-residential-advisory",
    "examples/two-bed.arch",
  ],
  // RM9.20 (was f7a94da5)
  [
    "3b47ce1669e022939ee6dd85fbbd94aa28191337529ecfc93d9762b35f2792c5",
    "us-residential-advisory",
    "examples/two-storey.arch",
  ],
  // RM9.20 (was 8c8dd094)
  [
    "363ac5962c50184deec6e6b79bdb9806b1e4a19e4d1db4270cb4b343f0c9f6e6",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.arch",
  ],
  // RM9.20 (was 8c8dd094)
  [
    "363ac5962c50184deec6e6b79bdb9806b1e4a19e4d1db4270cb4b343f0c9f6e6",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/auto-dims-in-room.clean.arch",
  ],
  // RM9.20 (was 29c47c69)
  [
    "ef0417382300bf2e077701c139ff6e51d123778e9eaa9e02c5bc5d74ab4af992",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.arch",
  ],
  // RM9.20 (was 10e4dfe8)
  [
    "797da74a1c94f4bd8fd823a96f41b0ac94956d2bbb8a377b53ed23894cf0878f",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/dim-text-lies.clean.arch",
  ],
  // RM9.20 (was 20f039ef)
  [
    "41f00f743222422b0d14108f573464c253c8e9d72d3df860b33cf4bbebf3c183",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.arch",
  ],
  // RM9.20 (was a5ff10ab)
  [
    "324b990d8c545021eb3324636fbdacfc673fe1ba6c379baa50bcc78b2a70e566",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-bed.clean.arch",
  ],
  // RM9.20 (was 031697d4)
  [
    "29608b2a233afc4ce890757889cd9477780707e50d89b1ef8d8a73a34e383391",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.arch",
  ],
  // RM9.20 (was 238a9f00)
  [
    "f14a87b09663c98d3d04dd3da8f54e26edb53504119af38906c7e85e5cb6c43a",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/label-over-wc.clean.arch",
  ],
  // RM9.20 (was 3d04619e)
  [
    "02a64bc8c324bfa864711d5bdd61932c497eb419b45fa1254af314d665e8e72b",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.arch",
  ],
  // RM9.20 (was e196b272)
  [
    "934b57c1fe5bdddbcb1325de37b0b85163d3ad04f0c20f07518656207fb7729c",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-label.clean.arch",
  ],
  // RM9.20 (was 4bdc948b)
  [
    "303844b1407aef259a9ad87e41750987bbe014aa7402da3bebebfddbdef91977",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.arch",
  ],
  // RM9.20 (was bb1711bf)
  [
    "f783ebfd1c50cafd4acb13356cb56a29ddd07e061bcc281fd63f4f0efb0724cf",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/radius-over-piece.clean.arch",
  ],
  // RM9.20 (was 8afb10b3)
  [
    "9674edcde9436f0e93afea44f30a7213a0590eaa1d3ab2da8b9a365ca00f0fb2",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.arch",
  ],
  // RM9.20 (was 8fc1d5ac)
  [
    "049510efeb0fae4a1dfe05318b1743e5b5bcfd6b8c16c0c5fe32a333f1c7805a",
    "us-residential-advisory",
    "test/defect-corpus/annotation-collisions/title-overflow.clean.arch",
  ],
  // RM9.20 (was 29492ab3)
  [
    "afabc13fb52eb64fa1e5d5b9799349462222b5f0f2d7c91d1efb34672b3ae39f",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.arch",
  ],
  // RM9.20 (was baef304e)
  [
    "e9b667febdc1e9bf542d297c8487f4c4efa6bd2464a9d3ff273c61fe6b3a8b49",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-door-off-kitchen.clean.arch",
  ],
  // RM9.20 (was 844049ee)
  [
    "b1ce3b09c8d2486dce0a4a755f80e712fe018f0297b784ca47cd024625e9cf77",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.arch",
  ],
  // RM9.20 (was 19954774)
  [
    "3a2051036f97f4ad0206785ca4565aa9c93da8cfca9f23bcaf0c0f6d6239719c",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-leafless-to-living.clean.arch",
  ],
  // RM9.20 (was 631f1e25)
  [
    "385223d72f7ddcf63862d922d9d043ffe03b0853b34e40b9b2a425c8dc8b6d00", // CV11 (was 28ea5b68): W_HOB_NO_LANDING registered
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.arch",
  ],
  // RM9.20 (was 0e9053cd)
  [
    "f1c0d2b1b2887ff5aeda1f311c27017be67444182dcfd3b6eee292d2eef4cb44", // CV11 (was 1c63e58e): W_HOB_NO_LANDING registered
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-off-open-plan.clean.arch",
  ],
  // RM9.20 (was dce41b7a)
  [
    "8248a06a8259ddbe4ad4cff03c61ca6f40627a82ec000ca3540118efa27193a4",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.arch",
  ],
  // RM9.20 (was d3b2a0d8)
  [
    "dd736e9eb62a0bd9411e01515d9b0a1bad6a36757c0b5b77f9025f04e342a10a",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bath-via-bedroom.clean.arch",
  ],
  // RM9.20 (was 77295c98)
  [
    "ee2a5c560cfcd945c46d0cd2b266e92b355b3b7769701d7f662b24075bd51055",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.arch",
  ],
  // RM9.20 (was c8cde020)
  [
    "76ef0497ede723248bba21a9885772e1fb2456b74544a54ebf2a2bcc43da0224",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/bedroom-via-bedroom.clean.arch",
  ],
  // RM9.20 (was a5c0ec9d)
  [
    "0a5f32f56503b85ab7e1dec0f9b543621e8002f904dd3d771040923af33d52f3",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.arch",
  ],
  // RM9.20 (was 5cc3275a)
  [
    "2d79b97dcb72d219522171f7793d987aea2767d4f4a6cef897076ca1ced91ba2",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/corridor-drawn-inside.clean.arch",
  ],
  // RM9.20 (was e16ae97d)
  [
    "87f482acc659983ef7cd83277d48192967b0b0bcda71d7d60f0d8f4e198e47e3",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.arch",
  ],
  // RM9.20 (was a921a174)
  [
    "de8e00100efa5d666a4ebba67fd1d47354d77fcc0a66c48101832d4ceac3660a",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/door-onto-roof.clean.arch",
  ],
  // RM9.20 (was 50045b08)
  [
    "c5627569249d0db55667b1af4a211779da7ca5d7122a59ec75f144017e9c7f25",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.arch",
  ],
  // RM9.20 (was 5cfba7ce)
  [
    "0dffff89c9eda5e8d73455e06643a22acba6035c21d3c40e3fc2b5ec7dfda915",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/entry-into-bedroom.clean.arch",
  ],
  // RM9.20 (was c89452c2)
  [
    "b459354bc3fc39fb0a24cc143dab7ef09712f240e9c3f1c5a46a7696384b2102",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.arch",
  ],
  // RM9.20 (was c89452c2)
  [
    "b459354bc3fc39fb0a24cc143dab7ef09712f240e9c3f1c5a46a7696384b2102",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/fire-door-inward.clean.arch",
  ],
  // RM9.20 (was 4310e294)
  [
    "44efc9f5bd9e8607ba1d91d4206e7523f26ab5c3a2b632b8bc739b060f208e82",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.arch",
  ],
  // RM9.20 (was 1069d577)
  [
    "5770282b445dd350d97c5be91d9770da97d00136e9a772eb6b2a65127cab8ad0",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/living-via-bedrooms.clean.arch",
  ],
  // RM9.20 (was 8614c206)
  [
    "d64126cac1f6e7e581495a3eb371b07f7f7d45a9205813d40f40782a7a43f8a6",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.arch",
  ],
  // RM9.20 (was 4204c801)
  [
    "4e9542589241d8cdabcb3eae8e314acc1b26952803a9c4dab864d0c217798247",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/two-bed-chain.clean.arch",
  ],
  // RM9.20 (was c88640be)
  [
    "0107496dbaaa2ac57b8b6e5bbdbe394479e81489580fb05928b0e219335a9250",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.arch",
  ],
  // RM9.20 (was dd764cb3)
  [
    "72c269c4c88f45fe481687ec8e4331fc839a8ed85fe26ed3df0b5ddbe936bf9c",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-dining.clean.arch",
  ],
  // RM9.20 (was cdf4e8ec)
  [
    "07f951c5246877ae215a766fb09346a748e2dc28b46f1f5a236b705bfbef363e",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.arch",
  ],
  // RM9.20 (was 7012fdb9)
  [
    "455caa18b3488f96fa14fbc595ce8831ce0d50cbfec3aba0ece074e5158ddb30",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-off-servery.clean.arch",
  ],
  // RM9.20 (was 38bbac79)
  [
    "d1ffec7c00b178de70e9556e0c222570d1418cf091b65419da115c227dca3ef2",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.arch",
  ],
  // RM9.20 (was 107ee11a)
  [
    "933e91267dc1bac539168494b19c46490f3caed0f08f7305feb6e24e051a89b4",
    "us-residential-advisory",
    "test/defect-corpus/circulation-privacy/wc-utility-passage.clean.arch",
  ],
  // RM9.20 (was 50181151)
  [
    "6e99a8efa93b8abafa911c616f61de4b32fa9a1cc7d453e9f6d6d38a0577d466",
    "us-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.arch",
  ],
  // RM9.20 (was 71ae329c)
  [
    "f4164964928101a05b33dd37961d70eee55f8c7b00bc24705d715cac1f6ff558",
    "us-residential-advisory",
    "test/defect-corpus/clearances/accessible-wc-pan-far.clean.arch",
  ],
  // RM9.20 (was 34a43037)
  [
    "ad1ee0cdd704a97c44d7db669817314aec5bd97d218600d4f004e2456b2e16a3",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.arch",
  ],
  // RM9.20 (was 672ee60b)
  [
    "effde93eb3c35c0097a8d8926d6bd03c0f0fb22d035536b04de9d13a31956a5e",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-before-door-face.clean.arch",
  ],
  // RM9.20 (was 20b32043)
  [
    "1f349561f48f200af2970284a3843129ed32eec8ef6aca6a966d6be37968e028",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.arch",
  ],
  // RM9.20 (was 0355fc48)
  [
    "c7bd97e5de0dc210921545c7614a3de8a7e6b019284ad937aedce764ffc4c3dc",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-blocks-alcove.clean.arch",
  ],
  // RM9.20 (was f224ba34)
  [
    "8cdce8ef1c4758a7b55139dc549a202957347498bbc1752d1e2ca8c5d0e36daf",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.arch",
  ],
  // RM9.20 (was 1405a742)
  [
    "556349152bf2de046317e634d341a9b2931434c32b250374ef2a2b3eee7e13be",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bed-undersized.clean.arch",
  ],
  // RM9.20 (was cade7bf9)
  [
    "93ac43e26b30ff162e426929e1a185661533299cf11d12b920b26c42d4f37565",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.arch",
  ],
  // RM9.20 (was fe69fcca)
  [
    "af442aeafd4045050dee9024c7a6af89fecb9801f007130a81dba11c45a913ec",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-across-opening.clean.arch",
  ],
  // RM9.20 (was fe69fcca)
  [
    "af442aeafd4045050dee9024c7a6af89fecb9801f007130a81dba11c45a913ec",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.arch",
  ],
  // RM9.20 (was fe69fcca)
  [
    "af442aeafd4045050dee9024c7a6af89fecb9801f007130a81dba11c45a913ec",
    "us-residential-advisory",
    "test/defect-corpus/clearances/bench-diagonal-pinch.clean.arch",
  ],
  // RM9.20 (was 97ef6f59)
  [
    "b2b6a3cb94000aa8508bf2e99a365b75851fc2c2b726bb90ed97cb736ef018f6",
    "us-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.arch",
  ],
  // RM9.20 (was 2828b196)
  [
    "5efcd7bd7fffb2a64f5944974bc6b1de13b33f19d12b958af6ba9831f2dcb0a8",
    "us-residential-advisory",
    "test/defect-corpus/clearances/desk-in-opening.clean.arch",
  ],
  // RM9.20 (was b5b1903d)
  [
    "bab233ba6d7f1a6c2bbf8e7f1d094ed6353454fc99d7dd4a6356a22d490b5db4",
    "us-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.arch",
  ],
  // RM9.20 (was ef903852)
  [
    "2a7ae8ec752f5820fcc87e1c8ebde757c32d4747349030cb9829f1594d915573",
    "us-residential-advisory",
    "test/defect-corpus/clearances/exit-approach-blocked.clean.arch",
  ],
  // RM9.20 (was c57a0d88)
  [
    "9b4c4718d70bc85bfbb67d1763dca6eb054c7192ef0026ee820c028e2f29eac8",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.arch",
  ],
  // RM9.20 (was 3a0facef)
  [
    "c067503891a1cdfe55470be974d2c163398bc318609725c75ecb31100fe04912",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-in-swing.clean.arch",
  ],
  // RM9.20 (was f97a9702)
  [
    "bf149dfb4e72c97957eb6803d540bbc78106952b52a569c4d74eba82fff612ad", // CV11 (was ee6cfb55): W_HOB_NO_LANDING registered
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.arch",
  ],
  // RM9.20 (was b17542e5)
  [
    "98f12de94d41970205c5a8b8c6bb3c367e9c61e9b5c03f45f829eb447e8cbb8b", // CV11 (was 3aec9214): W_HOB_NO_LANDING registered
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window-end.clean.arch",
  ],
  // RM9.20 (was a1b0ae88)
  [
    "088fdf7968ad30ed432d4b756e0805746ba2c43275065ee41496e1f21a63fd51",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.arch",
  ],
  // RM9.20 (was 8177f895)
  [
    "ca4625fe34a7bd82aed30e249c17ad8e89db34c02fb61438380f5a3155703294",
    "us-residential-advisory",
    "test/defect-corpus/clearances/fridge-over-window.clean.arch",
  ],
  // RM9.20 (was fbf50a23)
  [
    "f5cb7524c51370b4acb65f7d86967c29355ab0d5b3bcce3a7aae2fe88062ea63",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.arch",
  ],
  // RM9.20 (was 4d9aa2f3)
  [
    "59dc47d42e2d670ae2c9c57dff7e2b79c11ebb19164d19d6b0b45da69f73e95b",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-door-undersized.clean.arch",
  ],
  // RM9.20 (was 8495ce29)
  [
    "c1fec75563750ce0555331b5b21dd538fa07a8d2d7acd8d6132be5b9635e8ee3",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.arch",
  ],
  // RM9.20 (was 4d9aa2f3)
  [
    "59dc47d42e2d670ae2c9c57dff7e2b79c11ebb19164d19d6b0b45da69f73e95b",
    "us-residential-advisory",
    "test/defect-corpus/clearances/garage-too-shallow.clean.arch",
  ],
  // RM9.20 (was f5d0de29)
  [
    "5b5d1d04247e78b1294255ba7c1a0760aeaf2abc4e1ae823ff8e58a4ac508b87",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.arch",
  ],
  // RM9.20 (was c85e37aa)
  [
    "42707ba61c4ad17507a6d9868b38c3bf2701c60a255f45dcf3bdddb5f1a34328", // CV11 (was 59bb526a): W_HOB_NO_LANDING registered
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-against-fridge.clean.arch",
  ],
  // RM9.6 CV11: new source
  [
    "f5fece332124d08b3a4ff62270a3943b8a4ee82cdfa6f62680b1fc883823b702",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-no-landing.arch",
  ],
  // RM9.6 CV11: new source
  [
    "7ec14c477443074b996b100de20a3bf69bf16a2a327afca79da18e6f4bdc754f",
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-no-landing.clean.arch",
  ],
  // RM9.20 (was 8dcd41a2)
  [
    "79f7d432bbb5e09228bed14cf9c82e5915e19a24e850bcbe44366b670a3fa891", // CV11 (was 783b758f): W_HOB_NO_LANDING registered
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.arch",
  ],
  // RM9.20 (was ce3cce04)
  [
    "66235132431791d8b6c62b17b2f6e4bb719a91fa0c7eebc5e91a901685850f27", // CV11 (was 9e9a55df): W_HOB_NO_LANDING registered
    "us-residential-advisory",
    "test/defect-corpus/clearances/hob-under-window.clean.arch",
  ],
  // RM9.20 (was bc568a0a)
  [
    "7da5a5237f74976e4fe4e2edd7de7272e011083c2c34b25cd8c4556282e77be2",
    "us-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.arch",
  ],
  // RM9.20 (was d82c1a20)
  [
    "3d3617de9979ca18a643c1cd72963134bfd52830c90a144ca030333ef0330e54",
    "us-residential-advisory",
    "test/defect-corpus/clearances/leaf-across-doorway.clean.arch",
  ],
  // RM9.20 (was 980bc789)
  [
    "44fb6529857d4f406ae5b79edf4d370a905887e57f4b889218bb5f768d695061",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.arch",
  ],
  // RM9.20 (was 8c79df44)
  [
    "4056a0d143235da452378fead9a1fbe592fb7541ed92b8a515ff576e1e65bb2a",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-balcony-door.clean.arch",
  ],
  // RM9.20 (was c028ee44)
  [
    "f53bdc44e19b84e41b7ccb5427138b7e1fec56ed5064622d71cc032bf9ee0dca",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.arch",
  ],
  // RM9.20 (was 5651a4e3)
  [
    "7df664c14b361ad3e1b5517cd1182594365e8967d81229d06013102280427d10",
    "us-residential-advisory",
    "test/defect-corpus/clearances/masked-route-patio-door.clean.arch",
  ],
  // RM9.20 (was dd48c02d)
  [
    "2606a1a191634a519cadd6132ee8afe95f8d5cb5e9609dcefe63f61bb89ba13b",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.arch",
  ],
  // RM9.20 (was 52f1b7e6)
  [
    "41aa62ea254e01ba7199cb5a4bd52c13e14a704729740d3d8dab07823ddd9430",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-faces-wall.clean.arch",
  ],
  // RM9.20 (was adcb5603)
  [
    "574b22d1134cca32836a77828cb5bb4af8d5b655e7609557ce72ff1c65132705",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.arch",
  ],
  // RM9.20 (was 8d80fa6a)
  [
    "64c08fc535e76f377d72e47d8cfc60e92d6f60877ad9b51f387b08c3023b3cd5",
    "us-residential-advisory",
    "test/defect-corpus/clearances/seat-facing-away.clean.arch",
  ],
  // RM9.20 (was 2510f367)
  [
    "b02a2553a8ec1db6cbd9b19050165578d068c5807bd4ad51c693905cfc8edb0d",
    "us-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.arch",
  ],
  // RM9.20 (was 4d9aa2f3)
  [
    "59dc47d42e2d670ae2c9c57dff7e2b79c11ebb19164d19d6b0b45da69f73e95b",
    "us-residential-advisory",
    "test/defect-corpus/clearances/single-leaf-2400.clean.arch",
  ],
  // RM9.20 (was da86c065)
  [
    "d32159b610293ead4db1db02153396fc88234997ebb5fee98c2e9a32f6d07e51",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.arch",
  ],
  // RM9.20 (was e02ccfb2)
  [
    "b6cf8b2910bd3b4efc23829fe8a0ef102c9b4d523a3c7a840dee6b93511cdb7e",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-l-transposed.clean.arch",
  ],
  // RM9.20 (was c49bfb57)
  [
    "23ed9291d1474dd387b9f6f502c2a1e77c16dbb7e3a683597a0ea911a1a63629",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.arch",
  ],
  // RM9.20 (was c49bfb57)
  [
    "23ed9291d1474dd387b9f6f502c2a1e77c16dbb7e3a683597a0ea911a1a63629",
    "us-residential-advisory",
    "test/defect-corpus/clearances/sofa-transposed.clean.arch",
  ],
  // RM9.20 (was 04f3da7e)
  [
    "ac915b0da696bf1f6748ff6555947024c9ee386475aee2754ad88758e808ed52",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.arch",
  ],
  // RM9.20 (was 04f3da7e)
  [
    "ac915b0da696bf1f6748ff6555947024c9ee386475aee2754ad88758e808ed52",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-faces-bed.clean.arch",
  ],
  // RM9.20 (was 95cb77d3)
  [
    "9740e741e5c9140c028a0f67a5620383d2b6b24b2db75bc8738e75427b4767d4",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.arch",
  ],
  // RM9.20 (was 95cb77d3)
  [
    "9740e741e5c9140c028a0f67a5620383d2b6b24b2db75bc8738e75427b4767d4",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wardrobe-front-550.clean.arch",
  ],
  // RM9.20 (was e1a3ab03)
  [
    "1957a613bf6ae7fc7fecac743c915339c8b9e35d0601cf4a9cc4b70a5f9efd62",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.arch",
  ],
  // RM9.20 (was ab74c445)
  [
    "6da54ff56bfaff3a0436a33b956705c0df4a4eef8a420c2a24bbecae05374766",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-centre-to-basin.clean.arch",
  ],
  // RM9.20 (was 5eccb37c)
  [
    "f298146b754dde41808987ee6c2b1b4fa82c12c2254496698d9c746557981694",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.arch",
  ],
  // RM9.20 (was de50984f)
  [
    "0746524d93b2537aae38f35314fcf9c4e972e5ebd6712c4cd4433874fe2b4612",
    "us-residential-advisory",
    "test/defect-corpus/clearances/wc-side-clearance.clean.arch",
  ],
  // RM9.20 (was b8045c17)
  [
    "5bc568907d9f7a250e09d248b1c82004bf63a050c634cadf58b660de517b39ee",
    "us-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.arch",
  ],
  // RM9.20 (was 1b20e294)
  [
    "80d765ce46e96baef2c8ae2ed459261c4ab096f992e943f1782c3778df5a80c0",
    "us-residential-advisory",
    "test/defect-corpus/daylight/accessible-living-no-window.clean.arch",
  ],
  // RM9.20 (was a10ff8f4)
  [
    "70298496dda46a0b349888206bfe4a8abc3621da559598abb000e9c920900634",
    "us-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.arch",
  ],
  // RM9.20 (was 984cb3de)
  [
    "0dc14b90478e747f044852d84bd06c74b007fca3809cc50d01b9530129c01be8",
    "us-residential-advisory",
    "test/defect-corpus/daylight/bedroom-no-window.clean.arch",
  ],
  // RM9.20 (was 48e0dfd3)
  [
    "6760fde604c9f035178b2b5ed015829e1989134f477e5643ef0c3862182279f6",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.arch",
  ],
  // RM9.20 (was 60426018)
  [
    "b119a1167b2d395c8b1d4a81b4ffac91a207a33d66e8a3c24aa4bf610294cc83",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-bay-no-window.clean.arch",
  ],
  // RM9.20 (was 8925873f)
  [
    "a9d75c96146633f01a944f9eeb9c0659dfc0bb666ffcd96a465c418db497fc34",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.arch",
  ],
  // RM9.20 (was 9c53228f)
  [
    "802b7a3c357b8d7732607b1f9d6097fec4bb69433943fc55ec55fd7c31bf1d33",
    "us-residential-advisory",
    "test/defect-corpus/daylight/living-label-no-window.clean.arch",
  ],
  // RM9.20 (was 7be438e6)
  [
    "b9f745807e8fb068c30a0e51b739b8452327cc90eb85e4f8464b53d54647d146",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.arch",
  ],
  // RM9.20 (was 1d9a9a58)
  [
    "881732bf839d4b09368bc1f6c6bf68c670a3166daeb9a876442981e6707a7474",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-no-shower.clean.arch",
  ],
  // RM9.20 (was c4bcb15f)
  [
    "ce1321985199a206fca7bad93b9716c38f845e708645097c5e5c8d18b2428e2a",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.arch",
  ],
  // RM9.20 (was 1ef43485)
  [
    "b5cb22dd45374fba29034325b2f013d5e0f01c7a4c3f13c62c059c4e1d8544e3",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bath-wc-no-basin.clean.arch",
  ],
  // RM9.20 (was d68df738)
  [
    "a3be1d738b860428591a7ea94cded3833c0bf825b7f08d8aa4be8358dcc1742c",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.arch",
  ],
  // RM9.20 (was 7ff3ccaf)
  [
    "f59f585f0e57ec432598f5a3825a2c0db7f23f516c2b725af090f15154f670e6",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/bedroom-no-bed.clean.arch",
  ],
  // RM9.20 (was 86bb8f87)
  [
    "81e8ad54195352e47b67cf2c5dbc4f5e723a38710af20a8e595e684d37062f98",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.arch",
  ],
  // RM9.20 (was 3d03c939)
  [
    "fdcb9bf727128162cb82306e953e3b2bddc0c975e56e8cbc85207f34299cf8a1",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/desk-nook-no-desk.clean.arch",
  ],
  // RM9.20 (was 8874622c)
  [
    "a71fada06eaa774d545ca71bf2b52cf4bf29e246a81f908920421802031fda71",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.arch",
  ],
  // RM9.20 (was 44b957d6)
  [
    "021174d726b6bf14a28c9255a8879ef5e5aa41cfa6fd71c2828b1d056a28f5d9",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/dining-no-table.clean.arch",
  ],
  // RM9.20 (was 75da9b74)
  [
    "09643e713a1e1e4f316a7bfc7776d26976767bba5e4856e310b5bd71923f5e43", // CV11 (was 2ed86701): W_HOB_NO_LANDING registered
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.arch",
  ],
  // RM9.20 (was 1de91ef3)
  [
    "5acfffbcbeb83de7b72b42fdc63b7786b56ec3f2b5e9c189c2b13568f1f18fe8", // CV11 (was f4d5e8e3): W_HOB_NO_LANDING registered
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/kitchen-no-worktop.clean.arch",
  ],
  // RM9.20 (was 4c02f24f)
  [
    "c13c3cc91b336876534b393ab1886ed66acc81815587b5733829d8d37c5a8235",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.arch",
  ],
  // RM9.20 (was 619563f2)
  [
    "56b73cf8dad831b4d87ecb4c64df83bf723985069f0155c555fdf3eb3ecf1384",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/servery-no-sink.clean.arch",
  ],
  // RM9.20 (was b5f0fb66)
  [
    "0039c2da16b552d5a7540dcc4c98a9a267e9d7dfc711322f0ba44549eb7cbd87",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.arch",
  ],
  // RM9.20 (was 04ef649d)
  [
    "906e4a85c8f331af569a137dd73ddb60cb1a38f6f200193bd349c63479266222",
    "us-residential-advisory",
    "test/defect-corpus/missing-defining-contents/table-no-chairs.clean.arch",
  ],
  // RM9.20 (was 614412be)
  [
    "f285c68dcd5ada9010e7e9ca796311f9131eb3812e3f6149bf4a1a25309eaecb",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.arch",
  ],
  // RM9.20 (was 6ab45ffd)
  [
    "d5e0d6233ac1ada805f9493a98d7f5010b4b8ab90147166eb0e25d8fba237e5e",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/bifold-overlaps-window.clean.arch",
  ],
  // RM9.20 (was 8c8dd094)
  [
    "363ac5962c50184deec6e6b79bdb9806b1e4a19e4d1db4270cb4b343f0c9f6e6",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.arch",
  ],
  // RM9.20 (was a605b99e)
  [
    "f64730a0af15da72bb400fc17c0182ad93f33f6b84becf483db5c58675c5333d",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-fills-gap.clean.arch",
  ],
  // RM9.20 (was 93b14667)
  [
    "0bc98edebffee01fd9b48f80307b32bee6d15181eefeeccaa26438427d0a9649",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.arch",
  ],
  // RM9.20 (was e1a7a425)
  [
    "05dd740379a1a557eba1321be94f0f9f6003993ce537779a07728a1278b4fec9",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-jamb-50-from-tee.clean.arch",
  ],
  // RM9.20 (was 59cf0fb7)
  [
    "0d98b108699dffebad64adaf00c2adf491c35982a9f0147dad4ca001d0ddb339",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.arch",
  ],
  // RM9.20 (was 5a94d46d)
  [
    "a28cb4ee7b09d8c740b8eac052af02ff1668b09157051414be736520982d417e",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-near-l-corner.clean.arch",
  ],
  // RM9.20 (was bc384d7a)
  [
    "aba0c203753974a6663c62b2aa33d7144796df1737275567d3499dfbbae39b65",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.arch",
  ],
  // RM9.20 (was 81de9b3c)
  [
    "444131d4b6adf143dae0eaed0ee31443117eec44993dc14a6e53f6bdd4a19ca3",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-notches-tee-wall.clean.arch",
  ],
  // RM9.20 (was 7a759fb6)
  [
    "a9a6da8585c0b73323514735ef29596c41dee4de2a1eb073b2f26dc2efd955d0",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.arch",
  ],
  // RM9.20 (was a3bdc89c)
  [
    "173fc286fffd4e5d6283fdfbb0a921131a630dcda2284df409c4522ac2bd98d3",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-on-exterior-tee.clean.arch",
  ],
  // RM9.20 (was c37b6147)
  [
    "b2c0b0269651354066cb3103992ac835838b511fae5c125c4fbcc612cd7c7d78",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.arch",
  ],
  // RM9.20 (was 9001e1ff)
  [
    "e43b437962ecb58d8fc897ac2196dac11981af69f27bccef61f594e7c1713c10",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/door-window-overlap-chamfer.clean.arch",
  ],
  // RM9.20 (was 56205090)
  [
    "a4b45ca56d11a8c06067ce39464cc7bc9bcb90b4bd9eb262c5a0544b0396dc9e",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.arch",
  ],
  // RM9.20 (was 7d3f97ed)
  [
    "619f08d922642c01bc80913c2e19845a7364ac997b93c750e4ab52badb100b40",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/double-leaf-pier-chamfer.clean.arch",
  ],
  // RM9.20 (was ab851fa6)
  [
    "6d4d8dd6280c725cddda70aa75da409d087e526419f32a2610d25d4b4a9bafee",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.arch",
  ],
  // RM9.20 (was 81c3b15c)
  [
    "aa75da7f60737eda1a9fdb5549ac8c7733e78a28a336510fe245b4f5e1991a9f",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.clean.arch",
  ],
  // RM9.20 (was 34199641)
  [
    "6c94a6107ac8289289593935a3b24d9b7e3f395f02af4221bb2d684e6c126eb9", // CV11 (was 494697d1): W_HOB_NO_LANDING registered
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.arch",
  ],
  // RM9.20 (was be52c2d8)
  [
    "3fd1414ff85fc7b85b0d845b799272e786c50cd1e566a31cdaba1efef2480731", // CV11 (was 532441e2): W_HOB_NO_LANDING registered
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/fa-window-overlaps-entry.clean.arch",
  ],
  // RM9.20 (was 27212222)
  [
    "9bdb28314578072685e7a07e42fe445a020dfd85cf4c88810cd3dea45264e8d0",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.arch",
  ],
  // RM9.20 (was 63ad9796)
  [
    "8ccd42b104c013a185d8be20cdc976cc977ca74fb4ad27c7245e43f260733481",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-between-two-tees.clean.arch",
  ],
  // RM9.20 (was 036676ee)
  [
    "a031f4abe3ce9d91a9567a6a37fcf3a6ab70b673dc55ec9f28bd89094bc0741c",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.arch",
  ],
  // RM9.20 (was cf92ee94)
  [
    "59e3a74fc2a7ff564265e43368c6d15bad969f6fadc3c3fd9b3672dc595a8108",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/opening-crossed-by-partition.clean.arch",
  ],
  // RM9.20 (was 8aa53bff)
  [
    "6db5098446e8266c627e942c4db7705df87bbabe9a364e9f95d0751436d9828a",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.arch",
  ],
  // RM9.20 (was d1f418ad)
  [
    "c4376de750f2ada1198b03b9dd8dd763066f5db4f962bf4ac0675a1e7738b0be",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/wc-window-crossed-by-partition.clean.arch",
  ],
  // RM9.20 (was 84454dce)
  [
    "19f26a5aa30b46820e8649b27ed8d4ca7f87ea090caa31c6977a2b1fd268ea38",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.arch",
  ],
  // RM9.20 (was 7afc8d8c)
  [
    "1a2b7cb06d351fd8c78d6ba72b546631882f78f0547cff535e0183a994066abe",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-overlaps-door.clean.arch",
  ],
  // RM9.20 (was b5624553)
  [
    "0272a4c78c7f9a5fcee95e4d80343f06a5a0e354751e035b3dd1413222b74467",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.arch",
  ],
  // RM9.20 (was 3ca9f62d)
  [
    "0fd5031fc3575b3cdd42c65688ffd94cb6c000373f177a5ad9203cbcc34e8228",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-past-corner.clean.arch",
  ],
  // RM9.20 (was b7b21792)
  [
    "8d53abb7dfb8e3c241dd1d7a5fe8db2a3c932c96a0a59e30707a5beec053318d",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.arch",
  ],
  // RM9.20 (was 6143a67a)
  [
    "b8386d0064e95b38c5306966eae595780d4f1cd53984cd43ab75842e2227b5d0",
    "us-residential-advisory",
    "test/defect-corpus/openings-ignore-walls/window-straddles-tee.clean.arch",
  ],
  // RM9.20 (was d46a37d5)
  [
    "74b3c2f38d19ba780f51aed25576f46fdd58623cbf6db6683e27e7707f143655",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.arch",
  ],
  // RM9.20 (was d060eebd)
  [
    "740e25d365f3183fcec8797b6c8d3b89466c3d8a28871a6ea0300dfdf3345c89",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bath-open-side.clean.arch",
  ],
  // RM9.20 (was 3253c464)
  [
    "be1496e57b8819c8ce8c31b733b5cad25c75ea182476d774563cdc6f5dcb7e7e",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.arch",
  ],
  // RM9.20 (was 4be87ffb)
  [
    "d5cde3674026b3f20fbfc611a839d6016ad165806f6e49cdcbcf769b39b8fc57",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/bow-strip-unassigned.clean.arch",
  ],
  // RM9.20 (was cac52958)
  [
    "38c8390bf438d6c47e390d98755ecd21b3d32d3d4e7149a9d3a912f46722a9bb",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.arch",
  ],
  // RM9.20 (was 74f15922)
  [
    "f89077438486c65e923484b52ba457e67b2382507b1ce6867d30ffbe61c82750",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/exterior-ring-open.clean.arch",
  ],
  // RM9.20 (was ae61045a)
  [
    "e6b1e0744d723f410876f742a5a960bd85afc9127c483daf0c58a8ab83c92d0d",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.arch",
  ],
  // RM9.20 (was 90db38ff)
  [
    "95d6b27ea2555325b8b450dcf49a23bcd65ac13ef9d5593b1f012b59634b7123",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/fa-no-wall-living-bedrooms.clean.arch",
  ],
  // RM9.20 (was da10a3b1)
  [
    "093a4b258bae89e9df113752e358497ae7113f4ede629ea530e260e26fcf0820",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.arch",
  ],
  // RM9.20 (was 74f15922)
  [
    "f89077438486c65e923484b52ba457e67b2382507b1ce6867d30ffbe61c82750",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/room-past-shell.clean.arch",
  ],
  // RM9.20 (was 181b135b)
  [
    "5aa8ab9ec5f37fcba99363e856f68da1ca7008adb3ebed3acd73124433d122b7",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.arch",
  ],
  // RM9.20 (was 18c180e4)
  [
    "c207a369a3d590ef8da579a26477fbec21431976b77e1ad7597668ea88c430a3",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/round-snug-unassigned.clean.arch",
  ],
  // RM9.20 (was 96a7d4a5)
  [
    "c9934a89d0764a2f1fd034f637175bfbb0097228bb7dbeb5dbb99b405a047fef",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.arch",
  ],
  // RM9.20 (was d2c90cd7)
  [
    "de5e6dc63b2746d071e8d7252db24a96fce7d35e6931bea01eb02a058ead6008",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short-derived.clean.arch",
  ],
  // RM9.20 (was 74ed99be)
  [
    "5b88cd749a663b8d9ce887906c634ff7e27993deec46e917395dadb6f47a22f2",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.arch",
  ],
  // RM9.20 (was 74f15922)
  [
    "f89077438486c65e923484b52ba457e67b2382507b1ce6867d30ffbe61c82750",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/wall-end-short.clean.arch",
  ],
  // RM9.20 (was 2c1e6cfe)
  [
    "c61a3768849018d04466b6f96057bf83a033e56a962e47c760778485da166733",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.arch",
  ],
  // RM9.20 (was 653a133a)
  [
    "0210424c13c40ad28855fd4e6da699ff72328496eb4d2203f88fac5b102e25f6",
    "us-residential-advisory",
    "test/defect-corpus/space-not-enclosed/widen-after-outside-shell.clean.arch",
  ],
  // RM9.20 (was 9c4291f8)
  [
    "0b0366c39c132afe5b278be5eaeef40de24258ddcab210403e25f688ada5a594",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.arch",
  ],
  // RM9.20 (was a6e49283)
  [
    "57f97bf73687a8d68eaae34b911c56c2a70ff3b387ebdfd7067adf34a0a5ecfd",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/door-onto-flank.clean.arch",
  ],
  // RM9.20 (was 78ace837)
  [
    "99bab858409c1828a2fe31a7f3622732593b8ed97c32db1e713cc76d8cc7e7af",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.arch",
  ],
  // RM9.20 (was 4d581063)
  [
    "d5350ae3ec3cd32939d104642f518c3b37d6530e7e182e5343c5da7c3eda4cef",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/foot-against-partition.clean.arch",
  ],
  // RM9.20 (was 13cd1b27)
  [
    "01e6a1ac4d2244e4420290863a53e7ba5ace0a43c2b5bf1067f3258132899dd5",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.arch",
  ],
  // RM9.20 (was 23b09bcb)
  [
    "02bd3c0b9485a8e5f3acbd2d895e1a641e3e40215ceee75e6bbe18fdc57c5e5d",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-flight.clean.arch",
  ],
  // RM9.20 (was 40a1622c)
  [
    "e7666da1447051a1dbdb02428c6b8bae6d5b274e9ff5e2d848014278df3b0712",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.arch",
  ],
  // RM9.20 (was 4d9aa2f3)
  [
    "59dc47d42e2d670ae2c9c57dff7e2b79c11ebb19164d19d6b0b45da69f73e95b",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/furniture-on-landing.clean.arch",
  ],
  // RM9.20 (was 39c9c081)
  [
    "1b488912dc8a2fa23d733b949584e6f05ef80508a035577384fddbbc3ad8b57f",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.arch",
  ],
  // RM9.20 (was dd612852)
  [
    "b3bf9b081915c87b93fc43aeaf8dc3d9350464f4b3e2143c3400d4c4e009dfc3",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/head-against-wall.clean.arch",
  ],
  // RM9.20 (was 58b5f7e0)
  [
    "a75701711e1430bd59356c8e4ea8bb303f2c921ca93870e579304fc0ab9edaa6",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.arch",
  ],
  // RM9.20 (was 47b77206)
  [
    "816609de12e4674a84014303c3087c7d4828fe9b8f91ff8b4f204f75768fde44",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/no-void-at-head.clean.arch",
  ],
  // RM9.20 (was d9e8ce5b)
  [
    "27345e0e2231872ee008d5da75f9d5dde80485725404d6e9b475044857437bb0",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.arch",
  ],
  // RM9.20 (was 8bd9f56c)
  [
    "b5636705488121ef25a85b613e4fe2ef04796698fdf1b0c5daa1bbcfe0ae908e",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/riser-too-high.clean.arch",
  ],
  // RM9.20 (was 19635c18)
  [
    "50ea42fae1bbf508dec608bb643f4fde992e83a127cd8b2f3df943a808c68955",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.arch",
  ],
  // RM9.20 (was dd612852)
  [
    "b3bf9b081915c87b93fc43aeaf8dc3d9350464f4b3e2143c3400d4c4e009dfc3",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/shaft-footprint-mismatch.clean.arch",
  ],
  // RM9.20 (was f7c62b06)
  [
    "c75b52731793a60c2aa9a7f336d58a57f6e1c4fc4b58ec8ef98eabe58ec71343",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.arch",
  ],
  // RM9.20 (was b69fb81d)
  [
    "b9e6d5fb1519ab73375ffcec6af5e7a3e06b5c99721714abded2ae62a5623ec4",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/stair-too-steep.clean.arch",
  ],
  // RM9.20 (was 82e91186)
  [
    "a027688f3c4d451090a5b052c1be53451994e92b8d2d0ce83dce2a8f8514046b",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.arch",
  ],
  // RM9.20 (was 55cccf0f)
  [
    "675efb6c8946b77294c1c5a7256c7d03ef8828297ce80e6b35456d9f712798b3",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-at-stair-foot.clean.arch",
  ],
  // RM9.20 (was 86ae3357)
  [
    "6400bab0221686363a56d934e3a074b81ad0716f840f616e2d6975606eeec5f1",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.arch",
  ],
  // RM9.20 (was a96db54a)
  [
    "8147c38aed5c8807f382c66cd202fc4d39afac31c155ec4705106f98487e6f84",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/swing-over-stair.clean.arch",
  ],
  // RM9.20 (was 4e338e7e)
  [
    "0a12fcd9923816eb1f1465e7ca28aee8fbff67ef2cb0dbf8be8d1b3a3577bb25",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.arch",
  ],
  // RM9.20 (was 0d4cf14c)
  [
    "841159464b32993fff957b21acc0a7d95f6517e32890751a00ee7c55c3f28312",
    "us-residential-advisory",
    "test/defect-corpus/stair-safety/void-at-stair-head.clean.arch",
  ],
  // RM9.20 (was 2e3d20cd)
  [
    "e931846686b2509277dce6b58fc8b4c596b04fffddbec1cca249ed784b9fcbbe",
    "us-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.arch",
  ],
  // RM9.20 (was a294f658)
  [
    "eaf96e97e1f284b5c24ef6663bcc3d619824b02c9df9df0e7e4eb7ab6e8b95d8",
    "us-residential-advisory",
    "test/taste-corpus/r11-kitchen-off-hall.good.arch",
  ],
  // RM9.20 (was 4dc4b7c7)
  [
    "98cd49351fee01d525173fc3298a8455f79659fca1783ee629f00c63c8c462f4",
    "us-residential-advisory",
    "test/taste-corpus/r12-single-aspect.arch",
  ],
  // RM9.20 (was ed1df0c5)
  [
    "fc9b0b0e2bd5edd0a66a0234c758fed02b1b0cef5be5ddbbc4bd32824b8737f1",
    "us-residential-advisory",
    "test/taste-corpus/r12-single-aspect.good.arch",
  ],
  // RM9.20 (was 1d0cbf81)
  [
    "a684d90f1ef6fd05b93dd6f3dfefcdacc8113aa366d674ed5d8fd40cd05a4b1a",
    "us-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.arch",
  ],
  // RM9.20 (was 93f207f9)
  [
    "f26e2381cbfc140bce40bf464084515353a3715491589a3a1b316acea0f255cb",
    "us-residential-advisory",
    "test/taste-corpus/r14-living-off-to-one-side.good.arch",
  ],
  // RM9.20 (was 8b06514b)
  [
    "79cbc1139dac271a0a33b4140b3a46a859212ad5497602a61a941f09e92ee317",
    "us-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.arch",
  ],
  // RM9.20 (was b8d8f30a)
  [
    "35722c61687dc1ed0e4be4d3aa390339bc42df2c72cd30aab3bdce98f8e4ad69",
    "us-residential-advisory",
    "test/taste-corpus/r15-bedroom-off-living.good.arch",
  ],
  // RM9.20 (was 92af4c27)
  [
    "c05ba9f868ceae4d015b22c8c6d54c924d8510f008b397d8d9ab559f549e92cc",
    "us-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.arch",
  ],
  // RM9.20 (was 258085ce)
  [
    "8007cfe290f33567a7a2bb41dbd07d6d281d3b11f3e9a8f77acb58d0553b43e1",
    "us-residential-advisory",
    "test/taste-corpus/r16-door-mid-wall.good.arch",
  ],
  // RM9.20 (was eb2ef104)
  [
    "d81c23ac23339afda6bcc0352e8b6ec4315781968a880e0d670da6cd3b38fdf1",
    "us-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.arch",
  ],
  // RM9.20 (was 847de4eb)
  [
    "ba6f1d0254ff13bce05110f25a47201cd177e1559cbbe2937a79dffcd6834281",
    "us-residential-advisory",
    "test/taste-corpus/r17-staggered-partition.good.arch",
  ],
  // RM9.20 (was 152cee13)
  [
    "1649bb9e15c738722f7d4116293a5f634bf4e8f13255a0966fbb97cc9348eb69",
    "us-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.arch",
  ],
  // RM9.20 (was 0edb86af)
  [
    "b1e8ff422f1894bd41517780ac71ad3bab9679be9c4c9bd9495f708708a8567b",
    "us-residential-advisory",
    "test/taste-corpus/r18-l-shaped-bedroom.good.arch",
  ],
  // RM9.20 (was 668e4cb7)
  [
    "99219aa6369f01f2ffa809b9d185eb345d79b053a0da8890e137648b13a94732",
    "us-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.arch",
  ],
  // RM9.20 (was c852c943)
  [
    "142d8db1898d6aa80e711fcf63244e715d55233b630acffb5b650b85523da739",
    "us-residential-advisory",
    "test/taste-corpus/r20-bath-off-the-stack.good.arch",
  ],
  // RM9.20 (was b62e511b)
  [
    "b2bbc27fc6cb6c7a4536a070d167c7cd6aad0b4552cf98ce890faaefcaa670d1",
    "us-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.arch",
  ],
  // RM9.20 (was 0dfd37e5)
  [
    "386793c4dcfc1816aa2ba065e18eeeadc2496b7fba67341e1d0cb4a449dd337c",
    "us-residential-advisory",
    "test/taste-corpus/r3-living-behind-corridor.good.arch",
  ],
  // RM9.20 (new row)
  [
    "2e477f557a2a5ce67f466b73176f8ab78f4c768ee4cda274d9f5e7185841c148",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.arch",
  ],
  // RM9.20 (new row)
  [
    "4e1416057d1420a822f326ed678d8baef9882a1c87360d906a1c986769db2101",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-kitchen.good.arch",
  ],
  // RM9.20 (new row)
  [
    "953890451f880285a658c92a140696eccc3ff3d794b7a3339fa98e0152cc064f",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-living.arch",
  ],
  // RM9.20 (new row)
  [
    "e1846187eedaa8d0840ef1e5419d5ea937d93cd17c6dd8e6eb1eb9fd3c5d60c3",
    "us-residential-advisory",
    "test/taste-corpus/r38-door-into-living.good.arch",
  ],
  // RM9.20 (was 8cbbe092)
  [
    "ec1272a100bb94313a7b9da5b65e8438572dc7a0e58202276d8fb7b8d57eca4a",
    "us-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.arch",
  ],
  // RM9.20 (was 88fc2369)
  [
    "52753db05da52dadc63c395c3869c316ec45010d897f4803d6cc8e737411f04e",
    "us-residential-advisory",
    "test/taste-corpus/r6-bed-in-kitchen.good.arch",
  ],
  // RM9.20 (was 21bee406)
  [
    "87215ea2330185a3946765f2fa5b3627b9813124bb01d1ad7077a28560efe6a2",
    "us-residential-advisory",
    "test/taste-corpus/r7-small-window.arch",
  ],
  // RM9.20 (was 4df31c3c)
  [
    "2c77b8fed2a718c23b453b8017cca8dac23df83138132c639aea56035f509875",
    "us-residential-advisory",
    "test/taste-corpus/r7-small-window.good.arch",
  ],
  // RM9.20 (was 0d28c15a)
  [
    "411bb0a08c6d5050a93a7351b5114847199b06cbda27e47ef0fc697bcb670e99",
    "us-residential-advisory",
    "test/taste-corpus/r9-long-bedroom.arch",
  ],
  // RM9.20 (was 17109dcb)
  [
    "a5e84691240c95fefe8db6b4ba3f9f886c8d9c53fe76ac972300ee01defe39c0",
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
