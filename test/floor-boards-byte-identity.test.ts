/**
 * `floor boards` (`docs/plans/product-roadmap/design/floor-boards.md`): the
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
 * `lint()` and `compile().diagnostics`), **measured against `src/` at `8b1d5259`** (`main` before
 * the form, when `main` was merged in), that tree's compiler handed this suite's own digest body and
 * these very rows (`test/helpers/floor-boards-law.ts`). First measured at `a894e896`; every row moved
 * between the two `main`s (and `examples/sheet-notes.arch` changed its own text), and the same body
 * reproduces the older table there.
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

/** Measured at `8b1d5259` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = [
  ["90db6dadceeb4c8ebda69435201a449aedb02e64e060f3a18b7c80b3b4cd9789", "examples/accessible.arch"],
  ["8e8dd80882545c2d777c7dcbc00566e0507fd34142072d75917a60043ee14301", "examples/aquarium.arch"],
  ["d337c30863b6fa49153709bd8040af20ae9c909454d99f27a3466440d57c505d", "examples/attached.arch"],
  ["53c2ffed366332f69c35ab73885e48153140e87ffd92bb8355e76999e5f68955", "examples/bungalow.arch"],
  ["99d88f74540cba67bbc81b2a83c1583ea776eddfc8fdf94ef695ffbe836d536c", "examples/classroom-block.arch"],
  ["f1544fcb815d57b85c8f9d3152404b636cf60bc0787e703d5b4eb1b2f724496e", "examples/clinic.arch"],
  ["d740f0f9e85fc3b2f0fb70d3a272f0024c4a9c1c2aa177b2670fa740886bcca5", "examples/corner-cafe.arch"],
  // RM9.299: bunk_bed and crib redrawn (was 0710ea72)
  ["651f25bcc5d51363fecfc53abe81c1439f5eed8311700ef03cabeef3ce12fc86", "examples/courtyard-family.arch"],
  ["889ec701d81f90d3fad9089c7377599cd7ececf05dc69c370b524a52a7775bd4", "examples/courtyard-house.arch"],
  // RM9.299: the bidet redrawn (was 18632c5a)
  // RM9.299: vanity redrawn (was 22ab6bd0)
  ["a6c9de10cf823ac8362c6ec4129556787d6b171da153db9bb42a56296c0867cd", "examples/furnished-flat.arch"],
  ["18a96064fb9da89162e146ddd18b316cb6db1b548a6eff89f186ba4ae1037bfa", "examples/gallery-l.arch"],
  // RM9.133: balcony rail written out on its three free sides, none along the door (was d8193e1c)
  // RM9.299: the bicycle redrawn (was b23e8fb4)
  ["0a246a2eebd367cd5d6a70affe9a0e044f35c7868491f32519ba454f21534490", "examples/garden-house.arch"],
  ["0e156cc7ab88b8f6b0643e0dae1b7370dd2fc5eb7241ed361b3a088ca57a2507", "examples/garden-loft.arch"],
  ["5e14cae9d49296087e534749c1c5af2058ab88f0e5807c9837a508f2c0955112", "examples/hexagon-pavilion.arch"],
  ["bc081e81d20e024212d58801a2f53f6234771cb06ede97aa14b0b1fb683c21cc", "examples/hillside-villa.arch"],
  ["949341c0b02b21c01e40ff3974bc5209daeb71fb31802ffd63dec43f74ed9dfa", "examples/imports.arch"],
  ["78121ce7f68f9a8fff844f0c369160855971c9e9dec82f60d8195f6ccac71658", "examples/knob-flat.arch"],
  ["559e9ffd8a3c9003ad6a9e422039d1daf55a4d1b02736288bff05ec743cbcadf", "examples/laneway-house.arch"],
  ["9814b7cb482b99dd793435a825d88a11aebb5f92070a24827a0220335454d5a9", "examples/library.arch"],
  ["576019fb694e0f1179d86e7df05040471fe1d5b69063690a9b4c546ebc52245e", "examples/materials.arch"],
  ["4533ff6cff3dab15d558c785314f3b72bccc72a9f49e37b5dcaab815ce5ce6b6", "examples/museum-wing.arch"],
  ["6ba8e1e8ad2ef611284a39f7948f23ec877b64d7281c7b5a52c7032eef3c6820", "examples/museum-wings.arch"],
  ["65efe54e8fc184e91b697802cfcb2e493e8af25f78002ee8449dcc2eb3af16b3", "examples/museum.arch"],
  ["3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5", "examples/one-room.arch"],
  ["1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce", "examples/parametric.arch"], // RM-D228, RM9.124 (4) B (was 9d5cc323): the example declares `paper A4 landscape`
  ["1d1514958941fa6f43cf4b963bf34a4f6d4a111eb64563d2049d221f2f8b1a9b", "examples/practice-office.arch"],
  ["10e13b286448968092a9b5d55407c40026b9c1c2eb0365d875818d9442bb4d1b", "examples/relational.arch"],
  ["793b30901ac8d35a4aea4be5db314ae59e55dc8ee97badf0b36e657f0ff37263", "examples/remodel.arch"],
  ["4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f", "examples/sheet-notes.arch"],
  ["596c87df4052fe0519e99e4ec105ccc0ef61f2be285ce72784e1682bd29c8880", "examples/studio.arch"],
  ["84613296fca0f75f043bb610ed8f976dc75b6ba8269570b93a74409b5ce92122", "examples/terrace-row.arch"],
  ["b560bb35c21655923abdad5a3425836533c0341919ed3a1939bc538f9ebb60d1", "examples/themed.arch"],
  ["e3b75eb111d8187b085840c8188e5170f07dcc0a339af2da92bff5fd14990fdf", "examples/tiny-house.arch"],
  ["a8048bf0fa3e83c4f95c7272d106d2a80ed72610ac6b1da4ff9be2e58d10078d", "examples/townhouse.arch"],
  ["c806b489447742f5b23c275f574cb3517bf03f9e19a81cedd53f554e50c786de", "examples/transit-hall.arch"],
  ["96bc8c1a796d342ba4815ffec3efe494ac9bef300ccfa4f80a2815d994ebe4af", "examples/turning-stair.arch"],
  ["faa904f4f51d7e3ffe0e29e3d4fa8a01cd613a77c7e7966d6fe7a1447014ae8e", "examples/two-bed.arch"],
  ["b021c696cf39acdfaac49040d3144fd084f046d9424446d28725e80e2a6dc766", "examples/two-storey.arch"],
  ["e5413e84aa63c666a9a421ea15243601d87c41670692837c15aea2c5c0f99c94", "inline:two-rooms"],
  ["d63af7d699b1fd987cc43d1771c8a4a0ac8770b18caaf28348150fee3306e81f", "inline:older-floor-words"],
  ["a23bc33cffc4a97ada56a9487bf85009a013c5b080ae322b22fb8ab80016e711", "inline:bare-boards-word"],
  ["61b275264f748c98b69b361f718e82403e02d1851d002e55352fd4a5b5a5539a", "inline:strip-and-component"],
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
    30_000,
  );
});
