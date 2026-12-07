/**
 * The measured byte-identity baseline for the shipped example corpus, importable by more
 * than one law.
 *
 * It lives beside the tests rather than inside one because two of them now make the same
 * corpus-wide claim from different directions: `height-byte-identity.test.ts` says a plan
 * that writes no `height` clause is untouched by the vertical datum, and
 * `iso-byte-identity.test.ts` says a compile that passes no `view` is untouched by the
 * axonometric. A second hand-typed copy of thirty hashes would be a second thing to keep
 * true, and the whole point of these tables is that they are measured once and never
 * edited to go green.
 *
 * Both numbers were measured on `f4548db` — the last tree before the datum layer — by a script that
 * imported the digest bodies in `test/helpers/byte-identity-digest.ts`, never a lookalike. See
 * `height-byte-identity.test.ts`'s header for why that matters and what to do if one moves.
 *
 * ## Every row still stands, including the one whose example now authors heights
 *
 * A shipped example gaining a `height` clause looks, at first, like a row that must be
 * retired: the plan's surfaces are no longer what the baseline measured, because `describe()`
 * grows a `heights` block and a `head`/`sill` on every opening. It is not. The row is
 * honoured against that plan's **height-free derivation** (`test/helpers/height-free-source.ts`) —
 * the same file with its datum clauses mechanically removed — which is behaviourally the
 * text that shipped. So the measurement keeps its full force: nothing about the plan moved
 * except what authoring the datum is supposed to move, and no hash was re-measured or
 * re-typed to make room for the new example. {@link AUTHORS_HEIGHT} names the plans read
 * that way.
 *
 * ## The one row that WAS re-measured, and the class it exposed
 *
 * `hillside-villa`'s two rows moved, and the cause is worth knowing before the next red run
 * sends someone hunting a compiler bug: **a `lint()`/`describe()` diagnostic carries a byte
 * `span` into the source, so editing an example's PROSE moves every span below it.** Fixing
 * a wrong sentence in that file's header comment added 251 bytes, and all three of its
 * diagnostics shifted by exactly 251 — `W_BATH_VIA_BEDROOM` 2313→2564 and two
 * `W_ROOM_NOT_EQUATOR_FACING` 12347→12598 and 12513→12764. Every other field of every
 * diagnostic is unchanged and **every storey's SVG is byte-identical**; the digest covers
 * the spans because they are part of the agent-facing surface, and a consumer of
 * `arch lint --json` really does get different numbers.
 *
 * So the rule these tables live by needs one clause it did not have. A moved digest is
 * still a finding to explain before it is a diff to bless, but there are now TWO sanctioned
 * explanations, and they are distinguishable without trusting anybody:
 *
 *   1. the compiler changed — the SVG moves too, or a non-`span` field moves. Investigate.
 *   2. a shipped example's SOURCE BYTES moved above a diagnostic. The SVG is byte-identical
 *      and the ONLY delta is a uniform shift of every span by the byte count added.
 *   3. a deliberate change to a diagnostic's TEXT — the `message`/`hints` an agent reads to
 *      repair the plan, or a duplicate report of one defect withdrawn. Every storey's SVG,
 *      `describe()` and `compile().diagnostics` are byte-identical, and putting the OLD
 *      `lint()` back into the NEW payload reproduces the old hash; only the rows of plans that
 *      raise a re-worded code move, each named with its reason in the commit and below.
 *
 * Check (2) by diffing the two `lint()` payloads field by field; if the shift is not uniform, it is case (1) wearing case
 * (2)'s clothes. Only `hillside-villa` was affected here, because it is the one example
 * deliberately left with warnings — `aquarium` and `two-storey` had their prose edited in
 * the same branch and did not move, since a plan that lints clean has no spans to shift.
 *
 * ## Four drawing rows re-measured for stepped-facade dimensions; no summary row moved
 *
 * The four summary rows below (`describe()` + `lint()`) were checked against this table and
 * are unchanged. Only the whole-surface rows moved, and only in the SVG, for two named
 * reasons:
 *
 *   - `hexagon-pavilion` and `terrace-row` — case (1), the compiler changed. A `dims auto`
 *     side whose wall probe finds no line (an angled or stepped facade) used to take its
 *     outer face from the ROOM bounding box, so the chains hung off a line inside the wall.
 *     It now takes the outermost wall face on the facade outline. Two published numbers
 *     were wrong and are corrected: hexagon-pavilion's overall width 15000 → 15375 (the
 *     drawn mitred corners, not the centerline vertices) and terrace-row's left overall
 *     9725 → 9850 (face to face, like every other overall). `test/stepped-facade-dims.test.ts`
 *     pins both.
 *   - `aquarium` and `gallery-l` — case (2)'s sibling: the example SOURCE changed. Each
 *     gained hand-written `dim`s on the openings no chain can measure (two windows on the
 *     curve, a door on the angled face), which is the remedy `W_OPENING_NOT_DIMENSIONED`
 *     asks for. The new dims draw, so the SVG moves. They do not appear in `describe()`,
 *     and they close the warning, so both plans lint exactly as the baseline did.
 *
 * Every other row was left alone, and the whole corpus was swept by SHA-256 over every
 * storey's SVG + `describe()` + `lint()` before and after, to show that nothing else moved.
 *
 * ## `aquarium`'s SUMMARY row moved too: the example over-reported its floor
 *
 * The only summary row ever re-measured for an example's own content, and deliberately:
 * the numbers it pinned were wrong. `cafe` and `concourse` were rectangles running into
 * the bowed south-east corner, so they claimed floor OUTSIDE the curved wall: the cafe
 * was 200 m² against about 169 m² inside the wall. Both are now polygons whose vertices
 * sit on the arc, snapped inward. Field by field, `describe()` changes only by what that
 * implies: cafe 200 → 167.97 m², concourse 480 → 479.8 m², the total and caption
 * 2061.06 → 2028.83 m², `w_arc1`/`w_arc2` now light `cafe` instead of no room (and
 * `w_arc1` faces E, not S), and two walk distances move by one nav-grid cell, because the
 * grid scales with floor area. `lint()` is still clean. The compiler did not change.
 *
 * ## `terrace-row`'s drawing row moved: a mirrored sliding door takes the other track
 *
 * Case (1), the compiler changed, in the drawing only (backlog E.12, `slide-track`). The
 * example places `unit()` twice with `mirror x` (`u2`, `u4`), and each unit has a `sliding`
 * rear door. A sliding door's fixed panel runs on the track `slide × left normal`, a handed
 * product the reflection used to leave alone, so the mirrored units drew their panels on
 * the wrong faces. Field by field: exactly four `<polygon>`s change, the fixed and moving
 * panels of `u2.rear` and `u4.rear`, each moving from one track to the other (centre
 * y = +37.5 ↔ −37.5 about the wall line) with its x-extent unchanged, so each mirrored
 * door now matches the unmirrored units' `u1.rear`/`u3.rear`. Every other SVG byte is
 * unchanged, and `describe()` + `lint()` are identical: the summary row below did not move.
 * The PNG golden's changed pixels lie within x ∈ [9194, 10318] ∪ [20594, 21718],
 * y ∈ [−82, 82] mm, the two doorways.
 *
 * ## Fourteen rows re-measured for circulation (W3b): `describe().circulation` only
 *
 * Case (1), the compiler changed, and deliberately. For every row below the default SVG,
 * `lint()` and `compile().diagnostics` are byte-identical (swept per storey); the ONLY
 * `describe()` fields that moved are under `describe().circulation` (and each storey's
 * `levels[].circulation`). The opt-in `--overlay circulation` drawing (not part of these
 * digests) moves with them on the same fourteen plans, since it draws the same walks. Two
 * changes are responsible:
 *
 *   - **Every room walks from its NEAREST entrance** (owner decision, backlog G.5). On the
 *     twelve examples with more than one entrance, each room is measured from the entrance
 *     nearest it, its bottleneck is the widest way in from ANY entrance, its detour is taken
 *     from its own entrance, and it gains `entranceId`. Rooms that were `unmeasured:
 *     other_entrance` are now measured.
 *     - `bungalow`: r_living walk 13000 → 4000, bottleneck 940 → 1940; r_kitchen 11700 →
 *       9900 (bottleneck 1100); r_bath 9300 → 8900; r_hall, r_entry bottleneck 940 → 1100.
 *     - `garden-house` (ground storey): r_living 10100 → 2600, r_kitchen 11400 → 3800,
 *       r_garage 13300 → 3500; bottlenecks widen (r_hall 940 → 1600, r_garage 740 → 2940).
 *     - `hillside-villa`: r_living 8200 → 4300; r_garage and r_utility, formerly
 *       `other_entrance`, measured (2800, 1900 mm).
 *     - `laneway-house`: r_bed 9200 → 4400; r_live bottleneck 840 → 1740.
 *     - `library`: r_cafe 40900 → 17700, r_eaisle 32200 → 11200, r_staff 27400 → 16000,
 *       r_kitchen 46400 → 8600 (bottleneck 940 → 1140).
 *     - `materials`: r_shop 7100 → 4100, r_office 16800 → 13200, r_store 14300 → 10700,
 *       r_wc 12000 → 8400.
 *     - `museum`: g3, store, office, link, wcw, wcm, plant, cafe walk from their nearest of
 *       the three entrances (store 102765 → 6820, cafe 97495 → 50840, …).
 *     - `museum-wings`: every east-wing room walks from the east door (east.g1 44800 →
 *       8900, …); every bottleneck 1140 → 1740.
 *     - `parametric`: room_2 and room_3, formerly `other_entrance`, measured (2300 mm).
 *     - `terrace-row`: houses 2–4 (twelve rooms, formerly `other_entrance`) measured from
 *       their own doors, with three new bedroom → bath routes; u1.bed 8700 → 1900.
 *     - `townhouse` (ground storey): r_kitchen 9500 → 4100, r_wc 8200 → 7400.
 *     - `transit-hall`: every room walks from its nearest of the entrances (r_control
 *       43440 → 5160, …).
 *   - **The nav grid samples in its extent's own frame, snapped to 2⁻¹⁰ mm**, so a pure
 *     translation moves no circulation fact (short of an ulp-level residue at a
 *     half-quantum). The snap moves a curve's tessellated vertices
 *     by under a micron, which re-resolves one exact tie on each of three plans, to the value
 *     the translated plan also reads:
 *     - `aquarium`: rotunda_r detour 1.01 → 1 (its only moved field);
 *     - `hexagon-pavilion`: rotunda walk 5800 → 5700 (its only moved field);
 *     - `library`: r_reading walk 25500 → 25400 (with the entrance changes above).
 *
 * The concave-room pole orbit (the same branch) moved no row. `garage-`, `outdoor-` and
 * `roof-void-byte-identity.test.ts` carry their own copies of some of these rows (and a
 * whole-surface digest of `laneway-house` and `aquarium` under their own body); they moved
 * for exactly these reasons and were re-measured in the same commit.
 *
 * `relational` (both rows) re-measured for W3b's door-route gate: circulation now reports a
 * room the access graph cannot reach as `no_door_route` even when the raster walks into it.
 * relational has no interior wall at all (its rooms are placed relationally, partitions
 * are not drawn), so the grid walked from the living room straight into `kitchen`, `bed`
 * and `bath`, which have no door (`W_ROOM_DISCONNECTED`, `access.rooms[].reachable:
 * false`). Field by field: those three `circulation.rooms[]` entries and the two routes
 * that start from them (kitchen → living, bed → bath) are gone, and `circulation.unmeasured`
 * lists the three as `no_door_route`. SVG and `lint()` are byte-identical.
 *
 * `terrace-row`'s whole-surface row carries BOTH re-measurements above: W5b's SVG (the
 * mirrored sliding doors) and W3b's circulation. Re-measured once on the merged tree; a
 * same-tree sweep with only W3b's `src/` swapped out shows W3b moves `describe()` alone.
 *
 * ## `museum-wings`: whole-surface row re-measured for a source edit; the summary row holds
 *
 * Case (2)'s cousin, and NOT the compiler: the EXAMPLE changed. `d_east` was `hinge right`
 * and is now `hinge left`, so the east hall door is the true mirror image of `d_west`
 * (`east.shell` runs the opposite way, the same word hangs the leaf on the mirrored jamb),
 * (that consistency shows in `describe --facts symmetry` only once `d_main` is removed — see
 * `symmetry.test.ts`; with `d_main` present `full` is C1 before and after, and the symmetry
 * output is byte-identical). Field by field, on the same compiler, before/after:
 *
 *   - SVG: exactly two lines move, both `d_east`'s leaf — the leaf `<line>` from
 *     `(24000,11400)→(22200,11400)` to `(24000,9600)→(22200,9600)` and the swing arc from
 *     `M 22200,11400 A 1800 1800 0 0 1 24000,9600` to `M 22200,9600 A 1800 1800 0 0 0
 *     24000,11400` — the hinge jamb flips from the south jamb to the north one. 49072 → 49070
 *     bytes (the arc's sweep flag and the coordinates' digits); nothing else in the drawing.
 *   - `describe()`: byte-identical (a door's hinge side is not in `describe()`).
 *   - `lint()`: byte-identical, no diagnostics either side (the added source is comment lines
 *     above every diagnostic-free statement, so there is no span to shift).
 *
 * So `SEMANTIC_BASELINE`'s `museum-wings` row is unchanged, and only the whole-surface row
 * here (and `while-byte-identity-baseline.ts`'s, which digests the SVG too) was re-measured,
 * with the tests' own digest bodies.
 *
 * ## Circulation v2 (backlog E.6–E.10, C.1): 24 examples re-measured, `describe().circulation` only
 *
 * Case (1), the compiler changed, deliberately. The nav grid breaks its ties D4-symmetrically
 * instead of in page order, so a turned or flipped plan measures the same walks. For EVERY
 * moved row below the default SVG (every storey), `lint()` and `compile().diagnostics` are
 * byte-identical, and the only `describe()` fields that moved are under
 * `describe().circulation` (each storey's `levels[].circulation` on a multi-storey plan):
 * room walks, detour ratios and key routes. No bottleneck, no `entranceId`, no `blocked` or
 * `unmeasured` entry moved; `accessible`, `gallery-l`, `museum`, `parametric`, `relational`
 * and `themed` did not move at all. Swept on the rebased tree (SVG per storey, `describe()`,
 * `lint()`, `compile().diagnostics`, field by field) against the same tree with the four
 * circulation files taken from `feat/algebra-followup`; a planted bottleneck change was
 * caught by the same sweep first. Each moved field, before → after, and the rule that moved
 * it (a field two rules moved names both, in commit order):
 *
 *   A — a room's nearest-cell tie is broken by the walk, then a D4-invariant key, not the
 *       row-major first (every even-celled room's centre sits on a lattice corner);
 *   E — an entrance on a lattice line seeds both sides of it, and the straight line a
 *       detour divides by runs to the nearer seed;
 *   T — a threshold is carved on a symmetric row set (both sides, nearest seed pairs, both
 *       L-runs, the host wall's axis);
 *   S — a room's seed point is snapped to the frame lattice (the library drum's centroid was
 *       an ulp off its lattice corner).
 *
 * `hexagon-pavilion`'s g_sw/g_se [T] rows are rule-consistent, not a correction: the oblique
 * drum portals are carved as L-shaped tunnels between seeds either side of 1200 mm of masonry,
 * and the symmetric seeds give a different tunnel (backlog C.5). Key routes are measured between
 * the rooms' tie sets (`routeBetween`); that moved no route in the corpus.
 *
 * The centreline cover for walls thinner than a cell (C.1) moves no row: on the shipped
 * corpus it blocks no cell the centre test does not already block (the residual census,
 * `test/nav-grid-residual.test.ts`, counts zero `centrelineCover` cells).
 *
 *     - `aquarium`: rotunda_r walk 25900→25700 [AE]; reef walk 45400→45100 [AE]; kelp walk
 *       45200→45100 [A]; plant walk 36900→36700 [AE]; concourse walk 13900→13800 [E]; concourse
 *       detour 1.01→1 [E]; foyer walk 4900→4700 [A]; foyer detour 1.02→1 [A]; shop walk
 *       24900→24600 [AE]
 *     - `attached`: r_living walk 2000→1800 [A]; r_living detour 1.05→1 [A]; r_bed walk
 *       4700→4600 [A]; r_bed detour 1.39→1.38 [A]
 *     - `bungalow`: r_living walk 4000→3900 [E]; r_living detour 1.41→1.4 [E]; r_bed1 walk
 *       8400→8200 [AE]; r_bed1 detour 1.32→1.31 [A]; r_kitchen walk 9900→9700 [AE]; r_kitchen
 *       detour 1.35→1.34 [A]; r_hall walk 5400→5200 [AE]; r_laundry walk 6600→6400 [AE];
 *       r_laundry detour 1.97→2.02 [AE]; r_entry walk 1100→900 [A]; r_entry detour 1.09→1 [A];
 *       route r_kitchen>r_living walk 6100→6000 [A]; route r_kitchen>r_living detour 1.33→1.32
 *       [A]; route r_bed1>r_bath walk 8100→8200 [A]
 *     - `clinic`: r_wait walk 10100→10000 [A]; r_wait detour 1.24→1.23 [A]; r_corr walk
 *       16200→16100 [A]
 *     - `courtyard-house`: r_dining walk 12900→11500 [A]; r_dining detour 1.23→1.09 [A]; r_bed1
 *       walk 13700→13500 [T]; r_bed1 detour 1.6→1.57 [T]; r_study walk 9900→9700 [T]; r_study
 *       detour 2.22→2.17 [T]; route r_bed1>r_bath walk 17300→17100 [T]; route r_bed1>r_bath
 *       detour 1.37→1.35 [T]; route r_bed2>r_bath walk 11800→11600 [T]; route r_bed2>r_bath
 *       detour 1.49→1.46 [T]; route r_bed3>r_bath walk 9400→9200 [T]; route r_bed3>r_bath
 *       detour 1.79→1.75 [T]
 *     - `furnished-flat`: r_live walk 11200→11100 [E]; r_util walk 4400→4200 [AE]; r_util
 *       detour 1.94→1.98 [AE]; r_hall walk 4200→4000 [A]; r_hall detour 1.02→1 [A]
 *     - `garden-house`: L0 r_hall walk 4500→4400 [A]; L0 r_hall detour 1.07→1.05 [A]; L1
 *       r_landing walk 7400→7100 [AE]; L1 r_landing detour 1.4→1.39 [A]; L1 r_bed3 walk
 *       8000→7900 [E]; L1 r_bed3 detour 1.26→1.27 [E]; L1 r_bath walk 11900→11800 [E]; L1
 *       r_bath detour 1.7→1.68 [E]; L1 route r_bed1>r_bath walk 10300→10100 [T]; L1 route
 *       r_bed1>r_bath detour 2.29→2.24 [T]
 *     - `garden-loft`: r_live walk 4400→2500 [AE]; r_live detour 1.29→1.39 [AE]; r_bed walk
 *       4900→4800 [A]; route r_bed>r_bath walk 4600→4500 [A]; route r_bed>r_bath detour
 *       1.91→1.95 [A]
 *     - `hexagon-pavilion`: g_ne walk 12200→12100 [T]; g_n walk 11600→10400 [T]; g_n detour
 *       1.12→1 [T]; g_sw walk 9200→9800 [T]; g_sw detour 1.75→1.87 [T]; g_se walk 9300→9800
 *       [T]; g_se detour 1.75→1.87 [ET]
 *     - `hillside-villa`: L0 r_utility walk 1900→1700 [AE]; L0 r_utility detour 1.05→1 [AE]; L0
 *       r_powder walk 6700→6600 [A]; L0 r_powder detour 2.23→2.17 [A]; L0 r_pantry walk
 *       9600→9500 [A]; L0 r_pantry detour 1.64→1.62 [A]; L0 r_office walk 5900→5800 [E]; L0
 *       r_entry walk 1900→1800 [A]; L0 r_entry detour 1.05→1 [A]; L0 r_dining walk 8100→8000
 *       [A]; L0 r_dining detour 1.3→1.29 [A]; L0 r_terrace walk 17300→17200 [E]; L0 r_terrace
 *       detour 1.63→1.62 [E]; L0 route r_kitchen>r_dining walk 6900→6800 [A]; L0 route
 *       r_kitchen>r_dining detour 1.38→1.39 [A]
 *     - `imports`: r_main walk 2500→2400 [A]; r_main detour 1.25→1.26 [A]
 *     - `laneway-house`: r_live walk 2400→2300 [A]; r_live detour 1.04→1 [A]; r_bed walk
 *       4400→4300 [A]; route r_bed>r_bath walk 8400→8100 [AT]; route r_bed>r_bath detour
 *       2.58→2.41 [AT]
 *     - `library`: r_hall walk 3900→3700 [A]; r_hall detour 1.03→1 [A]; r_reading walk
 *       25400→25300 [S]; r_children walk 22700→22600 [E]; r_waisle walk 32400→32100 [AE];
 *       r_cafe walk 17700→17600 [E]; r_eaisle walk 11200→11100 [A]; r_eaisle detour 1.27→1.28
 *       [A]; r_lobby walk 22700→22600 [A]; r_stacks walk 51900→51700 [AE]; r_ref walk
 *       37100→36900 [AE]; r_staff walk 16000→15900 [A]; r_kitchen walk 8600→8400 [AE];
 *       r_kitchen detour 1.34→1.33 [A]; route r_kitchen>r_cafe walk 9700→9800 [A]
 *     - `materials`: r_shop walk 4100→3900 [AE]; r_shop detour 1.08→1.05 [E]; r_store walk
 *       10700→10600 [A]; r_store detour 1.33→1.32 [A]
 *     - `museum-wing`: g1 walk 8800→8600 [AE]; g1 detour 1.32→1.33 [E]; g2 walk 14800→14600
 *       [AE]; g3 walk 20800→20600 [AE]; g3 detour 1.31→1.3 [A]; corridor walk 10000→9900 [A];
 *       corridor detour 1.15→1.14 [A]
 *     - `museum-wings`: west.g1 walk 8800→8600 [AE]; west.g1 detour 1.32→1.33 [E]; west.g2 walk
 *       14800→14600 [AE]; west.g3 walk 13400→13100 [AE]; west.corridor walk 10000→9900 [A];
 *       west.corridor detour 1.15→1.14 [A]; east.g1 walk 8900→8600 [AE]; east.g2 walk
 *       14900→14600 [AE]; east.g3 walk 13200→13100 [A]; east.corridor walk 10100→9900 [A];
 *       east.corridor detour 1.15→1.14 [A]; hall walk 5900→5700 [A]; hall detour 1.02→1 [A]
 *     - `one-room`: r_main walk 2700→2400 [AE]; r_main detour 1.31→1.26 [AE]
 *     - `studio`: r_living walk 4000→3700 [AE]; r_living detour 1.29→1.26 [AE]; r_bed walk
 *       7500→7400 [A]; r_bed detour 1.39→1.4 [A]; r_hall walk 4600→4500 [A]; route r_bed>r_bath
 *       walk 5100→5000 [A]; route r_bed>r_bath detour 1.31→1.32 [A]
 *     - `terrace-row`: u1.bath walk 9200→9100 [A]; u1.bath detour 2.63→2.56 [A]; u1.hall walk
 *       5700→5500 [AE]; u1.hall detour 1.39→1.37 [AE]; u1.living walk 2400→2300 [A]; u1.living
 *       detour 1.37→1.38 [A]; u2.bed walk 2000→1900 [E]; u2.bed detour 1.26→1.22 [E]; u2.bath
 *       walk 9400→9100 [AE]; u2.hall walk 5900→5500 [AT]; u2.hall detour 1.42→1.37 [T];
 *       u2.living walk 2600→2300 [AE]; u2.living detour 1.4→1.38 [AE]; u3.bath walk 9800→9700
 *       [A]; u3.bath detour 2.43→2.38 [A]; u3.hall walk 6000→5800 [AE]; u3.hall detour
 *       1.44→1.42 [AE]; u3.living walk 2700→2600 [A]; u4.bed walk 2000→1900 [E]; u4.bed detour
 *       1.26→1.22 [E]; u4.bath walk 9400→9100 [AE]; u4.hall walk 5900→5500 [AT]; u4.hall detour
 *       1.42→1.37 [T]; u4.living walk 2600→2300 [AE]; u4.living detour 1.4→1.38 [AE]; route
 *       u1.bed>u1.bath walk 7300→7200 [A]; route u1.bed>u1.bath detour 2.79→2.74 [A]; route
 *       u2.bed>u2.bath walk 7400→7200 [A]; route u2.bed>u2.bath detour 2.72→2.74 [A]; route
 *       u3.bed>u3.bath walk 7300→7200 [A]; route u3.bed>u3.bath detour 2.52→2.48 [A]; route
 *       u4.bed>u4.bath walk 7400→7200 [A]; route u4.bed>u4.bath detour 2.72→2.74 [A]
 *     - `tiny-house`: r_main walk 1800→1600 [AE]; r_main detour 1.29→1.26 [AE]
 *     - `townhouse`: L0 r_hall walk 3700→3600 [E]; L0 r_hall detour 1.14→1.12 [E]; L0 r_living
 *       walk 4700→4500 [AE]; L0 r_living detour 1.4→1.41 [E]; L0 r_wc walk 7400→7100 [AE]; L0
 *       r_wc detour 1.37→1.36 [A]; L0 r_kitchen walk 4100→2300 [AE]; L0 r_kitchen detour
 *       1.39→1.35 [AE]; L0 route r_kitchen>r_living walk 9200→10400 [AT]; L0 route
 *       r_kitchen>r_living detour 1.56→1.39 [AT]
 *     - `transit-hall`: r_shop1 walk 61680→61440 [AE]; r_shop2 walk 55200→54960 [AE]; r_shop3
 *       walk 48600→48360 [AE]; r_shop4 walk 42120→41880 [AE]; r_paid walk 34200→34080 [E];
 *       r_unpaid walk 13920→13680 [AE]; r_unpaid detour 1.08→1.07 [E]; r_lobby walk 23280→23040
 *       [A]; r_wc_a walk 23520→23400 [A]; r_wc_a detour 2.42→2.43 [A]
 *     - `two-bed`: r_kitchen walk 11900→11600 [AE]; r_bed1 walk 9300→8900 [AE]; r_bed1 detour
 *       1.7→1.68 [AE]; r_bed2 walk 15000→14900 [E]; r_bed2 detour 2.26→2.28 [E]; r_bath walk
 *       4400→4100 [AE]; r_hall walk 1400→1200 [A]; r_hall detour 1.07→1 [A]; route
 *       r_bed1>r_bath walk 5700→5400 [A]; route r_bed1>r_bath detour 1.31→1.29 [A]; route
 *       r_bed2>r_bath walk 10600→10800 [A]; route r_bed2>r_bath detour 3.12→3.08 [A]
 *     - `two-storey`: L0 hall walk 3600→3500 [A]; L0 living walk 9000→8900 [A]; L0 kitchen walk
 *       5500→5400 [A]; L0 kitchen detour 1.3→1.29 [A]
 *
 * `garage-`, `outdoor-` and `roof-void-byte-identity.test.ts` carry their own copies of some of
 * these rows and moved for exactly these reasons; each was re-measured in the same commit with
 * its own digest body.
 *
 * ## `museum-wings`: both rows re-measured — the main door is a mirror pair (backlog 6.8)
 *
 * The EXAMPLE changed, on a compiler that alone moves nothing: the same sweep (every storey's
 * SVG, `describe()`, `lint()`, `compile().diagnostics`, plus `lint()` under
 * `accessibility-advisory` and `describe --facts symmetry`, over every example and fixture)
 * run before and after the `W_SWING_OBSTRUCTED` change with the examples untouched moved 0 of
 * 279 payloads. Then `d_main` (one 1800 mm leaf at x=21000, `hinge left`) became `d_main_w`
 * and `d_main_e`, two 1000 mm leaves at x=20500 / 21500 hinged on their outer jambs and
 * meeting at a shared closed jamb on the axis. Field by field, before → after:
 *
 *   - SVG (49070 → 49982 bytes): `hall_south`'s cut in the poche path (fill and stroke)
 *     widens from 20100…21900 to 20000…22000, one gap, no sliver at the shared jamb; the one
 *     door's opening polygon, leaf `<line>` and swing arc become two, `(20000,11000)` arc to
 *     `(21000,12000)` and `(22000,11000)` arc to `(21000,12000)`; the `dims auto` south
 *     chain 20250 | 1800 | 20250 becomes 20150 | 1000 | 1000 | 20150 (its ticks and texts
 *     move with it). Nothing else in the drawing.
 *   - `describe()`: `doors` 5 → 6 and the caption's "5 doors … and 1 more" → "6 doors … and 2
 *     more"; `doors[]`/`access.doors[]`/`entrances`/`placement.elements` carry `d_main_w` and
 *     `d_main_e` (width 1000, clear 940) for `d_main` (1800, clear 1740); `placement` total
 *     18 → 19, absolute 12 → 13. The widest route in is now through a wing's 1200 mm exit (clear
 *     1140), not the 1800 mm main door, so every `access.rooms[].bottleneckClearWidth` and
 *     `circulation.rooms[].bottleneckClearWidthMm` (nine each) is 1740 → 1140 — each leaf of a
 *     double door is its own 940 mm door to the analysis. Three walks re-seed: west.g3 13100 →
 *     12600, detour 1.41 → 1.4, `d_main` → `d_main_w`; east.g3 the same with `d_main_e`; hall
 *     5700 → 6100, detour 1 → 1.07, `d_main` → `d_main_w` (the entrance left the axis). Under
 *     `--facts symmetry`, `full` is C1 → D1 x about (21000,6000) (`symmetry.test.ts`).
 *   - `lint()` and `compile().diagnostics`: `[]` before and after, and `[]` under
 *     `accessibility-advisory` too: a double door's two leaves are one assembly, clear at any
 *     swing clearance (`isDoubleDoorPair`).
 *
 * The later hint fix (the narrowing width recomputed and proved, the message's numbers rounded
 * to agree) moves no row here: no example's default `lint()` carries a `W_SWING_OBSTRUCTED`.
 * It moves only `lint()` under `accessibility-advisory`, which no digest covers, for
 * `furnished-flat`, `hillside-villa`, `imports` and `materials` (the quoted widths; the
 * minimum they are measured against, 850 → 960 mm, the narrowest door that profile passes
 * without `W_DOOR_CLEARANCE` or `W_PATH_TOO_NARROW`; and `hillside-villa`'s two `wc`
 * distances 802 → 801 mm with their shortfalls 48 → 49).
 *
 * ## Circulation on storeys reached only by a shaft: three examples, both rows each
 *
 * Case (1), the compiler changed, deliberately (owner-approved). A storey with no exterior
 * door that a shaft reaches used to have `circulation: null` while lint's reachability rule
 * already walked it from the room the stair lands in; `computeCirculation` now takes the
 * arriving runs as that storey's entrances (`arrivals`). A run arrives on L when a
 * neighbouring stop of its shaft is reachable (storey and room) in the room-aware building
 * graph with L taken out (`arrivalRuns`) — order-independent; a run boarded on L for a floor
 * reachable only through L is no entrance. Each walk starts in the row of cells in front of
 * the edge a person steps off at — the HEAD of the flight from that side,
 * `oppositeSide(tailEdge(run on the neighbouring storey))`, never the foot of a flight
 * continuing onward — seeded at the run's width, with the run's halo lifted outside that
 * edge, and the doors are walked from the arrival rooms.
 * `hillside-villa`, `townhouse` and `two-storey` move — the three examples with such a
 * storey (`garden-house`'s upper floor has its own balcony door, `access.hasEntrance:
 * true`, and does not move). For every storey of all three the SVG and
 * `compile().diagnostics` are byte-identical; in `describe()` the ONLY moved field is the
 * upper storeys' `levels[i].circulation`, `null` → the model below. The top-level
 * `circulation` repeats `levels[0]`, so it moves only on a plan whose LOWEST storey is
 * shaft-reached (a basement reached down from a ground floor); in all three examples
 * `levels[0]` is the grounded ground floor, so it does not move. Swept per storey (SVG,
 * `describe()`, `lint()`, `compile().diagnostics`, `lint()` under `accessibility-advisory`)
 * over every example, fixture, recovery-corpus, eval-golden and fidelity plan against
 * `feat/math-robustness`, after a planted label edit was caught by the same sweep: only these
 * three and `test/recovery-corpus/two-storey.arch` (a copy of `two-storey`, no digest pin)
 * moved. `entranceId` is the arriving stair's id; every model has one arrival, so no room
 * carries its own `entranceId`. Outside these tables the same change moves one docs fence:
 * the "Two-storey" example in `docs/language-reference.md` (its `levels[1].circulation`,
 * `null` → a model; no test pins a digest of it).
 *
 *     - `two-storey` level 2 (`stair` 900 × 2600; the ground flight is `dir up`, boarded at
 *       its bottom, so you step off at its top edge, y = 1500 — also the upper run's own tail;
 *       seeds at y = 1450, x = 150…950; seed width 900): entranceId `stair`; landing walk
 *       1200, bottleneck 900, detour 1.34; bath 4900 / 700 / 1.14; bed1 4400 / 700 / 1.07;
 *       bed2 7100 / 700 / 1.41; routes bed1 → bath 7900 / 740 / 1.41, bed2 → bath 5200 / 740 /
 *       1.66. The 700 is a one-hop clearance cell (`centreFreedomToClearWidth(1)`), narrower
 *       than any door on the way (740, 840): the landing is the strip between the `gallery`
 *       void (to y = 1300) and the flight's head (y = 1500).
 *     - `townhouse` level 2 (`st` 900 × 3200; arrived up the ground `dir up` flight, so at its
 *       TOP edge, y = 2600 — not the bottom edge where this storey's own `dir up` run is
 *       boarded to climb on; seed width 900): entranceId `st`; r_landing 1300 / 900 / 1.32;
 *       r_bed1 3000 / 740 / 1.19; r_bath 5700 / 740 / 1.4; r_bed2 8000 / 740 / 1.24; routes
 *       r_bed1 → r_bath 7300 / 740 / 2.09, r_bed2 → r_bath 6900 / 740 / 2.12 (a route runs room
 *       to room and does not depend on the entrance). 740 is each 800 mm door's modeled clear
 *       width.
 *     - `townhouse` level 3 (arrived up level 2's `dir up` run, so at its top edge — also this
 *       storey's own `dir down` tail): entranceId `st`; r_landing 1300 / 900 / 1.32; r_study
 *       3000 / 740 / 1.19; r_bath 5700 / 740 / 1.4; r_master 8000 / 840 / 1.24 (its 900 mm
 *       door); route r_master → r_bath 6900 / 740 / 2.12.
 *     - `hillside-villa` level 2 (`stair` 2200 × 1000, landscape; the ground flight is `dir
 *       up`, boarded at its right end, so you step off at the LEFT edge, x = 4900 — also the
 *       upper run's own tail; seeds at x = 4850, y = 2750…3650; seed width 1000): entranceId
 *       `stair`; r_bed2 2400 / 640 / 1.39; r_bed3 9000 / 640 / 1.48; en2.room 1300 / 640 / 1;
 *       en3.room 7000 / 640 / 1.66; r_master 9900 / 640 / 1.81; en_m.room 10000 / 640 / 1.21;
 *       r_landing 3600 / 1000 / 1.38; r_gallery 7500 / 900 / 1.41; routes r_bed2 → en2.room
 *       1100 / 640 / 1.09, r_bed3 → en3.room 2000 / 640 / 1.05, r_master → en_m.room 5500 / 640
 *       / 1.3; `unmeasured` r_linen `no_threshold` (its door opens onto the flight's flank).
 *       640 is a 700 mm door's clear width: en2 and en3 are entered by their 700 mm corridor
 *       doors, en_m by its one 700 mm door `d_enm`, and bedrooms 2 and 3 through their
 *       en-suites, because each bed's body-radius halo covers the bedroom's own doorway, which
 *       never carves. r_master's 640 is NOT a door on its way: it is set on the one-cell
 *       passage under the flight (y = 4050), where one cell, (4950, 4050), carries the 640 mm
 *       stamp of `d_en2_corr`'s carve — the far seed the door's inward walk reached by stepping
 *       through the stair footprint (a pre-existing carve rule; the passage's other cells read
 *       700). The narrow fix (no stamp on a far seed that was already free) was measured over
 *       the whole corpus and rejected: it also moved
 *       `eval/fidelity-plans/min-bedroom-flat.laundered.arch` (`circulation.routes[0]`'s
 *       bottleneck 740 → 14000, the open-room value: there the far-seed stamp is the door's
 *       only width on the route). The artefact no longer ships: a connector's inward walk
 *       now stops at the room's first eroded cell, so `d_en2_corr` never seeds past the
 *       flight and r_master reads 9900 / 700 / 1.81 (see "a connector's inward walk stops
 *       at the room's first eroded cell" below, which leaves that eval plan unmoved).
 *
 * `lint()`: no `W_CIRCUITOUS_PATH` (the largest new detour is 2.12, under the 3.0 maximum);
 * new `W_PATH_TOO_NARROW` only, INSERTED at that rule's place in the rule order of each
 * storey's list (the old list is a subsequence of the new one, not a prefix), every
 * pre-existing diagnostic unchanged and in its relative order. Default profile (700 mm):
 * `hillside-villa` level 2 gains six — Bedroom 2, Bedroom 3, the three Ensuites and Master
 * Suite, each "squeezes to 640 mm (60 mm below the 700 mm minimum)" (the Master Suite's
 * walk warning was later replaced by its route's, below); `townhouse` and
 * `two-storey` gain none. Under `accessibility-advisory` (900 mm, no digest covers it) the
 * same six read "260 mm below the 900 mm minimum", and `townhouse` gains six (level 2 Bedroom
 * 1, Bathroom, Bedroom 2 at 740, 160 below; level 3 Study and Shower room at 740, Main bedroom
 * at 840, 60 below) and `two-storey` three (level 2 Bath, Bedroom 1, Bedroom 2 at 700, 200
 * below).
 *
 * `hillside-villa.arch`'s comment above `d_en2_corr` was corrected in the same change (it said
 * the plan leaves one warning in; it leaves nine; it now also says why the count stays nine
 * without the carve artefact; it was rewritten again when the artefact went, below). Every default-profile
 * diagnostic's span lies above that comment, so no span moved and neither row moved for it:
 * both rows were re-measured, with the tests' own digest bodies, to the same values. Under
 * `accessibility-advisory` (no digest covers it) four of its 29 diagnostics lie below the
 * comment and their spans shift uniformly by the bytes added, every other field unchanged —
 * case (2).
 * `repair()` of the edited file differs only in its echoed source text and those offsets.
 *
 * ## `hexagon-pavilion`: both rows re-measured — a threshold no longer carves in carve order
 *
 * Case (1), the compiler changed, deliberately: an equivariance fault the random-plan oracle
 * found (`test/equivariance-corpus.test.ts`, "closed classes", the carve-order witnesses). A
 * connector's threshold points are visited centre, +d, −d in the frame's own axis order, and
 * each point's seeds were read off the LIVE nav mask, so a point could seed on a cell an
 * earlier carve had just opened — an earlier point of the same connector (a turn or flip
 * reverses the ± order: a turned plan reported a bottleneck of 740 against 700) or an earlier
 * connector (source order: a second drum portal into `g_sw` gave 8800 or 8200 by which was
 * written first). Every seed is now read off the mask as it stood before ANY connector carved
 * (`buildGrid`); nothing else changed.
 *
 * Swept before → after on the same tree, 84 files (the examples incl. `lib/`, `test/fixtures`,
 * `test/recovery-corpus`, `eval/goldens`, `eval/fidelity-plans`), seven digests per file:
 * every storey's SVG, `describe()`, `lint()`, `compile().diagnostics`, `lint()` under
 * `accessibility-advisory`, this file's combined digest, and the `--overlay circulation` SVG.
 * The sweep was shown able to fail first: 1 mm planted on `r_bed1`'s walk, a room only
 * rectangular plans have, moved `describe()` on 13 files. The result:
 *
 *   - SVG, `lint()`, `compile().diagnostics` and the accessibility `lint()`: byte-identical on
 *     all 84 files.
 *   - `describe()` (and so these rows): moved on `hexagon-pavilion` only. Field by field,
 *     `circulation.rooms[g_sw]` and `circulation.rooms[g_se]`: walk 9800 → 8800, detour
 *     1.87 → 1.68. Bottlenecks (1340), every other room, routes and `blocked`/`unmeasured`
 *     are byte-identical.
 *   - The `--overlay circulation` SVG (opt-in, pinned by no baseline): moved on 14 files and
 *     no measured fact moved with it outside the hexagon. `eval/goldens/` anchor-furniture,
 *     dims-auto-cottage, galley-kitchen, relational-studio, three-bed-2bath, two-bath-flat,
 *     two-bed-hall; `examples/` aquarium, gallery-l, hillside-villa, library, materials;
 *     `test/recovery-corpus/materials`: a room's pinch marker moves 100–400 mm along one axis
 *     at the same `clearMm`, and a room walk or key route is drawn along a different polyline
 *     of the SAME length with the same two ends (a tie among shortest paths, broken on a grid
 *     whose carved cells differ). `hexagon-pavilion`: g_sw and g_se are drawn along their new
 *     8800 walks, and g_ne/g_nw along equal-length (12100) alternatives.
 *
 * The two hexagon galleries are the ones behind the OBLIQUE drum portals, whose seeds come
 * from the polygon branch's ring scan: under the live mask the scan found cells earlier
 * threshold points had opened inside the 1200 mm masonry and tunnelled from them. The old 9800
 * was itself produced by that carve order — "Circulation v2" above already recorded it as
 * rule-consistent, not a correction (backlog C.5) — and the new 8800 is the same rule with the
 * order taken out, not a measured truth either.
 *
 * ## `hillside-villa`: both rows re-measured — a connector's inward walk stops at the room's first eroded cell
 *
 * Case (1), the compiler changed, deliberately: the carve artefact "Circulation on storeys
 * reached only by a shaft" above recorded as r_master's 640. A connector's carve seeds come
 * from `seedCells`, which walks inward from each threshold point to the room's first free
 * cell. That walk stepped on through cells the clearance erosion had taken — past a fixture,
 * or a stair's whole footprint — and the carve from the far seed stamped the doorway's width
 * on a cell nowhere near the doorway. `buildGrid` now records each room's eroded FLOOR cells
 * (an eroded cell under a wall is a halo reaching through it and stays crossable), and a
 * connector's walk stops at the first of them, seeding nothing beyond. A front door's seed
 * is read as before. Sealing it too was measured and rejected: the closed-class witness "a
 * room split by furniture, entered by an opening with a threshold point on a line"
 * (`test/equivariance-corpus.test.ts`) then measured zero circulation rooms.
 *
 * Swept before → after on the same tree, 254 rows (the 84 files of the hexagon sweep above,
 * plus every ```arch fence under `docs/`), the same seven digests per row. The sweep was
 * shown able to fail first: 1 mm planted on `r_bed1`'s walk moved `describe()` on 14 files.
 * The result:
 *
 *   - SVG and `compile().diagnostics`: byte-identical on all 254 rows.
 *   - `describe()`, `lint()`, accessibility `lint()` and the overlay: moved on
 *     `hillside-villa` only. `eval/fidelity-plans/min-bedroom-flat.laundered.arch`, which the
 *     narrow fix rejected above moved, is byte-identical in every column.
 *   - `describe()`, field by field: level 2 `circulation.rooms[r_master].bottleneckClearWidthMm`
 *     640 → 700 — the width the section above measured on the passage's other cells. Its walk
 *     (9900) and detour (1.81), every other room, every route (r_master → en_m.room 5500 / 640 /
 *     1.3 included) and `unmeasured` are byte-identical; level 1 is byte-identical.
 *   - `lint()`, default profile (700 mm): still nine. "The walk from the entrance to "Master
 *     Suite" squeezes to 640 mm (60 mm below the 700 mm minimum)." is gone, and "The route
 *     from "Master Suite" to "Ensuite" squeezes to 640 mm (60 mm below the 700 mm minimum)."
 *     takes its place at the same line, column and span (the room's own, 13163–13330): a key
 *     route is flagged for its from-room only when the room's walk was not
 *     (`src/lint/rules/circulation-facts.ts`), and the route is `d_enm`'s, a real 700 mm door.
 *     Route warnings follow every walk warning, so it now comes sixth of the six, after the
 *     three Ensuites, where the walk warning came between the second and third. Every other
 *     diagnostic is unchanged.
 *   - `lint()` under `accessibility-advisory` (900 mm, no digest covers it): still 29 (nine
 *     `W_PATH_TOO_NARROW`). Only the Master Suite's walk message moved: "squeezes to 640 mm
 *     (260 mm below the 900 mm minimum)" → "squeezes to 700 mm (200 mm below the 900 mm
 *     minimum)"; its route is not flagged, because its walk still is.
 *   - The `--overlay circulation` SVG (opt-in, pinned by no baseline): level 1 only, two pinch
 *     markers at the same `clearMm` move one axis — Powder's 740 x 9150 → 9250 at y 2350,
 *     Study's 840 y 1950 → 1650 at x 4150. Both have one cause: `d_powder`'s carve no longer
 *     walks through the halo of the Powder `wc` (flush, in the halo of the door's −d
 *     threshold point). With that `wc` deleted, the trees before and after draw every level-1
 *     marker identically, Study's included; Study's marker moves only as a tie-pick among
 *     equal-clearance cells on a grid whose carved cells differ (the overlay-only class of
 *     the hexagon section above). Every walk and route polyline is unchanged. Level 2's overlay is byte-identical to the plain level-2
 *     render before and after: the overlay draws nothing on a storey reached only by a shaft
 *     (a pre-existing gap, not this change), so the moved 700 is not drawn.
 *
 * No corpus file shows it, but the rule has a second, wider consequence: a doorway with
 * furniture within R + δ of its face reads `blocked` from that side. R is the body radius
 * (300 mm); δ is the distance from the wall face to the centre of the first cell the wall
 * leaves free (100 mm for a 100 mm partition on a 100 mm grid edge; 88 mm for the same wall
 * on 108 mm cells). A threshold point's inward walk first meets that cell, the furniture's
 * halo takes it exactly when gap − δ ≤ R, and every walk then stops and seeds nothing. Where
 * every threshold point's walk was straight, the old carve back was refused anyway and the
 * room already read `blocked` at the same gap. What changes is a doorway with a point on a
 * lattice line, or within tolerance of a room corner (whose walk runs diagonally): its walk
 * stepped through the halo and the furniture to free floor beyond, and an L-shaped carve back
 * bored through the wall beside the doorway, so the room was measured through that tunnel
 * with the door's width stamped over the pinch, and its routes with it. The red team's
 * random-plan probe found 7 such flips per ~436 valid plans per seed. The threshold is
 * pinned at both cell sizes by `test/carve-inward-walk.test.ts` (blocked at R + δ, with
 * 0 < `widestWayInMm` < 2R; measured 1 mm further off), beside the landing plan that pins
 * the far-seed stamp itself. The two plans read differently before the change: the bedroom
 * past the flight 640 instead of 700, and the bath at 400 mm measured.
 *
 * `hillside-villa.arch`'s comment above `d_en2_corr` was rewritten in the same change (it
 * called the Master Suite's 640 an artefact of the walk grid; it now says the sixth warning
 * is that room's route through `d_enm`). It is 87 bytes and one line shorter. Every
 * default-profile span lies above it, so both rows measure the same with the old comment or
 * the new; under `accessibility-advisory` the four diagnostics below it — `W_SWING_OBSTRUCTED`
 * and `W_DOOR_CLEARANCE` on lines 257 and 258 — shift by exactly −87 bytes and −1 line, every
 * other field unchanged (case (2)). Both rows were re-measured with a script that imports
 * `test/helpers/byte-identity-digest.ts` and that first reproduced the old values on the tree before the
 * fix: whole surface f93556cb… → 80285cb2…, summary 0bce7b7b… → 759c93ef….
 *
 * ## A far seed's width is the minimum of every constraint on it — no row moved
 *
 * Case (1), the compiler changed, deliberately (owner decision, backlog E.6–E.10's far-seed
 * question; ADR 0008's 2026-10 far-seed addendum): a carve's far seed, already walkable, now
 * reads min(connector width, the room's own clearance there) instead of the connector's width.
 *
 * Swept before (`05b1145`) → after, 265 rows (the files of the sweeps above plus
 * `eval/faults/` and every ```arch fence in the root and `docs/` Markdown), the same seven
 * digests per row. The sweep was shown able to fail first: planting the rejected variant (no
 * far-seed stamp at all) moved 32 rows, `min-bedroom-flat.laundered`'s `describe()` among them.
 * The result:
 *
 *   - SVG, `compile().diagnostics`, `describe()`, `lint()`, accessibility `lint()` and the
 *     combined digest: byte-identical on all 265 rows, so every row of both tables stands.
 *     Far seeds narrower than their door do occur in the corpus (55 cells on hillside-villa's
 *     overlay grid alone), but no room's or key route's widest way in passes only through them.
 *   - The `--overlay circulation` SVG (opt-in, pinned by no baseline): moved on 10 files —
 *     `eval/goldens/` accessible-flat, anchor-furniture, galley-kitchen; `examples/` clinic,
 *     hillside-villa, library, museum, studio; `test/recovery-corpus/` clinic, studio. Only
 *     pinch markers move (32 of them, each diamond with its label), every one at the same
 *     `clearMm`, from one cell stamped with that width to another; 31 stay on the same
 *     doorway and one of library's moves to another 940 mm door on the same route. No walk
 *     or route polyline moves. Cause: a marker is the narrowest cell the widest search
 *     reached first among equal-clearance cells, and the search's pop order changed where a
 *     far seed elsewhere now reads narrower (the tie-pick class of the sections above).
 *
 * ## A key route starts on its room's floor — nothing moved
 *
 * Case (1), the compiler changed, deliberately (ADR 0008's far-seed addendum): a key route's
 * sources are its from-room's cells that were walkable before any threshold was carved, no
 * longer the cells a carve opened inside its rectangle. Swept before (`95db8b0`) → after over
 * the same 265 rows and seven digests; a 1 mm plant on every route's walk moved `describe()`
 * on 43 rows first. Result: all seven digests byte-identical on all 265 rows, the overlay
 * included. The corrected case is not in the corpus; it is pinned by
 * `test/route-source-floor.test.ts`.
 *
 * ## `hillside-villa`: both rows re-measured — a room is reached on its floor
 *
 * Case (1), the compiler changed, deliberately (owner-delegated; ADR 0008's far-seed
 * addendum): a room's cells — the ones its walk and bottleneck are read on, and a key route's
 * target — are its FLOOR, the cells walkable before any threshold was carved. A doorway's
 * opened wall cells can lie in a room's rectangle (a cell belongs to the room holding its
 * centre), and a room read at its best cell took them: the door's side of the threshold, not
 * the floor behind it.
 *
 * Swept before (`96bc82a`) → after, 265 rows, seven digests; a 1 mm plant on every walk moved
 * `describe()` on 87 rows first. The result:
 *
 *   - Every storey's SVG, `compile().diagnostics` and the default `lint()`: byte-identical on
 *     all 265 rows. `describe()`: moved on `hillside-villa` only.
 *   - `describe()`, field by field: level 1 (and the top-level copy)
 *     `circulation.rooms[r_terrace].bottleneckClearWidthMm` 1140 → 840. Its walk and detour,
 *     every other room, every route, `blocked`/`unmeasured` and level 2 are byte-identical.
 *     Mechanism: the terrace has two doors, and 32 opened cells lie in its rectangle — 24 of
 *     `d_kit_terrace` (2400 mm sliding, 2340 clear; nav-grid row 82, ix 153–176) and 8 of
 *     `d_din_terrace` (840 clear; ix 135, rows 88–95). The kitchen door's cells are reached
 *     through the kitchen at 1140, but the floor behind them is the one-cell strip between the
 *     wall and the two sun loungers, every cell 700 mm (then read as the far seeds'
 *     min(2340, 700); their own clearance since the far-seed stamp was dropped).
 *     `d_din_terrace` opens onto open floor. So the terrace's floor is reached at best at 840,
 *     through the dining door; 1140 was the kitchen door's threshold, not the terrace.
 *   - `lint()` under `accessibility-advisory`: 29 → 30, one insertion and nothing else —
 *     "The walk from the entrance to "Terrace" squeezes to 840 mm (60 mm below the 900 mm
 *     minimum)." (level 1); the diagnostics after it shift by one index, every field unchanged.
 *   - The `--overlay circulation` SVG (opt-in, pinned by no baseline): moved on 14 files, only
 *     pinch markers (22). `hillside-villa`: the terrace's marker 1140 → 840, now at
 *     `d_din_terrace`; one 940 marker moves to another 940 mm cell. The other 20, on
 *     `eval/goldens/` accessible-flat, compact-studio, dims-auto-cottage, galley-kitchen,
 *     relational-studio, sized-office-mix, three-bed-2bath, two-bed-hall; `examples/`
 *     bungalow, clinic, courtyard-house, furnished-flat; `test/recovery-corpus/clinic`, keep
 *     their `clearMm` and move along the same doorway: the room's best cell is now a floor
 *     cell, whose limiting cell is another of the door's equal-width cells. No walk or route
 *     polyline moves.
 *
 * Both rows were re-measured with a script that imports `test/helpers/byte-identity-digest.ts` and first
 * reproduced the old values on the tree before: whole surface 80285cb2… → 8bc280e3…, summary
 * 759c93ef… → 3d977524….
 *
 * ## No far-seed stamp — no row moved
 *
 * Case (1), the compiler changed, deliberately (owner-delegated; ADR 0008's far-seed
 * addendum, "No far-seed stamp"): a carve stamps its door's width only on the cells it opens;
 * the far seed keeps the room's own clearance. Swept before (`94d7e39`) → after, 265 rows,
 * seven digests; a 1 mm plant on every walk moved `describe()` on 87 rows first. Result: SVG,
 * `compile().diagnostics`, `describe()`, `lint()` and accessibility `lint()` byte-identical on
 * all 265 rows (`min-bedroom-flat`'s route stays 740). The `--overlay circulation` SVG moved on
 * 27 files, only pinch markers — 90, each at the same `clearMm`, 89 of them now on the door's
 * opened cells, where the far seed had carried the same width (the 90th, on
 * `test/fixtures/zones-wings`, an entrance seed 100 mm along). Files: the
 * `docs/language-reference.md` fence #10; `eval/fidelity-plans/` capped-wet-room.laundered,
 * two-bed-min-area.faithful; `eval/goldens/` accessible-flat, bungalow, sized-bedrooms,
 * sized-kitchen-flat, strip-attach-clean, strip-corridor, three-bed-2bath, two-bath-flat,
 * two-bed-hall; `examples/` aquarium, bungalow, furnished-flat, gallery-l, garden-house,
 * hillside-villa, library, museum, studio, terrace-row, transit-hall, two-bed;
 * `test/fixtures/zones-wings`; `test/recovery-corpus/` studio, terrace-row.
 *
 * Re-measured for the visual-polish symbol redraw: SVG only, describe/lint/diagnostics unchanged
 * (substitution check reproduces the old digests).
 *
 * ## `hillside-villa`'s whole-surface row re-measured: `dims auto` ends on the outermost face
 *
 * Case (1), the compiler changed, in the drawing only (backlog E.17, `facade-probe-order`).
 * Level 2's right facade has two parallel walls equidistant from its probe point (13800, 5100):
 * the 300 mm shell and the `en_m` ensuite's 100 mm wall, both on x = 13800. `probeSide` kept
 * whichever `ir.walls` listed first (the ensuite's, outer face 13850); it now keeps the
 * outermost face (the shell's, 13950), where the walls are drawn. Field by field: level 2's
 * SVG moves only the right-corner tick of the bottom and top `dims auto` chains, x 13850 →
 * 13950 (the closing spans 5850 → 5950 and 1550 → 1650, both overalls 14000 → 14100, each
 * number re-centred 50 mm right). Level 1's SVG, `describe()`, `lint()` and
 * `compile().diagnostics` are byte-identical: the old level-2 SVG put back into the new
 * payload reproduces the old row, and the `SEMANTIC_BASELINE` row below did not move. Swept
 * over all 272 corpus plans (every storey; SVG, `describe()`, both `lint()` profiles,
 * diagnostics): the only other drawing that moved is the E.17 witness fence in
 * `docs/backlog.md`, the same tie. The PNG golden's changed pixels lie within
 * x ∈ [6658, 14017], y ∈ [−990, −197] ∪ [10330, 11176] mm, the two chain bands.
 *
 * ## `garden-house`: both rows re-measured — the example stopped seating its tables twice
 *
 * Case (2)'s sibling: the example SOURCE changed and the compiler did not (backlog D.1).
 * `dining_table` and `outdoor_table` draw their own chairs, and the example also placed four
 * `chair`s round the one and four `outdoor_chair`s round the other; those eight lines are gone
 * (and its two comments now count fourteen outdoor families). Field by field, ground storey
 * only — the first floor's SVG is byte-identical:
 *
 *   - **SVG (level 1).** The eight chairs' primitives are gone; the "Kitchen/Dining" label
 *     and its area move from y = 9030/9415 to 9855/10240, label placement no longer having the
 *     chairs to avoid; the legend loses its `outdoor_chair` row (`chair` stays: the study has
 *     one), so the table and the page are one 340 mm row shorter (page height 42425 → 42085).
 *   - **`describe()`.** `furniture[]` loses the eight entries and the auto-ids after them
 *     renumber (`car_19` → `car_15` … `shrub_48` → `shrub_40`); `freedom` counts 48 → 40
 *     (absolute 38 → 30). The removed chairs were obstacles, so two walks move: `r_kitchen`
 *     3800 → 4100 mm (detour 1.33 → 1.46) and the kitchen → living route 9500 → 7800 mm
 *     (1.29 → 1.11); every bottleneck is unchanged. The sheet's `W_DRAWING_OVERFLOW` message
 *     quotes the taller drawing area the shorter legend leaves: 17950 → 18290 mm, over by
 *     4050 → 3710 mm (`test/drawing-overflow.test.ts` re-measured with it).
 *   - **`lint()`.** The one deliberate warning (`W_ROOM_NOT_EQUATOR_FACING`, Bedroom 2) is
 *     unchanged but for its span, 12627 → 12104: the 523 bytes removed above it. No new
 *     warning.
 *
 * Swept over all 273 corpus plans (every storey; SVG, `describe()`, both `lint()` profiles,
 * diagnostics, the circulation overlay): no other row moved. The PNG golden is a shorter page
 * (561 × 401 → 561 × 398 px), so it cannot be diffed pixel for pixel; the old and new SVG
 * rastered over one fixed window differ only within x ∈ [2880, 3420] ∪ [3680, 6620] ∪
 * [10280, 12820], y ∈ [8880, 15900] ∪ [33440, 40440] mm: the chairs, the label and the legend
 * (its frame, and its rows from the removed one down).
 *
 * ## `hillside-villa`: both rows re-measured — the piano turns its keyboard to the room
 *
 * The example SOURCE changed and the compiler did not (backlog D.2). The living room's
 * `piano at (3200,4400) size 1300x1300` stood with its keyboard 100 mm off the north wall, on
 * a square footprint too shallow for the bench. It is now `at (3000,8700) size 1600x1200
 * rotate 270`, by the east wall beside the bay: keyboard to the west, a depth of 1.33 widths
 * so the bench is drawn, 125 mm off the east wall face and 175 mm off the south one. Field by
 * field, ground storey only — level 2's SVG and `compile().diagnostics` are byte-identical:
 *
 *   - **SVG (level 1).** Only the piano's primitives: the old glyph's are gone and the new
 *     one's (with the bench's two) are drawn, ink within x ∈ [3036, 4593], y ∈ [8700, 9900].
 *   - **`describe()`.** The piano gains `rotate: 270`. It no longer stands in the mouth of the
 *     living/dining opening, so three bottlenecks widen 940 → 1100 mm: `r_living`, `r_dining`
 *     and the kitchen → dining route. No walk distance moves.
 *   - **`lint()`.** The same nine warnings, field for field, but for a uniform span shift of
 *     +11 on the five diagnostics below the piano line: the bytes ` rotate 270` added.
 *
 * Swept over all 273 corpus plans as above: no other row moved. The PNG golden's changed
 * pixels lie within x ∈ [2971, 4665], y ∈ [4351, 5780] ∪ [8639, 9963] mm: where the piano
 * stood and where it stands.
 *
 * ## `garden-house`'s whole-surface row re-measured: three legend swatches show more marks
 *
 * Case (1), the compiler changed, in the drawing only (backlog D.3). The legend's `grass`,
 * `gravel` and `tarmac` swatches draw their pattern at a smaller `zoom` (`GROUND_SWATCH_FRAME`,
 * `src/hatches.ts`: 0.8 → 0.32, 1 → 0.67, 1 → 0.72), so each holds seven to nine marks instead
 * of two to four. Field by field: level 1's SVG moves exactly three `<path>`s, those three
 * swatches' re-framed fills; no surface on the plan moves. Level 2's SVG, `describe()`,
 * `lint()` and `compile().diagnostics` are byte-identical: the old level-1 SVG put back into
 * the new payload reproduces the old row, and the `SEMANTIC_BASELINE` row below did not move.
 * Swept over all 273 corpus plans as above: no other row moved — `garden-house` is the one
 * plan that draws a legend over those three materials. The PNG golden's changed pixels lie
 * within x ∈ [3959, 4382], y ∈ [27618, 29418] mm, the swatch column from `grass` to `tarmac`.
 *
 * ## `clinic`'s whole-surface row re-measured: a room name too wide for its room wraps
 *
 * Case (1), the compiler changed, in the drawing only. A room name that does not fit its room
 * on one line at the drawing's label size is drawn on several when a wrapped form fits
 * (`wrapLabels`, `src/label-placement.ts`). In `clinic` that is the accessible WC: "Accessible
 * WC" at 350 mm is 2821 mm wide by the shared estimate, the room's wall-free run 2745 mm. Field
 * by field: the SVG moves exactly two `<text>`s — the name becomes one `<text>` (same x, y and
 * attributes) holding `<tspan>`s "Accessible" (y 8870) and "WC" (y 9290), and the area figure
 * moves from y 9465 to 9675. `describe()`, `lint()` and `compile().diagnostics` are
 * byte-identical: the old SVG put back into the new payload reproduces the old row, and the
 * `SEMANTIC_BASELINE` row did not move. Swept over all 274 corpus plans (every storey; SVG,
 * `describe()`, both `lint()` profiles, diagnostics, the circulation overlay, the annotated
 * accessible SVG): no other example row moved.
 *
 * ## `hillside-villa`: both rows re-measured — an en-suite beside a bathroom off circulation is not flagged
 *
 * Case (1), the compiler changed, in `lint()` only. `W_BATH_VIA_BEDROOM` now fires only on a
 * storey with NO wet room reachable without passing through a bedroom
 * (`wetRoomsOnlyViaBedroom`, `src/analyze.ts`). On level 2 the two bedroom-band ensuites open
 * off the landing, so the master ensuite `en_m` — one door, into the Master Suite — is no
 * longer named. Field by field: `lint()` loses exactly that one diagnostic
 * (`W_BATH_VIA_BEDROOM`, span 2564, `Bathroom "Ensuite" is reachable only through a bedroom.`)
 * and keeps the other eight in order, byte for byte; every storey's SVG, `describe()` and
 * `compile().diagnostics` are byte-identical. Proved by putting that diagnostic back at its
 * old index in the new payload: it reproduces both old rows. The example's comment above
 * `d_en2_corr` was corrected in the same change (it said lint flags `en_m`), adding 91 bytes.
 * It lies below every default-profile diagnostic's span, so those spans are unmoved. Four
 * `accessibility-advisory` diagnostics on level 2 sit below it (`W_SWING_OBSTRUCTED` × 2,
 * `W_DOOR_CLEARANCE` × 2) and their spans shift with the comment; no pinned digest hashes
 * that profile.
 *
 * Outside this table, five `eval/fidelity-plans` rows keep their `W_BATH_VIA_BEDROOM` — each
 * plan's only wet room is behind a bedroom — with a reworded hint
 * (`test/import-module-lets.test.ts`).
 *
 * ## `sheet-notes`: a row ADDED with a new example, nothing re-measured
 *
 * `examples/sheet-notes.arch` arrived with the issued-sheet statements (`notes`, the title
 * block's `number`/`revision`). Its two rows were measured with this file's own digest
 * bodies on the branch that added it, when the example first existed; no other row moved
 * (the law suites and a per-payload sweep of the whole corpus, before against after, agree).
 * The next commit on that branch extended the example with `schedule openings` (tags + the
 * DOOR & WINDOW SCHEDULE), a fourth note and two comments, and re-measured only its
 * whole-surface row: the SUMMARY row (`a26a55ae…`) is byte-identical before and after, so
 * `describe()` and `lint()` did not move and the change is in the drawing alone. A third
 * commit (the review fixes: NOTES wrap to a fixed column, tags avoid neighbouring openings)
 * re-measured that whole-surface row once more — its first note now draws on two lines — and
 * the SUMMARY row held again (`a26a55ae…`). Still no other row moved.
 *
 * ## `remodel`: a row ADDED with a new example, nothing re-measured
 *
 * `examples/remodel.arch` arrived with the wall-status drawing (preview-and-remodel B3b): two
 * `status demolish` partitions drawn dashed and one `status new` wall. Its two rows were
 * measured with this file's own digest bodies on the branch that added it; no other row moved
 * (a per-payload sweep of the whole corpus, a `git archive` of `main` against the branch, moved
 * nothing).
 *
 * ## `turning-stair`: a row ADDED with a new example, nothing re-measured
 *
 * `examples/turning-stair.arch` arrived with the block stair's lint (issue #362, S2). It authors a
 * `height`, so it is read through its height-free derivation, as `two-storey` is. Its two rows were
 * measured with this file's own digest bodies on the branch that added it.
 *
 * ## `courtyard-family`: a row ADDED with a new example, nothing re-measured
 *
 * `examples/courtyard-family.arch` arrived with the vocabulary showcase (product-roadmap card
 * RM8.5): a single-storey family house round a courtyard that draws nineteen families no other
 * example drew. Its two rows were measured with this file's own digest bodies on the branch that
 * added it; no other row moved. Its review then changed its source (a garage deep enough for a car,
 * a gym with no `uses`) before it merged, and both rows were re-measured the same way; the bodies
 * first reproduced the two rows of the old source exactly.
 *
 * ## `knob-flat`: a row ADDED with a new example, nothing re-measured
 *
 * `examples/knob-flat.arch` arrived with the playground's knobs (public-surfaces card P4): a
 * one-bedroom flat sized by three top-level `let`s. Its two rows were measured with this file's own
 * digest bodies on the branch that added it; no other row moved.
 *
 * ## `hillside-villa`: both rows re-measured — `W_PATH_TOO_NARROW` names the door, once
 *
 * Case (3), a diagnostic-text change, in `lint()` only (`test/lint-fix-texts.test.ts`). When
 * doors set a room's bottleneck, the message names every door on its widest door path that is
 * exactly that narrow and the hint gives the `width` that clears the minimum for each; one
 * bottleneck opening is reported once. Field by field, on level 2: the three "Ensuite" walks
 * gain `— the bottleneck is door …` naming `d_en2_corr`, `d_en3_corr` and `d_enm` (the doors
 * off the landing and the Master Suite; each 700 mm, 640 clear), and their hints become
 * "Widen door … to `width 800`" (on `grid 100`); the route "Master Suite" → "Ensuite" (span
 * 13174, 640 mm, through `d_enm`, already named) is withdrawn. "Bedroom 2"/"Bedroom 3" (640 mm
 * behind 900 mm doors: furniture, so no door is named) and both `W_ROOM_NOT_EQUATOR_FACING`
 * are byte-identical. `lint()` 8 → 7 diagnostics. Measured twice: first when the room's own
 * widest connector was the test (`d_en2` and `d_en2_corr` both named), then again when the
 * red team showed doors in series name the wrong door and the test became the widest door path
 * from the entrance (one canonical path, so one door per en-suite), and a third time when every
 * attribution became re-measured before it is quoted (the three named doors held; only their
 * hints changed, "which lets the walk clear the 700 mm minimum"). Each time, hashing the NEW
 * compile + `describe()` with the PREVIOUS `lint()` reproduced the previous rows (and
 * `while-byte-identity-baseline.ts`'s). Swept over 282 corpus plans (every storey; SVG,
 * `describe()`, diagnostics, both `lint()` profiles): no SVG, `describe()` or diagnostics
 * payload moved, and every `lint()` move was a carded text, `arch repair` → `archlang repair`
 * in a door hint, or a withdrawn duplicate `W_PATH_TOO_NARROW`; none other in this table.
 *
 * ## Sixteen whole-surface rows re-measured: thickness call-outs keep off doorways and fixtures
 *
 * Case (1), the compiler changed, in the drawing only. A `dims auto all`/`walls` thickness
 * call-out was taken at the middle of the widest run of its wall clear of crossing WALLS
 * (`thicknessStation`, `src/scene-build.ts`), so the number was written in doorways and over
 * fixtures: 33 call-outs over the shipped examples sat in an opening on their own wall or on a
 * furniture footprint (`test/dim-thickness-callout.test.ts` names each on the old tree). The
 * station is now chosen in tiers: the wall-clear station is KEPT when it is also at least a
 * cap height clear of every opening on the wall line and every footprint reaching the
 * number's band on its side; otherwise the widest run clear of all three; otherwise (none
 * exists) the wall-clear station, so a number never trades poché for a clear doorway. So
 * only a call-out that stood in or against an opening or a fixture moves; "edge on the jamb"
 * below is one whose number touched the jamb, inside the cap-height clearance. Field by
 * field, every changed SVG node is a thickness call-out (its `<text>` and three `<line>`s: the
 * dim line and two ticks) or a room label (name + area `<text>`) that `relocateLabels`
 * re-placed because the call-out it steers around moved. Every storey of every row:
 * `describe()`, both `lint()` profiles and `compile().diagnostics` byte-identical, and the OLD
 * SVG put back into the NEW payload reproduces each old row, in every table that pins it
 * (here, `while-byte-identity-baseline.ts`, `import-module-lets.test.ts`, `outdoor-`,
 * `roof-void-` and `garage-byte-identity.test.ts`). The `SEMANTIC_BASELINE` rows did not move.
 * Swept over 281 corpus plans (every storey; SVG, diagnostics, `describe()`, both `lint()`
 * profiles, the circulation overlay), after a planted one-millimetre station shift was caught
 * on every plan that draws a call-out: 33 plans moved, SVG and overlay only. Each moved
 * call-out, value, along-wall coordinate old → new, and what it cleared:
 *
 *     - `aquarium`: "300" x 10525 → 30000, out of window_3.
 *     - `bungalow`: "100" x 4500 → 6575, out of o_living; label "Living / Dining" x 2100 → 3000.
 *     - `clinic`: "100" x 6750 → 2975, out of o_entry; "200" x 4525 → 7475, out of window_7.
 *     - `courtyard-house`: "150" y 6000 → 4600, out of d_study; "300" x 6250 → 1800, out of
 *       n_living and off sofa_1; "100" y 4775 → 6575, edge on d_bath's jamb; "200" x 7025 →
 *       14200, edge on d_court_l's jamb; label "Living" x 5425 → 6250 (where it sits with no
 *       call-out drawn).
 *     - `gallery-l`: "200" y 10975 → 9250, out of the opening `inner`.
 *     - `garden-loft`: "100" y 1625 → 2575, out of d_bed; "200" x 2125 → 3725, out of window_2.
 *     - `hillside-villa` level 1: "100" x 11850 → 10750, out of d_pantry; "300" x 6000 → 12950,
 *       out of d_front. Level 2: "100" x 2050 → 3200, out of d_bed2; "300" x 2050 → 6900, off
 *       bed_1.
 *     - `laneway-house`: "200" x 2125 → 5375, out of d_front.
 *     - `library`: "200" y 4025 → 11250, out of o_ref_stacks.
 *     - `materials`: "150" x 13980 → 12537.5, off f_rug; "200" y 4000 → 7650, out of win_w;
 *       "230" y 1537.5 → 4825, out of win_o and off f_rug; "300" x 6025 → 3900, out of win_n2.
 *     - `museum-wing`: "200" and "300" x 9000 → 5050, out of o2 and w2.
 *     - `museum-wings`: "200" and "300" x 9000 → 5050, out of west.o2 and west.w2.
 *     - `museum`: "200" x 39000 → 20200, out of opening_3; "300" x 39000 → 20450, out of
 *       window_2.
 *     - `townhouse` level 1: "200" y 2350 → 3650, out of d_living; label "Hall" y 3465 → 2415
 *       (the new "200" stands where it was). Level 2: "100" x 1625 → 2275, off bathtub_3.
 *       Level 3: no move (its SVG is byte-identical; the row moves for levels 1–2).
 *     - `transit-hall`: "200" y 23750 → 19425, out of o_shop2; "300" x 44000 → 62850, out of
 *       opening_7.
 *     - `two-storey` level 1: "100" y 1825 → 2900, out of d_living; "200" x 5075 → 1125, out of
 *       w_living. Level 2: "100" y 1825 → 5775, out of d_bed1; "200" x 5075 → 6825, out of
 *       w_bed1.
 *
 * Outside this table the same change moves, for the same reason and the drawing only:
 * `test/fixtures/axes-grid` and `schedule-sheet`, the `test/recovery-corpus/` copies of
 * `clinic`, `materials` and `two-storey`, `eval/goldens/dims-auto-cottage`, nine
 * `docs/gallery/*.arch` (all but `narrow-plot`) and the `docs/overview.md` fence. Each PNG
 * golden's changed pixels lie in the boxes around the old and new call-out (and moved label)
 * positions.
 *
 * ## `sheet-notes`'s whole-surface row re-measured when the call-out change met it
 *
 * The call-out change above was measured on a tree without `sheet-notes`; the example came
 * with the issued-sheet statements on the other branch. Merged, it is the same case (1) on one
 * more plan, the drawing only: "100" on `w_mid` y 1525 → 2450, out of d_bed; "200" on `shell`
 * x 2525 → 3975, out of d_front. Those two call-outs (a `<text>` and three `<line>`s each) are
 * the only changed SVG nodes; its door and window tags, NOTES and both schedules are
 * byte-identical. Its `describe()`, `lint()` and `compile().diagnostics` did not move, so the
 * `SEMANTIC_BASELINE` row holds (`a26a55ae…`), and the OLD SVG put back into the NEW payload
 * reproduces the old rows here (`cd9df889…`) and in `while-byte-identity-baseline.ts` and
 * `import-module-lets.test.ts` (`365c38ef…`). The new stations are the call-out change's own:
 * the plan with its `notes`, `schedule openings` and title `number`/`revision` removed draws
 * both call-outs at the same coordinates on the call-out branch's tree, which has none of the
 * issued-sheet code. Its PNG golden's changed pixels lie in the boxes around the old and new
 * call-outs.
 *
 * ## EVERY row re-measured, once: `describe()` gains net internal area (owner decision 2)
 *
 * The reason, in one line: **`describe()` gains `net_area_m2` / `totals.net_floor_area_m2`;
 * SVG and lint unchanged except room schedules.** The owner decided (agent-reach decision 2,
 * 2026-10-13) that `describe()` gains an APPENDED field: every room's `net_area_m2` (its
 * shape inset by half of each bounding wall's thickness, `docs/adr/0027-net-internal-area.md`),
 * `totals.net_floor_area_m2`, and on a `schedule rooms` plan each `schedule` row's
 * `net_area_m2`. `area_m2` and every other field are unchanged. Every row in both tables
 * carries `describe()`, so every row moved, and all were re-measured in ONE commit with the
 * tests' own digest bodies; no row was blessed alone.
 *
 * Proved by a HYBRID run of the law files themselves, unedited, with `../src/index.js`
 * aliased to a shim. (A) `describe()` from the pre-change tree (`1eb1bf9`), `compile()` and
 * `lint()` from the new one: every `SEMANTIC_BASELINE` row reproduces its OLD pin, and so does
 * every `BASELINE` row except the twelve plans that set `schedule rooms` (`aquarium`,
 * `bungalow`, `clinic`, `courtyard-house`, `furnished-flat`, `garden-house`,
 * `hillside-villa`, `library`, `materials`, `museum-wings`, `sheet-notes`, `transit-hall`).
 * (B) `compile()` too from the pre-change tree: those twelve reproduce as well, and so does
 * every row of every law file, so `lint()` moved nowhere. (C) The same alias with nothing
 * old fails every row, so the run can fail. On the twelve, `compile().diagnostics` is
 * byte-identical and the SVG moves by the ROOM SCHEDULE's appended NET AREA column only: the
 * frame and the full-width row rules widen by the column, and a column rule, the
 * `NET AREA (m²)` heading, one cell per room and the subtotal and TOTAL cells are added.
 * Every cell the table drew before is byte-identical, and a legend, door & window schedule or
 * notes table to its right shifts right by the column's width. No page size moved.
 *
 * Then the AREA column took the owner's label, `AREA (CENTRELINE, m²)` (decision 2 names the
 * columns "Area (centreline)" and "Net area"), and widened to hold it. The same twelve
 * whole-surface rows were re-measured again, and ONLY them: run against the tables above,
 * the heading change fails exactly the rows of the schedule plans that the net column moved
 * (the identical set, checked), and every `SEMANTIC_BASELINE` row holds, so `describe()` and
 * `lint()` did not move. In the drawing the NO. and NAME cells keep their place; the AREA
 * cells, TOTAL and SUBTOTALs move right by the column's growth, and NET AREA with them.
 *
 * ## Six plans re-measured again: net area became "room less every wall band on it"
 *
 * The first definition inset only an edge with a wall centreline ON it, so a wall standing on
 * a floor any other way was not subtracted: `hexagon-pavilion`'s 1200 mm drum is tangent to
 * all six wedge galleries and its outer half-band (r 3000..3600) lies on each of them. Net
 * area is now the room's area less the area of every wall band inside it, each band as the
 * drawing draws it (`wallBand()`: faces, square caps at a free end, mitres, true arcs),
 * computed in closed form (ADR 0027). Field by field, `describe()` moves only in
 * `net_area_m2` and `totals.net_floor_area_m2`, and only where a band stands on a floor that
 * the inset missed:
 *
 *   - `hexagon-pavilion`: g_ne/g_nw/g_sw/g_se 15.09 → 13.55, g_n/g_s 11.97 → 10.52 (the drum's
 *     half-band, ~1.5 m² each); total 102.4 → 93.34. The rotunda holds at 18.1.
 *   - `tiny-house`: r_main 13.39 → 13.13, total 17.42 → 17.16 (the wardrobe partitions
 *     `w_ward`/`w_ward_e` stand inside the room).
 *   - `aquarium`: concourse 467.45 → 467.17, cafe 163.7 → 162.56, total 1975.04 → 1973.62 (the
 *     curved shell's band crosses the facets the two polygons were snapped to).
 *   - `hillside-villa` (ground storey): r_living 26.58 → 26.54 (the bay's band at its chord
 *     ends), r_dining 17.45 → 17.44 (a thicker wall's square cap past a thinner one on the
 *     same edge); total 177.03 → 176.98.
 *   - `materials`: r_shop 91.18 → 91.17 and `townhouse` (all three storeys): r_kitchen,
 *     r_bed2, r_master 17.15 → 17.14 — a wall's square cap where it ends on the room's edge.
 *
 * Proved by the same hybrid: with `describe()` from `7d9cda8` and `compile()`/`lint()` new,
 * every row reproduces its pin except the SUMMARY rows of those six plans and the
 * whole-surface rows of the three that set `schedule rooms` (`aquarium`, `hillside-villa`,
 * `materials`), whose drawn NET AREA cells change to the numbers above and nothing else;
 * with `compile()` also from `7d9cda8` every row reproduces, so `lint()` did not move.
 * `compile().diagnostics` is byte-identical on all of them.
 *
 * ## Three example rows re-measured when net area met them: classroom-block, corner-cafe, practice-office
 *
 * The three examples were first measured on a tree without net area. On it, each moves as
 * every row above did, and in nothing else: `describe()` gains `net_area_m2` and
 * `net_floor_area_m2` (the SEMANTIC rows), and all three set `schedule rooms`, so the drawn
 * ROOM SCHEDULE takes the `AREA (CENTRELINE, m²)` label and a NET AREA column whose cells are
 * those figures, with the zone subtotals and the total. Every table drawn right of the
 * schedule moves right by the new column's width, every line of it otherwise unchanged; no
 * other SVG node moves. `lint()` and `compile().diagnostics` are byte-identical. With the old
 * tree's `describe()` the SEMANTIC rows reproduce, and with its SVG too the whole-surface
 * rows and those in `while-byte-identity-baseline.ts` and `import-module-lets.test.ts`
 * reproduce. Their `finish` digests did not move.
 *
 * ## `hillside-villa`: both rows re-measured — `W_PATH_TOO_NARROW` names a door by its rooms
 *
 * Case (3), a diagnostic-text change, in `lint()` only (`test/lint-fix-texts.test.ts`, "the four
 * reworded hints' messages"). A consumer may show `message` to a person who never sees the
 * source, so the message names a bottleneck door by the rooms it joins, the room fewer door hops
 * from where the walk starts first, and its id stays in the hint ("Widen door … to `width …`",
 * unchanged). Field by field, `message` only, no other key of any diagnostic: on level 2 (walked
 * from its stair) the three "Ensuite" walks' `door "d_en2_corr"` and `door "d_en3_corr"` →
 * `the door between "Landing" and "Ensuite"`, and `door "d_enm"` → `the door between "Master
 * Suite" and "Ensuite"`. The first two now read alike, because the plan labels both rooms
 * "Ensuite"; their hints still name each door. Under `accessibility-advisory` (no pinned digest)
 * level 1's "Powder", "Pantry" and "Terrace" walks likewise name `the door between "Service
 * Hall" and "Powder"`, `… "Service Hall" and "Pantry"` and `… "Dining" and "Terrace"`. Hashing
 * the NEW compile + `describe()` with the PREVIOUS `lint()` reproduces both previous rows, and
 * the rows in `while-byte-identity-baseline.ts` and `import-module-lets.test.ts`. No diagnostic
 * was added or withdrawn, and no other row in this table moved.
 *
 * ## `hillside-villa`: both rows re-measured — `between` is read off the host wall's faces
 *
 * Case (1), a compiler change, in `describe()` only (backlog C.4, plan-soundness PS0.1;
 * `test/between-face-probes.test.ts`). A connector on a wall now joins the space probed one wall
 * thickness either side of that wall's centreline, not the rooms whose edges its centre point touches,
 * and one whose clear span covers more than one room on a face carries an additive
 * `straddles` list. Field by field, `describe()` gains that one key and nothing else moves:
 * `o_entry_dining` (2400 mm on `w_l1_band_w`, x 4300..6700) spans the end of `w_liv_din`
 * (x 4800), so `openings[2]` and `access.edges[15]`, and their copies under `levels[0]`, gain
 * `straddles: ["r_living", "r_dining"]`. Its `between` stays `["r_entry", "r_dining"]`.
 * Hashing the NEW `compile()` with the PREVIOUS `describe()` reproduces both previous rows
 * (with the new `lint()` as well as the old: `lint()` did not move), and the rows in
 * `while-byte-identity-baseline.ts` and `import-module-lets.test.ts`. Every storey's SVG and
 * `compile().diagnostics` are byte-identical, and so are its Plan JSON (`compile -f json`) and its
 * `lint()` under `accessibility-advisory`. No other row in this table moved.
 *
 * ## `relational`, `themed`, `two-bed`: both rows re-measured — the label classifier emits living
 *
 * 2026-10-18, plan-soundness card PS0.7. Case (1), the compiler changed, in `describe()` only.
 * `classifyLabelUses` (`src/vocabulary.ts`) used to leave `living`/`dining` out, so a room
 * labelled "Living" with no authored `uses` read as `uses: []`; it now emits them, appended
 * after every older kind. Field by field, two keys of one room per plan and nothing else:
 * `relational`'s `living` "Living" and `themed`'s `a` "Living" go `uses` `[]` → `["living"]` and
 * `room_type` `Room` → `LivingRoom`; `two-bed`'s `r_kitchen` "Kitchen / Living" goes `uses`
 * `["kitchen"]` → `["kitchen", "living"]` and `room_type` `Kitchen` → `LivingRoom` (the type an
 * authored `uses kitchen living` already got). Every storey's SVG, `lint()` (default and
 * `accessibility-advisory`), `compile().diagnostics` and the circulation overlay are
 * byte-identical, swept over the whole corpus before (a `git archive` of `8d1e13e`) and after.
 * Hashing the NEW SVG + `lint()` (+ `compile().diagnostics`) with the PREVIOUS `describe()`
 * reproduces both previous rows of all three plans here, and their rows in
 * `while-byte-identity-baseline.ts`, `import-module-lets.test.ts` (with
 * `test/recovery-corpus/themed.arch`) and `garage-byte-identity.test.ts`. No other row moved.
 *
 * ## `two-bed` (both rows) and `garden-house` (both rows): the circulation-and-privacy rules
 *
 * 2026-10-18, plan-soundness cards PS2.5–PS2.7: three advisory rules appended to `LINT_RULES`
 * (`W_ROOM_VIA_PRIVATE`, `W_WET_ROOM_DOOR`, `W_ENTRANCE_INTO_PRIVATE`, `src/lint/rules/privacy.ts`).
 *
 *   - `two-bed` — case (1), `lint()` only. It gains three `W_ROOM_VIA_PRIVATE`, the defect the
 *     plan-soundness audit found (X1): "Master Bedroom" is reached only through "Bathroom"
 *     (depth 3), "Kitchen / Living" through "Bathroom" then "Master Bedroom" (depth 4), and
 *     "Bedroom 2" through both (depth 5). The example is left as it is: the hall shares no edge
 *     with the kitchen/living room, so no door re-hosting fixes it, and card PS3.6 rewrites it.
 *     Hashing the NEW SVG, `describe()` and `compile().diagnostics` with `lint()` minus the three
 *     new codes reproduces both previous rows here and the rows in
 *     `while-byte-identity-baseline.ts`, `import-module-lets.test.ts` and
 *     `garage-byte-identity.test.ts`.
 *   - `garden-house` — case (2)'s sibling, the example SOURCE changed. The new
 *     `W_WET_ROOM_DOOR` found the WC-bearing utility room used as the hall-to-garage passage
 *     (audit X12), and the door its own comment calls "Kitchen to garage" in fact opened into
 *     the utility room. `d_gar` moves along `w_gar` from 1800 to 4750 and swings into
 *     `r_kitchen` (+3 bytes). Field by field: the drawing moves only at that door (the wall cut,
 *     leaf and swing) and the "Kitchen/Dining" label, which steps 720 mm west off the new swing;
 *     `describe()` moves `d_gar`'s `between` `r_util` → `r_kitchen`, the access edge and
 *     `input_graph` with it, and `r_util`'s bottleneck 840 → 740 (its one way in is now its 800 mm
 *     pocket door); `lint()` keeps its one `W_ROOM_NOT_EQUATOR_FACING`, its span shifted by
 *     exactly 3. The PRE-edit source under the NEW compiler, with the three new codes filtered
 *     out of `lint()`, reproduces both previous rows here, the rows in
 *     `while-byte-identity-baseline.ts` and `import-module-lets.test.ts`, and the
 *     `finish-furnish.test.ts` digest. No other row in this table moved.
 *
 * `two-bed`'s two rows were re-measured once more in the same branch, after its adversarial
 * review: case (3), the TEXT of the new warnings. The hints now measure the longest single
 * straight run of a shared edge (never two runs added together), say "a straight N mm" and
 * leave 100 mm of wall at each jamb, and a dining room's accept-if names the room. Every
 * storey's SVG and `describe()` are byte-identical to the first commit's, and hashing with the
 * first commit's `lint()` reproduces its rows. The same holds for the rows in
 * `while-byte-identity-baseline.ts`, `import-module-lets.test.ts` (with the three eval goldens
 * whose warnings carry these hints) and `garage-byte-identity.test.ts`.
 *
 * ## Six examples fixed for the opening rules (PS2.1–PS2.3): their rows re-measured
 *
 * 2026-10-18, plan-soundness cards PS2.1–PS2.3 (`W_OPENING_AT_JUNCTION`, `W_OPENING_OVERLAP`,
 * `W_CONNECTOR_AMBIGUOUS`). The rules changed `lint()` only: swept over every
 * `examples/**` and `test/**` plan before (a `git archive` of `da9b47b`) and after, no SVG,
 * `describe()` or `compile().diagnostics` moved. They fired on six examples, each a real defect
 * the plan-soundness audit had recorded (`archlang-lab/plans/plan-soundness/audits/showcase-and-examples.md`
 * X3, X10, X19, X26), and each example was fixed with an edit of the same byte length, so no
 * span moved and every example now lints EXACTLY as before. Case (2)'s sibling, then: the example
 * source changed, its drawing and `describe()` moved with it, and `lint()` did not. Hashing the
 * NEW `lint()` with the PREVIOUS SVG (every storey), `describe()` and `compile().diagnostics`
 * reproduces every previous row below, in `while-byte-identity-baseline.ts`,
 * `import-module-lets.test.ts` and `garage-byte-identity.test.ts`. Field by field, `describe()`:
 *
 *   - `courtyard-house` (X19): `o_gal_w`/`o_gal_e` 1200 → 1100 mm wide (50 mm nibs → 100-150),
 *     `d_court_l` 6000 → 6100 along `w_band_n` (0 → 100 mm nib), `w_entry_l` y 2950 → 2850
 *     (50 → 150 mm). `openings[2,3].width` and `access.edges[12,13]` widths 1200 → 1100.
 *   - `furnished-flat`: the bedroom-2 south window 4400 → 4450 (a 50 mm nib → 100). SVG only.
 *   - `hillside-villa` (X3): `o_entry_dining` 5500 → 6200 along `w_l1_band_w` (it straddled
 *     `w_liv_din`; now x 5000–7400), `o_entry_svc` 1800 → 1600 wide (50/0 mm nibs → 150/100),
 *     the study ribbon starts at 700 not 500 (a 0 mm nib → 200). `openings[1].width` 1800 → 1600,
 *     `openings[2]`/`access.edges[15]` lose `straddles`, three circulation rooms' bottleneck
 *     1100 → 1140, one walk 17200 → 16700 (detour 1.62 → 1.57), per storey as well.
 *   - `library` (X26): `o_hall_lobby` 3000 → 2600 wide, which ran 100 mm into both lobby
 *     partitions. `openings[7].width` and `access.edges[15]` widths 3000 → 2600.
 *   - `terrace-row`: in `unit()`, `win_liv` (650,d) width 800 (was (600,d) width 900, a 25 mm nib)
 *     and `win_bed` at BEDW − 600 (was − 450, flush on the partition face). `windows[0,5,9,13]`
 *     width 900 → 800. In the review round `win_bath` moved to w − 700 (was w − 500), so its
 *     `schedule openings` tag finds a clear place (`opening-tags-corpus.test.ts` loses its W04
 *     and W13 rows): the drawing moved, `describe()` and `lint()` did not, and the previous
 *     `describe()` and `lint()` with the new SVG reproduce `bc5c55f`'s row.
 *   - `two-storey` (X10, level 2): `d_bed2` filled the gap between two tees with 0 mm nibs;
 *     `bath_w` moves 4600 → 4900 and the door 4100 → 4250 (150 mm nibs). Landing 10.12 → 10.78
 *     m², Bath 5.28 → 4.62 m² (net 4.61 → 4), the caption with them, three walks +200 mm, net
 *     floor 51.58 → 51.59 m². Its rows are read against the height-free derivation as before.
 *
 * Outside this table, `import-module-lets.test.ts` also re-measures rows whose SOURCE did not
 * change and whose `lint()` gained the new codes (the recovery-corpus copies of `terrace-row`
 * and `two-storey`, four eval goldens, one fidelity plan): there the new SVG, `describe()` and
 * `compile().diagnostics` with the PREVIOUS `lint()` reproduce each previous row.
 *
 * Rows moved by BOTH plan-soundness branches (PS2.1–PS2.3 and PS2.5–PS2.7), re-measured on the
 * merged tree: `two-bed`, `test/fixtures/axes-grid`, `test/fixtures/chain30` and
 * `eval/goldens/strip-attach-clean`. For each, the merged `lint()` minus the three opening codes
 * with `origin/main`'s SVG, `describe()` and `compile().diagnostics` reproduces `origin/main`'s
 * row, and minus the three circulation codes with the opening branch's reproduces that branch's
 * row; the merged drawing and `describe()` equal the branch whose source moved (both, where
 * neither did). `two-storey`'s row is the opening branch's: the circulation rules raise nothing
 * on its fixed source, by the same two proofs.
 * ## Seven examples: both rows re-measured — the room-contents rules, and the defects they found
 *
 * 2026-10-18, plan-soundness PS2.8 + PS2.9. Two steps, each measured on its own.
 *
 * (1) The compiler: `W_HABITABLE_NO_WINDOW` and `W_ROOM_MISSING_DEFINING` are appended to
 * `LINT_RULES`, and `W_ROOM_NO_FIXTURE`'s hint now quotes the room's defining pieces (one
 * fixture alone would leave the room raising the new code). Swept per payload before (a `git
 * archive` of `da9b47b`, again after merging PS2.5–PS2.7 against `a7a1ac3`, and after merging PS2.1–PS2.3
 * against `cefe7e9`, where `hillside-villa`, `terrace-row` and `two-storey` carry both branches'
 * edits and each one's `main` source still reproduces `main`'s rows) and after, over
 * `examples/` (incl. `lib`), `test/**`, `eval/**` and every `arch` fence in `docs/`, README and
 * spec (205 files + 184–189 fences): every storey's SVG,
 * `describe()` and `compile().diagnostics` byte-identical everywhere; `lint()` moved on 81, and
 * on each the new list with the two new codes removed equals the old list element by element
 * except `W_ROOM_NO_FIXTURE`'s `hints`. Hashing the new SVG + `describe()` (+ diagnostics) with
 * the PREVIOUS `lint()` reproduces both previous rows of all seven examples below, and every
 * moved row in `while-byte-identity-baseline.ts` and `import-module-lets.test.ts`.
 *
 * (2) The examples, whose new warnings were real defects, fixed minimally (SOURCE edits):
 *   - `accessible`: the 14 m² "Living" had no window → `window at (0,2000) width 1200` on its
 *     west wall. SVG gains the window and the wall's cut; `describe()` gains `windows[1]`.
 *   - `relational`: the 20 m² label-only "Living" had no window → `window at (3300,0) width
 *     1800` on its north wall, appended after the existing windows so the generated ids keep
 *     their numbers (header sentence updated). SVG: window + cut; `describe()`: window.
 *   - `hillside-villa`: the 28.8 m² "Living"'s arc bay was solid → `window on shell at 34950
 *     width 1500` glazes the bay, plus `dim (0,10800)->(3000,10800) offset 300` (an opening on a
 *     curve is on no `dims auto` chain, `W_OPENING_NOT_DIMENSIONED`); the header's door sentence is
 *     reworded more tightly (every claim kept) and "one manual dim" reads "two manual dims", so the
 *     playground's chat link still fits (7918 of 7920). `compile().diagnostics` keeps its one
 *     `W_DRAWING_OVERFLOW`, and `describe()` one source span, shifted by the bytes the header
 *     edit moved. The rule reads a window on an arc edge as attribution unknown (PS0.12) and skips the room. SVG: the bay wall's cut, the window
 *     glyph and the dim; `describe()`: the window (`room: null`). Its `lint()` is the previous
 *     seven codes, field by field, spans shifted by the bytes added above them.
 *   - `practice-office`: the "Break Room" (`uses kitchen dining`) had a sink and no hob →
 *     `furniture stove against wall w_s2 offset 4300 in r_break`.
 *   - `two-storey`: the kitchen held only a sink, the bath a WC and basin → a `stove` against
 *     `kitchen_w` and a `shower in bath anchor bottom flush` (the bath label re-places beside it).
 *   - `corner-cafe`: the "Servery" (`uses kitchen`, a bar counter, no sink or hob, internal) is
 *     not a kitchen and no use describes a bar servery → `uses kitchen` dropped (comment says
 *     why). SVG byte-identical; `describe()` `uses` `["kitchen"]` → `[]`, `room_type` `Kitchen`
 *     → `Room`.
 *   - `terrace-row`: the front room said `uses living dining kitchen` with no table; its header
 *     calls it living + kitchen → `dining` dropped. SVG byte-identical; `describe()` `uses`.
 * After (2) every one of the seven lints exactly as before (1), field by field, spans aside;
 * each row below is the new measurement with this file's digest bodies (`two-storey` over its
 * height-free derivation).
 *
 * ## Three examples: both rows re-measured — the space-enclosure rules, and the defects they found
 *
 * 2026-10-19, plan-soundness PS2.4. Two steps, each measured on its own against `cc165f4`.
 *
 * (1) The compiler: `W_BOUNDARY_NO_WALL`, `W_FLOOR_UNASSIGNED` and `W_ROOM_OUTSIDE_SHELL` are
 * appended to `LINT_RULES`. Swept over every tracked `.arch` file (228) with `cc165f4`'s `dist/`
 * and this tree's: every storey's SVG, `describe()` and `compile().diagnostics` byte-identical
 * on the PREVIOUS sources, and `lint()` moved only by the new codes appended (the old list is
 * intact, element by element). Hashing the new SVG + `describe()` (+ diagnostics) with the
 * PREVIOUS `lint()` reproduces both previous rows of the three examples below, and every moved
 * row of `while-byte-identity-baseline.ts`, `import-module-lets.test.ts`,
 * `outdoor-byte-identity.test.ts` and `roof-void-byte-identity.test.ts`.
 *
 * (2) The examples, fixed where the new warnings were real defects:
 *   - `aquarium`: `W_FLOOR_UNASSIGNED` ×3. The walls closed the north band (y 0–6000) of both
 *     galleries, but "Reef Gallery" and "Kelp Forest" started at y 6000, leaving 121.39 m² each
 *     in no room (lit by the north windows), and the bay round the drum was open to the
 *     concourse (no wall on y 22000 between x 21000 and 39000), leaving its four spandrels
 *     (77.55 m²) as floor in no room. Fix: both galleries start at y 0 (21000×22000, a
 *     same-length edit), and the concourse polygon takes the bay round the drum, its edge there
 *     a run of 7.5° vertices snapped OUTWARD to the grid (the cafe's method, mirrored), so it
 *     never enters the round room (`compile()` raises no `W_ROOM_OVERLAP`). Reef and Kelp
 *     336 → 462 m², Concourse 480 → 564.56 m². No wall moved: a wall meeting the drum would put
 *     a line past its outer face (`joinery-pipeline.test.ts`). The concourse's name is pinned
 *     (`label … at (30000,25900)`) where it stood, since the new shape's pole sits by the drum's
 *     south door. SVG: the labels, the areas, the schedule; `describe()`: the three rooms and
 *     the totals.
 *   - `courtyard-house`: `W_FLOOR_UNASSIGNED`, the walled courtyard (19.14 m²) in no room or
 *     surface. Fix: `outdoor patio at (5000,3500) size 6000x3500`, with a comment, after every
 *     statement any diagnostic points at. SVG: the patio's tint and hatch; `describe()`:
 *     `outdoor[]` and `totals.outdoor_area_m2`.
 *   - `relational`: `W_BOUNDARY_NO_WALL` ×3, the language limit its header already documents
 *     (relational rooms cannot carry walls). Not fixed; the header now counts seven deliberate
 *     warnings (+90 code units above every diagnostic). SVG and `describe()` byte-identical
 *     with the previous source; `cc165f4`'s `lint()` on the new source is its `lint()` on the
 *     previous one with every span +90, and the new `lint()` is that list plus the three.
 *
 * Review round 1 (same day) moved `lint()` again, and only `lint()`: the boundary rule's
 * wording (a partial gap reads "the boundary … is open for N mm"), its run merging, wall-body
 * test and counter test, and the face rule's accept-if hint. `relational`'s rows and the moved
 * fixture rows elsewhere (`diff-a`, `zones-levels`, `zones-wings`) were re-measured with the same
 * proofs against `cc165f4`; `aquarium` and `courtyard-house` lint clean and did not move.
 * After (2) `aquarium` and `courtyard-house` lint exactly as before (1) (both clean); each row
 * below is the new measurement with this file's digest bodies.
 * ## `hillside-villa`: both rows re-measured — a window on an arc edge is attributed from the shape
 *
 * Case (1), a compiler change, in `describe()` only (plan-soundness PS0.12;
 * `test/arc-window-attribution.test.ts`). A window on an arc wall edge that no room's edge
 * touches is attributed from the shape: one wall thickness off each face, else along the concave
 * normal through the arc's chord into the room drawn to it. Field by field, `describe()` moves in
 * one value: the living-room bay window `windows[9].room` (and its copy under `levels[0]`) `null`
 * → `"r_living"`; its `facing` stays `S`. `lint()` is byte-identical (the Living room was skipped
 * by `W_HABITABLE_NO_WINDOW`'s arc-window rule before and is lit now), and so are every storey's
 * SVG and `compile().diagnostics`. Hashing the NEW `compile()` and `lint()` with the PREVIOUS
 * `describe()` reproduces both previous rows (5426cb1d…, 69f38c6e…) and the rows in
 * `while-byte-identity-baseline.ts` and `import-module-lets.test.ts` (a3e70591…). No other row in
 * this table moved.
 *
 * ## Fifteen examples: both rows re-measured — `describe().access` names the main entrance
 *
 * Case (1), a compiler change, in `describe()` only (plan-soundness PS0.10;
 * `test/main-entrance.test.ts`, `src/analyze/entrance.ts`). On a storey with more than one
 * entrance, `access` gains an appended `mainEntrance` `{ door, basis, candidates }`, and, when it
 * names a door, every `access.rooms[]` entry an appended `depthFromMainEntrance`; nothing else in
 * `describe()` moves (`depthFromEntrance`, `circulation` and every other key byte-identical). The
 * fact per example (and its `levels[]` copy where the plan has storeys), as the review round left
 * it (width never decides; each step singles out one door or the fact refuses):
 *   - named, `entry-room` (the door into an entry, hall or circulation room, every other door
 *     opening into a service room): `museum` (`door_1`);
 *   - named, `street` (the one hinged door on the `site` street side): `bungalow`, `garden-house`
 *     (level 1), `hillside-villa` (level 1), `laneway-house`, each `d_front`;
 *   - refused, `tie`: `classroom-block`, `practice-office`, `corner-cafe`, `library`, `materials`,
 *     `museum-wings`, `parametric`, `terrace-row`, `townhouse` (level 1), `transit-hall`.
 * Measured three times: first with a width-based choice, then in PS0.10 review round 1 (thirteen
 * rows moved; `laneway-house` and `parametric` kept the first), then in review round 2 (a door
 * into a bedroom, bath or WC is no candidate, and a hall's door is named only when every other
 * door opens into a service room: `bungalow`, `garden-house`, `hillside-villa`, `library`,
 * `terrace-row`, `townhouse`, `transit-hall` moved). Every time `describe()` alone moved: hashing
 * the new `compile()` and `lint()` with the previous measurement's `describe()` reproduces each
 * previous row.
 * `lint()` is byte-identical on all fifteen under the default ruleset: the walk now judged from the
 * main entrance moves no warning here. Every storey's SVG and `compile().diagnostics` are
 * byte-identical. Proof: with `describe()`'s main-entrance step put back (the new `compile()` and
 * `lint()` with the previous `describe()`), every digest suite passes against the previous rows,
 * and the digest script reproduces each previous row before taking the new one. The same rows
 * moved in `while-byte-identity-baseline.ts`, `import-module-lets.test.ts`,
 * `garage-byte-identity.test.ts`, `outdoor-byte-identity.test.ts` and
 * `roof-void-byte-identity.test.ts`. No other row in this table moved.
 *
 * ## `furnished-flat`: both rows re-measured — the label classifier's fallback vocabulary
 *
 * 2026-10-20, plan-soundness PS2.19. Case (1), a compiler change, in `describe()` only.
 * `classifyLabelUses` (`src/vocabulary.ts`) reads `FALLBACK_USE_VOCABULARY` (storage, office,
 * utility, a nursery, a water closet) for a label its table leaves empty. Field by field, one
 * room: `r_util` "Utility" (no authored `uses`) goes `uses` `[]` → `["utility"]` and `room_type`
 * `Room` → `Storage` (the type an authored `uses utility` already gets). Every storey's SVG,
 * `lint()` (default and `accessibility-advisory`), `compile().diagnostics` and the circulation
 * overlay are byte-identical, swept per payload over `examples/`, `test/`, `eval/`, `docs/` and
 * every `arch` fence (478 rows) before (a `git archive` of `fcb3074`) and after. Hashing the NEW
 * SVG + `lint()` (+ `compile().diagnostics`) with the PREVIOUS `describe()` reproduces both
 * previous rows (0d00a6d6…, dab3b998…) and the rows in `while-byte-identity-baseline.ts`,
 * `import-module-lets.test.ts` (4eb26e5f…; there also `eval/goldens/office.arch`, d41de65c…,
 * whose label-only "Open Office" reads `office`) and `garage-byte-identity.test.ts`. No other
 * row in this table moved.
 *
 * ## Eleven examples: both rows re-measured — a worktop in every example kitchen
 *
 * 2026-10-20, plan-soundness PS2.17. Two steps, each measured on its own against `ef7dc46`.
 *
 * (1) The compiler: `FURNISH_TABLE`'s kitchen row requires a `counter` (or `worktop`), so
 * `W_ROOM_MISSING_DEFINING` reports a furnished kitchen without one (and `W_ROOM_NO_FIXTURE`'s
 * hint quotes it). Swept per payload over 478 rows: every storey's SVG, `describe()` and
 * `compile().diagnostics` byte-identical; `lint()` moved only by the new findings appended and
 * by existing kitchen findings that now also name the worktop. Hashing the NEW compiler's
 * payload of each example's PREVIOUS source, with the "no counter or worktop" findings removed
 * from `lint()`, reproduces both previous rows of all eleven examples below, and every moved
 * row of `while-byte-identity-baseline.ts`, `import-module-lets.test.ts`,
 * `garage-byte-identity.test.ts`, `outdoor-byte-identity.test.ts` and
 * `roof-void-byte-identity.test.ts` (`two-storey` over its height-free derivation).
 *
 * (2) The examples, whose new warning was a real defect (a sink, a hob and a fridge with
 * nowhere to prepare food), each gained one `counter` statement: `bungalow`, `corner-cafe`,
 * `garden-house`, `garden-loft`, `laneway-house` and `two-bed` at the end of their run;
 * `townhouse` at the other end; `two-storey` beyond the stove; `terrace-row` anchored to the
 * top of the front room; `tiny-house` round the corner on the west wall as a 400 mm module (a
 * 600 mm one covered the gable window's schedule tag); `relational` beside its sink, with one
 * kitchen chair moved 600 mm west (6800 → 6200) so the worktop has its 550 mm in front. After
 * (2) every one of the eleven lints exactly as before (1) under the default ruleset and
 * `accessibility-advisory`, field by field, spans aside, and its `compile().diagnostics` are
 * unchanged but for `garden-house`'s `W_DRAWING_OVERFLOW`, whose legend gains a `counter` row:
 * drawing area 18290 → 17950 mm, over by 3710 → 4050 mm. SVG: the counter glyph (and that
 * legend row); `describe()`: one `furniture[]` entry, the auto-ids after it, and the `freedom`
 * counts, plus `bungalow`'s first circulation route, whose clear bottleneck the worktop takes
 * from 2400 to 2300 mm (no threshold crossed; `lint()` unchanged), and `garden-house`'s copy
 * of the overflow message. Each row below is the new measurement with this file's digest bodies.
 *
 * ## `relational` and `two-bed` (both rows each): the examples were rewritten (PS3.6)
 *
 * Not a compiler change: both SOURCES were rewritten in ADR 0028's room-graph form. `two-bed`
 * was re-laid round a central corridor (new rooms, `walls from rooms … { open between }`, doors
 * `between`, windows `on <room>.<edge>`, its furniture re-placed), and `relational` gained a hall
 * room, derived walls and openings, and re-placed fixtures. Every surface moves because the
 * plan is a different plan. Proof that the code is innocent: with both previous sources
 * (`1235529c`) put back, every digest suite on this branch (this file's two tables through
 * `finish`, `height-byte-identity`, `iso-byte-identity`; `garage-byte-identity`,
 * `while-byte-identity`, `import-module-lets`, `finish-furnish`, `walls-from-rooms-digests`)
 * is green, 1027 of 1027; no other row of any table moved with the new sources. Each new row
 * is the measurement with this file's digest bodies.
 *
 * ## Eight examples (both rows each): 17 chairs turned to their table (PS3.7, ADR 0029 §6)
 *
 * A new undeclared rule, `W_SEAT_FACING_AWAY` (plan-soundness PS2.11), found 17 chairs drawn
 * with their back to the table or desk they sit at: `corner-cafe` 9, `hillside-villa` 2, and one
 * each on `aquarium`, `furnished-flat`, `gallery-l`, `materials`, `museum` and `themed`. They
 * were real defects, so each example was FIXED by one clause (`rotate`, or `facing f_desk` on
 * `materials`; the `furnished-flat` and `museum` chairs also moved into line with their desk),
 * never blessed. Every surface of those plans moves with the edit: the SVG draws the turned
 * chair glyph, `describe()` gains the chair's `rotate` (and `facing` on `materials`), and
 * `lint()` loses the warning. Nothing else moved: with the rule off, the new language forms
 * left every row of every table green (PS3.7's first commit), the other `lint()` rows of these
 * plans are message for message the same, and `describe()` moves elsewhere only on
 * `furnished-flat`, whose walk into Bedroom 2 grows 100 mm (5200 to 5300) round the moved
 * chair. Each new row is the measurement with this file's digest bodies.
 *
 * ## `aquarium` and `gallery-l` (`BASELINE` rows only): two lying dimensions fixed (PS2.10)
 *
 * A new rule, `W_DIM_TEXT_MISMATCH` (plan-soundness PS2.10), found three hand dimensions whose
 * text contradicts their own line, all drawn "jamb to jamb" on an opening no facade chain can
 * tick. `gallery-l`'s entrance dim ran (8400,12000)→(9600,11000), 1562.05 mm, lettered "1500":
 * its endpoints were ±(600,−500) off the door's centre instead of the ±(576.17,−480.14) a
 * 1500 mm door on the 6:5 facade has, so the GEOMETRY was wrong; the endpoints now sit on the
 * jambs (1500.01 mm). `aquarium`'s two window dims (1992.49 and 1979.9 mm, lettered "2000") had
 * grid-rounded endpoints off the jambs, and even on the jambs a straight dim measures the chord
 * (1997.68 mm as drawn, endpoints rounded to 0.01), not the 2000 mm along the arc the text
 * meant: both were wrong, so the endpoints now sit on the jambs and the text reads "2.0m"
 * (1950–2050 mm, which holds the chord and the arc length). The PR's first draft wrote
 * "2000 arc", which is too wide for the line and was placed off it, past a station; red team
 * round 1 caught it, and only the `aquarium` rows were re-measured again for "2.0m", whose
 * labels sit on their lines at (59775.08,31583.72) and (56703.32,36703.32), within 65 mm of
 * main's. Each example was FIXED, never blessed.
 * Only the SVG moved (the two dims' lines, ticks and text): with the OLD sources' `compile()`
 * and the NEW sources' `describe()`/`lint()` (rule on), both payloads reproduce their old rows
 * here and in `while-byte-identity-baseline.ts`, and the `SEMANTIC_BASELINE` rows hold. No
 * other plan in any digest corpus moved. Each new row is the measurement with this file's
 * digest bodies.
 *
 * ## Seven examples fixed, and `townhouse` redrawn: annotation collisions (PS2.12)
 *
 * Two new drafting rules, `W_ANNOTATION_OVERLAP` and `W_TITLE_OVERFLOW`, read the drawn sheet
 * (`src/lint/rules/annotations.ts`). They found real overprints on seven examples, each FIXED by
 * one clause, never blessed: `aquarium` (the "Ocean Rotunda" name was pinned on the `R8000`
 * leader's lettering; pinned below the centre line instead), `hillside-villa` (the "Master Suite"
 * label was pinned on the double bed; moved to clear floor), `library` (the "Reference Stacks" name
 * lay on a shelf; pinned below the shelves), `tiny-house` (the area figure lay on the bench; label
 * pinned on clear floor, the example's one deliberate `W_PATH_TOO_NARROW` kept), `two-bed`
 * (Bedroom 2 had no clear floor for its label; the bed moved from the window wall to the top-right
 * corner, `anchor top-right flush`), and `museum-wings` and `transit-hall` (project titles of 31
 * and 35 characters, wider than the 25 the row holds; shortened). Each moves its SVG, and
 * `describe()` too where the edit is a fact it reports (the bed's position, a pinned label);
 * `lint()` loses the new warning and is otherwise unchanged. The renderer change: the `dims auto`
 * thickness figure now keeps off a stair as it did off furniture, so `townhouse`'s "300" moves off
 * the stair on all three storeys (SVG only). Proof that nothing else moved: with the seven
 * previous sources put back, every digest suite (this file's tables through `finish`,
 * `height-byte-identity`, `iso-byte-identity`, `garage-byte-identity`, `import-module-lets`,
 * `while-byte-identity`, `outdoor`/`roof-void-byte-identity`, `finish-furnish`) fails only on
 * those seven plans (each now carrying the warning), `townhouse` (the figure) and
 * `eval/goldens/l-shaped-flat` (a new `W_ANNOTATION_OVERLAP`: its "Bathroom" name on the basin; a
 * holdout golden, not edited). Each new row is the measurement with that suite's digest body.
 * Rebased onto PS2.10 (PR #243), which also edited `aquarium` (its two window dims): `aquarium`'s
 * rows in every table are the measurement of the source carrying both edits, and its SUMMARY
 * rows (describe + lint) did not move, since neither edit changes a fact `describe()` reports and
 * both leave its `lint()` as PS2.10 left it. No other row moved on the rebase.
 *
 * ## Twelve examples fixed: WC side clearance and tall units over windows (PS2.11a, PS2.11b)
 *
 * Two validity rules, `W_WC_SIDE_CLEARANCE` and `W_FURNITURE_OVER_WINDOW`
 * (`src/lint/rules/clearances.ts`), read only furniture footprints, wall bodies and window spans.
 * Measured first with every source as it was (a sweep of SVG, `compile().diagnostics`,
 * `describe()`, Plan JSON and `lint()` under the default and five profiles over every `.arch` in
 * the repository and every `arch` fence in `docs/`, README and spec): no SVG, diagnostic,
 * `describe()` or Plan JSON moved anywhere, and every moved `lint()` only APPENDED diagnostics of
 * the two new codes. Twelve examples really had the defect and were FIXED, never blessed: the WC
 * pushed into a corner, its centreline 200–250 mm from the side wall or the shower (`courtyard-house`,
 * `garden-house`, `hillside-villa` (the powder room and the `ensuite` component), `laneway-house`,
 * `materials`, `terrace-row`, `tiny-house`, `townhouse` (three storeys), `two-bed`, `two-storey`),
 * re-placed `against <room>.<edge> offset …` or on a free wall so it keeps at least 400 mm (450 where
 * the room allows); and a tall unit across a window (`courtyard-house` and `hillside-villa` fridges,
 * `furnished-flat` bookshelf, `garden-house` and `garden-loft` wardrobes, `two-bed` wardrobe),
 * moved along its wall or the window moved. Each moves its SVG and, where the edit is a fact it
 * reports, `describe()` and Plan JSON; `lint()` loses the new warning and is otherwise unchanged
 * but for spans shifted by the edit (`hillside-villa`'s comment lines). The same pass made every
 * quoted placement respect the two rules (`placementClear`), which re-words one hint off this
 * table's corpus (a `W_ROOM_MISSING_DEFINING` example statement that would have stood beside a
 * WC). Rows that moved only because their plan gained one of the new warnings and was not edited:
 * the ten eval goldens that carry it (holdout goldens, never edited) and
 * `test/fixtures/schedule-sheet`, `test/recovery-corpus/{materials,terrace-row,two-storey}`. Each
 * new row is the measurement with that suite's digest body.
 *
 * Red-team round 1 (same PR) re-measured two of those rows. `terrace-row`'s WC moved from the bath's
 * east wall to the south wall, 1625 mm along it (centreline 450 mm off the shell), because on the
 * east wall the `schedule openings` tag of one window had no clear place left
 * (`test/opening-tags-corpus.test.ts`, whose allow-list only shrinks). `hillside-villa`'s ensuite WC
 * is now written from the component room's own edges (`at (room.right - 900, room.top + 1400)`), the
 * same footprint as before, so its drawing and `describe()` did not move and its `lint()` moved only
 * by the spans the longer statement and comment shift. The deprecated iso/axon view of
 * `hillside-villa` (`test/__snapshots__/iso-snapshot.test.ts.snap`) draws the moved WCs and fridge;
 * both snapshots were re-taken. No other row moved in that round. Round 2 shortened
 * `hillside-villa`'s comments only (its `claude.ai` prefilled link had fallen under the 80
 * characters `playground/test/llm-prompt.test.ts` keeps spare), so its rows moved by `lint()`
 * spans alone; its drawing and `describe()` are unchanged.
 * ## Three examples fixed: transposed footprints and a parked leaf (PS2.11c, PS2.11d)
 *
 * Two validity rules, `W_FOOTPRINT_TRANSPOSED` (`src/lint/rules/footprint.ts`) and
 * `W_LEAF_ACROSS_DOORWAY` (`src/lint/rules/doors.ts`), found drawing defects in three examples,
 * each FIXED in the source, never blessed (payloads compared with the new compiler on both sides):
 *
 *   - `tiny-house`: the bed, `size 2000x1400` with no turn, drew 2 m wide and 1.4 m long; now
 *     `rotate 90`, lengthwise under the window, head east. SVG and `describe()` move; `lint()`
 *     trades the new code for `W_FIXTURE_BACK_TO_ROOM`, that rule's reading of a bed side-on to
 *     a wall as "back to the room" (card PS2.50). The example carries it rather than a fudged gap.
 *   - `hillside-villa`: the two wardrobes, `550x1800` and `450x1800` unturned, drew one door wide
 *     and 1.8 m deep. The final rule no longer judges a wardrobe (a family sold in both shapes),
 *     but a 1.8 m-deep wardrobe is still a real drawing defect, so the turning edit stays:
 *     Bedroom 3's `rotate 90` (back on the east shell), Bedroom 2's `rotate 270` (doors east, away
 *     from the bed 150 mm off; no turn puts its back on a wall, since it touches the north wall
 *     only with its end, and of the four turns only the unturned one is quiet). SVG and
 *     `describe()` move; `lint()` gains `W_FIXTURE_BACK_TO_ROOM` on Bedroom 2's wardrobe (card
 *     PS2.50), nothing else. Two comment lines elsewhere in the file were shortened to keep the
 *     playground's prefilled chat link inside its budget (`playground/test/llm-prompt.test.ts`).
 *   - `relational`: the front door's open leaf parked 100 mm in front of the bedroom door; now
 *     `hinge right`, and the hand-typed twin `test/walls-from-rooms/relational.arch` with it,
 *     which stays byte-identical to the example. Only the SVG moves: `describe()` reports no hinge,
 *     and the new `lint()` is clean, as main's was; the old source under the new compiler raises
 *     `W_LEAF_ACROSS_DOORWAY`, so it is clean only with that code stripped.
 *
 * Proof that nothing else moved: every row of `import-module-lets`' corpus table, measured on the
 * pre-change source with the new compiler and `lint()` stripped of the two codes, reproduces its
 * pin. The one plan whose rows moved without an edit gains the warning and nothing else:
 * `eval/goldens/against-wall-bath` (a bed `1400x2000 rotate 90`, turned onto its side), a holdout
 * golden never edited. Two overview permalinks (hillside-villa, tiny-house) were regenerated. Each
 * new row is the measurement with that suite's digest body. Rebased onto PS2.11a/b (PR #252), which
 * also edited `hillside-villa` and `tiny-house` and moved `against-wall-bath`'s row: those rows
 * are the measurement of the merged sources, carrying both PRs' edits; the swap-back above, taken
 * again on the merged base, reproduces every other pin.
 *
 * ## Two rows re-measured: a false positive withdrawn (PS2.50)
 *
 * `W_FIXTURE_BACK_TO_ROOM` now declines a piece that needs no services when no edge of it on a
 * wall could be its back (it stands side-on or end-on to the wall). Case (3) above: the rows of
 * `hillside-villa` (Bedroom 2's wardrobe, end-on to the north wall) and `tiny-house` (the bed,
 * side-on to the north wall) move because `lint()` loses exactly that one diagnostic, the two
 * PS2.11c/d recorded as this rule's false reading. Every storey's SVG, `describe()` and
 * `compile().diagnostics` are byte-identical. `tiny-house`'s bed comment was rewritten (comment
 * only, above no diagnostic): the new compiler over the old and new source gives the same
 * payload. A sweep of every `.arch` file in the repository against `origin/main` moved only these
 * two among the pinned plans (and, outside these tables, `test/plans/…/repro/family-apartment`
 * and `…/first-contact-plans/6-clinic`; see the PS2.50 as-built note).
 *
 * ## EVERY row re-measured, once: new totals key (PS4.4)
 *
 * The reason, in one line: **`describe().totals` gains one key, the gross internal area
 * (`gross_internal_area_m2`) or, where there is none, `gross_internal_area_omitted`; SVG, lint
 * and diagnostics unchanged.** Every row of both tables carries `describe()`, so every row moved,
 * and every resolving row of every other `describe()` digest table in `test/` moved with it (the
 * full list is in the PS4.4 as-built note); a row whose plan does not resolve (the `refused`
 * fixtures) has no totals and did not move. Proof: with the one spread in `describe()` that
 * adds the key replaced by `{}` (the figure still computed, so its work has no other effect),
 * the 18 digest suites (992 tests) reproduce every OLD pin; with it restored, each new row is
 * the measurement with that suite's own digest body. No row was blessed alone.
 *
 * Red-team round 1 added the building's figure to the TOP-LEVEL totals, right after the storey's:
 * `gross_internal_area_all_levels_m2` (the sum over storeys) or `…_all_levels_omitted`. The same
 * rows moved again, by that one key. With only that key's insertion removed, the 18 suites
 * (992 tests) reproduced the round-0 pins; each row was then re-measured the same way.
 *
 * ## Twenty examples fixed for the clearance remainder (PS2.11e, PS2.46, PS2.54)
 *
 * Four rules found defects the examples drew, each FIXED in the source, never blessed:
 *
 *   - `W_LEAF_TOO_WIDE` (one hinged leaf over 1219 mm): `aquarium` (2400 and 1800), `classroom-block`
 *     (1400), `gallery-l` (1500), `library` (2400), `museum` (2000) and `museum-wings` (two of 1800)
 *     become `door double` pairs, the kind this PR adds; `transit-hall`'s 4000 mm entrance, whose
 *     leaves would still be 2000 each, becomes a `sliding` door.
 *   - `W_HOB_UNDER_WINDOW`: `bungalow`, `courtyard-house`, `furnished-flat`, `hillside-villa` and
 *     `tiny-house` move the hob along its run (the sink takes the window); `hillside-villa`'s second
 *     kitchen window narrows 1000 → 600 and moves over the dishwasher, `tiny-house`'s galley window
 *     900 → 600, over the sink.
 *   - `W_HOB_FRIDGE_GAP`: `garden-loft`, `laneway-house`, `practice-office`, `studio`, `townhouse`,
 *     `two-bed` (and `bungalow` and `tiny-house` above) put a worktop or the run's far end between
 *     the hob and the fridge.
 *   - `W_DOORWAY_BLOCKED`, now read from the wall's face (PS2.54) and for cased openings: `themed`'s
 *     bedroom door moves past the bed's foot (250 mm off the face); `relational`'s table steps 50 mm
 *     back from the living/kitchen opening (`inset 300` → `350`, and its hand-typed twin with it);
 *     `hillside-villa`'s TV unit stood in the living/dining opening, which narrows 3000 → 1500.
 *
 * Every edited row moved in the whole-payload table; in the summary table, ten did not
 * (`bungalow`, `courtyard-house`, `furnished-flat`, `garden-loft`, `laneway-house`,
 * `practice-office`, `studio`, `themed`, `townhouse`, `two-bed`): `describe()` carries no
 * furniture or door coordinate and their `lint()` was clean before and after. Every unedited
 * example's rows are unchanged: the new rules raise nothing on them, and the face datum moves
 * no default-profile diagnostic among them (`test/double-door-byte-identity.test.ts` pins 14 of
 * them, with 15 other plans, against `8c2d6150`'s `src/`). Each new row is the measurement with
 * this suite's digest body.
 *
 * ## Red-team round 1 of PR #283: eleven rows re-measured
 *
 * Three rulings and their edits, each a source change or a reading the round set out to make:
 *
 *   - Cased openings: one up to 1200 mm wide is judged as a door; a wider one is blocked only when
 *     the pieces in its approach leave under 1200 mm of it clear. `relational`'s table is back at
 *     `inset 300` (it lints clean, and both its rows are `main`'s again) and `hillside-villa`'s
 *     living/dining opening back at 3000 (its TV unit leaves 1750 mm of it clear).
 *   - The hob figure is the cited 305 mm: `garden-house` (its counter now between hob and fridge)
 *     and `terrace-row` (the fridge 50 mm further on) stood exactly 300 mm apart. The windows the
 *     first pass narrowed are back (`tiny-house`'s galley 900, `hillside-villa`'s east kitchen 1000)
 *     and the hobs moved instead: `tiny-house`'s stove past the window's end with a 500 mm slimline
 *     fridge, `hillside-villa`'s stove to the window-free end of the run, its fridge onto the north
 *     wall (`tiny-house`'s summary row is `main`'s again).
 *   - A `double` door is passed through one leaf (ADA 2010 404.2.3): `describe().access`'s
 *     `estimatedClearWidth` reads half the width, which moves the summary of every example that
 *     writes one (`aquarium`, `classroom-block`, `gallery-l`, `library`, `museum`, `museum-wings`).
 *     `gallery-l`'s 1500 entrance (690 mm clear, under the 700 mm path) widens to 2000 with its
 *     dim; `classroom-block`'s 1400 front pair to 2000 (1000 mm leaves, as its header promises) and
 *     `aquarium`'s 1800 rotunda pair to 2000, so neither leaf fails `accessibility-advisory`.
 *
 * No other row moved.
 *
 * ## Four examples fixed: stair safety (PS2.11e, PS2.34, PS2.15)
 *
 * Six validity rules (`src/lint/rules/stairs.ts`; `W_SHAFT_FOOTPRINT_MISMATCH` in
 * `src/lint/rules/vertical.ts`) read stair footprints, their landings, door sectors, wall bodies,
 * voids and the authored storey height. Measured first with every source as it was (every `.arch`
 * in the repository, default and every profile): no SVG, `describe()` or `compile().diagnostics`
 * moved anywhere, and every moved `lint()` only APPENDED diagnostics of the six new codes. Four
 * examples really had a stair defect and were FIXED, never blessed: `garden-house` (the study door
 * and bedroom 2's door opened 50 mm from the flight's side, and its head arrived 550 mm from the
 * north wall: the flight, now 800 mm wide, is centred in the hall and starts 1100 mm off the
 * wall), `hillside-villa` (the ensuite door swung over the top of the flight, audit X5, and the
 * linen and ensuite doors and the entry–dining opening stood beside it: the stair, now 2900 × 800 mm,
 * rises in the living room to the gallery, the rug 100 mm shorter so it stops at the flight, the gallery's opening onto
 * the landing narrowed to 1600 mm; bedroom 2's door moved 1300 mm west, off the bed it opened onto,
 * which the old route through the ensuite had hidden), `library` (the foot stood 850 mm from the
 * south wall where a public stair 1400 mm wide needs 1400: moved 1000 mm north) and `two-storey`
 * (the void sat on the stair head, audit X9, and the 2600 mm run could not climb 2700 mm at 220/220,
 * audit X11: the run is 2900 and the void is now the stairwell). Each moves its SVG and
 * `describe()`; `lint()` loses the new warnings and, on `hillside-villa`, trades the walk to bedroom 2 for the walk to the linen cupboard and the route
 * from bedroom 2 to its ensuite (each a 700 mm door, 640 clear). Rows that moved only because their
 * plan gained one of the new warnings and was not edited: `test/fixtures/zones-levels` (no floor
 * beyond its stair), `test/recovery-corpus/two-storey` (the old example's two defects) and the
 * first-contact townhouses; the stair-safety defect files moved too, three of their twins edited to
 * lint clean (the PS2.11e as-built note). Each new row is the measurement with that suite's digest
 * body.
 *
 * ## Merged with PR #283 (the PS2.11e kitchen and door half): three rows carry both PRs' edits
 *
 * `garden-house`, `hillside-villa` and `library` were edited by both PRs (the stair fixes above;
 * a hob and fridge, the kitchen run and windows, a `double` entrance); their rows are the
 * measurement of the merged source with this suite's body. `two-storey`, edited for the stairs
 * alone, keeps the rows above. No other row moved.
 *
 * ## Two examples fixed: an accessible WC's pan far from every side wall (PS2.74)
 *
 * `W_ACCESSIBLE_WC_SIDE_WALL` found two accessible-WC pans beyond the 500 mm band (Approved
 * Document M4(2) Diagram 2.5, M4(3) Diagrams 3.11/3.16; ADA 604.2), each moved by one line:
 * `museum` (`offset 650` → `550` on `wca_n`: 550 → 450 mm from the lobby wall's face) and
 * `practice-office` (`offset 7450` → `8200` on the shell's segment 2: 1200 → 450 mm from `w_s2`'s
 * face). Swap-back proof: with each line swapped back and `wcAccessibleSideWallMaxMm` set to
 * `null`, this suite's body reproduces the previous rows (ea67d091…, 8a295571…), as do the W7 and
 * finish-furnish bodies theirs; with the fix, `describe()` + `lint()` are unchanged (the semantic
 * rows did not move), so only the drawing moved: the WC glyph, 100 and 750 mm along its wall.
 *
 * #367 re-measured rows, each named here (`docs/testing.md` § 3). `W_ANNOTATION_OVERLAP` (a drafting
 * rule) also reads walls, door swings and the room's floor, and the label pass never moves a label
 * further off its floor than its anchor. Compared field by field against the tree before it (a
 * script over the whole corpus): `describe()`, `compile().diagnostics` and every other lint code are
 * byte-identical on every plan; only that code's rows and the four SVGs below moved.
 * `examples/remodel.arch` moved by its source: the door swing's arc crossed the U of "Utility", a
 * true report on a plan `wall-status-drawing` requires lint clean, so the example pins the label at
 * (9700,6450). Its `describe()` and `lint()` are unchanged; its SVG moves by that one label and its
 * area figure, so its whole-surface row moved and its summary row did not. `chain30` (30) and `star30` (31) are 90 m long with no `paper`, so a label is
 * 10 m wide on a 3 m room: true on every room, and half their labels no longer step sideways off the
 * floor. `reception-suite` gains one and its "Kitchenette" stays on the room's axis (x 9600 to 9000,
 * same y; it stood across the wall); `min-bedroom-flat.faithful`'s "Bathroom" (9090,739) to
 * (9300,3139), off the floor before, clear now.
 *
 * ## Four examples (both rows each): `describe()` reports where a `between` opening landed (#401)
 *
 * Case (1), a compiler change, in `describe()` only (`test/describe-centreline-at.test.ts`). A door
 * or cased opening placed `between` gains an appended `centreline_at`, the point it resolved to, and
 * no other key moves. It appears on no other row, so a plan with no such opening keeps its bytes:
 * `relational`, `remodel`, `turning-stair` and `two-bed` are the four examples with one. Their SVGs,
 * `lint()` and `compile().diagnostics` are byte-identical. It has to move these rows because the
 * position is the fact asked for and `describe()` is where a reader looks: a `from start` there
 * counts from the shared run, which the source alone does not show (#370).
 *
 * Proof, on the tree with the field. With the field switched off, every digest suite, this table
 * and K1 included, passed against the previous rows. Then, over 24,874 plans (the corpus of
 * `docs/testing.md` § 5 and every plan the relational and hashing suites parse, read at `parse()`),
 * each payload hashed apart against a `git archive` of `18127701`: SVG, scene, both `lint()`
 * profiles and the circulation overlay moved on no row, `describe()` moved on the 719 plans with
 * the field, and with the key removed each of those is byte-identical to the base. One more row
 * moved: `narrow` in `test/openings-between.test.ts`, whose `E_OPENING_HOST_AMBIGUOUS` keeps its
 * code and span and gains the landing in `message` and the positions in `hints`. It pins no digest.
 *
 * The same rows moved in `while-byte-identity-baseline.ts`, `import-module-lets.test.ts`,
 * `garage-`, `double-door-`, `wall-status-`, `block-stair-` and
 * `rectilinear-rooms-byte-identity.test.ts`, `open-crossing.test.ts` and K1, and plan rows of the
 * same kind in `openings-between-`, `wall-between-around-`, `furniture-relations-` and
 * `swing-building-digests.test.ts`, `rectilinear-rooms.test.ts` and `wall-status-drawing.test.ts`.
 * Each row names this section. No other row in this table moved.
 *
 * #367 re-measured again, when a label that does not fit began to shrink (`fitLabels`,
 * `src/label-fit.ts`) and `inkWidth`, the wider of Roboto and Helvetica Bold per character, replaced
 * the flat 0.5 em. Swap-back proof, with these tables'
 * own digest body: the new `describe()`, `compile().diagnostics` and every lint code but the
 * drafting two, with the old SVGs and the old drafting lint put back, reproduce every old digest,
 * so nothing else moved; the same holds of the block-stair and rectilinear tables, whose payload
 * adds the Scene, the overlay and the steps (the steps did not move). The rows, plan by plan:
 * `corner-cafe`, the one example: "Lobby" reads 3.0 em in Helvetica Bold, not 2.5, which at 3.5 mm
 * puts its L in the swing of the door beside it, as it stood in Roboto too. It goes to 3 mm, its y 10
 * mm lower; only the name and its figure move (both PNG diffs box that label). Its `lint()` is
 * byte-identical: the report it would have raised is what the pass cleared. The lint estimate was
 * wrong, then the renderer.
 * `chain30`, `star30`: a 90 m plan with no `paper`, labels 2.7 m tall on 3 m rooms. Every room still
 * reports; the labels are 1.5 m tall and wrapped, and the renderer was what was wrong.
 * `wall-between-around` `frames`: the same, 70 m across with no `paper`; every report stands.
 * `l-shaped-flat`: "Bathroom" stood on the basin, and goes from 276 to 156.4 mm, the drawing's
 * furniture size, clear of it; its report goes. The renderer was wrong.
 * `min-bedroom-flat.faithful`: "Bathroom" reads 0.59 em, 1445 mm across 1250 mm of clear floor, so
 * it ran through both walls, unreported at the flat 0.5 em. It goes from 306 to 217.6 mm at the
 * room's centre, clear. The lint estimate was wrong, then the renderer.
 * `reception-suite`: "Kitchenette" reads 0.525 em, 2113 mm in 1900 mm of clear floor: in a browser it
 * crosses both walls, and in Roboto (0.46 em) it stands 22 mm off each. It goes from 366 to 313.1 mm,
 * clear in both; its report goes. The renderer was wrong.
 * `test/defect-corpus/annotation-collisions/label-over-bed` and `label-over-wc` draw clear now, so
 * each pins its label where the room's centre put it, and stays the defect it was written for.
 * `test/taste-corpus/r14-living-off-to-one-side` (both twins) pinned "Bedroom 2" against the east
 * wall, which the wider reading reports; the pin is gone, the label pass places it, and no taste
 * digest moved.
 *
 * ## RM1.3a: a storey's rooms counted from where a person arrives — `describe()` only
 *
 * Case (1), the compiler changed, deliberately (RM1.3a: PS0.3 and backlog U.1). Two analysis
 * fixes, both in `describe()`:
 *
 *   - **PS0.3.** On a storey a stair or lift reaches and no door from the ground does,
 *     `access.rooms[]` read every room `reachable: false` with `depthFromEntrance` and
 *     `bottleneckClearWidth` `null`, while `lint()`'s reachability rule already walked that
 *     storey from the room the shaft lands in. The rooms a shaft lands in are now reachable at
 *     depth 1, at the width of the flight stepped off (the width the circulation walk already
 *     seeds there), and the other rooms through the doors from them. `access.entrances` and
 *     `hasEntrance` are unchanged. On such a storey the walk starts at the shaft even when it
 *     has a balcony door (`garden-house`'s upper floor, below).
 *   - **U.1.** A door onto an `outdoor balcony` was a place a walk arrives from: a room was
 *     measured from the balcony slider, and its widest way in was the slider's width. It is
 *     now no arrival for a room a door from the ground reaches without going outside, in
 *     `access.rooms[]` (depth, bottleneck) and `circulation` (where each walk starts; a plan left
 *     with one way in names no per-room `entranceId`). A balcony door into a room nothing else
 *     reaches stays its way in, so which rooms are reachable does not change.
 *
 * Swept on the merged tree (`origin/main` d489628d + this branch) against a `git archive` of
 * `origin/main`'s `src/`, 839 rows (every tracked `.arch` and every `arch` fence in tracked
 * Markdown), per payload: every storey's SVG, `compile().diagnostics`, `describe()`, default
 * `lint()`, `lint()` under `accessibility-advisory`, the `--overlay circulation` SVG, `taste()`
 * under every profile and the Scene, plus these tables' four digest bodies. A planted label on
 * `examples/studio.arch` moved exactly that row first. The result: SVG, diagnostics, default
 * `lint()`, `taste()` and the Scene byte-identical on all 839 rows; `describe()` moved on 41;
 * the overlay on 11 (the U.1 plans: the walks drawn from the front door); the accessibility
 * `lint()` on `garden-house` only (below). The inline law plans `inline:stair-arrival` and
 * `inline:every-table` move the same way (`describe()` only: each upper storey's landing
 * `unreachable` → depth 1 at the flight's width, 1500 and 1000). Every pinned row that moved,
 * field by field (access as depth/bottleneck, circulation as walk/bottleneck in mm):
 *
 *   - PS0.3, `access.rooms[]` of the shaft-reached storeys, every other field byte-identical:
 *     - `hillside-villa` L2 (the stair, 800 mm wide, lands in r_gallery): r_gallery 1/800,
 *       r_landing 2/800 (through `o_gallery`), r_study, r_studio, r_bed2, r_dress 3/800, r_linen,
 *       en2.room 3/740, r_master 4/800, en_b2.room, en_m.room 4/740.
 *     - `townhouse` L2: r_landing 1/900, r_bed1, r_bath, r_bed2 2/740; L3: r_landing 1/900,
 *       r_study, r_bath 2/740, r_master 2/840.
 *     - `two-storey` L2 (and its copy `test/recovery-corpus/two-storey`, and
 *       `test/fixtures/storeys-eaves-overflow`, its building with a roof overhang): landing
 *       1/900, bath 2/740, bed1, bed2 2/840.
 *     - `turning-stair` L2: gallery 1/1000, bed 2/840.
 *     - `test/defect-corpus/stair-safety/` (each case and its clean twin): head-against-wall and
 *       shaft-footprint-mismatch landing 1/1000, bed 2/840; stair-too-steep landing 1/900, store
 *       2/740; void-at-stair-head landing 1/900, bed1 2/840.
 *     Each was `unreachable` before.
 *   - PS0.3 and U.1 together, `garden-house` L2 (a stair-reached storey with a balcony slider
 *     `d_balcony` off Bedroom 1): the walk starts at `st`, not `d_balcony`. access: r_landing
 *     2/740 → 1/800 (the 800 mm flight), r_study2, r_bed2, r_bath 3/740 → 2/740, r_bed1 1/1740
 *     → 2/740 (now through its 800 mm door, not from the slider). circulation: r_landing
 *     7000/740 → 4700/800, r_study2 12800 → 4200, r_bed2 7900 → 8300, r_bath 11800 → 3900 (each
 *     740), r_bed1 2800/1740 → 8600/740, with their detours. L1 is byte-identical.
 *   - U.1, `test/defect-corpus/clearances/masked-route-balcony-door` (its subject): r_liv 1/1940 →
 *     2/840 and r_laun 2 → 3; circulation measures from `d_front` alone, so r_liv's walk keeps
 *     6400 at 840 (not the slider's 1940) and r_laun, which only the slider's walk reached, is
 *     `blocked` (widest way in 500): what default `lint()` already says, since PS0.10 judges the
 *     walk from the main entrance ("squeezes to 500 mm and stops there"; byte-identical). Its
 *     clean twin: the same access change, r_laun 5700 → 6500 from `d_front`, r_liv 840.
 *   - The accessibility `lint()` of `garden-house` (no digest here covers it; the block-stair
 *     family's tables do): level 2's walk warnings are taken from the stair, so "Landing"
 *     squeezes to 800 (was 740 through Bedroom 1), Bedroom 1 gains its own 740 warning, and the
 *     Landing, Study, Bedroom 2 and Bathroom warnings no longer name the doors to widen (generic
 *     hints instead), an open message-quality item for RM1.3b. The diagnostics after them shift
 *     index only.
 *
 * Re-pinned with values from the compiler itself: the four standard bodies from the sweep
 * script, which imports `test/helpers/byte-identity-digest.ts` and first reproduced
 * `hillside-villa`'s two old rows here on `origin/main`; the other bodies from the received
 * values of CI's own run of each test on this tree (the 13 values both sources measured agree).
 * Rows, by table: `BASELINE` and `SEMANTIC_BASELINE` here, 5 each (`garden-house`,
 * `hillside-villa`, `townhouse`, and the height-free derivations of `turning-stair` and
 * `two-storey`); `while-byte-identity-baseline.ts` 6; `import-module-lets` 7; `open-crossing` 6;
 * `wall-status-byte-identity` 5; `double-door-byte-identity` 6; `block-stair-byte-identity`,
 * `corner-window-`, `shared-grid-`, `window-kinds-byte-identity` 14 each; `gaps-`, `sheet-text-`,
 * `void-rail-byte-identity` 15 each; `rectilinear-rooms-byte-identity` 6;
 * `block-stair-winders-byte-identity` 1; `new-families-byte-identity` 5; `rendered-theme` 5; and
 * `keep-byte-identity-baseline.ts` re-taken by its generator (30 rows, every step count
 * unchanged). Each re-pinned row carries `RM1.3a` beside it.
 *
 * ## RM1.2a: `W_STAIR_RISER_TOO_HIGH`, and two examples redrawn to clear it
 *
 * Two causes, both deliberate (product roadmap RM1.2a, backlog ST.1):
 *
 *   1. **A new lint rule** (case 1, `lint()` only). It reports a stair whose drawn treads (one per
 *      280 mm of a flight's run) climb an authored storey height on risers above 220 mm. The `src/`
 *      diff touches only the lint rules, the ruleset (a new key, `stairDrawnMaxRiseMm`), the rule
 *      provenance table and the catalogue's fix column, so on an unedited source only `lint()` can
 *      move. Swept per payload against `origin/main` 213e7393's compiler over 425 corpus files
 *      (every storey's SVG, `compile().diagnostics`, `describe()`, `lint()` under the default ruleset
 *      and every profile): `lint()` moved on `test/fixtures/storeys-eaves-overflow.arch`,
 *      `test/plans/plan-soundness/audits/first-contact-plans/2026-10-26-walls-first/5-townhouse.arch` and
 *      the new `test/defect-corpus/stair-safety/riser-too-high.arch`, and nothing else moved
 *      anywhere. The inline law rows that author a height and draw a flight too short in treads
 *      move the same way: `inline:stair-arrival` (2750 mm on a 3000 mm flight, 11 treads, 12 risers
 *      of about 229 mm) and the two winders-law rows at `height 2750`.
 *   2. **Two example sources edited** (case 1 for every payload of those two files). Each was
 *      redrawn by pasting the new warning's hint: `examples/two-storey.arch`'s stair (both storeys)
 *      and the `gallery` void over it, 900x2900 to 900x3250 (plus one comment line), and
 *      `examples/turning-stair.arch`'s first flight, 1000x1530 to 1000x1540 (plus two header lines).
 *      Their SVG, `describe()` and accessibility-profile `lint()` moved with the geometry;
 *      `compile().diagnostics` did not, and the default `lint()` is empty before and after.
 *
 * Re-pinned with values from the compiler itself. The eight tables whose rows are
 * `stairLawDigest` (`block-stair-`, `corner-window-`, `gaps-`, `shared-grid-`, `sheet-text-`,
 * `slab-clear-`, `void-rail-`, `window-kinds-byte-identity`) were re-measured by a script importing
 * `test/helpers/block-stair-law.ts`, which first reproduced the 101 unmoved rows of each. 3 rows moved
 * in each (`two-storey`, `storeys-eaves-overflow`, `inline:stair-arrival`) and the new pair was added
 * (2 rows each). Every one of those values equals the one CI's own run of the test received. The other
 * tables took the received values of CI's run on this tree (run 43160858400):
 *   - `BASELINE` and `SEMANTIC_BASELINE` here, 2 each (the height-free derivations of `turning-stair`
 *     and `two-storey`);
 *   - `while-byte-identity-baseline.ts`, `import-module-lets`, `open-crossing`: 3 each;
 *   - `double-door-byte-identity`: 3;
 *   - `wall-status-byte-identity`, `silent-accepts`: 2 each;
 *   - `block-stair-winders-byte-identity`: 3 (`turning-stair` and the two inline rows);
 *   - `rectilinear-rooms-byte-identity`: 3;
 *   - `new-families-byte-identity`, `rendered-theme`, `finish-furnish`: 2 each.
 *
 * `keep-byte-identity-baseline.ts` was re-taken by its generator: the two examples and
 * `5-townhouse` moved, the pair was added, and every step count is unchanged. Each re-pinned row carries
 * `RM1.2a` beside it.
 *
 * ### RM1.2a review round (PR #736): `lint()` text only
 *
 * Case (1), deliberate. The review changed what two rules say, never whether they report or what
 * anything draws: the riser message now names the drawing's 280 mm nominal going and the riser
 * count the limit asks; the riser hint quotes each flight statement to redraw (a stair inside a
 * `place` names its runs instead); and `W_STAIR_TOO_STEEP`'s hint, where the drawn riser binds too,
 * opens with one redrawing long enough for both. A winder line now counts as a riser, which changes
 * no row's verdict here. Swept per payload against the branch's previous head (427 corpus files,
 * every storey's SVG, `compile().diagnostics`, `describe()` and `lint()` under the default ruleset and
 * every profile): `lint()` moved on `test/fixtures/storeys-eaves-overflow.arch`, the riser-too-high
 * case, `test/defect-corpus/stair-safety/stair-too-steep.arch` (its 2860 mm would draw 11 risers of
 * 273 mm: the hint now asks 3500 mm), `test/recovery-corpus/two-storey.arch` (2640 becomes 3250 mm)
 * and the six `5-townhouse` runs; nothing else moved. Re-pinned by each table's own method: the eight
 * `stairLawDigest` tables and `block-stair-winders-byte-identity` re-measured with their own digest
 * bodies after reproducing every unmoved row (102 and 18), and equal to CI's received values where
 * CI received them (the two `place`d winders rows moved after that run, with the placed wording);
 * K1 by its generator; the rest from CI run 43406736360's received values: `double-door`,
 * `wall-status`, `open-crossing`, `while-byte-identity-baseline.ts` and `rectilinear-rooms` 1 each,
 * `import-module-lets` 2. Each carries `RM1.2a review` beside it.
 *
 * ## RM1.3b: `W_PATH_TOO_NARROW` names the stair a storey is reached by — `lint()` text only
 *
 * Case (3), deliberate. On a storey walked from its shafts (no door from the ground, PS0.3) where
 * even the widest arriving run is narrower than `minPathClearWidthMm`, no door widening can clear
 * any walk there, so the rule (rightly) names no door; its hint used to say "widen the tightest
 * door/opening" all the same. Now a room whose reading IS the run's width (every door on its way
 * clearing the minimum) says the bottleneck is
 * the stair, and its hint quotes the `size` that clears it; a room
 * behind a narrower door as well keeps the door hint and adds the stair's. Only the accessibility
 * profile (900 mm) meets such a storey in the corpus. Swept per payload against `origin/main`
 * 911f209b over 473 corpus files (every storey's SVG and overlay SVG, `compile().diagnostics`,
 * `describe()` with and without `quantities`, `lint()` under the default ruleset and every
 * profile): `lint()` under `accessibility-advisory` moved on `garden-house`, `hillside-villa` and
 * `test/plans/plan-soundness/audits/first-contact-plans/2026-10-26-walls-first/5-townhouse.arch`
 * (each one's upper-storey `W_PATH_TOO_NARROW` text, nothing else), and nothing else moved
 * anywhere. The eight `stairLawDigest` tables re-measured by a script importing
 * `test/helpers/block-stair-law.ts`, which first reproduced their 104 unmoved rows: `garden-house`
 * and `hillside-villa` moved in each, and with the OLD accessibility `lint()` put back into the new
 * payload each reproduces its old digest (`df81256b…`, `b188c6d5…`). No other table hashes that
 * profile. Each re-pinned row carries `RM1.3b` beside it. The catalogue's `W_PATH_TOO_NARROW` fix
 * text gained a sentence, which `validate --json` carries on every diagnostic of that code, so
 * `keep-byte-identity-baseline.ts` was re-taken by its generator: 16 of its 329 rows moved, each
 * only in `diagnostics[].fix` (diffed field by field), every step count unchanged; `suggest`'s
 * PS0.6 ranking moved none of them.
 *
 * Review round 1: the stair is named only once a re-measure with it widened clears the walk, and
 * that re-measure comes from the run's count (`MAX_ATTRIBUTION_MEASURES`, after the door
 * attributions). In `garden-house` and `hillside-villa` the ground floor's doors spend it, so the
 * landing's message names nothing and its hints are the stair's, then the furniture's; and a
 * stair's written `width` is the width arrived at. The two rows moved again in all nine
 * `stairLawDigest` tables (the eight above and `floor-materials-byte-identity`, added on `main`
 * since): `garden-house` `2d22f198…`, `hillside-villa` `36793d8a…`, measured after merging
 * `origin/main` c81b0eca, the other 104 reproducing `main`; with the OLD accessibility `lint()`
 * put back both give `main`'s `df81256b…` and `b188c6d5…`.
 *
 * ## RM1.3b: the circulation overlay walks a shaft-reached storey from its runs — overlay only
 *
 * Case (1), the compiler changed, deliberately (backlog M.4): `--overlay circulation` used to be
 * handed no shaft arrivals, so on a storey a stair reaches and no door from the ground does it drew
 * the walks from a balcony door (`garden-house`) or nothing at all (`hillside-villa`, `two-storey`,
 * `townhouse`). `compile()` now reads the building's arriving runs when that overlay is asked for,
 * and the overlay is walked from them, as `describe().circulation` is. The same change gives each
 * balcony its own node in every graph walked through the outside (one exterior node joined two
 * separate balconies) and reads an escalator's direction from its two stops' `dir`; neither moves
 * any corpus plan. Swept per payload against `origin/main` 35ed277f over 473 corpus files: only
 * upper-storey overlay SVGs moved (29 files, 30 pages), and every SVG without the overlay,
 * `describe()` with and without `quantities`, `lint()` under the default ruleset and every profile
 * and `compile().diagnostics` is byte-identical. The eight `stairLawDigest` tables, re-measured by
 * a script importing `test/helpers/block-stair-law.ts` that first reproduced their 90 unmoved rows,
 * move 16 rows each (the multi-storey examples and fixtures, the stair-safety pairs and
 * `inline:stair-arrival`), and `gaps-`, `sheet-text-` and `void-rail-byte-identity` a 17th, their
 * own `inline:every-table` (a two-storey plan); with the OLD overlay SVGs put back into the new
 * payload all 17 reproduce their old digests. `floor-materials-byte-identity` (a ninth
 * `stairLawDigest` table, added on `main` since) moves the same 16 rows, re-pinned after merging
 * c81b0eca, and its one row of its own, `examples/turning-stair.arch` (`8d7f8873…` to `bd06382f…`;
 * one of the 29 files whose overlay the sweep saw move, and with `main` 3f585759's overlay put back
 * it reproduces `8d7f8873…`). No other table hashes the overlay. Each re-pinned row carries `RM1.3b overlay` beside it.
 *
 * Merged onto `main` after #743 (7a085430): the accessibility `lint()` above and this overlay both
 * move `garden-house` and `hillside-villa`, so their two rows are re-measured together in all nine
 * tables by a script importing `test/helpers/block-stair-law.ts` that first reproduced both
 * parents' pinned values on their own trees: `garden-house` `dd673d71…`, `hillside-villa`
 * `6a0a3529…`. Two-way swap-back: with `main`'s overlay SVGs put back they give `main`'s
 * `2d22f198…`/`36793d8a…`, with #745's accessibility `lint()` put back they give #745's
 * `b7c960f5…`/`0b683efa…`, and with both put back they give `df81256b…`/`b188c6d5…`. The merge
 * also walks #743's run re-measure and its doors' capacity from the runs with one node per balcony
 * (`separateBalconies`); swept per payload over 407 corpus files against both parents, the merged
 * tree differs from `main` in overlay SVGs only (28 files, 29 pages) and from #745 in
 * `lint()` under `accessibility-advisory` only, on exactly #743's three plans. Each such row carries
 * `RM1.3b` and `RM1.3b overlay` beside it.
 *
 * ## RM9.2: the building's floor area in the caption and the totals — `describe()` only
 *
 * On a plan of two or more storeys every `describe()` caption (the top level's and each
 * `levels[i]`'s) now leads with the building's level count, rooms and floor area, then names its
 * storey (by number, and by name when the level has one) and puts every figure of the storey
 * inside that clause: `… — a 2-level floor plan, 7 rooms, 112 m² total; level 1 "Ground floor"
 * (3 rooms, 56 m², 3 doors, 2 windows; entrance via front): Hall (15.4 m²), …`. The top-level
 * `totals` gains `floor_area_all_levels_m2` after the building's gross internal area keys. A
 * single-storey plan, and a plan with one `level` block, is untouched. The default SVG, `lint()`,
 * `compile().diagnostics`, every Scene and every step count are byte-identical (the accessible
 * `<desc>` moves too, but no table hashes an accessible compile). So every row of a multi-storey
 * plan that hashes `describe()` moves. Measured on `origin/main` 0c406056 (3b72c266 changed docs
 * only) against the branch by a scratch script that imports each suite's own digest body
 * (`test/helpers/byte-identity-digest.ts`, `rectilinear-rooms-law.ts`'s `lawDigest`,
 * `block-stair-law.ts`'s `stairLawDigest`, `new-families-law.ts`'s `familiesLawDigest`,
 * `rendered-theme-law.ts`'s `themeLawDigest`, with the suites' own API wiring), over the 42
 * multi-storey sources the corpus and those laws hold (the two `AUTHORS_HEIGHT` plans read
 * height-free, as here) and the 7 multi-storey inline rows of `test/tables/*.ts` and the winder
 * laws: all 784 digests move, and with `describe()` swapped for the branch's own with only
 * `main`'s captions put back and that one key removed, all 784 reproduce `main`'s digest (a planted
 * run that keeps the key reproduces none of the 672 corpus ones). The three rebuilt `main` sources
 * `double-door-byte-identity`'s second law digests (`garden-house`, `hillside-villa`, `townhouse`,
 * `lint()` empty) move and reproduce alike. The digests the tables pin were replaced old for new:
 * 246 lines in 24 files, each carrying `RM9.2` beside it, and in this file `garden-house`,
 * `hillside-villa`, `townhouse`, `turning-stair` and `two-storey` in both tables. The K1 keep table
 * was re-taken by its generator (24 rows, the same undo reproduces each, steps unchanged).
 *
 * ## `test/fixtures/dense-office.arch`: a row ADDED with a new fixture (AL6), re-taken for a fixture edit
 *
 * The witness plan of the label-crowding cards arrived with `W_ANNOTATION_OVERLAP`'s overprint
 * detail (card AL6). Its rows in the corpus tables that must list every fixture (the
 * `stairLawDigest` tables, `rectilinear-rooms`, `double-door`, `open-crossing`,
 * `import-module-lets` and `./while-byte-identity-baseline.ts`) were measured with each suite's own
 * digest body and API wiring on the branch that added it, by a scratch script that first
 * reproduced `dense-bays`' three pinned digests exactly. The same card changes one message on this
 * plan: its "200" wall-thickness figure stands in the boardroom and prints over the kitchenette's
 * name, and the message no longer adds ` in "Boardroom"` (it named the room the figure stands in,
 * where the label's room is meant). On `main`'s compiler the plan digests otherwise identically:
 * the branch's payload with that one message put back reproduces `main`'s three digests. No other
 * row moved: a per-payload sweep of 755 corpus rows (SVG per storey, `compile().diagnostics`,
 * `describe()`, `lint()` under both profiles), a `git archive` of `main` against the branch,
 * moved only this plan's `lint()`, and a planted message change moved 21.
 *
 * Its rows were re-taken once, in the same card, for an edit to the FIXTURE, not the compiler: the
 * store's `server_rack` (a word of the frozen visual-assets tranche, which no shipped plan may name,
 * `./new-families-byte-identity.test.ts`) became a second `filing_cabinet` at the same place, which
 * keeps both kinds of subject (the store's name over its cabinet, the "200" over the kitchenette's
 * name). Each digest moves for that alone: the SVG draws a cabinet where the rack was, `describe()`
 * lists `filing_cabinet_5` for `server_rack_5`, and `lint()` says "the filing cabinet" for "the
 * server rack". The edited fixture digests the same on the card's earlier commit (a `git archive`)
 * as on its last, and the script reproduced `dense-bays`' three pinned digests again first.
 *
 * Re-measured for AL1 (the north arrow keeps off the dimension and axis bands): 22 digests, of the
 * 22 plans here whose arrow moved off a band. On each moved page exactly one SVG line moved, the
 * arrow's `<g>`, and where the body hashes the Scene, the added `chrome.north` with it; `describe()`,
 * `lint()`, the diagnostics and the steps did not move. Put `main`'s SVG back (`a9db286e`) and drop
 * `chrome.north`, and this body reproduces every old digest; the new ones are this body on the branch.
 *
 * Re-measured for AL5 (a wall-thickness figure keeps off the room labels): its 14 rows (the
 * `stairLawDigest` tables, `rectilinear-rooms`, `double-door`, `open-crossing`, `import-module-lets`
 * and `./while-byte-identity-baseline.ts`). The "200" figure that stood in the boardroom over the
 * kitchenette's name is written on the next-longest 200 run, the south wall, into the open-plan
 * floor: exactly its four SVG nodes moved (the dimension line, its two ticks and the number), and
 * the one `W_ANNOTATION_OVERLAP` report about it is gone from `lint()` under both profiles (a
 * drafting rule, ADR 0032 §4); `describe()`, the diagnostics and the steps did not move. The fixture's
 * header comment was reworded at the same byte length, so every span stays put, and `main`'s
 * compiler (`0c44a140`) on the edited fixture gives the old digests exactly. Put `main`'s drawing
 * (every page's SVG and Scene) and its `lint()` back into the branch's payload and each old digest
 * is reproduced; the drawing alone reproduces none, which is the lint's one report. A per-payload
 * sweep of 569 corpus rows (SVG per storey, the circulation overlay, `compile().diagnostics`,
 * `describe()`, `lint()` under both profiles) of a `git archive` of `main` against the branch moved
 * this plan alone, and a planted edit moved one more.
 *
 * Re-taken for AL4 (an uncatalogued word's label stays inside its piece), the same 14 rows, in two
 * steps. First the FIXTURE: the store's two `filing_cabinet`s became a `shelving` "IT Rack" and a
 * `cabinet` "Supplies" on their footprints, and a 300 mm `screen` "Display" and a tall `coat_stand`
 * "Coats" were added at the end (after every room, door and window, so no span moves). On `main`'s
 * compiler (`48334285`) the edited plan already draws, describes and lints differently from the old
 * one for that alone (the four pieces and their labels, `describe()`'s list, `shelving_5` for
 * `filing_cabinet_5` in two reports); the room names and the "200" figure stand where they stood.
 * Then the COMPILER: on the edited plan the branch changes only the drawing ("IT Rack", "Supplies"
 * and "Display" are left out, "Coats" is turned); `describe()`, `lint()` under both profiles, the
 * diagnostics and the steps do not move. Put `main`'s drawing (every page's SVG and Scene) back into
 * the branch's payload and `main`'s digest of the edited plan is reproduced for every row; the new
 * digests are this body on the branch. A per-payload sweep of 570 corpus rows (SVG per storey, the
 * circulation overlay, `compile().diagnostics`, `describe()`, `lint()` under both profiles), `main`'s
 * compiler against the branch's on the same sources, moved this plan's SVG alone, and a planted
 * change to the upright label moved exactly the 9 sources that draw one.
 *
 * Re-measured for AL3b (a room's label no pass can clear is led to clear floor nearby, ADR 0035),
 * the same 14 rows. The store's and the kitchenette's names, reported over the IT rack and the sink,
 * now stand in the corridor, each joined to its room by a line and a dot (2 texts and 2 tspans out,
 * 4 texts, 2 lines and 2 circles in); and the "200" figure, which card AL5 had moved to the south
 * wall off the kitchenette's name, keeps its first station on the north wall now that the name is
 * gone from it (its line, two ticks and number moved back). Of `lint()` under both profiles the two
 * `W_ANNOTATION_OVERLAP` reports are gone and nothing else moved; `describe()`, the diagnostics and
 * the steps did not move. The fixture's header comment was rewritten at the same byte length, and
 * `main`'s (`e7083747`) compiler gives the old digests on the edited fixture exactly. Put
 * `main`'s drawing (every page's SVG and Scene) and its `lint()` back into this branch's
 * payload and each old digest is reproduced; the drawing alone reproduces none, which is the two
 * reports. A per-payload sweep of 13,664 sources (519 `.arch` files, 411 fences, 8,539 literals, 280 table values, 3,915 fragments) and the 9 runtime-built family rows moved this plan, five audit plans under
 * `test/plans/` (`keep`'s weak-law table pins them), `min-clear-joins` and `agent-ux-prefinish`, three test literals and the two plans `test/label-leaders.test.ts` pins for the red team's cases, and `rendered-theme`'s `inline:every-family-unscaled` (one label placed again, its report gone; re-pinned, main's drawing and `lint()` reproduce the old digest), and nothing else.
 *
 * Re-measured for AL3w (a room's text is read against a symbol at the wider of its estimate and its
 * ink), the same 14 rows. "WC 1" and "WC 2" were wrapped over their basins: "WC" draws 1.67 em of
 * ink against a 1.24 em estimate, so neither the label fit nor the rule saw the basin under it. Now
 * the fit sets each on one line between the pan and the basin: exactly those four texts moved (8
 * SVG elements out, the name's two `<tspan>` lines among them, 4 in); `describe()`, `lint()` under
 * both profiles, the diagnostics and the steps did not move. Put `main`'s drawing (every page's SVG
 * and Scene, `287e19f8`) back into the branch's payload and every old digest is reproduced; the new
 * ones are this body on the branch. A per-payload sweep of 734 corpus rows (379 files and the docs'
 * 355 `arch` fences; SVG per storey, `describe()`, `lint()`), `main`'s compiler against the
 * branch's, moved this plan's SVG alone, and a planted change (the wrap step off) moved 19.
 *
 * Re-measured for E.18 (the leader's dot is read in its own frame, against a slack), the same 14
 * rows (19 tests: `floor-materials` and `slab-clear` read one row several times). The leader step
 * ends a led label's line on the first lattice place whose dot stands wholly on its room's floor and
 * meets no wall's or text's box and no symbol's shape (a symbol's box only gates the shape test); it
 * read the floor as `rectAreaOutside(dot, floor) > 0` in the
 * plan's absolute floats, and the store's first five places, the room's anchor (3750,1500) among
 * them, each read 5.2e-10 mm² off a floor they stand wholly on, so its line ended on the sixth,
 * (3144,894). It now ends on the anchor, and the kitchenette's name moves one lattice pitch east,
 * (6150 → 6756, 3249.32), because the store's new line runs through the box its name had at 6150;
 * the kitchenette's dot stays (6150,894). Exactly those SVG nodes moved (the two lines, the store's
 * dot, the kitchenette's two texts); `describe()`, `lint()` and the diagnostics did not move, and the
 * labels' text-on-text overprints at the width they print are the same nine (all `dims auto`
 * figures) before and after. The drawing is not better for it: the store's new line runs about 339 mm
 * through the store's cabinet symbol (3850,1800–4450,2250), where `main`'s crossed neither the
 * cabinet nor the shelving. The step ranks both lines alike (each crosses a swing or a symbol, the
 * same tier), so it kept the first dot the rule allows: the dot is chosen without regard to the line
 * it forces (backlog E.20). Put `main`'s floor reading back into the branch and every old digest is
 * reproduced; the box and shape readings (the dot meeting a wall's or text's box, or a symbol's shape,
 * also read in its frame) move no row. A per-payload sweep of 1,133 sources (535 `.arch` files and 598 docs fences; SVG per
 * storey, `describe()`, `lint()`) moved this plan's SVG alone, and a planted change (the dot's radius
 * 0.1 → 0.11) moved the 6 that draw a leader.
 *
 * ## `examples/laneway-house.arch` and `eval/goldens/anchor-furniture.arch`: re-measured for AL3w's review
 *
 * After the first red-team round the relocation reads a label at the same width (the wider of its
 * estimate and its ink), so a name whose ink alone stands on a piece is moved at full size rather
 * than shrunk later. In these two plans the bedroom's name, which the relocation now reads wider,
 * moves to clearer floor at the same size: exactly its two texts (name and area figure) moved in each
 * SVG; `describe()`, `lint()` under both profiles, the diagnostics and the steps did not move. Their
 * 26 pinned rows in 25 files (9 distinct digests) were re-measured with each suite's own body, and
 * `keep`'s weak-law table re-taken (3 rows); put the previous head's (`6f928fdc`) drawing back into
 * this payload and each old digest is reproduced. The laneway's PNG
 * golden differs only inside the union of the label's old and new boxes (9,841 pixels, plan x
 * 4410..6306, y 3770..5978) and was re-rendered by the suite's own call; its SVG snapshot and
 * `examples/laneway-house.svg` move by the same two lines. A sweep of 886 rows (379 files, 355 docs
 * fences, 152 more fixture files) moved these two and `test/taste-corpus/r6-bed-in-kitchen.good.arch`
 * (pinned only by `keep`'s weak-law table, re-taken), and nothing else.
 *
 * ## The `frames` rows of the relational-openings and pairwise-walls tables: re-measured for AL3a
 *
 * The relocation now takes its turns in an order read off the plan (`plotOrder`: the anchor on a
 * micrometre grid, then the texts, a room's before a surface's, their sizes, the ring), and an
 * authored label stands in the way from the first turn. Every label placed still claims its box (a
 * release for labels off their floor was tried and ruled out: it left labels printed over each
 * other). Swept: every plan-like source in the repository (13,616: 519 `.arch` files, 411 markdown
 * fences, 8,505 literals in `test/`, 280 values of the plan tables, 3,901 fragments wrapped in a
 * plan), `main` (`db1acefd`) against this branch, per payload. No `.arch` file and no fence moves;
 * of the pinned rows only these two `frames` rows of `test/tables/` do. Each places one unit eight
 * times (four turns, each mirrored) on one sheet, so its text is drawn at 1,227 to 1,610 mm and no
 * label fits its room. Unpinned, two fragments move in SVG: one of the spec-forms test's (no
 * overprint on either tree) and the label oracle's stack of identical coincident rooms, whose labels
 * overprint whatever the order (438 label-on-label overprints on `main`, 402 here).
 *
 * - `openings-between-digests` `frames`: SVG only. Rooms `a` and `b` draw only an area figure, each
 *   wider than its room; one must dodge the other. By element order `a` stayed and `b` dodged; by the
 *   plan's order (both at one height) the one further left goes first and stays, so in the copies
 *   `m0` and `r180` `b` stays and `a` dodges, by the same offset. Main's SVG in the branch's payload
 *   reproduces the old digest. Overprints 0 on both trees.
 * - `wall-between-around-digests` `frames`: SVG and `lint()`. Five labels in four copies are placed
 *   again: room `C` in `r90` and `m270`, `A` and `B` in `r180`, `B` in `m180`. Four
 *   `W_ANNOTATION_OVERLAP` reports are worded for that, their `hints` with them (40 before and
 *   after, same codes and spans): two on `C`, now its name and area figure over a wall and off the room, no swing; two on
 *   `B`, now its area figure over a wall, no swing. Main's SVG and `lint()` in the branch's payload
 *   reproduce the old digest; its SVG alone does not. Label-on-label overprints 6 on `main`, 2 here,
 *   none new.
 *
 * `describe()` and the diagnostics did not move in either.
 *
 * ## SR.15: a wrapped room name keeps its space in the SVG text — SVG only, every wrapped plan
 *
 * A name drawn on several lines (`block`) now carries the spaces its break removed between its
 * `<tspan x y>` lines, each run in a `<tspan font-size="0" xml:space="preserve">` (`src/backends/svg.ts`),
 * so the `<text>` reads "Accessible WC", not "AccessibleWC". Nothing else is drawn differently: the
 * separator has no advance, so every glyph stands where it stood (Chrome's per-character positions
 * and a full-page screenshot, and resvg's PNG at two scales, identical with and without the
 * separators on the wrapped examples). `npm run digest:preview` on the branch moved 201 rows in 27
 * files (45 distinct digests; `floor-materials` and `slab-clear` read one row several times) and
 * `keep`'s weak-law table 33 rows, over 14 pinned plans: `examples/` `classroom-block`, `clinic`,
 * `library`, `practice-office`, `remodel`; `eval/goldens/` `core-and-shell`, `three-bed-2bath`,
 * `two-bed-hall`; `eval/fidelity-plans/wide-doorways.{faithful,laundered}`;
 * `test/fixtures/dense-office`, `test/fixtures/star30`; `test/recovery-corpus/clinic`; and the
 * `floor-words-as-names` literal (plus the K1 table's defect-corpus, audit and taste plans). The
 * swap-back: the branch with every separator stripped from each text it serialises (main's drawing
 * back, through the new code) reproduces every old row, K1 included: 0 moved, 0 failed over the same
 * 51 files and 4,791 tests. Each row was then re-pinned to the branch's digest, and the K1 table
 * re-taken by its generator. `describe()`, `lint()`, the diagnostics, the steps and the work counts
 * are in those payloads and did not move.
 *
 * ## ARC-W1: a door, window or opening on an arc is drawn on the curve — opening ink only
 *
 * A window on an `arc` segment was drawn straight along the tangent at its centre; it is now drawn
 * with concentric arcs and radial jambs on the joinery's own cut (`arcOpeningSpan`,
 * `src/geometry/arc.ts`), a hinged or `double` door's leaves are DRAWN hung on the cut's jambs (the
 * model's swing, `doorSwing`, is unchanged), and a door's or cased opening's (unpainted) cover is the
 * cut's annular sector. The annotation passes read main's footprint of such an opening (the tangent
 * drawing and the model's leaves, `ElementDef.annotationFootprint`, swapped in for those passes and the
 * drawing put back after them), so no label, tag or leader moves. `npm run digest:preview` on the
 * branch (main `a0f85ebf`) moved 125 rows in 28
 * files (27 distinct digests) and `keep`'s weak-law table 9 rows, over exactly the plans with an
 * opening on an arc: `examples/` `aquarium`, `hexagon-pavilion`, `hillside-villa`, `library`; the
 * `inline:window-placed-and-curved` row of the window-kinds law; and (K1 only) the four
 * `test/defect-corpus/annotation-collisions/radius-over-*` plans and
 * `test/plans/plan-soundness/repro/gallery-bench-pinch.arch`. The swap-back, element by element: the
 * branch's own compile, with ONLY `main`'s window, door and opening nodes put back into its Scene (every
 * other node the branch's own, each equal to `main`'s) and drawn by the branch's own renderer,
 * reproduces all 27 old digests through the tests' own bodies; the branch's own opening ink does not.
 * A per-payload sweep of the corpus moved `describe()`, `lint()` (default and
 * `accessibility-advisory`) and `compile().diagnostics` on no plan but the `E_DOOR_KIND_CURVED`
 * example fence of `docs/error-codes.md` (its hint reworded), which no digest pins. Each row was then
 * re-pinned to the branch's digest, and the K1 table re-taken by its generator.
 *
 * ## SR7.34: a plain `legend` lists no fixture symbol — drawing, and the sheet-fit verdicts (SR-D10)
 *
 * A plain `legend` lists the hatches, the wall status rows and the window kinds; `legend all` keeps the
 * fixture rows, byte-identical to the old `legend` (`test/legend-all-byte-identity.test.ts`). The shorter
 * table moves the SVG (and DXF) of every plan that writes `legend` and places a piece with a symbol.
 * `npm run digest:preview` on the branch merged with main `9db74100` moved 346 rows in 25 files (84
 * distinct digests), `keep`'s weak-law table 10 rows and the work-count table's `drawUnits` on nine
 * examples, every row a plan that writes `legend`. With the card's twelve `src/` files put back to main,
 * all 346 rows return to their old digests and both tables to main's. A per-payload sweep of 1,185 corpus
 * plans (every `.arch` file and `arch` fence of the repository) moved the SVG of 38, `lint()` (both
 * profiles) of none, and `describe()` and `compile().diagnostics` of one:
 * `test/recovery-corpus/materials.arch`, the frozen copy of an older `materials` on `paper A3 landscape`
 * at `1:50`. Its fixture rows had made the table band deep enough that the building overflowed the
 * drawing area; with the plain legend it fits, so its `sheet.fits` turns true, `sheet.drawing_fits` drops
 * and its `W_SCALE_OVERFLOW` (the "one deliberate warning" its header comment still describes) is gone.
 * The sheet-fit verdicts measure what the sheet draws, and owner ruling SR-D10 (2026-12-05;
 * `docs/agents/iron-laws.md`) lets a drawing change move them, as the drafting-layer lint rules may. The
 * recovery corpus is never edited (`test/parser-recovery-metric.test.ts`), so its header stays as frozen;
 * no digest pins that file.
 *
 * ## SR7.37: a label knocks its floor or ground hatch out; an opening tag is filled — drawing only
 *
 * Two changes, both in what is drawn. (1) A floor-pass hatch (a room's `floor` pattern, an `outdoor`
 * surface's hatch) that a label stands in is drawn through its own `<mask>`, black round each line of
 * those labels (`src/backends/svg.ts`): an SVG-only change, a `<mask>` in `defs` and a `mask` attribute on
 * the hatch, with no Scene node or field. (2) An opening tag's circle or box is filled with the theme's
 * `bg` instead of `none` (`src/opening-schedule.ts`): the SVG's `fill` and the Scene node's `paint.fill`,
 * so a law that hashes the Scene moves by it too. `npm run digest:preview` on the branch (main
 * `e01c672b`) moved 268 rows in 29 files (72 distinct digests: 26 by the tag fill alone, 34 by the mask
 * alone, 12 by both, each row's comment says which) and `keep`'s weak-law table 9 rows. Measured split:
 * with `src/backends/svg.ts` alone put back to `main`, the 139 rows the tag fill moves still move and no
 * other; with both files put back, 0 rows move and 0 fail over the same 53 files and 5,129 tests. A
 * per-payload sweep of 1,026 corpus plans (`examples/` with `lib`, `test/fixtures`,
 * `test/recovery-corpus`, `eval/`, `test/defect-corpus`, `test/plans`, `test/taste-corpus` and every
 * `arch` fence of `docs/`, README and spec) moved the SVG of 43 and the circulation overlay of 41, every
 * changed line a `defs` line gaining masks, a hatch gaining its `mask` attribute or a tag fill (the same
 * number of drawn elements outside `defs`), and moved `describe()`, `lint()` (default and
 * `accessibility-advisory`) and `compile().diagnostics` on none. (A first version painted a stroke halo
 * on the label pass, which erased wall faces; it was reverted and every row re-taken from `main`.)
 * Re-measured once more when the mask ids became the drawing's own (review of #1135, round 1:
 * `<prefix>-knockout-<hash>-<n>` in place of `knockout-<n>`): `digest:preview` moved 153 rows, exactly the 46
 * digests marked `label mask` or `tag fill and label mask` and none marked `tag fill`; the sweep again moved no
 * `describe()`, `lint()` or diagnostics payload.
 *
 * ## SR7.32: a `status new` wall is drawn solid in the wall pen — the walls' fill and the legend only
 *
 * A `status new` wall's fill is one solid region in the wall pen (its own joinery group in the standing
 * walls' call, lowered after them), its material gets no hatch or legend row, and the legend adds a
 * `new` row; the sheet fit reserves that row. `npm run digest:preview` on the branch merged with main
 * `660e48c4` moved 37 rows in 27 files (11 distinct digests) and one row of `keep`'s weak-law table,
 * over exactly the two pinned plans that write `status new`: `examples/remodel.arch` (its legend gains
 * the row, so its page is one row taller) and `examples/showcase/renovation.arch`, whose notes and
 * header comment were also reworded for the new drawing (existing walls hatched, new walls solid;
 * this moved its SVG and, by spans alone, +23 bytes uniformly, its `accessibility-advisory` lint).
 * The knock-out: the branch with `isNewWork` returning false (no wall takes the solid fill, no list
 * drops a material, no wall is re-ordered) and main's `renovation.arch` reproduces every old row over
 * those 27 files and K1's. A per-payload sweep of 1,026 corpus plans against a `git archive` of main
 * moved `describe()`, `lint()` (default) and `compile().diagnostics` on no plan; SVG, DXF and the
 * circulation overlay moved on those two plans and the wall-status fence of `docs/whats-new.md`, the
 * only other drawn plan that writes `status new`. Each row was re-pinned to the branch's digest, and
 * the K1 table re-taken by its generator.
 *
 * Review round 1 of #1136: a junction of a new and an existing wall goes by geometry
 * (`remodelJoints`: the wall that runs through a T owns it, in-line walls each draw their own
 * length) instead of drawing every new wall after the existing ones. Over the corpus it moved
 * `renovation` alone (its blocked-up door now drawn 7350 to 8150, jamb to jamb; SVG, DXF and overlay
 * only); `remodel`'s new wall ends in a wall that runs through, as before, so its drawing held.
 * `remodel`'s header comment was reworded at the same byte length, which moved the two rows that
 * hash its text (the clause-order AST digest and `finish`'s echoed source) and nothing else: with
 * the old line put back, both reproduce. 4 rows in 3 files re-pinned.
 *
 * ## SR7.1 + SR7.38: `dims auto` dimensions the building, not the site — drawing only
 *
 * Three changes to what `dims auto` draws (`src/scene-build.ts`, `src/facade.ts`). (1) SR7.1: every chain stands
 * one slot off the building's outer face; a facade with `outdoor` ground beyond it no longer pushes its stack past
 * the furthest ground (the old `groundStandoff`). (2) SR7.1: `dims auto walls` adds a walls chain on each facade
 * (no corpus plan uses `walls`). (3) SR7.38: a thickness figure on an exterior wall whose facade carries no chain
 * is written outside the wall instead of on the room's floor. `npm run digest:preview` on the branch (main
 * `660e48c4`) moved 183 rows in 31 files (45 distinct digests), and `keep`'s weak-law table 19 rows. Each row's
 * comment says which change moved it, measured: a second run with (3) switched off moved exactly the rows marked
 * `SR7.1` (to the same digests) and the `SR7.1+SR7.38` rows (to other digests), and none marked `SR7.38`.
 *
 * Review round 1 of #1138, M2: with its chain beside the house, `examples/garden-house.arch`'s overall figure
 * `17300` stood over a sun lounger on the deck (`W_ANNOTATION_OVERLAP`). The renderer is right (a chain belongs at
 * the building) and the plan was wrong (its loungers stood in the dimension band), so the two loungers now lie along
 * the deck's south edge (`size 1900x700` at y 15750) and the plan lints clean, as on main. That moved garden-house's
 * rows once more: 42 rows in 29 files (14 distinct digests), each marked `plan fix: lounger moved out of the dims
 * band (SR7.1 review M2)`, and its K1 row. A per-payload sweep of the 1,026 corpus plans against `main` `d8931dec`
 * then moved the drawing of 22 plan files (27 sheets; 14 files and 15 sheets by (1) alone, 10 files and 14 sheets
 * by (3), two files by both), every one a `dims auto` plan, and no plan without `dims auto`; `describe()` and
 * `compile().diagnostics` on none but the two `docs/error-codes.md` fences whose source this change edits (the
 * `W_DIM_THICKNESS_UNPLACED` example gained two windows); and `lint()` on none.
 */

