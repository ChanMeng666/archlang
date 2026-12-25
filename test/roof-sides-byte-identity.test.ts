/**
 * A gable's two sides (`roof … ridge x|y pitch … [up|down|left|right [pitch …] [eaves …] [ceiling …]]…`, card
 * RM9.207, `docs/plans/product-roadmap/design/gable-sides-and-verge.md`): the byte-identity law.
 *
 * A plan that gives no side values of its own and writes no `verge` parses, resolves, draws, describes and lints exactly as before the
 * form existed. The rows are every top-level example and `test/tables/roof-sides-plans.ts`.
 *
 * Each digest is {@link liningDigest} (every storey's SVG, `describe()`, `lint()`, `compile().diagnostics`, then
 * every storey's resolved roofs, their planes included), **measured against `src/` at `7c7257f56`** (`main` before
 * the form), that tree's compiler handed that very digest body and these very rows (`test/helpers/roof-sides-law.ts`).
 *
 * No row moved for that form. RM9.367 (RM-D390) later moved the two rows marked below. `inline:malformed-after-gable` (`… eaves 2400 foo`) keeps its parse error's `expected` list too:
 * a side word is read only where it stands, as `edges` is.
 *
 * Proved able to fail: with the "equal sides meet midway" branch of `ridgeAt` dropped, `inline:gable-about-origin`
 * went red (the general formula leaves float noise beside a midpoint near 0). While the form was written, a second
 * plane that lost its `source` turned every gable row red.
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
import { roofSidesLawRows } from "./helpers/roof-sides-law.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API: LiningApi = { compile, describe: describePlan, lint, resolvePlan };

/** Measured at `7c7257f56` (see the header): `[digest, row]`. */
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
  ["8952df035fd8928f5d9d0899c97190ad89f0b898c4206a1e5550eeacbd5cf62a", "examples/garden-loft.arch"], // RM9.438: example source edited (was bbb8682a)
  ["b85370754f9c7a9b77d2024c04c39def8b370d530dbdb1b6019992d5963f3a4c", "examples/hexagon-pavilion.arch"], // RM9.367: remove duplicate φ6000 (was 5ae99dd9)
  ["6a32c0df14b573d53969faf6b260c627a911a5023f0344dcb5b1803dcbf89bb8", "examples/hillside-villa.arch"],
  ["482f8a845cc6d397ae64ea2dab999e03d0e9719eccfe4146bac65f71fc1524ce", "examples/imports.arch"],
  ["971f1173f28b12efdb16c7c05564f35f7c50e6a6d26c6f08f9680781e2f596e0", "examples/knob-flat.arch"],
  ["b41de9adbab7cefeb1ac12d2a9eb00f068d9b4eae5dca91ce2acaeb92dd36c5f", "examples/laneway-house.arch"], // RM1.5b: the north arrow's last decimal rounds a half away from zero (was 69c717a3)
  ["9dbead9196e9411d2b2bd9680d7ceb76649502008ddce339d0c12729728fe3a4", "examples/library.arch"], // RM9.367: remove duplicate R8000 and φ16000 (was dcc2cbe0)
  ["cd0820f0b96224207dfbf871faaf475b5cc422ba8ebc524b2aa21f36eabb54dc", "examples/materials.arch"], // RM9.424: the corner of two walls is mitred (was 346d7bc0); RM9.460: bbox_outer follows the drawn corner; owner agreed 2026-12-25 (was f767bb99)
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
  ["734bc34c4508bf0a31866bfcee55e16079bdd4ecbc30d291ff9f81a7cdc2a3a8", "examples/tiny-house.arch"], // RM9.438: example source edited (was 4de50ecb)
  ["7ee57d72949aa420b79e966f7198dbdada7a6a8aa432ba2ff1668e534ea4929c", "examples/townhouse.arch"],
  ["e18a890bfc13c69f158f962c443a28ed9be57230f6bee6e6e9fa8fd38404a73d", "examples/transit-hall.arch"],
  ["82a8d684a918bb25ebf829968761be9403906fdc1980e36a8f366e34a3de8916", "examples/turning-stair.arch"], // RM9.516: a default sill is marked `sill_default` (was 492ef9ef)
  ["3a50d7b870612531d55fd208c7311581ec55c8a8e45e2071d6e49deddb85afda", "examples/two-bed.arch"],
  ["3e83af1db5c058f023809a6c42a992b1f27a9a93a114611c6b9801f34335dc88", "examples/two-storey.arch"], // RM9.516: a default sill is marked `sill_default` (was c1d1f3f0). RM9.438: example source edited (was e97dc128)
  ["5d8b2f7df7a4304c4b8b85769026c884aa4ac046b147d4f183944c005682381f", "inline:gable-storey"], // RM1.5b: a printed negative half rounds away from zero (was d58d9138)
  ["9e0fa581f237fcc306568f1bd7c9fe3e2b9c78b5738a0ce596d8656e99337bcc", "inline:gable-lined"], // RM1.5b: a printed negative half rounds away from zero (was 07157653)
  ["c86d84110f5d459298754b46a47428bd9b0074067cdb8d6b668935d0c2ead02c", "inline:gable-collar"], // RM1.5b: a printed negative half rounds away from zero (was 734b2587)
  ["718ff32e38b6626ec437483b98c06106325b6b87b4a5453f1657916d2b89e289", "inline:gable-own-slope"], // RM1.5b: a printed negative half rounds away from zero (was 75fd2b25)
  ["090d7122e1677a4df0d5bb3332b1a234695d0cee84f6e3f4054c445cb8df5e50", "inline:gable-polygon"],
  ["dea954062a68f7300d54f4160d3f312f4239cba33c7c83b4d137633f1d067c93", "inline:gable-about-origin"], // RM1.5b: a printed negative half rounds away from zero (was e584eb99)
  ["73abf01b131cb0a9122215e6cfb1e01deda25b9b88594eb97c2d1831dc38d7d7", "inline:mono"], // RM1.5b: a printed negative half rounds away from zero (was 35f0bbb7)
  ["182f2ac5e435a6402a0678e2f0435ecac8596c69b340e9675c523596619bcd4d", "inline:edges"], // RM1.5b: a printed negative half rounds away from zero (was 17f31151)
  ["d03bc482c95f0ee825c2654e1ebb38356dc5b2a534092a79a4a47a1e883cd76a", "inline:refused-kneewall"],
  ["87845ec0804fe613a259c85994fb486b7365eaa44a06eea0cf569c9fe8d906ce", "inline:refused-collar"], // RM9.464 (was 5375457d): only the refusal's sentence moved, "must lie above `ceiling`" to "must lie no lower than `ceiling`"; swapping it back gives 5375457d
  ["21f0447f0710aa8d2b41bfd2506668cef297f6bdd094b2a00134970dcf881035", "inline:side-words-as-names"], // RM1.5b: a printed negative half rounds away from zero (was ed45a12b)
  ["63d1abf459b9126a52b9ffc995cfeadfea79d67743c3a398b70bf17bc9f42625", "inline:up-reassigned-after-roof"], // RM1.5b: a printed negative half rounds away from zero (was 62e37296)
  ["0feb5444c15793dd04133ef4e3b0b8c7149cbeaaf825145c26245f7752644176", "inline:verge-called-after-roof"], // RM1.5b: a printed negative half rounds away from zero (was 011252d3)
  ["e88453dfee722df2d3922fe0a386885f4f5bab7768e549af3ba707cfa16c6bec", "inline:malformed-after-gable"],
];

