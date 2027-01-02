/**
 * `site { … terrain { tri (x,y,z) (x,y,z) (x,y,z) … } }` (BW15.2, issue #1106): the byte-identity
 * law (design `docs/plans/product-roadmap/design/terrain-and-retaining.md` § 5, law 1).
 *
 * A plan that does not write the field renders, describes and lints exactly as before it existed,
 * with the same `compile().diagnostics` (the field is read by the parser and checked by the
 * resolver, and `terrain` and `tri` are words plans already use as names). The digests below are the
 * whole agent-facing payload ({@link allStoreysDigestWithDiagnostics}: every storey's SVG,
 * `describe()` and `lint()`, plus `compile().diagnostics`), **measured against `src/` at
 * `f1fb3a0cf`** (the main this branch starts from), before any source change, by this suite's own
 * digest body (`test/helpers/byte-identity-digest.ts`) and rows ({@link terrainLawRows}).
 * When measured, all 304 rows this law shares with `retaining-byte-identity.test.ts` equalled that
 * suite's. Both laws read one row now (`test/corpus-digests/whole.ts`), so that is history, not a check.
 *
 * The rows are the corpus (`examples/`, `test/fixtures/`, gerontec's house), every inline plan of
 * `test/tables/*.ts` and this card's own two inline plans (306 rows in all).
 *
 * The sweep was proved able to fail before it was trusted: with the resolver planted to record one
 * extra warning on every resolution, all 306 rows went red. After the change, before that plant,
 * all 306 matched.
 *
 * Why the rows hold: `terrain` is read only as a field of a `site` block, where no plan could write
 * it before, and `tri` only inside it; the resolver checks (and charges) the triangles only when a
 * site has them; nothing is drawn and `describe()` reports nothing of them.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { withoutExpect } from "./helpers/without-expect.js";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { siteBlock } from "../src/site-block.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { TERRAIN_INLINE_ROWS, terrainLawRows } from "./tables/terrain-plans.js";
import { WHOLE } from "./corpus-digests/whole.js";

const API: CompilerApi = { compile, describe: describePlan, lint };
const ROWS = new Map(terrainLawRows().map((r) => [r.name, r.src]));

/** Does a source write the field? Read off the parse: its site block carrying a terrain. */
const writesTheField = (src: string): boolean => {
  const plan = parse(src, BUILTIN_REGISTRY).plan;
  return plan ? siteBlock(plan)?.terrain !== undefined : false;
};