/** SHA-256 over every storey's SVG + `describe()` + `lint()`, measured on `f4548db`. */
export const BASELINE: [string, string][] = [
  ["accessible", "697c11114da0d8d3b16dda0bac1e2492d550b797add8a3fe8799729a4e0b0a4f"],
  ["aquarium", "7d51bde19e19217a89db4b1bda0c1b38c9f47975930cb90e84015c94f65ede06"], // SR7.1n: the south chain's corner witness line at x 60000 starts on the concourse partition's face (y 30100), not the extent line (y 40150) (was e16a3e69); re-measured for PS2.4, see header; PS2.10 dims fixed, see header; PS2.11e, see header; ARC-W1, see header
  ["attached", "ab37b9000bd5ca7cf5f6940241f6b6945e338b207756773a2a9712a525100d72"],
  ["bungalow", "92c55f5e21bef163554462a7590908ef3d26f34a85ad53c26d778de30f3c60b2"], // PS2.11e, see header; CV13 (was ee5c6944): example source edited (chairs added); CV11-examples (was 4fd27a7c): example source edited (hob landings added)
  ["classroom-block", "e2d2d19e7b4d5fe1a52782a59ea7481d6a9d4c8dc5d547777d46aae77ec3629f"], // SR7.37 (was 825ebce1; tag fill); SR.15 (was aabc5d76); added with the example, re-measured for net area, see header; PS2.11e, see header
  ["clinic", "8eabaea85c05a948f9ca88c8b7282a9934fb0fec26d0ad97827c24ec4b0bc241"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 7be33f5b); SR.15 (was 4da5fef9)
  ["corner-cafe", "774f40945565be5d3e635418dfb9a3d355d92a31d9b3c3a77f83321aad0a4c3b"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was cbe4ffdc); added with the example, re-measured for net area, see header; #367, see test/byte-identity-baseline.ts; CV11-examples (was b95b03d2): example source edited (hob landings added)
  ["courtyard-family", "4beaa09ee278ed658d2996858b2815f532aa09cc172668c9c8d249f568e914a1"], // SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 44e75b87); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was 46b9b737); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was b72ef083); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 68a3d13a); SR7.1 (was 125b20a2; chains stand off the building, not the ground); SR7.37 (was 1b3c5eba; label mask); added with the example (RM8.5), see header; CV11-examples (was d51fc40b): example source edited (hob landings added)
  ["courtyard-house", "232671e55ace1238609b512912e2e3553225570d1ebe3f15471fd5e4fcc32487"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 15e2bfb0); re-measured for PS2.4, see header; PS2.11e, see header; CV13 (was b9cd8746): example source edited (chairs added); CV11-examples (was 5bdb37b5): example source edited (hob landings added)
  ["furnished-flat", "5417f38afd929ffa2a8105bc6734f10d18025def82944a4c8616b2e728513c04"], // PS2.11e, see header; CV11-examples (was 52b8bee1): example source edited (hob landings added)
  ["gallery-l", "7ac8620f4d47923ca075d1e1affb925326e50f520a71bb7b2cb2107375b4816d"], // PS2.10 dim fixed, see header; PS2.11e, see header
  ["garden-house", "028e03b9eae763894b3c9ebe87fc288e698ef6a6b9c2e8dae3eefa1af76bfcff"], // SR7.74h: garden-house's patio table and umbrella moved 500 mm east and 400 mm north (was b80766d8); SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was 5ea27590); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 36030e5f); SR7.73: lounger drawn along its length (was bb2b6f66); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was f92cea9f); SR7.2: level 2 draws only a balcony, no ground, so it drops the lot line and its frame (was 4da33d7d); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was cf804d5a); SR7.1 (was 115bb1a2; chains stand off the building, not the ground); SR7.37 (was 750dce03; label mask); re-measured, see header; RM1.3a, see header; RM9.2, see header; CV14: example source edited (stairwell void added) (was b364b3a1); CV11-examples (was dc284c37): example source edited (hob landings added)
  ["garden-loft", "9c1fbeab5c85d45ab2c84fc81826cee281a6c51103d2934ba8e9eb425ef64800"], // PS2.11e, see header; CV13 (was 18475d2c): example source edited (chairs added); CV11-examples (was 823ca475): example source edited (hob landings added)
  ["hexagon-pavilion", "29348219f7714f3551c3bf2ef6ea312983f67a491be0094f96eeb4f4e86303f8"], // CV13 (was c9feff36): example source edited (chairs added); ARC-W1, see header
  ["hillside-villa", "25e656454cf9a0198c21875a0449ccb82e5c33f6917597cf4bd4f330d99863c3"], // SR7.76: the island's hob plate stands a pan landing (HOB_LANDING_MM) from its end (was d593f75c); SR7.73: lounger drawn along its length (was 8a4f4f27); SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 870533b6); SR7.1 (was de7fa287; chains stand off the building, not the ground); SR7.37 (was b8c911bb; label mask); re-measured, see header; PS2.11e, see header; RM1.3a, see header; RM9.2, see header; CV14: example source edited (stairwell void added) (was 38fbb6c9); ARC-W1, see header; CV11-examples (was 6fddbc9d): example source edited (hob landings added)
  ["imports", "1dd3e2a269e9d8327022a519ae134984a2a15b3f09cf2ca12494a2cdba1c874d"], // CV11-examples (was 1de644a1): example source edited (hob landings added)
  ["knob-flat", "d180d4c657a402dd09e5f9233967212219b4676e6f22ed03cd117e17ff1e7226"], // added with the example, see header; CV11-examples (was a99858f7): example source edited (hob landings added)
  ["laneway-house", "50a5c5f01c9a51932d89e66b56ca4d66e59ede9367bff3c3aaeda274f6934f1a"], // PS2.11e, see header; CV13 (was 8ede769d): example source edited (chairs added); CV11-examples (was eb03b3f2): example source edited (hob landings added)
  ["library", "da04838e8c322b10da1abfe849fe1fe47f11baadae2f6fa689724fe9ee2d52e8"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was bae79f2f); SR.15 (was 0da11bfe); PS2.11e, see header; ARC-W1, see header; CV11-examples (was 7e12451d): example source edited (hob landings added)
  ["materials", "d04cdf2a6a7557f2df4c15b0567ed684ffcccf44a11b748a36f28f7ecc6a581a"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 26e7ea45)
  ["museum-wing", "9cd492d6f597fc12e2c403466488e66a36b09f035bef9a9eb4bcea1fc164d9ff"],
  ["museum-wings", "951c488f6407e4508660a0d256034f27a0705ae2737f2b61695f4a7668dc4e7b"], // re-measured, see header; PS2.11e, see header
  ["museum", "e62aeec536defd232b4850e2f12b8acc6a37aa4b81830459aa75651560e8e5f2"], // PS2.11e, see header; PS2.74 source edit, see header
  ["one-room", "17b12740d9e290ca59ea17013f89d54c42a3d6907c915db4338416966d988ce0"],
  ["parametric", "71a3a25418add312c9e75fbc196fed30666f88f4c3a6be27d2020949baa76105"],
  ["practice-office", "c062153172e8bb358ff32ec5d50014985ee5aab365d96aa5db001bd8fc733087"], // SR7.37 (was 385f1b8e; tag fill); SR.15 (was c146a7f2); added with the example, re-measured for net area, see header; PS2.11e, see header; PS2.74 source edit, see header; CV11-examples (was 2932ece4): example source edited (hob landings added)
  ["relational", "d498da518d8fd701f3b0d679297f0871dd4b94dfe60853495e6fca3366d10f5b"], // re-measured for PS2.4, see header; PS3.6 source rewrite, see header; PS2.11e, see header; `centreline_at`, see header; CV11-examples (was e159c877): example source edited (hob landings added)
  ["remodel", "a47119ef04256267b545889904825be346b09f07158d2de7090f4b4d94150e30"], // SR7.34: a plain `legend` lists no fixture symbol (`legend all` does), so its LEGEND table lost its fixture rows (was 15010f39); SR7.32 (was febbfe40); SR.15 (was f76c772b); added with the example, see header; `centreline_at`, see header; CV13 (was ac397a1a): example source edited (chairs added); CV11-examples (was 0347857e): example source edited (hob landings added)
  ["sheet-notes", "be47513b51ef26b318b1778a5077676974228f68cbb36709d01b3574441bc954"], // SR7.37 (was 3178042f; tag fill); re-measured, see header
  ["studio", "2b2bd28cebf7ba08012041cb3dabd1976cf9c01355f43dc46ff94aa8cb4a0b05"], // PS2.11e, see header; CV11-examples (was c1b79a49): example source edited (hob landings added)
  ["terrace-row", "91d19e70016635420e64d28446585c1155fea16774c850f973c924fdf2f61dff"], // re-measured, see header; CV08 (was ec839a41): example source edited (sofa turned to face the room); CV11-examples (was 1a7bbcde): example source edited (hob landings added)
  ["themed", "24c18315c2fcc753391aa01a506f69f611f6d9ac8512053981dc8ce75f36f746"], // PS2.11e, see header
  ["tiny-house", "7b990338d411a84b35bb598b85fc88dd9aac0d6ff3185740fe2e9acb4621dce1"], // PS2.11e, see header; CV11-examples (was 8236b2c8): example source edited (hob landings added)
  ["townhouse", "819bd81840a4762e4fff6959dbf3673ebe3e1ecbcdc814c8de58475b01816d33"], // SR7.38 (was 7222530b; thickness figure outside its unchained wall); re-measured, see header; PS2.11e, see header; RM1.3a, see header; RM9.2, see header; CV13 (was 65bb836a): example source edited (chairs added); CV08 (was 374746a1): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was 63c9943b); CV11-examples (was f3904d3f): example source edited (hob landings added)
  ["transit-hall", "84d3e195a6c9ffb9687fbe345b1a902672a024a67a6b8f57b35c1151aba7424e"], // PS2.11e, see header
  ["turning-stair", "f7ccfef9cff69e9a095cdb59ed167f778c1e7caaaa64584394bfe55b704aa049"], // SR7.38 (was dd208e66; thickness figure outside its unchained wall); added with the example, see header; `centreline_at`, see header; RM1.3a, see header; RM1.2a, see header; RM9.2, see header; CV14: example source edited (stairwell void added) (was f14a63c2)
  ["two-bed", "a441aa25d72ea54bdf0266c0338961c73c36d1d48140554173f834c837460918"], // PS3.6 source rewrite, see header; PS2.11e, see header; `centreline_at`, see header; CV13 (was 21101fea): example source edited (chairs added); CV11-examples (was 4235a55f): example source edited (hob landings added)
  ["two-storey", "ca71f67cef11e9bf20cdc40f27d9332a89c2575a5806b671e3ecc8327d9c523a"], // re-measured, see header; RM1.3a, see header; RM1.2a, see header; RM9.2, see header; CV11-examples (was f71d76a6): example source edited (hob landings added)
];

