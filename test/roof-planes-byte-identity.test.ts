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
  // RM9.299: fridge redrawn (was 53c2ffed)
  ["c83dd3aea8038ce0123b32b3c8636ca5d793b426e7d944375b810524881d0643", "examples/bungalow.arch"],
  ["178dfe46f5ccd9d790f07dab549e1a2c9fabd0dd4347117b882d11f6aef2d5ec", "examples/classroom-block.arch"], // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 99d88f74)
  ["f1544fcb815d57b85c8f9d3152404b636cf60bc0787e703d5b4eb1b2f724496e", "examples/clinic.arch"],
  // RM9.299: fridge redrawn (was d740f0f9)
  ["c13be8a595eb01189d90b109d6886256e77087972108b02c8de367f5fe0139ae", "examples/corner-cafe.arch"],
  // RM9.299: fridge redrawn (was 651f25bc)
  // RM9.299: bunk_bed and crib redrawn (was 0710ea72)
  ["b296d002716fce1849ff8f73980ae532f79a06d31f877255e5b4a81a5cee63b8", "examples/courtyard-family.arch"],
  // RM9.299: fridge redrawn (was 889ec701)
  ["b9ef5206f792cf84fac58334e3cb8ec22309318c809ee5b07bf60e5509671442", "examples/courtyard-house.arch"],
  // RM9.299: dishwasher, dryer, fridge, laundry_sink redrawn (was a6c9de10)
  // RM9.299: the bidet redrawn (was 18632c5a)
  // RM9.299: vanity redrawn (was 22ab6bd0)
  ["35fe5e2deee006d09d928ba461ee89ae8d5360b9f2b5c5aabf11b8b7f75be8de", "examples/furnished-flat.arch"],
  ["18a96064fb9da89162e146ddd18b316cb6db1b548a6eff89f186ba4ae1037bfa", "examples/gallery-l.arch"],
  // RM9.133: balcony rail written out on its three free sides, none along the door (was d8193e1c)
  // RM9.299: dryer, fridge redrawn (was 0a246a2e)
  // RM9.299: the bicycle redrawn (was b23e8fb4)
  ["d2e64d738d6b768b9ffe27dd4ae6546ee1753bc4d97cac71137541683c00f68c", "examples/garden-house.arch"],
  // RM9.299: fridge redrawn (was 0e156cc7)
  ["c3ad3303c3e595f613cc868cfb076628a6511b636c2255375db7ce16deb85965", "examples/garden-loft.arch"], // RM9.438: example source edited (was 30e7c6fd)
  ["4e8e51f9b0f7436a320f7ae8701829c73c886625ab37c942235eda2cdeb9c3c2", "examples/hexagon-pavilion.arch"], // RM9.367: remove duplicate φ6000 (was 5e14cae9)
  // RM9.299: dishwasher, dryer, fridge redrawn (was bc081e81)
  ["96602d892eb43b05ede4aae195ed151e02c53d60a301d1f572d64884157ac6c4", "examples/hillside-villa.arch"],
  ["949341c0b02b21c01e40ff3974bc5209daeb71fb31802ffd63dec43f74ed9dfa", "examples/imports.arch"],
  ["78121ce7f68f9a8fff844f0c369160855971c9e9dec82f60d8195f6ccac71658", "examples/knob-flat.arch"],
  // RM9.299: fridge redrawn (was 559e9ffd)
  ["afbaa2dcc60856e46ea56cb52b7bb12ed113c1ddf7ada559322bf9c4141c9c67", "examples/laneway-house.arch"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 280a574d)
  // RM9.299: fridge redrawn (was 9814b7cb)
  ["d14896a61e680552837bd3f818930faf57fbe462dd8eef32cb6c68cad0e2e5e4", "examples/library.arch"], // RM9.367: remove duplicate R8000 and φ16000 (was 505c9984)
  ["f9fc0baaa40f452daae1f2ea0f1add0b9e227466a3ba1cfddde77bb2be90e195", "examples/materials.arch"], // RM9.424: the corner of two walls is mitred (was 576019fb); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was 84ed2b03)
  ["4533ff6cff3dab15d558c785314f3b72bccc72a9f49e37b5dcaab815ce5ce6b6", "examples/museum-wing.arch"],
  ["c351a53ad16aae5c3d0031b7e9a559b710494da6f63de63d2e7314a86d14d479", "examples/museum-wings.arch"], // RM1.3c: museum-wings' two main leaves are one doorway (was 6ba8e1e8)
  ["65efe54e8fc184e91b697802cfcb2e493e8af25f78002ee8449dcc2eb3af16b3", "examples/museum.arch"],
  ["3cb63c1c69dace44f28f1ebe13d7e334743be2234ef787cf2e831a1469cd67a5", "examples/one-room.arch"],
  ["1d1e292f3a2a718c845d8ead56c532293645b6ac5fea15506fba3e5ca8fe1cce", "examples/parametric.arch"],
  // RM9.299: fridge redrawn (was 1d151495)
  ["7af5a92058c6539631c4968a130dcffdb2e868f6ed6b715232d6016729ed4b1f", "examples/practice-office.arch"],
  // RM9.299: fridge redrawn (was 10e13b28)
  ["f6dc90078ef71c8d069b5730bd012e18ea23f5f7ba09e368c7fe5557e28dbf19", "examples/relational.arch"],
  // RM9.299: fridge redrawn (was 793b3090)
  ["c040566daf93de50857536ae225c364cf39db157fca1bb2e719474967349f2d7", "examples/remodel.arch"],
  ["4b57206ddc28314545753b20e4a1b560f48de9d4d613d29a90de924b66b34f7f", "examples/sheet-notes.arch"],
  // RM9.299: fridge redrawn (was 596c87df)
  ["a9b58bb664be21438d87ceebcd84aef9ff13ff1cee874ce0353ee6184ee8dfef", "examples/studio.arch"],
  // RM9.299: fridge redrawn (was 84613296)
  ["bef0c426d1b071eef76833e7e63264383009bd5a018ceeb9e5391ecc5fb9790d", "examples/terrace-row.arch"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 590c3bbd)
  ["37de6948c98db6033c6ab4186d046c7250cbf5d84114f452f95faa4e05fb5ad4", "examples/themed.arch"], // RM1.5b: a printed negative half rounds away from zero (was b560bb35)
  // RM9.299: fridge redrawn (was e3b75eb1)
  ["cf0acbf812c70f2f540f822a962968d2aeca4aaac4aab3a4ff7c6e98f73f495b", "examples/tiny-house.arch"], // RM9.438: example source edited (was 2007cec1)
  // RM9.299: fridge redrawn (was a8048bf0)
  ["ce645eaa1baafe8d6b58d8e8c50ac5d2b6ea372462316deb40a731056ab4f453", "examples/townhouse.arch"],
  ["c806b489447742f5b23c275f574cb3517bf03f9e19a81cedd53f554e50c786de", "examples/transit-hall.arch"],
  ["00bd01aeb6e80a8503aa6a592cbda9ea530b044b7b9fd49a05d444e8a7dff80c", "examples/turning-stair.arch"], // RM9.516: a default sill is marked `sill_default` (was 96bc8c1a)
  // RM9.299: fridge redrawn (was faa904f4)
  ["ba94c20998ccb7d7ffc2218b8b1f718b72aa5651a0a4649c17038feb9bf7d473", "examples/two-bed.arch"],
  // RM9.299: fridge redrawn (was b021c696)
  ["02be4d1f4d1ac70eaca541abdeaedf2d5320d1fd085e7fa73e48f9706810898a", "examples/two-storey.arch"], // RM9.516: a default sill is marked `sill_default` (was e40b0696). RM9.438: example source edited (was 626ffd42)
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