/** Measured at `f1fb3a0cf` (see the header). */
const BASELINE: [string, string][] = WHOLE.rows([
  "examples/accessible.arch",
  "examples/aquarium.arch",
  "examples/attached.arch",
  "examples/bungalow.arch",
  "examples/classroom-block.arch",
  "examples/clinic.arch",
  "examples/corner-cafe.arch",
  "examples/courtyard-family.arch",
  "examples/courtyard-house.arch",
  "examples/furnished-flat.arch",
  "examples/gallery-l.arch",
  "examples/garden-house.arch",
  "examples/garden-loft.arch",
  "examples/hexagon-pavilion.arch",
  "examples/hillside-villa.arch",
  ["examples/imports.arch", WHOLE.of("examples/imports.arch (no world)")],
  "examples/knob-flat.arch",
  "examples/laneway-house.arch",
  "examples/lib/doors.arch",
  "examples/lib/fixtures.arch",
  "examples/lib/furniture.arch",
  "examples/library.arch",
  "examples/materials.arch",
  "examples/museum-wing.arch",
  ["examples/museum-wings.arch", WHOLE.of("examples/museum-wings.arch (no world)")],
  "examples/museum.arch",
  "examples/one-room.arch",
  "examples/parametric.arch",
  "examples/practice-office.arch",
  "examples/relational.arch",
  "examples/remodel.arch",
  "examples/sheet-notes.arch",
  "examples/showcase/cafe-bakery.arch",
  "examples/showcase/city-apartment.arch",
  "examples/showcase/courtyard-home.arch",
  "examples/showcase/drafting-sheets.arch",
  "examples/showcase/drafting-sheets.blueprint.arch",
  "examples/showcase/drafting-sheets.dark.arch",
  "examples/showcase/drafting-sheets.materials.arch",
  "examples/showcase/drafting-sheets.mono.arch",
  "examples/showcase/drafting-sheets.presentation.arch",
  "examples/showcase/drafting-sheets.rendered.arch",
  "examples/showcase/drafting-sheets.theme-from.arch",
  "examples/showcase/drafting-sheets.theme-override.arch",
  "examples/showcase/ferry-terminal.arch",
  "examples/showcase/first-room.arch",
  "examples/showcase/garden-cottage.arch",
  "examples/showcase/garden-courtyard.arch",
  "examples/showcase/health-centre.arch",
  ["examples/showcase/kit-of-parts.arch", WHOLE.of("examples/showcase/kit-of-parts.arch (no world)")],
  "examples/showcase/kit-of-parts.inline.arch",
  "examples/showcase/lib/bathrooms.arch",
  "examples/showcase/lib/furniture-sets.arch",
  "examples/showcase/lib/kitchens.arch",
  "examples/showcase/library-pavilion.arch",
  "examples/showcase/renovation.arch",
  "examples/showcase/riverside-house.arch",
  "examples/showcase/row-houses.arch",
  "examples/showcase/studio-office.arch",
  "examples/studio.arch",
  "examples/terrace-row.arch",
  "examples/themed.arch",
  "examples/tiny-house.arch",
  "examples/townhouse.arch",
  "examples/transit-hall.arch",
  "examples/turning-stair.arch",
  "examples/two-bed.arch",
  "examples/two-storey.arch",
  "test/fixtures/axes-grid.arch",
  "test/fixtures/chain30.arch",
  "test/fixtures/corner-window/corner-window.arch",
  "test/fixtures/dense-bays.arch",
  "test/fixtures/dense-office.arch",
  "test/fixtures/diff-a.arch",
  "test/fixtures/diff-b.arch",
  "test/fixtures/diff-circ-a.arch",
  "test/fixtures/diff-circ-b.arch",
  "test/fixtures/gaps/gaps.arch",
  "test/fixtures/lock-before.arch",
  "test/fixtures/lock-partition-moved.arch",
  "test/fixtures/lock-window-moved.arch",
  "test/fixtures/off-path-bypass.arch",
  "test/fixtures/roof-planes/entry-canopy.arch",
  "test/fixtures/roof-planes/gable-room.arch",
  "test/fixtures/roof-planes/measured-living-room.arch",
  "test/fixtures/schedule-sheet.arch",
  "test/fixtures/section/marks.arch",
  "test/fixtures/shared-grid/shared-grid.arch",
  "test/fixtures/sheet-text/sheet-text.arch",
  "test/fixtures/slab-clear/levels.arch",
  "test/fixtures/slab-clear/single.arch",
  "test/fixtures/star30.arch",
  "test/fixtures/storeys-eaves-overflow.arch",
  "test/fixtures/wall-closure/annex-garage.arch",
  "test/fixtures/wall-closure/annex-porch.arch",
  "test/fixtures/wall-closure/not-boundary-wall.arch",
  "test/fixtures/wall-closure/not-fence.arch",
  "test/fixtures/wall-closure/not-free-standing.arch",
  "test/fixtures/wall-closure/not-garden-wall.arch",
  "test/fixtures/wall-closure/not-parapet.arch",
  "test/fixtures/wall-closure/not-roof-terrace.arch",
  "test/fixtures/wall-closure/open-ring.arch",
  "test/fixtures/window-kinds/window-kinds.arch",
  "test/fixtures/zones-levels.arch",
  "test/fixtures/zones-wings.arch",
  "test/stair-facts-fixtures/haus_winders.arch",
  "inline:retaining-words-as-names",
  "inline:retaining-other-head-clauses",
  "inline:retaining-pairwise-walls",
  "inline:retaining-mirrored-component",
  "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:issue-hybrid]",
  "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:typed-walls]",
  "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:except-slanted]",
  "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:clauses]",
  "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:door-beside-excepted-L]",
  "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:door-positions]",
  "table:helpers/rectilinear-rooms-law#INLINE_ROWS[inline:door-refusals]",
  "table:arc-openings-plans#BAY",
  "table:arc-openings-plans#STRAIGHT_ROWS[inline:every-window-kind-straight]",
  "table:arc-openings-plans#STRAIGHT_ROWS[inline:oblique-wall]",
  "table:arc-openings-plans#STRAIGHT_ROWS[inline:corner-window]",
  "table:arc-openings-plans#STRAIGHT_ROWS[inline:straight-runs-of-a-curved-wall]",
  "table:corner-window-plans#ABSOLUTE",
  "table:corner-window-plans#CORNER",
  "table:corner-window-plans#CORNER_INLINE_ROWS[inline:windows-on-edges]",
  "table:corner-window-plans#CORNER_INLINE_ROWS[inline:windows-at-the-junction]",
  "table:corner-window-plans#CORNER_INLINE_ROWS[inline:the-word-corner]",
  "table:corner-window-plans#CORNER_INLINE_ROWS[inline:open-whole-and-narrow]",
  "table:corner-window-plans#CORNER_INLINE_ROWS[inline:opening-between]",
  "table:corner-window-plans#CORNER_INLINE_ROWS[inline:windows-through-a-frame]",
  [
    "table:datum-ground-plans#DATUM_GROUND_INLINE_ROWS[inline:datum-ground-words-as-names]",
    WHOLE.of("inline:datum-ground-words-as-names"),
  ],
  [
    "table:datum-ground-plans#DATUM_GROUND_INLINE_ROWS[inline:datum-words-in-storeys]",
    WHOLE.of("inline:datum-words-in-storeys"),
  ],
  [
    "table:datum-ground-plans#DATUM_GROUND_INLINE_ROWS[inline:site-and-heights-without-the-forms]",
    WHOLE.of("inline:site-and-heights-without-the-forms"),
  ],
  "table:floor-materials-plans#FLOOR_MATERIALS_INLINE_ROWS[inline:floor-words-as-names]",
  "table:floor-materials-plans#FLOOR_MATERIALS_INLINE_ROWS[inline:floor-old-words-rendered]",
  "table:floor-materials-plans#FLOOR_MATERIALS_INLINE_ROWS[inline:outdoor-old-kinds-rendered]",
  "table:furniture-relations-plans#FURNITURE_RELATION_PLANS[0][1]",
  "table:furniture-relations-plans#FURNITURE_RELATION_PLANS[1][1]",
  "table:furniture-relations-plans#FURNITURE_RELATION_PLANS[2][1]",
  "table:furniture-relations-plans#FURNITURE_RELATION_PLANS[3][1]",
  "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-word-as-names]",
  "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-on-the-next-line]",
  "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-reassigned]",
  "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-0]",
  "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-1]",
  "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-2]",
  "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-3]",
  "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-4]",
  "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-5]",
  "table:gaps-plans#GAPS_INLINE_ROWS[inline:mirror-word-as-names]",
  "table:gaps-plans#GAPS_INLINE_ROWS[inline:mirror-on-the-next-line]",
  "table:gaps-plans#GAPS_INLINE_ROWS[inline:mirror-macro]",
  "table:gaps-plans#GAPS_INLINE_ROWS[inline:mirror-place]",
  "table:gaps-plans#GAPS_INLINE_ROWS[inline:floor-word-as-names]",
  "table:gaps-plans#GAPS_INLINE_ROWS[inline:floor-builtin]",
  "table:gaps-plans#GAPS_INLINE_ROWS[inline:floor-on-the-next-line]",
  "table:gaps-plans#GAPS_INLINE_ROWS[inline:floor-macro]",
  "table:gaps-plans#GAPS_INLINE_ROWS[inline:hatch-list]",
  "table:gaps-plans#GAPS_INLINE_ROWS[inline:overlap-past-the-grid]",
  "table:gaps-plans#GAPS_INLINE_ROWS[inline:overlap-no-grid]",
  "table:open-crossing-plans#FLUSH[0][1]",
  "table:open-crossing-plans#FLUSH[1][1]",
  "table:open-crossing-plans#FLUSH[2][1]",
  "table:open-crossing-plans#FLUSH[3][1]",
  "table:open-crossing-plans#FLUSH[4][1]",
  "table:open-crossing-plans#FLUSH[5][1]",
  "table:open-crossing-plans#FLUSH[6][1]",
  "table:open-crossing-plans#FLUSH[7][1]",
  "table:open-crossing-plans#FLUSH[8][1]",
  "table:open-crossing-plans#FLUSH[9][1]",
  "table:open-crossing-plans#FLUSH[10][1]",
  "table:open-crossing-plans#FOUR_OPEN",
  "table:open-crossing-plans#FOUR_OPEN_PLACED",
  "table:open-crossing-plans#NIB.whole",
  "table:open-crossing-plans#NIB.wholeWritten",
  "table:open-crossing-plans#NIB.narrower",
  "table:open-crossing-plans#NIB.closed",
  "table:open-crossing-plans#NIB.pastTheEdge",
  "table:open-crossing-plans#NIB.byPoint",
  "table:open-crossing-plans#NIB.byPointNarrower",
  "table:open-crossing-plans#NIB.acrossLine",
  "table:open-crossing-plans#NIB.acrossLineNarrower",
  "table:open-crossing-plans#NIB_HOSTS.under",
  "table:open-crossing-plans#NIB_HOSTS.underNarrower",
  "table:open-crossing-plans#NIB_HOSTS.stemAtFreeEnd",
  "table:open-crossing-plans#NIB_HOSTS.stemClear",
  "table:open-crossing-plans#NIB_HOSTS.stemFromFreeEnd",
  "table:open-crossing-plans#NIB_HOSTS.underOpen",
  "table:open-crossing-plans#NIB_HOSTS.stemByPoint",
  "table:open-crossing-plans#NIB_HOSTS.stemByPointOver",
  "table:open-crossing-plans#NIB_HOSTS.stemAtWall",
  "table:open-crossing-plans#NIB_PLACED",
  "table:open-crossing-plans#THREE_OPEN_PLACED",
  "table:open-crossing-plans#UNMOVED[0][1]",
  "table:open-crossing-plans#UNMOVED[1][1]",
  "table:open-crossing-plans#UNMOVED[2][1]",
  "table:open-crossing-plans#UNMOVED[3][1]",
  "table:open-crossing-plans#UNMOVED[4][1]",
  "table:open-crossing-plans#UNMOVED[5][1]",
  "table:open-crossing-plans#UNMOVED[6][1]",
  "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[0][1]",
  "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[1][1]",
  "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[2][1]",
  "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[3][1]",
  "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[4][1]",
  "table:openings-between-plans#OPENINGS_BETWEEN_PLANS[5][1]",
  "table:rectilinear-rooms-plans#COMB_PLAN",
  "table:rectilinear-rooms-plans#INTERLOCKED_PLAN",
  "table:rectilinear-rooms-plans#ISSUE_PLAN",
  "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[1][1]",
  "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[2][1]",
  "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[3][1]",
  "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[6][1]",
  "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[7][1]",
  "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[8][1]",
  "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[9][1]",
  "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[10][1]",
  "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[11][1]",
  "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[12][1]",
  "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[13][1]",
  "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[14][1]",
  "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[15][1]",
  "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[16][1]",
  "table:rectilinear-rooms-plans#RECTILINEAR_PLANS[17][1]",
  "table:segment-select-plans#SEGMENT_SELECT_PLANS[0][1]",
  "table:segment-select-plans#SEGMENT_SELECT_PLANS[1][1]",
  "table:segment-select-plans#SEGMENT_SELECT_PLANS[2][1]",
  "table:segment-select-plans#SEGMENT_SELECT_PLANS[3][1]",
  "table:segment-select-plans#SEGMENT_SELECT_PLANS[4][1]",
  "table:segment-select-plans#SEGMENT_SELECT_PLANS[5][1]",
  [
    "table:setting-repeated-plans#SETTING_REPEATED_INLINE_ROWS[inline:every-setting-once]",
    WHOLE.of("inline:every-setting-once"),
  ],
  [
    "table:setting-repeated-plans#SETTING_REPEATED_INLINE_ROWS[inline:datum-and-theme-from-once]",
    WHOLE.of("inline:datum-and-theme-from-once"),
  ],
  "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-the-word-as-a-name]",
  "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-a-room-named-axis]",
  "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-at-axis-the-binding]",
  "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-at-axis-the-datum]",
  "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-at-axis-unknown]",
  "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-keep-on-a-wall]",
  "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-keep-a-column-aligned]",
  "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-keep-a-column-fixed]",
  "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-keep-a-room]",
  "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-keep-unknown-label]",
  "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-two-storeys]",
  "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-two-storeys-one-value]",
  "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-a-placed-wall]",
  "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-a-datum-too-early]",
  "table:shared-grid-plans#GRID_INLINE_ROWS[inline:grid-a-datum-in-a-function]",
  "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-word-as-names]",
  "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-macro]",
  "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:every-table]",
  "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:fractional-sites]",
  "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:curve-call-outs]",
  "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-0]",
  "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-1]",
  "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-2]",
  "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-3]",
  "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-4]",
  "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-in-a-level-0]",
  "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-in-a-level-1]",
  "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-in-a-level-2]",
  [
    "table:site-datum-plans#SITE_DATUM_INLINE_ROWS[inline:site-datum-words-as-names]",
    WHOLE.of("inline:site-datum-words-as-names"),
  ],
  [
    "table:site-datum-plans#SITE_DATUM_INLINE_ROWS[inline:site-datum-level-and-ground]",
    WHOLE.of("inline:site-datum-level-and-ground"),
  ],
  [
    "table:site-datum-plans#SITE_DATUM_INLINE_ROWS[inline:site-datum-no-street]",
    WHOLE.of("inline:site-datum-no-street"),
  ],
  [
    "table:site-street-optional-plans#SITE_STREET_INLINE_ROWS[inline:site-street-rule-fires]",
    WHOLE.of("inline:site-street-rule-fires"),
  ],
  [
    "table:site-street-optional-plans#SITE_STREET_INLINE_ROWS[inline:site-street-south-turned]",
    WHOLE.of("inline:site-street-south-turned"),
  ],
  [
    "table:site-street-optional-plans#SITE_STREET_INLINE_ROWS[inline:site-every-field-storeys]",
    WHOLE.of("inline:site-every-field-storeys"),
  ],
  "table:slab-clear-plans#SLAB_CLEAR_INLINE_ROWS[inline:slab-clear-words-as-names]",
  "table:slab-clear-plans#SLAB_CLEAR_INLINE_ROWS[inline:section-words-as-names]",
  "table:slab-clear-plans#SLAB_CLEAR_INLINE_ROWS[inline:slab-clear-macro-after-height]",
  "table:slab-clear-plans#SLAB_CLEAR_INLINE_ROWS[inline:slab-clear-storeys-without]",
  "table:swing-building-plans#SWING_BUILDING_PLANS[0][1]",
  "table:swing-building-plans#SWING_BUILDING_PLANS[1][1]",
  "table:swing-building-plans#SWING_BUILDING_PLANS[2][1]",
  "table:swing-building-plans#SWING_BUILDING_PLANS[3][1]",
  "table:swing-building-plans#SWING_BUILDING_PLANS[4][1]",
  "table:swing-building-plans#SWING_BUILDING_PLANS[5][1]",
  "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-rectangles]",
  // RM9.780: the shared WHOLE row assigns w3 to room a by overlap even with its centre outside.
  "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-placed]",
  "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-in-tiling]",
  "table:void-rail-plans#VOID_INLINE_ROWS[inline:balcony-rails]",
  "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-words-as-names]",
  "table:void-rail-plans#VOID_INLINE_ROWS[inline:void-refusals]",
  "table:void-rail-plans#VOID_INLINE_ROWS[inline:outdoor-polygon-and-rail-refusals]",
  "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[0][1]",
  "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[1][1]",
  "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[2][1]",
  "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[3][1]",
  "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[4][1]",
  "table:wall-between-around-plans#WALL_BETWEEN_AROUND_PLANS[5][1]",
  "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[4][1]",
  "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[5][1]",
  "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[6][1]",
  "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[7][1]",
  "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[8][1]",
  "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[9][1]",
  "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[10][1]",
  "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[11][1]",
  "table:walls-from-rooms-plans#WALLS_FROM_ROOMS_PLANS[12][1]",
  "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-words-as-names]",
  "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-every-path]",
  "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-placed-and-curved]",
  "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:door-every-older-kind]",
  "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:door-sliding-mirrored]",
  "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:balcony-windows]",
  "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:door-narrow-and-double]",
  "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-refusals]",
  "table:window-kinds-plans#WINDOW_INLINE_ROWS[inline:window-parse-refusal]",
  // RM9.909 (was 490b8858). W_BOUNDARY_NO_WALL measures to end-wall faces.
  ["inline:terrain-words-as-names", "c66f2c77f6d91515094573e75ccd8462122cc5470d2cf20a53f3409a077319bc"],
  ["inline:terrain-site-without-street", "648648555485fe8ffa273d9752527435a5e8ec1466d531da4263f2df46eab723"], // RM9.510: a free wall end stops on its last point (was abcbb2b5).
]);

