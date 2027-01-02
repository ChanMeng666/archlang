/**
 * `site` without `street` (card BW19, ruling RM-D144 as amended): the byte-identity law.
 *
 * Every plan that compiled before the change writes a `street` in any `site` it has (a `site` with
 * no `street` was `E_SITE_NO_STREET`), and renders, describes and lints exactly as before, with the
 * same `compile().diagnostics`. The digests below are the whole agent-facing payload
 * ({@link allStoreysDigestWithDiagnostics}: every storey's SVG, `describe()` and `lint()`, plus
 * `compile().diagnostics`), **measured against `src/` at `dc5ef61a`** (the `main` this branch starts
 * from), that tree extracted by `git archive` and handed this suite's own digest body
 * (`test/helpers/byte-identity-digest.ts`) and rows (`test/tables/site-street-optional-plans.ts`),
 * never a rebuilt working tree. The rows are every plan of `examples/`, `examples/showcase/`,
 * `test/fixtures/` and `test/stair-facts-fixtures/`, the `test/main-entrance-fixtures/` plans that
 * write a `site` (the street-side door this change re-routes), and {@link SITE_STREET_INLINE_ROWS}:
 * the orientation rule firing, a southern hemisphere under a turned `north`, and a `site` with every
 * field on a storey plan. None moved. When measured, the rows for
 * `examples/accessible.arch`, `test/fixtures/zones-levels.arch` and
 * `test/stair-facts-fixtures/haus_winders.arch` equalled the ones `datum-ground-byte-identity.test.ts`
 * held. Both laws read one row now (`test/corpus-digests/whole.ts`), so that is history, not a check.
 *
 * The sweep was proved able to fail before it was trusted: with `deriveSite` planted to return no
 * name, the 32 rows that write a `site` went red (`describe().site` lost its names, and the main
 * entrance and the orientation rule their street); the other 57 write none.
 *
 * Why the rows hold: a block with a `street` parses to the same `SiteNode` as before, in the same
 * field; a block without one is a separate `siteWithoutStreet` that no row writes, and every reader
 * that learnt of it reads `site` first, unchanged.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { SITE_STREET_INLINE_ROWS } from "./tables/site-street-optional-plans.js";
import { WHOLE } from "./corpus-digests/whole.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** The source of a row: a file under the root, or an inline table row. */
const sourceOf = (row: string): string =>
  row.startsWith("inline:")
    ? SITE_STREET_INLINE_ROWS.find((r) => r.name === row)!.src
    : readFileSync(join(ROOT, row), "utf8");

/** Does a source write a `site` with no `street`? Read off the parse. */
const writesTheForm = (src: string): boolean => parse(src, BUILTIN_REGISTRY).plan?.siteWithoutStreet !== undefined;

