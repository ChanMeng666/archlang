/**
 * A roof's declared planes (`roof … ridge x|y | rise <side> pitch <deg> [eaves <mm>] [ceiling <mm> [flat
 * <mm>]]`, card RM9.72, `docs/plans/product-roadmap/design/sloped-ceilings.md`): the byte-identity law.
 *
 * A plan that declares no planes parses, resolves, draws, describes and lints exactly as before the
 * form existed. The rows are every top-level example and `test/tables/roof-planes-plans.ts`: both
 * legacy spellings, a named ring, the six clause words spelt as names (they are unreserved), a
 * malformed roof line, and statements that start with a clause word on the line after a roof (a
 * reassignment, `rise = 2`, and a component call, `ridge(1000)`): the clause is read only on the roof's
 * line and never before `=` or `(`, so each stays the statement it was.
 *
 * Each digest is {@link allStoreysDigestWithDiagnostics} (every storey's SVG, `describe()`, `lint()`
 * and `compile().diagnostics`), **measured against `src/` at `cbbd89dd1`** (`main` before the form),
 * that tree's compiler handed this suite's own digest body and these very rows
 * (`test/helpers/roof-planes-law.ts`).
 *
 * One row moved, and on purpose: `inline:malformed-roof` (`roof overhang 600 foo`). Its parse error's
 * `expected` list (card AF4: what the grammar would have read there) now names `ridge` and `rise`,
 * because after an outline those words are legal. Message, code, span and every other field are as
 * before; the swap-back below takes the two words out of every `expected` list and gets `cbbd89dd1`'s
 * digest back, so nothing else moved.
 *
 * Proved able to fail: with `plansAuthorHeights` planted to count every `roof` as a height clause
 * (`src/datum.ts`, the slip its "a kind that gains one moves up" comment invites), `describe()` grew
 * its heights block on every roofed plan and 40 of the 43 rows went red; the malformed row above
 * was the law's own first catch. With the clause words read by a bare keyword test (no line or
 * `=`/`(` guard), the `rise` and `ridge` after-roof rows went red. The other four words are read only
 * after a `ridge`/`rise`, which no row here may declare, so `test/roof-planes.test.ts` pins those.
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
import { roofPlanesLawRows } from "./helpers/roof-planes-law.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: CompilerApi = { compile, describe: describePlan, lint };

/** Measured at `cbbd89dd1` (see the header): `[digest, row]`. */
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
  ["1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce", "examples/parametric.arch"],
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
  ["da3f12a272ab2a835dd754e2820db0f81bfeb850d2703d4b3c194fbfaec91a70", "inline:legacy-overhang"],
  ["42135acb6e30f2eb249de138fab571f28cba544bc8375def4356ec2cc2d6a230", "inline:legacy-overhang-named"],
  ["94ca7c5a7baff9ee7ce3ade1a6e19a6abbd1bbec566f2ebadac1198da1c699b0", "inline:legacy-polygon"],
  ["0fd7a421f22f5924530ccff288a9c43a307e3942878214a3514294a771b7a9fe", "inline:clause-words-as-names"],
  ["1aec61976e74a7e19c408abd387fcb6888e5e133fe00bf722f3da55e570ba1e4", "inline:malformed-roof"],
  ["bebd5bdf6e8499138910db77329b799e85a0a9797f6b8b5953b4ec8740c936ff", "inline:rise-reassigned-after-roof"],
  ["3edb630aa0045e450cd9f747ac6ff2f1e73af6f8be93d846361942c51def8e99", "inline:ridge-called-after-roof"],
  ["9e5e295b66757a8225947ef73c4da3cb196889c739d5afff89149bce2b02411b", "inline:words-reassigned-after-roof"],
];

/** The one moved row (see the header): its digest now, and `cbbd89dd1`'s, which the swap-back recovers. */
const MOVED: Record<string, { now: string; was: string }> = {
  "inline:malformed-roof": {
    // RM9.146 (was 8800dbc7): its `E_PARSE.expected` gains `roof_window`, a new statement keyword; taking it back out of every `expected` gives 8800dbc7.
    // roof status (was 5a045efd): its `E_PARSE.expected` gains `status`, a new roof clause; taking it back out of every `expected` gives 5a045efd.
    now: "8802999516f18ee98019a8e338e246241d91fa6766ba398e166b1c223aadfc4e",
    was: "1aec61976e74a7e19c408abd387fcb6888e5e133fe00bf722f3da55e570ba1e4",
  },
};

/** Does any statement of the plan, at any depth, declare roof planes? */
function declaresPlanes(src: string): boolean {
  const seen = (x: unknown): boolean => {
    if (Array.isArray(x)) return x.some(seen);
    if (typeof x !== "object" || x === null) return false;
    const o = x as Record<string, unknown>;
    if (o.kind === "roof" && o.slope !== undefined) return true;
    return Object.values(o).some(seen);
  };
  return seen(parse(src, BUILTIN_REGISTRY).plan?.body);
}

/** {@link API} with `ridge` and `rise` taken out of every diagnostic's `expected` list, and `roof_window` (RM9.146) and the roof `status` clause, later words. */
const WITHOUT_NEW_WORDS: CompilerApi = (() => {
  const strip = <T>(v: T): T =>
    JSON.parse(JSON.stringify(v), (k, x) =>
      k === "expected" && Array.isArray(x)
        ? x.filter((w) => w !== "ridge" && w !== "rise" && w !== "roof_window" && w !== "status")
        : x,
    ) as T;
  return {
    compile: (src, opts) => {
      const out = compile(src, opts);
      return { ...out, diagnostics: strip(out.diagnostics) };
    },
    describe: (src, opts) => strip(describePlan(src, opts)),
    lint: (src, opts) => strip(lint(src, opts)),
  };
})();

const ROWS = new Map(roofPlanesLawRows(ROOT).map((r) => [r.name, r]));

suite("roof planes — the byte-identity law", () => {
  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual([...ROWS.keys()]);
  });

  it.each(BASELINE.map(([digest, name]) => [name, digest]))(
    "%s: the payload measured before the form existed",
    (name, digest) => {
      const row = ROWS.get(name)!;
      expect(declaresPlanes(row.src)).toBe(false);
      const opts = row.dir ? { world: makeNodeWorld(row.dir) } : {};
      const moved = MOVED[name];
      expect(allStoreysDigestWithDiagnostics(API, row.src, opts)).toBe(moved ? moved.now : digest);
      if (moved) {
        expect(digest).toBe(moved.was);
        expect(allStoreysDigestWithDiagnostics(WITHOUT_NEW_WORDS, row.src, opts)).toBe(moved.was);
      }
    },
    30_000,
  );
});
