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

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: LiningApi = { compile, describe: describePlan, lint, resolvePlan };

/** Measured at `6db7e7c1e` (see the header): `[digest, row]`. */
const BASELINE: [string, string][] = [
  ["b8a82cbd0301b1ca519eb0dd79dd587c1bc180e44ae7d75e88f3542568ff620b", "examples/accessible.arch"],
  ["254623ea349f5bf9524a9a0344cacdd93eae136851823a21e7a35237039c53e6", "examples/aquarium.arch"],
  ["c693164adf32ccbf35c4b674c58d7d1d162f7eef6a5538c9ab52780aee053e1d", "examples/attached.arch"],
  ["0556782d4430247495fa9a526aac076b324a8b03cb16b354cbdc584844145cd5", "examples/bungalow.arch"],
  ["7904b7f20c11917d9d72ae7a00aa3715b58cacbf2e34e85b20b44a0dd3960bcd", "examples/classroom-block.arch"], // RM9.542: classroom-block's first pupil pan stands 25 mm along its wall (was 1711960d)
  ["22b3ccccac4f6774ffbd6a28034bd04a298bc7e5930363213c0632bf53bd8425", "examples/clinic.arch"],
  ["7d1937ad56610b42e3b794ee1c494afb2075e42b8f4aee3c6595f82d81572402", "examples/corner-cafe.arch"],
  ["63cd654c0115c426443b6921514baf4137267d4845fc17625f517f50378efe8a", "examples/courtyard-family.arch"],
  ["63781f772b2d9ffcb0ed654bc499ce5a90f5e165c3581fea734bb9b8f5df5505", "examples/courtyard-house.arch"],
  ["906c22fc8a5d389a3f21860c4526c98af7f5de75eb1cf672cab2438fc59dfd6d", "examples/furnished-flat.arch"],
  ["0fbfb78a68df4a10427fab80739a8088fb0b2a601a3460912db79d599c9ec400", "examples/gallery-l.arch"],
  ["f3b6080d66c225aa5f1b51f5646ed717d467966d2d402b1854c3a22b64a363c6", "examples/garden-house.arch"],
  ["8952df035fd8928f5d9d0899c97190ad89f0b898c4206a1e5550eeacbd5cf62a", "examples/garden-loft.arch"],
  ["b85370754f9c7a9b77d2024c04c39def8b370d530dbdb1b6019992d5963f3a4c", "examples/hexagon-pavilion.arch"],
  ["6a32c0df14b573d53969faf6b260c627a911a5023f0344dcb5b1803dcbf89bb8", "examples/hillside-villa.arch"],
  ["482f8a845cc6d397ae64ea2dab999e03d0e9719eccfe4146bac65f71fc1524ce", "examples/imports.arch"],
  ["971f1173f28b12efdb16c7c05564f35f7c50e6a6d26c6f08f9680781e2f596e0", "examples/knob-flat.arch"],
  ["b41de9adbab7cefeb1ac12d2a9eb00f068d9b4eae5dca91ce2acaeb92dd36c5f", "examples/laneway-house.arch"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 69c717a3)
  ["9dbead9196e9411d2b2bd9680d7ceb76649502008ddce339d0c12729728fe3a4", "examples/library.arch"],
  ["cd0820f0b96224207dfbf871faaf475b5cc422ba8ebc524b2aa21f36eabb54dc", "examples/materials.arch"],
  ["65d55eba364491af7f25d6e2b1d5ec04b9ca698168566b3784ec2c1a238a7a4a", "examples/museum-wing.arch"],
  ["13bb7efc134ad3ddb39b1b7fcf2e2887bd45d97834a0489eff22ccd91555e319", "examples/museum-wings.arch"], // RM1.3c: museum-wings' two main leaves are one doorway (was 1b2c2360)
  ["2e07883602444af7574435591d14585498fceb03896c37f8e052ceb86859ff03", "examples/museum.arch"],
  ["acea3068233d3e12346d31d042ca44773ed9b42247eed137e2249a66dc6ddf74", "examples/one-room.arch"],
  ["fea07eb342057fe7f6bcd3cafe956617acf9881c69e2bb9847741614228ae9f1", "examples/parametric.arch"],
  ["eeee7d85b9698b95c2a95310bcae005c11867390818a531de4db72a4cd0eee2a", "examples/practice-office.arch"],
  ["a38cea5066ab7f5f94a558b29c824014a1733c79d703fbac8776b0fba8cd7f7c", "examples/relational.arch"],
  ["b4ace808ae1e6111abb58479acb03aa37244b90862e6abe3f49c72d343f9e8ef", "examples/remodel.arch"],
  ["fdcaf7c6732040a44ffb32ef591e4fe5404af82a4fda41f8263ca66ac54f3e30", "examples/sheet-notes.arch"],
  ["801ad2e1649925be60fa04c8a80d3c028c4eaaa7d06cd2551726c9916d86d03f", "examples/studio.arch"],
  ["d71f0b08a0d0756d089dcda5d26ab11511f2b8ac167907615a0de77217344839", "examples/terrace-row.arch"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was c3ce52b7)
  ["db40e2889ad760277e0cd5af7446f1c66bb5a1ceb8c81b99e0cc9273c3ff359b", "examples/themed.arch"], // RM1.5b: a printed negative half rounds away from zero (was 08dad9b0)
  ["734bc34c4508bf0a31866bfcee55e16079bdd4ecbc30d291ff9f81a7cdc2a3a8", "examples/tiny-house.arch"],
  ["7ee57d72949aa420b79e966f7198dbdada7a6a8aa432ba2ff1668e534ea4929c", "examples/townhouse.arch"],
  ["e18a890bfc13c69f158f962c443a28ed9be57230f6bee6e6e9fa8fd38404a73d", "examples/transit-hall.arch"],
  ["492ef9efd96a64edb32065e412f2bb84a1d2f4557bf2a7be66b4b4fbd18948dc", "examples/turning-stair.arch"],
  ["3a50d7b870612531d55fd208c7311581ec55c8a8e45e2071d6e49deddb85afda", "examples/two-bed.arch"],
  ["c1d1f3f0eabacf2d4b0546c9770e7146f1f8f530824197f9ec13a2c77a30c874", "examples/two-storey.arch"],
  ["ed85ac6ea50a705c525a965c80934640d3660e6ff849c9090633b1a65a356b99", "inline:flat-polygon"],
  ["faa78393f9cb0da2f33f6b5c35dceac5eb456741f2c81667ce86c0e21b4eaad8", "inline:flat-polygon-status"],
  ["3c3fbbd48fad6aefaa30d5176ab39bb3c8fac69f1712ad5077d663790efb2188", "inline:flat-overhang"],
  ["128c127045bc85b1313ddaa3329fc01488166ac55401232ef2343c6e94a41ef9", "inline:flat-overhang-wall"],
  ["908478f706d0423aaaf605296133f655ef063166f8690f4d0cd3fba0186cab97", "inline:flat-verge-refused"],
  ["0cc1a38811c722b5f1d29ddd264451e758a9f5e2f58e14450a38808172976fc9", "inline:mono-eaves"],
  ["12774ddb6af5c1de93f20ebb3a1b5cb247e254a391b8c22de2bb01910ce18f00", "inline:gable-eaves"],
  ["bd2c9ec56e1b5c86a4f2ef90ee30745f26fd2902dd17443364676666ba5494e4", "inline:edges-eaves"],
  ["a029cf18516f2a824416266c8a51a4b9677d767024d6874600cc13bb6fcef4ce", "inline:two-storeys"],
  ["207aff80632d636264f8204070ab88046e4c2287c5acad7165b69fae7e5a0efe", "inline:eaves-as-a-name"],
  ["1c58d34f4ca349679db225e78efdb9f8fe4476048bc6df043ae4d50e2c46ef2d", "inline:eaves-reassigned-after-roof"],
  ["f2dd6c787024b18e507a0fd23383a8d6743770939dc876c9b94effa242825e2b", "inline:eaves-called-after-roof"],
  ["b2ee45495619f72f6fa7bb1a9e5bff81a33b73dce55ec052043e6b47131921c1", "inline:eaves-on-the-next-line-refused"],
  ["a92bb850f1cc5a0ec8a46ee9af4cd8908351958f311b10523b0b51c9c69b2e95", "inline:malformed-after-polygon"],
  ["0e85b3ac3b2475f830a9616f5adcb8cd02d3075c87a3dfff7e9174934025c809", "inline:malformed-after-overhang"],
  ["d17c7a7d3a93252981d2537a49e8e4d9b4a58d27d708f1c95df94eccfc056383", "inline:ceiling-after-polygon-refused"],
];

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