/** Measured at `dc5ef61a` (see the header). */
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
  "examples/studio.arch",
  "examples/terrace-row.arch",
  "examples/themed.arch",
  "examples/tiny-house.arch",
  "examples/townhouse.arch",
  "examples/transit-hall.arch",
  "examples/turning-stair.arch",
  "examples/two-bed.arch",
  "examples/two-storey.arch",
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
  "examples/showcase/first-room.arch",
  "examples/showcase/garden-cottage.arch",
  "examples/showcase/garden-courtyard.arch",
  "examples/showcase/health-centre.arch",
  ["examples/showcase/kit-of-parts.arch", WHOLE.of("examples/showcase/kit-of-parts.arch (no world)")],
  "examples/showcase/kit-of-parts.inline.arch",
  "examples/showcase/library-pavilion.arch",
  "examples/showcase/renovation.arch",
  "examples/showcase/riverside-house.arch",
  "examples/showcase/row-houses.arch",
  "examples/showcase/studio-office.arch",
  "test/fixtures/axes-grid.arch",
  "test/fixtures/chain30.arch",
  "test/fixtures/dense-bays.arch",
  "test/fixtures/dense-office.arch",
  "test/fixtures/diff-a.arch",
  "test/fixtures/diff-b.arch",
  "test/fixtures/diff-circ-a.arch",
  "test/fixtures/diff-circ-b.arch",
  "test/fixtures/lock-before.arch",
  "test/fixtures/lock-partition-moved.arch",
  "test/fixtures/lock-window-moved.arch",
  "test/fixtures/off-path-bypass.arch",
  "test/fixtures/schedule-sheet.arch",
  "test/fixtures/star30.arch",
  "test/fixtures/storeys-eaves-overflow.arch",
  "test/fixtures/zones-levels.arch",
  "test/fixtures/zones-wings.arch",
  "test/stair-facts-fixtures/haus_winders.arch",
  // net room stamps and basis note (was dd5572de)
  // RM-D488: `detourRatio` counts from the door's inner wall face (was d3001a5a).
  ["test/main-entrance-fixtures/c1-courtyard.arch", "a66fcb9b704709ec93079fef953c594250abf173de810f36f58dbf794ca9c6fc"], // RM9.949 (was d3001a5a)
  // net room stamps and basis note (was 359f45f8)
  [
    "test/main-entrance-fixtures/d1-chamfer-rot.arch",
    // RM9.820: overall size rounded to 0.01 mm (was 4c42a5d1).
    // RM-D488: `detourRatio` counts from the door's inner wall face (was 4c42a5d1).
    "6139b174693ca7059f81700d2ae3bd6e3ecd28ddbf984e2e48e29b7504780465",
  ],
  // net room stamps and basis note (was 583a95fa)
  // RM9.820: overall size rounded to 0.01 mm (was dfebef00).
  // RM-D488: `detourRatio` counts from the door's inner wall face (was dfebef00).
  ["test/main-entrance-fixtures/d1-chamfer.arch", "0a24ac23ff68164d3a91075b9ce69e5604706f1f1d38129611adc2fe1441e9eb"],
  // net room stamps and basis note (was 44a3536b)
  // RM9.718 (was 299e43ef). W_HABITABLE_NO_WINDOW hint only.
  [
    "test/main-entrance-fixtures/n3-street-bedroom.arch",
    // RM9.905 (was 0ce9bd0f). W_HABITABLE_NO_WINDOW hint only.
    "ab1ff11571373513ef05cb5b9d3c52990fe5e02d2f05db65dbe28014e9204359", // RM9.949 (was 0ce9bd0f): a sliding door is read by its one moving panel, or the example door changed
  ],
  // net room stamps and basis note (was b70663aa)
  [
    "test/main-entrance-fixtures/p2-side-front.arch",
    "8baa79bf931ee8eddccee56d393371a6e4d37764bbec9000f63c5dd768dc6bf2",
  ],
  // net room stamps and basis note (was 54b03199)
  [
    "test/main-entrance-fixtures/p3-street-slider.arch",
    // RM-D488: `detourRatio` counts from the door's inner wall face (was b1732eb2).
    "4d405dd0e62bbb361b46c1de3814e65d5f251a11c7da05605408377d951a303d", // RM9.949 (was b1732eb2)
  ],
  // net room stamps and basis note (was 81b667ab)
  // RM9.551: lint hints name a change that was tried (was 0b4e6819). RM9.552: door hints offer only what fits (was e34c8dd6).
  [
    "test/main-entrance-fixtures/q5b-street-service-sofa.arch",
    "965615a02959aa6f0add7ce32d355bb5a0f963f7050499dc84ea275ab856b36a",
  ],
  "inline:site-street-rule-fires",
  "inline:site-street-south-turned",
  "inline:site-every-field-storeys",
]);

suite("`site` without `street` — the byte-identity law", () => {
  it.each(BASELINE)(
    "%s: the payload is the one measured before the change",
    (row, digest) => {
      const src = sourceOf(row);
      expect(writesTheForm(src)).toBe(false);
      expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
    },
    30_000,
  );

  it("every inline row has a digest", () => {
    const rows = new Set(BASELINE.map(([row]) => row));
    expect(SITE_STREET_INLINE_ROWS.map((r) => r.name).filter((row) => !rows.has(row))).toEqual([]);
  });
});
