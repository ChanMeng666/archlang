/**
 * `site { … datum <mm> "<system>" }` (BW15.1, issue #1106): the byte-identity law (design
 * `docs/plans/product-roadmap/design/terrain-and-retaining.md` § 5, law 1).
 *
 * A plan that does not write the field renders, describes and lints exactly as before it existed,
 * with the same `compile().diagnostics` (the field is read by the parser, and `datum` is a word that
 * already starts `datum level <n>` and names bindings). The digests below are the whole agent-facing
 * payload ({@link allStoreysDigestWithDiagnostics}: every storey's SVG, `describe()` and `lint()`,
 * plus `compile().diagnostics`), **measured against `src/` at `10c3de3dd`** (the main this branch
 * starts from), before any source change, by this suite's own digest body
 * (`test/helpers/byte-identity-digest.ts`) and rows ({@link siteDatumLawRows}). When
 * measured, the row for `examples/accessible.arch` equalled the one `datum-ground-byte-identity.test.ts`
 * held. Both laws read one row now (`test/corpus-digests/whole.ts`), so that is history, not a check.
 *
 * The sweep was proved able to fail before it was trusted: with `describe()` planted to report a
 * `datum_absolute` of 0 on every plan (which opens the `heights` block), 109 of the 112 rows went red.
 * The other three, `examples/imports.arch`, `examples/museum-wings.arch` and
 * `examples/showcase/kit-of-parts.arch`, `import` a module, which this digest body compiles without a
 * world, so they stop at the resolve error and describe nothing.
 *
 * Why the rows hold: `datum` is a field only inside `site { … }`, where no other field starts with
 * it; the `heights` block opens on it only when one is written; nothing is evaluated, so no step is
 * charged.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { siteBlock } from "../src/site-block.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { SITE_DATUM_INLINE_ROWS, siteDatumLawRows } from "./tables/site-datum-plans.js";
import { WHOLE } from "./corpus-digests/whole.js";

const API: CompilerApi = { compile, describe: describePlan, lint };
const ROWS = new Map(siteDatumLawRows().map((r) => [r.name, r.src]));

/** Does a source write the field? Read off the parse. */
const writesTheField = (src: string): boolean => {
  const plan = parse(src, BUILTIN_REGISTRY).plan;
  return plan !== undefined && siteBlock(plan)?.datum !== undefined;
};

/** Measured at `10c3de3dd` (see the header). */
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
  "examples/split-level-house.arch",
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
  "inline:site-datum-words-as-names",
  "inline:site-datum-level-and-ground",
  "inline:site-datum-no-street",
  "inline:datum-ground-words-as-names",
  "inline:datum-words-in-storeys",
  "inline:site-and-heights-without-the-forms",
  "inline:site-street-rule-fires",
  "inline:site-street-south-turned",
  "inline:site-every-field-storeys",
]);

suite("`site datum` — the byte-identity law", () => {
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
    expect(SITE_DATUM_INLINE_ROWS.every((r) => pinned.has(r.name))).toBe(true);
  });
});
