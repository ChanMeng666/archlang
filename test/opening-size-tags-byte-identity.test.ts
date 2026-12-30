/**
 * Width tags are opt-in. The pins were measured with allStoreysDigestWithDiagnostics
 * against git archive 61072a221 (before the contributor's feature), with imports rooted
 * at each example. Each row covers every page, describe, lint and compile diagnostics.
 */
// Room labels now use net area. Restoring the previous stamps and sheet note recovers the preceding drawing pins.
import { expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { legendLawRows } from "./helpers/legend-all-law.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";
import { WHOLE } from "./corpus-digests/whole.js";

const pins = WHOLE.rows([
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
  "examples/imports.arch",
  "examples/knob-flat.arch",
  "examples/laneway-house.arch",
  "examples/lib/doors.arch",
  "examples/lib/fixtures.arch",
  "examples/lib/furniture.arch",
  "examples/library.arch",
  "examples/materials.arch",
  "examples/museum-wing.arch",
  "examples/museum-wings.arch",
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
  "examples/showcase/kit-of-parts.arch",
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
]);

const rows = legendLawRows(ROOT);
it("pins every shipped example, including the showcase and imported plans", () => {
  expect(rows.map((row) => row.name)).toEqual(pins.map(([name]) => name));
});

for (const [i, [name, digest]] of pins.entries()) {
  const { src, dir } = rows[i]!;
  const opts = { world: makeNodeWorld(dir) };
  it(`preserves every page, summary and diagnostic of ${name} without sizes`, () => {
    expect(allStoreysDigestWithDiagnostics({ compile, describe, lint }, src, opts)).toBe(digest);
  }, 30_000);

  it(`keeps describe and lint equal with plain and sized schedules in ${name}`, () => {
    // Add at the root even when the example has no schedule. Equal-length twins leave
    // every source span comparable, including in multi-storey and imported plans.
    const end = src.lastIndexOf("}");
    const twin = (suffix: string) => src.slice(0, end) + "\n  schedule openings" + suffix + "\n" + src.slice(end);
    const plain = twin("      ");
    const sized = twin(" sizes");
    expect(compile(sized, opts).errors).toEqual([]);
    expect(describe(sized, opts)).toEqual(describe(plain, opts));
    expect(lint(sized, opts)).toEqual(lint(plain, opts));
  }, 30_000);
}
