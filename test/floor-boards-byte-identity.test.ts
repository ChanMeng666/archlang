/**
 * `floor boards` (issue #1323, `docs/plans/product-roadmap/design/floor-boards.md`): the
 * byte-identity law.
 *
 * A plan that writes no `floor boards <w>x<l> …` parses, resolves, draws, describes and lints exactly
 * as before the form existed. The form forks from a room's `floor` clause (the rectangle, a strip's
 * room and a placed component share it), from the scene's pattern list and from the room's
 * `drawCost` and `measures()`. The rows are every top-level example and
 * `test/tables/floor-boards-plans.ts`: the issue's two-room plan with no floor, the older floor
 * words, a strip and a component placed plain, `mirror x` and `rotate 90` with floors, and
 * `floor boards` as the bare word it has always been (an unknown floor, `W_UNKNOWN_MATERIAL`).
 *
 * Each digest is {@link allStoreysDigestWithDiagnostics} (every storey's SVG, `describe()`,
 * `lint()` and `compile().diagnostics`), **measured against `src/` at `a894e896`** (`main` before
 * the form), that tree's compiler handed this suite's own digest body and these very rows
 * (`test/helpers/floor-boards-law.ts`).
 *
 * Proved able to fail: with a bare `floor boards` planted to resolve as a default board field,
 * `inline:bare-boards-word` went red and the other 42 rows stayed green.
 *
 * A digest here moving is a finding to explain before it is a diff to re-measure.
 */