suite("`site { … terrain { … } }` — the byte-identity law", () => {
  it.each([
    [
      "table:gaps-plans#GAPS_INLINE_ROWS[inline:hidden-near-miss-2]",
      "817493ffbe786e673553f91240749e2925069d15247889fdfd920aa23643c6ae",
    ],
    [
      "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-0]",
      "69b501aab6cc09962d3c4a5a04be01f2e2812f9e696ff891d1107321c08fc5ee",
    ],
    [
      "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-1]",
      "69b501aab6cc09962d3c4a5a04be01f2e2812f9e696ff891d1107321c08fc5ee",
    ],
    [
      "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-2]",
      "69b501aab6cc09962d3c4a5a04be01f2e2812f9e696ff891d1107321c08fc5ee",
    ],
    [
      "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-3]",
      "69b501aab6cc09962d3c4a5a04be01f2e2812f9e696ff891d1107321c08fc5ee",
    ],
    [
      "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-4]",
      "69b501aab6cc09962d3c4a5a04be01f2e2812f9e696ff891d1107321c08fc5ee",
    ],
    [
      "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-in-a-level-0]",
      "f7523cfea413edd4d4815493eae3d600d86b0d687c443c61f8e0725b8af103a6",
    ],
    [
      "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-in-a-level-1]",
      "f7523cfea413edd4d4815493eae3d600d86b0d687c443c61f8e0725b8af103a6",
    ],
    [
      "table:sheet-text-plans#SHEET_INLINE_ROWS[inline:sheet-near-miss-in-a-level-2]",
      "f7523cfea413edd4d4815493eae3d600d86b0d687c443c61f8e0725b8af103a6",
    ],
  ])("%s: restores the pre-expect digest", (name, was) => {
    expect(allStoreysDigestWithDiagnostics(withoutExpect(API), ROWS.get(name)!)).toBe(was);
  });

  it.each(BASELINE)(
    "%s: the payload is the one measured before the field existed",
    (row, digest) => {
      const src = ROWS.get(row);
      expect(src).toBeDefined();
      expect(writesTheField(src!)).toBe(false);
      expect(allStoreysDigestWithDiagnostics(API, src!)).toBe(digest);
    },
    30_000,
  );

  it("every row has a digest, and every digest a row", () => {
    const pinned = new Set(BASELINE.map(([row]) => row));
    expect([...ROWS.keys()].filter((row) => !pinned.has(row))).toEqual([]);
    expect([...pinned].filter((row) => !ROWS.has(row))).toEqual([]);
    expect(TERRAIN_INLINE_ROWS.every((r) => pinned.has(r.name))).toBe(true);
  });
});