/**
 * The SUMMARY half — `describe()` + `lint()` with the drawing removed.
 *
 * It is blind to the picture, which is what makes it the sharper of the two here: a
 * datum layer has no business moving a drawing, so if this pair ever disagrees — the
 * whole-surface digest moving while this one holds — the change is in the SVG and this
 * file's own claim is what is wrong.
 *
 * The four values shared with `roof-void-byte-identity.test.ts` are the cross-check
 * described in the header.
 */
export const SEMANTIC_BASELINE: [string, string][] = [
  ["accessible", "337d9fc2cd8075fb8c3cacb6511df291e35c5419528e9070e5348a0bc56d6d45"],
  ["aquarium", "323cc760461ca7f9461d99e3cae6d38943e844b31a4308a7830d47cc7d1ae841"], // re-measured for PS2.4, see header; PS2.11e, see header
  ["attached", "ac26cc9877820bd6591a2bb6f2ca6378c9138b5b7a2f1c73d9884c758bacb2dc"],
  ["bungalow", "cd54c7e9af68c1fa969297dc5cd827ff5a88d058f1bfd634021aa64ddacf4602"], // CV13 (was 54cc6ddd): example source edited (chairs added); CV11-examples (was 3460c52b): example source edited (hob landings added)
  ["classroom-block", "b86879c36a9484c05cae6176ef53b20f04886103aa33d4da854d2858aa5c5959"], // added with the example, re-measured for net area, see header; PS2.11e, see header
  ["clinic", "c01524dcae509c38f6eae88980c9ba715efe947991247b5494bbd51cc57e6381"],
  ["corner-cafe", "4c5872aff341f803f9c5f7150c1786c754854acddffea0f328ef5a70257feb69"], // added with the example, re-measured for net area, see header; CV11-examples (was 602c1cc6): example source edited (hob landings added)
  ["courtyard-family", "7750899639bf8d04b7d40779a01fc4a9ff065f45bef6d11c6a13d6c46cb4d428"], // SR7.74h: courtyard-family's patio 500 mm deeper, pergola 2800x2000, fire pit and chairs moved west (was 19003ed6); SR7.74a: courtyard-family's garden pieces moved off the overall chain (pergola 3000x2000) (was b5b8fc16); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 19003ed6); added with the example (RM8.5), see header; CV11-examples (was 9ef08f2e): example source edited (hob landings added)
  ["courtyard-house", "5f6ce69e037ea0a581777070b22f634a5512742749c77096df3a3c9506763ba5"], // re-measured for PS2.4, see header; CV13 (was cbbeb130): example source edited (chairs added); CV11-examples (was 7bd900ef): example source edited (hob landings added)
  ["furnished-flat", "86466c8f99ed79d6c9a91caa4fb262ef7da9da538783030ba710505f50b839e7"], // CV11-examples (was d4f5194c): example source edited (hob landings added)
  ["gallery-l", "5dec4904ac00c1d5a20747336ec0acaa4b6682f40b02008aad554ccfa87f0025"], // PS2.11e, see header
  ["garden-house", "8c30b429cb6440ef15e7d1042f52c60c21202d0307c8f98393232605d34ef1ad"], // SR7.74a: garden-house's patio table and umbrella moved off the overall chain (was d1b11b38); SR7.74: lint() also reads a `dims auto` chain's dimension line (W_ANNOTATION_OVERLAP); SVG and describe() unchanged (was 8c30b429); SR7.73: lounger drawn along its length (was aef35ca4); plan fix: lounger moved out of the dims band (SR7.1 review M2) (was 60159b14); SR7.1 (was aef35ca4; chains stand off the building, not the ground); re-measured, see header; RM1.3a, see header; RM9.2, see header; CV14: example source edited (stairwell void added) (was 17d99286); CV11-examples (was 8a7d9bce): example source edited (hob landings added)
  ["garden-loft", "5a31af33f99ed077793aa9565aa63b5816b72ecfbd8cd96015a9a952e1b0a470"], // CV13 (was d37d7f67): example source edited (chairs added); CV11-examples (was 47894469): example source edited (hob landings added)
  ["hexagon-pavilion", "4380bb63e797b577f2678fff1d699a24b20e7eeca9297beb3d3960e1189e51a9"], // CV13 (was 435b9fb0): example source edited (chairs added)
  ["hillside-villa", "8fff97e19c6d417026aa16d0dc1eb24d503e2bb1c3789b4ddd2ee12cb13d884d"], // SR7.73: lounger drawn along its length (was ef680fdd); re-measured, see header; PS2.11e, see header; RM1.3a, see header; RM9.2, see header; CV14: example source edited (stairwell void added) (was 3e74b76a); CV11-examples (was 3400f557): example source edited (hob landings added)
  ["imports", "c1fa35622a900476d8a3b5f2768ac9bbddda17c6a5e26ace2b6bf9df005d75c9"], // CV11-examples (was 85b77c3f): example source edited (hob landings added)
  ["knob-flat", "03dc21e3e07bdb11f19b5e7e921adb9792f7d6bd274c27fd3381f28fccaa2778"], // added with the example, see header; CV11-examples (was 0649d38e): example source edited (hob landings added)
  ["laneway-house", "2a39a820248883d090b38472ec9821a0aef85ae7d38c0861dce24f847ddc9b38"], // CV13 (was 55f68cc6): example source edited (chairs added); CV11-examples (was 505ec5dc): example source edited (hob landings added)
  ["library", "61cd7e3a20175381dd95f3e323fa9aa2d6d9264a91f6bf0e9a8ebb3fdfe379b7"], // PS2.11e, see header; CV11-examples (was bb9953f9): example source edited (hob landings added)
  ["materials", "076c820e1a3ec44538143118ff196db360fcbe6cf12a34b436c607cee8bd82b6"],
  ["museum-wing", "e185d55c240c1c3df463aed1665aec2b33159838277d65d2246e984bd58aed1b"],
  ["museum-wings", "78c6d81ace5c9aed14cbf82c965e5f0ff63d769ee6706114fe10ac0812005058"], // re-measured, see header; PS2.11e, see header
  ["museum", "e01a7d9b9b26ed3d22f200ad386bd49235253b61cdc83fde90743e0df4575eeb"], // PS2.11e, see header
  ["one-room", "48eb98086894551bb9dddcab954a4e3f3d5a532158da11e38fd711134709605a"],
  ["parametric", "144703a7cf28e64c70cfc57451525839dd84da0f1d310135750b5d9f532d565a"],
  ["practice-office", "8f409514774f8f57488db1e1147f2a31eeface2fbd2193e3a335ce80ad5b1eba"], // added with the example, re-measured for net area, see header; CV11-examples (was bf39a9a4): example source edited (hob landings added)
  ["relational", "b2f278f745133d91867df43c9c8b1b897116519656611715554a6c792bd2006f"], // re-measured for PS2.4, see header; PS3.6 source rewrite, see header; PS2.11e, see header; `centreline_at`, see header; CV11-examples (was 4589a3ee): example source edited (hob landings added)
  ["remodel", "604515ef74d27fa8403dfd7cb71b431c66e2f1d5c9586656e23e1a58d1c52ad3"], // added with the example, see header; `centreline_at`, see header; CV13 (was b6eba3f1): example source edited (chairs added); CV11-examples (was 98186703): example source edited (hob landings added)
  ["sheet-notes", "148de5f5a58fb9533999df816a742074ec901216e3b9fb78eff338b91633a4b8"], // added with the example, see header
  ["studio", "b37613ed733198eab9c1aca2ef3b9ca6d694a3afd6fa3c16390a89aee1404a4a"], // CV11-examples (was 8ec08c91): example source edited (hob landings added)
  ["terrace-row", "0c6a718e41994d2dd96348ff899c63380b6b06e6c510933b6c86495dbfdf22a8"], // CV08 (was 0c37d23b): example source edited (sofa turned to face the room); CV11-examples (was 816ee27f): example source edited (hob landings added)
  ["themed", "7e222ca408876d502b7e8662d90b695bfa3e8712c855023a6dacc3d21a3bbacd"],
  ["tiny-house", "79d75e8c51f3987f87a3ad85871702e1b1c2dd0170a4eba3fe6fb880c8e93dab"], // PS2.11e, see header; CV11-examples (was 3513ef53): example source edited (hob landings added)
  ["townhouse", "e514a7dfe162419943aafc7acb126e727fbce1eabb5d1096091a41f9d0b434f9"], // re-measured, see header; RM1.3a, see header; RM9.2, see header; CV13 (was 147c8167): example source edited (chairs added); CV08 (was ee07e827): example source edited (sofa turned to face the room); CV14: example source edited (stairwell void added) (was d97b1c02); CV11-examples (was 7e355438): example source edited (hob landings added)
  ["transit-hall", "4092fd0a7d88401cc49781d8021f0863300e8cbe65804d5735a9271a0c6c3eff"], // PS2.11e, see header
  ["turning-stair", "f8bdc06303120e15484b7a570c47f6ae7ce4783e4f93bd8d9e102e1b596f9911"], // added with the example, see header; `centreline_at`, see header; RM1.3a, see header; RM1.2a, see header; RM9.2, see header; CV14: example source edited (stairwell void added) (was 95a95623)
  ["two-bed", "9321189971eca10c27fc7cf5587f6725fc153f44f0c9bbb379427ef77bbfcc4f"], // PS3.6 source rewrite, see header; `centreline_at`, see header; CV13 (was 436fadba): example source edited (chairs added); CV11-examples (was 51c6bbc0): example source edited (hob landings added)
  ["two-storey", "650b0e85349546ce085194a3bc84c54328c6798692f6e042ac87622bea313c29"], // re-measured, see header; RM1.3a, see header; RM1.2a, see header; RM9.2, see header; CV11-examples (was 9ef96f2f): example source edited (hob landings added)
];

/**
 * The shipped examples that AUTHOR the vertical datum — the second half of the corpus.
 *
 * It is a list, not a scan of the sources, on purpose: it is the declared intent, and the
 * corpus tests cross-check it against an actual scan in BOTH directions, so a plan that
 * quietly grows a `height` without being named here fails the no-height group's vacuity
 * guard, and a name here whose plan authors nothing fails its own.
 *
 * Its rows are read differently from the rest by `height-byte-identity.test.ts` and
 * `iso-byte-identity.test.ts`: their `BASELINE`/`SEMANTIC_BASELINE` hashes are checked
 * against the plan's height-free derivation (see this file's header), and the plan AS
 * WRITTEN is held to a stronger law that needs no measurement at all — its drawing must
 * equal the derivation's, byte for byte, on every storey.
 *
 * **This list must not be empty.** A corpus split where one side has no members makes the
 * stronger law vacuous, which is the failure this whole restructure exists to avoid; the
 * tests assert it.
 */
export const AUTHORS_HEIGHT: readonly string[] = ["turning-stair", "two-storey"];