import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { type CompilerApi, allStoreysDigestWithDiagnostics } from "./helpers/byte-identity-digest.js";
import { floorBoardsLawRows } from "./helpers/floor-boards-law.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** Measured at `a894e896` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = [
  ["5f69fe78d45db6b096e3e7f4c44bfcdb537c4201d06fee8780e813112869f20c", "examples/accessible.arch"],
  ["0d4ae229f5ad16397ba93dc0aa90d6fb0a7eab0cec0253bd43e619c3292e08b2", "examples/aquarium.arch"],
  ["07995653257dff5785f4fe210e3c4f6f9d6fc35165be2e5ae34df364079029dc", "examples/attached.arch"],
  ["852b984b3529a954fac698b22d66e70309182f98bc6ece734dfa91e1d31afd59", "examples/bungalow.arch"],
  ["aea6fc4e8e7c69c56c38c7994422a859d3acb3ad66eba885a0a3684698aace96", "examples/classroom-block.arch"],
  ["2a9eaea40616d99a71edc74ac5e3c5c4fce7409215299aa28ef2b06bf88cd5b7", "examples/clinic.arch"],
  ["e9cd949298b818eb91313d283d80691e1f6d9fda4fd8250af0737e126794bb1a", "examples/corner-cafe.arch"],
  ["501313705907b9180cabd8eb1663fc738ab660a03471979d58a9f1a90a2442d8", "examples/courtyard-family.arch"],
  ["764dd817c315d3a0907d6b7c66d64dafcca0cc24e1cdadac424b772a359ce197", "examples/courtyard-house.arch"],
  ["4a8ce457e99e684bea8e6aa9f8e5aabf58236bfa324d26aaec88bad75eee62bd", "examples/furnished-flat.arch"],
  ["f3d86da1d7aed260f386efa6ca98b440c89ee7b2b84b0d0937401c72d7bb113e", "examples/gallery-l.arch"],
  ["1314f10ef759a854c55bee02e731f042284e9fdcc5fab051a480f7e18673308b", "examples/garden-house.arch"],
  ["1fb5f10231e52641cec1db55060bd1de78c286dd93625b25cdda82b6697e2ba2", "examples/garden-loft.arch"],
  ["752b391b72fa247a99b979b8e1f4fc6f7a6783316cd29ad0bea4447245b0e311", "examples/hexagon-pavilion.arch"],
  ["90afea4acc2adb67cee66ef8399f994e6bf58cd933a7132b4e8bbf5a0f8875f3", "examples/hillside-villa.arch"],
  ["c6d20a240cb743fce6469aa6f2ac474345aaa8d07ab64b5e07b65e7f528eb838", "examples/imports.arch"],
  ["8d632bdf6842f39ba4b4a83c1f842fae1425b33bee154ca1d80e81da5de70c13", "examples/knob-flat.arch"],
  ["967ae840baad704b82377f7b9df43f6213843946b4e80b024523b594db1c028c", "examples/laneway-house.arch"],
  ["1715ba3d752193969f90fa80889c1096dfdd2867041ce8938cfdcfb77e85f601", "examples/library.arch"],
  ["1c5101454d0b44dd5f7e6ca1ce948dafb90d31924dfd0cb4ba90ca69f5872f50", "examples/materials.arch"],
  ["add9b13a425ec75dd2b88c4eba087465228822c37321b3d1952db6f0795ef6c7", "examples/museum-wing.arch"],
  ["4acccb8ead0234e18186574c23a4c795d32c6a8f819fc67a983cebea337b8b29", "examples/museum-wings.arch"],
  ["bf1d425c9bf21d6ddb3e4757f53a1820f186cca67c3300c0a6ce8eb6b4e73713", "examples/museum.arch"],
  ["8c47e263f778993d69c2f85d07a24b3a62c0b96d9f17ccb5cd9ebf2af6fa0120", "examples/one-room.arch"],
  ["7cceeb1be4622a8b84e1625a124d31f44fdfc15cd5362c4f4f25fa67f5560989", "examples/parametric.arch"],
  ["c6d08be2802b2b9b4b43b78c44c0b4770f7a2904b2fb6839f241292f4ea5b072", "examples/practice-office.arch"],
  ["d5d56386669d0b113e260c6ba4f6e52da71c60aec342b5f32b3589595994f3eb", "examples/relational.arch"],
  ["b0917a9c19d4c5348e8e6cd3186dd8a5313a6ad2106de487e2b0141dda88da0f", "examples/remodel.arch"],
  ["a269821bf0a7a5da04e17b1294235417eaac4c9f5102beb2aee8e5e816bf6acb", "examples/sheet-notes.arch"],
  ["7a79226db298159035ea1ffb8786cc61f76eec040e3ae8683afd85d6b47c9163", "examples/studio.arch"],
  ["fa5792f32b7fce327dca317c0d470b52bc6f084a9e5f68905f73561b7079ce16", "examples/terrace-row.arch"],
  ["edd65eb6b725687bb30a7c956132e01bc2b9c57d772afaa9c234745af332f8bf", "examples/themed.arch"],
  ["23afd6e93616ad749ebb5684eca931c5e739df5b826865ecc3f6c2e0ec6387a0", "examples/tiny-house.arch"],
  ["1de04443ea0bf0a5d0c931f9266cd7eda397b69a2d51b6ada26a5a5416769c82", "examples/townhouse.arch"],
  ["649e39d370d434467bee6f23ad8c7fc0bef578d44081f18d96ec82ed2532c5be", "examples/transit-hall.arch"],
  ["547f1250d36f3a1cc96a0a50d6ae54f42cd5de602c3f99c71492ebd7c849ec6c", "examples/turning-stair.arch"],
  ["23d96d5229601fc7407f83fab1e9850bad6d9833b5ed39047adf9dfae1af69a4", "examples/two-bed.arch"],
  ["9eb43412365c3a3871cb9ed9f86f0b790ff8f2f6bd59e9c98963f3df1d486f40", "examples/two-storey.arch"],
  ["d0627acc8fae94fa8030fc477ac5c3607356e911d27a90f3c155c142bc9ec2bb", "inline:two-rooms"],
  ["c864343f8c94050299815c104342dc971d911b6dac2cfc8b94989622265f2aae", "inline:older-floor-words"],
  ["f7a6171dbcef694e41ff6dc79672fc0c0cc71068c4d4d13ecb44cfd20ced5b0f", "inline:bare-boards-word"],
  ["22057390141537194bb8cee5cb0054f22a7e1cf68359fd1d7d7f6496e4c6cce0", "inline:strip-and-component"],
];

/** Does any room of the plan, at any depth, write `floor boards <w>x<l> …`? */
function writesBoards(src: string): boolean {
  const seen = (x: unknown): boolean => {
    if (Array.isArray(x)) return x.some(seen);
    if (typeof x !== "object" || x === null) return false;
    const o = x as Record<string, unknown>;
    if ((o.floor as { boards?: unknown } | undefined)?.boards !== undefined) return true;
    return Object.values(o).some(seen);
  };
  return seen(parse(src, BUILTIN_REGISTRY).plan?.body);
}

const ROWS = new Map(floorBoardsLawRows(ROOT).map((r) => [r.name, r]));

suite("`floor boards` — the byte-identity law", () => {
  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual([...ROWS.keys()]);
  });

  it.each(BASELINE.map(([digest, name]) => [name, digest]))(
    "%s: the payload measured before the form existed",
    (name, digest) => {
      const row = ROWS.get(name)!;
      expect(writesBoards(row.src)).toBe(false);
      const opts = row.dir ? { world: makeNodeWorld(row.dir) } : {};
      expect(allStoreysDigestWithDiagnostics(API, row.src, opts)).toBe(digest);
    },
  );
});
