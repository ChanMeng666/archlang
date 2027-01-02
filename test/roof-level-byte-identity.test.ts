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
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was ccaf4e7d).
  ["inline:flat-polygon", "42108edc39da3f938804b49dc6f36f920931794beec013c50874c68cf5c95006"],
  // RM9.516: a default sill is marked `sill_default` (was faa78393)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 1d1d558d).
  ["inline:flat-polygon-status", "cde25545b3e8d1709cb8ac31fcd5a813760f702d16c0eff1449528ac2b5f29d8"],
  // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 3c3fbbd4)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was cb35767b).
  ["inline:flat-overhang", "3cf5bf0ba3c386b47d0543c2db3b316e1379fcea1ab83c41138d3f1f9de06b2d"],
  // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 128c1270)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 8ec7dc66).
  ["inline:flat-overhang-wall", "7ec59b83af7a86395c97dd7623ac400059330a7c1c66954e71aaf725dec62c4a"],
  ["inline:flat-verge-refused", "908478f706d0423aaaf605296133f655ef063166f8690f4d0cd3fba0186cab97"],
  // RM9.516: a default sill is marked `sill_default` (was 0cc1a388)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 2e65a46b).
  ["inline:mono-eaves", "57ee0718f1eb87cb1532cb3456e4980808ef69fe3e9f62df30c55c1aef747f33"],
  // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 12774ddb)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was f4060a24).
  ["inline:gable-eaves", "efd65448ced7ff26a8716a8a63240887a350907727fc00e36ac75527f5293af2"],
  // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was bd2c9ec5)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 81e83720).
  ["inline:edges-eaves", "451e39fee0f31cefd9f89ddf86e989cf807987d185f34261536f8d822016d3ac"],
  // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was a029cf18)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 0e30e1e9).
  ["inline:two-storeys", "edb3df01e6a9e7a725bed440cdba0e3cf5a09a3f0b3b06643f6f101d76ab8f76"],
  // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 207aff80)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 94105ca8).
  ["inline:eaves-as-a-name", "189424d1e6394864c22f88e5e1026e007d803676f02fb2e2409a99078dcc8e1e"],
  // RM9.516: a default sill is marked `sill_default` (was 1c58d34f)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 0deefe1c).
  ["inline:eaves-reassigned-after-roof", "882d53add0a42e012a77409b08ed6674f7afe584ed4b8ff17b2524c88ce96d0b"],
  // RM9.516: a default sill is marked `sill_default` (was f2dd6c78)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was cc3a5fc5).
  ["inline:eaves-called-after-roof", "06ec3842b145bde00440b2fd26f3b1590c0803ea412a25262753f52c62fb2736"],
  // AF12b (was b2ee4549, now bd8c1012): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["inline:eaves-on-the-next-line-refused", "bd8c101283dbf634f021f1ad15fb2ca1322702f016d04bdd791911128357870b"],
  // AF12b (was a92bb850, now e5bd4524): `expect` can start a plan statement here. Removing it from `E_PARSE.expected` restores the old digest.
  ["inline:malformed-after-polygon", "e5bd4524cccaa7b626cf45875584519bd4c60cc734f03e37f9b6fa2020ad2479"],
  // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 0e85b3ac)
  // RM9.923 F2, the walk's cells stand in the middle of the plan (was 49dcb7ef).
  ["inline:malformed-after-overhang", "74ac49087a20daaf93ea9886a0dd7c381bf9a1b297004d42265002e84550d771"],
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
