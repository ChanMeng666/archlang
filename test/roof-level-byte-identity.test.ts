/**
 * A flat roof's written height (`roof … eaves <mm>` straight after the outline, card RM9.464, RM-D416,
 * `docs/plans/product-roadmap/design/flat-roof-height.md`): the byte-identity law.
 *
 * A plan that does not write it parses, resolves, draws, describes and lints exactly as before the form existed. The
 * rows are every top-level example and `test/tables/roof-level-plans.ts`.
 *
 * Each digest is {@link liningDigest} (every storey's SVG, `describe()`, `lint()`, `compile().diagnostics`, then
 * every storey's resolved roofs), **measured against `src/` at `6db7e7c1e`** (`main` before the form), that tree's
 * compiler handed these very rows (`test/helpers/roof-level-law.ts`). The rows of a refused tail keep its parse
 * error's `expected` list too: `eaves` is read only where it stands.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { withoutExpect } from "./helpers/without-expect.js";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint, resolvePlan } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { type LiningApi, liningDigest } from "./helpers/roof-lining-law.js";
import { roofLevelLawRows } from "./helpers/roof-level-law.js";
import { LINING } from "./corpus-digests/lining.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: LiningApi = { compile, describe: describePlan, lint, resolvePlan };

/** Measured at `6db7e7c1e` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = LINING.digestFirst([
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
  // RM9.516: a default sill is marked `sill_default` (was ed85ac6e)
  ["inline:flat-polygon", "ccaf4e7d2c55f41055f326629955975693d2feb7eb7c665244cd40d9962cecdb"],
  // RM9.516: a default sill is marked `sill_default` (was faa78393)
  ["inline:flat-polygon-status", "1d1d558ddedd59959c12d6319d3fd35d54bd6abc4f60e3be9d5b59558f3ebf00"],
  // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 3c3fbbd4)
  ["inline:flat-overhang", "cb35767bc8a9b88abe11021c49b3fc5d8a9baf16cba7acc8ef7a658f62c24bcb"],
  // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 128c1270)
  ["inline:flat-overhang-wall", "8ec7dc6626bfba3090e0224fd558331cedf5bbac43d501d04afd9ac5d3e6b5de"],
  ["inline:flat-verge-refused", "908478f706d0423aaaf605296133f655ef063166f8690f4d0cd3fba0186cab97"],
  // RM9.516: a default sill is marked `sill_default` (was 0cc1a388)
  ["inline:mono-eaves", "2e65a46bd5af62ffd8c79e637d404f711f8803c5c3fb00c7eaa72fcb8324988b"],
  // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 12774ddb)
  ["inline:gable-eaves", "f4060a2451fdd6934853188c5018b8d8697ab426d1750c1daed766ee97544f57"],
  // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was bd2c9ec5)
  ["inline:edges-eaves", "81e8372046d5e46fe9c9bb2f569418a7ca75d175f05b0207998801bb5b993b9b"],
  // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was a029cf18)
  ["inline:two-storeys", "0e30e1e969a5ce2cbd9a63b10eae4a68d7cb01067e2a61752fdc22b6d708c31d"],
  // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 207aff80)
  ["inline:eaves-as-a-name", "94105ca80a1d2c61899134fbb0f39b8eb7358c99066f822185e3ebab16af44cd"],
  // RM9.516: a default sill is marked `sill_default` (was 1c58d34f)
  ["inline:eaves-reassigned-after-roof", "0deefe1c4b7628f7cd02d4c8f90aa566866f80eb04b845958f62d35dacc43104"],
  // RM9.516: a default sill is marked `sill_default` (was f2dd6c78)
  ["inline:eaves-called-after-roof", "cc3a5fc59c82aedd8adc63cb68fd6b9a4f974398139c669298735a618187c5a4"],
  // AF12b (was b2ee4549, now bd8c1012): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["inline:eaves-on-the-next-line-refused", "bd8c101283dbf634f021f1ad15fb2ca1322702f016d04bdd791911128357870b"],
  // AF12b (was a92bb850, now e5bd4524): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["inline:malformed-after-polygon", "e5bd4524cccaa7b626cf45875584519bd4c60cc734f03e37f9b6fa2020ad2479"],
  // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 0e85b3ac)
  ["inline:malformed-after-overhang", "49dcb7ef3f7ada82caaf7b4be4b134785de2d2cdf570f9eb65e0ad4e3cca7ca0"],
  // AF12b (was d17c7a7d, now 589093fa): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["inline:ceiling-after-polygon-refused", "589093fa297167cfaa117d4f427115007438eb412f38d6f204866b3d71624a2f"],
]);

/** Does any roof of the plan, at any depth, write a height without a pitch? */
function writesLevel(src: string): boolean {
  const seen = (x: unknown): boolean => {
    if (Array.isArray(x)) return x.some(seen);
    if (typeof x !== "object" || x === null) return false;
    const o = x as Record<string, unknown>;
    return (o.kind === "roof" && o.eaves !== undefined) || Object.values(o).some(seen);
  };
  return seen(parse(src, BUILTIN_REGISTRY).plan?.body);
}

const ROWS = new Map(roofLevelLawRows(ROOT).map((r) => [r.name, r]));

suite("a flat roof's height — the byte-identity law", () => {
  it.each([
    ["inline:eaves-on-the-next-line-refused", "b2ee45495619f72f6fa7bb1a9e5bff81a33b73dce55ec052043e6b47131921c1"],
    ["inline:malformed-after-polygon", "a92bb850f1cc5a0ec8a46ee9af4cd8908351958f311b10523b0b51c9c69b2e95"],
    ["inline:ceiling-after-polygon-refused", "d17c7a7d3a93252981d2537a49e8e4d9b4a58d27d708f1c95df94eccfc056383"],
  ])("%s: restores the pre-expect digest", (name, was) => {
    const row = ROWS.get(name)!;
    const world = row.dir ? makeNodeWorld(row.dir) : undefined;
    expect(liningDigest(withoutExpect(API), row.src, world)).toBe(was);
  });

  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual([...ROWS.keys()]);
    expect(writesLevel('plan "R" {\n  roof polygon (0,0) (9,0) (9,9) eaves 3000\n}')).toBe(true);
  });

  it.each(BASELINE.map(([digest, name]) => [name, digest]))(
    "%s: the payload measured before the form existed",
    (name, digest) => {
      const row = ROWS.get(name)!;
      expect(writesLevel(row.src)).toBe(false);
      const world = row.dir ? makeNodeWorld(row.dir) : undefined;
      expect(liningDigest(API, row.src, world)).toBe(digest);
    },
    30_000,
  );
});
