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
  "examples/studio.arch",
  "examples/terrace-row.arch",
  "examples/themed.arch",
  "examples/tiny-house.arch",
  "examples/townhouse.arch",
  "examples/transit-hall.arch",
  "examples/turning-stair.arch",
  "examples/two-bed.arch",
  "examples/two-storey.arch",
  ["inline:flat-polygon", "ed85ac6ea50a705c525a965c80934640d3660e6ff849c9090633b1a65a356b99"],
  ["inline:flat-polygon-status", "faa78393f9cb0da2f33f6b5c35dceac5eb456741f2c81667ce86c0e21b4eaad8"],
  ["inline:flat-overhang", "3c3fbbd48fad6aefaa30d5176ab39bb3c8fac69f1712ad5077d663790efb2188"],
  ["inline:flat-overhang-wall", "128c127045bc85b1313ddaa3329fc01488166ac55401232ef2343c6e94a41ef9"],
  ["inline:flat-verge-refused", "908478f706d0423aaaf605296133f655ef063166f8690f4d0cd3fba0186cab97"],
  ["inline:mono-eaves", "0cc1a38811c722b5f1d29ddd264451e758a9f5e2f58e14450a38808172976fc9"],
  ["inline:gable-eaves", "12774ddb6af5c1de93f20ebb3a1b5cb247e254a391b8c22de2bb01910ce18f00"],
  ["inline:edges-eaves", "bd2c9ec56e1b5c86a4f2ef90ee30745f26fd2902dd17443364676666ba5494e4"],
  ["inline:two-storeys", "a029cf18516f2a824416266c8a51a4b9677d767024d6874600cc13bb6fcef4ce"],
  ["inline:eaves-as-a-name", "207aff80632d636264f8204070ab88046e4c2287c5acad7165b69fae7e5a0efe"],
  ["inline:eaves-reassigned-after-roof", "1c58d34f4ca349679db225e78efdb9f8fe4476048bc6df043ae4d50e2c46ef2d"],
  ["inline:eaves-called-after-roof", "f2dd6c787024b18e507a0fd23383a8d6743770939dc876c9b94effa242825e2b"],
  ["inline:eaves-on-the-next-line-refused", "b2ee45495619f72f6fa7bb1a9e5bff81a33b73dce55ec052043e6b47131921c1"],
  ["inline:malformed-after-polygon", "a92bb850f1cc5a0ec8a46ee9af4cd8908351958f311b10523b0b51c9c69b2e95"],
  ["inline:malformed-after-overhang", "0e85b3ac3b2475f830a9616f5adcb8cd02d3075c87a3dfff7e9174934025c809"],
  ["inline:ceiling-after-polygon-refused", "d17c7a7d3a93252981d2537a49e8e4d9b4a58d27d708f1c95df94eccfc056383"],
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
