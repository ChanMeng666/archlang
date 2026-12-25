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
  ["82a8d684a918bb25ebf829968761be9403906fdc1980e36a8f366e34a3de8916", "examples/turning-stair.arch"], // RM9.516: a default sill is marked `sill_default` (was 492ef9ef)
  ["3a50d7b870612531d55fd208c7311581ec55c8a8e45e2071d6e49deddb85afda", "examples/two-bed.arch"],
  ["3e83af1db5c058f023809a6c42a992b1f27a9a93a114611c6b9801f34335dc88", "examples/two-storey.arch"], // RM9.516: a default sill is marked `sill_default` (was c1d1f3f0)
  ["ccaf4e7d2c55f41055f326629955975693d2feb7eb7c665244cd40d9962cecdb", "inline:flat-polygon"], // RM9.516: a default sill is marked `sill_default` (was ed85ac6e)
  ["1d1d558ddedd59959c12d6319d3fd35d54bd6abc4f60e3be9d5b59558f3ebf00", "inline:flat-polygon-status"], // RM9.516: a default sill is marked `sill_default` (was faa78393)
  ["cb35767bc8a9b88abe11021c49b3fc5d8a9baf16cba7acc8ef7a658f62c24bcb", "inline:flat-overhang"], // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 3c3fbbd4)
  ["8ec7dc6626bfba3090e0224fd558331cedf5bbac43d501d04afd9ac5d3e6b5de", "inline:flat-overhang-wall"], // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 128c1270)
  ["908478f706d0423aaaf605296133f655ef063166f8690f4d0cd3fba0186cab97", "inline:flat-verge-refused"],
  ["2e65a46bd5af62ffd8c79e637d404f711f8803c5c3fb00c7eaa72fcb8324988b", "inline:mono-eaves"], // RM9.516: a default sill is marked `sill_default` (was 0cc1a388)
  ["f4060a2451fdd6934853188c5018b8d8697ab426d1750c1daed766ee97544f57", "inline:gable-eaves"], // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 12774ddb)
  ["81e8372046d5e46fe9c9bb2f569418a7ca75d175f05b0207998801bb5b993b9b", "inline:edges-eaves"], // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was bd2c9ec5)
  ["0e30e1e969a5ce2cbd9a63b10eae4a68d7cb01067e2a61752fdc22b6d708c31d", "inline:two-storeys"], // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was a029cf18)
  ["94105ca80a1d2c61899134fbb0f39b8eb7358c99066f822185e3ebab16af44cd", "inline:eaves-as-a-name"], // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 207aff80)
  ["0deefe1c4b7628f7cd02d4c8f90aa566866f80eb04b845958f62d35dacc43104", "inline:eaves-reassigned-after-roof"], // RM9.516: a default sill is marked `sill_default` (was 1c58d34f)
  ["cc3a5fc59c82aedd8adc63cb68fd6b9a4f974398139c669298735a618187c5a4", "inline:eaves-called-after-roof"], // RM9.516: a default sill is marked `sill_default` (was f2dd6c78)
  ["b2ee45495619f72f6fa7bb1a9e5bff81a33b73dce55ec052043e6b47131921c1", "inline:eaves-on-the-next-line-refused"],
  ["a92bb850f1cc5a0ec8a46ee9af4cd8908351958f311b10523b0b51c9c69b2e95", "inline:malformed-after-polygon"],
  ["49dcb7ef3f7ada82caaf7b4be4b134785de2d2cdf570f9eb65e0ad4e3cca7ca0", "inline:malformed-after-overhang"], // RM1.5b: a printed negative half rounds away from zero; RM9.516: a default sill is marked `sill_default` (was 0e85b3ac)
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
