/**
 * The `route` law (RM9.79): a plan that writes no `route` and no `show route` is byte-identical.
 *
 * The pins were measured with `allStoreysDigestWithDiagnostics` against a `git archive` of 879997dc9
 * (main before the form existed), imports rooted at each example, by this very digest body: every
 * page's SVG, `describe()`, `lint()` and `compile().diagnostics`.
 * `test/opening-size-tags-byte-identity.test.ts` reads the same rows (`test/corpus-digests/whole.ts`).
 *
 * The second test per example is the toggle law: `show route` is a drawing switch, so a plan with a
 * route has the same `describe()` and `lint()` whether its kind is shown or not. The twins are of
 * equal length (the `show` line against as many spaces), so every span compares. A multi-storey plan
 * takes no route beside its levels (that is `E_LEVEL_MIX`): the route goes into its first `level`'s
 * body, and the plan-level `show` line draws it on that storey.
 */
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

/** A route of every segment shape the drawing has: two runs and a label. */
const ROUTE = '\n  route id=zz_route ped (0,0) (1000,0) (1000,1000) label "Way"';
const SHOW = "show route ped";

for (const [i, [name, digest]] of pins.entries()) {
  const { src, dir } = rows[i]!;
  const opts = { world: makeNodeWorld(dir) };
  it(`preserves every page, summary and diagnostic of ${name} without a route`, () => {
    expect(allStoreysDigestWithDiagnostics({ compile, describe, lint }, src, opts)).toBe(digest);
  }, 30_000);

  it(`keeps describe and lint equal with a route shown and hidden in ${name}`, () => {
    const level = /^[ \t]*level[ \t]+-?\d[^\n{]*\{/m.exec(src);
    const withRoute = level
      ? `${src.slice(0, level.index + level[0].length)}${ROUTE}${src.slice(level.index + level[0].length)}`
      : `${src.slice(0, src.lastIndexOf("}"))}${ROUTE}${src.slice(src.lastIndexOf("}"))}`;
    const end = withRoute.lastIndexOf("}");
    const twin = (line: string) => `${withRoute.slice(0, end)}\n  ${line}\n${withRoute.slice(end)}`;
    const shown = twin(SHOW);
    const hidden = twin(" ".repeat(SHOW.length));
    expect(compile(shown, opts).errors).toEqual([]);
    expect(compile(hidden, opts).errors).toEqual([]);
    // Not vacuous: the route is in the plan, and shown it draws.
    const pages = (src: string) => {
      const o = compile(src, opts);
      return o.pages ? o.pages.map((p) => p.scene) : [o.scene!];
    };
    const routeNodes = (src: string) =>
      pages(src).flatMap((s) => s.nodes.filter((n) => n.layerName === "L-SITE-PEDS")).length;
    expect(routeNodes(shown)).toBeGreaterThan(0);
    expect(routeNodes(hidden)).toBe(0);
    expect(describe(shown, opts)).toEqual(describe(hidden, opts));
    expect(lint(shown, opts)).toEqual(lint(hidden, opts));
  }, 30_000);
}
