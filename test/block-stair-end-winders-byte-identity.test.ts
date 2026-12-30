/**
 * A block stair that ends on winders (card ST.4, ruling RM-D38): the byte-identity law.
 *
 * A plan without `turn left` or `turn right` after a landing's `winders` draws, describes and lints
 * exactly as before the form existed, with the same `compile().diagnostics`. The form runs through the
 * paths every block stair takes (parse, resolve, `place` frames, the glyph, the riser count, the head's
 * landing, void and door checks, the stop match), so the rows are every plan of `examples/` and
 * `examples/showcase/`, the measured house, every block stair of the winders law and of the walking-arc
 * law, plans that use `turn` as a name, and a stair that ends on a level landing.
 *
 * Each digest is {@link allStoreysDigestWithDiagnostics} (every storey's SVG, `describe()`, `lint()`
 * and `compile().diagnostics`), **measured against `src/` at `199acf9d`** (`main` before the form), that
 * tree extracted by `git archive` and handed this suite's own digest body and these very rows
 * (`test/helpers/block-stair-end-winders-law.ts`), never a rebuilt working tree. None moved.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { endWinderLawRows } from "./helpers/block-stair-end-winders-law.js";
import { allStoreysDigestWithDiagnostics, type CompilerApi } from "./helpers/byte-identity-digest.js";
import { WHOLE } from "./corpus-digests/whole.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** Measured at `199acf9d` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = WHOLE.digestFirst([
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
  "examples/showcase/library-pavilion.arch",
  "examples/showcase/renovation.arch",
  "examples/showcase/riverside-house.arch",
  "examples/showcase/row-houses.arch",
  "examples/showcase/studio-office.arch",
  "test/stair-facts-fixtures/haus_winders.arch",
  "quarter-turn dir up, no height",
  "quarter-turn dir up, height 2750",
  "quarter-turn dir down, no height",
  "quarter-turn dir down, height 2750",
  "half-turn dir up, no height",
  "half-turn dir up, height 2750",
  "half-turn dir down, no height",
  "half-turn dir down, height 2750",
  "in-line dir up, no height",
  "in-line dir up, height 2750",
  "in-line dir down, no height",
  "in-line dir down, height 2750",
  "short-axis dir up, no height",
  "short-axis dir up, height 2750",
  "short-axis dir down, no height",
  "short-axis dir down, height 2750",
  "three flights dir up, no height",
  "three flights dir up, height 2750",
  "three flights dir down, no height",
  "three flights dir down, height 2750",
  "quarter-turn placed mirror x",
  "quarter-turn placed rotate 90",
  "quarter-turn winders 2 dir up",
  "quarter-turn winders 3 dir up",
  "quarter-turn winders 4 dir up",
  "quarter-turn winders 6 dir up",
  "quarter-turn winders 8 dir up",
  "quarter-turn winders 4 dir down",
  "quarter-turn winders 4 dir up, height 3300",
  "three flights winders 3 and 3 dir up",
  "three flights winders 3 and 3 dir down",
  "three flights winders 3 then level dir up",
  "quarter-turn winders 4 placed mirror x",
  "quarter-turn winders 4 placed rotate 90",
  "shaft winders 4, up below and down above",
  [
    "`turn` is a `let`, and the count of the winders",
    "3e29f171f45aad6694eb61fe77964f73c21bc505bbb0be1c5ede037da663762d",
  ],
  ["`turn` is a component and its parameter", "e7ae239003d1ecd84ae48bbf9be11630dbddf87299905ec7ed64a8a0ccb135f4"],
  [
    "a level landing at the end is refused as before",
    "15b893147fd3a04b76d52a4f8c2ab29b9f6706f790d9e95b6ccdf5e5521979d8",
  ],
]);

const ROWS = new Map(endWinderLawRows(ROOT));

suite("a stair that ends on winders — the byte-identity law", () => {
  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual([...ROWS.keys()]);
  });

  it.each(BASELINE.map(([digest, name]) => [name, digest]))(
    "%s: the payload measured before the form existed",
    (name, digest) => {
      const src = ROWS.get(name)!;
      expect(/\bturn +(left|right)\b/.test(src)).toBe(false);
      expect(allStoreysDigestWithDiagnostics(API, src)).toBe(digest);
    },
    30_000,
  );
});