/** Does any statement of the plan, at any depth, give a side of a roof values of its own, or write `verge`? */
function writesSides(src: string): boolean {
  const seen = (x: unknown): boolean => {
    if (Array.isArray(x)) return x.some(seen);
    if (typeof x !== "object" || x === null) return false;
    const o = x as Record<string, unknown>;
    const planes = (o.slope ?? o.edges) as { sides?: unknown } | undefined;
    if (o.kind === "roof" && (planes?.sides !== undefined || o.verge !== undefined)) return true;
    return Object.values(o).some(seen);
  };
  return seen(parse(src, BUILTIN_REGISTRY).plan?.body);
}

const ROWS = new Map(roofSidesLawRows(ROOT).map((r) => [r.name, r]));

suite("roof sides — the byte-identity law", () => {
  it("the table and the rows are the same set", () => {
    expect(BASELINE.map(([, name]) => name)).toEqual([...ROWS.keys()]);
  });

  it.each(BASELINE.map(([digest, name]) => [name, digest]))(
    "%s: the payload measured before the form existed",
    (name, digest) => {
      const row = ROWS.get(name)!;
      expect(writesSides(row.src)).toBe(false);
      const world = row.dir ? makeNodeWorld(row.dir) : undefined;
      expect(liningDigest(API, row.src, world)).toBe(digest);
    },
    30_000,
  );
});
